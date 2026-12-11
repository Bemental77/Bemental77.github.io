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
  function show(id, on) { $(id).hidden = !on; }
  function inviteLink(room) { return location.origin + '/magic.html?np=' + encodeURIComponent(room) + '&join=1' + (transport === 'local' ? '&net=local' : ''); }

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
    const connected = !!W.state();                 // truthy only once the link has come up for the first time (mtg/net.js)
    const dl = ENG.phase === 'download', starting = ENG.phase === 'start' && !ENG.up;
    let text = '';
    if (q.get('fake') === '1') text = '';
    else if (dl) text = ENG.total ? 'Loading the game engine... ' + MB(Math.min(ENG.loaded, ENG.total)) + ' MB of ' + MB(ENG.total) + ' MB' : (ENG.loaded ? 'Loading the game engine... ' + MB(ENG.loaded) + ' MB' : 'Loading the game engine...');
    else if (starting) text = 'Starting the game engine...';
    else if (ENG.phase === 'error') text = 'The game engine did not load. Reload the page to try again.';
    else if (ENG.up && connected && !ENG.duel) text = 'Connected. Setting up the match...';
    else if (ENG.up && !connected) text = ENG.fromCache ? 'Game engine ready (loaded from your browser\'s saved copy). Waiting for the other player...' : 'Game engine ready. Waiting for the other player...';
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
    window.__mtgView = { text, pct, connected, phase: ENG.phase, up: ENG.up, duel: ENG.duel, fromCache: ENG.fromCache };
  }
  W.onState = () => { try { renderEngine(); } catch (_e) { /* ignore */ } };
  // lines the engine prints: its first state means it has drawn, the duel phase means the match is on
  window.__mtgEngLine = function (t) {
    if (!ENG.up && /entergamestate:/.test(t)) { ENG.up = true; ENG.phase = 'up'; renderEngine(); }
    if (!ENG.duel && /enterduelphase:play/.test(t)) { ENG.duel = true; renderEngine(); }
  };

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
      // hand the bytes to the Emscripten loader (no second download) and pre-set the language so its language screen is skipped:
      // the engine then loads its cards and parks at the main menu on its own, before the friend has even connected.
      const M = window.Module;
      M.getPreloadedPackage = () => data.buf;
      M.wasmBinary = wasm.buf;
      (M.preRun = M.preRun || []).push(() => { try { M.FS.mkdirTree('/Res/settings'); M.FS.writeFile('/Res/settings/options.txt', 'Lang=en\n'); } catch (_e) { /* the engine then shows its language list and the menu auto-start picks one */ } });
      ENG.phase = 'start'; renderEngine();
      addScript();
    } catch (e) {
      // no Cache API / fetch problem: let Emscripten download the files itself
      ENG.phase = 'start'; renderEngine(); addScript();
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
      try { history.replaceState(null, '', '/magic.html?np=' + encodeURIComponent(room) + '&host=1' + (transport === 'local' ? '&net=local' : '') + (q.get('fake') === '1' ? '&fake=1' : '')); } catch (_e) { /* ignore */ }
    }
  }

  function hostNew(room) { $('hostBtn').disabled = true; say('Opening your game...'); start('host', room || N().makeCode(5, 'mtg')); }

  function init() {
    $('hostBtn').addEventListener('click', () => hostNew());
    $('copyBtn').addEventListener('click', () => { const i = $('invite'); i.select(); try { navigator.clipboard.writeText(i.value); } catch (_e) { document.execCommand('copy'); } say('Link copied.'); });
    const np = q.get('np');
    if (np && q.get('join') === '1') { show('hostRow', false); say('Joining ' + np + '...'); start('guest', np); }
    else if (np && q.get('host') === '1') hostNew(np);
    // test seams (net=local only): a lossy link, and a fast resend timer
    if (transport === 'local' && q.get('drop')) W._testDrop(parseFloat(q.get('drop')));
    window.__mtgReady = true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
