'use strict';
// Backyard Football (real game, ScummVM WASM). Loader + all input methods + mute.
(function () {
  const $ = id => document.getElementById(id);
  const cv = $('canvas'), qs = new URLSearchParams(location.search);
  const bf = window.bf = { events: [], mode: null, muted: false, volume: 1, qs };
  // ?join=CODE = a friend link: a private lobby board where the two players are paired automatically (quick match on a board of two). The code is 6 to 12 letters or digits.
  const JOIN = (() => { const j = (qs.get('join') || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12); return j.length >= 6 ? j : ''; })();
  const mkLink = c => location.origin + location.pathname.replace(/index\.html$/, '') + '?join=' + c;
  const rid8 = () => { const u = crypto.getRandomValues(new Uint8Array(8)); let s = ''; for (const b of u) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]; return s; };
  const sleepMs = ms => new Promise(r => setTimeout(r, ms));
  // keep the WebGL drawing buffer readable so the page can LOOK at the game screen (js/bf-screens.js): the real game's online sign-in waits for screens instead of guessing with timers
  { const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, a) { if (this === cv && /webgl/i.test(String(t))) a = Object.assign({}, a, { preserveDrawingBuffer: true }); return gc.call(this, t, a); }; }

  // ScummVM clamps its window to the display size; on phones that shrinks the 640x480 game. Report a large screen to SDL.
  for (const k of ['width', 'height', 'availWidth', 'availHeight']) { try { const real = screen[k]; Object.defineProperty(screen, k, { get: () => Math.max(real, k.endsWith('idth') ? 1920 : 1080), configurable: true }); } catch (e) {} }

  // ---------- audio master gain (volume slider + mute) : installed BEFORE the engine creates its AudioContext ----------
  // One volume for both games: the value is kept in 'bf_volume' AND as masterVol / muted inside Smash's settings object (bys.settings.v1), and read back from
  // there first, so what is set here applies in Backyard Kids Smash and the other way round (Smash merges unknown fields; see NEEDS in the report).
  const SET_KEY = 'bys.settings.v1', clamp01 = v => Math.max(0, Math.min(1, v));
  function readShared() {
    const r = { v: null, m: null };
    try { const s = JSON.parse(localStorage.getItem(SET_KEY) || '{}') || {}; if (typeof s.masterVol === 'number' && isFinite(s.masterVol)) r.v = clamp01(s.masterVol); if (typeof s.muted === 'boolean') r.m = s.muted; } catch (e) {}
    return r;
  }
  function writeShared() {
    try { localStorage.setItem('bf_volume', String(bf.volume)); localStorage.setItem('bf_muted', bf.muted ? '1' : '0'); } catch (e) {}
    try { // merge into Smash's settings (never replaces other fields; leaves a corrupt value alone)
      const raw = localStorage.getItem(SET_KEY); let s = {}; if (raw) { s = JSON.parse(raw); if (!s || typeof s !== 'object' || Array.isArray(s)) return; }
      s.masterVol = bf.volume; s.muted = bf.muted; localStorage.setItem(SET_KEY, JSON.stringify(s));
    } catch (e) {}
  }
  const masters = new WeakMap(); bf.audio = { ctxs: [] };
  const origConnect = AudioNode.prototype.connect;
  const target = () => bf.muted ? 0 : bf.volume;
  function masterFor(ctx) {
    let m = masters.get(ctx);
    if (!m) {
      const g = ctx.createGain(), an = ctx.createAnalyser(), post = ctx.createAnalyser();
      g.gain.value = target();
      origConnect.call(g, post); origConnect.call(post, ctx.destination); origConnect.call(g, an);
      m = { g, post }; masters.set(ctx, m); bf.audio.ctxs.push({ ctx, g, post });
    }
    return m;
  }
  AudioNode.prototype.connect = function (dest, a, b) {
    if (dest && typeof AudioDestinationNode !== 'undefined' && dest instanceof AudioDestinationNode && this.context === dest.context)
      return origConnect.call(this, masterFor(this.context).g, a, b), dest;
    return origConnect.call(this, dest, a, b);
  };
  function paintVolume() {
    const p = Math.round(bf.volume * 100), r = $('volume');
    if (String(r.value) !== String(p)) r.value = String(p);
    $('volpct').textContent = (bf.muted ? 'MUTE' : p + '%'); r.setAttribute('aria-valuetext', p + ' percent' + (bf.muted ? ', muted' : ''));
    $('spkTxt').textContent = bf.muted ? 'MUTE' : 'SND';
    $('mute').setAttribute('aria-pressed', bf.muted); $('mute').title = bf.muted ? 'Unmute (M)' : 'Mute (M)';
    $('vol').dataset.muted = bf.muted ? '1' : '0';
  }
  function applyMute(persist = true) {
    for (const c of bf.audio.ctxs) { try { c.g.gain.setTargetAtTime(target(), c.ctx.currentTime, 0.01); } catch (e) { c.g.gain.value = target(); } }
    paintVolume(); if (persist) writeShared();
  }
  { const sh = readShared(); let v = sh.v; if (v === null) { try { const x = parseFloat(localStorage.getItem('bf_volume')); if (isFinite(x)) v = clamp01(x); } catch (e) {} } bf.volume = v === null ? 1 : v;
    let m = sh.m; if (m === null) { try { m = localStorage.getItem('bf_muted') === '1'; } catch (e) { m = false; } } bf.muted = !!m; }
  bf.setMuted = v => { bf.muted = !!v; applyMute(); };
  bf.toggleMute = () => bf.setMuted(!bf.muted);
  bf.setVolume = v => { bf.volume = clamp01(Math.round(Number(v) * 100) / 100 || 0); if (bf.volume > 0 && bf.muted) bf.muted = false; applyMute(); }; // dragging the volume up while muted brings the sound back
  // another tab or the other game changed the shared value: follow it
  addEventListener('storage', e => { if (e.key === SET_KEY || e.key === 'bf_volume' || e.key === 'bf_muted' || e.key === null) { const sh = readShared(); if (sh.v !== null) bf.volume = sh.v; if (sh.m !== null) bf.muted = sh.m; applyMute(false); } });
  // measured output level (RMS 0..1) before and after the master gain, for testing
  bf.level = () => bf.audio.ctxs.map(c => { const a = new Float32Array(c.post.fftSize); c.post.getFloatTimeDomainData(a); let s = 0; for (const x of a) s += x * x; return { state: c.ctx.state, gain: c.g.gain.value, rmsAfterGain: Math.sqrt(s / a.length) }; });

  // ---------- layout: 4:3 letterboxed, crisp ----------
  function layout() {
    const vv = window.visualViewport, vw = vv ? vv.width : innerWidth, vh = vv ? vv.height : innerHeight;
    const s = Math.min(vw / 640, vh / 480), w = Math.floor(640 * s), h = Math.floor(480 * s);
    cv.style.setProperty('width', w + 'px', 'important'); cv.style.setProperty('height', h + 'px', 'important');
    cv.style.setProperty('left', Math.floor((vw - w) / 2) + 'px', 'important'); cv.style.setProperty('top', Math.floor((vh - h) / 2) + 'px', 'important');
    $('rotate').hidden = !(vh > vw * 1.1 && vw < 800) || bf.rotDismissed || $('gate').style.display === '';
    // the top button bar wraps to two rows on a phone: the rotate hint and the touch legend sit under it (--uibot), never over its buttons
    document.documentElement.style.setProperty('--uibot', Math.ceil($('ui').getBoundingClientRect().bottom) + 'px');
  }
  try { new ResizeObserver(() => layout()).observe($('ui')); } catch (e) {}
  addEventListener('resize', layout); if (window.visualViewport) visualViewport.addEventListener('resize', layout);
  addEventListener('orientationchange', () => setTimeout(layout, 200));
  $('rotx').onclick = () => { bf.rotDismissed = true; layout(); };

  // ---------- fullscreen ----------
  const fsEl = document.documentElement, reqFs = fsEl.requestFullscreen || fsEl.webkitRequestFullscreen;
  function toggleFs() {
    if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else if (reqFs) { try { const p = reqFs.call(fsEl); p && p.catch && p.catch(() => {}); } catch (e) {} }
  }
  if (!reqFs) $('fs').style.display = 'none';
  $('fs').onclick = toggleFs; $('mute').onclick = () => { bf.toggleMute(); $('mute').blur(); if (gate.style.display === 'none') cv.focus(); };
  { const r = $('volume'), back = () => { setTimeout(() => { r.blur(); if (gate.style.display === 'none') cv.focus(); }, 0); };
    r.addEventListener('input', () => bf.setVolume(r.value / 100));
    r.addEventListener('pointerup', back); r.addEventListener('pointercancel', back); // after a pointer use the keyboard goes back to the game (arrows would keep moving the slider)
    r.addEventListener('wheel', e => { e.preventDefault(); bf.setVolume(Math.max(0, Math.min(1, bf.volume + (e.deltaY < 0 ? 0.05 : -0.05)))); }, { passive: false }); }
  applyMute(false);

  // ---------- data loading ----------
  const gate = $('gate'), msg = $('msg'), fill = $('fill');
  function fail(e) { console.error(e); $('err').hidden = false; $('err').textContent = 'Could not start: ' + (e && e.message || e) + '\n(Reload to retry. Needs a current Chrome, Edge, Firefox or Safari.)'; msg.textContent = 'Failed.'; bf.error = String(e && e.stack || e); }
  let lazy = qs.has('lazy') ? qs.get('lazy') !== '0' : (qs.has('preload') ? false : matchMedia('(pointer:coarse)').matches || (navigator.deviceMemory && navigator.deviceMemory <= 4));
  bf.mode = lazy ? 'lazy' : 'preload';
  let FSref = null, man = null, ready = false;

  function lazyFile(FS, f, urls) {
    const BS = 1 << 20, CAP = 64, cache = new Map(); // 1 MiB blocks, LRU 64 MiB
    FS.createFile('/game', f.name, null, true, false);
    const node = FS.lookupPath('/game/' + f.name).node;
    node.usedBytes = f.size; node.timestamp = Date.now();
    const CH = man.chunk;
    // asynchronous pre-fetch of one block into the same cache the synchronous read uses (so the engine's first reads are cache hits and the page never freezes on them)
    f.warm = async bi => {
      if (cache.has(bi)) return; const start = bi * BS; if (start >= f.size) return; const end = Math.min(start + BS, f.size) - 1, ci = Math.floor(start / CH), off = start - ci * CH, n = end - start + 1; let err = null;
      for (let tr = 0; tr < 4; tr++) {
        try { const r = await fetch(urls[ci], { headers: { Range: 'bytes=' + off + '-' + (off + n - 1) } }); const ab = new Uint8Array(await r.arrayBuffer());
          let d = null; if (r.status === 206 && ab.length === n) d = ab; else if (r.status === 200 && ab.length >= off + n) d = ab.slice(off, off + n);
          if (d) { if (!cache.has(bi)) cache.set(bi, d); bf.warmed = (bf.warmed || 0) + 1; return; } err = new Error('warm status ' + r.status);
        } catch (e) { err = e; }
        await sleepMs(400 * (tr + 1));
      }
      throw err;
    };
    function block(bi) {
      let b = cache.get(bi); if (b) { cache.delete(bi); cache.set(bi, b); return b; }
      const start = bi * BS, end = Math.min(start + BS, f.size) - 1, ci = Math.floor(start / CH), off = start - ci * CH;
      const n = end - start + 1; let x = null, t = '', o2 = 0, ok = false;
      // a synchronous read: retried (a blip on a phone link must not freeze the game for good); a read that still fails is SHOWN (the gate comes back with the error), never silent
      for (let tr = 0; tr < 4 && !ok; tr++) {
        try { x = new XMLHttpRequest(); x.open('GET', urls[ci], false); x.overrideMimeType('text/plain; charset=x-user-defined'); x.setRequestHeader('Range', 'bytes=' + off + '-' + (off + n - 1)); x.send(null);
          if (x.status === 206) { t = x.responseText; o2 = 0; ok = t.length >= n; } else if (x.status === 200) { t = x.responseText; o2 = off; ok = t.length >= off + n; } // 200 = a server that ignores Range sent the whole file
        } catch (e) { x = { status: 0 }; }
        if (!ok) { bf.lazyRetries = (bf.lazyRetries || 0) + 1; const t0 = Date.now(); while (Date.now() - t0 < 300 * (tr + 1)) { /* busy wait: this read is synchronous */ } }
      }
      if (!ok) { const er = new Error('Could not read the game data (' + (x && x.status) + ') for ' + f.name + ' at ' + start); try { fail(er); gate.style.display = ''; } catch (e2) {} throw er; }
      b = new Uint8Array(n);
      for (let i = 0; i < n; i++) b[i] = t.charCodeAt(o2 + i) & 255;
      cache.set(bi, b); if (cache.size > CAP) cache.delete(cache.keys().next().value);
      bf.lazyReads = (bf.lazyReads || 0) + 1; return b;
    }
    node.stream_ops = Object.assign({}, node.stream_ops, {
      read(stream, buffer, offset, length, position) {
        if (position >= f.size) return 0; length = Math.min(length, f.size - position); let done = 0;
        while (done < length) { const p = position + done, bi = Math.floor(p / BS), b = block(bi), o = p - bi * BS, n = Math.min(b.length - o, length - done); buffer.set(b.subarray(o, o + n), offset + done); done += n; }
        return done;
      }, write() { throw new FS.ErrnoError(1); }
    });
    node.mode = 0o444 | 0o100000;
  }

  // The game's first frame needs about 16 MiB of its data, read at a fixed list of places (from a server log of a real start). Fetch them asynchronously, with progress, while the player is on the start
  // screen or in the lobby: the engine's synchronous reads are then cache hits. Without this a slow link means a long black frozen screen.
  const WARM = { 'FOOTBALL.HE0': [0], 'FOOTBALL.(B)': [0, 1, 2, 3], 'football.he4': [0], 'FOOTBALL.(A)': [126, 127, 128, 129, 130, 131, 132, 133, 134, 135] };
  function startWarm() {
    const jobs = []; for (const f of man.files) for (const bi of (WARM[f.name] || [])) if (f.warm) jobs.push([f, bi]);
    bf.warm = { total: jobs.length, done: 0, failed: 0 }; let next = 0;
    const worker = async () => { while (next < jobs.length) { const j = jobs[next++]; try { await j[0].warm(j[1]); } catch (e) { bf.warm.failed++; bf.warm.err = String(e && e.message || e); } bf.warm.done++; fill.style.width = (60 + 40 * bf.warm.done / bf.warm.total).toFixed(1) + '%'; } };
    bf.warmP = Promise.all([worker(), worker(), worker(), worker()]).then(() => { bf.warm.finished = true; });
  }
  async function loadData(FS) {
    man = await (await fetch('data/manifest.json', { cache: 'no-cache' })).json();
    FS.mkdir('/game');
    const total = man.files.reduce((a, f) => a + f.size, 0); let got = 0;
    if (lazy) {
      msg.textContent = 'Preparing game data (streaming on demand)...';
      for (const f of man.files) lazyFile(FS, f, f.chunks.map(c => new URL('data/' + c.name, location.href).href));
      fill.style.width = '60%'; startWarm(); return;
    }
    for (const f of man.files) {
      const s = FS.open('/game/' + f.name, 'w'); let fileGot = 0;
      for (const c of f.chunks) {
        msg.textContent = 'Downloading ' + f.name + ' ...';
        const r = await fetch('data/' + c.name); if (!r.ok) throw new Error('Download failed (' + r.status + '): data/' + c.name);
        const rd = r.body.getReader(); let cg = 0;
        for (;;) { const { done, value } = await rd.read(); if (done) break; FS.write(s, value, 0, value.length, fileGot + cg); cg += value.length; got += value.length; fill.style.width = (got / total * 100).toFixed(1) + '%'; }
        if (cg !== c.size) throw new Error('Size mismatch in ' + c.name + ' (' + cg + ' of ' + c.size + ')');
        fileGot += cg;
      }
      FS.close(s);
    }
    fill.style.width = '100%';
  }

  // in-browser integrity check: hash the files as the engine will see them
  bf.verify = async function () {
    const FS = FSref, out = {};
    for (const f of man.files) {
      const buf = new Uint8Array(f.size), s = FS.open('/game/' + f.name, 'r'); let p = 0;
      while (p < f.size) { const n = Math.min(4 << 20, f.size - p); const r = FS.read(s, buf, p, n, p); if (!r) break; p += r; }
      FS.close(s);
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
      const hex = [...h].map(x => x.toString(16).padStart(2, '0')).join(''); out[f.name] = hex === f.sha256 ? 'OK' : 'MISMATCH ' + hex;
    }
    return out;
  };

  // ---------- saves + records panel ----------
  const fmtT = t => { try { return new Date(t).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return ''; } };
  const fmtSize = n => n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
  const panel = $('panel');
  function paintSaves() {
    const list = BFSave.list(), L = $('saveList'); L.replaceChildren();
    $('saveInfo').textContent = 'The game\'s own saves (coaches, seasons, record book, hall of fame) are kept in this browser (' + (BFSave.backend === 'indexeddb' ? 'IndexedDB' : BFSave.backend === 'localstorage' ? 'localStorage' : 'NOT SAVED: storage unavailable') + ') and come back after a reload. Export them to keep a copy or move them to another device.' + (BFSave.error ? ' (' + BFSave.error + ')' : '');
    if (!list.length) { const d = document.createElement('div'); d.className = 'dim'; d.textContent = 'No saved files yet. Save inside the game (coach / season) and they appear here.'; L.append(d); }
    for (const f of list) { const r = document.createElement('div'); r.className = 'srow'; const a = document.createElement('span'); a.textContent = f.name; const b = document.createElement('span'); b.textContent = fmtSize(f.size) + (f.t ? ' - ' + fmtT(f.t) : ''); r.append(a, b); L.append(r); }
  }
  const sm = t => { $('saveMsg').textContent = t; };
  function paintRecords() {
    const R = $('pRecords'); R.replaceChildren(); const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
    const pf = BFRecords.profile(), s = BFRecords.stats(), pct = s.matches ? Math.round(s.wins / s.matches * 100) + '%' : '-';
    R.append(el('p', 'dim', 'Records for ' + pf.name + (pf.id === 'guest' ? ' (pick a profile in Backyard Kids Smash to keep records under your name)' : '') + '. Counted from every finished match: online matches (the score the game itself reports) '
      + (bf.offlineResults ? 'and matches against the computer.' : 'only; the real game does not report the result of a match against the computer to the page, so those are not counted (see Records note).')));
    const grid = el('div', 'rgrid');
    const cell = (k, v) => { const c = el('div', 'rcell'); c.append(el('b', '', v), el('small', '', k)); grid.append(c); };
    cell('Played', s.matches); cell('Won', s.wins); cell('Lost', s.losses); cell('Tied', s.ties); cell('Win rate', pct);
    cell('Points for', s.pf); cell('Points against', s.pa); cell('Win streak', s.streak); cell('Best streak', s.bestStreak); cell('Biggest win', s.bestMargin ? '+' + s.bestMargin : '-');
    cell('ONLINE W-L-T', s.online.w + '-' + s.online.l + '-' + s.online.t); cell('CPU W-L-T', s.cpu.w + '-' + s.cpu.l + '-' + s.cpu.t);
    R.append(grid); R.append(el('b', '', 'Recent matches'));
    if (!s.history.length) R.append(el('div', 'dim', 'None yet.'));
    for (const h of s.history.slice(0, 12)) R.append(el('div', 'srow', '')), R.lastChild.append(el('span', '', (h.res === 'W' ? 'WIN ' : h.res === 'L' ? 'LOSS ' : 'TIE ') + h.my + '-' + h.their + ' vs ' + (h.opp || 'CPU')), el('span', '', (h.mode === 'online' ? 'ONLINE ' : 'CPU ') + fmtT(h.t)));
    const rs = el('button', 'lbtn red', 'Reset my football records'); rs.onclick = () => { if (confirm('Erase the football records of ' + pf.name + '?')) { BFRecords.reset(pf.id); paintRecords(); } };
    R.append(rs);
  }
  function openPanel(tab) { panel.hidden = false; showTab(tab || 'saves'); }
  function showTab(t) { $('pSaves').hidden = t !== 'saves'; $('pRecords').hidden = t !== 'records'; $('tabSaves').classList.toggle('on', t === 'saves'); $('tabRecords').classList.toggle('on', t === 'records'); if (t === 'saves') paintSaves(); else paintRecords(); }
  function closePanel() { panel.hidden = true; if (gate.style.display === 'none') cv.focus(); }
  $('savesBtn').onclick = () => openPanel('saves'); $('gateSaves').onclick = () => openPanel('saves'); $('pclose').onclick = closePanel;
  $('tabSaves').onclick = () => showTab('saves'); $('tabRecords').onclick = () => showTab('records');
  panel.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closePanel(); }); panel.addEventListener('keyup', e => e.stopPropagation());
  panel.addEventListener('pointerdown', e => { if (e.target === panel) closePanel(); });
  $('ui').addEventListener('click', e => { if (e.detail > 0 && gate.style.display === 'none' && e.target.closest('button,a') && panel.hidden) setTimeout(() => { try { document.activeElement.blur(); } catch (x) {} cv.focus(); }, 0); });
  $('saveExport').onclick = async () => {
    await BFSave.flush(); const list = BFSave.list(); if (!list.length) { sm('Nothing to export yet.'); return; }
    const blob = new Blob([BFSave.exportJSON()], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'backyard-football-saves-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    sm('Exported ' + list.length + ' file(s).');
  };
  $('saveImport').onclick = () => $('saveFile').click();
  $('saveFile').onchange = async () => {
    const f = $('saveFile').files[0]; $('saveFile').value = ''; if (!f) return;
    try {
      if (f.size > 40 << 20) throw new Error('That file is too big to be a save export.');
      const r = BFSave.importJSON(await f.text(), FSref); await r.pending;
      sm('Imported ' + r.count + ' file(s).' + (bf.started ? ' Reload this page so the game loads them.' : ' They load when you start the game.')); paintSaves();
    } catch (e) { sm('Import failed: ' + (e && e.message || e)); }
  };
  BFSave.on(ev => { if (!panel.hidden && !$('pSaves').hidden) paintSaves(); if (ev.type === 'saved') { bf.savedAt = Date.now(); bf.savedNames = ev.names; try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {} } });
  BFRecords.on(() => { if (!panel.hidden && !$('pRecords').hidden) paintRecords(); });
  bf.openPanel = openPanel;

  // ---------- records: which profile, and the match results the game reports ----------
  // The profile is the one active in the shared profile store (backyardsmash/profiles.js, P1 slot), else Guest. Entries are kept in bf-records.js (bf.records.v1); if the shared store
  // offers recordGame(game, profileId, entry) it is called too (see NEEDS_FROM_OTHERS in the report), so the profile page can show them.
  import('../../backyardsmash/profiles.js').then(m => {
    const P = m.profiles || m.default; if (!P || !P.activeProfile) return; bf.profiles = P;
    const upd = () => { let a = null; try { a = P.activeProfile(0); } catch (e) {} BFRecords.setProfile(a && a.id && !a.guest && a.id !== 'g' && a.id !== 'guest' ? { id: a.id, name: a.name } : null); };
    upd(); P.addEventListener('change', upd);
  }).catch(e => { bf.profileError = String(e && e.message || e); });
  // The game's own end-of-match report (HE script matchup.scu, online games only): kludge 2001 2225 <user> <array> -> BYOnline 'game_results' {user, fields[32]}, sent once for each of the two players.
  //   fields[0] = 1 if that player's team has the higher points, fields[1] = that team's points (stat 15 of lsc2079, the one the winner is decided by), fields[27] = the other team's points.
  // We read my message (user === my id) and cross-check with the opponent's (its fields[1] must be my fields[27]).
  const pendRes = {}; let pendT = null, resN = 0;
  function finishResults(ev, ids) {
    clearTimeout(pendT); const me = pendRes.me, pe = pendRes.peer; pendRes.me = pendRes.peer = null; if (!me && !pe) return;
    const my = me ? me[1] : pe[27], their = me ? me[27] : pe[1];
    const agree = me && pe ? (me[1] === pe[27] && me[27] === pe[1]) : null;
    const out = BFRecords.record({ id: 'on:' + ev.peer.id + ':' + (bf.bridgeAt | 0) + ':' + (++resN), mode: 'online', opp: ev.peer.name, my, their });
    bf.lastResult = { my, their, agree, dup: out.dup, mine: me, theirs: pe };
    try { const P = bf.profiles, pr = BFRecords.profile(); if (!out.dup && P && typeof P.recordGame === 'function') P.recordGame('football', pr.id, Object.assign({ online: true }, out.entry)); } catch (e) {}
    toast((my > their ? 'You won ' : my < their ? 'You lost ' : 'Tied ') + my + '-' + their + ' vs ' + ev.peer.name + '. Online record ' + BFRecords.line() + '.');
  }
  function onResults(ev, j, ids) {
    if (!j || !Array.isArray(j.fields) || j.fields.length < 28) { (bf.blog = bf.blog || []).push('game_results ignored (bad shape)'); return; }
    const f = j.fields.map(x => Number(x) | 0); pendRes[Number(j.user) === ids.myId ? 'me' : 'peer'] = f;
    clearTimeout(pendT); if (pendRes.me && pendRes.peer) finishResults(ev, ids); else pendT = setTimeout(() => finishResults(ev, ids), 2500);
  }

  // ---------- engine (booted after the player picks single player or online) ----------
  let startEv = null, bridge = null, onlineMod = null, booted = false;
  function boot(isOnline) {
    if (booted) return; booted = true; bf.online = !!isOnline;
    $('bar').hidden = false; $('choose').hidden = true;
    window.Module = {
      canvas: cv, noInitialRun: true, print: t => { console.log(t); bf.onEngineText && bf.onEngineText(t); }, printErr: t => { console.log('E:' + t); bf.onEngineText && bf.onEngineText(t); },
      onExit: c => { bf.exitCode = c; if (c !== 0) fail(new Error('Game exited with code ' + c)); else { bf.sess.clear(); gate.style.display = ''; msg.textContent = 'Game closed. Reload to play again.'; $('play').hidden = true; } },
      onAbort: w => fail(new Error('Engine aborted: ' + w)),
      preRun: [function () {
        Module.addRunDependency('data'); FSref = Module.FS;
        loadData(Module.FS).then(() => {
          return BFSave.ready.then(() => { try { bf.restored = BFSave.restore(Module.FS); BFSave.watch(Module.FS); } catch (e) { console.error('saves', e); bf.restoreError = String(e); } });
        }).then(() => {
          Module.FS.writeFile('/scummvm.ini', '[scummvm]\nfullscreen=false\ngfx_mode=1x\naspect_ratio=false\nconfirm_exit=false\nsavepath=/saves\n');
          try { Module.FS.mkdir('/saves'); } catch (e) {}
          Module.removeRunDependency('data');
        }).catch(fail);
      }],
      onRuntimeInitialized() { ready = true; fill.style.width = '100%'; bf.readyAt = performance.now(); if (isOnline) { msg.textContent = startEv ? 'Starting match...' : 'Game loaded. Waiting in the lobby.'; tryStartOnline(); } else { msg.textContent = 'Ready'; $('play').hidden = false; if (bf.resume && bf.resume.mode === 'single') { msg.textContent = 'Welcome back, coach!'; setTimeout(() => { callMain().then(() => skipIntro()); }, 50); } } }
    };
    if (!window.WebAssembly) fail(new Error('This browser has no WebAssembly.'));
    else { const sc = document.createElement('script'); sc.src = (isOnline ? 'engine-online/' : 'engine/') + 'scummvm.js'; sc.onerror = () => fail(new Error('Could not load ' + sc.src)); document.body.appendChild(sc); }
  }
  let mainCalled = false;
  async function callMain() {
    if (mainCalled) return; mainCalled = true;
    if (bf.warmP && !(bf.warm && bf.warm.finished)) { msg.textContent = 'Loading game data (' + bf.warm.done + '/' + bf.warm.total + ')...'; const iv = setInterval(() => { msg.textContent = 'Loading game data (' + bf.warm.done + '/' + bf.warm.total + ')...'; }, 300); await Promise.race([bf.warmP, sleepMs(90000)]); clearInterval(iv); } // the gate stays up (with its progress bar) until the data for the first frame is here
    gate.style.display = 'none'; layout(); cv.focus(); watchFirstFrame();
    setTimeout(() => { bf.started = true; try { Module.callMain(['--config=/scummvm.ini', '--path=/game'].concat(qs.has('dbg') ? ['--debuglevel=5'] : []).concat(qs.has('launcher') ? [] : ['football'])); } catch (e) { fail(e); gate.style.display = ''; } }, 30);
    bf.resumeAudio();
  }
  // the canvas is black until the engine draws; say so on screen (and in the debug log) instead of leaving a silent black page
  function watchFirstFrame() {
    let d = $('starting'); if (!d) { d = document.createElement('div'); d.id = 'starting'; d.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:5;color:#fff;font:600 18px/1.3 system-ui,sans-serif;text-align:center;padding:14px 18px;background:rgba(0,0,0,.6);border-radius:10px;pointer-events:none;max-width:80vw'; document.body.appendChild(d); }
    const t0 = Date.now(); d.textContent = 'Starting the game...'; d.hidden = false;
    const lit = () => { try { const t = window.BFScreens && BFScreens.thumb(); if (!t) return false; let n = 0; for (let i = 0; i < t.length; i += 4) if (t[i] + t[i + 1] + t[i + 2] > 45) n++; return n > 30; } catch (e) { return false; } };
    const tick = () => {
      if (lit()) { bf.firstFrameAt = Date.now(); bf.firstFrameMs = bf.firstFrameAt - t0; d.hidden = true; return; }
      const s = (Date.now() - t0) / 1000; if (s > 25 && !bf.error) d.textContent = 'Still loading (' + Math.round(s) + ' s). If the screen stays black, press the Debug log button and send the file.'; if (s > 300) { d.hidden = true; return; }
      setTimeout(tick, 400);
    }; setTimeout(tick, 400);
  }
  $('play').onclick = () => callMain();
  // RESUME after a refresh: the engine always starts at the game's own intro (Junior Sports logo and cutscenes, about 48 s before the clubhouse). The game keeps no "where I was" (ScummVM Load / Save are greyed
  // out for it; its own ini files hold only the coach names and coach files, which BFSave restores), so the furthest place that is the same for everybody is the CLUBHOUSE, the game's main hub.
  // This presses Escape (the same key the touch SKIP button sends) until js/bf-screens.js sees the clubhouse (or another known game screen), and for 45 s at most. ?skip=0 turns it off.
  //   bf.introSkip -> { active, sent, ms, result: 'club' | 'screen:<name>' | 'timeout' | 'off' }
  function skipIntro() {
    const S = bf.introSkip = { active: true, sent: 0, t0: Date.now(), ms: 0, result: '' };
    const end = r => { if (!S.active) return; S.active = false; S.result = r; S.ms = Date.now() - S.t0; };
    if (qs.get('skip') === '0') return end('off');
    const esc = () => { S.sent++; syn('keydown', 'Escape', 'Escape', 27); setTimeout(() => syn('keyup', 'Escape', 'Escape', 27), 40); };
    const tick = () => {
      if (!S.active) return;
      let n = ''; try { n = window.BFScreens ? BFScreens.now().name : ''; } catch (e) {}
      if (n) return end(n === 'club' ? 'club' : 'screen:' + n);
      if (Date.now() - S.t0 > 45000) return end('timeout');
      if (bf.started) esc();
      setTimeout(tick, 700);
    };
    setTimeout(tick, 700);
  }
  bf.resumeAudio = () => bf.audio.ctxs.forEach(c => c.ctx.state !== 'running' && c.ctx.state !== 'closed' && c.ctx.resume().catch(() => {}));
  addEventListener('pointerdown', bf.resumeAudio, true); addEventListener('keydown', bf.resumeAudio, true); addEventListener('touchend', bf.resumeAudio, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) bf.resumeAudio(); });
  // REFRESH: this tab remembers it was in a game (sessionStorage 'bf.session.v1'; the last one also in localStorage 'bf.last.v1') and boots straight back into it after F5 / the refresh button.
  // The "Start screen" button (gate.js) clears it. ?mode=... in the URL wins over the memory.
  const SESS = 'bf.session.v1';
  bf.sess = { get() { try { return JSON.parse(sessionStorage.getItem(SESS) || 'null'); } catch (e) { return null; } },
    set(o) { try { sessionStorage.setItem(SESS, JSON.stringify(o)); } catch (e) {} try { localStorage.setItem('bf.last.v1', JSON.stringify(o)); } catch (e) {} },
    clear() { try { sessionStorage.removeItem(SESS); } catch (e) {} } };
  bf.resume = JOIN ? { mode: 'online', join: JOIN, host: ((bf.sess.get() || {}).join === JOIN && (bf.sess.get() || {}).host) ? 1 : 0 } : qs.has('mode') ? null : bf.sess.get();
  $('modeSingle').onclick = () => { bf.sess.set({ mode: 'single' }); msg.textContent = 'Starting...'; boot(false); };
  // warm the HTTP cache with the online engine while the player is still on the start screen (7.6 MB wasm: 41 s on a slow phone link when it waited for the click)
  { const warm = () => { try { if (navigator.connection && navigator.connection.saveData) return; for (const f of ['engine-online/scummvm.js', 'engine-online/scummvm.wasm']) fetch(f, { cache: 'force-cache' }).then(r => r.arrayBuffer()).catch(() => {}); } catch (e) {} }; if (window.requestIdleCallback) requestIdleCallback(warm, { timeout: 4000 }); else setTimeout(warm, 1500); }
  $('modeOnline').onclick = () => { lazy = true; bf.mode = 'lazy'; bf.sess.set({ mode: 'online' }); $('choose').hidden = true; msg.textContent = ''; boot(true); openLobby(); };
  $('modeInvite').onclick = () => { lazy = true; bf.mode = 'lazy'; const code = rid8(); bf.sess.set({ mode: 'online', join: code, host: 1 }); $('choose').hidden = true; msg.textContent = ''; boot(true); openLobby({ code, host: true }); };
  if (qs.get('mode') === 'single' && !JOIN) setTimeout(() => $('modeSingle').click(), 0);
  if (qs.get('mode') === 'online' && !JOIN) setTimeout(() => $('modeOnline').click(), 0);
  if (bf.resume && (bf.resume.mode === 'single' || bf.resume.mode === 'online')) { gate.classList.add('resuming'); msg.textContent = JOIN ? 'Joining your friend...' : 'Welcome back, coach! Returning to your game...'; setTimeout(() => $(bf.resume.mode === 'online' ? 'modeOnline' : 'modeSingle').click(), 0); }

  // ---------- online: the site lobby (backyardsmash/online.js) + the BSO bridge ----------
  // The opponent's session ended (they closed the page, lost the link, crashed). The bridge has already told the game its peer dropped (never a lobby 'disconnect': that kills the engine), so the
  // game on this page stays alive; say so on screen with a way back. A match that was not finished returns to the same friend link (or the lobby) by itself after 8 s: the other player, when they come
  // back (reload / reopen the link), finds this page on the same board and a new match starts with no clicks. A finished match stays on screen (the player may be reading the results).
  function peerLeft(ev) {
    if (bf.peerLeft) return; const fin = !!bf.matchFinished; bf.peerLeft = { at: Date.now(), name: ev.peer.name, finished: fin, auto: false }; (bf.blog = bf.blog || []).push('peer left: ' + ev.peer.name + (fin ? ' (match was finished)' : ''));
    const inv = bf.lastInvite || null;
    const again = () => { if (bf.peerLeft.gone) return; bf.peerLeft.gone = true; try { const nm = onlineMod.online.me.name; bf.sess.set(Object.assign({ mode: 'online', name: nm, entered: true }, inv ? { join: inv.code, host: inv.host ? 1 : 0 } : {})); } catch (e) {}
      let done = false; const go = () => { if (done) return; done = true; try { location.replace(location.pathname + (inv ? '?join=' + inv.code : '')); } catch (e) { location.reload(); } };
      try { Promise.resolve(window.BFSave && BFSave.flush && BFSave.flush()).then(go, go); } catch (e) { go(); } setTimeout(go, 1500); };
    const start = () => { try { bf.sess.clear(); } catch (e) {} let done = false; const go = () => { if (done) return; done = true; location.replace(location.pathname); }; try { Promise.resolve(window.BFSave && BFSave.flush && BFSave.flush()).then(go, go); } catch (e) { go(); } setTimeout(go, 1500); };
    let d = $('peerleft'); if (d) d.remove();
    d = document.createElement('div'); d.id = 'peerleft'; d.className = 'peerleft'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-label', 'Your opponent left');
    const h = document.createElement('b'); h.textContent = ev.peer.name + ' left the match.'; const p = document.createElement('div'); p.className = 'pl-t';
    p.textContent = fin ? 'The match is over. Your game is still open: look at the results, then play again.' : 'Their page closed, so this game cannot go on. Going back to ' + (inv ? 'your friend link' : 'the lobby') + ' in 8 s: if they come back, a new match starts by itself.';
    const row = document.createElement('div'); row.className = 'pl-r';
    const b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'btn'; b1.id = 'plAgain'; b1.textContent = inv ? 'BACK TO THE LINK' : 'BACK TO THE LOBBY'; b1.onclick = again;
    const b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'btn'; b2.id = 'plStart'; b2.textContent = 'START SCREEN'; b2.onclick = start;
    row.append(b1, b2); d.append(h, p, row); document.body.appendChild(d);
    if (!fin) { bf.peerLeft.auto = true; let n = 8; const t = setInterval(() => { n--; if (n <= 0 || bf.peerLeft.gone) { clearInterval(t); again(); } else p.textContent = p.textContent.replace(/in \d+ s/, 'in ' + n + ' s'); }, 1000); }
  }
  function tryStartOnline() {
    if (!ready || !startEv || bridge) return;
    const ev = startEv, mine = onlineMod.online.me.name;
    bf.bridgeAt = Date.now(); bridge = BSOBridge.attach(Module, ev.session, { slot: ev.slot, name: mine, peerName: ev.peer.name,
      meta: { name: mine, rec: BFRecords.line() }, onLogin: j => window.BFSignIn && BFSignIn.onLogin(j), onSync: m => window.BFSignIn && BFSignIn.onSync(m), onPeerMeta: m => { bf.peerMeta = m; if (m && typeof m.rec === 'string' && /^\d{1,5}-\d{1,5}$/.test(m.rec)) toast(ev.peer.name + ' online record: ' + m.rec); },
      onGameResults: (j, ids) => onResults(ev, j, ids), onGameStarted: j => { bf.matchStarted = Date.now(); }, onGameFinished: j => { bf.matchFinished = Date.now(); }, onPeerLeft: () => peerLeft(ev),
      log: t => { (bf.blog = bf.blog || []).push(((Date.now() - bf.bridgeAt) / 1000).toFixed(1) + 's ' + t); if (bf.blog.length > 300) bf.blog.shift(); } });
    bf.bridge = bridge;
    // the engine is initialised but main() has not run: write the profile's coach into the game's coach list first (bf-signin.js seed), then start
    Promise.resolve(window.BFSignIn && BFSignIn.seed ? BFSignIn.seed(Module.FS, mine) : null).catch(e => { bf.seedError = String(e && e.message || e); }).then(() => callMain()).then(() => autoPilot(ev));
  }
  async function openLobby(inv) {
    inv = inv || (bf.resume && bf.resume.join ? { code: bf.resume.join, host: !!bf.resume.host } : null);
    const L = $('lobby'); L.hidden = false; L.textContent = 'Loading the lobby...';
    try { onlineMod = await import('../../backyardsmash/online.js'); } catch (e) { L.textContent = 'Could not load the lobby: ' + e.message; return; }
    const online = onlineMod.online, el = (t, a, ...k) => { const e = document.createElement(t); Object.assign(e, a || {}); k.forEach(x => e.append(x)); return e; };
    bf.lobby = online;
    // the lobby name starts as the name of the active Smash profile (profiles.js: the same coach name the Smash lobby and the game's sign-in use), not a random KidNNN; a name typed here lasts for this visit
    let nameInput = null, profMod = null, invite = null, invT = 0;
    const profileName = async () => { try { profMod = profMod || await import('../../backyardsmash/profiles.js'); const P = profMod.profiles || profMod.default, c = P && typeof P.onlineCreds === 'function' ? P.onlineCreds(0) : null; return c && !c.guest && c.name ? String(c.name) : ''; } catch (e) { return ''; } };
    const applyProfileName = async () => { const n = await profileName(); if (n && !online.me._typed && n !== online.me.name) { online.setName(n); if (nameInput && nameInput.isConnected && document.activeElement !== nameInput) nameInput.value = online.me.name; } return n; };
    bf.lobbyProfileName = await applyProfileName();
    try { const P = profMod && (profMod.profiles || profMod.default); if (P && P.addEventListener) P.addEventListener('change', () => { applyProfileName(); }); } catch (e) {}
    const render = () => {
      L.replaceChildren();
      if (invite) { renderInvite(); return; }
      const input = el('input', { type: 'text', maxLength: 16, value: online.me.name, autocomplete: 'off', spellcheck: false }); nameInput = input;
      const enter = el('button', { className: 'lbtn', textContent: 'ENTER LOBBY' });
      enter.onclick = () => { if (input.value.trim() && input.value.trim() !== online.me.name) online.me._typed = true; online.setName(input.value); bf.sess.set({ mode: 'online', name: online.me.name, entered: true }); online.start(); entered = true; render(); };
      input.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') enter.click(); };
      if (!entered) { L.append(el('b', { textContent: 'Online lobby' }), el('div', {}, 'Your name: ', input), el('div', { className: 'dim', textContent: 'Your display name and a random id are visible to everyone in the lobby. Nothing else is shared.' }), enter); return; }
      const st = online.status, ps = online.players();
      L.append(el('div', { className: 'chip', textContent: st === 'ready' ? 'Online: ' + (ps.length + 1) + ' in the lobby (you are ' + online.me.name + ')' : st === 'error' ? 'Offline: could not reach the lobby board' : 'Connecting...' }));
      const q = el('button', { className: 'lbtn' + (handle ? ' on' : ''), textContent: handle ? 'Searching... CANCEL' : 'QUICK MATCH', disabled: st !== 'ready' });
      q.onclick = () => { if (handle) { handle.cancel(); handle = null; setMsg('Search cancelled.'); } else { handle = online.findMatch('football', {}); setMsg('Searching for another Football player...'); } render(); };
      L.append(el('div', { className: 'rec', textContent: 'Your online record: ' + BFRecords.line() + (BFRecords.profile().id === 'guest' ? ' (Guest)' : ' (' + BFRecords.profile().name + ')') }));
      L.append(q);
      if (inc) { const d = el('div', { className: 'dlg' }, el('b', { textContent: inc.from.name + ' wants to play Football' }));
        const a = el('button', { className: 'lbtn', textContent: 'Accept' }), n = el('button', { className: 'lbtn red', textContent: 'Decline' });
        a.onclick = () => { const id = inc.id, nm = inc.from.name; inc = null; setMsg('Connecting to ' + nm + '...'); online.accept(id); render(); };
        n.onclick = () => { const id = inc.id; inc = null; online.decline(id); setMsg('Declined.'); render(); };
        d.append(a, n); L.append(d); }
      if (!ps.length) L.append(el('div', { className: 'dim', textContent: st === 'ready' ? 'Nobody else is here yet. Ask a friend to open this page and press PLAY ONLINE.' : '' }));
      for (const p of ps) {
        const b = el('button', { className: 'lbtn', textContent: 'CHALLENGE', disabled: p.busy || !!pending || st !== 'ready' || !!inc });
        b.onclick = async () => { if (handle) { handle.cancel(); handle = null; } pending = p; setMsg('Waiting for ' + p.name + ' to answer...'); render();
          let r; try { r = await online.challenge(p.id, 'football', {}); } catch (e) { r = { accepted: false, reason: 'offline' }; }
          pending = null; setMsg(r.accepted ? 'Connecting to ' + p.name + '...' : p.name + ': ' + r.reason); render(); };
        L.append(el('div', { className: 'row' }, el('div', {}, p.name, p.record ? el('span', { className: 'rec', textContent: '  ' + p.record }) : '', el('small', { textContent: p.busy ? (p.game === 'football' ? 'in a Football match' : 'busy') : p.searching ? 'searching for a match' : 'in the lobby' })), b));
      }
      L.append(msgEl);
    };
    let entered = online.status !== 'off', handle = null, pending = null, inc = null; const msgEl = el('div', { className: 'dim' });
    const setMsg = t => { msgEl.textContent = t; };
    if (typeof online.setRecord === 'function') { const pub = () => { try { const o = BFRecords.stats().online; online.setRecord(o.w, o.l); } catch (e) {} }; pub(); BFRecords.on(pub); }
    online.on('players', () => entered && render()); online.on('status', () => entered && render());
    online.on('challenge', c => { if (c.game !== 'football' || inc) return online.decline(c.id); inc = c; render(); });
    online.on('cancelled', () => { inc = null; setMsg('The challenge was withdrawn or timed out.'); render(); });
    online.on('connecting', c => { handle = null; setMsg('Connecting to ' + (c && c.peer ? c.peer.name : 'opponent') + '...'); });
    online.on('error', e => { setMsg(String(e)); handle = null; render(); });
    online.on('start', ev => {
      if (ev.game !== 'football') { try { ev.session.close(); } catch (e) {} return; }
      if (invite) { bf.lastInvite = { code: invite.code, host: invite.host }; invite = null; clearInterval(invT); } // the link stays in this tab's memory: a reload in the middle of a match, or the opponent leaving, goes back to the SAME board (and the lobby name), signed in, with no clicks
      bf.sess.set(Object.assign({ mode: 'online', name: online.me.name, entered: true }, bf.lastInvite ? { join: bf.lastInvite.code, host: bf.lastInvite.host ? 1 : 0 } : {})); try { history.replaceState(null, '', location.pathname + (bf.lastInvite ? '?join=' + bf.lastInvite.code : '')); } catch (e) {}
      online.setBusy(true, 'football'); startEv = ev; bf.link = { kind: ev.kind || (ev.session && ev.session.kind), slot: ev.slot, peer: ev.peer && ev.peer.id, rtt: ev.session && ev.session.rtt, at: Date.now() }; L.hidden = true; msg.textContent = ready ? 'Starting match...' : 'Match found, loading the game...'; tryStartOnline();
    });
    render();
    if (qs.has('name')) { online.setName(qs.get('name')); online.me._typed = true; }
    // ---- friend link: a private board of two, paired automatically (quick match), no lobby clicking ----
    const copyText = async t => { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } };
    const startInvite = async code => {
      online.stop(); if (online.useBoard(code) === null) { setMsg('This link cannot be used right now. Reload the page.'); return; }
      invite = { code, host: !!(inv && inv.host), link: mkLink(code), at: Date.now(), copied: false, note: '', dead: false }; bf.invite = invite;
      bf.sess.set({ mode: 'online', name: online.me.name, entered: true, join: code, host: invite.host ? 1 : 0 });
      try { history.replaceState(null, '', location.pathname + '?join=' + code); } catch (e) {} // a reload goes back to the same board
      entered = true; online.start(); handle = online.findMatch('football', {}); render();
      invite.copied = await copyText(invite.link); render();
      clearInterval(invT); invT = setInterval(() => {
        if (!invite || invite.dead || startEv) return;
        if (online.status === 'ready' && !(handle && handle.active) && !inc) handle = online.findMatch('football', {}); // a dropped search (broker blip, failed connect) is re-armed
        const waited = Date.now() - invite.at, lim = invite.host ? 600000 : 90000;
        if (online.players().length) invite.note = ''; else if (waited > 20000) invite.note = invite.host ? 'Your friend has not opened the link yet. Keep this page open.' : 'Your friend is not here yet. They must keep their page open. Waiting...';
        if (waited > lim && !online.players().length) { if (handle) { handle.cancel(); handle = null; } online.stop(); invite.dead = true; invite.note = invite.host ? 'Nobody joined in 10 minutes.' : 'This link is not open any more: your friend left or the link is old.'; }
        render();
      }, 3000);
    };
    const renderInvite = () => {
      const st = online.status, found = online.players().length > 0;
      L.append(el('b', { textContent: invite.dead ? 'Link closed' : found ? 'Friend found, connecting...' : invite.host ? 'Waiting for your friend...' : 'Joining your friend...' }));
      if (!invite.dead) L.append(el('div', { className: 'chip', textContent: st === 'ready' ? 'Online. You are ' + online.me.name : st === 'error' ? 'Offline: could not reach the lobby board' : 'Connecting...' }));
      if (invite.host) {
        const f = el('input', { type: 'text', readOnly: true, value: invite.link, className: 'linkfld' }); f.onfocus = () => f.select(); f.onkeydown = e => e.stopPropagation();
        const cp = el('button', { className: 'lbtn', textContent: 'COPY MATCH LINK' }); cp.onclick = async () => { invite.copied = await copyText(invite.link); if (!invite.copied) { f.focus(); f.select(); invite.note = 'Press Ctrl+C (or hold and Copy) to copy the link.'; } render(); };
        const kids = [cp];
        if (navigator.share) { const sh = el('button', { className: 'lbtn', textContent: 'SHARE' }); sh.onclick = async () => { try { await navigator.share({ title: 'Backyard Football', text: 'Play Backyard Football with me online!', url: invite.link }); } catch (e) { if (!e || e.name !== 'AbortError') { invite.copied = await copyText(invite.link); render(); } } }; kids.push(sh); }
        kids.push(f); L.append(el('div', { className: 'linkrow' }, ...kids)); // the buttons come first: on a phone the lobby box is short and scrolls
        L.append(el('div', { className: 'dim', textContent: invite.copied ? 'Link copied. Send it to your friend. The match starts the moment they open it.' : 'Send this link to your friend. The match starts the moment they open it.' }));
      }
      if (invite.note) L.append(el('div', { className: 'dim', textContent: invite.note }));
      const x = el('button', { className: 'lbtn red', textContent: invite.dead ? 'TRY AGAIN' : 'CANCEL' });
      x.onclick = () => { if (invite.dead) { startInvite(invite.host ? rid8() : invite.code); return; } if (handle) { handle.cancel(); handle = null; } online.stop(); clearInterval(invT); invite = null; bf.sess.set({ mode: 'online' }); try { history.replaceState(null, '', location.pathname); } catch (e) {} entered = false; online.useBoard(''); render(); };
      L.append(x);
    };
    if (inv && inv.code) { if (typeof online.useBoard !== 'function') setMsg('This build cannot join a friend link.'); else await startInvite(inv.code); }
    else if (qs.has('autoenter')) { online.setName(qs.get('name') || online.me.name); online.start(); entered = true; render(); }
    else if (bf.resume && bf.resume.mode === 'online' && bf.resume.entered && !entered) { const nm0 = online.me.name; online.setName(bf.resume.name || nm0); if (bf.resume.name && bf.resume.name !== nm0) online.me._typed = true; bf.sess.set({ mode: 'online', name: online.me.name, entered: true }); online.start(); entered = true; render(); } // refresh: back into the lobby under the same name
  }
  bf.autoStatus = '';
  // AUTO-CONNECT: the game's own online mode wants a sign-in, the neighborhood map, a phone call and a team draft. This replays those clicks
  // (same input path as a mouse) so both players land in the same match without clicking. ?auto=0 turns it off. Slot 0 calls, slot 1 answers.
  function autoPilot(ev) {
    if (qs.get('auto') === '0') return;
    const slot = ev.slot, me = slot === 0 ? 'a' : 'b', nm = (onlineMod.online.me.name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'coach').slice(0, 8);
    const sl = ms => new Promise(r => setTimeout(r, ms));
    const clk = async (x, y) => { moveTo(x - 30, y); await sl(500); fire('mousedown', 0); await sl(150); fire('mouseup', 0); };
    const esc = async () => { syn('keydown', 'Escape', 'Escape', 27); await sl(40); syn('keyup', 'Escape', 'Escape', 27); };
    const typ = async s => { for (const ch of s) { const up = ch.toUpperCase(), kc = up.charCodeAt(0); syn('keydown', ch, 'Key' + up, kc); await sl(40); syn('keyup', ch, 'Key' + up, kc); await sl(250); } };
    // SETTLE: instead of sleeping a fixed time after a click, wait until the game screen (canvas thumbnail, js/bf-screens.js) has CHANGED from before the click and then stayed
    // still for STILL ms. Never longer than `cap` (the old fixed sleep), never shorter than FLOOR. needChange=false = just wait for the screen to be still.
    // The menus are animated (crowd, cursor), so "the whole screen is still" never happens. What is reliable: a click that does something makes a SPIKE in how much of the picture changes
    // between two samples (>8% of the thumbnail cells in 100 ms; ambient animation stays under about 6%). Settled = a spike was seen and then 1 s without another. A click with no spike
    // (a highlight only) waits NOSPIKE ms. Never longer than cap, never shorter than FLOOR.
    const FLOOR = 400, STILL = 1000, POLL = 100, SPIKE = 0.08, NOSPIKE = 1200;
    const diff = (a, b) => { if (!a || !b) return 0; let n = 0, d = 0; for (let i = 0; i < a.length; i += 4) { n++; if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) d++; } return d / n; };
    const snap = () => { try { const t = window.BFScreens && BFScreens.thumb(); return t ? new Uint8ClampedArray(t) : null; } catch (e) { return null; } };
    const settle = async (cap, base, needSpike) => {
      const t0 = Date.now(); cap = Math.max(cap, FLOOR); let prev = snap(), seen = false, last = t0; const L = (bf.auto.sl = bf.auto.sl || []);
      for (;;) {
        await sl(POLL); const now = Date.now(), cur2 = snap(), el = now - t0;
        if (cur2 && prev) { const dp = diff(prev, cur2); if (dp > SPIKE || (!seen && base && diff(base, cur2) > 0.12)) { seen = true; last = now; } prev = cur2; }
        if (seen && now - last >= STILL && el >= FLOOR) { L.push(['spike', cap, el]); return 'spike'; }
        if (!seen && el >= Math.min(cap, needSpike ? NOSPIKE : FLOOR + 400)) { L.push(['quiet', cap, el]); return 'quiet'; }
        if (el >= cap) { L.push(['cap', cap, el]); return 'cap'; }
      }
    };
    const clkS = async (x, y, cap) => { const base = snap(); await clk(x, y); return settle(cap, base, true); };
    const br = () => window.bf && bf.bridge;
    const sync = async tag => { try { br().sendSync(tag); await sl(250); br().sendSync(tag); } catch (e) {} };
    const waitPeer = async (tag, cap) => { const t0 = Date.now(), P = () => (window.BFSignIn && BFSignIn.state.peerSync || {})[tag]; while (!P() && Date.now() - t0 < cap && !bf.auto.abort) await sl(100); const got = !!P(); await settle(2500, null, false); return got; };
    // each step: who acts, the clicks [x, y, cap = the old sleep after that click], and capPeer = how long the other player waits for the acting player's sync (the old fixed wait + 4 s of slack)
    const A = (who, acts, capPeer) => ({ who, acts, capPeer: capPeer + 4000 });
    const steps = [
      { who: '*' },
      A('a', [[500, 195, 2500], [215, 440, 3000]], 6800),
      A('b', [[215, 440, 3000], [615, 440, 10000]], 14300),
      A('a', [[625, 440, 400]], 700), A('b', [[625, 440, 4000]], 4700), A('b', [[255, 420, 8000]], 8700), A('b', [[440, 170, 3500]], 4200), A('b', [[308, 423, 3500]], 4200),
      A('a', [[240, 190, 2500]], 3200), A('a', [[308, 423, 3500]], 4200), A('b', [[180, 190, 2500]], 3200), A('b', [[308, 423, 3500]], 4200),
    ];
    for (const p of [[130, 200], [400, 190], [520, 215], [580, 215]]) steps.push(A('a', [[p[0], p[1], 2200]], 2900), A('a', [[308, 423, 3000]], 3700), A('b', [[p[0], p[1], 2200]], 2900), A('b', [[308, 423, 3000]], 3700));
    for (const [pa, pb] of [[[310, 110], [250, 180]], [[450, 260], [380, 280]], [[590, 170], [640, 200]]]) steps.push(A('a', [[pa[0], pa[1], 2000]], 2700), A('a', [[308, 423, 2800]], 3500), A('b', [[pb[0], pb[1], 2000]], 2700), A('b', [[308, 423, 2800]], 3500));
    steps.push({ who: '', wait: 35000 }, A('a', [[615, 435, 400]], 700), A('b', [[615, 435, 3000]], 3700));
    bf.auto = { me, name: nm, step: 0, total: steps.length, done: false, log: [], t0: Date.now() };
    toast('Auto-connecting you to your opponent... then pick your players yourself. (?auto=0 = do it by hand)');
    (async () => {
      for (let i = 0; i < steps.length; i++) {
        if (bf.auto.abort) break; const s = steps[i]; bf.auto.step = i; const ts = Date.now();
        try {
          if (s.who === '*') { // the sign-in is made from the PROFILE and waits for each screen it needs (js/bf-signin.js); both players then do the same first clicks together
            const r = window.BFSignIn ? await BFSignIn.run({ lobbyName: onlineMod.online.me.name }) : 'failed';
            if (r !== 'ok') { bf.auto.abort = r; toast(r === 'manual' ? 'Auto sign-in stopped: you are in control.' : 'Auto sign-in did not finish: use Retry in the sign-in bar, or sign in yourself.'); return; }
            await BFSignIn.barrier('signed-in', 60000); await settle(1500, null, false); await clkS(600, 440, 4000); await clkS(195, 162, 5000); await clkS(280, 188, 6000);
            await BFSignIn.barrier('s0', 60000);
          } else if (s.wait) { // the game loads / animates by itself (35 s before): wait for the screen to be still, both players, then line up
            await settle(s.wait, null, false); await sl(300); await BFSignIn.barrier('w' + i, 60000);
          } else if (s.who === me) { for (const [x, y, cap] of s.acts) await clkS(x, y, cap); await sync('s' + i); }
          else await waitPeer('s' + i, s.capPeer);
        } catch (e) { bf.auto.err = String(e); }
        bf.auto.log.push(i + ':' + (Date.now() - ts));
      }
      bf.auto.done = true; bf.auto.doneAt = Date.now();
    })();
  }

  // ---------- input: one virtual cursor in game coordinates, synthesized mouse events ----------
  const cur = { x: 320, y: 240, down: 0 };
  const GW = () => cv.width || 640, GH = () => cv.height || 480;
  function toClient(x, y) { const r = cv.getBoundingClientRect(); return [r.left + x / GW() * r.width, r.top + y / GH() * r.height]; }
  function fromClient(cx, cy) { const r = cv.getBoundingClientRect(); return [Math.max(0, Math.min(GW() - 1, (cx - r.left) / r.width * GW())), Math.max(0, Math.min(GH() - 1, (cy - r.top) / r.height * GH()))]; }
  const downAt = {};
  function fire(type, button) {
    if (type === 'mouseup') { const wait = 70 - (performance.now() - (downAt[button] || 0)); if (wait > 0 && !fire.now) { setTimeout(() => { fire.now = true; fire(type, button); fire.now = false; }, wait); return; } }
    if (type === 'mousedown') downAt[button] = performance.now();
    const [cx, cy] = toClient(cur.x, cur.y); const bm = button === 2 ? 2 : 1;
    if (type === 'mousedown') cur.down |= bm; if (type === 'mouseup') cur.down &= ~bm;
    cv.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, clientX: cx, clientY: cy, screenX: cx, screenY: cy, button: type === 'mousemove' ? 0 : button, buttons: cur.down }));
    bf.events.push(type + (type === 'mousemove' ? '' : button) + '@' + Math.round(cur.x) + ',' + Math.round(cur.y)); if (bf.events.length > 400) bf.events.shift();
  }
  function moveTo(x, y) { cur.x = Math.max(0, Math.min(GW() - 1, x)); cur.y = Math.max(0, Math.min(GH() - 1, y)); fire('mousemove'); }
  const click = (b = 0) => { fire('mousedown', b); setTimeout(() => fire('mouseup', b), 60); };
  bf.cur = cur; bf.moveTo = moveTo; bf.click = click; bf.fire = fire; bf.toast = toast;
  // real mouse keeps the virtual cursor in sync (native events go straight to the engine)
  addEventListener('mousemove', e => { if (e.isTrusted) { const p = fromClient(e.clientX, e.clientY); cur.x = p[0]; cur.y = p[1]; } }, true);

  // TOUCH: tap = click, drag = move, hold / second finger = right click
  const T = { id: null, sx: 0, sy: 0, t0: 0, moved: false, hold: null, right: false, out: false, ids: new Set() }; bf.T = T;
  const onUi = e => e.target.closest && e.target.closest('.ui,.gate,.rotate,.tc,.tc-show,.tc-legend,.si,.panel,.peerleft');
  const gone = e => T.id !== null && ![...e.touches].some(t => t.identifier === T.id); // the tracked finger is no longer down (its touchend was lost)
  const unstick = () => { clearTimeout(T.hold); T.id = null; };
  addEventListener('touchstart', e => {
    if (gone(e)) unstick();
    if (onUi(e)) return; e.preventDefault(); bf.resumeAudio();
    for (const t of e.changedTouches) {
      if (T.id === null) {
        T.id = t.identifier; T.sx = t.clientX; T.sy = t.clientY; T.t0 = performance.now(); T.moved = false; T.right = false;
        const rc = cv.getBoundingClientRect(); T.out = t.clientX < rc.left || t.clientX > rc.right || t.clientY < rc.top || t.clientY > rc.bottom; // a tap in the black side area (outside the picture) clicks where the pointer already is: tap anywhere to advance a dialog
        if (!T.out) { const p = fromClient(t.clientX, t.clientY); moveTo(p[0], p[1]); }
        T.hold = setTimeout(() => { if (!T.moved && T.id !== null) { T.right = true; click(2); } }, 550);
      } else if (!T.right) { T.right = true; clearTimeout(T.hold); click(2); } // second finger = right click
    }
  }, { passive: false });
  addEventListener('touchmove', e => {
    if (onUi(e)) return; e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === T.id) {
      if (Math.hypot(t.clientX - T.sx, t.clientY - T.sy) > 10) { T.moved = true; clearTimeout(T.hold); }
      if (T.moved && !T.out) { const p = fromClient(t.clientX, t.clientY); moveTo(p[0], p[1]); }
    }
  }, { passive: false });
  const tend = e => {
    if (onUi(e)) { if (gone(e)) unstick(); return; } e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === T.id) {
      clearTimeout(T.hold);
      if (e.type === 'touchend' && !T.right && !T.moved) { const rb = bf.armRight; if (rb) { bf.armRight = false; try { bf.onArm && bf.onArm(); } catch (x) {} } click(rb ? 2 : 0); } // armRight = the RIGHT-CLICK button of the touch bar: the next tap is a right click
      T.id = null;
    }
  };
  addEventListener('touchend', tend, { passive: false }); addEventListener('touchcancel', tend, { passive: false });

  // KEYBOARD
  const keys = new Set(), MOVE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
  const syn = (type, key, code, kc) => document.dispatchEvent(new KeyboardEvent(type, { key, code, keyCode: kc, which: kc, bubbles: true, cancelable: true }));
  bf.key = syn;
  // REFRESH: the engine (SDL) swallows F5 / Ctrl+R before the browser sees them. Catch them first (window capture runs before the engine's listeners) and reload ourselves; plus a visible refresh button for phones (no pull-to-refresh here).
  const doReload = () => { try { location.reload(); } catch (e) { location.href = location.href; } };
  addEventListener('keydown', e => { if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && (e.code === 'KeyR'))) { if (!e.isTrusted) return; e.stopImmediatePropagation(); e.preventDefault(); doReload(); } }, true);
  $('reload').onclick = doReload;
  // The game's own script error (e.g. "Local script 2093 is not in room 30") drops ScummVM into its debugger console, which covers the top of the screen. Type "exit" + Enter into it so play continues.
  bf.debuggerCloses = 0; let dbgBusy = false;
  // a fatal game error (ScummVM "ERROR: ..." then "program exited (with status: 1)") leaves a dead black canvas: say so on screen and keep the reason for the debug log
  bf.onEngineText = t => { try { t = String(t); if (/^ERROR:/.test(t)) bf.lastEngineError = t.slice(0, 300); if (/program exited \(with status: [1-9]/.test(t) && !bf.engineDied) {
    bf.engineDied = { at: Date.now(), error: bf.lastEngineError || '', line: t.slice(0, 200) }; (bf.blog = bf.blog || []).push('ENGINE DIED: ' + (bf.lastEngineError || t));
    const d = $('starting'); if (d) d.hidden = true; gate.style.display = ''; $('lobby').hidden = true; $('err').hidden = false; $('err').textContent = 'The game stopped by itself' + (bf.lastEngineError ? ' (' + bf.lastEngineError.replace(/^ERROR:\s*/, '') + ')' : '') + '. Press Reload to start again. If this keeps happening, press Debug log and send the file.'; msg.textContent = 'The game stopped.'; try { toast('The game stopped by itself. Press Reload.'); } catch (e) {} } } catch (e) {} bf.engineText(t); };
  bf.engineText = async t => {
    if (dbgBusy || !/Debugger started|type 'exit' to return/i.test(String(t))) return;
    dbgBusy = true; bf.debuggerCloses++;
    const sl = ms => new Promise(r => setTimeout(r, ms));
    try { await sl(300); for (const ch of 'exit') { const up = ch.toUpperCase(), kc = up.charCodeAt(0); syn('keydown', ch, 'Key' + up, kc); await sl(30); syn('keyup', ch, 'Key' + up, kc); await sl(60); } syn('keydown', 'Enter', 'Enter', 13); await sl(40); syn('keyup', 'Enter', 'Enter', 13); } catch (e) {}
    await sl(1500); dbgBusy = false;
  };
  bf.kbMode = 'cursor';
  function toast(t) { let d = $('toast'); if (!d) { d = document.createElement('div'); d.id = 'toast'; d.className = 'rotate'; d.style.top = 'auto'; d.style.bottom = '10px'; document.body.appendChild(d); } d.textContent = t; d.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => d.hidden = true, t.length > 90 ? 9000 : 2200); }
  const inUi = e => e.target && e.target.closest && e.target.closest('.ui,.panel,.peerleft');
  const handled = c => MOVE[c] || c === 'Enter' || c === 'Space' || c === 'NumpadEnter' || c === 'KeyX' || c === 'KeyQ';
  addEventListener('keydown', e => {
    if (!e.isTrusted && !e.__bf) return;
    if (inUi(e)) return; // the volume slider / saves panel keep their own keys (arrows move the slider)
    if (gate.style.display === 'none' && e.code === 'KeyK' && !e.ctrlKey && !e.altKey && !e.metaKey) { if (!e.repeat) { bf.kbMode = bf.kbMode === 'cursor' ? 'game' : 'cursor'; keys.clear(); toast(bf.kbMode === 'cursor' ? 'Keyboard: cursor mode (arrows/WASD move, Enter/Space click). K = game keys' : 'Keyboard: game keys mode (keys go straight to the game). K = cursor mode'); } e.stopImmediatePropagation(); return; }
    if (bf.kbMode === 'game' && handled(e.code)) return;
    if (gate.style.display === 'none' && handled(e.code) && !e.ctrlKey && !e.altKey && !e.metaKey) e.stopImmediatePropagation();
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (gate.style.display !== 'none') { if ((e.code === 'Enter' || e.code === 'Space') && !$('play').hidden) { e.preventDefault(); $('play').click(); } return; }
    if (e.code === 'KeyM') { bf.toggleMute(); return; }
    if (e.code === 'KeyF' && !e.repeat) { toggleFs(); return; }
    if (MOVE[e.code]) { keys.add(e.code); e.preventDefault(); }
    else if ((e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') && !e.repeat) { e.preventDefault(); fire('mousedown', 0); }
    else if ((e.code === 'KeyX' || e.code === 'KeyQ') && !e.repeat) { fire('mousedown', 2); }
  }, true);
  addEventListener('keyup', e => {
    if (inUi(e)) return;
    if (bf.kbMode === 'game' && handled(e.code)) return;
    if (gate.style.display === 'none' && handled(e.code)) e.stopImmediatePropagation();
    if (MOVE[e.code]) keys.delete(e.code);
    else if ((e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') && (cur.down & 1)) fire('mouseup', 0);
    else if ((e.code === 'KeyX' || e.code === 'KeyQ') && (cur.down & 2)) fire('mouseup', 2);
  }, true);
  addEventListener('blur', () => { keys.clear(); unstick(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) unstick(); });

  // GAMEPAD (Gamepad API): stick / D-pad move, A click, B right click, Start = ScummVM menu (F5), Back = Esc
  const gpPrev = {}; bf.gamepad = { connected: 0 };
  addEventListener('gamepadconnected', () => bf.gamepad.connected++);
  function pollPad(dt) {
    const pads = (navigator.getGamepads ? navigator.getGamepads() : []) || []; let mx = 0, my = 0;
    for (const p of pads) {
      if (!p) continue; const b = i => p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > .5);
      let ax = p.axes[0] || 0, ay = p.axes[1] || 0; const m = Math.hypot(ax, ay);
      if (m < .2) { ax = ay = 0; } else { const k = (m - .2) / .8; ax = ax / m * k * k; ay = ay / m * k * k; }
      if (b(14)) ax -= 1; if (b(15)) ax += 1; if (b(12)) ay -= 1; if (b(13)) ay += 1;
      mx += ax; my += ay;
      const st = gpPrev[p.index] || (gpPrev[p.index] = {});
      const edge = (i, dn, up) => { const v = !!b(i); if (v && !st[i]) dn(); if (!v && st[i]) up && up(); st[i] = v; };
      edge(0, () => fire('mousedown', 0), () => fire('mouseup', 0));
      edge(1, () => fire('mousedown', 2), () => fire('mouseup', 2));
      edge(9, () => syn('keydown', 'F5', 'F5', 116), () => syn('keyup', 'F5', 'F5', 116));
      edge(8, () => syn('keydown', 'Escape', 'Escape', 27), () => syn('keyup', 'Escape', 'Escape', 27));
      edge(2, () => syn('keydown', 'Enter', 'Enter', 13), () => syn('keyup', 'Enter', 'Enter', 13));
    }
    return [mx, my];
  }
  let last = performance.now(), speedT = 0;
  (function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    let dx = 0, dy = 0; for (const k of keys) { dx += MOVE[k][0]; dy += MOVE[k][1]; }
    const [gx, gy] = pollPad(dt); const hx = dx + gx, hy = dy + gy;
    if (hx || hy) { speedT = Math.min(1, speedT + dt * 2); const v = (220 + 380 * speedT) * dt; moveTo(cur.x + hx * v, cur.y + hy * v); } else speedT = 0;
    requestAnimationFrame(loop);
  })(last);
  layout();
})();
