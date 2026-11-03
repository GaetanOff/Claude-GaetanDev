import { renderBaseLayout } from '../layouts/base.layout'
import { escHtml } from '../utils'
import { icon } from '../icons'
import { cardClass, sectionTitle, statTile, delta, relativeTime, badge } from '../components'
import { columnChart, modelSplit, tokenMix, heatmapChart, chartCard } from '../charts'
import { compact, full, money, duration } from '../format'
import { formatDay } from '../../lib/dates'
import type { DashboardStats, RangeKey } from '../../services/stats.service'

const RANGE_LABELS: Record<RangeKey, string> = {
  today: 'Today',
  week: 'This week',
  month: 'This month',
  year: 'This year',
  all: 'All time',
}

/** Activity this recent shows the "active now" pulse. */
const LIVE_WINDOW_MS = 10 * 60_000

function rangeTabs(active: RangeKey): string {
  return /* html */ `
    <nav class="flex flex-wrap gap-2" aria-label="Period">
      ${(Object.keys(RANGE_LABELS) as RangeKey[]).map(key => {
        const on = key === active
        return /* html */ `
          <a href="/?range=${key}" ${on ? 'aria-current="page"' : ''}
            class="px-3 sm:px-4 py-2 rounded-xl border text-sm font-semibold whitespace-nowrap transition-all ${on ? 'bg-white/15 text-white border-white/20' : 'text-gray-300 hover:text-white hover:bg-white/10 border-transparent'}">
            ${RANGE_LABELS[key]}
          </a>`
      }).join('')}
    </nav>`
}

function header(stats: DashboardStats): string {
  const live = stats.lastActivityAt && Date.now() - stats.lastActivityAt < LIVE_WINDOW_MS
  const status = live
    ? badge('<span class="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span>Active now', 'green')
    : `<span class="text-xs text-gray-400">Last active ${relativeTime(stats.lastActivityAt)}</span>`

  return /* html */ `
    <header class="flex flex-wrap items-center justify-between gap-4 mb-6">
      <a href="/" class="flex items-center gap-3 group">
        <div class="w-11 h-11 rounded-xl bg-green-400/20 text-green-400 flex items-center justify-center group-hover:bg-green-400/30 transition-all">
          ${icon('sparkle', 'w-5 h-5')}
        </div>
        <div class="min-w-0">
          <p class="text-xs uppercase tracking-widest text-gray-400">gaetandev.fr</p>
          <p class="text-lg font-bold text-white leading-tight">Claude Usage</p>
        </div>
      </a>
      <div class="flex items-center gap-3">${status}</div>
    </header>`
}

function hero(stats: DashboardStats): string {
  const t = stats.totals
  return /* html */ `
    <section class="mb-8">
      <p class="text-xs uppercase tracking-widest text-gray-400">${escHtml(RANGE_LABELS[stats.range])} · ${escHtml(stats.period.label)}</p>
      <div class="mt-2 flex flex-wrap items-end gap-x-4 gap-y-2">
        <p class="text-5xl md:text-6xl font-extrabold text-white leading-none" title="${full(t.tokens)} tokens">${compact(t.tokens)}</p>
        <p class="text-lg text-gray-300 pb-1">tokens</p>
      </div>
      <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        ${delta(t.tokens, stats.previous?.tokens, stats.previousLabel)}
        <span class="text-xs text-gray-500">${compact(t.inputTokens + t.outputTokens)} in + out · ${compact(t.cacheReadTokens + t.cacheWriteTokens)} cache</span>
      </div>
    </section>`
}

function tiles(stats: DashboardStats): string {
  const t = stats.totals
  const p = stats.previous
  const against = stats.previousLabel
  const days = stats.range === 'today' ? undefined : `${t.activeDays} active day${t.activeDays === 1 ? '' : 's'}`
  return /* html */ `
    <section class="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-8">
      ${statTile({ label: 'Est. API cost', value: money(t.cost), icon: 'cash', tone: 'bg-green-400/20 text-green-300', hint: 'At list prices', delta: delta(t.cost, p?.cost, against) })}
      ${statTile({ label: 'Active time', value: duration(t.activeMs), icon: 'clock', tone: 'bg-teal-400/20 text-teal-200', hint: days, delta: delta(t.activeMs, p?.activeMs, against) })}
      ${statTile({ label: 'Prompts', value: compact(t.userMessages), icon: 'chat', tone: 'bg-cyan-400/20 text-cyan-200', delta: delta(t.userMessages, p?.userMessages, against) })}
      ${statTile({ label: 'Tool calls', value: compact(t.toolCalls), icon: 'wrench', tone: 'bg-purple-400/20 text-purple-300', delta: delta(t.toolCalls, p?.toolCalls, against) })}
      ${statTile({ label: 'Sessions', value: compact(t.sessions), icon: 'terminal', tone: 'bg-blue-400/20 text-blue-300', delta: delta(t.sessions, p?.sessions, against) })}
      ${statTile({ label: 'Lines changed', value: `+${compact(t.linesAdded)}`, icon: 'code', tone: 'bg-amber-400/20 text-amber-200', hint: `−${compact(t.linesRemoved)} removed · ${compact(t.ships)} commits & pushes` })}
    </section>`
}

function usageChart(stats: DashboardStats): string {
  return chartCard(/* html */ `
    ${sectionTitle({ title: stats.chart.title, icon: 'chart', subtitle: 'Total tokens, cache included' })}
    ${columnChart({
      columns: stats.chart.bars.map(b => ({
        label: b.label, title: b.title, value: b.tokens, current: b.current,
        details: [`${money(b.cost)} est.`, `${duration(b.activeMs)} active`],
      })),
      format: compact,
      valueLabel: 'Tokens',
      ariaLabel: `${stats.chart.title}: tokens per period`,
      extraHead: ['Est. cost', 'Active'],
      extraCells: c => {
        const bar = stats.chart.bars.find(b => b.title === c.title)
        return [money(bar?.cost ?? 0), duration(bar?.activeMs ?? 0)]
      },
    })}`, 'mb-6')
}

function hoursChart(stats: DashboardStats): string {
  if (!stats.hours.some(h => h.activeMs > 0)) return ''
  return chartCard(/* html */ `
    ${sectionTitle({ title: 'When I work with Claude', icon: 'clock', subtitle: 'Active time by hour of day, all time' })}
    ${columnChart({
      columns: stats.hours.map(h => ({
        label: `${h.hour}h`, title: `${String(h.hour).padStart(2, '0')}:00 – ${String(h.hour).padStart(2, '0')}:59`,
        // Plotted in hours so the axis ticks land on round values.
        value: h.activeMs / 3_600_000, details: [`${duration(h.activeMs)} active`, `${full(h.userMessages)} prompts`],
      })),
      format: v => `${Number(v.toFixed(1))}h`,
      valueLabel: 'Active',
      ariaLabel: 'Active time by hour of day',
      height: 160,
    })}`)
}

function allTimeStrip(stats: DashboardStats): string {
  const a = stats.allTime
  const item = (label: string, value: string) => /* html */ `
    <div class="min-w-0">
      <p class="text-lg font-bold text-white leading-tight">${escHtml(value)}</p>
      <p class="text-[11px] uppercase tracking-widest text-gray-400 mt-1 truncate">${escHtml(label)}</p>
    </div>`
  return /* html */ `
    <section class="${cardClass} p-5 mb-6 grid grid-cols-2 sm:grid-cols-4 gap-4">
      ${item('All-time tokens', compact(a.tokens))}
      ${item('All-time est. cost', money(a.cost))}
      ${item('Current streak', `${a.streak} day${a.streak === 1 ? '' : 's'}`)}
      ${item('Longest streak', `${a.longestStreak} day${a.longestStreak === 1 ? '' : 's'}`)}
    </section>`
}

function emptyNotice(): string {
  return /* html */ `
    <div class="text-center py-14 px-6 ${cardClass} border-dashed mb-6">
      <div class="w-16 h-16 mx-auto mb-5 rounded-2xl bg-green-400/10 text-green-300 flex items-center justify-center">${icon('database', 'w-8 h-8')}</div>
      <p class="text-white text-lg font-bold mb-1">No stats yet</p>
      <p class="text-gray-400 text-sm max-w-md mx-auto">They appear as soon as claude-rpc sends its first push.</p>
    </div>`
}

export function renderDashboardPage(stats: DashboardStats): string {
  const hasData = stats.allTime.tokens > 0
  const content = /* html */ `
    <div id="page" class="relative min-h-screen p-4 md:p-8"
      hx-get="/?range=${stats.range}" hx-trigger="every 60s [document.visibilityState === 'visible']"
      hx-select="#page" hx-swap="outerHTML" hx-push-url="false">
      <div class="max-w-6xl mx-auto">
        ${header(stats)}
        <main id="main" class="glass rounded-3xl p-4 sm:p-6 md:p-8">
          <div class="mb-8">${rangeTabs(stats.range)}</div>
          ${hasData ? /* html */ `
            ${hero(stats)}
            ${tiles(stats)}
            ${usageChart(stats)}
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
              ${chartCard(`${sectionTitle({ title: 'Models', icon: 'cpu', subtitle: 'Share of tokens in this period' })}${modelSplit(stats.models)}`)}
              ${chartCard(`${sectionTitle({ title: 'Token mix', icon: 'database', subtitle: 'Where the tokens go' })}${tokenMix(stats.totals)}`)}
            </div>
            ${allTimeStrip(stats)}
            ${chartCard(`${sectionTitle({ title: 'Last 12 months', icon: 'calendar', subtitle: stats.allTime.firstDay ? `Tokens per day · tracking since ${formatDay(stats.allTime.firstDay)}` : 'Tokens per day' })}${heatmapChart(stats.heatmap)}`, 'mb-6')}
            ${hoursChart(stats)}
          ` : emptyNotice()}
        </main>
        <footer class="mt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
          <p>Pushed by claude-rpc · last update ${relativeTime(stats.lastPushAt)}</p>
          <p>Costs are estimates at API list prices, not a bill.</p>
        </footer>
      </div>
    </div>`

  return renderBaseLayout({
    title: `${RANGE_LABELS[stats.range]} — Claude Usage · GaetanDev`,
    description: `${compact(stats.totals.tokens)} Claude tokens ${RANGE_LABELS[stats.range].toLowerCase()}`,
    body: content,
  })
}
