"""Build the Ask tab's stats file from nflverse (CC BY 4.0, github.com/nflverse/nflverse-data).

usage:
  python3 ask/scripts/build_data.py              # downloads this season's files, writes ask/data/stats.json
  python3 ask/scripts/build_data.py FOLDER OUT   # use files already downloaded to FOLDER

One line per player per game, plus one line per receiver, passer and game (from play-by-play), so the
server can answer "how did he do with this quarterback". Nothing here is averaged: the server does the math.
"""
import csv, datetime, gzip, json, os, re, sys, tempfile, unicodedata, urllib.error, urllib.request
from collections import defaultdict

csv.field_size_limit(10**7)
today = datetime.date.today()
YR = today.year if today.month >= 8 else today.year - 1
REL = 'https://github.com/nflverse/nflverse-data/releases/download'
FILES = {f'play_by_play_{YR}.csv.gz': f'{REL}/pbp/play_by_play_{YR}.csv.gz',
         f'stats_player_week_{YR}.csv': f'{REL}/stats_player/stats_player_week_{YR}.csv',
         f'snap_counts_{YR}.csv': f'{REL}/snap_counts/snap_counts_{YR}.csv',
         'players.csv': f'{REL}/players/players.csv',
         'games.csv': 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv'}
if len(sys.argv) >= 3:
    SRC, OUT = sys.argv[1:3]
else:
    SRC, OUT = tempfile.mkdtemp(), os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'stats.json')
    for name, url in FILES.items():
        try:
            urllib.request.urlretrieve(url, os.path.join(SRC, name))
        except urllib.error.HTTPError as e:
            if e.code != 404 or today.month not in (8, 9): raise
            print(f'{name} is not out yet. Leaving last season\'s data up.')
            sys.exit(0)

def rows(name):
    path = os.path.join(SRC, name)
    with (gzip.open(path, 'rt', encoding='utf-8', newline='') if name.endswith('.gz') else open(path, encoding='utf-8', newline='')) as f:
        yield from csv.DictReader(f)

SKILL = {'QB', 'RB', 'FB', 'WR', 'TE'}
def num(r, k):
    v = float(r.get(k) or 0)
    return int(v) if v == int(v) else round(v, 2)
def norm(s):
    s = unicodedata.normalize('NFD', s.lower()).encode('ascii', 'ignore').decode()
    s = re.sub(r"[.'`]", '', s).replace('-', ' ')
    return ' '.join(re.sub(r'\b(jr|sr|ii|iii|iv|v)\b', '', s).split())

# ---- schedule
games, left = [], defaultdict(int)
total = defaultdict(int)
for g in rows('games.csv'):
    if g['season'] != str(YR) or g['game_type'] != 'REG': continue
    total[int(g['week'])] += 1
    if g['home_score'] == '': left[int(g['week'])] += 1
    games.append(g)

# ---- box scores: one line per player per game
stats, names, played_games = {}, {}, set()
team = defaultdict(lambda: [0, 0, 0])          # (team, week) -> targets, carries, pass attempts
for r in rows(f'stats_player_week_{YR}.csv'):
    if r['season_type'] != 'REG': continue
    wk = int(r['week'])
    played_games.add((r['team'], wk))
    t = team[r['team'], wk]
    t[0] += num(r, 'targets'); t[1] += num(r, 'carries'); t[2] += num(r, 'attempts')
    names[r['player_id']] = (r['player_display_name'], r['position'])
    if r['position'] in SKILL: stats[r['player_id'], wk] = r

# ---- snaps, so a game with no targets still counts as a game played
gsis = {p['pfr_id']: p['gsis_id'] for p in rows('players.csv') if p['pfr_id'] and p['gsis_id']}
by_name = {(norm(n), stats[k]['team'], k[1]): k[0] for k in stats for n in [names[k[0]][0]]}
snaps, unmatched = {}, 0
for s in rows(f'snap_counts_{YR}.csv'):
    if s['game_type'] != 'REG' or s['position'] not in SKILL or not int(float(s['offense_snaps'] or 0)): continue
    wk = int(s['week'])
    pid = gsis.get(s['pfr_player_id']) or by_name.get((norm(s['player']), s['team'], wk))
    if not pid: unmatched += 1; continue
    names.setdefault(pid, (s['player'], s['position']))
    snaps[pid, wk] = (s['team'], s['opponent'], int(float(s['offense_snaps'])), round(float(s['offense_pct']) * 100))

COLS = ['tgt', 'rec', 'recYds', 'recTd', 'air', 'car', 'rushYds', 'rushTd', 'att', 'cmp', 'passYds', 'passTd', 'int', 'ppr']
FROM = ['targets', 'receptions', 'receiving_yards', 'receiving_tds', 'receiving_air_yards', 'carries', 'rushing_yards', 'rushing_tds',
        'attempts', 'completions', 'passing_yards', 'passing_tds', 'passing_interceptions', 'fantasy_points_ppr']
log = []
for pid, wk in sorted(set(stats) | set(snaps), key=lambda k: (k[0], k[1])):
    r, s = stats.get((pid, wk)), snaps.get((pid, wk))
    if r is None and names[pid][1] not in SKILL: continue
    line = [num(r, c) for c in FROM] if r else [0] * len(FROM)
    if not s and not any(line): continue         # special teams only
    log.append([pid, wk, r['team'] if r else s[0], r['opponent_team'] if r else s[1], s[2] if s else None, s[3] if s else None] + line)

# ---- play-by-play: who threw it
pairs, thrown = defaultdict(lambda: [0, 0, 0, 0]), defaultdict(int)
for p in rows(f'play_by_play_{YR}.csv.gz'):
    if p['season_type'] != 'REG' or not p['passer_player_id'] or p['two_point_attempt'] == '1' or p['play_type'] == 'no_play' or p['sack'] == '1': continue
    if not p['receiver_player_id']: continue
    wk, passer, rec = int(p['week']), p['passer_player_id'], p['receiver_player_id']
    thrown[passer, wk] += 1
    a = pairs[rec, passer, wk]
    a[0] += 1; a[1] += int(p['complete_pass'] == '1'); a[2] += num(p, 'receiving_yards')
    a[3] += int(p['pass_touchdown'] == '1' and p['td_player_id'] == rec)

# ---- check play-by-play against the box scores before trusting it
off, n = [], 0
sums = defaultdict(lambda: [0, 0])
for (rec, _, wk), a in pairs.items():
    sums[rec, wk][0] += a[0]; sums[rec, wk][1] += a[1]
for k, r in stats.items():
    if not num(r, 'targets'): continue
    n += 1
    if sums[k][0] != num(r, 'targets') or sums[k][1] != num(r, 'receptions'): off.append((names[k[0]][0], k[1]))
if n and len(off) > max(3, n * 0.02):
    sys.exit(f'Play-by-play and box scores disagree on {len(off)} of {n} games, for example {off[:5]}. Not writing the file.')

keep = {l[0] for l in log}
last = max(l[1] for l in log)
order = {}
for l in log: order[l[0]] = l[2]
data = {
    'season': YR,
    'lastWeek': last,
    'weekGames': [total[last] - left[last], total[last]],
    'lastGame': max(g['gameday'] for g in games if (g['home_team'], int(g['week'])) in played_games),
    'credit': 'nflverse, CC BY 4.0',
    'players': {p: [names[p][0], names[p][1], order[p]] for p in sorted(keep)},
    'games': [[int(g['week']), g['gameday'], g['away_team'], g['home_team']] for g in games if (g['home_team'], int(g['week'])) in played_games],
    'team': {f'{t}-{w}': v for (t, w), v in sorted(team.items())},
    'logCols': ['id', 'week', 'team', 'opp', 'snaps', 'snapPct'] + COLS,
    'log': log,
    'pairCols': ['id', 'passer', 'week', 'tgt', 'rec', 'yds', 'td'],
    'pairs': [[r, q, w] + a for (r, q, w), a in sorted(pairs.items()) if r in keep and q in keep],
    'thrown': {f'{q}-{w}': c for (q, w), c in sorted(thrown.items()) if q in keep},
}
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(data, f, separators=(',', ':'), ensure_ascii=False)
print(f"Season {YR}, through {data['lastGame']} (Week {last}, {data['weekGames'][0]} of {data['weekGames'][1]} games). "
      f"{len(keep)} players, {len(log)} player games, {len(data['pairs'])} receiver-passer lines, {os.path.getsize(OUT) // 1024} KB. "
      f"Play-by-play mismatches: {len(off)} of {n}. Snap rows without a player match: {unmatched}.")
