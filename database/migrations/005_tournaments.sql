-- FieldIn migration 005: community tournaments. Capacity is enforced in code under a row lock; names and captains by unique indexes.
CREATE TABLE IF NOT EXISTS tournaments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id    uuid NOT NULL REFERENCES users(id),
  sport_id        smallint NOT NULL REFERENCES sports(id),
  name            varchar(120) NOT NULL,
  description     text,
  city            varchar(80) NOT NULL,
  area            varchar(80) NOT NULL,
  starts_at       timestamptz NOT NULL,
  max_teams       smallint NOT NULL CHECK (max_teams BETWEEN 2 AND 64),
  entry_fee_paise integer NOT NULL DEFAULT 0 CHECK (entry_fee_paise >= 0),
  status          varchar(12) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CANCELLED')),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tournaments_open_idx ON tournaments (status, starts_at);
CREATE TABLE IF NOT EXISTS tournament_teams (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  captain_id    uuid NOT NULL REFERENCES users(id),
  team_name     varchar(60) NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tournament_team_captain_uq UNIQUE (tournament_id, captain_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS tournament_team_name_uq ON tournament_teams (tournament_id, lower(team_name));
