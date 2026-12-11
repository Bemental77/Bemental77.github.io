// online.js -- ONLINE LOBBY + TRANSPORT for Backyard Kids Smash.   import { online } from './online.js'
//
// There is no server of ours (GitHub Pages is static). Two kinds of public third-party service carry everything, both the same ones Pokemon Arena uses (lib/netplay.js):
//   * MQTT-over-WebSocket brokers (mqtt.js 5.3.4 from cdnjs, 5 brokers at once) = the NOTICE BOARD (retained presence heartbeats, a last-will that clears them)
//     and the directed messages (challenge / accept / decline / connection info) on each player's own inbox topic;
//   * PeerJS 1.5.4 (unpkg) = WebRTC DataChannel, the real match transport (reliable + ordered, peer to peer). Only the PeerJS signalling server sees the pairing.
//   * FALLBACK if the WebRTC channel is not open 12 s after the connection info was exchanged (strict NAT): the same session over a per-session MQTT topic,
//     with sequence numbers / acks / resends (ReliableLink in online-core.js) so it is still reliable + ordered. Capped at 16 publishes/s per direction (each goes to every connected broker).
// Privacy: topics are kidsmash1/..., ids are random. The ONLY user data that leaves the page is the display name the player typed and a random id. Nothing connects until start().
// Everything read from the network is untrusted: parsed + shape-checked + length-capped in online-core.js; render names with textContent only.
//
// The Session handed to 'start' fits lockstep.js: send(obj) onMessage(fn)->unsub onClose(fn)->unsub close(), plus rtt (ms), peer {id,name}, kind 'webrtc'|'relay', slot.
import { GAMES, ID_RE, TM, cleanName, cleanOpts, topics, parsePresence, parseInbox, parseGo, parseRelay, Board, RateLimiter, SeenSet, quickPlan, iKeepMyChallenge, ReliableLink, canSeal, newKeyPair, seal, unseal, rid } from './online-core.js';

const MQTT_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/mqtt/5.3.4/mqtt.min.js';   // same pinned builds as lib/netplay.js
const PEER_LIB = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const BROKERS = [
  { url: 'wss://public.cloud.shiftr.io:443', username: 'public', password: 'public' },
  { url: 'wss://demo.tbmq.io:443/mqtt', username: 'demo' },
  { url: 'wss://broker.emqx.io:8084/mqtt' },
  { url: 'wss://broker.hivemq.com:8884/mqtt' },
];
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }];   // STUN only: every public TURN relay was measured dead (see lib/netplay.js). ?turn= is not wired here.
const NAME_KEY = 'bys.online.name', ID_KEY = 'bys.online.id';
const normBoard = b => String(b || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
const BOARD = (() => { try { const q = new URLSearchParams(location.search); return normBoard(q.get('board') || q.get('join')); } catch (e) { return ''; } })();   // ?board=abc / ?join=abc = a private board for friends (also used by tests)
let TP = topics(BOARD);
const debug = { forceRelay: false, log: false };
const log = (...a) => { if (debug.log) console.log('[online]', ...a); };

// ---------------------------------------------------------------- libraries (loaded lazily, only after the player pressed ENTER LOBBY)
const libs = {};
function loadScript(url, probe) {
  if (probe()) return Promise.resolve(probe());
  if (libs[url]) return libs[url];
  libs[url] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = url; s.async = true;
    s.onload = () => (probe() ? res(probe()) : rej(new Error('library missing')));
    s.onerror = () => rej(new Error('could not load ' + url));
    document.head.appendChild(s);
  });
  libs[url].catch(() => { delete libs[url]; });
  return libs[url];
}
const getMqtt = () => loadScript(MQTT_LIB, () => window.mqtt);
const getPeer = () => loadScript(PEER_LIB, () => window.Peer);

// ---------------------------------------------------------------- me
function loadMe() {
  let id = null; try { id = sessionStorage.getItem(ID_KEY); } catch (e) { /* private mode */ }
  if (!id || !ID_RE.test(id)) { id = rid(8); try { sessionStorage.setItem(ID_KEY, id); } catch (e) { /* ignore */ } }
  let name = ''; try { name = cleanName(localStorage.getItem(NAME_KEY) || ''); } catch (e) { /* ignore */ }
  if (!name) name = 'Kid' + String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  return { id, name, rec: '' };
}
const me = loadMe();

// ---------------------------------------------------------------- several MQTT brokers at once
const relayHandlers = new Map();      // relay topic -> fn(text)
class Mq {
  constructor(h) { this.h = h; this.cl = []; this.subs = new Set(); this.closed = false; }
  async open(willTopic) {
    const mqtt = await getMqtt(); if (this.closed) return;
    for (const b of BROKERS) this._connect(mqtt, b, willTopic);
  }
  _connect(mqtt, b, willTopic) {
    const o = { clean: true, reconnectPeriod: 4000, connectTimeout: 8000, keepalive: 20, clientId: 'ksm1_' + rid(12), will: { topic: willTopic, payload: '', retain: true, qos: 0 } };
    if (b.username) o.username = b.username;
    if (b.password) o.password = b.password;
    let c; try { c = mqtt.connect(b.url, o); } catch (e) { return; }
    const st = { c, b, fails: 0 }; this.cl.push(st);
    c.on('error', e => { st.err = String(e && e.message || e).slice(0, 120); st.errAt = Date.now(); });
    c.on('connect', () => { st.okAt = Date.now(); st.fails = 0; c.options.reconnectPeriod = 4000; for (const t of this.subs) { try { c.subscribe(t, { qos: 0 }); } catch (e) { /* ignore */ } } this.h.onChange(true); });
    c.on('close', () => { st.fails++; c.options.reconnectPeriod = Math.min(30000, 4000 * 2 ** Math.min(st.fails, 3)); this.h.onChange(false); });
    c.on('message', (topic, payload, packet) => {
      if (this.closed) return;
      let text; try { text = typeof payload === 'string' ? payload : new TextDecoder().decode(payload); } catch (e) { return; }
      if (text.length > 12000) return;
      try { this.h.onText(topic, text, !!(packet && packet.retain)); } catch (e) { console.error('[online] message handler', e); }
    });
  }
  connected() { let n = 0; for (const s of this.cl) if (s.c.connected) n++; return n; }
  publish(topic, payload, retain) { let n = 0; for (const s of this.cl) if (s.c.connected) { try { s.c.publish(topic, payload, { qos: 0, retain: !!retain }); n++; } catch (e) { /* ignore */ } } return n; }
  subscribe(t) { this.subs.add(t); for (const s of this.cl) if (s.c.connected) { try { s.c.subscribe(t, { qos: 0 }); } catch (e) { /* ignore */ } } }
  unsubscribe(t) { this.subs.delete(t); for (const s of this.cl) if (s.c.connected) { try { s.c.unsubscribe(t); } catch (e) { /* ignore */ } } }
  close() { this.closed = true; for (const s of this.cl) { try { s.c.end(true); } catch (e) { /* ignore */ } } this.cl = []; }
}

// ---------------------------------------------------------------- links: a link moves frames ({m:appMessage} | {h:n,...}) to the other browser
function rtcLink(conn) {
  const l = { kind: 'webrtc', onFrame: null, onDown: null, down: false, send(f) { conn.send(f); }, flush() { /* the DataChannel sends at once */ }, close() { try { conn.close(); } catch (e) { /* ignore */ } } };
  conn.on('data', d => { if (l.onFrame && d && typeof d === 'object' && !Array.isArray(d)) l.onFrame(d); });
  conn.on('close', () => { if (!l.down) { l.down = true; if (l.onDown) l.onDown(); } });
  return l;
}
function relayLink(mq, rel, side) {
  const topic = TP.relay(rel), rl = new ReliableLink({ side });
  const pump = force => { const b = rl.pump(Date.now(), force); if (b) mq.publish(topic, JSON.stringify(b), false); };
  const iv = setInterval(() => pump(false), 20);
  const l = { kind: 'relay', onFrame: null, onDown: null, rl, send(f) { return rl.send(f); }, flush() { pump(true); }, close() { clearInterval(iv); relayHandlers.delete(topic); try { mq.unsubscribe(topic); } catch (e) { /* ignore */ } } };
  rl.onFrame = f => { if (l.onFrame && f && typeof f === 'object') l.onFrame(f); };
  relayHandlers.set(topic, text => { const b = parseRelay(text, 1 - side); if (b) rl.recv(b); });
  mq.subscribe(topic);
  return l;
}

// ---------------------------------------------------------------- the Session (what lockstep.js talks to)
class Session {
  constructor({ link, peer, slot, rtt, cleanup }) {
    this.link = link; this.kind = link.kind; this.peer = peer; this.slot = slot; this.rtt = rtt || 0; this.closed = false; this.closeReason = ''; this.stats = { sent: 0, recv: 0 };
    this._m = new Set(); this._c = new Set(); this._buf = []; this._cleanup = cleanup; this._recvAt = Date.now(); this._hbAt = 0;
    link.onFrame = f => this._on(f);
    link.onDown = () => this._end('link closed');
    this._iv = setInterval(() => this._tick(), 1000);
    this._hb();
  }
  send(obj) {
    if (this.closed) return false;
    const s = JSON.stringify(obj);
    if (s === undefined || s.length > 4096) throw new Error('online session: message too large (max 4096 characters of JSON)');
    try { this.link.send({ m: obj }); this.stats.sent++; return true; } catch (e) { return false; }
  }
  onMessage(fn) {
    this._m.add(fn);
    if (this._buf.length) { const b = this._buf; this._buf = []; for (const m of b) this._deliver(m); }   // messages that arrived before the first listener
    return () => this._m.delete(fn);
  }
  onClose(fn) { this._c.add(fn); if (this.closed) queueMicrotask(() => { if (this._c.delete(fn)) { try { fn(); } catch (e) { console.error(e); } } }); return () => this._c.delete(fn); }
  close() {
    if (this.closed) return; this.closed = true; this.closeReason = 'local'; clearInterval(this._iv);
    try { this.link.send({ h: 3 }); this.link.flush(); } catch (e) { /* ignore */ }
    setTimeout(() => this._cleanup && this._cleanup(), 300);
  }
  _deliver(m) { if (!this._m.size) { if (this._buf.length < 200) this._buf.push(m); return; } for (const f of [...this._m]) { try { f(m); } catch (e) { console.error('[online] onMessage', e); } } }
  _on(f) {
    if (this.closed || !f || typeof f !== 'object') return;
    this._recvAt = Date.now();
    if (f.m !== undefined) { this.stats.recv++; this._deliver(f.m); return; }
    if (f.h === 1 && Number.isFinite(f.ts)) { try { this.link.send({ h: 2, ts: f.ts }); } catch (e) { /* ignore */ } }
    else if (f.h === 2 && Number.isFinite(f.ts)) { const d = Date.now() - f.ts; if (d >= 0 && d < 60000) this.rtt = this.rtt ? Math.round(this.rtt * 0.7 + d * 0.3) : d; }
    else if (f.h === 3) this._end('peer left');
  }
  _hb() { this._hbAt = Date.now(); try { this.link.send({ h: 1, ts: this._hbAt }); } catch (e) { /* ignore */ } }
  _tick() {
    if (this.closed) return;
    const now = Date.now();
    if (now - this._recvAt > TM.deadMs) { this._end('no message for ' + Math.round(TM.deadMs / 1000) + ' s'); return; }
    if (now - this._hbAt >= TM.hbMs) this._hb();
  }
  _end(why) {
    if (this.closed) return; this.closed = true; this.closeReason = why; clearInterval(this._iv);
    for (const f of [...this._c]) { try { f(); } catch (e) { console.error('[online] onClose', e); } }
    setTimeout(() => this._cleanup && this._cleanup(), 100);
  }
}

// ---------------------------------------------------------------- connecting two browsers once they agreed to play
class Connector {
  /** o: { role:'host'|'guest', mq, peer:{id,name}, c, go:{p,k,r,s,g,o}, guestPk (host only) } */
  constructor(o) { Object.assign(this, o); this.links = []; this.timers = []; this.done = false; this.peerObj = null; this.relay = null; this.rtcConn = null; this.helloAt = 0; }
  wait(ms, fn) { this.timers.push(setTimeout(fn, ms)); }
  run() {
    return new Promise((resolve, reject) => {
      this.resolve = resolve; this.reject = reject;
      (this.role === 'host' ? this._hostStart() : Promise.resolve().then(() => this._begin())).catch(e => this._fail(e && e.message || 'failed'));
    });
  }
  async _hostStart() {
    let pid = '';
    if (!debug.forceRelay) { try { const Peer = await getPeer(); pid = 'ksm1-' + rid(20); await this._openPeer(Peer, pid); } catch (e) { log('host peer failed', e && (e.type || e.message)); pid = ''; this._killPeer(); } }
    if (this.done) return;
    this.go.p = pid;
    if (pid) this.peerObj.on('connection', conn => {
      if (this.done || this.rtcConn || !conn.metadata || conn.metadata.tok !== this.go.k) { try { conn.close(); } catch (e) { /* ignore */ } return; }
      this.rtcConn = conn; const add = () => this._addLink(rtcLink(conn)); if (conn.open) add(); else conn.on('open', add);
    });
    let body;
    if (this.guestPk && canSeal()) body = await seal(this.go, this.guestPk); else body = { plain: this.go };
    const text = JSON.stringify({ v: 1, k: 'go', m: rid(12), c: this.c, from: { id: me.id, name: me.name }, ...body });
    const send = () => { if (!this.done) this.mq.publish(TP.inbox(this.peer.id), text, false); };
    send(); this.wait(1500, send); this.wait(3500, send);                       // same message id: the receiver keeps the first and drops the repeats
    this._begin();
  }
  _begin() {
    this.wait(TM.rtcWaitMs, () => this._startRelay());
    this.wait(TM.connectMs, () => this._fail('timed out'));
    if (!this.go.p || debug.forceRelay) { this._startRelay(); return; }
    if (this.role === 'guest') this._guestRtc();
  }
  _openPeer(Peer, id) {
    return new Promise((res, rej) => {
      const peer = this.peerObj = new Peer(id, { debug: 0, config: { iceServers: ICE } });
      const t = setTimeout(() => rej(new Error('the PeerJS signalling server did not answer')), 8000);
      peer.on('open', () => { clearTimeout(t); res(peer); });
      peer.on('error', e => { clearTimeout(t); rej(e); this._peerError(e); });
    });
  }
  _peerError(e) { log('peer error', e && e.type); }
  _killPeer() { try { this.peerObj && this.peerObj.destroy(); } catch (e) { /* ignore */ } this.peerObj = null; }
  _guestRtc() {
    getPeer().then(Peer => {
      if (this.done) return;
      const peer = this.peerObj = new Peer('ksm1-' + rid(20), { debug: 0, config: { iceServers: ICE } });
      let tries = 0;
      const dial = () => {
        if (this.done || this.rtcConn || tries++ > 6) return;
        let conn; try { conn = peer.connect(this.go.p, { reliable: true, serialization: 'json', metadata: { tok: this.go.k } }); } catch (e) { return; }
        conn.on('open', () => { if (this.done || this.rtcConn) { try { conn.close(); } catch (e) { /* ignore */ } return; } this.rtcConn = conn; this._addLink(rtcLink(conn)); });
      };
      peer.on('open', dial);
      peer.on('error', e => { log('guest peer error', e && e.type); if (e && e.type === 'peer-unavailable') this.wait(1000, dial); else if (e && ['network', 'server-error', 'socket-error', 'socket-closed', 'unavailable-id'].includes(e.type)) this._startRelay(); });
    }).catch(() => this._startRelay());
  }
  _startRelay() {
    if (this.done || this.relay) return;
    this.relay = relayLink(this.mq, this.go.r, this.role === 'host' ? 0 : 1);
    this._addLink(this.relay);
  }
  _addLink(link) {
    if (this.done) { try { link.close(); } catch (e) { /* ignore */ } return; }
    link.onFrame = f => this._frame(link, f);
    this.links.push(link);
    if (this.role === 'guest') { this.helloAt = Date.now(); try { link.send({ h: 5 }); } catch (e) { /* ignore */ } }
  }
  _frame(link, f) {
    if (this.done || !f || typeof f !== 'object') return;
    if (this.role === 'host' && f.h === 5) this._establish(link, null);
    else if (this.role === 'guest' && f.h === 7) this._establish(link, f);
  }
  _establish(link, f) {
    this.done = true; this.timers.forEach(clearTimeout);
    let delay;
    if (this.role === 'host') { delay = link.kind === 'webrtc' ? 4 : 10; try { link.send({ h: 7, d: delay }); link.flush(); } catch (e) { /* ignore */ } }
    else delay = Number.isInteger(f.d) && f.d >= 2 && f.d <= 30 ? f.d : 6;
    for (const l of this.links) if (l !== link) { try { l.close(); } catch (e) { /* ignore */ } }
    const rtt = this.role === 'guest' ? Date.now() - this.helloAt : 0;
    const session = new Session({ link, peer: this.peer, slot: this.role === 'host' ? 0 : 1, rtt, cleanup: () => { try { link.close(); } catch (e) { /* ignore */ } this._killPeer(); } });
    this.resolve({ session, delay, kind: link.kind });
  }
  _fail(why) {
    if (this.done) return; this.done = true; this.timers.forEach(clearTimeout);
    for (const l of this.links) { try { l.close(); } catch (e) { /* ignore */ } }
    this._killPeer(); this.reject(new Error(why));
  }
  abort() { this._fail('aborted'); }
}

// ---------------------------------------------------------------- the online object
const L = {};
const emit = (evt, d) => { for (const f of [...(L[evt] || [])]) { try { f(d); } catch (e) { console.error('[online] listener', evt, e); } } };
const S = { started: false, startAt: 0, status: 'off', mq: null, board: null, busy: false, game: 'lobby', search: null, out: null, inc: null, setup: null, lastOut: 0, lastT: 0, downSince: 0, beatT: 0, chT: 0, timers: [], sessions: new Set(), zombie: null, quickSkip: new Map(), seen: new SeenSet(), inAny: null, inChal: null, pres: null, errored: false };
const isBusy = () => !!(S.busy || S.setup || (S.inc && S.inc.state !== 'ask') || (S.out && S.out.state === 'accepted'));
const randU32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

function setStatus(st) {
  const n = S.mq ? S.mq.connected() : 0;
  if (st === online.status && n === online.brokers) return;
  online.status = st; online.brokers = n; S.status = st;
  emit('status', { status: st, brokers: n });
}
function evalStatus() {
  if (!S.started) { setStatus('off'); return; }
  const n = S.mq ? S.mq.connected() : 0, now = Date.now();
  if (n > 0) { S.downSince = 0; S.errored = false; setStatus('ready'); return; }
  if (!S.downSince) S.downSince = S.everReady ? now : S.startAt;
  const err = now - S.downSince > (S.everReady ? 12000 : 15000);
  setStatus(err ? 'error' : 'connecting');
  if (err && !S.errored) { S.errored = true; emit('error', 'Could not reach the lobby board (is this network blocking it?)'); }
}
function beat() {
  if (!S.started || !S.mq) return;
  S.lastT = Math.max(Date.now(), S.lastT + 1);
  S.mq.publish(TP.pres(me.id), JSON.stringify({ v: 1, id: me.id, n: me.name, ...(me.rec ? { r: me.rec } : {}), g: S.busy ? S.game : 'lobby', b: isBusy() ? 1 : 0, q: S.search ? S.search.game : '', t: S.lastT }), true);
}
function beatSoon() { if (S.beatT || !S.started) return; S.beatT = setTimeout(() => { S.beatT = 0; beat(); }, 120); }
function changed() { if (S.chT || !S.started) return; S.chT = setTimeout(() => { S.chT = 0; emit('players', online.players()); }, 150); }
function sendTo(id, o) { return S.mq ? S.mq.publish(TP.inbox(id), JSON.stringify({ v: 1, m: rid(12), from: { id: me.id, name: me.name }, ...o }), false) : 0; }

// ---- inbound
function onText(topic, text, retained) {
  if (!S.started && !relayHandlers.size) return;
  const now = Date.now();
  if (topic.startsWith(TP.presPrefix)) return onPresence(topic.slice(TP.presPrefix.length), text, retained, now);
  if (topic === TP.inbox(me.id)) return onInbox(text, now);
  const h = relayHandlers.get(topic); if (h) h(text);
}
function onPresence(id, text, retained, now) {
  if (!S.started || !ID_RE.test(id) || id === me.id) return;
  if (!S.pres.allow('*', now)) return;                                   // flood guard
  if (!text) { if (S.board.remove(id)) changed(); return; }              // the owner's last-will / goodbye
  const rec = parsePresence(text, id); if (!rec) return;
  let age = 0;
  if (retained) { age = rec.t ? Math.max(0, now - rec.t) : TM.retainedMaxAgeMs + 1; if (age > TM.retainedMaxAgeMs) return; }   // a dead player's leftover
  if (S.board.upsert(rec, now, age)) changed();
}
function onInbox(text, now) {
  if (!S.started) return;
  const m = parseInbox(text); if (!m || m.from.id === me.id) return;
  if (!S.seen.first(m.m)) return;                                        // the same message arrives once per broker
  if (!S.inAny.allow(m.from.id, now)) return;
  if (m.k === 'chal') return onChal(m, now);
  if (m.k === 'acc') return onAcc(m);
  if (m.k === 'dec') return onDec(m);
  if (m.k === 'can') return onCan(m);
  if (m.k === 'go') return onGo(m);
}
function onChal(m, now) {
  if (!S.inChal.allow(m.from.id, now)) return;                           // max 5 challenges per 10 s per sender
  if (S.status !== 'ready') return;
  const reply = why => sendTo(m.from.id, { k: 'dec', c: m.c, why });
  if (isBusy() || S.inc) return reply('busy');
  if (S.out && S.out.state === 'wait') {
    if (S.out.to.id !== m.from.id) return reply('busy');
    if (iKeepMyChallenge(me.id, m.from.id)) return reply('busy');       // we challenged each other at the same moment: the lower id stays the host
    finishOut('crossed', true);                                          // ... and I (higher id) drop mine and answer theirs
  }
  S.inc = { c: m.c, from: m.from, game: m.g, opts: m.o, state: 'ask', timer: 0, quick: m.q, kp: null };
  if (m.q) { if (S.search && S.search.game === m.g) { online.accept(m.c); return; } S.inc = null; return reply('declined'); }
  const inc = S.inc;
  inc.timer = setTimeout(() => { if (S.inc === inc && inc.state === 'ask') { S.inc = null; emit('cancelled', { id: inc.c }); beatSoon(); } }, TM.challengeTtlMs);
  emit('challenge', { id: m.c, from: m.from, game: m.g, opts: m.o });
}
function onAcc(m) {
  const o = S.out; if (!o || o.c !== m.c || o.to.id !== m.from.id || o.state !== 'wait') return;
  clearTimeout(o.timer); o.state = 'accepted'; o.res({ accepted: true });
  S.search = null;
  emit('connecting', { peer: o.to, game: o.game });
  const conn = S.setup = new Connector({ role: 'host', mq: S.mq, peer: o.to, c: o.c, guestPk: m.pk, go: { g: o.game, o: o.opts, s: randU32(), k: rid(24), r: rid(24), p: '' } });
  beat();
  runSetup(conn, o.to, 0, o.game, o.opts, conn.go.s);
}
function onDec(m) { const o = S.out; if (o && o.c === m.c && o.to.id === m.from.id && o.state === 'wait') finishOut(m.why, false); }
function onCan(m) {
  const i = S.inc; if (!i || i.c !== m.c || i.from.id !== m.from.id) return;
  clearTimeout(i.timer); S.inc = null; beatSoon();
  if (i.state === 'ask') emit('cancelled', { id: i.c }); else emit('error', i.from.name + ' cancelled');
}
async function onGo(m) {
  const i = S.inc; if (!i || i.c !== m.c || i.from.id !== m.from.id || i.state !== 'accepted') return;
  i.state = 'opening'; clearTimeout(i.timer);
  let g = null;
  if (m.ct) { if (i.kp) g = parseGo(await unseal(m, i.kp.priv)); }
  else if (m.plain && !i.kp) g = parseGo(m.plain);                       // a plain go is only believed when we offered no key (no WebCrypto here)
  if (S.inc !== i) return;
  if (!g || g.g !== i.game) { S.inc = null; beatSoon(); emit('error', 'Could not read the connection info from ' + i.from.name); return; }
  const conn = S.setup = new Connector({ role: 'guest', mq: S.mq, peer: i.from, c: i.c, go: g });
  beat();
  runSetup(conn, i.from, 1, g.g, g.o, g.s);
}
async function runSetup(conn, peer, slot, game, opts, seed) {
  try {
    const r = await conn.run();
    if (S.setup !== conn) { r.session.close(); return; }
    S.setup = null; S.out = null; S.inc = null; S.search = null; S.busy = true; S.game = game;
    S.sessions.add(r.session);
    r.session.onClose(() => { S.sessions.delete(r.session); if (S.zombie && ![...S.sessions].some(s => s.kind === 'relay')) { const z = S.zombie; S.zombie = null; z.close(); } });
    beat();
    if (!(L.start && L.start.size)) { r.session.close(); emit('error', 'Nothing is listening for matches'); return; }
    emit('start', { session: r.session, slot, game, seed, opts, peer: { id: peer.id, name: peer.name }, delay: r.delay, kind: r.kind });
  } catch (e) {
    if (S.setup === conn) S.setup = null;
    S.out = null; S.inc = null; beatSoon();
    if (S.started && !(e && e.message === 'aborted')) emit('error', 'Could not connect to ' + peer.name + ' (' + (e && e.message || 'failed') + ')');
  }
}

// ---- outbound
function finishOut(reason, sendCan) {
  const o = S.out; if (!o) return;
  clearTimeout(o.timer); S.out = null;
  if (sendCan) sendTo(o.to.id, { k: 'can', c: o.c });
  if (o.quick) S.quickSkip.set(o.to.id, Date.now() + 6000);
  o.res({ accepted: false, reason });
}
function sendChal(to, game, opts, quick) {
  return new Promise(res => {
    const c = rid(10), now = Date.now();
    S.lastOut = now;
    const o = S.out = { c, to: { id: to.id, name: to.name }, game, opts, quick, state: 'wait', res, timer: 0 };
    o.timer = setTimeout(() => { if (S.out === o) finishOut('timeout', true); }, TM.challengeTtlMs + TM.challengeGraceMs);
    if (!sendTo(to.id, { k: 'chal', c, g: game, o: opts, q: quick ? 1 : 0 })) finishOut('offline', false);
  });
}
function cancelSearch(silent) { if (!S.search) return; S.search = null; if (!silent) beatSoon(); }
function scan() {
  const s = S.search; if (!s || !S.started || S.status !== 'ready' || !S.board) return;
  if (isBusy() || S.out || S.inc || S.setup) return;
  const now = Date.now();
  if (now - S.lastOut < TM.challengeGapMs) return;
  const plan = quickPlan(me.id, s.game, S.board.list(now, me.id));
  if (plan.role !== 'host' || (S.quickSkip.get(plan.target) || 0) > now) return;
  const p = S.board.get(plan.target, now); if (!p) return;
  sendChal(p, s.game, s.opts, true);
}
function maybeCloseZombie() { if (S.zombie && ![...S.sessions].some(s => s.kind === 'relay')) { const z = S.zombie; S.zombie = null; z.close(); } }
function onHide() {
  if (S.mq) S.mq.publish(TP.pres(me.id), '', true);
  for (const s of [...S.sessions]) s.close();
}

export const online = {
  me,
  status: 'off', brokers: 0,
  debug,
  board: BOARD,
  /** switch to a private board (a friend link). Only while not started. Returns the normalised code, or null if refused. '' = the public board. */
  useBoard(b) { if (S.started) return null; const c = normBoard(b); TP = topics(c); online.board = c; return c; },
  setName(n) { const c = cleanName(n); if (c) { me.name = c; try { localStorage.setItem(NAME_KEY, c); } catch (e) { /* ignore */ } beatSoon(); } return me.name; },
  /** my online record, shown beside my name in everybody's lobby (display only; both numbers whole, 0..99999). -> 'W-L' */
  setRecord(w, l) { const n = v => Math.max(0, Math.min(99999, Math.floor(Number(v) || 0))); const r = n(w) + '-' + n(l); if (r !== me.rec) { me.rec = r; beatSoon(); } return me.rec; },
  /** join the board. Idempotent. Returns a promise for the first settled status ('ready' | 'error'). */
  start() {
    if (S.started) return Promise.resolve(online.status);
    S.started = true; S.startAt = Date.now(); S.downSince = 0; S.errored = false; S.everReady = false;
    S.board = new Board(); S.seen = new SeenSet(); S.quickSkip.clear();
    S.inAny = new RateLimiter(TM.inAnyMax, TM.inAnyWindowMs); S.inChal = new RateLimiter(TM.inChalMax, TM.inChalWindowMs); S.pres = new RateLimiter(TM.presMax, TM.presWindowMs);
    const mq = S.mq = new Mq({
      onText,
      onChange: up => { if (mq !== S.mq) return; if (up) { S.everReady = true; beat(); } evalStatus(); },
    });
    mq.subscribe(TP.presPrefix + '+'); mq.subscribe(TP.inbox(me.id));
    setStatus('connecting');
    mq.open(TP.pres(me.id)).catch(e => { log('mqtt load failed', e); S.errored = true; setStatus('error'); emit('error', 'Could not load the lobby library (offline?)'); });
    S.timers = [setInterval(beat, TM.beatMs), setInterval(() => { evalStatus(); if (S.board && S.board.prune(Date.now())) changed(); scan(); }, 1000)];
    getPeer().catch(() => { /* preload only; it is retried when a match needs it */ });
    addEventListener('pagehide', onHide);
    return new Promise(res => { const off = online.on('status', e => { if (e.status === 'ready' || e.status === 'error' || e.status === 'off') { off(); res(e.status); } }); });
  },
  /** leave the board; withdraws an open challenge / search; a match in progress is NOT touched */
  stop() {
    if (!S.started) return;
    S.started = false;
    cancelSearch(true);
    if (S.out) { const o = S.out; if (o.state === 'wait') { finishOut('cancelled', true); } else { clearTimeout(o.timer); S.out = null; } }
    if (S.inc) { const i = S.inc; clearTimeout(i.timer); if (i.state === 'ask') sendTo(i.from.id, { k: 'dec', c: i.c, why: 'declined' }); S.inc = null; }
    if (S.setup) { const s = S.setup; S.setup = null; s.abort(); }
    S.timers.forEach(clearInterval); S.timers = []; clearTimeout(S.beatT); clearTimeout(S.chT); S.beatT = S.chT = 0;
    removeEventListener('pagehide', onHide);
    const mq = S.mq; S.mq = null; S.board = null;
    if (mq) { mq.publish(TP.pres(me.id), '', true); if ([...S.sessions].some(s => s.kind === 'relay')) S.zombie = mq; else setTimeout(() => mq.close(), 300); }
    S.downSince = 0; online.status = 'off'; online.brokers = 0; S.status = 'off';
    emit('status', { status: 'off', brokers: 0 }); emit('players', []);
  },
  players() { return S.board ? S.board.list(Date.now(), me.id).map(p => ({ id: p.id, name: p.name, record: p.rec || '', game: p.game, busy: p.busy || p.game !== 'lobby', since: p.since, searching: p.q || null })) : []; },
  /** true while in a match (others see 'in a match' and cannot challenge). game: which match it is. */
  setBusy(b, game) { S.busy = !!b; S.game = b ? (GAMES.includes(game) ? game : (S.game !== 'lobby' ? S.game : 'lobby')) : 'lobby'; beat(); },
  on(evt, fn) { (L[evt] || (L[evt] = new Set())).add(fn); return () => L[evt].delete(fn); },
  /** ask a player to play. Resolves when they answer: { accepted:true } (then 'start' follows) or { accepted:false, reason: 'declined'|'busy'|'timeout'|'cooldown'|'pending'|'gone'|'offline'|'game'|'cancelled' } */
  challenge(playerId, game, opts) {
    if (!S.started || S.status !== 'ready') return Promise.resolve({ accepted: false, reason: 'offline' });
    if (!GAMES.includes(game)) return Promise.resolve({ accepted: false, reason: 'game' });
    if (isBusy() || S.inc) return Promise.resolve({ accepted: false, reason: 'busy' });
    if (S.out) return Promise.resolve({ accepted: false, reason: 'pending' });
    const now = Date.now();
    if (now - S.lastOut < TM.challengeGapMs) return Promise.resolve({ accepted: false, reason: 'cooldown' });
    const p = S.board.get(playerId, now);
    if (!p) return Promise.resolve({ accepted: false, reason: 'gone' });
    if (p.busy || p.game !== 'lobby') return Promise.resolve({ accepted: false, reason: 'busy' });
    cancelSearch(false);
    return sendChal(p, game, cleanOpts(opts), false);
  },
  /** withdraw my open challenge (extra, not in the first spec). true if there was one. */
  cancelChallenge() { if (S.out && S.out.state === 'wait') { finishOut('cancelled', true); return true; } return false; },
  async accept(id) {
    const inc = S.inc; if (!inc || inc.c !== id || inc.state !== 'ask') return false;
    clearTimeout(inc.timer); inc.state = 'accepting'; cancelSearch(true);
    if (canSeal()) { try { inc.kp = await newKeyPair(); } catch (e) { inc.kp = null; } }
    if (S.inc !== inc) return false;                                     // withdrawn / stopped while the key was made
    inc.state = 'accepted';
    sendTo(inc.from.id, { k: 'acc', c: inc.c, pk: inc.kp ? inc.kp.pub : '' });
    inc.timer = setTimeout(() => { if (S.inc === inc) { S.inc = null; beatSoon(); emit('error', inc.from.name + ' did not finish connecting'); } }, TM.goWaitMs);
    emit('connecting', { peer: inc.from, game: inc.game });
    beat();
    return true;
  },
  decline(id) { const i = S.inc; if (!i || i.c !== id || i.state !== 'ask') return false; clearTimeout(i.timer); S.inc = null; sendTo(i.from.id, { k: 'dec', c: i.c, why: 'declined' }); return true; },
  /** quick match: pairs with another player searching for the same game (the lower id hosts). Fires 'start' on both. */
  findMatch(game, opts) {
    if (!S.started || !GAMES.includes(game) || isBusy()) return { cancel() {}, game, active: false };
    const s = S.search = { game, opts: cleanOpts(opts), at: Date.now() };
    beatSoon();
    return { game, get active() { return S.search === s; }, cancel() { if (S.search === s) cancelSearch(false); } };
  },
};
if (typeof window !== 'undefined') window.bysOnline = online;
export default online;
online.debug = () => ({ started: S.started, status: S.status, brokers: S.mq ? S.mq.connected() : 0, brokerList: S.mq ? S.mq.cl.map(s => ({ url: s.b.url, connected: !!s.c.connected, fails: s.fails, err: s.err || '', errAt: s.errAt || 0, okAt: s.okAt || 0 })) : [], busy: S.busy, game: S.game, search: S.search ? { game: S.search.game } : null, hasOut: !!S.out, hasInc: !!S.inc, sessions: [...S.sessions].map(s => s.kind), errored: S.errored, downSince: S.downSince, boardCount: S.board ? S.board.list(Date.now(), me.id).length : 0 });
