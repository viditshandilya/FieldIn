-- FieldIn migration 012: store credit.
-- A cancelled booking's refund can be kept as FieldIn credit (in paise). Credit is applied automatically to the next booking.
-- Every change is a ledger row; the balance is the sum. Positive = credit added, negative = credit used on a booking.
CREATE TABLE credit_ledger (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta_paise integer NOT NULL CHECK (delta_paise <> 0),
  kind        varchar(20) NOT NULL CHECK (kind IN ('CANCEL_REFUND', 'BOOKING_USE', 'USE_RETURN', 'ADMIN_GRANT')),
  reason      varchar(120) NOT NULL,
  ref         varchar(80),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX credit_ledger_user_idx ON credit_ledger(user_id, created_at DESC);
-- The same event (a refunded share, a booking that used credit, a returned amount) can only be recorded once per user.
CREATE UNIQUE INDEX credit_ledger_once_idx ON credit_ledger(user_id, kind, ref) WHERE ref IS NOT NULL;

-- How much credit a booking used, so it can be handed back if the booking is cancelled in time or the hold lapses.
ALTER TABLE bookings ADD COLUMN credit_paise integer NOT NULL DEFAULT 0 CHECK (credit_paise >= 0);
