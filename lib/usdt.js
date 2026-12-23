import { sql } from './db.js';

export const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
export const USDT_EXPIRA_MIN = 30;
// Pago directo por TRON: apagado. Lo reemplaza lib/nowpayments.js (USDT BEP20).
export const trc20Activo = () => process.env.USDT_TRC20_ACTIVO === '1';

export function usdtConfig() {
  const address = String(process.env.USDT_ADDRESS || '').trim();
  const rate = Number(process.env.USDT_RATE_BS);
  const ok = /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address) && rate > 0 && rate < 1000;
  return { ok, address, rate };
}

export async function telegram(text) {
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
    console.error('telegram fetch error');
  }
}

function pagoOut(r) {
  return {
    network: 'TRC20',
    address: r.address,
    amountUsdt: Number(r.amount_usdt).toFixed(4),
    expiresAt: new Date(r.expires_at).getTime(),
  };
}

export async function crearPagoUsdt(order) {
  const cfg = usdtConfig();
  if (!cfg.ok) return { error: 'usdt_no_configurado' };
  const q = sql();
  const ex = await q`SELECT amount_usdt, address, expires_at FROM usdt_pagos
    WHERE network IS DISTINCT FROM 'BINANCE' AND order_code = ${order.code} AND status = 'esperando' AND expires_at > now()
    ORDER BY id DESC LIMIT 1`;
  if (ex[0]) return pagoOut(ex[0]);
  await q`UPDATE usdt_pagos SET status = 'expirado' WHERE network IS DISTINCT FROM 'BINANCE' AND order_code = ${order.code} AND status = 'esperando'`;
  const base = Math.ceil((Number(order.price) / cfg.rate) * 100) / 100;
  const mins = String(USDT_EXPIRA_MIN) + ' minutes';
  for (let i = 0; i < 25; i++) {
    const amount = Math.round((base + (1 + Math.floor(Math.random() * 99)) / 10000) * 10000) / 10000;
    try {
      const rows = await q`INSERT INTO usdt_pagos (order_code, address, amount_usdt, rate_bs, expires_at)
        VALUES (${order.code}, ${cfg.address}, ${amount}, ${cfg.rate}, now() + ${mins}::interval)
        RETURNING amount_usdt, address, expires_at`;
      return pagoOut(rows[0]);
    } catch (e) {
      if (e?.code !== '23505') throw e;
    }
  }
  return { error: 'sin_monto_libre' };
}
