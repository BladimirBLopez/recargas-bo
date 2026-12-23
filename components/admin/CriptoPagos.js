'use client';
import { useCallback, useEffect, useState } from 'react';

const card = 'rounded-2xl border border-white/10 bg-zinc-950/80 p-4';
const btn = 'rounded-xl bg-gradient-to-r from-yellow-300 to-orange-400 px-3 py-2 text-xs font-bold text-black active:scale-95 disabled:opacity-50';
const mini = 'rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-white/80 active:scale-95 disabled:opacity-50';
const MOTIVO = {
  incompleto: 'Pagó menos', fallido: 'Pago fallido', devuelto: 'Dinero devuelto', moneda: 'Otra moneda o red',
  datos: 'Datos no coinciden', pedido_cerrado: 'Pedido ya cerrado', deposito_extra: 'Pago extra',
};

export default function CriptoPagos() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/cripto', { cache: 'no-store' });
      if (r.ok) setD(await r.json());
    } catch (e) {}
  }, []);
  useEffect(() => { fetch('/api/pago/binance', { cache: 'no-store' }).catch(() => {}).finally(load); }, [load]);

  async function act(body, pregunta) {
    if (pregunta && !window.confirm(pregunta)) return;
    setBusy(true); setMsg('');
    try {
      if (body.action === 'revisar') await fetch('/api/pago/binance', { cache: 'no-store' }).catch(() => {});
      const r = await fetch('/api/admin/cripto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const x = await r.json().catch(() => ({}));
      setMsg(r.ok ? 'Listo ✔' : x.error === 'pedido_no_valido' ? 'Ese pedido ya está pagado o entregado' : 'No se pudo guardar');
    } catch (e) { setMsg('Sin conexión'); }
    setBusy(false);
    load();
  }

  if (!d) return null;
  if (!d.activo && !d.binance && !d.pagos.length && !d.abiertos) return null;
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl font-bold">Pagos USDT por resolver</h2>
        <button className={mini} disabled={busy} onClick={() => act({ action: 'revisar' })}>Buscar pagos nuevos</button>
      </div>
      {msg && <p role="status" className="text-center text-sm text-white/70">{msg}</p>}
      {!d.pagos.length && <div className={card + ' text-center text-sm text-white/50'}>Sin pagos USDT por resolver ✔</div>}
      {d.pagos.map((p) => (
        <div key={p.id} className={card + ' space-y-3'}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-display text-2xl font-bold">{Number(p.actually_paid || 0)} USDT</p>
              <p className="text-xs text-white/50">Debía pagar {Number(p.pay_amount)} USDT · Bs {Number(p.price)}</p>
            </div>
            <span className="rounded-full border border-yellow-300/30 bg-yellow-300/10 px-3 py-0.5 text-xs font-bold text-yellow-300">{MOTIVO[p.motivo] || p.motivo}</span>
          </div>
          <p className="text-xs text-white/70"><b className="font-mono text-yellow-300">{p.order_code}</b> · {String(p.pedido || '').toLowerCase()} · {p.package_label} · {p.player_id}</p>
          <div className="flex gap-2">
            {['PENDIENTE', 'EXPIRADO', 'CANCELADO'].includes(p.pedido) && (
              <button className={btn} disabled={busy} onClick={() => act({ action: 'aprobar', id: p.id }, '¿Aceptar este pago y ENTREGAR el pedido ' + p.order_code + '? Revisa antes que el dinero llegó a NOWPayments.')}>Aceptar y entregar</button>
            )}
            <button className={mini} disabled={busy} onClick={() => act({ action: 'descartar', id: p.id }, '¿Quitar de la lista? Hazlo cuando ya lo resolviste con el cliente.')}>Ya lo resolví</button>
          </div>
        </div>
      ))}
    </section>
  );
}
