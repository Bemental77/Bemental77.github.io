// lockstep.js — frame-locked input exchange between two machines (the same model Pokemon Arena uses: every browser runs the SAME deterministic game,
// only the players' inputs cross the wire, a missing input STALLS the game and is never guessed, and a state-hash mismatch is reported).
//
// A `session` is any object with:  send(obj)   onMessage(fn) -> unsubscribe   onClose(fn) -> unsubscribe   close()   (online.js makes real ones; Lockstep.loopback() makes a test pair)
//
// USE (per simulation frame f, both machines run the same loop):
//     net.submit(f, myInputInt);              // my input for THIS frame; it is applied `delay` frames later on both machines (so it never waits for the network)
//     const ins = net.get(f);                 // [slot0Int, slot1Int] for frame f, or null when the other player's input has not arrived yet
//     if (!ins) { /* STALL: do not step, draw "waiting for player..." after net.stalledMs() > 400 */ } else { step(ins); }
//     every N frames:  net.reportHash(f, stateHashInt)   -> if both differ, net.desync = { frame, mine, theirs } and net.onDesync fires
// Inputs are plain non-negative integers (< 2^53) that the game defines (bit flags, packed sticks...). Frames 0..delay-1 are pre-filled with 0 for everyone.
export class Lockstep {
  constructor(session, { localSlot = 0, slots = 2, delay = 4, redundancy = 8 } = {}) {
    this.session = session; this.local = localSlot | 0; this.slots = slots; this.delay = delay; this.redundancy = redundancy;
    this.inputs = new Map();             // frame -> array(slots) of int | undefined
    this.mine = new Map();               // frame -> my int (kept for resend)
    this.myHashes = new Map(); this.theirHashes = new Map();
    this.desync = null; this.peerLeft = false; this.closed = false;
    this.onDesync = null; this.onPeerLeft = null; this._onMessage = null; this._backlog = [];   // onMessage: non-lockstep messages from the peer (chat, pause request...)
    this._stallSince = 0; this._lastNeed = 0; this._maxFrame = -1; this.lastRecvAt = Date.now();
    for (let f = 0; f < delay; f++) this.inputs.set(f, new Array(slots).fill(0));
    this._offMsg = session.onMessage(m => this._on(m));
    this._offClose = session.onClose(() => { this.peerLeft = true; if (this.onPeerLeft) this.onPeerLeft(); });
  }
  _slotArr(f) { let a = this.inputs.get(f); if (!a) { a = new Array(this.slots).fill(undefined); this.inputs.set(f, a); } return a; }
  submit(frame, value) {
    if (this.closed) return;
    const f = frame + this.delay, v = value >>> 0 === value ? value : Math.max(0, Math.floor(value) || 0);
    if (this.mine.has(f)) return;                                     // one submit per frame
    this._slotArr(f)[this.local] = v; this.mine.set(f, v);
    this._sendRecent(f);
    if (this.mine.size > 400) for (const k of this.mine.keys()) { if (k < f - 300) this.mine.delete(k); else break; }
    if (this.inputs.size > 600) for (const k of this.inputs.keys()) { if (k < frame - 300) this.inputs.delete(k); else break; }
  }
  _sendRecent(upTo) {
    const list = [];
    for (let f = Math.max(this.delay, upTo - this.redundancy + 1); f <= upTo; f++) if (this.mine.has(f)) list.push([f, this.mine.get(f)]);
    try { this.session.send({ t: 'in', s: this.local, l: list }); } catch (e) { /* closed */ }
  }
  get(frame) {
    const a = this.inputs.get(frame);
    if (a) {
      let ok = true; for (let i = 0; i < this.slots; i++) if (a[i] === undefined) { ok = false; break; }
      if (ok) { this._stallSince = 0; return a; }
    }
    const now = Date.now();
    if (!this._stallSince) this._stallSince = now;
    if (now - this._lastNeed > 250 && now - this._stallSince > 120) { this._lastNeed = now; try { this.session.send({ t: 'need', f: frame, s: this.local }); } catch (e) { /* closed */ } }
    return null;
  }
  stalledMs() { return this._stallSince ? Date.now() - this._stallSince : 0; }
  reportHash(frame, h) {
    this.myHashes.set(frame, h >>> 0);
    try { this.session.send({ t: 'hash', f: frame, h: h >>> 0 }); } catch (e) { /* closed */ }
    this._cmp(frame);
    if (this.myHashes.size > 40) for (const k of this.myHashes.keys()) { this.myHashes.delete(k); this.theirHashes.delete(k); if (this.myHashes.size <= 20) break; }
  }
  _cmp(f) {
    if (this.desync || !this.myHashes.has(f) || !this.theirHashes.has(f)) return;
    if (this.myHashes.get(f) !== this.theirHashes.get(f)) { this.desync = { frame: f, mine: this.myHashes.get(f), theirs: this.theirHashes.get(f) }; if (this.onDesync) this.onDesync(this.desync); }
  }
  /** send a non-lockstep message to the peer (anything JSON; its `t` must not be in/need/hash) */
  sendMsg(obj) { try { this.session.send(obj); } catch (e) { /* closed */ } }
  _on(m) {
    if (!m || typeof m !== 'object') return;
    this.lastRecvAt = Date.now();
    if (m.t === 'in' && Array.isArray(m.l)) {
      const s = m.s | 0; if (s < 0 || s >= this.slots || s === this.local) return;
      for (const p of m.l) {
        if (!Array.isArray(p)) continue; const f = p[0] | 0, v = Number(p[1]);
        if (f < 0 || !isFinite(v) || v < 0) continue;
        const a = this._slotArr(f); if (a[s] === undefined) a[s] = v;
        if (f > this._maxFrame) this._maxFrame = f;
      }
    } else if (m.t === 'need') {
      const f = m.f | 0; if (this.mine.size) { const hi = Math.max(...this.mine.keys()); this._sendRecent(Math.min(hi, f + this.redundancy + 4)); }
    } else if (m.t === 'hash') { this.theirHashes.set(m.f | 0, m.h >>> 0); this._cmp(m.f | 0); }
    else if (this._onMessage) this._onMessage(m);
    else if (this._backlog.length < 50) this._backlog.push(m);       // arrived before any screen listened: replayed when onMessage is set
  }
  get onMessage() { return this._onMessage; }
  set onMessage(fn) { this._onMessage = fn; if (fn && this._backlog.length) { const q = this._backlog; this._backlog = []; for (const m of q) { try { fn(m); } catch (e) { console.error(e); } } } }
  close() { this.closed = true; try { this._offMsg && this._offMsg(); this._offClose && this._offClose(); } catch (e) { /* ignore */ } try { this.session.close(); } catch (e) { /* ignore */ } }

  /** a connected pair of in-memory sessions, for tests: { a, b }. opts: { latencyMs, dropRate } (messages are delivered asynchronously) */
  static loopback(opts = {}) {
    const mk = () => { const o = { _m: [], _c: [], peer: null, closed: false,
      send(x) { if (o.closed) throw new Error('closed'); const p = o.peer; if (!p || p.closed) return; if (opts.dropRate && Math.random() < opts.dropRate) return; const msg = JSON.parse(JSON.stringify(x)); setTimeout(() => { for (const f of p._m.slice()) f(msg); }, opts.latencyMs || 0); },
      onMessage(f) { o._m.push(f); return () => { o._m = o._m.filter(x => x !== f); }; },
      onClose(f) { o._c.push(f); return () => { o._c = o._c.filter(x => x !== f); }; },
      close() { if (o.closed) return; o.closed = true; const p = o.peer; if (p && !p.closed) { p.closed = true; setTimeout(() => { for (const f of p._c.slice()) f(); }, 0); } } }; return o; };
    const a = mk(), b = mk(); a.peer = b; b.peer = a; return { a, b };
  }
}
export default Lockstep;
