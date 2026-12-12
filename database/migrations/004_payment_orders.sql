-- FieldIn migration 004: gateway orders. An order binds a Razorpay order id to ONE share and ONE payer,
-- so a payment made for someone else's share (or a different amount) can never settle this one.
CREATE TABLE IF NOT EXISTS payment_orders (
  order_id     varchar(64) PRIMARY KEY,
  share_id     uuid NOT NULL REFERENCES booking_shares(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_orders_share_idx ON payment_orders(share_id, user_id);
