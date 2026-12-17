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
//   events: { type: 'script', addr, trig } | { type: 'battle', tb } | { type: 'givemon', species, level } | { type: 'audio', kind, id }
//           | { type: 'map', map } | { type: 'bump' } | { type: 'menu' } | { type: 'chronicle' } | { type: 'special', id, meaning } | { type: 'heal' }
//
// env = { rom, ops (story_contract.js OpsTable), world (world_frlg.js / world_rom.js shape: map(g, n)), names() -> { player, rival },
//         hooks: { givemon(species, level, item) -> u16, item(op, id, n) -> u16, special(meaning, id) -> u16, party() -> n, name(kind, id) -> text },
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
// SITE CHOICES (RULES.md "Story"): free roam is limited to the chapter's maps (a step off them does nothing); no wild Pokemon in the story's free
// roam (they are the world map's WILD battles); B held in free roam runs (FireRed's running shoes come later in the ROM's own story).
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module: no DOM, no clock, no storage.

import { createVm, newRec, varGet, varRaw, varSet, flagGet, flagSet, VAR } from './script_vm.js';
import { textScreens, screenLen, FAST, TEXT_RATE } from './scene_screen.js';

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
      vis: !(o.flag && flagGet(S, o.flag)), gone: false, mv: null, walk: null, emote: null, mtype: o.movementType | 0 }));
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
        else if (op === 'add') { o.vis = true; o.gone = false; o.x = o.px; o.y = o.py; }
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
      battle(t) { ow.pending = { battle: t }; ow.events.push({ type: 'battle', tb: t }); },
      introFirst(t) { return !silent && !!hooks.canBattle && !!hooks.canBattle(t); },
      warp(g, n, warpId, x, y) { ow.pending = { warp: { group: g, num: n, warpId, x, y } }; },
      givemon(species, level, item) { if (dry) return 0; const r = hooks.givemon ? hooks.givemon(species, level, item) : 0; ow.events.push({ type: 'givemon', species, level }); return r; },
      item(op, id, n) { if (dry && op !== 'check') return 1; return hooks.item ? hooks.item(op, id, n) : (op === 'check' ? 0 : 1); },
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
        if (meaning === 'seagallop' && ops.seagallop) {
          const k = varRaw(S, ops.seagallop.destVar), t = ops.seagallop;
          if (k >= 0 && k < t.count) { const o = t.table + 4 * k; this.warp(rom[o], rom[o + 1], 255, rom[o + 2], rom[o + 3]); return { kind: 'warp', group: rom[o], num: rom[o + 1], warpId: 255, x: rom[o + 2], y: rom[o + 3], how: 'seagallop' }; }
          return 0;
        }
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
    };
  }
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
  function stepMove(o) {
    const mv = o.mv;
    if (!mv) return;
    if (!mv.a) {
      const a = startAct(o, rom[mv.addr + mv.i]);
      mv.i++;
      if (!a || mv.i > 400) { o.mv = null; return; }
      mv.a = a;
    }
    mv.a.t++;
    if (mv.a.t >= mv.a.frames) { endAct(o, mv.a); mv.a = null; if (ops.movement(rom[mv.addr + mv.i]).kind === 'end') o.mv = null; }
  }
  /** every movement in flight, done at once (skip / headless) */
  function instantMoves(ow) {
    for (const o of [ow.player, ow.cam, ...ow.objs]) {
      if (!o.mv) continue;
      if (o.mv.a) { endAct(o, o.mv.a); o.mv.a = null; }
      for (let k = 0; k < 400; k++) { const a = startAct(o, rom[o.mv.addr + o.mv.i]); o.mv.i++; if (!a) break; endAct(o, a); }
      o.mv = null; o.emote = null;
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

  /* ---- free roam ---- */
  function warpTo(ow, S, w) {
    // [story:full-2] a warp into map 127.127 goes where the last setdynamicwarp said (an elevator); none set: a wall
    if (w.destGroup === 127 && w.destNum === 127) {
      const dw = S.dynWarp;
      if (!dw || !inArea(ow.area, dw)) { ow.events.push({ type: 'bump', why: dw ? 'area' : 'wall' }); return false; }
      ow.pending = { warp: { group: dw.group, num: dw.num, warpId: dw.warpId, x: dw.x, y: dw.y } };
      return true;
    }
    const dest = { group: w.destGroup, num: w.destNum };
    if (!inArea(ow.area, dest)) { ow.events.push({ type: 'bump', why: 'area' }); return false; }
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
      if (!c || !inArea(ow.area, c)) { ow.events.push({ type: 'bump', why: c ? 'area' : 'edge' }); return; }
      const cm = world.map(c.group, c.num);
      let tx = nx, ty = ny;
      if (dir === 'up') { ty = cm.height - 1; tx = nx - c.offset; } else if (dir === 'down') { ty = 0; tx = nx - c.offset; } else if (dir === 'left') { tx = cm.width - 1; ty = ny - c.offset; } else { tx = 0; ty = ny - c.offset; }
      if (!cm.inside(tx, ty) || cm.collision[ty * cm.width + tx]) { ow.events.push({ type: 'bump', why: 'edge' }); return; }
      load(ow, S, { group: c.group, num: c.num }, tx - dx, ty - dy, dir);
      p.walk = { dir, t: 0, frames: run ? RUN_FRAMES : WALK_FRAMES, tiles: 1 };
      return;
    }
    const beh = m.behavior[ny * m.width + nx], ledge = ops.ledges && ops.ledges[beh];
    if (ledge) { if (ledge === dir && m.inside(nx + dx, ny + dy) && !blockedAt(ow, nx + dx, ny + dy)) p.walk = { dir, t: 0, frames: 32, tiles: 2, jump: true }; else ow.events.push({ type: 'bump', why: 'ledge' }); return; }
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
  }
  function stepDone(ow, S) {
    const p = ow.player, m = mapOf(ow.map);
    // ObjectEventUpdateElevation: the cell's elevation, 0 included, unless this cell or the one left is 15 (a bridge keeps the height it had)
    if (m.inside(p.x, p.y)) { const e = m.elevation[p.y * m.width + p.x], [dx, dy] = DXY[p.dir], px = p.x - dx, py = p.y - dy, pe = m.inside(px, py) ? m.elevation[py * m.width + px] : 0; if (e !== 15 && pe !== 15) p.z = e; }
    // the game's order (TryStartStepBasedScript): a coord event on the tile first, then the warp on it (SoulGold's Route 31 gate puts its Violet City
    // set-up script on the warp tile itself)
    const ce = (m.events.coords || []).map((c, i) => ({ ...c, i })).filter((c) => c.x === p.x && c.y === p.y && (c.elevation === 0 || c.elevation === p.z || p.z === 0));
    for (const c of ce) {
      const s = addrOf(c.script);
      if (!(s > 0)) continue;
      if (c.trigger === 0 || varRaw(S, c.trigger) === (c.index & 0xffff)) { ow.justWarped = false; ow.stepIn = p.dir; start(ow, S, s, { coord: c.i }); return; }
    }
    const w = warpAt(ow, p.x, p.y);
    if (w && !ow.justWarped) { warpTo(ow, S, w); return; }
    ow.justWarped = false;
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
        ow.choice = { kind: w.choice, cur: w.def | 0, list: w.list, x: w.x, y: w.y, noB: !!w.noB, ...(w.values ? { values: w.values.slice(), n: w.values.length } : {}), ...(w.texts ? { texts: w.texts.slice() } : {}) };   // [story:parts] texts: a dynmultichoice's ROM rows
        const rows = w.choice === 'multi' && !w.texts ? multiRows(w.list) : null;   // [story:parts] a ROM multichoice list's rows
        if (rows) { ow.choice.texts = rows; ow.choice.n = rows.length; }
      }
      else if (w.kind === 'stop') { ow.events.push({ type: 'stop', pc: w.pc, op: w.op }); vm.resume(); end(ow); }
      else if (w.kind === 'warp') { vm.resume(); end(ow); }
    } else end(ow);
  }
  function end(ow) {
    ow.msg = null; ow.choice = null; ow.monpic = null; ow.trig = null; ow.ff = false; ow.events.push({ type: 'scriptEnd' });
    // a script that ends with the screen faded out went to a screen this site does not draw (SoulGold's clock setting, special 0xA5): the game comes
    // back from such a screen by reloading the map, which fades in -- so the picture fades back in (a warp in flight keeps its own fade)
    if (ow.fade.target === FADE_STEPS && !(ow.pending && ow.pending.warp)) ow.fade.target = 0;
  }
  const running = (ow) => !ow.vm.done || !!ow.vm.wait;
  const screensOf = (ow) => (ow.msg ? textScreens(rom, ops, ow.msg.addr, namesFor(ow)) : null);
  function namesFor(ow) {
    const nm = env.names ? env.names() : {};
    const str = (ow.msg.bufs || []).map((b) => (b && hooks.name ? hooks.name(b) : ''));
    return { player: nm.player || '', rival: nm.rival || '', str };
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
    for (const o of [ow.player, ow.cam, ...ow.objs]) { stepMove(o); if (o.emote && !o.mv) { o.emote.t--; if (o.emote.t <= 0) o.emote = null; } }
    const p = ow.player;
    if (p.walk) { p.walk.t++; if (p.walk.t >= p.walk.frames) { const [dx, dy] = DXY[p.walk.dir], px = p.x, py = p.y; p.x += dx * p.walk.tiles; p.y += dy * p.walk.tiles; p.walk = null; stepDone(ow, S, px, py); } }
    if (ow.msg) { const sc = screensOf(ow), cur = sc[Math.min(ow.msg.sc, sc.length - 1)]; if (ow.msg.ch < screenLen(cur)) ow.msg.ch = ow.ff ? screenLen(cur) : ow.msg.ch + TEXT_RATE; }
    if (running(ow)) {
      ow.startQ = false;                                                               // a script took over (the step's coord event, a trigger): no menu
      if (ow.vm.wait && waitOver(ow)) { vmOf(ow, S).resume(); advance(ow, S); }
      else if (!ow.vm.wait) advance(ow, S);
      return;
    }
    if (p.walk) return;                                                                // mid-step: a START pressed now waits for the step's end
    if (ow.pending || ow.fade.level !== ow.fade.target) { ow.startQ = false; return; } // a warp / fade: the field is locked, nothing is kept
    // nothing runs: the map's ON_FRAME table, then a START pressed during the step just ended (the menu), then the held direction keeps walking
    for (const e of mapScripts(rom, ops, ow.map.group, ow.map.num)) if (e.type === 2) {
      const i = e.table.findIndex((r) => varRaw(S, r.var) === r.value);
      if (i >= 0 && e.table[i].script > 0) { ow.startQ = false; start(ow, S, e.table[i].script, { mapScript: { type: 2, var: e.table[i].var, value: e.table[i].value } }); return; }
    }
    if (ow.startQ) { ow.startQ = false; ow.events.push({ type: 'menu' }); return; }
    if (held && held.dir && !ow.hold) tryStep(ow, S, held.dir, !!held.b);
  }
  function tick(ow, S, held = null) {
    ow.events = [];
    ow.ff = running(ow) && !!(held && held.b);
    const n = ow.ff ? FAST : 1;
    for (let i = 0; i < n; i++) frame(ow, S, held);
    return ow.events;
  }
  function press(ow, S, action) {
    ow.events = [];
    if (ow.pending) return ow.events;
    if (running(ow)) {
      if (action === 'start') { skip(ow, S); return ow.events; }
      if (ow.choice && ow.vm.wait && ow.vm.wait.kind === 'choice' && (!ow.msg || msgDone(ow))) {
        const C = ow.choice, n = C.kind === 'yesno' ? 2 : Math.max(1, C.n || 1);
        if (action === 'up' || action === 'down') { C.cur = (C.cur + n + (action === 'up' ? -1 : 1)) % n; return ow.events; }
        if (action === 'a' || (action === 'b' && !C.noB)) {
          const ans = C.kind === 'yesno' ? (action === 'a' && C.cur === 0 ? 1 : 0) : (action === 'b' ? 127 : C.cur);
          // the chapter's maps hold the scene too (playtest B1: Oak's "Would you rather catch your first POKeMON?" YES runs a script warp to maps off the
          // chapter, where a run soft-locks): an answer whose branch warps off the area is refused like a step off it, the choice stays open
          if (C.kind === 'yesno' && ow.area && leavesArea(ow, S, ans)) { C.cur = ans ? 1 : 0; ow.events.push({ type: 'bump', why: 'area' }); return ow.events; }
          ow.choice = null; vmOf(ow, S).resume(ans); advance(ow, S);
        }
        return ow.events;
      }
      if (action !== 'a' && action !== 'b') return ow.events;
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
  /** Does answering the open choice `ans` run the script into a warp off the chapter's area? A dry run on a copy (no hook is called: no item, no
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
          o2.delay = 0; if (o2.door) o2.door.t = 0;
          if (o2.msg) { const sc = screensOf(o2); o2.msg.sc = sc.length - 1; o2.msg.ch = screenLen(sc[sc.length - 1]); }
          vmOf(o2, S2).resume();
        }
        advance(o2, S2);
      }
      return !!(o2.pending && o2.pending.warp && !inArea(ow.area, o2.pending.warp));
    } catch (_e) { return false; } finally { dry = false; }
  }
  /** START in a scene: the script runs on with every wait done at once -- every setvar, setflag, givemon and additem still happens -- up to a
   *  choice (the player answers it), a battle (the hand-off), a warp or the end. */
  function skip(ow, S) {
    const vm = vmOf(ow, S);
    for (let n = 0; n < 400 && running(ow); n++) {
      const w = ow.vm.wait;
      if (w && (w.kind === 'choice' || w.kind === 'battle')) { if (w.kind === 'choice' && ow.msg) { const sc = screensOf(ow); ow.msg.sc = sc.length - 1; ow.msg.ch = screenLen(sc[sc.length - 1]); } break; }
      if (w) {
        if (w.kind === 'move') instantMoves(ow);
        if (w.kind === 'fade') ow.fade.level = ow.fade.target;
        ow.delay = 0; if (ow.door) ow.door.t = 0;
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
      ow.delay = 0; if (ow.door) ow.door.t = 0;
      if (ow.msg) { const sc = screensOf(ow); ow.msg.sc = sc.length - 1; ow.msg.ch = screenLen(sc[sc.length - 1]); }
      vmOf(ow, S).resume(); advance(ow, S);
    }
    return { stop: 'loop' };
  }
  function battleDone(ow, S, result, caught = false) {
    ow.events = [];
    ow.pending = null;
    if (ow.vm.wait && ow.vm.wait.kind === 'battle') {
      // [story:legend] a legendary's battle: won -> the ROM's outcome 1 (B_OUTCOME_WON) for its specialvar; lost -> the scene ends (a white-out)
      if (ow.vm.wait.wild) { if (result === 'won') ow.outcome = caught ? 7 : 1; else result = 'refuse'; }   // [story:k3] 7: B_OUTCOME_CAUGHT (it joined the roster)
      if (result === 'refuse') {
        // a battle refused on a step trigger (a coord event: the rival on the road, Miguel before the fossils) does not let the player through: the
        // player steps back off the trigger tile, as if the way were still barred (the ROM has no way past such a battle but to win it)
        const t = ow.trig, p = ow.player, d0 = ow.stepIn || p.dir;
        if (t && 'coord' in t && DXY[d0]) { const [dx, dy] = DXY[d0], bx = p.x - dx, by = p.y - dy; if (mapOf(ow.map).inside(bx, by) && !blockedAt(ow, bx, by)) { p.x = bx; p.y = by; p.dir = OPP[d0]; } }
        vmOf(ow, S).resume({ result: 'refuse' }); ow.vm.done = true; ow.vm.wait = null; end(ow);
      }
      else { vmOf(ow, S).resume({ result }); advance(ow, S); }
    }
    return ow.events;
  }
  function enter(S, at, { area = null, fadeIn = true } = {}) {
    const ow = { map: { ...at.map }, player: { x: at.x, y: at.y, dir: at.dir || 'down', z: 0, walk: null, mv: null, hidden: false, emote: null }, objs: [], cam: { x: 0, y: 0, mv: null },
      vm: newRec(), trig: null, msg: null, choice: null, fade: { level: fadeIn ? FADE_STEPS : 0, target: 0, color: 'black' }, monpic: null, delay: 0, door: null, tiles: {},
      music: 0, mapMusic: 0, savedBgm: 0, tick: 0, pending: null, area, events: [], unknown: [], ff: false, justWarped: false, startQ: false };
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
      return { x, y: y - jump, frame };
    };
    const pp = pix(p);
    const cam = { x: pp.x + ow.cam.x * 16 + (ow.cam.mv && ow.cam.mv.a && ow.cam.mv.a.kind === 'walk' ? Math.round(DXY[ow.cam.mv.a.dir][0] * 16 * ow.cam.mv.a.t / ow.cam.mv.a.frames) : 0) - 112,
      y: pp.y + ow.cam.y * 16 + (ow.cam.mv && ow.cam.mv.a && ow.cam.mv.a.kind === 'walk' ? Math.round(DXY[ow.cam.mv.a.dir][1] * 16 * ow.cam.mv.a.t / ow.cam.mv.a.frames) : 0) - 72 };
    const actors = [];
    for (const o of ow.objs) if (o.vis && !o.hidden) { const q = pix(o); actors.push({ id: o.id, gfx: o.gfx, dir: o.dir, frame: q.frame, x: q.x, y: q.y, emote: o.emote ? o.emote.e : null }); }
    if (!p.hidden) actors.push({ id: PLAYER, player: true, dir: p.dir, frame: pp.frame, x: pp.x, y: pp.y, emote: p.emote ? p.emote.e : null });
    actors.sort((a, b) => a.y - b.y || (a.player ? 1 : 0) - (b.player ? 1 : 0));
    let msg = null;
    if (ow.msg) {
      const sc = screensOf(ow), cur = sc[Math.min(ow.msg.sc, sc.length - 1)];
      msg = { screen: cur, shown: ow.msg.ch, more: ow.msg.sc < sc.length - 1 && ow.msg.ch >= screenLen(cur), sign: ow.msg.sign, color: ow.msg.color, addr: ow.msg.addr,
        waiting: (ow.vm.wait && ow.vm.wait.kind === 'button' && msgDone(ow)) };
    }
    return { map: { ...ow.map }, cam, actors, msg, choice: ow.choice && (!ow.msg || msgDone(ow)) ? { ...ow.choice } : null, fade: { ...ow.fade }, monpic: ow.monpic, tick: ow.tick,
      scene: running(ow), music: ow.music, tiles: ow.tiles };
  }
  /** play a script in the open (the Chronicle's replay of a beat): as if its trigger had fired */
  function play(ow, S, addr, trig = { script: addr }, ctx = {}) { ow.events = []; if (addr > 0) start(ow, S, addr, trig, ctx); return ow.events; }
  return { enter, press, tick, view, battleDone, runHeadless, skip, running, load, instantMoves, objById, play, mapScripts: (m) => mapScripts(rom, ops, m.group, m.num) };
}
