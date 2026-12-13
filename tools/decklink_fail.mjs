// node tools/decklink_fail.mjs - every route fails (r.jina.ai blocked at DNS, Archidekt blocked by CORS): the on-screen message must name each failure and give the paste path.
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os'; import { fileURLToPath } from 'url'; import { createRequire } from 'module';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const PORT = +process.env.PORT || 8181; const OUT = process.env.OUT || os.tmpdir();
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(root, u); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': u.endsWith('.html') ? 'text/html' : u.endsWith('.js') ? 'text/javascript' : u.endsWith('.json') ? 'application/json' : 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(r); }).listen(PORT);
const puppeteer = createRequire('C:/Users/Admin/Dev/Bemental77.github.io/package.json')('puppeteer');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'df-'));
const br = await puppeteer.launch({ headless: 'new', userDataDir: profile, args: ['--mute-audio', '--no-sandbox', '--host-resolver-rules=MAP *.scryfall.com ~NOTFOUND, MAP *.scryfall.io ~NOTFOUND, MAP r.jina.ai ~NOTFOUND'] });
let bad = 0;
try {
  const p = await br.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`http://localhost:${PORT}/magic.html?player=Casey`); await p.waitForFunction('window.__mtgReady===true');
  await p.tap('#t-import'); await p.waitForSelector('#impLink'); await p.type('#impLink', 'https://archidekt.com/decks/29247487/savra_queen_of_the_golgari_aristocrats'); await p.tap('#impFetch');
  await p.waitForFunction(() => /Could not/.test(document.getElementById('impStatus').textContent), { timeout: 60000 });
  const m = await p.$eval('#impStatus', (e) => e.textContent); console.log('MESSAGE:', m);
  if (!/Archidekt directly: no reply/.test(m) || !/r\.jina\.ai: no reply/.test(m) || !/Export, then Copy/.test(m)) { bad++; console.log('FAIL message missing parts'); }
  await p.screenshot({ path: path.join(OUT, 'dl_fail_phone.png') });
} finally { await br.close(); srv.close(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} }
console.log(bad ? 'FAILED' : 'PASS'); process.exit(bad ? 1 : 0);
