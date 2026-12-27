"""The numbers behind guides/wind-and-fantasy.html and guides/when-the-starter-sits.html.
Data: nflverse (CC BY 4.0). Prints tables; the guides are written by hand from them.
usage: python3 scripts/guide-studies.py FOLDER   (downloads into FOLDER; needs pandas)
"""
import os, sys, urllib.request
import pandas as pd
Y = range(2016, 2026)
D = sys.argv[1]; os.makedirs(D, exist_ok=True)
REL = 'https://github.com/nflverse/nflverse-data/releases/download'
def get(name, url):
    p = os.path.join(D, name)
    if not os.path.exists(p): urllib.request.urlretrieve(url, p)
    return p
g = pd.read_csv(get('games.csv', 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv'), low_memory=False)
g = g[g.season.isin(Y) & (g.game_type == 'REG') & g.home_score.notna()]
t = pd.concat(pd.read_csv(get(f't{y}.csv', f'{REL}/stats_team/stats_team_week_{y}.csv'), low_memory=False) for y in Y)
m = t[t.season_type == 'REG'].merge(g[['game_id', 'roof', 'wind', 'temp']], on='game_id')
out = m.roof.isin(['outdoors', 'open'])
m['group'] = pd.cut(m.wind, [-1, 4, 9, 14, 19, 99], labels=['a 0-4', 'b 5-9', 'c 10-14', 'd 15-19', 'e 20+']).astype(object)
m.loc[~out, 'group'] = 'indoors'
m['cold'] = pd.cut(m.temp.where(m.roof == 'outdoors'), [-30, 32, 45, 60, 75, 120], labels=['a 32 or lower', 'b 33-45', 'c 46-60', 'd 61-75', 'e over 75']).astype(object)
m['lm'] = m.fg_made_40_49 + m.fg_made_50_59 + m.fg_made_60_
m['la'] = m.lm + m.fg_missed_40_49 + m.fg_missed_50_59 + m.fg_missed_60_   # blocked kicks not counted
def line(d):
    return pd.Series({'games': d.game_id.nunique(), 'pass yds': d.passing_yards.mean(), 'yds/att': d.passing_yards.sum() / d.attempts.sum(),
                      'cmp%': 100 * d.completions.sum() / d.attempts.sum(), 'pass TD': d.passing_tds.mean(), 'rush yds': d.rushing_yards.mean(),
                      '40+ FG%': 100 * d.lm.sum() / d.la.sum(), '40+ FG tries': d.la.sum()})
for k in ('group', 'cold'): print(m.groupby(k).apply(line, include_groups=False).round(2).to_string(), '\n')
print('outdoor games with no wind reading:', m[out & m.wind.isna()].game_id.nunique(), '\n')

c = ['player_id', 'player_display_name', 'position', 'season', 'week', 'season_type', 'team', 'carries', 'targets', 'fantasy_points_ppr']
d = pd.concat(pd.read_csv(get(f'p{y}.csv', f'{REL}/stats_player/stats_player_week_{y}.csv'), usecols=c, low_memory=False) for y in Y)
d = d[d.season_type == 'REG']
r = d[d.position == 'RB'].assign(opp=lambda x: x.carries + x.targets); r = r[r.opp > 0]
seen, rows = set(zip(r.player_id, r.season, r.week)), []
rb24 = r.groupby(['season', 'week']).fantasy_points_ppr.apply(lambda s: s.nlargest(24).min())
for (s, tm), weeks in d.groupby(['season', 'team']).week.unique().items():
    weeks, x = sorted(weeks), r[(r.season == s) & (r.team == tm)]
    total = x.groupby('week').opp.sum()
    for i, w in enumerate(weeks):
        if i < 4: continue
        before, now = x[x.week.isin(weeks[:i])], x[x.week == w]
        for pid, q in before.groupby('player_id'):
            # an every-down back (69% or more in games he played, at least three) who played last game and has no touches in this one
            if len(q) < 3 or q.week.max() != weeks[i - 1] or q.opp.sum() / total[q.week].sum() < .69 or (pid, s, w) in seen: continue
            others = before[before.player_id != pid].groupby('player_id').opp.sum().sort_values(ascending=False)
            if not len(others) or not len(now): continue
            b = others.index[0]; got = now[now.player_id == b]; pts = got.fantasy_points_ppr.sum()
            rows.append({'played': len(got) > 0, 'led': now.sort_values('opp').player_id.iloc[-1] == b, 'share': 100 * got.opp.sum() / now.opp.sum(), 'opp': got.opp.sum(), 'pts': pts,
                         'pts before': before[before.player_id == b].fantasy_points_ppr.sum() / i, 'opp before': others.iloc[0] / i, 'top24': pts >= rb24[s, w], '20+': pts >= 20, 'under5': pts < 5,
                         'other led with 50%+': now.sort_values('opp').player_id.iloc[-1] != b and now.opp.max() / now.opp.sum() >= .5, 'last week': w == max(weeks)})
o = pd.DataFrame(rows).astype(float)
print('backup study, all', len(o)); print(o.mean().round(3).to_string()); print('median points', o.pts.median())
print('\nwhen he had a touch', int(o.played.sum())); print(o[o.played == 1].mean().round(3).to_string())
print('\nwithout the final week', int((o['last week'] == 0).sum())); print(o[o['last week'] == 0].mean().round(3).to_string())
