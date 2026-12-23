import { sql } from '../../../../lib/db.js';
import { limited } from '../../../../lib/ratelimit.js';
import { crearPagoUsdt, trc20Activo } from '../../../../lib/usdt.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req) {
  if (!trc20Activo()) return json({ error: 'usdt_no_configurado' }, 503);
  const ip = (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim();
  if (await limited('usdt:' + ip, 20)) return json({ error: 'limite' }, 429);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'json_invalido' }, 400); }
  const code = String(body?.code || '').trim().toUpperCase();
  if (!/^RB-[A-Z0-9]{7}$/.test(code)) return json({ error: 'codigo_invalido' }, 400);
  try {
    const rows = await sql()`SELECT code, price, status, payment_mode FROM orders WHERE code = ${code}`;
    const o = rows[0];
    if (!o) return json({ error: 'no_existe' }, 404);
    if (o.status !== 'PENDIENTE' || o.payment_mode !== 'AUTOMATICO') return json({ error: 'pedido_no_pendiente' }, 409);
    const r = await crearPagoUsdt(o);
    if (r.error) return json({ error: r.error }, r.error === 'usdt_no_configurado' ? 503 : 500);
    return json(r);
  } catch (e) {
    console.error('pago usdt error', e?.code || '', e?.message || '');
    return json({ error: 'db' }, 500);
  }
}
