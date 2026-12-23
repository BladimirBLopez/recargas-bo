import { sql } from '../../../../lib/db.js';
import { isAdmin } from '../../../../lib/admin.js';
import { binanceListo } from '../../../../lib/binance.js';
import { criptoConfig, llavesListas, minimoUsd, revisarPedido, terminar } from '../../../../lib/nowpayments.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(req) {
  if (!(await isAdmin(req))) return json({ error: 'no_autorizado' }, 401);
  try {
    const q = sql();
    const llaves = llavesListas();
    const cfg = await criptoConfig();
    const pagos = await q`SELECT c.id, c.order_code, c.pay_amount, c.actually_paid, c.motivo, c.created_at,
        o.status AS pedido, o.package_label, o.player_id, o.price
      FROM cripto_pagos c LEFT JOIN orders o ON o.code = c.order_code
      WHERE c.status = 'incidencia' ORDER BY c.id DESC LIMIT 30`;
    const n = await q`SELECT count(*)::int AS n FROM cripto_pagos
      WHERE status IN ('esperando', 'vencido') AND created_at > now() - interval '2 days'`;
    let minUsd = null;
    if (llaves) { try { minUsd = await minimoUsd(); } catch (e) {} }
    return json({ ...cfg, llaves, llavesBinance: binanceListo(), conexion: minUsd !== null, minUsd, pagos, abiertos: n[0].n });
  } catch (e) {
    console.error('admin cripto get error', e?.code || '', e?.message || '');
    return json({ error: e?.code === '42P01' ? 'falta_tabla' : 'db' }, 500);
  }
}

export async function POST(req) {
  if (!(await isAdmin(req))) return json({ error: 'no_autorizado' }, 401);
  let b;
  try { b = await req.json(); } catch { return json({ error: 'json_invalido' }, 400); }
  const q = sql();
  try {
    if (b?.action === 'config') {
      const rate = Math.round(Number(b.rate) * 100) / 100;
      const activo = b.activo === true;
      const binance = b.binance === true;
      if (!(rate > 1 && rate < 1000)) return json({ error: 'cambio_invalido' }, 400);
      if (activo && !llavesListas()) return json({ error: 'faltan_llaves' }, 409);
      if (binance && !binanceListo()) return json({ error: 'faltan_llaves_binance' }, 409);
      if (binance) await q`SELECT network FROM usdt_pagos LIMIT 1`;
      if (activo) await q`SELECT 1 FROM cripto_pagos LIMIT 1`; // no se enciende si falta la tabla
      await q`INSERT INTO app_settings (key, value, updated_at) VALUES ('cripto', ${JSON.stringify({ activo, binance, rate })}, now())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
      return json({ ok: true, activo, binance, rate });
    }

    if (b?.action === 'revisar') {
      const l = await q`SELECT DISTINCT order_code FROM (SELECT order_code FROM cripto_pagos
        WHERE status IN ('esperando', 'vencido') AND created_at > now() - interval '2 days'
        ORDER BY last_check ASC NULLS FIRST LIMIT 8) t`;
      for (const r of l) await revisarPedido(r.order_code);
      return json({ ok: true, revisados: l.length });
    }

    const id = Number(b?.id);
    if (!Number.isInteger(id)) return json({ error: 'datos_invalidos' }, 400);

    if (b.action === 'descartar') {
      const u = await q`UPDATE cripto_pagos SET status = 'descartado', updated_at = now()
        WHERE id = ${id} AND status = 'incidencia' RETURNING id`;
      return u[0] ? json({ ok: true }) : json({ error: 'ya_resuelto' }, 409);
    }

    if (b.action === 'aprobar') {
      const u = await q`WITH o AS (
          UPDATE orders SET status = 'PAGADO', paid_at = now()
          WHERE code = (SELECT order_code FROM cripto_pagos WHERE id = ${id} AND status = 'incidencia' FOR UPDATE)
            AND status IN ('PENDIENTE', 'EXPIRADO', 'CANCELADO') AND payment_mode = 'AUTOMATICO'
          RETURNING code
        ), p AS (
          UPDATE cripto_pagos SET status = 'resuelto', updated_at = now()
          WHERE id = ${id} AND status = 'incidencia' AND EXISTS (SELECT 1 FROM o) RETURNING id
        ) SELECT code FROM o WHERE EXISTS (SELECT 1 FROM p)`;
      if (!u[0]) return json({ error: 'pedido_no_valido' }, 409);
      await terminar({ entregar: u[0].code });
      return json({ ok: true });
    }
    return json({ error: 'datos_invalidos' }, 400);
  } catch (e) {
    if (e?.code === '42703') return json({ error: 'falta_columna' }, 500);
    console.error('admin cripto post error', e?.code || '', e?.message || '');
    return json({ error: e?.code === '42P01' ? 'falta_tabla' : 'db' }, 500);
  }
}
