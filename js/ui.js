// ---------- Core UI: shell, tables, dashboard, inbox, calendar, roster, league pages, modals ----------
const UI = (() => {
  const $ = s => document.querySelector(s);
  const esc = U.esc;
  const st = { view: 'home', arg: null, calMonth: null, calSel: null, sorts: {}, tab: {}, statsSort: 'pts', busy: false, inboxSel: null, cmp: null };
  const ACT = {}, CHG = {};
  const G = () => L.G;

  // ---------- icons (inline SVG, stroke style) ----------
  const ICON_PATHS = {
    home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    inbox: 'M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 13h5l1 3h6l1-3h5',
    cal: 'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4',
    users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M17 11a3 3 0 1 0 0-6M22 21v-1a5 5 0 0 0-4-4.9',
    sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
    swap: 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
    pen: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
    dollar: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1',
    bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
    trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4',
    chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
    cross: 'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z',
    news: 'M4 5h13v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2zM17 9h3v10a2 2 0 0 1-2 2M8 9h5M8 13h5M8 17h3',
    book: 'M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z',
    gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .2-1.3-1.3.2-2-3-1-1 2h-1.8l-1-2-3 1 .2 2L6 7.2 4 7l-1 3 2 1v1.8l-2 1 1 3 2-.2L7.2 18 7 20l3 1 1-2h1.8l1 2 3-1-.2-2 1.2-1.2 2 .2 1-3-2-1z',
    save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
    play: 'M7 4l13 8-13 8z', next: 'M5 4l10 8-10 8zM17 4v16', star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  };
  const icon = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICON_PATHS[n] || ''}"/></svg>`;

  // ---------- small render helpers ----------
  const logo = (t, size = 28) => `<span class="tlogo" style="width:${size}px;height:${size}px;background:${t.color};color:${t.alt === '#ffffff' || t.alt === '#000000' ? '#fff' : t.alt};font-size:${size * 0.34}px">${esc(t.abbr)}<img src="https://a.espncdn.com/i/teamlogos/nba/500/${espnAbbr(t.abbr)}.png" onerror="this.remove()" loading="lazy" alt=""></span>`;
  function espnAbbr(a) { return ({ GSW: 'gs', NOP: 'no', NYK: 'ny', SAS: 'sa', UTA: 'utah', WAS: 'wsh' }[a] || a).toLowerCase(); }
  const head = (p, size = 40) => `<span class="head" style="width:${size}px;height:${size}px"><span class="init">${esc((p.first || p.name)[0] + (p.last || ' ')[0])}</span>${p.espn ? `<img src="https://a.espncdn.com/i/headshots/nba/players/full/${p.espn}.png" onerror="this.remove()" loading="lazy" alt="">` : ''}</span>`;
  const ovr = (o, cls = '') => `<span class="ovr ${cls}" style="background:${U.ovrColor(o)}">${o}</span>`;
  const plink = p => `<a class="plink" data-act="player" data-id="${p.id}">${esc(p.name)}</a>`;
  const tlink = tid => { const t = L.team(tid); return `<a class="tlink" data-act="team" data-tid="${tid}">${esc(t.abbr)}</a>`; };
  const injTag = p => p.inj && p.inj.games > 0 ? `<span class="tag red" title="${esc(p.inj.type)}">INJ ${p.inj.games}g</span>` : '';
  const moodTag = p => { const [n, c] = X.moodLabel(p.mood ?? 65); return `<span class="mood ${c}" title="Mood ${Math.round(p.mood ?? 65)}/100">${n}</span>`; };
  const tagsFor = p => `${injTag(p)}${p.exp === 0 ? '<span class="tag">R</span>' : ''}${p.tradeReq ? '<span class="tag red" title="Requested a trade">TR</span>' : ''}${p.block ? '<span class="tag orange" title="On the trading block">BLK</span>' : ''}`;
  function rec(tid, s) { s = s || L.standings(); const r = s[tid]; return `${r.w}-${r.l}`; }
  function perGame(p, key) {
    const s = p.st[key || L.seasonKey()] || p.st[String(G().season)];
    if (!s || !s.g) return null;
    const g = s.g;
    return { g, gs: s.gs, min: s.sec / 60 / g, pts: s.pts / g, reb: (s.orb + s.drb) / g, ast: s.ast / g, stl: s.stl / g, blk: s.blk / g, tov: s.tov / g, fg: s.fga ? s.fgm / s.fga : 0, tp: s.tpa ? s.tpm / s.tpa : 0, ft: s.fta ? s.ftm / s.fta : 0, tpm: s.tpm / g, pm: s.pm / g, ts: (s.fga + 0.44 * s.fta) ? s.pts / (2 * (s.fga + 0.44 * s.fta)) : 0, raw: s };
  }
  const tabs = (key, list, def) => {
    const cur = st.tab[key] || def || list[0][0];
    return { cur, html: `<div class="tabs">${list.map(([k, n]) => `<a class="${cur === k ? 'on' : ''}" data-act="tab" data-key="${key}" data-k="${k}">${n}</a>`).join('')}</div>` };
  };
  ACT.tab = d => { st.tab[d.key] = d.k; render(); };

  // ---------- sortable table helper ----------
  // cols: [{k, l, v: row => sort value, h: row => html, cls, t: title, ns: no-sort}]
  function table(id, cols, rows, opts) {
    opts = opts || {};
    const s = st.sorts[id] || opts.sort || {};
    const col = cols.find(c => c.k === s.k);
    let data = rows.slice();
    if (col && col.v) {
      const dir = s.d || 1;
      data.sort((a, b) => { const x = col.v(a), y = col.v(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir; });
    }
    if (opts.limit) data = data.slice(0, opts.limit);
    const th = cols.map(c => `<th class="${c.ns || !c.v ? '' : 'sortable'} ${s.k === c.k ? 'on' : ''} ${c.cls || ''}" ${c.t ? `title="${esc(c.t)}"` : ''} ${c.ns || !c.v ? '' : `data-act="tsort" data-t="${id}" data-k="${c.k}"`}>${c.l}${s.k === c.k ? (s.d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
    const body = data.map((r, i) => `<tr class="${opts.rowCls ? opts.rowCls(r) : ''}" ${opts.rowAttr ? opts.rowAttr(r) : ''}>${cols.map(c => `<td class="${c.cls || ''}">${c.h ? c.h(r, i) : esc(c.v(r))}</td>`).join('')}</tr>`).join('');
    return `<div class="tblwrap"><table class="tbl ${opts.cls || ''}"><thead><tr>${th}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="muted">${opts.empty || 'Nothing to show.'}</td></tr>`}</tbody></table></div>`;
  }
  ACT.tsort = d => {
    const cur = st.sorts[d.t] || {};
    if (cur.k === d.k) st.sorts[d.t] = { k: d.k, d: -(cur.d || 1) };
    else st.sorts[d.t] = { k: d.k, d: ['name', 'pos', 'team', 'school', 'arch'].includes(d.k) ? 1 : -1 };
    render();
  };

  function toast(msg, type) {
    const el = document.createElement('div'); el.className = 'toast ' + (type || ''); el.innerHTML = msg;
    $('#toasts').appendChild(el); setTimeout(() => el.classList.add('out'), 3600); setTimeout(() => el.remove(), 4200);
  }
  function modal(html, cls) {
    const root = $('#modal-root');
    const locked = /\blocked\b/.test(cls || '');
    root.innerHTML = `<div class="modal-bg" ${locked ? '' : 'data-act="closeModal"'}><div class="modal ${cls || ''}">${locked ? '' : '<button class="x" data-act="closeModal" aria-label="Close">✕</button>'}${html}</div></div>`;
  }
  function ask(msg, yes) {
    return new Promise(res => {
      const el = document.createElement('div'); el.className = 'ask-bg';
      el.innerHTML = `<div class="ask"><p>${esc(msg)}</p><div class="btnrow center"><button class="btn primary" data-a="1">${esc(yes || 'Yes')}</button><button class="btn" data-a="0">Cancel</button></div></div>`;
      el.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b && e.target !== el) return; e.stopPropagation(); el.remove(); res(!!(b && b.dataset.a === '1')); });
      document.body.appendChild(el);
    });
  }
  function closeModal() { $('#modal-root').innerHTML = ''; }
  ACT.closeModal = (d, el, e) => { if (el && el.classList.contains('modal-bg') && e && e.target !== el) return; closeModal(); };

  // ---------- shell ----------
  const NAV = [
    ['Front Office', [['home', 'home', 'Dashboard'], ['inbox', 'inbox', 'Inbox'], ['calendar', 'cal', 'Schedule']]],
    ['Team', [['roster', 'users', 'Roster'], ['rotation', 'sliders', 'Rotation & Tactics'], ['finances', 'dollar', 'Finances']]],
    ['Transactions', [['trade', 'swap', 'Trades'], ['draft', 'search', 'Draft & Scouting'], ['fa', 'pen', 'Free Agency']]],
    ['League', [['standings', 'list', 'Standings'], ['power', 'bolt', 'Power Rankings'], ['playoffs', 'trophy', 'Playoffs'], ['stats', 'chart', 'Stats'], ['teams', 'shield', 'Teams'], ['injuries', 'cross', 'Injuries'], ['news', 'news', 'News & Moves'], ['history', 'book', 'History & Awards']]],
    ['', [['settings', 'gear', 'Settings']]],
  ];
  function badges() {
    const g = G();
    return { inbox: (g.inbox || []).filter(m => !m.read).length, trade: (g.offers || []).length };
  }
  function shell() {
    const g = G(), t = L.team(g.userTid);
    document.documentElement.style.setProperty('--team', t.color);
    document.documentElement.style.setProperty('--team2', t.alt);
    const s = L.standings();
    const phaseLabel = { regular: 'Regular Season', playoffs: 'Playoffs', draft: 'Draft', resign: 'Re-signing', fa: 'Free Agency' }[g.phase];
    const conf = g.owner ? Math.round(g.owner.conf) : null;
    $('#topbar').innerHTML = `
      <div class="tb-team">${logo(t, 40)}<div><div class="tb-name">${esc(t.full)}</div><div class="tb-sub">${rec(g.userTid, s)} · ${phaseLabel} · ${g.season - 1}-${String(g.season).slice(2)}${conf != null ? ` · <span title="Owner confidence">Owner ${conf}</span>` : ''}</div></div></div>
      <div class="tb-date">${g.phase === 'regular' || g.phase === 'playoffs' ? U.fmtDate(L.dateOf(g.day), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'Offseason'}</div>
      <div class="tb-actions">${simControls()}</div>`;
    const b = badges();
    $('#side').innerHTML = NAV.map(([grp, items]) => `<div class="navgrp">${grp ? `<div class="navh">${grp}</div>` : ''}${items.map(([v, i, n]) => `<a class="nav ${st.view === v ? 'on' : ''}" data-act="go" data-v="${v}">${icon(i)}<span>${n}</span>${b[v] ? `<em class="badge">${b[v]}</em>` : ''}</a>`).join('')}</div>`).join('');
  }
  function simControls() {
    const g = G();
    if (g.phase === 'regular' || g.phase === 'playoffs') {
      const ug = L.userGameOn(g.day);
      const main = ug && !ug.played ? `<button class="btn primary" data-act="playToday">${icon('play', 16)} Play Today's Game</button>` : `<button class="btn primary" data-act="simNextGame">${icon('next', 16)} To Next Game</button>`;
      return `${main}
        <div class="dd"><button class="btn">Sim ▾</button><div class="dd-menu">
          <a data-act="simDays" data-n="1">Sim 1 day</a><a data-act="simDays" data-n="7">Sim 1 week</a><a data-act="simDays" data-n="30">Sim 1 month</a>
          ${g.phase === 'regular' && g.day < g.asb[0] ? '<a data-act="simTo" data-to="asb">Sim to All-Star break</a>' : ''}
          ${g.phase === 'regular' && g.day <= g.deadlineDay ? '<a data-act="simTo" data-to="deadline">Sim to trade deadline</a>' : ''}
          ${g.phase === 'regular' ? '<a data-act="simTo" data-to="playoffs">Sim to playoffs</a>' : '<a data-act="simTo" data-to="end">Sim to end of playoffs</a>'}
        </div></div>
        <button class="btn ghost icon" data-act="save" title="Save game">${icon('save', 16)}</button>`;
    }
    const next = { draft: L.draftDone() ? ['finishDraft', 'Finish Draft →'] : ['go', 'Go to Draft'], resign: ['startFA', 'Start Free Agency →'], fa: ['newSeason', 'Start Next Season →'] }[g.phase];
    return `<button class="btn primary" data-act="${next[0]}" data-v="draft">${next[1]}</button><button class="btn ghost icon" data-act="save" title="Save game">${icon('save', 16)}</button>`;
  }
  function render() {
    if (!G()) return;
    const fn = VIEWS[st.view] || VIEWS.home;
    const html = fn(st.arg);
    shell();
    $('#main').innerHTML = html;
    if (G().fired && !document.querySelector('#modal-root .fired')) firedModal();
  }
  function go(v, arg) { st.view = v; st.arg = arg; render(); window.scrollTo(0, 0); }
  ACT.go = d => go(d.v, d.arg);

  const VIEWS = {};

  // ---------- dashboard ----------
  VIEWS.home = () => {
    const g = G(), tid = g.userTid, t = L.team(tid);
    const s = L.standings();
    const confR = L.confRank(t.conf, s);
    const rank = confR.findIndex(r => r.tid === tid) + 1;
    const next = g.games.filter(x => !x.played && (x.h === tid || x.a === tid)).sort((a, b) => a.day - b.day)[0];
    const last = g.games.filter(x => x.played && (x.h === tid || x.a === tid)).sort((a, b) => b.day - a.day).slice(0, 8).reverse();
    const r = L.roster(tid).sort((a, b) => b.ovr - a.ovr);
    let nextHtml = '<div class="muted">No upcoming games.</div>';
    if (g.phase !== 'regular' && g.phase !== 'playoffs') nextHtml = offseasonCard();
    else if (next) {
      const home = next.h === tid, oid = home ? next.a : next.h, opp = L.team(oid);
      const today = next.day === g.day;
      const pr = X.powerRankings(), pRank = x => pr.findIndex(q => q.tid === x) + 1;
      nextHtml = `<div class="nextgame">
        <div class="ng-date">${today ? 'TODAY' : U.fmtDate(L.dateOf(next.day), { weekday: 'long', month: 'short', day: 'numeric' })}${next.po ? ' · ' + poLabel(next) : ''}</div>
        <div class="ng-teams">
          <div class="ng-t">${logo(t, 64)}<b>${esc(t.name)}</b><span>${rec(tid, s)} · OVR ${L.teamOvr(tid)} · Power #${pRank(tid)}</span></div>
          <div class="ng-vs">${home ? 'vs' : '@'}</div>
          <div class="ng-t">${logo(opp, 64)}<b>${esc(opp.name)}</b><span>${rec(oid, s)} · OVR ${L.teamOvr(oid)} · Power #${pRank(oid)}</span></div>
        </div>
        <div class="ng-btns">${today ? `<button class="btn primary big" data-act="playLive" data-gid="${next.id}">${icon('play')} Play Live</button><button class="btn big" data-act="quickSim" data-gid="${next.id}">Quick Sim</button>` : `<button class="btn primary big" data-act="simToGame" data-gid="${next.id}">${icon('next')} Sim to this game</button>`}</div>
      </div>`;
    }
    const lastHtml = last.map(x => { const us = x.h === tid, w = us ? x.hs > x.as : x.as > x.hs; return `<div class="res ${w ? 'w' : 'l'}" data-act="box" data-gid="${x.id}" title="${us ? 'vs' : '@'} ${L.team(us ? x.a : x.h).full}"><b>${w ? 'W' : 'L'}</b><span>${us ? x.hs : x.as}-${us ? x.as : x.hs}</span><small>${us ? '' : '@'}${L.team(us ? x.a : x.h).abbr}</small></div>`; }).join('') || '<div class="muted">No games played yet.</div>';
    const keyPlayers = r.slice(0, 8).map(p => { const pg = perGame(p); return `<tr><td>${head(p, 28)}</td><td>${plink(p)} ${tagsFor(p)}</td><td>${p.pos}</td><td>${ovr(p.ovr)}</td><td>${pg ? U.f1(pg.pts) : '-'}</td><td>${pg ? U.f1(pg.reb) : '-'}</td><td>${pg ? U.f1(pg.ast) : '-'}</td><td>${moodTag(p)}</td></tr>`; }).join('');
    const confHtml = confR.slice(0, 10).map((x, i) => `<tr class="${x.tid === tid ? 'me' : ''} ${i === 5 ? 'cut' : ''} ${i === 9 ? 'cut2' : ''}"><td>${i + 1}</td><td>${logo(L.team(x.tid), 20)} ${tlink(x.tid)}</td><td>${x.w}-${x.l}</td><td>${(i ? ((confR[0].w - x.w + x.l - confR[0].l) / 2).toFixed(1) : '-')}</td></tr>`).join('');
    const unread = (g.inbox || []).filter(m => !m.read).slice(0, 4);
    const inboxHtml = unread.length ? unread.map(m => `<div class="msg-mini" data-act="openMsg" data-id="${m.id}"><span class="mt ${m.type}">${MSG_LABEL[m.type] || m.type}</span><b>${esc(m.title)}</b></div>`).join('') : '<div class="muted small">No unread messages.</div>';
    const o = g.owner;
    const ownerHtml = o ? `<div class="owner"><div class="conf"><div class="confbar"><i style="width:${o.conf}%;background:${o.conf >= 60 ? 'var(--good)' : o.conf >= 30 ? '#ffb300' : 'var(--bad)'}"></i></div><b>${Math.round(o.conf)}</b></div><div class="muted small">Season goals: <b>${o.wins}+ wins</b> · <b>${X.GOAL_NAME[o.round]}</b>${o.youth ? ' · develop youth' : ''}</div></div>` : '';
    const newsHtml = g.news.slice(0, 10).map(n => `<div class="news ${n.type}"><span>${n.date ? U.fmtDate(n.date) : ''}</span>${esc(n.text)}</div>`).join('');
    return `<div class="dash">
      <div class="card hero">${nextHtml}</div>
      <div class="card"><h3>Team snapshot</h3>
        <div class="kpis"><div><b>${rec(tid, s)}</b><span>Record</span></div><div><b>#${rank}</b><span>${t.conf}</span></div><div><b>${L.teamOvr(tid)}</b><span>Team OVR</span></div><div><b>${U.money(L.payroll(tid))}</b><span>Payroll</span></div></div>
        <h4>Owner confidence</h4>${ownerHtml}
        <h4>Recent results</h4><div class="results">${lastHtml}</div></div>
      <div class="card"><div class="card-head"><h3>Inbox</h3><a class="more" data-act="go" data-v="inbox">Open inbox →</a></div>${inboxHtml}
        ${(g.offers || []).length ? `<div class="btnrow"><button class="btn sm warn" data-act="go" data-v="trade" data-arg="offers">${g.offers.length} trade offer${g.offers.length > 1 ? 's' : ''} waiting</button></div>` : ''}
        <h4>${t.conf}ern Conference</h4><table class="tbl compact">${confHtml}</table></div>
      <div class="card"><h3>Key players</h3><table class="tbl"><tr><th></th><th>Player</th><th>Pos</th><th>OVR</th><th>PTS</th><th>REB</th><th>AST</th><th>Mood</th></tr>${keyPlayers}</table></div>
      <div class="card"><h3>League news</h3><div class="newslist">${newsHtml}</div></div>
    </div>`;
  };
  function poLabel(g) { if (!g.po) return ''; if (g.po.playin) return 'Play-In'; const names = ['', 'First Round', 'Conf. Semifinals', 'Conf. Finals', 'NBA Finals']; return `${names[g.po.round]} · Game ${g.po.game}`; }
  function offseasonCard() {
    const g = G();
    const msg = { draft: L.draftDone() ? 'The draft is complete.' : `The ${g.season} NBA Draft is underway.`, resign: 'Re-sign your expiring players before free agency opens.', fa: 'Free agency is open. Sign players, then start the next season.' }[g.phase];
    const btn = { draft: `<button class="btn primary big" data-act="go" data-v="draft">Go to Draft Board</button>`, resign: `<button class="btn primary big" data-act="go" data-v="fa">Manage Contracts</button>`, fa: `<button class="btn primary big" data-act="go" data-v="fa">Free Agent Market</button>` }[g.phase];
    return `<div class="nextgame"><div class="ng-date">OFFSEASON</div><h2>${msg}</h2><div class="ng-btns">${btn}</div></div>`;
  }

  // ---------- inbox ----------
  const MSG_LABEL = { offer: 'Trade offer', owner: 'Owner', player: 'Player', scout: 'Scouting', league: 'League' };
  VIEWS.inbox = () => {
    const g = G(), msgs = g.inbox || [];
    let sel = msgs.find(m => m.id === st.inboxSel) || msgs[0];
    if (sel && !sel.read) sel.read = true;
    const list = msgs.map(m => `<div class="msg ${m.read ? '' : 'unread'} ${sel && m.id === sel.id ? 'on' : ''}" data-act="openMsg" data-id="${m.id}"><span class="mt ${m.type}">${MSG_LABEL[m.type] || m.type}</span><b>${esc(m.title)}</b><small>${m.date ? U.fmtDate(m.date) : (m.season - 1) + '-' + String(m.season).slice(2) + ' offseason'}</small></div>`).join('');
    let body = '<div class="muted">Your inbox is empty.</div>';
    if (sel) {
      let extra = '';
      if (sel.offer) {
        const o = (g.offers || []).find(x => x.id === sel.offer);
        extra = o ? offerCard(o) : '<div class="muted small">This offer has expired or was withdrawn.</div>';
      }
      if (sel.pid && L.P(sel.pid)) extra += `<div class="btnrow"><button class="btn" data-act="player" data-id="${sel.pid}">View ${esc(L.P(sel.pid).name)}</button></div>`;
      body = `<div class="msg-full"><span class="mt ${sel.type}">${MSG_LABEL[sel.type] || sel.type}</span><h2>${esc(sel.title)}</h2><div class="muted small">${sel.date ? U.fmtDate(sel.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : ''}</div><div class="msg-body">${esc(sel.body).replace(/\n/g, '<br>')}</div>${extra}</div>`;
    }
    return `<div class="inbox"><div class="card msglist"><div class="card-head"><h3>Inbox</h3><button class="btn sm ghost" data-act="readAll">Mark all read</button></div>${list || '<div class="muted">No messages.</div>'}</div><div class="card">${body}</div></div>`;
  };
  ACT.openMsg = d => { st.inboxSel = d.id; go('inbox'); };
  ACT.readAll = () => { (G().inbox || []).forEach(m => m.read = true); render(); };
  function offerCard(o) {
    const g = G();
    const give = o.give.map(L.P), get = o.get.map(L.P);
    const pk = ids => ids.map(id => g.picks.find(p => p.id === id)).filter(Boolean);
    const line = p => `<div class="oline">${head(p, 26)} ${plink(p)} <span class="muted small">${p.pos} · ${p.age}y · ${U.money(p.sal)} × ${p.yrs}</span> ${ovr(p.ovr)}</div>`;
    const pline = pkk => `<div class="oline"><span class="pick">${esc(T.pickDesc(pkk))}</span></div>`;
    return `<div class="offer-card"><div class="oc-side"><h4>You get from ${logo(L.team(o.tid), 20)} ${esc(L.team(o.tid).abbr)}</h4>${give.map(line).join('')}${pk(o.givePk).map(pline).join('')}</div>
      <div class="oc-side"><h4>You give</h4>${get.map(line).join('')}${pk(o.getPk).map(pline).join('')}</div>
      <div class="btnrow"><button class="btn primary" data-act="offerAccept" data-id="${o.id}">Accept</button><button class="btn" data-act="offerOpen" data-id="${o.id}">Negotiate in trade machine</button><button class="btn ghost" data-act="offerDecline" data-id="${o.id}">Decline</button>
      <span class="muted small">Expires ${U.fmtDate(L.dateOf(o.expires))}</span></div></div>`;
  }

  // ---------- calendar ----------
  VIEWS.calendar = () => {
    const g = G();
    const allDays = g.games.map(x => x.day);
    const maxDay = Math.max(...allDays, g.day);
    const cur = L.dateOf(g.day);
    if (!st.calMonth) st.calMonth = cur.slice(0, 7);
    const [yy, mm] = st.calMonth.split('-').map(Number);
    const first = `${st.calMonth}-01`;
    const startDow = U.dow(first);
    const daysIn = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const firstMonth = L.dateOf(0).slice(0, 7), lastMonth = L.dateOf(maxDay).slice(0, 7);
    const s = L.standings();
    let cells = '', mw = 0, ml = 0;
    for (let i = 0; i < startDow; i++) cells += '<div class="cal-cell empty"></div>';
    for (let d = 1; d <= daysIn; d++) {
      const iso = `${st.calMonth}-${String(d).padStart(2, '0')}`;
      const day = L.daysBetween(g.start, iso);
      const games = L.gamesOn(day);
      const ug = games.find(x => x.h === g.userTid || x.a === g.userTid);
      let inner = '';
      if (ug) {
        const home = ug.h === g.userTid, opp = L.team(home ? ug.a : ug.h);
        let res = '';
        if (ug.played) { const w = home ? ug.hs > ug.as : ug.as > ug.hs; w ? mw++ : ml++; res = `<div class="cal-res ${w ? 'w' : 'l'}">${w ? 'W' : 'L'} ${home ? ug.hs : ug.as}-${home ? ug.as : ug.hs}</div>`; }
        else res = `<div class="cal-res">${rec(home ? ug.a : ug.h, s)}</div>`;
        inner = `<div class="cal-game ${ug.po ? 'po' : ''} ${home ? 'home' : 'away'}">${logo(opp, 28)}<div><b>${home ? 'vs' : '@'} ${opp.abbr}</b>${res}</div></div>`;
      }
      const isToday = day === g.day;
      const past = day < g.day;
      const special = day === g.deadlineDay ? '<div class="cal-tag">Trade deadline</div>' : g.asb && day === g.asb[0] ? '<div class="cal-tag">All-Star break</div>' : '';
      cells += `<div class="cal-cell ${isToday ? 'today' : ''} ${past ? 'past' : ''} ${ug ? 'has' : ''} ${st.calSel === day ? 'sel' : ''}" data-act="calSel" data-day="${day}">
        <div class="cal-d">${d}${games.length ? `<span class="cal-n">${games.length}</span>` : ''}</div>${special}${inner}</div>`;
    }
    const sel = st.calSel != null ? st.calSel : g.day;
    return `<div class="grid-cal">
      <div class="card"><div class="cal-head">
        <button class="btn" data-act="calNav" data-d="-1" ${st.calMonth <= firstMonth ? 'disabled' : ''}>◀</button>
        <h2>${new Date(first + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
        <button class="btn" data-act="calNav" data-d="1" ${st.calMonth >= lastMonth ? 'disabled' : ''}>▶</button>
        <button class="btn ghost" data-act="calToday">Today</button>${mw + ml ? `<span class="muted">This month: <b>${mw}-${ml}</b></span>` : ''}</div>
        <div class="cal-dow">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x => `<div>${x}</div>`).join('')}</div>
        <div class="cal-grid">${cells}</div>
        <div class="muted small">Click any day to see every game. “Sim to here” simulates everything up to that date; your games in between are quick-simmed.</div>
      </div>
      <div class="card sticky">${dayPanel(sel, s)}</div></div>`;
  };
  function dayPanel(day, s) {
    const g = G();
    const games = L.gamesOn(day);
    const iso = L.dateOf(day);
    let h = `<h3>${U.fmtDate(iso, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</h3>`;
    if (day > g.day && (g.phase === 'regular' || g.phase === 'playoffs')) {
      const ug = games.find(x => x.h === g.userTid || x.a === g.userTid);
      h += `<div class="btnrow"><button class="btn primary" data-act="simToDay" data-day="${day}">${icon('next', 16)} Sim to here${ug ? ' (then play your game)' : ''}</button></div>`;
    }
    if (day === g.day && L.userGameOn(day) && !L.userGameOn(day).played) h += `<div class="btnrow"><button class="btn primary" data-act="playLive" data-gid="${L.userGameOn(day).id}">${icon('play', 16)} Play Live</button><button class="btn" data-act="quickSim" data-gid="${L.userGameOn(day).id}">Quick Sim</button></div>`;
    if (!games.length) return h + '<div class="muted">No games scheduled.</div>';
    h += games.map(x => {
      const H = L.team(x.h), A = L.team(x.a), me = x.h === g.userTid || x.a === g.userTid;
      const top = x.top ? x.top.map(t => t ? `${esc(L.P(t[0]) ? L.P(t[0]).last : '')} ${t[1]}` : '').join(' · ') : '';
      return `<div class="dg ${me ? 'me' : ''}" ${x.played ? `data-act="box" data-gid="${x.id}"` : ''}>
        <div class="dg-row">${logo(A, 24)} <span class="dg-n">${esc(A.name)} <small>${rec(x.a, s)}</small></span><b class="${x.played && x.as > x.hs ? 'win' : ''}">${x.played ? x.as : ''}</b></div>
        <div class="dg-row">${logo(H, 24)} <span class="dg-n">${esc(H.name)} <small>${rec(x.h, s)}</small></span><b class="${x.played && x.hs > x.as ? 'win' : ''}">${x.played ? x.hs : ''}</b></div>
        <div class="dg-foot">${x.po ? poLabel(x) + ' · ' : ''}${x.played ? 'Final' + (x.ot ? ' / ' + (x.ot > 1 ? x.ot : '') + 'OT' : '') + ' · ' + top : 'Scheduled'}</div></div>`;
    }).join('');
    return h;
  }
  ACT.calSel = d => { st.calSel = +d.day; render(); };
  ACT.calNav = d => { const [y, m] = st.calMonth.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1 + (+d.d), 1)); st.calMonth = dt.toISOString().slice(0, 7); render(); };
  ACT.calToday = () => { st.calMonth = L.dateOf(G().day).slice(0, 7); st.calSel = G().day; render(); };

  // ---------- box score ----------
  function boxScore(gid) {
    const g = G().games.find(x => x.id === gid);
    if (!g) return;
    const H = L.team(g.h), A = L.team(g.a);
    const qs = g.qs ? g.qs : null;
    const qh = qs ? `<table class="tbl qs"><tr><th></th>${qs[0].map((_, i) => `<th>${i < 4 ? 'Q' + (i + 1) : 'OT' + (i - 3)}</th>`).join('')}<th>T</th></tr>
      <tr><td>${A.abbr}</td>${qs[1].map(x => `<td>${x || 0}</td>`).join('')}<td><b>${g.as}</b></td></tr>
      <tr><td>${H.abbr}</td>${qs[0].map(x => `<td>${x || 0}</td>`).join('')}<td><b>${g.hs}</b></td></tr></table>` : '';
    const side = (lines, t) => {
      if (!lines) return '<div class="muted">Full box score no longer stored for this game.</div>';
      const rows = lines.slice().sort((a, b) => b[17] - a[17] || b[1] - a[1]).map(l => {
        const p = L.P(l[0]); if (!p) return '';
        return `<tr class="${l[17] ? 'starter' : ''}"><td>${plink(p)}</td><td>${Math.round(l[1] / 60)}</td><td><b>${l[2]}</b></td><td>${l[3]}-${l[4]}</td><td>${l[5]}-${l[6]}</td><td>${l[7]}-${l[8]}</td><td>${l[9] + l[10]}</td><td>${l[11]}</td><td>${l[12]}</td><td>${l[13]}</td><td>${l[14]}</td><td>${l[15]}</td><td>${l[16] > 0 ? '+' + l[16] : l[16]}</td></tr>`;
      }).join('');
      const tot = lines.reduce((a, l) => { for (let i = 2; i <= 15; i++) a[i] = (a[i] || 0) + l[i]; return a; }, []);
      return `<h4>${logo(t, 22)} ${esc(t.full)}</h4><table class="tbl box"><tr><th>Player</th><th>MIN</th><th>PTS</th><th>FG</th><th>3P</th><th>FT</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th><th>PF</th><th>+/-</th></tr>${rows}
        <tr class="tot"><td>Team</td><td></td><td>${tot[2]}</td><td>${tot[3]}-${tot[4]} (${U.pct(tot[3], tot[4])}%)</td><td>${tot[5]}-${tot[6]}</td><td>${tot[7]}-${tot[8]}</td><td>${tot[9] + tot[10]}</td><td>${tot[11]}</td><td>${tot[12]}</td><td>${tot[13]}</td><td>${tot[14]}</td><td>${tot[15]}</td><td></td></tr></table>`;
    };
    const me = g.h === G().userTid || g.a === G().userTid;
    modal(`<h2>${esc(A.full)} ${g.as} @ ${esc(H.full)} ${g.hs}${g.ot ? ' (OT)' : ''}</h2><div class="muted">${U.fmtDate(L.dateOf(g.day), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}${g.po ? ' · ' + poLabel(g) : ''}</div>${qh}${me ? analysisHtml(g) : ''}${side(g.box && g.box[1], A)}${side(g.box && g.box[0], H)}`, 'wide');
  }
  ACT.box = d => boxScore(+d.gid);
  function analysisHtml(g) {
    const a = X.analyze(g); if (!a) return '';
    return `<div class="ana ${a.won ? 'won' : 'lost'}"><h4>Post-game analysis: ${esc(a.headline)}</h4>
      <table class="tbl"><tr><th>Four factors</th><th>${esc(a.usAbbr)}</th><th>${esc(a.themAbbr)}</th><th>Point swing</th></tr>${a.factors.map(f => `<tr><td>${f.k}</td><td>${f.us}</td><td>${f.them}</td><td class="imp ${f.pts > 0 ? 'pos' : f.pts < 0 ? 'neg' : ''}">${f.pts > 0 ? '+' : ''}${f.pts}</td></tr>`).join('')}</table>
      ${a.notes.length ? `<ul>${a.notes.map(n => `<li class="${n[0] > 0 ? 'g' : n[0] < 0 ? 'b' : ''}">${esc(n[1])}</li>`).join('')}</ul>` : ''}
      ${a.pog ? `<div class="muted small">Player of the game: ${esc(a.pog)}</div>` : ''}</div>`;
  }
  // ---------- fired ----------
  function firedModal() {
    const g = G(); if (!g.fired) return;
    const jobs = g.fired.offers.map(tid => { const t = L.team(tid); return `<div class="tcard" style="--tc:${t.color}">${logo(t, 40)}<div style="flex:1"><b>${esc(t.full)}</b><div class="muted small">Team OVR ${L.teamOvr(tid).toFixed(1)} · Payroll ${U.money(L.payroll(tid))}</div></div><button class="btn primary sm" data-act="takeJob" data-tid="${tid}">Accept</button></div>`; }).join('');
    modal(`<div class="fired"><h1>You're fired</h1><p>Ownership has lost confidence in you after the ${g.fired.season - 1}-${String(g.fired.season).slice(2)} season. Other front offices still want to talk. These struggling franchises are offering you their GM job:</p>
      <div class="jobs">${jobs}</div>
      <div class="btnrow"><button class="btn" data-act="ignoreFiring">Stay anyway (turns on sandbox mode)</button></div></div>`, 'locked');
  }
  ACT.takeJob = d => { L.changeTeam(+d.tid, 'fired'); L.save(); closeModal(); st.calMonth = null; go('home'); toast(`Welcome to the ${L.team(+d.tid).full}!`, 'good'); };
  ACT.ignoreFiring = () => { const g = G(); g.fired = null; g.settings.firing = false; L.save(); closeModal(); render(); toast('Sandbox mode: ownership can no longer fire you.'); };

  // ---------- roster ----------
  VIEWS.roster = (tidArg) => {
    const g = G();
    const tid = tidArg != null ? +tidArg : g.userTid;
    const t = L.team(tid), mine = tid === g.userTid;
    const r = L.roster(tid);
    const tb = tabs('roster', [['overview', 'Overview'], ['stats', 'Stats'], ['ratings', 'Ratings'], ['contracts', 'Contracts & Value'], ...(mine ? [['dev', 'Morale & Development']] : [])]);
    const pg = p => perGame(p) || {};
    const base = [
      { k: 'head', l: '', h: p => head(p, 30), ns: true },
      { k: 'name', l: 'Player', v: p => p.last || p.name, h: p => `${plink(p)} ${tagsFor(p)}` },
      { k: 'pos', l: 'Pos', v: p => U.posOrder[p.pos], h: p => p.pos },
      { k: 'age', l: 'Age', v: p => p.age, h: p => p.age },
      { k: 'ovr', l: 'OVR', v: p => p.ovr, h: p => ovr(p.ovr) },
      { k: 'pot', l: 'POT', v: p => p.pot, h: p => ovr(p.pot, 'pot') },
    ];
    let cols;
    if (tb.cur === 'overview') cols = base.concat([
      { k: 'arch', l: 'Archetype', v: p => X.archetype(p), h: p => `<span class="arch">${X.archetype(p)}</span>` },
      { k: 'ht', l: 'Ht', v: p => p.hgt, h: p => U.ht(p.hgt) },
      { k: 'gp', l: 'GP', v: p => pg(p).g || 0, h: p => pg(p).g || 0 },
      { k: 'min', l: 'MIN', v: p => pg(p).min || 0, h: p => pg(p).g ? U.f1(pg(p).min) : '-' },
      { k: 'pts', l: 'PTS', v: p => pg(p).pts || 0, h: p => pg(p).g ? U.f1(pg(p).pts) : '-' },
      { k: 'reb', l: 'REB', v: p => pg(p).reb || 0, h: p => pg(p).g ? U.f1(pg(p).reb) : '-' },
      { k: 'ast', l: 'AST', v: p => pg(p).ast || 0, h: p => pg(p).g ? U.f1(pg(p).ast) : '-' },
      { k: 'sal', l: 'Salary', v: p => p.sal, h: p => U.money(p.sal) },
      { k: 'yrs', l: 'Yrs', v: p => p.yrs, h: p => p.yrs },
      { k: 'mood', l: 'Mood', v: p => p.mood ?? 65, h: p => moodTag(p) },
    ]);
    else if (tb.cur === 'stats') cols = base.slice(0, 3).concat(['g:GP', 'min:MIN', 'pts:PTS', 'reb:REB', 'ast:AST', 'stl:STL', 'blk:BLK', 'tov:TOV', 'fg:FG%', 'tp:3P%', 'ft:FT%', 'ts:TS%', 'pm:+/-'].map(x => { const [k, l] = x.split(':'); const pc = ['fg', 'tp', 'ft', 'ts'].includes(k); return { k, l, v: p => pg(p)[k] ?? -99, h: p => pg(p).g ? (pc ? (pg(p)[k] * 100).toFixed(1) : k === 'g' ? pg(p).g : U.f1(pg(p)[k])) : '-' }; }));
    else if (tb.cur === 'ratings') cols = base.slice(0, 5).concat(Object.keys(X.LABEL).map(k => ({ k, l: k.toUpperCase(), t: X.LABEL[k], v: p => p.a[k], h: p => `<span class="rt" style="color:${U.ovrColor(p.a[k])}">${p.a[k]}</span>` })));
    else if (tb.cur === 'contracts') cols = base.concat([
      { k: 'sal', l: 'Salary', v: p => p.sal, h: p => U.money(p.sal) },
      { k: 'yrs', l: 'Years', v: p => p.yrs, h: p => p.yrs + (p.nextSal ? ` <span class="tag green" title="Extension: ${U.money(p.nextSal)}/yr starts next season">EXT</span>` : '') },
      { k: 'mkt', l: 'Market value', v: p => L.marketSalary(p), h: p => U.money(L.marketSalary(p)) },
      { k: 'surplus', l: 'Contract value', t: 'Market value minus salary, per year', v: p => L.marketSalary(p) - p.sal, h: p => { const d = L.marketSalary(p) - p.sal; return `<span class="${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : '-'}${U.money(Math.abs(d))}</span>`; } },
      { k: 'tv', l: 'Trade value', t: '0-100, how the league values this player', v: p => T.tradeValueScore(p), h: p => tvBar(T.tradeValueScore(p)) },
      { k: 'act', l: '', ns: true, h: p => mine ? `<button class="btn sm" data-act="release" data-id="${p.id}">Release</button>${p.yrs === 1 && !p.nextSal && (g.phase === 'regular' || g.phase === 'playoffs') ? ` <button class="btn sm" data-act="extendDlg" data-id="${p.id}">Extend</button>` : ''}` : `<button class="btn sm" data-act="tradeFor" data-id="${p.id}">Trade for</button>` },
    ]);
    else cols = base.concat([
      { k: 'mood', l: 'Mood', v: p => p.mood ?? 65, h: p => `${moodTag(p)} <span class="muted small">${Math.round(p.mood ?? 65)}</span>` },
      { k: 'why', l: 'What drives it', ns: true, h: p => X.moodParts(p).filter(x => Math.abs(x[1]) >= 1).map(x => `<span class="chip ${x[1] >= 0 ? 'up' : 'down'}" title="${esc(x[2])}">${x[0]} ${x[1] >= 0 ? '+' : ''}${Math.round(x[1])}</span>`).join('') || '<span class="muted small">-</span>' },
      { k: 'role', l: 'Expects', t: 'Minutes per game he expects given his standing on the roster', v: p => X.expectedMin(p), h: p => L.healthy(p) ? X.expectedMin(p) + ' mpg' : '<span class="muted">inj.</span>' },
      { k: 'focus', l: 'Training focus', ns: true, h: p => `<select data-chg="focus" data-id="${p.id}">${Object.entries(X.FOCUS).map(([k, f]) => `<option value="${k}" ${(p.focus || 'balanced') === k ? 'selected' : ''}>${f.label}</option>`).join('')}</select>` },
      { k: 'trend', l: 'Progress', v: p => p.hist && p.hist.length ? p.ovr - p.hist[0].ovr : 0, h: p => { const h0 = p.hist && p.hist[0]; if (!h0) return '<span class="muted">-</span>'; const d = p.ovr - h0.ovr; return d ? `<span class="${d > 0 ? 'pos' : 'neg'}">${d > 0 ? '+' : ''}${d}</span> <span class="muted small">since ${h0.s}</span>` : '<span class="muted">–</span>'; } },
      { k: 'talk', l: '', ns: true, h: p => `<button class="btn sm" data-act="talkDlg" data-id="${p.id}">Talk</button>` },
    ]);
    const opts = g.teams.map((x, i) => `<option value="${i}" ${i === tid ? 'selected' : ''}>${esc(x.full)}</option>`).join('');
    const mode = T.teamMode(tid);
    return `<div class="card"><div class="card-head">${logo(t, 44)}<div><h2>${esc(t.full)}</h2><div class="muted small">${r.length}/${L.ROSTER_MAX} players · Team OVR ${L.teamOvr(tid)} · Payroll ${U.money(L.payroll(tid))} · <span class="mode ${mode}">${T.MODE_LABEL[mode]}</span></div></div>
      <select data-chg="rosterTeam" class="right">${opts}</select></div>${tb.html}
      ${table('roster-' + tb.cur, cols, r, { sort: { k: tb.cur === 'stats' ? 'pts' : 'ovr', d: -1 }, cls: 'roster', rowCls: p => !L.healthy(p) ? 'inj' : '' })}
      ${tb.cur === 'dev' ? '<div class="muted small tips">Mood is driven by playing time vs. the role a player expects (based on where he ranks on your roster), winning, his contract, and how you treat him. Unhappy players ask for more money to re-sign and may request a trade. Training focus steers which ratings improve as young players develop (monthly in-season and each offseason).</div>' : ''}</div>`;
  };
  const tvBar = v => `<span class="tvbar" title="Trade value ${v}/100"><span class="tvt"><i style="width:${v}%"></i></span><b>${v}</b></span>`;
  CHG.rosterTeam = el => go('roster', el.value);
  CHG.focus = el => { const p = L.P(+el.dataset.id); p.focus = el.value; toast(`${esc(p.name)}: training focus set to ${X.FOCUS[el.value].label}.`); };
  ACT.team = d => go('roster', d.tid);
  ACT.release = async d => {
    const p = L.P(+d.id);
    if (L.roster(G().userTid).length <= L.ROSTER_MIN) return toast(`You need at least ${L.ROSTER_MIN} players.`, 'bad');
    if (!(await ask(`Release ${p.name}? ${p.sal > L.MIN_SAL * 1.5 ? 'Half his salary (' + U.money(p.sal * 0.5) + ') stays on your books as dead money this season.' : ''}`, 'Release'))) return;
    L.release(p.id); closeModal(); render(); toast(`${esc(p.name)} released.`);
  };
  // player conversations
  ACT.talkDlg = d => {
    const p = L.P(+d.id);
    const parts = X.moodParts(p);
    modal(`<div class="card-head">${head(p, 56)}<div><h2>Meeting with ${esc(p.name)}</h2><div>${moodTag(p)} <span class="muted small">Mood ${Math.round(p.mood ?? 65)}/100${p.tradeReq ? ' · has requested a trade' : ''}</span></div></div></div>
      <div class="chips">${parts.map(x => `<span class="chip ${x[1] >= 0 ? 'up' : 'down'}">${x[0]}: ${esc(x[2])}</span>`).join('') || '<span class="muted">No strong feelings yet.</span>'}</div>
      <div class="talkopts">
        <button class="btn talkbtn" data-act="talk" data-id="${p.id}" data-k="praise"><b>Praise his work</b><small>Small boost. Less effective if he's unhappy with his role.</small></button>
        <button class="btn talkbtn" data-act="talk" data-id="${p.id}" data-k="challenge"><b>Challenge him to do more</b><small>Risky: high-IQ, content players respond well.</small></button>
        <button class="btn talkbtn" data-act="talk" data-id="${p.id}" data-k="minutes"><b>Promise more minutes</b><small>Big boost now. Break the promise and he'll be furious.</small></button>
        <button class="btn talkbtn" data-act="talk" data-id="${p.id}" data-k="role"><b>Discuss his role</b><small>${p.tradeReq ? 'Try to talk him out of his trade request.' : 'Calm, neutral conversation.'}</small></button>
      </div><div id="talkres"></div>`);
  };
  ACT.talk = d => {
    const r = X.talk(+d.id, d.k);
    const el = document.getElementById('talkres');
    if (r.err) { el.innerHTML = `<div class="talkres bad">${esc(r.err)}</div>`; return; }
    el.innerHTML = `<div class="talkres ${r.d > 0 ? 'good' : r.d < 0 ? 'bad' : 'ok'}">${esc(r.msg)} (mood ${r.d >= 0 ? '+' : ''}${r.d})</div>`;
    document.querySelectorAll('.talkbtn').forEach(b => b.disabled = true);
    L.save();
  };
  ACT.extendDlg = d => {
    const p = L.P(+d.id), why = X.canExtend(p);
    if (why) return toast(esc(why), 'bad');
    const a = X.extAsk(p);
    modal(`<div class="card-head">${head(p, 56)}<div><h2>Extend ${esc(p.name)}</h2><div class="muted small">Current: ${U.money(p.sal)} (final year) · Market value ${U.money(L.marketSalary(p))} · ${moodTag(p)}</div></div></div>
      ${a.refuse ? `<div class="warnbox card">${esc(p.name)} is too unhappy to negotiate. Improve his mood first.</div>` : `<p>His camp is asking for about <b>${U.money(a.sal)}</b> per year for <b>${a.yrs}</b> year${a.yrs > 1 ? 's' : ''}. Happier players give a discount; unhappy ones want a premium.</p>
      <div class="offer"><input type="number" step="0.1" id="ext-sal" value="${(a.sal / 1e6).toFixed(1)}">M per year × <select id="ext-yrs">${[1, 2, 3, 4, 5].map(y => `<option ${y === a.yrs ? 'selected' : ''}>${y}</option>`).join('')}</select> years</div>
      <div class="btnrow"><button class="btn primary" data-act="extend" data-id="${p.id}">Offer extension</button></div>`}`);
  };
  ACT.extend = d => {
    const sal = Math.round(parseFloat(document.getElementById('ext-sal').value) * 1e6), yrs = +document.getElementById('ext-yrs').value;
    const err = X.extend(+d.id, sal, yrs);
    if (err) return toast(esc(err), 'bad');
    closeModal(); render(); L.save(); toast(`${esc(L.P(+d.id).name)} signed an extension!`, 'good');
  };

  // ---------- player modal ----------
  const ATTR_NAMES = { ins: 'Inside Scoring', mid: 'Mid-Range', tp: 'Three Point', ft: 'Free Throw', pas: 'Passing', hnd: 'Ball Handle', orb: 'Off. Rebound', drb: 'Def. Rebound', stl: 'Steal', blk: 'Block', pd: 'Perimeter D', id: 'Interior D', ath: 'Athleticism', iq: 'Basketball IQ', sta: 'Stamina' };
  function prospectRange(p) { const e = Math.round(p.sc.err), pe = Math.round(p.sc.perr); return { o: `${Math.max(30, p.sc.uo - e)}–${Math.min(99, p.sc.uo + e)}`, p: `${Math.max(30, p.sc.up - pe)}–${Math.min(99, p.sc.up + pe)}` }; }
  function playerModal(id) {
    const p = L.P(id); if (!p) return;
    const g = G();
    const t = p.tid >= 0 ? L.team(p.tid) : null;
    const pro = p.tid === -2;
    if (pro) X.enrichProspect(p);
    const bars = Object.entries(ATTR_NAMES).map(([k, n]) => {
      let v = p.a[k], txt = v;
      if (pro) { const e = Math.round(p.sc.err * 1.2 + 2); const est = U.clamp(Math.round(v + (p.sc.uo - p.ovr)), 25, 99); v = est; txt = `${Math.max(25, est - e)}-${Math.min(99, est + e)}`; }
      return `<div class="attr"><span>${n}</span><div class="bar"><i style="width:${v}%;background:${U.ovrColor(v)}"></i></div><b>${txt}</b></div>`;
    }).join('');
    const seasons = Object.keys(p.st).sort().map(k => {
      const pg = perGame(p, k); if (!pg) return '';
      const lbl = k.startsWith('p') ? `${k.slice(1) - 1}-${k.slice(3)} PO` : `${k - 1}-${k.slice(2)}`;
      return `<tr><td>${lbl}</td><td>${L.team(pg.raw.tid) ? L.team(pg.raw.tid).abbr : ''}</td><td>${pg.g}</td><td>${U.f1(pg.min)}</td><td>${U.f1(pg.pts)}</td><td>${U.f1(pg.reb)}</td><td>${U.f1(pg.ast)}</td><td>${U.f1(pg.stl)}</td><td>${U.f1(pg.blk)}</td><td>${(pg.fg * 100).toFixed(1)}</td><td>${(pg.tp * 100).toFixed(1)}</td><td>${(pg.ft * 100).toFixed(1)}</td></tr>`;
    }).join('');
    const real = p.real ? Object.entries(p.real).map(([yr, s]) => `<tr><td>${yr - 1}-${yr.slice(2)} (real)</td><td>${s.g}</td><td>${U.f1(s.mp)}</td><td>${U.f1(s.pts)}</td><td>${U.f1(s.reb)}</td><td>${U.f1(s.ast)}</td><td>${U.f1(s.stl)}</td><td>${U.f1(s.blk)}</td><td>${(s.fg * 100).toFixed(1)}</td><td>${(s.tp * 100).toFixed(1)}</td><td>${(s.ftp * 100).toFixed(1)}</td><td>${U.f1(s.per)}</td></tr>`).join('') : '';
    const games = g.games.filter(x => x.box && x.played && (x.h === p.tid || x.a === p.tid)).sort((a, b) => b.day - a.day).slice(0, 8).map(x => {
      const side = x.h === p.tid ? 0 : 1; const l = x.box[side].find(r => r[0] === p.id); if (!l) return '';
      const opp = L.team(side === 0 ? x.a : x.h);
      return `<tr data-act="box" data-gid="${x.id}"><td>${U.fmtDate(L.dateOf(x.day))}</td><td>${side ? '@' : 'vs'} ${opp.abbr}</td><td>${Math.round(l[1] / 60)}</td><td>${l[2]}</td><td>${l[9] + l[10]}</td><td>${l[11]}</td><td>${l[3]}-${l[4]}</td><td>${l[5]}-${l[6]}</td></tr>`;
    }).join('');
    let actions = `<button class="btn" data-act="compare" data-id="${p.id}">Compare</button>`;
    if (p.tid >= 0 && p.tid !== g.userTid) actions += `<button class="btn primary" data-act="tradeFor" data-id="${p.id}">Trade for him</button>`;
    if (p.tid === g.userTid) actions += `<button class="btn" data-act="talkDlg" data-id="${p.id}">Talk</button>${p.yrs === 1 && !p.nextSal && (g.phase === 'regular' || g.phase === 'playoffs') ? `<button class="btn" data-act="extendDlg" data-id="${p.id}">Extend</button>` : ''}<button class="btn ${p.block ? 'on' : ''}" data-act="toggleBlock" data-id="${p.id}">${p.block ? 'On trading block ✓' : 'Add to trading block'}</button><button class="btn danger" data-act="release" data-id="${p.id}">Release</button>`;
    if (p.tid === -1) actions += `<button class="btn primary" data-act="go" data-v="fa">Go to Free Agents</button>`;
    if (pro) actions += `<button class="btn" data-act="scout" data-id="${p.id}" ${g.scoutPts < 1 ? 'disabled' : ''}>Scout (${g.scoutPts} pts)</button><button class="btn" data-act="boardAdd" data-id="${p.id}">${(g.board || []).includes(p.id) ? 'On your board ✓' : 'Add to big board'}</button>`;
    const str = pro ? p.prof.str : X.strengths(p), weak = pro ? p.prof.weak : X.weaknesses(p);
    const arch = pro ? p.prof.arch : X.archetype(p);
    const profile = `<div class="profile"><span class="arch big">${arch}</span>${str.map(s => `<span class="chip up">${s}</span>`).join('')}${weak.map(s => `<span class="chip down">${s}</span>`).join('')}</div>`;
    let scoutInfo = '';
    if (pro) {
      const rg = prospectRange(p), c = p.prof.col, cb = p.prof.comb, comp = p.prof.comp && L.P(p.prof.comp);
      scoutInfo = `<div class="pro-grid">
        <div class="card inner"><b>Scouting report</b><div>OVR <span class="range">${rg.o}</span> · POT <span class="range pot">${rg.p}</span></div><div class="muted small">Scouted ${p.sc.times}× · Media rank #${X.mediaRanks()[p.id]}</div>${comp ? `<div>Pro comparison: <b>${plink(comp)}</b> <span class="muted small">(${comp.pos}, ${X.archetype(comp)})</span></div>` : ''}</div>
        <div class="card inner"><b>${p.prof.intl ? 'Club' : 'College'} stats</b> <span class="muted small">${esc(p.college)}</span><div class="statline"><span><b>${U.f1(c.pts)}</b>PTS</span><span><b>${U.f1(c.reb)}</b>REB</span><span><b>${U.f1(c.ast)}</b>AST</span><span><b>${U.f1(c.stl)}</b>STL</span><span><b>${U.f1(c.blk)}</b>BLK</span><span><b>${(c.fg * 100).toFixed(1)}</b>FG%</span><span><b>${(c.tp * 100).toFixed(1)}</b>3P%</span><span><b>${(c.ft * 100).toFixed(1)}</b>FT%</span></div><div class="muted small">${c.g} games · ${U.f1(c.mpg)} mpg</div></div>
        <div class="card inner"><b>Measurements</b><div class="statline"><span><b>${U.ht(p.hgt)}</b>Height</span><span><b>${U.ht(p.prof.ws)}</b>Wingspan</span><span><b>${p.wgt}</b>Weight</span>${cb ? `<span><b>${cb.vert}"</b>Vertical</span><span><b>${cb.lane}s</b>Lane agility</span><span><b>${cb.sprint}s</b>¾ sprint</span>` : ''}</div>${cb ? '' : '<div class="muted small">Combine testing happens when the playoffs start.</div>'}</div></div>`;
    }
    const aw = (p.aw || []).slice().reverse();
    const awards = aw.length ? `<h4>Awards</h4><div class="chips">${aw.map(a => `<span class="chip award">${a.s - 1}-${String(a.s).slice(2)} ${esc(a.t)}</span>`).join('')}</div>` : '';
    const hist = (p.hist || []).length > 1 ? `<h4>Ratings history</h4><div class="hist">${p.hist.map(h => `<span><small>${h.s}</small>${ovr(h.ovr)}</span>`).join('')}<span><small>now</small>${ovr(p.ovr)}</span></div>` : '';
    const moodRow = p.tid >= 0 ? `<div>${moodTag(p)} ${X.moodParts(p).map(x => `<span class="chip ${x[1] >= 0 ? 'up' : 'down'} sm" title="${esc(x[2])}">${x[0]}</span>`).join('')} · Trade value ${tvBar(T.tradeValueScore(p))}</div>` : '';
    modal(`<div class="pm-head" style="--tc:${t ? t.color : '#333'}">${head(p, 110)}
      <div><h2>${esc(p.name)} ${p.jersey ? '<small>#' + esc(p.jersey) + '</small>' : ''}</h2>
      <div>${t ? logo(t, 22) + ' ' + esc(t.full) : p.tid === -1 ? 'Free Agent' : pro ? 'Draft Prospect' : 'Retired'} · ${p.pos} · ${U.ht(p.hgt)} · ${p.wgt} lbs · Age ${p.age}</div>
      <div class="muted">${esc(p.college || '')}${p.draft ? ` · Drafted ${p.draft.year} #${p.draft.pick}` : ''} · ${p.exp ? p.exp + ' yrs exp' : 'Rookie'}</div>
      ${p.tid >= 0 ? `<div>Contract: <b>${U.money(p.sal)}</b> × ${p.yrs} yr${p.yrs > 1 ? 's' : ''}${p.nextSal ? ` → extension ${U.money(p.nextSal)}/yr` : ''} · Market value ~${U.money(L.marketSalary(p))}</div>` : ''}
      ${moodRow}
      ${p.inj && p.inj.games > 0 ? `<div class="tag red">Injured: ${esc(p.inj.type)} (${p.inj.games} games)</div>` : ''}</div>
      <div class="pm-ovr">${pro ? `<div class="big-ovr" style="background:#555">?</div>` : `<div class="big-ovr" style="background:${U.ovrColor(p.ovr)}">${p.ovr}</div>`}<span>OVR</span><div class="big-ovr pot" style="border-color:${U.ovrColor(p.pot)}">${pro ? '?' : p.pot}</div><span>POT</span></div></div>
      ${profile}${scoutInfo}
      <div class="pm-body"><div><h4>Ratings${pro ? ' (scout estimates)' : ''}</h4><div class="attrs ${pro ? 'wide' : ''}">${bars}</div>${pro ? '' : `<div class="muted small">Usage ${p.usg}% · 3PA rate ${(p.t3 * 100).toFixed(0)}% · FT rate ${(p.ftr * 100).toFixed(0)}%</div>`}${hist}${awards}</div>
      <div>${pro ? '' : `<h4>Season stats (sim)</h4><table class="tbl"><tr><th>Season</th><th>Tm</th><th>G</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>FG%</th><th>3P%</th><th>FT%</th></tr>${seasons || '<tr><td colspan=12 class="muted">No games yet</td></tr>'}</table>`}
      ${real ? `<h4>Real-life stats</h4><table class="tbl"><tr><th>Season</th><th>G</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>FG%</th><th>3P%</th><th>FT%</th><th>PER</th></tr>${real}</table>` : ''}
      ${games ? `<h4>Recent games</h4><table class="tbl clickable"><tr><th>Date</th><th>Opp</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>FG</th><th>3P</th></tr>${games}</table>` : ''}
      </div></div><div class="btnrow">${actions}</div>`, 'wide');
  }
  ACT.player = d => playerModal(+d.id);
  ACT.toggleBlock = d => { const p = L.P(+d.id); p.block = !p.block; playerModal(p.id); toast(p.block ? `${esc(p.name)} is on the trading block. Expect calls.` : `${esc(p.name)} removed from the block.`); };

  // ---------- player comparison ----------
  ACT.compare = d => { st.cmp = [+d.id, st.cmp && st.cmp[0] !== +d.id ? st.cmp[0] : null]; compareModal(); };
  function compareModal() {
    const g = G();
    const [a, b] = st.cmp.map(id => id != null ? L.P(id) : null);
    const pool = g.players.filter(p => p.tid >= -1 && !p.retired).sort((x, y) => y.ovr - x.ovr);
    const sel = (which, cur) => `<select data-chg="cmpPick" data-w="${which}"><option value="">Choose a player…</option>${pool.map(p => `<option value="${p.id}" ${cur && cur.id === p.id ? 'selected' : ''}>${esc(p.name)} (${p.tid >= 0 ? L.team(p.tid).abbr : 'FA'}, ${p.ovr})</option>`).join('')}</select>`;
    const row = (lbl, fa, fb, hiBetter = true) => {
      const va = a ? fa(a) : null, vb = b ? fb(b) : null;
      const na = typeof va === 'number' ? va : null, nb = typeof vb === 'number' ? vb : null;
      const wa = na != null && nb != null && (hiBetter ? na > nb : na < nb), wb = na != null && nb != null && (hiBetter ? nb > na : nb < na);
      const fmt = v => v == null ? '-' : typeof v === 'number' ? (Number.isInteger(v) ? v : v.toFixed(1)) : v;
      return `<tr><td class="${wa ? 'better' : ''}">${fmt(va)}</td><th>${lbl}</th><td class="${wb ? 'better' : ''}">${fmt(vb)}</td></tr>`;
    };
    const pg = (p, k) => { const s = perGame(p); return s ? s[k] : null; };
    const rows = [
      row('Overall', p => p.ovr, p => p.ovr), row('Potential', p => p.pot, p => p.pot), row('Age', p => p.age, p => p.age, false),
      row('Archetype', p => X.archetype(p), p => X.archetype(p)), row('Salary ($M)', p => +(p.sal / 1e6).toFixed(1), p => +(p.sal / 1e6).toFixed(1), false), row('Years left', p => p.yrs, p => p.yrs),
      row('Trade value', p => T.tradeValueScore(p), p => T.tradeValueScore(p)),
      ...Object.entries(ATTR_NAMES).map(([k, n]) => row(n, p => p.a[k], p => p.a[k])),
      row('PPG', p => pg(p, 'pts'), p => pg(p, 'pts')), row('RPG', p => pg(p, 'reb'), p => pg(p, 'reb')), row('APG', p => pg(p, 'ast'), p => pg(p, 'ast')), row('TS%', p => pg(p, 'ts') != null ? pg(p, 'ts') * 100 : null, p => pg(p, 'ts') != null ? pg(p, 'ts') * 100 : null),
    ].join('');
    modal(`<h2>Compare players</h2><div class="cmp-head"><div>${a ? head(a, 64) : ''}${sel(0, a)}</div><div></div><div>${b ? head(b, 64) : ''}${sel(1, b)}</div></div><table class="tbl cmp">${rows}</table>`, 'mid');
  }
  CHG.cmpPick = el => { st.cmp[+el.dataset.w] = el.value ? +el.value : null; compareModal(); };

  // ---------- standings ----------
  VIEWS.standings = () => {
    const s = L.standings();
    const mode = st.arg || 'conf';
    const tbl = (rows, cut) => `<table class="tbl stand"><tr><th>#</th><th>Team</th><th>W</th><th>L</th><th>PCT</th><th>GB</th><th>Home</th><th>Away</th><th>Conf</th><th>PPG</th><th>OPP</th><th>DIFF</th><th>STRK</th><th>L10</th></tr>${rows.map((r, i) => {
      const gb = i ? ((rows[0].w - r.w + r.l - rows[0].l) / 2).toFixed(1) : '-';
      const gp = r.w + r.l || 1;
      return `<tr class="${r.tid === G().userTid ? 'me' : ''} ${cut && i === 5 ? 'cut' : ''} ${cut && i === 9 ? 'cut2' : ''}"><td>${i + 1}</td><td>${logo(L.team(r.tid), 22)} ${tlink(r.tid)} <span class="muted">${esc(L.team(r.tid).name)}</span></td><td>${r.w}</td><td>${r.l}</td><td>${r.pct.toFixed(3).replace(/^0/, '')}</td><td>${gb}</td><td>${r.hw}-${r.hl}</td><td>${r.aw}-${r.al}</td><td>${r.cw}-${r.cl}</td><td>${U.f1(r.pf / gp)}</td><td>${U.f1(r.pa / gp)}</td><td class="${r.diff >= 0 ? 'pos' : 'neg'}">${r.diff >= 0 ? '+' : ''}${U.f1(r.diff)}</td><td>${r.streak > 0 ? 'W' + r.streak : r.streak < 0 ? 'L' + -r.streak : '-'}</td><td>${r.l10.reduce((a, b) => a + b, 0)}-${r.l10.length - r.l10.reduce((a, b) => a + b, 0)}</td></tr>`;
    }).join('')}</table>`;
    let body = '';
    if (mode === 'conf') body = ['East', 'West'].map(c => `<div class="card"><h3>${c}ern Conference</h3>${tbl(L.confRank(c, s), true)}<div class="muted small">Top 6 qualify for the playoffs · 7–10 go to the play-in</div></div>`).join('');
    else if (mode === 'div') body = ['Atlantic', 'Central', 'Southeast', 'Northwest', 'Pacific', 'Southwest'].map(dv => `<div class="card"><h3>${dv}</h3>${tbl(s.filter(r => L.team(r.tid).div === dv).sort((a, b) => b.pct - a.pct))}</div>`).join('');
    else body = `<div class="card">${tbl(s.slice().sort((a, b) => b.pct - a.pct))}</div>`;
    return `<div class="tabs"><a class="${mode === 'conf' ? 'on' : ''}" data-act="go" data-v="standings" data-arg="conf">Conference</a><a class="${mode === 'div' ? 'on' : ''}" data-act="go" data-v="standings" data-arg="div">Division</a><a class="${mode === 'league' ? 'on' : ''}" data-act="go" data-v="standings" data-arg="league">League</a></div>${body}`;
  };

  // ---------- power rankings ----------
  VIEWS.power = () => {
    const g = G(), pr = X.powerRankings();
    const prev = g.prevPower || {};
    const rows = pr.map((x, i) => {
      const t = L.team(x.tid), d = prev[x.tid] != null ? prev[x.tid] - (i + 1) : 0;
      const best = L.roster(x.tid).sort((a, b) => b.ovr - a.ovr)[0];
      return `<tr class="${x.tid === g.userTid ? 'me' : ''}"><td class="rk">${i + 1}</td><td>${d > 0 ? `<span class="pos">▲${d}</span>` : d < 0 ? `<span class="neg">▼${-d}</span>` : '<span class="muted">–</span>'}</td><td>${logo(t, 26)} <a class="tlink" data-act="team" data-tid="${x.tid}">${esc(t.full)}</a></td><td>${x.r.w}-${x.r.l}</td><td class="${x.r.diff >= 0 ? 'pos' : 'neg'}">${x.r.diff >= 0 ? '+' : ''}${U.f1(x.r.diff)}</td><td>${x.l10}-${x.r.l10.length - x.l10}</td><td>${ovr(Math.round(x.ovr))}</td><td><span class="mode ${T.teamMode(x.tid)}">${T.MODE_LABEL[T.teamMode(x.tid)]}</span></td><td>${best ? plink(best) : ''}</td></tr>`;
    }).join('');
    return `<div class="card"><div class="card-head"><h2>Power Rankings</h2><span class="muted small">Blends point differential, record, last 10 games and roster strength. Arrows show movement over the past week.</span></div>
      <table class="tbl"><tr><th>#</th><th></th><th>Team</th><th>Record</th><th>Net</th><th>L10</th><th>OVR</th><th>Front office</th><th>Best player</th></tr>${rows}</table></div>`;
  };

  // ---------- league stats ----------
  VIEWS.stats = () => {
    const g = G();
    const tb = tabs('stats', [['players', 'Player stats'], ['teams', 'Team stats']]);
    const seasons = [...new Set(g.players.flatMap(p => Object.keys(p.st)))].sort();
    const sk = st.arg || (g.phase === 'playoffs' && seasons.includes('p' + g.season) ? 'p' + g.season : String(g.season));
    const seasonSel = `<select data-chg="statsSeason">${(seasons.length ? seasons : [sk]).map(s => `<option value="${s}" ${s === sk ? 'selected' : ''}>${s.startsWith('p') ? (s.slice(1) - 1) + '-' + s.slice(3) + ' Playoffs' : (s - 1) + '-' + s.slice(2) + ' Regular Season'}</option>`).join('')}</select>`;
    if (tb.cur === 'teams') {
      const ts = (g.tstats || {})[sk] || {};
      const rows = g.teams.map((t, i) => ({ i, t, s: ts[i] })).filter(x => x.s && x.s.g);
      const pg = (x, k) => x.s[k] / x.s.g;
      const poss = x => (x.s.fga + 0.44 * x.s.fta - x.s.orb + x.s.tov) / x.s.g;
      const cols = [
        { k: 'team', l: 'Team', v: x => x.t.abbr, h: x => `${logo(x.t, 20)} ${tlink(x.i)}` },
        { k: 'g', l: 'GP', v: x => x.s.g, h: x => x.s.g },
        { k: 'pts', l: 'PTS', v: x => pg(x, 'pts'), h: x => U.f1(pg(x, 'pts')) },
        { k: 'opp', l: 'OPP', v: x => pg(x, 'opp'), h: x => U.f1(pg(x, 'opp')) },
        { k: 'net', l: 'NET', v: x => pg(x, 'pts') - pg(x, 'opp'), h: x => { const d = pg(x, 'pts') - pg(x, 'opp'); return `<span class="${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : ''}${U.f1(d)}</span>`; } },
        { k: 'pace', l: 'PACE', t: 'Possessions per game (estimate)', v: poss, h: x => U.f1(poss(x)) },
        { k: 'ortg', l: 'ORTG', t: 'Points per 100 possessions', v: x => pg(x, 'pts') / poss(x) * 100, h: x => U.f1(pg(x, 'pts') / poss(x) * 100) },
        { k: 'drtg', l: 'DRTG', t: 'Opponent points per 100 possessions', v: x => -pg(x, 'opp') / poss(x) * 100, h: x => U.f1(pg(x, 'opp') / poss(x) * 100) },
        { k: 'fg', l: 'FG%', v: x => x.s.fgm / x.s.fga, h: x => U.pct(x.s.fgm, x.s.fga) },
        { k: 'tp', l: '3P%', v: x => x.s.tpm / x.s.tpa, h: x => U.pct(x.s.tpm, x.s.tpa) },
        { k: 'tpa', l: '3PA', v: x => pg(x, 'tpa'), h: x => U.f1(pg(x, 'tpa')) },
        { k: 'ft', l: 'FT%', v: x => x.s.ftm / x.s.fta, h: x => U.pct(x.s.ftm, x.s.fta) },
        { k: 'reb', l: 'REB', v: x => (x.s.orb + x.s.drb) / x.s.g, h: x => U.f1((x.s.orb + x.s.drb) / x.s.g) },
        { k: 'ast', l: 'AST', v: x => pg(x, 'ast'), h: x => U.f1(pg(x, 'ast')) },
        { k: 'tov', l: 'TOV', v: x => -pg(x, 'tov'), h: x => U.f1(pg(x, 'tov')) },
        { k: 'stl', l: 'STL', v: x => pg(x, 'stl'), h: x => U.f1(pg(x, 'stl')) },
        { k: 'blk', l: 'BLK', v: x => pg(x, 'blk'), h: x => U.f1(pg(x, 'blk')) },
        { k: 'ofg', l: 'OPP FG%', v: x => -x.s.ofgm / x.s.ofga, h: x => U.pct(x.s.ofgm, x.s.ofga) },
      ];
      return `<div class="card-head"><h2>Team Stats</h2>${seasonSel}</div>${tb.html}<div class="card">${table('teamstats', cols, rows, { sort: { k: 'net', d: -1 }, rowCls: x => x.i === g.userTid ? 'me' : '', empty: 'No games played yet.' })}</div>`;
    }
    const pool = g.players.filter(p => p.st[sk] && p.st[sk].g > 0).map(p => ({ p, s: perGame(p, sk) }));
    const maxG = Math.max(1, ...pool.map(x => x.s.g));
    const qual = pool.filter(x => x.s.g >= Math.max(1, maxG * 0.5));
    const cats = [['pts', 'Points'], ['reb', 'Rebounds'], ['ast', 'Assists'], ['stl', 'Steals'], ['blk', 'Blocks'], ['tpm', '3PM'], ['fg', 'FG%'], ['tp', '3P%']];
    const leaders = cats.map(([k, n]) => {
      let list = qual;
      if (k === 'fg') list = qual.filter(x => x.s.raw.fga / x.s.g >= 7);
      if (k === 'tp') list = qual.filter(x => x.s.raw.tpa / x.s.g >= 3);
      const top = list.slice().sort((a, b) => b.s[k] - a.s[k]).slice(0, 5);
      return `<div class="card leader"><h4>${n}</h4>${top.map((x, i) => `<div class="lrow ${x.p.tid === g.userTid ? 'me' : ''}">${i === 0 ? head(x.p, 36) : ''}<span>${i + 1}. ${plink(x.p)} <small>${x.p.tid >= 0 ? L.team(x.p.tid).abbr : ''}</small></span><b>${k === 'fg' || k === 'tp' ? (x.s[k] * 100).toFixed(1) : U.f1(x.s[k])}</b></div>`).join('')}</div>`;
    }).join('');
    const pc = k => ['fg', 'tp', 'ft', 'ts'].includes(k);
    const cols = [
      { k: 'rank', l: '#', h: (x, i) => i + 1, ns: true },
      { k: 'name', l: 'Player', v: x => x.p.last || x.p.name, h: x => plink(x.p) },
      { k: 'team', l: 'Tm', v: x => x.p.tid >= 0 ? L.team(x.p.tid).abbr : 'FA', h: x => x.p.tid >= 0 ? tlink(x.p.tid) : 'FA' },
      { k: 'pos', l: 'Pos', v: x => U.posOrder[x.p.pos], h: x => x.p.pos },
      { k: 'age', l: 'Age', v: x => x.p.age, h: x => x.p.age },
      { k: 'ovr', l: 'OVR', v: x => x.p.ovr, h: x => ovr(x.p.ovr) },
      ...['g:GP', 'min:MIN', 'pts:PTS', 'reb:REB', 'ast:AST', 'stl:STL', 'blk:BLK', 'tov:TOV', 'fg:FG%', 'tp:3P%', 'ft:FT%', 'ts:TS%', 'pm:+/-'].map(c => { const [k, l] = c.split(':'); return { k, l, v: x => x.s[k], h: x => pc(k) ? (x.s[k] * 100).toFixed(1) : k === 'g' ? x.s.g : k === 'pm' ? (x.s.pm >= 0 ? '+' : '') + U.f1(x.s.pm) : U.f1(x.s[k]) }; }),
    ];
    const posF = st.statPos || 'all';
    const filtered = (st.statQual ? qual : pool).filter(x => posF === 'all' || x.p.pos === posF);
    return `<div class="card-head"><h2>League Leaders</h2>${seasonSel}</div>${tb.html}
      ${pool.length ? `<div class="leaders">${leaders}</div><div class="card"><div class="card-head"><h3>All players</h3>
        <select data-chg="statPos">${['all', 'PG', 'SG', 'SF', 'PF', 'C'].map(p => `<option value="${p}" ${posF === p ? 'selected' : ''}>${p === 'all' ? 'All positions' : p}</option>`).join('')}</select>
        <label class="switch"><input type="checkbox" data-chg="statQual" ${st.statQual ? 'checked' : ''}> Qualified only</label></div>
        ${table('pstats', cols, filtered, { sort: { k: 'pts', d: -1 }, limit: 200, rowCls: x => x.p.tid === g.userTid ? 'me' : '' })}</div>` : '<div class="card muted">No games played yet this season.</div>'}`;
  };
  CHG.statsSeason = el => { st.arg = el.value; render(); };
  CHG.statPos = el => { st.statPos = el.value; render(); };
  CHG.statQual = el => { st.statQual = el.checked; render(); };

  // ---------- teams ----------
  VIEWS.teams = () => {
    const s = L.standings();
    return `<div class="teamgrid">${G().teams.map((t, i) => { const m = T.teamMode(i); return `<div class="tcard" data-act="team" data-tid="${i}" style="--tc:${t.color}">${logo(t, 56)}<div><b>${esc(t.full)}</b><div class="muted">${rec(i, s)} · ${t.conf} · <span class="mode ${m}">${T.MODE_LABEL[m]}</span></div><div>Team OVR <b>${L.teamOvr(i)}</b> · ${U.money(L.payroll(i))}</div><div class="muted small">Best: ${esc(L.roster(i).sort((a, b) => b.ovr - a.ovr)[0]?.name || '')}</div></div></div>`; }).join('')}</div>`;
  };

  // ---------- injuries ----------
  VIEWS.injuries = () => {
    const g = G();
    const inj = g.players.filter(p => p.tid >= 0 && p.inj && p.inj.games > 0);
    const cols = [
      { k: 'head', l: '', ns: true, h: p => head(p, 28) },
      { k: 'name', l: 'Player', v: p => p.last || p.name, h: p => plink(p) },
      { k: 'team', l: 'Team', v: p => L.team(p.tid).abbr, h: p => `${logo(L.team(p.tid), 18)} ${tlink(p.tid)}` },
      { k: 'pos', l: 'Pos', v: p => U.posOrder[p.pos], h: p => p.pos },
      { k: 'ovr', l: 'OVR', v: p => p.ovr, h: p => ovr(p.ovr) },
      { k: 'type', l: 'Injury', v: p => p.inj.type, h: p => esc(p.inj.type) },
      { k: 'games', l: 'Out (games)', v: p => p.inj.games, h: p => `<b>${p.inj.games}</b>` },
      { k: 'ret', l: 'Est. return', v: p => p.inj.games, h: p => { const fut = g.games.filter(x => !x.played && (x.h === p.tid || x.a === p.tid)).sort((a, b) => a.day - b.day)[p.inj.games]; return fut ? U.fmtDate(L.dateOf(fut.day)) : 'Season'; } },
    ];
    return `<div class="card"><div class="card-head"><h2>Injury Report</h2><span class="muted">${inj.length} players out · ${inj.filter(p => p.tid === g.userTid).length} on your team</span></div>${table('inj', cols, inj, { sort: { k: 'ovr', d: -1 }, rowCls: p => p.tid === g.userTid ? 'me' : '', empty: 'No injuries. Everyone is healthy!' })}</div>`;
  };

  // ---------- playoffs bracket ----------
  VIEWS.playoffs = () => {
    const g = G();
    if (!g.po) {
      const s = L.standings();
      const proj = ['East', 'West'].map(c => `<div class="card"><h3>${c}: projected seeds</h3>${L.confRank(c, s).slice(0, 10).map((r, i) => `<div class="lrow ${r.tid === g.userTid ? 'me' : ''} ${i === 5 ? 'cutline' : ''}">${i + 1}. ${logo(L.team(r.tid), 20)} ${esc(L.team(r.tid).full)} <b>${r.w}-${r.l}</b></div>`).join('')}</div>`).join('');
      const last = g.history.filter(h => h.champ != null).slice(-1)[0];
      return `<div class="grid2">${proj}</div>${last ? `<div class="card">Last champion: ${esc(L.team(last.champ).full)}</div>` : ''}`;
    }
    const ser = s => {
      if (!s) return `<div class="series tbd">TBD</div>`;
      const row = (tid, seed, w) => `<div class="srow ${s.winner === tid ? 'win' : ''} ${tid === g.userTid ? 'me' : ''}">${seed ? `<i>${seed}</i>` : ''}${logo(L.team(tid), 20)} ${esc(L.team(tid).abbr)}<b>${w}</b></div>`;
      return `<div class="series">${row(s.hi, s.hs, s.wh)}${row(s.lo, s.ls, s.wl)}</div>`;
    };
    const col = (conf, round) => { const list = g.po.series.filter(s => s.conf === conf && s.round === round).sort((a, b) => a.slot - b.slot); const n = [0, 4, 2, 1][round]; let h = ''; for (let i = 0; i < n; i++) h += ser(list[i]); return `<div class="bcol r${round}">${h}</div>`; };
    const fin = g.po.series.find(s => s.round === 4);
    const playin = g.po.playin.map(pi => { const gm = g.games.find(x => x.id === pi.gid); return `<div class="lrow pi">${pi.conf} ${pi.stage === 'A' ? '7 v 8' : pi.stage === 'B' ? '9 v 10' : 'for 8th seed'}: ${esc(L.team(pi.h).abbr)} vs ${esc(L.team(pi.a).abbr)} ${gm && gm.played ? `: <b>${esc(L.team(pi.w).abbr)}</b> win ${Math.max(gm.hs, gm.as)}-${Math.min(gm.hs, gm.as)}` : ''}</div>`; }).join('');
    return `<div class="card"><h2>${g.season} NBA Playoffs</h2><div class="bracket">${col('West', 1)}${col('West', 2)}${col('West', 3)}<div class="bcol fin"><div class="muted">NBA Finals</div>${ser(fin)}${fin && fin.winner != null ? `<div class="champ">🏆 ${esc(L.team(fin.winner).full)}</div>` : ''}</div>${col('East', 3)}${col('East', 2)}${col('East', 1)}</div></div>
      <div class="card"><h3>Play-In Tournament</h3>${playin}</div>`;
  };

  // ---------- news / transactions / history ----------
  VIEWS.news = () => {
    const g = G();
    const tb = tabs('news', [['news', 'News'], ['tx', 'Trades']]);
    if (tb.cur === 'tx') {
      const tx = (g.transactions || []).map(t => `<div class="tx ${t.a === g.userTid || t.b === g.userTid ? 'me' : ''}"><div class="tx-d">${t.phase === 'regular' || t.phase === 'playoffs' ? U.fmtDate(U.addDays((t.season - 1) + '-10-20', t.day)) : (t.season - 1) + '-' + String(t.season).slice(2) + ' offseason'}</div>
        <div class="tx-s">${logo(L.team(t.a), 22)} <b>${esc(L.team(t.a).abbr)}</b> receive: ${esc([...t.bP, ...t.bPk].join(', ') || 'nothing')}</div><div class="tx-s">${logo(L.team(t.b), 22)} <b>${esc(L.team(t.b).abbr)}</b> receive: ${esc([...t.aP, ...t.aPk].join(', ') || 'nothing')}</div></div>`).join('');
      return `${tb.html}<div class="card"><h2>Trade log</h2>${tx || '<div class="muted">No trades yet.</div>'}</div>`;
    }
    return `${tb.html}<div class="card"><h2>News</h2><div class="newslist full">${g.news.map(n => `<div class="news ${n.type}"><span>${n.date ? U.fmtDate(n.date) : ''}</span>${esc(n.text)}</div>`).join('')}</div></div>`;
  };
  VIEWS.history = () => {
    const g = G();
    const nm = id => id != null && L.P(id) ? plink(L.P(id)) : '-';
    const rows = g.history.filter(h => h.mvp != null || h.champ != null).slice().reverse().map(h => `<div class="card season-card"><div class="card-head"><h3>${h.season - 1}-${String(h.season).slice(2)}</h3>${h.champ != null ? `<span>${logo(L.team(h.champ), 24)} <b>${esc(L.team(h.champ).full)}</b> def. ${esc(L.team(h.runnerUp).abbr)} (${h.finals})</span>` : '<span class="muted">Playoffs in progress</span>'}${h.userRec ? `<span class="muted">Your record: ${h.userRec}</span>` : ''}</div>
      <div class="awards"><div><small>MVP</small>${nm(h.mvp)}</div><div><small>DPOY</small>${nm(h.dpoy)}</div><div><small>ROY</small>${nm(h.roy)}</div><div><small>6MOY</small>${nm(h.smoy)}</div><div><small>MIP</small>${nm(h.mip)}</div></div>
      ${h.allnba ? `<div class="allnba">${h.allnba.map((t, i) => `<div><small>All-NBA ${['1st', '2nd', '3rd'][i]}</small><span>${t.map(nm).join(', ')}</span></div>`).join('')}</div>` : ''}
      ${h.allstar ? `<details><summary>All-Stars</summary><div class="muted small">East: ${h.allstar.East.map(id => esc(L.P(id) ? L.P(id).name : '')).join(', ')}<br>West: ${h.allstar.West.map(id => esc(L.P(id) ? L.P(id).name : '')).join(', ')}</div></details>` : ''}</div>`).join('');
    const o = g.owner;
    const ownerHist = o && o.history.length ? `<div class="card"><h3>Your tenure</h3><table class="tbl"><tr><th>Season</th><th>Record</th><th>Result</th><th>Owner goal</th><th>Confidence</th></tr>${o.history.map(x => `<tr><td>${x.s - 1}-${String(x.s).slice(2)}</td><td>${x.w}-${x.l}</td><td>${X.RESULT_NAME[x.r]}</td><td>${esc(x.goal)}</td><td>${x.conf}</td></tr>`).join('')}</table></div>` : '';
    return `<h2>History & Awards</h2>${ownerHist}${rows || '<div class="card muted">No completed seasons yet. Awards are handed out at the end of the regular season (All-Stars at the break).</div>'}`;
  };

  // ---------- finances ----------
  VIEWS.finances = () => {
    const g = G();
    const status = pay => pay > L.APRON2 ? '<span class="tag red">2nd apron</span>' : pay > L.APRON1 ? '<span class="tag red">1st apron</span>' : pay > L.TAX ? '<span class="tag orange">Tax</span>' : pay > L.CAP ? '<span class="tag">Over cap</span>' : '<span class="tag green">Cap space</span>';
    const rows = g.teams.map((t, i) => ({ t, i, pay: L.payroll(i) })).sort((a, b) => b.pay - a.pay).map(x => `<tr class="${x.i === g.userTid ? 'me' : ''}"><td>${logo(x.t, 20)} ${esc(x.t.full)}</td><td>${U.money(x.pay)}</td><td class="${x.pay > L.CAP ? 'neg' : 'pos'}">${x.pay > L.CAP ? '-' : ''}${U.money(Math.abs(L.CAP - x.pay))}</td><td>${status(x.pay)}</td></tr>`).join('');
    const pay = L.payroll(g.userTid);
    const lines = [['Cap', L.CAP], ['Tax', L.TAX], ['1st apron', L.APRON1], ['2nd apron', L.APRON2]];
    const max = L.APRON2 * 1.12;
    const gauge = `<div class="gauge"><i style="width:${Math.min(100, pay / max * 100)}%"></i>${lines.map(([n, v], i) => `<span style="left:${v / max * 100}%"><em class="${i % 2 ? 'lo' : ''}">${n}</em></span>`).join('')}</div>`;
    const tax = pay > L.TAX ? Math.round((pay - L.TAX) * 1.75) : 0;
    const rules = pay > L.APRON2 ? 'Over the second apron: you can\'t take back more salary than you send out in trades, and can\'t combine contracts to match a bigger one.' : pay > L.APRON1 ? 'Over the first apron: incoming salary in trades must be within 110% of outgoing.' : pay > L.CAP ? 'Over the cap: you can take back up to 125% (+$250K) of outgoing salary, more on small deals.' : 'Under the cap: you can absorb salary in trades as long as you stay under the cap.';
    const mine = L.roster(g.userTid).sort((a, b) => b.sal - a.sal).map(p => `<tr><td>${plink(p)}</td><td>${ovr(p.ovr)}</td><td>${U.money(p.sal)}</td><td>${p.yrs}${p.nextSal ? ` <span class="tag green">EXT ${U.money(p.nextSal)}</span>` : ''}</td><td>${U.money(L.marketSalary(p))}</td></tr>`).join('');
    return `<div class="grid2"><div class="card"><h3>Your payroll: ${U.money(pay)}</h3>${gauge}
      <div class="muted small">Cap ${U.money(L.CAP)} · Tax ${U.money(L.TAX)} · 1st apron ${U.money(L.APRON1)} · 2nd apron ${U.money(L.APRON2)}${L.team(g.userTid).dead ? ' · Dead money ' + U.money(L.team(g.userTid).dead) : ''}</div>
      ${tax ? `<div class="warnbox card">Estimated luxury tax bill: <b>${U.money(tax)}</b>. The owner notices.</div>` : ''}
      <div class="tips muted small"><b>Trade rules for you right now:</b> ${rules}</div>
      <table class="tbl"><tr><th>Player</th><th>OVR</th><th>Salary</th><th>Yrs</th><th>Market value</th></tr>${mine}</table></div>
      <div class="card"><h3>League payrolls</h3><table class="tbl"><tr><th>Team</th><th>Payroll</th><th>Cap room</th><th>Status</th></tr>${rows}</table></div></div>`;
  };

  // ---------- event wiring ----------
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = ACT[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el.dataset, el, e); }
  });
  document.addEventListener('change', e => { const el = e.target.closest('[data-chg]'); if (el && CHG[el.dataset.chg]) CHG[el.dataset.chg](el, e); });
  document.addEventListener('input', e => { const el = e.target.closest('[data-inp]'); if (el && CHG[el.dataset.inp]) CHG[el.dataset.inp](el, e); });

  return { ask, st, ACT, CHG, VIEWS, render, go, shell, modal, closeModal, toast, logo, head, ovr, plink, tlink, injTag, tagsFor, moodTag, perGame, rec, boxScore, analysisHtml, playerModal, poLabel, table, tabs, icon, tvBar, prospectRange, offerCard, $ };
})();
