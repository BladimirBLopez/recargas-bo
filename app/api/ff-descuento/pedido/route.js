import crypto from 'node:crypto';
import { sql } from '../../../../lib/db.js';
import { limited } from '../../../../lib/ratelimit.js';
import { readOfferToken } from '../../../../lib/ff-offer-token.js';
import { ffDiscountOpen } from '../../../../lib/ff-discount-hours.js';
import { testPurchase } from '../../../../lib/rels.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function newCode() {
  return 'RB-' + crypto.randomBytes(5).toString('hex').slice(0, 7).toUpperCase();
}

export async function POST(req) {
  const ip = (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim();
  if (await limited('ffrels-order:' + ip, 5, 600)) return json({ error: 'limite' }, 429);
  if (Number(req.headers.get('content-length')) > 4096) return json({ error: 'datos_invalidos' }, 413);

  let body;
  try { body = await req.json(); } catch { return json({ error: 'json_invalido' }, 400); }
  const playerId = String(body?.playerId || '').trim();
  const discountPriceId = String(body?.discountPriceId || '').trim();
  const nickname = String(body?.nickname || '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 60);
  const offer = readOfferToken(body?.checkoutToken);
  if (!/^\d{8,12}$/.test(playerId) || !/^ffd-[a-z0-9-]{1,40}$/.test(discountPriceId)) {
    return json({ error: 'datos_invalidos' }, 400);
  }
  if (!offer || offer.playerId !== playerId || offer.discountPriceId !== discountPriceId) {
    return json({ error: 'oferta_vencida' }, 409);
  }
  if (!offer.productId || !Number.isFinite(Number(offer.providerPrice)) || Number(offer.providerPrice) <= 0 || !offer.providerCurrency) {
    return json({ error: 'producto_no_disponible' }, 409);
  }

  try {
    const q = sql();
    const config = await q`SELECT enabled, open_hour, close_hour, timezone FROM ff_discount_config WHERE id = 1`;
    if (config[0]?.enabled !== true) return json({ error: 'promocion_inactiva' }, 409);
    if (!ffDiscountOpen(config[0])) return json({ error: 'fuera_horario' }, 409);

    const packs = await q`SELECT id, label, price, cost, base_package_id
      FROM ff_discount_prices
      WHERE id = ${discountPriceId} AND active = true`;
    const pack = packs[0];
    if (!pack || Number(pack.price) !== Number(offer.storePrice)) {
      return json({ error: 'precio_actualizado' }, 409);
    }

    // Rels documents prueba=true as a full validation without charging or saving an order.
    const dryRun = await testPurchase({
      productId: offer.productId,
      playerId,
      reference: 'PREVIEW-' + crypto.randomBytes(8).toString('hex').toUpperCase(),
      expectedPrice: Number(offer.providerPrice),
    });
    if (!dryRun.ok) {
      const status = dryRun.code === 'INSUFFICIENT_FUNDS' ? 409
        : dryRun.code === 'PRICE_CHANGED' ? 409
          : dryRun.code === 'INVALID_PLAYER_ID' ? 400
            : dryRun.code === 'PRODUCT_UNAVAILABLE' ? 409
              : dryRun.status >= 500 ? 503 : 409;
      return json({ error: dryRun.code || 'rels_validacion_fallida' }, status);
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      const code = newCode();
      const rows = await q`
        WITH lock AS MATERIALIZED (
          SELECT pg_advisory_xact_lock(hashtext(${playerId}), hashtext(${discountPriceId}))
        ), inserted AS (
          INSERT INTO orders (
            code, game_slug, package_id, package_label, price, player_id,
            nickname, discount, payment_mode, cost
          )
          SELECT
            ${code}, 'free-fire', p.id, p.label, p.price, ${playerId},
            ${nickname || null}, true, 'AUTOMATICO', p.cost
          FROM ff_discount_prices p, lock
          WHERE p.id = ${discountPriceId}
            AND p.active = true
            AND p.price = ${Number(offer.storePrice)}::numeric
            AND EXISTS (
              SELECT 1 FROM ff_discount_config c
              WHERE c.id = 1 AND c.enabled = true
                AND EXTRACT(HOUR FROM now() AT TIME ZONE COALESCE(NULLIF(c.timezone, ''), 'America/La_Paz')) >= c.open_hour
                AND EXTRACT(HOUR FROM now() AT TIME ZONE COALESCE(NULLIF(c.timezone, ''), 'America/La_Paz')) < c.close_hour
            )
            AND NOT EXISTS (
              SELECT 1 FROM orders o
              WHERE o.game_slug = 'free-fire' AND o.player_id = ${playerId}
                AND o.discount = true
                AND (o.package_id = p.id OR (p.base_package_id IS NOT NULL AND o.package_id = p.base_package_id))
                AND o.status IN ('PENDIENTE', 'PAGADO', 'ENTREGADO')
            )
            AND NOT EXISTS (
              SELECT 1 FROM ff_discount_requests r
              WHERE r.player_id = ${playerId} AND r.discount_price_id = p.id
                AND r.status IN ('pendiente', 'aprobado')
                AND (r.order_id IS NOT NULL OR r.expires_at IS NULL OR r.expires_at > now())
            )
          RETURNING id, code, package_label, price
        ), fulfillment AS (
          INSERT INTO rels_order_fulfillments (
            order_id, reference, product_id, expected_price, currency, status
          )
          SELECT id, code, ${String(offer.productId)}, ${Number(offer.providerPrice)}::numeric,
                 ${String(offer.providerCurrency).toUpperCase()}, 'awaiting_payment'
          FROM inserted
          RETURNING order_id
        )
        SELECT i.id, i.code, i.package_label, i.price
        FROM inserted i JOIN fulfillment f ON f.order_id = i.id`;

      if (rows[0]) {
        return json({
          ok: true,
          order: {
            orderId: rows[0].id,
            code: rows[0].code,
            slug: 'free-fire',
            game: 'Free Fire',
            pkg: rows[0].package_label,
            price: Number(rows[0].price),
            idLabel: 'ID de jugador',
            id: playerId,
            nick: nickname || undefined,
            ts: Date.now(),
          },
        }, 201);
      }
      const exists = await q`SELECT 1 FROM orders WHERE code = ${code}`;
      if (exists.length) continue;
      return json({ error: 'beneficio_no_disponible' }, 409);
    }
    return json({ error: 'codigo_repetido' }, 500);
  } catch (error) {
    console.error('ff discount order error', error?.code || '');
    return json({ error: 'servidor' }, 500);
  }
}
