// Analyze tab: loads one linked league, runs engine.js and writes the results in plain sentences.
import { account } from '../account.js?v=4';
import { analyze } from './engine.js?v=2';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SLOT = { 0: 'QB', 1: 'QB', 2: 'RB', 3: 'RB/WR', 4: 'WR', 5: 'WR/TE', 6: 'TE', 7: 'OP', 16: 'D/ST', 17: 'K', 23: 'FLEX' };
const WORD = { QUESTIONABLE: 'Questionable', DOUBTFUL: 'Doubtful', OUT: 'Out', INJURY_RESERVE: 'on IR', SUSPENSION: 'Suspended' };
const time = (ms) => (ms ? new Date(ms).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'bye');
const f1 = (x) => (x == null ? '–' : Number(x).toFixed(1)), games = (n) => `${n} game${n === 1 ? '' : 's'}`;
const nm = (p) => `<b>${esc(p.name)}</b>`;

// One row per player: projection and what he's done lately.
function table(list) {
  const row = ([p, up, note]) => `<tr${up ? ' class="up"' : ''}><td>${nm(p)} ${p.status ? `<span class="tag">${WORD[p.status] ?? esc(p.status)}</span>` : ''}<small>${note && note !== p.pos ? `${note} · ` : ''}${esc(p.pos)} ${p.bye ? 'bye week' : `${p.home ? 'vs' : 'at'} ${esc(p.opp)}, ${time(p.at)}`}</small></td><td>${f1(p.proj)}</td><td>${p.recent ? f1(p.recent.pts) : '–'}</td><td class="wide">${p.recent?.snap ? `${p.recent.snap}%` : '–'}</td></tr>`;
  return `<table class="ppl"><thead><tr><th scope="col">Player</th><th scope="col">Projected</th><th scope="col">Last 4 avg</th><th scope="col" class="wide">Snaps</th></tr></thead><tbody>${list.filter((x) => x[0]).map(row).join('')}</tbody></table>`;
}
const card = (title, body) => `<article class="card"><h3>${title}</h3>${body}</article>`;
const claim = (p) => (p.waivers ? ' He\'s on waivers, so he needs a claim.' : '');

const DRAW = {
  swap: (f) => card(f.out ? `Start ${esc(f.in.name)} over ${esc(f.out.name)}` : `Start ${esc(f.in.name)} in your empty spot`, `<p>${{ out: `${esc(f.out?.name)} is ${WORD[f.out?.status] ?? 'out'}.`, bye: `${esc(f.out?.name)} is on a bye.`, empty: '', better: `Worth about ${f1(f.gain)} more projected points${f.close ? ', so it\'s close' : ''}.` }[f.why]}${f.form ? ` But ${esc(f.out.name)} has been scoring more lately, so this one is a coin flip.` : ''} Change it before ${time(f.by)}.</p>${table([[f.in, true, 'Start'], [f.out, false, 'Sit']])}`),
  hole: (f) => card(`Replace ${esc(f.out.name)}`, `<p>${f.out.bye ? 'He\'s on a bye' : `He's ${WORD[f.out.status] ?? 'out'}`} and nobody on your bench fits his spot. See pickups below.</p>`),
  plan(f) {
    const q = f.q, by = time(f.known); let s;
    if (f.late && !f.weak) s = `Start ${nm(f.late)}. You can wait for the inactive list, about ${by}.`;
    else if (f.late) s = `The inactive list comes out about ${by}. By then the only bench player who could still fill in is ${esc(f.late.name)}, projected ${f1(f.late.proj)}.`;
    else s = `The inactive list comes out about ${by}. By then nobody on your bench can still fill in.`;
    if (f.early) s += ` ${nm(f.early)} is better, but he plays ${time(f.early.at)}, so you'd have to choose before then.`;
    if (f.pickup) s += ` ${f.late && !f.weak ? 'A stronger backup' : 'To be covered'}: pick up ${nm(f.pickup)}${f.drop ? ` and drop ${esc(f.drop.name)}` : ''}.${f.moves ? ` He plays a different position, so move your other starters around to open a spot for him.` : ''}${claim(f.pickup)}`;
    return card(`If ${esc(q.name)} sits`, `<p>${s}</p>${table([[q, false, 'Questionable starter'], [f.late, false, 'Can wait'], [f.early, false, 'Plays earlier'], [f.pickup, true, 'Free agent']])}`);
  },
  pickup: (f) => card(`Pick up ${esc(f.in.name)}`, `<p>Projected to add ${f1(f.gain)} points${f.over ? ` by replacing ${esc(f.over.name)}` : ''}${f.drop ? `. Drop ${esc(f.drop.name)}` : ''}.${claim(f.in)}</p>${table([[f.in, true, f.in.own == null ? 'Free agent' : `Free agent, on ${f.in.own}% of teams`], [f.over, false, 'Your starter']])}`),
  defense(f) {
    const line = (d) => { const m = d.matchup; if (!m?.qb) return ''; const team = esc(d.opp);
      let s = m.mine ? `Defenses average <b>${f1(m.mine.avg)}</b> against ${team} with ${esc(m.qb)} (${games(m.mine.games)})` : `${esc(m.qb)} hasn't been ${team}'s main quarterback in a game yet`;
      const rest = m.other.slice(0, 2).map((o) => `${f1(o.avg)} against ${esc(o.qb)} (${games(o.games)}${m.otherStatus[o.qb] ? `, now ${WORD[m.otherStatus[o.qb]] ?? ''}` : ''})`);
      if (rest.length) s += `${m.mine ? ', compared with ' : '. Defenses average '}${rest.join(' and ')}`;
      const back = m.other.find((o) => m.otherStatus[o.qb] === 'QUESTIONABLE');
      return `${s}.${back ? ` ${esc(back.qb)} is questionable, so check whether he's back before kickoff.` : ''}`; };
    const best = f.mine.find((d) => d.id === f.pick);
    return card(f.change ? `Start the ${esc(best.name)}` : `Your defense: ${esc(best.name)}`, [...f.mine, ...f.free].map((d) => `<p>${nm(d)} ${d.home ? 'vs' : 'at'} ${esc(d.opp)}, projected ${f1(d.proj)}${f.free.includes(d) ? '. Free agent worth a look' : ''}. ${line(d)}</p>`).join(''));
  },
  qbchange: (f) => card(`${esc(f.p.name)} has a different quarterback`, `<p>${esc(f.qb)} is expected to start for ${esc(f.p.team)}. ${f.with.games ? `With him as the main passer, ${esc(f.p.name)} averages ${f1(f.with.pts)} points and ${f1(f.with.tgt)} targets (${games(f.with.games)}).` : `They haven't played a full game together this season.`} In his other ${games(f.without.games)}: ${f1(f.without.pts)} points and ${f1(f.without.tgt)} targets.</p>`),
  stash: (f) => card(`Stash ${esc(f.p.name)}`, `<p>He's next behind ${esc(f.behind)}${f.yours ? ', who you have' : ''}. Over the last two games ${esc(f.behind)} got ${f.leadShare}% of the backfield work and ${esc(f.p.name)} got ${f.share}%.${claim(f.p)}</p>`),
};
const PARTS = [['Lineup changes', ['hole', 'swap']], ['Questionable starters', ['plan']], ['Defense', ['defense']], ['Pickups', ['pickup']], ['Worth knowing', ['qbchange']], ['Stashes', ['stash']]];

// The AI's take: its summary, then the moves in its order. Move titles come from the cards, never from the AI.
const heading = (f) => DRAW[f.kind](f).match(/<h3>(.*?)<\/h3>/)[1];
export function drawAi(ai, r) {
  return `<section class="ai"><h2>The AI's take</h2>${ai.summary ? `<p>${esc(ai.summary)}</p>` : ''}${ai.steps.length ? `<ol>${ai.steps.map((s) => { const f = r.finds[Number(s.id.slice(1)) - 1]; return f ? `<li><b>${heading(f)}.</b> ${esc(s.why)}</li>` : ''; }).join('')}</ol>` : ''}<p class="sub">Written by AI from the numbers below and ESPN's injury reports. It can be wrong.</p></section>`;
}
export function draw(r) {
  const parts = PARTS.map(([title, kinds]) => [title, r.finds.filter((f) => kinds.includes(f.kind))]).filter(([, l]) => l.length);
  const moves = r.finds.some((f) => ['swap', 'hole'].includes(f.kind));
  return `<div class="score"><span>${esc(r.myTeam)}</span><span></span><span>${esc(r.oppTeam ?? 'No opponent')}</span><b>${f1(r.total)}</b><span class="muted">projected</span><b>${f1(r.oppTotal)}</b><p class="sub">Week ${r.week}. ${r.best - r.total >= 0.1 ? `Your best lineup projects to ${f1(r.best)}.` : 'Your lineup already projects as your best.'}${r.lastCall ? ' This is your league\'s last week, so there are no stashes.' : ''}</p></div>`
    + (moves ? '' : '<h2>Lineup changes</h2><p class="ok">No changes needed right now.</p>')
    + parts.map(([title, l]) => `<h2>${title}</h2>${l.map((f) => DRAW[f.kind](f)).join('')}`).join('')
    + `<h2>Best lineup right now</h2>${table(r.lineup.map((p) => [p, false, SLOT[p.slot]]))}`;
}

/* ---------- loading ---------- */
let acct, data, ai = null; // ai: { left } for people who have the AI, { locked } for everyone else, null if it can't be reached
const json = async (u) => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); };
async function siteData() {
  if (data) return data;
  const [stats, defense, back] = await Promise.all([json('../ask/data/stats.json'), json('../defense/data/defense.json'), fetch('../handcuffs/data/backfields.js', { cache: 'no-cache' }).then((r) => r.text())]);
  return (data = { stats, defense, backs: JSON.parse(back.slice(back.indexOf('{'), back.lastIndexOf('}') + 1)) });
}
async function call(body) {
  const { data: d, error } = await acct.sb.functions.invoke('api', { body });
  if (error || d?.error) throw new Error(d?.error ?? (await error.context?.json?.().catch(() => null))?.error ?? 'That didn\'t load. Try again in a minute.');
  return d;
}
async function callAi(body) {
  const { data: d, error } = await acct.sb.functions.invoke('ask', { body });
  if (!error && !d?.error) return d;
  const x = d?.error ? d : await error.context?.json?.().catch(() => null); throw Object.assign(new Error(x?.error ?? 'The AI didn\'t answer. Try again in a minute.'), { code: x?.code, left: x?.left });
}
function aiBox(note = '') {
  if (!ai) return;
  if (ai.locked) { $('ai').innerHTML = '<div class="lock"><b>The AI\'s take is coming soon.</b> It explains these moves and adds the latest injury reports. It\'ll be a paid extra. Everything below is free.</div>'; return; }
  const n = ai.left; $('ai').innerHTML = `<div class="ask"><button type="button" class="btn" id="aiGo"${n ? '' : ' disabled'}>Get the AI's take</button><span class="sub">${n ? `${n} left today` : 'None left today. More tomorrow.'}</span></div><p class="sub" role="status">${esc(note)}</p>`;
  $('aiGo').onclick = async () => {
    const team = $('league').value; $('aiGo').disabled = true; $('aiGo').textContent = 'Thinking…';
    try {
      const d = await callAi({ action: 'analyze', teamId: team, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }); ai.left = d.left; if ($('league').value !== team) return;
      $('out').innerHTML = `<div id="ai">${drawAi(d.ai, d.r)}</div>${draw(d.r)}`;
    } catch (e) { console.error(e); if (e.left != null) ai.left = e.left; if (e.code === 'daily_limit') ai.left = 0; if ($('ai')) aiBox(e.message); }
  };
}
async function run() {
  $('go').disabled = true; $('status').textContent = 'Checking your team…'; $('out').innerHTML = '';
  try {
    const [L, x] = await Promise.all([call({ action: 'analyze', teamId: $('league').value }), siteData()]);
    $('out').innerHTML = `<div id="ai"></div>${draw(analyze(L, x))}`; aiBox(); $('status').textContent = `Checked ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. Tap Analyze again after news.${L.platform === 'sleeper' ? ' Sleeper doesn\'t tell us who\'s on waivers, so check before you count on a pickup.' : ''}`;
  } catch (e) { console.error(e); $('status').textContent = e.message; }
  $('go').disabled = false;
}
async function start() {
  acct = await account().catch(() => null);
  if (!acct) { $('status').innerHTML = `<a href="../app/#link=analyze">Sign in and add your team</a>. You'll come back here after.`; return; }
  const { leagues } = await call({ action: 'linkedLeagues', everyTeam: true });
  if (!leagues.length) { $('status').innerHTML = '<a href="../app/#link=analyze">Add your team</a> to use this page. ESPN and Sleeper leagues work.'; return; }
  $('league').innerHTML = leagues.map((l) => `<option value="${esc(l.teamId)}">${esc(l.league)}: ${esc(l.team)}</option>`).join('');
  callAi({ action: 'limits' }).then((d) => { ai = d; if ($('ai') && !$('ai').innerHTML) aiBox(); }).catch((e) => { if (e.code === 'no_access') { ai = { locked: true }; if ($('ai')) aiBox(); } }); // nobody has bought it yet, so this is most people
  $('pick').hidden = false; $('go').onclick = run; $('league').onchange = () => { $('out').innerHTML = ''; $('status').textContent = ''; };
}
if ($('go')) start().catch((e) => { console.error(e); $('status').textContent = e.message; });
