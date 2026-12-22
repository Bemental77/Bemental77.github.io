// pokemonTactics/js/progress.js -- THE CAMPAIGN'S PROGRESSION AND ITS SAVE: EXP, level-ups, learnsets, evolution, recruits (all from the ROM's tables
// through the pack), and the versioned save record. Pure ES module: no DOM, no clock, no storage (boot.js does the localStorage reads and writes).
//
//   Member = { species, level, exp }        one Pokemon of the player's roster (moves are NOT stored: a member knows the last four level-up moves of its
//                                           level, the ROM learnset, so the newest four are learned automatically)
//   expAt(pack, species, level)             the ROM growth-rate table: EXP needed for `level` (pack.exp[species.growthRate][level])
//   expGain(pack, foeSpecies, foeLevel, wild?)  EXP for knocking out one foe: the Gen III formula, floor(yield * L / 7), x3/2 (floored) for a trainer's
//   gainExp(pack, member, exp)              -> { member, levels: [new levels], evolved: [{ from, to, level }], learned: [move ids] }
//   newMember(pack, species, level)         a member at the start of its level
//   evolutionAt(pack, species, level)       the ROM evolution a member at `level` takes (plain level-up evolution, method 1, no condition) or null
//   SAVE: encodeSave(run, battle, at, after) / decodeSave(pack, text, storyLen, world) -> the run or null (never throws), schema 4 = the world map
//         (run.at, member hp, story/wild battles) + items (run.bag, battle.bag, each member's held item) + the zone (run.region: 'johto', 'kanto', ...);
//         schemas 1, 2 and 3 are MIGRATED on load (an empty bag, nothing held; the zone 'johto', the only one before the zones), never refused;
//         schema 5 = THE STORY: run.story = { [zone]: { v: 1, vars: { hexKey: u16 }, flags: base64 bitset, seen: [beat ids], chapter, log: [[scriptAddr,
//         textAddr]], at, done, carded, items, chapterId, post: [the stage ids whose ROM post-battle script has run: story_mode.js ensurePost],
//         hi: [set flags above the bitset: an engine's private trainer flags] } } (packStory / unpackStory: the model keeps the open shape, story_mode.js); a schema-4 save
//         becomes schema 5 with run.story = {} (pure, never refused): the campaign settles the zone's story from run.cleared on Continue (story_mode.js
//         settle: the ROM's own scripts run headless);
//         schema 6 = schema 5 + [mart] run.money, run.box (the PC), member.nick, run.dex { seen, caught }, run.repel, run.center (migrateCatch;
//         world.startMoney: the zone ROM's own);
//         schema 7 = STAGE IDS (run.last = the id of the last story stage cleared; battle.stageId + battle.sum, the stage's manifest checksum: a save
//         keeps its progress when a stage is inserted or reordered, and a battle whose stage changed is set aside, never replayed on another map) + the
//         play time (run.time, frames) + the BOX (run.box, members kept out of the party) + the finished stage's rewards still to show (after: the
//         result screens, so a reload never goes back into a battle that is over); a schema-6 save becomes schema 7 unchanged (stages by index, as
//         they were: the ids are optional). The chain: 1 -> 2 -> 3 -> 4 -> 5 (story) -> 6 (migrateCatch) -> 7 (migrateStages) -> 8 (migrateOrder) -> 9 (migrateOwWild) -> 10 (migrateGenes)
//         schema 8 = Kanto's stage order with the Route 22 rival before the forest, Johto's friend battle as stage 0 (REORDER_8, migrateOrder: a
//         schema-7 run renumbered; then byIds puts it back on its stages by id)
//         schema 9 = [ow-wild] the overworld's wild-step state and an overworld encounter's field, (ow-sight) the battle kind 'trainer' (migrateOwWild:
//         nothing to change)
//         schema 10 = [t5] the member's own fields (iv, ev, nature, gender, ability, moves, pp, st, sc: rule features 'genes' / 'carry', each optional
//         and checked when present, okGenes) and the learn prompt's after record (scene 'learn'); a schema-9 save becomes schema 10 unchanged
//         (migrateGenes: its members have none of them and play as they did)
//
//   expSplit(events, poolOf, n)             THE KNOCK-OUT SPLIT (RULES.md "EXP"): each fainted foe's ROM EXP shared among every player unit that fought it,
//                                           the KO-er taking a kill bonus of half -> per player unit { exp, ko, koN, assist, assistN }
//
// Site choices (RULES.md): a foe's EXP is paid only when it faints, to the units that fought it (the ROM's own getexp split, widened to the grid) with
// a kill bonus for the KO-er (Fire Emblem); nothing else gives EXP; a fainted unit is back after the stage.

import { validTrophy } from './trophy.js';   // (trophy)
import { levelUpMoves } from './units.js';
import { limitFor, DEPLOY_MAX } from './deploy_limit.js';   // [deploy5]
import { fameOk } from './fame.js';                           // (fame)
import { CONTEST_ROM } from './contest.js';                   // (contest)
const CONTEST_FRAMES = CONTEST_ROM.emer.frames;

export const SAVE_SCHEMA = 10;                              // 5 = the story (run.story); [mart] 6 = money, the PC box, nicknames, the dex, Repel steps, the last Center; 7 = stage ids, play time, result screens (saves track); 8 = the Route 22 / Johto friend stage order (story track)
//                                                             9 = [ow-wild] a wild battle may be an overworld encounter (battle.owf) and a story state may keep its wild-step state (S.wild);
//                                                                 (ow-sight) a battle / result screens of kind 'trainer'; [t5] 10 = the member's genes / own moves / PP / status, the learn prompt
export const SAVE_SCHEMAS_READ = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
/** Schema 8 = THE ROUTE 22 RIVAL WHERE THE ROM PUTS HIM: Kanto's (kanto-uv) stage order became lab, Route 22, forest east, forest north, Liam, Brock, ...
 *  (it was lab, forest east, forest north, Liam, Brock, Route 22). A schema-7 record of that zone is renumbered: old stage i -> stage[i] (i < 6), and a
 *  run that had won old k = 2..5 stages (past the lab, not yet Route 22) counts the Route 22 rival as won (cleared[k]) -- it is behind such a run in the
 *  ROM's order -- and its story state is settled again on Continue (story_mode.js settle). Every other zone and every k >= 6 is unchanged. */
// schema 7 -> 8, per region: `stage` = an old stage index's new index, `cleared` = an old count's new count (beyond the tables: unchanged, or
// + `shift`), `drop` = new stage indexes whose field changed (a battle saved in one is not resumed: its command log would not replay), `unless` = a
// beat id: a run whose story has not seen it keeps its count and story (Johto: a run saved before its friend's battle meets that battle, now stage 0)
export const REORDER_8 = Object.freeze({
  'kanto-uv': Object.freeze({ stage: Object.freeze([0, 2, 3, 4, 5, 1]), cleared: Object.freeze([0, 1, 3, 4, 5, 6]), drop: Object.freeze([7, 8, 9]) }),
  johto: Object.freeze({ shift: 1, unless: 'friend' }),
});
export const STORY_FLAGS = 0x1000;          // the flag ids a story bitset holds (FireRed / Emerald: 0x000-0x8FF used; room to spare)
// [mart] begin -- schema 6's limits: the bag's money cap (the series' 999999), the ROM PC's size (14 boxes x 30), a nickname's length (the ROM's 10)
export const MONEY_CAP = 999999;
export const BOX_MAX = 420;
export const NICK_MAX = 10;
export const REPEL_MAX = 5;
// [mart] end
export const DEFAULT_REGION = 'johto';
export const MAX_ROSTER = 12;
export const MAX_BOX = BOX_MAX;            // (integrated v1) the saves track's BOX and the [catch] PC are ONE box (run.box): the ROM PC's 420 (was the saves track's 36)
/** FNV-1a 32 of a string: the stage checksum a battle save carries (the stage's manifest block, so a changed stage is never replayed). */
export function sumOf(s) { let h = 0x811c9dc5; const t = String(s); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0; return h.toString(16).padStart(8, '0'); }

export function expAt(pack, species, level) {
  const sp = pack.species[species];
  const row = sp && pack.exp && pack.exp[sp.growthRate];
  if (!row) return 0;
  return row[Math.max(1, Math.min(100, level))] | 0;
}
export function expGain(pack, foeSpecies, foeLevel, wild = false) {
  const sp = pack.species[foeSpecies];
  if (!sp) return 0;
  const base = Math.floor((sp.expYield * foeLevel) / 7);
  return wild ? base : Math.floor((base * 3) / 2);
}
/**
 * THE KNOCK-OUT SPLIT. `events` = the battle's replay events; poolOf(foeId) = that foe's ROM EXP (expGain); n = the player units P0..P(n-1).
 * For each foe that faints:
 *   participants = the player units that FOUGHT it: any event between the two (a hit, a counter, a miss, a status move, a status or stat change it
 *                  caused; or a hit the foe aimed at them), whatever the result;
 *   the KO-er    = the player unit whose hit is the event right before the faint, or (a faint from poison / burn) the one that gave the status;
 *   the pool P   = poolOf(foe): the KO-er takes floor(P / 2) (the kill bonus), the rest is split equally among all participants (the KO-er counted),
 *                  the remainder to the KO-er (no KO-er: to the lowest-numbered participant). So the foe pays exactly P, once, and only when it faints;
 *                  a lone KO-er gets all of P, as before.
 * -> per player unit { exp, ko, koN, assist, assistN }: ko = everything from the foes it knocked out (bonus + its share + remainder), assist = its
 *    shares of the others; koN / assistN = how many foes.
 */
export function expSplit(events, poolOf, n) {
  const out = Array.from({ length: n }, () => ({ exp: 0, ko: 0, koN: 0, assist: 0, assistN: 0 }));
  const pIdx = (id) => (typeof id === 'string' && id[0] === 'P' ? Number(id.slice(1)) : -1);
  const isFoe = (id) => typeof id === 'string' && id[0] === 'F';
  const fought = new Map(), statusBy = new Map();
  const note = (foe, pid) => { const k = pIdx(pid); if (!isFoe(foe) || !(k >= 0 && k < n)) return; let s = fought.get(foe); if (!s) fought.set(foe, (s = new Set())); s.add(k); };
  let prev = null;
  for (const e of events || []) {
    if (e.t === 'faint' && isFoe(e.unit)) {
      const F = e.unit;
      let koer = -1;
      if (prev && prev.t === 'hit' && prev.target === F) koer = pIdx(prev.unit);
      else if (prev && prev.t === 'hurt' && prev.unit === F && statusBy.has(F)) koer = pIdx(statusBy.get(F));
      if (!(koer >= 0 && koer < n)) koer = -1;
      const parts = [...(fought.get(F) || [])];
      if (koer >= 0 && parts.indexOf(koer) < 0) parts.push(koer);
      parts.sort((a, b) => a - b);
      const P = Math.max(0, poolOf(F) | 0);
      if (parts.length && P > 0) {
        const bonus = koer >= 0 ? Math.floor(P / 2) : 0, rest = P - bonus, each = Math.floor(rest / parts.length), rem = rest - each * parts.length;
        const lead = koer >= 0 ? koer : parts[0];
        for (const k of parts) {
          const v = each + (k === lead ? rem : 0) + (k === koer ? bonus : 0);
          out[k].exp += v;
          if (k === koer) { out[k].ko += v; out[k].koN++; } else { out[k].assist += v; out[k].assistN++; }
        }
      }
      fought.delete(F); statusBy.delete(F);
    } else if (e.t !== 'faint') {
      if (e.target !== undefined) { note(e.target, e.unit); note(e.unit, e.target); }
      if (e.by !== undefined && e.by !== null) note(e.unit, e.by);
      if ((e.t === 'status') && isFoe(e.unit) && pIdx(e.by) >= 0) statusBy.set(e.unit, e.by);
    }
    prev = e;
  }
  return out;
}
/**
 * [t5] (rule feature 'sexp') THE STAGE'S EXP: the knock-out split above (expSplit) plus
 *   - ACTION EXP (Fire Emblem: every action pays): a unit's first action of a phase that strikes at a foe (hit or miss; a counter is not an action), or
 *     uses an item on an ally, pays a tenth of that foe's pool (an ally helped: a tenth of the average pool of the stage's foes), at least 1; once per
 *     unit per phase;
 *   - LEVEL SCALING (the Gen V formula): each payment x ((2 Lf + 10) / (Lf + Lu + 10))^2.5, Lf the foe's level, Lu the unit's;
 *   - a unit DOWN when the stage ends gets nothing, and is left out of each split (its share goes to the others);
 *   - EXP. SHARE (hold effect 25): a deployed holder that did not fight a fainted foe still takes a half share of it (holders split half the pool, the
 *     fighters the other half); LUCKY EGG (hold effect 39): x1.5 on everything the holder gets.
 * info = { n, poolOf(foeId), foeLevel(foeId), levelOf(k), down: Set, share: Set, egg: Set, avgPool, avgLevel }
 * -> per player unit { exp, ko, koN, assist, assistN, act, actN, share }.
 */
export function stageExp(events, info) {
  const n = info.n, down = info.down || new Set(), shareS = info.share || new Set(), egg = info.egg || new Set();
  const zero = () => ({ exp: 0, ko: 0, koN: 0, assist: 0, assistN: 0, act: 0, actN: 0, share: 0 });
  const out = Array.from({ length: n }, zero);
  const pIdx = (id) => (typeof id === 'string' && id[0] === 'P' ? Number(id.slice(1)) : -1);
  const isFoe = (id) => typeof id === 'string' && id[0] === 'F';
  const scale = (v, lf, k) => { const lu = info.levelOf(k) | 0; return Math.floor(v * Math.pow((2 * lf + 10) / (lf + lu + 10), 2.5)); };
  const live = (k) => k >= 0 && k < n && !down.has(k);
  const fought = new Map(), statusBy = new Map(), acted = new Set();
  const note = (foe, pid) => { const k = pIdx(pid); if (!isFoe(foe) || !(k >= 0 && k < n)) return; let s = fought.get(foe); if (!s) fought.set(foe, (s = new Set())); s.add(k); };
  const actPay = (k, pool, lf) => { if (!live(k) || acted.has(k)) return; acted.add(k); const v = Math.max(1, scale(Math.floor(pool / 10), lf, k)); out[k].act += v; out[k].actN++; out[k].exp += v; };
  let prev = null;
  for (const e of events || []) {
    if (e.t === 'phase') acted.clear();
    if (e.t === 'faint' && isFoe(e.unit)) {
      const F = e.unit;
      let koer = -1;
      if (prev && prev.t === 'hit' && prev.target === F) koer = pIdx(prev.unit);
      else if (prev && prev.t === 'hurt' && prev.unit === F && statusBy.has(F)) koer = pIdx(statusBy.get(F));
      if (!live(koer)) koer = -1;
      const parts = [...(fought.get(F) || [])].filter(live);
      if (koer >= 0 && parts.indexOf(koer) < 0) parts.push(koer);
      parts.sort((a, b) => a - b);
      const P0 = Math.max(0, info.poolOf(F) | 0), lf = info.foeLevel(F) | 0;
      const holders = [...shareS].filter((k) => live(k) && parts.indexOf(k) < 0).sort((a, b) => a - b);
      const sharePool = holders.length && parts.length ? Math.floor(P0 / 2) : 0, P = P0 - sharePool;
      if (parts.length && P > 0) {
        const bonus = koer >= 0 ? Math.floor(P / 2) : 0, rest = P - bonus, each = Math.floor(rest / parts.length), rem = rest - each * parts.length;
        const lead = koer >= 0 ? koer : parts[0];
        for (const k of parts) {
          const v = scale(each + (k === lead ? rem : 0) + (k === koer ? bonus : 0), lf, k);
          out[k].exp += v;
          if (k === koer) { out[k].ko += v; out[k].koN++; } else { out[k].assist += v; out[k].assistN++; }
        }
      }
      if (sharePool > 0) { const each = Math.floor(sharePool / holders.length); for (const k of holders) { const v = scale(each, lf, k); out[k].exp += v; out[k].share += v; } }
      fought.delete(F); statusBy.delete(F);
    } else if (e.t !== 'faint') {
      if (e.target !== undefined) { note(e.target, e.unit); note(e.unit, e.target); }
      if (e.by !== undefined && e.by !== null) note(e.unit, e.by);
      if (e.t === 'status' && isFoe(e.unit) && pIdx(e.by) >= 0) statusBy.set(e.unit, e.by);
      if (e.t === 'hit' && isFoe(e.target) && pIdx(e.unit) >= 0 && !e.counter) actPay(pIdx(e.unit), info.poolOf(e.target) | 0, info.foeLevel(e.target) | 0);
      if (e.t === 'use' && e.target !== undefined && pIdx(e.unit) >= 0 && pIdx(e.target) >= 0 && e.target !== e.unit) actPay(pIdx(e.unit), info.avgPool | 0, info.avgLevel | 0);
    }
    prev = e;
  }
  for (const k of egg) if (k >= 0 && k < n && out[k].exp > 0) out[k].exp += Math.floor(out[k].exp / 2);
  for (const k of down) if (k >= 0 && k < n) out[k] = zero();
  return out;
}
/**
 * [t5-fix] WHO FOUGHT EACH FOE that fainted: the participants of expSplit / stageExp (any event between the two, the KO-er, the one whose status
 * knocked it out) -> Map(foeId -> Set of player unit indexes). The EV yield goes to these (campaign.js cleared), not to every member that earned EXP.
 */
export function foughtBy(events, n) {
  const pIdx = (id) => (typeof id === 'string' && id[0] === 'P' ? Number(id.slice(1)) : -1);
  const isFoe = (id) => typeof id === 'string' && id[0] === 'F';
  const fought = new Map(), statusBy = new Map(), out = new Map();
  const note = (foe, pid) => { const k = pIdx(pid); if (!isFoe(foe) || !(k >= 0 && k < n)) return; let s = fought.get(foe); if (!s) fought.set(foe, (s = new Set())); s.add(k); };
  let prev = null;
  for (const e of events || []) {
    if (e.t === 'faint' && isFoe(e.unit)) {
      const F = e.unit, parts = new Set(fought.get(F) || []);
      let koer = -1;
      if (prev && prev.t === 'hit' && prev.target === F) koer = pIdx(prev.unit);
      else if (prev && prev.t === 'hurt' && prev.unit === F && statusBy.has(F)) koer = pIdx(statusBy.get(F));
      if (koer >= 0 && koer < n) parts.add(koer);
      out.set(F, parts);
      fought.delete(F); statusBy.delete(F);
    } else if (e.t !== 'faint') {
      if (e.target !== undefined) { note(e.target, e.unit); note(e.unit, e.target); }
      if (e.by !== undefined && e.by !== null) note(e.unit, e.by);
      if (e.t === 'status' && isFoe(e.unit) && pIdx(e.by) >= 0) statusBy.set(e.unit, e.by);
    }
    prev = e;
  }
  return out;
}
export function evolutionAt(pack, species, level) {
  const sp = pack.species[species];
  if (!sp) return null;
  for (const e of sp.evolutions || []) {
    if (e.method === 1 && e.param > 0 && (!e.conditions || e.conditions.length === 0) && level >= e.param && pack.species[e.target]) return e.target;
  }
  return null;
}
export function newMember(pack, species, level) { return { species, level, exp: expAt(pack, species, level), held: 0 }; }

// [t5] begin -- A MEMBER WITH ITS OWN GENES AND MOVES (ported from tfix-5; rule features 'genes' and 'carry': rules_features.js). All OPTIONAL member
// fields, so schema 8 holds them (a schema-7 save: migrateGenes) (okMember checks each when present; a member without them plays exactly as before):
//   iv {hp..spe} 0..31, ev {..} 0..EV_MAX (EV_TOTAL in all), nature 0..24, gender 'M' | 'F' | '-', ability 0..2 (the ROM ability slot),
//   moves [1..4 ROM move ids] + pp [the same length] (its own list: learned, asked, forgotten, reminded), st / sc (a status carried between battles).
/** EV caps: 255 a stat, 510 in all -- the Gen III-V caps (the games these ROMs are; Gen VI+ lowered a stat's cap to 252). INFERRED from the mainline
 *  games, the ROM's code was not read for them. [t5-fix] was 252 (the pokeemerald-expansion default). */
export const EV_MAX = 255, EV_TOTAL = 510;
const STATK = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const lcg = (x) => (Math.imul(x >>> 0, 0x41c64e6d) + 0x6073) >>> 0;
function draws(seed) { let x = seed >>> 0; return (k) => { x = lcg(x); return ((x >>> 16) * k) >>> 16; }; }
const maxPpOf = (pack, id) => (pack.moves[id] ? pack.moves[id].pp | 0 : 0);
/** A new member of species at level with rolled IVs (0..31 each), nature (0..24), gender (the ROM gender ratio: female when a 0..255 draw is under it;
 *  255 genderless, 254 always female, 0 always male) and ability slot (0 or 1 when the species has a second ROM ability), its own list of the last four
 *  ROM level-up moves at full PP. A deterministic draw on `seed` (the sim's LCG). */
export function rollMember(pack, species, level, seed) {
  const sp = pack.species[species], R = draws((seed ^ 0x5eed) >>> 0);
  const m = newMember(pack, species, level);
  const iv = {}; for (const k of STATK) iv[k] = R(32);
  m.iv = iv; m.nature = R(25);
  const gr = sp ? sp.genderRatio : 0, g = R(256);
  m.gender = gr === 255 ? '-' : gr === 254 ? 'F' : gr === 0 ? 'M' : g < gr ? 'F' : 'M';
  const ab = (sp && sp.abilities) || [];
  m.ability = ab[1] && ab[1] !== ab[0] ? R(2) : 0;
  const mv = levelUpMoves(pack, species, level);
  m.moves = mv.slice(); m.pp = mv.map((id) => maxPpOf(pack, id));
  return m;
}
/** [t5-fix] ('carry') the status a unit alive at a won battle's end takes to the map: badly poisoned (6) leaves as regular poison (2) with no counter
 *  (the Gen III / IV rule: the counter is one battle's; INFERRED from the mainline games, not read from the ROM's code); a sleep (1) keeps the turns it
 *  has left (0..15); any other status keeps no count. -> { st } / { st, sc } / null (no status). */
export function carriedStatus(st, sc) {
  st = st | 0;
  if (!(st > 0)) return null;
  if (st === 6) return { st: 2 };
  const n = Math.max(0, Math.min(15, sc | 0));
  return st === 1 && n > 0 ? { st, sc: n } : { st };
}
/** The moves a member knows: its own list, or the last four of its ROM level-up learnset (a member without one). */
export function movesOf(pack, m) { return Array.isArray(m.moves) && m.moves.length ? m.moves.slice() : levelUpMoves(pack, m.species, m.level); }
/** One foe's ROM EV yield added to a member, capped (EV_MAX a stat, EV_TOTAL in all). Pure. */
export function addEvs(m, y) {
  if (!y) return m;
  const ev = { ...(m.ev || {}) }; let tot = STATK.reduce((a, k) => a + (ev[k] | 0), 0);
  for (const k of STATK) { const add = Math.min(y[k] | 0, EV_MAX - (ev[k] | 0), EV_TOTAL - tot); if (add > 0) { ev[k] = (ev[k] | 0) + add; tot += add; } }
  return { ...m, ev };
}
/** The ROM level-up moves a species learns AT exactly `lv` (pack.species[].levelUp is a list of [move, level] pairs). */
export function learnAt(pack, species, lv) {
  const out = [];
  for (const e of (pack.species[species] && pack.species[species].levelUp) || []) if (Array.isArray(e) && e[1] === lv && pack.moves[e[0]] && !out.includes(e[0])) out.push(e[0]);
  return out;
}
/** Teach move `id` to a member (the learn prompt, the Move Reminder): into a free slot, or in place of slot `forget`. Pure; a member without its own
 *  list gets one first (its four ROM moves at full PP). */
export function teach(pack, m, id, forget = -1) {
  const out = { ...m, moves: movesOf(pack, m) };
  out.pp = Array.isArray(m.pp) && m.pp.length === out.moves.length ? m.pp.slice() : out.moves.map((x) => maxPpOf(pack, x));
  if (out.moves.includes(id) || !pack.moves[id]) return out;
  if (out.moves.length < 4) { out.moves.push(id); out.pp.push(maxPpOf(pack, id)); }
  else if (forget >= 0 && forget < 4) { out.moves[forget] = id; out.pp[forget] = maxPpOf(pack, id); }
  return out;
}
/** [party] Two of a member's moves change places (the summary's MOVES page, as in the games), each with its PP. Pure; a member without its own list
 *  gets one first (its four ROM moves at full PP), as teach does. */
export function swapMoves(pack, m, a, b) {
  const out = { ...m, moves: movesOf(pack, m) };
  out.pp = Array.isArray(m.pp) && m.pp.length === out.moves.length ? m.pp.slice() : out.moves.map((x) => maxPpOf(pack, x));
  if (a === b || a < 0 || b < 0 || a >= out.moves.length || b >= out.moves.length) return out;
  [out.moves[a], out.moves[b]] = [out.moves[b], out.moves[a]];
  [out.pp[a], out.pp[b]] = [out.pp[b], out.pp[a]];
  return out;
}
/** The Move Reminder's list: every ROM level-up move of the species at or below the member's level that it does not know now (learnset order, no
 *  duplicates). (tfix-5's version read levelUp entries as objects and so was always empty; they are [move, level] pairs.) */
export function reminderMoves(pack, m) {
  const know = new Set(movesOf(pack, m)), out = [];
  for (const e of (pack.species[m.species] && pack.species[m.species].levelUp) || []) {
    if (!Array.isArray(e)) continue;
    const [id, lv] = e;
    if (lv <= m.level && !know.has(id) && !out.includes(id) && pack.moves[id]) out.push(id);
  }
  return out;
}
// [t5] end

/**
 * Level-ups from exp: -> { member, levels, evolved, learned, ask }.
 *   opts.hold: no evolution here (campaign.js offers it: promote.js) [track-b:promote];
 *   [t5] opts.everstone: no evolution at all (rule feature 'held': an Everstone holder);
 *   [t5] opts.statsOf(member) -> { maxHp }: a member's HP on the map rises by what its max HP rose (a level-up heals that much, as in the games);
 *   [t5] a member with its OWN move list learns each new ROM level-up move into a free slot; with four already the move is ASKED (ask: [move ids]:
 *        the campaign's learn prompt, the ROM's lines); a member without a list knows the newest four, as before.
 */
// (friend) begin -- FRIENDSHIP (RULES.md "Friendship"): member.fr 0..255 (optional; none = the species' ROM base friendship), raised and lowered
// by the games' events (pokeemerald AdjustFriendship, sFriendshipEventModifiers: the first number below 100 friendship, the second below 200, the
// third from 200): a level gained +5 / +3 / +2, 128 steps walked +1 (half the time), a faint -1 (-5 / -5 / -10 when the foe is 30+ levels above).
export const FRIEND_EVENT = Object.freeze({ level: Object.freeze([5, 3, 2]), walk: Object.freeze([1, 1, 1]), faint: Object.freeze([-1, -1, -1]), faintLarge: Object.freeze([-5, -5, -10]) });
export const FRIEND_MAX = 255;
/** a member's friendship (its own, or its species' ROM base friendship; 70, the games' usual base, when the pack has none) */
export function friendOf(pack, m) { if (Number.isInteger(m.fr)) return m.fr; const b = (pack.species[m.species] || {}).friendship; return Number.isInteger(b) ? b : 70; }
/** a member with an event's friendship change (a new member; the input is never changed) */
export function friendAdd(pack, m, ev, times = 1) {
  const t = FRIEND_EVENT[ev]; if (!t) return m;
  let f = friendOf(pack, m);
  for (let i = 0; i < times; i++) f = Math.max(0, Math.min(FRIEND_MAX, f + t[f < 100 ? 0 : f < 200 ? 1 : 2]));
  return { ...m, fr: f };
}
// (friend) end
export function gainExp(pack, member, exp, opts = null) {
  const m = { ...member, exp: member.exp + Math.max(0, exp | 0) };
  const levels = [], evolved = [], learned = [], ask = [];
  const before = new Set(levelUpMoves(pack, m.species, m.level));
  const own = Array.isArray(m.moves) && m.moves.length > 0;                        // [t5]
  const statsOf = opts && typeof opts.statsOf === 'function' ? opts.statsOf : null;
  const hp0 = statsOf && Number.isInteger(m.hp) ? statsOf(member).maxHp : 0;
  if (own) { m.moves = m.moves.slice(); m.pp = Array.isArray(m.pp) && m.pp.length === m.moves.length ? m.pp.slice() : m.moves.map((id) => maxPpOf(pack, id)); }
  while (m.level < 100 && m.exp >= expAt(pack, m.species, m.level + 1)) {
    m.level++; levels.push(m.level);
    if (!(opts && opts.friend === false)) m.fr = friendAdd(pack, m, 'level').fr;   // (friend) a level gained (not in the Day-Care)
    const to = opts && opts.everstone ? null : evolutionAt(pack, m.species, m.level);
    if (to !== null && !(opts && opts.hold)) { evolved.push({ from: m.species, to, level: m.level }); m.species = to; }
    if (own) for (const id of learnAt(pack, m.species, m.level)) {
      if (m.moves.includes(id) || ask.includes(id)) continue;
      if (m.moves.length < 4) { m.moves.push(id); m.pp.push(maxPpOf(pack, id)); learned.push(id); } else ask.push(id);
    }
  }
  if (!own) for (const id of levelUpMoves(pack, m.species, m.level)) if (!before.has(id)) learned.push(id);
  if (statsOf && Number.isInteger(m.hp) && levels.length) { const top = statsOf(m).maxHp; m.hp = Math.max(1, m.hp + Math.max(0, top - hp0)); if (m.hp >= top) delete m.hp; }
  return { member: m, levels, evolved, learned, ask };
}

/** The three starters and every species they evolve into (the ROM's evolution table, followed to the end): HGSS gives exactly ONE of them, the one
 *  chosen in Elm's lab, so none of them is ever offered as a recruit. */
export function starterFamilies(pack, starters) {
  const fam = (starters || []).map((s) => (typeof s === 'number' ? s : s.species));
  for (let i = 0; i < fam.length; i++) for (const e of (pack.species[fam[i]] || {}).evolutions || []) if (pack.species[e.target] && !fam.includes(e.target)) fam.push(e.target);
  return new Set(fam);
}

/** The recruits a cleared stage offers: each defeated trainer's party member once (species + ROM level), in party order, duplicates of the same
 *  species and level kept once. The RIVAL's Pokemon never join (his stolen starter stays his, as in HGSS), and no species in `barred` (the starter
 *  families: starterFamilies) is offered. */
export function recruitOptions(trainers, barred = new Set()) {
  const out = [], seen = new Set();
  for (const t of trainers) {
    if (t.rival) continue;
    for (const p of t.trainer.party) { if (barred.has(p.species)) continue; const k = p.species + ':' + p.level; if (!seen.has(k)) { seen.add(k); out.push({ species: p.species, level: p.level }); } }
  }
  return out;
}

/** The recruits a won wild battle offers: each wild Pokemon once (species + level), in order, none in `barred`. */
export function wildRecruitOptions(foes, barred = new Set()) {
  const out = [], seen = new Set();
  for (const p of foes) { if (barred.has(p.species)) continue; const k = p.species + ':' + p.level; if (!seen.has(k)) { seen.add(k); out.push({ species: p.species, level: p.level }); } }
  return out;
}

/* ------------------------------------------------------------------------------------------------ the save */
// schema 4: { v: 4, kind: 'tactics.campaign', run: { starter, roster: Member[], cleared, at: node id, bag, region: zone id }, battle: null | Battle, at: time }
// schema 3 (no zones) is MIGRATED on load: run.region = 'johto'. Below: schema 3's shape, which schema 4 keeps.
//   Member  { species, level, exp, hp?, held? }   hp: the HP the member carries on the world map (absent = full; a Center restores it);
//                                                 held: the ROM item it holds (0 / absent = nothing)
//   Battle  { kind: 'story', stage, node, deploy, roster, seed, commands, bag }
//         | { kind: 'wild', stage: -1, node, foes: [{ species, level }], deploy, roster, seed, commands, bag }
//         | { kind: 'trainer', stage: -1, node, trainer: TrainerSpec, deploy, roster, seed, commands, bag }      (schema 8, ow-sight)
//   TrainerSpec { id: ROM trainer id, at: its trainerbattle's file offset, map: { group, num }, obj: object local id (-1 none),
//                 rect: { x, y, w, h } (the field, inside the map), player: [x, y], foe: [x, y] (map cells inside the rect) }
//   bag     { [itemId]: count 1..999 }
// schema 1 (story v1: no world map) is MIGRATED on load: run.at = the node of the last stage cleared (the start node when none), a battle becomes
// kind 'story' at its stage's node, every member at full HP; then as schema 2.
// schema 2 (the world map, no items) is MIGRATED on load: an empty bag (run and battle), nothing held.
const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const okItem = (pack, id) => isInt(id, 1, 65535) && !!(pack.items && pack.items[id]);
function okMember(pack, m) {
  return m && typeof m === 'object' && isInt(m.species, 1, 65535) && !!pack.species[m.species] && isInt(m.level, 1, 100) && isInt(m.exp, 0, 0x7fffffff)
    && (m.hp === undefined || isInt(m.hp, 1, 9999))
    && (m.held === undefined || m.held === 0 || okItem(pack, m.held))
    && (m.nick === undefined || (typeof m.nick === 'string' && m.nick.length >= 1 && m.nick.length <= NICK_MAX))   // [mart] schema 6
    && (m.bx === undefined || isInt(m.bx, 0, 13)) && (m.slot === undefined || isInt(m.slot, 0, 29))                 // (pc) its PC place (storage.js; optional)
    && okGenes(pack, m);                                                                                            // [t5]
}
// [t5] the optional gene / move / status fields (each checked only when present)
const okStat6 = (o, hi) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => STATK.includes(k)) && STATK.every((k) => o[k] === undefined || isInt(o[k], 0, hi));
function okGenes(pack, m) {
  return (m.iv === undefined || okStat6(m.iv, 31)) && (m.ev === undefined || (okStat6(m.ev, EV_MAX) && STATK.reduce((a, k) => a + (m.ev[k] | 0), 0) <= EV_TOTAL))
    && (m.nature === undefined || isInt(m.nature, 0, 24)) && (m.gender === undefined || m.gender === 'M' || m.gender === 'F' || m.gender === '-')
    && (m.ability === undefined || isInt(m.ability, 0, 2)) && (m.fr === undefined || isInt(m.fr, 0, FRIEND_MAX))   // (friend)
    && (m.moves === undefined || (Array.isArray(m.moves) && m.moves.length >= 1 && m.moves.length <= 4 && new Set(m.moves).size === m.moves.length && m.moves.every((id) => isInt(id, 1, 65535) && !!pack.moves[id])))
    && (m.pp === undefined || (Array.isArray(m.moves) && Array.isArray(m.pp) && m.pp.length === m.moves.length && m.pp.every((v, k) => isInt(v, 0, Math.max(64, maxPpOf(pack, m.moves[k]))))))
    && (m.st === undefined || isInt(m.st, 0, 7)) && (m.sc === undefined || isInt(m.sc, 0, 15));
}
// [mart] begin -- schema 6: a dex list is sorted, unique ROM species; a box is at most BOX_MAX members
const okSpeciesList = (pack, a) => Array.isArray(a) && a.every((x, i) => isInt(x, 1, 65535) && !!pack.species[x] && (i === 0 || x > a[i - 1]));
export function validDex(pack, d) { return !!d && typeof d === 'object' && !Array.isArray(d) && okSpeciesList(pack, d.seen) && okSpeciesList(pack, d.caught); }
function okCatchFields(pack, run, world) {
  if (run.money !== undefined && !isInt(run.money, 0, MONEY_CAP)) return false;
  if (run.box !== undefined && !(Array.isArray(run.box) && run.box.length <= BOX_MAX && run.box.every((m) => okMember(pack, m)))) return false;
  if (run.hold !== undefined && !(Array.isArray(run.hold) && run.hold.length >= 1 && run.hold.length <= MAX_ROSTER && run.hold.every((m) => okMember(pack, m)))) return false;   // (contest) the party the Bug-Catching Contest's gate keeps
  if (run.boxes !== undefined) {                                                 // (pc) the boxes' record (storage.js; optional): the box shown, the names, the wallpapers
    const B = run.boxes;
    if (!B || typeof B !== 'object' || Array.isArray(B)) return false;
    if (B.cur !== undefined && !isInt(B.cur, 0, 13)) return false;
    if (B.names != null && !(Array.isArray(B.names) && B.names.length === 14 && B.names.every((x) => typeof x === 'string' && x.length <= 8))) return false;
    if (B.walls != null && !(Array.isArray(B.walls) && B.walls.length === 14 && B.walls.every((w) => isInt(w, -1, 63)))) return false;
  }
  if (run.care !== undefined) {                                                  // (daycare) the Day-Care's Pokemon (daycare.js; optional): at most two, each with its level when left
    const C = run.care;
    if (!C || typeof C !== 'object' || Array.isArray(C)) return false;
    if (!Array.isArray(C.mons) || C.mons.length > 2 || !C.mons.every((cm) => cm && okMember(pack, cm.m) && isInt(cm.lv, 1, 100) && cm.lv <= cm.m.level)) return false;
    if (C.steps !== undefined && !isInt(C.steps, 0, 1e9)) return false;
    if (C.egg != null && !(C.egg && isInt(C.egg.species, 1, 65535) && pack.species[C.egg.species])) return false;
  }
  if (run.eggs !== undefined && !(Array.isArray(run.eggs) && run.eggs.length <= 6 && run.eggs.every((e) => e && isInt(e.species, 1, 65535) && !!pack.species[e.species] && isInt(e.left, 1, 1e9)))) return false;   // (daycare) the Eggs carried
  if (run.wk !== undefined && !isInt(run.wk, 0, 127)) return false;            // (weekday) the Weekday family's gifts given (weekday.js; optional): one bit each
  if (run.hof !== undefined && !fameOk(run.hof)) return false;                // (fame) the Hall of Fame's records (fame.js; optional)
  if (run.dex !== undefined && !validDex(pack, run.dex)) return false;
  if (run.repel !== undefined && !isInt(run.repel, 0, REPEL_MAX)) return false;
  if (run.center !== undefined && (typeof run.center !== 'string' || (world && !world.ids.includes(run.center)))) return false;
  return true;
}
/** The species a dex list holds, sorted and unique. */
export const dexList = (xs) => [...new Set((xs || []).filter((x) => Number.isInteger(x) && x > 0))].sort((a, b) => a - b);
/** A schema-5 record in the schema-6 shape ([mart]; was 4 -> 5 on its own track): money = the zone ROM's starting money (world.startMoney; 0 when no world says), an empty PC box, the dex =
 *  the starter and the roster's species (seen and caught), no Repel steps, the last Center = the zone's start node. Pure. `zw(run)` -> the zone's world. */
export function migrateCatch(s, zw = () => null) {
  if (!s || typeof s !== 'object' || s.v !== 5) return s;   // (integrated: the mart's fields came after the story's schema 5, so they are schema 6)
  const out = JSON.parse(JSON.stringify(s));
  out.v = 6;
  const r = out.run;
  if (r && typeof r === 'object') {
    const W = zw(r);
    if (r.money === undefined) r.money = W && Number.isInteger(W.startMoney) ? W.startMoney : 0;
    if (r.box === undefined) r.box = [];
    if (r.dex === undefined) { const sp = dexList([r.starter, ...(Array.isArray(r.roster) ? r.roster.map((m) => m && m.species) : [])]); r.dex = { seen: sp, caught: sp.slice() }; }
    if (r.repel === undefined) r.repel = 0;
    if (r.center === undefined && W && typeof W.start === 'string') r.center = W.start;
  }
  return out;
}
// [mart] end
/** A bag: { [itemId]: count 1..999 }, every id a ROM item. */
export function validBag(pack, bag) {
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return false;
  return Object.entries(bag).every(([k, n]) => /^[0-9]+$/.test(k) && okItem(pack, Number(k)) && isInt(n, 1, 999));
}
/** world = { ids: node ids, start: the start node id, nodeOfStage(i) -> node id, wild(id) -> bool } (or null: a run with no world, the story-v1 checks only).
 *  (zones) world.regions = { [id]: the same + storyLen }: the run's zone must be one of them, and run.at / the battle are checked against THAT zone. */
function zoneWorld(run, storyLen, world) {
  if (!world || !world.regions) return { ok: true, len: storyLen, W: world };
  const id = run && run.region === undefined ? (Array.isArray(world.order) && world.order.length ? world.order[0] : DEFAULT_REGION) : run && run.region;    // no zone named: the first
  const W = typeof id === 'string' && Object.prototype.hasOwnProperty.call(world.regions, id) ? world.regions[id] : null;
  return W ? { ok: true, len: W.storyLen, W } : { ok: false };
}
export function validRun(pack, run, storyLen0, world0 = null) {
  if (!run || typeof run !== 'object') return false;
  const z = zoneWorld(run, storyLen0, world0);
  if (!z.ok) return false;
  const storyLen = z.len, world = z.W;
  if (run.region !== undefined && typeof run.region !== 'string') return false;
  if (!isInt(run.starter, 1, 65535) || !pack.species[run.starter]) return false;
  if (!Array.isArray(run.roster) || run.roster.length < 1 || run.roster.length > MAX_ROSTER || !run.roster.every((m) => okMember(pack, m))) return false;
  if (!isInt(run.cleared, 0, storyLen)) return false;
  if (world && !world.ids.includes(run.at)) return false;
  if (run.bag !== undefined && !validBag(pack, run.bag)) return false;          // (no bag yet: an empty one)
  if (run.bagOrder !== undefined && !(Array.isArray(run.bagOrder) && run.bagOrder.length <= 2048 && new Set(run.bagOrder).size === run.bagOrder.length && run.bagOrder.every((id) => okItem(pack, id)))) return false;   // [bag] the BAG's own order (MOVE / SORT)
  if (run.reg !== undefined && !okItem(pack, run.reg)) return false;            // [bag] the item registered to SELECT
  if (!okCatchFields(pack, run, world)) return false;                          // [mart] schema 6 (run.box: the PC, at most BOX_MAX = MAX_BOX)
  if (run.time !== undefined && !isInt(run.time, 0, 0x7fffffff)) return false;  // (schema 7) the play time in frames
  if (run.last !== undefined && run.last !== null && typeof run.last !== 'string') return false;
  return true;
}
/** (schema 8, ow-sight) a trainer battle's TrainerSpec (see the shape above): every field range-checked; the map and the ROM are checked when the
 *  battle is built (a spec that does not build is a battle that does not resume: campaign.js sets it aside like a changed stage). */
export function validTrainerSpec(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return false;
  if (!isInt(t.id, 1, 0xffff) || !isInt(t.at, 1, 0x7fffffff) || !isInt(t.obj, -1, 255)) return false;
  // (integration: one encounter path) the field is the overworld battle field every overworld encounter has ([ow-wild] battle.owf too)
  return validOwField(t) && !(t.player[0] === t.foe[0] && t.player[1] === t.foe[1]);
}
function validBattle(pack, run, b, storyLen0, world0) {
  if (b === null || b === undefined) return true;
  const z = zoneWorld(run, storyLen0, world0);
  if (!z.ok) return false;
  const storyLen = z.len, world = z.W;
  if (typeof b !== 'object') return false;
  if (!Array.isArray(b.deploy) || b.deploy.length < 1 || !b.deploy.every((i) => isInt(i, 0, run.roster.length - 1)) || new Set(b.deploy).size !== b.deploy.length) return false;
  // [deploy5] at most the run's deploy limit now (deploy_limit.js: the zone's row for its cleared gym-leader stages; with no zone list, the table's
  // largest). The limit never falls as a run goes on and is never below 4, and no build ever wrote more than 4 before it, so no older save fails this
  const regionId = run.region === undefined ? (world0 && Array.isArray(world0.order) && world0.order.length ? world0.order[0] : DEFAULT_REGION) : run.region;
  const cap = world && Array.isArray(world.stageIds) ? limitFor(regionId, world.stageIds.slice(0, run.cleared | 0)) : DEPLOY_MAX;
  if (b.deploy.length > cap) return false;
  if (!isInt(b.seed, 0, 0xffffffff) || !Array.isArray(b.commands) || !b.commands.every((c) => c && typeof c === 'object' && typeof c.t === 'string')) return false;
  if (!Array.isArray(b.roster) || b.roster.length !== b.deploy.length || !b.roster.every((m) => okMember(pack, m))) return false;
  // [battleopts] what a trainer battle's trainers were built with (campaign.js battleOf): { seed, stat? (the party level), hard? }
  if (b.lvs !== undefined && !(b.lvs && typeof b.lvs === 'object' && isInt(b.lvs.seed, 0, 0xffffffff) && (b.lvs.stat === undefined || isInt(b.lvs.stat, 1, 100)) && (b.lvs.hard === undefined || b.lvs.hard === 1))) return false;
  if (world && !world.ids.includes(b.node)) return false;
  if (b.kind === 'trainer') return b.stage === -1 && validTrainerSpec(b.trainer);     // (schema 8, ow-sight)
  if (b.kind === 'wild') {
    // [story:k3] a legendary's battle carries its own field (the ROM map it stands on): { map: { group, num }, rect: { x, y, w, h }, player: [x, y], foe: [x, y] }
    const okField = (f) => !!f && typeof f === 'object' && f.map && isInt(f.map.group, 0, 255) && isInt(f.map.num, 0, 255) && f.rect && ['x', 'y', 'w', 'h'].every((k) => isInt(f.rect[k], 0, 255)) && [f.player, f.foe].every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => isInt(v, 0, 255)));
    if (b.owf !== undefined && !validOwField(b.owf)) return false;                       // [ow-wild] schema 9
    if (b.stage !== -1 || (world && !b.owf && !world.wild(b.node) && !okField(b.field))) return false;
    return Array.isArray(b.foes) && b.foes.length >= 1 && b.foes.length <= 6 && b.foes.every((f) => f && isInt(f.species, 1, 65535) && !!pack.species[f.species] && isInt(f.level, 1, 100));
  }
  // [story:side] a side chapter's stage (campaign.js sideStage) is fought whatever `cleared` says: the battle carries side: 1
  if (b.side !== undefined && b.side !== 1) return false;
  return b.kind === 'story' && isInt(b.stage, 0, storyLen - 1) && (b.stage <= run.cleared || b.side === 1);
}
export function encodeSave(run, battle = null, at = 0, after = null) {
  const r = run && run.story && typeof run.story === 'object' ? { ...run, story: Object.fromEntries(Object.entries(run.story).map(([z, S]) => [z, packStory(S)])) } : run;
  return JSON.stringify(after ? { v: SAVE_SCHEMA, kind: 'tactics.campaign', run: r, battle, at, after } : { v: SAVE_SCHEMA, kind: 'tactics.campaign', run: r, battle, at });
}
const AFTER_SCENES = ['story', 'gain', 'loot', 'bond', 'promote', 'learn' /* [t5] */, 'recruit'];
const isStr = (x, max = 400) => typeof x === 'string' && x.length <= max;
/** (schema 7) the finished stage's result screens still to show: { scene, kind, stage, node, pages, gain, loot, recruit } (every field range-checked). */
export function validAfter(pack, a, world, roster = null) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return false;
  if (!AFTER_SCENES.includes(a.scene) || (a.kind !== 'story' && a.kind !== 'wild' && a.kind !== 'trainer' /* schema 8 */) || !isInt(a.stage, -1, 999)) return false;
  if (world && !world.ids.includes(a.node)) return false;
  if (a.pages !== null && !(a.pages && Array.isArray(a.pages.lines) && a.pages.lines.length <= 64 && a.pages.lines.every((pg) => Array.isArray(pg) && pg.length <= 4 && pg.every((l) => isStr(l)))
    && isInt(a.pages.i, 0, 64) && AFTER_SCENES.includes(a.pages.then))) return false;
  if (!(a.gain && Array.isArray(a.gain.rows) && a.gain.rows.length <= 6 && a.gain.rows.every((r) => r && isInt(r.species, 1, 65535) && !!pack.species[r.species] && isInt(r.level, 1, 100) && isInt(r.exp, 0, 0x7fffffff)))) return false;
  if (a.loot !== null && !(a.loot && Array.isArray(a.loot.items) && a.loot.items.length <= 64 && a.loot.items.every((it) => it && okItem(pack, it.id) && (it.src === 'drop' || it.src === 'spoils')))) return false;
  if (a.recruit !== null && !(a.recruit && Array.isArray(a.recruit.options) && a.recruit.options.length <= 24 && a.recruit.options.every((o) => o && isInt(o.species, 1, 65535) && !!pack.species[o.species] && isInt(o.level, 1, 100)) && isInt(a.recruit.cursor, 0, 24))) return false;
  if (a.ow !== undefined && a.ow !== 0 && a.ow !== 1) return false;
  const n = roster ? roster.length : MAX_ROSTER, ri = (x) => isInt(x, 0, n - 1);
  // [track-b] the support rank-ups (pairs of roster slots) and the evolutions still to offer (roster slot + the ROM forms it may take)
  if (a.bond !== undefined && a.bond !== null && !(a.bond && Array.isArray(a.bond.ups) && a.bond.ups.length <= 64 && a.bond.ups.every((u) => u && ri(u.a) && ri(u.b) && isInt(u.rank, 1, 9)))) return false;
  if (a.promo !== undefined && a.promo !== null && !(a.promo && Array.isArray(a.promo.q) && a.promo.q.length >= 1 && a.promo.q.length <= 6 && a.promo.q.every((e) => e && ri(e.ri) && Array.isArray(e.opts) && e.opts.length >= 1 && e.opts.length <= 8
    && e.opts.every((o) => o && isInt(o.target, 1, 65535) && !!pack.species[o.target] && typeof o.how === 'string' && (o.item === undefined || okItem(pack, o.item)) && (o.held === undefined || okItem(pack, o.held)))))) return false;
  // [t5] the level-up moves still to ask about (roster slot + ROM move ids): the learn prompt
  if (a.learn !== undefined && a.learn !== null && !(a.learn && Array.isArray(a.learn.q) && a.learn.q.length >= 1 && a.learn.q.length <= 64 && a.learn.q.every((e) => e && ri(e.ri) && isInt(e.move, 1, 65535) && !!pack.moves[e.move]))) return false;
  return true;
}

/* ---- THE STORY STATE (schema 5) ---- */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function bitsToB64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] | 0) << 8) | (bytes[i + 2] | 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}
function b64ToBits(s) {
  const clean = String(s).replace(/=+$/, ''), out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => B64.indexOf(clean[i + k] || 'A'));
    if (v.some((x) => x < 0)) return null;
    const n = (v[0] << 18) | (v[1] << 12) | (v[2] << 6) | v[3];
    out.push((n >> 16) & 255); if (i + 2 < clean.length) out.push((n >> 8) & 255); if (i + 3 < clean.length) out.push(n & 255);
  }
  return out;
}
/** The model's story state (story_mode.js / town.js newStory) in the saved shape. Pure. */
export function packStory(S) {
  if (!S || typeof S !== 'object') return S;
  if (S.v === 1 && typeof S.flags === 'string') return S;                         // already packed
  let top = 0; for (const k of Object.keys(S.flags || {})) if (S.flags[k]) top = Math.max(top, +k);
  const bytes = new Array(Math.min(STORY_FLAGS, top + 1) + 7 >> 3).fill(0);
  for (const k of Object.keys(S.flags || {})) { const f = +k; if (S.flags[k] && f >= 0 && f < STORY_FLAGS) bytes[f >> 3] |= 1 << (f & 7); }
  const vars = {}; for (const k of Object.keys(S.vars || {})) { const v = S.vars[k] & 0xffff; if (v) vars[(+k).toString(16)] = v; }
  const out = { v: 1, vars, flags: bitsToB64(bytes), seen: (S.seen || []).slice(), chapter: S.chapter | 0, log: (S.log || []).map((e) => [e[0] | 0, e[1] | 0]) };
  for (const k of ['at', 'done', 'carded', 'items', 'chapterId', 'rng', 'post', 'wild' /* [ow-wild] */, 'berry' /* (berry) */, 'coins' /* (corner) */, 'safari' /* (safari) */, 'contest' /* (contest) */, 'trophy' /* (trophy) */, 'dexnav' /* (dexnav) */]) if (S[k] !== undefined) out[k] = JSON.parse(JSON.stringify(S[k]));
  if (S.sideAt) out.sideAt = JSON.parse(JSON.stringify(S.sideAt));   // [playtest:sides] where a side story was left (none: not written)
  // the flags above the bitset (an engine's private trainer flags, 0x10000 + trainer: script_ops_emer.js) were dropped here before the Pewter fix: kept as a list
  const hi = Object.keys(S.flags || {}).map(Number).filter((f) => S.flags[f] && f >= STORY_FLAGS && f <= 0xfffff).sort((a, b) => a - b);
  if (hi.length) out.hi = hi;
  return out;
}
/** A saved story state back in the model's shape, or null when it is not one (the run keeps going: its story is settled again). Pure. */
// (berry) the berry trees' record (berry.js: { trees: { [id]: { b, st, m, y, w, rg, stop, left } }, at: minutes })
const BERRY_KEYS = ['b', 'st', 'm', 'y', 'w', 'rg', 'stop', 'left'];
function validBerry(B) {
  if (!B || typeof B !== 'object' || Array.isArray(B) || !B.trees || typeof B.trees !== 'object' || Array.isArray(B.trees) || !Number.isInteger(B.at)) return false;
  return Object.entries(B.trees).every(([k, t]) => /^\d+$/.test(k) && t && typeof t === 'object' && BERRY_KEYS.every((f) => t[f] === undefined || (Number.isInteger(t[f]) && t[f] >= 0 && t[f] <= 0xffffff)));
}
export function unpackStory(P) {
  if (!P || typeof P !== 'object' || P.v !== 1 || typeof P.flags !== 'string' || !P.vars || typeof P.vars !== 'object' || !Array.isArray(P.seen)) return null;
  const bits = b64ToBits(P.flags); if (!bits) return null;
  const flags = {}; bits.forEach((b, i) => { for (let k = 0; k < 8; k++) if (b & (1 << k)) flags[i * 8 + k] = 1; });
  if (Array.isArray(P.hi)) for (const f of P.hi) if (Number.isInteger(f) && f >= STORY_FLAGS && f <= 0xfffff) flags[f] = 1;
  const vars = {};
  for (const k of Object.keys(P.vars)) { const id = parseInt(k, 16), v = P.vars[k]; if (!(id >= 0 && id <= 0xffff) || !Number.isInteger(v) || v < 0 || v > 0xffff) return null; if (v) vars[id] = v; }
  if (!P.seen.every((x) => typeof x === 'string')) return null;
  const log = Array.isArray(P.log) ? P.log.filter((e) => Array.isArray(e) && e.length === 2 && e.every(Number.isInteger)) : [];
  return { vars, flags, rng: Number.isInteger(P.rng) ? P.rng : 1, seen: P.seen.slice(), log, snaps: {}, chapter: P.chapter | 0, done: Array.isArray(P.done) ? P.done.filter((x) => typeof x === 'string') : [],
    carded: Array.isArray(P.carded) ? P.carded.filter((x) => typeof x === 'string') : [], items: P.items && typeof P.items === 'object' ? { ...P.items } : {},
    at: P.at && typeof P.at === 'object' ? P.at : null, chapterId: typeof P.chapterId === 'string' ? P.chapterId : null,
    ...(Array.isArray(P.post) ? { post: P.post.filter((x) => typeof x === 'string') } : {}),
    ...(validWild(P.wild) ? { wild: JSON.parse(JSON.stringify(P.wild)) } : {}) /* [ow-wild] a bad one starts fresh */,
    ...(Number.isInteger(P.coins) && P.coins > 0 && P.coins <= 9999 ? { coins: P.coins } : {}) /* (corner) the COIN CASE's coins */,
    ...(P.safari && typeof P.safari === 'object' && Number.isInteger(P.safari.balls) && P.safari.balls >= 0 && P.safari.balls <= 30 && Number.isInteger(P.safari.steps) && P.safari.steps >= 0 && P.safari.steps <= 600 ? { safari: { balls: P.safari.balls, steps: P.safari.steps } } : {}) /* (safari) the SAFARI GAME under way */,
    ...(P.contest && typeof P.contest === 'object' && Number.isInteger(P.contest.t) && P.contest.t >= 0 && P.contest.t <= CONTEST_FRAMES && (P.contest.on === 0 || P.contest.on === 1) ? { contest: { t: P.contest.t, on: P.contest.on } } : {}) /* (contest) the Bug-Catching Contest's clock */,
    ...(P.dexnav && typeof P.dexnav === 'object' && P.dexnav.lv && typeof P.dexnav.lv === 'object' && !Array.isArray(P.dexnav.lv) && Object.entries(P.dexnav.lv).every(([k, v]) => /^\d+$/.test(k) && Number.isInteger(v) && v >= 0 && v <= 9999) ? { dexnav: { lv: { ...P.dexnav.lv } } } : {}) /* (dexnav) the search levels */,
    ...(validTrophy(P.trophy) ? { trophy: { got: [...new Set(P.trophy.got)], n: { ...P.trophy.n } } } : {}) /* (trophy) the Pokégear's trophies: a bad record starts again */,
    ...(validBerry(P.berry) ? { berry: JSON.parse(JSON.stringify(P.berry)) } : {}) /* (berry) the berry trees: a bad record is dropped (the trees start again from the new game's) */,
    // [playtest:sides] where a side story was left (its chapter id, the map and tile): a bad one is dropped (the side story walks from its start)
    ...(P.sideAt && typeof P.sideAt === 'object' && typeof P.sideAt.chapter === 'string' && P.sideAt.map && Number.isInteger(P.sideAt.map.group) && Number.isInteger(P.sideAt.map.num) && Number.isInteger(P.sideAt.x) && Number.isInteger(P.sideAt.y)
      ? { sideAt: { chapter: P.sideAt.chapter, map: { group: P.sideAt.map.group, num: P.sideAt.map.num }, x: P.sideAt.x, y: P.sideAt.y, dir: typeof P.sideAt.dir === 'string' ? P.sideAt.dir : 'down' } } : {}) };
}
/** A schema-4 record in the schema-5 shape: no story state yet (run.story = {}: the campaign settles it from run.cleared). Pure, never refused. */
export function migrateStory(s) {
  if (!s || typeof s !== 'object' || s.v !== 4) return s;
  const out = JSON.parse(JSON.stringify(s));
  out.v = 5;
  if (out.run && typeof out.run === 'object' && (out.run.story === undefined || typeof out.run.story !== 'object' || out.run.story === null)) out.run.story = {};
  return out;
}
/** A schema-7 record in the schema-8 shape (REORDER_8: Kanto's Route 22 rival before the forest). Pure, never refused. */
export function migrateOrder(s) {
  if (!s || typeof s !== 'object' || s.v !== 7) return s;
  const out = JSON.parse(JSON.stringify(s));
  out.v = 8;
  const run = out.run, R = run && typeof run === 'object' ? REORDER_8[run.region] : null;
  if (!R) return out;
  const k = run.cleared, st = run.story && typeof run.story === 'object' ? run.story[run.region] : null;
  const before = R.unless && st && typeof st === 'object' && !(Array.isArray(st.seen) && st.seen.includes(R.unless));
  // the count is renumbered here by the tables (or kept: Johto before the friend); run.last is dropped so byIds (after the chain) does not set it
  // again from the id: a run that won old 6 (the Route 22 rival after Brock: run.last 'route22-rival') would fall back to 2 (the rival is stage 1)
  delete run.last;
  if (Number.isInteger(k) && k >= 0 && !before) {
    run.cleared = R.cleared && k < R.cleared.length ? R.cleared[k] : k + (R.shift | 0);
    if (run.cleared !== k && st) delete run.story[run.region];
  }
  const b = out.battle;
  if (b && typeof b === 'object' && Number.isInteger(b.stage) && b.stage >= 0 && b.kind !== 'wild') {
    b.stage = R.stage && b.stage < R.stage.length ? R.stage[b.stage] : b.stage + (R.shift | 0);
    if (R.drop && R.drop.includes(b.stage)) out.battle = null;
  }
  return out;
}
/** A schema-1 record moved to schema 3 (via the schema-2 world shape, see above), or null when it is not one. Pure: the input is not changed. */
export function migrateSave(s, world) {
  if (!s || typeof s !== 'object' || s.v !== 1 || s.kind !== 'tactics.campaign' || !s.run || typeof s.run !== 'object') return null;
  const cleared = s.run.cleared;
  // a schema-1 run is Johto's and counts in the schema-1..5 order: its stage i is stage i + shift now (schema 8: the friend's battle is stage 0)
  const sh = REORDER_8.johto.shift | 0;
  const at = Number.isInteger(cleared) && cleared > 0 ? world.nodeOfStage(cleared - 1 + sh) : world.start;
  const run = { ...s.run, at };
  let battle = null;
  if (s.battle && typeof s.battle === 'object') battle = { ...s.battle, kind: 'story', node: Number.isInteger(s.battle.stage) ? world.nodeOfStage(s.battle.stage + sh) : at };
  return migrateItems({ v: 2, kind: s.kind, run, battle, at: s.at });
}
/** A schema-2 (world map, no items) record in the schema-3 shape: an empty bag (run and battle), nothing held. Pure. */
export function migrateItems(s) {
  if (!s || typeof s !== 'object' || s.v !== 2) return s;
  const out = JSON.parse(JSON.stringify(s));
  out.v = 3;
  if (out.run && typeof out.run === 'object') {
    if (out.run.bag === undefined) out.run.bag = {};
    if (Array.isArray(out.run.roster)) out.run.roster = out.run.roster.map((m) => (m && typeof m === 'object' ? { ...m, held: m.held | 0 } : m));
  }
  if (out.battle && typeof out.battle === 'object') {
    if (out.battle.bag === undefined) out.battle.bag = {};
    if (Array.isArray(out.battle.roster)) out.battle.roster = out.battle.roster.map((m) => (m && typeof m === 'object' ? { ...m, held: m.held | 0 } : m));
  }
  return out;
}
/** A schema-3 record (before the zones) in the schema-4 shape: the run is in Johto (run.region 'johto'), the only zone there was. Pure. */
export function migrateRegion(s) {
  if (!s || typeof s !== 'object' || s.v !== 3) return s;
  const out = JSON.parse(JSON.stringify(s));
  out.v = 4;                                                                    // (then migrateStory: 5, [mart] migrateCatch: 6, migrateStages: 7, migrateOrder: 8)
  if (out.run && typeof out.run === 'object' && out.run.region === undefined) out.run.region = DEFAULT_REGION;
  return out;
}
/** A schema-6 record in the schema-7 shape: nothing to change (stages by index are what schema 6 meant; schema 7's ids are optional). Pure. */
export function migrateStages(s) {
  if (!s || typeof s !== 'object' || s.v !== 6) return s;
  const out = JSON.parse(JSON.stringify(s));
  out.v = 7;
  return out;
}
/** [t5] A schema-9 record in the schema-10 shape: nothing to change (the member fields schema 10 adds are optional; a member without them plays as it
 *  did). Pure. */
export function migrateGenes(s) {
  if (!s || typeof s !== 'object' || s.v !== 9) return s;
  const out = JSON.parse(JSON.stringify(s));
  out.v = SAVE_SCHEMA;
  return out;
}
/** (ow-sight) The schema-9 trainer battles need nothing from a schema-8 record either (schema 9 only ADDS the battle / result-screen kind
 *  'trainer', which no schema-8 save can hold): 8 -> 9 is ONE step, migrateOwWild below, for both. */
/** [ow-wild] A schema-8 record in the schema-9 shape: nothing to change (no battle of schema 8 is an overworld encounter; a story state without
 *  S.wild starts the wild-step state fresh, story_mode.js wildOf). Pure. */
export function migrateOwWild(s) {
  if (!s || typeof s !== 'object' || s.v !== 8) return s;
  const out = JSON.parse(JSON.stringify(s));
  out.v = 9;
  return out;
}
/** [ow-wild] a saved S.wild (wild_ow.js newWildState + the escape warp), checked */
export function validWild(x) {
  const n = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const esc = x && x.esc;
  const escOk = esc === undefined || (!!esc && typeof esc === 'object' && !!esc.map && n(esc.map.group, 0, 255) && n(esc.map.num, 0, 255) && n(esc.x, 0, 255) && n(esc.y, 0, 255));
  return !!x && typeof x === 'object' && n(x.r, 0, 0xffffffff) && n(x.w, 0, 0xffffffff) && n(x.buff, 0, 0xffff) && n(x.steps, 0, 255) && n(x.prev, -1, 0xffff) && n(x.imm, 0, 4 /* wild_ow.js EMER_IMMUNE */) && n(x.rs, 0, 49) && escOk;
}

/** [ow-wild] an overworld encounter's field: { map: { group, num }, rect: { x, y, w, h }, player: [x, y], foe: [x, y] } (both cells inside the rect) */
export function validOwField(f) {
  const n = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi, inR = (p, r) => Array.isArray(p) && p.length === 2 && n(p[0], r.x, r.x + r.w - 1) && n(p[1], r.y, r.y + r.h - 1);
  return !!f && typeof f === 'object' && !!f.map && n(f.map.group, 0, 255) && n(f.map.num, 0, 255) && !!f.rect && n(f.rect.x, 0, 255) && n(f.rect.y, 0, 255) && n(f.rect.w, 1, 64) && n(f.rect.h, 1, 64)
    && inR(f.player, f.rect) && inR(f.foe, f.rect);
}
/** (schema 7) THE STAGE IDS: the zone's stage ids now (world.regions[zone].stageIds / .sums, or world.stageIds / .sums) put a saved run back on the
 *  stages it played. run.last (the last stage cleared) sets run.cleared by its id wherever that stage now sits; a battle's stageId moves its index the
 *  same way; a battle whose stage is gone or whose checksum differs is SET ASIDE (-> dropped: 'stage-changed'), never replayed on another map. */
function byIds(s, storyLen0, world0) {
  const z = zoneWorld(s.run, storyLen0, world0), W = z.ok ? z.W : null, ids = W && Array.isArray(W.stageIds) ? W.stageIds : null;
  let dropped = null;
  if (!ids) return { dropped };
  if (typeof s.run.last === 'string') { const k = ids.indexOf(s.run.last); if (k >= 0) s.run.cleared = k + 1; }
  const b = s.battle;
  if (b && typeof b === 'object' && b.kind === 'story' && typeof b.stageId === 'string') {
    const k = ids.indexOf(b.stageId);
    if (k < 0 || (typeof b.sum === 'string' && Array.isArray(W.sums) && W.sums[k] !== b.sum)) { s.battle = null; dropped = 'stage-changed'; }
    else b.stage = k;
  }
  return { dropped };
}
/** The run (and the suspended battle, if any) from a saved string, or null for anything that is not a whole, valid save (schema 8, or schemas 1-7
 *  migrated). Never throws. `world` as validRun (required for schema 2). -> { run, battle, at, migrated, after, dropped }: after = the result screens
 *  still to show (or null); dropped = why a saved battle was set aside ('stage-changed') or null. */
export function decodeSave(pack, text, storyLen, world) {
  let s;
  try { s = JSON.parse(text); } catch (_e) { return null; }
  if (!s || typeof s !== 'object' || s.kind !== 'tactics.campaign' || !SAVE_SCHEMAS_READ.includes(s.v)) return null;
  let migrated = false;
  if (s.v === 1) { try { s = migrateSave(s, world); } catch (_e) { return null; } migrated = true; }
  if (s && s.v === 2) { s = migrateItems(s); migrated = true; }
  if (s && s.v === 3) { s = migrateRegion(s); migrated = true; }
  if (s && s.v === 4) { s = migrateStory(s); migrated = true; }
  if (s && s.v === 5) { try { s = migrateCatch(s, (run) => { const z = zoneWorld(run, storyLen, world); return z.ok ? z.W : null; }); } catch (_e) { return null; } migrated = true; }   // [mart] 5 -> 6
  if (s && s.v === 6) { s = migrateStages(s); migrated = true; }                                                                                                                         // 6 -> 7
  if (s && s.v === 7) { s = migrateOrder(s); migrated = true; }                                                                                                                         // 7 -> 8
  if (s && s.v === 8) { s = migrateOwWild(s); migrated = true; }                                                                                                                         // 8 -> 9 ([ow-wild] + (ow-sight))
  if (s && s.v === 9) { s = migrateGenes(s); migrated = true; }                                                                                                                          // [t5] 9 -> 10
  if (!s || s.v !== SAVE_SCHEMA || !s.run || typeof s.run !== 'object') return null;
  // the story: each zone's state unpacked; one that does not read is dropped (settled again on Continue), never the save. A run saved with no story
  // key (a zone with no story file) loads without one, as it was saved.
  if (s.run.story !== undefined) {
    const st = s.run.story && typeof s.run.story === 'object' && !Array.isArray(s.run.story) ? s.run.story : {};
    s.run.story = {};
    for (const z of Object.keys(st)) { const S = unpackStory(st[z]); if (S) s.run.story[z] = S; }
  }
  let dropped = null;
  try { dropped = byIds(s, storyLen, world).dropped; } catch (_e) { return null; }
  if (s.battle && typeof s.battle === 'object' && s.battle.bag !== undefined && !validBag(pack, s.battle.bag)) return null;
  if (!validRun(pack, s.run, storyLen, world)) return null;
  if (s.battle && !validBattle(pack, s.run, s.battle, storyLen, world)) return null;
  const zw = zoneWorld(s.run, storyLen, world);
  const after = s.after && !s.battle && validAfter(pack, s.after, zw.ok ? zw.W : null, s.run.roster) ? s.after : null;
  return { run: s.run, battle: s.battle || null, at: Number.isFinite(s.at) ? s.at : 0, migrated, after, dropped };
}
