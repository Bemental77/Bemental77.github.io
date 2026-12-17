// pokemonTactics/js/place.js -- ONE PLACEMENT SYSTEM for every box on the battle picture and the formation map (the owner, after the quest tracker went live: "Swapping is
// overlapping shit, sometimes in the battle the map gets covered by ui menu stuff too, it should be transparent when pokemon are behind ui in battle").
//
//   layout(v, { keep, extra })   model.js view() calls it last (the battle); campaign.js calls it again on the formation map with its own boxes
//                                (the title / SWAP WITH? line and the FIGHT / BACK column) as `extra`. It writes where every movable box goes into
//                                the view and lists every box drawn over the map in v.boxes: { id, rects, layer, fixed, see }.
//   seeThrough(f, base, boxes, layer)   screen.js / campaign_screen.js, after drawing: every box with a unit or the cursor under it gets its FILL
//                                blended with the map under it (base: the picture before any box was drawn), so the unit shows through.
//
// THE RULES (README.md "Boxes on the map"):
//   (a) boxes never overlap. Boxes are placed one at a time in a fixed priority (below); a box only takes a slot that touches no box placed
//       before it. A box's rect is its interior plus the ROM window ring (6 px) and everything drawn with it (type badges, held item, tabs).
//   (b) a box never covers the cursor (its cell, the unit on it and the {DOWN} arrow over it), the selected unit, the aimed / hit cells, the two
//       units of an exchange or the unit a formation swap holds: a slot that would is skipped, so the box jumps to the other side or corner first
//       (Fire Emblem's info windows). Among the free slots the one covering the FEWEST units wins; the slot order breaks a tie.
//   (c) a box with ANY unit (ally or foe) or the cursor under it anyway is drawn SEE-THROUGH: its fill (the window's white, a chip's teal: the
//       ROM fill colours covering a fifth of its interior or more; a window's ring is never blended) is blended with the map under it by the GBA's own alpha blend, SEE.eva/16 fill + SEE.evb/16 map; the ROM ring,
//       the text and its shadow, the icons, the badges and the HP bars stay opaque, so the words read the same.
//   (b') nothing a box chooses depends on where the camera IS while it glides: the units a slot would cover are counted where the camera is GOING
//       (v.camGoal), so a unit scrolling under a corner for a frame or two never makes a box swap corners and back (no flicker).
//   (b'') the EXCHANGE is framed first: the model glides the camera to where the message box and the two HP windows fit clear of both units
//       (exchangeCam), and the exchange's steps wait until it is there (model.js) -- the windows open on a picture they do not cover.
//   When a box would still have to cover a kept rect or another box, the boxes placed before it try their other slots (layout's search: one box
//   moved, then two), and the layout covering the LEAST of what is kept wins -- by AREA, not by how many rects a box touches.
//   A movable box with no free slot relaxes by its level: the exchange's windows, the banners, the reason line and the reach line may cover a
//   kept rect or another box; the facing window may cover a kept rect (see-through); the unit window, the terrain window, the turn tag and the
//   formation title are not drawn instead.
//   FIXED boxes -- the ones the input reads where they are (the action / map menu, the move / item lists, the forecast and its FIGHT / BACK, the
//   catch forecast, the facing select, the rewind scrubber, the YES / NO prompt, the result menu) -- are placed by model.js on the side away from
//   the unit (sideMenu, movesGeom, forecastGeom); here they only claim their rects first and go see-through.
//   Priority: fixed boxes, the message box, the formation's FIGHT / BACK and title, the banners, the exchange windows, the unit window, the
//   initiative strips, the turn tag (with the quest tracker's goal row), the terrain window.
//
// Pure ES module (browser + Node). No pixels are invented: this only moves ROM windows and blends ROM colours.

export const RING = 6, PW = 240, PH = 160, CELL = 16;
/** The see-through blend (GBA BLDALPHA, 16ths): the box's fill at eva, the map at evb. */
export const SEE = Object.freeze({ eva: 8, evb: 8 });
const TYPE_BADGE = 34, INFO_W = 120, INFO_H = 26;

export const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const win = (x, y, w, h) => ({ x: x - RING, y: y - RING, w: w + 2 * RING, h: h + 2 * RING, in: { x, y, w, h } });   // `in`: the interior (the see-through blends only there; the ring stays)
const raw = (r) => ({ x: r.x, y: r.y, w: r.w, h: r.h });
const union = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
const onPicture = (r) => r.x >= -1 && r.y >= -2 && r.x + r.w <= PW + 1 && r.y + r.h <= PH + 2;

/** A unit's sprite on the picture: its cell and the 32x32 follower's body above it (the art's empty margins left out). */
export function unitRect(v, u) { return { x: u.x - v.cam.x - 2, y: u.y - v.cam.y - 12, w: CELL + 4, h: CELL + 12 }; }
/** A cell on the picture, with the 16 px of a unit's sprite above it. */
export function cellRect(v, cell) { const W = v.map.w; return { x: (cell % W) * CELL - v.cam.x, y: ((cell / W) | 0) * CELL - v.cam.y - CELL, w: CELL, h: 2 * CELL }; }
/** The cursor: the ROM ring corners around the cell and the {DOWN} arrow over it (over the unit's head when one stands there; screen.js drawMap). */
export function cursorRect(v) {
  if (!v.cursor) return null;
  const x = v.cursor.x - v.cam.x, y = v.cursor.y - v.cam.y, top = y - (v.cursor.unit ? 30 : 16) - 1;     // (- 1: the arrow's pulse)
  return { x: x - 4, y: top, w: CELL + 8, h: y + CELL + 4 - top };
}
export function unitRects(v) { return (v.units || []).filter((u) => u.visible).map((u) => unitRect(v, u)); }
/** A unit's whole 32x32 follower as screen.js draws it (x - 8, y - 16) and its HP gauge under it: a box over ANY of it is drawn see-through (c). */
export function spriteRect(v, u) { return { x: u.x - v.cam.x - 8, y: u.y - v.cam.y - 16, w: 32, h: 34 }; }
/** An exchange unit's cell with its sprite's width (the follower is wider than its cell): what the exchange's boxes keep clear. */
export function wideRect(v, cell) { const r = cellRect(v, cell); return { x: r.x - 6, y: r.y, w: r.w + 12, h: r.h }; }
/** A keep entry (a cell, or { cell, wide }) -> its rect on the picture, or null. */
function keepRect(v, k) {
  const cell = k && typeof k === 'object' ? k.cell : k;
  if (!Number.isInteger(cell) || cell < 0) return null;
  return k && typeof k === 'object' && k.wide ? wideRect(v, cell) : cellRect(v, cell);
}
const area = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** How much of the kept rects the rects cover: per kept rect the share of its area under them (capped at all of it), summed. */
export function keepCover(rs, keep) { let t = 0; for (const k of keep) { const a = k.w * k.h; if (!a) continue; let s = 0; for (const r of rs) s += area(r, k); t += Math.min(1, s / a); } return t; }
/** The area (px) the rects overlap the placed boxes' rects. */
function boxOverlap(rs, placed) { let t = 0; for (const r of rs) for (const p of placed) for (const q of p.rects) t += area(r, q); return t; }

/** The free slot (rule a + b) covering the fewest units; the order breaks a tie; null when every slot is taken. level 1 lets a slot cover a kept
 *  rect (the box then goes see-through: rule c), level 2 lets it touch a placed box too (only a box that must be read: the exchange's HP). A
 *  relaxed slot is ranked by how MUCH of the kept rects it covers (their area: a 4-px clip is not a whole unit), then by how much of the other
 *  boxes it overlaps. ban: candidate indexes not to take (layout's search). */
export function choose(cands, placed, keep, units, level = 0, ban = null) {
  let best = null, bk = null;
  cands.forEach((c, i) => {
    if (ban && ban.has(i)) return;
    if (level && c.onlyFree) return;                             // (the full merge) a candidate offered only when it is free
    const rs = c.rects;
    if (!rs.every(onPicture)) return;
    if (level < 2 && rs.some((r) => placed.some((p) => p.rects.some((q) => hit(r, q))))) return;
    if (level < 1 && rs.some((r) => keep.some((k) => hit(r, k)))) return;
    const n = units.filter((u) => rs.some((r) => hit(r, u))).length;
    const kc = level ? Math.round(keepCover(rs, keep) * 1000) : 0, ov = level > 1 ? boxOverlap(rs, placed) : 0;
    const key = [kc, ov, c.tier | 0, n, i];                      // (relaxed: the least of the kept rects covered first, then the least overlap)
    let less = !bk; for (let j = 0; !less && j < key.length && key[j] <= bk[j]; j++) if (key[j] < bk[j]) less = true;
    if (less) { best = c; bk = key; }
  });
  return best;
}

// ---- the rects of every box, from the view (what screen.js and its layers draw) ----
/** The unit window (screen.js drawInfo) at interior (x, y), docked left or right: the window, the ROM icon over its ring, the type badges on its
 *  inner side, the held item's half icon under them, and the CARRYING line (cx_screen.js) on the side away from the picture's edge. */
const infoW = (info) => (Number.isFinite(info.w) ? info.w : INFO_W);      // (the full merge) model.js infoWidth: the story's 3-digit HP widening
function infoRects(info, x, y, right, carry) {
  const nb = (info.types || []).length, IW = infoW(info);
  let r = { x: x - RING, y: y - 7, w: IW + 2 * RING, h: INFO_H + 7 + RING };
  if (nb) { const bx0 = right ? x - 8 - nb * TYPE_BADGE + 2 : x + IW + 8, bw = nb * TYPE_BADGE - 2; r = union(r, { x: bx0, y: y + 5, w: bw, h: 12 }); }
  if (info.item) r = union(r, { x: right ? x - 8 - 12 : x + IW + 8, y: y + 22, w: 12, h: 12 });
  r.in = { x, y, w: IW, h: INFO_H };
  const rs = [r];
  if (carry) rs.push(win(carry.x, carry.y, carry.w, 12));
  return rs;
}
function infoSlots(v, carryW) {
  const info = v.info, foe = info.side === 1, top0 = info.place === 'top';
  const out = [];
  const ys = [[top0 ? 10 : PH - 10 - INFO_H, 0], [top0 ? PH - 10 - INFO_H : 10, 0], [56, 1], [80, 1]];
  for (let y = 16; y < PH - 10 - INFO_H; y += 2) if (y !== 56 && y !== 80) ys.push([y, 2]);      // (then any row clear of the rest)
  const docks = foe ? [true, false] : [false, true];
  for (const [y, tier] of ys) for (const right of docks) {
    const x = right ? PW - 8 - infoW(info) : 8, up = y < PH / 2;
    const carry = carryW ? { x: right ? PW - 8 - carryW : 8, y: up ? y + INFO_H + 8 : y - 8 - 12, w: carryW } : null;
    out.push({ tier, rects: infoRects(info, x, y, right, carry), set: { x, y, dock: right ? 'right' : 'left', place: up ? 'top' : 'bottom', carry } });
  }
  return out;
}
const MSG_BOTTOM = { x: 0, y: 112, w: PW, h: 48 }, MSG_TOP = { x: 0, y: 0, w: PW, h: 48 };
function msgRects(top, who) {
  const r = top ? MSG_TOP : MSG_BOTTOM;
  if (!who) return [r];
  const py = top ? 48 + 8 : 112 - 6 - 14;
  return [r, win(8, py, 160, 14)];
}
export function menuRects(m) { return [win(m.x, m.y, m.w, m.rows.length * (m.pitch || 16))]; }
export function listRects(l, tab) {
  const rs = [win(l.x, l.y, l.w, l.h), win(l.x + 142 - 8, l.y, 90, l.h)];
  if (tab) { const ty = l.y < 80 ? l.y + l.h + 14 : l.y - 28; rs.push(win(l.x, ty, 96, 14)); }
  return rs;
}
const STRIP_LAB = 28, STRIP_NAME = 64;     // the initiative strip: NEXT (smallNarrow + 3) and the first foe's name (at most 60 + 4), upper bounds

/**
 * Place every box of view `v` (rules above). keep: cells that must stay in sight (the selected unit, the aim, the exchange, the held unit);
 * extra: [{ id, layer, cands: [{ rects, tier, set }], apply(set) }] -- the campaign's own boxes over the map, placed after the fixed ones.
 */
export function layout(v, opts = {}) {
  if (!v || !v.cam || !v.units || !v.map) return v;
  const G = v.gx || {};
  if (v.status || G.panel || G.units || G.overview) { v.boxes = []; return v; }     // a full-picture screen: nothing of the map to keep
  // a box that finds no slot is taken out of the view; each pass starts from the view as the model built it
  const refs = { info: v.info, turnTag: v.turnTag, terrain: G.terrain, carry: v.cx && v.cx.infoCarry };
  const restore = () => { if (refs.info) v.info = refs.info; if (refs.turnTag) v.turnTag = refs.turnTag; if (refs.terrain) G.terrain = refs.terrain; if (refs.carry) v.cx.infoCarry = refs.carry; };
  let last = null;
  const run = (msgTop, ban) => { restore(); const r = pass(v, opts, msgTop, ban); r.msgTop = msgTop; r.ban = ban; last = r; return r; };
  // the message box on the side the model chose; when that leaves a box relaxed or dropped (e.g. the exchange's windows on the two units) and the
  // other side does better, the other side
  let best = run(null, null);
  const tried = [best];
  if (v.msg && v.msgOpts && worse(best, null)) { const b = run(!v.msgOpts.top, null); tried.push(b); if (worse(best, b)) best = b; }
  // THE SEARCH: a box still covers what is kept (or another box) -- the movable boxes placed before it try their other slots, one box, then two
  const bad = (r) => r.kc || r.ov || r.lost;
  if (bad(best)) {
    let frontier = tried.slice(), passes = tried.length;
    for (let depth = 0; depth < 2 && bad(best) && passes < 48; depth++) {
      const next = [];
      for (const r of frontier) {
        for (const id of r.before) {
          if (passes >= 48) break;
          const ban = new Map(r.ban || []); const set = new Set(ban.get(id) || []); set.add(r.chosen[id]); ban.set(id, set);
          const t = run(r.msgTop, ban); passes++; next.push(t);
          if (worse(best, t)) best = t;
          if (!bad(best)) break;
        }
        if (!bad(best)) break;
      }
      frontier = next;
    }
  }
  if (last !== best) run(best.msgTop, best.ban);                     // (the view holds what the last pass wrote)
  return v;
}
/** Is layout result a worse than b? The least of the kept rects covered, then the least overlap, then the fewest boxes dropped, then the fewest
 *  relaxed levels; a tie keeps a (the earlier: the model's side, the slots' own order). b null: is a anything but clean? */
function worse(a, b) {
  if (!b) return !!(a.kc || a.ov || a.lost || a.drops || a.lv);
  const ka = [a.kc, a.ov, a.lost, a.drops, a.lv], kb = [b.kc, b.ov, b.lost, b.drops, b.lv];
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] > kb[i];
  return false;
}
/** The exchange's two windows: side by side over the top or the bottom edge, else one over the other down the left or the right side, else a
 *  middle row. -> [{ rects, tier, set }] (set: the two windows' interior corners) */
function duelCands() {
  const L = 10, R = PW - 10 - 100, cands = [];
  for (const y of [8, PH - 8 - INFO_H]) cands.push({ rects: [one(L, y), one(R, y)], set: [[L, y], [R, y]] });
  for (const x of [L, R]) for (const y0 of [8, PH - 8 - INFO_H - 40, 48]) cands.push({ tier: 1, rects: [one(x, y0), one(x, y0 + 40)], set: [[x, y0], [x, y0 + 40]] });
  for (const y of [56, 80, 34, 100]) cands.push({ tier: 2, rects: [one(L, y), one(R, y)], set: [[L, y], [R, y]] });
  return cands;
}
let DUEL_CANDS = null;                                                // (built once: the candidates depend on nothing in the view)
const duelCandsOnce = () => DUEL_CANDS || (DUEL_CANDS = duelCands());
/** (the full merge) when none of the pairs above is clear, each window on a place of its own, anywhere clear (4 px apart; the left one left of /
 *  above the right one): the story's small rooms (S.S. Anne's deck, Lorelei's) leave no pair above clear of both units, and their maps do not
 *  scroll for exchangeCam to make one. Only places already clear are paired, so this is never a relaxed choice. */
function duelLoose(clear) {
  const free = []; for (let x = 6; x <= PW - 6 - 100; x += 4) for (let y = 8; y <= PH - 8 - INFO_H; y += 4) if (clear(one(x, y))) free.push([x, y]);
  const out = [];
  for (const a of free) for (const b of free) {
    if (b[0] < a[0] || (b[0] === a[0] && b[1] <= a[1])) continue;
    const ra = one(a[0], a[1]), rb = one(b[0], b[1]);
    if (!hit(ra, rb)) out.push({ tier: 3, onlyFree: true, rects: [ra, rb], set: [a, b] });
    if (out.length >= 6000) break;                                   // (enough to choose from: a room this open has a pair above)
  }
  return out;
}
const one = (x, y) => ({ x: x - RING, y: y - 7, w: 100 + 2 * RING, h: INFO_H + 7 + RING, in: { x, y, w: 100, h: INFO_H } });
/**
 * (b'') Where the camera frames an exchange: the camera nearest `cam0` (the one centred on the two units) from which both units are wholly in the
 * picture and the message box and the exchange's two windows fit clear of both (and of each other); cam0 when none does.
 * a, d: the two units' cells as map pixels { x, y }; mw, mh: the map in cells; clampCam: camera.js clamp.
 */
export function exchangeCam(cam0, a, d, mw, mh, clampCam) {
  const offs = [];
  for (const dx of [0, -16, 16, -32, 32, -48, 48, -64, 64, -80, 80]) for (const dy of [0, -16, 16, -32, 32, -48, 48]) offs.push([dx, dy]);
  offs.sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) - (Math.abs(q[0]) + Math.abs(q[1])));
  const seen = new Set(), dc = duelCandsOnce();
  for (const [dx, dy] of offs) {
    const cam = clampCam({ x: cam0.x + dx, y: cam0.y + dy }, mw, mh), k = cam.x + ',' + cam.y;
    if (seen.has(k)) continue; seen.add(k);
    const keep = [a, d].map((p) => ({ x: p.x - cam.x - 6, y: p.y - cam.y - CELL, w: CELL + 12, h: 2 * CELL }));
    if (!keep.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= PW && r.y + r.h <= PH)) continue;
    const fits = [false, true].some((top) => {
      const mr = msgRects(top, null);
      if (mr.some((r) => keep.some((q) => hit(r, q)))) return false;
      return dc.some((c) => c.rects.every((r) => !keep.some((q) => hit(r, q)) && !mr.some((q) => hit(r, q))));
    });
    if (fits) return cam;
  }
  return cam0;
}
/** One placement pass (layout); msgTop: the message box's side forced (null: chosen); ban: id -> candidate indexes not to take.
 *  -> { kc: kept rects covered (thousandths, by area), ov: px of box over box, drops: boxes not drawn, lv: relaxed levels, chosen: id -> the
 *  candidate taken, before: the movable boxes placed before the last one that covers something (the search moves those) } */
function pass(v, { keep: keepCells = [], extra = [] } = {}, msgTop = null, ban = null) {
  const G = v.gx || {};
  const res = { kc: 0, ov: 0, lost: 0, drops: 0, lv: 0, chosen: {}, before: [] };
  const order = [];
  const units = unitRects(v), cur = cursorRect(v);
  // (b') the units a slot would cover, counted where the camera is going (no box swaps corners while it glides)
  const gl = v.camGoal && (v.camGoal.x !== v.cam.x || v.camGoal.y !== v.cam.y) ? unitRects({ ...v, cam: v.camGoal }) : units;
  // (the full merge) the cursor is kept clear where it is drawn AND where the camera is going: on the frame a key moves it the camera has not moved
  // yet, and a cursor judged only where it is put a box in one corner for that frame and in the other for the glide (uiclear BREAK: Victory Road)
  const curGoal = v.camGoal && (v.camGoal.x !== v.cam.x || v.camGoal.y !== v.cam.y) && cur ? cursorRect({ ...v, cam: v.camGoal }) : null;
  const keep = [...(cur ? [cur] : []), ...(curGoal ? [curGoal] : []), ...keepCells.map((k) => keepRect(v, k)).filter(Boolean)];
  const placed = [];
  const fix = (id, rects, layer = 'inner') => placed.push({ id, rects, layer, fixed: true });
  const blame = (id) => { const i = order.indexOf(id); res.before = order.slice(0, i < 0 ? order.length : i).filter((x) => x !== 'msg'); };   // (the message box's side is layout's)
  // levels: how far a box may relax when every slot is taken (0: never -- it is not drawn; 1: over a kept rect, see-through; 2: anywhere)
  const move = (id, cands, apply, layer = 'inner', levels = 0, must = false, more = null) => {   // must: a box whose loss the search tries to avoid; more: its own extra kept rects
    let c = null, lv = 0; const bn = ban && ban.get(id), kp = more && more.length ? [...keep, ...more] : keep;
    for (; lv <= levels && !c; lv++) c = choose(cands, placed, kp, gl, lv, bn);
    if (c) {
      const kc = lv > 1 ? Math.round(keepCover(c.rects, keep) * 1000) : 0, ov = lv > 2 ? boxOverlap(c.rects, placed) : 0;
      placed.push({ id, rects: c.rects, layer, fixed: false, level: lv - 1 }); res.lv += lv - 1; res.kc += kc; res.ov += ov;
      res.chosen[id] = cands.indexOf(c); if (kc || ov) blame(id); order.push(id); apply(c.set);
    } else { res.drops++; if (must) { res.lost++; blame(id); } apply(null); }
    return c;
  };

  // 1. FIXED: placed by the model, read by the input where they are
  if (v.result) { fix('result', [MSG_BOTTOM, ...menuRects(v.result.menu)]); }
  if (G.confirm) fix('confirm', [MSG_BOTTOM, ...menuRects(G.confirm.menu)]);
  if (v.menu) fix('menu', menuRects(v.menu));
  // 1a'. why a menu row is greyed (NO TARGET + the reach): beside its row on the menu's inner side, else beside another row, else under / over it
  if (v.menu && v.menu.why) {
    const M = v.menu, w = M.why, p = M.pitch || 16, n = M.rows.length;
    if (!w.pref) w.pref = { x: w.x, y: w.y };
    const inner = M.x < PW / 2, xs = [w.pref.x, inner ? M.x - 14 - w.w : M.x + M.w + 14], ys = [w.pref.y];
    for (let k = 0; k < n; k++) ys.push(M.y + k * p);
    const cands = []; for (const x of xs) for (const y of ys) cands.push({ rects: [win(x, y, w.w, w.h)], set: { x, y } });
    for (const y of [M.y + n * p + 12, M.y - 12 - w.h]) cands.push({ tier: 1, rects: [win(M.x, y, w.w, w.h)], set: { x: M.x, y } });
    move('why', cands, (s) => { const t = s || w.pref; w.x = t.x; w.y = t.y; }, 'inner', 2);
  }
  if (v.moves) fix('moves', listRects(v.moves, !!v.moves.who));
  if (v.items) fix('items', listRects(v.items, false));
  if (v.forecast) {
    const fc = v.forecast, rs = [win(fc.x, fc.y, fc.w, fc.h), ...(fc.chips || []).map(raw)];
    if (fc.choice) rs.push(win(fc.choice.x + 2, fc.choice.y + 2, fc.choice.w - 4, fc.choice.h - 4));   // (screen.js: a window inside the choice box)
    fix('forecast', rs);
  }
  if (v.catchCast) fix('catch', [win(v.catchCast.x, v.catchCast.y, v.catchCast.w, v.catchCast.h)]);
  if (v.fh && v.fh.chips) fix('facingChips', v.fh.chips.map(raw));
  if (G.rewind) fix('rewind', [win(G.rewind.x, G.rewind.y, G.rewind.w, G.rewind.h)]);

  // 1a. the forecast's reach line (cx: can a foe reach the semi-invulnerable target): beside the forecast, else on the other side of it
  if (v.forecast && v.cx && v.cx.reach) {
    const fc = v.forecast, X = v.cx.reach, ys = [X.top ? fc.y + fc.h + 10 : fc.y - 10 - 16, X.top ? fc.y + fc.h + 32 : fc.y - 32 - 16, X.top ? fc.y - 10 - 16 : fc.y + fc.h + 10];
    move('reach', ys.map((y) => ({ rects: [win(44, y, 152, 16)], set: y })), (y) => { X.y = y === null ? ys[0] : y; }, 'inner', 2);
  }
  // 1b. the facing select's window (its WAIT / BACK chips are fixed): the middle of the picture first, away from the unit and the cell it faces
  if (v.fh && v.fh.win) {
    const g = v.fh.win;
    if (!g.pref) g.pref = { x: g.x, y: g.y };
    const ys = [...new Set([g.pref.y, 26, PH - 26 - 30, 50, 72])], xs = [...new Set([g.pref.x, 8, PW - 8 - g.w])], cands = [];
    for (const y of ys) for (const x of xs) cands.push({ rects: [win(x, y, g.w, g.h)], set: { x, y } });
    for (let y = 8; y <= PH - 8 - g.h; y += 2) for (let x = 8; x <= PW - 8 - g.w; x += 8) cands.push({ tier: 1, rects: [win(x, y, g.w, g.h)], set: { x, y } });   // (then anywhere clear)
    move('facing', cands, (s) => { const t = s || g.pref; g.x = t.x; g.y = t.y; }, 'inner', 1);
  }
  // 2. the message box: the side the model chose (the speaker's), else the other one when the cursor or a kept unit is under it
  if (v.msg && !G.confirm && !v.result) {
    const o = v.msgOpts || (v.msgOpts = {});
    if (o.top0 === undefined) o.top0 = !!o.top;
    const pref = o.top0, cands = (msgTop === null ? [pref, !pref] : [msgTop]).map((t) => ({ rects: msgRects(t, o.who), set: t }));
    const c = choose(cands, placed, keep, []) || choose(cands, placed, keep, [], 1) || cands[0];
    const kc = Math.round(keepCover(c.rects, keep) * 1000);
    if (kc) { res.kc += kc; res.lv++; blame('msg'); }
    placed.push({ id: 'msg', rects: c.rects, layer: 'inner', fixed: false }); order.push('msg');
    o.top = c.set;
  }
  // 3. the campaign's boxes over the formation map (FIGHT / BACK, the title)
  for (const e of extra) move(e.id, e.cands, e.apply, e.layer || 'outer', e.levels | 0);
  // 4. the banners (PLAYER PHASE / the objective / REINFORCEMENTS / VICTORY): the band of the picture covering the fewest units
  const band = (id, b, x, w, hh, ys) => {
    if (!b) return;
    const all = [...ys]; for (let y = 8; y <= PH - 8 - hh; y += 2) if (!all.includes(y)) all.push(y);     // (then any band clear of what is kept)
    move(id, all.map((y, i) => ({ tier: i < ys.length ? 0 : 1, rects: [win(x, y, w, hh)], set: y })), (y) => { b.y = y === null ? ys[0] : y; }, 'inner', 2);
  };
  band('banner', v.banner, 60, 120, 34, [52, 10, PH - 10 - 34, 31, 73]);
  band('gxBanner', G.banner, 24, 192, 34, [52, 10, PH - 10 - 34, 31, 73]);
  band('mxBanner', v.mx && v.mx.banner, 24, 192, 34, [52, 10, PH - 10 - 34, 31, 73]);
  if (v.clear && v.clear.lines) { const hh = 16 * Math.min(3, v.clear.lines.length) + 2; band('clear', v.clear, 32, 176, hh, [44, 10, PH - 10 - hh]); }
  // 5. the exchange's two windows (duelCands; exchangeCam has framed the two units so that they fit), and a unit's own window
  if (v.duel) {
    let cands = duelCandsOnce();
    if (!choose(cands, placed, keep, gl, 0, ban && ban.get('duel'))) cands = [...cands, ...duelLoose((r) => onPicture(r) && !placed.some((p) => p.rects.some((q) => hit(r, q))) && !keep.some((k) => hit(r, k)))];
    const c0 = cands; move('duel', c0, (s) => { v.duel.at = s || c0[0].set; }, 'inner', 2);
  }
  if (v.solo) {
    const xs = v.solo.side === 0 ? [10, PW - 10 - 100] : [PW - 10 - 100, 10], cands = [];
    for (const y of [8, PH - 8 - INFO_H, 48, 88]) for (const x of xs) cands.push({ rects: [one(x, y)], set: [x, y] });
    move('solo', cands, (s) => { v.solo.at = s || cands[0].set; }, 'inner', 2);
  }
  // 6. the unit window (+ its badges, held item and CARRYING line): Fire Emblem's corners, then the middle rows
  if (v.info) {
    const carry = v.cx && v.cx.infoCarry, cw = carry ? Math.min(PW - 16, 4 + 5 * (carry.words || []).reduce((a, w) => a + String(w).length + 1, 0)) : 0;
    move('info', infoSlots(v, cw), (s) => {
      if (!s) { delete v.info; if (carry) delete v.cx.infoCarry; return; }
      Object.assign(v.info, { x: s.x, y: s.y, dock: s.dock, place: s.place });
      if (carry) Object.assign(carry, { x: s.carry.x, y: s.carry.y, side: s.dock === 'right' ? 1 : 0, place: s.place });
    }, 'inner', 0, true);                                            // (no slot clear of the cursor and what is kept, even after the search: not drawn)
  }
  // 7. the initiative strips (genre's NEXT list in the enemy phase, the CHARGE strip): the top or the bottom edge (before the turn tag: what moves next is read first)
  if (G.strip && G.strip.length && !v.duel && !v.banner && !G.banner) {
    const w = STRIP_LAB + G.strip.length * 18 - 2 + STRIP_NAME;      // the window's ring (y - 6) to its ring under the icons' red mark (y + 22)
    move('strip', [4, PH - 22].map((y) => ({ rects: [{ x: 0, y: y - 6, w: w + 12, h: 28, in: { x: 6, y, w, h: 16 } }], set: y })), (y) => { if (y === null) G.stripHide = true; else { G.stripY = y; delete G.stripHide; } });
  }
  const CX = v.cx;
  if (CX && CX.strip && CX.strip.length && !v.duel && !v.banner && !v.msg && !v.menu && !v.moves && !v.items && !v.forecast && !v.solo && !G.panel && !G.confirm && !G.rewind && !G.banner && !(v.mx && v.mx.banner)) {
    const n = Math.min(3, CX.strip.length), w = n * 78 + 2;
    move('cxStrip', [4, 26, PH - 4 - 16, PH - 26 - 16].map((y) => ({ rects: [win(6, y, w, 16)], set: y })), (y) => { if (y === null) CX.stripHide = true; else { CX.stripY = y; delete CX.stripHide; } });
  }
  // 8. the turn tag (TURN / FOES / READY, the quest tracker's goal row over them): the four corners, then just inside a strip on the top or bottom edge
  if (v.turnTag) {
    const t = v.turnTag, w = t.w || 84, th = t.h || 26;
    if (!t.pref) t.pref = { left: !!t.left, top: t.place === 'top' };
    const order = [[t.pref.left, t.pref.top], [t.pref.left, !t.pref.top], [!t.pref.left, t.pref.top], [!t.pref.left, !t.pref.top]];
    const ty = Number.isFinite(t.topY) ? t.topY : 10;                 // (the enemy phase: just under the initiative strip -- model.js)
    const cands = order.map(([l, tp]) => ({ rects: [win(l ? 8 : PW - 8 - w, tp ? ty : PH - 10 - th, w, th)], set: [l, tp, tp ? ty : PH - 10 - th] }));
    for (const [l, tp] of order) { const y = tp ? Math.max(38, ty + 28) : PH - 38 - th; cands.push({ tier: 1, rects: [win(l ? 8 : PW - 8 - w, y, w, th)], set: [l, tp, y] }); }
    move('turnTag', cands, (s) => {
      if (!s) { delete v.turnTag; return; }
      t.left = s[0]; t.place = s[1] ? 'top' : 'bottom'; t.y = s[2];
    }, 'inner', 0, false, t.avoid || null);                           // (also off the tracker's mark and the units of the action being played)
  }
  // 9. the terrain window: a corner, else none (FE drops it when the corners are taken)
  if (G.terrain) {
    const t = G.terrain;
    if (!t.pref) t.pref = { x: t.x, y: t.y };
    const xs = [t.pref.x, t.pref.x === 8 ? PW - 8 - t.w : 8], ys = [t.pref.y, t.pref.y === 10 ? PH - 10 - t.h : 10];
    const cands = []; for (const y of ys) for (const x of xs) cands.push({ rects: [{ ...win(x, y - 4, t.w, t.h + 4), in: { x, y, w: t.w, h: t.h } }], set: { x, y } });
    move('terrain', cands, (s) => { if (!s) delete G.terrain; else { t.x = s.x; t.y = s.y; } });
  }
  // (c) see-through: any unit or the cursor under a box
  const under = [...(v.units || []).filter((u) => u.visible).map((u) => spriteRect(v, u)), ...(cur ? [cur] : [])];   // (c): the whole follower
  v.boxes = placed.map((p) => ({ id: p.id, layer: p.layer, fixed: p.fixed, level: p.level | 0, rects: p.rects, see: p.rects.some((r) => under.some((u) => hit(r, u))) }));
  return res;
}

/** The fill colours of the ROM boxes this ui draws (read off its own drawing, never named): a window's interior, the message box's, the
 *  party-menu chip's panel shades (both states) -- every colour covering a fifth of the chip or more. */
export function fillColours(ui, h, Frame, more = []) {
  const out = new Set(), key = (f, x, y) => { const o = (y * f.width + x) * 4; return (f.rgba[o] << 16) | (f.rgba[o + 1] << 8) | f.rgba[o + 2]; };
  try { const f = new Frame(); ui.drawWindow(f, 20, 20, 40, 30); out.add(key(f, 40, 35)); } catch (_e) { /* no window */ }
  try { const f = new Frame(); h.drawMessage(f, ['']); out.add(key(f, 120, 136)); } catch (_e) { /* no message box */ }
  for (const st of ['normal', 'sel']) {
    try {
      const f = new Frame(); ui.panel(f, 20, 20, 64, 18, st, true);
      const cnt = new Map(); for (let y = 20; y < 38; y++) for (let x = 20; x < 84; x++) { const k = key(f, x, y); cnt.set(k, (cnt.get(k) || 0) + 1); }
      for (const k of fillsOf(cnt)) out.add(k);
    } catch (_e) { /* no panel */ }
  }
  for (const draw of more) {   // a screen's own shaded fills (screen.js: FIGHT / BACK's unchosen chip, the panel through the ROM's dark shade)
    try {
      const f = new Frame(); draw(f, { x: 20, y: 20, w: 64, h: 16 });
      const cnt = new Map(); for (let y = 20; y < 36; y++) for (let x = 20; x < 84; x++) { const k = key(f, x, y); cnt.set(k, (cnt.get(k) || 0) + 1); }
      for (const k of fillsOf(cnt)) out.add(k);
    } catch (_e) { /* not drawable */ }
  }
  out.delete(0);
  return out;
}
/** A box's fill: every colour covering at least a fifth of what the box drew (a window's white; a party-menu chip's two panel shades). */
export function fillsOf(count) {
  let tot = 0; for (const c of count.values()) tot += c;
  const out = new Set(); for (const [k, c] of count) if (c * 5 >= tot) out.add(k);
  return out;
}
/**
 * (c) Draw the boxes of `layer` that have a unit or the cursor under them see-through: inside each rect, every pixel of the box's fill (its
 * colours covering a fifth of what it drew: fillsOf) becomes the GBA alpha blend of that fill and the map (`base`, the picture before any box).
 */
export function seeThrough(f, base, boxes, layer = 'inner', fills = null) {
  if (!base || !boxes) return;
  const B = f.rgba, Wd = f.width || PW, Ht = f.height || PH, { eva, evb } = SEE;
  const bl = (a, b) => { const o = Math.min(31, ((a >> 3) * eva + (b >> 3) * evb) >> 4); return (o << 3) | (o >> 2); };
  for (const b of boxes) {
    if (!b.see || (b.layer || 'inner') !== layer) continue;
    for (const r1 of b.rects) {
      const r0 = r1.in || r1;                                   // a ROM window blends its interior only: its ring stays as drawn
      const x0 = Math.max(0, r0.x | 0), y0 = Math.max(0, r0.y | 0), x1 = Math.min(Wd, (r0.x + r0.w) | 0), y1 = Math.min(Ht, (r0.y + r0.h) | 0);
      const count = new Map();
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const o = (y * Wd + x) * 4; if (B[o] === base[o] && B[o + 1] === base[o + 1] && B[o + 2] === base[o + 2]) continue;
        const k = (B[o] << 16) | (B[o + 1] << 8) | B[o + 2]; count.set(k, (count.get(k) || 0) + 1);
      }
      const own = fillsOf(count), fl = fills ? new Set([...own].filter((k) => fills.has(k))) : own;   // the ROM's fill colours that ARE this box's fill
      if (!fl.size) continue;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const o = (y * Wd + x) * 4; if (!fl.has((B[o] << 16) | (B[o + 1] << 8) | B[o + 2])) continue;
        const r = B[o], g = B[o + 1], b2 = B[o + 2];
        B[o] = bl(r, base[o]); B[o + 1] = bl(g, base[o + 1]); B[o + 2] = bl(b2, base[o + 2]);
      }
    }
  }
}
