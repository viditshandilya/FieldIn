-- FieldIn migration 013: half payment up front, half at the venue (no payment gateway needed).
-- The advance goes straight to the venue owner's UPI (QR or pay link). FieldIn never holds that money, so:
--   * the owner confirms it arrived (the booking is confirmed only then);
--   * if the player cancels or reschedules 6+ hours ahead, the advance becomes VENUE CREDIT: "show-only" money that lives in
--     the player's FieldIn account, can only be used at that same venue, and is deducted from the next booking there.
ALTER TYPE payment_option ADD VALUE IF NOT EXISTS 'ADVANCE';

ALTER TABLE venues ADD COLUMN upi_id varchar(80)
  CHECK (upi_id IS NULL OR upi_id ~ '^[A-Za-z0-9._-]{2,60}@[A-Za-z][A-Za-z0-9.-]{1,30}$');

ALTER TABLE bookings
  ADD COLUMN venue_credit_paise  integer NOT NULL DEFAULT 0 CHECK (venue_credit_paise >= 0),   -- venue credit this booking used
  ADD COLUMN due_at_venue_paise  integer NOT NULL DEFAULT 0 CHECK (due_at_venue_paise >= 0),   -- balance the player pays at the venue
  ADD COLUMN advance_utr         varchar(30),                                                   -- UPI reference the player typed in
  ADD COLUMN advance_claimed_at  timestamptz;
-- One UPI reference can back only one live booking (stops the same screenshot being reused).
CREATE UNIQUE INDEX bookings_advance_utr_idx ON bookings (lower(advance_utr))
  WHERE advance_utr IS NOT NULL AND status IN ('PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED');

CREATE TABLE venue_credit_ledger (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  venue_id    uuid NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  delta_paise integer NOT NULL CHECK (delta_paise <> 0),
  kind        varchar(20) NOT NULL CHECK (kind IN ('ADVANCE_KEPT', 'BOOKING_USE', 'USE_RETURN')),
  reason      varchar(120) NOT NULL,
  ref         varchar(80),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX venue_credit_user_idx ON venue_credit_ledger(user_id, venue_id);
CREATE UNIQUE INDEX venue_credit_once_idx ON venue_credit_ledger(user_id, kind, ref) WHERE ref IS NOT NULL;
