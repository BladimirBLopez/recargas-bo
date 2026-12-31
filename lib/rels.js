import crypto from 'node:crypto';
import { sql } from './db.js';

const API = 'https://app.relsstore.pe/api/v1';

function apiKey() {
  return String(process.env.RELS_API_KEY || '').trim();
}

async function request(path, options = {}) {
  const key = apiKey();
  if (!key) return { ok: false, status: 503, data: null, code: 'RELS_NOT_CONFIGURED' };
  const response = await fetch(API + path, {
    method: options.method || 'GET',
    headers: {
      Authorization: 'Bearer ' + key,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    cache: 'no-store',
    signal: AbortSignal.timeout(options.timeout || 9000),
  });
  const data = await response.json().catch(() => null);
  return {
    ok: response.ok && data?.success === true,
    status: response.status,
    data,
    code: String(data?.code || data?.error || ''),
  };
}

export function diamondOfferKey(value) {
  const match = String(value || '').match(/(\d[\d\s.,]*)\s*\+\s*(\d[\d\s.,]*)/);
  if (!match) return '';
  const base = Number(match[1].replace(/\D/g, ''));
  const bonus = Number(match[2].replace(/\D/g, ''));
  return Number.isSafeInteger(base) && Number.isSafeInteger(bonus) && base > 0
    ? `${base}+${bonus}`
    : '';
}

export async function listFreeFireProducts() {
  const result = await request('/productos?juego=free-fire');
  if (!result.ok || !Array.isArray(result.data?.data?.productos)) {
    const error = new Error(result.code || 'rels_catalog_unavailable');
    error.status = result.status;
    throw error;
  }
  return {
    currency: String(result.data?.data?.moneda || '').toUpperCase(),
    products: result.data.data.productos,
  };
}

// Read-only lookup. An unavailable provider is not an empty offer list.
export async function lookupAccountOffers(playerId) {
  try {
    const result = await request('/ofertas', { method: 'POST', body: { idJugador: playerId } });
    if (result.code === 'INVALID_PLAYER_ID') return { source: 'invalid' };
    const data = result.data?.data;
    if (result.ok && Array.isArray(data?.ofertas)) {
      const keys = data.ofertas.map(offer => diamondOfferKey(offer?.nombre));
      if (keys.every(Boolean) && !(data.hayOfertas === true && !keys.length)) {
        return { source: 'provider', keys: new Set(keys) };
      }
    }
    return { source: 'manual' };
  } catch {
    return { source: 'manual' };
  }
}

export function findFreeFireProduct(products, label) {
  const wanted = diamondOfferKey(label);
  if (!wanted) return null;
  const matches = products.filter((product) =>
    product?.id && diamondOfferKey(product?.nombre) === wanted
  );
  return matches.length === 1 ? matches[0] : null;
}

export async function testPurchase({ productId, playerId, reference, expectedPrice }) {
  return request('/pedidos', {
    method: 'POST',
    body: {
      productoId: productId,
      idJugador: playerId,
      referencia: reference,
      precioEsperado: expectedPrice,
      prueba: true,
    },
  });
}

export async function purchaseDiscountOrder(orderCode) {
  const q = sql();
  const [order] = await q`
    WITH paid AS (
      SELECT id, code, player_id, package_label, price FROM orders
      WHERE code = ${orderCode} AND discount IS TRUE AND status = 'PAGADO'
      FOR UPDATE
    ), marked AS (
      INSERT INTO rels_order_fulfillments (order_id, reference, status)
      SELECT id, code, 'manual_pending' FROM paid
      ON CONFLICT (order_id) DO UPDATE
        SET status = 'manual_pending', last_error = NULL, updated_at = now()
        WHERE rels_order_fulfillments.status IN ('awaiting_payment', 'error')
      RETURNING order_id
    )
    SELECT paid.* FROM paid JOIN marked ON marked.order_id = paid.id`;
  if (!order) return { ok: true, status: 'sin_cambio' };
  const aviso = 'Oferta pagada: entrega manual\n' + orderCode + '\nID: ' + order.player_id
    + '\n' + order.package_label + ' - Bs ' + order.price
    + '\nComprar: https://app.relsstore.pe/tienda/free-fire-latam';
  return { ok: false, reason: 'entrega_manual', aviso };
}

export async function updateRelsOrder(reference, update) {
  const q = sql();
  await q`UPDATE rels_order_fulfillments
    SET status = ${update.status},
        provider_order_code = COALESCE(${update.providerOrderCode ?? null}, provider_order_code),
        last_error = ${update.error ?? null},
        last_checked_at = now(),
        updated_at = now()
    WHERE reference = ${reference}`;
  if (update.status === 'entregado') {
    await q`UPDATE orders o SET status = 'ENTREGADO'
      FROM rels_order_fulfillments f
      WHERE f.order_id = o.id AND f.reference = ${reference}
        AND o.status = 'PAGADO'`;
  }
}

export async function maybeRefreshRelsOrder(orderCode) {
  const q = sql();
  const claim = await q`UPDATE rels_order_fulfillments f
    SET last_checked_at = now(), updated_at = now()
    FROM orders o
    WHERE f.order_id = o.id AND o.code = ${orderCode}
      AND f.status IN ('en_proceso', 'incierto')
      AND (f.last_checked_at IS NULL OR f.last_checked_at < now() - interval '30 seconds')
    RETURNING f.reference, f.status`;
  if (!claim[0]) return;
  const result = await request('/pedidos/' + encodeURIComponent(claim[0].reference));
  const pedido = result.data?.data?.pedido;
  if (!result.ok || !pedido?.estado) return;
  if (!['en_proceso', 'entregado', 'devuelto'].includes(pedido.estado)) return;
  await updateRelsOrder(claim[0].reference, {
    status: pedido.estado,
    providerOrderCode: pedido.codigo || null,
    error: null,
  });
}

export function validRelsWebhook(rawBody, signature) {
  const secret = String(process.env.RELS_WEBHOOK_SECRET || '').trim();
  if (secret.length < 8 || typeof signature !== 'string') return false;
  const normalized = signature.startsWith('sha256=') ? signature.slice(7) : signature;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(normalized);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
