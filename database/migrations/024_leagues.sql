-- FieldIn migration 024: seasonal leagues (round-robin: every team plays every other team once; 3 points a win, 1 a draw).
CREATE TABLE IF NOT EXISTS leagues (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id uuid NOT NULL REFERENCES users(id),
  sport_id     smallint NOT NULL REFERENCES sports(id),
  name         varchar(100) NOT NULL,
  description  text,
  city         varchar(80) NOT NULL,
  area         varchar(80) NOT NULL,
  starts_on    date NOT NULL,
  max_teams    smallint NOT NULL CHECK (max_teams BETWEEN 2 AND 32),
  status       varchar(10) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACTIVE','FINISHED','CANCELLED')),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leagues_browse_idx ON leagues (status, starts_on);
CREATE TABLE IF NOT EXISTS league_teams (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id  uuid NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  captain_id uuid NOT NULL REFERENCES users(id),
  team_name  varchar(60) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT league_team_captain_uq UNIQUE (league_id, captain_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS league_team_name_uq ON league_teams (league_id, lower(team_name));
CREATE TABLE IF NOT EXISTS league_matches (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id    uuid NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  round        smallint NOT NULL,
  home_team_id uuid NOT NULL REFERENCES league_teams(id) ON DELETE CASCADE,
  away_team_id uuid NOT NULL REFERENCES league_teams(id) ON DELETE CASCADE,
  home_score   smallint CHECK (home_score BETWEEN 0 AND 99),
  away_score   smallint CHECK (away_score BETWEEN 0 AND 99),
  played       boolean NOT NULL DEFAULT false,
  CHECK (home_team_id <> away_team_id),
  UNIQUE (league_id, home_team_id, away_team_id)
);
CREATE INDEX IF NOT EXISTS league_matches_league_idx ON league_matches (league_id, round);
