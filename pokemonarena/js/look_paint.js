// pokemonarena/js/look_paint.js -- THE COLOURS OF A LOOK (profile schema 7, trainer_card.js `paint` and `hair`): which of the ROM's overworld sprite palettes a trainer's look is drawn in, and
// which of the ROM's colour ramps its hair takes. Every colour it hands out is a colour of a ROM palette; nothing is drawn, mixed or invented here.
//
// WHAT THE ROM ALLOWS (pokemonarena/INAPP.md "LOOKS: as built" has the investigation):
//   COLOURS (`paint`, a palette TAG of the ROM's overworld sprite palette table): the 102 looks (of the 138 the look picker offers) drawn in one of the four shared NPC palettes (tags 0x1103..0x1106) can be drawn in the other
//      three (world_rom.js ow.paletteTags: the four share skin and outline, slots 0-4, 14 and 15; hair and clothes differ); the three player looks (graphics 0, 89, 216) can be drawn in
//      either player palette (0x1100 the boy's, 0x1110 the girl's: the ROM's own table already draws the boy's pictures in the girl's palette, graphics 216). Every other look has
//      its own palette only.
//   HAIR (`hair`, a ROM colour RAMP: tag * 16 + first slot): every NPC palette is three ramps of three shades (slots 5-7, 8-10, 11-13); the people drawn in them have their hair in
//      one of the three. WHICH one is read from the sprite's own pixels at run time: of the three ramps, the one with the most pixels in the top HAIR_ROWS rows of the figure facing
//      up (the back of the head), when it has more there than the skin slots (1-4); none when the skin has more (a bald head: 7 of the 102). Looked at for all 102 (contact sheet,
//      2026-12-05): it is the hair for 74 of them; for the 21 in HAT_LOOKS it is a hat, so the word there is HAT. The player looks are pinned by looking: the girl (89) has her hair in
//      5-7; the boy's pictures (0, 216) have one dark ramp, 5-6, for his hair, the back of his cap and his shoes, so the word there is HAIR AND CAP. The dyes (what a hair can be) are
//      the twelve NPC ramps and the two player hair ramps, each once (dyes()). A dye is laid on the target slots shade by shade (both sorted light to dark). Whatever else of the
//      sprite the ROM draws with those slots changes with them (on some people a scarf or a coat shares the hair's ramp): that is the ROM's palette, said in the picker's words.
//   Looks with their own palette (33 of the offered looks besides the player looks) keep their own colours: their slots are not laid out like the shared palettes, so nothing is offered.
//
// NOTHING ROM-DERIVED IS IN THIS FILE: palette tags, slot numbers and graphics ids only (table indices, as world_rom.js NOT_A_PERSON). The ROM is read through world_rom.js at run time.
// Pure ES module (browser + Node): no DOM, no storage, no clock.
//
//   lookPaint(world) -> {                         one per decoded world (a WeakMap)
//     paints(gfx) -> [tag ...]                     the palettes a look can be drawn in, its own first ([] for a sprite the ROM does not have)
//     hair(gfx) -> { slots, word } | null          its hair slots and what to call them: 'HAIR' | 'HAT' | 'HAIR AND CAP'; null: no hair the ROM lets us colour
//     dyes() -> [{ code, colours }]                every hair colour (colours: BGR555, light to dark)
//     resolve(gfx, ap) -> { paint, hair }          what of ap = { paint, hair } really applies to that look (null where it does not)
//     palette(gfx, ap) -> Uint16Array(16) | null    the colours to draw it with (null: as the ROM draws it)
//     walker(gfx, dir, step, ap) -> picture         world.ow.walker in those colours (kept)
//   }

export const NPC_TAGS = Object.freeze([0x1103, 0x1104, 0x1105, 0x1106]);
export const PLAYER_TAGS = Object.freeze([0x1100, 0x1110]);
/** The first slot of each three-shade ramp of an NPC palette. */
export const NPC_RAMPS = Object.freeze([5, 8, 11]);
export const RAMP_LEN = 3;
/** The hair ramp of each player palette: [first slot, shades]. Pinned by looking at the sprites (the boy's two dark shades, the girl's three blues). */
export const PLAYER_RAMPS = Object.freeze({ 0x1100: Object.freeze([5, 2]), 0x1110: Object.freeze([5, 3]) });
/** The player looks: graphics id -> the slots of their hair (pinned by looking; 216 is the boy's pictures). */
export const PLAYER_LOOKS = Object.freeze({ 0: Object.freeze([5, 6]), 89: Object.freeze([5, 6, 7]), 216: Object.freeze([5, 6]) });
/** Looks whose top-of-head ramp is a HAT, cap, hood, bandana, beret or crown (looked at one by one, 2026-12-05). */
export const HAT_LOOKS = Object.freeze([28, 31, 32, 35, 42, 48, 49, 50, 55, 99, 110, 117, 118, 119, 120, 133, 195, 245, 277, 297, 302]);
/** Looks whose hair ramp also draws their cap (the boy's pictures). */
export const CAP_LOOKS = Object.freeze([0, 216]);
export const SKIN_SLOTS = Object.freeze([1, 2, 3, 4]);
export const HAIR_ROWS = 8;
export const PAINT_MAX = 0xffff;
export const HAIR_MAX = 0xfffff;

/** A dye's code: the palette tag and the first slot of its ramp. */
export const hairCode = (tag, start) => tag * 16 + start;
const isInt = (v) => Number.isInteger(v);
const lum = (c) => (c & 31) * 3 + ((c >> 5) & 31) * 6 + ((c >> 10) & 31);
const byLight = (a, b) => lum(b) - lum(a);

const cache = new WeakMap();
export function lookPaint(world) {
  if (!world || typeof world !== 'object' || !world.ow) throw new Error('lookPaint(world): a decoded world (world_rom.js loadWorld) is needed');
  let v = cache.get(world);
  if (!v) { v = make(world); cache.set(world, v); }
  return v;
}

function make(world) {
  const ow = world.ow;
  const has = (gfx) => isInt(gfx) && gfx >= 0 && (() => { try { return ow.has(gfx); } catch (_e) { return false; } })();
  const ownTag = (gfx) => { try { return ow.info(gfx).paletteTag; } catch (_e) { return null; } };
  const palOf = (tag) => { try { return ow.palette(tag); } catch (_e) { return null; } };

  const paintMemo = new Map();
  function paints(gfx) {
    if (paintMemo.has(gfx)) return paintMemo.get(gfx);
    let out = [];
    if (has(gfx)) {
      const own = ownTag(gfx);
      if (Object.prototype.hasOwnProperty.call(PLAYER_LOOKS, gfx) && PLAYER_TAGS.includes(own)) out = [own].concat(PLAYER_TAGS.filter((t) => t !== own));
      else { try { out = ow.paletteTags(gfx).slice(); } catch (_e) { out = own === null ? [] : [own]; } }
      out = out.filter((t) => !!palOf(t));
    }
    out = Object.freeze(out);
    paintMemo.set(gfx, out);
    return out;
  }

  const hairMemo = new Map();
  function hair(gfx) {
    if (hairMemo.has(gfx)) return hairMemo.get(gfx);
    let out = null;
    try {
      if (has(gfx)) {
        const own = ownTag(gfx);
        if (Object.prototype.hasOwnProperty.call(PLAYER_LOOKS, gfx) && PLAYER_TAGS.includes(own)) out = { slots: PLAYER_LOOKS[gfx].slice(), word: CAP_LOOKS.includes(gfx) ? 'HAIR AND CAP' : 'HAIR' };
        else if (NPC_TAGS.includes(own)) {
          const up = ow.walker(gfx, 'up', 0), px = ow.indices(gfx, up.frame), w = px.width;
          let top = -1;
          for (let y = 0; y < px.height && top < 0; y++) for (let x = 0; x < w; x++) if (px.indices[y * w + x]) { top = y; break; }
          const n = new Array(16).fill(0);
          if (top >= 0) for (let y = top; y < Math.min(px.height, top + HAIR_ROWS); y++) for (let x = 0; x < w; x++) n[px.indices[y * w + x]]++;
          const score = NPC_RAMPS.map((s) => n[s] + n[s + 1] + n[s + 2]), best = score.indexOf(Math.max(...score)), skin = SKIN_SLOTS.reduce((a, s) => a + n[s], 0);
          if (score[best] > skin) out = { slots: [NPC_RAMPS[best], NPC_RAMPS[best] + 1, NPC_RAMPS[best] + 2], word: HAT_LOOKS.includes(gfx) ? 'HAT' : 'HAIR' };
        }
      }
    } catch (_e) { out = null; }
    if (out) { Object.freeze(out.slots); Object.freeze(out); }
    hairMemo.set(gfx, out);
    return out;
  }

  let dyeList = null;
  function dyes() {
    if (dyeList) return dyeList;
    const out = [], seen = new Set();
    const add = (tag, start, len) => {
      const p = palOf(tag); if (!p) return;
      const colours = Array.from(p.slice(start, start + len)).sort(byLight), key = colours.join(',');
      if (seen.has(key)) return;
      seen.add(key); out.push(Object.freeze({ code: hairCode(tag, start), colours: Object.freeze(colours) }));
    };
    for (const t of PLAYER_TAGS) add(t, PLAYER_RAMPS[t][0], PLAYER_RAMPS[t][1]);
    for (const t of NPC_TAGS) for (const s of NPC_RAMPS) add(t, s, RAMP_LEN);
    dyeList = Object.freeze(out);
    return dyeList;
  }
  const dyeOf = (code) => (isInt(code) ? dyes().find((d) => d.code === code) || null : null);

  function resolve(gfx, ap) {
    const a = ap && typeof ap === 'object' ? ap : {}, P = paints(gfx);
    const paint = isInt(a.paint) && P.includes(a.paint) && a.paint !== P[0] ? a.paint : null;
    const h = hair(gfx), d = dyeOf(a.hair);
    return { paint, hair: h && d ? d.code : null };
  }
  function palette(gfx, ap) {
    const r = resolve(gfx, ap);
    if (r.paint === null && r.hair === null) return null;
    const P = paints(gfx), base = palOf(r.paint === null ? P[0] : r.paint);
    if (!base) return null;
    const out = Uint16Array.from(base);
    if (r.hair !== null) {
      const slots = hair(gfx).slots.slice().sort((x, y) => byLight(out[x], out[y])), src = dyeOf(r.hair).colours, n = slots.length, m = src.length;
      slots.forEach((s, i) => { out[s] = src[Math.min(m - 1, Math.round((i * (m - 1)) / Math.max(1, n - 1)))]; });
    }
    return out;
  }
  const pics = new Map();
  function walker(gfx, dir, step, ap) {
    const r = resolve(gfx, ap);
    if (r.paint === null && r.hair === null) return ow.walker(gfx, dir, step);
    const key = gfx + ':' + dir + ':' + step + ':' + r.paint + ':' + r.hair;
    let v = pics.get(key);
    if (!v) { v = ow.walker(gfx, dir, step, { colours: palette(gfx, r) }); if (pics.size > 400) pics.delete(pics.keys().next().value); pics.set(key, v); }
    return v;
  }
  return Object.freeze({ paints, hair, dyes, resolve, palette, walker });
}
