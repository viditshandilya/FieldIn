-- FieldIn migration 017: Eco-Rewards. One-time codes printed on the receipt of a public Reverse Vending Machine (RVM).
-- (Migration 003 dropped the first version of this table. This one is simpler and safer: a code works once, ever.)
CREATE TABLE rvm_codes (
  code        varchar(24) PRIMARY KEY,                     -- stored upper-case, e.g. RVM-7KQ2-M9XA
  coins       smallint NOT NULL DEFAULT 25 CHECK (coins BETWEEN 1 AND 500),
  batch       varchar(40),                                 -- label for a printed batch, e.g. "Jaipur Junction Dec"
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  redeemed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  redeemed_at timestamptz,
  CHECK (redeemed_by IS NULL OR redeemed_at IS NOT NULL)   -- if someone is recorded, so is the time (a deleted user keeps the time)
);
CREATE INDEX rvm_codes_redeemer_idx ON rvm_codes (redeemed_by, redeemed_at DESC) WHERE redeemed_by IS NOT NULL;
