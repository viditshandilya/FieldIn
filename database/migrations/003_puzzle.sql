-- FieldIn migration 003: puzzle levels (each cleared level = 1% off every booking) and removal of the RVM recycling flow.
DROP TABLE IF EXISTS rvm_codes;

CREATE TABLE puzzle_progress (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  cleared    smallint NOT NULL DEFAULT 0 CHECK (cleared >= 0 AND cleared <= 20),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE puzzle_attempts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level      smallint NOT NULL CHECK (level BETWEEN 1 AND 20),
  started_at timestamptz NOT NULL DEFAULT now(),
  solved_at  timestamptz
);
CREATE INDEX puzzle_attempts_user_idx ON puzzle_attempts(user_id, solved_at);

ALTER TABLE bookings
  ADD COLUMN puzzle_pct   smallint NOT NULL DEFAULT 0 CHECK (puzzle_pct BETWEEN 0 AND 20),
  ADD COLUMN puzzle_paise integer  NOT NULL DEFAULT 0 CHECK (puzzle_paise >= 0);
