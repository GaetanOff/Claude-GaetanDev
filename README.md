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

## Endpoints

| Route | Access | What |
|---|---|---|
| `GET /?range=today\|week\|month\|year\|all` | public | Dashboard |
| `GET /api/stats?range=…` | public | Same numbers as JSON |
| `POST /api/ingest` | `Authorization: Bearer <INGEST_TOKEN>` | claude-rpc push |
| `GET /health` | public | Liveness |

Ingestion security:
- The token must be at least 32 characters, or ingestion stays disabled (503).
- It is compared in constant time, on SHA-256 digests.
- Ten failed attempts from one address lock that address out for 15 minutes.
- Bodies are capped at 2 MB, and every field is validated. Anything unknown is dropped.

## What gets sent

`client/stats-sync.js` sends only:
- the per-day counters: tokens, estimated cost, active time, prompts, tool calls,
  sessions, lines and ships
- per-day model usage
- the hour-of-day and weekday histograms

Project names, file paths, commands and domains never leave the machine.

The server keeps history. Days from the last 3 days are overwritten on each push.
Older days are only replaced when they grew, because Claude Code prunes old
transcripts and a later rescan would otherwise erase them.

## claude-rpc side

The sync lives in claude-rpc's daemon:
- `stats-sync.js` is copied into `claude-rpc/src/`.
- `daemon.js` gets two added lines: the import, and a `syncStats(...)` call after
  each scan.

It is driven by `%APPDATA%\claude-rpc\config.json`:

```json
"statsSync": {
  "enabled": true,
  "url": "https://claude.gaetandev.fr/api/ingest",
  "token": "<same value as INGEST_TOKEN>",
  "intervalMin": 5
}
```

The daemon pushes at most once every `intervalMin`, and skips the push when the
aggregate hasn't changed. After a 401 or repeated errors it backs off for an hour.

A claude-rpc update reinstalls the package and drops the patch. Re-copy
`client/stats-sync.js` and re-add the two lines. Without the patch, push by hand
or from a scheduled task:

```bash
CLAUDE_STATS_URL=https://claude.gaetandev.fr/api/ingest CLAUDE_STATS_TOKEN=… node client/stats-sync.js
```
