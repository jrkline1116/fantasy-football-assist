// Ask tab (private beta). Sends a question to the `ask` server function and shows the table it returns.
// The server decides who may use it: this page only shows the result. No numbers are worked out here.
import { account } from '../account.js?v=4';

const TRIES = ['How do defenses score against the Colts by quarterback?', 'Which defense should I play this week, Bengals or Browns?', 'How has Reggie Virgil done with Beck compared to Slovis?', "How has Ladd McConkey's usage changed since the Chargers fired their OC?", "How does Ja'Marr Chase do without Tee Higgins?"];
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; };
let sb = null;

async function ask(body) {
  const { data, error } = await sb.functions.invoke('ask', { body });
  if (!error) return data;
  const reply = await error.context?.json?.().catch(() => null);
  throw Object.assign(new Error(reply?.error ?? "Couldn't reach the server. Check your connection and try again."), { code: reply?.code });
}

function usage(month, left) {
  const cost = month.cost < 0.01 && month.cost > 0 ? 'under $0.01' : `$${month.cost.toFixed(2)}`;
  $('use').textContent = `${left != null ? `${left} left today. ` : ''}This month: ${month.questions} question${month.questions === 1 ? '' : 's'}, ${cost}`;
}

// Stats down the side and groups across the top, so it fits a phone.
function mainTable(r) {
  return el('table', { className: 'main' },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col', textContent: 'Stat' }), ...r.rows.map((x) => el('th', { scope: 'col', textContent: x.label })))),
    el('tbody', {}, ...[['Weeks', (x) => x.weeks], ...r.columns.map((c, i) => [c, (x) => x.cells[i]])].map(([name, get]) => el('tr', {}, el('th', { scope: 'row', textContent: name }), ...r.rows.map((x) => el('td', { textContent: get(x) }))))));
}
function logTable({ columns, rows }) {
  return el('table', { className: `log${/missing$/.test(columns.at(-1)) ? ' ctx' : ''}` }, el('thead', {}, el('tr', {}, ...columns.map((c) => el('th', { scope: 'col', textContent: c })))),
    el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', { textContent: c }))))));
}
function result(r) {
  return el('section', { className: 'res' },
    el('h3', {}, r.title, el('small', { textContent: r.subtitle })),
    el('p', { className: 'cover' }, el('b', { textContent: r.weeks }), `. ${r.through}.`),
    r.warnings.length ? el('div', { className: 'warn' }, ...r.warnings.map((w) => el('p', { textContent: w }))) : null,
    el('div', { className: 'scroll' }, mainTable(r)),
    r.log.rows.length ? el('details', { open: r.kind === 'defense' }, el('summary', { textContent: 'Week by week, and who was missing' }), el('div', { className: 'scroll', tabIndex: 0, role: 'region', ariaLabel: `${r.title} week by week` }, logTable(r.log))) : null,
    r.notes.length ? el('ul', { className: 'notes' }, ...r.notes.map((n) => el('li', { textContent: n }))) : null);
}

async function send(question) {
  if ($('go').disabled) return;
  $('go').disabled = true; $('go').textContent = 'Looking…';
  const card = el('article', {}, el('h2', { textContent: question }), el('p', { className: 'say muted', textContent: 'Looking it up…' }));
  $('list').prepend(card);
  try {
    const a = await ask({ action: 'ask', question });
    card.replaceChildren(card.firstChild, el('p', { className: 'say', textContent: a.answer }), ...a.results.map(result));
    usage(a.month, a.left);
    if ($('q').value.trim() === question) $('q').value = '';
  } catch (e) {
    card.lastChild.className = 'say bad'; card.lastChild.textContent = e.message;
  } finally { $('go').disabled = false; $('go').textContent = 'Ask'; }
}

// For everyone who doesn't have it: what it does, with a real example, and that it isn't open yet.
function locked(signIn) {
  $('gate').replaceChildren(el('section', { className: 'lock' }, el('h2', { textContent: 'Coming soon' }), el('p', { textContent: 'Ask isn\'t open yet. Every other tool on the site is ready to use.' }),
    el('p', {}, el('b', { textContent: 'You\'ll be able to ask things like:' })), el('ul', {}, ...TRIES.map((t) => el('li', { textContent: t }))),
    el('p', {}, el('a', { href: '../analyze/', textContent: 'Try Analyze' }), ' for free lineup and pickup suggestions.'), signIn ? el('p', { className: 'muted' }, 'Already have it? ', el('a', { href: '../app/#link=ask', textContent: 'Sign in' })) : null));
}
function gate(text, link) { $('gate').replaceChildren(el('p', { textContent: text }), link ? el('a', { className: 'btn', href: '../app/#link=ask', textContent: 'Sign in' }) : ''); }

async function start() {
  try {
    const a = await account();
    if (!a) return locked(true);
    sb = a.sb;
    const s = await ask({ action: 'status' });
    $('gate').hidden = true; $('form').hidden = false;
    usage(s.month);
    $('tries').replaceChildren(...TRIES.map((t) => el('button', { type: 'button', textContent: t, onclick: () => { $('q').value = t; send(t); } })));
  } catch (e) {
    console.error(e);
    if (e.code === 'no_access') locked(); else gate(e.message, e.code === 'signed_out');
  }
}
$('form').addEventListener('submit', (e) => { e.preventDefault(); const q = $('q').value.replace(/\s+/g, ' ').trim(); if (q.length < 5) { $('q').focus(); return; } send(q); });
$('q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('form').requestSubmit(); } });
start();
