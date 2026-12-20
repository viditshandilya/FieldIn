-- Streaks: a daily check-in streak (cheap coins, brings people back) and a weekly play streak (needs a real attended game).
CREATE TABLE streaks (
  user_id       uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  daily_count   int  NOT NULL DEFAULT 0,
  daily_last    date,
  best_daily    int  NOT NULL DEFAULT 0,
  weekly_count  int  NOT NULL DEFAULT 0,
  weekly_last   date,              -- the Monday (IST) of the last week with an attended game
  best_weekly   int  NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
