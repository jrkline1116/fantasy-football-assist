// The "Your teams" strip under the menu on every tool page: shows linked teams and adds another from anywhere.
// Any link to app/#link opens the popup in add-league.js, so people stay on the page. If that can't load, the link still
// works: the Injury page links the league and sends them back.
import { account, hasSession } from './account.js?v=4';
const root = new URL('./', import.meta.url), here = location.pathname.slice(root.pathname.length).split('/')[0], KEY = 'ffa-teams';
const head = document.querySelector('.ffa-head'), el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const store = (fn) => { try { return fn(sessionStorage); } catch { return null; } };

// Every "link a league" link on the page opens the popup instead.
let opening = false;
document.addEventListener('click', async (e) => {
  const a = e.target.closest?.('a[href*="app/#link"]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); if (opening) return; opening = true;
  try { (await import('./add-league.js?v=2')).open(here, () => { store((s) => s.removeItem(KEY)); }); } catch (err) { console.error(err); location.href = a.href; }
  opening = false;
});

if (head && here) {
  const style = el('style', `.ffa-teams{background:var(--surface,#fff);border-bottom:1px solid var(--line,#d9dfe6);color:var(--ink,#17202b);font:500 14.5px/1.35 Barlow,"Segoe UI",Roboto,sans-serif}
.ffa-teams>div{max-width:1180px;margin:auto;padding:2px 16px;display:flex;flex-wrap:wrap;align-items:center;gap:0 16px;min-height:44px}
.ffa-teams span{overflow-wrap:anywhere}.ffa-teams .m{color:var(--muted,#566270)}
.ffa-teams a{display:inline-flex;align-items:center;min-height:44px;font-weight:600;color:var(--focus,#235fc0);text-decoration:none}.ffa-teams a:hover{text-decoration:underline}
.ffa-teams a:focus-visible{outline:2px solid var(--focus,#235fc0);outline-offset:-2px}`);
  const bar = el('section', '', 'ffa-teams'), row = el('div'), names = el('span'), add = el('a', 'Add a league');
  bar.setAttribute('aria-label', 'Your teams'); names.setAttribute('role', 'status');
  add.href = new URL(`app/#link=${here}`, root).href;
  document.head.append(style); row.append(names, add); bar.append(row); head.after(bar);

  const show = (list) => {
    const added = store((s) => { const a = s.getItem('ffa-added'); s.removeItem('ffa-added'); return a; });
    names.replaceChildren();
    if (added) names.append(el('b', `${added} added. `));
    if (list?.length) { names.append(el('span', 'Your teams: ', 'm'), list.join(', ')); add.textContent = 'Manage teams'; }
    else if (!added) { names.append(el('span', 'In an ESPN or Sleeper league?', 'm')); add.textContent = 'Add your league'; }
  };
  (async () => {
    if (!hasSession()) return show([]);
    const me = await account(); if (!me) return show([]);
    const saved = store((s) => JSON.parse(s.getItem(KEY)));
    if (saved?.user === me.user.id && Date.now() - saved.at < 6e5) return show(saved.list);
    const { data, error } = await me.sb.functions.invoke('api', { body: { action: 'linkedLeagues', everyTeam: true } });
    if (error || !data?.leagues) throw error ?? new Error('No list of leagues');
    const list = data.leagues.map((l) => (l.team === l.league ? l.league : `${l.team} (${l.league})`));
    store((s) => s.setItem(KEY, JSON.stringify({ user: me.user.id, at: Date.now(), list })));
    show(list);
  })().catch((e) => { console.error(e); names.replaceChildren(); }); // the button still works
}
