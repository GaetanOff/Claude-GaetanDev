import { escHtml } from './utils'
import { icon } from './icons'
import { cardClass, SERIES_COLORS, OTHER_COLOR } from './components'
import { compact, full, money, percent, modelName } from './format'
import { formatDay } from '../lib/dates'
import type { HeatCell, ModelShare, Totals } from '../services/stats.service'

/*
 * Charts are plain HTML/CSS rendered on the server: crisp at any width, no
 * client library. Hover and focus tooltips come from app.js, which reads
 * `data-tip` ("Title|line|line") and renders it as text.
 * Marks follow one spec: columns at most 24px wide with 4px rounded tops,
 * hairline gridlines, labels in text colours, a table view under every chart.
 */

const BAR = '#16a34a'
const BAR_CURRENT = '#4ade80'
const HEAT_LEVELS = ['rgba(255,255,255,0.06)', '#14532d', '#15803d', '#22c55e', '#86efac']

function tip(title: string, lines: string[]): string {
  return escHtml([title, ...lines].join('|'))
}

/** A round axis maximum and its step: 0 / 2.5M / 5M / 7.5M / 10M. */
function niceScale(max: number, ticks = 4): { max: number; step: number } {
  if (max <= 0) return { max: 1, step: 0.25 }
  const raw = max / ticks
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => s >= raw) ?? 10 * pow
  return { max: step * Math.ceil(max / step), step }
}

function tableView(caption: string, head: string[], rows: string[][]): string {
  return /* html */ `
    <details class="mt-4 group">
      <summary class="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-white cursor-pointer select-none transition-colors">
        ${icon('table', 'w-3.5 h-3.5')} Show as table
      </summary>
      <div class="mt-3 overflow-x-auto thin-scroll">
        <table class="w-full text-sm">
          <caption class="sr-only">${escHtml(caption)}</caption>
          <thead><tr class="text-left text-xs uppercase tracking-wider text-gray-400">
            ${head.map((h, i) => `<th class="py-2 pr-4 font-semibold ${i ? 'text-right' : ''}">${escHtml(h)}</th>`).join('')}
          </tr></thead>
          <tbody class="tabular-nums">
            ${rows.map(r => `<tr class="border-t border-white/5">${r.map((c, i) => `<td class="py-1.5 pr-4 ${i ? 'text-right text-gray-300' : 'text-white'}">${c}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
    </details>`
}

/* ─── Column chart ───────────────────────────────────────────────────────── */

export interface Column {
  label: string
  title: string
  value: number
  current?: boolean
  /** Makes the whole column a link (to that day or month). */
  href?: string | null
  /** Extra tooltip lines under the value. */
  details?: string[]
}

export function columnChart(opts: {
  columns: Column[]
  format: (n: number) => string
  ariaLabel: string
  valueLabel: string
  height?: number
  extraHead?: string[]
  extraCells?: (c: Column) => string[]
}): string {
  const { columns, format } = opts
  const height = opts.height ?? 220
  const peak = Math.max(0, ...columns.map(c => c.value))
  const scale = niceScale(peak)
  const ticks: number[] = []
  for (let v = 0; v <= scale.max + 1e-9; v += scale.step) ticks.push(v)
  const labelEvery = Math.ceil(columns.length / 12)

  const grid = ticks.map(v => /* html */ `
    <div class="absolute left-0 right-0 flex items-center gap-2" style="bottom:${(v / scale.max) * 100}%">
      <span class="w-12 shrink-0 -translate-y-px text-right text-[10px] text-gray-500 tabular-nums leading-none">${escHtml(format(v))}</span>
      <span class="flex-1 h-px ${v === 0 ? 'bg-white/20' : 'bg-white/[0.07]'}"></span>
    </div>`).join('')

  const slots = columns.map(c => {
    const pct = scale.max ? (c.value / scale.max) * 100 : 0
    const color = c.current ? BAR_CURRENT : BAR
    const lines = [`${opts.valueLabel}: ${format(c.value)}`, ...(c.details ?? []), ...(c.href ? ['Click for details'] : [])]
    const attrs = `class="chart-slot ${c.href ? 'is-link' : ''} flex-1 min-w-0 h-full flex items-end justify-center rounded-md"
        data-tip="${tip(c.title, lines)}" aria-label="${escHtml(`${c.title}: ${format(c.value)}`)}"${c.current ? ' aria-current="true"' : ''}`
    const bar = `<span class="block w-full max-w-[24px] rounded-t" style="height:${pct}%;${c.value > 0 ? 'min-height:2px;' : ''}background:${color}"></span>`
    return c.href
      ? `<a href="${escHtml(c.href)}" ${attrs}>${bar}</a>`
      : `<div tabindex="0" ${attrs}>${bar}</div>`
  }).join('')

  const labels = columns.map((c, i) => /* html */ `
    <span class="flex-1 min-w-0 text-center text-[10px] ${c.current ? 'text-white font-semibold' : 'text-gray-500'} truncate">
      ${i % labelEvery === 0 || c.current ? escHtml(c.label) : ''}
    </span>`).join('')

  return /* html */ `
    <figure>
      <div class="relative" style="height:${height}px" role="img" aria-label="${escHtml(opts.ariaLabel)}">
        ${grid}
        <div class="absolute inset-0 pl-14 flex items-end gap-[2px]">${slots}</div>
      </div>
      <div class="pl-14 mt-2 flex gap-[2px]" aria-hidden="true">${labels}</div>
      ${tableView(opts.ariaLabel, ['Period', opts.valueLabel, ...(opts.extraHead ?? [])], columns.map(c => [
        c.href ? `<a href="${escHtml(c.href)}" class="hover:text-green-300 underline decoration-white/20 underline-offset-2">${escHtml(c.title)}</a>` : escHtml(c.title),
        escHtml(format(c.value)),
        ...(opts.extraCells?.(c) ?? []),
      ]))}
    </figure>`
}

/* ─── Model split: one whole, split into parts ───────────────────────────── */

const MAX_MODEL_SLOTS = SERIES_COLORS.length - 1

export function modelSplit(models: ModelShare[]): string {
  if (models.length === 0) return `<p class="text-sm text-gray-500">No model usage in this period.</p>`

  // Four named models at most; the rest fold into "Other" so no hue is ever generated.
  const named = models.length > MAX_MODEL_SLOTS + 1 ? models.slice(0, MAX_MODEL_SLOTS) : models.slice(0, MAX_MODEL_SLOTS + 1)
  const rest = models.slice(named.length)
  const parts = named.map((m, i) => ({ name: modelName(m.model), tokens: m.tokens, share: m.share, cost: m.cost, turns: m.turns, color: SERIES_COLORS[i] as string }))
  if (rest.length) {
    parts.push({
      name: `Other (${rest.length})`,
      tokens: rest.reduce((s, m) => s + m.tokens, 0),
      share: rest.reduce((s, m) => s + m.share, 0),
      cost: rest.reduce((s, m) => s + m.cost, 0),
      turns: rest.reduce((s, m) => s + m.turns, 0),
      color: OTHER_COLOR,
    })
  }

  const blocks = parts.filter(p => p.tokens > 0).map(p => /* html */ `
    <div class="chart-slot h-full rounded flex items-center px-2 min-w-0" tabindex="0"
      style="flex:${p.share} 1 0%;background:${p.color}"
      data-tip="${tip(p.name, [`${compact(p.tokens)} tokens · ${percent(p.share)}`, `${money(p.cost)} est. · ${full(p.turns)} turns`])}"
      aria-label="${escHtml(`${p.name}: ${compact(p.tokens)} tokens, ${percent(p.share)}`)}">
      ${p.share >= 0.12 ? `<span class="text-[11px] font-bold text-white whitespace-nowrap">${percent(p.share)}</span>` : ''}
    </div>`).join('')

  const legend = parts.map(p => /* html */ `
    <tr class="border-t border-white/5">
      <td class="py-2 pr-3"><span class="inline-flex items-center gap-2 text-white"><span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:${p.color}"></span>${escHtml(p.name)}</span></td>
      <td class="py-2 pr-3 text-right text-gray-300">${compact(p.tokens)}</td>
      <td class="py-2 pr-3 text-right text-gray-400">${percent(p.share)}</td>
      <td class="py-2 text-right text-gray-300">${money(p.cost)}</td>
    </tr>`).join('')

  return /* html */ `
    <div class="flex gap-[2px] h-7" role="img" aria-label="Share of tokens by model">${blocks}</div>
    <table class="w-full text-sm mt-4">
      <caption class="sr-only">Tokens by model</caption>
      <thead><tr class="text-left text-[11px] uppercase tracking-wider text-gray-500">
        <th class="pb-1 font-semibold">Model</th><th class="pb-1 font-semibold text-right">Tokens</th>
        <th class="pb-1 font-semibold text-right">Share</th><th class="pb-1 font-semibold text-right">Est. cost</th>
      </tr></thead>
      <tbody class="tabular-nums">${legend}</tbody>
    </table>`
}

/* ─── Token mix: four rows of one measure ────────────────────────────────── */

export function tokenMix(t: Totals): string {
  const rows = [
    { label: 'Cache read', value: t.cacheReadTokens, hint: 'Context re-read from the prompt cache' },
    { label: 'Cache write', value: t.cacheWriteTokens, hint: 'Context written to the prompt cache' },
    { label: 'Output', value: t.outputTokens, hint: 'Tokens Claude generated' },
    { label: 'Input', value: t.inputTokens, hint: 'Fresh, uncached input' },
  ]
  const max = Math.max(1, ...rows.map(r => r.value))
  return /* html */ `
    <ul class="space-y-3.5">
      ${rows.map(r => /* html */ `
        <li class="chart-slot rounded-lg" tabindex="0" data-tip="${tip(r.label, [`${full(r.value)} tokens`, `${percent(t.tokens ? r.value / t.tokens : 0)} of all tokens`, r.hint])}">
          <div class="flex items-baseline justify-between gap-3 text-sm">
            <span class="text-gray-300">${r.label}</span>
            <span class="text-white font-semibold tabular-nums">${compact(r.value)} <span class="text-gray-500 font-normal text-xs">${percent(t.tokens ? r.value / t.tokens : 0)}</span></span>
          </div>
          <div class="mt-1.5 h-2 rounded-full bg-white/10 overflow-hidden">
            <div class="h-full rounded-full" style="width:${(r.value / max) * 100}%;background:${BAR}"></div>
          </div>
        </li>`).join('')}
    </ul>`
}

/* ─── Activity heatmap ───────────────────────────────────────────────────── */

export function heatmapChart(weeks: HeatCell[][]): string {
  const cols = weeks.map(week => /* html */ `
    <div class="flex flex-col gap-[3px]">
      ${week.map(c => c.future
        ? '<span class="heat-cell"></span>'
        // Out of the tab order: 371 stops would bury the page. The day arrows reach the same days.
        : `<a href="${escHtml(c.href)}" tabindex="-1" class="heat-cell chart-slot is-link${c.selected ? ' is-selected' : ''}" style="background:${HEAT_LEVELS[c.level]}"
            data-tip="${tip(formatDay(c.day), [c.tokens ? `${compact(c.tokens)} tokens` : 'No activity'])}" aria-label="${escHtml(`${formatDay(c.day)}: ${c.tokens ? `${compact(c.tokens)} tokens` : 'no activity'}`)}"></a>`).join('')}
    </div>`).join('')

  const scale = HEAT_LEVELS.map(c => `<span class="heat-cell" style="background:${c}"></span>`).join('')

  return /* html */ `
    <div class="overflow-x-auto thin-scroll pb-1">
      <div class="flex gap-[3px] w-max" role="img" aria-label="Tokens per day over the last 53 weeks">${cols}</div>
    </div>
    <div class="flex items-center justify-end gap-1.5 mt-3 text-[11px] text-gray-500" aria-hidden="true">
      Less ${scale} More
    </div>`
}

export function chartCard(inner: string, extra = ''): string {
  return `<div class="${cardClass} p-5 ${extra}" data-perch>${inner}</div>`
}
