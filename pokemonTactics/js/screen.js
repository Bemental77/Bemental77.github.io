// pokemonTactics/js/screen.js -- DRAWS THE GAME FROM THE ROM: view (model.js) -> 240x160 RGBA.
//
//   const screen = createScreen({ ui, world, art, stage });     // ui = battle_ui.js createBattleUi(rom), world = world_rom.js loadWorld(rom),
//                                                                // art = editor_art.js createArtKit(rom), stage = field.js loadStage(...)
//   const f = screen.render(view);                               // { width: 240, height: 160, rgba: Uint8Array }
//   screen.draw(view, into);                                     // the same into a caller's Uint8ClampedArray(240*160*4) (an ImageData's data)
//
// EVERY PIXEL IS THE ROM'S (pokemonarena/INAPP.md rule 1; plan.md §1 rule 3):
//   * the stage: the ROM's own map (world_rom.js renderView through a clamped camera: what lies under the Pokemon and what lies over them);
//   * the units: the ROM's OVERWORLD FOLLOWER sprites (graphics id 0x4000 | species: the 32x32 walkers the hack draws behind the player), in their own
//     palettes, with their own walk frames (world.ow.walker: one stand and one walk picture per direction, east = west mirrored, as the ROM's anim
//     lists say). The party icons (battle_ui.js drawIcon: the ROM's 2-frame 32x32 menu icons) are used in the windows;
//   * the "!" over an attacker: the ROM's emote icon (world.emotes);
//   * a unit's major status: the ROM's own status icons (uiassets 'icon.status', the party menu's PSN / PAR / SLP / FRZ / BRN / FRB strip), in the
//     unit windows and on the map under the unit;
//   * windows, letters, cursor glyph, message box, HP label and HP bar, type badges, party-menu chips: the ROM's (battle_ui.js / uiassets.js / editor_art.js);
//   * THE CURSOR on the map: the four corners of the ROM's window ring (drawWindow), cut out and laid on the cell's corners;
//   * THE RANGE OVERLAY: the cell's own decoded metatile ALPHA-BLENDED BY THE GBA'S OWN RULE (BLDALPHA) toward one ROM colour: each 8-bit channel of
//     the pixel and of the colour is taken back to its 5-bit value (gfxcodec.js expands c5 as (c5<<3)|(c5>>2), so c8>>3 is exact), mixed as the
//     hardware does, min(31, (a * EVA + b * EVB) >> 4), and expanded again (TINT, blend). So every pixel drawn is a colour the GBA itself would
//     show; the colours mixed in are the ROM's (the Water / Poison type badges' blue / purple, the ROM text red), none invented (the screen test
//     checks every pixel is a 15-bit GBA colour). Layers (model.js view.overlay.layers), all steady: your reach blue, its attack ring red, a foe's
//     reach purple and its ring deep red, the aim cells red, the cells a chosen aim hits deep red; overlay.path: the route arrow. An acted unit is
//     its own pixels under BLDY (the brightness decrease). The old darken-and-blink default was an OWNER decision (plan.md §6.3), still pending:
//     setting TINT back restores it.
//   * THE SIDE MARK: under every unit a blend toward its side's colour (yours blue, a foe red) and a 14x4 HP gauge in the ROM HP bar's own fill.
// No pixel art, no colour table and no picture is written here: the only colours named are ui.TEXT (the ROM's text palette) for letters.
// WORDS: ROM strings (species, moves, the trainer, battle messages) come in the view; the words the ROM lacks come from words.js (the view carries them
// already filled in). Every string drawn passes `said` so the rule audit can check them.
//
// Pure ES module (browser + Node): no DOM, no timers. It keeps decoded pictures (the map view buffers, sprites) between frames.

import { Frame, makeHelpers, SCREEN_W, SCREEN_H } from './frame.js';
import { GFX } from '../../pokemonarena/js/world_rom.js';
import { hpBarColor, hpFillPixels } from '../../pokemonarena/js/battle_ui.js';
import { word } from './words.js';
// [genre:screen] begin
import { createGenreScreen } from './genre_screen.js';
// [genre:screen] end
import { createMapxScreen } from './mapx_screen.js';   // [mapx:screen]
import { createFacingScreen } from './facing_screen.js';   // [fh:screen] the facing select, the forecast's BACK / SIDE / HIGH marks, the height
import { createCxScreen } from './cx_screen.js';       // [cx:screen] charge time and rescue
import { seeThrough, fillColours } from './place.js';               // [uiclear] one placement system: a box over a unit is drawn see-through

export const CELL = 16;
/** BLDY EVY (0..16, the GBA brightness-decrease coefficient) per overlay layer and for an acted unit. */
export const SHADE = Object.freeze({ reach: 8, peek: 8, strike: 12, attack: 12, dim: 6, chipOff: 6 });
/** THE RANGE TINTS (owner rule "no colour painted on" kept: the hardware's alpha blend of a ROM pixel and a ROM colour, never a new colour).
 *  BLDALPHA on 5-bit channels: out = min(31, (pixel * EVA + colour * EVB) >> 4). col: screen.js tintCol (blue / purple / red, all ROM colours). */
export const TINT = Object.freeze({
  reach: Object.freeze({ col: 'blue', eva: 8, evb: 8 }),          // your unit's move cells: blue (FE)
  strike: Object.freeze({ col: 'red', eva: 9, evb: 7 }),          // the cells it can attack from somewhere it can stop: red (FE)
  peek: Object.freeze({ col: 'purple', eva: 8, evb: 8 }),         // a FOE's move cells: purple, never your blue
  peekStrike: Object.freeze({ col: 'red', eva: 7, evb: 9 }),      // a foe's attack ring: deeper red
  attack: Object.freeze({ col: 'red', eva: 10, evb: 6 }),         // aiming: the cells a move may be aimed at
  hit: Object.freeze({ col: 'red', eva: 5, evb: 11 }),            // aiming: the cells of the units the chosen aim hits
  danger: Object.freeze({ col: 'red', eva: 12, evb: 4 }),         // the danger zone's fill (genre_screen.js)
  ally: Object.freeze({ col: 'blue', eva: 4, evb: 12 }),          // the side mark under your units
  foe: Object.freeze({ col: 'red', eva: 4, evb: 12 }),            // ... and under a foe
});
/** SoulGold's type ids of the two badges whose colours the tints use (editor_art.js typeBadge; checked by name in the screen test). */
export const BADGE = Object.freeze({ water: 12, poison: 4 });
/** The GBA's alpha blend (BLDALPHA) on one 8-bit channel of a ROM colour toward another ROM colour: 5-bit, min(31, (a*EVA + b*EVB) >> 4), expanded. */
export function blend(a8, b8, eva, evb) { const o = Math.min(31, ((a8 >> 3) * eva + (b8 >> 3) * evb) >> 4); return (o << 3) | (o >> 2); }
/** The GBA's brightness decrease on one 8-bit channel of a ROM colour: 5-bit, I - (I * EVY) >> 4, expanded as gfxcodec.js does. */
export function bldy(c8, evy) { const c5 = c8 >> 3, o = c5 - ((c5 * evy) >> 4); return (o << 3) | (o >> 2); }
const LUTS = new Map();
function lutOf(evy) { let t = LUTS.get(evy); if (!t) { t = new Uint8Array(256); for (let v = 0; v < 256; v++) t[v] = bldy(v, evy); LUTS.set(evy, t); } return t; }

/** The ROM's status icons: one 32x8 strip per status, stacked (battle_ui.js STATUS_ICON order); -> statusIcon(engine ST code) = { w, h, rgba } or null. */
export function statusIconsOf(ui) {
  const stIcons = ui.assets.get('icon.status'), stIconsRGBA = ui.assets.rgba(stIcons, { transparent0: true });
  const ST_ROW = { 1: 2, 2: 0, 3: 4, 4: 3, 5: 1, 6: 0, 7: 7, 8: 6 };     // 8: FNT (model.js, a fainted unit's window)
  const stCut = new Map();
  /** The icon's own pixels for ST code `st` (cut out once; the strip's empty right part is trimmed by its opaque columns). */
  function statusIcon(st) {
    let c = stCut.get(st);
    if (c === undefined) {
      const row = ST_ROW[st];
      if (row === undefined) { stCut.set(st, null); return null; }
      const W0 = stIcons.width, full = new Uint8Array(32 * 8 * 4);
      let wmax = 0;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 32; x++) {
        const si = ((row * 8 + y) * W0 + x) * 4, di = (y * 32 + x) * 4;
        for (let k = 0; k < 4; k++) full[di + k] = stIconsRGBA[si + k];
        if (full[di + 3]) wmax = Math.max(wmax, x + 1);
      }
      const w = Math.max(1, wmax), rgba = new Uint8Array(w * 8 * 4);
      for (let y = 0; y < 8; y++) rgba.set(full.subarray(y * 32 * 4, y * 32 * 4 + w * 4), y * w * 4);
      c = { w, h: 8, rgba };
      stCut.set(st, c);
    }
    return c;
  }
  return statusIcon;
}
export function createScreen({ ui, world, art, stage, items = null, balls = null /* [catch] catch_art.js createBallArt */ }) {
  const saidSet = new Set();
  const h = makeHelpers(ui, (s) => { if (saidSet.size < 5000) saidSet.add(s); });
  const gs = createGenreScreen({ ui, h, items, statusIcon: (st) => statusIcon(st), overview: (step) => overviewPicture(step), bannerY: (v, hh) => bannerY(v, hh) });   // [genre:screen]
  const TEXT = ui.TEXT, COL = ui.COL;
  const xs = createMapxScreen({ ui, h, emotes: world.emotes });   // [mapx:screen]
  const fs = createFacingScreen({ ui, h });                 // [fh:screen]
  const cs = createCxScreen({ ui, h, halfIcon: gs.halfIcon });   // [cx:screen]
  const map = world.map(stage.map.group, stage.map.num);
  const ox = stage.rect.x * CELL, oy = stage.rect.y * CELL;
  const buf = { under: new Uint8Array(SCREEN_W * SCREEN_H * 4), over: new Uint8Array(SCREEN_W * SCREEN_H * 4) };
  let bufAt = null;

  /* ---- decoded pictures, kept ---- */
  const sprites = new Map();
  function walker(species, dir, step) {
    const k = species + ':' + dir + ':' + step;
    let s = sprites.get(k);
    if (!s) { s = world.ow.walker(GFX.MON | species, dir, step); sprites.set(k, s); }
    return s;
  }
  const dimmed = new Map();
  function dimOf(key, rgba) {
    let d = dimmed.get(key);
    if (!d) { const t = lutOf(SHADE.dim); d = new Uint8Array(rgba.length); for (let i = 0; i < rgba.length; i += 4) { d[i] = t[rgba[i]]; d[i + 1] = t[rgba[i + 1]]; d[i + 2] = t[rgba[i + 2]]; d[i + 3] = rgba[i + 3]; } dimmed.set(key, d); }
    return d;
  }
  const emotes = world.emotes;
  // the cursor: the ROM window ring's four 6x6 corners (drawWindow around a 16x16 interior, cut out of a scratch frame)
  const corners = (() => {
    const f = new Frame(); f.rgba.fill(0);
    ui.drawWindow(f, 6, 6, 16, 16);
    const cut = (x, y) => { const o = new Uint8Array(6 * 6 * 4); for (let yy = 0; yy < 6; yy++) for (let xx = 0; xx < 6; xx++) { const s = ((y + yy) * SCREEN_W + x + xx) * 4, d = (yy * 6 + xx) * 4; o[d] = f.rgba[s]; o[d + 1] = f.rgba[s + 1]; o[d + 2] = f.rgba[s + 2]; o[d + 3] = f.rgba[s + 3]; } return o; };
    return { tl: cut(0, 0), tr: cut(22, 0), bl: cut(0, 22), br: cut(22, 22) };
  })();
  const hpLabel = ui.assets.get('healthbox.hpLabel'), hpLabelRGBA = ui.assets.rgba(hpLabel, { transparent0: true });
  const bars = new Map();
  function bar(kind, px, tiles = 6) {
    const k = kind + ':' + px + ':' + tiles; let b = bars.get(k);
    if (!b) { const bm = ui.assets.renderBar(kind, px, tiles); b = { w: bm.width, h: bm.height, rgba: ui.assets.rgba(bm, { transparent0: false }) }; bars.set(k, b); }
    return b;
  }
  const catIcon = (c) => (art.categoryIcon ? art.categoryIcon(c) : null);
  // THE TINT COLOURS, all the ROM's: blue = the Water type badge's own blue, purple = the Poison badge's, red = the ROM text palette's red (the
  // badges are SoulGold's art: editor_art.js typeBadge, ids 12 / 4 of its type icon sheet). A badge's colour is its most common pixel that is not
  // its frame grey, white or black.
  function badgeColour(id, fallback) {
    let b = null; try { b = art.typeBadge(id); } catch (_e) { b = null; }
    if (!b) return fallback;
    const n = new Map();
    for (let i = 0; i < b.rgba.length; i += 4) {
      if (!b.rgba[i + 3]) continue;
      const r = b.rgba[i], g = b.rgba[i + 1], bl = b.rgba[i + 2];
      if ((r === g && g === bl) || (r === 57 && g === 57 && bl === 57)) continue;
      const k = (r << 16) | (g << 8) | bl; n.set(k, (n.get(k) || 0) + 1);
    }
    const top = [...n].sort((p, q) => q[1] - p[1])[0];
    return top ? [top[0] >> 16, (top[0] >> 8) & 255, top[0] & 255] : fallback;
  }
  const tintCol = { blue: badgeColour(BADGE.water, COL.blue), purple: badgeColour(BADGE.poison, TEXT.red), red: TEXT.red };
  // the cursor's halo: every transparent pixel next to a ring-corner pixel, in the ROM's white
  const halo = {};
  for (const k of ['tl', 'tr', 'bl', 'br']) {
    const c = corners[k], o = new Uint8Array(6 * 6 * 4), op = (x, y) => x >= 0 && y >= 0 && x < 6 && y < 6 && c[(y * 6 + x) * 4 + 3];
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if (!op(x, y) && (op(x - 1, y) || op(x + 1, y) || op(x, y - 1) || op(x, y + 1))) { const d = (y * 6 + x) * 4; o[d] = TEXT.white[0]; o[d + 1] = TEXT.white[1]; o[d + 2] = TEXT.white[2]; o[d + 3] = 255; }
    halo[k] = o;
  }

  const statusIcon = statusIconsOf(ui);   // [t5-fix] the cutter is shared with the campaign's PARTY / INFO card (campaign_screen.js)
  function drawStatus(f, st, x, y) { const c = st ? statusIcon(st) : null; if (c) f.blit(c.w, c.h, c.rgba, x, y); return c ? c.w : 0; }

  /* ---- the MAP overview's picture: the stage's own ROM map (under + over), every `step`-th pixel (so every colour is still the ROM's) ---- */
  const overviews = new Map();
  function overviewPicture(step) {
    let o = overviews.get(step);
    if (o) return o;
    const w = stage.rect.w, hh = stage.rect.h, vw = w * CELL, vh = hh * CELL;
    const pic = world.renderView(map, ox, oy, vw, vh);
    const W2 = Math.ceil(vw / step), H2 = Math.ceil(vh / step), rgba = new Uint8Array(W2 * H2 * 4);
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
      const si = ((y * step) * vw + x * step) * 4, di = (y * W2 + x) * 4, top = pic.over[si + 3] ? pic.over : pic.under;
      rgba[di] = top[si]; rgba[di + 1] = top[si + 1]; rgba[di + 2] = top[si + 2]; rgba[di + 3] = 255;
    }
    o = { width: W2, height: H2, rgba }; overviews.set(step, o);
    return o;
  }

  /* ---- pieces ---- */
  function shadeCell(f, sx, sy, evy) {
    const t = lutOf(evy);
    const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(SCREEN_W, sx + CELL), y1 = Math.min(SCREEN_H, sy + CELL);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * SCREEN_W + x) * 4; f.rgba[i] = t[f.rgba[i]]; f.rgba[i + 1] = t[f.rgba[i + 1]]; f.rgba[i + 2] = t[f.rgba[i + 2]]; }
  }
  /** A cell's own pixels ALPHA-BLENDED toward a ROM colour (the GBA's BLDALPHA, 5-bit per channel): the move / attack / foe-range tints. */
  function tintCell(f, sx, sy, tint, w = CELL, hh = CELL) {
    const col = tintCol[tint.col], a = tint.eva, b = tint.evb;
    const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(SCREEN_W, sx + w), y1 = Math.min(SCREEN_H, sy + hh);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * SCREEN_W + x) * 4; f.rgba[i] = blend(f.rgba[i], col[0], a, b); f.rgba[i + 1] = blend(f.rgba[i + 1], col[1], a, b); f.rgba[i + 2] = blend(f.rgba[i + 2], col[2], a, b); }
  }
  /** The ROM HP bar at `tiles` 8-px tiles (6 is the ROM's 48 px; a narrower bar leaves room for 3-digit HP numbers). -> its right end. */
  function hpRow(f, x, y, hp, maxHp, tiles = 6) {
    f.blit(hpLabel.width, hpLabel.height, hpLabelRGBA, x, y);
    const full = tiles * 8, px = tiles === 6 ? hpFillPixels(hp, maxHp) : (hp > 0 ? Math.max(1, Math.round((hpFillPixels(hp, maxHp) * full) / 48)) : 0);
    const b = bar(hpBarColor(hp, maxHp), px, tiles);
    f.blit(b.w, b.h, b.rgba, x + hpLabel.width, y);
    return x + hpLabel.width + b.w;
  }
  /** The stage arrows of a unit (stageMark: 1 up, -1 down, 2 both): the ROM font's {UP} / {DOWN}. -> the width drawn. */
  function stageArrows(f, stg, x, y, font = 'small', n = null) {
    const ws = stageWords(stg, n);
    let dx = 0;
    ws.forEach((s, i) => { h.text(f, font, s, x + dx, y, i === 0 && stg !== -1 ? COL.blue : TEXT.red); dx += h.width(font, s); });
    return dx;
  }
  /** (stages) the stage arrows' words: with `n` ({ up, dn }: the furthest raise / drop, model.js stageReach) each arrow carries its count past 1
   *  ({DOWN}3 after three Growls), so a stacked stage reads as stacked; without it the bare arrows (the map). */
  function stageWords(stg, n = null) {
    if (!stg) return [];
    const one = (upw) => { const k = n ? (upw ? n.up : n.dn) | 0 : 0; return k > 1 ? word(upw ? 'stageUpN' : 'stageDownN', { n: k }) : word(upw ? 'stageUp' : 'stageDown'); };
    return stg === 2 ? [one(true), one(false)] : [one(stg > 0)];
  }
  /** A unit window: the party icon; the name, its ROM status icon and stage arrows, the level (compact: the HP numbers in its place); the HP bar and
   *  (full) the HP numbers beside it -- the bar narrows rather than letting a 3-digit "114/114" run into it. */
  function unitWindow(f, x, y, w, u, bob, compact = false) {
    ui.drawWindow(f, x, y, w, 26);
    ui.drawIcon(f, u.species, x - 4, y - 7, { bob: !!bob });
    const nx = x + 26;
    const nums = u.hp + '/' + u.maxHp;
    // compact (the exchange's two windows): no level; the HP numbers go beside the bar like the full window's, so the name row keeps its room
    const right = compact ? '' : '{LV}' + u.level, rf = 'small';
    if (right) h.textRight(f, rf, right, x + w - 1, y - 3);
    const stIc = u.st ? statusIcon(u.st) : null, stW = stIc ? stIc.w + 2 : 0;
    let sgW = u.stg ? stageWords(u.stg, u.stgN).reduce((w0, s0) => w0 + h.width('small', s0), 0) + 1 : 0;
    const room = w - 26 - (right ? h.width(rf, right) + 3 : 0) - stW;                 // measured in the font it is drawn in
    // the NAME comes first: the stage arrow gives way when the name would not fit whole (the map and STATUS still show it)
    if (sgW && h.width('smallNarrow', u.name) > room - sgW) sgW = 0;
    const nameMax = room - sgW;
    const nf = h.width('small', u.name) <= nameMax ? 'small' : 'smallNarrow';
    const shown = h.fitText(nf, u.name, nameMax);
    h.text(f, nf, shown, nx, y - 3);
    let ex = nx + h.width(nf, shown) + 2;
    // the ROM status icon on the NAME row (it used to sit on the HP label: "SLP" covered "HP")
    if (stIc) { f.blit(stIc.w, stIc.h, stIc.rgba, ex, y + 1); ex += stW; }
    if (sgW) stageArrows(f, u.stg, ex, y - 3, 'small', u.stgN);
    const nf2 = (t) => (h.width('small', nums) <= t ? 'small' : 'smallNarrow');
    let tiles = 6;
    while (tiles > 3 && nx + hpLabel.width + tiles * 8 + 2 > x + w - 1 - h.width(nf2(x + w - 1 - (nx + hpLabel.width + tiles * 8 + 2)), nums)) tiles--;
    const end = hpRow(f, nx, y + 15, u.hp, u.maxHp, tiles);
    h.textRight(f, nf2(x + w - 1 - end - 2), nums, x + w - 1, y + 10);
    return end;
  }
  /** [v2] the width a unit window needs (at least `base`): the name beside the HP numbers (compact: the solo window) or the numbers right of the bar's
   *  end (not compact: the info window), so a three-digit HP ("202/202") neither cuts the name short ("CHARIZA") nor runs over the bar. Two-digit HP
   *  keeps the old widths. */
  function windowW(u, compact, base, cap = SCREEN_W - 20) {
    const nums = h.width('smallNarrow', u.hp + '/' + u.maxHp);
    if (compact) return base;                    // (integrated v1) the compact window keeps its numbers beside the bar (the name row has no HP), so it needs no widening
    const need = 26 + hpLabel.width + bar(hpBarColor(u.maxHp, u.maxHp), hpFillPixels(u.maxHp, u.maxHp)).w + 2 + nums;
    return Math.max(base, Math.min(cap, need));
  }
  function drawMenu(f, menu) {
    const top = menu.top | 0, n = Math.min(menu.rows.length - top, menu.shown || menu.rows.length), p = menu.pitch || 16;   // [options] shown: a window of rows that scrolls with the cursor
    ui.drawWindow(f, menu.x, menu.y, menu.w, n * p);
    if (top > 0) h.textCentre(f, 'small', '{UP}', menu.x + menu.w + 3, menu.y - 7);              // on the ring, clear of the rows' words
    if (top + n < menu.rows.length) h.textCentre(f, 'small', '{DOWN}', menu.x + menu.w + 3, menu.y + n * p - 5);
    menu.rows.slice(top, top + n).forEach((row, j) => {
      const i = top + j, y = menu.y + j * p;
      h.text(f, h.fitFont(row.label, menu.w - 14), row.label, menu.x + 12, y + 1, row.disabled ? COL.line : TEXT.dark);
      if (i === menu.cursor) h.text(f, 'normal', '{CURSOR}', menu.x + 2, y + 1, TEXT.dark);
    });
    if (menu.why) {                                          // why a row is greyed, beside it (NO TARGET + the reach of the unit's moves; REWIND's reason)
      const w = menu.why;
      ui.drawWindow(f, w.x, w.y, w.w, w.h);
      w.lines.slice(0, 2).forEach((l, i) => h.text(f, h.fitFont(l, w.w - 2, ['small', 'smallNarrow']), l, w.x + 1, w.y - 3 + i * 12, i === 0 ? TEXT.red : TEXT.dark));
    }
  }

  /* ---- the stage ---- */
  /** The fill colour of the ROM HP bar of a kind (its most common opaque pixel): the map gauge's fill. */
  const fillCol = new Map();
  function barFill(kind) {
    let c = fillCol.get(kind);
    if (!c) {
      const b = bar(kind, 48), n = new Map();
      for (let i = 0; i < b.rgba.length; i += 4) if (b.rgba[i + 3]) { const k = (b.rgba[i] << 16) | (b.rgba[i + 1] << 8) | b.rgba[i + 2]; n.set(k, (n.get(k) || 0) + 1); }
      const top = [...n].sort((p, q) => q[1] - p[1])[0][0];
      c = [top >> 16, (top >> 8) & 255, top & 255]; fillCol.set(kind, c);
    }
    return c;
  }
  // THE SIDE MARK under every unit (Fire Emblem's blue / red; Three Houses' bar under the unit): the cell's own pixels at the feet blended toward the
  // side's ROM colour in an ellipse, and a 14x4 HP gauge -- a 1-px frame in the side colour around the ROM HP bar's own fill colour (green / yellow /
  // red by the ROM rule), the empty part in the ROM's dark text colour. So two Totodiles on opposite sides never look alike.
  function sideMark(f, u, x, y) {
    const t = u.side === 0 ? TINT.ally : TINT.foe;
    for (let yy = 0; yy < 6; yy++) for (let xx = 0; xx < 16; xx++) {
      const dx = (xx - 7.5) / 8, dy = (yy - 2.5) / 3;
      if (dx * dx + dy * dy <= 1) tintCell(f, x + xx, y + 10 + yy, t, 1, 1);
    }
  }
  function hpGauge(f, u, x, y) {
    if (!(u.maxHp > 0)) return;
    const side = tintCol[u.side === 0 ? 'blue' : 'red'];
    const gx = x + 1, gy = y + CELL - 3, inner = 12;
    f.rect(gx, gy, inner + 2, 4, side);
    f.rect(gx + 1, gy + 1, inner, 2, TEXT.dark);
    const px = u.hp > 0 ? Math.max(1, Math.round((u.hp * inner) / u.maxHp)) : 0;
    if (px) f.rect(gx + 1, gy + 1, px, 2, barFill(hpBarColor(u.hp, u.maxHp)));
  }
  /** The route the selected unit would walk (FE's movement arrow): a 2-px white line in a dark 4-px casing through the cell centres, and the ROM
   *  font's arrow glyph at its end. */
  function drawPath(f, v) {
    const p = v.overlay && v.overlay.path; if (!p || p.length < 2) return;
    const W = v.map.w, cx = v.cam.x, cy = v.cam.y;
    const at = (c) => ({ x: (c % W) * CELL - cx + 8, y: ((c / W) | 0) * CELL - cy + 8 });
    for (const [w, col] of [[4, TEXT.dark], [2, TEXT.white]]) {
      for (let i = 0; i + 1 < p.length; i++) {
        const a = at(p[i]), b = at(p[i + 1]), o = w >> 1;
        f.rect(Math.min(a.x, b.x) - o, Math.min(a.y, b.y) - o, Math.abs(a.x - b.x) + w, Math.abs(a.y - b.y) + w, col);
      }
    }
    const a = at(p[p.length - 2]), b = at(p[p.length - 1]);
    const g = b.x > a.x ? '{RIGHT}' : b.x < a.x ? '{LEFT}' : b.y < a.y ? '{UP}' : '{DOWN}';
    const s = word(g === '{UP}' ? 'stageUp' : g === '{DOWN}' ? 'stageDown' : g === '{LEFT}' ? 'arrowL' : 'arrowR');
    h.text(f, 'normal', s, b.x - (h.width('normal', s) >> 1), b.y - 9, TEXT.white, TEXT.dark);
  }
  // the hit blink / send-out silhouette: the sprite's own pixels mixed toward white (k 0..16), as the ROM's send-out and hit flashes do
  const whites = new Map();
  function whiteOf(key, rgba, k) {
    const kk = key + '#' + k; let w = whites.get(kk);
    // the GBA's brightness INCREASE (BLDY with BLDCNT effect 2) on the 5-bit value: c + ((31 - c) * EVY >> 4), expanded as the ROM colours are
    const up = (c8) => { const c5 = c8 >> 3, o = c5 + (((31 - c5) * k) >> 4); return (o << 3) | (o >> 2); };
    if (!w) { w = new Uint8Array(rgba.length); for (let i = 0; i < rgba.length; i += 4) { w[i] = up(rgba[i]); w[i + 1] = up(rgba[i + 1]); w[i + 2] = up(rgba[i + 2]); w[i + 3] = rgba[i + 3]; } if (whites.size > 400) whites.clear(); whites.set(kk, w); }
    return w;
  }
  /** blit with the rows at or below `clipY` (frame coordinates) left out: a fainting unit sinks below the line it stood on */
  function blitClip(f, w, hh, rgba, dx, dy, clipY) {
    const rows = Math.max(0, Math.min(hh, clipY - Math.floor(dy)));
    if (rows <= 0) return;
    f.blit(w, rows, rgba.subarray(0, rows * w * 4), dx, dy);
  }
  function drawPop(f, u, cx, cy) {
    // a damage number / MISS over the unit's body, in the ROM's big font, white with the ROM's dark text colour as an 8-way outline (FFT's rising
    // number): it rises 10 px and stays. A critical / super-effective number is the ROM red inside the outline.
    const p = u.pop, font = 'normal', w = h.width(font, p.text), x = Math.round(u.x - cx + CELL / 2 - w / 2), y = Math.round(u.y - cy - 6 - p.dy);
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) h.text(f, font, p.text, x + ox, y + oy, TEXT.dark, null);
    h.text(f, font, p.text, x, y, p.kind === 'crit' || p.kind === 'super' ? TEXT.red : TEXT.white, null);
  }
  function drawClear(f, c) {
    if (!c.lines) return;
    const g = { x: 32, y: Number.isFinite(c.y) ? c.y : 44, w: 176, h: 16 * Math.min(3, c.lines.length) + 2 };
    ui.drawWindow(f, g.x, g.y, g.w, g.h);
    h.textCentre(f, 'normal', c.lines[0], g.x + g.w / 2, g.y + 1, TEXT.red);
    c.lines.slice(1, 3).forEach((ln, i) => { const ft = h.fitFont(ln, g.w - 4); h.textCentre(f, ft, ln, g.x + g.w / 2, g.y + 17 + i * 16); });
  }
  function fadeAll(f, evy) { const t = lutOf(Math.min(16, evy)); for (let i = 0; i < f.rgba.length; i += 4) { f.rgba[i] = t[f.rgba[i]]; f.rgba[i + 1] = t[f.rgba[i + 1]]; f.rgba[i + 2] = t[f.rgba[i + 2]]; } }

  function drawMap(f, v) {
    const cx = v.cam.x + (v.shake ? v.shake.dx : 0), cy = v.cam.y + (v.shake ? v.shake.dy : 0);
    if (!bufAt || bufAt.x !== cx || bufAt.y !== cy) { world.renderView(map, ox + cx, oy + cy, SCREEN_W, SCREEN_H, buf); bufAt = { x: cx, y: cy }; }
    f.rgba.set(buf.under);
    const W = v.map.w;
    if (v.overlay && v.overlay.layers) {
      for (const L of v.overlay.layers) {
        if (!L.on) continue;
        const t = TINT[L.shade] || TINT.reach;
        for (const c of L.cells) tintCell(f, (c % W) * CELL - cx, ((c / W) | 0) * CELL - cy, t);
      }
    }
    gs.under(f, v, shadeCell, tintCell);                      // [genre:screen] the danger zone, the seize / defend mark
    fs.under(f, v, shadeCell);                                // [fh:screen] the facing select: the exposed back cell
    cs.under(f, v, shadeCell);                                // [cx:screen] the charge areas, a dug-in unit's cell, the RESCUE / DROP cells
    drawPath(f, v);
    // the units, top to bottom (a 32x32 follower stands with its feet on its cell's bottom edge, centred on the cell); the unit under the cursor
    // is drawn last, so one standing just north of another is never hidden while you look at it
    const list = v.units.filter((u) => u.visible).slice().sort((a, b) => (a.top ? 1 : 0) - (b.top ? 1 : 0) || a.y - b.y || (a.id < b.id ? -1 : 1));
    for (const u of list) sideMark(f, u, u.x - cx, u.y - cy);
    for (const u of v.units) if (u.ball) {                                // the ROM's Poke Ball dropping onto the cell the unit comes out on, then opening
      let b = null; try { b = ui.ballRGBA ? ui.ballRGBA(1, u.ball.frame) : null; } catch (_e) { b = null; }
      if (b) f.blit(b.w, b.h, b.rgba, u.x - cx + (CELL - b.w) / 2, u.y - cy + CELL - b.h - Math.max(0, 6 - 2 * u.ball.t));
    }
    for (const u of list) {
      const s = walker(u.species, u.dir, u.step), key = u.species + ':' + u.dir + ':' + u.step;
      let rgba = u.dim ? dimOf(key, s.rgba) : s.rgba;
      if (u.flash) rgba = whiteOf(key + (u.dim ? 'd' : ''), rgba, Math.min(16, u.flash));
      const dx = u.x - cx - (s.width - CELL) / 2, dy = u.y - cy + CELL - s.height;
      if (u.sink) blitClip(f, s.width, s.height, rgba, dx, dy + u.sink, u.y - cy + CELL);
      else f.blit(s.width, s.height, rgba, dx, dy);
    }
    f.blit(SCREEN_W, SCREEN_H, buf.over, 0, 0);
    for (const u of list) hpGauge(f, u, u.x - cx, u.y - cy);
    xs.map(f, v, shadeCell);                                  // [mapx:screen] the fog, the reinforcement marks
    cs.map(f, v);                                             // [cx:screen] the carried icons, the DROP ghost, the danger xN
    // (items track) a foe carrying an item: the ROM item icon at half size over its sprite's top-right (Fire Emblem's drop marker)
    if (items) for (const u of list) {
      if (!u.item) continue;
      const ic = items.mini(u.item); if (!ic) continue;
      f.blit(ic.width, ic.height, ic.rgba, u.x - cx + 10, u.y - cy - 14);
    }
    // a unit with a status carries its ROM icon over its sprite's top-left (FFT shows status over the unit), its stage arrows beside its gauge
    for (const u of list) {
      if (u.st) { const c = statusIcon(u.st); if (c) f.blit(c.w, c.h, c.rgba, u.x - cx - 8, u.y - cy - 16); }
      if (u.stg) stageArrows(f, u.stg, u.x - cx + 15, u.y - cy + 5);
    }
    for (const u of list) {
      if (!u.emote) continue;
      const em = emotes[u.emote.e]; if (!em) continue;
      f.blit(16, 16, em.frames[u.emote.f % em.frames.length], u.x - cx, u.y - cy - 26);
    }
    if (v.fade) fadeAll(f, v.fade);                                        // a lost stage: the map fades toward black (BLDY), the windows stay readable
    for (const u of v.units) if (u.pop && u.visible) drawPop(f, u, cx, cy);
    if (v.cursor) {
      // the four ROM ring corners, each with a 1-px halo in the ROM's white so they read on dark tiles and on the tints, and the ROM font's {DOWN}
      // arrow bobbing over the cell (over the unit's head when one stands there): FE's hand cursor
      const x = v.cursor.x - cx, y = v.cursor.y - cy, d = v.cursor.pulse ? 1 : 0;
      const put = (k, px, py) => { f.blit(6, 6, halo[k], px, py); f.blit(6, 6, corners[k], px, py); };
      put('tl', x - 3 - d, y - 3 - d); put('tr', x + 13 + d, y - 3 - d);
      put('bl', x - 3 - d, y + 13 + d); put('br', x + 13 + d, y + 13 + d);
      const s = word('stageDown');
      if (!(v.overlay && v.overlay.path && v.overlay.path.length > 1)) h.text(f, 'normal', s, x + 8 - (h.width('normal', s) >> 1), Math.max(-4, y - (v.cursor.unit ? 30 : 16) - d), TEXT.white, TEXT.dark);
    }
  }

  function drawInfo(f, info) {
    // your units' window opens on the left, a foe's on the right; the map's side mark (blue / red) says the same on the map
    // [uiclear] place.js puts it (x, y, dock): Fire Emblem's corners away from the cursor, never on another box; the badges go on the inner side
    // (the full merge) + the story's 3-digit HP widening: model.js infoWidth gives place.js and this one width (info.w, what place.js sized); never
    // narrower than the numbers need (windowW), and a window wider than place.js sized grows leftward when docked right
    const placedW = Number.isFinite(info.w) ? info.w : 120, w = Math.max(placedW, windowW(info, false, 120)), foe = info.dock ? info.dock === 'right' : info.side === 1, x = Number.isFinite(info.x) ? (foe ? info.x - (w - placedW) : info.x) : foe ? SCREEN_W - 8 - w : 8, y = Number.isFinite(info.y) ? info.y : info.place === 'top' ? 10 : SCREEN_H - 10 - 26;
    unitWindow(f, x, y, w, info, info.bob);
    // the Pokemon's types: the ROM's type badges, beside the window (on its inner side)
    info.types.forEach((t, i) => { const b = art.typeBadge(t); f.blit(b.width, b.height, b.rgba, foe ? x - 8 - (i + 1) * 34 + 2 : x + w + 8 + i * 34, y + 5); });
    // the item it holds (the map's drop marker over a foe): its ROM icon at half size, under the badges, so the marker has a legend on hover
    const ic = items && info.item ? items.mini(info.item) : null;
    if (ic) f.blit(ic.width, ic.height, ic.rgba, foe ? x - 8 - 34 + 2 + 32 - ic.width : x + w + 8, y + 22);
  }
  function drawMoves(f, mv) {
    ui.drawWindow(f, mv.x, mv.y, mv.w, mv.h);
    mv.rows.forEach((r, i) => {
      const y = mv.y + i * mv.pitch + ((mv.pitch - 11) >> 1);      // the row's text centred in its (taller, touch-sized) pitch
      const font = h.fitFont(r.label, mv.w - 44, ['small', 'smallNarrow']);
      h.text(f, font, h.fitText(font, r.label, mv.w - 44), mv.x + 10, y - 3, r.disabled ? COL.line : TEXT.dark);
      h.textRight(f, 'smallNarrow', r.pp + '/' + r.maxPp, mv.x + mv.w - 1, y - 3, r.disabled ? COL.line : TEXT.dark);
      if (i === mv.cursor) h.text(f, 'small', '{CURSOR}', mv.x + 1, y - 3, TEXT.dark);
    });
    // who is choosing: a tab with the unit's ROM icon and name, on the side away from the map edge
    if (mv.who) {
      const ty = mv.y < 80 ? mv.y + mv.h + 14 : mv.y - 28, nm = mv.who.name, tw = Math.min(96, 20 + h.width('small', nm) + 4);
      ui.drawWindow(f, mv.x, ty, tw, 14);
      const ic = gs.halfIcon(mv.who.species); f.blit(16, 16, ic.rgba, mv.x, ty - 1);
      h.text(f, h.fitFont(nm, tw - 20, ['small', 'smallNarrow']), h.fitText('smallNarrow', nm, tw - 20), mv.x + 18, ty - 3);
    }
    // the detail pane: ROM type badge + ROM category icon, POW and ACC from the ROM move record, the range, and why a greyed move is greyed
    // (PP is in the list already)
    const ix = mv.x + 142 - 8, iw = 90;
    ui.drawWindow(f, ix, mv.y, iw, mv.h);
    const b = art.typeBadge(mv.type);
    f.blit(b.width, b.height, b.rgba, ix + 2, mv.y + 1);
    if (Number.isInteger(mv.cat)) { const ci = catIcon(mv.cat); if (ci) f.blit(ci.width, ci.height, ci.rgba, ix + 38, mv.y + 1); }
    if (mv.why) h.text(f, h.fitFont(mv.why, iw - 4, ['small', 'smallNarrow']), mv.why, ix + 2, mv.y + 14, TEXT.red);
    else {
      if (mv.pow) h.text(f, 'smallNarrow', mv.pow, ix + 2, mv.y + 14);
      if (mv.acc) h.textRight(f, 'smallNarrow', mv.acc, ix + iw - 2, mv.y + 14);
    }
    h.text(f, h.fitFont(mv.range, iw - 4, ['small', 'smallNarrow']), mv.range, ix + 2, mv.y + 27);
    if (mv.note) h.text(f, h.fitFont(mv.note, iw - 4, ['small', 'smallNarrow']), mv.note, ix + 2, mv.y + 40, TEXT.dark);   // [cx:screen] a charging move (STRIKES NEXT TURN / THEN RECHARGES)
  }
  // (items track) the ITEM list: the bag's medicines with their counts, and the chosen one's ROM icon and ROM description beside them
  function drawItems(f, it) {
    ui.drawWindow(f, it.x, it.y, it.w, it.h);
    const top = it.top | 0;                                   // [ballblock] a longer bag scrolls: the first row shown, and the ROM {UP} / {DOWN} arrows
    it.rows.slice(top, top + 4).forEach((r, i) => {
      const y = it.y + i * it.pitch + ((it.pitch - 11) >> 1);
      const font = h.fitFont(r.label, it.w - 40, ['small', 'smallNarrow']);
      h.text(f, font, h.fitText(font, r.label, it.w - 40), it.x + 10, y - 3, r.disabled ? COL.line : TEXT.dark);
      h.textRight(f, 'smallNarrow', r.countText, it.x + it.w - 1, y - 3, r.disabled ? COL.line : TEXT.dark);
      if (top + i === it.cursor) h.text(f, 'small', '{CURSOR}', it.x + 1, y - 3, TEXT.dark);
    });
    if (top > 0) h.textCentre(f, 'small', '{UP}', it.x + it.w / 2, it.y - 9);
    if (top + 4 < it.rows.length) h.textCentre(f, 'small', '{DOWN}', it.x + it.w / 2, it.y + 4 * it.pitch - 5);
    const ix = it.x + 142 - 8, iw = 90;
    ui.drawWindow(f, ix, it.y, iw, it.h);
    const ic = items && it.item ? items.icon(it.item) : null;
    if (ic) f.blit(ic.width, ic.height, ic.rgba, ix, it.y - 2);
    const lines = wrapWords(it.desc, iw - 28, 'smallNarrow');
    lines.slice(0, 4).forEach((l, i) => h.text(f, 'smallNarrow', l, ix + 26, it.y - 3 + i * 10));
  }
  /** Words of a ROM text wrapped to `px` in `font`. */
  function wrapWords(text, px, font) {
    const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ');
    const lines = []; let ln = '';
    for (const w of words) { if (!w) continue; const t = ln ? ln + ' ' + w : w; if (!ln || h.width(font, t) <= px) ln = t; else { lines.push(ln); ln = w; } }
    if (ln) lines.push(ln);
    return lines;
  }
  /** A choice chip: the chosen one is the ROM's selected panel with the ROM ring and {CURSOR}; the other is the ROM's plain panel under the GBA's
   *  brightness decrease, its label grey -- two chips never look alike ("difficult to tell what is selected"). */
  function choiceChip(f, c) {
    if (c.on) { h.chip(f, c, c.label, true); return; }
    ui.panel(f, c.x, c.y, c.w, c.h, 'normal', true);
    const t = lutOf(SHADE.chipOff);
    for (let y = Math.max(0, c.y); y < Math.min(SCREEN_H, c.y + c.h); y++) for (let x = Math.max(0, c.x); x < Math.min(SCREEN_W, c.x + c.w); x++) { const i = (y * SCREEN_W + x) * 4; f.rgba[i] = t[f.rgba[i]]; f.rgba[i + 1] = t[f.rgba[i + 1]]; f.rgba[i + 2] = t[f.rgba[i + 2]]; }
    h.textCentre(f, h.fitFont(c.label, c.w - 6), c.label, c.x + c.w / 2, c.y, TEXT.white, TEXT.dark);
  }
  // THE COMBAT FORECAST (FE's): both sides' icon, name and MOVE (the counter's name, or NO COUNTER); HP as "now {RIGHT} after the hit" (red when it
  // can be a knock-out), DMG with the hit count (x2) and the ROM type chart's arrow, HIT (and the terrain's cut), CRIT. A spread move lists every
  // unit it catches underneath, yours in red, with FRIENDLY FIRE.
  function drawForecast(f, fc) {
    ui.drawWindow(f, fc.x, fc.y, fc.w, fc.h);
    const mid = fc.x + fc.w / 2, ry = fc.y + 20;
    fc.rowY = ry;
    const inflictIcon = fc.inflict ? statusIcon(fc.inflict) : null;
    const put = (right, s, x, y, col) => { if (right) h.textRight(f, 'small', s, x, y, col); else h.text(f, 'small', s, x, y, col); };
    const side = (u, x0, right) => {
      ui.drawIcon(f, u.species, right ? fc.x + fc.w - 30 : fc.x - 2, fc.y - 7, {});
      const nf = h.fitFont(u.name, 62, ['small', 'smallNarrow']), nm = h.fitText(nf, u.name, 62);
      if (right) h.textRight(f, nf, nm, fc.x + fc.w - 30, fc.y - 3); else h.text(f, nf, nm, fc.x + 30, fc.y - 3);
      const mvName = right ? (u.counter || u.noCounter) : u.move, mvCol = right && !u.counter ? COL.line : TEXT.dark;
      if (mvName) { const mf = h.fitFont(mvName, 64, ['smallNarrow']), ms = h.fitText(mf, mvName, 64); if (right) h.textRight(f, mf, ms, fc.x + fc.w - 30, fc.y + 7, mvCol); else h.text(f, mf, ms, fc.x + 30, fc.y + 7, mvCol); }
      // HP: now -> after
      const hpS = u.after !== undefined && u.after !== u.hp ? word('hpAfter', { a: u.hp, b: u.after }) : String(u.hp);
      put(right, hpS, x0, ry - 3, u.after === 0 ? TEXT.red : TEXT.dark);
      const eff = fc.effect && !!fc.effect.right === right ? fc.effect.rows.length : 0;     // the rows a stat move's EFFECT takes on this side
      // DMG (+ x2, + the effectiveness arrow)
      const y1 = ry + 12;
      if (!eff) {
        if (!right && inflictIcon) f.blit(inflictIcon.w, inflictIcon.h, inflictIcon.rgba, x0, y1 + 1);
        else {
          const dm = u.dmg ? (u.dmg[0] === u.dmg[1] ? String(u.dmg[0]) : u.dmg[0] + '-' + u.dmg[1]) : word('none');
          const extra = [];
          if (!right && fc.times) extra.push([fc.times, TEXT.red]);
          if (u.eff) extra.push([u.eff, u.eff === word('effUp') ? TEXT.red : COL.blue]);
          if (right) {
            let xr = x0;
            for (let i = extra.length - 1; i >= 0; i--) { h.textRight(f, 'small', extra[i][0], xr, y1 - 3, extra[i][1]); xr -= h.width('small', extra[i][0]) + 2; }
            h.textRight(f, 'small', dm, xr, y1 - 3);
          } else {
            h.text(f, 'small', dm, x0, y1 - 3);
            let xl = x0 + h.width('small', dm) + 2;
            for (const [s, col] of extra) { h.text(f, 'small', s, xl, y1 - 3, col); xl += h.width('small', s) + 2; }
          }
        }
      }
      put(right, u.hit === null || u.hit === undefined ? word('none') : String(u.hit), x0, ry + 24 - 3);
      if (!(eff > 1)) put(right, u.crit === null || u.crit === undefined ? word('none') : String(u.crit), x0, ry + 36 - 3);
    };
    side(fc.left, fc.x + 34, false);
    if (fc.right) side(fc.right, fc.x + fc.w - 34, true);
    // a stat move: the stage change in the receiving side's EFFECT row (the ROM's stat word, then +n / -n; a second stat in the row below HIT)
    if (fc.effect) {
      // (stages) a row that also shows where the stat lands is longer: it starts at the panel's edge (the ROM row frame runs there), and a label that
      // would still reach the middle words (EFFECT) is cut rather than drawn over them
      const wide = fc.effect.rows.some((r) => r.to), inset = wide ? 6 : 34;
      const right = fc.effect.right && fc.right, x0 = right ? fc.x + fc.w - inset : fc.x + inset;
      const room = (right ? x0 - mid : mid - x0) - (h.width('small', word('txEffect')) >> 1) - 4;
      fc.effect.rows.forEach((r, j) => {
        // (stages) a stat that already stands off 0 also shows where it lands (-1 {RIGHT}-3), coloured by that stage
        const y = ry + (j === 0 ? 1 : 3) * 12 - 3, tw = h.width('small', r.text), ow = r.to ? h.width('small', r.to) + 1 : 0;
        const label = h.fitText('smallNarrow', r.label, Math.max(0, room - tw - ow - 3)), lw = h.width('smallNarrow', label);
        const bx = right ? x0 - tw - ow - 3 - lw : x0;
        h.text(f, 'smallNarrow', label, bx, y);
        h.text(f, 'small', r.text, bx + lw + 3, y, r.text.charAt(0) === '-' && r.text !== word('none') ? TEXT.red : TEXT.dark);   // (stages) NONE at the limit is no drop: not red
        if (r.to) h.text(f, 'small', r.to, bx + lw + 3 + tw + 1, y, r.stage < 0 ? TEXT.red : r.stage > 0 ? COL.blue : TEXT.dark);
      });
    }
    fc.labels.forEach((lb, i) => { if (lb) h.textCentre(f, 'small', lb, mid, ry + i * 12 - 3, TEXT.dark); });
    if (fc.list) {
      const y0 = fc.y + 70;
      fc.list.forEach((r, i) => {
        const y = y0 + i * (fc.listPitch || 11), col = r.ally ? TEXT.red : TEXT.dark;   // (the full merge) model.js forecastGeom listPitch
        const ic = gs.halfIcon(r.species); f.blit(16, 16, ic.rgba, fc.x + 2, y - 3);
        h.text(f, 'smallNarrow', h.fitText('smallNarrow', r.name, 70), fc.x + 20, y - 4, col);
        h.text(f, 'smallNarrow', r.after !== r.hp ? word('hpAfter', { a: r.hp, b: r.after }) : String(r.hp), fc.x + 96, y - 4, r.after === 0 ? TEXT.red : col);
        if (r.dmg) h.textRight(f, 'smallNarrow', r.dmg[0] === r.dmg[1] ? String(r.dmg[0]) : r.dmg[0] + '-' + r.dmg[1], fc.x + fc.w - 2, y - 4, col);
      });
      if (fc.warn) h.text(f, 'small', fc.warn, fc.x + 20, y0 + fc.list.length * (fc.listPitch || 11) - 4, TEXT.red);
    }
    for (const c of fc.chips) choiceChip(f, c);
    // more than one move reaches this unit: which of them is shown ("1/3"), between FIGHT and BACK (L / R, or a tap on it or on the name, changes it)
    if (fc.choice) { const b = fc.choice; ui.drawWindow(f, b.x + 2, b.y + 2, b.w - 4, b.h - 4); h.textCentre(f, h.fitFont(b.text, b.w - 2, ['small', 'smallNarrow']), b.text, b.x + b.w / 2, b.y + 1, TEXT.dark); }
    gs.forecastMark(f, fc);                                   // [genre:screen] the terrain's +AVO beside HIT
    fs.forecast(f, fc);                                       // [fh:screen] BACK+20 / SIDE+10 (CRIT row), HI+10% (DMG row)
    // [track-b:support] begin -- a side's support bonus (support.js) on its HIT row, after the value and any terrain mark: SUP+n (n is its HIT and its AVO bonus), in the ROM's orange (a bonus, not the red of a penalty)
    for (const [u, right] of [[fc.left, false], [fc.right, true]]) {
      if (!u || !(u.sup > 0)) continue;
      const s = word('supMark', { n: u.sup }), y = (fc.rowY || fc.y + 14) + 2 * 12 - 3, xm = fc.rowY ? 34 : 40;   // (tfix-2's layout: rowY)
      const hv = u.hit === null || u.hit === undefined ? word('none') : String(u.hit);
      const tw = u.terr && !(u.hit === null || u.hit === undefined) ? h.width('smallNarrow', word('txMinus', { n: u.terr })) + 3 : 0;
      const off = h.width('small', hv) + 3 + tw;
      // [fh:screen] begin -- a HIT row already holding a terrain mark can leave no room before the centred HIT label (SUP+15 ran into it once
      // facing changed which fight the forecast shows): then SUP+n stands on the HP row, beside the HP value, which no other mark uses
      const room = fc.w / 2 - xm - Math.ceil(h.width('small', fc.labels[2] || '') / 2) - 2;
      if (off + h.width('smallNarrow', s) > room) {
        const hy = (fc.rowY || fc.y + 14) - 3, hw = h.width('small', String(u.hp)) + 3;
        if (right) h.textRight(f, 'smallNarrow', s, fc.x + fc.w - xm - hw, hy + 1, TEXT.orange);
        else h.text(f, 'smallNarrow', s, fc.x + xm + hw, hy + 1, TEXT.orange);
        continue;
      }
      // [fh:screen] end
      if (right) h.textRight(f, 'smallNarrow', s, fc.x + fc.w - xm - off, y + 1, TEXT.orange);
      else h.text(f, 'smallNarrow', s, fc.x + xm + off, y + 1, TEXT.orange);
    }
    // [track-b:support] end
  }
  // [catch] begin -- the catch forecast: the target (its ROM icon, name, level), the ball (its ROM item icon and name), the parts of the chance (HP, the
  // ball's multiplier, the status multiplier with the ROM status icon, the PIN bonus) and the chance itself, rounded down; a foe that cannot be caught
  // says why instead
  function drawCatch(f, cc) {
    ui.drawWindow(f, cc.x, cc.y, cc.w, cc.h);
    const t = cc.target;
    ui.drawIcon(f, t.species, cc.x - 2, cc.y - 7, {});
    const nf = h.fitFont(t.name, 64, ['small', 'smallNarrow']);
    h.text(f, nf, h.fitText(nf, t.name, 64), cc.x + 30, cc.y - 2);
    h.text(f, 'small', '{LV}' + t.level, cc.x + 30, cc.y + 8);
    const ic = items && cc.ball ? items.icon(cc.ball) : null;
    if (ic) f.blit(ic.width, ic.height, ic.rgba, cc.x + cc.w - 26, cc.y - 4);
    const bf = h.fitFont(cc.ballName, 80, ['small', 'smallNarrow']);
    h.textRight(f, bf, h.fitText(bf, cc.ballName, 80), cc.x + cc.w - 28, cc.y - 2);
    if (cc.grey) { h.textCentre(f, h.fitFont(cc.grey, cc.w - 8, ['normal', 'small', 'smallNarrow']), cc.grey, cc.x + cc.w / 2, cc.y + 30, COL.line); return; }
    cc.rows.forEach((r, i) => {
      const y = cc.y + 18 + i * 11;
      h.text(f, 'smallNarrow', r.label, cc.x + 4, y - 3);
      let x = cc.x + 112;
      if (r.st) { const c = statusIcon(r.st); if (c) { f.blit(c.w, c.h, c.rgba, cc.x + 58, y); } }
      h.textRight(f, 'small', r.value, x, y - 3);
    });
    const cx = cc.x + 170;
    h.textCentre(f, 'small', cc.chanceLabel, cx, cc.y + 16);
    h.textCentre(f, 'normal', cc.chance, cx, cc.y + 30, TEXT.red);
  }
  /** The ball in flight / wobbling: the ROM ball sprite's frame (catch_art.js) at the map pixel the model gives. */
  function drawBall(f, v) {
    const fr = balls && v.ball ? balls.frames(v.ball.ball) : null;
    if (!fr) return;
    const s = fr[Math.min(fr.length - 1, v.ball.frame | 0)];
    f.blit(16, 16, s.rgba, v.ball.x - v.cam.x, v.ball.y - v.cam.y);
  }
  // [catch] end
  function drawDuel(f, d) {
    const w = 100;
    const at = d.at || [[10, 8], [SCREEN_W - 10 - w, 8]];   // [uiclear] place.js: over the top edge, else the bottom, else down one side, never on the two units
    unitWindow(f, at[0][0], at[0][1], w, d.left, 0, true);
    unitWindow(f, at[1][0], at[1][1], w, d.right, 0, true);
  }
  function drawSolo(f, u) {
    const w = windowW(u, true, 100);
    const at = u.at || [u.side === 0 ? 10 : SCREEN_W - 10 - w, 8];   // [uiclear] place.js
    unitWindow(f, at[0], at[1], w, u, 0, true);
  }
  /** A banner's band: the middle, the top or the bottom of the picture, whichever covers the fewest units (FE keeps the map readable). */
  function bannerY(v, hh) {
    const cands = [52, 10, SCREEN_H - 10 - hh];
    const n = (y) => (v.units || []).filter((u) => u.visible && u.y - v.cam.y + CELL > y - 6 && u.y - v.cam.y - 16 < y + hh + 6 && u.x - v.cam.x + 24 > 0 && u.x - v.cam.x - 8 < SCREEN_W).length;
    let best = cands[0];
    for (const y of cands) if (n(y) < n(best)) best = y;
    return best;
  }
  function drawBanner(f, b, v) {
    const g = { x: 60, y: Number.isFinite(b.y) ? b.y : bannerY(v, 34), w: 120, h: 34 };
    ui.drawWindow(f, g.x, g.y, g.w, g.h);
    h.textCentre(f, 'normal', b.lines[0], g.x + g.w / 2, g.y + 1, b.side === 0 ? TEXT.dark : TEXT.red);
    h.textCentre(f, 'normal', b.lines[1], g.x + g.w / 2, g.y + 17);
  }
  // the turn tag (Fire Emblem's phase/turn box): TURN n and FOES k, then READY a/b (ENEMY, or FOE RANGE while a foe's reach shows). model.js puts it
  // in the corner that covers neither the cursor nor the selected unit nor an open window.
  function drawTurnTag(f, t) {
    const w = t.w || 84, th = t.h || 26, x0 = t.left ? 8 : SCREEN_W - 8 - w, y0 = Number.isFinite(t.y) ? t.y /* [tracker] under the enemy phase's strip; [uiclear] place.js */ : t.place === 'top' ? 10 : SCREEN_H - 10 - th;
    ui.drawWindow(f, x0, y0, w, th);
    // [tracker] the quest tracker: the objective on its own row over TURN / FOES (genre.js tracker), in the ROM's blue
    if (t.goal) { h.textCentre(f, h.fitFont(t.goal, w - 2, ['small', 'smallNarrow']), t.goal, x0 + w / 2, y0 - 3, COL.blue); }
    const x = x0, y = t.goal ? y0 + th - 26 : y0;
    if (t.foes) { h.text(f, 'small', t.lines[0], x + 1, y - 3); h.textRight(f, 'small', t.foes, x + w - 1, y - 3, TEXT.red); }
    else h.textCentre(f, 'small', t.lines[0], x + w / 2, y - 3);
    h.textCentre(f, 'small', t.lines[1], x + w / 2, y + 10, t.peek || t.side !== 0 ? TEXT.red : TEXT.dark);
  }
  // THE UNIT STATUS SCREEN (FE's unit screen + the HGSS summary), three pages ({LEFT} / {RIGHT}, L / R, or a tap on the arrows turn them):
  //   1 the ROM front sprite, name, level, HP, types, status, MOV, held item, the five stats AS THEY STAND (the stage applied, with its arrow),
  //     accuracy / evasion stages, the foe's AI in plain words;
  //   2 the ROM ability (name + description), the ROM nature (the stat it raises in blue, lowers in red), EXP, to next level and the ROM EXP bar;
  //   3 every move: ROM type badge, name, ROM category icon, POW, ACC, PP; the chosen one's ROM description and range, and why a greyed move is greyed.
  function drawStatusScreen(f, st, ai) {
    ui.drawWindow(f, 8, 8, 224, 144);
    const pg = st.page | 0;
    if (st.pages > 1) h.textRight(f, 'small', word('pageOf', { a: pg + 1, b: st.pages }), 228, 6, TEXT.dark);
    let sp = null; try { sp = ui.sprite(st.species, 'foe', { frame: 0 }); } catch (_e) { sp = null; }
    if (pg === 2) {
      // the moves page: a header row with the icon + name, then the moves
      const ic = gs.halfIcon(st.species); f.blit(16, 16, ic.rgba, 10, 6);
      h.text(f, h.fitFont(st.name, 90, ['small', 'smallNarrow']), h.fitText('small', st.name, 90), 28, 5);
      h.text(f, 'smallNarrow', st.labels.pow, 150, 20, COL.line); h.textRight(f, 'smallNarrow', st.labels.acc, 196, 20, COL.line); h.textRight(f, 'smallNarrow', '{PP}', 228, 20, COL.line);
      st.moves.forEach((mv, i) => {
        const y = 34 + i * 16, col = mv.off || mv.why ? COL.line : TEXT.dark;
        const b = art.typeBadge(mv.type); f.blit(b.width, b.height, b.rgba, 12, y);
        const ci = catIcon(mv.cat); if (ci) f.blit(ci.width, ci.height, ci.rgba, 128, y);
        h.text(f, 'small', h.fitText('small', mv.name, 78), 48, y - 3, col);
        h.textRight(f, 'smallNarrow', mv.pow, 166, y - 3, col);
        h.textRight(f, 'smallNarrow', mv.acc, 196, y - 3, col);
        h.textRight(f, 'smallNarrow', mv.pp + '/' + mv.maxPp, 228, y - 3, col);
        if (i === st.mv) h.text(f, 'small', '{CURSOR}', 41, y - 3, TEXT.dark);
      });
      const cur = st.moves[st.mv] || st.moves[0];
      if (cur) {
        const yb = 34 + st.moves.length * 16 + 2;
        h.text(f, 'smallNarrow', cur.range, 12, yb - 3, TEXT.dark);
        if (cur.why) h.textRight(f, 'smallNarrow', cur.why, 228, yb - 3, TEXT.red);
        wrapWords(cur.desc, 214, 'small').slice(0, Math.max(1, Math.floor((150 - yb - 6) / 11))).forEach((l, i) => h.text(f, 'small', l, 12, yb + 8 + i * 11));
      }
      return;
    }
    if (sp) f.blit(64, 64, sp.rgba, 10, 6 + sp.yOffset - sp.elevation);
    h.text(f, 'normal', h.fitText('normal', st.name, 60), 80, 7);
    h.textRight(f, 'small', '{LV}' + st.level, 172, 8);
    if (pg === 1) {
      // ability, nature, EXP
      let y = 26;
      st.types.forEach((t, i) => { const b = art.typeBadge(t); f.blit(b.width, b.height, b.rgba, 80 + i * 34, y); });
      y = 50;
      if (st.ability) {
        h.text(f, 'smallNarrow', st.ability.label, 80, y, COL.line);
        h.text(f, h.fitFont(st.ability.name, 100, ['small', 'smallNarrow']), st.ability.name, 124, y, TEXT.dark);
        wrapWords(st.ability.desc, 212, 'smallNarrow').slice(0, 3).forEach((l, i) => h.text(f, 'smallNarrow', l, 14, 64 + i * 10));
      }
      if (st.nature) {
        h.text(f, 'smallNarrow', st.nature.label, 14, 98, COL.line);
        h.text(f, 'small', st.nature.name, 58, 98, TEXT.dark);
        if (st.nature.up) { const s1 = word('stageUp'); h.text(f, 'small', s1, 118, 98, COL.blue); h.text(f, 'smallNarrow', st.nature.up, 126, 98, COL.blue); }
        if (st.nature.down) { const s2 = word('stageDown'); h.text(f, 'small', s2, 172, 98, TEXT.red); h.text(f, 'smallNarrow', st.nature.down, 180, 98, TEXT.red); }
      }
      if (st.exp) {
        h.text(f, 'smallNarrow', st.exp.label, 14, 114, COL.line);
        h.textRight(f, 'small', String(st.exp.pts), 110, 114, TEXT.dark);
        h.textRight(f, 'small', st.exp.next, 228, 114, TEXT.dark);
        // the ROM EXP bar (its 64-px blue fill, 8 tiles), filled by the share of this level done
        const px = st.exp.span > 0 ? Math.min(64, Math.floor((st.exp.into * 64) / st.exp.span)) : 64;
        const eb = bar('exp', px, 8); f.blit(eb.w, eb.h, eb.rgba, 228 - eb.w, 132);
      } else if (ai) h.text(f, h.fitFont(ai, 210, ['small', 'smallNarrow']), ai, 14, 114, TEXT.red);   // a foe: its AI in plain words
      return;
    }
    hpRow(f, 80, 28, st.hp, st.maxHp);
    h.textRight(f, 'smallNarrow', st.hp + '/' + st.maxHp, 226, 23);
    st.types.forEach((t, i) => { const b = art.typeBadge(t); f.blit(b.width, b.height, b.rgba, 80 + i * 34, 38); });
    let sx = 80 + st.types.length * 34 + 2;
    if (st.st) sx += drawStatus(f, st.st, sx, 42) + 2;          // the unit's status condition (the ROM icon), next to its types
    stageArrows(f, st.stg, sx, 36);
    h.textRight(f, 'small', word('mov', { n: st.mov }), 226, 36);
    if (st.held) {                                                           // (items track) the HELD row: the ROM item icon + the ROM item name
      h.text(f, 'smallNarrow', word('item'), 80, 50);
      const ic = items && st.held.id ? items.mini(st.held.id) : null;
      if (ic) f.blit(ic.width, ic.height, ic.rgba, 104, 54);
      h.text(f, h.fitFont(st.held.name, 104, ['small', 'smallNarrow']), st.held.name, 118, 50, st.held.id ? TEXT.dark : COL.line);
    }
    st.stats.forEach((r, i) => {
      const x = 14 + (i % 2) * 110, y = 66 + ((i / 2) | 0) * 11;
      h.text(f, 'smallNarrow', r.label, x, y);
      h.textRight(f, 'small', String(r.value), x + 80, y, r.stage > 0 ? COL.blue : r.stage < 0 ? TEXT.red : TEXT.dark);
      if (r.stage) h.text(f, 'smallNarrow', word(r.stage > 0 ? 'stageUpN' : 'stageDownN', { n: Math.abs(r.stage) }), x + 84, y, r.stage > 0 ? COL.blue : TEXT.red);
    });
    // accuracy / evasion off 0: the free cell after the five stats (Accuracy -1); (stages) both off 0: both, in the short words (ACC -1 EVA +2)
    if (st.stats.length % 2 && st.extra.length) {
      let x = 124;
      for (const r of st.extra) {
        const t = (st.extra.length > 1 ? r.short : r.label) + ' ' + (r.stage > 0 ? '+' : '') + r.stage;
        h.text(f, 'smallNarrow', t, x, 88, r.stage > 0 ? COL.blue : TEXT.red); x += h.width('smallNarrow', t) + 6;
      }
    }
    st.moves.forEach((mv, i) => {
      const y = 101 + i * 12;
      const b = art.typeBadge(mv.type); f.blit(b.width, b.height, b.rgba, 14, y + 2);
      h.text(f, 'small', h.fitText('small', mv.name, 88), 50, y - 3, mv.off ? COL.line : TEXT.dark);
      h.text(f, 'smallNarrow', mv.range, 142, y - 3, mv.off ? COL.line : TEXT.dark);
      h.textRight(f, 'smallNarrow', mv.pp + '/' + mv.maxPp, 226, y - 3, mv.off ? COL.line : TEXT.dark);
    });
  }
  function drawTitle(f, t, tick) {
    f.rgba.set(ui.env(0).rgba);
    let sp = null; try { sp = ui.sprite(155, 'foe', { frame: (tick >> 5) & 1 }); } catch (_e) { sp = null; }
    if (sp) f.blit(64, 64, sp.rgba, 196 - 32, 96 + sp.yOffset - sp.elevation - 32);
    const g = { x: 40, y: 14, w: 160, h: 32 };
    ui.drawWindow(f, g.x, g.y, g.w, g.h);
    h.textCentre(f, 'normal', t.text, g.x + g.w / 2, g.y + 1);
    h.textCentre(f, 'small', t.sub, g.x + g.w / 2, g.y + 15);
    drawMenu(f, t.menu);
    // the game's version (js/version.js through words.js 'version'), small in the bottom-right corner: under the sprite, clear of the menu (x <= 108),
    // CONTINUE's summary (y <= 128) and the title window
    if (t.version) h.textRight(f, 'smallNarrow', t.version, SCREEN_W - 4, SCREEN_H - 15, COL.line);
    // [optguide] OPTIONS: the ROM's "SELECT Help" above the version; SELECT opens the guide -- the setting's description in a box over the menu
    if (t.guideHint && !t.guide) h.textRight(f, 'smallNarrow', t.guideHint, SCREEN_W - 4, SCREEN_H - 27, COL.line);
    if (t.guide) {
      const W = 224, wrapIn = (l) => { const out = []; let cur = ''; for (const w of String(l).split(' ')) { const tt = cur ? cur + ' ' + w : w; if (!cur || h.width('small', tt) <= W - 4) cur = tt; else { out.push(cur); cur = w; } } if (cur) out.push(cur); return out; };
      const lines = (t.guide.rom ? t.guide.lines : t.guide.lines.flatMap(wrapIn)).slice(0, 4), H = 20 + lines.length * 12, x = (SCREEN_W - W) / 2, y = Math.max(8, Math.round((SCREEN_H - H) / 2));
      ui.drawWindow(f, x, y, W, H);
      h.text(f, 'normal', h.fitText('normal', t.guide.head, W - 4), x + 2, y - 2, TEXT.red);
      lines.forEach((l, i) => { const lf = h.fitFont(l, W - 4, ['small', 'smallNarrow']); h.text(f, lf, h.fitText(lf, l, W - 4), x + 2, y + 14 + i * 12, TEXT.dark); });
    }
  }

  let fillSet = null;
  const fills = () => fillSet || (fillSet = fillColours(ui, h, Frame, [(f, c) => choiceChip(f, { ...c, label: '', on: false })]));   // [uiclear] the ROM boxes' fill colours, read once off their own drawing
  function render(view) {
    const f = new Frame();
    if (view.scene === 'title') { drawTitle(f, view.title, view.tick | 0); return { width: SCREEN_W, height: SCREEN_H, rgba: f.rgba }; }
    drawMap(f, view);
    if (view.ball) drawBall(f, view);                         // [catch]
    // [uiclear] the map before any box: a box with a unit or the cursor under it is blended with it at the end (place.js seeThrough, rule c)
    const base = view.boxes && view.boxes.some((b) => b.see) ? f.rgba.slice() : null;
    if (view.turnTag) drawTurnTag(f, view.turnTag);
    if (view.info) drawInfo(f, view.info);
    if (view.duel) drawDuel(f, view.duel);
    if (view.solo) drawSolo(f, view.solo);
    if (view.menu) drawMenu(f, view.menu);
    if (view.moves) drawMoves(f, view.moves);
    if (view.items) drawItems(f, view.items);
    if (view.forecast) drawForecast(f, view.forecast);
    if (view.catchCast) drawCatch(f, view.catchCast);         // [catch]
    if (view.banner) drawBanner(f, view.banner, view);
    if (view.clear) drawClear(f, view.clear);                 // (tfix-4) the VICTORY banner
    if (view.status) drawStatusScreen(f, view.status, view.gx && view.gx.ai);   // [genre:screen] (the foe's AI words, page 2)
    gs.over(f, view);                                         // [genre:screen] strip, terrain window, banners, rewind, prompts, panel
    xs.over(f, view);                                         // [mapx:screen] REINFORCEMENTS! / AMBUSH! / FOG OF WAR
    fs.over(f, view);                                         // [fh:screen] the facing select's window and chips; the terrain window's height
    cs.over(f, view);                                         // [cx:screen] the CHARGE strip, the forecast's reach line, CARRYING
    if (view.msg) h.drawMessage(f, view.msg, view.msgOpts);
    if (view.result) { h.drawMessage(f, view.result.lines); drawMenu(f, view.result.menu); }
    if (base) seeThrough(f, base, view.boxes, 'inner', fills());   // [uiclear]
    return { width: SCREEN_W, height: SCREEN_H, rgba: f.rgba, base };
  }

  return {
    render,
    /** render() into a caller's buffer (an ImageData's data). */
    draw(view, into) { const r = render(view); into.set(r.rgba); return into; },
    /** Every string drawn since the last call (and forget them). */
    said() { const out = [...saidSet]; saidSet.clear(); return out; },
    helpers: h,
    fills,                                                          // [uiclear] (campaign_screen.js: the formation's boxes blend the same fills)
  };
}
