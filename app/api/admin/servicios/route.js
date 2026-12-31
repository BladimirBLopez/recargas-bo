import { sql } from '@/lib/db';
import { isAdmin } from '@/lib/admin';
import { cldConfig, thumb, destroyImage } from '@/lib/cloudinary';
import { allGames, imageMap } from '@/lib/games-state';
import { games } from '@/data/games';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function readBody(req) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export async function GET(req) {
  if (!await isAdmin(req)) return json({ error: 'no_autorizado' }, 401);
  try {
    const [list, im] = await Promise.all([allGames(), imageMap()]);
    return json({
      games: list.map((g) => ({
        slug: g.slug,
        name: g.name,
        kind: g.kind,
        emoji: g.emoji,
        custom: Boolean(g.custom),
        idLabel: g.idLabel || '',
        badge: g.badge || '',
        popular: Boolean(g.popular),
        image: im.has(g.slug) ? thumb(im.get(g.slug), 300) : null,
        packages: (g.packages || []).map((p) => ({ id: p.id, label: p.label, price: p.price })),
      })),
    });
  } catch (e) {
    console.error('servicios get error', e?.code || '', e?.message || '');
    return json({ error: 'db' }, 500);
  }
}

export async function POST(req) {
  if (!await isAdmin(req)) return json({ error: 'no_autorizado' }, 401);
  return json({ error: 'catalogo_solo_proveedor' }, 403);
}

export async function PATCH(req) {
  if (!await isAdmin(req)) return json({ error: 'no_autorizado' }, 401);
  const body = await readBody(req);
  const slug = String(body?.slug || '');
  if (!body || !slug) return json({ error: 'datos_invalidos' }, 400);
  if (body.edit) return json({ error: 'catalogo_solo_proveedor' }, 403);
  try {
    if (!(await allGames()).some((g) => g.slug === slug)) return json({ error: 'no_existe' }, 404);
    const q = sql();
    if (body.image) {
      const c = cldConfig();
      if (!c) return json({ error: 'cloudinary_no_configurado' }, 500);
      const url = String(body.image.url || '');
      const pid = String(body.image.public_id || '').slice(0, 200);
      if (!url.startsWith('https://res.cloudinary.com/' + c.cloudName + '/')) return json({ error: 'url_invalida' }, 400);
      const old = await q`SELECT public_id FROM game_images WHERE slug = ${slug}`;
      await q`INSERT INTO game_images (slug, url, public_id, updated_at)
        VALUES (${slug}, ${url}, ${pid}, now())
        ON CONFLICT (slug) DO UPDATE SET url = EXCLUDED.url, public_id = EXCLUDED.public_id, updated_at = now()`;
      if (old[0]?.public_id && old[0].public_id !== pid) await destroyImage(old[0].public_id);
      return json({ ok: true });
    }
    return json({ error: 'datos_invalidos' }, 400);
  } catch (e) {
    console.error('servicios patch error', e?.code || '', e?.message || '');
    return json({ error: 'db' }, 500);
  }
}

export async function DELETE(req) {
  if (!await isAdmin(req)) return json({ error: 'no_autorizado' }, 401);
  const body = await readBody(req);
  const slug = String(body?.slug || '');
  if (!body || !slug) return json({ error: 'datos_invalidos' }, 400);
  try {
    const q = sql();
    if (!body.imageOnly) {
      const cnt = await q`SELECT count(*)::int AS n FROM orders WHERE game_slug = ${slug}`;
      if ((cnt[0]?.n || 0) > 0 && body.force !== true) return json({ error: 'tiene_pedidos', pedidos: cnt[0].n }, 409);
      const fijo = games.find((g) => g.slug === slug);
      let r = await q`DELETE FROM custom_games WHERE slug = ${slug} RETURNING slug, packages`;
      if (!r.length && fijo) {
        await q`INSERT INTO deleted_games (slug) VALUES (${slug}) ON CONFLICT (slug) DO NOTHING`;
        let extra = [];
        try {
          extra = await q`DELETE FROM custom_packages WHERE game_slug = ${slug} RETURNING id`;
        } catch (e) {}
        r = [{ slug, packages: [...(fijo.packages || []), ...extra.map((x) => ({ id: x.id }))] }];
      }
      if (!r.length) return json({ error: 'no_editable' }, 400);
      try {
        await q`DELETE FROM co_products WHERE game_slug = ${slug}`;
      } catch (e) {}
      try {
        await q`DELETE FROM package_section_links WHERE game_slug = ${slug}`;
      } catch (e) {}
      await q`DELETE FROM package_sections
        WHERE game_slug = ${slug}`;
      try {
        await q`DELETE FROM game_settings WHERE slug = ${slug}`;
      } catch (e) {}
      try {
        const ids = (Array.isArray(r[0].packages) ? r[0].packages : []).map((p) => String(p?.id || '')).filter(Boolean);
        for (const pid of ids) await q`DELETE FROM package_settings WHERE package_id = ${pid}`;
      } catch (e) {}
      try {
        await q`DELETE FROM game_details WHERE slug = ${slug}`;
      } catch (e) {}
    }
    const img = await q`DELETE FROM game_images WHERE slug = ${slug} RETURNING public_id`;
    if (img[0]?.public_id) await destroyImage(img[0].public_id);
    return json({ ok: true });
  } catch (e) {
    console.error('servicios delete error', e?.code || '', e?.message || '');
    return json({ error: 'db' }, 500);
  }
}
