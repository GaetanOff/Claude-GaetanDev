/** 1 284 → "1,284", 12 900 → "12.9K", 4 200 000 → "4.2M". */
export function compact(n: number): string {
  const abs = Math.abs(n)
  if (abs < 10_000) return Math.round(n).toLocaleString('en-US')
  const units: Array<[number, string]> = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  for (const [size, suffix] of units) {
    if (abs >= size) {
      const v = n / size
      return `${v >= 100 ? Math.round(v) : v.toFixed(v >= 10 ? 1 : 2).replace(/\.?0+$/, '')}${suffix}`
    }
  }
  return String(n)
}

export function full(n: number): string {
  return Math.round(n).toLocaleString('en-US')
}

export function money(n: number): string {
  if (n >= 1000) return `$${compact(n)}`
  if (n >= 100) return `$${Math.round(n)}`
  return `$${n.toFixed(2)}`
}

/** 67 531 612 ms → "18h 45m". */
export function duration(ms: number): string {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 60) return `${minutes}m`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

export function percent(share: number): string {
  const p = share * 100
  return p >= 10 || p === 0 ? `${Math.round(p)}%` : `${p.toFixed(1)}%`
}

/** "opus-5-5" → "Opus 5.5", "claude-haiku-4-5-20251001" → "Haiku 4.5". */
export function modelName(model: string): string {
  const parts = model.replace(/^claude-/, '').replace(/-\d{8}$/, '').split('-')
  const [family, ...version] = parts
  const name = family.charAt(0).toUpperCase() + family.slice(1)
  return version.length ? `${name} ${version.join('.')}` : name
}
