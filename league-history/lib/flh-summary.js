// Fantasy League History Assist: the numbers behind the Season Summary page. No DOM, no network.
// build({ src, st, stats, canon, detail })
//   src     the saved season (draft, trades, pickups; original manager keys)
//   st      the same season from flh-stats.js (canonical keys)
//   detail  weekly lineups and player points from the server, or null. Everything that needs it is left out then.
(function (root) {
  const sum = (a, f = (x) => x) => a.reduce((t, x) => t + f(x), 0);
  const avg = (a, f = (x) => x) => (a.length ? sum(a, f) / a.length : null);
  const maxBy = (a, f) => (a.length ? a.reduce((b, x) => (f(x) > f(b) ? x : b)) : null);
  const minBy = (a, f) => maxBy(a, (x) => -f(x));
  const sd = (a) => { const m = avg(a); return a.length > 1 ? Math.sqrt(avg(a, (x) => (x - m) ** 2)) : 0; };
  const rankOf = (list, f) => { const o = [...list].sort((a, b) => f(b) - f(a)); return new Map(o.map((x, i) => [x.k, i + 1])); };

  // best possible lineup: strictest spots first
  function best(slots, list) {
    const left = [...list].sort((a, b) => b.pts - a.pts); const used = [];
    for (const [n, pos] of [...slots].sort((a, b) => a[1].length - b[1].length)) for (let i = 0; i < n; i++) {
      const j = left.findIndex((x) => pos.includes(x.pos)); if (j < 0) break;
      used.push(left.splice(j, 1)[0]);
    }
    return { pts: sum(used, (x) => x.pts), used };
  }

  // graded on a curve against the rest of the league
  const GRADES = [[1.5, "A+"], [1, "A"], [0.7, "A-"], [0.4, "B+"], [0.1, "B"], [-0.2, "B-"], [-0.5, "C+"], [-0.8, "C"], [-1.1, "C-"], [-1.6, "D"]];
  const letter = (z) => (GRADES.find(([m]) => z >= m) || [0, "F"])[1];

  // Expected value of each pick, from this draft's own results: smooth, and never rising as the draft goes on
  function pickCurve(vals, width) {
    const sm = vals.map((_, i) => {
      let w = 0, t = 0;
      vals.forEach((v, j) => { const g = Math.exp(-(((i - j) / width) ** 2) / 2); w += g; t += g * v; });
      return t / w;
    });
    const blocks = [];
    for (const v of sm) {
      blocks.push({ v, n: 1 });
      while (blocks.length > 1 && blocks[blocks.length - 2].v < blocks[blocks.length - 1].v) { const b = blocks.pop(), a = blocks.pop(); blocks.push({ v: (a.v * a.n + b.v * b.n) / (a.n + b.n), n: a.n + b.n }); }
    }
    return blocks.flatMap((b) => Array(b.n).fill(b.v));
  }

  function build({ src, st, stats, canon = (k) => k, detail = null }) {
    const D = detail && !detail.none && Object.keys(detail.lu || {}).length ? detail : null;
    const keys = st.rows.map((r) => r.key), N = keys.length;
    const T = Object.fromEntries(st.rows.map((r) => [r.key, { k: r.key, row: r, rank: st.complete ? r.finalRank ?? r.regRank : r.regRank }]));
    const list = Object.values(T);
    const info = (id) => { const a = src.pl?.[id] || D?.pl?.[id] || [`Player ${id}`, ""]; return { p: id, name: a[0], pos: a[1] || D?.pl?.[id]?.[1] || "" }; };

    /* ---------- games ---------- */
    const reg = st.games.filter((g) => g.kind === "reg"), po = st.games.filter((g) => g.kind === "playoff");
    if (!reg.length) return null;
    const regAvg = avg(reg.flatMap((g) => [g.as, g.bs]));
    // how many NFL weeks a playoff matchup covered (some leagues play two-week rounds)
    const weeksOf = (g) => D?.per?.[g.week] || ((g.as + g.bs) / 2 > 1.6 * regAvg ? [g.week, g.week + 1] : [g.week]);
    const real = [...reg, ...po].map((g) => ({ ...g, wks: weeksOf(g) }));
    const sides = real.flatMap((g) => [{ g, k: g.a, op: g.b, my: g.as, their: g.bs }, { g, k: g.b, op: g.a, my: g.bs, their: g.as }]);
    const one = sides.filter((x) => x.g.wks.length === 1 && x.my > 0);
    const decided = real.filter((g) => g.as !== g.bs).map((g) => (g.as > g.bs ? { g, win: g.a, lose: g.b, ws: g.as, ls: g.bs } : { g, win: g.b, lose: g.a, ws: g.bs, ls: g.as }));
    const single = decided.filter((x) => x.g.wks.length === 1);
    const gm = {
      high: maxBy(one, (x) => x.my), low: minBy(one, (x) => x.my),
      blowout: maxBy(single, (x) => x.ws - x.ls), closest: minBy(single, (x) => x.ws - x.ls),
      bestLoss: maxBy(one.filter((x) => x.my < x.their), (x) => x.my), worstWin: minBy(one.filter((x) => x.my > x.their), (x) => x.my),
      shootout: maxBy(real.filter((g) => g.wks.length === 1), (g) => g.as + g.bs),
    };
    const final = st.complete && st.champion ? po.filter((g) => g.a === st.champion || g.b === st.champion).sort((a, b) => (b.round ?? b.week) - (a.round ?? a.week))[0] : null;

    /* ---------- week by week ---------- */
    const regWeeks = [...new Set(reg.map((g) => g.week))].sort((a, b) => a - b);
    const wk = {}, opp = {};
    for (const g of reg) { (wk[g.week] ||= []).push({ k: g.a, pts: g.as }, { k: g.b, pts: g.bs }); const o = (opp[g.week] ||= {}); o[g.a] = g.b; o[g.b] = g.a; }
    const sc = Object.fromEntries(regWeeks.map((w) => [w, Object.fromEntries(wk[w].map((x) => [x.k, x.pts]))]));
    const crowns = [], standings = {};
    const run = Object.fromEntries(keys.map((k) => [k, { w: 0, pf: 0 }]));
    for (const t of list) Object.assign(t, { ap: 0, apN: 0, crowns: 0, duds: 0, xw: 0 });
    for (const w of regWeeks) {
      const L = wk[w], top = maxBy(L, (x) => x.pts), bot = minBy(L, (x) => x.pts);
      crowns.push({ w, k: top.k, pts: top.pts }); T[top.k].crowns++; T[bot.k].duds++;
      for (const x of L) {
        const b = sum(L, (y) => (y.k === x.k ? 0 : x.pts > y.pts ? 1 : x.pts === y.pts ? 0.5 : 0));
        T[x.k].ap += b; T[x.k].apN += L.length - 1; T[x.k].xw += L.length > 1 ? b / (L.length - 1) : 0;
        const o = opp[w][x.k]; run[x.k].pf += x.pts; run[x.k].w += x.pts > sc[w][o] ? 1 : x.pts === sc[w][o] ? 0.5 : 0;
      }
      standings[w] = Object.fromEntries([...keys].sort((a, b) => run[b].w - run[a].w || run[b].pf - run[a].pf).map((k, i) => [k, i + 1]));
    }
    const last4 = regWeeks.slice(-4);
    for (const t of list) {
      const mine = sides.filter((x) => x.k === t.k), solo = one.filter((x) => x.k === t.k).map((x) => x.my);
      t.games = mine.length; t.wins = sum(mine, (x) => (x.my > x.their ? 1 : x.my === x.their ? 0.5 : 0));
      t.avgAll = sum(mine, (x) => x.my) / Math.max(1, sum(mine, (x) => x.g.wks.length));
      t.avgReg = avg(mine.filter((x) => x.g.kind === "reg"), (x) => x.my);
      const p = mine.filter((x) => x.g.kind === "playoff"); t.avgPo = p.length ? sum(p, (x) => x.my) / sum(p, (x) => x.g.wks.length) : null;
      t.paAvg = avg(mine.filter((x) => x.g.kind === "reg"), (x) => x.their);
      t.hi = solo.length ? Math.max(...solo) : null; t.lo = solo.length ? Math.min(...solo) : null; t.sd = sd(solo);
      t.apPct = t.apN ? t.ap / t.apN : 0;
      t.regW = t.row.w + t.row.t / 2; t.luck = t.regW - t.xw;
      t.close = mine.filter((x) => x.my < x.their && x.their - x.my <= 5 && x.g.wks.length === 1).length;
      t.closeW = mine.filter((x) => x.my > x.their && x.my - x.their <= 5 && x.g.wks.length === 1).length;
      const l4 = last4.map((w) => wk[w].find((x) => x.k === t.k)?.pts).filter((x) => x != null); t.l4 = avg(l4);
      const e = regWeeks.slice(0, 4).map((w) => sc[w][t.k]).filter((x) => x != null); t.f4 = avg(e);
      t.l4ap = avg(last4.filter((w) => sc[w][t.k] != null), (w) => { const o = wk[w].filter((y) => y.k !== t.k); return o.length ? sum(o, (y) => (sc[w][t.k] > y.pts ? 1 : sc[w][t.k] === y.pts ? 0.5 : 0)) / o.length : 0; }) || 0;
      // every counted game, with where the score ranked that week
      t.log = [...mine].sort((a, b) => a.g.week - b.g.week).map((x) => ({ w: x.g.week, po: x.g.kind === "playoff", op: x.op, my: x.my, their: x.their, rk: x.g.kind === "reg" ? 1 + wk[x.g.week].filter((y) => y.pts > x.my).length : null }));
      t.bestWin = maxBy(mine.filter((x) => x.my > x.their && x.g.wks.length === 1), (x) => x.my - x.their);
      t.worstLoss = minBy(mine.filter((x) => x.my < x.their && x.g.wks.length === 1), (x) => x.their - x.my);
      // everyone else's schedule: same scores, different opponents
      t.sw = keys.map((o) => {
        let w = 0, n = 0;
        for (const x of regWeeks) {
          if (sc[x][t.k] == null || !opp[x][o]) continue;
          const v = o === t.k ? opp[x][t.k] : opp[x][o] === t.k ? o : opp[x][o];
          if (sc[x][v] == null) continue;
          n++; w += sc[x][t.k] > sc[x][v] ? 1 : sc[x][t.k] === sc[x][v] ? 0.5 : 0;
        }
        return { k: o, w, l: n - w };
      });
    }

    /* ---------- power rankings ---------- */
    const lo = Math.min(...list.map((t) => t.avgAll)), hi = Math.max(...list.map((t) => t.avgAll));
    for (const t of list) t.power = 100 * (0.4 * t.apPct + 0.25 * (hi > lo ? (t.avgAll - lo) / (hi - lo) : 0.5) + 0.2 * (t.wins / Math.max(1, t.games)) + 0.15 * t.l4ap);
    const pr = rankOf(list, (t) => t.power); for (const t of list) t.powerRank = pr.get(t.k);

    /* ---------- projected finish ---------- */
    let proj = null;
    if (D?.proj) {
      const by = {}; for (const [k, r] of Object.entries(D.proj)) by[canon(k)] = r;
      if (keys.every((k) => by[k])) { for (const t of list) { t.proj = by[t.k]; t.vsProj = t.proj - t.rank; } proj = { by: D.projBy, rows: [...list].sort((a, b) => a.proj - b.proj) }; }
    }

    /* ---------- lineups ---------- */
    let lineup = null;
    if (D) {
      const K = D.keys.map(canon), played = Object.fromEntries(keys.map((k) => [k, new Set()]));
      for (const x of sides) for (const w of x.g.wks) played[x.k]?.add(w);
      const P = {};   // team -> player -> { pts, n, byW }
      const pos = Object.fromEntries(keys.map((k) => [k, {}]));
      for (const t of list) Object.assign(t, { left: 0, act: 0, opt: 0, perfect: 0, couldWin: 0, lw: 0 });
      let bigStart = null, bigBench = null, goose = null, worstSit = null;
      for (const [ws, row] of Object.entries(D.lu)) row.forEach((L, i) => {
        const w = Number(ws), k = K[i], t = T[k]; if (!L || !t || !played[k].has(w)) return;
        const pl = L.map(([p, s, pts]) => ({ ...info(p), s, pts })), st1 = pl.filter((x) => x.s);
        const act = sum(st1, (x) => x.pts), b = Math.max(act, best(D.slots, pl).pts);
        t.act += act; t.opt += b; t.left += b - act; t.lw++; if (b - act < 0.005) t.perfect++;
        const g = sides.find((x) => x.k === k && x.g.week === w && x.g.kind === "reg");
        if (g && g.my < g.their && g.my + (b - act) > g.their) t.couldWin++;
        for (const x of st1) {
          const e = ((P[k] ||= {})[x.p] ||= { ...info(x.p), k, pts: 0, n: 0, byW: {} }); e.pts += x.pts; e.n++; e.byW[w] = x.pts;
          pos[k][x.pos] = (pos[k][x.pos] || 0) + x.pts;
          if (!bigStart || x.pts > bigStart.pts) bigStart = { ...x, k, w };
          if (["QB", "RB", "WR", "TE"].includes(x.pos) && (!goose || x.pts < goose.pts)) goose = { ...x, k, w };
        }
        for (const x of pl) if (!x.s && (!bigBench || x.pts > bigBench.pts)) bigBench = { ...x, k, w };
        if (!worstSit || b - act > worstSit.left) worstSit = { k, w, left: b - act, act, opt: b };
      });
      for (const t of list) { t.eff = t.opt ? t.act / t.opt : null; t.players = Object.values(P[t.k] || {}).sort((a, b) => b.pts - a.pts); t.mvp = t.players[0] || null; }
      const posList = ["QB", "RB", "WR", "TE", "K", "D/ST"].filter((p) => D.slots.some(([, e]) => e.includes(p)));
      const posRank = {}, posAvg = {};
      for (const p of posList) { const v = (t) => (pos[t.k][p] || 0) / Math.max(1, t.lw); posRank[p] = rankOf(list, v); posAvg[p] = Object.fromEntries(list.map((t) => [t.k, v(t)])); }
      lineup = { P, posList, posRank, posAvg, bigStart, bigBench, goose, worstSit, mvp: maxBy(list.map((t) => t.mvp).filter(Boolean), (x) => x.pts) };
      if (final) { const w = weeksOf(final), c = Object.values(P[st.champion] || {}).map((x) => ({ ...x, f: sum(w, (y) => x.byW[y] || 0) })); lineup.finalMvp = maxBy(c, (x) => x.f); }
    }

    /* ---------- draft, regraded ---------- */
    let draft = null;
    const raw = src.draft?.picks || [];
    if (D && raw.length && Object.keys(D.pr || {}).length) {
      const all = Object.entries(D.pr).map(([p, [pts, r]]) => ({ ...info(p), pos: D.pl[p]?.[1] || info(p).pos, pts, r }));
      // replacement level: the best player left at each position once every team has filled its starting spots
      const left = [...all].sort((a, b) => b.pts - a.pts), taken = new Set();
      for (const [n, pos] of [...D.slots].sort((a, b) => a[1].length - b[1].length)) { let need = n * N; for (const x of left) { if (!need) break; if (!taken.has(x.p) && pos.includes(x.pos)) { taken.add(x.p); need--; } } }
      const repl = {}; for (const x of left) if (!taken.has(x.p) && repl[x.pos] == null) repl[x.pos] = x.pts;
      const val = (pos, pts) => Math.max(0, pts - (repl[pos] ?? 0));
      const auction = src.draft.type === "auction";
      const picks = [...raw].sort((a, b) => (auction ? (b.$ || 0) - (a.$ || 0) : 0) || a.n - b.n).map((p) => ({ ...info(p.p), pk: p, k: canon(p.k) }));
      const seen = {};
      for (const x of picks) { x.dpos = seen[x.pos] = (seen[x.pos] || 0) + 1; x.pts = D.pr[x.p]?.[0] ?? 0; x.fpos = D.pr[x.p]?.[1] ?? null; x.val = val(x.pos, x.pts); }
      const curve = pickCurve(picks.map((x) => x.val), Math.max(4, N * 0.6));
      picks.forEach((x, i) => { x.exp = curve[i]; x.plus = x.val - x.exp; x.i = i + 1; });
      const core = (x) => !["K", "D/ST"].includes(x.pos);   // kickers and defenses count toward grades but aren't called out
      const by = keys.map((k) => { const m = picks.filter((x) => x.k === k); const c = m.filter(core); return { k, picks: m, plus: sum(m, (x) => x.plus), best: maxBy(c.length ? c : m, (x) => x.plus), worst: minBy(c.length ? c : m, (x) => x.plus) }; }).filter((x) => x.picks.length);
      const m = avg(by, (x) => x.plus), s = sd(by.map((x) => x.plus)) || 1;
      by.sort((a, b) => b.plus - a.plus).forEach((x, i) => { x.rank = i + 1; x.grade = letter((x.plus - m) / s); if (T[x.k]) T[x.k].draft = x; });
      const pickOf = Object.fromEntries(picks.map((x) => [x.p, x]));
      // the whole draft again, best season first: as many players at each position as this league really drafted,
      // ordered by points above that position's replacement level (below it counts too, so late rounds stay in order)
      const quota = {}, took = {}; for (const x of picks) quota[x.pos] = (quota[x.pos] || 0) + 1;
      const pool = all.filter((x) => x.pos).map((x) => ({ ...x, over: x.pts - (repl[x.pos] ?? 0) })).sort((a, b) => b.over - a.over || b.pts - a.pts);
      const inn = new Set(pool.filter((x) => (took[x.pos] = (took[x.pos] || 0) + 1) <= (quota[x.pos] || 0)));
      for (const x of pool) { if (inn.size >= picks.length) break; if (["RB", "WR", "TE"].includes(x.pos)) inn.add(x); }   // stands in for a pick whose position is unknown
      const redo = pool.filter((x) => inn.has(x)).slice(0, picks.length).map((x, i) => { const was = pickOf[x.p] || null; return { ...x, adp: i + 1, rd: Math.floor(i / N) + 1, was, move: was ? was.i - (i + 1) : null }; });
      const fresh = picks.filter((x) => !x.pk.kp && core(x));
      draft = { auction, by, redo,
        steals: [...fresh].sort((a, b) => b.plus - a.plus).slice(0, 6), busts: [...fresh].sort((a, b) => a.plus - b.plus).slice(0, 6), keepers: raw.some((p) => p.kp) };
      // the best finisher at each position, who drafted him and who had him at the end
      const endOf = {}; for (const [k, r] of Object.entries(src.rost || {})) for (const x of r) endOf[x.p] = canon(k);
      draft.top = (lineup?.posList || []).map((pos) => ({ pos, list: all.filter((x) => x.pos === pos).sort((a, b) => a.r - b.r).slice(0, 3).map((x) => ({ ...x, was: pickOf[x.p] || null, end: endOf[x.p] || null })) }));
    }

    /* ---------- pickups and trades ---------- */
    let moves = null;
    if (lineup && src.tx) {
      const after = (k, p, w) => { const e = lineup.P[k]?.[p]; return e ? sum(Object.entries(e.byW).filter(([x]) => Number(x) >= w), ([, v]) => v) : 0; };
      const adds = {};
      for (const t of src.tx) if (t.t !== "trade") for (const p of t.add) { const k = canon(t.k), id = `${k}|${p}`; if (T[k] && !(adds[id]?.w <= t.w)) adds[id] = { ...info(p), k, w: t.w || 0, bid: t.bid }; }
      const got = Object.values(adds).map((x) => ({ ...x, pts: after(x.k, x.p, x.w), n: Object.keys(lineup.P[x.k]?.[x.p]?.byW || {}).filter((w) => w >= x.w).length }));
      for (const t of list) { const m = got.filter((x) => x.k === t.k); t.addPts = sum(m, (x) => x.pts); t.adds = m.length; t.bestAdd = maxBy(m, (x) => x.pts); t.tradeNet = 0; t.trades = 0; }
      const trades = src.tx.filter((t) => t.t === "trade" && t.sides.length === 2 && t.sides.every((x) => T[canon(x.k)])).map((t) => {
        const sd2 = t.sides.map((x) => ({ k: canon(x.k), get: x.get.map((p) => ({ ...info(p), pts: after(canon(x.k), p, t.w || 0) })).sort((a, b) => b.pts - a.pts), other: x.picks?.length || x.faab ? true : false }));
        sd2.forEach((x) => { x.pts = sum(x.get, (y) => y.pts); }); sd2.sort((a, b) => b.pts - a.pts);
        const gap = sd2[0].pts - sd2[1].pts; T[sd2[0].k].tradeNet += gap; T[sd2[1].k].tradeNet -= gap; sd2.forEach((x) => T[x.k].trades++);
        return { w: t.w, sides: sd2, gap };
      }).filter((t) => t.sides.some((x) => x.get.length)).sort((a, b) => b.gap - a.gap);
      moves = { adds: got.filter((x) => x.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 8), trades };
    }

    /* ---------- storylines: sweeps, near misses, revenge ---------- */
    const story = [], sweeps = [];
    {
      const tell = (icon, title, k, text) => story.push({ icon, title, k, text });
      const f = (n) => n.toFixed(1), times = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`, W = (g) => (g.kind === "playoff" ? "in the playoffs" : `in week ${g.week}`);
      const rc = (t) => `${t.row.w}-${t.row.l}${t.row.t ? "-" + t.row.t : ""}`;
      // met twice or more in the regular season and one side won them all
      const pair = {}; for (const g of reg) (pair[[g.a, g.b].sort().join("|")] ||= []).push(g);
      for (const t of list) { t.swept = []; t.sweptBy = []; }
      for (const gs of Object.values(pair)) {
        if (gs.length < 2) continue;
        const won = gs.map((g) => (g.as > g.bs ? g.a : g.bs > g.as ? g.b : null));
        if (!won[0] || won.some((w) => w !== won[0])) continue;
        const k = won[0], o = gs[0].a === k ? gs[0].b : gs[0].a;
        const gm2 = gs.sort((a, b) => a.week - b.week).map((g) => ({ w: g.week, my: g.a === k ? g.as : g.bs, their: g.a === k ? g.bs : g.as }));
        sweeps.push({ k, o, games: gm2, by: sum(gm2, (x) => x.my - x.their) }); T[k].swept.push(o); T[o].sweptBy.push(k);
      }
      sweeps.sort((a, b) => b.games.length - a.games.length || b.by - a.by);
      const ties = (g, t) => { const o = list.filter((x) => x !== t && g(x) === g(t)); return o.length > 2 ? `. Tied with ${o.length} others` : o.length ? `. Tied with ${o.map((x) => `@${x.k}@`).join(" and ")}` : ""; };
      let t = maxBy(list, (x) => x.swept.length); if (t.swept.length > 1) tell("🧹", "Most sweeps", t.k, `Won every meeting against ${times(t.swept.length, "opponent")}${ties((x) => x.swept.length, t)}`);
      t = maxBy(list, (x) => x.sweptBy.length); if (t.sweptBy.length > 1) tell("😵", "Swept the most", t.k, `Lost every meeting with ${times(t.sweptBy.length, "opponent")}${ties((x) => x.sweptBy.length, t)}`);

      // who made the playoffs, once the regular season is over (a first-round bye counts)
      const over = st.complete || po.length > 0, spots = src.playoffTeams;
      if (over) {
        for (const x of list) x.inPo = spots ? x.row.regRank <= spots : x.row.playoffs;
        const out = list.filter((x) => !x.inPo), inn = list.filter((x) => x.inPo), byPts = [...list].sort((a, b) => b.row.pf - a.row.pf);
        if (out.length && inn.length) {
          const place = (x) => byPts.indexOf(x) + 1, o = (n) => n + (["th", "st", "nd", "rd"][((n % 100) - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th");
          t = maxBy(out, (x) => x.row.pf); tell("😤", "Most points, no playoffs", t.k, `${f(t.row.pf)} regular-season points, ${place(t) === 1 ? "the most" : o(place(t)) + " most"} in the league, and stayed home at ${rc(t)}`);
          t = minBy(inn, (x) => x.row.pf); tell("🎟️", "Fewest points, still got in", t.k, `Made the playoffs at ${rc(t)} with ${f(t.row.pf)} points, ${o(place(t))} in the league`);
          const last = Math.min(...inn.map((x) => x.regW)), tie = maxBy(out.filter((x) => x.regW >= last), (x) => x.regW * 1e4 + x.row.pf);
          if (tie) tell("📏", "Missed it by a tiebreaker", tie.k, `${rc(tie)}, as many wins as a team that got in`);
          const wk4 = regWeeks[Math.min(3, regWeeks.length - 1)], early = Object.fromEntries(list.map((x) => [x.k, sum(reg.filter((g) => g.week <= wk4 && (g.a === x.k || g.b === x.k)), (g) => (g.as === g.bs ? 0.5 : (g.as > g.bs) === (g.a === x.k) ? 1 : 0))]));
          if (regWeeks.length >= 10) {
            t = minBy(inn, (x) => early[x.k]); if (early[t.k] <= 1) tell("🧗", "Best comeback", t.k, `Started ${early[t.k]}-${4 - early[t.k]} and still made the playoffs`);
            t = maxBy(out, (x) => early[x.k]); if (early[t.k] >= 3) tell("🫣", "Biggest collapse", t.k, `Started ${early[t.k]}-${4 - early[t.k]} and missed the playoffs`);
          }
        }
        if (st.complete) {
          const top = list.find((x) => x.row.regRank === 1);
          if (top && top.rank > 2) tell("👋", "Top seed, no title game", top.k, `Best regular season at ${rc(top)}, finished ${top.rank === 3 ? "3rd" : top.rank + "th"}`);
          const c = T[st.champion]; if (c && c.row.regRank >= 4) tell("🪄", "Cinderella run", c.k, `Won it all as the No. ${c.row.regRank} seed`);
        }
        // lost to someone in the regular season, then knocked them out
        for (const g of po) if (g.as !== g.bs) {
          const w = g.as > g.bs ? g.a : g.b, l = w === g.a ? g.b : g.a;
          const met = reg.filter((x) => (x.a === w && x.b === l) || (x.a === l && x.b === w));
          if (met.length && met.every((x) => (x.as > x.bs ? x.a : x.b) === l)) tell("🔁", "Playoff revenge", w, `Lost ${met.length === 1 ? "the only meeting" : met.length === 2 ? "both meetings" : `all ${met.length} meetings`} in the regular season, then won when it counted, against @${l}@`);
        }
      }
      // streaks inside this season, playoffs included
      const runs = list.map((x) => { let w = 0, l = 0, bw = 0, bl = 0; for (const s of sides.filter((y) => y.k === x.k).sort((a, b) => a.g.week - b.g.week)) { if (s.my > s.their) { w++; l = 0; } else if (s.my < s.their) { l++; w = 0; } else w = l = 0; bw = Math.max(bw, w); bl = Math.max(bl, l); } return { k: x.k, bw, bl }; });
      for (const r of runs) { T[r.k].winRun = r.bw; T[r.k].lossRun = r.bl; }
      t = maxBy(runs, (x) => x.bw); if (t.bw > 2) tell("⚡", "Longest winning streak", t.k, `${t.bw} in a row`);
      t = maxBy(runs, (x) => x.bl); if (t.bl > 2) tell("🥶", "Longest losing streak", t.k, `${t.bl} in a row`);
      // right score, wrong opponent
      let robbed = null, stole = null;
      for (const w of regWeeks) {
        const L = [...wk[w]].sort((a, b) => b.pts - a.pts); if (L.length < 6) continue;
        const lost = L.findIndex((x) => x.pts < sc[w][opp[w][x.k]]), won = L.length - 1 - [...L].reverse().findIndex((x) => x.pts > sc[w][opp[w][x.k]]);
        if (lost === 1 && (!robbed || L[1].pts > robbed.pts)) robbed = { ...L[1], w };
        if (won >= L.length - 2 && (!stole || L[won].pts < stole.pts)) stole = { ...L[won], w };
      }
      if (robbed) tell("🚨", "Robbed", robbed.k, `Second-highest score of week ${robbed.w} (${f(robbed.pts)}), and lost to the highest`);
      if (stole) tell("🥷", "Got away with one", stole.k, `Won week ${stole.w} with ${f(stole.pts)}, the second-lowest score in the league`);
      if (st.complete && st.champion) { const beat = [...new Set(sides.filter((x) => x.op === st.champion && x.my > x.their).map((x) => x.k))]; if (beat.length && beat.length <= 3) for (const k of beat.slice(0, 3)) { const x = sides.find((y) => y.k === k && y.op === st.champion && y.my > y.their); tell("🗡️", "Beat the champ", k, `${f(x.my)}–${f(x.their)} ${W(x.g)}`); } }
    }

    /* ---------- where this season landed in the league's record book ---------- */
    const book = [];
    if (stats.years.length > 1) {
      const R = stats.records, y = st.year;
      const add = (label, arr, txt) => arr.slice(0, 5).forEach((x, i) => { if ((x.year ?? x.to?.year) === y) book.push({ place: i + 1, label, x, txt }); });
      add("highest score", R.highScores, "score"); add("lowest score", R.lowScores, "score");
      add("biggest blowout", R.blowouts, "margin"); add("closest game", R.closest, "margin");
      add("best season record", R.bestSeasons, "record"); add("most points per game in a season", R.mostPointsSeasons, "ppg"); add("fewest points per game in a season", R.fewestPointsSeasons, "ppg");
      add("longest winning streak", R.winStreaks, "streak"); add("longest losing streak", R.lossStreaks, "streak");
      book.sort((a, b) => a.place - b.place);
    }

    /* ---------- awards ---------- */
    const A = [];
    const give = (icon, title, k, text) => { if (k != null) A.push({ icon, title, k, text }); };
    const f1 = (n) => n.toFixed(1), pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
    const topT = (f, ok = () => true) => maxBy(list.filter(ok), f);
    let t = topT((x) => x.avgAll); give("🔥", "Points king", t.k, `${f1(t.avgAll)} points a week, playoffs included`);
    t = topT((x) => x.crowns); give("👑", "Weekly high scorer", t.k, `Top score in the league ${pl(t.crowns, "time")}`);
    t = topT((x) => x.luck); if (t.luck > 0.3) give("🍀", "Luckiest", t.k, `${f1(t.luck)} more wins than their scores usually earn`);
    t = topT((x) => -x.luck); if (t.luck < -0.3) give("🌧️", "Unluckiest", t.k, `${f1(-t.luck)} fewer wins than their scores usually earn`);
    t = topT((x) => x.paAvg); give("🎯", "Everyone's best game", t.k, `Opponents averaged ${f1(t.paAvg)} against them, the most in the league`);
    t = topT((x) => -x.sd); give("🧱", "Most consistent", t.k, `Scores stayed between ${f1(t.lo)} and ${f1(t.hi)}`);
    t = topT((x) => x.sd); give("🎢", "Boom or bust", t.k, `Anywhere from ${f1(t.lo)} to ${f1(t.hi)}`);
    if (regWeeks.length >= 8) {
      t = topT((x) => x.l4 - x.f4); if (t.l4 > t.f4) give("📈", "Best finish", t.k, `${f1(t.l4)} a week over the last 4, up from ${f1(t.f4)} in the first 4`);
      t = topT((x) => x.f4 - x.l4); if (t.f4 > t.l4) give("📉", "Ran out of gas", t.k, `${f1(t.f4)} a week to start, ${f1(t.l4)} over the last 4`);
    }
    t = topT((x) => x.close); if (t.close > 1) give("💔", "Heartbreaker", t.k, `Lost ${pl(t.close, "game")} by 5 points or less`);
    t = topT((x) => x.closeW); if (t.closeW > 1) give("😅", "Nail-biter", t.k, `Won ${pl(t.closeW, "game")} by 5 points or less`);
    if (draft) { const b = draft.by[0]; give("📋", "Best draft", b.k, `Best value of all ${pl(draft.by.length, "draft")}, led by ${b.best.name}`); }
    if (lineup) {
      t = topT((x) => x.eff ?? 0); give("🧠", "Best lineup setter", t.k, `Started ${Math.round(t.eff * 100)}% of the points available`);
      t = topT((x) => x.left); give("🪑", "Points left on the bench", t.k, `${Math.round(t.left)} points short of perfect lineups`);
      t = topT((x) => x.couldWin); if (t.couldWin) give("🤦", "Their own worst enemy", t.k, `Would have won ${pl(t.couldWin, "more game")} with a perfect lineup`);
    }
    if (moves) {
      t = topT((x) => x.addPts); if (t.addPts > 0) give("🧙", "Waiver wizard", t.k, `${Math.round(t.addPts)} points from pickups${t.bestAdd ? `, led by ${t.bestAdd.name}` : ""}`);
      t = topT((x) => x.tradeNet); if (t.tradeNet > 0) give("🦈", "Trade shark", t.k, `Came out ${Math.round(t.tradeNet)} points ahead in trades`);
    }
    if (proj) {
      t = topT((x) => x.vsProj); if (t.vsProj > 0) give("🚀", st.complete ? "Beat the projections" : "Beating the projections", t.k, `Projected #${t.proj} after the draft, ${st.complete ? "finished" : "now"} #${t.rank}`);
      t = topT((x) => -x.vsProj); if (t.vsProj < 0) give("🫠", "Biggest letdown", t.k, `Projected #${t.proj} after the draft, ${st.complete ? "finished" : "now"} #${t.rank}`);
    }

    return { year: st.year, complete: st.complete, N, T, list: [...list].sort((a, b) => a.rank - b.rank), regWeeks, standings, crowns, gm, final, regAvg,
      power: [...list].sort((a, b) => a.powerRank - b.powerRank), proj, lineup, draft, moves, book, story, sweeps, awards: A, hasDetail: !!D };
  }

  const api = { build, best, pickCurve, letter };
  root.FLHSummary = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
