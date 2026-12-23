import { sql } from '../../../../lib/db.js';
import { limited } from '../../../../lib/ratelimit.js';
import { binanceId, binanceListo, revisarBinance } from '../../../../lib/binance.js';
import { criptoConfig } from '../../../../lib/nowpayments.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const json = (b, status = 200) => Response.json(b, { status, headers: { 'Cache-Control': 'no-store' } });
const out = (r) => json({ binanceId: r.address, amountUsdt: Number(r.amount_usdt).toFixed(4), expiresAt: new Date(r.expires_at).getTime() });

// Busca pagos nuevos. La llaman la pagina de pago, el panel y una tarea diaria de Vercel.
export async function GET() {
  try { await revisarBinance(); } catch (e) {
    console.error('binance revisar error', e?.code || '', e?.message || '');
    return json({ error: 'error' }, 500);
  }
  return json({ ok: true });
}

export async function POST(req) {
  const ip = (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim();
  if (await limited('binance:' + ip, 20)) return json({ error: 'limite' }, 429);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'json_invalido' }, 400); }
  const code = String(body?.code || '').trim().toUpperCase();
  if (!/^RB-[A-Z0-9]{7}$/.test(code)) return json({ error: 'codigo_invalido' }, 400);
  try {
    const { binance, rate } = await criptoConfig();
    if (!binance || !rate || !binanceListo()) return json({ error: 'binance_no_configurado' }, 503);
    const id = binanceId();
    const q = sql();
    const [o] = await q`SELECT price, status, payment_mode FROM orders WHERE code = ${code}`;
    if (!o || o.status !== 'PENDIENTE' || o.payment_mode !== 'AUTOMATICO') return json({ error: 'pedido_no_pendiente' }, 409);
    const [ex] = await q`SELECT amount_usdt, address, expires_at FROM usdt_pagos
      WHERE order_code = ${code} AND network = 'BINANCE' AND status = 'esperando' AND expires_at > now() ORDER BY id DESC LIMIT 1`;
    if (ex) return out(ex);
    await q`UPDATE usdt_pagos SET status = 'expirado' WHERE order_code = ${code} AND network = 'BINANCE' AND status = 'esperando'`;
    await q`UPDATE usdt_pagos SET status = 'expirado' WHERE network = 'BINANCE' AND status = 'esperando' AND expires_at < now() - interval '5 minutes'`;
    const base = Math.ceil((Number(o.price) / rate) * 100) / 100;
    for (let i = 0; i < 25; i++) {
      const amount = Math.round((base + (1 + Math.floor(Math.random() * 99)) / 10000) * 10000) / 10000;
      try {
        const [r] = await q`INSERT INTO usdt_pagos (order_code, network, address, amount_usdt, rate_bs, status, expires_at)
          VALUES (${code}, 'BINANCE', ${id}, ${amount}, ${rate}, 'esperando', now() + interval '30 minutes')
          RETURNING amount_usdt, address, expires_at`;
        return out(r);
      } catch (e) { if (e?.code !== '23505') throw e; }
    }
    return json({ error: 'sin_monto_libre' }, 500);
  } catch (e) {
    console.error('pago binance error', e?.code || '', e?.message || '');
    return json({ error: 'db' }, 500);
  }
}
