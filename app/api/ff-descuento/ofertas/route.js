import { sql } from '../../../../lib/db.js';
import { limited } from '../../../../lib/ratelimit.js';
import { createOfferToken } from '../../../../lib/ff-offer-token.js';
import { ffDiscountOpen } from '../../../../lib/ff-discount-hours.js';
import { diamondOfferKey, listFreeFireProducts } from '../../../../lib/rels.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function safeImage(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

export async function POST(req) {
  const ip = (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim();
  if (await limited('ffrels-ofertas:' + ip, 10, 60)) return json({ error: 'limite' }, 429);
  if (Number(req.headers.get('content-length')) > 4096) return json({ error: 'datos_invalidos' }, 413);

  let body;
  try { body = await req.json(); } catch { return json({ error: 'json_invalido' }, 400); }
  const playerId = String(body?.playerId || '').trim();
  if (!/^\d{8,12}$/.test(playerId)) return json({ error: 'id_invalido' }, 400);

  const key = String(process.env.RELS_API_KEY || '').trim();
  if (!key) return json({ error: 'rels_no_configurada' }, 503);

  try {
    const configs = await sql()`SELECT enabled, open_hour, close_hour, timezone FROM ff_discount_config WHERE id = 1`;
    if (configs[0]?.enabled !== true) return json({ error: 'promocion_inactiva' }, 409);
    if (!ffDiscountOpen(configs[0])) return json({ error: 'fuera_horario' }, 409);

    const response = await fetch('https://app.relsstore.pe/api/v1/ofertas', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ idJugador: playerId }),
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) {
      const code = String(result?.code || '');
      if (response.status === 403 || code === 'FORBIDDEN') return json({ error: 'rels_plan_inactivo' }, 403);
      if (response.status === 429 || code === 'RATE_LIMITED') return json({ error: 'rels_limite' }, 429);
      if (code === 'INVALID_PLAYER_ID') return json({ error: 'id_no_valido_en_rels' }, 400);
      return json({ error: 'rels_no_disponible' }, 502);
    }

    // /ofertas does not return productoId; the free product catalog does.
    const catalog = await listFreeFireProducts();

    const q = sql();
    const configured = await q`
      SELECT
        p.id, p.label, p.price, p.base_package_id,
        (
          NOT EXISTS (
            SELECT 1 FROM ff_discount_requests r
            WHERE r.player_id = ${playerId}
              AND r.discount_price_id = p.id
              AND r.status IN ('pendiente', 'aprobado')
              AND (r.order_id IS NOT NULL OR r.expires_at IS NULL OR r.expires_at > now())
          )
          AND NOT EXISTS (
            SELECT 1 FROM orders o
            WHERE o.game_slug = 'free-fire'
              AND o.player_id = ${playerId}
              AND o.discount = true
              AND (o.package_id = p.id OR o.package_id = p.base_package_id)
              AND o.status IN ('PENDIENTE', 'PAGADO', 'ENTREGADO')
          )
        ) AS eligible
      FROM ff_discount_prices p
      WHERE p.active = true AND p.price > 0
      ORDER BY p.sort, p.id`;

    const byLabel = new Map(configured.map((p) => [
      diamondOfferKey(p.label), p,
    ]));
    const offers = (Array.isArray(result.data?.ofertas) ? result.data.ofertas : []).slice(0, 30).map((offer, index) => {
      const label = diamondOfferKey(offer?.nombre);
      const price = label ? byLabel.get(label) : null;
      const relsProduct = label
        ? catalog.products.filter((product) => diamondOfferKey(product?.nombre) === label)
        : [];
      const relsProductMatch = relsProduct.length === 1 ? relsProduct[0] : null;
      const discount = Number(offer?.descuento);
      const diamonds = Number(offer?.diamantes);
      const providerPrice = Number(relsProductMatch?.precio);
      const providerCurrency = String(relsProductMatch?.moneda || catalog.currency || '').toUpperCase();
      const providerReady = Boolean(relsProductMatch && Number.isFinite(providerPrice) && providerPrice > 0 && providerCurrency);
      const eligible = Boolean(price && price.eligible === true && providerReady);
      const expiresAt = Date.now() + 5 * 60 * 1000;
      const checkoutToken = eligible ? createOfferToken({
        v: 1,
        playerId,
        discountPriceId: price.id,
        offerLabel: label,
        productId: String(relsProductMatch.id),
        providerPrice,
        providerCurrency,
        storePrice: Number(price.price),
        exp: expiresAt,
      }) : null;
      return {
        key: `${playerId}-${Number.isSafeInteger(diamonds) ? diamonds : index}-${index}`,
        name: String(offer?.nombre || 'Oferta Free Fire').slice(0, 120),
        diamonds: Number.isSafeInteger(diamonds) ? diamonds : null,
        discount: Number.isFinite(discount) ? discount : null,
        image: safeImage(offer?.imagen),
        configured: Boolean(price),
        providerReady,
        discountPriceId: price?.id || null,
        storePrice: price ? Number(price.price) : null,
        eligible,
        label: price?.label || label || '',
        providerPrice: providerReady ? providerPrice : null,
        providerCurrency: providerReady ? providerCurrency : null,
        checkoutToken,
      };
    });

    return json({
      ok: true,
      playerId,
      nickname: String(result.data?.nombre || '').slice(0, 60),
      region: String(result.data?.region || '').slice(0, 40),
      hayOfertas: result.data?.hayOfertas === true,
      offers,
    });
  } catch (error) {
    console.error('ff rels offers error', error?.code || error?.message || '');
    return json({ error: 'servidor' }, 500);
  }
}
