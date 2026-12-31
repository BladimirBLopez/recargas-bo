import { sql } from '../../../../lib/db.js';
import { isAdmin } from '../../../../lib/admin.js';
import { allGames } from '../../../../lib/games-state.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATUSES = ['PENDIENTE', 'PAGADO', 'ENTREGADO', 'CANCELADO', 'EXPIRADO'];
const NEXT = {
  PENDIENTE: ['PAGADO', 'CANCELADO'],
  PAGADO: ['ENTREGADO', 'PENDIENTE'],
  CANCELADO: ['PENDIENTE'],
  EXPIRADO: ['PENDIENTE'],
};

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

// CSV: evita que Excel ejecute fórmulas escritas en el nickname
function cell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
const bo = (d) => (d ? new Date(new Date(d).getTime() - 4 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ') : '');

export async function GET(req) {
  if (!await isAdmin(req)) return json({ error: 'no_autorizado' }, 401);
  const sp = new URL(req.url).searchParams;
  const st = sp.get('status');
  const status = STATUSES.includes(st) ? st : null;
  const closed = st === 'cerrados';
  const csv = sp.get('format') === 'csv';
  const g = sp.get('game') || '';
  const game = /^[a-z0-9-]{1,60}$/.test(g) ? g : null;
  const f = sp.get('from') || '';
  const t = sp.get('to') || '';
  const from = /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : null;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
  const term = (sp.get('q') || '').trim().slice(0, 40).replace(/[\\%_]/g, (m) => '\\' + m);
  const pat = term ? '%' + term + '%' : null;
  const limit = csv ? 5000 : Math.min(200, Math.max(1, parseInt(sp.get('limit'), 10) || 30));
  try {
    const q = sql();
    const [rows, agg, games] = await Promise.all([
      q`SELECT o.id, o.code, o.game_slug, o.package_label, o.price, o.player_id, o.nickname, o.status, o.co_status, o.payment_mode, o.created_at, o.paid_at, o.discount,
                 f.status AS rels_status, f.last_error AS rels_error, f.provider_order_code AS rels_order_code
          FROM orders o
          LEFT JOIN rels_order_fulfillments f ON f.order_id = o.id
          WHERE (${status}::text IS NULL OR o.status = ${status}::text)
            AND (${closed}::boolean IS NOT TRUE OR o.status IN ('CANCELADO','EXPIRADO'))
            AND (${game}::text IS NULL OR o.game_slug = ${game}::text)
            AND (${from}::date IS NULL OR (o.created_at - interval '4 hours')::date >= ${from}::date)
            AND (${to}::date IS NULL OR (o.created_at - interval '4 hours')::date <= ${to}::date)
            AND (${pat}::text IS NULL OR o.code ILIKE ${pat}::text OR o.player_id ILIKE ${pat}::text OR coalesce(o.nickname,'') ILIKE ${pat}::text)
          ORDER BY o.id DESC LIMIT ${limit + 1}`,
      q`SELECT count(*)::int AS n,
               coalesce(sum(price) FILTER (WHERE status IN ('PAGADO','ENTREGADO')),0) AS vendido
          FROM orders
          WHERE (${status}::text IS NULL OR status = ${status}::text)
            AND (${closed}::boolean IS NOT TRUE OR status IN ('CANCELADO','EXPIRADO'))
            AND (${game}::text IS NULL OR game_slug = ${game}::text)
            AND (${from}::date IS NULL OR (created_at - interval '4 hours')::date >= ${from}::date)
            AND (${to}::date IS NULL OR (created_at - interval '4 hours')::date <= ${to}::date)
            AND (${pat}::text IS NULL OR code ILIKE ${pat}::text OR player_id ILIKE ${pat}::text OR coalesce(nickname,'') ILIKE ${pat}::text)`,
      q`SELECT DISTINCT game_slug FROM orders ORDER BY game_slug`,
    ]);

    if (csv) {
      const names = new Map((await allGames()).map((x) => [x.slug, x.name]));
      const head = ['Código', 'Fecha (Bolivia)', 'Juego', 'Paquete', 'Precio Bs', 'ID jugador', 'Usuario', 'Estado', 'Pagado (Bolivia)'];
      const lines = [head.map(cell).join(',')];
      for (const o of rows.slice(0, limit)) {
        lines.push(
          [
            cell(o.code),
            cell(bo(o.created_at)),
            cell(names.get(o.game_slug) || o.game_slug),
            cell(o.package_label),
            Number(o.price),
            cell(o.player_id),
            cell(o.nickname || ''),
            cell(o.status),
            cell(bo(o.paid_at)),
          ].join(',')
        );
      }
      const day = bo(Date.now()).slice(0, 10);
      return new Response('\ufeff' + lines.join('\r\n'), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="pedidos-' + day + '.csv"',
          'Cache-Control': 'no-store',
        },
      });
    }

    // Con que pago cada pedido. Si una tabla no existe, solo no se muestra ese dato.
    const lista = rows.slice(0, limit);
    const codes = lista.map((o) => o.code);
    const metodo = new Map();
    const leer = async (fn) => { try { for (const r of await fn()) metodo.set(r.order_code, r.m); } catch (e) {} };
    if (codes.length) {
      await Promise.all([
        leer(() => q`SELECT order_code, 'QR' AS m FROM pagos_recibidos WHERE status = 'confirmado' AND order_code = ANY(${codes}::text[])`),
        leer(() => q`SELECT order_code, CASE WHEN network = 'BINANCE' THEN 'Binance' ELSE 'USDT' END AS m FROM usdt_pagos WHERE status = 'confirmado' AND order_code = ANY(${codes}::text[])`),
        leer(() => q`SELECT order_code, 'USDT' AS m FROM cripto_pagos WHERE status IN ('confirmado', 'resuelto') AND order_code = ANY(${codes}::text[])`),
      ]);
    }

    return json({
      orders: lista.map((o) => ({ ...o, metodo: metodo.get(o.code) || null })),
      more: rows.length > limit,
      total: agg[0]?.n || 0,
      vendido: Number(agg[0]?.vendido || 0),
      games: games.map((r) => r.game_slug),
    });
  } catch (e) {
    console.error('admin list error', e?.code || '', e?.message || '');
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
  if (body?.action === 'retry_rels') {
    if (!Number.isInteger(body.id)) return json({ error: 'datos_invalidos' }, 400);
    try {
      const q = sql();
      const rows = await q`SELECT o.code, o.status, o.discount, f.status AS rels_status
        FROM orders o JOIN rels_order_fulfillments f ON f.order_id = o.id
        WHERE o.id = ${body.id} LIMIT 1`;
      const order = rows[0];
      if (!order) return json({ error: 'no_existe' }, 404);
      if (order.status !== 'PAGADO' || order.discount !== true || !['error', 'incierto', 'enviando'].includes(order.rels_status)) {
        return json({ error: 'pedido_no_reintentable' }, 409);
      }
      const { purchaseDiscountOrder } = await import('../../../../lib/rels.js');
      const result = await purchaseDiscountOrder(order.code);
      return json({ ok: result.ok, status: result.status || null, error: result.reason || null }, result.ok ? 200 : 502);
    } catch (e) {
      console.error('admin rels retry error', e?.code || '');
      return json({ error: 'servidor' }, 500);
    }
  }
  const id = body?.id;
  const to = body?.status;
  if (!Number.isInteger(id) || !STATUSES.includes(to)) return json({ error: 'datos_invalidos' }, 400);
  try {
    const q = sql();
    const cur = await q`SELECT status, discount, payment_mode, code FROM orders WHERE id = ${id}`;
    if (!cur[0]) return json({ error: 'no_existe' }, 404);
    const from = cur[0].status;
    if (!(NEXT[from] || []).includes(to)) return json({ error: 'cambio_no_permitido' }, 409);

    if (
      to === 'PENDIENTE' &&
      (from === 'CANCELADO' || from === 'EXPIRADO') &&
      cur[0].discount === true &&
      cur[0].payment_mode === 'MANUAL'
    ) {
      return json({ error: 'promo_no_reactivable' }, 409);
    }

    let upd;
    if (to === 'PAGADO') {
      upd = await q`UPDATE orders SET status = ${to}, paid_at = now() WHERE id = ${id} AND status = ${from} RETURNING id, status, paid_at`;
    } else if (to === 'PENDIENTE') {
      upd = await q`UPDATE orders
        SET status = ${to}, paid_at = NULL
        WHERE id = ${id}
          AND status = ${from}
          AND NOT (
            discount IS TRUE
            AND payment_mode = 'MANUAL'
            AND status IN ('CANCELADO', 'EXPIRADO')
          )
        RETURNING id, status, paid_at`;
    } else {
      upd = await q`WITH u AS (
        UPDATE orders SET status = ${to} WHERE id = ${id} AND status = ${from} RETURNING id, status, paid_at
      ), r AS (
        UPDATE ff_discount_requests SET status = 'vencida'
        WHERE order_id = ${id}::bigint AND status = 'aprobado'
          AND ${to}::text IN ('CANCELADO', 'EXPIRADO')
          AND EXISTS (SELECT 1 FROM u)
        RETURNING id
      ), rf AS (
        UPDATE rels_order_fulfillments SET status = 'entregado', last_error = NULL,
          last_checked_at = now(), updated_at = now()
        WHERE order_id = ${id} AND ${to}::text = 'ENTREGADO' AND EXISTS (SELECT 1 FROM u)
        RETURNING order_id
      )
      SELECT id, status, paid_at FROM u`;
    }
    if (!upd[0]) return json({ error: 'cambio_concurrente' }, 409);
    if (to === 'PAGADO') {
      try {
        if (cur[0].discount === true) {
          const { purchaseDiscountOrder } = await import('../../../../lib/rels.js');
          await purchaseDiscountOrder(cur[0].code);
        } else {
          const { entregar } = await import('../../../../lib/centralone.js');
          await entregar(cur[0].code);
        }
      } catch (e) { console.error('admin fulfillment error', e?.code || ''); }
    }
    return json({ ok: true, order: upd[0] });
  } catch (e) {
    console.error('admin patch error', e?.code || '', e?.message || '');
    return json({ error: 'db' }, 500);
  }
}
