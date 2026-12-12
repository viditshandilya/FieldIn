-- v25: anonymous behaviour events (what people look at, tap first, how long they stay). No IP, no user id, no typed text.
CREATE TABLE IF NOT EXISTS insight_events (
  id          BIGSERIAL PRIMARY KEY,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  sid         TEXT NOT NULL,
  kind        TEXT NOT NULL,
  path        TEXT NOT NULL,
  data        JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS insight_events_time_idx ON insight_events (created_at);
CREATE INDEX IF NOT EXISTS insight_events_kind_idx ON insight_events (kind, created_at);
