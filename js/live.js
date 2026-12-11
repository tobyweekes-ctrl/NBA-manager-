// ---------- Live match: animated court, timelapse, coaching popups, timeouts, clutch shots ----------
const Live = (() => {
  const { ACT, CHG } = UI;
  const esc = U.esc;
  let S = null;
  const W = 940, H = 500, SC = 10; // 10px per foot
  const DPR = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  // idle 'breathing' movement so players never look frozen between possessions
  const sway = (a, now) => a.tx == null && S && !S.paused ? [Math.sin(now / 620 + a.pid * 1.7) * 2.6, Math.cos(now / 830 + a.pid * 0.9) * 1.8] : [0, 0];

  // ---------- setup ----------
  function start(gm) {
    const sim = L.makeSim(gm, { live: true });
    const G = L.G;
    const home = L.team(gm.h), away = L.team(gm.a);
    const colors = [home.color, away.color];
    if (colorDist(home.color, away.color) < 90) colors[1] = away.alt === '#ffffff' ? '#e8e8e8' : away.alt;
    const spd = G.settings.liveSpeed || '2';
    S = {
      gm, sim, user: sim.userSide, teams: [home, away], colors, speed: spd === 'hl' ? 2 : +spd, highlights: spd === 'hl', timelapse: false,
      paused: false, actors: {}, ball: { x: 47, y: 25, h: 0 }, holder: null, flight: null, floats: [], feed: [],
      clockFrom: sim.clock, clockTo: sim.clock, clockT0: 0, clockDur: 1, pendingTimeout: false, prompts: 0, lastPrompt: -999,
      talkedBreak: false, ended: false, tab: 'feed', raf: null, resume: null, popResolve: null,
    };
    buildDOM();
    placeInitial();
    S.raf = requestAnimationFrame(frame);
    document.addEventListener('keydown', onKey);
    loop();
  }
  function colorDist(a, b) {
    const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const [x, y] = [p(a), p(b)]; return Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2);
  }
  function textOn(hex) { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return (c[0] * 299 + c[1] * 587 + c[2] * 114) / 1000 > 150 ? '#111' : '#fff'; }

  function buildDOM() {
    const root = document.getElementById('live-root');
    root.innerHTML = `<div class="live" id="live">
      <div class="lv-score" id="lv-score"></div>
      <div class="lv-main">
        <div class="lv-left" id="lv-left"></div>
        <div class="lv-center"><canvas id="lv-canvas" width="${W * DPR}" height="${H * DPR}" style="width:${W}px"></canvas><div class="lv-banner" id="lv-banner"></div><div class="lv-pop" id="lv-pop"></div></div>
        <div class="lv-right"><div class="tabs sm"><a data-act="lvTab" data-t="feed" class="on">Commentary</a><a data-act="lvTab" data-t="box">Box score</a></div><div id="lv-feed" class="lv-feed"></div></div>
      </div>
      <div class="lv-controls" id="lv-controls"></div></div>`;
    document.body.classList.add('live-on');
    S.cv = document.getElementById('lv-canvas'); S.ctx = S.cv.getContext('2d');
    renderControls(); renderScore(); renderLineups();
  }
  function close() {
    cancelAnimationFrame(S.raf);
    document.removeEventListener('keydown', onKey);
    document.getElementById('live-root').innerHTML = '';
    document.body.classList.remove('live-on');
    S = null;
  }

  // ---------- helpers ----------
  const P = id => L.P(id);
  const sideOf = pid => S.sim.sides[0].players.some(rp => rp.pid === pid) ? 0 : 1;
  const rpOf = pid => S.sim.sides[sideOf(pid)].players.find(rp => rp.pid === pid);
  const nm = pid => { const p = P(pid); return p ? (p.last || p.name) : '?'; };
  const dirOf = (side, q) => ((side === 0) === (q <= 2)) ? 1 : -1;
  const basketX = dir => dir > 0 ? 88.75 : 5.25;
  const mirror = (x, dir) => dir > 0 ? x : 94 - x;
  const T = ms => ms / S.speed;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function wait(ms) {
    const end = performance.now() + ms;
    while (performance.now() < end) { if (S.paused) { await new Promise(r => S.resume = r); } await sleep(Math.min(40, Math.max(0, end - performance.now()))); }
  }
  function margin() { const sc = S.sim.score; return sc[S.user] - sc[1 - S.user]; }
  function stamp() { const s = S.sim; return `${s.q > 4 ? 'OT' + (s.q - 4) : 'Q' + s.q} ${U.clockStr(s.clock)}`; }

  // ---------- actors & animation ----------
  function placeInitial() {
    for (const side of [0, 1]) S.sim.on(side).forEach((rp, i) => {
      S.actors[rp.pid] = { pid: rp.pid, side, x: 47 + (side ? 4 : -4) + (i - 2) * 0.5, y: 10 + i * 7.5, tx: null };
    });
    S.ball = { x: 47, y: 25, h: 0 };
  }
  function syncLineups(rec) {
    const want = new Set([...rec.lineups[0], ...rec.lineups[1]]);
    for (const id of Object.keys(S.actors)) if (!want.has(+id)) { const a = S.actors[id]; a.leaving = true; moveTo(+id, 47 + (a.side ? 6 : -6), -3, T(700)); setTimeout(() => { if (S && S.actors[id] && S.actors[id].leaving) delete S.actors[id]; }, T(750)); }
    for (const side of [0, 1]) rec.lineups[side].forEach(pid => { if (!S.actors[pid] || S.actors[pid].leaving) S.actors[pid] = { pid, side, x: 47 + (side ? 3 : -3), y: -2 }; });
  }
  function moveTo(pid, x, y, dur) {
    const a = S.actors[pid]; if (!a) return;
    a.fx = a.x; a.fy = a.y; a.tx = x; a.ty = y; a.t0 = performance.now(); a.dur = Math.max(1, dur);
  }
  function snapAll() { for (const a of Object.values(S.actors)) if (a.tx != null) { a.x = a.tx; a.y = a.ty; a.tx = null; } }
  function ballTo(x, y, dur, arc, toHolder) {
    S.flight = { fx: S.ball.x, fy: S.ball.y, tx: x, ty: y, t0: performance.now(), dur: Math.max(1, dur), arc: arc || 0, toHolder };
    S.holder = null;
  }
  function float(text, x, y, color, big) { S.floats.push({ text, x, y, color: color || '#fff', t0: performance.now(), big }); }
  const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  function frame(now) {
    if (!S) return;
    for (const a of Object.values(S.actors)) {
      if (a.tx == null) continue;
      const t = Math.min(1, (now - a.t0) / a.dur), e = ease(t);
      a.x = U.lerp(a.fx, a.tx, e); a.y = U.lerp(a.fy, a.ty, e);
      if (t >= 1) { a.x = a.tx; a.y = a.ty; a.tx = null; }
    }
    if (S.flight) {
      const f = S.flight, t = Math.min(1, (now - f.t0) / f.dur);
      S.ball.x = U.lerp(f.fx, f.tx, t); S.ball.y = U.lerp(f.fy, f.ty, t); S.ball.h = f.arc * Math.sin(Math.PI * t);
      if (t >= 1) { S.flight = null; S.ball.h = 0; if (f.toHolder != null) S.holder = f.toHolder; }
    } else if (S.holder != null && S.actors[S.holder]) {
      const a = S.actors[S.holder]; S.ball.x = a.x + 0.9; S.ball.y = a.y + 0.6; S.ball.h = 0;
    }
    // clock
    const ct = Math.min(1, (now - S.clockT0) / S.clockDur);
    S.dispClock = U.lerp(S.clockFrom, S.clockTo, ct);
    draw(now);
    const ck = document.getElementById('lv-clock'); if (ck) ck.textContent = U.clockStr(S.dispClock);
    S.raf = requestAnimationFrame(frame);
  }

  function draw(now) {
    const c = S.ctx;
    c.save();
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    // floor
    const grd = c.createLinearGradient(0, 0, W, 0); grd.addColorStop(0, '#c98d55'); grd.addColorStop(0.5, '#d9a066'); grd.addColorStop(1, '#c98d55');
    c.fillStyle = grd; c.fillRect(0, 0, W, H);
    c.globalAlpha = 0.08; c.strokeStyle = '#6b3f1d'; for (let x = 0; x < W; x += 18) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); } c.globalAlpha = 1;
    const home = S.teams[0];
    // paint
    c.fillStyle = home.color; c.globalAlpha = 0.55;
    c.fillRect(0, 17 * SC, 19 * SC, 16 * SC); c.fillRect(W - 19 * SC, 17 * SC, 19 * SC, 16 * SC); c.globalAlpha = 1;
    c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = 2.5;
    c.strokeRect(1, 1, W - 2, H - 2);
    c.beginPath(); c.moveTo(W / 2, 0); c.lineTo(W / 2, H); c.stroke();
    c.beginPath(); c.arc(W / 2, H / 2, 6 * SC, 0, Math.PI * 2); c.stroke();
    c.fillStyle = home.color; c.beginPath(); c.arc(W / 2, H / 2, 6 * SC - 2, 0, Math.PI * 2); c.fill();
    c.fillStyle = textOn(home.color); c.font = 'bold 30px Inter, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(home.abbr, W / 2, H / 2);
    for (const side of [0, 1]) {
      const bx = side ? W - 5.25 * SC : 5.25 * SC, dir = side ? -1 : 1;
      const base = side ? W : 0;
      c.strokeRect(side ? W - 19 * SC : 0, 17 * SC, 19 * SC, 16 * SC);
      c.beginPath(); c.arc(side ? W - 19 * SC : 19 * SC, H / 2, 6 * SC, 0, Math.PI * 2); c.stroke();
      // three point line
      c.beginPath(); c.moveTo(base, 3 * SC); c.lineTo(base + dir * 14 * SC, 3 * SC);
      const ang = Math.asin(22 / 23.75);
      if (side === 0) c.arc(bx, H / 2, 23.75 * SC, -ang, ang); else c.arc(bx, H / 2, 23.75 * SC, Math.PI - ang, Math.PI + ang, false);
      c.moveTo(base + dir * 14 * SC, 47 * SC); c.lineTo(base, 47 * SC);
      c.stroke();
      c.beginPath(); c.arc(bx, H / 2, 4 * SC, side ? Math.PI / 2 : -Math.PI / 2, side ? -Math.PI / 2 : Math.PI / 2, side === 1 ? false : false); c.stroke();
      // backboard & rim
      c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.moveTo(side ? W - 4 * SC : 4 * SC, 22 * SC); c.lineTo(side ? W - 4 * SC : 4 * SC, 28 * SC); c.stroke();
      c.strokeStyle = '#ff6d00'; c.lineWidth = 3; c.beginPath(); c.arc(bx, H / 2, 0.85 * SC, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = 2.5;
    }
    // players
    const acts = Object.values(S.actors).sort((a, b) => a.y - b.y);
    for (const a of acts) {
      const sw = sway(a, now), x = a.x * SC + sw[0], y = a.y * SC + sw[1], col = S.colors[a.side];
      const p = P(a.pid);
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.ellipse(x + 2, y + 4, 13, 7, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = col; c.beginPath(); c.arc(x, y, 13, 0, Math.PI * 2); c.fill();
      c.lineWidth = a.pid === S.holder ? 4 : 2; c.strokeStyle = a.pid === S.holder ? '#fff' : (a.side === S.user ? '#ffe082' : 'rgba(0,0,0,0.5)'); c.stroke();
      c.fillStyle = textOn(col); c.font = 'bold 12px Inter, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(p && p.jersey !== '' ? p.jersey : '', x, y + 1);
      c.font = '600 11px Inter, system-ui, sans-serif'; c.fillStyle = 'rgba(0,0,0,0.75)'; c.fillText(nm(a.pid), x + 1, y + 25); c.fillStyle = '#fff'; c.fillText(nm(a.pid), x, y + 24);
    }
    // ball
    const hs = S.holder != null && !S.flight && S.actors[S.holder] ? sway(S.actors[S.holder], now) : [0, 0];
    const bxp = S.ball.x * SC + hs[0], byp = S.ball.y * SC - S.ball.h * SC + hs[1];
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(S.ball.x * SC, S.ball.y * SC + 3, 6, 3, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ff7a1a'; c.beginPath(); c.arc(bxp, byp, 6 + S.ball.h * 0.25, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#5a2a00'; c.lineWidth = 1.2; c.stroke();
    // floats
    S.floats = S.floats.filter(f => now - f.t0 < 1400);
    for (const f of S.floats) {
      const t = (now - f.t0) / 1400;
      c.globalAlpha = 1 - t; c.font = `900 ${f.big ? 34 : 20}px Inter, system-ui, sans-serif`; c.textAlign = 'center';
      c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,0.7)'; c.strokeText(f.text, f.x * SC, f.y * SC - t * 30);
      c.fillStyle = f.color; c.fillText(f.text, f.x * SC, f.y * SC - t * 30); c.globalAlpha = 1;
    }
    c.restore();
  }

  // ---------- possession animation ----------
  function formation(ids, dir) {
    const sorted = ids.slice().sort((a, b) => U.posOrder[P(a).pos] - U.posOrder[P(b).pos]);
    const spots = [[67, 25], [73, 41], [74, 9], [86, 45], [83, 19]];
    const out = {};
    sorted.forEach((id, i) => { const [x, y] = spots[i] || [70, 25]; out[id] = [mirror(x + U.r(-2, 2), dir), y + U.r(-2, 2)]; });
    return out;
  }
  function guardSpots(offSpots, defIds, offIds, dir) {
    const bx = basketX(dir);
    const so = offIds.slice().sort((a, b) => U.posOrder[P(a).pos] - U.posOrder[P(b).pos]);
    const sd = defIds.slice().sort((a, b) => U.posOrder[P(a).pos] - U.posOrder[P(b).pos]);
    const out = {};
    sd.forEach((id, i) => { const o = offSpots[so[i]]; if (!o) return; out[id] = [o[0] + (bx - o[0]) * 0.28, o[1] + (25 - o[1]) * 0.28]; });
    return out;
  }
  function shotSpot(zone, dir) {
    const bx = basketX(dir);
    if (zone === 'rim') return [bx - dir * U.r(1.5, 4), 25 + U.r(-3.5, 3.5)];
    if (zone === 'mid') { const th = U.r(-1.2, 1.2), r = U.r(12, 17); return [bx - dir * Math.cos(th) * r, 25 + Math.sin(th) * r]; }
    if (U.chance(0.22)) return [bx - dir * U.r(1, 5), U.chance(0.5) ? 3.2 : 46.8];
    const th = U.r(-1.1, 1.1), r = 25; return [bx - dir * Math.cos(th) * r, 25 + Math.sin(th) * r];
  }

  function isHighlight(rec) {
    if (rec.acts.some(a => a.clutch)) return true;
    const s = S.sim;
    if (rec.q >= 4 && rec.clock0 < 150 && Math.abs(rec.score1[0] - rec.score1[1]) <= 8) return true;
    return rec.acts.some(a => (a.type === 'shot' && (a.blk || (a.made && (a.zone === 'three' || (a.zone === 'rim' && P(a.p).a.ath >= 82)))) || (a.type === 'to' && a.stl)));
  }

  async function animate(rec) {
    const instant = S.timelapse || (S.highlights && !isHighlight(rec));
    const off = rec.off, dir = dirOf(off, rec.q), bx = basketX(dir);
    syncLineups(rec);
    const offIds = rec.lineups[off], defIds = rec.lineups[1 - off];
    const spots = formation(offIds, dir), gs = guardSpots(spots, defIds, offIds, dir);
    // clock animation
    const totalMs = instant ? 1 : T(900) + rec.acts.length * T(650);
    S.clockFrom = rec.clock0; S.clockTo = rec.clock1; S.clockT0 = performance.now(); S.clockDur = totalMs;
    const lines = describe(rec);
    if (instant) {
      offIds.forEach(id => moveTo(id, spots[id][0], spots[id][1], 1)); defIds.forEach(id => gs[id] && moveTo(id, gs[id][0], gs[id][1], 1));
      snapAll(); S.holder = rec.handler;
      lines.forEach(l => pushFeed(l));
      renderScore(); renderLineups();
      await wait(S.timelapse ? 15 : 45);
      return;
    }
    S.holder = rec.handler;
    offIds.forEach(id => moveTo(id, spots[id][0], spots[id][1], T(900)));
    defIds.forEach(id => gs[id] && moveTo(id, gs[id][0], gs[id][1], T(900)));
    await wait(T(950));
    let li = 0;
    const say = () => { if (li < lines.length) pushFeed(lines[li++]); };
    for (const a of rec.acts) {
      const A = S.actors;
      if (a.type === 'pass') {
        if (!A[a.to]) continue;
        // receiver cuts a little
        const r = A[a.to]; moveTo(a.to, r.x + U.r(-3, 3), r.y + U.r(-3, 3), T(350));
        ballTo(r.x, r.y, T(380), 1.2, a.to);
        await wait(T(420));
      } else if (a.type === 'shot') {
        const [sx, sy] = a.putback ? [bx - dir * 3, 25 + U.r(-3, 3)] : shotSpot(a.zone, dir);
        moveTo(a.p, sx, sy, T(320));
        const dfd = defIds.find(id => id === a.def) || defIds[0];
        if (A[dfd]) moveTo(dfd, sx + (bx - sx) * 0.12, sy + (25 - sy) * 0.12, T(320));
        S.holder = a.p; await wait(T(340));
        say();
        if (a.blk) {
          ballTo(sx + (bx - sx) * 0.3, sy + U.r(-4, 4), T(260), 1.5); await wait(T(260));
          float('BLOCKED!', sx, sy - 2, '#ff5252', true); ballTo(sx - dir * 6, sy + U.r(-8, 8), T(350), 1); await wait(T(380));
        } else {
          ballTo(bx, 25, T(a.zone === 'three' ? 620 : 480), a.zone === 'rim' ? 2.5 : 5);
          await wait(T(a.zone === 'three' ? 640 : 500));
          if (a.made) { float(a.clutch ? 'CLUTCH! +' + a.pts : '+' + a.pts, bx - dir * 4, 21, a.clutch ? '#ffd54f' : '#fff', a.zone === 'three' || a.clutch); renderScore(); }
          else { float('MISS', bx - dir * 4, 21, '#ddd'); ballTo(bx - dir * U.r(3, 8), 25 + U.r(-7, 7), T(250), 1.2); await wait(T(260)); }
          if (a.foul) float('AND-1? FOUL', sx, sy - 3, '#ffeb3b');
        }
      } else if (a.type === 'reb') {
        const r = A[a.p]; if (r) { moveTo(a.p, S.ball.x, S.ball.y, T(260)); await wait(T(270)); S.holder = a.p; if (a.off) float('OFF. REB', S.ball.x, S.ball.y - 2, '#80deea'); }
        say();
      } else if (a.type === 'ft') {
        S.holder = a.p; moveTo(a.p, bx - dir * 15, 25, T(400));
        const lane = [...offIds, ...defIds].filter(id => id !== a.p);
        lane.forEach((id, i) => moveTo(id, bx - dir * (7 + (i % 4) * 2.5), i % 2 ? 16.5 : 33.5, T(400)));
        await wait(T(450)); say();
        for (const m of a.made) { ballTo(bx, 25, T(380), 3); await wait(T(400)); float(m ? '+1' : 'MISS', bx - dir * 4, 21, m ? '#fff' : '#ddd'); renderScore(); S.holder = a.p; await wait(T(150)); }
      } else if (a.type === 'to') {
        say();
        if (a.stl && A[a.stl]) { const s = A[a.stl]; ballTo(s.x, s.y, T(220), 0.5, a.stl); float('STEAL!', s.x, s.y - 2, '#69f0ae', true); await wait(T(300)); moveTo(a.stl, 47 - dir * 10, s.y, T(400)); await wait(T(300)); }
        else { float('TURNOVER', S.ball.x, S.ball.y - 2, '#ff8a80'); await wait(T(400)); }
      } else if (a.type === 'foul') {
        say(); if (A[a.p]) float('FOUL', A[a.p].x, A[a.p].y - 2, '#ffeb3b'); await wait(T(350));
      } else { say(); }
    }
    while (li < lines.length) say();
    renderScore(); renderLineups();
    await wait(T(250));
  }

  // ---------- commentary ----------
  function describe(rec) {
    const out = [];
    const ts = `${rec.q > 4 ? 'OT' + (rec.q - 4) : 'Q' + rec.q} ${U.clockStr(rec.clock0)}`;
    const L1 = (t, side, cls) => out.push({ ts, t, side, cls });
    for (const sb of rec.subs) if (sb.side === S.user || S.speed <= 2) L1(`🔄 ${S.teams[sb.side].abbr}: ${nm(sb.in)} checks in${sb.out ? ' for ' + nm(sb.out) : ''}`, sb.side, 'sub');
    for (const a of rec.acts) {
      const side = a.type === 'reb' && !a.off ? 1 - rec.off : a.type === 'foul' ? 1 - rec.off : rec.off;
      if (a.type === 'shot') {
        const n = nm(a.p), ast = a.ast ? ` (assist: ${nm(a.ast)})` : '';
        if (a.blk) L1(`🚫 ${nm(a.blk)} SWATS ${n}'s ${a.zone === 'three' ? 'three' : 'shot'}!`, 1 - rec.off, 'hl');
        else if (a.made) {
          const t = a.zone === 'three' ? U.pick([`${n} drills the three!`, `${n} — BANG from deep!`, `${n} buries it from downtown`, `Splash! ${n} hits the triple`])
            : a.zone === 'mid' ? U.pick([`${n} hits the pull-up jumper`, `${n} with the smooth mid-range J`, `${n} fades away... got it`])
              : a.putback ? `${n} with the putback!` : P(a.p).a.ath >= 82 && U.chance(0.5) ? U.pick([`${n} THROWS IT DOWN!`, `${n} with a thunderous dunk!`]) : U.pick([`${n} finishes at the rim`, `${n} lays it in`, `${n} scoops it home`]);
          L1((a.clutch ? '⭐ CLUTCH — ' : '') + t + (a.foul ? ' — AND ONE!' : '') + ast, rec.off, a.clutch || a.zone === 'three' ? 'hl' : 'score');
        } else {
          L1((a.clutch ? '⭐ CLUTCH — ' : '') + (a.foul ? `${n} is fouled on the ${a.zone === 'three' ? 'three' : 'drive'}` : a.zone === 'three' ? `${n} misses from three` : a.zone === 'mid' ? `${n} misses the jumper` : `${n} can't finish inside`), rec.off, a.clutch ? 'hl' : '');
        }
      } else if (a.type === 'ft') {
        const m = a.made.filter(Boolean).length;
        L1(`${nm(a.p)} makes ${m} of ${a.made.length} free throws`, rec.off, m ? 'score' : '');
      } else if (a.type === 'reb') { if (a.off) L1(`Offensive rebound — ${nm(a.p)}`, rec.off); else if (S.speed <= 1) L1(`${nm(a.p)} grabs the board`, 1 - rec.off); }
      else if (a.type === 'to') L1(a.stl ? `🖐 ${nm(a.stl)} picks off ${nm(a.p)}!` : `Turnover — ${nm(a.p)}`, a.stl ? 1 - rec.off : rec.off, a.stl ? 'hl' : '');
      else if (a.type === 'foul') L1(a.intentional ? `${nm(a.p)} fouls on purpose to stop the clock` : `Foul on ${nm(a.p)} (${rpOf(a.p).b.pf})`, 1 - rec.off);
      else if (a.type === 'foulout') L1(`❌ ${nm(a.p)} has FOULED OUT!`, sideOf(a.p), 'bad');
    }
    if (rec.periodEnd) L1(rec.final ? `FINAL: ${S.teams[1].abbr} ${S.sim.score[1]} — ${S.teams[0].abbr} ${S.sim.score[0]}` : `End of ${rec.periodEnd > 4 ? 'OT' : 'Q' + rec.periodEnd}: ${S.teams[1].abbr} ${S.sim.score[1]} — ${S.teams[0].abbr} ${S.sim.score[0]}`, -1, 'period');
    return out;
  }
  function pushFeed(l) {
    S.feed.unshift(l);
    if (S.feed.length > 250) S.feed.length = 250;
    if (S.tab !== 'feed') return;
    const el = document.getElementById('lv-feed'); if (!el) return;
    const d = document.createElement('div');
    d.className = 'fl ' + (l.cls || '');
    if (l.side >= 0) d.style.borderLeftColor = S.colors[l.side];
    d.innerHTML = `<span>${l.ts}</span>${esc(l.t)}`;
    el.prepend(d);
    while (el.children.length > 120) el.lastChild.remove();
  }
  function banner(text, ms) {
    const el = document.getElementById('lv-banner'); if (!el) return;
    el.textContent = text; el.classList.add('on');
    clearTimeout(S.bannerT); S.bannerT = setTimeout(() => el && el.classList.remove('on'), ms || 1800);
  }

  // ---------- panels ----------
  function renderScore() {
    if (!S) return;
    const s = S.sim, el = document.getElementById('lv-score'); if (!el) return;
    const team = i => {
      const t = S.teams[i], sd = s.sides[i];
      return `<div class="lvs-team ${i === S.user ? 'me' : ''}" style="--tc:${S.colors[i]}">${UI.logo(t, 46)}<div><b>${esc(t.name)}</b><div class="tos">${'●'.repeat(sd.timeouts)}${'○'.repeat(Math.max(0, 7 - sd.timeouts))} <small>Fouls ${sd.teamFouls}${sd.teamFouls >= 5 ? ' BONUS' : ''}</small></div></div><div class="lvs-pts">${s.score[i]}</div></div>`;
    };
    el.innerHTML = `${team(1)}<div class="lvs-mid"><div class="lvs-q">${s.done ? 'FINAL' : s.q > 4 ? 'OT' + (s.q - 4) : 'Q' + s.q}</div><div class="lvs-clock" id="lv-clock">${U.clockStr(S.dispClock != null ? S.dispClock : s.clock)}</div><div class="lvs-qs">${[0, 1].map(i => s.qScores[i].map(x => x || 0).join(' · ')).reverse().join('<br>')}</div></div>${team(0)}`;
  }
  function renderLineups() {
    if (!S) return;
    const el = document.getElementById('lv-left'); if (!el) return;
    const s = S.sim;
    const block = i => {
      const sd = s.sides[i], t = S.teams[i];
      const on = sd.players.filter(rp => rp.on), bench = sd.players.filter(rp => !rp.on);
      const row = rp => `<div class="lp ${rp.on ? 'on' : ''} ${rp.out ? 'out' : ''}" ${i === S.user ? `data-act="lvPick" data-id="${rp.pid}"` : ''}><span class="lp-n" style="background:${S.colors[i]};color:${textOn(S.colors[i])}">${esc(P(rp.pid).jersey || '')}</span><span class="lp-name">${esc(nm(rp.pid))}</span><span class="lp-st">${rp.b.pts}p ${rp.b.orb + rp.b.drb}r ${rp.b.ast}a${rp.b.pf ? ' <i class="pf' + (rp.b.pf >= 4 ? ' hot' : '') + '">' + rp.b.pf + 'F</i>' : ''}</span><span class="en"><i style="width:${rp.energy}%;background:${rp.energy > 70 ? '#4caf50' : rp.energy > 50 ? '#ffb300' : '#e53935'}"></i></span></div>`;
      return `<div class="lv-team"><h4 style="border-color:${S.colors[i]}">${esc(t.abbr)} ${i === S.user ? '(You)' : ''} · ${sd.tac.def === 'zone' ? 'Zone' : sd.tac.def === 'press' ? 'Press' : 'Man'}</h4>${on.map(row).join('')}${i === S.user ? `<div class="lv-bench">Bench</div>${bench.map(row).join('')}` : ''}</div>`;
    };
    el.innerHTML = block(S.user) + block(1 - S.user);
    if (S.tab === 'box') renderBox();
  }
  function renderBox() {
    const el = document.getElementById('lv-feed'); if (!el) return;
    el.innerHTML = [S.user, 1 - S.user].map(i => `<h4>${esc(S.teams[i].abbr)}</h4><table class="tbl box sm"><tr><th>Player</th><th>MIN</th><th>PTS</th><th>FG</th><th>3P</th><th>REB</th><th>AST</th><th>+/-</th></tr>${S.sim.sides[i].players.filter(rp => rp.b.sec > 0).sort((a, b) => b.b.pts - a.b.pts).map(rp => `<tr><td>${esc(nm(rp.pid))}</td><td>${Math.round(rp.b.sec / 60)}</td><td>${rp.b.pts}</td><td>${rp.b.fgm}-${rp.b.fga}</td><td>${rp.b.tpm}-${rp.b.tpa}</td><td>${rp.b.orb + rp.b.drb}</td><td>${rp.b.ast}</td><td>${rp.b.pm}</td></tr>`).join('')}</table>`).join('');
  }
  ACT.lvTab = (d, el) => {
    S.tab = d.t; document.querySelectorAll('.lv-right .tabs a').forEach(a => a.classList.toggle('on', a.dataset.t === d.t));
    if (d.t === 'box') renderBox(); else { const f = document.getElementById('lv-feed'); f.innerHTML = ''; S.feed.slice(0, 120).reverse().forEach(l => pushFeed0(l)); }
  };
  function pushFeed0(l) { const el = document.getElementById('lv-feed'); const d = document.createElement('div'); d.className = 'fl ' + (l.cls || ''); if (l.side >= 0) d.style.borderLeftColor = S.colors[l.side]; d.innerHTML = `<span>${l.ts}</span>${esc(l.t)}`; el.prepend(d); }

  function renderControls() {
    const el = document.getElementById('lv-controls'); if (!el || !S) return;
    const sd = S.sim.sides[S.user];
    const sp = (v, n) => `<button class="btn sm ${!S.highlights && !S.timelapse && S.speed === v ? 'on' : ''}" data-act="lvSpeed" data-v="${v}">${n}</button>`;
    el.innerHTML = `<button class="btn" data-act="lvPause">${S.paused ? '▶ Resume' : '⏸ Pause'}</button>
      <div class="seg">${sp(1, '1×')}${sp(2, '2×')}${sp(4, '4×')}<button class="btn sm ${S.highlights ? 'on' : ''}" data-act="lvSpeed" data-v="hl">Highlights</button><button class="btn sm ${S.timelapse ? 'on' : ''}" data-act="lvSpeed" data-v="tl">⏩ Timelapse</button></div>
      <button class="btn warn" data-act="lvTimeout" ${sd.timeouts <= 0 || S.sim.done ? 'disabled' : ''}>⏱ Timeout (${sd.timeouts})${S.pendingTimeout ? ' — at next dead ball' : ''}</button>
      <button class="btn" data-act="lvTactics">📋 Tactics</button><button class="btn" data-act="lvSubs">🔄 Subs</button>
      <label class="switch"><input type="checkbox" data-chg="lvAuto" ${sd.autoSubs ? 'checked' : ''}> Auto-subs</label>
      <button class="btn ghost" data-act="lvSimEnd">Sim to end</button>`;
  }
  ACT.lvPause = () => { S.paused = !S.paused; if (!S.paused && S.resume) { S.resume(); S.resume = null; } renderControls(); };
  ACT.lvSpeed = d => {
    S.timelapse = d.v === 'tl'; S.highlights = d.v === 'hl';
    if (!S.timelapse && !S.highlights) S.speed = +d.v; else S.speed = 2;
    renderControls();
  };
  ACT.lvTimeout = () => { if (S.sim.sides[S.user].timeouts > 0) { S.pendingTimeout = true; renderControls(); banner('Timeout called — at the next dead ball', 1200); } };
  CHG.lvAuto = el => { S.sim.sides[S.user].autoSubs = el.checked; };
  ACT.lvTactics = async () => {
    if (S.popResolve) return;
    const was = S.paused; S.paused = true; await popup(tacticsHtml() + `<div class="btnrow"><button class="btn primary" data-act="lvPopDone">Done</button></div>`); S.paused = was; if (!was && S.resume) { S.resume(); S.resume = null; } renderControls(); };
  ACT.lvSubs = async () => {
    if (S.popResolve) { if (S.popKind === 'talk') S.popResolve('subs'); return; }
    const was = S.paused; S.paused = true; await popup(subsHtml(), null, 'subs'); S.paused = was; if (!was && S.resume) { S.resume(); S.resume = null; } renderLineups(); };
  ACT.lvSimEnd = async () => { if (await UI.ask('Simulate the rest of the game instantly? Remaining clutch moments will be auto-resolved.', 'Sim to end')) { S.simEnd = true; S.timelapse = true; S.paused = false; if (S.resume) { S.resume(); S.resume = null; } } };
  ACT.lvPick = d => { ACT.lvSubs(); };

  function onKey(e) {
    if (!S) return;
    if (S.meter && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); releaseShot(); return; }
    if (e.code === 'Space' && !S.popResolve) { e.preventDefault(); ACT.lvPause(); }
  }

  // ---------- generic popup ----------
  function popup(html, onShow, cls) {
    return new Promise(res => {
      const el = document.getElementById('lv-pop');
      el.className = 'lv-pop on ' + (cls || ''); el.innerHTML = `<div class="lvp">${html}</div>`;
      S.popKind = cls || '';
      S.popResolve = v => { el.className = 'lv-pop'; el.innerHTML = ''; S.popResolve = null; res(v); };
      if (onShow) onShow(el);
    });
  }
  ACT.lvPopDone = d => { if (S && S.popResolve) S.popResolve(d.v); };

  function tacticsHtml() {
    const tac = S.sim.sides[S.user].tac;
    const b = (k, v, n) => `<button class="btn sm ${String(tac[k]) === String(v) ? 'on' : ''}" data-act="lvTac" data-k="${k}" data-v="${v}">${n}</button>`;
    return `<h3>📋 Tactics</h3><div class="tacgrid">
      <div><b>Pace</b><div class="seg">${b('pace', -2, 'Grind')}${b('pace', -1, 'Slow')}${b('pace', 0, 'Normal')}${b('pace', 1, 'Fast')}${b('pace', 2, 'Run & gun')}</div></div>
      <div><b>Offense</b><div class="seg">${b('focus', 'balanced', 'Balanced')}${b('focus', 'inside', 'Inside')}${b('focus', 'perimeter', 'Threes')}${b('focus', 'star', 'Feed ' + esc(nm(S.sim.sides[S.user].star.pid)))}</div></div>
      <div><b>Defense</b><div class="seg">${b('def', 'man', 'Man')}${b('def', 'zone', 'Zone')}${b('def', 'press', 'Press')}</div></div>
      <div><b>Double-team ${esc(nm(S.sim.sides[1 - S.user].star.pid))}</b><div class="seg">${b('dbl', 'true', 'Yes')}${b('dbl', 'false', 'No')}</div></div></div>${scoutHtml()}`;
  }
  // live read of the matchup so tactical calls are informed
  function scoutHtml() {
    const me = S.sim.sides[S.user], op = S.sim.sides[1 - S.user];
    const mp = S.sim.profile(S.sim.on(me.idx)), pp = S.sim.profile(S.sim.on(op.idx));
    const ot = op.tac, nmDef = { man: 'man-to-man', zone: 'a 2-3 zone', press: 'a full-court press' };
    const plan = GameSim.suggestTactics(me.players.filter(r => !r.out).map(r => r.p), op.players.filter(r => !r.out).map(r => r.p));
    const tips = [];
    tips.push(`Your five has <b>${mp.sh}</b> shooter${mp.sh === 1 ? '' : 's'} (${mp.sh >= 4 ? 'great spacing' : mp.sh <= 1 ? 'cramped: drives will struggle' : 'average spacing'}); theirs has <b>${pp.sh}</b>.`);
    tips.push(`${esc(S.teams[1 - S.user].abbr)} are playing ${nmDef[ot.def]}${ot.dbl ? ', doubling ' + esc(nm(me.star.pid)) : ''}${ot.pace > 0 ? ', pushing the pace' : ot.pace < 0 ? ', slowing it down' : ''}.`);
    if (ot.def === 'zone') tips.push(mp.sh >= 3 ? 'Their zone invites threes, and you have the shooters to punish it.' : 'Get shooters on the floor to break their zone.');
    if (ot.def === 'press') tips.push(mp.hnd >= 68 ? 'Your ball-handlers can beat the press for layups.' : 'Their press is a threat: play your best ball-handlers.');
    if (ot.dbl) tips.push('With the star doubled, his teammates get open looks. Shooters and a passing star punish it.');
    const avgE = Math.round(S.sim.on(me.idx).reduce((s, r) => s + r.energy, 0) / 5);
    if (avgE < 70) tips.push(`Your lineup is tiring (energy ${avgE}). A timeout or subs will help.`);
    if (plan.why.length) tips.push('Assistant suggests: ' + plan.why.map(esc).join('; ') + '.');
    return `<div class="muted small tips">${tips.map(t => '<div>· ' + t + '</div>').join('')}</div>`;
  }
  ACT.lvTac = (d, el) => {
    const tac = S.sim.sides[S.user].tac;
    tac[d.k] = d.k === 'pace' ? +d.v : d.k === 'dbl' ? d.v === 'true' : d.v;
    el.parentElement.querySelectorAll('.btn').forEach(b => b.classList.toggle('on', b === el));
    renderLineups();
  };
  function subsHtml() {
    const sd = S.sim.sides[S.user];
    const row = rp => `<div class="sp ${rp.on ? 'on' : ''} ${rp.out ? 'out' : ''} ${S.subSel === rp.pid ? 'sel' : ''}" data-act="lvSubPick" data-id="${rp.pid}">${UI.ovr(P(rp.pid).ovr)} <b>${esc(P(rp.pid).name)}</b> <small>${P(rp.pid).pos}</small><span>${Math.round(rp.b.sec / 60)}m · ${rp.b.pts}p · ${rp.b.pf}F${rp.out ? (rp.fouledOut ? ' · FOULED OUT' : ' · INJURED') : ''}</span><span class="en"><i style="width:${rp.energy}%;background:${rp.energy > 70 ? '#4caf50' : rp.energy > 50 ? '#ffb300' : '#e53935'}"></i></span></div>`;
    return `<h3>🔄 Substitutions</h3><div class="muted small">Click a player on the floor, then a bench player to swap. Manual subs hold for ~4 game minutes before auto-subs resume (if on).</div>
      <div class="subgrid"><div><h4>On the floor</h4>${sd.players.filter(r => r.on).map(row).join('')}</div><div><h4>Bench</h4>${sd.players.filter(r => !r.on).map(row).join('')}</div></div>
      <div class="btnrow"><button class="btn primary" data-act="lvPopDone">Done</button></div>`;
  }
  ACT.lvSubPick = d => {
    const id = +d.id, sd = S.sim.sides[S.user], rp = sd.players.find(r => r.pid === id);
    if (rp.out) return;
    if (S.subSel == null) S.subSel = id;
    else {
      const a = sd.players.find(r => r.pid === S.subSel);
      if (a === rp) S.subSel = null;
      else if (a.on !== rp.on) {
        const outP = a.on ? a : rp, inP = a.on ? rp : a;
        S.sim.manualSub(S.user, outP.pid, inP.pid);
        pushFeed({ ts: stamp(), t: `🔄 ${S.teams[S.user].abbr}: ${nm(inP.pid)} checks in for ${nm(outP.pid)}`, side: S.user, cls: 'sub' });
        S.subSel = null;
        if (S.actors[outP.pid]) { const ax = S.actors[outP.pid]; S.actors[inP.pid] = { pid: inP.pid, side: S.user, x: ax.x, y: ax.y }; delete S.actors[outP.pid]; }
      } else S.subSel = id;
    }
    document.querySelector('#lv-pop .lvp').innerHTML = subsHtml();
    renderLineups();
  };

  // ---------- team talks ----------
  const TALKS = [
    ['praise', '👏 Praise', '"Great effort out there — keep it up!"'],
    ['encourage', '💪 Encourage', '"I believe in every one of you. Keep fighting."'],
    ['demand', '😤 Demand more', '"That is NOT good enough. Wake up!"'],
    ['calm', '🧘 Stay calm', '"Stay composed. Trust the system, value the ball."'],
    ['defense', '🛡 Lock in on D', '"Defense wins this. Every possession, get stops!"'],
  ];
  function applyTalk(k) {
    const sd = S.sim.sides[S.user], m = margin(), late = S.sim.q >= 3;
    let msg, mood;
    if (k === 'praise') { if (m >= 0) { sd.boost += 0.02; msg = 'The players respond well to the praise.'; mood = 'good'; } else if (m > -8) { sd.boost += 0.008; msg = 'The players appreciate it, but know they need more.'; mood = 'ok'; } else if (U.chance(0.5)) { sd.boost -= 0.01; msg = 'Praise while getting blown out? The players look complacent.'; mood = 'bad'; } else { sd.boost += 0.005; msg = 'A muted response.'; mood = 'ok'; } }
    else if (k === 'encourage') { sd.boost += m < 0 ? 0.018 : 0.012; msg = 'The team looks focused and motivated.'; mood = 'good'; }
    else if (k === 'demand') {
      if (m < 0) { if (U.chance(0.65)) { sd.boost += 0.032; msg = 'That lit a fire! The players look fired up.'; mood = 'good'; } else { sd.boost -= 0.015; msg = 'Heads drop — the criticism hit hard.'; mood = 'bad'; } }
      else if (U.chance(0.35)) { sd.boost += 0.015; msg = 'The players refuse to get complacent.'; mood = 'good'; } else { sd.boost -= 0.02; msg = 'The players look frustrated — they thought they were playing well.'; mood = 'bad'; }
    } else if (k === 'calm') { sd.calm = 0.025; if (Math.abs(m) <= 6 && late) sd.boost += 0.012; msg = 'The players settle down. Expect fewer turnovers.'; mood = 'good'; }
    else if (k === 'defense') { sd.defBoost += 0.02; msg = 'The team is locked in defensively.'; mood = 'good'; }
    return { msg, mood };
  }
  function applyIndividual(pid, k) {
    const sd = S.sim.sides[S.user], rp = sd.players.find(r => r.pid === pid);
    const expected = (P(pid).usg / 20) * (rp.b.sec / 60) * 0.55;
    const good = rp.b.pts + rp.b.ast * 1.5 + (rp.b.orb + rp.b.drb) >= expected * 1.4 || rp.b.pm > 4;
    let msg, mood;
    if (k === 'praise') { rp.boost += good ? 0.03 : 0.01; msg = good ? `${nm(pid)} is buzzing after your praise.` : `${nm(pid)} nods, but knows he can play better.`; mood = good ? 'good' : 'ok'; }
    else if (k === 'encourage') { rp.boost += 0.018; msg = `${nm(pid)} looks more confident.`; mood = 'good'; }
    else { if (!good && U.chance(0.6)) { rp.boost += 0.04; msg = `${nm(pid)} takes it on board — he wants to prove you wrong.`; mood = 'good'; } else { rp.boost -= 0.03; msg = `${nm(pid)} is visibly annoyed by the criticism.`; mood = 'bad'; } }
    return { msg, mood };
  }
  function talkPanel(title, sub) {
    const sd = S.sim.sides[S.user];
    const players = sd.players.filter(rp => rp.b.sec > 0 || rp.on).sort((a, b) => b.b.sec - a.b.sec);
    return `<h2>${title}</h2><div class="muted">${sub || ''}</div>
      <div class="talk"><h4>Team talk</h4><div class="talkopts">${TALKS.map(([k, n, q]) => `<button class="btn talkbtn" data-act="lvTalk" data-k="${k}"><b>${n}</b><small>${q}</small></button>`).join('')}</div><div id="talk-res">${S.talkMsg || ''}</div></div>
      ${players.length ? `<div class="talk"><h4>Talk to a player</h4><div class="ptalk">${players.slice(0, 8).map(rp => `<div class="ptr"><span>${esc(P(rp.pid).name)} <small>${rp.b.pts}p ${rp.b.fgm}-${rp.b.fga} FG, ${rp.b.pm > 0 ? '+' : ''}${rp.b.pm}</small></span><button class="btn sm" data-act="lvPTalk" data-id="${rp.pid}" data-k="praise">Praise</button><button class="btn sm" data-act="lvPTalk" data-id="${rp.pid}" data-k="encourage">Encourage</button><button class="btn sm" data-act="lvPTalk" data-id="${rp.pid}" data-k="criticize">Criticize</button></div>`).join('')}</div></div>` : ''}
      <details><summary>📋 Tactics</summary>${tacticsHtml()}</details>
      <div class="btnrow"><button class="btn" data-act="lvSubs">🔄 Substitutions</button><button class="btn primary big" data-act="lvPopDone">Continue ▶</button></div>`;
  }
  ACT.lvTalk = d => {
    if (S.talked) return;
    S.talked = true;
    const r = applyTalk(d.k);
    document.querySelectorAll('.talkbtn').forEach(b => b.disabled = true);
    S.talkMsg = `<div class="talkres ${r.mood}">${esc(r.msg)}</div>`;
    document.getElementById('talk-res').innerHTML = S.talkMsg;
  };
  ACT.lvPTalk = (d, el) => {
    const r = applyIndividual(+d.id, d.k);
    el.parentElement.querySelectorAll('.btn').forEach(b => b.disabled = true);
    el.parentElement.insertAdjacentHTML('beforeend', `<span class="talkres ${r.mood}">${esc(r.msg)}</span>`);
  };
  async function breakPopup(title, sub) {
    S.talked = false;
    // if popup for subs is opened from within, reopen talk afterwards
    S.talkMsg = '';
    while (true) {
      const v = await popup(talkPanel(title, sub), null, 'talk');
      if (v !== 'subs') break;
      await popup(subsHtml(), null, 'subs');
    }
    renderLineups(); renderControls();
  }

  // ---------- touchline prompts ----------
  function checkPrompt() {
    const s = S.sim, me = s.sides[S.user], opp = s.sides[1 - S.user];
    if (S.prompts >= 6 || s.elapsed - S.lastPrompt < 200) return null;
    if (opp.run >= 8 && s.lastScorer === opp.idx) return {
      title: `${S.teams[1 - S.user].name} are on a ${opp.run}-0 run!`, sub: 'The crowd is getting into it. Your bench is looking at you.',
      opts: [['timeout', '⏱ Call a timeout', me.timeouts > 0], ['zone', '🧱 Switch to a zone defense', true], ['calm', '🧘 "Slow it down, get a good look."', true], ['none', 'Let them play through it', true]],
    };
    const cold = me.players.find(rp => rp.on && rp.b.fga >= 6 && rp.b.fgm <= 1 && !rp.coldAsked);
    if (cold) { cold.coldAsked = true; return { title: `${P(cold.pid).name} is ice cold (${cold.b.fgm}-${cold.b.fga})`, sub: 'How do you handle him?', pid: cold.pid, opts: [['keep', '🔥 "Keep shooting — they\'ll fall."', true], ['others', '🤝 "Get others involved."', true], ['sit', '🪑 Sit him for a few minutes', true]] }; }
    const hot = opp.players.find(rp => rp.on && rp.b.pts >= (s.q <= 2 ? 16 : 26) && !rp.hotAsked);
    if (hot) { hot.hotAsked = true; return { title: `${P(hot.pid).name} is torching you (${hot.b.pts} pts)`, sub: 'Do you change the plan?', opts: [['double', '👥 Double-team him', true], ['lock', '🛡 "Somebody lock him up!"', true], ['none', 'Stay the course', true]] }; }
    const trouble = me.players.find(rp => rp.on && ((s.q <= 2 && rp.b.pf >= 3) || (s.q === 3 && rp.b.pf >= 4)) && !rp.foulAsked && P(rp.pid).ovr >= 78);
    if (trouble) { trouble.foulAsked = true; return { title: `${P(trouble.pid).name} has ${trouble.b.pf} fouls`, sub: 'Foul trouble — risk it?', pid: trouble.pid, opts: [['sit', '🪑 Sit him down', true], ['keep', 'Leave him in', true]] }; }
    if (s.q >= 3 && margin() >= 18 && !S.blowoutAsked) { S.blowoutAsked = true; return { title: `You lead by ${margin()}!`, sub: 'Comfortable lead. What now?', opts: [['rest', '🪑 Rest the starters', true], ['gas', '🚀 "Keep your foot on the gas!"', true]] }; }
    return null;
  }
  async function runPrompt(pr) {
    S.prompts++; S.lastPrompt = S.sim.elapsed;
    const html = `<h3>📣 ${esc(pr.title)}</h3><div class="muted">${esc(pr.sub)}</div><div class="talkopts">${pr.opts.filter(o => o[2]).map(([k, n]) => `<button class="btn talkbtn" data-act="lvPopDone" data-v="${k}">${n}</button>`).join('')}</div>`;
    const k = await popup(html, null, 'small');
    const sd = S.sim.sides[S.user];
    let msg = '';
    if (k === 'timeout') { S.pendingTimeout = true; }
    else if (k === 'zone') { sd.tac.def = 'zone'; msg = 'You switch to a 2-3 zone.'; }
    else if (k === 'calm') { sd.calm = 0.02; sd.tac.pace = Math.min(sd.tac.pace, -1); msg = 'You signal to slow it down.'; }
    else if (k === 'keep' && pr.pid) { const rp = sd.players.find(r => r.pid === pr.pid); if (U.chance(0.55)) { rp.boost += 0.035; msg = `${nm(pr.pid)} gets his confidence back.`; } else { msg = `${nm(pr.pid)} keeps forcing it...`; rp.boost -= 0.01; } }
    else if (k === 'others') { sd.tac.focus = 'balanced'; msg = 'You run sets for the rest of the team.'; }
    else if (k === 'sit' && pr.pid) { const rp = sd.players.find(r => r.pid === pr.pid); const bench = sd.players.filter(r => !r.on && !r.out).sort((a, b) => P(b.pid).ovr - P(a.pid).ovr)[0]; if (bench && rp.on) { S.sim.manualSub(S.user, rp.pid, bench.pid); S.sim.sides[S.user].manualUntil = S.sim.elapsed + 180; msg = `${nm(pr.pid)} heads to the bench.`; } }
    else if (k === 'double') { sd.tac.dbl = true; msg = 'You send help defense at the star.'; }
    else if (k === 'lock') { sd.defBoost += 0.015; msg = 'Your defenders take it personally.'; }
    else if (k === 'rest') { sd.players.forEach(rp => { if (rp.on && P(rp.pid).ovr >= 78) rp.tgt = Math.max(0, rp.sec / 60); }); msg = 'The starters get some rest.'; }
    else if (k === 'gas') { sd.boost += 0.01; msg = 'No letting up!'; }
    if (msg) { banner(msg, 2000); pushFeed({ ts: stamp(), t: '📣 ' + msg, side: S.user, cls: 'coach' }); }
    renderLineups(); renderControls();
  }

  // ---------- clutch shot minigame ----------
  function clutchParams(zone, rp) {
    const s = S.sim, a = P(rp.pid).a;
    const attr = zone === 'rim' ? a.ins : zone === 'mid' ? a.mid : a.tp;
    const base = { rim: 0.17, mid: 0.12, three: 0.09 }[zone];
    const ratingF = U.clamp(0.7 + (attr - 60) / 75, 0.6, 1.3);
    let timeF = s.q <= 2 ? 1 : s.q === 3 ? 0.92 : s.q > 4 ? 0.66 : s.clock <= 60 ? 0.72 : 0.84;
    const mg = Math.abs(margin());
    const closeF = mg <= 3 ? 0.74 : mg <= 6 ? 0.85 : mg <= 10 ? 0.93 : 1;
    const diffF = { easy: 1.35, normal: 1, hard: 0.78, legend: 0.6 }[L.G.settings.clutch || 'normal'];
    const fatigue = 0.85 + rp.energy / 100 * 0.15;
    const width = U.clamp(base * ratingF * timeF * closeF * diffF * fatigue, 0.018, 0.32);
    const speed = 0.62 / Math.sqrt(timeF * closeF) * { rim: 0.9, mid: 1, three: 1.12 }[zone] * (L.G.settings.clutch === 'legend' ? 1.2 : 1);
    return { width, speed, attr };
  }
  async function clutchMoment(c) {
    const s = S.sim, sd = s.sides[S.user];
    const on = sd.players.filter(rp => rp.on);
    const best = on.slice().sort((x, y) => (P(y.pid).ovr * P(y.pid).usg) - (P(x.pid).ovr * P(x.pid).usg))[0];
    S.clutchSel = { pid: best.pid, zone: null };
    const mg = margin();
    const sit = mg === 0 ? 'Tie game' : mg > 0 ? `Up ${mg}` : `Down ${-mg}`;
    const shooterRow = () => on.map(rp => { const p = P(rp.pid); return `<button class="btn shooter ${S.clutchSel.pid === rp.pid ? 'on' : ''}" data-act="lvClutchP" data-id="${rp.pid}">${UI.ovr(p.ovr)} <b>${esc(p.last || p.name)}</b><small>INS ${p.a.ins} · MID ${p.a.mid} · 3PT ${p.a.tp}</small><span class="en"><i style="width:${rp.energy}%"></i></span></button>`; }).join('');
    const shotRow = () => { const rp = on.find(r => r.pid === S.clutchSel.pid); return [['rim', '🏀 Drive to the rim', 2], ['mid', '🎯 Pull-up mid-range', 2], ['three', '💥 Three-pointer', 3]].map(([z, n, pts]) => { const cp = clutchParams(z, rp); const diff = cp.width > 0.15 ? 'Easy' : cp.width > 0.1 ? 'Medium' : cp.width > 0.065 ? 'Hard' : cp.width > 0.04 ? 'Very hard' : 'Elite'; return `<button class="btn shot" data-act="lvClutchZ" data-z="${z}"><b>${n}</b><small>${pts} pts · ${diff} (window ${(cp.width * 100).toFixed(0)}%)</small></button>`; }).join(''); };
    const html = () => `<div class="clutch"><div class="cl-tag">⭐ CLUTCH MOMENT ${S.sim.clutch.indexOf(c) + 1}/3</div><h2>${s.q > 4 ? 'OT' : 'Q' + s.q} ${U.clockStr(s.clock)} — ${sit}</h2>
      <div class="muted">You have the ball. Pick your shooter and shot, then release in the <b style="color:#4caf50">green window</b>. Windows shrink for harder shots, later in games and in close games — and grow with the shooter's rating.</div>
      <h4>Shooter</h4><div class="shooters">${shooterRow()}</div><h4>Shot</h4><div class="shots">${shotRow()}</div></div>`;
    S.clutchRender = () => { const el = document.querySelector('#lv-pop .lvp'); if (el) el.innerHTML = html(); };
    banner('⭐ CLUTCH MOMENT', 1500);
    const choice = await popup(html(), null, 'clutchpop');
    // meter phase
    const rp = on.find(r => r.pid === choice.pid);
    const cp = clutchParams(choice.zone, rp);
    const center = U.r(0.6, 0.84);
    const result = await meter(cp, center, choice, rp);
    c.done = true;
    return { pid: choice.pid, zone: choice.zone, made: result };
  }
  ACT.lvClutchP = d => { S.clutchSel.pid = +d.id; S.clutchRender(); };
  ACT.lvClutchZ = d => { S.clutchSel.zone = d.z; S.popResolve(Object.assign({}, S.clutchSel)); };

  function meter(cp, center, choice, rp) {
    return new Promise(res => {
      const p = P(choice.pid);
      const lo = center - cp.width / 2, hi = center + cp.width / 2;
      const html = `<div class="clutch"><div class="cl-tag">⭐ ${esc(p.name)} — ${choice.zone === 'three' ? 'THREE' : choice.zone === 'mid' ? 'PULL-UP' : 'DRIVE'}</div>
        <div class="meterwrap"><div class="meter2" id="meter2"><div class="mzone" style="left:${lo * 100}%;width:${cp.width * 100}%"></div><div class="mperf" style="left:${(center - cp.width * 0.15) * 100}%;width:${cp.width * 30}%"></div><div class="mmark" id="mmark"></div></div></div>
        <button class="btn primary big" data-act="lvRelease">🏀 SHOOT (Space / click)</button><div id="mres" class="mres"></div></div>`;
      const el = document.getElementById('lv-pop'); el.className = 'lv-pop on clutchpop'; el.innerHTML = `<div class="lvp">${html}</div>`;
      const mark = document.getElementById('mmark');
      const t0 = performance.now() + 600; // short countdown
      const period = 1000 / cp.speed;
      let done = false;
      S.meter = { pos: 0 };
      const tick = now => {
        if (done || !S) return;
        const t = Math.max(0, now - t0);
        let pos;
        if (t < period) pos = t / period; else if (t < period * 2) pos = 2 - t / period; else { finish(null); return; }
        S.meter.pos = pos;
        mark.style.left = (pos * 100) + '%';
        requestAnimationFrame(tick);
      };
      const finish = pos => {
        if (done) return; done = true; S.meter = null;
        let made, txt;
        if (pos == null) { made = false; txt = 'Too late — shot clock violation... no, he forced a bad one. MISS.'; }
        else if (pos >= lo && pos <= hi) {
          const perfect = Math.abs(pos - center) <= cp.width * 0.15;
          made = perfect || U.chance(0.93);
          txt = perfect ? '💚 PERFECT RELEASE!' : made ? '✅ Green! Good release.' : '😩 Good release... rims out!';
        } else {
          const off = pos < lo ? lo - pos : pos - hi;
          made = off < cp.width * 0.5 && U.chance(0.22);
          txt = (pos < lo ? 'Early' : 'Late') + ' release' + (made ? ' — but it drops! Lucky!' : ' — MISS.');
        }
        document.getElementById('mres').innerHTML = `<div class="${made ? 'good' : 'bad'}">${txt}</div>`;
        mark.classList.add(made ? 'hit' : 'miss');
        setTimeout(() => { el.className = 'lv-pop'; el.innerHTML = ''; res(made); }, 1500);
      };
      S.releaseShot = () => finish(S.meter ? S.meter.pos : null);
      requestAnimationFrame(tick);
    });
  }
  function releaseShot() { if (S && S.releaseShot) S.releaseShot(); }
  ACT.lvRelease = () => releaseShot();

  // ---------- main loop ----------
  async function loop() {
    const s = S.sim;
    const home = S.gm.h === L.G.userTid;
    await breakPopup(`Pre-game: ${home ? 'vs' : '@'} ${S.teams[1 - S.user].full}`, `${S.gm.po ? UI.poLabel(S.gm) + ' · ' : ''}Set the tone before tip-off.`);
    banner('TIP-OFF', 1200);
    let prevQ = 1;
    while (!s.done) {
      if (!S) return;
      if (S.paused) await new Promise(r => S.resume = r);
      // quarter breaks
      if (s.q !== prevQ) {
        const ended = prevQ;
        prevQ = s.q;
        if (!S.simEnd) {
          const title = ended === 2 ? 'Halftime' : ended >= 4 ? 'Overtime!' : `End of Q${ended}`;
          await breakPopup(title, `${S.teams[S.user].abbr} ${s.score[S.user]} — ${S.teams[1 - S.user].abbr} ${s.score[1 - S.user]}`);
        }
        S.actors = {}; placeInitial(); banner(s.q > 4 ? 'OVERTIME' : 'Q' + s.q, 1000);
      }
      // injury
      if (s.pendingInjury) {
        const pid = s.pendingInjury; s.pendingInjury = null;
        const inj = s.injuries.find(i => i.pid === pid);
        if (sideOf(pid) === S.user && !S.simEnd) await popup(`<h3>🚑 Injury</h3><p><b>${esc(P(pid).name)}</b> went down with a ${esc(inj.type.toLowerCase())} and won't return. Expected out ~${inj.games} game${inj.games > 1 ? 's' : ''}.</p><div class="btnrow"><button class="btn primary" data-act="lvPopDone">OK</button></div>`, null, 'small');
        pushFeed({ ts: stamp(), t: `🚑 ${nm(pid)} is injured (${inj.type}) and won't return`, side: sideOf(pid), cls: 'bad' });
      }
      // user timeout
      if (S.pendingTimeout && !S.simEnd) {
        S.pendingTimeout = false;
        if (s.timeout(S.user)) { banner(`TIMEOUT — ${S.teams[S.user].abbr}`, 1200); renderScore(); await breakPopup('Timeout', `${stamp()} · ${S.teams[S.user].abbr} ${s.score[S.user]} — ${S.teams[1 - S.user].abbr} ${s.score[1 - S.user]}`); }
        renderControls();
      }
      // AI coach
      const ai = s.aiCoach();
      if (ai) { pushFeed({ ts: stamp(), t: '📣 ' + ai.text, side: ai.side, cls: 'coach' }); if (!S.timelapse) banner(ai.text, 1600); renderScore(); }
      // touchline prompts
      if (!S.simEnd && s.deadBall) { const pr = checkPrompt(); if (pr) await runPrompt(pr); }
      // clutch
      let forced = null;
      const c = s.clutchDue();
      if (c) {
        if (S.simEnd) { c.done = true; }
        else forced = await clutchMoment(c);
      }
      const rec = s.step(forced);
      if (!rec) break;
      await animate(rec);
    }
    finish();
  }

  async function finish() {
    const s = S.sim, gm = S.gm;
    renderScore(); renderLineups();
    const res = s.result();
    L.applyResult(gm, res);
    L.endDay();
    L.save();
    const us = S.user, win = s.score[us] > s.score[1 - us];
    const top = i => s.sides[i].players.slice().sort((a, b) => (b.b.pts + b.b.ast + b.b.orb + b.b.drb) - (a.b.pts + a.b.ast + a.b.orb + a.b.drb)).slice(0, 3).map(rp => `<div>${esc(P(rp.pid).name)} — ${rp.b.pts} pts, ${rp.b.orb + rp.b.drb} reb, ${rp.b.ast} ast</div>`).join('');
    const cl = s.log.filter(r => r.acts.some(a => a.clutch)).map(r => r.acts.find(a => a.clutch)).map(a => a.made ? '✅' : '❌').join(' ');
    const v = await popup(`<div class="final ${win ? 'win' : 'loss'}"><h1>${win ? 'VICTORY' : 'DEFEAT'}</h1><h2>${esc(S.teams[1].abbr)} ${s.score[1]} — ${esc(S.teams[0].abbr)} ${s.score[0]}${res.ot ? ' (OT)' : ''}</h2>
      ${cl ? `<div>Clutch shots: ${cl}</div>` : ''}
      <div class="grid2"><div><h4>${esc(S.teams[us].abbr)}</h4>${top(us)}</div><div><h4>${esc(S.teams[1 - us].abbr)}</h4>${top(1 - us)}</div></div>
      ${UI.analysisHtml(gm)}
      <div class="btnrow center"><button class="btn primary big" data-act="lvPopDone" data-v="box">Box score</button><button class="btn big" data-act="lvPopDone" data-v="home">Continue</button></div></div>`, null, 'final');
    close();
    UI.render();
    if (v === 'box') UI.boxScore(gm.id);
  }

  return { start, get S() { return S; } };
})();
