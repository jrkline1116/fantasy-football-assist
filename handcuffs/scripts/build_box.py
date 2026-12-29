"""Writes one small file per week with every game's carries, targets and snaps, for the Box scores view.

usage:
  python3 scripts/build_box.py                          # downloads this season's nflverse files
  python3 scripts/build_box.py STATS SNAPS GAMES OUTDIR # use local CSVs
"""
import csv, sys, json, os, re, datetime, tempfile, urllib.request, urllib.error
from collections import defaultdict

if len(sys.argv) >= 5:
    STATS, SNAPS, GAMES, OUT = sys.argv[1:5]
else:
    today = datetime.date.today()
    yr = today.year if today.month >= 8 else today.year - 1
    base = 'https://github.com/nflverse/nflverse-data/releases/download'
    tmp = tempfile.mkdtemp()
    paths = []
    for rel in (f'stats_player/stats_player_week_{yr}.csv', f'snap_counts/snap_counts_{yr}.csv', 'schedules/games.csv'):
        dest = os.path.join(tmp, os.path.basename(rel))
        try:
            urllib.request.urlretrieve(f'{base}/{rel}', dest)
        except urllib.error.HTTPError as e:
            if e.code != 404: raise
            if 'stats_player' in rel:
                if today.month not in (8, 9): raise
                print("This season's stats are not out yet. Leaving last season's box scores up.")
                sys.exit(0)
            dest = None   # snaps can come out later than the stats
        paths.append(dest)
    STATS, SNAPS, GAMES = paths
    OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'box')

num = lambda r, k: float(r.get(k) or 0)
norm = lambda s: re.sub(r'\b(jr|sr|ii|iii|iv|v)$', '', re.sub(r'[^a-z ]', '', s.lower().replace('-', ' ')).strip()).strip()

snaps = {}
if SNAPS:
    for r in csv.DictReader(open(SNAPS, encoding='utf-8')):
        if r['game_type'] == 'REG': snaps[int(r['week']), r['team'], norm(r['player'])] = round(100 * num(r, 'offense_pct'))

box = defaultdict(lambda: defaultdict(list))   # week -> team -> players
season = None
for r in csv.DictReader(open(STATS, encoding='utf-8')):
    if r['season_type'] != 'REG' or r['position'] not in ('QB', 'RB', 'FB', 'WR', 'TE'): continue
    season = int(r['season']); w = int(r['week'])
    snap = snaps.get((w, r['team'], norm(r['player_display_name'])))
    car, tgt = int(num(r, 'carries')), int(num(r, 'targets'))
    if not car and not tgt and not (r['position'] == 'RB' and snap): continue
    box[w][r['team']].append(dict(n=r['player_display_name'], p=r['position'], s=snap, c=car, ry=int(num(r, 'rushing_yards')),
        t=tgt, r=int(num(r, 'receptions')), y=int(num(r, 'receiving_yards')), td=int(num(r, 'rushing_tds') + num(r, 'receiving_tds')),
        std=round(num(r, 'fantasy_points'), 1), ppr=round(num(r, 'fantasy_points_ppr'), 1)))

games = defaultdict(list)
for g in csv.DictReader(open(GAMES, encoding='utf-8')):
    if int(g['season']) != season or g['game_type'] != 'REG': continue
    w, a, h = int(g['week']), g['away_team'], g['home_team']
    if a in box[w] and h in box[w]:
        games[w].append(dict(d=g['gameday'], a=a, h=h, as_=g['away_score'], hs=g['home_score'],
                             pl={t: sorted(box[w][t], key=lambda p: (-(p['c'] + p['t']), p['n'])) for t in (a, h)}))

os.makedirs(OUT, exist_ok=True)
def write(name, data):
    text = json.dumps(data, separators=(',', ':'), ensure_ascii=False).replace('"as_"', '"as"') + '\n'
    path = os.path.join(OUT, name)
    if not os.path.exists(path) or open(path, encoding='utf-8').read() != text: open(path, 'w', encoding='utf-8').write(text)
weeks = sorted(w for w in games if games[w])
for w in weeks: write(f'week-{w}.json', dict(season=season, week=w, games=games[w]))
write('index.json', dict(season=season, weeks=weeks))
for f in os.listdir(OUT):   # weeks left over from last season
    m = re.fullmatch(r'week-(\d+)\.json', f)
    if m and int(m[1]) not in weeks: os.remove(os.path.join(OUT, f))
print(f'Box scores: {season}, {sum(len(games[w]) for w in weeks)} games, weeks {weeks[0]} to {weeks[-1]}.')
