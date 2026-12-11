// ---------- GM screens: rotation & tactics, trades, scouting/draft, contracts, settings, sim controls ----------
(() => {
  const { ACT, CHG, VIEWS, st, render, go, modal, closeModal, toast, logo, head, ovr, plink } = UI;
  const esc = U.esc;
  const G = () => L.G;

  // ---------- rotation & tactics ----------
  VIEWS.rotation = () => {
    const g = G(), tid = g.userTid, t = L.team(tid);
    L.sanitizeRotation(tid);
    const rot = t.rotation;
    const r = L.roster(tid).sort((a, b) => (rot.starters.includes(b.id) - rot.starters.includes(a.id)) || (rot.minutes[b.id] || 0) - (rot.minutes[a.id] || 0) || b.ovr - a.ovr);
    const total = Object.entries(rot.minutes).reduce((s, [id, m]) => s + (L.healthy(L.P(+id)) ? m : 0), 0);
    const rows = r.map(p => {
      const isSt = rot.starters.includes(p.id);
      const m = rot.minutes[p.id] || 0;
      const pg = UI.perGame(p);
      return `<tr class="${isSt ? 'starter' : ''} ${!L.healthy(p) ? 'inj' : ''}">
        <td><input type="checkbox" data-chg="starter" data-id="${p.id}" ${isSt ? 'checked' : ''} ${t.autoRot ? 'disabled' : ''}></td>
        <td>${head(p, 30)}</td><td>${plink(p)} ${UI.injTag(p)}</td><td>${p.pos}</td><td>${ovr(p.ovr)}</td>
        <td class="mins"><input type="range" min="0" max="48" value="${m}" data-inp="minutes" data-id="${p.id}" ${t.autoRot ? 'disabled' : ''}><b id="m-${p.id}">${m}</b></td>
        <td>${pg ? U.f1(pg.min) : '-'}</td><td>${p.a.sta}</td><td>${legsTag(p)}</td></tr>`;
    }).join('');
    const tac = t.tactics;
    const opt = (k, v, n) => `<option value="${v}" ${String(tac[k]) === String(v) ? 'selected' : ''}>${n}</option>`;
    return `<div class="grid2">
      <div class="card span2"><div class="card-head"><h2>Rotation</h2>
        <label class="switch"><input type="checkbox" data-chg="autoRot" ${t.autoRot ? 'checked' : ''}> Let assistant coach manage rotation</label>
        <span class="mins-total ${Math.abs(total - 240) > 0 ? 'warn' : 'ok'}" id="mins-total">${total} / 240 min</span>
        <button class="btn sm" data-act="rotAuto">Suggest rotation</button><button class="btn sm" data-act="rotNormalize">Balance to 240</button></div>
        <div class="muted small">Tick 5 starters, then drag the sliders to set target minutes for each player. The engine subs based on these targets, fatigue (stamina), foul trouble and game situation (closers play crunch time; garbage time empties the bench). Injured players are skipped automatically.</div>
        <table class="tbl rot"><tr><th>Start</th><th></th><th>Player</th><th>Pos</th><th>OVR</th><th>Target minutes</th><th>Actual MPG</th><th>STA</th><th>Legs</th></tr>${rows}</table></div>
      ${gamePlanCard()}
      <div class="card"><h3>Team Tactics</h3>
        <div class="form">
          <label>Pace<select data-chg="tac" data-k="pace">${opt('pace', -2, 'Very slow (grind it out)')}${opt('pace', -1, 'Slow')}${opt('pace', 0, 'Normal')}${opt('pace', 1, 'Fast')}${opt('pace', 2, 'Run and gun')}</select></label>
          <label>Offensive focus<select data-chg="tac" data-k="focus">${opt('focus', 'balanced', 'Balanced')}${opt('focus', 'inside', 'Pound it inside')}${opt('focus', 'perimeter', 'Bomb from three')}${opt('focus', 'star', 'Feed the star')}</select></label>
          <label>Defense<select data-chg="tac" data-k="def">${opt('def', 'man', 'Man-to-man')}${opt('def', 'zone', '2-3 Zone')}${opt('def', 'press', 'Full-court press')}</select></label>
          <label class="switch"><input type="checkbox" data-chg="tacDbl" ${tac.dbl ? 'checked' : ''}> Double-team the opponent's best scorer</label>
        </div>
        <div class="muted small tips"><b>What works depends on who's on the floor:</b>
          <div>· <b>Spacing:</b> every non-shooter on the floor (3PT under ~72) lets defenders sag into the paint, so drives get harder.</div>
          <div>· <b>Bomb from three</b> pays off with 4–5 shooters on the floor; with poor shooters it backfires.</div>
          <div>· <b>Pound it inside</b> works when your bigs out-muscle their rim protector and the floor is spaced. It draws fouls.</div>
          <div>· <b>Zone</b> is strong against poor-shooting, poor-passing teams and is shredded by good shooters. It also gives up offensive rebounds.</div>
          <div>· <b>Press</b> needs athletes and depth, and works best against shaky ball-handlers. Otherwise it gives up layups and drains legs.</div>
          <div>· <b>Fast pace</b> rewards athletic teams with more transition baskets. Slow it down to shorten games (good for underdogs) and save legs.</div>
          <div>· <b>Doubling</b> a star hurts his efficiency, but punishes you if his teammates can shoot or he can pass out of it.</div></div>
      </div>
      <div class="card"><h3>Depth chart</h3>${['PG', 'SG', 'SF', 'PF', 'C'].map(pos => `<div class="depth"><b>${pos}</b>${r.filter(p => p.pos === pos).map(p => `<span class="${rot.starters.includes(p.id) ? 'st' : ''}">${esc(p.last || p.name)} ${p.ovr}</span>`).join('')}</div>`).join('')}</div>
    </div>`;
  };
  function legsTag(p) {
    const f = L.curFat(p, G().day);
    if (f < 4) return '<span class="chip good">Fresh</span>';
    if (f < 10) return `<span class="chip">OK ${Math.round(f)}</span>`;
    if (f < 17) return `<span class="chip warn">Tired ${Math.round(f)}</span>`;
    return `<span class="chip bad">Gassed ${Math.round(f)}</span>`;
  }
  UI.legsTag = legsTag;
  // the next game: rest situation, opponent scouting and the assistant coach's plan
  function nextUserGame() {
    const g = G(); if (g.phase !== 'regular' && g.phase !== 'playoffs') return null;
    return g.games.filter(x => !x.played && (x.h === g.userTid || x.a === g.userTid) && x.day >= g.day).sort((a, b) => a.day - b.day)[0] || null;
  }
  function gamePlanCard() {
    const g = G(), nx = nextUserGame(); if (!nx) return '';
    const tid = g.userTid, oid = nx.h === tid ? nx.a : nx.h, opp = L.team(oid);
    const rest = L.restInfo(tid, nx), orest = L.restInfo(oid, nx);
    const plan = GameSim.suggestTactics(L.roster(tid), L.roster(oid), L.team(tid).rotation);
    const tacName = { pace: { '-2': 'Very slow', '-1': 'Slow', 0: 'Normal', 1: 'Fast', 2: 'Run and gun' }, focus: { balanced: 'Balanced', inside: 'Pound it inside', perimeter: 'Bomb from three', star: 'Feed the star' }, def: { man: 'Man-to-man', zone: '2-3 Zone', press: 'Full-court press' } };
    const os = L.roster(oid).filter(L.healthy).sort((a, b) => b.ovr - a.ovr).slice(0, 8);
    const sh = os.filter(GameSim.isShooter).length;
    const restTxt = r => r.b2b ? `<span class="chip bad">Back-to-back${r.travel ? ' + travel' : ''}</span>` : r.days >= 3 ? `<span class="chip good">${r.days > 8 ? 'Rested' : r.days + ' days rest'}</span>` : `<span class="chip">${r.days} day${r.days > 1 ? 's' : ''} rest</span>`;
    const tired = L.roster(tid).filter(p => L.healthy(p) && L.curFat(p, nx.day) >= 10 && (L.team(tid).rotation.minutes[p.id] || 0) >= 28);
    const chem = L.chemistry(tid);
    return `<div class="card span2"><div class="card-head"><h3>Next game: ${nx.h === tid ? 'vs' : '@'} ${esc(opp.full)} · ${U.fmtDate(L.dateOf(nx.day), { weekday: 'short', month: 'short', day: 'numeric' })}</h3></div>
      <div class="grid2"><div>
        <div>Your legs: ${restTxt(rest)} · Theirs: ${restTxt(orest)}</div>
        <div>Team chemistry: <b class="${chem >= 0.2 ? 'pos' : chem <= -0.2 ? 'neg' : ''}">${chem >= 0.45 ? 'Excellent' : chem >= 0.15 ? 'Good' : chem > -0.15 ? 'Neutral' : chem > -0.45 ? 'Strained' : 'Toxic'}</b></div>
        ${tired.length ? `<div class="muted small">Heavy legs: ${tired.map(p => esc(p.last || p.name)).join(', ')}. Consider trimming their minutes tonight.</div>` : ''}
        <div class="muted small">Scouting: ${opp.abbr} have ${sh} reliable shooter${sh === 1 ? '' : 's'} in their top 8 · best player ${esc(os[0] ? os[0].name : '-')} (${os[0] ? os[0].ovr : '-'})</div>
      </div><div>
        <div><b>Assistant's game plan</b>: ${tacName.pace[plan.pace]} · ${tacName.focus[plan.focus]} · ${tacName.def[plan.def]}${plan.dbl ? ' · Double their star' : ''}</div>
        <div class="muted small">${plan.why.length ? plan.why.map(esc).join('; ') : 'No obvious edge: play your normal game.'}</div>
        <button class="btn sm" data-act="applyPlan">Use this game plan</button>
      </div></div></div>`;
  }
  ACT.applyPlan = () => {
    const g = G(), nx = nextUserGame(); if (!nx) return;
    const oid = nx.h === g.userTid ? nx.a : nx.h;
    const plan = GameSim.suggestTactics(L.roster(g.userTid), L.roster(oid), L.team(g.userTid).rotation); delete plan.why;
    L.team(g.userTid).tactics = plan; L.save(); render(); toast('Game plan applied.', 'good');
  };
  CHG.autoRot = el => { const t = L.team(G().userTid); t.autoRot = el.checked; if (t.autoRot) t.rotation = L.autoRotation(G().userTid); render(); };
  CHG.starter = el => {
    const t = L.team(G().userTid), id = +el.dataset.id;
    const s = t.rotation.starters;
    if (el.checked) { if (s.length >= 5) { el.checked = false; return UI.toast('You already have 5 starters — untick one first.', 'bad'); } s.push(id); if ((t.rotation.minutes[id] || 0) < 20) t.rotation.minutes[id] = 28; }
    else t.rotation.starters = s.filter(x => x !== id);
    render();
  };
  CHG.minutes = el => {
    const t = L.team(G().userTid); t.rotation.minutes[+el.dataset.id] = +el.value;
    document.getElementById('m-' + el.dataset.id).textContent = el.value;
    const total = Object.entries(t.rotation.minutes).reduce((s, [id, m]) => s + (L.healthy(L.P(+id)) ? m : 0), 0);
    const tot = document.getElementById('mins-total'); tot.textContent = total + ' / 240 min'; tot.className = 'mins-total ' + (total === 240 ? 'ok' : 'warn');
  };
  ACT.rotAuto = () => { const t = L.team(G().userTid); t.rotation = L.autoRotation(G().userTid); render(); UI.toast('Assistant coach suggested a rotation.'); };
  ACT.rotNormalize = () => {
    const t = L.team(G().userTid), m = t.rotation.minutes;
    const ids = Object.keys(m).filter(id => m[id] > 0 && L.healthy(L.P(+id)));
    let sum = ids.reduce((s, id) => s + m[id], 0); if (!sum) return;
    ids.forEach(id => m[id] = Math.min(48, Math.round(m[id] * 240 / sum)));
    sum = ids.reduce((s, id) => s + m[id], 0);
    let i = 0; while (sum !== 240 && i < 500) { const id = ids[i++ % ids.length]; if (sum < 240 && m[id] < 48) { m[id]++; sum++; } else if (sum > 240 && m[id] > 1) { m[id]--; sum--; } }
    render();
  };
  CHG.tac = el => { const t = L.team(G().userTid); const k = el.dataset.k; t.tactics[k] = k === 'pace' ? +el.value : el.value; UI.toast('Tactics updated.'); };
  CHG.tacDbl = el => { L.team(G().userTid).tactics.dbl = el.checked; };

  // ---------- trades ----------
  const tr = { partner: null, mine: new Set(), theirs: new Set(), myPicks: new Set(), theirPicks: new Set(), shop: null, shopP: new Set(), shopPk: new Set(), filter: '' };
  const picksOf = set => [...set].map(id => G().picks.find(p => p.id === id)).filter(Boolean);
  VIEWS.trade = (arg) => {
    const g = G(), me = g.userTid;
    if (arg) { UI.st.tab.trade = arg; UI.st.arg = null; }
    const nOff = (g.offers || []).length;
    const tb = UI.tabs('trade', [['machine', 'Trade machine'], ['block', 'Trading block'], ['offers', `Offers${nOff ? ` <em class="badge">${nOff}</em>` : ''}`], ['targets', 'Find a player']]);
    const allowed = L.tradeAllowed();
    const warn = !allowed ? '<div class="card warnbox">The trade deadline has passed. Trades reopen after the playoffs.</div>' : '';
    if (tb.cur === 'block') return tb.html + warn + blockView();
    if (tb.cur === 'offers') return tb.html + warn + offersView();
    if (tb.cur === 'targets') return tb.html + warn + targetsView();
    if (tr.partner == null || tr.partner === me) tr.partner = me === 0 ? 1 : 0;
    const them = tr.partner;
    const side = (tid, set, pset, who) => {
      const r = L.roster(tid).sort((a, b) => b.ovr - a.ovr);
      return `<table class="tbl trade"><tr><th></th><th>Player</th><th>Pos</th><th>Age</th><th title="Overall / potential">OVR</th><th>Salary</th><th title="Trade value (0-100)">TV</th></tr>${r.map(p => { const lock = T.tradable(p); return `<tr class="${set.has(p.id) ? 'sel' : ''} ${lock ? 'locked' : ''}" ${lock ? `title="${esc(lock)}"` : `data-act="trSel" data-who="${who}" data-id="${p.id}"`}><td><input type="checkbox" ${set.has(p.id) ? 'checked' : ''} ${lock ? 'disabled' : ''}></td><td><a class="plink" data-act="player" data-id="${p.id}">${esc(p.name)}</a> ${UI.tagsFor(p)}</td><td>${p.pos}</td><td>${p.age}</td><td>${ovr(p.ovr)}<small class="muted">/${p.pot}</small></td><td>${U.money(p.sal)}<small class="muted"> ×${p.yrs}</small></td><td>${T.tradeValueScore(p)}</td></tr>`; }).join('')}</table>
        <h4>Draft picks</h4><div class="picks">${L.teamPicks(tid).map(pk => `<span class="pick ${pset.has(pk.id) ? 'sel' : ''}" data-act="trPick" data-who="${who}" data-id="${pk.id}" title="Projected ${esc(T.pickDesc(pk))}">${esc(L.pickLabel(pk))} <small>#${pk.round === 1 ? T.projPick(pk) : 30 + T.projPick(pk)}</small></span>`).join('') || '<span class="muted">None</span>'}</div>`;
    };
    const sal = set => [...set].reduce((s, id) => s + L.P(id).sal, 0);
    let ev = null;
    if (tr.mine.size || tr.theirs.size || tr.myPicks.size || tr.theirPicks.size) ev = T.evaluate(me, them, [...tr.mine], [...tr.theirs], picksOf(tr.myPicks), picksOf(tr.theirPicks));
    const meter = ev && ev.ratio != null ? Math.min(100, ev.ratio * 80) : 0;
    const opts = g.teams.map((t, i) => i === me ? '' : `<option value="${i}" ${i === them ? 'selected' : ''}>${esc(t.full)} (${UI.rec(i)}) · ${T.MODE_LABEL[T.teamMode(i)]}</option>`).join('');
    const mode = T.teamMode(them);
    const payA = L.payroll(me) - sal(tr.mine) + sal(tr.theirs), payB = L.payroll(them) - sal(tr.theirs) + sal(tr.mine);
    const lvl = p => p > L.APRON2 ? '2nd apron' : p > L.APRON1 ? '1st apron' : p > L.TAX ? 'tax' : p > L.CAP ? 'over cap' : 'under cap';
    return `${tb.html}${warn}
      <div class="trade-wrap">
      <div class="card"><div class="card-head">${logo(L.team(me), 36)}<h3>You send</h3><span class="muted">${U.money(sal(tr.mine))}</span></div>${side(me, tr.mine, tr.myPicks, 'me')}</div>
      <div class="card trade-mid"><h3>Trade machine</h3>
        <label>Partner<select data-chg="trPartner">${opts}</select></label>
        <div class="mode-box"><span class="mode ${mode}">${T.MODE_LABEL[mode]}</span><span class="muted small">${mode === 'rebuild' ? 'Wants youth, picks and expiring deals. Discounts veterans.' : mode === 'contend' ? 'Wants proven players now. Values picks less.' : 'Values players and picks evenly.'}</span></div>
        <div class="muted small">After the deal: you ${U.money(payA)} (${lvl(payA)}) · them ${U.money(payB)} (${lvl(payB)})</div>
        <div class="meter"><i style="width:${meter}%;background:${meter >= 80 ? '#4caf50' : meter >= 60 ? '#ffb300' : '#e53935'}"></i><span>${ev ? (ev.ratio != null ? (ev.ok ? 'They accept' : 'Their interest') : 'Not allowed') : 'Select assets'}</span></div>
        <div class="trade-msg ${ev && ev.ok ? 'ok' : ''}">${ev ? esc(ev.reason) : 'Pick players and/or picks from both sides. Locked rows (recently signed/traded) can\'t be moved yet.'}</div>
        <button class="btn primary big" data-act="trPropose" ${ev && ev.ok && allowed ? '' : 'disabled'}>Propose trade</button>
        <div class="btnrow"><button class="btn sm" data-act="trWork" ${ev && !ev.ok ? '' : 'disabled'} title="Ask them what it would take">What would make this work?</button>
        <button class="btn sm" data-act="trAsk" ${tr.mine.size || tr.myPicks.size ? '' : 'disabled'} title="Ask what they would give for your selected assets">What would you give me?</button>
        <button class="btn sm" data-act="trFind" ${tr.theirs.size || tr.theirPicks.size ? '' : 'disabled'} title="Build the cheapest package from your roster">Find me a package</button>
        <button class="btn sm ghost" data-act="trClear">Clear</button></div>
        <details class="tips muted small"><summary>How AI teams value trades</summary>Teams value rating, age and potential, contract value (salary vs. production, years left) and draft picks (projected from the original team's record). Rebuilding teams want youth and picks; contenders want help now. Adding lots of small pieces is worth less than one good player (consolidation). Salary rules follow the CBA: over-the-cap teams can take back about 125% of outgoing salary; 1st-apron teams 110%; 2nd-apron teams can't take back more or combine salaries. Players signed this offseason can't be traded until mid-December; traded players can't be re-traded for 20 days.</details>
      </div>
      <div class="card"><div class="card-head">${logo(L.team(them), 36)}<h3>You receive</h3><span class="muted">${U.money(sal(tr.theirs))}</span></div>${side(them, tr.theirs, tr.theirPicks, 'them')}</div></div>`;
  };
  ACT.trSel = (d, el, e) => { if (e && e.target.closest('.plink')) return; const set = d.who === 'me' ? tr.mine : tr.theirs; const id = +d.id; set.has(id) ? set.delete(id) : set.add(id); render(); };
  ACT.trPick = d => { const set = d.who === 'me' ? tr.myPicks : tr.theirPicks; set.has(d.id) ? set.delete(d.id) : set.add(d.id); render(); };
  CHG.trPartner = el => { tr.partner = +el.value; tr.theirs.clear(); tr.theirPicks.clear(); render(); };
  ACT.trClear = () => { tr.mine.clear(); tr.theirs.clear(); tr.myPicks.clear(); tr.theirPicks.clear(); render(); };
  ACT.trPropose = () => {
    const g = G();
    const ev = T.evaluate(g.userTid, tr.partner, [...tr.mine], [...tr.theirs], picksOf(tr.myPicks), picksOf(tr.theirPicks));
    if (!ev.ok) return toast(esc(ev.reason), 'bad');
    T.execute(g.userTid, tr.partner, [...tr.mine], [...tr.theirs], picksOf(tr.myPicks), picksOf(tr.theirPicks));
    ACT.trClear(); toast('Trade completed!', 'good'); L.save();
  };
  ACT.trAsk = () => {
    const g = G(), them = tr.partner;
    // what would they give for my selected assets: build their best package within my selection's value
    const myP = [...tr.mine].map(L.P), myPk = picksOf(tr.myPicks);
    const V = T.sumDim(myP.map(p => T.playerValue(p, them)).concat(myPk.map(pk => T.pickValue(pk, them))));
    const req = { easy: 1.0, normal: 1.06, hard: 1.16 }[g.settings.tradeDiff || 'normal'];
    let best = null;
    for (let i = 0; i < 5 && !best; i++) {
      const pkg = T.buildPackage(them, g.userTid, myP, myPk, V * (0.55 + i * 0.05), (V - 1) / req, { iters: 400 });
      if (pkg && T.evaluate(g.userTid, them, [...tr.mine], pkg.players, myPk, pkg.picks).ok) best = pkg;
    }
    if (!best) return toast(`${L.team(them).abbr} don't see a fit for those assets (value, salary matching or roster sizes).`, 'bad');
    tr.theirs = new Set(best.players); tr.theirPicks = new Set(best.picks.map(p => p.id)); render(); toast(`${L.team(them).abbr} would offer this package.`);
  };
  ACT.trWork = () => {
    const g = G();
    const r = T.makeItWork(g.userTid, tr.partner, [...tr.mine], [...tr.theirs], picksOf(tr.myPicks), picksOf(tr.theirPicks));
    if (r.done) return toast('They already accept this deal.', 'good');
    if (r.fail) return toast(esc(r.fail), 'bad');
    const name = c => c.type === 'p' ? L.P(c.id).name : L.pickLabel(c.pk);
    const add = c => { if (c.type === 'p') tr.mine.add(c.id); else tr.myPicks.add(c.pk.id); };
    if (r.add) { add(r.add); toast(`${L.team(tr.partner).abbr}: "Add ${esc(name(r.add))} and we have a deal."`); }
    else if (r.add2) { r.add2.forEach(add); toast(`${L.team(tr.partner).abbr}: "Throw in ${esc(r.add2.map(name).join(' and '))}."`); }
    else if (r.removeTheirs) { tr.theirs.delete(r.removeTheirs); toast(`${L.team(tr.partner).abbr}: "We'd do it without ${esc(L.P(r.removeTheirs).name)}."`); }
    render();
  };
  ACT.trFind = () => {
    const r = T.findPackage(tr.partner, [...tr.theirs], [...tr.theirPicks]);
    if (r.fail) return toast(esc(r.fail), 'bad');
    tr.mine = new Set(r.players); tr.myPicks = new Set(r.picks); render(); toast('Found the cheapest package they would accept.', 'good');
  };
  ACT.tradeFor = d => {
    const p = L.P(+d.id); closeModal();
    tr.partner = p.tid; tr.theirs = new Set([p.id]); tr.theirPicks.clear(); tr.mine.clear(); tr.myPicks.clear();
    UI.st.tab.trade = 'machine';
    go('trade');
  };
  // trading block: shop your assets to the whole league
  function blockView() {
    const g = G(), me = g.userTid;
    const r = L.roster(me).sort((a, b) => b.ovr - a.ovr);
    const rows = r.map(p => { const lock = T.tradable(p); return `<tr class="${tr.shopP.has(p.id) ? 'sel' : ''} ${lock ? 'locked' : ''}" ${lock ? `title="${esc(lock)}"` : `data-act="shopSel" data-id="${p.id}"`}><td><input type="checkbox" ${tr.shopP.has(p.id) ? 'checked' : ''} ${lock ? 'disabled' : ''}></td><td>${UI.plink(p)} ${UI.tagsFor(p)}</td><td>${p.pos}</td><td>${p.age}</td><td>${ovr(p.ovr)}</td><td>${U.money(p.sal)} ×${p.yrs}</td><td>${UI.tvBar(T.tradeValueScore(p))}</td><td><button class="btn sm ${p.block ? 'on' : ''}" data-act="blockToggle" data-id="${p.id}">${p.block ? 'Listed' : 'List'}</button></td></tr>`; }).join('');
    const picks = L.teamPicks(me).map(pk => `<span class="pick ${tr.shopPk.has(pk.id) ? 'sel' : ''}" data-act="shopPick" data-id="${pk.id}">${esc(L.pickLabel(pk))}</span>`).join('') || '<span class="muted">None</span>';
    const offers = tr.shop ? (tr.shop.length ? tr.shop.map((o, i) => `<div class="offer-row"><div>${logo(L.team(o.tid), 30)}</div><div><b>${esc(L.team(o.tid).full)}</b> <span class="mode ${T.teamMode(o.tid)}">${T.MODE_LABEL[T.teamMode(o.tid)]}</span><div>${o.give.map(id => { const p = L.P(id); return `${UI.plink(p)} ${ovr(p.ovr)} <span class="muted small">${p.age}y ${U.money(p.sal)}×${p.yrs}</span>`; }).join(' · ')}${o.givePk.length ? ' · ' + o.givePk.map(id => `<span class="pick">${esc(L.pickLabel(g.picks.find(p => p.id === id)))}</span>`).join(' ') : ''}</div></div><div class="btnrow"><button class="btn sm primary" data-act="shopAccept" data-i="${i}">Accept</button><button class="btn sm" data-act="shopOpen" data-i="${i}">Tweak</button></div></div>`).join('') : '<div class="muted">No team made an offer for that package. Try different assets, or check salary matching.</div>') : '<div class="muted">Select players and/or picks, then ask the league for offers.</div>';
    return `<div class="grid2"><div class="card"><div class="card-head"><h3>Your assets</h3><span class="muted small">"List" puts a player on the public trading block: AI teams will call you with offers while you sim.</span></div>
      <table class="tbl trade"><tr><th></th><th>Player</th><th>Pos</th><th>Age</th><th>OVR</th><th>Contract</th><th>Trade value</th><th></th></tr>${rows}</table><h4>Draft picks</h4><div class="picks">${picks}</div>
      <div class="btnrow"><button class="btn primary" data-act="shopGo" ${tr.shopP.size || tr.shopPk.size ? '' : 'disabled'}>Get offers from all 29 teams</button></div></div>
      <div class="card"><h3>Offers</h3>${offers}</div></div>`;
  }
  ACT.shopSel = (d, el, e) => { if (e && e.target.closest('.plink,.btn')) return; const id = +d.id; tr.shopP.has(id) ? tr.shopP.delete(id) : tr.shopP.add(id); tr.shop = null; render(); };
  ACT.shopPick = d => { tr.shopPk.has(d.id) ? tr.shopPk.delete(d.id) : tr.shopPk.add(d.id); tr.shop = null; render(); };
  ACT.blockToggle = d => { const p = L.P(+d.id); p.block = !p.block; render(); };
  ACT.shopGo = () => {
    UI.st.busy = true; busy(true, 'Calling around the league…');
    setTimeout(() => { tr.shop = T.shop([...tr.shopP], [...tr.shopPk]); busy(false); render(); }, 30);
  };
  ACT.shopAccept = d => {
    const g = G(), o = tr.shop[+d.i];
    const pk = ids => ids.map(id => g.picks.find(p => p.id === id));
    const ev = T.evaluate(g.userTid, o.tid, o.get, o.give, pk(o.getPk), pk(o.givePk));
    if (!ev.ok && ev.ratio == null) return toast(esc(ev.reason), 'bad');
    T.execute(g.userTid, o.tid, o.get, o.give, pk(o.getPk), pk(o.givePk));
    tr.shop = null; tr.shopP.clear(); tr.shopPk.clear(); L.save(); render(); toast('Trade completed!', 'good');
  };
  ACT.shopOpen = d => {
    const o = tr.shop[+d.i];
    tr.partner = o.tid; tr.mine = new Set(o.get); tr.myPicks = new Set(o.getPk); tr.theirs = new Set(o.give); tr.theirPicks = new Set(o.givePk);
    UI.st.tab.trade = 'machine'; render();
  };
  function offersView() {
    const g = G(), offers = g.offers || [];
    return `<div class="card"><div class="card-head"><h3>Incoming offers</h3><span class="muted small">AI teams call when they want one of your players, more often for players on your trading block and near the deadline. Offers expire after a few days.</span></div>
      ${offers.length ? offers.map(o => UI.offerCard(o)).join('') : '<div class="muted">No offers right now.</div>'}</div>`;
  }
  ACT.offerAccept = d => {
    const err = T.resolveOffer(d.id, true);
    if (err) { toast(esc(err), 'bad'); render(); return; }
    L.save(); closeModal(); render(); toast('Trade completed!', 'good');
  };
  ACT.offerDecline = d => { T.resolveOffer(d.id, false); render(); toast('Offer declined.'); };
  ACT.offerOpen = d => {
    const g = G(), o = (g.offers || []).find(x => x.id === d.id); if (!o) return;
    tr.partner = o.tid; tr.mine = new Set(o.get); tr.myPicks = new Set(o.getPk); tr.theirs = new Set(o.give); tr.theirPicks = new Set(o.givePk);
    UI.st.tab.trade = 'machine'; go('trade');
  };
  // find a player: league-wide searchable/sortable list of trade targets
  function targetsView() {
    const g = G();
    const f = tr.tf || (tr.tf = { pos: 'all', maxAge: 40, minOvr: 70, maxSal: 70, q: '' });
    const pool = g.players.filter(p => p.tid >= 0 && p.tid !== g.userTid && (f.pos === 'all' || p.pos === f.pos) && p.age <= f.maxAge && p.ovr >= f.minOvr && p.sal <= f.maxSal * 1e6 && (!f.q || p.name.toLowerCase().includes(f.q.toLowerCase())));
    const cols = [
      { k: 'head', l: '', ns: true, h: p => UI.head(p, 28) },
      { k: 'name', l: 'Player', v: p => p.last || p.name, h: p => `${UI.plink(p)} ${UI.tagsFor(p)}` },
      { k: 'team', l: 'Team', v: p => L.team(p.tid).abbr, h: p => `${logo(L.team(p.tid), 18)} ${UI.tlink(p.tid)}` },
      { k: 'mode', l: 'Team status', v: p => T.teamMode(p.tid), h: p => `<span class="mode ${T.teamMode(p.tid)}">${T.MODE_LABEL[T.teamMode(p.tid)]}</span>` },
      { k: 'pos', l: 'Pos', v: p => U.posOrder[p.pos], h: p => p.pos },
      { k: 'age', l: 'Age', v: p => p.age, h: p => p.age },
      { k: 'ovr', l: 'OVR', v: p => p.ovr, h: p => ovr(p.ovr) },
      { k: 'pot', l: 'POT', v: p => p.pot, h: p => ovr(p.pot, 'pot') },
      { k: 'arch', l: 'Archetype', v: p => X.archetype(p), h: p => `<span class="arch">${X.archetype(p)}</span>` },
      { k: 'sal', l: 'Salary', v: p => p.sal, h: p => `${U.money(p.sal)} <small class="muted">×${p.yrs}</small>` },
      { k: 'tv', l: 'Trade value', v: p => T.tradeValueScore(p), h: p => UI.tvBar(T.tradeValueScore(p)) },
      { k: 'go', l: '', ns: true, h: p => `<button class="btn sm" data-act="tradeFor" data-id="${p.id}">Trade for</button>` },
    ];
    return `<div class="card"><div class="card-head"><h3>Trade targets</h3>
      <input type="text" placeholder="Search name…" value="${esc(f.q)}" data-chg="tf" data-k="q">
      <select data-chg="tf" data-k="pos">${['all', 'PG', 'SG', 'SF', 'PF', 'C'].map(p => `<option value="${p}" ${f.pos === p ? 'selected' : ''}>${p === 'all' ? 'Any position' : p}</option>`).join('')}</select>
      <label>Min OVR <input type="number" value="${f.minOvr}" data-chg="tf" data-k="minOvr"></label><label>Max age <input type="number" value="${f.maxAge}" data-chg="tf" data-k="maxAge"></label><label>Max salary $<input type="number" value="${f.maxSal}" data-chg="tf" data-k="maxSal">M</label>
      <span class="muted">${pool.length} players</span></div>
      ${UI.table('targets', cols, pool, { sort: { k: 'ovr', d: -1 }, limit: 150 })}</div>`;
  }
  CHG.tf = el => { const k = el.dataset.k; tr.tf[k] = k === 'q' || k === 'pos' ? el.value : +el.value; render(); };

  // ---------- scouting & draft ----------
  const df = { pos: 'all', q: '', star: false, avail: true };
  VIEWS.draft = () => {
    const g = G();
    const all = L.prospects();
    all.forEach(X.enrichProspect);
    const media = X.mediaRanks();
    const myScore = p => p.sc.up * 0.65 + p.sc.uo * 0.35;
    const myRankArr = all.slice().sort((a, b) => myScore(b) - myScore(a)); const myRank = {}; myRankArr.forEach((p, i) => myRank[p.id] = i + 1);
    const board = (g.board || []).filter(id => L.P(id) && L.P(id).tid === -2);
    g.board = board;
    const draftPhase = g.phase === 'draft';
    const cur = draftPhase && g.draft ? g.draft.order[g.draft.idx] : null;
    const myTurn = cur && cur.owner === g.userTid;
    let top = '';
    if (draftPhase && g.draft) {
      const boardHtml = g.draft.order.map((o, i) => `<div class="dpick ${i === g.draft.idx ? 'cur' : ''} ${o.owner === g.userTid ? 'me' : ''}"><i>${o.pick}</i>${logo(L.team(o.owner), 20)} ${o.pid ? `<a class="plink" data-act="player" data-id="${o.pid}">${esc(L.P(o.pid).name)}</a> <small>${L.P(o.pid).pos}</small>` : o.owner !== o.orig ? '<small>via ' + L.team(o.orig).abbr + '</small>' : ''}</div>`).join('');
      top = `<div class="card"><div class="card-head"><h2>${g.season} NBA Draft</h2>
        ${L.draftDone() ? '<button class="btn primary" data-act="finishDraft">Finish draft → Re-signing</button>' : myTurn ? `<span class="tag green big">YOU'RE ON THE CLOCK: Pick #${cur.pick}</span><button class="btn" data-act="autoPick">${board.length ? 'Take top of my board' : 'Auto-pick best available'}</button>` : `<button class="btn primary" data-act="simToMyPick">Sim to my pick</button><button class="btn" data-act="simDraftAll">Sim entire draft</button>`}
        </div><div class="muted small">Lottery winners: ${g.draft.lottery.slice(0, 4).map((t, i) => `#${i + 1} ${L.team(t).abbr}`).join(', ')}</div><div class="draftboard">${boardHtml}</div></div>`;
    }
    const pros = all.filter(p => (df.pos === 'all' || p.pos === df.pos || (df.pos === 'G' && /G/.test(p.pos)) || (df.pos === 'F' && /F/.test(p.pos)) || (df.pos === 'B' && (p.pos === 'C' || p.pos === 'PF'))) && (!df.q || (p.name + ' ' + p.college + ' ' + p.prof.arch).toLowerCase().includes(df.q.toLowerCase())) && (!df.star || p.sc.star));
    const rg = p => UI.prospectRange(p);
    const c = p => p.prof.col;
    const cols = [
      { k: 'star', l: '★', ns: true, h: p => `<a class="star ${p.sc.star ? 'on' : ''}" data-act="starPro" data-id="${p.id}" title="Watchlist">${p.sc.star ? '★' : '☆'}</a>` },
      { k: 'my', l: 'My #', t: 'Your scouts\' ranking', v: p => myRank[p.id], h: p => `<b>${myRank[p.id]}</b>` },
      { k: 'media', l: 'Mock', t: 'Media mock draft position (AI teams roughly follow it)', v: p => media[p.id], h: p => media[p.id] },
      { k: 'name', l: 'Prospect', v: p => p.last || p.name, h: p => `${UI.plink(p)}<div class="muted small">${esc(p.college)}</div>` },
      { k: 'pos', l: 'Pos', v: p => U.posOrder[p.pos], h: p => p.pos },
      { k: 'age', l: 'Age', v: p => p.age, h: p => `<b>${p.age}</b>` },
      { k: 'hgt', l: 'Ht', v: p => p.hgt, h: p => U.ht(p.hgt) },
      { k: 'ws', l: 'WS', t: 'Wingspan', v: p => p.prof.ws, h: p => `${U.ht(p.prof.ws)}${p.prof.ws - p.hgt >= 5 ? ' <span class="pos small">+' + (p.prof.ws - p.hgt) + '</span>' : ''}` },
      { k: 'wgt', l: 'Wt', v: p => p.wgt, h: p => p.wgt },
      { k: 'arch', l: 'Archetype', v: p => p.prof.arch, h: p => `<span class="arch">${p.prof.arch}</span>` },
      { k: 'str', l: 'Strengths / weaknesses', ns: true, h: p => `${p.prof.str.slice(0, 2).map(s => `<span class="chip up sm">${s}</span>`).join('')}${p.prof.weak.slice(0, 1).map(s => `<span class="chip down sm">${s}</span>`).join('')}` },
      { k: 'pts', l: 'PTS', v: p => c(p).pts, h: p => U.f1(c(p).pts) },
      { k: 'reb', l: 'REB', v: p => c(p).reb, h: p => U.f1(c(p).reb) },
      { k: 'ast', l: 'AST', v: p => c(p).ast, h: p => U.f1(c(p).ast) },
      { k: 'tp', l: '3P%', v: p => c(p).tp, h: p => (c(p).tp * 100).toFixed(0) },
      { k: 'vert', l: 'Vert', t: 'Combine max vertical (after the combine)', v: p => p.prof.comb ? p.prof.comb.vert : null, h: p => p.prof.comb ? p.prof.comb.vert + '"' : '<span class="muted">-</span>' },
      { k: 'uo', l: 'OVR est.', v: p => p.sc.uo, h: p => `<span class="range">${rg(p).o}</span>` },
      { k: 'up', l: 'POT est.', v: p => p.sc.up, h: p => `<span class="range pot">${rg(p).p}</span>` },
      { k: 'sc', l: 'Scouted', v: p => p.sc.times, h: p => `<span class="dots">${'●'.repeat(Math.min(3, p.sc.times))}${'○'.repeat(Math.max(0, 3 - p.sc.times))}</span>` },
      { k: 'act', l: '', ns: true, h: p => `<button class="btn sm" data-act="scout" data-id="${p.id}" ${g.scoutPts < 1 ? 'disabled' : ''}>Scout</button> <button class="btn sm ${board.includes(p.id) ? 'on' : ''}" data-act="boardAdd" data-id="${p.id}" title="Add to / remove from your big board">${board.includes(p.id) ? '✓ Board' : '+ Board'}</button>${myTurn ? ` <button class="btn sm primary" data-act="draftPick" data-id="${p.id}">Draft</button>` : ''}` },
    ];
    const myPicks = L.teamPicks(g.userTid).filter(pk => pk.season === g.season).map(pk => `${L.pickLabel(pk)} (proj. #${pk.round === 1 ? T.projPick(pk) : 30 + T.projPick(pk)})`).join(', ') || 'none';
    const boardList = board.map((id, i) => { const p = L.P(id); return `<div class="bb-row"><i>${i + 1}</i><span>${UI.plink(p)} <small class="muted">${p.pos} · ${p.age} · ${p.prof.arch}</small></span><span class="bb-btn"><a data-act="boardMove" data-id="${id}" data-d="-1" title="Move up">▲</a><a data-act="boardMove" data-id="${id}" data-d="1" title="Move down">▼</a><a data-act="boardAdd" data-id="${id}" title="Remove">✕</a></span></div>`; }).join('');
    return `${top}<div class="draft-grid"><div class="card"><div class="card-head"><h2>${g.season} Draft Prospects</h2>
      <span class="tag big">Scouting points: <b>${g.scoutPts}</b></span>
      <label>Budget <select data-chg="scoutLevel">${['Minimal (+1/wk)', 'Low (+1/wk)', 'Standard (+2/wk)', 'Elite (+3/wk)'].map((n, i) => `<option value="${i}" ${g.scoutLevel === i ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <span class="muted small">Your picks: ${esc(myPicks)}</span></div>
      <div class="filters"><input type="text" placeholder="Search name, school, archetype…" value="${esc(df.q)}" data-chg="df" data-k="q">
        <div class="seg">${[['all', 'All'], ['G', 'Guards'], ['F', 'Forwards'], ['B', 'Bigs'], ['PG', 'PG'], ['SG', 'SG'], ['SF', 'SF'], ['PF', 'PF'], ['C', 'C']].map(([k, n]) => `<button class="btn sm ${df.pos === k ? 'on' : ''}" data-act="dfPos" data-k="${k}">${n}</button>`).join('')}</div>
        <label class="switch"><input type="checkbox" data-chg="df" data-k="star" ${df.star ? 'checked' : ''}> Watchlist only</label><span class="muted small">${pros.length} prospects · click any column to sort</span></div>
      ${UI.table('draft', cols, pros, { sort: { k: 'my', d: 1 }, cls: 'draft', rowCls: p => (board.includes(p.id) ? 'onboard ' : '') + (p.sc.star ? 'starred' : '') })}
      <div class="muted small tips">Ratings are hidden. You see your scouts' estimated ranges; each scouting trip narrows them (and can change your read). Points refill weekly in the season, with a bonus before the draft. The Draft Combine (start of the playoffs) adds measurements for everyone. "Mock" is the public media ranking that AI teams roughly follow.</div></div>
      <div class="card sticky bigboard"><h3>My big board</h3><div class="muted small">Rank the players you want. When you're on the clock, "Take top of my board" (and auto-draft) picks the highest available.</div>${boardList || '<div class="muted small" style="margin-top:8px">Empty. Use "+ Board" on prospects.</div>'}</div></div>`;
  };
  CHG.df = el => { const k = el.dataset.k; df[k] = el.type === 'checkbox' ? el.checked : el.value; render(); };
  ACT.dfPos = d => { df.pos = d.k; render(); };
  ACT.starPro = d => { const p = L.P(+d.id); p.sc.star = !p.sc.star; render(); };
  ACT.boardAdd = d => { const g = G(); g.board = g.board || []; const id = +d.id; const i = g.board.indexOf(id); if (i >= 0) g.board.splice(i, 1); else g.board.push(id); if (document.querySelector('.modal')) UI.playerModal(id); else render(); };
  ACT.boardMove = d => { const b = G().board, id = +d.id, i = b.indexOf(id), j = i + (+d.d); if (j < 0 || j >= b.length) return; [b[i], b[j]] = [b[j], b[i]]; render(); };
  ACT.scout = d => { const err = L.scout(+d.id); if (err) return toast(err, 'bad'); if (document.querySelector('.modal')) UI.playerModal(+d.id); else render(); };
  CHG.scoutLevel = el => { G().scoutLevel = +el.value; };
  ACT.draftPick = d => { L.draftPlayer(+d.id); closeModal(); render(); toast(`You drafted ${esc(L.P(+d.id).name)}!`, 'good'); };
  ACT.autoPick = () => { L.aiDraftPick(); render(); };
  ACT.simToMyPick = () => { const g = G(); while (!L.draftDone() && g.draft.order[g.draft.idx].owner !== g.userTid) L.aiDraftPick(); render(); };
  ACT.simDraftAll = () => { while (!L.draftDone()) L.aiDraftPick(); render(); };
  ACT.finishDraft = () => {
    if (!L.draftDone()) { const g = G(); if (g.draft.order.slice(g.draft.idx).some(o => o.owner === g.userTid)) { go('draft'); return toast('You still have picks to make.', 'bad'); } while (!L.draftDone()) L.aiDraftPick(); }
    L.finishDraft(); L.save(); go('fa');
  };

  // ---------- contracts: re-sign + free agency ----------
  const faf = { pos: 'all', minOvr: 0 };
  VIEWS.fa = () => {
    const g = G();
    const base = [
      { k: 'head', l: '', ns: true, h: p => head(p, 30) },
      { k: 'name', l: 'Player', v: p => p.last || p.name, h: p => plink(p) },
      { k: 'pos', l: 'Pos', v: p => U.posOrder[p.pos], h: p => p.pos },
      { k: 'age', l: 'Age', v: p => p.age, h: p => p.age },
      { k: 'ovr', l: 'OVR', v: p => p.ovr, h: p => ovr(p.ovr) },
      { k: 'pot', l: 'POT', v: p => p.pot, h: p => ovr(p.pot, 'pot') },
      { k: 'arch', l: 'Archetype', v: p => X.archetype(p), h: p => `<span class="arch">${X.archetype(p)}</span>` },
    ];
    if (g.phase === 'resign') {
      const mine = g.expiring.map(L.P).filter(p => p.tid === g.userTid);
      const cols = base.concat([
        { k: 'mood', l: 'Mood', v: p => p.mood ?? 65, h: p => UI.moodTag(p) },
        { k: 'sal', l: 'Current', v: p => p.sal, h: p => U.money(p.sal) },
        { k: 'ask', l: 'Asking', v: p => p.ask.sal, h: p => { const m = L.moodMult(p); return m > 5 ? '<span class="neg">Won\'t re-sign</span>' : `<b>${U.money(Math.round(p.ask.sal * m / 10000) * 10000)}</b> × ${p.ask.yrs}y`; } },
        { k: 'offer', l: 'Your offer', ns: true, h: p => offerForm(p, L.moodMult(p)) },
        { k: 'act', l: '', ns: true, h: p => `<button class="btn sm primary" data-act="offer" data-id="${p.id}" data-kind="resign">Offer</button> <button class="btn sm ghost" data-act="letGo" data-id="${p.id}">Let walk</button>` },
      ]);
      return `<div class="card"><div class="card-head"><h2>Re-sign your players</h2><button class="btn primary" data-act="startFA">Open free agency →</button></div>
        <div class="muted small">You hold Bird rights, so you can exceed the cap to re-sign your own players. Unsigned players hit free agency. Happy players give a hometown discount; unhappy ones want more, and furious ones won't re-sign at all.</div>
        ${UI.table('resign', cols, mine, { sort: { k: 'ovr', d: -1 }, empty: 'No expiring contracts.' })}</div>`;
    }
    const fas = L.freeAgents().filter(p => (faf.pos === 'all' || p.pos === faf.pos) && p.ovr >= faf.minOvr);
    const space = L.CAP - L.payroll(g.userTid);
    const cols = base.concat([
      { k: 'prev', l: 'Last team', v: p => p.prevTid != null ? L.team(p.prevTid).abbr : '', h: p => p.prevTid != null && L.team(p.prevTid) ? L.team(p.prevTid).abbr : '-' },
      { k: 'ask', l: 'Asking', v: p => p.ask.sal, h: p => `<b>${U.money(p.ask.sal)}</b> × ${p.ask.yrs}y` },
      { k: 'offer', l: 'Your offer', ns: true, h: p => offerForm(p, 1) },
      { k: 'act', l: '', ns: true, h: p => `<button class="btn sm primary" data-act="offer" data-id="${p.id}" data-kind="fa">Sign</button>` },
    ]);
    return `<div class="card"><div class="card-head"><h2>Free Agents</h2>${g.phase === 'fa' ? '<button class="btn primary" data-act="newSeason">Start next season →</button>' : ''}${L.roster(g.userTid).length < L.ROSTER_MIN ? '<button class="btn" data-act="autoFill">Fill roster to 13 (min deals)</button>' : ''}
      <span class="muted">Roster ${L.roster(g.userTid).length}/${L.ROSTER_MAX} · Cap space ${space > 0 ? U.money(space) : 'none (minimum deals only)'}</span></div>
      <div class="filters"><div class="seg">${['all', 'PG', 'SG', 'SF', 'PF', 'C'].map(k => `<button class="btn sm ${faf.pos === k ? 'on' : ''}" data-act="fafPos" data-k="${k}">${k === 'all' ? 'All' : k}</button>`).join('')}</div><label>Min OVR <input type="number" value="${faf.minOvr}" data-chg="fafOvr"></label><span class="muted small">${fas.length} free agents</span></div>
      <div class="muted small">${g.phase === 'fa' ? 'Other teams sign players when you start the next season.' : 'In-season free agents: released players and undrafted rookies.'} Minimum contracts (${U.money(L.MIN_SAL)}) can always be offered if you have a roster spot.</div>
      ${UI.table('fa', cols, fas, { sort: { k: 'ovr', d: -1 }, limit: 150, empty: 'No free agents available.' })}</div>`;
  };
  ACT.fafPos = d => { faf.pos = d.k; render(); };
  CHG.fafOvr = el => { faf.minOvr = +el.value || 0; render(); };
  function offerForm(p, mult) {
    const a = p.ask || L.askFor(p);
    const sal = Math.round(a.sal * Math.min(mult || 1, 2) / 1e5) / 10;
    return `<span class="offer"><input type="number" step="0.1" min="${(L.MIN_SAL / 1e6).toFixed(2)}" value="${sal.toFixed(1)}" id="os-${p.id}">M × <select id="oy-${p.id}">${[1, 2, 3, 4, 5].map(y => `<option ${y === a.yrs ? 'selected' : ''}>${y}</option>`).join('')}</select>y</span>`;
  }
  ACT.offer = d => {
    const id = +d.id, p = L.P(id);
    const sal = Math.max(L.MIN_SAL, Math.round(parseFloat(document.getElementById('os-' + id).value) * 1e6));
    const yrs = +document.getElementById('oy-' + id).value;
    if (d.kind === 'resign') {
      if (L.moodMult(p) > 5) return toast(`${esc(p.name)} refuses to negotiate. He wants out.`, 'bad');
      if (L.resign(id, sal, yrs)) { toast(`${esc(p.name)} re-signed!`, 'good'); render(); }
      else toast(`${esc(p.name)} rejects the offer.`, 'bad');
    } else {
      const err = L.signFA(G().userTid, id, sal, yrs);
      if (err) toast(esc(err), 'bad'); else { toast(`${esc(p.name)} signed!`, 'good'); render(); }
    }
  };
  ACT.letGo = d => { const g = G(); const p = L.P(+d.id); p.letGo = true; toast(`${esc(p.name)} will become a free agent.`); g.expiring = g.expiring; render(); };
  ACT.autoFill = () => { const n = L.autoFill(G().userTid); render(); toast(n.length ? 'Signed: ' + esc(n.join(', ')) : 'No free agents available.', n.length ? 'good' : 'bad'); };
  ACT.startFA = () => { L.startFreeAgency(); L.save(); go('fa'); };
  ACT.newSeason = () => {
    const g = G();
    const n = L.roster(g.userTid).length;
    if (n > L.ROSTER_MAX) return toast(`You have ${n} players. Release down to ${L.ROSTER_MAX} first.`, 'bad');
    if (n < L.ROSTER_MIN) return toast(`You need at least ${L.ROSTER_MIN} players. Sign free agents or use “Fill roster”.`, 'bad');
    L.startNewSeason(); L.save(); UI.st.calMonth = null; go('home'); toast('New season started!', 'good');
  };

  // ---------- settings ----------
  VIEWS.settings = () => {
    setTimeout(fillSlots, 0);
    const s = G().settings;
    const sel = (k, opts) => `<select data-chg="setting" data-k="${k}">${opts.map(([v, n]) => `<option value="${v}" ${s[k] === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    return `<div class="card"><h2>Settings</h2><div class="form">
      <label>Clutch shot difficulty ${sel('clutch', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard'], ['legend', 'Hall of Fame']])}</label>
      <label>Trade AI ${sel('tradeDiff', [['easy', 'Generous'], ['normal', 'Realistic'], ['hard', 'Tough negotiators']])}</label>
      <label>Live match default speed ${sel('liveSpeed', [['1', 'Slow'], ['2', 'Normal'], ['4', 'Fast'], ['hl', 'Highlights only']])}</label>
      <label class="switch"><input type="checkbox" data-chg="pauseEvents" ${s.pauseEvents !== false ? 'checked' : ''}> Pause multi-day sims when a trade offer or player complaint arrives</label>
      <label class="switch"><input type="checkbox" data-chg="flag" data-k="firing" ${s.firing !== false ? 'checked' : ''}> Ownership can fire me (off = sandbox)</label>
      <label class="switch"><input type="checkbox" data-chg="flag" data-k="rest" ${s.rest !== false ? 'checked' : ''}> Back-to-backs and travel affect performance</label>
      </div><h3>Save slots</h3><div id="slots-box" class="muted small">Loading saves…</div>
      <h3>Save data</h3><div class="btnrow">
      <button class="btn" data-act="save">💾 Save now</button><button class="btn" data-act="exportSave">⬇ Export save</button><button class="btn" data-act="importPaste">⬆ Paste save</button>
      <label class="btn">⬆ Import file<input type="file" accept=".json" data-chg="importSave" hidden></label>
      <button class="btn danger" data-act="newGameConfirm">Start a new game</button></div>
      <div class="muted small">The game autosaves to this browser's database (IndexedDB) after every sim, with an automatic backup at each new phase of the season. Export to move a save to another device.</div>
      <h3>About the data</h3><div class="muted small">Rosters, contracts and injuries: ESPN, ${G().season - 1}-${String(G().season).slice(2)} season. Ratings are derived from real Basketball-Reference stats (2025-26 + 2026-27 to date: BPM, usage, shooting splits, rate stats), mapped onto a 2K-style 0–99 scale. Draft prospects are fictional.</div></div>`;
  };
  CHG.pauseEvents = el => { G().settings.pauseEvents = el.checked; L.save(); };
  CHG.flag = el => { G().settings[el.dataset.k] = el.checked; L.save(); toast('Saved.'); };
  // ----- save slots & backups (async: filled in after render) -----
  async function fillSlots() {
    const box = document.getElementById('slots-box'); if (!box || typeof Store === 'undefined') return;
    const slots = await Store.list(), cur = Store.current;
    const bks = cur ? await Store.backups(cur) : [];
    const when = t => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    box.classList.remove('muted', 'small');
    box.innerHTML = `<table class="tbl"><tr><th>Save</th><th>Season</th><th>Record</th><th>Last played</th><th></th></tr>${slots.map(m => `<tr class="${m.id === cur ? 'starter' : ''}"><td><b>${esc(m.name)}</b> ${m.id === cur ? '<span class="chip">current</span>' : ''}</td><td>${m.season - 1}-${String(m.season).slice(2)} · ${esc(m.phase)}</td><td>${m.w}-${m.l}</td><td>${when(m.updated)}</td>
      <td>${m.id === cur ? '' : `<button class="btn sm" data-act="slotLoad" data-id="${m.id}">Load</button><button class="btn sm danger" data-act="slotDel" data-id="${m.id}">Delete</button>`}</td></tr>`).join('')}</table>
      <div class="btnrow"><button class="btn sm" data-act="backupNow">Back up now</button><button class="btn sm" data-act="saveAsNew">Save as new slot</button></div>
      ${bks.length ? `<h4>Backups of this save</h4><table class="tbl">${bks.map(b => `<tr><td>${esc(b.label)}</td><td>${when(b.at)}</td><td>${(b.size / 1e6).toFixed(2)} MB</td><td><button class="btn sm" data-act="backupRestore" data-key="${esc(b.key)}">Restore</button></td></tr>`).join('')}</table>` : '<div class="muted small">No backups yet. One is made automatically each time the season moves to a new phase.</div>'}
      ${Store.idb ? '' : '<div class="muted small">IndexedDB is unavailable in this browser, so saves use limited local storage and backups are off.</div>'}`;
  }
  UI.fillSlots = fillSlots;
  ACT.slotLoad = async d => {
    if (!(await UI.ask('Load this save? Your current game is saved first.', 'Load save'))) return;
    L.save(); await Store.flush();
    const json = await Store.read(d.id); if (!json) return toast('Save not found.', 'bad');
    Store.setCurrent(d.id); L.load(json); UI.st.calMonth = null; go('home'); toast('Save loaded.', 'good');
  };
  ACT.slotDel = async d => { if (!(await UI.ask('Delete this save and its backups permanently?', 'Delete'))) return; await Store.remove(d.id); fillSlots(); toast('Save deleted.'); };
  ACT.backupNow = async () => { L.save(); await Store.flush(); const ok = await Store.backup(Store.current, L.exportSave(), 'Manual backup'); toast(ok ? 'Backup created.' : 'Backups need IndexedDB.', ok ? 'good' : 'bad'); fillSlots(); };
  ACT.saveAsNew = async () => { await Store.flush(); Store.setCurrent(Store.newId()); L.save(); await Store.flush(); toast('Saved to a new slot. You are now playing in the copy.', 'good'); fillSlots(); };
  ACT.backupRestore = async d => {
    if (!(await UI.ask('Restore this backup? Your current progress in this slot will be replaced.', 'Restore'))) return;
    const json = await Store.readBackup(d.key); if (!json) return toast('Backup not found.', 'bad');
    L.load(json); L.save(); UI.st.calMonth = null; go('home'); toast('Backup restored.', 'good');
  };
  CHG.setting = el => { G().settings[el.dataset.k] = el.value; L.save(); toast('Saved.'); };
  ACT.exportSave = () => {
    modal(`<h2>Export save</h2><div class="muted small">Copy this text and keep it somewhere safe. Paste it into “Import save” to restore.</div><textarea id="exp-txt" class="savebox" readonly>${esc(L.exportSave())}</textarea><div class="btnrow"><button class="btn primary" data-act="copySave">Copy to clipboard</button></div>`);
  };
  ACT.copySave = async () => { const t = document.getElementById('exp-txt'); try { await navigator.clipboard.writeText(t.value); toast('Copied!', 'good'); } catch (e) { t.select(); toast('Select-all is done — press Ctrl/Cmd+C to copy.'); } };
  ACT.importPaste = () => {
    modal(`<h2>Import save</h2><div class="muted small">Paste a previously exported save.</div><textarea id="imp-txt" class="savebox"></textarea><div class="btnrow"><button class="btn primary" data-act="doImport">Import</button></div>`);
  };
  ACT.doImport = () => { try { if (typeof Store !== 'undefined') Store.setCurrent(Store.newId()); L.load(document.getElementById('imp-txt').value.trim()); L.save(); closeModal(); go('home'); toast('Save imported.', 'good'); } catch (e) { toast('That text is not a valid save.', 'bad'); } };
  CHG.importSave = el => {
    const f = el.files[0]; if (!f) return;
    const rd = new FileReader(); rd.onload = () => { try { if (typeof Store !== 'undefined') Store.setCurrent(Store.newId()); L.load(rd.result); L.save(); go('home'); toast('Save imported.', 'good'); } catch (e) { toast('Could not read that file.', 'bad'); } }; rd.readAsText(f);
  };
  ACT.newGameConfirm = async () => { if (await UI.ask('Start a new game? Your current save stays in its slot; you can load it again from the start screen or Settings.', 'Start new game')) { L.save(); if (typeof Store !== 'undefined') { await Store.flush(); Store.setCurrent(null); } App.newGameScreen(); } };
  ACT.save = () => { const ok = L.save(); toast(ok ? 'Game saved.' : 'Save failed (storage full?) — try exporting.', ok ? 'good' : 'bad'); };

  // ---------- sim controls ----------
  // Time-sliced simulation: runs days in small batches inside animation frames so the page
  // stays responsive, shows a progress bar and can be stopped. Optionally pauses on events.
  let simStop = false;
  function busy(on, text, pct) {
    const el = document.getElementById('busy');
    el.style.display = on ? 'flex' : 'none';
    if (text) el.querySelector('.busy-t').textContent = text;
    const bar = el.querySelector('.busy-bar i');
    if (bar) bar.style.width = (pct == null ? 0 : Math.round(pct * 100)) + '%';
    el.querySelector('.busy-stop').style.display = on && pct != null ? '' : 'none';
  }
  ACT.simStop = () => { simStop = true; };
  async function simUntil(stopFn, label, total) {
    const g = G();
    const day0 = g.day, tid = g.userTid;
    const rec0 = L.standings()[tid]; const w0 = rec0.w, l0 = rec0.l;
    const offers0 = (g.offers || []).length, inbox0 = (g.inbox || []).filter(m => !m.read && (m.type === 'player' || m.type === 'offer')).length;
    simStop = false;
    busy(true, label || 'Simulating…', 0);
    let stopReason = null;
    while (g.phase === 'regular' || g.phase === 'playoffs') {
      if (stopFn()) break;
      const t0 = performance.now();
      const phase0 = g.phase;
      // batch days for ~25ms, then yield a frame
      while (performance.now() - t0 < 25 && !stopFn() && g.phase === phase0) { if (!L.simDay(false)) break; }
      if (g.phase !== phase0) break;
      if (g.settings.pauseEvents !== false) {
        if ((g.offers || []).length > offers0) { stopReason = 'A trade offer just came in.'; break; }
        if ((g.inbox || []).filter(m => !m.read && m.type === 'player').length > inbox0 && (g.inbox || [])[0] && g.inbox[0].type === 'player' && /trade|betrayed/.test(g.inbox[0].title)) { stopReason = g.inbox[0].title + '.'; break; }
      }
      if (simStop) { stopReason = 'Simulation stopped.'; break; }
      const pct = total ? Math.min(1, (g.day - day0) / total) : null;
      busy(true, `Simulating… ${U.fmtDate(L.dateOf(g.day), { month: 'short', day: 'numeric' })}`, pct == null ? 0 : pct);
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    }
    busy(false);
    L.save(); render();
    const r = L.standings()[tid], dw = r.w - w0, dl = r.l - l0;
    if (g.day - day0 > 1 && (dw || dl)) toast(`Simmed ${g.day - day0} days: you went <b>${dw}-${dl}</b>.${stopReason ? ' ' + esc(stopReason) : ''}`, dw >= dl ? 'good' : 'bad');
    else if (stopReason) toast(esc(stopReason));
    return stopReason;
  }
  ACT.simDays = d => { const g = G(), n = +d.n, end = g.day + n; simUntil(() => g.day >= end, null, n); };
  ACT.simTo = d => {
    const g = G();
    if (d.to === 'deadline') simUntil(() => g.day > g.deadlineDay, null, g.deadlineDay + 1 - g.day);
    else if (d.to === 'asb') simUntil(() => g.day >= g.asb[0], null, g.asb[0] - g.day);
    else if (d.to === 'playoffs') simUntil(() => g.phase !== 'regular', null, g.lastRegDay + 1 - g.day);
    else simUntil(() => g.phase !== 'playoffs', null, 60);
  };
  ACT.simNextGame = async () => {
    const g = G();
    const next = g.games.filter(x => !x.played && (x.h === g.userTid || x.a === g.userTid)).sort((a, b) => a.day - b.day)[0];
    const stop = await simUntil(() => { const ug = L.userGameOn(g.day); return ug && !ug.played; }, null, next ? Math.max(1, next.day - g.day) : null);
    const ug = L.userGameOn(g.day);
    if (!stop && ug && !ug.played) gamePrompt(ug);
  };
  ACT.simToGame = async d => {
    const g = G(); const gm = g.games.find(x => x.id === +d.gid);
    const stop = await simUntil(() => g.day >= gm.day, null, gm.day - g.day);
    if (!stop && !gm.played && gm.day === g.day) gamePrompt(gm);
  };
  ACT.simToDay = async d => {
    const g = G(), day = +d.day;
    const stop = await simUntil(() => g.day >= day, null, day - g.day);
    const ug = L.userGameOn(g.day);
    UI.st.calSel = g.day;
    render();
    if (!stop && ug && !ug.played) gamePrompt(ug);
  };
  ACT.playToday = () => { const ug = L.userGameOn(G().day); if (ug) gamePrompt(ug); };
  function gamePrompt(gm) {
    const g = G(), home = gm.h === g.userTid, opp = L.team(home ? gm.a : gm.h);
    modal(`<h2>Game day: ${home ? 'vs' : '@'} ${esc(opp.full)}</h2><div class="muted">${U.fmtDate(L.dateOf(gm.day), { weekday: 'long', month: 'long', day: 'numeric' })}${gm.po ? ' · ' + UI.poLabel(gm) : ''}</div>
      <div class="ng-teams">${logo(L.team(g.userTid), 70)}<div class="ng-vs">${home ? 'vs' : '@'}</div>${logo(opp, 70)}</div>
      <div class="btnrow center"><button class="btn primary big" data-act="playLive" data-gid="${gm.id}">▶ Play Live</button><button class="btn big" data-act="quickSim" data-gid="${gm.id}">⚡ Quick Sim</button><button class="btn big ghost" data-act="go" data-v="rotation">Set rotation first</button></div>`);
  }
  ACT.quickSim = d => {
    const g = G(); const gm = g.games.find(x => x.id === +d.gid);
    closeModal();
    L.simDay(false);
    L.save(); render();
    UI.boxScore(gm.id);
  };
  ACT.playLive = d => {
    const g = G(); const gm = g.games.find(x => x.id === +d.gid);
    closeModal();
    // sim the rest of today's league games first
    L.simDay(true);
    Live.start(gm);
  };
})();
