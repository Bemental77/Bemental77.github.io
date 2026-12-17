// pokemonTactics/js/present.js -- THE SCREEN CHANGES, AS THE ROM MAKES THEM: the presenter between the game's picture (campaign_game.js render, the
// move cut-in, VERSUS) and the canvas. The game's screens change from one tick to the next (campaign.js sets c.scene); drawn as they are, every change
// was a CUT -- the overworld became PREPARATIONS in one frame, PREPARATIONS became the battle in one frame, the battle's end became the story screen in
// one frame, a move's cut-in replaced the map in one frame. The ROM never cuts: every screen change goes through black (or white) by a palette fade,
// and a battle starts with its battle transition. This module plays those, on the picture the game hands it.
//
//   const P = createPresenter();
//   P.frame(raw, key, info) -> { width, height, rgba }  // once per drawn frame: raw = the game's picture, key = which screen it is (keyOf below);
//                                                       // info() (called only when the key changes) -> { battle: 'trainer' | 'wild', foeLv, myLv }
//   P.step()                                            // once per 59.7275 Hz tick: the transition moves on one frame
//   P.holding()                                         // the OLD screen is still leaving: the page does not tick the game (the ROM's fade runs
//                                                       // before the next screen starts) and takes no input
//   P.busy()                                            // a transition is on screen (leaving or arriving): no input (the ROM locks field controls)
//   P.state()                                           // for the test hook: { kind, t, n, count, log }
//
// THE ROM'S RULES (pret/pokefirered, the Ultra Violet ROM's engine; SoulGold's field fades are the same 16-step blend):
//  - FADE: src/palette.c BeginNormalPaletteFade(PALETTES_ALL, delay 0, ...): deltaY = 2, one step a frame -> 16 / 2 = 8 frames to black, 8 back.
//    The colour is blended on the GBA's 5-bit channels: c + ((target - c) * y >> 4) (palette.c BlendPalette). Every field screen change
//    (field_fadetransition.c: warps, the START menu's screens, the bag, the party) is FADE_TO_BLACK then FADE_FROM_BLACK.
//  - THE BATTLE TRANSITION: src/battle_setup.c GetTrainerBattleTransition / GetWildBattleTransition pick it; src/battle_transition.c plays it:
//      the intro (Task_Intro: CreateIntroTask(0, 0, 2, 2, 2)): the whole picture blended toward RGB(11, 11, 11) by 2 a frame to 16 and back, twice
//      (32 frames), then the main effect, which ends with the screen black (FadeScreenBlack). Implemented here, line for line:
//      B_TRANSITION_ANGLED_WIPES (trainer, ordinary map, the foe's lead NOT below yours -- the first rival battle: Lv5 against Lv5): 7 black wedges
//      (sAngledWipes_MoveData), each a line walked 16 steps a frame by InitBlackWipe / UpdateBlackWipe, the WIN0 span of every scanline it crosses cut
//      at it; and B_TRANSITION_SLICE (wild, the foe below you): the odd rows slide left, the even rows right, speed 1 << 8 rising by an accel that
//      doubles to 128. Every other one the ROM has needs its own graphics (POKEBALLS_TRAIL's sliding ball, BIG_POKEBALL, the mugshots) or
//      HBlank effects not reproduced yet: those battles play ANGLED_WIPES (trainer) / SLICE (wild) and that choice is the SITE'S, marked here.
//    After the transition the battle screen is entered from black (the ROM's battle intro: the screen fades in from black).
//  - A MOVE'S CUT-IN (Fire Emblem's battle scene): the map fades out and the scene fades in the same way, at twice the speed (BeginNormalPaletteFade
//    delay -2: deltaY 4, 4 frames each way), so an enemy phase is not slowed by a second a strike (Fire Emblem GBA's map->battle fade is that short).
//  - A screen that is ALREADY black when it is left or entered (a warp's fade, the town's own fade in) is not faded again.
// Menus and message boxes open at once, as the ROM's do (no transition): a window drawn over the same screen does not change the key.
//
// Pure ES module (browser + Node): no DOM, no timers.

const W = 240, H = 160, N = W * H;
export const FADE_DELTA = 2;               // palette.c: deltaY = 2 (delay 0)
export const CUT_DELTA = 4;                // palette.c: deltaY = 2 + (-delay), delay -2
export const GRAY5 = 11;                   // battle_transition.c: RGB(11, 11, 11)
export const ANGLED_WIPES = Object.freeze([ // battle_transition.c sAngledWipes_MoveData: startX, startY, endX, endY, yDirection
  [56, 0, 0, 160, 0], [104, 160, 240, 88, 1], [240, 72, 56, 0, 1], [0, 32, 144, 160, 0], [144, 160, 184, 0, 1], [56, 0, 168, 160, 0], [168, 160, 48, 0, 1]]);
export const ANGLED_END_DELAYS = Object.freeze([1, 1, 1, 1, 1, 1, 0]);

const to5 = (c8) => c8 >> 3, to8 = (c5) => (c5 << 3) | (c5 >> 2);
/** palette.c BlendPalette: a 5-bit channel moved toward t5 by y / 16 */
export const blend5 = (c8, y, t5) => { const c = to5(c8); return to8(c + (((t5 - c) * y) >> 4)); };
const LUT = new Map();
function lutOf(y, t5) { const k = y * 64 + t5; let t = LUT.get(k); if (!t) { t = new Uint8Array(256); for (let v = 0; v < 256; v++) t[v] = blend5(v, y, t5); LUT.set(k, t); } return t; }
/** the whole picture blended toward the 5-bit grey / black / white t5 by y (0..16) into out */
export function blendAll(src, out, y, t5) {
  const t = lutOf(Math.max(0, Math.min(16, y)), t5);
  for (let i = 0; i < N * 4; i += 4) { out[i] = t[src[i]]; out[i + 1] = t[src[i + 1]]; out[i + 2] = t[src[i + 2]]; out[i + 3] = 255; }
  return out;
}

/** ANGLED_WIPES, frame by frame: -> an array of per-frame scanline spans [left, right) (Uint8Array pairs), the last one all closed. Pure: the ROM's
 *  integer walk (UpdateBlackWipe with xExact / yExact) and the 16 steps a frame (AngledWipes_DoWipe), the one-frame delays between wipes. */
export function angledWipeFrames() {
  const buf = new Int16Array(H * 2); for (let y = 0; y < H; y++) { buf[y * 2] = 0; buf[y * 2 + 1] = W; }
  const out = [];
  const snap = () => out.push(Int16Array.from(buf));
  for (let id = 0; id < ANGLED_WIPES.length; id++) {
    const [sx, sy, ex, ey, dir] = ANGLED_WIPES[id];
    const d = { cx: sx, cy: sy, xm: 1, ym: 1, xd: ex - sx, yd: ey - sy, tmp: 0 };
    if (d.xd < 0) { d.xd = -d.xd; d.xm = -1; }
    if (d.yd < 0) { d.yd = -d.yd; d.ym = -1; }
    const update = () => {
      if (d.xd > d.yd) { d.cx += d.xm; d.tmp += d.yd; if (d.tmp > d.xd) { d.cy += d.ym; d.tmp -= d.xd; } }
      else { d.cy += d.ym; d.tmp += d.xd; if (d.tmp > d.yd) { d.cx += d.xm; d.tmp -= d.yd; } }
      let n = 0;
      if ((d.xm > 0 && d.cx >= ex) || (d.xm < 0 && d.cx <= ex)) { n++; d.cx = ex; }
      if ((d.ym > 0 && d.cy >= ey) || (d.ym < 0 && d.cy <= ey)) { n++; d.cy = ey; }
      return n === 2;
    };
    let done = false;
    while (!done) {                                      // one frame: up to 16 steps
      let finished = false;
      for (let i = 0; i < 16; i++) {
        if (d.cy >= 0 && d.cy < H) {
          let l = buf[d.cy * 2], r = buf[d.cy * 2 + 1];
          if (dir === 0) { if (l < d.cx) l = d.cx; if (l > r) l = r; }
          else { if (r > d.cx) r = d.cx; if (r <= l) r = l; }
          buf[d.cy * 2] = l; buf[d.cy * 2 + 1] = r;
        }
        if (finished) { done = true; break; }
        finished = update();
      }
      snap();
    }
    for (let k = 1; k < ANGLED_END_DELAYS[id]; k++) snap();        // AngledWipes_StartNext: --tDelay == 0 (a delay of 1 adds no frame)
  }
  const black = new Int16Array(H * 2); out.push(black);              // FadeScreenBlack
  return out;
}
/** SLICE, frame by frame: -> the effect's x for each frame (Slice_Main), the last 240 (then FadeScreenBlack) */
export function sliceFrames() {
  const xs = []; let x = 0, speed = 1 << 8, accel = 1;
  for (;;) {
    x += speed >> 8; if (x > W) x = W;
    if (speed <= 0xfff) speed += accel;
    if (accel < 128) accel <<= 1;
    xs.push(x);
    if (x >= W) break;
  }
  return xs;
}
const WIPES = angledWipeFrames(), SLICES = sliceFrames();
const INTRO = (() => { const ys = []; for (let k = 0; k < 2; k++) { for (let y = 2; y <= 16; y += 2) ys.push(y); for (let y = 14; y >= 0; y -= 2) ys.push(y); } return ys; })();

/** The screen a campaign model is on, for the presenter: its scene, and inside a stage the stage's own screen (the map / the result). Windows, menus
 *  and message boxes over the same screen are not part of it (they open at once, as the ROM's). The overworld's maps are one key: town.js fades its
 *  own warps. */
export function keyOf(c, cut = false) {
  if (!c) return 'none';
  if (cut) return 'cut';
  const inner = (c.scene === 'battle' || c.scene === 'quick' || c.scene === 'prepmap') && c.inner ? ':' + (c.inner.scene || '') : '';
  return c.scene + inner;
}
const isBattleStart = (from, to) => /^(ow|world)/.test(from) && /^(deploy|battle|quick)/.test(to);

/** The plan for one change of screen: the frames the old screen leaves in (each a function of the held picture), then the frames the new one
 *  arrives in. */
export function planFor(from, to, info = null) {
  if (from === 'cut' || to === 'cut') return { kind: 'cut', out: 16 / CUT_DELTA, inn: 16 / CUT_DELTA, delta: CUT_DELTA };
  if (isBattleStart(from, to)) {
    const i = (info && info()) || {};
    if (i.battle === 'wild') return { kind: 'slice', intro: true, out: INTRO.length + SLICES.length + 1, inn: 16 / FADE_DELTA, delta: FADE_DELTA, rom: (i.foeLv | 0) < (i.myLv | 0) ? 'SLICE' : 'WHITE_BARS_FADE (site: SLICE)' };
    return { kind: 'wipes', intro: true, out: INTRO.length + WIPES.length, inn: 16 / FADE_DELTA, delta: FADE_DELTA, rom: (i.foeLv | 0) < (i.myLv | 0) ? 'POKEBALLS_TRAIL (site: ANGLED_WIPES)' : 'ANGLED_WIPES' };
  }
  return { kind: 'fade', out: 16 / FADE_DELTA, inn: 16 / FADE_DELTA, delta: FADE_DELTA };
}

function lum(rgba) { let s = 0; for (let i = 0; i < rgba.length; i += 64) s += rgba[i] + rgba[i + 1] + rgba[i + 2]; return s / (rgba.length / 64) / 3; }

export function createPresenter() {
  let key = null, cur = null, count = 0;
  const last = new Uint8Array(N * 4), held = new Uint8Array(N * 4), out = new Uint8Array(N * 4);
  let haveLast = false;
  const log = [];
  const frameOf = (rgba) => ({ width: W, height: H, rgba });
  function leaving(t) {                                   // the old screen's frame t of the out phase
    const p = cur.plan;
    if (p.kind === 'fade' || p.kind === 'cut') return blendAll(held, out, Math.min(16, (t + 1) * p.delta), 0);
    if (t < INTRO.length) return blendAll(held, out, INTRO[t], GRAY5);
    const k = t - INTRO.length;
    if (p.kind === 'wipes') {
      const spans = WIPES[Math.min(k, WIPES.length - 1)];
      out.fill(0);
      for (let y = 0; y < H; y++) { const l = Math.max(0, spans[y * 2]), r = Math.min(W, spans[y * 2 + 1]); if (r > l) out.set(held.subarray((y * W + l) * 4, (y * W + r) * 4), (y * W + l) * 4); }
      for (let i = 3; i < N * 4; i += 4) out[i] = 255;
      return out;
    }
    // slice
    out.fill(0); for (let i = 3; i < N * 4; i += 4) out[i] = 255;
    if (k >= SLICES.length) return out;
    const e = SLICES[k];
    for (let y = 0; y < H; y++) {
      if (y & 1) { for (let x = 0; x < W - e; x++) { const s = (y * W + x + e) * 4, d = (y * W + x) * 4; out[d] = held[s]; out[d + 1] = held[s + 1]; out[d + 2] = held[s + 2]; } }
      else { for (let x = e; x < W; x++) { const s = (y * W + x - e) * 4, d = (y * W + x) * 4; out[d] = held[s]; out[d + 1] = held[s + 1]; out[d + 2] = held[s + 2]; } }
    }
    return out;
  }
  return {
    frame(raw, k, info = null) {
      if (key !== null && k !== key && haveLast) {
        if (cur && cur.t < cur.plan.out) cur.to = k;           // a change while the old screen is still leaving: it keeps leaving, to the newest screen
        else {
          const plan = planFor(key, k, info);
          if (cur) { const t = cur.t - cur.plan.out; blendAll(last, held, 16 - Math.min(16, (t + 1) * cur.plan.delta), 0); }   // while arriving: what is shown leaves
          else held.set(last);
          const skipOut = lum(held) < 3 && plan.kind !== 'wipes' && plan.kind !== 'slice', skipIn = lum(raw.rgba) < 3;
          cur = { plan, t: skipOut ? plan.out : 0, skipIn, from: key, to: k };
          count++; log.push({ from: key, to: k, kind: plan.kind, rom: plan.rom || null, skipOut, skipIn }); if (log.length > 200) log.shift();
        }
      }
      key = k; last.set(raw.rgba); haveLast = true;
      if (!cur) return raw;
      const p = cur.plan;
      if (cur.t < p.out) return frameOf(leaving(cur.t));
      const t = cur.t - p.out;
      if (cur.skipIn || t >= p.inn) { cur = null; return raw; }
      return frameOf(blendAll(raw.rgba, out, 16 - (t + 1) * p.delta, 0));
    },
    step() { if (cur) { cur.t++; if (cur.t >= cur.plan.out + (cur.skipIn ? 0 : cur.plan.inn)) cur = null; } },
    holding: () => !!cur && cur.t < cur.plan.out,
    busy: () => !!cur,
    reset() { cur = null; key = null; haveLast = false; },
    state: () => ({ kind: cur ? cur.plan.kind : null, t: cur ? cur.t : 0, n: cur ? cur.plan.out + cur.plan.inn : 0, count, log: log.slice() }),
  };
}
