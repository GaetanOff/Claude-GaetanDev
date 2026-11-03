import { Elysia } from 'elysia'
import { initDatabase } from './db/database'
import { config } from './config/env'
import { loggerMiddleware } from './middleware/logger.middleware'
import { staticRoutes } from './routes/static.routes'
import { statsRoutes } from './routes/stats.routes'
import { ingestRoutes } from './routes/ingest.routes'
import { ingestEnabled, sweepFailures } from './services/auth.service'
import { wantsHtml, html } from './lib/http'
import { renderErrorPage } from './views/pages/error.page'

// ─── Boot database ────────────────────────────────────────────────────────────
await initDatabase()

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

// ─── App ──────────────────────────────────────────────────────────────────────
// A full history push is a few hundred KB at most; refuse anything far bigger.
const MAX_REQUEST_BODY_BYTES = 2 * 1024 * 1024

const app = new Elysia({ serve: { maxRequestBodySize: MAX_REQUEST_BODY_BYTES } })

  .use(loggerMiddleware)

  .onRequest(({ set }) => {
    Object.assign(set.headers, SECURITY_HEADERS)
  })

  // ─── Health check ─────────────────────────────────────────────────────────────
  .get('/health', () => ({
    status: 'ok',
    version: '1.0.0',
    ingest: ingestEnabled ? 'enabled' : 'disabled',
    timestamp: new Date().toISOString(),
  }))

  .use(staticRoutes)
  .use(statsRoutes)
  .use(ingestRoutes)

  // ─── Errors ───────────────────────────────────────────────────────────────────
  .onError(({ code, error, request }) => {
    const status = code === 'NOT_FOUND' ? 404 : 500
    if (status === 500) console.error('[error]', error)

    if (wantsHtml(request) && request.method === 'GET') {
      return html(renderErrorPage({ status }), status)
    }

    const body = status === 404 ? { error: 'not_found', message: 'Route not found' } : { error: 'internal_server_error' }
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...SECURITY_HEADERS } })
  })

  .listen({ port: config.port, hostname: config.host })

// ─── Housekeeping ─────────────────────────────────────────────────────────────
setInterval(sweepFailures, 60_000)

function shutdown(signal: string) {
  console.log(`[app] ${signal} received — shutting down`)
  app.stop()
  process.exit(0)
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))

if (!ingestEnabled) {
  console.warn('[ingest] INGEST_TOKEN is missing or shorter than 32 characters — POST /api/ingest is disabled')
}

console.log(`
┌─────────────────────────────────────────────┐
│     GaetanDev Claude Usage — Server ready   │
│                                             │
│  Local:   http://localhost:${config.port}           │
│  App:     ${config.appUrl.padEnd(33)} │
└─────────────────────────────────────────────┘
`)
