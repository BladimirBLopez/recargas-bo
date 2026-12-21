import crypto from 'crypto';
import { isAdmin } from '../../../../lib/admin.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const preferredRegion = 'gru1';

const txt = (t, status = 200) => new Response(t, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

async function leer(path, key, secret) {
  const qs = 'timestamp=' + Date.now();
  const sig = crypto.createHmac('sha256', secret).update(qs).digest('hex');
  const r = await fetch('https://api.binance.com' + path + '?' + qs + '&signature=' + sig, {
    headers: { 'X-MBX-APIKEY': key }, signal: AbortSignal.timeout(8000), cache: 'no-store',
  });
  const d = await r.json().catch(() => ({}));
  return { status: r.status, d };
}

export async function GET(req) {
  if (!await isAdmin(req)) return txt('no autorizado', 401);
  const key = String(process.env.BINANCE_API_KEY || '').trim();
  const secret = String(process.env.BINANCE_API_SECRET || '').trim();
  if (!key || !secret) return txt('faltan variables: key=' + key.length + ' secret=' + secret.length, 500);
  try {
    const p = await leer('/sapi/v1/pay/transactions', key, secret);
    const a = await leer('/sapi/v1/account/apiRestrictions', key, secret);
    const activos = Object.entries(a.d || {}).filter(([, v]) => v === true).map(([k]) => k);
    return txt('Region: ' + (process.env.VERCEL_REGION || '?')
      + '\nPay: http ' + p.status + ' code ' + (p.d?.code ?? '-')
      + '\nPagos encontrados: ' + (Array.isArray(p.d?.data) ? p.d.data.length : '-')
      + '\nPermisos: http ' + a.status + ' ' + activos.join(', '));
  } catch (e) {
    return txt('sin respuesta de Binance', 502);
  }
}
