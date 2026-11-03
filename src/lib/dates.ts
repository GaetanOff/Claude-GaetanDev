import { config } from '../config/env'

/*
 * Day keys are plain calendar dates (YYYY-MM-DD) in the configured time zone,
 * the same keys claude-rpc buckets by. All arithmetic on them runs in UTC so
 * DST changes never shift a day.
 */

const DAY_MS = 86_400_000
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/

const keyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
})

export function isDayKey(value: string): boolean {
  if (!DAY_KEY.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** Today's key in the configured time zone. */
export function todayKey(now = Date.now()): string {
  return keyFormatter.format(new Date(now))
}

export function keyToUtc(key: string): number {
  const [y, m, d] = key.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

export function utcToKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(key: string, days: number): string {
  return utcToKey(keyToUtc(key) + days * DAY_MS)
}

/** ISO weekday, Monday = 0. */
export function weekdayIndex(key: string): number {
  return (new Date(keyToUtc(key)).getUTCDay() + 6) % 7
}

export function startOfWeek(key: string): string {
  return addDays(key, -weekdayIndex(key))
}

export function startOfMonth(key: string): string {
  return `${key.slice(0, 7)}-01`
}

export function addMonths(key: string, months: number): string {
  const [y, m] = key.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1 + months, 1))
  return utcToKey(date.getTime())
}

/** Every key from `from` to `to`, both included. */
export function dayRange(from: string, to: string): string[] {
  const out: string[] = []
  for (let t = keyToUtc(from), end = keyToUtc(to); t <= end; t += DAY_MS) out.push(utcToKey(t))
  return out
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function monthName(key: string): string {
  return MONTHS[Number(key.slice(5, 7)) - 1]
}

export function weekdayName(key: string): string {
  return WEEKDAYS[weekdayIndex(key)]
}

/** "3 Nov 2026" */
export function formatDay(key: string): string {
  return `${Number(key.slice(8, 10))} ${monthName(key)} ${key.slice(0, 4)}`
}

/** "3 Nov" */
export function formatShortDay(key: string): string {
  return `${Number(key.slice(8, 10))} ${monthName(key)}`
}
