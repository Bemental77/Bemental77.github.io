// online-core.js -- the PURE parts of the online lobby (no DOM, no timers, no network): sanitising, shape checks of everything read from the
// public brokers, rate limiting, the notice board with stale expiry, the quick-match tie-break, the reliable ordered link used by the MQTT relay
// fallback, and the sealing (ECDH P-256 + AES-GCM) of the connection info. online.js wires these to MQTT / PeerJS; test/ol_unit.mjs runs them in Node.
//
// EVERYTHING read from the network here is untrusted input from strangers: every parser returns null on anything that is not exactly the
// expected shape, every string is cut to a fixed length and reduced to safe characters, and callers must render with textContent only.

export const NS = 'kidsmash1';                         // neutral topic namespace: no names, no domains
export const GAMES = Object.freeze(['football', 'smash']);
export const ID_RE = /^[a-z0-9]{8}$/;                  // a player id (random, per tab)
export const TOK_RE = /^[a-z0-9]{8,32}$/;              // challenge ids, message ids, session tokens
export const PK_RE = /^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/;     // P-256 public key as x.y (base64url)
const IV_RE = /^[A-Za-z0-9_-]{16}$/, CT_RE = /^[A-Za-z0-9_-]{16,1400}$/;
export const TM = Object.freeze({
  beatMs: 10000,              // presence heartbeat
  staleMs: 35000,             // a player not heard from this long is off the board
  retainedMaxAgeMs: 25000,    // a RETAINED presence older than this (by the sender's clock) is a dead player's leftover
  challengeTtlMs: 25000,      // the dialog on the target's side
  challengeGraceMs: 3000,     // the challenger waits this much longer, so an accept sent at 24.9 s still counts
  challengeGapMs: 3000,       // max 1 outgoing challenge per this
  inChalMax: 5, inChalWindowMs: 10000,       // ignore more than 5 inbound challenges per 10 s per sender
  inAnyMax: 30, inAnyWindowMs: 10000,        // ... and more than 30 messages of any kind
  presMax: 400, presWindowMs: 10000,         // global flood guard on presence messages
  maxPlayers: 200,
  goWaitMs: 20000,            // an accepter waits this long for the host's connection info
  rtcWaitMs: 12000,           // WebRTC gets this long to open before the MQTT relay is started
  connectMs: 40000,           // whole connection attempt
  deadMs: 8000,               // no message from the peer for this long = the session is closed
  hbMs: 2000,                 // session heartbeat
});

// ---------------------------------------------------------------- sanitising
/** display name: letters / digits / space / _ - (any script), single spaces, trimmed, at most 16 characters. '' if nothing is left. */
export function cleanName(s) {
  let t = String(s == null ? '' : s).replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ {2,}/g, ' ').trim();
  t = Array.from(t).slice(0, 16).join('').trim();
  return t;
}
const scalar = v => typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9) || (typeof v === 'string' && v.length <= 24 && /^[A-Za-z0-9 _.:-]*$/.test(v));
/** challenge options: a flat object of up to 8 keys; values are numbers / booleans / short strings, or an array of up to 16 of those. At most 600 chars of JSON. Anything else is dropped. */
export function cleanOpts(o) {
  const out = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  let n = 0;
  for (const k of Object.keys(o)) {
    if (n >= 8) break;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,15}$/.test(k)) continue;
    const v = o[k];
    if (scalar(v)) { out[k] = v; n++; }
    else if (Array.isArray(v) && v.length <= 16 && v.every(scalar)) { out[k] = v.slice(); n++; }
  }
  return JSON.stringify(out).length <= 600 ? out : {};
}
const cleanFrom = f => (f && typeof f === 'object' && ID_RE.test(f.id) && cleanName(f.name)) ? { id: f.id, name: cleanName(f.name) } : null;

// ---------------------------------------------------------------- topics
export function topics(board) {
  const b = board ? '-' + String(board).replace(/[^a-z0-9]/g, '').slice(0, 12) : '';
  const presPrefix = NS + '/lobby/v1' + b + '/p/';
  return { presPrefix, pres: id => presPrefix + id, inbox: id => NS + '/inbox/' + id, relay: sid => NS + '/rel/' + sid };
}

// ---------------------------------------------------------------- the board (presence heartbeats)
/** the online record a player shows beside the name: 'W-L' (two whole numbers, at most 5 digits each) or '' (untrusted: display only) */
export const RECORD_RE = /^\d{1,5}-\d{1,5}$/;
export const cleanRecord = v => (typeof v === 'string' && RECORD_RE.test(v) ? v : '');
/** one presence heartbeat -> { id, name, game, busy, q, t, rec } or null. The id inside must equal the id in the topic. */
export function parsePresence(text, topicId) {
  if (typeof text !== 'string' || text.length > 400) return null;
  let d; try { d = JSON.parse(text); } catch (e) { return null; }
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.v !== 1) return null;
  if (typeof d.id !== 'string' || !ID_RE.test(d.id) || d.id !== topicId) return null;
  const name = cleanName(d.n); if (!name) return null;
  return { id: d.id, name, rec: cleanRecord(d.r), game: GAMES.includes(d.g) ? d.g : 'lobby', busy: d.b === 1, q: GAMES.includes(d.q) ? d.q : '', t: Number.isFinite(d.t) && d.t > 0 && d.t < 4e12 ? d.t : 0 };
}
export class Board {
  constructor({ staleMs = TM.staleMs, max = TM.maxPlayers } = {}) { this.staleMs = staleMs; this.max = max; this.m = new Map(); }
  /** rec from parsePresence. ageMs: how old a retained message already is. -> true if the visible list changed */
  upsert(rec, now, ageMs = 0) {
    const old = this.m.get(rec.id);
    let t = rec.t; if (t > now + 300000) t = 0;                                  // a sender claiming to be 5 minutes in the future gets no say in ordering
    if (old && t && old.t && t <= old.t) return false;                           // a duplicate (same message from another broker) or an older one
    const seen = now - Math.max(0, Math.min(ageMs, this.staleMs));
    const e = { id: rec.id, name: rec.name, rec: rec.rec || '', game: rec.game, busy: rec.busy, q: rec.q, t, seen, since: old ? old.since : now };
    const changed = !old || old.name !== e.name || old.game !== e.game || old.busy !== e.busy || old.q !== e.q || old.rec !== e.rec;
    this.m.set(rec.id, e);
    if (!old && this.m.size > this.max) { let ok = null, os = Infinity; for (const [k, v] of this.m) if (v.seen < os) { os = v.seen; ok = k; } if (ok) this.m.delete(ok); }
    return changed;
  }
  remove(id) { return this.m.delete(id); }
  prune(now) { let ch = false; for (const [k, v] of this.m) if (now - v.seen > this.staleMs) { this.m.delete(k); ch = true; } return ch; }
  get(id, now) { const v = this.m.get(id); return v && now - v.seen <= this.staleMs ? v : null; }
  /** the others on the board, fresh ones only, never including selfId */
  list(now, selfId) {
    const out = [];
    for (const v of this.m.values()) if (v.id !== selfId && now - v.seen <= this.staleMs) out.push({ id: v.id, name: v.name, rec: v.rec || '', game: v.game, busy: v.busy, q: v.q, since: v.since });
    out.sort((a, b) => (a.busy - b.busy) || (a.since - b.since) || (a.id < b.id ? -1 : 1));
    return out;
  }
}

// ---------------------------------------------------------------- directed messages (inbox)
export const KINDS = Object.freeze(['chal', 'acc', 'dec', 'can', 'go']);
export const DEC_WHY = Object.freeze(['declined', 'busy', 'game']);
/** one inbox message -> normalised object or null. chal: g, o, q | acc: pk | dec: why | can | go: sealed { pk, iv, ct } or plain { p } */
export function parseInbox(text) {
  if (typeof text !== 'string' || text.length > 3000) return null;
  let d; try { d = JSON.parse(text); } catch (e) { return null; }
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.v !== 1) return null;
  if (!KINDS.includes(d.k) || typeof d.m !== 'string' || !TOK_RE.test(d.m) || typeof d.c !== 'string' || !TOK_RE.test(d.c)) return null;
  const from = cleanFrom(d.from); if (!from) return null;
  const r = { k: d.k, m: d.m, c: d.c, from };
  if (d.k === 'chal') { if (!GAMES.includes(d.g)) return null; r.g = d.g; r.o = cleanOpts(d.o); r.q = d.q === 1; }
  else if (d.k === 'acc') { r.pk = typeof d.pk === 'string' && PK_RE.test(d.pk) ? d.pk : ''; }
  else if (d.k === 'dec') { r.why = DEC_WHY.includes(d.why) ? d.why : 'declined'; }
  else if (d.k === 'go') {
    if (d.ct !== undefined) {
      if (typeof d.pk !== 'string' || !PK_RE.test(d.pk) || typeof d.iv !== 'string' || !IV_RE.test(d.iv) || typeof d.ct !== 'string' || !CT_RE.test(d.ct)) return null;
      r.pk = d.pk; r.iv = d.iv; r.ct = d.ct;
    } else r.plain = d.plain;                                                   // validated by parseGo
  }
  return r;
}
/** the connection info inside a go message (sealed or plain), once opened -> { p, k, r, s, g, o } or null */
export function parseGo(x) {
  if (!x || typeof x !== 'object') return null;
  const p = typeof x.p === 'string' ? x.p : '';
  if (p && !/^ksm1-[a-z0-9]{20}$/.test(p)) return null;
  if (typeof x.k !== 'string' || !TOK_RE.test(x.k) || typeof x.r !== 'string' || !TOK_RE.test(x.r)) return null;
  if (!Number.isInteger(x.s) || x.s < 0 || x.s > 0xFFFFFFFF || !GAMES.includes(x.g)) return null;
  return { p, k: x.k, r: x.r, s: x.s, g: x.g, o: cleanOpts(x.o) };
}

// ---------------------------------------------------------------- rate limiting / dedupe
export class RateLimiter {
  constructor(max, windowMs, maxKeys = 500) { this.max = max; this.win = windowMs; this.maxKeys = maxKeys; this.m = new Map(); }
  /** true if this event is within the limit (and counts it), false if it must be ignored */
  allow(key, now) {
    let a = this.m.get(key);
    if (!a) { a = []; if (this.m.size >= this.maxKeys) this.m.delete(this.m.keys().next().value); this.m.set(key, a); }
    while (a.length && now - a[0] >= this.win) a.shift();
    if (a.length >= this.max) return false;
    a.push(now); return true;
  }
}
export class SeenSet {
  constructor(max = 400) { this.max = max; this.s = new Set(); }
  /** true the first time a key is seen, false after */
  first(k) { if (this.s.has(k)) return false; this.s.add(k); if (this.s.size > this.max) this.s.delete(this.s.values().next().value); return true; }
}

// ---------------------------------------------------------------- quick match
/** Everybody searching for the same game, sorted by id, is paired 1-2, 3-4, ... The lower id of a pair HOSTS (challenges); the other waits. -> { role:'host', target } | { role:'wait' } */
export function quickPlan(selfId, game, others) {
  const ids = others.filter(p => p.q === game && !p.busy && p.id !== selfId).map(p => p.id);
  ids.push(selfId);
  ids.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const i = ids.indexOf(selfId);
  return i % 2 === 0 && i + 1 < ids.length ? { role: 'host', target: ids[i + 1] } : { role: 'wait' };
}
/** two players who challenged each other at the same moment: the LOWER id stays the host. true = I keep my challenge and ignore theirs */
export const iKeepMyChallenge = (myId, theirId) => myId < theirId;

// ---------------------------------------------------------------- the reliable ordered link over a lossy broadcast (MQTT relay fallback)
/** a relay batch -> { s, a, b:[[seq, frame]...] } or null. expectSide: the slot the sender must claim (0 host / 1 guest) */
export function parseRelay(text, expectSide) {
  if (typeof text !== 'string' || text.length > 12000) return null;
  let d; try { d = JSON.parse(text); } catch (e) { return null; }
  if (!d || typeof d !== 'object' || d.s !== expectSide || !Number.isInteger(d.a) || d.a < -1 || !Array.isArray(d.b) || d.b.length > 64) return null;
  const b = [];
  for (const p of d.b) { if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || p[0] < 0 || !p[1] || typeof p[1] !== 'object') return null; b.push([p[0], p[1]]); }
  return { s: d.s, a: d.a, b };
}
/** Reliable, ordered, de-duplicated delivery of frames over a channel that may lose, repeat and reorder batches (several MQTT brokers at once, QoS 0).
 *  send(frame) queues; pump(now) -> a batch { s, a, b } to publish, or null (at most one per minGapMs, so the publish rate is capped at 1000/minGapMs per second); recv(batch) delivers in order via onFrame. */
export class ReliableLink {
  constructor({ side, minGapMs = 60, resendMs = 350, maxBatchBytes = 3500, maxItems = 48, maxQueue = 2000, maxHold = 256 } = {}) {
    Object.assign(this, { side, minGapMs, resendMs, maxBatchBytes, maxItems, maxQueue, maxHold });   // maxItems must stay below parseRelay's 64, or a burst would be dropped whole by the receiver and resent forever
    this.nextSeq = 0; this.sent = []; this.expect = 0; this.hold = new Map(); this.ackDirty = false; this.lastPub = -1e9; this.onFrame = null; this.dropped = 0; this.pubs = 0;
  }
  send(frame) { if (this.sent.length >= this.maxQueue) { this.dropped++; return false; } this.sent.push({ seq: this.nextSeq++, f: frame, at: -1e9 }); return true; }
  pump(now, force = false) {
    if (!force && now - this.lastPub < this.minGapMs) return null;
    const items = []; let bytes = 0;
    for (const e of this.sent) {
      if (now - e.at < this.resendMs) continue;
      const n = JSON.stringify(e.f).length + 12;
      if (items.length && (bytes + n > this.maxBatchBytes || items.length >= this.maxItems)) break;
      items.push([e.seq, e.f]); bytes += n; e.at = now;
    }
    if (!items.length && !this.ackDirty) return null;
    this.ackDirty = false; this.lastPub = now; this.pubs++;
    return { s: this.side, a: this.expect - 1, b: items };
  }
  recv(batch) {
    if (batch.a >= 0) while (this.sent.length && this.sent[0].seq <= batch.a) this.sent.shift();
    for (const [seq, f] of batch.b) {
      this.ackDirty = true;
      if (seq < this.expect) continue;
      if (seq === this.expect) { this.expect++; this._deliver(f); while (this.hold.has(this.expect)) { const g = this.hold.get(this.expect); this.hold.delete(this.expect); this.expect++; this._deliver(g); } }
      else if (this.hold.size < this.maxHold) this.hold.set(seq, f);
    }
  }
  _deliver(f) { if (this.onFrame) { try { this.onFrame(f); } catch (e) { console.error('[online] frame handler', e); } } }
}

// ---------------------------------------------------------------- sealing the connection info (ECDH P-256 -> AES-GCM). Hides it from people who only LISTEN on the broker.
const b64u = {
  enc: u8 => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec: s => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const r = atob(s); const u = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u; },
};
export const canSeal = () => !!(globalThis.crypto && globalThis.crypto.subtle);
const subtle = () => globalThis.crypto.subtle;
const importPub = async str => { const [x, y] = str.split('.'); return subtle().importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, []); };
const deriveAes = (priv, pub) => subtle().deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
/** a fresh one-time key pair -> { priv, pub:'x.y' } */
export async function newKeyPair() {
  const kp = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
  const j = await subtle().exportKey('jwk', kp.publicKey);
  return { priv: kp.privateKey, pub: j.x + '.' + j.y };
}
/** seal obj to the public key theirPub ('x.y') -> { pk, iv, ct } (pk = my one-time public key) */
export async function seal(obj, theirPub) {
  const mine = await newKeyPair();
  const key = await deriveAes(mine.priv, await importPub(theirPub));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj))));
  return { pk: mine.pub, iv: b64u.enc(iv), ct: b64u.enc(ct) };
}
/** open { pk, iv, ct } with my private key -> the object, or null if it does not open (wrong key / tampered) */
export async function unseal(msg, myPriv) {
  try {
    const key = await deriveAes(myPriv, await importPub(msg.pk));
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: b64u.dec(msg.iv) }, key, b64u.dec(msg.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch (e) { return null; }
}

/** random id of n characters from [a-z0-9] */
export function rid(n) { const u = globalThis.crypto.getRandomValues(new Uint8Array(n)); let s = ''; for (const b of u) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]; return s; }
