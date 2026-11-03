import { renderBaseLayout } from '../layouts/base.layout'
import { escHtml } from '../utils'
import { icon } from '../icons'
import { cardClass, sectionTitle, statTile, delta, relativeTime, badge } from '../components'
import { columnChart, modelSplit, tokenMix, heatmapChart, chartCard } from '../charts'
import { compact, full, money, duration } from '../format'
import { formatDay } from '../../lib/dates'
import { periodUrl, RANGES, type DashboardStats, type RangeKey } from '../../services/stats.service'

/** Tab labels while the period contains today, and once you browse away from it. */
const CURRENT_LABELS: Record<RangeKey, string> = { day: 'Today', week: 'This week', month: 'This month', year: 'This year', all: 'All time' }
const PAST_LABELS: Record<RangeKey, string> = { day: 'Day', week: 'Week', month: 'Month', year: 'Year', all: 'All time' }

/** Activity this recent shows the "active now" pulse. */
const LIVE_WINDOW_MS = 10 * 60_000

function rangeLabel(stats: DashboardStats, range: RangeKey = stats.range): string {
  return (stats.anchor === stats.today ? CURRENT_LABELS : PAST_LABELS)[range]
}

/** Tabs keep the selected day, so "Week" after picking 15 Oct opens the week of 15 Oct. */
function rangeTabs(stats: DashboardStats): string {
  return /* html */ `
    <nav class="flex flex-wrap gap-2" aria-label="Period">
      ${RANGES.map(key => {
        const on = key === stats.range
        return /* html */ `
          <a href="${periodUrl(key, stats.anchor, stats.today)}" ${on ? 'aria-current="page"' : ''}
            class="px-3 sm:px-4 py-2 rounded-xl border text-sm font-semibold whitespace-nowrap transition-all ${on ? 'bg-white/15 text-white border-white/20' : 'text-gray-300 hover:text-white hover:bg-white/10 border-transparent'}">
            ${rangeLabel(stats, key)}
          </a>`
      }).join('')}
      ${stats.anchor !== stats.today ? /* html */ `
        <a href="${periodUrl(stats.range, stats.today, stats.today)}"
          class="ml-auto px-3 sm:px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap text-green-300 hover:text-green-200 hover:bg-white/10 transition-all">
          Back to today
        </a>` : ''}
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

function navArrow(href: string | null, dir: 'prev' | 'next', unit: string): string {
  const label = `${dir === 'prev' ? 'Previous' : 'Next'} ${unit}`
  const glyph = icon(dir === 'prev' ? 'chevronLeft' : 'chevronRight', 'w-4 h-4')
  const base = 'inline-flex items-center justify-center w-8 h-8 rounded-lg transition-all'
  return href
    ? `<a href="${escHtml(href)}" class="${base} bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white" title="${label}" aria-label="${label}">${glyph}</a>`
    : `<span class="${base} bg-white/5 text-gray-600" aria-hidden="true">${glyph}</span>`
}

function hero(stats: DashboardStats): string {
  const t = stats.totals
  const unit = stats.range === 'day' ? 'day' : stats.range
  const nav = stats.range === 'all' ? '' : /* html */ `
    <div class="flex items-center gap-1.5">
      ${navArrow(stats.prevHref, 'prev', unit)}
      ${navArrow(stats.nextHref, 'next', unit)}
    </div>`

  return /* html */ `
    <section class="mb-8">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-xs uppercase tracking-widest text-gray-400">${escHtml(rangeLabel(stats))} · ${escHtml(stats.period.label)}</p>
        ${nav}
      </div>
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
  const days = stats.range === 'day' ? undefined : `${t.activeDays} active day${t.activeDays === 1 ? '' : 's'}`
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
  const byTitle = new Map(stats.chart.bars.map(b => [b.title, b]))
  const unit = stats.range === 'year' || stats.range === 'all' ? 'month' : 'day'
  return chartCard(/* html */ `
    ${sectionTitle({ title: stats.chart.title, icon: 'chart', subtitle: `Total tokens, cache included · click a ${unit} for its details` })}
    ${columnChart({
      columns: stats.chart.bars.map(b => ({
        label: b.label, title: b.title, value: b.tokens, current: b.current, href: b.href,
        details: [`${money(b.cost)} est.`, `${duration(b.activeMs)} active`],
      })),
      format: compact,
      valueLabel: 'Tokens',
      ariaLabel: `${stats.chart.title}: tokens per ${unit}`,
      extraHead: ['Est. cost', 'Active'],
      extraCells: c => {
        const bar = byTitle.get(c.title)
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

function machinesCard(stats: DashboardStats): string {
  if (stats.machines.length === 0) return ''
  return chartCard(/* html */ `
    ${sectionTitle({ title: 'Machines', icon: 'cpu', subtitle: 'Each PC running claude-rpc pushes its own usage; the totals add them up' })}
    <table class="w-full text-sm">
      <caption class="sr-only">Tokens by machine in this period</caption>
      <thead><tr class="text-left text-[11px] uppercase tracking-wider text-gray-500">
        <th class="pb-1 font-semibold">Machine</th><th class="pb-1 font-semibold text-right">Tokens</th>
        <th class="pb-1 font-semibold text-right">Est. cost</th><th class="pb-1 font-semibold text-right">Last sync</th>
      </tr></thead>
      <tbody class="tabular-nums">
        ${stats.machines.map(m => /* html */ `
          <tr class="border-t border-white/5">
            <td class="py-2 pr-3 text-white"><span class="inline-flex items-center gap-2">${icon('terminal', 'w-4 h-4 text-gray-400')}${escHtml(m.machine)}</span></td>
            <td class="py-2 pr-3 text-right text-gray-300">${compact(m.tokens)}</td>
            <td class="py-2 pr-3 text-right text-gray-300">${money(m.cost)}</td>
            <td class="py-2 text-right text-gray-400">${relativeTime(m.lastPushAt)}</td>
          </tr>`).join('')}
      </tbody>
    </table>`, 'mb-6')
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
  const self = periodUrl(stats.range, stats.anchor, stats.today)
  const content = /* html */ `
    <div id="page" class="relative min-h-screen p-4 md:p-8">
      <!-- Auto-refresh lives on its own element so links don't inherit its htmx settings. -->
      <div hidden hx-get="${self}" hx-trigger="every 60s [document.visibilityState === 'visible']"
        hx-select="#page" hx-target="#page" hx-swap="outerHTML"></div>
      <div class="max-w-6xl mx-auto">
        ${header(stats)}
        <main id="main" class="glass rounded-3xl p-4 sm:p-6 md:p-8">
          <div class="mb-8">${rangeTabs(stats)}</div>
          ${hasData ? /* html */ `
            ${hero(stats)}
            ${tiles(stats)}
            ${usageChart(stats)}
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
              ${chartCard(`${sectionTitle({ title: 'Models', icon: 'cpu', subtitle: 'Share of tokens in this period' })}${modelSplit(stats.models)}`)}
              ${chartCard(`${sectionTitle({ title: 'Token mix', icon: 'database', subtitle: 'Where the tokens go' })}${tokenMix(stats.totals)}`)}
            </div>
            ${stats.machines.length > 1 ? machinesCard(stats) : ''}
            ${allTimeStrip(stats)}
            ${chartCard(`${sectionTitle({ title: 'Last 12 months', icon: 'calendar', subtitle: stats.allTime.firstDay ? `Tokens per day · tracking since ${formatDay(stats.allTime.firstDay)} · click a day for its details` : 'Tokens per day' })}${heatmapChart(stats.heatmap)}`, 'mb-6')}
            ${stats.machines.length === 1 ? machinesCard(stats) : ''}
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
    title: `${rangeLabel(stats)}${stats.range === 'all' ? '' : ` · ${stats.period.label}`} — Claude Usage · GaetanDev`,
    description: `${compact(stats.totals.tokens)} Claude tokens · ${stats.period.label}`,
    body: content,
  })
}
