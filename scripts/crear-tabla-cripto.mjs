// Crea la tabla cripto_pagos en Neon. Se puede repetir: no borra ni cambia datos.
// Uso: node --env-file=.env.local scripts/crear-tabla-cripto.mjs
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const partes = readFileSync(new URL('./cripto_pagos.sql', import.meta.url), 'utf8')
  .replace(/--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean);
if (process.argv.includes('--ver')) { console.log(partes.join('\n---\n')); process.exit(0); }
try {
  const sql = neon(process.env.DATABASE_URL);
  await sql.transaction(partes.map((p) => sql.query(p)));
  const r = await sql`SELECT to_regclass('public.cripto_pagos') IS NOT NULL AS ok`;
  const c = await sql`SELECT count(*)::int AS n FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'usdt_pagos'
      AND column_name IN ('network', 'tx_hash', 'paid_amount', 'confirmed_at', 'last_check')`;
  console.log(c[0].n === 5 ? '✅ Tabla usdt_pagos lista para Binance' : '❌ usdt_pagos: faltan columnas para Binance (' + c[0].n + ' de 5)');
  console.log(r[0].ok ? '✅ Tabla cripto_pagos lista' : '❌ No se creó la tabla');
} catch (e) {
  console.log('❌ Error:', e.code || '', String(e.message).replace(/postgres\S+/g, '***').slice(0, 200));
  process.exit(1);
}
