// tools/pokemonTactics_uiclear_cases_test.mjs -- the cases an independent verify of branch uiclear (place.js) found failing, each on its own, fast.
// (The wide sweep that found them: tools/pokemonTactics_uiclear_break_test.mjs.) Every case is judged on what the view puts where (the boxes' own
// geometry: the message box's side, the exchange windows' v.duel.at, the forecast's chips, the unit window's x / y) and on the unit's OWN sprite
// pixels (the bare map with the unit minus the bare map without it) -- never on place.js's rects.
//
//   1. FLASH: a cursor walk must not make a box swap corners and swap back on the camera's glide with no key pressed (Route 31, 15 right + 15 left
//      from the lead unit: the unit window and the turn tag trade corners for 1-3 frames on each of the last three steps).
//   2. THE EXCHANGE: neither the message box nor the exchange's two windows may sit on a quarter or more of either exchange unit's sprite.
//   3. FIGHT / BACK: the forecast's chip row (FIGHT, the 1/n box, BACK) may not sit on a quarter or more of the attacker's or the target's sprite.
//   4. THE FORMATION: the unit window may not cover the cursor or the held unit (Route 30 / 31 / Violet Gym, four in the roster, every cell).
//   node tools/pokemonTactics_uiclear_cases_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, outDir, J } from './pokemonTactics_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { buildStoryGame, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('pokemonTactics uiclear cases (independent verify)');
const SHOTS = process.env.CASES_SHOTS || outDir('uiclear-cases');
fs.mkdirSync(SHOTS, { recursive: true });
const shot = (n, rgba) => { const p = path.join(SHOTS, n.replace(/[^\w-]+/g, '_') + '.png'); writePNG(p, 480, 320, scaleRGBA(240, 160, rgba, 2).rgba); return p; };
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const P = await tmod('progress.js');
const GS = await buildStoryGame();
const GJ = buildCampaignGame({ rom: readRom(), manifest: rd(tfile('stage.manifest.json')), storyManifest: rd(tfile('story.manifest.json')), textManifest: rd(path.join(root, 'pokemonarena', 'text_manifest.json')) });
const pkJ = GJ.kit.pack, teamJ = () => [P.newMember(pkJ, 155, 14), P.newMember(pkJ, 16, 13), P.newMember(pkJ, 19, 13), P.newMember(pkJ, 16, 12)];
const teamK = () => { const R = GS.regions[ZONE]; return [P.newMember(R.pack, 4, 16), P.newMember(R.pack, 7, 15), P.newMember(R.pack, 1, 15), P.newMember(R.pack, 25, 14), P.newMember(R.pack, 16, 14)]; };
const inR = (x, y, r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const settle = (T, m, max = 6000) => { for (let i = 0; i < max && T.busy(m); i++) m = T.tick(m).model; return m; };
function stage(G, zone, id, team) { const R = G.regions[zone], idx = R.story.stages.findIndex((s) => s.id === id); const g = R.stageGame(idx, team[0].species, team); return g; }
/** the share of unit `id`'s own sprite pixels inside any of `rects` */
function under(g, v, id, rects) {
  const bare = (on) => g.screen.render({ scene: v.scene, tick: v.tick, map: v.map, cam: v.cam, units: v.units.map((u) => ({ ...u, emote: null, pop: null, visible: u.id === id ? on : u.visible })) }).rgba;
  const F1 = bare(true), F0 = bare(false); let n = 0, k = 0;
  for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) { const o = (y * 240 + x) * 4; if (F1[o] === F0[o] && F1[o + 1] === F0[o + 1] && F1[o + 2] === F0[o + 2]) continue; n++; if (rects.some((r) => inR(x, y, r))) k++; }
  return n ? k / n : 0;
}
const unitAtCell = (m, cell) => m.sim.units.find((u) => u.alive && u.cell === cell);

/* ---- 1. FLASH on a cursor walk ---- */
{
  const g = stage(GJ, 'johto', 'route31', teamJ()), T = g.tactics, W = g.env.stage.w;
  let m = settle(T, T.begin(3).model || T.begin(3));
  const me = m.sim.units.find((u) => u.side === 0 && u.alive);
  for (let i = 0; i < 80 && m.cursor !== me.cell; i++) { const cx = m.cursor % W, cy = (m.cursor / W) | 0, tx = me.cell % W, ty = (me.cell / W) | 0; m = T.press(m, cx < tx ? 'right' : cx > tx ? 'left' : cy < ty ? 'down' : 'up').model; }
  const where = (v) => J({ info: v.info ? [v.info.x, v.info.y] : null, tag: v.turnTag ? [v.turnTag.left, v.turnTag.place, v.turnTag.y] : null, terrain: v.gx && v.gx.terrain ? [v.gx.terrain.x, v.gx.terrain.y] : null });
  const glide = (fn) => { let same = 0; for (let i = 0; i < 600 && same < 3; i++) { const cx = m.cam.x, cy = m.cam.y; m = T.tick(m).model; fn(); same = m.cam.x === cx && m.cam.y === cy ? same + 1 : 0; } };
  glide(() => {});
  const flashes = []; let hist = [], step = 0, prevRgba = null;
  const see = () => {
    const v = T.view(m), w = where(v), rgba = g.screen.render(v).rgba;
    if (hist.length && hist[hist.length - 1].w !== w) {
      const back = hist.length >= 2 && hist[hist.length - 2].w === w && hist[hist.length - 1].step === step;
      if (back) flashes.push({ step, frames: hist[hist.length - 1].n, a: shot('case1_flash_step' + step + '_swapped', prevRgba), b: shot('case1_flash_step' + step + '_back', rgba) });
      hist.push({ w, step, n: 0 });
    } else if (!hist.length) hist.push({ w, step, n: 0 });
    hist[hist.length - 1].n++; prevRgba = rgba;
  };
  see();
  for (const k of [...Array(15).fill('right'), ...Array(15).fill('left')]) { step++; m = T.press(m, k).model; see(); glide(see); }
  c.eq(flashes.map((f) => 'step ' + f.step + ' (' + f.frames + ' frame(s))'), [], 'Route 31, a 30-step row walk: no box swaps corners and swaps back while the camera glides with no key pressed' + (flashes.length ? ' -> ' + flashes[0].a + ' then ' + flashes[0].b : ''));
}

/* ---- 2 + 3. the exchange and FIGHT / BACK, over scripted battles ---- */
function battle(tag, g, seed, maxSteps = 20000) {
  const T = g.tactics; let m = settle(T, T.begin(seed).model || T.begin(seed));
  const p = makePlayer(g); const bad = { msg: [], duel: [], chips: [] };
  for (let s = 0; s < maxSteps && !(m.sim && m.sim.over); s++) {
    const k = p.next(m); m = (k === 'tick' || k === null ? T.tick(m) : T.press(m, k)).model;
    const v = T.view(m);
    if (m.duel && (v.duel || v.msg)) {
      const ids = [m.duel.a, m.duel.d].filter((id) => { const u = m.sim.units.find((x) => x.id === id); return u && u.alive; });
      const msgR = v.msg ? [v.msgOpts && v.msgOpts.top ? { x: 0, y: 0, w: 240, h: 48 } : { x: 0, y: 112, w: 240, h: 48 }] : [];
      const duelR = v.duel && v.duel.at ? v.duel.at.map(([x, y]) => ({ x: x - 6, y: y - 7, w: 112, h: 39 })) : v.duel ? [{ x: 4, y: 1, w: 112, h: 39 }, { x: 124, y: 1, w: 112, h: 39 }] : [];
      for (const id of ids) {
        const vu = v.units.find((u) => u.id === id); if (!vu || !vu.visible) continue;
        const ur = { x: vu.x - v.cam.x - 8, y: vu.y - v.cam.y - 16, w: 32, h: 34 };
        if (msgR.some((r) => hit(r, ur))) { const f = under(g, v, id, msgR); if (f >= 0.25) bad.msg.push([s, id, Math.round(f * 100)]); if (f >= 0.25 && bad.msg.length === 1) bad.msg[0].push(shot('case2_' + tag + '_msg_over_' + id + '_' + s, g.screen.render(v).rgba)); }
        if (duelR.some((r) => hit(r, ur))) { const f = under(g, v, id, duelR); if (f >= 0.25) bad.duel.push([s, id, Math.round(f * 100)]); if (f >= 0.25 && bad.duel.length === 1) bad.duel[0].push(shot('case2_' + tag + '_windows_over_' + id + '_' + s, g.screen.render(v).rgba)); }
      }
    }
    if (v.mode === 'forecast' && v.forecast && v.forecast.chips && v.forecast.chips.length && m.sel && m.target) {
      const fc = v.forecast, rows = [...fc.chips.map((ch) => ({ x: ch.x, y: ch.y, w: ch.w, h: ch.h })), ...(fc.choice ? [fc.choice] : [])];
      const att = m.sim.units.find((u) => u.id === m.sel.unit), tgt = unitAtCell(m, m.target.cells[m.target.i]);
      for (const u of [att, tgt].filter(Boolean)) {
        const vu = v.units.find((x) => x.id === u.id); if (!vu || !vu.visible) continue;
        const f = under(g, v, u.id, rows);
        if (f >= 0.25) { bad.chips.push([s, u.id === att.id ? 'attacker' : 'target', Math.round(f * 100)]); if (bad.chips.length === 1) bad.chips[0].push(shot('case3_' + tag + '_chips_over_' + u.id + '_' + s, g.screen.render(v).rgba)); }
      }
    }
  }
  return bad;
}
const battles = [];
if (GS) battles.push(['K-cerulean-gym', stage(GS, ZONE, 'cerulean-gym', teamK()), 4], ['K-cerulean-misty', stage(GS, ZONE, 'cerulean-misty', teamK()), 4], ['K-pewter-brock', stage(GS, ZONE, 'pewter-brock', teamK()), 4]);
battles.push(['J-route31', stage(GJ, 'johto', 'route31', teamJ()), 4], ['J-sprout3', stage(GJ, 'johto', 'sprout3', teamJ()), 4], ['J-violet-gym', stage(GJ, 'johto', 'violet-gym', teamJ()), 4]);
for (const [tag, g, seed] of battles) {
  const bad = battle(tag, g, seed);
  c.eq(bad.msg.length, 0, tag + ': the message box sits on a quarter or more of an exchange unit\'s sprite in ' + bad.msg.length + ' frames' + (bad.msg.length ? ' (first ' + J(bad.msg[0]) + ')' : ''));
  c.eq(bad.duel.length, 0, tag + ': the exchange windows sit on a quarter or more of an exchange unit\'s sprite in ' + bad.duel.length + ' frames' + (bad.duel.length ? ' (first ' + J(bad.duel[0]) + ')' : ''));
  c.eq(bad.chips.length, 0, tag + ': FIGHT / 1/n / BACK sit on a quarter or more of the attacker\'s or the target\'s sprite in ' + bad.chips.length + ' frames' + (bad.chips.length ? ' (first ' + J(bad.chips[0]) + ')' : ''));
}

/* ---- 4. the formation: Route 30 / Route 31 / Violet Gym, four in the roster: the cursor over every cell, free and with each unit held (SWAP WITH?) --
 *  the unit window may not cover the cursor or the held unit ---- */
for (const id of ['route30', 'route31', 'violet-gym']) {
  const C = GJ.C, sp = (n) => pkJ.species.findIndex((s) => s && s.name.toUpperCase() === n);
  const roster = [P.newMember(pkJ, GJ.story.starters[0].species, 14), P.newMember(pkJ, sp('PIDGEY'), 12), P.newMember(pkJ, sp('RATTATA'), 12), P.newMember(pkJ, sp('PIDGEY'), 11)];
  const idx = GJ.story.stages.findIndex((s) => s.id === id), node = GJ.region.nodes[C.nodeOfStage(idx)].id;
  let cc = C.init({ seed: 5, saved: { run: { starter: roster[0].species, roster, cleared: idx, at: node, bag: {} }, battle: null, at: 0 } });
  for (const k of ['a', 'a', 'a', 'r']) cc = GJ.press(cc, k).model;
  if (cc.scene !== 'prepmap') { c.ok(false, id + ': formation map not reached (' + cc.scene + ')'); continue; }
  const W = cc.inner.sim.terrain.w, H = cc.inner.sim.terrain.h;
  const glide = () => { for (let i = 0, same = 0; i < 600 && same < 3; i++) { const x = cc.inner.cam.x, y = cc.inner.cam.y; cc = GJ.tick(cc).model; same = cc.inner.cam.x === x && cc.inner.cam.y === y ? same + 1 : 0; } };
  const go = (t) => { for (let i = 0; i < 120 && cc.inner.cursor !== t; i++) { const cx = cc.inner.cursor % W, cy = (cc.inner.cursor / W) | 0, tx = t % W, ty = (t / W) | 0; cc = GJ.press(cc, cx < tx ? 'right' : cx > tx ? 'left' : cy < ty ? 'down' : 'up').model; } glide(); };
  const bad = [];
  const check = (label) => {
    const v = GJ.C.view(cc), inner = v.inner, info = inner.info; if (!info || !Number.isFinite(info.x)) return;
    const infoR = { x: info.x - 6, y: info.y - 7, w: 132, h: 39 };
    const cx = inner.cursor.x - inner.cam.x, cy = inner.cursor.y - inner.cam.y, top = cy - (inner.cursor.unit ? 30 : 16) - 1, curR = { x: cx - 4, y: top, w: 24, h: cy + 20 - top };
    const held = cc.prep && cc.prep.hold >= 0 ? inner.units.find((u) => u.id === 'P' + cc.prep.hold) : null;
    const heldF = held ? under(GJ.C.stage(cc).game, inner, held.id, [infoR]) : 0;
    if (hit(infoR, curR) || heldF >= 0.25) { bad.push([label, cc.inner.cursor, hit(infoR, curR) ? 'cursor' : '', heldF ? 'held ' + Math.round(heldF * 100) + '%' : '']); if (bad.length === 1) bad[0].push(shot('case4_' + id + '_' + label + '_' + cc.inner.cursor, GJ.render(cc).rgba)); }
  };
  const sweep = (label) => { go(0); for (let y = 0; y < H; y++) { for (let k = 0; k < W; k++) { check(label); if (k < W - 1) { cc = GJ.press(cc, y % 2 ? 'left' : 'right').model; glide(); } } cc = GJ.press(cc, 'down').model; glide(); } };
  sweep('free');
  for (const u of cc.inner.sim.units.filter((x) => x.side === 0 && /^P\d+$/.test(x.id))) {
    go(cc.inner.sim.units.find((x) => x.id === u.id).cell); cc = GJ.press(cc, 'a').model;
    if (cc.prep && cc.prep.hold >= 0) { sweep('swap' + u.id); cc = GJ.press(cc, 'b').model; }
  }
  c.eq(bad.length, 0, id + ' formation (4 in the roster), every cell free and with each unit held: the unit window never covers the cursor or a quarter of the held unit' + (bad.length ? ' -- ' + bad.length + ' frames, first ' + J(bad[0]) : ''));
}
c.finish();
