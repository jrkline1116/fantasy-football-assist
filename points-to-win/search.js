// Player search for the Points to Win form. One ESPN list holds every quarterback, running back, receiver,
// tight end and kicker on a team, with the same ids the box scores use. Team defenses are added from the scoreboard.
const POS = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K' };
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f.'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export async function loadPlayers(season) {
  const res = await fetch(`https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/players?scoringPeriodId=0&view=players_wl`, {
    headers: { 'X-Fantasy-Filter': JSON.stringify({ filterActive: { value: true }, filterSlotIds: { value: [0, 2, 4, 6, 17] } }) },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = (await res.json()).filter((p) => p.proTeamId && POS[p.defaultPositionId])
    .map((p) => ({ id: String(p.id), name: p.fullName, pos: POS[p.defaultPositionId], teamId: String(p.proTeamId), own: p.ownership?.percentOwned ?? 0 }));
  if (list.length < 200) throw new Error(`Only ${list.length} players came back`);
  return list;
}

// Every word typed has to start a word in the name, the team or the position. Name matches come first, then the most
// widely owned. Each result carries its game this week, or null.
export function findPlayers(typed, list, board, max = 8) {
  const words = plain(typed).split(' ').filter(Boolean), joined = words.join('');
  if (joined.length < 2) return [];
  const games = new Map(board.flatMap((g) => [[String(g.away.id), { g, t: g.away }], [String(g.home.id), { g, t: g.home }]]));
  const dst = [...games.values()].map(({ t }) => ({ id: `dst:${t.abbr}`, name: `${t.name} D/ST`, pos: 'D/ST', teamId: String(t.id), own: 50, extra: 'defense dst' }));
  const starts = (w, text) => text.split(' ').some((x) => x.startsWith(w));
  const out = [];
  for (const p of [...list, ...dst]) {
    const on = games.get(p.teamId), name = plain(p.name);
    const inName = words.every((w) => starts(w, name)) || name.replaceAll(' ', '').startsWith(joined);
    if (!inName && !words.every((w) => starts(w, `${name} ${plain(p.pos)} ${p.extra ?? ''} ${on ? plain(`${on.t.name} ${on.t.abbr}`) : ''}`))) continue;
    out.push({ id: p.id, name: p.name, pos: p.pos, team: on?.t.abbr ?? '', game: on?.g ?? null, own: p.own, rank: inName ? 0 : 1 });
  }
  const done = (p) => (!p.game || p.game.state === 'post' ? 1 : 0);
  return out.sort((a, b) => done(a) - done(b) || a.rank - b.rank || b.own - a.own || a.name.localeCompare(b.name)).slice(0, max);
}
