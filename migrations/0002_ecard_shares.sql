CREATE TABLE IF NOT EXISTS ecard_shares (
  card_id TEXT PRIMARY KEY,
  user_key TEXT NOT NULL,
  title TEXT NOT NULL,
  is_premium INTEGER NOT NULL DEFAULT 0,
  total_bytes INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ecard_shares_user_created
  ON ecard_shares (user_key, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_ecard_shares_expires_at
  ON ecard_shares (expires_at);

CREATE TABLE IF NOT EXISTS ecard_daily_uploads (
  user_key TEXT NOT NULL,
  date_utc TEXT NOT NULL,
  upload_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_key, date_utc)
);
