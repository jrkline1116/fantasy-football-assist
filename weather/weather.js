// Weather Assist. Schedule: data/schedule.json, from nflverse (scripts/build_schedule.py). Forecasts: National Weather Service,
// loaded live in the visitor's browser (free, no key, US only, about 7 days ahead).

// roof: open, dome (always indoors), retractable, canopy (fixed roof, open sides).
// Update when a team moves. Games at a neutral site go in NEUTRAL below.
export const STADIUMS = {
  ARI: ['State Farm Stadium', 'Glendale, AZ', 33.5276, -112.2626, 'retractable'],
  ATL: ['Mercedes-Benz Stadium', 'Atlanta, GA', 33.7554, -84.4010, 'retractable'],
  BAL: ['M&T Bank Stadium', 'Baltimore, MD', 39.2780, -76.6227, 'open'],
  BUF: ['Highmark Stadium', 'Orchard Park, NY', 42.7738, -78.7870, 'open'],
  CAR: ['Bank of America Stadium', 'Charlotte, NC', 35.2258, -80.8528, 'open'],
  CHI: ['Soldier Field', 'Chicago, IL', 41.8623, -87.6167, 'open'],
  CIN: ['Paycor Stadium', 'Cincinnati, OH', 39.0955, -84.5161, 'open'],
  CLE: ['Huntington Bank Field', 'Cleveland, OH', 41.5061, -81.6995, 'open'],
  DAL: ['AT&T Stadium', 'Arlington, TX', 32.7473, -97.0945, 'retractable'],
  DEN: ['Empower Field at Mile High', 'Denver, CO', 39.7439, -105.0201, 'open'],
  DET: ['Ford Field', 'Detroit, MI', 42.3400, -83.0456, 'dome'],
  GB: ['Lambeau Field', 'Green Bay, WI', 44.5013, -88.0622, 'open'],
  HOU: ['Reliant Stadium', 'Houston, TX', 29.6847, -95.4107, 'retractable'],
  IND: ['Lucas Oil Stadium', 'Indianapolis, IN', 39.7601, -86.1639, 'retractable'],
  JAX: ['EverBank Stadium', 'Jacksonville, FL', 30.3239, -81.6373, 'open'],
  KC: ['GEHA Field at Arrowhead Stadium', 'Kansas City, MO', 39.0489, -94.4839, 'open'],
  LAC: ['SoFi Stadium', 'Inglewood, CA', 33.9535, -118.3392, 'canopy'],
  LAR: ['SoFi Stadium', 'Inglewood, CA', 33.9535, -118.3392, 'canopy'],
  LV: ['Allegiant Stadium', 'Las Vegas, NV', 36.0909, -115.1833, 'dome'],
  MIA: ['Hard Rock Stadium', 'Miami Gardens, FL', 25.9580, -80.2389, 'open'],
  MIN: ['U.S. Bank Stadium', 'Minneapolis, MN', 44.9736, -93.2575, 'dome'],
  NE: ['Gillette Stadium', 'Foxborough, MA', 42.0909, -71.2643, 'open'],
  NO: ['Caesars Superdome', 'New Orleans, LA', 29.9511, -90.0812, 'dome'],
  NYG: ['MetLife Stadium', 'East Rutherford, NJ', 40.8135, -74.0745, 'open'],
  NYJ: ['MetLife Stadium', 'East Rutherford, NJ', 40.8135, -74.0745, 'open'],
  PHI: ['Lincoln Financial Field', 'Philadelphia, PA', 39.9008, -75.1675, 'open'],
  PIT: ['Acrisure Stadium', 'Pittsburgh, PA', 40.4468, -80.0158, 'open'],
  SEA: ['Lumen Field', 'Seattle, WA', 47.5952, -122.3316, 'open'],
  SF: ["Levi's Stadium", 'Santa Clara, CA', 37.4030, -121.9700, 'open'],
  TB: ['Raymond James Stadium', 'Tampa, FL', 27.9759, -82.5033, 'open'],
  TEN: ['Nissan Stadium', 'Nashville, TN', 36.1665, -86.7713, 'open'],
  WSH: ['Northwest Stadium', 'Landover, MD', 38.9076, -76.8645, 'open'],
};
// Games with a "site" in the schedule aren't at the home team's stadium. They show no forecast unless
// they're listed here as game id -> stadium row. The National Weather Service only covers the US.
export const NEUTRAL = {};

// Full name and badge color. The nickname is the last word.
const TEAMS = {
  ARI: ['Arizona Cardinals', '#97233f'],
  ATL: ['Atlanta Falcons', '#a71930'],
  BAL: ['Baltimore Ravens', '#241773'],
  BUF: ['Buffalo Bills', '#00338d'],
  CAR: ['Carolina Panthers', '#006a9b'],
  CHI: ['Chicago Bears', '#0b162a'],
  CIN: ['Cincinnati Bengals', '#b83200'],
  CLE: ['Cleveland Browns', '#4a2410'],
  DAL: ['Dallas Cowboys', '#003594'],
  DEN: ['Denver Broncos', '#0a2343'],
  DET: ['Detroit Lions', '#006aa8'],
  GB: ['Green Bay Packers', '#203731'],
  HOU: ['Houston Texans', '#03202f'],
  IND: ['Indianapolis Colts', '#002c5f'],
  JAX: ['Jacksonville Jaguars', '#00616e'],
  KC: ['Kansas City Chiefs', '#c8102e'],
  LAC: ['Los Angeles Chargers', '#0069a8'],
  LAR: ['Los Angeles Rams', '#003594'],
  LV: ['Las Vegas Raiders', '#2b2f33'],
  MIA: ['Miami Dolphins', '#00757c'],
  MIN: ['Minnesota Vikings', '#4f2683'],
  NE: ['New England Patriots', '#002244'],
  NO: ['New Orleans Saints', '#6b5a2e'],
  NYG: ['New York Giants', '#0b2265'],
  NYJ: ['New York Jets', '#125740'],
  PHI: ['Philadelphia Eagles', '#004c54'],
  PIT: ['Pittsburgh Steelers', '#2b2b2b'],
  SEA: ['Seattle Seahawks', '#002a5c'],
  SF: ['San Francisco 49ers', '#aa0000'],
  TB: ['Tampa Bay Buccaneers', '#b20a0a'],
  TEN: ['Tennessee Titans', '#0c2340'],
  WSH: ['Washington Commanders', '#5a1414'],
};
const short = (t) => TEAMS[t][0].split(' ').pop();

import { account, hasSession, myPlayers, signInUrl } from '../account.js?v=4';

const HOUR = 3600e3, GAME_HOURS = 4, GAME_MS = 4.5 * HOUR;
const NWS = 'https://api.weather.gov';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => { const m = String(v && typeof v === 'object' ? v.value : v ?? '').match(/-?\d+(\.\d+)?/g); return m ? Math.max(...m.map(Number)) : null; };

/* ---------- forecast math ---------- */

// The hours a game covers, starting with the hour of kickoff.
export function gameHours(periods, kickoff) {
  const from = Math.floor(kickoff / HOUR) * HOUR;
  return periods.map((p) => ({
    at: Date.parse(p.startTime), temp: num(p.temperature), wind: num(p.windSpeed), dir: p.windDirection ?? '',
    pop: num(p.probabilityOfPrecipitation) ?? 0, sky: p.shortForecast ?? '',
  })).filter((h) => h.at >= from && h.at < from + GAME_HOURS * HOUR);
}

export function summarize(hours) {
  const wind = Math.max(...hours.map((h) => h.wind ?? 0));
  const wettest = hours.reduce((a, b) => (b.pop > a.pop ? b : a));
  const snow = hours.some((h) => /snow|sleet|ice|freezing|flurr|wintry/i.test(h.sky) && h.pop >= 30);
  const storm = hours.some((h) => /thunder/i.test(h.sky) && h.pop >= 30);
  const pop = wettest.pop;
  return { temp: hours[0].temp, wind, dir: hours.find((h) => (h.wind ?? 0) === wind)?.dir ?? '', pop, snow, storm, sky: pop >= 30 ? wettest.sky : hours[0].sky, ...impact({ wind, pop, snow, storm, cold: Math.min(...hours.map((h) => h.temp ?? 99)) }) };
}

// Rule of thumb, explained on the page. level: 0 clear, 1 watch, 2 rough.
export function impact({ wind, pop, snow, storm, cold }) {
  const why = [];
  let level = 0;
  const add = (l, t) => { level = Math.max(level, l); why.push(t); };
  if (wind >= 20) add(2, `Wind ${wind} mph`); else if (wind >= 15) add(1, `Wind ${wind} mph`);
  if (snow) add(pop >= 60 ? 2 : 1, pop >= 60 ? 'Snow or ice likely' : 'Snow or ice possible');
  else if (storm) add(pop >= 60 ? 2 : 1, 'Thunderstorms');
  else if (pop >= 70) add(2, 'Rain likely'); else if (pop >= 40) add(1, 'Rain possible');
  if (cold <= 10) add(1, 'Very cold');
  return { level, why };
}

// NWS raw values look like { validTime: "2026-12-25T18:00:00+00:00/PT2H", value }.
export function spanOf(validTime) {
  const [start, dur] = validTime.split('/');
  const m = dur.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/);
  const from = Date.parse(start);
  return [from, from + (((+m[1] || 0) * 24 + (+m[2] || 0)) * 60 + (+m[3] || 0)) * 60e3];
}
export function layerAt(layer, t) {
  const v = layer?.values?.find((x) => { const [a, b] = spanOf(x.validTime); return t >= a && t < b; });
  return v?.value ?? null;
}
// Totals (rain, snow) cover several hours, so count only the part inside the game.
export function layerTotal(layer, from, to) {
  if (!layer?.values?.length) return null;
  return layer.values.reduce((sum, x) => {
    const [a, b] = spanOf(x.validTime);
    const overlap = Math.max(0, Math.min(b, to) - Math.max(a, from));
    return sum + (x.value ?? 0) * (overlap / (b - a));
  }, 0);
}
const toF = (c) => (c == null ? null : Math.round(c * 9 / 5 + 32));
const toMph = (k) => (k == null ? null : Math.round(k / 1.609));
const inches = (mm) => (mm == null ? null : mm / 25.4);
const fmtIn = (v) => (v == null ? '–' : v < 0.005 ? 'None' : v < 0.1 ? 'Under 0.1 in' : `${v.toFixed(1)} in`);

/* ---------- loading ---------- */

const cache = new Map();
function getJson(url, tries = 3) {
  if (!cache.has(url)) cache.set(url, (async () => {
    for (let i = 1; ; i++) {
      try {
        const r = await fetch(url, { headers: { Accept: 'application/geo+json' }, signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return await r.json();
      } catch (e) {
        if (i >= tries) { cache.delete(url); throw e; }
        await new Promise((ok) => setTimeout(ok, 1200 * i));
      }
    }
  })());
  return cache.get(url);
}
const pointFor = (s) => getJson(`${NWS}/points/${s.lat},${s.lon}`).then((p) => p.properties);

function stadiumFor(g) {
  const row = NEUTRAL[g.id] ?? (g.site ? null : STADIUMS[g.home]);
  if (!row) return null;
  const [name, city, lat, lon, roof] = row;
  return { name, city, lat, lon, roof };
}

/* ---------- page ---------- */

const ROOF = { dome: 'Indoors', retractable: 'Roof may be closed', canopy: 'Covered, open sides' };
const LEVEL = ['No concerns', 'Keep an eye on it', 'Rough weather'];
const state = { data: null, week: null, sort: 'time', wx: new Map(), run: 0, mine: null, onlyMine: false };
const $ = (id) => document.getElementById(id);
const time = (t, o) => new Intl.DateTimeFormat('en-US', o).format(new Date(t));
const deg = (v) => (v == null ? '–' : `${v}°`);

function icon(w) {
  const p = (d) => `<svg class="ic" viewBox="0 0 32 32" aria-hidden="true">${d}</svg>`;
  const cloud = '<path d="M9 21a5.5 5.5 0 0 1 .6-11A7.5 7.5 0 0 1 24 12a4.6 4.6 0 0 1-.5 9z"/>';
  if (w.snow) return p(cloud + '<path d="M11 26h.1M16 28h.1M21 26h.1" stroke-width="3.5"/>');
  if (w.storm) return p(cloud + '<path d="m17 19-3 5h4l-3 5"/>');
  if (w.pop >= 40) return p(cloud + '<path d="m11 24-1 4M17 24l-1 4M23 24l-1 4"/>');
  if (w.wind >= 15) return p('<path d="M3 12h15a4 4 0 1 0-4-4M3 18h21a4 4 0 1 1-4 4M3 24h9"/>');
  if (/sun|clear/i.test(w.sky)) return p('<circle cx="16" cy="16" r="6"/><path d="M16 3v4M16 25v4M3 16h4M25 16h4M7 7l3 3M22 22l3 3M7 25l3-3M22 10l3-3"/>');
  return p(cloud);
}

function wxCell(g) {
  const s = stadiumFor(g), w = state.wx.get(g.id);
  if (!s) return '<span class="msg">Neutral site, no forecast available</span>';
  if (s.roof === 'dome') return '<span class="msg"><b>Indoors</b>Weather won\'t matter</span>';
  if (!w) return '<span class="msg">Loading forecast…</span>';
  if (w.error) return '<span class="msg">Forecast didn\'t load. Open the game to try again.</span>';
  if (g.tbd) return '<span class="msg">Forecast available once the kickoff time is set</span>';
  if (w.later) return `<span class="msg">Forecast available from ${time(Date.parse(g.date) - 6.5 * 24 * HOUR, { weekday: 'short', month: 'short', day: 'numeric' })}</span>`;
  const label = s.roof === 'retractable' ? ROOF.retractable : w.level ? w.why.join(', ') : LEVEL[0];
  return `${icon(w)}<span class="temp">${deg(w.temp)}</span>
    <span class="nums"><span>Wind <b>${w.wind} mph</b></span><span>${w.snow ? 'Snow' : 'Rain'} <b>${w.pop}%</b></span></span>
    <span class="tag l${s.roof === 'retractable' ? 'r' : w.level}">${esc(label)}</span>`;
}

const isOver = (g) => g.completed || Date.now() > Date.parse(g.date) + GAME_MS;
/* ---------- my players ---------- */

const mineIn = (g) => (state.mine ?? []).filter((p) => p.team === g.home || p.team === g.away)
  .sort((a, b) => Number(b.teams.some((t) => t.starter)) - Number(a.teams.some((t) => t.starter)) || a.name.localeCompare(b.name));
const starts = (p) => p.teams.some((t) => t.starter);
const SLOT = { BN: 'bench', IR: 'IR', SFLEX: 'superflex', DST: 'D/ST' };
function mineLine(g) {
  const list = mineIn(g);
  if (!list.length) return '';
  return `<span class="mine"><b>Yours:</b> ${list.map((p) => `<span class="${starts(p) ? '' : 'bn'}">${esc(p.name)} (${esc(p.pos)}${starts(p) ? '' : ', bench'})</span>`).join(', ')}</span>`;
}
const flagged = (g) => { const s = stadiumFor(g), w = state.wx.get(g.id); return s && ['open', 'canopy'].includes(s.roof) && w?.hours && w.level > 0 ? w : null; };
function renderMine() {
  const box = $('mine');
  if (!state.mine) {
    box.innerHTML = state.mineErr ? '<p class="muted">Your players didn\'t load. Refresh to try again.</p>'
      : hasSession() ? '' : `<p class="muted"><a href="${signInUrl}">Sign in on the Injury page</a> to see your own players under each game.</p>`;
    return;
  }
  const games = state.data.schedule.filter((g) => g.week === state.week && !isOver(g));
  if (!state.mine.length) { box.innerHTML = `<p class="muted">Add your team on the <a href="${signInUrl}">Injury page</a> to see your players here.</p>`; return; }
  const loading = games.some((g) => stadiumFor(g) && stadiumFor(g).roof !== 'dome' && !state.wx.get(g.id));
  const rows = games.map((g) => ({ g, w: flagged(g), list: mineIn(g) })).filter((x) => x.w && x.list.length).sort((a, b) => b.w.level - a.w.level);
  box.innerHTML = `<section class="minebox"><h2>Your players this week</h2>${rows.length
    ? `<ul>${rows.map(({ g, w, list }) => `<li><span class="tag l${w.level}">${esc(w.why.join(', '))}</span><span>${list.map((p) => `<b>${esc(p.name)}</b> <small>${esc(p.pos)}${starts(p) ? '' : ', bench'}</small>`).join(', ')}</span><button type="button" class="linkish" data-open="${g.id}">See forecast</button></li>`).join('')}</ul>`
    : `<p>${loading ? 'Checking forecasts…' : games.some((g) => mineIn(g).length) ? 'None of your players have a weather flag right now.' : 'None of your players have a game left this week.'}</p>`}
    <label class="only"><input type="checkbox" id="onlyMine" ${state.onlyMine ? 'checked' : ''}> Show only games with my players</label></section>`;
}
async function loadMine() {
  try {
    const a = await account();
    if (!a) return;
    state.mine = (await myPlayers(a.sb)).players;
  } catch (e) { console.error(e); state.mineErr = true; }
  if (state.data) render();
}

function rowHtml(g) {
  const s = stadiumFor(g);
  const badge = (t) => `<span class="badge" style="background:${TEAMS[t][1]}">${t}</span>`;
  return `<li><button type="button" class="game" data-id="${g.id}">
    <span class="badges" aria-hidden="true">${badge(g.away)}${badge(g.home)}</span>
    <span class="who"><b>${short(g.away)} at ${short(g.home)}</b>
      <small>${g.tbd ? 'Time not set' : (state.sort === 'worst' ? time(g.date, { weekday: 'short' }) + ' ' : '') + time(g.date, { hour: 'numeric', minute: '2-digit' })} · ${esc(s?.name ?? g.site)}</small></span>
    <span class="wx">${wxCell(g)}</span>${mineLine(g)}</button></li>`;
}

function render() {
  renderMine();
  const all = state.data.schedule.filter((g) => g.week === state.week && !isOver(g)).sort((a, b) => a.date.localeCompare(b.date));
  const games = state.onlyMine && state.mine ? all.filter((g) => mineIn(g).length) : all;
  $('weeks').innerHTML = [...new Set(state.data.schedule.filter((g) => !isOver(g)).map((g) => g.week))]
    .map((w) => `<button type="button" data-week="${w}" aria-pressed="${w === state.week}">Week ${w}</button>`).join('');
  $('weeks').hidden = $('sort').hidden = !all.length;
  for (const b of $('sort').children) b.setAttribute('aria-pressed', String(b.dataset.sort === state.sort));
  if (all.length && !games.length) { $('games').innerHTML = '<p class="msg">None of your players have a game left this week.</p>'; return; }
  if (!games.length) { $('games').innerHTML = '<p class="msg">No games left on the schedule. Check back when the next season\'s schedule is out.</p>'; return; }
  if (state.sort === 'worst') {
    const score = (g) => {
      const s = stadiumFor(g), w = state.wx.get(g.id);
      if (!s || s.roof === 'dome' || !w || w.error || w.later) return -1;
      return (s.roof === 'retractable' ? 0 : w.level * 1000) + w.wind * 3 + w.pop;
    };
    $('games').innerHTML = `<ul class="games">${[...games].sort((a, b) => score(b) - score(a)).map(rowHtml).join('')}</ul>`;
    return;
  }
  const days = new Map();
  for (const g of games) { const d = g.tbd ? 'Day and time not set yet' : time(g.date, { weekday: 'long', month: 'long', day: 'numeric' }); days.set(d, [...(days.get(d) ?? []), g]); }
  $('games').innerHTML = [...days].map(([d, gs]) => `<section><h2>${d}</h2><ul class="games">${gs.map(rowHtml).join('')}</ul></section>`).join('');
}

async function loadGame(g) {
  const s = stadiumFor(g);
  if (!s || s.roof === 'dome') return;
  if (g.tbd || Date.parse(g.date) - Date.now() > 6.5 * 24 * HOUR) { state.wx.set(g.id, { later: true }); return; }
  try {
    const p = await pointFor(s);
    const hours = gameHours((await getJson(p.forecastHourly)).properties.periods, Date.parse(g.date));
    // SoFi's roof keeps rain and snow off the field, so only its wind and cold count.
    const felt = s.roof === 'canopy' ? hours.map((h) => ({ ...h, pop: 0 })) : hours;
    state.wx.set(g.id, hours.length ? { ...summarize(felt), pop: Math.max(...hours.map((h) => h.pop)), hours } : { later: true });
  } catch { state.wx.set(g.id, { error: true }); }
}

async function showWeek(week) {
  state.week = week;
  const run = ++state.run;
  render();
  await Promise.all(state.data.schedule.filter((g) => g.week === week && !isOver(g) && !state.wx.get(g.id)?.hours).map(async (g) => {
    await loadGame(g);
    if (run !== state.run) return;
    const el = document.querySelector(`.game[data-id="${g.id}"] .wx`);
    if (el) el.innerHTML = wxCell(g);
    renderMine();
  }));
  if (run === state.run && state.sort === 'worst') render();
  if (run === state.run) $('sub').textContent = `Forecasts loaded ${time(Date.now(), { hour: 'numeric', minute: '2-digit' })}. Times are in your time zone.`;
}

async function openGame(id) {
  const g = state.data.schedule.find((x) => x.id === id), s = stadiumFor(g), dlg = $('detail');
  const head = `<h2 id="dTitle">${TEAMS[g.away][0]} at ${TEAMS[g.home][0]}</h2>
    <p class="muted">${g.tbd ? 'Day and time not set yet' : time(g.date, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}<br>${s ? `${esc(s.name)}, ${esc(s.city)}` : esc(g.site)}</p>`;
  const put = (html) => { if (dlg.dataset.id === id) $('dBody').innerHTML = head + html; };
  dlg.dataset.id = id;
  put('<p>Loading forecast…</p>');
  if (!dlg.open) dlg.showModal();
  if (!s) return put('<p>This game isn\'t at the home team\'s stadium, so we don\'t have a forecast for it.</p>');
  if (s.roof === 'dome') return put('<p><b>This stadium is fully enclosed.</b> Weather won\'t affect the game.</p>');
  if (!state.wx.get(id)?.hours) { await loadGame(g); render(); }
  const w = state.wx.get(id);
  if (g.tbd) return put('<p>The NFL hasn\'t set this game\'s day and time yet. The forecast shows up once it does.</p>');
  if (w.later) return put('<p>Hourly forecasts reach about 7 days ahead. Check back closer to the game.</p>');
  if (w.error) return put('<p>The National Weather Service didn\'t respond. Close this and try again in a minute.</p>');

  let grid = null, alerts = null;
  try {
    const p = await pointFor(s);
    [grid, alerts] = await Promise.all([
      getJson(p.forecastGridData).then((x) => x.properties).catch(() => null),
      getJson(`${NWS}/alerts/active?zone=${p.forecastZone.split('/').pop()}`).then((x) => x.features.map((f) => f.properties)).catch(() => null),
    ]);
  } catch { /* the hourly forecast below still works */ }
  const from = w.hours[0].at, to = from + GAME_HOURS * HOUR, kick = Date.parse(g.date);
  const gusts = w.hours.map((h) => toMph(layerAt(grid?.windGust, h.at)));
  const feels = w.hours.map((h) => toF(layerAt(grid?.apparentTemperature, h.at)));
  const maxGust = Math.max(...gusts.map((x) => x ?? -1));
  const rain = inches(layerTotal(grid?.quantitativePrecipitation, from, to)), snow = inches(layerTotal(grid?.snowfallAmount, from, to));
  const during = (alerts ?? []).filter((a) => Date.parse(a.onset ?? a.effective) < to && Date.parse(a.ends ?? a.expires) > kick);
  const roof = s.roof === 'retractable' ? '<p class="note">This stadium has a retractable roof. If it\'s closed, none of this matters. The numbers below are for outside.</p>'
    : s.roof === 'canopy' ? '<p class="note">A fixed roof covers the field, but the sides are open. Rain stays out and wind is usually lighter than shown.</p>' : '';
  const yours = mineIn(g);
  const stat = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  put(`${roof}
    ${during.map((a) => `<p class="note warn">${a.headline?.startsWith(a.event) ? `<b>${esc(a.headline)}</b>` : `<b>${esc(a.event)}</b> ${esc(a.headline ?? '')}`}</p>`).join('')}
    <p><span class="tag l${s.roof === 'retractable' ? 'r' : w.level}">${s.roof === 'retractable' ? ROOF.retractable : LEVEL[w.level]}</span> ${esc(w.why.join(', '))}</p>
    <dl class="stats">${stat('At kickoff', deg(w.temp))}${stat('Feels like', deg(feels[0]))}${stat('Top wind', `${w.wind} mph ${esc(w.dir)}`)}${stat('Top gust', maxGust > 0 ? `${maxGust} mph` : '–')}${stat('Rain and melted snow', fmtIn(rain))}${stat('Snowfall', fmtIn(snow))}</dl>
    ${yours.length ? `<h3>Your players</h3><ul class="yours">${yours.map((p) => `<li><b>${esc(p.name)}</b> <small>${esc(p.pos)}, ${esc(p.team)}</small><span>${p.teams.map((t) => `${esc(t.name)} (${esc(SLOT[t.slot] ?? t.slot)})`).join(', ')}</span></li>`).join('')}</ul>` : ''}
    <h3>Hour by hour</h3>
    <div class="scroll"><table><thead><tr><th>Time</th><th>Temp</th><th>Feels</th><th>Wind</th><th>Gust</th><th>Rain/snow</th><th>Sky</th></tr></thead><tbody>
    ${w.hours.map((h, i) => `<tr><th scope="row">${time(h.at, { hour: 'numeric' })}</th><td>${deg(h.temp)}</td><td>${deg(feels[i])}</td><td>${h.wind ?? '–'} ${esc(h.dir)}</td><td>${gusts[i] ?? '–'}</td><td>${h.pop}%</td><td class="sky">${esc(h.sky)}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="muted">Wind and gusts in mph. <a href="https://forecast.weather.gov/MapClick.php?lat=${s.lat}&lon=${s.lon}" target="_blank" rel="noopener">Full National Weather Service forecast</a></p>`);
}

async function main() {
  $('weeks').onclick = (e) => { const b = e.target.closest('[data-week]'); if (b) showWeek(+b.dataset.week); };
  $('sort').onclick = (e) => { const b = e.target.closest('[data-sort]'); if (b) { state.sort = b.dataset.sort; render(); } };
  $('games').onclick = (e) => { const b = e.target.closest('.game'); if (b) openGame(b.dataset.id); };
  $('mine').onclick = (e) => { const b = e.target.closest('[data-open]'); if (b) openGame(b.dataset.open); };
  $('mine').onchange = (e) => { if (e.target.id === 'onlyMine') { state.onlyMine = e.target.checked; render(); $('onlyMine')?.focus(); } };
  $('detail').onclick = (e) => { if (e.target === $('detail') || e.target.closest('.close')) $('detail').close(); };
  try {
    const r = await fetch(`data/schedule.json?v=${Math.floor(Date.now() / HOUR)}`);
    if (!r.ok) throw new Error(r.status);
    state.data = await r.json();
  } catch { $('games').innerHTML = '<p class="msg">The schedule didn\'t load. Refresh the page to try again.</p>'; return; }
  const next = state.data.schedule.filter((g) => !isOver(g)).sort((a, b) => a.date.localeCompare(b.date))[0];
  loadMine();
  if (next) showWeek(next.week); else { state.week = 0; render(); }
}
if (typeof document !== 'undefined') main();
