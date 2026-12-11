// ---------- League state: schedule, standings, stats, trades, draft, playoffs, offseason ----------
const L = (() => {
  const CAP = 165000000, TAX = 201000000, APRON1 = 209700000, APRON2 = 222000000, APRON = APRON2, MIN_SAL = 1272870;
  const ROSTER_MAX = 18, ROSTER_MIN = 13;
  const SAVE_KEY = 'nbagm_save_v1';
  let G = null;
  let stCache = null, stVer = 0;
  const bump = () => { stVer++; };

  // ---------- basic access ----------
  const team = tid => G.teams[tid];
  const P = id => G.pmap[id];
  const roster = tid => G.players.filter(p => p.tid === tid);
  const payroll = tid => roster(tid).reduce((s, p) => s + p.sal, 0) + (G.teams[tid].dead || 0);
  const dateOf = day => U.addDays(G.start, day);
  const seasonKey = () => G.phase === 'playoffs' ? 'p' + G.season : String(G.season);
  const isUser = tid => tid === G.userTid;
  function news(text, type) { G.news.unshift({ day: G.day, date: dateOf(G.day), text, type: type || 'info' }); if (G.news.length > 300) G.news.length = 300; }
  function rebuildMap() { G.pmap = {}; G.players.forEach(p => G.pmap[p.id] = p); G.byDay = {}; G.games.forEach(g => { (G.byDay[g.day] = G.byDay[g.day] || []).push(g); }); }

  // ---------- new game ----------
  function newGame(userTid, opts) {
    const D = JSON.parse(JSON.stringify(window.NBA_DATA));
    G = {
      v: 1, season: D.season, start: (D.season - 1) + '-10-20', userTid, day: 0, phase: 'regular',
      teams: D.teams.map(t => Object.assign(t, { tactics: { pace: 0, focus: 'balanced', def: 'man', dbl: false }, rotation: null, autoRot: true, dead: 0 })),
      players: D.players.map(p => Object.assign(p, { st: {}, mood: 65, tradedDay: -99, signedDay: -99 })),
      games: [], news: [], history: [], picks: [], nextPid: D.players.length + 1, scoutPts: 8, scoutLevel: 2,
      settings: Object.assign({ clutch: 'normal', autoplayUser: false }, opts || {}),
      dropped: [], inbox: [], offers: [], transactions: [], board: [], tstats: {}, v: 2,
    };
    G.teams[userTid].autoRot = false;
    G.teams.forEach((t, i) => t.rotation = autoRotation(i));
    rebuildMap();
    genSchedule();
    genPicks(G.season); genPicks(G.season + 1);
    G.draftClass = genDraftClass(G.season);
    rebuildMap(); bump();
    G.talentBase = talentSnapshot();
    if (typeof X !== 'undefined') X.newSeasonSetup(true);
    news(`Welcome, GM of the ${team(userTid).full}! The ${D.seasonLabel} season tips off ${U.fmtDate(G.start, { month: 'long', day: 'numeric' })}.`, 'big');
    return G;
  }

  // ---------- rotations ----------
  function healthy(p) { return !p.inj || p.inj.games <= 0; }
  function autoRotation(tid) {
    const ps = roster(tid).filter(healthy).sort((a, b) => b.ovr - a.ovr);
    const isG = p => p.pos === 'PG' || p.pos === 'SG', isB = p => p.pos === 'C' || (p.pos === 'PF' && p.hgt >= 81);
    let st = ps.slice(0, 5);
    const bench = ps.slice(5);
    const fix = (needFn, cond) => {
      if (cond(st)) return;
      const cand = bench.find(needFn); if (!cand) return;
      // swap out lowest non-critical
      const out = st.slice().reverse().find(p => !needFn(p));
      if (!out) return;
      st[st.indexOf(out)] = cand; bench.splice(bench.indexOf(cand), 1, out);
    };
    fix(isG, s => s.some(isG));
    fix(isB, s => s.some(isB));
    while (st.filter(isB).length > 3) { const out = st.slice().reverse().find(isB); const cand = bench.find(p => !isB(p)); if (!cand) break; st[st.indexOf(out)] = cand; bench.splice(bench.indexOf(cand), 1, out); }
    bench.sort((a, b) => b.ovr - a.ovr);
    const minutes = {};
    st.forEach(p => minutes[p.id] = U.clamp(Math.round(29 + (p.ovr - 76) * 0.5), 24, 36));
    const bm = [24, 20, 16, 13, 8, 0, 0, 0, 0, 0, 0, 0, 0];
    bench.forEach((p, i) => minutes[p.id] = bm[i] || 0);
    roster(tid).filter(p => !healthy(p)).forEach(p => minutes[p.id] = 0);
    // normalise to 240
    let sum = Object.values(minutes).reduce((a, b) => a + b, 0);
    const ids = Object.keys(minutes).filter(k => minutes[k] > 0);
    let guard = 0;
    while (sum !== 240 && guard++ < 500) {
      const id = ids[guard % ids.length];
      if (sum > 240 && minutes[id] > 6) { minutes[id]--; sum--; } else if (sum < 240 && minutes[id] < 36) { minutes[id]++; sum++; }
    }
    return { starters: st.map(p => p.id), minutes };
  }
  function sanitizeRotation(tid) {
    const t = team(tid);
    if (t.autoRot || !t.rotation) { t.rotation = autoRotation(tid); return; }
    const ids = new Set(roster(tid).map(p => p.id));
    t.rotation.starters = t.rotation.starters.filter(id => ids.has(id));
    Object.keys(t.rotation.minutes).forEach(id => { if (!ids.has(+id)) delete t.rotation.minutes[id]; });
    roster(tid).forEach(p => { if (t.rotation.minutes[p.id] == null) t.rotation.minutes[p.id] = 0; });
  }

  // ---------- schedule ----------
  function eulerOrient(n, edges) {
    // edges: [[a,b]] of a 4-regular multigraph; returns oriented edges with in=out
    const adj = Array.from({ length: n }, () => []);
    edges.forEach((e, i) => { adj[e[0]].push(i); adj[e[1]].push(i); });
    const used = new Array(edges.length).fill(false), out = [];
    for (let s = 0; s < n; s++) {
      const stack = [s];
      while (stack.length) {
        const v = stack[stack.length - 1];
        const ei = adj[v].find(i => !used[i]);
        if (ei == null) { stack.pop(); continue; }
        used[ei] = true;
        const w = edges[ei][0] === v ? edges[ei][1] : edges[ei][0];
        out.push([v, w]);
        stack.push(w);
      }
    }
    return out;
  }
  function genSchedule() {
    const T = G.teams, n = T.length;
    const matchups = []; // [home, away]
    const add = (h, a, k) => { for (let i = 0; i < k; i++) matchups.push([h, a]); };
    for (const conf of ['East', 'West']) {
      const ids = T.map((t, i) => i).filter(i => T[i].conf === conf);
      // choose 4-regular "3-game" graph among non-division conference opponents
      let edges = null;
      for (let tries = 0; tries < 500 && !edges; tries++) {
        const deg = {}; ids.forEach(i => deg[i] = 0);
        const cand = [];
        for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) if (T[ids[x]].div !== T[ids[y]].div) cand.push([ids[x], ids[y]]);
        U.shuffle(cand);
        const e = [];
        for (const [a, b] of cand) if (deg[a] < 4 && deg[b] < 4) { e.push([a, b]); deg[a]++; deg[b]++; }
        if (ids.every(i => deg[i] === 4)) edges = e;
      }
      const three = new Set(edges.map(([a, b]) => a + '-' + b));
      const oriented = eulerOrient(n, edges);
      for (const [h, a] of oriented) { add(h, a, 2); add(a, h, 1); }
      for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
        const a = ids[x], b = ids[y];
        if (T[a].div === T[b].div) { add(a, b, 2); add(b, a, 2); }
        else if (!three.has(a + '-' + b) && !three.has(b + '-' + a)) { add(a, b, 2); add(b, a, 2); }
      }
    }
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (T[a].conf !== T[b].conf) { add(a, b, 1); add(b, a, 1); }
    // assign dates
    const asbStart = daysBetween(G.start, G.season + '-02-13'), asbEnd = asbStart + 5;
    const lastDay = daysBetween(G.start, G.season + '-04-12');
    let pool = U.shuffle(matchups.slice());
    const remaining = new Array(n).fill(82);
    const lastPlayed = new Array(n).fill(-9), prevPlayed = new Array(n).fill(-9);
    G.games = [];
    let gid = 1;
    for (let d = 0; pool.length; d++) {
      if (d >= asbStart && d < asbEnd) continue;
      const daysLeft = Math.max(1, lastDay - d + 1 - (d < asbStart ? 5 : 0));
      let target = Math.max(2, Math.round(pool.length / daysLeft * U.r(0.6, 1.4)));
      if (U.dow(dateOf(d)) === 1 || U.dow(dateOf(d)) === 4) target = Math.round(target * 0.75);
      if (d >= lastDay) target = 15;
      const busy = new Set();
      pool.sort((x, y) => (remaining[y[0]] + remaining[y[1]]) - (remaining[x[0]] + remaining[x[1]]) + U.r(-6, 6));
      const left = [];
      let cnt = 0;
      for (const m of pool) {
        const [h, a] = m;
        let ok = cnt < target && !busy.has(h) && !busy.has(a);
        if (ok) for (const t of m) { if (lastPlayed[t] === d - 1 && (prevPlayed[t] === d - 2 || !U.chance(0.35))) ok = false; }
        if (ok) {
          busy.add(h); busy.add(a); cnt++;
          G.games.push({ id: gid++, day: d, h, a, played: false });
          for (const t of m) { prevPlayed[t] = lastPlayed[t]; lastPlayed[t] = d; remaining[t]--; }
        } else left.push(m);
      }
      pool = left;
      if (d > 400) break;
    }
    G.lastRegDay = Math.max(...G.games.map(g => g.day));
    G.deadlineDay = daysBetween(G.start, G.season + '-02-05');
    G.asb = [asbStart, asbEnd];
    rebuildMap();
  }
  function daysBetween(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000); }

  // ---------- standings ----------
  function standings() {
    if (stCache && stCache.ver === stVer && stCache.g === G) return stCache.rec;
    const rec = G.teams.map((t, i) => ({ tid: i, w: 0, l: 0, hw: 0, hl: 0, aw: 0, al: 0, cw: 0, cl: 0, dw: 0, dl: 0, pf: 0, pa: 0, streak: 0, l10: [] }));
    for (const g of G.games) {
      if (!g.played || g.po) continue;
      const hw = g.hs > g.as, H = rec[g.h], A = rec[g.a];
      H.pf += g.hs; H.pa += g.as; A.pf += g.as; A.pa += g.hs;
      const sameConf = G.teams[g.h].conf === G.teams[g.a].conf, sameDiv = G.teams[g.h].div === G.teams[g.a].div;
      const upd = (R, win, home) => {
        if (win) { R.w++; home ? R.hw++ : R.aw++; if (sameConf) R.cw++; if (sameDiv) R.dw++; R.streak = R.streak > 0 ? R.streak + 1 : 1; }
        else { R.l++; home ? R.hl++ : R.al++; if (sameConf) R.cl++; if (sameDiv) R.dl++; R.streak = R.streak < 0 ? R.streak - 1 : -1; }
        R.l10.push(win ? 1 : 0); if (R.l10.length > 10) R.l10.shift();
      };
      upd(H, hw, true); upd(A, !hw, false);
    }
    rec.forEach(r => { r.pct = r.w + r.l ? r.w / (r.w + r.l) : 0; r.diff = r.w + r.l ? (r.pf - r.pa) / (r.w + r.l) : 0; });
    stCache = { ver: stVer, g: G, rec };
    return rec;
  }
  function confRank(conf, st) {
    st = st || standings();
    return st.filter(r => G.teams[r.tid].conf === conf).sort((a, b) => b.pct - a.pct || b.w - a.w || b.cw - a.cw || b.diff - a.diff);
  }

  // ---------- simulation ----------
  function teamPlayersForGame(tid) { return roster(tid); }
  // ---------- rest, fatigue & chemistry ----------
  const FAT_DECAY = 7;
  function curFat(p, day) { return Math.max(0, (p.fat || 0) - Math.max(0, day - (p.fatDay ?? day)) * FAT_DECAY); }
  function restInfo(tid, g) {
    const t = team(tid), lg = t.lastG;
    if (!lg || lg.season !== G.season) return { days: 9, b2b: false, travel: false };
    const days = g.day - lg.day;
    return { days, b2b: days === 1, travel: days === 1 && lg.tid !== g.h, last: lg };
  }
  // team chemistry: morale of the rotation (-1..1)
  function chemistry(tid) {
    const r = roster(tid).filter(healthy).sort((a, b) => b.ovr - a.ovr).slice(0, 9);
    if (!r.length) return 0;
    const m = r.reduce((s, p) => s + (p.mood ?? 65), 0) / r.length;
    const req = r.filter(p => p.tradeReq).length;
    return U.clamp((m - 60) / 28 - req * 0.15, -1, 1);
  }
  function loadManage(tid, rest) {
    // AI teams sit tired veterans on the second night of a back-to-back
    const rot = team(tid).rotation; if (!rot || !rest.b2b || G.phase === 'playoffs') return [];
    const sat = [];
    for (const p of roster(tid).filter(healthy)) {
      if (!rot.minutes[p.id]) continue;
      const risk = (p.age >= 33 ? 0.3 : p.age >= 31 ? 0.12 : 0.02) + (p.fat >= 10 ? 0.1 : 0) + (p.ovr >= 85 ? 0.05 : 0);
      if (sat.length < 2 && U.chance(risk)) { sat.push(p); rot.minutes[p.id] = 0; rot.starters = rot.starters.filter(id => id !== p.id); }
    }
    return sat;
  }
  function makeSim(g, opts) {
    for (const tid of [g.h, g.a]) if (!isUser(tid) || team(tid).autoRot) team(tid).rotation = autoRotation(tid); else sanitizeRotation(tid);
    const rest = {}, sat = {};
    for (const tid of [g.h, g.a]) {
      rest[tid] = restInfo(tid, g);
      roster(tid).forEach(p => { p.fat = Math.round(curFat(p, g.day) * 10) / 10; p.fatDay = g.day; });
      if (!isUser(tid) || (team(tid).autoRot && G.settings.loadMgmt !== false)) sat[tid] = loadManage(tid, rest[tid]);
      // AI game plans adapt to the opponent
      if (!isUser(tid) && !G.settings.noAiTac) { const s = GameSim.suggestTactics(roster(tid), roster(tid === g.h ? g.a : g.h), team(tid).rotation); delete s.why; team(tid).tactics = s; }
    }
    if (G.settings.rest === false) { rest[g.h] = {}; rest[g.a] = {}; }
    g.rest = [rest[g.h].b2b ? 1 : 0, rest[g.a].b2b ? 1 : 0];
    return new GameSim(Object.assign({
      home: { team: team(g.h), players: teamPlayersForGame(g.h), rest: rest[g.h], chem: chemistry(g.h), sat: sat[g.h] },
      away: { team: team(g.a), players: teamPlayersForGame(g.a), rest: rest[g.a], chem: chemistry(g.a), sat: sat[g.a] },
      userSide: g.h === G.userTid ? 0 : g.a === G.userTid ? 1 : -1,
      playoffs: !!g.po,
    }, opts || {}));
  }
  function applyResult(g, res) {
    g.played = true; g.hs = res.hs; g.as = res.as; g.ot = res.ot; g.qs = res.q; bump();
    const sk = g.po ? 'p' + G.season : String(G.season);
    res.box.forEach((lines, side) => {
      const tid = side === 0 ? g.h : g.a;
      lines.forEach(l => {
        const p = P(l.pid); if (!p) return;
        const s = p.st[sk] = p.st[sk] || { g: 0, gs: 0, sec: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, orb: 0, drb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, pm: 0, tid };
        if (l.sec > 0) { s.g++; for (const k of GameSim.BOX_KEYS) s[k] += l[k]; s.gs += l.gs; }
        s.tid = tid;
      });
      const ts = (G.tstats[sk] = G.tstats[sk] || {}), T0 = ts[tid] = ts[tid] || { g: 0, pts: 0, opp: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, orb: 0, drb: 0, ast: 0, stl: 0, blk: 0, tov: 0, oreb: 0, ofga: 0, ofgm: 0, otpa: 0, otpm: 0, otov: 0 };
      T0.g++;
      lines.forEach(l => { for (const k of ['pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'ast', 'stl', 'blk', 'tov']) T0[k] += l[k]; });
      // carry fatigue: heavy minutes (and age) wear players down
      lines.forEach(l => {
        const p = P(l.pid); if (!p) return;
        const f0 = curFat(p, g.day), min = l.sec / 60;
        p.fat = Math.round(U.clamp(f0 + Math.max(0, min - 14) * 0.5 * (1 + Math.max(0, p.age - 30) * 0.06), 0, 30) * 10) / 10; p.fatDay = g.day;
      });
      team(tid).lastG = { day: g.day, season: G.season, tid: g.h };
      if (tid === G.userTid && res.tstats) g.ana = res.tstats.map(x => ({ fb: x.fb, fbPts: x.fbPts, paint: x.paint, tf: x.tovForced, tac: x.tac, legs: x.legs, chem: Math.round(x.chem * 100) / 100 }));
      res.box[1 - side].forEach(l => { T0.opp += l.pts; T0.ofga += l.fga; T0.ofgm += l.fgm; T0.otpa += l.tpa; T0.otpm += l.tpm; T0.otov += l.tov; T0.oreb += l.orb + l.drb; });
    });
    // compact box: keep all for user games, top line otherwise (full box kept while recent)
    g.box = res.box.map(lines => lines.filter(l => l.sec > 0).map(l => [l.pid, l.sec, l.pts, l.fgm, l.fga, l.tpm, l.tpa, l.ftm, l.fta, l.orb, l.drb, l.ast, l.stl, l.blk, l.tov, l.pf, l.pm, l.gs]));
    g.top = res.box.map(lines => { const b = lines.slice().sort((x, y) => y.pts - x.pts)[0]; return b ? [b.pid, b.pts, b.orb + b.drb, b.ast] : null; });
    // injuries
    for (const inj of res.injuries) {
      const p = P(inj.pid); if (!p) continue;
      p.inj = { type: inj.type, games: inj.games };
      if (p.tid === G.userTid || p.ovr >= 84) news(`${p.name} (${team(p.tid).abbr}) suffered a ${inj.type.toLowerCase()} — out ~${inj.games} game${inj.games > 1 ? 's' : ''}.`, p.tid === G.userTid ? 'bad' : 'info');
    }
    // injured players on both teams miss a game
    for (const tid of [g.h, g.a]) roster(tid).forEach(p => { if (p.inj && p.inj.games > 0 && !res.injuries.some(i => i.pid === p.id)) { p.inj.games--; if (p.inj.games <= 0) { if (p.tid === G.userTid) news(`${p.name} has returned from injury.`, 'good'); p.inj = null; } } });
    if (g.po) seriesResult(g);
    if (g.h === G.userTid || g.a === G.userTid) {
      const us = g.h === G.userTid, w = us ? g.hs > g.as : g.as > g.hs;
      const opp = team(us ? g.a : g.h);
      news(`${w ? 'W' : 'L'} ${us ? g.hs : g.as}-${us ? g.as : g.hs} ${us ? 'vs' : '@'} ${opp.full}${g.ot ? ' (' + (g.ot > 1 ? g.ot : '') + 'OT)' : ''}`, w ? 'good' : 'bad');
    }
  }
  function trimBoxes() {
    for (const g of G.games) if (g.played && g.box && g.day < G.day - 14 && g.h !== G.userTid && g.a !== G.userTid && !g.po) g.box = null;
  }
  function gamesOn(day) { return G.byDay[day] || []; }
  function userGameOn(day) { return gamesOn(day).find(g => g.h === G.userTid || g.a === G.userTid); }

  // Simulate the current day. skipUser: leave the user's game unplayed (to be played live)
  function simDay(skipUser) {
    if (G.phase !== 'regular' && G.phase !== 'playoffs') return false;
    for (const g of gamesOn(G.day)) {
      if (g.played) continue;
      if (skipUser && (g.h === G.userTid || g.a === G.userTid)) continue;
      const sim = makeSim(g);
      applyResult(g, sim.runToEnd());
    }
    if (gamesOn(G.day).some(g => !g.played)) return false; // user game pending
    endDay();
    return true;
  }
  function endDay() {
    // weekly scouting points
    if (G.phase === 'regular' && G.day % 7 === 6) G.scoutPts += [1, 1, 2, 3][G.scoutLevel] || 2;
    // trades, morale, development, events
    if (typeof T !== 'undefined') T.daily();
    if (typeof X !== 'undefined') X.daily();
    G.day++;
    if (G.phase === 'regular' && G.day > G.lastRegDay) { startPlayoffs(); }
    else if (G.phase === 'playoffs') playoffDay();
    if (G.day % 5 === 0) trimBoxes();
  }

  // ---------- trade logic ----------
  const SAL_TABLE = [[55, 1.2], [60, 1.3], [65, 2.6], [70, 6.5], [75, 14], [80, 25], [85, 37], [90, 48], [95, 56], [99, 60]];
  function interp(tab, x) { if (x <= tab[0][0]) return tab[0][1]; for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) { const [x0, y0] = tab[i - 1], [x1, y1] = tab[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return tab[tab.length - 1][1]; }
  function marketSalary(p) {
    const eff = p.ovr + (p.age <= 24 ? (p.pot - p.ovr) * 0.25 : 0);
    let s = interp(SAL_TABLE, eff) * 1e6;
    if (p.age >= 31) s *= Math.max(0.45, 1 - (p.age - 30) * 0.08);
    return Math.max(MIN_SAL, Math.round(s / 10000) * 10000);
  }
  const playerValue = (p, tid) => T.playerValue(p, tid);
  const pickValue = (pk, tid) => T.pickValue(pk, tid);
  function teamOvr(tid) {
    const r = roster(tid).filter(healthy).sort((a, b) => b.ovr - a.ovr).slice(0, 10);
    const w = [0.18, 0.16, 0.14, 0.12, 0.1, 0.08, 0.07, 0.06, 0.05, 0.04];
    let s = 0, ws = 0; r.forEach((p, i) => { s += p.ovr * w[i]; ws += w[i]; });
    return ws ? Math.round(s / ws * 10) / 10 : 0;
  }
  function tradeAllowed() {
    if (G.phase === 'regular') return G.day <= G.deadlineDay;
    return G.phase !== 'playoffs';
  }
  const evaluateTrade = (...a) => T.evaluate(...a);
  const executeTrade = (...a) => T.execute(...a);
  function inbox(type, title, body, data) {
    G.inbox = G.inbox || [];
    G.inbox.unshift(Object.assign({ id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), day: G.day, date: G.phase === 'regular' || G.phase === 'playoffs' ? dateOf(G.day) : null, season: G.season, type, title, body, read: false }, data || {}));
    if (G.inbox.length > 150) G.inbox.length = 150;
  }

  // ---------- picks ----------
  function genPicks(season) { G.teams.forEach((t, i) => { for (const r of [1, 2]) G.picks.push({ id: season + '-' + r + '-' + i, season, round: r, orig: i, owner: i }); }); }
  function pickLabel(pk) { return `${pk.season} ${pk.round === 1 ? '1st' : '2nd'}${pk.orig !== pk.owner ? ' (' + team(pk.orig).abbr + ')' : ''}`; }
  const teamPicks = tid => G.picks.filter(pk => pk.owner === tid && !pk.used).sort((x, y) => x.season - y.season || x.round - y.round);

  // ---------- draft class & scouting ----------
  const FIRST = ['Jalen', 'Marcus', 'Tyrese', 'Darius', 'Cam', 'Jayden', 'Kobe', 'Malik', 'Isaiah', 'Elijah', 'Jamal', 'Trey', 'Devin', 'Caleb', 'Zion', 'Amari', 'Jaylen', 'Keegan', 'Bryce', 'Dylan', 'Mason', 'Ethan', 'Luka', 'Nikola', 'Aleksej', 'Mamadou', 'Ousmane', 'Tidjane', 'Théo', 'Bilal', 'Kel\'el', 'Dashawn', 'Terrence', 'Andre', 'Xavier', 'Micah', 'Noah', 'Owen', 'Brandon', 'Chris', 'Reed', 'Tyler', 'Jordan', 'Kasparas', 'Matas', 'Yanic', 'Rayan', 'Ibou', 'Jahmai', 'Cooper', 'Ace', 'Boogie', 'Tre', 'Javon', 'Omari', 'Khalil', 'Desmond', 'Quentin', 'Rodney', 'Silas', 'Hugo', 'Mateo', 'Joan', 'Nolan', 'Cayden', 'Kiyan', 'Hudson', 'Nate', 'Paul', 'Grant'];
  const LAST = ['Williams', 'Johnson', 'Brown', 'Jackson', 'Harris', 'Robinson', 'Walker', 'Edwards', 'Mitchell', 'Carter', 'Bryant', 'Thompson', 'Coleman', 'Hayes', 'Sanders', 'Fletcher', 'Okafor', 'Diallo', 'Traoré', 'Ndiaye', 'Kovač', 'Petrović', 'Jovanović', 'Bianchi', 'Moreau', 'Dupont', 'Okonkwo', 'Adeyemi', 'Mensah', 'Sutton', 'Pierce', 'Gaines', 'Holloway', 'Banks', 'Whitfield', 'Grayson', 'Rowe', 'McCall', 'Strickland', 'Vaughn', 'Ellison', 'Lowry', 'Booker', 'Duncan', 'Rivers', 'Morrow', 'Kessler', 'Lindqvist', 'Tanaka', 'Haddad', 'Sarr', 'Bamba', 'Fofana', 'Reyes', 'Castillo', 'Ortega', 'Garrison', 'Shepherd', 'Dawkins', 'Prince', 'Lyles', 'Freeman', 'Knight', 'Hart', 'Bell', 'Webb', 'Monroe', 'Bridges', 'Fox', 'Wade'];
  const SCHOOLS = ['Duke', 'Kentucky', 'Kansas', 'North Carolina', 'UCLA', 'Arizona', 'Gonzaga', 'Houston', 'Baylor', 'Michigan', 'UConn', 'Auburn', 'Alabama', 'Tennessee', 'Texas', 'Arkansas', 'Villanova', 'Indiana', 'Purdue', 'Iowa State', 'St. John\'s', 'Florida', 'USC', 'Oregon', 'Louisville', 'Real Madrid (ESP)', 'Partizan (SRB)', 'ASVEL (FRA)', 'Mega Superbet (SRB)', 'NBL Next Stars (AUS)', 'G League Ignite', 'Overtime Elite', 'Žalgiris (LTU)', 'Ratiopharm Ulm (GER)', 'Barcelona (ESP)', 'Paris Basketball (FRA)'];
  function makeAttrs(pos, ovr, hgt) {
    const big = (hgt - 78) / 6;
    const r = (m, s = 7) => U.clamp(Math.round(m + U.gauss(0, s)), 25, 95);
    const b = ovr - 50;
    return {
      ins: r(55 + b * 0.6 + big * 6), mid: r(52 + b * 0.5), tp: r(50 + b * 0.5 - big * 8, 10), ft: r(68 - big * 6, 9),
      pas: r(50 + b * 0.5 - big * 8), hnd: r(54 + b * 0.5 - big * 10), orb: r(45 + big * 12), drb: r(50 + big * 12),
      stl: r(55 + b * 0.3), blk: r(42 + big * 14), pd: r(54 + b * 0.4 - big * 4), id: r(50 + b * 0.4 + big * 9),
      ath: r(72 + b * 0.3, 9), iq: r(48 + b * 0.5), sta: r(76, 8),
    };
  }
  function genProspect(season, i, forFA) {
    const pos = U.pick(['PG', 'SG', 'SF', 'PF', 'C', 'SG', 'SF', 'PF']);
    const hgt = { PG: 75, SG: 77, SF: 79, PF: 81, C: 83 }[pos] + U.ri(-2, 2);
    const age = U.wpick([19, 19, 20, 20, 21, 22, 23], () => 1);
    // talent distribution: a few elite prospects
    const tier = i < 3 ? 2 : i < 12 ? 1 : 0;
    const pot = U.clamp(Math.round(tier === 2 ? U.r(80, 92) : tier === 1 ? U.r(70, 84) : U.r(52, 76)), 45, 95);
    let ovr = U.clamp(Math.round(pot - U.r(10, 26) + (age - 19) * 2.2), 44, 74);
    if (ovr > pot) ovr = pot;
    const id = G.nextPid++;
    const usg = U.clamp(15 + (ovr - 55) * 0.4 + U.gauss(0, 2), 10, 28);
    const p = {
      id, espn: 0, name: U.pick(FIRST) + ' ' + U.pick(LAST), pos, age, hgt, wgt: Math.round(180 + (hgt - 72) * 6.5 + U.r(-10, 15)), jersey: '', exp: 0,
      college: U.pick(SCHOOLS), ovr, pot, a: makeAttrs(pos, ovr, hgt), usg: Math.round(usg * 10) / 10,
      t3: U.clamp(0.42 - (hgt - 77) * 0.06 + U.r(-0.1, 0.1), 0.02, 0.6), ftr: U.r(0.15, 0.4), sal: 0, yrs: 0, inj: null, real: null, st: {}, mood: 65, tradedDay: -99, signedDay: -99,
      tid: forFA ? -1 : -2, draftYear: season,
    };
    p.first = p.name.split(' ')[0]; p.last = p.name.split(' ').slice(1).join(' ');
    // scouting info: public (media) estimate and user's estimate
    const err = 7;
    p.sc = { err: 7, perr: 9, eo: Math.round(ovr + U.gauss(0, 4)), ep: Math.round(pot + U.gauss(0, 6)), mo: 0, mp: 0, times: 0 };
    p.sc.mo = Math.round(ovr + U.gauss(0, err)); p.sc.mp = Math.round(pot + U.gauss(0, err + 2));
    p.sc.uo = Math.round(ovr + U.gauss(0, p.sc.err)); p.sc.up = Math.round(pot + U.gauss(0, p.sc.perr));
    if (typeof X !== 'undefined') X.enrichProspect(p);
    return p;
  }
  function genDraftClass(season) {
    const cls = [];
    for (let i = 0; i < 72; i++) { const p = genProspect(season, i); G.players.push(p); cls.push(p.id); }
    return cls;
  }
  const prospects = () => G.players.filter(p => p.tid === -2);
  function scout(pid) {
    const p = P(pid); if (!p || p.tid !== -2) return 'Not a prospect';
    if (G.scoutPts < 1) return 'No scouting points left — they refill weekly.';
    G.scoutPts--;
    p.sc.times++;
    p.sc.err = Math.max(1, p.sc.err * 0.55); p.sc.perr = Math.max(1.5, p.sc.perr * 0.6);
    p.sc.uo = Math.round(p.ovr + U.gauss(0, p.sc.err)); p.sc.up = Math.round(p.pot + U.gauss(0, p.sc.perr));
    return null;
  }

  // ---------- playoffs ----------
  function startPlayoffs() {
    G.phase = 'playoffs';
    const st = standings();
    G.po = { round: 0, series: [], seeds: {}, playin: [] };
    for (const conf of ['East', 'West']) {
      const r = confRank(conf, st).map(x => x.tid);
      G.po.seeds[conf] = r;
      // play-in: 7v8 (winner = 7 seed), 9v10, loser(7v8) v winner(9v10) => 8 seed
      G.po.playin.push({ conf, stage: 'A', h: r[6], a: r[7] }, { conf, stage: 'B', h: r[8], a: r[9] });
    }
    G.poDay = G.day + 2;
    news(`The regular season is over! Play-in tournament begins ${U.fmtDate(dateOf(G.poDay))}.`, 'big');
    awardsRegular(st);
    if (typeof X !== 'undefined') X.combine();
    G.day = G.poDay;
    schedulePlayinGames();
  }
  function schedulePlayinGames() {
    let gid = Math.max(...G.games.map(g => g.id)) + 1;
    for (const pi of G.po.playin) if (!pi.gid && pi.h != null && pi.a != null) {
      const g = { id: gid++, day: G.day, h: pi.h, a: pi.a, played: false, po: { playin: pi.stage, conf: pi.conf } };
      pi.gid = g.id; G.games.push(g);
    }
    rebuildMap();
  }
  function seriesResult(g) {
    if (g.po.playin) {
      const pi = G.po.playin.find(x => x.gid === g.id);
      pi.w = g.hs > g.as ? g.h : g.a; pi.l = pi.w === g.h ? g.a : g.h;
      return;
    }
    const s = G.po.series.find(x => x.id === g.po.sid);
    if (g.hs > g.as ? g.h === s.hi : g.a === s.hi) s.wh++; else s.wl++;
    if (s.wh === 4 || s.wl === 4) {
      s.winner = s.wh === 4 ? s.hi : s.lo;
      news(`${team(s.winner).full} win the series ${Math.max(s.wh, s.wl)}-${Math.min(s.wh, s.wl)} over ${team(s.winner === s.hi ? s.lo : s.hi).full}.`, s.winner === G.userTid ? 'good' : s.hi === G.userTid || s.lo === G.userTid ? 'bad' : 'big');
    }
  }
  function playoffDay() {
    // called after each playoff day ends; schedule next games
    const po = G.po;
    if (po.round === 0) {
      for (const conf of ['East', 'West']) {
        const A = po.playin.find(x => x.conf === conf && x.stage === 'A'), B = po.playin.find(x => x.conf === conf && x.stage === 'B');
        let C = po.playin.find(x => x.conf === conf && x.stage === 'C');
        if (A.w != null && B.w != null && !C) { C = { conf, stage: 'C', h: A.l, a: B.w }; po.playin.push(C); }
      }
      if (po.playin.filter(x => x.stage === 'C').length === 2 && po.playin.every(x => x.w != null)) {
        for (const conf of ['East', 'West']) {
          const r = po.seeds[conf];
          const s7 = po.playin.find(x => x.conf === conf && x.stage === 'A').w, s8 = po.playin.find(x => x.conf === conf && x.stage === 'C').w;
          const seeds = [r[0], r[1], r[2], r[3], r[4], r[5], s7, s8];
          po.finalSeeds = po.finalSeeds || {}; po.finalSeeds[conf] = seeds;
          [[0, 7], [3, 4], [2, 5], [1, 6]].forEach(([x, y], k) => po.series.push({ id: conf + '1-' + k, round: 1, conf, slot: k, hi: seeds[x], lo: seeds[y], hs: x + 1, ls: y + 1, wh: 0, wl: 0 }));
        }
        po.round = 1;
        news('The playoffs begin! First-round matchups are set.', 'big');
      } else { schedulePlayinGames(); return; }
    }
    // advance rounds
    const cur = po.series.filter(s => s.round === po.round);
    if (cur.every(s => s.winner != null)) {
      if (po.round === 4) { finishPlayoffs(cur[0]); return; }
      po.round++;
      const prev = cur;
      if (po.round <= 3) {
        for (const conf of ['East', 'West']) {
          const pc = prev.filter(s => s.conf === conf).sort((a, b) => a.slot - b.slot);
          for (let k = 0; k < pc.length; k += 2) {
            const w1 = pc[k].winner, w2 = pc[k + 1].winner;
            const s1 = w1 === pc[k].hi ? pc[k].hs : pc[k].ls, s2 = w2 === pc[k + 1].hi ? pc[k + 1].hs : pc[k + 1].ls;
            const hiFirst = s1 < s2 || (s1 === s2 && standings()[w1].pct >= standings()[w2].pct);
            po.series.push({ id: conf + po.round + '-' + (k / 2), round: po.round, conf, slot: k / 2, hi: hiFirst ? w1 : w2, lo: hiFirst ? w2 : w1, hs: Math.min(s1, s2), ls: Math.max(s1, s2), wh: 0, wl: 0 });
          }
        }
      } else {
        const e = prev.find(s => s.conf === 'East').winner, w = prev.find(s => s.conf === 'West').winner;
        const st = standings();
        const hi = st[e].pct >= st[w].pct ? e : w;
        po.series.push({ id: 'F', round: 4, conf: 'Finals', slot: 0, hi, lo: hi === e ? w : e, wh: 0, wl: 0 });
        news(`NBA Finals: ${team(e).full} vs ${team(w).full}!`, 'big');
      }
    }
    // schedule next game of each active series
    let gid = Math.max(...G.games.map(g => g.id)) + 1;
    for (const s of po.series.filter(s => s.round === po.round && s.winner == null)) {
      const n = s.wh + s.wl; // 2-2-1-1-1
      const hiHome = [0, 1, 4, 6].includes(n);
      G.games.push({ id: gid++, day: G.day, h: hiHome ? s.hi : s.lo, a: hiHome ? s.lo : s.hi, played: false, po: { sid: s.id, round: s.round, game: n + 1 } });
    }
    rebuildMap();
  }
  function finishPlayoffs(fin) {
    const champ = fin.winner;
    G.phase = 'draft';
    const st = standings();
    const h = G.history.find(x => x.season === G.season) || { season: G.season };
    h.champ = champ; h.runnerUp = fin.winner === fin.hi ? fin.lo : fin.hi; h.finals = `${Math.max(fin.wh, fin.wl)}-${Math.min(fin.wh, fin.wl)}`;
    h.userRec = `${st[G.userTid].w}-${st[G.userTid].l}`;
    if (!G.history.includes(h)) G.history.push(h);
    news(`🏆 The ${team(champ).full} are NBA champions!`, champ === G.userTid ? 'good' : 'big');
    roster(champ).forEach(p => { p.aw = p.aw || []; p.aw.push({ s: G.season, t: 'NBA Champion' }); });
    X.seasonReview();
    startOffseason();
  }
  function awardsRegular(st) {
    const sk = String(G.season);
    const score = p => { const s = p.st[sk]; if (!s || s.g < 50) return -1; const g = s.g; return (s.pts + 1.2 * (s.orb + s.drb) + 1.5 * s.ast + 2 * (s.stl + s.blk) - s.tov - (s.fga - s.fgm) * 0.4) / g + st[p.tid].pct * 12; };
    const pool = G.players.filter(p => p.tid >= 0);
    const mvp = pool.slice().sort((a, b) => score(b) - score(a))[0];
    const roy = pool.filter(p => p.exp === 0).sort((a, b) => score(b) - score(a))[0];
    const dscore = p => { const s = p.st[sk]; if (!s || s.g < 50) return -1; return (s.stl * 1.4 + s.blk * 1.4 + s.drb * 0.3) / s.g + (p.a.pd + p.a.id) / 40 + st[p.tid].pct * 3; };
    const dpoy = pool.slice().sort((a, b) => dscore(b) - dscore(a))[0];
    let h = G.history.find(x => x.season === G.season);
    if (!h) { h = { season: G.season }; G.history.push(h); }
    Object.assign(h, { mvp: mvp && mvp.id, roy: roy && roy.id, dpoy: dpoy && dpoy.id });
    if (mvp) news(`${mvp.name} (${team(mvp.tid).abbr}) is named MVP.`, 'big');
    if (dpoy) news(`${dpoy.name} (${team(dpoy.tid).abbr}) wins Defensive Player of the Year.`, 'big');
    if (roy) news(`${roy.name} (${team(roy.tid).abbr}) wins Rookie of the Year.`, 'big');
    X.awards(h, st);
  }

  // ---------- offseason ----------
  function startOffseason() {
    // progression & aging
    const changes = [];
    for (const p of G.players) {
      if (p.tid < -1 || p.retired) continue;
      const old = p.ovr;
      progressPlayer(p);
      if (p.tid === G.userTid && p.ovr !== old) changes.push(`${p.name} ${old}→${p.ovr}`);
    }
    if (changes.length) news('Player development: ' + changes.join(', '), 'info');
    // retirements
    for (const p of G.players) {
      if (p.tid < -1 || p.retired) continue;
      if ((p.age >= 36 && U.chance(0.35 + (p.age - 36) * 0.15)) || (p.age >= 33 && p.ovr < 68 && U.chance(0.5)) || (p.age >= 39)) {
        p.retired = true; p.prevTid = p.tid; p.tid = -3;
        if (p.ovr >= 78) news(`${p.name} has announced his retirement.`, 'big');
      }
    }
    // draft lottery & order
    const st = standings();
    const playoffTeams = new Set(G.po.series.filter(s => s.round === 1).flatMap(s => [s.hi, s.lo]));
    const lottery = st.filter(r => !playoffTeams.has(r.tid)).sort((a, b) => a.pct - b.pct || U.r(-1, 1)).map(r => r.tid);
    const odds = [140, 140, 140, 125, 105, 90, 75, 60, 45, 30, 20, 15, 10, 5];
    const top4 = [];
    while (top4.length < 4) { const t = U.wpick(lottery.filter(x => !top4.includes(x)), x => odds[lottery.indexOf(x)]); top4.push(t); }
    const lotOrder = top4.concat(lottery.filter(x => !top4.includes(x)));
    const po = G.po.series;
    const roundOut = tid => { let r = 0; po.forEach(s => { if ((s.hi === tid || s.lo === tid)) r = Math.max(r, s.round + (s.winner === tid ? 1 : 0)); }); return r; };
    const rest = st.filter(r => playoffTeams.has(r.tid)).sort((a, b) => roundOut(a.tid) - roundOut(b.tid) || a.pct - b.pct).map(r => r.tid);
    const order = lotOrder.concat(rest);
    G.draft = { order: [], idx: 0, lottery: lotOrder.slice(0, 14) };
    for (const round of [1, 2]) order.forEach((tid, i) => {
      const pk = G.picks.find(x => x.season === G.season && x.round === round && x.orig === tid);
      G.draft.order.push({ pick: (round - 1) * 30 + i + 1, round, orig: tid, owner: pk ? pk.owner : tid, pid: null });
    });
    const up = G.draft.order.find(o => o.orig === G.userTid && o.round === 1);
    news(`Draft lottery: ${team(lotOrder[0]).full} win the #1 pick!${up && up.pick <= 14 ? ` Your pick: #${up.pick}.` : ''}`, 'big');
    G.scoutPts += 10;
  }
  // keep league talent level steady across decades: the top 390 players' mean and the 90+ club stay near day one
  function talentSnapshot() {
    const act = G.players.filter(p => p.tid >= 0).sort((a, b) => b.ovr - a.ovr).slice(0, 390);
    return { mean: act.reduce((s, p) => s + p.ovr, 0) / (act.length || 1), n90: act.filter(p => p.ovr >= 90).length, n80: act.filter(p => p.ovr >= 80).length };
  }
  function shiftPlayer(p, d) { p.ovr = U.clamp(p.ovr + d, 40, 99); p.pot = Math.max(p.ovr, U.clamp(p.pot + d, 40, 99)); for (const k in p.a) if (k !== 'sta') p.a[k] = U.clamp(p.a[k] + d, 25, 99); }
  function stabilizeTalent() {
    const base = G.talentBase; if (!base) return;
    const act = G.players.filter(p => p.tid >= -1 && !p.retired);
    // trim an over-crowded 90+ club (oldest first)
    const elite = act.filter(p => p.ovr >= 90).sort((a, b) => b.age - a.age || a.ovr - b.ovr);
    let extra = elite.length - (base.n90 + 2);
    for (const p of elite) { if (extra <= 0) break; shiftPlayer(p, -U.ri(1, 2)); if (p.ovr < 90) extra--; }
    // lift (or lower) the middle class so the league average doesn't drift
    const cur = talentSnapshot();
    const d = U.clamp(Math.round((base.mean - cur.mean) * 0.8), -2, 3);
    if (d) act.forEach(p => { const w = p.ovr < 72 ? 1 : p.ovr < 80 ? 0.5 : 0; if (U.chance(w)) shiftPlayer(p, d); });
  }
  function progressPlayer(p) {
    p.age++;
    let d;
    if (p.age <= 21) d = U.gauss(3, 3); else if (p.age <= 24) d = U.gauss(1.6, 2.5); else if (p.age <= 27) d = U.gauss(0.2, 2);
    else if (p.age <= 30) d = U.gauss(-0.5, 2); else if (p.age <= 33) d = U.gauss(-2.2, 2); else d = U.gauss(-4, 2.5);
    if (p.age <= 25 && p.ovr + d > p.pot) d = Math.max(0, p.pot - p.ovr) + U.gauss(0, 1);
    if (d > 0) d *= p.ovr >= 90 ? 0.35 : p.ovr >= 85 ? 0.6 : 1; // the last few points are the hardest
    d = Math.round(d);
    const nv = U.clamp(p.ovr + d, 40, 99);
    const delta = nv - p.ovr;
    p.ovr = nv;
    const fw = (typeof X !== 'undefined') ? X.focusWeights(p.focus) : {};
    for (const k in p.a) { if (k === 'ath' && p.age > 28) p.a[k] = U.clamp(p.a[k] - U.ri(1, 4), 25, 99); else p.a[k] = U.clamp(p.a[k] + Math.round(delta * U.r(0.4, 1.3) * (delta > 0 ? (fw[k] || 1) : 1 / (fw[k] || 1))), 25, 99); }
    if (p.focus && p.focus !== 'balanced' && delta >= 0 && fw) for (const k in fw) if (fw[k] > 1 && U.chance(0.6)) p.a[k] = U.clamp(p.a[k] + 1, 25, 99);
    p.hist = p.hist || []; p.hist.push({ s: G.season, ovr: nv, pot: 0, age: p.age });
    if (p.age <= 24) p.pot = U.clamp(Math.round(p.pot + U.gauss(0, 2.5)), p.ovr, 99); else p.pot = Math.max(p.ovr, Math.min(p.pot, p.ovr + Math.max(0, 27 - p.age) * 2));
    p.hist[p.hist.length - 1].pot = p.pot;
    if (p.inj) p.inj = null;
    p.usg = U.clamp(p.usg + delta * 0.35, 9, 38);
  }
  const ROOKIE_SCALE = [13.8, 12.3, 11.1, 10, 9.1, 8.3, 7.5, 6.9, 6.3, 5.9, 5.6, 5.3, 5, 4.8, 4.5, 4.3, 4.1, 3.9, 3.7, 3.5, 3.4, 3.2, 3.1, 3, 2.9, 2.8, 2.8, 2.7, 2.6, 2.6];
  function draftPlayer(pid) {
    const slot = G.draft.order[G.draft.idx];
    const p = P(pid);
    p.tid = slot.owner; p.exp = 0;
    p.sal = slot.round === 1 ? Math.round(ROOKIE_SCALE[slot.pick - 1] * 1e6) : MIN_SAL;
    p.yrs = slot.round === 1 ? 5 : 3; // incl. the season about to roll over
    p.draft = { year: G.season, pick: slot.pick, round: slot.round, tid: slot.owner };
    p.signedDay = -99; p.mood = 70;
    p.jersey = String(U.ri(0, 99));
    slot.pid = pid;
    const pk = G.picks.find(x => x.season === G.season && x.round === slot.round && x.orig === slot.orig); if (pk) pk.used = true;
    G.draft.idx++;
    if (slot.round === 1 && slot.pick <= 5 || slot.owner === G.userTid) news(`Pick #${slot.pick}: ${team(slot.owner).full} select ${p.name} (${p.pos}, ${p.college}).`, slot.owner === G.userTid ? 'good' : 'info');
  }
  function aiDraftPick() {
    const slot = G.draft.order[G.draft.idx];
    const pool = prospects();
    if (slot.owner === G.userTid && G.board && G.board.length) {
      const id = G.board.find(id => P(id) && P(id).tid === -2);
      if (id) { draftPlayer(id); return slot; }
    }
    const mine = slot.owner === G.userTid;
    const need = {}; roster(slot.owner).forEach(p => need[p.pos] = (need[p.pos] || 0) + (p.ovr >= 75 ? 1.5 : 1));
    const best = pool.map(p => ({ p, v: (mine ? p.sc.up * 0.65 + p.sc.uo * 0.35 : p.sc.mp * 0.65 + p.sc.mo * 0.35 + U.gauss(0, 2.5)) - (mine ? 0 : Math.max(0, (need[p.pos] || 0) - 2) * 0.8) })).sort((a, b) => b.v - a.v)[0];
    if (best) draftPlayer(best.p.id);
    else G.draft.idx++;
    return slot;
  }
  function draftDone() { return !G.draft || G.draft.idx >= G.draft.order.length; }
  function finishDraft() {
    // undrafted prospects become free agents
    prospects().forEach(p => { p.tid = -1; p.sal = MIN_SAL; p.yrs = 1; });
    G.phase = 'resign';
    // expiring contracts
    G.expiring = G.players.filter(p => p.tid >= 0 && p.yrs <= 1 && !(p.draft && p.draft.year === G.season)).map(p => p.id);
    G.players.filter(p => G.expiring.includes(p.id)).forEach(p => { p.ask = askFor(p); });
    news(`The draft is complete. ${G.expiring.filter(id => P(id).tid === G.userTid).length} of your players have expiring contracts — decide who to re-sign.`, 'big');
  }
  function prefYears(p) { return p.age < 26 ? 4 : p.age < 29 ? 3 : p.age < 32 ? 2 : 1; }
  function askFor(p) { return { sal: Math.round(marketSalary(p) * U.r(0.95, 1.12) / 10000) * 10000, yrs: prefYears(p) }; }
  // mood multiplier on what a player wants from his current team (re-sign / extension)
  function moodMult(p) { const m = p.mood ?? 65; return m >= 80 ? 0.92 : m >= 60 ? 1 : m >= 40 ? 1.1 : m >= 25 ? 1.25 : 99; }
  function offerAccepted(p, sal, yrs, own) {
    const ask = p.ask || askFor(p);
    const mult = (1 + Math.abs(yrs - ask.yrs) * 0.05) * (own ? moodMult(p) : 1);
    return sal >= ask.sal * mult;
  }
  function resign(pid, sal, yrs) {
    const p = P(pid);
    if (!offerAccepted(p, sal, yrs, p.tid === G.userTid)) return false;
    p.sal = sal; p.yrs = yrs + 1; // +1: decremented at new season rollover
    p.resigned = true; p.signedDay = G.day; p.offSigned = true; p.mood = Math.max(p.mood ?? 65, 65);
    G.expiring = G.expiring.filter(id => id !== pid);
    news(`${p.name} re-signs with the ${team(p.tid).full}: ${yrs} yr / ${U.money(sal)} per year.`, p.tid === G.userTid ? 'good' : 'info');
    return true;
  }
  function startFreeAgency() {
    // AI teams re-sign their own expiring players they value
    for (const id of G.expiring.slice()) {
      const p = P(id);
      if (p.tid === G.userTid) continue;
      if (p.ovr >= 72 && U.chance(0.7) && payroll(p.tid) + p.ask.sal < APRON) resign(id, p.ask.sal, p.ask.yrs);
    }
    for (const id of G.expiring) { const p = P(id); p.prevTid = p.tid; p.tid = -1; p.ask = askFor(p); }
    G.expiring = [];
    G.players.filter(p => p.tid === -1).forEach(p => { if (!p.ask) p.ask = askFor(p); });
    G.phase = 'fa';
    G.faDay = 0;
    news('Free agency is open!', 'big');
    T.offseasonActivity(12);
  }
  const freeAgents = () => G.players.filter(p => p.tid === -1 && !p.retired);
  function canSign(tid, sal) {
    if (roster(tid).length >= ROSTER_MAX) return 'Roster is full (max ' + ROSTER_MAX + ').';
    if (sal > MIN_SAL * 1.8 && payroll(tid) + sal > CAP) return `Not enough cap space (payroll ${U.money(payroll(tid))}, cap ${U.money(CAP)}). Only minimum deals allowed.`;
    return null;
  }
  function signFA(tid, pid, sal, yrs) {
    const p = P(pid);
    const why = canSign(tid, sal); if (why) return why;
    if (tid === G.userTid && !offerAccepted(p, sal, yrs)) return `${p.name} rejects the offer. He's asking ~${U.money(p.ask.sal)} for ${p.ask.yrs} yr.`;
    p.tid = tid; p.sal = sal; p.yrs = G.phase === 'fa' ? yrs + 1 : yrs; p.signedDay = G.day; p.offSigned = G.phase !== 'regular'; p.mood = 68; p.tradeReq = false; p.block = false;
    if (!team(tid).autoRot) sanitizeRotation(tid);
    news(`${team(tid).full} sign ${p.name} (${p.ovr} OVR): ${yrs} yr / ${U.money(sal)}.`, tid === G.userTid ? 'good' : 'info');
    return null;
  }
  function aiFreeAgency(rounds) {
    for (let r = 0; r < rounds; r++) {
      const fas = freeAgents().sort((a, b) => b.ovr - a.ovr);
      for (const tid of U.shuffle(G.teams.map((t, i) => i).filter(i => i !== G.userTid))) {
        const n = roster(tid).length;
        if (n >= 15) continue;
        const space = CAP - payroll(tid);
        const p = fas.find(x => x.tid === -1 && (x.ask.sal <= space || x.ask.sal <= MIN_SAL * 1.5 || (n < 13 && x.ovr < 70)));
        if (!p) continue;
        const sal = p.ask.sal <= space ? p.ask.sal : MIN_SAL;
        signFA(tid, p.id, sal, p.ask.yrs);
      }
    }
  }
  function autoFill(tid) {
    const signed = [];
    while (roster(tid).length < 13) {
      const p = freeAgents().sort((a, b) => b.ovr - a.ovr)[0];
      if (!p) break;
      p.ask = { sal: MIN_SAL, yrs: 1 };
      if (signFA(tid, p.id, MIN_SAL, 1)) break;
      signed.push(p.name);
    }
    return signed;
  }
  function startNewSeason() {
    aiFreeAgency(6);
    // AI teams trim rosters to 15
    G.teams.forEach((t, tid) => {
      if (tid === G.userTid) return;
      const r = roster(tid).sort((a, b) => playerValue(a) - playerValue(b));
      while (r.length > 15) { const p = r.shift(); p.tid = -1; }
    });
    stabilizeTalent();
    G.season++;
    G.start = (G.season - 1) + '-10-20';
    G.day = 0; G.phase = 'regular';
    G.players.forEach(p => { if (p.tid >= 0) { p.yrs = Math.max(1, p.yrs - 1); p.exp = (p.exp || 0) + (p.st[String(G.season - 1)] ? 1 : 0); p.resigned = false; if (p.nextSal) { p.sal = p.nextSal; delete p.nextSal; } } p.signedDay = p.offSigned ? 26 : -99; p.offSigned = false; p.tradedDay = -99; });
    G.offers = []; G.board = [];
    // reset remaining FA contracts
    G.players.filter(p => p.tid === -1).forEach(p => { p.ask = askFor(p); });
    G.teams.forEach(t => t.dead = 0);
    G.games = []; G.po = null; G.draft = null;
    genSchedule();
    G.picks = G.picks.filter(pk => pk.season >= G.season);
    genPicks(G.season + 1);
    // remove long-gone free agents to keep save small
    G.players = G.players.filter(p => !(p.tid === -3 && !p.st[String(G.season - 1)] && !p.st[String(G.season - 2)]));
    G.draftClass = genDraftClass(G.season);
    G.teams.forEach((t, i) => { if (t.autoRot || i !== G.userTid) t.rotation = autoRotation(i); else sanitizeRotation(i); });
    rebuildMap(); bump();
    X.newSeasonSetup(false);
    news(`The ${G.season - 1}-${String(G.season).slice(2)} season begins!`, 'big');
  }
  function release(pid) {
    const p = P(pid);
    const t = team(p.tid);
    t.dead = (t.dead || 0) + (p.sal > MIN_SAL * 1.5 ? Math.round(p.sal * 0.5) : 0);
    news(`${t.full} release ${p.name}.`, 'info');
    const tid = p.tid;
    p.tid = -1; p.ask = askFor(p); p.ask.sal = Math.min(p.ask.sal, Math.max(MIN_SAL, Math.round(p.ask.sal * 0.6))); p.ask.yrs = 1;
    sanitizeRotation(tid);
  }

  // ---------- save/load ----------
  function save() {
    if (typeof Store !== 'undefined' && Store.ready) {
      try { const s = Object.assign({}, G); delete s.pmap; delete s.byDay; Store.save(G, JSON.stringify(s)); return true; } catch (e) { console.error(e); return false; }
    }
    try {
      const s = Object.assign({}, G); delete s.pmap; delete s.byDay;
      localStorage.setItem(SAVE_KEY, JSON.stringify(s));
      return true;
    } catch (e) {
      // drop old box scores and retry
      G.games.forEach(g => { if (g.h !== G.userTid && g.a !== G.userTid) g.box = null; });
      try { const s = Object.assign({}, G); delete s.pmap; delete s.byDay; localStorage.setItem(SAVE_KEY, JSON.stringify(s)); return true; } catch (e2) { console.error(e2); return false; }
    }
  }
  function load(json) {
    const raw = json || localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    G = JSON.parse(raw); migrate(); rebuildMap(); bump(); return G;
  }
  function migrate() {
    G.inbox = G.inbox || []; G.offers = G.offers || []; G.transactions = G.transactions || []; G.board = G.board || []; G.tstats = G.tstats || {};
    G.players.forEach(p => { if (p.mood == null) p.mood = p.morale != null ? p.morale : 65; delete p.morale; if (p.signedDay == null) p.signedDay = -99; if (p.tid === -2 && typeof X !== 'undefined') X.enrichProspect(p); });
    if (!G.owner && typeof X !== 'undefined') X.newSeasonSetup(true, true);
    if (!G.talentBase) G.talentBase = talentSnapshot();
    G.v = 3;
  }
  // ---------- getting fired / changing jobs ----------
  function jobOffers() {
    const ranks = G.teams.map((t, i) => ({ i, o: teamOvr(i) })).filter(x => x.i !== G.userTid).sort((a, b) => a.o - b.o);
    return ranks.slice(0, 8).sort(() => U.r(-1, 1)).slice(0, 3).map(x => x.i);
  }
  function changeTeam(tid, reason) {
    const old = G.userTid;
    G.career = G.career || [];
    G.career.push({ tid: old, to: G.season, reason: reason || 'left' });
    team(old).autoRot = true; team(old).rotation = autoRotation(old);
    G.userTid = tid;
    team(tid).autoRot = true; team(tid).rotation = autoRotation(tid);
    G.offers = []; G.board = []; G.fired = null;
    roster(tid).forEach(p => { p.promise = null; });
    if (G.owner) { G.owner.conf = 55; G.owner.history = []; }
    if (typeof X !== 'undefined') X.newSeasonSetup(false);
    news(`You have been hired as GM of the ${team(tid).full}.`, 'big');
    inbox('owner', `Welcome to the ${team(tid).full}`, `Ownership has handed you the keys. Your predecessor left a ${teamOvr(tid).toFixed(1)} OVR roster. Expectations are modest, for now.`);
    bump();
  }
  function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
  function wipe() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } G = null; }
  function exportSave() { const s = Object.assign({}, G); delete s.pmap; delete s.byDay; return JSON.stringify(s); }

  return {
    get G() { return G; }, CAP, TAX, APRON, APRON1, APRON2, MIN_SAL, inbox, bump, moodMult, prefYears, progressPlayer, ROSTER_MAX, ROSTER_MIN,
    curFat, restInfo, chemistry, talentSnapshot, jobOffers, changeTeam,
    newGame, team, P, roster, payroll, dateOf, seasonKey, standings, confRank, autoRotation, sanitizeRotation, makeSim, applyResult,
    simDay, endDay, gamesOn, userGameOn, teamOvr, playerValue, pickValue, evaluateTrade, executeTrade, teamPicks, pickLabel,
    prospects, scout, draftPlayer, aiDraftPick, draftDone, finishDraft, resign, offerAccepted, askFor, startFreeAgency, freeAgents,
    signFA, canSign, aiFreeAgency, autoFill, startNewSeason, release, marketSalary, save, load, hasSave, wipe, exportSave, healthy, news, rebuildMap, tradeAllowed, daysBetween,
  };
})();
if (typeof module !== 'undefined') module.exports = L;
