import QRCode from 'qrcode';
import { sql } from '../../../../lib/db.js';
import { limited } from '../../../../lib/ratelimit.js';
import { binanceListo } from '../../../../lib/binance.js';
import { crearPago, criptoConfig, llavesListas, minimoUsd } from '../../../../lib/nowpayments.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
const ipDe = (req) => (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim();

// Dice a la tienda que botones de cripto mostrar y desde que precio en Bs.
export async function GET() {
  let binance = false;
  try {
    const cfg = await criptoConfig();
    if (!cfg.rate) return json({ activo: false, binance });
    binance = cfg.binance && binanceListo();
    if (!cfg.activo || !llavesListas()) return json({ activo: false, binance });
    return json({ activo: true, binance, minBs: Math.ceil(await minimoUsd() * cfg.rate * 100) / 100 });
  } catch (e) {
    console.error('cripto disponible error', e?.message || '');
    return json({ activo: false, binance });
  }
}

export async function POST(req) {
  if (await limited('cripto:' + ipDe(req), 10)) return json({ error: 'limite' }, 429);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'json_invalido' }, 400); }
  const code = String(body?.code || '').trim().toUpperCase();
  if (!/^RB-[A-Z0-9]{7}$/.test(code)) return json({ error: 'codigo_invalido' }, 400);
  try {
    const o = (await sql()`SELECT code, price, status, payment_mode FROM orders WHERE code = ${code}`)[0];
    if (!o) return json({ error: 'no_existe' }, 404);
    if (o.status !== 'PENDIENTE' || o.payment_mode !== 'AUTOMATICO') return json({ error: 'pedido_no_pendiente' }, 409);
    const r = await crearPago(o);
    if (r.error) return json({ error: r.error }, r.error === 'monto_bajo' ? 409 : 503);
    return json({ ...r, qr: await QRCode.toDataURL(r.address, { margin: 1, width: 480 }) });
  } catch (e) {
    console.error('pago cripto error', e?.code || '', e?.message || '');
    return json({ error: 'no_se_pudo' }, 502);
  }
}
