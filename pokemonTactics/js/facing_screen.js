// pokemonTactics/js/facing_screen.js -- [fh] DRAWS FACING AND HEIGHT (view.fh, facing_view.js) from the ROM, for screen.js (hooks fenced `// [fh:screen]`).
//
//   const fs = createFacingScreen({ ui, h });
//   fs.under(f, v, shadeCell)   the facing select: the cell BEHIND the unit (where a back attack would come from) blinks darker, as the range overlay
//                               is drawn (the ROM's own pixels under the GBA's BLDY); the ROM cursor ring already sits on the cell it faces (view.cursor)
//   fs.over(f, v)               the facing select's window (FACE UP / the keys) and its WAIT / BACK chips; the terrain window's height (H3 / ANY)
//   fs.forecast(f, fc)          the forecast's marks: BACK+20 / SIDE+10 on a side's CRIT row, HI+10% on its DMG row, in the ROM text palette's red
// The unit's own sprite turning is screen.js's ordinary walker draw (view.units[].dir = its face). No colour is invented: TEXT is the ROM text palette.

const CELL = 16;
export const BACK_EVY = 10;

export function createFacingScreen({ ui, h }) {
  const TEXT = ui.TEXT;
  function under(f, v, shadeCell) {
    const F = v.fh; if (!F || !F.on || !(F.back >= 0)) return;
    const W = v.map.w;
    shadeCell(f, (F.back % W) * CELL - v.cam.x, ((F.back / W) | 0) * CELL - v.cam.y, BACK_EVY);
  }
  function over(f, v) {
    const F = v.fh;
    if (F) {
      const g = F.win;
      ui.drawWindow(f, g.x, g.y, g.w, g.h);
      h.textCentre(f, 'normal', F.lines[0], g.x + g.w / 2, g.y - 2);
      h.textCentre(f, h.fitFont(F.lines[1], g.w - 2, ['small', 'smallNarrow']), F.lines[1], g.x + g.w / 2, g.y + 13, TEXT.dark);
      for (const c of F.chips) h.chip(f, c, c.label, c.on);
    }
    const t = v.gx && v.gx.terrain;
    if (t && t.hgt) h.textRight(f, 'smallNarrow', t.hgt, t.x + t.w - 1, t.y - 3);
  }
  function forecast(f, fc) {
    for (const [u, right] of [[fc.left, false], [fc.right, true]]) {
      if (!u) continue;
      const put = (s, row, val) => {
        const y = fc.y + 14 + row * 12 - 3 + 1, vw = h.width('small', String(val));
        if (right) h.textRight(f, 'smallNarrow', s, fc.x + fc.w - 40 - vw - 3, y, TEXT.red); else h.text(f, 'smallNarrow', s, fc.x + 40 + vw + 3, y, TEXT.red);
      };
      if (u.hiMark && u.dmg) put(u.hiMark, 1, u.dmg[0] === u.dmg[1] ? String(u.dmg[0]) : u.dmg[0] + '-' + u.dmg[1]);
      if (u.fhMark && u.crit !== null && u.crit !== undefined) put(u.fhMark, 3, String(u.crit));
    }
  }
  return { under, over, forecast };
}
