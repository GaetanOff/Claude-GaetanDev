import { getDb } from '../db/database'
import {
  todayKey, isDayKey, addDays, startOfWeek, startOfMonth, addMonths, dayRange, monthName, weekdayName,
  formatDay, formatShortDay,
} from '../lib/dates'
import type { ModelUsage, Snapshot } from './ingest.service'

export const RANGES = ['today', 'week', 'month', 'year', 'all'] as const
export type RangeKey = typeof RANGES[number]

export function parseRange(value: unknown): RangeKey {
  return RANGES.includes(value as RangeKey) ? value as RangeKey : 'today'
}

interface DayRow {
  day: string
  input_tokens: number
  output_tokens: number
  cache_read_tokens: number
  cache_write_tokens: number
  cost: number
  active_ms: number
  user_messages: number
  tool_calls: number
  sessions: number
  lines_added: number
  lines_removed: number
  ships: number
  first_ts: number | null
  last_ts: number | null
  models: string
}

export interface Totals {
  tokens: number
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
  activeDays: number
}

export interface ModelShare extends ModelUsage {
  model: string
  share: number
}

export interface ChartBar {
  key: string
  label: string
  /** Full label for tooltips and the table view. */
  title: string
  tokens: number
  cost: number
  activeMs: number
  current: boolean
}

export interface HeatCell {
  day: string
  tokens: number
  level: 0 | 1 | 2 | 3 | 4
  future: boolean
}

export interface Period {
  from: string
  to: string
  label: string
}

export interface DashboardStats {
  range: RangeKey
  period: Period
  totals: Totals
  previous: Totals | null
  previousLabel: string | null
  models: ModelShare[]
  chart: { title: string; bars: ChartBar[] }
  heatmap: HeatCell[][]
  hours: Array<{ hour: number; activeMs: number; userMessages: number }>
  allTime: Totals & { firstDay: string | null; streak: number; longestStreak: number }
  lastActivityAt: number | null
  lastPushAt: number | null
  snapshot: Snapshot | null
}

/* ─── Loading ────────────────────────────────────────────────────────────── */

function loadDays(): Map<string, DayRow> {
  const rows = getDb().query<DayRow, []>('SELECT * FROM days ORDER BY day').all()
  return new Map(rows.map(r => [r.day, r]))
}

function loadMeta<T>(key: string): { value: T; updatedAt: number } | null {
  const row = getDb().query<{ value: string; updated_at: number }, [string]>('SELECT value, updated_at FROM meta WHERE key = ?').get(key)
  if (!row) return null
  try {
    return { value: JSON.parse(row.value) as T, updatedAt: row.updated_at }
  } catch {
    return null
  }
}

/* ─── Aggregation ────────────────────────────────────────────────────────── */

function emptyTotals(): Totals {
  return {
    tokens: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, cost: 0, activeMs: 0,
    userMessages: 0, toolCalls: 0, sessions: 0, linesAdded: 0, linesRemoved: 0, ships: 0, activeDays: 0,
  }
}

function rowTokens(r: DayRow): number {
  return r.input_tokens + r.output_tokens + r.cache_read_tokens + r.cache_write_tokens
}

function sumRows(rows: DayRow[]): Totals {
  const t = emptyTotals()
  for (const r of rows) {
    t.inputTokens += r.input_tokens
    t.outputTokens += r.output_tokens
    t.cacheReadTokens += r.cache_read_tokens
    t.cacheWriteTokens += r.cache_write_tokens
    t.cost += r.cost
    t.activeMs += r.active_ms
    t.userMessages += r.user_messages
    t.toolCalls += r.tool_calls
    t.sessions += r.sessions
    t.linesAdded += r.lines_added
    t.linesRemoved += r.lines_removed
    t.ships += r.ships
    if (rowTokens(r) > 0 || r.active_ms > 0) t.activeDays++
  }
  t.tokens = t.inputTokens + t.outputTokens + t.cacheReadTokens + t.cacheWriteTokens
  return t
}

function rowsBetween(days: Map<string, DayRow>, from: string, to: string): DayRow[] {
  return [...days.values()].filter(r => r.day >= from && r.day <= to)
}

/** Placeholder rows claude-rpc emits for models it could not price. */
const IGNORED_MODELS = new Set(['<synthetic>', 'synthetic'])

function mergeModels(rows: DayRow[]): ModelShare[] {
  const merged = new Map<string, ModelUsage>()
  for (const r of rows) {
    let models: Record<string, ModelUsage>
    try { models = JSON.parse(r.models) } catch { continue }
    for (const [model, usage] of Object.entries(models)) {
      if (IGNORED_MODELS.has(model) || usage.tokens <= 0) continue
      const m = merged.get(model) ?? { turns: 0, tokens: 0, cost: 0 }
      m.turns += usage.turns
      m.tokens += usage.tokens
      m.cost += usage.cost
      merged.set(model, m)
    }
  }
  const total = [...merged.values()].reduce((s, m) => s + m.tokens, 0)
  return [...merged.entries()]
    .map(([model, m]) => ({ model, ...m, share: total ? m.tokens / total : 0 }))
    .sort((a, b) => b.tokens - a.tokens)
}

/* ─── Periods ────────────────────────────────────────────────────────────── */

function periodFor(range: RangeKey, today: string, firstDay: string | null): { current: Period; previous: Period | null; previousLabel: string | null } {
  switch (range) {
    case 'today':
      return {
        current: { from: today, to: today, label: formatDay(today) },
        previous: { from: addDays(today, -1), to: addDays(today, -1), label: 'yesterday' },
        previousLabel: 'yesterday',
      }
    case 'week': {
      const from = startOfWeek(today)
      // Compare against the same number of days last week, not the whole week.
      const elapsed = dayRange(from, today).length
      return {
        current: { from, to: addDays(from, 6), label: `${formatShortDay(from)} – ${formatShortDay(addDays(from, 6))}` },
        previous: { from: addDays(from, -7), to: addDays(from, elapsed - 8), label: 'last week' },
        previousLabel: 'same point last week',
      }
    }
    case 'month': {
      const from = startOfMonth(today)
      const prevFrom = addMonths(from, -1)
      const elapsed = dayRange(from, today).length
      const prevEnd = addDays(from, -1)
      const prevTo = addDays(prevFrom, elapsed - 1) < prevEnd ? addDays(prevFrom, elapsed - 1) : prevEnd
      return {
        current: { from, to: addDays(addMonths(from, 1), -1), label: `${monthName(from)} ${from.slice(0, 4)}` },
        previous: { from: prevFrom, to: prevTo, label: 'last month' },
        previousLabel: 'same point last month',
      }
    }
    case 'year': {
      const year = Number(today.slice(0, 4))
      const sameDay = `${year - 1}${today.slice(4)}`
      return {
        current: { from: `${year}-01-01`, to: `${year}-12-31`, label: String(year) },
        previous: { from: `${year - 1}-01-01`, to: isDayKey(sameDay) ? sameDay : `${year - 1}-02-28`, label: String(year - 1) },
        previousLabel: 'same point last year',
      }
    }
    case 'all':
      return {
        current: { from: firstDay ?? today, to: today, label: firstDay ? `Since ${formatDay(firstDay)}` : 'All time' },
        previous: null,
        previousLabel: null,
      }
  }
}

function dayBar(days: Map<string, DayRow>, key: string, label: string, today: string): ChartBar {
  const r = days.get(key)
  return {
    key, label, title: formatDay(key),
    tokens: r ? rowTokens(r) : 0, cost: r?.cost ?? 0, activeMs: r?.active_ms ?? 0,
    current: key === today,
  }
}

function monthBars(days: Map<string, DayRow>, from: string, to: string, today: string, withYear: boolean): ChartBar[] {
  const bars: ChartBar[] = []
  for (let m = startOfMonth(from); m <= to; m = addMonths(m, 1)) {
    const end = addDays(addMonths(m, 1), -1)
    const t = sumRows(rowsBetween(days, m, end))
    bars.push({
      key: m.slice(0, 7),
      label: withYear ? `${monthName(m)} ${m.slice(2, 4)}` : monthName(m),
      title: `${monthName(m)} ${m.slice(0, 4)}`,
      tokens: t.tokens, cost: t.cost, activeMs: t.activeMs,
      current: today >= m && today <= end,
    })
  }
  return bars
}

function chartFor(range: RangeKey, period: Period, days: Map<string, DayRow>, today: string): DashboardStats['chart'] {
  switch (range) {
    case 'today': {
      const from = addDays(today, -13)
      return { title: 'Last 14 days', bars: dayRange(from, today).map(k => dayBar(days, k, formatShortDay(k), today)) }
    }
    case 'week':
      return { title: 'This week, day by day', bars: dayRange(period.from, period.to).map(k => dayBar(days, k, weekdayName(k), today)) }
    case 'month':
      return { title: 'This month, day by day', bars: dayRange(period.from, period.to).map(k => dayBar(days, k, String(Number(k.slice(8))), today)) }
    case 'year':
      return { title: 'This year, month by month', bars: monthBars(days, period.from, period.to, today, false) }
    case 'all':
      return { title: 'Month by month', bars: monthBars(days, period.from, today, today, true) }
  }
}

/** 53 columns of 7 days (Mon → Sun), ending with the current week. */
function heatmap(days: Map<string, DayRow>, today: string): HeatCell[][] {
  const start = addDays(startOfWeek(today), -52 * 7)
  const active = [...days.values()].map(rowTokens).filter(t => t > 0).sort((a, b) => a - b)
  // Quartiles of the active days, so one huge day doesn't flatten the rest.
  const q = (p: number) => active.length ? active[Math.min(active.length - 1, Math.floor(p * active.length))] : 0
  const cuts = [q(0.25), q(0.5), q(0.75)]
  const level = (tokens: number): HeatCell['level'] => {
    if (tokens <= 0) return 0
    if (tokens <= cuts[0]) return 1
    if (tokens <= cuts[1]) return 2
    if (tokens <= cuts[2]) return 3
    return 4
  }

  const weeks: HeatCell[][] = []
  for (let w = 0; w < 53; w++) {
    const week: HeatCell[] = []
    for (let d = 0; d < 7; d++) {
      const key = addDays(start, w * 7 + d)
      const r = days.get(key)
      const tokens = r ? rowTokens(r) : 0
      week.push({ day: key, tokens, level: level(tokens), future: key > today })
    }
    weeks.push(week)
  }
  return weeks
}

function streaks(days: Map<string, DayRow>, today: string): { streak: number; longestStreak: number } {
  const active = new Set([...days.values()].filter(r => rowTokens(r) > 0).map(r => r.day))
  // A streak survives until the end of today even before today's first prompt.
  let cursor = active.has(today) ? today : addDays(today, -1)
  let streak = 0
  while (active.has(cursor)) { streak++; cursor = addDays(cursor, -1) }

  let longest = 0
  let run = 0
  let prev: string | null = null
  for (const day of [...active].sort()) {
    run = prev && addDays(prev, 1) === day ? run + 1 : 1
    longest = Math.max(longest, run)
    prev = day
  }
  return { streak, longestStreak: longest }
}

/* ─── Public entry point ─────────────────────────────────────────────────── */

export function getDashboardStats(range: RangeKey, now = Date.now()): DashboardStats {
  const days = loadDays()
  const today = todayKey(now)
  const allRows = [...days.values()]
  const firstDay = allRows.find(r => rowTokens(r) > 0)?.day ?? null

  const { current, previous, previousLabel } = periodFor(range, today, firstDay)
  const rows = rowsBetween(days, current.from, current.to)
  const snapshot = loadMeta<Snapshot>('snapshot')
  const lastPush = loadMeta<{ at: number }>('last_push')

  const hours = Array.from({ length: 24 }, (_, hour) => {
    const h = snapshot?.value.byHour?.[String(hour)]
    return { hour, activeMs: h?.activeMs ?? 0, userMessages: h?.userMessages ?? 0 }
  })

  return {
    range,
    period: current,
    totals: sumRows(rows),
    previous: previous ? sumRows(rowsBetween(days, previous.from, previous.to)) : null,
    previousLabel,
    models: mergeModels(rows),
    chart: chartFor(range, current, days, today),
    heatmap: heatmap(days, today),
    hours,
    allTime: { ...sumRows(allRows), firstDay, ...streaks(days, today) },
    lastActivityAt: allRows.reduce<number | null>((max, r) => (r.last_ts && (!max || r.last_ts > max) ? r.last_ts : max), null),
    lastPushAt: lastPush?.value.at ?? null,
    snapshot: snapshot?.value ?? null,
  }
}
