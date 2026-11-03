export const SCHEMA_SQL = /* sql */ `
  PRAGMA journal_mode = WAL;

  -- One row per machine and local calendar day, as claude-rpc buckets it.
  -- Each PC pushes its own rows; the dashboard adds machines up.
  CREATE TABLE IF NOT EXISTS machine_days (
    machine             TEXT    NOT NULL,           -- hostname, '' for rows pushed before machines existed
    day                 TEXT    NOT NULL,           -- YYYY-MM-DD
    input_tokens        INTEGER NOT NULL DEFAULT 0,
    output_tokens       INTEGER NOT NULL DEFAULT 0,
    cache_read_tokens   INTEGER NOT NULL DEFAULT 0,
    cache_write_tokens  INTEGER NOT NULL DEFAULT 0,
    cost                REAL    NOT NULL DEFAULT 0,
    active_ms           INTEGER NOT NULL DEFAULT 0,
    user_messages       INTEGER NOT NULL DEFAULT 0,
    tool_calls          INTEGER NOT NULL DEFAULT 0,
    sessions            INTEGER NOT NULL DEFAULT 0,
    lines_added         INTEGER NOT NULL DEFAULT 0,
    lines_removed       INTEGER NOT NULL DEFAULT 0,
    ships               INTEGER NOT NULL DEFAULT 0,
    first_ts            INTEGER,
    last_ts             INTEGER,
    models              TEXT    NOT NULL DEFAULT '{}', -- JSON: { model: { turns, tokens, cost } }
    updated_at          INTEGER NOT NULL,
    PRIMARY KEY (machine, day)
  );
  CREATE INDEX IF NOT EXISTS idx_machine_days_day ON machine_days(day);

  -- One row per machine: its latest all-time snapshot and when it last pushed.
  CREATE TABLE IF NOT EXISTS machines (
    machine       TEXT PRIMARY KEY,
    snapshot      TEXT    NOT NULL DEFAULT '{}',
    last_push_at  INTEGER NOT NULL,
    first_push_at INTEGER NOT NULL
  );
`
