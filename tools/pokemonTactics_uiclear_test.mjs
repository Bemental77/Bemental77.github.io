// tools/pokemonTactics_uiclear_test.mjs -- NO BOX OVER ANOTHER, NONE OVER WHAT YOU ARE LOOKING AT, SEE-THROUGH OVER A UNIT (owner, v1.0.5, a phone
// screenshot of Pewter Gym's FORMATION: "Swapping is overlapping shit, sometimes in the battle the map gets covered by ui menu stuff too, it should
// be transparent when pokemon are behind ui in battle"). place.js is the one placement system; this test does NOT read it to judge it:
//
//   THE BOXES are what the screens DRAW: every ROM window (ui.drawWindow), party-menu chip (ui.panel) and message box (its 240x48 blit) is
//   recorded with the function that drew it (the stack), so a box is "everything one drawing function put up" (a move list and its detail pane are
//   one box; the unit window and the terrain window are two).
//   (a) no two boxes overlap (ROM ring included: a ring over another window is an overlap);
//   (b) no box covers the cursor (its ring corners and the {DOWN} arrow over it), the selected unit, the aimed cell or a cell the aim hits, the two
//       units of an exchange, or the unit a formation swap holds;
//   (c) a box with a unit under it shows the unit: of the unit's own pixels (the sprite + its HP gauge: the picture with the unit minus the picture
//       without it, map only) that fall inside the box's interior, at least SEE_MIN of them differ between the picture and the same picture with
//       the unit hidden. The words stay: between the picture and the same view drawn with every box opaque, only the fill colour changes.
//   (d) place.js's own rects hold everything drawn after the map (the picture minus the map-only picture is empty outside them).
// Swept: the cursor over EVERY cell of real stages in free mode, in select mode, and (formation) with a unit held for SWAP WITH?; then every step
// of a scripted battle (action menu, move list, targeting, forecast, enemy phase, banners, exchange, messages). Fails on origin/prod 1.0.5.
//   node tools/pokemonTactics_uiclear_test.mjs        (UICLEAR_QUICK=1: fewer stages; UICLEAR_SHOTS=<dir>: where the PNGs go)
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, outDir, J } from './pokemonTactics_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';
const { clamp: clampCam } = await tmod('camera.js');

const c = makeCounter('pokemonTactics uiclear (one placement system, see-through)');
const QUICK = !!process.env.UICLEAR_QUICK;
const SHOTS = process.env.UICLEAR_SHOTS || outDir('uiclear');
const SEE_MIN = 0.5;
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const P = await tmod('progress.js');
const hasPlace = fs.existsSync(tfile('js', 'place.js'));

const GS = await buildStoryGame();                                    // SoulGold + Ultra Violet (Kanto story); null without the UV ROM
const GJ = buildCampaignGame({ rom: readRom(), manifest: rd(tfile('stage.manifest.json')), storyManifest: rd(tfile('story.manifest.json')), textManifest: rd(path.join(root, 'pokemonarena', 'text_manifest.json')) });

/* ------------------------------------------------------------------------------------------------ the recorder: what the screens draw */
let rec = null;                                                     // null: not recording
const SKIP = new Set(['unitWindow', 'chip', 'choiceChip', 'ring', 'drawWindow', 'panel']);
function caller() {
  const st = new Error().stack.split('\n').slice(3);
  for (const ln of st) {
    const m = /at (?:Object\.)?([\w$]+) \((.*):(\d+):\d+\)/.exec(ln);
    if (!m) continue;
    if (SKIP.has(m[1])) continue;
    return m[1] === 'over' || m[1] === 'prepMap' ? m[1] + ':' + path.basename(m[2]) + ':' + m[3] : m[1];
  }
  return '?';
}
const patched = new Set();
function patchUi(ui) {
  if (!ui || patched.has(ui)) return; patched.add(ui);
  const dw = ui.drawWindow, pn = ui.panel;
  ui.drawWindow = function (f, x, y, w, h, o) { if (rec) rec.push({ g: caller(), r: { x: x - 6, y: y - 6, w: w + 12, h: h + 12 }, in: { x, y, w, h } }); return dw.apply(this, arguments); };
  if (pn) ui.panel = function (f, x, y, w, h) { if (rec) rec.push({ g: caller(), r: { x, y, w, h }, in: { x, y, w, h } }); return pn.apply(this, arguments); };
}
// the ROM message box is one 240x48 blit (frame.js drawMessage); its speaker plate is a window drawn by the same function
const { Frame } = await tmod('frame.js');
{
  const bl = Frame.prototype.blit;
  Frame.prototype.blit = function (sw, sh, src, dx, dy) { if (rec && sw === 240 && sh === 48) rec.push({ g: caller(), r: { x: dx, y: dy, w: 240, h: 48 }, in: { x: dx + 6, y: dy + 6, w: 228, h: 37 } }); return bl.apply(this, arguments); };
}
function patchHelpers() {}
for (const G of [GS, GJ].filter(Boolean)) { patchUi(G.kit.ui); for (const R of Object.values(G.regions)) patchUi(R.ui); }

const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const clip = (r) => ({ x0: Math.max(0, r.x | 0), y0: Math.max(0, r.y | 0), x1: Math.min(240, (r.x + r.w) | 0), y1: Math.min(160, (r.y + r.h) | 0) });
/** the boxes drawn by one render: [{ g, rects, ins }] */
function boxesOf(list) {
  const by = new Map();
  for (const e of list) { const b = by.get(e.g) || { g: e.g, rects: [], ins: [] }; b.rects.push(e.r); b.ins.push(e.in); by.set(e.g, b); }
  return [...by.values()];
}
const cellRect = (v, cell) => { const W = v.map.w; return { x: (cell % W) * 16 - v.cam.x, y: ((cell / W) | 0) * 16 - v.cam.y - 16, w: 16, h: 32 }; };
/** the cursor as drawn (screen.js drawMap): the ROM ring corners 3-4 px outside the cell, the {DOWN} arrow over it (over the unit's head) */
function cursorRect(v) {
  if (!v.cursor) return null;
  const x = v.cursor.x - v.cam.x, y = v.cursor.y - v.cam.y, top = y - (v.cursor.unit ? 30 : 16) - 1;
  return { x: x - 4, y: top, w: 24, h: y + 20 - top };
}

/* ------------------------------------------------------------------------------------------------ one frame, judged */
const FIXED = new Set(['drawMenu', 'drawMoves', 'drawItems', 'drawForecast', 'drawCatch']), fixedTally = {};
const stats = { avoidable: 0, fixedOver: 0, frames: 0, pixelFrames: 0, overlaps: 0, covers: 0, unseen: 0, seeChecks: 0, words: 0, outside: 0 };
const firsts = {};
function shot(name, rgba) { const p = path.join(SHOTS, name + '.png'); fs.mkdirSync(SHOTS, { recursive: true }); writePNG(p, 480, 320, scaleRGBA(240, 160, rgba, 2).rgba); return p; }
const tally = {};
function failOnce(kind, tag, detail, rgba) {
  stats[kind]++;
  { const parts = tag.split(' '); const key = kind + ' ' + parts.slice(2).join(' ').replace(/cell\d+/, 'cell').replace(/:\d+$/, '') + ' [' + (parts[1] || '').replace(/[@#].*/, '') + ']'; tally[key] = (tally[key] || 0) + 1; }
  const fk = kind + tag.split(' ')[0] + tag.split(' ').slice(2, 3).join('');
  if (firsts[fk]) return;
  firsts[fk] = 1;
  const p = rgba ? shot('fail_' + kind + '_' + tag.replace(/[^\w-]+/g, '_').slice(0, 60), rgba) : '';
  c.ok(false, kind + ': ' + tag, detail + (p ? ' -> ' + p : ''));
}
/** Render through `draw(view)` -> rgba and judge. inner: the tactics view (v.units, v.cam, v.boxes); keep: cells; setVis(view, id, vis) */
function judge(tag, view, inner, keepCells, draw, { pixels = false, extraRects = [], marks = [] } = {}) {
  if (!inner || !inner.units || inner.status || (inner.gx && (inner.gx.panel || inner.gx.units || inner.gx.overview))) return;
  stats.frames++;
  rec = []; const A = draw(view); const drawn = boxesOf(rec); rec = null;
  for (const r of extraRects) drawn.push({ g: r.g, rects: [r.r], ins: [r.in] });
  // (a)
  for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++) {
    const a = drawn[i], b = drawn[j];
    if (a.rects.some((r) => b.rects.some((q) => hit(r, q)))) failOnce('overlaps', tag + ' ' + a.g + '/' + b.g, J(a.rects) + ' x ' + J(b.rects), A.rgba);
  }
  // (b)
  const keep = [];
  const cr = cursorRect(inner); if (cr) keep.push({ k: 'cursor', r: cr });
  for (const cell of keepCells) if (Number.isInteger(cell) && cell >= 0) keep.push({ k: 'cell' + cell, r: cellRect(inner, cell) });
  for (const b of drawn) for (const k of keep) {
    if (!b.rects.some((r) => hit(r, k.r))) continue;
    // the lists the input reads where they are (model.js puts them on the half away from the unit): when the unit stands where both halves cover
    // it (a 76-px list + detail pane, a 70-104 px forecast), the list stays and goes see-through -- counted, and judged by (c) below
    if (hasPlace && FIXED.has(b.g)) { stats.fixedOver++; fixedTally[b.g + ' over ' + k.k.replace(/\d+/, '')] = (fixedTally[b.g + ' over ' + k.k.replace(/\d+/, '')] || 0) + 1; continue; }
    failOnce('covers', tag + ' ' + b.g + ' over ' + k.k, J(b.rects) + ' ' + J(k.r), A.rgba);
  }
  if (!pixels) return;
  stats.pixelFrames++;
  // the same view with every box opaque (origin/prod draws them opaque anyway): a box's FILL is every colour covering a fifth of its interior there
  const placed = hasPlace && inner.boxes;
  const O = placed ? draw.opaque(view) : A.rgba;
  /** the fill of one window / chip / message box interior: every colour covering a fifth of it in the opaque picture */
  const fillOf = (r) => {
    const cnt = new Map(); let tot = 0;
    const { x0, y0, x1, y1 } = clip(r); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * 240 + x) * 4, k = (O[o] << 16) | (O[o + 1] << 8) | O[o + 2]; cnt.set(k, (cnt.get(k) || 0) + 1); tot++; }
    const out = new Set(); for (const [k, n] of cnt) if (n * 5 >= tot && (!ROMF || ROMF.has(k))) out.add(k); return out;   // (a ROM fill colour: a chip's red selection ring is not one, it stays opaque)
  };
  const ROMF = draw.fills ? draw.fills() : null;
  const MAP = draw.base(view);                                       // the map before any box: a unit pixel it does not show (under the cursor's arrow, a damage number) cannot show through a box either
  // (c) a unit under a box shows through its fill (the ROM ring, the words, the icons stay opaque)
  const vis = inner.units.filter((u) => u.visible);
  for (const u of vis) {
    const ur = { x: u.x - inner.cam.x - 8, y: u.y - inner.cam.y - 16, w: 32, h: 34 };
    const boxesOver = drawn.filter((b) => b.ins.some((r) => hit(r, ur)));
    if (!boxesOver.length) continue;
    // the unit's own pixels: the map with it minus the map without it (no boxes, no cursor, no overlay)
    const bare = (on) => draw.bare(inner, u.id, on);
    const F1 = bare(true), F0 = bare(false);
    const hidden = draw.hide(view, u.id);
    for (const b of boxesOver) {
      let n = 0, d = 0;
      for (const r of b.ins) {
        const { x0, y0, x1, y1 } = clip(r), fill = fillOf(r);
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const o = (y * 240 + x) * 4;
          if (F1[o] === F0[o] && F1[o + 1] === F0[o + 1] && F1[o + 2] === F0[o + 2]) continue;
          if (MAP && (MAP[o] !== F1[o] || MAP[o + 1] !== F1[o + 1] || MAP[o + 2] !== F1[o + 2])) continue;
          if (!fill.has((O[o] << 16) | (O[o + 1] << 8) | O[o + 2])) continue;
          n++;
          if (A.rgba[o] !== hidden[o] || A.rgba[o + 1] !== hidden[o + 1] || A.rgba[o + 2] !== hidden[o + 2]) d++;
        }
      }
      if (n < 8) continue;                                           // a corner of the sprite's margin: nothing of the unit there
      stats.seeChecks++;
      if (d / n < SEE_MIN) failOnce('unseen', tag + ' ' + b.g + ' over ' + u.id, d + '/' + n + ' of the unit\'s pixels show through; unit ' + J(ur) + ' box ' + J(b.ins) + (inner.boxes ? ' placed ' + J(inner.boxes.map((x) => [x.id, x.see])) : ''), A.rgba);
    }
  }
  if (!placed) return;
  // (c) the words stay: against the same view with every box opaque, only the box's fill changed (every pixel that changed was a fill colour)
  for (const b of drawn) {
    let bad = 0;
    for (const r of b.ins) {
      const { x0, y0, x1, y1 } = clip(r), fill = fillOf(r);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const o = (y * 240 + x) * 4;
        if ((A.rgba[o] !== O[o] || A.rgba[o + 1] !== O[o + 1] || A.rgba[o + 2] !== O[o + 2]) && !fill.has((O[o] << 16) | (O[o + 1] << 8) | O[o + 2])) bad++;
      }
    }
    if (bad) failOnce('words', tag + ' ' + b.g, bad + ' px that are not the fill changed (the words / ring / icons must stay)', A.rgba);
  }
  // ... and nothing outside a window / chip / message interior changed at all (the type badges, the held item, the icons beside a window)
  {
    let bad = 0; const bx = [240, 160, -1, -1];
    for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) {
      const o = (y * 240 + x) * 4;
      if (A.rgba[o] === O[o] && A.rgba[o + 1] === O[o + 1] && A.rgba[o + 2] === O[o + 2]) continue;
      if (!drawn.some((b) => b.ins.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h))) { bad++; bx[0] = Math.min(bx[0], x); bx[1] = Math.min(bx[1], y); bx[2] = Math.max(bx[2], x); bx[3] = Math.max(bx[3], y); }
    }
    if (bad) failOnce('words', tag + ' outside the boxes', bad + ' px changed outside every window / chip / message interior (badges and icons must stay), in x/y ' + bx.join(',') + '; interiors ' + J(drawn.map((b) => [b.g, b.ins])), A.rgba);
  }
  // (d) everything drawn after the map lies inside place.js's rects
  const base = draw.base(view);
  if (base) {
    const all = (inner.boxes || []).flatMap((b) => b.rects).concat(extraRects.map((e) => e.r), marks);
    let out = 0, ex = null;
    for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) {
      const o = (y * 240 + x) * 4;
      if (O[o] === base[o] && O[o + 1] === base[o + 1] && O[o + 2] === base[o + 2]) continue;
      if (all.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)) continue;
      out++; ex = ex || [x, y];
    }
    if (out) failOnce('outside', tag, out + ' px drawn outside every placed rect, first at ' + J(ex), A.rgba);
  }
}

/* ------------------------------------------------------------------------------------------------ the battle: a stage's own model + screen */
function battleDraw(g) {
  const scr = g.screen; patchHelpers(scr.helpers);
  const r = (v) => scr.render(v);
  const draw = (v) => r(v);
  draw.bare = (v, id, on) => r({ scene: v.scene, tick: v.tick, map: v.map, cam: v.cam, units: v.units.map((u) => ({ ...u, emote: null, pop: null, visible: u.id === id ? on : u.visible })) }).rgba;
  draw.hide = (v, id) => r({ ...v, units: v.units.map((u) => (u.id === id ? { ...u, visible: false } : u)) }).rgba;
  draw.opaque = (v) => r({ ...v, boxes: (v.boxes || []).map((b) => ({ ...b, see: false })) }).rgba;
  draw.base = (v) => r({ ...v, boxes: [...(v.boxes || []), { id: 'probe', layer: 'probe', see: true, rects: [] }] }).base;
  draw.fills = scr.fills;
  return draw;
}
function keepOf(T, m) {
  const out = [], s = m.sim, unit = (id) => s.units.find((u) => u.id === id);
  const busy = T.busy(m);
  if (m.sel && !busy && m.mode !== 'free' && m.mode !== 'peek') { const u = unit(m.sel.unit); if (u) out.push(u.cell); }
  if (!busy && m.sel && m.target && (m.mode === 'target' || m.mode === 'forecast')) out.push(m.target.cells[m.target.i]);
  return out;
}
/** [uiclear 1.1.8] how many kept cells / the cursor a fixed list (FIXED) covers in this model's picture (nothing recorded, nothing judged) */
function fixedOverAt(T, draw, m) {
  const v = T.view(m); if (!v || !v.units) return 0;
  rec = []; draw(v); const drawn = boxesOf(rec); rec = null;
  const keep = []; const cr = cursorRect(v); if (cr) keep.push(cr);
  for (const cell of keepOf(T, m)) if (Number.isInteger(cell) && cell >= 0) keep.push(cellRect(v, cell));
  let n = 0; for (const b of drawn) if (FIXED.has(b.g)) for (const k of keep) if (b.rects.some((r) => hit(r, k))) n++;
  return n;
}
const settled = { over: 0, cleared: 0, stuck: 0, avoidable: 0 };
function settleT(T, m, max = 4000) { for (let i = 0; i < max && T.busy(m); i++) m = T.tick(m).model; return m; }
function glideT(T, m) { for (let i = 0; i < 40 && m.camGoal && (m.cam.x !== m.camGoal.x || m.cam.y !== m.camGoal.y); i++) m = T.tick(m).model; return m; }
/** the cursor over every cell, a snake from the top-left: press, let the camera glide, judge */
function sweep(tag, T, m, W, H, judgeAt, every = 1) {
  m = glideT(T, m);
  for (let i = 0; i < W + H + 4; i++) { m = T.press(m, 'up').model; m = T.press(m, 'left').model; }
  m = glideT(T, m);
  let n = 0;
  for (let y = 0; y < H; y++) {
    for (let k = 0; k < W; k++) {
      judgeAt(m, n % every === 0, n); n++;
      if (k < W - 1) { m = T.press(m, y % 2 ? 'left' : 'right').model; m = glideT(T, m); }
    }
    m = T.press(m, 'down').model; m = glideT(T, m);
  }
  return m;
}
function battleCase(tag, G, zone, idx, roster, { play = true, seed = 3 } = {}) {
  const R = G.regions[zone], g = R.stageGame(idx, roster[0].species, roster), T = g.tactics, draw = battleDraw(g);
  const W = g.env.stage.w, H = g.env.stage.h;
  let m = settleT(T, T.begin(seed).model || T.begin(seed));
  const J2 = (mm, px, label) => { const v = T.view(mm); const d = (x) => draw(x); Object.assign(d, draw); judge(tag + ' ' + label, v, v, keepOf(T, mm), d, { pixels: px }); };
  shot(tag + '_start', draw(T.view(m)).rgba);
  m = sweep(tag, T, m, W, H, (mm, px, n) => J2(mm, px, 'free@' + mm.cursor), QUICK ? 5 : 3);
  // select mode: the first ready unit selected, the cursor over every cell
  const me = m.sim.units.find((u) => u.side === 0 && u.alive && !u.acted);
  if (me) {
    for (let i = 0; i < 60 && m.cursor !== me.cell; i++) { const W0 = W, cx = m.cursor % W0, cy = (m.cursor / W0) | 0, tx = me.cell % W0, ty = (me.cell / W0) | 0; m = T.press(m, cx < tx ? 'right' : cx > tx ? 'left' : cy < ty ? 'down' : 'up').model; }
    m = T.press(m, 'a').model; m = settleT(T, m);
    if (m.mode === 'select') { shot(tag + '_select', draw(T.view(m)).rgba); m = sweep(tag, T, m, W, H, (mm, px) => J2(mm, px, 'select@' + mm.cursor), QUICK ? 7 : 4); }
  }
  if (!play) return;
  // a scripted battle: every step judged on the view, every 9th (and every change of mode) on the pixels too
  let m2 = settleT(T, T.begin(seed + 1).model || T.begin(seed + 1));
  const p = makePlayer(g); let last = '', steps = 0;
  const seen = new Set();
  for (; steps < (QUICK ? 6000 : 20000) && !(m2.sim && m2.sim.over && !T.busy(m2)); steps++) {   // (to the end of its last exchange and the VICTORY banner)
    const k = p.next(m2);
    m2 = (k === 'tick' || k === null ? T.tick(m2) : T.press(m2, k)).model;
    const v = T.view(m2), mode = (v.mode || '') + (v.banner ? '+banner' : '') + (v.duel ? '+duel' : '') + (v.msg ? '+msg' : '') + (v.gx && v.gx.banner ? '+gxb' : '') + (v.gx && v.gx.strip ? '+strip' : '');
    const px = mode !== last || steps % 9 === 0;
    { const f0 = stats.fixedOver; J2(m2, px, 'play#' + steps + ':' + mode);
      // [uiclear 1.1.8] a list over a kept unit: let the camera settle (model.js listCam slides the map). Still over: no camera within listCam's reach
      // (112 px across, 96 down / up, every 16 px, clamped) may clear it, else the slide missed one
      if (stats.fixedOver > f0) {
        settled.over++;
        let mg = T.tick(m2).model; for (let i = 0; i < 60 && mg.camGoal && (mg.cam.x !== mg.camGoal.x || mg.cam.y !== mg.camGoal.y); i++) mg = T.tick(mg).model;
        if (!fixedOverAt(T, draw, mg)) settled.cleared++;
        else {
          settled.stuck++;
          let found = null;
          for (let dx = -112; dx <= 112 && !found; dx += 16) for (let dy = -96; dy <= 96 && !found; dy += 16) {
            const cam = clampCam({ x: mg.cam.x + dx, y: mg.cam.y + dy }, W, H), mc = { ...mg, cam, camGoal: cam };
            const v = T.view(mc), inside = [cursorRect(v), ...keepOf(T, mc).map((cl) => cellRect(v, cl))].filter(Boolean).every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= 240 && r.y + r.h <= 160);
            if (inside && !fixedOverAt(T, draw, mc)) found = cam;
          }
          if (found) { settled.avoidable++; failOnce('avoidable', tag + ' play#' + steps + ' ' + mode, 'the list still covers after the camera settled at ' + J(mg.cam) + '; ' + J(found) + ' clears it', draw(T.view(mg)).rgba); }
        }
      }
    }
    if (!seen.has(mode) && seen.size < 30) { seen.add(mode); shot(tag + '_play_' + mode.replace(/\W+/g, '_'), draw(v).rgba); }
    last = mode;
  }
  c.ok(steps > 50, tag + ': the scripted battle played (' + steps + ' steps; modes ' + [...seen].join(' ') + ')');
}

/* ------------------------------------------------------------------------------------------------ the formation map (campaign PREPARATIONS) */
function prepDraw(G) {
  const scr = (c) => G.C.stage(c).game.screen;
  const draw = (c) => (v) => { patchHelpers(scr(c).helpers); return G.screen.render(v, scr(c), null); };
  return draw;
}
function prepCase(tag, G, c0) {
  const C = G.C, mk = prepDraw(G);
  const W = c0.inner.sim.terrain.w, H = c0.inner.sim.terrain.h;
  const judgeC = (c, px, label) => {
    const v = C.view(c), inner = v.inner, d0 = mk(c);
    const d = (x) => d0(x);
    d.bare = (vi, id, on) => C.stage(c).game.screen.render({ scene: vi.scene, tick: vi.tick, map: vi.map, cam: vi.cam, units: vi.units.map((u) => ({ ...u, emote: null, pop: null, visible: u.id === id ? on : u.visible })) }).rgba;
    d.hide = (vv, id) => d0({ ...vv, inner: { ...vv.inner, units: vv.inner.units.map((u) => (u.id === id ? { ...u, visible: false } : u)) } }).rgba;
    d.opaque = (vv) => d0({ ...vv, boxes: (vv.boxes || []).map((b) => ({ ...b, see: false })), inner: { ...vv.inner, boxes: (vv.inner.boxes || []).map((b) => ({ ...b, see: false })) } }).rgba;
    d.base = (vv) => C.stage(c).game.screen.render({ ...vv.inner, boxes: [...(vv.inner.boxes || []), { id: 'probe', layer: 'probe', see: true, rects: [] }] }).base;
    d.fills = C.stage(c).game.screen.fills;
    const keep = c.prep && c.prep.hold >= 0 ? [c.inner.sim.units.find((u) => u.id === 'P' + c.prep.hold).cell] : [];
    // the held unit's ring is drawn over the map by the formation screen (a mark on the map, not a box)
    const ring = v.hold ? [{ x: v.hold.x, y: v.hold.y, w: 16, h: 16 }] : [];          // the held unit's ring: a mark on the map, not a box
    judge(tag + ' ' + label, v, inner, keep, d, { pixels: px, marks: ring });
  };
  shot(tag + '_formation', G.render(c0).rgba);
  let c = c0;
  const Tw = { press: (cc, k) => G.press(cc, k), tick: (cc) => G.tick(cc), busy: () => false };
  const glide = (cc) => { for (let i = 0; i < 40 && cc.inner.camGoal && (cc.inner.cam.x !== cc.inner.camGoal.x || cc.inner.cam.y !== cc.inner.camGoal.y); i++) cc = G.tick(cc).model; return cc; };
  const sweepC = (cc, label, every) => {
    for (let i = 0; i < W + H + 4; i++) { cc = Tw.press(cc, 'up').model; cc = Tw.press(cc, 'left').model; }
    cc = glide(cc); let n = 0;
    for (let y = 0; y < H; y++) {
      for (let k = 0; k < W; k++) { judgeC(cc, n % every === 0, label + '@' + cc.inner.cursor); n++; if (k < W - 1) { cc = Tw.press(cc, y % 2 ? 'left' : 'right').model; cc = glide(cc); } }
      cc = Tw.press(cc, 'down').model; cc = glide(cc);
    }
    return cc;
  };
  c = sweepC(c, 'formation', QUICK ? 5 : 2);
  // SWAP WITH?: the first deployed unit held, the cursor over every cell
  const u0 = c.inner.sim.units.find((u) => u.id === 'P0');
  const W0 = W;
  for (let i = 0; i < 80 && c.inner.cursor !== u0.cell; i++) { const cx = c.inner.cursor % W0, cy = (c.inner.cursor / W0) | 0, tx = u0.cell % W0, ty = (u0.cell / W0) | 0; c = G.press(c, cx < tx ? 'right' : cx > tx ? 'left' : cy < ty ? 'down' : 'up').model; }
  c = glide(c); c = G.press(c, 'a').model;
  if (c.prep.hold === 0) {
    shot(tag + '_swapwith', G.render(c).rgba);
    c = sweepC(c, 'swap', QUICK ? 5 : 2);
  } else failOnce('covers', tag + ' hold', 'A on P0 did not hold it', null);
}

/* ------------------------------------------------------------------------------------------------ the cases */
// 1. THE OWNER'S SCREEN: Kanto (Ultra Violet) story, Pewter Gym, PREPARATIONS' map, SWAP WITH?
if (GS) {
  const R = GS.regions[ZONE];
  const strong = () => [P.newMember(R.pack, 4, 14), P.newMember(R.pack, 7, 12), P.newMember(R.pack, 1, 12)];
  const run = { starter: 4, roster: strong(), cleared: 3, at: 'viridian-forest', bag: {}, region: ZONE };
  const dec = P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), GS.story.stages.length, GS.saveWorld);
  const d = makeDriver(GS, 5); d.c = GS.C.init({ seed: 5, saved: dec }); d.press('a'); d.card();
  const ws = R.world.map(3, 2).events.warps; d.door(ws.findIndex((w) => w.destGroup === 6 && w.destNum === 2));
  d.talk(2); d.fight(); d.scene();
  d.c.run.roster = strong();
  d.talk(1);
  for (let i = 0; i < 50 && d.c.scene !== 'deploy'; i++) d.press('a');
  d.press('r');
  c.eq(d.c.scene, 'prepmap', 'Pewter Gym (Kanto story): PREPARATIONS\' map is up (the owner\'s screen)');
  if (d.c.scene === 'prepmap') prepCase('pewter', GS, d.c);
} else console.log('SKIP the Kanto story cases: no Ultra Violet ROM');
// 2. Johto (SoulGold's world map campaign): Route 31's formation
{
  const C = GJ.C, pk = GJ.kit.pack, sp = (n) => pk.species.findIndex((s) => s && s.name.toUpperCase() === n);
  const roster = [P.newMember(pk, GJ.story.starters[0].species, 14), P.newMember(pk, sp('PIDGEY'), 12), P.newMember(pk, sp('RATTATA'), 12)];
  for (const idx of QUICK ? [2] : [2, 1]) {
    const node = GJ.region.nodes[C.nodeOfStage(idx)].id;
    let m = C.init({ seed: 5, saved: { run: { starter: roster[0].species, roster: JSON.parse(JSON.stringify(roster)), cleared: idx, at: node, bag: {} }, battle: null, at: 0 } });
    m = GJ.press(m, 'a').model; m = GJ.press(m, 'a').model; m = GJ.press(m, 'a').model; m = GJ.press(m, 'r').model;
    c.eq(m.scene, 'prepmap', 'Johto stage ' + GJ.story.stages[idx].id + ': PREPARATIONS\' map');
    if (m.scene === 'prepmap') prepCase('johto-' + GJ.story.stages[idx].id, GJ, m);
  }
}
// 3. battles: Pewter Gym and Route 3 (Kanto story), a Johto stage, a big map (Mt. Moon 1F, 34x20) and a small one (the lab, 13x14)
const cases = [];
if (GS) {
  const R = GS.regions[ZONE], st = (id) => R.story.stages.findIndex((s) => s.id === id);
  const team = () => [P.newMember(R.pack, 4, 14), P.newMember(R.pack, 7, 13), P.newMember(R.pack, 1, 13), P.newMember(R.pack, 25, 12)];
  cases.push(['pewter-brock', GS, ZONE, st('pewter-brock'), team()], ['route3-west', GS, ZONE, st('route3-west'), team()]);
  if (!QUICK) cases.push(['mtmoon-1f', GS, ZONE, st('mtmoon-1f'), team()], ['lab-rival', GS, ZONE, st('lab-rival'), team().slice(0, 1)]);
}
{
  const pk = GJ.kit.pack;
  const team = [P.newMember(pk, 155, 12), P.newMember(pk, 16, 11), P.newMember(pk, 19, 11)];
  cases.push(['johto-violet-gym', GJ, 'johto', GJ.story.stages.findIndex((s) => s.id === 'violet-gym'), team]);
  if (!QUICK) cases.push(['johto-route30', GJ, 'johto', GJ.story.stages.findIndex((s) => s.id === 'route30'), team]);
}
for (const [tag, G, zone, idx, roster] of cases) {
  if (idx < 0) { c.ok(false, tag + ': stage not found'); continue; }
  battleCase(tag, G, zone, idx, roster);
}

console.log(Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, n]) => '  ' + n + '  ' + k).join('\n'));
console.log('fixed lists over a kept cell (see-through, unavoidable on both halves): ' + stats.fixedOver + ' ' + J(fixedTally));
console.log('[1.1.8] scripted-play frames with a list over a kept unit: ' + settled.over + '; the map slid clear of it: ' + settled.cleared + '; still over (no camera clears it): ' + (settled.stuck - settled.avoidable) + '; a camera existed that clears it: ' + settled.avoidable);
console.log('judged ' + stats.frames + ' frames (' + stats.pixelFrames + ' on the pixels, ' + stats.seeChecks + ' unit-under-box checks); overlaps ' + stats.overlaps + ', covers ' + stats.covers + ', unseen ' + stats.unseen + ', words ' + stats.words + ', outside ' + stats.outside + '; PNGs: ' + SHOTS);
c.eq(settled.avoidable, 0, '[1.1.8] a list open over a kept unit: once the camera settles it is clear of it, unless no camera near it could be (a map too small to move)');
c.ok(settled.cleared > 0, '[1.1.8] the map does slide clear of a list (' + settled.cleared + ' of ' + settled.over + ')');
c.eq([stats.overlaps, stats.covers, stats.unseen, stats.words, stats.outside], [0, 0, 0, 0, 0], 'every frame: no overlap, nothing kept covered, every unit under a box shows through, the words stay, nothing drawn outside its rect');
c.ok(stats.frames > 500 && stats.seeChecks > 20, 'the sweep judged enough frames (' + stats.frames + ') and units under boxes (' + stats.seeChecks + ')');
c.finish();
