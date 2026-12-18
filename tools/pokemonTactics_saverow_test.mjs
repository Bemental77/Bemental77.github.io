// tools/pokemonTactics_saverow_test.mjs -- THE SAVE ROW of /pokemonTactics/ on a phone held upright (index.html #saveRow, js/padlayout.js placeSaveRow).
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
const SIZES = [[360, 640], [390, 844], [412, 780], [412, 915]];
const MEASURE = `(() => {
  const R = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height }; };
  const shown = (e) => { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const row = document.getElementById('saveRow'), rr = R(row);
  const hit = (b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; const e = document.elementFromPoint(x, y); return !!e && (e === b || b.contains(e)); };
  const ov = (a, b) => a.left < b.left + b.w && b.left < a.left + a.w && a.top < b.top + b.h && b.top < a.top + a.h;
  const others = [...document.querySelectorAll('.pbtn')].filter(shown).map((e) => ({ id: e.id, r: R(e) }));
  for (const id of ['hub', 'romStatus']) { const e = document.getElementById(id); if (e && shown(e)) others.push({ id, r: R(e) }); }
  return { layout: document.body.dataset.layout, custom: document.body.dataset.padlayout === 'custom', shown: shown(row), row: rr, vw: document.documentElement.clientWidth, vh: innerHeight,
    hitEx: hit(document.getElementById('exportRowBtn')), hitIm: hit(document.getElementById('importRowBtn')), overlaps: others.filter((o) => ov(rr, o.r)).map((o) => o.id) };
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
      c.ok(m.shown && m.row.top >= 0 && m.row.top + m.row.h <= m.vh && m.row.left >= 0 && m.row.left + m.row.w <= m.vw, tag + ': the save row is on the screen', J(m));
      c.ok(m.hitEx && m.hitIm, tag + ': nothing covers Export save or Import save', J(m));
      c.eq(m.overlaps, [], tag + ': the save row touches no control, the picture or the ROM line');
    }
    // fullscreen held upright (the standard layout)
    await boot(page, 412, 915, null);
    await page.eval(`${H}.fullscreen && ${H}.fullscreen.toggle()`); await sleep(800);
    { const m = await page.eval(MEASURE); c.ok(m.shown && m.hitEx && m.hitIm && !m.overlaps.length && m.row.top + m.row.h <= m.vh, 'fullscreen upright: the save row is on the screen, uncovered', J(m)); }
    await page.eval(`${H}.fullscreen && ${H}.fullscreen.toggle()`); await sleep(400);
    // a real tap on the row's Export save makes the save link
    await boot(page, 390, 844, LAYOUTS['the pad moved up']);
    { const r = await page.eval(`(() => { const b = document.getElementById('exportRowBtn').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
      await page.tap(r.x, r.y);
      const link = await page.waitFor(`${H}.saveLink || false`, { timeoutMs: 10000 }).catch(() => null);
      c.ok(typeof link === 'string' && link.includes('#tsave='), 'a tap on the row\'s Export save (a saved touch layout) makes the save link', J(link && link.slice(0, 60))); }
    // the Controls panel's pair
    await boot(page, 390, 844, LAYOUTS['L and R under the picture']);
    await page.eval(`${H}.openControls()`); await sleep(300);
    { const r = await page.eval(`(() => { const b = document.getElementById('exportDlgBtn'); if (!b) return null; const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, w: q.width, im: !!document.getElementById('importDlgBtn') && document.getElementById('importDlgBtn').getBoundingClientRect().width > 0 }; })()`);
      c.ok(r && r.w > 0 && r.im, 'the Controls panel shows Export save and Import save', J(r));
      if (r) { await page.tap(r.x, r.y); const link = await page.waitFor(`${H}.saveLink || false`, { timeoutMs: 10000 }).catch(() => null);
        c.ok(typeof link === 'string' && link.includes('#tsave='), 'the Controls panel\'s Export save makes the save link', J(link && link.slice(0, 60)));
        c.eq(await page.eval(`document.getElementById('controlsDialog').hidden`), true, 'the Controls panel closes on Export save (the game\'s note is seen)'); } }
    // held sideways: the row stays hidden
    await boot(page, 844, 390, null);
    { const m = await page.eval(MEASURE); c.ok(m.layout === 'landscape' && !m.shown, 'held sideways: the save row is hidden', J(m)); }
  });
} finally { stopServer(server); reapLeaks(); }
c.finish();
