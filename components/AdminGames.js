'use client';
import { MdChevronRight } from 'react-icons/md';
import { useEffect, useState, useCallback } from 'react';
import { MdRestartAlt, MdImage, MdInventory2, MdSearch, MdClose } from 'react-icons/md';
import DetailBannerEditor from './admin/DetailBannerEditor';
import GameProfileImageEditor from './admin/GameProfileImageEditor';
import PackageSectionsEditor from './admin/PackageSectionsEditor';

function PackageRow({ p, onChanged, onError }) {
  const [price, setPrice] = useState(String(p.price));
  const [cost, setCost] = useState(p.cost === null ? '' : String(p.cost));
  const [active, setActive] = useState(p.active);
  const [bonus, setBonus] = useState(p.bonus || '');
  const [name, setName] = useState(p.label);
  const [editing, setEditing] = useState(false);
  const [editTab, setEditTab] = useState('precio');
  const [busy, setBusy] = useState(false);
  const [qrBusy, setQrBusy] = useState(false);

  async function saveQr(url) {
    const r = await fetch('/api/admin/paquete-qr', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, qr_url: url }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No se pudo guardar el QR');
  }

  async function uploadQr(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) { onError('QR: solo PNG o JPG'); return; }
    if (file.size > 5 * 1024 * 1024) { onError('QR: máximo 5 MB'); return; }
    setQrBusy(true);
    onError('');
    try {
      const s = await fetch('/api/admin/subir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder: 'ffqr' }),
      });
      const sd = await s.json();
      if (!s.ok) throw new Error(sd.error || 'Error al autorizar subida');
      const fd = new FormData();
      fd.append('file', file);
      fd.append('api_key', sd.apiKey);
      fd.append('timestamp', sd.timestamp);
      fd.append('asset_folder', sd.folder);
      fd.append('public_id_prefix', sd.folder);
      fd.append('signature', sd.signature);
      const u = await fetch('https://api.cloudinary.com/v1_1/' + sd.cloudName + '/image/upload', { method: 'POST', body: fd });
      const ud = await u.json();
      if (!u.ok) throw new Error(ud.error?.message || 'Error al subir QR');
      await saveQr(ud.secure_url);
      onChanged();
    } catch (err) {
      onError(err.message || 'Error al subir QR');
    } finally {
      setQrBusy(false);
    }
  }

  async function removeQr() {
    setQrBusy(true);
    onError('');
    try {
      await saveQr(null);
      onChanged();
    } catch (err) {
      onError(err.message || 'No se pudo quitar el QR');
    } finally {
      setQrBusy(false);
    }
  }

  useEffect(() => {
    setPrice(String(p.price));
    setCost(p.cost === null ? '' : String(p.cost));
    setActive(p.active);
    setBonus(p.bonus || '');
    setName(p.label);
  }, [p.price, p.cost, p.active, p.bonus, p.label]);

  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) discard();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, busy]);

  const nameEditable = !p.custom;
  const nameClean = name.replace(/\s+/g, ' ').trim();
  const nameChanged = nameClean !== p.label;
  const renamedBase = Boolean(p.baseLabel) && p.baseLabel !== p.label;
  const dirty =
    nameChanged ||
    Number(price) !== p.price ||
    (cost === '' ? p.cost !== null : Number(cost) !== p.cost) ||
    active !== p.active ||
    bonus.trim() !== (p.bonus || '');
  const modified = p.price !== p.basePrice || p.cost !== null || !p.active || Boolean(p.bonus) || renamedBase;
  const gan = price !== '' && cost !== '' ? Number(price) - Number(cost) : null;
  const passFlip = nameChanged && /pase/i.test(nameClean) !== /pase/i.test(p.label);

  async function send(payload) {
    setBusy(true);
    onError('');
    let ok = false;
    try {
      const r = await fetch('/api/admin/paquetes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id, ...payload }),
      });
      if (!r.ok) onError('No se pudo guardar (' + r.status + '). Inténtalo otra vez.');
      else {
        await onChanged();
        ok = true;
      }
    } catch (e) {
      onError('Sin conexión');
    }
    setBusy(false);
    return ok;
  }

  async function save() {
    if (!nameClean) {
      onError('El nombre no puede estar vacío.');
      return;
    }
    if (!price.trim() || !Number.isFinite(Number(price)) || Number(price) <= 0) {
      onError('El precio de venta debe ser mayor a Bs 0.');
      return;
    }
    if (cost !== '' && (!Number.isFinite(Number(cost)) || Number(cost) < 0)) {
      onError('El costo interno debe ser cero o mayor.');
      return;
    }
    const payload = {
      price: price === '' ? null : Number(price),
      cost: cost === '' ? null : Number(cost),
      active,
      bonus: bonus.trim(),
    };
    if (nameChanged) payload.label = nameClean;
    if (await send(payload)) setEditing(false);
  }

  function discard() {
    setPrice(String(p.price));
    setCost(p.cost === null ? '' : String(p.cost));
    setActive(p.active);
    setBonus(p.bonus || '');
    setName(p.label);
    setEditing(false);
    onError('');
  }

  const inp = 'mt-1 w-full rounded-xl border border-white/15 bg-[#081A2F]/80 px-3 py-2.5 text-sm font-semibold text-white outline-none focus:border-cyan-400/60';

  return (
    <article className={'group rounded-xl border p-3 transition-colors ' + (active ? 'border-white/[.07] bg-[#102B49]/65 hover:border-cyan-400/30 hover:bg-[#102B49]' : 'border-amber-400/20 bg-[#102B49]/50 hover:border-cyan-400/30')}>
      <div className="flex items-center gap-3">
        <button type="button" aria-haspopup="dialog" aria-label={'Editar ' + p.label} onClick={() => { setEditTab('precio'); setEditing(true); }} className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-cyan-300">
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-extrabold text-white">{p.label}</span><span className="mt-0.5 block truncate text-[11px] text-slate-400">{p.providerLinked ? 'Vinculado al proveedor' : p.custom ? 'Paquete propio' : 'Paquete del catálogo'}{renamedBase && ' · Original: ' + p.baseLabel}</span></span>
          <span className="flex shrink-0 items-center gap-1.5"><span className="text-right"><span className="block text-[9px] font-bold uppercase tracking-wide text-slate-500">Precio venta</span><span className="block text-sm font-extrabold text-white">Bs {price}</span></span><MdChevronRight className="text-lg text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-cyan-300" /></span>
        </button>
        <button type="button" role="switch" aria-checked={active} aria-label={(active ? 'Ocultar ' : 'Activar ') + p.label} disabled={busy} onClick={() => send({ active: !active })} className={'relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ' + (active ? 'bg-emerald-500' : 'bg-slate-600')}><span className={'absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ' + (active ? 'translate-x-5' : '')} /></button>
      </div>

      {editing && <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) discard(); }}>
        <section role="dialog" aria-modal="true" aria-labelledby={'package-edit-title-' + p.id} className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0B1F36] shadow-2xl sm:rounded-3xl">
          <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-white/[.08] bg-[#0B1F36]/95 px-5 py-4 backdrop-blur sm:px-6">
            <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-cyan-300">Catálogo de paquetes</p><h2 id={'package-edit-title-' + p.id} className="mt-1 truncate text-lg font-extrabold text-white">Editar paquete</h2><p className="mt-0.5 truncate text-sm text-slate-400">{p.label} · {p.providerLinked ? 'Vinculado al proveedor' : p.custom ? 'Paquete propio' : 'Paquete del catálogo'}</p></div>
            <button type="button" aria-label="Cerrar editor" disabled={busy} onClick={discard} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 text-slate-300 transition hover:bg-white/5 disabled:opacity-50"><MdClose className="text-xl" /></button>
          </header>

          <div role="tablist" aria-label="Editar paquete" className="grid grid-cols-2 gap-1 border-b border-white/[.08] bg-[#09192B]/65 px-5 pt-2 sm:px-6">
            {[['precio', 'Precio'], ['ajustes', 'Ajustes']].map(([key, label]) => <button key={key} id={'package-tab-' + key + '-' + p.id} type="button" role="tab" aria-controls={'package-panel-' + key + '-' + p.id} aria-selected={editTab === key} onClick={() => setEditTab(key)} className={'min-h-11 rounded-t-xl px-4 text-sm font-bold transition ' + (editTab === key ? 'border-b-2 border-cyan-300 bg-cyan-300/[.08] text-cyan-100' : 'text-slate-400 hover:bg-white/[.03] hover:text-slate-200')}>{label}</button>)}
          </div>
          <div className="min-h-56 px-5 py-4 sm:px-6">
            {editTab === 'precio' ? <section id={'package-panel-precio-' + p.id} role="tabpanel" aria-labelledby={'package-tab-precio-' + p.id} className="space-y-3">
              <div className="flex items-start justify-between gap-3"><div><h3 className="text-sm font-bold text-white">Precio de venta</h3><p className="mt-0.5 text-xs text-slate-400">Importe que ver? y pagar? el cliente.</p></div><span className="shrink-0 rounded-lg border border-white/[.08] bg-white/[.03] px-2.5 py-1.5 text-xs font-semibold text-slate-300">Actual: Bs {p.price}</span></div>
              <label className="block text-xs font-semibold text-slate-300">Nuevo precio (Bs)<input type="number" inputMode="decimal" min="0.01" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className={inp + ' mt-1.5 !min-h-12 !text-base'} autoFocus /></label>
              <p className={'text-[11px] font-medium ' + (gan !== null && gan < 0 ? 'text-red-300' : 'text-slate-500')}>{gan === null ? 'A?ade el costo interno en Ajustes para calcular la ganancia.' : 'Ganancia estimada: Bs ' + (Math.round(gan * 100) / 100) + (Number(price) > 0 ? ' ? margen ' + Math.round((gan / Number(price)) * 100) + '%' : '')}</p>
            </section> : <section id={'package-panel-ajustes-' + p.id} role="tabpanel" aria-labelledby={'package-tab-ajustes-' + p.id} className="space-y-4">
              <div><h3 className="text-sm font-bold text-white">Ajustes del paquete</h3><p className="mt-0.5 text-xs text-slate-400">Datos internos y recursos asociados.</p></div>
              {nameEditable && <label className="block text-xs font-semibold text-slate-300">Nombre del paquete<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={inp + ' mt-1.5'} /></label>}
              <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-300">Costo interno (Bs)<input type="number" inputMode="decimal" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} className={inp + ' mt-1.5'} /></label><label className="text-xs font-semibold text-slate-300">Bono opcional<input type="text" maxLength={24} value={bonus} onChange={(e) => setBonus(e.target.value)} placeholder="Ej. +10" className={inp + ' mt-1.5'} /></label></div>
              {passFlip && <p className="rounded-xl border border-amber-400/20 bg-amber-400/[.06] px-3 py-2 text-xs text-amber-200">Al cambiar el nombre, el paquete puede pasar de secci?n autom?ticamente.</p>}
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[.08] bg-white/[.02] p-3">{p.qr_url ? <img src={p.qr_url} alt="QR del paquete" className="h-12 w-12 rounded-lg bg-white object-contain" /> : <div className="grid h-12 w-12 place-items-center rounded-lg bg-white/5 text-[10px] text-slate-500">Sin QR</div>}<div className="min-w-0 flex-1"><p className="text-xs font-bold text-slate-200">Imagen del paquete</p><p className="mt-0.5 text-[11px] text-slate-500">PNG o JPG ? m?ximo 5 MB</p></div><label className="cursor-pointer rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/10">{qrBusy ? 'Subiendo...' : p.qr_url ? 'Cambiar QR' : 'Agregar QR'}<input type="file" accept="image/png,image/jpeg" className="hidden" disabled={qrBusy} onChange={uploadQr} /></label>{p.qr_url && <button type="button" disabled={qrBusy} onClick={removeQr} className="rounded-lg px-2 py-2 text-xs font-bold text-red-300 hover:bg-red-400/10 disabled:opacity-50">Quitar</button>}</div>
              <div className="flex flex-wrap gap-2 border-t border-white/[.07] pt-3">{modified && <button type="button" disabled={busy} onClick={() => send({ reset: true })} className="rounded-lg border border-white/10 bg-white/[.03] px-3 py-2 text-xs font-bold text-slate-300 transition hover:bg-white/[.06] disabled:opacity-50"><MdRestartAlt className="mr-1 inline text-base" />Restablecer precio base</button>}</div>

            </section>}
          </div>

          <footer className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-white/[.08] bg-[#0B1F36]/95 px-5 py-3 backdrop-blur sm:px-6"><p className="min-w-0 truncate text-xs text-slate-500">{dirty ? 'Hay cambios sin guardar' : 'Sin cambios pendientes'}</p><div className="flex shrink-0 gap-2"><button type="button" disabled={busy} onClick={discard} className="min-h-10 rounded-xl border border-white/10 px-3.5 text-xs font-bold text-slate-300 transition hover:bg-white/5 disabled:opacity-50">Cancelar</button><button type="button" disabled={busy || !dirty} onClick={save} className="min-h-10 rounded-xl bg-cyan-400 px-4 text-sm font-extrabold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-40">{busy ? 'Guardando...' : 'Guardar cambios'}</button></div></footer>
        </section>
      </div>}
    </article>
  );
}

const TONE = {
  ok: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  warn: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  bad: 'border-red-400/30 bg-red-400/10 text-red-200',
};

export default function AdminGames() {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [open, setOpen] = useState('');
  const [section, setSection] = useState('paquetes');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('todos');

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/juegos', { cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErr('No se pudo cargar la lista (' + r.status + ').');
        return;
      }
      setList(d.games || []);
      setErr('');
    } catch (e) {
      setErr('Sin conexión');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const [note, setNote] = useState('');
  const [pnote, setPnote] = useState(null);

  async function toggle(g, state) {
    setBusy(g.slug);
    setErr('');
    try {
      const r = await fetch('/api/admin/juegos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: g.slug, state }),
      });
      if (!r.ok) {
        setErr('No se pudo cambiar (' + r.status + ')');
        setNote('');
      } else {
        const d = await r.json().catch(() => ({}));
        setNote(
          d.pendientes > 0 && state !== 'publicado'
            ? g.name + ' tiene ' + d.pendientes + ' pedido(s) pendiente(s). Confírmalos o cancélalos.'
            : ''
        );
      }
      await load();
    } catch (e) {
      setErr('Sin conexión');
    }
    setBusy('');
  }

  if (!list) {
    return err ? (
      <div className="rounded-2xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{err}</div>
    ) : (
      <div className="skeleton h-20 rounded-2xl" />
    );
  }

  const providerGames = list;
  const publicados = providerGames.filter((g) => g.state === 'publicado').length;
  const pausados = providerGames.filter((g) => g.state === 'mantenimiento').length;
  const ocultos = providerGames.filter((g) => g.state === 'oculto').length;
  const visibleGames = providerGames.filter((g) => {
    const matchesQuery = g.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
    return matchesQuery && (filter === 'todos' || g.state === filter);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-cyan-300">Catálogo</p>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-white">Juegos y servicios</h2>
          <p className="mt-1 text-sm text-slate-400">Gestiona visibilidad, precios e imágenes desde una sola ficha.</p>
        </div>
        <span className="inline-flex min-h-10 items-center gap-2 self-start rounded-xl border border-cyan-400/15 bg-cyan-400/[.04] px-3 py-2 text-xs font-semibold text-cyan-100 sm:self-auto"><MdInventory2 className="text-base" /> Catálogo del proveedor</span>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:max-w-xl">
        {[[publicados, 'Publicados', 'text-emerald-300'], [pausados, 'Pausados', 'text-amber-300'], [ocultos, 'Ocultos', 'text-slate-300']].map(([n, label, tone]) => (
          <div key={label} className="rounded-2xl border border-white/[.07] bg-[#0C1D32] px-3 py-3 sm:px-4">
            <div className={'text-xl font-black ' + tone}>{n}</div>
            <div className="mt-0.5 text-[11px] font-semibold text-slate-400">{label}</div>
          </div>
        ))}
      </div>
      {note && <div className="mb-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">{note}</div>}
      {err && <div className="mb-3 rounded-2xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{err}</div>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <MdSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg text-slate-500" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar juego o servicio..." aria-label="Buscar juego o servicio" className="h-11 w-full rounded-xl border border-white/10 bg-[#0B1B2F] pl-10 pr-10 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-400/50" />
          {query && <button type="button" aria-label="Limpiar búsqueda" onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"><MdClose /></button>}
        </label>
        <select aria-label="Filtrar por estado" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-11 rounded-xl border border-white/10 bg-[#0B1B2F] px-3 text-sm font-semibold text-slate-200 outline-none focus:border-cyan-400/50">
          <option value="todos">Todos los estados</option><option value="publicado">Publicados</option><option value="mantenimiento">Pausados</option><option value="oculto">Ocultos</option>
        </select>
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {visibleGames.length === 0 && <div className="rounded-2xl border border-white/[.08] bg-[#0C1D32]/70 px-5 py-10 text-center sm:col-span-2"><div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-white/[.04] text-slate-400"><MdSearch className="text-xl" /></div><p className="mt-3 text-sm font-bold text-slate-200">No encontramos juegos del proveedor</p><p className="mt-1 text-xs text-slate-500">Prueba con otro nombre o cambia el filtro de estado.</p></div>}
        {visibleGames.map((g) => {
          const providerPackages = g.packages.filter((p) => p.providerLinked);
          const providerGame = { ...g, packages: providerPackages };
          const isOpen = open === g.slug;
          return (
            <div key={g.slug} className="rounded-2xl border border-cyan-400/15 bg-gradient-to-br from-[#122B49] to-[#09192E] p-4 shadow-lg shadow-black/15 transition-colors hover:border-cyan-400/30">
              <div className="flex items-center gap-3">
                {g.image ? (
                  <img src={g.image} alt="" className="h-14 w-11 shrink-0 rounded-xl border border-white/10 object-cover" />
                ) : (
                  <span className="grid h-14 w-11 shrink-0 place-items-center rounded-xl border border-cyan-400/15 bg-[#163554] text-2xl">{g.emoji}</span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-extrabold text-white">{g.name}</div>
                  <div className="mt-1 text-xs text-slate-400">{providerPackages.length} {providerPackages.length === 1 ? 'paquete' : 'paquetes del proveedor'}</div>
                </div>
              </div>
                            <label className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/[.06] bg-[#09192B]/70 px-3 py-2">
                <span className="text-xs font-semibold text-slate-400">Estado de venta</span>
                <select
                  aria-label={'Estado de ' + g.name}
                  value={g.state}
                  disabled={busy === g.slug || providerPackages.length === 0}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next === 'oculto' && !confirm('¿Ocultar "' + g.name + '"? No aparecerá en la tienda.')) return;
                    toggle(g, next);
                  }}
                  className="rounded-lg border border-white/10 bg-[#102B49] px-2.5 py-1.5 text-xs font-bold text-slate-200 outline-none focus:border-cyan-400/50 disabled:opacity-50"
                >
                  <option value="publicado">Publicado</option>
                  <option value="mantenimiento">En mantenimiento</option>
                  <option value="oculto">Oculto</option>
                </select>
              </label>              {providerPackages.length === 0 && <p className="mt-2 text-xs text-amber-300">No hay paquetes vinculados al proveedor para este juego.</p>}
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(g.slug);
                    setSection('paquetes');
                    setPnote(null);
                  }}
                  className="min-h-[44px] flex-1 rounded-xl border border-cyan-400/30 bg-[#163554]/70 px-3 text-sm font-bold text-cyan-100"
                >
                  Configurar juego
                </button>
              </div>


              {isOpen && (
                <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4">
                  <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-cyan-400/20 bg-[#0B1F36] shadow-2xl sm:rounded-2xl">
                    <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                      <div className="truncate font-extrabold text-white">Editar · {g.name}</div>
                      <button
                        type="button"
                        onClick={() => setOpen('')}
                        className="shrink-0 rounded-lg border border-white/10 bg-[#102B49] px-3 py-1.5 text-sm font-bold text-slate-200"
                      >
                        Cerrar
                      </button>
                    </div>
                    <div className="overflow-y-auto overscroll-contain p-4">
                      <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      ['paquetes', 'Paquetes', MdInventory2],
                      ['banner', 'Imágenes', MdImage],
                    ].map(([id, label, Icon]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSection(id)}
                        className={
                          'flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-bold ' +
                          (section === id
                            ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                            : 'border-white/10 bg-[#102B49] text-slate-400')
                        }
                      >
                        <Icon className="text-xl" />
                        {label}
                      </button>
                    ))}
                  </div>

                  {section === 'paquetes' && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-400">
                        {providerPackages.length === 0 ? 'Sin paquetes del proveedor' : providerPackages.length === 1 ? '1 paquete del proveedor' : providerPackages.length + ' paquetes del proveedor'}
                      </div>
                      {pnote && pnote.slug === g.slug && (
                        <div className={'rounded-xl border px-3 py-2 text-xs font-semibold ' + TONE[pnote.tone]}>{pnote.m}</div>
                      )}
                      <PackageSectionsEditor
                        game={providerGame}
                        renderPackage={(p) => (
                        <PackageRow
                          key={p.id}
                          p={p}
                          onChanged={load}
                          onError={(m) => setPnote(m ? { slug: g.slug, m, tone: 'bad' } : null)}

                        />
                        )}
                      />
                    </div>
                  )}

                  {section === 'banner' && (
                    <div className="rounded-xl border border-white/10 bg-[#102B49] p-4">
                      <div className="text-sm font-bold text-white">Imágenes del juego</div>
                      <p className="mt-2 text-xs text-slate-400">
                        Cambia la foto de perfil y la portada por separado.
                      </p>
                      <div className="mt-4">
                        <GameProfileImageEditor
                          gameSlug={g.slug}
                          image={g.image}
                          onSaved={load}
                        />
                      </div>

                      <div className="mt-5 border-t border-white/10 pt-5">
                        <h3 className="mb-2 text-sm font-bold text-white">
                          Portada del juego
                        </h3>
                        <p className="mb-4 text-xs text-slate-400">
                          Imagen panorámica independiente de la foto de perfil.
                        </p>
                        <DetailBannerEditor
                          key={g.slug}
                          gameSlug={g.slug}
                          providedGames={list}
                        />
                      </div>
                    </div>
                  )}
                </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
