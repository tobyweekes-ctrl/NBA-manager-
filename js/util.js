// ---------- Utilities ----------
const U = (() => {
  let seed = Date.now() % 2147483647;
  function rand() { // mulberry32
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const r = (a, b) => a + (b - a) * rand();
  const ri = (a, b) => Math.floor(r(a, b + 1));
  const chance = p => rand() < p;
  const pick = arr => arr[Math.floor(rand() * arr.length)];
  function wpick(arr, wf) {
    let tot = 0; const ws = arr.map(x => { const w = Math.max(0, wf(x)); tot += w; return w; });
    if (tot <= 0) return pick(arr);
    let x = rand() * tot;
    for (let i = 0; i < arr.length; i++) { x -= ws[i]; if (x <= 0) return arr[i]; }
    return arr[arr.length - 1];
  }
  function gauss(m = 0, s = 1) {
    let u = 0, v = 0; while (u === 0) u = rand(); while (v === 0) v = rand();
    return m + s * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const money = v => '$' + (v / 1e6).toFixed(v >= 1e7 ? 1 : 2) + 'M';
  const pct = (m, a) => a ? (m / a * 100).toFixed(1) : '-';
  const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  // dates are handled as day offsets from a season start (UTC)
  function addDays(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function fmtDate(iso, opts) { const d = new Date(iso + 'T12:00:00Z'); return d.toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC', month: 'short', day: 'numeric' }, opts || {})); }
  function dow(iso) { return new Date(iso + 'T12:00:00Z').getUTCDay(); }
  function clockStr(sec) { sec = Math.max(0, sec); const m = Math.floor(sec / 60), s = Math.floor(sec % 60); if (sec < 60) return (Math.round(sec * 10) / 10).toFixed(1); return m + ':' + String(s).padStart(2, '0'); }
  function ovrColor(o) { return o >= 90 ? '#b388ff' : o >= 85 ? '#4fc3f7' : o >= 80 ? '#66bb6a' : o >= 75 ? '#d4e157' : o >= 70 ? '#ffca28' : o >= 65 ? '#ffa726' : '#ef5350'; }
  const posOrder = { PG: 0, SG: 1, SF: 2, PF: 3, C: 4 };
  const ht = inches => Math.floor(inches / 12) + "'" + (inches % 12) + '"';
  return { rand, r, ri, chance, pick, wpick, gauss, shuffle, clamp, lerp, money, pct, f1, esc, addDays, fmtDate, dow, clockStr, ovrColor, posOrder, ht, setSeed: s => { seed = s; } };
})();
if (typeof window !== 'undefined') window.U = U;
if (typeof module !== 'undefined') module.exports = U;
