// pokemonTactics/js/field_fx.js -- THE GROUND FIELD EFFECTS of the overworld: the tall grass that rustles and then covers the lower half of whoever
// stands in it, long grass, sand footprints, the puddle splash, the feet in shallow flowing water, the ripple, and the jump landings (the grass burst,
// the splashes, the dust) -- each one the ROM's own sprite template (its pictures, its palette, its animation commands and durations) decoded at
// run time, started by the ROM engine's rules (pokefirered / pokeemerald src/event_object_movement.c GetAllGroundEffectFlags_OnBeginStep /
// _OnFinishStep / _OnSpawn and the GroundEffect_* table; src/field_effect_helpers.c FldEff_* / Update*FieldEffect).
//
//   FIELD_FX.frlg / FIELD_FX.emer        the per-ROM table (the ops tables carry it as ops.fieldFx): template table, palettes, behaviours
//   fxTemplate(rom, T, idx)              -> { w, h, palTag, anim(i) -> AnimCmd[], frame(i, hflip, vflip) -> RGBA w*h*4 }   (cached per ROM)
//   animAt(cmds, seek, t)                -> { frame, hflip, vflip, cmd, ended }   the GBA sprite animator: each FRAME command shown `duration` frames,
//                                           JUMP / LOOP followed, END holds the last frame and sets ended
//   ELEV_SUB / ELEV_PRIO / subOf(elev, bottomScreenY, offset)   SetObjectSubpriorityByElevation and sElevationToPriority (the draw order)
//
// FOUND, EACH MEASURED ON ITS ROM (tools/pokemonTactics_fieldfx_test.mjs re-checks every one):
//   gFieldEffectObjectTemplatePointers  Ultra Violet 0x3a0010, SoulGold 0x4f0fc4 (pokemonarena world_rom.js already names this table for SoulGold's
//     shadow templates). Found by the tall grass animation's own command list (frames 1, 2, 3, 4, 0, ten frames each, then END) in a SpriteTemplate
//     whose palette tag is FLDEFF_PAL_TAG_GENERAL_1 (0x1005): one template in each ROM, and the one pointer to it is entry FLDEFFOBJ_TALL_GRASS (4)
//     of a table whose entries 5, 9-16 and 23 have the decomp's animations (ripple 12/9/9/9/9/9/11/11, dust 8/8/8, splash 4/4, ...).
//   The two general field-effect palettes {data*, u16 tag}: Ultra Violet 0x3a5340 (tag 0x1004, then 0x1005), SoulGold 0x4e8bd8 (0x1005, then 0x1004).
//   SpriteTemplate (24 B): +0 tileTag +2 paletteTag +4 oam* +8 anims* +12 images* +16 affine* +20 callback; OamData attr0 bits 14-15 the shape,
//   attr1 bits 14-15 the size; SpriteFrameImage (8 B): data*, u16 size (4bpp, tiles in 1D order); AnimCmd u32: bits 0-15 the frame (0xFFFF END,
//   0xFFFE JUMP, 0xFFFD LOOP: include/sprite.h ANIMCMD_END -1, ANIMCMD_JUMP -2, ANIMCMD_LOOP -3), 16-21 the duration (JUMP: the target; LOOP: the count), bit 22 hflip, bit 23 vflip.
//   The behaviour numbers are the decomps' (pokefirered / pokeemerald metatile_behavior.c MetatileBehavior_IsTallGrass ...): Ultra Violet keeps
//   FireRed's list (world_frlg.js), SoulGold Emerald's (script_ops_emer.js); the Kanto zone walks no water (script_ops_frlg.js waterBehaviors), so its
//   puddle / shallow-water effects never start there.
// NOTHING ROM-DERIVED IS WRITTEN HERE: offsets, layouts, the engine's rules and constants. Pure ES module: no DOM, no clock, no storage.

import { readPalette } from '../../pokemonarena/js/gfxcodec.js';

/** gFieldEffectObjectTemplatePointers indices (FLDEFFOBJ_*; the same numbers in both decomps). */
export const FLDEFFOBJ = Object.freeze({
  TALL_GRASS: 4, RIPPLE: 5, GROUND_IMPACT_DUST: 9, JUMP_TALL_GRASS: 10, SAND_FOOTPRINTS: 11, JUMP_BIG_SPLASH: 12, SPLASH: 13, JUMP_SMALL_SPLASH: 14,
  LONG_GRASS: 15, JUMP_LONG_GRASS: 16, DEEP_SAND_FOOTPRINTS: 23,
});

export const FIELD_FX = Object.freeze({
  frlg: Object.freeze({
    templates: 0x3a0010, templateCount: 36, palettes: 0x3a5340, paletteCount: 2,
    tallGrass: [0x02, 0xd1], longGrass: [], sand: [0x21, 0x2b], deepSand: [], footprints: [], puddle: [0x16], ripples: [0x10, 0x16],
    shallowFlowing: [0x17],
  }),
  emer: Object.freeze({
    templates: 0x4f0fc4, templateCount: 37, palettes: 0x4e8bd8, paletteCount: 2,
    tallGrass: [0x02], longGrass: [0x03], sand: [0x21, 0x06], deepSand: [0x06], footprints: [0x25], puddle: [0x16], ripples: [0x10, 0x16, 0x14],
    shallowFlowing: [0x17, 0x1b, 0x1c],
  }),
});

/** sElevationToSubpriority / sElevationToPriority (pokefirered and pokeemerald event_object_movement.c, the same tables). */
export const ELEV_SUB = Object.freeze([115, 115, 83, 115, 83, 115, 83, 115, 83, 115, 83, 115, 83, 0, 0, 115]);
export const ELEV_PRIO = Object.freeze([2, 2, 2, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 0, 0, 2]);
/** SetObjectSubpriorityByElevation: `bottom` is the sprite's lower edge on the screen (sprite->y - centerToCornerVecY + gSpriteCoordOffsetY). */
export const subOf = (elev, bottom, offset) => ELEV_SUB[elev & 15] + ((16 - ((((bottom + 8) & 0xff)) >> 4)) << 1) + offset;

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
export class FieldFxError extends Error { constructor(msg) { super(msg); this.name = 'FieldFxError'; } }

const OAM_DIMS = [[[8, 8], [16, 16], [32, 32], [64, 64]], [[16, 8], [32, 8], [32, 16], [64, 32]], [[8, 16], [8, 32], [16, 32], [32, 64]]];
const caches = new WeakMap();

/** The ROM's sprite template `idx` of table `T` (FIELD_FX.*). Throws FieldFxError on a template that is not one. */
export function fxTemplate(rom, T, idx) {
  let c = caches.get(rom);
  if (!c) { c = new Map(); caches.set(rom, c); }
  const key = T.templates + ':' + idx;
  if (c.has(key)) return c.get(key);
  if (!(idx >= 0 && idx < T.templateCount)) throw new FieldFxError('field effect object ' + idx + ' is outside the table');
  const t = ptrOf(rom, T.templates + 4 * idx);
  if (t < 0) throw new FieldFxError('field effect object ' + idx + ' has no template');
  const palTag = u16(rom, t + 2), oam = ptrOf(rom, t + 4), anims = ptrOf(rom, t + 8), images = ptrOf(rom, t + 12);
  if (oam < 0 || anims < 0 || images < 0 || !(ptrOf(rom, t + 20) >= 0)) throw new FieldFxError('field effect object ' + idx + ': not a sprite template');
  const shape = u16(rom, oam) >> 14, size = u16(rom, oam + 2) >> 14;
  if (shape > 2) throw new FieldFxError('field effect object ' + idx + ': bad OAM shape');
  const [w, h] = OAM_DIMS[shape][size];
  let palOff = -1;
  for (let i = 0; i < T.paletteCount; i++) { const q = T.palettes + 8 * i; if (u16(rom, q + 4) === palTag) { palOff = ptrOf(rom, q); break; } }
  if (palOff < 0) throw new FieldFxError('field effect object ' + idx + ': no palette with tag 0x' + palTag.toString(16));
  const pal = readPalette(rom, palOff, 16);
  const animCache = new Map(), frameCache = new Map();
  const tpl = {
    idx, w, h, palTag,
    /** anim `i`: [{ frame, dur, hflip, vflip } | { jump: target } | { loop: count } | { end: true }] */
    anim(i) {
      if (animCache.has(i)) return animCache.get(i);
      const a = ptrOf(rom, anims + 4 * i);
      if (a < 0) throw new FieldFxError('field effect object ' + idx + ' has no anim ' + i);
      const out = [];
      for (let k = 0; k < 64; k++) {
        const v = u32(rom, a + 4 * k), type = v & 0xffff;
        if (type === 0xffff) { out.push({ end: true }); break; }
        if (type === 0xfffe) { out.push({ jump: (v >> 16) & 63 }); break; }
        if (type === 0xfffd) { out.push({ loop: (v >> 16) & 63 }); continue; }
        out.push({ frame: type, dur: (v >> 16) & 63, hflip: !!(v & 0x400000), vflip: !!(v & 0x800000) });
      }
      animCache.set(i, out);
      return out;
    },
    /** picture `i` (its own SpriteFrameImage), flipped as asked -> RGBA (index 0 transparent) */
    frame(i, hflip = false, vflip = false) {
      const k = i + ':' + (hflip ? 1 : 0) + (vflip ? 1 : 0);
      if (frameCache.has(k)) return frameCache.get(k);
      const data = ptrOf(rom, images + 8 * i), sz = u16(rom, images + 8 * i + 4);
      if (data < 0 || sz !== (w * h) >> 1) throw new FieldFxError('field effect object ' + idx + ': picture ' + i + ' is not ' + w + 'x' + h);
      const tw = w >> 3, rgba = new Uint8Array(w * h * 4);
      for (let tile = 0; tile < tw * (h >> 3); tile++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const b = rom[data + tile * 32 + y * 4 + (x >> 1)], ci = (x & 1) ? b >> 4 : b & 15;
        if (!ci) continue;
        let px = (tile % tw) * 8 + x, py = Math.floor(tile / tw) * 8 + y;
        if (hflip) px = w - 1 - px;
        if (vflip) py = h - 1 - py;
        const col = pal[ci], d = (py * w + px) * 4, r = col & 31, g = (col >> 5) & 31, bl = (col >> 10) & 31;
        rgba[d] = (r << 3) | (r >> 2); rgba[d + 1] = (g << 3) | (g >> 2); rgba[d + 2] = (bl << 3) | (bl >> 2); rgba[d + 3] = 255;
      }
      frameCache.set(k, rgba);
      return rgba;
    },
  };
  c.set(key, tpl);
  return tpl;
}

/** The GBA sprite animator (sprite.c AnimateSprite) `t` frames after the anim started at command `seek`. */
export function animAt(cmds, seek, t) {
  let i = seek | 0, left = t, last = null, loops = -1, guard = 0;
  for (;;) {
    if (++guard > 4096) break;
    const c = cmds[i];
    if (!c || c.end) return { ...(last || { frame: 0, hflip: false, vflip: false }), cmd: i, ended: true };
    if (c.jump !== undefined) { i = c.jump; continue; }
    if (c.loop !== undefined) {
      if (loops < 0) loops = c.loop;
      if (loops > 0) { loops--; let j = i - 1; while (j > 0 && cmds[j - 1] && cmds[j - 1].loop === undefined && cmds[j - 1].jump === undefined) j--; i = Math.max(0, j); continue; }
      loops = -1; i++; continue;
    }
    last = c;
    const d = Math.max(1, c.dur);
    if (left < d) return { frame: c.frame, hflip: c.hflip, vflip: c.vflip, cmd: i, ended: false };
    left -= d; i++;
  }
  return { ...(last || { frame: 0, hflip: false, vflip: false }), cmd: i, ended: true };
}
/** frames until the anim (from `seek`) reaches END; Infinity for one that loops for ever */
export function animLength(cmds, seek) {
  let n = 0;
  for (let i = seek | 0, g = 0; g < 256; g++) {
    const c = cmds[i];
    if (!c || c.end) return n;
    if (c.jump !== undefined || c.loop !== undefined) return Infinity;
    n += Math.max(1, c.dur); i++;
  }
  return Infinity;
}

/** The behaviour sets of one engine, as predicates. */
export function behaviours(T) {
  const has = (list) => (b) => list.includes(b);
  return { tallGrass: has(T.tallGrass), longGrass: has(T.longGrass), sand: has(T.sand), deepSand: has(T.deepSand), footprints: has(T.footprints),
    puddle: has(T.puddle), ripples: has(T.ripples), shallowFlowing: has(T.shallowFlowing) };
}
