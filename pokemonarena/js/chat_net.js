// pokemonarena/js/chat_net.js -- THE CHAT of the Arena: what is said in the TRAINER CENTER (the ROOM channel: the people walking in the room) and to EVERYONE WHO IS ONLINE (the ONLINE channel:
// every page that is open to battles, wherever it is in the Arena). The messages, the checks every message passes, the caps, and nothing else.
//
// One topic carries both channels (one more connection per page, not two): a line names its channel (`c`), and a page shows a ROOM line only while it is walking in the room (accept(c)).
// The same-browser transport is a BroadcastChannel, which is what the tests use. Like the board and the room, EVERYTHING HERE IS SAID BY STRANGERS:
//   * a line is plain text the ROM font can draw (textentry.js charset 'name': every character of the ROM's charset that survives a round trip, no braces, no control characters), one to
//     CHAT_MAX characters, single spaces, no space at either end: cleanChat(text) must give the text back unchanged, or the line is refused;
//   * a name is what the board's cleanName leaves of a name, nothing else;
//   * A MESSAGE IS CHECKED BEFORE IT IS COUNTED: junk is refused before it counts against anybody, so junk that claims somebody's sender id costs them nothing. A line this page does
//     not show (a ROOM line while outside the room), a line it has shown already, and this page's own line back from the broker cost nobody anything either;
//   * one sender is heard at most TIMING.perSenderBurst lines at once, and then one more every TIMING.perSenderEveryMs (a bucket that refills as time passes), by the id the line CLAIMS
//     (what it sends beyond that is dropped before the topic's own count); then the whole topic is heard at most TIMING.totalMax lines at once and TIMING.totalMax a second;
//   * the same line (sender, number) is shown once, however many brokers deliver it. A line's number is RANDOM, so one line heard does not tell anybody the next one's number;
//   * a line that claims THIS page's sender id is dropped here only when it is a line this page said (its echo from the broker). Any other line in this page's name is somebody
//     else's, and it is SHOWN here too: a player sees what is said in their name;
//   * a sender id is only a claim and a name is only a claim: anybody can say anything under any name. Nothing a line says is acted on: it is only ever shown, as text.
// THIS PAGE'S OWN LINES are capped harder than what is heard: TIMING.sendGapMs between two and TIMING.burst in TIMING.burstMs, so at most 0.5 lines a second where the others hear
// 1 a second. Everything it says in any 70 s, delivered all at once after a network stall, is at most 35 lines, inside TIMING.perSenderBurst (40). A longer stall while the page
// says lines at its fastest pace can still bunch more than that.
// A LINE SAID WHILE NO BROKER IS UP (the bus's status() is not 'up') is shown and HELD: it is sent as soon as a broker is up (the bus's onStatus, or the hold's own timer). It is held at
// most TIMING.holdMs, and at most TIMING.burst lines are held; a line that was not sent by then is dropped and onUnsent(line) says so (the Center draws a red CHAT_NOT_SENT line). So
// a line is never shown as said while it goes nowhere without the page saying so.
// THE CLOCK IS MONOTONIC: performance.now() unless a clock is injected, and a clock that steps back stands still (it is never followed back), so a system clock that is set back
// never blocks the chat.
//
//   say  { t: KIND, v: VERSION, s, k: 'say', c: 'room' | 'online', n: name, x: text, q: number }
//
// THE LINE'S NUMBER IS `q`, NEVER `i`: the public transport (openlobby.js createMqttBus) owns `i`. Its send() overwrites `i` with its own envelope id and its deliver() deletes it after
// using it to drop a copy that came over a second broker, so a line numbered in `i` would reach every other page with no number and be refused (the same-browser transport does not do this,
// which is why only the MQTT round trip in tools/pokemonarena_chat_test.mjs C9 can catch it).
//
// Pure: no DOM, no network, timers and clock injected. tools/pokemonarena_chat_test.mjs runs it in Node.

import { cleanName } from './netmatch.js';
import { filterText } from './textentry.js';

export const CHAT_TOPIC = 'bemental/arena/chat/1';
export const CHAT_CHANNEL = 'bemental-arena-chat-1';           // the same-browser transport
export const KIND = 'arenachat';
export const VERSION = 1;
export const CHANS = Object.freeze(['room', 'online']);
/** The longest line, in characters. */
export const CHAT_MAX = 80;
export const TIMING = Object.freeze({
  sendGapMs: 700,         // this page's own lines: at least this far apart ...
  burst: 5,               // ... and at most this many ...
  burstMs: 10000,         // ... in this long (so at most 0.5 a second)
  holdMs: 10000,          // a line said while no broker is up waits at most this long for one (and at most `burst` lines wait)
  perSenderBurst: 40,     // one sender is heard at most this many lines at once (all a page of this build says in 70 s is 35) ...
  perSenderEveryMs: 1000, // ... and then one more every this long (twice the most a page of this build says). Above that: dropped unread
  totalMax: 60,           // everybody: at most this many lines at once, and this many a second. Above that: dropped unread
  keep: 120,              // how many lines a page keeps
  wireMax: 500,           // a message longer than this (characters, as it came off the broker) is junk
});
/** What the Center's panel says, in red, before a line that was held and never sent (onUnsent). The ROM font draws every character of it (textentry.js charset 'name'). */
export const CHAT_NOT_SENT = 'NOT SENT (no connection): ';

const HEX16 = /^[0-9a-f]{16}$/;
const bad = (why) => ({ ok: false, why });

/** A line as it may be said: what the ROM font draws (charset 'name'), runs of white space as one space, nothing at either end, at most CHAT_MAX characters. */
export function cleanChat(text) {
  const t = filterText('name', String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ')).text;
  return t.replace(/ {2,}/g, ' ').trim().slice(0, CHAT_MAX).trim();
}

/** Strict shape check of ONE message. -> { ok: true, b: { s, c, n, x, q } } | { ok: false, why } */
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
  return { ok: true, b: { s: m.s, c: m.c, n: m.n, x: m.x, q: m.q } };
}

const randomHex = (random, n) => { const u = random(n); let s = ''; for (let i = 0; i < n; i++) s += (u[i] & 255).toString(16).padStart(2, '0'); return s; };
const defaultRandom = (n) => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return a; };
/** The default clock: MONOTONIC (performance.now), never the wall clock, which a user or NTP can set back. */
const monotonic = () => (globalThis.performance && typeof globalThis.performance.now === 'function' ? globalThis.performance.now() : Date.now());

// A RATE CAP AS A BUCKET: `burst` lines at once, then `n` more every `perMs` (GCRA: `due` is the time at which the bucket is full again). The time is counted in ms x n, so that one line
// costs exactly `perMs` of it and whole numbers stay exact (the topic's 60 a second is 1000/60 ms a line).
const fits = (b, t, n, perMs, burst) => Math.max(b.due, t * n) - t * n <= (burst - 1) * perMs;
const spend = (b, t, n, perMs) => { b.due = Math.max(b.due, t * n) + perMs; };

/**
 * This page in the chat.
 *   bus      { send(obj), onMessage(fn), onStatus?(fn), status?(), close() }   openlobby.js createLocalBus / createMqttBus on CHAT_CHANNEL / CHAT_TOPIC
 *   me       () -> { name }                       read at every line this page says
 *   accept   (c) -> boolean                       is a line of channel c shown on this page now (ROOM: only while walking in the room). Default: every channel
 *   onLine   (line) -> void                       a line was heard or said: { id, c, name, text, mine, s }
 *   onUnsent (line) -> void                       a line this page said (it was shown, mine) was held for a broker and NOT SENT: no broker came up in TIMING.holdMs, more lines waited
 *                                                 than TIMING.burst, or the chat was closed first
 *   now      () -> ms                             the clock (default: performance.now). It is only ever read as MONOTONIC: a step back stands still
 *   setTimeout / clearTimeout                     the hold's timer (default: the global ones)
 * -> { sid, say(c, text) -> { ok, line, held } | { ok: false, why: 'empty' | 'channel' | 'fast' | 'closed' }, waiting(), status(), close(), heard }
 *    held: the line is waiting for a broker (it is sent when one comes up, or onUnsent says it was not); waiting(): how many lines are
 */
export function createChat({ bus, me, accept, onLine, onUnsent, now, random = defaultRandom, timing = TIMING, setTimeout: setT = (f, ms) => globalThis.setTimeout(f, ms), clearTimeout: clearT = (h) => globalThis.clearTimeout(h) }) {
  const base = typeof now === 'function' ? now : monotonic;
  let lastT = -Infinity, back = 0;
  const clock = () => { const c = base() + back; if (c < lastT) { back += lastT - c; return lastT; } lastT = c; return c; };          // (a step back: time stands still, then runs on from there)
  const sid = randomHex(random, 8);
  const shown = typeof accept === 'function' ? accept : () => true;
  const tell = (line) => { if (typeof onLine === 'function') { try { onLine(line); } catch (_e) { /* a listener must not break the chat */ } } };
  const unsent = (line) => { if (typeof onUnsent === 'function') { try { onUnsent(line); } catch (_e) { /* a listener must not break the chat */ } } };
  const seen = new Set(), seenOrder = [];
  const own = new Set(), ownOrder = [];  // the ids (sid:q) of the lines this page said: only these come back from the broker as "ours"
  const per = new Map();                 // sender -> its bucket { due }
  const topic = { due: -Infinity };      // everybody's bucket
  const held = [];                       // lines said while no broker was up, oldest first: { msg, line, timer }
  let closed = false, lastSay = -Infinity;
  const mine = [];                       // the times of this page's own last lines
  const heard = { lines: 0, refused: 0, capped: 0 };
  const remember = (k) => { seen.add(k); seenOrder.push(k); if (seenOrder.length > 2 * timing.keep) seen.delete(seenOrder.shift()); };
  const rememberOwn = (k) => { own.add(k); ownOrder.push(k); if (ownOrder.length > timing.keep) own.delete(ownOrder.shift()); };
  // A line's number: random, so that a line heard tells nobody the next one's (a forger who could name it would make every page drop the real line as one it has seen)
  const newNumber = () => { let q = 0; for (let i = 0; i < 8; i++) { q = random(4).reduce((a, b) => (a * 256 + b) >>> 0, 0) & 0x7fffffff; if (!own.has(sid + ':' + q)) break; } return q; };

  /* ---- what this page says, when no broker is up: held, sent when one is ---- */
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

  bus.onMessage((raw) => {
    if (closed) return;
    const r = checkChatMsg(raw);
    if (!r.ok) { heard.refused++; return; }                           // CHECKED FIRST: junk counts against nobody, whatever sender id it claims
    const b = r.b, k = b.s + ':' + b.q;
    if (own.has(k)) return;                                           // our own line, back from the broker: it was shown when it was said
    if (seen.has(k)) return;                                          // the same line again
    if (!shown(b.c)) return;                                          // a line this page does not show costs its sender nothing here
    const t = clock();
    let p = per.get(b.s);
    if (!p) { p = { due: -Infinity }; per.set(b.s, p); if (per.size > 300) per.delete(per.keys().next().value); }
    if (!fits(p, t, 1, timing.perSenderEveryMs, timing.perSenderBurst) || !fits(topic, t, timing.totalMax, 1000, timing.totalMax)) { heard.capped++; return; }
    spend(p, t, 1, timing.perSenderEveryMs); spend(topic, t, timing.totalMax, 1000);
    remember(k);
    heard.lines++;
    tell({ id: k, c: b.c, name: b.n, text: b.x, mine: false, s: b.s });
  });

  return {
    sid, heard,
    /** Say a line on channel c. It is shown here at once (onLine) and sent, or, while no broker is up, held until one is (`held`; onUnsent if none is in time). */
    say(c, text) {
      if (closed) return bad('closed');
      if (!CHANS.includes(c)) return bad('channel');
      const x = cleanChat(text);
      if (!x) return bad('empty');
      const t = clock();
      while (mine.length && t - mine[0] > timing.burstMs) mine.shift();
      if (t - lastSay < timing.sendGapMs || mine.length >= timing.burst) return bad('fast');
      lastSay = t; mine.push(t);
      const q = newNumber();
      let said = null; try { const who = typeof me === 'function' ? me() : null; said = who && typeof who === 'object' ? who.name : null; } catch (_e) { said = null; }
      const n = cleanName(said, 'Trainer');
      const line = { id: sid + ':' + q, c, name: n, text: x, mine: true, s: sid };
      rememberOwn(line.id);
      tell(line);
      const h = { msg: { t: KIND, v: VERSION, s: sid, k: 'say', c, n, x, q }, line, timer: 0 };
      const wait = !busUp();
      if (wait) hold(h); else { flush(); send(h); }
      return { ok: true, line, held: wait };
    },
    waiting: () => held.length,
    status() { return typeof bus.status === 'function' ? bus.status() : 'up'; },
    isOpen: () => !closed,
    close() {
      if (closed) return;
      closed = true;
      for (const h of held.splice(0)) { if (h.timer) clearT(h.timer); unsent(h.line); }
      try { bus.close(); } catch (_e) { /* ignore */ }
    },
  };
}
