// node tools/decklink_iron.mjs - Archidekt link in the Ironsmith panel -> "Make a table" -> the /commander/ lobby shows the deck (99 + commander).
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os'; import { fileURLToPath } from 'url'; import { createRequire } from 'module';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const PORT = +process.env.PORT || 8141; const OUT = process.env.OUT || os.tmpdir(); fs.mkdirSync(OUT, { recursive: true });
const LINK = 'https://archidekt.com/decks/29247487/savra_queen_of_the_golgari_aristocrats';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'; const f = path.join(root, u); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(r); }).listen(PORT);
const puppeteer = createRequire('C:/Users/Admin/Dev/Bemental77.github.io/package.json')('puppeteer');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'di-'));
const br = await puppeteer.launch({ headless: 'new', userDataDir: profile, args: ['--mute-audio', '--no-sandbox', '--host-resolver-rules=MAP *.scryfall.com ~NOTFOUND, MAP *.scryfall.io ~NOTFOUND'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0; const ok = (n, c, d) => { console.log(c ? 'PASS' : 'FAIL', n, d || ''); if (!c) bad++; };
try {
  const p = await br.newPage(); await p.setViewport({ width: 1100, height: 900 }); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(`http://localhost:${PORT}/magic.html?player=Casey`); await p.waitForFunction('window.__mtgReady===true'); await sleep(400);
  await p.click('#t-commander4'); await p.waitForSelector('#ironTabPaste'); await p.click('#ironTabPaste'); await p.waitForSelector('#ironLink', { visible: true });
  await p.type('#ironLink', LINK); await p.click('#ironFetch'); await p.waitForFunction(() => document.getElementById('ironDeck').value.length > 200, { timeout: 60000 }); await sleep(600);
  console.log('PICK:', (await p.$eval('#ironPick', (e) => e.innerText)).replace(/\n/g, ' | '));
  await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded' }), p.click('#ironGo')]);
  console.log('now at', p.url());
  await p.waitForFunction(() => [...document.querySelectorAll('button')].some((e) => e.innerText.trim() === 'LOBBY'), { timeout: 120000 }); await sleep(2500);
  const click = (t) => p.evaluate((t) => { const b = [...document.querySelectorAll('button')].find((e) => e.innerText.trim() === t); if (b) { b.click(); return true; } return false; }, t);
  await click('Close keyboard'); await click('LOBBY'); await sleep(2500);
  const info = await p.evaluate(() => ({ tas: [...document.querySelectorAll('textarea')].map((t) => t.value.split('\n').filter(Boolean).length + ' lines, first: ' + t.value.split('\n')[0]), txt: (document.body.innerText.match(/[^\n]*(99|Commander|deck)[^\n]*/gi) || []).slice(0, 14) }));
  console.log(JSON.stringify(info, null, 1));
  await p.screenshot({ path: path.join(OUT, 'dl_iron_lobby.png') });
} finally { await br.close(); srv.close(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} }
console.log(bad ? 'FAILED ' + bad : 'DONE');
