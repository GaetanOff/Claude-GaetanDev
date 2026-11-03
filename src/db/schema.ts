export const SCHEMA_SQL = /* sql */ `
  PRAGMA journal_mode = WAL;

  -- One row per local calendar day, as claude-rpc buckets it.
  CREATE TABLE IF NOT EXISTS days (
    day                 TEXT PRIMARY KEY,           -- YYYY-MM-DD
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
    updated_at          INTEGER NOT NULL
  );

  -- Small key/value store: the latest all-time snapshot and push metadata.
  CREATE TABLE IF NOT EXISTS meta (
    key         TEXT PRIMARY KEY,
    value       TEXT NOT NULL,
    updated_at  INTEGER NOT NULL
  );
`
