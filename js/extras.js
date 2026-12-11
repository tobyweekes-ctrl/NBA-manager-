// ---------- Franchise systems: morale, owner goals, awards, development, extensions, prospect profiles ----------
const X = (() => {
  const G = () => L.G;
  const P = id => L.P(id);

  // ---------- attributes, archetypes, strengths ----------
  const LABEL = { ins: 'Finishing', mid: 'Mid-range', tp: '3PT shooting', ft: 'Free throws', pas: 'Passing', hnd: 'Ball handling', orb: 'Off. rebounding', drb: 'Def. rebounding', stl: 'Steals', blk: 'Shot blocking', pd: 'Perimeter D', id: 'Interior D', ath: 'Athleticism', iq: 'Basketball IQ', sta: 'Stamina' };
  const KEYS = Object.keys(LABEL);
  let meanCache = null;
  function posMeans() {
    const g = G();
    if (meanCache && meanCache.g === g && meanCache.season === g.season) return meanCache.m;
    const m = {};
    for (const pos of ['PG', 'SG', 'SF', 'PF', 'C']) {
      const ps = g.players.filter(p => p.tid >= 0 && p.pos === pos && p.ovr >= 65);
      m[pos] = {}; KEYS.forEach(k => m[pos][k] = ps.length ? ps.reduce((s, p) => s + p.a[k], 0) / ps.length : 60);
      m[pos].usg = ps.length ? ps.reduce((s, p) => s + p.usg, 0) / ps.length : 19;
    }
    meanCache = { g, season: g.season, m };
    return m;
  }
  // shape vector: attribute vs position average, with the player's overall level removed
  function shape(p) {
    const m = posMeans()[p.pos] || posMeans().SF;
    const d = {}; let avg = 0;
    KEYS.forEach(k => { d[k] = p.a[k] - m[k]; avg += d[k]; });
    avg /= KEYS.length;
    KEYS.forEach(k => d[k] -= avg);
    d.u = (p.usg - m.usg) * 1.4;
    return d;
  }
  const ARCH = [
    ['Floor General', 'PG SG', { pas: 1, hnd: 0.8, iq: 0.5 }],
    ['Shot Creator', 'PG SG SF', { u: 1, mid: 0.6, hnd: 0.4 }],
    ['Sharpshooter', 'PG SG SF PF', { tp: 1.2, ft: 0.4 }],
    ['Slasher', 'PG SG SF', { ins: 0.9, ath: 0.8 }],
    ['3-and-D Wing', 'SG SF PF', { tp: 0.7, pd: 0.8, stl: 0.3 }],
    ['Perimeter Lockdown', 'PG SG SF', { pd: 1, stl: 0.7 }],
    ['Point Forward', 'SF PF', { pas: 1, hnd: 0.5 }],
    ['Two-Way Wing', 'SF', { pd: 0.4, mid: 0.3, tp: 0.25, ins: 0.3, ath: 0.2 }],
    ['Stretch Big', 'PF C', { tp: 1.1, mid: 0.3 }],
    ['Rim Protector', 'PF C', { blk: 1, id: 0.9 }],
    ['Post Scorer', 'PF C', { ins: 1, mid: 0.3, u: 0.3 }],
    ['Glass Cleaner', 'PF C', { orb: 0.8, drb: 0.8 }],
    ['Playmaking Big', 'PF C', { pas: 1, iq: 0.4 }],
  ];
  function archetype(p) {
    const d = shape(p);
    let best = null, bs = -1e9;
    for (const [name, pos, w] of ARCH) {
      if (!pos.split(' ').includes(p.pos)) continue;
      let s = 0; for (const k in w) s += w[k] * d[k];
      if (s > bs) { bs = s; best = name; }
    }
    return best || 'Role Player';
  }
  function strengths(p, n) {
    const d = shape(p), m = posMeans()[p.pos];
    return KEYS.filter(k => k !== 'sta').map(k => ({ k, v: d[k] + (p.a[k] - m[k]) * 0.5 })).filter(x => x.v > 4).sort((a, b) => b.v - a.v).slice(0, n || 3).map(x => LABEL[x.k]);
  }
  function weaknesses(p, n) {
    const d = shape(p), m = posMeans()[p.pos];
    return KEYS.filter(k => k !== 'sta').map(k => ({ k, v: d[k] + (p.a[k] - m[k]) * 0.5 })).filter(x => x.v < -6).sort((a, b) => a.v - b.v).slice(0, n || 2).map(x => LABEL[x.k]);
  }
  // nearest real NBA player by playing style (and a level near the prospect's ceiling)
  function proComp(p) {
    const g = G(), d = shape(p);
    let best = null, bd = 1e9;
    for (const q of g.players) {
      if (q.tid < 0 || !q.real || !q.espn || q.id === p.id) continue;
      if (Math.abs(q.hgt - p.hgt) > 2) continue;
      const lvl = Math.abs(q.ovr - (p.pot - 2));
      if (lvl > 9) continue;
      const e = shape(q);
      let dist = 0; KEYS.forEach(k => dist += (d[k] - e[k]) ** 2); dist += (d.u - e.u) ** 2 * 0.5;
      dist = Math.sqrt(dist) + lvl * 1.2 + (q.pos === p.pos ? 0 : 4);
      if (dist < bd) { bd = dist; best = q; }
    }
    return best ? best.id : null;
  }

  // ---------- draft prospect profiles ----------
  function enrichProspect(p) {
    if (p.prof) return;
    const a = p.a;
    const intl = /\(/.test(p.college || '');
    const usg = p.usg;
    const lvl = (p.ovr - 45);
    const pts = U.clamp(5 + lvl * 0.42 + (usg - 15) * 0.55 + U.gauss(0, 1.6), 3, 29);
    const reb = U.clamp(1.8 + (a.orb + a.drb - 90) * 0.075 + (p.hgt - 77) * 0.35 + U.gauss(0, 0.8), 1, 14);
    const ast = U.clamp(0.8 + (a.pas - 45) * 0.08 + (a.hnd - 50) * 0.03 + U.gauss(0, 0.5), 0.3, 9);
    const tpa = U.clamp(p.t3 * pts * 0.55, 0, 9);
    p.prof = {
      ws: Math.round(p.hgt + U.clamp(U.gauss(4, 2.2), -1, 10)),
      intl,
      col: {
        g: U.ri(intl ? 22 : 28, intl ? 34 : 38), mpg: U.clamp(18 + lvl * 0.35 + U.gauss(0, 3), 14, 36),
        pts, reb, ast, stl: U.clamp(0.4 + (a.stl - 45) * 0.03 + U.gauss(0, 0.2), 0.1, 3), blk: U.clamp(0.1 + (a.blk - 40) * 0.035 + U.gauss(0, 0.2), 0, 4),
        fg: U.clamp(0.42 + (a.ins - 55) * 0.0022 - p.t3 * 0.07 + U.gauss(0, 0.025), 0.33, 0.66), tp: U.clamp(0.29 + (a.tp - 50) * 0.0032 + U.gauss(0, 0.025), 0.18, 0.46), tpa,
        ft: U.clamp(0.6 + (a.ft - 50) * 0.0055 + U.gauss(0, 0.03), 0.45, 0.92),
      },
      comb: null,
    };
    p.prof.comp = proComp(p);
    p.prof.arch = archetype(p);
    p.prof.str = strengths(p, 3); p.prof.weak = weaknesses(p, 2);
    p.prof.media = null;
  }
  // Draft combine: measurements become public at the start of the playoffs
  function combine() {
    const g = G();
    for (const p of L.prospects()) {
      enrichProspect(p);
      const ath = p.a.ath;
      p.prof.comb = {
        vert: Math.round((26 + (ath - 60) * 0.32 + U.gauss(0, 1.8)) * 2) / 2,
        lane: +(11.9 - (ath - 60) * 0.035 + (p.hgt - 78) * 0.04 + U.gauss(0, 0.15)).toFixed(2),
        sprint: +(3.4 - (ath - 60) * 0.008 + (p.hgt - 78) * 0.01 + U.gauss(0, 0.04)).toFixed(2),
        bench: Math.max(0, Math.round(8 + (p.wgt - 200) * 0.08 + U.gauss(0, 3))),
      };
      // combine interviews & measurements tighten everyone's read a little
      p.sc.err = Math.max(1, p.sc.err * 0.85); p.sc.perr = Math.max(1.5, p.sc.perr * 0.88);
      p.sc.mo = Math.round((p.sc.mo * 2 + p.ovr) / 3); p.sc.mp = Math.round((p.sc.mp * 2 + p.pot) / 3);
    }
    L.inbox('scout', 'Draft Combine results are in', 'Measurements (vertical, lane agility, sprint, bench) for every prospect are now on the Draft page. Media boards have shifted a little.');
    L.news('The NBA Draft Combine wraps up in Chicago.', 'info');
  }
  function mediaRanks() {
    const pros = L.prospects().slice().sort((a, b) => (b.sc.mp * 0.65 + b.sc.mo * 0.35) - (a.sc.mp * 0.65 + a.sc.mo * 0.35));
    const r = {}; pros.forEach((p, i) => r[p.id] = i + 1); return r;
  }

  // ---------- development focus ----------
  const FOCUS = {
    balanced: { label: 'Balanced', w: {} },
    shooting: { label: 'Shooting', w: { tp: 1.8, mid: 1.6, ft: 1.5 } },
    finishing: { label: 'Finishing', w: { ins: 1.8, ath: 1.3, ft: 1.2 } },
    playmaking: { label: 'Playmaking', w: { pas: 1.8, hnd: 1.8, iq: 1.4 } },
    defense: { label: 'Defense', w: { pd: 1.8, id: 1.7, stl: 1.4, blk: 1.4 } },
    rebounding: { label: 'Rebounding & size', w: { orb: 1.8, drb: 1.8, id: 1.2 } },
  };
  const focusWeights = f => (FOCUS[f] || FOCUS.balanced).w;

  // ---------- morale ----------
  function expectedMin(p) {
    const r = L.roster(p.tid).filter(L.healthy).sort((a, b) => b.ovr - a.ovr);
    const i = r.indexOf(p);
    if (i < 0) return 0;
    return [34, 33, 31, 29, 27, 24, 21, 18, 15, 12][i] || 6;
  }
  function moodParts(p) {
    const g = G(), st = L.standings()[p.tid];
    const parts = [];
    const pg = p.st[String(g.season)];
    const exp = expectedMin(p);
    if (pg && pg.g >= 5 && L.healthy(p)) {
      const mpg = pg.sec / 60 / pg.g;
      const d = mpg - exp;
      parts.push(['Playing time', U.clamp(d * 1.4, -22, 10), `${mpg.toFixed(1)} mpg (expects ~${exp})`]);
    }
    const gp = st.w + st.l;
    if (gp >= 5) parts.push(['Team success', U.clamp((st.pct - 0.5) * 40, -14, 14), `${st.w}-${st.l}`]);
    const ms = L.marketSalary(p);
    if (p.sal < ms * 0.6 && p.ovr >= 76) parts.push(['Contract', -6, 'feels underpaid']);
    if (p.promise) parts.push(['Promise', p.promise.broken ? -15 : 4, p.promise.broken ? 'you broke a promise' : `promised ${p.promise.min} mpg`]);
    if (p.talkBoost && p.talkBoost.until > g.day) parts.push(['Recent talk', p.talkBoost.v, '']);
    return parts;
  }
  function moodTarget(p) { return U.clamp(62 + moodParts(p).reduce((s, x) => s + x[1], 0), 0, 100); }
  const moodLabel = m => m >= 80 ? ['Ecstatic', 'green'] : m >= 62 ? ['Content', 'green'] : m >= 45 ? ['Okay', ''] : m >= 28 ? ['Unhappy', 'orange'] : ['Furious', 'red'];
  function moodWeekly() {
    const g = G();
    for (const p of g.players) {
      if (p.tid < 0) continue;
      // promises: evaluated after 21 days
      if (p.promise && !p.promise.done && g.day >= p.promise.until) {
        const s = p.st[String(g.season)];
        const recent = p.promise.sec0 != null && s ? (s.sec - p.promise.sec0) / 60 / Math.max(1, s.g - p.promise.g0) : 0;
        p.promise.done = true;
        if (recent + 2 < p.promise.min) { p.promise.broken = true; p.promise.until = g.day + 45; if (p.tid === g.userTid) L.inbox('player', `${p.name} feels betrayed`, `You promised ${p.name} around ${p.promise.min} minutes a night. He's averaged ${recent.toFixed(1)} since. His mood has dropped sharply.`, { pid: p.id }); }
        else { p.mood = Math.min(100, (p.mood ?? 65) + 8); if (p.tid === g.userTid) L.inbox('player', `${p.name} appreciates you keeping your word`, `${p.name} got the minutes you promised and is happier for it.`, { pid: p.id }); }
      }
      if (p.promise && p.promise.done && g.day > p.promise.until) delete p.promise;
      const t = moodTarget(p);
      p.mood = Math.round(((p.mood ?? 65) * 0.72 + t * 0.28) * 10) / 10;
      if (p.tid === g.userTid && !p.tradeReq && p.mood < 22 && p.ovr >= 72 && g.phase === 'regular') {
        p.tradeReq = true;
        L.inbox('player', `${p.name} has requested a trade`, `${p.name}'s agent says his client is unhappy (${moodParts(p).filter(x => x[1] < 0).map(x => x[0].toLowerCase()).join(', ') || 'role'}) and wants out. Other teams know: his trade value has dipped.`, { pid: p.id });
        L.news(`${p.name} has requested a trade from the ${L.team(p.tid).full}.`, 'bad');
      }
      if (p.tradeReq && p.mood > 50) p.tradeReq = false;
    }
  }
  // GM <-> player conversations
  function talk(pid, kind) {
    const g = G(), p = P(pid);
    if (p.talkDay != null && g.day - p.talkDay < 14 && g.phase === 'regular') return { err: `You already spoke with ${p.first || p.name} recently. Give it a couple of weeks.` };
    p.talkDay = g.day;
    const iq = p.a.iq, m = p.mood ?? 65;
    let msg, d = 0;
    if (kind === 'praise') {
      d = m < 40 ? 3 : 6; msg = m < 40 ? `"Words are nice. I want a bigger role."` : `"Appreciate that, boss. Let's keep it rolling."`;
    } else if (kind === 'challenge') {
      const ok = U.chance(0.35 + (iq - 60) / 100 + (m - 50) / 200);
      d = ok ? 5 : -7; msg = ok ? `"You're right. I'll bring more."` : `"Seriously? I'm out there working every night."`;
      if (ok) p.challenged = { until: g.day + 14 };
    } else if (kind === 'minutes') {
      const exp = expectedMin(p) + 4;
      p.promise = { min: exp, until: g.day + 21, sec0: (p.st[String(g.season)] || {}).sec || 0, g0: (p.st[String(g.season)] || {}).g || 0 };
      d = 7; msg = `"${exp} minutes a night? I'll hold you to that." (Set his rotation target to at least ${exp} min.)`;
    } else if (kind === 'role') {
      d = 1; msg = `"I hear you. I'll do what's best for the team."`;
      if (p.tradeReq) { d = U.chance(0.4) ? 10 : 0; msg = d ? `"Okay... I'll give it a little more time."` : `"My mind's made up. I want a trade."`; }
    }
    p.talkBoost = { v: d, until: g.day + 21 };
    p.mood = U.clamp((p.mood ?? 65) + d, 0, 100);
    return { msg, d };
  }

  // ---------- owner ----------
  const ROUND_NAME = ['Miss the playoffs', 'Make the play-in', 'Make the playoffs', 'Win a playoff series', 'Reach the conference finals', 'Reach the Finals', 'Win the title'];
  const RESULT_NAME = ['Missed the playoffs', 'Lost in the play-in', 'Lost in the first round', 'Lost in the second round', 'Lost in the conference finals', 'Lost in the Finals', 'Won the championship'];
  const GOAL_NAME = ['Develop the young core', 'Make the play-in', 'Make the playoffs', 'Win a playoff series', 'Reach the conference finals', 'Reach the Finals', 'Win the title'];
  function newSeasonSetup(first, migrateOnly) {
    const g = G();
    const ranks = g.teams.map((t, i) => ({ i, o: L.teamOvr(i) })).sort((a, b) => b.o - a.o);
    const rank = ranks.findIndex(x => x.i === g.userTid) + 1;
    const wins = Math.round(U.clamp(41 + (15.5 - rank) * 1.7, 22, 60));
    const round = rank <= 2 ? 5 : rank <= 5 ? 4 : rank <= 9 ? 3 : rank <= 14 ? 2 : rank <= 20 ? 1 : 0;
    const youth = rank > 20;
    const prev = g.owner;
    g.owner = { conf: prev ? prev.conf : 60, season: g.season, wins, round, youth, rank, history: prev ? prev.history : [], seasons: prev ? prev.seasons || 0 : 0 };
    if (!migrateOnly) {
      const goal = `${wins}+ wins · ${GOAL_NAME[round]}${youth && round ? ' · develop young players' : ''}${rank <= 10 ? '' : ' · stay under the luxury tax'}`;
      L.inbox('owner', `Owner's expectations for ${g.season - 1}-${String(g.season).slice(2)}`, `Our roster ranks #${rank} in the league on paper. I expect: ${goal}. Owner confidence: ${Math.round(g.owner.conf)}/100.`);
      // ratings history baseline
      g.players.forEach(p => { if (p.tid >= 0) { p.hist = p.hist || []; if (!p.hist.some(h => h.s === g.season - 1)) p.hist.push({ s: g.season - 1, ovr: p.ovr, pot: p.pot, age: p.age }); } });
    }
  }
  function userRoundReached() {
    const g = G();
    if (!g.po) return 0;
    const t = g.userTid;
    const pi = g.po.playin.some(x => x.h === t || x.a === t);
    const ser = g.po.series.filter(s => s.hi === t || s.lo === t);
    if (!ser.length) return pi ? 1 : 0;
    const maxR = Math.max(...ser.map(s => s.round));
    const last = ser.find(s => s.round === maxR);
    if (last.winner === t && maxR === 4) return 6;
    if (maxR === 4) return 5;
    if (maxR === 3) return 4;
    if (maxR === 2) return 3;
    return 2;
  }
  function seasonReview() {
    const g = G(), o = g.owner; if (!o) return;
    const st = L.standings()[g.userTid];
    const r = userRoundReached();
    const winD = st.w - o.wins, roundD = r - o.round;
    let d = winD * 0.9 + roundD * 7 + (r === 6 ? 12 : 0);
    const pay = L.payroll(g.userTid);
    if (pay > L.TAX && o.rank > 10) d -= 6;
    if (o.youth) { const young = L.roster(g.userTid).filter(p => p.age <= 23 && (p.hist || []).length && p.ovr > p.hist[0].ovr); d += Math.min(6, young.length * 2); }
    d = U.clamp(d, -30, 30);
    o.conf = U.clamp(o.conf + d, 0, 100);
    o.history.push({ s: g.season, w: st.w, l: st.l, r, conf: Math.round(o.conf), goal: `${o.wins}+ W, ${GOAL_NAME[o.round]}` });
    const verdict = d >= 10 ? 'I am thrilled with this season.' : d >= 0 ? 'A solid season. Keep building.' : d > -10 ? 'I expected more than this.' : 'This season was a failure.';
    let body = `${st.w}-${st.l}, ${RESULT_NAME[r].toLowerCase()}. Goal was ${o.wins}+ wins and "${GOAL_NAME[o.round]}". ${verdict} Confidence ${d >= 0 ? 'up' : 'down'} ${Math.abs(Math.round(d))} to ${Math.round(o.conf)}/100.`;
    o.seasons = (o.seasons || 0) + 1;
    if (o.conf < 12 && o.seasons >= 2 && g.settings.firing !== false) {
      g.fired = { season: g.season, offers: L.jobOffers() };
      body += ' I have decided to make a change. You are relieved of your duties, effective immediately.';
      L.inbox('owner', 'You have been fired', body);
      L.news(`${L.team(g.userTid).full} fire their general manager after a ${st.w}-${st.l} season.`, 'big');
      return;
    }
    if (o.conf < 20) body += ' You are on the hot seat. Another season like this and you will be fired.';
    L.inbox('owner', 'End-of-season review from ownership', body);
  }
  function ownerPulse() {
    const g = G(), o = g.owner; if (!o) return;
    const st = L.standings()[g.userTid], gp = st.w + st.l;
    if (gp < 10) return;
    const pace = Math.round(st.w / gp * 82);
    const tone = pace >= o.wins + 3 ? 'pleased' : pace >= o.wins - 3 ? 'satisfied' : pace >= o.wins - 10 ? 'concerned' : 'unhappy';
    o.mood = tone;
    if (tone === 'concerned' || tone === 'unhappy' || g.day % 60 < 30) L.inbox('owner', `Owner check-in: ${tone}`, `We're ${st.w}-${st.l}, on pace for ${pace} wins (goal ${o.wins}). ${tone === 'unhappy' ? 'Something has to change.' : tone === 'concerned' ? 'Find a way to turn this around.' : 'Keep it up.'}`);
  }

  // ---------- post-game analysis: why did we win or lose? ----------
  // box line: [pid, sec, pts, fgm, fga, tpm, tpa, ftm, fta, orb, drb, ast, stl, blk, tov, pf, pm, gs]
  function analyze(gm) {
    const g = G();
    if (!gm || !gm.box || !gm.box[0] || !gm.box[1]) return null;
    const us = gm.h === g.userTid ? 0 : gm.a === g.userTid ? 1 : 0, them = 1 - us;
    const tot = lines => lines.reduce((a, l) => { for (let i = 2; i <= 15; i++) a[i] += l[i]; return a; }, new Array(18).fill(0));
    const A = tot(gm.box[us]), B = tot(gm.box[them]);
    const score = [us ? gm.as : gm.hs, us ? gm.hs : gm.as], won = score[0] > score[1];
    const usT = L.team(us ? gm.a : gm.h), thT = L.team(us ? gm.h : gm.a);
    const efg = t => t[4] ? (t[3] + 0.5 * t[5]) / t[4] : 0;
    const poss = t => t[4] - t[9] + t[14] + 0.44 * t[8];
    const P0 = (poss(A) + poss(B)) / 2;
    // the four factors, each converted to an approximate points swing
    const f = [
      { k: 'Shooting (eFG%)', us: (efg(A) * 100).toFixed(1) + '%', them: (efg(B) * 100).toFixed(1) + '%', pts: (efg(A) - efg(B)) * ((A[4] + B[4]) / 2) * 2 },
      { k: 'Turnovers', us: A[14], them: B[14], pts: (B[14] - A[14]) * 1.1 },
      { k: 'Offensive rebounds', us: A[9], them: B[9], pts: (A[9] - B[9]) * 1.05 },
      { k: 'Free throws made', us: A[7] + '/' + A[8], them: B[7] + '/' + B[8], pts: A[7] - B[7] },
    ].map(x => Object.assign(x, { pts: Math.round(x.pts * 10) / 10 }));
    const sorted = f.slice().sort((a, b) => (won ? b.pts - a.pts : a.pts - b.pts));
    const key = sorted[0];
    const notes = [];
    const ana = gm.ana || [];
    const mine = ana[us] || {}, opp = ana[them] || {};
    const pct = (m, a) => a ? Math.round(m / a * 100) : 0;
    if (opp.tac && opp.tac.def === 'zone') notes.push([A[5] / Math.max(1, A[6]) >= 0.37 ? 1 : -1, `${thT.abbr} played zone: you went ${A[5]}/${A[6]} from three (${pct(A[5], A[6])}%). ${A[5] / Math.max(1, A[6]) >= 0.37 ? 'Your shooters punished it.' : 'Without spacing, the zone smothered your drives.'}`]);
    if (mine.tac && mine.tac.def === 'zone') notes.push([B[5] / Math.max(1, B[6]) < 0.35 ? 1 : -1, `Your zone held ${thT.abbr} to ${B[5]}/${B[6]} from three (${pct(B[5], B[6])}%).`]);
    if (mine.tac && mine.tac.def === 'press') notes.push([mine.tf >= 15 ? 1 : -1, `Your press forced ${mine.tf || B[14]} turnovers${mine.tf >= 15 ? ' and wore them down' : ', but it gave up easy baskets and tired your legs'}.`]);
    if (opp.tac && opp.tac.def === 'press') notes.push([A[14] <= 13 ? 1 : -1, `${thT.abbr}'s press: you turned it over ${A[14]} times.`]);
    if (opp.tac && opp.tac.dbl) notes.push([A[11] >= 26 ? 1 : -1, `${thT.abbr} doubled your best scorer; you found the open man for ${A[11]} assists.`]);
    if (mine.tac && mine.tac.dbl) notes.push([0, `You doubled their star; their supporting cast scored ${B[2] - Math.max(...gm.box[them].map(l => l[2]))} points.`]);
    if ((mine.fbPts || 0) - (opp.fbPts || 0) >= 8) notes.push([1, `Transition: ${mine.fbPts} fast-break points to ${opp.fbPts || 0}.`]);
    else if ((opp.fbPts || 0) - (mine.fbPts || 0) >= 8) notes.push([-1, `${thT.abbr} ran you off the floor: ${opp.fbPts} fast-break points to ${mine.fbPts || 0}.`]);
    if (Math.abs((mine.paint || 0) - (opp.paint || 0)) >= 10) notes.push([mine.paint > opp.paint ? 1 : -1, `Points at the rim: ${mine.paint || 0} to ${opp.paint || 0}.`]);
    if (mine.legs > 0.005) notes.push([-1, 'Tired legs: second night of a back-to-back' + (mine.legs > 0.012 ? ' after travel' : '') + '.']);
    if (opp.legs > 0.005) notes.push([1, `${thT.abbr} were on the second night of a back-to-back.`]);
    if (mine.chem <= -0.35) notes.push([-1, 'Low morale in the locker room is costing you on the floor.']);
    else if (mine.chem >= 0.45) notes.push([1, 'Great team chemistry: the locker room is buying in.']);
    const bench = l => l.filter(x => !x[17]).reduce((s, x) => s + x[2], 0);
    const bd = bench(gm.box[us]) - bench(gm.box[them]);
    if (Math.abs(bd) >= 15) notes.push([bd > 0 ? 1 : -1, `Bench scoring: ${bench(gm.box[us])} to ${bench(gm.box[them])}.`]);
    const gs = l => l[2] + 0.4 * l[3] - 0.7 * l[4] - 0.4 * (l[8] - l[7]) + 0.7 * l[9] + 0.3 * l[10] + 0.7 * l[11] + l[12] + 0.7 * l[13] - l[14] - 0.4 * l[15];
    const pog = gm.box[us].concat(gm.box[them]).slice().sort((a, b) => gs(b) - gs(a))[0];
    const pp = pog && L.P(pog[0]);
    const headline = (won ? 'Won it on ' : 'Lost it on ') + key.k.toLowerCase().replace(' (efg%)', '') + ` (${key.pts > 0 ? '+' : ''}${key.pts} pts swing)`;
    return { won, headline, factors: f, notes, pog: pp ? `${pp.name}: ${pog[2]} pts, ${pog[9] + pog[10]} reb, ${pog[11]} ast` : '', usAbbr: usT.abbr, themAbbr: thT.abbr };
  }

  // ---------- awards ----------
  function statScore(p, sk) {
    const s = p.st[sk]; if (!s || !s.g) return -1;
    const g = s.g;
    return (s.pts + 1.2 * (s.orb + s.drb) + 1.5 * s.ast + 2 * (s.stl + s.blk) - s.tov - (s.fga - s.fgm) * 0.4 - (s.fta - s.ftm) * 0.3) / g;
  }
  function addAward(p, t) { p.aw = p.aw || []; p.aw.push({ s: G().season, t }); }
  function allStar() {
    const g = G(), sk = String(g.season), st = L.standings();
    const sel = {};
    for (const conf of ['East', 'West']) {
      const pool = g.players.filter(p => p.tid >= 0 && L.team(p.tid).conf === conf && p.st[sk] && p.st[sk].g >= 15)
        .map(p => ({ p, v: statScore(p, sk) + st[p.tid].pct * 6 + p.ovr * 0.08 })).sort((a, b) => b.v - a.v).slice(0, 12).map(x => x.p);
      sel[conf] = pool.map(p => p.id);
      pool.forEach(p => addAward(p, 'All-Star'));
    }
    const h = histFor(g.season); h.allstar = sel;
    const mine = [...sel.East, ...sel.West].map(P).filter(p => p.tid === g.userTid);
    L.news(`All-Star reserves and starters announced. ${[...sel.East, ...sel.West].length} players selected.`, 'big');
    L.inbox('league', 'All-Star selections announced', `East: ${sel.East.map(id => P(id).name).join(', ')}.\nWest: ${sel.West.map(id => P(id).name).join(', ')}.${mine.length ? `\nYour All-Stars: ${mine.map(p => p.name).join(', ')}!` : ''}`);
    mine.forEach(p => { p.mood = Math.min(100, (p.mood ?? 65) + 5); });
  }
  function histFor(season) { const g = G(); let h = g.history.find(x => x.season === season); if (!h) { h = { season }; g.history.push(h); } return h; }
  function awards(h, st) {
    const g = G(), sk = String(g.season);
    const pool = g.players.filter(p => p.tid >= 0 && p.st[sk] && p.st[sk].g >= 50);
    const sc = p => statScore(p, sk) + st[p.tid].pct * 12;
    // 6th man
    const bench = pool.filter(p => p.st[sk].gs < p.st[sk].g * 0.35).sort((a, b) => sc(b) - sc(a));
    h.smoy = bench[0] && bench[0].id;
    // most improved: compare with last season (sim) or real-life prior season
    const prev = p => { const s = p.st[String(g.season - 1)]; if (s && s.g >= 30) return (s.pts + s.orb + s.drb + s.ast) / s.g; const r = p.real && p.real[String(g.season - 1)]; return r && r.g >= 30 ? r.pts + r.reb + r.ast : null; };
    const mip = pool.filter(p => prev(p) != null && p.age <= 28 && p.id !== h.mvp && p.ovr < 92).map(p => { const s = p.st[sk]; return { p, d: (s.pts + s.orb + s.drb + s.ast) / s.g - prev(p) }; }).sort((a, b) => b.d - a.d)[0];
    h.mip = mip && mip.d > 0 ? mip.p.id : null;
    // All-NBA: 3 teams of 5 (2 guards, 2 forwards, 1 center style)
    const ranked = pool.slice().sort((a, b) => sc(b) - sc(a));
    const used = new Set(); h.allnba = [];
    for (let t = 0; t < 3; t++) {
      const team = [];
      const need = { G: 2, F: 2, C: 1 };
      const grp = p => p.pos === 'C' ? 'C' : p.pos === 'PF' || p.pos === 'SF' ? 'F' : 'G';
      for (const p of ranked) { if (used.has(p.id)) continue; const k = grp(p); if (need[k] > 0) { need[k]--; team.push(p.id); used.add(p.id); } if (team.length === 5) break; }
      h.allnba.push(team);
      team.forEach(id => addAward(P(id), `All-NBA ${['1st', '2nd', '3rd'][t]} Team`));
    }
    const named = { mvp: 'MVP', dpoy: 'Defensive Player of the Year', roy: 'Rookie of the Year', smoy: 'Sixth Man of the Year', mip: 'Most Improved Player' };
    for (const k in named) if (h[k] != null && P(h[k])) addAward(P(h[k]), named[k]);
    if (h.smoy) L.news(`${P(h.smoy).name} (${L.team(P(h.smoy).tid).abbr}) is Sixth Man of the Year.`, 'big');
    if (h.mip) L.news(`${P(h.mip).name} (${L.team(P(h.mip).tid).abbr}) wins Most Improved Player.`, 'big');
    const fmt = ids => ids.map(id => P(id).name).join(', ');
    L.inbox('league', 'Season awards announced', `MVP: ${h.mvp ? P(h.mvp).name : '-'}\nDPOY: ${h.dpoy ? P(h.dpoy).name : '-'}\nROY: ${h.roy ? P(h.roy).name : '-'}\n6MOY: ${h.smoy ? P(h.smoy).name : '-'}\nMIP: ${h.mip ? P(h.mip).name : '-'}\nAll-NBA 1st: ${fmt(h.allnba[0])}\nAll-NBA 2nd: ${fmt(h.allnba[1])}\nAll-NBA 3rd: ${fmt(h.allnba[2])}`);
    // award winners are happier
    [h.mvp, h.dpoy, h.roy, h.smoy, h.mip].filter(Boolean).forEach(id => { const p = P(id); p.mood = Math.min(100, (p.mood ?? 65) + 6); });
  }

  // ---------- in-season development ----------
  function monthlyDevelopment() {
    const g = G(), changes = [];
    for (const p of g.players) {
      if (p.tid < 0) continue;
      const s = p.st[String(g.season)];
      const mpg = s && s.g ? s.sec / 60 / s.g : 0;
      let d = 0;
      if (p.age <= 24 && p.pot > p.ovr && U.chance(0.12 + (p.pot - p.ovr) * 0.01 + Math.min(0.12, mpg / 250) + (p.focus && p.focus !== 'balanced' ? 0.04 : 0))) d = 1;
      else if (p.age >= 32 && U.chance(0.12 + (p.age - 32) * 0.04)) d = -1;
      if (!d) continue;
      p.ovr = U.clamp(p.ovr + d, 40, 99);
      const fw = focusWeights(p.focus);
      const ks = Object.keys(p.a).filter(k => k !== 'sta');
      for (let i = 0; i < 3; i++) { const k = U.wpick(ks, k => fw[k] || 1); p.a[k] = U.clamp(p.a[k] + d, 25, 99); }
      if (p.tid === g.userTid) changes.push(`${p.name} ${d > 0 ? '▲' : '▼'} ${p.ovr}`);
    }
    if (changes.length) L.inbox('player', 'Monthly development report', `Your coaching staff reports rating changes: ${changes.join(', ')}.`);
  }

  // ---------- contract extensions ----------
  function extAsk(p) {
    const g = G();
    if (!p.extAsk || p.extAsk.season !== g.season) {
      const prog = Object.assign({}, p, { age: p.age + 1 });
      p.extAsk = { season: g.season, sal: Math.round(L.marketSalary(prog) * U.r(1.0, 1.12) / 10000) * 10000, yrs: L.prefYears(prog) };
    }
    const m = L.moodMult(p);
    return { sal: Math.round(p.extAsk.sal * Math.min(m, 1.3) / 10000) * 10000, yrs: p.extAsk.yrs, refuse: m > 5 };
  }
  function canExtend(p) {
    const g = G();
    if (p.tid !== g.userTid) return 'Not your player.';
    if (p.yrs !== 1) return 'Only players in the final year of their contract can be extended.';
    if (p.nextSal) return 'Already extended.';
    if (g.phase !== 'regular' && g.phase !== 'playoffs') return 'Extensions are negotiated during the season. Use re-signing in the offseason.';
    return null;
  }
  function extend(pid, sal, yrs) {
    const p = P(pid), why = canExtend(p); if (why) return why;
    const ask = extAsk(p);
    if (ask.refuse) return `${p.name} is too unhappy to talk about an extension right now.`;
    const mult = 1 + Math.abs(yrs - ask.yrs) * 0.05;
    if (sal < ask.sal * mult) return `${p.name} turns it down. He wants about ${U.money(Math.round(ask.sal * mult))} a year over ${ask.yrs} yrs.`;
    p.nextSal = sal; p.yrs = 1 + yrs; p.mood = Math.min(100, (p.mood ?? 65) + 6);
    L.news(`${p.name} signs a ${yrs}-year, ${U.money(sal * yrs)} extension with the ${L.team(p.tid).full}.`, 'good');
    return null;
  }

  // ---------- power rankings ----------
  function powerRankings() {
    const g = G(), st = L.standings();
    return g.teams.map((t, i) => {
      const r = st[i], gp = r.w + r.l, l10 = r.l10.reduce((a, b) => a + b, 0);
      const ovr = L.teamOvr(i);
      const score = (gp ? r.diff * Math.min(1, gp / 20) * 1.1 + (r.pct - 0.5) * 12 * Math.min(1, gp / 30) + (l10 - r.l10.length / 2) * 0.5 : 0) + (ovr - 76) * (gp < 20 ? 1.2 : 0.6);
      return { tid: i, score, ovr, r, l10 };
    }).sort((a, b) => b.score - a.score);
  }

  // ---------- daily hook ----------
  function daily() {
    const g = G();
    if (g.phase !== 'regular') return;
    if (g.day % 7 === 3) moodWeekly();
    if (g.day % 7 === 0) { const pr = powerRankings(); g.prevPower = {}; pr.forEach((x, i) => g.prevPower[x.tid] = i + 1); }
    if (g.asb && g.day === g.asb[0] - 1) allStar();
    if (g.day % 30 === 29) monthlyDevelopment();
    if (g.day % 30 === 14 && g.day > 20) ownerPulse();
    if (g.day === g.deadlineDay - 7) L.inbox('league', 'Trade deadline in one week', `The deadline is ${U.fmtDate(L.dateOf(g.deadlineDay), { month: 'long', day: 'numeric' })}. AI teams are more active now: contenders are buying, rebuilders are selling.`);
  }

  return { analyze, LABEL, archetype, strengths, weaknesses, proComp, enrichProspect, combine, mediaRanks, FOCUS, focusWeights, moodParts, moodTarget, moodLabel, moodWeekly, talk, expectedMin, newSeasonSetup, seasonReview, userRoundReached, ROUND_NAME, GOAL_NAME, RESULT_NAME, allStar, awards, monthlyDevelopment, extAsk, canExtend, extend, powerRankings, daily, statScore };
})();
if (typeof module !== 'undefined') module.exports = X;
