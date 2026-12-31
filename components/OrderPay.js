'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { MdArrowBack, MdFileDownload, MdCheckCircle, MdError, MdFlashOn, MdAccessTime } from 'react-icons/md';
import { FaWhatsapp } from 'react-icons/fa';
import { useSettings } from '@/components/SettingsProvider';
import BinancePay from '@/components/BinancePay';
import { useCripto, aceptaCripto } from '@/components/useCripto';

const OK = ['PAGADO', 'ENTREGADO'];
const BAD = ['CANCELADO', 'EXPIRADO'];
const LATE_MS = 90 * 1000;
const SIN_CRIPTO = {
  cripto_no_disponible: 'El pago con USDT no está disponible por ahora. Usa el QR bancario.',
  monto_bajo: 'Esta recarga es muy pequeña para pagar con USDT. Usa el QR bancario.',
};
const EN_CAMINO = ['confirming', 'confirmed', 'sending', 'finished'];

function Row({ k, v }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-white/60">{k}</span>
      <span className="truncate font-semibold">{v}</span>
    </div>
  );
}

function likesDelivery(order) {
  if (order.slug !== 'free-fire') return null;

  const name = String(order.pkg || '').trim();

  if (/^2[.,\s]?000\s*\/\s*likes?\s*d[ií]a$/i.test(name)) {
    return 'instant';
  }

  if (/^\d[\d.,\s]*likes?$/i.test(name)) {
    return 'daily';
  }

  return null;
}

function Summary({ order, showLikesNotice = false }) {
  const likesMode = showLikesNotice ? likesDelivery(order) : null;

  return (
    <div className="space-y-2 rounded-3xl border border-white/10 bg-zinc-950/80 p-5 text-sm">
      <Row k="Juego" v={order.game} />
      <Row k={order.idLabel} v={order.id} />
      {order.nick && <Row k="Usuario" v={order.nick} />}
      <Row k="Paquete" v={order.pkg} />
      <div className="flex justify-between border-t border-white/10 pt-3 text-base font-bold">
        <span>Total a pagar</span>
        <span className="text-yellow-300">Bs {order.price}</span>
      </div>
      {likesMode && (
        <aside className={`!mt-4 flex items-start gap-3 rounded-2xl border p-3 ${
          likesMode === 'instant'
            ? 'border-emerald-500/30 bg-emerald-500/10'
            : 'border-amber-500/30 bg-amber-500/10'
        }`}>
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
            likesMode === 'instant'
              ? 'bg-emerald-500/15 text-emerald-300'
              : 'bg-amber-500/15 text-amber-500'
          }`}>
            {likesMode === 'instant'
              ? <MdFlashOn size={23} aria-hidden="true" />
              : <MdAccessTime size={23} aria-hidden="true" />}
          </span>

          <div className="min-w-0 flex-1">
            <p className="font-bold text-white">
              {likesMode === 'instant'
                ? 'Entrega inmediata'
                : 'Entrega progresiva'}
            </p>
            <p className={`mt-0.5 font-bold ${
              likesMode === 'instant'
                ? 'text-emerald-300'
                : 'text-amber-500'
            }`}>
              {likesMode === 'instant'
                ? '2000 likes al instante'
                : '200 likes diarios'}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-white/80">
              {likesMode === 'instant'
                ? 'Recibirás tus likes una vez confirmado tu pago.'
                : 'Una vez confirmado tu pago, recibirás tus likes automáticamente hasta completar la cantidad comprada.'}
            </p>
          </div>
        </aside>
      )}
    </div>
  );
}

const btnMain =
  'flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-yellow-300 to-orange-400 py-3.5 font-display text-lg font-extrabold uppercase text-black shadow-[0_6px_20px_-6px_rgb(var(--accent)/0.8)] active:scale-95 transition';

function Burst() {
  return (
    <div className="relative mx-auto grid h-24 w-24 place-items-center">
      {Array.from({ length: 12 }).map((_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <motion.span
            key={i}
            className={`absolute h-2 w-2 rounded-full ${i % 2 ? 'bg-yellow-300' : 'bg-green-400'}`}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(a) * 80, y: Math.sin(a) * 80, opacity: 0, scale: 0.4 }}
            transition={{ duration: 0.9, delay: 0.25, ease: 'easeOut' }}
          />
        );
      })}
      <motion.span
        className="absolute inset-0 rounded-full border-2 border-green-400"
        initial={{ scale: 0.6, opacity: 0.8 }}
        animate={{ scale: 1.8, opacity: 0 }}
        transition={{ duration: 0.9, delay: 0.2 }}
      />
      <motion.div
        initial={{ scale: 0, rotate: -30 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 14 }}
      >
        <MdCheckCircle size={88} className="text-green-400 drop-shadow-[0_0_18px_rgba(74,222,128,0.6)]" />
      </motion.div>
    </div>
  );
}

function Tracker({ done, manualOffer = false }) {
  const steps = ['Pago recibido', manualOffer ? 'Compra en Rels' : 'Entregando', 'Entregada'];
  const completed = done ? 3 : 1;
  return (
    <div className="flex items-start justify-between px-2">
      {steps.map((name, i) => {
        const isDone = i < completed;
        const isNow = i === completed;
        return (
          <div key={name} className="relative flex flex-1 flex-col items-center gap-1.5">
            {i > 0 && (
              <span
                className={`absolute right-1/2 top-3 h-0.5 w-full ${i < completed ? 'bg-green-400' : 'bg-white/15'}`}
              />
            )}
            <span
              className={
                'relative z-10 grid h-6 w-6 place-items-center rounded-full border-2 text-[10px] font-bold ' +
                (isDone
                  ? 'border-green-400 bg-green-400 text-black'
                  : isNow
                  ? 'animate-pulse border-yellow-300 bg-black text-yellow-300'
                  : 'border-white/20 bg-black text-white/40')
              }
            >
              {isDone ? '✓' : i + 1}
            </span>
            <span className={'text-[11px] font-semibold ' + (isDone || isNow ? 'text-white' : 'text-white/40')}>
              {name}
            </span>
          </div>
        );
      })}
    </div>
  );
}

const fade = (d = 0) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, delay: d },
});

export default function OrderPay({ order, onBack, initialMethod = 'bank' }) {
  const [stage, setStage] = useState('pay');
  const [status, setStatus] = useState('PENDIENTE');
  const [late, setLate] = useState(false);
  const [returned, setReturned] = useState(false);
  const [method, setMethod] = useState(['usdt', 'binance'].includes(initialMethod) ? initialMethod : 'bank');
  const cripto = useCripto();
  const metodos = [
    ['bank', 'QR bancario'],
    (cripto?.binance || method === 'binance') && ['binance', 'Binance'],
    (aceptaCripto(cripto, order.price) || method === 'usdt') && ['usdt', 'USDT (BEP20)'],
  ].filter(Boolean);
  const [npStatus, setNpStatus] = useState(null);
  const [copiado, setCopiado] = useState('');
  const [usdt, setUsdt] = useState(null);
  const [usdtErr, setUsdtErr] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [paymentInfo, setPaymentInfoRaw] = useState({
    code: null,
    mode: null,
    price: null,
    discount: false,
    relsStatus: null,
    error: false,
  });

  useEffect(() => {
    try {
      localStorage.setItem('rb_order', JSON.stringify({ ...order, stage }));
    } catch (e) {}
  }, [order, stage]);

  // Al volver de la banca se mantiene el QR a la vista.
  useEffect(() => {
    let left = false;
    const onVis = () => {
      if (document.visibilityState === 'hidden') left = true;
      else if (left) setReturned(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [stage]);

  // Consulta el estado del pedido cada 5 s hasta que se entregue o se cancele.
  useEffect(() => {
    if (status === 'ENTREGADO' || BAD.includes(status)) return;
    let stop = false;
    const tick = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const r = await fetch('/api/pedido/estado?code=' + encodeURIComponent(order.code), { cache: 'no-store' });
        if (!r.ok) {
          if (!stop) setPaymentInfo({
            code: order.code,
            mode: null,
            price: null,
            discount: false,
            relsStatus: null,
            error: true,
          });
          return;
        }

        const d = await r.json();
        if (stop) return;

        const mode = d?.paymentMode;
        const price = Number(d?.price);

        if (
          !['AUTOMATICO', 'MANUAL'].includes(mode) ||
          !d?.status ||
          (mode === 'MANUAL' &&
            (!Number.isFinite(price) || price <= 0))
        ) {
          setPaymentInfo({
            code: order.code,
            mode: null,
            price: null,
            discount: false,
            relsStatus: null,
            error: true,
          });
          return;
        }

        setPaymentInfo({
          code: order.code,
          mode,
          price: mode === 'MANUAL' ? price : null,
          discount: d?.discount === true,
          relsStatus: d?.relsStatus || null,
          problema: d?.problema === true,
          error: false,
        });

        setNpStatus(d.cripto || null);
        setStatus(d.status);
      } catch (e) {
        if (!stop) setPaymentInfo({
          code: order.code,
          mode: null,
          price: null,
          discount: false,
          relsStatus: null,
          error: true,
        });
      }
    };
    tick();
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    const t = setInterval(tick, 5000);
    return () => {
      stop = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [order.code, status]);

  // Pasados 90 s sin confirmación, aparece el enlace para enviar el comprobante.
  useEffect(() => {
    if (OK.includes(status) || BAD.includes(status)) return;
    const wait = Math.max(0, LATE_MS - (Date.now() - (order.ts || Date.now())));
    const t = setTimeout(() => setLate(true), wait);
    return () => clearTimeout(t);
  }, [order.ts, status]);

  // Un fallo de red momentaneo no debe ocultar el QR ni un estado ya verificado.
  const setPaymentInfo = (v) =>
    setPaymentInfoRaw((p) => (v.error && p.code === v.code && p.mode ? p : v));

  const clear = () => {
    try {
      localStorage.removeItem('rb_order');
    } catch (e) {}
  };
  const back = () => {
    clear();
    onBack();
  };

  useEffect(() => {
    if (method !== 'usdt' || usdt || usdtErr) return;
    let stop = false;
    fetch('/api/pago/cripto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: order.code }) })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (stop) return;
        if (ok && d?.address) { setNow(Date.now()); setUsdt(d); } else setUsdtErr(d?.error || 'error');
      })
      .catch(() => { if (!stop) setUsdtErr('error'); });
    return () => { stop = true; };
  }, [method, usdt, usdtErr, order.code]);
  useEffect(() => {
    if (!usdt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [usdt]);
  const usdtLeft = usdt ? usdt.expiresAt - now : 0;
  const copy = (v, k) => {
    try {
      navigator.clipboard.writeText(String(v)).then(() => { setCopiado(k); setTimeout(() => setCopiado(''), 2000); }).catch(() => {});
    } catch (e) {}
  };
  const { whatsapp, payment_qr } = useSettings();
  const pkgQr = '/api/pago/qr?code=' + encodeURIComponent(order.code);
  const qrUrl = pkgQr || payment_qr || '/qr-pago.png';

  // Baja al monto y al QR al entrar a la etapa de pago.
  useEffect(() => {
    if (stage !== 'pay') return;
    document.getElementById('pay-amount')?.scrollIntoView({ block: 'start' });
  }, [stage]);

  // Sube arriba cuando el pago se confirma.
  useEffect(() => {
    if (OK.includes(status)) window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [status]);
  const wa = (text) => `https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`;
  const proofMsg = [
    `Hola, te envío mi comprobante del pedido ${order.code}`,
    `Juego: ${order.game}`,
    `Paquete: ${order.pkg}`,
    `Monto: Bs ${order.price}`,
    `${order.idLabel}: ${order.id}`,
  ].join('\n');
  const avisar = () => {
    try {
      fetch('/api/pedido/avisar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: order.code }),
        keepalive: true,
      }).catch(() => {});
    } catch (e) {}
  };

  // No mostrar pagos sin verificar el tipo en Neon.
  const paymentMode = paymentInfo.code === order.code
    ? paymentInfo.mode
    : null;

  if (!paymentMode) {
    return (
      <div className="space-y-4 pb-12">
        <h2 className="font-display text-2xl font-bold">
          Verificando tu pedido
        </h2>
        <p className="text-sm text-white/60">
          {paymentInfo.error
            ? 'No pudimos verificar el pedido. Reintentaremos automáticamente.'
            : 'Estamos verificando el tipo de pago antes de mostrar las instrucciones.'}
        </p>
        <p className="text-xs text-white/50">
          Por seguridad, el QR no se muestra sin verificación.
        </p>
        <button
          type="button"
          onClick={back}
          className={btnMain}
        >
          Volver a la tienda
        </button>
      </div>
    );
  }

  // ---- Pago recibido / entregado ----
  if (OK.includes(status)) {
    const done = status === 'ENTREGADO';
    const problema = status === 'PAGADO' && paymentInfo.problema === true;
    const manualOffer = paymentInfo.discount === true;
    const manualPending = manualOffer && !problema && !['en_proceso', 'entregado'].includes(String(paymentInfo.relsStatus || ''));
    return (
      <div className="space-y-6 pb-10 text-center">
        <div className="pt-6">
          <Burst />
          <motion.h2 {...fade(0.2)} className="mt-3 font-display text-4xl font-extrabold uppercase italic">
            {done ? (manualOffer ? '¡Oferta entregada!' : '¡Recarga entregada!') : '¡Pago recibido!'}
          </motion.h2>
          <motion.p {...fade(0.3)} className="mt-2 text-white/70">
            {done
              ? (manualOffer ? 'Tu oferta ya fue entregada. ¡Gracias por tu compra!' : 'Tu recarga ya está en tu cuenta. ¡Gracias por tu compra!')
              : problema
                ? 'Recibimos tu pago. Estamos revisando tu pedido y te avisamos en breve. Si tarda, escríbenos por WhatsApp.'
                : manualPending
                  ? 'Tu pago fue confirmado. Estamos completando la compra de tu oferta y actualizaremos aquí el estado de entrega.'
                : 'Estamos entregando tu recarga. Te llegará en unos minutos.'}
          </motion.p>
          <motion.p {...fade(0.35)} className="mt-1 text-sm text-white/50">
            Código: <span className="font-bold text-yellow-300">{order.code}</span>
          </motion.p>
        </div>
        <motion.div {...fade(0.4)}>
          <Tracker done={done} manualOffer={manualOffer} />
        </motion.div>
        <motion.div {...fade(0.5)} className="text-left">
          <Summary order={order} />
        </motion.div>
        {problema && (
          <a
            href={wa(`Hola, ya pagué mi pedido ${order.code} y quiero confirmar mi entrega`)}
            target="_blank"
            rel="noreferrer"
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-green-500 py-3.5 font-bold text-white active:scale-95 transition"
          >
            <FaWhatsapp size={22} /> Escribir por WhatsApp
          </a>
        )}
        <motion.div {...fade(0.6)}>
          <Link href="/" onClick={clear} className={btnMain}>
            Volver al inicio
          </Link>
        </motion.div>
      </div>
    );
  }

  // ---- Error de pago ----
  if (BAD.includes(status)) {
    return (
      <div className="space-y-6 pb-10 text-center">
        <div className="pt-6">
          <motion.div
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1, x: [0, -10, 10, -8, 8, 0] }}
            transition={{ duration: 0.6 }}
          >
            <MdError size={88} className="mx-auto text-red-500 drop-shadow-[0_0_18px_rgba(239,68,68,0.5)]" />
          </motion.div>
          <motion.h2 {...fade(0.15)} className="mt-3 font-display text-4xl font-extrabold uppercase italic">
            Error de pago
          </motion.h2>
          <motion.p {...fade(0.25)} className="mt-2 text-white/70">
            Tu pedido fue {status === 'EXPIRADO' ? 'expirado' : 'cancelado'}. Si ya pagaste, escríbenos y lo resolvemos.
          </motion.p>
          <p className="mt-1 text-sm text-white/50">
            Código: <span className="font-bold text-yellow-300">{order.code}</span>
          </p>
        </div>
        <motion.div {...fade(0.35)} className="text-left">
          <Summary order={order} />
        </motion.div>
        <a
          href={wa(`Hola, tengo un problema con mi pedido ${order.code}`)}
          target="_blank"
          rel="noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-green-500 py-3.5 font-bold text-white active:scale-95 transition"
        >
          <FaWhatsapp size={22} /> Escribir por WhatsApp
        </a>
        <button onClick={back} className={btnMain}>
          Intentar de nuevo
        </button>
      </div>
    );
  }

  // Pedido manual: nunca mostrar el QR de Takenos.
  if (paymentMode === 'MANUAL') {
    const montoManual = Number(paymentInfo.price).toFixed(2);

    const mensajeManual = [
      `Hola, quiero coordinar el pago manual del pedido ${order.code}.`,
      `Juego: ${order.game}`,
      `Paquete: ${order.pkg}`,
      `Monto autorizado: Bs ${montoManual}`,
      `${order.idLabel}: ${order.id}`,
    ].join('\n');

    return (
      <div className="space-y-5 pb-12">
        <button
          type="button"
          onClick={back}
          className="flex items-center gap-2 text-sm text-white/70"
        >
          <MdArrowBack size={18} /> Volver
        </button>

        <div>
          <h2 className="font-display text-3xl font-bold">
            Pago manual
          </h2>
          <p className="text-sm text-white/60">
            Pedido: {order.code}
          </p>
        </div>

        <Summary
          order={{ ...order, price: montoManual }}
        />

        <div className="rounded-2xl border border-yellow-300/20 bg-yellow-300/5 p-4 text-sm text-white/80">
          Este pedido requiere confirmación manual.
          Coordina el medio de cobro con la tienda por
          WhatsApp. No utilices el QR de compras normales.
        </div>

        <a
          href={wa(mensajeManual)}
          target="_blank"
          rel="noreferrer"
          className={btnMain}
        >
          <FaWhatsapp size={22} />
          Coordinar pago
        </a>

        <p className="text-center text-xs text-white/50">
          Esperando confirmación manual del pago.
          El estado se actualizará automáticamente.
        </p>
      </div>
    );
  }

  // ---- Pago pendiente ----
  return (
    <div className="space-y-6 pb-10">
      <button onClick={back} className="flex items-center gap-2 text-sm text-white/70">
        <MdArrowBack size={18} /> Cancelar pedido
      </button>

      <div>
        <h2 className="font-display text-3xl font-extrabold uppercase italic">
          {stage === 'pay' ? 'Paga tu pedido' : 'Envía tu comprobante'}
        </h2>
        <p className="mt-1 text-sm text-white/60">
          Código: <span className="font-bold text-yellow-300">{order.code}</span>
        </p>
      </div>

      <Summary order={order} showLikesNotice={stage === 'pay'} />

      <AnimatePresence mode="wait">
        {stage === 'pay' ? (
          <motion.div
            key="pay"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.25 }}
            className="space-y-6"
          >
            {metodos.length > 1 && (
              <div className={'grid gap-2 ' + (metodos.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
                {metodos.map(([k, nombre]) => (
                  <button key={k} type="button" onClick={() => setMethod(k)} className={'rounded-2xl border px-2 py-3 text-sm font-bold ' + (method === k ? 'border-yellow-300 bg-yellow-300/10 text-yellow-300' : 'border-white/10 text-white/60')}>{nombre}</button>
                ))}
              </div>
            )}
            {method === 'binance' && <BinancePay code={order.code} />}
            {method === 'usdt' && (
              <div className="space-y-4 rounded-3xl border border-white/10 bg-zinc-950/80 p-5 text-sm text-white/80">
                {usdtErr ? (
                  <div className="space-y-3 text-center">
                    <p>{SIN_CRIPTO[usdtErr] ? SIN_CRIPTO[usdtErr] : 'No se pudo preparar el pago con USDT.'}</p>
                    {!SIN_CRIPTO[usdtErr] && (
                      <button type="button" onClick={() => setUsdtErr(null)} className="rounded-xl border border-white/20 px-4 py-2 font-bold">Reintentar</button>
                    )}
                  </div>
                ) : !usdt ? (
                  <p className="text-center text-white/60">Preparando tu pago…</p>
                ) : EN_CAMINO.includes(npStatus) ? (
                  <div className="space-y-2 text-center">
                    <p className="text-lg font-bold text-green-400">¡Vimos tu pago!</p>
                    <p>Falta que la red lo confirme. Toma unos minutos. No envíes otro pago.</p>
                  </div>
                ) : npStatus === 'partially_paid' ? (
                  <div className="space-y-2 text-center">
                    <p className="text-lg font-bold text-yellow-300">Tu pago llegó incompleto</p>
                    <p>Ya avisamos a la tienda. No envíes otro pago: escríbenos por WhatsApp con tu código {order.code}.</p>
                    <a href={wa(`Hola, mi pago en USDT del pedido ${order.code} llegó incompleto`)} target="_blank" rel="noreferrer" className="inline-block rounded-xl border border-white/20 px-4 py-2 font-bold">Escribir por WhatsApp</a>
                  </div>
                ) : usdtLeft <= 0 ? (
                  <div className="space-y-3 text-center">
                    <p>Se acabó el tiempo. Si ya enviaste el pago, espera aquí: lo seguimos buscando. Si no pagaste, genera otro.</p>
                    <button type="button" onClick={() => { setUsdt(null); setUsdtErr(null); }} className="rounded-xl border border-white/20 px-4 py-2 font-bold">Generar otro pago</button>
                  </div>
                ) : (
                  <>
                    <p className="rounded-2xl border border-yellow-300/40 bg-yellow-300/10 p-3 font-bold text-yellow-300">
                      Envía solo USDT por la red BEP20 (BSC). Si usas otra red, puedes perder tu dinero.
                    </p>
                    <div>
                      <p className="text-xs text-white/50">Debe llegar exactamente</p>
                      <p className="text-3xl font-extrabold text-yellow-300">{usdt.amountUsdt} USDT</p>
                      <button type="button" onClick={() => copy(usdt.amountUsdt, 'm')} className="mt-1 text-xs font-bold underline">{copiado === 'm' ? 'Copiado ✔' : 'Copiar monto'}</button>
                    </div>
                    <p className="text-xs text-white/60">Si tu billetera descuenta comisión, súmala para que llegue el monto completo.</p>
                    <div className="mx-auto w-52 max-w-full rounded-2xl bg-white p-2">
                      <img src={usdt.qr} alt="QR con la dirección para pagar en USDT BEP20" className="h-auto w-full" />
                    </div>
                    <div>
                      <p className="text-xs text-white/50">Dirección ({usdt.network})</p>
                      <p className="break-all font-mono text-xs">{usdt.address}</p>
                      <button type="button" onClick={() => copy(usdt.address, 'd')} className="mt-1 text-xs font-bold underline">{copiado === 'd' ? 'Copiado ✔' : 'Copiar dirección'}</button>
                    </div>
                    <p className="text-center text-xs text-white/60">
                      Tiempo para pagar: {Math.floor(usdtLeft / 60000)}:{String(Math.floor((usdtLeft % 60000) / 1000)).padStart(2, '0')}
                    </p>
                  </>
                )}
              </div>
            )}
            <div className={'space-y-4 rounded-3xl border border-white/10 bg-zinc-950/80 p-5' + (method !== 'bank' ? ' hidden' : '')}>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-white/80">
                <li>Descarga el QR (o escanéalo desde otro celular).</li>
                <li>
                  Abre tu banca móvil y paga el monto de tu pedido.
                </li>
                <li>Vuelve a esta página: tu pago se confirma solo.</li>
              </ol>
              <div id="pay-amount" className="scroll-mt-24 mx-auto w-64 max-w-full rounded-2xl bg-white p-3 shadow-[0_0_40px_-8px_rgb(var(--accent)/0.7)]">
                <img src={qrUrl} alt="QR de pago" className="h-auto w-full" onError={(e) => { if (!e.currentTarget.src.endsWith("/qr-pago.png")) e.currentTarget.src = "/qr-pago.png"; }} />
              </div>
              <a href={pkgQr || "/api/pago/qr"} download="qr-pago.png" className={btnMain}>
                <MdFileDownload size={22} /> Descargar QR
              </a>
              <p className="text-center text-xs text-white/40">
                Si no se descarga, mantén presionada la imagen y guárdala.
              </p>
            </div>
            <div className="space-y-3 text-center">
              <div className="flex items-center justify-center gap-2 text-sm text-white/70">
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-yellow-300 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-yellow-300" />
                </span>
                {returned ? 'Verificando tu pago…' : 'Esperando tu pago… se confirma sola, no necesitas tocar nada'}
              </div>
              {returned && (
                <p className="text-xs text-white/50">Toma unos segundos, no cierres esta pantalla.</p>
              )}
              {late && (
                <button
                  onClick={() => setStage('proof')}
                  className="text-sm text-white/60 underline underline-offset-4"
                >
                  ¿Ya pagaste y no se confirma? Envía tu comprobante
                </button>
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="proof"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.25 }}
            className="space-y-6"
          >
            <div className="rounded-3xl border border-white/10 bg-zinc-950/80 p-5">
              <ol className="list-decimal space-y-1 pl-5 text-sm text-white/80">
                <li>Toca el botón: se abre WhatsApp con tu pedido.</li>
                <li>Adjunta la captura de tu pago con el clip y envíala.</li>
                <li>Esta pantalla se actualiza sola cuando confirmemos tu pago.</li>
              </ol>
            </div>
            <a href={wa(proofMsg)} onClick={avisar} target="_blank" rel="noreferrer" className={btnMain}>
              <FaWhatsapp size={22} /> Enviar comprobante
            </a>
            <div className="flex items-center justify-center gap-2 text-sm text-white/60">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-yellow-300 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-yellow-300" />
              </span>
              Esperando confirmación del pago…
            </div>
            <button onClick={() => setStage('pay')} className="w-full py-2 text-sm text-white/60">
              Volver al QR
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <p className="text-center text-xs text-white/40">Procesamos tu pedido después de confirmar el pago.</p>
    </div>
  );
}
