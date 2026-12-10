// smashnet.js - online Smash plumbing, shared by menus/onlinesmash.js (setup screen), menus/battle.js (the match loop) and the node
// determinism tests. NO DOM at import time: everything here runs in plain node.
//
// HOW ONLINE SMASH WORKS (lockstep, same model as lockstep.js): both browsers run the SAME deterministic engine/battle.js simulation from the
// same cfg + seed. Only each player's controller state crosses the wire, packed into ONE integer per tick (encodeInput). A tick is only
// simulated when both players' integers for it are known (a missing one stalls the sim, it is never guessed); every 30 ticks both machines
// compare battle.hash() and a mismatch ends the match as "Out of sync".
//
//   encodeInput(state) -> int < 2^38      decodeInput(int) -> the controller shape the engine reads (start is never sent)
//   NetStepper             one simulation tick per tryStep(): submit my int, wait for both, step, report the hash
//   SessionLink            wraps the raw session: lockstep traffic (in/need/hash) is tagged with a match counter, everything else goes to onMessage
//   buildOnlineConfig(...) the identical engine config on both machines (players[0] = host on slot 0, players[1] = guest on slot 1)
import { Lockstep } from './lockstep.js';

export const HASH_EVERY = 30;          // ticks between state-hash comparisons
export const NET_CTRL = 'net';         // controller id of the remote player
export const END_GRACE = 60;           // ticks the finished battle keeps stepping before the results (same as the offline loop)

// ---------------------------------------------------------------------------------------------------------------- input codec
// layout: bits 0..5 = atk spc jump shield grab taunt; then four 8-bit sticks x, y, cx, cy stored as round(v*127)+127 (0..254).
const BIT = { atk: 1, spc: 2, jump: 4, shield: 8, grab: 16, taunt: 32 };
const BTNS = ['atk', 'spc', 'jump', 'shield', 'grab', 'taunt'];
const Q = 127;
const qstick = (v) => { v = +v || 0; if (v > 1) v = 1; else if (v < -1) v = -1; return Math.round(v * Q) + Q; };

/** controller state (input.js shape: x/y/cx/cy -1..1 with y DOWN +1, buttons as booleans) -> one non-negative integer */
export function encodeInput(st) {
  const i = st || {};
  let x = +i.x || 0, y = +i.y || 0;
  // same fallback the engine uses for pads that only fill left/right/up/down
  if (!x && !y && (i.left || i.right || i.up || i.down)) { x = (i.right ? 1 : 0) - (i.left ? 1 : 0); y = (i.down ? 1 : 0) - (i.up ? 1 : 0); }
  let bits = 0;
  for (const b of BTNS) if (i[b]) bits |= BIT[b];
  return bits + 64 * (qstick(x) + 256 * (qstick(y) + 256 * (qstick(+i.cx || 0) + 256 * qstick(+i.cy || 0))));
}
/** the integer -> the controller state both machines feed to battle.step (always a fresh object; start is false) */
export function decodeInput(n) {
  n = Math.floor(+n); if (!(n >= 0) || n >= 274877906944) n = 0;          // 2^38; garbage -> neutral (identical on both machines)
  const bits = n % 64; let r = (n - bits) / 64;
  const qx = r % 256; r = (r - qx) / 256; const qy = r % 256; r = (r - qy) / 256; const qcx = r % 256; r = (r - qcx) / 256; const qcy = r % 256;
  const d = (q) => { q = q > 254 ? 254 : q; return (q - Q) / Q; };
  return { x: d(qx), y: d(qy), cx: d(qcx), cy: d(qcy), atk: !!(bits & 1), spc: !!(bits & 2), jump: !!(bits & 4), shield: !!(bits & 8), grab: !!(bits & 16), taunt: !!(bits & 32), start: false };
}
/** what the simulation will actually see for a hardware state (local player's own input goes through this too) */
export function quantise(st) { return decodeInput(encodeInput(st)); }

// ---------------------------------------------------------------------------------------------------------------- the stepper
/** Drives one Battle from a Lockstep. Both machines run the same code; `readLocal()` must return the local controller state (input.js shape).
 *  tryStep() -> 'stepped' | 'stalled' | 'done'.  `frame` counts simulated ticks of THIS match (= the Lockstep frame number: every match gets its own Lockstep, see SessionLink.makeLockstep). */
export class NetStepper {
  constructor({ battle, net, localSlot, readLocal, hashEvery = HASH_EVERY, onHash = null }) {
    this.battle = battle; this.net = net; this.localSlot = localSlot | 0; this.readLocal = readLocal; this.hashEvery = hashEvery; this.onHash = onHash;
    this.frame = 0; this._sub = -1; this.ended = false; this.endFrame = -1; this.lastHash = 0; this.hashes = 0;
  }
  get done() { return this.ended && this.frame - this.endFrame >= END_GRACE; }
  tryStep() {
    if (this.done) return 'done';
    const f = this.frame, net = this.net, b = this.battle;
    if (this._sub !== this.frame) { this._sub = this.frame; let st = null; try { st = this.readLocal(); } catch (e) { st = null; } net.submit(f, encodeInput(st)); }
    const ins = net.get(f);
    if (!ins) return 'stalled';
    b.step(b.fighters.map((fi) => decodeInput(ins[fi.slot])));
    this.frame++;
    if (b.state === 'ended' && !this.ended) { this.ended = true; this.endFrame = this.frame; }
    if (this.frame % this.hashEvery === 0) { this.lastHash = b.hash(); this.hashes++; net.reportHash(this.frame, this.lastHash); if (this.onHash) this.onHash(this.frame, this.lastHash); }
    return this.done ? 'done' : 'stepped';
  }
}

// ---------------------------------------------------------------------------------------------------------------- the session link
/** Wraps the raw session { send, onMessage, onClose, close }. Lockstep traffic (t: in / need / hash) is tagged with the match counter `mid`
 *  (so a late packet of a finished match can never leak into the rematch) and handed to the Lockstep; every other message goes to onMessage handlers. */
export class SessionLink {
  constructor(session) {
    this.s = session; this.closed = false; this.mid = -1; this.lsFn = null; this.buf = [];
    this.msg = new Set(); this.cls = new Set();
    this._offM = session.onMessage((m) => this._in(m));
    this._offC = session.onClose(() => this._closed());
  }
  _in(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'in' || m.t === 'need' || m.t === 'hash') {
      const mid = m.mid | 0;
      if (this.lsFn && mid === this.mid) { this.lsFn(m); return; }
      if (mid >= this.mid) { this.buf.push(m); if (this.buf.length > 800) this.buf.shift(); }     // future match (the peer started first) or not attached yet
      return;
    }
    for (const f of [...this.msg]) { try { f(m); } catch (e) { console.error('[smashnet]', e); } }
  }
  _closed() { if (this.closed) return; this.closed = true; for (const f of [...this.cls]) { try { f(); } catch (e) { console.error('[smashnet]', e); } } }
  send(m) { if (this.closed) return; try { this.s.send(m); } catch (e) { /* closed */ } }
  onMessage(f) { this.msg.add(f); return () => this.msg.delete(f); }
  onClose(f) { this.cls.add(f); if (this.closed) setTimeout(f, 0); return () => this.cls.delete(f); }
  close() { this.closed = true; try { this._offM && this._offM(); } catch (e) { /* ignore */ } try { this.s.close(); } catch (e) { /* ignore */ } }
  /** stop listening without closing the session (opts.keepSession) */
  detach() { this.closed = true; try { this._offM && this._offM(); } catch (e) { /* ignore */ } try { this._offC && this._offC(); } catch (e) { /* ignore */ } }
  /** a Lockstep for match number `mid` (0,1,2.. agreed by both machines) */
  makeLockstep(mid, { localSlot, delay = 4, slots = 2, redundancy = 8 }) {
    const me = this;
    me.mid = mid | 0; me.lsFn = null;
    me.buf = me.buf.filter((m) => (m.mid | 0) >= me.mid);
    const lsSession = {
      send(m) { me.send({ ...m, mid: me.mid }); },
      onMessage(fn) {
        me.lsFn = fn;
        const q = me.buf; me.buf = [];
        for (const m of q) { if ((m.mid | 0) === me.mid) fn(m); else me.buf.push(m); }
        return () => { if (me.lsFn === fn) me.lsFn = null; };
      },
      onClose(fn) { me.cls.add(fn); if (me.closed) setTimeout(fn, 0); return () => me.cls.delete(fn); },
      close() { /* the link owns the real session; Lockstep.close() must not end the whole online session */ },
    };
    return new Lockstep(lsSession, { localSlot, slots, delay, redundancy });
  }
}

// ---------------------------------------------------------------------------------------------------------------- config
/** one-way latency (ms) -> input delay in ticks: enough that the opponent's input has usually arrived when it is needed */
export function chooseDelay(rttMs) {
  const one = Math.max(0, (+rttMs || 0) / 2);
  return Math.max(3, Math.min(10, Math.ceil(one / (1000 / 60)) + 2));
}

/** The engine config. Built from the SAME data on both machines (host's cfg message), only `localSlot` and the local controller differ.
 *  host / guest: { kidId, colorSet, name, tapJump }.  stage: an engine Stage object (stagedata.js).  Extra keys: net (Lockstep), link, online. */
export function buildOnlineConfig({ host, guest, stage, stocks = 3, time = null, seed = 1, localSlot = 0, localCtrl = 'kb0', net = null, link = null, online = null }) {
  const mk = (p, slot) => ({ slot, kidId: p.kidId, colorSet: p.colorSet | 0, controller: slot === localSlot ? localCtrl : NET_CTRL, cpuLevel: 5, team: null, name: p.name || ('P' + (slot + 1)), tapJump: !!p.tapJump, profileId: null });
  return {
    players: [mk(host, 0), mk(guest, 1)], stage, stocks: stocks | 0, time: time || null, items: false, seed: seed | 0,
    noStats: true, startedAt: Date.now(), net, link, localSlot, online,
  };
}

/** A fixed list of stage ids is not needed: the host sends the id, both resolve it through engine/stagedata.js getStage(). */
export function describeResult(results, players) {
  const rows = (results || []).slice().sort((a, b) => (a.placement || 9) - (b.placement || 9) || a.slot - b.slot);
  const w = rows[0];
  const tie = rows.length > 1 && rows[1].placement === 1;
  return { rows, winnerSlot: w && !tie ? w.slot : null, tie, winnerName: w && !tie ? ((players || []).find((p) => p.slot === w.slot) || {}).name : null };
}
