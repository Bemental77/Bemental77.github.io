// tools/pokemonTactics_screen_test.mjs -- the pokemonTactics PICTURE: key frames of a whole scripted game, drawn in Node from the ROM, pinned by hash.
//
//   node tools/pokemonTactics_screen_test.mjs            check the frames against pokemonTactics/screen.golden.json
//   node tools/pokemonTactics_screen_test.mjs --update   rewrite the golden (FNV-1a 32 hashes of the RGBA: no pixels are written into the repo)
//
// The game is played by the scripted player (tools/pokemonTactics_play.mjs) on a fixed seed, through the same model (pokemonTactics/js/model.js) and
// renderer (screen.js) the page runs. The FIRST frame of each named moment is hashed: title, the stage's opening message, the phase banners, the free
// cursor with the unit window, a foe's range, the map menu, the reach (blink on and off), the walk, the action menu, the move list, the target cycle,
// the forecast, the bump with the ROM "!", the exchange window with a ROM battle message, the HP drain, a faint, the enemy phase's walk, the result.
// Checks: every named moment is reached; each frame equals its golden hash; the renderer is a pure function of the view (same view twice, and the view
// after a JSON round trip, give the same pixels); every frame is opaque and not flat; a ONE-BIT CONTROL: a frame with one bit flipped does not match its
// golden (the hash would see a one-bit change). Contact sheets (PNG) go to TACTICS_OUT/screen for a person to look at; they are never committed.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, outDir, fnv, root, J } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const UPDATE = process.argv.includes('--update');
const SEED = 1;
const GOLDEN = tfile('screen.golden.json');
const c = makeCounter('pokemonTactics screen');

const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const textManifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
const { buildGame } = await tmod('game.js');
const g = buildGame({ rom, manifest, textManifest });
const T = g.tactics;

/** The named moments, in the order a game reaches them; the first frame that matches each is the one hashed. */
function moment(m, v) {
  if (v.scene === 'title') return 'title';
  if (v.scene === 'result') return 'result-' + (v.result.winner === 0 ? 'win' : 'lose');
  if (v.clear) return v.clear.t >= 24 ? 'clear-' + (v.clear.winner === 0 ? 'win' : 'lose') : null;       // (tfix-4) the VICTORY banner over the map
  if (v.banner) return 'banner-' + (v.banner.side === 0 ? 'player' : 'enemy');
  if (m.cur && m.cur.k === 'sendout') return m.cur.t >= 6 ? 'sendout' : null;                             // (tfix-4) units coming out of their balls
  // (tfix-4) a typed message is hashed once its letters are all out (its first frames are the letters arriving)
  if (v.msg && v.msgFull && v.msg.join('') !== v.msgFull.join('')) return v.msg.join('').length >= 4 && !frames['typing'] ? 'typing' : null;
  if (v.units.some((u) => u.emote)) return 'bump-emote';
  if (v.units.some((u) => u.pop && u.pop.dy >= 4)) return v.units.some((u) => u.pop && u.pop.kind === 'miss') ? 'miss-pop' : 'hit-pop';    // (tfix-4) the number / MISS
  if (m.cur && m.cur.k === 'faint') return m.cur.t >= 8 && m.shown[m.cur.unit].sink > 4 ? 'faint' : null;
  if (m.cur && m.cur.k === 'drain') return m.cur.st && m.shown[m.cur.unit].hp < (m.cur.from + m.cur.to) / 2 ? 'drain' : null;
  if (v.msg && v.duel) return 'exchange-message';
  if (v.msg) return 'stage-message';
  if (m.cur && m.cur.k === 'walk' && m.cur.t > 3) return m.sim.phase === 1 ? 'walk-enemy' : 'walk';
  if (v.mode === 'busy') return null;
  if (v.mode === 'select') return v.overlay && v.overlay.on ? 'reach-on' : 'reach-off';
  if (v.mode === 'target') return 'target';
  if (v.mode === 'forecast') return 'forecast';
  if (v.mode === 'free') return 'free';
  return v.mode;          // action, moves, mapmenu, peek
}
const NAMES = ['title', 'stage-message', 'typing', 'sendout', 'banner-player', 'free', 'peek', 'mapmenu', 'reach-on', 'reach-off', 'walk', 'action', 'moves', 'target', 'forecast',
  'bump-emote', 'hit-pop', 'exchange-message', 'drain', 'faint', 'banner-enemy', 'walk-enemy', 'clear-win', 'result-win'];

const frames = {}, views = {};
const p = makePlayer(g);
let m = T.init(SEED), detour = false;
const take = () => { const v = T.view(m), k = moment(m, v); if (k && !frames[k]) { frames[k] = g.screen.render(v).rgba; views[k] = v; } };
for (let guard = 0; guard < 300000; guard++) {
  take();
  const v = T.view(m);
  // a detour on turn 1 that a winning script never needs: look at a foe's range, then open and close the map menu (both by keys)
  if (!detour && v.mode === 'free' && m.sim.turn === 1 && m.sim.phase === 0 && !T.busy(m)) {
    detour = true;
    const foe = m.sim.units.find((u) => u.side === 1), W = m.sim.terrain.w;
    const walkTo = (cell) => { for (let i = 0; i < 64 && m.cursor !== cell; i++) { const cx = m.cursor % W, cy = (m.cursor / W) | 0, gx = cell % W, gy = (cell / W) | 0; m = T.press(m, cx < gx ? 'right' : cx > gx ? 'left' : cy < gy ? 'down' : 'up').model; } };
    const home = m.cursor;
    walkTo(foe.cell); for (let i = 0; i < 90; i++) m = T.tick(m).model;
    m = T.press(m, 'a').model; for (let i = 0; i < 40 && !(T.view(m).overlay || {}).on; i++) m = T.tick(m).model; take(); m = T.press(m, 'b').model;
    m = T.press(m, 'start').model; take(); m = T.press(m, 'b').model;
    walkTo(home); for (let i = 0; i < 90; i++) m = T.tick(m).model;
    continue;
  }
  const k = p.next(m);
  if (k === null) break;
  m = k === 'tick' ? T.tick(m).model : T.press(m, k).model;
}
take();

// every moment reached
for (const n of NAMES) c.ok(!!frames[n], 'moment reached: ' + n);
c.eq(m.result && m.result.winner, 0, 'the scripted game on seed ' + SEED + ' is won');

// the renderer is pure: the same view twice, and the view after a JSON round trip, give the same pixels; frames are opaque and not flat
for (const n of Object.keys(frames)) {
  const a = fnv(g.screen.render(views[n]).rgba), b = fnv(g.screen.render(JSON.parse(JSON.stringify(views[n]))).rgba);
  c.ok(a === fnv(frames[n]) && b === a, 'render is a pure function of the view: ' + n, a + ' ' + b + ' ' + fnv(frames[n]));
  let opaque = true; const colours = new Set();
  for (let i = 0; i < frames[n].length; i += 4) { if (frames[n][i + 3] !== 255) opaque = false; if (colours.size < 40) colours.add(frames[n][i] << 16 | frames[n][i + 1] << 8 | frames[n][i + 2]); }
  c.ok(opaque && colours.size >= 16, 'frame is opaque and has at least 16 colours: ' + n, 'opaque ' + opaque + ' colours ' + colours.size);
}

// EVERY PIXEL IS A GBA COLOUR: the ROM's colours are 15-bit (5 bits a channel, expanded by gfxcodec.js as (c<<3)|(c>>2)), and the overlay / acted-unit
// darkening is the hardware's own BLDY on those 5-bit values (screen.js bldy). So every 8-bit channel of every frame must be such an expansion; a
// computed colour (a blend done in 8-bit space, a hand-picked tint) almost never is. Control: one channel set to 0x81 (not an expansion) is caught.
const gbaByte = (v) => v === (((v >> 3) << 3) | (v >> 5));
const offGba = (rgba) => { let n = 0; for (let i = 0; i < rgba.length; i++) if ((i & 3) !== 3 && !gbaByte(rgba[i])) n++; return n; };
for (const n of Object.keys(frames)) c.eq(offGba(frames[n]), 0, 'every pixel is a 15-bit GBA colour (ROM colours, BLDY for the overlay): ' + n);
{ const n0 = Object.keys(frames)[0], copy = Uint8Array.from(frames[n0]); copy[(240 * 80 + 120) * 4] = 0x81; c.ok(offGba(copy) === 1, 'control: one 8-bit-only channel value is caught (' + n0 + ')'); }
{ const { bldy } = await tmod('screen.js'); let bad = 0; for (let c5 = 0; c5 < 32; c5++) for (let evy = 0; evy <= 16; evy++) { const o = bldy((c5 << 3) | (c5 >> 2), evy); if (!gbaByte(o) || (o >> 3) !== c5 - ((c5 * evy) >> 4)) bad++; } c.eq(bad, 0, 'bldy() is the GBA brightness decrease on the 5-bit value for every level 0..31 and EVY 0..16'); }
// the overlay layers of the reach: a steady reach and a blinking attack ring, both non-empty
c.ok(views['reach-on'] && views['reach-on'].overlay.layers.length === 2 && views['reach-on'].overlay.layers.every((L) => L.cells.length > 0) && views['reach-on'].overlay.layers[0].on && views['reach-off'] && views['reach-off'].overlay.layers[0].on && !views['reach-off'].overlay.layers[1].on,
  'reach overlay: the reach is steady (on in both frames) and the attack ring around it blinks', J(views['reach-on'] && views['reach-on'].overlay.layers.map((L) => [L.shade, L.cells.length, L.on])));
c.ok(views.peek && views.peek.overlay.layers[1].cells.length > 0, "a foe's peek shows its attack ring as well as its stops", J(views.peek && views.peek.overlay.layers.map((L) => [L.shade, L.cells.length])));

// contact sheets for a person (scratch output, never committed)
const dir = outDir('screen');
for (const n of Object.keys(frames)) writePNG(path.join(dir, n + '.png'), 480, 320, scaleRGBA(240, 160, frames[n], 2).rgba);
console.log('contact sheets: ' + dir);

// the golden
const hashes = Object.fromEntries(NAMES.filter((n) => frames[n]).map((n) => [n, fnv(frames[n])]));
if (UPDATE) {
  fs.writeFileSync(GOLDEN, JSON.stringify({ schema: 1, seed: SEED, note: 'FNV-1a 32 of the 240x160 RGBA of each named moment (tools/pokemonTactics_screen_test.mjs). Hashes only: no pixels.', frames: hashes }, null, 2) + '\n');
  console.log('golden written: ' + GOLDEN);
}
const golden = fs.existsSync(GOLDEN) ? JSON.parse(fs.readFileSync(GOLDEN, 'utf8')) : null;
c.ok(!!golden, 'golden exists (run with --update once)');
if (golden) {
  c.eq(golden.seed, SEED, 'golden seed');
  for (const n of NAMES) c.eq(hashes[n], golden.frames[n], 'frame equals golden: ' + n);
  // ONE-BIT CONTROL: flip the lowest bit of one byte of a frame; its hash must no longer match the golden
  for (const n of ['title', 'forecast', 'exchange-message']) {
    if (!frames[n]) continue;
    const copy = Uint8Array.from(frames[n]); copy[(240 * 80 + 120) * 4 + 1] ^= 1;
    c.ok(fnv(copy) !== golden.frames[n], 'one-bit control: a frame with one bit flipped does not match the golden: ' + n);
  }
}
c.finish();
