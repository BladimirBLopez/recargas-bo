'use client';
import { useEffect, useState } from 'react';

export default function BinancePay({ code }) {
  const [pago, setPago] = useState(null);
  const [err, setErr] = useState(null);
  const [intento, setIntento] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let stop = false;
    setPago(null); setErr(null);
    fetch('/api/pago/binance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
      .then((r) => r.json())
      .then((d) => { if (stop) return; if (d?.binanceId) { setNow(Date.now()); setPago(d); } else setErr(d?.error || 'error'); })
      .catch(() => { if (!stop) setErr('error'); });
    return () => { stop = true; };
  }, [code, intento]);

  useEffect(() => {
    if (!pago) return;
    const revisar = () => { if (document.visibilityState === 'visible') fetch('/api/pago/binance', { cache: 'no-store' }).catch(() => {}); };
    revisar();
    const a = setInterval(revisar, 10000);
    const b = setInterval(() => setNow(Date.now()), 1000);
    document.addEventListener('visibilitychange', revisar);
    return () => { clearInterval(a); clearInterval(b); document.removeEventListener('visibilitychange', revisar); };
  }, [pago]);

  const left = pago ? pago.expiresAt - now : 0;
  const copy = (v) => { try { navigator.clipboard.writeText(String(v)); } catch (e) {} };
  const caja = 'space-y-4 rounded-3xl border border-white/10 bg-zinc-950/80 p-5 text-sm text-white/80';
  const boton = 'rounded-xl border border-white/20 px-4 py-2 font-bold';

  if (err) return (
    <div className={caja + ' text-center'}>
      <p>{err === 'binance_no_configurado' ? 'El pago con Binance no está disponible por ahora.' : 'No se pudo preparar el pago con Binance.'}</p>
      <button type="button" onClick={() => setIntento(intento + 1)} className={boton}>Reintentar</button>
    </div>
  );
  if (!pago) return <div className={caja + ' text-center'}>Preparando tu pago…</div>;
  if (left <= 0) return (
    <div className={caja + ' text-center'}>
      <p>Este pago expiró. No envíes USDT con este monto.</p>
      <button type="button" onClick={() => setIntento(intento + 1)} className={boton}>Generar otro pago</button>
    </div>
  );
  return (
    <div className={caja}>
      <p className="font-bold text-yellow-300">En Binance entra a Pay → Enviar, elige Binance ID y envía el monto EXACTO en USDT.</p>
      <div>
        <p className="text-xs text-white/50">Monto exacto</p>
        <p className="text-3xl font-extrabold text-yellow-300">{pago.amountUsdt} USDT</p>
        <button type="button" onClick={() => copy(pago.amountUsdt)} className="text-xs font-bold underline">Copiar monto</button>
      </div>
      <div>
        <p className="text-xs text-white/50">Binance ID</p>
        <p className="font-mono text-lg">{pago.binanceId}</p>
        <button type="button" onClick={() => copy(pago.binanceId)} className="text-xs font-bold underline">Copiar ID</button>
      </div>
      <p className="text-center text-xs text-white/60">Tiempo para pagar: {Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}</p>
    </div>
  );
}
