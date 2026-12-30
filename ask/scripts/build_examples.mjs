// Builds ask/examples/index.html: real questions with their finished tables, so people (and Google) can see
// what these splits show without signing in. No AI and no cost: the numbers and sentences come from ask-stats.js,
// which is a copy of the server's _shared/ask-stats.js in fantasy-injury-tracker. Change both together.
// Run: node ask/scripts/build_examples.mjs   (the "Update Ask tab stats" job runs it after the stats)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { defenseLookup, lookup, open, plain, through } from './ask-stats.js';

const ask = new URL('../', import.meta.url), read = (f) => readFileSync(new URL(f, ask), 'utf8');
const db = open(JSON.parse(read('data/stats.json')), JSON.parse(read('data/events.json')).events);

// Pick new ones each season. An example whose player or teammate can't be found is left out.
const EXAMPLES = [
  ['With a different quarterback', [
    ['How has DK Metcalf done with Aaron Rodgers compared to Mason Rudolph?', { player: 'DK Metcalf', groups: [{ passer: 'Aaron Rodgers' }, { passer: 'Mason Rudolph' }] }],
    ['Is DeVonta Smith better with Tanner McKee or Joe Milton?', { player: 'DeVonta Smith', groups: [{ passer: 'Tanner McKee' }, { passer: 'Joe Milton' }] }],
    ['How has Jaxon Smith-Njigba done with Sam Darnold and with Drew Lock?', { player: 'Jaxon Smith-Njigba', groups: [{ passer: 'Sam Darnold' }, { passer: 'Drew Lock' }] }],
    ['How has Reggie Virgil done with Carson Beck compared to Kedon Slovis?', { player: 'Reggie Virgil', groups: [{ passer: 'Carson Beck' }, { passer: 'Kedon Slovis' }] }],
  ]],
  ['Without a teammate', [
    ['How does Rhamondre Stevenson do when Drake Maye is out?', { player: 'Rhamondre Stevenson', groups: [{ with_teammate: 'Drake Maye' }, { without_teammate: 'Drake Maye' }] }],
    ["How does Ja'Marr Chase do without Tee Higgins?", { player: "Ja'Marr Chase", groups: [{ with_teammate: 'Tee Higgins' }, { without_teammate: 'Tee Higgins' }] }],
    ['How does Brock Purdy do without Deebo Samuel?', { player: 'Brock Purdy', groups: [{ with_teammate: 'Deebo Samuel' }, { without_teammate: 'Deebo Samuel' }] }],
  ]],
  ['Team defenses', [
    ['How do fantasy defenses score against the Colts by quarterback?', { offense: 'IND', by_quarterback: true }],
    ['How do fantasy defenses score against the Ravens by quarterback?', { offense: 'BAL', by_quarterback: true }],
    ['How have defenses done against the Chiefs without Kenneth Walker?', { offense: 'KC', groups: [{ with_player: 'Kenneth Walker' }, { without_player: 'Kenneth Walker' }] }],
  ]],
  ['Since something changed', [
    ["How has Ladd McConkey's usage changed since the Chargers fired their offensive coordinator?", { player: 'Ladd McConkey', event_id: '2026-LAC-OC' }],
    ["How has Blake Corum's workload changed since Week 9?", { player: 'Blake Corum', groups: [{ from_week: 1, to_week: 8 }, { from_week: 9 }] }],
    ["How has George Pickens' season changed since Week 9?", { player: 'George Pickens', groups: [{ from_week: 1, to_week: 8 }, { from_week: 9 }] }],
  ]],
];
const FEWEST = 5; // fewer than this (a new season, say) and last time's page stays up

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const table = (r) => `<div class="scroll"><table class="main"><thead><tr><th scope="col">Stat</th>${r.rows.map((x) => `<th scope="col">${esc(x.label)}</th>`).join('')}</tr></thead><tbody>${[['Weeks', r.rows.map((x) => x.weeks)], ...r.columns.map((c, i) => [c, r.rows.map((x) => x.cells[i])])].map(([name, cells]) => `<tr><th scope="row">${esc(name)}</th>${cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const log = ({ columns, rows }, title) => `<details><summary>Week by week</summary><div class="scroll" tabindex="0" role="region" aria-label="${esc(title)} week by week"><table class="log"><thead><tr>${columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
// Who was missing reads better as a list than as a column off the edge of a phone.
const slim = ({ columns, rows }) => (/missing$/.test(columns.at(-1)) ? { columns: columns.slice(0, -1), rows: rows.map((r) => r.slice(0, -1)) } : { columns, rows });
const missing = (r) => (r.context?.length ? `<details><summary>Key players who were missing</summary><ul class="notes">${r.context.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></details>` : '');
const card = (q, r) => `<article><h3 class="q">${esc(q)}</h3>
<p class="say">${esc(plain(r))}</p>
<div class="res"><p class="cover"><b>${esc(r.title)}</b>, ${esc(r.subtitle)}. ${esc(r.weeks)}.</p>
${r.warnings.length ? `<div class="warn">${r.warnings.map((w) => `<p>${esc(w)}</p>`).join('')}</div>\n` : ''}${table(r)}
${log(slim(r.log), r.title)}
${missing(r)}
${r.notes.length ? `<ul class="notes">${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</div></article>`;

const parts = EXAMPLES.map(([title, list]) => [title, list.map(([q, req]) => [q, (req.offense ? defenseLookup : lookup)(db, req)]).filter(([q, r]) => {
  const ok = r.ok && r.rows.every((x) => x.weeks !== 'None');
  if (!ok) console.log(`Left out: ${q} ${r.message ?? 'No games on one side.'}`);
  return ok;
})]).filter(([, list]) => list.length);
const count = parts.reduce((n, [, l]) => n + l.length, 0);
if (count < FEWEST) { console.log(`Only ${count} examples worked, so the page wasn't changed.`); process.exit(existsSync(new URL('examples/index.html', ask)) ? 0 : 1); }

// The header, footer and styles come from ask/index.html, one folder up.
const page = read('index.html').replaceAll('"./"', '"../"').replace(/(href|src)="\.\.\/(?!")/g, '$1="../../').replace(/<a class="ffa-logo" href="\.\.\/"/, '<a class="ffa-logo" href="../../"').replace(/<a href="\.\.\/">Home/, '<a href="../../">Home');
const between = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); if (i < 0 || j < 0) throw new Error(`ask/index.html has no ${a}`); return page.slice(i, j + b.length); };
const season = db.raw.season, title = `${season} Fantasy Football Splits: Players by Quarterback, Teammate and Week`;
const about = `Real ${season} splits with full tables: receivers by quarterback, players without a key teammate, and usage before and after a change. Free from Fantasy Football Assist.`;
const url = 'https://fantasyfootballassist.com/ask/examples/';
const links = [...between('<link rel="icon"', '</head>').matchAll(/<(?:link|meta)[^>]*>/g)].map((m) => m[0]).filter((l) => !/ask\.css/.test(l)).join('\n  ');
const css = page.match(/ask\.css\?v=\d+/)[0];
const html = `<!doctype html>
<!-- Made by ask/scripts/build_examples.mjs. Edit that file, not this one. -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(title)} | Fantasy Football Assist</title>
  <meta name="description" content="${esc(about)}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(about)}">
  <meta property="og:image" content="https://fantasyfootballassist.com/og-image.png">
  <meta name="twitter:card" content="summary_large_image">
  ${links}
  <link rel="stylesheet" href="../${css}">
</head>
<body>
  ${between('<header class="ffa-head">', '</header>').replace(' aria-current="page"', '')}
  <main class="ex">
    <h1>${season} player splits</h1>
    <p class="lead">Season averages hide a lot. These ${count} questions split a season by who was at quarterback, who was out, or when something changed.</p>
    <p class="muted">${esc(through(db))}. Updated as new games come in.</p>
${parts.map(([t, list]) => `    <section><h2>${esc(t)}</h2>\n${list.map(([q, r]) => card(q, r)).join('\n')}\n    </section>`).join('\n')}
    <section class="how">
      <h2>How to read these</h2>
      <ul>
        <li><b>Look at the number of games first.</b> A split with a warning on it is a small sample, and one long touchdown can change the answer.</li>
        <li><b>Usage tells you more than points.</b> Targets, carries and snaps show what a team is trying to do. Points also depend on touchdowns, which jump around from week to week.</li>
        <li><b>Quarterback splits count throws, not games.</b> If two quarterbacks played in the same game, each target goes to the one who threw it.</li>
        <li><b>A split doesn't say why.</b> A player's numbers can change because of the opponent, the score or an injury, not only the change in the question.</li>
      </ul>
      <h2>Where the numbers come from</h2>
      <p>This site's own code counts every number from play-by-play and box scores, regular season only. Player points are PPR: one point per catch, one per 10 rushing or receiving yards, and six per rushing or receiving touchdown. Quarterbacks get one per 25 passing yards and four per passing touchdown, and lose two for an interception or lost fumble. Defense points use ESPN's standard settings, and each game counts for the quarterback who played the most snaps. Absences come from weekly rosters and injury reports. The one-line answers are written by that code too.</p>
      <p class="muted">Stats from <a href="https://github.com/nflverse/nflverse-data" rel="noopener">nflverse</a>, used under <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>, with totals and averages added here.</p>
      <h2>More on usage and matchups</h2>
      <ul><li><a href="../../handcuffs/">Every team's backfield and its handcuff</a></li><li><a href="../../guides/when-the-starter-sits.html">What handcuffs score when the starter sits</a></li><li><a href="../../guides/wind-and-fantasy.html">How much wind hurts fantasy football</a></li></ul>
    </section>
  </main>
  ${between('<footer class="ffa-foot">', '</footer>')}
</body>
</html>
`;
mkdirSync(new URL('examples/', ask), { recursive: true });
writeFileSync(new URL('examples/index.html', ask), html);
console.log(`Wrote ${count} examples, ${through(db)}.`);
