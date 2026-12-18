// tools/pokemonTactics_saverow_test.mjs -- EXPORT SAVE / IMPORT SAVE on a phone held upright: the header, beside Controls (index.html #exportBtn / #importBtn).
// Then: "Put export and import at the top, by controls, remove the home back button". So the pins now: upright, at phone sizes 320 to 412 wide and
// in every saved touch layout, Export and Import are in the header beside Controls, on the screen, uncovered, one row with Controls, sound and
// fullscreen; the header has no Home link; the row under the pad is gone; a real tap on Export makes the save link. Below the older notes.
// The owner: "Needs import and export save buttons on vertical" (1.1.11), then, on 1.1.16: "Still not seeing the export save on mobile vertical".
// 1.1.11 hid the row in the player's own touch layout whenever a control or the screen's edge was under the picture, so a layout made in the editor
// lost it. This test pins, at phone sizes held upright (the standard layout, fullscreen, and saved touch layouts that put controls, or the picture,
// where the row used to go): the row is on the screen, both buttons are the topmost element at their centres (nothing covers them), and the row
// touches no control, the picture or the ROM line; a real tap on its Export save makes the save link. The Controls panel's own pair (#ctlSave) is
// there on every layout, and its Export save works too. Held sideways the row stays hidden (OPTIONS and the Controls panel have the pair there).
//
//   CHROME_PATH=... TACTICS_PORT=8400 TACTICS_CDP=9600 node tools/pokemonTactics_saverow_test.mjs
import { makeCounter, startServer, stopServer, reapLeaks, BASE, CDP0, J, sleep } from './pokemonTactics_lib.mjs';
import { withBrowser } from './headless_cdp.mjs';

const c = makeCounter('pokemonTactics saverow');
const H = 'window.__tacticsHub';
const LAYOUTS = {
  standard: null,
  'L and R under the picture': { g: 1, o: 1, items: { l: { x: 0.15, y: 0.4, s: 1 }, r: { x: 0.85, y: 0.4, s: 1 } }, pic: { x: 0.5, y: 0.15, k: 0.8 } },
  'the picture at the bottom': { g: 1, o: 1, items: {}, pic: { x: 0.5, y: 0.85, k: 0.8 } },
  'the pad moved up': { g: 1, o: 1, items: { dpad: { x: 0.25, y: 0.55, s: 1 }, a: { x: 0.85, y: 0.55, s: 1 }, b: { x: 0.65, y: 0.6, s: 1 } } },
  'big controls': { g: 1.4, o: 1, items: {} },
};
const SIZES = [[320, 568], [360, 640], [390, 844], [412, 780], [412, 915]];
const MEASURE = `(() => {
  const R = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height }; };
  const shown = (e) => { if (!e) return false; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const hit = (b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; const e = document.elementFromPoint(x, y); return !!e && (e === b || b.contains(e)); };
  const ov = (a, b) => a.left < b.left + b.w && b.left < a.left + a.w && a.top < b.top + b.h && b.top < a.top + a.h;
  const ex = document.getElementById('exportBtn'), im = document.getElementById('importBtn'), ct = document.getElementById('controlsBtn');
  const top = [ct, ex, im, document.getElementById('fullBtn'), document.querySelector('#top .ab-fold')].filter(shown).map((e) => ({ id: e.id || e.className, r: R(e) }));
  const clash = []; for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) if (ov(top[i].r, top[j].r)) clash.push(top[i].id + '/' + top[j].id);
  const off = top.filter((t) => t.r.left < -0.5 || t.r.left + t.r.w > document.documentElement.clientWidth + 0.5 || t.r.top < -0.5).map((t) => t.id);
  const rows = new Set(top.map((t) => Math.round(t.r.top + t.r.h / 2)));
  return { layout: document.body.dataset.layout, custom: document.body.dataset.padlayout === 'custom', ex: shown(ex), im: shown(im), hitEx: shown(ex) && hit(ex), hitIm: shown(im) && hit(im),
    exText: ex.innerText.split(String.fromCharCode(10)).map((t) => t.trim()).join(' ').trim(), home: shown(document.getElementById('homeLink')), row: shown(document.getElementById('saveRow')), clash, off, rowSpread: Math.max(...top.map((t) => t.r.top + t.r.h / 2)) - Math.min(...top.map((t) => t.r.top + t.r.h / 2)),
    beside: shown(ex) && Math.abs((R(ex).top + R(ex).h / 2) - (R(ct).top + R(ct).h / 2)) < 2 };
})()`;

async function boot(page, w, h, lay) {
  await page.setViewport(w, h, { mobile: true, dpr: 3 });
  await page.navigate(BASE + '/pokemonTactics/');
  await page.waitFor(`${H} && ${H}.state === 'ready'`, { timeoutMs: 120000 });
  await page.eval(`localStorage.removeItem('tactics.padlayout'); ${lay ? `localStorage.setItem('tactics.padlayout', ${J(JSON.stringify({ v: 1, portrait: lay, landscape: null }))})` : ''}`);
  await page.navigate(BASE + '/pokemonTactics/');
  await page.waitFor(`${H} && ${H}.state === 'ready'`, { timeoutMs: 120000 });
  await sleep(700);
}

const server = await startServer();
try {
  await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
    for (const [w, h] of SIZES) for (const [name, lay] of Object.entries(LAYOUTS)) {
      const tag = w + 'x' + h + ' ' + name;
      await boot(page, w, h, lay);
      const m = await page.eval(MEASURE);
      c.ok(m.layout === 'portrait' && m.custom === !!lay, tag + ': upright, ' + (lay ? 'the saved touch layout' : 'the standard layout'), J(m));
      c.ok(m.ex && m.im && m.beside, tag + ': Export and Import are in the header beside Controls', J(m));
      c.ok(m.hitEx && m.hitIm, tag + ': nothing covers Export or Import', J(m));
      c.eq(m.clash, [], tag + ': the header buttons do not overlap');
      c.eq(m.off, [], tag + ': every header button is on the screen');
      c.ok(m.rowSpread < 2, tag + ': the header stays one row', J(m));
      c.ok(!m.home, tag + ': no Home link in the header', J(m));
      c.ok(!m.row, tag + ': no save row under the pad', J(m));
    }
    // a real tap on the header's Export makes the save link
    await boot(page, 390, 844, LAYOUTS['the pad moved up']);
    { const r = await page.eval(`(() => { const b = document.getElementById('exportBtn').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
      await page.tap(r.x, r.y);
      const link = await page.waitFor(`${H}.saveLink || false`, { timeoutMs: 10000 }).catch(() => null);
      c.ok(typeof link === 'string' && link.includes('#tsave='), 'a tap on the header\'s Export makes the save link', J(link && link.slice(0, 60))); }
    // a wide window: the full words, no Home link
    await boot(page, 1280, 800, null);
    { const m = await page.eval(MEASURE); c.ok(m.ex && m.im && m.exText === 'Export save' && !m.home, 'a wide window: Export save / Import save in the header, no Home link', J(m)); }
  });
} finally { stopServer(server); reapLeaks(); }
c.finish();
