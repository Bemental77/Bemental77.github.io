// tools/pokemonTactics_screen_test.mjs -- the pokemonTactics PICTURE: key frames of a whole scripted game, drawn in Node from the ROM, pinned by hash.
//
//   node tools/pokemonTactics_screen_test.mjs            check the frames against pokemonTactics/screen.golden.json
//   node tools/pokemonTactics_screen_test.mjs --update   rewrite the golden (FNV-1a 32 hashes of the RGBA: no pixels are written into the repo)
//
// The game is played by the scripted player (tools/pokemonTactics_play.mjs) on a fixed seed, through the same model (pokemonTactics/js/model.js) and
// renderer (screen.js) the page runs. The FIRST frame of each named moment is hashed: title, the stage's opening message, the phase banners, the free
// cursor with the unit window, a foe's range, the map menu, the reach (blink on and off), the walk, the action menu, the move list, the target cycle,
// the forecast, the bump with the ROM "!", the exchange window with a ROM battle message, the HP drain, a faint, the enemy phase's walk, the result.
// Checks: every named moment is reached; each frame equals its golden hash; the renderer is a pure function of the view (same view twice, and the view
// after a JSON round trip, give the same pixels); every frame is opaque and not flat; a ONE-BIT CONTROL: a frame with one bit flipped does not match its
// golden (the hash would see a one-bit change). Contact sheets (PNG) go to TACTICS_OUT/screen for a person to look at; they are never committed.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, outDir, fnv, root, J } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const UPDATE = process.argv.includes('--update');
const SEED = 1;
const GOLDEN = tfile('screen.golden.json');
const c = makeCounter('pokemonTactics screen');

const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const textManifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
const { buildGame } = await tmod('game.js');
const g = buildGame({ rom, manifest, textManifest });
const T = g.tactics;

/** The named moments, in the order a game reaches them; the first frame that matches each is the one hashed. */
function moment(m, v) {
  if (v.scene === 'title') return 'title';
  if (v.scene === 'result') return 'result-' + (v.result.winner === 0 ? 'win' : 'lose');
  if (v.clear) return v.clear.t >= 24 ? 'clear-' + (v.clear.winner === 0 ? 'win' : 'lose') : null;       // (tfix-4) the VICTORY banner over the map
  if (v.banner) return 'banner-' + (v.banner.side === 0 ? 'player' : 'enemy');
  if (m.cur && m.cur.k === 'sendout') return m.cur.t >= 6 ? 'sendout' : null;                             // (tfix-4) units coming out of their balls
  // (tfix-4) a typed message is hashed once its letters are all out (its first frames are the letters arriving)
  if (v.msg && v.msgFull && v.msg.join('') !== v.msgFull.join('')) return v.msg.join('').length >= 4 && !frames['typing'] ? 'typing' : null;
  if (v.units.some((u) => u.emote)) return 'bump-emote';
  if (v.units.some((u) => u.pop && u.pop.dy >= 4)) return v.units.some((u) => u.pop && u.pop.kind === 'miss') ? 'miss-pop' : 'hit-pop';    // (tfix-4) the number / MISS
  if (m.cur && m.cur.k === 'faint') return m.cur.t >= 8 && m.shown[m.cur.unit].sink > 4 ? 'faint' : null;
  if (m.cur && m.cur.k === 'drain') return m.cur.st && m.shown[m.cur.unit].hp < (m.cur.from + m.cur.to) / 2 ? 'drain' : null;
  if (v.msg && v.duel) return 'exchange-message';
  if (v.msg) return 'stage-message';
  if (m.cur && m.cur.k === 'walk' && m.cur.t > 3) return m.sim.phase === 1 ? 'walk-enemy' : 'walk';
  if (v.mode === 'busy') return null;
  if (v.mode === 'select') return 'reach-on';
  if (v.mode === 'target') return 'target';
  if (v.mode === 'forecast') return 'forecast';
  if (v.mode === 'free') return 'free';
  return v.mode;          // action, moves, mapmenu, peek
}
const NAMES = ['title', 'stage-message', 'typing', 'sendout', 'banner-player', 'free', 'peek', 'mapmenu', 'reach-on', 'walk', 'action', 'moves', 'target', 'forecast',
  'bump-emote', 'hit-pop', 'exchange-message', 'drain', 'faint', 'banner-enemy', 'walk-enemy', 'clear-win', 'result-win',
  // (C2 map/HUD) taken on the turn-1 detour: the three STATUS pages of your unit, a foe's ability / AI page, the reach with the route arrow, a
  // 3-digit-HP unit window, and the unit window of a dual-type unit beside the terrain window
  'status-p1', 'status-p2', 'status-p3', 'status-foe-p2', 'reach-path', 'info-3digit', 'info-dual'];

const frames = {}, views = {};
const p = makePlayer(g);
let m = T.init(SEED), detour = false;
const take = () => { const v = T.view(m), k = moment(m, v); if (k && !frames[k]) { frames[k] = g.screen.render(v).rgba; views[k] = v; } };
const snap = (name, v = T.view(m)) => { if (!frames[name]) { frames[name] = g.screen.render(v).rgba; views[name] = v; } };
// THE SWEEP (F24 / F27 / F11): with the cursor on every cell of the turn-1 map, no window may cover the cursor's cell, and the terrain window's ROM
// ring may never touch the unit window's type badges (drawWindow paints 6 px OUTSIDE a window's interior)
const RING = 6, sweep = { views: 0, tagOverCursor: [], terrOverBadge: [], tagOverBadge: [] };
const ringBox = (x, y, w, hh) => ({ x: x - RING, y: y - RING, w: w + 2 * RING, h: hh + 2 * RING });
const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function sweepCheck(v) {
  if (v.mode !== 'free' || !v.cursor) return;
  sweep.views++;
  const cur = { x: v.cursor.x - v.cam.x, y: v.cursor.y - v.cam.y, w: 16, h: 16 };
  let tag = null;
  if (v.turnTag) { const w = v.turnTag.w || 84; tag = ringBox(v.turnTag.left ? 8 : 240 - 8 - w, v.turnTag.place === 'top' ? 10 : 160 - 36, w, 26); if (over(tag, cur)) sweep.tagOverCursor.push(v.cursor.cell); }
  if (v.info) {
    const foe = v.info.side === 1, x = foe ? 240 - 8 - 120 : 8, y = v.info.place === 'top' ? 10 : 160 - 36;
    v.info.types.forEach((t, i) => {
      const b = { x: foe ? x - 8 - (i + 1) * 34 + 2 : x + 120 + 8 + i * 34, y: y + 5, w: 32, h: 16 };
      const T0 = v.gx && v.gx.terrain; if (T0 && over(ringBox(T0.x, T0.y, T0.w, T0.h), b)) sweep.terrOverBadge.push(v.cursor.cell);
      if (tag && over(tag, b)) sweep.tagOverBadge.push(v.cursor.cell);
    });
  }
}
for (let guard = 0; guard < 300000; guard++) {
  take();
  const v = T.view(m);
  // a detour on turn 1 that a winning script never needs: look at a foe's range, then open and close the map menu (both by keys)
  if (!detour && v.mode === 'free' && m.sim.turn === 1 && m.sim.phase === 0 && !T.busy(m)) {
    detour = true;
    const foe = m.sim.units.find((u) => u.side === 1), W = m.sim.terrain.w;
    const walkTo = (cell) => { for (let i = 0; i < 64 && m.cursor !== cell; i++) { const cx = m.cursor % W, cy = (m.cursor / W) | 0, gx = cell % W, gy = (cell / W) | 0; m = T.press(m, cx < gx ? 'right' : cx > gx ? 'left' : cy < gy ? 'down' : 'up').model; } };
    const home = m.cursor;
    walkTo(foe.cell); for (let i = 0; i < 90; i++) m = T.tick(m).model;
    m = T.press(m, 'a').model; for (let i = 0; i < 40 && !(T.view(m).overlay || {}).on; i++) m = T.tick(m).model; take(); m = T.press(m, 'b').model;
    m = T.press(m, 'start').model; take(); m = T.press(m, 'b').model;
    // a foe's STATUS, page 2 (its ROM ability and its AI in plain words)
    walkTo(foe.cell); m = T.press(m, 'x').model; m = T.press(m, 'right').model; snap('status-foe-p2'); m = T.press(m, 'b').model;
    walkTo(home); for (let i = 0; i < 90; i++) m = T.tick(m).model;
    // your unit's STATUS, all three pages (RIGHT turns them), and back with B
    m = T.press(m, 'x').model; snap('status-p1'); m = T.press(m, 'right').model; snap('status-p2'); m = T.press(m, 'right').model; m = T.press(m, 'down').model; snap('status-p3');
    m = T.press(m, 'right').model; c.eq(T.view(m).status && T.view(m).status.page, 0, 'STATUS: RIGHT on the last page wraps to the first');
    m = T.press(m, 'b').model; c.eq(T.view(m).mode, 'free', 'STATUS: B closes it');
    // the reach with the route arrow: select, then one cell up
    m = T.press(m, 'a').model; m = T.press(m, 'up').model; snap('reach-path');
    c.ok((T.view(m).overlay.path || []).length >= 2, 'select + a move of the cursor: the view carries the route to the cursor (FE movement arrow)', J(T.view(m).overlay));
    m = T.press(m, 'b').model; m = T.press(m, 'b').model;
    walkTo(home);
    // the sweep: every cell of the map under the cursor
    const S = m.sim.terrain;
    for (let cell = 0; cell < S.w * S.h; cell++) { walkTo(cell); for (let i = 0; i < 30; i++) m = T.tick(m).model; sweepCheck(T.view(m)); }
    walkTo(home); for (let i = 0; i < 90; i++) m = T.tick(m).model;
    // synthetic unit windows (the view is plain JSON): 3-digit HP, and a dual-type unit beside the terrain window
    { const v = JSON.parse(JSON.stringify(T.view(m))); if (v.info) { v.info.hp = 114; v.info.maxHp = 114; snap('info-3digit', v); } }
    { const v = JSON.parse(JSON.stringify(T.view(m))); if (v.info) { v.info.types = [10, 2]; v.info.st = 1; v.info.stg = -1; snap('info-dual', v); } }
    continue;
  }
  const k = p.next(m);
  if (k === null) break;
  m = k === 'tick' ? T.tick(m).model : T.press(m, k).model;
}
take();

// every moment reached
for (const n of NAMES) c.ok(!!frames[n], 'moment reached: ' + n);
c.eq(m.result && m.result.winner, 0, 'the scripted game on seed ' + SEED + ' is won');

// the renderer is pure: the same view twice, and the view after a JSON round trip, give the same pixels; frames are opaque and not flat
for (const n of Object.keys(frames)) {
  const a = fnv(g.screen.render(views[n]).rgba), b = fnv(g.screen.render(JSON.parse(JSON.stringify(views[n]))).rgba);
  c.ok(a === fnv(frames[n]) && b === a, 'render is a pure function of the view: ' + n, a + ' ' + b + ' ' + fnv(frames[n]));
  let opaque = true; const colours = new Set();
  for (let i = 0; i < frames[n].length; i += 4) { if (frames[n][i + 3] !== 255) opaque = false; if (colours.size < 40) colours.add(frames[n][i] << 16 | frames[n][i + 1] << 8 | frames[n][i + 2]); }
  c.ok(opaque && colours.size >= 16, 'frame is opaque and has at least 16 colours: ' + n, 'opaque ' + opaque + ' colours ' + colours.size);
}

// EVERY PIXEL IS A GBA COLOUR: the ROM's colours are 15-bit (5 bits a channel, expanded by gfxcodec.js as (c<<3)|(c>>2)), and the overlay / acted-unit
// darkening is the hardware's own BLDY on those 5-bit values (screen.js bldy). So every 8-bit channel of every frame must be such an expansion; a
// computed colour (a blend done in 8-bit space, a hand-picked tint) almost never is. Control: one channel set to 0x81 (not an expansion) is caught.
const gbaByte = (v) => v === (((v >> 3) << 3) | (v >> 5));
const offGba = (rgba) => { let n = 0; for (let i = 0; i < rgba.length; i++) if ((i & 3) !== 3 && !gbaByte(rgba[i])) n++; return n; };
for (const n of Object.keys(frames)) c.eq(offGba(frames[n]), 0, 'every pixel is a 15-bit GBA colour (ROM colours, BLDY for the overlay): ' + n);
{ const n0 = Object.keys(frames)[0], copy = Uint8Array.from(frames[n0]); copy[(240 * 80 + 120) * 4] = 0x81; c.ok(offGba(copy) === 1, 'control: one 8-bit-only channel value is caught (' + n0 + ')'); }
{ const { bldy } = await tmod('screen.js'); let bad = 0; for (let c5 = 0; c5 < 32; c5++) for (let evy = 0; evy <= 16; evy++) { const o = bldy((c5 << 3) | (c5 >> 2), evy); if (!gbaByte(o) || (o >> 3) !== c5 - ((c5 * evy) >> 4)) bad++; } c.eq(bad, 0, 'bldy() is the GBA brightness decrease on the 5-bit value for every level 0..31 and EVY 0..16'); }
// the overlay layers of the reach: your reach (blue) and the attack ring (red), both non-empty and both STEADY (no blink: F26)
c.ok(views['reach-on'] && views['reach-on'].overlay.layers.length === 2 && views['reach-on'].overlay.layers.every((L) => L.cells.length > 0 && L.on) && views['reach-on'].overlay.layers[0].shade === 'reach' && views['reach-on'].overlay.layers[1].shade === 'strike',
  'reach overlay: the reach (blue) and the attack ring (red) are both steady', J(views['reach-on'] && views['reach-on'].overlay.layers.map((L) => [L.shade, L.cells.length, L.on])));
c.ok(views.peek && views.peek.overlay.layers[1].cells.length > 0 && views.peek.overlay.layers[0].shade === 'peek' && views.peek.overlay.layers[1].shade === 'peekStrike', "a foe's peek has its OWN tints (purple reach, deep-red ring), never your blue", J(views.peek && views.peek.overlay.layers.map((L) => [L.shade, L.cells.length])));
c.ok(views.peek && views.peek.turnTag && views.peek.turnTag.lines[1] === 'FOE RANGE', "a foe's peek is labelled FOE RANGE in the turn tag", J(views.peek && views.peek.turnTag));
{ // the tints are COLOUR, not darkness: a reach cell turns bluer than the bare map, a strike cell redder (pixel means over the layer's cells)
  const v = views['reach-on'], bare = JSON.parse(JSON.stringify(v)); bare.overlay = null;
  const a = g.screen.render(v).rgba, b0 = g.screen.render(bare).rgba, W = v.map.w;
  const mean = (rgba, cells) => { const s0 = [0, 0, 0]; let n = 0; for (const cl of cells) { const x = (cl % W) * 16 - v.cam.x + 4, y = ((cl / W) | 0) * 16 - v.cam.y + 4; if (x < 0 || y < 0 || x > 236 || y > 156) continue; const i = (y * 240 + x) * 4; s0[0] += rgba[i]; s0[1] += rgba[i + 1]; s0[2] += rgba[i + 2]; n++; } return n ? s0.map((q) => q / n) : null; };
  const [R0, S0] = v.overlay.layers.map((L) => L.cells), ra = mean(a, R0), rb = mean(b0, R0), sa = mean(a, S0), sb = mean(b0, S0);
  c.ok(ra && rb && ra[2] - ra[0] > rb[2] - rb[0], 'reach cells are BLUER than the bare map (the GBA alpha blend toward the ROM Water-badge blue)', J([ra, rb]));
  c.ok(sa && sb && sa[0] - sa[2] > sb[0] - sb[2], 'attack-ring cells are REDDER than the bare map (toward the ROM text red)', J([sa, sb]));
  const { TINT, BADGE, blend } = await tmod('screen.js');
  c.eq(g.pack.types[BADGE.water].name + '/' + g.pack.types[BADGE.poison].name, 'Water/Poison', 'the tint badges are the ROM Water and Poison type badges');
  let bad = 0; for (let a5 = 0; a5 < 32; a5++) for (let b5 = 0; b5 < 32; b5 += 3) for (const t of Object.values(TINT)) { const o = blend((a5 << 3) | (a5 >> 2), (b5 << 3) | (b5 >> 2), t.eva, t.evb); if (!gbaByte(o) || (o >> 3) !== Math.min(31, (a5 * t.eva + b5 * t.evb) >> 4)) bad++; }
  c.eq(bad, 0, 'blend() is the GBA BLDALPHA on 5-bit values for every tint');
}
// F25 / F28: every unit carries its side and HP in the view, and the picture CHANGES when only a unit's side changes (the side mark is drawn)
{ const v = JSON.parse(JSON.stringify(views.free)), u0 = v.units.find((u) => u.visible && u.side === 0);
  c.ok(v.units.every((u) => Number.isInteger(u.hp) && Number.isInteger(u.maxHp)), 'every unit in the view carries its HP (the map gauge)', J(v.units.map((u) => [u.id, u.hp, u.maxHp])));
  const a = fnv(g.screen.render(v).rgba); u0.side = 1; const b = fnv(g.screen.render(v).rgba);
  c.ok(a !== b, 'the map marks a unit\'s SIDE: the same unit drawn as a foe gives a different picture (blue vs red mark)', a + ' ' + b);
  u0.side = 0; u0.hp = 1; const d = fnv(g.screen.render(v).rgba); c.ok(d !== a, 'the map gauge shows HP: the same unit at 1 HP gives a different picture', a + ' ' + d); }
// F27 / F24 / F11: the sweep
c.ok(sweep.views > 20, 'the sweep looked at the map with the cursor on ' + sweep.views + ' cells');
c.eq(sweep.tagOverCursor, [], 'the turn tag never covers the cursor\'s cell (FE corner windows)');
c.eq(sweep.terrOverBadge, [], 'the terrain window (ring included) never covers a type badge');
c.eq(sweep.tagOverBadge, [], 'the turn tag (ring included) never covers a type badge');
// F10 / F32: the STATUS pages carry the ROM ability, nature, EXP, and each move's POW / ACC / category / description
{ const s1 = views['status-p1'] && views['status-p1'].status, s2 = views['status-p2'] && views['status-p2'].status, s3 = views['status-p3'] && views['status-p3'].status;
  c.ok(s1 && s1.page === 0 && s2 && s2.page === 1 && s3 && s3.page === 2, 'STATUS turns through three pages', J([s1 && s1.page, s2 && s2.page, s3 && s3.page]));
  c.ok(s2 && s2.ability && s2.ability.name && s2.ability.desc && s2.nature && s2.nature.name, 'STATUS page 2: the ROM ability (name + description) and nature', J(s2 && [s2.ability, s2.nature]));
  c.ok(s2 && s2.exp && Number.isInteger(s2.exp.pts) && /^NEXT \d+$/.test(s2.exp.next), 'STATUS page 2: EXP and EXP to next level (the ROM growth table)', J(s2 && s2.exp));
  const pk = g.pack, u0 = m.sim ? null : null;
  c.ok(s3 && s3.moves.every((mv) => mv.pow !== undefined && mv.acc !== undefined && Number.isInteger(mv.cat) && typeof mv.desc === 'string'), 'STATUS page 3: every move has POW, ACC, category and the ROM description', J(s3 && s3.moves));
  c.ok(s3 && s3.mv === 1, 'STATUS page 3: DOWN picks the next move (its description is shown)', J(s3 && s3.mv));
  c.ok(s1 && s1.stats.every((r) => Number.isInteger(r.value) && Number.isInteger(r.base)), 'STATUS page 1: each stat as it stands (stage applied) and its base', J(s1 && s1.stats));
  const sf = views['status-foe-p2'] && views['status-foe-p2'];
  c.ok(sf && sf.status && sf.status.page === 1 && sf.status.exp === null && sf.gx && /^[A-Z: ]+$/.test(sf.gx.ai || 'x'), "a foe's page 2: no EXP, its AI in plain words", J(sf && [sf.status && sf.status.exp, sf.gx && sf.gx.ai])); }
// F29 / F49 / F108: the forecast names both moves (the counter or NO COUNTER), the defender panel holds a foe, a spread move lists every unit
{ const fv = views.forecast, fc = fv && fv.forecast;
  g.screen.render(fv); const said = g.screen.said();
  c.ok(fc && fc.left.move && said.includes(fc.left.move), 'forecast: the attacker\'s move is drawn on its side', J(fc && fc.left.move));
  c.ok(fc && (fc.right.counter ? said.includes(fc.right.counter) : said.includes('NO COUNTER')), 'forecast: the counter move is drawn (or NO COUNTER)', J(fc && fc.right.counter));
  c.ok(fc && fc.right.side === 1, 'forecast: the defender panel holds a FOE', J(fc && fc.right.side));
  c.ok(fc && Number.isInteger(fc.left.after) && Number.isInteger(fc.right.after), 'forecast: HP after the exchange on both sides', J(fc && [fc.left.after, fc.right.after]));
  c.ok(fc && fc.chips[0].on !== fc.chips[1].on, 'forecast: exactly one chip is the chosen one', J(fc && fc.chips));
  if (fc && fc.count > 1) c.ok(fc.list && fc.list.length === fc.count, 'forecast: a spread move lists every unit it hits', J(fc.list)); }

// [v2] THREE-DIGIT HP: a unit window with "185/185" / "202/202" keeps the whole name (it was cut to "CHARIZA" / "GYARADO") and the numbers clear the HP
// bar's end (they ran over it); the windows widen only for such numbers (two-digit frames above are unchanged: the golden)
{
  const vInfo = Object.values(views).find((v) => v && v.info), vDuel = Object.values(views).find((v) => v && v.duel);
  c.ok(!!vInfo && !!vDuel, 'a frame with a unit window and one with the duel windows were reached');
  if (vInfo && vDuel) {
    g.screen.said();
    const d = JSON.parse(JSON.stringify(vDuel));
    Object.assign(d.duel.left, { name: 'CHARIZARD', hp: 185, maxHp: 185 }); Object.assign(d.duel.right, { name: 'GYARADOS', hp: 202, maxHp: 202 });
    const fd = g.screen.render(d).rgba, said = g.screen.said();
    // side by side the windows cannot widen (their 6 px rings would overlap): a name that does not fit beside "185/185" keeps its whole name and the
    // window shows the HP alone (Fire Emblem's forecast), the bar giving the fraction
    c.ok(['CHARIZARD', 'GYARADOS'].every((t) => said.includes(t)) && (said.includes('185/185') || said.includes('185')) && (said.includes('202/202') || said.includes('202')), 'duel windows: both whole names and both HP are drawn', J(said.filter((t) => /CHAR|GYA|\d/.test(t))));
    const d2 = JSON.parse(JSON.stringify(vDuel)); Object.assign(d2.duel.left, { name: 'PIKACHU', hp: 31, maxHp: 40 });
    g.screen.render(d2); c.ok(g.screen.said().includes('31/40'), 'duel windows: a name that fits keeps HP as current/max (31/40)');
    for (const side of [d.duel.left, d.duel.right]) {
      Object.assign(side, { name: 'BUTTERFREE', hp: 999, maxHp: 999 });
    }
    g.screen.render(d); const said2 = g.screen.said();
    c.ok(said2.includes('BUTTERFREE') && (said2.includes('999') || said2.includes('999/999')), 'duel windows with two 10-letter names at 999 HP: the whole name and the HP', J(said2.filter((t) => /BUTT|\d/.test(t))));
    const solo = { ...JSON.parse(JSON.stringify(vDuel)), duel: null, solo: { ...vDuel.duel.left, name: 'CHARIZARD', hp: 185, maxHp: 185 } };
    g.screen.render(solo); const ss = g.screen.said(); c.ok(ss.includes('CHARIZARD') && ss.includes('185/185'), 'the solo window (it can widen) keeps the whole name beside 185/185', J(ss));
    // the info window (not compact): the bar ends at x + 26 + label + 48; no text pixel in the 2 columns after it, on the numbers' rows
    const iv = JSON.parse(JSON.stringify(vInfo)); Object.assign(iv.info, { name: 'GYARADOS', hp: 202, maxHp: 202, side: 0, place: 'top', st: 0 });
    const fi = g.screen.render(iv).rgba, said3 = g.screen.said();
    c.ok(said3.includes('GYARADOS') && said3.includes('202/202'), 'the info window draws GYARADOS and 202/202', J(said3.filter((t) => /GYA|\//.test(t))));
    const bw = g.kit.ui.assets.renderBar('hpGreen', 48, 6).width, lw = g.kit.ui.assets.get('healthbox.hpLabel').width;
    const x0 = 8, y0 = 10, barEnd = x0 + 26 + lw + bw, px = (x, y) => { const i = (y * 240 + x) * 4; return (fi[i] << 16) | (fi[i + 1] << 8) | fi[i + 2]; };
    const bg = px(barEnd + 1, y0 + 4), cols = [];
    for (let y = y0 + 10; y <= y0 + 20; y++) for (const x of [barEnd]) if (px(x, y) !== bg) cols.push(x + ',' + y + ':' + px(x, y).toString(16));
    c.ok(cols.length === 0, 'the info window: nothing is drawn in the column after the HP bar\'s end on the numbers\' rows (the numbers clear the bar; bar ' + bw + ' px)', cols.slice(0, 6).join(' '));
    writePNG(path.join(outDir('screen'), 'hp3-duel.png'), 480, 320, scaleRGBA(240, 160, fd, 2).rgba);
    writePNG(path.join(outDir('screen'), 'hp3-info.png'), 480, 320, scaleRGBA(240, 160, fi, 2).rgba);
  }
}

// contact sheets for a person (scratch output, never committed)
const dir = outDir('screen');
for (const n of Object.keys(frames)) writePNG(path.join(dir, n + '.png'), 480, 320, scaleRGBA(240, 160, frames[n], 2).rgba);
console.log('contact sheets: ' + dir);

// the golden
const hashes = Object.fromEntries(NAMES.filter((n) => frames[n]).map((n) => [n, fnv(frames[n])]));
if (UPDATE) {
  fs.writeFileSync(GOLDEN, JSON.stringify({ schema: 1, seed: SEED, note: 'FNV-1a 32 of the 240x160 RGBA of each named moment (tools/pokemonTactics_screen_test.mjs). Hashes only: no pixels.', frames: hashes }, null, 2) + '\n');
  console.log('golden written: ' + GOLDEN);
}
const golden = fs.existsSync(GOLDEN) ? JSON.parse(fs.readFileSync(GOLDEN, 'utf8')) : null;
c.ok(!!golden, 'golden exists (run with --update once)');
if (golden) {
  c.eq(golden.seed, SEED, 'golden seed');
  for (const n of NAMES) c.eq(hashes[n], golden.frames[n], 'frame equals golden: ' + n);
  // ONE-BIT CONTROL: flip the lowest bit of one byte of a frame; its hash must no longer match the golden
  for (const n of ['title', 'forecast', 'exchange-message']) {
    if (!frames[n]) continue;
    const copy = Uint8Array.from(frames[n]); copy[(240 * 80 + 120) * 4 + 1] ^= 1;
    c.ok(fnv(copy) !== golden.frames[n], 'one-bit control: a frame with one bit flipped does not match the golden: ' + n);
  }
}
c.finish();
