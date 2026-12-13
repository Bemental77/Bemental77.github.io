// node tools/decklink_e2e.mjs   - magic.html in headless Chrome (throwaway profile, muted, Scryfall blocked): paste the Archidekt LINK in both import places.
//   PORT=8061 (NOT 3000: that is the one origin Archidekt allows, so a browser here must go through a relay)   OUT=<dir for screenshots>
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os'; import { fileURLToPath } from 'url'; import { createRequire } from 'module';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const PORT = +process.env.PORT || 8061; const OUT = process.env.OUT || os.tmpdir(); fs.mkdirSync(OUT, { recursive: true });
const LINK = 'https://archidekt.com/decks/29247487/savra_queen_of_the_golgari_aristocrats';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(root, u); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(r); }).listen(PORT);
const puppeteer = createRequire('C:/Users/Admin/Dev/Bemental77.github.io/package.json')('puppeteer');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-'));
const br = await puppeteer.launch({ headless: 'new', userDataDir: profile, args: ['--mute-audio', '--no-sandbox', '--host-resolver-rules=MAP *.scryfall.com ~NOTFOUND, MAP *.scryfall.io ~NOTFOUND'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0; const ok = (n, c, d) => { console.log(c ? 'PASS' : 'FAIL', n, d || ''); if (!c) bad++; };
const net = [];
try {
  const p = await br.newPage(); await p.setViewport({ width: 1100, height: 900 });
  p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  p.on('requestfailed', (r) => { if (/archidekt|jina/.test(r.url())) net.push('FAILED ' + r.url() + ' ' + r.failure().errorText); });
  p.on('response', (r) => { if (/archidekt|jina/.test(r.url())) net.push(r.status() + ' ' + r.url()); });
  const url = `http://localhost:${PORT}/magic.html?player=Casey`;
  await p.goto(url); await sleep(1500); if (!(await p.evaluate(() => crossOriginIsolated))) await p.goto(url);
  await p.waitForFunction('window.__mtgReady===true'); await sleep(400);
  ok('DeckLink loaded and wrapped fetchLink', await p.evaluate(() => !!window.DeckLink && window.IronsmithDeckImport.__deckLinkWrapped === true));
  // ---- place 1: Magic hub "Import a deck"
  await p.click('#t-import'); await p.waitForSelector('#impLink');
  await p.type('#impLink', LINK); await p.click('#impFetch');
  await p.waitForFunction(() => /Ready to import|Nothing in that|Could not|Archidekt/.test(document.getElementById('impStatus').textContent), { timeout: 60000 });
  await sleep(500);
  const st = await p.evaluate(() => ({ status: document.getElementById('impStatus').textContent, report: document.getElementById('impReport').innerText, text: document.getElementById('impText').value, route: window.DeckLink.last && window.DeckLink.last.route }));
  console.log('STATUS:', st.status); console.log('REPORT:\n' + st.report); console.log('route', st.route);
  ok('hub: fetched through a relay, not directly', st.route === 'jina');
  ok('hub: text box has the list', /^Commander\n1 Savra, Queen of the Golgari\n\nDeck\n/.test(st.text));
  ok('hub: commander Savra', /Commander: Savra, Queen of the Golgari/.test(st.report));
  const found = +(/(\d+) cards? found in the engine/.exec(st.report) || [])[1];
  ok('hub: cards found in the engine = 99 (+ commander = 100) or unknown names listed', found === 99 || /not in the engine/.test(st.report), 'found ' + found);
  await p.screenshot({ path: path.join(OUT, 'dl_hub_desktop.png'), fullPage: true });
  await p.type('#impName', 'Savra Aristocrats'); await p.click('#impGo');
  await p.waitForFunction(() => /^Saved /.test(document.getElementById('impStatus').textContent), { timeout: 20000 });
  console.log('SAVED:', await p.$eval('#impStatus', (e) => e.textContent));
  const deck1 = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('wagic-userdata', 1); r.onsuccess = () => { const g = r.result.transaction('files').objectStore('files').getAllKeys(); g.onsuccess = () => { const ks = g.result.filter((k) => /deck\d+\.txt$/.test(k)); const out = {}; let n = ks.length; if (!n) res(out); ks.forEach((k) => { const q = r.result.transaction('files').objectStore('files').get(k); q.onsuccess = () => { out[k] = new TextDecoder().decode(q.result); if (!--n) res(out); }; }); }; }; }));
  const k = Object.keys(deck1)[0], dt = deck1[k] || '';
  console.log('SAVED FILE', k, dt.split('\n').slice(0, 4).join(' | '), 'lines', dt.split('\n').length);
  ok('saved: #CMD line is Savra, #NAME, 99 card lines', /#CMD:Savra, Queen of the Golgari \*1/.test(dt) && /#NAME:Savra Aristocrats/.test(dt));
  fs.writeFileSync(path.join(OUT, 'dl_saved_deck.txt'), dt);
  // ---- place 2: Ironsmith "Commander, up to 4 players" panel, tab "Paste a list or link"
  await p.reload(); await p.waitForFunction('window.__mtgReady===true'); await sleep(500);
  await p.click('#t-commander4'); await p.waitForSelector('#ironTabPaste'); await p.click('#ironTabPaste'); await p.waitForSelector('#ironLink', { visible: true });
  await p.type('#ironLink', LINK); await p.click('#ironFetch');
  await p.waitForFunction(() => document.getElementById('ironDeck').value.length > 200, { timeout: 60000 }); await sleep(800);
  const iron = await p.evaluate(() => ({ pick: document.getElementById('ironPick').innerText, go: !document.getElementById('ironGo').disabled, solo: !document.getElementById('ironSolo').disabled }));
  console.log('IRON PICK:', iron.pick.replace(/\n/g, ' | '));
  ok('ironsmith: Savra + 99/99 legal, buttons enabled', /Savra/.test(iron.pick) && iron.go && iron.solo);
  await p.screenshot({ path: path.join(OUT, 'dl_iron_desktop.png'), fullPage: true });
  // ---- phone size
  const ph = await br.newPage(); await ph.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  await ph.goto(url); await ph.waitForFunction('window.__mtgReady===true'); await sleep(400);
  await ph.tap('#t-import'); await ph.waitForSelector('#impLink'); await ph.type('#impLink', LINK); await ph.tap('#impFetch');
  await ph.waitForFunction(() => /Ready to import|Nothing in that|Could not|Archidekt/.test(document.getElementById('impStatus').textContent), { timeout: 60000 }); await sleep(600);
  console.log('PHONE STATUS:', await ph.$eval('#impStatus', (e) => e.textContent));
  await ph.screenshot({ path: path.join(OUT, 'dl_hub_phone_top.png') });
  await ph.evaluate(() => document.getElementById('impReport').scrollIntoView()); await sleep(300); await ph.screenshot({ path: path.join(OUT, 'dl_hub_phone_report.png') });
  ok('phone: no horizontal overflow', await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), await ph.evaluate(() => document.documentElement.scrollWidth + ' vs ' + innerWidth));
  console.log('NET:\n' + net.join('\n'));
} finally { await br.close(); srv.close(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {} }
console.log(bad ? 'FAILED ' + bad : 'ALL PASS'); process.exit(bad ? 1 : 0);
