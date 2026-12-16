// pokemonTactics/js/genre_screen.js -- DRAWS the tactics-genre layer (view.gx, genre.js) from the ROM, for screen.js (hooks fenced `// [genre:screen]`).
//
//   const gs = createGenreScreen({ ui, h, art });
//   gs.under(f, v, shadeCell)   on the map, under the units: the danger zone (its cells under the GBA's BLDY at EVY 4 = 25 %, and a 1 px outline of
//                               the union in the ROM text palette's red) and the seize / defend mark (a blinking 1 px frame in the ROM's orange)
//   gs.over(f, v)               over everything: the initiative strip, the terrain window, the objective / TIME UP banner, the rewind scrubber,
//                               the prompts, the STATUS panel
//   gs.forecastMark(f, fc)      the "-15" beside a HIT the defender's terrain cut         gs.statusAi(f, v)   the foe's AI tag on its STATUS screen
// Every colour is ui.TEXT's (the ROM text palette); every picture is the ROM's (windows, fonts, menu icons at half size: every other ROM pixel).

import { Frame } from './frame.js';
import { word } from './words.js';

const CELL = 16;
export const DANGER_EVY = 4;
/** The danger fill: the GBA alpha blend toward the ROM red (screen.js TINT.danger: EVA 12, EVB 4). */
const DANGER_TINT = Object.freeze({ col: 'red', eva: 12, evb: 4 });

export function createGenreScreen({ ui, h, bannerY = null }) {
  const TEXT = ui.TEXT, COL = ui.COL;
  const halves = new Map();
  /** The ROM menu icon (32x32, frame 0) at half size: every other pixel of the ROM picture, so every colour is still the ROM's. */
  function halfIcon(species) {
    let o = halves.get(species);
    if (o) return o;
    const f = new Frame(); f.rgba.fill(0);
    ui.drawIcon(f, species, 0, 0, {});
    const rgba = new Uint8Array(16 * 16 * 4);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const s = ((y * 2) * f.width + x * 2) * 4, d = (y * 16 + x) * 4; rgba[d] = f.rgba[s]; rgba[d + 1] = f.rgba[s + 1]; rgba[d + 2] = f.rgba[s + 2]; rgba[d + 3] = f.rgba[s + 3]; }
    o = { width: 16, height: 16, rgba }; halves.set(species, o);
    return o;
  }

  function under(f, v, shadeCell, tintCell) {
    const G = v.gx; if (!G) return;
    const W = v.map.w, cx = v.cam.x, cy = v.cam.y;
    if (G.danger) {
      // FILLED (FE): every threatened cell blended toward the ROM red (screen.js TINT.danger), and a 2-px red edge round the union
      for (const c of G.danger.cells) { const x = (c % W) * CELL - cx, y = ((c / W) | 0) * CELL - cy; if (tintCell) tintCell(f, x, y, DANGER_TINT); else shadeCell(f, x, y, DANGER_EVY); }
      for (const e of G.danger.edges) {
        const x = (e.c % W) * CELL - cx, y = ((e.c / W) | 0) * CELL - cy;
        if (e.n) f.rect(x, y, CELL, 2, TEXT.red);
        if (e.s) f.rect(x, y + CELL - 2, CELL, 2, TEXT.red);
        if (e.w) f.rect(x, y, 2, CELL, TEXT.red);
        if (e.e) f.rect(x + CELL - 2, y, 2, CELL, TEXT.red);
      }
    }
    if (G.mark && G.mark.on) {
      const x = (G.mark.cell % W) * CELL - cx, y = ((G.mark.cell / W) | 0) * CELL - cy;
      f.rect(x, y, CELL, 1, TEXT.orange); f.rect(x, y + CELL - 1, CELL, 1, TEXT.orange); f.rect(x, y, 1, CELL, TEXT.orange); f.rect(x + CELL - 1, y, 1, CELL, TEXT.orange);
    }
  }

  function banner(f, b, v) {
    const g = { x: 24, y: bannerY && v ? bannerY(v, 34) : 52, w: 192, h: 34 };
    ui.drawWindow(f, g.x, g.y, g.w, g.h);
    if (b.boss) {
      // DEFEAT + the boss's ROM name, two strings side by side, centred together
      const a = b.lines[0], n = b.boss.name, wa = h.width('normal', a), wn = h.width('normal', n), x0 = g.x + Math.floor((g.w - wa - 4 - wn) / 2);
      h.text(f, 'normal', a, x0, g.y + 1, TEXT.red); h.text(f, 'normal', n, x0 + wa + 4, g.y + 1, TEXT.dark);
    } else h.textCentre(f, h.fitFont(b.lines[0], g.w - 4), b.lines[0], g.x + g.w / 2, g.y + 1, b.red ? TEXT.red : TEXT.dark);
    h.textCentre(f, 'normal', b.lines[1], g.x + g.w / 2, g.y + 17);
  }
  function menu(f, m) {
    const n = m.rows.length, p = m.pitch || 16;
    ui.drawWindow(f, m.x, m.y, m.w, n * p);
    m.rows.forEach((row, i) => {
      const y = m.y + i * p;
      h.text(f, h.fitFont(row.label, m.w - 14), row.label, m.x + 12, y + 1, row.disabled ? COL.line : TEXT.dark);
      if (i === m.cursor) h.text(f, 'normal', '{CURSOR}', m.x + 2, y + 1, TEXT.dark);
    });
  }
  function panel(f, p) {
    ui.drawWindow(f, p.x, p.y, p.w, p.h);
    let y = p.y - 1;
    if (p.boss) { const wa = h.width('normal', p.line); h.text(f, 'normal', p.line, p.x + 4, y, TEXT.red); h.text(f, h.fitFont(p.boss.name, p.w - wa - 12), p.boss.name, p.x + 8 + wa, y); }
    else h.text(f, h.fitFont(p.line, p.w - 8), p.line, p.x + 4, y, TEXT.red);
    y += 16;
    h.text(f, 'small', p.turn, p.x + 4, y);
    h.text(f, 'small', p.ally, p.x + 84, y, TEXT.dark);
    h.text(f, 'small', p.foe, p.x + 150, y, TEXT.red);
    y += 12;
    if (p.boss) { const ic = halfIcon(p.boss.species); f.blit(16, 16, ic.rgba, p.x + 2, y); h.text(f, 'small', p.boss.mon, p.x + 20, y); y += 14; }
    h.text(f, 'smallNarrow', p.speLabel, p.x + 4, y, COL.line);
    y += 15;                                   // (11 put the first row's icon on the label)
    // every unit in Speed order (FE's unit list): icon, name, {LV}, HP, Speed. One column while it fits the window; two when it does not
    const room = Math.max(1, Math.floor((p.y + p.h - y + 4) / 12)), two = p.speed.length > room, rows = two ? room : p.speed.length, pitch = 12;
    p.speed.slice(0, rows * (two ? 2 : 1)).forEach((r, i) => {
      const col = two ? (i / rows) | 0 : 0, x = p.x + 2 + col * 112, yy = y + (i % rows) * pitch, cw = two ? 110 : 220;
      const ic = halfIcon(r.species); f.blit(16, 16, ic.rgba, x, yy - 3);
      const fg = r.side === 0 ? TEXT.dark : TEXT.red, nmW = two ? 30 : 70, spW = two ? 14 : 22;
      h.text(f, 'smallNarrow', h.fitText('smallNarrow', r.name, nmW), x + 18, yy - 4, fg);
      const lvX = x + 18 + nmW + 2, lv = Number.isInteger(r.level) ? '{LV}' + r.level : '';
      if (lv) h.text(f, 'smallNarrow', lv, lvX, yy - 4);
      if (Number.isInteger(r.hp)) {                                   // HP right-aligned before the Speed column, never into the level
        const hs = r.hp + '/' + r.maxHp, hx = Math.max(x + cw - spW, lvX + (lv ? h.width('smallNarrow', lv) : 0) + 3 + h.width('smallNarrow', hs));
        h.textRight(f, 'smallNarrow', hs, hx, yy - 4, r.hp * 4 <= r.maxHp ? TEXT.red : TEXT.dark);
      }
      h.textRight(f, 'smallNarrow', String(r.spe), x + cw - 2, yy - 4);
    });
  }
  function over(f, v) {
    const G = v.gx; if (!G) return;
    if (G.strip && G.strip.length && !v.duel && !v.banner && !G.banner) {
      // FFT's AT list, small: NEXT, the foes in the order they act (the ROM menu icons at half size), the first one named
      const lab = word('next'), lw = h.width('smallNarrow', lab) + 3, nm = G.strip[0].name || '', nw = nm ? Math.min(60, h.width('smallNarrow', nm)) + 4 : 0;
      ui.drawWindow(f, 6, 4, lw + G.strip.length * 18 - 2 + nw, 16);
      h.text(f, 'smallNarrow', lab, 6, 0, TEXT.red);
      G.strip.forEach((s, i) => { const ic = halfIcon(s.species); f.blit(16, 16, ic.rgba, 6 + lw + i * 18, 4); });
      f.rect(6 + lw, 21, 16, 2, TEXT.red);                               // the foe that acts next (initiative.js: the AI's next unit)
      if (nm) h.text(f, 'smallNarrow', h.fitText('smallNarrow', nm, 60), 6 + lw + G.strip.length * 18 + 2, 0, TEXT.dark);
    }
    if (G.terrain) {
      const t = G.terrain;
      ui.drawWindow(f, t.x, t.y, t.w, t.h);
      h.text(f, 'small', t.name, t.x + 1, t.y - 4);
      h.text(f, 'smallNarrow', t.def, t.x + 1, t.y + 7);
      h.textRight(f, 'smallNarrow', t.avo, t.x + t.w - 1, t.y + 7);
    }
    if (G.banner) banner(f, G.banner, v);
    if (G.rewind) {
      const r = G.rewind;
      ui.drawWindow(f, r.x, r.y, r.w, r.h);
      h.text(f, 'normal', r.line, r.x + 2, r.y - 1);                   // REWIND a/b, the unit whose action it undoes, the rewinds left
      if (r.name) h.text(f, h.fitFont(r.name, 66, ['small', 'smallNarrow']), h.fitText('smallNarrow', r.name, 66), r.x + 74, r.y, TEXT.dark);
      h.textRight(f, 'small', r.uses, r.x + r.w - 2, r.y, TEXT.red);
      h.text(f, 'smallNarrow', r.hint, r.x + 2, r.y + 13, COL.line);
    }
    if (G.confirm) { h.drawMessage(f, G.confirm.lines); menu(f, G.confirm.menu); }
    if (G.panel) panel(f, G.panel);
  }
  function forecastMark(f, fc) {
    for (const [u, right] of [[fc.left, false], [fc.right, true]]) {
      if (!u || !u.terr || u.hit === null || u.hit === undefined) continue;
      const s = word('txMinus', { n: u.terr }), y = (fc.rowY || fc.y + 14) + 2 * 12 - 3, x0 = fc.rowY ? 34 : 40;   // (screen.js drawForecast sets rowY)
      if (right) h.textRight(f, 'smallNarrow', s, fc.x + fc.w - x0 - h.width('small', String(u.hit)) - 3, y + 1, TEXT.red);
      else h.text(f, 'smallNarrow', s, fc.x + x0 + h.width('small', String(u.hit)) + 3, y + 1, TEXT.red);
    }
  }
  function statusAi(f, v) { if (v.gx && v.gx.ai) h.text(f, 'smallNarrow', v.gx.ai, 14, 114, TEXT.red); }   // (screen.js draws it on STATUS page 2 now)
  return { under, over, forecastMark, statusAi, halfIcon };
}
