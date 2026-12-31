import crypto from 'node:crypto';
import { sql } from '../../../../lib/db.js';
import { limited } from '../../../../lib/ratelimit.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

// accion "estado": consulta la solicitud. accion "pagar": crea el pedido si fue aprobada.
export async function POST(req) {
  const ip = (req.headers.get('x-forwarded-for') || 'x').split(',')[0].trim();
  if (await limited('ffestado:' + ip, 30, 60)) return json({ error: 'limite' }, 429);

  let body;
  try { body = await req.json(); } catch { return json({ error: 'json_invalido' }, 400); }
  const id = String(body?.requestId || '');
  const token = String(body?.trackingToken || '');
  if (!/^[1-9]\d{0,17}$/.test(id) || !/^[a-f0-9]{64}$/.test(token)) {
    return json({ error: 'datos_invalidos' }, 400);
  }
  const hash = crypto.createHash('sha256').update(token).digest('hex');

  try {
    const q = sql();
    const [s] = await q`
      SELECT r.status, r.order_id, o.status AS order_status,
             (r.order_id IS NULL AND r.expires_at <= now()) AS vencida
      FROM ff_discount_requests r LEFT JOIN orders o ON o.id = r.order_id
      WHERE r.id = ${id}::bigint AND r.tracking_token_hash = ${hash}`;
    if (!s) return json({ error: 'no_encontrada' }, 404);

    const final = { PAGADO: 'pagado', ENTREGADO: 'entregado', CANCELADO: 'cancelado', EXPIRADO: 'vencida' }[s.order_status];
    if (final) return json({ ok: true, estado: final });
    const estado = s.vencida ? 'vencida' : s.status;
    if (body?.accion !== 'pagar') return json({ ok: true, estado });
    if (estado !== 'aprobado') return json({ error: 'no_aprobada' }, 409);

    if (!s.order_id) {
      const code = 'RB-' + crypto.randomBytes(5).toString('hex').slice(0, 7).toUpperCase();
      await q`
        WITH solicitud AS MATERIALIZED (
          SELECT r.id, r.player_id, r.nickname, r.discount_price_id,
                 r.approved_price, p.label, p.cost
          FROM ff_discount_requests r
          JOIN ff_discount_prices p ON p.id = r.discount_price_id
          JOIN ff_discount_config cfg ON cfg.id = 1
          WHERE r.id = ${id}::bigint AND cfg.enabled = true AND p.active = true
            AND r.status = 'aprobado' AND r.order_id IS NULL
            AND r.expires_at > now() AND r.approved_price > 0
            AND NOT EXISTS (
              SELECT 1 FROM orders pc
              WHERE pc.game_slug = 'free-fire' AND pc.player_id = r.player_id
                AND pc.discount IS TRUE AND pc.package_id IN (p.id, p.base_package_id)
              AND pc.status IN ('PENDIENTE', 'PAGADO', 'ENTREGADO')
            )
          FOR UPDATE OF r
        ), creado AS (
          INSERT INTO orders (code, game_slug, package_id, package_label, price,
                              player_id, nickname, discount, payment_mode, cost)
          SELECT ${code}, 'free-fire', discount_price_id, label, approved_price,
                 player_id, nickname, true, 'AUTOMATICO', cost
          FROM solicitud
          RETURNING id
        )
        UPDATE ff_discount_requests r SET order_id = creado.id
        FROM creado WHERE r.id = ${id}::bigint`;
    }

    const [o] = await q`
      SELECT o.id, o.code, o.package_label, o.price, o.player_id, o.nickname, o.created_at
      FROM ff_discount_requests r JOIN orders o ON o.id = r.order_id
      WHERE r.id = ${id}::bigint AND o.status = 'PENDIENTE'`;
    if (!o) return json({ error: 'beneficio_no_disponible' }, 409);

    return json({
      ok: true,
      estado,
      order: {
        orderId: o.id, code: o.code, slug: 'free-fire', game: 'Free Fire',
        pkg: o.package_label, price: Number(o.price), idLabel: 'ID de jugador',
        id: o.player_id, nick: o.nickname || undefined,
        ts: new Date(o.created_at).getTime(),
      },
    });
  } catch (e) {
    console.error('ff estado error', e?.code || '');
    return json({ error: 'servidor' }, 500);
  }
}
