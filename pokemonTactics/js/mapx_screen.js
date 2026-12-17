// pokemonTactics/js/mapx_screen.js -- DRAWS the map systems (view.mx, mapx_view.js) from the ROM, for screen.js (hooks fenced `// [mapx:screen]`).
//
//   const xs = createMapxScreen({ ui, h, emotes });
//   xs.map(f, v, shadeCell)   on the map, over its top layer: the FOG (every cell no unit of yours sees, its own ROM pixels under the GBA's BLDY at
//                             FOG_EVY, as the range overlay is drawn), and the WAVE MARK where reinforcements will come: a blinking 1 px frame in the
//                             ROM text palette's red with the ROM's own "!" emote (world.emotes[0]) bobbing over it (Fire Emblem's warning)
//   xs.over(f, v)             the REINFORCEMENTS! / AMBUSH! / FOG OF WAR banner (a ROM window, two lines in the ROM font)
// No colour is invented: TEXT is the ROM text palette, every picture is the ROM's.

const CELL = 16;
export const FOG_EVY = 9;

export function createMapxScreen({ ui, h, emotes }) {
  const TEXT = ui.TEXT;
  function map(f, v, shadeCell) {
    const X = v.mx; if (!X) return;
    const W = v.map.w, cx = v.cam.x, cy = v.cam.y;
    if (X.fog) for (const c of X.fog) shadeCell(f, (c % W) * CELL - cx, ((c / W) | 0) * CELL - cy, FOG_EVY);
    if (X.marks) for (const mk of X.marks) {
      const x = (mk.cell % W) * CELL - cx, y = ((mk.cell / W) | 0) * CELL - cy;
      if (mk.on) { f.rect(x, y, CELL, 1, TEXT.red); f.rect(x, y + CELL - 1, CELL, 1, TEXT.red); f.rect(x, y, 1, CELL, TEXT.red); f.rect(x + CELL - 1, y, 1, CELL, TEXT.red); }
      const em = emotes && emotes[0];
      if (em) f.blit(16, 16, em.frames[mk.on ? 0 : em.frames.length - 1], x, y - 14 - (mk.on ? 1 : 0));
    }
  }
  function over(f, v) {
    const b = v.mx && v.mx.banner; if (!b) return;
    const g = { x: 24, y: Number.isFinite(b.y) ? b.y : 52, w: 192, h: 34 };   // [uiclear] b.y: place.js
    ui.drawWindow(f, g.x, g.y, g.w, g.h);
    h.textCentre(f, h.fitFont(b.lines[0], g.w - 4), b.lines[0], g.x + g.w / 2, g.y + 1, b.red ? TEXT.red : TEXT.dark);
    if (b.lines[1]) h.textCentre(f, h.fitFont(b.lines[1], g.w - 4), b.lines[1], g.x + g.w / 2, g.y + 17);
  }
  return { map, over };
}
