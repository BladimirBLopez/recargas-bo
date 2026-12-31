CREATE TABLE IF NOT EXISTS rels_order_fulfillments (
  order_id INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  reference TEXT NOT NULL UNIQUE,
  product_id TEXT NOT NULL,
  expected_price NUMERIC(14,4) NOT NULL,
  currency TEXT NOT NULL,
  provider_order_code TEXT,
  status TEXT NOT NULL DEFAULT 'awaiting_payment',
  last_error TEXT,
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rels_order_fulfillments_status_idx
  ON rels_order_fulfillments(status, updated_at);
