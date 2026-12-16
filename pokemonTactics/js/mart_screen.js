// pokemonTactics/js/mart_screen.js -- DRAWS THE POKe MART FROM THE ROM (the MART track): mart.js martView (inside campaign.js view.mart) -> pixels.
//
//   const ms = createMartScreen({ ui, h, items, TEXT });     // ui: SoulGold's battle UI (the windows, fonts); h: frame.js helpers; items: items.js kit
//   ms.draw(f, view, world)                                   // view = campaign.js view (scene 'mart'): view.mart, view.room; world: the zone's world (its maps)
//
// EVERY PIXEL IS THE ROM'S: the mart's own ROM map (the town's mart interior, rendered like the Pokemon Center room: world.renderView + its people) under
// the SoulGold shop's buy-menu frame (SHOP_GFX: the BG tiles, tilemap and palette the shop code loads; colour 0 is transparent, so the room shows
// through, as the ROM's buy menu shows the map), the ROM item icons, the ROM window ring and fonts, the battle message box for the clerk's lines.
// SHOP_GFX was found from the shop code's references (0x0823a6f4 .. 0x0823b80a, the decode report of 2026-12-16) and checked by rendering it.
// Pure ES module (browser + Node): no DOM, no timers. NOTHING ROM-DERIVED IS WRITTEN HERE: offsets only.

import { SCREEN_W, SCREEN_H } from './frame.js';
import { decompressAny, smolTilemapProbe, renderTilemap, readPalette, bitmapToRGBA } from '../../pokemonarena/js/gfxcodec.js';
import { drawGlyphs } from '../../pokemonarena/js/uiassets.js';

/** The ROM font's money sign: Generation III character 0xB7 (the shop strings' "$"; uiassets.js' text encoder has no ASCII for it, so it is drawn as
 *  its glyph id). */
export const GLYPH_DOLLAR = 0xb7;

/** SoulGold's buy-menu frame: smol tiles, a 32x32 smol tilemap and its 16-colour palette (file offsets). */
export const SHOP_GFX = Object.freeze({ tiles: 0x6a16e0, map: 0x6a15e8, pal: 0x6a16c0, mapW: 32 });

/** The buy-menu frame as 240x160 RGBA (colour 0 transparent), or null when the ROM pieces do not decode. */
export function shopFrame(rom) {
  try {
    const t = decompressAny(rom, SHOP_GFX.tiles), m = smolTilemapProbe(rom, SHOP_GFX.map);
    if (!t || !m || !m.entries) return null;
    const pal16 = readPalette(rom, SHOP_GFX.pal, 16), P = new Uint16Array(256);
    for (let b = 0; b < 16; b++) for (let i = 0; i < 16; i++) P[b * 16 + i] = pal16[i];
    const H = Math.floor(m.entries.length / SHOP_GFX.mapW), bm = renderTilemap(t.data, m.entries, SHOP_GFX.mapW, H, {});
    const all = bitmapToRGBA(bm, P, { transparent0: true }), out = new Uint8Array(SCREEN_W * SCREEN_H * 4);
    for (let y = 0; y < SCREEN_H && y < bm.height; y++) out.set(all.subarray(y * bm.width * 4, y * bm.width * 4 + SCREEN_W * 4), y * SCREEN_W * 4);
    return out;
  } catch (_e) { return null; }
}

export function createMartScreen({ ui, h, items, TEXT }) {
  let frame;                                              // decoded on first use
  const rooms = new Map();
  // a line that may hold the ROM's "$": its pieces in the ROM font, the money sign as its own glyph between them
  const A = ui.assets;
  const dollar = (font) => { const F = A.font(font); return { bm: drawGlyphs(F, [GLYPH_DOLLAR]), adv: F.width(GLYPH_DOLLAR) + F.info.letterSpacing }; };
  const mwidth = (font, s) => String(s).split('$').reduce((a, p, i) => a + (i ? dollar(font).adv : 0) + (p ? h.width(font, p) : 0), 0);
  function mtext(f, font, s, x, y, fg, sh) {
    let X = x;
    String(s).split('$').forEach((p, i) => {
      if (i) { const d = dollar(font); f.blitRoles(d.bm, X, y, fg || TEXT.dark, sh === undefined ? TEXT.shadow : sh); X += d.adv; }
      if (p) { h.text(f, font, p, X, y, fg, sh); X += h.width(font, p); }
    });
  }
  const mright = (f, font, s, rx, y) => mtext(f, font, s, rx - mwidth(font, s), y);
  function message(f, lines) {
    h.drawMessage(f, []);
    const R = ui.R.msg;
    (lines || []).forEach((ln, i) => { if (!ln) return; const font = ['normal', 'narrow', 'smallNarrow'].find((fo) => mwidth(fo, ln) <= R.w - 4) || 'smallNarrow'; mtext(f, font, ln, R.x + 2, R.y + 1 + i * 16); });
  }
  const blit = (f, rgba) => { for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3]) { f.rgba[i] = rgba[i]; f.rgba[i + 1] = rgba[i + 1]; f.rgba[i + 2] = rgba[i + 2]; f.rgba[i + 3] = 255; } };
  /** The mart's ROM room, its people and its top layer (as campaign_screen.js draws a Center), the counter in view. */
  function room(f, world, r, key) {
    if (!world || !r) return false;
    let pic = rooms.get(key);
    if (pic === undefined) {
      try {
        const m = world.map(r.group, r.num);
        const x0 = Math.floor((m.width * 16 - SCREEN_W) / 2), y0 = Math.floor((m.height * 16 - SCREEN_H) / 2) - 8;
        const vw = world.renderView(m, x0, y0, SCREEN_W, SCREEN_H), g = { rgba: new Uint8Array(SCREEN_W * SCREEN_H * 4) };
        g.rgba.set(vw.under);
        const put = (s, dx, dy) => { for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) { const sx = s.flipX ? s.width - 1 - x : x, a = (y * s.width + sx) * 4; if (!s.rgba[a + 3]) continue; const X = dx + x, Y = dy + y; if (X < 0 || Y < 0 || X >= SCREEN_W || Y >= SCREEN_H) continue; const o = (Y * SCREEN_W + X) * 4; g.rgba[o] = s.rgba[a]; g.rgba[o + 1] = s.rgba[a + 1]; g.rgba[o + 2] = s.rgba[a + 2]; g.rgba[o + 3] = 255; } };
        for (const sp of world.mapSprites(m).filter((x) => x.sprite).sort((a, b) => a.py - b.py)) put(sp.sprite, sp.px - x0, sp.py - y0);
        blit(g, vw.over);
        pic = g.rgba;
      } catch (_e) { pic = null; }
      rooms.set(key, pic);
    }
    if (!pic) return false;
    f.rgba.set(pic);
    return true;
  }
  function wrap(font, s, max) {
    const out = [];
    for (const para of String(s || '').split('\n')) {
      let line = '';
      for (const wd of para.split(' ')) { const t = line ? line + ' ' + wd : wd; if (!line || h.width(font, t) <= max) line = t; else { out.push(line); line = wd; } }
      if (line) out.push(line);
    }
    return out;
  }
  function draw(f, v, world) {
    const M = v.mart;
    if (!room(f, world, v.room, (v.region || '') + ':' + (v.room ? v.room.group + '.' + v.room.num : ''))) f.rect(0, 0, SCREEN_W, SCREEN_H, [0, 0, 0, 255]);
    if (M.list) {
      if (frame === undefined) frame = shopFrame(ui.rom);
      if (frame) blit(f, frame); else { ui.drawWindow(f, 116, 8, 114, 144); ui.drawWindow(f, 6, 104, 98, 48); }
      const L = M.list;
      L.rows.forEach((r, i) => {
        const y = L.y + i * L.pitch, on = L.top + i === L.cursor;
        const nf = h.fitFont(r.name, L.w - 50, ['small', 'smallNarrow']);
        h.text(f, nf, h.fitText(nf, r.name, L.w - 50), L.x + 10, y - 2);
        if (r.price) mright(f, 'smallNarrow', r.price, L.x + L.w - 2, y - 2);
        if (on) h.text(f, 'small', '{CURSOR}', L.x, y - 2);
      });
      if (L.less) h.textCentre(f, 'small', '{UP}', L.x + L.w / 2, L.y - 9);
      if (L.more) h.textCentre(f, 'small', '{DOWN}', L.x + L.w / 2, L.y + L.rows * L.pitch - 5);
      if (M.item) {
        const ic = M.item.id && items ? items.icon(M.item.id) : null;
        if (ic) f.blit(ic.width, ic.height, ic.rgba, 8, 72);
        if (M.item.inBag) h.text(f, 'smallNarrow', M.item.inBag, 40, 79);
        if (!M.msg) wrap('smallNarrow', M.item.desc, 100).slice(0, 4).forEach((ln, i) => h.text(f, 'smallNarrow', ln, 6, 100 + i * 12));
      }
    }
    // the money box (the ROM window ring, "$ n" from the ROM's own money string)
    ui.drawWindow(f, 8, 8, 92, 14);
    mright(f, 'normal', M.money, 98, 7);
    if (M.menu && !M.list) {
      const g = M.menu;
      ui.drawWindow(f, g.x, g.y + 24, g.w, g.rows.length * g.pitch);
      g.rows.forEach((r, i) => { h.text(f, h.fitFont(r, g.w - 14), r, g.x + 12, g.y + 24 + i * g.pitch + 1); if (i === g.cursor) h.text(f, 'normal', '{CURSOR}', g.x + 2, g.y + 24 + i * g.pitch + 1); });
    }
    if (M.qty) {
      const q = M.qty;
      ui.drawWindow(f, q.x, q.y, q.w, q.h);
      h.text(f, 'normal', q.label, q.x + 4, q.y - 1);
      mright(f, 'normal', q.total, q.x + q.w - 2, q.y - 1);
    }
    if (M.msgLines && M.msgLines.length) message(f, M.msgLines);
    if (M.yesNo) {
      const Y = M.yesNo;
      ui.drawWindow(f, Y.x, Y.y, Y.w, 2 * Y.pitch);
      M.yesNo.labels.forEach((t, i) => { h.text(f, 'normal', t, Y.x + 12, Y.y + i * Y.pitch + 1); if (i === Y.cursor) h.text(f, 'normal', '{CURSOR}', Y.x + 2, Y.y + i * Y.pitch + 1); });
    }
  }
  return { draw, message, mtext };
}
