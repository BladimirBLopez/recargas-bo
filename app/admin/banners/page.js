'use client';
import { useEffect, useRef, useState } from 'react';
import { MdAdd, MdArrowDownward, MdArrowUpward, MdClose, MdImage, MdVisibility, MdVisibilityOff, MdDeleteOutline } from 'react-icons/md';

const card = 'rounded-2xl border border-white/[.08] bg-[#0D2036] shadow-lg shadow-black/10';
const action = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[.04] px-3 text-xs font-bold text-slate-200 transition hover:border-cyan-400/30 hover:bg-cyan-400/10 disabled:opacity-40';

export default function AdminBanners() {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const fileRef = useRef(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event) => { if (event.key === 'Escape' && !busy) closeForm(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy]);

  useEffect(() => {
    if (open) dialogRef.current?.querySelector('button')?.focus();
  }, [open]);

  const load = async () => {
    try {
      const r = await fetch('/api/admin/banners', { cache: 'no-store' });
      const d = await r.json();
      setList(d.banners || []);
    } catch (e) { setMsg('No se pudo cargar la lista de banners.'); }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const call = async (method, body) => {
    const r = await fetch('/api/admin/banners', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return r.ok;
  };

  const closeForm = () => { setOpen(false); setFile(null); setMsg(''); };

  const act = async (method, body) => {
    setBusy(true);
    setMsg('');
    try {
      const ok = await call(method, body);
      if (!ok) throw new Error('No se pudo guardar el cambio.');
      await load();
    } catch (e) { setMsg(e.message || 'Error al guardar.'); }
    setBusy(false);
  };

  const selectFile = (e) => {
    const selected = e.target.files?.[0];
    e.target.value = '';
    if (!selected) return;
    if (!selected.type.startsWith('image/')) return setMsg('Elige un archivo de imagen.');
    if (selected.size > 5 * 1024 * 1024) return setMsg('La imagen no puede superar 5 MB.');
    setFile(selected);
    setMsg('');
  };

  const saveBanner = async () => {
    if (!file || busy) return;
    setBusy(true);
    setMsg('Subiendo imagen...');
    try {
      const s = await fetch('/api/admin/subir', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ folder: 'banners' }),
      });
      const sd = await s.json();
      if (!s.ok) throw new Error(sd.error === 'cloudinary_no_configurado' ? 'Faltan las variables de Cloudinary en Vercel.' : sd.error === 'no_autorizado' ? 'Tu sesión de administrador no es válida.' : `No se pudo preparar la subida (${s.status}).`);
      const fd = new FormData();
      fd.append('file', file); fd.append('api_key', sd.apiKey); fd.append('timestamp', sd.timestamp);
      fd.append('asset_folder', sd.folder); fd.append('public_id_prefix', sd.folder); fd.append('signature', sd.signature);
      const u = await fetch('https://api.cloudinary.com/v1_1/' + sd.cloudName + '/image/upload', { method: 'POST', body: fd });
      const ud = await u.json();
      if (!u.ok) throw new Error(ud.error?.message || 'Cloudinary rechazó la imagen.');
      if (!await call('POST', { url: ud.secure_url, public_id: ud.public_id })) throw new Error('La imagen subió, pero no se pudo registrar el banner.');
      await load();
      closeForm();
    } catch (e) { setMsg(e.message || 'Error al subir el banner.'); }
    setBusy(false);
  };

  return (
    <div className="space-y-5 pb-24">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-cyan-300">Contenido de tienda</p>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-white">Banners de inicio</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">Administra el carrusel principal. Las portadas de cada juego se editan en Juegos → Configurar juego → Imágenes.</p>
        </div>
        <button type="button" onClick={() => { setMsg(''); setOpen(true); }} disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 text-sm font-extrabold text-slate-950 shadow-lg shadow-cyan-500/15 transition hover:bg-cyan-300 disabled:opacity-50">
          <MdAdd className="text-lg" /> Agregar banner
        </button>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className={card + ' px-4 py-3'}><div className="text-xl font-black text-white">{list.length}</div><div className="text-xs font-semibold text-slate-400">Total</div></div>
        <div className={card + ' px-4 py-3'}><div className="text-xl font-black text-emerald-300">{list.filter((b) => b.active).length}</div><div className="text-xs font-semibold text-slate-400">Visibles</div></div>
      </div>
      {msg && !open && <p role="status" className="rounded-xl border border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">{msg}</p>}

      {loading ? <div className="skeleton h-48 rounded-2xl" /> : list.length === 0 ? (
        <div className={card + ' border-dashed p-8 text-center sm:p-12'}>
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-cyan-400/10 text-2xl text-cyan-300"><MdImage /></span>
          <h3 className="mt-4 font-bold text-white">Todavía no hay banners propios</h3>
          <p className="mt-1 text-sm text-slate-400">La tienda conserva sus banners de ejemplo hasta que agregues uno.</p>
          <button type="button" onClick={() => setOpen(true)} className="mt-4 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-4 py-2.5 text-sm font-bold text-cyan-200">Crear primer banner</button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((b, i) => (
            <article key={b.id} className={card + ' overflow-hidden'}>
              <div className="relative bg-[#081525]">
                <img src={b.thumb} alt={'Banner de inicio ' + (i + 1)} className={'aspect-[8/3] w-full object-cover ' + (!b.active ? 'opacity-45' : '')} />
                <span className={'absolute left-3 top-3 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide backdrop-blur ' + (b.active ? 'bg-emerald-400/90 text-emerald-950' : 'bg-slate-800/90 text-slate-200')}>
                  {b.active ? 'Visible' : 'Oculto'} · posición {i + 1}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 p-3 sm:p-4">
                <button className={action} disabled={busy || i === 0} onClick={() => act('PATCH', { id: b.id, dir: 'up' })}><MdArrowUpward /> Subir</button>
                <button className={action} disabled={busy || i === list.length - 1} onClick={() => act('PATCH', { id: b.id, dir: 'down' })}><MdArrowDownward /> Bajar</button>
                <button className={action} disabled={busy} onClick={() => act('PATCH', { id: b.id, active: !b.active })}>{b.active ? <MdVisibilityOff /> : <MdVisibility />}{b.active ? 'Ocultar' : 'Mostrar'}</button>
                <button className={action + ' ml-auto border-red-400/20 text-red-300 hover:bg-red-400/10'} disabled={busy} onClick={() => confirm('¿Borrar este banner?') && act('DELETE', { id: b.id })} aria-label="Borrar banner"><MdDeleteOutline className="text-base" /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      {open && <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-5" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) closeForm(); }}>
        <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="banner-dialog-title" className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0B1F36] p-5 shadow-2xl sm:rounded-3xl sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div><p className="text-xs font-bold uppercase tracking-[.16em] text-cyan-300">Carrusel principal</p><h3 id="banner-dialog-title" className="mt-1 text-xl font-extrabold text-white">Agregar banner</h3><p className="mt-1 text-sm text-slate-400">Elige una imagen horizontal para la portada de la tienda.</p></div>
            <button type="button" aria-label="Cerrar" disabled={busy} onClick={closeForm} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 text-slate-300"><MdClose className="text-xl" /></button>
          </div>
          <div className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[#071525]">
            {preview ? <img src={preview} alt="Vista previa del banner" className="aspect-[8/3] w-full object-cover" /> : <button type="button" onClick={() => fileRef.current?.click()} className="flex aspect-[8/3] w-full flex-col items-center justify-center gap-2 text-slate-400"><MdImage className="text-3xl" /><span className="text-sm font-semibold">Seleccionar imagen</span><span className="text-xs">Formato horizontal · hasta 5 MB</span></button>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={selectFile} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 truncate text-xs text-slate-400">{file ? file.name : 'Recomendado: 1600 × 600 px (relación 8:3).'}</p>
            <button type="button" onClick={() => fileRef.current?.click()} className={action}>{file ? 'Cambiar imagen' : 'Elegir imagen'}</button>
          </div>
          {msg && <p role="status" className="mt-4 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 py-2.5 text-sm text-cyan-100">{msg}</p>}
          <div className="mt-5 flex justify-end gap-2 border-t border-white/10 pt-4">
            <button type="button" disabled={busy} onClick={closeForm} className={action + ' px-4'}>Cancelar</button>
            <button type="button" disabled={busy || !file} onClick={saveBanner} className="min-h-10 rounded-xl bg-cyan-400 px-4 text-sm font-extrabold text-slate-950 disabled:opacity-50">{busy ? 'Guardando...' : 'Guardar banner'}</button>
          </div>
        </section>
      </div>}
    </div>
  );
}
