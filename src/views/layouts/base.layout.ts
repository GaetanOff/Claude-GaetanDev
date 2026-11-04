import { asset } from '../../lib/assets'
import { escHtml } from '../utils'
import { clawd } from '../components'

interface BaseLayoutParams {
  title: string
  body: string
  description?: string
  head?: string
  /** Show the Clawd loader while the page loads. */
  intro?: boolean
}

/* On every full page load. Not on in-site navigation or the auto-refresh: htmx
 * re-runs this script when it swaps the page in, but the document has finished
 * loading by then. Never for visitors who asked for reduced motion. Without
 * JavaScript the loader never shows. If app.js never runs, CSS hides it after
 * 3 s and the timer below gives the scroll back. */
const INTRO = /* html */ `
  <script>
    if (document.readyState === 'loading' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.classList.add('intro')
      setTimeout(() => document.documentElement.classList.remove('intro'), 3500)
    }
  </script>
  <div id="intro" aria-hidden="true">
    ${clawd('typing', 'intro-clawd')}
    <p class="intro-text">Counting tokens<span class="intro-dots"></span></p>
  </div>`

export function renderBaseLayout({ title, body, description, head = '', intro = false }: BaseLayoutParams): string {
  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="theme-color" content="#111827">
  <meta name="description" content="${escHtml(description ?? 'GaetanDev — Claude usage, day by day')}">
  <meta name="htmx-config" content='{"scrollIntoViewOnBoost":false}'>
  <title>${escHtml(title)}</title>
  <link rel="icon" type="image/png" href="https://cdn.gaetandev.fr/gaetan/files/metaLogo.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
  <script src="https://cdn.tailwindcss.com"></script>
  <script>
    tailwind.config = {
      theme: {
        extend: {
          fontFamily: {
            sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
            mono: ['"JetBrains Mono"', '"Fira Code"', 'Menlo', 'monospace'],
          },
        },
      },
    }
  </script>
  <script src="https://unpkg.com/htmx.org@2"></script>
  <link rel="stylesheet" href="${asset('app.css')}">
  <script src="${asset('app.js')}" defer></script>
  <script src="${asset('clawd.js')}" defer></script>
  ${head}
</head>
<body class="gradient-bg" hx-boost="true">${intro ? INTRO : ''}
  <div class="fixed inset-0 overflow-hidden pointer-events-none" style="z-index:-1" aria-hidden="true">
    <div class="blob w-72 h-72 bg-teal-300 opacity-10 top-10 -right-10"></div>
    <div class="blob w-72 h-72 bg-lime-400 opacity-5 bottom-10 left-10"></div>
  </div>
  ${body}
</body>
</html>`
}
