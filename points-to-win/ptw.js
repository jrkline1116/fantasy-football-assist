// Points to Win page. Targets are saved in this browser. While the page is open it reads
// live box scores straight from ESPN. For people who are signed in, it also reads Sleeper's stats, the way the alerts do;
// targets are also saved to the server, which sends alerts with the page closed.
import { account, hasSession, pushState, enablePush, signInUrl } from '../account.js?v=4';
import { evaluate, readGame, nextAlerts, fmt, DEFAULT_RULES } from './engine.js?v=4';
import { evaluateBoth, fromSleeper } from './sleeper.js?v=3';
import { loadPlayers, findPlayers } from './search.js?v=1';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';
const KEY = 'ptw-targets';
const POS = new Set(['QB', 'RB', 'FB', 'WR', 'TE', 'PK', 'K']);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const time = (d) => new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(d));

const S = { targets: load(), board: [], games: new Map(), loadedAt: null, err: false, draft: null, rosters: new Map(), timer: null, acct: null, push: null, linked: 0, cfg: {}, autoTimer: null, syncErr: false, sleeper: new Map(), ids: new Map(), week: null, sleeperAt: 0, all: null, found: [] };
const SETTLE = 5 * 60e3; // same wait as the server before ESPN alone decides a final

function load() { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch { return []; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S.targets)); } catch { /* private window */ } }
async function getJson(path) {
  const r = await fetch(ESPN + path, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/* ---------- live data ---------- */

// Alerts use whichever of ESPN and Sleeper is ahead, so a signed-in page reads both too. Otherwise an alert could
// arrive before the page shows the same score. Null means Sleeper didn't answer: ESPN still works on its own.
async function readSleeper() {
  if (!S.acct || !S.week) { S.sleeper = new Map(); return; }
  const want = [...new Set(S.targets.filter((t) => !t.auto && !t.sent?.final).flatMap((t) => t.players)
    .filter((p) => !isDst(p) && ['in', 'post'].includes(S.board.find((g) => g.id === String(p.game))?.state)).map((p) => String(p.id)))];
  if (!want.length) { S.sleeper = new Map(); return; }
  if (Date.now() - S.sleeperAt < 25000 && want.every((id) => S.ids.has(id))) return; // it's one big file, so not every time
  try {
    const ask = want.filter((id) => !S.ids.has(id));
    if (ask.length) {
      const { data, error } = await S.acct.sb.from('nfl_players').select('id,espn_id').in('espn_id', ask);
      if (error) throw error;
      ask.forEach((id) => S.ids.set(id, data.find((p) => p.espn_id === id)?.id ?? null));
    }
    if (!want.some((id) => S.ids.get(id))) { S.sleeper = new Map(); return; }
    const res = await fetch(`https://api.sleeper.app/v1/stats/nfl/regular/${S.week}`, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(`Sleeper HTTP ${res.status}`);
    const all = await res.json();
    S.sleeper = new Map(want.filter((id) => all[S.ids.get(id)]).map((id) => [id, fromSleeper(all[S.ids.get(id)])]));
    S.sleeperAt = Date.now();
  } catch (e) { console.error(e); S.sleeper = null; }
}
// Where a target stands. Same rules as the server's ptw.ts.
function look(t) {
  const espn = evaluate(t, S.games);
  if (t.sent?.final || !espn.known) return espn;
  const ev = evaluateBoth(t, S.games, S.sleeper);
  if (!ev.over || ev.agree || (t.overAt && Date.now() - t.overAt >= SETTLE)) return ev.over ? espn : ev;
  return { ...ev, over: false };
}

async function refresh() {
  clearTimeout(S.timer);
  try {
    const d = await getJson('/scoreboard');
    S.week = Number(d.season?.type) === 2 && d.season.year && d.week?.number ? `${d.season.year}/${d.week.number}` : null; // week numbers restart in the playoffs
    S.season = d.season?.year;
    S.board = d.events.map((e) => {
      const c = e.competitions[0], t = e.status.type, side = (h) => c.competitors.find((x) => x.homeAway === h).team;
      return { id: String(e.id), at: e.date, state: t.state, detail: t.shortDetail, away: team(side('away')), home: team(side('home')) };
    });
    const pre = { state: 'pre', detail: '', players: new Map() };
    const ids = [...new Set(S.targets.filter((t) => !t.auto && !t.sent?.final).flatMap((t) => t.players.map((p) => String(p.game))))];
    await Promise.all(ids.map(async (id) => {
      const b = S.board.find((x) => x.id === id), have = S.games.get(id);
      if (have?.state === 'post') return;
      if (b?.state === 'pre') { S.games.set(id, pre); return; }
      S.games.set(id, readGame(await getJson(`/summary?event=${id}`)));
    }));
    await readSleeper();
    S.err = false; S.loadedAt = Date.now();
    for (const t of S.targets.filter((x) => !x.auto)) { // linked leagues are scored on the server
      if (evaluate(t, S.games).over) t.overAt ??= Date.now(); else delete t.overAt;
      const ev = look(t);
      if (t.sent?.hit && !t.sent.lost && !ev.over && ev.sure === false && ev.status !== 'ahead') continue; // ESPN alone may just be late
      if (t.side === 'both' && !ev.over && ev.sure === false && t.sent?.lead && ev.status !== t.sent.lead) continue;
      const r = nextAlerts(t, ev, t.sent, t.opts);
      t.sent = r.sent;
      if (ev.known && ev.over) t.result = { total: ev.total, status: ev.status, rows: ev.rows.map(({ id, points }) => ({ id, points })) };
      r.alerts.forEach(announce);
    }
    save();
  } catch (e) { console.error(e); S.err = true; }
  render();
  const live = S.targets.some((t) => !t.auto && !t.sent?.final && look(t).live);
  S.timer = setTimeout(refresh, S.err ? 30000 : live ? 15000 : 60000);
}
const team = (t) => ({ id: t.id, abbr: t.abbreviation, name: t.shortDisplayName ?? t.name });

function announce(a) {
  const li = document.createElement('div');
  li.className = 'banner';
  li.innerHTML = `<div><b>${esc(a.title)}</b><span>${esc(a.text)}</span></div><button type="button" aria-label="Dismiss">✕</button>`;
  li.querySelector('button').onclick = () => li.remove();
  $('banners').prepend(li);
  document.title = `${a.title} | Points to Win`;
}

/* ---------- account: alerts with the page closed ---------- */

const toData = (t) => ({ side: t.side, name: t.name, need: t.need, ...(t.base ? { base: t.base } : {}), players: t.players, rules: t.rules, opts: t.opts });
async function connect() {
  try {
    S.acct = await account();
    if (S.acct) { await sync(); S.push = await pushState(); await loadLinked(); }
  } catch (e) { console.error(e); S.syncErr = true; }
  renderPush();
}
// The server's list wins, except targets added here while signed out, which get uploaded.
async function sync(quiet) {
  const { sb } = S.acct;
  const { data, error } = await sb.from('ptw_targets').select('id,data,sent,created_at').order('created_at', { ascending: false }).limit(30);
  if (error) throw error;
  const there = new Set(data.map((r) => r.id));
  const fresh = S.targets.filter((t) => !t.auto && !t.saved && !there.has(t.id));
  const local = new Map(S.targets.map((t) => [t.id, t]));
  for (const t of fresh) if (!t.sent?.final) await upload(t);
  S.targets = [...fresh, ...data.map((r) => ({ ...local.get(r.id), ...r.data, id: r.id, saved: true, sent: { ...r.sent, ...local.get(r.id)?.sent } }))];
  S.syncErr = false; save(); render(); if (!quiet) refresh();
}
/* ---------- linked leagues ---------- */

async function loadLinked() {
  const { sb } = S.acct;
  const [t, s] = await Promise.all([sb.from('user_teams').select('id').not('league_team_id', 'is', null), sb.from('user_settings').select('ptw').maybeSingle()]);
  if (t.error || s.error) throw t.error ?? s.error;
  S.linked = t.data.length; S.cfg = s.data?.ptw ?? {};
  renderAuto(); pollAuto();
}
async function saveCfg(patch) {
  const { sb, user } = S.acct, cfg = { ...S.cfg, ...patch };
  const { error } = await sb.from('user_settings').upsert({ user_id: user.id, ptw: cfg }, { onConflict: 'user_id' });
  if (error) throw error;
  S.cfg = cfg;
}
function renderAuto(err) {
  const box = $('autoBox');
  box.hidden = !S.acct;
  if (!S.acct) return;
  if (!S.linked) { box.innerHTML = '<a href="../app/#link=points-to-win">Link a league</a> and targets can be set for you.'; return; }
  const c = S.cfg, row = (k, on, label) => `<label class="check"><input type="checkbox" data-cfg="${k}" ${on ? 'checked' : ''}> ${label}</label>`;
  box.innerHTML = row('auto', c.auto, '<b>Set targets from my linked leagues</b>') + (c.auto ? `<p class="hint">When a matchup comes down to the last players, a target appears here right after a game ends, with your league's own scoring. ESPN and Sleeper leagues.</p>${row('both', c.both !== false, 'Include matchups where each team has 1 or 2 players left')}${c.both !== false ? whenSelect('autoWhen', c.when) : ''}${row('tie', c.tie !== false, "Tell me when it's tied")}${row('close', c.close, "Tell me when it's within 3 points (when only one team has players left)")}` : '')
    + (err ? '<p class="err" role="alert">That didn\'t save. Try again.</p>' : '');
}
$('autoBox').onchange = async (e) => {
  const when = e.target.id === 'autoWhen', k = when ? 'when' : e.target.dataset.cfg; if (!k) return;
  try { await saveCfg({ [k]: when ? e.target.value : e.target.checked }); renderAuto(); pollAuto(); } catch (x) { console.error(x); renderAuto(true); }
};
// The server updates these once a minute.
async function pollAuto() {
  clearTimeout(S.autoTimer);
  if (!S.cfg.auto) return;
  if (!document.hidden) try { await sync(true); } catch (e) { console.error(e); }
  S.autoTimer = setTimeout(pollAuto, 30000);
}

async function upload(t) {
  if (!S.acct) return;
  const { error } = await S.acct.sb.from('ptw_targets').insert({ id: t.id, data: toData(t) });
  if (error && error.code !== '23505') throw error;
  t.saved = true; save();
}
async function drop(id) {
  if (!S.acct) return;
  const { error } = await S.acct.sb.from('ptw_targets').delete().eq('id', id);
  if (error) throw error;
}
const inBack = (job) => job.then(() => { S.syncErr = false; }).catch((e) => { console.error(e); S.syncErr = true; }).then(renderPush);
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function renderPush() {
  const box = $('pushNote');
  if (S.syncErr) box.innerHTML = "Your targets didn't save to your account, so alerts may only show on this page. <button type=\"button\" class=\"linkish\" data-push=\"retry\">Try again</button>";
  else if (!S.acct) box.innerHTML = hasSession() ? 'Checking your account…' : `Keep this page open to follow along. For alerts with the page closed, <a href="${signInUrl}">sign in on the Injury page</a>, then come back here.`;
  else if (S.push === 'on') box.innerHTML = '<b>Alerts are on for this device.</b> You can close this page. Alerts usually arrive a minute or two after the play, sometimes longer, even during quiet hours. <a href="../app/#settings">Choose which alerts you get</a>';
  else if (S.push === 'denied') box.innerHTML = "Notifications are blocked. Allow them for this site in your browser's settings, then reload.";
  else if (S.push === 'unsupported') box.innerHTML = isIos() ? 'To get alerts on iPhone, <a href="../#phone">add this site to your home screen</a> and open it from there.' : "This browser can't get alerts. Your targets are saved, and alerts still go to your other devices where they're on.";
  else box.innerHTML = 'Your targets are saved to your account. <button type="button" class="btn small" data-push="on">Turn on alerts for this device</button>';
}
$('pushNote').onclick = async (e) => {
  const act = e.target.dataset.push;
  if (act === 'retry') connect();
  if (act === 'on') { e.target.disabled = true; try { S.push = await enablePush(S.acct.sb); } catch (x) { console.error(x); alertsFailed(); return; } renderPush(); }
};
function alertsFailed() { $('pushNote').innerHTML = "Alerts didn't turn on. Reload the page and try again."; }

/* ---------- cards ---------- */

const WHEN = [['late', 'Halftime, 4th quarter and final'], ['all', 'Every lead change'], ['final', 'Final only']];
const whenSelect = (id, val) => `<label class="f" for="${id}">Alerts when both teams have players left</label><select id="${id}">${WHEN.map(([v, l]) => `<option value="${v}" ${v === (val ?? 'late') ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
const outscore = (need) => need > 0 ? `Your side has to outscore theirs by more than ${fmt(need)}` : need < 0 ? `They have to outscore your side by more than ${fmt(-need)}` : 'Even. Whichever side outscores the other wins.';
function statusLine(t, ev) {
  const theirs = t.side === 'theirs', gap = fmt(Math.abs(ev.left));
  if (!ev.known) return ['', S.err ? "Couldn't load scores. Trying again soon." : 'Loading scores…'];
  if (t.side === 'both') {
    if (ev.over && ev.status !== 'tied') return ev.status === 'ahead' ? ['good', `Final: you win by ${gap}`] : ['bad', `Final: you lose by ${gap}`];
    if (!ev.over) return !ev.started ? ['', outscore(ev.need)] : ev.status === 'tied' ? ['tie', 'Tied right now'] : ev.status === 'ahead' ? ['good', `You lead by ${gap}`] : ['bad', `You trail by ${gap}`];
  }
  if (ev.over) {
    if (ev.status === 'tied') return ['tie', "Final: tied. Check your league's tiebreaker."];
    const won = theirs === (ev.status === 'behind');
    return [won ? 'good' : 'bad', `Final: you ${won ? 'win' : 'lose'} by ${gap}`];
  }
  if (!ev.started) return ['', theirs ? `They need more than ${fmt(ev.need)} to pass you` : `Needs more than ${fmt(ev.need)}`];
  if (ev.status === 'tied') return ['tie', 'Tied right now'];
  if (theirs) return ev.status === 'ahead' ? ['bad', `They lead by ${gap}`] : ['good', `They're ${gap} from tying you`];
  return ev.status === 'ahead' ? ['good', `You lead by ${gap}`] : ['', `${gap} from tying it`];
}
function rowState(r) {
  if (!r.game) return r.state === 'none' ? 'Not playing' : r.state === 'post' ? 'Final' : r.detail || '';
  const b = S.board.find((x) => x.id === String(r.game));
  if (r.state === 'post') return 'Final';
  if (r.state === 'in') return b?.detail ?? 'Live';
  return b ? time(b.at) : '';
}
function finished(t, ev) { // keep a final score even after the game leaves the scoreboard
  if (ev.known || !t.result) return ev;
  return { ...ev, known: true, over: true, started: true, total: t.result.total, status: t.result.status, left: ev.need - t.result.total, rows: ev.rows.map((r) => ({ ...r, state: 'post', points: t.result.rows.find((x) => x.id === r.id)?.points ?? 0 })) };
}
const chip = { mine: 'My players', theirs: 'Their players', both: 'Both sides' };
const playerRow = (r) => `<li><span><b>${esc(r.name)}</b> <small>${esc(r.pos)}, ${esc(r.team)}</small></span><small>${esc(rowState(r))}</small><b class="pts">${fmt(r.points)}</b></li>`;
function bothParts(t, ev, tone) { // matchup score, then each side's players
  const pts = (opp) => ev.rows.filter((r) => !!r.opp === opp).reduce((s, r) => s + r.points, 0);
  const [me, them] = ev.scores ?? [Number(t.base?.mine ?? 0) + pts(false), Number(t.base?.theirs ?? ev.need) + pts(true)];
  const group = (opp, label) => { const rows = ev.rows.filter((r) => !!r.opp === opp); return rows.length ? `<p class="who">${label}</p><ul>${rows.map(playerRow).join('')}</ul>` : ''; };
  return [`<div class="score duel"><span><small>You</small><b>${fmt(me)}</b></span><span><small>Them</small><b>${fmt(them)}</b></span></div>`, group(false, 'Your players') + group(true, 'Their players')];
}
function card(t) {
  const ev = t.auto ? t.live : finished(t, look(t)), [tone, line] = statusLine(t, ev);
  const pct = ev.need > 0 ? Math.max(0, Math.min(100, (ev.total / ev.need) * 100)) : 100;
  const [duel, sides] = t.side === 'both' ? bothParts(t, ev, tone) : [];
  return `<article class="card" data-id="${t.id}">
    <header><h3>${esc(t.name || ({ mine: 'My last players', theirs: 'Their last players', both: 'Both teams\' last players' }[t.side]))}</h3><span class="chip">${chip[t.side]}</span></header>
    ${duel ?? `<div class="score"><b>${fmt(ev.total)}</b><span>of ${fmt(ev.need)}</span></div>
    <div class="meter ${tone}" role="img" aria-label="${fmt(ev.total)} of ${fmt(ev.need)} points"><i style="width:${pct}%"></i></div>`}
    <p class="line ${tone}">${esc(line)}${ev.live ? ' <small>unofficial</small>' : ''}</p>
    ${sides ?? `<ul>${ev.rows.map(playerRow).join('')}</ul>`}
    <footer><small>${t.auto ? `${esc(t.auto.league)}, Week ${t.auto.week}` : rulesText(t.rules, t.players)}</small>${t.auto ? '' : '<button type="button" data-act="edit">Edit</button>'}<button type="button" data-act="remove">Remove</button></footer>
  </article>`;
}
const isDst = (p) => String(p.id).startsWith('dst:');
const dstText = (r) => (r.dst === 'yahoo' ? 'Yahoo or Sleeper defense scoring' : 'ESPN defense scoring');
const rulesText = (r, ps = []) => ps.length && ps.every(isDst) ? dstText(r) : offText(r) + (ps.some(isDst) ? `, ${dstText(r)}` : '');
const offText = (r) => `${r.rec === 1 ? 'PPR' : r.rec === 0.5 ? 'Half PPR' : 'Standard'}, ${r.passTd}-point passing TDs`;

function render() {
  $('list').innerHTML = S.targets.length ? S.targets.map(card).join('')
    : '<div class="empty"><b>No targets yet</b><p>Set one when a matchup comes down to the last few players.</p></div>';
  $('status').textContent = S.err ? "Couldn't reach ESPN. Trying again soon."
    : S.targets.length && S.loadedAt ? `Scores checked ${new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(S.loadedAt)}. ` : '';
}

/* ---------- add or edit ---------- */

function openForm(t) {
  S.draft = t ? structuredClone(t) : { id: null, side: 'mine', name: '', need: '', players: [], rules: { ...DEFAULT_RULES, ...lastRules() }, opts: { close: false, tie: true } };
  S.draft.game ??= S.board.find((g) => g.state === 'in')?.id ?? S.board.find((g) => g.state === 'pre')?.id ?? '';
  S.draft.base ??= { mine: '', theirs: '' }; S.adding = 'mine';
  drawForm(); $('dlg').showModal();
}
const lastRules = () => { try { return JSON.parse(localStorage.getItem('ptw-rules')) ?? {}; } catch { return {}; } };
const seg = (name, val, opts, label) => `<fieldset><legend>${label}</legend><div class="seg">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${String(val) === String(v) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>`;

function drawForm() {
  const d = S.draft, open = S.board.filter((g) => g.state !== 'post').sort((a, b) => a.at.localeCompare(b.at));
  $('form').innerHTML = `<h2 id="dlgTitle">${d.id ? 'Edit target' : 'Set a target'}</h2>
    ${seg('side', d.side, [['mine', 'My players'], ['theirs', 'Their players'], ['both', 'Both']], 'Who are you watching?')}
    <p class="hint" id="sideHint"></p>
    <div id="adding">${seg('adding', S.adding, [['mine', 'Mine'], ['theirs', 'Theirs']], 'Add the next player to')}</div>
    <label class="f" for="find">Players still to finish</label>
    ${open.length ? `<input id="find" type="search" placeholder="Search a player or team" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done">
    <p class="hint" id="findNote" role="status"></p>
    <ul id="found"></ul>
    <details id="byGame"><summary>Or pick from a game</summary><select id="gameSel" aria-label="Game">${open.map((g) => `<option value="${g.id}" ${g.id === d.game ? 'selected' : ''}>${esc(g.away.name)} at ${esc(g.home.name)}, ${g.state === 'in' ? 'live now' : time(g.at)}</option>`).join('')}</select>
    <select id="playerSel" aria-label="Player"><option value="">Loading players…</option></select></details>` : '<p class="hint">No games are left this week. Check back when the next week starts.</p>'}
    <div id="picked"></div>
    <div id="oneSide"><label class="f" for="need">Points they need in total</label>
    <input id="need" type="number" inputmode="decimal" step="0.01" min="0" max="500" value="${esc(d.need)}" placeholder="14">
    <p class="hint" id="needHint"></p></div>
    <div id="twoSides"><div class="pair"><div><label class="f" for="baseMine">Your score</label><input id="baseMine" type="number" inputmode="decimal" step="0.01" min="0" max="500" value="${esc(d.base.mine)}" placeholder="94"></div>
    <div><label class="f" for="baseTheirs">Their score</label><input id="baseTheirs" type="number" inputmode="decimal" step="0.01" min="0" max="500" value="${esc(d.base.theirs)}" placeholder="95"></div></div>
    <p class="hint">Leave out any points the players above already have.</p></div>
    <label class="f" for="tname">League or matchup name (optional)</label>
    <input id="tname" type="text" maxlength="40" value="${esc(d.name)}" placeholder="League A" autocomplete="off">
    ${seg('rec', d.rules.rec, [[1, 'PPR'], [0.5, 'Half PPR'], [0, 'Standard']], 'Points per catch')}
    ${seg('passTd', d.rules.passTd, [[4, '4 points'], [6, '6 points']], 'Passing touchdown')}
    ${seg('int', d.rules.int, [[-2, '−2'], [-1, '−1']], 'Interception thrown')}
    <div id="dstRules">${seg('dst', d.rules.dst ?? 'espn', [['espn', 'ESPN'], ['yahoo', 'Yahoo or Sleeper']], 'Team defense scoring')}<p class="hint">Points can go down as a defense gives up points and yards.</p></div>
    <div id="whenRow">${whenSelect('oWhen', d.opts.when)}</div>
    <label class="check" id="closeRow"><input type="checkbox" id="oClose" ${d.opts.close ? 'checked' : ''}> Tell me when it's within 3 points</label>
    <label class="check"><input type="checkbox" id="oTie" ${d.opts.tie !== false ? 'checked' : ''}> Tell me when it's tied</label>
    <p class="err" id="err" role="alert"></p>
    <div class="actions"><button type="submit" class="btn">${d.id ? 'Save changes' : 'Start tracking'}</button><button type="button" class="btn ghost" data-act="cancel">Cancel</button></div>`;
  hints(); picked(); if (open.length) { players(); everyone(); }
}
function hints() {
  const theirs = S.draft.side === 'theirs', both = S.draft.side === 'both';
  $('oneSide').hidden = both; $('twoSides').hidden = !both; $('adding').hidden = !both; $('closeRow').hidden = both; $('whenRow').hidden = !both;
  $('sideHint').textContent = both ? 'You both have players left. The score follows both.' : theirs ? "You're done and ahead. Get told if their last players pass you." : "They're done and ahead. Get told when your last players pass them.";
  $('needHint').textContent = `Without these players, ${theirs ? 'you lead 102 to 88' : 'you trail 102 to 88'}? Enter 14. If they've already started, count the points they have now too.`;
}
function picked() {
  $('dstRules').hidden = !S.draft.players.some(isDst);
  $('picked').innerHTML = S.draft.players.map((p) => `<span class="pick">${esc(p.name)} <small>${esc(p.pos)}, ${esc(p.team)}${S.draft.side === 'both' ? (p.opp ? ', theirs' : ', mine') : ''}</small><button type="button" data-drop="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button></span>`).join('');
}
async function players() {
  const id = $('gameSel').value, g = S.board.find((x) => x.id === id);
  S.draft.game = id;
  try {
    if (!S.rosters.has(id)) {
      S.rosters.set(id, (await Promise.all([g.away, g.home].map(async (t) => ({ team: t, list: (await getJson(`/teams/${t.id}/roster`)).athletes
        .flatMap((x) => x.items ?? [x]).filter((a) => POS.has(a.position?.abbreviation))
        .map((a) => ({ id: String(a.id), name: a.displayName, pos: a.position.abbreviation === 'PK' ? 'K' : a.position.abbreviation, team: t.abbr, game: id }))
        .sort((a, b) => a.pos.localeCompare(b.pos) || a.name.localeCompare(b.name))
        .concat({ id: `dst:${t.abbr}`, name: `${t.name} D/ST`, pos: 'D/ST', team: t.abbr, game: id }) })))));
    }
    if ($('gameSel')?.value !== id) return;
    $('playerSel').innerHTML = '<option value="">Add a player…</option>' + S.rosters.get(id).map((r) => `<optgroup label="${esc(r.team.name)}">${r.list.map((p) => `<option value="${p.id}">${esc(p.name)}${isDst(p) ? '' : ` (${p.pos})`}</option>`).join('')}</optgroup>`).join('');
  } catch (e) { console.error(e); if ($('playerSel')) $('playerSel').innerHTML = '<option value="">Players didn\'t load. Pick the game again.</option>'; }
}
// Search covers every game this week. If the list won't load, the game picker still works.
async function everyone() {
  if (S.all) return;
  try { S.all = await loadPlayers(S.season ?? new Date().getFullYear()); } catch (e) { console.error(e); S.all = false; if ($('byGame')) $('byGame').open = true; }
  search();
}
function search() {
  if (!$('find')) return;
  const typed = $('find').value.trim();
  S.found = S.all && typed ? findPlayers(typed, S.all, S.board) : [];
  $('findNote').textContent = S.all === false ? "Search didn't load. Pick from a game instead." : typed.length < 2 ? '' : !S.all ? 'Loading players…' : S.found.length ? '' : 'No match. Check the spelling, or pick from a game.';
  $('found').innerHTML = S.found.map((p, i) => {
    const on = S.draft.players.some((x) => x.id === p.id), g = p.game, off = on || !g || g.state === 'post';
    return `<li><button type="button" data-find="${i}" ${off ? 'disabled' : ''}><span><b>${esc(p.name)}</b> <small>${esc([p.pos, p.team].filter(Boolean).join(', '))}</small></span><small>${on ? 'Added' : !g ? 'No game this week' : g.state === 'post' ? 'Game over' : g.state === 'in' ? 'Live now' : time(g.at)}</small></button></li>`;
  }).join('');
}
function add(p) {
  const d = S.draft;
  if (d.players.some((x) => x.id === p.id)) return;
  if (d.players.length >= 12) { $('err').textContent = 'A target can have up to 12 players.'; return; }
  d.players.push(S.adding === 'theirs' && d.side === 'both' ? { ...p, opp: true } : { ...p }); $('err').textContent = ''; picked();
}
function addFound(i) {
  const p = S.found[i];
  if (!p?.game || p.game.state === 'post') return;
  add({ id: p.id, name: p.name, pos: p.pos, team: p.team, game: p.game.id });
  $('find').value = ''; search(); $('find').focus();
}
function keepTyped() { // redraws must not lose what was typed
  const d = S.draft, val = (n2) => Number(document.querySelector(`input[name=${n2}]:checked`).value);
  d.side = document.querySelector('input[name=side]:checked').value;
  d.need = $('need').value.trim(); d.base = { mine: $('baseMine').value.trim(), theirs: $('baseTheirs').value.trim() }; d.name = $('tname').value.trim();
  d.rules = { rec: val('rec'), passTd: val('passTd'), int: val('int'), dst: document.querySelector('input[name=dst]:checked').value };
  d.opts = { close: $('oClose').checked, closeAt: 3, tie: $('oTie').checked, when: $('oWhen').value };
}
function submit() {
  keepTyped();
  const d = S.draft, both = d.side === 'both', { mine, theirs } = d.base;
  const need = both ? Math.round((Number(theirs) - Number(mine)) * 100) / 100 : Number(d.need);
  const err = !d.players.length ? 'Add at least one player.' : both ? (!d.players.some((p) => p.opp) || d.players.every((p) => p.opp) ? 'Add at least one player for each side.'
    : mine === '' || theirs === '' || !(Number(mine) >= 0 && Number(theirs) >= 0) ? 'Enter both scores.' : '') : d.need === '' || !(need >= 0) ? 'Enter the points they need.' : '';
  $('err').textContent = err;
  if (err) return;
  const t = { id: crypto.randomUUID(), side: d.side, name: d.name, need, ...(both ? { base: { mine: Number(mine), theirs: Number(theirs) } } : {}), players: both ? d.players : d.players.map(({ opp, ...p }) => p), rules: d.rules, opts: d.opts, sent: {} };
  const i = S.targets.findIndex((x) => x.id === d.id);
  if (i >= 0) { S.targets[i] = t; inBack(upload(t).then(() => drop(d.id))); } else { S.targets.unshift(t); inBack(upload(t)); }
  try { localStorage.setItem('ptw-rules', JSON.stringify(d.rules)); } catch { /* private window */ }
  save(); $('dlg').close(); render(); refresh();
}

/* ---------- events ---------- */

$('add').onclick = () => openForm();
$('list').onclick = (e) => {
  const act = e.target.dataset.act, id = e.target.closest('.card')?.dataset.id;
  if (act === 'edit') openForm(S.targets.find((t) => t.id === id));
  if (act === 'remove') { const auto = S.targets.find((t) => t.id === id)?.auto; if (auto) inBack(saveCfg({ skip: [...(S.cfg.skip ?? []), id].slice(-60) })); S.targets = S.targets.filter((t) => t.id !== id); save(); render(); inBack(drop(id)); }
};
$('form').onsubmit = (e) => { e.preventDefault(); submit(); };
$('form').onclick = (e) => {
  if (e.target.dataset.act === 'cancel') $('dlg').close();
  if (e.target.dataset.drop) { S.draft.players = S.draft.players.filter((p) => p.id !== e.target.dataset.drop); picked(); search(); }
  const hit = e.target.closest('[data-find]'); if (hit) addFound(Number(hit.dataset.find));
};
$('form').oninput = (e) => { if (e.target.id === 'find') search(); };
$('form').onkeydown = (e) => { // Enter adds the top match, it doesn't save the form
  if (e.key !== 'Enter' || e.target.id !== 'find') return;
  e.preventDefault(); addFound(S.found.findIndex((p) => p.game && p.game.state !== 'post' && !S.draft.players.some((x) => x.id === p.id)));
};
$('form').onchange = (e) => {
  if (e.target.name === 'side') { S.draft.side = e.target.value; hints(); picked(); }
  if (e.target.name === 'adding') S.adding = e.target.value;
  if (e.target.id === 'gameSel') players();
  if (e.target.id === 'playerSel' && e.target.value) {
    const p = S.rosters.get($('gameSel').value).flatMap((r) => r.list).find((x) => x.id === e.target.value);
    if (p) add(p);
    e.target.value = ''; search();
  }
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); if (S.cfg.auto) pollAuto(); } });
render(); renderPush(); refresh(); connect();
