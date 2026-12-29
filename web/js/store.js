// Saved data: setup and scores in localStorage, round videos in IndexedDB.
(function () {
  const SH = window.SH, KEY = 'shootshouse.v1';
  const base = {
    shooter: '', guns: [{ id: 'g1', name: 'Training pistol', kind: 'pistol', color: 'red' }], gun: 'g1',
    stage: { title: 'Stage 1', hits: 2, targets: { 0: 'shoot', 1: 'shoot', 2: 'shoot' } }, orders: {},
    set: { min: 1, max: 4, live: true, misses: false, voice: true, sense: 1, delay: 0, record: true, limit: 90 }, rounds: [],
  };
  let d; try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  SH.db = Object.assign({}, base, d || {}); SH.db.set = Object.assign({}, base.set, SH.db.set);
  SH.save = () => { try { localStorage.setItem(KEY, JSON.stringify(SH.db)); } catch (e) {} };
  const open = () => new Promise((ok, no) => { const r = indexedDB.open('shootshouse', 1); r.onupgradeneeded = () => r.result.createObjectStore('video'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const run = async (mode, f) => { const b = await open(); return new Promise((ok, no) => { const t = b.transaction('video', mode), q = f(t.objectStore('video')); t.oncomplete = () => ok(q.result); t.onerror = () => no(t.error); }); };
  SH.video = { put: (k, v) => run('readwrite', (s) => s.put(v, k)), get: (k) => run('readonly', (s) => s.get(k)), del: (k) => run('readwrite', (s) => s.delete(k)) };
})();
