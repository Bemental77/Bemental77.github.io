// tools/pokemonarena_chat_test.mjs -- THE ARENA'S CHAT PROTOCOL (pokemonarena/js/chat_net.js), in Node: the message check, the text rule, the caps on what is heard, the caps on what this page
// says, the dedupe, the channel filter, and a real round trip over the same-browser transport (openlobby.js createLocalBus on a Node BroadcastChannel). The review's chat findings
// (2026-12-05): C10 junk that claims a sender id costs it nothing (F0); C11 a line's number is random, and a line in this page's name is shown here (F2); C12 the caps on what is heard
// leave room over the most a page says, a stall included (F3); C13 the clock is monotonic (F4); C14 and C15 a line said while no broker is up is held, then sent or said NOT SENT (F1).
//
//   node tools/pokemonarena_chat_test.mjs
//   node tools/pokemonarena_chat_test.mjs --mutants     also: a copy of pokemonarena/js with ONE defect at a time in chat_net.js; each must fail the cases it names
//                                                       (CHAT_JS_DIR=<dir> runs the checks on another copy of pokemonarena/js; CHAT_MUT=<id> runs one mutant)
//
// The Center's model of the chat (the line, the tabs, the commands, the fade) and its ctl (two pages talking) are checked in tools/pokemonarena_center_test.mjs (M15, K9).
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

const SID = (c) => String(c).repeat(16).slice(0, 16);
const good = (o = {}) => ({ t: CN.KIND, v: CN.VERSION, s: SID('a'), k: 'say', c: 'room', n: 'MISTY', x: 'anyone up for a 3v3?', q: 7, ...o });

/* ---------------------------------------------------------------- C1 the message check */
{
  const r = CN.checkChatMsg(good());
  ok(r.ok && J(r.b) === J({ s: SID('a'), c: 'room', n: 'MISTY', x: 'anyone up for a 3v3?', q: 7 }), 'C1a a well-formed line is taken, and only its defined fields are kept', J(r));
  ok(CN.checkChatMsg(good({ c: 'online', extra: { evil: 1 } })).ok && !('extra' in CN.checkChatMsg(good({ extra: 1 })).b), 'C1b the ONLINE channel is a channel too; a field the protocol does not define is dropped, never passed on', '');
  const junk = {
    'not an object': [null, undefined, 'say', 42, [good()]],
    type: [good({ t: 'arenaopen' }), good({ t: undefined })],
    version: [good({ v: 2 }), good({ v: '1' })],
    sender: [good({ s: 'abc' }), good({ s: 'A'.repeat(16) }), good({ s: SID('g') }), good({ s: 7 })],
    kind: [good({ k: 'here' }), good({ k: undefined })],
    channel: [good({ c: 'whisper' }), good({ c: 'general' }), good({ c: undefined })],
    name: [good({ n: '' }), good({ n: 'x'.repeat(41) }), good({ n: 7 }), good({ n: '  RED' })],
    text: [good({ x: '' }), good({ x: 'a'.repeat(CN.CHAT_MAX + 1) }), good({ x: 'two  spaces' }), good({ x: ' lead' }), good({ x: 'trail ' }), good({ x: 'brace {' }), good({ x: 'tab\there' }), good({ x: 'line\nbreak' }), good({ x: 9 })],
    number: [good({ q: -1 }), good({ q: 1.5 }), good({ q: 0x80000000 }), good({ q: '7' }), good({ q: undefined, i: 7 })],
  };
  const wrong = [];
  for (const [why, list] of Object.entries(junk)) for (const m of list) { const r2 = CN.checkChatMsg(m); if (r2.ok) wrong.push(why + ' taken: ' + J(m)); }
  ok(!wrong.length, 'C1c every malformed field is refused: the type, the version, the sender id (16 lowercase hex), the kind, the channel, the name, the text, the number', J(wrong.slice(0, 4)));
  ok(CN.checkChatMsg(good({ x: 'a'.repeat(CN.CHAT_MAX) })).ok && CN.CHAT_MAX === 80 && J(CN.CHANS) === J(['room', 'online']), 'C1d the longest line is CHAT_MAX (80) characters; the channels are ROOM and ONLINE', '');
}

/* ---------------------------------------------------------------- C2 the text rule */
{
  const c = CN.cleanChat;
  ok(c('  hi   there\t\nyou  ') === 'hi there you' && c('x'.repeat(200)).length === 80 && c(null) === '' && c(undefined) === '' && c('{}') === '' && c(12) === '12',
    'C2a a line is what the ROM font draws: runs of white space become one space, nothing at either end, at most 80 characters; braces and nothing at all are nothing', J([c('  hi   there\t\nyou  '), c('{}')]));
  const samples = ['hello', 'GG! 3-0, well played.', 'Tower floor 20?', 'a'.repeat(80)];
  ok(samples.every((s) => c(s) === s && CN.checkChatMsg(good({ x: s })).ok), 'C2b ordinary lines pass unchanged, and what cleanChat gives is always a line the check takes', J(samples.map(c)));
}

/* ---------------------------------------------------------------- a bus double: a room of buses, each send heard by every OTHER bus (and, when asked, echoed back to the sender as a broker does) */
function busRoom({ echo = false } = {}) {
  const buses = [];
  const make = () => {
    const b = { cb: null, sent: [], closed: false, send(o) { b.sent.push(o); for (const x of buses) if ((x !== b || echo) && x.cb && !x.closed) x.cb(JSON.parse(JSON.stringify(o))); }, onMessage(f) { b.cb = f; }, status: () => 'up', close() { b.closed = true; } };
    buses.push(b); return b;
  };
  return { make, deliver: (b, m) => b.cb && b.cb(m) };
}
// the chat's random bytes, made repeatable: xorshift32 from a seed (a byte pattern that repeated every 256 bytes made line numbers repeat every 64 lines: every page drops a repeat as seen)
const seq = (seed = 0) => { let x = (Math.imul(seed + 1, 2654435761) >>> 0) || 1; return (k) => { const a = new Uint8Array(k); for (let i = 0; i < k; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; a[i] = x & 255; } return a; }; };

/* ---------------------------------------------------------------- C3 saying and hearing */
{
  let t = 1000; const now = () => t;
  const room = busRoom({ echo: true });
  const ba = room.make(), bb = room.make();
  const la = [], lb = [];
  const a = CN.createChat({ bus: ba, me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l), now, random: seq(1) });
  const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now, random: seq(99) });
  const r = a.say('room', '  hi   bob ');
  ok(r.ok && la.length === 1 && la[0].mine === true && la[0].text === 'hi bob' && la[0].name === 'Alice' && la[0].c === 'room', 'C3a a line said is shown on the page at once, cleaned, as its own', J(la));
  ok(lb.length === 1 && lb[0].mine === false && lb[0].text === 'hi bob' && lb[0].name === 'Alice' && lb[0].c === 'room' && lb[0].s === a.sid, 'C3b ... and heard by the other page, with the name it was said under', J(lb));
  ok(la.length === 1 && ba.sent.length === 1 && J(Object.keys(ba.sent[0]).sort()) === J(['c', 'k', 'n', 'q', 's', 't', 'v', 'x']), 'C3c the broker\'s echo of the page\'s own line is not shown twice; what goes on the wire is only the protocol\'s fields', J(ba.sent[0]));
  t += 800; b.say('online', 'hello everyone');
  ok(la.length === 2 && la[1].c === 'online' && la[1].name === 'Bob', 'C3d the ONLINE channel goes both ways too', J(la[1]));
  ok(a.sid !== b.sid && /^[0-9a-f]{16}$/.test(a.sid) && a.isOpen() && a.status() === 'up', 'C3e each page has its own sender id (16 hex)', J([a.sid, b.sid]));
}

/* ---------------------------------------------------------------- C4 the same line once, whatever delivers it */
{
  const room = busRoom(); const bb = room.make(); const lb = [];
  CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now: () => 0, random: seq(3) });
  let t = 0;
  const room2 = busRoom(); const bc = room2.make(); const lc = [];
  CN.createChat({ bus: bc, me: () => ({ name: 'Bob' }), onLine: (l) => lc.push(l), now: () => t, random: seq(3) });
  const m = good({ q: 5 });
  room2.deliver(bc, m); room2.deliver(bc, { ...m }); room2.deliver(bc, { ...m });
  t = 1001; room2.deliver(bc, good({ q: 6 }));
  lb.push(...lc);
  ok(lb.length === 2 && lb[0].id === SID('a') + ':5' && lb[1].id === SID('a') + ':6', 'C4a a line that comes in three times (three brokers) is shown once; the next number is a new line', J(lb.map((l) => l.id)));
}

/* ---------------------------------------------------------------- C5 the channel filter */
{
  let inside = false;
  const room = busRoom(); const bb = room.make(); const lb = [];
  const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), accept: (c) => c === 'online' || inside, onLine: (l) => lb.push(l), now: () => 0, random: seq(4) });
  room.deliver(bb, good({ q: 1, c: 'room' })); room.deliver(bb, good({ s: SID('b'), q: 1, c: 'online' }));
  const outside = lb.map((l) => l.c).join();
  inside = true; room.deliver(bb, good({ s: SID('c'), q: 1, c: 'room' }));
  ok(outside === 'online' && lb.length === 2 && lb[1].c === 'room' && b.heard.lines === 2, 'C5a a page that is not walking in the room shows ONLINE lines only; walking in, it shows the room\'s too', J([outside, lb.map((l) => l.c)]));
}

/* ---------------------------------------------------------------- C6 the caps on what is heard */
{
  let t = 0; const now = () => t;
  const room = busRoom(); const bb = room.make(); const lb = [];
  const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now, random: seq(5) });
  for (let i = 0; i < 45; i++) room.deliver(bb, good({ q: i }));
  const atOnce = lb.length;
  t = 1000; for (let i = 45; i < 47; i++) room.deliver(bb, good({ q: i }));
  const second = lb.length;
  t = 5000; for (let i = 47; i < 53; i++) room.deliver(bb, good({ q: i }));
  ok(atOnce === CN.TIMING.perSenderBurst && CN.TIMING.perSenderBurst === 40 && second === 41 && lb.length === 45 && b.heard.capped === 5 + 1 + 2,
    'C6a one sender is heard at most perSenderBurst (40) lines at once, the rest dropped unread; then one more every perSenderEveryMs (1 s): one at 1 s, four more at 5 s', J([atOnce, second, lb.length, b.heard]));
  // a flood from one sender, for a minute: 40 at once, then one a second
  const lc = []; let t2 = 0;
  const bc = room.make(); CN.createChat({ bus: bc, me: () => ({ name: 'C' }), onLine: (l) => lc.push(l), now: () => t2, random: seq(6) });
  for (let i = 0; i < 600; i++) { t2 = i * 100; room.deliver(bc, good({ q: i })); }
  ok(lc.length === 99, 'C6b ... so a sender that says 10 lines a second for a minute is heard 99 times of 600: 40 at once and the 4 that came back while they arrived (the first 4.3 s), then one a second (5 s to 59 s: 55)', lc.length);
  // the whole topic: 60 a second
  const ld = []; const bd = room.make(); const d = CN.createChat({ bus: bd, me: () => ({ name: 'D' }), onLine: (l) => ld.push(l), now: () => 0, random: seq(7) });
  for (let k = 0; k < 70; k++) room.deliver(bd, good({ s: (k.toString(16).padStart(4, '0')).repeat(4), q: 1 }));
  ok(ld.length === CN.TIMING.totalMax && d.heard.capped === 10, 'C6c above totalMax (60) lines a second from everybody, the rest is dropped unread', J([ld.length, d.heard]));
  // junk is counted, never thrown on
  const le = []; const be = room.make(); const e = CN.createChat({ bus: be, me: () => ({ name: 'E' }), onLine: (l) => le.push(l), now: () => 0, random: seq(8) });
  let threw = null; try { for (const m of [null, 'x', 7, [], {}, good({ c: 'whisper' }), good({ x: '{evil}' })]) room.deliver(be, m); } catch (er) { threw = er; }
  ok(threw === null && le.length === 0 && e.heard.refused >= 5, 'C6d junk off the wire is refused and counted; nothing throws', J([e.heard, threw && threw.message]));
}

/* ---------------------------------------------------------------- C7 the caps on what this page says */
{
  let t = 0; const now = () => t;
  const room = busRoom(); const ba = room.make();
  const a = CN.createChat({ bus: ba, me: () => ({ name: 'Alice' }), now, random: seq(9) });
  const r1 = a.say('room', 'one'), r2 = a.say('room', 'two');
  t = CN.TIMING.sendGapMs; const r3 = a.say('room', 'three');
  ok(r1.ok && !r2.ok && r2.why === 'fast' && r3.ok && ba.sent.length === 2, 'C7a two lines less than sendGapMs (700 ms) apart: the second is refused as too fast, and not sent', J([r1.ok, r2, r3.ok]));
  for (let k = 0; k < 3; k++) { t += CN.TIMING.sendGapMs; a.say('room', 'more ' + k); }
  t += CN.TIMING.sendGapMs; const r6 = a.say('room', 'six');
  t = CN.TIMING.burstMs + 1; const r7 = a.say('room', 'later');
  ok(ba.sent.length === CN.TIMING.burst + 1 && !r6.ok && r6.why === 'fast' && r7.ok, 'C7b at most `burst` (5) lines in burstMs (10 s) (C12: what the other pages hear of that leaves room over it, a network stall included)', J([ba.sent.length, r6, r7.ok]));
  const empty = a.say('room', '   '), chan = a.say('whisper', 'hi'), braces = a.say('room', '{}');
  ok(!empty.ok && empty.why === 'empty' && !chan.ok && chan.why === 'channel' && !braces.ok && braces.why === 'empty', 'C7c nothing to say, or a channel that is not one, is refused', J([empty, chan, braces]));
  a.close(); const closed = a.say('room', 'hello?');
  ok(!closed.ok && closed.why === 'closed' && ba.closed && !a.isOpen(), 'C7d a closed chat says nothing and has closed its bus', J(closed));
  const nb = room.make(), lines = []; let t3 = 0;
  const n = CN.createChat({ bus: nb, me: () => ({ name: '  {bad}  ' }), onLine: (l) => lines.push(l), now: () => t3, random: seq(10) });
  n.say('room', 'x'); t3 = 1000;
  const n2 = CN.createChat({ bus: room.make(), me: () => null, onLine: (l) => lines.push(l), now: () => 0, random: seq(11) }); n2.say('room', 'y');
  ok(lines.every((l) => CN.checkChatMsg({ t: CN.KIND, v: CN.VERSION, s: l.s, k: 'say', c: l.c, n: l.name, x: l.text, q: Number(l.id.split(':')[1]) }).ok) && lines[1].name === 'Trainer', 'C7e what a page says always passes the others\' check, whatever name it has (no name: "Trainer")', J(lines.map((l) => l.name)));
}

/* ---------------------------------------------------------------- C8 a real round trip: two chats on the same-browser transport */
{
  const win = { BroadcastChannel: globalThis.BroadcastChannel };
  const la = [], lb = [];
  const a = CN.createChat({ bus: OL.createLocalBus(win, CN.CHAT_CHANNEL), me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l) });
  const b = CN.createChat({ bus: OL.createLocalBus(win, CN.CHAT_CHANNEL), me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l) });
  a.say('room', 'over the channel');
  const t0 = Date.now(); while (!lb.length && Date.now() - t0 < 3000) await sleep(10);
  ok(lb.length === 1 && lb[0].text === 'over the channel' && lb[0].name === 'Alice' && la.length === 1, 'C8a over a real BroadcastChannel (CHAT_CHANNEL) a line said on one page is heard on the other, once', J([la, lb]));
  ok(CN.CHAT_TOPIC === 'bemental/arena/chat/1' && CN.CHAT_CHANNEL === 'bemental-arena-chat-1' && CN.TIMING.wireMax === 500, 'C8b the topic and the channel are the chat\'s own (not the board\'s, not the room\'s)', '');
  a.close(); b.close();
}

/* ---------------------------------------------------------------- C9 THE PUBLIC TRANSPORT: two chats over openlobby.js createMqttBus, TWO brokers, a double of the MQTT library */
{
  const world = { clients: [], published: [] };
  const mq = {
    connect(url) {
      const c = { url, connected: false, subs: new Set(), h: {}, ended: false };
      c.on = (ev, fn) => { (c.h[ev] = c.h[ev] || []).push(fn); return c; };
      c.emit = (ev, ...args) => (c.h[ev] || []).forEach((f) => f(...args));
      c.subscribe = (t, _o, cb) => { c.subs.add(t); if (cb) cb(null); };
      c.publish = (t, p) => { world.published.push({ url, t, p: String(p) }); for (const x of world.clients) if (x.url === url && x.connected && !x.ended && x.subs.has(t)) setTimeout(() => { if (!x.ended) x.emit('message', t, Buffer.from(p)); }, 0); };
      c.end = () => { c.ended = true; c.connected = false; };
      world.clients.push(c);
      setTimeout(() => { if (!c.ended) { c.connected = true; c.emit('connect'); } }, 0);
      return c;
    },
  };
  const win = { setTimeout: (...a) => setTimeout(...a), clearTimeout: (...a) => clearTimeout(...a), location: { search: '' } };
  const bus = () => OL.createMqttBus(win, { brokers: ['wss://one:1/mqtt', 'wss://two:1/mqtt'], topic: CN.CHAT_TOPIC, lib: mq, timing: { ...OL.TIMING, wireMax: CN.TIMING.wireMax } });
  const la = [], lb = [];
  let t = 0; const now = () => t;
  const a = CN.createChat({ bus: bus(), me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l), now });
  const b = CN.createChat({ bus: bus(), me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now });
  const t0 = Date.now(); while (world.clients.filter((c) => c.connected && c.subs.size).length < 4 && Date.now() - t0 < 3000) await sleep(5);
  a.say('online', 'over two brokers'); t = 1000; a.say('room', 'second line');
  const t1 = Date.now(); while (lb.length < 2 && Date.now() - t1 < 3000) await sleep(10);
  await sleep(50);
  const wire = world.published.map((r) => JSON.parse(r.p));
  ok(lb.length === 2 && lb[0].text === 'over two brokers' && lb[0].c === 'online' && lb[1].text === 'second line' && lb[0].name === 'Alice' && la.length === 2,
    'C9a over the PUBLIC transport (two brokers, each line published to both) every line is heard on the other page, ONCE: the line\'s number survives the bus\'s own envelope', J([lb, wire.slice(0, 2)]));
  ok(wire.length === 4 && wire.every((m) => typeof m.i === 'string' && Number.isInteger(m.q) && CN.checkChatMsg({ ...m, i: undefined }).ok), 'C9b on the wire: the bus\'s envelope id is `i`, the line\'s number is `q`; they never collide', J(wire[0]));
  ok(b.heard.refused === 0 && a.heard.refused === 0, 'C9c nothing that came over the brokers was refused', J([a.heard, b.heard]));
  a.close(); b.close();
}

/* ---------------------------------------------------------------- C10 JUNK THAT CLAIMS SOMEBODY'S SENDER ID COSTS THEM NOTHING (review F0) */
{
  // A minute in which something claiming V's sender id arrives every 100 ms while V says a line every 2.1 s. Bob is not walking in the room (he is shown ONLINE lines only).
  const victim = (claimOf) => {
    let t = 0; const now = () => t;
    const room = busRoom(); const bv = room.make(), bb = room.make(); const lb = [];
    const v = CN.createChat({ bus: bv, me: () => ({ name: 'VIC' }), now, random: seq(21) });
    const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), accept: (c) => c === 'online', onLine: (l) => lb.push(l), now, random: seq(22) });
    let said = 0;
    for (let k = 0; k <= 600; k++) {
      t = k * 100;
      room.deliver(bb, claimOf(v.sid, k));
      if (k % 21 === 0 && v.say('online', 'real line ' + said).ok) said++;
    }
    return { said, heard: lb.filter((l) => l.s === v.sid && l.text.startsWith('real line')).length, b: { ...b.heard } };
  };
  const junkOf = (s, k) => [{ s, i: 'g' + k }, { s, t: CN.KIND }, good({ s, x: '{evil}', q: k }), good({ s, c: 'whisper', q: k }), good({ s, v: 2, q: k }), good({ s, q: -1 })][k % 6];
  const j = victim(junkOf);
  ok(j.said >= 28 && j.heard === j.said && j.b.capped === 0 && j.b.refused === 601,
    'C10a 601 junk messages claiming a player\'s sender id, ten a second for a minute, are refused and cost that player nothing: every line they really say is heard', J(j));
  const r = victim((s, k) => good({ s, c: 'room', n: 'VIC', x: 'zz', q: 100000 + k }));
  ok(r.said >= 28 && r.heard === r.said && r.b.capped === 0 && r.b.lines === r.said,
    'C10b ... and so do ROOM lines in their name that this page does not show (it is not walking in the room)', J(r));
}

/* ---------------------------------------------------------------- C11 A LINE'S NUMBER IS RANDOM; A LINE IN THIS PAGE'S NAME IS SHOWN HERE (review F2) */
{
  let t = 0; const now = () => t;
  const room = busRoom({ echo: true });
  const bv = room.make(), bb = room.make();
  const lv = [], lb = [];
  const v = CN.createChat({ bus: bv, me: () => ({ name: 'VIC' }), onLine: (l) => lv.push(l), now });          // (the page's own random: crypto.getRandomValues)
  CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), accept: (c) => c === 'online', onLine: (l) => lb.push(l), now });
  const qOf = (r) => (r && r.ok ? Number(r.line.id.split(':')[1]) : -1);
  const qs = []; for (let i = 0; i < 40; i++) { t += 2100; qs.push(qOf(v.say('online', 'line ' + i))); }
  const steps = qs.slice(1).map((q, i) => q - qs[i]);
  ok(qs.every((q) => Number.isInteger(q) && q >= 0 && q <= 0x7fffffff) && new Set(qs).size === qs.length && !steps.includes(1) && new Set(steps).size === steps.length,
    'C11a a line\'s number is random (one line heard does not tell anybody the next one\'s number): 40 lines, 40 different numbers, no two in a row', J(qs.slice(0, 5)));
  // a forger who has heard V's last line says lines in V's name under the numbers that would come next if they counted up
  const last = qs[qs.length - 1];
  for (let d = 1; d <= 6; d++) { room.deliver(bb, good({ s: v.sid, c: 'online', n: 'VIC', x: 'forged ' + d, q: last + d })); room.deliver(bb, good({ s: v.sid, c: 'room', n: 'VIC', x: 'zz', q: last + 6 + d })); }
  const realBefore = lb.length;
  for (let i = 0; i < 3; i++) { t += 2100; v.say('online', 'real ' + i); }
  const real = lb.slice(realBefore).map((l) => l.text);
  ok(J(real) === J(['real 0', 'real 1', 'real 2']), 'C11b a forger who sends lines in a player\'s name under the next numbers first does not make the pages drop the player\'s real lines', J(real));
  lv.length = 0; t += 2100;
  v.say('online', 'my own line');                                       // (the broker double echoes it back to V)
  room.deliver(bv, good({ s: v.sid, c: 'online', n: 'VIC', x: 'i am a forgery', q: 77 }));
  ok(lv.length === 2 && lv[0].mine === true && lv[0].text === 'my own line' && lv[1].mine === false && lv[1].text === 'i am a forgery' && lv[1].s === v.sid,
    'C11c a line in THIS page\'s name that it did not say is shown here too (only its own lines, back from the broker, are dropped): a player sees what is said in their name', J(lv));
}

/* ---------------------------------------------------------------- C12 THE CAPS ON WHAT IS HEARD LEAVE ROOM OVER THE MOST A PAGE OF THIS BUILD SAYS (review F3) */
{
  const T = CN.TIMING;
  const in70 = T.burst * (Math.floor(70000 / (T.burstMs + 1)) + 1);          // the most a page says in any 70 s (its own cap is a sliding window: a line when the 5th before it is more than 10 s old)
  ok(T.perSenderEveryMs > 0 && T.burstMs / T.burst >= 2 * T.perSenderEveryMs && in70 === 35 && T.perSenderBurst >= in70 && T.totalMax >= T.perSenderBurst,
    'C12a the numbers: a page says one line every 2 s at most (on average) and is heard at one a second; all it says in 70 s (35) fits in what one sender is heard at once (40), and that in the topic\'s (60)', J(T));
  // the send times of a page that says a line whenever its own caps let it (every ms is tried; a time closer than sendGapMs to the last line is refused by say() anyway, so it is skipped)
  const fastest = (ms, seed) => {
    let t = 0; const a = CN.createChat({ bus: { send() {}, onMessage() {}, status: () => 'up', close() {} }, me: () => ({ name: 'A' }), now: () => t, random: seq(seed) });
    const out = [];
    for (t = 0; t <= ms; t++) { if (out.length && t - out[out.length - 1].t < T.sendGapMs) continue; const r = a.say('online', 'l' + out.length); if (r.ok) out.push({ t, q: Number(r.line.id.split(':')[1]), x: r.line.text }); }
    return { sid: a.sid, out };
  };
  // what another page hears of it, when each line arrives `delay` after it was said
  const hear = (run, delay) => {
    let t = 0; const room = busRoom(); const bb = room.make(); const lb = [];
    const b = CN.createChat({ bus: bb, me: () => ({ name: 'B' }), onLine: (l) => lb.push(l), now: () => t, random: seq(44) });
    const arr = run.out.map((s, i) => ({ at: s.t + delay(s, i), m: { t: CN.KIND, v: CN.VERSION, s: run.sid, k: 'say', c: 'online', n: 'A', x: s.x, q: s.q } })).sort((x, y) => x.at - y.at);
    for (const a of arr) { t = a.at; room.deliver(bb, a.m); }
    return { said: arr.length, heard: lb.length, capped: b.heard.capped, missing: run.out.filter((s) => !lb.some((l) => l.text === s.x)).map((s) => s.x) };
  };
  const minute = fastest(60006, 41);
  const late = hear(minute, (s, i) => (i === 0 ? 10 : 0));
  ok(minute.out.length === 31 && minute.out[30].t === 60006 && late.heard === 31 && late.capped === 0,
    'C12b a page at its fastest pace for a minute (31 lines, the last at 60.006 s), its first line 10 ms late: every line is heard (the 31st was dropped)', J([minute.out.slice(-2).map((s) => s.t), late]));
  const long = fastest(180000, 42);
  let rnd = 12345; const next = () => (rnd = (Math.imul(rnd, 1103515245) + 12345) >>> 0) / 4294967296;
  let lost = 0; for (let k = 0; k < 40; k++) { const r = hear(long, () => 30 + Math.floor(next() * 100)); lost += r.said - r.heard; }
  ok(long.out.length === 90 && lost === 0, 'C12c three minutes at the fastest pace (90 lines), each line 30-130 ms late at random, 40 times over: no line is lost', J([long.out.length, lost]));
  const stall = hear(long, (s) => (s.t >= 20000 && s.t < 90000 ? 90000 - s.t + 50 : 50));
  ok(stall.said === 90 && stall.heard === 90 && stall.capped === 0,
    'C12d a network stall: everything the page said in 70 s (35 lines) arrives at once, and it keeps talking at its fastest pace after that: every line is heard', J(stall));
  const four = fastest(2100, 43);
  const together = hear(four, (s) => 2200 - s.t);
  ok(four.out.length === 4 && together.heard === 4, 'C12e four lines said 700 ms apart that arrive together after a stall: all four are heard (it was three)', J(together));
}

/* ---------------------------------------------------------------- C13 THE CLOCK IS MONOTONIC (review F4) */
{
  const realDate = Date.now, realPerf = performance.now;
  let wall = 1.8e12, mono = 5000;
  const step = (ms) => { wall += ms; mono += ms; };
  let sayBefore = null, sayAfter = null, heardAfter = -1, capped = -1;
  Date.now = () => wall; performance.now = () => mono;
  try {
    const room = busRoom(); const ba = room.make(), bb = room.make(); const lb = [];
    const a = CN.createChat({ bus: ba, me: () => ({ name: 'Alice' }), random: seq(51) });                  // (no clock given: the page's own default, as center_ctl.js creates it)
    const b = CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), random: seq(52) });
    sayBefore = a.say('online', 'before');
    for (let i = 0; i < 3; i++) { step(2100); room.deliver(bb, good({ s: SID('e'), c: 'online', q: i })); }
    wall -= 3600 * 1000;                                                // the system clock is set back an hour
    step(1000); sayAfter = a.say('online', 'after the clock went back');
    for (let i = 3; i < 43; i++) { step(2100); room.deliver(bb, good({ s: SID('e'), c: 'online', q: i })); }
    heardAfter = lb.filter((l) => l.s === SID('e')).length; capped = b.heard.capped;
  } finally { Date.now = realDate; performance.now = realPerf; }
  ok(sayBefore && sayBefore.ok && sayAfter && sayAfter.ok, 'C13a the system clock set back an hour does not stop this page from talking (it was "Slow down" for the whole hour)', J([sayBefore, sayAfter]));
  ok(heardAfter === 43 && capped === 0, 'C13b ... nor from hearing: a sender heard before the clock went back is heard after it, every line', J([heardAfter, capped]));
  let t = 100000; const room = busRoom(); const bc = room.make();
  const c = CN.createChat({ bus: bc, me: () => ({ name: 'C' }), now: () => t, random: seq(53) });
  const r1 = c.say('online', 'one'); t -= 3600 * 1000; const r2 = c.say('online', 'two'); t += CN.TIMING.sendGapMs; const r3 = c.say('online', 'three');
  ok(r1.ok && !r2.ok && r2.why === 'fast' && r3.ok && bc.sent.length === 2,
    'C13c a clock GIVEN to the chat that steps back stands still and then runs on: sendGapMs later the next line goes', J([r1.ok, r2, r3.ok, bc.sent.length]));
}

/* ---------------------------------------------------------------- a bus double whose status the test sets (as createMqttBus's: with no broker up it sends nothing), and a timer double */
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

/* ---------------------------------------------------------------- C14 A LINE SAID WHILE NO BROKER IS UP (review F1): held, sent when one comes up, or said NOT SENT */
{
  {
    const gr = gateRoom(), ft = fakeTimers(); let t = 0;
    const ba = gr.make('connecting'), bb = gr.make('up'); const la = [], lb = [], ua = [];
    const a = CN.createChat({ bus: ba, me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l), onUnsent: (l) => ua.push(l), now: () => t, random: seq(61), setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
    CN.createChat({ bus: bb, me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now: () => t, random: seq(62) });
    const r = a.say('online', 'hello is anyone here');
    const before = { sent: ba.sent.length, heard: lb.length, waiting: W(a), timers: ft.pending() };
    t += 400; ft.advance(400); ba.set('up');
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
    ft.advance((CN.TIMING.holdMs || 0) - 1); const early = uc.length;
    ft.advance(1); const late = uc.map((l) => [!!lc[0] && l.id === lc[0].id, l.text, l.mine]);
    bc.set('up');
    ok(r.ok && r.held === true && CN.TIMING.holdMs === 10000 && early === 0 && J(late) === J([[true, 'nobody hears this', true]]) && bc.sent.length === 0 && lo.length === 0 && W(c) === 0,
      'C14b a line held for holdMs (10 s) with no broker up is dropped and onUnsent says so (the line that was shown); it is not sent when a broker comes later', J([r.held, early, late, bc.sent.length]));
  }
  {
    const gr = gateRoom(), ft = fakeTimers(); let t = 0;
    const bd = gr.make('connecting'); const ud = [];
    const d = CN.createChat({ bus: bd, me: () => ({ name: 'Dan' }), onUnsent: (l) => ud.push(l.text), now: () => t, random: seq(65), setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
    const said = []; for (let i = 0; i < 6; i++) { t = i * 2100; said.push(d.say('online', 'wait ' + i).ok); }          // (the hold's timers are late: none has fired)
    const mid = { un: ud.slice(), w: W(d) };
    bd.set('up');
    ok(said.every(Boolean) && J(mid) === J({ un: ['wait 0'], w: CN.TIMING.burst }) && J(bd.sent.map((m) => m.x)) === J(['wait 1', 'wait 2', 'wait 3', 'wait 4', 'wait 5']),
      'C14c at most `burst` (5) lines wait: a sixth gives up the oldest (NOT SENT); the five are sent in order when the broker comes up', J([said, mid, bd.sent.map((m) => m.x)]));
  }
  {
    const gr = gateRoom(), ft = fakeTimers();
    const be = gr.make('connecting'); const ue = [];
    const e = CN.createChat({ bus: be, me: () => ({ name: 'Eve' }), onUnsent: (l) => ue.push(l.text), now: () => 0, random: seq(66), setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
    e.say('online', 'going away'); e.close(); be.st = 'up';
    ok(J(ue) === J(['going away']) && be.sent.length === 0 && be.closed && ft.pending() === 0, 'C14d a chat closed with a line still waiting says it was NOT sent, and sends nothing', J([ue, be.sent.length, ft.pending()]));
  }
  {
    const gr = gateRoom(), ft = fakeTimers(); let t = 0;
    const bf = gr.make('up'), bg = gr.make('up'); const lg = [], uf = [];
    const f = CN.createChat({ bus: bf, me: () => ({ name: 'Finn' }), onUnsent: (l) => uf.push(l.text), now: () => t, random: seq(67), setTimeout: ft.setTimeout, clearTimeout: ft.clearTimeout });
    CN.createChat({ bus: bg, me: () => ({ name: 'Gus' }), onLine: (l) => lg.push(l.text), now: () => t, random: seq(68) });
    const r1 = f.say('online', 'before the outage');
    bf.set('connecting'); t += 2100; const r2 = f.say('online', 'during the outage');
    bf.st = 'up';                                                       // (the broker is back, and the bus did not say so)
    t += 2100; const r3 = f.say('online', 'after it');
    const third = J(lg);
    bf.st = 'connecting'; t += 2100; const r4 = f.say('online', 'one more'); bf.st = 'up'; ft.advance(CN.TIMING.holdMs || 0);
    ok(r1.held === false && r2.held === true && r3.held === false && r4.held === true && third === J(['before the outage', 'during the outage', 'after it'])
      && J(lg) === J(['before the outage', 'during the outage', 'after it', 'one more']) && uf.length === 0,
    'C14e an outage: a line said while every broker is down waits, and goes, in order, before the next line said once one is back; a line whose broker came back silently goes when its hold ends', J([lg, uf]));
  }
}

/* ---------------------------------------------------------------- C15 THE PUBLIC TRANSPORT before its brokers answer, and in an outage (review F1): createMqttBus, a library double whose clients connect when told */
{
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
  const up = (c) => { c.connected = true; c.emit('connect'); };
  const drop = (c) => { c.connected = false; c.emit('close'); };
  const win = { setTimeout: (...a) => setTimeout(...a), clearTimeout: (...a) => clearTimeout(...a), location: { search: '' } };
  const busFor = (owner, auto) => OL.createMqttBus(win, { brokers: ['wss://one:1/mqtt', 'wss://two:1/mqtt'], topic: CN.CHAT_TOPIC, lib: libFor(owner, auto), timing: { ...OL.TIMING, wireMax: CN.TIMING.wireMax } });
  const la = [], lb = [], ua = [];
  let t = 0; const now = () => t;
  const a = CN.createChat({ bus: busFor('alice', false), me: () => ({ name: 'Alice' }), onLine: (l) => la.push(l), onUnsent: (l) => ua.push(l), now });
  const b = CN.createChat({ bus: busFor('bob', true), me: () => ({ name: 'Bob' }), onLine: (l) => lb.push(l), now });
  const alices = () => world.clients.filter((c) => c.owner === 'alice');
  const t0 = Date.now(); while ((world.clients.filter((c) => c.owner === 'bob' && c.connected && c.subs.size).length < 2 || alices().length < 2) && Date.now() - t0 < 3000) await sleep(5);
  const r1 = a.say('online', 'hello is anyone here');
  await sleep(30);
  const before = { st: a.status(), published: world.published.filter((p) => p.owner === 'alice').length, heard: lb.length };
  alices().forEach(up);
  const t1 = Date.now(); while (!lb.length && Date.now() - t1 < 3000) await sleep(10);
  await sleep(30);
  ok(r1.ok && r1.held === true && J(before) === J({ st: 'connecting', published: 0, heard: 0 }) && a.status() === 'up' && J(lb.map((l) => l.text)) === J(['hello is anyone here']) && la.length === 1 && ua.length === 0,
    'C15a over createMqttBus: a line said before any of the page\'s brokers answers publishes nothing then, and is published when one answers: the other page hears it, once', J([r1.held, before, a.status(), lb.map((l) => l.text)]));
  alices().forEach(drop);
  t += 1000; const r2 = a.say('online', 'during the outage');
  await sleep(30);
  const mid = { st: a.status(), heard: lb.length };
  alices().forEach(up);
  const t2 = Date.now(); while (lb.length < 2 && Date.now() - t2 < 3000) await sleep(10);
  await sleep(30);
  ok(r2.ok && r2.held === true && J(mid) === J({ st: 'connecting', heard: 1 }) && J(lb.map((l) => l.text)) === J(['hello is anyone here', 'during the outage']) && ua.length === 0 && b.heard.refused === 0,
    'C15b ... and a line said while every broker of the page is down is published when they come back', J([r2.held, mid, lb.map((l) => l.text)]));
  a.close(); b.close();
}

/* ---------------------------------------------------------------- THE MUTANTS (--mutants): one defect at a time in a copy of pokemonarena/js (chat_net.js); each must fail every case it names */
const MUTANTS = [
  { id: 'CM1', what: 'junk is counted against the sender id it claims (F0)', fails: ['C10a'],
    edits: [["if (!r.ok) { heard.refused++; return; }", "if (!r.ok) { const j = raw && typeof raw === 'object' && typeof raw.s === 'string' ? raw.s : ''; const pj = per.get(j) || { due: -Infinity }; per.set(j, pj); const tj = clock(); if (fits(pj, tj, 1, timing.perSenderEveryMs, timing.perSenderBurst)) spend(pj, tj, 1, timing.perSenderEveryMs); heard.refused++; return; }"]] },
  { id: 'CM2', what: 'a line this page does not show is counted against its sender (F0)', fails: ['C10b'],
    edits: [['if (!shown(b.c)) return;', ''], ['    remember(k);\n    heard.lines++;', '    remember(k);\n    if (!shown(b.c)) return;\n    heard.lines++;']] },
  { id: 'CM3', what: 'line numbers count up (F2)', fails: ['C11a', 'C11b'], edits: [['const newNumber = () => {', 'let upQ = 4000; const newNumber = () => upQ++; const randomNumber = () => {']] },
  { id: 'CM4', what: 'every line in this page\'s name is dropped as its own (F2)', fails: ['C11c'], edits: [['if (own.has(k)) return;', 'if (b.s === sid) return;']] },
  { id: 'CM5', what: 'one sender is heard 3 lines at once (F3)', fails: ['C12a', 'C12d', 'C12e'], edits: [['perSenderBurst: 40,', 'perSenderBurst: 3,']] },
  { id: 'CM6', what: 'one sender is heard no faster than a page says (F3)', fails: ['C12a'], edits: [['perSenderEveryMs: 1000,', 'perSenderEveryMs: 2000,']] },
  { id: 'CM7', what: 'a given clock that steps back is followed back (F4)', fails: ['C13c'], edits: [['if (c < lastT) { back += lastT - c; return lastT; } ', '']] },
  { id: 'CM8', what: 'the wall clock, followed back (F4)', fails: ['C13a', 'C13b'],
    edits: [['if (c < lastT) { back += lastT - c; return lastT; } ', ''], ["const monotonic = () => (globalThis.performance && typeof globalThis.performance.now === 'function' ? globalThis.performance.now() : Date.now());", 'const monotonic = () => Date.now();']] },
  { id: 'CM9', what: 'a line is sent at once even with no broker up (F1)', fails: ['C14a', 'C15a', 'C15b'], edits: [['const wait = !busUp();', 'const wait = false;']] },
  { id: 'CM10', what: 'a line whose hold ran out is dropped silently (F1)', fails: ['C14b'], edits: [['held.splice(i, 1); unsent(h.line);', 'held.splice(i, 1);']] },
  { id: 'CM11', what: 'held lines are not sent when the broker comes up (F1)', fails: ['C14a', 'C15a'], edits: [["bus.onStatus((s) => { if (s === 'up') flush(); });", 'bus.onStatus(() => {});']] },
  { id: 'CM12', what: 'closing drops the waiting lines silently (F1)', fails: ['C14d'], edits: [['for (const h of held.splice(0)) { if (h.timer) clearT(h.timer); unsent(h.line); }', 'held.splice(0);']] },
  { id: 'CM13', what: 'any number of lines wait (F1)', fails: ['C14c'], edits: [['if (held.length >= timing.burst) {', 'if (false) {']] },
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
      const file = path.join(dir, 'chat_net.js'); let src = fs.readFileSync(file, 'utf8'); let bad = null;
      const eol = src.includes('\r\n') ? '\r\n' : '\n';                  // (the file's own line ends: a snippet's \n is written as one of them)
      for (const [from0, to0] of m.edits) { const from = from0.replace(/\r?\n/g, eol), to = to0.replace(/\r?\n/g, eol); const n = src.split(from).length - 1; if (n !== 1) { bad = 'snippet occurs ' + n + ' times: ' + from.slice(0, 60); break; } src = src.replace(from, () => to); }
      if (bad) { survived.push(m.id + ' (' + bad + ')'); continue; }
      fs.writeFileSync(file, src);
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, CHAT_JS_DIR: dir }, encoding: 'utf8', timeout: 120000 });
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
