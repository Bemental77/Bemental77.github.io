// pokemonTactics/js/dex_rom.js -- THE POKeDEX ENTRIES, READ FROM THE ROMS (RULES.md "The Pokedex"): each species' category, height, weight and
// Pokedex text, as the zone's own ROM has them. Nothing ROM-derived is written here: offsets and rules only.
//
//   const D = createDexRom({ sg, uv: () => bytes | null });
//   D.entry(romKind, pack, species) -> { category, height (decimetres), weight (hectograms), text (lines joined by \n) } | null
//
//   SoulGold (romKind 'sg'): the species record (pokemonarena/js/tables.js: category at +0x26, height +0x44, weight +0x46, the text's pointer
//     +0x50), read once through tables.js loadPack with its dex text (the battle kit's pack is loaded without it).
//   Ultra Violet ('uv', FireRed's layout): gPokedexEntries (pokefirered src/data/pokemon/pokedex_entry.h; rom_frlg.js FRLG.pokedex): 0x24 bytes per
//     National number: categoryName[12], height u16 +12, weight u16 +14, description pointer +16; the species' National number is the pack's.
// Pure ES module: no DOM, no clock, no storage.

import { loadPack } from '../../pokemonarena/js/tables.js';
import { decodeText } from '../../pokemonarena/js/charset.js';
import { FRLG, romName } from './rom_frlg.js';

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const TEXT_MAX = 600;

export function createDexRom({ sg = null, uv = () => null } = {}) {
  let sgPack = null;
  const cache = new Map();
  function sgEntry(sp) {
    if (!sg) return null;
    if (!sgPack) { try { sgPack = loadPack(sg, { verify: 'header', dexText: true }); } catch (_e) { sgPack = { species: [] }; } }
    const s = sgPack.species[sp];
    return s ? { category: s.category || '', height: s.height | 0, weight: s.weight | 0, text: s.dexText || '' } : null;
  }
  function uvEntry(pack, sp) {
    const b = uv(), s = pack && pack.species[sp];
    if (!b || !s) return null;
    const no = s.natDex | 0, P = FRLG.pokedex;
    if (!(no > 0 && no <= 386)) return null;
    const o = P.data + no * P.stride, p = u32(b, o + 16) - 0x08000000;
    let text = '';
    if (p >= 0 && p < b.length) { let e = p; while (e < b.length && e - p < TEXT_MAX && b[e] !== 0xff) e++; text = decodeText(b.subarray(p, e + 1)); }
    return { category: romName(b, o, 12), height: u16(b, o + 12), weight: u16(b, o + 14), text };
  }
  function entry(romKind, pack, sp) {
    const k = romKind + ':' + sp;
    if (cache.has(k)) return cache.get(k);
    let e = null;
    try { e = romKind === 'uv' ? uvEntry(pack, sp) : sgEntry(sp); } catch (_e) { e = null; }
    cache.set(k, e);
    return e;
  }
  return { entry };
}
