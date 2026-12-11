'use strict';
// Backyard Football DEBUG LOG. Loaded FIRST (plain <script> in <head>, before every other script) so it sees everything from page start.
//   * captures console.*, window errors, unhandled rejections, failed fetch / XHR, sync XHR timings, WebAssembly timings, resource timings, long main-thread stalls, canvas black/non-black, webgl context loss
//   * BFDebug.download() builds ONE .txt file (pure JSON) from live state and saves it. Never throws, never needs the engine: every section is read inside its own try/catch.
//   * also persists a compact snapshot to localStorage every 2 s and on pagehide, so if the main thread is frozen (blocking sync XHR) the NEXT page load includes it as "previousSession".
//   * a tiny always-visible status line (#bfdbgStat) says what the online start is doing, so a black screen is never silent.
//   * DEBUG buttons are injected into #ui (top bar), the start screen (.choose.solo) and the sign-in bar (.si-r). Passwords are redacted (keys named pw/pass/password and every known secret value).
(function (root) {
  if (root.BFDebug) return;
  const T0 = performance.now(), D0 = Date.now(), MAXC = 1500, KEY = 'bfdbg.last', PKEY = 'bfdbg.prev';
  const D = { marks: [], con: [], err: [], net: [], sync: { n: 0, ms: 0, max: 0, fail: 0, bytes: 0, last: [] }, inflight: null, stalls: [], black: [], screens: [], lobbyEv: [], wasm: [], misc: {}, firstFrame: null, fills: [] };
  const ms = () => Math.round(performance.now() - T0);
  const push = (a, v, cap) => { a.push(v); if (a.length > (cap || 400)) a.shift(); };
  const str = (v, n) => { let s; try { s = typeof v === 'string' ? v : v instanceof Error ? (v.stack || v.message || String(v)) : typeof v === 'object' ? JSON.stringify(v) : String(v); } catch (e) { s = '[unprintable]'; } return s.length > (n || 600) ? s.slice(0, n || 600) + '...(' + s.length + ')' : s; };
  const mark = (label, data) => { push(D.marks, { t: ms(), at: new Date().toISOString().slice(11, 23), label, data: data === undefined ? undefined : str(data, 300) }, 600); };
  const safe = (f, d) => { try { return f(); } catch (e) { return d === undefined ? { __error: String(e && e.message || e) } : d; } };
  const $ = id => document.getElementById(id);
  const B = () => root.bf || {};

  // ---------- secrets ----------
  const secretKey = /^(pw|pass|passwd|password|token|secret)$/i;
  const secretVals = () => { const o = new Set(), add = v => { if (typeof v === 'string' && v.length >= 4) o.add(v); }; safe(() => { const S = root.BFSignIn && BFSignIn.state; if (S) { for (const c of [S.creds, S.seedCreds]) c && add(c.pw); S.expect && add(S.expect.pass); S.loginSeen && add(S.loginSeen.pass); } }); safe(() => { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf('bf_signin_pw::') === 0) add(localStorage.getItem(k)); } }); return [...o]; };
  const scrubStr = s => String(s).replace(/(pass(?:word)?|pw|passwd|token)(["']?\s*[:=]\s*["']?)[^\s"',&}]+/gi, '$1$2***');
  const redactUrl = u => safe(() => { const x = new URL(u, location.href); for (const k of [...x.searchParams.keys()]) if (/pass|pw|token|secret|key|auth|join/i.test(k)) x.searchParams.set(k, '***'); x.hash = x.hash ? '#(' + x.hash.length + ' chars)' : ''; return x.href; }, '(bad url)');
  const clone = (v, d = 0) => { if (d > 6) return '[deep]'; if (v == null || typeof v !== 'object') return typeof v === 'function' ? '[fn]' : typeof v === 'string' ? scrubStr(v) : v; if (v instanceof Node || v instanceof Window) return '[dom]'; if (Array.isArray(v)) return v.slice(-400).map(x => clone(x, d + 1)); const o = {}; let n = 0; for (const k of Object.keys(v)) { if (++n > 80) { o.__more = true; break; } o[k] = secretKey.test(k) ? '***' : clone(v[k], d + 1); } return o; };

  // ---------- console + errors ----------
  for (const lv of ['log', 'info', 'warn', 'error', 'debug']) { const o = console[lv]; console[lv] = function () { try { push(D.con, { t: ms(), lv, m: Array.prototype.map.call(arguments, a => str(a)).join(' ').slice(0, 700) }, MAXC); } catch (e) {} return o.apply(this, arguments); }; }
  const err = (kind, o) => { push(D.err, Object.assign({ t: ms(), kind }, o), 300); mark('ERR ' + kind, o.msg || o.src || ''); };
  addEventListener('error', e => { const tg = e.target; if (tg && tg !== root && (tg.src || tg.href)) err('resource', { src: redactUrl(tg.src || tg.href), tag: tg.tagName }); else err('onerror', { msg: str(e.message), file: redactUrl(e.filename || ''), line: e.lineno, col: e.colno, stack: str(e.error && e.error.stack, 800) }); }, true);
  addEventListener('unhandledrejection', e => err('unhandledrejection', { msg: str(e.reason && (e.reason.stack || e.reason.message) || e.reason, 800) }));
  addEventListener('securitypolicyviolation', e => err('csp', { msg: e.violatedDirective + ' ' + e.blockedURI }));
  addEventListener('online', () => mark('browser online')); addEventListener('offline', () => mark('browser OFFLINE'));
  document.addEventListener('visibilitychange', () => mark('visibility ' + document.visibilityState));
  addEventListener('pagehide', () => { mark('pagehide'); persist(); });
  document.addEventListener('freeze', () => mark('page frozen by the browser'));

  // ---------- network: fetch, XHR (sync ones timed), WebAssembly ----------
  const netRec = (kind, url, st, t0, extra) => { const e = Object.assign({ t: Math.round(t0 - T0), kind, url: redactUrl(url), status: st, ms: Math.round(performance.now() - t0) }, extra); push(D.net, e, 400); if (st === 0 || st >= 400 || st === 'ERR') mark('NET FAIL ' + kind, e.url + ' ' + st); return e; };
  if (root.fetch) { const of = root.fetch; root.fetch = function (inp, init) { const t0 = performance.now(), u = typeof inp === 'string' ? inp : inp && inp.url || String(inp); return of.apply(this, arguments).then(r => { netRec('fetch', u, r.status, t0, { ok: r.ok }); return r; }, e => { netRec('fetch', u, 'ERR', t0, { error: str(e && e.message || e, 160) }); throw e; }); }; }
  { const X = XMLHttpRequest.prototype, oo = X.open, os = X.send;
    X.open = function (m, u, a) { this.__d = { m, u: String(u), sync: a === false }; return oo.apply(this, arguments); };
    X.send = function () {
      const d = this.__d || { m: '?', u: '?', sync: false }, t0 = performance.now();
      d.range = this.__r || '';
      if (d.sync) { D.inflight = { url: redactUrl(d.u), range: d.range, since: ms() }; persist(); }
      else { this.addEventListener('loadend', () => { const bad = !this.status || this.status >= 400; if (bad) netRec('xhr', d.u, this.status || 0, t0, { range: d.range }); }); }
      try { return os.apply(this, arguments); }
      finally {
        if (d.sync) { const dt = Math.round(performance.now() - t0), st = this.status, S = D.sync; S.n++; S.ms += dt; S.max = Math.max(S.max, dt); if (!(st === 206 || st === 200)) S.fail++; try { S.bytes += (this.responseText || '').length; } catch (e) {} push(S.last, { t: Math.round(t0 - T0), ms: dt, st, range: d.range, url: redactUrl(d.u).split('/').slice(-2).join('/') }, 40); if (dt > 1500 || !(st === 206 || st === 200)) mark('SLOW/BAD sync XHR', dt + 'ms ' + st + ' ' + d.range + ' ' + redactUrl(d.u)); D.inflight = null; }
      }
    };
    const sh = X.setRequestHeader; X.setRequestHeader = function (k, v) { if (/^range$/i.test(k)) this.__r = v; return sh.apply(this, arguments); }; }
  safe(() => { const W = root.WebAssembly; if (!W) return; for (const fn of ['instantiateStreaming', 'instantiate', 'compileStreaming', 'compile']) { const o = W[fn]; if (!o) continue; W[fn] = function () { const t0 = performance.now(); mark('wasm ' + fn + ' start'); return o.apply(this, arguments).then(r => { const e = { fn, ms: Math.round(performance.now() - t0), at: ms() }; push(D.wasm, e, 20); mark('wasm ' + fn + ' ok', e.ms + 'ms'); return r; }, e => { push(D.wasm, { fn, err: str(e && e.message || e, 200), at: ms() }, 20); err('wasm', { msg: fn + ': ' + str(e && e.message || e, 300) }); throw e; }); }; } });
  safe(() => new PerformanceObserver(l => { for (const e of l.getEntries()) { if (e.entryType === 'longtask') { if (e.duration > 700) { push(D.stalls, { t: Math.round(e.startTime), ms: Math.round(e.duration) }, 60); mark('longtask', Math.round(e.duration) + 'ms'); } } } }).observe({ entryTypes: ['longtask'] }));
  // main-thread stall detector that also works where longtask is missing (Safari / Firefox)
  { let last = performance.now(); setInterval(() => { const n = performance.now(), gap = n - last - 250; last = n; if (gap > 1200 && !document.hidden) { push(D.stalls, { t: Math.round(n - T0), ms: Math.round(gap), via: 'timer' }, 60); mark('main thread stalled', Math.round(gap) + 'ms'); } }, 250); }

  // ---------- version ----------
  const verUrl = () => new URL('../backyardsmash/version.json', location.href).href;
  const getVer = () => fetch(verUrl(), { cache: 'no-store' }).then(r => r.json()).then(j => ({ build: j && j.build, n: j && j.files && Object.keys(j.files).length }), e => ({ error: String(e && e.message || e) }));
  D.misc.verAtLoad = null; getVer().then(v => { D.misc.verAtLoad = v; mark('version.json', v.build || v.error); });

  // ---------- canvas black / first frame ----------
  const probe = document.createElement('canvas'); probe.width = 64; probe.height = 48; let pctx = null;
  function sample() {
    const cv = $('canvas'); if (!cv || !cv.width) return null; if (!pctx) pctx = probe.getContext('2d', { willReadFrequently: true });
    pctx.clearRect(0, 0, 64, 48); pctx.drawImage(cv, 0, 0, 64, 48); const d = pctx.getImageData(0, 0, 64, 48).data; let nb = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 36) nb++;
    return Math.round(nb / (d.length / 4) * 1000) / 1000;
  }
  function sampleSafe() { const r = safe(sample, null); if (r !== null) { push(D.black, { t: ms(), r }, 60); if (r > 0.02 && D.firstFrame === null) { D.firstFrame = ms(); mark('first non-black frame', r); } } return r; }

  // ---------- persistence for a frozen / killed page ----------
  const nosync = l => !/sync|remote_array|remote_start/.test(l);
  function startup() { const bf = B(), a = bf.auto, st = root.Module && Module.bsoStats; return {
    flowLog: safe(() => ((root.BFFlow && BFFlow.state.log) || []).slice(-80), []), auto: safe(() => a ? { me: a.me, caller: a.caller, step: a.step, label: a.label, waiting: a.waiting, waitTxt: a.waitTxt, deadlineInMs: a.deadline ? a.deadline - Date.now() : 0, done: a.done, abort: a.abort, stalls: a.stalls } : null),
    bridge: safe(() => st ? { inLobby: st.inLobby, peerRoom: st.peerRoom, peerRoomAgeMs: st.peerRoomAt ? Date.now() - st.peerRoomAt : null, peerV2: st.peerV2, peerLegacy: st.peerLegacy, heldIn: (st.heldIn || []).map(h => ({ ageMs: Date.now() - h.t, cmd: h.obj && h.obj.cmd })), heldOut: (st.heldOut || []).map(h => ({ ageMs: Date.now() - h.t, cmd: h.cmd })), gate: st.gate, seq: (st.seq || []).slice(-40), peerRestart: st.peerRestart, blocked: st.blocked } : null),
    engineDied: safe(() => bf.engineDied || null), lastEngineError: bf.lastEngineError, recover: safe(() => bf.recover ? Object.assign({}, bf.recover) : null), recoverStore: safe(() => sessionStorage.getItem('bf.recover.v1')), barrier: safe(() => root.BFSignIn && BFSignIn.state.barrier), signinPhase: safe(() => root.BFSignIn && BFSignIn.state.phase), blogTail: safe(() => (bf.blog || []).filter(nosync).slice(-60), []) }; }
  function compact() { return { startup: safe(startup), savedAt: new Date().toISOString(), uptimeMs: ms(), inflightSyncXHR: D.inflight, marks: D.marks.slice(-80), err: D.err.slice(-20), stalls: D.stalls.slice(-10), sync: { n: D.sync.n, max: D.sync.max, fail: D.sync.fail }, black: D.black.slice(-5), con: D.con.slice(-40), status: D.misc.status, bfMode: B().mode, bfError: B().error }; }
  function persist() { safe(() => { const s = JSON.stringify(compact()); localStorage.setItem(KEY, s.length > 150000 ? JSON.stringify({ trimmed: true, marks: D.marks.slice(-30) }) : s); }); }
  safe(() => { const old = localStorage.getItem(KEY); if (old) { localStorage.setItem(PKEY, old); D.misc.hadPrevious = true; } });

  // ---------- the status line ----------
  let statEl = null;
  function ensureStat() { if (statEl && statEl.isConnected) return statEl; if (!document.body) return null; statEl = document.createElement('div'); statEl.id = 'bfdbgStat'; statEl.setAttribute('role', 'status'); statEl.setAttribute('aria-live', 'polite');
    /* look: css/bf.css #bfdbgStat (its own row under the top bar) */ statEl.hidden = true; document.body.append(statEl); return statEl; }
  let lastSt = '', stSince = 0, blackSince = 0;
  function status() {
    const bf = B(), msgT = ($('msg') && $('msg').textContent) || '', errT = ($('err') && !$('err').hidden && $('err').textContent) || '', pct = Math.round(parseFloat(($('fill') && $('fill').style.width) || '0') || 0);
    let s = '', bad = false, show = true;
    const L = bf.lobby, dbg = L && L.debug ? safe(() => L.debug(), null) : null, S = root.BFSignIn && BFSignIn.state, r = D.black.length ? D.black[D.black.length - 1].r : null;
    if (bf.recover && bf.recover.msg) { s = bf.recover.msg; bad = bf.recover.state === 'failed'; show = true; }
    else if (errT || bf.error) { s = 'ERROR: ' + (errT || bf.error).split('\n')[0].slice(0, 160); bad = true; }
    else if (bf.online) {
      if (!bf.readyAt) s = 'Loading engine ' + pct + '%' + (msgT ? ' (' + msgT.slice(0, 50) + ')' : '');
      else if (L && L.status !== 'ready' && !bf.bridge && L.status !== 'off') s = 'Connecting to the lobby (' + (L.brokers || 0) + ' servers)';
      else if (L && L.status === 'ready' && !(dbg && dbg.busy) && !bf.bridge) s = dbg && dbg.search ? 'Waiting for opponent (quick match, ' + (L.players ? L.players().length : 0) + ' in lobby)' : 'In the lobby. Press QUICK MATCH or challenge someone';
      else if (!bf.bridge) s = 'Match found, loading the game';
      else if (bf.matchStarted) { s = 'Match in progress'; show = Date.now() - bf.matchStarted < 6000; }
      else if (S && S.phase && S.phase !== 'signed in' && S.phase !== 'idle' && !(bf.auto && bf.auto.abort)) s = 'Signing in: ' + (S.note || S.phase).slice(0, 90);
      else if (bf.auto && !bf.auto.done && !bf.auto.abort) s = (bf.auto.label || 'Starting match') + ' (step ' + bf.auto.step + '/' + bf.auto.total + ')' + (bf.auto.waiting ? ': ' + bf.auto.waiting : '');
      else if (bf.auto && bf.auto.abort) { s = 'Auto start stopped (' + bf.auto.abort + ')'; bad = true; }
      else if (bf.auto && bf.auto.done) { s = 'Match in progress'; show = Date.now() - (bf.auto.doneAt || 0) < 6000; } // the sign-in clicks are finished and the game is running: do not keep a red "Starting match [300s]" on screen for the whole match (the opponent's game does not always send game_started)
      else s = 'Starting match';
    } else if (bf.mode && $('gate') && $('gate').style.display !== 'none' && bf.readyAt === undefined && $('bar') && !$('bar').hidden) s = 'Loading engine ' + pct + '%';
    else show = false;
    if (bf.started && r !== null && r < 0.01) { if (!blackSince) blackSince = ms(); if (ms() - blackSince > 6000) { s += (s ? '\n' : '') + 'Screen is black for ' + Math.round((ms() - blackSince) / 1000) + 's. Tap DEBUG to save a log.'; bad = true; show = true; } } else blackSince = 0;
    if (s !== lastSt) { lastSt = s; stSince = ms(); mark('STATUS', s); }
    else if (s && ms() - stSince > 15000) { s += '  [' + Math.round((ms() - stSince) / 1000) + 's]'; if (ms() - stSince > 40000) bad = true; }
    D.misc.status = s; const el = ensureStat(); if (el) { el.hidden = !(show && s); el.textContent = s; el.classList.toggle('bad', !!bad); }
  }

  // ---------- buttons ----------
  function addBtn(parent, cls, before) { if (!parent || parent.querySelector('[data-bfdbg]')) return; const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.dataset.bfdbg = '1'; b.textContent = 'Debug log'; b.title = 'Save a debug log file to send to the developer'; b.setAttribute('aria-label', 'Download the debug log'); b.addEventListener('click', e => { e.stopPropagation(); download(); }); b.addEventListener('pointerdown', e => e.stopPropagation()); parent.insertBefore(b, before || null); }
  function ensureBtns() { addBtn($('ui'), 'btn', $('reload')); addBtn(document.querySelector('.gate .choose.solo'), 'lbtn2'); addBtn(document.querySelector('.si-r'), 'si-b'); }

  // ---------- the snapshot ----------
  const pick = (o, ks) => { const r = {}; if (o) for (const k of ks) { const v = o[k]; if (v !== undefined && typeof v !== 'function') r[k] = clone(v); } return r; };
  async function snapshot() {
    const bf = B(), nav = navigator, c = nav.connection || nav.mozConnection || nav.webkitConnection, vv = root.visualViewport, mm = q => safe(() => matchMedia(q).matches, null), cv = $('canvas');
    const now = ms(), r0 = sampleSafe();
    const out = { _about: 'Backyard Football debug log. Times t/ms are ms since this page started (' + new Date(D0).toISOString() + ').', format: 1, generatedAt: new Date().toISOString(), uptimeMs: now, tzOffsetMin: new Date().getTimezoneOffset() };
    out.device = safe(() => ({ ua: nav.userAgent, uaData: nav.userAgentData ? { mobile: nav.userAgentData.mobile, platform: nav.userAgentData.platform, brands: nav.userAgentData.brands } : null, platform: nav.platform, lang: nav.language, cores: nav.hardwareConcurrency, deviceMemoryGB: nav.deviceMemory, maxTouchPoints: nav.maxTouchPoints,
      pointer: { coarse: mm('(pointer:coarse)'), fine: mm('(pointer:fine)'), anyCoarse: mm('(any-pointer:coarse)'), hover: mm('(hover:hover)') }, screen: { w: screen.width, h: screen.height, availW: screen.availWidth, availH: screen.availHeight, note: 'bf.js overrides screen.* to at least 1920x1080' }, inner: { w: innerWidth, h: innerHeight }, visualViewport: vv ? { w: vv.width, h: vv.height, scale: vv.scale } : null, dpr: devicePixelRatio, orientation: screen.orientation && screen.orientation.type,
      fullscreen: !!(document.fullscreenElement || document.webkitFullscreenElement), visibility: document.visibilityState, connection: c ? { type: c.type, effectiveType: c.effectiveType, downlinkMbps: c.downlink, rttMs: c.rtt, saveData: c.saveData } : null, onLine: nav.onLine, secureContext: root.isSecureContext, crossOriginIsolated: root.crossOriginIsolated, wasm: !!root.WebAssembly, sab: typeof SharedArrayBuffer !== 'undefined',
      jsHeapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, jsHeapLimitMB: performance.memory ? Math.round(performance.memory.jsHeapSizeLimit / 1048576) : null }));
    out.webgl = safe(() => { const g = document.createElement('canvas').getContext('webgl') || document.createElement('canvas').getContext('experimental-webgl'); if (!g) return 'NO WEBGL'; const x = g.getExtension('WEBGL_debug_renderer_info'); return { vendor: x ? g.getParameter(x.UNMASKED_VENDOR_WEBGL) : g.getParameter(g.VENDOR), renderer: x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER), maxTex: g.getParameter(g.MAX_TEXTURE_SIZE) }; });
    out.storage = await Promise.race([safe(() => nav.storage.estimate().then(e => ({ usageMB: Math.round(e.usage / 1048576), quotaMB: Math.round(e.quota / 1048576) })), null) || null, new Promise(r => setTimeout(() => r('timeout'), 800))]).catch(() => null);
    out.page = { url: redactUrl(location.href), referrer: safe(() => { const u = new URL(document.referrer); return u.origin + u.pathname; }, ''), title: document.title, lastModified: document.lastModified, scripts: [...document.scripts].map(s => redactUrl(s.src || '(inline)')).slice(0, 40), verAtLoad: D.misc.verAtLoad, verNow: await Promise.race([getVer(), new Promise(r => setTimeout(() => r('timeout'), 2500))]), buildNote: 'verAtLoad != verNow means the loaded page is OLDER than the live site (stale cache)' };
    out.invite = safe(() => bf.invite ? { host: !!bf.invite.host, dead: !!bf.invite.dead, note: bf.invite.note || '' } : null); // never the code or the link
    out.bf = safe(() => Object.assign(pick(bf, ['mode', 'online', 'started', 'readyAt', 'bridgeAt', 'matchStarted', 'matchFinished', 'seedError', 'error', 'exitCode', 'restored', 'restoreError', 'profileError', 'lobbyProfileName', 'lazyReads', 'lazyRetries', 'warm', 'warmed', 'firstFrameMs', 'link', 'engineDied', 'lastEngineError', 'introSkip', 'auto', 'autoStatus', 'peerMeta', 'lastResult', 'muted', 'volume', 'savedAt']), { resume: clone(bf.resume), hasBridge: !!bf.bridge, hasLobby: !!bf.lobby, sessionStorage: safe(() => JSON.parse(sessionStorage.getItem('bf.session.v1') || 'null')), lastLocal: safe(() => JSON.parse(localStorage.getItem('bf.last.v1') || 'null')), coachProfile: safe(() => { const a = bf.profiles && bf.profiles.activeProfile(0); return a ? { id: a.id, name: a.name, guest: !!a.guest } : null; }), blog: (bf.blog || []).slice(-300).map(scrubStr), events: (bf.events || []).slice(-60) }));
    out.gateText = { msg: $('msg') && $('msg').textContent, err: $('err') && !$('err').hidden ? $('err').textContent : '', fillPct: $('fill') && $('fill').style.width, gateShown: !!$('gate') && $('gate').style.display !== 'none', barShown: !!$('bar') && !$('bar').hidden, statusLine: D.misc.status };
    out.lobby = safe(() => { const L = bf.lobby; if (!L) return 'lobby not loaded (bf.lobby missing)'; const ps = safe(() => L.players(), []); return { status: L.status, brokersConnected: L.brokers, me: pick(L.me, ['id', 'name', 'rec']), players: ps.map(p => ({ id: p.id, name: p.name, game: p.game, busy: p.busy, searching: p.searching, sinceMs: p.since, iAmLowerIdSoIHost: L.me.id < p.id })), debug: L.debug ? L.debug() : 'online.debug() missing (old online.js)', events: D.lobbyEv.slice(-80) }; });
    out.signin = safe(() => root.BFSignIn ? clone(BFSignIn.state) : 'BFSignIn missing');
    out.startup = safe(() => clone(startup())); // flow log (last 80 lines), bridge queues (held calls), engineDied, recovery state: the same block is saved every 2 s, so the NEXT page load shows it under previousSession.startup
    out.bridge = safe(() => { const m = root.Module && Module.bsoStats; return m ? { sent: m.sent, recv: m.recv, trace: (m.trace || []).slice(-400).map(scrubStr) } : 'Module.bsoStats missing (bridge not attached)'; });
    out.screen = safe(() => { const n = root.BFScreens && BFScreens.now(); return n ? { name: n.name, score: n.score, all: n.all, history: D.screens.slice(-40) } : 'BFScreens missing'; });
    out.canvas = safe(() => ({ w: cv.width, h: cv.height, css: cv.style.width + 'x' + cv.style.height, nonBlackRatioNow: r0, nonBlackHistory: D.black.slice(-40), firstNonBlackAtMs: D.firstFrame, contextLost: D.misc.ctxLost || 0, contextLostAt: D.misc.ctxLostAt, contextRestored: D.misc.ctxRestored || 0 }));
    out.audio = safe(() => ({ muted: bf.muted, volume: bf.volume, ctxs: (bf.audio && bf.audio.ctxs || []).map(x => ({ state: x.ctx.state, rate: x.ctx.sampleRate, latency: x.ctx.baseLatency, gain: x.g.gain.value })) }));
    out.engine = safe(() => { const M = root.Module, res = performance.getEntriesByType('resource').filter(e => /scummvm|engine|manifest|data\//.test(e.name)).map(e => ({ url: redactUrl(e.name).split('/').slice(-3).join('/'), startMs: Math.round(e.startTime), durMs: Math.round(e.duration), kb: Math.round((e.encodedBodySize || 0) / 1024), transferKB: Math.round((e.transferSize || 0) / 1024), status: e.responseStatus, init: e.initiatorType })).slice(0, 80);
      return { moduleExists: !!M, calledRun: M && M.calledRun, mainStarted: bf.started, runtimeReadyAtMs: bf.readyAt && Math.round(bf.readyAt), firstNonBlackFrameAtMs: D.firstFrame, wasmCalls: D.wasm, syncXHR: { count: D.sync.n, totalMs: D.sync.ms, maxMs: D.sync.max, failures: D.sync.fail, chars: D.sync.bytes, inFlightNow: D.inflight, last: D.sync.last }, lazyReads: bf.lazyReads, stallsOver700ms: D.stalls.slice(-40), fillHistory: D.fills.slice(-40), resources: res, engineScriptTags: [...document.scripts].filter(s => /scummvm/.test(s.src)).map(s => redactUrl(s.src)) }; });
    out.net = { failures: D.net.filter(e => e.status === 0 || e.status === 'ERR' || e.status >= 400).slice(-60), recent: D.net.slice(-60) };
    out.errors = D.err.slice(-100); out.timeline = D.marks.slice(-500); out.console = D.con.slice(-MAXC);
    out.previousSession = safe(() => JSON.parse(localStorage.getItem(PKEY) || 'null'));
    return out;
  }
  function render(o) { let t = JSON.stringify(o, null, 1); for (const s of secretVals()) t = t.split(s).join('***').split(s.toUpperCase()).join('***'); return t; }
  function fname() { const d = new Date(), p = n => String(n).padStart(2, '0'), b = (D.misc.verAtLoad && D.misc.verAtLoad.build) || 'nobuild'; return 'bf-debug-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '-' + b + '.txt'; }
  function save(text, name) {
    const blob = new Blob([text], { type: 'text/plain' });
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.style.display = 'none'; document.body.append(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 8000); return 'download'; }
    catch (e) { try { root.open(URL.createObjectURL(blob), '_blank'); return 'tab'; } catch (e2) { return 'failed'; } }
  }
  async function download() {
    let text, how;
    try { text = render(await snapshot()); } catch (e) { text = render({ snapshotFailed: String(e && e.stack || e), marks: D.marks.slice(-300), console: D.con.slice(-300), errors: D.err, previousSession: safe(() => JSON.parse(localStorage.getItem(PKEY) || 'null')) }); }
    how = save(text, fname()); mark('debug log saved', how + ' ' + Math.round(text.length / 1024) + 'KB');
    safe(() => { const t = B().toast; t && t('Debug log saved (' + Math.round(text.length / 1024) + ' KB): send the file ' + fname()); });
    return text;
  }

  // ---------- wiring that needs the DOM / the other scripts ----------
  let lobbyHooked = null, lastScr = '', lastFill = '';
  function tick() {
    ensureBtns(); sampleSafe(); status();
    const bf = B(), f = $('fill') && $('fill').style.width; if (f && f !== lastFill) { lastFill = f; push(D.fills, { t: ms(), w: f }, 60); }
    const L = bf.lobby; if (L && L !== lobbyHooked && L.on) { lobbyHooked = L; mark('lobby object ready'); for (const ev of ['status', 'players', 'challenge', 'connecting', 'start', 'error', 'cancelled']) safe(() => L.on(ev, p => push(D.lobbyEv, { t: ms(), ev, d: ev === 'players' ? (p && p.length) + ' players' : ev === 'start' ? str({ game: p && p.game, slot: p && p.slot, peer: p && p.peer && { id: p.peer.id, name: p.peer.name } }, 200) : str(p, 200) }, 200))); }
    if (root.BFScreens && bf.started) { const n = safe(() => BFScreens.now().name, ''); if (n !== lastScr) { lastScr = n; push(D.screens, { t: ms(), name: n || '(unknown)' }, 80); mark('screen', n || '(unknown)'); } }
    if (bf.readyAt && !D.misc.readyMarked) { D.misc.readyMarked = 1; mark('engine runtime ready'); } if (bf.started && !D.misc.startMarked) { D.misc.startMarked = 1; mark('callMain (game started)'); } if (bf.bridge && !D.misc.bridgeMarked) { D.misc.bridgeMarked = 1; mark('bridge attached'); }
  }
  function init() {
    mark('DOMContentLoaded'); const cv = $('canvas');
    if (cv) { cv.addEventListener('webglcontextlost', () => { D.misc.ctxLost = (D.misc.ctxLost || 0) + 1; D.misc.ctxLostAt = ms(); err('webgl', { msg: 'CONTEXT LOST' }); }); cv.addEventListener('webglcontextrestored', () => { D.misc.ctxRestored = (D.misc.ctxRestored || 0) + 1; mark('webgl context restored'); }); }
    for (const id of ['modeOnline', 'modeSingle', 'play', 'toGate', 'reload']) { const b = $(id); b && b.addEventListener('click', () => mark('click #' + id), true); }
    for (const id of ['msg', 'err']) { const e = $(id); e && new MutationObserver(() => mark('#' + id, (e.hidden ? '(hidden) ' : '') + e.textContent.slice(0, 120))).observe(e, { childList: true, characterData: true, subtree: true }); }
    ensureBtns(); setInterval(tick, 500); setInterval(persist, 2000); addEventListener('keydown', e => { if (e.ctrlKey && e.shiftKey && e.code === 'KeyL') { e.preventDefault(); download(); } }, true);
    safe(() => { mark('perf nav', str(performance.getEntriesByType('navigation').map(n => ({ dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), type: n.type })), 200)); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  mark('bf-debug.js started');
  root.BFDebug = { download, snapshot: () => snapshot().then(render), mark, state: D, status };
})(window);
