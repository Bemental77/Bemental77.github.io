// tools/pokemonTactics_page_test.mjs -- /pokemonTactics/ in headless Chrome (muted, throwaway profile, reaped in finally).
//
//   TACTICS_PORT=8400 TACTICS_CDP=9600 node tools/pokemonTactics_page_test.mjs
//
// Arms (one browser at a time, each a fresh profile):
//   desktop  /pokemonTactics.html?seed=S redirects to /pokemonTactics/ keeping the query; the page boots to 'ready'; the DOM is the Arena's allowed chrome
//            only (pokemonarena/INAPP.md rule 2) with ONE canvas; a whole game is played from the title to the ROM's victory line with CDP KEYBOARD
//            events only (the decisions are the scripted player's, tools/pokemonTactics_play.mjs, read off the page's own model; while the page is
//            animating, the test fast-forwards the page's clock with the hook instead of waiting in real time); at the end the page's sim hash equals
//            its replay hash AND the same commands replayed in NODE give the same hash; the canvas pixels equal the page renderer's frame AND the Node
//            renderer's frame of the same view; every network request is the page, js/mjs, css, json or the ROM; no page error. The Controls panel
//            opens from the title's CONTROLS row (an in-canvas choice) and closes again.
//   mobile   a phone viewport with touch: the touch pad is shown, and one whole player turn is played with TAPS on the canvas only (START on the title,
//            a tap to skip each message, then for every unit: tap it, tap a cell of its reach, tap WAIT), after which the enemy phase starts.
//   missing  the ROM answers 404: the error screen (kind 'missing') with Try again; the canvas is hidden.
//   flipped  the ROM with ONE BIT flipped: the error screen (kind 'hash').
// Screenshots go to TACTICS_OUT/page.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, startServer, stopServer, reapLeaks, readRom, tmod, tfile, outDir, root, fnv, BASE, CDP0, J, sleep } from './pokemonTactics_lib.mjs';
import { withBrowser } from './headless_cdp.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics page');
const SEED = 7;
const H = 'window.__tacticsHub';
const shots = outDir('page');
const shot = (page, name) => page.screenshot(path.join(shots, name + '.png'));
const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const textManifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
const { buildGame, quickRoster } = await tmod('game.js');
const { WORDS } = await tmod('words.js');
const g = buildGame({ rom, manifest, textManifest, roster: quickRoster(SEED) });   // (quick4, quickr) the page's first QUICK BATTLE: 4 random a side, drawn from its seed
const T = g.tactics;

const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78], start: ['p', 'KeyP', 80] };
const ALT = { a: ['Enter', 'Enter', 13], b: ['Backspace', 'Backspace', 8] };
const errsOf = (page) => page.errors.concat(page.console.filter((m) => m.type === 'error').map((m) => 'console.error: ' + m.text));

async function logicalToPage(page, lx, ly) {
  const r = await page.eval(`(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(), cs = getComputedStyle(c); const bl = parseFloat(cs.borderLeftWidth), bt = parseFloat(cs.borderTopWidth); return { x: b.left + bl, y: b.top + bt, w: b.width - 2 * bl, h: b.height - 2 * bt }; })()`);
  return { x: r.x + ((lx + 0.5) / 240) * r.w, y: r.y + ((ly + 0.5) / 160) * r.h };
}
async function tapLogical(page, lx, ly) { const p = await logicalToPage(page, lx, ly); await page.tap(p.x, p.y); await sleep(60); }

// the DOM inventory: every element under <body> must sit inside one of the Arena's allowed chrome containers
// + the Arena's sound system (audio.js mounts it unchanged): its 'tap for sound' prompt, its toast and its SOUND panel (the same chrome the Arena's pages carry)
// + the Arena's audio bar (audiobar.js: mute + master volume) in the header, or floating as #audioBar beside the exit button on a phone held sideways in fullscreen
// + THE DEBUG REPORT's corner button (#debugFull: Controls' "Debug report" where the header, and so Controls, is hidden -- fullscreen held sideways)
// + THE SAVE ROW (#saveRow, v1.1.11: the header's Export save / Import save, in a row of their own on a phone held upright, where the header has no room)
const ALLOWED = ['top', 'fullExit', 'audioBar', 'debugFull', 'dpad', 'screenWrap', 'ab', 'note', 'saveRow', 'romStatus', 'keys', 'live', 'controlsDialog', 'soundPrompt', 'soundToast', 'soundDialog'];
const INVENTORY = `(() => {
  const allowed = ${J(ALLOWED)}, out = { strays: [], canvases: document.querySelectorAll('canvas').length, imgs: document.querySelectorAll('img, picture, video, iframe, object, embed').length, svgs: [], bgImages: [] };
  for (const el of document.body.querySelectorAll('*')) {
    if (/^(SCRIPT|NOSCRIPT|STYLE)$/.test(el.tagName)) continue;
    if (el.parentElement === document.getElementById('play') && /^(dpad|screenWrap|ab)$/.test(el.id)) continue;
    if (el.id === 'play') continue;
    let p = el, ok = false;
    while (p && p !== document.body) { if (allowed.indexOf(p.id) >= 0) { ok = true; break; } p = p.parentElement; }
    if (!ok) out.strays.push(el.tagName + '#' + el.id + '.' + el.className);
    if (el.tagName === 'svg' && !el.closest('#fullBtn, #fullExit, #abMute, #abFold')) out.svgs.push(el.parentElement.id);
    const bi = getComputedStyle(el).backgroundImage;
    if (bi && bi !== 'none' && /url\\(/.test(bi)) out.bgImages.push(el.tagName + '#' + el.id + ' ' + bi.slice(0, 60));
  }
  return out;
})()`;

function watchNetwork(page) {
  const reqs = [];
  page.handlers.push((m) => { if (m.method === 'Network.requestWillBeSent') reqs.push({ url: m.params.request.url, type: m.params.type }); });
  return { reqs, enable: () => page.send('Network.enable') };
}
const ALLOWED_PATH = /(\.html|\.js|\.mjs|\.css|\.json|\.gba)$/;

/* ------------------------------------------------------------------------------------------------ desktop: keyboard win */
async function desktopArm(page) {
  const net = watchNetwork(page); await net.enable();
  await page.navigate(BASE + '/pokemonTactics.html?seed=' + SEED);
  const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
  c.eq(st, 'ready', 'desktop: the page boots to ready', await page.eval(`${H}.error`));
  c.eq(await page.eval('location.pathname + location.search'), '/pokemonTactics/?seed=' + SEED, 'the root /pokemonTactics.html redirects to /pokemonTactics/ and keeps the query');
  c.eq(await page.eval(`${H}.seed`), SEED, 'the ?seed= query is the game seed');
  await sleep(300);
  await shot(page, 'd01_title');

  const inv = await page.eval(INVENTORY);
  c.eq(inv.strays, [], 'DOM inventory: every element is inside the allowed chrome (' + ALLOWED.join(', ') + ')');
  c.eq(inv.canvases, 1, 'DOM inventory: exactly one canvas');
  c.eq(inv.imgs, 0, 'DOM inventory: no img / picture / video / iframe / object / embed');
  c.eq(inv.svgs, [], 'DOM inventory: the only SVGs are the Fullscreen and speaker icons');
  c.eq(inv.bgImages, [], 'DOM inventory: no CSS background image');
  const visible = await page.eval(`[...document.querySelectorAll('#top button, #top a')].filter((e) => e.offsetParent !== null).map((e) => e.id || e.className)`);
  c.eq(visible.sort(), ['abMute', 'controlsBtn', 'exportBtn', 'fullBtn', 'importBtn'].sort(), 'the header (a wide window) carries Controls, Export save, Import save, the mute button (+ the volume slider) and Fullscreen only', J(visible));

  // the title is the campaign's (NEW GAME, QUICK BATTLE, VERSUS, TRAINER, OPTIONS): the Controls panel from OPTIONS > CONTROLS: down x4, A, A -> open; B (Escape) closes
  c.eq((await page.eval(`${H}.cview()`)).title.menu.rows.map((r) => r.id), ['new', 'quick', 'versus', 'trainer', 'options'], 'the title offers NEW GAME, QUICK BATTLE, VERSUS, TRAINER, OPTIONS (CONTROLS, SPEED, SOUND are in OPTIONS)');
  // OPTIONS (down x4, A) -> CONTROLS (its first row, A)
  await page.press(...KEY.down); await sleep(80); await page.press(...KEY.down); await sleep(80); await page.press(...KEY.down); await sleep(80); await page.press(...KEY.down); await sleep(80); await page.press(...KEY.a); await sleep(80);
  c.eq(await page.eval(`${H}.campaign().scene`), 'options', 'the title OPTIONS row opens OPTIONS');
  // (present.js) the title -> OPTIONS fade takes no input while it plays, as the ROM's: wait for it to end
  await page.waitFor(`!${H}.present || !${H}.present().kind`, { timeoutMs: 5000 }).catch(() => false);
  await page.press(...KEY.a);
  await page.waitFor(`${H}.dialogOpen()`, { timeoutMs: 10000 }).catch(() => false);
  c.ok(await page.eval(`${H}.dialogOpen() && !document.getElementById('controlsDialog').hidden`), 'OPTIONS > CONTROLS opens the Controls panel');
  await shot(page, 'd02_controls');
  await page.press('Escape', 'Escape', 27); await sleep(250);
  c.ok(!(await page.eval(`${H}.dialogOpen()`)), 'Escape closes the Controls panel');
  await page.eval(`document.getElementById('hub').focus()`);
  await page.press(...KEY.b); await sleep(80);                                   // B: OPTIONS -> the title, the cursor on OPTIONS
  await page.waitFor(`!${H}.present || !${H}.present().kind`, { timeoutMs: 5000 }).catch(() => false);   // (present.js) the fade back to the title
  await page.press(...KEY.up); await sleep(80); await page.press(...KEY.up); await sleep(80); await page.press(...KEY.up); await sleep(80);
  c.eq((await page.eval(`${H}.cview()`)).title.menu.cursor, 1, 'the cursor is on QUICK BATTLE');
  await page.press(...KEY.a); await sleep(80);
  c.eq(await page.eval(`${H}.stageId()`), 'violet-gym', 'QUICK BATTLE starts the one-stage Violet Gym battle');

  // the whole game by keyboard
  const p = makePlayer(g);
  let presses = 0, ffwd = 0, alt = 0, shotsTaken = new Set(), last = null;
  const t0 = Date.now();
  for (let guard = 0; guard < 6000; guard++) {
    const m = await page.eval(`${H}.model()`);
    const v = T.view(m);
    const tag = v.scene === 'result' ? 'result' : v.forecast ? 'forecast' : v.moves ? 'moves' : v.menu ? 'menu_' + v.mode : v.duel && v.msg ? 'exchange' : v.banner ? 'banner' + v.banner.side : v.overlay && v.overlay.kind === 'reach' ? 'reach' : null;
    if (tag && !shotsTaken.has(tag)) { shotsTaken.add(tag); await shot(page, 'd' + String(3 + shotsTaken.size).padStart(2, '0') + '_' + tag); }
    if (v.scene === 'result') { last = m; break; }
    const k = p.next(m);
    if (k === null) { last = m; break; }
    if (k === 'tick') { await page.eval(`${H}.tick(6)`); ffwd += 6; continue; }
    const useAlt = ALT[k] && (presses % 5 === 0);
    await page.press(...(useAlt ? ALT[k] : KEY[k])); presses++; if (useAlt) alt++;
    await page.waitFor(`${H}.model().tick !== ${m.tick} || ${H}.hash() !== ${J(T.hash(m))} || ${H}.model().cursor !== ${m.cursor} || ${H}.model().mode !== ${J(m.mode)}`, { timeoutMs: 3000, pollMs: 20 }).catch(() => {});
  }
  console.log('keyboard game: ' + presses + ' key presses (' + alt + ' on Enter / Backspace), ' + ffwd + ' frames fast-forwarded, ' + (Date.now() - t0) + ' ms');
  c.ok(!!last && last.scene === 'result', 'the keyboard game reaches the result screen', last && last.scene);
  c.eq(last && last.result && last.result.winner, 0, 'the keyboard game is a WIN');
  await sleep(200);
  await shot(page, 'd20_victory');
  const said = await page.eval(`${H}.said()`);
  // the victory line, composed from the ROM here (battle_text.js 'result.win' with the ROM trainer) and never written into this file
  const winLine = g.env.msg('result.win', { foeName: g.env.foeName }).split(/\\p|\n/)[0].replace(/\s+/g, ' ').trim();
  c.ok(winLine.length > 8 && said.some((s) => s.replace(/\s+/g, ' ').trim() === winLine), "the result window draws the ROM's victory line (result.win with the ROM trainer)", J(said.filter((s) => s.includes(g.env.foeName))));

  // replay: page live == page replay == Node replay
  const cmds = await page.eval(`${H}.commands()`), liveHash = await page.eval(`${H}.hash()`), pageReplay = await page.eval(`${H}.replayHash()`);
  const nodeReplay = g.replay(SEED, cmds).hash;
  c.ok(cmds.length > 10, 'the game logged its sim commands', cmds.length);
  c.eq(pageReplay, liveHash, 'Chrome: replaying the logged commands gives the live sim hash');
  c.eq(nodeReplay, liveHash, 'Node vs Chrome: the same commands replayed in Node give the same sim hash');
  // pixels: canvas == Chrome renderer == Node renderer of the same view
  await page.eval(`${H}.pause(true)`); await sleep(100);
  const view = await page.eval(`${H}.view()`), canvasHash = await page.eval(`${H}.canvasHash()`), frameHash = await page.eval(`${H}.frameHash()`);
  c.eq(canvasHash, frameHash, 'the canvas shows exactly the renderer\'s frame');
  c.eq(fnv(g.screen.render(view).rgba), frameHash, 'Node vs Chrome: the Node renderer draws the same pixels for the same view');
  await page.eval(`${H}.pause(false)`);
  const drawnWords = await page.eval(`${H}.words()`);
  c.ok(drawnWords.length > 0 && drawnWords.every((k) => Object.prototype.hasOwnProperty.call(WORDS, k)), 'every site word the page drew is a key of the words.js ledger (' + drawnWords.length + ' keys)', J(drawnWords));

  // network
  const bad = net.reqs.filter((r) => { if (/^data:/.test(r.url)) return false; const u = new URL(r.url); return !ALLOWED_PATH.test(decodeURIComponent(u.pathname)) && !/\/$/.test(u.pathname); });
  c.eq(bad.map((r) => r.url), [], 'network: every request is the page, js/mjs, css, json or the ROM (' + net.reqs.length + ' requests)');
  c.ok(net.reqs.some((r) => /SoulGold/.test(r.url)), 'network: the ROM was fetched from this site');
  c.ok(net.reqs.every((r) => /^data:/.test(r.url) || new URL(r.url).origin === new URL(BASE).origin), 'network: nothing left this origin');
  c.eq(errsOf(page), [], 'desktop: no page errors');
}

/* ------------------------------------------------------------------------------------------------ mobile: a tap-only turn */
async function mobileArm(page) {
  await page.navigate(BASE + '/pokemonTactics/?seed=' + SEED);
  const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
  c.eq(st, 'ready', 'mobile: the page boots to ready');
  await sleep(700);
  c.eq(await page.eval('document.body.dataset.pad'), 'on', 'mobile: the touch pad is shown');
  await shot(page, 'm01_title');
  const tmenu = (await page.eval(`${H}.cview()`)).title.menu, qi = tmenu.rows.findIndex((r) => r.id === 'quick');
  await tapLogical(page, tmenu.x + 10, tmenu.y + qi * tmenu.pitch + 4);          // QUICK BATTLE
  let units = 0, taps = 1;
  for (let guard = 0; guard < 400; guard++) {
    const m = await page.eval(`${H}.model()`), v = T.view(m);
    if (m.scene !== 'map') { await sleep(50); continue; }
    if (m.sim.phase === 1 || m.sim.turn > 1) break;
    if (T.busy(m)) { if (v.msg || v.banner) { await tapLogical(page, 120, 80); taps++; } else await sleep(40); continue; }
    if (v.mode === 'free') {
      const u = m.sim.units.find((x) => x.side === 0 && x.alive && !x.acted);
      if (!u) break;
      const W = m.sim.terrain.w;
      await tapLogical(page, (u.cell % W) * 16 - m.cam.x + 8, ((u.cell / W) | 0) * 16 - m.cam.y + 8); taps++;
      continue;
    }
    if (v.mode === 'select') {
      const W = m.sim.terrain.w, me = m.sim.units.find((x) => x.id === m.sel.unit);
      // a stop other than the start that is on screen, else the start itself
      const on = (cl) => { const x = (cl % W) * 16 - m.cam.x, y = ((cl / W) | 0) * 16 - m.cam.y; return x >= 0 && y >= 0 && x <= 224 && y <= 144; };
      const stop = m.sel.stops.find((cl) => cl !== me.cell && on(cl) && !m.sim.units.some((o) => o.alive && o.cell === cl)) ?? me.cell;
      await tapLogical(page, (stop % W) * 16 - m.cam.x + 8, ((stop / W) | 0) * 16 - m.cam.y + 8); taps++;
      if (units === 0) await shot(page, 'm02_reach');
      continue;
    }
    if (v.mode === 'action') {
      const i = v.menu.rows.findIndex((r) => r.id === 'wait');
      if (units === 0) await shot(page, 'm03_action');
      await tapLogical(page, v.menu.x + 8, v.menu.y + i * (v.menu.pitch || 16) + 6); taps++; units++;
      continue;
    }
    if (v.mode === 'face') { const ch = v.fh.chips.find((x) => x.id === 'wait'); await tapLogical(page, ch.x + 8, ch.y + 8); taps++; continue; }   // [fh] FFT's facing select: its WAIT chip
    await sleep(40);
  }
  const m = await page.eval(`${H}.model()`);
  console.log('tap turn: ' + taps + ' taps, ' + units + ' units waited');
  c.eq(units, 4, 'mobile: all four player units were moved and waited by taps (quick4: 4 a side)');
  c.ok(m.sim.phase === 1 || m.sim.turn > 1, 'mobile: after the taps the enemy phase began', 'phase ' + m.sim.phase + ' turn ' + m.sim.turn);
  c.eq(m.log.filter((x) => x.t === 'wait').length >= 4, true, 'mobile: four wait commands were logged', J(m.log.map((x) => x.t)));
  await sleep(500); await shot(page, 'm04_enemy_phase');
  c.eq(errsOf(page), [], 'mobile: no page errors');

  // THE SUSPEND SAVE on a phone: let the enemy phase finish, read the save, reload the page, CONTINUE by a tap, same game state
  await page.eval(`${H}.pause(true)`);
  for (let i = 0; i < 4000 && await page.eval(`${H}.model().sim.phase === 1 && !${H}.model().sim.over`); i += 50) await page.eval(`${H}.tick(50)`);
  await page.eval(`${H}.tick(200)`);
  const before = await page.eval(`({ hash: ${H}.hash(), n: ${H}.commands().length, save: JSON.parse(localStorage.getItem('tactics.suspend.v1') || 'null') })`);
  c.ok(before.save && before.save.v === 1, 'mobile save: a suspend save is in localStorage', J(before.save && { v: before.save.v, n: before.save.commands.length }));
  c.eq(before.save && before.save.commands.length, before.n, 'mobile save: it holds every command played so far (' + before.n + ')');
  await page.navigate(BASE + '/pokemonTactics/?seed=' + (SEED + 1));
  const st2 = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
  c.eq(st2, 'ready', 'mobile save: the page boots again after the reload');
  await sleep(300);
  const tv = await page.eval(`${H}.view()`);
  // (F95) a suspended quick battle is its own row, RESUME QUICK BATTLE (CONTINUE is the campaign's only)
  const qr = tv.title ? tv.title.menu.rows.findIndex((r) => r.id === 'quick') : -1;
  c.eq(tv.title && tv.title.menu.rows[qr] && tv.title.menu.rows[qr].label, 'RESUME QUICK BATTLE', 'mobile save: the title offers RESUME QUICK BATTLE', J(tv.title && tv.title.menu.rows.map((r) => r.id)));
  await shot(page, 'm05_continue');
  const tm = tv.title.menu;
  await tapLogical(page, tm.x + 8, tm.y + qr * tm.pitch + 6);
  await sleep(300);
  const after = await page.eval(`({ hash: ${H}.hash(), n: ${H}.commands().length, scene: ${H}.model().scene })`);
  c.eq(after.scene, 'map', 'mobile save: tapping RESUME QUICK BATTLE goes back to the map');
  c.eq(after.n, before.n, 'mobile save: the resumed game has the same commands');
  c.eq(after.hash, before.hash, 'mobile save: the resumed game state hash equals the state before the reload');
  await page.eval(`${H}.pause(false)`); await sleep(800); await shot(page, 'm06_resumed');
  c.eq(errsOf(page), [], 'mobile save: no page errors');
}

/* ------------------------------------------------------------------------------------------------ the ROM error screens */
async function faultArm(page, name, kind, body, status) {
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*Pokemon*SoulGold*', requestStage: 'Request' }] });
  page.handlers.push((m) => { if (m.method === 'Fetch.requestPaused') page.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/octet-stream' }], body: Buffer.from(body).toString('base64') }); });
  await page.navigate(BASE + '/pokemonTactics/?seed=' + SEED);
  await page.waitFor(`${H} && (${H}.state === 'error' || ${H}.state === 'ready')`, { timeoutMs: 120000 });
  await sleep(300);
  const r = await page.eval(`({ state: ${H}.state, kind: ${H}.kind, title: document.getElementById('errTitle').textContent, shown: !document.getElementById('error').hidden, canvas: !document.getElementById('hub').hidden, retry: !document.getElementById('retry').hidden })`);
  c.ok(r.state === 'error' && r.kind === kind && r.shown && !r.canvas, name + ': the error screen (kind ' + kind + ') and no picture', J(r));
  if (kind === 'missing') c.ok(r.retry, name + ': a Try again button is offered');
  await shot(page, 'e_' + kind);
}

let srv = null;
try {
  srv = await startServer();
  const w = 1000, h = 760;
  await withBrowser({ port: CDP0, width: w, height: h, lock: false }, (page) => desktopArm(page));
  await withBrowser({ port: CDP0 + 1, width: 390, height: 844, mobile: true, lock: false }, async (page) => { await page.setViewport(390, 844, { mobile: true, dpr: 2 }); await mobileArm(page); });
  await withBrowser({ port: CDP0 + 2, width: w, height: h, lock: false }, (page) => faultArm(page, 'missing ROM', 'missing', Buffer.from('nope'), 404));
  const flipped = Buffer.from(rom); flipped[0x200000] ^= 1;
  await withBrowser({ port: CDP0 + 3, width: w, height: h, lock: false }, (page) => faultArm(page, 'one-bit-flipped ROM', 'hash', flipped, 200));
} catch (e) {
  c.ok(false, 'the page suite ran to the end', String(e && e.stack || e));
} finally {
  if (srv) stopServer(srv);
  reapLeaks();
}
console.log('screenshots: ' + shots);
c.finish();
