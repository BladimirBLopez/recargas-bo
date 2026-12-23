'use client';
import { useEffect, useState } from 'react';

const card = 'rounded-2xl border border-cyan-400/15 bg-gradient-to-br from-[#122B49] to-[#09192E] p-4 shadow-lg shadow-black/15';
const input = 'mt-1 w-full rounded-xl border border-white/15 bg-[#081A2F]/70 px-4 py-3 text-white outline-none transition focus:border-cyan-400/70';
const btn = 'w-full rounded-xl bg-gradient-to-r from-[#00D9FF] to-[#007BFF] py-3 font-bold text-slate-950 transition active:scale-95 disabled:opacity-40';
const ERR = {
  cambio_invalido: 'Escribe un tipo de cambio válido',
  faltan_llaves: 'Faltan las llaves de NOWPayments en Vercel',
  faltan_llaves_binance: 'Faltan BINANCE_ID, BINANCE_API_KEY o BINANCE_API_SECRET en Vercel',
  falta_columna: 'A la tabla usdt_pagos le falta la columna network',
  falta_tabla: 'Falta crear la tabla en Neon (scripts/cripto_pagos.sql)',
};

export default function CriptoConfig() {
  const [d, setD] = useState(null);
  const [rate, setRate] = useState('');
  const [activo, setActivo] = useState(false);
  const [binance, setBinance] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    fetch('/api/admin/cripto', { cache: 'no-store' })
      .then((r) => r.json())
      .then((x) => {
        if (x.error) { setMsg(ERR[x.error] || 'No se pudo cargar'); return; }
        setD(x); setRate(x.rate ? String(x.rate) : ''); setActivo(x.activo); setBinance(x.binance);
      })
      .catch(() => setMsg('Sin conexión'));
  }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/admin/cripto', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'config', activo, binance, rate: Number(rate.replace(',', '.')) }),
      });
      const x = await r.json().catch(() => ({}));
      setMsg(r.ok ? 'Guardado ✔' : ERR[x.error] || 'No se pudo guardar');
    } catch (e2) { setMsg('Sin conexión'); }
    setBusy(false);
  }

  const estado = !d ? '' : !d.llaves ? 'faltan las llaves en Vercel' : d.conexion ? 'conectado ✔' : 'no responde o la llave es incorrecta';
  return (
    <form onSubmit={save} className={card + ' space-y-3'}>
      <div>
        <div className="font-semibold leading-tight">Pagos con USDT</div>
        <div className="text-xs text-white/50">NOWPayments: {estado || '…'}{d ? ' · Binance: ' + (d.llavesBinance ? 'llaves puestas' : 'faltan las llaves en Vercel') : ''}</div>
      </div>
      <label className="block text-sm text-white/70">
        Tipo de cambio: 1 USDT = Bs
        <input className={input} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Ej. 10.50" required />
      </label>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-4 py-3 text-sm">
        Mostrar Binance en la tienda
        <input type="checkbox" className="h-5 w-5" checked={binance} onChange={(e) => setBinance(e.target.checked)} />
      </label>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-4 py-3 text-sm">
        Mostrar USDT BEP20 (NOWPayments)
        <input type="checkbox" className="h-5 w-5" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
      </label>
      {d?.minUsd && Number(rate) > 0 && (
        <p className="text-xs text-white/50">
          Mínimo de NOWPayments: {d.minUsd.toFixed(2)} USDT (Bs {(d.minUsd * Number(rate.replace(',', '.'))).toFixed(2)}). Las recargas más baratas no muestran USDT BEP20.
        </p>
      )}
      <button className={btn} disabled={busy || !rate}>{busy ? 'Guardando…' : 'Guardar'}</button>
      {msg && <p role="status" className="text-center text-sm">{msg}</p>}
    </form>
  );
}
