'use strict';
// Backyard Football: SAVE AND RESUME for the real game (ScummVM WebAssembly).
// The engine build has no IDBFS ("IDBFS is no longer included by default; build with -lidbfs.js", engine/scummvm.js), so /saves is plain in-memory
// MEMFS and every save, coach, team, record book and hall of fame file the game writes (all under savepath=/saves) vanished on reload.
// This module keeps a copy of every file under /saves in IndexedDB (localStorage if IndexedDB is unusable), restores them into /saves before the
// engine starts, and copies every change back (FS.close hook + a 1 s poll + flush on visibilitychange/pagehide). It also exports / imports them.
//   BFSave.ready            -> Promise, the stored files are loaded
//   BFSave.restore(FS)      -> writes the stored files into FS /saves (call before the engine starts)
//   BFSave.watch(FS)        -> starts mirroring FS /saves to the store
//   BFSave.flush()          -> Promise, scans now and waits until the store has the files
//   BFSave.list()           -> [{name,size,t}]
//   BFSave.exportJSON()     -> string;  BFSave.importJSON(text, FS?) -> {count, names}
//   BFSave.on(fn)           -> fn({type:'saved'|'removed'|'restored'|'imported', names})
(function (root) {
  const DB = 'bf-saves', STORE = 'files', DIR = '/saves', LS = 'bf_save_';
  const NAME_OK = /^[A-Za-z0-9 _.,()\-\\\/]{1,120}$/, MAX_FILE = 8 << 20, MAX_FILES = 400;
  const S = { files: new Map(), backend: 'none', error: null, listeners: [], FS: null, snap: new Map(), timer: null, pending: Promise.resolve(), stats: { writes: 0, deletes: 0, scans: 0 } };
  const emit = (type, names) => { for (const f of S.listeners) { try { f({ type, names }); } catch (e) {} } };
  const goodName = n => typeof n === 'string' && NAME_OK.test(n) && !/(^|[\\\/])\.\.?([\\\/]|$)/.test(n) && !/^[\\\/]/.test(n);

  // ---- bytes <-> base64 (chunked)
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = t => { const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

  // ---- backends
  function idbOpen() {
    return new Promise((res, rej) => {
      if (!root.indexedDB) return rej(new Error('no indexedDB'));
      let r; try { r = root.indexedDB.open(DB, 1); } catch (e) { return rej(e); }
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error || new Error('indexedDB open failed')); r.onblocked = () => rej(new Error('indexedDB blocked'));
    });
  }
  const idbTx = (db, mode, fn) => new Promise((res, rej) => { const tx = db.transaction(STORE, mode); const out = fn(tx.objectStore(STORE)); tx.oncomplete = () => res(out && out.result !== undefined ? out.result : undefined); tx.onerror = tx.onabort = () => rej(tx.error || new Error('tx failed')); });
  let db = null;
  async function backendLoad() {
    try {
      db = await idbOpen(); S.backend = 'indexeddb';
      const keys = await idbTx(db, 'readonly', st => st.getAllKeys()), vals = await idbTx(db, 'readonly', st => st.getAll());
      keys.forEach((k, i) => { const v = vals[i]; if (goodName(k) && v && v.data) S.files.set(k, { data: new Uint8Array(v.data), t: v.t || 0 }); });
      return;
    } catch (e) { db = null; S.error = String(e && e.message || e); }
    try { // fallback: localStorage
      S.backend = 'localstorage';
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(LS)) { const n = k.slice(LS.length); try { const v = JSON.parse(localStorage.getItem(k)); if (goodName(n) && v && typeof v.d === 'string') S.files.set(n, { data: unb64(v.d), t: v.t || 0 }); } catch (e) {} } }
    } catch (e) { S.backend = 'none'; S.error = (S.error || '') + ' / ' + String(e && e.message || e); }
  }
  function backendPut(name, data, t) {
    if (db) return idbTx(db, 'readwrite', st => { st.put({ data, t }, name); });
    if (S.backend === 'localstorage') { try { localStorage.setItem(LS + name, JSON.stringify({ d: b64(data), t })); } catch (e) { S.error = String(e); } }
    return Promise.resolve();
  }
  function backendDel(name) {
    if (db) return idbTx(db, 'readwrite', st => { st.delete(name); });
    if (S.backend === 'localstorage') { try { localStorage.removeItem(LS + name); } catch (e) {} }
    return Promise.resolve();
  }
  const queue = fn => (S.pending = S.pending.then(fn, fn).catch(e => { S.error = String(e && e.message || e); }));

  // ---- FS helpers
  function mkdirs(FS, path) { const parts = path.split('/').filter(Boolean); let p = ''; for (const x of parts) { p += '/' + x; try { FS.mkdir(p); } catch (e) {} } }
  function fsList(FS) { // every regular file under /saves -> Map(name -> {size, mt})
    const out = new Map();
    (function walk(dir, pre) {
      let ents; try { ents = FS.readdir(dir); } catch (e) { return; }
      for (const n of ents) {
        if (n === '.' || n === '..') continue;
        let st; try { st = FS.stat(dir + '/' + n); } catch (e) { continue; }
        if (FS.isDir(st.mode)) walk(dir + '/' + n, pre + n + '/');
        else if (FS.isFile(st.mode)) out.set(pre + n, { size: st.size, mt: +st.mtime });
      }
    })(DIR, '');
    return out;
  }

  const api = {
    get backend() { return S.backend; }, get error() { return S.error; }, stats: S.stats,
    ready: null,
    on(fn) { S.listeners.push(fn); },
    list() { return [...S.files].map(([name, v]) => ({ name, size: v.data.length, t: v.t })).sort((a, b) => a.name < b.name ? -1 : 1); },
    restore(FS) {
      S.FS = FS; mkdirs(FS, DIR); const names = [];
      for (const [name, v] of S.files) {
        try { const i = name.lastIndexOf('/'); if (i > 0) mkdirs(FS, DIR + '/' + name.slice(0, i)); FS.writeFile(DIR + '/' + name, v.data); names.push(name); } catch (e) { S.error = 'restore ' + name + ': ' + e; }
      }
      S.snap = fsList(FS); // what is there now counts as already stored
      if (names.length) emit('restored', names);
      return names;
    },
    scan() { // compare /saves with the last snapshot; queue the writes/deletes
      const FS = S.FS; if (!FS) return;
      S.stats.scans++;
      const now = fsList(FS), changed = [], gone = [];
      for (const [name, f] of now) { const o = S.snap.get(name); if (!o || o.size !== f.size || o.mt !== f.mt) changed.push(name); }
      for (const name of S.snap.keys()) if (!now.has(name)) gone.push(name);
      S.snap = now;
      for (const name of changed) {
        let data; try { data = FS.readFile(DIR + '/' + name); } catch (e) { continue; }
        data = new Uint8Array(data); const t = Date.now(); S.files.set(name, { data, t }); S.stats.writes++;
        queue(() => backendPut(name, data, t));
      }
      for (const name of gone) { S.files.delete(name); S.stats.deletes++; queue(() => backendDel(name)); }
      if (changed.length) emit('saved', changed);
      if (gone.length) emit('removed', gone);
    },
    watch(FS) {
      S.FS = FS; if (S.timer) return;
      // FS.close hook: a game's write is complete when it closes the file; scan shortly after
      const orig = FS.close; let dbt = null;
      FS.close = function (stream) { const r = orig.apply(this, arguments); try { if (stream && stream.path && String(stream.path).startsWith(DIR + '/')) { clearTimeout(dbt); dbt = setTimeout(api.scan, 120); } } catch (e) {} return r; };
      S.timer = setInterval(api.scan, 1000);
      const f = () => { api.scan(); };
      addEventListener('pagehide', f); addEventListener('beforeunload', f);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') f(); });
    },
    flush() { api.scan(); return S.pending; },
    exportJSON() {
      return JSON.stringify({ app: 'backyardfootball-saves', version: 1, exportedAt: new Date().toISOString(), files: [...S.files].map(([name, v]) => ({ name, t: v.t, data: b64(v.data) })) });
    },
    importJSON(text, FS) {
      let j; try { j = JSON.parse(text); } catch (e) { throw new Error('That file is not a Backyard Football save export (not JSON).'); }
      if (!j || j.app !== 'backyardfootball-saves' || !Array.isArray(j.files)) throw new Error('That file is not a Backyard Football save export.');
      if (j.files.length > MAX_FILES) throw new Error('Too many files in the export (' + j.files.length + ').');
      const ok = [];
      for (const f of j.files) {
        if (!f || !goodName(f.name) || typeof f.data !== 'string') throw new Error('The export has a file with a bad name or data: ' + String(f && f.name).slice(0, 40));
        const data = unb64(f.data); if (data.length > MAX_FILE) throw new Error('A file in the export is too big: ' + f.name);
        ok.push({ name: f.name, data, t: Number(f.t) || Date.now() });
      }
      const names = [];
      for (const f of ok) {
        S.files.set(f.name, { data: f.data, t: f.t }); queue(() => backendPut(f.name, f.data, f.t)); names.push(f.name);
        const fs = FS || S.FS;
        if (fs) { try { mkdirs(fs, DIR); const i = f.name.lastIndexOf('/'); if (i > 0) mkdirs(fs, DIR + '/' + f.name.slice(0, i)); fs.writeFile(DIR + '/' + f.name, f.data); } catch (e) {} }
      }
      if (S.FS) S.snap = fsList(S.FS);
      emit('imported', names);
      return { count: names.length, names, pending: S.pending };
    },
    _debug: S,
  };
  api.ready = backendLoad();
  root.BFSave = api;
})(window);
