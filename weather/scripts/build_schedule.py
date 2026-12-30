"""Writes weather/data/schedule.json, the season schedule for the Weather page, from nflverse
(CC BY 4.0, github.com/nflverse/nfldata).

usage:
  python3 weather/scripts/build_schedule.py                  # downloads games.csv
  python3 weather/scripts/build_schedule.py GAMES.csv OUT    # use a local file

Uses the newest season listed, so last season stays up until the new schedule is out.
Games with no kickoff time yet get "tbd". Games away from the home team's stadium get "site".
"""
import csv, datetime, io, json, os, sys, urllib.request
from collections import defaultdict
from zoneinfo import ZoneInfo

URL = 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv'
ET = ZoneInfo('America/New_York')
FIX = {'LA': 'LAR', 'WAS': 'WSH'}   # the rest of the site uses these
TEAMS = set('ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split())

if len(sys.argv) >= 3:
    text, OUT = open(sys.argv[1], encoding='utf-8').read(), sys.argv[2]
else:
    text = urllib.request.urlopen(URL, timeout=60).read().decode('utf-8')
    OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'schedule.json')

rows = [g for g in csv.DictReader(io.StringIO(text)) if g['game_type'] == 'REG']
season = max(int(g['season']) for g in rows)
weeks = defaultdict(list)
for g in rows:
    if int(g['season']) == season: weeks[int(g['week'])].append(g)

out = []
for week, games in weeks.items():
    # Before the NFL sets the last week's times, every game is listed at the same day and time.
    placeholder = len(games) >= 10 and len({(g['gameday'], g['gametime']) for g in games}) == 1
    for g in games:
        tbd = placeholder or not g['gametime']
        at = datetime.datetime.fromisoformat(f"{g['gameday']}T{g['gametime'] or '13:00'}").replace(tzinfo=ET).astimezone(datetime.timezone.utc)
        row = dict(id=g['game_id'], week=week, date=at.strftime('%Y-%m-%dT%H:%MZ'),
                   home=FIX.get(g['home_team'], g['home_team']), away=FIX.get(g['away_team'], g['away_team']),
                   completed=g['home_score'] != '')
        if tbd: row['tbd'] = True
        if g['location'] == 'Neutral': row['site'] = g['stadium'] or 'Neutral site'
        out.append(row)
out.sort(key=lambda g: (g['week'], g['date'], g['id']))

# A bad download should fail the job, not blank the page.
unknown = {t for g in out for t in (g['home'], g['away'])} ^ TEAMS
if unknown or len(out) < 256: sys.exit(f'Schedule looks wrong: {len(out)} games, unexpected or missing teams {sorted(unknown)}')

with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
    f.write('{"season":%d,"schedule":[\n' % season + ',\n'.join(json.dumps(g, separators=(',', ':')) for g in out) + '\n]}\n')
print(f"{season}: {len(out)} games, {sum(g['completed'] for g in out)} played, {sum('tbd' in g for g in out)} without a time")
