import { createHash, timingSafeEqual } from 'node:crypto'
import { config, MIN_TOKEN_LENGTH } from '../config/env'

/*
 * Ingestion is guarded by a single shared Bearer token. Both sides are hashed
 * before the comparison so it runs in constant time whatever the lengths, and
 * repeated failures from one address are throttled.
 */

const expectedDigest = config.ingestToken.length >= MIN_TOKEN_LENGTH
  ? createHash('sha256').update(config.ingestToken).digest()
  : null

export const ingestEnabled = expectedDigest !== null

export type TokenCheck = 'ok' | 'missing' | 'invalid'

export function checkBearer(header: string | null): TokenCheck {
  if (!expectedDigest) return 'invalid'
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? '')
  if (!match) return 'missing'
  const digest = createHash('sha256').update(match[1]).digest()
  return timingSafeEqual(digest, expectedDigest) ? 'ok' : 'invalid'
}

/* ─── Failed-attempt throttling ──────────────────────────────────────────── */

const FAILURE_WINDOW_MS = 15 * 60_000
const MAX_FAILURES = 10
const failures = new Map<string, { count: number; resetAt: number }>()

/** Seconds the address must wait, or 0 when it may try. */
export function retryAfter(ip: string): number {
  const entry = failures.get(ip)
  if (!entry || entry.resetAt < Date.now()) return 0
  return entry.count >= MAX_FAILURES ? Math.ceil((entry.resetAt - Date.now()) / 1000) : 0
}

export function recordFailure(ip: string): void {
  const now = Date.now()
  const entry = failures.get(ip)
  if (!entry || entry.resetAt < now) failures.set(ip, { count: 1, resetAt: now + FAILURE_WINDOW_MS })
  else entry.count++
}

export function clearFailures(ip: string): void {
  failures.delete(ip)
}

export function sweepFailures(): void {
  const now = Date.now()
  for (const [ip, entry] of failures) {
    if (entry.resetAt < now) failures.delete(ip)
  }
}
