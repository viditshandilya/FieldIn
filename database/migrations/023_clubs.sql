-- FieldIn migration 023: clubs and societies (a standing group people can find and join; unlike a one-off squad request).
CREATE TABLE IF NOT EXISTS clubs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    uuid NOT NULL REFERENCES users(id),
  kind        varchar(8) NOT NULL DEFAULT 'CLUB' CHECK (kind IN ('CLUB','SOCIETY')),
  name        varchar(80) NOT NULL,
  sport_id    smallint REFERENCES sports(id),
  city        varchar(80) NOT NULL,
  area        varchar(80) NOT NULL,
  description text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS clubs_name_city_uq ON clubs (lower(name), lower(city)) WHERE is_active;
CREATE INDEX IF NOT EXISTS clubs_browse_idx ON clubs (is_active, city, created_at DESC);
CREATE TABLE IF NOT EXISTS club_members (
  club_id   uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES users(id),
  role      varchar(6) NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER','MEMBER')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, user_id)
);
CREATE INDEX IF NOT EXISTS club_members_user_idx ON club_members (user_id);
