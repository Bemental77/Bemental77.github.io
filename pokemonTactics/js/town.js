// pokemonTactics/js/town.js -- THE OVERWORLD OF A STORY CHAPTER: the ROM's own maps walked tile by tile, their people, signs, step triggers and map
// scripts run by the ROM's own event scripts (script_vm.js). A cut-scene is the same thing with the player's input locked: the script moves the
// actors (applymovement), prints the ROM's lines, fades, warps; a town is free roam until a ROM trigger fires. FFT's town / FE's village, played by
// the cartridge's own scripts.
//
//   const T = createTown(env);
//   const ow = T.enter(S, { map: { group, num }, x, y, dir }, { area })   // S = the zone's story state (vars, flags, seen, log): the save's
//   T.press(ow, S, action) -> events   T.tick(ow, S, held) -> events     // mutate ow / S in place (the campaign hands in its own clones)
//   T.battleDone(ow, S, result)        // 'won' | 'lost' | 'beaten' | 'refuse' : the script waiting on its trainerbattle goes on
//   T.view(ow, S) -> what scene.js draws
//   T.runHeadless(ow, S, addr, ctx, answer) -> { stop: null | 'choice' | 'battle' | 'warp' | 'stop', wait }   (skip, the migration, the tests)
//   events: { type: 'script', addr, trig } | { type: 'battle', tb, at, obj } | { type: 'sight', obj, trainer, dist, dir, song } | { type: 'sighted', obj, trainer } | { type: 'givemon', species, level } | { type: 'audio', kind, id }
//           | { type: 'map', map } | { type: 'bump', why, to ([playtest:edge] why 'area': the map off the chapter it leads to), choice } | { type: 'menu' } | { type: 'chronicle' } | { type: 'special', id, meaning } | { type: 'heal' }
//
// env = { rom, ops (story_contract.js OpsTable), world (world_frlg.js / world_rom.js shape: map(g, n)), names() -> { player, rival },
//         hooks: { givemon(species, level, item) -> u16, item(op, id, n) -> u16, special(meaning, id) -> u16, party() -> n, name(kind, id) -> text,
//                  money(op, n) / coins(op, n) ('check' | 'add' | 'remove': (corner) the script's money and the COIN CASE's coins) },
//                  canSpot(tb, obj) -> bool (may this trainer spot the player now; absent = no trainer sight), encounterMusic(trainerId) -> ROM song id,
//                  mins() -> the clock in minutes (berry.js: the berry trees grow by it), roster() -> [{ species, level, label }] and
//                  trade(slot, trade) (trade.js: the in-game trades), slots(machine) -> truthy when the story plays the slot machine (slots.js) },
//         beats: { match(map, trig, addr) -> [beatId] } }
//
// THE RULES ARE THE GAME'S where they matter to the story (pokefirered src/field_control_avatar.c, event_object_movement.c, fieldmap.c):
//   - a coord event fires on the step that ends on it, when its var holds its value (var 0: at once) and its elevation is the player's (or 0);
//   - the ON_FRAME table (map-script type 2) is checked whenever nothing runs: the first entry whose var holds its value runs;
//   - on a map change: temp vars 0x4000-0x400F and temp flags 0x01-0x1F are cleared, then ON_TRANSITION (3) and ON_LOAD (1) run at once, then the first
//     matching ON_WARP_INTO (4) entry, then ON_RESUME (5);
//   - an object is on the map unless its flag is set; removeobject sets the flag, addobject shows it whatever the flag (TrySpawnObjectEvent), and an
//     object whose flag is cleared while it is gone comes back at its (setobjectxyperm) position (the game spawns it as the camera reaches it);
//   - A talks to the object faced (across a counter, metatile behaviour MB_COUNTER, to the one behind it), else reads the sign faced;
//   - warps: stepping onto a warp tile, or pressing against the edge / a wall while standing on one; map connections at the map's edge;
//   - collision: the map's collision bit, objects, water, elevations (0 and 15 meet every height), ledges jumped in their own direction.
//   - GROUND FIELD EFFECTS (field_fx.js; pokefirered event_object_movement.c DoGroundEffects_*): every object -- the player, a person, a trainer --
//     that begins a step onto tall grass starts the ROM's tall grass (it rustles, then covers the lower half of the walker until it walks on), long
//     grass the same; leaving sand leaves the ROM's footprints (they wait 40 frames, flicker 16, go); a step that ends on a puddle / pond ripples,
//     two puddle steps splash, two shallow-water steps keep the feet splashing; a jump lands in the grass burst / a splash / the dust. Map load
//     shows the grass already round everyone standing in it. ow.fx is presentation only: never saved, never read by a rule.
//   - TRAINERS WHO SPOT YOU (pokefirered src/trainer_see.c, the same in pokeemerald): whenever the player has control (before the ON_FRAME table),
//     every object of trainer type NORMAL (1, sees along its facing) or BURIED (3, all four ways; SEE_ALL_DIRECTIONS 2 is NOT checked by
//     CheckForTrainersWantingBattle) whose script starts with a trainerbattle not yet won looks along its line up to its sight range
//     (the template's trainerRange); every tile from its own up to the one before the player must be free of collision, elevation mismatch
//     and other objects, and the player's tile must hold the player at a compatible elevation (CheckPathBetweenTrainerAndPlayer). It then plays
//     its encounter music, shows the "!" (60 frames: the emoticon's 4 + 4 + 52 frame animation), walks up to the player (approach - 1 tiles,
//     16 frames each), the player turns to face it (Emerald engine only: pokefirered leaves that line commented out in
//     TrainerSeeFunc_PrepareToEngage), and its own script runs as if it had been talked to (its trainerbattle hands the battle off: story_mode.js).
//     FireRed only: a trainer facing south that is more than 2 tiles away is shown by scrolling the camera up to it and back (8 frames a tile).
//     No sound plays with the "!" in either ROM (FieldEffectStart(FLDEFF_EXCLAMATION_MARK_ICON) only); the encounter music is the cue.
// SITE CHOICES (RULES.md "Story"): free roam is limited to the chapter's maps (a step off them does nothing); B held in free roam runs (FireRed's
// running shoes come later in the ROM's own story). [ow-wild] A completed step reports { type: 'stepped' } (the story mode rolls the ROM's wild
// encounter on it: wild_ow.js); the story's free roam was without wild Pokemon before that.
// Trainer sight is on only when the host says so (hooks.canSpot(tb): the story decides which trainers may battle now); a trainer battle that
// ends without a win (lost, refused) leaves that trainer CALM until the map is loaded again, so it does not spot the player again where
// they stand (the ROM whites the player out to a Center instead). Directionally impassable metatiles are not modelled in the sight line.
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module: no DOM, no clock, no storage.

import { trophyGive, GIVEN } from './trophy.js';   // (trophy)
import { createVm, newRec, varGet, varRaw, varSet, flagGet, flagSet, VAR } from './script_vm.js';
import { textScreens, screenLen, FAST, TEXT_RATE } from './scene_screen.js';
import { FLDEFFOBJ, fxTemplate, animAt, animLength, behaviours, subOf, ELEV_PRIO } from './field_fx.js';
import { newBerryState, advance as berryGrow, treeOf, treeData, plant, mulch, water, clear, itemOfBerry, berryOfItem, itemNameAt, STAGE } from './berry.js';   // (berry)
import { tradeAt } from './trade.js';   // (trade)
import { judge, showId, prizeTable } from './contest.js';   // (contest)
import { demoStart, demoFrame, demoPress, demoOver, demoBall, DEMO_STEPS } from './catch_demo.js';   // [teach] the ROM's catching demonstration

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const s32 = (b, o) => u32(b, o) | 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
const addrOf = (p) => (p >= 0x08000000 ? p - 0x08000000 : -1);

export const DIRS = Object.freeze(['down', 'up', 'left', 'right']);
export const DIR_CODE = Object.freeze({ down: 1, up: 2, left: 3, right: 4 });       // the game's DIR_SOUTH 1, DIR_NORTH 2, DIR_WEST 3, DIR_EAST 4
const CODE_DIR = [null, 'down', 'up', 'left', 'right'];
const DXY = Object.freeze({ down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] });
const OPP = Object.freeze({ down: 'up', up: 'down', left: 'right', right: 'left' });
/** [teach] the demonstration's picture window (site choice: the ROM picture window's 64x64, up-left of the player so neither covers the other) */
export const DEMO_WIN = Object.freeze({ x: 24, y: 16, w: 64, h: 64 });
export const PLAYER = 0xff, CAMERA = 0x7f;
export const WALK_FRAMES = 16, RUN_FRAMES = 8, FADE_STEPS = 16;
export const LOG_MAX = 200;

/* ---- the map header's tables (the same in FireRed and Emerald) ---- */
export function mapHeader(rom, ops, g, n) { const arr = ptrOf(rom, ops.mapGroups + 4 * g); return arr < 0 ? -1 : ptrOf(rom, arr + 4 * n); }
/** The map-scripts table: [{ type, script }] for types 1, 3, 5, 6, 7; [{ type, table: [{ var, value, script }] }] for types 2 and 4. */
export function mapScripts(rom, ops, g, n) {
  const h = mapHeader(rom, ops, g, n), out = [];
  const s = h < 0 ? -1 : ptrOf(rom, h + ops.mapScriptsAt);
  if (s < 0) return out;
  for (let o = s; rom[o] !== 0 && out.length < 16; o += 5) {
    const type = rom[o], p = ptrOf(rom, o + 1);
    if (type === 2 || type === 4) {
      const table = [];
      for (let t = p; t >= 0 && u16(rom, t) !== 0 && table.length < 32; t += 8) table.push({ var: u16(rom, t), value: u16(rom, t + 2), script: ptrOf(rom, t + 4) });
      out.push({ type, table });
    } else out.push({ type, script: p });
  }
  return out;
}
/** The map's connections: [{ dir: 'down'|'up'|'left'|'right', offset, group, num }] (dive / emerge left out). */
export function mapConnections(rom, ops, g, n) {
  const h = mapHeader(rom, ops, g, n);
  const c = h < 0 ? -1 : ptrOf(rom, h + 12);
  if (c < 0) return [];
  const k = s32(rom, c), list = ptrOf(rom, c + 4), out = [];
  if (!(k >= 0 && k <= 16) || list < 0) return out;
  for (let i = 0; i < k; i++) { const o = list + 12 * i, d = CODE_DIR[rom[o]]; if (d) out.push({ dir: d, offset: s32(rom, o + 4), group: rom[o + 8], num: rom[o + 9] }); }
  return out;
}
export function mapMusicOf(rom, ops, g, n) { const h = mapHeader(rom, ops, g, n); return h < 0 ? 0 : u16(rom, h + 16); }
export const sameMap = (a, b) => !!a && !!b && a.group === b.group && a.num === b.num;
export const inArea = (area, m) => !area || area.some((a) => a[0] === m.group && a[1] === m.num);

/** The story state of a zone, the shape the save keeps (vars / flags are script_vm.js's). */
export const newStory = (seed = 1) => ({ vars: {}, flags: {}, rng: seed >>> 0 || 1, seen: [], log: [], snaps: {}, chapter: 0, done: [] });

export function createTown(env) {
  const { rom, ops, world } = env;
  const hooks = env.hooks || {};
  const beatsOf = env.beats || { match: () => [] };
  const mapOf = (m) => world.map(m.group, m.num);

  /* ---- objects ---- */
  // the 16 graphics-id vars (OBJ_EVENT_GFX_VAR_0..F: both games test id - base <= 15); an id past them is a graphics id of its own (Emerald: a
  // follower Pokemon, GFX.MON | species)
  const gfxOf = (S, gfx) => (gfx >= ops.objectGfxVarBase && gfx < ops.objectGfxVarBase + 16 ? varGet(S, ops.gfxVar0 + gfx - ops.objectGfxVarBase) : gfx);
  function spawn(ow, S) {
    const m = mapOf(ow.map);
    ow.objs = m.events.objects.map((o) => ({ id: o.localId, gfx: o.gfx, x: o.x, y: o.y, px: o.x, py: o.y, dir: o.facing || 'down', flag: o.flag | 0, script: addrOf(o.script),
      vis: !(o.flag && flagGet(S, o.flag)), gone: false, mv: null, walk: null, emote: null, mtype: o.movementType | 0,
      tt: o.trainerType | 0, range: o.trainerRange | 0, z: o.elevation | 0 }));
    // (berry) a map with berry trees: the trees' save data seeded (the new game's list) and grown to the clock
    if (ops.berry && ow.objs.some((o) => ops.berry.gfx.includes(o.gfx))) {
      const T = ops.berry, rnd = () => { S.rng = (Math.imul(S.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return S.rng >>> 16; }, mins = hooks.mins ? hooks.mins() | 0 : 0;
      if (!S.berry) S.berry = newBerryState(rom, T, mins, rnd);
      berryGrow(rom, T, S.berry, mins, rnd);
    }
  }

  /* ---- ground field effects (field_fx.js) ---- */
  const FX = ops.fieldFx || null, MB = FX ? behaviours(FX) : null;
  const tplOf = (idx) => fxTemplate(rom, FX, idx);
  const behAt = (ow, x, y) => { const m = mapOf(ow.map); return m.inside(x, y) ? m.behavior[y * m.width + x] : -1; };
  const elevAt = (ow, x, y) => { const m = mapOf(ow.map); return m.inside(x, y) ? m.elevation[y * m.width + x] : 0; };
  /** the act moving `o` now: the player's walk, or a movement script's walk / jump / slide */
  const stepOf = (ow, o) => (o === ow.player && o.walk ? o.walk : o.mv && o.mv.a && ['walk', 'jump', 'slide'].includes(o.mv.a.kind) ? o.mv.a : null);
  /** currentCoords: the tile a stepping object goes to; previousCoords: the one it came from (kept after the step, as the game keeps it) */
  function curXY(ow, o) { const w = stepOf(ow, o); if (!w) return [o.x, o.y]; const [dx, dy] = DXY[w.dir], n = w.tiles || 1; return [o.x + dx * n, o.y + dy * n]; }
  const prevXY = (ow, o) => (stepOf(ow, o) ? [o.x, o.y] : o.fprev || [o.x, o.y]);
  function zOf(ow, o) { if (o === ow.player) return o.z | 0; const [x, y] = curXY(ow, o); return elevAt(ow, x, y); }
  const idOf = (ow, o) => (o === ow.player ? PLAYER : o.id);
  function fxAdd(ow, e) { if (!ow.fx) ow.fx = []; ow.fxSeq = ((ow.fxSeq | 0) + 1) >>> 0; ow.fx.push({ t: 0, seek: 0, anim: 0, seq: ow.fxSeq, ...e }); }
  const hasGrass = (ow, owner, x, y, obj) => (ow.fx || []).some((f) => f.obj === obj && f.owner === owner && f.x === x && f.y === y);
  /** the graphics info's `tracks` byte (+13: 0 none, 1 footprints, 2 bike tire tracks) of a person; the player leaves footprints */
  function tracksOf(ow, o) {
    if (o === ow.player || !(ops.owInfoPointers > 0)) return 1;
    const g = o.gfx | 0;
    if (!(g >= 0 && g < (ops.owInfoCount | 0))) return 0;
    const q = u32(rom, ops.owInfoPointers + 4 * g) - 0x08000000;
    return q >= 0 && q + 14 <= rom.length ? rom[q + 13] : 0;
  }
  /** GetAllGroundEffectFlags_OnSpawn: the grass round an object placed on it (its animation sought to the last command: no rustle) */
  function fxSpawn(ow, o) {
    if (!FX) return;
    const x = o.x, y = o.y, b = behAt(ow, x, y), id = idOf(ow, o);
    o.fprev = [x, y]; o.inFlow = false;
    if (MB.tallGrass(b) && !hasGrass(ow, id, x, y, FLDEFFOBJ.TALL_GRASS)) fxAdd(ow, { obj: FLDEFFOBJ.TALL_GRASS, x, y, owner: id, seek: 4, z: zOf(ow, o), tile: true });
    if (MB.longGrass(b) && !hasGrass(ow, id, x, y, FLDEFFOBJ.LONG_GRASS)) fxAdd(ow, { obj: FLDEFFOBJ.LONG_GRASS, x, y, owner: id, seek: 6, z: zOf(ow, o), tile: true });
  }
  /** GetGroundEffectFlags_ShallowFlowingWater: two steps in shallow flowing water start the feet splashing (FLDEFF_FEET_IN_FLOWING_WATER: the
   *  splash picture's second anim, which loops) until the object is out */
  function flowing(ow, o, cb, pb, jump) {
    if (MB.shallowFlowing(cb) && MB.shallowFlowing(pb) && !jump) { if (!o.inFlow) { o.inFlow = true; fxAdd(ow, { obj: FLDEFFOBJ.SPLASH, anim: 1, owner: idOf(ow, o), follow: true, flow: true }); } }
    else o.inFlow = false;
  }
  /** DoGroundEffects_OnBeginStep (called once the step is set up: curXY is where it goes) */
  function fxBegin(ow, o) {
    if (!FX || o === ow.cam) return;
    const w = stepOf(ow, o); if (!w) return;
    const [cx, cy] = curXY(ow, o), px = o.x, py = o.y, cb = behAt(ow, cx, cy), pb = behAt(ow, px, py), id = idOf(ow, o), z = zOf(ow, o);
    const jump = !!(w.jump || w.kind === 'jump');                // a jump sets disableCoveringGroundEffects: no TALL_GRASS_ON_MOVE
    if (MB.tallGrass(cb) && !jump) fxAdd(ow, { obj: FLDEFFOBJ.TALL_GRASS, x: cx, y: cy, owner: id, z, tile: true });
    if (MB.longGrass(cb)) fxAdd(ow, { obj: FLDEFFOBJ.LONG_GRASS, x: cx, y: cy, owner: id, z, tile: true });
    if (tracksOf(ow, o) === 1) {
      if (MB.deepSand(pb)) fxAdd(ow, { obj: FLDEFFOBJ.DEEP_SAND_FOOTPRINTS, x: px, y: py, anim: DIR_CODE[w.dir], prints: true });
      else if (MB.sand(pb) || MB.footprints(pb)) fxAdd(ow, { obj: FLDEFFOBJ.SAND_FOOTPRINTS, x: px, y: py, anim: DIR_CODE[w.dir], prints: true });
    }
    flowing(ow, o, cb, pb, jump);
    if (MB.puddle(cb) && MB.puddle(pb)) fxAdd(ow, { obj: FLDEFFOBJ.SPLASH, owner: id, follow: true });
  }
  /** DoGroundEffects_OnFinishStep (called once the step has moved o.x / o.y; `from` the tile it left) */
  function fxFinish(ow, o, from, jump) {
    if (!FX || o === ow.cam) return;
    o.fprev = from;
    const cb = behAt(ow, o.x, o.y), pb = behAt(ow, from[0], from[1]), id = idOf(ow, o), z = zOf(ow, o);
    flowing(ow, o, cb, pb, jump);
    if (MB.puddle(cb) && MB.puddle(pb) && !jump) fxAdd(ow, { obj: FLDEFFOBJ.SPLASH, owner: id, follow: true });
    if (MB.ripples(cb)) fxAdd(ow, { obj: FLDEFFOBJ.RIPPLE, ripple: true, cx: o.x * 16 + 8, cy: o.y * 16 + 16 - 2 });   // DoRippleFieldEffect: the sprite's x, its foot - 2
    if (jump) {                                                   // GetGroundEffectFlags_JumpLanding: the first behaviour that matches
      const at = { x: o.x, y: o.y, z, owner: id, land: true };
      if (MB.tallGrass(cb)) { fxAdd(ow, { ...at, obj: FLDEFFOBJ.JUMP_TALL_GRASS, dy: 12 }); if (!hasGrass(ow, id, o.x, o.y, FLDEFFOBJ.TALL_GRASS)) fxAdd(ow, { obj: FLDEFFOBJ.TALL_GRASS, x: o.x, y: o.y, owner: id, seek: 4, z, tile: true }); }
      else if (MB.longGrass(cb)) fxAdd(ow, { ...at, obj: FLDEFFOBJ.JUMP_LONG_GRASS, dy: 8 });
      else if (MB.puddle(cb) || MB.shallowFlowing(cb)) fxAdd(ow, { ...at, obj: FLDEFFOBJ.JUMP_SMALL_SPLASH, dy: 12 });
      else if ((ops.waterBehaviors || []).includes(cb)) fxAdd(ow, { ...at, obj: FLDEFFOBJ.JUMP_BIG_SPLASH, dy: 8 });
      else fxAdd(ow, { ...at, obj: FLDEFFOBJ.GROUND_IMPACT_DUST, dy: 12 });
    }
  }
  /** one frame of every effect (the Update*FieldEffect callbacks): a grass sprite goes once its tile is not grass, its walker is gone, or the walker
   *  has left the tile (current and previous coords both elsewhere) and its animation is over; footprints after 40 + 16 frames; a splash that
   *  follows a walker with it; the rest when their animation ends */
  function fxTick(ow) {
    if (!FX || !ow.fx || !ow.fx.length) return;
    const keep = [];
    for (const f of ow.fx) {
      f.t++;
      const o = f.owner === undefined ? null : objById(ow, f.owner), alive = !!o && (o === ow.player || (o.vis && !o.gone));
      let done;
      if (f.tile) {
        const b = behAt(ow, f.x, f.y), grass = f.obj === FLDEFFOBJ.TALL_GRASS ? MB.tallGrass(b) : MB.longGrass(b);
        if (alive) { const [cx, cy] = curXY(ow, o), [qx, qy] = prevXY(ow, o); if ((cx !== f.x || cy !== f.y) && (qx !== f.x || qy !== f.y)) f.left = true; }
        done = !alive || !grass || (!!f.left && f.t >= animLength(tplOf(f.obj).anim(0), f.seek));
      } else if (f.prints) done = f.t > 56;
      else if (f.flow) done = !alive || !o.inFlow;
      else done = (f.follow && !alive) || f.t >= animLength(tplOf(f.obj).anim(f.anim), f.seek);
      if (!done) keep.push(f);
    }
    ow.fx = keep;
  }

  const objById = (ow, id) => (id === PLAYER ? ow.player : id === CAMERA ? ow.cam : ow.objs.find((o) => o.id === id) || null);
  function refreshFlags(ow, S) {
    for (const o of ow.objs) if (o.gone && o.flag && !flagGet(S, o.flag)) { o.gone = false; o.vis = true; o.x = o.px; o.y = o.py; }
  }

  /* ---- map loading ---- */
  function clearTemps(S) {
    for (let v = 0x4000; v <= 0x400f; v++) varSet(S, v, 0);
    for (let f = 1; f <= 0x1f; f++) flagSet(S, f, false);
  }
  function load(ow, S, map, x, y, dir) {
    ow.map = { group: map.group, num: map.num };
    ow.player.x = x; ow.player.y = y; ow.player.walk = null; ow.player.mv = null; ow.player.hidden = false; if (dir) ow.player.dir = dir;
    const mm = mapOf(ow.map);
    ow.player.z = 0;                 // the game spawns the player from a template at elevation 0 (pokeemerald / pokefirered InitPlayerAvatar): the first step sets it
    ow.cam = { x: 0, y: 0, mv: null, walk: null };
    ow.tiles = {}; ow.monpic = null; ow.msg = null; ow.choice = null; ow.door = null;
    ow.sight = null; ow.calm = [];
    ow.loadTick = ow.tick | 0;       // [teach] when this map was entered (campaign.js shows who lives here for a moment, as the ROM's map-name popup)
    clearTemps(S);
    if (ops.strength) flagSet(S, ops.strength.flag, false);   // [story:johto-2] FLAG_SYS_USE_STRENGTH: cleared on every map load (ClearTempFieldEventData)
    spawn(ow, S);
    ow.mapMusic = mapMusicOf(rom, ops, map.group, map.num);
    ow.music = ow.savedBgm || ow.mapMusic;
    const ms = mapScripts(rom, ops, map.group, map.num);
    for (const t of [3, 1]) for (const e of ms) if (e.type === t && e.script > 0) quiet(ow, S, e.script);
    for (const e of ms) if (e.type === 4) { const hit = e.table.find((r) => varRaw(S, r.var) === r.value); if (hit && hit.script > 0) quiet(ow, S, hit.script); }
    for (const e of ms) if (e.type === 5 && e.script > 0) quiet(ow, S, e.script);
    refreshFlags(ow, S);
    for (const o of ow.objs) o.gfx = gfxOf(S, o.gfx);
    ow.fx = [];
    for (const o of [ow.player, ...ow.objs]) if (o === ow.player || (o.vis && !o.gone)) fxSpawn(ow, o);
    ow.events.push({ type: 'map', map: { ...ow.map } });
  }
  /** a map-load script: run to its end at once (they set positions, flags and metatiles; they never wait for the player) */
  function quiet(ow, S, addr) {
    const rec = newRec(), vm = createVm({ rom, ops, state: S, host: hostFor(ow, S, true), rec });
    vm.start(addr);
    for (let n = 0; n < 64 && !rec.done; n++) { const w = vm.run(); if (!w) break; if (w.kind === 'move') instantMoves(ow, S); vm.resume(w.kind === 'choice' ? 0 : { result: 'beaten' }); }
  }

  /* ---- the VM's host ---- */
  function hostFor(ow, S, silent = false) {
    return {
      message(addr, bufs, color, sign) {
        if (silent) return;
        ow.msg = { addr, bufs, color: color | 0, sign: sign | 0, sc: 0, ch: 0 };
        S.log.push([ow.vm.entry, addr]); if (S.log.length > LOG_MAX) S.log.splice(0, S.log.length - LOG_MAX);
      },
      closeMessage() { ow.msg = null; },
      move(id, addr) { const o = objById(ow, id); if (o && addr > 0) o.mv = { addr, i: 0, a: null, t: 0 }; },
      object(op, id, x, y, dir) {
        const o = objById(ow, id);
        if (!o) return;
        if (op === 'remove') { o.vis = false; o.gone = true; if (o.flag) flagSet(S, o.flag, true); o.mv = null; }
        else if (op === 'add') { o.vis = true; o.gone = false; o.x = o.px; o.y = o.py; if (!silent) fxSpawn(ow, o); }
        else if (op === 'xy') { o.x = x; o.y = y; }
        else if (op === 'perm') { o.px = x; o.py = y; if (!o.vis || silent) { o.x = x; o.y = y; } }
        else if (op === 'show') o.vis = true;
        else if (op === 'hide') o.vis = false;
        else if (op === 'turn') { if (CODE_DIR[dir]) o.dir = CODE_DIR[dir]; }
        else if (op === 'mtype') o.mtype = dir;
      },
      fade(mode) { const black = mode === 0 || mode === 1; ow.fade = { level: silent ? (mode === 1 || mode === 3 ? FADE_STEPS : 0) : ow.fade.level, target: mode === 1 || mode === 3 ? FADE_STEPS : 0, color: black ? 'black' : 'white' }; },
      audio(kind, id) {
        if (kind === 'bgm') ow.music = id; else if (kind === 'savebgm') ow.savedBgm = id; else if (kind === 'default') { ow.music = ow.mapMusic; ow.savedBgm = 0; }
        else if (kind === 'fadeout') ow.music = 0;
        if (!silent) ow.events.push({ type: 'audio', kind, id });
      },
      battle(t, at) { ow.pending = { battle: t }; ow.battleObj = varGet(S, VAR.talked); ow.events.push({ type: 'battle', tb: t, at: at | 0, obj: ow.battleObj }); },
      introFirst(t) { return !silent && !!hooks.canBattle && !!hooks.canBattle(t); },
      warp(g, n, warpId, x, y) { ow.pending = { warp: { group: g, num: n, warpId, x, y } }; },
      givemon(species, level, item) { if (dry) return 0; const r = hooks.givemon ? hooks.givemon(species, level, item) : 0; ow.events.push({ type: 'givemon', species, level }); return r; },
      item(op, id, n) { if (dry && op !== 'check') return 1; return hooks.item ? hooks.item(op, id, n) : (op === 'check' ? 0 : 1); },
      // (corner) the script's money and coins (the story's hooks.money / hooks.coins), and the MONEY / COINS boxes it shows over the field
      money(op, n) { if (!hooks.money || (dry && op !== 'check')) return 1; return hooks.money(op, n); },
      coins(op, n) { if (!hooks.coins) return 0; if (dry && op !== 'check') return 1; return hooks.coins(op, n); },
      // (slots) playslotmachine: the story plays the game (slots.js) and the script waits for it, as for the credits; a dry or headless run plays none
      slots(machine) { if (dry || !hooks.slots || !hooks.slots(machine)) return null; return { kind: 'slots', machine: machine | 0 }; },
      box(kind, on, x, y) { if (silent) return; if (on) ow.boxes = { ...(ow.boxes || {}), [kind]: { x: x | 0, y: y | 0 } }; else if (ow.boxes) { delete ow.boxes[kind]; if (!Object.keys(ow.boxes).length) delete ow.boxes; } },
      special(id, R) {
        const meaning = typeof id === 'string' ? id : ops.specials ? ops.specials[id] : undefined;      // a string: a native routine's meaning (ops.natives)
        if (meaning === undefined) { if (!ow.unknown.includes(id)) { ow.unknown.push(id); ow.events.push({ type: 'special', id, meaning: null }); } return 0; }
        if (meaning === 'heal') ow.events.push({ type: 'heal' });
        // [story:legend] a legendary's battle (the Pokemon set by setwildbattle) handed off like a dowildbattle; its outcome read back by the script
        if (meaning === 'legendaryBattle' && R && R.wild) { ow.outcome = 0; this.battle({ wild: R.wild }); return { kind: 'battle', wild: R.wild, next: R.pc }; }
        if (meaning === 'battleOutcome') return ow.outcome | 0;
        // [story:full-2] begin -- the specials of the Kanto story's middle (meanings INFERRED from how the ROM's scripts use them, script_ops_frlg.js)
        if (meaning === 'marowak') {                               // the Pokemon Tower ghost: with the SILPH SCOPE in the bag a wild battle against the
          const has = hooks.item ? hooks.item('check', ops.scopeItem, 1) : 0;   // setwildbattle Pokemon (won: VAR_RESULT 0, the spirit is calmed); without
          if (!has || !R || !R.wild) { varSet(S, VAR.result, 1); return 0; }    // it the ghost cannot be fought (VAR_RESULT 1: the ROM's push-back path)
          varSet(S, VAR.result, 0);
          const t = { wild: { ...R.wild }, resultVar: VAR.result };
          this.battle(t);
          return { kind: 'battle', wild: t.wild, next: R.pc, resultVar: VAR.result };
        }
        if (meaning === 'questLog') { varSet(S, VAR.result, 0); return 0; }   // never a quest-log replay
        if (meaning === 'trashCans') {                             // Vermilion Gym: the first switch's can (1..15, 5 to a row) and one beside it
          const rnd = () => { S.rng = (Math.imul(S.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return S.rng >>> 16; };
          const a = (rnd() % 15) + 1, col = (a - 1) % 5, row = ((a - 1) / 5) | 0, nb = [];
          if (col > 0) nb.push(a - 1); if (col < 4) nb.push(a + 1); if (row > 0) nb.push(a - 5); if (row < 2) nb.push(a + 5);
          varSet(S, VAR.s4, a); varSet(S, VAR.s5, nb[rnd() % nb.length]);
          return 0;
        }
        // [story:full-2] end
        // [story:k3] the Seagallop ferry: the ROM's own spawn table (ops.seagallop) indexed by the destination var (FireRed VAR_0x8006), a warp
        // [playtest:listmenu] the ROM's scrolling list (ops.listMenu): a choice of its rows, the answer the row's index (B: 127); shown again keeps the cursor
        if ((meaning === 'listMenu' || meaning === 'listMenuAgain') && ops.listMenu) {
          const L = ops.listMenu, k = varRaw(S, L.caseVar) | 0, texts = [];
          if (k >= 0 && k < L.lists) for (let i = 0; i < L.per; i++) { const t = u32(rom, L.table + 4 * (k * L.per + i)) - 0x08000000; if (t > 0 && t < rom.length) texts.push(t); else break; }
          if (!texts.length) { varSet(S, VAR.result, 127); return 0; }   // an unknown list: cancelled (the script's own way out), never a loop
          const def = meaning === 'listMenuAgain' ? Math.min(texts.length - 1, ow.listCur | 0) : 0;
          return { kind: 'choice', choice: 'dyn', list: 'listMenu', x: 0, y: 0, noB: false, def, values: texts.map((_t, i) => i), texts };
        }
        if (meaning === 'seagallop' && ops.seagallop) {
          const k = varRaw(S, ops.seagallop.destVar), t = ops.seagallop;
          if (k >= 0 && k < t.count) { const o = t.table + 4 * k; this.warp(rom[o], rom[o + 1], 255, rom[o + 2], rom[o + 3]); return { kind: 'warp', group: rom[o], num: rom[o + 1], warpId: 255, x: rom[o + 2], y: rom[o + 3], how: 'seagallop' }; }
          return 0;
        }
        if (ops.berry && /^(berry|mulch)/.test(meaning)) return berrySpecial(ow, S, R, meaning, this);   // (berry) the berry trees
        if (ops.contest && hooks.contest && (/^contest/.test(meaning) || meaning === 'partySave' || meaning === 'partyLoad' || (meaning === 'choosePartyMon' && !ow.trade && hooks.contest('on')))) return contestSpecial(ow, S, R, meaning, this);   // (contest) the Bug-Catching Contest
        if (ops.trades && (/^trade/.test(meaning) || meaning === 'choosePartyMon')) return tradeSpecial(ow, S, R, meaning);   // (trade) the in-game trades
        if (meaning === 'voltorbFlip' && ops.vflip) return dry || !hooks.vflip || !hooks.vflip() ? 0 : { kind: 'vflip' };   // (vflip) the story plays Voltorb Flip (voltorb.js); the script waits
        if (meaning === 'slotMachineId' && ops.slots) { S.rng = (Math.imul(S.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return rom[ops.slots.ids + ((S.rng >>> 16) % ops.slots.idCount)] | 0; }   // (slots) the machine's odds
        const r = dry ? 0 : hooks.special ? hooks.special(meaning, id) : 0;
        return r && typeof r === 'object' ? r : r | 0;                       // an object: a wait (the starter choice the native screen was)
      },
      // [story:full-2] begin -- a field move (Cut, Strength...): the party slot that may use it (hooks.partyMove; 6: none), and the elevator's dynamic warp
      partyMove(move) { const r = hooks.partyMove ? hooks.partyMove(move) : 6; return Number.isInteger(r) ? r : 6; },   // [story:k3] 6 when none can (the ROM's PARTY_SIZE answer)
      dynWarp(g, n, warpId, x, y) { S.dynWarp = { group: g, num: n, warpId, x, y }; },
      // [story:full-2] end
      monpic(species, x, y) { ow.monpic = species ? { species, x, y } : null; },
      door(op, x, y) { ow.door = { op, x, y, t: silent ? 0 : 16 }; },
      metatile(x, y, id, coll) { ow.tiles[x + ',' + y] = { id, c: coll ? 1 : 0 }; },
      facePlayer() { const o = objById(ow, varGet(S, VAR.talked)); if (o && o !== ow.player) o.dir = OPP[ow.player.dir]; },
      lock() {}, release() {},
      playerXY() { return [ow.player.x, ow.player.y]; },
      party() { return hooks.party ? hooks.party() : 1; },
      partyMove(move) { return hooks.partyMove ? hooks.partyMove(move) : 6; },   // [story:johto-2] checkpartymove: the site's HM rule (story_mode.js)
      mart() { ow.events.push({ type: 'mart' }); },
      contest(op) { if (!dry && hooks.contest) hooks.contest(op, 0); return 0; },   // (contest) 0xE9: keep the party's first Pokemon (VAR_RESULT 0: it can battle)
    };
  }
  // (berry) begin -- the berry-tree script's specials (berry.js): the tree is the talked-to object's trainer-range field (the ROM's tree id); the save
  // data (S.berry, seeded from the new game's setberrytree list) grows to the clock (hooks.mins: the device's minutes) before each one
  function berrySpecial(ow, S, R, meaning, host) {
    const T = ops.berry, rnd = () => { S.rng = (Math.imul(S.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return S.rng >>> 16; };
    const mins = hooks.mins ? hooks.mins() | 0 : 0;
    if (!S.berry) S.berry = newBerryState(rom, T, mins, rnd);
    berryGrow(rom, T, S.berry, mins, rnd);
    const o = objById(ow, varGet(S, VAR.talked)), t = treeOf(S.berry, o && o !== ow.player ? o.range | 0 : 0);
    const has = (it) => host.item('check', it, 1), berries = () => Array.from({ length: T.count }, (_v, i) => T.item0 + 1 + i).filter(has);
    switch (meaning) {
      case 'berryData': { const [st, w, y] = treeData(t); varSet(S, VAR.s4, st); varSet(S, VAR.s5, w); varSet(S, VAR.s6, y); return 0; }
      case 'berryName': R.bufs[0] = { item: itemOfBerry(T, t.b) }; return 0;
      case 'berryCount': { const n = t.st === STAGE.berries ? t.y : 1, it = itemOfBerry(T, t.b), pl = itemNameAt(rom, T, it, true); R.bufs[0] = n !== 1 && pl > 0 ? { text: pl } : { item: it }; return 0; }
      case 'berryHave': return berries().length ? 1 : 0;
      case 'mulchHave': return T.mulches.some(has) ? 1 : 0;
      case 'berryChoose': case 'mulchChoose': {
        // the bag's berries (its mulch): a list of the ROM's item names; the chosen item in VAR 0x800E (0: B, the script's cancel). The ROM fades to
        // its bag screen and back; the list is drawn over the field, so the fade the script started is undone
        varSet(S, VAR.item, 0);
        const ids = meaning === 'berryChoose' ? berries() : T.mulches.filter(has);
        ow.fade = { ...ow.fade, level: 0, target: 0 };
        if (!ids.length) return 0;
        return { kind: 'choice', choice: 'dyn', list: meaning, x: 0, y: 0, noB: false, def: 0, values: ids, texts: ids.map((it) => itemNameAt(rom, T, it, false)), sets: [[VAR.item, 'value']] };
      }
      case 'berryPlant': { const b = berryOfItem(T, varGet(S, VAR.item)); if (b) plant(rom, T, t, b, rnd); return 0; }
      case 'mulchPut': { const it = varGet(S, VAR.item); mulch(T, t, it); R.bufs[0] = { item: it }; return 0; }
      case 'berryPick': { const ok = t.st === STAGE.berries && t.y > 0 ? host.item('add', itemOfBerry(T, t.b), t.y) : 0; varSet(S, VAR.s4, ok ? 1 : 0); return 0; }
      case 'berryClear': clear(t); return 0;
      case 'berryWater': water(t); return 0;
      case 'berryCanWater': return 1;
      default: return 0;                                   // the game stats and the watering animation
    }
  }
  /** (berry) the tree a berry-tree object shows ({ b, st }; st 0: bare soil, nothing drawn) */
  function berryOf(S, o) {
    if (!ops.berry || !ops.berry.gfx.includes(o.gfx)) return null;
    if (!S.berry) return null;
    const t = S.berry.trees[o.range | 0];
    return { b: t ? t.b : 0, st: t ? t.st : 0 };
  }
  // (berry) end
  // (contest) begin -- the Bug-Catching Contest's specials (contest.js): the party is the run's (hooks.contest: save / hold / load / mark / member /
  // keep / balls), the clock the story's (S.contest: story_mode.js counts it); the party screen is a list of the roster answered into VAR 0x8004
  // (0xFF: B), shown only while a contest is under way (ChoosePartyMon's other callers stay as before)
  function contestSpecial(ow, S, R, meaning, host) {
    if (dry) return 0;                                       // a dry run (leavesArea) touches no party
    const T = ops.contest, h = hooks.contest, slot = () => varGet(S, T.vars.slot);
    switch (meaning) {
      case 'partySave': h('save'); return 0;
      case 'partyLoad': if (S.contest) h('load'); return 0;
      case 'contestStart': if (!S.contest) { S.contest = { t: 0, on: 1 }; h('mark'); } return 0;
      case 'contestStop': delete S.contest; return 0;
      case 'choosePartyMon': {
        varSet(S, T.vars.slot, 0xff);
        const roster = hooks.roster ? hooks.roster() : [];
        if (!roster.length) return 0;
        ow.fade = { ...ow.fade, level: 0, target: 0 };        // the ROM fades to its party screen and back: the list is drawn over the field
        return { kind: 'choice', choice: 'dyn', list: 'party', x: 0, y: 0, noB: false, def: 0, values: roster.map((_m, i) => i), labels: roster.map((m) => m.label), sets: [[T.vars.slot, 'value']] };
      }
      case 'contestPickOk': { const m = h('member', slot()); varSet(S, VAR.result, m && !m.ct ? 1 : 0); return 0; }
      case 'contestShow': { const m = h('member', slot()); if (m) R.bufs[0] = { species: m.species }; varSet(S, VAR.result, m ? showId(m.species) | 0 : 0); return 0; }
      case 'contestJudge': {
        const m = h('member', slot()), rnd = () => { S.rng = (Math.imul(S.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return S.rng >>> 0; };
        const r = judge({ level: m ? m.level | 0 : 1, shiny: false }, rnd(), rnd(), prizeTable(rom, T));
        if (m) R.bufs[0] = { species: m.species };          // STR_VAR_1: 0x25C put the name there at the map's load; the VM's buffers are each run's own
        if (r.place === 1) trophyGive(S, GIVEN.contest);   // (trophy) Bug Catcher: the ROM gives it with first place (0x0FD30A)
        varSet(S, VAR.result, r.place); varSet(S, T.vars.prize, r.prize); return 0;
      }
      case 'contestKeep': varSet(S, VAR.result, h('keep', slot()) ? 1 : 2); return 0;
      case 'contestBalls': { const n = Math.max(h('balls', T.ballItem) | 0, (S.items || {})[String(T.ballItem)] | 0); if (n) host.item('remove', T.ballItem, n); return 0; }
      default: return 0;
    }
  }
  // (contest) end
  // (trade) begin -- the in-game trade script's specials (trade.js): the trade is VAR 0x8005 (the script's own setvar); the party screen is a list of
  // the roster (hooks.roster) answered into VAR 0x8004 (0xFF: B); the trade itself is the story mode's (hooks.trade: the member in that slot
  // becomes the trade's Pokemon). The party screen is only shown where a trade script asked for it (ChoosePartyMon's other callers stay as before)
  function tradeSpecial(ow, S, R, meaning) {
    const T = ops.trades, V = T.vars;
    if (meaning === 'tradeInfo') {
      const e = tradeAt(rom, T, varGet(S, V.trade));
      if (!e) return 0;
      ow.trade = { k: e.k, entry: R.entry };
      R.bufs[0] = { species: e.wants }; R.bufs[1] = { species: e.species };
      return e.wants;
    }
    if (!ow.trade || ow.trade.entry !== R.entry) return 0;   // only inside the trade script that asked
    const roster = hooks.roster ? hooks.roster() : [];
    if (meaning === 'choosePartyMon') {
      varSet(S, V.pick, 0xff);
      if (!roster.length) return 0;
      return { kind: 'choice', choice: 'dyn', list: 'party', x: 0, y: 0, noB: false, def: 0, values: roster.map((_m, i) => i), labels: roster.map((m) => m.label), sets: [[V.pick, 'value']] };
    }
    const slot = varGet(S, V.slot), m = roster[slot];
    if (meaning === 'tradeSpecies') return m ? m.species : 0;
    const e = tradeAt(rom, T, meaning === 'tradeMake' ? varGet(S, V.trade) : ow.trade.k);
    if (meaning === 'tradeMake' && e && m) { if (hooks.trade) hooks.trade(slot, e); ow.events.push({ type: 'trade', k: e.k, slot }); }
    return 0;                                              // the trade scene: not drawn
  }
  // (trade) end
  const vmOf = (ow, S) => createVm({ rom, ops, state: S, host: hostFor(ow, S), rec: ow.vm });

  /* ---- movement scripts ---- */
  function startAct(o, code) {
    const a = ops.movement(code);
    if (a.kind === 'end') return null;
    if (a.dir && a.kind !== 'delay') o.dir = a.dir;
    if (a.kind === 'hide') o.hidden = true;
    if (a.kind === 'show') o.hidden = false;
    if (a.kind === 'emote') o.emote = { e: a.emote, t: a.frames };
    return { ...a, t: 0 };
  }
  function endAct(o, a) {
    if ((a.kind === 'walk' || a.kind === 'jump' || a.kind === 'slide') && a.dir) { const [dx, dy] = DXY[a.dir]; o.x += dx * (a.tiles || 1); o.y += dy * (a.tiles || 1); }
    if (a.kind === 'emote') o.emote = null;
  }
  /** the next act of a movement: the ROM movement script's byte, or (mv.seq) a sequence of acts the site plays (a sighted trainer's walk) */
  function nextAct(o, mv) {
    if (!mv.seq) return startAct(o, rom[mv.addr + mv.i]);
    const a = mv.seq[mv.i];
    if (!a) return null;
    if (a.dir && a.kind === 'walk' && o.dir !== undefined) o.dir = a.dir;
    return { ...a, t: 0 };
  }
  const seqEnd = (mv) => (mv.seq ? mv.i >= mv.seq.length : ops.movement(rom[mv.addr + mv.i]).kind === 'end');
  function stepMove(o, ow = null) {
    const mv = o.mv;
    if (!mv) return;
    if (!mv.a) {
      const a = nextAct(o, mv);
      mv.i++;
      if (!a || mv.i > 400) { o.mv = null; return; }
      mv.a = a;
      if (ow) fxBegin(ow, o);
    }
    mv.a.t++;
    if (mv.a.t >= mv.a.frames) {
      const a = mv.a, from = [o.x, o.y];
      endAct(o, a); mv.a = null;
      if (ow && ['walk', 'jump', 'slide'].includes(a.kind) && (o.x !== from[0] || o.y !== from[1])) fxFinish(ow, o, from, a.kind === 'jump');
      if (seqEnd(mv)) o.mv = null;
    }
  }
  /** every movement in flight, done at once (skip / headless) */
  function instantMoves(ow) {
    for (const o of [ow.player, ow.cam, ...ow.objs]) {
      if (!o.mv) continue;
      if (o.mv.a) { endAct(o, o.mv.a); o.mv.a = null; }
      for (let k = 0; k < 400; k++) { const a = nextAct(o, o.mv); o.mv.i++; if (!a) break; endAct(o, a); }
      o.mv = null; o.emote = null; o.fprev = [o.x, o.y];   // (field effects) a skipped walk leaves no previous tile behind
    }
  }
  const moving = (ow, id) => (id === 0 ? [ow.player, ow.cam, ...ow.objs].some((o) => o.mv) : !!(objById(ow, id) || {}).mv);

  /* ---- the tiles ---- */
  const objAt = (ow, x, y) => ow.objs.find((o) => o.vis && !o.hidden && o.x === x && o.y === y && !(o.mv && o.mv.a && o.mv.a.kind === 'walk'));
  const warpAt = (ow, x, y) => { const m = mapOf(ow.map); return m.events.warps.find((w) => w.x === x && w.y === y) || null; };
  // [story:surf] SURF in free roam: once the story holds the ROM's Surf HM (ops.surfItem, given by the ROM's own script into the story's items), water
  // is walked; the step between the shore and the water crosses their heights (the game's surf mount / dismount). A waterfall stays a wall (Waterfall).
  const isWater = (m, i) => (ops.waterBehaviors || []).includes(m.behavior[i]);
  // [story:parts] the rows of a ROM multichoice list (ops.multichoiceLists: { list ptr, u8 count } entries; each row a { text ptr, func } MenuAction)
  function multiRows(list) {
    if (!ops.multichoiceLists || !(list >= 0 && list < (ops.multichoiceCount | 0))) return null;
    const e = ops.multichoiceLists + 8 * list, p = u32(rom, e) - 0x08000000, n = rom[e + 4];
    if (!(p > 0 && p < rom.length && n > 0 && n <= 16)) return null;
    const out = [];
    for (let i = 0; i < n; i++) { const t = u32(rom, p + 8 * i) - 0x08000000; out.push(t > 0 && t < rom.length ? t : -1); }
    return out;
  }
  const surfOn = (S) => !!(S && ops.surfItem && S.items && (S.items[String(ops.surfItem)] | 0) > 0);
  // [story:johto-rockets] begin -- the one-way walls: leaving `dir` through this cell's edge (into=false), or entering it from the opposite side
  const EDGE = { up: ['n', 's'], down: ['s', 'n'], left: ['w', 'e'], right: ['e', 'w'] };
  function edgeBlocked(ow, m, x, y, dir, into) {
    if (!m.inside(x, y) || ow.tiles[x + ',' + y]) return false;
    const e = ops.blockedEdges[m.behavior[y * m.width + x]];
    return !!e && e.includes(EDGE[dir][into ? 1 : 0]);
  }
  // [story:johto-rockets] end
  // [story:johto-rockets] begin -- a LOCKED door: a closed door tile with a sign (bg) on it whose own script lays that very tile (setmetatile x, y;
  // the Goldenrod Underground's basement door, opened by the Basement Key) is a wall until the script has laid it (ow.tiles). Static walk of the
  // sign's script (goto / call / the _if branches), memoized per map tile; no other door changes
  const lockMemo = new Map();
  function lockedDoor(ow, x, y) {
    if (ow.tiles[x + ',' + y]) return false;
    const key = ow.map.group + '.' + ow.map.num + ':' + x + ',' + y;
    if (lockMemo.has(key)) return lockMemo.get(key);
    const m = mapOf(ow.map), b = (m.events.bgs || []).find((q) => q.x === x && q.y === y && q.kind === 0);
    let locked = false;
    if (b && ops.args) {
      const seen = new Set(), q = [addrOf(b.data)];
      while (q.length && seen.size < 400 && !locked) {
        let pc = q.shift();
        while (pc > 0 && pc < rom.length && !seen.has(pc)) {
          seen.add(pc);
          const d = ops.args(rom, pc); if (!d) break;
          const a = d.a || [];
          if (d.name === 'setmetatile' && a[0] === x && a[1] === y) { locked = true; break; }
          if (d.name === 'goto' || d.name === 'call') { if (a[0] > 0) q.push(a[0]); }
          if (d.name === 'goto_if' || d.name === 'call_if') { if (a[1] > 0) q.push(a[1]); }
          if (ops.terminal && ops.terminal(d.name) && !d.name.endsWith('_if')) break;
          pc = d.next;
        }
      }
    }
    lockMemo.set(key, locked);
    return locked;
  }
  // [story:johto-rockets] end
  function blockedAt(ow, x, y) {
    const m = mapOf(ow.map), i = y * m.width + x, t = ow.tiles[x + ',' + y];
    if (t ? t.c : m.collision[i]) return true;
    if (isWater(m, i) && !(ow.surf && m.behavior[i] !== ops.waterfallBehavior)) return true;
    if (ow.surf && (isWater(m, i) || (m.inside(ow.player.x, ow.player.y) && isWater(m, ow.player.y * m.width + ow.player.x)))) return !!objAt(ow, x, y);
    // [story:surf] end
    const e = m.elevation[i], z = ow.player.z;
    if (z !== 0 && z !== 15 && e !== 0 && e !== 15 && e !== z) return true;
    return !!objAt(ow, x, y);
  }

  /* ---- trainers who spot you (pokefirered trainer_see.c; see the header) ---- */
  const TT_NORMAL = 1, TT_BURIED = 3;
  const EXCL_FRAMES = 60, SIGHT_WALK = WALK_FRAMES, CAM_FRAMES = 8;
  /** the trainerbattle a trainer object's script starts with (GetTrainerFlagFromScriptPointer reads it there), or null */
  function sightBattle(o) {
    if (!(o.script > 0)) return null;
    const d = ops.args(rom, o.script);
    return d && d.name === 'trainerbattle' ? d.a[0] : null;
  }
  /** AreElevationsCompatible */
  const elevOk = (a, b) => a === 0 || b === 0 || a === b;
  /** GetCollisionFlagsAtCoords for object `o` at (x, y), the movement-range bit left out (CheckPathBetweenTrainerAndPlayer masks it):
   *  2 impassable (outside the map / the collision bit), 4 elevation mismatch, 8 another object (the player included) */
  function sightFlags(ow, o, x, y) {
    const m = mapOf(ow.map);
    if (!m.inside(x, y)) return 2;
    const i = y * m.width + x, t = ow.tiles[x + ',' + y];
    let f = 0;
    if (t ? t.c : m.collision[i]) f |= 2;
    const e = m.elevation[i];
    if (o.z !== 0 && e !== 0 && e !== 15 && e !== o.z) f |= 4;               // IsElevationMismatchAt
    const p = ow.player;
    if (p.x === x && p.y === y && !p.hidden && elevOk(o.z, p.z)) f |= 8;
    if (ow.objs.some((q) => q !== o && q.vis && !q.hidden && q.x === x && q.y === y && elevOk(o.z, q.z))) f |= 8;
    return f;
  }
  /** the approach distance (player tiles away along `dir`, 0 = not seen): GetTrainerApproachDistance<Dir> + CheckPathBetweenTrainerAndPlayer */
  function sightDistance(ow, o, dir) {
    const p = ow.player, r = o.range | 0;
    let d = 0;
    if (dir === 'down' && p.x === o.x && p.y > o.y && p.y <= o.y + r) d = p.y - o.y;
    else if (dir === 'up' && p.x === o.x && p.y < o.y && p.y >= o.y - r) d = o.y - p.y;
    else if (dir === 'left' && p.y === o.y && p.x < o.x && p.x >= o.x - r) d = o.x - p.x;
    else if (dir === 'right' && p.y === o.y && p.x > o.x && p.x <= o.x + r) d = p.x - o.x;
    if (!d) return 0;
    const [dx, dy] = DXY[dir];
    for (let i = 0; i < d; i++) if (sightFlags(ow, o, o.x + dx * i, o.y + dy * i) & ~1) return 0;
    const f = sightFlags(ow, o, o.x + dx * d, o.y + dy * d);                // GetCollisionAtCoords: the first of impassable, elevation, object
    return (f & 2) || (f & 4) || !(f & 8) ? 0 : d;
  }
  /** CheckForTrainersWantingBattle: the first trainer (object order) that sees the player starts its approach -> true */
  function spotCheck(ow, S) {
    if (!hooks.canSpot) return false;
    for (const o of ow.objs) {
      if (!o.vis || o.hidden || o.gone || o.mv || !(o.tt === TT_NORMAL || o.tt === TT_BURIED) || ow.calm.includes(o.id)) continue;
      const tb = sightBattle(o);
      if (!tb || flagGet(S, ops.trainerFlag(tb.trainer)) || !hooks.canSpot(tb, o)) continue;
      for (const dir of o.tt === TT_NORMAL ? [o.dir] : ['down', 'up', 'left', 'right']) {
        const d = sightDistance(ow, o, dir);
        if (d > 0) { beginSight(ow, o, dir, d, tb); return true; }
      }
    }
    return false;
  }
  const walks = (dir, n, frames) => Array.from({ length: Math.max(0, n) }, () => ({ kind: 'walk', dir, frames, tiles: 1 }));
  function beginSight(ow, o, dir, d, tb) {
    o.dir = dir;
    const n = d - 1;                                                         // tTrainerRange: the tiles it walks (it stops beside the player)
    const song = hooks.encounterMusic ? hooks.encounterMusic(tb.trainer) | 0 : 0;   // PlayTrainerEncounterMusic, with the "!"
    if (song > 0) { ow.music = song; ow.encMusic = true; }
    ow.sight = { id: o.id, trainer: tb.trainer, dir, n, phase: 'excl' };
    if (ops.engine === 'frlg' && dir === 'down' && n > 2) {                 // FRLG: the camera scrolls up to a trainer offscreen above
      ow.sight.phase = 'camUp';
      ow.cam.mv = { seq: walks('up', n - 1, CAM_FRAMES), i: 0, a: null };
    } else o.emote = { e: '!', t: EXCL_FRAMES };
    ow.events.push({ type: 'sight', obj: o.id, trainer: tb.trainer, dist: d, dir, song });
  }
  /** one frame of a sighted trainer's approach (Task_RunTrainerSeeFuncList) */
  function sightStep(ow, S) {
    const s = ow.sight, o = ow.objs.find((q) => q.id === s.id);
    if (!o || !o.vis) { ow.sight = null; return; }
    if (s.phase === 'camUp') { if (!ow.cam.mv) { o.emote = { e: '!', t: EXCL_FRAMES }; s.phase = 'camExcl'; } return; }
    if (s.phase === 'camExcl') { if (!o.emote) { ow.cam.mv = { seq: walks('down', s.n - 1, CAM_FRAMES), i: 0, a: null }; s.phase = 'camDown'; } return; }
    if (s.phase === 'camDown') { if (!ow.cam.mv) { ow.cam.x = 0; ow.cam.y = 0; s.phase = 'excl'; } return; }
    if (s.phase === 'excl') { if (!o.emote) { s.phase = 'walk'; if (s.n > 0) o.mv = { seq: walks(s.dir, s.n, SIGHT_WALK), i: 0, a: null }; } return; }
    if (s.phase === 'walk' && !o.mv) {
      ow.sight = null;
      if (ops.engine !== 'frlg') ow.player.dir = OPP[s.dir];               // Emerald turns the player to the trainer; FireRed's line is commented out
      ow.events.push({ type: 'sighted', obj: o.id, trainer: s.trainer });
      start(ow, S, o.script, { object: o.id }, { talked: o.id, facing: DIR_CODE[ow.player.dir] });   // its trainerbattle, as if talked to
    }
  }

  /* ---- free roam ---- */
  function warpTo(ow, S, w) {
    // [story:full-2] a warp into map 127.127 goes where the last setdynamicwarp said (an elevator); none set: a wall
    if (w.destGroup === 127 && w.destNum === 127) {
      const dw = S.dynWarp;
      if (!dw || !inArea(ow.area, dw)) { ow.events.push(dw ? { type: 'bump', why: 'area', to: { group: dw.group, num: dw.num } } : { type: 'bump', why: 'wall' }); return false; }   // [playtest:edge] + where it leads
      ow.pending = { warp: { group: dw.group, num: dw.num, warpId: dw.warpId, x: dw.x, y: dw.y } };
      return true;
    }
    const dest = { group: w.destGroup, num: w.destNum };
    if (!inArea(ow.area, dest)) { ow.events.push({ type: 'bump', why: 'area', to: dest }); return false; }
    ow.pending = { warp: { group: dest.group, num: dest.num, warpId: w.warpId, x: -1, y: -1 } };
    return true;
  }
  function tryStep(ow, S, dir, run = false) {
    ow.surf = surfOn(S);   // [story:surf]
    const p = ow.player, [dx, dy] = DXY[dir], m = mapOf(ow.map);
    p.dir = dir;
    const nx = p.x + dx, ny = p.y + dy;
    if (!m.inside(nx, ny)) {
      const here = warpAt(ow, p.x, p.y);
      if (here) { warpTo(ow, S, here); return; }
      const c = mapConnections(rom, ops, ow.map.group, ow.map.num).find((k) => k.dir === dir);
      if (!c || !inArea(ow.area, c)) { ow.events.push(c ? { type: 'bump', why: 'area', to: { group: c.group, num: c.num } } : { type: 'bump', why: 'edge' }); return; }
      const cm = world.map(c.group, c.num);
      let tx = nx, ty = ny;
      if (dir === 'up') { ty = cm.height - 1; tx = nx - c.offset; } else if (dir === 'down') { ty = 0; tx = nx - c.offset; } else if (dir === 'left') { tx = cm.width - 1; ty = ny - c.offset; } else { tx = 0; ty = ny - c.offset; }
      if (!cm.inside(tx, ty) || cm.collision[ty * cm.width + tx]) { ow.events.push({ type: 'bump', why: 'edge' }); return; }
      load(ow, S, { group: c.group, num: c.num }, tx - dx, ty - dy, dir);
      p.walk = { dir, t: 0, frames: run ? RUN_FRAMES : WALK_FRAMES, tiles: 1 };
      fxBegin(ow, p);
      return;
    }
    const beh = m.behavior[ny * m.width + nx], ledge = ops.ledges && ops.ledges[beh];
    if (ledge) { if (ledge === dir && m.inside(nx + dx, ny + dy) && !blockedAt(ow, nx + dx, ny + dy)) { p.walk = { dir, t: 0, frames: 32, tiles: 2, jump: true }; fxBegin(ow, p); } else ow.events.push({ type: 'bump', why: 'ledge' }); return; }
    // [story:johto-rockets] a one-way wall (GetCollisionAtCoords' directional check): the step leaves through the cell's own blocked edge, or enters
    // the next cell through its blocked edge (ops.blockedEdges; a cell a script has laid (ow.tiles) keeps none)
    if (ops.blockedEdges && edgeBlocked(ow, m, p.x, p.y, dir, false) || ops.blockedEdges && edgeBlocked(ow, m, nx, ny, dir, true)) { ow.events.push({ type: 'bump', why: 'wall' }); return; }
    const dw = warpAt(ow, nx, ny);
    // [story:johto-2] STRENGTH (pokeemerald TryPushBoulder): with the ROM's FLAG_SYS_USE_STRENGTH set (the boulder's own field script sets it), walking
    // into a pushable boulder (ops.strength.gfx) moves it one tile on if that tile is free; the player stays (the next step walks on)
    { const ob = objAt(ow, nx, ny);
      if (ob && ops.strength && ops.strength.gfx.includes(ob.gfx) && flagGet(S, ops.strength.flag)) {
        const bx = nx + dx, by = ny + dy;
        if (m.inside(bx, by) && !blockedAt(ow, bx, by) && !warpAt(ow, bx, by)) { ob.x = bx; ob.y = by; ow.events.push({ type: 'push', id: ob.id }); } else ow.events.push({ type: 'bump', why: 'boulder' });
        return;
      } }
    if (blockedAt(ow, nx, ny)) {
      if (dw && !objAt(ow, nx, ny) && !lockedDoor(ow, nx, ny)) { warpTo(ow, S, dw); return; }   // a door: walked into
      const here = warpAt(ow, p.x, p.y);
      if (here) { warpTo(ow, S, here); return; }                                      // a mat: pressed against the wall it lies on
      // [story:k3] STRENGTH: with its field flag set (the boulder's own ROM script sets it), a pushable boulder walked into slides one tile on
      const bo = objAt(ow, nx, ny), bx = nx + dx, by = ny + dy;
      if (bo && bo.gfx === ops.boulderGfx && ops.strengthFlag && flagGet(S, ops.strengthFlag) && m.inside(bx, by) && !blockedAt(ow, bx, by) && !warpAt(ow, bx, by)) {
        bo.x = bx; bo.y = by; ow.events.push({ type: 'boulder', id: bo.id, x: bx, y: by }); return;
      }
      ow.events.push({ type: 'bump', why: 'wall' }); return;
    }
    p.walk = { dir, t: 0, frames: run ? RUN_FRAMES : WALK_FRAMES, tiles: 1 };
    fxBegin(ow, p);
  }
  function stepDone(ow, S) {
    const p = ow.player, m = mapOf(ow.map);
    // ObjectEventUpdateElevation: the cell's elevation, 0 included, unless this cell or the one left is 15 (a bridge keeps the height it had)
    if (m.inside(p.x, p.y)) { const e = m.elevation[p.y * m.width + p.x], [dx, dy] = DXY[p.dir], px = p.x - dx, py = p.y - dy, pe = m.inside(px, py) ? m.elevation[py * m.width + px] : 0; if (e !== 15 && pe !== 15) p.z = e; }
    // the game's order (ProcessPlayerFieldInput): a trainer who sees the player first (CheckForTrainersWantingBattle), then TryStartStepBasedScript:
    // a coord event on the tile, then the warp on it (SoulGold's Route 31 gate puts its Violet City set-up script on the warp tile itself)
    if (spotCheck(ow, S)) { ow.justWarped = false; return; }
    const ce = (m.events.coords || []).map((c, i) => ({ ...c, i })).filter((c) => c.x === p.x && c.y === p.y && (c.elevation === 0 || c.elevation === p.z || p.z === 0));
    for (const c of ce) {
      const s = addrOf(c.script);
      if (!(s > 0)) continue;
      if (c.trigger === 0 || varRaw(S, c.trigger) === (c.index & 0xffff)) {
        // (the Nugget Bridge fix) a step trigger whose battle the story refused a moment ago (NOT YET: the Rocket at the bridge's end, whose stage is the
        // next chapter's) is not played again: the player steps back off it with the story's note, and the ROM's lines before that battle (the prize,
        // "join Team Rocket") are not repeated on every step
        if (hooks.holdCoord && hooks.holdCoord(ow, S, c.i)) { ow.justWarped = false; stepBack(ow, p.dir); ow.events.push({ type: 'held', coord: c.i, map: { ...ow.map } }); return; }
        ow.justWarped = false; ow.stepIn = p.dir; start(ow, S, s, { coord: c.i }); return;
      }
    }
    const w = warpAt(ow, p.x, p.y);
    if (w && !ow.justWarped) { warpTo(ow, S, w); return; }
    ow.justWarped = false;
    // [ow-wild] nothing started on the cell: the step is complete (the ROM checks wild Pokemon here: field_control_avatar.c, after the step scripts)
    if (m.inside(p.x, p.y)) ow.events.push({ type: 'stepped', map: { ...ow.map }, x: p.x, y: p.y, beh: m.behavior[p.y * m.width + p.x], ...(p.ran ? { run: true } : {}) /* (dexnav) */ });
  }
  function interact(ow, S) {
    const p = ow.player, [dx, dy] = DXY[p.dir], m = mapOf(ow.map);
    let fx = p.x + dx, fy = p.y + dy;
    let o = objAt(ow, fx, fy);
    if (!o && m.inside(fx, fy) && m.behavior[fy * m.width + fx] === ops.counterBehavior) o = objAt(ow, fx + dx, fy + dy);
    if (o) { if (o.script > 0) { start(ow, S, o.script, { object: o.id }, { talked: o.id, facing: DIR_CODE[p.dir] }); } return; }
    const want = { up: 1, down: 2, right: 3, left: 4 }[p.dir];
    const bgs = m.events.bgs || [];
    for (let i = 0; i < bgs.length; i++) {
      const b = bgs[i];
      if (b.x === fx && b.y === fy && b.kind <= 4 && (b.kind === 0 || b.kind === want)) { const s = addrOf(b.data); if (s > 0) start(ow, S, s, { bg: i }, { facing: DIR_CODE[p.dir] }); return; }
    }
  }
  function start(ow, S, addr, trig, ctx = {}) {
    const vm = vmOf(ow, S);
    vm.start(addr, ctx);
    ow.trig = trig; ow.ff = false;
    let ids = beatsOf.match(ow.map, trig, addr) || [];
    // [story:johto-2] one ROM trigger that is several beats (Whitney's object: her battle, then her Plainbadge; Jasmine's at the Lighthouse: the
    // errand, then the medicine): the first not yet seen whose `requires` are all seen is the one playing; none ready: no new beat (the ROM's own
    // script still runs: Whitney sobbing before her badge)
    if (ids.length > 1) {
      const ready = ids.filter((id) => { const b = beatsOf.byId(id); return b && (b.requires || []).every((r) => S.seen.includes(r)); });
      const one = ready.find((id) => !S.seen.includes(id));
      ids = one ? [one] : [];
    }
    // [story:johto-2] a ROM script runs whenever its trigger fires, and its own ROM checks may end it at once (Goldenrod's friend scene: var 0x40DE == 6
    // from Route 34 on, the scene itself waits for Whitney's flag; Chuck's wife before his badge: "you can't use Fly without this city's Gym Badge"):
    // it is that beat only once the beats it requires are seen
    ids = ids.filter((id) => { const b = beatsOf.byId(id); return !b || S.seen.includes(id) || (b.requires || []).every((r) => S.seen.includes(r)); });
    for (const id of ids) {
      if (!S.seen.includes(id)) { S.seen.push(id); S.snaps[id] = { vars: { ...S.vars }, flags: { ...S.flags }, at: { map: { ...ow.map }, x: ow.player.x, y: ow.player.y, dir: ow.player.dir } }; ow.events.push({ type: 'seen', beat: id }); }
    }
    ow.events.push({ type: 'script', addr, trig });
    advance(ow, S);
  }
  /** run the VM until it waits; set up what that wait shows (a delay's count, a choice's box, the message box closing at the end) */
  function advance(ow, S) {
    const vm = vmOf(ow, S);
    const w = vm.run();
    refreshFlags(ow, S);
    if (w) {
      if (w.kind === 'delay') ow.delay = w.frames;
      else if (w.kind === 'sound') ow.delay = w.frames;
      else if (w.kind === 'choice') {
        ow.choice = { kind: w.choice, cur: w.def | 0, list: w.list, x: w.x, y: w.y, noB: !!w.noB, ...(w.values ? { values: w.values.slice(), n: w.values.length } : {}), ...(w.texts ? { texts: w.texts.slice() } : {}), ...(w.labels ? { labels: w.labels.slice() } : {}) };   // [story:parts] texts: a dynmultichoice's ROM rows
        const rows = w.choice === 'multi' && !w.texts ? multiRows(w.list) : null;   // [story:parts] a ROM multichoice list's rows
        if (rows) { ow.choice.texts = rows; ow.choice.n = rows.length; }
      }
      else if (w.kind === 'stop') { ow.events.push({ type: 'stop', pc: w.pc, op: w.op }); vm.resume(); end(ow); }
      else if (w.kind === 'warp') { vm.resume(); end(ow); }
      else if (w.kind === 'demo') startDemo(ow, w);                         // [teach]
      else if (w.kind === 'credits') { ow.credits = true; ow.events.push({ type: 'credits' }); }   // [credits] the story plays them (story_mode.js); the wait ends when it clears ow.credits
      else if (w.kind === 'slots') { ow.slots = true; ow.events.push({ type: 'slots', machine: w.machine }); }   // (slots) the story plays it; the wait ends when it clears ow.slots
      else if (w.kind === 'vflip') { ow.voltorb = true; ow.events.push({ type: 'vflip' }); }   // (vflip) the story plays Voltorb Flip; the wait ends when it clears ow.voltorb
    } else end(ow);
  }
  function end(ow) {
    delete ow.boxes;                                                    // (corner) a box the script left up goes with it
    if (ow.demo) clearDemo(ow);                                         // [teach]
    ow.msg = null; ow.choice = null; ow.monpic = null; ow.trig = null; ow.ff = false; ow.events.push({ type: 'scriptEnd' });
    if (ow.encMusic) { ow.music = ow.savedBgm || ow.mapMusic; ow.encMusic = false; }
    // a script that ends with the screen faded out went to a screen this site does not draw (SoulGold's clock setting, special 0xA5): the game comes
    // back from such a screen by reloading the map, which fades in -- so the picture fades back in (a warp in flight keeps its own fade)
    if (ow.fade.target === FADE_STEPS && !(ow.pending && ow.pending.warp)) ow.fade.target = 0;
  }
  // [teach] begin -- THE CATCHING DEMONSTRATION (catch_demo.js): a script's tutorial-battle special (the VM waits { kind: 'demo' }) plays here, in the
  // overworld: the wild Pokemon in the ROM picture window, the ROM's battle lines (their own buffer codes: the Pokemon, the ball), the ROM ball thrown
  // from the person next to the player (the one whose script it is: the old man), the cry, the wobbles, the click, the song the caught line plays.
  // The wait ends when the demonstration does; START (skip), a headless run and a dry run end it at once. Nothing it shows changes the story state.
  function startDemo(ow, w) {
    const p = ow.player, by = ow.objs.find((o) => o.vis && !o.hidden && Math.abs(o.x - p.x) + Math.abs(o.y - p.y) === 1);
    ow.demo = demoStart(w, by ? by.id : PLAYER);
    ow.demo.music0 = ow.music;
    ow.events.push({ type: 'audio', kind: 'cry', id: ow.demo.species });
    demoMsg(ow);
  }
  /** the message of the demonstration's step (a battle line with its buffer codes), or none while the ball flies */
  function demoMsg(ow) {
    const d = ow.demo, step = DEMO_STEPS[d.step], key = { appear: 'appeared', what: 'what', used: 'used', throw: 'used' /* the line stays while the ball flies */, gotcha: 'gotcha' }[step];
    const addr = key ? d.text[key] | 0 : 0;
    if (!addr) { ow.msg = null; return; }
    if (ow.msg && ow.msg.addr === addr) return;
    const nm = (b) => (hooks.name ? hooks.name(b) : '');
    ow.msg = { addr, bufs: [], color: 0, sign: 0, sc: 0, ch: 0, buf: { [ops.catchDemo.bufMon]: nm({ species: d.species }), [ops.catchDemo.bufItem]: nm({ item: d.item }) } };
    if (step === 'gotcha' && d.song > 0) { ow.music = d.song; ow.events.push({ type: 'audio', kind: 'bgm', id: d.song }); }   // the line's own {PLAY_BGM}
  }
  function demoTick(ow) {
    const d = ow.demo, was = d.step;
    demoFrame(d, !ow.msg || msgDone(ow));
    if (demoOver(d)) { clearDemo(ow); return; }
    if (d.step !== was || !ow.msg) demoMsg(ow);
  }
  function clearDemo(ow) { const d = ow.demo; ow.demo = null; ow.msg = null; if (d && d.music0 !== undefined && ow.music === d.song && d.song > 0) ow.music = d.music0; }
  // [teach] end
  const running = (ow) => !ow.vm.done || !!ow.vm.wait;
  const screensOf = (ow) => (ow.msg ? textScreens(rom, ops, ow.msg.addr, namesFor(ow)) : null);
  function namesFor(ow) {
    const nm = env.names ? env.names() : {};
    const str = (ow.msg.bufs || []).map((b) => (b && hooks.name ? hooks.name(b) : ''));
    return { player: nm.player || '', rival: nm.rival || '', str, ...(ow.msg.buf ? { buf: ow.msg.buf } : {}) };   // [teach] a battle line's buffer codes
  }
  const msgDone = (ow) => { const sc = screensOf(ow); if (!sc) return true; return ow.msg.sc >= sc.length - 1 && ow.msg.ch >= screenLen(sc[sc.length - 1]); };
  const screenDone = (ow) => { const sc = screensOf(ow); return !sc || ow.msg.ch >= screenLen(sc[Math.min(ow.msg.sc, sc.length - 1)]); };
  /** is the VM's wait over (the frame-driven waits; a button or a choice is the player's)? */
  function waitOver(ow) {
    const w = ow.vm.wait;
    if (!w) return true;
    switch (w.kind) {
      case 'text': return msgDone(ow);
      case 'move': return !moving(ow, w.obj);
      case 'fade': return ow.fade.level === ow.fade.target;
      case 'delay': case 'sound': return ow.delay <= 0;
      case 'door': return !ow.door || ow.door.t <= 0;
      case 'demo': return !ow.demo;                                     // [teach] the demonstration has ended
      case 'credits': return !ow.credits;                               // [credits] the end credits have ended
      case 'slots': return !ow.slots;                                   // (slots) the slot machine was left
      case 'vflip': return !ow.voltorb;                                  // (vflip) the Voltorb Flip board was left
      default: return false;
    }
  }

  /* ---- one frame ---- */
  function frame(ow, S, held) {
    ow.tick = (ow.tick + 1) >>> 0;
    if (ow.fade.level !== ow.fade.target) ow.fade.level += ow.fade.level < ow.fade.target ? 1 : -1;
    if (ow.pending && ow.pending.warp) {
      if (ow.fade.target !== FADE_STEPS) { ow.fade.target = FADE_STEPS; ow.fade.color = 'black'; }
      ow.startQ = false;                                                               // a warp under way: a START pressed on its last step is dropped
      if (ow.fade.level >= FADE_STEPS) {
        const w = ow.pending.warp; ow.pending = null;
        const dm = world.map(w.group, w.num);
        let x = w.x, y = w.y;
        if (w.warpId !== 255 && dm.events.warps[w.warpId]) { x = dm.events.warps[w.warpId].x; y = dm.events.warps[w.warpId].y; }
        if (!(x >= 0 && y >= 0)) { x = dm.events.warps[0] ? dm.events.warps[0].x : 0; y = dm.events.warps[0] ? dm.events.warps[0].y : 0; }
        load(ow, S, w, x, y, ow.player.dir);
        ow.justWarped = true;
        ow.fade.target = 0;
      }
      return;
    }
    if (ow.delay > 0) ow.delay--;
    if (ow.door && ow.door.t > 0) ow.door.t--;
    for (const o of [ow.player, ow.cam, ...ow.objs]) { stepMove(o, ow); if (o.emote && !o.mv) { o.emote.t--; if (o.emote.t <= 0) o.emote = null; } }
    if (ow.sight) { sightStep(ow, S); if (ow.sight) return; }
    const p = ow.player;
    if (p.walk) { p.walk.t++; if (p.walk.t >= p.walk.frames) { const [dx, dy] = DXY[p.walk.dir], px = p.x, py = p.y, from = [p.x, p.y], jump = !!p.walk.jump; p.ran = p.walk.frames === RUN_FRAMES; /* (dexnav) a running step */ p.x += dx * p.walk.tiles; p.y += dy * p.walk.tiles; p.walk = null; fxFinish(ow, p, from, jump); stepDone(ow, S, px, py); } }
    fxTick(ow);
    if (ow.msg) {   // [options] the TEXT SPEED setting: MID is the letter a frame it always was, SLOW one every other frame, FAST three a frame
      const sc = screensOf(ow), cur = sc[Math.min(ow.msg.sc, sc.length - 1)], len = screenLen(cur);
      if (ow.msg.ch < len) {
        if (ow.ff) ow.msg.ch = len;
        else if (textSpeed === 'inst') ow.msg.ch = len;                              // [optguide] INST: the whole page at once
        else if (textSpeed === 'fast') ow.msg.ch = Math.min(len, ow.msg.ch + 3 * TEXT_RATE);
        else if (textSpeed === 'slow') { ow.msg.tk = ((ow.msg.tk | 0) + 1) & 1; if (ow.msg.tk) ow.msg.ch += TEXT_RATE; }
        else ow.msg.ch += TEXT_RATE;
      }
    }
    if (running(ow)) {
      ow.startQ = false;                                                               // a script took over (the step's coord event, a trigger): no menu
      if (ow.demo) demoTick(ow);                                        // [teach]
      if (ow.vm.wait && waitOver(ow)) { vmOf(ow, S).resume(); advance(ow, S); }
      else if (!ow.vm.wait) advance(ow, S);
      return;
    }
    if (p.walk) return;                                                                // mid-step: a START pressed now waits for the step's end
    if (ow.pending || ow.fade.level !== ow.fade.target) { ow.startQ = false; return; } // a warp / fade: the field is locked, nothing is kept
    // nothing runs: a trainer who sees the player (ProcessPlayerFieldInput: CheckForTrainersWantingBattle first), the map's ON_FRAME table, then a
    // START pressed during the step just ended (the menu), then the held direction keeps walking
    if (spotCheck(ow, S)) { ow.startQ = false; return; }
    for (const e of mapScripts(rom, ops, ow.map.group, ow.map.num)) if (e.type === 2) {
      const i = e.table.findIndex((r) => varRaw(S, r.var) === r.value);
      if (i >= 0 && e.table[i].script > 0) { ow.startQ = false; start(ow, S, e.table[i].script, { mapScript: { type: 2, var: e.table[i].var, value: e.table[i].value } }); return; }
    }
    if (ow.startQ) { ow.startQ = false; ow.events.push({ type: 'menu' }); return; }
    if (held && held.dir && !ow.hold) tryStep(ow, S, held.dir, autorun ? !held.b : !!held.b);   // [optguide] AUTORUN: B held walks
  }
  let owSpeed = 1;                                                                   // [owspeed] OW SPEED 1..4 (story_mode.js sets it each frame)
  let autorun = false;                                                               // [optguide] AUTORUN (story_mode.js sets it from OPTIONS each frame)
  let textSpeed = 'mid';                                                             // [options] TEXT SPEED (story_mode.js sets it from OPTIONS each frame)
  function tick(ow, S, held = null) {
    ow.events = [];
    ow.ff = running(ow) && !!(held && held.b);
    const n = ow.ff ? FAST : held && held.r ? 1 : owSpeed;                          // [owspeed] OW SPEED: frames a tick (R held: 1x)
    for (let i = 0; i < n; i++) frame(ow, S, held);
    try { const m = mapOf(ow.map), p = ow.player; ow.onWater = !!(m.inside(p.x, p.y) && isWater(m, p.y * m.width + p.x)); } catch (_e) { ow.onWater = false; }   // [surfmus] surfing now
    return ow.events;
  }
  function press(ow, S, action) {
    ow.events = [];
    if (ow.pending || ow.sight) return ow.events;                            // a trainer walking up: the player has no control
    if (running(ow)) {
      if (action === 'start') { skip(ow, S); return ow.events; }
      if (ow.choice && ow.vm.wait && ow.vm.wait.kind === 'choice' && (!ow.msg || msgDone(ow))) {
        const C = ow.choice, n = C.kind === 'yesno' ? 2 : Math.max(1, C.n || 1);
        if (action === 'up' || action === 'down') { C.cur = (C.cur + n + (action === 'up' ? -1 : 1)) % n; return ow.events; }
        if (action === 'a' || (action === 'b' && !C.noB)) {
          const ans = C.kind === 'yesno' ? (action === 'a' && C.cur === 0 ? 1 : 0) : (action === 'b' ? 127 : C.cur);
          // the chapter's maps hold the scene too (playtest B1: Oak's "Would you rather catch your first POKeMON?" YES runs a script warp to maps off the
          // chapter, where a run soft-locks): an answer whose branch warps off the area is refused like a step off it, the choice stays open
          const off = C.kind === 'yesno' && ow.area ? leavesArea(ow, S, ans) : null;
          if (off) { C.cur = ans ? 1 : 0; ow.events.push({ type: 'bump', why: 'area', to: off, choice: true }); return ow.events; }
          if (C.list === 'listMenu') ow.listCur = C.cur;               // [playtest:listmenu] the list comes back with the cursor where it was
          ow.choice = null; vmOf(ow, S).resume(ans); advance(ow, S);
        }
        return ow.events;
      }
      if (action !== 'a' && action !== 'b') return ow.events;
      if (ow.demo && (!ow.msg || msgDone(ow))) { if (demoPress(ow.demo)) clearDemo(ow); else demoMsg(ow); return ow.events; }   // [teach] a printed line goes on
      if (ow.msg && !screenDone(ow)) { const sc = screensOf(ow); ow.msg.ch = screenLen(sc[Math.min(ow.msg.sc, sc.length - 1)]); return ow.events; }
      if (ow.msg && !msgDone(ow)) { ow.msg.sc++; ow.msg.ch = 0; return ow.events; }
      if (ow.vm.wait && ow.vm.wait.kind === 'button') { vmOf(ow, S).resume(); advance(ow, S); }
      return ow.events;
    }
    if (ow.fade.level !== ow.fade.target) return ow.events;                    // a fade: the field is locked (nothing is kept for later)
    // START mid-step (1.0.3, the owner: "the ability to use the menu while walking in story mode"): kept, and the menu opens on the frame the step
    // ends -- unless that step starts a ROM script, a warp or a fade, which drop it (frame() above; the order is the ROM's, pokefirered
    // field_control_avatar.c ProcessPlayerFieldInput: the map's ON_FRAME scripts and the step's coord event / warp come before the START menu). A held
    // direction does not stop it: the next step waits for the menu.
    if (ow.player.walk) { if (action === 'start') ow.startQ = true; return ow.events; }
    if (DXY[action]) { tryStep(ow, S, action); return ow.events; }
    if (action === 'a') { interact(ow, S); return ow.events; }
    if (action === 'start') { ow.events.push({ type: 'menu' }); return ow.events; }
    if (action === 'select') { ow.events.push({ type: 'chronicle' }); return ow.events; }
    return ow.events;
  }
  /** Does answering the open choice `ans` run the script into a warp off the chapter's area (-> that map, else null)? A dry run on a copy (no hook is called: no item, no
   *  Pokemon, no native screen), every wait done at once, up to a warp, a battle, another choice or the end. */
  let dry = false;
  function leavesArea(ow, S, ans) {
    let o2, S2;
    try { o2 = structuredClone({ ...ow, events: [] }); S2 = structuredClone(S); } catch (_e) { return false; }
    dry = true;
    try {
      o2.choice = null; vmOf(o2, S2).resume(ans); advance(o2, S2);
      for (let n = 0; n < 2000 && running(o2); n++) {
        if (o2.pending && o2.pending.warp) break;
        const w = o2.vm.wait;
        if (w && (w.kind === 'choice' || w.kind === 'battle')) break;
        if (w) {
          if (w.kind === 'move') instantMoves(o2);
          if (w.kind === 'fade') o2.fade.level = o2.fade.target;
          o2.delay = 0; if (o2.door) o2.door.t = 0; if (o2.demo) clearDemo(o2); o2.credits = false; o2.slots = false;   // [credits] (slots)
          if (o2.msg) { const sc = screensOf(o2); o2.msg.sc = sc.length - 1; o2.msg.ch = screenLen(sc[sc.length - 1]); }
          vmOf(o2, S2).resume();
        }
        advance(o2, S2);
      }
      const w = o2.pending && o2.pending.warp;
      return w && !inArea(ow.area, w) ? { group: w.group, num: w.num } : null;   // [playtest:edge] the map it leads to
    } catch (_e) { return null; } finally { dry = false; }
  }
  /** START in a scene: the script runs on with every wait done at once -- every setvar, setflag, givemon and additem still happens -- up to a
   *  choice (the player answers it), a battle (the hand-off), a warp or the end. */
  function skip(ow, S) {
    const vm = vmOf(ow, S);
    for (let n = 0; n < 400 && running(ow); n++) {
      const w = ow.vm.wait;
      if (w && (w.kind === 'choice' || w.kind === 'battle')) { if (w.kind === 'choice' && ow.msg) { const sc = screensOf(ow); ow.msg.sc = sc.length - 1; ow.msg.ch = screenLen(sc[sc.length - 1]); } break; }
      if (w && (w.kind === 'credits' || w.kind === 'slots' || w.kind === 'vflip')) break;     // [credits] START skips the scene up to the credits (and the slot machine); they have their own START
      if (w) {
        if (w.kind === 'move') instantMoves(ow);
        if (w.kind === 'fade') ow.fade.level = ow.fade.target;
        ow.delay = 0; if (ow.door) ow.door.t = 0;
        if (ow.demo) clearDemo(ow);                                     // [teach] START: the demonstration is done at once
        if (ow.msg) { const sc = screensOf(ow); ow.msg.sc = sc.length - 1; ow.msg.ch = screenLen(sc[sc.length - 1]); }
        vm.resume();
      }
      advance(ow, S);
      if (ow.pending && ow.pending.warp) break;
    }
    instantMoves(ow);
    if (!running(ow)) { ow.fade.level = ow.fade.target; }
    ow.events.push({ type: 'skipped' });
  }
  /** A script run to its end with nothing shown (the migration and the tests): choices answered by `answer(wait)` (default: the ROM's default / YES),
   *  a battle by `battle(wait)` (default 'won'), warps carried out at once. Stops at the end, or at a battle / choice when the answerer returns null. */
  function runHeadless(ow, S, addr, ctx = {}, { answer = null, battle = null, trig = { script: addr }, follow = true } = {}) {
    ow.events = [];
    if (addr > 0) start(ow, S, addr, trig, ctx);
    for (let n = 0; n < 2000; n++) {
      if (ow.pending && ow.pending.warp) {
        const w = ow.pending.warp; ow.pending = null;
        const dm = world.map(w.group, w.num);
        let x = w.x, y = w.y;
        if (w.warpId !== 255 && dm.events.warps[w.warpId]) { x = dm.events.warps[w.warpId].x; y = dm.events.warps[w.warpId].y; }
        load(ow, S, w, x, y, ow.player.dir); ow.fade.level = ow.fade.target = 0;
        if (!follow) return { stop: 'warp' };
      }
      if (ow.pending && ow.pending.battle) { ow.pending = null; }
      if (!running(ow)) {
        if (!follow) return { stop: null };
        // the new map's ON_FRAME table (a warp into the lab starts its scene)
        let hit = null;
        for (const e of mapScripts(rom, ops, ow.map.group, ow.map.num)) if (e.type === 2) { const r = e.table.find((q) => varRaw(S, q.var) === q.value); if (r && r.script > 0) { hit = r; break; } }
        if (!hit) return { stop: null };
        start(ow, S, hit.script, { mapScript: { type: 2, var: hit.var, value: hit.value } });
        continue;
      }
      const w = ow.vm.wait;
      if (!w) { advance(ow, S); continue; }
      if (w.kind === 'choice') { const a = answer ? answer(w, ow) : (w.choice === 'yesno' ? 1 : w.def | 0); if (a === null || a === undefined) return { stop: 'choice', wait: w }; ow.choice = null; vmOf(ow, S).resume(a); advance(ow, S); continue; }
      if (w.kind === 'battle') { const r = battle ? battle(w, ow) : 'won'; if (r === null || r === undefined) return { stop: 'battle', wait: w }; ow.pending = null; if (w.wild && r === 'won') ow.outcome = 1; /* [story:legend] */ vmOf(ow, S).resume({ result: r }); advance(ow, S); continue; }
      if (w.kind === 'move') instantMoves(ow);
      if (w.kind === 'fade') ow.fade.level = ow.fade.target;
      ow.delay = 0; if (ow.door) ow.door.t = 0; if (ow.demo) clearDemo(ow);   // [teach]
      ow.credits = false; ow.slots = false;                             // [credits] a headless run plays no credits (nor slots)
      if (ow.msg) { const sc = screensOf(ow); ow.msg.sc = sc.length - 1; ow.msg.ch = screenLen(sc[sc.length - 1]); }
      vmOf(ow, S).resume(); advance(ow, S);
    }
    return { stop: 'loop' };
  }
  /** the player one tile back the way they came (`d0`: the step's direction), facing back, when that tile is free */
  function stepBack(ow, d0, face = false) {
    const p = ow.player; if (!DXY[d0]) return;
    const [dx, dy] = DXY[d0], bx = p.x - dx, by = p.y - dy;
    if (mapOf(ow.map).inside(bx, by) && !blockedAt(ow, bx, by)) { p.x = bx; p.y = by; p.dir = face ? d0 : OPP[d0]; }
  }
  function battleDone(ow, S, result, caught = false) {
    ow.events = [];
    ow.pending = null;
    if (ow.encMusic) { ow.music = ow.savedBgm || ow.mapMusic; ow.encMusic = false; }        // the map's music again after the battle
    if (result !== 'won' && Number.isInteger(ow.battleObj) && ow.objs.some((o) => o.id === ow.battleObj) && !ow.calm.includes(ow.battleObj)) ow.calm.push(ow.battleObj);   // site choice: no re-spot where you stand
    if (ow.vm.wait && ow.vm.wait.kind === 'battle') {
      // [story:legend] a legendary's battle: won -> the ROM's outcome 1 (B_OUTCOME_WON) for its specialvar; lost -> the scene ends (a white-out)
      if (ow.vm.wait.wild) { if (result === 'won') ow.outcome = caught ? 7 : 1; else result = 'refuse'; }   // [story:k3] 7: B_OUTCOME_CAUGHT (it joined the roster)
      if (result === 'refuse') {
        // a battle refused on a step trigger (a coord event: the rival on the road, Miguel before the fossils) does not let the player through: the
        // player steps back off the trigger tile, as if the way were still barred (the ROM has no way past such a battle but to win it)
        const t = ow.trig;
        if (t && 'coord' in t) stepBack(ow, ow.stepIn || ow.player.dir);
        vmOf(ow, S).resume({ result: 'refuse' }); ow.vm.done = true; ow.vm.wait = null; end(ow);
      }
      else {
        // [playtest:lostback] a trainer battle a step trigger started (Eusine on Cianwood's beach, the rival on Nugget Bridge) lost and left with BACK:
        // the ROM whites out to a Center and the trigger waits on the road; here the player stayed ON the trigger tile, where it never fires again
        // (it fires on a step), and the story waited on a battle nothing offered -- Cianwood's Gym would not fight. The player now stands one step back,
        // facing the tile: the next step onto it plays the scene again. A battle the ROM lets you lose and go on (trainerbattle type 9) is left as it is
        const t = ow.trig, tb = ow.vm.wait.tb, ce = t && 'coord' in t ? (mapOf(ow.map).events.coords || [])[t.coord] : null;
        if (result === 'lost' && ce && ce.x === ow.player.x && ce.y === ow.player.y && !(tb && tb.type === 9)) stepBack(ow, ow.stepIn || ow.player.dir, true);
        vmOf(ow, S).resume({ result }); advance(ow, S);
      }
    }
    return ow.events;
  }
  function enter(S, at, { area = null, fadeIn = true } = {}) {
    const ow = { map: { ...at.map }, player: { x: at.x, y: at.y, dir: at.dir || 'down', z: 0, walk: null, mv: null, hidden: false, emote: null }, objs: [], cam: { x: 0, y: 0, mv: null },
      vm: newRec(), trig: null, msg: null, choice: null, fade: { level: fadeIn ? FADE_STEPS : 0, target: 0, color: 'black' }, monpic: null, delay: 0, door: null, tiles: {},
      music: 0, mapMusic: 0, savedBgm: 0, tick: 0, pending: null, area, events: [], unknown: [], ff: false, justWarped: false, startQ: false, sight: null, calm: [], encMusic: false, battleObj: null };
    load(ow, S, at.map, at.x, at.y, at.dir);
    ow.events = [];
    return ow;
  }

  /* ---- the view ---- */
  function view(ow, S) {
    const p = ow.player;
    const pix = (o) => {
      let x = o.x * 16, y = o.y * 16, walking = false, jump = 0;
      const w = o === p && p.walk ? p.walk : o.mv && o.mv.a && ['walk', 'jump', 'slide'].includes(o.mv.a.kind) ? o.mv.a : null;
      if (w) {
        const [dx, dy] = DXY[w.dir], f = w.t / w.frames, tiles = w.tiles || 1;
        x += Math.round(dx * 16 * tiles * f); y += Math.round(dy * 16 * tiles * f); walking = w.kind !== 'slide';
        if (w.jump || w.kind === 'jump') jump = Math.round(Math.sin(Math.PI * f) * 8 * tiles);
      }
      const inplace = o.mv && o.mv.a && o.mv.a.kind === 'inplace';
      const t = w ? w.t : inplace ? o.mv.a.t : 0, fr = w ? w.frames : inplace ? o.mv.a.frames : 1;
      const frame = (walking || inplace) ? (t < fr / 2 ? (((o.x + o.y) & 1) ? 1 : 2) : 0) : 0;
      return { x, y: y - jump, y0: y, frame };
    };
    const pp = pix(p);
    const cam = { x: pp.x + ow.cam.x * 16 + (ow.cam.mv && ow.cam.mv.a && ow.cam.mv.a.kind === 'walk' ? Math.round(DXY[ow.cam.mv.a.dir][0] * 16 * ow.cam.mv.a.t / ow.cam.mv.a.frames) : 0) - 112,
      y: pp.y + ow.cam.y * 16 + (ow.cam.mv && ow.cam.mv.a && ow.cam.mv.a.kind === 'walk' ? Math.round(DXY[ow.cam.mv.a.dir][1] * 16 * ow.cam.mv.a.t / ow.cam.mv.a.frames) : 0) - 72 };
    const actors = [];
    // (field effects) each actor's OAM priority and subpriority (ObjectEventUpdateSubpriority: SetObjectSubpriorityByElevation(elevation, sprite, 1),
    // the sprite's foot -- its tile's lower edge -- on the screen); scene.js draws the effects in that order among the actors
    const order = (o, q) => { const z = zOf(ow, o); return { prio: ELEV_PRIO[z & 15], sub: subOf(z, q.y0 + 16 - cam.y, 1), foot: q.y0 + 16 }; };
    for (const o of ow.objs) if (o.vis && !o.hidden) {
      const be = berryOf(S, o);                                       // (berry) a tree: its berry and stage (bare soil: not drawn)
      if (be && !be.st) continue;
      const q = pix(o); actors.push({ id: o.id, gfx: o.gfx, dir: o.dir, frame: q.frame, x: q.x, y: q.y, emote: o.emote ? o.emote.e : null, ...order(o, q), ...(be ? { berry: be } : {}) });
    }
    if (!p.hidden) actors.push({ id: PLAYER, player: true, dir: p.dir, frame: pp.frame, x: pp.x, y: pp.y, emote: p.emote ? p.emote.e : null, ...order(p, pp) });
    actors.sort((a, b) => a.y - b.y || (a.player ? 1 : 0) - (b.player ? 1 : 0));
    const fx = fxView(ow, actors, cam);
    let msg = null;
    if (ow.msg) {
      const sc = screensOf(ow), cur = sc[Math.min(ow.msg.sc, sc.length - 1)];
      msg = { screen: cur, shown: ow.msg.ch, more: ow.msg.sc < sc.length - 1 && ow.msg.ch >= screenLen(cur), sign: ow.msg.sign, color: ow.msg.color, addr: ow.msg.addr,
        waiting: (ow.vm.wait && ow.vm.wait.kind === 'button' && msgDone(ow)) || (!!ow.demo && ['appear', 'gotcha'].includes(DEMO_STEPS[ow.demo.step]) && msgDone(ow)) };   // [teach] a demonstration line that waits for A
    }
    let demo = null;                                                     // [teach] the demonstration: its window, the Pokemon (until the ball takes it), the ball
    if (ow.demo) {
      const d = ow.demo, by = d.from === PLAYER ? p : ow.objs.find((o) => o.id === d.from) || p, q = pix(by), win = { ...DEMO_WIN };
      const from = { x: q.x - cam.x + 8, y: q.y - cam.y + 4 }, to = { x: win.x + 32, y: win.y + 40 };
      demo = { species: d.species, mon: d.mon, win, ball: demoBall(d, from, to), step: DEMO_STEPS[d.step] || 'end' };
    }
    return { map: { ...ow.map }, cam, actors, msg, demo, choice: ow.choice && (!ow.msg || msgDone(ow)) ? { ...ow.choice } : null, fade: { ...ow.fade }, monpic: ow.monpic, tick: ow.tick,
      scene: running(ow) || !!ow.sight, music: ow.music, tiles: ow.tiles, fx };
  }
  /** The effects as sprites: { obj, frame, hflip, vflip, x, y (top-left, map pixels), w, h, prio, sub, seq } in draw order (back first). Positions are
   *  the field_effect_helpers.c ones: a tile effect centred on its tile + (8, 8) (the jump landings + (8, 12)), footprints on the tile left, a splash
   *  on its walker's sprite moved down by height / 2 - 4, a ripple at its walker's foot - 2. The actor's sprite is 32 high unless the ROM says less
   *  (the people of both ROMs are 16x32: the walk's frame size). */
  function fxView(ow, actors, cam) {
    if (!FX || !ow.fx || !ow.fx.length) return [];
    const out = [], byId = new Map(actors.map((a) => [a.player ? PLAYER : a.id, a]));
    for (const f of ow.fx) {
      if (f.prints && f.t > 41 && !((f.t - 41) & 1)) continue;               // FadeFootprintsTireTracks_Step1: the flicker
      const T = tplOf(f.obj), st = animAt(T.anim(f.anim), f.seek, f.t), a = f.owner === undefined ? null : byId.get(f.owner);
      let cx, cy, prio = 2, sub;
      if (f.tile) {
        cx = f.x * 16 + 8; cy = f.y * 16 + 8;
        sub = subOf(f.z | 0, cy + T.h / 2 - cam.y, st.cmd === 0 ? 4 : 0);        // UpdateTallGrassFieldEffect: 4 while on its first command
        // UpdateGrassFieldEffectSubpriority: behind an object whose sprite reaches down over it from the tile below
        for (const o of actors) {
          const ox = o.x + 8, oh = 32, oy = o.foot - oh / 2, lyhi = oy - oh / 2, ylo = cy + T.h / 2, yhi = ylo - oh / 2;
          if (cx - T.w / 2 < ox && cx + T.w / 2 > ox && (lyhi < yhi || lyhi < ylo) && oy > yhi && sub <= o.sub) { sub = o.sub + 2; break; }
        }
      } else if (f.prints) { cx = f.x * 16 + 8; cy = f.y * 16 + 8; sub = 149; }
      else if (f.land) { cx = f.x * 16 + 8; cy = f.y * 16 + f.dy; prio = a ? a.prio : ELEV_PRIO[(f.z | 0) & 15]; sub = subOf(f.z | 0, cy + T.h / 2 - cam.y, 0); }   // UpdateJumpImpactEffect
      else if (f.ripple) { cx = f.cx; cy = f.cy; prio = 3; sub = 151; }
      else { if (!a) continue; cx = a.x + 8; cy = a.foot - 16 + (32 >> 1) - 4; prio = a.prio; sub = f.flow ? a.sub : 0; }
      out.push({ obj: f.obj, frame: st.frame, hflip: st.hflip, vflip: st.vflip, x: Math.round(cx - T.w / 2), y: Math.round(cy - T.h / 2), w: T.w, h: T.h, prio, sub, seq: f.seq });
    }
    return out;
  }
  /** play a script in the open (the Chronicle's replay of a beat): as if its trigger had fired */
  function play(ow, S, addr, trig = { script: addr }, ctx = {}) { ow.events = []; if (addr > 0) start(ow, S, addr, trig, ctx); return ow.events; }
  const busy = (ow) => running(ow) || !!ow.sight;
  return { setTextSpeed: (v) => { textSpeed = v === 'slow' || v === 'fast' || v === 'inst' ? v : 'mid'; }, setAutorun: (v) => { autorun = !!v; }, setOwSpeed: (v) => { owSpeed = Number.isInteger(v) && v >= 1 && v <= 4 ? v : 1; }, enter, press, tick, view, battleDone, runHeadless, skip, running, busy, load, instantMoves, objById, play, mapScripts: (m) => mapScripts(rom, ops, m.group, m.num),
    sightDistance: (ow, o, dir) => sightDistance(ow, o, dir), sightBattle };
}
