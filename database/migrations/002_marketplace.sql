-- FieldIn migration 002: venues, booking, split payments, squads, social, rewards
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------- users / profiles additions ----------
ALTER TABLE users ADD COLUMN referral_code varchar(12) UNIQUE DEFAULT upper(substr(md5(gen_random_uuid()::text), 1, 8));
ALTER TABLE users ADD COLUMN referred_by uuid REFERENCES users(id);
ALTER TABLE users ADD COLUMN last_seen_at timestamptz;
CREATE INDEX users_last_seen_idx ON users(last_seen_at);

ALTER TABLE profiles ADD COLUMN solo_available boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN solo_budget_paise integer CHECK (solo_budget_paise IS NULL OR solo_budget_paise >= 0);

-- ---------- venues ----------
CREATE TYPE venue_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE venues (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id         uuid NOT NULL REFERENCES users(id),
  name             varchar(120) NOT NULL,
  description      varchar(1000) NOT NULL DEFAULT '',
  city             varchar(80) NOT NULL,
  area             varchar(80) NOT NULL,
  address          varchar(250) NOT NULL,
  price_paise      integer NOT NULL CHECK (price_paise > 0),         -- price per hour
  open_hour        smallint NOT NULL DEFAULT 6  CHECK (open_hour BETWEEN 0 AND 23),
  close_hour       smallint NOT NULL DEFAULT 23 CHECK (close_hour BETWEEN 1 AND 24),
  amenities        text[] NOT NULL DEFAULT '{}',
  image_url        text,
  status           venue_status NOT NULL DEFAULT 'PENDING',
  rejection_reason varchar(300),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (close_hour > open_hour)
);
CREATE TRIGGER venues_updated BEFORE UPDATE ON venues FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX venues_status_city_idx ON venues(status, lower(city), lower(area));
CREATE INDEX venues_owner_idx ON venues(owner_id);

CREATE TABLE venue_sports (
  venue_id uuid NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  sport_id smallint NOT NULL REFERENCES sports(id),
  PRIMARY KEY (venue_id, sport_id)
);
CREATE INDEX venue_sports_sport_idx ON venue_sports(sport_id);

-- ---------- bookings ----------
CREATE TYPE booking_status AS ENUM
  ('PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'EXPIRED', 'COMPLETED', 'BLOCKED');
CREATE TYPE payment_option AS ENUM ('PAY_ALL', 'SPLIT');

CREATE TABLE bookings (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id       uuid NOT NULL REFERENCES venues(id),
  sport_id       smallint REFERENCES sports(id),
  host_id        uuid NOT NULL REFERENCES users(id),
  starts_at      timestamptz NOT NULL,
  ends_at        timestamptz NOT NULL,
  status         booking_status NOT NULL DEFAULT 'PENDING_PAYMENT',
  payment_option payment_option NOT NULL DEFAULT 'PAY_ALL',
  base_paise     integer NOT NULL CHECK (base_paise >= 0),
  offpeak_paise  integer NOT NULL DEFAULT 0 CHECK (offpeak_paise >= 0),
  coupon_id      uuid,
  coupon_paise   integer NOT NULL DEFAULT 0 CHECK (coupon_paise >= 0),
  coins_awarded  boolean NOT NULL DEFAULT false,
  total_paise    integer NOT NULL CHECK (total_paise >= 0),
  expires_at     timestamptz,
  note           varchar(200),
  cancelled_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  -- THE double-booking guard: no two live bookings of one venue may overlap in time.
  -- Enforced by PostgreSQL itself, so it holds under any amount of concurrency.
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    venue_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status IN ('PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED', 'BLOCKED'))
);
CREATE TRIGGER bookings_updated BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX bookings_host_idx ON bookings(host_id, starts_at DESC);
CREATE INDEX bookings_venue_time_idx ON bookings(venue_id, starts_at);
CREATE INDEX bookings_pending_idx ON bookings(expires_at) WHERE status = 'PENDING_PAYMENT';

CREATE TABLE booking_participants (
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id),
  is_host    boolean NOT NULL DEFAULT false,
  position   varchar(60),
  joined_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (booking_id, user_id)
);
CREATE INDEX booking_participants_user_idx ON booking_participants(user_id);

-- ---------- split payments ----------
CREATE TYPE share_status AS ENUM ('PENDING', 'PAID', 'REFUNDED', 'VOID');

CREATE TABLE booking_shares (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id   uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  seq          smallint NOT NULL,                   -- 1 = captain's share
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  token        varchar(32) NOT NULL UNIQUE,         -- per-head payment link
  user_id      uuid REFERENCES users(id),           -- who paid / claimed it
  status       share_status NOT NULL DEFAULT 'PENDING',
  paid_at      timestamptz,
  UNIQUE (booking_id, seq)
);
CREATE INDEX booking_shares_booking_idx ON booking_shares(booking_id);

CREATE TABLE payments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id        uuid NOT NULL REFERENCES booking_shares(id),
  booking_id      uuid NOT NULL REFERENCES bookings(id),
  user_id         uuid NOT NULL REFERENCES users(id),
  provider        varchar(20) NOT NULL,
  provider_ref    varchar(80) NOT NULL,
  amount_paise    integer NOT NULL CHECK (amount_paise >= 0),
  kind            varchar(10) NOT NULL DEFAULT 'CHARGE' CHECK (kind IN ('CHARGE', 'REFUND')),
  idempotency_key varchar(80),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX payments_idem_idx ON payments(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX payments_one_charge_idx ON payments(share_id) WHERE kind = 'CHARGE';
CREATE INDEX payments_booking_idx ON payments(booking_id);

-- ---------- attendance (feeds trust score, resume, leaderboard) ----------
CREATE TYPE attendance_status AS ENUM ('ATTENDED', 'NO_SHOW');
CREATE TABLE attendance (
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id),
  status     attendance_status NOT NULL,
  marked_by  uuid NOT NULL REFERENCES users(id),
  marked_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (booking_id, user_id)
);
CREATE INDEX attendance_user_idx ON attendance(user_id, status);

-- ---------- squads ----------
CREATE TYPE squad_status AS ENUM ('OPEN', 'FULL', 'CLOSED');
CREATE TABLE squad_posts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  captain_id  uuid NOT NULL REFERENCES users(id),
  booking_id  uuid REFERENCES bookings(id) ON DELETE SET NULL,
  sport_id    smallint NOT NULL REFERENCES sports(id),
  title       varchar(100) NOT NULL,
  city        varchar(80) NOT NULL,
  area        varchar(80) NOT NULL,
  starts_at   timestamptz NOT NULL,
  positions   jsonb NOT NULL,        -- [{ "name": "Goalkeeper", "needed": 1, "filled": 0 }]
  status      squad_status NOT NULL DEFAULT 'OPEN',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX squad_posts_open_idx ON squad_posts(status, starts_at);
CREATE INDEX squad_posts_sport_idx ON squad_posts(sport_id);

CREATE TABLE squad_members (
  post_id   uuid NOT NULL REFERENCES squad_posts(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES users(id),
  position  varchar(60),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TYPE request_kind   AS ENUM ('REQUEST', 'INVITE');
CREATE TYPE request_status AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED');
CREATE TABLE squad_requests (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    uuid NOT NULL REFERENCES squad_posts(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id),   -- the player requesting / being invited
  kind       request_kind NOT NULL DEFAULT 'REQUEST',
  position   varchar(60) NOT NULL,
  message    varchar(200),
  status     request_status NOT NULL DEFAULT 'PENDING',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, user_id)
);
CREATE INDEX squad_requests_user_idx ON squad_requests(user_id, status);

-- ---------- friends & notifications ----------
CREATE TYPE friend_status AS ENUM ('PENDING', 'ACCEPTED');
CREATE TABLE friendships (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES users(id),
  addressee_id uuid NOT NULL REFERENCES users(id),
  status       friend_status NOT NULL DEFAULT 'PENDING',
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_id <> addressee_id)
);
-- one friendship row per unordered pair
CREATE UNIQUE INDEX friendships_pair_idx ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX friendships_addressee_idx ON friendships(addressee_id, status);

CREATE TABLE notifications (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       varchar(40) NOT NULL,
  title      varchar(120) NOT NULL,
  body       varchar(300) NOT NULL DEFAULT '',
  data       jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);

-- ---------- rewards: coins wallet, RVM recycling codes, coupon store ----------
CREATE TABLE wallet_ledger (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta      integer NOT NULL CHECK (delta <> 0),
  reason     varchar(80) NOT NULL,
  kind       varchar(20) NOT NULL,        -- BOOKING, GAME, RECYCLE, REFERRAL, REDEEM, REVERSAL
  ref        varchar(80),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wallet_ledger_user_idx ON wallet_ledger(user_id, created_at DESC);
-- A given reward (e.g. "booking X" or "referral of user Y") can only be granted once.
CREATE UNIQUE INDEX wallet_ledger_once_idx ON wallet_ledger(user_id, kind, ref) WHERE ref IS NOT NULL;

-- One-time recycling codes printed on reverse vending machines. Admin generates them.
CREATE TABLE rvm_codes (
  code        varchar(24) PRIMARY KEY,
  bottles     smallint NOT NULL CHECK (bottles > 0),
  redeemed_by uuid REFERENCES users(id),
  redeemed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE coupons (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code        varchar(12) NOT NULL UNIQUE,
  item_id     varchar(20) NOT NULL,           -- off50 | free400 | bottle | tape
  cost_coins  integer NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coupons_user_idx ON coupons(user_id, used_at);
ALTER TABLE bookings ADD CONSTRAINT bookings_coupon_fk FOREIGN KEY (coupon_id) REFERENCES coupons(id);
