-- FieldIn migration 018: weather + turf quality, Live Cam, open pickup games, skill rating (Elo) per sport.

-- Venue extras. All optional: an owner who does nothing keeps the old behaviour.
ALTER TABLE venues
  ADD COLUMN is_outdoor    boolean NOT NULL DEFAULT true,           -- indoor courts never show a rain warning
  ADD COLUMN turf_quality  smallint CHECK (turf_quality BETWEEN 1 AND 5), -- owner's honest 1-5 rating of the surface
  ADD COLUMN live_cam_url  text CHECK (live_cam_url IS NULL OR live_cam_url ~* '^https://'),
  ADD COLUMN lat           numeric(8,5) CHECK (lat BETWEEN -90 AND 90),
  ADD COLUMN lng           numeric(8,5) CHECK (lng BETWEEN -180 AND 180);

-- Open pickup games: anyone can post a walk-in game at a public ground or park.
CREATE TABLE pickup_games (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport_id    smallint NOT NULL REFERENCES sports(id),
  title       varchar(80)  NOT NULL,
  place_name  varchar(120) NOT NULL,
  city        varchar(80)  NOT NULL,
  area        varchar(80)  NOT NULL,
  lat         numeric(8,5) CHECK (lat BETWEEN -90 AND 90),
  lng         numeric(8,5) CHECK (lng BETWEEN -180 AND 180),
  starts_at   timestamptz  NOT NULL,
  max_players smallint     NOT NULL CHECK (max_players BETWEEN 2 AND 30),
  notes       varchar(300),
  status      varchar(10)  NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CANCELLED','DONE')),
  result      char(1)      CHECK (result IN ('A','B','D')),        -- A or B won, D = draw
  created_at  timestamptz  NOT NULL DEFAULT now(),
  CHECK ((status = 'DONE') = (result IS NOT NULL))
);
CREATE INDEX pickup_open_idx ON pickup_games (city, starts_at) WHERE status = 'OPEN';
CREATE INDEX pickup_host_idx ON pickup_games (host_id, status);

CREATE TABLE pickup_players (
  game_id   uuid NOT NULL REFERENCES pickup_games(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  team      char(1) CHECK (team IN ('A','B')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, user_id)
);
CREATE INDEX pickup_players_user_idx ON pickup_players (user_id);

-- Skill rating per sport (chess-style Elo). Everyone starts at 1000.
CREATE TABLE player_ratings (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport_id   smallint NOT NULL REFERENCES sports(id),
  rating     integer NOT NULL DEFAULT 1000 CHECK (rating BETWEEN 100 AND 4000),
  games      integer NOT NULL DEFAULT 0 CHECK (games >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, sport_id)
);
CREATE INDEX player_ratings_sport_idx ON player_ratings (sport_id, rating DESC);
