import { Elysia } from 'elysia'
import { resolvePublicFile } from '../lib/assets'
import { config } from '../config/env'

const TYPES: Record<string, string> = {
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  gif: 'image/gif',
}

export const staticRoutes = new Elysia()
  .get('/static/:name', ({ params, query }) => {
    const path = resolvePublicFile(params.name)
    if (!path) return new Response('Not found', { status: 404 })

    const ext = params.name.split('.').pop() ?? ''
    return new Response(Bun.file(path), {
      headers: {
        'Content-Type': TYPES[ext] ?? 'application/octet-stream',
        // Versioned URLs never change content, so they can be cached for good.
        'Cache-Control': query.v && !config.isDev ? 'public, max-age=31536000, immutable' : 'no-cache',
      },
    })
  })
