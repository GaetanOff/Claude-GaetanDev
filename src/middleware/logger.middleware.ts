import { Elysia } from 'elysia'

function getClientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown'
  )
}

const DIM = '\x1b[2m'
const RESET = '\x1b[0m'

export const loggerMiddleware = new Elysia({ name: 'logger' }).onRequest(({ request }) => {
  const url = new URL(request.url)
  const path = url.pathname + url.search
  const method = request.method.padEnd(4)
  const ip = getClientIp(request)
  const country = request.headers.get('cf-ipcountry') ?? ''
  const ua = request.headers.get('user-agent') ?? ''
  const shortUa = ua.length > 60 ? ua.slice(0, 57) + '...' : ua

  console.log(
    `${DIM}${new Date().toISOString()}${RESET} ${method} ${path} ${DIM}│${RESET} ${ip}${country ? ` (${country})` : ''} ${DIM}│ ${shortUa}${RESET}`,
  )
})
