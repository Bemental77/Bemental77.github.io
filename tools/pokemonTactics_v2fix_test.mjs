// tools/pokemonTactics_v2fix_test.mjs -- the v2 playtest fixes (2026-12-16, wt-v2 at eebe1491), each a check that failed before its fix:
//   m2  the turn tag steps aside from the action menu's reason box (NO TARGET + the reach): it covered the start of TURN n ("RN 1");
//   m3  a node menu's stage preview sits beside the menu, its ROM frame meeting the menu's: it was drawn over the menu's right edge (CLEAR cut);
//   m4  (TACTICS_BROWSER=1) the touch pad of a phone held upright stays put when the ROM line grows (the Kanto clause comes after the page is up);
//   m8  a v1 Kanto save that beat the Route 22 rival (a world-map stage then) has his beat played on CONTINUE: it was missing from seen;
//   node tools/pokemonTactics_v2fix_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics v2 fixes');

// m2: with the action menu open and FIGHT greyed, the reason box and the turn tag never share a pixel (drawWindow paints 6 px outside each interior)
{
  const rom = readRom();
  const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
  const textManifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
  const { buildGame } = await tmod('game.js');
  const T = buildGame({ rom, manifest, textManifest }).tactics;
  const ring = (x, y, w, h) => ({ x: x - 6, y: y - 6, w: w + 12, h: h + 12 });
  const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  let menus = 0, tags = 0; const bad = [];
  for (const seed of [1, 2, 3]) {
    let m = T.init(seed);
    const ready = () => T.view(m).mode === 'free' && !T.busy(m) && m.sim.phase === 0;
    for (let i = 0; i < 20000 && !ready(); i++) { const v = T.view(m); m = (v.msg && i % 20 === 0) || v.scene === 'title' ? T.press(m, 'a').model : T.tick(m).model; }
    if (!ready()) { c.ok(false, 'm2: seed ' + seed + ' reaches the player phase'); continue; }
    const W = m.sim.terrain.w;
    const walkTo = (cell) => { for (let i = 0; i < 64 && m.cursor !== cell; i++) { const cx = m.cursor % W, cy = (m.cursor / W) | 0, gx = cell % W, gy = (cell / W) | 0; m = T.press(m, cx < gx ? 'right' : cx > gx ? 'left' : cy < gy ? 'down' : 'up').model; } };
    const base = m;
    for (const u of base.sim.units.filter((x) => x.side === 0 && x.alive)) {
      m = base; walkTo(u.cell); m = T.press(m, 'a').model;
      if (T.view(m).mode !== 'select') continue;
      const sel = m, stops = [...(m.sel.stops || [])].map((s) => (typeof s === 'number' ? s : s.cell)).filter((s) => s >= 0);
      for (const cell of stops) {
        m = sel; walkTo(cell); m = T.press(m, 'a').model;
        for (let i = 0; i < 400 && T.busy(m); i++) m = T.tick(m).model;
        const v = T.view(m);
        if (v.mode !== 'action' || !v.menu || !v.menu.why) continue;
        menus++;
        const t = v.turnTag; if (!t) continue;
        tags++;
        const tw = t.w || 84, w = v.menu.why;
        if (over(ring(t.left ? 8 : 240 - 8 - tw, t.place === 'top' ? 10 : 160 - 36, tw, 26), ring(w.x, w.y, w.w, w.h))) bad.push({ seed, unit: u.id, cell, why: [w.x, w.y], tag: [t.left, t.place] });
      }
    }
  }
  console.log('m2 sweep', J({ menus, tags, bad: bad.length }));
  c.ok(menus >= 20 && tags >= 10, 'm2: the sweep opened action menus with a reason box (and a turn tag)', J({ menus, tags }));
  c.eq(bad.slice(0, 5), [], 'm2: the turn tag never covers the reason box (' + bad.length + ' of ' + tags + ' did)');
}

// m3: Cherrygrove's node menu with its cleared stage under the cursor (the preview up) and off it (no preview): the menu's right end (CLEAR) is the
// same pixels either way, and the two windows' ROM frames (6 px outside each interior) meet without overlapping
{
  const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  const { buildCampaignGame, } = await tmod('campaign_game.js');
  const { CGEOM } = await tmod('campaign.js');
  const G = buildCampaignGame({ rom: readRom(), manifest: rd(tfile('stage.manifest.json')), storyManifest: rd(tfile('story.manifest.json')), textManifest: rd(path.join(root, 'pokemonarena', 'text_manifest.json')) });
  const { C } = G, NODES = G.region.nodes;
  let m = C.init({ seed: 3 }); m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; if (m.scene === 'fmode') m = C.press(m, 'a').model; m = C.press(C.press(m, 'a').model, 'a').model;
  m = { ...m, run: { ...m.run, cleared: 3, at: 'cherrygrove' }, wsel: NODES.findIndex((n) => n.id === 'cherrygrove'), wmenu: null };
  m = C.press(m, 'a').model;
  const off = C.view(m), offPx = G.render(m).rgba;
  for (let i = 0; i < 12 && C.view(m).menu && C.view(m).menu.cursor !== 0; i++) m = C.press(m, 'up').model;
  const on = C.view(m), onPx = G.render(m).rgba;
  c.ok(off.menu && on.menu && on.menu.rows[0].id === 'stage' && on.menu.rows[0].clear && on.menu.cursor === 0 && !!on.preview && !off.preview, 'm3: Cherrygrove\'s menu: a cleared stage row, its preview up only under the cursor', J([on.menu && on.menu.rows[0], !!on.preview, !!off.preview]));
  const g = on.menu, P = on.preview || CGEOM.wprev;
  c.ok(g.x + g.w + 6 <= P.x - 6 && P.x + P.w + 6 <= 240, 'm3: the preview\'s frame starts where the menu\'s ends and stays on the picture', J([g.x, g.w, P.x, P.w]));
  let diff = 0;
  for (let y = g.y; y < g.y + g.pitch; y++) for (let x = g.x + g.w - 30; x < g.x + g.w; x++) for (let k = 0; k < 4; k++) if (onPx[(y * 240 + x) * 4 + k] !== offPx[(y * 240 + x) * 4 + k]) diff++;
  c.eq(diff, 0, 'm3: the stage row\'s CLEAR end is drawn the same with the preview up (nothing covers it)');
}

// m8: a schema-7 (v1) Kanto save that had beaten the Route 22 rival (old 6 won) has no 'route22-rival' in its story's seen list -- v1 fought him as a
// world-map stage, with no beat. CONTINUE plays that beat headless (as a stage won on the world map does): seen, its ROM effects, the place kept.
// (The v1 story state is stood in for by settle(6) with the beat taken out of seen: the shape v1 wrote, not v1's own bytes.)
{
  const { buildStoryGame, makeDriver, ZONE } = await import('./pokemonTactics_story_lib.mjs');
  const G = await buildStoryGame();
  if (!G) console.log('m8 SKIP: no Ultra Violet ROM');
  else {
    const P = await tmod('progress.js');
    const R = G.regions[ZONE], M = R.storyMode, pack = R.pack;
    const W6 = M.settle({ cleared: 6, starter: 7, seed: 3 });
    c.ok(W6.seen.includes('route22-rival'), 'm8: settle(6) has seen the Route 22 rival (the state a v2 player has there)', J(W6.seen));
    const v1S = JSON.parse(JSON.stringify(W6)); v1S.seen = v1S.seen.filter((x) => x !== 'route22-rival');
    const zw = (r) => (G.saveWorld.regions ? G.saveWorld.regions[r.region] : null);
    const r5 = { v: 5, kind: 'tactics.campaign', run: { starter: 7, roster: [P.newMember(pack, 7, 20)], at: 'pewter', bag: {}, cleared: 6, region: ZONE, story: { [ZONE]: P.packStory(v1S) } }, battle: null, at: 1 };
    const r7 = P.migrateStages(P.migrateCatch(r5, zw)); r7.run.last = 'route22-rival';
    c.eq(r7.v, 7, 'm8: the fixture is schema 7');
    const s = P.decodeSave(pack, JSON.stringify(r7), R.story.stages.length, G.saveWorld);
    c.ok(!!s && s.run.cleared === 6 && !!s.run.story[ZONE] && !s.run.story[ZONE].seen.includes('route22-rival'), 'm8: it decodes at 6 won, its story kept, the rival not in seen', J(s && [s.run.cleared, s.run.story[ZONE] && s.run.story[ZONE].seen]));
    const d = makeDriver(G, 11); d.c = G.C.init({ seed: 11, saved: s }); d.press('a');
    const S = d.S();
    c.ok(S && S.seen.includes('route22-rival'), 'm8: after CONTINUE the Route 22 rival is in seen', J(S && S.seen));
    c.ok(d.fx.some((e) => e.type === 'storyCaughtUp' && J(e.beats) === J(['route22-rival'])), 'm8: the catch-up is reported (effect storyCaughtUp), that beat only', J(d.fx.filter((e) => e.type === 'storyCaughtUp')));
    c.eq(S && [S.chapterId, S.done], [W6.chapterId, W6.done], 'm8: the chapter and the chapters done are what a v2 player at 6 won has');
    const kept = (X) => Object.fromEntries(Object.entries(X.vars).filter(([v]) => +v >= 0x4010 && +v < 0x8000));
    c.eq(S && kept(S), kept(W6), 'm8: the saved ROM vars are what settle(6) gives');
    c.ok(['card', 'world', 'ow'].includes(d.c.scene), 'm8: CONTINUE lands on the story (card / overworld) or the world map', d.c.scene);
    // a save with nothing to catch up reports nothing
    const s2 = P.decodeSave(pack, P.encodeSave({ starter: 7, roster: [P.newMember(pack, 7, 20)], cleared: 6, at: 'pewter', bag: {}, region: ZONE, story: { [ZONE]: W6 } }, null, 9), R.story.stages.length, G.saveWorld);
    const d2 = makeDriver(G, 11); d2.c = G.C.init({ seed: 11, saved: s2 }); d2.press('a');
    c.ok(!d2.fx.some((e) => e.type === 'storyCaughtUp'), 'm8: a schema-8 save that has played every won stage\'s beat catches nothing up');
  }
}

// m4 (TACTICS_BROWSER=1): on a phone held upright the touch pad stays put when the ROM line under it grows -- the Kanto clause is appended when the
// Ultra Violet ROM verifies, after the page is up, and the pad (centred in the room under the picture) used to move under the thumb
if (process.env.TACTICS_BROWSER === '1') {
  const { startServer, stopServer, reapLeaks, BASE, CDP0, sleep } = await import('./pokemonTactics_lib.mjs');
  const { withBrowser } = await import('./headless_cdp.mjs');
  const H = 'window.__tacticsHub';
  reapLeaks();
  const server = await startServer();
  try {
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.navigate(BASE + '/pokemonTactics/?seed=7');
      const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
      c.eq(st, 'ready', 'm4: the page boots to ready');
      const JOHTO = 'ROM verified: Pokemon SoulGold v1.1.1 (SHA-256 8071e2c3...). Everything on screen is drawn from it; nothing is uploaded.';
      const KANTO = JOHTO + ' Kanto: Pokemon Ultra Violet verified (SHA-256 467fe116...).';
      const measure = (text) => `(async () => { const s = document.getElementById('romStatus'); s.textContent = ${JSON.stringify(text)}; dispatchEvent(new Event('resize')); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const b = (id) => document.getElementById(id).getBoundingClientRect(), rs = b('romStatus'), lh = parseFloat(getComputedStyle(s).lineHeight) || 15.6;
        return { cv: [b('hub').width, b('hub').height], pad: document.body.dataset.pad, layout: document.body.dataset.layout, menu: b('bStart').top, a: b('bA').top, down: b('bDown').bottom, rom: [rs.top, rs.bottom], lines: Math.round(s.scrollHeight / lh), fits: s.scrollHeight <= s.clientHeight + 1 }; })()`;
      for (const [w, h] of [[320, 568], [360, 780], [375, 667], [390, 844], [412, 917], [430, 932]]) {
        await page.setViewport(w, h, { mobile: true, dpr: 3 });
        await sleep(600);
        const j = await page.eval(measure(JOHTO)), k = await page.eval(measure(KANTO));
        const tag = 'm4 ' + w + 'x' + h;
        console.log(tag, 'johto', J(j), 'kanto', J(k));
        if (j.pad !== 'on' || j.layout !== 'portrait') { c.ok(false, tag + ': the touch pad is on, portrait', J(j)); continue; }
        c.eq([k.menu, k.a], [j.menu, j.a], tag + ': MENU and A stay put when the Kanto clause is added (' + j.lines + ' -> ' + k.lines + ' lines)');
        c.ok(k.down <= k.rom[0] && k.rom[1] <= h + 0.5, tag + ': the d-pad ends above the ROM line, which is on screen', J(k));
        c.ok(j.fits && k.fits, tag + ': the text of the ROM line fits its box (nothing runs under the edge), with and without the Kanto clause', J([j.lines, k.lines]));
      }
    });
  } catch (e) {
    c.ok(false, 'm4: the browser run completed', e && e.stack ? e.stack : e);
  } finally {
    stopServer(server);
  }
}

c.finish();
