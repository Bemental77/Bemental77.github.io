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
//   * THE RANGE OVERLAY: the cell's own decoded metatile, DARKENED BY THE GBA'S OWN BRIGHTNESS-DECREASE BLEND (BLDY): each 8-bit channel is taken
//     back to the ROM's 5-bit value (gfxcodec.js expands c5 as (c5<<3)|(c5>>2), so c8>>3 is exact), lowered as the hardware does,
//     c5 - ((c5 * EVY) >> 4), and expanded again. So every pixel drawn is a colour the GBA itself would show for that ROM pixel under BLDY; no colour
//     is added and none is invented (the screen test checks every pixel is a 15-bit GBA colour). Layers (model.js view.overlay.layers): the reach
//     (steady), the attack ring around it (blinking), the aim cells (blinking) and the cells a chosen aim hits (steady). An acted unit is drawn the
//     same way (its own pixels under BLDY). Whether the range may be darkened at all, or must only blink, is an OWNER decision (plan.md §6.3).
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

export const CELL = 16;
/** BLDY EVY (0..16, the GBA brightness-decrease coefficient) per overlay layer and for an acted unit. */
export const SHADE = Object.freeze({ reach: 8, peek: 8, strike: 12, attack: 12, dim: 6 });
/** The GBA's brightness decrease on one 8-bit channel of a ROM colour: 5-bit, I - (I * EVY) >> 4, expanded as gfxcodec.js does. */
export function bldy(c8, evy) { const c5 = c8 >> 3, o = c5 - ((c5 * evy) >> 4); return (o << 3) | (o >> 2); }
const LUTS = new Map();
function lutOf(evy) { let t = LUTS.get(evy); if (!t) { t = new Uint8Array(256); for (let v = 0; v < 256; v++) t[v] = bldy(v, evy); LUTS.set(evy, t); } return t; }

export function createScreen({ ui, world, art, stage, items = null }) {
  const saidSet = new Set();
  const h = makeHelpers(ui, (s) => { if (saidSet.size < 5000) saidSet.add(s); });
  const gs = createGenreScreen({ ui, h });                  // [genre:screen]
  const TEXT = ui.TEXT, COL = ui.COL;
  const xs = createMapxScreen({ ui, h, emotes: world.emotes });   // [mapx:screen]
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
  function bar(kind, px) {
    const k = kind + ':' + px; let b = bars.get(k);
    if (!b) { const bm = ui.assets.renderBar(kind, px, 6); b = { w: bm.width, h: bm.height, rgba: ui.assets.rgba(bm, { transparent0: false }) }; bars.set(k, b); }
    return b;
  }

  // the ROM's status icons: one 32x8 strip per status, stacked (battle_ui.js STATUS_ICON order); engine ST code -> row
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
  function drawStatus(f, st, x, y) { const c = st ? statusIcon(st) : null; if (c) f.blit(c.w, c.h, c.rgba, x, y); return c ? c.w : 0; }

  /* ---- pieces ---- */
  function shadeCell(f, sx, sy, evy) {
    const t = lutOf(evy);
    const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(SCREEN_W, sx + CELL), y1 = Math.min(SCREEN_H, sy + CELL);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * SCREEN_W + x) * 4; f.rgba[i] = t[f.rgba[i]]; f.rgba[i + 1] = t[f.rgba[i + 1]]; f.rgba[i + 2] = t[f.rgba[i + 2]]; }
  }
  function hpRow(f, x, y, hp, maxHp) {
    f.blit(hpLabel.width, hpLabel.height, hpLabelRGBA, x, y);
    const b = bar(hpBarColor(hp, maxHp), hpFillPixels(hp, maxHp));
    f.blit(b.w, b.h, b.rgba, x + hpLabel.width, y);
    return x + hpLabel.width + b.w;
  }
  /** A unit window: the party icon, the name, the level, the HP bar and the numbers. */
  /** A unit window: the party icon, the name, the level (or, compact, the HP numbers in its place), the HP bar. */
  function unitWindow(f, x, y, w, u, bob, compact = false) {
    ui.drawWindow(f, x, y, w, 26);
    ui.drawIcon(f, u.species, x - 4, y - 7, { bob: !!bob });
    const nx = x + 26;
    const right = compact ? u.hp + '/' + u.maxHp : '{LV}' + u.level;
    h.textRight(f, compact ? 'smallNarrow' : 'small', right, x + w - 1, y - 3);
    const nameMax = w - 26 - h.width(compact ? 'smallNarrow' : 'small', right) - 3;     // measured in the font it is drawn in
    const nf = h.width('small', u.name) <= nameMax ? 'small' : 'smallNarrow';
    h.text(f, nf, h.fitText(nf, u.name, nameMax), nx, y - 3);
    const end = hpRow(f, nx, y + 15, u.hp, u.maxHp);
    if (!compact) h.textRight(f, 'smallNarrow', u.hp + '/' + u.maxHp, x + w - 1, y + 10);
    if (u.st) drawStatus(f, u.st, nx, y + 7);          // the ROM status icon between the name and the HP bar (as the ROM's party menu shows it)
    return end;
  }
  function drawMenu(f, menu) {
    const n = menu.rows.length, p = menu.pitch || 16;
    ui.drawWindow(f, menu.x, menu.y, menu.w, n * p);
    menu.rows.forEach((row, i) => {
      const y = menu.y + i * p;
      h.text(f, h.fitFont(row.label, menu.w - 14), row.label, menu.x + 12, y + 1, row.disabled ? COL.line : TEXT.dark);
      if (i === menu.cursor) h.text(f, 'normal', '{CURSOR}', menu.x + 2, y + 1, TEXT.dark);
    });
  }

  /* ---- the stage ---- */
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
    const g = { x: 32, y: 44, w: 176, h: 16 * Math.min(3, c.lines.length) + 2 };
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
        const evy = SHADE[L.shade] || SHADE.reach;
        for (const c of L.cells) shadeCell(f, (c % W) * CELL - cx, ((c / W) | 0) * CELL - cy, evy);
      }
    }
    gs.under(f, v, shadeCell);                                // [genre:screen] the danger zone, the seize / defend mark
    // the units, top to bottom (a 32x32 follower stands with its feet on its cell's bottom edge, centred on the cell); the unit under the cursor
    // is drawn last, so one standing just north of another is never hidden while you look at it
    const list = v.units.filter((u) => u.visible).slice().sort((a, b) => (a.top ? 1 : 0) - (b.top ? 1 : 0) || a.y - b.y || (a.id < b.id ? -1 : 1));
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
    xs.map(f, v, shadeCell);                                  // [mapx:screen] the fog, the reinforcement marks
    // (items track) a foe carrying an item: the ROM item icon at half size over its sprite's top-right (Fire Emblem's drop marker)
    if (items) for (const u of list) {
      if (!u.item) continue;
      const ic = items.mini(u.item); if (!ic) continue;
      f.blit(ic.width, ic.height, ic.rgba, u.x - cx + 10, u.y - cy - 14);
    }
    // a unit with a status carries its ROM icon at its feet (FFT shows status over the unit; the cell's lower edge keeps the face clear)
    for (const u of list) {
      if (!u.st) continue;
      const c = statusIcon(u.st); if (!c) continue;
      f.blit(c.w, c.h, c.rgba, u.x - cx + ((CELL - c.w) >> 1), u.y - cy + CELL - 4);
    }
    for (const u of list) {
      if (!u.emote) continue;
      const em = emotes[u.emote.e]; if (!em) continue;
      f.blit(16, 16, em.frames[u.emote.f % em.frames.length], u.x - cx, u.y - cy - 26);
    }
    if (v.fade) fadeAll(f, v.fade);                                        // a lost stage: the map fades toward black (BLDY), the windows stay readable
    for (const u of v.units) if (u.pop && u.visible) drawPop(f, u, cx, cy);
    if (v.cursor) {
      const x = v.cursor.x - cx, y = v.cursor.y - cy, d = v.cursor.pulse ? 1 : 0;
      f.blit(6, 6, corners.tl, x - 3 - d, y - 3 - d); f.blit(6, 6, corners.tr, x + 13 + d, y - 3 - d);
      f.blit(6, 6, corners.bl, x - 3 - d, y + 13 + d); f.blit(6, 6, corners.br, x + 13 + d, y + 13 + d);
    }
  }

  function drawInfo(f, info) {
    // your units' window opens on the left, a foe's on the right (the side is the only thing that tells two of the same species apart)
    const w = 120, foe = info.side === 1, x = foe ? SCREEN_W - 8 - w : 8, y = info.place === 'top' ? 10 : SCREEN_H - 10 - 26;
    unitWindow(f, x, y, w, info, info.bob);
    // the Pokemon's types: the ROM's type badges, beside the window (on its inner side)
    info.types.forEach((t, i) => { const b = art.typeBadge(t); f.blit(b.width, b.height, b.rgba, foe ? x - 8 - (i + 1) * 34 + 2 : x + w + 8 + i * 34, y + 5); });
  }
  function drawMoves(f, mv) {
    ui.drawWindow(f, mv.x, mv.y, mv.w, mv.h);
    mv.rows.forEach((r, i) => {
      const y = mv.y + i * mv.pitch;
      const font = h.fitFont(r.label, mv.w - 44, ['small', 'smallNarrow']);
      h.text(f, font, h.fitText(font, r.label, mv.w - 44), mv.x + 10, y - 3, r.disabled ? COL.line : TEXT.dark);
      h.textRight(f, 'smallNarrow', r.pp + '/' + r.maxPp, mv.x + mv.w - 1, y - 3, r.disabled ? COL.line : TEXT.dark);
      if (i === mv.cursor) h.text(f, 'small', '{CURSOR}', mv.x + 1, y - 3, TEXT.dark);
    });
    const ix = mv.x + 142 - 8, iw = 90;
    ui.drawWindow(f, ix, mv.y, iw, mv.h);
    const b = art.typeBadge(mv.type);
    f.blit(b.width, b.height, b.rgba, ix + 2, mv.y + 2);
    h.text(f, 'small', '{PP}', ix + 38, mv.y - 1);
    h.textRight(f, 'small', mv.pp + '/' + mv.maxPp, ix + iw - 2, mv.y - 1);
    h.text(f, h.fitFont(mv.range, iw - 4, ['small', 'smallNarrow']), mv.range, ix + 2, mv.y + 21);
    if (mv.why) h.text(f, h.fitFont(mv.why, iw - 4, ['small', 'smallNarrow']), mv.why, ix + 2, mv.y + 33, COL.line);
  }
  // (items track) the ITEM list: the bag's medicines with their counts, and the chosen one's ROM icon and ROM description beside them
  function drawItems(f, it) {
    ui.drawWindow(f, it.x, it.y, it.w, it.h);
    it.rows.slice(0, 4).forEach((r, i) => {
      const y = it.y + i * it.pitch;
      const font = h.fitFont(r.label, it.w - 40, ['small', 'smallNarrow']);
      h.text(f, font, h.fitText(font, r.label, it.w - 40), it.x + 10, y - 3, r.disabled ? COL.line : TEXT.dark);
      h.textRight(f, 'smallNarrow', r.countText, it.x + it.w - 1, y - 3, r.disabled ? COL.line : TEXT.dark);
      if (i === it.cursor) h.text(f, 'small', '{CURSOR}', it.x + 1, y - 3, TEXT.dark);
    });
    const ix = it.x + 142 - 8, iw = 90;
    ui.drawWindow(f, ix, it.y, iw, it.h);
    const ic = items && it.item ? items.icon(it.item) : null;
    if (ic) f.blit(ic.width, ic.height, ic.rgba, ix, it.y - 2);
    const words = String(it.desc || '').replace(/\s+/g, ' ').trim().split(' ');
    const lines = []; let ln = '';
    for (const w of words) { const t = ln ? ln + ' ' + w : w; if (!ln || h.width('smallNarrow', t) <= iw - 28) ln = t; else { lines.push(ln); ln = w; } }
    if (ln) lines.push(ln);
    lines.slice(0, 4).forEach((l, i) => h.text(f, 'smallNarrow', l, ix + 26, it.y - 3 + i * 10));
  }
  function drawForecast(f, fc) {
    ui.drawWindow(f, fc.x, fc.y, fc.w, fc.h);
    const mid = fc.x + fc.w / 2;
    const mf = h.fitFont(fc.move, 90, ['normal', 'narrow', 'smallNarrow']);
    h.textCentre(f, mf, fc.move, mid, fc.y);
    // a move that hits more than one unit says how many (each takes a full hit)
    if (fc.times) h.text(f, 'small', fc.times, Math.round(mid + h.width(mf, fc.move) / 2 + 3), fc.y + 1, TEXT.red);
    // a status move: the ROM icon of the status it gives stands in the attacker's DMG row (a status move deals none)
    const inflictIcon = fc.inflict ? statusIcon(fc.inflict) : null;
    const side = (u, x0, right) => {
      ui.drawIcon(f, u.species, right ? fc.x + fc.w - 30 : fc.x - 2, fc.y - 7, {});
      const nf = h.fitFont(u.name, 60, ['small', 'smallNarrow']);
      if (right) h.textRight(f, nf, h.fitText(nf, u.name, 60), fc.x + fc.w - 30, fc.y - 2); else h.text(f, nf, h.fitText(nf, u.name, 60), fc.x + 30, fc.y - 2);
      const rows = [
        [String(u.hp), 'hp'],
        [u.dmg ? (u.dmg[0] === u.dmg[1] ? String(u.dmg[0]) : u.dmg[0] + '-' + u.dmg[1]) : word('none'), 'dmg'],
        [u.hit === null || u.hit === undefined ? word('none') : String(u.hit), 'hit'],
        [u.crit === null || u.crit === undefined ? word('none') : String(u.crit), 'crit'],
      ];
      rows.forEach(([val], i) => {
        const y = fc.y + 14 + i * 12;
        if (!right && i === 1 && inflictIcon) { f.blit(inflictIcon.w, inflictIcon.h, inflictIcon.rgba, x0, y + 1); return; }
        if (right) h.textRight(f, 'small', val, x0, y - 3); else h.text(f, 'small', val, x0, y - 3);
      });
    };
    side(fc.left, fc.x + 40, false);
    side(fc.right, fc.x + fc.w - 40, true);
    fc.labels.forEach((lb, i) => h.textCentre(f, 'small', lb, mid, fc.y + 14 + i * 12 - 3, TEXT.dark));
    for (const c of fc.chips) h.chip(f, c, c.label, c.on);
    gs.forecastMark(f, fc);                                   // [genre:screen] the terrain's +AVO beside HIT
    // [track-b:support] begin -- a side's support bonus (support.js) on its HIT row, after the value and any terrain mark: SUP+n (n is its HIT and its AVO bonus), in the ROM's orange (a bonus, not the red of a penalty)
    for (const [u, right] of [[fc.left, false], [fc.right, true]]) {
      if (!u || !(u.sup > 0)) continue;
      const s = word('supMark', { n: u.sup }), y = fc.y + 14 + 2 * 12 - 3;
      const hv = u.hit === null || u.hit === undefined ? word('none') : String(u.hit);
      const tw = u.terr && !(u.hit === null || u.hit === undefined) ? h.width('smallNarrow', word('txMinus', { n: u.terr })) + 3 : 0;
      const off = h.width('small', hv) + 3 + tw;
      if (right) h.textRight(f, 'smallNarrow', s, fc.x + fc.w - 40 - off, y + 1, TEXT.orange);
      else h.text(f, 'smallNarrow', s, fc.x + 40 + off, y + 1, TEXT.orange);
    }
    // [track-b:support] end
  }
  function drawDuel(f, d) {
    const w = 100;
    unitWindow(f, 10, 8, w, d.left, 0, true);
    unitWindow(f, SCREEN_W - 10 - w, 8, w, d.right, 0, true);
  }
  function drawSolo(f, u) {
    const w = 100;
    unitWindow(f, u.side === 0 ? 10 : SCREEN_W - 10 - w, 8, w, u, 0, true);
  }
  function drawBanner(f, b) {
    const g = { x: 60, y: 52, w: 120, h: 34 };
    ui.drawWindow(f, g.x, g.y, g.w, g.h);
    h.textCentre(f, 'normal', b.lines[0], g.x + g.w / 2, g.y + 1, b.side === 0 ? TEXT.dark : TEXT.red);
    h.textCentre(f, 'normal', b.lines[1], g.x + g.w / 2, g.y + 17);
  }
  // the turn tag (Fire Emblem's phase/turn box): always on the map, top-right, or bottom-right when the cursor or a top window is up there
  function drawTurnTag(f, t) {
    const w = 72, x = SCREEN_W - 8 - w, y = t.place === 'top' ? 10 : SCREEN_H - 10 - 26;
    ui.drawWindow(f, x, y, w, 26);
    h.textCentre(f, 'small', t.lines[0], x + w / 2, y - 3);
    h.textCentre(f, 'small', t.lines[1], x + w / 2, y + 10, t.side === 0 ? TEXT.dark : TEXT.red);
  }
  // the unit STATUS screen: the ROM front sprite, name, level, HP, types, the five stats with their stages, MOV, and every move with its type and PP
  function drawStatusScreen(f, st) {
    ui.drawWindow(f, 8, 8, 224, 144);
    let sp = null; try { sp = ui.sprite(st.species, 'foe', { frame: 0 }); } catch (_e) { sp = null; }
    if (sp) f.blit(64, 64, sp.rgba, 10, 6 + sp.yOffset - sp.elevation);
    h.text(f, 'normal', h.fitText('normal', st.name, 92), 80, 7);
    h.textRight(f, 'small', '{LV}' + st.level, 226, 8);
    hpRow(f, 80, 28, st.hp, st.maxHp);
    h.textRight(f, 'smallNarrow', st.hp + '/' + st.maxHp, 226, 23);
    st.types.forEach((t, i) => { const b = art.typeBadge(t); f.blit(b.width, b.height, b.rgba, 80 + i * 34, 38); });
    if (st.st) drawStatus(f, st.st, 80 + st.types.length * 34 + 2, 40);          // the unit's status condition (the ROM icon), next to its types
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
      h.textRight(f, 'small', String(r.value), x + 80, y);
      if (r.stage) h.text(f, 'smallNarrow', (r.stage > 0 ? '+' : '') + r.stage, x + 84, y, r.stage > 0 ? TEXT.dark : TEXT.red);
    });
    st.extra.forEach((r, i) => { const x = 124, y = 88 + i * 11 - (st.extra.length > 1 ? 0 : 0); if (i === 0 && st.stats.length % 2) { h.text(f, 'smallNarrow', r.label + ' ' + (r.stage > 0 ? '+' : '') + r.stage, x, y, r.stage > 0 ? TEXT.dark : TEXT.red); } });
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
  }

  function render(view) {
    const f = new Frame();
    if (view.scene === 'title') { drawTitle(f, view.title, view.tick | 0); return { width: SCREEN_W, height: SCREEN_H, rgba: f.rgba }; }
    drawMap(f, view);
    if (view.turnTag) drawTurnTag(f, view.turnTag);
    if (view.info) drawInfo(f, view.info);
    if (view.duel) drawDuel(f, view.duel);
    if (view.solo) drawSolo(f, view.solo);
    if (view.menu) drawMenu(f, view.menu);
    if (view.moves) drawMoves(f, view.moves);
    if (view.items) drawItems(f, view.items);
    if (view.forecast) drawForecast(f, view.forecast);
    if (view.banner) drawBanner(f, view.banner);
    if (view.clear) drawClear(f, view.clear);
    if (view.status) { drawStatusScreen(f, view.status); gs.statusAi(f, view); }   // [genre:screen] (statusAi)
    gs.over(f, view);                                         // [genre:screen] strip, terrain window, banners, rewind, prompts, panel
    xs.over(f, view);                                         // [mapx:screen] REINFORCEMENTS! / AMBUSH! / FOG OF WAR
    if (view.msg) h.drawMessage(f, view.msg);
    if (view.result) { h.drawMessage(f, view.result.lines); drawMenu(f, view.result.menu); }
    return { width: SCREEN_W, height: SCREEN_H, rgba: f.rgba };
  }

  return {
    render,
    /** render() into a caller's buffer (an ImageData's data). */
    draw(view, into) { const r = render(view); into.set(r.rgba); return into; },
    /** Every string drawn since the last call (and forget them). */
    said() { const out = [...saidSet]; saidSet.clear(); return out; },
    helpers: h,
  };
}
