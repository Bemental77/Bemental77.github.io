# pokemonTactics: interface contract (Milestone 1)

Two teams build from this file in parallel:

- **CORE**: `js/terrain.js`, `js/reach.js`, `js/turn.js`, `js/sim.js`, `js/foe_ai.js`, `tools/pokemonTactics_rules_test.mjs`. No ROM. Combat comes in through the `Combat` interface (section 6), so CORE tests run on a fake.
- **ROM**: `js/trainers_rom.js`, `js/units.js`, `js/field.js`, `js/combat.js`, `stage.manifest.json`, `pokemonTactics/package.json`, `tools/pokemonTactics_lib.mjs`, `tools/pokemonTactics_rom_test.mjs`.

The UI modules (`camera`, `model`, `screen`, `boot`, `frame`, `words`) come later. Their shapes are in section 10 only so that nobody blocks on them.

The plan is `plan.md` (§2 rules, §6 owner defaults). Section 11 lists the plan facts Step 0 checked against the ROM. Where this file and the plan disagree, this file is the corrected one.

**Ground rules for every module listed here**
- Pure ES modules. No DOM, no clock, no `Math.random`, no storage, no `node:` imports.
- Every value in the state and in events can be written as JSON. Use arrays of integers, never typed arrays.
- Nothing ROM-derived is written into the source: only offsets, ids, strides and hashes.
- Arena modules are imported from `/pokemonarena/js/` unchanged, written as the relative specifier `'../../pokemonarena/js/<file>.js'` so the same import works in the browser (`/pokemonTactics/js/` → `/pokemonarena/js/`) and in Node tests (a root-absolute `'/pokemonarena/...'` resolves to the drive root in Node). Added in the ROM step, §12.
- Words that reach the screen are not built here. Events carry ids, and the UI resolves names from the ROM tables or from `words.js`.

---

## 0. Ownership

| Module | Team | Owns | Imports (allowed) |
|---|---|---|---|
| `terrain.js` | CORE | terrain classes, costs, step rule (incl. ledges, water, elevation) | nothing |
| `reach.js` | CORE | MOV, Dijkstra reach and path, attack shapes, target lists, spawn BFS | `terrain.js` |
| `turn.js` | CORE | `turnOrder()`: FE phases | nothing |
| `sim.js` | CORE | state, commands, events, RNG, counter, faint, win/lose, `hash`, `replay` | `terrain.js`, `reach.js`, `turn.js` |
| `foe_ai.js` | CORE | enemy-phase commands | `reach.js`, `terrain.js` (CORE build: `stepTo` for the approach search) (+ the injected `Combat`) |
| `trainers_rom.js` | ROM | trainer and party decoding | `/pokemonarena/js/trainer_figures.js`, `charset.js`, `tables.js` (`STAT_KEYS` only; added in the ROM step, §12) |
| `units.js` | ROM | `Unit` records and `MoveMeta` from the pack | `/pokemonarena/js/rules.js`, `tables.js`, `engine_data.js` |
| `field.js` | ROM | stage → `RawGrid` + anchors | `/pokemonarena/js/world_rom.js` |
| `combat.js` | ROM | the `Combat` implementation over the Arena engine | `/pokemonarena/js/engine.js`, `engine_calc.js`, `engine_data.js`, `rules.js`, `ai.js` |

CORE never imports a ROM-team module, and the ROM team never imports `sim.js`. Their only meeting points are the shapes in sections 1-6. `boot.js` / `model.js` connect them like this:

```
pack  = loadPack(rom)                    // tables.js
world = loadWorld(rom)                   // world_rom.js
stage = field.loadStage(world, manifest.stages[0])               // RawGrid + anchors
foes  = units.foeUnits(pack, trainers_rom.readTrainer(rom, pack, stage.trainer))
mine  = units.squadUnits(pack, manifest.stages[0].squad)
combat= combat.createCombat(pack)
state = sim.createState({ seed, raw: stage.raw, anchors: stage.anchors, units: [...mine, ...foes] })
{ state, events } = sim.step(state, command, combat)
```

---

## 1. Coordinates and directions (shared by all)

- A **cell** is the integer `i = y * w + x` in the stage rectangle (rect-local, row-major). `x = i % w`, `y = (i / w) | 0`.
- The map cell is `(rect.x + x, rect.y + y)`.
- `DIRS = ['down', 'up', 'left', 'right']`, with deltas `[0,1]`, `[0,-1]`, `[-1,0]`, `[1,0]`. This is the order of `world_rom.js:233`.
- **Every** neighbour loop, BFS, Dijkstra relaxation and adjacency list iterates in this order. Ties anywhere are broken by the lower cell index unless a rule below says otherwise.
- Manhattan distance is `|dx| + |dy|`.

## 2. RawGrid (field.js produces it, terrain.js consumes it)

```js
RawGrid = {
  w, h,                 // rect size in cells (Violet Gym: 19 x 21)
  b: number[w*h],       // metatile behaviour byte (attribute low byte), 0..255   = map.behavior
  c: number[w*h],       // collision bit, 0 | 1                                    = map.collision
  e: number[w*h],       // elevation, 0..15                                        = map.elevation
}
```

field.js copies these straight from `world.map(group, num)` (`world_rom.js` map fields `behavior`, `collision`, `elevation`), cropped to the rect. Nothing is reclassified on the ROM side.

## 3. terrain.js (CORE)

```js
export const CLASS = { GROUND: 'ground', GRASS: 'grass', SAND: 'sand', WATER: 'water', LEDGE: 'ledge', WALL: 'wall' };
export const COST  = { ground: 1, grass: 2, sand: 2, water: 1 };      // water: only for units that may enter it (below)
export const MB_GRASS = [0x02, 0x03, 0x06, 0x07];
export const MB_SAND  = [0x17, 0x21];
export const MB_WATER = [0x10, 0x15];
export const MB_LEDGE = { 0x38: 'right', 0x39: 'left', 0x3b: 'down' };   // 0x3a (north) occurs on no cell of this ROM

export function classifyGrid(raw) -> Terrain
export function stepTo(terrain, unit, from, dir) -> { to, cost, elev } | null
export function canStand(terrain, unit, cell) -> boolean
```

```js
Terrain = { w, h, cls: string[w*h], e: number[w*h], ledge: (null|'down'|'left'|'right')[w*h] }
```

**classifyGrid**, per cell `i`:
1. `c === 1`: the cell is `'ledge'` if `b ∈ MB_LEDGE`, and both the cell before it and the cell beyond it (along the jump direction) are inside the grid, have `c === 0`, and are not water. Otherwise it is `'wall'`.
2. `c === 0`:
   - `'water'` if `e === 1` or `b ∈ MB_WATER`;
   - else `'grass'` if `b ∈ MB_GRASS`;
   - else `'sand'` if `b ∈ MB_SAND`;
   - else `'ground'`.

   A collision-0 cell with a jump behaviour (the shore corners of map 0.40) is classified by these rules and is not a ledge.

**Unit traits used here:** `unit.traits = { flying, water, surf }` (section 5).

**stepTo(from, dir)**: let `n` be the neighbour in `dir`.
- `n` is outside the grid → `null`.
- `cls[n] === 'wall'` → `null`.
- `cls[n] === 'ledge'`: allowed only if `ledge[n] === dir`. The unit lands on `m = n + dir`, which must pass `canStand`. Cost = `COST[cls[m]] + 1`. Result `{ to: m, cost, elev: e[m] }`.
- `cls[n] === 'water'`: allowed only if `flying || water || surf`. Cost 1, and elevation is ignored.
- ground, grass or sand: allowed if the unit is flying (which ignores elevation), or if the Emerald elevation rule passes: `e[n] === 0 || e[n] === 15 || e[from] === 0 || e[from] === 15 || e[n] === e[from]`. A water-capable unit leaving a water cell also passes. Cost = `COST[cls[n]]`.

**canStand(cell)**: the class is ground, grass or sand, or it is water and the unit may enter water. Walls and ledges are never standable.

All costs, the water rule and the ledge cost are **site choices** (to go in `RULES.md`). The behaviour labels are confirmed in section 11.

## 4. Units and moves (units.js produces them; sim, reach and foe_ai consume them)

```js
Unit = {
  id: 'P0' | 'P1' | ... | 'F0' | ...,  // P = player side, F = foe side; digit = party slot
  side: 0 | 1,                         // 0 player, 1 foe
  slot: int,                           // party index
  species: int, level: int,
  traits: { flying: bool, water: bool, surf: bool },   // Flying type / Water type / Surf (move 57) in learnableMoves(...).all
  baseSpe: int,                        // species baseStats.spe (for MOV)
  maxHp: int, hp: int,                 // battleStats at the unit's own level (ruleset with level.battle = null)
  stats: { atk, def, spa, spd, spe },  // same source; informational for UI and AI
  stages: { atk:0, def:0, spa:0, spd:0, spe:0, acc:0, eva:0 },   // -6..6, written by sim
  moves: MoveMeta[],                   // 1..4, in record order
  rec: EngineRec,                      // what combat.js hands createBattle (never read by CORE)
  cell: -1, elev: 0,                   // set by sim.createState
  alive: true, moved: false, acted: false, from: -1,   // set by sim
}
MoveMeta = {
  id: int, pp: int, maxPp: int,
  target: int,          // ROM target code (tables.js TARGET)
  contact: bool,        // pack.moves[id].flags.contact
  kind: 'damage' | 'selfStat' | 'off',
  self: { [stat]: delta } | null,   // only for kind 'selfStat': EFFECTS[effect].self, e.g. Harden { def: 1 }
}
EngineRec = { species, level, nature, abilitySlot, heldItem, moves: [{ id, ppUps: 0 }], ev: {hp,atk,def,spa,spd,spe}, iv: {…}, gender: 'M'|'F'|'-' }
```

**kind** (units.js):
- `'damage'` if `category !== 2`, the target code is 1, 6 or 11, and the engine supports the move (`engineSupports(pack).moves`).
- `'selfStat'` if target is 7 and `EFFECTS[mv.effect].kind === 'stats'` with a `self` object.
- Otherwise `'off'`: shown greyed and never usable. That covers Synthesis (kind `heal`), Leer, Growl, Smokescreen and Poison Powder.

**units.js exports:**
- `levelUpMoves(pack, species, level) -> int[]`: the last four distinct level-up moves at or below `level`. This is the same rule as `tower_sets.js` `levelUpMoves`, copied.
- `moveMeta(pack, moveId) -> MoveMeta`
- `squadUnits(pack, { species: int[], level }) -> Unit[]`: ids `P0..`. The record uses nature 0, abilitySlot 0, heldItem 0, EV 0, **IV 31**, and moves = `levelUpMoves`. The IV value is a site choice: the Arena's famous sets use 31 (`tower_sets.js` readFamous). The plan does not set it.
- `foeUnits(pack, trainer) -> Unit[]`: ids `F0..` from a `Trainer` (section 7). The ROM moves are kept as given, and a party member with no moves gets `levelUpMoves`.
- `movOf` lives in **reach.js**, not here.

## 5. reach.js (CORE)

```js
export function movOf(unit) -> int      // 4, +1 if baseSpe >= 100, -1 if baseSpe <= 50, +1 if traits.flying   (plan §2)
export function reach(state, unitId) -> { cost: number[w*h] (-1 = not reached), prev: number[w*h] (-1), stops: number[] (ascending) }
export function pathTo(reachResult, cell) -> number[]   // start .. cell, inclusive; [] if not reached
export function shapeCells(state, unitId, moveIndex, fromCell) -> number[]   // cells a target may be chosen on, ascending
export function targetsOf(state, unitId, moveIndex, fromCell, targetCell) -> string[]  // unit ids hit, in hit order
export function spawnCells(terrain, unitLike, anchor, count, taken) -> number[]
```

**reach** is a Dijkstra from `unit.cell` with budget `movOf(unit)`. The priority queue orders by `(cost, cell)`. Neighbours are taken in `DIRS` order through `terrain.stepTo`.
- A cell holding a living unit of the other side cannot be entered or passed.
- A cell holding a living ally can be passed through but is not added to `stops`.
- `stops` includes the start cell.
- A ledge jump passes over the ledge cell, and only the landing cell is entered.

**shapeCells** for move `m = unit.moves[moveIndex]` from `fromCell`:
- `'off'` → `[]`.
- `'selfStat'` → `[fromCell]`.
- `'damage'` with target 1 or 6: cells at distance 1 if `m.contact`, otherwise distance 1..2. Only cells inside the grid count.
- `'damage'` with target 11 → `[fromCell]`. This means "no aim needed": the move hits every unit adjacent to the user.

**targetsOf** (the hit order is pinned):
- target 1: `[the other-side unit on targetCell]`, or `[]`.
- target 6: the other-side unit on `targetCell` (the primary) first. Then each other-side unit orthogonally adjacent to the primary, in `DIRS` order around the primary.
- target 11: every living unit (either side) orthogonally adjacent to `fromCell`, in `DIRS` order. Allies are hit (friendly fire).
- `selfStat`: `[unitId]`.
- *(CORE build)* The user itself is never in a target list, except for `selfStat`. This matters when the AI scores a stop the unit is not yet standing on. For code 6, an empty `targetCell` gives `[]` because there is no primary.
- *(CORE build)* `strikes(state, unitId, moveIndex, fromCell, cell) -> bool`: for code 11 the test is "cell is adjacent to fromCell"; for other codes it is "cell ∈ shapeCells". The counter rule (section 8) and the AI's counter estimate (section 9) use it, because code 11's shape is `[fromCell]` and so never contains the attacker's cell.

No spread penalty. Each target takes the full one-hit damage (plan §2).

**spawnCells** runs a BFS from `anchor` in `DIRS` order. It walks through cells that pass `canStand` for `unitLike` (ignoring the elevation rule), takes the anchor itself first if it is standable, skips cells in `taken`, and returns the first `count` cells.

## 6. Combat interface (ROM implements it, CORE calls it; CORE tests use a fake)

```js
Combat = {
  // Pure: no RNG, no state change. One hit of att.moves[k] (id moveId) on def, with both units' current hp and stages.
  forecast(att: Unit, def: Unit, moveId: int) -> {
    min: int,       // previewDamage roll 15, no crit
    max: int,       // previewDamage roll 0, no crit
    critMin: int, critMax: int,   // the same with crit: true
    hitPct: int,    // 0..100; 100 when the move cannot miss
    critOdds: int,  // N of "1 in N" (E.critOdds[stage]); stage = clamp(mv.critStage, 0, 3)
  },
  // Draws through rand in the pinned order (section 8). Damage is NOT capped at def.hp; sim caps it.
  resolve(att: Unit, def: Unit, moveId: int, rand: (n) => int) -> { hit: bool, crit: bool, roll: int (-1 if missed), damage: int },
  // FE counter choice: the best of moveIds by ai.moveValue frac*acc; ties go to the lowest index in moveIds; null if moveIds is empty.
  pickCounter(def: Unit, att: Unit, moveIds: int[]) -> int | null,
}
```

**combat.js implementation** (ROM team; numbers checked in section 11):
- `createCombat(pack)` builds one ruleset: a JSON copy of `resolveRuleset('arena-gen3-standard')` with `id: 'tactics-m1'` and `level.battle = null`. `checkRuleset` returns `[]` for it.
- It keeps one cached 1v1 `createBattle({ pack, ruleset, teams: [[att.rec], [def.rec]], validate: false })` per `(att.id, def.id)` pair. `validate:false` is **required**, because the ROM party fails validation (section 11).
- Before each preview it writes `hp` into `b.s.sides[k].team[0].hp` and `stages` into `b.s.sides[k].team[0].sg`. It never touches `b.s.rng`.
- Accuracy mirrors `engine_exec.js checkAccuracy` without abilities, items or weather. If `mv.accuracy === 0`, the move hits and nothing is drawn. Otherwise `acc = applyAccStage(mv.accuracy, att.stages.acc - def.stages.eva)`. If `acc >= 100` the move hits with no draw. Otherwise the move hits when `rand(100) < max(1, acc)`.
- Crit: `rand(critOdds) === 0`. Roll: `rand(16)`. Damage: `b.previewDamage(0, moveId, { roll, crit })`.
- previewDamage returns ONE hit and returns 0 for status moves (`engine.js:1110-1115`). M1 has no secondary effects.

**CORE fake** (for the rules test): `forecast` returns fixed numbers from a table keyed by moveId. `resolve` makes the same draws in the same order and computes `damage = max - roll` (or another deterministic function). The draw order is what the test pins.

## 7. Trainer and stage (ROM side)

```js
// trainers_rom.js
export const PARTY = { ptrAt: 8, sizeAt: 43, stride: 40, evPtr: 4, ivs: 8, moves: 12, species: 20, item: 22, ability: 26, level: 28, nature: 31 };   // copied from tower_sets.js:37
export function readTrainer(rom, pack, tid) -> Trainer | null
Trainer = { id, classId, className, name, party: [{ species, level, moves: int[] (zeros dropped), heldItem, abilitySlot, nature (byte & 31; > 24 -> 0), shiny (byte & 0x80), iv: {…} (5 bits each, ROM_STAT_ORDER), ev: {…} (0 when the EV pointer is null) }] }

// field.js
export function loadStage(world, entry) -> Stage
Stage = {
  id, map: { group, num }, rect: { x, y, w, h },
  raw: RawGrid,
  anchors: { 0: cell (the entry warp's cell), 1: cell (the trainer object's cell) },
  trainer: int,
  squad: { species: int[], level: int },
}
```

**stage.manifest.json** may contain only these keys, which the rule audit whitelists. All values are ids, numbers and hashes:

```json
{ "schema": 1, "stages": [ {
  "id": "violet-gym", "map": { "group": 3, "num": 5 }, "rect": { "x": 0, "y": 0, "w": 19, "h": 21 },
  "trainer": 19, "foeObject": 1, "entryWarp": 0,
  "squad": { "species": [152, 155, 158], "level": 12 },
  "checks": { "size": [19, 21], "layoutId": 673, "blocksSha1": "ad4ccf7e8e08eeb4d2d7f946dfc931b29dbbb7c3",
              "trainerNameSha1": "3008ee29112a8ae6959823db626b7f1cf611f840", "classNameSha1": "2f764dd37ad4e0fddca5d8a569746ef07e3fbc02", "partySize": 3 } } ] }
```

- `blocksSha1` = SHA-1 of `map.blocks` as little-endian u16 bytes (the whole map).
- The name hashes are SHA-1 of the raw ROM bytes from the field start up to, but not including, the first `0xFF`. The name field is at most 12 bytes and the class field at most 13.
- I computed all of these values in Step 0 (section 11).
- `foeObject` is the object event's `localId`, and `entryWarp` is the warp's index in `events.warps`.

## 8. sim.js (CORE)

```js
export const SIM_VERSION = 1;
export const RULES_VERSION = 3;              // (genre) the combat rules: 2 = terrain bonuses + objectives + the status layer (status.js); 3 = 2 + the named rule features. (Integrated v1: the act-then-move rules below are the FEATURE 'act', actOn(state).) Was: 3 = act-then-move, follow-ups, abilities, every move kind, GUARD / EQUIP (RULES.md). The versus hello's `sim` is this number
export function createState({ seed, raw, anchors, units, order = 'fe', objective = null, plain = false }) -> State   // (genre) objective: see below; plain: rules 1 (state.plain = 1, no terrain bonus, no status layer: status / drain / recoil moves 'off', no afterHit, no upkeep)
export function step(state, command, combat) -> { state, events }   // pure: never mutates its input; throws SimError on an illegal command
export function hash(state) -> string        // 8 hex: FNV-1a 32 over canonicalJSON(state)
export function replay({ seed, raw, anchors, units, commands, objective, plain }, combat) -> { state, events, hash }
export function rand(state, n) -> int        // advances state.rng (used only through step)
export class SimError extends Error { code }  // codes below
```

```js
State = {
  v: 1, seed: u32, rng: u32,
  turn: int (from 1), phase: 0 | 1 (the side acting), over: null | { winner: 0 | 1 },
  terrain: Terrain,
  units: Unit[],          // P0.. then F0.., never reordered; fainted units stay with alive:false, cell:-1
  order: 'fe',            // (CORE build) the turnOrder kind createState was given; step reads it
  objective?: { kind: 'boss', unit } | { kind: 'survive', turns } | { kind: 'defend', cell, turns } | { kind: 'seize', cell }
                          // (genre) absent = rout, so every older state / save hashes exactly as before (objective.js)
}
Command =
  | { t: 'move',   unit, to: cell }                  // to ∈ reach(...).stops; once per phase; (rules 3) once more after acting while unit.canto > 0, which ends the unit
  | { t: 'guard',  unit }                            // (rules 3) the unit's action: 2/3 damage taken until its side's next phase
  | { t: 'equip',  unit, move: moveIndex | null }    // (rules 3) no action: the move it counters with (unit.ctr)
  | { t: 'cancel', unit }                            // undo the move (moved && !acted)
  | { t: 'fight',  unit, move: moveIndex, target: cell }   // target ∈ shapeCells(from the current cell); targetsOf non-empty
  | { t: 'wait',   unit }
  | { t: 'end' }                                     // every ready unit of the phase side waits
Event =
  | { t: 'phase', side, turn }
  | { t: 'move',  unit, from, to, path: cell[] }
  | { t: 'cancel', unit, to }
  | { t: 'hit',   unit, target, move: moveId, counter: bool, hit, crit, roll, damage (capped), hp (after), pp (attacker's after) }
  | { t: 'stat',  unit, move: moveId, stat, delta (applied, after clamping), stage (after), pp }
  | { t: 'faint', unit }
  | { t: 'wait',  unit }
  | { t: 'over',  winner }
  // (rules 3) | { t: 'self', unit, move } | { t: 'guard', unit, kind } | { t: 'guarded', unit } | { t: 'screen', unit, kind } | { t: 'endure', unit, why }
  //          | { t: 'intimidate', unit, target, blocked? } | { t: 'double', unit } | { t: 'hits', unit, n } | { t: 'equip', unit, move }
  //          | { t: 'cant', unit, why: 'slp' | 'frz' | 'flinch' | 'par' | 'recharge' | 'focus', counter? } | { t: 'confhit', unit }
  //          | 'move' events carry canto: true for the walk after acting; 'hit' events carry immune / later / protect when they apply
```
**Rules version 3 unit fields** (all absent / 0 in a version-2 state, so older states hash as before): `canto` (MOV left after acting), `used`
(actions taken: Fake Out), `chain` (Rollout / Fury Cutter), `lock` (recharge), `guard` ('guard' | 'protect' | 'endure'), `screen`, `ctr` (the
EQUIPPED counter move), `hurt` (damaged since its side's phase: Focus Punch), `ff` (Flash Fire), `intim` (foes its Intimidate has met), `lastSx`;
every unit (any version) also carries `ability` / `abilityId` (units.js abilityOf: the ROM slot's);
state `later` (Future Sight hits pending).

**SimError codes:** `over`, `not-your-phase`, `no-unit`, `fainted`, `already-acted`, `already-moved`, `not-moved`, `unreachable`, `move-off`, `no-pp`, `bad-target`, `no-targets`, and *(CORE build)* `bad-command` for an unknown `t`. They are checked in this order: `over`, then `no-unit`, `fainted`, `not-your-phase`, `already-acted`, then the per-command codes. A fight with a missing move index is `move-off`.

**Genre track additions (pinned).**
- `combat.forecast(att, def, moveId, state)` and `combat.resolve(..., rand, state)` take the state for the terrain bonus (terrain_fx.js): DEF scales
  min / max / critMin / critMax by (100 - DEF) % (at least 1), AVO is taken off hitPct (0-100; not for a move that cannot miss). No new draws: the
  accuracy draw is still `rand(100)` exactly when hitPct < 100, so the forecast and the result agree.
- `step` checks the objective (objective.js `check`) after each command (before the rout check, only while side 0 has units) and after a phase change.
- A save's `genre.gr` is the rules version it is played under; a save with none resumes `plain` (model.js resume; a campaign story battle also gets
  the old unit list: game.js buildCampaignStage `plain`). A campaign battle that throws on replay is dropped (effect `battleDropped`), the run kept.

**The rule feature `catch`** *(catch track; RULES.md "Catching"; one name in `RULE_FEATURES`, see "Rule features")*. `createState({ ..., feat, dex, barred, dark })`:
- Without `'catch'` in `feat` the state is byte-identical to the build before the feature (same keys, same hash: aa3e93df with no features,
  a116f4f1 with prod's `['break', 'curve', 'mapx', 'sup']`); `dex`, `barred` and `dark` are ignored. A battle saved before it (its `genre.ft`
  has no `'catch'`) resumes without THROW and still ends with RECRUIT ONE.
- With `'catch'` (not plain): `state.dex` (the caught species among the wild units, reserve waves included, sorted) and `state.barred` (the
  species among them that cannot be caught) only when non-empty; `state.dark = 1` only when true (a Dusk Ball's dark map).
- Command `{ t: 'throw', unit, item, target }` (`bad-command` unless `featOn(state, 'catch')`); the unit's action. Errors in order after the
  common ones: `no-item` (no bag, or none of `item` in it), `item-off` (not a ball: `combat.ball(item) < 0`), `bad-target`, `not-wild` (a
  trainer's Pokemon), `out-of-range` (Manhattan distance not 1..2), `barred`. The ball is spent. Event
  `{ t: 'throw', unit, target, item, ball, odds, shakes, caught }`; a catch sets the target `alive: false, cell: -1, caught: true` and pushes
  `state.caught[] { species, level, hp, maxHp, held, ball, item, by, unit }`. It is not a faint (no EXP); the rout check follows.
- Wild flight: at the start of each wild phase, a wild unit at 1/4 HP or less with no player unit adjacent flees on `rand(2) === 0`
  (event `{ t: 'flee', unit, cell }`; `alive: false, cell: -1, fled: true`).
- Combat adds `ball(itemId) -> ballId | -1` (the ROM item record +6, pocket 3) and `catchInfo(unit) -> { rate, types, baseSpe }`.
- campaign: `stageGame(i, starter, members, bag, plain, feat, cx)` / `wildGame(node, foes, members, bag, plain, feat, cx)` take
  `cx = { dex, barred, dungeon }`; a battle record keeps `battle.dex` (the dex it began with). After a win under `'catch'` the catches join
  (pc.js); a loss or a RETREAT keeps the catches and the bag as the battle left it.
- VERSUS: no bag (`state.bag` absent), so `throw` and `item` raise `no-item`; `'catch'` is in the hello's `feat` key, so a build without
  it is refused (and refuses this one).
- REWIND (turnwheel.js) is UI only: it restores a `canonicalJSON` snapshot taken before the FIRST command of a unit action and cuts the model's command log to its length then;
  `replay` of the cut log rebuilds the same state. foe_ai.js reads AI tags (ai_tags.js) but draws no random numbers.

**createState**
- `rng = seed >>> 0`, `turn: 1`, `phase: 0`.
- Units are placed with `spawnCells(terrain, unit, anchors[side], n, taken)`: side 0 first, then side 1. Each side's units are placed in slot order.
- *(CORE build, pinned)* createState emits nothing, and `step` never emits the opening `{ t:'phase', side:0, turn:1 }`. The UI shows the opening banner from `state.phase` / `state.turn`. `step` emits `phase` only when the phase changes.
- *(CORE build)* Placement is done one unit at a time: `spawnCells(terrain, unit, anchors[side], 1, taken)` per unit in slot order, side 0 first, with `taken` growing. For units with the same standability this gives the same cells as one `n`-cell call; it lets each unit's own water access apply.

**RNG.** `rand(n)`: `s = (Math.imul(s, 0x41C64E6D) + 0x6073) >>> 0; return (s >>> 16) % n`. This is the engine's generator (`engine_exec.js:51-56`) on `state.rng`. Only `combat.resolve` draws, through the `rand` closure sim hands it. Sim writes the advanced state back.

**Draw order for one `fight` command (pinned):**
1. For each target in `targetsOf` order:
   - accuracy `rand(100)`, only if `hitPct < 100`;
   - if hit: crit `rand(critOdds)`, then roll `rand(16)`.

   A miss draws nothing more.
2. Then the counter, if one happens: the same draw sequence for the counter-attacker.
3. `selfStat` moves, `move`, `wait` and `end` draw nothing.

**fight**
- Costs 1 PP of the move used, once per use however many targets there are.
- The damage on each target is `min(damage, hp)`. If `hp` reaches 0, sim emits `faint` right after that target's `hit`, then sets `alive:false` and `cell:-1`.
- `selfStat` adds `m.self` deltas to `stages`, clamped to -6..6. One `stat` event is emitted per stat, in `atk, def, spa, spd, spe, acc, eva` order.

**Counter (FE, plan §2):**
- It applies only to target codes 1 and 6, and only from the **primary** target.
- The primary must be alive, on the other side, and hold at least one `'damage'` move with `pp > 0` that `strikes` the attacker's cell from the primary's cell (section 5: adjacency for code 11, otherwise `shapeCells`). The attacker must also still be alive.
- The candidates go to `combat.pickCounter(primary, attacker, ids)`. The counter is a single-target hit on the attacker only, even if its code is 6 or 11. It costs 1 PP and never triggers a counter.
- Moves with code 11 get no counter. That is a site choice.

**Phase**
- `fight` and `wait` set `acted`. `move` sets `moved` and `from`.
- When every living unit of `phase` has `acted`:
  - emit `phase` for the other side, and reset `moved/acted/from` for that side;
  - when the phase returns to side 0, `turn++` happens before the event.
- The `turn.js` object decides this:

```js
// turn.js
export function turnOrder(kind = 'fe') -> {
  kind, canAct(state, unitId) -> bool,          // FE: unit.side === state.phase && alive && !acted
  phaseOver(state) -> bool,                     // FE: no unit of state.phase can act
  advance(state) -> { phase, turn },            // FE: other side; turn+1 when it becomes 0
}
```

**Win/lose** is checked after each command's whole exchange, counter included:
- if no foe-side unit is alive: `over = { winner: 0 }`, then emit `over`;
- else, if no player-side unit is alive: `winner: 1`.

Player victory is checked first (friendly fire can empty both sides in one exchange). Once `over` is set, every command throws `over`.

**hash**
- `canonicalJSON` is `JSON.stringify` with object keys sorted (recursively) and arrays in order. Integers only, so there is no float formatting.
- FNV-1a 32 runs over the string's UTF-16 code units: start `0x811c9dc5`, then `h ^= code; h = Math.imul(h, 0x01000193) >>> 0`.
- The output is 8 lowercase hex characters. Node and Chrome must give the same value (page test).

**replay** is `createState` followed by `step` for each command. The test runs it twice and expects identical hashes. Enemy-phase commands are part of `commands`; the AI is not re-run inside replay.

## 9. foe_ai.js (CORE)

```js
export function createFoeAi({ seed }) -> { nextCommands(state, combat) -> Command[] }   // the commands for ONE foe unit, or [{ t:'end' }] when none can act
```

The AI picks the first foe unit (by slot) that can act. Its candidate set is every stop in `reach`, times every `'damage'` move with `pp > 0`, times every target cell in `shapeCells` that gives a non-empty `targetsOf`. Scores are integers (hundredths of HP), computed with `forecast` on the unit as if it stood on the stop:

- `exp(f) = floor((f.min + f.max) * f.hitPct / 2)`, summed over the move's targets. An allied target (code 11) **subtracts** its `exp`.
- `ko = 50 * f.hitPct` for each other-side target where `f.max >= target.hp`.
- `counter`: computed for the primary target only, and only if `exp < primary.hp * 100`. It is the best `exp` among the primary's `'damage'` moves with `pp > 0` whose shape from its cell reaches the stop. It is 0 for code 11.
- `score = exp + ko - counter`.

The highest score wins. Ties are broken by lower stop cell, then lower move index, then lower target cell. The result is `[{t:'move', unit, to: stop}, {t:'fight', unit, move, target}]`. The `move` command is omitted when `stop === unit.cell`. *(CORE build)* The commands carry `unit` because `step` needs it. In the `exp < primary.hp * 100` test, `exp` is the expected damage on the primary alone. `nextCommands` returns `[]` when `state.over` is set or `state.phase !== 1`, so it never ends the player's phase.

If there is no candidate, the AI runs a multi-source Dijkstra from every living player unit over the **reversed** `stepTo` graph (an edge a -> b of cost k is relaxed from b back to a), so `dist[c]` is what it costs THIS foe to walk from c to a player cell by its own forward steps; no MOV limit, other units passable. It moves to the stop with the least distance (ties to the lower cell), then `wait`s. *(Review fix 2026-12-15: the search used to run forward from the players, which jumps one-way ledges the foe cannot climb back, so a foe walked into the dead end below a ledge and stayed; `rules_test` `ai-approach-ledge`, mutant A12.)*

`selfStat` moves are never chosen in M1. That is a site choice.

The xorshift stream (`createRng(seed)` from `ai.js:36` may be copied) is created but **M1 draws nothing from it**. The test pins that two runs give equal commands.

## 10. UI shapes (later phase; listed so nothing blocks)

```js
View = { scene: 'title'|'map'|'result', camera: { x, y } (pixels), cursor: cell, phase, turn,
         sel: null | { unit, stops?: cell[], shape?: cell[], menu?: { items: [{ label, enabled }], index } , forecast?: Forecast },
         anim: null | { kind: 'walk'|'bump'|'drain'|'banner', ... }, result: null | { winner } }
model.press(model, button) / pointer(model, x, y, kind) / tick(model) -> { model, effects: [...] };  view(model) -> View
screen.draw(view, assets, into: Uint8ClampedArray(240*160*4))
words.js: export const WORDS = { ... }; export function fallbacks() -> string[]
```

## 11. Step 0: plan facts checked against the ROM

All of this comes from read-only scripts in the session scratchpad (`step0/*.mjs`), run on `gba/gbaWasm/roms/Pokemon SoulGold (v1.1.1).gba`. `loadPack` reported `verified sha256 8071e2c3…060a`.

| Plan fact | Result |
|---|---|
| Map 3.5 is Violet Gym, 19x21 | **Confirmed.** `world.map(3,5)`: 19 x 21, layout 673, regionSection 196. Section 196 is shared only by 0.2 (54x55, the city) and 3.0-3.4 (buildings). The single warp of 3.5 is at (9,19), leading to 0.2 warp 7, and 0.2's warp at (23,36) leads back to 3.5. The render shows a gym with a blue-haired leader, two Bird Keepers, a bird statue and a door mat. |
| The leader's object | Object localId **1** at **(9,4)**, elevation 0. Its script has `0x5c` at +19 with trainer u16 at +22 = **19**. In this ROM, trainerbattle is `0x5c, u16, u16 trainerId`; the +3 reading resolves to a named trainer for 361 of 362 trainer scripts. Other objects: localId 2 and 3 are trainers 358 and 9; localId 4 is not a trainer (inferred: its script reaches `0x02` end before the next `0x5c`); localId 5 is a follower Pokemon sprite inside the wall row. M1 uses only trainer 19's party. |
| Trainer 19, 3 Pokemon, L11-12 | **Confirmed.** Class 32. Species 16 L11 (moves 33, 16, 98), species 207 L11 (98, 40, 106), species 17 L12 (33, 189, 64) holding item 520. All have ability 0, nature 0, IV 12 for every stat, EV pointer null. Trainers 26 and 891 carry the same name (rematch parties). Names are checked by SHA-1 only (`stage.manifest.json`, `rom_test` E2-E4, E9, E11). |
| Entry and spawns | The entry warp cell (9,19) has behaviour 0x65. 141 cells are reachable from it at elevation 3; the leader's cell is 23 steps away. Plain BFS order gives (9,19), (9,18), (8,19) and (9,4), (9,5), (9,3); `createState` skips a cell with a unit directly above or below it, so the units start on (9,19), (8,19), (10,19) and (9,4), (8,4), (10,4) (`rom_test` D1-D2, D8-D9; review fix 2026-12-15). |
| Terrain of 3.5 | Behaviours: 0x00 (140 open, 164 wall), 0x0f (35 open, 59 wall), 0x65 (1 open). Every open cell is at elevation 3. The 35 open 0x0f cells are the brown wooden platforms, which are **cut off** from the walkable floor (BFS: none reachable). The wall 0x0f cells are the dark strips. M1 classifies 0x0f as ground, which has no effect here. |
| Grass 0x02 / 0x03 / 0x07 | Looked at: 0x02 is tall grass (map 0.16), 0x03 long grass (24.14), 0x07 short grass (19.8). Cost 2 as planned. |
| **Sand 0x06** | **Corrected:** map 0.47 draws 0x06 as tall dry grass on sand, so it is classed `grass`. Cost 2 is unchanged. |
| Sand 0x21 | Confirmed: beach sand (0.23, 26.18). |
| **Water 0x17** | **Corrected:** 0x17 is walkable ground at elevation 3 (1261 of 1338 cells). It is drawn as beach sand at the shoreline (0.23, 26.18) and as pale snowy ground in 19.8. It is classed `sand`, not water. |
| Water 0x10 / 0x15 / elevation 1 | Confirmed: 0x10 at e1 is cave water (25.14) and 0x15 at e1 is ocean (0.40). Some cells were not looked at: 0x10 at e3 (24.104, drawn as flat blue) and 0x15 at e4 (1424 cells). The rule classes them as water. |
| **Ledges 0x38 / 0x39 / 0x3b** | **Corrected.** Ledge cells are **collision 1** (0x3b: 1465 of 1516, 0x39: 167 of 212, 0x38: 223 of 238), and the jump crosses them. Directions looked at: 0x3b south (23.46), 0x39 west (23.46), 0x38 east (0.20). 0x3a has **0** cells. 0x38 also marks sea rocks (0.40) and indoor furniture (24.44), so a cell is a ledge only when its before and beyond cells are open non-water. The collision-0 jump cells are sand shore corners (0.40). |
| Learnsets at L12 | Species 152: moves 45, 75, 77, 235; only 75 is usable in M1 (the others are status moves, `'off'`); this is an issue for the owner. Species 155: 43, 52, 108, 98 (usable: 52, 98). Species 158: 43, 55, 99, 44 (usable: 55, 99, 44); 158's learnable moves include move 57; the other two do not. MOV: 152 is 3, 155 is 4, 158 is 3; the three foes are all 5 (Flying). Pinned by `rom_test` F5 (ids, plus a SHA-1 of the names), F13-F16. |
| Target codes | Move 75 is code 6 (foes). Moves 52, 55, 44, 99, 98, 33, 16, 64, 40 and 189 are code 1. Moves 106 and 235 are code 7. Moves 43 and 45 are code 6 (status). |
| Ruleset `level.battle:null` + `validate:false` | Confirmed: `checkRuleset` -> `[]`. `createBattle` with the object ruleset gives phase `move` and each Pokemon at its own level; the unit stats equal `battleStats` (`rom_test` F17). **Validation is required to be off:** with it on, a party member of trainer 19 is rejected (`move.illegal`: one of its ROM moves is below the Arena's level gate; `rom_test` G7). |
| previewDamage on it | Pinned in `rom_test` G10-G18: the roll-0 / roll-15 / crit previews, a +2 Sp. Def stage and a -1 Sp. Atk stage on the preview, restoring the stages, and that the preview is **not** capped at the target's HP (sim caps it). Status moves preview 0. |
| Parity figure | L50 Charizard (6) Flamethrower (53) on Venusaur (3), default ruleset, nature 0, EV 0, equal IVs on both sides (0 or 31): **132** at roll 0 and **110** at roll 15. Confirmed. |

## 12. ROM step: what was built and what it added to this contract

Built: `js/trainers_rom.js`, `js/units.js`, `js/field.js`, `js/combat.js`, `stage.manifest.json`, `package.json`, `tools/pokemonTactics_lib.mjs`, `tools/pokemonTactics_rom_test.mjs`. Everything in §2, §4, §6 and §7 is implemented as written; the items below are **additions or clarifications**, none of them changes a shape CORE consumes.

1. **Import specifier** (§0 ground rules): `'../../pokemonarena/js/<file>.js'`, relative, for browser + Node.
2. **`trainers_rom.js` also imports `tables.js`** for `STAT_KEYS` (the ROM IV/EV byte order `hp, atk, def, spe, spa, spd`), instead of copying the order.
3. **Extra exports** (all optional for CORE):
   - `trainers_rom.js`: `NAME_MAX` (12), `CLASS_NAME_MAX` (13), `nameBytes(rom, tid)`, `classNameBytes(rom, classId)` (raw field bytes up to the first 0xFF), `sha1Hex(bytes)`, `trainerHashes(rom, tid) -> Promise<{ nameSha1, classNameSha1 }>`. `readTrainer` returns null for an id outside `1..TRAINER_TABLE.count-1`, an empty name, a party size outside 1..6, a bad party pointer or an unknown species. `abilitySlot` = index of the ROM ability id in the species' abilities (0 when the field is 0 or not found), as `tower_sets.js` readGym reads it.
   - `field.js`: `stageHashes(world, entry) -> Promise<{ size: [w, h], layoutId, blocksSha1 }>` (compare with `entry.checks`), and `StageError` with `code` ∈ `no-map`, `bad-rect`, `no-warp`, `no-object`, `anchor-outside` (thrown by `loadStage`). SHA-1 uses `globalThis.crypto.subtle` (async; browser secure context and Node 19+), so the ground rule "no `node:` imports" holds.
   - `units.js`: `tacticsRuleset()` (the same ruleset combat.js builds), `SURF_MOVE = 57`, `PLAYER_IV = 31`. `rec.gender` is `'-'`/`'F'`/`'M'` from the species' gender ratio (a two-gender species is `'M'`, as `tower_sets.js` genderFor).
   - `createCombat(pack)` also returns `ruleset`.
4. **combat.js battle cache** is keyed by `att.id`, `def.id` **and** both records (JSON), not by the ids alone, so a later stage that reuses ids with different Pokemon never gets a stale battle. Each preview writes `hp` and all seven `sg` stages (missing ones as 0) of both units.
5. **`pickCounter` inputs to `ai.moveValue`**: `me` = the counter-attacker `{ level, stats: { hp: maxHp, ...stats }, ty (from its engine battle mon), stages, status: 0, ab: ability name }`, `foe` = the same for the attacker plus `hpFrac = hp / maxHp`; weather 0. Strictly greater value wins, so ties keep the first id.
6. **`forecast.hitPct`** is exactly the threshold `resolve` draws against: 100 when `mv.accuracy === 0` or the staged accuracy is ≥ 100, else `max(1, staged)`. So "`rand(100)` only if `hitPct < 100`" in §8 and §6 agree.

Owner question still open from Step 0: Chikorita at L12 has one usable move (Razor Leaf).

## 12. CORE build notes (2026-12-15)

The changes and clarifications made while building the CORE modules are marked *(CORE build)* in sections 5, 8 and 9. The ROM team needs none of them to build its modules; they matter to whoever writes `boot.js` / `model.js`. Summary:
- `State` gains `order`.
- `bad-command` is a new SimError code, and the order the codes are checked in is pinned.
- `step` never emits the opening phase event.
- Units are placed one at a time.
- Counter eligibility goes through `strikes`, which uses adjacency for code 11.
- AI commands carry `unit`, and the AI returns `[]` outside the foe phase.
- A target list never contains the user, except for `selfStat`.

Extra exports beyond the signatures above (all pure):
- `terrain.js`: `DIRS`, `DELTA`, `neighbor(w, h, i, dir)`, `mayWater(unit)`.
- `reach.js`: `unitById`, `unitAt`, `strikes`.
- `turn.js`: `ORDERS`.
- `sim.js`: `STAT_ORDER`, `ERROR_CODES`, `canonicalJSON`, `fnv1a`.
- `foe_ai.js`: `FOE_SIDE`, `createRng` (copied from `ai.js`), `scoreCandidate`.

`tools/pokemonTactics_rules_test.mjs` pins all of this. It runs 56 named checks plus 68 source mutants, and each mutant must fail its named check while the unmutated twin passes it.

## 13. Review fixes (2026-12-15)

- `foe_ai.js` approach: reversed-graph distance (§9).
- `sim.js` createState: a unit's spawn cell is the first BFS cell with no unit directly above or below it, else the first BFS cell (`create-state`, mutant S26).
- `units.js` `offReason(mv)`: a damaging move whose mechanics are more than one plain hit is `kind: 'off'` (effect kinds in `OFF_EFFECT_KINDS`, `strikeCount > 1`, raw byte 5 bit 0 (2-5 hits) or bit 1 (the user faints), an ADDITIONAL `recharge` / `rampage`). No M1 move changes kind (`rom_test` F6-F7, F25-F26).
- `model.js` / `screen.js`: overlay layers, all steady (reach blue, attack ring red, a foe's reach purple + deep-red ring, aim cells red, hit cells deep red), TINTED by the GBA's alpha blend on the 5-bit values toward ROM colours (`screen.js` `TINT`, `blend`; acted units still BLDY `bldy`), `overlay.path` (the route arrow), the side mark + HP gauge under every unit (`units[].hp/maxHp/stg`), the turn tag's corner (`turnTag.place/left`, model.js `TURN_TAG`), STATUS pages (`status.page/pages/mv`, model.js `STATUS_PAGES`, `STATUS_TAB`), the forecast's `left.move/after/eff`, `right.counter/after/eff`, `list`/`warn` for spread moves and its geometry (`forecastGeom`: 70 px + 11 per listed unit, `top`), `msgOpts` ({ more, tick, who, top }), a hold after every HP drain with no line after it, the exchange windows kept open into a counter, ROM stat words and adverbs, the ROM no-effect line, the camera stopping above the map's last open row, the cursor unit drawn on top, foes' windows on the right, the intro camera on the foe, FIGHT/BACK chips at the picture's edge, NO TARGET in the move panel, the target count in the forecast.

## 13. Campaign additions (story v1)

- **sim.createState**: a unit may carry `anchor` (a cell). It spawns by `spawnCells` from that cell instead of `anchors[side]`. Units without it are
  placed exactly as before (the quick battle's hashes and goldens are unchanged).
- **units.js**: `memberUnits(pack, members)` (the roster, each at its own level, the squad's record rule) and `armyUnits(pack, trainers, anchors)` (several
  trainers' parties as one army `F0..`, each unit with `anchor` = its trainer's cell and `trainer` = the trainer's index).
- **field.js**: `loadCampaignStage(world, entry)` -> `{ id, map, rect, raw, anchors, trainerAnchors }` (a trainer anchors at its ROM object, `object:
  localId`, or at a ROM coord event, `coord: index`).
- **model.js**: `begin(seed, save?)` starts (or resumes) a game already on the map; `env.intro = [{ cell, text }]` is read first (the camera on each
  cell); `env.campaign` makes the last trainer's first unit the leader the camera shows for the challenge.
- **game.js**: `buildKit({ rom, textManifest })` decodes the shared ROM pieces once; `buildGame` takes an optional `kit`; `buildCampaignStage(kit, { entry,
  trainers, members })`.
- **story.js / progress.js / campaign.js / campaign_screen.js / campaign_game.js**: see their headers. All pure ES modules (no DOM, clock or storage).

## Items track (held items, the bag, drops)

- **units.js**: `Unit.item` (the item the unit carries, 0 = none; from `rec.heldItem`); `memberUnits` takes `member.held`; `wildUnits(pack, list, anchor)`
  makes wild foes with `wild = { common, rare }` (the species' ROM held items).
- **sim.js**: `createState({ ..., bag })` (the player's bag, `state.bag`); a `wild` unit's item is rolled in createState (`drops.js`, never on `state.rng`).
  New command `{ t: 'item', unit, item }` (an HP medicine on the unit itself; errors `no-item`, `item-off`, `full-hp`). New events
  `{ t: 'item', unit, item, kind: 'hp'|'turn'|'sash'|'after', from, hp, consumed }`, `{ t: 'stat', unit, item, stat, delta, stage }` (a stat berry),
  `{ t: 'drop', unit, item, by }`, `{ t: 'use', unit, item, from, hp }`; `state.loot = [{ item, from, by }]` (lazily created). The optional Combat methods
  `itemOnHp(unit)`, `itemTurn(unit)`, `itemSash(unit, damage)`, `itemAfter(unit, total)`, `medicine(itemId)` are called only when present (the CORE fake has
  none, so every item is inert there and the CORE rules are unchanged).
- **combat.js**: `createCombat(pack, { pocketOf })`; the units' `item` is written into the engine mon (`it`) when it works on the grid (`items.js heldOf`),
  so the forecast and the hit include it; the crit stage includes the item's `critBoost`; the item hooks run on `Battle.scratch()` copies.
- **items.js / bag.js / drops.js**: see their headers. **progress.js**: `SAVE_SCHEMA = 2`, `migrateSave`, `validBag`.

## Rule features (track A, 2026-12-16): how rules change from here on

`RULES_VERSION` is **3** and stays 3. Version 3 = the version-2 rules **plus a named feature set**. A rule change is a new NAME in
`sim.js RULE_FEATURES` (with its own `// [rules:<name>]` fenced code), never a new number, so parallel tracks combine by taking the union of
their names (the integrator's whole job for versioning: one `RULE_FEATURES` array holding every track's names).

```js
export const RULES_VERSION = 3;                       // the versus hello's `sim`; a build of 2 refuses a build of 3 and is refused
export const GENRE_RULES = 2;                         // a save whose genre.gr >= 2 plays the genre rules (below: plain, as before)
export const RULE_FEATURES = ['break', 'curve'];      // what this build plays a NEW battle under (track A)
export const featKey = (list) => sorted names joined by ','      // the versus hello's `feat`, the saved match's `feat`
export const featOn = (state, name) -> boolean        // the ONLY way a rule asks whether it is on
createState({ ..., feat })                            // state.feat = the sorted names; ABSENT when empty (a version-2 state hashes as before)
replay({ ..., feat })
```

- **Where the feature set comes from** (model.js `featFor`): VERSUS = `RULE_FEATURES` (the hello guarantees both peers have the same); a campaign stage
  = the stage game's `env.feat` (campaign.js: a new battle `RULE_FEATURES`, a resumed battle WITH commands its save's `genre.ft`, none = `[]`);
  a resumed quick battle its save's `genre.ft` (none = `[]`); a new quick battle `RULE_FEATURES`.
- **Saves**: `genre.gr` = 3 (1 when plain), `genre.ft` = the state's features. A version-2 save (`gr` 2, no `ft`) resumes with NO features,
  byte-identical (tools/pokemonTactics_compat_test.mjs). `game.replay(seed, commands, feat)` takes the battle's own features
  (campaign.js `cleared` passes `c.inner.sim.feat`).
- **Versus**: the hello carries `sim: RULES_VERSION` and `feat: featKey(RULE_FEATURES)`; a peer whose `sim` or `feat` differs (or has no `feat`)
  is refused. The saved match carries `feat` too; one with another key is not replayed.
- **A feature may also change the STAGE, not only the sim** (`curve`): the stage game is built for the battle's feature set
  (`stageGame(i, starter, members, bag, plain, feat)`; campaign.js keys its stage-game memo by `b.feat`), so a battle saved before the feature
  rebuilds the stage it was played on.

Track A's names:
- `break` -- Engage's BREAK (sim.js `breaks`, `[rules:break]`): after the attacker's hits, if the PRIMARY target took damage (> 0) from a move the ROM type chart makes
  super effective on it (`combat.typeMult(att, def, moveId) > 0x1000`, UQ4.12), it does not counter: event `{ t: 'break', unit: primary, by, move }`
  instead of the counter. No draw is added or removed (the counter's draws simply do not happen). `combat.typeMult` is optional (absent = never).
  foe_ai.js weights a breaking move's counter cost by its miss chance.
- `curve` -- curve.js: the Johto campaign's early-stage tuning (foe cap, levels, AI tags of named stages), applied by campaign_game.js
  `stageGame` only when the battle's features hold `curve`.
- `curve2` -- (v1.1.0) curve.js: a patch with `since: 'curve2'` (Ultra Violet's Route 22 rival, moved by save schema 8 to right after the lab)
  applies only when the battle's features hold `curve2` as well; a battle saved by v1.0.6 or before keeps the levels it was played with.

Not a battle rule, so not a feature: the CLASSIC / CASUAL fainting mode (fainting.js) is a property of the RUN (`run.faint`, absent = casual)
and acts only after a stage is won (campaign.js `cleared`), after the replay.

**The rule feature `near`** *([wild:near]; RULES.md "Wild placement")*. No sim rule reads it: `game.js buildWildStage` calls `wild_near.js applyNear`
before the state exists, setting each wild unit's `anchor` to a cell 2..4 walking steps from the nearest squad cell (`nearCells({ raw, anchors, units, key })`;
the squad cells are computed exactly as `createState` places side 0, so `createState` spawns each wild unit on its anchor). `key` = the field id and the drawn
foes, so the cells follow the encounter, not the battle seed. Without `'near'` in `feat` (a battle saved before it, or plain) the wild units keep the
field's foe cell: same units, same hash (`tools/pokemonTactics_wildnear_test.mjs` pins origin/prod's hashes). Trainer stages are untouched.
**The rule feature `deploy5`** *([deploy5]; RULES.md "The deploy limit")*. The campaign's deploy limit follows the badges held: `deploy_limit.js`
`DEPLOY_BY_BADGES` (zone -> [[badges, limit], ...]), `deployLimit(zone, badges)`, `limitFor(zone, clearedIds)` (badges = `mart.js badgesOf`; a zone with
no Mart, the hidden SoulGold Kanto, counts its own `BADGE_STAGES`).
campaign.js reads it (`DEP(c)`) only while `RULE_FEATURES` holds `'deploy5'`. One sim rule: `createState` places a side-0 unit, when `feat` holds
`'deploy5'` (and not plain), on the first BFS candidate that also `reach.js joinsStart` (not a walled pocket), and `wild_near.js squadCells(..., back)`
mirrors it (`applyNear({ ..., back })`, game.js passes `hasFeature(feat, 'deploy5')`). No squad of 1-4 moves (the test compares every stage and wild
field with and without it), so a battle saved without it replays the same. `progress.js validBattle` refuses `deploy.length > limitFor(zone, cleared ids)`.
**The rule feature `rout`** *([blockers:rout], v1.0.5; RULES.md "Objectives")*. No sim rule reads it: `genre_stage.js applyStage(pack, { ..., feat })`
takes the manifest objective through `objective.js specOf(spec, feat)`, which turns a DEFEAT (`{ kind: 'boss' }`) into ROUT (`null`) when `feat`
holds `'rout'`; every other objective is unchanged. The stage game is built for the battle's own features (`stageGame(..., feat)`), so a battle
saved without `'rout'` rebuilds its boss objective and replays to the same hash. The world-map stage preview (campaign.js `stagePreview`)
shows a NEW battle's objective (`RULE_FEATURES`). `tools/pokemonTactics_blockers_test.mjs` checks every DEFEAT stage of the manifest both ways.

**The rule feature `meet`** *([meet:stage]; RULES.md "Where a trainer battle starts")*. No sim rule reads it: `game.js buildCampaignStage` calls
`meet.js meetStage({ raw, anchors, units, feat, objective })` after `applyStage` / `applyMapx` and before the state exists. It returns copies of the
units with each side-0 unit's `anchor` set to its DEPLOY TILE (by slot), and in DEFEND mode the nearest trainer party's `anchor` moved; `anchors[0]`
becomes the first tile's cell. `mode`: `'kept'` (the ROM entry already opens in the band), `'you'` (the deploy area walks up from the entry),
`'foe'` (DEFEND: that party walks up from its ROM object), `'none'` (no side 0, or no strict tiles: built as before). The band is `MEET = { min: 3,
max: 4, man: 4, far: 16 }`: GAP (`gapOf`: least ground-walker cost, `reach.js`, from a tile to a free cell beside a foe) in min..max, every tile at
Manhattan >= man from every foe; else the least GAP up to `far` that keeps `man`. The tiles are `placeCells` = `createState`'s own spread, so the
state's cells equal `meet.tiles` slot by slot. The stage game exposes `meet: { mode, gap, tiles, cell, trainer }` (or null). Without `'meet'` in
`feat` (a save from before it, or `plain`) nothing is called: same units, same hash (`tools/pokemonTactics_meet_test.mjs` pins origin/prod 2506cd06's
hashes for every trainer stage and resumes a mid-battle save byte-identical). Wild stages, the quick battle and versus do not call it.

**The rule feature `win`** *([win:stage]; RULES.md "The ground a trainer battle is fought on")*. No sim rule reads it: `game.js buildCampaignStage`
loads the stage on its manifest rect (`stage0`), lays it out (`applyStage`, `applyMapx`, `meetStage`) once there (`L0`), then calls
`win.js windowStage(stage0, entry, judge)`. It returns `{ stage, win }`: a stage CUT to the window (`rect` in map cells, `raw` = the ROM cells of that
piece, `anchors[0]` = the APPROACH, `trainerAnchors` cut-local; a REINFORCEMENT trainer outside it anchored by `nearCell`) and `win = { mode: 'cut' |
'own' | 'whole', x, y, w, h, approach, from }`. `judge(cut)` lays the cut stage out and accepts it when meet's GAP is in `MEET.min..max(MEET.max,
L0's GAP)` and no more foes (nor the mark) are out of walking reach than on `L0`; the first accepted window is built, none: the stage's own rect
(`mode 'own'`). `WIN = { w0: 17, h0: 12, wMax: 20, hMax: 14, pad: 2, lean: 4, tries: 64 }`. Key cells (the trainers at the start + the mark) that need more than `wMax` (`hMax`) with one cell around them: on that axis the window is their span + 2 `pad` (clipped by the rect). `applyMapx` maps a wave's ROM cell outside a cut stage to
`nearCell` (its edge). Everything downstream (`createScreen`, the camera, the MAP overview, `replay`) reads `stage.rect` / `stage.raw`, so it draws and
plays the window only. The stage game exposes `win` (a copy, or null). Without `'win'` in `feat` (a save from before it, or `plain`) nothing is
called: the stage's rect, same units, same hash (`tools/pokemonTactics_win_test.mjs` pins ec93a425's hashes for every trainer stage and resumes a
mid-battle Cherrygrove save byte-identical). Wild stages, the quick battle and versus do not call it.
## Track B (preparations, promotion, supports) and the rules versioning scheme

**Rules versioning (integrated).** Track B's flag `'sup'` is one name in the single `RULE_FEATURES` list above ("Rule features"); `RULES_FEATURES`
and `rulesTag()` remain as aliases (`RULE_FEATURES`, `featKey`). A campaign battle's features come from its save's `genre.ft`; a resumed battle
whose features lack `'sup'` resumes with no support bonds. The versus hello and saved match carry the one `feat` key. Supports are INERT on a state
with no `bond` on any unit (the exact old numbers and hashes).

**sim / combat (supports).** `Unit.bond?: [[partnerId, rank 1..3], ...]` (units.js `memberUnits` copies `member.bond = [[slot, rank]]`).
`support.js supportOf(state, unit)` -> `{ hit, avo, n }`. `combat.js` adds it through the same AVO path as the terrain: `avo = terrain AVO + defender's
support AVO - attacker's support HIT` (forecast, resolve and accuracy agree; no new draws); `forecast(...)` returns `terrain: { def, avo }` = the
terrain's own part and `support: { hit, avo }` when a bonus applies. Under `state.plain` there is none.

**model.js** `tactics.preview(seed)`: the stage as `begin(seed)` starts it, on the map, nothing queued (PREPARATIONS' MAP). The forecast view's
`left.sup` / `right.sup` = each side's support HIT now.

**progress.js** `gainExp(pack, member, exp, { hold: true })`: levels and learned moves, no evolution (the campaign offers it). **promote.js**:
`optionsAt(pack, member, bag?)`, `optionsFor(pack, member, itemId)`, `evoItems`, `romLines(rom)` (the ROM's evolution lines, found by anchor at run
time), `frameAt(t)`, `EVO_T` / `EVO_END`.

**campaign.js** scenes: `prepmap` (c.prep = { b, hold, seed }; c.inner = the preview), `promote` (c.promo = { q: [{ ri, opts }], from: 'gain'|'bag',
phase: 'choose'|'anim'|'done'|'stopped', cur, t, pick }), `bond` (c.bond = { ups: [{ a, b, rank }] }). After the EXP screen: loot -> bond -> promote
-> recruit -> the world map. Effects: `prepMap`, `formation`, `evolving`, `evolved`, `evoStop`, `evoCancel`. The deploy view of a story battle has
`prepChips` (MAP = cursor n + 1, ITEMS = n + 2; BEGIN stays n at CGEOM.chip). The member view has `supChip` and, with X, `supPage`.
## Track C (map systems) under the integrated rules versioning

(Integrated A+B+C, 2026-12-16.) Track C's id `mapx` is one name in the ONE feature list, `js/rules_features.js RULES_FEATURES =
['act', 'afoot', 'ballblock', 'break', 'carry', 'catch', 'charge', 'curve', 'curve2', 'fh', 'genes', 'held', 'items3', 'mapx', 'meet', 'near', 'rescue', 'rout', 'sexp', 'struggle', 'sup', 'win']` (sim.js `RULE_FEATURES` is that list; integrated v1 added `act` (tfix-1's rules), `items3` (MART) and `catch` (the catch track, section 8), then `charge`, `fh` and `rescue` (round 3, tr3-d); `RULES_VERSION` = 3; see "Rule features" above). There is no separate
`gf` / `rx` / `rf`: a save carries `genre.ft`, the versus hello and saved match carry `feat`. campaign_game.js `stageGame` builds fog and waves only
when the battle's features hold `mapx`, so a version-2 save (no `ft`) resumes without fog and waves on its old unit list.
- Track C's id: **`mapx`**. State keys it adds (only on a stage that uses them, so every other state hashes as before):
  `state.fog = { sight }`, `state.reserve = [{ turn, cell, unit }]`, `unit.eye` (fog stages), `unit.amb` (an ambushed move, cleared by the unit's next
  move). Events: `{ t:'arrive', unit, cell }` (right after the enemy-phase `phase` event), `{ t:'move', ..., ambush: foeId }` (the walk cut short).
  `createState` / `replay` take `fog` and `waves` (`[{ turn, cell, units }]`, mapx_stage.js applyMapx). SimError: `cancel` after an ambush is
  `already-moved`. Win rule: side 0 wins a rout only when `alive[1] === 0 && pending(state) === 0`.
- Code of each track sits in fenced blocks (`// [mapx:...] begin/end` or a trailing `/* [mapx:...] */`) and new modules (`fog.js`, `waves.js`,
  `mapx_stage.js`, `mapx_view.js`, `mapx_screen.js`, `rules_features.js`).

## MART track (money, POKe MART, field items, the ITEM action under the rule feature `items3`), 2026-12-16
<!-- [mart] begin -->
**Rule feature `items3`** (one name in `rules_features.js RULES_FEATURES`; `featOn(state, 'items3')` is the only test). sim.js case `'item'`:
`featOn(s, 'items3') ? item_use.js useItem3(s, u, cmd, combat, events, fail) : useItem(...)` (a state without it plays the old HP-only, on-yourself item).

```js
// command (items3): { t: 'item', unit, item, target?, move?, cell? }   target: the user (absent) or an adjacent ally (a fainted one for a revive);
//                    move: the move slot an Ether restores; cell: optional revive cell (else the first free neighbour in DIRS order)
ERROR_CODES += 'no-effect'                            // (with 'no-item', 'item-off', 'bad-target')
combat.itemEffect(itemId) -> null | { use, hp, cure, conf, revive: 0|'half'|'full', stages: {stat: n}, focus, mist, pp: n|'full', ppOne, escape, ball, levelUp }
                                                      // game.js host.effectOf = items.js info(id).effect (items.js effectOf: the ROM effect bytes)
item_use.js: gridEffect(combat, id), itemTargets(s, u, id, combat) -> unit ids, reviveCell(s, u, t, want), useItem3(...)
events: { t: 'use', unit, item, target, from, hp } { t: 'cure', unit, st, item, bag: true } { t: 'stat', ..., item, want } { t: 'focus', unit, item }
        { t: 'pp', unit, item, move, from, pp } { t: 'revive', unit, by, item, cell, hp } { t: 'escape', unit, item } then { t: 'over', winner: -1 }
state: unit.focus (Dire Hit: crit stages, combat.js critOddsOf(mv, b, att)); s.over = { winner: -1, fled: true } after an escape item
```

**model.js** modes `itemTarget` (who: rows of unit ids with HP) and `itemMove` (an Ether's move: rows with PP), both in the items window; the
`revive` event queues `look` + `appear` (the unit shown again on its cell).

**money.js** `startMoney(rom, 'sg'|'uv')`, `classMoney`, `trainerPrize`, `prizeOf(rom, zoneRom, trainers)`, `sellPrice`, `addMoney`, `MONEY_MAX`.
**mart.js** `MART_ROM` (zones, nodes, rooms, clerk script offsets), `stockOf(ctx, zone, node, progress)`, `buy` / `sell` (pure: `{ run, ok, why, bonus }`),
`openMart(stock, greet)`, `martPress(st, run, action, kit, text)` -> `{ st, run, fx, close }`, `martView(...)`, `romFill(rom, at, vals, codes)`
(a ROM string with its `{FD0n}` buffers filled), `SHOP_TEXT` / `FIELD_TEXT` (SoulGold string offsets), `FIELD_USE` (field-use function pointers).
**mart_screen.js** `createMartScreen({ ui, h, items, TEXT }).draw(f, view, world)`; `SHOP_GFX`, `shopFrame(rom)`.

**campaign.js** host `shop` = `{ text, field, stock, prize, startMoney, greet, bye, room }` (campaign_game.js builds it); scene `'mart'`
(`c.shop = { node, st }`; view `v.mart` = martView + `msgLines`, `v.room`); a town node's menu row `'mart'`; `run.center` set at a Center; Repel in
`arrive()`; field items in the BAG (`B.use` member pick, `B.say` a ROM line); `c.prize` paid in `cleared()` on every won trainer stage (a replay too); `keepBag(c)` on a loss,
retreat or flee under `items3` (the live battle's bag plus every non-escape `item` command handed back). After a loss / retreat / flee with catches the
CAUGHT scene shows them (`c.caughtUi.after` = `'lost'` | `'world'`, `.wmsg` the map line kept for after). The PC asks before a move (`c.pcUi.ask = { cur }`).
The story's `additem` / `removeitem` also reach `run.bag` (story api `giveItem` / `takeItem`); the story NEW GAME's run carries the schema-6 fields. Effects: `martBuy`, `martSell`, `martBye`, `escapeRope`, `repel`, `repelOff`, `rareCandy`, `fieldHeal`, `fled` (the prize is a ROM page after the defeat lines, `c.prize`).

**[ow-wild] progress.js** `SAVE_SCHEMA` **8** (`SAVE_SCHEMAS_READ` 1-8; `migrateOwWild` 7 -> 8 changes nothing but `v`). Schema 8 adds two OPTIONAL fields: `battle.owf` = `{ map: { group, num }, rect: { x, y, w, h }, player: [x, y], foe: [x, y] }` (`validOwField`; a wild battle with `owf` is an overworld encounter: its stage is `campaign_game.js owWildGame(owf, foes, ...)`, not a world node's field) and the packed story's `wild` = `{ r, w, buff, steps, prev, imm, rs, esc? }` (`validWild`: the two RNGs, the FireRed buff and cooldown, the last behaviour, the Emerald immunity, the Repel step count, the escape point). A bad `wild` starts fresh; a bad `owf` drops the battle. **Not a rule feature**: the battle runs under the battle's own `genre.ft` as every wild battle does; encounters are an overworld property, so an older save walks into them as soon as it is resumed (the ENCOUNTERS option turns them off). Story API (campaign.js `storyApi`): `encMode()`, `hour()`, `repelOffText()`, `openBag()`, `lines(text)`, `wildBattle({ first, table, odds, owf, seed })`; story mode: `canEscape(c)`, `escape(c, api, fx)`, `c.owWild` (the start: `{ phase: 'blink' | 'wipe' | 'appear', t, species, level, fx, owf, line, ... }`), view `v.owWild`; town.js emits `{ type: 'stepped', map, x, y, beh }` after every completed step. Effects: `owWild`, `encounters` (boot.js stores it under `tactics.encounters`), `wild` with `ow: true`, `escapeRope` with `ow: true`, `repelOff` with `ow: true`.

**progress.js** `SAVE_SCHEMA` 6 (schema 5 = the story's `run.story`; 6 adds `run.money`, `run.box`, `member.nick`, `run.dex`, `run.repel`, `run.center`), `migrateCatch(save, zoneWorld)` v5 -> v6 (a v4 save goes through `migrateStory` first);
`saveWorld(...).startMoney`.
<!-- [mart] end -->
## The Teachy TV and HOW TO PLAY (2026-12-16; RULES.md)

**teachy.js** `TEACHY` (Ultra Violet offsets), `readTeachy(uv)` -> `{ titles, cancel, programs: [{ id, title, texts }], hello, gfx }` (throws
`TeachyError` when a pointer, the list's ids or an LZ size is not as measured), `teachyPicture(t)` -> 240x160 RGBA, `SG_POCKET_NAMES`,
`pocketNamesSg(sg)`. **teachy_game.js** `createTeachyHost({ kit, uvKit, region, toKit, wildAt })` -> `{ teachy(), picture(), pocketName(p), demo(run,
kind), attach(c, v), tipSeen, markTip, loadTips, tips }` (campaign_game.js builds it; `G.teachyHost`). **tv.js** `tvRows`, `newTv(kind, from)`,
`tvPress`, `tvPointer`, `tvView`, `pagesOf`, `TV_GEOM` (pure). **tv_screen.js** `drawTv(f, tv, { ui, h, bg })`.
**words.js** `GUIDE_TEXT`, `GUIDE` (ledger keys `g_<id>`, `g_<id>_<page>_<line>`), `tv*`, `tipTv`, `tipHowTo`, `ow_howto`, `ow_bag`.

**campaign.js** host `teachy` / `pocketName` / `tipSeen`; scene `'tv'` (`c.tv = { kind: 'teachy'|'howto', from: 'bag'|'world'|'ow', cur, top, prog,
page }`, view `v.tv`); node-menu row `'tv'`; the BAG's A on the TV item opens it (`v.side.tag` USE, `v.side.pocket`); story api `openBag`, `openTv`,
`owRows(c)`; `press` / `pointer` / `tick` add the first-ball hint (`c.tipPending`, `c.tips`; effect `{ type: 'tip', key: 'balls:<zone>' }`, boot.js
keeps it in `localStorage` `tactics.tips.v1`); effect `{ type: 'tv', kind, from }`. **story_mode.js** `OW_MENU` + `'bag'`; the menu adds
`owRows` (`'howto'`). **script_ops_frlg.js** `itemPocket(rom, id)`; **script_vm.js** `checkitemtype` answers it. No save change.

## Track D: facing + height (rule feature `fh`, 2026-12-16)

`fh` is one name in `rules_features.js RULES_FEATURES` (with the other tracks, `['act', 'afoot', 'ballblock', 'break', 'carry', 'catch', 'charge', 'curve', 'curve2', 'fh', 'genes', 'held', 'items3', 'mapx', 'meet', 'near', 'rescue', 'rout', 'sexp', 'struggle', 'sup', 'win']`); every rule asks `facing.js fhOn(state)`
(= `state.feat` holds `fh` and the state is not `plain`). Code sits in `// [fh:...]` fences and in new modules (`facing.js`, `facing_view.js`,
`facing_screen.js`). RULES.md "Track D" has the numbers.

- **State.** `unit.face` = 0..3 (DIRS order: down, up, left, right), on every unit (and every reinforcement) of an `fh` state; `unit.ff` = the face
  before the unit's walk (for `cancel`). Absent without `fh`, so every older state hashes as before.
- **Commands.** `{ t: 'wait', unit, face? }`: `face` an integer 0..3 turns the unit (else SimError `bad-command`); absent keeps its face; ignored
  without `fh`. The wait event carries `face` when it was given. `move` sets the face from the walk's last step (`facing.js pathFace`), `cancel`
  restores it, `fight` turns the attacker toward `cmd.target` (not for a target on its own cell), a counter turns the counter-striker toward its
  attacker. No draw is added or removed anywhere.
- **reach.js.** Under `fh`: `reach` is `facing.js reachFh` (Dijkstra over (cell, carried height), queue order (cost, cell, carried), climb cost
  `HEIGHT.climb` per level); the result carries `fh: { best, sp }` and `pathTo` follows it. `shapeCells` asks `cellRange` per cell (ranged 1-3 / 1-1,
  contact blocked across a 2-level gap). Without `fh` both are the old code, unchanged.
- **combat.js.** `fxOf` = `fhFx(state, att, def, terrain+support fx)`: SIDE `avo -= 10`, BACK `avo -= 20 + terrain AVO`, `crit = 1`; attacker
  higher `avo -= 10`, `def -= 10` (damage x1.1). `forecast` returns `terrain` = the terrain's own part and `fh: { rel, hit, crit, high, dmg }` when
  facing or height changed the numbers; `critOddsOf` takes the extra stage. `resolve` reads the same fx: forecast and resolve agree exactly.
- **foe_ai.js.** `nextCommands` adds `face: nearestFoeFace(...)` to each WAIT under `fh`; `counterExp` forecasts the counter on the unit turned to
  its target. `createFoeAi` returns the same object it calls (`nextCommands0` is the old body).
- **model.js.** Mode `'face'` (`m.fh = { unit, dir }`) between WAIT and the command; `view.fh = { back, on, lines, win, chips }`; the forecast's
  `left/right.fhMark` / `.hiMark`; `view.gx.terrain.hgt`. `syncShown` sets each sprite's `dir` from its face.
## Charge time and rescue (rule features `charge`, `rescue`)

`js/rules_features.js RULES_FEATURES = ['act', 'afoot', 'ballblock', 'break', 'carry', 'catch', 'charge', 'curve', 'curve2', 'fh', 'genes', 'held', 'items3', 'mapx', 'meet', 'near', 'rescue', 'rout', 'sexp', 'struggle', 'sup', 'win']`; `RULES_VERSION` stays 3. Code is fenced
`// [cx:...]`; new modules `charge.js` (ROM classification), `charge_sim.js` and `rescue.js` (pure sim helpers), `cx_view.js`, `cx_screen.js`.

- **charge.js**: `chargeSpec(pack, moveId)` -> `{ chg: 'charge'|'air'|'ground'|'water', cself? } | { rch: 1 } | null`; `reachMult(pack, moveId, sinv)`
  -> 0 / 1 / 2; `reachList(pack, sinv)`. SoulGold records use `EFFECTS[effect].kind`, ADDITIONAL `recharge` and the flags byte (`bytes[8]`);
  Ultra Violet records (`rom: 'uv'`) use their own FireRed effect id `effect3` (rom_frlg.js) under the decomp's rules (cited in the header).
- **units.js** `chargeMoveMeta(pack, id)`: the move as playable (`kind: 'damage'`) plus the spec. `createState(opts, combat)`: under `charge`, every
  `'off'` move `combat.chargeMeta(id)` knows becomes playable (`{ ..., chg | rch, cself? }`); without the feature (or without `combat`) nothing changes.
- **combat.js** adds `chargeMeta(id)`, `invOf(moveId, sinv)`, `weightOf(species)` (the ROM Pokedex weight, hg; UV from `gPokedexEntries`); forecast on a
  semi-invulnerable defender returns `sinv: { kind, mult }` with min/max/crit multiplied (0: hitPct 0); `accuracy` is 0 when out of reach; HIT is
  halved for a carrier (`rescue.js carryHit`), Speed too (`initiative.js speedOf`).
- **State keys** (absent unless used, so other states hash as before): `unit.chg = { k, id, cell }` (a declared charge), `unit.sinv = 'air'|'ground'|'water'`,
  `unit.rch = 1` (recharge next turn), `unit.held = carriedId`, `unit.by = carrierId` (the carried unit: `cell -1`).
- **Commands**: `{ t: 'rescue', unit, to: allyCell, face? }`, `{ t: 'drop', unit, to: cell, face? }` (`bad-command` without `rescue`, or a `face`
  without `fh` / not 0..3; `bad-target` when illegal, including a step a walker could not take; the unit's action; `face` turns the carrier as WAIT's
  does). A carried unit given any command: SimError `carried`. Versus `CMD_T` carries both.
- **Every faint path sets a carried unit down**: `strike` calls `rescue.js carrierDown` directly; `status.js faintIf` and `sim.js itemHook` write
  `unit.fellAt` (the carrier's cell) and `rescue.js settle` (run by `step` after each command and by `upkeepLoop` after the upkeep and the releases,
  under `rescue`) sets the unit down and deletes `fellAt` in the same step, so no saved state holds it. `carrierDown` lands on the nearest free cell
  the carried unit can stand on.
- **Events**: `{ t:'charge', unit, move, cell, sinv?, pp }` (+ `stat` for Skull Bash); at the side's phase start after upkeep: `{ t:'recharge', unit }`,
  `{ t:'release', unit, move, cell, none? }` then its `hit`s (never countered), `{ t:'chargeLost', unit, move }`; `hit` with `hit:false, avoid: sinv`
  (no draw) for a move that cannot reach; `{ t:'rescue', unit, target, from }`, `{ t:'unload', unit, target, cell, fell? }`.
- **foe_ai.js** `chargeThreat(state, u, cell, combat)`; candidates with no reachable target are not attacks; charge / recharge pricing; `approach`
  avoids telegraphed cells. **model.js** hooks `// [cx:model]` (action rows `cxRescue` / `cxDrop`, mode `cxPick`, steps `cxHide` / `cxShow`, the
  `avoid` line, `resync(m)` for tests); view `v.cx = { zones, strip, stripMarks, down, reach, dangerTags, carry, pick, ghost, infoCarry }`; in the enemy
  phase `v.gx.strip` gets the player's pending charges appended (`{ id, species, cx: 1 }`, indices in `v.cx.stripMarks`).
- **With `act` (integrated v1).** Under `charge` a two-turn / recharge move (units.js `CHARGE_OFF`, the legacy codes `semiinvuln`, `solarbeam`,
  `twoturn`, `recharge`) is charge time (`chg` / `rch`), never the `act` grid kind of the same name: `chargeMoveMeta` gives it no `gk`, and
  `charge_sim.js upgradeMoves` also converts a move whose `gk` is one of those. `act`'s per-move ranges (`reach.js rangeOf`) are the base of `fh`'s
  height rule (`facing.js cellRange(s, u, m, from, to, base)`; a ranged move from higher ground reaches base + `HEIGHT.rangeUp`); `reachFh` takes
  `act`'s Canto budget. `critOddsOf(mv, b, att, extra)`: Dire Hit (`att.focus`, `items3`) plus a back attack's stage (`fh`). A unit with `chg` / `sinv`
  gives no counter (`counterMoves` returns none), and the `act` follow-up never repeats a `chg` / `rch` move.
- **Counters** under `charge`: none from a unit with `chg` / `sinv`, none against a declared charge, and no `chg` / `rch` move is a counter (sim.js,
  model.js counterOf, foe_ai.js counterExp agree).

## Rule feature `ballblock` (balls in battle, 2026-12-16)

`ballblock` is one name in `js/rules_features.js RULES_FEATURES` (now `['act', 'afoot', 'ballblock', 'break', 'catch', 'charge', 'curve', 'fh', 'items3', 'mapx',
'rescue', 'sup']`); `RULES_VERSION` stays 3; no save schema change (a battle saves its features in `genre.ft` as before). `catch.js blockOn(state)` is the
only test. sim.js case `'throw'` (still needs `catch`): under `ballblock`, a target that is a living foe-side unit without `u.wild` and 1..2 cells away is
BLOCKED -- the ball is taken from the bag, the thrower has acted, event `{ t: 'throw', unit, target, item, ball, odds: 0, shakes: 0, caught: false,
blocked: true }`, no RNG draw; not a ball -> `item-off`, out of reach -> `out-of-range`. Without the feature the old rule stands (`not-wild`).
model.js: the ITEM list appends the bag's balls (rows `{ id, label, count, ball: true, disabled }`) after its medicines, under both ITEM rule sets;
`m.target.from` ('items' | 'balls') says where B from the aim goes back to; the list view carries `top` (the first row shown, `m.menu.top`). The
model's step `{ k: 'ball', blocked: true }` draws the knocked-away ball and names `se_ball_block` (audio.js ROM_SE 134). `begin(seed, null,
{ ballHint })` queues the site hint before the first banner of a wild battle with a ball in the bag and sets `m.ballHinted`; campaign.js asks for it
while `c.ballHinted` (in memory only) is unset.

## Trainers who spot you (ow-sight, 2026-12-16; RULES.md "Trainers who spot you")

- **Not a rule feature.** `RULE_FEATURES` is unchanged: the battle a trainer starts is an ordinary campaign battle under the build's features, and a
  versus hello is unaffected. What changed is the overworld (`town.js` `spotCheck` / `sightStep`, hooks `canSpot(tb, o)` and `encounterMusic(tid)`)
  and a new campaign battle kind. An old save resumes as before: schema 1-7 saves hold no `trainer` battle, and a battle in one resumes under its
  own saved `genre.ft`.
- **Battle kind `'trainer'`** (campaign.js / progress.js schema 8 -- the same schema 8 as the overworld wild encounters: one 7 -> 8 step, `migrateOwWild`, serves both): `pending` / `battle` = `{ kind: 'trainer', stage: -1, node, trainer: spec }`,
  spec = story_mode.js `trainerSpec` `{ id, at, map: { group, num }, obj, rect: { x, y, w, h }, player: [x, y], foe: [x, y] }` (`validTrainerSpec`).
  game.js `buildTrainerStage(kit, { spec, trainer, members, bag, plain, feat, ... })` builds it from the map rect (`loadFieldStage`); campaign_game.js
  `regions[id].trainerGame(spec, ...)`. Won: `cleared` / `stageCleared` untouched; `storyMode.trainerBeaten(c, tid)` sets the ROM flag.
- **town.js API**: `town.busy(ow)` (a script OR a sight approach runs; the driver and the autosave wait on it), `town.sightDistance(ow, o, dir)`,
  `town.sightBattle(o)`; objects carry `tt` (trainer type), `range`, `z` (elevation). `host.battle(tb, at)` now receives the `trainerbattle`
  command's own offset (script_vm.js) so the battle reads the ROM lines from it (story.js `trainerAt`).
- **rom_frlg.js** `uvEncounterSong(rom, tid)` / `encounterTable(rom)`: PlayTrainerEncounterMusic's switch decoded from the Ultra Violet ROM's code.


## Teach track (the catching demonstration, where wild Pokemon live), 2026-12-16

Presentation only: no rule feature, no save schema change (RULES.md "Teaching the catch").

- `story_contract.js` OpsTable gains an optional `catchDemo: { special, specialCmd, ball, bufMon, bufItem, bgmCode, text: { appeared, what, used, gotcha } }`
  (ROM offsets and ids only). `script_ops_frlg.js` has it (special 0x9D = `catchDemo`); `script_ops_emer.js` does not (the SoulGold hack has no tutorial battle).
- `catch_demo.js` (pure): `demoMon(rom, ops) -> { species, level, fn, table } | null` (read from the ROM code), `caughtSong(rom, ops, addr)`, `demoStart`,
  `demoFrame`, `demoPress`, `demoOver`, `demoBall`, `DEMO_STEPS`, `DEMO_T` (equal to model.js `CATCH_T`; the teach test checks it).
- `story_mode.js` host `special('catchDemo')` returns the wait `{ kind: 'demo', species, level, item, song, text }` (0 when `demoMon` is null: the special is skipped as before).
- `town.js`: a new wait kind `'demo'`, over when `ow.demo` is null. `ow.demo` is JSON (the step, the timeline counters, the saved music). START (skip), a
  headless run and leaving the area clear it. `view.ow.demo = { species, mon, win, ball, step }`; `view.ow.msg.waiting` is also true on the demonstration's
  printed `appear` / `gotcha` lines. `DEMO_WIN` is the picture window.
- `textScreens(rom, ops, addr, { buf })`: `buf` maps a buffer code to a string (the battle lines' Pokemon and item); a trailing empty box is dropped.
- `campaign.js` view: world nodes carry `wild: true` when they have a ROM wild table and a wild field; `v.wildHere` (the map cursor on an open wild node, no menu),
  `v.wildPrev` (the node menu's cursor on WILD POKeMON), `v.owWildBox` (the overworld, `OW_WILD_T` frames after entering a map with a wild node; named owWildBox since the integration, because `v.owWild` is the overworld encounter's intro; its hint is `owWildHintGrass` / `owWildHintCave` (a dungeon node) with ENCOUNTERS on, `owWildHint` (the world map) with them OFF): each
  `{ x, y, w, h, mons, levels, label?, hint?, rows }`. CGEOM gains `wildPrev`, `owWild`, `wildHere`. The bag view: a Balls-pocket item has `grey: false`,
  side tag `cThrow`, and A sets the note `ballHint`.
- `model.js` `refuseRow`: a greyed THROW gets `menu.why = { lines: [cThrow, cNoBall | cNoWild | cTooFar] }`.
- `audio.js`: `songFor` 'ow' plays the wild-battle song while a demonstration runs (until its caught line); `demoSoundBetween(a, b)`; `catchSfx(key, fanfare)`.

## Ported from tfix-5: `struggle`, `held`, `carry`, `genes`, `sexp` (2026-12-16)
Five more names in the ONE list (`rules_features.js RULES_FEATURES`, sorted; `RULES_VERSION` stays 3; save schema 10: `progress.js migrateGenes` 9 -> 10, nothing to change). Every rule asks
`featOn(state, id)` (sim / combat) or `featOn({ feat: battle.feat }, id)` / the replayed end state (campaign.js), so a state without a name is
byte-identical to one built before it:
- `struggle` -- sim.js `struggleSync` (createState and the end of every step) appends `struggleMove(combat.struggleId)` to a unit whose every
  non-'off' move has 0 PP and removes it once PP returns; fight / counter skip the PP cost for it and `struggleRecoil` takes floor(maxHp / 4)
  (at least 1) when it landed (event `recoil`, why `struggle`). model.js: FIGHT goes straight to it, the move list and status card never show it.
- `held` -- combat.js `hitPctOf(.., state)` x3686/4096 for a defender with hold effect 22; sim.js `strike` King's Rock (hold effect 30, one
  `rand(s,100) < 10` draw only when the attacker holds it); sim.js case 'fight' `whiteHerb` (23, event `item` kind `herb`). items.js
  `TACTICS_HOLD` / `OFFGRID_HOLD` are never in `GRID_HOLD`. campaign.js: Exp. Share (25) / Lucky Egg (39) in `stageExp`, Everstone (37) in
  `gainExp({ everstone })` and the promotion queue.
- `carry` -- campaign.js `cleared`: member.moves / member.pp from the unit's moves (Struggle excluded), member.st / sc (alive only; TOX (6)
  leaves as PSN (2) with no counter, only SLP keeps its sc), `gainExp({ statsOf })` raises the carried HP; units.js `memberUnits` plays
  member.moves / pp / st / sc (a TOX member, from a save made before that: sc starts at 1). campaign.js `summaryCard` shows member.pp and
  member.st (the ROM status icon, screen.js `statusIconsOf`) on the INFO card; PARTY cells show the icon too.
- `genes` -- progress.js `rollMember(pack, species, level, seed)` (starter: the campaign seed; story gifts: `c.seed ^ roster.length * 0x9e3779b1`
  (campaign.js `addMember`); recruits: `battle.seed ^ (k + 1) * 0x9e3779b1`; catches: pc.js's seed); `addEvs` per foe knocked out, given only
  to the members in `progress.js foughtBy(events, n)` for that foe (and an Exp. Share holder under `held`) that earned EXP; units.js plays
  member.iv / ev / nature / ability / gender; campaign_game.js `statsOf` keys on them.
- `sexp` -- progress.js `stageExp(events, info)` in place of `expSplit`.
Member fields (all optional): `iv {hp..spe} 0..31`, `ev` (<= 255 each, <= 510 total; `EV_MAX` was 252 before the review fixes), `nature 0..24`, `gender 'M'|'F'|'-'`, `ability 0..2`,
`moves [1..4 distinct ROM ids]`, `pp [same length]`, `st 0..7`, `sc 0..15`. After record: optional `learn { q: [{ ri, move }] }`, scene `learn`.
