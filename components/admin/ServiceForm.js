'use client';
import { useEffect, useRef, useState } from 'react';

const ERR = {
  nombre_invalido: 'Escribe un nombre',
  existe: 'Ya existe un juego con ese nombre',
  paquetes_invalidos: 'Revisa los paquetes: cada uno necesita nombre y precio mayor a 0',
};
const inp = 'w-full rounded-xl border border-white/15 bg-[#081A2F]/70 px-4 py-3 text-white outline-none focus:border-cyan-400/70 disabled:opacity-50';
const lab = 'mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-400';
const mini = 'rounded-xl border border-cyan-400/20 bg-[#163554]/70 px-3 py-2 text-xs font-bold text-slate-200 active:scale-95 disabled:opacity-40';
const btn = 'w-full rounded-2xl bg-gradient-to-r from-[#00D9FF] to-[#007BFF] py-3 font-bold text-slate-950 active:scale-95 disabled:opacity-50';
const sec = 'space-y-3 rounded-2xl border border-white/10 bg-[#0d2440]/60 p-4';
const EMPTY = { name: '', kind: 'directa', idLabel: 'ID de jugador', badge: '', popular: false, packages: [{ label: '', price: '' }] };
const ID_SUGGEST = ['ID de jugador', 'Player ID', 'UID', 'Correo'];
const KINDS = [['directa', 'Recarga directa'], ['tarjeta', 'Tarjeta']];
const BADGES = [['', 'Ninguna'], ['promo', 'PROMO'], ['nuevo', 'NUEVO']];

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

const num = (v) => Number(String(v).replace(',', '.'));
const filled = (f) => f.packages.filter((p) => p.label.trim() || String(p.price).trim());

function problems(f) {
  const out = [];
  if (!f.name.trim()) out.push('Falta el nombre del juego');
  const rows = filled(f);
  if (!rows.length) out.push('Agrega al menos un paquete');
  else if (rows.some((p) => !p.label.trim() || !(num(p.price) > 0))) out.push('Cada paquete necesita nombre y precio mayor a 0');
  return out;
}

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

function Seg({ value, onChange, options }) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-2">
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          className={
            'rounded-xl border px-2 py-3 text-xs font-bold ' +
            (value === id ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200' : 'border-white/10 bg-[#102B49] text-slate-400')
          }
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export default function ServiceForm({ game = null, onDone = () => {} }) {
  const [form, setForm] = useState(game ? fromGame(game) : null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [tried, setTried] = useState(false);
  const dialogRef = useRef(null);
  const isFormOpen = Boolean(form);

  useEffect(() => {
    if (!game && form) dialogRef.current?.querySelector('input')?.focus();
  }, [game, isFormOpen]);

  useEffect(() => {
    if (game || !form) return;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) {
        setForm(null);
        setTried(false);
        setMsg('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [game, form, busy]);

  const setPk = (i, key, val) =>
    setForm({ ...form, packages: form.packages.map((p, j) => (j === i ? { ...p, [key]: val } : p)) });

  const save = async () => {
    setTried(true);
    if (problems(form).length) return;
    const packages = filled(form).map((p) => ({ id: p.id, label: p.label.trim(), price: num(p.price) }));
    const name = form.name.trim();
    setBusy(true);
    setMsg('');
    const r = form.slug
      ? await call('PATCH', { slug: form.slug, edit: { name, popular: form.popular, kind: form.kind, idLabel: form.idLabel, badge: form.badge, packages } })
      : await call('POST', { name, kind: form.kind, idLabel: form.idLabel, badge: form.badge, packages });
    if (r.ok) {
      setMsg('Guardado ✔');
      if (!game) {
        setForm(null);
        setTried(false);
      }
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
      <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 text-sm font-extrabold text-slate-950 shadow-lg shadow-cyan-500/15 transition hover:bg-cyan-300 active:scale-[.98]" onClick={() => setForm(EMPTY)}>
        <span aria-hidden="true" className="text-lg leading-none">+</span> Agregar juego
      </button>
    );
  }

  const probs = tried ? problems(form) : [];
  const count = filled(form).length;

  const content = (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[.16em] text-cyan-300">Catálogo</p>
        <h3 id={!game ? 'new-game-title' : undefined} className="mt-1 text-xl font-extrabold text-white">{game ? 'Datos del juego' : 'Agregar juego'}</h3>
        <p className="mt-1 text-sm text-slate-400">Configura la ficha y sus primeros paquetes.</p>
      </div>

      <div className={sec}>
        <div>
          <label className={lab}>Nombre del juego</label>
          <input className={inp} placeholder="Ej. Honor of Kings" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className={lab}>Tipo</label>
          <Seg value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} options={KINDS} />
        </div>
      </div>

      <div className={sec}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-white">Paquetes</p>
          <p className="text-xs text-slate-400">{count === 1 ? '1 paquete' : count + ' paquetes'}</p>
        </div>
        <div className="flex gap-2 px-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
          <span className="flex-1">Nombre</span>
          <span className="w-28">Precio (Bs)</span>
          <span className="w-9" />
        </div>
        {form.packages.map((p, i) => (
          <div key={i} className="flex gap-2">
            <input className={inp} placeholder="Ej. 100 diamantes" value={p.label} onChange={(e) => setPk(i, 'label', e.target.value)} />
            <input className={inp + ' !w-28'} placeholder="0" inputMode="decimal" value={p.price} onChange={(e) => setPk(i, 'price', e.target.value)} />
            <button
              type="button"
              aria-label="Quitar paquete"
              className={mini + ' w-9 text-red-300'}
              onClick={() => setForm({ ...form, packages: form.packages.length > 1 ? form.packages.filter((_, j) => j !== i) : [{ label: '', price: '' }] })}
            >
              ✕
            </button>
          </div>
        ))}
        <button type="button" className={mini} onClick={() => setForm({ ...form, packages: [...form.packages, { label: '', price: '' }] })}>
          + Agregar paquete
        </button>
      </div>

      <details className={sec}>
        <summary className="cursor-pointer text-sm font-bold text-slate-300">Más opciones</summary>
        <div className="mt-3 space-y-4">
          <div>
            <label className={lab}>Texto del campo que pide la tienda</label>
            <input className={inp} placeholder="Ej. ID de jugador" value={form.idLabel} onChange={(e) => setForm({ ...form, idLabel: e.target.value })} />
            <div className="mt-2 flex flex-wrap gap-2">
              {ID_SUGGEST.map((s) => (
                <button key={s} type="button" className={mini} onClick={() => setForm({ ...form, idLabel: s })}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={lab}>Etiqueta en la tienda</label>
            <Seg value={form.badge} onChange={(v) => setForm({ ...form, badge: v })} options={BADGES} />
          </div>
        </div>
      </details>

      {game && (
        <label className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0d2440]/60 px-4 py-3 text-sm text-slate-300">
          <input type="checkbox" checked={Boolean(form.popular)} onChange={(e) => setForm({ ...form, popular: e.target.checked })} />
          Mostrar en Populares del inicio
        </label>
      )}

      {!game && <p className="text-xs text-slate-400">La foto se sube después, en Administrar juego → Imágenes.</p>}

      {probs.length > 0 && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-200">
          {probs.map((m) => (
            <p key={m}>• {m}</p>
          ))}
        </div>
      )}
      {msg && <p className="text-center text-sm text-white/70">{msg}</p>}

      <div className="flex gap-2 border-t border-white/10 pt-4">
        {!game && (
          <button type="button" className={mini + ' flex-1 !py-3'} disabled={busy} onClick={() => { setForm(null); setTried(false); setMsg(''); }}>
            Cancelar
          </button>
        )}
        {game && (
          <button type="button" className={mini + ' !py-3 text-red-300'} disabled={busy} onClick={del}>
            Borrar juego
          </button>
        )}
        <button type="button" className={btn + ' flex-[2]'} disabled={busy} onClick={save}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </div>
  );

  if (!game) {
    return (
      <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) { setForm(null); setTried(false); setMsg(''); } }}>
        <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="new-game-title" className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0B1F36] p-5 shadow-2xl sm:rounded-3xl sm:p-6">
          {content}
        </section>
      </div>
    );
  }
  return content;
}
