export const config = {
  port: parseInt(process.env.PORT ?? '3002'),
  host: process.env.HOST ?? '0.0.0.0',
  nodeEnv: process.env.NODE_ENV ?? 'development',

  appUrl: process.env.APP_URL ?? 'http://localhost:3002',

  /** Shared secret claude-rpc sends as a Bearer token. Empty disables ingestion. */
  ingestToken: process.env.INGEST_TOKEN ?? '',

  timeZone: process.env.TZ || 'Europe/Paris',

  dbPath: process.env.DB_PATH ?? './data/claude.db',

  get isDev() {
    return this.nodeEnv === 'development'
  },
} as const

export const MIN_TOKEN_LENGTH = 32
