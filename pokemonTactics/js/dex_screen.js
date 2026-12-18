// pokemonTactics/js/dex_screen.js -- DRAWS THE POKeDEX (dex.js view; RULES.md "The Pokedex") into a 240x160 frame.
//
//   drawDex(f, d, { ui, h, bg, art, ball, region, tick })   d: campaign.js view.dex; h: frame.js helpers; bg(f): the campaign's ROM background;
//                                                          art: the battle art (ROM type badges); ball(fr): the ROM Poke Ball (16x16);
//                                                          region: the zone's world (the region map picture and its nodes' boxes)
// THE LIST: a header window (POKeDEX, the order, SEEN / OWN), the list in the ROM window ring (number, the ROM name, the ROM Poke Ball by a caught
// one, ----- for a number not seen), the ROM front picture of the row under the cursor in its own window. INFO: the ROM front picture, number, ROM
// name, ROM category, height and weight, the ROM type badges, the ROM Pokedex text in the ROM message box. AREA: the zone's ROM region map with the
// ROM window ring's corners blinking round every place whose ROM wild table holds it. Pure ES module: no DOM.

import { DEX_GEOM } from './dex.js';

// the ROM Poke Ball at half size (every other pixel of the ROM's 16x16 ball): the mark of a caught Pokemon, as the originals' list marks it
let miniBall = null, miniFrom = null;
function mini(ball) {
  if (miniFrom === ball && miniBall) return miniBall;
  let b = null; try { b = ball(0); } catch (_e) { b = null; }
  if (!b) return null;
  const o = new Uint8Array(8 * 8 * 4);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const a = ((y * 2) * 16 + x * 2) * 4, c = (y * 8 + x) * 4; for (let k = 0; k < 4; k++) o[c + k] = b.rgba[a + k]; }
  miniBall = o; miniFrom = ball; return o;
}

export function drawDex(f, d, { ui, h, bg, art = null, ball = null, region = null, tick = 0 }) {
  const TEXT = ui.TEXT;
  const front = (sp) => { try { return sp ? ui.sprite(sp, 'foe', { frame: 0 }) : null; } catch (_e) { return null; } };
  const badge = (t, x, y) => { if (!art || !(t >= 0)) return 0; try { const b = art.typeBadge(t); f.blit(b.width, b.height, b.rgba, x, y); return b.width; } catch (_e) { return 0; } };
  const fitted = (s, w, fonts) => { const fo = h.fitFont(s, w, fonts); return [fo, h.fitText(fo, s, w)]; };
  if (d.mode === 'list') {
    bg(f);
    const H = DEX_GEOM.head;
    ui.drawWindow(f, H.x + 4, H.y + 4, H.w - 8, 26);
    const [hf, ht] = fitted(d.order, 150);
    h.text(f, hf, ht, H.x + 6, H.y + 3, TEXT.dark);
    h.text(f, 'small', d.counts, H.x + 6, H.y + 17, TEXT.red);
    if (d.typeBadge >= 0) { badge(d.typeBadge, 160, H.y + 20); h.text(f, 'smallNarrow', '{LEFT}', 152, H.y + 18); h.text(f, 'smallNarrow', '{RIGHT}', 194, H.y + 18); }
    const L = d.list;
    ui.drawWindow(f, L.x + 4, L.y, L.w - 4, DEX_GEOM.list.rows * L.pitch);
    if (!L.total) h.text(f, 'normal', d.empty, L.x + 10, L.y + 2, TEXT.dark);
    L.rows.forEach((r, i) => {
      const y = L.y + i * L.pitch - 1;
      if (r.on) h.text(f, 'normal', '{CURSOR}', L.x + 4, y);
      h.text(f, 'smallNarrow', r.no, L.x + 12, y + 3, r.seen ? TEXT.dark : TEXT.shadow);
      if (r.caught && ball) { const b = mini(ball); if (b) f.blit(8, 8, b, L.x + 35, y + 5); }
      const [nf, nt] = fitted(r.name, L.w - 52, ['normal', 'narrow', 'smallNarrow']);
      h.text(f, nf, nt, L.x + 46, y, r.seen ? TEXT.dark : TEXT.shadow);
    });
    if (L.top > 0) h.text(f, 'normal', '{UP}', L.x + L.w - 12, L.y - 6);
    if (L.top + L.rows.length < L.total) h.text(f, 'normal', '{DOWN}', L.x + L.w - 12, L.y + L.rows.length * L.pitch - 8);
    const P = DEX_GEOM.pic;
    ui.drawWindow(f, P.x, P.y, P.w, P.h);
    const s = front(d.pic);
    if (s) f.blit(64, 64, s.rgba, P.x + 8, P.y + 8 + (s.yOffset | 0));
    (Array.isArray(d.hint) ? d.hint : [d.hint]).forEach((line, k) => { const [kf, kt] = fitted(line, 92, ['small', 'smallNarrow']); h.textCentre(f, kf, kt, P.x + P.w / 2, P.y + P.h + 8 + k * 12, TEXT.white, TEXT.dark); });
    return;
  }
  if (d.mode === 'info') {
    bg(f);
    // the picture in its window, the number and name, the category, HT / WT, the type badges
    ui.drawWindow(f, 12, 26, 64, 64);
    const s = front(d.sp);
    if (s) f.blit(64, 64, s.rgba, 12, 26 + (s.yOffset | 0));
    ui.drawWindow(f, 90, 26, 142, 64);
    h.text(f, 'normal', d.no, 92, 25, TEXT.dark);
    const [nf, nt] = fitted(d.name, 90, ['normal', 'narrow', 'smallNarrow']);
    h.text(f, nf, nt, 140, 25, TEXT.dark);
    if (d.category) { const [cf, ct] = fitted(d.category, 138, ['normal', 'narrow', 'small', 'smallNarrow']); h.text(f, cf, ct, 92, 39, TEXT.dark); }
    h.text(f, 'small', d.height, 92, 55, TEXT.dark);
    h.text(f, 'small', d.weight, 92, 67, TEXT.dark);
    let bx = 172; for (const t of d.types || []) bx += badge(t, bx, 57) + 2;
    // the tabs: INFO / AREA, the keys
    ui.drawWindow(f, 8, 4, 224, 10);
    h.text(f, 'smallNarrow', d.keys, 12, 2, TEXT.dark);
    // the ROM's Pokedex text (once caught): the ROM message box, its lines in the narrowest ROM font that fits
    if (d.text && d.text.length) {
      ui.drawWindow(f, 8, 100, 224, 54);
      d.text.forEach((ln, i) => { const [lf, lt] = fitted(ln, 220, ['small', 'smallNarrow']); h.text(f, lf, lt, 10, 98 + i * 13, TEXT.dark); });
    }
    return;
  }
  // AREA: the region map, the places blinking
  if (region && region.picture) f.blit(240, 160, region.picture.rgba, 0, 0); else bg(f);
  const on = ((tick >> 4) & 1) === 0;
  if (region && on) for (const i of d.areas || []) { const n = region.nodes[i]; if (n && n.box) { h.ring(f, n.box.x - 1, n.box.y - 1, n.box.w + 2, n.box.h + 2); } }
  ui.drawWindow(f, 8, 4, 224, 24);
  const [af, at] = fitted(d.name + '  ' + d.areaLine, 220, ['normal', 'narrow', 'small', 'smallNarrow']);
  h.text(f, af, at, 10, 3, TEXT.dark);
  h.text(f, 'smallNarrow', d.keys, 10, 17, TEXT.red);
}
