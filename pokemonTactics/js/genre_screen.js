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

export function createGenreScreen({ ui, h, items = null, statusIcon = null, overview = null }) {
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

  function under(f, v, shadeCell) {
    const G = v.gx; if (!G) return;
    const W = v.map.w, cx = v.cam.x, cy = v.cam.y;
    if (G.danger) {
      for (const c of G.danger.cells) shadeCell(f, (c % W) * CELL - cx, ((c / W) | 0) * CELL - cy, DANGER_EVY);
      for (const e of G.danger.edges) {
        const x = (e.c % W) * CELL - cx, y = ((e.c / W) | 0) * CELL - cy;
        if (e.n) f.rect(x, y, CELL, 1, TEXT.red);
        if (e.s) f.rect(x, y + CELL - 1, CELL, 1, TEXT.red);
        if (e.w) f.rect(x, y, 1, CELL, TEXT.red);
        if (e.e) f.rect(x + CELL - 1, y, 1, CELL, TEXT.red);
      }
    }
    if (G.mark && G.mark.on) {
      const x = (G.mark.cell % W) * CELL - cx, y = ((G.mark.cell / W) | 0) * CELL - cy;
      f.rect(x, y, CELL, 1, TEXT.orange); f.rect(x, y + CELL - 1, CELL, 1, TEXT.orange); f.rect(x, y, 1, CELL, TEXT.orange); f.rect(x + CELL - 1, y, 1, CELL, TEXT.orange);
    }
  }

  function banner(f, b) {
    const g = { x: 24, y: 52, w: 192, h: 34 };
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
    if (p.mx && p.mx.length) { let x = p.x + 4; for (const s of p.mx) { h.text(f, 'small', s, x, y, TEXT.red); x += h.width('small', s) + 10; } y += 12; }   // [mapx:screen] FOG OF WAR, REINFORCEMENTS TURN n (genre.js panel.mx): their own row, above the Speed list
    h.text(f, 'smallNarrow', p.speLabel, p.x + 4, y, COL.line);
    y += 15;                                   // (11 put the first row's icon on the label)
    const pitch = 14, rows = Math.max(1, Math.min(6, Math.floor((p.y + p.h - 4 - y) / pitch)));   // (a boss line and a map-rule row leave room for fewer rows)
    p.speed.slice(0, rows * 2).forEach((r, i) => {
      const x = p.x + 2 + ((i / rows) | 0) * 112, yy = y + (i % rows) * pitch;
      const ic = halfIcon(r.species); f.blit(16, 16, ic.rgba, x, yy - 2);
      h.text(f, h.fitFont(r.name, 66, ['small', 'smallNarrow']), h.fitText('smallNarrow', r.name, 66), x + 18, yy - 3, r.side === 0 ? TEXT.dark : TEXT.red);
      h.textRight(f, 'small', String(r.spe), x + 106, yy - 3);
    });
  }
  /** The ROM menu icon at a quarter (every fourth ROM pixel): an 8x8 mark per unit on the 8 px MAP overview. */
  const quarters = new Map();
  function quarterIcon(species) {
    let o = quarters.get(species);
    if (o) return o;
    const f = new Frame(); f.rgba.fill(0);
    ui.drawIcon(f, species, 0, 0, {});
    const rgba = new Uint8Array(8 * 8 * 4);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const s0 = ((y * 4 + 2) * f.width + x * 4 + 2) * 4, d = (y * 8 + x) * 4; rgba[d] = f.rgba[s0]; rgba[d + 1] = f.rgba[s0 + 1]; rgba[d + 2] = f.rgba[s0 + 2]; rgba[d + 3] = f.rgba[s0 + 3]; }
    o = { width: 8, height: 8, rgba }; quarters.set(species, o);
    return o;
  }
  const frame1 = (f, x, y, w, hh, col) => { f.rect(x, y, w, 1, col); f.rect(x, y + hh - 1, w, 1, col); f.rect(x, y, 1, hh, col); f.rect(x + w - 1, y, 1, hh, col); };
  /** The MAP overview: the stage's ROM map at 8 (or 4) px a cell, each unit its ROM icon at half (quarter) size over a 1 px frame in its side's ROM text
   *  colour, the picture's own view as a frame, the cursor blinking. */
  function drawOverview(f, o) {
    f.rect(0, 0, 240, 160, TEXT.dark);
    const step = 16 / o.cell, pic = overview ? overview(step) : null;
    if (pic) f.blit(pic.width, Math.min(pic.height, o.h), pic.rgba, o.x, o.y);       // (rows past the last open row are the map's own border: cut, as the camera cuts them)
    for (const u of o.units) {
      const cx = o.x + (u.cell % o.w0) * o.cell, cy = o.y + ((u.cell / o.w0) | 0) * o.cell;
      if (o.cell >= 8) { const ic = halfIcon(u.species); f.blit(16, 16, ic.rgba, cx - 4, cy - 6); }
      else { const ic = quarterIcon(u.species); f.blit(8, 8, ic.rgba, cx - 2, cy - 3); }
      frame1(f, cx, cy, o.cell, o.cell, u.side === 0 ? (u.done ? COL.line : TEXT.dark) : TEXT.red);
    }
    frame1(f, o.x + Math.round(o.cam.x / step), o.y + Math.round(o.cam.y / step), Math.round(240 / step), Math.round(160 / step), TEXT.orange);   // what the picture shows
    if (o.on) frame1(f, o.x + (o.cursor % o.w0) * o.cell - 1, o.y + ((o.cursor / o.w0) | 0) * o.cell - 1, o.cell + 2, o.cell + 2, TEXT.white);
  }
  /** The UNITS list (Fire Emblem's Unit menu): every unit alive, yours first -- its icon, name, level, HP, status, held item; an acted unit greyed. */
  function drawUnits(f, U) {
    ui.drawWindow(f, U.x, U.y, U.w, U.h);
    h.text(f, 'normal', U.head[0], U.x + 2, U.y - 3);
    h.text(f, 'small', U.head[1], U.x + 120, U.y - 1, TEXT.dark);
    h.text(f, 'small', U.head[2], U.x + 170, U.y - 1, TEXT.red);
    U.rows.forEach((r, i) => {
      const y = U.y + U.top + i * U.pitch;
      const ic = halfIcon(r.species); f.blit(16, 16, ic.rgba, U.x + 10, y - 3);
      if (i === U.cursor) h.text(f, 'small', '{CURSOR}', U.x, y - 3, TEXT.dark);
      const col = r.side === 1 ? TEXT.red : r.done ? COL.line : TEXT.dark;
      h.text(f, h.fitFont(r.name, 70, ['small', 'smallNarrow']), h.fitText('smallNarrow', r.name, 70), U.x + 28, y - 3, col);
      h.text(f, 'small', '{LV}' + r.level, U.x + 100, y - 3, col);
      h.textRight(f, 'small', r.hp + '/' + r.maxHp, U.x + 172, y - 3, col);
      const st = r.st && statusIcon ? statusIcon(r.st) : null;
      if (st) f.blit(st.w, st.h, st.rgba, U.x + 176, y);
      const it = r.item && items ? items.mini(r.item) : null;
      if (it) f.blit(it.width, it.height, it.rgba, U.x + 204, y - 2);
    });
  }
  function over(f, v) {
    const G = v.gx; if (!G) return;
    if (G.overview) { drawOverview(f, G.overview); return; }
    if (G.strip && G.strip.length && !v.duel && !v.banner && !G.banner) {
      ui.drawWindow(f, 6, 4, G.strip.length * 18 - 2, 16);
      G.strip.forEach((s, i) => { const ic = halfIcon(s.species); f.blit(16, 16, ic.rgba, 6 + i * 18, 4); });
      f.rect(6, 21, 16, 2, TEXT.red);                                    // the foe that acts next (initiative.js: the AI's next unit)
    }
    if (G.terrain) {
      const t = G.terrain;
      ui.drawWindow(f, t.x, t.y, t.w, t.h);
      h.text(f, 'small', t.name, t.x + 1, t.y - 4);
      h.text(f, 'smallNarrow', t.def, t.x + 1, t.y + 7);
      h.textRight(f, 'smallNarrow', t.avo, t.x + t.w - 1, t.y + 7);
    }
    if (G.banner) banner(f, G.banner);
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
    if (G.units) drawUnits(f, G.units);
  }
  function forecastMark(f, fc) {
    // [rules:break] BREAK in red on the defender's side, in the free cell right of its HIT / CRIT values (under its icon)
    if (fc.brk) h.textRight(f, 'small', fc.brk, fc.x + fc.w - 3, fc.y + 14 + 3 * 12 - 3, TEXT.red);
    for (const [u, right] of [[fc.left, false], [fc.right, true]]) {
      if (!u || !u.terr || u.hit === null || u.hit === undefined) continue;
      const s = word('txMinus', { n: u.terr }), y = fc.y + 14 + 2 * 12 - 3;
      if (right) h.textRight(f, 'smallNarrow', s, fc.x + fc.w - 40 - h.width('small', String(u.hit)) - 3, y + 1, TEXT.red);
      else h.text(f, 'smallNarrow', s, fc.x + 40 + h.width('small', String(u.hit)) + 3, y + 1, TEXT.red);
    }
  }
  function statusAi(f, v) { if (v.gx && v.gx.ai) h.text(f, 'smallNarrow', v.gx.ai, 150, 36, TEXT.red); }
  return { under, over, forecastMark, statusAi, halfIcon };
}
