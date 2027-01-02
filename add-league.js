// The "Your teams" popup, opened from any page by teams.js: add a league or remove a team. Sign in, choose ESPN or Sleeper, pick your team, done.
// The page reloads at the end so its tools pick up the new league. It never leaves the page.
import { account, connect } from './account.js?v=4';
const root = new URL('./', import.meta.url), url = (p) => new URL(p, root).href;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ALL_OFF = { mode: 'off', tx_on: false, upside: false, news: false, practice: false, waiver: false, bye: false }; // the same as app.js: new accounts start with every alert off
let dlg, me, tool = '', stale = false, found = null, before = null, mine = [], changed = () => {};
const $ = (s) => dlg.querySelector(s), say = (m) => { const e = $('.err'); if (e) e.textContent = m; };

const CSS = `.ffa-dlg{--b:#1f4e8c;--o:#fff;width:min(480px,calc(100vw - 24px));max-height:calc(100dvh - 32px);overflow:auto;border:1px solid var(--line,#d9dfe6);border-radius:12px;background:var(--surface,#fff);color:var(--ink,#17202b);padding:20px;font:400 16px/1.5 Barlow,"Segoe UI",Roboto,sans-serif;text-align:left}
@media(prefers-color-scheme:dark){.ffa-dlg{--b:#7fafe6;--o:#0e151d}}
.ffa-dlg::backdrop{background:rgba(10,16,22,.6)}.ffa-dlg *{box-sizing:border-box}
.ffa-dlg h2{margin:0 44px 0 0;font:700 26px/1.1 "Barlow Condensed","Arial Narrow",sans-serif}.ffa-dlg p{margin:10px 0 0}.ffa-dlg ol{margin:10px 0 0;padding-left:22px}.ffa-dlg li{margin:4px 0}
.ffa-dlg .m{color:var(--muted,#566270);font-size:14.5px}.ffa-dlg .err{color:var(--bad,#b3261e);font-weight:600;min-height:24px}
.ffa-dlg label{display:block;font-weight:600;margin:14px 0 6px}.ffa-dlg input{width:100%;font:inherit;font-size:16px;color:inherit;min-height:46px;padding:8px 12px;border:1px solid var(--line,#b9c2cc);border-radius:8px;background:var(--bg,#eef1f4)}
.ffa-dlg button{font:600 16px/1.2 Barlow,"Segoe UI",Roboto,sans-serif;min-height:46px;padding:8px 18px;border-radius:8px;border:1px solid var(--line,#b9c2cc);background:none;color:inherit;cursor:pointer}
.ffa-dlg button.go{background:var(--b);border-color:var(--b);color:var(--o)}.ffa-dlg button:disabled{opacity:.6}.ffa-dlg .big{display:grid;gap:10px;margin-top:16px}.ffa-dlg .act{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
.ffa-dlg .x{position:absolute;top:10px;right:10px;min-width:44px;min-height:44px;padding:0;border:0;font-size:22px}.ffa-dlg a{color:var(--focus,#235fc0)}
.ffa-dlg .row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;border-top:1px solid var(--line,#d9dfe6)}.ffa-dlg .row span{min-width:0;overflow-wrap:anywhere}.ffa-dlg .row small{display:block;color:var(--muted,#566270);font-size:14px}.ffa-dlg .list{margin-top:14px}
.ffa-dlg :focus-visible{outline:2px solid var(--focus,#235fc0);outline-offset:2px}`;

function show(html, focus) {
  dlg.innerHTML = `<button type="button" class="x" data-do="close" aria-label="Close">×</button>${html}<p class="err" role="alert"></p>`;
  $('h2').id = 'ffa-dlg-t'; if (!dlg.open) dlg.showModal(); (focus && $(focus) || $('h2 ~ * button, h2 ~ button'))?.focus();
}
async function api(action, body = {}) {
  const { data, error } = await me.sb.functions.invoke('api', { body: { action, ...body } });
  if (error) { let m; try { m = (await error.context.json()).error; } catch { /* no message */ } throw new Error(m || "That didn't go through. Check your connection and try again."); }
  if (data?.error) throw new Error(data.error);
  return data;
}

// Why a sign-in email didn't go out, in plain words. If sending itself failed, it also tells the site owner, and the answer says whether
// the day's email limit is the likely cause. That limit starts over at midnight UTC, shown here in the visitor's own time. Same as app/app.js.
async function mailError(sb, error) {
  const m = error.message ?? '';
  if (/seconds|security/i.test(m)) return 'Too many sign-in emails in a short time. Wait a minute and try again.';
  if (error.code === 'over_email_send_rate_limit' || /email rate limit|error sending/i.test(m)) {
    const capped = await Promise.race([sb.rpc('signin_email_failed').then((r) => r.data === true, () => false), new Promise((r) => setTimeout(r, 5000, false))]);
    if (!capped) return "We couldn't send the sign-in email. Please try again in a few minutes. Tools that don't need an account still work.";
    const now = new Date(), reset = new Date(now); reset.setUTCHours(24, 0, 0, 0);
    const day = reset.toDateString() === now.toDateString() ? 'today' : 'tomorrow', time = reset.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `We've reached today's limit for sign-in emails. Please try again after ${time} ${day}. Tools that don't need an account still work.`;
  }
  return /rate/i.test(m) ? 'Too many tries in a short time. Wait a few minutes and try again.' : m;
}

const SCREEN = {
  email: () => show(`<h2>Add a league</h2><p>First, sign in so your leagues are saved. We'll email you a code. New here? This makes your free account.</p><form data-do="send"><label for="ffa-em">Email</label><input type="email" id="ffa-em" autocomplete="email" required value="${esc(read('fit-email'))}"><div class="act"><button class="go">Email me a code</button></div></form><p class="m">By signing in you agree to the <a href="${url('terms.html')}" target="_blank">terms</a> and <a href="${url('privacy.html')}" target="_blank">privacy policy</a>.</p>`, '#ffa-em'),
  code: (email) => show(`<h2>Check your email</h2><p>We sent a code to <b>${esc(email)}</b>. If you don't see it, check your spam folder.</p><form data-do="verify" data-email="${esc(email)}"><label for="ffa-otp">Code</label><input type="text" id="ffa-otp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required><div class="act"><button class="go">Sign in</button><button type="button" data-do="again">Use a different email</button></div></form>`, '#ffa-otp'),
  pick: () => show(`<h2>${mine.length ? 'Your teams' : 'Add a league'}</h2>${mine.length ? `<div class="list">${mine.map((t) => `<div class="row"><span>${esc(t.name)}<small>${esc(t.league)}</small></span><button type="button" data-do="ask" data-id="${esc(t.id)}" aria-label="Remove ${esc(t.name)}">Remove</button></div>`).join('')}</div>` : ''}<p>${mine.length ? '<b>Add a league.</b> Where does it play?' : 'Add it once and every tool on the site can use it. Where does your league play?'}</p><div class="big"><button type="button" class="go" data-do="espn">ESPN</button><button type="button" class="go" data-do="sleeper">Sleeper</button></div><p class="m">Yahoo is coming later.</p>`),
  ask: (t) => show(`<h2>Remove ${esc(t.name)}?</h2><p>It comes off every tool on this site, along with its alerts, if/then rules and automatic Points to Win targets. Nothing changes in your ESPN or Sleeper league, and you can add it back later.</p><div class="act"><button type="button" data-do="pick">Keep it</button><button type="button" class="go" data-do="remove" data-id="${esc(t.id)}">Remove team</button></div>`),
  sleeper: () => show(`<h2>Sleeper league</h2><form data-do="find"><label for="ffa-su">Sleeper username</label><input type="text" id="ffa-su" autocomplete="off" autocapitalize="off" spellcheck="false" required><p class="m">Use your username, not your email.</p><div class="act"><button class="go">Find my leagues</button><button type="button" data-do="pick">Back</button></div></form><div class="list"></div>`, '#ffa-su'),
  espn: (v = '') => show(`<h2>ESPN league</h2><form data-do="espnGo"><label for="ffa-el">League web address</label><input type="text" id="ffa-el" autocomplete="off" autocapitalize="off" spellcheck="false" required placeholder="https://fantasy.espn.com/football/league?leagueId=…" value="${esc(v)}"><p class="m">Open your league at fantasy.espn.com in a browser and copy the whole address.</p><div class="act"><button class="go">Add league</button><button type="button" data-do="pick">Back</button></div></form><p class="m">Private league with the ESPN Connect extension? <button type="button" data-do="private" style="min-height:44px;padding:4px 10px">See the steps</button></p>`, '#ffa-el'),
  private(v = '') {
    // the extension finishes in a new tab on the Injury page; this sends that tab back to this tool
    if (tool) try { localStorage.setItem('ffa-return', JSON.stringify({ to: tool, at: Date.now() })); } catch { /* ignore */ }
    const store = window.FIT_CONFIG?.ESPN_EXTENSION_URL;
    show(`<h2>Private ESPN league</h2><p>ESPN won't show a private league without your permission. Do one of these:</p><p><b>On a computer, with the extension</b></p><ol>${store ? `<li>Add <a href="${esc(store)}" target="_blank" rel="noopener">ESPN Connect</a> to Chrome.</li>` : ''}<li>Open your league at <a href="https://fantasy.espn.com/football/" target="_blank" rel="noopener">fantasy.espn.com</a>.</li><li>Click the ESPN Connect extension and choose <b>Fantasy Football Assist</b>.</li><li>Click <b>Link league</b> in the tab that opens.</li></ol><p><b>Or ask your commissioner</b> to make the league public: LM Tools, Basic Settings, Edit, then set Make League Viewable to Public to Yes. Then add the address here.</p><div class="act"><button type="button" class="go" data-do="espn" data-v="${esc(v)}">I have the address</button></div><p class="m">No extension? <a href="${url(`app/#link=${tool}`)}" data-leave>Other ways to link a private league</a></p>`);
  },
  team: (r, code) => show(`<h2>Which team is yours?</h2><p class="m">${esc(r.league.name)}</p><div class="list">${r.teams.map((t) => `<div class="row"><span>${esc(t.name)}<small>${esc(t.manager ?? '')}</small></span><button type="button" data-do="claim" data-id="${esc(t.id)}" data-name="${esc(t.name)}" data-code="${esc(code)}">This is me</button></div>`).join('')}</div>`),
};
const read = (k) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };

async function finish(name) {
  changed(); try { if (tool) sessionStorage.setItem('ffa-added', name); localStorage.removeItem('ffa-return'); } catch { /* ignore */ }
  stale = false; show(`<h2>${esc(name)} added</h2><p>Every tool on the site can use it now. Refreshing this page…</p>`); setTimeout(() => location.reload(), 900);
}
const linked = async (r, name) => (r.teamId ? finish(name) : SCREEN.team(await api('leagueForInvite', { code: r.inviteCode }), r.inviteCode));

// every team on the account, including ones kept by hand
async function loadMine() {
  before = await count();
  const { data, error } = await me.sb.from('user_teams').select('id,name').order('sort').order('created_at'); if (error) throw error;
  mine = data.map((t) => { const l = before?.find((x) => x.teamId === t.id); return { ...t, league: l ? `${l.league} · ${l.platform === 'espn' ? 'ESPN' : 'Sleeper'}` : 'Not synced with a league' }; });
}

const DO = {
  ask: (b) => SCREEN.ask(mine.find((t) => t.id === b.dataset.id)),
  async remove(b) {
    const { error } = await me.sb.from('user_teams').delete().eq('id', b.dataset.id); if (error) throw new Error("That didn't go through. Try again in a minute.");
    changed(); stale = true; await loadMine(); SCREEN.pick();
  },
  close: () => dlg.close(), again: () => SCREEN.email(), pick: () => SCREEN.pick(), sleeper: () => SCREEN.sleeper(), espn: (b) => SCREEN.espn(b.dataset.v), private: () => SCREEN.private($('#ffa-el')?.value),
  async send() {
    const email = $('#ffa-em').value.trim(), sb = await connect(), { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: url('app/') } });
    if (error) throw new Error(await mailError(sb, error));
    try { localStorage.setItem('fit-email', email); } catch { /* ignore */ } SCREEN.code(email);
  },
  async verify(f) {
    const sb = await connect(), token = $('#ffa-otp').value.replace(/\D/g, ''); if (token.length < 6) throw new Error('Enter the code from the email.');
    const { error } = await sb.auth.verifyOtp({ email: f.dataset.email, token, type: 'email' });
    if (error) throw new Error(/expired|invalid/i.test(error.message) ? "That code didn't work or has expired. Check that you used the newest email." : error.message);
    stale = true; me = await account();
    const { data: set, error: e2 } = await sb.from('user_settings').select('user_id').maybeSingle(); if (e2) throw e2;
    if (!set) { const { error: e3 } = await sb.from('user_settings').insert({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Phoenix', ...ALL_OFF }); if (e3) throw e3; }
    await loadMine(); SCREEN.pick();
  },
  async find() {
    found = await api('sleeperLeagues', { username: $('#ffa-su').value.trim() });
    $('.list').innerHTML = found.leagues.length ? found.leagues.map((l) => `<div class="row"><span>${esc(l.name)}<small>${esc(l.teams)} teams</small></span><button type="button" data-do="sleeperGo" data-id="${esc(l.id)}" data-name="${esc(l.name)}" aria-label="Add ${esc(l.name)}">Add</button></div>`).join('') : `<p>No ${esc(found.season)} leagues found for that username.</p>`;
  },
  sleeperGo: async (b) => linked(await api('linkLeague', { platform: 'sleeper', league: b.dataset.id, sleeperUserId: found?.sleeperUserId }), b.dataset.name),
  async espnGo() {
    const v = $('#ffa-el').value.trim(); if (!/leagueId=\d+|^\d{3,12}$/i.test(v)) throw new Error("Paste your league's web address. It should contain leagueId= and a number.");
    try { await linked(await api('linkLeague', { platform: 'espn', league: v }), 'ESPN league'); } catch (e) { if (/private/i.test(e.message)) return SCREEN.private(v); throw e; }
  },
  async claim(b) { await api('claimTeam', { leagueTeamId: b.dataset.id, code: b.dataset.code }); await finish(b.dataset.name); },
};
async function act(name, el, button) {
  say(''); if (button) button.disabled = true;
  try { await DO[name](el); } catch (e) { console.error(e); say(e.message); }
  if (button?.isConnected) button.disabled = false;
}
const count = async () => { try { return (await api('linkedLeagues', { everyTeam: true })).leagues; } catch { return null; } };

export async function open(from, onChange) {
  tool = from ?? ''; changed = onChange ?? changed;
  if (!dlg) {
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    dlg = document.createElement('dialog'); dlg.className = 'ffa-dlg'; dlg.setAttribute('aria-labelledby', 'ffa-dlg-t'); document.body.append(dlg);
    dlg.addEventListener('click', (e) => { if (e.target.closest('[data-leave]')) { e.stopPropagation(); return; } const b = e.target.closest('button[data-do]'); if (b) act(b.dataset.do, b, b); });
    dlg.addEventListener('submit', (e) => { e.preventDefault(); act(e.target.dataset.do, e.target, e.target.querySelector('.go')); });
    dlg.addEventListener('close', () => { if (stale) location.reload(); }); // signed in or removed a team: the page's tools need to know
    // back from linking with the extension in another tab
    document.addEventListener('visibilitychange', async () => { if (document.visibilityState !== 'visible' || !dlg.open || !me || !before) return; const now = await count(), fresh = now?.find((l) => !before.some((b) => b.teamId === l.teamId)); if (fresh) finish(fresh.team); });
  }
  me = await account(); if (!me) { before = []; return SCREEN.email(); }
  show('<h2>Your teams</h2><p>Loading…</p>'); try { await loadMine(); } catch (e) { console.error(e); mine = []; } SCREEN.pick();
}
