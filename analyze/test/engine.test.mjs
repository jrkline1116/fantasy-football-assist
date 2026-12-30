// node --test analyze/test/    Made-up players and league.
import test from 'node:test'; import assert from 'node:assert/strict';
import { analyze, bestLineup, dstPoints } from '../engine.js';
import { fromSleeper } from '../sleeper.js';
const E = { QB: [0, 7, 20], RB: [2, 3, 23, 7, 20], WR: [4, 3, 5, 23, 7, 20], TE: [6, 5, 23, 7, 20], K: [17, 20], 'D/ST': [16, 20] };
let id = 0; const P = (name, pos, team, slot, proj, o = {}) => ({ id: String(++id), name, pos, team, slot, elig: E[pos], proj, status: null, own: 50, waivers: false, ...o });
const T = (d, h) => new Date(Date.UTC(2026, 9, d, h)).toISOString();
const defense = { schedule: [['AAA', 'BBB', 1, 0], ['CCC', 'DDD', 4, 17], ['EEE', 'FFF', 4, 17], ['GGG', 'HHH', 5, 0]].map(([home, away, d, h]) => ({ week: 5, home, away, date: T(d, h) })),
  results: Object.fromEntries([[1, 10], [2, 10], [3, 30], [4, 30]].map(([week, pa]) => [week, { week, off: { DDD: { pa, ya: 300, sacks: 1, ints: 0, fumLost: 0, defTd: 0, safeties: 0, blocks: 0 } } }])) };
const cols = ['id', 'week', 'team', 'opp', 'snaps', 'snapPct', 'tgt', 'rec', 'recYds', 'recTd', 'air', 'car', 'rushYds', 'rushTd', 'att', 'cmp', 'passYds', 'passTd', 'int', 'ppr'];
const thr = (p, w) => [p, w, 'DDD', 'X', 60, 100, 0, 0, 0, 0, 0, 0, 0, 0, 30, 20, 200, 1, 0, 0];
const stats = { logCols: cols, players: { a: ['Star Qb', 'QB', 'DDD'], b: ['Backup Qb', 'QB', 'DDD'] }, log: [thr('b', 1), thr('b', 2), thr('a', 3), thr('a', 4)] };
const scoring = { 53: { pts: 1, dst: 1 }, 91: { pts: 0, dst: 3 }, 123: { pts: 0, dst: -1 }, 99: { pts: 0, dst: 1 } };
const base = () => ({ league: 'Test', week: 5, lastWeek: 17, myTeam: 'Me', oppTeam: 'You', slots: [0, 2, 4, 23, 16], scoring, opp: [], free: [], qbs: { DDD: { name: 'Backup Qb', proj: 12 } }, qbStatus: { 'Star Qb': 'OUT' },
  me: [P('Q One', 'QB', 'CCC', 0, 18), P('R One', 'RB', 'CCC', 2, 14), P('W One', 'WR', 'EEE', 4, 12), P('W Two', 'WR', 'EEE', 23, 9), P('Cs D/ST', 'D/ST', 'CCC', 16, 6), P('R Two', 'RB', 'FFF', 20, 11)] });
const X = { stats, defense, backs: null, now: Date.parse(T(0, 12)) }, of = (r, k) => r.finds.filter((f) => f.kind === k);

test('best lineup uses flex and never puts a player somewhere he is not eligible', () => {
  const b = bestLineup([2, 23], [P('a', 'RB', 'CCC', 20, 10), P('b', 'WR', 'CCC', 20, 30), P('c', 'RB', 'CCC', 20, 8)]);
  assert.equal(b.total, 40); assert.equal(b.picks.find((k) => k.slot === 2).p.name, 'a');
});
test('a better bench player is suggested over the right starter', () => {
  const [s] = of(analyze(base(), X), 'swap'); assert.equal(s.in.name, 'R Two'); assert.equal(s.out.name, 'W Two'); assert.equal(s.gain, 2);
});
test('swaps pair the same position first', () => {
  const L = base(); L.slots.push(17); L.me.push(P('K Bad', 'K', 'CCC', 17, 5), P('K Good', 'K', 'CCC', 20, 8));
  const s = of(analyze(L, X), 'swap'); assert.equal(s.find((x) => x.in.name === 'K Good').out.name, 'K Bad'); assert.equal(s.find((x) => x.in.name === 'R Two').out.name, 'W Two');
});
test('a player whose game started is left alone, in or out', () => {
  const L = base(); L.me[3].team = 'AAA'; L.me[5].team = 'BBB';
  const r = analyze(L, { ...X, now: Date.parse(T(1, 1)) }); assert.equal(of(r, 'swap').length, 0); assert.ok(r.lineup.some((p) => p.name === 'W Two'));
});
test('a questionable starter whose backup plays earlier gets a warning and a later pickup', () => {
  const L = base(); L.me[1].status = 'QUESTIONABLE'; L.me[3].proj = 11.5; L.me[5].team = 'AAA'; L.free = [P('Free Late', 'RB', 'GGG', null, 8), P('Free Early', 'RB', 'BBB', null, 10)];
  const [p] = of(analyze(L, X), 'plan'); assert.equal(p.q.name, 'R One'); assert.equal(p.late, null); assert.equal(p.early.name, 'R Two'); assert.equal(p.pickup.name, 'Free Late');
});
test('an out starter is replaced even for a small gain', () => {
  const L = base(); L.me[3].status = 'OUT'; L.me[5].proj = 0.6; const [s] = of(analyze(L, X), 'swap'); assert.equal(s.why, 'out');
});
test('defenses are split by the quarterback they face', () => {
  const [d] = of(analyze(base(), X), 'defense'), m = d.mine[0].matchup; assert.equal(m.qb, 'Backup Qb'); assert.deepEqual([m.mine.avg, m.mine.games, m.other[0].avg, m.otherStatus['Star Qb']], [4, 2, 0, 'OUT']);
});
test('defense scoring uses the league\'s own steps', () => assert.equal(dstPoints({ pa: 13, ya: 1, sacks: 2, ints: 0, fumLost: 0, safeties: 0, blocks: 0, defTd: 0 }, scoring), 5));
test('no stashes in the last week', () => {
  const backs = { teams: [{ backs: [{ name: 'R One', l2: 80, status: null }, { name: 'Next Man', l2: 20, status: null }] }] }, L = base(); L.free = [P('Next Man', 'RB', 'CCC', null, 2)];
  assert.equal(of(analyze(L, { ...X, backs }), 'stash').length, 1); L.lastWeek = 5; assert.equal(of(analyze(L, { ...X, backs }), 'stash').length, 0);
});
test('two questionable backs get backups that can both start', () => {
  const L = base(); L.slots = [2, 2, 4, 23]; L.me = [P('Rb A', 'RB', 'CCC', 2, 16, { status: 'QUESTIONABLE' }), P('Rb B', 'RB', 'CCC', 2, 15, { status: 'QUESTIONABLE' }), P('Rb C', 'RB', 'CCC', 23, 14), P('Wr A', 'WR', 'CCC', 4, 12), P('Low', 'RB', 'EEE', 20, 1), P('Low 2', 'WR', 'AAA', 20, 1)];
  L.free = [P('Free Wr', 'WR', 'GGG', null, 10), P('Free Wr 2', 'WR', 'GGG', null, 9.5), P('Free Rb', 'RB', 'GGG', null, 8)];
  assert.deepEqual(of(analyze(L, X), 'plan').map((p) => p.pickup.name).sort(), ['Free Rb', 'Free Wr']);
});
test('the player you would start is never the one you are told to drop', () => {
  const L = base(); L.me[1].status = 'QUESTIONABLE'; L.free = [P('Free Rb', 'RB', 'GGG', null, 12)];
  const r = analyze(L, X); for (const f of r.finds) if (f.drop) assert.ok(!r.lineup.some((p) => p.id === f.drop.id), f.drop.name);
});
test('a better free quarterback is not cover for a questionable running back', () => {
  const L = base(); L.me[1].status = 'QUESTIONABLE'; L.me[5].proj = 2; L.free = [P('Free Qb', 'QB', 'GGG', null, 40), P('Free Rb', 'RB', 'GGG', null, 8)];
  assert.equal(of(analyze(L, X), 'plan')[0].pickup.name, 'Free Rb');
});
test('an earlier fill-in still counts when a later starter is in doubt', () => {
  const L = base(); L.slots = [6, 4, 23]; L.me = [P('Te A', 'TE', 'CCC', 6, 8, { status: 'QUESTIONABLE' }), P('Wr A', 'WR', 'GGG', 4, 12, { status: 'QUESTIONABLE' }), P('Wr B', 'WR', 'GGG', 23, 11), P('Wr C', 'WR', 'GGG', 20, 10), P('Low', 'RB', 'GGG', 20, 1)];
  L.free = [P('Free Te', 'TE', 'EEE', null, 7), P('Late Te', 'TE', 'GGG', null, 6)];
  const p = of(analyze(L, X), 'plan'); assert.deepEqual(p.map((y) => y.pickup?.name ?? null), ['Free Te', null]); assert.equal(p[1].late.name, 'Wr C');
});

/* ---------- Sleeper ---------- */
const sp = (id, pos, team, stats, o = {}) => ({ player_id: id, stats, team, player: { first_name: 'P', last_name: id, position: pos, fantasy_positions: [pos], team, injury_status: null, ...o } });
const sleeper = () => ({ week: 5,
  league: { name: 'Sleepy', roster_positions: ['QB', 'RB', 'WR', 'FLEX', 'SUPER_FLEX', 'DEF', 'LB', 'BN', 'BN', 'IR'], settings: { playoff_week_start: 15, playoff_teams: 6, playoff_round_type: 0 }, scoring_settings: { rec: 0.5, rec_yd: 0.1, rush_yd: 0.1, pass_yd: 0.04, pass_td: 4, sack: 1, pts_allow_14_20: 1, pts_allow_21_27: -9 } },
  users: [{ user_id: 'u1', display_name: 'me', metadata: { team_name: 'My Team' } }, { user_id: 'u2', display_name: 'them' }],
  rosters: [{ roster_id: 1, owner_id: 'u1', starters: ['q1', 'r1', '0', 'w2', 'q2', 'CCC', 'lb'], players: ['q1', 'r1', 'w1', 'w2', 'q2', 'CCC', 'lb', 'hurt'], reserve: ['hurt'] }, { roster_id: 2, owner_id: 'u2', starters: [], players: ['taken'] }],
  matchups: [{ roster_id: 1, matchup_id: 3 }, { roster_id: 2, matchup_id: 3 }],
  proj: [sp('q1', 'QB', 'CCC', { pass_yd: 250, pass_td: 2 }), sp('q2', 'QB', 'EEE', { pass_yd: 200 }), sp('r1', 'RB', 'CCC', { rush_yd: 80, pts_ppr: 99 }), sp('w1', 'WR', 'EEE', { rec: 4, rec_yd: 50 }), sp('w2', 'WR', 'EEE', { rec: 2, rec_yd: 20 }, { injury_status: 'Questionable' }), sp('hurt', 'RB', 'CCC', {}, { injury_status: 'IR' }), sp('CCC', 'DEF', 'CCC', { sack: 3 }), sp('taken', 'WR', 'CCC', { rec: 9 }), sp('free', 'WR', 'WAS', { rec: 6, rec_yd: 60 })] });
test('Sleeper: projections use the league\'s own scoring, and slots and statuses line up', () => {
  const L = fromSleeper(sleeper(), '1'), by = Object.fromEntries(L.me.map((p) => [p.id, p]));
  assert.deepEqual([by.q1.proj, by.r1.proj, by.w1.proj], [18, 8, 7]); assert.deepEqual(L.slots, [0, 2, 4, 23, 7, 16]);
  assert.deepEqual([by.q1.slot, by.w2.slot, by.q2.slot, by.CCC.slot, by.w1.slot, by.hurt.slot], [0, 23, 7, 16, 20, 21]);
  assert.equal(by.w2.status, 'QUESTIONABLE'); assert.equal(L.myTeam, 'My Team'); assert.equal(L.oppTeam, 'them'); assert.equal(L.lastWeek, 17);
  assert.deepEqual(L.free.map((p) => [p.id, p.team]), [['free', 'WSH']]);
});
test('Sleeper: an empty spot is filled from the bench', () => { const s = of(analyze(fromSleeper(sleeper(), '1'), X), 'swap'); assert.equal(s[0].in.name, 'P w1'); assert.equal(s[0].why, 'empty'); });
test('Sleeper: 21 points allowed uses the 21 to 27 step', () => { const L = fromSleeper(sleeper(), '1'), o = { ya: 300, sacks: 0, ints: 0, fumLost: 0, safeties: 0, blocks: 0, defTd: 0 }; assert.deepEqual([dstPoints({ ...o, pa: 20 }, L.scoring, L.dst), dstPoints({ ...o, pa: 21 }, L.scoring, L.dst)], [1, -9]); });
test('Sleeper: best ball leagues are refused', () => { const d = sleeper(); d.league.settings.best_ball = 1; assert.throws(() => fromSleeper(d, '1'), /Best ball/); });
