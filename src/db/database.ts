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

  console.log(`[db] SQLite database ready at ${config.dbPath}`)
}
