// Box Scores: pick a week, pick a matchup, see the full box score. Scores and stats are read straight from ESPN.
// Running back snaps aren't in ESPN's box score, so they come from data/ (written by build_box.py).
// Addresses: #16 is Week 16, #16-JAX is Jacksonville's Week 16 game, #JAX is its latest game, #P1 is the first playoff round.
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FROM_NFLVERSE = { LA: 'LAR', WAS: 'WSH' }, TO_NFLVERSE = { LAR: 'LA', WSH: 'WAS' };
const ROUNDS = { P1: 'Wild Card', P2: 'Divisional', P3: 'Conference', P5: 'Super Bowl' }; // P4 is the Pro Bowl
const REGULAR = Array.from({ length: 18 }, (_, i) => String(i + 1));
const NAMES = { passing: 'Passing', rushing: 'Rushing', receiving: 'Receiving', fumbles: 'Fumbles', defensive: 'Defense', interceptions: 'Interceptions', kickReturns: 'Kick Returns', puntReturns: 'Punt Returns', kicking: 'Kicking', punting: 'Punting' };
const S = { season: 0, now: '', weeks: [], boards: {}, snaps: {}, timer: null, run: 0 };

async function getJson(url) {
  const r = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
}
const label = (w) => ROUNDS[w] ?? `Week ${w}`;
const when = (d, o) => new Date(d).toLocaleString('en-US', o);
const isLive = (g) => g.state === 'in';

/* ---------- data ---------- */

async function start() {
  const d = await getJson(`${ESPN}/scoreboard`), cal = d.leagues[0].calendar ?? [];
  const opens = (type) => new Date(cal.find((c) => c.value === String(type))?.startDate ?? NaN).getTime();
  const next = Date.now() < opens(2); // before Week 1, keep last season up
  S.season = d.leagues[0].season?.year ?? d.season.year;
  if (next) S.season -= 1;
  const type = Number(d.season?.type), n = d.week?.number;
  const playoffs = next || type >= 3 || Date.now() >= opens(3);
  S.weeks = playoffs ? [...REGULAR, ...Object.keys(ROUNDS)] : REGULAR;
  const now = type === 3 ? `P${n}` : String(n);
  S.now = !next && (type === 2 || type === 3) && S.weeks.includes(now) ? now : '';
  $('sub').textContent = `${S.season} season`;
}
async function board(w, fresh) {
  if (S.boards[w] && !fresh) return S.boards[w];
  const post = w.startsWith('P');
  const d = await getJson(`${ESPN}/scoreboard?dates=${S.season}&seasontype=${post ? 3 : 2}&week=${w.replace('P', '')}`);
  return (S.boards[w] = d.events.map((e) => {
    const c = e.competitions[0], t = e.status.type;
    const side = (h) => { const x = c.competitors.find((y) => y.homeAway === h); return { abbr: x.team.abbreviation, name: x.team.displayName, short: x.team.shortDisplayName, score: x.score, won: x.winner === true }; };
    return { id: e.id, at: e.date, tbd: c.timeValid === false, state: t.state, detail: t.shortDetail, name: t.name, away: side('away'), home: side('home') };
  }));
}
// The snap file for a week, or null when it isn't out (or is from another season).
async function snaps(w) {
  if (w.startsWith('P')) return null;
  try { const d = await (S.snaps[w] ??= getJson(`data/week-${w}.json`)); return d.season === S.season ? d.games : null; }
  catch { delete S.snaps[w]; return null; }
}

/* ---------- screens ---------- */

function drawWeeks(on) {
  $('weeks').innerHTML = S.weeks.map((w) => `<a href="#${w}"${w === on ? ' aria-current="true"' : ''}>${label(w)}${w === S.now ? '<small>This week</small>' : ''}</a>`).join('');
}
const status = (g) => (isLive(g) ? `<span class="live">Live</span> ${esc(g.detail)}`
  : g.state === 'pre' ? (g.name === 'STATUS_SCHEDULED' ? esc(when(g.at, { weekday: 'short', month: 'short', day: 'numeric', ...(g.tbd ? {} : { hour: 'numeric', minute: '2-digit' }) })) + (g.tbd ? ', time to be set' : '') : esc(g.detail))
  : `${esc(g.detail)} · ${esc(when(g.at, { weekday: 'short', month: 'short', day: 'numeric' }))}`);

function drawMatches(w, games) {
  const row = (t, g) => { const s = g.state === 'pre' ? '' : esc(t.score); return t.won ? `<b>${esc(t.short)}</b><b>${s}</b>` : `<span>${esc(t.short)}</span><span>${s}</span>`; };
  const card = (g) => { const inside = `${row(g.away, g)}${row(g.home, g)}<small>${status(g)}</small>`;
    return g.state === 'pre' ? `<div class="match pre">${inside}</div>` : `<a class="match" href="#${w}-${esc(g.away.abbr)}">${inside}</a>`; };
  $('view').innerHTML = `<h2 class="step" tabindex="-1">${label(w)}: ${games.some((g) => g.state !== 'pre') ? 'pick a matchup' : 'not played yet'}</h2>`
    + (games.length ? `<div class="matches">${games.map(card).join('')}</div>` : '<p class="empty">No games are listed for this week yet.</p>');
}

function table(team, cat) {
  const title = `${esc(team)} ${NAMES[cat.name] ?? esc(cat.name)}`;
  if (!cat.athletes?.length) return `<article class="card stat"><h3>${title}</h3><p>None</p></article>`;
  const cells = (a) => cat.labels.map((_, i) => `<td>${esc(a?.[i] ?? '')}</td>`).join('');
  const group = cat.name === 'defensive' && cat.labels.length === 7 ? '<tr><th></th><th colspan="4" scope="colgroup">Tackles</th><th colspan="3" scope="colgroup">Misc</th></tr>' : '';
  const rows = cat.athletes.map((p) => `<tr><td>${esc(p.athlete.displayName)}${p.athlete.jersey ? ` <span>#${esc(p.athlete.jersey)}</span>` : ''}</td>${cells(p.stats)}</tr>`).join('');
  const sum = cat.totals?.length ? `<tr class="sum"><td>Team</td>${cells(cat.totals)}</tr>` : '';
  return `<article class="card stat"><h3>${title}</h3><div class="scroll" tabindex="0" role="region" aria-label="${title}"><table><thead>${group}<tr><th scope="col">Player</th>${cat.labels.map((l) => `<th scope="col">${esc(l)}</th>`).join('')}</tr></thead><tbody>${rows}${sum}</tbody></table></div></article>`;
}
function snapTable(team, players) {
  const rbs = players.filter((p) => p.p === 'RB'), sum = (k) => rbs.reduce((n, p) => n + p[k], 0), C = sum('c'), T = sum('t');
  const part = (n, of) => (of ? `${Math.round(100 * n / of)}%` : '–');
  return `<article class="card stat"><h3>${esc(team)} Running Back Snaps</h3><div class="scroll" tabindex="0" role="region" aria-label="${esc(team)} running back snaps"><table><thead><tr><th scope="col">Player</th><th scope="col">Snaps</th><th scope="col">Car</th><th scope="col">Tgts</th><th scope="col">Work</th></tr></thead><tbody>${rbs.map((p) => `<tr><td>${esc(p.n)}</td><td>${p.s == null ? '–' : `${p.s}%`}</td><td>${p.c}</td><td>${p.t}</td><td>${part(p.c + p.t, C + T)}</td></tr>`).join('')}</tbody></table></div></article>`;
}
function drawBox(w, g, d, work) {
  const comp = d.header.competitions[0], st = comp.status.type;
  const sides = ['away', 'home'].map((h) => comp.competitors.find((c) => c.homeAway === h));
  const n = Math.max(4, ...sides.map((c) => c.linescores?.length ?? 0));
  const quarter = (i) => (i < 4 ? i + 1 : n === 5 ? 'OT' : `OT${i - 3}`);
  const rec = (c) => (c.record ?? []).map((r) => (r.type === 'total' ? r.displayValue : r.type === 'home' && c.homeAway === 'home' ? `${r.displayValue} home` : r.type === 'road' && c.homeAway === 'away' ? `${r.displayValue} away` : '')).filter(Boolean).join(', ');
  const line = sides.map((c) => { const nm = esc(g[c.homeAway].name); return `<tr><td>${c.winner ? `<b>${nm}</b>` : nm}<small>${esc(rec(c))}</small></td>${Array.from({ length: n }, (_, i) => `<td>${esc(c.linescores?.[i]?.displayValue ?? '')}</td>`).join('')}<td>${esc(c.score ?? '')}</td></tr>`; }).join('');
  const box = sides.map((c) => d.boxscore?.players?.find((p) => p.team.id === c.team.id));
  const loc = (c) => c.team.location ?? g[c.homeAway].name;
  const names = sides.map(loc); if (names[0] === names[1]) sides.forEach((c, i) => { names[i] = g[c.homeAway].name; }); // Giants at Jets, Rams at Chargers
  const cats = [...new Set(box.flatMap((b) => (b?.statistics ?? []).map((c) => c.name)))].sort((a, b) => Object.keys(NAMES).indexOf(a) - Object.keys(NAMES).indexOf(b));
  const pairs = cats.map((k) => `<div class="pair">${box.map((b, i) => table(names[i], b?.statistics.find((c) => c.name === k) ?? { name: k })).join('')}</div>`).join('');
  const mine = work?.find((x) => x.h === (TO_NFLVERSE[g.home.abbr] ?? g.home.abbr));
  const snap = mine ? `<div class="pair">${snapTable(names[0], mine.pl[mine.a])}${snapTable(names[1], mine.pl[mine.h])}</div>`
    : w.startsWith('P') || st.state !== 'post' ? '' : '<p class="note">Running back snaps for this game aren\'t out yet. They\'re added Monday, Tuesday and Friday mornings.</p>';
  $('view').innerHTML = `<a class="back" href="#${w}">‹ All ${label(w)} matchups</a>
    <h2 class="step" tabindex="-1">${esc(g.away.short)} at ${esc(g.home.short)}</h2>
    <div class="line"><table><caption>${st.state === 'in' ? '<span class="live">Live</span> ' : ''}${esc(st.shortDetail)} · ${esc(when(comp.date, { weekday: 'long', month: 'long', day: 'numeric' }))}</caption><thead><tr><th scope="col">Team</th>${Array.from({ length: n }, (_, i) => `<th scope="col">${quarter(i)}</th>`).join('')}<th scope="col">T</th></tr></thead><tbody>${line}</tbody></table></div>
    ${pairs || '<p class="empty">Player stats aren\'t out for this game yet.</p>'}${snap}`;
  return st.state;
}

/* ---------- moving between them ---------- */

async function route(quiet) {
  clearTimeout(S.timer);
  const run = ++S.run, stale = () => run !== S.run;
  const m = location.hash.match(/^#(\d{1,2}|P\d)?-?([A-Z]{2,3})?$/);
  let w = m?.[1] ?? '', team = FROM_NFLVERSE[m?.[2]] ?? m?.[2] ?? '';
  const view = $('view');
  try {
    if (!S.season) await start();
    if (stale()) return;
    if (w && !S.weeks.includes(w)) w = '';
    drawWeeks(w);
    if (!w && !team) { view.innerHTML = ''; return; }
    if (!quiet) view.innerHTML = '<p class="empty" role="status">Loading…</p>';
    const plays = (x) => x.away.abbr === team || x.home.abbr === team;
    let g;
    if (!w) { // #JAX: walk back from this week to that team's latest game
      for (const x of S.weeks.slice(0, S.now ? S.weeks.indexOf(S.now) + 1 : undefined).reverse()) {
        g = (await board(x)).find((y) => plays(y) && y.state !== 'pre');
        if (stale()) return;
        if (g) { w = x; break; }
      }
      if (!g) { view.innerHTML = '<p class="empty">No finished games for that team yet. Pick a week above.</p>'; return; }
      history.replaceState(null, '', `#${w}-${team}`);
      drawWeeks(w);
    }
    const games = await board(w, w === S.now && !g);
    if (stale()) return;
    g ??= team && games.find(plays);
    let live;
    if (!g || g.state === 'pre') {
      drawMatches(w, games);
      live = games.some((x) => isLive(x) || (x.state === 'pre' && Math.abs(new Date(x.at) - Date.now()) < 36e5));
    } else {
      const [d, work] = await Promise.all([getJson(`${ESPN}/summary?event=${encodeURIComponent(g.id)}`), snaps(w)]);
      if (stale()) return;
      const spots = quiet ? [...view.querySelectorAll('.scroll')].map((x) => x.scrollLeft) : [];
      live = drawBox(w, g, d, work) === 'in';
      view.querySelectorAll('.scroll').forEach((x, i) => { x.scrollLeft = spots[i] ?? 0; });
    }
    if (!quiet && S.moved) { view.querySelector('.step')?.focus({ preventScroll: true }); (view.querySelector('.back') ?? view).scrollIntoView({ block: 'start' }); }
    if (live) S.timer = setTimeout(() => (document.hidden ? (S.late = true) : route(true)), 30000);
  } catch (e) {
    console.error(e);
    if (stale()) return;
    if (quiet) { S.timer = setTimeout(() => route(true), 30000); return; } // keep what's showing and try again
    view.innerHTML = '<p class="empty" role="alert">Box scores didn\'t load.</p><button type="button" class="again">Try again</button>';
    view.querySelector('button').onclick = () => route();
  }
}
addEventListener('hashchange', () => { S.moved = true; route(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.late) { S.late = false; route(true); } });
route();
