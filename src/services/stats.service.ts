import { getDb } from '../db/database'
import {
  todayKey, isDayKey, addDays, startOfWeek, startOfMonth, addMonths, dayRange, monthName, weekdayName,
  formatDay, formatShortDay,
} from '../lib/dates'
import type { HourBucket, ModelUsage, Snapshot } from './ingest.service'

export const RANGES = ['day', 'week', 'month', 'year', 'all'] as const
export type RangeKey = typeof RANGES[number]

export function parseRange(value: unknown): RangeKey {
  if (value === 'today') return 'day' // links from before days could be picked
  return RANGES.includes(value as RangeKey) ? value as RangeKey : 'day'
}

/** The day a period is anchored on: any past day, defaulting to today. */
export function parseAnchor(value: unknown, now = Date.now()): string {
  const today = todayKey(now)
  return typeof value === 'string' && isDayKey(value) && value <= today ? value : today
}

/** Canonical dashboard URL; today's anchor is left out so the default stays clean. */
export function periodUrl(range: RangeKey, anchor: string, today: string): string {
  return `/?range=${range}${anchor !== today ? `&date=${anchor}` : ''}`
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
  models: Record<string, ModelUsage>
}

interface MachineDayRow extends Omit<DayRow, 'models'> {
  machine: string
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
  /** The highlighted bar: the selected day, or today. */
  current: boolean
  /** Where clicking the bar leads; null for periods still in the future. */
  href: string | null
}

export interface HeatCell {
  day: string
  tokens: number
  level: 0 | 1 | 2 | 3 | 4
  future: boolean
  selected: boolean
  href: string
}

export interface Period {
  from: string
  to: string
  label: string
}

export interface MachineSummary {
  machine: string
  tokens: number
  cost: number
  lastPushAt: number
}

export interface DashboardStats {
  range: RangeKey
  anchor: string
  today: string
  /** True when the period contains today. */
  isCurrent: boolean
  period: Period
  prevHref: string | null
  nextHref: string | null
  totals: Totals
  previous: Totals | null
  previousLabel: string | null
  models: ModelShare[]
  machines: MachineSummary[]
  chart: { title: string; bars: ChartBar[] }
  heatmap: HeatCell[][]
  hours: Array<{ hour: number; activeMs: number; userMessages: number }>
  allTime: Totals & { firstDay: string | null; streak: number; longestStreak: number }
  lastActivityAt: number | null
  lastPushAt: number | null
  sources: Array<{ machine: string; name: string; version: string; generatedAt: number }>
}

/* ─── Loading ────────────────────────────────────────────────────────────── */

/** Placeholder rows claude-rpc emits for models it could not price. */
const IGNORED_MODELS = new Set(['<synthetic>', 'synthetic'])

function parseModels(json: string): Record<string, ModelUsage> {
  try { return JSON.parse(json) } catch { return {} }
}

function loadMachineDays(): MachineDayRow[] {
  return getDb().query<MachineDayRow, []>('SELECT * FROM machine_days ORDER BY day').all()
}

/** Every machine's rows for a day, added up into one. */
function mergeByDay(rows: MachineDayRow[]): Map<string, DayRow> {
  const days = new Map<string, DayRow>()
  for (const r of rows) {
    const d = days.get(r.day) ?? {
      day: r.day, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, cost: 0, active_ms: 0,
      user_messages: 0, tool_calls: 0, sessions: 0, lines_added: 0, lines_removed: 0, ships: 0, first_ts: null, last_ts: null, models: {},
    }
    d.input_tokens += r.input_tokens
    d.output_tokens += r.output_tokens
    d.cache_read_tokens += r.cache_read_tokens
    d.cache_write_tokens += r.cache_write_tokens
    d.cost += r.cost
    d.active_ms += r.active_ms
    d.user_messages += r.user_messages
    d.tool_calls += r.tool_calls
    d.sessions += r.sessions
    d.lines_added += r.lines_added
    d.lines_removed += r.lines_removed
    d.ships += r.ships
    if (r.first_ts && (!d.first_ts || r.first_ts < d.first_ts)) d.first_ts = r.first_ts
    if (r.last_ts && (!d.last_ts || r.last_ts > d.last_ts)) d.last_ts = r.last_ts
    for (const [model, usage] of Object.entries(parseModels(r.models))) {
      const m = d.models[model] ?? { turns: 0, tokens: 0, cost: 0 }
      m.turns += usage.turns
      m.tokens += usage.tokens
      m.cost += usage.cost
      d.models[model] = m
    }
    days.set(r.day, d)
  }
  return days
}

interface MachineRow {
  machine: string
  snapshot: string
  last_push_at: number
}

function loadMachines(): Array<{ machine: string; snapshot: Snapshot | null; lastPushAt: number }> {
  return getDb().query<MachineRow, []>('SELECT machine, snapshot, last_push_at FROM machines').all().map(m => {
    let snapshot: Snapshot | null = null
    try { snapshot = JSON.parse(m.snapshot) } catch { /* keep null */ }
    return { machine: m.machine, snapshot, lastPushAt: m.last_push_at }
  })
}

/* ─── Aggregation ────────────────────────────────────────────────────────── */

function emptyTotals(): Totals {
  return {
    tokens: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, cost: 0, activeMs: 0,
    userMessages: 0, toolCalls: 0, sessions: 0, linesAdded: 0, linesRemoved: 0, ships: 0, activeDays: 0,
  }
}

function rowTokens(r: Pick<DayRow, 'input_tokens' | 'output_tokens' | 'cache_read_tokens' | 'cache_write_tokens'>): number {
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

function mergeModels(rows: DayRow[]): ModelShare[] {
  const merged = new Map<string, ModelUsage>()
  for (const r of rows) {
    for (const [model, usage] of Object.entries(r.models)) {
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

interface PeriodPlan {
  current: Period
  previous: Period | null
  previousLabel: string | null
  /** Anchors of the neighbouring periods, before clamping to the data. */
  prevAnchor: string | null
  nextAnchor: string | null
}

/**
 * The previous period to compare with. While a period is still running it is
 * compared with the same number of days of the one before, not all of it.
 */
function comparison(from: string, to: string, prevFrom: string, prevEnd: string, today: string, unit: string): Pick<PeriodPlan, 'previous' | 'previousLabel'> {
  const running = today >= from && today <= to
  if (!running) return { previous: { from: prevFrom, to: prevEnd, label: `previous ${unit}` }, previousLabel: `previous ${unit}` }
  const elapsed = dayRange(from, today).length
  const sameDay = addDays(prevFrom, elapsed - 1)
  return {
    previous: { from: prevFrom, to: sameDay < prevEnd ? sameDay : prevEnd, label: `last ${unit}` },
    previousLabel: `same point last ${unit}`,
  }
}

function periodFor(range: RangeKey, anchor: string, today: string, firstDay: string | null): PeriodPlan {
  switch (range) {
    case 'day': {
      const before = addDays(anchor, -1)
      return {
        current: { from: anchor, to: anchor, label: formatDay(anchor) },
        previous: { from: before, to: before, label: 'previous day' },
        previousLabel: anchor === today ? 'yesterday' : 'previous day',
        prevAnchor: before,
        nextAnchor: addDays(anchor, 1),
      }
    }
    case 'week': {
      const from = startOfWeek(anchor)
      const to = addDays(from, 6)
      return {
        current: { from, to, label: `${formatShortDay(from)} – ${formatShortDay(to)} ${to.slice(0, 4)}` },
        ...comparison(from, to, addDays(from, -7), addDays(from, -1), today, 'week'),
        prevAnchor: addDays(from, -7),
        nextAnchor: addDays(from, 7),
      }
    }
    case 'month': {
      const from = startOfMonth(anchor)
      const to = addDays(addMonths(from, 1), -1)
      const prevFrom = addMonths(from, -1)
      return {
        current: { from, to, label: `${monthName(from)} ${from.slice(0, 4)}` },
        ...comparison(from, to, prevFrom, addDays(from, -1), today, 'month'),
        prevAnchor: prevFrom,
        nextAnchor: addMonths(from, 1),
      }
    }
    case 'year': {
      const year = Number(anchor.slice(0, 4))
      const from = `${year}-01-01`
      const to = `${year}-12-31`
      return {
        current: { from, to, label: String(year) },
        ...comparison(from, to, `${year - 1}-01-01`, `${year - 1}-12-31`, today, 'year'),
        prevAnchor: `${year - 1}-01-01`,
        nextAnchor: `${year + 1}-01-01`,
      }
    }
    case 'all':
      return {
        current: { from: firstDay ?? today, to: today, label: firstDay ? `Since ${formatDay(firstDay)}` : 'All time' },
        previous: null,
        previousLabel: null,
        prevAnchor: null,
        nextAnchor: null,
      }
  }
}

function dayBar(days: Map<string, DayRow>, key: string, label: string, highlight: string, today: string): ChartBar {
  const r = days.get(key)
  return {
    key, label, title: formatDay(key),
    tokens: r ? rowTokens(r) : 0, cost: r?.cost ?? 0, activeMs: r?.active_ms ?? 0,
    current: key === highlight,
    href: key <= today ? periodUrl('day', key, today) : null,
  }
}

function monthBars(days: Map<string, DayRow>, from: string, to: string, highlight: string, today: string, withYear: boolean): ChartBar[] {
  const bars: ChartBar[] = []
  for (let m = startOfMonth(from); m <= to; m = addMonths(m, 1)) {
    const end = addDays(addMonths(m, 1), -1)
    const t = sumRows(rowsBetween(days, m, end))
    bars.push({
      key: m.slice(0, 7),
      label: withYear ? `${monthName(m)} ${m.slice(2, 4)}` : monthName(m),
      title: `${monthName(m)} ${m.slice(0, 4)}`,
      tokens: t.tokens, cost: t.cost, activeMs: t.activeMs,
      current: highlight >= m && highlight <= end,
      href: m <= today ? periodUrl('month', m, today) : null,
    })
  }
  return bars
}

function chartFor(range: RangeKey, period: Period, days: Map<string, DayRow>, anchor: string, today: string): DashboardStats['chart'] {
  switch (range) {
    case 'day': {
      // The two weeks leading to the selected day, so its neighbours are a click away.
      const from = addDays(anchor, -13)
      const title = anchor === today ? 'Last 14 days' : `14 days to ${formatShortDay(anchor)}`
      return { title, bars: dayRange(from, anchor).map(k => dayBar(days, k, formatShortDay(k), anchor, today)) }
    }
    case 'week':
      return { title: 'Day by day', bars: dayRange(period.from, period.to).map(k => dayBar(days, k, weekdayName(k), today, today)) }
    case 'month':
      return { title: 'Day by day', bars: dayRange(period.from, period.to).map(k => dayBar(days, k, String(Number(k.slice(8))), today, today)) }
    case 'year':
      return { title: 'Month by month', bars: monthBars(days, period.from, period.to, today, today, false) }
    case 'all':
      return { title: 'Month by month', bars: monthBars(days, period.from, today, today, today, true) }
  }
}

/** 53 columns of 7 days (Mon → Sun), ending with the current week. */
function heatmap(days: Map<string, DayRow>, today: string, selected: string | null): HeatCell[][] {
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
      week.push({ day: key, tokens, level: level(tokens), future: key > today, selected: key === selected, href: periodUrl('day', key, today) })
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

/** Every machine's hour-of-day histogram, added up. */
function mergeHours(snapshots: Array<Snapshot | null>): DashboardStats['hours'] {
  return Array.from({ length: 24 }, (_, hour) => {
    let activeMs = 0
    let userMessages = 0
    for (const s of snapshots) {
      const h: HourBucket | undefined = s?.byHour?.[String(hour)]
      activeMs += h?.activeMs ?? 0
      userMessages += h?.userMessages ?? 0
    }
    return { hour, activeMs, userMessages }
  })
}

/* ─── Public entry point ─────────────────────────────────────────────────── */

export function getDashboardStats(range: RangeKey, anchor: string, now = Date.now()): DashboardStats {
  const machineRows = loadMachineDays()
  const days = mergeByDay(machineRows)
  const machines = loadMachines()
  const today = todayKey(now)
  const allRows = [...days.values()]
  const firstDay = allRows.find(r => rowTokens(r) > 0)?.day ?? null

  const plan = periodFor(range, anchor, today, firstDay)
  const { current } = plan
  const rows = rowsBetween(days, current.from, current.to)

  // Arrows stop at the first tracked day and at today.
  const prevHref = plan.prevAnchor && firstDay && current.from > firstDay ? periodUrl(range, plan.prevAnchor, today) : null
  const nextHref = plan.nextAnchor && plan.nextAnchor <= today ? periodUrl(range, plan.nextAnchor, today) : null

  const periodByMachine = new Map<string, { tokens: number; cost: number }>()
  for (const r of machineRows) {
    if (r.day < current.from || r.day > current.to) continue
    const m = periodByMachine.get(r.machine) ?? { tokens: 0, cost: 0 }
    m.tokens += rowTokens(r)
    m.cost += r.cost
    periodByMachine.set(r.machine, m)
  }

  return {
    range,
    anchor,
    today,
    isCurrent: today >= current.from && today <= current.to,
    period: current,
    prevHref,
    nextHref,
    totals: sumRows(rows),
    previous: plan.previous ? sumRows(rowsBetween(days, plan.previous.from, plan.previous.to)) : null,
    previousLabel: plan.previousLabel,
    models: mergeModels(rows),
    machines: machines
      .map(m => ({ machine: m.machine || 'Unassigned', ...(periodByMachine.get(m.machine) ?? { tokens: 0, cost: 0 }), lastPushAt: m.lastPushAt }))
      .sort((a, b) => b.tokens - a.tokens || b.lastPushAt - a.lastPushAt),
    chart: chartFor(range, current, days, anchor, today),
    heatmap: heatmap(days, today, range === 'day' ? anchor : null),
    hours: mergeHours(machines.map(m => m.snapshot)),
    allTime: { ...sumRows(allRows), firstDay, ...streaks(days, today) },
    lastActivityAt: allRows.reduce<number | null>((max, r) => (r.last_ts && (!max || r.last_ts > max) ? r.last_ts : max), null),
    lastPushAt: machines.reduce<number | null>((max, m) => (!max || m.lastPushAt > max ? m.lastPushAt : max), null),
    sources: machines
      .filter(m => m.snapshot)
      .map(m => ({ machine: m.machine, name: m.snapshot!.source, version: m.snapshot!.version, generatedAt: m.snapshot!.generatedAt })),
  }
}
