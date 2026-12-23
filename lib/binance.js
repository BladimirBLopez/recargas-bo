import crypto from 'crypto';
import { sql } from './db.js';
import { telegram } from './usdt.js';

export const binanceId = () => String(process.env.BINANCE_ID || '').trim();
export const binanceListo = () => /^\d{6,20}$/.test(binanceId())
  && Boolean(String(process.env.BINANCE_API_KEY || '').trim() && String(process.env.BINANCE_API_SECRET || '').trim());

async function historial(desde) {
  const secret = String(process.env.BINANCE_API_SECRET || '').trim();
  const qs = 'startTime=' + desde + '&limit=100&timestamp=' + Date.now();
  const sig = crypto.createHmac('sha256', secret).update(qs).digest('hex');
  const r = await fetch('https://api.binance.com/sapi/v1/pay/transactions?' + qs + '&signature=' + sig, {
    headers: { 'X-MBX-APIKEY': String(process.env.BINANCE_API_KEY || '').trim() },
    signal: AbortSignal.timeout(8000), cache: 'no-store',
  });
  const d = await r.json().catch(() => ({}));
  if (r.ok && Array.isArray(d.data)) return d.data;
  console.error('binance status', r.status, d.code || '');
  return [];
}

async function procesar(q, t) {
  const paid = Number(t.amount);
  const ts = Number(t.transactionTime);
  if (t.currency !== 'USDT' || !(paid > 0) || !(ts > 0) || !t.transactionId) return;
  const id = 'BP_' + t.transactionId;
  const monto = paid.toFixed(6);
  const ins = await q`INSERT INTO usdt_vistas (tx_hash, amount, from_addr, status)
    VALUES (${id}, ${monto}, 'binance', 'procesando') ON CONFLICT (tx_hash) DO NOTHING RETURNING tx_hash`;
  if (!ins[0]) return;
  try {
    const m = await q`UPDATE usdt_pagos SET status = 'confirmado', tx_hash = ${id}, paid_amount = ${monto}, confirmed_at = now()
      WHERE id = (SELECT id FROM usdt_pagos WHERE network = 'BINANCE' AND status IN ('esperando', 'expirado')
        AND amount_usdt = ${monto}::numeric
        AND created_at <= to_timestamp(${ts}::double precision / 1000) + interval '1 minute'
        AND expires_at >= to_timestamp(${ts}::double precision / 1000)
        ORDER BY id DESC LIMIT 1)
      RETURNING order_code`;
    const code = m[0]?.order_code;
    const o = code ? await q`UPDATE orders SET status = 'PAGADO', paid_at = now()
      WHERE code = ${code} AND status = 'PENDIENTE' AND payment_mode = 'AUTOMATICO' RETURNING id` : [];
    const estado = o[0] ? 'confirmado' : code ? 'pedido_no_pendiente' : 'sin_pedido';
    await q`UPDATE usdt_vistas SET status = ${estado}, order_code = ${code || null} WHERE tx_hash = ${id}`;
    if (o[0]) {
      try { const { entregar } = await import('./centralone.js'); await entregar(code); } catch (e) { console.error('entregar error', e?.message || ''); }
    }
    await telegram((o[0] ? '✅ PAGO BINANCE RECIBIDO' : '⚠️ PAGO BINANCE SIN ASIGNAR: revisa a mano') + '\n💰 ' + paid + ' USDT' + (code ? '\n🧾 ' + code : ''));
  } catch (e) {
    console.error('binance procesar error', e?.code || '', e?.message || '');
    await telegram('❌ ERROR PROCESANDO BINANCE\n💰 ' + paid + ' USDT\nRevisa a mano');
  }
}

// Mira hasta 2 dias atras: un pago se encuentra aunque el cliente haya cerrado la pagina.
export async function revisarBinance() {
  if (!binanceListo()) return;
  const q = sql();
  const turno = await q`UPDATE usdt_pagos SET last_check = now()
    WHERE id = (SELECT id FROM usdt_pagos WHERE network = 'BINANCE' AND status IN ('esperando', 'expirado')
        AND created_at > now() - interval '2 days' ORDER BY id DESC LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM usdt_pagos WHERE network = 'BINANCE' AND last_check > now() - interval '10 seconds')
    RETURNING id`;
  if (!turno[0]) return;
  const [r] = await q`SELECT extract(epoch FROM min(created_at)) * 1000 AS desde FROM usdt_pagos
    WHERE network = 'BINANCE' AND status IN ('esperando', 'expirado') AND created_at > now() - interval '2 days'`;
  for (const t of await historial(Math.floor(Number(r.desde)) - 60000)) await procesar(q, t);
}
