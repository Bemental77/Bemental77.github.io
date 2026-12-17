// tools/pokemonTactics_version_test.mjs -- THE GAME'S VERSION (v1.0.1, the owner: "Should start showing the version on the start too").
//
//   node tools/pokemonTactics_version_test.mjs                                   Node checks
//   TACTICS_BROWSER=1 node tools/pokemonTactics_version_test.mjs                 + the page on a phone (390x844, touch) and a desktop, headless, muted
//   TACTICS_BASE=https://caseybement.com TACTICS_BROWSER=1 node tools/...        the same page checks against a deployed site (no local server)
//
// Checks:
//   ONE SOURCE   pokemonTactics/js/version.js exports GAME_VERSION (three whole numbers, '1.1.3' for this release; '1.1.2' before it) and is the ONLY file of the game's
//                code (pokemonTactics/**.js / .html / .json, pokemonTactics.html) that writes the number; words.js holds the label ('v' + the holes).
//   THE TITLE    the start screen's view carries exactly 'v' + GAME_VERSION, and the renderer DRAWS it (said()) in the ROM font (a ledger entry), on the
//                Johto title, the Johto + Kanto title, CONTINUE with a Johto run and with a Kanto run (the summary open), and the quick battle's title.
//                Its pixels: the frame with the label minus the frame without it is a small box in the bottom-right corner, inside 240x160, never on
//                the menu's window, CONTINUE's summary or the title window. OPTIONS (not the start) carries no version.
//   THE PAGE     the phone and the desktop page: the hook's version is GAME_VERSION, the title's drawn strings include 'v' + GAME_VERSION, the canvas'
//                bottom-right corner equals Node's frame there (the label is on the screen), and the line under the picture names the version.
// Screenshots go to TACTICS_OUT/version.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, fnv, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics version');
const JF = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const W = 240, H = 160;

/* ---------------------------------------------------------------- ONE SOURCE */
let V = null;
try { V = await tmod('version.js'); } catch (e) { c.ok(false, 'pokemonTactics/js/version.js exists and loads', String(e && e.message)); }
const GAME_VERSION = V ? V.GAME_VERSION : null;
c.ok(typeof GAME_VERSION === 'string' && /^\d+\.\d+\.\d+$/.test(GAME_VERSION), 'GAME_VERSION is three whole numbers', J(GAME_VERSION));
c.eq(GAME_VERSION, '1.1.3', 'this release is v1.1.3 (the patch after v1.1.2, the Cerulean water fix: the Brock battle glitches -- the phase songs pick up where they were left, a late frame catches up at most 4 ticks)');
const W0 = await tmod('words.js');
const LABEL = 'v' + GAME_VERSION;
c.ok(typeof W0.versionLabel === 'function' && W0.versionLabel() === LABEL, "words.js versionLabel() is exactly 'v' + GAME_VERSION", J(W0.versionLabel && W0.versionLabel()));
c.ok(W0.WORDS.version && W0.WORDS.version.startsWith('v') && !/\d/.test(W0.WORDS.version), "the ledger's label ('version') carries the 'v' and no number", J(W0.WORDS.version));
c.ok(W0.isLedgerText(LABEL), 'the drawn label is a ledger entry (the rule audit accounts for it)');
{
  const files = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|mjs|html|json)$/.test(e.name)) files.push(p); } })(tfile());
  files.push(path.join(root, 'pokemonTactics.html'));
  const rel = (p) => path.relative(root, p).replace(/\\/g, '/');
  const esc = String(GAME_VERSION).replace(/\./g, '\\.');
  const re = new RegExp('(^|[^0-9.])' + esc + '($|[^0-9.])');
  // the ROM the game reads is "Pokemon SoulGold v1.1.1" (the ROM hack's own version, not the game's): that name is not the game's number
  const holders = files.filter((f) => fs.existsSync(f) && re.test(fs.readFileSync(f, 'utf8').replace(/SoulGold v1\.1\.1/g, 'SoulGold (its own version)'))).map(rel);
  c.eq(holders, ['pokemonTactics/js/version.js'], 'version.js is the only file of the game\'s code that writes the number ' + GAME_VERSION);
}

/* ---------------------------------------------------------------- THE TITLE (Node) */
const rom = readRom();
const base = { rom, manifest: JF(tfile('stage.manifest.json')), storyManifest: JF(tfile('story.manifest.json')), textManifest: JF(path.join(root, 'pokemonarena', 'text_manifest.json')) };
const uvPath = path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
const uvb = fs.existsSync(uvPath) ? fs.readFileSync(uvPath) : null;
const { buildCampaignGame } = await tmod('campaign_game.js');
const GJ = buildCampaignGame(base);
const G = uvb ? buildCampaignGame({ ...base, uv: new Uint8Array(uvb.buffer, uvb.byteOffset, uvb.length) }) : GJ;
const CM = await tmod('campaign.js');
const P = await tmod('progress.js');

/** the box of pixels where two frames differ, or null */
function diffBox(a, b) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const boxes = {};          // the label's pixel box per case, for the page check
/** a title-look view: the label in the view, drawn, and its pixels in the corner only */
function checkTitle(name, game, model, render) {
  const v = game.C ? game.C.view(model) : model;
  const t = v.title;
  c.eq(t && t.version, LABEL, name + ": the start screen's view carries exactly 'v' + GAME_VERSION");
  if (!t) return;
  if (game.said) game.said(model);
  const on = render(v);
  const said = game.said ? game.said(model) : (game.screen ? game.screen.said() : []);
  c.ok(said.includes(LABEL), name + ': the renderer draws ' + LABEL, J(said.slice(0, 20)));
  const off = render({ ...v, title: { ...t, version: undefined } });
  const b = diffBox(on.rgba, off.rgba);
  c.ok(!!b, name + ': the label changes the picture');
  if (!b) return;
  boxes[name] = b;
  c.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H, name + ': the label is inside the 240x160 picture', J(b));
  c.ok(b.w <= 40 && b.h <= 12, name + ': the label is small (at most 40x12 px)', J(b));
  c.ok(b.x >= W / 2 && b.y >= H - 24, name + ': the label sits in the bottom-right corner', J(b));
  const m = t.menu, menuBox = { x: m.x - 8, y: m.y - 8, w: m.w + 16, h: m.rows.length * (m.pitch || 16) + 16 };
  c.ok(!meets(b, menuBox), name + ': the label is clear of the menu window (its border included)', J([b, menuBox]));
  if (t.summary) { const s = t.summary, sb = { x: s.x - 8, y: s.y - 8, w: s.w + 16, h: s.h + 16 }; c.ok(!meets(b, sb), name + ": the label is clear of CONTINUE's summary", J([b, sb])); }
  c.ok(!meets(b, { x: 32, y: 6, w: 176, h: 48 }), name + ': the label is clear of the title window', J(b));
}
const camp = (game) => (v) => game.screen.render(v, null, null);
const press = (C, m, ...as) => { for (const a of as) m = C.press(m, a).model; return m; };
function newRun(Gm, down = 0) {
  const C = Gm.C; let m = C.init({ seed: 3 }); m = C.press(m, 'a').model;
  if (m.scene === 'zone') { for (let i = 0; i < down; i++) m = C.press(m, 'down').model; m = C.press(m, 'a').model; }
  if (m.scene === 'fmode') m = C.press(m, 'a').model;
  return press(C, m, 'a', 'a');
}
const savedOf = (Gm, m) => { const r = Gm.C.saveRecord(m); return P.decodeSave(Gm.kit.pack, P.encodeSave(r.record.run, r.record.battle, 1, r.record.after || null), Gm.story.stages.length, Gm.saveWorld); };
checkTitle('johto title', GJ, GJ.C.init({ seed: 1 }), camp(GJ));
checkTitle('johto continue', GJ, GJ.C.init({ seed: 1, saved: savedOf(GJ, newRun(GJ)) }), camp(GJ));
if (uvb) {
  checkTitle('johto+kanto title', G, G.C.init({ seed: 1 }), camp(G));
  const mk = newRun(G, 1);
  c.eq(mk.run && mk.run.region, 'kanto-uv', 'a Kanto run is made for the Kanto CONTINUE case');
  checkTitle('kanto continue', G, G.C.init({ seed: 1, saved: savedOf(G, mk) }), camp(G));
} else console.log('SKIP the Kanto cases: no Ultra Violet ROM');
{
  let o = GJ.C.init({ seed: 1 });
  for (let i = 0; i < 12 && GJ.C.titleRows(o)[o.cur].id !== 'options'; i++) o = GJ.C.press(o, 'down').model;
  o = GJ.C.press(o, 'a').model;
  c.eq([o.scene, GJ.C.view(o).title.version], ['options', undefined], 'OPTIONS (not the start screen) carries no version');
}
{
  const { buildGame } = await tmod('game.js');
  const g = buildGame({ rom, manifest: base.manifest, textManifest: base.textManifest });
  const T = g.tactics, scr = g.screen;
  const m = T.init ? T.init({ seed: 1 }) : null;
  const v = m && T.view ? T.view(m) : null;
  if (v && v.scene === 'title') checkTitle('quick title', { screen: scr }, v, (vv) => scr.render(vv));
  else c.ok(false, 'the quick battle opens on its title', J(v && v.scene));
}

/* ---------------------------------------------------------------- THE PAGE */
if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  const shots = outDir('version');
  const nodeTitle = GJ.render(GJ.C.init({ seed: 7 })).rgba;
  const corner = boxes['johto title'] || { x: 196, y: 144, w: 40, h: 12 };
  const crop = (rgba) => { const o = []; for (let y = corner.y; y < corner.y + corner.h; y++) for (let x = corner.x; x < corner.x + corner.w; x++) { const i = (y * W + x) * 4; o.push(rgba[i], rgba[i + 1], rgba[i + 2]); } return o; };
  const want = fnv(Uint8Array.from(crop(nodeTitle)));
  let srv = null;
  try {
    srv = await startServer();
    for (const arm of [{ name: 'phone', width: 390, height: 844, mobile: true }, { name: 'desktop', width: 1280, height: 900, mobile: false }]) {
      await withBrowser({ port: CDP0 + (arm.mobile ? 0 : 1), width: arm.width, height: arm.height, mobile: arm.mobile, lock: false }, async (page) => {
        if (arm.mobile) await page.setViewport(arm.width, arm.height, { mobile: true, dpr: 2 });
        const Hk = 'window.__tacticsHub', ev = (s) => page.eval(s);
        await page.navigate(BASE + '/pokemonTactics/?seed=7');
        const st = await page.waitFor(`${Hk} && ${Hk}.state !== 'boot' && ${Hk}.state`, { timeoutMs: 180000 });
        c.eq(st, 'ready', arm.name + ': the page boots', await ev(`${Hk}.error`));
        await ev(`${Hk}.pause(true)`); await sleep(200);
        const scene = await ev(`${Hk}.campaign ? ${Hk}.campaign().scene : null`);
        c.eq(scene, 'title', arm.name + ': the page opens on the start screen');
        c.eq(await ev(`${Hk}.version`), GAME_VERSION, arm.name + ': the page runs version ' + GAME_VERSION);
        await ev(`${Hk}.tick(1)`);
        const said = await ev(`${Hk}.said()`);
        c.ok(Array.isArray(said) && said.includes(LABEL), arm.name + ': the start screen draws ' + LABEL, J(said));
        const got = await ev(`(() => { const cv = document.querySelector('canvas'); const d = cv.getContext('2d').getImageData(${corner.x}, ${corner.y}, ${corner.w}, ${corner.h}).data; const o = []; for (let i = 0; i < d.length; i += 4) o.push(d[i], d[i + 1], d[i + 2]); return o; })()`);
        c.eq(fnv(Uint8Array.from(got)), want, arm.name + ": the canvas' bottom-right corner is Node's frame there (the label is on the screen)");
        const status = await ev(`document.getElementById('romStatus').textContent`);
        c.ok(status.includes('Pokemon Tactics ' + LABEL), arm.name + ': the line under the picture names the version', status);
        await page.screenshot(path.join(shots, arm.name + '_title.png'));
      });
    }
  } catch (e) {
    c.ok(false, 'the page checks ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
  console.log('screenshots: ' + shots);
}
c.finish();
