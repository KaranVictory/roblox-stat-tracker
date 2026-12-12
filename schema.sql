
CREATE TABLE IF NOT EXISTS snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    collected_at TEXT NOT NULL,
    playing INTEGER,
    visits INTEGER,
    up_votes INTEGER,
    down_votes INTEGER
);

CREATE INDEX IF NOT EXISTS idx_snapshots_time
ON snapshots(collected_at);

CREATE TABLE IF NOT EXISTS daily_stats (
    date TEXT PRIMARY KEY,
    baseline_visits INTEGER NOT NULL,
    latest_visits INTEGER NOT NULL,
    daily_visits INTEGER NOT NULL,
    is_partial INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS collection_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    collected_at TEXT NOT NULL,
    success INTEGER NOT NULL,
    error TEXT
);
