// pokemonTactics/js/cx_screen.js -- DRAWS charge time and rescue (view.cx, cx_view.js) from the ROM, for screen.js (hooks fenced `// [cx:screen]`).
//
//   const cs = createCxScreen({ ui, h, halfIcon })
//   cs.under(f, v, shadeCell)   on the map, under the units: each pending charge's area (its cells under the GBA's BLDY at ZONE_EVY and a blinking
//                               1 px frame: the ROM text palette's red for a foe's, orange for yours: FFT shows where a charged spell will land), the
//                               cell of a unit that is underground / underwater (a steady frame in its side's colour), the RESCUE / DROP cells
//   cs.map(f, v)                over the units: the DROP ghost (where the carried unit would stand), a carried unit's icon, the danger xN tags
//   cs.over(f, v)               over everything: the CHARGE strip (FFT's turn list: a half-size ROM icon per charging unit and the ROM name of its
//                               move, in side colour), a carried unit's half-size ROM icon over its carrier, the danger zone's xN over a
//                               semi-invulnerable unit of yours a foe can reach, the forecast's reach line, CARRYING + the ROM name under the unit window
// Every colour is ui.TEXT's (the ROM text palette); every picture is the ROM's (windows, fonts, menu icons at half size).

const CELL = 16;
export const ZONE_EVY = 5;
export const PICK_EVY = 10;

export function createCxScreen({ ui, h, halfIcon }) {
  const TEXT = ui.TEXT;
  const frame = (f, x, y, col) => { f.rect(x, y, CELL, 1, col); f.rect(x, y + CELL - 1, CELL, 1, col); f.rect(x, y, 1, CELL, col); f.rect(x + CELL - 1, y, 1, CELL, col); };
  function under(f, v, shadeCell) {
    const X = v.cx; if (!X) return;
    const W = v.map.w, cx = v.cam.x, cy = v.cam.y, at = (c) => [(c % W) * CELL - cx, ((c / W) | 0) * CELL - cy];
    if (X.zones) for (const z of X.zones) for (const c of z.cells) {
      const [x, y] = at(c);
      shadeCell(f, x, y, ZONE_EVY);
      if (z.on) frame(f, x, y, z.side === 0 ? TEXT.orange : TEXT.red);
    }
    if (X.down) for (const d of X.down) { const [x, y] = at(d.cell); shadeCell(f, x, y, ZONE_EVY); frame(f, x, y, d.side === 0 ? TEXT.orange : TEXT.red); frame(f, x + 3, y + 3, d.side === 0 ? TEXT.orange : TEXT.red); }
    if (X.pick) for (const c of X.pick.cells) { const [x, y] = at(c); if (X.pick.on) shadeCell(f, x, y, PICK_EVY); }
  }
  /** A row of strings in the ROM font (red: the foe's / a warning), from x; -> the x after it. */
  function words(f, list, x, y, font, cols) {
    let xx = x;
    list.forEach((s, i) => { h.text(f, font, s, xx, y, cols[i] || TEXT.dark); xx += h.width(font, s) + 4; });
    return xx;
  }
  const rowWidth = (list, font) => list.reduce((a, s) => a + h.width(font, s) + 4, -4);
  /** On the map, over the units (before any window): the DROP ghost, a carried unit's icon over its carrier, the danger zone's xN tags. */
  function map(f, v) {
    const X = v.cx; if (!X) return;
    const cx = v.cam.x, cy = v.cam.y;
    if (X.ghost) { const ic = halfIcon(X.ghost.species); f.blit(16, 16, ic.rgba, X.ghost.x - cx, X.ghost.y - cy); }
    if (X.carry) for (const c of X.carry) { const ic = halfIcon(c.species); f.blit(16, 16, ic.rgba, c.x - cx + 2, c.y - cy - 20); }
    if (X.dangerTags) for (const t of X.dangerTags) { const W = v.map.w, x = (t.cell % W) * CELL - cx, y = ((t.cell / W) | 0) * CELL - cy; h.textCentre(f, 'small', t.words[0], x + 8, y - 22, TEXT.red); }
  }
  function over(f, v) {
    const X = v.cx; if (!X) return;
    const quiet = !v.duel && !v.banner && !v.msg && !v.menu && !v.moves && !v.items && !v.status && !v.forecast && !v.solo && !(v.gx && (v.gx.panel || v.gx.confirm || v.gx.rewind || v.gx.banner)) && !(v.mx && v.mx.banner);
    if (X.strip && X.strip.length && quiet && !X.stripHide) {
      const P = 78, n = Math.min(3, X.strip.length), w = n * P + 2;
      const y = v.gx && v.gx.strip && v.gx.strip.length ? 26 : 4;
      const yy = Number.isFinite(X.stripY) ? X.stripY : v.info && v.info.place === 'top' && v.info.side === 0 ? 160 - 4 - 16 : y;   // (the unit window on the top left: the strip goes down) [uiclear] place.js: X.stripY
      ui.drawWindow(f, 6, yy, w, 16);
      X.strip.slice(0, n).forEach((s, i) => {
        const x0 = 6 + i * P, ic = halfIcon(s.species);
        f.blit(16, 16, ic.rgba, x0, yy);
        h.text(f, 'smallNarrow', h.fitText('smallNarrow', s.move, P - 20), x0 + 17, yy - 1, s.side === 0 ? TEXT.dark : TEXT.red);
        f.rect(x0, yy + 17, 16, 1, s.side === 0 ? TEXT.orange : TEXT.red);
      });
    }
    // the initiative strip's charge entries (genre_screen.js draws the icons): an orange underline under each, as the CHARGE strip marks them
    if (X.stripMarks && v.gx && v.gx.strip && v.gx.strip.length && !v.duel && !v.banner && !v.gx.banner && !v.gx.stripHide) for (const i of X.stripMarks) f.rect(6 + i * 18, (Number.isFinite(v.gx.stripY) ? v.gx.stripY : 4) + 17, 16, 1, TEXT.orange);
    if (X.reach && v.forecast) {
      const g = { x: 44, w: 152, h: 16 }, y = Number.isFinite(X.reach.y) ? X.reach.y : X.reach.top ? v.forecast.y + v.forecast.h + 10 : v.forecast.y - 10 - g.h;   // [uiclear] y: place.js
      const font = 'small', ww = rowWidth(X.reach.words, font);
      ui.drawWindow(f, g.x, y, g.w, g.h);
      const cols = X.reach.charge ? [TEXT.dark] : X.reach.hit ? [TEXT.red, TEXT.dark, TEXT.red] : [TEXT.dark, TEXT.dark];
      words(f, X.reach.words, g.x + Math.floor((g.w - ww) / 2), y - 1, font, cols);
    }
    if (X.infoCarry && v.info) {
      const font = 'smallNarrow', ww = rowWidth(X.infoCarry.words, font) + 4;
      const foe = X.infoCarry.side === 1, x = foe ? 240 - 8 - ww : 8, y = Number.isFinite(X.infoCarry.y) ? X.infoCarry.y : X.infoCarry.place === 'top' ? 10 + 26 + 8 : 160 - 10 - 26 - 8 - 12;   // [uiclear] y: place.js
      ui.drawWindow(f, x, y, ww, 12);
      words(f, X.infoCarry.words, x + 2, y - 3, font, [TEXT.dark, TEXT.dark]);
    }
  }
  return { under, map, over };
}
