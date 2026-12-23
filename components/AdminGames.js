'use client';
import { MdEdit as MdEditPkg, MdDeleteOutline as MdDelPkg } from 'react-icons/md';
import { useEffect, useState, useCallback } from 'react';
import { MdExpandMore, MdSave, MdRestartAlt, MdImage, MdSettings, MdInventory2 } from 'react-icons/md';
import DetailBannerEditor from './admin/DetailBannerEditor';
import GameProfileImageEditor from './admin/GameProfileImageEditor';
import PackageSectionsEditor from './admin/PackageSectionsEditor';
import ServiceForm from './admin/ServiceForm';

function PackageRow({ p, slug = '', onChanged, onError, onNote = () => {}, canEdit = false }) {
  const [price, setPrice] = useState(String(p.price));
  const [cost, setCost] = useState(p.cost === null ? '' : String(p.cost));
  const [active, setActive] = useState(p.active);
  const [bonus, setBonus] = useState(p.bonus || '');
  const [name, setName] = useState(p.label);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [askDel, setAskDel] = useState(false);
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

  const nameEditable = canEdit || !p.custom;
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

  async function remove() {
    setBusy(true);
    onError('');
    try {
      const r = await fetch('/api/admin/paquetes', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        onError('No se pudo borrar (' + r.status + ').');
        setBusy(false);
        return;
      }
      onNote(
        d.pendientes > 0
          ? 'Se borró "' + p.label + '". Tenía ' + d.pendientes + ' pedido(s) pendiente(s): confírmalos o cancélalos.'
          : 'Se borró "' + p.label + '".',
        d.pendientes > 0
      );
      await onChanged();
    } catch (e) {
      onError('Sin conexión');
      setBusy(false);
    }
  }

  const inp =
    'mt-1 w-full rounded-xl border border-white/15 bg-[#081A2F]/80 px-3 py-2.5 text-sm font-semibold text-white outline-none focus:border-cyan-400/60';

  return (
    <div className={'rounded-2xl border p-3.5 transition-colors ' + (active ? 'border-cyan-400/15 bg-[#102B49]/80' : 'border-amber-400/20 bg-[#102B49]/50')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {editing && nameEditable ? (
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') save();
                if (e.key === 'Escape') discard();
              }}
              className={inp}
            />
          ) : (
            <div className="flex items-center gap-1.5">
              <div className="truncate text-sm font-extrabold text-white">{p.label}</div>
              {nameEditable && (
                <button
                  type="button"
                  aria-label="Editar nombre"
                  disabled={busy}
                  onClick={() => setEditing(true)}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-lg border border-cyan-400/25 bg-[#163554] text-slate-200 disabled:opacity-50"
                >
                  <MdEditPkg className="text-sm" />
                </button>
              )}
            </div>
          )}
          <div className="mt-0.5 text-[11px] text-slate-400">
            {renamedBase ? 'Original: ' + p.baseLabel : p.custom ? 'Paquete propio' : 'Paquete del catálogo'}
            {!p.custom && ' · Precio base: Bs ' + p.basePrice}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActive((v) => !v)}
          className={'shrink-0 rounded-full border px-3 py-1 text-xs font-bold ' + (active ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : 'border-amber-400/30 bg-amber-400/10 text-amber-200')}
        >
          {active ? 'Activo' : 'Pausado'}
        </button>
      </div>

      {passFlip && (
        <p className="mt-2 text-[11px] font-semibold text-amber-200">
          Ojo: con ese nombre el paquete cambia de sección automática (Recargas y Pases), si no lo moviste a mano.
        </p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="text-[11px] text-white/50">
          Precio (Bs)
          <input type="number" inputMode="decimal" min="0" step="0.5" value={price} onChange={(e) => setPrice(e.target.value)} className={inp} />
        </label>
        <label className="text-[11px] text-white/50">
          Costo (Bs)
          <input type="number" inputMode="decimal" min="0" step="0.5" value={cost} onChange={(e) => setCost(e.target.value)} className={inp} />
        </label>
      </div>
      <label className="mt-3 block text-[11px] text-white/50">
        Bono (opcional, máx. 24 letras)
        <input type="text" maxLength={24} value={bonus} onChange={(e) => setBonus(e.target.value)} placeholder="Ej: +10" className={inp} />
      </label>
      {(
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-white/10 p-2.5">
          {p.qr_url ? (
            <img src={p.qr_url} alt="QR del paquete" className="h-14 w-14 rounded-lg bg-white object-contain" />
          ) : (
            <div className="grid h-14 w-14 place-items-center rounded-lg bg-white/5 text-[10px] text-white/40">Sin QR</div>
          )}
          <div className="flex flex-1 flex-wrap gap-2">
            <label className="cursor-pointer rounded-xl bg-white/10 px-3 py-2 text-xs font-bold active:scale-95">
              {qrBusy ? 'Subiendo…' : p.qr_url ? 'Cambiar QR' : 'Subir QR'}
              <input type="file" accept="image/png,image/jpeg" className="hidden" disabled={qrBusy} onChange={uploadQr} />
            </label>
            {p.qr_url && (
              <button disabled={qrBusy} onClick={removeQr} className="rounded-xl bg-red-500/20 px-3 py-2 text-xs font-bold text-red-200 disabled:opacity-50">
                Quitar
              </button>
            )}
          </div>
        </div>
      )}
      {gan !== null && (
        <div className={'mt-2 text-xs font-semibold ' + (gan >= 0 ? 'text-emerald-300' : 'text-red-300')}>
          Ganancia: Bs {Math.round(gan * 100) / 100}
          {Number(price) > 0 ? ' (' + Math.round((gan / Number(price)) * 100) + '%)' : ''}
        </div>
      )}

      {(dirty || modified) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {dirty && (
            <>
              <button
                disabled={busy}
                onClick={save}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00D9FF] to-[#007BFF] py-2.5 text-sm font-extrabold text-slate-950 transition active:scale-95 disabled:opacity-50"
              >
                <MdSave className="text-lg" /> Guardar cambios
              </button>
              <button
                disabled={busy}
                onClick={discard}
                className="rounded-xl border border-white/15 bg-[#163554] px-3 py-2 text-xs font-bold text-slate-200 transition active:scale-95 disabled:opacity-50"
              >
                Descartar
              </button>
            </>
          )}
          {modified && (
            <button
              disabled={busy}
              onClick={() => send({ reset: true })}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/20 bg-[#163554] px-3 py-2 text-xs font-bold text-slate-200 transition active:scale-95 disabled:opacity-50"
            >
              <MdRestartAlt className="text-lg" /> Restablecer
            </button>
          )}
        </div>
      )}

      {canEdit && !askDel && (
        <div className="mt-2 text-right">
          <button type="button" disabled={busy} onClick={() => setAskDel(true)} className="inline-flex items-center gap-1 text-[11px] font-bold text-red-300/80 disabled:opacity-50">
            <MdDelPkg className="text-sm" /> Borrar paquete
          </button>
        </div>
      )}
      {canEdit && askDel && (
        <div className="mt-3 rounded-xl border border-red-400/30 bg-red-400/10 p-3">
          <p className="text-xs text-red-200">¿Borrar este paquete? Los pedidos ya creados no se borran.</p>
          <div className="mt-2 flex gap-2">
            <button
              disabled={busy}
              onClick={remove}
              className="flex-1 rounded-xl bg-red-500 py-2 text-sm font-extrabold text-white transition active:scale-95 disabled:opacity-50"
            >
              Sí, borrar
            </button>
            <button
              disabled={busy}
              onClick={() => setAskDel(false)}
              className="rounded-xl border border-white/15 bg-[#163554] px-4 py-2 text-xs font-bold text-slate-200 transition active:scale-95 disabled:opacity-50"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const TONE = {
  ok: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  warn: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  bad: 'border-red-400/30 bg-red-400/10 text-red-200',
};

const ADD_ERR = {
  existe: 'Ya hay un paquete con ese nombre en este juego.',
  demasiados: 'Este juego ya tiene el máximo de 30 paquetes.',
  datos_invalidos: 'Revisa el nombre y el precio (el precio debe ser mayor a 0).',
  juego_invalido: 'Este juego no admite paquetes propios desde aquí.',
  no_autorizado: 'Tu sesión venció. Vuelve a entrar al panel.',
};

function AddPackage({ slug, onChanged, onError, onNote }) {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);

  async function create() {
    const lab = label.trim();
    const pr = Number(price);
    if (!lab || !(pr > 0)) {
      onError(ADD_ERR.datos_invalidos);
      return;
    }
    setBusy(true);
    onError('');
    try {
      const r = await fetch('/api/admin/paquetes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, label: lab, price: pr }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        onError(ADD_ERR[d.error] || 'No se pudo crear el paquete (' + r.status + ').');
      } else {
        onNote('Paquete "' + lab + '" creado. Si el juego está publicado, ya aparece en la tienda.');
        setLabel('');
        setPrice('');
        setOpen(false);
        await onChanged();
      }
    } catch (e) {
      onError('Sin conexión');
    }
    setBusy(false);
  }

  const inp =
    'mt-1 w-full rounded-xl border border-white/15 bg-[#081A2F]/80 px-3 py-2.5 text-sm font-semibold text-white outline-none transition focus:border-cyan-400/70 focus:ring-1 focus:ring-cyan-400/20';

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-xl border border-dashed border-cyan-400/40 bg-cyan-400/5 py-3 text-sm font-extrabold text-cyan-200 transition active:scale-95"
      >
        + Agregar paquete
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-cyan-400/25 bg-[#102B49]/80 p-3.5">
      <div className="text-sm font-extrabold text-white">Nuevo paquete</div>
      <div className="mt-3 grid gap-3">
        <label className="text-[11px] text-white/50">
          Nombre del paquete
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="Ej. 100 diamantes" className={inp} />
        </label>
        <label className="text-[11px] text-white/50">
          Precio (Bs)
          <input type="number" inputMode="decimal" min="0" step="0.5" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" className={inp} />
        </label>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          disabled={busy || !label.trim() || !(Number(price) > 0)}
          onClick={create}
          className="flex flex-1 items-center justify-center rounded-xl bg-gradient-to-r from-[#00D9FF] to-[#007BFF] py-2.5 text-sm font-extrabold text-slate-950 shadow-md shadow-cyan-500/15 transition active:scale-95 disabled:opacity-50"
        >
          Crear paquete
        </button>
        <button
          disabled={busy}
          onClick={() => {
            setOpen(false);
            onError('');
          }}
          className="rounded-xl border border-white/15 bg-[#163554] px-4 py-2 text-xs font-bold text-slate-200 transition active:scale-95"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

function Switch({ on, onChange, disabled, label, color }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onChange}
      className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#0d2440] px-3 py-2.5 text-sm font-bold text-slate-200 disabled:opacity-40"
    >
      <span>{label}</span>
      <span className={'relative h-6 w-11 rounded-full transition-colors ' + (on ? color : 'bg-slate-600')}>
        <span className={'absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ' + (on ? 'translate-x-5' : '')} />
      </span>
    </button>
  );
}

export default function AdminGames() {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [open, setOpen] = useState('');
  const [section, setSection] = useState('paquetes');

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

  async function removeGame(g, force = false) {
    if (!force && !confirm('¿Eliminar "' + g.name + '" para siempre? Se borran sus paquetes, secciones y foto.')) return;
    setBusy(g.slug);
    setErr('');
    try {
      const r = await fetch('/api/admin/servicios', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: g.slug, force }),
      });
      if (r.status === 409) {
        const d = await r.json().catch(() => ({}));
        setBusy('');
        if (confirm('"' + g.name + '" tiene ' + (d.pedidos || 0) + ' pedido(s). ¿Eliminar igual? Los pedidos quedan guardados.')) {
          return removeGame(g, true);
        }
        return;
      }
      if (!r.ok) {
        setErr('No se pudo eliminar (' + r.status + ')');
        setNote('');
      } else {
        setNote('"' + g.name + '" eliminado.');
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

  const activos = list.filter((g) => !g.maintenance).length;
  const ocultos = list.filter((g) => g.state === 'oculto').length;

  return (
    <div>
      <ServiceForm onDone={load} />
      <div className="mb-4 rounded-xl border border-cyan-400/15 bg-[#102B49]/70 px-4 py-3 text-sm font-semibold text-slate-300">
        {activos} publicados · {list.length - activos - ocultos} pausados · {ocultos} ocultos
      </div>
      {note && <div className="mb-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">{note}</div>}
      {err && <div className="mb-3 rounded-2xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{err}</div>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {list.map((g) => {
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
                  <div className={'mt-0.5 flex items-center gap-1.5 text-xs font-semibold ' + (g.state === 'oculto' ? 'text-slate-400' : g.maintenance ? 'text-amber-300' : 'text-emerald-300')}>
                    <span className={'h-1.5 w-1.5 rounded-full ' + (g.state === 'oculto' ? 'bg-slate-400' : g.maintenance ? 'bg-amber-400' : 'bg-emerald-400')} />
                    {g.state === 'oculto' ? 'Oculto' : g.maintenance ? 'Pausado (en mantenimiento)' : 'Publicado'}
                    {!g.canToggle && ' · sin paquetes'}
                  </div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Switch
                  label="Publicado"
                  on={g.state !== 'oculto'}
                  color="bg-emerald-500"
                  disabled={busy === g.slug || (g.state === 'oculto' && !g.canToggle)}
                  onChange={() => {
                    if (g.state !== 'oculto') {
                      if (!confirm('¿Ocultar "' + g.name + '"? No aparecerá en la tienda.')) return;
                      toggle(g, 'oculto');
                    } else {
                      toggle(g, 'publicado');
                    }
                  }}
                />
                <Switch
                  label="Pausado"
                  on={g.state === 'mantenimiento'}
                  color="bg-amber-500"
                  disabled={busy === g.slug || g.state === 'oculto' || !g.canToggle}
                  onChange={() => toggle(g, g.state === 'mantenimiento' ? 'publicado' : 'mantenimiento')}
                />
              </div>
              {!g.canToggle && <p className="mt-2 text-xs text-amber-300">Sin paquetes: agrega uno para poder publicarlo.</p>}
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
                  Editar precios e imágenes
                </button>
                {g.slug && (
                  <button
                    type="button"
                    disabled={busy === g.slug}
                    onClick={() => removeGame(g)}
                    aria-label={'Eliminar ' + g.name}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-red-400/30 text-red-300 disabled:opacity-40"
                  >
                    <MdDelPkg className="text-xl" />
                  </button>
                )}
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
                  <div className={'grid gap-2 ' + (g.custom ? 'grid-cols-3' : 'grid-cols-2')}>
                    {[
                      ['paquetes', 'Paquetes', MdInventory2],
                      ...(g.custom ? [['estado', 'Datos', MdSettings]] : []),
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
                        {g.packages.length === 0 ? 'Sin paquetes todavía' : g.packages.length === 1 ? '1 paquete' : g.packages.length + ' paquetes'}
                      </div>
                      {pnote && pnote.slug === g.slug && (
                        <div className={'rounded-xl border px-3 py-2 text-xs font-semibold ' + TONE[pnote.tone]}>{pnote.m}</div>
                      )}
                      <PackageSectionsEditor
                        game={g}
                        onChanged={load}
                        renderPackage={(p) => (
                        <PackageRow slug={g.slug}
                          key={p.id}
                          p={p}
                          onChanged={load}
                          onError={(m) => setPnote(m ? { slug: g.slug, m, tone: 'bad' } : null)}
                          onNote={(m, warn) => setPnote(m ? { slug: g.slug, m, tone: warn ? 'warn' : 'ok' } : null)}
                          canEdit={Boolean(p.custom) && !g.custom}
                        />
                        )}
                      />
                    </div>
                  )}

                  {section === 'estado' && g.custom && (
                    <div className="rounded-xl border border-white/10 bg-[#102B49] p-4">
                      <ServiceForm game={g} onDone={load} />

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
