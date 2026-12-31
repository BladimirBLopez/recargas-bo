import { isAdmin } from '@/lib/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' }
  });

export async function POST(req) {
  if (!(await isAdmin(req)))
    return json({ error: 'no_autorizado' }, 401);
  return json({ error: 'catalogo_solo_proveedor' }, 403);
}
