// pokemonTactics/js/scene.js -- THE ACTOR STAGE: town.js's view drawn from the ROM. The ROM map (world.renderView: its two layers, the border
// beyond its edge), the people on it in their ROM overworld pictures and walk frames, the player (the Arena trainer's ROM look, else the ROM hero),
// the ROM emote bubble, fades (the GBA's brightness blend), the ROM Pokemon picture a script shows (showmonpic), the ROM message box with the ROM
// line as the script prints it, the yes / no window, the FFT-style chapter card, and [teach] the catching demonstration (town.js view.demo).
//
//   const S = createSceneArt({ ui, h, world, sgWorld, rom, ops, lookPaint });   // h = frame.js helpers
//   S.draw(f, view, { look })        a town.js view onto a frame.js Frame
//   S.card(f, card)                  { label, title, caption, tick }: the chapter card (words.js label, the ROM section name, the place caption)
//
// The walk frames of a person are read from the ROM's own animation tables (the graphics info's anims at +24, images at +28; anim 4 + direction =
// the walk, its first and third commands the two steps -- FireRed's standard anim table order) -- pokemonarena's world_rom.js walker for the
// Emerald engine. The ground field effects (town.js view.fx: the tall grass over a walker's feet, footprints, splashes, ripples, landings) are the
// zone ROM's own field-effect sprites (field_fx.js), drawn among the people in the GBA's sprite order (OAM priority, then subpriority: the larger
// is further back; a tie leaves the person in front). NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module (browser + Node).

import { SCREEN_W, SCREEN_H } from './frame.js';
import { bldy } from './screen.js';
import { readPalette } from '../../pokemonarena/js/gfxcodec.js';
import { screenAt } from './scene_screen.js';
import { FIELD_FX, fxTemplate } from './field_fx.js';
import { BERRY_ROM, berryPic } from './berry.js';   // (berry) the berry trees' pictures
import { readBall, whiten } from './follower_ball.js';   // [follow-ball] the follower's own ball

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const s16 = (b, o) => (u16(b, o) << 16) >> 16;
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
const DIR_ANIM = { down: 0, up: 1, left: 2, right: 3 };

/** FireRed people: { width, height, rgba } of graphics id `gfx` facing `dir`, step 0 (standing) / 1 / 2 (the walk anim's first / third frame). */
export function frlgPerson(uv, W, gfx, dir, step) {
  if (!(gfx >= 0 && gfx < W.owInfoCount)) return null;
  const o = ptrOf(uv, W.owInfoPointers + 4 * gfx);
  if (o < 0) return null;
  const width = s16(uv, o + 8), height = s16(uv, o + 10), tag = u16(uv, o + 2), anims = ptrOf(uv, o + 24), images = ptrOf(uv, o + 28);
  if (!(width >= 8 && width <= 64 && height >= 8 && height <= 64) || images < 0) return null;
  let palOff = -1;
  for (let i = 0; i < W.owPaletteMax; i++) { const q = W.owPalettes + 8 * i, p = ptrOf(uv, q); if (p < 0) break; if (u16(uv, q + 4) === tag) { palOff = p; break; } }
  if (palOff < 0) return null;
  const pal = readPalette(uv, palOff, 16);
  let frame = 0, flip = false;
  if (anims >= 0) {
    const ai = step ? 4 + DIR_ANIM[dir] : DIR_ANIM[dir];
    const a = ptrOf(uv, anims + 4 * ai);
    if (a >= 0) {
      const k = step === 2 ? 2 : 0, c = u32(uv, a + 4 * k), f = (c << 16) >> 16;
      if (f >= 0 && f < 64) { frame = f; flip = !!(c & 0x400000); }
    }
  }
  const data = ptrOf(uv, images + 8 * frame);
  if (data < 0) return null;
  const tw = width >> 3, rgba = new Uint8Array(width * height * 4);
  for (let t = 0; t < tw * (height >> 3); t++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const b = uv[data + t * 32 + y * 4 + (x >> 1)], idx = (x & 1) ? b >> 4 : b & 15;
    if (!idx) continue;
    const px = (t % tw) * 8 + x, py = Math.floor(t / tw) * 8 + y, c = pal[idx], d = (py * width + (flip ? width - 1 - px : px)) * 4;
    const r = c & 31, g = (c >> 5) & 31, bl = (c >> 10) & 31;
    rgba[d] = (r << 3) | (r >> 2); rgba[d + 1] = (g << 3) | (g >> 2); rgba[d + 2] = (bl << 3) | (bl >> 2); rgba[d + 3] = 255;
  }
  return { width, height, rgba };
}

export function createSceneArt({ ui, h, world, sgWorld = null, rom = null, frlg = null, lookPaint = null, ball = null /* [teach] (frame) -> the ROM Poke Ball sprite */ }) {
  const TEXT = ui.TEXT;
  const cache = new Map();
  function person(gfx, dir, step) {
    const k = gfx + ':' + dir + ':' + step;
    if (cache.has(k)) return cache.get(k);
    let s = null;
    try {
      if (frlg) s = frlgPerson(rom, frlg, gfx, dir, step) || frlgPerson(rom, frlg, gfx, dir, 0);
      else s = world.ow.walker(gfx, dir, step);   // READY TO DRAW: world_rom.js already mirrors the EAST pictures (flipX only says so)
    } catch (_e) { s = null; }
    if (cache.size > 600) cache.delete(cache.keys().next().value);
    cache.set(k, s);
    return s;
  }
  // [follow-ball] the ball a follower comes out of: its frames (follower_ball.js, read from the ROM once a ball); the follower's picture all white
  const balls = new Map(), whites = new Map();
  function ballPic(id, k) {
    const key = Number.isInteger(id) ? id : 1;
    if (!balls.has(key)) { let b = null; try { b = rom && !frlg ? readBall(rom, key) : null; } catch (_e) { b = null; } balls.set(key, b); }
    const b = balls.get(key); return b && b.frames[k] ? { width: b.w, height: b.h, rgba: b.frames[k] } : null;
  }
  function whitePic(gfx, dir, step, s) { const k = gfx + ':' + dir + ':' + step; if (!whites.has(k)) { if (whites.size > 64) whites.delete(whites.keys().next().value); whites.set(k, whiten(s)); } return whites.get(k); }
  // (berry) a berry tree: the ROM's picture for its berry and stage (berry.js berryPic), in the stage's palette, playing the stage's anim
  const treeCache = new Map();
  function treePic(be, tick) {
    if (frlg || !rom || !world.ow || !world.ow.palette) return null;
    const T = BERRY_ROM.emer, seq = T.anims[be.st - 1] || [0], k = be.b + ':' + be.st + ':' + (Math.floor((tick | 0) / T.animFrames[be.st - 1]) % seq.length);
    if (treeCache.has(k)) return treeCache.get(k);
    let p = null; try { p = berryPic(rom, T, be.b, be.st, tick, (tag) => world.ow.palette(tag)); } catch (_e) { p = null; }
    treeCache.set(k, p);
    return p;
  }
  const lookCache = new Map();
  function lookSprite(look, dir, step) {
    const k = look.gfx + ':' + look.paint + ':' + look.hair + ':' + dir + ':' + step;
    if (lookCache.has(k)) return lookCache.get(k);
    let s = null;
    try { s = lookPaint(sgWorld).walker(look.gfx, dir, step, { paint: look.paint, hair: look.hair }); } catch (_e) { s = null; }   // ready to draw (above)
    if (lookCache.size > 64) lookCache.delete(lookCache.keys().next().value);
    lookCache.set(k, s);
    return s;
  }
  function shadeAll(f, level, color) {
    if (!level) return;
    const evy = Math.min(16, level);
    for (let i = 0; i < f.rgba.length; i += 4) {
      if (color === 'white') { f.rgba[i] += ((255 - f.rgba[i]) * evy) >> 4; f.rgba[i + 1] += ((255 - f.rgba[i + 1]) * evy) >> 4; f.rgba[i + 2] += ((255 - f.rgba[i + 2]) * evy) >> 4; }
      else { f.rgba[i] = bldy(f.rgba[i], evy); f.rgba[i + 1] = bldy(f.rgba[i + 1], evy); f.rgba[i + 2] = bldy(f.rgba[i + 2], evy); }
    }
  }
  /** the maps joined to this one (the ROM's connections) drawn where the GBA draws them, in place of the border beyond the map's edge */
  function joinConnections(m, cx, cy, r) {
    if (!world.connections || !world.renderMap) return;
    let list = [];
    try { list = world.connections(m.group, m.num) || []; } catch (_e) { list = []; }
    for (const c of list) {
      if (!(c.dir >= 1 && c.dir <= 4)) continue;
      let m2; try { m2 = world.map(c.group, c.num); } catch (_e) { continue; }
      const ox = c.dir === 3 ? -m2.width : c.dir === 4 ? m.width : c.offset, oy = c.dir === 2 ? -m2.height : c.dir === 1 ? m.height : c.offset;
      const full = world.renderMap(m2), W2 = m2.width * 16, H2 = m2.height * 16, MW = m.width * 16, MH = m.height * 16;
      for (let y = 0; y < SCREEN_H; y++) {
        const my = cy + y, ly = my - oy * 16;
        if (ly < 0 || ly >= H2) continue;
        for (let x = 0; x < SCREEN_W; x++) {
          const mx = cx + x;
          if (mx >= 0 && mx < MW && my >= 0 && my < MH) continue;
          const lx = mx - ox * 16;
          if (lx < 0 || lx >= W2) continue;
          const s = (ly * full.width + lx) * 4, d = (y * SCREEN_W + x) * 4;
          for (let k = 0; k < 4; k++) { r.under[d + k] = full.under[s + k]; r.over[d + k] = full.over[s + k]; }
        }
      }
    }
  }
  const fxT = rom ? (frlg ? FIELD_FX.frlg : FIELD_FX.emer) : null;
  function fxPic(e) { try { return fxTemplate(rom, fxT, e.obj).frame(e.frame, e.hflip, e.vflip); } catch (_e) { return null; } }
  const emoteOf = (e) => { const em = (sgWorld || world).emotes || []; return e === '?' ? (em[1] || em[0]) : em[0]; };
  function draw(f, v, { look = null, playerGfx = 0, light = null, msgDy = 0 } = {}) {   // [uianim] msgDy: the message box still rising (no words yet)
    const m = world.map(v.map.group, v.map.num), cx = v.cam.x, cy = v.cam.y;
    const r = world.renderView(m, cx, cy, SCREEN_W, SCREEN_H);
    joinConnections(m, cx, cy, r);
    f.rgba.set(r.under);
    const fxs = fxT && v.fx && v.fx.length ? v.fx.slice().sort((a, b) => b.prio - a.prio || b.sub - a.sub || b.seq - a.seq) : [];
    let fi = 0;
    const drawFx = (e) => { const px = fxPic(e); if (px) f.blit(e.w, e.h, px, e.x - cx, e.y - cy); };
    for (const a of v.actors) {
      while (fi < fxs.length && (fxs[fi].prio > a.prio || (fxs[fi].prio === a.prio && fxs[fi].sub >= a.sub))) drawFx(fxs[fi++]);
      let s = a.player ? (look ? lookSprite(look, a.dir, a.frame) : person(playerGfx, a.dir, a.frame)) : a.berry ? treePic(a.berry, v.tick) : a.ballFrame !== undefined ? ballPic(a.ball, a.ballFrame) : person(a.gfx, a.dir, a.frame);
      if (s && a.white) s = whitePic(a.gfx, a.dir, a.frame, s);   // [follow-ball] the follower all white (coming out of / going back into its ball)
      if (!s) continue;
      const dx = a.x - cx + ((16 - s.width) >> 1), dy = a.y - cy + 16 - s.height + (a.bob | 0);   // [follow-ball] the follower's bob
      f.blit(s.width, s.height, s.rgba, dx, dy);
      if (a.emote) { const em = emoteOf(a.emote); if (em) f.blit(16, 16, em.frames[0], a.x - cx, dy - 14); }
    }
    while (fi < fxs.length) drawFx(fxs[fi++]);
    f.blit(SCREEN_W, SCREEN_H, r.over, 0, 0);
    if (light) light(f);                                   // (daynight) the map's light: the map, its people, the player; not the boxes below
    shadeAll(f, v.fade.level, v.fade.color);
    if (v.monpic) {
      const x = v.monpic.x * 8, y = v.monpic.y * 8;
      ui.drawWindow(f, x, y, 64, 64);
      let sp = null; try { sp = ui.sprite(v.monpic.species, 'foe', { frame: 0 }); } catch (_e) { sp = null; }
      if (sp) f.blit(64, 64, sp.rgba, x, y + sp.yOffset - sp.elevation);
    }
    if (v.demo) {
      // [teach] the catching demonstration: the wild Pokemon in the ROM picture window until the ball takes it, then the ROM ball (in flight, wobbling, shut)
      const D = v.demo, W = D.win;
      ui.drawWindow(f, W.x, W.y, W.w, W.h);
      if (D.mon) { let sp = null; try { sp = ui.sprite(D.species, 'foe', { frame: 0 }); } catch (_e) { sp = null; } if (sp) f.blit(64, 64, sp.rgba, W.x, W.y + sp.yOffset - sp.elevation); }
      if (D.ball && ball) { let b = null; try { b = ball(D.ball.frame | 0); } catch (_e) { b = null; } if (b) f.blit(b.w || 16, b.h || 16, b.rgba, D.ball.x, D.ball.y); }
    }
    if (v.msg && msgDy > 0) h.drawMessage(f, [], { slide: msgDy });
    else if (v.msg) {
      const lines = screenAt(v.msg.screen, v.msg.shown);
      h.drawMessage(f, []);
      const R = ui.R.msg, col = v.msg.color === 1 ? TEXT.red : TEXT.dark;
      lines.forEach((ln, i) => { if (ln) h.text(f, h.fitFont(v.msg.screen.lines[i] || ln, R.w - 4), ln, R.x + 2, R.y + 1 + i * 16, col); });
      if ((v.msg.more || v.msg.waiting) && ((v.tick >> 4) & 1)) h.text(f, 'small', '{CURSOR}', R.x + R.w - 10, R.y + 18);
    }
    if (v.choice && v.choice.kind === 'yesno') {
      const x = 180, y = 74, w = 48, p = 16, rows = v.choice.labels || ['', ''];
      ui.drawWindow(f, x, y, w, rows.length * p);
      rows.forEach((lab, i) => { h.text(f, 'normal', lab, x + 12, y + i * p + 1); if (i === v.choice.cur) h.text(f, 'normal', '{CURSOR}', x + 2, y + i * p + 1); });
    } else if (v.choice && v.choice.labels) {
      // a list choice (the starter case: the ROM's species names) at the right, above the message box
      // [playtest:listmenu] a long list (the ROM's ListMenu: 9 badges, 12 SILPH CO. floors) shows 6 rows at a time around the cursor, the ROM's own scroll
      // (corner) a row with the ROM's CLEAR_TO column ('left\tright', v.choice.tabs: the right part's x) draws in two columns, and the window is as
      // wide as its widest row (84 at least, the screen at most): the Game Corner's "50 COINS .. $1,000"
      const p = 16, all = v.choice.labels, MAX = 6, cur = v.choice.cur | 0, tabs = v.choice.tabs || [];
      const top = all.length > MAX ? Math.max(0, Math.min(all.length - MAX, cur - MAX + 2)) : 0, rows = all.slice(top, top + MAX);
      const rowW = (lab, i) => { const k = lab.indexOf('\t'); return k < 0 ? h.width('normal', lab) : Math.max(tabs[i] | 0, h.width('normal', lab.slice(0, k)) + 6) + h.width('normal', lab.slice(k + 1)); };
      const w = Math.min(232, Math.max(84, ...all.map((lab, i) => rowW(lab, i) + 14))), x = 240 - w - 4, y = Math.max(4, 112 - rows.length * p - 4);
      ui.drawWindow(f, x, y, w, rows.length * p);
      rows.forEach((lab, i) => {
        const k = lab.indexOf('\t'), yy = y + i * p + 1;
        if (k < 0) h.text(f, h.fitFont(lab, w - 14), lab, x + 12, yy);
        else { const l = lab.slice(0, k); h.text(f, 'normal', l, x + 12, yy); h.text(f, 'normal', lab.slice(k + 1), x + 12 + Math.max(tabs[top + i] | 0, h.width('normal', l) + 6), yy); }
        if (top + i === cur) h.text(f, 'normal', '{CURSOR}', x + 2, yy);
      });
    }
    // (corner) the MONEY / COINS boxes a script shows (showmoneybox / showcoinsbox at its tile x, y): the word over the amount, the coins on one line
    if (v.boxes && v.boxes.money) {
      const b = v.boxes.money, x = b.x * 8 + 4, y = b.y * 8 + 4, w = 72;
      ui.drawWindow(f, x, y, w, 32);
      h.text(f, 'normal', b.label, x + 2, y + 1);
      h.textRight(f, 'normal', b.value, x + w - 2, y + 17);
    }
    if (v.boxes && v.boxes.coins) {
      const b = v.boxes.coins, x = b.x * 8 + 4, y = b.y * 8 + 4, w = 72;
      ui.drawWindow(f, x, y, w, 16);
      h.textRight(f, 'normal', b.value, x + w - 2, y + 1);
    }
  }
  /** The FFT chapter card: the chapter label (words.js) and the ROM's section name over the ROM map, darkened. */
  function card(f, c) {
    shadeAll(f, 10, 'black');
    const w = 200, x = 20, y = 50;
    ui.drawWindow(f, x, y, w, 52);
    if (c.label) h.textCentre(f, 'small', c.label, x + w / 2, y + 2, TEXT.red);
    if (c.title) { const tf = h.fitFont(c.title, w - 8); h.textCentre(f, tf, c.title, x + w / 2, y + 16); }
    if (c.caption) { const cf = h.fitFont(c.caption, w - 8, ['small', 'smallNarrow']); h.textCentre(f, cf, h.fitText(cf, c.caption, w - 8), x + w / 2, y + 34); }
  }
  return { draw, card, person, shadeAll };
}
