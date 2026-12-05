// pokemonarena/js/chat_net.js -- THE CHAT of the Arena: what is said in the TRAINER CENTER (the ROOM channel: the people walking in the room) and to EVERYONE WHO IS ONLINE (the ONLINE channel:
// every page that is open to battles, wherever it is in the Arena). The messages, the checks every message passes, the caps, and nothing else.
//
// One topic carries both channels (one more connection per page, not two): a line names its channel (`c`), and a page shows a ROOM line only while it is walking in the room (accept(c)).
// The same-browser transport is a BroadcastChannel, which is what the tests use. Like the board and the room, EVERYTHING HERE IS SAID BY STRANGERS:
//   * a line is plain text the ROM font can draw (textentry.js charset 'name': every character of the ROM's charset that survives a round trip, no braces, no control characters), one to
//     CHAT_MAX characters, single spaces, no space at either end: cleanChat(text) must give the text back unchanged, or the line is refused;
//   * a name is what the board's cleanName leaves of a name, nothing else;
//   * one sender is heard at most TIMING.perSenderMax times a second and TIMING.perSenderMinute times a minute, by the id the message CLAIMS (what it sends beyond that is dropped before the
//     topic's own count); then the whole topic is cut off above TIMING.totalMax lines a second;
//   * the same line (sender, number) is shown once, however many brokers deliver it;
//   * a sender id is only a claim and a name is only a claim: anybody can say anything under any name. Nothing a line says is acted on: it is only ever shown, as text.
// THIS PAGE'S OWN LINES are capped harder than what is heard (TIMING.sendGapMs between two, TIMING.burst in TIMING.burstMs), so a page of this build never trips the others' caps.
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
  burstMs: 10000,         // ... in this long
  perSenderMax: 3,        // lines a second from one sender above this are dropped unread
  perSenderMinute: 30,    // lines a minute from one sender above this are dropped unread
  totalMax: 60,           // lines a second from everybody above this are dropped unread
  keep: 120,              // how many lines a page keeps
  wireMax: 500,           // a message longer than this (characters, as it came off the broker) is junk
});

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

/**
 * This page in the chat.
 *   bus      { send(obj), onMessage(fn), onStatus?(fn), status?(), close() }   openlobby.js createLocalBus / createMqttBus on CHAT_CHANNEL / CHAT_TOPIC
 *   me       () -> { name }                       read at every line this page says
 *   accept   (c) -> boolean                       is a line of channel c shown on this page now (ROOM: only while walking in the room). Default: every channel
 *   onLine   (line) -> void                       a line was heard or said: { id, c, name, text, mine, s }
 * -> { sid, say(c, text) -> { ok, line } | { ok: false, why: 'empty' | 'channel' | 'fast' | 'closed' }, status(), close(), heard }
 */
export function createChat({ bus, me, accept, onLine, now, random = defaultRandom, timing = TIMING }) {
  const clock = now || (() => Date.now());
  const sid = randomHex(random, 8);
  const shown = typeof accept === 'function' ? accept : () => true;
  const tell = (line) => { if (typeof onLine === 'function') { try { onLine(line); } catch (_e) { /* a listener must not break the chat */ } } };
  const seen = new Set(), seenOrder = [];
  const per = new Map();                 // sender -> { sec, n, min, m }
  let closed = false, next = (random(4).reduce((a, b) => (a * 256 + b) >>> 0, 0) & 0xffff) * 1000, lastSay = -Infinity, winStart = -Infinity, winCount = 0;
  const mine = [];                       // the times of this page's own last lines
  const heard = { lines: 0, refused: 0, capped: 0 };
  const remember = (k) => { seen.add(k); seenOrder.push(k); if (seenOrder.length > 2 * timing.keep) seen.delete(seenOrder.shift()); };

  bus.onMessage((raw) => {
    if (closed) return;
    const t = clock();
    if (t - winStart > 1000) { winStart = t; winCount = 0; }
    const who = raw && typeof raw === 'object' && typeof raw.s === 'string' ? raw.s.slice(0, 16) : '';
    let p = per.get(who);
    if (!p) { p = { sec: t, n: 0, min: t, m: 0 }; per.set(who, p); if (per.size > 300) per.delete(per.keys().next().value); }
    if (t - p.sec > 1000) { p.sec = t; p.n = 0; }
    if (t - p.min > 60000) { p.min = t; p.m = 0; }
    if (++p.n > timing.perSenderMax || ++p.m > timing.perSenderMinute) { heard.capped++; return; }
    if (++winCount > timing.totalMax) { heard.capped++; return; }
    const r = checkChatMsg(raw);
    if (!r.ok) { heard.refused++; return; }
    const b = r.b;
    if (b.s === sid) return;                                          // (our own line, back from the broker: it was shown when it was said)
    const k = b.s + ':' + b.q;
    if (seen.has(k)) return;
    remember(k);
    if (!shown(b.c)) return;
    heard.lines++;
    tell({ id: k, c: b.c, name: b.n, text: b.x, mine: false, s: b.s });
  });

  return {
    sid, heard,
    /** Say a line on channel c. It is shown here at once (onLine) and sent. */
    say(c, text) {
      if (closed) return bad('closed');
      if (!CHANS.includes(c)) return bad('channel');
      const x = cleanChat(text);
      if (!x) return bad('empty');
      const t = clock();
      while (mine.length && t - mine[0] > timing.burstMs) mine.shift();
      if (t - lastSay < timing.sendGapMs || mine.length >= timing.burst) return bad('fast');
      lastSay = t; mine.push(t);
      const q = next++ & 0x7fffffff;
      let said = null; try { const who = typeof me === 'function' ? me() : null; said = who && typeof who === 'object' ? who.name : null; } catch (_e) { said = null; }
      const n = cleanName(said, 'Trainer');
      remember(sid + ':' + q);
      try { bus.send({ t: KIND, v: VERSION, s: sid, k: 'say', c, n, x, q }); } catch (_e) { /* the bus is down: the line is still shown here */ }
      const line = { id: sid + ':' + q, c, name: n, text: x, mine: true, s: sid };
      tell(line);
      return { ok: true, line };
    },
    status() { return typeof bus.status === 'function' ? bus.status() : 'up'; },
    isOpen: () => !closed,
    close() { if (closed) return; closed = true; try { bus.close(); } catch (_e) { /* ignore */ } },
  };
}
