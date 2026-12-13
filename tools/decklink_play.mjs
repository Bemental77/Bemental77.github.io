// node tools/decklink_play.mjs - Archidekt link -> hub import -> saved -> Commander game against the computer (Wagic engine) with that deck.
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os'; import { fileURLToPath } from 'url'; import { createRequire } from 'module';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const PORT = +process.env.PORT || 8101; const OUT = process.env.OUT || os.tmpdir(); fs.mkdirSync(OUT, { recursive: true });
const LINK = 'https://archidekt.com/decks/29247487/savra_queen_of_the_golgari_aristocrats';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(root, u); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(r); }).listen(PORT);
const puppeteer = createRequire('C:/Users/Admin/Dev/Bemental77.github.io/package.json')('puppeteer');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-'));
const br = await puppeteer.launch({ headless: 'new', userDataDir: profile, args: ['--mute-audio', '--no-sandbox', '--host-resolver-rules=MAP *.scryfall.com ~NOTFOUND, MAP *.scryfall.io ~NOTFOUND'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0; const ok = (n, c, d) => { console.log(c ? 'PASS' : 'FAIL', n, d || ''); if (!c) bad++; };
const eng = [];
try {
  const p = await br.newPage(); await p.setViewport({ width: 1100, height: 800 });
  p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  p.on('console', (m) => { const t = m.text(); if (/wagic:|enterduelphase|abort|RuntimeError/i.test(t)) eng.push(t); });
  const url = `http://localhost:${PORT}/magic.html?player=Casey`;
  await p.goto(url); await sleep(1500); if (!(await p.evaluate(() => crossOriginIsolated))) await p.goto(url);
  await p.waitForFunction('window.__mtgReady===true'); await sleep(400);
  await p.click('#t-import'); await p.waitForSelector('#impLink'); await p.type('#impLink', LINK); await p.click('#impFetch');
  await p.waitForFunction(() => /Ready to import|Could not|Nothing/.test(document.getElementById('impStatus').textContent), { timeout: 60000 });
  await p.type('#impName', 'Savra Aristocrats'); await p.click('#impGo'); await p.waitForFunction(() => /^Saved /.test(document.getElementById('impStatus').textContent), { timeout: 20000 });
  console.log(await p.$eval('#impStatus', (e) => e.textContent));
  await p.reload(); await p.waitForFunction('window.__mtgReady===true'); await sleep(500);
  await p.click('#t-commander'); await p.waitForSelector('#deckgrid .dk');
  const names = await p.evaluate(() => Array.from(document.querySelectorAll('#deckgrid .dk .meta b')).slice(0, 3).map((e) => e.textContent));
  console.log('first tiles', JSON.stringify(names)); ok('saved deck is the first Commander tile', names[0] === 'Savra Aristocrats');
  await p.click('#deckgrid .dk:nth-child(1)');
  console.log('chosen', await p.evaluate(() => document.getElementById('dname').textContent + ' / ' + document.getElementById('dlist').textContent.split('\n').slice(0, 2).join(' ; ')));
  await p.waitForFunction('window.__mtgEng.phase!=="download"', { timeout: 150000 }); await p.click('#goBtn');
  try { await p.waitForFunction('window.__mtgEng.duel===true', { timeout: 120000 }); } catch (e) { console.log('TIMEOUT', await p.evaluate(() => JSON.stringify(window.__mtgView))); }
  await sleep(8000); await p.screenshot({ path: path.join(OUT, 'dl_game.png') });
  console.log('WagicPlay', await p.evaluate(() => JSON.stringify(window.WagicPlay)));
  const z = eng.filter((t) => /wagic:zones p0/.test(t)).pop() || ''; console.log(z.slice(0, 400));
  ok('duel started', await p.evaluate(() => window.__mtgEng.duel === true));
  ok('Commander game: cmd=1, life 40', /cmd=1/.test(z) && /life=40/.test(z), z.slice(0, 120));
  const saved = fs.readFileSync(new URL('./fixtures/decklink/archidekt-29247487.json', import.meta.url), 'utf8'); const hand = (/\[(.*)\]/.exec(z) || [])[1] || '';   // names contain commas: match each against the deck's names
const known = JSON.parse(saved).cards.map((c) => c.card.oracleCard.name); let rest = hand, n = 0; for (const nm of known.sort((a, b) => b.length - a.length)) { const k = rest.split(nm).length - 1; if (k) { rest = rest.split(nm).join(''); n += k; } }
  ok('all 7 hand cards are cards of the imported deck', n === 7 && !/[A-Za-z]/.test(rest), n + ' matched, leftover ' + JSON.stringify(rest));
} finally { await br.close(); srv.close(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} }
console.log(bad ? 'FAILED ' + bad : 'ALL PASS'); process.exit(bad ? 1 : 0);
