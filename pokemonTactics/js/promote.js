// pokemonTactics/js/promote.js -- [track-b:promote] EVOLUTION AS PROMOTION (Fire Emblem's class change). SITE RULES (RULES.md "Promotion"): which
// ROM evolution a member may take, and when; the ROM's own evolution lines; the evolution scene's timeline. campaign.js runs the PROMOTION scene with
// it, campaign_screen.js draws it (the ROM front sprites, flashing as the ROM's evolution scene flashes them), audio.js plays the ROM's evolution song,
// the cries and the 'evolved' fanfare.
//
// THE RULE (every species' evolution list is the ROM's: pack.species[id].evolutions; the zone on the second ROM keeps FireRed's method numbers + 100):
//   LEVEL    a level-up evolution with a level (SoulGold method 1, param > 0; FireRed 4, 8-14): offered at every level-up at or above that level. Its
//            other ROM conditions (Tyrogue's Attack vs Defense, gender, ...) are NOT checked: every one met by the level is offered, and the player
//            chooses (the branch choice).
//   FRIEND   a level-up evolution with no level (friendship, time of day, a known move, a place, beauty: SoulGold method 1 with param 0, FireRed 1-3,
//            15): offered at every level-up at or above PROMOTE.friendLevel. A held-item condition (SoulGold [7, item]) is kept: the member must hold it.
//            (friend) One that asks for friendship (SoulGold's condition [3, n]; FireRed 1-3: 220) is offered at a level-up once the member's
//            friendship (progress.js friendOf) reaches it, at any level.
//   TRADE    a trade evolution (SoulGold 2, FireRed 5 / 6): with a held-item condition, offered at a level-up while the member holds that item; without
//            one, at every level-up at or above PROMOTE.tradeLevel. (No second player to trade with: the level stands in for the trade.)
//   ITEM     a use-an-item evolution (SoulGold 3, FireRed 7: the stones): offered when that item is used on the member from the BAG.
//   A held item an evolution names is used up by it (as the ROM's trade-with-item evolution takes it). CANCEL (B during the scene) keeps the member as
//   it is; a level / friend / trade evolution is offered again at its next level-up (the ROM's rule), an item is not used up.
//
//   optionsAt(pack, member, bag?, tod?)   -> [{ target, how, held?, item? }] what a level-up at member.level offers (deduplicated by target; an ITEM
//                                            evolution whose item the bag holds is offered too, and uses one up)
//   optionsFor(pack, member, itemId, tod?) -> [{ target, how: 'item', item }] what using itemId on the member offers
//   (daynight) tod: the time of day (wild_ow.js timeOfDay); a SoulGold evolution with a time-of-day condition is offered only at that time
//   evoItems(pack, species)               -> the item ids that evolve that species (the BAG's USE)
//   romLines(rom)                         -> { evolving(a), stopped(a), done(a, b) } the ROM's evolution lines (found in the ROM at run time) or null
// Pure ES module: no DOM, no clock, no randomness.

import { defaultCodec } from '../../pokemonarena/js/charset.js';
import { friendOf } from './progress.js';   // (friend)
/** (friend) FireRed's friendship evolutions need 220 (pokefirered GetEvolutionTargetSpecies: friendship >= 220) */
export const FRLG_FRIEND = 220;

export const PROMOTE = Object.freeze({ friendLevel: 20, tradeLevel: 36 });
/** The scene's timeline in ticks (60 a second): the old form, its flash to white, the flashing between the two forms (the ROM's evolution scene:
 *  slow, then faster), the new form coming out of the white, then the line. */
export const EVO_T = Object.freeze({ still: 40, whiten: 20, flash: 240, reveal: 30 });
export const EVO_END = EVO_T.still + EVO_T.whiten + EVO_T.flash + EVO_T.reveal;

function kindOf(pack, e) {
  const m = e.method | 0, cond = Array.isArray(e.conditions) ? e.conditions : [];
  const heldC = cond.find((c) => Array.isArray(c) && c[0] === 7);
  const held = heldC ? heldC[1] | 0 : 0;
  if (pack.zoneRom === 'uv' || m >= 100) {                               // FireRed numbers (+100) of the second ROM's zone; method 1 = its plain level
    const bridge = (pack.bridge && pack.bridge.itemIds) || [];
    if (m === 1) return { how: 'level', level: e.param | 0 };
    const f = m - 100;
    if ([8, 9, 10, 11, 12, 13, 14].includes(f)) return { how: 'level', level: e.param | 0 };
    if ([1, 2, 3].includes(f)) return { how: 'friend', min: FRLG_FRIEND };            // (friend) FireRed's EVO_FRIENDSHIP (/ _DAY / _NIGHT): 220
    if (f === 15) return { how: 'friend' };
    if (f === 5) return { how: 'trade' };
    if (f === 6) return { how: 'trade', held: bridge[e.param] | 0 };
    if (f === 7) return { how: 'item', item: bridge[e.param] | 0 };
    return null;
  }
  const frC = cond.find((c) => Array.isArray(c) && c[0] === 3);                // (friend) SoulGold's friendship condition [3, the friendship it needs]
  // (daynight) SoulGold's time-of-day conditions: [1, t] the time of day is t, [2, t] it is not (Umbreon [1, 3] at night, Espeon [2, 3] by day;
  // t is wild_ow.js timeOfDay's block, 3 night). INFERRED from the species that carry them (Umbreon, Chingling, Gligar, Sneasel: [1, 3];
  // Espeon, Riolu, Budew, Happiny: [2, 3]).
  const tC = cond.find((c) => Array.isArray(c) && (c[0] === 1 || c[0] === 2));
  const time = tC ? (tC[0] === 1 ? { is: tC[1] | 0 } : { not: tC[1] | 0 }) : null;
  const k = m === 1 ? (e.param > 0 ? { how: 'level', level: e.param | 0 } : frC ? { how: 'friend', held, min: frC[1] | 0 } : { how: 'friend', held })
    : m === 2 ? { how: 'trade', held } : m === 3 ? { how: 'item', item: e.param | 0 } : null;
  if (k && time) k.time = time;
  return k;
}
/** (daynight) a ROM time-of-day condition against the time of day `tod` (null: no clock, not checked, as before) */
function timeOk(k, tod) {
  if (!k.time || !Number.isInteger(tod)) return true;
  if (![0, 1, 3].includes('is' in k.time ? k.time.is : k.time.not)) return true;   // a block timeOfDay never gives (2, the dusk Rockruff's evening): not checked
  return 'is' in k.time ? tod === k.time.is : tod !== k.time.not;
}

export function optionsAt(pack, member, bag = null, tod = null) {
  const sp = pack.species[member.species], out = [], seen = new Set();
  if (!sp) return out;
  const L = member.level | 0, holding = member.held | 0;
  for (const e of sp.evolutions || []) {
    if (!pack.species[e.target] || seen.has(e.target)) continue;
    const k = kindOf(pack, e);
    if (!k || !timeOk(k, tod)) continue;                                        // (daynight)
    let ok = false;
    if (k.how === 'level') ok = k.level > 0 && L >= k.level;
    else if (k.how === 'friend') ok = k.held ? holding === k.held : k.min > 0 ? friendOf(pack, member) >= k.min : L >= PROMOTE.friendLevel;   // (friend) its friendship, where the ROM asks for it
    else if (k.how === 'trade') ok = k.held ? holding === k.held : L >= PROMOTE.tradeLevel;
    else if (k.how === 'item') ok = !!bag && k.item > 0 && (bag[k.item] | 0) > 0;          // a stone the bag holds is offered at the level-up too
    if (!ok) continue;
    seen.add(e.target);
    out.push(k.how === 'item' ? { target: e.target, how: 'item', item: k.item } : k.held ? { target: e.target, how: k.how, held: k.held } : { target: e.target, how: k.how });
  }
  return out;
}
export function optionsFor(pack, member, itemId, tod = null) {
  const sp = pack.species[member.species], out = [], seen = new Set();
  if (!sp || !(itemId > 0)) return out;
  for (const e of sp.evolutions || []) {
    if (!pack.species[e.target] || seen.has(e.target)) continue;
    const k = kindOf(pack, e);
    if (k && k.how === 'item' && k.item === itemId && timeOk(k, tod)) { seen.add(e.target); out.push({ target: e.target, how: 'item', item: itemId }); }
  }
  return out;
}
export function evoItems(pack, species) {
  const sp = pack.species[species], out = [];
  for (const e of (sp && sp.evolutions) || []) { const k = kindOf(pack, e); if (k && k.how === 'item' && k.item > 0 && !out.includes(k.item)) out.push(k.item); }
  return out;
}

/* ---- the ROM's evolution lines (the evolution scene's, not the battle text's). Found by a short anchor of each line; the line starts after the
 *  previous string's terminator and its word-alignment padding. {FD}{02} / {FD}{03} are the ROM's two name buffers. ---- */
const ANCHORS = Object.freeze({ evolving: ' is evolving!', stopped: 'stopped evolving!', done: 'evolved into ' });
const memo = new WeakMap();
function findAll(rom, b) {
  const first = b[0], out = [];
  for (let i = rom.indexOf(first); i >= 0 && i < rom.length - b.length; i = rom.indexOf(first, i + 1)) {
    let k = 1; while (k < b.length && rom[i + k] === b[k]) k++;
    if (k === b.length) { out.push(i); if (out.length > 4) break; }
  }
  return out;
}
export function romLines(rom) {
  if (!rom) return null;
  if (memo.has(rom)) return memo.get(rom);
  let out = null;
  try {
    const raw = {};
    for (const [k, a] of Object.entries(ANCHORS)) {
      const hits = findAll(rom, defaultCodec.encode(a, { terminate: false }));
      // the evolution scene's line: the one whose string holds a name buffer (0xFD 0x02); the done line has both buffers
      let got = null;
      for (const h of hits) {
        let s = h; while (s > 0 && rom[s - 1] !== 0xff && h - s < 64) s--;
        while (rom[s] === 0x00) s++;
        let e = h; while (e < rom.length && rom[e] !== 0xff && e - h < 96) e++;
        const bytes = rom.subarray(s, e + 1);
        let has2 = false; for (let i = 0; i + 1 < bytes.length; i++) if (bytes[i] === 0xfd && bytes[i + 1] === 0x02) has2 = true;
        if (has2) { got = bytes; break; }
      }
      if (!got) throw new Error('evolution line ' + k + ' not found');
      raw[k] = defaultCodec.decode(got);
    }
    const fill = (t, a, b) => t.replace(/\{FD\}Á/g, a).replace(/\{FD\}Â/g, b || '').replace(/\{FC\}\{0A\}/g, '').replace(/\{FB\}/g, '\\p').replace(/\{F[A-F]\}(\{[0-9A-F]{2}\})?/g, '').replace(/\\p$/, '').trim();
    out = { evolving: (a) => fill(raw.evolving, a), stopped: (a) => fill(raw.stopped, a), done: (a, b) => fill(raw.done, a, b), raw };
  } catch (_e) { out = null; }
  memo.set(rom, out);
  return out;
}

/** The scene at tick t: which form shows and how white it is (0 = its colours, 16 = all white): the ROM's flash, slow then fast. */
export function frameAt(t) {
  const T = EVO_T;
  if (t < T.still) return { form: 'from', white: 0 };
  if (t < T.still + T.whiten) return { form: 'from', white: Math.round(((t - T.still) / T.whiten) * 16) };
  if (t < T.still + T.whiten + T.flash) {
    const u = t - T.still - T.whiten;
    // the period shrinks from 32 ticks to 4: each form is held for half a period
    let acc = 0, per = 32, form = 'from';
    while (acc + per / 2 <= u) { acc += per / 2; form = form === 'from' ? 'to' : 'from'; per = Math.max(4, per - 2); }
    return { form, white: 16 };
  }
  if (t < EVO_END) return { form: 'to', white: Math.round((1 - (t - T.still - T.whiten - T.flash) / T.reveal) * 16) };
  return { form: 'to', white: 0 };
}
