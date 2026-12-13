// mtg/page.js - pairing for magic.html: host gets a link, a friend opens it, both engines are joined by WagicNet.
// Pairing/approval/relay are lib/netplay.js (Netplay.Session), used exactly as pokemonarena/js/online.js uses it:
// our frames are type 'lsmtg', sent with session._send() and received by wrapping session._onRoomMsg.
(function () {
  'use strict';
  const q = new URLSearchParams(location.search);
  const transport = q.get('net') === 'local' ? 'local' : 'peerjs';
  const $ = (id) => document.getElementById(id);
  const N = () => window.Netplay;
  const W = window.WagicNet;
  const GAME_KEY = 'Wagic MTG';
  const st = { session: null, role: null, room: null, admitted: false, admittedId: null, engineLoaded: false };
  window.__mtg = st;

  function say(t) { $('status').textContent = t; }
  function show(id, on) { const e = $(id); if (e) e.hidden = !on; }
  function fmtQ() { return st.play && st.play.fmt === 'commander' ? '&fmt=commander' : ''; }
  function inviteLink(room) { return location.origin + '/magic.html?np=' + encodeURIComponent(room) + '&join=1' + fmtQ() + (transport === 'local' ? '&net=local' : ''); }

  // ---- the engine: download with real progress, keep a copy in the browser, start it, show what is happening ----
  // The engine (/mtg/wagic.{js,wasm,data}, about 63 MB) is fetched here instead of by the Emscripten loader, so the page knows how far along it is.
  // The two big files are kept in the Cache API keyed by URL and checked against the server's ETag / length with a HEAD request, so a returning
  // visitor downloads nothing (and sees "loaded from your browser's saved copy"); a changed file is fetched again.
  // The engine is started as soon as the link is OPEN, not when the friend arrives: WagicNet.role()/state() stay empty until the first
  // connection (mtg/net.js), so the engine parks at its main menu and only auto-starts the linked duel once the peer is there.
  const ENG = { phase: 'idle', loaded: 0, total: 0, fromCache: false, up: false, duel: false, wasmBytes: 0, dataBytes: 0 };
  window.__mtgEng = ENG;
  const MB = (n) => (n / 1e6).toFixed(n >= 1e7 ? 0 : 1);
  const CACHE = 'wagic-engine-v1';
  async function headTag(url) {
    try { const r = await fetch(url, { method: 'HEAD' }); if (!r.ok) return null; const len = +r.headers.get('content-length') || 0; return { tag: (r.headers.get('etag') || r.headers.get('last-modified') || '') + '|' + len, len }; } catch (_e) { return null; }
  }
  /** fetch url as an ArrayBuffer, calling onBytes(n) with each chunk's size; served from the Cache API when the stored copy still matches the server */
  async function getBuf(url, onBytes, rawLen) {
    let cache = null; try { cache = await caches.open(CACHE); } catch (_e) { /* no Cache API: plain fetch below */ }
    const h = await headTag(url);
    if (cache && h && h.tag.length > 1) {
      const hit = await cache.match(url);
      if (hit && hit.headers.get('x-wagic-tag') === h.tag) { const b = await hit.arrayBuffer(); onBytes(b.byteLength); return { buf: b, cached: true, len: b.byteLength }; }
    }
    const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
    // Content-Length is the GZIP length on GitHub Pages (the chunks below are unpacked), so it cannot size the buffer: rawLen (from the engine's own
    // package table, see loadEngine) does, and without it the bytes are collected in parts.
    let out = rawLen ? new Uint8Array(rawLen) : null, got = 0; const parts = [];
    if (r.body && r.body.getReader) {
      const rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; if (out && got + value.length <= out.length) out.set(value, got); else { if (out) { parts.push(out.subarray(0, got)); out = null; } parts.push(value); } got += value.length; onBytes(value.length); }
    } else { const b = await r.arrayBuffer(); got = b.byteLength; onBytes(got); out = new Uint8Array(b); }
    let buf;
    if (out && got === out.length) buf = out.buffer;
    else { const all = new Uint8Array(got); let o = 0; for (const c of parts) { all.set(c, o); o += c.length; } buf = all.buffer; }
    if (cache && h && h.tag.length > 1) { try { cache.put(url, new Response(buf.slice(0), { headers: { 'x-wagic-tag': h.tag, 'content-type': 'application/octet-stream' } })); } catch (_e) { /* quota: not fatal */ } }
    return { buf, cached: false, len: got };
  }
  function renderEngine() {
    const solo = !!st.solo, connected = solo || !!W.state();                 // truthy only once the link has come up for the first time (mtg/net.js)
    const dl = ENG.phase === 'download', starting = ENG.phase === 'start' && !ENG.up;
    let text = '';
    if (q.get('fake') === '1') text = '';
    else if (dl) text = ENG.total ? 'Loading the game engine... ' + MB(Math.min(ENG.loaded, ENG.total)) + ' MB of ' + MB(ENG.total) + ' MB' : (ENG.loaded ? 'Loading the game engine... ' + MB(ENG.loaded) + ' MB' : 'Loading the game engine...');
    else if (starting) text = 'Starting the game engine...';
    else if (ENG.phase === 'error') text = 'The game engine did not load. Reload the page to try again.';
    else if (ENG.up && connected && !ENG.duel && !solo) text = 'Connected. Setting up the match...';
    else if (ENG.up && !connected && !solo) text = ENG.fromCache ? 'Game engine ready (loaded from your browser\'s saved copy). Waiting for the other player...' : 'Game engine ready. Waiting for the other player...';
    const pct = dl && ENG.total ? Math.min(100, Math.round(ENG.loaded * 100 / ENG.total)) : (starting ? 100 : (ENG.up ? 100 : 0));
    const show = !!text && ENG.phase !== 'idle';
    for (const id of ['prog', 'over']) {
      const el = $(id); if (!el) continue;
      const here = id === 'over' ? (connected && !ENG.duel) : !connected;
      el.hidden = !(show && here);
      const t = el.querySelector('.ptext'), b = el.querySelector('.pbar > i');
      if (t) t.textContent = text; if (b) b.style.width = pct + '%';
    }
    // the canvas belongs to the match: it stays off-screen (still running) until the link is up, so nobody can click Wagic's own menu
    const stage = $('stage'); if (stage) stage.classList.toggle('parked', !connected);
    document.body.classList.toggle('playing', !!connected);
    window.__mtgView = { text, pct, connected, phase: ENG.phase, up: ENG.up, duel: ENG.duel, fromCache: ENG.fromCache };
  }
  // stall detector: friend play that is connected but has not reached the duel after 25 s says exactly where it is stuck
  setInterval(() => {
    const d = $('diag'); if (!d) return;
    if (!st.solo && W.state() === 'connected' && !ENG.duel) { if (!connectedAt) connectedAt = Date.now(); } else connectedAt = 0;
    const stuck = connectedAt && Date.now() - connectedAt > 25000;
    d.hidden = !stuck; if (!stuck) return;
    let rel = ''; try { rel = JSON.stringify(W.stats()); } catch (_e) { /* ignore */ }
    d.textContent = 'Taking too long. Screenshot this and send it to Casey.\nrole=' + W.role() + ' link=' + W.phase() + ' engine=' + ENG.phase + ' up=' + ENG.up + ' duel=' + ENG.duel + '\nnet=' + rel + '\nengine said: ' + ENGLOG.slice(-4).join(' | ') + '\nisolated=' + window.crossOriginIsolated + ' ua=' + navigator.userAgent.slice(0, 90);
  }, 2000);
  W.onState = () => { try { renderEngine(); } catch (_e) { /* ignore */ } };
  // lines the engine prints: its first state means it has drawn, the duel phase means the match is on
  const ENGLOG = []; let connectedAt = 0;
  window.__mtgEngLine = function (t) {
    if (!/failed to load|GL emulation|Selected soundtrack|^sound\//.test(t)) { ENGLOG.push(String(t).slice(0, 160)); if (ENGLOG.length > 12) ENGLOG.shift(); }
    if (!ENG.up && /entergamestate:/.test(t)) { ENG.up = true; ENG.phase = 'up'; renderEngine(); }
    if (!ENG.duel && /enterduelphase:play/.test(t)) { ENG.duel = true; renderEngine(); }
    { const m = /wagic:duelover\s*(win|lose|quit)?/.exec(t); if (m && window.__mtgOnOver) window.__mtgOnOver('duel', m[1] || 'quit'); }
    if (/wagic:editorover/.test(t) && window.__mtgOnOver) window.__mtgOnOver('editor', '');
  };


  // ---- saved profile / decks / settings (single player) -------------------------------------------------------------
  // Wagic keeps everything the player makes in /Res/profiles, /Res/player and /Res/settings. Those live in the engine's in-memory file system,
  // so this saves them to IndexedDB (a few small files) and puts them back before the engine starts. Only files that differ from what the
  // engine package shipped are stored, plus a note of shipped files the player deleted.
  const PERSIST_DIRS = ['/Res/profiles', '/Res/player', '/Res/settings'];
  const Persist = { pristine: null, timer: 0, on: false, lastSave: 0, stats: { restored: 0, saved: 0, err: '' } };
  function idb() {
    return new Promise((res, rej) => {
      let r; try { r = indexedDB.open('wagic-userdata', 1); } catch (e) { rej(e); return; }
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  const idbAll = (db) => new Promise((res, rej) => { const o = {}; const c = db.transaction('files').objectStore('files').openCursor(); c.onsuccess = () => { const k = c.result; if (k) { o[k.key] = k.value; k.continue(); } else res(o); }; c.onerror = () => rej(c.error); });
  function fnv(u8) { let h = 2166136261 >>> 0; for (let i = 0; i < u8.length; i++) { h ^= u8[i]; h = Math.imul(h, 16777619) >>> 0; } return u8.length + ':' + h; }
  function walk(FS, dir, out) {
    let names; try { names = FS.readdir(dir); } catch (_e) { return; }
    for (const n of names) {
      if (n === '.' || n === '..') continue;
      const p = dir + '/' + n; let s; try { s = FS.stat(p); } catch (_e) { continue; }
      if (FS.isDir(s.mode)) walk(FS, p, out); else { try { out[p] = FS.readFile(p); } catch (_e) { /* ignore */ } }
    }
  }
  function snapshot(FS) { const files = {}; for (const d of PERSIST_DIRS) walk(FS, d, files); return files; }
  function mkdirsOf(FS, path) { const parts = path.split('/').slice(1, -1); let cur = ''; for (const s of parts) { cur += '/' + s; try { FS.mkdir(cur); } catch (_e) { /* exists */ } } }
  async function persistRestore(M) {
    // runs while the engine is held back by a run dependency; waits for the engine's own data package, then lays the saved files over it
    for (let i = 0; i < 3000 && !(M.FS && (() => { try { M.FS.stat('/Res/rules/classic.txt'); return true; } catch (_e) { return false; } })()); i++) await new Promise((r) => setTimeout(r, 20));
    const FS = M.FS;
    let saved = {};
    try { saved = await idbAll(await idb()); } catch (e) { Persist.stats.err = 'open: ' + e; }
    Persist.pristine = {};
    const orig = snapshot(FS);
    for (const k in orig) Persist.pristine[k] = fnv(orig[k]);
    let n = 0;
    for (const k in saved) {
      const v = saved[k];
      try {
        if (v === null) { try { FS.unlink(k); } catch (_e) { /* not there */ } continue; }
        mkdirsOf(FS, k); FS.writeFile(k, new Uint8Array(v)); n++;
      } catch (_e) { /* skip one bad file */ }
    }
    Persist.stats.restored = n;
  }
  async function persistSave() {
    const M = window.Module; if (!M || !M.FS || !Persist.pristine) return;
    try {
      const now = snapshot(M.FS), rows = {};
      for (const k in now) { if (Persist.pristine[k] !== fnv(now[k])) rows[k] = now[k].slice().buffer; }
      for (const k in Persist.pristine) if (!(k in now)) rows[k] = null;
      const db = await idb();
      await new Promise((res, rej) => { const tx = db.transaction('files', 'readwrite'), os = tx.objectStore('files'); os.clear(); for (const k in rows) os.put(rows[k], k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      Persist.stats.saved = Object.keys(rows).length; Persist.lastSave = Date.now();
    } catch (e) { Persist.stats.err = 'save: ' + e; }
  }
  function persistStart() {
    if (Persist.on) return; Persist.on = true;
    Persist.timer = setInterval(persistSave, 5000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persistSave(); });
    window.addEventListener('pagehide', persistSave);
  }
  window.__mtgPersist = Persist; window.__mtgPersistSave = persistSave;

  // The download is separate from the start: the engine downloads while the player picks a profile and a deck (prefetch), and is only started
  // (loadEngine) once the profile/deck/mode are known, because the profile and deck have to be in its file system before it boots.
  let prePromise = null;
  function prefetch() {
    if (prePromise) return prePromise;
    if (q.get('fake') === '1') return (prePromise = Promise.resolve(null));
    prePromise = (async () => {
      ENG.phase = 'download'; renderEngine();
      // sizes are UNPACKED bytes (what the progress counts); the server sends gzip, so Content-Length cannot be used. The data package's own
      // table, in the loader script the engine ships with ("remote_package_size"), gives its unpacked length; the wasm's is known once it is read.
      let pkgRaw = 0;
      try { const jt = await (await fetch('/mtg/wagic.js')).text(); const m = /"remote_package_size"\s*:\s*(\d+)/.exec(jt); if (m) pkgRaw = +m[1]; } catch (_e) { /* no total: the bar shows MB only */ }
      ENG.dataBytes = pkgRaw;
      let last = 0; const tick = (n) => { ENG.loaded += n; const t = performance.now(); if (t - last > 120) { last = t; renderEngine(); } };
      const wasmP = getBuf('/mtg/wagic.wasm', tick).then((w) => { ENG.wasmBytes = w.len; if (pkgRaw) ENG.total = pkgRaw + w.len; renderEngine(); return w; });
      const [data, wasm] = await Promise.all([getBuf('/mtg/wagic.data', tick, pkgRaw), wasmP]);
      ENG.fromCache = data.cached && wasm.cached; ENG.loaded = ENG.total = data.len + wasm.len;
      ENG.phase = 'ready'; renderEngine();
      return { data, wasm };
    })();
    prePromise.catch(() => { ENG.phase = 'error'; renderEngine(); });
    return prePromise;
  }

  // what the engine must find in its file system before it boots: the language, the active profile, that profile's deck #1
  function applyPlay(FS) {
    const pl = st.play || {};
    let o = ''; try { o = new TextDecoder().decode(FS.readFile('/Res/settings/options.txt')); } catch (_e) { /* none yet */ }
    const set = (k, v) => { const re = new RegExp('^' + k + '=.*$', 'm'); o = re.test(o) ? o.replace(re, k + '=' + v) : o + (o && !o.endsWith('\n') ? '\n' : '') + k + '=' + v + '\n'; };
    set('Lang', 'en'); if (pl.profile) set('Profile', pl.profile);
    try { FS.mkdirTree('/Res/settings'); FS.writeFile('/Res/settings/options.txt', o); } catch (_e) { /* ignore */ }
    // The engine plays deck #1 of the profile. The hub's own picks are written there (marked #HUB:1); a deck the player built in slot 1 is never lost:
    // it is moved to the first free slot first.
    if (pl.profile) {
      const dir = '/Res/profiles/' + pl.profile;
      try {
        FS.mkdirTree(dir);
        if (pl.deckText && !pl.keepSlot1) {
          let old = null; try { old = new TextDecoder().decode(FS.readFile(dir + '/deck1.txt')); } catch (_e) { /* none */ }
          if (old && !/^#HUB:1/m.test(old)) for (let i = 2; i < 200; i++) { let free = false; try { FS.stat(dir + '/deck' + i + '.txt'); } catch (_e) { free = true; } if (free) { FS.writeFile(dir + '/deck' + i + '.txt', old); break; } }
          FS.writeFile(dir + '/deck1.txt', pl.deckText);
        }
      } catch (_e) { /* ignore */ }
    }
    window.WagicPlay = { mode: pl.mode || '', opp: pl.opp || 0, useDeck: !!pl.deckText, rules: pl.rules || '' };
  }

  async function loadEngine() {
    const useFake = q.get('fake') === '1';
    // the test engine (?fake=1) fixes its H/G tag from WagicNet.role() the moment it loads, so it keeps the old timing (load once connected);
    // the real engine only reads role() after the link is up (it is empty before that, mtg/net.js), so it can start early.
    if (useFake && W.phase() !== 'connected') return;
    if (st.engineLoaded) return; st.engineLoaded = true;
    const addScript = () => {
      const s = document.createElement('script');
      s.src = useFake ? '/mtg/fake_engine.js' : '/mtg/wagic.js';
      s.onerror = () => { ENG.phase = 'error'; renderEngine(); say('The Wagic engine file (/mtg/wagic.js) did not load.'); };
      document.body.appendChild(s);
    };
    if (useFake) { addScript(); return; }
    try {
      const { data, wasm } = await prefetch();
      // hand the bytes to the Emscripten loader (no second download)
      const M = window.Module;
      M.getPreloadedPackage = () => data.buf;
      M.wasmBinary = wasm.buf;
      // hold the engine back (run dependency) until the saved files are put back, then write profile/deck/language over them
      (M.preRun = M.preRun || []).unshift(() => { M.addRunDependency('wagic-persist'); persistRestore(M).catch(() => {}).then(() => { try { applyPlay(M.FS); } catch (_e) { /* ignore */ } persistStart(); M.removeRunDependency('wagic-persist'); }); });
      ENG.phase = 'start'; renderEngine();
      addScript();
    } catch (e) {
      ENG.phase = 'error'; renderEngine(); say('The game engine did not load. Reload the page to try again.');
    }
  }

  async function start(role, room) {
    if (st.session) { try { st.session.close(); } catch (_e) { /* ignore */ } }
    st.role = role; st.room = room;
    if (role === 'guest') loadEngine();                        // the guest has everything it needs to start downloading already
    const session = new (N().Session)({ game: role === 'host' ? GAME_KEY : null, host: role === 'host', code: room, portCount: 2, transport, ui: false });
    st.session = session;
    W._bind(role, (m) => session._send(m));
    W._setState('connecting');
    // the first player to knock is let in; a third is told the game is taken (the Arena's admission(), reduced to what two players need)
    if (role === 'host') {
      session.on('join-request', (req) => {
        if (st.admittedId && st.admittedId !== req.id) { req.deny('this game already has a player'); return; }
        st.admitted = true; st.admittedId = req.id; req.approve();
      });
    }
    const orig = session._onRoomMsg;
    session._onRoomMsg = function (m) {
      if (m && m.t === 'lsmtg') { if (session === st.session) W._rel.receive(m); return true; }
      return orig.apply(this, arguments);
    };
    session.on('status', (e) => {
      if (session !== st.session) return;
      if (e.state === 'connected') { W._setState('connected'); say(role === 'host' ? 'Your friend is in. Starting the game.' : 'Connected to the host. Starting the game.'); show('setup', false); loadEngine(); renderEngine(); }
      else if (e.state === 'failed' || e.state === 'closed' || e.state === 'signalling') {
        if (W.state() === 'connected') { W._setState('lost'); say('Connection lost. Waiting for the other player...'); }
        else if (e.state === 'failed') say('Could not connect: ' + (session.lastError || e.detail || 'unknown'));
      }
    });
    session.on('peer-left', () => { if (session === st.session && W.state() === 'connected') { W._setState('lost'); say('The other player left.'); } });
    session.on('kicked', (e) => say((e && e.why) || 'You were removed from the room.'));
    let ok = false;
    try { ok = await session.start(); } catch (e) { session.lastError = String(e && e.message ? e.message : e); }
    if (!ok) { if (W.state() !== 'connected') say('Could not open the room: ' + (session.lastError || 'unknown')); return; }
    if (role === 'host' && W.state() !== 'connected') {                   // shown only after start() resolves
      $('invite').value = inviteLink(room); show('inviteRow', true);
      loadEngine();                                                  // the engine downloads while the link is on its way to the friend
      say('Send this link to your friend. The game starts when they open it.');
      try { history.replaceState(null, '', '/magic.html?np=' + encodeURIComponent(room) + '&host=1' + fmtQ() + (transport === 'local' ? '&net=local' : '') + (q.get('fake') === '1' ? '&fake=1' : '')); } catch (_e) { /* ignore */ }
    }
  }

  function hostNew(room) { const hb = $('hostBtn'); if (hb) hb.disabled = true; say('Opening your game...'); start('host', room || N().makeCode(5, 'mtg')); }


  // sharp scaling: the engine lays the game out in 480x272 units (PSP size) but draws at whatever size the canvas backing store has
  // (window.WagicSize, polled by the engine each frame -> glViewport + scale; JGE/src/SDLmain.cpp). The backing store is therefore set to the
  // number of real device pixels the picture covers (CSS size x devicePixelRatio, at most 1920 wide), so every letter is drawn at screen
  // resolution instead of being a 480x272 picture stretched 3-4x. An older engine build ignores WagicSize and its picture is only stretched.
  const MAXW = 1920;
  function fitCanvas() {
    const c = $('canvas'); if (!c) return;
    const fsEl = document.fullscreenElement;
    // a phone held sideways keeps a 128px column of controls each side (magic.html) and has no header row; otherwise 48px is left for the header
    const side = window.matchMedia && matchMedia('(pointer:coarse) and (orientation:landscape)').matches && document.body.classList.contains('playing');
    const stageFs = fsEl && fsEl.id === 'stage';
    const w = stageFs ? screen.width : window.innerWidth - (side ? 256 : 0), h = stageFs ? screen.height : window.innerHeight - (side ? 0 : 48);
    // fill the window (aspect 480:272 kept)
    const s = Math.min(w / 480, h / 272);
    const cw = Math.floor(480 * s), ch = Math.floor(272 * s);
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const bw = Math.max(480, Math.min(MAXW, Math.round(cw * dpr))), bh = Math.round(bw * 272 / 480);
    if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
    const z = window.WagicSize; if (!z || z.w !== bw || z.h !== bh) window.WagicSize = { w: bw, h: bh };
    if (c.style.width !== cw + 'px') c.style.width = cw + 'px'; if (c.style.height !== ch + 'px') c.style.height = ch + 'px'; if (c.style.imageRendering !== 'auto') c.style.imageRendering = 'auto';
  }
  window.addEventListener('resize', fitCanvas); document.addEventListener('fullscreenchange', fitCanvas);
  // the engine's own video setup clears the canvas size it was given, so the fit is re-applied whenever it drifts (cheap: only writes when different)
  setInterval(fitCanvas, 400);
  // the engine renames the tab "Wagic"; this page is the Magic site, so keep its own title
  const TITLE = 'Magic: The Gathering online';
  function keepTitle() { if (document.title !== TITLE) document.title = TITLE; }
  try { new MutationObserver(keepTitle).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true }); } catch (_e) { /* ignore */ }
  setInterval(keepTitle, 1000);

  function playLocal(cfg) { st.play = cfg; st.solo = true; loadEngine(); renderEngine(); }
  function init() {
    $('hostBtn').addEventListener('click', () => hostNew());
    $('copyBtn').addEventListener('click', () => { const i = $('invite'); i.select(); try { navigator.clipboard.writeText(i.value); } catch (_e) { document.execCommand('copy'); } say('Link copied.'); });
    fitCanvas(); keepTitle();
    prefetch();                                                       // the engine downloads while the player picks a profile and a deck
    // test seams (net=local only): a lossy link, and a fast resend timer
    if (transport === 'local' && q.get('drop')) W._testDrop(parseFloat(q.get('drop')));
    window.__mtgReady = true;
  }
  // the hub (mtg/hub.js) drives these
  window.__mtgApi = { playLocal, hostNew: (room) => { hostNew(room); }, joinGuest: (room) => { show('hostRow', false); say('Joining ' + room + '...'); start('guest', room); }, setPlay: (cfg) => { st.play = cfg; }, saveNow: () => persistSave(), eng: ENG, inviteLink };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
