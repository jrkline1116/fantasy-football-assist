"""Writes every backfield as a plain table into handcuffs/index.html, between the SNAPSHOT markers.
The cards on that page are drawn by JavaScript, so this gives readers and search engines the same facts as text.
Run after build_data.py. If the data hasn't changed, the page doesn't change.
"""
import html, json, os, re
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
raw = open(os.path.join(ROOT, 'data', 'backfields.js'), encoding='utf-8').read()
D = json.loads(raw[raw.index('{'):raw.rindex('}') + 1])
esc = html.escape
TIER = {'every': 'Every down', 'split': 'Split', 'committee': 'Committee'}
week = D['through_week'] - 1 if 0 < len(D['partial_week']) < 28 else D['through_week']

EVERY = D['rules']['every_down']
span = lambda p: 0 if p['share'] >= EVERY else 4 if (p.get('l4') or 0) >= EVERY else 2 if (p.get('l2') or 0) >= EVERY else 0   # every-down lately, not on the season
work = lambda p: p[f'l{span(p)}'] if span(p) else p['share']
def cell(p):
    if not p: return '<td>–</td>'
    st = f" ({esc(p['status']['label'].lower())})" if p.get('status') else ''
    return f"<td>{esc(p['name'])}, {p['share']:.0f}%{f" ({p['l2']:.0f}% last 2 games)" if p.get('l2') is not None else ''}{st}</td>"
rows, owned = [], []
for t in D['teams']:
    by = {p['id']: p for p in t['backs']}
    backs = t['backs']   # already in order of current work
    lead = by.get(t['starter']) or (backs[0] if backs else None)
    nxt = by.get(t['handcuff']) or next((p for p in backs if p is not lead), None)
    rows.append(f"<tr><th scope=\"row\">{esc(t['name'])}</th><td>{TIER[t['tier']]}</td>{cell(lead)}{cell(nxt)}</tr>")
    if t['starter'] and t['handcuff']: owned.append((by[t['starter']], by[t['handcuff']], t))
owned.sort(key=lambda x: -work(x[0]))
items = ''.join(f"<li><b>{esc(h['name'])}</b> behind {esc(s['name'])} ({esc(t['name'])}), who has {work(s):.0f}% of the work{f' over the last {span(s)} games' if span(s) else ''} and averages {s['ppg']['half']:.1f} half-PPR points a game.</li>" for s, h, t in owned[:8])
n = {k: sum(t['tier'] == k for t in D['teams']) for k in TIER}
out = f'''<!-- SNAPSHOT:START -->
  <section class="about glance" id="at-a-glance" aria-labelledby="glanceTitle">
    <h2 id="glanceTitle">Every NFL backfield through Week {week}, {D['season']}</h2>
    <p>{n['every']} teams have an every-down back, {n['split']} split the work between two and {n['committee'] or 'none'} use a committee. The percentage is each back's share of his team's running back carries plus targets in games he played, so a team's numbers can add up to more than 100%.</p>
    <h3>Handcuffs with the biggest job waiting</h3>
    <ol>{items}</ol>
    <p>How often does the backup really take over? <a href="../guides/when-the-starter-sits.html">We checked ten seasons of games</a>.</p>
    <div class="glance-scroll" tabindex="0" role="region" aria-label="Every backfield"><table><thead><tr><th scope="col">Team</th><th scope="col">Type</th><th scope="col">Lead back</th><th scope="col">Next in line</th></tr></thead>
    <tbody>{''.join(rows)}</tbody></table></div>
  </section>
  <!-- SNAPSHOT:END -->'''
path = os.path.join(ROOT, 'index.html')
page = open(path, encoding='utf-8').read()
new, k = re.subn(r'<!-- SNAPSHOT:START -->.*?<!-- SNAPSHOT:END -->', lambda _: out, page, flags=re.S)
if k != 1: raise SystemExit('SNAPSHOT markers not found in handcuffs/index.html')
if new != page: open(path, 'w', encoding='utf-8').write(new)
print(f'Snapshot: {len(rows)} teams, {len(owned)} handcuffs, through Week {week}.')
