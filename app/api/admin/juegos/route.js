import { games } from '../../../../data/games.js';
import { sql } from '../../../../lib/db.js';
import { thumb } from '../../../../lib/cloudinary.js';
import { isAdmin } from '../../../../lib/admin.js';
import { allGames, imageMap, maintenanceMap, hiddenMap, packageMap, applyPackages } from '../../../../lib/games-state.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(req) {
  if (!await isAdmin(req)) return json({ error: 'no_autorizado' }, 401);
  try {
    const m = await maintenanceMap(true);
    const hm = await hiddenMap();
    const pm = await packageMap();
    const list = await allGames();
    const im = await imageMap();
    const providerLinks = await sql()`SELECT package_id FROM co_products`;
    const providerPackageIds = new Set(providerLinks.map((row) => String(row.package_id)));
    const catalog = list.map((g) => {
      const packages = applyPackages(g, pm, true).packages
        .filter((p) => providerPackageIds.has(String(p.id)))
        .map((p) => ({
          id: p.id,
          label: p.label,
          baseLabel: p.baseLabel || p.label,
          price: p.price,
          basePrice: p.basePrice,
          custom: Boolean(p.custom),
          providerLinked: true,
          cost: p.cost,
          active: p.active,
          bonus: p.bonus || '',
        }));
      const hasProviderPackages = packages.length > 0;
      const maintenance = !hasProviderPackages ? true : m.has(g.slug) ? m.get(g.slug) : Boolean(g.maintenance);
      const hidden = hm.get(g.slug) === true;
      return {
        slug: g.slug,
        name: g.name,
        kind: g.kind || null,
        custom: Boolean(g.custom),
        emoji: g.emoji,
        image: im.has(g.slug) ? thumb(im.get(g.slug), 200) : null,
        canToggle: hasProviderPackages,
        maintenance,
        hidden,
        state: hidden ? 'oculto' : maintenance ? 'mantenimiento' : 'publicado',
        packages,
      };
    }).filter((g) => g.packages.length > 0);
    return json({ games: catalog });
  } catch (e) {
    return json({ error: 'db' }, 500);
  }
}

export async function PATCH(req) {
  if (!await isAdmin(req)) return json({ error: 'no_autorizado' }, 401);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'json_invalido' }, 400);
  }
  const [all, providerLinks] = await Promise.all([
    allGames(),
    sql()`SELECT package_id FROM co_products`,
  ]);
  const providerIds = new Set(providerLinks.map((row) => String(row.package_id)));
  const game = all.find((g) => g.slug === body?.slug && (g.packages || []).some((p) => providerIds.has(String(p.id))));
  const hasProviderPackages = Boolean(game);
  const STATES = { publicado: [false, false], mantenimiento: [true, false], oculto: [true, true] };
  if (game && body?.state !== undefined) {
    if (typeof body.state !== 'string' || !Object.prototype.hasOwnProperty.call(STATES, body.state)) {
      return json({ error: 'datos_invalidos' }, 400);
    }
    if (body.state === 'publicado' && !hasProviderPackages) return json({ error: 'sin_paquetes' }, 400);
    const st = STATES[body.state];
    try {
      await sql()`INSERT INTO game_settings (slug, maintenance, hidden, updated_at)
        VALUES (${game.slug}, ${st[0]}, ${st[1]}, now())
        ON CONFLICT (slug) DO UPDATE
        SET maintenance = EXCLUDED.maintenance, hidden = EXCLUDED.hidden, updated_at = now()`;
      const p = await sql()`SELECT count(*)::int AS n FROM orders WHERE game_slug = ${game.slug} AND status = 'PENDIENTE'`;
      return json({ ok: true, state: body.state, pendientes: p[0]?.n || 0 });
    } catch (e) {
      console.error('juegos estado error', e?.code || '', e?.message || '');
      return json({ error: 'db' }, 500);
    }
  }
  if (!game || typeof body?.maintenance !== 'boolean') return json({ error: 'datos_invalidos' }, 400);
  if (!hasProviderPackages) return json({ error: 'sin_paquetes' }, 400);
  try {
    await sql()`INSERT INTO game_settings (slug, maintenance, updated_at)
      VALUES (${game.slug}, ${body.maintenance}, now())
      ON CONFLICT (slug) DO UPDATE SET maintenance = EXCLUDED.maintenance, updated_at = now()`;
    return json({ ok: true });
  } catch (e) {
    console.error('juegos patch error', e?.code || '', e?.message || '');
    return json({ error: 'db' }, 500);
  }
}
