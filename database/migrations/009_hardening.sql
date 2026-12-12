-- 005: hardening for launch scale.

-- Refresh-token rotation: remember WHEN a token was rotated (as opposed to revoked by logout / password change / theft).
-- A rotated token replayed within seconds is a lost response or a second tab, not theft (see authService.refresh).
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS rotated_at timestamptz;
CREATE INDEX IF NOT EXISTS refresh_tokens_expires_idx ON refresh_tokens(expires_at);
CREATE INDEX IF NOT EXISTS refresh_tokens_revoked_idx ON refresh_tokens(revoked_at) WHERE revoked_at IS NOT NULL;

-- Lookups by the "other" side of relationships.
CREATE INDEX IF NOT EXISTS friendships_requester_idx ON friendships(requester_id, status);
CREATE INDEX IF NOT EXISTS squad_members_user_idx ON squad_members(user_id);
CREATE INDEX IF NOT EXISTS squad_posts_captain_idx ON squad_posts(captain_id, status);
CREATE INDEX IF NOT EXISTS bookings_host_status_idx ON bookings(host_id, status);
CREATE INDEX IF NOT EXISTS venues_owner_status_idx ON venues(owner_id, status);

-- Housekeeping scans.
CREATE INDEX IF NOT EXISTS notifications_created_idx ON notifications(created_at);
CREATE INDEX IF NOT EXISTS puzzle_attempts_started_idx ON puzzle_attempts(started_at) WHERE solved_at IS NULL;
