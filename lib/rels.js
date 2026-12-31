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
  // La API de Rels no permite comprar ofertas por ID: se entregan a mano.
  const OFERTAS_AUTOMATICAS = false;
  if (!OFERTAS_AUTOMATICAS) {
    await updateRelsOrder(orderCode, { status: 'manual_pending', error: null });
    const [p] = await sql()`SELECT player_id, package_label, price FROM orders WHERE code = ${orderCode}`;
    const aviso = '🛠️ OFERTA PAGADA · ENTREGA MANUAL\n' + orderCode + '\nID: ' + p?.player_id + '\n' + p?.package_label + ' · Bs ' + p?.price
      + '\nComprar: https://app.relsstore.pe/tienda/free-fire-latam';
    return { ok: false, reason: 'entrega_manual', aviso };
  }

  const q = sql();
  const rows = await q`
    SELECT o.id, o.code, o.player_id, o.status, o.discount, f.product_id,
           f.expected_price, f.currency, f.reference, f.status AS fulfillment_status
    FROM orders o
    JOIN rels_order_fulfillments f ON f.order_id = o.id
    WHERE o.code = ${orderCode}
    LIMIT 1`;
  const order = rows[0];
  if (!order) return { ok: false, reason: 'sin_mapeo' };
  if (order.status !== 'PAGADO' || order.discount !== true) return { ok: false, reason: 'no_aplica' };
  if (['en_proceso', 'entregado', 'devuelto'].includes(order.fulfillment_status)) {
    return { ok: true, status: order.fulfillment_status, duplicate: true };
  }

  await q`UPDATE rels_order_fulfillments
    SET status = 'enviando', last_error = NULL, updated_at = now()
    WHERE order_id = ${order.id}`;

  try {
    const result = await request('/pedidos', {
      method: 'POST',
      body: {
        productoId: order.product_id,
        idJugador: order.player_id,
        referencia: order.reference,
        precioEsperado: Number(order.expected_price),
      },
      timeout: 10000,
    });

    const providerOrder = result.data?.data?.pedido;
    if (result.ok && providerOrder?.referencia === order.reference) {
      const status = ['en_proceso', 'entregado', 'devuelto'].includes(providerOrder.estado)
        ? providerOrder.estado
        : 'en_proceso';
      await updateRelsOrder(order.reference, {
        status,
        providerOrderCode: providerOrder.codigo || null,
        error: null,
      });
      return { ok: true, status, providerOrderCode: providerOrder.codigo || null };
    }

    const code = result.code || 'RELS_ORDER_FAILED';
    await updateRelsOrder(order.reference, { status: 'error', error: code });
    return { ok: false, reason: code, httpStatus: result.status };
  } catch (error) {
    // Same reference is idempotent at Rels; a retry cannot double-buy.
    const code = String(error?.name || error?.code || 'network_error').slice(0, 80);
    await updateRelsOrder(order.reference, { status: 'incierto', error: code });
    return { ok: false, reason: 'incierto' };
  }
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
