'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import OrderPay from '@/components/OrderPay';

const bs = (v) => 'Bs ' + Number(v).toFixed(2);
const clave = (id) => 'ff-oferta-' + id;
const partes = (label) => {
  const [base, bono] = String(label).replace(/[^\d+]/g, '').split('+').map(Number);
  return { base, bono: bono || 0 };
};
const gema = (n) => `/games/gem-${n >= 6160 ? 6 : n >= 2398 ? 5 : n >= 572 ? 3 : n >= 341 ? 2 : 1}.png`;

const ERRORES = {
  solicitud_existente: 'Este ID ya tiene una consulta en curso.',
  beneficio_no_disponible: 'No se puede iniciar otro pedido con ese paquete.',
  promocion_inactiva: 'La promoción no está disponible ahora.',
  paquete_no_disponible: 'Ese paquete ya no está disponible.',
  limite: 'Demasiados intentos. Espera unos minutos.',
};

const caja = 'rounded-3xl border border-white/10 bg-[#0c1424] p-4 sm:p-6';
const boton = 'min-h-12 w-full rounded-xl bg-gradient-to-r from-yellow-300 to-orange-400 px-5 py-3 font-display text-base font-extrabold text-black focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40';

async function post(url, body) {
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), cache: 'no-store',
  });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}

function Paso({ n, title, sub }) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-yellow-300/40 bg-yellow-300/10 font-display font-extrabold text-yellow-300">{n}</span>
      <div>
        <h2 className="font-display text-lg font-extrabold text-white">{title}</h2>
        <p className="text-sm text-white/60">{sub}</p>
      </div>
    </div>
  );
}

export default function OfertasFF({ catalogo = [] }) {
  const [id, setId] = useState('');
  const [verif, setVerif] = useState(null);
  const [disp, setDisp] = useState(null);
  const [selected, setSelected] = useState('');
  const [solicitud, setSolicitud] = useState(null);
  const [estado, setEstado] = useState('');
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const formatOk = /^\d{8,12}$/.test(id);

  useEffect(() => {
    setVerif(null); setDisp(null); setSelected(''); setSolicitud(null); setEstado(''); setMessage('');
    if (!formatOk) return;
    try {
      const s = JSON.parse(localStorage.getItem(clave(id)));
      if (s?.requestId) setSolicitud(s);
    } catch {}
    let activo = true;
    const t = setTimeout(async () => {
      setVerif({ state: 'loading' });
      try {
        const d = await (await fetch('/api/verificar-id?game=free-fire&id=' + id)).json();
        if (!activo) return;
        if (d.ok) setVerif({ state: 'ok', nickname: d.nickname, avatar: d.avatar || '' });
        else setVerif({ state: d.code === 'INVALID_PLAYER' ? 'invalid' : 'unknown' });
      } catch {
        if (activo) setVerif({ state: 'unknown' });
      }
      try {
        const r = await post('/api/ff-descuento/disponibilidad', { playerId: id });
        if (activo && r.ok) {
          setDisp(r.data);
          if (r.data.source === 'invalid') setVerif({ state: 'invalid' });
          if (r.data.source === 'provider') setVerif(v => v?.state === 'invalid' ? { state: 'unknown' } : v);
        }
        else if (activo) setMessage('No pudimos consultar las ofertas. Vuelve a intentarlo.');
      } catch {
        if (activo) setMessage('Sin conexión. Revisa tu internet.');
      }
    }, 600);
    return () => { activo = false; clearTimeout(t); };
  }, [id, formatOk]);

  useEffect(() => {
    if (!solicitud) return;
    let activo = true;
    let timer;
    async function revisar() {
      try {
        const r = await post('/api/ff-descuento/estado', solicitud);
        if (!activo) return;
        if (r.ok) {
          setEstado(r.data.estado);
          if (!['pendiente', 'aprobado', 'pagado'].includes(r.data.estado)) return;
        } else if (r.status === 404) return olvidar();
      } catch {}
      if (activo) timer = setTimeout(revisar, 10000);
    }
    revisar();
    return () => { activo = false; clearTimeout(timer); };
  }, [solicitud]);

  function olvidar() {
    try { localStorage.removeItem(clave(id)); } catch {}
    setSolicitud(null); setEstado(''); setSelected('');
  }

  const verificado = disp?.source === 'provider' || verif?.state === 'ok' || verif?.state === 'unknown';
  const elegible = (pid) => verificado && disp?.packages?.some((p) => p.id === pid && p.eligible);
  const sinOfertas = disp && !solicitud && !disp.packages?.some((p) => p.eligible);
  const elegido = catalogo.find((p) => p.id === selected);

  async function enviar() {
    setBusy(true); setMessage('');
    try {
      if (estado === 'aprobado') {
        const r = await post('/api/ff-descuento/estado', { ...solicitud, accion: 'pagar' });
        if (r.ok && r.data.order) setOrder(r.data.order);
        else if (r.ok && r.data.estado) setEstado(r.data.estado);
        else setMessage(ERRORES[r.data.error] || 'No se pudo preparar el pedido.');
      } else {
        const r = await post('/api/ff-descuento/solicitar', { playerId: id, nickname: verif?.nickname || '', discountPriceId: selected });
        if (!r.ok || !r.data.ok) return setMessage(ERRORES[r.data.error] || 'No se pudo enviar la consulta.');
        const nueva = { requestId: r.data.requestId, trackingToken: r.data.trackingToken };
        try { localStorage.setItem(clave(id), JSON.stringify(nueva)); } catch {}
        setEstado('pendiente'); setSolicitud(nueva);
        if (r.data.fueraHorario) setMessage('Estamos fuera de horario. Te responderemos al abrir.');
      }
    } catch {
      setMessage('Sin conexión. Intenta otra vez.');
    } finally {
      setBusy(false);
    }
  }

  if (order) return <OrderPay order={order} initialMethod="bank" onBack={() => setOrder(null)} />;

  const AVISO = {
    pendiente: '⏳ Estamos revisando tu cuenta. Puedes volver más tarde.',
    aprobado: '✅ Tu cuenta tiene la oferta. Ya puedes pagar.',
    rechazado: 'Tu cuenta no tiene esa oferta ahora. No se cobró nada.',
    pagado: 'Pago recibido. Tu recarga espera entrega.',
    entregado: 'Tu recarga fue entregada.',
    cancelado: 'El pedido fue cancelado.',
    vencida: 'La consulta venció.',
  };

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-block rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:border-yellow-300">Volver al inicio</Link>

      <header className="relative isolate overflow-hidden rounded-3xl border border-cyan-300/20 bg-[#0b1628] p-6 sm:p-10">
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_88%_60%,#155e75_0%,transparent_52%)]" />
        <img src="/games/gem-6.png" alt="" className="pointer-events-none absolute right-0 top-1/2 -z-10 w-[32%] max-w-64 -translate-y-1/2 object-contain drop-shadow-2xl" />
        <div className="max-w-[72%]">
          <h1 className="font-display text-3xl font-extrabold uppercase italic leading-none tracking-tight text-white sm:text-5xl">Ofertas Free Fire <span className="block text-cyan-300">por ID</span></h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-200">Consulta los bonos disponibles para tu cuenta. Revisamos la oferta de tu cuenta antes de cobrarte.</p>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="space-y-4">
          <section className={caja}>
            <Paso n="1" title="Ingresa el ID del jugador" sub="Lo encuentras en tu perfil dentro del juego." />
            <input
              value={id}
              onChange={(e) => setId(e.target.value.replace(/\D/g, '').slice(0, 12))}
              inputMode="numeric"
              aria-label="ID del jugador"
              placeholder="Ej. 123456789"
              className="w-full rounded-2xl border-2 border-white/15 bg-[#080d17] px-4 py-3.5 text-base text-white outline-none focus:border-yellow-300"
            />
            {verif?.state === 'ok' && (
              <div role="status" className="mt-4 rounded-3xl border border-white/15 bg-zinc-950 p-5">
                <div className="flex items-center gap-4">
                  <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-orange-500 to-red-600 text-3xl">
                    <span aria-hidden="true">🔥</span>
                    {verif.avatar && (
                      <img src={verif.avatar} alt="Avatar del jugador" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xl font-bold text-white">Free Fire</p>
                    <p className="mt-1 flex justify-between gap-3 text-sm"><span className="text-white/50">Usuario:</span><span className="truncate font-bold text-white">{verif.nickname}</span></p>
                    <p className="flex justify-between gap-3 text-sm"><span className="text-white/50">ID del juego:</span><span className="font-bold text-white">{id}</span></p>
                  </div>
                </div>
                <p className="mt-4 border-t border-white/15 pt-4 text-sm text-white/50"><span aria-hidden="true">🔒 </span>Tu recarga será entregada directamente a esta cuenta.</p>
              </div>
            )}
            {verif && verif.state !== 'ok' && (
              <p role="status" className={'mt-2 text-sm ' + (verif.state === 'invalid' ? 'text-red-400' : 'text-yellow-300')}>
                {verif.state === 'loading' && 'Verificando tu cuenta...'}
                {verif.state === 'invalid' && 'No encontramos ese ID. Revísalo.'}
                {verif.state === 'unknown' && 'No pudimos verificar el nombre. Revisa bien tu ID.'}
              </p>
            )}
          </section>

          <section className={caja}>
            <Paso n="2" title="Elige tu oferta" sub={verificado ? 'Toca el paquete que quieres.' : 'Ingresa tu ID para poder elegir.'} />
            {disp?.source === 'manual' && !solicitud && <p role="status" className="mb-3 text-sm text-amber-200">No pudimos verificar los bonos en línea. Elige un paquete para pedir una revisión manual antes de pagar.</p>}
            {sinOfertas && disp.source !== 'invalid' && <p className="mb-3 rounded-xl border border-amber-300/30 bg-amber-300/10 p-3 text-sm text-amber-100">{!disp.enabled ? 'La promoción no está disponible ahora.' : disp.source === 'provider' && disp.accountOfferCount === 0 ? 'El proveedor no tiene ofertas para este ID en este momento.' : 'No hay paquetes disponibles para solicitar en esta tienda.'}</p>}
            {!catalogo.length && <p className="text-sm text-white/60">No hay ofertas activas por ahora.</p>}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {(disp?.source === 'provider' ? disp.packages : catalogo).map((p) => {
                const { base, bono } = partes(p.label);
                const on = selected === p.id;
                const antes = disp?.packages?.find((x) => x.id === p.id)?.basePrice;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    disabled={!elegible(p.id) || Boolean(solicitud)}
                    onClick={() => setSelected(p.id)}
                    className={'flex flex-col items-center rounded-2xl border-2 p-3 text-center focus-visible:ring-2 focus-visible:ring-yellow-200 disabled:cursor-not-allowed ' +
                      (on ? 'border-yellow-300 bg-yellow-300/10 shadow-[0_0_24px_-8px_#fde047]' : 'border-white/10 bg-[#080d17] enabled:hover:border-yellow-300/50')}
                  >
                    <img src={gema(base)} alt="" className="h-20 w-20 object-contain drop-shadow-[0_0_14px_rgba(56,189,248,0.5)]" />
                    <span className="mt-2 font-display text-2xl font-extrabold italic leading-none text-white">{base}</span>
                    {bono > 0 && <span className="mt-1 rounded-full bg-emerald-400/10 px-2 py-0.5 text-xs font-bold text-emerald-300">+ {bono} de bono</span>}
                    <span className="mt-2 font-display text-lg font-extrabold text-amber-300">{bs(p.price)}</span>
                    {antes > p.price && <s className="text-xs text-white/40">{bs(antes)}</s>}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <aside className={caja + ' lg:sticky lg:top-24'}>
          <h2 className="font-display text-lg font-extrabold text-white">Resumen</h2>
          {elegido && (
            <div className="mt-3 flex items-center gap-3">
              <img src={gema(partes(elegido.label).base)} alt="" className="h-14 w-14" />
              <span className="font-bold text-white">{elegido.label}</span>
            </div>
          )}
          <dl className="my-4 space-y-2 border-y border-white/10 py-4 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-white/60">ID del jugador</dt><dd className="font-semibold text-white">{id || 'Sin ingresar'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-white/60">Entrega</dt><dd className="font-semibold text-amber-200">Manual</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-white/60">Total</dt><dd className="font-display text-xl font-extrabold text-amber-300">{elegido ? bs(elegido.price) : '—'}</dd></div>
          </dl>
          {solicitud && <p role="status" className={'mb-3 rounded-xl border-l-4 px-4 py-3 text-sm font-semibold ' + (
            ['pagado', 'entregado', 'aprobado'].includes(estado)
              ? 'border-emerald-400 bg-emerald-400/10 text-emerald-100'
              : 'border-amber-400 bg-amber-400/10 text-amber-100'
          )}>{AVISO[estado] || 'Cargando tu consulta...'}</p>}
          {['rechazado', 'vencida', 'cancelado'].includes(estado) ? (
            <button type="button" className={boton} onClick={olvidar}>Elegir otra oferta</button>
          ) : !['pagado', 'entregado'].includes(estado) && (
            <button type="button" className={boton} disabled={busy || (solicitud ? estado !== 'aprobado' : !elegible(selected))} onClick={enviar}>
              {estado === 'aprobado' ? 'Continuar al pago' : busy ? 'Enviando...' : 'Consultar disponibilidad'}
            </button>
          )}
          {message && <p role="status" className="mt-3 text-sm text-amber-100">{message}</p>}
        </aside>
      </div>
    </div>
  );
}
