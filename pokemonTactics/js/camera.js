// pokemonTactics/js/camera.js -- the clamped camera over the stage (plan.md §2 "Map through a clamped camera").
//
// Pure: numbers in, numbers out. A camera is { x, y }: the map pixel at the picture's top-left corner. It never shows past the map's edge (the map is
// larger than the 240x160 picture in both directions on every M1 stage), it keeps the cell it is told to keep in sight at least MARGIN cells from the
// picture's edge, and it glides there at most STEP pixels per tick (whole pixels only, so the map is never resampled).

export const CELL = 16, VIEW_W = 240, VIEW_H = 160;
export const MARGIN = 2;          // cells kept between the followed cell and the picture's edge (where the map allows it)
export const STEP = 4;            // pixels per tick the camera glides

/** The camera clamped to a map of mw x mh cells. */
export function clamp(cam, mw, mh) {
  const maxX = Math.max(0, mw * CELL - VIEW_W), maxY = Math.max(0, mh * CELL - VIEW_H);
  return { x: Math.max(0, Math.min(maxX, Math.round(cam.x))), y: Math.max(0, Math.min(maxY, Math.round(cam.y))) };
}

/** Where the camera must be for cell (cx, cy) to be in sight with MARGIN cells around it, moving as little as possible from `cam`. */
export function follow(cam, cx, cy, mw, mh, margin = MARGIN) {
  let { x, y } = cam;
  const px = cx * CELL, py = cy * CELL, m = margin * CELL;
  if (px - m < x) x = px - m;
  if (px + CELL + m > x + VIEW_W) x = px + CELL + m - VIEW_W;
  if (py - m < y) y = py - m;
  if (py + CELL + m > y + VIEW_H) y = py + CELL + m - VIEW_H;
  return clamp({ x, y }, mw, mh);
}

/** A camera centred on cell (cx, cy), clamped. */
export function centre(cx, cy, mw, mh) {
  return clamp({ x: cx * CELL + CELL / 2 - VIEW_W / 2, y: cy * CELL + CELL / 2 - VIEW_H / 2 }, mw, mh);
}

/** One tick of the glide from `cam` toward `target` (at most `step` px on each axis). */
export function glide(cam, target, step = STEP) {
  const mv = (a, b) => (a < b ? Math.min(b, a + step) : a > b ? Math.max(b, a - step) : a);
  return { x: mv(cam.x, target.x), y: mv(cam.y, target.y) };
}

export const atRest = (cam, target) => cam.x === target.x && cam.y === target.y;
