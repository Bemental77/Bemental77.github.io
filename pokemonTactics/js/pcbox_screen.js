// pokemonTactics/js/pcbox_screen.js -- DRAWS THE PC'S BOX SCREEN (pcbox.js view; RULES.md "The PC") into a 240x160 frame.
//
//   drawPcBox(f, v, { ui, h, bg, wall, tick })   v: campaign.js view.pcb; h: frame.js helpers; bg(f): the campaign's ROM background;
//                                                 wall(k): the zone's ROM wallpaper k (pcbox_rom.js, 160 x 144, its blank colour see-through)
// The box's ROM wallpaper with the box's name on its banner and the ROM arrows beside it, the ROM party icons in their places (a held one lifted
// over the cursor, its place shown empty), the ROM front picture, name and level of the Pokemon under the cursor (or held) in a ROM window, PARTY
// POKeMON / CLOSE BOX, the party beside the box in a ROM window when it is open; the menus and lists in ROM windows with the ROM cursor; the
// ROM's lines in the ROM message box with YES / NO. The cursor is the ROM window ring's corners, as on the world map. Pure ES module: no DOM.

import { Frame, SCREEN_W } from './frame.js';

const cornersBy = new WeakMap();
function cornersOf(ui) {
  let c = cornersBy.get(ui);
  if (c) return c;
  const f = new Frame(); f.rgba.fill(0);
  ui.drawWindow(f, 6, 6, 16, 16);
  const cut = (x, y) => { const o = new Uint8Array(6 * 6 * 4); for (let yy = 0; yy < 6; yy++) for (let xx = 0; xx < 6; xx++) { const s0 = ((y + yy) * SCREEN_W + x + xx) * 4, d = (yy * 6 + xx) * 4; for (let k = 0; k < 4; k++) o[d + k] = f.rgba[s0 + k]; } return o; };
  c = { tl: cut(0, 0), tr: cut(22, 0), bl: cut(0, 22), br: cut(22, 22) };
  cornersBy.set(ui, c);
  return c;
}
function ring(f, ui, x, y, w, hh, d = 0) {
  const c = cornersOf(ui);
  f.blit(6, 6, c.tl, x - 2 - d, y - 2 - d); f.blit(6, 6, c.tr, x + w - 4 + d, y - 2 - d);
  f.blit(6, 6, c.bl, x - 2 - d, y + hh - 4 + d); f.blit(6, 6, c.br, x + w - 4 + d, y + hh - 4 + d);
}

export function drawPcBox(f, v, { ui, h, bg, wall = null, tick = 0 }) {
  const TEXT = ui.TEXT, G = v.geom, bob = (tick >> 4) & 1;
  const icon = (sp, cx, cy, o = {}) => { if (sp > 0) ui.drawIcon(f, sp, cx - 16, cy - 20, { centerIn: [cy - 12, cy + 12], ...o }); };
  const front = (sp) => { try { return sp ? ui.sprite(sp, 'foe', { frame: 0 }) : null; } catch (_e) { return null; } };
  bg(f);
  // the box: its ROM wallpaper, the name on the banner, the arrows
  const w = wall ? wall(v.wall) : null;
  if (w) f.blit(w.width, w.height, w.rgba, G.wall.x, G.wall.y); else ui.drawWindow(f, G.wall.x, G.wall.y, G.wall.w, G.wall.h);
  const nf = h.fitFont(v.name, G.banner.w - 8);
  h.textCentre(f, nf, h.fitText(nf, v.name, G.banner.w - 8), G.banner.x + (G.banner.w >> 1), G.banner.y + 1, TEXT.dark);
  h.text(f, 'normal', '{LEFT}', G.prev.x + 4, G.prev.y + 1, TEXT.dark);
  h.text(f, 'normal', '{RIGHT}', G.next.x + 6, G.next.y + 1, TEXT.dark);
  v.cells.forEach((c) => { if (c && !c.lifted) icon(c.species, c.x, c.y, { clip: [G.wall.y + 26, G.wall.y + G.wall.h] }); });
  // the left side: the Pokemon under the cursor, or the party
  if (v.party) {
    ui.drawWindow(f, G.party.x, G.party.y, G.party.w, G.party.h);
    v.party.forEach((c) => { if (c.species && !c.lifted) icon(c.species, c.x, c.y, { clip: [G.party.y + 2, G.party.y + G.party.h - 2] }); });
  } else {
    ui.drawWindow(f, G.pic.x, G.pic.y, G.pic.w, G.pic.h);
    const fr = v.info ? front(v.info.species) : null;
    if (fr) f.blit(64, 64, fr.rgba, G.pic.x + ((G.pic.w - 64) >> 1), G.pic.y + ((G.pic.h - 64) >> 1));   // (ui.sprite: 64 x 64)
    if (v.info) {
      const ff = h.fitFont(v.info.name, 74);
      h.text(f, ff, h.fitText(ff, v.info.name, 74), G.info.x, G.info.y, TEXT.white);
      h.text(f, 'small', v.info.level, G.info.x, G.info.y + 14, TEXT.white);
    }
  }
  v.buttons.forEach((b) => { ui.drawWindow(f, b.x, b.y, b.w, b.h); const bf = h.fitFont(b.label, b.w - 4, ['small', 'smallNarrow']); h.textCentre(f, bf, h.fitText(bf, b.label, b.w - 4), b.x + (b.w >> 1), b.y + 2, TEXT.dark); });
  // the cursor, and the held Pokemon over it
  if (v.cursor && !v.menu && !v.list) {
    if (v.cursor.banner) ring(f, ui, G.banner.x, G.banner.y, G.banner.w, G.banner.h, bob);
    else ring(f, ui, v.cursor.x - 12, v.cursor.y - 12, 24, 24, bob);
    if (v.held) icon(v.held.species, v.cursor.x, v.cursor.y - 8);
  }
  if (v.area === 'btn' && !v.menu && !v.list) { const b = v.buttons.find((x) => x.on); if (b) ring(f, ui, b.x, b.y, b.w, b.h, bob); }
  if (v.action && !v.msg) h.textRight(f, 'smallNarrow', v.action, G.keys.x, G.keys.y, TEXT.white);
  else if (!v.msg && v.keys) h.textRight(f, 'smallNarrow', v.keys, G.keys.x, G.keys.y, TEXT.white);
  // a menu / a list (in ROM windows, the ROM cursor), the message, YES / NO
  if (v.menu) {
    const M = v.menu;
    ui.drawWindow(f, M.x, M.y, M.w, M.rows.length * M.pitch + 8);
    M.rows.forEach((r, i) => { const rf = h.fitFont(r, M.w - 16); h.text(f, rf, h.fitText(rf, r, M.w - 16), M.x + 12, M.y + 3 + i * M.pitch, TEXT.dark); });
    h.text(f, 'normal', '{CURSOR}', M.x + 2, M.y + 3 + M.cur * M.pitch, TEXT.dark);
  }
  if (v.list) {
    const L = v.list;
    ui.drawWindow(f, L.x, L.y, L.w, L.shown * L.pitch + 8);
    L.rows.forEach((r, k) => {
      const y = L.y + 3 + k * L.pitch, lab = r.n === undefined ? r.label : r.label;
      const rf = h.fitFont(lab, L.w - (r.n === undefined ? 16 : 34), ['normal', 'narrow', 'smallNarrow']);
      h.text(f, rf, h.fitText(rf, lab, L.w - (r.n === undefined ? 16 : 34)), L.x + 12, y, TEXT.dark);
      if (r.n !== undefined) h.textRight(f, 'smallNarrow', String(r.n), L.x + L.w - 4, y + 2, TEXT.dark);
      if (r.i === L.cur) h.text(f, 'normal', '{CURSOR}', L.x + 2, y, TEXT.dark);
    });
  }
  if (v.msg) h.drawMessage(f, [v.msg], { more: !!v.more, tick });
  if (v.ask) {
    ui.drawWindow(f, 184, 76, 52, 32);
    h.text(f, 'normal', v.ask.yes, 196, 77, TEXT.dark); h.text(f, 'normal', v.ask.no, 196, 93, TEXT.dark);
    h.text(f, 'normal', '{CURSOR}', 186, 77 + v.ask.cur * 16, TEXT.dark);
  }
}
