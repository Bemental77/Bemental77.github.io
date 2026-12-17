// pokemonTactics/js/rom_frlg.js -- THE SECOND ROM: Pokemon Ultra Violet (a FireRed US 1.0 hack, header ULTRA VIOLET / PUVV / maker 01, 16 MiB),
// read through FireRed's own record layouts, handed to the game in the SAME shapes the SoulGold side uses (the Arena's pack, trainers_rom.js'
// Trainer, battle_ui.js' icon / sprite calls). One zone = one ROM: a zone built on this ROM uses this ROM's species numbering throughout (FireRed's
// internal order: 1-251 national, 277-411 the Hoenn Pokemon, 252 the hack's own WHITE HAND), never SoulGold's.
//
//   identifyUv(bytes) -> { ok, reasons }              length + header (title, game code, maker) against music_map.js ROM_PROFILES.ultraviolet
//   verifyUv(bytes, hasher?) -> Promise<sha256>       identifyUv + SHA-256; throws romfetch.js RomLoadError ('length' | 'format' | 'hash')
//   loadUvRom({ url?, fetchImpl?, onProgress?, cache? }) -> Promise<{ bytes, sha256, cached }>   fetched like the SoulGold ROM (romfetch.js fetchRom),
//                                                     the same URL base (window.ASSET_BASE), verified before it is used; a copy is kept in the
//                                                     browser's Cache Storage under this game's own name (CACHE_NAME), never the Arena's
//   uvUrl(scope?)                                     the ROM's URL: romfetch.js romUrl() with the SoulGold file name swapped for music_map.js' UV file
//   loadFrlgPack(uv, sgPack) -> pack                  the Arena pack shape, every array index THIS ROM's id (see "THE PACK" below)
//   readFrlgTrainer(uv, pack, tid) -> Trainer | null   trainers_rom.js' Trainer shape, from FireRed's 40-byte trainer record and its party
//   frlgTrainerLines(uv, tid, script, introAt, rivalName) -> { intro, defeat }   FireRed's trainerbattle command (opponent +2, pointers +6 / +10)
//   createFrlgUi(uv, sgUi, pack) -> ui                 the SoulGold battle UI (windows, font, bars: the site's chrome) with drawIcon / sprite drawing
//                                                     THIS ROM's party icons and front / back pictures for this ROM's species ids
//   sgSpeciesOf(pack, id) -> SoulGold species id | 0   the SoulGold species with the same national dex number (the cries are SoulGold's sound)
//
// THE PACK (loadFrlgPack). Species, their stats, types, abilities, learnsets, evolutions, TM / HM lists, EXP tables and every move's power, type,
// accuracy, PP and priority are THIS ROM's. The battle engine is the Arena's (engine.js, unchanged), which knows moves, abilities and items by the
// SoulGold pack's names and numbers, so three bridges are made, each checked by tools/pokemonTactics_uv_test.mjs:
//   * moves 1-354 have the SAME ids in both ROMs (names compared: 350 identical, 4 renamed: VICEGRIP / HI JUMP KICK / FAINT ATTACK / SMELLINGSALT);
//     a move record is SoulGold's (its effect, flags, target and secondary effects: what the engine runs) with this ROM's power, type, accuracy, PP,
//     priority and secondary chance, and the Generation III rule for its category (a damaging move is physical or special by its TYPE, as in
//     FireRed); `name` stays SoulGold's (the engine's key), `label` is this ROM's name, the one drawn;
//   * types: this ROM's type t is SoulGold's t + 1 (SoulGold has "None" at 0; both have "???" between Steel and Fire); the type chart is THIS ROM's
//     (gTypeEffectiveness triplets), so Steel still resists Ghost and Dark as it does in FireRed;
//   * abilities and held items by name (SoulGold's ids), CACOPHONY (no SoulGold counterpart) as no ability.
// Species names: `label` is this ROM's (drawn), `name` the SoulGold name of the same national dex number when there is one (the engine's
// species-item checks read it), else this ROM's.
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets, strides, field positions, and the music_map.js pin (length, SHA-256). Pure ES module apart from
// loadUvRom (fetch + Cache Storage when they exist): no DOM, no clock.

import { decodeText } from '../../pokemonarena/js/charset.js';
import { decompressAny, readPalette, paletteToRGBA, tilesToBitmap } from '../../pokemonarena/js/gfxcodec.js';
import { ROM_PROFILES } from '../../pokemonarena/js/music_map.js';
import { sha256HexFast } from '../../pokemonarena/js/rom.js';
import { RomLoadError, fetchRom, romUrl } from '../../pokemonarena/js/romfetch.js';

export const UV_PIN = ROM_PROFILES.ultraviolet;           // { file, size, sha256, headerTitle, gameCode, ... }
export const UV_MAKER = '01';

/** FireRed US 1.0 table offsets as this ROM has them (two repointed by the hack: map groups, wild headers, overworld graphics + palettes). */
export const FRLG = Object.freeze({
  species: Object.freeze({ base: 0x254784, stride: 28, names: 0x245ee0, nameLen: 11, count: 412 }),
  natDex: 0x251fee,                       // u16 per species - 1
  levelUp: 0x25d7b4,                      // pointer per species
  evolutions: Object.freeze({ offset: 0x259754, stride: 40, per: 5 }),
  tmhm: Object.freeze({ offset: 0x252bc8, stride: 8, moves: 0x45a80c, count: 58 }),
  exp: Object.freeze({ offset: 0x253ae4, rows: 6, levels: 101 }),
  moves: Object.freeze({ data: 0x250c04, stride: 12, names: 0x247094, nameLen: 13, count: 355 }),
  pokedex: Object.freeze({ data: 0x44e850, stride: 0x24, weight: 14 }),   // [cx:weight] gPokedexEntries (pokefirered src/data/pokemon/pokedex_entry.h): u16 weight (hectograms) at +14, by national dex number
  types: Object.freeze({ names: 0x24f1a0, nameLen: 7, count: 18, chart: 0x24f050 }),
  abilities: Object.freeze({ names: 0x24fc40, nameLen: 13, count: 78 }),
  items: Object.freeze({ offset: 0x3db028, stride: 44, nameLen: 14, count: 375 }),
  trainers: Object.freeze({ offset: 0x23eac8, stride: 40, count: 743, classNames: 0x23e558, classLen: 13 }),
  frontPics: 0x2350ac, backPics: 0x23654c, palettes: 0x23730c, shinyPalettes: 0x2380cc,
  icons: 0x3d37a0, iconPalIndex: 0x3d3e80, iconPalettes: 0x3d4038,
});
/** FireRed's evolution methods (pokefirered include/constants/pokemon.h): 1 friendship, 2 day, 3 night, 4 level, 5 trade, 6 trade + item, 7 item,
 *  8-10 level + Atk vs Def, 11 / 12 level + personality (Silcoon / Cascoon), 13 level (Ninjask), 14 level + a free slot (Shedinja), 15 beauty. */
export const EVO_LEVEL_PLAIN = Object.freeze([4, 13]);
/** Generation III's split: these types are physical, the rest special (FireRed's IS_TYPE_PHYSICAL), as SoulGold type ids. */
const PHYSICAL_TYPES_SG = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9]);    // Normal, Fighting, Flying, Poison, Ground, Rock, Bug, Ghost, Steel

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
// [cx:weight] begin -- the ROM Pokedex weight of a national dex number (0 when the number is out of the table): the FE rescue rule compares weights (rescue.js)
const dexWeight = (b, natDex) => (natDex > 0 && natDex <= 386 ? u16(b, FRLG.pokedex.data + natDex * FRLG.pokedex.stride + FRLG.pokedex.weight) : 0);
// [cx:weight] end
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
const ascii = (b, o, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(b[o + i]); return s; };
/** A fixed-width ROM name field, decoded and trimmed. */
export function romName(b, o, n) { let e = o; while (e < o + n && b[e] !== 0xff) e++; return decodeText(b.subarray(o, e + 1)).trim(); }
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/* ---- identity, fetch, cache ---- */
export function identifyUv(b) {
  const reasons = [];
  if (!(b instanceof Uint8Array)) return { ok: false, reasons: ['not bytes'] };
  if (b.length !== UV_PIN.size) reasons.push('length ' + b.length + ' != ' + UV_PIN.size);
  if (b.length >= 0xc0) {
    const title = ascii(b, 0xa0, 12).replace(/\0+$/, ''), code = ascii(b, 0xac, 4), maker = ascii(b, 0xb0, 2);
    if (title !== UV_PIN.headerTitle) reasons.push('title ' + JSON.stringify(title));
    if (code !== UV_PIN.gameCode) reasons.push('game code ' + code);
    if (maker !== UV_MAKER) reasons.push('maker ' + maker);
  }
  return { ok: reasons.length === 0, reasons };
}
export async function verifyUv(bytes, hasher = sha256HexFast) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== UV_PIN.size) throw new RomLoadError('length', 'The Ultra Violet ROM is ' + (bytes ? bytes.length : 0) + ' bytes, not ' + UV_PIN.size + '.', { got: bytes ? bytes.length : 0 });
  const id = identifyUv(bytes);
  if (!id.ok) throw new RomLoadError('format', 'This is not the Ultra Violet ROM (' + id.reasons.join('; ') + ').', { reasons: id.reasons });
  const sha = await hasher(bytes);
  if (sha !== UV_PIN.sha256) throw new RomLoadError('hash', 'The Ultra Violet ROM is not the image this page expects (SHA-256 ' + String(sha).slice(0, 12) + '...).', { sha256: sha });
  return sha;
}
export function uvUrl(scope = globalThis) { return romUrl(scope).replace(/\/[^/]*$/, '/' + encodeURIComponent(UV_PIN.file)); }
export const CACHE_NAME = 'tactics-uv-v1';
const cacheKey = () => '/pokemonTactics/.cache/uv-' + UV_PIN.sha256;
async function readCache(caches) {
  try { const c = await caches.open(CACHE_NAME); const r = await c.match(cacheKey()); return r ? new Uint8Array(await r.arrayBuffer()) : null; } catch (_e) { return null; }
}
async function writeCache(caches, bytes) {
  try { const c = await caches.open(CACHE_NAME); await c.put(cacheKey(), new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } })); } catch (_e) { /* storage refused: next visit fetches again */ }
}
/** Fetch + verify the Ultra Violet ROM (from the cache when a verified copy is there). Throws RomLoadError. */
export async function loadUvRom({ url = uvUrl(), fetchImpl = globalThis.fetch, onProgress = null, cache = globalThis.caches || null, hasher = sha256HexFast } = {}) {
  if (cache) {
    const hit = await readCache(cache);
    if (hit) { try { const sha = await verifyUv(hit, hasher); return { bytes: hit, sha256: sha, cached: true }; } catch (_e) { try { const c = await cache.open(CACHE_NAME); await c.delete(cacheKey()); } catch (_e2) { /* ignore */ } } }
  }
  const bytes = await fetchRom({ url, fetchImpl, onProgress });
  const sha = await verifyUv(bytes, hasher);
  if (cache) await writeCache(cache, bytes);
  return { bytes, sha256: sha, cached: false };
}

/* ---- THE PACK ---- */
function readExp(uv) {
  const E = FRLG.exp, out = [];
  for (let r = 0; r < E.rows; r++) { const row = []; for (let L = 0; L < E.levels; L++) row.push(u32(uv, E.offset + (r * E.levels + L) * 4)); out.push(row); }
  return out;
}
function readTypeChart(uv, n) {
  const chart = Array.from({ length: n }, () => new Array(n).fill(0x1000));
  for (let o = FRLG.types.chart; o < FRLG.types.chart + 3 * 200; o += 3) {
    const a = uv[o], d = uv[o + 1], m = uv[o + 2];
    if (a === 0xff) break;
    if (a === 0xfe) continue;               // the Foresight marker (the triplets after it are Ghost's Normal / Fighting immunities)
    if (a + 1 >= n || d + 1 >= n) continue;
    chart[a + 1][d + 1] = m === 0 ? 0 : m === 5 ? 0x800 : m === 20 ? 0x2000 : 0x1000;
  }
  return chart;
}
function evolutionsOf(uv, id) {
  const E = FRLG.evolutions, out = [];
  for (let k = 0; k < E.per; k++) {
    const o = E.offset + id * E.stride + k * 8, method = u16(uv, o), param = u16(uv, o + 2), target = u16(uv, o + 4);
    if (!method || !target) continue;
    // the engine's plain level-up evolution is method 1 with no condition (progress.js evolutionAt, story.js preForm); FireRed's other methods keep
    // their FireRed number + 100 (never mistaken for a plain level-up) with the FireRed method as a condition
    if (EVO_LEVEL_PLAIN.includes(method)) out.push({ method: 1, param, target, conditions: [] });
    else out.push({ method: 100 + method, param, target, conditions: [['frlg', method]] });
  }
  return out;
}
function levelUpOf(uv, id) {
  const p = ptrOf(uv, FRLG.levelUp + 4 * id), out = [];
  if (p < 0) return out;
  for (let o = p; o < p + 200; o += 2) { const v = u16(uv, o); if (v === 0xffff) break; out.push([v & 0x1ff, v >> 9]); }
  return out;
}
function teachableOf(uv, id, tmMoves) {
  const o = FRLG.tmhm.offset + id * FRLG.tmhm.stride, out = [];
  for (let k = 0; k < FRLG.tmhm.count; k++) if (uv[o + (k >> 3)] & (1 << (k & 7))) out.push(tmMoves[k]);
  return out;
}
const packMemo = new WeakMap();
export function loadFrlgPack(uv, sgPack) {
  const hit = packMemo.get(uv);
  if (hit && hit.sg === sgPack) return hit.pack;
  const S = FRLG.species, nTypes = sgPack.types.length;
  const sgAbilityByName = new Map(), sgItemByName = new Map(), sgSpeciesByDex = new Map();
  for (const a of sgPack.abilities) if (a && a.name && !sgAbilityByName.has(norm(a.name))) sgAbilityByName.set(norm(a.name), a.id);
  for (const it of sgPack.items) if (it && it.name && !sgItemByName.has(norm(it.name))) sgItemByName.set(norm(it.name), it.id);
  for (const sp of sgPack.species) if (sp && sp.natDex && !sgSpeciesByDex.has(sp.natDex)) sgSpeciesByDex.set(sp.natDex, sp.id);
  const abilityIds = [0];
  for (let i = 1; i < FRLG.abilities.count; i++) abilityIds.push(sgAbilityByName.get(norm(romName(uv, FRLG.abilities.names + i * FRLG.abilities.nameLen, FRLG.abilities.nameLen))) || 0);
  const itemIds = [0];
  for (let i = 1; i < FRLG.items.count; i++) itemIds.push(sgItemByName.get(norm(romName(uv, FRLG.items.offset + i * FRLG.items.stride, FRLG.items.nameLen))) || 0);
  const item = (i) => itemIds[i] || 0;
  const tmMoves = []; for (let k = 0; k < FRLG.tmhm.count; k++) tmMoves.push(u16(uv, FRLG.tmhm.moves + 2 * k));
  // moves: SoulGold's record (the engine's mechanics) with this ROM's numbers
  const moves = sgPack.moves.map((m) => (m ? { ...m } : m));
  for (let id = 1; id < FRLG.moves.count; id++) {
    const o = FRLG.moves.data + id * FRLG.moves.stride, sg = sgPack.moves[id];
    if (!sg) continue;
    const type = uv[o + 2] + 1, power = uv[o + 1], chance = uv[o + 5];
    const category = sg.category === 2 || power === 0 ? 2 : PHYSICAL_TYPES_SG.includes(type) ? 0 : 1;
    const additional = (sg.additional || []).map((a) => ({ ...a }));
    if (chance > 0 && additional.length === 1 && additional[0].chance > 0) additional[0].chance = chance;
    moves[id] = { ...sg, label: romName(uv, FRLG.moves.names + id * FRLG.moves.nameLen, FRLG.moves.nameLen), type, power, accuracy: uv[o + 3], pp: uv[o + 4],
      priority: (uv[o + 7] << 24) >> 24, category, additional, rom: 'uv', effect3: uv[o] /* [cx:effect3] FireRed's own effect id (charge.js) */ };
  }
  // moves past this ROM's last (354) stay SoulGold's records only because the engine checks the whole table (engine_validate.js): no learnset, TM or
  // trainer of this ROM names one, so no unit of this zone ever knows one (the uv test checks it)
  const species = [], roster = [];
  for (let id = 0; id < S.count; id++) {
    const o = S.base + id * S.stride;
    const label = romName(uv, S.names + id * S.nameLen, S.nameLen);
    const stats = { hp: uv[o], atk: uv[o + 1], def: uv[o + 2], spe: uv[o + 3], spa: uv[o + 4], spd: uv[o + 5] };
    const bst = stats.hp + stats.atk + stats.def + stats.spe + stats.spa + stats.spd;
    if (id === 0 || !bst || !label || label === '?') { species.push(null); continue; }
    // the SoulGold species of the same national dex number, only where the two ROMs agree it is the same Pokemon (the first four letters of the name)
    const natDex = u16(uv, FRLG.natDex + 2 * (id - 1)), sg0 = sgSpeciesByDex.get(natDex) || 0;
    const sgId = sg0 && norm(sgPack.species[sg0].name).slice(0, 4) === norm(label).slice(0, 4) ? sg0 : 0;
    const evw = u16(uv, o + 10), evYield = {}; ['hp', 'atk', 'def', 'spe', 'spa', 'spd'].forEach((k, j) => { evYield[k] = (evw >> (2 * j)) & 3; });
    const a1 = abilityIds[uv[o + 22]] || 0, a2 = abilityIds[uv[o + 23]] || 0;
    species.push({
      id, legal: true, name: sgId && sgPack.species[sgId] ? sgPack.species[sgId].name : label, label, category: '', baseStats: stats, bst,
      types: [uv[o + 6] + 1, uv[o + 7] + 1], catchRate: uv[o + 8], expYield: uv[o + 9], evYield,
      heldItems: { common: item(u16(uv, o + 12)), rare: item(u16(uv, o + 14)) }, genderRatio: uv[o + 16], eggCycles: uv[o + 17], friendship: uv[o + 18],
      growthRate: uv[o + 19], eggGroups: [uv[o + 20], uv[o + 21]], abilities: [a1, a2 || a1, 0], innates: [0, 0, 0], cryId: sgId, natDex, sgSpecies: sgId,
      height: 0, weight: dexWeight(uv, natDex) /* [cx:weight] the ROM Pokedex weight (rescue.js) */, dexText: '', levelUp: levelUpOf(uv, id), teachable: teachableOf(uv, id, tmMoves), eggMoves: [], evolutions: evolutionsOf(uv, id), forms: [],
    });
    roster.push(id);
  }
  for (const sp of species) if (sp) sp.evolutions = sp.evolutions.filter((e) => species[e.target]);
  const exp = readExp(uv);
  while (exp.length < sgPack.exp.length) exp.push(sgPack.exp[exp.length].slice());
  const pack = {
    ...sgPack,
    rom: { ...sgPack.rom, length: uv.length, title: UV_PIN.headerTitle, gameCode: UV_PIN.gameCode, sha256: UV_PIN.sha256, verified: 'sha256' },
    zoneRom: 'uv', typeChart: readTypeChart(uv, nTypes), exp, species, roster, moves,
    machines: tmMoves.map((move, k) => ({ item: 0, kind: k < 50 ? 'TM' : 'HM', number: k < 50 ? k + 1 : k - 49, move })),
    counts: { ...sgPack.counts, species: roster.length },
    bridge: { abilityIds, itemIds },
  };
  packMemo.set(uv, { sg: sgPack, pack });
  return pack;
}
export const sgSpeciesOf = (pack, id) => (pack.species[id] && pack.species[id].sgSpecies) || 0;

/* ---- TRAINERS ---- */
const T = FRLG.trainers;
const okTid = (tid) => Number.isInteger(tid) && tid >= 1 && tid < T.count;
export function trainerClassName(uv, classId) { return romName(uv, T.classNames + classId * T.classLen, T.classLen); }
/** One FireRed trainer as trainers_rom.js' Trainer (the party flags byte: bit 0 custom moves (16-byte members, else 8), bit 1 a held item). IVs are
 *  FireRed's one byte for all six, 0-255 scaled to 0-31 (CreateMon's iv * 31 / 255); nature 0, ability slot 0, no EVs (FireRed draws those from a
 *  personality value made of the trainer's name: not modelled, a site choice). */
export function readFrlgTrainer(uv, pack, tid) {
  if (!uv || !pack || !okTid(tid)) return null;
  const o = T.offset + tid * T.stride, flags = uv[o], classId = uv[o + 1];
  const name = romName(uv, o + 4, 12);
  const n = uv[o + 32], at = ptrOf(uv, o + 36);
  if (!name || n < 1 || n > 6 || at < 0) return null;
  const size = (flags & 1) ? 16 : 8, party = [];
  for (let i = 0; i < n; i++) {
    const m = at + i * size, species = u16(uv, m + 4), level = uv[m + 2];
    if (!pack.species[species]) return null;
    const ivv = Math.floor((u16(uv, m) * 31) / 255), iv = {}, ev = {};
    for (const k of ['hp', 'atk', 'def', 'spe', 'spa', 'spd']) { iv[k] = ivv; ev[k] = 0; }
    const held = (flags & 2) ? u16(uv, m + 6) : 0, mo = (flags & 2) ? m + 8 : m + 6;
    const moves = (flags & 1) ? [0, 1, 2, 3].map((k) => u16(uv, mo + 2 * k)).filter((x) => x > 0 && pack.moves[x]) : [];
    party.push({ species, level: Math.max(1, Math.min(100, level)), moves, heldItem: held ? (pack.bridge.itemIds[held] || 0) : 0, abilitySlot: 0, nature: 0, shiny: false, iv, ev });
  }
  return { id: tid, classId, className: trainerClassName(uv, classId), name, party, rom: 'uv' };
}

/* ---- TEXT ---- */
export const OP = Object.freeze({ trainerbattle: 0x5c, loadword: 0x0f, setvar: 0x16, showmonpic: 0x75, message: 0x67 /* [story:full-2] */ });
export const BUF = Object.freeze({ player: 0x01, rival: 0x06 });
/** The Generation III extended control codes (0xFC xx ...): the length of each, the code byte included (pokefirered src/text.c
 *  GetExtCtrlCodeLength). A colour change, a pause, a sound: none of them is a letter, so the text drops them whole. */
const EXT_LEN = Object.freeze([1, 2, 2, 2, 4, 2, 2, 1, 2, 1, 1, 3, 2, 2, 2, 1, 3, 2, 2, 2, 2, 1, 1, 1, 1]);
/** A FireRed script string: {FB} -> a new page, {FA} -> a new line; the rival's name buffer ({FD}{06}) -> `rivalName`; the player's ({FD}{01}) -> the
 *  token '{PLAYER}' (game.js fillPlayer puts the trainer's name there); any other buffer is left out. */
export function frlgText(uv, addr, rivalName = '') {
  if (!(addr >= 0 && addr < uv.length)) return '';
  let e = addr; while (e < uv.length && uv[e] !== 0xff && e - addr < 1000) e++;
  const parts = [], run = [];
  const flush = () => { if (run.length) { parts.push(decodeText(Uint8Array.from([...run, 0xff]))); run.length = 0; } };
  for (let i = addr; i < e; i++) {
    const b = uv[i];
    if (b === 0xfc) { i += (EXT_LEN[uv[i + 1]] || 1); continue; }
    if (b === 0xfd) { flush(); parts.push(uv[i + 1] === BUF.rival ? rivalName : uv[i + 1] === BUF.player ? '{PLAYER}' : ''); i++; continue; }
    run.push(b);
  }
  flush();
  return parts.join('').replace(/\{FB\}/g, '\\p').replace(/\{FA\}/g, '\n').replace(/\{F[0-9A-F]\}/g, '').trim();
}
/** The intro / defeat lines of trainer `tid` from FireRed's trainerbattle at `script`: types 3 (no intro) and 9 (the early rival) carry the defeat
 *  line at +6; the others the intro at +6 and the defeat at +10. No intro -> the message shown just before (a loadword 0 at `introAt`). */
export function frlgTrainerLines(uv, tid, script, introAt, rivalName = '') {
  if (!(script > 0) || uv[script] !== OP.trainerbattle || u16(uv, script + 2) !== tid) throw new Error('no trainerbattle for trainer ' + tid + ' at ' + script);
  const type = uv[script + 1];
  const one = type === 3 || type === 9;
  const ip = one ? -1 : ptrOf(uv, script + 6), dp = ptrOf(uv, script + (one ? 6 : 10));
  let intro = ip > 0 ? frlgText(uv, ip, rivalName) : '';
  if (!intro && introAt > 0) {
    // [story:full-2] or a `message` command (0x67 ptr): the line a scene shows just before a trainerbattle with no intro (the Nugget Bridge Rocket)
    const msg = uv[introAt] === OP.message;
    if (!msg && (uv[introAt] !== OP.loadword || uv[introAt + 1] !== 0)) throw new Error('no loadword at ' + introAt + ' (trainer ' + tid + ')');
    const p = ptrOf(uv, introAt + (msg ? 1 : 2));
    if (p > 0) intro = frlgText(uv, p, rivalName);
  }
  return { intro, defeat: dp > 0 ? frlgText(uv, dp, rivalName) : '' };
}

/* ---- (ow-sight) THE ENCOUNTER MUSIC: FireRed's PlayTrainerEncounterMusic (pokefirered src/battle_setup.c) switches on the trainer's encounter-music
 * id (trainer row +2, low 7 bits) to one of three songs. The song ids are read from that code in this ROM, never written here: the switch's
 * `cmp r0, #13 ; bhi default` at ENC_SWITCH, the jump table its `ldr r1, =table` literal names, and each case's first instruction, either
 * `movs r0, #imm ; lsls r0, r0, #1` or `ldr r0, =song`. MEASURED on Ultra Violet: cases 1, 2, 9 -> 284, 3, 6, 7 and the default -> 283, the
 * rest -> 285 (pret's MUS_ENCOUNTER_GIRL / _ROCKET / _BOY). Any other instruction shape: 0 (no encounter music, never a guess). ---- */
export const ENC_SWITCH = 0x80650;
function thumbSong(uv, a) {
  const i0 = u16(uv, a), i1 = u16(uv, a + 2);
  if ((i0 & 0xff00) === 0x2000 && i1 === 0x0040) return (i0 & 0xff) << 1;                       // movs r0, #imm ; lsls r0, r0, #1
  if ((i0 & 0xff00) === 0x4800) { const lit = ((a + 4) & ~3) + (i0 & 0xff) * 4; return u32(uv, lit) & 0xffff; }   // ldr r0, [pc, #imm]
  return 0;
}
let encMemo = null;
/** The encounter-music songs of this ROM: { cases: [song per id 0..n-1], other: the default song } or null when the code is not where it should be. */
export function encounterTable(uv) {
  if (encMemo && encMemo.uv === uv) return encMemo.t;
  let t = null;
  const a = ENC_SWITCH;
  if (uv && (u16(uv, a) & 0xff00) === 0x2800 && (u16(uv, a + 2) & 0xff00) === 0xd800 && u16(uv, a + 4) === 0x0080 && (u16(uv, a + 6) & 0xff00) === 0x4900) {
    const n = (u16(uv, a) & 0xff) + 1;
    const def = a + 2 + 4 + (((u16(uv, a + 2) & 0xff) << 24) >> 23);                                  // bhi's target
    const table = ptrOf(uv, ((a + 6 + 4) & ~3) + (u16(uv, a + 6) & 0xff) * 4);
    if (table > 0) {
      const cases = [];
      for (let k = 0; k < n; k++) { const tg = u32(uv, table + 4 * k) - 0x08000000; cases.push(tg > 0 && tg < uv.length ? thumbSong(uv, tg & ~1) : 0); }
      t = { cases, other: thumbSong(uv, def) };
    }
  }
  encMemo = { uv, t };
  return t;
}
/** The song FireRed plays when trainer `tid` spots the player or is talked to (0 = none known). */
export function uvEncounterSong(uv, tid) {
  if (!okTid(tid)) return 0;
  const t = encounterTable(uv); if (!t) return 0;
  const id = uv[T.offset + tid * T.stride + 2] & 0x7f;
  return (id < t.cases.length ? t.cases[id] : t.other) | 0;
}

/* ---- PICTURES: party icons, front and back pictures ---- */
function lzPalette(uv, tableOff, id) {
  const p = ptrOf(uv, tableOff + 8 * id);
  if (p < 0) return null;
  const r = decompressAny(uv, p);
  return r ? readPalette(r.data, 0, 16) : null;
}
function lzPicture(uv, tableOff, id) {
  const p = ptrOf(uv, tableOff + 8 * id);
  if (p < 0) return null;
  const r = decompressAny(uv, p);
  return r && r.data.length >= 2048 ? tilesToBitmap(r.data.subarray(0, 2048), 8, 8) : null;
}
function toRGBA(bm, pal) {
  const rgb = paletteToRGBA(pal), out = new Uint8Array(bm.width * bm.height * 4);
  for (let i = 0; i < bm.pixels.length; i++) { const v = bm.pixels[i] & 15; if (!v) continue; out[i * 4] = rgb[v * 4]; out[i * 4 + 1] = rgb[v * 4 + 1]; out[i * 4 + 2] = rgb[v * 4 + 2]; out[i * 4 + 3] = 255; }
  return out;
}
/** A species' party icon (32x32, frame 0 or 1) in its ROM icon palette: { width, height, rgba } | null. */
export function frlgIcon(uv, id, frame = 0) {
  const p = ptrOf(uv, FRLG.icons + 4 * id);
  if (p < 0 || p + 1024 > uv.length) return null;
  const k = uv[FRLG.iconPalIndex + id], pp = ptrOf(uv, FRLG.iconPalettes + 8 * k);
  if (pp < 0) return null;
  const bm = tilesToBitmap(uv.subarray(p + (frame ? 512 : 0), p + (frame ? 1024 : 512)), 4, 4);
  return { width: 32, height: 32, rgba: toRGBA(bm, readPalette(uv, pp, 16)) };
}
/** A species' front ('foe') or back ('me') picture, 64x64, normal or shiny colours: { width, height, rgba, yOffset } | null. yOffset: the rows
 *  under the lowest ink (the picture stands on the same line as the ROM's own coordinates put it; computed from the picture, not read). */
export function frlgPicture(uv, id, side = 'foe', shiny = false) {
  const bm = lzPicture(uv, side === 'foe' ? FRLG.frontPics : FRLG.backPics, id);
  const pal = lzPalette(uv, shiny ? FRLG.shinyPalettes : FRLG.palettes, id);
  if (!bm || !pal) return null;
  const rgba = toRGBA(bm, pal);
  let low = -1; for (let y = 63; y >= 0 && low < 0; y--) for (let x = 0; x < 64; x++) if (rgba[(y * 64 + x) * 4 + 3]) { low = y; break; }
  return { width: 64, height: 64, rgba, yOffset: low < 0 ? 0 : 63 - low };
}

/** The SoulGold battle UI with this ROM's Pokemon pictures in place of SoulGold's (ids are this ROM's). */
export function createFrlgUi(uv, sgUi, pack) {
  const icons = new Map(), sprites = new Map();
  function iconRGBA(id, fr) {
    const k = id + ':' + (fr ? 1 : 0);
    if (!icons.has(k)) icons.set(k, pack.species[id] ? frlgIcon(uv, id, fr ? 1 : 0) : null);
    return icons.get(k);
  }
  const shade = (src, k) => { const o = new Uint8Array(src.length); for (let i = 0; i < src.length; i += 4) { o[i] = (src[i] * k) | 0; o[i + 1] = (src[i + 1] * k) | 0; o[i + 2] = (src[i + 2] * k) | 0; o[i + 3] = src[i + 3]; } return o; };
  function drawIcon(frame, id, x, y, o = {}) {
    const ic = iconRGBA(id, o.bob);
    if (!ic) return;
    let yy = y;
    if (o.centerIn) {
      let y0 = 32, y1 = -1;
      for (let r = 0; r < 32; r++) for (let c = 0; c < 32; c++) if (ic.rgba[(r * 32 + c) * 4 + 3]) { if (r < y0) y0 = r; if (r > y1) y1 = r; }
      if (y1 >= 0) yy = o.centerIn[0] + (((o.centerIn[1] - o.centerIn[0]) - (y1 - y0 + 1)) >> 1) - y0;
    }
    const px = o.dim ? shade(ic.rgba, 0.55) : ic.rgba;
    if (o.clip) frame.blit(32, 32, px, x, yy, o.clip[0], o.clip[1]); else frame.blit(32, 32, px, x, yy);
  }
  function sprite(id, side, opts = {}) {
    const k = id + ':' + side + ':' + (opts.shiny ? 1 : 0);
    if (!sprites.has(k)) {
      const p = pack.species[id] ? frlgPicture(uv, id, side, !!opts.shiny) : null;
      sprites.set(k, p ? { rgba: p.rgba, name: pack.species[id].label, yOffset: p.yOffset, elevation: 0, shadow: false } : null);
    }
    const s = sprites.get(k);
    if (!s) throw new Error('species ' + id + ' has no pictures in this ROM');
    return s;
  }
  return Object.assign(Object.create(sgUi), { drawIcon, sprite, zoneRom: 'uv' });
}
