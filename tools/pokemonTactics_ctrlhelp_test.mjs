// tools/pokemonTactics_ctrlhelp_test.mjs -- /pokemonTactics/ BETTER CONTROL DESCRIPTIONS (pokemonTactics/js/ctrlhelp.js; boot.js paints them).
// The owner, on a PC, lost to Brock and was "stuck in stroy mode": "what button do i hit on pc?" ... "maybe improve the control descriptons" ... "like they
// can just be read handy on the side on pc or something" ... "they are on the bottom, they just read like shit and flip around".
//
//   TACTICS_PORT=55300 TACTICS_CDP=55800 node tools/pokemonTactics_ctrlhelp_test.mjs
//
// Node (no browser): every screen has a list on every device, each row with words, keyboard rows with key caps; the Controls panel's guide describes every
//   one of the twelve actions + the page keys, grouped, with keyboard / controller / touch names; both follow a REBINDING (a fake io with START on K says K);
//   the in-picture hints say the BOUND key ("P: MENU"; "K: MENU" after the rebinding) on a keyboard only (none on touch / a controller); the mouse never
//   changes the device class (deviceAfter); the pad's names (words.js HINTS.pad) start with the word printed on each button; the side panel's room rule.
// Desktop arm (headless Chrome, muted, throwaway profile, 1280x800): the list is a panel BESIDE the picture (body[data-keys="side"]), not over it, and the
//   picture is no smaller than it was with the old line under it; mouse moves over the picture do not touch the list (no DOM mutation, device stays
//   keyboard); NEW GAME to the story overworld: the list is the story list and names P: Menu, the picture's hint "P: MENU"; a rebinding of START to K
//   repaints both; Hide / Keys is remembered across a reload; QUICK BATTLE: the battle list; the Controls panel's guide (5 groups, START = K); PC
//   fullscreen (v1.0.3's fill rule, pcfull.js pcFullScale): 2560x1080 (1620x1080 picture, 470 px margins): the panel in the black margin;
//   1920x1080 (1620x1080, 150 px margins) and 1280x720 (the picture fills the screen) without room: hidden.
// Phone arm (touch, dpr 3, 390x844): the device is touch, the list under the picture is hidden behind the pad as before, no key hint in the picture.
// Screenshots: TACTICS_OUT/ctrlhelp.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, startServer, stopServer, reapLeaks, tmod, mod, tfile, outDir, BASE, CDP0, J, sleep } from './pokemonTactics_lib.mjs';
import { withBrowser } from './headless_cdp.mjs';

const c = makeCounter('pokemonTactics ctrlhelp');
const H = 'window.__tacticsHub';
const shots = outDir('ctrlhelp');
const CH = await tmod('ctrlhelp.js');
const { HINTS, WORDS, isLedgerText } = await tmod('words.js');
const { DEFAULT_KEYS, ACTIONS } = await mod('input.js');

/* ------------------------------------------------------------------------------------------------ Node */
const LABEL = { KeyM: 'M', KeyZ: 'Z', Enter: 'Enter', Space: 'Space', NumpadEnter: 'Num Enter', KeyN: 'N', KeyX: 'X', Backspace: 'Backspace', Escape: 'Esc', KeyC: 'C', KeyV: 'V',
  KeyQ: 'Q', PageUp: 'Page Up', KeyE: 'E', PageDown: 'Page Down', KeyP: 'P', KeyI: 'I', KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D', KeyK: 'K' };
const PADG = { a: 'A', b: 'B', x: 'X', y: 'Y', l: 'LB', r: 'RB', start: 'Menu', select: 'View' };
function fakeIo(keys = DEFAULT_KEYS) {
  return {
    glyph: (a, d) => (d === 'gamepad' ? PADG[a] || '' : d === 'keyboard' ? (keys[a] && keys[a][0] ? LABEL[keys[a][0]] || keys[a][0] : '') : ''),
    codes: (a) => keys[a] || [],
    label: (code) => LABEL[code] || code,
  };
}
const io = fakeIo(), ioK = fakeIo({ ...DEFAULT_KEYS, start: ['KeyK'] });
const acts = Array.isArray(ACTIONS) ? ACTIONS : ['up', 'down', 'left', 'right', 'a', 'b', 'x', 'y', 'l', 'r', 'start', 'select'];

for (const scr of CH.SCREENS) {
  for (const dev of CH.DEVICES) {
    const L = CH.helpList(scr, dev, io);
    c.ok(L.rows.length > 0 && L.rows.every((r) => typeof r.text === 'string' && r.text.length > 1), scr + ' / ' + dev + ': a list, every row in words', J(L));
    if (dev !== 'touch') c.ok(L.rows.every((r) => r.caps.length > 0), scr + ' / ' + dev + ': every row has its key cap', J(L.rows));
    c.ok(dev === 'keyboard' ? L.mouse === HINTS.help.mouse : L.mouse === null, scr + ' / ' + dev + ': the ONE fixed mouse line only under the keyboard list');
    c.ok(L.rows.every((r) => r.text.length <= 34), scr + ' / ' + dev + ': every row is short (<= 34 characters: one line of the side panel)', J(L.rows.map((r) => r.text)));
  }
}
{
  const w = CH.helpList('walk', 'keyboard', io), b = CH.helpList('battle', 'keyboard', io);
  const capOf = (L, k) => (L.rows.find((r) => r.keys === k) || { caps: [] }).caps;
  c.eq(capOf(w, 'start'), ['P'], 'story overworld, keyboard: P = the menu');
  c.eq(capOf(w, 'a'), ['M'], 'story overworld, keyboard: M = talk / check');
  c.eq(capOf(w, 'move'), ['↑←↓→', 'WASD'], 'story overworld, keyboard: arrows and WASD walk');
  c.eq([capOf(b, 'l'), capOf(b, 'r'), capOf(b, 'b')], [['Q'], ['E'], ['N']], 'battle, keyboard: Q next unit, E stats, N back');
  c.ok(/Menu/.test(CH.listText(w)) && /Map menu/.test(CH.listText(b)), 'the story list says Menu, the battle list Map menu', CH.listText(w) + ' | ' + CH.listText(b));
  c.ok(!CH.listText(w).includes('Map menu') && !CH.listText(w).includes('unit'), 'the story list carries no battle help', CH.listText(w));
  c.eq(capOf(CH.helpList('walk', 'keyboard', ioK), 'start'), ['K'], 'a rebinding (START on K): the story list says K');
  c.eq(capOf(CH.helpList('battle', 'gamepad', io), 'start'), ['Menu'], 'a controller: its button names');
}
// the guide: every action described, grouped, keyboard / controller / touch, following a rebinding
{
  const g = CH.guideRows(io), gK = CH.guideRows(ioK);
  c.eq(g.map((x) => x.group), ['Moving', 'Choosing', 'Menus', 'Battle', 'Sound & screen'], 'the guide\'s groups');
  const covered = new Set(g.flatMap((x) => x.rows.map((r) => r.keys)));
  const missing = acts.filter((a) => !(covered.has(a) || (['up', 'down', 'left', 'right'].includes(a) && covered.has('move'))));
  c.eq(missing, [], 'the guide describes every one of the twelve actions', J([...covered]));
  c.ok(['page:mute', 'page:vol', 'page:full'].every((k) => covered.has(k)), 'the guide names mute, the volume keys and fullscreen');
  const rows = g.flatMap((x) => x.rows);
  c.ok(rows.every((r) => r.text.length > 3 && r.kb.length > 0), 'every guide row: words + its keyboard keys', J(rows.filter((r) => !(r.text.length > 3 && r.kb.length > 0))));
  const start = rows.find((r) => r.keys === 'start');
  c.ok(/field menu in story mode/.test(start.text) && /map menu in battle/.test(start.text), 'START: the field menu in story mode, the map menu in battle', start.text);
  c.eq([start.kb, start.touch], [['P'], 'MENU'], 'START: P on the keyboard, MENU on the touch pad');
  c.eq(rows.find((r) => r.keys === 'a').kb, ['M', 'Z', 'Enter', 'Space', 'Num Enter'], 'A: every bound key, in order');
  c.eq(gK.flatMap((x) => x.rows).find((r) => r.keys === 'start').kb, ['K'], 'the guide follows a rebinding (START on K)');
  c.eq(rows.find((r) => r.keys === 'page:vol').kb, ['-', '='], 'volume: - and =');
}
// the in-picture key hints: the bound key, on a keyboard only
{
  const ow = { scene: 'ow', ow: { map: {} } }, lost = { scene: 'lost' }, lostMenu = { scene: 'lost', menu: {} }, title = { scene: 'title' };
  const kb = { keys: { a: 'M', start: 'P' }, note: true };
  c.eq(CH.pictureHints(ow, kb), [{ text: 'P: MENU', where: 'ow' }], 'story overworld: "P: MENU"');
  c.eq(CH.pictureHints(ow, { keys: { a: 'M', start: 'K' }, note: false }), [{ text: 'K: MENU', where: 'ow' }], 'after a rebinding: "K: MENU"');
  c.eq(CH.pictureHints(lost, kb).map((h) => h.text), ['M: NEXT'], 'the loss screen: "M: NEXT"');
  c.eq(CH.pictureHints(lostMenu, kb).map((h) => h.text), ['M: CHOOSE'], 'the loss screen\'s RETRY / BACK: "M: CHOOSE"');
  c.eq(CH.pictureHints(title, kb).map((h) => h.text), [WORDS.ctlNote], 'the title: the once-only pointer to the Controls button');
  c.eq([CH.pictureHints(ow, null), CH.pictureHints(lost, { keys: null, note: false })], [[], []], 'touch / a controller: no key hint in the picture');
  c.eq(CH.pictureHints({ scene: 'ow', ow: { msg: {} } }, kb), [], 'a story scene (someone talking): no menu hint over the message');
  c.ok(['P: MENU', 'ENTER: NEXT', 'M: CHOOSE', WORDS.ctlNote].every(isLedgerText), 'the hints are ledger words (the rule audit)');
}
// device class: the mouse never flips the list
c.eq(['keyboard', 'gamepad', 'touch'].map((d) => CH.deviceAfter(d, 'mouse')), ['keyboard', 'gamepad', 'keyboard'], 'deviceAfter: a mouse keeps keyboard / controller; after touch it means a PC');
c.eq([CH.deviceAfter('keyboard', 'touch'), CH.deviceAfter('touch', 'keyboard'), CH.deviceAfter('keyboard', 'gamepad')], ['touch', 'keyboard', 'gamepad'], 'deviceAfter: a real change of device class switches');
c.eq([CH.helpScreenOf({ scene: 'ow', ow: {} }), CH.helpScreenOf({ scene: 'ow', owMenu: {} }), CH.helpScreenOf({ scene: 'battle' }), CH.helpScreenOf({ scene: 'lost' }), CH.helpScreenOf(null, 'battle')],
  ['walk', 'menu', 'battle', 'lost', 'vsbattle'], 'helpScreenOf: story overworld, its menu, battle, loss, VERSUS');
// the pad's names: each starts with the word on its button, and index.html carries the same words
{
  const html = fs.readFileSync(tfile('index.html'), 'utf8');
  for (const [btn, t] of Object.entries(HINTS.pad)) {
    const m = html.match(new RegExp('<button class="pbtn[^"]*" data-btn="' + btn + '"[^>]*>([^<]*)<'));
    c.ok(!!m, 'index.html has the pad button ' + btn);
    if (!m) continue;
    const face = m[1].replace(/&#\d+;/g, '').trim();
    if (face) c.ok(t.startsWith(face), 'pad ' + btn + ': its name starts with the word on it (' + face + ')', t);
    const al = m[0].match(/aria-label="([^"]*)"/);
    c.eq(al && al[1].replace(/&#39;/g, '\''), t, 'pad ' + btn + ': index.html\'s aria-label is words.js HINTS.pad');
  }
}
// the side panel's room
{
  const r = CH.sideRoom({ availW: 1248, availH: 680, dpr: 1 });
  c.ok(r.side && r.scale.cssW >= r.floor.cssW, '1280x800-ish: the panel fits beside, the picture no smaller than with the old line under it', J(r));
  const n = CH.sideRoom({ availW: 700, availH: 680, dpr: 1 });
  c.ok(!n.side, 'a narrow window (700 wide): no room beside, the list stays under the picture', J(n));
  c.eq(CH.fullRoom({ vw: 1280, picLeft: 160, picW: 960, picTop: 40 }).show, false, 'fullscreen 1280x720 (4x picture, 160 px margins): no room, hidden');
  c.eq(CH.fullRoom({ vw: 1920, picLeft: 240, picW: 1440, picTop: 60 }).show, true, 'fullscreen 1920x1080 (6x picture, 240 px margins): the panel in the margin');
  c.eq(CH.fullRoom({ vw: 1920, picLeft: 150, picW: 1620, picTop: 0 }).show, false, 'fullscreen 1920x1080 under the fill rule (1620x1080 picture, 150 px margins): no room, hidden');
  c.eq(CH.fullRoom({ vw: 2560, picLeft: 470, picW: 1620, picTop: 0 }).show, true, 'fullscreen 2560x1080 under the fill rule (1620x1080 picture, 470 px margins): the panel in the margin');
}

/* ------------------------------------------------------------------------------------------------ browser */
const KEYS = { p: ['p', 'KeyP', 80], m: ['m', 'KeyM', 77], down: ['ArrowDown', 'ArrowDown', 40], f: ['f', 'KeyF', 70] };
const kh = (page) => page.eval(`${H}.keysHelp()`);
const rect = (page, sel) => page.eval(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, display: cs.display }; })()`);
async function boot(page, url = BASE + '/pokemonTactics/?seed=7') {
  await page.navigate(url);
  const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
  c.eq(st, 'ready', 'the page boots to ready', await page.eval(`${H}.error`));
  await sleep(500);
}
async function toTitleRow(page, id) {
  const rows = (await page.eval(`${H}.cview()`)).title.menu.rows.map((r) => r.id);
  const cur = (await page.eval(`${H}.cview()`)).title.menu.cursor | 0, want = rows.indexOf(id);
  for (let i = cur; i < want; i++) await page.eval(`${H}.press('down')`);
  for (let i = cur; i > want; i--) await page.eval(`${H}.press('up')`);
}

async function desktopArm(page) {
  await page.setViewport(1280, 800, { dpr: 1 });
  await boot(page);
  const errs0 = page.errors.length;
  let k = await kh(page);
  c.eq([k.device, k.mode], ['keyboard', 'side'], '1280x800: the keyboard list, BESIDE the picture', J(k.room));
  const cv = await rect(page, '#hub'), kr = await rect(page, '#keys');
  c.ok(kr.left >= cv.right + 8 && kr.right <= 1280 && kr.top < cv.bottom, 'the panel sits to the right of the picture, on screen, not over it', J({ cv, kr }));
  const floor = CH.sideRoom({ availW: 1, availH: 1 }).floor;   // (shape only)
  const sc = await page.eval(`${H}.pcfull().scale`);
  c.ok(sc && sc.cssW >= 240 * 2, 'the picture keeps a big size beside the panel', J({ sc, floor }));
  c.eq((await page.eval(`${H}.keysHelp().help`)).note, true, 'the title carries the once-only Controls pointer');
  await page.screenshot(path.join(shots, 'd01_title_side.png'));
  // the mouse never flips it: 12 moves over the picture, no change to the list
  await page.eval(`window.__khMut = 0; new MutationObserver((l) => { window.__khMut += l.length; }).observe(document.getElementById('keys'), { childList: true, subtree: true, characterData: true, attributes: true })`);
  await page.press(...KEYS.down); await page.press('ArrowUp', 'ArrowUp', 38); await sleep(200);
  await page.eval(`window.__khMut = 0`);
  const t0 = (await kh(page)).text;
  for (let i = 0; i < 12; i++) { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cv.left + 30 + i * 40, y: cv.top + 40 + i * 20, button: 'none' }); await sleep(30); }
  await sleep(200);
  k = await kh(page);
  c.eq([k.device, k.text === t0, await page.eval(`window.__khMut`)], ['keyboard', true, 0], 'mouse moves over the picture: the list does not change at all (no flipping)', J(k));
  await page.press(...KEYS.down); await sleep(150);
  c.eq(await page.eval(`window.__khMut`), 0, 'a key after the mouse: still no repaint (the device class did not change)');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2, button: 'none' });

  // NEW GAME to the story overworld (the opening scenes answered with A; the overworld idle = the walk list)
  await toTitleRow(page, 'new');
  await page.eval(`${H}.press('a')`);
  const seen = [];
  let walk = false;
  for (let i = 0; i < 900 && !walk; i++) {
    const s = await page.eval(`(() => { const v = ${H}.cview(); const k = ${H}.keysHelp(); return { scene: v.scene, screen: k.screen, entry: !!${H}.entry() }; })()`);
    if (!seen.length || seen[seen.length - 1] !== s.scene + '/' + s.screen) seen.push(s.scene + '/' + s.screen);
    if (s.screen === 'walk') { walk = true; break; }
    if (s.entry) await page.eval(`${H}.type({ enter: true })`);
    const err = await page.eval(`(() => { try { ${H}.press('a'); ${H}.tick(6); return ''; } catch (e) { const v = ${H}.cview(); return String(e && e.message) + ' @ ' + v.scene + ' ' + JSON.stringify(Object.keys(v)) + ' ' + JSON.stringify(v.forecast || null).slice(0, 300); } })()`);
    if (err) { seen.push('ERR ' + err); console.log('tick fault: ' + err); }
  }
  c.ok(walk, 'NEW GAME reaches the story overworld (walk list)', J(seen.slice(-12)));
  await sleep(300);
  k = await kh(page);
  const startRow = k.list && k.list.rows.find((r) => r.keys === 'start');
  c.ok(startRow && startRow.caps[0] === 'P' && /Menu/.test(startRow.text), 'story overworld: the list says P = Menu', J(k.list));
  c.eq(k.help && k.help.keys, { a: 'M', start: 'P' }, 'the picture gets the bound keys (M, P)');
  const dom = await page.eval(`[...document.querySelectorAll('#keys li')].map((l) => l.dataset.keys + '=' + [...l.querySelectorAll('kbd')].map((x) => x.textContent).join('|') + ':' + l.querySelector('.kh-do').textContent)`);
  c.ok(dom.some((x) => x.startsWith('start=P:Menu')), 'the panel shows the P key cap + Menu', J(dom));
  c.ok(k.note === false, 'leaving the title retired the Controls pointer');
  await page.screenshot(path.join(shots, 'd02_story_side.png'));
  // rebinding START to K: the list and the picture's hint follow
  await page.eval(`${H}.input.bindings.set('keyboard', 'start', ['KeyK'])`); await sleep(250);
  k = await kh(page);
  c.eq([(k.list.rows.find((r) => r.keys === 'start') || {}).caps, k.help.keys.start], [['K'], 'K'], 'START rebound to K: the list and the picture say K', J(k));
  await page.screenshot(path.join(shots, 'd03_story_rebound_K.png'));
  await page.press('k', 'KeyK', 75); await sleep(250);
  c.eq((await kh(page)).screen, 'menu', 'K opens the story menu now, and the list is the menu list');
  await page.screenshot(path.join(shots, 'd04_story_menu.png'));
  await page.eval(`${H}.press('b')`); await sleep(150);
  // the Controls panel's guide, live bindings
  await page.eval(`${H}.openControls()`); await sleep(500);
  const guide = await page.eval(`(() => { const g = document.getElementById('ctlGuide'); if (!g) return null; return { groups: [...g.querySelectorAll('h4')].map((h) => h.textContent), start: (() => { const r = g.querySelector('[data-guide="start"]'); return r ? { kb: [...r.querySelectorAll('kbd')].map((x) => x.textContent), text: r.querySelector('.kg-do').textContent, all: r.textContent } : null; })() }; })()`);
  c.eq(guide && guide.groups, ['Moving', 'Choosing', 'Menus', 'Battle', 'Sound & screen'], 'the Controls panel opens with the guide, grouped');
  c.ok(guide && guide.start && J(guide.start.kb) === J(['K']) && /MENU/.test(guide.start.all), 'the guide\'s START row: K (rebound) + MENU (touch) + what it does', J(guide));
  await page.screenshot(path.join(shots, 'd05_controls_guide.png'));
  await page.press('Escape', 'Escape', 27); await sleep(300);
  await page.eval(`${H}.input.bindings.reset('keyboard')`); await sleep(150);
  c.eq((await kh(page)).help.keys.start, 'P', 'bindings reset: P again');

  // Hide / Keys, remembered across a reload
  await page.eval(`document.getElementById('keysToggle').click()`); await sleep(300);
  const cvHidden = await rect(page, '#hub');
  c.eq([(await kh(page)).hidden, await page.eval(`localStorage.getItem('tactics.keyshelp')`)], [true, '0'], 'Hide: the list is hidden and that is remembered');
  c.ok(cvHidden.w >= cv.w - 0.5, 'hiding it never makes the picture smaller', J({ cv, cvHidden }));
  await page.screenshot(path.join(shots, 'd06_hidden.png'));
  await boot(page);
  c.eq((await kh(page)).hidden, true, 'after a reload: still hidden');
  await page.eval(`document.getElementById('keysToggle').click()`); await sleep(300);
  c.eq((await kh(page)).hidden, false, 'Keys: shown again');

  // QUICK BATTLE: the battle list
  await toTitleRow(page, 'quick');
  await page.eval(`${H}.press('a')`);
  await page.waitFor(`${H}.model() && ${H}.model().scene === 'map' && ${H}.model().sim`, { timeoutMs: 20000 });
  for (let i = 0; i < 200; i++) { const v = await page.eval(`(() => { const m = ${H}.model(); return m.mode === 'free' && !${H}.busy(); })()`); if (v) break; await page.eval(`${H}.press('a'); ${H}.tick(8)`); await sleep(30); }
  await sleep(300);
  k = await kh(page);
  c.eq(k.screen, 'battle', 'QUICK BATTLE: the battle list', J(k));
  c.ok(/Map menu/.test(k.text) && /Next ready unit/.test(k.text) && /Unit stats/.test(k.text), 'the battle list: map menu, next unit, stats', k.text);
  c.eq(k.help.keys && k.help.keys.start, 'P', 'battle: the picture is handed the keys too (it draws no hint in battle)');
  await page.screenshot(path.join(shots, 'd07_battle_side.png'));

  // PC fullscreen (v1.0.3: the picture FILLS the screen's limiting side): in the side margin when there is room, else hidden
  for (const [w, h, want] of [[2560, 1080, 'full'], [1920, 1080, 'off'], [1280, 720, 'off']]) {
    await page.setViewport(w, h, { dpr: 1 });
    await page.eval(`window.dispatchEvent(new Event('resize'))`); await sleep(300);
    await page.press(...KEYS.f); await sleep(600);
    const pf = await page.eval(`${H}.pcfull()`);
    k = await kh(page);
    c.eq([pf.on, k.mode], [true, want], w + 'x' + h + ' fullscreen: the list is ' + want, J({ pf, k: k.mode }));
    if (want === 'full') {
      const a = await rect(page, '#hub'), b = await rect(page, '#keys');
      c.ok(b.left >= a.right + 8 && b.right <= w, w + 'x' + h + ' fullscreen: the panel in the black margin, never over the picture', J({ a, b }));
    }
    await page.screenshot(path.join(shots, 'f_' + w + 'x' + h + '.png'));
    await page.press(...KEYS.f); await sleep(500);
  }
  // a narrower window: under the picture
  await page.setViewport(900, 800, { dpr: 1 });
  await page.eval(`window.dispatchEvent(new Event('resize'))`); await sleep(400);
  k = await kh(page);
  c.eq(k.mode, 'below', '900x800: no room beside, the list under the picture');
  const kb = await rect(page, '#keys'), cb = await rect(page, '#hub');
  c.ok(kb.top >= cb.bottom && kb.bottom <= 800, '900x800: under the picture, on screen', J({ kb, cb }));
  await page.screenshot(path.join(shots, 'd08_below_900.png'));
  c.eq(page.errors.slice(errs0), [], 'desktop: no page error');
}

async function phoneArm(page) {
  await page.setViewport(390, 844, { mobile: true, dpr: 3 });
  await boot(page);
  const k = await kh(page);
  c.eq([k.device, k.help && k.help.keys], ['touch', null], 'phone: the touch list, no key hint in the picture', J(k));
  c.eq((await rect(page, '#keys')).display, 'none', 'phone: the list stays out of the way of the pad, as before');
  const labels = await page.eval(`[...document.querySelectorAll('.pbtn.mini, #bA, #bB')].map((b) => [b.dataset.btn, b.getAttribute('aria-label'), b.title])`);
  c.ok(labels.every(([b, al, t]) => al === HINTS.pad[b] && t === HINTS.pad[b]), 'phone: every pad button\'s aria-label and title say what it does', J(labels));
  await page.screenshot(path.join(shots, 'p01_phone.png'));
}

reapLeaks();
const srv = await startServer();
try {
  await withBrowser({ port: CDP0, width: 1280, height: 800, lock: false }, desktopArm);
  await withBrowser({ port: CDP0 + 1, width: 390, height: 844, mobile: true, lock: false }, phoneArm);
} catch (e) { c.ok(false, 'the run finished', String(e && e.stack || e)); }
finally { stopServer(srv); reapLeaks(); }
console.log('screenshots: ' + shots);
c.finish();
