# Claude-GaetanDev

Public Claude usage stats for gaetandev.fr: today, this week, this month, this
year and all time. [claude-rpc](https://www.npmjs.com/package/claude-rpc) pushes
its usage aggregate here; anyone can read the dashboard, only a token holder can write.

Same stack and design system as SSH-GaetanDev: Bun, Elysia, SQLite, server-rendered
HTML with Tailwind and htmx.

## Run

```bash
cp .env.example .env        # then set INGEST_TOKEN (bun run token)
bun install
bun run dev                 # http://localhost:3002
```

Docker: `docker compose up -d --build` (port 7858 → 3002, data in the `claude_data` volume).

The Clawd mascot shows the page's state:
- working while Claude is in use;
- asleep when it isn't, and on empty periods;
- alert on error pages;
- typing in the loader, on each full page load (in-site navigation stays instant).

The GIFs and their still frames, used when the visitor asks for reduced motion,
come from `python scripts/clawd.py src/public` (needs Pillow).

`src/public/clawd.js` brings him to life, drawn on canvas from the same pixels:
- He wanders along the bottom of the screen and watches the pointer. He falls
  asleep after 20 s without input. While Claude is in use he wears his hard hat
  and runs about with his hammer.
- Clicking him gets a reaction. Ten clicks in a row and he storms off, then
  comes back sulking.
- He can be picked up and thrown, with the mouse or a finger. He bounces off
  the sides of the window and lands on the floor or on a card. A hard throw or
  a long fall leaves him dizzy.
- After a scroll he may hop onto a card and sit on its edge, legs dangling,
  and ride along as the page moves. Hovering a chart mark sends him running
  over to look at it.
- When the auto-refresh brings a bigger all-time total, he throws a party:
  hops, tokens raining on him, and a "+1.2M tokens!" label.
- Clicking any other Clawd (header, empty states, error pages) opens Token run:
  jump the bugs, grab the tokens. The best score stays in the visitor's browser.

Visitors who ask for reduced motion don't get the walking Clawd. The game is
still there.

## Endpoints

| Route | Access | What |
|---|---|---|
| `GET /?range=day\|week\|month\|year\|all&date=YYYY-MM-DD` | public | Dashboard for the period containing `date` (default today) |
| `GET /api/stats?range=…&date=…` | public | Same numbers as JSON |
| `POST /api/ingest` | `Authorization: Bearer <INGEST_TOKEN>` | claude-rpc push |
| `GET /health` | public | Liveness |

Ingestion security:
- The token must be at least 32 characters, or ingestion stays disabled (503).
- It is compared in constant time, on SHA-256 digests.
- Ten failed attempts from one address lock that address out for 15 minutes.
- Bodies are capped at 2 MB, and every field is validated. Anything unknown is dropped.

## What gets sent

`client/stats-sync.js` sends only:
- the machine's name
- the per-day counters: tokens, estimated cost, active time, prompts, tool calls,
  sessions, lines and ships
- per-day model usage
- the hour-of-day and weekday histograms

Project names, file paths, commands and domains never leave the machine.

**Several PCs.** Each push names its machine: the computer's hostname, unless
`statsSync.machine` overrides it. Every machine owns its own rows, and the
dashboard adds them up. Usage from a PC that syncs days later still lands on
the right days. Machine names are only used for storage: neither the page nor
`/api/stats` shows them.

When the server is upgraded from the single-machine schema, the old rows are
kept without a machine name. The first machine to push afterwards takes them
over. Let the original PC push first, which it does within minutes of the
redeploy.

The server keeps history. Days from the last 3 days are overwritten on each push.
Older days are only replaced when they grew, because Claude Code prunes old
transcripts and a later rescan would otherwise erase them.

## claude-rpc side

The sync lives in claude-rpc's daemon. The patched fork
[GaetanOff/claude-rpc](https://github.com/GaetanOff/claude-rpc) carries it:
- `src/stats-sync.js`, a copy of `client/stats-sync.js`
- two lines in `src/daemon.js`: the import, and a `syncStats(...)` call after each scan
- auto-update turned off by default, since an npm release would overwrite the patches

### Install on another PC

```bash
npm install -g git+https://github.com/GaetanOff/claude-rpc.git
claude-rpc setup
```

Then add `statsSync` to `%APPDATA%\claude-rpc\config.json`, with the same token
as the server, and restart with `claude-rpc restart`.

Claude Code deletes transcripts after 30 days by default. To keep more history
on that PC, add `"cleanupPeriodDays": 365` to `~/.claude/settings.json`.

### Configuration

The sync is driven by `%APPDATA%\claude-rpc\config.json`:

```json
"statsSync": {
  "enabled": true,
  "url": "https://claude.gaetandev.fr/api/ingest",
  "token": "<same value as INGEST_TOKEN>",
  "intervalMin": 5,
  "machine": "optional — defaults to the hostname"
}
```

The daemon pushes at most once every `intervalMin`, and skips the push when the
aggregate hasn't changed. After a 401 or repeated errors it backs off for an hour.

With the patch missing, for example after an upstream npm install, push by hand
or from a scheduled task:

```bash
CLAUDE_STATS_URL=https://claude.gaetandev.fr/api/ingest CLAUDE_STATS_TOKEN=… node client/stats-sync.js
```
