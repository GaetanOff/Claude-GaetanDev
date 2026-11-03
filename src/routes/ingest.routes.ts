import { Elysia } from 'elysia'
import { json, jsonError, getClientIp } from '../lib/http'
import { checkBearer, ingestEnabled, retryAfter, recordFailure, clearFailures } from '../services/auth.service'
import { parsePayload, upsertDays, PayloadError } from '../services/ingest.service'

export const ingestRoutes = new Elysia()
  /**
   * claude-rpc pushes its per-day buckets here.
   * Header: Authorization: Bearer <INGEST_TOKEN>
   * The body is read only after the token checks out.
   */
  .post('/api/ingest', async ({ request }) => {
    if (!ingestEnabled) return jsonError('ingestion_disabled', 503)

    const ip = getClientIp(request)
    const wait = retryAfter(ip)
    if (wait > 0) return jsonError('too_many_attempts', 429, { 'Retry-After': String(wait) })

    const auth = checkBearer(request.headers.get('authorization'))
    if (auth !== 'ok') {
      recordFailure(ip)
      console.warn(`[ingest] rejected ${auth} token from ${ip}`)
      return jsonError('unauthorized', 401, { 'WWW-Authenticate': 'Bearer' })
    }
    clearFailures(ip)

    if (!(request.headers.get('content-type') ?? '').includes('application/json')) {
      return jsonError('expected_json', 415)
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return jsonError('invalid_json', 400)
    }

    try {
      const result = upsertDays(parsePayload(body))
      console.log(`[ingest] ${result.written} day(s) written, ${result.kept} kept from ${ip}`)
      return json({ ok: true, ...result })
    } catch (err) {
      if (err instanceof PayloadError) return jsonError(err.message, 422)
      throw err
    }
  }, { parse: 'none' })
