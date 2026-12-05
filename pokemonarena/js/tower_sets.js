// pokemonarena/js/tower_sets.js -- THE TOWER'S SETS: ready-made teams a climb can start with, besides a random team and the player's own (tower_hub.js NEW RUN, the TEAM list).
//
// A SET IS AN ORDINARY ARENA TEAM: profile-style mons (species, heldItem, level, nature, abilitySlot, gender, shiny, friendship, ev, iv, moves [{ id, ppUps }], nickname), the records teamcode.js encodes into a
// team card and the Team Builder keeps; matchctl.js teamFromMons turns them into battle records. Two kinds:
//
//  * 'rom' -- A GYM LEADER'S, AN ELITE FOUR MEMBER'S OR A CHAMPION'S PARTY AS THE GAME HAS IT, read from the ROM's trainer table when it is asked for (trainer_figures.js TRAINER_TABLE: class +28, name +31,
//    party pointer +8, party size +43; a member is 40 bytes: EV pointer +4, IVs +8 (5 bits a stat), moves +12, species +20, item +22, ability +26, level +28, nature +31 low 5 bits, shiny bit 7). Only the
//    trainer's INDEX in that table is written here (GYM_SETS); the name, the class, the Pokemon and everything about them come from the ROM, and the class is checked to be a Leader, Elite Four or Champion.
//    What the Arena cannot run is left out -- a Pokemon its engine cannot play, a second Pokemon of one Pokedex number, a move that is not legal or not supported, an item the engine does not know -- and
//    the set's text says what was left out and how much. A Pokemon the ROM gives no moves gets the moves the games give such a trainer Pokemon: the last four it learns by level up at its level.
//  * 'famous' -- teams from the series' games, written here by NAME (species, items, abilities, natures, moves) and resolved to this ROM's ids when asked for. The species are the trainer's team in
//    that game (written from knowledge of the games, not checked against a source); the moves, items, natures and EVs are the Arena's choice, and the set's text says so. tools/pokemonarena_tower_test.mjs (group V) checks every one is legal and nothing is left out.
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: table offsets, trainer indexes and the series' names only. The ROM bytes reach this module through tower_rom.js (tower_screen.js hands it the bytes the hub draws from); the
// pack through usePack (tower_session.js: summarizeTower and createTowerSession). Without a ROM only the famous sets are listed. Pure ES module: no DOM, no clock, no storage.
//
//   SET_ID_RE                         what a set id looks like (tower.js parseRun checks a run's `team.set` against it)
//   useRom(rom) / usePack(pack)       the bytes and the pack the sets are read with (the last given; a ROM of another length than the pack's is not used)
//   setList(pack, { rom })            -> [{ id, name, who, tag, kind, cls, species[], shiny[], names[], size, text, lines[2], formats[] }]  every set this ROM and pack make, in list order (remembered per ROM and pack)
//   setMons(pack, id, { rom })        -> { id, name, kind, mons[], text, left } | null   one set as profile-style mons
//   setTeam(pack, id, { rom })        -> { name, recs, meta, set: id } | null           one set as tower.js newRun takes a team

import { TRAINER_TABLE, CLASS_TABLE } from './trainer_figures.js';
import { decodeText } from './charset.js';
import { resolveRuleset, legalMoves, engineSupports, engineExcludedSpecies } from './rules.js';
import { ROM_STAT_ORDER } from './stats.js';
import { validateDecodedTeam } from './teamcode.js';
import { teamFromMons } from './matchctl.js';
import { CONFIG } from './tower_config.js';
import { useRom, romBytes } from './tower_rom.js';

export const SET_ID_RE = /^[a-z0-9-]{1,24}$/;

/** The ROM trainer-table indexes of the 'rom' sets, in list order: the eight Johto leaders, the eight Kanto leaders, the Elite Four, the two champions. Ids, never names: the names are the ROM's. */
export const GYM_SETS = Object.freeze([891, 892, 893, 894, 895, 896, 897, 898, 543, 544, 302, 303, 305, 304, 306, 282, 376, 204, 380, 382, 877, 878]);
const GYM_CLASSES = Object.freeze(['Leader', 'Elite Four', 'Champion']);
const PARTY = Object.freeze({ ptrAt: 8, sizeAt: 43, stride: 40, evPtr: 4, ivs: 8, moves: 12, species: 20, item: 22, ability: 26, level: 28, nature: 31 });

// The famous teams. `team`: the trainer's Pokemon in that game, in its order. Each mon: [species, item, ability, nature, [four moves], EVs as { stat: n }].
const EV = (o) => ({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...o });
const SPA = EV({ hp: 4, spa: 252, spe: 252 }), ATK = EV({ hp: 4, atk: 252, spe: 252 }), BULK = EV({ hp: 252, def: 128, spd: 128 }), MIX = EV({ atk: 128, spa: 128, spe: 252 });
export const FAMOUS_SETS = Object.freeze([
  { id: 'red-gs', name: 'Red (G/S)', game: 'GOLD/SILVER', text: 'Red on Mt. Silver in Gold/Silver.', team: [
    ['Pikachu', 'Light Ball', 'Static', 'Timid', ['Thunderbolt', 'Quick Attack', 'Iron Tail', 'Thunder Wave'], SPA],
    ['Espeon', 'Twisted Spoon', 'Synchronize', 'Timid', ['Psychic', 'Shadow Ball', 'Morning Sun', 'Reflect'], SPA],
    ['Snorlax', 'Leftovers', 'Thick Fat', 'Adamant', ['Body Slam', 'Rest', 'Sleep Talk', 'Earthquake'], EV({ hp: 252, atk: 252, spd: 4 })],
    ['Venusaur', 'Miracle Seed', 'Overgrow', 'Modest', ['Sludge Bomb', 'Giga Drain', 'Sleep Powder', 'Synthesis'], EV({ hp: 252, spa: 252, spd: 4 })],
    ['Charizard', 'Charcoal', 'Blaze', 'Hasty', ['Flamethrower', 'Air Slash', 'Earthquake', 'Dragon Claw'], MIX],
    ['Blastoise', 'Mystic Water', 'Torrent', 'Modest', ['Surf', 'Ice Beam', 'Rapid Spin', 'Rest'], EV({ hp: 252, spa: 252, spd: 4 })],
  ] },
  { id: 'cynthia-dp', name: 'Cynthia (D/P)', game: 'DIAMOND/PEARL', text: 'Cynthia, Champion in Diamond/Pearl.', team: [
    ['Spiritomb', 'Leftovers', 'Pressure', 'Calm', ['Shadow Ball', 'Dark Pulse', 'Will-O-Wisp', 'Pain Split'], BULK],
    ['Roserade', 'Miracle Seed', 'Natural Cure', 'Timid', ['Energy Ball', 'Sludge Bomb', 'Shadow Ball', 'Extrasensory'], SPA],
    ['Gastrodon', 'Sitrus Berry', 'Storm Drain', 'Modest', ['Muddy Water', 'Earth Power', 'Sludge Bomb', 'Recover'], EV({ hp: 252, spa: 252, spd: 4 })],
    ['Lucario', 'Life Orb', 'Inner Focus', 'Timid', ['Aura Sphere', 'Dragon Pulse', 'Psychic', 'Flash Cannon'], SPA],
    ['Milotic', 'Mystic Water', 'Marvel Scale', 'Bold', ['Surf', 'Ice Beam', 'Mirror Coat', 'Recover'], EV({ hp: 252, def: 252, spa: 4 })],
    ['Garchomp', 'Dragon Fang', 'Rough Skin', 'Jolly', ['Dragon Claw', 'Earthquake', 'Stone Edge', 'Swords Dance'], ATK],
  ] },
  { id: 'giovanni-rb', name: 'Giovanni (R/B)', game: 'RED/BLUE', text: "Giovanni's gym team in Red/Blue.", team: [
    ['Rhyhorn', 'Eviolite', 'Rock Head', 'Adamant', ['Earthquake', 'Rock Slide', 'Megahorn', 'Stomp'], EV({ hp: 252, atk: 252, def: 4 })],
    ['Dugtrio', 'Soft Sand', 'Arena Trap', 'Jolly', ['Earthquake', 'Slash', 'Rock Slide', 'Sucker Punch'], ATK],
    ['Nidoqueen', 'Poison Barb', 'Sheer Force', 'Modest', ['Earth Power', 'Sludge Bomb', 'Ice Beam', 'Body Slam'], EV({ hp: 252, spa: 252, spd: 4 })],
    ['Nidoking', 'Life Orb', 'Sheer Force', 'Naive', ['Earthquake', 'Poison Jab', 'Thunderbolt', 'Ice Beam'], MIX],
    ['Rhydon', 'Leftovers', 'Lightning Rod', 'Adamant', ['Earthquake', 'Rock Slide', 'Megahorn', 'Stone Edge'], EV({ hp: 252, atk: 252, def: 4 })],
  ] },
  { id: 'bruno-gs', name: 'Bruno (G/S)', game: 'GOLD/SILVER', text: 'Bruno, Elite Four in Gold/Silver.', team: [
    ['Hitmontop', 'Muscle Band', 'Intimidate', 'Adamant', ['Close Combat', 'Rapid Spin', 'Sucker Punch', 'Stone Edge'], EV({ hp: 252, atk: 252, def: 4 })],
    ['Hitmonlee', 'Life Orb', 'Reckless', 'Jolly', ['High Jump Kick', 'Knock Off', 'Stone Edge', 'Fake Out'], ATK],
    ['Hitmonchan', 'Leftovers', 'Iron Fist', 'Adamant', ['Drain Punch', 'Mach Punch', 'Ice Punch', 'Thunder Punch'], EV({ hp: 252, atk: 252, def: 4 })],
    ['Onix', 'Eviolite', 'Sturdy', 'Impish', ['Stone Edge', 'Earthquake', 'Stealth Rock', 'Iron Tail'], EV({ hp: 252, def: 252, atk: 4 })],
    ['Machamp', 'Black Belt', 'No Guard', 'Adamant', ['Dynamic Punch', 'Knock Off', 'Stone Edge', 'Bullet Punch'], EV({ hp: 252, atk: 252, spd: 4 })],
  ] },
  { id: 'karen-gs', name: 'Karen (G/S)', game: 'GOLD/SILVER', text: 'Karen, Elite Four in Gold/Silver.', team: [
    ['Umbreon', 'Leftovers', 'Synchronize', 'Calm', ['Foul Play', 'Moonlight', 'Toxic', 'Protect'], BULK],
    ['Vileplume', 'Black Sludge', 'Chlorophyll', 'Modest', ['Sludge Bomb', 'Giga Drain', 'Sleep Powder', 'Moonblast'], EV({ hp: 252, spa: 252, spd: 4 })],
    ['Gengar', 'Spell Tag', 'Cursed Body', 'Timid', ['Shadow Ball', 'Sludge Bomb', 'Focus Blast', 'Thunderbolt'], SPA],
    ['Murkrow', 'Eviolite', 'Super Luck', 'Jolly', ['Brave Bird', 'Sucker Punch', 'Pursuit', 'Roost'], ATK],
    ['Houndoom', 'Charcoal', 'Flash Fire', 'Timid', ['Flamethrower', 'Dark Pulse', 'Sludge Bomb', 'Nasty Plot'], SPA],
  ] },
  { id: 'drake-rs', name: 'Drake (R/S)', game: 'RUBY/SAPPHIRE', text: 'Drake, Elite Four in Ruby/Sapphire.', team: [
    ['Shelgon', 'Eviolite', 'Rock Head', 'Adamant', ['Dragon Claw', 'Protect', 'Rock Tomb', 'Zen Headbutt'], EV({ hp: 252, atk: 252, def: 4 })],
    ['Altaria', 'Leftovers', 'Natural Cure', 'Adamant', ['Dragon Dance', 'Earthquake', 'Fly', 'Dragon Breath'], ATK],
    ['Kingdra', 'Mystic Water', 'Swift Swim', 'Modest', ['Surf', 'Dragon Pulse', 'Ice Beam', 'Rain Dance'], SPA],
    ['Flygon', 'Soft Sand', 'Levitate', 'Jolly', ['Earthquake', 'Dragon Claw', 'Crunch', 'Fire Blast'], ATK],
    ['Salamence', 'Dragon Fang', 'Intimidate', 'Naive', ['Dragon Claw', 'Flamethrower', 'Crunch', 'Earthquake'], MIX],
  ] },
]);
const FAMOUS_WORDS = "Moves and items: the Arena's.";          // (and the natures, EVs and abilities: the species and their order are that game's; nothing else is claimed)

/* ------------------------------------------------------------------------------------------ the ROM and the pack */
let packRef = null;
export { useRom };          // (tower_rom.js keeps the bytes: tower_screen.js hands them in without loading this module)
/** The pack the sets are resolved with when a caller has none to hand (tower_session.js teamSnapshot). */
export function usePack(pack) { if (pack && Array.isArray(pack.species)) packRef = pack; }
export const lastPack = () => packRef;
const romFor = (pack, rom) => { const r = rom || romBytes(); return r && r.length > TRAINER_TABLE.offset + TRAINER_TABLE.stride * TRAINER_TABLE.count && (!pack.rom || !pack.rom.length || pack.rom.length === r.length) ? r : null; };

/* ------------------------------------------------------------------------------------------ reading the ROM */
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const romText = (b, o, n) => { const out = []; for (let i = 0; i < n && b[o + i] !== 0xff; i++) out.push(b[o + i]); return decodeText(Uint8Array.from(out)).trim(); };
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
const className = (b, c) => (c < CLASS_TABLE.count ? romText(b, CLASS_TABLE.offset + c * CLASS_TABLE.stride, 13) : '');
const tableOk = (b) => className(b, 38) === 'Champion' && className(b, 31) === 'Elite Four';          // (the same recognition trainer_figures.js uses: another ROM gives no 'rom' sets, not wrong ones)

/* ------------------------------------------------------------------------------------------ making the mons */
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
function ctxOf(pack) {
  const R = resolveRuleset(CONFIG.ruleset), sup = engineSupports(pack);
  const excluded = new Set(engineExcludedSpecies(pack, R).map((e) => e.id));
  return { R, sup, excluded };
}
const genderFor = (sp) => (sp.genderRatio === 255 ? '-' : sp.genderRatio === 254 ? 'F' : 'M');          // (a species of both genders is shown male: the ROM's party does not say, the game decides it from the trainer)
const playable = (pack, C, id) => !!pack.species[id] && pack.species[id].legal && pack.roster.includes(id) && !C.excluded.has(id) && !C.R.banned.species.includes(id);
const abilityOk = (pack, C, sp, slot) => C.R.ability.slots.includes(slot) && sp.abilities[slot] !== 0 && C.sup.abilities.has(sp.abilities[slot]);
/** The moves a trainer Pokemon the ROM gives no moves has in the games: every level-up move it has learned by its level, the last four kept. */
function levelUpMoves(sp, level) {
  const out = [];
  for (const [mv, lv] of sp.levelUp) { if (lv > level || out.includes(mv)) continue; out.push(mv); if (out.length > 4) out.shift(); }
  return out;
}

/** A gym set from the ROM: { name, cls, mons, left } or null (not a gym trainer on this ROM, or nothing of the party can be played). */
function readGym(pack, C, rom, tid) {
  const T = TRAINER_TABLE, o = T.offset + tid * T.stride;
  if (!Number.isInteger(tid) || tid < 1 || tid >= T.count) return null;
  const cls = className(rom, rom[o + T.classAt]), who = romText(rom, o + T.nameAt, 12);
  if (!GYM_CLASSES.includes(cls) || !who) return null;
  const n = rom[o + PARTY.sizeAt], at = ptrOf(rom, o + PARTY.ptrAt);
  if (n < 1 || n > 6 || at < 0 || at + n * PARTY.stride > rom.length) return null;
  const left = { mons: [], moves: 0, items: 0, abilities: 0, natures: 0, filled: 0 }, mons = [], dex = new Set();
  for (let i = 0; i < n; i++) {
    const m = at + i * PARTY.stride, sid = u16(rom, m + PARTY.species);
    const nm = pack.species[sid] && pack.species[sid].name ? pack.species[sid].name : '#' + sid;
    if (!playable(pack, C, sid)) { left.mons.push(nm); continue; }
    if (dex.has(pack.species[sid].natDex)) { left.mons.push('a second ' + nm); continue; }          // (the species clause: one Pokemon of a Pokedex number)
    const sp = pack.species[sid], level = Math.max(1, Math.min(100, rom[m + PARTY.level]));
    dex.add(sp.natDex);
    const legal = new Set(legalMoves(pack, sid, level, C.R)), ok = (id) => legal.has(id) && C.sup.moves.has(id);
    let raw = [0, 1, 2, 3].map((k) => u16(rom, m + PARTY.moves + 2 * k)).filter(Boolean);
    if (!raw.length) { raw = levelUpMoves(sp, level); left.filled++; }
    const moves = [];
    for (const id of raw) if (ok(id) && !moves.includes(id)) moves.push(id); else left.moves++;
    if (!moves.length) { const lu = levelUpMoves(sp, level).filter(ok); if (lu.length) moves.push(...lu); else { left.mons.push(sp.name); dex.delete(sp.natDex); continue; } }
    let item = u16(rom, m + PARTY.item);
    if (item && !(C.sup.items.has(item) && !C.R.banned.items.includes(item))) { item = 0; left.items++; }
    const abId = u16(rom, m + PARTY.ability);
    let slot = abId ? sp.abilities.indexOf(abId) : 0;
    if (slot < 0 || !abilityOk(pack, C, sp, slot)) { slot = [0, 1, 2].find((s) => abilityOk(pack, C, sp, s)); left.abilities++; }
    if (slot === undefined) { left.mons.push(sp.name); dex.delete(sp.natDex); continue; }
    let nature = rom[m + PARTY.nature] & 31;
    if (nature > 24) { nature = 0; left.natures++; }
    const ev = {}, iv = {}, evAt = ptrOf(rom, m + PARTY.evPtr), ivw = u32(rom, m + PARTY.ivs);
    ROM_STAT_ORDER.forEach((k, j) => { ev[k] = evAt >= 0 ? rom[evAt + j] : 0; iv[k] = (ivw >>> (5 * j)) & 31; });
    mons.push({ species: sid, nickname: '', level, nature, abilitySlot: slot, heldItem: item, moves: moves.map((id) => ({ id, ppUps: 0 })), ev, iv, gender: genderFor(sp), shiny: (rom[m + PARTY.nature] & 0x80) !== 0, friendship: 70 });
  }
  if (!mons.length) return null;
  return { name: (cls + ' ' + who).slice(0, 16), who, tag: cls.toUpperCase(), cls, mons, left };
}
/** What a gym set's two lines say: the game's own Pokemon, moves and items, and everything that was left out of them. */
function gymLines(left) {
  const out = [];
  if (left.mons.length) out.push(...left.mons);
  if (left.moves) out.push(plural(left.moves, 'move', 'moves'));
  if (left.items) out.push(plural(left.items, 'item', 'items'));
  const also = [];
  if (left.abilities) also.push(plural(left.abilities, 'ability', 'abilities') + ' changed');
  if (left.natures) also.push(plural(left.natures, 'nature', 'natures') + ' changed');
  if (left.filled) also.push('level-up moves: ' + left.filled);          // (Pokemon the party gives no moves: they have the last four they learn by level up, as such a trainer Pokemon has in the games)
  const tail = also.length ? ' ' + also.join(', ').replace(/^./, (c) => c.toUpperCase()) + '.' : '';
  return ["The game's own Pokemon, moves, items.", (out.length ? 'Left out: ' + out.join(', ') + '.' : 'Nothing left out.') + tail];          // (what is claimed: the species, their moves and their items; a mixed gender is shown male and friendship is 70, which the ROM's party does not say)
}

/** A famous set by name: { name, mons, left } (left counts what this pack could not resolve or run: the tests require none). */
function readFamous(pack, C, f) {
  const left = { mons: [], moves: 0, items: 0, abilities: 0, natures: 0, filled: 0 }, mons = [], dex = new Set();
  const byName = (list, n) => { for (let i = 0; i < list.length; i++) if (list[i] && list[i].name === n) return i; return -1; };
  for (const [spName, itName, abName, natName, mvNames, evs] of f.team) {
    const sid = pack.species.findIndex((s, i) => s && s.legal && s.name === spName && pack.roster.includes(i));
    if (sid < 0 || !playable(pack, C, sid) || dex.has(pack.species[sid].natDex)) { left.mons.push(spName); continue; }
    const sp = pack.species[sid], level = 100;
    dex.add(sp.natDex);
    const legal = new Set(legalMoves(pack, sid, level, C.R)), moves = [];
    for (const n of mvNames) { const id = byName(pack.moves, n); if (id > 0 && legal.has(id) && C.sup.moves.has(id) && !moves.includes(id)) moves.push(id); else left.moves++; }
    if (!moves.length) { left.mons.push(spName); dex.delete(sp.natDex); continue; }
    let item = byName(pack.items, itName);
    if (item <= 0 || !C.sup.items.has(item) || C.R.banned.items.includes(item)) { item = 0; left.items++; }
    const abId = byName(pack.abilities, abName);
    let slot = abId > 0 ? sp.abilities.indexOf(abId) : -1;
    if (slot < 0 || !abilityOk(pack, C, sp, slot)) { slot = [0, 1, 2].find((s) => abilityOk(pack, C, sp, s)); left.abilities++; }
    if (slot === undefined) { left.mons.push(spName); dex.delete(sp.natDex); continue; }
    let nature = (pack.natures || []).findIndex((x) => x && x.name === natName);
    if (nature < 0 || nature > 24) { nature = 0; left.natures++; }
    const iv = {}; for (const k of ROM_STAT_ORDER) iv[k] = 31;
    mons.push({ species: sid, nickname: '', level, nature, abilitySlot: slot, heldItem: item, moves: moves.map((id) => ({ id, ppUps: 0 })), ev: { ...evs }, iv, gender: genderFor(sp), shiny: false, friendship: 70 });
  }
  if (!mons.length) return null;
  return { name: f.name, who: f.name.replace(/ \([^)]*\)$/, ''), tag: f.game, mons, left };
}
const nothingLeft = (l) => !l.mons.length && !l.moves && !l.items && !l.abilities && !l.natures && !l.filled;

/* ------------------------------------------------------------------------------------------ the list */
const cache = new WeakMap();          // rom (or the famous-only key) -> WeakMap(pack -> [set])
const NO_ROM = {};
function build(pack, rom) {
  const C = ctxOf(pack), out = [];
  const add = (id, kind, s, lines, cls) => {
    if (!s) return;
    const v = validateDecodedTeam({ ruleset: CONFIG.ruleset, mons: s.mons }, pack);
    if (!v.ok) return;          // (not offered: a set is only ever a legal team)
    out.push(Object.freeze({ id, kind, name: s.name, who: s.who, tag: s.tag, cls, mons: s.mons, left: s.left, lines, text: lines.join(' '), size: s.mons.length, formats: s.mons.length < 3 ? ['6v6'] : CONFIG.formats.slice() }));
  };
  if (rom && tableOk(rom)) for (const tid of GYM_SETS) { const s = readGym(pack, C, rom, tid); if (s) add('rom-' + tid, 'rom', s, gymLines(s.left), s.cls); }
  for (const f of FAMOUS_SETS) { const s = readFamous(pack, C, f); if (s) add(f.id, 'famous', s, [f.text, nothingLeft(s.left) ? FAMOUS_WORDS : 'Not all of it can be played here.'], null); }
  return out;
}
function allSets(pack, o = {}) {
  if (!pack || !Array.isArray(pack.species)) return [];
  const rom = romFor(pack, o.rom), key = rom || NO_ROM;
  let byPack = cache.get(key); if (!byPack) { byPack = new WeakMap(); cache.set(key, byPack); }
  let list = byPack.get(pack);
  if (!list) { try { list = build(pack, rom); } catch (_e) { list = []; } byPack.set(pack, list); }
  return list;
}
/** Every set, for a list: { id, name, kind, cls, species[], shiny[], size, text, lines (the text as the message box's two lines), formats[] }. */
export function setList(pack, o = {}) {
  return allSets(pack, o).map((s) => ({ id: s.id, name: s.name, who: s.who, tag: s.tag, kind: s.kind, cls: s.cls, species: s.mons.map((m) => m.species), shiny: s.mons.map((m) => m.shiny), names: s.mons.map((m) => (pack.species[m.species] && pack.species[m.species].name) || '?'), size: s.size, text: s.text, lines: s.lines.slice(), formats: s.formats.slice() }));
}
/** One set as profile-style mons (a deep copy), or null. */
export function setMons(pack, id, o = {}) {
  const s = allSets(pack, o).find((x) => x.id === id);
  return s ? JSON.parse(JSON.stringify({ id: s.id, name: s.name, kind: s.kind, mons: s.mons, text: s.text, left: s.left })) : null;
}
/** One set as the team a run starts with: { name, recs, meta, set }, or null. */
export function setTeam(pack, id, o = {}) {
  const s = setMons(pack, id, o);
  if (!s) return null;
  const r = teamFromMons(s.mons, CONFIG.ruleset);
  return { name: s.name, recs: r.recs, meta: r.meta, set: s.id };
}
