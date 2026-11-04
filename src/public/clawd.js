// Clawd comes alive.
// - He wanders along the bottom of the screen, watches the pointer, and dozes
//   off when nobody moves. While Claude is in use he wears his hard hat and
//   runs about with his hammer.
// - Clicking him gets a reaction. Ten clicks in a row and he storms off.
// - Clicking any other Clawd on the page opens Token run, a little game.
// He is drawn on canvas from the same pixel layout as scripts/clawd.py.
(() => {
  'use strict'

  const root = document.documentElement
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

  /* ─── Pixel art ──────────────────────────────────────────────────────── */
  const C = {
    body: '#dd876c', shade: '#b86850', eye: '#121212', hat: '#fbc02d', hatD: '#f9a825',
    handle: '#795548', metal: '#aaaaaa', metalD: '#787878', red: '#ff5252', white: '#ffffff',
    spark: '#ffeb78', z: '#96aaff', angry: '#e0533c', angryD: '#a93a28', blush: '#ff8a80', steam: '#cbd5e1',
  }

  /** Clawd in the 32x32 grid of scripts/clawd.py: body at x 7..20, y 13..20, feet on y 23. */
  function drawClawd(ctx, ox, oy, s) {
    const R = (x0, y0, x1, y1, c) => { ctx.fillStyle = c; ctx.fillRect(ox + x0, oy + y0, x1 - x0 + 1, y1 - y0 + 1) }
    const P = (x, y, c) => R(x, y, x, y, c)
    const dy = s.hop || 0
    const sq = s.squish || 0
    const body = s.angry ? C.angry : C.body
    R(7, 13 + dy + sq, 20, 20 + dy, body)
    R(7, 20 + dy, 20, 20 + dy, s.angry ? C.angryD : C.shade)
    const [la, ra] = s.arms || [0, 0]
    R(5, 16 + dy + la, 6, 17 + dy + la, body)
    R(21, 16 + dy + ra, 22, 17 + dy + ra, body)

    const ey = 15 + dy + sq
    const [lx, ly] = s.look || [0, 0]
    for (const x of [10, 16]) {
      switch (s.eyes || 'open') {
        case 'open': R(x + lx, ey + ly, x + 1 + lx, ey + 1 + ly, C.eye); break
        case 'wide': R(x + lx, ey - 1 + ly, x + 1 + lx, ey + 1 + ly, C.eye); break
        case 'closed': R(x, ey + 1, x + 1, ey + 1, C.eye); break
        case 'flat': R(x - 1, ey + 1, x + 2, ey + 1, C.eye); break
        case 'down': R(x + 1, ey + 1, x + 2, ey + 2, C.eye); break
        case 'happy': P(x - 1, ey + 1, C.eye); R(x, ey, x + 1, ey, C.eye); P(x + 2, ey + 1, C.eye); break
        case 'angry': R(x, ey + 1, x + 1, ey + 1, C.eye); P(x === 10 ? x + 1 : x, ey, C.eye); break
        case 'x':
          for (const [a, b] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]) P(x + (x === 10 ? 1 : 0) + a, ey + 1 + b, C.eye)
          break
      }
    }
    if (s.brows) { // slanting down toward the middle
      R(9, ey - 2, 10, ey - 2, C.eye); R(11, ey - 1, 12, ey - 1, C.eye)
      R(17, ey - 2, 18, ey - 2, C.eye); R(15, ey - 1, 16, ey - 1, C.eye)
    }
    if (s.blush) { R(8, ey + 2, 9, ey + 2, C.blush); R(18, ey + 2, 19, ey + 2, C.blush) }

    const legs = s.legs || 'stand'
    if (legs !== 'none') {
      [8, 11, 16, 19].forEach((x, i) => {
        const up = (legs === 'a' && i % 2) || (legs === 'b' && !(i % 2)) ? 1 : 0
        R(x, 21 + dy, x, 23 + dy - up, body)
      })
    }

    if (s.hat) {
      const hy = dy + sq
      R(6, 12 + hy, 21, 12 + hy, C.hatD)
      R(8, 9 + hy, 19, 11 + hy, C.hat)
      R(10, 8 + hy, 17, 8 + hy, C.hat)
      R(13, 8 + hy, 14, 11 + hy, C.hatD)
    }
    if (s.hammer === 'up') {
      for (const [x, y] of [[23, 15], [24, 14], [24, 13], [25, 12], [25, 11]]) P(x, y + dy, C.handle)
      R(23, 8 + dy, 27, 10 + dy, C.metal); R(23, 10 + dy, 27, 10 + dy, C.metalD)
    } else if (s.hammer === 'mid') {
      for (const [x, y] of [[23, 16], [24, 15], [25, 15], [26, 14]]) P(x, y + dy, C.handle)
      R(26, 11 + dy, 28, 15 + dy, C.metal); R(28, 11 + dy, 28, 15 + dy, C.metalD)
    } else if (s.hammer === 'down') {
      for (const [x, y] of [[23, 17], [24, 17], [25, 17], [26, 17]]) P(x, y + dy, C.handle)
      R(26, 16 + dy, 29, 19 + dy, C.metal); R(26, 19 + dy, 29, 19 + dy, C.metalD)
    }
    if (s.spark) for (const [x, y] of [[25, 21], [24, 23], [30, 21], [31, 23], [27, 14]]) P(x, y, C.spark)
  }

  /** Draws rows of characters, one pixel each; '.' is transparent. */
  function glyph(ctx, rows, x, y, colors) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = colors[row[i]]
        if (!c) continue
        ctx.fillStyle = c
        ctx.fillRect(x + i, y + j, 1, 1)
      }
    })
  }

  const ZBIG = ['XXXX', '..X.', '.X..', 'XXXX']
  const ZSMALL = ['XXX', '.X.', 'XXX']
  const HEART = ['.X.X.', 'XXXXX', 'XXXXX', '.XXX.', '..X..']
  const BUBBLE = {
    '!': ['...R...', '...R...', '...R...', '...R...', '.......', '...R...'],
    '?': ['..KKK..', '....K..', '...K...', '...K...', '.......', '...K...'],
    '…': ['.......', '.......', '.......', '.K.K.K.', '.......', '.......'],
  }

  /** The extras around Clawd's head, in the same grid; `dy` follows his hops. */
  function drawFx(ctx, ox, oy, fx, dy) {
    const [kind, a] = fx
    if (kind === 'zz') {
      glyph(ctx, ZBIG, ox + 21 + Math.floor(a / 3), oy + 10 - a, { X: C.z })
      if (a >= 4) glyph(ctx, ZSMALL, ox + 26, oy + 7 - (a - 4), { X: C.z })
    } else if (kind === 'bubble') {
      const x = ox + 21, y = oy + 2 + dy
      ctx.fillStyle = C.white
      ctx.fillRect(x + 1, y, 5, 1); ctx.fillRect(x, y + 1, 7, 6); ctx.fillRect(x + 1, y + 7, 5, 1)
      ctx.fillRect(x + 1, y + 8, 1, 1); ctx.fillRect(x, y + 9, 1, 1)
      glyph(ctx, BUBBLE[a], x, y + 1, { R: C.red, K: C.eye })
    } else if (kind === 'heart') {
      ctx.globalAlpha = Math.max(0, 1 - a / 9)
      glyph(ctx, HEART, ox + 12, oy + 6 + dy - Math.round(a), { X: C.red })
      ctx.globalAlpha = 1
    } else if (kind === 'steam') {
      const k = a % 4
      ctx.fillStyle = C.steam
      ctx.globalAlpha = 1 - k / 4
      for (const x of [7, 19]) {
        ctx.fillRect(ox + x, oy + 10 + dy - k, 2, 2)
        ctx.fillRect(ox + x + (k % 2 ? 2 : -1), oy + 8 + dy - k, 1, 1)
      }
      ctx.globalAlpha = 1
    }
  }

  /* ─── Pointer and activity ───────────────────────────────────────────── */
  let lastInput = performance.now()
  let mouse = null
  const touch = () => { lastInput = performance.now() }
  document.addEventListener('pointermove', e => { mouse = { x: e.clientX, y: e.clientY, at: performance.now() }; touch() }, { passive: true })
  document.addEventListener('pointerdown', e => { mouse = { x: e.clientX, y: e.clientY, at: performance.now() }; touch() }, { passive: true })
  for (const type of ['keydown', 'scroll', 'wheel', 'touchstart']) document.addEventListener(type, touch, { passive: true })

  const isLive = () => document.getElementById('page')?.dataset.live === '1'

  /* ─── Token run, the game ────────────────────────────────────────────── */
  const W = 240, H = 96, GROUND = 84
  const GRAV = 850, JUMP = 270
  const BEST_KEY = 'clawd-token-run-best'
  const BUG = [
    ['.k....k.', '..kppk..', '.pepped.', 'pppppppd', '.pppppd.', 'k.k..k.k'],
    ['.k....k.', '..kppk..', '.pepped.', 'pppppppd', '.pppppd.', '.k.kk.k.'],
  ]
  const BUG_COLORS = { p: '#a78bfa', d: '#7c3aed', e: '#ff5252', k: '#1f1534' }
  const FLIER = [
    ['ww.....ww', '.wwbbbww.', '..bebeb..', '...bbb...', '....b....'],
    ['.........', '..bbbbb..', '.wbebebw.', 'ww.bbb.ww', '....b....'],
  ]
  const FLIER_COLORS = { b: '#f472b6', e: '#1f1534', w: '#e5e7eb' }
  const TOKEN = ['..y..', '.yYy.', 'yYWYy', '.yYy.', '..y..']
  const TOKEN_COLORS = { y: '#f59e0b', Y: '#fbbf24', W: '#fef3c7' }

  const readBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 } }
  const saveBest = n => { try { localStorage.setItem(BEST_KEY, String(n)) } catch { /* private mode */ } }

  const game = { open: false }

  function buildGame() {
    const el = document.createElement('div')
    el.id = 'clawd-game'
    el.innerHTML = `
      <div class="cg-panel" role="dialog" aria-modal="true" aria-labelledby="cg-title" tabindex="-1">
        <div class="cg-head">
          <div>
            <p class="cg-title" id="cg-title">Token run</p>
            <p class="cg-hud"><span>Score <b data-score>0</b></span><span>Tokens <b data-tokens>0</b></span><span>Best <b data-best>0</b></span></p>
          </div>
          <button type="button" class="cg-close" aria-label="Close the game">&times;</button>
        </div>
        <div class="cg-stage">
          <canvas width="${W}" height="${H}"></canvas>
          <div class="cg-msg"><strong></strong><span></span></div>
        </div>
        <p class="cg-help">Space, ↑ or tap to jump · hold for a higher jump · Esc to close</p>
      </div>`
    game.el = el
    game.panel = el.querySelector('.cg-panel')
    game.ctx = el.querySelector('canvas').getContext('2d')
    game.close = el.querySelector('.cg-close')
    game.msg = el.querySelector('.cg-msg')
    game.hud = { score: el.querySelector('[data-score]'), tokens: el.querySelector('[data-tokens]'), best: el.querySelector('[data-best]') }
    game.stars = Array.from({ length: 46 }, () => ({
      x: Math.random() * W, y: Math.floor(Math.random() * (GROUND - 8)), k: Math.random() < 0.6 ? 0.08 : 0.25,
      c: Math.random() < 0.6 ? '#334155' : '#64748b',
    }))
    const sky = game.ctx.createLinearGradient(0, 0, 0, GROUND)
    sky.addColorStop(0, '#0b1120'); sky.addColorStop(1, '#123c3f')
    game.sky = sky

    game.close.addEventListener('click', closeGame)
    el.addEventListener('pointerdown', e => { if (e.target === el) closeGame() })
    const stage = el.querySelector('.cg-stage')
    stage.addEventListener('pointerdown', e => { e.preventDefault(); press() })
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) stage.addEventListener(type, release)
  }

  function message(title, text) {
    game.msg.hidden = !title
    game.msg.firstElementChild.textContent = title || ''
    game.msg.lastElementChild.textContent = text || ''
  }

  function reset() {
    Object.assign(game, {
      dist: 0, time: 0, speed: 100, tokens: 0, score: 0, objs: [], sparks: [], next: 150,
      y: 0, vy: 0, holding: false, shown: {},
    })
  }

  function openGame() {
    if (game.open) return
    if (!game.el) buildGame()
    game.opener = document.activeElement
    game.best = readBest()
    reset()
    game.state = 'ready'
    message('Token run', 'Jump the bugs, grab the tokens. Space, ↑ or tap to start.')
    document.body.append(game.el)
    root.classList.add('game-open')
    game.open = true
    game.panel.focus({ preventScroll: true })
    game.last = performance.now()
    hud()
    requestAnimationFrame(gameFrame)
  }

  function closeGame() {
    if (!game.open) return
    game.open = false
    game.el.remove()
    root.classList.remove('game-open')
    if (game.opener?.isConnected) game.opener.focus({ preventScroll: true })
  }

  function press() {
    const now = performance.now()
    if (game.state === 'over') {
      if (now - game.overAt < 450) return
      reset()
    }
    if (game.state !== 'run') { game.state = 'run'; message() }
    game.holding = true
    if (game.y === 0) game.vy = JUMP
  }

  function release() { game.holding = false }

  function spawn() {
    const x = W + 24
    const r = Math.random()
    let len
    if (game.time > 18 && r < 0.2) {
      game.objs.push({ kind: 'flier', x, y: GROUND - 21, w: 9, h: 5 })
      len = 9
    } else if (r < 0.45) {
      const y = Math.random() < 0.5 ? GROUND - 8 : GROUND - 36
      for (let i = 0; i < 3; i++) game.objs.push({ kind: 'token', x: x + i * 12, y, w: 5, h: 5 })
      len = 29
    } else {
      const two = game.time > 10 && Math.random() < 0.3
      game.objs.push({ kind: 'bug', x, y: GROUND - 6, w: 8, h: 6 })
      if (two) game.objs.push({ kind: 'bug', x: x + 9, y: GROUND - 6, w: 8, h: 6 })
      len = two ? 17 : 8
      if (Math.random() < 0.5) { // an arc of tokens for jumping over it
        const mid = x + len / 2 - 2
        for (const [dx, y] of [[-14, GROUND - 26], [0, GROUND - 38], [14, GROUND - 26]]) game.objs.push({ kind: 'token', x: mid + dx, y, w: 5, h: 5 })
      }
    }
    const air = (2 * JUMP / GRAV) * game.speed
    game.next = game.dist + len + air + 28 + Math.random() * game.speed * 0.9
  }

  const playerBox = () => ({ x: 25, y: GROUND - 10 - Math.round(game.y), w: 12, h: 10 })
  function hitBox(o) {
    if (o.kind === 'token') return { x: o.x - 1, y: o.y - 1, w: 7, h: 7 }
    return { x: o.x + 1, y: o.y + 1, w: o.w - 2, h: o.h - 1 }
  }
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

  function stepGame(dt) {
    game.time += dt
    game.speed = Math.min(230, 100 + game.time * 4)
    const dx = game.speed * dt
    game.dist += dx

    const grav = !game.holding && game.vy > 0 ? GRAV * 2.4 : GRAV
    game.vy -= grav * dt
    game.y += game.vy * dt
    if (game.y <= 0) { game.y = 0; game.vy = 0 }

    if (game.dist >= game.next) spawn()
    for (const o of game.objs) o.x -= o.kind === 'flier' ? dx * 1.15 : dx

    const me = playerBox()
    for (const o of game.objs) {
      if (o.gone || !overlap(me, hitBox(o))) continue
      if (o.kind === 'token') {
        o.gone = true
        game.tokens++
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2
          game.sparks.push({ x: o.x + 2, y: o.y + 2, vx: Math.cos(a) * 40 - dx * 20, vy: Math.sin(a) * 40, life: 0.35 })
        }
      } else {
        gameOver()
        break
      }
    }
    game.objs = game.objs.filter(o => !o.gone && o.x > -14)
    for (const s of game.sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt }
    game.sparks = game.sparks.filter(s => s.life > 0)
    game.score = Math.floor(game.dist / 10) + game.tokens * 10
  }

  function gameOver() {
    game.state = 'over'
    game.overAt = performance.now()
    game.holding = false
    const record = game.score > game.best
    if (record) { game.best = game.score; saveBest(game.best) }
    message(record ? 'New best!' : 'Bugged out!', `${game.score} points · ${game.tokens} token${game.tokens === 1 ? '' : 's'} · tap or Space to go again`)
  }

  function hud() {
    for (const k of ['score', 'tokens', 'best']) {
      const v = String(game[k])
      if (game.shown[k] !== v) { game.shown[k] = v; game.hud[k].textContent = v }
    }
  }

  function renderGame(now) {
    const ctx = game.ctx
    ctx.fillStyle = game.sky
    ctx.fillRect(0, 0, W, GROUND)
    for (const s of game.stars) {
      ctx.fillStyle = s.c
      ctx.fillRect(Math.round((((s.x - game.dist * s.k) % W) + W) % W), s.y, 1, 1)
    }
    ctx.fillStyle = '#0a1628'
    ctx.fillRect(0, GROUND, W, H - GROUND)
    ctx.fillStyle = '#22c55e'
    ctx.fillRect(0, GROUND, W, 1)
    ctx.fillStyle = '#1e3a4c'
    for (let x = -(game.dist % 16); x < W; x += 16) ctx.fillRect(Math.round(x), GROUND + 4, 6, 1)
    for (let x = -((game.dist * 0.8 + 8) % 22); x < W; x += 22) ctx.fillRect(Math.round(x), GROUND + 8, 3, 1)

    const wing = Math.floor(now / 90) % 2
    const step = Math.floor(now / 140) % 2
    for (const o of game.objs) {
      const x = Math.round(o.x)
      if (o.kind === 'bug') glyph(ctx, BUG[step], x, o.y, BUG_COLORS)
      else if (o.kind === 'flier') glyph(ctx, FLIER[wing], x, o.y, FLIER_COLORS)
      else glyph(ctx, TOKEN, x, o.y + Math.round(Math.sin(now / 220 + o.x * 0.15)), TOKEN_COLORS)
    }
    ctx.fillStyle = TOKEN_COLORS.W
    for (const s of game.sparks) ctx.fillRect(Math.round(s.x), Math.round(s.y), 1, 1)

    const air = game.y > 0
    const s = { hat: true, look: [1, 0], legs: 'stand', arms: [0, 0] }
    if (game.state === 'run') {
      s.legs = air ? 'stand' : Math.floor(game.dist / 7) % 2 ? 'a' : 'b'
      if (air) s.arms = [-2, -2]
    } else if (game.state === 'over') {
      s.eyes = 'x'; s.look = [0, 0]
    } else if (now % 3600 < 140) {
      s.eyes = 'closed'
    }
    drawClawd(ctx, 17, GROUND - 24 - Math.round(game.y), s)
  }

  function gameFrame(now) {
    if (!game.open) return
    const dt = Math.min(1 / 30, Math.max(0, (now - game.last) / 1000))
    game.last = now
    if (game.state === 'run') stepGame(dt)
    renderGame(now)
    hud()
    requestAnimationFrame(gameFrame)
  }

  const JUMP_KEYS = new Set([' ', 'Spacebar', 'ArrowUp', 'w', 'W', 'z', 'Z'])
  document.addEventListener('keydown', e => {
    if (!game.open) return
    if (e.key === 'Escape') { e.preventDefault(); closeGame(); return }
    if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === game.close ? game.panel : game.close).focus(); return }
    if (e.target === game.close && (e.key === 'Enter' || e.key === ' ')) return
    if (JUMP_KEYS.has(e.key)) { e.preventDefault(); if (!e.repeat) press() }
  })
  document.addEventListener('keyup', e => { if (game.open && JUMP_KEYS.has(e.key)) release() })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.open && game.state === 'run') {
      game.state = 'paused'
      game.holding = false
      message('Paused', 'Tap or press Space to carry on.')
    }
  })

  // Any Clawd on the page opens the game, except the loader's. Capture phase,
  // so the header's link (and htmx's boost on it) never sees the click.
  document.addEventListener('click', e => {
    const c = e.target.closest?.('.clawd')
    if (!c || c.closest('#intro')) return
    e.preventDefault()
    e.stopPropagation()
    openGame()
  }, true)

  /* ─── The pet ────────────────────────────────────────────────────────── */
  // Not for visitors who asked for reduced motion: walking about is all he does.
  if (reducedMotion) {
    wireHistory()
    return
  }

  const CW = 34, CH = 28 // canvas, in sprite pixels: body at x 10..23, feet on the bottom row
  const OX = 3, OY = 4
  const SLEEP_MS = 20_000
  const REACTIONS = ['heart', 'happy', 'spin', 'surprised', 'blush', 'question', 'annoyed', 'grumpy', 'fuming', 'rage']

  const pet = {
    el: document.createElement('div'),
    x: 0, w: 0, dir: 1, state: 'walk', t: 0, dur: 0, target: 0,
    react: null, annoy: 0, lastClick: 0, key: '', blinkAt: performance.now() + 3000,
  }
  pet.el.id = 'clawd-pet'
  pet.el.setAttribute('aria-hidden', 'true')
  pet.el.innerHTML = `<canvas width="${CW}" height="${CH}"></canvas><button type="button" tabindex="-1"></button>`
  const pctx = pet.el.querySelector('canvas').getContext('2d')
  pet.el.querySelector('button').addEventListener('click', onPetClick)

  const maxX = () => Math.max(0, innerWidth - pet.w)
  const center = () => pet.x + pet.w / 2

  function go(state, dur = 0) { pet.state = state; pet.t = 0; pet.dur = dur }

  function pickTarget() {
    let tx = pet.x
    for (let i = 0; i < 6 && Math.abs(tx - pet.x) < Math.min(160, maxX() / 3); i++) tx = Math.random() * maxX()
    pet.target = tx
  }

  function faceMouse(now) {
    if (mouse && now - mouse.at < 4000 && Math.abs(mouse.x - center()) > 20) pet.dir = mouse.x > center() ? 1 : -1
  }

  function onPetClick(e) {
    e.preventDefault()
    e.stopPropagation()
    const now = performance.now()
    lastInput = now
    if (pet.state === 'storm' || pet.state === 'away' || pet.react?.kind === 'rage') return
    if (now - pet.lastClick > 4000) pet.annoy = 0
    pet.lastClick = now
    pet.annoy++
    if (pet.state === 'sleep') go('idle', 2)
    faceMouse(now)
    const kind = REACTIONS[Math.min(pet.annoy, REACTIONS.length) - 1]
    pet.react = { kind, t: 0, dur: kind === 'rage' ? 1.6 : 0.9 }
    if (kind === 'rage') pet.annoy = 0
  }

  function stepPet(dt, now) {
    const live = isLive()
    pet.t += dt
    if (pet.react) {
      pet.react.t += dt
      if (pet.react.t < pet.react.dur) return
      const kind = pet.react.kind
      pet.react = null
      if (kind === 'rage') {
        pet.dir = mouse && mouse.x > center() ? -1 : 1
        go('storm')
      }
      return
    }
    const idle = now - lastInput
    if (idle > SLEEP_MS && !['sleep', 'storm', 'away'].includes(pet.state)) go('sleep')
    if (pet.state === 'sleep' && idle < 300) go('wake', 0.6)

    switch (pet.state) {
      case 'walk':
      case 'sulk': {
        const speed = pet.state === 'sulk' ? 22 : live ? 100 : 34
        const d = pet.target - pet.x
        pet.dir = d >= 0 ? 1 : -1
        pet.x += Math.sign(d) * Math.min(Math.abs(d), speed * dt)
        if (Math.abs(pet.target - pet.x) < 0.5) {
          if (live && Math.random() < 0.6) go('hammer', 1.4 + Math.random() * 1.4)
          else go('idle', 1.5 + Math.random() * 3.5)
        }
        break
      }
      case 'idle':
        faceMouse(now)
        if (pet.t > pet.dur) { pickTarget(); go('walk') }
        break
      case 'hammer':
      case 'wake':
        if (pet.t > pet.dur) go('idle', 1 + Math.random())
        break
      case 'storm':
        pet.x += pet.dir * 170 * dt
        if (pet.x < -pet.w - 10 || pet.x > innerWidth + 10) go('away', 6)
        break
      case 'away':
        if (pet.t > pet.dur) {
          // Comes back from the other side, sulking.
          const fromLeft = pet.x > innerWidth / 2
          pet.x = fromLeft ? -pet.w : innerWidth
          pet.target = fromLeft ? Math.random() * maxX() * 0.4 : maxX() * (0.6 + Math.random() * 0.4)
          go('sulk')
        }
        break
    }
  }

  function look(now) {
    if (!mouse || now - mouse.at > 4000) return [0, 0]
    const dx = mouse.x - center()
    const lx = Math.abs(dx) < 40 ? 0 : Math.sign(dx) * pet.dir
    return [lx, mouse.y < innerHeight - pet.w ? -1 : 0]
  }

  /** What to draw this frame: Clawd's pose, the extras and which way he faces. */
  function pose(now) {
    const live = isLive()
    const t = pet.t
    const s = { look: look(now) }
    const fx = []
    let dir = pet.dir
    let shake = 0
    const working = live && ['walk', 'idle', 'hammer'].includes(pet.state)
    if (working) { s.hat = true; s.hammer = 'up'; s.arms = [0, -2] }

    switch (pet.state) {
      case 'walk':
      case 'sulk':
      case 'storm': {
        const fast = pet.state === 'storm' || live
        const ph = Math.floor(t * (pet.state === 'storm' ? 14 : fast ? 10 : 6)) % 2
        s.legs = ph ? 'a' : 'b'
        if (fast && ph) s.hop = -1
        if (pet.state === 'sulk') { s.eyes = 'down'; s.look = [0, 0] }
        if (pet.state === 'storm') { s.angry = true; s.brows = true; s.eyes = 'angry'; fx.push(['steam', Math.floor(t * 10)]) }
        break
      }
      case 'hammer': {
        const f = ['up', 'up', 'mid', 'down', 'down', 'mid'][Math.floor(t * 9) % 6]
        s.hammer = f
        s.arms = [0, f === 'up' ? -2 : f === 'mid' ? -1 : 0]
        s.squish = f === 'down' ? 1 : 0
        s.spark = f === 'down' && Math.floor(t * 9) % 6 === 3
        s.look = [1, 1]
        break
      }
      case 'sleep': {
        const i = Math.floor(t * 4.5) % 8
        s.eyes = 'closed'
        s.squish = i >= 2 && i <= 5 ? 1 : 0
        fx.push(['zz', i])
        break
      }
      case 'wake':
        s.eyes = 'wide'
        s.hop = t < 0.2 ? -3 : t < 0.35 ? -1 : 0
        fx.push(['bubble', '!'])
        break
      case 'away':
        return { hidden: true }
    }

    if (pet.react) {
      const { kind, t: rt } = pet.react
      const hop = (h, d = 0.4) => (rt < d ? -Math.round(Math.sin((rt / d) * Math.PI) * h) : 0)
      Object.assign(s, { hat: s.hat, hammer: undefined, arms: [0, 0], legs: 'stand', squish: 0, spark: false })
      switch (kind) {
        case 'heart': s.eyes = 'happy'; s.hop = hop(3); fx.push(['heart', rt * 9]); break
        case 'happy': s.eyes = 'happy'; s.arms = [-2, -2]; s.hop = rt < 0.8 ? -Math.round(Math.abs(Math.sin(rt * 2 * Math.PI / 0.4)) * 2) : 0; break
        case 'spin': s.eyes = 'happy'; s.hop = hop(2, 0.6); dir = Math.floor(rt / 0.12) % 2 ? -pet.dir : pet.dir; break
        case 'surprised': s.eyes = 'wide'; s.arms = [-2, -2]; s.hop = hop(4, 0.3); fx.push(['bubble', '!']); break
        case 'blush': s.eyes = 'happy'; s.blush = true; fx.push(['heart', rt * 7]); break
        case 'question': s.look = [0, -1]; s.hop = hop(1, 0.25); fx.push(['bubble', '?']); break
        case 'annoyed': s.eyes = 'flat'; fx.push(['bubble', '…']); break
        case 'grumpy': s.eyes = 'angry'; s.brows = true; shake = Math.floor(rt / 0.06) % 2 ? 1 : -1; break
        case 'fuming':
          s.eyes = 'angry'; s.brows = true; s.angry = Math.floor(rt / 0.15) % 2 === 0
          shake = Math.floor(rt / 0.05) % 2 ? 1 : -1; fx.push(['steam', Math.floor(rt * 10)])
          break
        case 'rage':
          s.eyes = 'angry'; s.brows = true; s.angry = true; s.arms = [-3, -3]
          s.hop = Math.floor(rt * 8) % 2 ? -2 : 0; shake = Math.floor(rt / 0.05) % 2 ? 1 : -1
          fx.push(['steam', Math.floor(rt * 12)])
          break
      }
    } else if (s.eyes === undefined || s.eyes === 'open') {
      if (now > pet.blinkAt + 140) pet.blinkAt = now + 2500 + Math.random() * 3500
      else if (now > pet.blinkAt) s.eyes = 'closed'
    }
    return { s, fx, mirror: dir < 0, shake }
  }

  function render(p) {
    const key = JSON.stringify(p)
    if (key === pet.key) return
    pet.key = key
    pctx.clearRect(0, 0, CW, CH)
    if (p.hidden) return
    pctx.save()
    if (p.mirror) pctx.setTransform(-1, 0, 0, 1, CW, 0)
    drawClawd(pctx, OX + p.shake, OY, p.s)
    pctx.restore()
    for (const f of p.fx) drawFx(pctx, OX, OY, f, p.s.hop || 0)
  }

  let last = performance.now()
  let entered = false
  function frame(now) {
    requestAnimationFrame(frame)
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
    last = now
    if (!pet.el.isConnected) document.body.append(pet.el)
    if (root.classList.contains('intro') || game.open) return
    if (!pet.w) pet.w = pet.el.offsetWidth
    if (!entered) {
      // Walks in from the left once the loader is gone.
      entered = true
      pet.x = -pet.w
      pet.target = Math.min(maxX(), 80 + Math.random() * Math.max(0, maxX() * 0.5))
      go('walk')
    }
    stepPet(dt, now)
    render(pose(now))
    pet.el.style.transform = `translate3d(${Math.round(pet.x)}px,0,0)`
  }

  addEventListener('resize', () => {
    pet.w = pet.el.offsetWidth
    if (['walk', 'idle', 'hammer', 'sleep', 'wake'].includes(pet.state)) {
      pet.x = Math.min(pet.x, maxX())
      pet.target = Math.min(pet.target, maxX())
    }
  })

  wireHistory(pet.el)
  requestAnimationFrame(frame)

  /* ─── htmx history ───────────────────────────────────────────────────── */
  // Boosted navigation snapshots <body> for the back button. Keep Clawd and the
  // game out of it, or a dead copy of them would come back with the page.
  function wireHistory(petEl) {
    document.addEventListener('htmx:beforeHistorySave', () => {
      closeGame()
      petEl?.remove()
    })
    document.addEventListener('htmx:historyRestore', () => {
      for (const n of document.querySelectorAll('#clawd-pet, #clawd-game')) if (n !== petEl) n.remove()
      if (game.open) closeGame()
    })
  }
})()
