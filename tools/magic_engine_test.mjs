// tools/magic_engine_test.mjs - the REAL Wagic engine in two tabs (host + guest), net=local pairing. Screenshots + log tails.
//   PORT=8981 WAIT=45000 node tools/magic_engine_test.mjs      -> writes magic_host.png / magic_guest.png into OUT (default os.tmpdir)
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os'; import { fileURLToPath } from 'url'; import { createRequire } from 'module';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const PORT = +process.env.PORT || 8981; const OUT = process.env.OUT || os.tmpdir();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.css': 'text/css' };
const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(root, u); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(r); }).listen(PORT);
const puppeteer = createRequire('C:/Users/Admin/Dev/Bemental77.github.io/package.json')('puppeteer');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-eng-'));
const br = await puppeteer.launch({ headless: 'new', userDataDir: profile, protocolTimeout: 240000, args: ['--mute-audio', '--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const logs = { host: [], guest: [] };
try {
  const base = `http://localhost:${PORT}/magic.html`;
  const mk = async (n, url) => { const p = await br.newPage(); await p.setViewport({ width: 800, height: 600 }); p.on('console', (m) => logs[n].push(m.text())); p.on('pageerror', (e) => logs[n].push('PAGEERR ' + e.message)); await p.goto(url); return p; };
  const host = await mk('host', `${base}?net=local`); await host.waitForFunction('window.__mtgReady === true'); await host.click('#hostBtn');
  await host.waitForFunction("document.getElementById('invite').value.length > 0", { timeout: 30000, polling: 200 });
  const link = await host.$eval('#invite', (e) => e.value); console.log('link', link);
  const tgt = br.waitForTarget((t) => t.url().includes('join=1'), { timeout: 30000 });
  await host.evaluate((u) => { window.open(u, 'guestwin', 'popup,width=520,height=420'); }, link);
  const guest = await (await tgt).page(); await guest.setViewport({ width: 520, height: 420 }); guest.on('console', (m) => logs.guest.push(m.text())); guest.on('pageerror', (e) => logs.guest.push('PAGEERR ' + e.message));
  await new Promise((r) => setTimeout(r, +process.env.WAIT || 45000));
  const keys = (process.env.KEYS || '').split(',').filter(Boolean);
  for (const k of keys) { const [who, key] = k.split(':'); const p = who === 'h' ? host : guest; await p.keyboard.down(key); await new Promise((r) => setTimeout(r, 200)); await p.keyboard.up(key); await new Promise((r) => setTimeout(r, +process.env.GAP || 1500)); }
  if (process.env.STACK) for (const [n, p] of [['host', host], ['guest', guest]]) { try { const c = await p.createCDPSession(); await c.send('Debugger.enable'); const paused = new Promise((r) => c.once('Debugger.paused', r)); await c.send('Debugger.pause'); const e = await Promise.race([paused, new Promise((r) => setTimeout(() => r(null), 15000))]); console.log('STACK ' + n + ': ' + (e ? e.callFrames.slice(0, 14).map((f) => f.functionName || ('wasm@' + f.location.lineNumber + ':' + f.location.columnNumber)).join(' < ') : 'no pause (not running JS)')); } catch (err) { console.log('STACK ' + n + ' failed ' + err.message.slice(0, 80)); } }
  for (const n of ['host', 'guest']) console.log('LOG ' + n + '\n' + logs[n].filter((l) => !/GL emulation|glShadeModel|hint|ReadPixels/.test(l)).slice(-15).join('\n'));
  for (const [n, p] of [['host', host], ['guest', guest]]) { try { await p.screenshot({ path: path.join(OUT, `magic_${n}.png`) }); console.log(n, JSON.stringify(await p.evaluate(() => ({ st: WagicNet.state(), role: WagicNet.role(), status: document.getElementById('status').textContent })))); } catch (e) { console.log(n + ' SCREENSHOT/EVAL FAILED ' + e.message.slice(0, 80)); } }
} finally { await br.close(); srv.close(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_e) {} }
