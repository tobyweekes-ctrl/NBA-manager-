// ---------- Game simulation engine (possession by possession) ----------
// Used for both instant sims and the live match view. The live view drives
// step() one possession at a time and animates the returned record.
(function (root) {
  const U = root.U || require('./util.js');

  const QLEN = 720, OTLEN = 300;
  const BOX_KEYS = ['sec', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'ast', 'stl', 'blk', 'tov', 'pf', 'pm'];
  const isGuard = p => p.pos === 'PG' || p.pos === 'SG';
  const isBig = p => p.pos === 'C' || (p.pos === 'PF' && p.hgt >= 81);

  function newBox() { const b = {}; BOX_KEYS.forEach(k => b[k] = 0); b.gs = 0; return b; }

  class GameSim {
    /**
     * cfg: { home:{team, players}, away:{team, players}, userSide: 0|1|-1, playoffs, live, clutchCount }
     * team: {abbr, tactics:{pace,focus,def,dbl}, rotation:{starters:[pid], minutes:{pid:min}}}
     */
    constructor(cfg) {
      this.cfg = cfg;
      this.userSide = cfg.userSide == null ? -1 : cfg.userSide;
      this.live = !!cfg.live;
      this.sides = [this.makeSide(cfg.home, 0), this.makeSide(cfg.away, 1)];
      this.score = [0, 0];
      this.q = 1; this.clock = QLEN; this.elapsed = 0;
      this.qScores = [[0, 0, 0, 0], [0, 0, 0, 0]];
      this.done = false;
      this.log = [];
      this.injuries = [];
      this.fastBreak = false;
      this.deadBall = true;
      this.lastScorer = -1;
      this.leadChanges = 0; this.lastLeader = 0;
      // tip-off
      const c0 = this.bestJumper(0), c1 = this.bestJumper(1);
      this.tipWinner = U.chance(0.5 + (c0.p.hgt - c1.p.hgt) * 0.03 + (c0.p.a.ath - c1.p.a.ath) * 0.004) ? 0 : 1;
      this.poss = this.tipWinner;
      // clutch moments for the user team (3 per game)
      this.clutch = [];
      if (this.userSide >= 0 && (cfg.clutchCount == null || cfg.clutchCount > 0)) {
        this.clutch.push({ at: U.ri(QLEN * 1 + 60, QLEN * 3 - 30), done: false, label: 'Moment 1' });
        this.clutch.push({ at: U.ri(QLEN * 3 + 360, QLEN * 3 + 600), done: false, label: 'Moment 2' });
        this.clutch.push({ at: QLEN * 4 - 45, done: false, final: true, label: 'Final moment' });
      }
      this.applyStarters();
    }

    makeSide(src, idx) {
      const t = src.team;
      const tac = Object.assign({ pace: 0, focus: 'balanced', def: 'man', dbl: false }, t.tactics || {});
      const rot = t.rotation || { starters: [], minutes: {} };
      const players = src.players.filter(p => !p.inj || p.inj.games <= 0).map(p => ({
        p, pid: p.id, side: idx, on: false, sec: 0, energy: 100 - U.clamp(p.fat || 0, 0, 30), e0: 100 - U.clamp(p.fat || 0, 0, 30), boost: 0, mor: U.clamp(((p.mood ?? 65) - 60) * 0.00015, -0.008, 0.005), out: false, b: newBox(), target: rot.minutes[p.id] || 0,
      }));
      // rest: back-to-back legs, travel. chem: team morale/chemistry (-1..1)
      const rest = src.rest || {};
      const legs = (rest.b2b ? 0.011 : 0) + (rest.b2b && rest.travel ? 0.004 : 0) + (rest.days >= 3 ? -0.003 : 0);
      const chem = U.clamp(src.chem || 0, -1, 1);
      const side = { idx, team: t, tac, rot, players, timeouts: 7, boost: 0, defBoost: 0, run: 0, teamFouls: 0, autoSubs: true, manualUntil: -1, star: null, legs, chem, rest, stats: { fb: 0, fbPts: 0, tovForced: 0, openLooks: 0, paint: 0 } };
      this.prepareTargets(side);
      side.star = players.slice().sort((a, b) => (b.p.usg * b.p.ovr) - (a.p.usg * a.p.ovr))[0];
      return side;
    }

    prepareTargets(side) {
      const av = side.players.filter(rp => !rp.out);
      let sum = av.reduce((s, rp) => s + rp.target, 0);
      if (sum < 200) {
        const zero = av.filter(rp => rp.target === 0).sort((a, b) => b.p.ovr - a.p.ovr);
        let need = 240 - sum, i = 0;
        while (need > 0 && zero.length) { const rp = zero[i % zero.length]; const add = Math.min(need, 6); rp.target += add; need -= add; i++; if (i > 60) break; }
        sum = av.reduce((s, rp) => s + rp.target, 0);
      }
      const k = sum > 0 ? 240 / sum : 1;
      av.forEach(rp => { rp.tgt = Math.min(44, rp.target * k); });
    }

    bestJumper(i) { return this.sides[i].players.slice().sort((a, b) => b.p.hgt - a.p.hgt)[0]; }
    on(i) { return this.sides[i].players.filter(rp => rp.on); }
    gameLen() { return QLEN * 4 + Math.max(0, this.q - 4) * OTLEN; }

    applyStarters() {
      for (const side of this.sides) {
        side.players.forEach(rp => rp.on = false);
        let st = (side.rot.starters || []).map(id => side.players.find(rp => rp.pid === id && !rp.out)).filter(Boolean);
        if (st.length < 5) {
          const rest = side.players.filter(rp => !rp.out && !st.includes(rp)).sort((a, b) => b.tgt - a.tgt || b.p.ovr - a.p.ovr);
          st = st.concat(rest.slice(0, 5 - st.length));
        }
        st.forEach(rp => { rp.on = true; rp.b.gs = 1; });
      }
    }

    // ---------- substitutions ----------
    priority(side, rp) {
      const len = this.gameLen();
      const el = this.elapsed;
      const expected = rp.tgt * 60 * Math.min(1, (el + 90) / len);
      let pr = (expected - rp.sec) / 60 + (rp.energy - 78) * 0.14 + (rp.on ? 1.0 : 0);
      if (rp.tgt <= 0.5) pr -= 30;
      const q = this.q;
      const lim = q === 1 ? 2 : q === 2 ? 3 : q === 3 ? 4 : 5;
      if (rp.b.pf >= lim && !(q >= 4 && this.clock < 300)) pr -= 6;
      const margin = Math.abs(this.score[0] - this.score[1]);
      if (q >= 4 && this.clock <= 300) {
        if (margin >= 20) pr = -rp.tgt + rp.energy * 0.01; // garbage time: empty the bench
        else if (margin <= 10) pr = rp.tgt * 0.6 + rp.p.ovr * 0.15 + (rp.energy - 70) * 0.05 + (rp.on ? 1 : 0); // closers
      }
      return pr;
    }

    chooseLineup(side) {
      const av = side.players.filter(rp => !rp.out);
      const scored = av.map(rp => ({ rp, pr: this.priority(side, rp) })).sort((a, b) => b.pr - a.pr);
      const pickL = [];
      let bigs = 0, cs = 0, guards = 0;
      for (const s of scored) {
        if (pickL.length >= 5) break;
        const p = s.rp.p;
        if (isBig(p) && bigs >= 3) continue;
        if (p.pos === 'C' && cs >= 2) continue;
        if (pickL.length === 4 && guards === 0 && !isGuard(p) && scored.some(x => isGuard(x.rp.p) && !pickL.includes(x.rp))) continue;
        pickL.push(s.rp); if (isBig(p)) bigs++; if (p.pos === 'C') cs++; if (isGuard(p)) guards++;
      }
      for (const s of scored) { if (pickL.length >= 5) break; if (!pickL.includes(s.rp)) pickL.push(s.rp); }
      return pickL;
    }

    autoSubs(rec, forceSide) {
      for (const side of this.sides) {
        const onc = side.players.filter(rp => rp.on);
        const broken = onc.some(rp => rp.out) || onc.length < 5;
        if (!side.autoSubs || this.elapsed < side.manualUntil) {
          if (!broken) continue;
          // replace only unavailable players
          const bench = side.players.filter(rp => !rp.on && !rp.out).sort((a, b) => this.priority(side, b) - this.priority(side, a));
          for (const rp of onc.filter(x => x.out)) { rp.on = false; const inn = bench.shift(); if (inn) { inn.on = true; rec && rec.subs.push({ side: side.idx, in: inn.pid, out: rp.pid }); } }
          while (side.players.filter(x => x.on).length < 5 && bench.length) { const inn = bench.shift(); inn.on = true; rec && rec.subs.push({ side: side.idx, in: inn.pid, out: null }); }
          continue;
        }
        const want = this.chooseLineup(side);
        const outs = onc.filter(rp => !want.includes(rp));
        const ins = want.filter(rp => !rp.on);
        if (!ins.length) continue;
        outs.forEach(rp => rp.on = false);
        ins.forEach(rp => rp.on = true);
        if (rec) for (let i = 0; i < ins.length; i++) rec.subs.push({ side: side.idx, in: ins[i].pid, out: outs[i] ? outs[i].pid : null });
      }
    }

    manualSub(sideIdx, outPid, inPid) {
      const side = this.sides[sideIdx];
      const o = side.players.find(rp => rp.pid === outPid), i = side.players.find(rp => rp.pid === inPid);
      if (!o || !i || !o.on || i.on || i.out) return false;
      o.on = false; i.on = true;
      side.manualUntil = this.elapsed + 240;
      return true;
    }

    // ---------- helpers ----------
    teamAvg(list, k) { return list.reduce((s, rp) => s + rp.p.a[k], 0) / list.length; }
    fatigue(rp) { return 1 - Math.max(0, 72 - rp.energy) * 0.005; }
    // what a five-man unit is good at: spacing, athleticism, passing, ball security, size
    profile(list) {
      let sh = 0, ath = 0, pas = 0, hnd = 0, tp = 0, hgt = 0;
      for (const rp of list) { const a = rp.p.a; if (GameSim.isShooter(rp.p)) sh++; ath += a.ath; pas += a.pas; hnd += a.hnd; tp += a.tp; hgt += rp.p.hgt; }
      const n = list.length || 1;
      return { sh, sp: U.clamp(sh - 2.5, -2.5, 2.5), ath: ath / n, pas: pas / n, hnd: hnd / n, tp: tp / n, hgt: hgt / n };
    }

    choosePlayer(list, wf) { return U.wpick(list, wf); }

    matchup(offList, defList, rp) {
      const so = offList.slice().sort((a, b) => U.posOrder[a.p.pos] - U.posOrder[b.p.pos] || a.p.hgt - b.p.hgt);
      const sd = defList.slice().sort((a, b) => U.posOrder[a.p.pos] - U.posOrder[b.p.pos] || a.p.hgt - b.p.hgt);
      return sd[so.indexOf(rp)] || sd[0];
    }

    addPts(sideIdx, pts) {
      this.score[sideIdx] += pts;
      const qi = Math.min(this.q, 4) - 1;
      if (this.q <= 4) this.qScores[sideIdx][qi] += pts; else { this.qScores[sideIdx][4 + (this.q - 5)] = (this.qScores[sideIdx][4 + (this.q - 5)] || 0) + pts; }
      for (const s of this.sides) for (const rp of s.players) if (rp.on) rp.b.pm += s.idx === sideIdx ? pts : -pts;
      const O = this.sides[sideIdx], D = this.sides[1 - sideIdx];
      if (this.lastScorer === sideIdx) O.run += pts; else { O.run = pts; }
      D.run = 0;
      this.lastScorer = sideIdx;
      const leader = this.score[0] > this.score[1] ? 1 : this.score[0] < this.score[1] ? 2 : 0;
      if (leader && this.lastLeader && leader !== this.lastLeader) this.leadChanges++;
      if (leader) this.lastLeader = leader;
    }

    shotProb(O, D, shooter, defender, rim, zone, offList, defList, op, dp) {
      const a = shooter.p.a;
      op = op || this.profile(offList); dp = dp || this.profile(defList);
      let p;
      if (zone === 'three') p = 0.358 + (a.tp - 70) * 0.0042 - (defender.p.a.pd - 65) * 0.0013;
      else if (zone === 'mid') p = 0.405 + (a.mid - 70) * 0.0040 - (defender.p.a.pd - 65) * 0.0013;
      else p = 0.612 + (a.ins - 70) * 0.0042 + (a.ath - 70) * 0.0012 - (rim.p.a.id - 65) * 0.0018 + (shooter.p.hgt - 79) * 0.002;
      p *= this.fatigue(shooter);
      p += O.boost + shooter.boost + shooter.mor - D.defBoost - O.legs * 0.6 + D.legs * 0.4 + O.chem * 0.006;
      if (O.idx === 0) p += 0.012;
      if (O.run >= 8) p += 0.01;
      // spacing: non-shooters let defenders sag into the paint
      if (zone === 'rim') p += op.sp * 0.011; else if (zone === 'mid') p += op.sp * 0.004;
      // size/strength mismatch against the primary defender
      const dh = U.clamp(shooter.p.hgt - defender.p.hgt, -5, 5), dw = U.clamp(((shooter.p.wgt || 215) - (defender.p.wgt || 215)) / 10, -4, 4);
      p += zone === 'rim' ? dh * 0.003 + dw * 0.002 : zone === 'mid' ? dh * 0.004 : dh * 0.0015;
      // offensive focus
      const f = O.tac.focus;
      if (f === 'perimeter' && zone === 'three') p += 0.004 + op.sp * 0.007 + (a.tp < 70 ? -0.015 : 0);
      // feeding the post only pays when your scorers out-muscle their rim protection and the floor is spaced
      if (f === 'inside' && zone === 'rim') p += -0.024 + (a.ins - rim.p.a.id) * 0.0009 + Math.min(0, op.sp) * 0.008;
      if (f === 'star' && shooter === O.star) p -= 0.012; // the defence knows where it's going
      // defensive scheme
      if (D.tac.def === 'zone') {
        if (zone === 'three') p += 0.004 + (op.tp - 72) * 0.0018 + (op.pas - 65) * 0.0005;
        else if (zone === 'rim') p += -0.03 + (op.pas - 65) * 0.0006;
        else p += 0.005 + (op.pas - 65) * 0.0004;
      }
      if (D.tac.def === 'press' && zone === 'rim') p += 0.02;
      // doubling the star frees his teammates (more so with shooters and passers)
      if (D.tac.dbl && O.star && O.star.on) {
        if (shooter === O.star) p -= 0.045;
        else if (zone !== 'mid') p += (zone === 'three' ? 1 : 0.6) * (0.012 + op.sp * 0.004 + (O.star.p.a.pas - 65) * 0.0005);
      }
      // half-court execution under a slow pace; transition quality depends on athleticism
      // early offence: athletes attack before the defence is set
      if (O.tac.pace > 0 && !this.fastBreak) p += O.tac.pace * (op.ath - 73) * 0.0007;
      if (this.fastBreak && zone === 'rim') p += 0.11 + (op.ath - 72) * 0.001;
      // clutch pressure
      if (this.q >= 4 && this.clock < 120 && Math.abs(this.score[0] - this.score[1]) <= 5) p += (a.iq - 70) * 0.001 - 0.015;
      return U.clamp(p, 0.05, 0.92);
    }

    // ---------- the possession ----------
    step(forced) {
      if (this.done) return null;
      const O = this.sides[this.poss], D = this.sides[1 - this.poss];
      const rec = { q: this.q, clock0: this.clock, off: this.poss, acts: [], subs: [], score0: this.score.slice() };
      if (this.deadBall) this.autoSubs(rec);
      this.deadBall = false;
      const offList = this.on(O.idx), defList = this.on(D.idx);
      const op = this.profile(offList), dp = this.profile(defList);
      rec.lineups = [this.on(0).map(rp => rp.pid), this.on(1).map(rp => rp.pid)];

      // duration
      const paceAdj = O.tac.pace * 1.0 + D.tac.pace * 0.4 + (D.tac.def === 'press' ? -1.2 : 0);
      let dur = U.clamp(U.gauss(15.7 - paceAdj - (this.fastBreak ? 7 : 0), 3.6), 3, 23);
      const margin = this.score[O.idx] - this.score[D.idx];
      // late-game: trailing defence fouls on purpose
      const lateFoul = this.q >= 4 && this.clock <= 32 && margin >= 1 && margin <= 8;
      if (lateFoul) dur = U.r(2, 5);
      // late game, leading offence milks the clock
      if (this.q >= 4 && this.clock < 50 && margin > 0 && !lateFoul) dur = Math.min(this.clock, U.r(18, 23));
      let buzzer = false;
      if (dur >= this.clock) { dur = this.clock; buzzer = true; }

      let t = 0;
      if (this.fastBreak) O.stats.fb++;
      const handler = this.choosePlayer(offList, rp => Math.pow(rp.p.a.hnd, 3) * (U.posOrder[rp.p.pos] <= 1 ? 2 : 1));
      rec.handler = handler.pid;

      const end = (deadBall, nextFast) => {
        this.fastBreak = !!nextFast;
        this.deadBall = deadBall;
        this.advance(dur, offList, defList, O, D);
        rec.dur = dur; rec.score1 = this.score.slice(); rec.clock1 = this.clock;
        this.poss = 1 - this.poss;
        this.log.push(rec);
        this.checkPeriodEnd(rec);
        return rec;
      };

      if (lateFoul && !forced) {
        const fouler = this.choosePlayer(defList, rp => 100 - rp.p.a.iq + 10);
        const target = this.choosePlayer(offList, rp => rp === handler ? 3 : 1);
        fouler.b.pf++; D.teamFouls++;
        rec.acts.push({ type: 'foul', p: fouler.pid, on: target.pid, intentional: true });
        this.freeThrows(O, target, 2, rec);
        this.checkFoulOut(fouler, rec);
        return end(true);
      }

      // turnover
      let toP = 0.128 + (70 - handler.p.a.hnd) * 0.0012 + (68 - this.teamAvg(offList, 'iq')) * 0.0012 + (this.teamAvg(defList, 'stl') - 62) * 0.0018;
      // the press works with athletes against shaky ball-handlers
      if (D.tac.def === 'press') toP += 0.014 + (dp.ath - 72) * 0.0016 + (66 - op.hnd) * 0.0014;
      if (D.tac.def === 'zone') toP += 0.006 - (op.pas - 65) * 0.0003;
      if (O.tac.pace > 0) toP += 0.003 * O.tac.pace;
      toP -= O.chem * 0.004;
      toP -= O.calm || 0;
      if (!forced && U.chance(U.clamp(toP, 0.06, 0.25))) {
        const culprit = U.chance(0.55) ? handler : this.choosePlayer(offList, rp => rp.p.usg);
        culprit.b.tov++;
        const steal = U.chance(0.55);
        dur = Math.min(dur, U.r(3, 12)); if (dur >= this.clock) dur = this.clock;
        if (steal) {
          const stealer = this.choosePlayer(defList, rp => Math.pow(rp.p.a.stl, 3));
          stealer.b.stl++; D.stats.tovForced++;
          rec.acts.push({ type: 'pass', from: handler.pid, to: culprit.pid });
          rec.acts.push({ type: 'to', p: culprit.pid, stl: stealer.pid });
          return end(false, U.chance(U.clamp(0.5 + D.tac.pace * 0.05 + (dp.ath - 72) * 0.006, 0.3, 0.8)));
        }
        rec.acts.push({ type: 'to', p: culprit.pid }); D.stats.tovForced++;
        return end(true);
      }

      // non-shooting foul
      if (!forced && U.chance(0.075)) {
        const fouler = this.choosePlayer(defList, rp => 110 - rp.p.a.iq);
        fouler.b.pf++; D.teamFouls++;
        rec.acts.push({ type: 'foul', p: fouler.pid, on: handler.pid });
        this.checkFoulOut(fouler, rec);
        if (D.teamFouls >= 5) {
          dur = Math.min(dur, U.r(3, 10)); if (dur >= this.clock) dur = this.clock;
          this.freeThrows(O, handler, 2, rec);
          return end(true);
        }
      }

      // shot attempts (with offensive rebounds)
      let attempts = 0;
      let putback = false;
      const forced0 = forced;
      while (attempts < 4) {
        attempts++;
        forced = attempts === 1 ? forced0 : null;
        const shooter = forced ? offList.find(rp => rp.pid === forced.pid) || offList[0] : this.pickShooter(O, D, offList, putback);
        const zone = forced ? forced.zone : (buzzer && dur < 2.5 ? 'three' : this.pickZone(O, D, shooter, putback));
        const defender = this.matchup(offList, defList, shooter);
        const rim = defList.slice().sort((a, b) => (b.p.a.blk + b.p.a.id) - (a.p.a.blk + a.p.a.id))[0];
        // passes leading to the shot (for animation + assists)
        const passer = !putback && offList.length > 1 && U.chance(0.9) ? this.choosePlayer(offList.filter(x => x !== shooter), rp => Math.pow(rp.p.a.pas, 4) * (rp === handler ? 1.6 : 1) * (D.tac.dbl && rp === O.star ? 2.2 : 1)) : null;
        if (!putback) {
          if (handler !== shooter && passer && passer !== handler) rec.acts.push({ type: 'pass', from: handler.pid, to: passer.pid });
          if (passer) rec.acts.push({ type: 'pass', from: (passer !== handler ? passer : handler).pid, to: shooter.pid });
          else if (handler !== shooter) rec.acts.push({ type: 'pass', from: handler.pid, to: shooter.pid });
        }
        let p = this.shotProb(O, D, shooter, defender, rim, zone, offList, defList, op, dp);
        if (buzzer && dur < 2.5) p *= 0.45;
        const pts = zone === 'three' ? 3 : 2;
        // block
        let blockP = zone === 'rim' ? 0.055 + (rim.p.a.blk - 55) * 0.0022 : 0.018 + (defender.p.a.blk - 55) * 0.0005;
        // shooting foul
        let foulP = zone === 'rim' ? (0.11 + shooter.p.ftr * 0.26) * (O.tac.focus === 'inside' ? 1.12 : 1) : zone === 'mid' ? 0.045 + shooter.p.ftr * 0.06 : 0.016;
        if (forced) { blockP = 0; foulP = 0; }
        const shot = { type: 'shot', p: shooter.pid, zone, pts, def: defender.pid, putback };
        shooter.b.fga++; if (zone === 'three') shooter.b.tpa++;
        if (!forced && U.chance(U.clamp(blockP, 0, 0.18))) {
          const blocker = zone === 'rim' ? rim : defender;
          blocker.b.blk++;
          shot.made = false; shot.blk = blocker.pid;
          rec.acts.push(shot);
        } else if (!forced && U.chance(foulP)) {
          const fouler = zone === 'rim' && U.chance(0.6) ? rim : defender;
          fouler.b.pf++; D.teamFouls++;
          const made = U.chance(p * 0.55);
          shot.made = made; shot.foul = fouler.pid;
          if (made) {
            shooter.b.fgm++; shooter.b.pts += pts; if (pts === 3) shooter.b.tpm++;
            this.addPts(O.idx, pts);
            if (passer && U.chance(0.45)) { passer.b.ast++; shot.ast = passer.pid; }
            rec.acts.push(shot);
            this.freeThrows(O, shooter, 1, rec);
          } else {
            shooter.b.fga--; if (zone === 'three') shooter.b.tpa--; // not counted as FGA
            rec.acts.push(shot);
            this.freeThrows(O, shooter, pts, rec);
          }
          this.checkFoulOut(fouler, rec);
          return end(true);
        } else {
          const made = forced ? forced.made : U.chance(p);
          shot.made = made;
          if (made) {
            shooter.b.fgm++; shooter.b.pts += pts; if (pts === 3) shooter.b.tpm++;
            this.addPts(O.idx, pts);
            if (this.fastBreak) O.stats.fbPts += pts;
            if (zone === 'rim') O.stats.paint += pts;
            const astP = zone === 'three' ? 0.88 : zone === 'mid' ? 0.58 : putback ? 0.18 : 0.70;
            if (passer && U.chance(astP)) { passer.b.ast++; shot.ast = passer.pid; }
            if (forced) shot.clutch = true;
            rec.acts.push(shot);
            return end(true);
          }
          if (forced) shot.clutch = true;
          rec.acts.push(shot);
        }
        // rebound
        let orbP = 0.245 + (this.teamAvg(offList, 'orb') - this.teamAvg(defList, 'drb')) * 0.004;
        if (zone === 'three') orbP += 0.02;
        if (D.tac.def === 'zone') orbP += 0.02;
        orbP += (op.hgt - dp.hgt) * 0.006;
        if (buzzer) { // time expired
          const reb = this.choosePlayer(defList, rp => Math.pow(rp.p.a.drb, 2));
          reb.b.drb++; rec.acts.push({ type: 'reb', p: reb.pid, off: false });
          return end(false);
        }
        if (U.chance(U.clamp(orbP, 0.12, 0.38))) {
          const reb = this.choosePlayer(offList, rp => Math.pow(rp.p.a.orb, 2.5));
          reb.b.orb++; rec.acts.push({ type: 'reb', p: reb.pid, off: true });
          putback = true;
          const extra = U.r(2, 7);
          if (!buzzer) { dur = Math.min(this.clock, dur + extra); if (dur >= this.clock) buzzer = true; }
          continue;
        }
        const reb = this.choosePlayer(defList, rp => Math.pow(rp.p.a.drb, 2.5));
        reb.b.drb++; rec.acts.push({ type: 'reb', p: reb.pid, off: false });
        return end(false, U.chance(U.clamp(0.15 * (1 + D.tac.pace * 0.3) * U.clamp((dp.ath - 62) / 10, 0.6, 1.6), 0.05, 0.4)));
      }
      return end(false);
    }

    pickShooter(O, D, offList, putback) {
      return this.choosePlayer(offList, rp => {
        let w = Math.pow(rp.p.usg, 0.85) * Math.pow(rp.p.ovr / 75, 0.5) * this.fatigue(rp);
        if (putback) w = Math.pow(rp.p.a.orb, 2) * (isBig(rp.p) ? 2 : 1);
        if (O.tac.focus === 'star' && rp === O.star) w *= 1.22;
        if (O.tac.focus === 'inside' && isBig(rp.p)) w *= 1.35;
        if (O.tac.focus === 'perimeter' && rp.p.t3 > 0.35) w *= 1.25;
        if (D.tac.dbl && rp === O.star) w *= 0.65;
        w *= 1 + rp.boost * 6;
        return w;
      });
    }

    pickZone(O, D, rp, putback) {
      const p = rp.p;
      if (putback) return U.chance(0.85) ? 'rim' : 'mid';
      let t3 = p.t3 * 1.1;
      if (O.tac.focus === 'perimeter') t3 *= 1.28;
      if (O.tac.focus === 'inside') t3 *= 0.72;
      if (D.tac.def === 'zone') t3 *= 1.15;
      if (this.fastBreak) t3 *= 0.45;
      if (U.chance(U.clamp(t3, 0, 0.9))) return 'three';
      let rimShare = U.clamp(0.6 + (p.a.ins - p.a.mid) * 0.012 + (p.hgt - 79) * 0.025 + (O.tac.focus === 'inside' ? 0.12 : 0), 0.2, 0.93);
      if (this.fastBreak) rimShare = 0.92;
      return U.chance(rimShare) ? 'rim' : 'mid';
    }

    freeThrows(O, shooter, n, rec) {
      const made = [];
      for (let i = 0; i < n; i++) {
        let p = 0.325 + shooter.p.a.ft * 0.0065;
        if (this.q >= 4 && this.clock < 60) p -= 0.02;
        p *= 0.97 + this.fatigue(shooter) * 0.03;
        const m = U.chance(U.clamp(p, 0.3, 0.95));
        shooter.b.fta++;
        if (m) { shooter.b.ftm++; shooter.b.pts++; this.addPts(O.idx, 1); }
        made.push(m);
      }
      rec.acts.push({ type: 'ft', p: shooter.pid, made });
    }

    checkFoulOut(rp, rec) {
      if (rp.b.pf >= 6 && !rp.out) {
        rp.out = true; rp.fouledOut = true;
        rec.acts.push({ type: 'foulout', p: rp.pid });
        this.prepareTargets(this.sides[rp.side]);
      }
    }

    advance(dur, offList, defList, O, D) {
      this.clock -= dur; this.elapsed += dur;
      const m = dur / 60;
      for (const side of this.sides) {
        const paceF = 1 + side.tac.pace * 0.06;
        const legs = 1 + side.legs * 6;
        for (const rp of side.players) {
          if (rp.on) {
            rp.sec += dur; rp.b.sec += dur;
            const press = side.tac.def === 'press' ? 1.38 - (rp.p.a.ath - 70) * 0.006 : 1;
            const load = side.tac.focus === 'star' && rp === side.star ? 1.1 : 1;
            rp.energy -= m * (1.35 + (85 - rp.p.a.sta) * 0.035) * press * paceF * legs * load;
            if (rp.energy < 25) rp.energy = 25;
            // in-game injury
            if (!rp.out && U.chance(0.00009 * dur / 14 * (1 + Math.max(0, 70 - rp.energy) * 0.03 + Math.max(0, 100 - rp.e0) * 0.02))) {
              rp.out = true;
              const g = U.chance(0.6) ? U.ri(1, 5) : U.chance(0.75) ? U.ri(6, 18) : U.ri(19, 55);
              const type = U.pick(['Ankle sprain', 'Knee soreness', 'Hamstring strain', 'Back spasms', 'Calf strain', 'Groin strain', 'Wrist sprain', 'Concussion protocol', 'Foot soreness', 'Hip contusion', 'Shoulder sprain']);
              this.injuries.push({ pid: rp.pid, games: g, type });
              this.prepareTargets(side);
              this.pendingInjury = rp.pid;
              this.deadBall = true;
            }
          } else {
            rp.energy = Math.min(100, rp.energy + m * 4.2);
          }
          rp.boost *= 0.985;
        }
        side.boost *= 0.993; side.defBoost *= 0.993;
        if (side.calm) side.calm *= 0.99;
      }
    }

    checkPeriodEnd(rec) {
      if (this.clock > 0.01) return;
      rec.periodEnd = this.q;
      if (this.q >= 4 && this.score[0] !== this.score[1]) { this.done = true; rec.final = true; return; }
      this.q++;
      this.clock = this.q > 4 ? OTLEN : QLEN;
      for (const s of this.sides) { s.teamFouls = 0; }
      // possession: Q2 & Q3 to team that lost tip, Q4 to tip winner
      if (this.q === 2 || this.q === 3) this.poss = 1 - this.tipWinner;
      else if (this.q === 4) this.poss = this.tipWinner;
      else this.poss = U.chance(0.5) ? 0 : 1;
      // breaks restore energy
      const rest = this.q === 3 ? 30 : 12;
      for (const s of this.sides) for (const rp of s.players) rp.energy = Math.min(100, rp.energy + rest);
      this.deadBall = true;
      if (this.q === 3) { // second-half starters
        for (const s of this.sides) {
          if (!s.autoSubs) continue;
          const st = (s.rot.starters || []).map(id => s.players.find(rp => rp.pid === id && !rp.out)).filter(Boolean);
          if (st.length === 5) { s.players.forEach(rp => rp.on = false); st.forEach(rp => rp.on = true); this.deadBall = false; }
        }
      }
    }

    // ---------- coaching actions ----------
    timeout(sideIdx) {
      const s = this.sides[sideIdx];
      if (s.timeouts <= 0) return false;
      s.timeouts--;
      for (const rp of s.players) rp.energy = Math.min(100, rp.energy + (rp.on ? 7 : 3));
      for (const rp of this.sides[1 - sideIdx].players) rp.energy = Math.min(100, rp.energy + (rp.on ? 7 : 3));
      this.sides[1 - sideIdx].run = 0;
      this.deadBall = true;
      return true;
    }

    aiCoach() {
      // AI timeouts on opponent runs; tactical tweaks late
      for (const s of this.sides) {
        if (s.idx === this.userSide) continue;
        const o = this.sides[1 - s.idx];
        if (o.run >= 9 && s.timeouts > 1 && this.lastScorer === o.idx) {
          if (this.timeout(s.idx)) { s.boost = Math.max(s.boost, 0.012); return { side: s.idx, type: 'timeout', text: `${s.team.abbr} call timeout to stop a ${o.run}-0 run.` }; }
        }
        const trail = this.score[o.idx] - this.score[s.idx];
        if (this.q >= 4 && this.clock < 240 && trail >= 6 && s.tac.def !== 'press') { s.tac.def = 'press'; return { side: s.idx, type: 'tactic', text: `${s.team.abbr} switch to a full-court press.` }; }
        if (this.q >= 4 && trail < 3 && s.tac.def === 'press') { s.tac.def = 'man'; }
      }
      return null;
    }

    // clutch: is a moment due for the user's offence at this possession?
    clutchDue() {
      if (this.userSide < 0 || this.poss !== this.userSide || this.done) return null;
      for (const c of this.clutch) {
        if (c.done) continue;
        if (c.final) return this.q >= 4 && this.clock <= 45 ? c : null;
        if (this.q >= 4 && this.clock < 50) { c.done = true; continue; }
        return this.elapsed >= c.at ? c : null;
      }
      return null;
    }
    // resolve a clutch automatically (instant sims)
    autoClutch() {
      const c = this.clutchDue(); if (!c) return null;
      c.done = true;
      return null; // shots just play out normally in instant sims
    }

    runToEnd() {
      let guard = 0;
      while (!this.done && guard++ < 2000) { this.aiCoach(); this.autoClutch(); this.step(); }
      return this.result();
    }

    boxLines(i) {
      return this.sides[i].players.map(rp => Object.assign({ pid: rp.pid }, rp.b, { sec: Math.round(rp.b.sec) }));
    }

    result() {
      return {
        hs: this.score[0], as: this.score[1], ot: Math.max(0, this.q - 4), q: this.qScores,
        box: [this.boxLines(0), this.boxLines(1)], injuries: this.injuries, leadChanges: this.leadChanges,
        tstats: this.sides.map(s => Object.assign({ tac: Object.assign({}, s.tac), legs: s.legs, chem: s.chem }, s.stats)),
      };
    }
  }

  GameSim.BOX_KEYS = BOX_KEYS;
  GameSim.isShooter = p => p.a.tp >= 74 || (p.a.tp >= 69 && p.t3 >= 0.38);
  // assistant coach: pick a game plan that suits this roster against that opponent
  GameSim.suggestTactics = function (own, opp, rot) {
    const top = (list, r) => list.filter(p => !p.inj || p.inj.games <= 0).sort((a, b) => ((r && r.minutes[b.id]) || b.ovr / 3) - ((r && r.minutes[a.id]) || a.ovr / 3)).slice(0, 8);
    const me = top(own, rot), op = top(opp);
    if (me.length < 5 || op.length < 5) return { pace: 0, focus: 'balanced', def: 'man', dbl: false, why: [] };
    const avg = (l, f) => l.reduce((s, p) => s + f(p), 0) / l.length;
    const why = [];
    const sh = me.filter(GameSim.isShooter).length, osh = op.filter(GameSim.isShooter).length;
    const ath = avg(me, p => p.a.ath), hnd = avg(op, p => p.a.hnd), otp = avg(op, p => p.a.tp);
    const byO = me.slice().sort((a, b) => b.ovr - a.ovr), oO = op.slice().sort((a, b) => b.ovr - a.ovr);
    const bigs = me.filter(p => (p.pos === 'C' || p.pos === 'PF') && p.a.ins >= 72).length;
    const oRim = Math.max(...op.slice(0, 6).map(p => p.a.id + p.a.blk)) / 2;
    const depth = byO[7] ? byO[7].ovr : 60;
    let focus = 'balanced';
    if (sh >= 6) { focus = 'perimeter'; why.push(sh + ' shooters in the rotation'); }
    else if (byO[0].ovr - byO[2].ovr >= 13 && byO[0].usg >= 31) { focus = 'star'; why.push(byO[0].name + ' is the clear first option'); }
    else if (bigs >= 2 && oRim < 64 && sh <= 3) { focus = 'inside'; why.push('their rim protection is weak'); }
    let def = 'man';
    if (otp < 62 && osh <= 2) { def = 'zone'; why.push('they lack shooting, so pack the paint'); }
    else if (ath >= 77 && depth >= 70 && hnd < 63) { def = 'press'; why.push('athletic, deep roster against loose handles'); }
    const dbl = oO[0].ovr - oO[1].ovr >= 9 && oO[0].ovr >= 88 && osh <= 2;
    if (dbl) why.push('double ' + oO[0].name + ': their shooters can\'t punish it');
    let pace = 0;
    if (ath >= 78 && depth >= 72) { pace = 1; why.push('push the pace with athletes'); }
    else if (ath < 69 || avg(me, p => p.age) >= 31) { pace = -1; why.push('slow it down to save legs'); }
    return { pace, focus, def, dbl, why };
  };
  GameSim.QLEN = QLEN;
  root.GameSim = GameSim;
  if (typeof module !== 'undefined') module.exports = GameSim;
})(typeof window !== 'undefined' ? window : global);
