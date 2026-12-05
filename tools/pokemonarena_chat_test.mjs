// tools/pokemonarena_chat_test.mjs -- THE ARENA'S CHAT PROTOCOL (pokemonarena/js/chat_net.js), in Node: the message check, the text rule, the caps on what is heard, the caps on what this page
// says, the dedupe, the channel filter, and a real round trip over the same-browser transport (openlobby.js createLocalBus on a Node BroadcastChannel).
//
//   node tools/pokemonarena_chat_test.mjs
//
// The Center's model of the chat (the line, the tabs, the commands, the fade) and its ctl (two pages talking) are checked in tools/pokemonarena_center_test.mjs (M15, K9).
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const JS = path.join(here, '..', 'pokemonarena', 'js');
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
const seq = (start = 0) => { let n = start; return (k) => { const a = new Uint8Array(k); for (let i = 0; i < k; i++) a[i] = (n++ * 37 + 11) & 255; return a; }; };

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
  for (let i = 0; i < 6; i++) room.deliver(bb, good({ q: i }));
  const firstSecond = lb.length;
  t = 1001; for (let i = 6; i < 9; i++) room.deliver(bb, good({ q: i }));
  ok(firstSecond === CN.TIMING.perSenderMax && lb.length === 2 * CN.TIMING.perSenderMax && b.heard.capped === 3, 'C6a one sender is heard at most perSenderMax (3) times a second; the rest is dropped unread', J([firstSecond, lb.length, b.heard]));
  // a minute: 30
  const lc = []; let t2 = 0;
  const bc = room.make(); CN.createChat({ bus: bc, me: () => ({ name: 'C' }), onLine: (l) => lc.push(l), now: () => t2, random: seq(6) });
  for (let i = 0; i < 60; i++) { t2 = i * 1001; room.deliver(bc, good({ q: i })); }
  ok(lc.length === CN.TIMING.perSenderMinute, 'C6b ... and at most perSenderMinute (30) times a minute, however slowly it says them', lc.length);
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
  ok(ba.sent.length === CN.TIMING.burst + 1 && !r6.ok && r6.why === 'fast' && r7.ok, 'C7b at most `burst` (5) lines in burstMs (10 s), so a page of this build never trips another page\'s caps', J([ba.sent.length, r6, r7.ok]));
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

console.log('chat checks: ' + (fail ? fail + ' failed of ' + (pass + fail) : 'all passed (' + pass + ')'));
process.exit(fail ? 1 : 0);
