"""Build the Ask tab's stats file from nflverse (CC BY 4.0, github.com/nflverse/nflverse-data).

usage:
  python3 ask/scripts/build_data.py              # downloads this season's files, writes ask/data/stats.json
  python3 ask/scripts/build_data.py FOLDER OUT   # use files already downloaded to FOLDER

One line per player per game, plus one line per receiver, passer and game (from play-by-play), so the
server can answer "how did he do with this quarterback". Also one line per defense per game, for "how do defenses
score against this offense", and who was missing from each offense that week. Nothing here is averaged: the server does the math.
"""
import csv, datetime, gzip, json, os, re, statistics, sys, tempfile, unicodedata, urllib.error, urllib.request
from collections import defaultdict

csv.field_size_limit(10**7)
today = datetime.date.today()
YR = today.year if today.month >= 8 else today.year - 1
REL = 'https://github.com/nflverse/nflverse-data/releases/download'
FILES = {f'play_by_play_{YR}.csv.gz': f'{REL}/pbp/play_by_play_{YR}.csv.gz',
         f'stats_player_week_{YR}.csv': f'{REL}/stats_player/stats_player_week_{YR}.csv',
         f'snap_counts_{YR}.csv': f'{REL}/snap_counts/snap_counts_{YR}.csv',
         f'stats_team_week_{YR}.csv': f'{REL}/stats_team/stats_team_week_{YR}.csv',
         f'roster_weekly_{YR}.csv': f'{REL}/weekly_rosters/roster_weekly_{YR}.csv',
         f'injuries_{YR}.csv': f'{REL}/injuries/injuries_{YR}.csv',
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
dst_td, def_only, safeties = defaultdict(int), defaultdict(int), defaultdict(int)   # (team, week) -> touchdowns by its D/ST; those not on kicks
KICKS = {'kickoff', 'punt', 'field_goal', 'extra_point'}
for p in rows(f'play_by_play_{YR}.csv.gz'):
    if p['season_type'] == 'REG' and p['touchdown'] == '1' and p['td_team'] and p['play_type'] != 'no_play':
        k, kick = (p['td_team'], int(p['week'])), p['play_type'] in KICKS
        if kick or p['td_team'] != p['posteam']: dst_td[k] += 1
        if not kick and p['td_team'] != p['posteam']: def_only[k] += 1
    if p['season_type'] == 'REG' and p['safety'] == '1': safeties[p['defteam'], int(p['week'])] += 1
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

# ---- defenses: what each one did in each game, raw. The server turns it into fantasy points.
# Points allowed leave out touchdowns the other team's defense scored, the way ESPN counts them. Yards are net of sacks.
box = {(t['team'], int(t['week'])): t for t in rows(f'stats_team_week_{YR}.csv') if t['season_type'] == 'REG'}
dst = []
for g in games:
    wk = int(g['week'])
    if (g['home_team'], wk) not in played_games: continue
    for d, o, pts in ((g['home_team'], g['away_team'], g['away_score']), (g['away_team'], g['home_team'], g['home_score'])):
        a, b = box.get((d, wk)), box.get((o, wk))
        if not a or not b or pts == '': continue
        dst.append([wk, d, o, num(b, 'sacks_suffered'), num(a, 'def_interceptions'), num(a, 'fumble_recovery_opp'), dst_td[d, wk], safeties[d, wk],
                    num(a, 'def_punt_blocks') + num(a, 'def_fg_blocks') + num(a, 'def_pat_blocks'),
                    int(pts) - 6 * def_only[o, wk], num(b, 'passing_yards') + num(b, 'rushing_yards') - abs(num(b, 'sack_yards_lost'))])
if len(dst) < len(played_games) * 0.98:
    sys.exit(f'Only {len(dst)} defense lines for {len(played_games)} team games. Not writing the file.')

# ---- who was missing: key players on each offense who sat out, and why, plus the injury report for games still to come
# Key means a real role in the games he did play: 9 carries and targets a game for a back, 5 targets for a receiver,
# 70% of snaps for a lineman, and for quarterbacks the opening starter or whoever led the last game.
OLINE = {'T', 'G', 'C', 'OT', 'OG', 'OL'}
roles, linemen, main_qb = defaultdict(list), defaultdict(list), {}
for l in log:
    d = dict(zip(['id', 'week', 'team', 'opp', 'snaps', 'snapPct'] + COLS, l))
    roles[d['id'], d['team']].append((d['week'], d['snapPct'], d['car'] + d['tgt']))
    if names[d['id']][1] == 'QB' and (d['snaps'] or d['att']):
        k = (d['team'], d['week'])
        main_qb[k] = max(main_qb.get(k, (0, '')), (d['snaps'] or d['att'], d['id']))
for x in rows(f'snap_counts_{YR}.csv'):
    if x['game_type'] == 'REG' and x['position'] in OLINE and int(float(x['offense_snaps'] or 0)) and gsis.get(x['pfr_player_id']):
        linemen[gsis[x['pfr_player_id']], x['team']].append((int(x['week']), round(float(x['offense_pct']) * 100)))
opener, key = {}, {}
for (t, w), (_, q) in sorted(main_qb.items(), key=lambda x: x[0][1]): opener.setdefault(t, q)
for (pid, t), g in roles.items():
    full, pos = [x for x in g if (x[1] or 0) >= 25], names[pid][1]
    if len(full) >= 2 and pos != 'QB' and sum(x[2] for x in full) / len(full) >= (9 if pos in ('RB', 'FB') else 5): key[pid, t] = pos
for (pid, t), g in linemen.items():
    if len(g) >= 3 and sum(x[1] for x in g) / len(g) >= 70: key[pid, t] = 'OL'
hurt, report = {}, {}
for i in rows(f'injuries_{YR}.csv'):
    if i['season_type'] != 'REG' or not i['gsis_id']: continue
    why = (i['report_primary_injury'] or i['practice_primary_injury']).lower()
    if why and not why.startswith('not injury'): hurt[i['gsis_id'], int(i['week'])] = why
    if i['report_status']: report[i['gsis_id'], i['team'], int(i['week'])] = i['report_status'].lower()
# Someone on injured reserve can be there for an old injury. A one-week absence needs a report from that week or the last one.
def reason(pid, wk, reserve):
    past = [w for (p, w) in hurt if p == pid and (0 if reserve else wk - 2) < w <= wk]
    return hurt[pid, max(past)] if past else ''
coming = {(t, int(g['week'])) for g in games for t in (g['home_team'], g['away_team']) if (g['home_team'], int(g['week'])) not in played_games}
soon = {t: min(w for x, w in coming if x == t) for t, _ in coming}
missing, seen = [], set()
for p in rows(f'roster_weekly_{YR}.csv'):
    pid, t, wk = p['gsis_id'], p['team'], int(p['week'])
    if p['game_type'] != 'REG' or (pid, t, wk) in seen: continue
    qb = pid in names and names[pid][1] == 'QB' and pid in (opener.get(t), main_qb.get((t, max([w for x, w in main_qb if x == t and w < wk], default=0)), (0, ''))[1])
    if (pid, t) not in key and not qb: continue
    seen.add((pid, t, wk))
    pos, name = 'QB' if qb else key[pid, t], names[pid][0] if pid in names else p['full_name']
    if (t, wk) in played_games:
        g = next((x for x in roles.get((pid, t), []) if x[0] == wk), None)
        if p['status'] in ('INA', 'RES') and not g and not any(x[0] == wk for x in linemen.get((pid, t), [])): missing.append([wk, t, name, pos, 'out', reason(pid, wk, p['status'] == 'RES')])
        elif g and pos != 'OL' and g[1] is not None:
            usual = statistics.median(x[1] for x in roles[pid, t] if x[1] is not None)
            if usual >= 40 and g[1] < usual / 2: missing.append([wk, t, name, pos, f'only {g[1]}% of snaps', hurt.get((pid, wk + 1), '')])
    elif soon.get(t) == wk:
        status = 'out' if p['status'] == 'RES' else report.get((pid, t, wk))
        if status in ('out', 'doubtful', 'questionable'): missing.append([wk, t, name, pos, status, reason(pid, wk, p['status'] == 'RES')])
ORDER = {'QB': 0, 'RB': 1, 'FB': 1, 'WR': 2, 'TE': 3, 'OL': 4}
missing.sort(key=lambda m: (m[0], m[1], ORDER[m[3]], m[2]))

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
    'next': [[int(g['week']), g['gameday'], g['away_team'], g['home_team']] for g in games if (g['home_team'], int(g['week'])) not in played_games],
    'dstCols': ['week', 'def', 'opp', 'sk', 'int', 'fr', 'td', 'sf', 'blk', 'pa', 'ya'],
    'dst': dst,
    'missingCols': ['week', 'team', 'name', 'pos', 'status', 'why'],
    'missing': missing,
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
      f"{len(keep)} players, {len(dst)} defense games, {len(missing)} missing-player lines, {len(log)} player games, {len(data['pairs'])} receiver-passer lines, {os.path.getsize(OUT) // 1024} KB. "
      f"Play-by-play mismatches: {len(off)} of {n}. Snap rows without a player match: {unmatched}.")
