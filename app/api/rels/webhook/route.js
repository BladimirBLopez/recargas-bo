import { sql } from '../../../../lib/db.js';
import { updateRelsOrder, validRelsWebhook } from '../../../../lib/rels.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req) {
  const raw = await req.text();
  if (raw.length > 64 * 1024) return json({ error: 'payload_grande' }, 413);
  const signature = req.headers.get('x-rels-firma') || '';
  if (!validRelsWebhook(raw, signature)) return json({ error: 'no_autorizado' }, 401);

  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'json_invalido' }, 400); }
  const event = String(req.headers.get('x-rels-evento') || body?.evento || '').toLowerCase();
  const pedido = body?.pedido || body?.data?.pedido || body?.data || {};
  const reference = String(pedido?.referencia || '').trim();
  const state = String(pedido?.estado || '').toLowerCase();
  if (!reference || !['pedido.entregado', 'pedido.devuelto', 'pedido.correo_lleno'].includes(event)) {
    return json({ ok: true, ignored: true });
  }
  const status = event === 'pedido.entregado' ? 'entregado' : 'devuelto';
  try {
    const exists = await sql()`SELECT 1 FROM rels_order_fulfillments WHERE reference = ${reference}`;
    if (!exists.length) return json({ ok: true, ignored: true });
    await updateRelsOrder(reference, {
      status,
      providerOrderCode: pedido?.codigo || null,
      error: status === 'devuelto' ? (state || event) : null,
    });
    return json({ ok: true });
  } catch (error) {
    console.error('rels webhook error', error?.code || '');
    return json({ error: 'servidor' }, 500);
  }
}
