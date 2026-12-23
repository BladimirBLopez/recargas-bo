-- Pagos USDT (BEP20) con NOWPayments. Ejecutar una sola vez en Neon, antes de publicar.
CREATE TABLE IF NOT EXISTS cripto_pagos (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_code TEXT NOT NULL,
  payment_id TEXT NOT NULL UNIQUE,
  parent_payment_id TEXT,
  price_usd NUMERIC(12,2) NOT NULL,
  rate_bs NUMERIC(12,4) NOT NULL,
  pay_amount NUMERIC(20,8) NOT NULL,
  pay_address TEXT NOT NULL,
  actually_paid NUMERIC(20,8),
  -- esperando | vencido | confirmado | incidencia | resuelto | descartado
  status TEXT NOT NULL DEFAULT 'esperando',
  np_status TEXT,
  motivo TEXT,
  last_check TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Un pedido solo puede tener un cobro activo a la vez.
CREATE UNIQUE INDEX IF NOT EXISTS cripto_pagos_activo ON cripto_pagos (order_code) WHERE status = 'esperando';
CREATE INDEX IF NOT EXISTS cripto_pagos_estado ON cripto_pagos (status, created_at DESC);
CREATE INDEX IF NOT EXISTS cripto_pagos_pedido ON cripto_pagos (order_code);
