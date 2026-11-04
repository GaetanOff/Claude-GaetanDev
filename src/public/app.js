// Claude Usage — page behaviour: chart tooltips and live relative times.
// Everything is delegated from the document, so it keeps working after the
// htmx refresh swaps the page in place.
(() => {
  'use strict'

  /* ─── Chart tooltips ─────────────────────────────────────────────────── */
  // Marks carry data-tip="Title|line|line"; the text is rendered as text, never HTML.
  const tip = document.createElement('div')
  tip.id = 'chart-tip'
  tip.setAttribute('role', 'tooltip')
  let current = null

  function show(el, x, y) {
    if (current !== el) {
      current = el
      const [title, ...lines] = (el.dataset.tip || '').split('|')
      tip.replaceChildren()
      const head = document.createElement('div')
      head.className = 'tip-title'
      head.textContent = title
      tip.append(head)
      for (const line of lines) {
        const row = document.createElement('div')
        row.textContent = line
        tip.append(row)
      }
    }
    if (!tip.isConnected) document.body.append(tip)
    const pad = 14
    const { width, height } = tip.getBoundingClientRect()
    let left = x + pad
    let top = y - height - pad
    if (left + width > window.innerWidth - 8) left = x - width - pad
    if (top < 8) top = y + pad
    tip.style.left = `${Math.max(8, left)}px`
    tip.style.top = `${Math.max(8, top)}px`
    tip.classList.add('on')
  }

  function hide() {
    current = null
    tip.classList.remove('on')
  }

  document.addEventListener('pointermove', e => {
    const el = e.target.closest?.('[data-tip]')
    if (el) show(el, e.clientX, e.clientY)
    else if (current) hide()
  })
  document.addEventListener('focusin', e => {
    const el = e.target.closest?.('[data-tip]')
    if (!el) return
    const r = el.getBoundingClientRect()
    show(el, r.left + r.width / 2, r.top)
  })
  document.addEventListener('focusout', hide)
  document.addEventListener('scroll', hide, { passive: true })
  document.addEventListener('htmx:beforeSwap', hide)

  /* ─── First-visit loader ─────────────────────────────────────────────── */
  // The layout's inline script decides whether it shows; this only lets it go,
  // once the page has loaded and Clawd has typed for a moment.
  const root = document.documentElement
  if (root.classList.contains('intro')) {
    const MIN_MS = 1200
    const leave = () => setTimeout(() => {
      root.classList.add('intro-out')
      setTimeout(() => {
        root.classList.remove('intro', 'intro-out')
        document.getElementById('intro')?.remove()
      }, 500)
    }, Math.max(0, MIN_MS - performance.now()))
    if (document.readyState === 'complete') leave()
    else window.addEventListener('load', leave, { once: true })
  }

  /* ─── Relative times ─────────────────────────────────────────────────── */
  function formatRelative(ms) {
    const diff = Math.floor((Date.now() - ms) / 1000)
    if (diff < 45) return 'just now'
    if (diff < 3600) return `${Math.round(diff / 60)} min ago`
    if (diff < 86400) return `${Math.round(diff / 3600)} h ago`
    if (diff < 7 * 86400) return `${Math.round(diff / 86400)} d ago`
    return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  }

  setInterval(() => {
    for (const el of document.querySelectorAll('time[data-relative]')) {
      const ms = Date.parse(el.getAttribute('datetime'))
      if (!Number.isNaN(ms)) el.textContent = formatRelative(ms)
    }
  }, 30_000)
})()
