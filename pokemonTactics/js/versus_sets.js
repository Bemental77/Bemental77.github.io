// pokemonTactics/js/versus_sets.js -- VERSUS RENTAL SETS and the BEGINNER SET BUILDER's pool, with the moves each member is given.
//
//   RENTAL_SETS                         [{ id, word, species: [4 national dex ids] }]   ready-made squads of 4 (words.js names them)
//   POOL                                [{ id, word, species: [8 ids] }]                 the builder's pages (one region each)
//   autoMoves(pack, species) -> [ids]   up to four moves a new player can use well: the strongest same-type hits (one per type), a hit of
//                                       another type, then a boost or a heal it knows (else one more hit). Every move is one versus_rules.js
//                                       judgeTeam accepts at L50 and one the grid plays as a plain hit (no recharge, charge, self-KO, OHKO ...).
//   rentalPages(pack) / poolPages(pack) the squad-picker pages ({ kind, name, mons: [{ species, moves }] })
//   autoFill(pack, picked) -> [ids]     the builder's AUTO: picked species first, then pool members that bring types the set lacks, to 4
//
// Pure ES module: no DOM, no clock, no storage. Species are national dex numbers; every name and move comes from the ROM pack at run time.

import { legalMoves, VS_MAX } from './versus_rules.js';
import { moveMeta } from './units.js';
import { word } from './words.js';

export const RENTAL_SETS = Object.freeze([
  { id: 'starter', word: 'setStarter', species: [6, 9, 3, 25] },          // Charizard, Blastoise, Venusaur, Pikachu: the classic balanced set
  { id: 'kanto', word: 'setKanto', species: [143, 94, 65, 149] },         // Snorlax, Gengar, Alakazam, Dragonite
  { id: 'johto', word: 'setJohto', species: [157, 160, 154, 181] },       // Typhlosion, Feraligatr, Meganium, Ampharos
  { id: 'hoenn', word: 'setHoenn', species: [257, 260, 254, 282] },       // Blaziken, Swampert, Sceptile, Gardevoir
  { id: 'sinnoh', word: 'setSinnoh', species: [392, 445, 448, 468] },     // Infernape, Garchomp, Lucario, Togekiss
  { id: 'eevee', word: 'setEevee', species: [134, 135, 136, 197] },       // Vaporeon, Jolteon, Flareon, Umbreon
  { id: 'steel', word: 'setSteel', species: [208, 227, 212, 376] },       // Steelix, Skarmory, Scizor, Metagross
  { id: 'power', word: 'setPower', species: [248, 373, 130, 68] },        // Tyranitar, Salamence, Gyarados, Machamp
]);

export const POOL = Object.freeze([
  { id: 'kanto', word: 'poolKanto', species: [6, 9, 3, 25, 59, 143, 94, 131] },        // Charizard Blastoise Venusaur Pikachu Arcanine Snorlax Gengar Lapras
  { id: 'kanto2', word: 'poolKanto2', species: [65, 68, 130, 149, 134, 135, 136, 76] }, // Alakazam Machamp Gyarados Dragonite Vaporeon Jolteon Flareon Golem
  { id: 'johto', word: 'poolJohto', species: [157, 160, 154, 181, 196, 197, 212, 214] },// Typhlosion Feraligatr Meganium Ampharos Espeon Umbreon Scizor Heracross
  { id: 'johto2', word: 'poolJohto2', species: [248, 208, 227, 230, 242, 229, 199, 186] },// Tyranitar Steelix Skarmory Kingdra Blissey Houndoom Slowking Politoed
  { id: 'hoenn', word: 'poolHoenn', species: [257, 260, 254, 282, 373, 376, 359, 310] },// Blaziken Swampert Sceptile Gardevoir Salamence Metagross Absol Manectric
  { id: 'sinnoh', word: 'poolSinnoh', species: [392, 395, 389, 448, 445, 468, 405, 461] },// Infernape Empoleon Torterra Lucario Garchomp Togekiss Luxray Weavile
]);

/* the boosts and heals a set may carry as its fourth move (by the ROM's move name) */
const UTILITY = ['Swords Dance', 'Dragon Dance', 'Calm Mind', 'Nasty Plot', 'Bulk Up', 'Recover', 'Roost', 'Soft-Boiled', 'Slack Off', 'Milk Drink',
  'Synthesis', 'Moonlight', 'Morning Sun', 'Wish'];
/* the grid kinds of a damaging move that are a plain hit, or close enough for a first squad (versus_sets keeps the rest out) */
const PLAIN_GK = new Set([undefined, null, 'multihit', 'triplekick', 'uturn']);
/* hits that only work in a set-up a first squad will not have (Dream Eater needs a sleeping foe, Last Resort every other move used first, Snore
 * and Uproar ...), or that weaken the user each time it lands (Overheat, Superpower ...): strong once, a trap for a new player */
const TRAPS = ['Dream Eater', 'Last Resort', 'Snore', 'Uproar', 'Belch', 'Synchronoise', 'Overheat', 'Leaf Storm', 'Draco Meteor', 'Psycho Boost',
  'Fleur Cannon', 'Superpower', 'Burn Up', 'Spit Up', 'Natural Gift', 'Fling', 'Hidden Power'];

function metaOf(pack, id) { try { return moveMeta(pack, id); } catch (_e) { return null; } }

export function autoMoves(pack, species) {
  const sp = pack.species[species];
  if (!sp) return [];
  const types = [...new Set(sp.types)];
  const bs = sp.baseStats || { atk: 1, spa: 1 };
  const legal = [...legalMoves(pack, species)].sort((a, b) => a - b);
  const hits = [], utils = [];
  for (const id of legal) {
    const mv = pack.moves[id], m = metaOf(pack, id);
    if (!mv || !m) continue;
    if (m.kind === 'damage' && PLAIN_GK.has(m.gk) && !TRAPS.includes(mv.name) && mv.power >= 50 && mv.accuracy >= 70 && !m.drain && !m.recoil) {
      const stab = types.includes(mv.type) ? 1.5 : 1;
      const stat = mv.category === 0 ? bs.atk : bs.spa;
      const hitsN = m.hits ? (m.hits[0] + m.hits[1]) / 2 : 1;
      hits.push({ id, type: mv.type, stab: stab > 1, score: mv.power * hitsN * Math.min(100, mv.accuracy) * stab * stat });
    } else if (m.kind === 'selfStat' && UTILITY.includes(mv.name)) {
      const order = UTILITY.indexOf(mv.name);
      // a boost that fits how it attacks: a physical attacker keeps Swords / Dragon Dance / Bulk Up, a special one Calm Mind / Nasty Plot
      const phys = bs.atk >= bs.spa, fits = ['Swords Dance', 'Dragon Dance', 'Bulk Up'].includes(mv.name) ? phys : ['Calm Mind', 'Nasty Plot'].includes(mv.name) ? !phys : true;
      if (fits) utils.push({ id, order });
    }
  }
  hits.sort((a, b) => b.score - a.score || a.id - b.id);
  utils.sort((a, b) => a.order - b.order || a.id - b.id);
  const out = [], seenT = new Set();
  const take = (h) => { if (h && !out.includes(h.id) && out.length < 4) { out.push(h.id); seenT.add(h.type); } };
  for (const t of types) take(hits.find((h) => h.type === t && h.stab));               // the best hit of each of its own types
  for (const h of hits) { if (out.length >= 3) break; if (!seenT.has(h.type)) take(h); }  // coverage: a hit of a type it has none of yet
  if (utils.length) take({ id: utils[0].id, type: -1 });
  for (const h of hits) { if (out.length >= 4) break; if (!seenT.has(h.type)) take(h); }
  for (const h of hits) { if (out.length >= 4) break; take(h); }
  return out;
}

const monsOf = (pack, list) => list.filter((s) => pack.species[s]).map((s) => ({ species: s, moves: autoMoves(pack, s) })).filter((m) => m.moves.length);

export function rentalPages(pack) {
  return RENTAL_SETS.map((s) => ({ kind: 'rental', id: s.id, name: word(s.word), mons: monsOf(pack, s.species) })).filter((p) => p.mons.length);
}
export function poolPages(pack) {
  return POOL.map((s) => ({ kind: 'pool', id: s.id, name: word(s.word), mons: monsOf(pack, s.species) })).filter((p) => p.mons.length);
}

/** AUTO: keep the species picked so far; fill to 4 from the pool, each time the member that adds the most types the set does not have yet
 *  (ties: the pool's order), so a first set covers many types. */
export function autoFill(pack, picked) {
  const out = picked.filter((s) => pack.species[s]).slice(0, VS_MAX);
  const all = POOL.flatMap((p) => p.species).filter((s) => pack.species[s]);
  while (out.length < VS_MAX) {
    const have = new Set(out.flatMap((s) => pack.species[s].types));
    let best = null, bestN = -1;
    for (const s of all) {
      if (out.includes(s)) continue;
      const n = [...new Set(pack.species[s].types)].filter((t) => !have.has(t)).length;
      if (n > bestN) { best = s; bestN = n; }
    }
    if (best === null) break;
    out.push(best);
  }
  return out;
}
