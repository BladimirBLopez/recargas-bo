import { sql } from '../../../lib/db.js';
import { getUser, SESSION_COOKIE } from '../../../lib/auth.js';
import { limited } from '../../../lib/ratelimit.js';
import { allGames, maintenanceMap, packageMap, applyPackages } from '../../../lib/games-state.js';
import { loadPackageSections } from '../../../lib/package-sections.js';
import { getEvoPackageStock } from '../../../lib/centralone-stock.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function newCode() {
  const a = Date.now().toString(36).toUpperCase().slice(-5);
  const b = Math.random().toString(36).slice(2, 4).toUpperCase().padEnd(2, '0');
  return 'RB-' + a + b;
}

export async function POST(req) {
  const ip = (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim();
  if (await limited('pedido:' + ip, 10)) return json({ error: 'limite' }, 429);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'json_invalido' }, 400);
  }

  const base = (await allGames()).find((g) => g.slug === body?.slug);
  const game = base ? applyPackages(base, await packageMap(), true) : null;
  const pkg = game?.packages.find((p) => p.id === body?.packageId);
  if (!game || !pkg || !pkg.active) return json({ error: 'pack_invalido' }, 400);
  const providerLink = await sql()`SELECT 1 FROM co_products WHERE package_id = ${pkg.id} LIMIT 1`;
  if (!providerLink.length) return json({ error: 'pack_invalido' }, 400);

  // Protección exclusiva de los siete paquetes EVO.
  if (game.slug === 'free-fire') {
    const stock = await getEvoPackageStock(pkg.id);

    if (stock.status === 'out') {
      return json({ error: 'sin_stock' }, 409);
    }

    if (
      stock.status === 'unavailable' ||
      stock.status === 'unlinked'
    ) {
      return json({ error: 'stock_no_verificable' }, 503);
    }
  }

  // Nombre comercial del paquete, incluyendo su bono.
  const packageLabel = (() => {
    const label = String(pkg.label || '').trim();
    const bonus = String(pkg.bonus || '').replace(/^\+?\s*/, '').trim();

    if (!bonus) return label;

    const diamond = /💎/.test(label) || /💎/.test(bonus);
    const base = label.replace(/\s*💎\s*$/, '').trim();
    const extra = bonus.replace(/\s*💎\s*$/, '').trim();

    if (!extra) return label;

    if (base.replace(/\s/g, '').toLowerCase()
        .includes('+' + extra.replace(/\s/g, '').toLowerCase())) {
      return label;
    }

    return `${base} + ${extra}${diamond ? ' 💎' : ''}`;
  })();
  try {
    const { sections, assignments } =
      await loadPackageSections();

    const sid = assignments
      .get(game.slug)?.get(pkg.id);

    if (sid) {
      const section = (
        sections.get(game.slug) || []
      ).find(x => x.id === sid);

      if (!section || !section.active) {
        return json({
          error: 'seccion_no_disponible'
        }, 409);
      }
    }
  } catch (e) {
    console.error('pedido secciones', e?.code || '');
    return json({
      error: 'secciones_no_disponibles'
    }, 503);
  }

  const mnt = await maintenanceMap();
  if (mnt.has(game.slug) ? mnt.get(game.slug) : game.maintenance) return json({ error: 'mantenimiento' }, 409);

  const playerId = String(body?.playerId ?? '').trim();
  const okId =
    game.slug === 'free-fire'
      ? /^\d{8,12}$/.test(playerId)
      : game.slug === 'mobile-legends'
        ? /^\d{5,12} \(\d{1,5}\)$/.test(playerId)
        : game.slug === 'roblox'
        ? /^[A-Za-z0-9_]{3,20}$/.test(playerId)
        : game.slug === 'pubg-mobile'
        ? /^\d{7,14}$/.test(playerId)
        : playerId.length > 3 && playerId.length <= 40;
  if (!okId) return json({ error: 'id_invalido' }, 400);

  const nickname = body?.nickname ? String(body.nickname).trim().slice(0, 60) : null;

  try {
    const q = sql();
    const hasSessionCookie = (
      req.headers.get('cookie') || ''
    ).split(';').some(
      (part) => part.trim().startsWith(
        SESSION_COOKIE + '='
      )
    );

    let user;

    try {
      user = await getUser(req);
    } catch (e) {
      console.error(
        'pedido sesion error',
        e?.code || ''
      );
      return json({
        error: 'sesion_no_verificable',
      }, 503);
    }

    if (hasSessionCookie && !user) {
      return json({
        error: 'sesion_expirada',
      }, 401);
    }

    const userId = user?.id ?? null;

    // Reutilizar solo pedidos de la misma cuenta autenticada.
    try {
      const ex = await q`SELECT id, code, created_at, price, package_label FROM orders
        WHERE status = 'PENDIENTE' AND game_slug = ${game.slug} AND package_id = ${pkg.id}
          AND player_id = ${playerId}
          AND user_id = ${userId}::bigint
          AND payment_mode = 'AUTOMATICO'
          AND created_at > now() - interval '90 minutes'
        ORDER BY id DESC LIMIT 1`;
      if (ex[0]) {
        return json({
          orderId: ex[0].id,
          code: ex[0].code,
          ts: new Date(ex[0].created_at).getTime(),
          game: game.name,
          pkg: ex[0].package_label || packageLabel,
          price: Number(ex[0].price),
          reused: true,
        });
      }
    } catch (e) {}

    for (let i = 0; i < 3; i++) {
      const code = newCode();
      try {
        const rows = await q`INSERT INTO orders (code, game_slug, package_id, package_label, price, player_id, nickname, user_id)
          VALUES (${code}, ${game.slug}, ${pkg.id}, ${packageLabel}, ${pkg.price}, ${playerId}, ${nickname}, ${userId})
          RETURNING id, code, created_at`;
        const r = rows[0];
        if (pkg.cost !== null) {
          try {
            await q`UPDATE orders SET cost = ${pkg.cost} WHERE id = ${r.id}`;
          } catch (e) {}
        }
        return json({
          orderId: r.id,
          code: r.code,
          ts: new Date(r.created_at).getTime(),
          game: game.name,
          pkg: packageLabel,
          price: pkg.price,
        });
      } catch (e) {
        if (e?.code !== '23505') throw e;
      }
    }
    return json({ error: 'codigo_repetido' }, 500);
  } catch (e) {
    console.error('pedido error', e?.code || '', e?.message || '');
    return json({ error: 'no_se_pudo_crear' }, 500);
  }
}
