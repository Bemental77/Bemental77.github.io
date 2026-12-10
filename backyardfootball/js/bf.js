'use strict';
// Backyard Football (real game, ScummVM WASM). Loader + all input methods + mute.
(function () {
  const $ = id => document.getElementById(id);
  const cv = $('canvas'), qs = new URLSearchParams(location.search);
  const bf = window.bf = { events: [], mode: null, muted: false };

  // ScummVM clamps its window to the display size; on phones that shrinks the 640x480 game. Report a large screen to SDL.
  for (const k of ['width', 'height', 'availWidth', 'availHeight']) { try { const real = screen[k]; Object.defineProperty(screen, k, { get: () => Math.max(real, k.endsWith('idth') ? 1920 : 1080), configurable: true }); } catch (e) {} }

  // ---------- audio master gain (mute) : installed BEFORE the engine creates its AudioContext ----------
  const masters = new WeakMap(); bf.audio = { ctxs: [] };
  const origConnect = AudioNode.prototype.connect;
  function masterFor(ctx) {
    let m = masters.get(ctx);
    if (!m) {
      const g = ctx.createGain(), an = ctx.createAnalyser(), post = ctx.createAnalyser();
      g.gain.value = bf.muted ? 0 : 1;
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
  function applyMute() {
    for (const c of bf.audio.ctxs) c.g.gain.value = bf.muted ? 0 : 1;
    $('wave').style.display = bf.muted ? 'none' : ''; $('slash').style.display = bf.muted ? '' : 'none';
    $('mute').setAttribute('aria-pressed', bf.muted);
    try { localStorage.setItem('bf_muted', bf.muted ? '1' : '0'); } catch (e) {}
  }
  try { bf.muted = localStorage.getItem('bf_muted') === '1'; } catch (e) {}
  bf.setMuted = v => { bf.muted = !!v; applyMute(); };
  bf.toggleMute = () => bf.setMuted(!bf.muted);
  // measured output level (RMS 0..1) before and after mute gain, for testing
  bf.level = () => bf.audio.ctxs.map(c => { const a = new Float32Array(c.post.fftSize); c.post.getFloatTimeDomainData(a); let s = 0; for (const x of a) s += x * x; return { state: c.ctx.state, gain: c.g.gain.value, rmsAfterGain: Math.sqrt(s / a.length) }; });

  // ---------- layout: 4:3 letterboxed, crisp ----------
  function layout() {
    const vv = window.visualViewport, vw = vv ? vv.width : innerWidth, vh = vv ? vv.height : innerHeight;
    const s = Math.min(vw / 640, vh / 480), w = Math.floor(640 * s), h = Math.floor(480 * s);
    cv.style.setProperty('width', w + 'px', 'important'); cv.style.setProperty('height', h + 'px', 'important');
    cv.style.setProperty('left', Math.floor((vw - w) / 2) + 'px', 'important'); cv.style.setProperty('top', Math.floor((vh - h) / 2) + 'px', 'important');
    $('rotate').hidden = !(vh > vw * 1.1 && vw < 800) || bf.rotDismissed || $('gate').style.display === '';
    if (!$('rotate').hidden && false) {}
  }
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
  $('fs').onclick = toggleFs; $('mute').onclick = () => { bf.toggleMute(); };
  applyMute();

  // ---------- data loading ----------
  const gate = $('gate'), msg = $('msg'), fill = $('fill');
  function fail(e) { console.error(e); $('err').hidden = false; $('err').textContent = 'Could not start: ' + (e && e.message || e) + '\n(Reload to retry. Needs a current Chrome, Edge, Firefox or Safari.)'; msg.textContent = 'Failed.'; bf.error = String(e && e.stack || e); }
  const lazy = qs.has('lazy') ? qs.get('lazy') !== '0' : (qs.has('preload') ? false : matchMedia('(pointer:coarse)').matches || (navigator.deviceMemory && navigator.deviceMemory <= 4));
  bf.mode = lazy ? 'lazy' : 'preload';
  let FSref = null, man = null, ready = false;

  function lazyFile(FS, f, urls) {
    const BS = 1 << 20, CAP = 64, cache = new Map(); // 1 MiB blocks, LRU 64 MiB
    FS.createFile('/game', f.name, null, true, false);
    const node = FS.lookupPath('/game/' + f.name).node;
    node.usedBytes = f.size; node.timestamp = Date.now();
    const CH = man.chunk;
    function block(bi) {
      let b = cache.get(bi); if (b) { cache.delete(bi); cache.set(bi, b); return b; }
      const start = bi * BS, end = Math.min(start + BS, f.size) - 1, ci = Math.floor(start / CH), off = start - ci * CH;
      const x = new XMLHttpRequest(); x.open('GET', urls[ci], false); x.overrideMimeType('text/plain; charset=x-user-defined');
      x.setRequestHeader('Range', 'bytes=' + off + '-' + (off + end - start)); x.send(null);
      if (x.status !== 206 && !(x.status === 200 && end - start + 1 === f.chunks[ci].size)) throw new Error('Range read failed (' + x.status + ') for ' + f.name);
      const t = x.responseText, n = end - start + 1; b = new Uint8Array(n);
      for (let i = 0; i < n; i++) b[i] = t.charCodeAt(i) & 255;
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

  async function loadData(FS) {
    man = await (await fetch('data/manifest.json', { cache: 'no-cache' })).json();
    FS.mkdir('/game');
    const total = man.files.reduce((a, f) => a + f.size, 0); let got = 0;
    if (lazy) {
      msg.textContent = 'Preparing game data (streaming on demand)...';
      for (const f of man.files) lazyFile(FS, f, f.chunks.map(c => new URL('data/' + c.name, location.href).href));
      fill.style.width = '60%'; return;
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

  // ---------- engine (booted after the player picks single player or online) ----------
  let startEv = null, bridge = null, onlineMod = null, booted = false;
  function boot(isOnline) {
    if (booted) return; booted = true; bf.online = !!isOnline;
    $('bar').hidden = false; $('choose').hidden = true;
    window.Module = {
      canvas: cv, noInitialRun: true, print: t => console.log(t), printErr: t => console.log('E:' + t),
      onExit: c => { bf.exitCode = c; if (c !== 0) fail(new Error('Game exited with code ' + c)); else { gate.style.display = ''; msg.textContent = 'Game closed. Reload to play again.'; $('play').hidden = true; } },
      onAbort: w => fail(new Error('Engine aborted: ' + w)),
      preRun: [function () {
        Module.addRunDependency('data'); FSref = Module.FS;
        loadData(Module.FS).then(() => {
          Module.FS.writeFile('/scummvm.ini', '[scummvm]\nfullscreen=false\ngfx_mode=1x\naspect_ratio=false\nconfirm_exit=false\nsavepath=/saves\n');
          try { Module.FS.mkdir('/saves'); } catch (e) {}
          Module.removeRunDependency('data');
        }).catch(fail);
      }],
      onRuntimeInitialized() { ready = true; fill.style.width = '100%'; bf.readyAt = performance.now(); if (isOnline) { msg.textContent = startEv ? 'Starting match...' : 'Game loaded. Waiting in the lobby.'; tryStartOnline(); } else { msg.textContent = 'Ready'; $('play').hidden = false; } }
    };
    if (!window.WebAssembly) fail(new Error('This browser has no WebAssembly.'));
    else { const sc = document.createElement('script'); sc.src = (isOnline ? 'engine-online/' : 'engine/') + 'scummvm.js'; sc.onerror = () => fail(new Error('Could not load ' + sc.src)); document.body.appendChild(sc); }
  }
  function callMain() {
    gate.style.display = 'none'; layout(); cv.focus();
    setTimeout(() => { bf.started = true; try { Module.callMain(['--config=/scummvm.ini', '--path=/game'].concat(qs.has('dbg') ? ['--debuglevel=5'] : []).concat(qs.has('launcher') ? [] : ['football'])); } catch (e) { fail(e); gate.style.display = ''; } }, 30);
    bf.resumeAudio();
  }
  $('play').onclick = callMain;
  bf.resumeAudio = () => bf.audio.ctxs.forEach(c => c.ctx.state === 'suspended' && c.ctx.resume().catch(() => {}));
  addEventListener('pointerdown', bf.resumeAudio, true); addEventListener('keydown', bf.resumeAudio, true);
  $('modeSingle').onclick = () => { msg.textContent = 'Starting...'; boot(false); };
  $('modeOnline').onclick = () => { $('choose').hidden = true; msg.textContent = ''; boot(true); openLobby(); };
  if (qs.get('mode') === 'single') setTimeout(() => $('modeSingle').click(), 0);
  if (qs.get('mode') === 'online') setTimeout(() => $('modeOnline').click(), 0);

  // ---------- online: the site lobby (backyardsmash/online.js) + the BSO bridge ----------
  function tryStartOnline() {
    if (!ready || !startEv || bridge) return;
    const ev = startEv, mine = onlineMod.online.me.name;
    bridge = BSOBridge.attach(Module, ev.session, { slot: ev.slot, name: mine, peerName: ev.peer.name, log: t => { (bf.blog = bf.blog || []).push(t); if (bf.blog.length > 300) bf.blog.shift(); } });
    bf.bridge = bridge; callMain(); autoPilot(ev);
  }
  async function openLobby() {
    const L = $('lobby'); L.hidden = false; L.textContent = 'Loading the lobby...';
    try { onlineMod = await import('../../backyardsmash/online.js'); } catch (e) { L.textContent = 'Could not load the lobby: ' + e.message; return; }
    const online = onlineMod.online, el = (t, a, ...k) => { const e = document.createElement(t); Object.assign(e, a || {}); k.forEach(x => e.append(x)); return e; };
    bf.lobby = online;
    const render = () => {
      L.replaceChildren();
      const input = el('input', { type: 'text', maxLength: 16, value: online.me.name, autocomplete: 'off', spellcheck: false });
      const enter = el('button', { className: 'lbtn', textContent: 'ENTER LOBBY' });
      enter.onclick = () => { online.setName(input.value); online.start(); entered = true; render(); };
      input.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') enter.click(); };
      if (!entered) { L.append(el('b', { textContent: 'Online lobby' }), el('div', {}, 'Your name: ', input), el('div', { className: 'dim', textContent: 'Your display name and a random id are visible to everyone in the lobby. Nothing else is shared.' }), enter); return; }
      const st = online.status, ps = online.players();
      L.append(el('div', { className: 'chip', textContent: st === 'ready' ? 'Online: ' + (ps.length + 1) + ' in the lobby (you are ' + online.me.name + ')' : st === 'error' ? 'Offline: could not reach the lobby board' : 'Connecting...' }));
      const q = el('button', { className: 'lbtn' + (handle ? ' on' : ''), textContent: handle ? 'Searching... CANCEL' : 'QUICK MATCH', disabled: st !== 'ready' });
      q.onclick = () => { if (handle) { handle.cancel(); handle = null; setMsg('Search cancelled.'); } else { handle = online.findMatch('football', {}); setMsg('Searching for another Football player...'); } render(); };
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
        L.append(el('div', { className: 'row' }, el('div', {}, p.name, el('small', { textContent: p.busy ? (p.game === 'football' ? 'in a Football match' : 'busy') : p.searching ? 'searching for a match' : 'in the lobby' })), b));
      }
      L.append(msgEl);
    };
    let entered = online.status !== 'off', handle = null, pending = null, inc = null; const msgEl = el('div', { className: 'dim' });
    const setMsg = t => { msgEl.textContent = t; };
    online.on('players', () => entered && render()); online.on('status', () => entered && render());
    online.on('challenge', c => { if (c.game !== 'football' || inc) return online.decline(c.id); inc = c; render(); });
    online.on('cancelled', () => { inc = null; setMsg('The challenge was withdrawn or timed out.'); render(); });
    online.on('connecting', c => { handle = null; setMsg('Connecting to ' + (c && c.peer ? c.peer.name : 'opponent') + '...'); });
    online.on('error', e => { setMsg(String(e)); handle = null; render(); });
    online.on('start', ev => {
      if (ev.game !== 'football') { try { ev.session.close(); } catch (e) {} return; }
      online.setBusy(true, 'football'); startEv = ev; L.hidden = true; msg.textContent = ready ? 'Starting match...' : 'Match found, loading the game...'; tryStartOnline();
    });
    render();
    if (qs.has('name')) { online.setName(qs.get('name')); }
    if (qs.has('autoenter')) { online.setName(qs.get('name') || online.me.name); online.start(); entered = true; render(); }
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
    const C = (who, x, y, after) => ({ who, run: () => clk(x, y), after });
    const W = ms => ({ who: '', run: null, after: ms });
    const steps = [
      { who: '*', run: async () => { await sl(8000); await esc(); await sl(1500); await esc(); await sl(6000); await clk(345, 190); await sl(4000); await clk(200, 105); await sl(1500); await typ(nm); await clk(390, 341); await sl(500); await typ('pw'); await sl(400); await clk(565, 421); await sl(7000); await clk(600, 440); await sl(4000); await clk(195, 162); await sl(5000); await clk(280, 188); await sl(6000); }, after: 0 },
      { who: 'a', run: async () => { await clk(500, 195); await sl(2500); await clk(215, 440); await sl(3000); }, after: 0, dur: 6800 },
      { who: 'b', run: async () => { await clk(215, 440); await sl(3000); await clk(615, 440); await sl(10000); }, after: 0, dur: 14300 },
      C('a', 625, 440, 0), C('b', 625, 440, 4000), C('b', 255, 420, 8000), C('b', 440, 170, 3500), C('b', 308, 423, 3500),
      C('a', 240, 190, 2500), C('a', 308, 423, 3500), C('b', 180, 190, 2500), C('b', 308, 423, 3500),
    ];
    for (const p of [[130, 200], [400, 190], [520, 215], [580, 215]]) steps.push(C('a', p[0], p[1], 2200), C('a', 308, 423, 3000), C('b', p[0], p[1], 2200), C('b', 308, 423, 3000));
    for (const [wa, pa, wb, pb] of [[0, [310, 110], 0, [250, 180]], [0, [450, 260], 0, [380, 280]], [0, [590, 170], 0, [640, 200]]]) steps.push(C('a', pa[0], pa[1], 2000), C('a', 308, 423, 2800), C('b', pb[0], pb[1], 2000), C('b', 308, 423, 2800));
    steps.push(W(35000), C('a', 615, 435, 0), C('b', 615, 435, 3000));
    bf.auto = { me, name: nm, step: 0, total: steps.length, done: false };
    toast('Auto-connecting you to your opponent... then pick your players yourself. (?auto=0 = do it by hand)');
    (async () => {
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i]; bf.auto.step = i;
        if (s.run && (s.who === '*' || s.who === me)) { try { await s.run(); } catch (e) { bf.auto.err = String(e); } if (s.who !== '*') await sl(s.after); }
        else await sl(s.dur || (s.after + (s.run ? 700 : 0)));
      }
      bf.auto.done = true;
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
  bf.cur = cur; bf.moveTo = moveTo; bf.click = click;
  // real mouse keeps the virtual cursor in sync (native events go straight to the engine)
  addEventListener('mousemove', e => { if (e.isTrusted) { const p = fromClient(e.clientX, e.clientY); cur.x = p[0]; cur.y = p[1]; } }, true);

  // TOUCH: tap = click, drag = move, hold / second finger = right click
  const T = { id: null, sx: 0, sy: 0, t0: 0, moved: false, hold: null, right: false, ids: new Set() };
  const onUi = e => e.target.closest && e.target.closest('.ui,.gate,.rotate');
  addEventListener('touchstart', e => {
    if (onUi(e)) return; e.preventDefault(); bf.resumeAudio();
    for (const t of e.changedTouches) {
      if (T.id === null) {
        T.id = t.identifier; T.sx = t.clientX; T.sy = t.clientY; T.t0 = performance.now(); T.moved = false; T.right = false;
        const p = fromClient(t.clientX, t.clientY); moveTo(p[0], p[1]);
        T.hold = setTimeout(() => { if (!T.moved && T.id !== null) { T.right = true; click(2); } }, 550);
      } else if (!T.right) { T.right = true; clearTimeout(T.hold); click(2); } // second finger = right click
    }
  }, { passive: false });
  addEventListener('touchmove', e => {
    if (onUi(e)) return; e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === T.id) {
      if (Math.hypot(t.clientX - T.sx, t.clientY - T.sy) > 10) { T.moved = true; clearTimeout(T.hold); }
      if (T.moved) { const p = fromClient(t.clientX, t.clientY); moveTo(p[0], p[1]); }
    }
  }, { passive: false });
  const tend = e => {
    if (onUi(e)) return; e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === T.id) {
      clearTimeout(T.hold);
      if (e.type === 'touchend' && !T.right && !T.moved) click(0);
      T.id = null;
    }
  };
  addEventListener('touchend', tend, { passive: false }); addEventListener('touchcancel', tend, { passive: false });

  // KEYBOARD
  const keys = new Set(), MOVE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
  const syn = (type, key, code, kc) => document.dispatchEvent(new KeyboardEvent(type, { key, code, keyCode: kc, which: kc, bubbles: true, cancelable: true }));
  bf.key = syn;
  bf.kbMode = 'cursor';
  function toast(t) { let d = $('toast'); if (!d) { d = document.createElement('div'); d.id = 'toast'; d.className = 'rotate'; d.style.top = 'auto'; d.style.bottom = '10px'; document.body.appendChild(d); } d.textContent = t; d.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => d.hidden = true, t.length > 90 ? 9000 : 2200); }
  const handled = c => MOVE[c] || c === 'Enter' || c === 'Space' || c === 'NumpadEnter' || c === 'KeyX' || c === 'KeyQ';
  addEventListener('keydown', e => {
    if (!e.isTrusted && !e.__bf) return;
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
    if (bf.kbMode === 'game' && handled(e.code)) return;
    if (gate.style.display === 'none' && handled(e.code)) e.stopImmediatePropagation();
    if (MOVE[e.code]) keys.delete(e.code);
    else if ((e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') && (cur.down & 1)) fire('mouseup', 0);
    else if ((e.code === 'KeyX' || e.code === 'KeyQ') && (cur.down & 2)) fire('mouseup', 2);
  }, true);
  addEventListener('blur', () => keys.clear());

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
