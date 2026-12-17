// tools/pokemonTactics_uiclear_break_test.mjs -- an INDEPENDENT attempt to break place.js (branch uiclear). It does not read place.js to judge it:
// the boxes are what the screens DRAW (ui.drawWindow / ui.panel / the 240x48 message blit, grouped by the function that drew them; a party-menu
// chip is its own box, so the forecast's FIGHT / BACK are judged apart from the forecast window).
//
//   every story stage of both regions (Kanto = Ultra Violet's story, Johto = SoulGold's), on its own stage game:
//     - the cursor round the map's edge and into all four corners; a 30-step loop and a 30-step stair walk (how often do boxes MOVE per step?);
//     - the cursor resting 64 frames at 5 places (a box that changes on a frame with no input is FLICKER);
//     - one of your units carried to each corner and the middle of the top / bottom row, then select -> action menu -> FIGHT -> moves -> aim ->
//       forecast with a foe put beside it;
//     - a scripted battle (enemy phase, exchanges, banners, messages, KOs), every frame;
//   the formation map of every Johto stage + Pewter Gym (the owner's screen) with EVERY deployed unit held in turn, the cursor over every cell.
// Judged: (a) no two boxes overlap; (b) no box over the cursor, the selected unit, the aimed cell, the attacker, the two units of an exchange, the
// held unit (the model's fixed lists and the forecast window counted apart -- builder-disclosed; the forecast's FIGHT / BACK chips are NOT excused);
// (c) a box over a unit shows the unit (>= half of the unit's own pixels under the fill change); (d) a box over the cursor shows the cursor;
//   node tools/pokemonTactics_uiclear_break_test.mjs   (BREAK_SHOTS=<dir>; BREAK_QUICK=1: 4 stages; BREAK_ONLY=<tag>,<tag>: those stages)
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, outDir, J } from './pokemonTactics_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('pokemonTactics uiclear BREAK (independent verify)');
const QUICK = !!process.env.BREAK_QUICK;
const SHOTS = process.env.BREAK_SHOTS || outDir('uiclear-break');
fs.mkdirSync(SHOTS, { recursive: true });
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const P = await tmod('progress.js');
const { Frame } = await tmod('frame.js');
const hasPlace = fs.existsSync(tfile('js', 'place.js'));
const GS = await buildStoryGame();
const GJ = buildCampaignGame({ rom: readRom(), manifest: rd(tfile('stage.manifest.json')), storyManifest: rd(tfile('story.manifest.json')), textManifest: rd(path.join(root, 'pokemonarena', 'text_manifest.json')) });

/* ---------------------------------------------------------------------------------------------- the recorder */
let rec = null;
const SKIP = new Set(['unitWindow', 'chip', 'choiceChip', 'ring', 'drawWindow', 'panel']);
function caller() {
  const all = new Error().stack; if (all.includes('fillColours')) return 'fillColours';
  const st = all.split('\n').slice(3);
  for (const ln of st) {
    const m = /at (?:Object\.)?([\w$]+) \((.*):(\d+):\d+\)/.exec(ln);
    if (!m || SKIP.has(m[1])) continue;
    return m[1] === 'over' || m[1] === 'prepMap' ? m[1] + ':' + path.basename(m[2]) + ':' + m[3] : m[1];
  }
  return '?';
}
const patched = new Set();
function patchUi(ui) {
  if (!ui || patched.has(ui)) return; patched.add(ui);
  const dw = ui.drawWindow, pn = ui.panel;
  ui.drawWindow = function (f, x, y, w, h) { if (rec) { const g0 = caller(); rec.push({ g: g0 === 'drawForecast' && h <= 12 ? g0 + ':chip' : g0, r: { x: x - 6, y: y - 6, w: w + 12, h: h + 12 }, in: { x, y, w, h } }); } return dw.apply(this, arguments); };
  if (pn) ui.panel = function (f, x, y, w, h) { if (rec) rec.push({ g: caller() + ':chip', r: { x, y, w, h }, in: { x, y, w, h } }); return pn.apply(this, arguments); };
}
{ const bl = Frame.prototype.blit; Frame.prototype.blit = function (sw, sh, src, dx, dy) { if (rec && sw === 240 && sh === 48) rec.push({ g: caller(), r: { x: dx, y: dy, w: 240, h: 48 }, in: { x: dx + 6, y: dy + 6, w: 228, h: 37 } }); return bl.apply(this, arguments); }; }
for (const G of [GS, GJ].filter(Boolean)) { patchUi(G.kit.ui); for (const R of Object.values(G.regions)) patchUi(R.ui); }

const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const clip = (r) => ({ x0: Math.max(0, r.x | 0), y0: Math.max(0, r.y | 0), x1: Math.min(240, (r.x + r.w) | 0), y1: Math.min(160, (r.y + r.h) | 0) });
function groups(list) { const by = new Map(); for (const e of list) { if (e.g.startsWith('fillColours')) continue; const b = by.get(e.g) || { g: e.g, rects: [], ins: [] }; b.rects.push(e.r); b.ins.push(e.in); by.set(e.g, b); } return [...by.values()]; }
const cellRect = (v, cell) => { const W = v.map.w; return { x: (cell % W) * 16 - v.cam.x, y: ((cell / W) | 0) * 16 - v.cam.y - 16, w: 16, h: 32 }; };
function cursorRect(v) { if (!v.cursor) return null; const x = v.cursor.x - v.cam.x, y = v.cursor.y - v.cam.y, top = y - (v.cursor.unit ? 30 : 16) - 1; return { x: x - 4, y: top, w: 24, h: y + 20 - top }; }
const lum = (r, g, b) => { const f = (c0) => { const s = c0 / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Is there ANY place for the exchange: the 240x48 message box at the top or the bottom and two 112x38 windows (100x26 + the ROM ring), on the
  *  picture, clear of the two units' cells, the message box and each other? (a search of its own, every 2 px; not place.js's slots) */
/** the cells of the two units whose windows the exchange DRAWS (view.duel's left / right ids): on the frame one exchange hands over to the next the
 *  view shows the next while the model's duel is still the last, and the windows keep both pairs clear (model.js keepCells: duelWas) */
const drawnDuelCells = (inner, view) => { const d = view && view.duel; if (!d) return []; return [d.left, d.right].map((x) => x && inner.units.find((u) => u.id === x.id && u.visible)).filter(Boolean).map((u) => Math.round(u.x / 16) + Math.round(u.y / 16) * inner.map.w); };
const duelRoomMemo = new Map();
function duelRoom(cells) {
  const key = J(cells); if (duelRoomMemo.has(key)) return duelRoomMemo.get(key);
  let ok = false;
  for (const top of [false, true]) {
    const msg = { x: 0, y: top ? 0 : 112, w: 240, h: 48 };
    if (cells.some((c) => hit(c, msg))) continue;
    const at = [];
    for (let y = 0; y + 38 <= 160; y += 2) for (let x = 0; x + 112 <= 240; x += 2) { const r = { x, y, w: 112, h: 38 }; if (!hit(r, msg) && !cells.some((c) => hit(c, r))) at.push(r); }
    for (let i = 0; i < at.length && !ok; i++) for (let j = i + 1; j < at.length; j++) if (!hit(at[i], at[j])) { ok = true; break; }
    if (ok) break;
  }
  duelRoomMemo.set(key, ok); return ok;
}
/** (the full merge) a unit pixel the GBA's own 50/50 alpha blend (5 bits a channel) cannot tell from the map under it: the fill blended with the
 *  unit and with the map give the same colour (Silph Co. 3F: a grey unit pixel 66,66,66 on the map's 66,66,57), so no see-through could show it */
function gbaSame(O, F1, F0, o) {
  const bl = (a, b) => { const q = Math.min(31, ((a >> 3) * 8 + (b >> 3) * 8) >> 4); return (q << 3) | (q >> 2); };
  return [0, 1, 2].every((k) => bl(O[o + k], F1[o + k]) === bl(O[o + k], F0[o + k]));
}
/* ---------------------------------------------------------------------------------------------- the judge */
const FIXED = new Set(['drawMenu', 'drawMoves', 'drawItems', 'drawForecast', 'drawCatch']);
const S = { frames: 0, px: 0, overlaps: 0, covers: 0, fixedCovers: 0, unseen: 0, cursorUnseen: 0, flicker: 0, seeChecks: 0, lowContrast: 0, contrastChecks: 0 };
const tally = {}, fixedTally = {}, firsts = {}, worstContrast = [], coverDepth = {};
function shot(name, rgba) { const p = path.join(SHOTS, name.replace(/[^\w-]+/g, '_').slice(0, 90) + '.png'); writePNG(p, 480, 320, scaleRGBA(240, 160, rgba, 2).rgba); return p; }
function fail(kind, tag, key, detail, rgba) {
  S[kind]++; const k = kind + ' ' + key; tally[k] = (tally[k] || 0) + 1;
  if (firsts[k]) return; firsts[k] = 1;
  const p = rgba ? shot('fail_' + kind + '_' + tag + '_' + key, rgba) : '';
  c.ok(false, kind + ': ' + tag + ' ' + key, detail + (p ? ' -> ' + p : ''));
}
/** judge one frame. d: { draw(view)->{rgba}, opaque(view), bare(inner,id,on), hide(view,id), nocursor(view) } -> the drawn groups */
function judge(tag, view, inner, keep, d, px) {
  if (!inner || !inner.units || inner.status || (inner.gx && (inner.gx.panel || inner.gx.units || inner.gx.overview))) return null;
  S.frames++;
  rec = []; const A = d.draw(view); const drawn = groups(rec); rec = null;
  for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++) {
    const a = drawn[i], b = drawn[j];
    if (a.rects.some((r) => b.rects.some((q) => hit(r, q)))) fail('overlaps', tag, a.g + '/' + b.g, J(a.rects) + ' x ' + J(b.rects), A.rgba);
  }
  const ks = []; const cr = cursorRect(inner); if (cr) ks.push({ k: 'cursor', r: cr });
  for (const [k, cell] of keep) if (Number.isInteger(cell) && cell >= 0) ks.push({ k, cell, r: cellRect(inner, cell) });
  for (const b of drawn) for (const k of ks) {
    if (!b.rects.some((r) => hit(r, k.r))) continue;
    let depth = '';
    if (k.cell !== undefined && d.bare) {                       // how much of that unit's own sprite is under the box (not the cell's 16 px margin)
      const u = inner.units.find((x) => x.visible && Math.round(x.x / 16) + Math.round(x.y / 16) * inner.map.w === k.cell);
      if (u) {
        const F1 = d.bare(inner, u.id, true), F0 = d.bare(inner, u.id, false); let n = 0, under = 0;
        for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) { const o = (y * 240 + x) * 4; if (F1[o] === F0[o] && F1[o + 1] === F0[o + 1] && F1[o + 2] === F0[o + 2]) continue; n++; if (b.rects.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)) under++; }
        const fr = n ? under / n : 0; depth = ' (' + Math.round(fr * 100) + '% of ' + u.id + '\'s ' + n + ' sprite px under it)';
        const bucket = fr === 0 ? '0%' : fr < 0.1 ? '<10%' : fr < 0.25 ? '10-25%' : fr < 0.5 ? '25-50%' : '>=50%';
        const key = b.g + ' over ' + k.k.replace(/[AD]$/, ''); (coverDepth[key] = coverDepth[key] || {})[bucket] = (coverDepth[key][bucket] || 0) + 1;
        if (fr >= 0.25 && !firsts['deep' + key + tag.split(' ')[0]]) { firsts['deep' + key + tag.split(' ')[0]] = 1; shot('deep_' + tag + '_' + key + '_' + Math.round(fr * 100), A.rgba); }
      }
    }
    if (FIXED.has(b.g)) { S.fixedCovers++; fixedTally[b.g + ' over ' + k.k] = (fixedTally[b.g + ' over ' + k.k] || 0) + 1; continue; }
    // (the full merge) the exchange's two windows on one of its two units are excused ONLY where no place for them exists: this judge's own search
    // (duelRoom) finds no message-box side and no two windows clear of both units -- and of the pair whose windows are drawn (drawnDuelCells) -- (the
    // cell and the 32-px follower drawn over it) and the cursor, of the message box
    // and of each other (the story's
    // Celadon Gym: a room narrower than the picture that does not scroll, the two units in its middle rows)
    if (b.g === 'drawDuel' && (k.k === 'duelA' || k.k === 'duelD') && !duelRoom([...ks.filter((q) => q.k === 'duelA' || q.k === 'duelD').map((q) => ({ x: q.r.x - 8, y: q.r.y, w: q.r.w + 16, h: q.r.h })), ...drawnDuelCells(inner, view).map((cl) => { const r = cellRect(inner, cl); return { x: r.x - 8, y: r.y, w: r.w + 16, h: r.h }; }), ...ks.filter((q) => q.k === 'cursor').map((q) => q.r)])) { S.duelNoRoom = (S.duelNoRoom || 0) + 1; continue; }
    fail('covers', tag, b.g + ' over ' + k.k, J(b.rects) + ' ' + J(k.r) + depth, A.rgba);
  }
  if (!px || !hasPlace) return { drawn, A };
  S.px++;
  const O = d.opaque(view);
  const ROMF = d.fills ? d.fills() : null;                     // the ROM fill colours (a chip's red selection ring is not a fill: it stays opaque by design)
  const fillOf = (r) => { const cnt = new Map(); let tot = 0; const { x0, y0, x1, y1 } = clip(r); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * 240 + x) * 4, k = (O[o] << 16) | (O[o + 1] << 8) | O[o + 2]; cnt.set(k, (cnt.get(k) || 0) + 1); tot++; } const out = new Set(); for (const [k, n] of cnt) if (n * 5 >= tot && (!ROMF || ROMF.has(k))) out.add(k); return out; };
  // (c) units under a box show through -- the unit's pixels the map itself shows (before any box: not those under the cursor's arrow or a
  // damage number, which no box could show)
  const MAP = d.base ? d.base(view) : null;
  for (const u of inner.units.filter((x) => x.visible)) {
    const ur = { x: u.x - inner.cam.x - 8, y: u.y - inner.cam.y - 16, w: 32, h: 34 };
    const over = drawn.filter((b) => b.ins.some((r) => hit(r, ur))); if (!over.length) continue;
    const F1 = d.bare(inner, u.id, true), F0 = d.bare(inner, u.id, false), H = d.hide(view, u.id);
    for (const b of over) {
      let n = 0, dd = 0;
      for (const r of b.ins) { const { x0, y0, x1, y1 } = clip(r), fill = fillOf(r); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * 240 + x) * 4; if (F1[o] === F0[o] && F1[o + 1] === F0[o + 1] && F1[o + 2] === F0[o + 2]) continue; if (MAP && (MAP[o] !== F1[o] || MAP[o + 1] !== F1[o + 1] || MAP[o + 2] !== F1[o + 2])) continue; if (!fill.has((O[o] << 16) | (O[o + 1] << 8) | O[o + 2])) continue; if (gbaSame(O, F1, F0, o)) continue; n++; if (A.rgba[o] !== H[o] || A.rgba[o + 1] !== H[o + 1] || A.rgba[o + 2] !== H[o + 2]) dd++; } }
      if (n < 8) continue; S.seeChecks++;
      if (dd / n < 0.5) fail('unseen', tag, b.g + ' over unit', dd + '/' + n, A.rgba);
    }
  }
  // (d) the cursor under a box shows through
  if (cr) {
    const N = d.nocursor(view), C1 = d.bareCursor(inner, true), C0 = d.bareCursor(inner, false);
    for (const b of drawn.filter((bb) => bb.ins.some((r) => hit(r, cr)))) {
      let n = 0, dd = 0;
      for (const r of b.ins) { const { x0, y0, x1, y1 } = clip(r), fill = fillOf(r); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { if (x < cr.x || x >= cr.x + cr.w || y < cr.y || y >= cr.y + cr.h) continue; const o = (y * 240 + x) * 4; if (C1[o] === C0[o] && C1[o + 1] === C0[o + 1] && C1[o + 2] === C0[o + 2]) continue; if (!fill.has((O[o] << 16) | (O[o + 1] << 8) | O[o + 2])) continue; n++; if (A.rgba[o] !== N[o] || A.rgba[o + 1] !== N[o + 1] || A.rgba[o + 2] !== N[o + 2]) dd++; } }
      if (n >= 8 && dd / n < 0.5) fail('cursorUnseen', tag, b.g + ' over cursor', dd + ' of ' + n + ' of the cursor\'s own px under the fill show', A.rgba);
    }
  }
  return { drawn, A };
}

/* ---------------------------------------------------------------------------------------------- movement bookkeeping */
const sig = (drawn) => { const m = new Map(); for (const b of drawn || []) m.set(b.g, J(b.rects.map((r) => [r.x, r.y]))); return m; };
function moves(a, b) { let n = 0; const who = []; for (const [g, s] of b) if (a.has(g) && a.get(g) !== s) { n++; who.push(g); } return { n, who }; }
const walkStats = [];

/* ---------------------------------------------------------------------------------------------- the battle */
function battleDraw(g) {
  const scr = g.screen, r = (v) => scr.render(v);
  return {
    draw: r,
    bare: (v, id, on) => r({ scene: v.scene, tick: v.tick, map: v.map, cam: v.cam, units: v.units.map((u) => ({ ...u, emote: null, pop: null, visible: u.id === id ? on : u.visible })) }).rgba,
    hide: (v, id) => r({ ...v, units: v.units.map((u) => (u.id === id ? { ...u, visible: false } : u)) }).rgba,
    opaque: (v) => r({ ...v, boxes: (v.boxes || []).map((b) => ({ ...b, see: false })) }).rgba,
    nocursor: (v) => r({ ...v, cursor: null }).rgba,
    bareCursor: (v, on) => r({ scene: v.scene, tick: v.tick, map: v.map, cam: v.cam, units: v.units, cursor: on ? v.cursor : null }).rgba,
    fills: scr.fills,
    base: (v) => r({ ...v, boxes: [...(v.boxes || []), { id: 'probe', layer: 'probe', see: true, rects: [] }] }).base,
  };
}
function keepOf(T, m) {
  const out = [], s = m.sim, cellOf = (id) => { const u = s.units.find((x) => x.id === id); return u && u.alive !== false ? u.cell : -1; };
  const busy = T.busy(m);
  if (m.sel && !busy && m.mode !== 'free' && m.mode !== 'peek') out.push(['selected', cellOf(m.sel.unit)]);
  if (!busy && m.sel && m.target && (m.mode === 'target' || m.mode === 'forecast')) out.push(['aim', m.target.cells[m.target.i]]);
  if (m.duel) { out.push(['duelA', cellOf(m.duel.a)], ['duelD', cellOf(m.duel.d)]); }
  return out;
}
const settle = (T, m, max = 6000) => { for (let i = 0; i < max && T.busy(m); i++) m = T.tick(m).model; return m; };
const glide = (T, m, onFrame = null) => { let same = 0; for (let i = 0; i < 600 && same < 3; i++) { const cx = m.cam.x, cy = m.cam.y; m = T.tick(m).model; if (onFrame) onFrame(m); same = m.cam.x === cx && m.cam.y === cy ? same + 1 : 0; } return m; };
/** every frame of a walk (the presses AND the camera's glide after each): box moves; BOUNCES (a box back where it was within 12 frames); FLASHES (a
 *  box that moves and moves back with NO key pressed in between -- the camera's glide alone made it swap and swap back: flicker) */
function tracker() {
  const t = { frames: 0, moveFrames: 0, moves: 0, bounces: 0, flashes: 0, by: {}, bounceBy: {}, flashBy: {}, prev: null, hist: new Map(), firstBounce: null, firstFlash: null };
  t.see = (s, frame, step = 0) => {
    t.frames++;
    if (t.prev) {
      let any = false;
      for (const [g, v] of s) {
        if (!t.prev.has(g) || t.prev.get(g) === v) continue;
        any = true; t.moves++; t.by[g] = (t.by[g] || 0) + 1;
        const h = t.hist.get(g) || []; const back = h.length >= 2 && h[h.length - 2][1] === v;
        if (back && t.frames - h[h.length - 1][0] <= 12) { t.bounces++; t.bounceBy[g] = (t.bounceBy[g] || 0) + 1; if (!t.firstBounce) t.firstBounce = { g, frame }; }
        if (back && h[h.length - 1][2] === step) { t.flashes++; t.flashBy[g] = (t.flashBy[g] || 0) + 1; if (!t.firstFlash) t.firstFlash = { g, frame, step, for: t.frames - h[h.length - 1][0] }; }
        h.push([t.frames, v, step]); t.hist.set(g, h);
      }
      if (any) t.moveFrames++;
    }
    for (const [g, v] of s) if (!t.hist.has(g)) t.hist.set(g, [[t.frames, v, step]]);
    t.prev = s;
  };
  return t;
}
function teleport(m, id, cell) {
  const s = m.sim, u = s.units.find((x) => x.id === id), W = s.terrain.w;
  if (!u || s.units.some((x) => x.alive && x.cell === cell && x.id !== id)) return false;
  u.cell = cell; const sh = m.shown[id]; if (sh) { sh.x = (cell % W) * 16; sh.y = ((cell / W) | 0) * 16; }
  return true;
}

function battleStage(tag, G, zone, idx, roster) {
  const R = G.regions[zone], g = R.stageGame(idx, roster[0].species, roster), T = g.tactics, d = battleDraw(g);
  const W = g.env.stage.w, H = g.env.stage.h;
  let m = settle(T, T.begin(3).model || T.begin(3));
  let last = null;
  const J1 = (mm, px, label, walk) => {
    mm = glide(T, mm); const v = T.view(mm); const r = judge(tag + ' ' + label, v, v, keepOf(T, mm), d, px);
    if (r && walk) { const s = sig(r.drawn); if (last) { const mv = moves(last, s); walk.n += mv.n; if (mv.n) walk.steps++; for (const w of mv.who) walk.by[w] = (walk.by[w] || 0) + 1; } last = s; }
    return mm;
  };
  const step = (mm, k) => T.press(mm, k).model;
  // 1. the edge tour: top-left corner, along the top, down the right, along the bottom, up the left
  for (let i = 0; i < W + H + 4; i++) { m = step(m, 'up'); m = step(m, 'left'); }
  m = glide(T, m);
  const tour = { n: 0, steps: 0, by: {} }; last = null;
  for (const [k, n] of [['right', W - 1], ['down', H - 1], ['left', W - 1], ['up', H - 1]]) for (let i = 0; i < n; i++) { m = J1(m, i % 3 === 0 || i === n - 1, 'edge@' + m.cursor, tour); m = step(m, k); }
  // 2. rest at the four corners and one unit: 64 frames, no input
  const corners = [0, W - 1, (H - 1) * W, H * W - 1];
  const mine = m.sim.units.filter((u) => u.side === 0 && u.alive);
  let flick = 0;
  for (const target of [...corners, mine[0] && mine[0].cell, m.sim.units.find((u) => u.side !== 0 && u.alive) && m.sim.units.find((u) => u.side !== 0 && u.alive).cell]) {
    if (!Number.isInteger(target)) continue;
    for (let i = 0; i < 80 && m.cursor !== target; i++) { const cx = m.cursor % W, cy = (m.cursor / W) | 0, tx = target % W, ty = (target / W) | 0; m = step(m, cx < tx ? 'right' : cx > tx ? 'left' : cy < ty ? 'down' : 'up'); }
    m = glide(T, m); let s0 = null;
    for (let f = 0; f < 64; f++) {
      m = T.tick(m).model; const v = T.view(m); rec = []; d.draw(v); const s = sig(groups(rec)); rec = null;
      if (s0) { const mv = moves(s0, s); const gone = [...s0.keys()].filter((k) => !s.has(k)).concat([...s.keys()].filter((k) => !s0.has(k))); if (mv.n || gone.length) { flick++; if (flick < 4) fail('flicker', tag, 'at rest @' + target, 'frame ' + f + ' moved ' + mv.who.concat(gone).join(','), d.draw(v).rgba); } }
      s0 = s;
    }
  }
  // 3. the 30-step walks: a loop, a stair and a row, from the lead unit; every frame (presses + glide ticks) tracked
  const startAt = mine[0] ? mine[0].cell : (H >> 1) * W + (W >> 1);
  const sigOf = (mm) => { const v = T.view(mm); rec = []; const A = d.draw(v); const s = sig(groups(rec)); rec = null; return [s, A]; };
  for (const [name, path0] of [['loop', [...Array(8).fill('right'), ...Array(7).fill('down'), ...Array(8).fill('left'), ...Array(7).fill('up')]], ['stair', Array.from({ length: 30 }, (_, i) => (i % 2 ? 'down' : 'right'))], ['row', [...Array(15).fill('right'), ...Array(15).fill('left')]]]) {
    for (let i = 0; i < 80 && m.cursor !== startAt; i++) { const cx = m.cursor % W, cy = (m.cursor / W) | 0, tx = startAt % W, ty = (startAt / W) | 0; m = step(m, cx < tx ? 'right' : cx > tx ? 'left' : cy < ty ? 'down' : 'up'); }
    m = glide(T, m);
    const w = { n: 0, steps: 0, by: {} }; last = null; m = J1(m, false, name + '@' + m.cursor, w);
    const tr = tracker(); let fr = 0, st = 0, prevA = null;
    const onF = (mm) => { const [s2, A] = sigOf(mm); const f0 = tr.flashes; tr.see(s2, fr++, st); if (tr.flashes > f0) { const F = tr.firstFlash; fail('flicker', tag, name + ' walk: ' + F.g + ' swapped and swapped back with no key pressed (' + F.for + ' frame(s))', 'step ' + st + ' frame ' + fr + ' cursor ' + mm.cursor + '; PNGs: the swapped frame, then the one after -> ' + shot('flash_' + tag + '_' + name + '_step' + st + '_a', prevA) + ' ' + shot('flash_' + tag + '_' + name + '_step' + st + '_b', A.rgba), null); } prevA = A.rgba; };
    onF(m);
    for (const k of path0) { st++; m = step(m, k); onF(m); m = glide(T, m, onF); m = J1(m, false, name + '@' + m.cursor, w); }
    walkStats.push({ stage: tag, walk: name, stepsWithAMove: w.steps, boxMoves: w.n, by: w.by, frames: tr.frames, moveFrames: tr.moveFrames, frameMoves: tr.moves, bounces: tr.bounces, bounceBy: tr.bounceBy, flashes: tr.flashes, flashBy: tr.flashBy });
  }
  walkStats.push({ stage: tag, walk: 'edgeTour(' + (2 * (W + H) - 4) + ' steps)', stepsWithAMove: tour.steps, boxMoves: tour.n, by: tour.by });
  // 4. a unit of yours carried to the corners and the top / bottom row's middle, a foe beside it: select, menu, FIGHT, moves, aim, forecast
  const spots = [0, W - 1, (H - 1) * W, H * W - 1, W >> 1, (H - 1) * W + (W >> 1), W + 1, (H - 2) * W + W - 2];
  for (const spot of spots) {
    let mm = settle(T, T.begin(5).model || T.begin(5));
    const me = mm.sim.units.find((u) => u.side === 0 && u.alive), foe = mm.sim.units.find((u) => u.side !== 0 && u.alive);
    if (!me || !foe) continue;
    if (!teleport(mm, me.id, spot)) continue;
    const nb = [spot + 1, spot - 1, spot + W, spot - W].filter((x) => x >= 0 && x < W * H && Math.abs((x % W) - (spot % W)) <= 1);
    let placed = false; for (const x of nb) if (teleport(mm, foe.id, x)) { placed = true; break; }
    if (!placed) continue;
    for (let i = 0; i < 80 && mm.cursor !== spot; i++) { const cx = mm.cursor % W, cy = (mm.cursor / W) | 0, tx = spot % W, ty = (spot / W) | 0; mm = step(mm, cx < tx ? 'right' : cx > tx ? 'left' : cy < ty ? 'down' : 'up'); }
    const lab = 'edgeunit' + spot;
    mm = J1(mm, true, lab + ':free', null);
    mm = settle(T, step(mm, 'a')); mm = J1(mm, true, lab + ':' + mm.mode, null);
    if (mm.mode === 'select') { mm = settle(T, step(mm, 'a')); mm = J1(mm, true, lab + ':' + mm.mode, null); }
    if (mm.mode === 'action') {
      const v = T.view(mm), fi = v.menu.rows.findIndex((r) => r.id === 'fight');
      if (fi >= 0 && !v.menu.rows[fi].disabled) {
        for (let i = 0; i < 8 && T.view(mm).menu && T.view(mm).menu.cursor !== fi; i++) mm = step(mm, 'down');
        mm = settle(T, step(mm, 'a')); mm = J1(mm, true, lab + ':' + mm.mode, null);
        for (let k = 0; k < 4 && mm.mode === 'moves'; k++) {
          const m2 = settle(T, step(mm, 'a')); if (m2.mode !== 'moves') { mm = m2; break; } mm = step(mm, 'down'); mm = J1(mm, true, lab + ':moves' + k, null);
        }
        mm = J1(mm, true, lab + ':' + mm.mode, null);
        if (mm.mode === 'target') { mm = settle(T, step(mm, 'a')); mm = J1(mm, true, lab + ':' + mm.mode, null); }
        if (mm.mode === 'forecast') { for (let k = 0; k < 3; k++) { mm = step(mm, 'r'); mm = J1(mm, true, lab + ':forecastR' + k, null); } }
      }
    }
  }
  // 5. the scripted battle, every frame judged; every 7th (and every change) on the pixels; box moves per frame in the enemy phase
  let m2 = settle(T, T.begin(4).model || T.begin(4));
  const p = makePlayer(g); let lastMode = '', steps = 0; const enemy = { n: 0, steps: 0, by: {}, frames: 0 }; let ls = null;
  for (; steps < (QUICK ? 5000 : 16000) && !(m2.sim && m2.sim.over && !T.busy(m2)); steps++) {   // (to the end of its last exchange and the VICTORY banner)
    const k = p.next(m2);
    m2 = (k === 'tick' || k === null ? T.tick(m2) : T.press(m2, k)).model;
    const v = T.view(m2), mode = (v.mode || '') + (v.banner ? '+banner' : '') + (v.duel ? '+duel' : '') + (v.msg ? '+msg' : '') + (v.solo ? '+solo' : '');
    const r = judge(tag + ' play#' + steps + ':' + mode, v, v, keepOf(T, m2), d, mode !== lastMode || steps % 7 === 0);
    if (r && m2.sim.phase !== 0) { const s = sig(r.drawn); enemy.frames++; if (ls) { const mv = moves(ls, s); enemy.n += mv.n; if (mv.n) enemy.steps++; for (const w of mv.who) enemy.by[w] = (enemy.by[w] || 0) + 1; } ls = s; } else ls = null;
    lastMode = mode;
  }
  walkStats.push({ stage: tag, walk: 'enemyPhase(' + enemy.frames + ' frames)', stepsWithAMove: enemy.steps, boxMoves: enemy.n, by: enemy.by });
  c.ok(steps > 50, tag + ': the scripted battle played (' + steps + ' steps)');
}

/* ---------------------------------------------------------------------------------------------- the formation map */
function prepCase(tag, G, c0) {
  const C = G.C;
  const W = c0.inner.sim.terrain.w, H = c0.inner.sim.terrain.h;
  const scr = (cc) => C.stage(cc).game.screen;
  let last = null; const walk = { n: 0, steps: 0, by: {} };
  const judgeC = (cc, px, label, w) => {
    const v = C.view(cc), inner = v.inner, sc = scr(cc);
    const d = {
      draw: (x) => G.screen.render(x, sc, null),
      bare: (vi, id, on) => sc.render({ scene: vi.scene, tick: vi.tick, map: vi.map, cam: vi.cam, units: vi.units.map((u) => ({ ...u, emote: null, pop: null, visible: u.id === id ? on : u.visible })) }).rgba,
      hide: (vv, id) => G.screen.render({ ...vv, inner: { ...vv.inner, units: vv.inner.units.map((u) => (u.id === id ? { ...u, visible: false } : u)) } }, sc, null).rgba,
      opaque: (vv) => G.screen.render({ ...vv, boxes: (vv.boxes || []).map((b) => ({ ...b, see: false })), inner: { ...vv.inner, boxes: (vv.inner.boxes || []).map((b) => ({ ...b, see: false })) } }, sc, null).rgba,
      nocursor: (vv) => G.screen.render({ ...vv, inner: { ...vv.inner, cursor: null } }, sc, null).rgba,
      bareCursor: (vi, on) => sc.render({ scene: vi.scene, tick: vi.tick, map: vi.map, cam: vi.cam, units: vi.units, cursor: on ? vi.cursor : null }).rgba,
      fills: sc.fills,
      base: (vv) => sc.render({ ...vv.inner, boxes: [...(vv.inner.boxes || []), { id: 'probe', layer: 'probe', see: true, rects: [] }] }).base,
    };
    const keep = cc.prep && cc.prep.hold >= 0 ? [['held', cc.inner.sim.units.find((u) => u.id === 'P' + cc.prep.hold).cell]] : [];
    const r = judge(tag + ' ' + label, v, inner, keep, d, px);
    if (r && w) { const s = sig(r.drawn); if (last) { const mv = moves(last, s); w.n += mv.n; if (mv.n) w.steps++; for (const x of mv.who) w.by[x] = (w.by[x] || 0) + 1; } last = s; }
  };
  const glideC = (cc) => { let same = 0; for (let i = 0; i < 600 && same < 3; i++) { const cx = cc.inner.cam.x, cy = cc.inner.cam.y; cc = G.tick(cc).model; same = cc.inner.cam.x === cx && cc.inner.cam.y === cy ? same + 1 : 0; } return cc; };
  const go = (cc, cell) => { for (let i = 0; i < 90 && cc.inner.cursor !== cell; i++) { const cx = cc.inner.cursor % W, cy = (cc.inner.cursor / W) | 0, tx = cell % W, ty = (cell / W) | 0; cc = G.press(cc, cx < tx ? 'right' : cx > tx ? 'left' : cy < ty ? 'down' : 'up').model; } return glideC(cc); };
  const sweep = (cc, label, every, w) => {
    cc = go(cc, 0); let n = 0; last = null;
    for (let y = 0; y < H; y++) {
      for (let k = 0; k < W; k++) { judgeC(cc, n % every === 0, label + '@' + cc.inner.cursor, w); n++; if (k < W - 1) cc = glideC(G.press(cc, y % 2 ? 'left' : 'right').model); }
      cc = glideC(G.press(cc, 'down').model);
    }
    return cc;
  };
  let cc = sweep(c0, 'formation', 3, walk);
  walkStats.push({ stage: tag, walk: 'formationSweep(' + W * H + ' cells)', stepsWithAMove: walk.steps, boxMoves: walk.n, by: walk.by });
  shot(tag + '_formation', G.render(cc).rgba);
  const deployed = cc.inner.sim.units.filter((u) => u.side === 0 && /^P\d+$/.test(u.id));
  for (const u of deployed) {
    cc = go(cc, cc.inner.sim.units.find((x) => x.id === u.id).cell); cc = G.press(cc, 'a').model;
    if (!(cc.prep && cc.prep.hold === Number(u.id.slice(1)))) { c.ok(false, tag + ': A on ' + u.id + ' did not hold it'); continue; }
    shot(tag + '_hold_' + u.id, G.render(cc).rgba);
    const w = { n: 0, steps: 0, by: {} };
    cc = sweep(cc, 'swap' + u.id, 4, w);
    walkStats.push({ stage: tag, walk: 'swapSweep ' + u.id, stepsWithAMove: w.steps, boxMoves: w.n, by: w.by });
    cc = G.press(cc, 'b').model;
    if (cc.prep && cc.prep.hold >= 0) cc = G.press(cc, 'b').model;
    if (cc.scene !== 'prepmap') break;
  }
}

/* ---------------------------------------------------------------------------------------------- the cases */
if (GS) {
  const R = GS.regions[ZONE];
  const strong = () => [P.newMember(R.pack, 4, 14), P.newMember(R.pack, 7, 12), P.newMember(R.pack, 1, 12)];
  const run = { starter: 4, roster: strong(), cleared: 3, at: 'viridian-forest', bag: {}, region: ZONE };
  const dec = P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), GS.story.stages.length, GS.saveWorld);
  const dv = makeDriver(GS, 5); dv.c = GS.C.init({ seed: 5, saved: dec }); dv.press('a'); dv.card();
  const ws = R.world.map(3, 2).events.warps; dv.door(ws.findIndex((w) => w.destGroup === 6 && w.destNum === 2));
  dv.talk(2); dv.fight(); dv.scene(); dv.c.run.roster = strong(); dv.talk(1);
  for (let i = 0; i < 50 && dv.c.scene !== 'deploy'; i++) dv.press('a');
  dv.press('r');
  if (dv.c.scene === 'prepmap') prepCase('pewterF', GS, dv.c); else c.ok(false, 'Pewter formation not reached: ' + dv.c.scene);
}
{
  const C = GJ.C, pk = GJ.kit.pack, sp = (n) => pk.species.findIndex((s) => s && s.name.toUpperCase() === n);
  const roster = [P.newMember(pk, GJ.story.starters[0].species, 14), P.newMember(pk, sp('PIDGEY'), 12), P.newMember(pk, sp('RATTATA'), 12), P.newMember(pk, sp('PIDGEY'), 11)];
  for (let idx = 0; idx < GJ.story.stages.length; idx++) {
    if (QUICK && idx !== 2) continue;
    const node = GJ.region.nodes[C.nodeOfStage(idx)].id;
    let m = C.init({ seed: 5, saved: { run: { starter: roster[0].species, roster: JSON.parse(JSON.stringify(roster)), cleared: idx, at: node, bag: {} }, battle: null, at: 0 } });
    m = GJ.press(m, 'a').model; m = GJ.press(m, 'a').model; m = GJ.press(m, 'a').model; m = GJ.press(m, 'r').model;
    if (m.scene === 'prepmap') prepCase('johtoF-' + GJ.story.stages[idx].id, GJ, m); else console.log('  (no formation reached for johto ' + GJ.story.stages[idx].id + ': ' + m.scene + ')');
  }
}
const cases = [];
if (GS) {
  const R = GS.regions[ZONE];
  const team = () => [P.newMember(R.pack, 4, 16), P.newMember(R.pack, 7, 15), P.newMember(R.pack, 1, 15), P.newMember(R.pack, 25, 14), P.newMember(R.pack, 16, 14)];
  R.story.stages.forEach((s, i) => { if (!QUICK || ['pewter-brock', 'mtmoon-1f'].includes(s.id)) cases.push(['K-' + s.id, GS, ZONE, i, team()]); });
}
{
  const pk = GJ.kit.pack;
  const team = () => [P.newMember(pk, 155, 14), P.newMember(pk, 16, 13), P.newMember(pk, 19, 13), P.newMember(pk, 16, 12)];
  GJ.story.stages.forEach((s, i) => { if (!QUICK || s.id === 'violet-gym') cases.push(['J-' + s.id, GJ, 'johto', i, team()]); });
}
const ONLY = process.env.BREAK_ONLY ? process.env.BREAK_ONLY.split(',') : null;   // (the full merge) BREAK_ONLY=K-lance,J-violet-gym: those stages only
for (const [tag, G, zone, idx, roster] of cases) {
  if (ONLY && !ONLY.includes(tag)) continue;
  try { battleStage(tag, G, zone, idx, roster); } catch (e) { c.ok(false, tag + ': threw ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)); }
}

console.log(Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, n]) => '  ' + n + '  ' + k).join('\n'));
console.log('how much of the kept unit\'s own sprite a covering box sits on (frames): ' + J(coverDepth));
console.log('fixed boxes over a kept rect (counted apart): ' + S.fixedCovers + ' ' + J(fixedTally));
console.log('walks (stepsWithAMove / boxMoves):');
for (const w of walkStats) console.log('  ' + w.stage.padEnd(22) + w.walk.padEnd(28) + String(w.stepsWithAMove).padStart(4) + ' ' + String(w.boxMoves).padStart(4) + '  ' + J(w.by) + (w.frames ? '  | frames ' + w.frames + ', frames with a move ' + w.moveFrames + ', bounces ' + w.bounces + ' ' + J(w.bounceBy) + ', FLASHES ' + w.flashes + ' ' + J(w.flashBy) : ''));
const sum = (f) => walkStats.filter(f).reduce((a, w) => [a[0] + w.stepsWithAMove, a[1] + 1], [0, 0]);
for (const nm of ['loop', 'stair', 'row']) { const ws = walkStats.filter((w) => w.walk === nm), n = ws.length, a = (f) => (n ? (ws.reduce((x, w) => x + f(w), 0) / n).toFixed(2) : '-'); console.log('  ' + nm + ' (30 steps) over ' + n + ' stages: mean steps after which a box sits elsewhere ' + a((w) => w.stepsWithAMove) + ', mean box moves per walk counting the glide frames ' + a((w) => w.frameMoves) + ', mean bounces ' + a((w) => w.bounces) + ', max bounces ' + Math.max(0, ...ws.map((w) => w.bounces)) + ', flashes (swap + swap back, no key) ' + ws.reduce((x, w) => x + w.flashes, 0) + ' in ' + ws.filter((w) => w.flashes).length + ' walks'); }
S.bounces = walkStats.reduce((x, w) => x + (w.bounces || 0), 0);
console.log('exchange frames with no place for its windows at all (excused, duelRoom): ' + (S.duelNoRoom || 0));
console.log('judged ' + S.frames + ' frames (' + S.px + ' on the pixels, ' + S.seeChecks + ' unit-under-box checks); overlaps ' + S.overlaps + ', covers ' + S.covers + ', unseen ' + S.unseen + ', cursorUnseen ' + S.cursorUnseen + ', flicker ' + S.flicker + '; PNGs ' + SHOTS);
c.eq([S.overlaps, S.covers, S.unseen, S.cursorUnseen, S.flicker], [0, 0, 0, 0, 0], 'no overlap, nothing kept covered (FIGHT / BACK chips included), no flicker at rest, units and the cursor show through');
c.finish();
