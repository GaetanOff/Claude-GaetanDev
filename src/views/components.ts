import { escHtml } from './utils'
import { icon, type IconName } from './icons'
import { asset } from '../lib/assets'

/* ─── Design tokens ──────────────────────────────────────────────────────────
 * Same system as the SSH console: glass surfaces on the green/teal gradient,
 * green-400 as the primary accent, uppercase bold labels, generous rounded
 * corners. Every page draws from these so the system stays consistent.
 */

export const cardClass = 'bg-white/5 border border-white/10 rounded-2xl'

/** Categorical series colours, validated against the glass surface (dark). Fixed order, never cycled. */
export const SERIES_COLORS = ['#16a34a', '#a855f7', '#0891b2', '#d97706', '#ec4899'] as const
export const OTHER_COLOR = '#6b7280'

export function badge(text: string, tone: 'green' | 'purple' | 'blue' | 'amber' | 'red' | 'gray' = 'gray', extra = ''): string {
  const tones = {
    green: 'bg-green-400/20 text-green-300',
    purple: 'bg-purple-400/20 text-purple-300',
    blue: 'bg-blue-400/20 text-blue-300',
    amber: 'bg-amber-400/20 text-amber-200',
    red: 'bg-red-500/20 text-red-300',
    gray: 'bg-white/10 text-gray-300',
  }
  return `<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-lg whitespace-nowrap ${tones[tone]} ${extra}">${text}</span>`
}

/** A timestamp that app.js keeps fresh ("3 min ago"), with a server-rendered fallback. */
export function relativeTime(ms: number | null | undefined, fallback = 'Never'): string {
  if (!ms) return `<span class="text-gray-500">${escHtml(fallback)}</span>`
  const iso = new Date(ms).toISOString()
  return `<time datetime="${iso}" data-relative title="${iso}">${escHtml(formatRelative(ms))}</time>`
}

export function formatRelative(ms: number): string {
  const diff = Math.floor((Date.now() - ms) / 1000)
  if (diff < 45) return 'just now'
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`
  if (diff < 86_400) return `${Math.round(diff / 3600)} h ago`
  if (diff < 7 * 86_400) return `${Math.round(diff / 86_400)} d ago`
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function sectionTitle(opts: { title: string; icon?: IconName; iconClass?: string; subtitle?: string; actions?: string }): string {
  return /* html */ `
    <div class="flex flex-wrap items-end justify-between gap-3 mb-4">
      <div>
        <h2 class="text-xl font-bold text-white flex items-center gap-2">
          ${opts.icon ? icon(opts.icon, `w-5 h-5 ${opts.iconClass ?? 'text-green-400'}`) : ''}
          ${escHtml(opts.title)}
        </h2>
        ${opts.subtitle ? `<p class="text-gray-400 text-sm mt-1">${escHtml(opts.subtitle)}</p>` : ''}
      </div>
      ${opts.actions ? `<div class="flex flex-wrap items-center gap-2">${opts.actions}</div>` : ''}
    </div>`
}

/** Signed change against a previous period. Up is neither good nor bad for usage, so it stays neutral. */
export function delta(current: number, previous: number | null | undefined, against: string | null): string {
  if (previous === null || previous === undefined || !against) return ''
  if (previous === 0) {
    return current > 0 ? `<span class="text-xs text-gray-400">new vs ${escHtml(against)}</span>` : ''
  }
  const change = (current - previous) / previous
  const up = change >= 0
  // Past +900% a multiplier reads better than a percentage.
  const amount = change >= 9 ? `${Math.round(current / previous)}×` : `${up ? '+' : '−'}${Math.round(Math.abs(change) * 100)}%`
  return /* html */ `
    <span class="inline-flex flex-wrap items-center gap-x-1 text-xs text-gray-300" title="Compared with ${escHtml(against)}">
      <span class="inline-flex items-center gap-1 whitespace-nowrap">${icon(up ? 'arrowUp' : 'arrowDown', `w-3 h-3 ${up ? 'text-green-300' : 'text-gray-400'}`)}${amount}</span>
      <span class="text-gray-500 whitespace-nowrap">vs ${escHtml(against)}</span>
    </span>`
}

export function statTile(opts: { label: string; value: string; icon: IconName; tone: string; hint?: string; delta?: string }): string {
  return /* html */ `
    <div class="${cardClass} p-4 flex items-start gap-4" data-perch>
      <div class="w-11 h-11 rounded-xl ${opts.tone} hidden sm:flex items-center justify-center shrink-0">${icon(opts.icon, 'w-5 h-5')}</div>
      <div class="min-w-0">
        <p class="text-2xl font-extrabold text-white leading-none">${escHtml(opts.value)}</p>
        <p class="text-xs uppercase tracking-widest text-gray-400 mt-1.5 truncate">${escHtml(opts.label)}</p>
        ${opts.hint ? `<p class="text-xs text-gray-500 mt-1 truncate">${escHtml(opts.hint)}</p>` : ''}
        ${opts.delta ? `<div class="mt-1.5">${opts.delta}</div>` : ''}
      </div>
    </div>`
}

/* ─── Clawd ──────────────────────────────────────────────────────────────────
 * The pixel mascot from the claude-rpc Discord card. Each pose says something
 * true about the page (working while Claude is in use, asleep on an empty
 * period, alert on an error, typing while the page loads), so it is never
 * just decoration.
 */
const CLAWD = {
  working: 'clawd-working-building',
  sleeping: 'clawd-sleeping',
  alert: 'clawd-notification',
  typing: 'clawd-working-typing',
} as const
export type ClawdPose = keyof typeof CLAWD

/** Animated Clawd; a still frame replaces the GIF when the visitor asked for reduced motion. */
/** `cls` sets the width of Clawd's body; his accessories spill outside it (see app.css). */
export function clawd(pose: ClawdPose, cls = 'w-12', title?: string): string {
  const file = CLAWD[pose]
  const label = title ? `role="img" aria-label="${escHtml(title)}" title="${escHtml(title)}"` : 'aria-hidden="true"'
  return /* html */ `<picture class="clawd block shrink-0 ${cls}" ${label}><source srcset="${asset(`${file}.png`)}" media="(prefers-reduced-motion: reduce)"><img src="${asset(`${file}.gif`)}" alt="" width="224" height="208" decoding="async"></picture>`
}
