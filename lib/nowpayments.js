import crypto from 'node:crypto';
import { sql } from './db.js';

// Pagos en USDT por la red BEP20 (BSC) con NOWPayments.
export const MONEDA = 'usdtbsc';
export const VIGENCIA_MIN = 60;
const TOLERANCIA = 0.99; // acepta hasta 1% menos por redondeo o comision de envio

const apiKey = () => String(process.env.NOWPAYMENTS_API_KEY || '').trim();
const ipnSecret = () => String(process.env.NOWPAYMENTS_IPN_SECRET || '').trim();
const base = () => process.env.NOWPAYMENTS_SANDBOX === '1'
  ? 'https://api-sandbox.nowpayments.io/v1'
  : 'https://api.nowpayments.io/v1';
const sitio = () => String(process.env.SITE_URL || 'https://flakitogaming.store').replace(/\/+$/, '');

export const llavesListas = () => apiKey().length > 10 && ipnSecret().length > 10;

export async function criptoConfig() {
  const rows = await sql()`SELECT value FROM app_settings WHERE key = 'cripto'`;
  let v = {};
  try { v = JSON.parse(rows[0]?.value || '{}'); } catch {}
  const rate = Number(v.rate);
  return { activo: v.activo === true, binance: v.binance === true, rate: rate > 1 && rate < 1000 ? rate : null };
}

async function api(path, body) {
  const r = await fetch(base() + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-api-key': apiKey(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) {
    const e = new Error('nowpayments http ' + r.status + ' ' + String(d?.code || ''));
    e.np = String(d?.code || r.status);
    throw e;
  }
  return d;
}

let minimo = { usd: null, hasta: 0 };
// Minimo del momento, en dolares, con 5% de margen porque puede moverse.
export async function minimoUsd() {
  if (minimo.usd && Date.now() < minimo.hasta) return minimo.usd;
  const d = await api('/min-amount?currency_from=' + MONEDA + '&currency_to=' + MONEDA + '&fiat_equivalent=usd');
  const n = Math.max(Number(d.min_amount) || 0, Number(d.fiat_equivalent) || 0);
  if (!(n > 0)) throw new Error('nowpayments minimo invalido');
  minimo = { usd: n * 1.05, hasta: Date.now() + 10 * 60 * 1000 };
  return minimo.usd;
}

export const aUsd = (bs, rate) => Math.ceil((Number(bs) / rate) * 100 - 1e-9) / 100;

function salida(r) {
  return {
    network: 'BEP20 (BSC)',
    address: r.pay_address,
    amountUsdt: String(Number(r.pay_amount)),
    expiresAt: new Date(r.created_at).getTime() + VIGENCIA_MIN * 60000,
  };
}

const vigente = (q, code) => q`SELECT pay_address, pay_amount, created_at FROM cripto_pagos
  WHERE order_code = ${code} AND status = 'esperando'
    AND created_at > now() - interval '55 minutes' LIMIT 1`;

export async function crearPago(order) {
  if (!llavesListas()) return { error: 'cripto_no_disponible' };
  const cfg = await criptoConfig();
  if (!cfg.activo || !cfg.rate) return { error: 'cripto_no_disponible' };
  const q = sql();
  const ex = await vigente(q, order.code);
  if (ex[0]) return salida(ex[0]);

  const usd = aUsd(order.price, cfg.rate);
  if (usd < await minimoUsd()) return { error: 'monto_bajo' };

  // Un cobro vencido se sigue vigilando: si el cliente paga tarde, igual se detecta.
  await q`UPDATE cripto_pagos SET status = 'vencido', updated_at = now()
    WHERE order_code = ${order.code} AND status = 'esperando'`;

  const d = await api('/payment', {
    price_amount: usd,
    price_currency: 'usd',
    pay_currency: MONEDA,
    order_id: order.code,
    order_description: 'Pedido ' + order.code,
    ipn_callback_url: sitio() + '/api/pago/cripto/aviso',
  });
  const monto = Number(d.pay_amount);
  const bien = d.payment_id && String(d.pay_currency).toLowerCase() === MONEDA
    && /^0x[0-9a-fA-F]{40}$/.test(String(d.pay_address))
    && monto >= usd * 0.9 && monto <= usd * 1.1;
  if (!bien) throw new Error('nowpayments respuesta inesperada');

  const ins = await q`INSERT INTO cripto_pagos (order_code, payment_id, price_usd, rate_bs, pay_amount, pay_address, np_status)
    VALUES (${order.code}, ${String(d.payment_id)}, ${usd}, ${cfg.rate}, ${monto}, ${d.pay_address}, ${String(d.payment_status || 'waiting')})
    ON CONFLICT (order_code) WHERE status = 'esperando' DO NOTHING
    RETURNING pay_address, pay_amount, created_at`;
  if (ins[0]) return salida(ins[0]);
  const otro = await vigente(q, order.code); // dos pestanas a la vez: gana la primera
  if (otro[0]) return salida(otro[0]);
  throw new Error('cobro duplicado');
}

function ordenar(v) {
  if (Array.isArray(v)) return v.map(ordenar);
  if (v && typeof v === 'object') {
    return Object.keys(v).sort().reduce((o, k) => { o[k] = ordenar(v[k]); return o; }, {});
  }
  return v;
}

export function firmaOk(data, header) {
  const secret = ipnSecret();
  if (secret.length <= 10 || !header) return false;
  const a = Buffer.from(crypto.createHmac('sha512', secret).update(JSON.stringify(ordenar(data))).digest('hex'));
  const b = Buffer.from(String(header).trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const TEXTO = {
  incompleto: 'El cliente pagó menos de lo debido',
  fallido: 'NOWPayments no pudo completar el pago',
  devuelto: 'NOWPayments devolvió el dinero',
  moneda: 'Pagó con otra moneda u otra red',
  datos: 'Los datos del pago no coinciden con el pedido',
  pedido_cerrado: 'El pedido ya estaba pagado, entregado o cancelado',
  deposito_extra: 'El cliente mandó otro pago a la misma dirección',
};

const aviso = (code, motivo, pagado) => '⚠️ PAGO USDT POR RESOLVER\n🧾 ' + code + '\n💰 Llegó: ' + (Number(pagado) || 0)
  + ' USDT\n📌 ' + TEXTO[motivo] + '\n👉 Resuélvelo en ' + sitio() + '/admin/pagos';

async function incidencia(q, id, code, motivo, pagado) {
  const u = await q`UPDATE cripto_pagos SET status = 'incidencia', motivo = ${motivo}, updated_at = now()
    WHERE id = ${id} AND status IN ('esperando', 'vencido') RETURNING id`;
  return u[0] ? { avisos: [aviso(code, motivo, pagado)] } : {};
}

// Aplica un estado de NOWPayments. Se puede llamar varias veces con el mismo dato sin repetir nada.
// Devuelve { entregar, avisos }: lo lento (proveedor y Telegram) se hace despues de responder.
export async function aplicarEstado(d) {
  const q = sql();
  const pid = String(d?.payment_id || '');
  const estado = String(d?.payment_status || '').toLowerCase().replace(/\s+/g, '_');
  const pagado = Number(d?.actually_paid) || 0;
  if (!pid || !estado) return {};

  const r = (await q`SELECT id, order_code, price_usd, pay_amount, status FROM cripto_pagos WHERE payment_id = ${pid}`)[0];
  if (!r) {
    // Segundo deposito a una direccion conocida: NOWPayments lo manda con otro numero.
    const padre = String(d?.parent_payment_id || '');
    if (!padre || !(pagado > 0) || !['finished', 'partially_paid'].includes(estado)) return {};
    const ins = await q`INSERT INTO cripto_pagos (order_code, payment_id, parent_payment_id, price_usd, rate_bs, pay_amount, pay_address, actually_paid, status, np_status, motivo)
      SELECT order_code, ${pid}, ${padre}, price_usd, rate_bs, pay_amount, pay_address, ${pagado}, 'incidencia', ${estado}, 'deposito_extra'
      FROM cripto_pagos WHERE payment_id = ${padre}
      ON CONFLICT (payment_id) DO NOTHING RETURNING order_code`;
    return ins[0] ? { avisos: [aviso(ins[0].order_code, 'deposito_extra', pagado)] } : {};
  }

  const code = r.order_code;
  await q`UPDATE cripto_pagos SET np_status = ${estado}, updated_at = now(),
      actually_paid = GREATEST(coalesce(actually_paid, 0), ${pagado}::numeric)
    WHERE id = ${r.id} AND np_status IS DISTINCT FROM 'finished'`;

  if (estado === 'expired') {
    await q`UPDATE cripto_pagos SET status = 'vencido' WHERE id = ${r.id} AND status = 'esperando'`;
    return {};
  }
  if (estado === 'partially_paid') return incidencia(q, r.id, code, 'incompleto', pagado);
  if (estado === 'failed') return incidencia(q, r.id, code, 'fallido', pagado);
  if (estado === 'refunded') return incidencia(q, r.id, code, 'devuelto', pagado);
  if (estado.startsWith('wrong_asset')) return incidencia(q, r.id, code, 'moneda', pagado);
  if (estado !== 'finished') return {};

  if (String(d.pay_currency || '').toLowerCase() !== MONEDA) return incidencia(q, r.id, code, 'moneda', pagado);
  if (String(d.order_id || '') !== code || Math.abs(Number(d.price_amount) - Number(r.price_usd)) > 0.01) {
    return incidencia(q, r.id, code, 'datos', pagado);
  }
  if (pagado < Number(r.pay_amount) * TOLERANCIA) return incidencia(q, r.id, code, 'incompleto', pagado);

  // Pago y pedido cambian juntos: o los dos, o ninguno.
  const x = (await q`WITH p AS (
      UPDATE cripto_pagos SET status = 'confirmado', motivo = NULL, updated_at = now()
      WHERE id = ${r.id} AND (status IN ('esperando', 'vencido')
        OR (status = 'incidencia' AND motivo IN ('incompleto', 'fallido')))
      RETURNING order_code
    ), o AS (
      UPDATE orders SET status = 'PAGADO', paid_at = now()
      WHERE code = (SELECT order_code FROM p) AND status = 'PENDIENTE' AND payment_mode = 'AUTOMATICO'
      RETURNING code
    ) SELECT (SELECT count(*) FROM p)::int AS p, (SELECT count(*) FROM o)::int AS o`)[0];

  if (x.p && x.o) {
    return { entregar: code, avisos: ['✅ PAGO USDT RECIBIDO\n🧾 ' + code + '\n💰 ' + pagado + ' USDT (BEP20)\n📌 El pedido pasó a PAGADO'] };
  }
  if (x.p) {
    await q`UPDATE cripto_pagos SET status = 'incidencia', motivo = 'pedido_cerrado' WHERE id = ${r.id}`;
    return { avisos: [aviso(code, 'pedido_cerrado', pagado)] };
  }
  // Aviso repetido: si la entrega se corto antes de empezar, se retoma. entregar() no duplica.
  const pend = await q`SELECT o.code FROM orders o JOIN cripto_pagos c ON c.order_code = o.code
    WHERE c.id = ${r.id} AND c.status = 'confirmado' AND o.status = 'PAGADO' AND o.co_status IS NULL`;
  return pend[0] ? { entregar: code } : {};
}

export async function terminar({ entregar: code, avisos = [] } = {}) {
  if (code) {
    try {
      const { entregar } = await import('./centralone.js');
      await entregar(code);
    } catch (e) { console.error('cripto entregar error', e?.message || ''); }
  }
  if (avisos.length) {
    const { sendTelegram } = await import('./telegram.js');
    for (const t of avisos) await sendTelegram(t);
  }
}

// Respaldo por si se pierde un aviso: consulta a NOWPayments, como mucho cada 20 s por cobro.
export async function revisarPedido(code) {
  if (!llavesListas()) return null;
  const q = sql();
  try {
    const t = await q`UPDATE cripto_pagos SET last_check = now()
      WHERE order_code = ${code} AND status IN ('esperando', 'vencido')
        AND created_at > now() - interval '7 days'
        AND (last_check IS NULL OR last_check < now() - interval '20 seconds')
      RETURNING payment_id`;
    for (const { payment_id } of t) await terminar(await aplicarEstado(await api('/payment/' + encodeURIComponent(payment_id))));
    const s = await q`SELECT np_status FROM cripto_pagos WHERE order_code = ${code} ORDER BY id DESC LIMIT 1`;
    return s[0]?.np_status || null;
  } catch (e) {
    console.error('cripto revisar error', e?.code || '', e?.message || '');
    return null;
  }
}
