import { isAdmin } from '../../../../lib/admin.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE = 'https://portal.centraloneglobal.com/api/v1';
const RX = /free.?fire|mobile.?legends|pubg|roblox|entel|blood.?strike|steam|razer|arena.?breakout|magic.?chess|fc.?mobile|ea.?fc|call.?of.?duty|cod.?mobile/i;
const txt = (t, status = 200) => new Response(t, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

async function leer(path, key) {
  const r = await fetch(BASE + path, { headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(8000), cache: 'no-store' });
  const d = await r.json().catch(() => ({}));
  return r.ok ? d : { fallo: d?.error?.code || 'http_' + r.status };
}

export async function GET(req) {
  if (!await isAdmin(req)) return txt('no autorizado', 401);
  const qs = (new URL(req.url).searchParams.get('q') || '').replace(/[^\w\s.|-]/g, '').slice(0, 80);
  const rx = qs ? new RegExp(qs, 'i') : RX;
  const key = process.env.CO_API_KEY;
  if (!key) return txt('falta CO_API_KEY', 500);
  try {
    const [s, c] = await Promise.all([leer('/balance', key), leer('/catalog', key)]);
    const saldo = s.fallo ? 'error ' + s.fallo : s.available_balance + ' ' + s.currency;
    if (c.fallo) return txt('Saldo: ' + saldo + '\nCatalogo: error ' + c.fallo);
    const filas = (c.items || [])
      .filter((i) => rx.test(i.name + ' ' + i.product_family_name))
      .map((i) => [i.name, i.region, i.reseller_price, i.in_stock ? 'stock' : 'SIN STOCK', 'cant=' + (i.available_stock ?? 'null'),
        (i.target_schema || []).map((f) => f.key + (f.options ? '=' + f.options.map((o) => o.value).join('/') : '')).join(',') || 'sin datos',
        i.product_id].join(' | '))
      .sort();
    return txt('Saldo: ' + saldo + '\nTotal catalogo: ' + (c.items || []).length + '\n\n' + filas.join('\n'));
  } catch (e) {
    return txt('sin respuesta de Central One', 502);
  }
}
