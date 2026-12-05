// tools/pokemonarena_chat_test.mjs -- THE ARENA'S CHAT PROTOCOL (pokemonarena/js/chat_net.js), in Node: the message check, the text rule, the signature, the caps on what is heard, the caps on
// what this page says, the dedupe, the channel filter, a real round trip over the same-browser transport (openlobby.js createLocalBus on a Node BroadcastChannel) and over the public one
// (openlobby.js createMqttBus on a double of the MQTT library). The review's chat findings (2026-12-05): C10 nothing anybody sends in a player's name costs them anything (F0); C11 a line's
// number is random, and a line in somebody's name that they did not say is shown nowhere (F2); C12 the caps on what is heard leave room over the most a page says, a stall included (F3);
// C13 the clock is monotonic (F4); C14, C15 and C16 a line is never shown as said while it goes nowhere: held or kept for the brokers that come up, else said NOT SENT, in the Center too (F1).
//
//   node tools/pokemonarena_chat_test.mjs
//   node tools/pokemonarena_chat_test.mjs --mutants     also: a copy of pokemonarena/js with ONE defect at a time (in chat_net.js, openlobby.js's kept send, or center_ctl.js's chat wiring);
//                                                       each must fail the cases it names (CHAT_JS_DIR=<dir> runs the checks on another copy of pokemonarena/js; CHAT_MUT=<id> runs one mutant)
//
// The Center's model of the chat (the line, the tabs, the commands, the fade) and its ctl (two pages talking) are checked in tools/pokemonarena_center_test.mjs (M15, K11); C16 here drives
// the ctl's chat wiring (center_ctl.js createCtl) over the public transport.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '..', 'pokemonarena', 'js');
const JS = process.env.CHAT_JS_DIR || SRC;
const CN = await import(pathToFileURL(path.join(JS, 'chat_net.js')).href);
const OL = await import(pathToFileURL(path.join(JS, 'openlobby.js')).href);
const J = (x) => JSON.stringify(x);
let pass = 0, fail = 0;
const ok = (c, name, detail) => { if (c) pass++; else { fail++; console.log('FAIL ' + name + (detail === undefined ? '' : ' ' + String(detail).slice(0, 400))); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** One group of cases: a group that throws fails as a whole (it names itself), and the next one runs. */
const block = async (name, fn) => { try { await fn(); } catch (e) { fail++; console.log('FAIL ' + name + ' (threw) ' + String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e).slice(0, 400)); } };
const until = async (cond, ms = 3000) => { const t0 = Date.now(); while (!cond() && Date.now() - t0 < ms) await sleep(5); return !!cond(); };

/* ---------------------------------------------------------------- signing, as a page does it and as a forger can */
const subtle = globalThis.crypto.subtle;
const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIGALG = { name: 'ECDSA', hash: 'SHA-256' };
const b64u = (u) => Buffer.from(u).toString('base64url');
/** A forger's key: it signs whatever fields it is given (any sender id) with ITS key. */
async function forger() {
  const pair = await subtle.generateKey(ALG, false, ['sign', 'verify']);
  const raw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const sid = Buffer.from(new Uint8Array(await subtle.digest('SHA-256', raw)).subarray(0, 8)).toString('hex');
  return {
    sid, p: b64u(raw),
    /** The exact text the sender `f.s` would sign, signed with the forger's key. */
    async sign(f) { const g = b64u(new Uint8Array(await subtle.sign(SIGALG, pair.privateKey, new TextEncoder().encode(CN.signedText(f))))); return { t: CN.KIND, v: CN.VERSION, s: f.s, k: 'say', c: f.c, n: f.n, x: f.x, q: f.q, e: f.e, g }; },
  };
}
const line = (K, o = {}) => K.sign({ c: 'room', n: 'MISTY', x: 'anyone up for a 3v3?', q: 7, e: 0, ...o });

/* ---------------------------------------------------------------- a bus double: a room of buses, each send heard by every OTHER bus (and, when asked, echoed back to the sender as a broker does) */
function busRoom({ echo = false } = {}) {
  const buses = [];
  const make = () => {
    const b = { cb: null, sent: [], closed: false, send(o) { b.sent.push(o); for (const x of buses) if ((x !== b || echo) && x.cb && !x.closed) x.cb(JSON.parse(JSON.stringify(o))); }, onMessage(f) { b.cb = f; }, status: () => 'up', close() { b.closed = true; } };
    buses.push(b); return b;
  };
  return { make, deliver: (b, m) => b.cb && b.cb(JSON.parse(JSON.stringify(m))) };
}
// the chat's random bytes, made repeatable: xorshift32 from a seed (a byte pattern that repeated every 256 bytes made line numbers repeat every 64 lines: every page drops a repeat as seen)
const seq = (seed = 0) => { let x = (Math.imul(seed + 1, 2654435761) >>> 0) || 1; return (k) => { const a = new Uint8Array(k); for (let i = 0; i < k; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; a[i] = x & 255; } return a; }; };
/** Every chat done with what it says and hears: one after the other, three times round (a line one of them sends lands in another's queue while that one is waited for). */
const idle = async (...chats) => { for (let round = 0; round < 3; round++) for (const c of chats) await c.idle(); };
const qOf = (l) => Number(String(l.id).split(':')[1]);

/* ---------------------------------------------------------------- C1 the message check */
await block('C1', async () => {
  const A = await CN.createSigner();
  const m0 = await line(A);
  const r = CN.checkChatMsg(m0);
  ok(r.ok && J(Object.keys(r.b).sort()) === J(['c', 'e', 'g', 'n', 'p', 'q', 's', 'x']) && r.b.s === A.sid && r.b.x === 'anyone up for a 3v3?' && r.b.q === 7 && r.b.p === A.p && /^[0-9a-f]{16}$/.test(A.sid),
    'C1a a well-formed line is taken, and only its defined fields are kept (the sender id, channel, name, text, number, time, key, signature)', J(r));
  const good = (o) => ({ ...m0, ...o });
  ok(CN.checkChatMsg(good({ c: 'online', extra: { evil: 1 } })).ok && !('extra' in CN.checkChatMsg(good({ extra: 1 })).b), 'C1b the ONLINE channel is a channel too; a field the protocol does not define is dropped, never passed on', '');
  const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const loose = (s, unused) => s.slice(0, -1) + A64[(A64.indexOf(s.slice(-1)) & ~((1 << unused) - 1)) | 1];          // the same bytes, spelled another way (a bit that must be 0 is 1)
  const junk = {
    'not an object': [null, undefined, 'say', 42, [good()]],
    type: [good({ t: 'arenaopen' }), good({ t: undefined })],
    version: [good({ v: 1 }), good({ v: 3 }), good({ v: '2' })],
    sender: [good({ s: 'abc' }), good({ s: 'A'.repeat(16) }), good({ s: 'g'.repeat(16) }), good({ s: 7 })],
    kind: [good({ k: 'here' }), good({ k: undefined })],
    channel: [good({ c: 'whisper' }), good({ c: 'general' }), good({ c: undefined })],
    name: [good({ n: '' }), good({ n: 'x'.repeat(41) }), good({ n: 7 }), good({ n: '  RED' })],
    text: [good({ x: '' }), good({ x: 'a'.repeat(CN.CHAT_MAX + 1) }), good({ x: 'two  spaces' }), good({ x: ' lead' }), good({ x: 'trail ' }), good({ x: 'brace {' }), good({ x: 'tab\there' }), good({ x: 'line\nbreak' }), good({ x: 9 })],
    number: [good({ q: -1 }), good({ q: 1.5 }), good({ q: 0x80000000 }), good({ q: '7' }), good({ q: undefined, i: 7 })],
    time: [good({ e: -1 }), good({ e: 1.5 }), good({ e: 2 ** 41 }), good({ e: '5' }), good({ e: undefined })],
    key: [good({ p: undefined }), good({ p: m0.p.slice(1) }), good({ p: m0.p + 'A' }), good({ p: 'A' + m0.p.slice(1) }), good({ p: loose(m0.p, 2) }), good({ p: m0.p.slice(0, -1) + '=' }), good({ p: 7 })],
    signature: [good({ g: undefined }), good({ g: m0.g.slice(1) }), good({ g: m0.g + 'A' }), good({ g: loose(m0.g, 4) }), good({ g: m0.g.slice(0, -1) + '/' }), good({ g: 7 })],
  };
  const wrong = [];
  for (const [why, list] of Object.entries(junk)) for (const m of list) { const r2 = CN.checkChatMsg(m); if (r2.ok) wrong.push(why + ' taken: ' + J(m).slice(0, 80)); }
  ok(!wrong.length, 'C1c every malformed field is refused: the type, the version (a line of the unsigned version 1 too), the sender id (16 lowercase hex), the kind, the channel, the name, the text, the number, the time, the key (a P-256 point, one spelling), the signature (64 bytes, one spelling)', J(wrong.slice(0, 4)));
  ok(CN.checkChatMsg(good({ x: 'a'.repeat(CN.CHAT_MAX) })).ok && CN.CHAT_MAX === 80 && J(CN.CHANS) === J(['room', 'online']) && CN.VERSION === 2, 'C1d the longest line is CHAT_MAX (80) characters; the channels are ROOM and ONLINE; the version is 2', '');
});

/* ---------------------------------------------------------------- C2 the text rule */
await block('C2', async () => {
  const c = CN.cleanChat;
  ok(c('  hi   there\t\nyou  ') === 'hi there you' && c('x'.repeat(200)).length === 80 && c(null) === '' && c(undefined) === '' && c('{}') === '' && c(12) === '12',
    'C2a a line is what the ROM font draws: runs of white space become one space, nothing at either end, at most 80 characters; braces and nothing at all are nothing', J([c('  hi   there\t\nyou  '), c('{}')]));
  const A = await CN.createSigner();
  const samples = ['hello', 'GG! 3-0, well played.', 'Tower floor 20?', 'a'.repeat(80)];
  const checks = await Promise.all(samples.map(async (s) => CN.checkChatMsg(await line(A, { x: s })).ok));
  ok(samples.every((s) => c(s) === s) && checks.every(Boolean), 'C2b ordinary lines pass unchanged, and what cleanChat gives is always a line the check takes', J(samples.map(c)));
});

/* ---------------------------------------------------------------- C3 saying and hearing */
await block('C3', async () => {
  let t = 1000; const now = () => t;
  const room = busRoom({ echo: true });
  const ba = room.make(), bb = room.make();
  const la = [], lb = [];
  const a = CN.createChat({ bus: ba, me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l), now, random: seq(1) });
  const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now, random: seq(99) });
  const ready = [await a.ready, await b.ready];
  const r = a.say('room', '  hi   bob ');
  const shownAtOnce = la.length;
  await idle(a, b);
  ok(r.ok && shownAtOnce === 1 && la[0].mine === true && la[0].text === 'hi bob' && la[0].name === 'Alice' && la[0].c === 'room', 'C3a a line said is shown on the page at once, cleaned, as its own', J([ready, la]));
  ok(lb.length === 1 && lb[0].mine === false && lb[0].text === 'hi bob' && lb[0].name === 'Alice' && lb[0].c === 'room' && lb[0].s === a.sid && lb[0].id === la[0].id, 'C3b ... and heard by the other page, with the name it was said under', J(lb));
  ok(la.length === 1 && ba.sent.length === 1 && J(Object.keys(ba.sent[0]).sort()) === J(['c', 'e', 'g', 'k', 'n', 'p', 'q', 's', 't', 'v', 'x']) && CN.checkChatMsg(ba.sent[0]).ok && a.heard.refused === 0,
    'C3c the broker\'s echo of the page\'s own line is not shown twice; what goes on the wire is only the protocol\'s fields, signed', J(ba.sent[0]));
  t += 800; b.say('online', 'hello everyone'); await idle(a, b);
  ok(la.length === 2 && la[1].c === 'online' && la[1].name === 'Bob', 'C3d the ONLINE channel goes both ways too', J(la[1]));
  ok(ready.every(Boolean) && a.sid !== b.sid && /^[0-9a-f]{16}$/.test(a.sid) && a.isOpen() && a.status() === 'up', 'C3e each page has its own sender id (16 hex), the hash of its own key', J([a.sid, b.sid]));
});

/* ---------------------------------------------------------------- C4 the same line once, whatever delivers it */
await block('C4', async () => {
  let t = 0;
  const room = busRoom(); const bc = room.make(); const lc = [];
  const c = CN.createChat({ bus: bc, me: () => ({ name: 'Bob' }), onLine: (l) => lc.push(l), now: () => t, random: seq(3) });
  const V = await CN.createSigner();
  const m = await line(V, { q: 5, e: 1000 });
  room.deliver(bc, m); room.deliver(bc, m); room.deliver(bc, m);          // (three brokers: two of the copies arrive while the first is still being checked)
  await idle(c);
  room.deliver(bc, m);
  t = 1001; room.deliver(bc, await line(V, { q: 6, e: 2000 }));
  await idle(c);
  ok(J(lc.map((l) => l.id)) === J([V.sid + ':5', V.sid + ':6']), 'C4a a line that comes in three times (three brokers) is shown once; the next number is a new line', J(lc.map((l) => l.id)));
  // a copy with a signature that does not hold, sent AHEAD of the real line, under its id: it must not stop the real one
  const real = await line(V, { q: 8, e: 3000, x: 'the real one' });
  const other = await line(V, { q: 9, e: 3001, x: 'something else' });
  room.deliver(bc, { ...real, g: other.g }); room.deliver(bc, { ...real, x: 'not the real words' }); room.deliver(bc, real);
  await idle(c);
  ok(lc.length === 3 && lc[2].text === 'the real one' && c.heard.refused === 2, 'C4b forged copies of a line (another signature; other words under its signature) that arrive first are refused, and the real line after them is still shown', J([lc.map((l) => l.text), c.heard]));
  // the same line signed twice (an ECDSA signature differs every time it is made): two valid messages, one line
  const twice = [await line(V, { q: 10, e: 4000, x: 'once' }), await line(V, { q: 10, e: 4000, x: 'once' })];
  room.deliver(bc, twice[0]); room.deliver(bc, twice[1]);
  await idle(c);
  ok(twice[0].g !== twice[1].g && lc.length === 4 && lc[3].text === 'once', 'C4c the same line under two different signatures (both valid) is shown once', J(lc.map((l) => l.text)));
});

/* ---------------------------------------------------------------- C5 the channel filter */
await block('C5', async () => {
  let inside = false;
  const room = busRoom(); const bb = room.make(); const lb = [];
  const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), accept: (c) => c === 'online' || inside, onLine: (l) => lb.push(l), now: () => 0, random: seq(4) });
  const [A, B, C] = [await CN.createSigner(), await CN.createSigner(), await CN.createSigner()];
  room.deliver(bb, await line(A, { q: 1, c: 'room' })); room.deliver(bb, await line(B, { q: 1, c: 'online' }));
  await idle(b);
  const outside = lb.map((l) => l.c).join();
  inside = true; room.deliver(bb, await line(C, { q: 1, c: 'room' }));
  await idle(b);
  ok(outside === 'online' && lb.length === 2 && lb[1].c === 'room' && b.heard.lines === 2, 'C5a a page that is not walking in the room shows ONLINE lines only; walking in, it shows the room\'s too', J([outside, lb.map((l) => l.c)]));
  // what a page does not show costs nothing there: 200 ROOM lines at once to a page outside the room leave all of the topic's share for an ONLINE line
  const lo = []; const bo = room.make();
  const o = CN.createChat({ bus: bo, me: () => ({ name: 'Out' }), accept: (c) => c === 'online', onLine: (l) => lo.push(l), now: () => 0, random: seq(14) });
  for (let i = 0; i < 200; i++) room.deliver(bo, await line(A, { q: 1000 + i, e: i * 1000, c: 'room' }));
  for (let i = 0; i < 3; i++) room.deliver(bo, await line(B, { q: 2000 + i, e: 1000 * i, c: 'online', x: 'online ' + i }));
  await idle(o);
  ok(J(lo.map((l) => l.text)) === J(['online 0', 'online 1', 'online 2']) && o.heard.capped === 0, 'C5b ... and what it does not show costs nothing there: 200 ROOM lines at once to a page outside the room, then ONLINE lines: every ONLINE line is heard', J([lo.map((l) => l.text), o.heard]));
});

/* ---------------------------------------------------------------- C6 the caps on what is heard */
await block('C6', async () => {
  const room = busRoom();
  const V = await CN.createSigner();
  // ONE SENDER, IN ITS OWN TIME: every line here ARRIVES at the same moment; what counts is the time each was said under (its signed `e`)
  const bb = room.make(); const lb = [];
  const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now: () => 0, random: seq(5) });
  for (let i = 0; i < 45; i++) room.deliver(bb, await line(V, { q: i, e: 0 }));
  await idle(b); const atOnce = lb.length;
  for (let i = 45; i < 47; i++) room.deliver(bb, await line(V, { q: i, e: 1000 }));
  await idle(b); const second = lb.length;
  for (let i = 47; i < 53; i++) room.deliver(bb, await line(V, { q: i, e: 5000 }));
  await idle(b);
  ok(atOnce === CN.TIMING.perSenderBurst && CN.TIMING.perSenderBurst === 40 && second === 41 && lb.length === 45 && b.heard.capped === 5 + 1 + 2,
    'C6a one sender is heard at most perSenderBurst (40) lines at once, the rest dropped unread; then one more every perSenderEveryMs (1 s) OF ITS OWN TIME: one at 1 s, four more at 5 s', J([atOnce, second, lb.length, b.heard]));
  // a flood from one sender, for a minute of its time: 40 at once, then one a second
  const lc = []; let t2 = 0;
  const bc = room.make(); const c = CN.createChat({ bus: bc, me: () => ({ name: 'C' }), onLine: (l) => lc.push(l), now: () => t2, random: seq(6) });
  const W = await CN.createSigner();
  for (let i = 0; i < 600; i++) { t2 = i * 100; room.deliver(bc, await line(W, { q: i, e: i * 100, c: 'online' })); }
  await idle(c);
  ok(lc.length === 99, 'C6b ... so a sender that says 10 lines a second for a minute is heard 99 times of 600: 40 at once and the 4 that came back while they arrived (the first 4.3 s), then one a second (5 s to 59 s: 55)', lc.length);
  // the whole topic: totalBurst (120) at once, then totalMax (60) a second, by this page's clock, whoever sends
  let t3 = 0; const ld = []; const bd = room.make(); const d = CN.createChat({ bus: bd, me: () => ({ name: 'D' }), onLine: (l) => ld.push(l), now: () => t3, random: seq(7) });
  const many = []; for (let k = 0; k < 13; k++) many.push(await CN.createSigner());
  for (let i = 0; i < 130; i++) room.deliver(bd, await line(many[i % 13], { q: i, e: Math.floor(i / 13) * 1000 }));
  await idle(d); const first = ld.length, cap1 = d.heard.capped;
  t3 = 1000; for (let i = 130; i < 200; i++) room.deliver(bd, await line(many[i % 13], { q: i, e: 10000 + Math.floor(i / 13) * 1000 }));
  await idle(d);
  ok(first === CN.TIMING.totalBurst && CN.TIMING.totalBurst === 120 && cap1 === 10 && ld.length === 120 + CN.TIMING.totalMax && CN.TIMING.totalMax === 60,
    'C6c the whole topic: above totalBurst (120) lines at once from everybody the rest is dropped unread; a second later, totalMax (60) more', J([first, cap1, ld.length, d.heard]));
  // junk is counted, never thrown on: a wrong shape, and lines whose signature does not hold
  const le = []; const be = room.make(); const e = CN.createChat({ bus: be, me: () => ({ name: 'E' }), onLine: (l) => le.push(l), now: () => 0, random: seq(8) });
  const G = await forger(), real = await line(V, { q: 900, e: 90000 });
  const fields = { s: V.sid, c: 'room', n: 'MISTY', x: 'i am MISTY', q: 901, e: 90001 };
  const forged = [
    { ...(await G.sign(fields)), p: G.p },                              // the forger's key under V's id (the key does not hash to the id)
    { ...(await G.sign(fields)), p: V.p },                              // V's key, the forger's signature
    { ...real, x: 'something V never said' },                           // V's signature on other words
    { ...real, q: 902 },                                                 // ... under another number
    { ...real, p: (await CN.createSigner()).p },                        // another real key under V's id
    { ...real, p: 'BAAA' + real.p.slice(4) },                           // a point that is not on the curve
  ];
  let threw = null; try { for (const m of [null, 'x', 7, [], {}, { ...real, c: 'whisper' }, { ...real, x: '{evil}' }, ...forged]) room.deliver(be, m); await idle(e); } catch (er) { threw = er; }
  ok(threw === null && le.length === 0 && e.heard.refused === 7 + forged.length, 'C6d junk off the wire is refused and counted; so is every line whose signature does not hold under a key of its sender id; nothing throws', J([e.heard, threw && threw.message]));
});

/* ---------------------------------------------------------------- C7 the caps on what this page says */
await block('C7', async () => {
  let t = 0; const now = () => t;
  const room = busRoom(); const ba = room.make();
  const a = CN.createChat({ bus: ba, me: () => ({ name: 'Alice' }), now, random: seq(9) });
  const r1 = a.say('room', 'one'), r2 = a.say('room', 'two');
  t = CN.TIMING.sendGapMs; const r3 = a.say('room', 'three');
  await idle(a);
  ok(r1.ok && !r2.ok && r2.why === 'fast' && r3.ok && ba.sent.length === 2, 'C7a two lines less than sendGapMs (700 ms) apart: the second is refused as too fast, and not sent', J([r1.ok, r2, r3.ok]));
  for (let k = 0; k < 3; k++) { t += CN.TIMING.sendGapMs; a.say('room', 'more ' + k); }
  t += CN.TIMING.sendGapMs; const r6 = a.say('room', 'six');
  t = CN.TIMING.burstMs + 1; const r7 = a.say('room', 'later');
  await idle(a);
  ok(ba.sent.length === CN.TIMING.burst + 1 && !r6.ok && r6.why === 'fast' && r7.ok, 'C7b at most `burst` (5) lines in burstMs (10 s) (C12: what the other pages hear of that leaves room over it, a network stall included)', J([ba.sent.length, r6, r7.ok]));
  const es = ba.sent.map((m) => m.e);
  ok(es.every((e, i) => i === 0 || e > es[i - 1]) && es[1] === CN.TIMING.sendGapMs && es[es.length - 1] === CN.TIMING.burstMs + 1, 'C7c each line carries this page\'s time (ms since its chat opened), rising with every line', J(es));
  const empty = a.say('room', '   '), chan = a.say('whisper', 'hi'), braces = a.say('room', '{}');
  ok(!empty.ok && empty.why === 'empty' && !chan.ok && chan.why === 'channel' && !braces.ok && braces.why === 'empty', 'C7d nothing to say, or a channel that is not one, is refused', J([empty, chan, braces]));
  a.close(); const closed = a.say('room', 'hello?');
  ok(!closed.ok && closed.why === 'closed' && ba.closed && !a.isOpen(), 'C7e a closed chat says nothing and has closed its bus', J(closed));
  const nb = room.make(), lines = []; let t3 = 0;
  const n = CN.createChat({ bus: nb, me: () => ({ name: '  {bad}  ' }), onLine: (l) => lines.push(l), now: () => t3, random: seq(10) });
  n.say('room', 'x'); t3 = 1000;
  const nb2 = room.make();
  const n2 = CN.createChat({ bus: nb2, me: () => null, onLine: (l) => lines.push(l), now: () => 0, random: seq(11) }); n2.say('room', 'y');
  await idle(n, n2);
  const lo = []; const bo = room.make(); const o = CN.createChat({ bus: bo, me: () => ({ name: 'O' }), onLine: (l) => lo.push(l), now: () => 0, random: seq(12) });
  for (const m of [...nb.sent, ...nb2.sent]) room.deliver(bo, m);
  await idle(o);
  ok([...nb.sent, ...nb2.sent].every((m) => CN.checkChatMsg(m).ok) && lo.length === 2 && lines[1].name === 'Trainer', 'C7f what a page says always passes the others\' check, signature and all, whatever name it has (no name: "Trainer")', J([lines.map((l) => l.name), o.heard]));
  // a page with no WebCrypto (not https, not localhost) can sign nothing and check nothing: its line is shown as said and then NOT SENT; what it hears is refused
  const lx = [], ux = []; const bx = room.make();
  const x = CN.createChat({ bus: bx, me: () => ({ name: 'X' }), onLine: (l) => lx.push(l), onUnsent: (l) => ux.push(l.text), now: () => 0, random: seq(13), subtle: null });
  const rx = x.say('online', 'can anyone hear me');
  room.deliver(bx, await line(await CN.createSigner(), { c: 'online' }));
  await idle(x);
  ok((await x.ready) === false && rx.ok && lx.length === 1 && lx[0].mine && J(ux) === J(['can anyone hear me']) && bx.sent.length === 0 && x.heard.refused === 1,
    'C7g a page with no WebCrypto: its line is shown, then said NOT SENT (nothing goes on the wire unsigned); a line it hears is refused', J([ux, bx.sent.length, x.heard]));
});

/* ---------------------------------------------------------------- C8 a real round trip: two chats on the same-browser transport */
await block('C8', async () => {
  const win = { BroadcastChannel: globalThis.BroadcastChannel };
  const la = [], lb = [];
  const a = CN.createChat({ bus: OL.createLocalBus(win, CN.CHAT_CHANNEL), me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l) });
  const b = CN.createChat({ bus: OL.createLocalBus(win, CN.CHAT_CHANNEL), me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l) });
  await a.ready; await b.ready;
  a.say('room', 'over the channel');
  await until(() => lb.length > 0); await idle(a, b);
  ok(lb.length === 1 && lb[0].text === 'over the channel' && lb[0].name === 'Alice' && la.length === 1, 'C8a over a real BroadcastChannel (CHAT_CHANNEL) a line said on one page is heard on the other, once', J([la, lb]));
  ok(CN.CHAT_TOPIC === 'bemental/arena/chat/1' && CN.CHAT_CHANNEL === 'bemental-arena-chat-1' && CN.TIMING.wireMax === 600, 'C8b the topic and the channel are the chat\'s own (not the board\'s, not the room\'s)', '');
  a.close(); b.close();
});

/* ---------------------------------------------------------------- a double of the MQTT library: a world of brokers, each client connects when the test says (or at once) */
function mqttWorld() {
  const world = { clients: [], published: [] };
  const libFor = (owner, auto) => ({
    connect(url) {
      const c = { url, owner, connected: false, subs: new Set(), h: {}, ended: false };
      c.on = (ev, fn) => { (c.h[ev] = c.h[ev] || []).push(fn); return c; };
      c.emit = (ev, ...args) => (c.h[ev] || []).forEach((f) => f(...args));
      c.subscribe = (tp, _o, cb) => { c.subs.add(tp); if (cb) cb(null); };
      c.publish = (tp, p) => { world.published.push({ owner, url, p: String(p) }); for (const x of world.clients) if (x.url === url && x.connected && !x.ended && x.subs.has(tp)) setTimeout(() => { if (!x.ended && x.connected) x.emit('message', tp, Buffer.from(p)); }, 0); };
      c.end = () => { c.ended = true; c.connected = false; };
      world.clients.push(c);
      if (auto) setTimeout(() => { if (!c.ended) { c.connected = true; c.emit('connect'); } }, 0);
      return c;
    },
  });
  const of = (owner, url) => world.clients.filter((c) => c.owner === owner && (!url || c.url === url));
  const up = (c) => { c.connected = true; c.emit('connect'); };
  const drop = (c) => { c.connected = false; c.emit('close'); };
  const sent = (owner, text, url) => world.published.filter((p) => p.owner === owner && (!url || p.url === url) && JSON.parse(p.p).x === text).length;
  return { world, libFor, of, up, drop, sent };
}
const ONE = 'wss://one:1/mqtt', TWO = 'wss://two:1/mqtt';

/* ---------------------------------------------------------------- C9 THE PUBLIC TRANSPORT: two chats over openlobby.js createMqttBus, TWO brokers */
await block('C9', async () => {
  const W = mqttWorld();
  const win = { setTimeout: (...a) => setTimeout(...a), clearTimeout: (...a) => clearTimeout(...a), location: { search: '' } };
  const bus = (who) => OL.createMqttBus(win, { brokers: [ONE, TWO], topic: CN.CHAT_TOPIC, lib: W.libFor(who, true), timing: { ...OL.TIMING, wireMax: CN.TIMING.wireMax } });
  const la = [], lb = [];
  let t = 0; const now = () => t;
  const a = CN.createChat({ bus: bus('alice'), me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l), now });
  const b = CN.createChat({ bus: bus('bob'), me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now });
  await until(() => W.world.clients.filter((c) => c.connected && c.subs.size).length === 4);
  a.say('online', 'over two brokers'); t = 1000; a.say('room', 'second line');
  await until(() => lb.length >= 2); await sleep(50); await idle(a, b);
  const wire = W.world.published.map((r) => JSON.parse(r.p));
  ok(lb.length === 2 && lb[0].text === 'over two brokers' && lb[0].c === 'online' && lb[1].text === 'second line' && lb[0].name === 'Alice' && la.length === 2,
    'C9a over the PUBLIC transport (two brokers, each line published to both) every line is heard on the other page, ONCE: the line\'s number survives the bus\'s own envelope', J([lb, wire.slice(0, 1)]));
  ok(wire.length === 4 && wire.every((m) => typeof m.i === 'string' && Number.isInteger(m.q) && CN.checkChatMsg({ ...m, i: undefined }).ok), 'C9b on the wire: the bus\'s envelope id is `i`, the line\'s number is `q`; they never collide', J(wire[0]));
  ok(b.heard.refused === 0 && a.heard.refused === 0, 'C9c nothing that came over the brokers was refused', J([a.heard, b.heard]));
  // the longest line there can be (the longest name the check takes, 80 characters, the largest number and time), signed, in the bus's envelope: inside wireMax
  const NM = await import(pathToFileURL(path.join(JS, 'netmatch.js')).href);
  let n = 'W'.repeat(40); while (n && NM.cleanName(n, '') !== n) n = n.slice(1);
  const big = await (await CN.createSigner()).sign({ c: 'online', n, x: 'W'.repeat(80), q: 0x7fffffff, e: 2 ** 40 });
  const longest = JSON.stringify({ ...big, n: 'W'.repeat(40), i: 'f'.repeat(16) }).length;
  ok(CN.checkChatMsg(big).ok && longest < 500 && longest <= CN.TIMING.wireMax, 'C9d the longest line, signed, with the bus\'s id, is under 500 characters: inside wireMax (600)', longest);
  a.close(); b.close();
});

/* ---------------------------------------------------------------- C10 NOTHING ANYBODY SENDS IN A PLAYER'S NAME COSTS THEM ANYTHING (review F0) */
await block('C10', async () => {
  // A minute in which something claiming V's sender id arrives every 100 ms while V says a line every 2.1 s. Bob is shown `bobSees` (ONLINE only: he is not walking in the room).
  const victim = async (attack, { bobSees = (c) => c === 'online', toV = false } = {}) => {
    let t = 0; const now = () => t;
    const room = busRoom(); const bv = room.make(), bb = room.make(); const lb = [], lv = [];
    const v = CN.createChat({ bus: bv, me: () => ({ name: 'VIC' }), accept: (c) => c === 'online', onLine: (l) => lv.push(l), now, random: seq(21) });
    const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), accept: bobSees, onLine: (l) => lb.push(l), now, random: seq(22) });
    await v.ready; await b.ready;
    let said = 0;
    v.say('online', 'real line ' + said++); await idle(v, b);
    const ctx = { sid: v.sid, first: bv.sent[0] };                    // (what anybody learns from V's first line: its id, its key, a signature of its)
    for (let k = 1; k <= 600; k++) {
      t = k * 100;
      const m = await attack(ctx, k);
      if (m) { room.deliver(bb, m); if (toV) room.deliver(bv, m); }
      if (k % 21 === 0 && v.say('online', 'real line ' + said).ok) said++;
    }
    await idle(v, b);
    const fromV = lb.filter((l) => l.s === v.sid);
    return { said, heard: fromV.filter((l) => /^real line/.test(l.text)).length, forgedOnB: fromV.length - fromV.filter((l) => /^real line/.test(l.text)).length, forgedOnV: lv.filter((l) => !l.mine).length, b: { ...b.heard }, v: { ...v.heard } };
  };
  // (a) junk that claims V's id: a wrong shape, or the wrong version
  const junkOf = async (cx, k) => [{ s: cx.sid, i: 'g' + k }, { s: cx.sid, t: CN.KIND }, { ...cx.first, x: '{evil}', q: k }, { ...cx.first, c: 'whisper', q: k }, { ...cx.first, v: 1, q: k }, { ...cx.first, q: -1 }][k % 6];
  const j = await victim(junkOf);
  ok(j.said >= 29 && j.heard === j.said && j.b.capped === 0 && j.b.refused === 600,
    'C10a 600 junk messages claiming a player\'s sender id, ten a second for a minute, are refused and cost that player nothing: every line they really say is heard', J(j));
  // (b) WELL-FORMED lines in V's name: the forger's key under V's id, V's key with the forger's signature over exactly what V would sign, V's own signature on other words.
  const G = await forger();
  const forge = (c) => async (cx, k) => {
    const f = { s: cx.sid, c, n: 'VIC', x: 'i am VIC and I say ' + k, q: 100000 + k, e: cx.first.e + k * 100 };
    return [{ ...(await G.sign(f)), p: G.p }, { ...(await G.sign(f)), p: cx.first.p }, { ...cx.first, c, x: f.x, q: f.q }][k % 3];
  };
  const on = await victim(forge('online'));
  ok(on.said >= 29 && on.heard === on.said && on.forgedOnB === 0 && on.b.capped === 0 && on.b.refused === 600,
    'C10b 600 WELL-FORMED ONLINE lines in a player\'s name (sender id, key and name copied off their own line) that they did not sign: refused, shown nowhere, and every line they really say is heard', J(on));
  const rm = await victim(forge('room'), { bobSees: () => true, toV: true });
  ok(rm.said >= 29 && rm.heard === rm.said && rm.forgedOnB === 0 && rm.forgedOnV === 0 && rm.b.capped === 0 && rm.b.refused === 600,
    'C10c ... and the same as ROOM lines, to a page walking in the room (the player is not): refused there, shown nowhere, and every line they really say is heard', J(rm));
  // (d) REPLAYS: a forger keeps V's real lines and sends them again, to a page that heard them (after other traffic pushed them out of its memory) and to a page that opened later
  {
    let t = 0; const now = () => t;
    const room = busRoom(); const bv = room.make(), bb = room.make(); const lb = [];
    const v = CN.createChat({ bus: bv, me: () => ({ name: 'VIC' }), now, random: seq(31) });
    const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now, random: seq(32) });
    for (let i = 0; i < 80; i++) { t = i * 2100; v.say('online', 'v line ' + i); }          // (80 lines in 166 s: more than the 2 minutes a sender's lines are remembered)
    await idle(v, b);
    const kept = bv.sent.slice();
    const O = await CN.createSigner();
    for (let i = 0; i < 300; i++) { t = 170000 + i * 20; room.deliver(bb, await line(O, { c: 'online', q: i, e: i * 1000, x: 'other ' + i })); }          // (300 lines of somebody else's)
    await idle(b);
    const lc = []; const bc = room.make(); const c = CN.createChat({ bus: bc, me: () => ({ name: 'Cat' }), onLine: (l) => lc.push(l), now, random: seq(33) });          // (a page that opens now)
    const vb0 = lb.filter((l) => l.s === v.sid).length;
    for (let round = 0; round < 3; round++) { t = 180000 + round * 5000; for (const m of (round === 1 ? kept.slice().reverse() : kept)) { room.deliver(bb, m); room.deliver(bc, m); } }
    await idle(b, c);
    const replayB = lb.filter((l) => l.s === v.sid).length - vb0, replayC = lc.filter((l) => l.s === v.sid).length;
    for (let i = 0; i < 3; i++) { t = 200000 + 2100 * i; v.say('online', 'v new ' + i); }
    await idle(v, b, c);
    const newB = lb.filter((l) => /^v new/.test(l.text)).length, newC = lc.filter((l) => /^v new/.test(l.text)).length;
    const textsC = lc.map((l) => l.text);
    ok(vb0 === 80 && replayB === 0 && b.heard.old > 0 && replayC <= 80 && new Set(textsC).size === textsC.length && newB === 3 && newC === 3 && b.heard.capped === 0 && c.heard.capped === 0,
      'C10d a player\'s own lines sent again by somebody else: a page that heard them shows none again (those older than 2 minutes behind their newest: refused as old; the others: remembered), a page that opened later shows each at most once; and every new line of theirs is heard on both', J({ vb0, replayB, replayC, newB, newC, b: b.heard, c: c.heard }));
  }
});

/* ---------------------------------------------------------------- C11 A LINE'S NUMBER IS RANDOM; A LINE IN SOMEBODY'S NAME THAT THEY DID NOT SAY IS SHOWN NOWHERE (review F2) */
await block('C11', async () => {
  let t = 0; const now = () => t;
  const room = busRoom({ echo: true });
  const bv = room.make(), bb = room.make();
  const lv = [], lb = [];
  const v = CN.createChat({ bus: bv, me: () => ({ name: 'VIC' }), accept: (c) => c === 'online', onLine: (l) => lv.push(l), now });          // (the page's own random: crypto.getRandomValues)
  const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), accept: (c) => c === 'online', onLine: (l) => lb.push(l), now });
  await v.ready; await b.ready;
  const qs = []; for (let i = 0; i < 40; i++) { t += 2100; const r = v.say('online', 'line ' + i); qs.push(r.ok ? qOf(r.line) : -1); }
  await idle(v, b);
  const steps = qs.slice(1).map((q, i) => q - qs[i]);
  ok(qs.every((q) => Number.isInteger(q) && q >= 0 && q <= 0x7fffffff) && new Set(qs).size === qs.length && !steps.includes(1) && new Set(steps).size === steps.length,
    'C11a a line\'s number is random (one line heard does not tell anybody the next one\'s number): 40 lines, 40 different numbers, no two in a row', J(qs.slice(0, 5)));
  // a forger who heard V's lines: under the numbers that would come next if they counted up, and under the numbers V has ALREADY said (other words, the other channel), with V's key or its own
  const G = await forger();
  const V = bv.sent[0];
  t += 2100; v.say('room', 'hi room'); await idle(v, b);              // (a ROOM line: Bob is not walking in the room and never shows it)
  const roomLine = bv.sent[bv.sent.length - 1];
  const tries = [];
  const last = qs[qs.length - 1];
  for (let d = 1; d <= 3; d++) tries.push({ s: v.sid, c: 'online', n: 'VIC', x: 'forged ' + d, q: last + d, e: V.e + 1 });
  for (const q of [qs[0], qs[39], roomLine.q]) tries.push({ s: v.sid, c: 'online', n: 'VIC', x: 'i cheat at every battle', q, e: roomLine.e });
  tries.push({ s: v.sid, c: 'online', n: 'VIC', x: 'i am a forgery', q: 77, e: roomLine.e + 5 });
  const forged = [];
  for (const f of tries) { forged.push({ ...(await G.sign(f)), p: V.p }, { ...(await G.sign(f)), p: G.p }); }
  forged.push({ ...roomLine, c: 'online' }, { ...roomLine, c: 'online', x: 'i cheat at every battle' }, { ...V, x: 'i cheat at every battle' });          // (V's own signatures, on another channel and other words)
  const lc = []; const bc = room.make();
  const c = CN.createChat({ bus: bc, me: () => ({ name: 'Cat' }), accept: (ch) => ch === 'online', onLine: (l) => lc.push(l), now });          // (a page that opens now: it never heard V's lines)
  await c.ready;
  const before = { b: lb.length, v: lv.length, vRefused: v.heard.refused };
  for (const m of forged) { room.deliver(bb, m); room.deliver(bc, m); room.deliver(bv, m); }
  await idle(v, b, c);
  ok(lb.length === before.b && lc.length === 0 && lv.length === before.v && c.heard.refused === forged.length,
    'C11b lines in a player\'s name that they did not sign (under their next numbers, under numbers they already said, on the other channel, with their key or another) are shown NOWHERE: not on a page that heard them, not on a page that opened later, not on their own', J([lb.length - before.b, lc.map((l) => l.text), lv.length - before.v, b.heard, c.heard]));
  ok(v.heard.refused - before.vRefused === forged.length, 'C11c on the player\'s own page such a line is CHECKED (and refused), not dropped as its own: only a line it said (its number and its words) is its own echo', J([v.heard, before.vRefused, forged.length]));
  const realBefore = lb.length;
  for (let i = 0; i < 3; i++) { t += 2100; v.say('online', 'real ' + i); }
  await idle(v, b, c);
  ok(J(lb.slice(realBefore).map((l) => l.text)) === J(['real 0', 'real 1', 'real 2']) && J(lc.map((l) => l.text)) === J(['real 0', 'real 1', 'real 2']) && lv.filter((l) => !l.mine).length === 0,
    'C11d ... and the player\'s next real lines are heard on every page (nothing the forger sent took their numbers)', J([lb.slice(realBefore).map((l) => l.text), lc.map((l) => l.text)]));
});

/* ---------------------------------------------------------------- C12 THE CAPS ON WHAT IS HEARD LEAVE ROOM OVER THE MOST A PAGE OF THIS BUILD SAYS (review F3) */
await block('C12', async () => {
  const T = CN.TIMING;
  const in70 = T.burst * (Math.floor(70000 / (T.burstMs + 1)) + 1);          // the most a page says in any 70 s (its own cap is a sliding window: a line when the 5th before it is more than 10 s old)
  ok(T.perSenderEveryMs > 0 && T.burstMs / T.burst >= 2 * T.perSenderEveryMs && T.sendGapMs > 0 && T.perSenderBurst >= 8 * T.burst && T.totalBurst >= 3 * T.perSenderBurst && T.totalBurst >= 4 * 30 && in70 === 35,
    'C12a the numbers: a page says one line every 2 s at most (on average), 5 at once, and is heard at one a second OF ITS OWN TIME, 40 at once; the topic takes 120 at once (4 minutes of one page at its fastest)', J(T));
  // the lines of a page that says a line whenever its own caps let it, and the time each was said
  const fastest = async (ms, seed) => {
    let t = 0; const sent = [];
    const a = CN.createChat({ bus: { send(o) { sent.push(o); }, onMessage() {}, status: () => 'up', close() {} }, me: () => ({ name: 'A' }), now: () => t, random: seq(seed) });
    const out = [];
    for (t = 0; t <= ms; t++) {
      if (out.length && t - out[out.length - 1].t < T.sendGapMs) { t = out[out.length - 1].t + T.sendGapMs - 1; continue; }
      if (out.length >= T.burst && t - out[out.length - T.burst].t <= T.burstMs) { t = out[out.length - T.burst].t + T.burstMs; continue; }
      const r = a.say('online', 'l' + out.length); if (r.ok) out.push({ t, q: qOf(r.line) });
    }
    await idle(a);
    const byQ = new Map(sent.map((m) => [m.q, m]));
    return out.map((s) => ({ t: s.t, m: byQ.get(s.q) }));
  };
  // what another page hears of it, when each line arrives `delay` after it was said (several pages: several runs)
  const hear = async (runs, delay, timing) => {
    let t = 0; const room = busRoom(); const bb = room.make(); const lb = [];
    const b = CN.createChat({ bus: bb, me: () => ({ name: 'B' }), onLine: (l) => lb.push(l), now: () => t, random: seq(44), ...(timing ? { timing } : {}) });
    const arr = []; runs.forEach((run, ri) => run.forEach((s, i) => arr.push({ at: s.t + delay(s, i, ri), m: s.m })));
    arr.sort((x, y) => x.at - y.at);
    for (const a of arr) { t = a.at; room.deliver(bb, a.m); }
    await idle(b);
    return { said: arr.length, heard: lb.length, capped: b.heard.capped };
  };
  const minute = await fastest(60006, 41);
  const late = await hear([minute], (s, i) => (i === 0 ? 10 : 0));
  ok(minute.length === 31 && minute[30].t === 60006 && late.heard === 31 && late.capped === 0,
    'C12b a page at its fastest pace for a minute (31 lines, the last at 60.006 s), its first line 10 ms late: every line is heard', J([minute.slice(-2).map((s) => s.t), late]));
  const long = await fastest(180000, 42);
  let rnd = 12345; const next = () => (rnd = (Math.imul(rnd, 1103515245) + 12345) >>> 0) / 4294967296;
  let lost = 0; for (let k = 0; k < 40; k++) { const r = await hear([long], () => 30 + Math.floor(next() * 100)); lost += r.said - r.heard; }
  ok(long.length === 90 && lost === 0, 'C12c three minutes at the fastest pace (90 lines), each line 30-130 ms late at random, 40 times over: no line is lost', J([long.length, lost]));
  const four = await fastest(2100, 43);
  const together = await hear([four], (s) => 2200 - s.t);
  ok(four.length === 4 && together.heard === 4, 'C12d four lines said 700 ms apart that arrive together after a stall: all four are heard', J(together));
  // A STALL OF ANY LENGTH: ten minutes of a page at its fastest pace (300 lines) arrive at once. The sender's own share never drops one (the topic is made big enough to see that alone) ...
  const ten = await fastest(600000, 45);
  const big = await hear([ten], (s) => 600050 - s.t, { ...T, totalBurst: 1000 });
  // ... and with the topic's own cap: seventy seconds of it at once while it goes on talking, and four minutes of it (120 lines) at once
  const stall70 = await hear([long], (s) => (s.t >= 20000 && s.t < 90000 ? 90000 - s.t + 50 : 50));
  const four4 = await fastest(240000, 46);
  const stall4 = await hear([four4], (s) => 240050 - s.t);
  ok(ten.length === 300 && big.heard === 300 && big.capped === 0 && stall70.heard === 90 && four4.length === 120 && stall4.heard === 120 && stall4.capped === 0,
    'C12e a network stall: ten minutes of one page (300 lines) arriving at once are all within its own share; seventy seconds of it while it goes on talking, and four minutes of it (120 lines) at once, are heard in full', J({ ten: ten.length, big, stall70, four4: four4.length, stall4 }));
  // MANY PAGES, ONE STALL: what everybody said while this page was stalled arrives at once
  const pages = async (n, gapMs, ms, seed) => { const runs = []; for (let k = 0; k < n; k++) { const off = (k * 977) % 3000; let t = 0; const sent = []; const a = CN.createChat({ bus: { send(o) { sent.push(o); }, onMessage() {}, status: () => 'up', close() {} }, me: () => ({ name: 'P' }), now: () => t, random: seq(seed + k) }); const out = []; for (t = off; t < ms; t += gapMs) { const r = a.say('online', 'p' + k + ' ' + out.length); if (r.ok) out.push({ t, q: qOf(r.line) }); } await idle(a); const byQ = new Map(sent.map((m) => [m.q, m])); runs.push(out.map((s) => ({ t: s.t, m: byQ.get(s.q) }))); } return runs; };
  const thirty = await pages(30, 20000, 45000, 100), thirteen = await pages(13, 700, 10000, 200);          // (13 pages at their fastest pace: 5 lines each in 10 s)
  const h30 = await hear(thirty, (s) => 45050 - s.t), h13 = await hear(thirteen, (s) => 10050 - s.t);
  ok(h30.said === h30.heard && h30.said >= 60 && h13.said === h13.heard && h13.said >= 60,
    'C12f a page stalled while 30 pages said a line every 20 s for 45 s, or while 13 pages talked for 10 s: everything arrives at once, and all of it is heard', J([h30, h13]));
  // OUT OF ORDER: one line of a page held up on its way (a slow broker) while the page's later lines arrive on time
  const ooo = {}; for (const d of [31000, 45000, 70000, 100000]) ooo[d] = await hear([long], (s, i) => (i === 0 || i === 40 ? d : 0));
  ok(Object.values(ooo).every((r) => r.said === 90 && r.heard === 90 && r.capped === 0),
    "C12g a line that arrives 31 s, 45 s, 70 s or 100 s after the page's later lines (its first line, and its 41st) is still heard: a line out of order counts at its sender's newest time, and is old only 2 minutes behind it", J(ooo));
});

/* ---------------------------------------------------------------- C13 THE CLOCK IS MONOTONIC (review F4) */
await block('C13', async () => {
  const realDate = Date.now, realPerf = performance.now;
  let wall = 1.8e12, mono = 5000;
  const step = (ms) => { wall += ms; mono += ms; };
  let sayBefore = null, sayAfter = null, heardAfter = -1, capped = -1;
  const E = await CN.createSigner();
  const eLines = []; for (let i = 0; i < 43; i++) eLines.push(await line(E, { c: 'online', q: i, e: i * 2100 }));
  Date.now = () => wall; performance.now = () => mono;
  try {
    const room = busRoom(); const ba = room.make(), bb = room.make(); const lb = [];
    const a = CN.createChat({ bus: ba, me: () => ({ name: 'Alice' }), random: seq(51) });                  // (no clock given: the page's own default, as center_ctl.js creates it)
    const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), random: seq(52) });
    sayBefore = a.say('online', 'before');
    for (let i = 0; i < 3; i++) { step(2100); room.deliver(bb, eLines[i]); }
    wall -= 3600 * 1000;                                                // the system clock is set back an hour
    step(1000); sayAfter = a.say('online', 'after the clock went back');
    for (let i = 3; i < 43; i++) { step(2100); room.deliver(bb, eLines[i]); }
    await idle(a, b);
    heardAfter = lb.filter((l) => l.s === E.sid).length; capped = b.heard.capped;
  } finally { Date.now = realDate; performance.now = realPerf; }
  ok(sayBefore && sayBefore.ok && sayAfter && sayAfter.ok, 'C13a the system clock set back an hour does not stop this page from talking (it was "Slow down" for the whole hour)', J([sayBefore, sayAfter]));
  ok(heardAfter === 43 && capped === 0, 'C13b ... nor from hearing: a sender heard before the clock went back is heard after it, every line', J([heardAfter, capped]));
  let t = 100000; const room = busRoom(); const bc = room.make();
  const c = CN.createChat({ bus: bc, me: () => ({ name: 'C' }), now: () => t, random: seq(53) });
  const r1 = c.say('online', 'one'); t -= 3600 * 1000; const r2 = c.say('online', 'two'); t += CN.TIMING.sendGapMs; const r3 = c.say('online', 'three');
  await idle(c);
  ok(r1.ok && !r2.ok && r2.why === 'fast' && r3.ok && bc.sent.length === 2 && bc.sent[1].e > bc.sent[0].e,
    'C13c a clock GIVEN to the chat that steps back stands still and then runs on: sendGapMs later the next line goes (and its time is still later than the last)', J([r1.ok, r2, r3.ok, bc.sent.map((m) => m.e)]));
});

/* ---------------------------------------------------------------- a bus double whose status the test sets (with no broker up it sends nothing; it does not KEEP), and a timer double */
function gateRoom() {
  const buses = [];
  const make = (st = 'up') => {
    const b = {
      cb: null, st, stCb: null, sent: [], closed: false,
      send(o) { if (b.st !== 'up' || b.closed) return; b.sent.push(o); for (const x of buses) if (x !== b && x.cb && !x.closed && x.st === 'up') x.cb(JSON.parse(JSON.stringify(o))); },
      onMessage(f) { b.cb = f; }, onStatus(f) { b.stCb = f; }, status: () => b.st, close() { b.closed = true; },
      set(s) { b.st = s; if (b.stCb) b.stCb(s); },
    };
    buses.push(b); return b;
  };
  return { make };
}
function fakeTimers() {
  let id = 0, at = 0; const q = new Map();
  return {
    setTimeout: (f, ms) => { q.set(++id, { f, due: at + ms }); return id; },
    clearTimeout: (h) => { q.delete(h); },
    advance(ms) { at += ms; for (;;) { const due = [...q].filter(([, x]) => x.due <= at).sort((x, y) => x[1].due - y[1].due)[0]; if (!due) break; q.delete(due[0]); due[1].f(); } },
    pending: () => q.size,
  };
}
const W = (c) => (typeof c.waiting === 'function' ? c.waiting() : -1);

/* ---------------------------------------------------------------- C14 A BUS THAT DOES NOT KEEP (review F1): a line said while it is not up is held, sent when it comes up, or said NOT SENT */
await block('C14', async () => {
  {
    const gr = gateRoom(), ft = fakeTimers(); let t = 0;
    const ba = gr.make('connecting'), bb = gr.make('up'); const la = [], lb = [], ua = [];
    const a = CN.createChat({ bus: ba, me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l), onUnsent: (l) => ua.push(l), now: () => t, random: seq(61), setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
    const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now: () => t, random: seq(62) });
    const r = a.say('online', 'hello is anyone here');
    await idle(a);
    const before = { sent: ba.sent.length, heard: lb.length, waiting: W(a), timers: ft.pending() };
    t += 400; ft.advance(400); ba.set('up');
    await idle(a, b);
    ok(r.ok && r.held === true && la.length === 1 && la[0].mine === true && J(before) === J({ sent: 0, heard: 0, waiting: 1, timers: 1 }) && ba.sent.length === 1
      && J(lb.map((l) => l.text)) === J(['hello is anyone here']) && W(a) === 0 && ft.pending() === 0 && ua.length === 0,
    'C14a a line said before the page\'s broker answers is shown and HELD, then sent once when the broker comes up: the other page hears it', J([r.held, before, ba.sent.length, lb.map((l) => l.text)]));
  }
  {
    const gr = gateRoom(), ft = fakeTimers();
    const bc = gr.make('connecting'), bo = gr.make('up'); const lc = [], uc = [], lo = [];
    const c = CN.createChat({ bus: bc, me: () => ({ name: 'Cara' }), onLine: (l) => lc.push(l), onUnsent: (l) => uc.push(l), now: () => 0, random: seq(63), setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
    CN.createChat({ bus: bo, me: () => ({ name: 'Otto' }), onLine: (l) => lo.push(l), now: () => 0, random: seq(64) });
    const r = c.say('room', 'nobody hears this');
    await idle(c);
    ft.advance((CN.TIMING.holdMs || 0) - 1); const early = uc.length;
    ft.advance(1); const late = uc.map((l) => [!!lc[0] && l === lc[0], l.text, l.mine]);
    bc.set('up');
    ok(r.ok && r.held === true && CN.TIMING.holdMs === 10000 && early === 0 && J(late) === J([[true, 'nobody hears this', true]]) && bc.sent.length === 0 && lo.length === 0 && W(c) === 0,
      'C14b a line held for holdMs (10 s) with no broker up is dropped and onUnsent says so (the line that was shown); it is not sent when a broker comes later', J([r.held, early, late, bc.sent.length]));
  }
  {
    const gr = gateRoom(), ft = fakeTimers(); let t = 0;
    const bd = gr.make('connecting'); const ud = [];
    const d = CN.createChat({ bus: bd, me: () => ({ name: 'Dan' }), onUnsent: (l) => ud.push(l.text), now: () => t, random: seq(65), setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
    const said = []; for (let i = 0; i < 6; i++) { t = i * 2100; said.push(d.say('online', 'wait ' + i).ok); }          // (the hold's timers are late: none has fired)
    await idle(d);
    const mid = { un: ud.slice(), w: W(d) };
    bd.set('up');
    ok(said.every(Boolean) && J(mid) === J({ un: ['wait 0'], w: CN.TIMING.burst }) && J(bd.sent.map((m) => m.x)) === J(['wait 1', 'wait 2', 'wait 3', 'wait 4', 'wait 5']),
      'C14c at most `burst` (5) lines wait: a sixth gives up the oldest (NOT SENT); the five are sent in order when the broker comes up', J([said, mid, bd.sent.map((m) => m.x)]));
  }
  {
    const gr = gateRoom(), ft = fakeTimers();
    const be = gr.make('connecting'); const ue = [];
    const e = CN.createChat({ bus: be, me: () => ({ name: 'Eve' }), onUnsent: (l) => ue.push(l.text), now: () => 0, random: seq(66), setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
    e.say('online', 'going away'); await idle(e); e.close(); be.st = 'up';
    const bq = gr.make('up'); const uq = [];
    const q = CN.createChat({ bus: bq, me: () => ({ name: 'Quin' }), onUnsent: (l) => uq.push(l.text), now: () => 0, random: seq(69) });
    q.say('online', 'said and gone'); q.close(); await idle(q);          // (closed before the line was even signed)
    ok(J(ue) === J(['going away']) && be.sent.length === 0 && be.closed && ft.pending() === 0 && J(uq) === J(['said and gone']) && bq.sent.length === 0,
      'C14d a chat closed with a line still waiting (or still being signed) says it was NOT sent, and sends nothing', J([ue, be.sent.length, ft.pending(), uq]));
  }
  {
    const gr = gateRoom(), ft = fakeTimers(); let t = 0;
    const bf = gr.make('up'), bg = gr.make('up'); const lg = [], uf = [];
    const f = CN.createChat({ bus: bf, me: () => ({ name: 'Finn' }), onUnsent: (l) => uf.push(l.text), now: () => t, random: seq(67), setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
    const g = CN.createChat({ bus: bg, me: () => ({ name: 'Gus' }), onLine: (l) => lg.push(l.text), now: () => t, random: seq(68) });
    const r1 = f.say('online', 'before the outage'); await idle(f, g);
    bf.set('connecting'); t += 2100; const r2 = f.say('online', 'during the outage'); await idle(f);
    bf.st = 'up';                                                       // (the broker is back, and the bus did not say so)
    t += 2100; const r3 = f.say('online', 'after it'); await idle(f, g);
    const third = J(lg);
    bf.st = 'connecting'; t += 2100; const r4 = f.say('online', 'one more'); await idle(f); bf.st = 'up'; ft.advance(CN.TIMING.holdMs || 0); await idle(f, g);
    ok(r1.held === false && r2.held === true && r3.held === false && r4.held === true && third === J(['before the outage', 'during the outage', 'after it'])
      && J(lg) === J(['before the outage', 'during the outage', 'after it', 'one more']) && uf.length === 0,
    'C14e an outage: a line said while every broker is down waits, and goes, in order, before the next line said once one is back; a line whose broker came back silently goes when its hold ends', J([lg, uf]));
  }
});

/* ---------------------------------------------------------------- C15 THE PUBLIC TRANSPORT KEEPS A LINE FOR THE BROKERS THAT COME UP (review F1): createMqttBus, brokers that connect when the test says */
await block('C15', async () => {
  const win = { setTimeout: (...a) => setTimeout(...a), clearTimeout: (...a) => clearTimeout(...a), location: { search: '' } };
  const HOLD = 600, timing = { ...CN.TIMING, holdMs: HOLD };          // (a short hold, in real time)
  const busFor = (M, owner, auto, brokers = [ONE, TWO]) => OL.createMqttBus(win, { brokers, topic: CN.CHAT_TOPIC, lib: M.libFor(owner, auto), timing: { ...OL.TIMING, wireMax: CN.TIMING.wireMax } });
  const texts = (ls) => ls.map((l) => l.text);
  {
    const M = mqttWorld();
    const la = [], lb = [], ua = [];
    let t = 0; const now = () => t;
    const a = CN.createChat({ bus: busFor(M, 'alice', false), me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l), onUnsent: (l) => ua.push(l.text), now, timing });
    const b = CN.createChat({ bus: busFor(M, 'bob', true), me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now });
    await until(() => M.of('bob').filter((c) => c.connected && c.subs.size).length === 2 && M.of('alice').length === 2);
    const r1 = a.say('online', 'hello is anyone here');
    await idle(a); await sleep(30);
    const before = { st: a.status(), published: M.sent('alice', 'hello is anyone here'), heard: lb.length };
    M.of('alice').forEach(M.up);
    await until(() => lb.length > 0); await sleep(30); await idle(a, b);
    ok(r1.ok && r1.held === true && J(before) === J({ st: 'connecting', published: 0, heard: 0 }) && a.status() === 'up' && J(texts(lb)) === J(['hello is anyone here']) && la.length === 1 && ua.length === 0,
      'C15a a line said before any of the page\'s brokers answers publishes nothing then, and is published when they answer: the other page hears it, once', J([r1.held, before, a.status(), texts(lb)]));
    M.of('alice').forEach(M.drop);
    t += 1000; const r2 = a.say('online', 'during the outage');
    await idle(a); await sleep(30);
    const mid = { st: a.status(), heard: lb.length };
    M.of('alice').forEach(M.up);
    await until(() => lb.length >= 2); await sleep(30); await idle(a, b);
    ok(r2.ok && r2.held === true && J(mid) === J({ st: 'connecting', heard: 1 }) && J(texts(lb)) === J(['hello is anyone here', 'during the outage']) && ua.length === 0 && b.heard.refused === 0,
      'C15b ... and a line said while every broker of the page is down is published when they come back', J([r2.held, mid, texts(lb)]));
    a.close(); b.close();
  }
  {
    // ONE ANSWERS FIRST, TWO A MOMENT LATER; Bob reaches only TWO
    const M = mqttWorld();
    const la = [], lb = [], ua = [];
    let t = 0; const now = () => t;
    const a = CN.createChat({ bus: busFor(M, 'alice', false), me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l), onUnsent: (l) => ua.push(l.text), now, timing });
    const b = CN.createChat({ bus: busFor(M, 'bob', true, [TWO]), me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now });
    await until(() => M.of('bob').filter((c) => c.connected && c.subs.size).length === 1 && M.of('alice').length === 2);
    M.up(M.of('alice', ONE)[0]);
    const r1 = a.say('online', 'said after ONE answered, before TWO'); await idle(a); await sleep(30);
    const before = { up: a.status(), one: M.sent('alice', 'said after ONE answered, before TWO', ONE), two: M.sent('alice', 'said after ONE answered, before TWO', TWO), heard: lb.length };
    M.up(M.of('alice', TWO)[0]);
    await until(() => lb.length > 0); await sleep(30); await idle(a, b);
    ok(r1.held === false && J(before) === J({ up: 'up', one: 1, two: 0, heard: 0 }) && M.sent('alice', 'said after ONE answered, before TWO', TWO) === 1 && J(texts(lb)) === J(['said after ONE answered, before TWO']) && ua.length === 0,
      'C15c a line said while only SOME of the page\'s brokers have answered goes to each one that answers in the next holdMs too: a page that reaches only the later broker hears it, once', J([before, texts(lb), ua]));
    // TWO drops (ONE stays up), a line is said, TWO is back inside the hold
    M.drop(M.of('alice', TWO)[0]);
    t += 1000; const r2 = a.say('online', 'said while TWO was down'); await idle(a); await sleep(30);
    const mid = { two: M.sent('alice', 'said while TWO was down', TWO), heard: lb.length };
    M.up(M.of('alice', TWO)[0]);
    await until(() => lb.length >= 2); await sleep(30); await idle(a, b);
    t += 1000; a.say('online', 'and after'); await until(() => lb.length >= 3); await sleep(30); await idle(a, b);
    ok(r2.held === false && J(mid) === J({ two: 0, heard: 1 }) && J(texts(lb)) === J(['said after ONE answered, before TWO', 'said while TWO was down', 'and after']) && b.heard.refused === 0 && ua.length === 0,
      'C15d ... and a line said while one of them was down reaches it when it comes back inside the hold, before the next line', J([mid, texts(lb), ua]));
    // a broker that comes back after the hold: the line went on ONE, so it was sent (no NOT SENT), and it is not sent again
    M.drop(M.of('alice', TWO)[0]);
    t += 1000; a.say('online', 'TWO is gone for long'); await idle(a); await sleep(HOLD + 100);
    M.up(M.of('alice', TWO)[0]); await sleep(60);
    ok(M.sent('alice', 'TWO is gone for long', ONE) === 1 && M.sent('alice', 'TWO is gone for long', TWO) === 0 && ua.length === 0,
      'C15e a broker that answers only after the hold does not get the line (no line is sent late), and a line that went on another broker is not NOT SENT', J([M.sent('alice', 'TWO is gone for long', TWO), ua]));
    a.close(); b.close();
  }
  {
    // NO BROKER ANSWERS IN THE HOLD: NOT SENT, and nothing is published when one answers later
    const M = mqttWorld(); const la = [], ua = [];
    const a = CN.createChat({ bus: busFor(M, 'alice', false), me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l), onUnsent: (l) => ua.push(l), now: () => 0, timing });
    await until(() => M.of('alice').length === 2);
    const r = a.say('online', 'into the void'); await idle(a);
    await until(() => ua.length > 0, HOLD + 500);
    M.of('alice').forEach(M.up); await sleep(60);
    ok(r.held === true && ua.length === 1 && ua[0] === la[0] && ua[0].text === 'into the void' && M.sent('alice', 'into the void') === 0,
      'C15f a line that no broker of the page took in holdMs: onUnsent says so (the line that was shown), and it is not published when a broker answers later', J([r.held, ua.map((l) => l.text), M.sent('alice', 'into the void')]));
    const M2 = mqttWorld(); const u2 = [];
    const a2 = CN.createChat({ bus: busFor(M2, 'alice', false), me: () => ({ name: 'Alice' }), onUnsent: (l) => u2.push(l.text), now: () => 0, timing });
    await until(() => M2.of('alice').length === 2);
    a2.say('online', 'closing'); await idle(a2); a2.close();
    ok(J(u2) === J(['closing']), 'C15g a chat closed while a line is kept and went on no broker says it was NOT sent', J(u2));
    a.close();
  }
});

/* ---------------------------------------------------------------- C16 THE CENTER'S CHAT WIRING (center_ctl.js): a line that went nowhere is said NOT SENT in the panel; a line goes to the broker that answers later */
await block('C16', async () => {
  const CC = await import(pathToFileURL(path.join(JS, 'center_ctl.js')).href);
  const M = mqttWorld(), ft = fakeTimers();
  const ls = new Map();
  const win = {
    location: { search: '?wsbroker=' + ONE + ',' + TWO, origin: 'http://x' }, localStorage: null, sessionStorage: null, performance: { now: () => performance.now() }, crypto: globalThis.crypto,
    setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout, setInterval: () => 0, clearInterval() {}, console: { warn() {}, error() {}, log() {} }, mqtt: M.libFor('alice', false),
    addEventListener(t, f) { if (!ls.has(t)) ls.set(t, new Set()); ls.get(t).add(f); }, removeEventListener(t, f) { if (ls.has(t)) ls.get(t).delete(f); },
  };
  // the page's presence service, as hub_presence.js finds it on the window: Open to battles is on (the ONLINE channel is open wherever the player is)
  win.__arenaHubPresence = { ready: Promise.resolve(), isOn: () => true, onChange: () => () => {}, trainer: () => ({ name: 'Alice' }), stored: () => false, watchPlayers() {}, boardId: () => null, players: () => [], state: () => ({}) };
  const lines = [], says = [];
  const app = new Proxy({ chatLine: (l) => lines.push(l), chatSay: (text, kind) => says.push([text, kind]), me: () => ({ name: 'Alice' }) }, { get: (o, k) => (k in o ? o[k] : () => undefined) });
  const hook = {};
  const ctl = CC.createCtl({ win, app, hook, redraw() {}, run() {}, storage: null, model: { path: () => 'main', active: () => null } });
  try {
    ctl.effect({ app: 'center', type: 'boot' });
    await until(() => hook.center && hook.center.state().chatOpen && M.of('alice').length === 2);
    const sentN = () => (hook.center.chat() ? hook.center.chat().wire.sent : -1);
    // (a) no broker has answered: the line is shown, then, the hold over, said NOT SENT in red
    ctl.effect({ app: 'center', type: 'chat', chan: 'online', text: 'hello there' });
    await until(() => sentN() === 1);
    const shown = lines.map((l) => [l.text, l.mine]);
    ft.advance(CN.TIMING.holdMs);
    const red = says.filter(([, k]) => k === 'err').map(([x]) => x);
    ok(hook.center.state().chatOpen && J(shown) === J([['hello there', true]]) && J(red) === J([CN.CHAT_NOT_SENT + 'hello there']) && M.sent('alice', 'hello there') === 0,
      'C16a in the Center, a line that no broker took in the hold is shown, then said NOT SENT in red in the panel', J([shown, says]));
    // (b) ONE answers; a line is said; TWO answers inside the hold: the line goes on TWO too, and nothing is NOT SENT
    M.up(M.of('alice', ONE)[0]);
    await sleep(CN.TIMING.sendGapMs + 50);                              // (the ctl's chat runs on the real clock: a line sooner than sendGapMs after the last is "Slow down")
    ctl.effect({ app: 'center', type: 'chat', chan: 'online', text: 'second line' });
    await until(() => sentN() === 2);
    const oneNow = [M.sent('alice', 'second line', ONE), M.sent('alice', 'second line', TWO)];
    M.up(M.of('alice', TWO)[0]);
    ft.advance(CN.TIMING.holdMs);
    ok(J(oneNow) === J([1, 0]) && M.sent('alice', 'second line', TWO) === 1 && says.filter(([, k]) => k === 'err').length === 1,
      'C16b ... and a line said while only ONE broker had answered goes on TWO when TWO answers (the ctl passes the bus\'s keep through); it is not NOT SENT', J([oneNow, M.sent('alice', 'second line', TWO), says]));
  } finally { try { ctl.dispose(); } catch (_e) { /* ignore */ } }
});

/* ---------------------------------------------------------------- THE MUTANTS (--mutants): one defect at a time in a copy of pokemonarena/js; each must fail every case it names */
const MUTANTS = [
  // F0: nothing anybody else sends costs a player anything
  { id: 'CM1', what: 'a line is counted against the sender it claims BEFORE its signature is checked (F0)', fails: ['C10b', 'C10c'],
    edits: [['    pending.add(pk);\n', "    { let p0 = per.get(b.s); if (!p0) { p0 = { due: -Infinity, maxE: -Infinity, recent: new Map() }; per.set(b.s, p0); } if (!fits(p0, b.e, 1, timing.perSenderEveryMs, timing.perSenderBurst)) { heard.capped++; return; } spend(p0, b.e, 1, timing.perSenderEveryMs); }\n    pending.add(pk);\n"]] },
  { id: 'CM2', what: 'the signature is not checked (F0, F2)', fails: ['C6d', 'C10b', 'C11b'], edits: [['try { return await S.verify(SIG, K.key, unb64u(b.g), utf8(signedText(b))); }', 'try { return true; }']] },
  { id: 'CM3', what: 'a key is not tied to the sender id it is sent under (F0, F2)', fails: ['C6d', 'C10b', 'C11b'], edits: [['if (!K || K.sid !== b.s) return false;', 'if (!K) return false;']] },
  { id: 'CM4', what: 'junk is counted against the sender id it claims (F0)', fails: ['C10a'],
    edits: [["if (!r.ok) { heard.refused++; return; }", "if (!r.ok) { const j = raw && typeof raw === 'object' && typeof raw.s === 'string' ? raw.s : ''; const pj = per.get(j) || { due: -Infinity, maxE: -Infinity, recent: new Map() }; per.set(j, pj); const tj = clock(); if (fits(pj, tj, 1, timing.perSenderEveryMs, timing.perSenderBurst)) spend(pj, tj, 1, timing.perSenderEveryMs); heard.refused++; return; }"]] },
  { id: 'CM5', what: 'a line this page does not show is counted against the topic (F0)', fails: ['C5b'], edits: [['if (!shown(b.c)) return;                                          // a line this page does not show', 'if (false) return;                                          // a line this page does not show']] },
  { id: 'CM6', what: 'old lines are taken again (no replay window) (F0)', fails: ['C10d'], edits: [['if (b.e < p.maxE - timing.replayMs) { heard.old++; return; }', ''], ['if (p.recent.has(b.q)) return;', '']] },
  { id: 'CM7', what: 'a forged copy that arrives first blocks the real line (F0)', fails: ['C4b'], edits: [['const pk = JSON.stringify([signedText(b), b.p, b.g]);', 'const pk = k;']] },
  // F2: random numbers; a line in this page's name is checked, not dropped
  { id: 'CM8', what: 'line numbers count up (F2)', fails: ['C11a'], edits: [['const newNumber = () => {', 'let upQ = 4000; const newNumber = () => upQ++; const randomNumber = () => {']] },
  { id: 'CM9', what: 'every line in this page\'s name is dropped as its own, unchecked (F2)', fails: ['C11c'], edits: [['if (b.s === sid && own.get(b.q) === said(b.c, b.n, b.x)) return;', 'if (b.s === sid) return;']] },
  // F3: the caps leave room
  { id: 'CM10', what: 'one sender is counted by when its lines ARRIVE, not in its own time (F3)', fails: ['C6a', 'C12e'],
    edits: [['if (!fits(p, p.maxE, 1, timing.perSenderEveryMs, timing.perSenderBurst))', 'if (!fits(p, t, 1, timing.perSenderEveryMs, timing.perSenderBurst))'], ['spend(p, p.maxE, 1, timing.perSenderEveryMs);', 'spend(p, t, 1, timing.perSenderEveryMs);']] },
  { id: 'CM10b', what: 'a line that comes in late counts at its own time (it is dropped for being out of order) (F3)', fails: ['C12g'],
    edits: [['if (!fits(p, p.maxE, 1, timing.perSenderEveryMs, timing.perSenderBurst))', 'if (!fits(p, b.e, 1, timing.perSenderEveryMs, timing.perSenderBurst))'], ['spend(p, p.maxE, 1, timing.perSenderEveryMs);', 'spend(p, b.e, 1, timing.perSenderEveryMs);']] },
  { id: 'CM10c', what: 'the replay window is 30 s, as it was (a line 31 s out of order is old) (F3)', fails: ['C12g'], edits: [['replayMs: 120000,', 'replayMs: 30000,']] },
  { id: 'CM11', what: 'one sender is heard 3 lines at once (F3)', fails: ['C6a', 'C12a'], edits: [['perSenderBurst: 40,', 'perSenderBurst: 3,']] },
  { id: 'CM12', what: 'the topic takes 60 at once, as it did (F3)', fails: ['C6c', 'C12a', 'C12e', 'C12f'], edits: [['totalBurst: 120,', 'totalBurst: 60,']] },
  // F4: a monotonic clock
  { id: 'CM13', what: 'a given clock that steps back is followed back (F4)', fails: ['C13c'], edits: [['if (c < lastT) { back += lastT - c; return lastT; } ', '']] },
  { id: 'CM14', what: 'the wall clock, followed back (F4)', fails: ['C13a', 'C13b'],
    edits: [['if (c < lastT) { back += lastT - c; return lastT; } ', ''], ["const monotonic = () => (globalThis.performance && typeof globalThis.performance.now === 'function' ? globalThis.performance.now() : Date.now());", 'const monotonic = () => Date.now();']] },
  // F1: never shown as said while it goes nowhere
  { id: 'CM15', what: 'a line is sent at once on a bus that does not keep, even with no broker up (F1)', fails: ['C14a'], edits: [['if (busUp()) { flush(); send(h); } else hold(h);', 'flush(); send(h);']] },
  { id: 'CM16', what: 'a line whose hold ran out is dropped silently (F1)', fails: ['C14b'], edits: [['held.splice(i, 1); unsent(h.line);', 'held.splice(i, 1);']] },
  { id: 'CM17', what: 'held lines are not sent when the broker comes up (F1)', fails: ['C14a'], edits: [["bus.onStatus((s) => { if (s === 'up') flush(); });", 'bus.onStatus(() => {});']] },
  { id: 'CM18', what: 'closing drops the waiting lines silently (F1)', fails: ['C14d'], edits: [['for (const h of held.splice(0)) { if (h.timer) clearT(h.timer); unsent(h.line); }', 'held.splice(0);'], ['if (!msg || closed) { unsent(line); return; }', 'if (!msg || closed) return;']] },
  { id: 'CM19', what: 'any number of lines wait (F1)', fails: ['C14c'], edits: [['if (held.length >= timing.burst) {', 'if (false) {']] },
  { id: 'CM20', what: 'the chat does not ask the public bus to keep its line (F1)', fails: ['C15c', 'C15d', 'C16b'], edits: [['if (bus.keeps === true) {', 'if (false) {']] },
  { id: 'CM21', what: 'a line the bus kept and sent nowhere is dropped silently (F1)', fails: ['C15f', 'C15g', 'C16a'], edits: [['done: (n) => { if (!n) unsent(line); }', 'done: () => {}']] },
  { id: 'CM22', what: 'openlobby.js: a broker that connects does not get the kept lines (F1)', file: 'openlobby.js', fails: ['C15a', 'C15c', 'C15d', 'C16b'], edits: [['catchUp(c); update();', 'update();']] },
  { id: 'CM23', what: 'openlobby.js: a kept line is never said to have gone nowhere (F1)', file: 'openlobby.js', fails: ['C15f', 'C16a'], edits: [['try { f(k.on.size); }', 'try { f(1); }']] },
  { id: 'CM24', what: 'openlobby.js: a line is kept on for ever (it is sent late to a broker that answers after the hold) (F1)', file: 'openlobby.js', fails: ['C15e', 'C15f'], edits: [['k.timer = setT(() => settle(k), keep.keepMs);', 'k.timer = 0;']] },
  { id: 'CM25', what: 'center_ctl.js: the chat\'s NOT SENT is not wired to the panel (F1)', file: 'center_ctl.js', fails: ['C16a'], edits: [["onUnsent: (l) => { safe(() => app.chatSay(CHAT_NOT_SENT + l.text, 'err')); redraw(); } });", '});']] },
  { id: 'CM26', what: 'center_ctl.js: the ctl\'s bus drops the keep request (F1)', file: 'center_ctl.js', fails: ['C16a', 'C16b'], edits: [['return bus0.send(o, keep); }', 'return bus0.send(o); }']] },
  { id: 'CM27', what: 'center_ctl.js: the ctl\'s bus does not say that it keeps (F1)', file: 'center_ctl.js', fails: ['C16a', 'C16b'], edits: [['keeps: bus0.keeps === true,', 'keeps: false,']] },
];
if (process.argv.includes('--mutants') && !process.env.CHAT_JS_DIR) {
  const only = process.env.CHAT_MUT || '';
  let killed = 0, ran = 0; const survived = [];
  for (const m of MUTANTS) {
    if (only && m.id !== only) continue;
    ran++;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-mut-'));
    try {
      fs.cpSync(SRC, dir, { recursive: true });
      const file = path.join(dir, m.file || 'chat_net.js'); let src = fs.readFileSync(file, 'utf8'); let bad = null;
      const eol = src.includes('\r\n') ? '\r\n' : '\n';                  // (the file's own line ends: a snippet's \n is written as one of them)
      for (const [from0, to0] of m.edits) { const from = from0.replace(/\r?\n/g, eol), to = to0.replace(/\r?\n/g, eol); const n = src.split(from).length - 1; if (n !== 1) { bad = 'snippet occurs ' + n + ' times: ' + from.slice(0, 60); break; } src = src.replace(from, () => to); }
      if (bad) { survived.push(m.id + ' (' + bad + ')'); continue; }
      fs.writeFileSync(file, src);
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, CHAT_JS_DIR: dir }, encoding: 'utf8', timeout: 300000 });
      const failed = new Set(String(r.stdout || '').split('\n').map((l) => (l.match(/^FAIL (C\d+[a-z]?) /) || [])[1]).filter(Boolean));
      if (m.fails.every((id) => failed.has(id))) { killed++; console.log('mutant ' + m.id + ' killed (' + m.what + '): failed ' + [...failed].join(' ')); }
      else survived.push(m.id + ' (' + m.what + '): failed ' + J([...failed]) + ', expected ' + J(m.fails) + (r.status === null ? ' [timed out]' : ''));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  console.log('chat mutants: ' + killed + ' of ' + ran + ' killed' + (survived.length ? '; SURVIVED: ' + survived.join(' | ') : ''));
  if (survived.length) fail++;
}

console.log('chat checks: ' + (fail ? fail + ' failed of ' + (pass + fail) : 'all passed (' + pass + ')'));
process.exit(fail ? 1 : 0);
