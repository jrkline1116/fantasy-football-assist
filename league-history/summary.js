// Fantasy League History Assist: the Season Summary page (draws what lib/flh-summary.js works out).
(function (root) {
  root.FLHSummaryView = function (h) {
    const { esc, f1, f2, rec, ord, name, ptag, card } = h;
    const n0 = (n) => Math.round(n).toLocaleString();
    const plus = (n, d = 0) => `<span class="${n > 0.005 ? "pos" : n < -0.005 ? "neg" : ""}">${n > 0 ? "+" : ""}${n.toFixed(d)}</span>`;
    const who = (k) => `<button class="mlink" data-act="sumTeam" data-k="${esc(k)}" title="See ${esc(name(k))}'s season">${esc(name(k))}</button>`;
    const player = (x) => `<b>${esc(x.name)}</b> ${ptag(x.pos)}`;
    const gwk = (g) => (g.kind === "playoff" ? "playoffs" : `Week ${g.week}`);
    const half = (n) => (Number.isInteger(n) ? `${n}` : n.toFixed(1));
    const fin = (r) => (r ? r : "unranked");
    const pickTxt = (x, auction) => (auction ? `$${x.pk.$ || 0}` : `Round ${x.pk.r}, pick ${x.pk.n}`);

    function hero(m) {
      const t = m.list, champ = m.complete ? m.T[t[0].k] : null;
      if (!m.complete) return `<div class="shero"><div class="yr">${m.year} season so far</div><div class="who">${esc(name(t[0].k))} is on top</div>
        <p>${rec(t[0].row.w, t[0].row.l, t[0].row.t)} in the regular season. The champion and final places fill in once the season is over.</p></div>`;
      const g = m.final, F = g ? (g.a === champ.k ? [g.as, g.bs, g.b] : [g.bs, g.as, g.a]) : null;
      const pod = [t[1], t[2]].filter(Boolean);
      return `<div class="shero"><div class="yr">${m.year} champion</div><div class="who">🏆 ${esc(name(champ.k))}</div><div class="tn">${esc(champ.row.teamName)}</div>
        ${F ? `<p>Beat ${esc(name(F[2]))} <b class="num">${f1(F[0])}–${f1(F[1])}</b> in the final${m.lineup?.finalMvp ? `. ${esc(m.lineup.finalMvp.name)} led the way with ${f1(m.lineup.finalMvp.f)}` : ""}.</p>` : ""}
        <p class="pod">${pod.map((x, i) => `${["🥈", "🥉"][i]} ${esc(name(x.k))}`).join(" &nbsp; ")}</p></div>`;
    }

    // storyline text can name another manager as @key@
    const plain = (s) => s.replace(/@(.+?)@/g, (_, k) => name(k));
    const rows = (list, mine) => `<ul class="alist">${list.map((a) => `<li><span class="ic" aria-hidden="true">${a.icon}</span><div><div class="at"><span>${esc(a.title)}</span>${mine ? "" : who(a.k)}</div><div class="d">${esc(plain(a.text))}</div></div></li>`).join("")}</ul>`;
    const sweeps = (m) => `<div class="scroll"><table class="tight"><thead><tr><th class="l">Won them all</th><th class="l">Lost them all</th><th class="l">Scores</th></tr></thead><tbody>${m.sweeps.map((s) => `<tr><td class="l mgr">${who(s.k)}</td><td class="l">${who(s.o)}</td><td class="l num">${s.games.map((g) => `${f1(g.my)}–${f1(g.their)} <span class="muted">wk ${g.w}</span>`).join("<br>")}</td></tr>`).join("")}</tbody></table></div>`;

    // One person's season, in one card
    function team(m, k) {
      const t = m.T[k]; if (!t) return "";
      const r = t.row, res = m.complete ? (t.rank === 1 ? "🏆 Champion" : `Finished ${ord(t.rank)} of ${m.N}`) : `${ord(t.rank)} of ${m.N} so far`;
      const swB = t.sw.reduce((a, x) => (x.w > a.w ? x : a)), swW = t.sw.reduce((a, x) => (x.w < a.w ? x : a));
      const c = [
        ["Record", `${rec(r.w, r.l, r.t)}${r.pw + r.pl ? ` <span class="avg">(${r.pw}-${r.pl} in playoffs)</span>` : ""}`, Math.abs(t.luck) < 0.5 ? "About what their scores earned" : `${f1(Math.abs(t.luck))} ${t.luck > 0 ? "more" : "fewer"} wins than their scores usually earn`],
        ["Average score", f1(t.avgAll), `High ${f1(t.hi)}, low ${f1(t.lo)}. ${ord([...m.list].sort((a, b) => b.avgAll - a.avgAll).indexOf(t) + 1)} in the league`],
        ["Power ranking", `#${t.powerRank}`, t.proj ? `Projected #${t.proj} after the draft` : `Top score of the week ${t.crowns} time${t.crowns === 1 ? "" : "s"}`],
        t.mvp && ["Most valuable player", esc(t.mvp.name), `${n0(t.mvp.pts)} points in ${t.mvp.n} starts`],
        t.draft && ["Draft grade", t.draft.grade, `${ord(t.draft.rank)} of ${m.draft.by.length}. Best pick: ${esc(t.draft.best.name)}. Worst: ${esc(t.draft.worst.name)}`],
        t.bestAdd?.pts >= 15 && ["Best pickup", esc(t.bestAdd.name), `${n0(t.bestAdd.pts)} points in ${t.bestAdd.n} starts after a week ${t.bestAdd.w || 1} add${t.bestAdd.bid ? ` ($${t.bestAdd.bid})` : ""}`],
        t.eff != null && ["Lineup score", `${Math.round(t.eff * 100)}%`, `${n0(t.left)} points left on the bench${t.couldWin ? `, which cost ${t.couldWin} win${t.couldWin === 1 ? "" : "s"}` : ""}`],
        t.bestWin && ["Best win", `${f1(t.bestWin.my)}–${f1(t.bestWin.their)}`, `Over ${esc(name(t.bestWin.op))}, ${gwk(t.bestWin.g)}`],
        t.worstLoss && ["Toughest loss", `${f1(t.worstLoss.my)}–${f1(t.worstLoss.their)}`, `To ${esc(name(t.worstLoss.op))}, ${gwk(t.worstLoss.g)}`],
        (t.swept.length || t.sweptBy.length) && ["Head to head", t.swept.length ? `Swept ${t.swept.map((x) => esc(name(x))).join(", ")}` : `Swept by ${t.sweptBy.map((x) => esc(name(x))).join(", ")}`, t.swept.length && t.sweptBy.length ? `Swept by ${t.sweptBy.map((x) => esc(name(x))).join(", ")}` : "Every regular-season meeting"],
        ["With another schedule", `${half(swB.w)}-${half(swB.l)} to ${half(swW.w)}-${half(swW.l)}`, `Best with ${swB.k === k ? "their own" : `${esc(name(swB.k))}'s`}, worst with ${swW.k === k ? "their own" : `${esc(name(swW.k))}'s`}`],
      ].filter(Boolean);
      const aw = [...m.awards, ...m.story].filter((a) => a.k === k);
      const L = m.lineup, d = t.draft && [...t.draft.picks].sort((a, b) => a.pk.n - b.pk.n);
      return `<div class="thead"><div><h2>${esc(name(k))}</h2><span class="tn">${esc(r.teamName)}</span></div><div class="res">${res}</div></div>
        <div class="actions"><button class="btn small" data-act="sumShareTeam" data-k="${esc(k)}">Share this page 🔗</button><button class="btn ghost small" data-act="roster" data-year="${m.year}" data-k="${esc(k)}">Roster and moves</button></div>
        ${aw.length ? rows(aw, true) : ""}
        <h3>Season stats</h3><dl class="tstats">${c.map(([a, b, x]) => `<div><dt>${a}</dt><dd><b>${b}</b><span>${x}</span></dd></div>`).join("")}</dl>
        ${L ? `<h3>Points per week by position</h3><div class="posrow">${L.posList.map((p) => `<div><span>${p}</span><b class="num">${f1(L.posAvg[p][k])}</b><span>${ord(L.posRank[p].get(k))}</span></div>`).join("")}</div>` : ""}
        <details class="more"><summary>Every game</summary><div class="scroll"><table class="tight"><thead><tr><th>Week</th><th class="l">Opponent</th><th class="l">Result</th><th>Rank that week</th></tr></thead><tbody>
          ${t.log.map((x) => `<tr><td class="num">${x.w}${x.po ? "*" : ""}</td><td class="l">${esc(name(x.op))}</td><td class="l num"><b class="${x.my > x.their ? "pos" : x.my < x.their ? "neg" : ""}">${x.my > x.their ? "W" : x.my < x.their ? "L" : "T"}</b> ${f1(x.my)}–${f1(x.their)}</td><td class="num">${x.rk ? ord(x.rk) : "—"}</td></tr>`).join("")}</tbody></table></div>${t.log.some((x) => x.po) ? `<p class="sub">* Playoffs</p>` : ""}</details>
        ${d ? `<details class="more"><summary>Every draft pick, regraded</summary><div class="scroll"><table class="tight"><thead><tr><th>${m.draft.auction ? "Price" : "Pick"}</th><th class="l">Player</th><th class="l">Drafted → finished</th><th>Value</th></tr></thead><tbody>
          ${d.map((x) => `<tr><td class="num">${m.draft.auction ? `$${x.pk.$ || 0}` : x.pk.n}</td><td class="l">${player(x)}</td><td class="l num">${x.pos}${x.dpos} → ${x.fpos ? x.pos + x.fpos : "unranked"}</td><td class="num">${plus(x.plus)}</td></tr>`).join("")}</tbody></table></div></details>` : ""}`;
    }

    // Standings place after every week. One line stands out; tap another to switch.
    function race(m, sel) {
      const W = m.regWeeks, N = m.N, x0 = 26, x1 = 560, y0 = 14, dy = 25, w = 720, ht = y0 + dy * (N - 1) + 34;
      if (W.length < 3) return "";
      const X = (i) => x0 + ((x1 - x0) * i) / (W.length - 1), Y = (r) => y0 + dy * (r - 1);
      const last = m.standings[W[W.length - 1]];
      const line = (t) => {
        const on = t.k === sel, pts = W.map((wk, i) => `${X(i).toFixed(1)},${Y(m.standings[wk][t.k])}`);
        return `<g class="ln${on ? " on" : ""}" data-act="sumRace" data-k="${esc(t.k)}"><title>${esc(name(t.k))}: ${W.map((wk) => `wk ${wk} ${ord(m.standings[wk][t.k])}`).join(", ")}</title>
          <polyline class="hit" points="${pts.join(" ")}"/><polyline points="${pts.join(" ")}"/>${on ? W.map((wk, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(m.standings[wk][t.k])}" r="4.5"/>`).join("") : ""}
          <text x="${x1 + 12}" y="${Y(last[t.k]) + 5}">${esc(name(t.k))}</text></g>`;
      };
      const ord2 = [...m.list].sort((a, b) => (a.k === sel) - (b.k === sel));
      return `<div class="scroll racebox"><svg class="race" viewBox="0 0 ${w} ${ht}" role="img" aria-label="Place in the standings after each week">
        ${[...Array(N)].map((_, i) => `<text class="ax" x="4" y="${Y(i + 1) + 4}">${i + 1}</text>`).join("")}
        ${W.map((wk, i) => `<text class="ax" x="${X(i)}" y="${ht - 6}" text-anchor="middle">${wk}</text>`).join("")}
        ${ord2.map(line).join("")}</svg></div><p class="sub">Place in the standings after each regular-season week. Tap a name to follow that team.</p>`;
    }

    function power(m) {
      return `<div class="scroll"><table class="tight"><thead><tr><th>Rank</th><th class="l">Manager</th><th>Score</th><th>${m.complete ? "Finished" : "Standing"}</th><th>Record vs everyone</th><th>Last 4 weeks</th></tr></thead><tbody>
        ${m.power.map((t) => `<tr><td class="num rank1">${t.powerRank}</td><td class="l mgr">${who(t.k)}<span class="tn">${esc(t.row.teamName)}</span></td><td class="num"><b>${f1(t.power)}</b></td><td class="num">${ord(t.rank)}</td><td class="num">${(t.apPct * 100).toFixed(0)}%</td><td class="num">${f1(t.l4)}</td></tr>`).join("")}</tbody></table></div>`;
    }

    function points(m) {
      const L = [...m.list].sort((a, b) => b.avgAll - a.avgAll), lo = Math.min(...L.map((t) => t.lo)), hi = Math.max(...L.map((t) => t.hi)), P = (v) => ((v - lo) / (hi - lo || 1)) * 100;
      return `<div class="scroll"><table><thead><tr><th class="l">Manager</th><th>Average</th><th>Regular season</th><th>Playoffs</th><th>High</th><th>Low</th><th class="l">Low to high</th><th>Against</th><th>Weekly highs</th></tr></thead><tbody>
        ${L.map((t) => `<tr><td class="l mgr">${who(t.k)}</td><td class="num"><b>${f1(t.avgAll)}</b></td><td class="num">${f1(t.avgReg)}</td><td class="num">${f1(t.avgPo)}</td><td class="num">${f1(t.hi)}</td><td class="num">${f1(t.lo)}</td>
          <td class="l"><span class="rng" title="${f1(t.lo)} to ${f1(t.hi)}, average ${f1(t.avgAll)}"><i style="left:${P(t.lo).toFixed(1)}%;width:${(P(t.hi) - P(t.lo)).toFixed(1)}%"></i><b style="left:${P(t.avgAll).toFixed(1)}%"></b></span></td><td class="num">${f1(t.paAvg)}</td><td class="num">${t.crowns || `<span class="muted">0</span>`}</td></tr>`).join("")}</tbody></table></div>`;
    }

    function projected(m) {
      return `<div class="scroll"><table class="tight"><thead><tr><th>Projected</th><th class="l">Manager</th><th>${m.complete ? "Finished" : "Now"}</th><th class="l">Difference</th></tr></thead><tbody>
        ${m.proj.rows.map((t) => `<tr><td class="num rank1">${ord(t.proj)}</td><td class="l mgr">${who(t.k)}</td><td class="num"><b>${ord(t.rank)}</b></td><td class="l">${t.vsProj > 0 ? `<span class="pos">▲ ${t.vsProj} better</span>` : t.vsProj < 0 ? `<span class="neg">▼ ${-t.vsProj} worse</span>` : "Right on"}</td></tr>`).join("")}</tbody></table></div>`;
    }

    function draft(m) {
      const d = m.draft;
      return `<div class="scroll"><table><thead><tr><th>Grade</th><th class="l">Manager</th><th class="l">Best pick</th><th class="l">Worst pick</th><th>Value</th></tr></thead><tbody>
          ${d.by.map((b) => { const c = (x) => `${player(x)}<span class="tn">${pickTxt(x, d.auction)} · ${x.pos}${x.dpos} → ${x.fpos ? x.pos + x.fpos : "unranked"}</span>`; return `<tr><td><span class="grade g${b.grade[0]}">${b.grade}</span></td><td class="l mgr">${who(b.k)}</td><td class="l">${c(b.best)}</td><td class="l">${c(b.worst)}</td><td class="num">${plus(b.plus)}</td></tr>`; }).join("")}</tbody></table></div>
        `;
    }
    function hits(m) {
      const d = m.draft, x2 = (x) => `<li>${player(x)}<span class="tn">${who(x.k)} · ${pickTxt(x, d.auction)} · went ${x.pos}${x.dpos}, finished ${x.fpos ? x.pos + x.fpos : "unranked"}</span></li>`;
      return `<div class="two"><div><h3>Steals of the draft</h3><ol class="slist">${d.steals.map(x2).join("")}</ol></div><div><h3>Biggest misses</h3><ol class="slist">${d.busts.map(x2).join("")}</ol></div></div>
`;
    }
    function redo(m) {
      const d = m.draft, rounds = []; for (const x of d.redo) (rounds[x.rd - 1] ||= []).push(x);
      const row = (x) => `<tr><td class="num rank1">${x.adp}</td><td class="l">${player(x)}<span class="tn">${x.pos}${x.r}, ${f1(x.pts)} points</span></td><td class="l">${x.was ? `${pickTxt(x.was, d.auction)}<span class="tn">${who(x.was.k)}</span>` : `<span class="muted">Not drafted</span>`}</td><td class="num">${x.move == null ? "—" : x.move ? `<span class="${x.move > 0 ? "pos" : "neg"}">${x.move > 0 ? "▲" : "▼"} ${Math.abs(x.move)}</span>` : "Same"}</td></tr>`;
      return rounds.map((r, i) => `<details class="more"${i ? "" : " open"}><summary>Round ${i + 1}</summary><div class="scroll"><table class="tight"><thead><tr><th>ADP</th><th class="l">Player</th><th class="l">${d.auction ? "Really cost" : "Really went"}</th><th>Change</th></tr></thead><tbody>${r.map(row).join("")}</tbody></table></div></details>`).join("");
    }

    function positions(m) {
      const L = m.lineup, a = (r) => Math.max(0, Math.round(42 * (1 - (r - 1) / Math.max(1, m.N - 1))));
      const cell = (t, p) => { const r = L.posRank[p].get(t.k); return `<td class="num heat" style="--h:${a(r)}%">${f1(L.posAvg[p][t.k])}<span class="tn">${ord(r)}</span></td>`; };
      return `<div class="scroll"><table class="compact"><thead><tr><th class="l">Manager</th>${L.posList.map((p) => `<th>${p}</th>`).join("")}</tr></thead><tbody>
        ${m.list.map((t) => `<tr><td class="l mgr">${who(t.k)}</td>${L.posList.map((p) => cell(t, p)).join("")}</tr>`).join("")}</tbody></table></div>`;
    }
    function tops(m) {
      return `<div class="cards">${m.draft.top.filter((x) => x.list.length).map((x) => `<div class="card"><div class="k">${x.pos}</div><ol class="slist">${x.list.map((y) => `<li><b>${esc(y.name)}</b> <span class="num">${f1(y.pts)}</span><span class="tn">${y.was ? `Drafted by ${esc(name(y.was.k))}, ${pickTxt(y.was, m.draft.auction).toLowerCase()}` : "Not drafted"}${y.end && y.end !== y.was?.k ? `. Ended with ${esc(name(y.end))}` : ""}</span></li>`).join("")}</ol></div>`).join("")}</div>`;
    }

    function lineups(m) {
      const L = m.lineup, rows = [...m.list].sort((a, b) => (b.eff ?? 0) - (a.eff ?? 0));
      return `<div class="cards">${card("Best start of the year", esc(L.bigStart.name), `${f1(L.bigStart.pts)} for ${esc(name(L.bigStart.k))}, week ${L.bigStart.w}`, "gold")}
          ${L.mvp ? card("League MVP", esc(L.mvp.name), `${n0(L.mvp.pts)} points started for ${esc(name(L.mvp.k))}`) : ""}
          ${L.bigBench ? card("Best game on a bench", esc(L.bigBench.name), `${f1(L.bigBench.pts)} sat for ${esc(name(L.bigBench.k))}, week ${L.bigBench.w}`) : ""}
          ${L.goose ? card("Worst start", esc(L.goose.name), `${f1(L.goose.pts)} for ${esc(name(L.goose.k))}, week ${L.goose.w}`) : ""}
          ${L.worstSit ? card("Worst lineup call", esc(name(L.worstSit.k)), `Scored ${f1(L.worstSit.act)} in week ${L.worstSit.w} with ${f1(L.worstSit.opt)} available`) : ""}</div>
        <div class="scroll" style="margin-top:12px"><table><thead><tr><th class="l">Manager</th><th>Lineup score</th><th>Left on bench</th><th>Per week</th><th>Perfect weeks</th><th>Wins it cost</th></tr></thead><tbody>
          ${rows.map((t) => `<tr><td class="l mgr">${who(t.k)}</td><td class="num"><b>${t.eff == null ? "—" : Math.round(t.eff * 100) + "%"}</b></td><td class="num">${n0(t.left)}</td><td class="num">${f1(t.lw ? t.left / t.lw : null)}</td><td class="num">${t.perfect}</td><td class="num">${t.couldWin}</td></tr>`).join("")}</tbody></table></div>`;
    }

    function moves(m) {
      const M = m.moves;
      return `<div class="two">${M.adds.length ? `<div><h3>Best pickups</h3><ol class="slist">${M.adds.map((x) => `<li>${player(x)} <span class="num">${n0(x.pts)}</span><span class="tn">${who(x.k)} · week ${x.w || 1}${x.bid ? ` for $${x.bid}` : ""} · ${x.n} start${x.n === 1 ? "" : "s"}</span></li>`).join("")}</ol></div>` : ""}
        ${M.trades.length ? `<div><h3>Trades, regraded</h3><ol class="slist">${M.trades.slice(0, 6).map((t) => `<li>${t.sides.map((s, i) => `<div>${i === 0 && t.gap >= 1 && !t.sides.some((y) => y.other) ? "✅ " : ""}<b>${esc(name(s.k))}</b> got ${s.get.map((p) => esc(p.name)).join(", ") || "no players"}${s.other ? " and picks or budget" : ""}: <span class="num">${n0(s.pts)}</span></div>`).join("")}<span class="tn">Week ${t.w || 1}</span></li>`).join("")}</ol></div>` : ""}</div>`;
    }

    function luck(m) {
      const L = [...m.list].sort((a, b) => b.luck - a.luck);
      return `<div class="scroll"><table><thead><tr><th class="l">Manager</th><th>Record</th><th>Expected wins</th><th>Luck</th><th class="l">Best with this schedule</th><th class="l">Worst with this schedule</th></tr></thead><tbody>
        ${L.map((t) => { const b = t.sw.reduce((a, x) => (x.w > a.w ? x : a)), w = t.sw.reduce((a, x) => (x.w < a.w ? x : a)), o = (x) => `${half(x.w)}-${half(x.l)} <span class="muted">${x.k === t.k ? "own" : esc(name(x.k))}</span>`;
          return `<tr><td class="l mgr">${who(t.k)}</td><td class="num">${rec(t.row.w, t.row.l, t.row.t)}</td><td class="num">${f1(t.xw)}</td><td class="num">${plus(t.luck, 1)}</td><td class="l num">${o(b)}</td><td class="l num">${o(w)}</td></tr>`; }).join("")}</tbody></table></div>`;
    }

    const bookTxt = (b) => {
      const x = b.x;
      return b.txt === "score" ? `${f1(x.my)} by ${esc(name(x.me))}` : b.txt === "margin" ? `${esc(name(x.win))} over ${esc(name(x.lose))} by ${f2(x.ws - x.ls)}`
        : b.txt === "record" ? `${esc(name(x.key))}, ${rec(x.w, x.l, x.t)}` : b.txt === "ppg" ? `${esc(name(x.key))}, ${f1(x.pfPg)}` : `${esc(name(x.key))}, ${x.len} straight`;
    };

    return function view(m, o) {
      if (!m) return `<p class="sub">No regular-season games yet for this season.</p>`;
      const g = m.gm, side = (lab, x, cls) => (x ? card(lab, f1(x.my), `${esc(name(x.k))} vs ${esc(name(x.op))}, ${gwk(x.g)}`, cls) : ""), mar = (lab, x) => (x ? card(lab, f2(x.ws - x.ls), `${esc(name(x.win))} ${f1(x.ws)}–${f1(x.ls)} ${esc(name(x.lose))}, ${gwk(x.g)}`) : "");
      const sub = (id, label, note, body) => ({ id, label, note, body });
      const has = (k) => m.awards.find((a) => a.title === k) || m.story.find((a) => a.title === k);
      const top = [m.power[0] && { icon: "💪", title: m.complete ? "No. 1 in the power rankings" : "No. 1 in the power rankings", k: m.power[0].k, text: `Would beat ${Math.round(m.power[0].apPct * 100)}% of the league in an average week` },
        ...["Points king", "Best draft", "Beat the projections", "Beating the projections", "Unluckiest", "Most points, no playoffs", "Most sweeps", "Points left on the bench"].map(has)].filter(Boolean);
      // Sections, each with one or more short views. Only one view shows at a time.
      const S = [
        ["awards", "Awards", [sub("awards", "Awards", "", rows(m.awards))]],
        ["rank", "Rankings", [
          sub("power", "Power", `The best team, whatever the bracket said: 40% record if you played everyone every week, 25% average points, 20% actual wins, 15% form over the last 4 regular-season weeks.`, power(m)),
          sub("points", "Points", "Average per week, playoffs included. Consolation games don't count. The mark on each bar is the average.", points(m)),
          m.proj && sub("proj", "Projected", m.proj.by === "espn" ? `ESPN's projected finish right after your draft, next to ${m.complete ? "the real one" : "today's standings"}.` : `Projected from each team's best drafted lineup using preseason projections, next to ${m.complete ? "the real finish" : "today's standings"}.`, projected(m)),
          sub("race", "Weekly", "", race(m, o.race || m.list[0].k)),
          sub("luck", "Luck", "Expected wins compare each week's score with every other team's. The last two columns replay the season with someone else's schedule.", luck(m))]],
        ["draft", "Draft", m.draft ? [
          sub("draft", "Grades", "Based on how players finished: season points above a replacement-level player, compared with what that draft spot usually returned in your league. Graded on a curve.", draft(m)),
          sub("hits", "Steals and misses", "", hits(m)),
          sub("redo", "Suggested ADP", `If you drafted again knowing how the season ${m.complete ? "went" : "has gone so far"}, this is the order players should go. It compares each player's season points with a replacement at his position under your league's scoring and lineup, so a quarterback with more points can still go after a running back. ▲ should have gone earlier, ▼ later.`, redo(m)),
          sub("tops", "Top players", "The best finishers at each position and who had them.", tops(m))] : []],
        ["players", "Lineups", m.lineup ? [
          sub("lineups", "Decisions", "Lineup score is points started out of the best possible lineup that week.", lineups(m)),
          sub("positions", "By position", "Points per week from each team's starters, with their place in the league. Darker is better.", positions(m)),
          m.moves && (m.moves.adds.length || m.moves.trades.length) && sub("moves", "Pickups and trades", "Counting only points scored in the lineup after the move.", moves(m))] : []],
        ["match", "Matchups", [
          m.story.length && sub("story", "Storylines", "", rows(m.story)),
          m.sweeps.length && sub("sweeps", "Sweeps", "Met more than once in the regular season, and one side won every time.", sweeps(m)),
          sub("games", "Big games", "", `<div class="cards">${side("Highest score", g.high, "gold")}${side("Lowest score", g.low)}${mar("Biggest blowout", g.blowout)}${mar("Closest game", g.closest)}${side("Best score in a loss", g.bestLoss)}${side("Lowest score in a win", g.worstWin)}</div>`),
          m.book.length && sub("book", "Record book", `Where ${m.year} landed on the league's all-time lists.`, `<div class="cards">${m.book.slice(0, 9).map((b) => card(`${b.place === 1 ? "All-time" : ord(b.place)} ${b.label}`, b.place === 1 ? "🏅 No. 1" : `No. ${b.place}`, bookTxt(b), b.place === 1 ? "gold" : "")).join("")}</div>`)]],
      ].map(([id, label, v]) => ({ id, label, views: v.filter((x) => x && x.body) })).filter((x) => x.views.length);
      const go = (id, label, cls, on) => `<button class="${cls}" data-act="sumView" data-v="${id}"${on == null ? "" : ` aria-pressed="${on}"`}>${label}</button>`;
      const tiles = (skip) => `<div class="tiles">${m.list.filter((t) => t.k !== skip).map((t) => `<button class="tile" data-act="sumTeam" data-k="${esc(t.k)}"><span class="pl num">${m.complete && t.rank === 1 ? "🏆" : t.rank}</span><span class="nm"><b>${esc(name(t.k))}</b><span class="tn">${rec(t.row.w, t.row.l, t.row.t)}${t.draft ? ` · Draft ${t.draft.grade}` : ""}</span></span></button>`).join("")}</div>`;
      const more = `<h2>More from ${m.year}</h2><div class="secs">${S.map((x) => go(x.views[0].id, x.label, "sec")).join("")}</div>`;

      // one team's page
      if (o.view === "teams" && o.team) return `${o.back ? "" : `<p>${go("top", "‹ League summary", "btn ghost small")}</p>`}${o.note || ""}
        <section class="ssec">${team(m, o.team)}</section><h2>Other teams</h2>${tiles(o.team)}`;

      // o.view is a view's id or a section's id; anything else is the front page
      const flat = S.flatMap((x) => x.views.map((v) => ({ sec: x, v })));
      const at = flat.findIndex((x) => x.v.id === o.view || x.sec.id === o.view), cur = flat[at], next = flat[at + 1];
      if (!cur) return `${hero(m)}
        <div class="actions sact"><button class="btn" data-act="share">Share this summary 🔗</button></div>${o.note || ""}
        ${rows(top)}
        <h2>Tap a team for its full stats</h2>${tiles()}
        ${more}`;
      return `<nav class="snav" id="snav" aria-label="Season summary sections"><div class="secs">${go("top", "‹ Summary", "sec", false)}${S.map((x) => go(x.views[0].id, x.label, "sec", x === cur.sec)).join("")}</div>
          ${cur.sec.views.length > 1 ? `<div class="subs">${cur.sec.views.map((v) => go(v.id, v.label, "subv", v === cur.v)).join("")}</div>` : ""}</nav>
        ${o.note || ""}
        <section class="ssec">${cur.v.note ? `<p class="sub">${cur.v.note}</p>` : ""}${cur.v.body}</section>
        ${next ? `<div class="snext">${go(next.v.id, `Next: ${next.sec === cur.sec ? next.v.label : next.sec.label} ›`, "btn ghost")}</div>` : ""}`;
    };
  };
})(window);
