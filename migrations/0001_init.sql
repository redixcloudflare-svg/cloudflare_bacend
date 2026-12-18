CREATE TABLE IF NOT EXISTS ai_daily_credits (
    user_key TEXT NOT NULL,
    date_utc TEXT NOT NULL,
    used_count INTEGER NOT NULL DEFAULT 0,
    daily_limit INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_key, date_utc)
);

CREATE INDEX IF NOT EXISTS idx_ai_daily_credits_date
    ON ai_daily_credits (date_utc);
