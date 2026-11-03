import { Elysia } from 'elysia'
import { html, json } from '../lib/http'
import { getDashboardStats, parseRange } from '../services/stats.service'
import { renderDashboardPage } from '../views/pages/dashboard.page'

/** Public, read-only: anyone can look, nobody can write. */
export const statsRoutes = new Elysia()
  .get('/', ({ query }) => html(renderDashboardPage(getDashboardStats(parseRange(query.range)))))

  .get('/api/stats', ({ query }) => {
    const { snapshot, ...stats } = getDashboardStats(parseRange(query.range))
    return json(
      { ...stats, source: snapshot ? { name: snapshot.source, version: snapshot.version, generatedAt: snapshot.generatedAt } : null },
      200,
      { 'Cache-Control': 'public, max-age=30', 'Access-Control-Allow-Origin': '*' },
    )
  })
