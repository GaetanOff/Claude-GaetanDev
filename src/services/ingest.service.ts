import { getDb } from '../db/database'
import { isDayKey, todayKey, addDays } from '../lib/dates'

/*
 * The push format claude-rpc sends (see client/stats-sync.js):
 *
 *   { v: 1, source, version, generatedAt,
 *     days:   { "YYYY-MM-DD": DayBucket },
 *     totals: { streak, longestStreak, byHour, byWeekday } }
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
  days: Record<string, DayBucket>
  snapshot: Snapshot
}

export class PayloadError extends Error {}

const MAX_DAYS = 5000
const MAX_MODELS_PER_DAY = 32
const MODEL_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/i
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

  return { days, snapshot }
}

function dayTotal(d: { input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number }): number {
  return d.input_tokens + d.output_tokens + d.cache_read_tokens + d.cache_write_tokens
}

export interface IngestResult {
  received: number
  written: number
  kept: number
}

/**
 * Stores every pushed day. Recent days are replaced outright, since claude-rpc
 * recomputes them from the transcripts. Older days are only replaced when they
 * grew: Claude Code prunes old transcripts, and a rescan after that would
 * otherwise wipe history this server is meant to keep.
 */
export function upsertDays(payload: IngestPayload): IngestResult {
  const db = getDb()
  const now = Date.now()
  const freshFrom = addDays(todayKey(now), -FRESH_DAYS)

  const existing = db.query<{ input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number }, [string]>(
    'SELECT input_tokens, output_tokens, cache_read_tokens, cache_write_tokens FROM days WHERE day = ?',
  )
  const upsert = db.prepare(`
    INSERT INTO days (day, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost, active_ms,
                      user_messages, tool_calls, sessions, lines_added, lines_removed, ships, first_ts, last_ts, models, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(day) DO UPDATE SET
      input_tokens = excluded.input_tokens, output_tokens = excluded.output_tokens,
      cache_read_tokens = excluded.cache_read_tokens, cache_write_tokens = excluded.cache_write_tokens,
      cost = excluded.cost, active_ms = excluded.active_ms, user_messages = excluded.user_messages,
      tool_calls = excluded.tool_calls, sessions = excluded.sessions, lines_added = excluded.lines_added,
      lines_removed = excluded.lines_removed, ships = excluded.ships, first_ts = excluded.first_ts,
      last_ts = excluded.last_ts, models = excluded.models, updated_at = excluded.updated_at
  `)
  const setMeta = db.prepare(`
    INSERT INTO meta (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `)

  const result: IngestResult = { received: 0, written: 0, kept: 0 }
  db.transaction(() => {
    for (const [day, d] of Object.entries(payload.days)) {
      result.received++
      const incomingTotal = d.inputTokens + d.outputTokens + d.cacheReadTokens + d.cacheWriteTokens
      const stored = existing.get(day)
      if (stored && day < freshFrom && incomingTotal < dayTotal(stored)) {
        result.kept++
        continue
      }
      upsert.run(
        day, d.inputTokens, d.outputTokens, d.cacheReadTokens, d.cacheWriteTokens, d.cost, d.activeMs,
        d.userMessages, d.toolCalls, d.sessions, d.linesAdded, d.linesRemoved, d.ships, d.firstTs, d.lastTs,
        JSON.stringify(d.byModel), now,
      )
      result.written++
    }
    setMeta.run('snapshot', JSON.stringify(payload.snapshot), now)
    setMeta.run('last_push', JSON.stringify({ at: now, ...result }), now)
  })()

  return result
}
