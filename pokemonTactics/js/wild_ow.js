// pokemonTactics/js/wild_ow.js -- WILD POKEMON IN THE STORY OVERWORLD: the ROM map's own wild encounter tables (land, water, Rock Smash, fishing),
// the ROM engine's own step rule (which tile has encounters, the per-map encounter rate, the step check, Repel), and the tactics field cut from the
// ROM map around the player. Pure ES module: no DOM, no clock, no storage. NOTHING ROM-DERIVED IS WRITTEN HERE (rules and odds only).
//
//   wildHeader(rom, W, group, num, tod) -> { land, water, rock, fish } (each { rate, slots: [{ min, max, species }] } or null) | null
//   timeOfDay(hour)                     -> the time-of-day block (0 morning, 1 day, 3 night) of a local hour (SoulGold; see below)
//   tileKind(engine, map, x, y)         -> 'land' | 'water' | null : the ROM's encounter type of the cell
//   newWildState(seed)                  -> the step state the story state keeps (S.wild): RNGs, the FRLG rate buff and cooldown, the last behaviour
//   stepCheck(engine, st, h, ctx)       -> { kind, slot, species, level, area } | null : one completed step on (ctx.kind, ctx.beh) -- mutates st
//   drawExtra(info, odds, seed, n)      -> { seed, foes }: n more wild Pokemon from the same table (the site's extra wild Pokemon, as world.js drawWild)
//   owField(world, map, x, y, kind)     -> { map, rect, player, foe } : a tactics field around the player (site choice)
//   wildLine(rom, addr, name)           -> the ROM's "Wild X appeared!" line with the Pokemon's name filled in
//
// THE ROM'S RULES (sources: pret pokefirered src/wild_encounter.c + field_control_avatar.c; rh-hideout pokeemerald-expansion src/wild_encounter.c +
// field_control_avatar.c -- SoulGold is a pokeemerald-expansion hack; read from the source, the hack's own build options NOT read from its code):
//   FireRed (Ultra Violet): TryStandardWildEncounter -- the cooldown (HandleWildEncounterCooldown: minSteps 8 - rate/10, 0 at rate >= 80, 8 under 10;
//     past it every step passes, before it 5 % do), then the first step onto a new behaviour passes 60 % (DoGlobalWildEncounterDiceRoll), then
//     WildEncounterRandom() % 1600 < rate * 16 + buff * 16 / 200 (the separate ISO_RANDOMIZE2 generator); a failed roll adds the rate to the buff
//     (zeroed while a Repel runs); the slot (Random() % 100 by the land odds) and the level (Random() % span); Repel refuses a level under the lead's.
//     The tile's encounter type is metatile attribute bits 24-26 (1 land, 2 water).
//   Emerald / expansion (SoulGold): CheckStandardWildEncounter -- 4 steps of immunity after an encounter, the 60 % new-behaviour roll, then
//     Random() % 2880 < rate * 16; the slot and level as above; Repel the same. A tile has encounters when its behaviour is in the engine's
//     sTileBitAttributes HAS_ENCOUNTERS set (pokeemerald metatile_behavior.c; the table itself was searched for in this ROM and NOT found, so these
//     behaviour ids are the engine source's, checked against this ROM's maps: Route 29's grass is 0x02, Sprout Tower's floor 0x0B).
//   Not modelled (the ROM has them): the lead's ability (Stench / Illuminate ...), the Cleanse Tag, the flutes, the bike's 80 %, roamers, mass
//   outbreaks, double wild battles, Keen Eye / Intimidate.
//   TIME OF DAY (SoulGold): the header is 4 + 4 x 20 bytes (expansion's encounterTypes[TIMES_OF_DAY]); a block whose table is null falls back to block
//   0 (OW_TIME_OF_DAY_FALLBACK = TIME_MORNING, expansion's default). The hours (morning 4-9, day 10-19, night 20-3) are expansion's GEN_4 bounds
//   (include/constants/rtc.h) -- INFERRED for this hack, whose config is not read. The clock is the device's (the cartridge's is its own RTC).

import { nextSeed } from './model.js';
import { LAND_ODDS } from './world.js';
import { classifyGrid, stepTo, DIRS, CLASS } from './terrain.js';

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };

/** The engines' slot odds in percent (pokefirered / pokeemerald wild_encounter.c ENCOUNTER_CHANCE_*). */
export const WATER_ODDS = Object.freeze([60, 30, 5, 4, 1]);                 // water and Rock Smash (ChooseWildMonIndex_WaterRock)
export const FISH_ODDS = Object.freeze({ old: [70, 30], good: [60, 20, 20], super: [40, 40, 15, 4, 1] });   // slots 0-1, 2-4, 5-9
export const SLOTS = Object.freeze({ land: 12, water: 5, rock: 5, fish: 10 });
export const ENC_MODES = Object.freeze(['rom', 'less', 'off']);             // OPTIONS > ENCOUNTERS (site choice): the ROM's rate, half of it, none
/** pokeemerald metatile_behavior.c sTileBitAttributes: the behaviours with TILE_FLAG_HAS_ENCOUNTERS, split by TILE_FLAG_SURFABLE. */
export const EMER_LAND = Object.freeze([0x02, 0x03, 0x05, 0x06, 0x08, 0x0b, 0x24, 0x25]);
export const EMER_WATER = Object.freeze([0x10, 0x11, 0x12, 0x15, 0x22, 0x2a]);
export const EMER_IMMUNE = 4;                                               // CheckStandardWildEncounter's sWildEncounterImmunitySteps
export const MAX_RATE = Object.freeze({ frlg: 1600, emer: 2880 });
/** the site's field around the player (site choice): at most this many cells across and down */
export const OW_FIELD = Object.freeze({ w: 20, h: 15, near: 4, far: 9, want: 6 });

/** The GBA's Random(): the LCG's high half. */
const rand = (st) => { st.r = nextSeed(st.r); return st.r >>> 16; };
/** (fish) the same Random() on a wild state: the fishing cast's numbers come from the save's own wild RNG */
export const wildRand = (st) => rand(st);
/** FireRed's WildEncounterRandom: ISO_RANDOMIZE2 (1103515245 x + 12345), the high half. */
const wrand = (st) => { st.w = (Math.imul(st.w >>> 0, 1103515245) + 12345) >>> 0; return st.w >>> 16; };

function info(rom, p, count) {
  if (p < 0) return null;
  const mons = ptrOf(rom, p + 4);
  if (mons < 0) return null;
  const slots = [];
  for (let k = 0; k < count; k++) { const q = mons + 4 * k; slots.push({ min: rom[q], max: rom[q + 1], species: u16(rom, q + 2) }); }
  return { rate: rom[p], slots };
}
/** The wild header of map group.num (W = story.manifest.json world.wild: { offset, stride, max }): FireRed's 20-byte header (land, water, rock,
 *  fish) or the expansion's 84-byte one (4 time-of-day blocks of land, water, rock, fish, hidden); a block's null table falls back to block 0. */
export function wildHeader(rom, W, group, num, tod = 0) {
  for (let i = 0; i < W.max; i++) {
    const o = W.offset + i * W.stride;
    if (rom[o] === 0xff && rom[o + 1] === 0xff) break;
    if (rom[o] !== group || rom[o + 1] !== num) continue;
    const blocks = W.stride >= 84 ? 4 : 1, per = W.stride >= 84 ? 20 : 16, b = Math.max(0, Math.min(blocks - 1, tod | 0));
    const at = (k) => { const p = ptrOf(rom, o + 4 + b * per + 4 * k); return p >= 0 ? p : ptrOf(rom, o + 4 + 4 * k); };
    return { land: info(rom, at(0), SLOTS.land), water: info(rom, at(1), SLOTS.water), rock: info(rom, at(2), SLOTS.rock), fish: info(rom, at(3), SLOTS.fish), tod: b };
  }
  return null;
}
/** expansion GEN_4 bounds (INFERRED for this hack): morning 4-9 -> 0, day 10-19 -> 1, night 20-3 -> 3 */
export function timeOfDay(hour) { const h = ((hour | 0) % 24 + 24) % 24; return h >= 4 && h < 10 ? 0 : h >= 10 && h < 20 ? 1 : 3; }

/** The cell's ROM encounter type. */
export function tileKind(engine, m, x, y) {
  if (!m.inside(x, y)) return null;
  const i = y * m.width + x;
  if (engine === 'frlg') { const t = (m.attributes[i] >>> 24) & 7; return t === 1 ? 'land' : t === 2 ? 'water' : null; }
  const b = m.behavior[i];
  return EMER_LAND.includes(b) ? 'land' : EMER_WATER.includes(b) ? 'water' : null;
}
export const newWildState = (seed = 1) => ({ r: (seed >>> 0) || 1, w: ((seed >>> 0) ^ 0x5eed) >>> 0 || 1, buff: 0, steps: 0, prev: -1, imm: EMER_IMMUNE, rs: 0 });
export { validWild } from './progress.js';   // the saved S.wild's check lives with the save

/** pick a slot by `odds` (percent rows) from r % 100 */
function slotOf(odds, r) { let x = r % 100, s = 0; while (s < odds.length - 1 && x >= odds[s]) { x -= odds[s]; s++; } return s; }
function generate(st, tab, odds) {
  const slot = slotOf(odds, rand(st)), sl = tab.slots[Math.min(slot, tab.slots.length - 1)];
  const lo = Math.min(sl.min, sl.max), hi = Math.max(sl.min, sl.max);
  return { slot, species: sl.species, level: lo + (rand(st) % (hi - lo + 1)) };
}
/** the rate the site's ENCOUNTERS option leaves: ROM, LESS (half: a site choice), OFF */
export const rateFor = (rate, mode) => (mode === 'off' ? 0 : mode === 'less' ? (rate | 0) >> 1 : rate | 0);

/**
 * One completed step of the player on a cell (the ROM checks after the step's script / warp checks found nothing).
 * ctx = { kind: tileKind of the cell, beh: its behaviour, mode: ENC_MODES, repel: steps of Repel left (> 0: on), lead: the lead member's level }
 * -> the encounter { area, slot, species, level, table } or null. Mutates st (the RNGs, buff, cooldown, the last behaviour).
 */
export function stepCheck(engine, st, h, ctx) {
  const beh = ctx.beh | 0, area = ctx.kind === 'water' ? 'water' : ctx.kind === 'land' ? 'land' : null;
  const tab = h && area ? h[area] : null, prev = st.prev;
  st.prev = beh;
  if (ctx.mode === 'off') return null;
  const odds = area === 'water' ? WATER_ODDS : LAND_ODDS;
  const repelOk = (lv) => !(ctx.repel > 0) || lv >= (ctx.lead | 0);
  if (engine === 'frlg') {
    if (!area) return null;
    // HandleWildEncounterCooldown (no flute, Cleanse Tag or ability here)
    if (!tab) return null;
    const rate = tab.rate | 0, min = rate >= 80 ? 0 : rate < 10 ? 8 : 8 - ((rate / 10) | 0);
    if (!(st.steps >= min)) { st.steps = Math.min(255, st.steps + 1); if (!((rand(st) % 100) < 5)) return null; }
    if (prev !== beh && !((rand(st) % 100) < 60)) return null;
    const r = rateFor(rate, ctx.mode), add = () => { st.buff = ctx.repel > 0 ? 0 : Math.min(0xffff, st.buff + r); };
    const odds16 = Math.min(MAX_RATE.frlg, r * 16 + ((st.buff * 16 / 200) | 0));
    if (!((wrand(st) % MAX_RATE.frlg) < odds16)) { add(); return null; }
    const g = generate(st, tab, odds);
    if (!repelOk(g.level)) { add(); return null; }
    st.buff = 0; st.steps = 0;
    return { area, ...g, table: tab, odds };
  }
  // the Emerald engine (SoulGold)
  if (st.imm < EMER_IMMUNE) { st.imm++; return null; }
  if (!area || !tab) return null;
  if (prev !== beh && (rand(st) % 100) >= 60) return null;
  if (!((rand(st) % MAX_RATE.emer) < Math.min(MAX_RATE.emer, rateFor(tab.rate, ctx.mode) * 16))) return null;
  const g = generate(st, tab, odds);
  if (!repelOk(g.level)) return null;
  st.imm = 0;
  return { area, ...g, table: tab, odds };
}

/** [field] SWEET SCENT (the Emerald engine's SweetScentWildEncounter): on a land or water tile whose map has that table, a wild Pokemon of it at once,
 *  no rate roll and no Repel; else null ("Looks like there's nothing here..."). */
export function scentEncounter(st, h, kind) {
  const area = kind === 'water' ? 'water' : kind === 'land' ? 'land' : null, tab = h && area ? h[area] : null;
  if (!tab) return null;
  const odds = area === 'water' ? WATER_ODDS : LAND_ODDS;
  return { area, ...generate(st, tab, odds), table: tab, odds };
}

/** `n` more wild Pokemon from the same table and odds (the site's extra wild Pokemon: the existing wild-battle rule, world.js drawWild). */
export function drawExtra(tab, odds, seed, n) {
  const st = { r: seed >>> 0 || 1 }, foes = [];
  for (let k = 0; k < n; k++) { const g = generate(st, tab, odds); foes.push({ species: g.species, level: Math.max(1, g.level) }); }
  return { seed: st.r, foes };
}

/** A TACTICS FIELD around the player (site choice): the ROM map cut to at most OW_FIELD.w x OW_FIELD.h cells round the player's cell (clamped to the
 *  map), the player's anchor on his own cell, the wild Pokemon's on a cell the player can walk to (terrain.js step rule) OW_FIELD.near-far steps
 *  away, the one nearest `want` steps, preferring a cell of the same encounter kind (the grass it jumped out of). -> { map, rect, player, foe } | null */
export function owField(world, map, px, py, kind, engine) {
  const m = world.map(map.group, map.num), W = Math.min(OW_FIELD.w, m.width), H = Math.min(OW_FIELD.h, m.height);
  const x0 = Math.max(0, Math.min(m.width - W, px - (W >> 1))), y0 = Math.max(0, Math.min(m.height - H, py - (H >> 1)));
  const n = W * H, raw = { w: W, h: H, b: new Array(n), c: new Array(n), e: new Array(n) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (y0 + y) * m.width + x0 + x, i = y * W + x; raw.b[i] = m.behavior[s]; raw.c[i] = m.collision[s]; raw.e[i] = m.elevation[s]; }
  const t = classifyGrid(raw), unit = { traits: {} }, p0 = (py - y0) * W + (px - x0);
  const dist = new Map([[p0, 0]]), q = [p0];
  while (q.length) { const a = q.shift(); for (const d of DIRS) { const r = stepTo(t, unit, a, d); if (r && !dist.has(r.to)) { dist.set(r.to, dist.get(a) + 1); q.push(r.to); } } }
  let best = null, bestKey = null;
  const less = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
  for (const [cell, dd] of dist) {
    if (dd < OW_FIELD.near || dd > OW_FIELD.far || t.cls[cell] === CLASS.WATER) continue;
    let room = 0; for (const d of DIRS) { const r = stepTo(t, unit, cell, d); if (r) room++; }
    const same = tileKind(engine, m, x0 + (cell % W), y0 + ((cell / W) | 0)) === kind ? 0 : 1;
    const key = [same, Math.abs(dd - OW_FIELD.want), 4 - room, cell];
    if (!bestKey || less(key, bestKey)) { best = cell; bestKey = key; }
  }
  if (best === null) for (const [cell, dd] of dist) if (dd >= 2 && (best === null || dd > dist.get(best))) best = cell;     // a small room: the farthest cell
  if (best === null) return null;
  return { map: { group: map.group, num: map.num }, rect: { x: x0, y: y0, w: W, h: H }, player: [px, py], foe: [x0 + (best % W), y0 + ((best / W) | 0)] };
}

/** The ROM's wild-encounter line at `addr` (battle-message bytes: {FD 06} = the wild Pokemon's name, {FB} = a new box) with the name filled in. */
export function wildLine(rom, addr, name, decode) {
  if (!(addr > 0 && addr < rom.length)) return '';
  let e = addr; while (e < rom.length && rom[e] !== 0xff && e - addr < 200) e++;
  const bytes = Array.from(rom.subarray(addr, e)), parts = [];
  let cur = [];
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0xfd) { parts.push(cur); cur = []; i++; continue; }
    if (bytes[i] === 0xfb || bytes[i] === 0xfa || bytes[i] === 0xfe) { cur.push(0x00); continue; }
    if (bytes[i] >= 0xf7) { i++; continue; }                     // another control code and its argument
    cur.push(bytes[i]);
  }
  parts.push(cur);
  const txt = (arr) => decode(Uint8Array.from([...arr, 0xff]));
  return parts.map(txt).join(name).replace(/\s+/g, ' ').trim();
}
