// tools/pokemonTactics_rom_test.mjs -- Node + ROM checks of the pokemonTactics ROM-team modules (trainers_rom.js, units.js, field.js, combat.js) and
// stage.manifest.json against "Pokemon SoulGold (v1.1.1).gba". CONTRACT.md §2-§7 and §11 are the spec; every pinned number below is one Step 0 measured
// (CONTRACT.md §11) or a count this file measures and pins (terrain census). TEST-ONLY; writes nothing. Pure ASCII.
//
//   node tools/pokemonTactics_rom_test.mjs            (TACTICS_ROM overrides the ROM path; TACTICS_VERBOSE=1 prints passes)
//
// Groups: A pack + world, B manifest + map checks, C terrain census, D spawns + reachability, E Falkner's party, F units, G combat parity,
// H deterministic AI turn (the CORE foe_ai.js/sim.js when present, else an in-test stub of CONTRACT.md §9 scoring over the real combat).
import fs from 'node:fs';
import crypto from 'node:crypto';
import { makeCounter, mod, tmod, tfile, readRom, sha1, J } from './pokemonTactics_lib.mjs';

const t = makeCounter('pokemonTactics rom');
// ROM strings are never written here as expected values: a decoded name is compared by the SHA-1 of its JSON (UTF-8), so the file holds hashes only
const sha1s = (v) => crypto.createHash('sha1').update(JSON.stringify(v), 'utf8').digest('hex');
const rom = readRom();
const { loadPack } = await mod('tables.js');
const { loadWorld } = await mod('world_rom.js');
const { createBattle } = await mod('engine.js');
const { checkRuleset, battleStats, resolveRuleset } = await mod('rules.js');
const { TRAINER_TABLE } = await mod('trainer_figures.js');
const TR = await tmod('trainers_rom.js');
const U = await tmod('units.js');
const F = await tmod('field.js');
const C = await tmod('combat.js');
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const entry = manifest.stages[0];

/* ------------------------------------------------------------------ A: pack + world */
const pack = loadPack(rom);
t.ok(pack.rom && pack.rom.verified === 'sha256', 'A1 loadPack verified the ROM by sha256', J(pack.rom && { verified: pack.rom.verified, sha: pack.rom.sha256 }));
t.ok(pack.rom && /^8071e2c3/.test(pack.rom.sha256 || ''), 'A2 ROM sha256 starts 8071e2c3', pack.rom && pack.rom.sha256);
const world = loadWorld(rom);
console.log('pack verified', pack.rom.verified, pack.rom.sha256);

/* ------------------------------------------------------------------ B: manifest + map */
{
  const keysOk = (o, allowed) => Object.keys(o).every((k) => allowed.includes(k));
  t.ok(keysOk(manifest, ['schema', 'stages']) && manifest.schema === 1 && manifest.stages.length === 1, 'B1 manifest top-level keys whitelisted', J(Object.keys(manifest)));
  t.ok(keysOk(entry, ['id', 'map', 'rect', 'trainer', 'foeObject', 'entryWarp', 'squad', 'team4', 'checks']), 'B2 stage keys whitelisted', J(Object.keys(entry)));
  t.ok(keysOk(entry.checks, ['size', 'layoutId', 'blocksSha1', 'trainerNameSha1', 'classNameSha1', 'partySize']), 'B3 checks keys whitelisted', J(Object.keys(entry.checks)));
  const h = await F.stageHashes(world, entry);
  console.log('stageHashes', J(h));
  t.eq(h.size, entry.checks.size, 'B4 map 3.5 is 19x21 (manifest size)');
  t.eq(h.size, [19, 21], 'B5 map 3.5 size pinned 19x21');
  t.eq(h.layoutId, entry.checks.layoutId, 'B6 layoutId = manifest (673)');
  t.eq(h.blocksSha1, entry.checks.blocksSha1, 'B7 blocksSha1 = manifest');
  // the same hash computed independently from world.map().blocks with node:crypto
  const m = world.map(3, 5), bytes = []; for (const v of m.blocks) bytes.push(v & 0xff, v >> 8);
  t.eq(sha1(bytes), entry.checks.blocksSha1, 'B8 blocksSha1 independent (node:crypto)');
  const st = F.loadStage(world, entry);
  t.eq([st.raw.w, st.raw.h], [19, 21], 'B9 RawGrid 19x21');
  t.ok(['b', 'c', 'e'].every((k) => Array.isArray(st.raw[k]) && st.raw[k].length === 19 * 21), 'B10 RawGrid b/c/e are plain arrays of w*h');
  t.ok(J(JSON.parse(J(st))) === J(st), 'B11 Stage survives a JSON round trip');
  let same = true; for (let i = 0; i < 19 * 21; i++) if (st.raw.b[i] !== m.behavior[i] || st.raw.c[i] !== m.collision[i] || st.raw.e[i] !== m.elevation[i]) same = false;
  t.ok(same, 'B12 RawGrid copies behavior/collision/elevation unchanged');
  t.eq(st.anchors, { 0: 19 * 19 + 9, 1: 4 * 19 + 9 }, 'B13 anchors: entry warp (9,19), Falkner (9,4)');
  t.eq(st.trainer, 19, 'B14 stage trainer 19');
  t.eq(st.squad, { species: [152, 155, 158], level: 12 }, 'B15 stage squad');
  t.eq(entry.team4, { squad: [179], foes: [{ trainer: 9, slot: 1 }] }, 'B16 team4 (quick4): Mareep for you, Bird Keeper Rod\'s 2nd Pokemon for Falkner');
  // a sub-rect crops correctly and rebases anchors
  const sub = F.loadStage(world, { ...entry, rect: { x: 2, y: 2, w: 15, h: 18 } });
  t.ok(sub.raw.b[0] === m.behavior[2 * 19 + 2] && sub.raw.b[15 * 18 - 1] === m.behavior[19 * 19 + 16], 'B16 sub-rect crops from (2,2)');
  t.eq(sub.anchors, { 0: 17 * 15 + 7, 1: 2 * 15 + 7 }, 'B17 sub-rect anchors rebased');
  const throwsCode = (fn, code) => { try { fn(); return 'no throw'; } catch (e) { return e.code === code ? true : 'code ' + e.code + ' ' + e.message; } };
  t.eq(throwsCode(() => F.loadStage(world, { ...entry, rect: { x: 0, y: 0, w: 20, h: 21 } }), 'bad-rect'), true, 'B18 rect outside the map throws bad-rect');
  t.eq(throwsCode(() => F.loadStage(world, { ...entry, foeObject: 99 }), 'no-object'), true, 'B19 unknown foeObject throws no-object');
  t.eq(throwsCode(() => F.loadStage(world, { ...entry, entryWarp: 5 }), 'no-warp'), true, 'B20 unknown warp throws no-warp');
  t.eq(throwsCode(() => F.loadStage(world, { ...entry, rect: { x: 0, y: 6, w: 19, h: 15 } }), 'anchor-outside'), true, 'B21 trainer outside the rect throws anchor-outside');
  // the warp and the object really are what the contract says
  t.eq(m.events.warps.length, 1, 'B22 Violet Gym has one warp');
  t.eq([m.events.warps[0].destGroup, m.events.warps[0].destNum, m.events.warps[0].warpId], [0, 2, 7], 'B23 its warp leads to 0.2 warp 7');
  const ob = m.events.objects.find((o) => o.localId === 1);
  const so = ob.script - 0x08000000;
  t.eq([ob.gfx, ob.x, ob.y, rom[so + 19], rom[so + 22] | (rom[so + 23] << 8)], [258, 9, 4, 0x5c, 19], 'B24 Falkner object: gfx 258 at (9,4), trainerbattle 0x5c at +19, trainer u16 at +22 = 19');
}

/* ------------------------------------------------------------------ C: terrain census (labels confirmed by Step 0 renders, CONTRACT.md §11) */
{
  const m = world.map(3, 5), cnt = {};
  for (let i = 0; i < m.width * m.height; i++) { const k = m.behavior[i].toString(16) + '/' + (m.collision[i] ? 'wall' : 'open') + (m.collision[i] ? '' : '/e' + m.elevation[i]); cnt[k] = (cnt[k] || 0) + 1; }
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  t.eq(sorted(cnt), sorted({ '0/open/e3': 140, '0/wall': 164, 'f/open/e3': 35, 'f/wall': 59, '65/open/e3': 1 }), 'C1 Violet Gym behaviour census (0x00 140/164, 0x0f 35/59, 0x65 1; all open cells e3)');
  const B = [0x02, 0x03, 0x06, 0x07, 0x0f, 0x10, 0x15, 0x17, 0x21, 0x38, 0x39, 0x3a, 0x3b, 0x65];
  const c = {}; for (const b of B) c[b] = { total: 0, c1: 0, e1: 0, e3: 0, e4: 0 };
  let maps = 0;
  for (const e of world.maps()) { const mp = world.map(e.group, e.num); maps++; for (let i = 0; i < mp.width * mp.height; i++) { const k = c[mp.behavior[i]]; if (!k) continue; k.total++; if (mp.collision[i]) k.c1++; else if (mp.elevation[i] === 1) k.e1++; else if (mp.elevation[i] === 3) k.e3++; else if (mp.elevation[i] === 4) k.e4++; } }
  t.eq(maps, 617, 'C2 617 maps counted');
  const want = {
    0x02: { total: 9959, c1: 596, e1: 0, e3: 9172, e4: 73 }, 0x03: { total: 987, c1: 3, e1: 0, e3: 984, e4: 0 }, 0x06: { total: 772, c1: 0, e1: 0, e3: 772, e4: 0 },
    0x07: { total: 943, c1: 1, e1: 0, e3: 876, e4: 1 }, 0x0f: { total: 753, c1: 202, e1: 0, e3: 546, e4: 0 }, 0x10: { total: 5245, c1: 1279, e1: 3192, e3: 624, e4: 78 },
    0x15: { total: 63122, c1: 18763, e1: 41741, e3: 379, e4: 1424 }, 0x17: { total: 1338, c1: 32, e1: 2, e3: 1261, e4: 40 }, 0x21: { total: 6137, c1: 1218, e1: 0, e3: 4751, e4: 76 },
    0x38: { total: 238, c1: 223, e1: 0, e3: 15, e4: 0 }, 0x39: { total: 212, c1: 167, e1: 0, e3: 45, e4: 0 }, 0x3a: { total: 0, c1: 0, e1: 0, e3: 0, e4: 0 },
    0x3b: { total: 1516, c1: 1465, e1: 4, e3: 43, e4: 4 }, 0x65: { total: 506, c1: 34, e1: 0, e3: 449, e4: 1 },
  };
  for (const b of B) t.eq(c[b], want[b], 'C3 census 0x' + b.toString(16));
  // the contract's corrected facts, restated as named checks
  t.ok(c[0x17].e3 === 1261 && c[0x17].total === 1338, 'C4 0x17 is walkable ground at e3 (1261 of 1338): sand, not water');
  t.ok(c[0x3b].c1 === 1465 && c[0x39].c1 === 167 && c[0x38].c1 === 223, 'C5 ledge cells are collision 1 (0x3b 1465, 0x39 167, 0x38 223)');
  t.ok(c[0x3a].total === 0, 'C6 0x3a (north ledge) occurs on no cell');
  t.ok(c[0x06].c1 === 0 && c[0x06].e3 === 772, 'C7 0x06 all open at e3 (classed grass)');
}

/* ------------------------------------------------------------------ D: spawns + reachability */
const stage = F.loadStage(world, entry);
{
  // CONTRACT.md §3 classes and §5 spawnCells, written here independently of CORE's terrain.js/reach.js (which are cross-checked below when present)
  const raw = stage.raw, W = raw.w, H = raw.h, D4 = [[0, 1], [0, -1], [-1, 0], [1, 0]];
  const standable = (i) => raw.c[i] === 0 && raw.e[i] !== 1 && ![0x10, 0x15].includes(raw.b[i]);          // (no unit in this stage swims at spawn: no water on 3.5 anyway)
  const spawn = (anchor, count, taken) => {
    const out = [], seen = new Set([anchor]), q = [anchor];
    while (q.length && out.length < count) {
      const i = q.shift();
      if (standable(i) && !taken.has(i)) out.push(i);
      const x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of D4) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx; if (seen.has(n) || !standable(n)) continue; seen.add(n); q.push(n); }
    }
    return out;
  };
  const taken = new Set();
  const P = spawn(stage.anchors[0], 3, taken); P.forEach((i) => taken.add(i));
  const Fo = spawn(stage.anchors[1], 3, taken);
  const xy = (i) => [i % W, (i / W) | 0];
  console.log('spawns players', J(P.map(xy)), 'foes', J(Fo.map(xy)));
  t.eq(P.map(xy), [[9, 19], [9, 18], [8, 19]], 'D1 player spawns (9,19) (9,18) (8,19)');
  t.eq(Fo.map(xy), [[9, 4], [9, 5], [9, 3]], 'D2 foe spawns (9,4) (9,5) (9,3)');
  // every player spawn reaches a cell next to a foe spawn, by the ROM's own walk rule (map.canEnter at elevation 3)
  const m = world.map(3, 5);
  const dist = (from) => { const d = new Map([[from, 0]]), q = [from]; while (q.length) { const i = q.shift(), x = i % W, y = (i / W) | 0; for (const [dx, dy] of D4) { const nx = x + dx, ny = y + dy; if (!m.canEnter(nx, ny, 3)) continue; const n = ny * W + nx; if (!d.has(n)) { d.set(n, d.get(i) + 1); q.push(n); } } } return d; };
  const d0 = dist(stage.anchors[0]);
  t.eq(d0.size, 141, 'D3 141 cells walkable from the entry warp');
  t.eq(d0.get(stage.anchors[1]), 23, 'D4 Falkner cell is 23 steps from the warp');
  for (const p of P) { const d = dist(p); t.ok(Fo.some((f) => d.has(f)), 'D5 player spawn ' + J(xy(p)) + ' reaches a foe', J([...Fo].map((f) => d.get(f)))); }
  t.ok(![...d0.keys()].some((k) => m.behavior[k] === 0x0f), 'D6 no 0x0f platform cell is reachable');
  // cross-check with CORE's modules when they exist (parallel team)
  let core = null;
  try { core = { T: await tmod('terrain.js'), R: await tmod('reach.js') }; } catch (e) { console.log('D7 skipped: CORE terrain.js/reach.js not importable yet (' + String(e.message).split('\n')[0] + ')'); }
  if (core && core.T.classifyGrid && core.R.spawnCells) {
    const terr = core.T.classifyGrid(stage.raw);
    const sq = U.squadUnits(pack, stage.squad), foes = U.foeUnits(pack, TR.readTrainer(rom, pack, 19));
    const tk = new Set(), cp = core.R.spawnCells(terr, sq[0], stage.anchors[0], 3, tk); cp.forEach((i) => tk.add(i));
    const cf = core.R.spawnCells(terr, foes[0], stage.anchors[1], 3, tk);
    t.eq([cp, cf], [P, Fo], 'D7 CORE reach.spawnCells agrees with this file\'s spawn BFS');
    // createState takes, per unit, the first BFS cell with no unit directly above or below (a 32x32 follower would hide the unit north of it)
    const SIM = await tmod('sim.js');
    const st = SIM.createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed: 1, raw: stage.raw, anchors: stage.anchors, units: [...sq, ...foes] });
    const cells = st.units.map((u) => u.cell);
    t.eq(st.units.map((u) => xy(u.cell)), [[9, 19], [8, 19], [10, 19], [9, 4], [8, 4], [10, 4]], 'D8 createState spawns: players (9,19) (8,19) (10,19), foes (9,4) (8,4) (10,4)');
    t.ok(cells.every((c) => !cells.includes(c - W) && !cells.includes(c + W)), 'D9 no unit starts directly above or below another', J(cells));
  }
}

/* ------------------------------------------------------------------ E: Falkner's party */
const trainer = TR.readTrainer(rom, pack, 19);
{
  t.ok(!!trainer, 'E1 trainer 19 decodes');
  console.log('trainer 19', trainer && J({ classId: trainer.classId, className: trainer.className, name: trainer.name, party: trainer.party.map((p) => [p.species, p.level, p.moves, p.heldItem]) }));
  const hs = await TR.trainerHashes(rom, 19);
  t.eq(hs.nameSha1, entry.checks.trainerNameSha1, 'E2 trainer name SHA-1 = manifest');
  t.eq(hs.classNameSha1, entry.checks.classNameSha1, 'E3 class name SHA-1 = manifest');
  t.eq(sha1(TR.nameBytes(rom, 19)), hs.nameSha1, 'E4 name SHA-1 independent (node:crypto)');
  t.eq(trainer.classId, 32, 'E5 class 32');
  t.eq(trainer.party.length, entry.checks.partySize, 'E6 party size 3 (manifest)');
  t.eq(trainer.party.map((p) => [p.species, p.level]), [[16, 11], [207, 11], [17, 12]], 'E7 Pidgey L11, Gligar L11, Pidgeotto L12');
  t.eq(trainer.party.map((p) => p.moves), [[33, 16, 98], [98, 40, 106], [33, 189, 64]], 'E8 ROM moves (Tackle/Gust/Quick Attack; Quick Attack/Poison Sting/Harden; Tackle/Mud-Slap/Peck)');
  t.eq(sha1s(trainer.party.map((p) => pack.moves[p.moves[0]].name)), '5472b07a7d3f2c1b1f753513f6f6667d75b80d7f', 'E9 move ids name the right moves (SHA-1 of the three first-move names)');
  t.eq(trainer.party.map((p) => p.heldItem), [0, 0, 520], 'E10 held items (Pidgeotto: 520)');
  t.eq(sha1s(pack.items[520] && pack.items[520].name), '4dc35d2b8e6d90072d1a64dd02cb0fc75fb0583c', 'E11 item 520 is the Step 0 berry (SHA-1 of its name)');
  t.ok(trainer.party.every((p) => p.abilitySlot === 0 && p.nature === 0 && p.shiny === false), 'E12 ability slot 0, nature 0, not shiny');
  const I12 = { hp: 12, atk: 12, def: 12, spe: 12, spa: 12, spd: 12 }, E0 = { hp: 0, atk: 0, def: 0, spe: 0, spa: 0, spd: 0 };
  t.ok(trainer.party.every((p) => J(p.iv) === J(I12) && J(p.ev) === J(E0)), 'E13 IV 12 every stat, EV 0', J(trainer.party.map((p) => [p.iv, p.ev])));
  t.ok(J(JSON.parse(J(trainer))) === J(trainer), 'E14 Trainer survives a JSON round trip');
  t.eq([TR.readTrainer(rom, pack, 0), TR.readTrainer(rom, pack, TRAINER_TABLE.count), TR.readTrainer(rom, pack, 1.5)], [null, null, null], 'E15 ids outside the table give null');
  t.eq(TR.PARTY, { ptrAt: 8, sizeAt: 43, stride: 40, evPtr: 4, ivs: 8, moves: 12, species: 20, item: 22, ability: 26, level: 28, nature: 31 }, 'E16 PARTY offsets as tower_sets.js:37');
  const tower = fs.readFileSync(new URL('../pokemonarena/js/tower_sets.js', import.meta.url), 'utf8');
  t.ok(tower.includes('const PARTY = Object.freeze({ ptrAt: 8, sizeAt: 43, stride: 40, evPtr: 4, ivs: 8, moves: 12, species: 20, item: 22, ability: 26, level: 28, nature: 31 });'), 'E17 tower_sets.js still declares the same PARTY (drift guard)');
}

/* ------------------------------------------------------------------ F: units */
const squad = U.squadUnits(pack, stage.squad);
const foes = U.foeUnits(pack, trainer);
{
  t.eq(squad.map((u) => u.id), ['P0', 'P1', 'P2'], 'F1 squad ids');
  t.eq(foes.map((u) => u.id), ['F0', 'F1', 'F2'], 'F2 foe ids');
  t.ok([...squad, ...foes].every((u) => u.cell === -1 && u.elev === 0 && u.alive === true && u.moved === false && u.acted === false && u.from === -1), 'F3 sim fields at their initial values');
  t.ok(J(JSON.parse(J([...squad, ...foes]))) === J([...squad, ...foes]), 'F4 units survive a JSON round trip (no typed arrays)');
  const names = (u) => u.moves.map((m) => pack.moves[m.id].name);
  t.eq(squad.map((u) => u.moves.map((m) => m.id)), [[45, 75, 77, 235], [43, 52, 108, 98], [43, 55, 99, 44]], 'F5 squad moves = last four level-up moves at L12 (ids)');
  t.eq(sha1s(squad.map(names)), 'bcb5cd978d98de2cd63497fd034db7a972b28cb2', 'F5b the squad move names (SHA-1)');
  t.eq(squad.map((u) => u.moves.map((m) => m.kind)), [['foeStat', 'damage', 'status', 'selfStat'], ['foeStat', 'damage', 'foeStat', 'damage'], ['foeStat', 'damage', 'damage', 'damage']], 'F6 squad move kinds (Growl / Leer / Smokescreen are foeStat, Poison Powder is status: they lower the target stat; rules version 3: Synthesis is a selfStat heal)');
  t.eq(foes.map((u) => u.moves.map((m) => m.kind)), [['damage', 'damage', 'damage'], ['damage', 'damage', 'selfStat'], ['damage', 'damage', 'damage']], 'F7 foe move kinds (Harden selfStat)');
  t.eq(foes[1].moves[2].self, { def: 1 }, 'F8 Harden self { def: 1 }');
  t.eq(squad[0].moves[1].target, 6, 'F9 Razor Leaf target code 6');
  t.ok(squad[1].moves[3].contact === true && squad[1].moves[1].contact === false, 'F10 contact flags: Quick Attack contact, Ember not');
  t.ok([...squad, ...foes].every((u) => u.moves.every((m) => m.pp === pack.moves[m.id].pp && m.maxPp === m.pp)), 'F11 PP from the ROM');
  t.eq(sha1s(pack.moves[U.SURF_MOVE].name), '32335eeebb80f719112be05e22fe8625a3632cef', 'F12 SURF_MOVE 57 is the water move (SHA-1 of its name)');
  t.eq(squad.map((u) => u.traits), [{ flying: false, water: false, surf: false }, { flying: false, water: false, surf: false }, { flying: false, water: true, surf: true }], 'F13 squad traits (Totodile water + surf)');
  t.ok(foes.every((u) => u.traits.flying), 'F14 Falkner\'s three are Flying', J(foes.map((u) => u.traits)));
  t.eq(squad.map((u) => u.baseSpe), [45, 65, 43], 'F15 squad base Speed');
  t.eq(foes.map((u) => u.baseSpe), [56, 85, 71], 'F16 foe base Speed');
  t.eq({ hp: squad[1].maxHp, ...squad[1].stats }, { hp: 35, atk: 21, def: 19, spa: 23, spd: 20, spe: 24 }, 'F17 Cyndaquil L12 IV31 stats (Step 0)');
  t.ok(squad.every((u) => u.rec.iv.hp === 31 && u.rec.ev.hp === 0 && u.rec.nature === 0 && u.rec.heldItem === 0 && u.rec.abilitySlot === 0), 'F18 squad record: IV 31, EV 0, nature 0, no item, slot 0');
  t.eq(foes[2].rec.heldItem, 520, 'F19 Pidgeotto record keeps its Oran Berry');
  t.eq(U.levelUpMoves(pack, 152, 12).length, 4, 'F20 levelUpMoves returns four');
  // a party member with no ROM moves gets levelUpMoves
  const bare = U.foeUnits(pack, { ...trainer, party: [{ ...trainer.party[0], moves: [] }] });
  t.eq(bare[0].moves.map((m) => m.id), U.levelUpMoves(pack, 16, 11), 'F21 no ROM moves -> levelUpMoves');
  t.eq(U.tacticsRuleset().level.battle, null, 'F22 tacticsRuleset level.battle null');
  // rules version 3: moves whose mechanics are more than one plain hit run with their grid kind (units.js gridKind): self-KO 153 120, semi-invulnerable
  // 19 91, charge 76, recharge 63, two strikes 24, 2-5 strikes 31 (a battle saved under version 2 still greys them: offReason(mv, true)).
  const kinds = (ids) => ids.map((id) => U.moveMeta(pack, id).kind);
  t.eq([153, 120, 19, 91, 76, 63, 24, 31].map((id) => [U.moveMeta(pack, id).kind, U.moveMeta(pack, id).gk, U.moveMeta(pack, id).hits || null]),
    [['damage', 'selfko', null], ['damage', 'selfko', null], ['damage', 'semiinvuln', null], ['damage', 'semiinvuln', null], ['damage', 'solarbeam', null], ['damage', 'recharge', null], ['damage', 'multihit', [2, 2]], ['damage', 'multihit', [2, 5]]],
    'F25 special-mechanic moves run with their grid kind (rules version 3)');
  t.ok([153, 120, 19, 91, 76, 63, 24, 31].every((id) => U.offReason(pack.moves[id], true) !== null), 'F25b and a version-2 battle still greys every one of them (offReason legacy)');
  // the status layer's move data, read from the ROM through the engine's tables (ids only here; the ROM names are checked by hash below)
  const mm = (id) => U.moveMeta(pack, id);
  t.eq([mm(38).kind, mm(38).recoil, mm(36).recoil, mm(202).kind, mm(202).drain, mm(71).drain], ['damage', 33, 25, 'damage', 50, 50], 'F27 recoil and drain percents (Double-Edge 33, Take Down 25, Giga Drain / Absorb 50)');
  t.eq([mm(52).fx, mm(44).fx, mm(40).fx], [[{ k: 'status', s: 3, chance: 10 }], [{ k: 'flinch', chance: 30 }], [{ k: 'status', s: 2, chance: 30 }]], 'F28 secondary effects at their ROM chances (Ember burn 10, Bite flinch 30, Poison Sting poison 30)');
  t.eq([mm(77).inflict, mm(79).inflict, mm(86).inflict, mm(92).inflict, mm(261).inflict, mm(48).conf, mm(109).conf, mm(45).foe, mm(43).foe, mm(81).foe],
    [2, 1, 5, 6, 3, true, true, { atk: -1 }, { def: -1 }, { spe: -2 }], 'F29 status moves (Poison Powder, Sleep Powder, Thunder Wave, Toxic, Will-O-Wisp, Supersonic, Confuse Ray, Growl, Leer, String Shot)');
  t.eq([mm(45).target, mm(86).target, mm(45).kind, mm(86).kind, mm(235).kind], [6, 1, 'foeStat', 'status', 'selfStat'], 'F30 status move targets and kinds (Growl is foeStat) (rules version 3: the self-heal Synthesis is a selfStat heal)');
  t.eq([U.berryOf(pack, 520), U.berryOf(pack, 523), U.berryOf(pack, 514), U.berryOf(pack, 522), U.berryOf(pack, 521), U.berryOf(pack, 0)],
    [{ heal: 10 }, { quarter: true }, { cures: [5] }, { cures: [1, 2, 3, 4, 5, 6, 7], conf: true }, { conf: true }, null], 'F31 berries by the ROM hold effect (Oran 10, Sitrus 1/4, Cheri, Lum, Persim)');
  t.eq([U.statusBlocks(pack, 155), U.statusBlocks(pack, 16), U.statusBlocks(pack, 81), U.statusBlocks(pack, 23)], [[3], [], [2, 6, 5], [2, 6]], 'F32 type status immunities (Fire burn; Electric/Steel paralysis + poison; Poison poison)');
  t.eq(sha1s([38, 36, 202, 71, 52, 44, 40, 77, 79, 86, 92, 261, 48, 109, 45, 43, 81].map((id) => pack.moves[id].name)), '90199b5f24607c0dff0f1abb8efa63195788126f', 'F33 the ids above are the moves the comments name (SHA-1 of the ROM names)');
  t.eq(kinds([33, 52, 89, 57]), ['damage', 'damage', 'damage', 'damage'], 'F26 plain hits stay damage');
  t.eq(checkRuleset(U.tacticsRuleset()), [], 'F23 checkRuleset(tacticsRuleset) = []');
  t.ok(Object.isFrozen(resolveRuleset('arena-gen3-standard')) ? resolveRuleset('arena-gen3-standard').level.battle === 50 : resolveRuleset('arena-gen3-standard').level.battle === 50, 'F24 the Arena ruleset is untouched (level.battle 50)');
}

/* ------------------------------------------------------------------ G: combat parity */
const combat = C.createCombat(pack);
{
  t.eq(checkRuleset(combat.ruleset), [], 'G1 combat ruleset passes checkRuleset');
  t.eq(combat.ruleset.level.battle, null, 'G2 combat ruleset level.battle null');
  // level.battle:null gives own-level stats: the engine's battle holds L12 / L11 and units.js's stats
  const b = createBattle({ pack, ruleset: combat.ruleset, teams: [[squad[1].rec], [foes[0].rec]], validate: false });
  const a0 = b.s.sides[0].team[0], d0 = b.s.sides[1].team[0];
  t.eq([a0.level, d0.level], [12, 11], 'G3 battle levels 12 / 11 (own level, not 50)');
  t.eq({ hp: a0.mhp, ...a0.st }, { hp: squad[1].maxHp, ...squad[1].stats }, 'G4 engine stats = units.js stats (Cyndaquil)');
  t.eq({ hp: d0.mhp, ...d0.st }, { hp: foes[0].maxHp, ...foes[0].stats }, 'G5 engine stats = units.js stats (Pidgey)');
  const L50 = battleStats({ species: 155, level: 12, nature: 0, ivs: squad[1].rec.iv, evs: squad[1].rec.ev }, pack, 'arena-gen3-standard');
  t.ok(L50.hp !== squad[1].maxHp, 'G6 the default ruleset would give different (L50) stats', J([L50.hp, squad[1].maxHp]));
  let threw = null; try { createBattle({ pack, ruleset: combat.ruleset, teams: [[squad[1].rec], [foes[0].rec]] }); } catch (e) { threw = e.code; }
  t.eq(threw, 'team-illegal', 'G7 validation must be off: Falkner\'s Pidgey is rejected with it on');
  let ok2 = true; try { for (const s of squad) for (const f of foes) { combat.forecast(s, f, s.moves.find((m) => m.kind === 'damage').id); combat.forecast(f, s, f.moves[0].id); } } catch (e) { ok2 = String(e.message); }
  t.eq(ok2, true, 'G8 every squad/foe pair builds a battle (Oran Berry included)');
  // Ember on Pidgey (Step 0 figures)
  const cy = squad[1], pg = foes[0], EMBER = cy.moves[1].id;
  t.eq([EMBER, sha1s(pack.moves[EMBER].name)], [52, 'b4d8ccd0fc2d82aef995bde791b03e07d17b2381'], 'G9 move 2 of Cyndaquil is move 52 (name SHA-1)');
  const f0 = combat.forecast(cy, pg, EMBER);
  console.log('forecast Ember->Pidgey', J(f0));
  t.eq([f0.max, f0.min, f0.critMax], [13, 10, 19], 'G10 Ember->Pidgey roll0 13, roll15 10, crit 19');
  t.ok(f0.critMin <= f0.critMax && f0.critMin > f0.max - 1, 'G11 crit range sane', J(f0));
  t.eq([f0.hitPct, f0.critOdds], [100, 24], 'G12 Ember hitPct 100, critOdds 24');
  const before = J([cy, pg]);
  const pgSpd = { ...pg, stages: { ...pg.stages, spd: 2 } };
  t.eq(combat.forecast(cy, pgSpd, EMBER).max, 7, 'G13 foe Sp.Def +2 -> 7');
  const cySpa = { ...cy, stages: { ...cy.stages, spa: -1 } };
  t.eq(combat.forecast(cySpa, pg, EMBER).max, 10, 'G14 user Sp.Atk -1 -> 10');
  t.eq(combat.forecast(cy, pg, EMBER).max, 13, 'G15 stages restored -> 13 again (cache does not leak stages)');
  t.eq(combat.forecast(cy, { ...pg, hp: 3 }, EMBER).max, 13, 'G16 preview not capped at hp (hp 3 still 13)');
  t.eq(J([cy, pg]), before, 'G17 forecast does not change the units');
  // Blaze at low HP: hp written into the battle changes the preview
  t.ok(combat.forecast({ ...cy, hp: 5 }, pg, EMBER).max > 13, 'G18 attacker hp is written into the battle (Blaze at low HP raises Ember)', J(combat.forecast({ ...cy, hp: 5 }, pg, EMBER)));
  // accuracy and the draw order
  t.eq(combat.forecast({ ...cy, stages: { ...cy.stages, acc: -1 } }, pg, EMBER).hitPct, 75, 'G19 acc -1 -> hitPct 75');
  t.eq(combat.forecast(cy, { ...pg, stages: { ...pg.stages, eva: 1 } }, EMBER).hitPct, 75, 'G20 eva +1 -> hitPct 75');
  const rec = (vals) => { const log = []; let i = 0; const r = (n) => { log.push(n); const v = vals[i++] ?? 0; return v % n; }; r.log = log; return r; };
  let r = rec([0, 0]); let res = combat.resolve(cy, pg, EMBER, r);
  t.eq([r.log, res], [[24, 16], { hit: true, crit: true, roll: 0, damage: 19 }], 'G21 100% move: draws crit(24) then roll(16), no accuracy draw');
  r = rec([5, 15]); res = combat.resolve(cy, pg, EMBER, r);
  t.eq([r.log, res], [[24, 16], { hit: true, crit: false, roll: 15, damage: 10 }], 'G22 no crit, roll 15 -> 10');
  const cyAcc = { ...cy, stages: { ...cy.stages, acc: -1 } };
  r = rec([74, 1, 0]); res = combat.resolve(cyAcc, pg, EMBER, r);
  t.eq([r.log, res.hit, res.crit, res.roll], [[100, 24, 16], true, false, 0], 'G23 75%: accuracy rand(100)=74 hits, then crit, roll');
  r = rec([75]); res = combat.resolve(cyAcc, pg, EMBER, r);
  t.eq([r.log, res], [[100], { hit: false, crit: false, roll: -1, damage: 0 }], 'G24 75%: rand(100)=75 misses and draws nothing more');
  // Swift-style never-miss: accuracy 0 draws nothing for accuracy
  const SWIFT = 129;          // a never-miss move (accuracy 0) in this ROM
  if (SWIFT > 0 && pack.moves[SWIFT].accuracy === 0) { r = rec([1, 3]); res = combat.resolve(cyAcc, pg, SWIFT, r); t.eq(r.log, [24, 16], 'G25 accuracy-0 move ignores the acc stage and draws no accuracy'); }
  else console.log('G25 skipped: Swift accuracy', SWIFT > 0 ? pack.moves[SWIFT].accuracy : 'absent');
  // the plan's parity figure: L50 Charizard Flamethrower on Venusaur, 132 / 110
  const CH = 6, VE = 3, FT = 53;
  t.eq(sha1s([pack.species[CH].name, pack.species[VE].name, pack.moves[FT].name]), '7ea7c50e0bcdffda12435650cf440d67ea80dfe7', 'G26 species 6, species 3, move 53 are the parity figure\'s three (name SHA-1)');
  const [ch] = U.squadUnits(pack, { species: [CH], level: 50 }), [ve] = U.squadUnits(pack, { species: [VE], level: 50 });
  const ve1 = { ...ve, id: 'P1' };
  const fc = combat.forecast(ch, ve1, FT);
  console.log('forecast L50 Charizard Flamethrower->Venusaur', J(fc));
  t.eq([fc.max, fc.min], [132, 110], 'G27 L50 Charizard Flamethrower->Venusaur 132 / 110 (tactics ruleset, own level 50)');
  const mk = (sp, iv) => ({ species: sp, level: 50, nature: 0, abilitySlot: 0, heldItem: 0, moves: [{ id: FT, ppUps: 0 }], ev: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, iv, gender: 'M' });
  for (const iv of [0, 31]) {
    const bb = createBattle({ pack, teams: [[mk(CH, iv)], [mk(VE, iv)]], validate: false });
    t.eq([bb.previewDamage(0, FT, { roll: 0 }), bb.previewDamage(0, FT, { roll: 15 })], [132, 110], 'G28 default ruleset, IV ' + iv + ': 132 / 110 (engine direct)');
  }
  // pickCounter
  const pc1 = combat.pickCounter(pg, cy, [33, 16, 98]), pc2 = C.createCombat(pack).pickCounter(pg, cy, [33, 16, 98]);
  console.log('pickCounter Pidgey vs Cyndaquil', pc1, pack.moves[pc1] && pack.moves[pc1].name);
  t.ok([33, 16, 98].includes(pc1) && pc1 === pc2, 'G29 pickCounter picks one of the ids, the same on a fresh combat', J([pc1, pc2]));
  t.eq(combat.pickCounter(pg, cy, []), null, 'G30 pickCounter([]) null');
  t.eq(combat.pickCounter(pg, cy, [pc1, pc1]), pc1, 'G31 pickCounter with a duplicate keeps it');
  t.eq(combat.pickCounter(pg, cy, [33, 33]), 33, 'G32 pickCounter tie -> the first id');
  // a cache keyed by ids alone would go stale: same ids, different records
  const cy13 = U.squadUnits(pack, { species: [155], level: 30 })[0];
  t.ok(combat.forecast({ ...cy13, id: 'P1' }, pg, EMBER).max > 13, 'G33 a different record under the same id gets its own battle');
}

/* ------------------------------------------------------------------ H: a deterministic AI turn */
{
  let real = null;
  try { real = { S: await tmod('sim.js'), A: await tmod('foe_ai.js') }; } catch (e) { console.log('H: CORE sim.js/foe_ai.js not importable yet (' + String(e.message).split('\n')[0] + '); using the in-test stub'); }
  if (real && real.S.createState && real.A.createFoeAi) {
    // players pass every phase; the CORE AI plays the enemy phases until a fight has happened and a few turns more (or the stage ends)
    const run = () => {
      const cb = C.createCombat(pack);
      let state = real.S.createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed: 1234, raw: stage.raw, anchors: stage.anchors, units: JSON.parse(J([...squad, ...foes])) });
      const ai = real.A.createFoeAi({ seed: 99 }), cmds = [], hits = [];
      let out;
      for (let turn = 0; turn < 8 && !state.over; turn++) {
        out = real.S.step(state, { t: 'end' }, cb); state = out.state;
        for (let g = 0; g < 12 && state.phase === 1 && !state.over; g++) {
          const cs = ai.nextCommands(state, cb); cmds.push(...cs);
          for (const c of cs) { out = real.S.step(state, c, cb); state = out.state; hits.push(...out.events.filter((e) => e.t === 'hit')); }
        }
      }
      return { cmds, hits, hash: real.S.hash(state), rng: state.rng };
    };
    const r1 = run(), r2 = run();
    console.log('H real AI', r1.cmds.length, 'commands, hits', J(r1.hits), 'hash', r1.hash);
    t.ok(r1.cmds.length > 0, 'H1 the CORE AI issued commands');
    t.ok(r1.hits.length > 0, 'H3 the CORE AI attacked through the real combat within 8 turns', r1.cmds.length);
    t.eq(r2, r1, 'H2 two runs of the CORE AI enemy phase give equal commands and hash');
  } else {
    // STUB (CONTRACT.md §9 scoring with no movement): every foe stands on its spawn with the squad placed next to it; score every (move, adjacent target) with
    // the REAL combat.forecast; then resolve the best with the engine LCG on a fixed seed. Two fresh combats must agree exactly.
    const run = () => {
      const cb = C.createCombat(pack);
      let s = 0x1234 >>> 0;
      const rand = (n) => { s = (Math.imul(s, 0x41C64E6D) + 0x6073) >>> 0; return (s >>> 16) % n; };
      const out = [];
      for (const f of foes) {
        let best = null;
        squad.forEach((p, pi) => f.moves.forEach((m, mi) => {
          if (m.kind !== 'damage' || m.pp <= 0) return;
          const fc = cb.forecast(f, p, m.id);
          const exp = Math.floor((fc.min + fc.max) * fc.hitPct / 2), ko = fc.max >= p.hp ? 50 * fc.hitPct : 0;
          const ids = p.moves.filter((x) => x.kind === 'damage' && x.pp > 0).map((x) => x.id);
          const counter = exp < p.hp * 100 ? Math.max(0, ...ids.map((id) => { const g = cb.forecast(p, f, id); return Math.floor((g.min + g.max) * g.hitPct / 2); })) : 0;
          const score = exp + ko - counter;
          if (!best || score > best.score) best = { foe: f.id, move: mi, target: p.id, score, pi };
        }));
        const res = cb.resolve(f, squad[best.pi], f.moves[best.move].id, rand);
        out.push({ ...best, res, rng: s });
      }
      return out;
    };
    const r1 = run(), r2 = run();
    console.log('H stub AI turn', J(r1.map((x) => [x.foe, x.move, x.target, x.score, x.res])));
    t.ok(r1.length === 3 && r1.every((x) => x.score !== undefined), 'H1 stub AI chose a move for each foe');
    t.eq(r2, r1, 'H2 two stub AI turns over fresh combats give equal choices, draws and damage');
  }
}

t.finish();
