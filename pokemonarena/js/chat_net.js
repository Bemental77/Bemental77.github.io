// pokemonarena/js/chat_net.js -- THE CHAT of the Arena: what is said in the TRAINER CENTER (the ROOM channel: the people walking in the room) and to EVERYONE WHO IS ONLINE (the ONLINE channel:
// every page that is open to battles, wherever it is in the Arena). The messages, the checks every message passes, the caps, and nothing else.
//
// One topic carries both channels (one more connection per page, not two): a line names its channel (`c`), and a page shows a ROOM line only while it is walking in the room (accept(c)).
// The same-browser transport is a BroadcastChannel, which is what the tests use. Like the board and the room, EVERYTHING HERE IS SAID BY STRANGERS:
//   * a line is plain text the ROM font can draw (textentry.js charset 'name': every character of the ROM's charset that survives a round trip, no braces, no control characters), one to
//     CHAT_MAX characters, single spaces, no space at either end: cleanChat(text) must give the text back unchanged, or the line is refused;
//   * a name is what the board's cleanName leaves of a name, nothing else. A NAME IS ONLY A CLAIM: anybody can say anything under any name. Nothing a line says is acted on: it is only ever
//     shown, as text;
//   * A SENDER ID IS NOT A CLAIM: EVERY LINE IS SIGNED. A page makes an ECDSA P-256 key when its chat opens (WebCrypto; the private half never leaves it), and its sender id `s` is the first
//     8 bytes of the SHA-256 of the public key (`p`, sent with every line), in hex. A line whose public key does not hash to its sender id, or whose signature (`g`, over the fields
//     signedText() lists) does not check against that key, is refused. So a line under somebody's sender id can only come from their page, and nothing anybody else sends can cost them
//     anything: it is refused before it counts against them;
//   * A MESSAGE IS CHECKED BEFORE IT IS COUNTED: junk (a wrong shape) is refused at once and counts against nobody. A line this page does not show (a ROOM line while outside the room), a line
//     it has shown already, and a copy of one that is being checked now cost nobody anything. Every other line counts against THE TOPIC (everybody together: at most TIMING.totalBurst at
//     once and TIMING.totalMax a second, by this page's clock; above that it is dropped unread), and then its signature is checked; only a line whose signature holds counts against its sender;
//   * ONE SENDER IS COUNTED IN ITS OWN TIME: a line carries `e`, the time on the sender's clock (ms since its chat opened, rising with every line) under its signature, and one sender is heard
//     at most TIMING.perSenderBurst lines at once and then one more every TIMING.perSenderEveryMs OF ITS OWN TIME. A page of this build says at most TIMING.burst lines in TIMING.burstMs,
//     TIMING.sendGapMs apart (at most 0.5 a second against the 1 it is heard at, 5 at once against 40), so its own lines never trip it, however they bunch on the way: a network stall of
//     any length delays its lines without bringing them closer together in its own time, and a line that comes in after a later one of the same sender (two brokers, one of them slow) counts
//     at that later line's time, so it is not dropped for being out of order. A sender that is not a page of this build can put any time it likes under its signature; what it sends
//     is then held only by the topic's cap, as a sender with many keys is (a key costs nothing);
//   * A LINE IS TAKEN ONCE, AND AN OLD ONE NOT AGAIN: the same line (sender, number) is shown once, however many brokers deliver it. A line whose time is more than TIMING.replayMs (2 minutes) older than
//     the newest heard from its sender is refused unread (`old`): a copy of somebody's old lines, sent again, is refused, and the few that are newer than that are taken once each. Being
//     their own lines, in their own time, they can never use up their sender's share either;
//   * a line's number (`q`) is RANDOM, so one line heard does not tell anybody the next one's;
//   * a line that claims THIS page's sender id is dropped here only when it is a line this page said (its echo from the broker: its number AND what it said). Any other line in this page's name
//     is checked like any line: it is refused here as it is everywhere, unless it is a line of this page's that it no longer remembers (only this page can sign one), which is not shown again.
// THE TOPIC'S CAP is the one a burst of honest pages can meet: lines from everybody, more than TIMING.totalBurst (120, as many as the Center's panel keeps) arriving at once. One page
// says that much in 4 minutes at its fastest pace; a page's connection is open with a 30 s keepalive (openlobby.js createMqttBus).
// A LINE IS NEVER SHOWN AS SAID WHILE IT GOES NOWHERE without the page saying so. Over the public transport (createMqttBus, whose bus `keeps`), a line goes to every broker that is up when
// it is sent AND to every broker that comes up in the next TIMING.holdMs (once each: a page on two brokers takes it once), and if it went on none, onUnsent(line) says so (the Center draws a
// red CHAT_NOT_SENT line). Over a bus that does not keep (the same-browser one), a line said while the bus is not 'up' is HELD (at most TIMING.burst lines, at most TIMING.holdMs) and sent when
// it is up, or onUnsent says it was not. A page with no WebCrypto (a page that is not https or localhost) can neither sign nor check: its lines are NOT SENT and what it hears is refused.
// THE CLOCK IS MONOTONIC: performance.now() unless a clock is injected, and a clock that steps back stands still (it is never followed back), so a system clock that is set back
// never blocks the chat.
//
//   say  { t: KIND, v: VERSION, s, k: 'say', c: 'room' | 'online', n: name, x: text, q: number, e: time, p: public key, g: signature }
//
// THE LINE'S NUMBER IS `q`, NEVER `i`: the public transport (openlobby.js createMqttBus) owns `i`. Its send() overwrites `i` with its own envelope id and its deliver() deletes it after
// using it to drop a copy that came over a second broker, so a line numbered in `i` would reach every other page with no number and be refused (the same-browser transport does not do this,
// which is why only the MQTT round trip in tools/pokemonarena_chat_test.mjs C9 can catch it).
//
// Pure: no DOM, no network, timers and clock injected (and WebCrypto's subtle, `subtle`). tools/pokemonarena_chat_test.mjs runs it in Node.

import { cleanName } from './netmatch.js';
import { filterText } from './textentry.js';

export const CHAT_TOPIC = 'bemental/arena/chat/1';
export const CHAT_CHANNEL = 'bemental-arena-chat-1';           // the same-browser transport
export const KIND = 'arenachat';
/** 2: every line is signed (1 had no signature: a page of that build and a page of this one refuse each other's lines). */
export const VERSION = 2;
export const CHANS = Object.freeze(['room', 'online']);
/** The longest line, in characters. */
export const CHAT_MAX = 80;
export const TIMING = Object.freeze({
  sendGapMs: 700,         // this page's own lines: at least this far apart ...
  burst: 5,               // ... and at most this many ...
  burstMs: 10000,         // ... in this long (so at most 0.5 a second)
  holdMs: 10000,          // a line goes to the brokers that come up this long after it is said (a bus that does not keep: it waits this long for one, and at most `burst` lines wait)
  perSenderBurst: 40,     // one sender is heard at most this many lines at once ...
  perSenderEveryMs: 1000, // ... and then one more every this long OF ITS OWN TIME (its signed `e`; a line that comes in after a later one of its sender's: at that later one's time). Above that: dropped unread
  replayMs: 120000,       // a line more than this much older (its own time) than the newest heard from its sender is an old line again: refused unread (a line of a page of this build arrives
                          // at most about 70 s behind a later one of the same page: a broker connection that holds data up longer than its 30 s keepalive twice over is closed, and a line
                          // goes to a broker that comes up at most holdMs after it was said; the lines a page says in this long (60) all fit the 2 x perSenderBurst a sender's memory keeps)
  totalBurst: 120,        // everybody: at most this many lines at once (as many as the Center's panel keeps) ...
  totalMax: 60,           // ... and this many a second, by this page's clock. Above that: dropped unread, before its signature is checked
  senders: 300,           // how many senders (their keys and their counts) a page remembers
  keep: 120,              // how many of its own lines and of the lines it showed a page remembers
  wireMax: 600,           // a message longer than this (characters, as it came off the broker) is junk (the longest line, signed, with the bus's id: under 500)
});
/** What the Center's panel says, in red, before a line that was not sent (onUnsent). The ROM font draws every character of it (textentry.js charset 'name'). */
export const CHAT_NOT_SENT = 'NOT SENT (no connection): ';

const HEX16 = /^[0-9a-f]{16}$/;
const E_MAX = 2 ** 40;                   // a sender's time, in ms: 34 years
const bad = (why) => ({ ok: false, why });

/* ---- the signature: ECDSA P-256 over SHA-256 (WebCrypto), the key and the signature in base64url (no padding) ---- */
const ALG = Object.freeze({ name: 'ECDSA', namedCurve: 'P-256' });
const SIG = Object.freeze({ name: 'ECDSA', hash: 'SHA-256' });
const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const b64u = (u) => { let s = ''; for (let i = 0; i < u.length; i += 3) { const n = (u[i] << 16) | ((u[i + 1] || 0) << 8) | (u[i + 2] || 0); s += A64[(n >> 18) & 63] + A64[(n >> 12) & 63] + (i + 1 < u.length ? A64[(n >> 6) & 63] : '') + (i + 2 < u.length ? A64[n & 63] : ''); } return s; };
const unb64u = (s) => { const out = new Uint8Array(Math.floor((s.length * 3) / 4)); let o = 0, acc = 0, bits = 0; for (const ch of s) { const v = A64.indexOf(ch); if (v < 0) return null; acc = (acc << 6) | v; bits += 6; if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; } acc &= (1 << bits) - 1; } return out; };
/** base64url of exactly n bytes, written the one way it can be (so one key or signature has one spelling). */
const b64uOf = (s, n) => { if (typeof s !== 'string' || s.length !== Math.ceil((n * 4) / 3)) return null; const u = unb64u(s); return u && u.length === n && b64u(u) === s ? u : null; };
const hex = (u) => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join('');
const utf8 = (s) => new TextEncoder().encode(s);
const defaultSubtle = () => { try { return (globalThis.crypto && globalThis.crypto.subtle) || null; } catch (_e) { return null; } };
/** What a line's signature is over: everything it says, and who says it. */
export const signedText = (b) => JSON.stringify([KIND, VERSION, b.s, 'say', b.c, b.n, b.x, b.q, b.e]);

/** A line as it may be said: what the ROM font draws (charset 'name'), runs of white space as one space, nothing at either end, at most CHAT_MAX characters. */
export function cleanChat(text) {
  const t = filterText('name', String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ')).text;
  return t.replace(/ {2,}/g, ' ').trim().slice(0, CHAT_MAX).trim();
}

/** Strict shape check of ONE message (its signature is checked by the chat, later). -> { ok: true, b: { s, c, n, x, q, e, p, g } } | { ok: false, why } */
export function checkChatMsg(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return bad('not an object');
  if (m.t !== KIND) return bad('wrong type');
  if (m.v !== VERSION) return bad('version');
  if (typeof m.s !== 'string' || !HEX16.test(m.s)) return bad('sender');
  if (m.k !== 'say') return bad('unknown kind');
  if (!CHANS.includes(m.c)) return bad('channel');
  if (typeof m.n !== 'string' || m.n.length < 1 || m.n.length > 40 || cleanName(m.n, '') !== m.n) return bad('name');
  if (typeof m.x !== 'string' || m.x.length < 1 || m.x.length > CHAT_MAX || cleanChat(m.x) !== m.x) return bad('text');
  if (!Number.isInteger(m.q) || m.q < 0 || m.q > 0x7fffffff) return bad('number');
  if (!Number.isInteger(m.e) || m.e < 0 || m.e > E_MAX) return bad('time');
  const pk = b64uOf(m.p, 65);
  if (!pk || pk[0] !== 4) return bad('key');                             // (an uncompressed P-256 point: 0x04, x, y)
  if (!b64uOf(m.g, 64)) return bad('signature');
  return { ok: true, b: { s: m.s, c: m.c, n: m.n, x: m.x, q: m.q, e: m.e, p: m.p, g: m.g } };
}

/**
 * A key to sign lines with: { sid, p, sign({ c, n, x, q, e }) -> Promise<message> }. The chat makes one when it opens; the tests make others (to talk as somebody, and to forge).
 * subtle: WebCrypto's (default: the page's). Rejects when there is none.
 */
export async function createSigner(subtle = defaultSubtle()) {
  const S = subtle;
  if (!S) throw new Error('no WebCrypto here (a page needs https or localhost for it)');
  const pair = await S.generateKey(ALG, false, ['sign', 'verify']);          // (the private half is not extractable)
  const raw = new Uint8Array(await S.exportKey('raw', pair.publicKey));
  const sid = hex(new Uint8Array(await S.digest('SHA-256', raw)).subarray(0, 8));
  const p = b64u(raw);
  return {
    sid, p,
    async sign({ c, n, x, q, e }) {
      const g = b64u(new Uint8Array(await S.sign(SIG, pair.privateKey, utf8(signedText({ s: sid, c, n, x, q, e })))));
      return { t: KIND, v: VERSION, s: sid, k: 'say', c, n, x, q, e, p, g };
    },
  };
}

const defaultRandom = (n) => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return a; };
/** The default clock: MONOTONIC (performance.now), never the wall clock, which a user or NTP can set back. */
const monotonic = () => (globalThis.performance && typeof globalThis.performance.now === 'function' ? globalThis.performance.now() : Date.now());

// A RATE CAP AS A BUCKET: `burst` lines at once, then `n` more every `perMs` (GCRA: `due` is the time at which the bucket is full again). The time is counted in ms x n, so that one line
// costs exactly `perMs` of it and whole numbers stay exact (the topic's 60 a second is 1000/60 ms a line).
const fits = (b, t, n, perMs, burst) => Math.max(b.due, t * n) - t * n <= (burst - 1) * perMs;
const spend = (b, t, n, perMs) => { b.due = Math.max(b.due, t * n) + perMs; };
const said = (c, n, x) => c + '\n' + n + '\n' + x;

/**
 * This page in the chat.
 *   bus      { send(obj, keep?), keeps?, onMessage(fn), onStatus?(fn), status?(), close() }   openlobby.js createLocalBus / createMqttBus on CHAT_CHANNEL / CHAT_TOPIC
 *                                                 (keeps === true: send(obj, { keepMs, done(n) }) also reaches the brokers that come up in keepMs, and done(n) says on how many it went)
 *   me       () -> { name }                       read at every line this page says
 *   accept   (c) -> boolean                       is a line of channel c shown on this page now (ROOM: only while walking in the room). Default: every channel
 *   onLine   (line) -> void                       a line was heard or said: { id, c, name, text, mine, s }
 *   onUnsent (line) -> void                       a line this page said (it was shown, mine) was NOT SENT: it went on no broker in TIMING.holdMs (or, on a bus that does not keep: no
 *                                                 broker came up in TIMING.holdMs, more lines waited than TIMING.burst), the chat was closed first, or it could not be signed
 *   now      () -> ms                             the clock (default: performance.now). It is only ever read as MONOTONIC: a step back stands still
 *   subtle                                        WebCrypto's subtle (default: the page's; null: none)
 *   setTimeout / clearTimeout                     the hold's timer (default: the global ones)
 * -> { sid, ready, say(c, text) -> { ok, line, held } | { ok: false, why: 'empty' | 'channel' | 'fast' | 'closed' }, waiting(), idle(), status(), close(), heard }
 *    sid: this page's sender id (null until its key exists); ready: a promise of true once it does (false: no WebCrypto). held: no broker was up when the line was said (it goes when one
 *    is, or onUnsent says it did not). waiting(): how many lines are held. idle(): a promise that is kept when every line said is sent (or given up) and every line heard is checked.
 *    heard: { lines (shown), refused (wrong shape or signature), capped (over a cap), old (older than TIMING.replayMs behind its sender's newest) }
 */
export function createChat({ bus, me, accept, onLine, onUnsent, now, random = defaultRandom, subtle = defaultSubtle(), timing = TIMING, setTimeout: setT = (f, ms) => globalThis.setTimeout(f, ms), clearTimeout: clearT = (h) => globalThis.clearTimeout(h) }) {
  const base = typeof now === 'function' ? now : monotonic;
  let lastT = -Infinity, back = 0;
  const clock = () => { const c = base() + back; if (c < lastT) { back += lastT - c; return lastT; } lastT = c; return c; };          // (a step back: time stands still, then runs on from there)
  const t0 = clock();
  const S = subtle || null;
  let sid = null;
  const signer = createSigner(S).then((K) => { sid = K.sid; return K; }, () => null);
  const shown = typeof accept === 'function' ? accept : () => true;
  const tell = (line) => { if (typeof onLine === 'function') { try { onLine(line); } catch (_e) { /* a listener must not break the chat */ } } };
  const unsent = (line) => { if (typeof onUnsent === 'function') { try { onUnsent(line); } catch (_e) { /* a listener must not break the chat */ } } };
  const seen = new Set(), seenOrder = [];     // the ids (sid:q) of the lines shown here
  const pending = new Set();                  // the messages being checked now (every field): a copy of one is dropped, a different one under the same id is checked too
  const own = new Map(), ownOrder = [];       // this page's own lines: number -> what it said. Only these come back from the broker as "ours"
  const per = new Map();                      // sender -> { due (its bucket, in ITS time), maxE (its newest time), recent: number -> time (its lines taken within replayMs) }, the least recently heard first
  const keys = new Map();                     // public key -> Promise<{ key, sid } | null>
  const topic = { due: -Infinity };           // everybody's bucket (this page's time)
  const held = [];                            // a bus that does not keep: lines said while it was not up, oldest first: { msg, line, timer }
  let closed = false, lastSay = -Infinity, lastE = -1;
  let inQ = Promise.resolve(), outQ = Promise.resolve();
  const mine = [];                            // the times of this page's own last lines
  const heard = { lines: 0, refused: 0, capped: 0, old: 0 };
  const remember = (k) => { seen.add(k); seenOrder.push(k); if (seenOrder.length > 2 * timing.keep) seen.delete(seenOrder.shift()); };
  const rememberOwn = (q, what) => { own.set(q, what); ownOrder.push(q); if (ownOrder.length > timing.keep) own.delete(ownOrder.shift()); };
  // A line's number: random, so that a line heard tells nobody the next one's
  const newNumber = () => { let q = 0; for (let i = 0; i < 8; i++) { q = random(4).reduce((a, b) => (a * 256 + b) >>> 0, 0) & 0x7fffffff; if (!own.has(q)) break; } return q; };

  /* ---- checking a line's signature: its key must hash to its sender id, and the signature must hold under that key ---- */
  const keyOf = (p) => {
    let k = keys.get(p);
    if (!k) {
      k = (async () => {
        const raw = unb64u(p);
        const id = hex(new Uint8Array(await S.digest('SHA-256', raw)).subarray(0, 8));
        const key = await S.importKey('raw', raw, ALG, false, ['verify']);          // (a point that is not on the curve is refused here)
        return { key, sid: id };
      })().catch(() => null);
      keys.set(p, k);
      if (keys.size > timing.senders) keys.delete(keys.keys().next().value);
    }
    return k;
  };
  const signedBy = async (b) => {
    if (!S) return false;
    const K = await keyOf(b.p);
    if (!K || K.sid !== b.s) return false;                                           // a key that is not the sender's: somebody else's line under their id
    try { return await S.verify(SIG, K.key, unb64u(b.g), utf8(signedText(b))); } catch (_e) { return false; }
  };

  /* ---- what this page says: signed, then sent ---- */
  const busUp = () => { try { return typeof bus.status !== 'function' || bus.status() === 'up'; } catch (_e) { return false; } };
  const send = (h) => { try { bus.send(h.msg); } catch (_e) { unsent(h.line); } };
  const flush = () => { if (closed || !held.length || !busUp()) return; for (const h of held.splice(0)) { if (h.timer) clearT(h.timer); send(h); } };
  const expire = (h) => {
    h.timer = 0;
    const i = held.indexOf(h);
    if (closed || i < 0) return;
    if (busUp()) { flush(); return; }                                   // (a broker is up and the bus did not say so: the line goes now)
    held.splice(i, 1); unsent(h.line);
  };
  const hold = (h) => {
    if (held.length >= timing.burst) { const h0 = held.shift(); if (h0.timer) clearT(h0.timer); unsent(h0.line); }
    held.push(h);
    h.timer = setT(() => expire(h), timing.holdMs);
  };
  if (typeof bus.onStatus === 'function') { try { bus.onStatus((s) => { if (s === 'up') flush(); }); } catch (_e) { /* the hold's timer still sends or gives up */ } }
  const post = async (line, f) => {
    const K = await signer;
    let msg = null;
    if (K && !closed) { try { msg = await K.sign(f); } catch (_e) { msg = null; } }
    if (!msg || closed) { unsent(line); return; }
    line.s = K.sid; line.id = K.sid + ':' + f.q;
    if (bus.keeps === true) {                                           // the bus sends it now and to the brokers that come up in holdMs, and says where it went
      try { bus.send(msg, { keepMs: timing.holdMs, done: (n) => { if (!n) unsent(line); } }); } catch (_e) { unsent(line); }
      return;
    }
    const h = { msg, line, timer: 0 };
    if (busUp()) { flush(); send(h); } else hold(h);
  };

  /* ---- what this page hears ---- */
  const take = (b, k, t) => {
    if (closed) return;
    if (b.s === sid) return;                                          // a line of this page's (only it can sign one) that it no longer remembers: shown when it was said, not again
    if (seen.has(k) || !shown(b.c)) return;                           // (a copy that was checked meanwhile; the player left the room meanwhile)
    let p = per.get(b.s);
    if (p) per.delete(b.s); else p = { due: -Infinity, maxE: -Infinity, recent: new Map() };
    per.set(b.s, p);
    if (per.size > timing.senders) per.delete(per.keys().next().value);
    if (b.e < p.maxE - timing.replayMs) { heard.old++; return; }       // an old line of theirs, again: refused unread
    if (p.recent.has(b.q)) return;                                     // a line of theirs already taken
    p.maxE = Math.max(p.maxE, b.e);
    p.recent.set(b.q, b.e);
    for (const [q, e] of p.recent) if (e < p.maxE - timing.replayMs) p.recent.delete(q);
    while (p.recent.size > 2 * timing.perSenderBurst) p.recent.delete(p.recent.keys().next().value);
    if (!fits(p, p.maxE, 1, timing.perSenderEveryMs, timing.perSenderBurst)) { heard.capped++; return; }          // in ITS time (a line that comes in late: at its newest line's time)
    spend(p, p.maxE, 1, timing.perSenderEveryMs);
    remember(k);
    heard.lines++;
    tell({ id: k, c: b.c, name: b.n, text: b.x, mine: false, s: b.s });
  };
  bus.onMessage((raw) => {
    if (closed) return;
    const r = checkChatMsg(raw);
    if (!r.ok) { heard.refused++; return; }                           // CHECKED FIRST: junk counts against nobody, whatever sender id it claims
    const b = r.b, k = b.s + ':' + b.q;
    if (b.s === sid && own.get(b.q) === said(b.c, b.n, b.x)) return;  // our own line, back from the broker: it was shown when it was said
    if (seen.has(k)) return;                                          // the same line again
    const pk = JSON.stringify([signedText(b), b.p, b.g]);
    if (pending.has(pk)) return;                                      // a copy of a line that is being checked now (the same message, every field: a different one is checked too)
    if (!shown(b.c)) return;                                          // a line this page does not show costs its sender nothing here
    const t = clock();
    if (!fits(topic, t, timing.totalMax, 1000, timing.totalBurst)) { heard.capped++; return; }
    spend(topic, t, timing.totalMax, 1000);
    pending.add(pk);
    inQ = inQ.then(() => signedBy(b)).then((good) => { pending.delete(pk); if (!good) { if (!closed) heard.refused++; return; } take(b, k, t); },
      () => { pending.delete(pk); heard.refused++; });
  });

  return {
    get sid() { return sid; },
    heard,
    ready: signer.then((K) => !!K),
    /** Say a line on channel c. It is shown here at once (onLine), then signed and sent; onUnsent says if it went nowhere. */
    say(c, text) {
      if (closed) return bad('closed');
      if (!CHANS.includes(c)) return bad('channel');
      const x = cleanChat(text);
      if (!x) return bad('empty');
      const t = clock();
      while (mine.length && t - mine[0] > timing.burstMs) mine.shift();
      if (t - lastSay < timing.sendGapMs || mine.length >= timing.burst) return bad('fast');
      lastSay = t; mine.push(t);
      const e = Math.max(lastE + 1, Math.floor(t - t0)); lastE = e;            // this page's time, rising with every line
      const q = newNumber();
      let who = null; try { const m = typeof me === 'function' ? me() : null; who = m && typeof m === 'object' ? m.name : null; } catch (_e) { who = null; }
      const n = cleanName(who, 'Trainer');
      const line = { id: (sid || '') + ':' + q, c, name: n, text: x, mine: true, s: sid };
      rememberOwn(q, said(c, n, x));
      tell(line);
      const wait = !busUp();
      outQ = outQ.then(() => post(line, { c, n, x, q, e }));
      return { ok: true, line, held: wait };
    },
    waiting: () => held.length,
    async idle() { for (;;) { const a = inQ, b = outQ; await Promise.all([a, b]); if (a === inQ && b === outQ) return; } },
    status() { return typeof bus.status === 'function' ? bus.status() : 'up'; },
    isOpen: () => !closed,
    close() {
      if (closed) return;
      closed = true;
      for (const h of held.splice(0)) { if (h.timer) clearT(h.timer); unsent(h.line); }
      try { bus.close(); } catch (_e) { /* ignore */ }                  // (a bus that keeps says, for each line it kept, on how many brokers it went: none is NOT SENT)
    },
  };
}
