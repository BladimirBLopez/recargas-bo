import { allGames } from '@/lib/games-state';
import { sql } from '@/lib/db';
import { isAdmin } from '@/lib/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function okUrl(u) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && x.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

// Guarda (o quita con qr_url: null) el QR propio de un paquete de Free Fire.
export async function PATCH(req) {
  if (!await isAdmin(req)) return json({ error: 'no_autorizado' }, 401);
  let body = null;
  try { body = await req.json(); } catch {}
  const id = String(body?.id || '');
  const url = body?.qr_url === null ? null : String(body?.qr_url || '');
  if (url !== null && !okUrl(url)) return json({ error: 'qr_invalido' }, 400);
  const ff = (await allGames()).find((g) => g.slug === 'free-fire');
  if (!ff?.packages?.some((p) => p.id === id)) return json({ error: 'solo_free_fire' }, 400);
  try {
    await sql()`INSERT INTO package_settings (package_id, price, cost, active, qr_url, updated_at)
      VALUES (${id}, NULL, NULL, true, ${url}, now())
      ON CONFLICT (package_id) DO UPDATE SET qr_url = EXCLUDED.qr_url, updated_at = now()`;
    return json({ ok: true, qr_url: url });
  } catch (e) {
    console.error('paquete-qr error', e?.code || '', e?.message || '');
    return json({ error: 'db' }, 500);
  }
}
