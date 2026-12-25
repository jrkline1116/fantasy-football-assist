#!/usr/bin/env node
// Measures how long after a play each public live feed shows it, for Points to Win.
//   node scripts/measure-live-speed.mjs [minutes]     (default 200)
// ESPN stamps each play with the real time it happened ("wallclock"). For each new play:
//   play feed  = when we first saw the play       - wallclock
//   box score  = when a named player's stats next changed - wallclock
//   Sleeper    = when that player's Sleeper stats next changed - wallclock
// Results print as they arrive, with a summary at the end and in live-speed.json.
// Private league matchup scores (ESPN, Yahoo) need a login and are not measured here.
import { writeFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';
const POLL_MS = 10_000;
const MATCH_WINDOW_MS = 10 * 60_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/ (jr|sr|ii|iii|iv)$/, '').trim();

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'cache-control': 'no-cache' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

export function readPlays(summary) {
  const drives = [...(summary.drives?.previous ?? []), ...(summary.drives?.current ? [summary.drives.current] : [])];
  const byId = new Map();
  for (const d of drives) for (const p of d.plays ?? []) {
    if (p.wallclock) byId.set(String(p.id), { id: String(p.id), text: p.text ?? '', at: Date.parse(p.wallclock) });
  }
  return [...byId.values()];
}

// Offense only: one string of all stats per player, so any change is visible.
export function readBox(summary) {
  const out = new Map();
  for (const team of summary.boxscore?.players ?? []) for (const cat of team.statistics ?? []) {
    if (!['passing', 'rushing', 'receiving'].includes(cat.name)) continue;
    for (const a of cat.athletes ?? []) {
      const name = a.athlete?.displayName;
      if (name) out.set(name, `${out.get(name) ?? ''}|${cat.name}:${(a.stats ?? []).join(',')}`);
    }
  }
  return out;
}

// Play text uses "C.Williams"; the box score uses "Caleb Williams".
export function inText(name, text) {
  const [first, ...rest] = name.replace(/ (Jr\.?|Sr\.?|II|III|IV)$/, '').split(' ');
  return rest.length > 0 && text.replace(/\.\s+/g, '.').includes(`${first[0]}.${rest.join(' ')}`);
}

const pct = (arr, q) => [...arr].sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor(arr.length * q))];
export function summarize(samples) {
  return Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, v.length
    ? { samples: v.length, medianSec: Math.round(pct(v, 0.5)), p90Sec: Math.round(pct(v, 0.9)), maxSec: Math.round(Math.max(...v)) }
    : { samples: 0 }]));
}

// Credits a stat change to the oldest play naming that player that is still waiting.
export function credit(waiting, name, now) {
  const i = waiting.findIndex((w) => w.name === name && now - w.at < MATCH_WINDOW_MS);
  if (i < 0) return null;
  const [w] = waiting.splice(i, 1);
  return (now - w.at) / 1000;
}

async function main() {
  const end = Date.now() + (Number(process.argv[2]) || 200) * 60_000;
  const samples = { espnPlayFeed: [], espnBoxScore: [], sleeperStats: [] };
  const games = new Map();
  const waitBox = [], waitSleeper = [];
  let sleeperNames = null, sleeperPrev = null, week = null, season = null, errors = 0;

  try {
    const all = await getJson('https://api.sleeper.app/v1/players/nfl');
    sleeperNames = new Map(Object.entries(all).filter(([, p]) => ['QB', 'RB', 'WR', 'TE'].includes(p.position) && p.team)
      .map(([id, p]) => [id, norm(p.full_name ?? `${p.first_name} ${p.last_name}`)]));
  } catch (e) { console.log(`Sleeper players unavailable: ${e.message}`); }

  while (Date.now() < end) {
    const started = Date.now();
    try {
      const board = await getJson(`${ESPN}/scoreboard`);
      week = board.week?.number; season = board.season?.year;
      const live = board.events.filter((e) => e.status.type.state === 'in');
      const soon = board.events.some((e) => e.status.type.state === 'pre' && Date.parse(e.date) < end);
      if (!live.length && !soon) { console.log('No more games in this window.'); break; }
      if (!live.length) { await sleep(60_000); continue; }

      await Promise.all(live.map(async (e) => {
        const s = await getJson(`${ESPN}/summary?event=${e.id}`);
        const now = Date.now();
        const plays = readPlays(s), box = readBox(s);
        const g = games.get(e.id);
        if (!g) { games.set(e.id, { seen: new Set(plays.map((p) => p.id)), box }); return; }  // first look is only a baseline
        for (const p of plays) {
          if (g.seen.has(p.id)) continue;
          g.seen.add(p.id);
          const sec = (now - p.at) / 1000;
          samples.espnPlayFeed.push(sec);
          console.log(`${e.shortName} play +${sec.toFixed(0)}s  ${p.text.slice(0, 90)}`);
          if (/no play|penalty|punt|kick/i.test(p.text)) continue;
          for (const name of box.keys()) if (inText(name, p.text)) {
            waitBox.push({ name, at: p.at }); waitSleeper.push({ name: norm(name), at: p.at });
          }
        }
        for (const [name, stats] of box) if (g.box.get(name) !== stats) {
          const sec = credit(waitBox, name, now);
          if (sec != null) { samples.espnBoxScore.push(sec); console.log(`  box score +${sec.toFixed(0)}s  ${name}`); }
        }
        g.box = box;
      }));

      if (sleeperNames) {
        const st = await getJson(`https://api.sleeper.app/v1/stats/nfl/regular/${season}/${week}`);
        const now = Date.now();
        const cur = new Map([...sleeperNames].filter(([id]) => st[id]).map(([id, n]) => [n, JSON.stringify(st[id])]));
        if (sleeperPrev) for (const [n, v] of cur) if (sleeperPrev.get(n) !== v) {
          const sec = credit(waitSleeper, n, now);
          if (sec != null) { samples.sleeperStats.push(sec); console.log(`  Sleeper +${sec.toFixed(0)}s  ${n}`); }
        }
        sleeperPrev = cur;
      }
    } catch (e) { errors += 1; if (errors < 20) console.log(`error: ${e.message}`); }
    await sleep(Math.max(0, POLL_MS - (Date.now() - started)));
  }

  const summary = summarize(samples);
  console.log(JSON.stringify({ summary, errors }, null, 2));
  await writeFile('live-speed.json', JSON.stringify({ measuredAt: new Date().toISOString(), pollSeconds: POLL_MS / 1000, summary, errors, samples }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = Object.entries(summary).map(([k, v]) => `| ${k} | ${v.samples} | ${v.medianSec ?? '–'} | ${v.p90Sec ?? '–'} | ${v.maxSec ?? '–'} |`);
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `## Seconds from play to feed\n\n| Feed | Samples | Median | 90% within | Slowest |\n|---|---|---|---|---|\n${rows.join('\n')}\n`);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
