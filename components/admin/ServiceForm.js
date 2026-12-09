'use client';
import { useState } from 'react';

const ERR = {
  nombre_invalido: 'Escribe un nombre',
  existe: 'Ya existe un juego con ese nombre',
  paquetes_invalidos: 'Revisa los paquetes: cada uno necesita nombre y precio mayor a 0',
};
const inp = 'w-full rounded-2xl border border-white/15 bg-[#081A2F]/70 px-4 py-3 text-white outline-none focus:border-cyan-400/70 disabled:opacity-50';
const mini = 'rounded-xl border border-cyan-400/20 bg-[#163554]/70 px-3 py-2 text-xs font-bold text-slate-200 active:scale-95 disabled:opacity-40';
const btn = 'w-full rounded-2xl bg-gradient-to-r from-[#00D9FF] to-[#007BFF] py-3 font-bold text-slate-950 active:scale-95 disabled:opacity-50';
const EMPTY = { name: '', kind: 'directa', idLabel: 'ID de jugador', badge: '', popular: false, packages: [{ label: '', price: '' }] };

const fromGame = (g) => ({
  slug: g.slug,
  name: g.name,
  kind: g.kind || 'directa',
  idLabel: g.idLabel || '',
  badge: g.badge || '',
  popular: Boolean(g.popular),
  packages: g.packages.length
    ? g.packages.map((p) => ({ id: p.id, label: p.label, price: String(p.price) }))
    : [{ label: '', price: '' }],
});

async function call(method, body) {
  const r = await fetch('/api/admin/servicios', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let d = {};
  try {
    d = await r.json();
  } catch (e) {}
  return { ok: r.ok, error: d.error, pedidos: d.pedidos };
}

export default function ServiceForm({ game = null, onDone = () => {} }) {
  const [form, setForm] = useState(game ? fromGame(game) : null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const setPk = (i, key, val) =>
    setForm({ ...form, packages: form.packages.map((p, j) => (j === i ? { ...p, [key]: val } : p)) });

  const save = async () => {
    const packages = form.packages
      .filter((p) => p.label.trim() || String(p.price).trim())
      .map((p) => ({ id: p.id, label: p.label, price: Number(p.price) }));
    setBusy(true);
    setMsg('');
    const r = form.slug
      ? await call('PATCH', { slug: form.slug, edit: { name: form.name, popular: form.popular, kind: form.kind, idLabel: form.idLabel, badge: form.badge, packages } })
      : await call('POST', { name: form.name, kind: form.kind, idLabel: form.idLabel, badge: form.badge, packages });
    if (r.ok) {
      setMsg('Guardado ✔');
      if (!game) setForm(null);
      await onDone();
    } else {
      setMsg(ERR[r.error] || 'Error al guardar');
    }
    setBusy(false);
  };

  const del = async () => {
    if (!confirm('¿Borrar "' + game.name + '"? Se quitan también sus paquetes, su foto y sus ajustes.')) return;
    setBusy(true);
    setMsg('');
    let r = await call('DELETE', { slug: game.slug });
    if (!r.ok && r.error === 'tiene_pedidos') {
      const ok = confirm('Tiene ' + r.pedidos + ' pedido(s). Se conservan, pero en el panel puede verse su código en vez del nombre. ¿Borrar de todos modos? (Para quitarlo sin borrar, ponlo en Mantenimiento u Oculto.)');
      if (!ok) {
        setBusy(false);
        return;
      }
      r = await call('DELETE', { slug: game.slug, force: true });
    }
    if (r.ok) await onDone();
    else setMsg('Error al borrar');
    setBusy(false);
  };

  if (!form) {
    return (
      <button type="button" className={btn + ' mb-4'} onClick={() => setForm(EMPTY)}>
        + Nuevo juego
      </button>
    );
  }

  return (
    <div className={(game ? '' : 'mb-4 rounded-2xl border border-cyan-400/15 bg-[#122B49] p-4 ') + 'space-y-3'}>
      <h3 className="font-bold text-white">{game ? 'Datos del juego' : 'Nuevo juego'}</h3>
      <input className={inp} placeholder="Nombre (ej. Honor of Kings)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <select className={inp} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
        <option value="directa">Recarga directa</option>
        <option value="tarjeta">Tarjeta</option>
      </select>
      <p className="pt-1 text-sm font-bold text-white/70">Paquetes</p>
      {form.packages.map((p, i) => (
        <div key={i} className="flex gap-2">
          <input className={inp} placeholder="Ej. 100 💎" value={p.label} onChange={(e) => setPk(i, 'label', e.target.value)} />
          <input className={inp + ' !w-28'} placeholder="Bs" inputMode="decimal" value={p.price} onChange={(e) => setPk(i, 'price', e.target.value)} />
          <button type="button" className={mini + ' text-red-300'} onClick={() => setForm({ ...form, packages: form.packages.filter((_, j) => j !== i) })}>✕</button>
        </div>
      ))}
      <button type="button" className={mini} onClick={() => setForm({ ...form, packages: [...form.packages, { label: '', price: '' }] })}>+ Paquete</button>
      <details className="rounded-2xl border border-white/10 p-3">
        <summary className="cursor-pointer text-sm font-bold text-slate-300">Más opciones</summary>
        <div className="mt-3 space-y-3">
          <input className={inp} placeholder="Texto del campo (ej. ID de jugador)" value={form.idLabel} onChange={(e) => setForm({ ...form, idLabel: e.target.value })} />
          <select className={inp} value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })}>
            <option value="">Sin etiqueta</option>
            <option value="promo">PROMO</option>
            <option value="nuevo">NUEVO</option>
          </select>
          {form.slug && (
            <label className="flex items-center gap-3 text-sm text-slate-300">
              <input type="checkbox" checked={Boolean(form.popular)} onChange={(e) => setForm({ ...form, popular: e.target.checked })} />
              Mostrar en Populares del inicio
            </label>
          )}
        </div>
      </details>
      {!game && <p className="text-xs text-slate-400">La foto la subes después, en Administrar juego → Imágenes.</p>}
      {msg && <p className="text-center text-sm text-white/70">{msg}</p>}
      <div className="flex gap-2 pt-1">
        {!game && <button type="button" className={mini + ' flex-1 !py-3'} disabled={busy} onClick={() => setForm(null)}>Cancelar</button>}
        {game && <button type="button" className={mini + ' !py-3 text-red-300'} disabled={busy} onClick={del}>Borrar</button>}
        <button type="button" className={btn + ' flex-[2]'} disabled={busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </div>
  );
}
