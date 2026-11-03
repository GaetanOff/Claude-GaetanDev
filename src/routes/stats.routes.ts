import { Elysia } from 'elysia'
import { html, json } from '../lib/http'
import { getDashboardStats, parseRange, parseAnchor } from '../services/stats.service'
import { renderDashboardPage } from '../views/pages/dashboard.page'

/** Public, read-only: anyone can look, nobody can write. */
export const statsRoutes = new Elysia()
  .get('/', ({ query }) => html(renderDashboardPage(getDashboardStats(parseRange(query.range), parseAnchor(query.date)))))

  .get('/api/stats', ({ query }) => json(
    getDashboardStats(parseRange(query.range), parseAnchor(query.date)),
    200,
    { 'Cache-Control': 'public, max-age=30', 'Access-Control-Allow-Origin': '*' },
  ))
