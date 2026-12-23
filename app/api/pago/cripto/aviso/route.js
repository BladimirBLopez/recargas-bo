import { after } from 'next/server';
import { aplicarEstado, firmaOk, terminar } from '../../../../../lib/nowpayments.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

// NOWPayments avisa aqui cada cambio del pago, aunque el cliente cierre la pagina.
export async function POST(req) {
  const raw = await req.text();
  if (raw.length > 20000) return json({ error: 'muy_grande' }, 413);
  let data;
  try { data = JSON.parse(raw); } catch { return json({ error: 'json' }, 400); }
  if (!firmaOk(data, req.headers.get('x-nowpayments-sig'))) return json({ error: 'firma' }, 401);
  try {
    const r = await aplicarEstado(data);
    // Se responde rapido y la recarga se pide despues.
    if (r.entregar || r.avisos) after(() => terminar(r));
    return json({ ok: true });
  } catch (e) {
    console.error('cripto aviso error', e?.code || '', e?.message || '');
    return json({ error: 'db' }, 500); // con error, NOWPayments puede reintentar
  }
}
