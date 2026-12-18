// pokemonTactics/js/landfit.js -- A PHONE HELD SIDEWAYS: the picture FILLS the screen's height between the two pad columns.
//
// The owner (1.1.10, an Android phone held sideways in fullscreen): "WHY THE FUCK IS IT NOT FULL SCREEN??? WE ALREADY DID THIS!!!". The Arena's own
// sideways fullscreen (pokemonarena/arena.css, "the header is gone, so the pads take the compact sizes and the picture the rest") filled the height;
// this game's touch-pad rebuild (2026-12-15) put 52 px arms in every sideways layout (164 px columns + 12 px gaps), kept a 44 px band under the picture
// for the ROM line and snapped the scale DOWN to a whole number (screenfit.js SNAP, up to 6 %). On a 855x384 phone that left the picture 457x305 css,
// with a 79 px black band under it.
//
// THE RULE (landFit), for the touch pad on a screen wider than tall (screenfit.js fitPicture's landscape):
//   * the picture's room is the whole height the page gives it (the viewport minus the header when there is one and the body's own top / bottom padding,
//     which fullscreen sets to the safe area only), and the width between the columns;
//   * the d-pad arm (and with it the column: 3 arms + 8 px, A / B: arm + 4) is the LARGEST of 52 .. 44 px that still lets the picture fill that height;
//     where even 44 px does not, it is 44 px (Apple's minimum target, the Arena's own compact sideways size) and the picture fills the width instead;
//   * the picture is the exact fit (nearest neighbour, never blurred), not a whole scale under it, cut to whole device pixels;
//   * the ROM line takes no height from it: it sits under the picture only where the picture leaves room for it (`romLine`), else it is hidden.
//
// Import-safe in Node: no DOM (tools/pokemonTactics_landfit_test.mjs).

export const SCREEN_W = 240, SCREEN_H = 160;
export const ARM_MAX = 52, ARM_MIN = 44;
export const COL_EXTRA = 8;           // a column = 3 arms + 2 x 4 px gaps (index.html: width calc(3 * var(--arm) + 8px))
export const PLAY_GAP = 12;           // #play's column-gap between a column and the picture (index.html, G1)
export const FIT_SLACK = 2;           // a hair of room beside the columns, so a rounding of the 1fr middle column never wraps the picture
export const ROM_GAP = 4;             // the ROM line keeps this much clear under the picture

export const colWidth = (arm) => 3 * arm + COL_EXTRA;

/**
 * vw / vh: the viewport (css px). dpr: devicePixelRatio. header: css px above the play area (0 in fullscreen). padTop / padBottom: the body's vertical
 * padding. sideX: the body's left + right padding. romH: the ROM line's height (0 = none). romBottom: its distance from the bottom edge.
 * -> { arm, col, cssW, cssH, k, availW, availH, fills, romLine, band }
 *    fills = the picture takes the full height; band = css px left empty under the picture (the ROM line sits in it when romLine).
 */
export function landFit({ vw, vh, dpr = 1, header = 0, padTop = 0, padBottom = 0, sideX = 16, romH = 0, romBottom = 8 }) {
  const d = dpr > 0 ? dpr : 1;
  const availH = Math.max(SCREEN_H / d, vh - header - padTop - padBottom);
  const widthFor = (arm) => vw - sideX - 2 * (colWidth(arm) + PLAY_GAP) - FIT_SLACK;
  const wantW = (availH * SCREEN_W) / SCREEN_H;
  let arm = ARM_MIN;
  for (let a = ARM_MAX; a >= ARM_MIN; a--) if (widthFor(a) >= wantW - 1e-6) { arm = a; break; }
  const availW = Math.max(SCREEN_W / d, widthFor(arm));
  // the exact fit, cut to whole device pixels (a hair under the room, never over it)
  let devH = Math.floor(Math.min(availH, (availW * SCREEN_H) / SCREEN_W) * d + 1e-6);
  devH = Math.max(SCREEN_H, devH - (devH % 2));                       // an even height keeps the 3:2 width on a whole device pixel
  const devW = (devH * SCREEN_W) / SCREEN_H;
  const cssH = devH / d, cssW = devW / d;
  const band = Math.max(0, vh - padBottom - header - padTop - cssH);
  // the ROM line is absolutely placed `romBottom` above the screen's bottom edge; it shows only where it clears the picture
  const picBottom = padTop + header + cssH;
  const romLine = romH > 0 && picBottom + ROM_GAP <= vh - romBottom - romH;
  return { arm, col: colWidth(arm), cssW, cssH, k: devW / SCREEN_W, availW, availH, fills: availH - cssH < 2 / d + 1e-6, romLine, band };
}
