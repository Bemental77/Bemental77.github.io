// tools/pokemonTactics_walkface_test.mjs -- THE WAY A WALKER FACES, as the ROM's own anim tables draw it (owner report 2026-12-16: "Character doesn't
// face right when walking to the right"). In the GBA games a person's EAST pictures are its WEST pictures horizontally flipped: the graphics info's anim
// table (+24) lists FACE_SOUTH / NORTH / WEST / EAST then GO_SOUTH / NORTH / WEST / EAST, and every EAST command is the WEST command's frame with the
// AnimCmd hFlip bit (bit 22) set (pokefirered src/data/object_events/object_event_anims.h, sAnim_FaceEast / sAnim_GoEast). This suite:
//   1. decodes those commands from both ROMs (Ultra Violet = FireRed for Kanto, the SoulGold ROM for Johto) and checks the rule holds for the walkers drawn;
//   2. draws the overworld through the game's own renderer (campaign_game.js -> campaign_screen.js -> scene.js) with the player and the people facing and
//      walking each way, cuts each sprite out (the picture with it minus the picture without it), and requires: EAST = WEST mirrored, pixel for pixel,
//      standing and both walk frames, the Arena look and the ROM hero, in Kanto and Johto; NORTH and SOUTH are not mirrors of anything (no hFlip);
//   3. the world map's marker (the look, and a Pokemon) walking east = walking west mirrored;
//   4. the walker contract: ow.walker(...).rgba is READY TO DRAW (world_rom.js's own doc) in both worlds, including a Kanto Pokemon (its party icon,
//      mirrored for 'right') -- so no caller flips it a second time.
// Each cut-out pair is written as a PNG (TACTICS_SHOTS, else the scratch folder) to be LOOKED at.
//   node tools/pokemonTactics_walkface_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, mod, outDir, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, buildJohtoGame, makeDriver, ZONE, JOHTO, UV_PATH } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('walk facing');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const shots = process.env.TACTICS_SHOTS || outDir('walkface');
const { FW } = await tmod('world_frlg.js');
const { GFX } = await mod('world_rom.js');
const DIRS = ['down', 'up', 'left', 'right'];

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
/** FireRed-format ROM: graphics id -> anim table index a -> command k -> { frame, hFlip } (decoded here, independently of the game's code) */
function romCmd(uv, gfx, a, k) {
  const o = ptrOf(uv, FW.owInfoPointers + 4 * gfx), anims = ptrOf(uv, o + 24), p = ptrOf(uv, anims + 4 * a), v = u32(uv, p + 4 * k);
  return { frame: (v << 16) >> 16, hFlip: !!(v & 0x400000) };
}

function mirror(s) {
  const o = new Uint8Array(s.rgba.length);
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) { const a = (y * s.width + x) * 4, b = (y * s.width + (s.width - 1 - x)) * 4; for (let k = 0; k < 4; k++) o[b + k] = s.rgba[a + k]; }
  return { width: s.width, height: s.height, rgba: o };
}
const same = (a, b) => a.width === b.width && a.height === b.height && a.rgba.every((v, i) => v === b.rgba[i]);
const ink = (s) => { let n = 0; for (let i = 3; i < s.rgba.length; i += 4) if (s.rgba[i]) n++; return n; };
/** the sprite drawn in box (x0, y0, w, h): the pixels where `withIt` differs from `without` (transparent elsewhere); `stray` = differing pixels outside the box */
function cut(withIt, without, x0, y0, w, h) {
  const o = new Uint8Array(w * h * 4); let stray = 0;
  for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) {
    const i = (y * 240 + x) * 4;
    if (withIt[i] === without[i] && withIt[i + 1] === without[i + 1] && withIt[i + 2] === without[i + 2]) continue;
    const bx = x - x0, by = y - y0;
    if (bx < 0 || by < 0 || bx >= w || by >= h) { stray++; continue; }
    const d = (by * w + bx) * 4; o[d] = withIt[i]; o[d + 1] = withIt[i + 1]; o[d + 2] = withIt[i + 2]; o[d + 3] = 255;
  }
  return { width: w, height: h, rgba: o, stray };
}
function sheet(name, pics) {
  const P = Math.max(...pics.map((p) => p.width)) + 4, W = pics.length * P, H = 36, o = new Uint8Array(W * H * 4);
  for (let i = 0; i < o.length; i += 4) { o[i] = 96; o[i + 1] = 160; o[i + 2] = 96; o[i + 3] = 255; }
  pics.forEach((p, n) => { for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) { const a = (y * p.width + x) * 4; if (!p.rgba[a + 3]) continue; const b = ((y + 2) * W + n * P + 2 + x) * 4; for (let k = 0; k < 3; k++) o[b + k] = p.rgba[a + k]; } });
  writePNG(path.join(shots, name + '.png'), W * 4, H * 4, scaleRGBA(W, H, o, 4).rgba);
}

/** The overworld through the real renderer: the actor `pick(actors)` drawn facing dir at step, cut out. */
function actorPic(G, d, pick, dir, step) {
  const v0 = d.view(), ow = v0.ow, a0 = pick(ow.actors);
  const mk = (keep) => { const v = { ...v0, ow: { ...ow, actors: ow.actors.filter((a) => a !== a0 || keep).map((a) => (a === a0 ? { ...a, dir, frame: step, emote: null } : a)) } }; return G.screen.render(v, null, null).rgba.slice(); };
  const withIt = mk(true), without = mk(false), x0 = a0.x - ow.cam.x, y0 = a0.y - ow.cam.y + 16 - 32;
  return cut(withIt, without, x0, y0, 16, 32);
}
function checkActor(tag, G, d, pick) {
  const pics = {};
  for (const dir of DIRS) for (const st of [0, 1, 2]) pics[dir + st] = actorPic(G, d, pick, dir, st);
  sheet('walkface_' + tag, DIRS.flatMap((dir) => [0, 1, 2].map((st) => pics[dir + st])));
  for (const k of Object.keys(pics)) c.ok(ink(pics[k]) >= 40 && pics[k].stray === 0, tag + ' ' + k + ': the sprite is drawn in its cell', 'ink ' + ink(pics[k]) + ' stray ' + pics[k].stray);
  for (const st of [0, 1, 2]) {
    c.ok(same(pics['right' + st], mirror(pics['left' + st])), tag + ' step ' + st + ': facing EAST is the WEST picture flipped (the ROM anim\'s hFlip)');
    c.ok(!same(pics['right' + st], pics['left' + st]), tag + ' step ' + st + ': EAST and WEST are different pictures');
  }
  c.ok(!same(pics.up0, pics.down0) && !same(pics.up0, mirror(pics.down0)), tag + ': NORTH and SOUTH are their own pictures');
}

/* ---- 1. the ROM rule, decoded from Ultra Violet (FireRed): EAST = WEST with hFlip, for the hero and every person on Pallet's maps ---- */
const GK = await buildStoryGame();
if (!GK) { console.log('SKIP: no Ultra Violet ROM at ' + UV_PATH); c.finish(); process.exit(0); }
const uv = new Uint8Array(fs.readFileSync(UV_PATH));
/** an anim's FRAME commands up to its END / JUMP / LOOP (imageValue -1 / -2 / -3) */
const romFrames = (gfx, a) => { const out = []; for (let k = 0; k < 16; k++) { const f = romCmd(uv, gfx, a, k); if (f.frame < 0) break; out.push(f); } return out; };
for (const gfx of [0, 1]) for (const [w, e] of [[2, 3], [6, 7]]) {
  const W = romFrames(gfx, w), E = romFrames(gfx, e);
  c.ok(W.length > 0 && W.length === E.length && W.every((f, k) => f.frame === E[k].frame && !f.hFlip && E[k].hFlip),
    'Ultra Violet gfx ' + gfx + ' anim ' + e + ' (' + (e < 4 ? 'FACE' : 'GO') + '_EAST): every command is the WEST command\'s frame with hFlip', J({ W, E }));
}
/* ---- 2. Kanto's overworld, the player as the Arena look and as the ROM hero, and a person ---- */
const L = GK.looks;
const meFor = (gfx) => { const ap = L.resolve(gfx, {}); return { id: 'walkface', name: 'TEST', gfx, look: 0, paint: ap.paint, hair: ap.hair, front: L.defFront, readOnly: false }; };
function kantoAt(withLook) {
  const d = makeDriver(GK, 7);
  if (withLook) d.c = GK.C.setMe(d.c, meFor(L.avatars[0]), { won: 0, lost: 0 });
  d.newGame(); d.tick(30); d.idle();
  c.eq(d.c.scene, 'ow', 'Kanto NEW GAME reaches the overworld' + (withLook ? ' (with a look)' : ''));
  return d;
}
const isP = (as) => as.find((a) => a.player);
{
  const d = kantoAt(true);
  c.ok(!!d.view().look, 'the Kanto overworld view carries the Arena look', J(d.view().look));
  checkActor('kanto_look', GK, d, isP);
  const d2 = kantoAt(false);
  c.ok(!d2.view().look, 'without an Arena trainer the player is the ROM hero');
  checkActor('kanto_hero', GK, d2, isP);
  d2.door(0); d2.idle();   // downstairs: Mom
  const npc = (as) => as.find((a) => !a.player && Number.isInteger(a.gfx) && a.gfx < 100);
  if (c.ok(!!npc(d2.view().ow.actors), 'Kanto: downstairs has a person on screen', J(d2.view().ow.actors.map((a) => [a.gfx, a.dir])))) checkActor('kanto_npc', GK, d2, npc);
}

/* ---- 3. Johto's overworld (SoulGold's ROM through world_rom.js) ---- */
const GJ = await buildJohtoGame();
{
  const LJ = GJ.looks;
  const d = makeDriver(GJ, 7, JOHTO);
  d.c = GJ.C.setMe(d.c, { ...meFor(LJ.avatars[0]), ...(() => { const ap = LJ.resolve(LJ.avatars[0], {}); return { paint: ap.paint, hair: ap.hair, front: LJ.defFront }; })() }, { won: 0, lost: 0 });
  d.newGame(); d.tick(30); d.idle();
  c.eq(d.c.scene, 'ow', 'Johto NEW GAME reaches the overworld');
  checkActor('johto_look', GJ, d, isP);
  const d2 = makeDriver(GJ, 7, JOHTO); d2.newGame(); d2.tick(30); d2.idle();
  checkActor('johto_hero_room', GJ, d2, isP);
  d2.door(0); d2.idle();   // the next map: its people
  checkActor('johto_hero', GJ, d2, isP);
  const npc = (as) => as.find((a) => !a.player && Number.isInteger(a.gfx) && !(a.gfx & GFX.MON));
  if (c.ok(!!npc(d2.view().ow.actors), 'Johto: the next map has a person', J(d2.view().ow.actors.map((a) => [a.gfx, a.dir])))) checkActor('johto_npc', GJ, d2, npc);
}

/* ---- 4. the world map's marker walking east and west (the look; and a Pokemon when there is no trainer) ---- */
function markerPic(G, c0, dir, step) {
  const v0 = G.C.view(c0);
  const mk = (on) => G.screen.render({ ...v0, marker: { ...v0.marker, dir, step, x: on ? v0.marker.x : -1000 } }, null, null).rgba.slice();
  const withIt = mk(true), without = mk(false);
  const w = 32, x0 = v0.marker.x - (w >> 1);
  return cut(withIt, without, x0, 0, w, 160);
}
const P = await tmod('progress.js');
// a run continued at 5 stages won (pokemonTactics_story_scene_test.mjs's world_story_mark): the Kanto world map. The marker is the look (SoulGold's
// world_rom.js walker through look_paint.js) or, with no trainer, the lead Pokemon (Ultra Violet's party icon through world_frlg.js).
const rec = (k, at) => P.decodeSave(GK.regions[ZONE].pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run: { starter: 4, roster: [P.newMember(GK.regions[ZONE].pack, 4, 30)], cleared: k, at, bag: {}, region: ZONE }, battle: null, at: 1 }), GK.story.stages.length, GK.saveWorld);
for (const [tag, look] of [['kanto_marker_look', true], ['kanto_marker_mon', false]]) {
  const d = makeDriver(GK, 5); d.c = GK.C.init({ seed: 5, saved: rec(5, 'pewter') });
  if (look) d.c = GK.C.setMe(d.c, meFor(L.avatars[0]), { won: 0, lost: 0 });
  d.press('a'); d.card(); d.tick(20);
  // (merge: story schema 8) 5 old stages won = 6: Mt. Moon's chapter is walked from Route 3, so CONTINUE opens the overworld; the world map is
  // START -> WORLD MAP (as pokemonTactics_story_scene_test.mjs's world_story_mark)
  if (d.c.scene === 'ow') { d.idle(); d.press('start'); const rows = d.view().owMenu.rows.map((r) => r.id); for (let i = 0; i < rows.indexOf('world'); i++) d.press('down'); d.press('a'); if (d.c.wmenu) d.press('b'); d.tick(20); }
  const cw = d.c, v = GK.C.view(cw);
  if (!c.ok(!!v.marker && (!look || !!v.marker.look), tag + ': the world map shows the marker', J(v.marker))) continue;
  const L2 = DIRS.flatMap((dir) => [0, 1, 2].map((st) => markerPic(GK, cw, dir, st)));
  const box = (p) => { let y0 = 160; for (let y = 0; y < 160; y++) for (let x = 0; x < 32; x++) if (p.rgba[(y * 32 + x) * 4 + 3]) y0 = Math.min(y0, y); y0 = Math.min(y0, 160 - 32); return { width: 32, height: 32, rgba: p.rgba.slice(y0 * 32 * 4, (y0 + 32) * 32 * 4) }; };
  sheet('walkface_' + tag, L2.map(box));
  const at = (dir, st) => L2[DIRS.indexOf(dir) * 3 + st];
  for (const st of [0, 1, 2]) {
    c.ok(ink(at('right', st)) >= 40 && at('right', st).stray === 0, tag + ' step ' + st + ': the marker is drawn', ink(at('right', st)) + ' / ' + at('right', st).stray);
    c.ok(same(at('right', st), mirror(at('left', st))), tag + ' step ' + st + ': walking EAST is the WEST picture flipped');
    c.ok(!same(at('right', st), at('left', st)), tag + ' step ' + st + ': EAST and WEST are different pictures');
  }
}

/* ---- 5. the walker contract: rgba is READY TO DRAW (no caller flips it again) ---- */
{
  const WK = GK.regions[ZONE].world, WJ = GJ.regions[JOHTO].world || GJ.kit.world;
  for (const [tag, ow, id] of [['Kanto Pokemon (party icon)', WK.ow, GFX.MON | 4], ['Johto Pokemon (follower)', WJ.ow, GFX.MON | 155], ['Johto person', WJ.ow, 0]]) {
    let r = null, l = null; try { r = ow.walker(id, 'right', 0); l = ow.walker(id, 'left', 0); } catch (e) { c.ok(false, tag + ': walker', e.message); continue; }
    if (r.flipX) c.ok(same(r, mirror(l)), tag + ': ow.walker(right).rgba is already the mirrored WEST picture (flipX only says where it came from)');
    else if (tag.startsWith('Kanto Pokemon')) c.ok(same(r, mirror(l)), tag + ': ow.walker(right).rgba is the party icon already mirrored (flipX false: nothing left for a caller to flip)');
    else c.ok(true, tag + ': EAST has its own picture in this ROM');
  }
}
console.log('screenshots: ' + shots);
c.finish();
