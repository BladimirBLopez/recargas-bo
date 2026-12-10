import { getSettings } from '@/lib/settings';
import { sql } from '@/lib/db';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const H = { 'Content-Disposition': 'attachment; filename="qr-pago.png"', 'Cache-Control': 'no-store' };

async function local() {
  const data = await readFile(join(process.cwd(), 'public/qr-pago.png'));
  return new Response(data, { headers: { 'Content-Type': 'image/png', ...H } });
}

function okHost(u) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && x.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

// QR propio del paquete: solo Free Fire, decidido en el servidor por el código del pedido.
async function packageQr(code) {
  if (!/^RB-[A-Z0-9]{3,12}$/i.test(code)) return null;
  try {
    const r = await sql()`SELECT s.qr_url FROM orders o
      JOIN package_settings s ON s.package_id = o.package_id
      WHERE o.code = ${code} AND o.game_slug = 'free-fire' LIMIT 1`;
    const u = r[0]?.qr_url;
    return u && okHost(u) ? u : null;
  } catch {
    return null;
  }
}

export async function GET(req) {
  const code = new URL(req.url).searchParams.get('code') || '';
  let url = code ? await packageQr(code) : null;
  if (!url) {
    const { payment_qr } = await getSettings();
    if (payment_qr && payment_qr !== '/qr-pago.png') url = payment_qr;
  }
  if (!url) return local();
  try {
    const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('qr_no_disponible');
    const type = r.headers.get('content-type') || '';
    if (!type.startsWith('image/')) throw new Error('tipo_invalido');
    const data = await r.arrayBuffer();
    if (data.byteLength > 5 * 1024 * 1024) throw new Error('qr_demasiado_grande');
    return new Response(data, { headers: { 'Content-Type': type, ...H } });
  } catch {
    return local();
  }
}
