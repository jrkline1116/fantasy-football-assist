# Fantasy Football Assist

One site for all seven tools: fantasyfootballassist.com. Plain files, no build step, hosted on GitHub Pages.

| Path | What it is | Status |
|---|---|---|
| `index.html` | Home page | Done |
| `defense/` | Defense Assist | Moved |
| `handcuffs/` | Handcuff Assist. `scripts/build_snapshot.py` writes the plain-text table into the page | Moved |
| `box-scores/` | Box Scores. `box.js` reads scores and stats live from ESPN; `build_box.py` writes running back snaps, one file per week | New |
| `weather/` | Weather Assist | New |
| `guides/` | All guides in one place | All moved |
| `about.html`, `contact.html`, `privacy.html` | One of each | Done |
| `site.css` | Shared header and footer styles | Done |
| `app/` | Injury Assist: sign-in, teams, alerts | Moved |
| `injury/` | Public injury report | Moved |
| `league-history/` | League History Assist | Moved |
| `points-to-win/` | Points to Win | Manual targets and push alerts work. Linked leagues next |

The header and footer HTML is repeated in every page. When a tool moves in, update its links on every page.

## Data updates

- `.github/workflows/update-defense.yml`: Monday, Tuesday and Friday mornings
- `.github/workflows/update-handcuffs.yml`: Tuesday and Friday mornings
- `.github/workflows/update-weather.yml`: every morning
- `.github/workflows/measure-live-speed.yml`: temporary live-stat timing test for Points to Win

These need Settings > Actions > General > Workflow permissions set to "Read and write".

## Before launch

1. Remove `<meta name="robots" content="noindex">` from every page. It keeps Google from seeing two copies of the same site.
2. Add a `CNAME` file containing `fantasyfootballassist.com`.
3. Make the linked-league lines on the home page true, or take them out. Defense and Handcuff can't use a linked league yet.
   The How to section describes a "Link a league" button that isn't built yet. Match its wording to the finished screens.
4. Add an ads section to `privacy.html` if ads are turned on.
   Launch without Yahoo linking. It needs Yahoo's written approval first.
5. Set up an email address on the new domain. Contact still uses support@fantasyfootballassist.com.
6. Turn ads on in `defense/ads.js` once AdSense approves the domain.
7. Redirect old addresses page by page. Guides moved from `/guide-NAME.html` to `/guides/NAME.html`.
8. Point the scheduled health check at the new site.

## Run locally

    python3 -m http.server 8000

## Weather Assist

`weather/` uses no ESPN data for signed-out visitors, so it can carry ads. `scripts/build_schedule.py` writes `data/schedule.json` from nflverse, and forecasts load live from the National Weather Service in the visitor's browser. No key. Each season, check the `STADIUMS` list in `weather.js` for moves. Neutral-site games are picked up from nflverse and show no forecast; add ones in the US to `NEUTRAL`. Signed-in people see players from their linked leagues here, so show ads only to signed-out visitors.

## Problem alerts

`.github/workflows/site-health.yml` checks the pages, the backend and the data jobs twice an hour. If a problem is still there two minutes later, it opens a GitHub issue that mentions John, which GitHub emails, and closes it when things work again. The backend part reads `public.server_health()` (migration 020 in `fantasy-injury-tracker`). GitHub turns scheduled workflows off after 60 days without a commit, so check the Actions tab in the offseason.

## Backend

Injury Assist and League History share one Supabase project. The server code still lives in the `fantasy-injury-tracker` and `fantasy-league-history-assist` repos and is deployed from there. `league-history/lib/` holds copies of `flh-stats.js` and `flh-data.js` from that second repo, so change both together. Bump the version in `app/app.js` and `app/sw.js` on every Injury Assist release.

## Chrome extension

`chrome-extension/` is "Fantasy Assist: ESPN Connect". To test: chrome://extensions, turn on Developer mode, Load unpacked, pick the folder. It currently points at the GitHub Pages test address. Before publishing, change that address in `popup.js`, `popup.html` and `manifest.json`. The older `fantasy-injury-tracker` copy is retired.

## Points to Win

`engine.js` holds the scoring and alert rules. The server uses a copy at `supabase/functions/_shared/ptw-engine.js` in the `fantasy-injury-tracker` repo (branch `points-to-win`), so change both together. The server part is live: table `ptw_targets` (migration 016) and the `tick` function check targets every minute.

`account.js` in the root lets any page use the Injury sign-in, read the person's players and turn on notifications.
