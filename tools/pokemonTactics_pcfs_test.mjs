// tools/pokemonTactics_pcfs_test.mjs -- /pokemonTactics/ ON A PC: the volume always one click away, and a better fullscreen (pokemonTactics/js/pcfull.js).
// The owner: "having the volume slider handy and full screen can be improved on pc".
//
//   TACTICS_PORT=51000 TACTICS_CDP=51500 node tools/pokemonTactics_pcfs_test.mjs
//
// Node (no browser): pcFullScale at 1920x1080, 1366x768, 2560x1440, 1280x720, 1536x864 @ 1.25 (a 1080p laptop at 125 %) and small rooms; pageKeyOf; no page key
//   is a default game key (input.js DEFAULT_KEYS) and the mute key is none of them.
// Desktop arm (headless Chrome with a mouse, muted, throwaway profile):
//   the audio bar sits in the header between Controls and Fullscreen; its slider and the SOUND panel's Master are one setting (each moves the other, live);
//   the mute button shows the muted speaker; O mutes; - / = step the volume (= unmutes) and do not reach the game; a key bound to a game action is the
//   action's; the Controls panel lists the page keys; the volume and the mute survive a reload;
//   F enters fullscreen and F leaves it, the canvas keeps the keyboard each time; in fullscreen at every size the picture has the whole-number scale of the rule,
//   centred on a whole device pixel, on black, with no header line, no ROM line, the keys list only in the black margin (ctrlhelp.js fullRoom); the SCREENSHOT is the 240x160 frame blown up k x k (every pixel one
//   colour block); the overlay shows on a mouse move, holds while the pointer is on it, fades IDLE_MS after the mouse stops, and the cursor hides with it;
//   the volume in the overlay works in fullscreen; the overlay's exit button leaves fullscreen and gives the keyboard back to the game.
// Phone arm (touch, dpr 3; 390x844 portrait, 844x390 sideways, each normal and fullscreen): the bar is ONE speaker button that opens the slider; the
//   picture, the header and every pad button are where they are with the bar taken out of the page (the bar does not move the phone layout); a tap on
//   the speaker opens the slider, a tap elsewhere closes it. Never data-pcfull on a phone.
// Screenshots: TACTICS_OUT/pcfs.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { makeCounter, startServer, stopServer, reapLeaks, tmod, mod, outDir, BASE, CDP0, J, sleep } from './pokemonTactics_lib.mjs';
import { withBrowser } from './headless_cdp.mjs';

const c = makeCounter('pokemonTactics pcfs');
const H = 'window.__tacticsHub';
const shots = outDir('pcfs');
const { pcFullScale, pageKeyOf, PAGE_KEY_CODES, PC_WHOLE_MIN, IDLE_MS } = await tmod('pcfull.js');
const { HINTS } = await tmod('words.js');
const { DEFAULT_KEYS, MUTE_KEY } = await mod('input.js');

/* ------------------------------------------------------------------------------------------------ Node */
const SIZES = [
  { name: '1920x1080', w: 1920, h: 1080, dpr: 1, k: 6.75 },
  { name: '2560x1080', w: 2560, h: 1080, dpr: 1, k: 6.75 },
  { name: '1366x768', w: 1366, h: 768, dpr: 1, k: 4.8 },
  { name: '2560x1440', w: 2560, h: 1440, dpr: 1, k: 9 },
  { name: '1280x720', w: 1280, h: 720, dpr: 1, k: 4.5 },
  { name: '1536x864@1.25', w: 1536, h: 864, dpr: 1.25, k: 6.75 },
];
for (const s of SIZES) {
  const r = pcFullScale({ vw: s.w, vh: s.h, dpr: s.dpr });
  c.eq(r.k, s.k, 'pcFullScale ' + s.name + ': the picture FILLS the screen (v1.0.3, the owner: "why isnt full screen actually full screen?"), ' + s.k + 'x', J(r));
  c.ok(Math.abs(r.cssH - s.h) < 1 / s.dpr + 1e-6 || Math.abs(r.cssW - s.w) < 1 / s.dpr + 1e-6, 'pcFullScale ' + s.name + ': it touches the limiting side of the screen', J(r));
  c.ok(r.cssW <= s.w && r.cssH <= s.h, 'pcFullScale ' + s.name + ': the picture fits the screen', J(r));
  c.ok(Number.isInteger(+(r.left * s.dpr).toFixed(6)) && Number.isInteger(+(r.top * s.dpr).toFixed(6)), 'pcFullScale ' + s.name + ': its corner is on a whole device pixel', J(r));
  c.ok(Math.abs(r.left - (s.w - r.cssW) / 2) <= 1 / s.dpr && Math.abs(r.top - (s.h - r.cssH) / 2) <= 1 / s.dpr, 'pcFullScale ' + s.name + ': centred', J(r));
}
{ const r = pcFullScale({ vw: 700, vh: 450, dpr: 1 }); c.ok(Math.abs(r.cssH - 450) < 1e-6, 'pcFullScale 700x450: the picture fills the room', J(r)); }
const ev = (code, key, mods = {}) => ({ code, key, ctrlKey: false, metaKey: false, altKey: false, ...mods });
c.eq(pageKeyOf(ev('KeyF', 'f')), 'full', 'pageKeyOf: F = fullscreen');
c.eq(pageKeyOf(ev('KeyF', 'F', { shiftKey: true })), 'full', 'pageKeyOf: Shift+F = fullscreen too');
c.eq([pageKeyOf(ev('Minus', '-')), pageKeyOf(ev('NumpadSubtract', '-'))], ['vol-', 'vol-'], 'pageKeyOf: - and keypad - = volume down');
c.eq([pageKeyOf(ev('Equal', '=')), pageKeyOf(ev('Equal', '+', { shiftKey: true })), pageKeyOf(ev('NumpadAdd', '+'))], ['vol+', 'vol+', 'vol+'], 'pageKeyOf: =, + and keypad + = volume up');
c.eq([pageKeyOf(ev('KeyF', 'f', { ctrlKey: true })), pageKeyOf(ev('Minus', '-', { ctrlKey: true })), pageKeyOf(ev('Equal', '=', { metaKey: true }))], [null, null, null], 'pageKeyOf: Ctrl / Cmd keys are the browser\'s (Ctrl+F, page zoom)');
c.eq([pageKeyOf(ev('KeyM', 'm')), pageKeyOf(ev('KeyO', 'o')), pageKeyOf(ev('Escape', 'Escape'))], [null, null, null], 'pageKeyOf: M (A), O (the sound system\'s mute) and Esc are not page keys');
const defaults = Object.values(DEFAULT_KEYS).flat();
c.eq(Object.values(PAGE_KEY_CODES).flat().filter((k) => defaults.includes(k)), [], 'no page key is a default game key (input.js DEFAULT_KEYS)', J(defaults));
c.ok(!Object.values(PAGE_KEY_CODES).flat().includes(MUTE_KEY), 'the mute key (O) is not a page key: the sound system owns it');
c.ok(/F fullscreen/.test(HINTS.page.keys) && /Esc leaves it/.test(HINTS.page.keys) && /Minus \/ Equals: volume/.test(HINTS.page.keys) && /O mute/.test(HINTS.page.keys), 'words.js HINTS.page.keys names F (and Esc), Minus / Equals and O', HINTS.page.keys);
c.ok(!/\u00b7 [-=]/.test(HINTS.page.keys), 'words.js HINTS.page.keys: no dot right beside a bare - or = (the keys are named in words)', HINTS.page.keys);

/* ------------------------------------------------------------------------------------------------ PNG (Chrome's screenshot: 8-bit RGB / RGBA, not interlaced) */
function decodePng(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; if (d[8] !== 8 || d[12] !== 0) throw new Error('png: only 8-bit, non-interlaced'); }
    else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break;
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0; if (!bpp) throw new Error('png: colour type ' + ct);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], cc = i >= bpp ? prev[i - bpp] : 0;
      const pr = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : (() => { const q = a + b - cc, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - cc); return pa <= pb && pa <= pc ? a : pb <= pc ? b : cc; })();
      line[i] = (line[i] + pr) & 255;
    }
    for (let x = 0; x < w; x++) { out[(y * w + x) * 4] = line[x * bpp]; out[(y * w + x) * 4 + 1] = line[x * bpp + 1]; out[(y * w + x) * 4 + 2] = line[x * bpp + 2]; out[(y * w + x) * 4 + 3] = bpp === 4 ? line[x * bpp + 3] : 255; }
    prev = line;
  }
  return { w, h, rgba: out };
}

/* ------------------------------------------------------------------------------------------------ browser helpers */
const rectOf = (page, sel) => page.eval(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height, display: cs.display, visibility: cs.visibility, opacity: +cs.opacity }; })()`);
const centre = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
async function mouseMove(page, x, y) { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); }
const vol = (page) => page.eval(`({ bar: +document.getElementById('abVolume').value, master: Math.round(${H}.sound.mixer.volume('master') * 100), muted: ${H}.sound.mixer.muted(), barMuted: document.getElementById('audioBar').dataset.muted })`);
const active = (page) => page.eval(`document.activeElement && (document.activeElement.id || document.activeElement.tagName)`);
const cursorOnTitle = (page) => page.eval(`${H}.cview().title && ${H}.cview().title.menu.cursor`);
const KEYS = { f: ['f', 'KeyF', 70], minus: ['-', 'Minus', 189], equal: ['=', 'Equal', 187], o: ['o', 'KeyO', 79], down: ['ArrowDown', 'ArrowDown', 40], up: ['ArrowUp', 'ArrowUp', 38], right: ['ArrowRight', 'ArrowRight', 39], left: ['ArrowLeft', 'ArrowLeft', 37] };

async function boot(page, url = BASE + '/pokemonTactics/?seed=7') {
  await page.navigate(url);
  const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
  c.eq(st, 'ready', 'the page boots to ready', await page.eval(`${H}.error`));
  await page.waitFor(`${H}.bar && document.getElementById('abVolume')`, { timeoutMs: 30000 });
  await sleep(300);
}

/* ------------------------------------------------------------------------------------------------ desktop */
async function desktopArm(page) {
  await boot(page);
  const errs0 = page.errors.length;
  // THE BAR in the header, between Controls and Fullscreen
  const ctl = await rectOf(page, '#controlsBtn'), mute = await rectOf(page, '#abMute'), range = await rectOf(page, '#abVolume'), full = await rectOf(page, '#fullBtn'), fold = await rectOf(page, '#abFold');
  c.ok(ctl.right < mute.left && mute.right < range.left && range.right < full.left, 'desktop: the header reads Controls, mute, volume slider, Fullscreen', J({ ctl, mute, range, full }));
  c.ok(Math.abs(centre(mute).y - centre(full).y) <= 1 && Math.abs(centre(range).y - centre(full).y) <= 2, 'desktop: the bar is in the header\'s row');
  c.eq(fold.display, 'none', 'desktop: the bar is open (no speaker fold button)');
  c.ok(mute.w >= 44 && mute.h >= 44, 'desktop: the mute button is >= 44 px', J(mute));
  c.eq(await page.eval(`[document.getElementById('abVolume').getAttribute('aria-label'), document.getElementById('abMute').getAttribute('aria-label'), document.getElementById('audioBar').getAttribute('role')]`), ['Volume', 'Mute', 'group'], 'desktop: the slider and the mute button are named (aria)');
  await page.screenshot(path.join(shots, 'd01_header.png'));

  // ONE SETTING: the slider and the SOUND panel's Master
  const v0 = await vol(page);
  c.eq(v0.bar, v0.master, 'the slider shows the mixer\'s master volume', J(v0));
  await page.eval(`document.getElementById('abVolume').focus()`);
  await page.press(...KEYS.right); await page.press(...KEYS.right); await sleep(150);
  const v1 = await vol(page);
  c.eq([v1.bar, v1.master], [v0.bar + 10, v0.bar + 10], 'arrow keys on the focused slider move the master volume (2 x 5 %)', J(v1));
  await page.eval(`${H}.sound.openPanel()`);
  await page.waitFor(`document.getElementById('snd-master') && !document.getElementById('soundDialog').hidden`, { timeoutMs: 5000 });
  c.eq(+(await page.eval(`document.getElementById('snd-master').value`)), v1.bar, 'the SOUND panel\'s Master shows the slider\'s value');
  await page.eval(`(() => { const r = document.getElementById('snd-master'); r.value = '35'; r.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(150);
  const v2 = await vol(page);
  c.eq([v2.master, v2.bar], [35, 35], 'moving the SOUND panel\'s Master moves the header slider at once', J(v2));
  await page.screenshot(path.join(shots, 'd02_sound_panel.png'));
  await page.press('Escape', 'Escape', 27); await sleep(300);
  c.ok(await page.eval(`document.getElementById('soundDialog').hidden`), 'Esc closes the SOUND panel');
  await page.eval(`(() => { const r = document.getElementById('abVolume'); r.value = '60'; r.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(100);
  await page.eval(`${H}.sound.openPanel()`); await sleep(200);
  c.eq(+(await page.eval(`document.getElementById('snd-master').value`)), 60, 'moving the header slider moves the SOUND panel\'s Master');
  await page.press('Escape', 'Escape', 27); await sleep(300);

  // MUTE: the button and its icon, O
  await page.eval(`document.getElementById('hub').focus()`);
  const m = await rectOf(page, '#abMute');
  await page.click(centre(m).x, centre(m).y); await sleep(200);
  const muted = await page.eval(`({ muted: ${H}.sound.mixer.muted(), pressed: document.getElementById('abMute').getAttribute('aria-pressed'), on: getComputedStyle(document.querySelector('#abMute .ab-ic-on')).display, off: getComputedStyle(document.querySelector('#abMute .ab-ic-off')).display, title: document.getElementById('abMute').title })`);
  c.eq(muted, { muted: true, pressed: 'true', on: 'none', off: 'block', title: 'Unmute (O)' }, 'a click on the speaker mutes and shows the muted speaker');
  c.eq(await active(page), 'hub', 'after a click on the speaker the game has the keyboard again');
  await page.screenshot(path.join(shots, 'd03_muted.png'));
  await page.press(...KEYS.o); await sleep(150);
  c.eq(await page.eval(`${H}.sound.mixer.muted()`), false, 'O unmutes (the Arena\'s mute key)');
  await page.press(...KEYS.o); await sleep(150);
  c.eq(await page.eval(`${H}.sound.mixer.muted()`), true, 'O mutes');

  // - / = : the volume, never the game
  const cur0 = await cursorOnTitle(page), scene0 = await page.eval(`${H}.campaign().scene`);
  await page.press(...KEYS.equal); await sleep(150);
  let v = await vol(page);
  c.eq([v.master, v.muted, v.bar], [65, false, 65], '= turns the master volume up 5 % and brings the sound back', J(v));
  c.ok(/Volume 65%/.test(await page.eval(`(document.getElementById('soundToast') || {}).textContent || ''`)), 'the volume key says the new volume (toast)');
  await page.press(...KEYS.minus); await page.press(...KEYS.minus); await sleep(150);
  v = await vol(page);
  c.eq([v.master, v.bar], [55, 55], '- turns it down 5 % a press', J(v));
  c.eq([await cursorOnTitle(page), await page.eval(`${H}.campaign().scene`)], [cur0, scene0], 'the volume keys do not reach the game');
  // a key bound to a game action is the action's
  await page.eval(`${H}.input.bindings.set('keyboard', 'y', ['KeyV', 'Minus'])`);
  await page.press(...KEYS.minus); await sleep(150);
  c.eq((await vol(page)).master, 55, 'Minus bound to a game action: it is the action\'s, the volume does not move');
  await page.eval(`${H}.input.bindings.reset('keyboard')`);

  // the Controls panel lists the page keys
  await page.eval(`${H}.openControls()`); await page.waitFor(`${H}.dialogOpen()`, { timeoutMs: 5000 });
  c.eq(await page.eval(`(document.getElementById('pageKeysRow') || {}).textContent || ''`), HINTS.page.keys, 'the Controls panel lists the page keys (F, - / =, O)');
  await page.screenshot(path.join(shots, 'd04_controls_page_keys.png'));
  await page.press('Escape', 'Escape', 27); await sleep(300);

  // PERSIST: a reload keeps the volume and the mute
  await page.eval(`(() => { const r = document.getElementById('abVolume'); r.value = '40'; r.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await page.eval(`${H}.sound.mixer.setMuted(true)`); await sleep(200);
  await boot(page);
  v = await vol(page);
  c.eq([v.master, v.bar, v.muted, v.barMuted], [40, 40, true, 'true'], 'after a reload the slider and the mixer keep 40 % and the mute', J(v));
  await page.eval(`${H}.sound.openPanel()`); await sleep(200);
  c.eq(+(await page.eval(`document.getElementById('snd-master').value`)), 40, 'after a reload the SOUND panel\'s Master is the same 40 %');
  await page.press('Escape', 'Escape', 27); await sleep(300);
  await page.eval(`${H}.sound.mixer.setMuted(false)`);

  // FULLSCREEN, per size
  for (const s of SIZES) {
    await page.setViewport(s.w, s.h, { dpr: s.dpr });
    await sleep(300);
    await page.eval(`document.getElementById('hub').focus()`);
    await page.press(...KEYS.f); await sleep(500);
    const g = await page.eval(`(() => { const c = document.getElementById('hub').getBoundingClientRect(), b = document.body.dataset, cs = getComputedStyle(document.body); const shown = (id) => { const e = document.getElementById(id); if (!e) return false; const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && e.getClientRects().length > 0; };
      return { full: b.full, pc: b.pcfull, x: c.left, y: c.top, w: c.width, h: c.height, dpr: devicePixelRatio, bg: cs.backgroundColor, html: getComputedStyle(document.documentElement).backgroundColor, keys: shown('keys'), kr: (() => { const k = document.getElementById('keys').getBoundingClientRect(); return { left: k.left, right: k.right }; })(), status: shown('romStatus'), home: shown('homeLink'), title: getComputedStyle(document.querySelector('#top h1')).display, controls: shown('controlsBtn'), exit: shown('fullBtn'), active: document.activeElement && document.activeElement.id }; })()`);
    const want = pcFullScale({ vw: s.w, vh: s.h, dpr: s.dpr });
    c.eq([g.full, g.pc], ['1', '1'], s.name + ': F enters the PC fullscreen layout');
    c.ok(Math.abs(g.w - want.cssW) < 0.01 && Math.abs(g.h - want.cssH) < 0.01 && Math.abs(g.x - want.left) < 0.01 && Math.abs(g.y - want.top) < 0.01, s.name + ': the picture is ' + want.k + 'x (' + (240 * want.k) + 'x' + (160 * want.k) + ' device px) at the rule\'s corner', J({ g, want }));
    c.eq([g.bg, g.html], ['rgb(0, 0, 0)', 'rgb(0, 0, 0)'], s.name + ': black around the picture');
    c.eq([g.status, g.home, g.title, g.controls], [false, false, 'none', false], s.name + ': no ROM line, no Home / title / Controls in fullscreen');
    // the keys list (ctrlhelp.js fullRoom): in the black margin beside the picture when that is wide enough, else hidden; never over the picture
    c.ok(!g.keys || g.kr.left >= g.x + g.w, s.name + ': the keys list is hidden or in the margin, never over the picture', J({ keys: g.keys, kr: g.kr, x: g.x, w: g.w }));
    c.eq(g.exit, true, s.name + ': the exit button is in the overlay');
    c.eq(g.active, 'hub', s.name + ': the game keeps the keyboard after F');
    // the overlay: shows on a mouse move, holds while hovered, fades after IDLE_MS, the cursor hides with it
    await mouseMove(page, s.w / 2, s.h / 2); await sleep(250);
    let o = await page.eval(`({ ui: document.body.dataset.ui, idle: document.body.dataset.idle, op: +getComputedStyle(document.getElementById('top')).opacity, cur: getComputedStyle(document.getElementById('hub')).cursor })`);
    c.eq([o.ui, o.idle, o.op], ['1', '0', 1], s.name + ': a mouse move shows the overlay', J(o));
    await page.screenshot(path.join(shots, 'f_' + s.name + '_overlay.png'));
    await sleep(IDLE_MS + 600);
    o = await page.eval(`({ ui: document.body.dataset.ui, idle: document.body.dataset.idle, op: +getComputedStyle(document.getElementById('top')).opacity, cur: getComputedStyle(document.getElementById('hub')).cursor, pe: getComputedStyle(document.getElementById('top')).pointerEvents })`);
    c.eq([o.ui, o.idle, o.op, o.cur, o.pe], ['0', '1', 0, 'none', 'none'], s.name + ': ' + IDLE_MS + ' ms after the mouse stops the overlay is gone and the cursor is hidden', J(o));
    await page.screenshot(path.join(shots, 'f_' + s.name + '_idle.png'));
    // pixel-crisp: the screenshot inside the picture is the canvas's 240x160 frame, each pixel a k x k block (the clock paused so both are one frame)
    {
      await page.eval(`${H}.pause(true)`); await sleep(150);
      const frame = await page.eval(`Array.from(document.getElementById('hub').getContext('2d').getImageData(0, 0, 240, 160).data)`);
      const file = path.join(shots, 'f_' + s.name + '_crisp.png');
      await page.screenshot(file);
      await page.eval(`${H}.pause(false)`);
      const png = decodePng(fs.readFileSync(file));
      c.eq([png.w, png.h], [Math.round(s.w * s.dpr), Math.round(s.h * s.dpr)], s.name + ': the screenshot is in device pixels');
      // (the canvas has the keyboard: its focus ring is not drawn in PC fullscreen, so the whole picture, edges included, is compared)
      c.eq(await page.eval(`[document.activeElement.id, getComputedStyle(document.getElementById('hub')).outlineStyle]`), ['hub', 'none'], s.name + ': the canvas has the keyboard and no focus ring over the picture');
      let bad = 0, n = 0; const k = want.k, x0 = Math.round(want.left * s.dpr), y0 = Math.round(want.top * s.dpr), R = 0, W = Math.round(240 * k), Hh = Math.round(160 * k);
      const near = (si, fx, fy) => { for (const dy of [0, -1, 1]) for (const dx of [0, -1, 1]) { const X = fx + dx, Y = fy + dy; if (X < 0 || Y < 0 || X > 239 || Y > 159) continue; const fi = (Y * 240 + X) * 4; if (Math.abs(png.rgba[si] - frame[fi]) <= 2 && Math.abs(png.rgba[si + 1] - frame[fi + 1]) <= 2 && Math.abs(png.rgba[si + 2] - frame[fi + 2]) <= 2) return true; } return false; };
      for (let y = R; y < Hh - R; y++) for (let x = R; x < W - R; x++) {
        const si = ((y0 + y) * png.w + (x0 + x)) * 4; n++;
        if (!near(si, Math.min(239, Math.floor(x / k)), Math.min(159, Math.floor(y / k)))) bad++;
      }
      const edge = [[x0 - 1, y0 + 5], [x0 + W, y0 + 5]].filter(([x]) => x >= 0 && x < png.w).map(([x, y]) => Array.from(png.rgba.subarray((y * png.w + x) * 4, (y * png.w + x) * 4 + 3)));
      c.eq(bad, 0, s.name + ': on screen every source pixel is one ' + k + 'x' + k + ' block of its own colour (' + n + ' device pixels compared with the canvas frame)');
      c.ok(edge.every((p) => p[0] === 0 && p[1] === 0 && p[2] === 0), s.name + ': black right beside the picture', J(edge));
    }
    // the volume in fullscreen: the overlay's mute
    await mouseMove(page, s.w - 40, 40); await sleep(250);
    const mb = await rectOf(page, '#abMute');
    c.ok(mb.opacity === 1 && mb.w >= 44, s.name + ': the mute button is in the overlay', J(mb));
    const ov = await rectOf(page, '#top');
    if (want.top >= 60) c.ok(ov.bottom <= want.top + 0.01 && ov.right <= s.w - 1, s.name + ': the overlay sits in the black above the picture (it covers none of it)', J({ ov, top: want.top }));
    if (s.name === '1366x768') {
      await page.press(...KEYS.equal); await sleep(200);
      const toast = await rectOf(page, '#soundToast'), ov2 = await rectOf(page, '#top');
      c.ok(toast && toast.display !== 'none' && toast.top >= ov2.bottom, s.name + ': the volume key\'s toast is under the overlay, not over it', J({ toast, ov2 }));
      await page.screenshot(path.join(shots, 'f_' + s.name + '_toast.png'));
      await page.press(...KEYS.minus); await sleep(150);
    }
    await mouseMove(page, centre(mb).x, centre(mb).y); await sleep(IDLE_MS + 500);
    c.eq(await page.eval(`document.body.dataset.ui`), '1', s.name + ': the overlay stays while the pointer is on it');
    await page.click(centre(mb).x, centre(mb).y); await sleep(200);
    c.eq(await page.eval(`${H}.sound.mixer.muted()`), true, s.name + ': the overlay\'s speaker mutes in fullscreen');
    await page.click(centre(mb).x, centre(mb).y); await sleep(200);
    c.eq([await page.eval(`${H}.sound.mixer.muted()`), await active(page)], [false, 'hub'], s.name + ': ... and unmutes; the game keeps the keyboard');
    // leave: F the first sizes, the overlay's exit button the last ones
    const curA = await cursorOnTitle(page);
    if (s.k !== 6 || s.dpr !== 1) { await page.press(...KEYS.f); }
    else { const fb = await rectOf(page, '#fullBtn'); await page.click(centre(fb).x, centre(fb).y); }
    await sleep(400);
    const after = await page.eval(`({ full: document.body.dataset.full, pc: document.body.dataset.pcfull || null, ui: document.body.dataset.ui || null, idle: document.body.dataset.idle || null, keys: getComputedStyle(document.getElementById('keys')).display, active: document.activeElement && document.activeElement.id })`);
    c.eq(after, { full: '0', pc: null, ui: null, idle: null, keys: 'block', active: 'hub' }, s.name + ': ' + (s.k === 6 && s.dpr === 1 ? 'the exit button' : 'F') + ' leaves fullscreen: the page is back, the game has the keyboard', J(after));
    await page.press(...KEYS.down); await sleep(200);
    c.ok((await cursorOnTitle(page)) !== curA, s.name + ': a key after leaving reaches the game (the title cursor moved)');
    await page.press(...KEYS.up); await sleep(200);
  }

  // ESC out of the layout when the browser is not in its own fullscreen (headless Chrome never grants the API, so every F here is that case; the
  // reviewer's case is a reload that kept the layout): it leaves the layout, gives the game the keyboard, and is NOT also a B
  await page.setViewport(1920, 1080, { dpr: 1 }); await sleep(300);
  await page.eval(`window.__acts = []; ${H}.input.on('action', (e) => { if (e.pressed) window.__acts.push(e.action); })`);
  await page.eval(`document.getElementById('hub').focus()`);
  await page.press('Escape', 'Escape', 27); await sleep(250);
  c.ok((await page.eval(`window.__acts`)).includes('b'), 'outside fullscreen Esc is B (the counter sees it)', J(await page.eval(`window.__acts`)));
  await page.press(...KEYS.f); await sleep(400);
  c.eq([await page.eval(`document.body.dataset.pcfull`), await page.eval(`${H}.fullscreen.real()`)], ['1', false], 'F: the layout is on, the browser is not in its own fullscreen');
  await boot(page);
  await page.eval(`window.__acts = []; ${H}.input.on('action', (e) => { if (e.pressed) window.__acts.push(e.action); })`);
  const rl = await page.eval(`({ full: document.body.dataset.full, pc: document.body.dataset.pcfull, real: ${H}.fullscreen.real() })`);
  c.eq(rl, { full: '1', pc: '1', real: false }, 'a reload keeps the layout (the tab remembers it), the browser is not in its own fullscreen', J(rl));
  await page.screenshot(path.join(shots, 'e01_reload_full.png'));
  const sc0 = await page.eval(`${H}.campaign().scene`), cu0 = await cursorOnTitle(page);
  await page.eval(`document.getElementById('hub').focus()`);
  await page.press('Escape', 'Escape', 27); await sleep(400);
  const esc = await page.eval(`({ full: document.body.dataset.full, pc: document.body.dataset.pcfull || null, ui: document.body.dataset.ui || null, keys: getComputedStyle(document.getElementById('keys')).display, top: +getComputedStyle(document.getElementById('top')).opacity, pressed: document.getElementById('fullBtn').getAttribute('aria-pressed'), active: document.activeElement && document.activeElement.id, acts: window.__acts, remembered: sessionStorage.getItem(${J('tactics.fullscreen')}) })`);
  c.eq([esc.full, esc.pc, esc.ui, esc.keys, esc.top, esc.pressed, esc.active], ['0', null, null, 'block', 1, 'false', 'hub'], 'after the reload Esc leaves the layout: header and hint lines back, the game has the keyboard', J(esc));
  c.eq(esc.acts.filter((a) => a === 'b'), [], 'that Esc is not also a B', J(esc.acts));
  c.eq([await page.eval(`${H}.campaign().scene`), await cursorOnTitle(page)], [sc0, cu0], 'the game did not move on that Esc');
  await page.screenshot(path.join(shots, 'e02_after_esc.png'));
  await boot(page);
  c.eq(await page.eval(`document.body.dataset.full`), '0', 'after Esc left it, a reload does not bring the layout back');
  // the SOUND panel open in the layout: Esc closes the panel, the layout stays
  await page.press(...KEYS.f); await sleep(400);
  await page.eval(`${H}.sound.openPanel()`); await page.waitFor(`!document.getElementById('soundDialog').hidden`, { timeoutMs: 5000 });
  await page.press('Escape', 'Escape', 27); await sleep(300);
  c.eq([await page.eval(`document.getElementById('soundDialog').hidden`), await page.eval(`document.body.dataset.pcfull`)], [true, '1'], 'in the layout with the SOUND panel open, Esc closes the panel and the layout stays');
  await page.press(...KEYS.f); await sleep(400);

  // A NARROW WINDOW: the speaker folds; a click on the picture that folds it again does not reach the game
  await page.setViewport(560, 800, { dpr: 1 }); await sleep(500);
  await page.eval(`window.__ptr = []; ${H}.input.on('pointer', (e) => { if (e.el === document.getElementById('hub') && (e.kind === 'down' || e.kind === 'click')) window.__ptr.push(e.kind); })`);
  const fb2 = await rectOf(page, '#abFold');
  c.ok(fb2 && fb2.display !== 'none', '560x800: the bar is folded to the speaker', J(fb2));
  await page.click(centre(fb2).x, centre(fb2).y); await sleep(250);
  c.ok(await page.eval(`document.getElementById('audioBar').classList.contains('ab-open')`), '560x800: a click on the speaker opens the slider');
  const hubR = await rectOf(page, '#hub'), hp = centre(hubR);
  await mouseMove(page, hp.x, hp.y); await sleep(200);
  const sw0 = await page.eval(`({ scene: ${H}.campaign().scene, cur: ${H}.cview().title && ${H}.cview().title.menu.cursor, n: ${H}.foldSwallowed || 0 })`);
  await page.eval(`window.__ptr = []`);
  await page.click(hp.x, hp.y); await sleep(300);
  const sw1 = await page.eval(`({ open: document.getElementById('audioBar').classList.contains('ab-open'), ptr: window.__ptr, scene: ${H}.campaign().scene, cur: ${H}.cview().title && ${H}.cview().title.menu.cursor, n: ${H}.foldSwallowed || 0, active: document.activeElement && document.activeElement.id })`);
  c.eq([sw1.open, sw1.ptr, sw1.scene, sw1.cur, sw1.n - sw0.n, sw1.active], [false, [], sw0.scene, sw0.cur, 1, 'hub'], '560x800: a click on the picture folds the slider and is NOT a game press (no down / click reached the game)', J({ sw0, sw1 }));
  await page.click(hp.x, hp.y); await sleep(300);
  c.ok((await page.eval(`window.__ptr`)).includes('click'), '560x800: the next click on the picture is the game\'s (the counter sees it)', J(await page.eval(`window.__ptr`)));

  c.eq(page.errors.slice(errs0), [], 'desktop: no page error');
}

/* ------------------------------------------------------------------------------------------------ phone */
const GEOM = `(() => { const r = (e) => { if (!e) return null; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left * 10) / 10, Math.round(b.top * 10) / 10, Math.round(b.width * 10) / 10, Math.round(b.height * 10) / 10]; };
  const o = { canvas: r(document.getElementById('hub')), top: r(document.getElementById('top')), rom: r(document.getElementById('romStatus')), home: r(document.getElementById('homeLink')), controls: r(document.getElementById('controlsBtn')), full: r(document.getElementById('fullBtn')), exit: r(document.getElementById('fullExit')) };
  for (const b of document.querySelectorAll('.pbtn')) o[b.id] = r(b); return o; })()`;
async function phoneArm(page) {
  await boot(page);
  const errs0 = page.errors.length;
  for (const [w, h] of [[390, 844], [844, 390]]) {
    for (const fullOn of [false, true]) {
      await page.setViewport(w, h, { mobile: true, dpr: 3 }); await sleep(200);
      await page.eval(`(() => { const f = ${H}.fullscreen; if (${fullOn} !== f.on()) f.toggle(); })()`);
      await page.eval(`window.dispatchEvent(new Event('resize'))`); await sleep(700);
      const tag = w + 'x' + h + (fullOn ? ' fullscreen' : '');
      c.ok(!(await page.eval(`document.body.dataset.pcfull`)), tag + ': a phone never gets the PC fullscreen layout');
      const withBar = await page.eval(GEOM);
      const fold = await rectOf(page, '#abFold'), parts = await rectOf(page, '#audioBar .ab-parts');
      c.ok(fold && fold.display !== 'none' && fold.w >= 44 && fold.h >= 44, tag + ': the bar is ONE speaker button (>= 44 px)', J(fold));
      c.eq(parts.display, 'none', tag + ': the slider is folded away until the speaker is tapped');
      const floating = await page.eval(`document.getElementById('audioBar').classList.contains('ab-float')`);
      if (w > h && fullOn) c.ok(floating, tag + ': the speaker floats beside the exit-fullscreen button (the Arena\'s rule)');
      else {
        const t = await rectOf(page, '#top');
        c.ok(!floating && fold.top >= t.top - 0.5 && fold.bottom <= t.bottom + 0.5, tag + ': the speaker is in the header\'s row', J({ fold, t }));
      }
      await page.screenshot(path.join(shots, 'p_' + w + 'x' + h + (fullOn ? '_full' : '') + '.png'));
      // the same page with the bar taken out: nothing else moves
      await page.eval(`document.getElementById('audioBar').style.display = 'none'; window.dispatchEvent(new Event('resize'))`); await sleep(700);
      const without = await page.eval(GEOM);
      await page.eval(`document.getElementById('audioBar').style.display = ''; window.dispatchEvent(new Event('resize'))`); await sleep(700);
      // the header's own row makes room for the speaker: Home (flex: 1 on a phone) and Controls move over; nothing else may move
      const moved = Object.keys(without).filter((key) => J(withBar[key]) !== J(without[key]));
      c.ok(moved.every((key) => key === 'home' || key === 'controls'), tag + ': the picture, the header, the ROM line, Fullscreen and every pad button are where they are without the bar (only Home / Controls make room)', J({ moved, withBar, without }));
      console.log(tag + ': with the bar, moved ' + (moved.map((key) => key + ' ' + J(without[key]) + ' -> ' + J(withBar[key])).join('; ') || 'nothing'));
      // tap the speaker: the slider opens; a tap elsewhere closes it
      await page.tap(centre(fold).x, centre(fold).y); await sleep(250);
      const open = await rectOf(page, '#abVolume');
      c.ok(open && open.display !== 'none' && open.w >= 64 && open.right <= w + 0.5 && open.left >= -0.5, tag + ': a tap on the speaker opens the slider, on screen', J(open));
      await page.screenshot(path.join(shots, 'p_' + w + 'x' + h + (fullOn ? '_full' : '') + '_open.png'));
      const away = w > h ? { x: w / 2, y: h - 30 } : { x: w / 2, y: h * 0.4 };
      await page.eval(`window.__ptr = []; if (!window.__ptrOn) { window.__ptrOn = 1; ${H}.input.on('pointer', (e) => { if (e.el === document.getElementById('hub') && (e.kind === 'down' || e.kind === 'click')) window.__ptr.push(e.kind); }); }`);
      const onPic = await page.eval(`document.elementFromPoint(${away.x}, ${away.y}) === document.getElementById('hub')`);
      await page.tap(away.x, away.y); await sleep(250);
      c.eq((await rectOf(page, '#audioBar .ab-parts')).display, 'none', tag + ': a tap elsewhere folds it again');
      if (onPic) c.eq(await page.eval(`window.__ptr`), [], tag + ': that tap was on the picture and did not reach the game');
    }
  }
  await page.eval(`(() => { const f = ${H}.fullscreen; if (f.on()) f.toggle(); })()`);
  c.eq(page.errors.slice(errs0), [], 'phone: no page error');
}

reapLeaks();
const srv = await startServer();
try {
  await withBrowser({ port: CDP0, width: 1280, height: 800, lock: false }, desktopArm);
  await withBrowser({ port: CDP0 + 1, width: 390, height: 844, mobile: true, lock: false }, async (page) => { await page.setViewport(390, 844, { mobile: true, dpr: 3 }); await phoneArm(page); });
} catch (e) { c.ok(false, 'the run finished', String(e && e.stack || e)); }
finally { stopServer(srv); reapLeaks(); }
console.log('screenshots: ' + shots);
c.finish();
