import { getDb } from '../db/database'
import { isDayKey, todayKey, addDays } from '../lib/dates'

/*
 * The push format claude-rpc sends (see client/stats-sync.js):
 *
 *   { v: 1, source, machine, version, generatedAt,
 *     days:   { "YYYY-MM-DD": DayBucket },
 *     totals: { streak, longestStreak, byHour, byWeekday } }
 *
 * `machine` names the PC; each one owns its rows. Clients that predate it
 * push as "default".
 *
 * Everything is validated field by field and anything unknown is dropped, so
 * the database only ever holds the numbers the dashboard reads.
 */

export interface ModelUsage {
  turns: number
  tokens: number
  cost: number
}

export interface DayBucket {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  cost: number
  activeMs: number
  userMessages: number
  toolCalls: number
  sessions: number
  linesAdded: number
  linesRemoved: number
  ships: number
  firstTs: number | null
  lastTs: number | null
  byModel: Record<string, ModelUsage>
}

export interface HourBucket {
  activeMs: number
  userMessages: number
  tokens: number
}

export interface Snapshot {
  source: string
  version: string
  generatedAt: number
  streak: number
  longestStreak: number
  byHour: Record<string, HourBucket>
  byWeekday: Record<string, HourBucket>
}

export interface IngestPayload {
  machine: string
  days: Record<string, DayBucket>
  snapshot: Snapshot
}

export class PayloadError extends Error {}

const MAX_DAYS = 5000
const MAX_MODELS_PER_DAY = 32
const MODEL_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/i
/** Letters and digits in any script, so a hostname like "PC-Gaëtan" stays readable. */
const MACHINE_NAME = /^[\p{L}\p{N}][\p{L}\p{N}._ -]{0,63}$/u
const DEFAULT_MACHINE = 'default'
/** Days this recent are always overwritten; older ones only grow (see upsertDays). */
const FRESH_DAYS = 3

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function num(value: unknown, field: string): number {
  if (value === undefined || value === null) return 0
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new PayloadError(`${field} must be a non-negative number`)
  }
  return value
}

function int(value: unknown, field: string): number {
  return Math.round(num(value, field))
}

function timestamp(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null
  const ts = int(value, field)
  return ts > 0 ? ts : null
}

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function parseModels(value: unknown, field: string): Record<string, ModelUsage> {
  if (!isRecord(value)) return {}
  const out: Record<string, ModelUsage> = {}
  for (const [name, usage] of Object.entries(value).slice(0, MAX_MODELS_PER_DAY)) {
    if (!MODEL_NAME.test(name) || !isRecord(usage)) continue
    out[name] = {
      turns: int(usage.turns, `${field}.${name}.turns`),
      tokens: int(usage.tokens, `${field}.${name}.tokens`),
      cost: num(usage.cost, `${field}.${name}.cost`),
    }
  }
  return out
}

function parseDay(value: unknown, key: string): DayBucket {
  if (!isRecord(value)) throw new PayloadError(`days.${key} must be an object`)
  const f = (name: string) => `days.${key}.${name}`
  return {
    inputTokens: int(value.inputTokens, f('inputTokens')),
    outputTokens: int(value.outputTokens, f('outputTokens')),
    cacheReadTokens: int(value.cacheReadTokens, f('cacheReadTokens')),
    cacheWriteTokens: int(value.cacheWriteTokens, f('cacheWriteTokens')),
    cost: num(value.cost, f('cost')),
    activeMs: int(value.activeMs, f('activeMs')),
    userMessages: int(value.userMessages, f('userMessages')),
    toolCalls: int(value.toolCalls, f('toolCalls')),
    sessions: int(value.sessions, f('sessions')),
    linesAdded: int(value.linesAdded, f('linesAdded')),
    linesRemoved: int(value.linesRemoved, f('linesRemoved')),
    ships: int(value.ships, f('ships')),
    firstTs: timestamp(value.firstTs, f('firstTs')),
    lastTs: timestamp(value.lastTs, f('lastTs')),
    byModel: parseModels(value.byModel, f('byModel')),
  }
}

function parseBuckets(value: unknown, field: string, keys: string[]): Record<string, HourBucket> {
  const out: Record<string, HourBucket> = {}
  if (!isRecord(value)) return out
  for (const key of keys) {
    const bucket = value[key]
    if (!isRecord(bucket)) continue
    out[key] = {
      activeMs: int(bucket.activeMs, `${field}.${key}.activeMs`),
      userMessages: int(bucket.userMessages, `${field}.${key}.userMessages`),
      tokens: int(bucket.tokens, `${field}.${key}.tokens`),
    }
  }
  return out
}

const HOUR_KEYS = Array.from({ length: 24 }, (_, i) => String(i))
const WEEKDAY_KEYS = Array.from({ length: 7 }, (_, i) => String(i))

export function parsePayload(body: unknown): IngestPayload {
  if (!isRecord(body)) throw new PayloadError('Body must be a JSON object')
  if (body.v !== 1) throw new PayloadError('Unsupported payload version (expected v: 1)')
  if (!isRecord(body.days)) throw new PayloadError('days must be an object')

  const machine = body.machine === undefined ? DEFAULT_MACHINE : String(body.machine).trim()
  if (!MACHINE_NAME.test(machine)) throw new PayloadError('machine must be 1–64 letters, digits, spaces, dots, dashes or underscores')

  const entries = Object.entries(body.days)
  if (entries.length > MAX_DAYS) throw new PayloadError(`At most ${MAX_DAYS} days per push`)

  const latestAllowed = addDays(todayKey(), 1) // the client may be a time zone ahead
  const days: Record<string, DayBucket> = {}
  for (const [key, value] of entries) {
    if (!isDayKey(key)) throw new PayloadError(`Invalid day key "${key.slice(0, 20)}"`)
    if (key > latestAllowed) throw new PayloadError(`Day ${key} is in the future`)
    days[key] = parseDay(value, key)
  }

  const totals = isRecord(body.totals) ? body.totals : {}
  const snapshot: Snapshot = {
    source: str(body.source, 40) || 'unknown',
    version: str(body.version, 40),
    generatedAt: timestamp(body.generatedAt, 'generatedAt') ?? Date.now(),
    streak: int(totals.streak, 'totals.streak'),
    longestStreak: int(totals.longestStreak, 'totals.longestStreak'),
    byHour: parseBuckets(totals.byHour, 'totals.byHour', HOUR_KEYS),
    byWeekday: parseBuckets(totals.byWeekday, 'totals.byWeekday', WEEKDAY_KEYS),
  }

  return { machine, days, snapshot }
}

function dayTotal(d: { input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number }): number {
  return d.input_tokens + d.output_tokens + d.cache_read_tokens + d.cache_write_tokens
}

export interface IngestResult {
  machine: string
  received: number
  written: number
  kept: number
  /** Rows pushed before machines existed that this machine took over. */
  claimed: number
}

/**
 * Stores every pushed day under the pushing machine. Recent days are replaced
 * outright, since claude-rpc recomputes them from the transcripts. Older days
 * are only replaced when they grew: Claude Code prunes old transcripts, and a
 * rescan after that would otherwise wipe history this server is meant to keep.
 */
export function upsertDays(payload: IngestPayload): IngestResult {
  const db = getDb()
  const now = Date.now()
  const freshFrom = addDays(todayKey(now), -FRESH_DAYS)
  const { machine } = payload

  const existing = db.query<{ input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number }, [string, string]>(
    `SELECT input_tokens, output_tokens, cache_read_tokens, cache_write_tokens FROM machine_days WHERE machine = ? AND day = ?`,
  )
  const upsert = db.prepare(`
    INSERT INTO machine_days (machine, day, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost, active_ms,
                      user_messages, tool_calls, sessions, lines_added, lines_removed, ships, first_ts, last_ts, models, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(machine, day) DO UPDATE SET
      input_tokens = excluded.input_tokens, output_tokens = excluded.output_tokens,
      cache_read_tokens = excluded.cache_read_tokens, cache_write_tokens = excluded.cache_write_tokens,
      cost = excluded.cost, active_ms = excluded.active_ms, user_messages = excluded.user_messages,
      tool_calls = excluded.tool_calls, sessions = excluded.sessions, lines_added = excluded.lines_added,
      lines_removed = excluded.lines_removed, ships = excluded.ships, first_ts = excluded.first_ts,
      last_ts = excluded.last_ts, models = excluded.models, updated_at = excluded.updated_at
  `)

  const result: IngestResult = { machine, received: 0, written: 0, kept: 0, claimed: 0 }
  db.transaction(() => {
    result.claimed = claimLegacyRows(machine)

    for (const [day, d] of Object.entries(payload.days)) {
      result.received++
      const incomingTotal = d.inputTokens + d.outputTokens + d.cacheReadTokens + d.cacheWriteTokens
      const stored = existing.get(machine, day)
      if (stored && day < freshFrom && incomingTotal < dayTotal(stored)) {
        result.kept++
        continue
      }
      upsert.run(
        machine, day, d.inputTokens, d.outputTokens, d.cacheReadTokens, d.cacheWriteTokens, d.cost, d.activeMs,
        d.userMessages, d.toolCalls, d.sessions, d.linesAdded, d.linesRemoved, d.ships, d.firstTs, d.lastTs,
        JSON.stringify(d.byModel), now,
      )
      result.written++
    }

    db.run(
      `INSERT INTO machines (machine, snapshot, last_push_at, first_push_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(machine) DO UPDATE SET snapshot = excluded.snapshot, last_push_at = excluded.last_push_at`,
      [machine, JSON.stringify(payload.snapshot), now, now],
    )
  })()

  return result
}

/**
 * Rows from before machines existed all came from the one PC that was pushing
 * then. The first machine to push afterwards — that same PC, still pushing
 * every few minutes — takes them over. A machine already known never does.
 */
function claimLegacyRows(machine: string): number {
  const db = getDb()
  const known = db.query<{ n: number }, [string]>(`SELECT COUNT(*) AS n FROM machines WHERE machine = ?`).get(machine)?.n ?? 0
  if (known > 0) return 0
  const claimed = db.run(`UPDATE machine_days SET machine = ? WHERE machine = ''`, [machine]).changes
  if (claimed > 0) {
    db.run(`DELETE FROM machines WHERE machine = ''`)
    console.log(`[ingest] "${machine}" claimed ${claimed} day(s) pushed before machines were tracked`)
  }
  return claimed
}
