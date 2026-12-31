BEGIN;
-- Manual orders have no provider quote or provider product identifier.
ALTER TABLE rels_order_fulfillments
  ALTER COLUMN product_id DROP NOT NULL,
  ALTER COLUMN expected_price DROP NOT NULL,
  ALTER COLUMN currency DROP NOT NULL;

INSERT INTO rels_order_fulfillments (order_id, reference, status)
SELECT o.id, o.code, CASE WHEN o.status = 'ENTREGADO' THEN 'entregado' ELSE 'manual_pending' END
FROM orders o
WHERE o.discount IS TRUE AND o.game_slug = 'free-fire' AND o.status IN ('PAGADO', 'ENTREGADO')
ON CONFLICT (order_id) DO NOTHING;
COMMIT;
