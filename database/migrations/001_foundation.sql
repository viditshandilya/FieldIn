-- FieldIn migration 001: foundation (auth, profiles, sports)
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role   AS ENUM ('PLAYER', 'VENUE_OWNER', 'TOURNAMENT_ORGANIZER', 'ADMIN');
CREATE TYPE user_status AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE skill_level AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'PRO');

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  mobile        varchar(10) NOT NULL UNIQUE CHECK (mobile ~ '^[6-9][0-9]{9}$'),
  password_hash text NOT NULL,
  full_name     varchar(100) NOT NULL,
  role          user_role NOT NULL DEFAULT 'PLAYER',
  status        user_status NOT NULL DEFAULT 'ACTIVE',
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX users_role_idx ON users(role);
CREATE INDEX users_status_idx ON users(status);

CREATE TABLE sports (
  id          smallserial PRIMARY KEY,
  slug        varchar(40) NOT NULL UNIQUE,
  name        varchar(60) NOT NULL UNIQUE,
  team_size   smallint NOT NULL DEFAULT 2,
  is_active   boolean NOT NULL DEFAULT true
);
-- Reference data (not demo data): the sports FieldIn supports.
INSERT INTO sports (slug, name, team_size) VALUES
  ('cricket','Cricket',11), ('football','Football',7), ('badminton','Badminton',2),
  ('basketball','Basketball',5), ('tennis','Tennis',2), ('volleyball','Volleyball',6),
  ('table-tennis','Table Tennis',2);

-- City/area are stored per profile; used later for hyperlocal social proof.
CREATE TABLE profiles (
  user_id            uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  avatar_url         text,
  bio                varchar(500),
  city               varchar(80) NOT NULL,
  area               varchar(80) NOT NULL,
  skill_level        skill_level NOT NULL DEFAULT 'BEGINNER',
  preferred_position varchar(60),
  playing_style      varchar(120),
  availability       jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER profiles_updated BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX profiles_city_area_idx ON profiles(lower(city), lower(area));

CREATE TABLE profile_sports (
  user_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport_id smallint NOT NULL REFERENCES sports(id),
  PRIMARY KEY (user_id, sport_id)
);
CREATE INDEX profile_sports_sport_idx ON profile_sports(sport_id);

-- Refresh tokens: only a SHA-256 hash is stored. family_id enables reuse detection.
CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id   uuid NOT NULL,
  token_hash  char(64) NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens(user_id);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens(family_id);

-- Audit trail for privileged actions.
CREATE TABLE admin_actions (
  id          bigserial PRIMARY KEY,
  admin_id    uuid NOT NULL REFERENCES users(id),
  action      varchar(60) NOT NULL,
  target_type varchar(40) NOT NULL,
  target_id   text NOT NULL,
  details     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_actions_admin_idx ON admin_actions(admin_id, created_at DESC);
