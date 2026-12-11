// ---------- Trade engine: valuation, CBA salary rules, AI offers, AI-to-AI deals ----------
const T = (() => {
  const G = () => L.G;
  const P = id => L.P(id);
  const DIM = [1, 0.72, 0.52, 0.38, 0.28, 0.2, 0.15];
  const ROOKIE_SCALE_LIMIT = 3;
  let modeCache = { key: '', modes: {} };

  // ---------- team strategy ----------
  function ovrRanks() {
    const arr = G().teams.map((t, i) => ({ i, o: L.teamOvr(i) })).sort((a, b) => b.o - a.o);
    const r = {}; arr.forEach((x, k) => r[x.i] = k + 1); return r;
  }
  function teamMode(tid) {
    const g = G();
    const key = g.season + ':' + g.day + ':' + g.phase + ':' + (g._tv || 0);
    if (modeCache.key !== key) {
      modeCache = { key, modes: {}, ranks: ovrRanks() };
      const st = L.standings();
      g.teams.forEach((t, i) => {
        const r = st[i], gp = r.w + r.l, rank = modeCache.ranks[i];
        const strength = (gp >= 10 ? (r.pct - 0.5) * 2 * Math.min(1, gp / 40) * 0.65 : 0) + ((15.5 - rank) / 15) * (gp >= 10 ? 0.35 : 1);
        const core = L.roster(i).sort((a, b) => b.ovr - a.ovr).slice(0, 8);
        const age = core.reduce((s, p) => s + p.age, 0) / Math.max(1, core.length);
        let m = strength > 0.22 ? 'contend' : strength < -0.22 ? 'rebuild' : 'middle';
        if (m === 'middle' && age < 24.5 && strength < 0.05) m = 'rebuild';
        modeCache.modes[i] = m;
      });
    }
    return modeCache.modes[tid] || 'middle';
  }
  const MODE_LABEL = { contend: 'Contending', middle: 'Middle of the pack', rebuild: 'Rebuilding' };

  // ---------- player value ----------
  function effRating(p, mode) {
    const w = mode === 'rebuild' ? [0.75, 0.6, 0.4, 0.18] : mode === 'contend' ? [0.35, 0.25, 0.14, 0.05] : [0.55, 0.42, 0.26, 0.1];
    const f = p.age <= 20 ? w[0] : p.age <= 22 ? w[1] : p.age <= 24 ? w[2] : p.age <= 26 ? w[3] : 0;
    let eff = p.ovr + Math.max(0, p.pot - p.ovr) * f;
    if (p.age >= 30) eff -= (p.age - 29) * (mode === 'rebuild' ? 1.7 : mode === 'contend' ? 0.6 : 1.1);
    return eff;
  }
  const baseVal = eff => Math.pow(Math.max(0, eff - 45) / 10, 3.2);
  function playerValue(p, tid) {
    const mode = tid != null && tid >= 0 ? teamMode(tid) : 'middle';
    let v = baseVal(effRating(p, mode));
    const yrs = Math.min(p.yrs || 1, 4);
    let surplus = (L.marketSalary(p) - p.sal) / 1e6 * yrs * 0.3;
    if (surplus < 0 && mode === 'rebuild') surplus *= 1.25;
    if (surplus < 0 && mode === 'contend') surplus *= 0.8;
    v += surplus;
    if ((p.yrs || 1) <= 1 && p.sal > 15e6 && mode === 'rebuild') v += 3; // expiring = cap flexibility
    if (p.inj && p.inj.games > 12) v *= Math.max(0.45, 1 - p.inj.games / 90);
    if (p.tradeReq) v *= 0.88;
    return v;
  }
  // neutral "trade value" shown in the UI, 0-100 scale
  function tradeValueScore(p) { return Math.round(U.clamp(Math.sqrt(Math.max(0, playerValue(p))) * 7.5, 0, 100)); }

  // ---------- picks ----------
  function projPick(pk) {
    const st = L.standings()[pk.orig], gp = st.w + st.l;
    const ranks = (teamMode(pk.orig), modeCache.ranks);
    const ovrPct = 1 - (ranks[pk.orig] - 1) / 29;
    let pct = gp >= 15 ? 0.6 * st.pct + 0.4 * ovrPct : gp >= 5 ? 0.35 * st.pct + 0.65 * ovrPct : ovrPct;
    if (pk.season > G().season) pct = 0.5 + (pct - 0.5) * 0.55;
    return U.clamp(Math.round(1 + pct * 29), 1, 30);
  }
  const PICK_TAB = [[1, 72], [2, 62], [3, 54], [4, 48], [5, 43], [7, 36], [10, 28], [14, 21], [20, 14], [25, 11], [30, 8]];
  function interp(tab, x) { if (x <= tab[0][0]) return tab[0][1]; for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) { const [x0, y0] = tab[i - 1], [x1, y1] = tab[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return tab[tab.length - 1][1]; }
  function pickValue(pk, tid) {
    const pp = projPick(pk);
    let v = pk.round === 1 ? interp(PICK_TAB, pp) : (pp <= 10 ? 4 : 2.5);
    v *= Math.pow(0.92, Math.max(0, pk.season - G().season));
    const mode = tid != null && tid >= 0 ? teamMode(tid) : 'middle';
    if (mode === 'rebuild') v *= 1.2; else if (mode === 'contend') v *= 0.8;
    return v;
  }
  function pickDesc(pk) { const pp = projPick(pk); return `${L.pickLabel(pk)} · proj. ${pk.round === 1 ? '#' + pp : '#' + (30 + pp)}`; }

  function sumDim(vals) {
    const pos = vals.filter(v => v > 0).sort((a, b) => b - a), neg = vals.filter(v => v <= 0);
    return pos.reduce((s, v, i) => s + v * (DIM[i] != null ? DIM[i] : 0.12), 0) + neg.reduce((s, v) => s + v, 0);
  }

  // ---------- CBA salary matching (2023 CBA, simplified) ----------
  function salaryRule(tid, outSal, inSal, outPlayers) {
    const before = L.payroll(tid), after = before - outSal + inSal;
    const name = L.team(tid).abbr;
    if (after <= L.CAP || inSal <= outSal && after <= L.APRON2) return null;
    if (after > L.APRON2) {
      if (inSal > outSal) return `${name} would be over the second apron (${U.money(L.APRON2)}) and can't take back more salary than they send out.`;
      if (outPlayers.length > 1 && inSal > Math.max(...outPlayers.map(p => p.sal))) return `${name} are a second-apron team and can't combine salaries to take on a bigger contract.`;
      return null;
    }
    if (after > L.APRON1) {
      if (inSal > outSal * 1.1 + 100000) return `${name} would be over the first apron, so incoming salary (${U.money(inSal)}) must be within 110% of outgoing (${U.money(outSal)}).`;
      return null;
    }
    const allowed = outSal <= 7.5e6 ? outSal * 2 + 250000 : outSal <= 29e6 ? outSal + 7.5e6 : outSal * 1.25 + 250000;
    if (inSal > allowed) return `${name} are over the cap: they can take back at most ${U.money(allowed)} for ${U.money(outSal)} outgoing.`;
    return null;
  }

  function tradable(p) {
    const g = G();
    if (!p || p.tid < 0) return 'Not on a roster.';
    if (g.phase === 'regular' && g.day - (p.tradedDay ?? -99) < 20) return `${p.name} was acquired recently and can't be traded again yet.`;
    if (g.phase === 'regular' && g.day - (p.signedDay ?? -99) < 30) return p.signedDay === 26 ? `${p.name} signed this offseason and can't be traded until mid-December.` : `${p.name} signed recently and can't be traded for 30 days.`;
    return null;
  }

  // ---------- evaluate a proposal from team a (user) to AI team b ----------
  function evaluate(a, b, aPids, bPids, aPicks, bPicks) {
    const out = { ok: false, reason: '', issues: [] };
    if (!L.tradeAllowed()) { out.reason = 'The trade deadline has passed. Trading reopens after the playoffs.'; return out; }
    if (!aPids.length && !bPids.length && !aPicks.length && !bPicks.length) { out.reason = 'Add players or picks to build a deal.'; return out; }
    if (!aPids.length && !aPicks.length || !bPids.length && !bPicks.length) out.issues.push('one-sided');
    const aP = aPids.map(P), bP = bPids.map(P);
    for (const p of [...aP, ...bP]) { const t = tradable(p); if (t) { out.reason = t; return out; } }
    const aSal = aP.reduce((s, p) => s + p.sal, 0), bSal = bP.reduce((s, p) => s + p.sal, 0);
    const rsA = L.roster(a).length - aP.length + bP.length, rsB = L.roster(b).length - bP.length + aP.length;
    if (rsA > L.ROSTER_MAX && rsA > L.roster(a).length) { out.reason = `You'd have ${rsA} players (max ${L.ROSTER_MAX}). Add players going out, or release someone first.`; return out; }
    if (rsB > L.ROSTER_MAX && rsB > L.roster(b).length) { out.reason = `${L.team(b).abbr} would have ${rsB} players (max ${L.ROSTER_MAX}). Take a player back.`; return out; }
    if (rsB < L.ROSTER_MIN - 1 || rsA < L.ROSTER_MIN - 1) { out.reason = 'A team would be left without enough players.'; return out; }
    const sr = salaryRule(a, aSal, bSal, aP) || salaryRule(b, bSal, aSal, bP);
    out.salA = aSal; out.salB = bSal;
    if (sr) { out.reason = sr; out.salary = true; return out; }
    // AI valuation
    const mode = teamMode(b);
    const inVals = aP.map(p => playerValue(p, b)).concat(aPicks.map(pk => pickValue(pk, b)));
    const best = L.roster(b).sort((x, y) => y.ovr - x.ovr)[0];
    const outVals = bP.map(p => { let v = playerValue(p, b); if (p === best && p.ovr >= 84 && p.age <= 31 && !p.tradeReq) v *= 1.45; return v; }).concat(bPicks.map(pk => pickValue(pk, b)));
    let vin = sumDim(inVals), vout = sumDim(outVals);
    // roster spots & luxury tax considerations
    const extra = aP.length - bP.length;
    if (extra > 0 && L.roster(b).length + extra > 15) vin -= extra * 1.5;
    const bBefore = L.payroll(b), bAfter = bBefore - bSal + aSal;
    if (bAfter > L.TAX && bAfter > bBefore) vin -= (bAfter - Math.max(bBefore, L.TAX)) / 1e6 * (mode === 'contend' ? 0.25 : 0.7);
    const req = { easy: 1.0, normal: 1.06, hard: 1.16 }[G().settings.tradeDiff || 'normal'] || 1.06;
    const need = vout * req + 1;
    out.vin = vin; out.vout = vout; out.need = need; out.mode = mode;
    out.ratio = need > 0 ? vin / need : 2;
    const ab = L.team(b).abbr;
    if (vin >= need) { out.ok = true; out.reason = U.pick([`${ab} accept. "We have a deal."`, `${ab}: "That works for us."`, `${ab} are happy with this one.`]); }
    else {
      const why = [];
      if (mode === 'rebuild' && aP.some(p => p.age >= 29)) why.push("they're rebuilding and don't want aging veterans");
      if (mode === 'contend' && aPicks.length && !aP.length) why.push("they're contending and want help now, not picks");
      if (aP.some(p => (L.marketSalary(p) - p.sal) * Math.min(p.yrs, 3) < -15e6)) why.push('they see a bad contract coming back');
      if (bP.some(p => p === best && p.ovr >= 84)) why.push(`${best.name} is their franchise cornerstone`);
      const msg = out.ratio > 0.88 ? `"We're close. Add a little more."` : out.ratio > 0.65 ? `"Not enough for us."` : `"That's not a serious offer."`;
      out.reason = `${ab}: ${msg}${why.length ? ' (' + why.join('; ') + ')' : ''}`;
    }
    return out;
  }

  // ---------- execute ----------
  function execute(a, b, aPids, bPids, aPicks, bPicks, quiet) {
    const g = G();
    aPids.forEach(id => { const p = P(id); p.tid = b; p.tradedDay = g.day; p.tradeReq = false; p.mood = Math.min(p.mood ?? 65, 60); p.block = false; });
    bPids.forEach(id => { const p = P(id); p.tid = a; p.tradedDay = g.day; p.tradeReq = false; p.mood = Math.min(p.mood ?? 65, 60); p.block = false; });
    aPicks.forEach(pk => pk.owner = b); bPicks.forEach(pk => pk.owner = a);
    [a, b].forEach(tid => { if (L.team(tid).autoRot || tid !== g.userTid) L.team(tid).rotation = L.autoRotation(tid); else L.sanitizeRotation(tid); });
    g._tv = (g._tv || 0) + 1;
    // offers that reference moved assets are void
    const moved = new Set([...aPids, ...bPids]), movedPk = new Set([...aPicks, ...bPicks].map(p => p.id));
    g.offers = (g.offers || []).filter(o => ![...o.get, ...o.give].some(id => moved.has(id)) && ![...o.getPk, ...o.givePk].some(id => movedPk.has(id)));
    const desc = (pids, picks) => [...pids.map(id => P(id).name), ...picks.map(L.pickLabel)].join(', ') || 'nothing';
    const txt = `TRADE: ${L.team(a).abbr} send ${desc(aPids, aPicks)} to ${L.team(b).abbr} for ${desc(bPids, bPicks)}.`;
    L.news(txt, a === g.userTid || b === g.userTid ? 'trade' : 'big');
    g.transactions = g.transactions || [];
    g.transactions.unshift({ day: g.day, season: g.season, phase: g.phase, a, b, aP: aPids.map(id => P(id).name), bP: bPids.map(id => P(id).name), aPk: aPicks.map(L.pickLabel), bPk: bPicks.map(L.pickLabel) });
    if (g.transactions.length > 200) g.transactions.length = 200;
  }

  // ---------- package building ----------
  // giver assembles assets whose value to receiver lands in [lo, hi], salary-legal for both sides
  // against fixed incoming assets (wantP from receiver -> giver).
  function buildPackage(giver, receiver, wantP, wantPk, lo, hi, opts) {
    opts = opts || {};
    const g = G();
    const inSalGiver = wantP.reduce((s, p) => s + p.sal, 0);
    const best = L.roster(giver).sort((x, y) => y.ovr - x.ovr)[0];
    const pool = L.roster(giver).filter(p => !tradable(p) && !(p === best && p.ovr >= 84 && giver !== g.userTid && !p.tradeReq) && !(opts.exclude || []).includes(p.id))
      .map(p => ({ p, v: playerValue(p, receiver), vg: playerValue(p, giver) }));
    const picks = L.teamPicks(giver).filter(pk => !(opts.exclude || []).includes(pk.id)).map(pk => ({ pk, v: pickValue(pk, receiver), vg: pickValue(pk, giver) }));
    let bestPkg = null, bestScore = -1e9;
    const target = (lo + hi) / 2;
    for (let it = 0; it < (opts.iters || 260); it++) {
      const n = U.ri(1, Math.min(3, pool.length));
      const chosen = U.shuffle(pool.slice()).slice(0, n);
      // salary filler bias: prefer one player close to incoming salary
      if (it % 3 === 0 && inSalGiver > 0) {
        const near = pool.slice().sort((a, b) => Math.abs(a.p.sal - inSalGiver) - Math.abs(b.p.sal - inSalGiver))[U.ri(0, Math.min(3, pool.length - 1))];
        if (near && !chosen.includes(near)) chosen[0] = near;
      }
      const pk = U.chance(opts.picks === false ? 0 : 0.45) ? U.shuffle(picks.slice()).slice(0, U.ri(1, 2)) : [];
      const val = sumDim(chosen.map(c => c.v).concat(pk.map(c => c.v)));
      if (val < lo * 0.9 || val > hi) continue;
      const outSal = chosen.reduce((s, c) => s + c.p.sal, 0);
      if (salaryRule(giver, outSal, inSalGiver, chosen.map(c => c.p)) || salaryRule(receiver, inSalGiver, outSal, wantP)) continue;
      const rsG = L.roster(giver).length - chosen.length + wantP.length, rsR = L.roster(receiver).length - wantP.length + chosen.length;
      if ((rsG > L.ROSTER_MAX && rsG > L.roster(giver).length) || (rsR > L.ROSTER_MAX && rsR > L.roster(receiver).length) || rsG < L.ROSTER_MIN - 1 || rsR < L.ROSTER_MIN - 1) continue;
      const score = -Math.abs(val - target) - chosen.length * 0.8 - pk.length * 0.5;
      if (score > bestScore) { bestScore = score; bestPkg = { players: chosen.map(c => c.p.id), picks: pk.map(c => c.pk), val }; }
    }
    return bestPkg;
  }

  // AI offers for a set of the user's assets (trading block "shop")
  function shop(pids, pickIds) {
    const g = G(), user = g.userTid;
    const wantP = pids.map(P), wantPk = (pickIds || []).map(id => g.picks.find(p => p.id === id));
    const offers = [];
    for (let tid = 0; tid < g.teams.length; tid++) {
      if (tid === user) continue;
      const V = sumDim(wantP.map(p => playerValue(p, tid)).concat(wantPk.map(pk => pickValue(pk, tid))));
      if (V < 3) continue;
      const req = { easy: 1.0, normal: 1.06, hard: 1.16 }[g.settings.tradeDiff || 'normal'];
      const pkg = buildPackage(tid, user, wantP, wantPk, V * 0.62, (V - 1) / req, { iters: 220 });
      if (!pkg) continue;
      offers.push({ tid, give: pkg.players, givePk: pkg.picks.map(p => p.id), get: pids.slice(), getPk: (pickIds || []).slice(), userVal: sumDim(pkg.players.map(id => playerValue(P(id), user)).concat(pkg.picks.map(pk => pickValue(pk, user)))) });
    }
    return offers.sort((a, b) => b.userVal - a.userVal).slice(0, 10);
  }

  // Suggest what to add from the user's side (or theirs) to make a deal work
  function makeItWork(a, b, aPids, bPids, aPicks, bPicks) {
    const ev = evaluate(a, b, aPids, bPids, aPicks, bPicks);
    if (ev.ok) return { done: true, ev };
    if (ev.ratio == null && !ev.salary) return { fail: ev.reason };
    const g = G();
    const cands = L.roster(a).filter(p => !aPids.includes(p.id) && !tradable(p)).map(p => ({ type: 'p', id: p.id, cost: playerValue(p, a) }))
      .concat(L.teamPicks(a).filter(pk => !aPicks.includes(pk)).map(pk => ({ type: 'k', pk, cost: pickValue(pk, a) })))
      .sort((x, y) => x.cost - y.cost);
    for (const c of cands) {
      const ap = c.type === 'p' ? aPids.concat(c.id) : aPids, ak = c.type === 'k' ? aPicks.concat(c.pk) : aPicks;
      if (evaluate(a, b, ap, bPids, ak, bPicks).ok) return { add: c };
    }
    // try removing their lowest-need player to fix salary/value
    for (const id of bPids) { const bp = bPids.filter(x => x !== id); if (evaluate(a, b, aPids, bp, aPicks, bPicks).ok) return { removeTheirs: id }; }
    for (let i = 0; i < Math.min(cands.length, 14); i++) for (let j = i + 1; j < Math.min(cands.length, 14); j++) {
      const c1 = cands[i], c2 = cands[j];
      const ap = aPids.concat([c1, c2].filter(c => c.type === 'p').map(c => c.id)), ak = aPicks.concat([c1, c2].filter(c => c.type === 'k').map(c => c.pk));
      if (evaluate(a, b, ap, bPids, ak, bPicks).ok) return { add2: [c1, c2] };
    }
    return { fail: `${L.team(b).abbr} can't find a version of this deal that works for them.` };
  }

  // Trade finder: the cheapest (to you) package of yours that gets their assets
  function findPackage(them, theirPids, theirPickIds) {
    const g = G(), me = g.userTid;
    const wantP = theirPids.map(P), wantPk = (theirPickIds || []).map(id => g.picks.find(p => p.id === id));
    const base = evaluate(me, them, [], theirPids, [], wantPk);
    if (base.need == null) { if (!base.salary && base.reason) return { fail: base.reason }; }
    const need = base.need != null ? base.need : sumDim(wantP.map(p => playerValue(p, them)).concat(wantPk.map(pk => pickValue(pk, them)))) * 1.06 + 1;
    let best = null, bestCost = 1e9;
    for (let tries = 0; tries < 6; tries++) {
      const pkg = buildPackage(me, them, wantP, wantPk, need, need * (1.12 + tries * 0.08), { iters: 400 });
      if (!pkg) continue;
      const pks = pkg.picks;
      const ev = evaluate(me, them, pkg.players, theirPids, pks, wantPk);
      if (!ev.ok) continue;
      const cost = sumDim(pkg.players.map(id => playerValue(P(id), me)).concat(pks.map(pk => pickValue(pk, me))));
      if (cost < bestCost) { bestCost = cost; best = { players: pkg.players, picks: pks.map(p => p.id) }; }
    }
    return best ? best : { fail: `${L.team(them).abbr} couldn't find a package from your roster that works (value or salary matching).` };
  }

  // ---------- daily AI activity ----------
  function nearDeadline() { const g = G(); return g.phase === 'regular' && g.deadlineDay - g.day <= 14 && g.day <= g.deadlineDay; }
  function aiToAi() {
    const g = G();
    const tids = g.teams.map((t, i) => i).filter(i => i !== g.userTid);
    const buyers = tids.filter(t => teamMode(t) === 'contend'), sellers = tids.filter(t => teamMode(t) === 'rebuild');
    const swap = !buyers.length || !sellers.length || U.chance(0.3);
    const buyer = swap ? U.pick(tids) : U.pick(buyers);
    const seller = swap ? U.pick(tids.filter(t => t !== buyer)) : U.pick(sellers);
    if (buyer == null || seller == null || buyer === seller) return false;
    const targets = L.roster(seller).filter(p => !tradable(p) && p.ovr >= 72 && (swap || p.age >= 26)).sort((a, b) => b.ovr - a.ovr);
    const best = L.roster(seller).sort((a, b) => b.ovr - a.ovr)[0];
    const tp = U.pick(targets.filter(p => !(p === best && p.ovr >= 84 && !p.tradeReq)).slice(0, 5));
    if (!tp) return false;
    const vSeller = playerValue(tp, seller), vBuyer = playerValue(tp, buyer);
    const pkg = buildPackage(buyer, seller, [tp], [], vSeller * 1.03 + 0.5, Math.min(vSeller * 1.35, vBuyer * 0.98), { iters: 200 });
    if (!pkg) return false;
    // buyer must also be happy with what they give up
    const costToBuyer = sumDim(pkg.players.map(id => playerValue(P(id), buyer)).concat(pkg.picks.map(pk => pickValue(pk, buyer))));
    if (costToBuyer > vBuyer * 1.02) return false;
    execute(seller, buyer, [tp.id], pkg.players, [], pkg.picks);
    return true;
  }
  function aiOfferToUser(force) {
    const g = G(), user = g.userTid;
    g.offers = g.offers || [];
    if (g.offers.length >= 5) return null;
    const mine = L.roster(user).filter(p => !tradable(p));
    if (!mine.length) return null;
    const target = U.wpick(mine, p => Math.max(0.1, playerValue(p, null)) * (p.block ? 4 : 1) * (p.tradeReq ? 2 : 1));
    const tid = U.pick(g.teams.map((t, i) => i).filter(i => i !== user));
    const V = playerValue(target, tid);
    if (V < 4) return null;
    const pkg = buildPackage(tid, user, [target], [], V * 0.75, V * 0.97, { iters: 240 });
    if (!pkg) return null;
    const o = { id: 'o' + g.day + '-' + tid + '-' + target.id, tid, day: g.day, expires: g.day + 6, give: pkg.players, givePk: pkg.picks.map(p => p.id), get: [target.id], getPk: [] };
    if (g.offers.some(x => x.id === o.id)) return null;
    g.offers.push(o);
    L.inbox('offer', `Trade offer from the ${L.team(tid).full}`, `${L.team(tid).abbr} want ${target.name}. They offer ${describeAssets(o.give, o.givePk)}.`, { offer: o.id });
    return o;
  }
  function describeAssets(pids, pkIds) {
    const g = G();
    return [...pids.map(id => { const p = P(id); return `${p.name} (${p.ovr})`; }), ...pkIds.map(id => L.pickLabel(g.picks.find(p => p.id === id)))].join(', ') || 'nothing';
  }
  function daily() {
    const g = G();
    if (!L.tradeAllowed()) { if (g.offers) g.offers = []; return; }
    g.offers = (g.offers || []).filter(o => o.expires >= g.day);
    const nd = nearDeadline();
    if (g.phase === 'regular' && g.day > 20 && U.chance(nd ? 0.6 : 0.15)) { for (let i = 0; i < 6; i++) if (aiToAi()) break; }
    if (g.phase === 'regular' && g.day > 7 && U.chance(nd ? 0.3 : L.roster(g.userTid).some(p => p.block) ? 0.22 : 0.1)) { for (let i = 0; i < 3; i++) if (aiOfferToUser()) break; }
  }
  function offseasonActivity(n) { for (let i = 0; i < n; i++) aiToAi(); }
  function resolveOffer(id, accept) {
    const g = G(); const o = (g.offers || []).find(x => x.id === id);
    if (!o) return 'That offer is no longer available.';
    g.offers = g.offers.filter(x => x !== o);
    if (!accept) return null;
    const pk = ids => ids.map(i => g.picks.find(p => p.id === i)).filter(Boolean);
    const ev = evaluate(g.userTid, o.tid, o.get, o.give, pk(o.getPk), pk(o.givePk));
    if (!ev.ok && ev.ratio == null) return ev.reason;
    execute(g.userTid, o.tid, o.get, o.give, pk(o.getPk), pk(o.givePk));
    return null;
  }

  return { findPackage, teamMode, MODE_LABEL, playerValue, pickValue, pickDesc, projPick, tradeValueScore, salaryRule, tradable, evaluate, execute, buildPackage, shop, makeItWork, daily, offseasonActivity, resolveOffer, describeAssets, sumDim, aiToAi, aiOfferToUser };
})();
if (typeof module !== 'undefined') module.exports = T;
