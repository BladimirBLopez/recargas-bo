'use client';

import { useEffect, useState } from 'react';
import { MdEdit, MdCheck, MdClose, MdExpandMore } from 'react-icons/md';

const btn = 'rounded-xl border border-cyan-400/25 bg-[#163554] px-3 py-2 text-xs font-bold text-white disabled:opacity-40';
const inp = 'w-full min-w-0 rounded-xl border border-white/15 bg-[#081A2F] px-3 py-2.5 text-sm text-white';

export default function PackageSectionsEditor({
  game, onChanged, renderPackage
}) {
  const [sections, setSections] = useState([]);
  const [links, setLinks] = useState({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState('');
  const [selectedId, setSelectedId] = useState('rec');

  async function load() {
    const r = await fetch(
      '/api/admin/secciones?slug=' +
      encodeURIComponent(game.slug),
      { cache: 'no-store' }
    );
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'Error');
    setSections(d.sections || []);
    setLinks(d.assignments || {});
  }

  useEffect(() => {
    setSections([]);
    setLinks({});
    load().catch(() => setMsg('Error cargando secciones'));
  }, [game.slug]);

  async function send(method, body, path = '') {
    if (busy) return false;
    setBusy(true);
    setMsg('');

    try {
      const r = await fetch('/api/admin/secciones' + path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: game.slug,
          ...body
        })
      });

      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Error');

      await load();

      setMsg('Guardado correctamente');
      return true;
    } catch (e) {
      setMsg(({ nombre_invalido: 'Ese nombre no es válido.', nombre_repetido: 'Ya existe una sección con ese nombre.', datos_invalidos: 'Revisa los datos.', no_autorizado: 'Tu sesión venció. Vuelve a entrar al panel.' })[e.message] || 'Error: ' + e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveName(s) {
    const n = editName.replace(/\s+/g, ' ').trim();
    if (!n) return;
    if (n === s.name) {
      setEditId(null);
      return;
    }
    const ok = await send('PATCH', { id: s.id, name: n });
    if (ok) setEditId(null);
  }

  const custom = sections
    .filter(s => s.id !== 'rec' && s.id !== 'pass')
    .sort((a, b) => Number(a.sort) - Number(b.sort));

  const groups = [
    { id: 'rec', name: sections.find(x => x.id === 'rec')?.name || 'Recargas', active: true, fixed: true },
    { id: 'pass', name: sections.find(x => x.id === 'pass')?.name || 'Pases', active: true, fixed: true },
    ...custom
  ];

  function groupOf(p) {
    const id = links[p.id];

    if (id === 'rec' || id === 'pass') return id;
    if (custom.some(s => s.id === id)) return id;

    return /pase/i.test(p.label) ? 'pass' : 'rec';
  }

  const visibleGroups = groups.filter(s =>
    game.packages.some(p => groupOf(p) === s.id)
  );

  useEffect(() => {
    if (!visibleGroups.some(s => s.id === selectedId)) {
      setSelectedId(visibleGroups[0]?.id || '');
    }
  }, [game.slug, sections, links, game.packages, selectedId]);

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Secciones de paquetes" className="flex gap-2 overflow-x-auto border-b border-white/10 pb-2">
        {visibleGroups.map(s => {
          const count = game.packages.filter(p => groupOf(p) === s.id).length;
          return <button key={s.id} type="button" role="tab" aria-selected={selectedId === s.id} onClick={() => setSelectedId(s.id)} className={'shrink-0 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ' + (selectedId === s.id ? 'bg-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/10' : 'border border-white/10 bg-[#0C1D32]/60 text-slate-400 hover:text-white')}>
            {s.name}<span className={'ml-2 rounded-full px-1.5 py-0.5 text-[10px] ' + (selectedId === s.id ? 'bg-slate-950/15' : 'bg-white/[.07]')}>{count}</span>
          </button>;
        })}
      </div>
      {visibleGroups.filter(s => s.id === selectedId).map(s => {
        const items = game.packages.filter(
          p => groupOf(p) === s.id
        );

        return (
          <div
            key={s.id}
            className="space-y-3 rounded-2xl border border-cyan-400/20 bg-[#102B49] p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                {editId === s.id ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      className={inp}
                      value={editName}
                      maxLength={40}
                      autoFocus
                      onChange={e => setEditName(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') saveName(s);
                        if (e.key === 'Escape') setEditId(null);
                      }}
                    />
                    <button className={btn} disabled={busy || !editName.trim()}
                      aria-label="Guardar nombre" onClick={() => saveName(s)}>
                      <MdCheck className="text-base" />
                    </button>
                    <button className={btn} disabled={busy}
                      aria-label="Cancelar" onClick={() => setEditId(null)}>
                      <MdClose className="text-base" />
                    </button>
                  </div>
                ) : (
                  <h3 className="flex items-center gap-1.5 font-bold text-white">
                    {s.name}
                    {!s.active && ' (Oculta)'}
                    <button
                      aria-label="Editar nombre de la sección"
                      className="grid h-7 w-7 place-items-center rounded-lg border border-cyan-400/25 bg-[#163554] text-slate-200 disabled:opacity-50"
                      disabled={busy}
                      onClick={() => {
                        setEditId(s.id);
                        setEditName(s.name);
                      }}
                    >
                      <MdEdit className="text-sm" />
                    </button>
                  </h3>
                )}
                <p className="text-xs text-slate-400">{items.length} paquetes en esta sección</p>
              </div>

              {!s.fixed && (
                <details className="group relative">
                  <summary className={btn + ' list-none cursor-pointer'}>Más</summary>
                  <div className="absolute right-0 z-10 mt-1 flex min-w-36 flex-col gap-1 rounded-xl border border-white/10 bg-[#0B1F36] p-2 shadow-xl">
                  <button className={btn} disabled={busy}
                    onClick={() => send('PATCH', {
                      id: s.id, active: !s.active
                    })}>
                    {s.active ? 'Ocultar' : 'Mostrar'}
                  </button>
                  <button className={btn} disabled={busy}
                    onClick={() => {
                      const n = prompt('Orden', String(s.sort));
                      if (n !== null && /^\d{1,4}$/.test(n))
                        send('PATCH', {
                          id: s.id, sort: Number(n)
                        });
                    }}>
                    Orden
                  </button>
                  <button className={btn + ' text-red-300'} disabled={busy}
                    onClick={() => {
                      if (confirm('¿Eliminar sección? Los paquetes se conservan.'))
                        send('DELETE', { id: s.id });
                    }}>
                    Eliminar
                  </button>
                  </div>
                </details>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.length === 0 && (
              <p className="text-xs text-slate-400">
                Esta sección todavía no tiene paquetes.
              </p>
            )}

            {items.map(p => (
              <div key={p.id} className="min-w-0 space-y-2">
                {renderPackage?.(p)}

                <details className="group text-right">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-cyan-200">Ubicación <MdExpandMore className="transition-transform group-open:rotate-180" /></summary>
                  <select
                    aria-label={'Ubicación de ' + p.label}
                    className={inp + ' mt-2 !w-auto max-w-full'}
                    disabled={busy}
                    value={links[p.id] || ''}
                    onChange={e => send('PATCH', {
                      packageId: p.id,
                      sectionId: e.target.value || null
                    }, '/asignar')}
                  >
                    <option value="">Automático</option>
                    <option value="rec">{groups[0].name}</option>
                    <option value="pass">{groups[1].name}</option>
                    {custom.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </details>
              </div>
            ))}

            </div>
          </div>
        );
      })}

      {msg && (
        <p className="text-xs text-cyan-200">{msg}</p>
      )}
    </div>
  );
}
