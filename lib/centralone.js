import { sql } from './db.js';

const BASE = 'https://portal.centraloneglobal.com/api/v1';

async function telegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  try {
    await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    });
  } catch (e) {
    console.error('co telegram error');
  }
}

function destino(o) {
  const pid = String(o.player_id || '').trim();
  const pkg = String(o.package_id || '');
  const slug = String(o.game_slug || '');
  if (slug === 'mobile-legends' || pkg.startsWith('ml-') || slug === 'magic-chess-gogo' || pkg.startsWith('magic-chess-gogo-')) {
    const m = pid.match(/^(\d{5,12})\s*\((\d{1,5})\)$/);
    if (!m) return null;
    return { game_user_id: m[1], game_zone_id: m[2] };
  }
  if (slug === 'pubg-mobile' || pkg.startsWith('pubg-')) {
    if (!/^\d{8,12}$/.test(pid)) return null;
    return { game_user_id: pid };
  }
  return { player_id: String(o.player_id) };
}

export async function entregar(code) {
  // Los pedidos con descuento se entregan por Rels, sea cual sea el medio de pago.
  const [pedido] = await sql()`SELECT discount FROM orders WHERE code = ${code}`;
  if (pedido?.discount === true) {
    const { purchaseDiscountOrder } = await import('./rels.js');
    const r = await purchaseDiscountOrder(code);
    if (!r.ok) await telegram(r.aviso || '⚠️ ENTREGA Rels PENDIENTE\n' + code + '\nMotivo: ' + r.reason);
    return r;
  }
  const key = process.env.CO_API_KEY;
  if (!key) return { ok: false, reason: 'sin_llave' };
  const q = sql();
  const rows = await q`SELECT o.id, o.code, o.package_id, o.player_id, o.status, o.payment_mode, o.co_order_id, o.co_status, m.co_product_id, m.game_slug
    FROM orders o JOIN co_products m ON m.package_id = o.package_id
    WHERE o.code = ${code}`;
  const o = rows[0];
  if (!o) return { ok: false, reason: 'sin_mapa' };
  if (o.status !== 'PAGADO' || o.payment_mode !== 'AUTOMATICO' || o.co_order_id || o.co_status) {
    return { ok: false, reason: 'no_aplica' };
  }
  const tp = destino(o);
  if (!tp) {
    await q`UPDATE orders SET co_status = 'error:formato_id' WHERE id = ${o.id} AND co_status IS NULL`;
    await telegram('⚠️ ENTREGA PENDIENTE\n🧾 ' + o.code + '\n📌 El ID o la zona del jugador tiene un formato raro\n👉 Entrégalo a mano');
    return { ok: false, reason: 'formato_id' };
  }
  const claim = await q`UPDATE orders SET co_status = 'enviando'
    WHERE id = ${o.id} AND co_order_id IS NULL AND co_status IS NULL RETURNING id`;
  if (!claim[0]) return { ok: false, reason: 'ya_en_curso' };
  try {
    const res = await fetch(BASE + '/orders', {
      signal: AbortSignal.timeout(8000),
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'flakito-' + o.code,
      },
      body: JSON.stringify({
        items: [{ catalog_item_id: o.co_product_id, quantity: 1, target_payload: tp }],
        note: o.code,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 201 && data?.order?.id) {
      await q`UPDATE orders SET co_order_id = ${data.order.id}, co_status = 'confirmed' WHERE id = ${o.id}`;
      await telegram('📤 PEDIDO ENVIADO A CENTRAL ONE\n🧾 ' + o.code + '\n⏳ Esperando la entrega');
      return { ok: true, coOrderId: data.order.id };
    }
    const why = data?.error?.code || 'http_' + res.status;
    await q`UPDATE orders SET co_status = ${'error:' + why} WHERE id = ${o.id}`;
    await telegram('⚠️ NO SE PUDO ENVIAR\n🧾 ' + o.code + '\n📌 Motivo: ' + ({ insufficient_balance: 'falta saldo en Central One' }[why] || why) + '\n👉 Entrégalo a mano');
    return { ok: false, reason: why };
  } catch (e) {
    console.error('co entregar error', e?.message || '');
    await q`UPDATE orders SET co_status = 'incierto' WHERE id = ${o.id}`;
    await telegram('⚠️ SIN RESPUESTA DE CENTRAL ONE\n🧾 ' + o.code + '\n📌 No sabemos si se creó el pedido\n👉 Revisa el portal antes de repetirlo');
    return { ok: false, reason: 'red' };
  }
}
