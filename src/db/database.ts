import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { config } from '../config/env'
import { SCHEMA_SQL } from './schema'

let _db: Database | null = null

export function getDb(): Database {
  if (!_db) throw new Error('Database not initialized. Call initDatabase() first.')
  return _db
}

export async function initDatabase(): Promise<void> {
  mkdirSync(dirname(config.dbPath), { recursive: true })

  _db = new Database(config.dbPath, { create: true })
  _db.exec(SCHEMA_SQL)
  migrateSingleMachine(_db)

  console.log(`[db] SQLite database ready at ${config.dbPath}`)
}

function hasTable(db: Database, name: string): boolean {
  return !!db.query<{ name: string }, [string]>(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name)
}

/**
 * v1 stored one row per day with no notion of machine. Its rows move to
 * machine '' — claimed by the first machine that pushes (see ingest.service) —
 * and the old table is kept, renamed, as a backup.
 */
function migrateSingleMachine(db: Database): void {
  if (!hasTable(db, 'days')) return

  db.transaction(() => {
    db.exec(`
      INSERT OR IGNORE INTO machine_days (machine, day, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost,
        active_ms, user_messages, tool_calls, sessions, lines_added, lines_removed, ships, first_ts, last_ts, models, updated_at)
      SELECT '', day, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost,
        active_ms, user_messages, tool_calls, sessions, lines_added, lines_removed, ships, first_ts, last_ts, models, updated_at
      FROM days
    `)
    if (hasTable(db, 'meta')) {
      const snapshot = db.query<{ value: string; updated_at: number }, []>(`SELECT value, updated_at FROM meta WHERE key = 'snapshot'`).get()
      if (snapshot) {
        db.run(
          `INSERT OR IGNORE INTO machines (machine, snapshot, last_push_at, first_push_at) VALUES ('', ?, ?, ?)`,
          [snapshot.value, snapshot.updated_at, snapshot.updated_at],
        )
      }
      db.exec(`ALTER TABLE meta RENAME TO meta_v1_backup`)
    }
    db.exec(`ALTER TABLE days RENAME TO days_v1_backup`)
  })()

  console.log('[db] Migration: moved single-machine days to machine_days (old tables kept as *_v1_backup)')
}
