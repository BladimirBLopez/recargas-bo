import { sql } from './db.js';
import { USDT_CONTRACT, telegram } from './usdt.js';

async function traerTransferencias(address, desdeMs) {
  const url = 'https://api.trongrid.io/v1/accounts/' + address + '/transactions/trc20'
    + '?only_confirmed=true&only_to=true&limit=50&order_by=block_timestamp,desc'
    + '&contract_address=' + USDT_CONTRACT + '&min_timestamp=' + desdeMs;
  const headers = { Accept: 'application/json' };
  if (process.env.TRONGRID_API_KEY) headers['TRON-PRO-API-KEY'] = process.env.TRONGRID_API_KEY;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { headers, cache: 'no-store', signal: ctl.signal });
    if (!r.ok) {
      console.error('trongrid status', r.status);
      return null;
    }
    const d = await r.json();
    return Array.isArray(d?.data) ? d.data : null;
  } catch (e) {
    console.error('trongrid error');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function procesar(q, t, address) {
  if (!t?.transaction_id || t.to !== address || t.type !== 'Transfer') return;
  if (t?.token_info?.address !== USDT_CONTRACT) return;
  const paid = Number(t.value) / 1e6;
  if (!(paid >= 1 && paid < 1000000)) return;
  const paidStr = paid.toFixed(6);
  const hash = String(t.transaction_id);
  const ts = Number(t.block_timestamp);
  if (!(ts > 0)) return;
  const corto = hash.slice(0, 10);

  const ins = await q`INSERT INTO usdt_vistas (tx_hash, amount, from_addr, status)
    VALUES (${hash}, ${paidStr}, ${String(t.from || '')}, 'procesando')
    ON CONFLICT (tx_hash) DO NOTHING RETURNING tx_hash`;
  if (!ins[0]) return;
  try {
    const m = await q`SELECT id, order_code FROM usdt_pagos
      WHERE network IS DISTINCT FROM 'BINANCE' AND status = 'esperando' AND amount_usdt = ${paidStr}::numeric
        AND created_at <= to_timestamp(${ts}::double precision / 1000) + interval '1 minute'
        AND expires_at >= to_timestamp(${ts}::double precision / 1000)
      LIMIT 1`;
    if (!m[0]) {
      await q`UPDATE usdt_vistas SET status = 'sin_pedido' WHERE tx_hash = ${hash}`;
      await telegram('⚠️ USDT SIN PEDIDO\n💰 ' + paid + ' USDT\n🔑 ' + corto + '...\n📌 No calza con ningún pago en espera (monto distinto o tarde)\n👉 Resuélvelo a mano');
      return;
    }
    const code = m[0].order_code;
    const upd = await q`UPDATE usdt_pagos SET status = 'confirmado', tx_hash = ${hash},
      paid_amount = ${paidStr}, confirmed_at = now()
      WHERE id = ${m[0].id} AND status = 'esperando' RETURNING id`;
    if (!upd[0]) {
      await q`UPDATE usdt_vistas SET status = 'repetido' WHERE tx_hash = ${hash}`;
      return;
    }
    const o = await q`UPDATE orders SET status = 'PAGADO', paid_at = now()
      WHERE code = ${code} AND status = 'PENDIENTE' AND payment_mode = 'AUTOMATICO' RETURNING id`;
    if (!o[0]) {
      await q`UPDATE usdt_vistas SET status = 'pedido_no_pendiente', order_code = ${code} WHERE tx_hash = ${hash}`;
      await telegram('⚠️ USDT RECIBIDO PERO EL PEDIDO YA NO ESTABA PENDIENTE\n🧾 ' + code + '\n💰 ' + paid + ' USDT\n🔑 ' + corto + '...\n👉 Revisa si pagó dos veces');
      return;
    }
    await q`UPDATE usdt_vistas SET status = 'confirmado', order_code = ${code} WHERE tx_hash = ${hash}`;
    try { const { entregar } = await import('./centralone.js'); await entregar(code); } catch (e) { console.error('entregar error', e?.message || ''); }
    await telegram('✅ PAGO USDT RECIBIDO\n🧾 ' + code + '\n💰 ' + paid + ' USDT\n📌 El pedido pasó a PAGADO');
  } catch (e) {
    console.error('usdt procesar error', e?.code || '', e?.message || '');
    try { await q`UPDATE usdt_vistas SET status = 'error' WHERE tx_hash = ${hash}`; } catch (e2) {}
    await telegram('❌ ERROR PROCESANDO USDT\n💰 ' + paid + ' USDT\n🔑 ' + corto + '...\n👉 Revisa a mano');
  }
}

export async function revisarUsdt(code) {
  const q = sql();
  try {
    await q`UPDATE usdt_pagos SET status = 'expirado'
      WHERE network IS DISTINCT FROM 'BINANCE' AND order_code = ${code} AND status = 'esperando' AND expires_at < now() - interval '5 minutes'`;
    const lock = await q`UPDATE usdt_pagos SET last_check = now()
      WHERE id = (SELECT id FROM usdt_pagos WHERE network IS DISTINCT FROM 'BINANCE' AND order_code = ${code} AND status = 'esperando' ORDER BY id DESC LIMIT 1)
        AND (last_check IS NULL OR last_check < now() - interval '15 seconds')
      RETURNING address, created_at`;
    if (!lock[0]) return;
    const desde = new Date(lock[0].created_at).getTime() - 60000;
    const lista = await traerTransferencias(lock[0].address, desde);
    if (!lista) return;
    for (const t of lista) await procesar(q, t, lock[0].address);
  } catch (e) {
    console.error('usdt revisar error', e?.code || '', e?.message || '');
  }
}
