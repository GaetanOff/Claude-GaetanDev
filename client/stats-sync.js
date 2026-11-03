// Pushes claude-rpc's usage aggregate to a Claude-GaetanDev server.
//
// Two ways to use it:
//   - inside the claude-rpc daemon: `syncStats(config, aggregate, { log, version })`
//     after each scan, driven by `statsSync` in claude-rpc's config.json:
//       "statsSync": { "enabled": true, "url": "https://…/api/ingest", "token": "…", "intervalMin": 5 }
//   - standalone: `node stats-sync.js` with CLAUDE_STATS_URL and CLAUDE_STATS_TOKEN
//     set; it reads ~/.claude-rpc/aggregate.json and pushes once.
//
// Every push names the machine it comes from (the computer's hostname, or
// `statsSync.machine` / CLAUDE_STATS_MACHINE to override it), so the server
// adds up several PCs instead of letting one overwrite the other.
//
// Only per-day counters, per-day model usage and the hour/weekday histograms
// leave the machine. Project names, file paths, commands and domains never do.
// Plain Node (>= 18), no dependencies, so the same file drops into claude-rpc.
import { readFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const DAY_FIELDS = [
  'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'cost', 'activeMs',
  'userMessages', 'toolCalls', 'sessions', 'linesAdded', 'linesRemoved', 'ships', 'firstTs', 'lastTs',
];
const TIMEOUT_MS = 15_000;

function pick(src, fields) {
  const out = {};
  for (const f of fields) if (typeof src?.[f] === 'number') out[f] = src[f];
  return out;
}

function histogram(buckets) {
  const out = {};
  for (const [k, b] of Object.entries(buckets || {})) {
    out[k] = {
      activeMs: b.activeMs || 0,
      userMessages: b.userMessages || 0,
      tokens: (b.inputTokens || 0) + (b.outputTokens || 0) + (b.cacheReadTokens || 0) + (b.cacheWriteTokens || 0),
    };
  }
  return out;
}

/** The name this machine reports under: the override, else the hostname. */
export function machineName(override) {
  // Letters in any script are fine ("PC-Gaëtan"); anything else becomes a dash.
  const name = String(override || hostname() || 'unknown').normalize('NFC').trim().replace(/[^\p{L}\p{N}._ -]/gu, '-').slice(0, 64);
  return name || 'unknown';
}

export function buildPayload(aggregate, version = '', machine = machineName()) {
  const days = {};
  for (const [day, bucket] of Object.entries(aggregate?.byDay || {})) {
    const models = {};
    for (const [model, m] of Object.entries(bucket.byModel || {})) {
      models[model] = { turns: m.turns || 0, tokens: m.tokens || 0, cost: m.cost || 0 };
    }
    days[day] = { ...pick(bucket, DAY_FIELDS), byModel: models };
  }
  // Still v1: `machine` is additive, and servers that predate it ignore it.
  return {
    v: 1,
    source: 'claude-rpc',
    machine,
    version,
    generatedAt: aggregate?.generatedAt || Date.now(),
    days,
    totals: {
      streak: aggregate?.streak || 0,
      longestStreak: aggregate?.longestStreak || 0,
      byHour: histogram(aggregate?.byHour),
      byWeekday: histogram(aggregate?.byWeekday),
    },
  };
}

export async function pushStats({ url, token, aggregate, version, machine }) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'User-Agent': `claude-rpc-stats-sync/${version || 'dev'}`,
    },
    body: JSON.stringify(buildPayload(aggregate, version, machineName(machine))),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* non-JSON error page */ }
  return { ok: res.ok, status: res.status, body, error: res.ok ? null : (body?.error || text.slice(0, 200)) };
}

// ─── Daemon integration ──────────────────────────────────────────────────────
// Throttled: one push per intervalMin, skipped while the aggregate hasn't
// changed, and backed off after repeated failures. Never throws.
let lastPushAt = 0;
let lastGeneratedAt = 0;
let failStreak = 0;
let skipUntil = 0;
let inFlight = false;

export async function syncStats(config, aggregate, { log = () => {}, version = '' } = {}) {
  const sync = config?.statsSync;
  if (!sync?.enabled || !sync.url || !sync.token || !aggregate || inFlight) return;
  const now = Date.now();
  const intervalMs = Math.max(60_000, (sync.intervalMin || 5) * 60_000);
  // Scans tick on the same 5-minute beat and land a few seconds early; without
  // the slack every other one would be skipped and pushes would drift to 10 min.
  if (now < skipUntil || now - lastPushAt < intervalMs - 30_000) return;
  if (aggregate.generatedAt && aggregate.generatedAt === lastGeneratedAt) return;

  inFlight = true;
  lastPushAt = now;
  try {
    const machine = machineName(sync.machine);
    const r = await pushStats({ url: sync.url, token: sync.token, aggregate, version, machine });
    if (r.ok) {
      failStreak = 0;
      lastGeneratedAt = aggregate.generatedAt || 0;
      log(`stats-sync: pushed ${r.body?.written ?? '?'} day(s) as "${machine}" to ${new URL(sync.url).host}`);
    } else {
      failStreak += 1;
      log(`stats-sync: HTTP ${r.status} ${r.error || ''}`.trim());
      // A bad token won't fix itself: stop hammering the server for an hour.
      if (r.status === 401 || r.status === 429 || failStreak >= 3) {
        skipUntil = now + 60 * 60_000;
        failStreak = 0;
      }
    }
  } catch (e) {
    failStreak += 1;
    log(`stats-sync: ${e.name === 'TimeoutError' ? 'timed out' : e.message}`);
    if (failStreak >= 3) {
      skipUntil = now + 15 * 60_000;
      failStreak = 0;
    }
  } finally {
    inFlight = false;
  }
}

// ─── Standalone CLI ──────────────────────────────────────────────────────────
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.env.CLAUDE_STATS_URL;
  const token = process.env.CLAUDE_STATS_TOKEN;
  if (!url || !token) {
    console.error('Set CLAUDE_STATS_URL (…/api/ingest) and CLAUDE_STATS_TOKEN first.');
    process.exit(2);
  }
  const path = process.env.CLAUDE_RPC_AGGREGATE || join(homedir(), '.claude-rpc', 'aggregate.json');
  const aggregate = JSON.parse(readFileSync(path, 'utf8'));
  const r = await pushStats({ url, token, aggregate, version: 'cli', machine: process.env.CLAUDE_STATS_MACHINE });
  console.log(r.ok ? `Pushed: ${JSON.stringify(r.body)}` : `Failed: HTTP ${r.status} ${r.error}`);
  process.exit(r.ok ? 0 : 1);
}
