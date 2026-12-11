// ---------- Boot & new-game screen ----------
const App = (() => {
  const esc = U.esc;
  async function slotsHtml() {
    if (typeof Store === 'undefined') return '';
    const slots = await Store.list(); if (!slots.length) return '';
    return `<div class="slots"><h3>Continue a saved career</h3>${slots.map(m => `<div class="slot" style="--tc:${m.color || '#4fc3f7'}"><div class="grow"><b>${esc(m.name)}</b><div class="muted small">${m.season - 1}-${String(m.season).slice(2)} · ${esc(m.phase)} · ${m.w}-${m.l} · ${new Date(m.updated).toLocaleDateString()}</div></div><button class="btn primary sm" data-slot="${m.id}">Continue</button><button class="btn sm danger" data-del="${m.id}">Delete</button></div>`).join('')}</div>`;
  }
  async function loadSlot(id) {
    const json = await Store.read(id); if (!json) return false;
    Store.setCurrent(id); L.load(json);
    const root = document.getElementById('start'); root.classList.add('hidden'); root.innerHTML = '';
    document.getElementById('app').classList.remove('hidden');
    UI.st.calMonth = null; UI.go('home');
    return true;
  }
  async function newGameScreen() {
    document.getElementById('app').classList.add('hidden');
    const D = window.NBA_DATA;
    const root = document.getElementById('start');
    root.classList.remove('hidden');
    // quick team strength preview from raw data
    const tOvr = tid => { const r = D.players.filter(p => p.tid === tid).sort((a, b) => b.ovr - a.ovr).slice(0, 10); const w = [0.18, 0.16, 0.14, 0.12, 0.1, 0.08, 0.07, 0.06, 0.05, 0.04]; return (r.reduce((s, p, i) => s + p.ovr * w[i], 0) / w.slice(0, r.length).reduce((a, b) => a + b, 0)).toFixed(1); };
    const cards = D.teams.map((t, i) => ({ t, i, o: +tOvr(i) })).sort((a, b) => b.o - a.o).map(({ t, i, o }) => {
      const top = D.players.filter(p => p.tid === i).sort((a, b) => b.ovr - a.ovr).slice(0, 3);
      const pay = D.players.filter(p => p.tid === i).reduce((s, p) => s + p.sal, 0);
      return `<div class="tcard pick" data-team="${i}" style="--tc:${t.color}">${UI.logo(t, 60)}<div><b>${esc(t.full)}</b><div class="muted small">${t.conf} · ${t.div}</div><div>Team OVR <b>${o}</b> · Payroll ${U.money(pay)}</div><div class="muted small">${top.map(p => esc(p.name) + ' ' + p.ovr).join(' · ')}</div></div></div>`;
    }).join('');
    root.innerHTML = `<div class="start-wrap"><div class="start-hero"><h1>🏀 Courtside GM</h1><p>${D.seasonLabel} season · ${D.players.length} real NBA players · all 30 teams</p>
      <label>Clutch shot difficulty <select id="ng-clutch"><option value="easy">Easy</option><option value="normal" selected>Normal</option><option value="hard">Hard</option><option value="legend">Hall of Fame</option></select></label>
      <label>Trade AI <select id="ng-trade"><option value="easy">Generous</option><option value="normal" selected>Realistic</option><option value="hard">Tough</option></select></label>
      ${await slotsHtml()}
      <p class="muted">Or start a new career: choose the franchise you'll run.</p></div><div class="teamgrid">${cards}</div></div>`;
    root.querySelectorAll('[data-slot]').forEach(el => el.addEventListener('click', () => loadSlot(el.dataset.slot)));
    root.querySelectorAll('[data-del]').forEach(el => el.addEventListener('click', async () => { if (await UI.ask('Delete this save and its backups permanently?', 'Delete')) { await Store.remove(el.dataset.del); newGameScreen(); } }));
    root.querySelectorAll('.tcard.pick').forEach(el => el.addEventListener('click', () => {
      const tid = +el.dataset.team;
      if (typeof Store !== 'undefined') Store.setCurrent(Store.newId());
      L.newGame(tid, { clutch: document.getElementById('ng-clutch').value, tradeDiff: document.getElementById('ng-trade').value, liveSpeed: '2' });
      L.save();
      root.classList.add('hidden'); root.innerHTML = '';
      document.getElementById('app').classList.remove('hidden');
      UI.st.calMonth = null;
      UI.go('home');
    }));
  }
  async function boot() {
    if (typeof Store !== 'undefined') {
      await Store.init();
      try { if (Store.current && await loadSlot(Store.current)) return; } catch (e) { console.error(e); }
      return newGameScreen();
    }
    if (L.hasSave()) {
      try { L.load(); document.getElementById('app').classList.remove('hidden'); UI.go('home'); return; }
      catch (e) { console.error(e); }
    }
    newGameScreen();
  }
  return { boot, newGameScreen };
})();
window.addEventListener('DOMContentLoaded', App.boot);
