// ---------- Save storage: IndexedDB save slots + automatic backups ----------
// IndexedDB holds hundreds of MB, so long careers don't hit localStorage's ~5 MB wall.
// Falls back to localStorage when IndexedDB is unavailable (private mode, old browsers).
const Store = (() => {
  const DBN = 'courtside-gm', VER = 1, LEGACY = 'nbagm_save_v1', CUR = 'nbagm_cur_slot', MAX_BACKUPS = 6;
  let db = null, ready = false, current = null, lastBackupKey = null, pending = Promise.resolve();

  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const done = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
  function open() {
    return new Promise(res => {
      try {
        if (!window.indexedDB) return res(null);
        const r = indexedDB.open(DBN, VER);
        r.onupgradeneeded = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('saves')) d.createObjectStore('saves', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('backups')) d.createObjectStore('backups', { keyPath: 'key' });
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => res(null);
        r.onblocked = () => res(null);
      } catch (e) { res(null); }
    });
  }
  // localStorage fallback ---------------------------------------------------
  const lsMeta = () => { try { return JSON.parse(localStorage.getItem('nbagm_meta') || '[]'); } catch (e) { return []; } };
  const lsSetMeta = m => localStorage.setItem('nbagm_meta', JSON.stringify(m));

  async function init() {
    db = await open();
    ready = true;
    try { current = localStorage.getItem(CUR); } catch (e) { current = null; }
    // move a pre-slot save into slot 1
    let legacy = null; try { legacy = localStorage.getItem(LEGACY); } catch (e) { }
    if (legacy && !(await list()).length) {
      try {
        const g = JSON.parse(legacy);
        const id = newId();
        await write(id, legacy, metaOf(g, id));
        setCurrent(id);
        if (db) localStorage.removeItem(LEGACY);
      } catch (e) { console.error(e); }
    }
    return !!db;
  }
  const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  function setCurrent(id) { current = id; lastBackupKey = null; try { if (id) localStorage.setItem(CUR, id); else localStorage.removeItem(CUR); } catch (e) { } }
  function metaOf(g, id) {
    const t = g.teams[g.userTid];
    let w = 0, l = 0;
    for (const x of g.games || []) if (x.played && !x.po && (x.h === g.userTid || x.a === g.userTid)) { const us = x.h === g.userTid; if ((us ? x.hs : x.as) > (us ? x.as : x.hs)) w++; else l++; }
    return { id, team: t.full, abbr: t.abbr, color: t.color, season: g.season, phase: g.phase, day: g.day, w, l, updated: Date.now(), name: (g.settings && g.settings.slotName) || t.full };
  }
  async function write(id, json, meta) {
    if (db) {
      const tx = db.transaction(['meta', 'saves'], 'readwrite');
      tx.objectStore('saves').put({ id, data: json });
      tx.objectStore('meta').put(meta);
      await done(tx);
    } else {
      localStorage.setItem('nbagm_slot_' + id, json);
      const m = lsMeta().filter(x => x.id !== id); m.push(meta); lsSetMeta(m);
    }
  }
  async function list() {
    if (db) { const tx = db.transaction('meta'); return (await req(tx.objectStore('meta').getAll())).sort((a, b) => b.updated - a.updated); }
    return lsMeta().sort((a, b) => b.updated - a.updated);
  }
  async function read(id) {
    if (db) { const tx = db.transaction('saves'); const r = await req(tx.objectStore('saves').get(id)); return r ? r.data : null; }
    return localStorage.getItem('nbagm_slot_' + id);
  }
  async function remove(id) {
    if (db) {
      const keys = (await backups(id)).map(b => b.key);
      const tx = db.transaction(['meta', 'saves', 'backups'], 'readwrite');
      tx.objectStore('meta').delete(id); tx.objectStore('saves').delete(id);
      keys.forEach(k => tx.objectStore('backups').delete(k));
      await done(tx);
    } else { localStorage.removeItem('nbagm_slot_' + id); lsSetMeta(lsMeta().filter(x => x.id !== id)); }
    if (current === id) setCurrent(null);
  }
  // backups -------------------------------------------------------------------
  async function backups(id) {
    if (!db) return [];
    const tx = db.transaction('backups');
    const all = await req(tx.objectStore('backups').getAll());
    return all.filter(b => b.slot === id).map(b => ({ key: b.key, slot: b.slot, label: b.label, at: b.at, size: b.data.length })).sort((a, b) => b.at - a.at);
  }
  async function backup(id, json, label) {
    if (!db) return false;
    const key = id + '|' + Date.now();
    const tx = db.transaction('backups', 'readwrite');
    tx.objectStore('backups').put({ key, slot: id, label, at: Date.now(), data: json });
    await done(tx);
    const old = (await backups(id)).slice(MAX_BACKUPS);
    if (old.length) { const t2 = db.transaction('backups', 'readwrite'); old.forEach(b => t2.objectStore('backups').delete(b.key)); await done(t2); }
    return true;
  }
  async function readBackup(key) { if (!db) return null; const tx = db.transaction('backups'); const r = await req(tx.objectStore('backups').get(key)); return r ? r.data : null; }

  // Save the running game (called by L.save). Serialised writes, auto-backup at each new phase.
  function save(g, json) {
    if (!current) setCurrent(newId());
    const id = current, meta = metaOf(g, id);
    const bkKey = g.season + ':' + g.phase;
    const wantBackup = lastBackupKey !== null && lastBackupKey !== bkKey;
    if (lastBackupKey === null) lastBackupKey = bkKey;
    pending = pending.then(async () => {
      await write(id, json, meta);
      if (wantBackup) { await backup(id, json, `${g.season - 1}-${String(g.season).slice(2)} · ${g.phase}`); lastBackupKey = bkKey; }
    }).catch(e => { console.error(e); if (typeof UI !== 'undefined' && UI.toast) UI.toast('Save failed: ' + (e && e.message || e), 'bad'); });
    return pending;
  }
  const flush = () => pending;

  return { init, list, read, remove, backups, backup, readBackup, save, flush, newId, setCurrent, get current() { return current; }, get ready() { return ready; }, get idb() { return !!db; } };
})();
if (typeof module !== 'undefined') module.exports = Store;
