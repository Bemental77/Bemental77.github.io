// tools/pokemonTactics_fieldfx_test.mjs -- THE OVERWORLD'S GROUND FIELD EFFECTS (field_fx.js, town.js, scene.js): the tall grass a walker steps into
// rustles (the ROM's tall grass sprite, frames 1-2-3-4-0, ten frames each) and then covers the walker's feet until it walks on, for the player AND
// for a person moved by a movement script; the grass round someone already standing in it at map load; the dust of a ledge landing; Johto's sand
// footprints (wait 40, flicker 16, gone) and the feet in shallow flowing water. Both ROMs' tables are re-measured here (the template table, the
// palettes, every animation the effects use, against the decomps' command lists). Pictures are written as PNGs (TACTICS_SHOTS, else the scratch
// folder) to be LOOKED at; no golden.
//   node tools/pokemonTactics_fieldfx_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, outDir, J, ROM_PATH } from './pokemonTactics_lib.mjs';
import { buildStoryGame, buildJohtoGame, makeDriver, ZONE, JOHTO, UV_PATH } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('field effects');
const FXM = await tmod('field_fx.js');
const { FIELD_FX, FLDEFFOBJ, fxTemplate, animAt, animLength } = FXM;
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const shots = process.env.TACTICS_SHOTS || outDir('fieldfx');
const haveUv = fs.existsSync(UV_PATH), haveSg = fs.existsSync(ROM_PATH);
if (!haveSg) { console.log('SKIP: no SoulGold ROM'); c.finish(); process.exit(0); }

/* ---- 1. the ROM tables (both ROMs): every animation the effects use is the decomp's ---- */
const cmds = (a) => a.map((x) => (x.end ? 'E' : x.jump !== undefined ? 'J' + x.jump : x.frame + ':' + x.dur + (x.hflip ? 'h' : '') + (x.vflip ? 'v' : ''))).join(',');
const WANT = {   // pokefirered / pokeemerald src/data/field_effects/field_effect_objects.h (the same in both)
  TALL_GRASS: ['16x16', '1:10,2:10,3:10,4:10,0:10,E'], RIPPLE: ['16x16', '0:12,1:9,2:9,3:9,0:9,1:9,2:11,4:11,E'], GROUND_IMPACT_DUST: ['16x8', '0:8,1:8,2:8,E'],
  JUMP_TALL_GRASS: ['16x8', '0:8,1:8,2:8,3:8,E'], SAND_FOOTPRINTS: ['16x16', '0:1v,E'], JUMP_BIG_SPLASH: ['16x16', '0:8,1:8,2:8,3:8,E'], SPLASH: ['16x8', '0:4,1:4,E'],
  JUMP_SMALL_SPLASH: ['16x8', '0:4,1:4,2:4,E'], LONG_GRASS: ['16x16', '1:3,2:3,0:4,3:4,0:4,3:4,0:4,E'], JUMP_LONG_GRASS: ['16x16', '0:4,1:4,2:8,3:8,4:8,5:8,E'],
  DEEP_SAND_FOOTPRINTS: ['16x16', '0:1v,E'],
};
const roms = {};
if (haveUv) roms.frlg = new Uint8Array(fs.readFileSync(UV_PATH));
roms.emer = new Uint8Array(fs.readFileSync(ROM_PATH));
for (const [k, rom] of Object.entries(roms)) {
  for (const [name, [size, want]] of Object.entries(WANT)) {
    const t = fxTemplate(rom, FIELD_FX[k], FLDEFFOBJ[name]);
    c.eq(t.w + 'x' + t.h + ' ' + cmds(t.anim(0)), size + ' ' + want, k + ' ' + name + ': the ROM template has the decomp\'s size and animation');
  }
  c.eq(cmds(fxTemplate(rom, FIELD_FX[k], FLDEFFOBJ.SPLASH).anim(1)), '0:4,1:4,0:6,1:6,0:8,1:8,0:6,1:6,J0', k + ' SPLASH anim 1 (feet in flowing water) loops');
  c.eq(cmds(fxTemplate(rom, FIELD_FX[k], FLDEFFOBJ.SAND_FOOTPRINTS).anim(3)) + ' ' + cmds(fxTemplate(rom, FIELD_FX[k], FLDEFFOBJ.SAND_FOOTPRINTS).anim(4)), '1:1,E 1:1h,E',
    k + ' footprints west / east (the anim indexed by the facing)');
  const g = fxTemplate(rom, FIELD_FX[k], FLDEFFOBJ.TALL_GRASS), px = g.frame(0);
  let opaque = 0, green = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3]) { opaque++; if (px[i + 1] > px[i] && px[i + 1] > px[i + 2]) green++; }
  c.ok(opaque > 20 && green * 2 > opaque, k + ' tall grass frame 0 is a green picture (' + green + ' of ' + opaque + ' opaque pixels green)');
  c.eq(g.palTag, 0x1005, k + ' tall grass uses FLDEFF_PAL_TAG_GENERAL_1');
}
/* the animator */
{
  const a = [{ frame: 1, dur: 10 }, { frame: 2, dur: 10 }, { frame: 0, dur: 10 }, { end: true }];
  c.eq([0, 9, 10, 25, 29, 30, 99].map((t) => animAt(a, 0, t).frame + (animAt(a, 0, t).ended ? 'e' : '')).join(','), '1,1,2,0,0,0e,0e', 'animAt: each command shown its duration, END holds the last frame');
  c.eq(animLength(a, 0) + ',' + animLength(a, 2), '30,10', 'animLength from a sought command');
}

/* ---- 2. Kanto (Ultra Violet): Route 1 ---- */
const grabs = [];
function crop(d, x0, y0, w, h) { const r = d.render().rgba, o = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((y0 + y) * 240 + x0 + x) * 4, q = (y * w + x) * 4; o[q] = r[s]; o[q + 1] = r[s + 1]; o[q + 2] = r[s + 2]; o[q + 3] = 255; } return o; }
function strip(name, list, w, h, z = 4) { const n = list.length, img = new Uint8Array(n * (w + 2) * h * 4).fill(255); list.forEach((p, k) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let j = 0; j < 4; j++) img[(y * n * (w + 2) + k * (w + 2) + x) * 4 + j] = p[(y * w + x) * 4 + j]; }); writePNG(path.join(shots, 'fieldfx_' + name + '.png'), n * (w + 2) * z, h * z, scaleRGBA(n * (w + 2), h, img, z).rgba); grabs.push(name); }
const diffRows = (a, b, w) => { const rows = new Set(); for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) rows.add(((i / 4) / w) | 0); return [...rows].sort((p, q) => p - q); };
/** a driver whose overworld is put at (map, x, y): the game's own tick / render, the zone's town */
function placed(G, zone, map, x, y, dir) {
  const d = makeDriver(G, 7, zone); d.newGame(); d.idle();
  const M = G.regions[zone].storyMode, S = M.state(d.c);
  d.c.ow = M.town.enter(S, { map, x, y, dir }, { area: null, fadeIn: false }); d.c.ow.events = [];
  d.tick(2);
  return d;
}
const T = (d, obj) => (d.c.ow.fx || []).filter((f) => f.obj === obj);
if (haveUv) {
  const G = await buildStoryGame(), W = G.regions[ZONE].world, m = W.map(3, 19), B = (x, y) => m.behavior[y * m.width + x];
  // the player starts on Route 1's tall grass at 13,39 (looked at: the grass strip north of Pallet)
  c.eq(B(13, 39) + ',' + B(13, 38), '2,2', 'Route 1 13,39 and 13,38 are MB_TALL_GRASS');
  const d = placed(G, ZONE, { group: 3, num: 19 }, 13, 39, 'up');
  c.eq(T(d, FLDEFFOBJ.TALL_GRASS).filter((f) => f.owner === 0xff).map((f) => f.x + ',' + f.y + ' seek ' + f.seek).join(' | '), '13,39 seek 4', 'map load: the grass round the player standing in it (sought to its last command, no rustle)');
  const before = crop(d, 104, 48, 32, 48); const keep = d.c.ow.fx; d.c.ow.fx = []; const bare = crop(d, 104, 48, 32, 48); d.c.ow.fx = keep;
  const rows = diffRows(before, bare, 32);
  c.ok(rows.length >= 3 && rows.every((r) => r >= 24 && r < 40), 'standing in grass: the ROM grass is drawn over the feet only (rows ' + rows.join(',') + ' of the 32x48 crop; the tile is rows 24-39)');
  // one step up into the next grass tile: the rustle, then the grass over the feet
  d.press('up');
  c.eq(T(d, FLDEFFOBJ.TALL_GRASS).filter((f) => f.owner === 0xff).map((f) => f.x + ',' + f.y + ':' + f.seek).join(' '), '13,39:4 13,38:0', 'the step begins: tall grass starts on the tile walked to (FLDEFF_TALL_GRASS from GroundEffect_StepOnTallGrass)');
  const seen = [], pics = [];
  for (let t = 0; t < 64; t++) {
    const v = d.view().ow, e = v.fx.find((f) => f.obj === FLDEFFOBJ.TALL_GRASS && f.y === 38 * 16 && f.x === 13 * 16);
    if (e && seen[seen.length - 1] !== e.frame) seen.push(e.frame);
    if (t % 4 === 0) pics.push(crop(d, 104, 40, 32, 56));
    d.tick();
  }
  c.eq(seen.join(','), '1,2,3,4,0', 'the grass plays the ROM animation: frames 1, 2, 3, 4, then 0');
  strip('kanto_player_step', pics, 32, 56);
  const g38 = T(d, FLDEFFOBJ.TALL_GRASS).find((f) => f.y === 38);
  c.ok(!!g38 && g38.t > 50, 'the grass stays round the player standing in it after the animation ends', J(g38));
  // the draw order: in front of the standing player, behind while on its first command
  const ord = d.view().ow, pl = ord.actors.find((a) => a.player), gv = ord.fx.find((f) => f.y === 38 * 16);
  c.ok(gv.prio === pl.prio && gv.sub < pl.sub, 'standing: the grass sorts in front of the player (subpriority ' + gv.sub + ' < ' + pl.sub + ')');
  // walk two tiles on (out of the grass strip if it ends): the grass at 13,38 goes once the player has left it
  d.step('up'); d.step('up');
  c.ok(!T(d, FLDEFFOBJ.TALL_GRASS).some((f) => f.y === 38), 'two steps later the grass at 13,38 is gone (current and previous coords both elsewhere, anim over)', J(T(d, FLDEFFOBJ.TALL_GRASS)));
  // a PERSON moved by a movement script: put Route 1's first object below a grass tile and walk it up with a ROM movement byte (FireRed 0x11
  // walk_up, then 0xfe end -- found in the ROM, not written)
  {
    const d2 = placed(G, ZONE, { group: 3, num: 19 }, 13, 39, 'up');
    const o = d2.c.ow.objs.find((q) => q.vis);
    c.ok(!!o, 'Route 1 has a person', o && o.id);
    let mv = -1; for (let i = 0x100000; i < roms.frlg.length - 1; i++) if (roms.frlg[i] === 0x11 && roms.frlg[i + 1] === 0xfe) { mv = i; break; }
    c.ok(mv > 0, 'a walk_up + end movement in the ROM at 0x' + mv.toString(16));
    o.x = 12; o.y = 40; o.fprev = [12, 40]; o.dir = 'up';                 // beside the player, below the grass tile 12,39
    c.eq(B(12, 39), 2, '12,39 is tall grass');
    o.mv = { addr: mv, i: 0, a: null, t: 0 };
    const npcPics = [];
    let started = false;
    for (let t = 0; t < 40; t++) { d2.tick(); if (T(d2, FLDEFFOBJ.TALL_GRASS).some((f) => f.owner === o.id && f.x === 12 && f.y === 39)) started = true; if (t % 3 === 0) npcPics.push(crop(d2, 88, 40, 48, 64)); }
    c.ok(started, 'a person walking into tall grass starts the ROM tall grass too');
    strip('kanto_person_step', npcPics, 48, 64);
  }
  // a ledge jump lands in the ROM dust (GROUND_EFFECT_FLAG_LAND_ON_NORMAL_GROUND -> FLDEFF_DUST)
  {
    let L = null; for (let y = 1; y < m.height - 2 && !L; y++) for (let x = 0; x < m.width && !L; x++) if (B(x, y) === 0x3b && !m.collision[(y - 1) * m.width + x] && !m.collision[(y + 1) * m.width + x] && ![2].includes(B(x, y + 1)) && B(x, y - 1) !== 0x3b) L = [x, y];
    c.ok(!!L, 'Route 1 has a south ledge', J(L));
    const d3 = placed(G, ZONE, { group: 3, num: 19 }, L[0], L[1] - 1, 'down');
    d3.press('down');
    const dust = [];
    let got = false; for (let t = 0; t < 60; t++) { d3.tick(); if (T(d3, FLDEFFOBJ.GROUND_IMPACT_DUST).length) got = true; if (t >= 28 && t % 4 === 0) dust.push(crop(d3, 96, 40, 48, 64)); }
    c.ok(got, 'the ledge landing shows the ROM dust');
    strip('kanto_ledge_dust', dust, 48, 64);
  }
} else console.log('(no Ultra Violet ROM: Kanto part skipped)');

/* ---- 3. Johto (SoulGold): Route 29 grass, Cherrygrove's sand and shallow water ---- */
{
  const G = await buildJohtoGame(), W = G.regions[JOHTO].world;
  const find = (g, n, pred) => { const mm = W.map(g, n); for (let y = 1; y < mm.height - 1; y++) for (let x = 1; x < mm.width - 1; x++) { const r = pred(mm, x, y, (a, b) => mm.behavior[b * mm.width + a], (a, b) => mm.collision[b * mm.width + a]); if (r) return r; } return null; };
  // Route 29 (0.11): a grass tile with open grass above it
  const g = find(0, 11, (mm, x, y, b, col) => (b(x, y) === 2 && b(x, y - 1) === 2 && !col(x, y) && !col(x, y - 1) ? [x, y] : null));
  c.ok(!!g, 'Route 29 has two tall grass tiles in a column', J(g));
  const d = placed(G, JOHTO, { group: 0, num: 11 }, g[0], g[1], 'up');
  d.press('up');
  const seen = [], pics = [];
  for (let t = 0; t < 64; t++) { const e = d.view().ow.fx.find((f) => f.obj === FLDEFFOBJ.TALL_GRASS && f.y === (g[1] - 1) * 16); if (e && seen[seen.length - 1] !== e.frame) seen.push(e.frame); if (t % 4 === 0) pics.push(crop(d, 104, 40, 32, 56)); d.tick(); }
  c.eq(seen.join(','), '1,2,3,4,0', 'Johto: the SoulGold tall grass plays 1, 2, 3, 4, 0');
  strip('johto_player_step', pics, 32, 56);
  // Cherrygrove (0.1): sand then a step off it leaves footprints that flicker out
  const s = find(0, 1, (mm, x, y, b, col) => (b(x, y) === 0x21 && !col(x, y) && !col(x + 1, y) && b(x + 1, y) !== 0x10 && (mm.elevation[y * mm.width + x] === mm.elevation[y * mm.width + x + 1]) ? [x, y] : null));
  c.ok(!!s, 'Cherrygrove has sand', J(s));
  const d2 = placed(G, JOHTO, { group: 0, num: 1 }, s[0], s[1], 'right');
  d2.press('right'); d2.tick();
  const fp = T(d2, FLDEFFOBJ.SAND_FOOTPRINTS);
  c.eq(fp.map((f) => f.x + ',' + f.y + ' anim ' + f.anim).join(' '), s[0] + ',' + s[1] + ' anim 4', 'stepping off sand east leaves the ROM footprints (anim DIR_EAST) on the tile left');
  const fpics = []; let shown = 0;
  for (let t = 0; t < 64; t++) { if (d2.view().ow.fx.some((f) => f.obj === FLDEFFOBJ.SAND_FOOTPRINTS)) shown++; if (t % 6 === 0) fpics.push(crop(d2, 80, 48, 64, 48)); d2.tick(); }
  c.ok(!T(d2, FLDEFFOBJ.SAND_FOOTPRINTS).length && shown >= 46 && shown <= 52, 'the footprints show 40 frames, flicker 16, then go (' + shown + ' frames drawn)');
  strip('johto_footprints', fpics, 64, 48);
  // shallow flowing water (MB_SHALLOW_WATER 0x17): two steps in it start the feet splashing; it stops on leaving
  const w = find(0, 1, (mm, x, y, b, col) => (b(x, y) === 0x17 && b(x + 1, y) === 0x17 && b(x + 2, y) === 0x17 && !col(x, y) && !col(x + 1, y) && !col(x + 2, y) ? [x, y] : null));
  c.ok(!!w, 'Cherrygrove has three shallow-water tiles in a row', J(w));
  if (w) {
    const d3 = placed(G, JOHTO, { group: 0, num: 1 }, w[0], w[1], 'right');
    d3.step('right');
    const fl = d3.c.ow.fx.filter((f) => f.flow);
    c.eq(fl.length, 1, 'two steps in shallow water: the feet splash (FLDEFF_FEET_IN_FLOWING_WATER)');
    const wp = []; for (let t = 0; t < 48; t++) { if (t % 4 === 0) wp.push(crop(d3, 96, 40, 48, 64)); d3.tick(); }
    strip('johto_shallow_water', wp, 48, 64);
  }
}
console.log('screenshots: ' + shots + ' (' + grabs.join(', ') + ')');
c.finish();
