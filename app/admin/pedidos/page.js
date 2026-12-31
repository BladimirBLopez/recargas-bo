'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import {
  MdContentCopy, MdCheck, MdSearch, MdPendingActions, MdPaid, MdLocalShipping,
  MdListAlt, MdClose, MdPerson, MdInbox, MdChatBubbleOutline, MdFilterList, MdCancel, MdReplay, MdFileDownload, MdExpandMore,
} from 'react-icons/md';
import { SITE_NAME } from '@/data/games';
import { useAdmin } from '@/components/admin/AdminShell';
import { ST, fmt, ago, pretty, bs } from '@/components/admin/ui';

const TABS = [
  ['PAGADO', 'Por entregar', MdPaid],
  ['PENDIENTE', 'Sin pagar', MdPendingActions],
  ['ENTREGADO', 'Entregados', MdLocalShipping],
  ['cerrados', 'Cancelados', MdCancel],
  ['todos', 'Todos', MdListAlt],
];

function boDate(back = 0) {
  return new Date(Date.now() - 4 * 3600 * 1000 - back * 86400 * 1000).toISOString().slice(0, 10);
}

function msg(o) {
  const hi = o.nickname ? 'Hola ' + o.nickname + '! ' : 'Hola! ';
  const item = pretty(o.game_slug) + ' (' + o.package_label + ') por ' + bs(o.price);
  if (o.status === 'ENTREGADO')
    return hi + 'Tu recarga de ' + item + ' ya fue entregada. Pedido ' + o.code + '. Gracias por tu compra en ' + SITE_NAME + '!';
  if (o.status === 'PAGADO')
    return hi + 'Recibimos tu pago de ' + item + '. Estamos procesando tu recarga, en breve te avisamos. Pedido ' + o.code + '.';
  return hi + 'Tu pedido ' + o.code + ' de ' + item + ' está pendiente de pago. Cuando pagues, envíame el comprobante para entregarte tu recarga.';
}

export default function Pedidos() {
  const { data, reload } = useAdmin();
  const [tab, setTab] = useState('PAGADO');
  const [game, setGame] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [qd, setQd] = useState('');
  const [limit, setLimit] = useState(30);
  const [res, setRes] = useState({ orders: [], more: false, total: 0, vendido: 0, games: [] });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(0);
  const [copied, setCopied] = useState(null);
  const [err, setErr] = useState('');
  const [showF, setShowF] = useState(false);
  const [open, setOpen] = useState(null);
  const turno = useRef(0);

  // Permite abrir una pestana o un pedido desde Inicio.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (TABS.some(([k]) => k === p.get('tab'))) setTab(p.get('tab'));
    if (p.get('q')) { setSearch(p.get('q')); setQd(p.get('q')); }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQd(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    const mio = ++turno.current; // una respuesta vieja nunca reemplaza a la nueva
    const p = new URLSearchParams({ status: tab, limit: String(limit) });
    if (game) p.set('game', game);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (qd) p.set('q', qd);
    try {
      const r = await fetch('/api/admin/pedidos?' + p.toString(), { cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (mio !== turno.current) return;
      if (r.ok) {
        setRes(d);
        setErr('');
      } else setErr('Error al cargar los pedidos (' + r.status + ')');
    } catch (e) {
      if (mio !== turno.current) return;
      setErr('Sin conexión');
    }
    setReady(true);
  }, [tab, game, from, to, qd, limit]);

  useEffect(() => {
    setLimit(30);
    setReady(false);
  }, [tab, game, from, to, qd]);

  useEffect(() => {
    load();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 15000);
    return () => clearInterval(t);
  }, [load]);

  async function patch(id, status) {
    const r = await fetch('/api/admin/pedidos', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    return r.ok;
  }

  async function retryRels(o) {
    if (!window.confirm('Reintentar el pedido ' + o.code + ' en Rels Store? Se usara la misma referencia idempotente.')) return;
    setErr('');
    setBusy(o.id);
    try {
      const r = await fetch('/api/admin/pedidos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: o.id, action: 'retry_rels' }),
      });
      const d = await r.json().catch(() => ({}));
      const failure = !r.ok || !d.ok
        ? 'No se pudo reintentar en Rels (' + (d.error || r.status) + ').'
        : '';
      await load();
      if (failure) setErr(failure);
      reload();
    } catch {
      setErr('Sin conexion al reintentar en Rels.');
    }
    setBusy(0);
  }

  async function change(o, next) {
    if (next === 'CANCELADO' && !window.confirm('Cancelar el pedido ' + o.code + '?')) return;
    if (next === 'ENTREGADO' && o.discount === true && !window.confirm('Confirma que la oferta de Rels ya fue comprada y entregada para el pedido ' + o.code + '?')) return;
    if (next === 'ENTREGADO' && o.discount !== true && /^(error|incierto)/.test(String(o.co_status || '')) && !window.confirm('CentralOne no confirma la entrega de ' + o.code + '. Ya lo entregaste manualmente?')) return;
    setErr('');
    setBusy(o.id);
    try {
      if (!(await patch(o.id, next))) setErr('No se pudo cambiar el estado');
      await load();
      reload();
    } catch (e) {
      setErr('Sin conexión');
    }
    setBusy(0);
  }

  async function both(o) {
    setErr('');
    setBusy(o.id);
    try {
      const a = await patch(o.id, 'PAGADO');
      const b = a ? (o.payment_mode === 'AUTOMATICO' ? true : await patch(o.id, 'ENTREGADO')) : false;
      if (!b) setErr('No se pudo completar el pedido ' + o.code);
      await load();
      reload();
    } catch (e) {
      setErr('Sin conexión');
    }
    setBusy(0);
  }

  function copy(key, text) {
    try {
      navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch (e) {}
  }

  function exportCsv() {
    const p = new URLSearchParams({ status: tab, format: 'csv' });
    if (game) p.set('game', game);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (qd) p.set('q', qd);
    window.location.href = '/api/admin/pedidos?' + p.toString();
  }

  const chips = [
    ['Hoy', boDate(0), boDate(0)],
    ['7 días', boDate(6), boDate(0)],
    ['Este mes', boDate(0).slice(0, 8) + '01', boDate(0)],
  ];
  const nFilters = (game ? 1 : 0) + (from || to ? 1 : 0);
  // Por entregar: el que mas espera va primero.
  const shown = tab === 'PAGADO' && !res.more ? [...res.orders].reverse() : res.orders;

  return (
    <div className="space-y-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 no-scrollbar">
        {TABS.map(([k, label, Icon]) => {
          const on = tab === k;
          const c = data?.counts;
          const n = k === 'cerrados' ? (c ? (c.CANCELADO || 0) + (c.EXPIRADO || 0) : undefined) : c?.[k];
          return (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={
                'flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold transition ' +
                (on
                  ? 'border-transparent bg-gradient-to-r from-yellow-300 to-orange-400 text-black'
                  : 'border-white/10 bg-white/5 text-white/80')
              }
            >
              {label}
              {n !== undefined && <span className={'rounded-full px-1.5 text-xs ' + (on ? 'bg-black/20' : 'bg-white/10')}>{n}</span>}
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <MdSearch className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xl text-white/40" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Código, ID o nickname"
            className="w-full rounded-2xl border border-white/10 bg-white/5 py-3 pl-11 pr-10 text-sm text-white outline-none focus:border-yellow-300/50"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50">
              <MdClose className="text-xl" />
            </button>
          )}
        </div>
        <button
          onClick={() => setShowF((v) => !v)}
          className={
            'relative flex items-center gap-1.5 rounded-2xl border px-4 text-sm font-bold ' +
            (showF || nFilters ? 'border-yellow-300/40 bg-yellow-300/10 text-yellow-300' : 'border-white/10 bg-white/5 text-white/80')
          }
        >
          <MdFilterList className="text-xl" /> Filtros
          {nFilters > 0 && <span className="rounded-full bg-yellow-300 px-1.5 text-xs text-black">{nFilters}</span>}
        </button>
      </div>

      {showF && (
        <div className="mb-3 space-y-3 rounded-2xl border border-white/10 bg-zinc-950/80 p-4">
          <div className="flex flex-wrap gap-2">
            {chips.map(([label, f, t]) => {
              const on = from === f && to === t;
              return (
                <button
                  key={label}
                  onClick={() => {
                    setFrom(f);
                    setTo(t);
                  }}
                  className={'rounded-full border px-3 py-1 text-xs font-bold ' + (on ? 'border-transparent bg-yellow-300 text-black' : 'border-white/10 bg-white/5 text-white/70')}
                >
                  {label}
                </button>
              );
            })}
            <button
              onClick={() => {
                setFrom('');
                setTo('');
                setGame('');
              }}
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-bold text-white/70"
            >
              Limpiar
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-white/50">
              Desde
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none [color-scheme:dark]"
              />
            </label>
            <label className="text-xs text-white/50">
              Hasta
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none [color-scheme:dark]"
              />
            </label>
          </div>
          <label className="block text-xs text-white/50">
            Juego
            <select
              value={game}
              onChange={(e) => setGame(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white outline-none"
            >
              <option value="">Todos los juegos</option>
              {(res.games || []).map((s) => (
                <option key={s} value={s}>
                  {pretty(s)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {ready && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#10223B]/80 px-4 py-3 text-xs text-slate-300">
          <span className="flex items-center gap-3">
            {res.total} pedidos
            <button
              onClick={exportCsv}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs font-bold text-white/80 active:scale-95"
            >
              <MdFileDownload className="text-base" /> CSV
            </button>
          </span>
          <span>
            Vendido: <b className="text-emerald-300">{bs(res.vendido)}</b>
          </span>
        </div>
      )}

      {err && <div className="mb-4 rounded-2xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{err}</div>}

      {!ready && <div className="skeleton h-32 rounded-2xl" />}

      {ready && shown.length === 0 && (
        <div className="grid place-items-center rounded-2xl border border-dashed border-white/10 py-16 text-white/40">
          <MdInbox className="mb-2 text-5xl" />
          <p className="text-sm">No hay pedidos aquí.</p>
        </div>
      )}

      <div className="space-y-3">
        {shown.map((o) => {
          const st = ST[o.status] || ST.EXPIRADO;
          const working = busy === o.id;
          const relsProblem = o.discount === true && ['error', 'incierto', 'devuelto'].includes(String(o.rels_status || ''));
          const problema = o.status === 'PAGADO' && (relsProblem || (o.discount !== true && /^(error|incierto|failed|partially|refunded)/.test(String(o.co_status || ''))));
          const isOpen = open === o.id;
          const auto = o.payment_mode === 'AUTOMATICO';
          return (
            <div key={o.id} className={'overflow-hidden rounded-2xl border bg-zinc-950/80 ' + (isOpen ? 'border-cyan-400/45' : 'border-white/10')}>
              <button
                onClick={() => setOpen(isOpen ? null : o.id)}
                aria-expanded={isOpen}
                className="flex w-full items-start gap-3 px-4 py-3.5 text-left"
              >
                <span className={'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ' + (problema ? 'bg-red-500' : st.bar)} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold leading-snug text-white">{pretty(o.game_slug)} · {o.package_label}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/50">
                    <span className="font-mono">{o.code}</span>
                    <span>{ago(o.created_at)}</span>
                    {o.metodo && <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold text-white/80">{o.metodo}</span>}
                  </div>
                  {o.discount === true && o.status === 'PAGADO' && (
                    <div className={'mt-1.5 text-xs font-semibold ' + (problema ? 'text-red-300' : 'text-amber-300')}>
                      {o.rels_status === 'devuelto'
                        ? 'Rels devolvió el pedido · revisar devolución al cliente'
                        : problema
                          ? 'La entrega Rels requiere revisión'
                          : 'Oferta por ID · entrega manual pendiente'}
                    </div>
                  )}
                  {problema && o.discount !== true && (
                    <div className="mt-1.5 text-xs font-semibold text-red-300">
                      {o.co_status === 'incierto' ? 'Central One no respondió. Revisa el portal antes de repetir.' : 'Falló la entrega automática. Entrégalo a mano.'}
                    </div>
                  )}
                  {o.status === 'PAGADO' && o.co_status === 'confirmed' && o.discount !== true && <div className="mt-1.5 text-xs font-semibold text-sky-300">Recarga en camino</div>}
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-base font-bold text-white">{bs(o.price)}</div>
                  <span className={'mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ' + (problema ? ST.CANCELADO.badge : st.badge)}>
                    {problema ? 'Con problema' : st.label}
                  </span>
                </div>
                <MdExpandMore className={'mt-0.5 shrink-0 text-xl text-white/40 transition-transform ' + (isOpen ? 'rotate-180' : '')} />
              </button>

              {o.status === 'PAGADO' && !isOpen && (
                <div className="grid grid-cols-2 gap-2 px-4 pb-3.5">
                  {o.discount === true && (
                    <a
                      href="https://app.relsstore.pe/tienda/free-fire-latam"
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => copy('q' + o.id, o.player_id)}
                      className="col-span-2 flex min-h-[48px] items-center justify-center rounded-xl bg-gradient-to-r from-yellow-300 to-orange-400 px-3 text-sm font-bold text-black"
                    >
                      Abrir Rels para comprar (ID copiado)
                    </a>
                  )}
                  <button
                    onClick={() => copy('q' + o.id, o.player_id)}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-sm font-semibold text-white active:scale-95"
                  >
                    {copied === 'q' + o.id ? <MdCheck /> : <MdContentCopy />}
                    <span className="truncate font-mono">{copied === 'q' + o.id ? 'ID copiado' : o.player_id}</span>
                  </button>
                  <button
                    disabled={working}
                    onClick={() => change(o, 'ENTREGADO')}
                    className="min-h-[44px] rounded-xl bg-emerald-400 px-3 text-sm font-bold text-black disabled:opacity-50"
                  >
                    {working ? 'Guardando…' : 'Marcar entregado'}
                  </button>
                </div>
              )}

              {isOpen && (
                <div className="space-y-3 border-t border-cyan-400/15 bg-[#09192E]/70 px-4 pb-4 pt-4 md:px-5">
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-sm">
                    <span className="text-white/50">ID</span>
                    <span className="font-mono font-semibold">{o.player_id}</span>
                    <button onClick={() => copy('id' + o.id, o.player_id)} className="ml-auto flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-xs active:scale-95">
                      {copied === 'id' + o.id ? <MdCheck className="text-emerald-300" /> : <MdContentCopy />}
                      {copied === 'id' + o.id ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                  <div className="space-y-1 text-xs text-white/50">
                    {o.nickname && (
                      <div className="flex items-center gap-1.5 text-sm text-white/70">
                        <MdPerson className="text-base" /> {o.nickname}
                      </div>
                    )}
                    <div>Creado: {fmt(o.created_at)}</div>
                    {o.paid_at && <div>Pagado: {fmt(o.paid_at)}</div>}
                  </div>

                  {o.discount === true && problema && !['devuelto', 'entregado'].includes(String(o.rels_status || '')) && (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => retryRels(o)}
                      className="rounded-lg border border-red-300/25 bg-red-300/[0.06] px-3 py-2 text-xs font-bold text-red-200 transition hover:bg-red-300/[0.12] disabled:opacity-50"
                    >
                      {working ? 'Consultando...' : 'Reintentar entrega Rels'}
                    </button>
                  )}

                  {(o.status === 'PENDIENTE' || o.status === 'PAGADO' || o.status === 'ENTREGADO') && (
                    <button
                      onClick={() => copy('m' + o.id, msg(o))}
                      className="flex items-center gap-1.5 rounded-xl border border-green-400/30 bg-green-400/10 px-3 py-2 text-xs font-bold text-green-300 active:scale-95"
                    >
                      {copied === 'm' + o.id ? <MdCheck className="text-base" /> : <MdChatBubbleOutline className="text-base" />}
                      {copied === 'm' + o.id ? 'Mensaje copiado' : 'Copiar mensaje para el cliente'}
                    </button>
                  )}

                  {o.status === 'PENDIENTE' && (
                    <div className="grid grid-cols-2 gap-2">
                      {auto && (
                        <p className="col-span-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-xs leading-relaxed text-amber-300">
                          {o.discount === true ? 'Es una oferta por ID: después de confirmar el pago tienes que entregarla a mano.' : 'Al confirmar, la recarga se pide sola a CentralOne si el paquete esta conectado. No lo toques si ya la entregaste a mano.'}
                        </p>
                      )}
                      <button
                        disabled={working}
                        onClick={() => both(o)}
                        className="col-span-2 rounded-xl bg-gradient-to-r from-[#00D9FF] to-[#007BFF] px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/15 disabled:opacity-50"
                      >
                        {auto ? 'Confirmar pago' : 'Pagado + entregado'}
                      </button>
                      {!auto && (
                      <button
                        disabled={working}
                        onClick={() => change(o, 'PAGADO')}
                        className="rounded-xl border border-sky-400/30 bg-sky-400/10 px-3 py-2.5 text-sm font-bold text-sky-300 disabled:opacity-50"
                      >
                        Solo pagado
                      </button>
                      )}
                      <button
                        disabled={working}
                        onClick={() => change(o, 'CANCELADO')}
                        className={(auto ? 'col-span-2 ' : '') + 'rounded-xl border border-red-400/30 bg-red-400/10 px-3 py-2.5 text-sm font-bold text-red-300 disabled:opacity-50'}
                      >
                        Cancelar pedido
                      </button>
                    </div>
                  )}
                  {(o.status === 'CANCELADO' || o.status === 'EXPIRADO') && (
                    <button
                      disabled={working}
                      onClick={() => change(o, 'PENDIENTE')}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-sm font-bold text-white/80 disabled:opacity-50"
                    >
                      <MdReplay className="text-lg" /> Reabrir pedido
                    </button>
                  )}
                  {o.status === 'PAGADO' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        disabled={working}
                        onClick={() => change(o, 'ENTREGADO')}
                        className="rounded-xl bg-emerald-400 px-3 py-3 text-sm font-bold text-black disabled:opacity-50"
                      >
                        Marcar entregado
                      </button>
                      <button
                        disabled={working}
                        onClick={() => change(o, 'PENDIENTE')}
                        className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-sm font-bold text-white/80 disabled:opacity-50"
                      >
                        Volver a pendiente
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {ready && res.more && (
        <button
          onClick={() => setLimit((l) => l + 30)}
          className="mt-4 w-full rounded-2xl border border-white/10 bg-white/5 py-3 text-sm font-bold text-white/80 active:scale-[0.99]"
        >
          Cargar más
        </button>
      )}
    </div>
  );
}
