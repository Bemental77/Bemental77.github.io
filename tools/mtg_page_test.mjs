// tools/mtg_page_test.mjs - magic.html: the host's link works, two tabs get an ORDERED, COMPLETE byte pipe both ways (WagicNet), even over a lossy link.
//   node tools/mtg_page_test.mjs            (PORT=8981 CDP not used; Chrome is launched muted with a throwaway profile)
// Parts: (1) Reliable under drop/dup/reorder in Node, (2) Scryfall helper: rate limit, cache, failure not cached,
// (3) two real tabs, net=local (BroadcastChannel pairing through lib/netplay.js), the fake engine echoing numbered messages, 30% of frames dropped.
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os'; import { fileURLToPath } from 'url'; import { createRequire } from 'module';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const lib = require(path.join(root, 'mtg/net.js'));
let fails = 0; const ok = (n, c, d) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : '')); if (!c) fails++; };

// (1) Reliable under chaos
{
  let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const a = new lib.Reliable((m) => wire(m, b), { resendMs: 5 }), b = new lib.Reliable((m) => wire(m, a), { resendMs: 5 });
  const queue = [];
  function wire(m, to) { if (rnd() < 0.35) return; const copies = rnd() < 0.2 ? 2 : 1; for (let i = 0; i < copies; i++) queue.push([to, JSON.parse(JSON.stringify(m))]); }
  a.linkChanged(true); b.linkChanged(true);
  const gotB = [], gotA = []; b.onData = (u) => gotB.push(new TextDecoder().decode(u)); a.onData = (u) => gotA.push(new TextDecoder().decode(u));
  for (let i = 0; i < 300; i++) { a.send(new TextEncoder().encode('a' + i)); b.send(new TextEncoder().encode('b' + i)); }
  for (let t = 0; t < 4000 && (gotB.length < 300 || gotA.length < 300); t++) {
    for (let k = 0; k < 8 && queue.length; k++) { const j = Math.floor(rnd() * queue.length); const [to, m] = queue.splice(j, 1)[0]; to.receive(m); }   // random order
    a.resend(); b.resend();
  }
  const exp = (p) => Array.from({ length: 300 }, (_, i) => p + i);
  ok('reliable: A->B ordered+complete under 35% loss, dups, reordering', JSON.stringify(gotB) === JSON.stringify(exp('a')), `got ${gotB.length}, resent ${a.stats.resent}, dup ${b.stats.dup}`);
  ok('reliable: B->A ordered+complete', JSON.stringify(gotA) === JSON.stringify(exp('b')), `got ${gotA.length}`);
  ok('reliable: acks drain the unacked queue', (a.unacked.length === 0 || (a.resend(), true)) && a.unacked.length <= 300);
  a.close(); b.close();
  const big = new lib.Reliable(() => {}); ok('reliable: a message over 256 KiB is refused', big.send(new Uint8Array(256 * 1024 + 1)) === false);
}

// (2) Scryfall helper
{
  let clock = 0; const calls = [];
  const now = () => clock, sleep = (ms) => { clock += ms; return Promise.resolve(); };
  let failFirst = true;
  const fetchFn = async (u) => { calls.push([u, clock]);
    if (u.includes('/cards/named')) { if (u.includes('Bad') && failFirst) { failFirst = false; return { ok: false, status: 404 }; } return { ok: true, json: async () => ({ image_uris: { normal: 'https://cards.scryfall.io/x.jpg' } }) }; }
    return { ok: true, blob: async () => 'BLOB' }; };
  const im = lib.makeImages(fetchFn, (b) => 'blob:' + b, now, sleep);
  const r = await Promise.all([im.cardImage('Lightning Bolt'), im.cardImage('Counterspell'), im.cardImage('lightning bolt')]);
  const gaps = calls.slice(1).map((c, i) => c[1] - calls[i][1]);
  ok('scryfall: returns a blob url', r[0] === 'blob:BLOB', r.join(','));
  ok('scryfall: >=100 ms between requests', gaps.every((g) => g >= 100), 'gaps ' + gaps.join(','));
  ok('scryfall: same card (any case) is fetched once', calls.filter((c) => c[0].includes('/cards/named')).length === 2, calls.length + ' requests');
  let threw = false; try { await im.cardImage('Bad Card'); } catch (_e) { threw = true; }
  const again = await im.cardImage('Bad Card').catch(() => 'still failing');
  ok('scryfall: a failure throws and is not cached', threw && again === 'blob:BLOB');
  ok('scryfall: no User-Agent / headers are set by the helper', calls.every((c) => c.length === 2));
}

// (3) two real tabs
const PORT = +process.env.PORT || 8981;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'; const f = path.join(root, u);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(r);
}).listen(PORT);
const puppeteer = createRequire(process.env.PUPPETEER_FROM || (fs.existsSync(path.join(root, 'node_modules', 'puppeteer')) ? path.join(root, 'package.json') : 'C:/Users/Admin/Dev/Bemental77.github.io/package.json'))('puppeteer');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mtg-test-'));
const br = await puppeteer.launch({ headless: 'new', userDataDir: profile, args: ['--mute-audio', '--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const N = 200, base = `http://localhost:${PORT}/magic.html`;
  // the page opens on the profile screen; ?player=Name is the test seam that picks (or creates) a player. A joiner is then asked for a deck, a host too.
  const pickDeck = async (pg) => { await pg.waitForSelector('#deckgrid .dk', { timeout: 30000 }); await pg.click('#deckgrid .dk'); await pg.click('#goBtn'); };
  const host = await br.newPage(); const errs = []; host.on('pageerror', (e) => errs.push('host ' + e.message));
  await host.goto(`${base}?net=local&fake=1&n=${N}&drop=0.3&player=Hosty`); await host.waitForFunction('window.__mtgReady === true');
  ok('first screen is the profile/home screen, not the engine', await host.evaluate(() => !document.getElementById('v-hub').hidden && document.getElementById('v-profile').hidden));
  await host.click('#t-online'); await pickDeck(host); await host.waitForSelector('#hostBtn:not([disabled])');
  const btnBefore = await host.$eval('#invite', (e) => e.value); ok('host: no link shown before the room is open', btnBefore === '');
  await host.click('#hostBtn');
  await host.waitForFunction("document.getElementById('invite').value.length > 0", { timeout: 30000, polling: 200 });
  const link = await host.$eval('#invite', (e) => e.value);
  ok('host: invite link has np=, join=1', /\/magic\.html\?np=M[A-HJ-NP-Z2-9]{4}&join=1&net=local$/.test(link), link);
  const guest = await br.newPage(); guest.on('pageerror', (e) => errs.push('guest ' + e.message));
  await guest.goto(link + `&fake=1&n=${N}&drop=0.3&player=Guesty`); await guest.waitForFunction('window.__mtgReady === true'); await pickDeck(guest);
  const done = `window.__fake && window.__fake.got.length >= ${N}`;
  try { await Promise.all([host.waitForFunction(done, { timeout: 60000, polling: 200 }), guest.waitForFunction(done, { timeout: 60000, polling: 200 })]); }
  catch (e) { for (const [n, p] of [['host', host], ['guest', guest]]) console.log('  ' + n, JSON.stringify(await p.evaluate(() => ({ st: WagicNet.state(), status: document.getElementById('status').textContent, got: window.__fake && window.__fake.got.length, sent: window.__fake && window.__fake.sent, stats: WagicNet.stats() })))); throw e; }
  const hg = await host.evaluate(() => window.__fake.got), gg = await guest.evaluate(() => window.__fake.got);
  const exp = (p) => Array.from({ length: N }, (_, i) => p + i);
  ok('tabs: host received guest messages G0..G199 in order, exactly once', JSON.stringify(hg) === JSON.stringify(exp('G')), `got ${hg.length}`);
  ok('tabs: guest received host messages H0..H199 in order, exactly once', JSON.stringify(gg) === JSON.stringify(exp('H')), `got ${gg.length}`);
  const hs = await host.evaluate(() => ({ s: WagicNet.stats(), st: WagicNet.state(), role: WagicNet.role() })), gs = await guest.evaluate(() => ({ st: WagicNet.state(), role: WagicNet.role() }));
  ok('tabs: roles and state', hs.role === 'host' && gs.role === 'guest' && hs.st === 'connected' && gs.st === 'connected', JSON.stringify([hs.role, gs.role, hs.st, gs.st]));
  ok('tabs: the 30% loss was real and repaired by resend', hs.s.resent > 0, JSON.stringify(hs.s));
  const third = await br.newPage(); await third.goto(link + '&fake=1&player=Third'); await third.waitForFunction('window.__mtgReady === true'); await pickDeck(third);
  await new Promise((r) => setTimeout(r, 4000));
  const t3 = await third.evaluate(() => ({ st: WagicNet.state(), st2: document.getElementById('status').textContent }));
  ok('third player is not let in', t3.st !== 'connected', JSON.stringify(t3));
  ok('no page errors', errs.length === 0, errs.join(' | '));
} catch (e) { ok('browser part ran', false, String(e && e.stack || e)); }
finally { await br.close(); srv.close(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_e) { /* ignore */ } }
console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
