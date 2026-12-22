// pokemonTactics/js/campaign_screen.js -- DRAWS THE CAMPAIGN'S OWN SCREENS FROM THE ROM: campaign.js view -> 240x160 RGBA.
//
//   const cs = createCampaignScreen({ ui, titleScreen, world, region });   // titleScreen: the quick battle's screen.js (its title picture is reused);
//                                                                         // world: world_rom.js; region: world.js loadRegion (the region map)
//   cs.render(view, stageScreen, entry)                             // stageScreen: the live stage's screen.js (null when no stage is up); entry: an open
//                                                                   // text entry's view (the Arena's textentry.js), drawn over everything by its own renderer
// THE TRAINER (the Arena account): the TRAINER screen draws the ROM front figure (speciesgfx.js trainerFront) and the ROM walker of the look in its ROM
// colours (look_paint.js), the world-map marker is that walker, and the battle intro shows the front figure beside the first PLAYER PHASE banner.
//
// EVERY PIXEL IS THE ROM'S, as in screen.js: the battle backgrounds (ui.env), the front sprites of the starters (ui.sprite), the party icons
// (ui.drawIcon), the party-menu panels (ui.panel), the window ring (ui.drawWindow), the message box and the fonts (frame.js helpers), THE WORLD MAP
// (the ROM's region map picture, world.js; a locked node's box darkened by the GBA's BLDY blend as screen.js darkens a range; the ROM's "!" emote
// over the node whose story battle waits; the cursor made of the ROM window ring's corners; the marker = the lead member's ROM follower sprite), the
// Pokemon Center (the town's own ROM Center map, its people and its top layer, world.renderView / mapSprites). A stage's map,
// units and windows are drawn by that stage's own screen.js. Words: ROM names (species, map sections) come in the view, the site's in words.js.
// Pure ES module (browser + Node): no DOM, no timers.

import { OAM_DIMS } from './slots_emer_show.js';   // (slots-emer) the OAM shapes
import { Frame, makeHelpers, SCREEN_W, SCREEN_H, UI_HOOK } from './frame.js';
import { bldy, statusIconsOf } from './screen.js';
import { seeThrough } from './place.js';   // [uiclear]
import { GFX } from '../../pokemonarena/js/world_rom.js';
import { lookPaint } from '../../pokemonarena/js/look_paint.js';
import { trainerFront, speciesGfx } from '../../pokemonarena/js/speciesgfx.js';
import { bitmapToRGBA } from '../../pokemonarena/js/gfxcodec.js';
import { createTextEntryScreen } from '../../pokemonarena/js/textentry_screen.js';
import { createSceneArt } from './scene.js';
import { FW } from './world_frlg.js';
// [track-b:promote] begin
import { frameAt } from './promote.js';
// [track-b:promote] end
import { hpBarColor, hpFillPixels } from '../../pokemonarena/js/battle_ui.js';
import { createMartScreen } from './mart_screen.js';                 // [mart]
import { pictureHints } from './ctrlhelp.js';                        // [ctrlhelp] the key hints in the picture
import { drawTv } from './tv_screen.js';                              // (teachy) the TEACHY TV / HOW TO PLAY
import { drawDex } from './dex_screen.js';                            // (dex) the POKeDEX
import { drawDayCare } from './daycare_screen.js';                    // (daycare) the DAY-CARE
import { drawPcBox } from './pcbox_screen.js';                       // (pc) the PC's boxes
import { tintFrame } from './daynight.js';                           // (daynight) the Johto overworld's light
import { iconAt, iconAnimOf, openFade, fadeToBlack } from './party_rom.js';                  // [party-icons] the party icons' ROM animations

// BLDY EVY: a node the story has not reached yet; every square of the ROM map that is not a node of this game (F38 / F63: the places you can go stay
// bright, the rest of the region steps back, as FE / FFT show only reachable places)
export const WORLD_SHADE = Object.freeze({ locked: 8, off: 9 });

export function createCampaignScreen({ ui: ui0, titleScreen, world: world0 = null, region = null, regions = null, items = null, art = null, badgeArt = null, pcWall = null, bagArt = null, partyArt = null /* [party-rom] */, slotArt = null, slotEmerArt = null /* (slots-emer) the machine's own pictures */, rouletteArt = null /* (roulette) */, safariBall = null /* (safari) the SAFARI BALL's three frames */ }) {
  // (zones) a zone on the second ROM draws its own Pokemon (regions[id].ui: drawIcon / sprite) and its own maps (regions[id].world); render() points
  // ui / world at the view's zone. The windows, fonts, the player's look and the emotes are the same in every zone (SoulGold's).
  let ui = ui0, world = world0, ZID = '';
  // [t5-fix] a status a member carries between battles ('carry'): the ROM's status icon (screen.js statusIconsOf), one cutter per zone's ui
  const stIconsBy = new Map();
  const stIcon = (st) => { if (!(st > 0)) return null; let fn = stIconsBy.get(ui); if (fn === undefined) { try { fn = statusIconsOf(ui); } catch (_e) { fn = null; } stIconsBy.set(ui, fn); } return fn ? fn(st) : null; };
  const useView = (v) => { const z = regions && v && regions[v.region]; ui = (z && z.ui) || ui0; world = (z && z.world) || world0; ZID = (z && z.id) || ''; };
  /** (zones) the world picture of the view's zone: regions[v.region].region (campaign_game.js), else the one region */
  const regionOfView = (v) => (regions && v && regions[v.region] ? regions[v.region].region : region);
  const previews = new Map();
  /** a zone's world picture at half size (every other pixel: ROM colours), the CHOOSE A STARTING ZONE preview */
  function preview(id) {
    if (previews.has(id)) return previews.get(id);
    const rg = regions && regions[id] ? regions[id].region : region, src = rg.picture.rgba, W = 120, H = 80, o = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = ((y * 2) * SCREEN_W + x * 2) * 4, b = (y * W + x) * 4; o[b] = src[a]; o[b + 1] = src[a + 1]; o[b + 2] = src[a + 2]; o[b + 3] = 255; }
    const p = { width: W, height: H, rgba: o }; previews.set(id, p); return p;
  }
  const saidSet = new Set();
  /* (story) the overworld of the view's zone: scene.js over the zone's ROM maps and people (one per zone) */
  const arts = new Map();
  function artOf() {
    if (arts.has(ZID)) return arts.get(ZID);
    const z = regions && regions[ZID], kit = z && z.kit;
    const a = createSceneArt({ ui, h, world, sgWorld: world0, rom: kit ? kit.rom : null, frlg: kit && kit.zoneRom === 'uv' ? FW : null, lookPaint,
      ball: ui0.ballRGBA ? (fr) => ui0.ballRGBA(1, fr) : null /* [teach] the ROM Poke Ball (SoulGold's ball table: index 1) */ });
    arts.set(ZID, a); return a;
  }
  function story(f, v) {
    const A = artOf();
    const light = Number.isInteger(v.owTint) ? (fr) => tintFrame(fr.rgba, v.owTint) : null;   // (daynight) the map's light, under the boxes
    const SL = v.uiSlide || null;                                         // [uianim] UI ANIMATIONS: the START menu and the conversation box sliding
    if (v.ow) A.draw(f, v.scene === 'card' ? { ...v.ow, fade: { level: 0, target: 0, color: 'black' } } : v.ow, { look: v.look || null, light, msgDy: SL ? SL.msgDy | 0 : 0 });
    else if (v.scene === 'card' && v.worldBg) worldMap(f, { ...v.worldBg, tick: v.tick });   // [v2] a card that leads to the world map: drawn over it
    if (SL && SL.msgOut) { const R = ui.R.msg, col = SL.msgOut.color === 1 ? TEXT.red : TEXT.dark; h.drawMessage(f, [], { slide: SL.msgOut.dy }); SL.msgOut.lines.forEach((ln, i) => { if (ln) h.text(f, h.fitFont(ln, R.w - 4), ln, R.x + 2, R.y + 1 + i * 16 + SL.msgOut.dy, col); }); }
    if (v.scene === 'card' && v.card) A.card(f, v.card);
    if (v.scene === 'ow') {
      const owm = v.owMenu || (SL && SL.menuOut ? SL.menuOut.menu : null), mdx = v.owMenu ? (SL ? SL.menuDx | 0 : 0) : SL && SL.menuOut ? SL.menuOut.dx : 0;
      if (owm) { const rows = owm.rows, M = owm.box, x = M.x + mdx, w = M.w, y = M.y, p = M.pitch; ui.drawWindow(f, x, y, w, rows.length * p); rows.forEach((r, i) => { h.text(f, h.fitFont(r.label, w - 14), r.label, x + 12, y + 1 + i * p); if (i === owm.cursor) h.text(f, 'normal', '{CURSOR}', x + 2, y + 1 + i * p); }); }
      if (v.owNote) h.drawMessage(f, Array.isArray(v.owNote) ? v.owNote : [v.owNote]);
      if (v.owFish) {                                                // (fish) the dots on the box's first line (the ROM's x: a dot every dotPx), then its lines
        const F = v.owFish, R = ui.R.msg;
        h.drawMessage(f, F.lines, { more: !!F.more, tick: v.tick | 0 });
        if (F.glyph) for (let i = 0; i < F.dots; i++) h.glyph(f, 'normal', F.glyph, R.x + 2 + i * F.dotPx, R.y + 1);
      }
      if (v.owWildBox) wildBox(f, v.owWildBox, v.owWildBox.t | 0);           // [teach] who lives on this map, and how they are met
      if (v.owWild) wildIntro(f, v.owWild, v.tick | 0);              // [ow-wild]
      if (v.owCredits) credits(f, v.owCredits);                      // [credits] over everything: the screen is theirs
      if (v.owSlots) { if (v.owSlots.kind === 'emer') { let A = null; try { A = slotEmerArt ? slotEmerArt(v.zone || v.region) : null; } catch (_e) { A = null; } if (A && v.owSlots.show) slotsEmerRom(f, v.owSlots, v.tick | 0, A); else slotsEmer(f, v.owSlots, v.zone || v.region, v.tick | 0); } else slots(f, v.owSlots, v.zone || v.region, v.tick | 0); }   // (slots) the slot machine: the screen is its
      if (v.owSafari) safari(f, v.owSafari, v.tick | 0);             // (safari) the safari battle: the screen is its
      if (v.owRoulette) { let A = null; try { A = rouletteArt ? rouletteArt(v.zone || v.region) : null; } catch (_e) { A = null; } roulette(f, v.owRoulette, v.tick | 0, A); }       // (roulette) the Goldenrod roulette: the screen is the table's
      if (v.owVflip) vflip(f, v.owVflip, v.tick | 0);                // (vflip) Voltorb Flip: the screen is the board's
      if (v.owDexnav && v.ow && !v.owGear) {                         // (dexnav) the hiding cell: the ROM's "!" emote, bobbing (site choice: the ROM shakes the grass)
        const em = world.emotes && world.emotes[0], x = v.owDexnav.x - v.ow.cam.x, y = v.owDexnav.y - v.ow.cam.y - 14 - ((v.tick >> 3) & 1);
        if (em && x > -16 && x < 240 && y > -16 && y < 160) f.blit(16, 16, em.frames[(v.tick >> 4) % em.frames.length], x, y);
      }
      if (v.owGear) gear(f, v.owGear, v.tick | 0, v);                // (gear) the Pokégear: the screen is its
    }
    if (v.scene === 'chron' && v.chron) {
      const C = v.chron;
      bg(f, 0);
      // the two windows reach the picture's edges (their frames cover the whole 240 x 160: nothing behind shows at the sides)
      ui.drawWindow(f, 4, 4, 232, 16);
      C.tabs.forEach((t, i) => h.textCentre(f, 'normal', t, 64 + i * 112, 4, i === C.tab ? TEXT.red : TEXT.dark));
      ui.drawWindow(f, 4, 28, 232, 128);
      if (!C.rows.length) h.textCentre(f, 'small', h.fitText('small', C.empty, 212), 120, 80);
      C.rows.forEach((r, i) => {
        const y = 29 + i * 20, x = C.tab === 0 ? 30 : 10, w = 236 - x - 4;
        if (C.tab === 0) h.text(f, 'small', String(r.chapter), 18, y + 2, TEXT.red);
        const tf = h.fitFont(r.text, w, ['normal', 'small', 'smallNarrow']);
        h.text(f, tf, wordFit(tf, r.text, w), x, y);
        if (C.tab === 0 && i === C.cursor) h.text(f, 'normal', '{CURSOR}', 7, y);
      });
    }
  }
  const h = makeHelpers(ui, (s) => { if (saidSet.size < 5000) saidSet.add(s); });
  /** a line cut to fit `w` at a word boundary (a ROM line too long for a Chronicle row ends on a whole word, never mid-word) */
  const wordFit = (font, s, w) => { const t = h.fitText(font, s, w); if (t === ui.safeText(String(s))) return t; const k = t.lastIndexOf(' '); return k > 0 ? t.slice(0, k).replace(/[\s,;:]+$/, '') : t; };
  const TEXT = ui.TEXT;
  const full = (r) => ({ width: SCREEN_W, height: SCREEN_H, rgba: r });

  function bg(f, i) { f.rgba.set(ui.env(i).rgba); }
  function header(f, text, x = 8, w = 156) {
    ui.drawWindow(f, x, 6, w, 14);
    h.text(f, h.fitFont(text, w - 4), text, x + 2, 5);
  }
  /** [bag-rom] SoulGold's bag screen (bag_rom.js): its two ROM layers, the ROM bag (one frame per pocket), the pocket's name in the ROM's top-left
   *  window between the arrows, the list in the ROM's right window, the item's ROM icon in the icon box and its ROM description in the box below.
   *  Without the ROM's bytes the same windows are drawn plainly, in the same places (the taps do not move). */
  function romBag(f, v) {
    const dark = !!(v.rom && v.rom.dark), tc = dark && bagArt && bagArt.text ? bagArt.text(true) : null;   // [bagdark] the ROM's dark bag: its windows, white letters
    const ink = (c) => (tc && (!c || c === TEXT.dark) ? tc.fg : c || undefined), sh = tc ? tc.shadow : undefined;
    const scr = bagArt ? bagArt.screen(dark) : null;
    if (scr) f.blit(scr.width, scr.height, scr.rgba, 0, 0);
    else { bg(f, 0); ui.drawWindow(f, 33, 10, 62, 13); ui.drawWindow(f, 110, 10, 124, 146); ui.drawWindow(f, 5, 68, 28, 28); ui.drawWindow(f, 4, 104, 98, 52); }
    const bag = bagArt ? bagArt.bag(v.rom.frame) : null;
    if (bag) f.blit(bag.width, bag.height, bag.rgba, 40, 25);
    if (v.arrows) { pocketArrow(f, 24, 13, -1, ink(TEXT.dark)); pocketArrow(f, 100, 13, 1, ink(TEXT.dark)); }
    const hf = h.fitFont(v.header, 60, ['normal', 'small', 'smallNarrow']);
    if (tc) h.text(f, hf, h.fitText(hf, v.header, 60), 64 - Math.round(h.width(hf, h.fitText(hf, v.header, 60)) / 2), 8, tc.fg, sh);
    else h.textCentre(f, hf, h.fitText(hf, v.header, 60), 64, 8);
    const L = v.list;
    L.rows.forEach((r, i) => {
      const y = L.y + i * L.pitch, on = L.top + i === L.cursor;
      const col = ink(r.moving ? TEXT.red : r.grey ? ui.COL.line : TEXT.dark);
      const cw = h.width('smallNarrow', r.count), room = L.w - 12 - cw - 3;
      const nf = h.fitFont(r.name, room, ['small', 'smallNarrow']);
      h.text(f, nf, h.fitText(nf, r.name, room), L.x + 9, y - 3, col, sh);
      if (tc) h.text(f, 'smallNarrow', r.count, L.x + L.w - 1 - cw, y - 3, col, sh); else h.textRight(f, 'smallNarrow', r.count, L.x + L.w - 1, y - 3, col);
      if (on) h.text(f, 'small', '{CURSOR}', L.x, y - 3, ink(null), sh);
    });
    if (L.empty) h.textCentre(f, 'small', L.empty, L.x + L.w / 2, L.y + 40, ui.COL.line);
    if (v.chip) h.chip(f, v.chip, v.chip.label, v.chip.on);
    const S = v.side || {};
    const big = items && S.item ? items.icon(S.item) : null;
    if (big) f.blit(big.width, big.height, big.rgba, 7, 70);
    if (S.tag) h.textCentre(f, 'smallNarrow', h.fitText('smallNarrow', S.tag, 64), 72, 86, S.grey ? ui.COL.line : TEXT.dark);
    if (!v.msg && !v.ask) {                                                  // the ROM description: its own lines, re-wrapped only where one is too wide
      const words = v.rom.desc.join(' ').split(/\s+/).filter(Boolean);
      let lines = null, font = 'normal';
      for (const fo of ['normal', 'small', 'smallNarrow']) {
        const out = []; let cur = '';
        for (const w of words) { const t = cur ? cur + ' ' + w : w; if (h.width(fo, t) <= 98 || !cur) cur = t; else { out.push(cur); cur = w; } }
        if (cur) out.push(cur);
        const rom = v.rom.desc.every((l) => h.width(fo, l) <= 98) && v.rom.desc.length <= 4;
        lines = rom ? v.rom.desc : out; font = fo;
        if (lines.length <= 4) break;
      }
      lines.slice(0, 4).forEach((l, i) => h.text(f, font, h.fitText(font, l, 100), 4, 102 + i * 13, ink(null), sh));
    }
    if (v.msg) h.drawMessage(f, v.msg);
    if (v.qty) { const q = v.qty; ui.drawWindow(f, q.x, q.y, q.w, q.h); h.textRight(f, 'normal', q.text, q.x + q.w - 2, q.y - 1); }
  }
  /** [party-rom] SoulGold's party screen (party_rom.js): the ROM background with its six slots and CANCEL; each member in its slot: the ROM icon,
   *  the name and level, a held item, the HP bar in the ROM party palette's colours and the HP numbers; the slot under the cursor lit and ringed.
   *  -> false when the ROM's bytes are not there (the old grid is drawn instead) */
  const PROMPT_Y = 137;
  /** [party-custom] SoulGold's third style, CUSTOM: the list of six rows beside the highlighted member's picture (party_rom.js readCustomScreen),
   *  each place measured on the running game's screen (BG0..BG2 and OAM) */
  const CU = Object.freeze({ name: [32, 0], gender: [91, 0], hp: [32, 11], hpCur: 47, hpSlash: 47, hpMax: 67, lv: [80, 11], st: [76, 15], icon: [0, -6], arrow: [0, 5],
    pName: [160, 6], pLv: [160, 18], pIcon: [216, 124], mark: [20, 16], msg: [8, 121], pHeld: [160, 130], pItem: [160, 144], front: [160, 50], shade: [5, 2] });
  /** [party-more] an item icon as the Custom screen shows it: the 24 x 24 icon in the top left of a 32 x 32 affine sprite, its matrix 1.2421875 both
   *  ways (read from OAM on the running game's screen), so drawn about four-fifths size about the sprite's centre */
  const shrunk = new Map();
  function itemSmall(id) {
    if (shrunk.has(id)) return shrunk.get(id);
    const ic = items ? items.icon(id) : null; let out = null;
    if (ic) {
      out = new Uint8Array(32 * 32 * 4); const W0 = ic.width, H0 = ic.height;
      for (let sy = 0; sy < 32; sy++) for (let sx = 0; sx < 32; sx++) {
        const tx = ((318 * (sx - 16)) >> 8) + 16, ty = ((318 * (sy - 16)) >> 8) + 16;
        if (tx < 0 || ty < 0 || tx >= W0 || ty >= H0) continue;
        const q = (ty * W0 + tx) * 4; if (!ic.rgba[q + 3]) continue;
        const o = (sy * 32 + sx) * 4; out[o] = ic.rgba[q]; out[o + 1] = ic.rgba[q + 1]; out[o + 2] = ic.rgba[q + 2]; out[o + 3] = 255;
      }
    }
    shrunk.set(id, out); return out;
  }
  /** [party-icons] member i's icon now: the ROM's animation for its HP at the party screen's own clock (party_rom.js iconAt) -> { frame, k } */
  function iconOf(R, i) {
    const A = partyArt && partyArt.iconAnims ? partyArt.iconAnims() : null;
    if (!A) return { frame: 0, k: 0 };
    return iconAt(A[iconAnimOf(R.hp[i], R.fainted[i])], R.t | 0);
  }
  /** [party-icons] the cursor's icon hops from the first command that begins once it is the cursor's (R.curT: the frame it became the cursor's) */
  const hopOf = (R, an) => (R.t | 0) - (an.since | 0) >= (R.curT | 0);
  /** [party-fade] the party screen's sprites (OBJ) while it fades in: the game fades their palette a frame after the backgrounds', so the pixels a
   *  sprite draws are marked and faded by the step before (OBJ: the mask, set by render0 only on those frames) */
  /** [party-half] a species' front picture in another species' colours (the press's own frame in CUSTOM's panel), as the battle UI draws a front */
  const halfPics = new Map();
  function halfPic(oldSp, newSp) {
    const k = ZID + ':' + oldSp + ':' + newSp;
    if (!halfPics.has(k)) { let s = null; try { const go = speciesGfx(ui.rom, oldSp, {}), gn = speciesGfx(ui.rom, newSp, {}); s = { rgba: bitmapToRGBA(go.front.frames[0], gn.palettes.normal, { transparent0: true }) }; } catch (_e) { s = null; } halfPics.set(k, s); }
    return halfPics.get(k);
  }
  let OBJ = null, OBJ_RGB = null, PREF = null;   // PREF: the picture as faded already (BW fades its layers before they blend)
  function obj(f, draw) {
    if (!OBJ) return draw();
    const own = Object.prototype.hasOwnProperty.call(f, 'blit') ? f.blit : null, base = own || Object.getPrototypeOf(f).blit;
    f.blit = function (sw, sh, src, dx, dy, ...rest) {               // every opaque pixel a sprite puts down, whatever its colour
      const r = base.call(this, sw, sh, src, dx, dy, ...rest), X0 = Math.floor(dx), Y0 = Math.floor(dy);
      for (let y = 0; y < sh; y++) { const Y = Y0 + y; if (Y < 0 || Y >= 160) continue; for (let x = 0; x < sw; x++) { const X = X0 + x; if (X < 0 || X >= 240 || !src[(y * sw + x) * 4 + 3]) continue; const p = Y * 240 + X; OBJ[p] = 1; OBJ_RGB.set(this.rgba.subarray(p * 4, p * 4 + 3), p * 3); } }
      return r;
    };
    try { return draw(); } finally { if (own) f.blit = own; else delete f.blit; }
  }
  function romCustom(f, v, S) {
    const R = v.partyRom, n = v.cells.length, hold = R.hold, swap = hold >= 0, cur = Math.max(0, Math.min(n - 1, v.cursor));
    const hiOf = (i) => i === cur || (swap && i === hold), outOf = (i) => (swap ? i === hold : i === cur);
    const optsOf = (i) => ({ hi: hiOf(i), grey: !!R.fainted[i], gender: R.gender && R.gender[i] === 'F' ? 'F' : 'M' });
    const xOf = (i) => R.rows[i].x - (R.motion ? R.motion.rows[i] : outOf(i) ? 8 : 0);   // [party-motion] the slides, as the game moves them
    // [party-fastpress] the sprites (icons, marks, the arrow) on the press's own frame: where the motion stood the frame before (the rows: two before)
    const OM = R.motion && R.motion.obj ? R.motion.obj : R.motion, xObj = (i) => R.rows[i].x - (OM ? OM.rows[i] : outOf(i) ? 8 : 0);
    const arrowY = OM ? OM.ay : R.rows[cur].y;
    UI_HOOK.run(() => {                                   // [darkui] the screen and its windows are UI pieces (UI DARK darkens them)
      f.blit(240, 160, S.bg(), 0, 0);
      for (let i = 0; i < n; i++) f.blit(112, 24, S.row(optsOf(i), R.hp[i]), xOf(i), R.rows[i].y);
    });
    v.cells.forEach((c, i) => {                           // the game's BG0 words: name, gender, "cur/ max", Lv
      const x = xOf(i), y = R.rows[i].y, o = optsOf(i), T = S.text(o);
      const nf = h.fitFont(c.name, 56, ['small', 'smallNarrow']);
      h.text(f, nf, h.fitText(nf, c.name, 58), x + CU.name[0], y + CU.name[1], T.fg, T.shadow);
      const g = R.gender && R.gender[i];
      if (g === 'M' || g === 'F') { const G = S.gender(o); h.text(f, 'small', g === 'M' ? '{MALE}' : '{FEMALE}', x + CU.gender[0], y + CU.gender[1], G.fg, G.shadow); }
      const hpN = R.hpN[i];
      if (hpN) {                                          // the game's "cur/ max": each number right-aligned in its own field, the slash between
        h.textRight(f, 'small', String(hpN[0]), x + CU.hpCur, y + CU.hp[1], T.fg, T.shadow);
        h.text(f, 'small', '/', x + CU.hpSlash, y + CU.hp[1], T.fg, T.shadow);
        h.textRight(f, 'small', String(hpN[1]), x + CU.hpMax, y + CU.hp[1], T.fg, T.shadow);
      }
      if (!R.fainted[i] && !c.st) h.text(f, 'small', '{LV}' + c.level, x + CU.lv[0], y + CU.lv[1], T.fg, T.shadow);
    });
    const pc = R.lag >= 0 && v.cells[R.lag] ? R.lag : cur, m = v.cells[pc];   // beside the list: the highlighted member's species, level, held item, picture
    if (m) {
      const P = S.panel, sp = R.kind[pc] || m.name, item = R.heldName[pc] || S.noneLabel;
      h.text(f, 'normal', h.fitText('normal', sp, 78), CU.pName[0], CU.pName[1], P.name.fg, P.name.shadow);
      h.text(f, 'small', '{LV}' + m.level, CU.pLv[0], CU.pLv[1], P.level.fg, P.level.shadow);
      if (!R.panelOff) {
        h.text(f, 'small', S.heldLabel, CU.pHeld[0], CU.pHeld[1], P.name.fg, P.name.shadow);
        h.text(f, h.fitFont(item, 78), h.fitText(h.fitFont(item, 78), item, 78), CU.pItem[0], CU.pItem[1], P.level.fg, P.level.shadow);
      }
      const pic = m.held && !R.moving && !R.panelOff ? itemSmall(m.held) : null; if (pic) obj(f, () => f.blit(32, 32, pic, CU.pIcon[0], CU.pIcon[1]));   // [party-more] the item's own icon
      // [party-half] the press's own frame: the game has loaded the new member's palette but not yet its picture, so the old picture shows in
      // the new member's colours; the rest is still the old's
      const nw = R.lag >= 0 && v.cells[cur] && v.cells[cur].species !== m.species ? v.cells[cur].species : 0;
      let fr = null; try { fr = nw ? halfPic(m.species, nw) : ui.sprite(m.species, 'foe', { frame: 0 }); } catch (_e) { fr = null; }
      if (fr) {                                           // the shadow: the picture's own shape in one colour, 5 right and 2 down, under it
        const sh = new Uint8Array(64 * 64 * 4), [r, g, b] = S.shadow;
        for (let q = 0; q < 64 * 64 * 4; q += 4) if (fr.rgba[q + 3]) { sh[q] = r; sh[q + 1] = g; sh[q + 2] = b; sh[q + 3] = 255; }
        obj(f, () => { f.blit(64, 64, sh, CU.front[0] + CU.shade[0], CU.front[1] + CU.shade[1]); f.blit(64, 64, fr.rgba, CU.front[0], CU.front[1]); });
      }
    }
    obj(f, () => v.cells.forEach((c, i) => {             // the sprites: the icons, the status marks, the held items, the cursor arrow
      const x = xObj(i), y = R.rows[i].y, on = i === (R.lag >= 0 ? R.lag : cur) && !(swap && i === hold);   // the member picked up to SWITCH sits still
      const an = iconOf(R, i), hop = on && hopOf(R, an);  // [party-icons] every icon flips by its HP; the cursor's: 2 right, 3 up / 1 down by the command
      ui.drawIcon(f, c.species, x + CU.icon[0] + (on ? 2 : 0), y + CU.icon[1] + (hop ? (an.k === 0 ? -3 : 1) : 0), { bob: an.frame === 1 });
      // [party-more] a held item: the style's own mark; while an item is being moved, the others' items shown as their icons, the moving one's none
      if (c.held && R.moving) { const pi = i === hold ? null : itemSmall(c.held); if (pi) f.blit(32, 32, pi, x + 8, y + 4); }
      else if (c.held && S.mark) f.blit(8, 8, S.mark, x + CU.mark[0], y + CU.mark[1]);
      const st = R.fainted[i] ? S.status(8) : c.st ? S.status(c.st) : null;
      if (st) f.blit(32, 8, st, x + CU.st[0], y + CU.st[1]);
    }));
    const mv = R.moving && items ? items.icon(R.moving) : null;           // [party-more] MOVE: the item rides with the cursor in the arrow's place
    if (mv) obj(f, () => f.blit(mv.width, mv.height, mv.rgba, 2, arrowY - 6));
    else if (S.arrow) obj(f, () => f.blit(16, 16, S.arrow, CU.arrow[0], arrowY + CU.arrow[1]));
    if (v.msg && S.msgBox && S.msgBox() && S.msgText) {                   // [party-more] its lines in the style's own dark box (no frame window)
      f.blit(240, 48, S.msgBox(), 0, 112);
      v.msg.slice(0, 2).forEach((ln, k) => { const lf = h.fitFont(ln, 224); h.text(f, lf, h.fitText(lf, ln, 224), CU.msg[0], CU.msg[1] + k * 16, S.msgText.fg, S.msgText.shadow); });
      return 'msg';                                                        // the line is drawn: the caller draws no message box
    }
    return true;
  }
  function romParty(f, v) {
    const R = v.partyRom, S = partyArt ? partyArt.screen(R.style) : null;
    if (S && S.kind === 'custom' && R.rows && v.cells.length && v.cells.length <= 6) return romCustom(f, v, S);
    if (!S || !S.slot || v.cells.length > 6) return false;
    // [party-styles] each slot is the game's own window for its state, the places of its words measured on the running game's screen
    const n = v.cells.length, hold = R.hold, swap = hold >= 0;
    const stateOf = (i) => (i >= n ? 'empty' : swap && i === hold && i !== v.cursor ? 'held' : swap && i === v.cursor ? 'target'
      : i === v.cursor ? (R.fainted[i] ? 'greySel' : 'sel') : R.fainted[i] ? 'grey' : 'normal');
    const bg = S.bg(v.cursor === n), C = R.cancel;
    UI_HOOK.run(() => {                                   // [darkui] the screen and its windows are UI pieces (UI DARK darkens them)
      f.blit(240, 160, bg, 0, 0);
      R.slots.forEach((s, i) => f.blit(112, 40, S.slot(stateOf(i), i < n ? R.hp[i] : 0), s.x, s.y));
    });
    // the game's text layer (BG0, with the windows): names, levels, HP, CANCEL's word
    v.cells.forEach((c, i) => {
      const s = R.slots[i], T = S.text(stateOf(i)), fg = T.fg, sh = T.shadow;
      const nf = h.fitFont(c.name, 56, ['small', 'smallNarrow']);
      h.text(f, nf, h.fitText(nf, c.name, 56), s.x + 40, s.y + 5, fg, sh);
      if (!R.fainted[i] && !c.st) h.text(f, 'small', '{LV}' + c.level, s.x + 5, s.y + 25, fg, sh);
      const g = R.gender && R.gender[i];
      if (g === 'M' || g === 'F') { const G = S.gender(g); h.text(f, 'small', g === 'M' ? '{MALE}' : '{FEMALE}', s.x + 98, s.y + 5, G.fg, G.shadow); }
      // the game's "cur/max": each number right-aligned in three places, 5 px a place (the font's digit advance; measured on the running game: " 20/ 20"
      // puts the 2s at x 64, 84 and " 19/ 19" the 1s at x 65, 85)
      const hpN = R.hpN[i];
      if (hpN) {
        let x = s.x + 59;
        for (const [k, tail] of [[String(hpN[0]), '/'], [String(hpN[1]), '']]) { x += 5 * Math.max(0, 3 - k.length); const t = k + tail; h.text(f, 'small', t, x, s.y + 25, fg, sh); x += h.width('small', t); }
      }
    });
    const ct = S.text(v.cursor === n ? 'sel' : 'normal');
    h.text(f, h.fitFont(C.label, 34, ['small', 'smallNarrow']), C.label, 204, 137, ct.fg, ct.shadow);   // the game's CANCEL: x 204, letters' top 141
    // BW blends that layer over the background (the running game's BLDCNT 0x3F41, BLDALPHA 0x0810: BG0 x 16/16 + what is under it x 8/16)
    if (S.blend) {
      const [ea, eb] = S.blend, P = f.rgba, cf = OBJ ? openFade(v.partyRom.open) : 0;
      // [party-fade] while the screen fades in, both layers are faded before they blend (the game fades the palette; the blend is the hardware's)
      const B = cf ? Uint8Array.from(bg) : bg; if (cf) { fadeToBlack(B, cf); fadeToBlack(P, cf); PREF = Uint8Array.from(P); }
      // the blend as the site's own mGBA core draws it: each 5-bit colour widened to 8 bits (c << 3 | c >> 2), then min(255, (a x EVA + b x EVB) >> 4)
      // (pixel-checked against the running game's frames: the 8-bit result is not a 5-bit colour)
      const w8 = (x) => { const c = x >> 3; return (c << 3) | (c >> 2); };
      const mix = (o) => { for (let k = 0; k < 3; k++) P[o + k] = Math.min(255, (w8(P[o + k]) * ea + w8(B[o + k]) * eb) >> 4); if (PREF) PREF.set(P.subarray(o, o + 3), o); };
      R.slots.forEach((s, i) => { const sl = S.slot(stateOf(i), i < n ? R.hp[i] : 0); for (let y = 0; y < 40; y++) for (let x = 0; x < 112; x++) if (sl[(y * 112 + x) * 4 + 3]) mix(((s.y + y) * 240 + s.x + x) * 4); });
      for (let y = 136; y < 152; y++) for (let x = 200; x < 240; x++) { const o = (y * 240 + x) * 4; if (P[o] !== B[o] || P[o + 1] !== B[o + 1] || P[o + 2] !== B[o + 2]) mix(o); }
    }
    // the sprites over it: the Poke Balls, the icons, the status marks, the held items
    const bOn = S.ball && S.ball(true), bOff = S.ball && S.ball(false);
    if (bOff) obj(f, () => f.blit(32, 32, v.cursor === n ? bOn : bOff, C.x - 5, C.y - 4));
    v.cells.forEach((c, i) => {
      const s = R.slots[i], on = i === v.cursor;
      obj(f, () => {
        if (bOff) f.blit(32, 32, on ? bOn : bOff, s.x, s.y);
        const an = iconOf(R, i), hop = on && hopOf(R, an);  // [party-icons] every icon flips by its HP; the cursor's: 4 right, 3 up / 1 down by the command
        ui.drawIcon(f, c.species, s.x + 6 + (on ? 4 : 0), s.y - 3 + (hop ? (an.k === 0 ? -3 : 1) : 0), { bob: an.frame === 1 });
        if (c.held && items) { const ic = items.mini(c.held); if (ic) f.blit(ic.width, ic.height, ic.rgba, s.x + 26, s.y + 20); }
        const ic = R.fainted[i] ? stIcon(8) : c.st ? stIcon(c.st) : null;
        if (ic) f.blit(ic.w, ic.h, ic.rgba, s.x + 2, s.y + 29);
      });
      if (c.tag) h.text(f, 'smallNarrow', c.tag, s.x + 60, s.y + 15, TEXT.red);
    });
    ui.drawWindow(f, 8, 136, 168, 16, { exact: true });                  // the game's own window (tiles 0..22 x 16..19 of its BG2, in the player's FRAME)
    const lf = h.fitFont(R.line, 166, ['normal', 'small', 'smallNarrow']);
    h.text(f, lf, h.fitText(lf, R.line, 166), 8, PROMPT_Y);
    return true;
  }
  /** [bag] a pocket arrow: a 4 x 7 triangle in the text colour (the ROM font has no left arrow), pointing `d` (-1 left, 1 right) */
  function pocketArrow(f, x, y, d, col = null) {
    const c = col || TEXT.dark;
    for (let i = 0; i < 4; i++) for (let j = -i; j <= i; j++) {
      const px = x + (d > 0 ? 3 - i : i), py = y + 3 + j;
      if (px < 0 || py < 0 || px >= SCREEN_W || py >= SCREEN_H) continue;
      const o = (py * SCREEN_W + px) * 4; f.rgba[o] = c[0]; f.rgba[o + 1] = c[1]; f.rgba[o + 2] = c[2]; f.rgba[o + 3] = 255;
    }
  }
  function menu(f, m) {
    const p = m.pitch || 16, tx = m.textDx === undefined ? 12 : m.textDx, cx = m.curDx === undefined ? 2 : m.curDx;   // [party-custom] a window's own insets
    ui.drawWindow(f, m.x, m.y, m.w, m.rows.length * p, m.exact ? { exact: true } : undefined);
    m.rows.forEach((row, i) => {
      h.text(f, h.fitFont(row.label, m.w - tx - 2), row.label, m.x + tx, m.y + i * p + 1);
      if (i === m.cursor) h.text(f, 'normal', '{CURSOR}', m.x + cx, m.y + i * p + 1);
    });
  }
  function cell(f, x, y, w, hh, c, sel, tick) {
    // ONE SELECTION RULE (F30): the cursor's panel is the only highlighted one (the ROM's 'sel' panel + the ROM selection RING + the icon's bob); a
    // state (IN / OUT on DEPLOY, SWAP on PARTY) is a word on the panel, never a fill colour
    ui.panel(f, x, y, w, hh, sel ? 'sel' : 'normal', true);
    if (sel) h.ring(f, x, y, w, hh);
    if (c.tag) h.textRight(f, 'smallNarrow', c.tag, x + w - 3, y + 7, c.out ? TEXT.red : TEXT.dark);
    if (c.item) {                                       // (items track) an item cell (the stage's drops and spoils): the ROM item icon, name, where from
      const ic = items && items.icon(c.item); if (ic) f.blit(ic.width, ic.height, ic.rgba, x + 4, y - 2);
      h.text(f, h.fitFont(c.name, w - 34, ['small', 'smallNarrow']), h.fitText('smallNarrow', c.name, w - 34), x + 32, y - 3);
      if (c.exp) h.text(f, 'smallNarrow', c.exp, x + 32, y + 7, TEXT.red);
      return;
    }
    ui.drawIcon(f, c.species, x + 1, y, { bob: sel && ((tick >> 4) & 1) === 1, clip: [y, y + hh], centerIn: [y, y + hh] });
    if (c.held && items) { const ic = items.mini(c.held); if (ic) f.blit(ic.width, ic.height, ic.rgba, x + 20, y + 8); }      // (items track) its held item
    const lv = '{LV}' + c.level, lvw = h.width('small', lv);
    h.textRight(f, 'small', lv, x + w - 3, y - 3);
    const nf = h.fitFont(c.name, w - 34 - lvw, ['small', 'smallNarrow']);
    h.text(f, nf, h.fitText(nf, c.name, w - 34 - lvw), x + 32, y - 3);
    if (c.exp) h.text(f, 'smallNarrow', c.exp, x + 32, y + 7);
    if (c.st) { const ic = stIcon(c.st); if (ic) f.blit(ic.w, ic.h, ic.rgba, x + w - 3 - ic.w - (c.tag ? h.width('smallNarrow', c.tag) + 2 : 0), y + 9); }   // [t5-fix] a carried status
    // [tr3-f:F141] the mark (LV UP) in the ROM text palette's white on its dark shadow: it stands out on the teal panel (red on teal did not read)
    if (c.mark) h.textRight(f, 'smallNarrow', c.mark, x + w - 3, y + 7, TEXT.white, TEXT.dark);
    if (c.bar !== undefined) { const b = expBar(c.bar); if (b) f.blit(b.width, b.height, b.rgba, x + w - 68, y + hh - 9); }      // the ROM EXP bar filling
  }
  /* (tfix-4) THE ROM EXP BAR (F84): the SoulGold player healthbox's own 64-px EXP bar, drawn by the Arena's battle UI at `px` pixels filled and cut
   * out of its picture (battle_ui.js draws it at playerBoxTL + (expX, expY)); one cut a fill level, kept. */
  const expBars = new Map();
  function expBar(px) {
    px = Math.max(0, Math.min(64, px | 0));
    let b = expBars.get(px);
    if (b) return b;
    const U = ui0.render && ui0.LAYOUT ? ui0 : null;
    if (!U) return null;
    const L = U.LAYOUT, tl = L.playerBoxTL, x0 = tl[0] + L.player.expX, y0 = tl[1] + L.player.expY;
    const r = U.render({ env: 0, player: { species: 1, level: 1, hp: 1, maxHp: 1, exp: { into: px, span: 64 }, name: ' ', visible: false, showBox: true }, box: null });
    const o = new Uint8Array(64 * 8 * 4);
    for (let y = 0; y < 8; y++) o.set(r.rgba.subarray(((y0 + y) * SCREEN_W + x0) * 4, ((y0 + y) * SCREEN_W + x0 + 64) * 4), y * 64 * 4);
    b = { width: 64, height: 8, rgba: o }; expBars.set(px, b);
    return b;
  }
  function grid(f, v) {
    const G = v.grid;
    v.cells.forEach((c, i) => cell(f, G.x + (i % G.cols) * (G.w + 4), G.y + ((i / G.cols) | 0) * G.pitch, G.w, G.h, c, i === v.cursor, v.tick | 0));
    // the chip is selected when the cursor is on it, or when there is no grid cursor at all (the EXP and items screens: NEXT is the only thing A presses)
    if (v.chip) h.chip(f, v.chip, v.chip.label, v.cursor === v.cells.length || v.cursor < 0);
  }

  /* ---- the world map pieces ---- */
  const walkers = new Map();
  function walker(species, dir, step, look = null) {
    const k = (look ? 'w' + look.gfx + ':' + look.paint + ':' + look.hair : ZID + '#' + species) + ':' + dir + ':' + step;
    let s = walkers.get(k);
    if (!s) {
      s = look ? lookPaint(world0).walker(look.gfx, dir, step, { paint: look.paint, hair: look.hair }) : world.ow.walker(GFX.MON | species, dir, step);
      if (walkers.size > 300) walkers.delete(walkers.keys().next().value);
      walkers.set(k, s);
    }
    return s;
  }
  const fronts = new Map();
  function front(pic) {
    if (!Number.isInteger(pic)) return null;
    let s = fronts.get(pic);
    if (s === undefined) { try { const t = trainerFront(ui.rom, pic); s = { width: t.bitmap.width, height: t.bitmap.height, rgba: bitmapToRGBA(t.bitmap, t.palette, { transparent0: true }) }; } catch (_e) { s = null; } fronts.set(pic, s); }
    return s;
  }
  const entryScreen = createTextEntryScreen(ui, h);
  const martScreen = createMartScreen({ ui: ui0, h, items, TEXT });          // [mart] the POKe MART (SoulGold's shop art in every zone)
  const corners = (() => {
    const f = new Frame(); f.rgba.fill(0);
    ui.drawWindow(f, 6, 6, 16, 16);
    const cut = (x, y) => { const o = new Uint8Array(6 * 6 * 4); for (let yy = 0; yy < 6; yy++) for (let xx = 0; xx < 6; xx++) { const s0 = ((y + yy) * SCREEN_W + x + xx) * 4, d = (yy * 6 + xx) * 4; o[d] = f.rgba[s0]; o[d + 1] = f.rgba[s0 + 1]; o[d + 2] = f.rgba[s0 + 2]; o[d + 3] = f.rgba[s0 + 3]; } return o; };
    return { tl: cut(0, 0), tr: cut(22, 0), bl: cut(0, 22), br: cut(22, 22) };
  })();
  function shade(f, b, evy) {
    for (let y = Math.max(0, b.y); y < Math.min(SCREEN_H, b.y + b.h); y++) for (let x = Math.max(0, b.x); x < Math.min(SCREEN_W, b.x + b.w); x++) {
      const o = (y * SCREEN_W + x) * 4; f.rgba[o] = bldy(f.rgba[o], evy); f.rgba[o + 1] = bldy(f.rgba[o + 1], evy); f.rgba[o + 2] = bldy(f.rgba[o + 2], evy);
    }
  }
  /** a walker picture (world_rom.js / world_frlg.js ow.walker, look_paint.js): its rgba is READY TO DRAW -- the ROM anim's hFlip (EAST = WEST mirrored)
   *  is already applied and .flipX only says where it came from, so it is never mirrored again here */
  function blitSprite(f, s, dx, dy) { f.blit(s.width, s.height, s.rgba, dx, dy); }
  /** SITE CHOICE (RULES.md "Zones"): a pinned node's 8x8 box drawn as a ring, dark outside and light inside (dimmed while locked). */
  function pinRing(f, b, open) {
    const px = (x, y, c) => { if (x < 0 || y < 0 || x >= SCREEN_W || y >= SCREEN_H) return; const o = (y * SCREEN_W + x) * 4; f.rgba[o] = f.rgba[o + 1] = f.rgba[o + 2] = c; f.rgba[o + 3] = 255; };
    const ring = (x0, y0, x1, y1, c) => { for (let x = x0; x <= x1; x++) { px(x, y0, c); px(x, y1, c); } for (let y = y0; y <= y1; y++) { px(x0, y, c); px(x1, y, c); } };
    ring(b.x - 1, b.y - 1, b.x + b.w, b.y + b.h, 0);
    ring(b.x, b.y, b.x + b.w - 1, b.y + b.h - 1, open ? 248 : 120);
  }
  /** Every pixel of the region picture outside this game's node boxes (a 1-px margin kept) stepped back by BLDY (F38 / F63). */
  function dimOff(f, nodes, evy) {
    const keep = new Uint8Array(SCREEN_W * SCREEN_H);
    for (const n of nodes) { const b = n.box; for (let y = Math.max(0, b.y - 1); y < Math.min(SCREEN_H, b.y + b.h + 1); y++) for (let x = Math.max(0, b.x - 1); x < Math.min(SCREEN_W, b.x + b.w + 1); x++) keep[y * SCREEN_W + x] = 1; }
    for (let i = 0; i < keep.length; i++) if (!keep[i]) { const o = i * 4; f.rgba[o] = bldy(f.rgba[o], evy); f.rgba[o + 1] = bldy(f.rgba[o + 1], evy); f.rgba[o + 2] = bldy(f.rgba[o + 2], evy); }
  }
  /** NEXT: where the story waits, as a window in the corner the next node is not in (F38 / F63). */
  function nextBox(f, v) {
    const n = v.next, w = 104, hh = 26, tgt = v.nodes[n.node];
    const spots = [{ x: SCREEN_W - 6 - w, y: 6 }, { x: SCREEN_W - 6 - w, y: SCREEN_H - 6 - hh }, { x: 6, y: SCREEN_H - 6 - hh }];
    const hitsNode = (sp) => v.nodes.some((nd) => nd.open && nd.box.x < sp.x + w + 4 && nd.box.x + nd.box.w > sp.x - 4 && nd.box.y < sp.y + hh + 4 && nd.box.y + nd.box.h > sp.y - 4);
    const marker = (sp) => v.marker && v.marker.x > sp.x - 8 && v.marker.x < sp.x + w + 8 && v.marker.y > sp.y - 8 && v.marker.y < sp.y + hh + 24;
    const sp = spots.find((q) => !hitsNode(q) && !marker(q)) || spots.find((q) => !(tgt && tgt.box.x < q.x + w && tgt.box.x + tgt.box.w > q.x && tgt.box.y < q.y + hh && tgt.box.y + tgt.box.h > q.y)) || spots[0];
    ui.drawWindow(f, sp.x, sp.y, w, hh);
    const lw = h.width('smallNarrow', n.label) + 4;
    h.text(f, 'smallNarrow', n.label, sp.x + 1, sp.y - 2, TEXT.red);
    const pf = h.fitFont(n.place, w - lw - 2, ['small', 'smallNarrow']);
    h.text(f, pf, h.fitText(pf, n.place, w - lw - 2), sp.x + lw, sp.y - 2);
    const tf = h.fitFont(n.title, w - 2, ['small', 'smallNarrow']);
    h.text(f, tf, h.fitText(tf, n.title, w - 2), sp.x + 1, sp.y + 10);
  }
  function worldMap(f, v) {
    f.rgba.set(regionOfView(v).picture.rgba);
    dimOff(f, v.nodes, WORLD_SHADE.off);
    for (const n of v.nodes) if (!n.open) shade(f, n.box, WORLD_SHADE.locked);
    for (const n of v.nodes) if (n.pin) pinRing(f, n.box, n.open);     // a node with no map on the picture (Kanto's forest, Mt. Moon): its box, ringed
    v.nodes.forEach((n, i) => { if (n.wild && n.open) wildMark(f, v, i, n.box); });   // [teach] where wild Pokemon live: the ground they stand on
    const em = world.emotes[0];
    for (const n of v.nodes) if ((n.next || n.story) && n.open) f.blit(16, 16, em.frames[(v.tick >> 4) % em.frames.length], Math.round(n.cx - 8), n.box.y - 17 - ((v.tick >> 3) & 1));
    if (v.cursorNode >= 0) {
      const b = v.nodes[v.cursorNode].box, d = (v.tick >> 4) & 1;
      f.blit(6, 6, corners.tl, b.x - 4 - d, b.y - 4 - d); f.blit(6, 6, corners.tr, b.x + b.w - 2 + d, b.y - 4 - d);
      f.blit(6, 6, corners.bl, b.x - 4 - d, b.y + b.h - 2 + d); f.blit(6, 6, corners.br, b.x + b.w - 2 + d, b.y + b.h - 2 + d);
    }
    const mk = v.marker, s = walker(mk.species, mk.dir, mk.step, mk.look || null);
    blitSprite(f, s, mk.x - (s.width >> 1), Math.min(mk.y - s.height + 6, SCREEN_H - s.height));     // never cut off by the bottom edge
    header(f, v.header, 8, 120);
    if (v.next) nextBox(f, v);
  }
  // [teach] begin -- WHERE WILD POKeMON LIVE. A node with a ROM wild table is marked with the ground its wild Pokemon stand on in its wild battle (the
  // metatile of the field's wild start cell, drawn from that ROM map: tall grass on a route, the cave floor in Mt. Moon) at half size, in a 1-px frame
  // of the ROM window's line colour; the WILD POKeMON boxes show the table's Pokemon (ROM icons) and their levels.
  const wildMarks = new Map();
  function wildMark(f, v, i, box) {
    const k = ZID + '#' + i;
    let t = wildMarks.get(k);
    if (t === undefined) {
      t = null;
      try {
        const nd = regionOfView(v).nodes[i], fd = nd && nd.field, m = fd ? world.map(fd.map.group, fd.map.num) : null;
        if (m && fd.foe) {
          const full = world.renderMap(m), o = new Uint8Array(8 * 8 * 4), x0 = fd.foe[0] * 16, y0 = fd.foe[1] * 16;
          for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
            const a = ((y0 + y * 2) * full.width + x0 + x * 2) * 4, b = (y * 8 + x) * 4, ov = full.over[a + 3] ? full.over : full.under;
            o[b] = ov[a]; o[b + 1] = ov[a + 1]; o[b + 2] = ov[a + 2]; o[b + 3] = 255;
          }
          t = { width: 8, height: 8, rgba: o };
        }
      } catch (_e) { t = null; }
      wildMarks.set(k, t);
    }
    if (!t) return;
    const x = Math.round(box.x + box.w / 2 - 4), y = Math.round(box.y + box.h / 2 - 4);   // on the node's own box (a route's road)
    f.rect(x - 1, y - 1, 10, 10, (ui.COL || ui0.COL).line);
    f.blit(8, 8, t.rgba, x, y);
  }
  /** a WILD POKeMON box: its label (red) and the levels, the ROM icons of the table's Pokemon, then (the menu's) the hint */
  function wildBox(f, W, tick) {
    ui.drawWindow(f, W.x, W.y, W.w, W.h);
    const room = W.w - h.width('small', W.levels) - 6, lf = h.fitFont(W.label, room, ['small', 'smallNarrow']);
    h.text(f, lf, h.fitText(lf, W.label, room), W.x + 1, W.y - 2, TEXT.red);
    h.textRight(f, 'small', W.levels, W.x + W.w - 1, W.y - 2);
    const per = Math.max(1, Math.floor(W.w / 24)), rows = W.rows || 1;
    W.mons.slice(0, per * rows).forEach((sp, j) => {
      const x = W.x + (j % per) * 24 - 4, top = W.y + 10 + Math.floor(j / per) * 22;
      ui.drawIcon(f, sp, x, top, { bob: ((tick >> 4) + j) & 1, clip: [top, top + 22], centerIn: [top, top + 22] });
    });
    if (W.hint) { const hf = h.fitFont(W.hint, W.w - 2, ['small', 'smallNarrow']); h.text(f, hf, h.fitText(hf, W.hint, W.w - 2), W.x + 1, W.y + W.h - 13); }
  }
  // [teach] end
  const centerPics = new Map();
  function centerRoom(f, c) {
    const k = ZID + '#' + c.group + '.' + c.num;
    let pic = centerPics.get(k);
    if (!pic) {
      const m = world.map(c.group, c.num);
      const x0 = Math.floor((m.width * 16 - SCREEN_W) / 2), y0 = -24;           // the room under the header, the counter and the nurse in view
      const vw = world.renderView(m, x0, y0, SCREEN_W, SCREEN_H), g = new Frame();
      g.rgba.set(vw.under);
      for (const sp of world.mapSprites(m).filter((x) => x.sprite).sort((a, b) => a.py - b.py)) blitSprite(g, sp.sprite, sp.px - x0, sp.py - y0);
      g.blit(SCREEN_W, SCREEN_H, vw.over, 0, 0);
      pic = g.rgba; centerPics.set(k, pic);
    }
    f.rgba.set(pic);
  }
  /** THE SUMMARY (F21), HGSS's pages in the ROM's windows. INFO: the front sprite, name, level; TYPE (the ROM badges), ITEM (the ROM icon and name),
   *  ABILITY (the ROM name and its ROM short description), NATURE, EXP. POINTS and to NEXT LV.; the stats under the ROM's stat words. MOVES: one move
   *  per row (the ROM type badge and category icon, name, PP, power, accuracy) and the ROM description of the move under the cursor below. */
  function memberCard(f, v) {
    const m = v.member, L = m.labels;
    bg(f, 0);
    header(f, v.header, 4, 48);
    if (v.tab) h.chip(f, v.tab, v.tab.label, false);
    if (v.page === 1) {
      const top = 26, P = 18;
      ui.drawWindow(f, 6, top, 228, 14 + m.moves.length * P);
      h.text(f, 'smallNarrow', '{PP}', 132, top - 2); h.textRight(f, 'smallNarrow', L.pow, 194, top - 2); h.textRight(f, 'smallNarrow', L.acc, 229, top - 2);
      m.moves.forEach((mv, i) => {
        const y = top + 14 + i * P;
        if (i === v.mv) h.text(f, 'normal', '{CURSOR}', 7, y);
        if (art) { const b = art.typeBadge(mv.type); f.blit(b.width, b.height, b.rgba, 16, y + 1); const ci = art.categoryIcon(mv.cat); f.blit(ci.width, ci.height, ci.rgba, 48, y + 1); }
        const nf = h.fitFont(mv.name, 62, ['small', 'smallNarrow']);
        h.text(f, nf, h.fitText(nf, mv.name, 62), 66, y - 1, i === v.swapMv ? TEXT.red : TEXT.dark);   // [party] the move picked up to be moved
        h.textRight(f, 'smallNarrow', mv.pp + '/' + mv.maxPp, 158, y - 1);
        h.textRight(f, 'smallNarrow', mv.power > 1 ? String(mv.power) : L.none, 194, y - 1);
        h.textRight(f, 'smallNarrow', mv.acc > 0 ? String(mv.acc) : L.none, 229, y - 1);
      });
      if (v.msg && v.msg.length) h.drawMessage(f, v.msg);
      return;
    }
    ui.drawWindow(f, 8, 28, 64, 64);
    let sp = null; try { sp = ui.sprite(m.species, 'foe', { frame: (v.tick >> 5) & 1 }); } catch (_e) { sp = null; }
    if (sp) f.blit(64, 64, sp.rgba, 8, 28 + sp.yOffset - sp.elevation);
    ui.drawWindow(f, 8, 96, 64, 22);
    h.text(f, h.fitFont(m.name, 62), h.fitText(h.fitFont(m.name, 62), m.name, 62), 9, 93);
    h.text(f, 'small', '{LV}' + m.level, 9, 105);
    h.textRight(f, 'smallNarrow', m.hpLabel + ' ' + m.hp + '/' + m.maxHp, 71, 105);
    if (m.st) { const ic = stIcon(m.st); if (ic) f.blit(ic.w, ic.h, ic.rgba, 10, 82); }   // [t5-fix] a carried status: the ROM icon in the picture's corner
    // the facts: label | value, 12 px a row
    const X = 80, VX = 138, RW = 232 - VX;
    ui.drawWindow(f, X, 28, 152, 88);
    const row = (i, label, draw) => { const y = 26 + i * 12; h.text(f, 'smallNarrow', label, X + 1, y); draw(y); };
    row(0, L.type, (y) => { if (art) m.types.forEach((t, k) => { const b = art.typeBadge(t); f.blit(b.width, b.height, b.rgba, VX + k * 33, y + 1); }); });
    row(1.5, L.item, (y) => {
      if (m.held) { const ic = items ? items.mini(m.held.id) : null; if (ic) f.blit(ic.width, ic.height, ic.rgba, VX, y + 3); const nf = h.fitFont(m.held.name, RW - 16, ['small', 'smallNarrow']); h.text(f, nf, h.fitText(nf, m.held.name, RW - 16), VX + 16, y); }
      else h.text(f, 'small', L.none, VX, y, ui.COL.line);
    });
    row(2.5, L.ability, (y) => { const an = m.ability ? m.ability.name : L.none, af = h.fitFont(an, RW, ['small', 'smallNarrow']); h.text(f, af, h.fitText(af, an, RW), VX, y); });
    if (m.ability && m.ability.desc) { const df = h.fitFont(m.ability.desc, 148, ['smallNarrow']); h.text(f, df, h.fitText(df, m.ability.desc, 148), X + 2, 26 + 3.5 * 12); }
    row(4.5, L.nature, (y) => { h.text(f, 'small', m.nature || L.none, VX, y); });
    row(5.5, L.exp, (y) => { h.textRight(f, 'small', String(m.exp), 229, y); });
    row(6.5, L.next, (y) => { h.textRight(f, 'small', String(m.toNext), 229, y); });
    // the stats, two rows of three, under the ROM's stat words
    ui.drawWindow(f, 6, 124, 228, 28);
    m.stats.forEach((st, i) => {
      const x = 8 + (i % 3) * 76, y = 121 + ((i / 3) | 0) * 13;
      const lf = h.fitFont(st.label, 50, ['small', 'smallNarrow']);
      h.text(f, lf, h.fitText(lf, st.label, 50), x, y);
      h.textRight(f, 'small', String(st.value), x + 70, y);
    });
    if (v.chip) h.chip(f, v.chip, v.chip.label, true);
  }

  function profile(f, v) {
    bg(f, 0);
    header(f, v.header, 8, 80);
    const d = v.draft;
    ui.drawWindow(f, 8, 26, 64, 64);
    const fr = front(d.front);
    if (fr) f.blit(fr.width, fr.height, fr.rgba, 8, 26);
    if (Number.isInteger(d.gfx)) { const w = walker(0, 'down', [1, 0, 2, 0][(v.tick >> 4) & 3], { gfx: d.gfx, paint: d.paint, hair: d.hair }); blitSprite(f, w, 86 - (w.width >> 1), 92 - w.height); }
    ui.drawWindow(f, 8, 96, 80, 14);
    const nm = d.name || '';
    if (nm) { const nf = h.fitFont(nm, 78); h.text(f, nf, h.fitText(nf, nm, 78), 9, 95); }
    ui.drawWindow(f, 8, 116, 80, 38);
    v.stats.forEach((s, i) => h.text(f, h.fitFont(s, 78, ['smallNarrow']), s, 9, 113 + i * 12));
    const g = v.menu;
    ui.drawWindow(f, g.x, g.y, g.w, g.rows.length * g.pitch);
    g.rows.forEach((r, i) => {
      const y = g.y + i * g.pitch + 1;
      h.text(f, h.fitFont(r.label, 56), r.label, g.x + 12, y);
      if (r.value) {
        const vx = g.x + 62, vw = g.w - 64, vf = h.fitFont(r.value, vw - (r.arrows ? 16 : 0));
        if (r.arrows && i === g.cursor) { h.text(f, 'normal', '{LEFT}', vx, y); h.textRight(f, 'normal', '{RIGHT}', g.x + g.w - 1, y); }
        h.textCentre(f, vf, h.fitText(vf, r.value, vw - (r.arrows ? 16 : 0)), vx + vw / 2, y);
      }
      if (i === g.cursor) h.text(f, 'normal', '{CURSOR}', g.x + 2, y);
    });
    if (v.msg) h.drawMessage(f, v.msg);
  }
  /* (card) THE TRAINER CARD (card.js, RULES.md "The trainer card"): the card window, the player's name and lines, the trainer's front picture (or
   * the walker when no front was chosen), and the zone's eight Gym badges in its ROM pictures. A badge not yet earned is its picture's outline,
   * dimmed (a site choice: the games leave the slot empty). */
  const badgeCache = new Map();
  function badgePics(z) {
    if (badgeCache.has(z)) return badgeCache.get(z);
    let b = null; try { b = badgeArt ? badgeArt(z) : null; } catch (_e) { b = null; }
    badgeCache.set(z, b); return b;
  }
  function ghost(s) {
    const o = new Uint8Array(s.rgba.length);
    for (let i = 0; i < o.length; i += 4) if (s.rgba[i + 3]) { o[i] = o[i + 1] = o[i + 2] = 96; o[i + 3] = 96; }
    return { width: s.width, height: s.height, rgba: o };
  }
  const ghosts = new WeakMap();
  function drawCard(f, v) {
    const d = v.tcard, G = d.geom;
    bg(f, 0);
    ui.drawWindow(f, G.card.x, G.card.y, G.card.w, G.card.h);
    const tf = h.fitFont(d.title, 120); h.text(f, tf, d.title, G.head.x, G.head.y + 4);
    if (d.name) { const nf = h.fitFont(d.name, 80); h.textRight(f, nf, h.fitText(nf, d.name, 80), G.card.x + G.card.w - 4, G.head.y + 4); }
    d.rows.forEach((r, i) => { const rf = h.fitFont(r, G.rows.w, ['normal', 'small', 'smallNarrow']); h.text(f, rf, r, G.rows.x, G.rows.y + i * G.rows.pitch); });   // (the money's $ is the ROM font's own sign: never through fitText)
    const fr = front(d.front);
    if (fr) f.blit(fr.width, fr.height, fr.rgba, G.pic.x, G.pic.y);
    else if (d.look) { const w = walker(0, 'down', [1, 0, 2, 0][((v.tick | 0) >> 4) & 3], d.look); blitSprite(f, w, G.pic.x + 32 - (w.width >> 1), G.pic.y + 48 - w.height); }
    h.text(f, 'small', d.badgeLine, G.badges.label.x, G.badges.label.y);
    const pics = badgePics(v.region);
    d.badges.forEach((b) => {
      const s = pics && pics[b.i];
      if (!s) return;
      let g = s; if (!b.on) { g = ghosts.get(s); if (!g) { g = ghost(s); ghosts.set(s, g); } }
      f.blit(g.width, g.height, g.rgba, b.x, b.y);
    });
    h.textRight(f, 'smallNarrow', d.keys, G.card.x + G.card.w - 4, G.card.y + G.card.h - 14);
  }
  function battleIntro(f, it) {
    const fr = front(it.front);
    ui.drawWindow(f, 6, 34, 64, 64);
    if (fr) f.blit(fr.width, fr.height, fr.rgba, 6, 34);
    if (it.name) { ui.drawWindow(f, 6, 106, 64, 14); const nf = h.fitFont(it.name, 62); h.textCentre(f, nf, h.fitText(nf, it.name, 62), 38, 105); }
  }

  /* [ow-wild] THE WILD BATTLE'S START on the overworld. blink: the ROM's intro (battle_transition.c CreateIntroTask(0, 0, 2, 2, 2): the palettes
   * blended toward RGB(11,11,11) two steps a frame to 16 and back, twice). wipe: the transition GetWildBattleTransition picks (pokefirered
   * battle_setup.c: a cave CLOCKWISE_WIPE / GRID_SQUARES, elsewhere SLICE / WHITE_BARS_FADE, the first when the wild Pokemon is under your lead's
   * level), drawn here after the ROM's names (its own code draws them: these are the site's renditions). appear: the ROM front picture slides in
   * on black, its cry plays (story_mode.js), the ROM's line in the message box. */
  const GRAY = (11 << 3) | (11 >> 2);
  function wildIntro(f, w, tick) {
    const px = f.rgba;
    if (w.phase === 'blink') {
      const k = w.t % 16, b = k < 8 ? (k + 1) * 2 : Math.max(0, 16 - (k - 7) * 2);
      for (let i = 0; i < px.length; i += 4) for (let q = 0; q < 3; q++) px[i + q] = px[i + q] + (((GRAY - px[i + q]) * b) >> 4);
      return;
    }
    if (w.phase === 'wipe') {
      const p = Math.min(1, (w.t + 1) / 40), W = 240, H = 160, src = Uint8Array.from(px);
      const black = (x, y) => { const i = (y * W + x) * 4; px[i] = 0; px[i + 1] = 0; px[i + 2] = 0; };
      if (w.fx === 'slice') {                                     // every other line slides left, the others right; black is left behind
        const d = Math.round(p * p * W * 1.1);
        for (let y = 0; y < H; y++) { const s = (y & 1) ? d : -d; for (let x = 0; x < W; x++) { const sx = x - s, o = (y * W + x) * 4; if (sx < 0 || sx >= W) { px[o] = 0; px[o + 1] = 0; px[o + 2] = 0; } else { const si = (y * W + sx) * 4; px[o] = src[si]; px[o + 1] = src[si + 1]; px[o + 2] = src[si + 2]; } } }
      } else if (w.fx === 'bars') {                               // bands of the picture flash white one after another, then all fade to black
        for (let y = 0; y < H; y++) { const band = (y >> 4), on = p * 14 - band * 0.6, wv = Math.max(0, Math.min(1, on)), fade = Math.max(0, Math.min(1, p * 2 - 1));
          for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; for (let q = 0; q < 3; q++) px[o + q] = Math.round((px[o + q] + (255 - px[o + q]) * wv) * (1 - fade)); } }
      } else if (w.fx === 'clock') {                              // a hand sweeps clockwise from twelve o'clock round the centre, black behind it
        const a = p * Math.PI * 2;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let ang = Math.atan2(x - W / 2, -(y - H / 2)); if (ang < 0) ang += Math.PI * 2; if (ang <= a) black(x, y); }
      } else {                                                     // grid: 16x16 squares go black, one after another, in a fixed order
        const n = Math.floor(p * 150);
        for (let k = 0; k < n; k++) { const cell = (k * 37) % 150, cx = (cell % 15) * 16, cy = ((cell / 15) | 0) * 16; for (let y = cy; y < cy + 16; y++) for (let x = cx; x < cx + 16; x++) black(x, y); }
      }
      return;
    }
    // appear
    f.rect(0, 0, 240, 160, [0, 0, 0]);
    const fr = front64(w.species, 0);
    if (fr) { const x = Math.round(88 + Math.max(0, 1 - w.t / 16) * 152); f.blit(64, 64, fr.rgba, x, 28 + fr.yOffset - fr.elevation); }
    if (w.t >= 16) h.drawMessage(f, w.lines || [w.line], { more: !!w.ready, tick: w.t | 0 });   // (integration) the arrow on the intro's own clock: the page's campaign tick also counted the title
  }
  /* ---- [credits] THE END CREDITS (credits.js; RULES.md "The end credits"): black, the ROM font and windows, the party's own Pokemon ---- */
  /** (fame) one Hall of Fame record: its ROM number, the chosen Pokemon's front picture, its name and level, the party's icons (the credits' look) */
  function fame(f, V, tick) {
    f.rect(0, 0, 240, 160, [0, 0, 0]);
    const G = V.geom;
    h.textCentre(f, h.fitFont(V.head, 224), h.fitText(h.fitFont(V.head, 224), V.head, 224), 120, G.head.y, TEXT.orange, [40, 40, 40]);
    const fr = front64(V.mon.species, 0);
    if (fr) f.blit(64, 64, fr.rgba, G.pic.x, G.pic.y + fr.yOffset - fr.elevation);
    const I = G.info, nf = h.fitFont(V.mon.name, 100);
    ui.drawWindow(f, I.x, I.y, I.w, I.h);
    h.text(f, nf, h.fitText(nf, V.mon.name, 100), I.x + 8, I.y + 1);
    h.textRight(f, 'normal', V.mon.lv, I.x + I.w - 8, I.y + 1);
    h.textRight(f, 'small', (V.i + 1) + '/' + V.n, I.x + I.w - 8, I.y + 17);
    if (V.recs > 1) h.text(f, 'small', (V.rec + 1) + '/' + V.recs, I.x + 8, I.y + 17);
    V.icons.forEach((m) => ui.drawIcon(f, m.species, m.x, G.icons.y, { bob: m.on ? (tick >> 4) & 1 : 0 }));
  }
  function credits(f, C) {
    f.rect(0, 0, 240, 160, [0, 0, 0]);
    const dim = (c, l) => (Array.isArray(c) ? c.map((x) => Math.round((x * l) / 16)) : c);
    const white = TEXT.white, title = TEXT.orange, shade = [40, 40, 40];
    const line = (s, y, col, l = 16, font = null) => { if (!s) return; const fo = font || h.fitFont(s, 224); h.textCentre(f, fo, h.fitText(fo, s, 224), 120, y, dim(col, l), dim(shade, l)); };
    if (C.phase === 'fame') {
      line(C.words.fame, 6, title);
      const m = C.mons[C.i]; if (!m) return;
      const fr = front64(m.species, 0), x = Math.round(88 + Math.max(0, 1 - C.t / 24) * 152);
      if (fr) f.blit(64, 64, fr.rgba, x, 30 + fr.yOffset - fr.elevation);
      if (C.t >= 24) {
        ui.drawWindow(f, 40, 112, 160, 32);
        h.text(f, h.fitFont(m.name, 100), h.fitText(h.fitFont(m.name, 100), m.name, 100), 48, 113);
        h.textRight(f, 'normal', C.words.lv + ' ' + m.level, 192, 113);
        h.textRight(f, 'small', (C.i + 1) + '/' + C.mons.length, 192, 129);
      }
      return;
    }
    if (C.phase === 'party') {
      line(C.words.fame, 6, title);
      const n = C.mons.length, gap = 36, x0 = 120 - (n * gap) / 2 + 2;
      C.mons.forEach((m, i) => ui.drawIcon(f, m.species, x0 + i * gap, 52, { bob: ((C.t >> 4) + i) & 1 }));
      if (C.player) { ui.drawWindow(f, 56, 112, 128, 16); h.textCentre(f, h.fitFont(C.player, 120), C.player, 120, 113); }
      return;
    }
    if (C.phase === 'roll') {
      C.lines.forEach((ln, i) => line(ln.text, 14 + i * 20, ln.title ? title : white, C.light));
      if (C.walker) { const p = C.t / 210, x = Math.round(-32 + p * 272); ui.drawIcon(f, C.walker, x, 120, { bob: (C.t >> 3) & 1, clip: [116, 156] }); }
      return;
    }
    line(C.words.end, 60, white, Math.min(16, Math.round(C.t / 4)));
    const n = C.mons.length, gap = 30, x0 = 120 - (n * gap) / 2;
    if (C.t >= 64) C.mons.forEach((m, i) => ui.drawIcon(f, m.species, x0 + i * gap, 96, { bob: ((C.t >> 4) + i) & 1 }));
  }
  /* ---- (slots) THE SLOT MACHINE (slots.js; RULES.md "The slot machines"): the ROM's reel symbols on three reels, the lines a bet lights, the
   * COINS in the case, the ROM's controls bar; the payouts page (the ROM's payout table by its symbols); "Quit playing?"; the empty case ---- */
  const SLOT = Object.freeze({ x: [64, 104, 144], y: 16, w: 32, row: 32 });
  function slotIcon(f, ic, x, y, y0, y1, scale = 1) {
    if (!ic) return;
    for (let yy = 0; yy < ic.height / scale; yy++) {
      const Y = y + yy; if (Y < y0 || Y >= y1 || Y < 0 || Y >= f.height) continue;
      for (let xx = 0; xx < ic.width / scale; xx++) {
        const X = x + xx, s = ((yy * scale) * ic.width + xx * scale) * 4; if (X < 0 || X >= f.width || !ic.rgba[s + 3]) continue;
        const o = (Y * f.width + X) * 4; f.rgba[o] = ic.rgba[s]; f.rgba[o + 1] = ic.rgba[s + 1]; f.rgba[o + 2] = ic.rgba[s + 2]; f.rgba[o + 3] = 255;
      }
    }
  }
  function slotLine(f, x0, y0, x1, y1, c, th = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
    for (let i = 0; i <= n; i++) f.rect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), th, th, c);
  }
  /** the ROM's button pictures (F8 nn): drawn as the pad's own shapes (the arrows) and caps with the button's letter (A, B) */
  function slotKey(f, key, x, y, W) {
    const ink = [56, 56, 56], cap = [96, 96, 112], white = [248, 248, 248];
    const tri = (cx, cy, dx, dy) => { for (let i = 0; i < 4; i++) { if (dx) f.rect(cx + dx * i, cy - (3 - i), 1, 2 * (3 - i) + 1, ink); else f.rect(cx - (3 - i), cy + dy * i, 2 * (3 - i) + 1, 1, ink); } };
    if (key === 0x0b) { tri(x + 3, y + 7, -1, 0); tri(x + 9, y + 7, 1, 0); return 14; }      // DPAD_LEFTRIGHT
    if (key === 0x07) { tri(x + 4, y + 5, 0, 1); return 10; }                                  // DPAD_DOWN
    if (key === 0x06) { tri(x + 4, y + 8, 0, -1); return 10; }                                 // (gear) DPAD_UP
    if (key === 0x08) { tri(x + 3, y + 7, -1, 0); return 10; }                                 // (gear) DPAD_LEFT
    if (key === 0x09) { tri(x + 5, y + 7, 1, 0); return 10; }                                  // (gear) DPAD_RIGHT
    if (key === 0x00 || key === 0x01) {                                                        // A_BUTTON, B_BUTTON
      f.rect(x + 1, y + 2, 10, 11, cap); f.rect(x, y + 3, 12, 9, cap);
      h.textCentre(f, 'small', key ? W.b : W.a, x + 6, y + 1, white, cap);
      return 14;
    }
    return 0;
  }
  function slots(f, G, zone, tick) {
    let icons = null; try { icons = slotArt ? slotArt(zone) : null; } catch (_e) { icons = null; }
    f.rect(0, 0, 240, 160, [24, 40, 72]);
    const W = G.words, white = [248, 248, 248], gold = [248, 216, 64], red = [232, 64, 48];
    if (G.phase === 'combos') {                                                       // the payouts: each win by its symbols, the coins it pays
      ui.drawWindow(f, 8, 8, 224, 144);
      const rows = [[[0, 0, 0], 6], [[1, 1, 1], 5], [[2, 2, 2], 4], [[3, 3, 3], 4], [[5, 5, 5], 3], [[6, 6, 6], 3], [[4, 4], 2], [[4], 1]];
      rows.forEach(([sy, o], i) => {
        const y = 12 + (i % 4) * 34, x = 16 + Math.floor(i / 4) * 112;
        sy.forEach((k, j) => slotIcon(f, icons && icons[k], x + j * 18, y + 8, 0, 160, 2));
        h.textRight(f, 'normal', String(G.payouts[o]), x + 100, y + 9);
      });
      return;
    }
    // the reels: three strips of the ROM's symbols, the one under each stop moving down while it spins
    f.rect(SLOT.x[0] - 8, SLOT.y - 4, SLOT.x[2] + SLOT.w - SLOT.x[0] + 16, 3 * SLOT.row + 8, [56, 56, 56]);
    const y0 = SLOT.y, y1 = SLOT.y + 3 * SLOT.row;
    for (let r = 0; r < 3; r++) {
      const x = SLOT.x[r];
      f.rect(x, y0, SLOT.w, 3 * SLOT.row, white);
      const n = G.reels[r].length, at = (k) => G.reels[r][(((G.pos[r] + 1 + k) % n) + n) % n];
      for (let k = -1; k < 3; k++) slotIcon(f, icons && icons[at(k)], x, y0 + k * SLOT.row + G.off[r], y0, y1);
    }
    // the lines the bet lights (a winning one flashes)
    const centre = (c) => [SLOT.x[Math.floor(c / 3)] + SLOT.w / 2, y0 + (c % 3) * SLOT.row + SLOT.row / 2];
    G.lines.forEach((l, i) => {
      const won = G.win && G.win.lines.includes(i), lit = won || (G.bet >= l.bet && G.phase !== 'pay' && G.phase !== 'lose');
      if (!lit || (won && (tick >> 3) & 1)) return;
      const a = centre(l.cells[0]), b = centre(l.cells[2]);
      slotLine(f, a[0] - 20, a[1] + Math.sign(a[1] - b[1]) * 10, b[0] + 20, b[1] + Math.sign(b[1] - a[1]) * 10, won ? red : gold, won ? 2 : 1);
    });
    // the case and the bet
    ui.drawWindow(f, 8, 120, 224, 32);
    h.text(f, 'normal', String(G.coins) + ' ' + W.coins, 16, 121);
    for (let i = 0; i < G.max; i++) { const on = i < G.bet; f.rect(196 + i * 10, 125, 8, 8, on ? gold : [120, 120, 120]); }
    // the ROM's controls bar
    let x = 16; for (const p of G.help) { if (p.key >= 0) x += slotKey(f, p.key, x, 135, W); if (p.text) { h.text(f, 'small', p.text, x, 136); x += h.width('small', p.text) + 6; } }
    if (G.phase === 'quit') {
      h.drawMessage(f, [W.quit]);
      ui.drawWindow(f, 176, 72, 56, 32);
      [W.yes, W.no].forEach((t, i) => { h.text(f, 'normal', t, 190, 72 + i * 16); if (i === G.cur) h.text(f, 'normal', '{CURSOR}', 180, 72 + i * 16); });
    }
    if (G.phase === 'broke') h.drawMessage(f, String(W.broke).split('\n'));
  }
  /* ---- (slots-emer) SOULGOLD'S GOLDENROD MACHINES (slots_emer.js; RULES.md "The slot machines"): the ROM's seven symbols on three reels of
   *  24-pixel rows, the five lines a bet lights (a winning one flashes), the POWER bolts, the case; the Reel Time window (its six numbers turn and
   *  land, or the machine shakes and smokes); SELECT's pays (the ROM's payout table by its symbols) and the ROM's REEL TIME page ---- */
  const SE = Object.freeze({ x: [60, 104, 148], y: 22, row: 24 });
  function slotsEmer(f, G, zone, tick) {
    let icons = null; try { icons = slotArt ? slotArt(zone) : null; } catch (_e) { icons = null; }
    f.rect(0, 0, 240, 160, [40, 24, 72]);
    const W = G.words, white = [248, 248, 248], gold = [248, 216, 64], red = [232, 64, 48], dark = [56, 56, 56], S = G.sym;
    if (G.phase === 'info') {
      ui.drawWindow(f, 8, 8, 224, 144);
      if (G.page === 1) { String(W.info).split('\n').forEach((t, i) => h.text(f, 'normal', t, 16, 12 + i * 16)); return; }
      const M = { CHERRY: 0, TOPBOT: 1, LOTAD: 3, AZURILL: 4, POWER: 5, MIXED: 6, RED: 7, BLUE: 8, REPLAY: 2 };
      const rows = [[[S.RED, S.RED, S.RED], M.RED], [[S.BLUE, S.BLUE, S.BLUE], M.BLUE], [[S.RED, S.RED, S.BLUE], M.MIXED], [[S.AZURILL, S.AZURILL, S.AZURILL], M.AZURILL],
        [[S.LOTAD, S.LOTAD, S.LOTAD], M.LOTAD], [[S.POWER, S.POWER, S.POWER], M.POWER], [[S.CHERRY], M.TOPBOT], [[S.REPLAY, S.REPLAY, S.REPLAY], M.REPLAY]];
      rows.forEach(([sy, m], i) => {
        const y = 14 + (i % 4) * 34, x = 16 + Math.floor(i / 4) * 112;
        sy.forEach((k, j) => slotIcon(f, icons && icons[k], x + j * 18, y + 8, 0, 160, 2));
        const pay = m === M.TOPBOT ? G.payouts[M.CHERRY] + '/' + G.payouts[M.TOPBOT] : String(G.payouts[m]);
        h.textRight(f, 'normal', pay, x + 100, y + 9);
      });
      return;
    }
    // the bolts (16 at most) down the left, the Reel Time spins left over them
    for (let i = 0; i < G.maxBolts; i++) f.rect(16, 116 - i * 6, 20, 4, i < G.bolts ? gold : [88, 72, 112]);
    if (G.rtLeft) h.textCentre(f, 'normal', String(G.rtLeft), 26, 4, gold);
    // the reels: the symbol under each stop slides down by the reel's pixels; a stopped reel shakes
    const y0 = SE.y, y1 = SE.y + 3 * SE.row;
    f.rect(SE.x[0] - 6, y0 - 4, SE.x[2] + 32 - SE.x[0] + 12, 3 * SE.row + 8, dark);
    for (let r = 0; r < 3; r++) {
      const x = SE.x[r], n = G.reels[r].length, pos = n - Math.floor(G.pix[r] / SE.row), off = G.pix[r] % SE.row;
      f.rect(x, y0, 32, 3 * SE.row, white);
      for (let k = 0; k <= 3; k++) slotIcon(f, icons && icons[G.reels[r][(((pos + k) % n) + n) % n]], x, y0 + (k - 1) * SE.row + off - 4 + (G.shake[r] | 0), y0, y1);
    }
    const centre = (r, row) => [SE.x[r] + 16, y0 + (row - 1) * SE.row + SE.row / 2];
    G.lines.forEach((l, i) => {
      const won = G.win && G.win.lines.includes(i), lit = won || (G.bet >= l.bet && G.phase !== 'lose');
      if (!lit || (won && (tick >> 3) & 1)) return;
      const a = centre(0, l.rows[0]), b = centre(2, l.rows[2]), dy = Math.sign(b[1] - a[1]);
      slotLine(f, a[0] - 22, a[1] - dy * 12, b[0] + 22, b[1] + dy * 12, won ? red : gold, won ? 2 : 1);
    });
    // the case: the coins, the bet's three lights, a win's coins still to come
    ui.drawWindow(f, 8, 120, 224, 32);
    h.text(f, 'normal', String(G.coins) + ' ' + W.coins, 16, 128);
    if (G.owed > 0) h.textRight(f, 'normal', '+' + G.owed, 180, 128, gold);
    for (let i = 0; i < G.max; i++) f.rect(196 + i * 10, 131, 8, 8, i < G.bet ? gold : [120, 120, 120]);
    // the Reel Time window over the reels
    if (G.rt) slotsReelTimePlain(f, G, tick);
    if (G.phase === 'quit') {
      h.drawMessage(f, [W.quit]);
      ui.drawWindow(f, 176, 72, 56, 32);
      [W.yes, W.no].forEach((t, i) => { h.text(f, 'normal', t, 190, 72 + i * 16); if (i === G.cur) h.text(f, 'normal', '{CURSOR}', 180, 72 + i * 16); });
    }
    if (G.phase === 'need3') h.drawMessage(f, String(W.need3).split('\n'));
    if (G.phase === 'max') h.drawMessage(f, String(W.max).split('\n'));
    if (G.phase === 'broke') h.drawMessage(f, String(W.broke).split('\n'));
  }
  /** the Reel Time window drawn plainly (its own pictures are not drawn yet) */
  function slotsReelTimePlain(f, G, tick) {
    const R = G.rt, W = G.words, white = [248, 248, 248], red = [232, 64, 48], dark = [56, 56, 56];
    {
      const q = R.quake | 0, wx = 72 + q, wy = 30;
      ui.drawWindow(f, wx, wy, 96, 56);
      h.textCentre(f, 'small', String(W.info).split('\n')[0], wx + 48, wy + 2);
      if (R.ph === 'smoke' || R.ph === 'shut') {
        for (let i = 0; i < 5; i++) { const rr = 4 + ((R.t + i * 7) % 12); f.rect(wx + 20 + i * 12 - rr / 2, wy + 40 - rr - (R.t >> 2), rr, rr, [136, 136, 136]); }
      } else {
        const off = R.pix % 20, nx = wx + 62;
        f.rect(nx, wy + 16, 24, 36, white);
        R.nums.forEach((nmb, k) => { const y = wy + 16 + (k - 1) * 20 + off - 2; if (y >= wy + 12 && y < wy + 50) h.textCentre(f, 'normal', String(nmb), nx + 12, y, k === 2 && R.draw >= 0 && !off ? red : dark); });
        f.rect(nx - 2, wy + 24, 2, 20, red); f.rect(nx + 24, wy + 24, 2, 20, red);
        ui.drawIcon(f, 25, wx + 20, wy + 24, { bob: (tick >> 3) & 1 });
      }
    }
  }
  /* ---- (slots-emer) THE MACHINE IN ITS OWN PICTURES (slots_emer_show.js; RULES.md "Goldenrod's slot machines"): the layers as the ROM sets
   *  them up (SlotMachineSetup: BG2 the machine at priority 2, BG3 the reels' shading at priority 1 blended 9/16 over the reels, the sprites at
   *  their priorities: the panel, the reels' white and the symbols at 3 under the machine, the coin digits and a POWER bolt at 2), the palettes
   *  the show changes (the bet lines lit and flashing, the top lights, the POKé BALL's shine), the window that hides the panel's sprites, the
   *  mosaic, the fades; the Reel Time window over it all ---- */
  const SE_OVERLAY = [0x2051, 0x2851, 0x2061, 0x2861, 0x20be, 0x28be, 0x20bf];   // sReelOverlay_Tilemap (SlotMachineSetup_InitTilemaps)
  function slotsEmerRom(f, G, tick, A) {
    const V = G.show, W = G.words, N = 240 * 160;
    const buf = new Uint8Array(N * 3), obj = new Uint8Array(N);          // 5-bit colours; 1 where the top layer so far is a sprite
    // the palettes as the show has them (unfaded), then the line flashes (MultiplyPaletteRGBComponents)
    const bg = A.bgPal.map((c) => c.slice());
    if (V.lightPal >= 0) for (let i = 0; i < 16; i++) bg[16 + i] = A.lightPals[V.lightPal][i];
    V.lit.forEach((on, i) => { const o = G.lineOffs[i]; bg[o] = on ? A.litPals[i] : A.bgPal[74 + i]; });
    V.flash.forEach((k, i) => { if (!k) return; const o = G.lineOffs[i], c = bg[o]; bg[o] = c.map((v) => v - ((v * k) >> 4)); });
    const sp = (tag) => A.sprPal[tag], digPal = V.shine >= 0 ? A.shinePals[V.shine] : sp(6);
    const put = (X, Y, c, isObj) => { const o = Y * 240 + X; buf[3 * o] = c[0]; buf[3 * o + 1] = c[1]; buf[3 * o + 2] = c[2]; obj[o] = isObj ? 1 : 0; };
    // the backdrop
    for (let o = 0; o < N; o++) { buf[3 * o] = bg[0][0]; buf[3 * o + 1] = bg[0][1]; buf[3 * o + 2] = bg[0][2]; }
    // a 4bpp tile row by row; `fn(X, Y, index)`
    const tileAt = (data, t, x, y) => { const b = data[t * 32 + y * 4 + (x >> 1)]; return x & 1 ? b >> 4 : b & 15; };
    const winHides = (X, Y) => !V.win.obj && X >= V.win.l && X < V.win.r && Y >= V.win.t && Y < V.win.b;
    /** a sprite (1D tiles): w x h from `tile` of `data`, top-left (x0, y0), flips, mosaic */
    const sprite = (data, pal, tile, w, h, x0, y0, hf = false, vf = false, mos = 0) => {
      const tw = w >> 3;
      for (let y = 0; y < h; y++) {
        const Y = y0 + y; if (Y < 0 || Y >= 160) continue;
        for (let x = 0; x < w; x++) {
          const X = x0 + x; if (X < 0 || X >= 240 || winHides(X, Y)) continue;
          let sx = x, sy = y; if (mos) { sx -= sx % (mos + 1); sy -= sy % (mos + 1); }
          if (hf) sx = w - 1 - sx; if (vf) sy = h - 1 - sy;
          const v = tileAt(data, tile + (sy >> 3) * tw + (sx >> 3), sx & 7, sy & 7); if (!v) continue;
          put(X, Y, pal[v], true);
        }
      }
    };
    /** a BG (32 x 20 entries of the machine's tiles); `blend` for BG3 (9/16 over a sprite under it) */
    const layer = (map, blend) => {
      for (let ty = 0; ty < 20; ty++) for (let tx = 0; tx < 30; tx++) {
        const e = map[ty * 32 + tx]; if (e === undefined) continue;
        const t = e & 0x3ff, p = e >> 12;
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          const v = tileAt(A.tiles, t, e & 0x400 ? 7 - x : x, e & 0x800 ? 7 - y : y); if (!v) continue;
          const X = tx * 8 + x, Y = ty * 8 + y, o = Y * 240 + X, c = bg[p * 16 + v];
          if (blend && obj[o]) put(X, Y, [0, 1, 2].map((k) => Math.min(31, (c[k] * 9 + buf[3 * o + k] * 8) >> 4)), false);
          else put(X, Y, c, false);
        }
      }
    };
    // OBJ priority 3: the panel (its sprites' pieces), the reels' white, the symbols
    for (const s of V.spr) {
      const D = A.tmpl[s.tmpl]; if (!D || s.inv || !D.frames.length) continue;
      const data = D.frames[Math.min(s.img, D.frames.length - 1)], mos = s.mosaic ? V.mosaic : 0;
      const pieces = D.tables.length ? D.tables[Math.min(s.sub, D.tables.length - 1)] : null;
      if (!pieces) { const [w, h] = OAM_DIMS[D.shape][D.size]; sprite(data, digPal, 0, w, h, s.x - (w >> 1), s.y - (h >> 1), s.hf, s.vf, mos); continue; }
      for (const pc of pieces) {
        const [w, h] = OAM_DIMS[pc.shape][pc.size];
        const px = s.hf ? -(pc.x + w) : pc.x, py = s.vf ? -(pc.y + h) : pc.y;
        sprite(data, digPal, pc.tile, w, h, s.x + px, s.y + py, s.hf, s.vf, mos);
      }
    }
    for (let k = 0; k < 4; k++) sprite(A.reelBg, sp(0), 0, 64, 64, 24 + 64 * (k & 1), 8 + 64 * (k >> 1));
    for (const r of G.reelSprites) sprite(A.syms[r.sym], sp(0), 0, 32, 32, r.x - 16, r.y - 16);
    // BG2: the machine (or the info box), the POWER meter's cells, a stop button held down
    const map = (V.map === 'info' ? A.infoMap : A.menuMap).slice();
    if (V.map === 'menu') {
      if (V.meterOn) for (let i = 0; i < 16; i++) map[64 + 3 + i] = G.pikaTiles[i === 0 ? 1 : i === 15 ? 2 : 0][i < V.meter ? 0 : 1];
      V.btn.forEach((on, r) => { if (!on) return; const c = G.buttonOffs[r]; map[15 * 32 + c] = 0x62; map[15 * 32 + c + 1] = 0x63; map[16 * 32 + c] = 0x72; map[16 * 32 + c + 1] = 0x73; });
    }
    layer(map, false);
    // OBJ priority 2: CREDIT and PAYOUT's digits (8x16, the leading zeros too), the bolt spinning in
    for (let k = 3, m = 1000; k >= 0; k--, m /= 10) {                  // the ones made first: they lie on top
      sprite(A.nums[Math.floor((G.coins % (m * 10)) / m)], sp(4), 0, 8, 16, 203 - 7 * k - 4, 23 - 8);
      sprite(A.nums[Math.floor(((G.owed | 0) % (m * 10)) / m)], sp(4), 0, 8, 16, 235 - 7 * k - 4, 23 - 8);
    }
    if (V.bolt) {                                                       // an 8x8 sprite, double size, turned by its spin (rot: 256 a turn)
      const a = (V.bolt.rot * Math.PI) / 128, ca = Math.round(Math.cos(a) * 256), sa = Math.round(Math.sin(a) * 256), pal = sp(4);
      for (let dy = -8; dy < 8; dy++) for (let dx = -8; dx < 8; dx++) {
        const X = V.bolt.x + dx, Y = V.bolt.y + dy; if (X < 0 || Y < 0 || X >= 240 || Y >= 160 || winHides(X, Y)) continue;
        const tx = ((ca * dx - sa * dy) >> 8) + 4, ty = ((sa * dx + ca * dy) >> 8) + 4; if (tx < 0 || ty < 0 || tx > 7 || ty > 7) continue;
        const v = tileAt(A.bolt, 0, tx, ty); if (v) put(X, Y, pal[v], true);
      }
    }
    // BG3: the shading over the reels (three columns of four tiles, rows 5-13), blended over the symbols
    if (V.bg3) {
      const m3 = new Array(32 * 20);
      for (let x = 4; x < 18; x += 5) {
        for (let dx = 0; dx < 4; dx++) { m3[5 * 32 + x + dx] = SE_OVERLAY[0]; m3[13 * 32 + x + dx] = SE_OVERLAY[1]; m3[6 * 32 + x + dx] = SE_OVERLAY[2]; m3[12 * 32 + x + dx] = SE_OVERLAY[3]; }
        m3[6 * 32 + x] = SE_OVERLAY[4]; m3[12 * 32 + x] = SE_OVERLAY[5];
        for (let y = 7; y <= 11; y++) m3[y * 32 + x] = SE_OVERLAY[6];
      }
      layer(m3, true);
    }
    // Reel Time: BG1 its window (the machine's tiles, rows 4-14, scrolled), then its sprites at priority 1 (the lower subpriority on top)
    const RT = V.rt;
    if (RT) {
      for (let Y = 0; Y < 160; Y++) {
        const by = (Y + RT.vofs) & 255, row = by >> 3; if (row < 4 || row > 14) continue;
        for (let X = 0; X < 240; X++) {
          const bx = (X + RT.hofs) & 255, col = RT.cols[bx >> 3]; if (col < 0) continue;
          const e = A.rtWindow[(row - 4) * 20 + col]; if (e === undefined) continue;
          const v = tileAt(A.tiles, e & 0x3ff, e & 0x400 ? 7 - (bx & 7) : bx & 7, e & 0x800 ? 7 - (by & 7) : by & 7); if (!v) continue;
          put(X, Y, bg[(e >> 12) * 16 + v], false);
        }
      }
      const PAL = { pika: 1, antennae: 2, machine: 3, broken: 3, num: 4, shadow: 4, gap: 4, bolt: 4, duck: 4, smoke: 4, aura: 7, explosion: 5 };
      const DIM = { pika: [64, 64], num: [16, 16], bolt: [16, 32], aura: [32, 64], explosion: [32, 32], duck: [8, 8] };
      const auraPal = sp(7).slice(); if (RT.aura) auraPal[3] = [31, 31, 31];   // MultiplyInvertedPaletteRGBComponents(colour 3, 16): white
      for (const s of RT.spr.slice().sort((a, b) => b.sub - a.sub)) {
        if (s.inv) continue;
        const fr = A.rtFrames[s.kind]; if (!fr) continue;
        const data = fr[Math.min(s.img, fr.length - 1)], pal = s.kind === 'aura' ? auraPal : sp(PAL[s.kind]);
        if (A.rtPieces[s.kind]) {
          for (const pc of A.rtPieces[s.kind]) { const [w, h] = OAM_DIMS[pc.shape][pc.size]; sprite(data, pal, pc.tile, w, h, s.x + (s.hf ? -(pc.x + w) : pc.x), s.y + (s.vf ? -(pc.y + h) : pc.y), s.hf, s.vf); }
        } else if (s.kind === 'smoke') {                                // 16x16, double size, grown by its affine scale (256 = full size)
          const k = Math.max(1, s.scale);
          for (let dy = -16; dy < 16; dy++) for (let dx = -16; dx < 16; dx++) {
            const X = s.x + dx, Y = s.y + dy; if (X < 0 || Y < 0 || X >= 240 || Y >= 160) continue;
            const tx = Math.floor((dx * 256) / k) + 8, ty = Math.floor((dy * 256) / k) + 8; if (tx < 0 || ty < 0 || tx > 15 || ty > 15) continue;
            const v = tileAt(data, (ty >> 3) * 2 + (tx >> 3), tx & 7, ty & 7); if (v) put(X, Y, pal[v], true);
          }
        } else { const [w, h] = DIM[s.kind]; sprite(data, pal, 0, w, h, s.x - (w >> 1), s.y - (h >> 1), s.hf, s.vf); }
      }
    }
    // to the frame
    for (let o = 0; o < N; o++) { f.rgba[4 * o] = buf[3 * o] << 3; f.rgba[4 * o + 1] = buf[3 * o + 1] << 3; f.rgba[4 * o + 2] = buf[3 * o + 2] << 3; f.rgba[4 * o + 3] = 255; }
    // BG0: the info box's REEL TIME words (window 1, 3; text at 2, 5: white on the box's grey, a black shadow)
    if (V.infoText) String(W.info).split('\n').forEach((t, i) => h.text(f, 'normal', t, 8 + 2, 24 + 5 + 16 * i, [248, 248, 248], [0, 0, 0]));
    // the fades (the BG level on the layers, the OBJ level on the sprites)
    if (V.fadeY.bg || V.fadeY.obj) for (let o = 0; o < N; o++) {
      const y = obj[o] ? V.fadeY.obj : V.fadeY.bg; if (!y) continue;
      for (let k = 0; k < 3; k++) { const c = f.rgba[4 * o + k] >> 3; f.rgba[4 * o + k] = (c - ((c * y) >> 4)) << 3; }
    }
    // the ROM's lines
    if (G.phase === 'quit') {
      h.drawMessage(f, [W.quit]);
      ui.drawWindow(f, 168, 56, 56, 32);
      [W.yes, W.no].forEach((t, i) => { h.text(f, 'normal', t, 182, 56 + i * 16); if (i === G.cur) h.text(f, 'normal', '{CURSOR}', 172, 56 + i * 16); });
    }
    if (G.phase === 'need3') h.drawMessage(f, String(W.need3).split('\n'));
    if (G.phase === 'max') h.drawMessage(f, String(W.max).split('\n'));
    if (G.phase === 'broke') h.drawMessage(f, String(W.broke).split('\n'));
  }
  /* ---- (roulette) THE GOLDENROD ROULETTE (roulette.js; RULES.md "Goldenrod's roulette"): the wager asked over the field (its COINS box is
   *  the field's), the field's fade to black, then the ROM's own screen where the ROM puts it, layer by layer: the wheel (its 8bpp background
   *  turned by the wheel's angle as UpdateWheelPosition sets BG2, its centre and twelve icons, the balls; Shroomish, Taillow and their shadows
   *  over it), the board (its background with the highlight, its sprites: headers, icons, the balls on the squares hit, the cursor, the
   *  multiplier, CREDIT and its digits, the ball counter), the blinking selection box, the message box; the wheel's flashes in its palettes;
   *  the screen's fades by BLDY ---- */
  /** a 4bpp sprite frame (1D tiles from `tile`), w x h pixels, its centre at (cx, cy); index 0 clear; `col(v)` its colours */
  function rlSprite(f, sh, pal, tile, w, h, cx, cy, hf = false, blend = null) {
    if (!sh) return;
    const tw = w >> 3, x0 = cx - (w >> 1), y0 = cy - (h >> 1);
    for (let y = 0; y < h; y++) {
      const Y = y0 + y; if (Y < 0 || Y >= f.height) continue;
      for (let x = 0; x < w; x++) {
        const X = x0 + x; if (X < 0 || X >= f.width) continue;
        const sx = hf ? w - 1 - x : x, t = tile + (y >> 3) * tw + (sx >> 3), b = sh[t * 32 + (y & 7) * 4 + ((sx & 7) >> 1)], v = sx & 1 ? b >> 4 : b & 15;
        if (!v) continue;
        const c = typeof pal === 'function' ? pal(v) : pal[v], o = (Y * f.width + X) * 4;
        if (blend) { for (let k = 0; k < 3; k++) { const top = c[k] >> 3, bot = f.rgba[o + k] >> 3, r = Math.min(31, (top * blend[0] + bot * blend[1]) >> 4); f.rgba[o + k] = (r << 3) | (r >> 2); } }
        else { f.rgba[o] = c[0]; f.rgba[o + 1] = c[1]; f.rgba[o + 2] = c[2]; }
        f.rgba[o + 3] = 255;
      }
    }
  }
  /** an affine sprite: the screen point (dx, dy) from its centre reads the frame at M (dx, dy) + (w / 2, h / 2), M = [a b; c d] / 256; a
   *  double-size sprite shows 2w x 2h, a normal one w x h */
  function rlAffine(f, sh, pal, tile, w, h, cx, cy, a, b, c, d, double = true) {
    const tw = w >> 3, hw = double ? w : w >> 1, hh = double ? h : h >> 1;
    for (let dy = -hh; dy < hh; dy++) {
      const Y = cy + dy; if (Y < 0 || Y >= f.height) continue;
      for (let dx = -hw; dx < hw; dx++) {
        const X = cx + dx; if (X < 0 || X >= f.width) continue;
        const tx = ((a * dx + b * dy) >> 8) + (w >> 1), ty = ((c * dx + d * dy) >> 8) + (h >> 1);
        if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
        const t = tile + (ty >> 3) * tw + (tx >> 3), bb = sh[t * 32 + (ty & 7) * 4 + ((tx & 7) >> 1)], v = tx & 1 ? bb >> 4 : bb & 15;
        if (!v) continue;
        const col = typeof pal === 'function' ? pal(v) : pal[v], o = (Y * f.width + X) * 4; f.rgba[o] = col[0]; f.rgba[o + 1] = col[1]; f.rgba[o + 2] = col[2]; f.rgba[o + 3] = 255;
      }
    }
  }
  /** a palette fade to black (BlendPalette) of the whole picture, `y` of 16 */
  function rlToBlack(f, y) { if (!y) return; for (let i = 0; i < f.rgba.length; i += 4) for (let k = 0; k < 3; k++) { const c = f.rgba[i + k] >> 3, o = c + ((-c * y) >> 4); f.rgba[i + k] = (o << 3) | (o >> 2); } }
  function roulette(f, G, tick, A) {
    const W = G.words;
    const msg = () => { if (G.msg && W[G.msg]) h.drawMessage(f, String(W[G.msg]).split('\n')); };
    const yesno = () => { if (!G.yesno) return; ui.drawWindow(f, 168, 72, 40, 32); [W.yes, W.no].forEach((s, i) => { h.text(f, 'normal', s, 176, 72 + i * 16); if (i === G.cur) h.text(f, 'normal', '{CURSOR}', 168, 72 + i * 16); }); };
    if (G.field) {                                                    // PlayRoulette: over the field; then the field fades to black
      if (G.black) { f.rect(0, 0, 240, 160, [0, 0, 0]); return; }
      if (G.ff) rlToBlack(f, G.ff.bg);
      msg(); yesno(); return;
    }
    if (!A) { f.rect(0, 0, 240, 160, [40, 40, 48]); msg(); return; }
    const L = G.layout, S = A.sheets, sine = A.sine;
    const sin2 = (a) => { a = ((a % 360) + 360) % 360; const v = sine ? sine[a % 180] : 0; return (Math.floor(a / 180) & 1) ? -v : v; }, cos2 = (a) => sin2(a + 90);
    const bgCol = (i) => G.pal[i] || A.bgPal[i];                      // BG palette RAM as the flashes left it
    const back = A.backdrop[G.minBet === 1 ? 0 : 1];
    f.rect(0, 0, 240, 160, back);
    // BG2: the wheel (UpdateWheelPosition: its matrix from Sin2 / Cos2 / 16, centred on the sprites' offset); index 0 and 0x51 the backdrop
    const sn = Math.trunc(sin2(G.wheelAngle) / 16), cs = Math.trunc(cos2(G.wheelAngle) / 16), ox = L.offX + 116, oy = L.offY + 80;
    const bx = 0x7400 - cs * ox - sn * oy, by = 0x5400 + sn * ox - cs * oy;
    for (let Y = 0; Y < 160; Y++) for (let X = 0; X < 240; X++) {
      const tx = (bx + cs * X + sn * Y) >> 8, ty = (by - sn * X + cs * Y) >> 8;
      if (tx < 0 || ty < 0 || tx >= 256 || ty >= 256) continue;
      const v = A.wheel.tiles[A.wheel.map[(ty >> 3) * 32 + (tx >> 3)] * 64 + (ty & 7) * 8 + (tx & 7)];
      if (!v || v === 0x51) continue;
      const c = bgCol(v), o = (Y * 240 + X) * 4; f.rgba[o] = c[0]; f.rgba[o + 1] = c[1]; f.rgba[o + 2] = c[2]; f.rgba[o + 3] = 255;
    }
    // the wheel's sprites (priority 2, by subpriority): its centre, its twelve icons (16x32, double size, 40 px out; a hit slot's hidden once
    // its turn is over), the balls (at rest in their slots or rolling), the ball's shadow, Shroomish's shadow (blended), Taillow's, the helper
    const cx = 116 + L.offX, cy = 80 + L.offY;
    rlAffine(f, S.center.data, S.center.pal, 0, 64, 64, cx, cy, cs, sn, -sn, cs);
    for (let k = 0; k < 12; k++) {
      if (!G.wheelIcons[k]) continue;
      let ang = G.wheelAngle + 15 + 30 * k; if (ang >= 360) ang -= 360;
      const s = sin2(ang), c = cos2(ang), col = (G.slots[k] % 5) - 1, ip = (v) => G.pal[256 + (8 + col) * 16 + v] || A.wheelPals[col][v];
      rlAffine(f, S.wheel.data, ip, A.wheelFrames[k], 16, 32, cx + ((s * 40) >> 12), cy + ((-c * 40) >> 12), Math.trunc(c / 16), Math.trunc(s / 16), -Math.trunc(s / 16), Math.trunc(c / 16));
    }
    const HL = G.helpers || [], hp = (k) => HL.find((s) => s.kind === k && !s.inv);
    const bs = hp('bshadow'); if (bs && S.shadow) rlSprite(f, S.shadow.data, S.shadow.pal, bs.img, 16, 16, bs.x + L.offX, bs.y + L.offY);
    for (let k = 5; k >= 0; k--) { const w = G.wheelBalls[k]; if (!w.inv) rlSprite(f, S.ball.data, S.ball.pal, w.img, 16, 16, 116 + w.x2 + L.offX, 80 + w.y2 + L.offY); }
    const ms = hp('mshadow'); if (ms && S.shadow) rlSprite(f, S.shadow.data, S.shadow.pal, ms.img, 32, 16, ms.x, ms.y, false, [Math.min(16, G.bldalpha & 31), Math.min(16, (G.bldalpha >> 8) & 31)]);
    const ts = hp('tshadow'); if (ts && S.shadow && ts.aff) rlAffine(f, S.shadow.data, S.shadow.pal, ts.img, 32, 16, ts.x, ts.y, Math.trunc(0x10000 / ts.aff.x), 0, 0, Math.trunc(0x10000 / ts.aff.y), false);
    for (const k of ['shroomish', 'taillow']) { const m = hp(k); if (m && S.tilt) rlSprite(f, S.tilt.data, S.tilt.pals[k], m.img, 32, 32, m.x, m.y, m.hf); }
    // BG1: the board (16 x 13 tiles at tile 14, 7, moved by the slide), the highlight on the choice DrawGridBackground last drew
    const map = A.grid.map.slice(0, 208), put = (tx, ty, e) => { if (tx >= 14 && tx < 30 && ty >= 7 && ty < 20) map[(ty - 7) * 16 + (tx - 14)] = e; };
    if (G.hl) {
      const ids = G.hl >= 1 && G.hl <= 4 ? [0, 1, 2, 3].map((i) => i * 5 + G.hl) : G.hl % 5 === 0 ? [0, 1, 2, 3, 4].map((i) => i + G.hl) : [G.hl];
      for (const id of ids) { const q = G.grid[id]; for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) put(q.x + k, q.y + j, A.grid.map[(q.tmo + j) * 3 + 208 + k]); }
    }
    const tiles = (mp, w, hgt, tx0, ty0, dx) => {
      for (let ty = 0; ty < hgt; ty++) for (let tx = 0; tx < w; tx++) {
        const e = mp[ty * w + tx] | 0, t = e & 0x3ff, hf = e & 0x400, vf = e & 0x800, p = e >> 12; if (!e) continue;
        for (let y = 0; y < 8; y++) {
          const Y = (ty0 + ty) * 8 + y; if (Y < 0 || Y >= 160) continue;
          for (let x = 0; x < 8; x++) {
            const X = dx + (tx0 + tx) * 8 + x; if (X < 0 || X >= 240) continue;
            const sx = hf ? 7 - x : x, sy = vf ? 7 - y : y, b = A.grid.tiles[t * 32 + sy * 4 + (sx >> 1)], v = sx & 1 ? b >> 4 : b & 15;
            if (!v) continue;
            const c = bgCol(p * 16 + v), o = (Y * 240 + X) * 4; f.rgba[o] = c[0]; f.rgba[o + 1] = c[1]; f.rgba[o + 2] = c[2]; f.rgba[o + 3] = 255;
          }
        }
      }
    };
    tiles(map, 16, 13, 14, 7, L.gridX);
    // the board's sprites (they move with it): the Pokemon headers (the chosen column's filled), the colour headers, the icons (by slot), a
    // ball (still) on each square hit, the cursor on the square hit, the multiplier, CREDIT and its digits, the ball counter
    for (let i = 0; i < 4; i++) rlSprite(f, S.heads.data, S.heads.pal, 16 * (2 * i + (G.head === i ? 1 : 0)), 32, 32, 148 + 24 * i + L.gridX, 70);
    for (let i = 0; i < 3; i++) rlSprite(f, S.heads.data, S.heads.pal, 16 * (8 + i), 32, 32, 126 + L.gridX, 92 + 24 * i);
    for (let k = 0; k < 12; k++) {
      if (!G.iconShow[k]) continue;
      const q = G.grid[G.slots[k]], c = (G.slots[k] % 5) - 1, r = Math.floor(G.slots[k] / 5) - 1;
      rlSprite(f, S.icons.data, S.icons.pal, 4 * c, 16, 16, 148 + 24 * c + L.gridX, 92 + 24 * r); void q;
    }
    for (let i = 0; i < 6; i++) { if (!G.gridBalls[i]) continue; const q = G.grid[G.hitSquares[i]]; rlSprite(f, S.ball.data, S.ball.pal, 12, 16, 16, (q.x + 1) * 8 + 4 + L.gridX, (q.y + 1) * 8 + 3); }
    if (G.cursor) rlSprite(f, S.cursor.data, S.cursor.pal, 0, 32, 32, (G.grid[G.cursor].x + 2) * 8 + L.gridX, (G.grid[G.cursor].y + 2) * 8);
    rlSprite(f, S.mult.data, S.mult.pal, 8 * G.multId, 32, 16, 120 + L.multX, 68);
    rlSprite(f, S.credit.data, S.credit.pal, 0, 64, 32, 208, 16);
    const digits = String(G.coins).padStart(4, ' ');
    for (let i = 0; i < 4; i++) if (digits[i] !== ' ') rlSprite(f, S.digits.data, S.digits.pal, 2 * Number(digits[i]), 8, 16, 196 + 8 * i, 24);
    const t = G.minBet === 1 ? 2 : 0;
    for (let k = 0; k < 3; k++) {
      const n = G.balls, fr = n === 6 ? 0 : n >= 2 * (k + 1) ? 0 : n === 2 * k + 1 ? t + 1 : t + 2;
      rlSprite(f, S.counter.data, S.counter.pal, 2 * fr, 16, 8, 192 + 16 * k, 36);
    }
    // BG0: the selection box (UpdateGridSelectionRect: the board's own pieces 272 a square, 281 a column, 320 a row), blinking each 30 frames
    if (G.rect) {
      const sel = G.rect, gm = A.grid.map;
      if (sel >= 1 && sel <= 4) tiles(gm.slice(281, 281 + 39), 3, 13, sel * 3 + 14, 7, 0);
      else if (sel % 5 === 0) tiles(gm.slice(320, 320 + 48), 16, 3, 14, Math.floor((sel - 1) / 5) * 3 + 10, 0);
      else tiles(gm.slice(272, 281), 3, 3, (sel % 5) * 3 + 14, Math.floor((sel - 1) / 5) * 3 + 7, 0);
    }
    msg(); yesno();
    if (G.bld && (G.bld.cnt & 0xc0) === 0xc0 && G.bld.y) { const y = Math.min(16, G.bld.y); for (let i = 0; i < f.rgba.length; i += 4) { f.rgba[i] = bldy(f.rgba[i], y); f.rgba[i + 1] = bldy(f.rgba[i + 1], y); f.rgba[i + 2] = bldy(f.rgba[i + 2], y); } }
  }
  /* ---- (vflip) VOLTORB FLIP (voltorb.js; RULES.md "Voltorb Flip"): the 5 x 5 cards, each row's and column's hint (its points, its Voltorbs), the
   *  memo marks in a card's corners, the mode (turn over / the four marks), the level and the coins. The ROM's board pictures are not drawn: plain
   *  cards and a red-and-white ball for a Voltorb (site choice) ---- */
  function vball(f, cx, cy, r) {
    for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r - dy * dy)); f.rect(cx - w, cy + dy, 2 * w + 1, 1, dy < 0 ? [224, 48, 40] : dy === 0 ? [40, 40, 40] : [248, 248, 248]); }
  }
  const VF = { x: 8, y: 6, cell: 22, card: 20 };
  function vflip(f, G, tick) {
    f.rect(0, 0, 240, 160, [40, 120, 88]);
    const W = G.words, dark = [40, 40, 40], white = [248, 248, 248], gold = [248, 216, 64];
    const at = (r, c) => [VF.x + c * VF.cell, VF.y + r * VF.cell];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      const i = r * 5 + c, [x, y] = at(r, c), v = G.cells[i];
      f.rect(x, y, VF.card, VF.card, dark);
      if (v < 0) {
        f.rect(x + 1, y + 1, VF.card - 2, VF.card - 2, [96, 176, 128]);
        const m = G.memo[i];
        if (m[0]) vball(f, x + 5, y + 5, 3);
        ['1', '2', '3'].forEach((d, k) => { if (m[k + 1]) h.text(f, 'small', d, x + (k === 0 ? 13 : k === 1 ? 2 : 13), y + (k === 0 ? -1 : 9), dark); });
      } else {
        f.rect(x + 1, y + 1, VF.card - 2, VF.card - 2, i === G.hit ? [248, 168, 120] : white);
        if (v === 3) vball(f, x + 10, y + 10, 7); else h.textCentre(f, 'normal', String(v + 1), x + 10, y + 1, dark);
      }
      if (G.phase === 'play' && r === G.y && c === G.x && ((tick >> 4) & 1) === 0) { f.rect(x - 1, y - 1, VF.card + 2, 2, gold); f.rect(x - 1, y + VF.card - 1, VF.card + 2, 2, gold); f.rect(x - 1, y - 1, 2, VF.card + 2, gold); f.rect(x + VF.card - 1, y - 1, 2, VF.card + 2, gold); }
    }
    const hint = (x, y, hv) => {
      f.rect(x, y, VF.card, VF.card, dark); f.rect(x + 1, y + 1, VF.card - 2, VF.card - 2, [248, 232, 176]);
      h.textRight(f, 'small', String(hv.sum).padStart(2, '0'), x + 18, y - 2, dark);
      vball(f, x + 5, y + 14, 3); h.text(f, 'small', String(hv.volt), x + 11, y + 8, dark);
    };
    G.hints.rows.forEach((hv, r) => hint(VF.x + 5 * VF.cell, VF.y + r * VF.cell, hv));
    G.hints.cols.forEach((hv, c) => hint(VF.x + c * VF.cell, VF.y + 5 * VF.cell, hv));
    // the panel: the level, the coins, the five modes, the keys
    const px = 148;
    ui.drawWindow(f, px, 8, 84, 40);
    h.text(f, 'normal', W.lv + ' ' + G.level, px + 4, 7);
    h.text(f, 'normal', String(G.shown) + ' ' + W.coins, px + 4, 23);
    h.text(f, 'small', W.l, px, 61, white);                             // L / R step the mode (SELECT too)
    for (let k = 0; k < G.modes; k++) {
      const x = px + 9 + k * 14, y = 60, on = k === G.mode;
      f.rect(x, y, 13, 13, on ? gold : dark); f.rect(x + 1, y + 1, 11, 11, on ? white : [96, 176, 128]);
      if (k === 1) vball(f, x + 6, y + 6, 4); else if (k > 1) h.textCentre(f, 'small', String(k - 1), x + 6, y, dark);
    }
    h.text(f, 'small', W.r, px + 9 + G.modes * 14 + 1, 61, white);
  }
  /* ---- (gear) THE POKeGEAR (gear.js, trophy.js; RULES.md "The Pokégear"): its four apps by their pad buttons; the RADIO: the ROM's word "Radio",
   *  the dial (0..63) with its needle, the station's name, its line of the moment in the message box; the MAP: the region map, the cursor's place
   *  and its ROM name, the player's place marked; the TROPHIES: the ROM's names and descriptions, each held or "Locked" (a counter: its progress).
   *  B and the ROM's "Back". The ROM's Pokégear pictures are not drawn (site choice) ---- */
  const TIER = [[184, 120, 72], [168, 176, 192], [232, 192, 56], [176, 232, 240]];   // site choice: bronze, silver, gold, platinum marks
  function gear(f, G, tick, v) {
    const W = G.words, red = [232, 64, 48];
    if (G.app === 'map') {
      const rg = regionOfView(v); if (rg && rg.picture) f.rgba.set(rg.picture.rgba); else f.rect(0, 0, 240, 160, [48, 64, 104]);
      const hb = G.here >= 0 ? G.boxes[G.here] : null;
      if (hb && ((tick >> 4) & 1)) { f.rect(Math.round(hb.x + hb.w / 2) - 2, Math.round(hb.y + hb.h / 2) - 2, 5, 5, red); }
      const b = G.boxes[G.cur];
      if (b) { const d = (tick >> 4) & 1; f.blit(6, 6, corners.tl, b.x - 4 - d, b.y - 4 - d); f.blit(6, 6, corners.tr, b.x + b.w - 2 + d, b.y - 4 - d); f.blit(6, 6, corners.bl, b.x - 4 - d, b.y + b.h - 2 + d); f.blit(6, 6, corners.br, b.x + b.w - 2 + d, b.y + b.h - 2 + d); }
      const top = b && b.y > 100;
      ui.drawWindow(f, 8, top ? 8 : 128, 224, 24);
      if (G.name) h.text(f, 'normal', G.name, 16, top ? 7 : 127);
      h.textRight(f, 'normal', W.b + ' ' + W.back, 224, top ? 7 : 127);
      return;
    }
    f.rect(0, 0, 240, 160, [48, 64, 104]);
    if (G.app === 'dexnav') {                                     // (dexnav) the place's Pokemon: land (two rows of six), water; the cursor's Pokemon below
      ui.drawWindow(f, 8, 8, 224, 24);
      h.text(f, 'normal', W.title, 16, 7);
      if (G.place) { const px = 16 + h.width('normal', W.title) + 8, pw = 224 - h.width('normal', W.b + ' ' + W.back) - 6 - px, pf = h.fitFont(G.place, pw, ['small', 'smallNarrow']); h.text(f, pf, h.fitText(pf, G.place, pw), px, 9); }
      ui.drawWindow(f, 8, 40, 224, 72);
      const L = G.rows.filter((r) => r.kind === 'land').length;
      G.rows.forEach((r, i) => {
        const land = i < L, k = land ? i : i - L, x = 14 + (k % 6) * 36, y = land ? 40 + Math.floor(k / 6) * 24 : 92;
        if (r.seen) ui.drawIcon(f, r.species, x, y - 6, { bob: i === G.cur ? (tick >> 4) & 1 : 0 });
        else h.textCentre(f, 'normal', W.unseen, x + 16, y);
        if (i === G.cur) { f.rect(x, y + 20, 32, 1, [232, 64, 48]); f.rect(x, y - 4, 32, 1, [232, 64, 48]); }
      });
      const lines = [G.name + (G.level ? '  ' + G.level : ''), G.capture].filter(Boolean);
      if (lines.length) h.drawMessage(f, lines);
      h.textRight(f, 'normal', W.b + ' ' + W.back, 224, 7);
      return;
    }
    if (G.app === 'home') {
      ui.drawWindow(f, 8, 8, 224, 24);
      h.text(f, 'normal', W.gear, 16, 7);
      h.textRight(f, 'normal', W.b + ' ' + W.back, 224, 7);
      const at = { up: [120, 44], down: [120, 116], left: [62, 80], right: [178, 80] };
      for (const a of G.apps) {
        const [cx, cy] = at[a.key], w = Math.max(64, h.width('normal', a.name) + 28);
        ui.drawWindow(f, cx - (w >> 1), cy - 2, w, 24);
        const kw = 12, tw = h.width('normal', a.name), x0 = cx - ((kw + 4 + tw) >> 1);
        slotKey(f, a.glyph, x0, cy + 2, W);
        h.text(f, 'normal', a.name, x0 + kw + 4, cy - 3);
      }
      return;
    }
    if (G.app === 'trophy') {
      ui.drawWindow(f, 8, 8, 224, 24);
      h.text(f, 'normal', W.title, 16, 7);
      h.textRight(f, 'normal', G.held, 224, 7);
      ui.drawWindow(f, 8, 40, 224, 5 * 13 + 4);
      G.rows.forEach((r, k) => {
        const y = 41 + k * 13, nf = h.fitFont(r.name, 136, ['small', 'smallNarrow']);
        if (r.i === G.cur) h.text(f, 'small', '{CURSOR}', 10, y);
        f.rect(20, y + 4, 7, 7, [56, 56, 56]); f.rect(21, y + 5, 5, 5, r.got ? TIER[r.tier] || TIER[0] : [248, 248, 248]);   // a held trophy's mark is filled
        h.text(f, nf, h.fitText(nf, r.name, 136), 31, y);
        if (r.right) h.textRight(f, 'smallNarrow', r.right, 226, y);
      });
      if (G.desc.length) h.drawMessage(f, G.desc.slice(0, 2));
      return;
    }
    ui.drawWindow(f, 8, 8, 224, 24);
    h.text(f, 'normal', W.title, 16, 7);
    // the dial: a scale of 64 steps, a tick at each station's place, the needle where the dial is
    const dark = [40, 40, 40], x0 = 24, x1 = 216, y = 52, at = (d) => x0 + Math.round(((x1 - x0) * d) / G.max);
    f.rect(x0 - 4, y - 8, x1 - x0 + 8, 24, dark); f.rect(x0 - 3, y - 7, x1 - x0 + 6, 22, [232, 224, 200]);
    for (let d = 0; d <= G.max; d += 1) f.rect(at(d), y + (d % 8 === 0 ? 2 : 6), 1, d % 8 === 0 ? 8 : 4, dark);
    f.rect(at(G.dial) - 1, y - 6, 3, 20, red);
    ui.drawWindow(f, 8, 80, 224, 24);
    if (G.name) h.textCentre(f, 'normal', G.name, 120, 79);
    if (G.line) h.drawMessage(f, [G.line]);
    h.textRight(f, 'normal', W.b + ' ' + W.back, 224, 7);
  }
  /* ---- (safari) THE SAFARI BATTLE (safari.js; RULES.md "The Safari Zone"): the wild Pokemon on black as its intro left it, the ROM's lines in the
   *  message box, the menu (BALL BAIT / ROCK RUN) beside the "What will ... throw?" line, the SAFARI BALLS left above it; a throw: the ball where the
   *  Pokemon was, rocking once a wobble ---- */
  function safari(f, G, tick) {
    f.rect(0, 0, 240, 160, [0, 0, 0]);
    let ball = null; try { ball = safariBall ? safariBall() : null; } catch (_e) { ball = null; }
    const inBall = !!G.throw || G.caught, fr = inBall ? null : front64(G.species, 0);
    if (fr) f.blit(64, 64, fr.rgba, 88, 28 + fr.yOffset - fr.elevation);
    if (inBall && ball) {
      const t = G.throw ? G.throw.t : 0, k = Math.floor(t / 24), ph = t % 24, rock = G.throw && k >= 1 && k <= G.throw.wob ? (ph < 6 ? -2 : ph < 12 ? 0 : ph < 18 ? 2 : 0) : 0;
      const s = ball[G.throw && k === 0 ? Math.min(2, (ph >> 3)) : 0];
      if (s) f.blit(16, 16, s.rgba, 112 + rock, 68);
    }
    const W = G.words;
    ui.drawWindow(f, 8, 82, 76, 24);                                   // the SAFARI BALLS left (clear of the Pokemon and the menu)
    h.text(f, 'small', W.balls, 13, 81);
    h.text(f, 'small', W.left + ' ' + G.balls, 13, 92);
    if (G.phase === 'menu') {
      h.drawMessage(f, G.lines);
      ui.drawWindow(f, 128, 116, 104, 36);
      (W.menu || []).forEach((row, ri) => row.forEach((w, ci) => {
        const x = 142 + ci * 48, y = 116 + ri * 16;
        h.text(f, 'normal', w, x, y);
        if (G.cur === ri * 2 + ci) h.text(f, 'normal', '{CURSOR}', x - 10, y);
      }));
      return;
    }
    h.drawMessage(f, G.lines, { more: !!G.more, tick });
  }
  function fadeFrame(f, evy) { for (let i = 0; i < f.rgba.length; i += 4) { f.rgba[i] = bldy(f.rgba[i], evy); f.rgba[i + 1] = bldy(f.rgba[i + 1], evy); f.rgba[i + 2] = bldy(f.rgba[i + 2], evy); } }
  /* ---- [track-b] PREPARATIONS' map, the PROMOTION scene, the supports page ---- */
  function prepMap(f, v, base, fills) {
    if (v.inner && v.inner.status) return;                       // a unit's STATUS screen fills the picture
    if (v.hold) { h.ring(f, v.hold.x, v.hold.y, 16, 16); h.ring(f, v.hold.x + 1, v.hold.y + 1, 14, 14); }
    // [uiclear] the title line (or SWAP WITH? while a unit is held) and FIGHT / BACK where place.js put them (campaign.js prepPlace); see-through
    // over a unit or the cursor (rule c)
    const H = v.head;
    if (H) {
      ui.drawWindow(f, H.x, H.y, H.w, H.h);
      const tf = h.fitFont(H.text, H.w - 4, ['normal', 'narrow', 'small', 'smallNarrow']);
      h.text(f, tf, h.fitText(tf, H.text, H.w - 4), H.x + 2, H.y - 1);
    }
    for (const ch of v.chips) h.chip(f, ch, ch.label, ch.on);
    if (base) seeThrough(f, base, v.boxes, 'outer', fills);
  }
  /** a ROM front sprite blended toward white by w/16 (the ROM's evolution scene fades its palette to white and back) */
  function whiten(sp, w) {
    if (!w) return sp.rgba;
    const o = new Uint8Array(sp.rgba.length);
    for (let i = 0; i < o.length; i += 4) {
      o[i + 3] = sp.rgba[i + 3];
      for (let k = 0; k < 3; k++) { const c5 = sp.rgba[i + k] >> 3; o[i + k] = Math.min(255, ((c5 + (((31 - c5) * w) >> 4)) << 3) | ((c5 + (((31 - c5) * w) >> 4)) >> 2)); }
    }
    return o;
  }
  function front64(species, frame) { try { return ui.sprite(species, 'foe', { frame }); } catch (_e) { return null; } }
  function promote(f, v) {
    const P = v.promo;
    bg(f, 0);
    if (P.phase === 'choose') {
      header(f, v.header, 8, 156);
      grid(f, v);
      if (v.msg) h.drawMessage(f, v.msg);
      return;
    }
    header(f, v.header, 8, 156);
    const fr = P.phase === 'anim' ? frameAt(P.t) : { form: P.phase === 'done' ? 'to' : 'from', white: 0 };
    const sp = fr.form === 'to' && P.to ? P.to : P.from;
    // on the battle background itself (no window: the white flash must read against the field, as the ROM's against its dark backdrop)
    const s = front64(sp, P.phase === 'done' ? ((v.tick >> 5) & 1) : 0);
    if (s) f.blit(64, 64, whiten(s, fr.white), 88, 40 + s.yOffset - s.elevation);
    if (v.msg) h.drawMessage(f, v.msg);
  }
  function supPage(f, v) {
    const S = v.supPage;
    bg(f, 0);
    const t = S.header + ' ' + S.name, tf = h.fitFont(t, 152, ['normal', 'narrow', 'small']);
    ui.drawWindow(f, 8, 6, 156, 14); h.text(f, tf, h.fitText(tf, t, 152), 10, 5);
    grid(f, { ...v, cells: S.cells, grid: S.grid, cursor: -1, chip: S.chip });
    if (S.empty) h.drawMessage(f, S.empty);
  }
  // [track-b] end

  // [ctrlhelp] THE KEY HINTS IN THE PICTURE (ctrlhelp.js pictureHints; boot.js hands them in through G.setHelp, on a keyboard only): the BOUND key and what
  // it does, in a small ROM window in the ROM font -- the story overworld's top right corner, the loss screen above RETRY / BACK; the title's once-only
  // pointer to the Controls button at its bottom left. None on a touch screen or a controller, none in a test that hands in no help.
  function drawHints(f, list) {
    for (const hint of list) {
      const font = h.fitFont(hint.text, 224, ['small', 'smallNarrow']), w = h.width(font, hint.text) + 6, hh = 10;
      const x = hint.where === 'title' ? 6 : SCREEN_W - 6 - w, y = hint.where === 'ow' ? 6 : hint.where === 'lost' ? 48 : SCREEN_H - 6 - hh;
      ui.drawWindow(f, x, y, w, hh);
      h.text(f, font, hint.text, x + 3, y - 3);
    }
  }
  function render(v, stageScreen, entry = null, help = null) {
    const hints = entry ? [] : pictureHints(v, help);
    if (!hints.length) return render0(v, stageScreen, entry);
    const f = new Frame(); f.rgba.set(render0(v, stageScreen, entry).rgba); drawHints(f, hints);
    return full(f.rgba);
  }
  function render0(v, stageScreen, entry = null) {
    useView(v);
    if (entry) { const f = new Frame(); entryScreen.draw(f, entry, v.tick | 0); return full(f.rgba); }
    if (v.scene === 'title' || v.scene === 'options') {
      const r = titleScreen.render({ scene: 'title', tick: v.tick, title: v.title });
      if (!v.title.summary && !v.msg && !v.ask) return r;
      const f = new Frame(); f.rgba.set(r.rgba);
      if (v.title.summary) summaryBox(f, v.title.summary, v.tick | 0);
      if (v.msg) h.drawMessage(f, v.msg);
      if (v.ask) askBox(f, v.ask);
      return full(f.rgba);
    }
    if ((v.scene === 'battle' || v.scene === 'quick') && stageScreen) {
      const r = stageScreen.render(v.inner);
      if (!v.intro) return r;
      const f = new Frame(); f.rgba.set(r.rgba); battleIntro(f, v.intro); return full(f.rgba);
    }
    let f = new Frame();
    let innerBase = null, fillsNow = null;                                         // [uiclear] the map before any box (screen.js render: .base), for the see-through
    if (v.inner && stageScreen) { const r = stageScreen.render(v.inner); f.rgba.set(r.rgba); innerBase = r.base || null; fillsNow = stageScreen.fills ? stageScreen.fills() : null; }
    switch (v.scene) {
      case 'ow': case 'card': case 'chron': story(f, v); break;
      case 'away': { bg(f, 0); h.drawMessage(f, v.msg); break; }
      case 'zone': {                                                        // CHOOSE A STARTING ZONE: the zones, the highlighted one's world picture + starters
        bg(f, 0);
        header(f, v.header, 8, 224);
        const Z = v.zoneGeom;
        for (const z of v.zones) {
          ui.panel(f, Z.x, z.y, Z.w, Z.pitch - 4, z.on ? 'sel' : 'normal', true);
          h.text(f, h.fitFont(z.label, Z.w - 14), z.label, Z.x + 12, z.y, z.on ? TEXT.red : TEXT.dark);       // inside its row (F143)
          const sf = h.fitFont(z.sub, Z.w - 14, ['small', 'smallNarrow']);
          h.text(f, sf, h.fitText(sf, z.sub, Z.w - 14), Z.x + 12, z.y + 11);
          if (z.on) h.text(f, 'normal', '{CURSOR}', Z.x + 2, z.y);
        }
        const p = v.preview ? preview(v.preview) : null, px = Z.x + Z.w + 8, py = Z.y - 2, PW = 120, PH = 80;
        ui.drawWindow(f, px, py, PW, PH);
        if (p) f.blit(p.width, p.height, p.rgba, px, py);
        else h.textCentre(f, 'small', h.fitText('small', v.loading || '', PW - 8), px + PW / 2, py + PH / 2 - 8);    // the zone's ROM is on the way
        const pz = regions && v.preview ? regions[v.preview] : null, st = pz ? pz.story.starters : [], pui = (pz && pz.ui) || ui0;
        ui.drawWindow(f, px, py + PH + 8, PW, 24);
        st.forEach((s, i) => pui.drawIcon(f, s.species, px + 8 + i * 40, py + PH + 8, { bob: ((v.tick >> 4) & 1) === 1 && i === ((v.tick >> 6) % st.length), clip: [py + PH + 6, py + PH + 34], centerIn: [py + PH + 6, py + PH + 34] }));
        break;
      }
      // [trackA:fainting] begin -- CLASSIC / CASUAL: the two rows (the ROM's selection panel, the ROM cursor), the highlighted one's rule in the message box
      case 'fmode': {
        bg(f, 0);
        header(f, v.header, 8, 224);
        for (const r of v.fmodes) {
          ui.panel(f, r.x, r.y, r.w, r.h, r.on ? 'sel' : 'normal', true);
          h.text(f, 'normal', r.label, r.x + 14, r.y + Math.round(r.h / 2) - 9, r.on ? TEXT.red : TEXT.dark);
          if (r.on) h.text(f, 'normal', '{CURSOR}', r.x + 3, r.y + Math.round(r.h / 2) - 9);
        }
        if (v.msg) h.drawMessage(f, v.msg);
        break;
      }
      // [trackA:fainting] end
      case 'starter': {
        bg(f, 0);
        header(f, v.header, 8, 224);
        for (const s of v.starters) {
          // the sprite in its box, the name in its own window under it (never over the feet), then the ROM type badges and the level (F142)
          if (s.on) { ui.panel(f, s.x - 6, s.y - 6, s.w + 12, s.h + 12, 'sel', true); h.ring(f, s.x - 6, s.y - 6, s.w + 12, s.h + 12); } else ui.drawWindow(f, s.x, s.y, s.w, s.h);
          let sp = null; try { sp = ui.sprite(s.species, 'foe', { frame: s.on ? ((v.tick >> 5) & 1) : 0 }); } catch (_e) { sp = null; }
          if (sp) f.blit(64, 64, sp.rgba, s.x - 2, s.y + sp.yOffset - sp.elevation);
          const ny = s.y + s.h + 10;
          ui.drawWindow(f, s.x, ny, s.w, 14);
          h.textCentre(f, h.fitFont(s.name, s.w), h.fitText(h.fitFont(s.name, s.w), s.name, s.w), s.x + s.w / 2, ny - 1, s.on ? TEXT.red : TEXT.dark);
          if (art && s.types) { const bw = 32 * s.types.length; s.types.forEach((t, k) => { const b = art.typeBadge(t); f.blit(b.width, b.height, b.rgba, s.x + s.w / 2 - bw / 2 + k * 32, ny + 18); }); }
          if (s.lv) h.textCentre(f, 'small', s.lv, s.x + s.w / 2, ny + 34);
        }
        if (v.msg) h.drawMessage(f, v.msg);
        if (v.menu) menu(f, v.menu);
        break;
      }
      case 'world': {
        worldMap(f, v);
        if (v.menu) {
          // a node's menu: at most g.rows rows on the picture (the rest scroll, the ROM {UP} / {DOWN} arrows say so); a stage row is its number in a
          // 2-digit field, its own title (the stage's ROM trainer), CLEAR (F64)
          const g = v.menu;
          ui.drawWindow(f, g.x, g.y, g.w, v.menu.rows.length * g.pitch);
          v.menu.rows.forEach((r, i) => {
            const y = g.y + i * g.pitch + 1;
            if (r.id === 'stage') {
              // [catch-fix] the label never runs under CLEAR: when the whole name and CLEAR do not both fit, the name is kept whole and the cleared
              // stage's number is drawn in CLEAR's red instead (a ROM name is never cut)
              const full = g.w - 28, cw = r.clear ? 24 : 0, lf0 = h.fitFont(r.label, full - cw, ['small', 'smallNarrow']), both = !r.clear || h.width(lf0, r.label) <= full - cw;
              h.textRight(f, 'small', r.no, g.x + 24, y + 1, r.clear && !both ? TEXT.red : undefined);
              const lw = both ? full - cw : full, lf = h.fitFont(r.label, lw, ['small', 'smallNarrow']);
              h.text(f, lf, h.fitText(lf, r.label, lw), g.x + 27, y + 1);
              if (r.clear && both) h.textRight(f, 'smallNarrow', r.clear, g.x + g.w - 1, y + 2, TEXT.red);
            } else { const lf = h.fitFont(r.label, g.w - 14); h.text(f, lf, h.fitText(lf, r.label, g.w - 14), g.x + 12, y); }
            if (i === g.cursor) h.text(f, 'normal', '{CURSOR}', g.x + 2, y);
          });
          if (g.up) h.text(f, 'small', '{UP}', g.x + g.w - 9, g.y - 4);
          if (g.down) h.text(f, 'small', '{DOWN}', g.x + g.w - 9, g.y + v.menu.rows.length * g.pitch - 9);
        }
        if (v.wildPrev) wildBox(f, v.wildPrev, v.tick | 0);              // [teach] WILD POKeMON under the cursor: who lives here, the chance, how to catch
        if (v.preview) {
          // the stage under the cursor: where, the objective, how many foes and their levels
          const P = v.preview, lines = [P.place, P.boss ? P.goal + ' ' + P.boss : P.goal];
          ui.drawWindow(f, P.x, P.y, P.w, P.h);
          lines.forEach((ln, i) => { const lf = h.fitFont(ln, P.w - 2, ['small', 'smallNarrow']); h.text(f, lf, h.fitText(lf, ln, P.w - 2), P.x + 1, P.y - 2 + i * 13, i === 0 ? TEXT.red : TEXT.dark); });
          h.text(f, 'small', P.foes, P.x + 1, P.y + 24); h.textRight(f, 'small', P.levels, P.x + P.w - 2, P.y + 24);
        }
        if (v.msg) h.drawMessage(f, v.msg);
        break;
      }
      case 'center': {
        centerRoom(f, v.center);
        header(f, v.header, 8, 156);
        ui.drawWindow(f, 8, 88, 224, 18);
        v.roster.slice(0, 12).forEach((m, i) => ui.drawIcon(f, m.species, 4 + i * 19, 81, { bob: ((v.tick >> 3) + i) & 1, clip: [86, 108], centerIn: [88, 106] }));
        h.drawMessage(f, v.msg);
        break;
      }
      case 'member': if (v.supPage) supPage(f, v); else { memberCard(f, v); if (v.supChip) h.chip(f, v.supChip, v.supChip.label, false); } break;   // [track-b:support]
      // [track-b] begin
      case 'prepmap': prepMap(f, v, innerBase, fillsNow); break;
      case 'promote': promote(f, v); break;
      // [track-b] end
      case 'mart': martScreen.draw(f, v, world); break;                 // [mart] the zone's own mart room under SoulGold's shop frame
      case 'profile': profile(f, v); break;
      case 'hub': {
        bg(f, 0);
        header(f, v.header, 8, 150);
        const g = v.menu;
        ui.drawWindow(f, g.x, g.y, g.w, v.rows.length * g.pitch);
        v.rows.forEach((r, i) => {
          const y = g.y + i * g.pitch + 1;
          h.text(f, 'normal', r.no, g.x + 12, y);
          h.text(f, h.fitFont(r.label, g.w - 64), r.label, g.x + 24, y);
          if (r.clear) h.textRight(f, 'smallNarrow', r.clear, g.x + g.w - 1, y + 2, TEXT.red);
          if (i === g.cursor) h.text(f, 'normal', '{CURSOR}', g.x + 2, y);
        });
        // the roster down the right side: the party icons
        ui.drawWindow(f, 172, 34, 60, 112);
        v.roster.slice(0, 12).forEach((m, i) => {
          ui.drawIcon(f, m.species, 172 + (i % 2) * 29, 28 + ((i / 2) | 0) * 19, { bob: ((v.tick >> 4) + i) & 1 });
          if (m.held && items) { const ic = items.mini(m.held); if (ic) f.blit(ic.width, ic.height, ic.rgba, 172 + (i % 2) * 29 + 18, 28 + ((i / 2) | 0) * 19 + 16); }
        });
        if (v.chip) h.chip(f, v.chip, v.chip.label, false);                 // (items track) BAG
        break;
      }
      case 'tv': drawTv(f, v.tv, { ui, h, bg: (fr) => bg(fr, 0) }); break;     // (teachy)
      case 'tcard': if (v.tcard) drawCard(f, v); break;   // (card)
      case 'care': if (v.dc) drawDayCare(f, v.dc, { ui, h, bg: (fr) => bg(fr, 0), tick: v.tick | 0 }); break;   // (daycare)
      case 'svc': if (v.dc) drawDayCare(f, v.dc, { ui, h, bg: (fr) => bg(fr, 0), tick: v.tick | 0 }); break;
      case 'hof': if (v.fame) fame(f, v.fame, v.tick | 0); break;   // (fame) the PC's HALL OF FAME   // (services) the Name Rater's / Move Deleter's talk
      case 'wkd': if (v.dc) drawDayCare(f, v.dc, { ui, h, bg: (fr) => bg(fr, 0), tick: v.tick | 0 }); break;   // (weekday) the Weekday family's talk, in the DAY-CARE's windows
      case 'pcb': if (v.pcb) drawPcBox(f, v.pcb, { ui, h, bg: (fr) => bg(fr, 0), wall: pcWall ? (k) => pcWall(v.zone || v.region, k) : null, tick: v.tick | 0 }); break;   // (pc)
      case 'dex': if (v.dex) drawDex(f, v.dex, { ui, h, bg: (fr) => bg(fr, 0), art, ball: ui0.ballRGBA ? (fr) => ui0.ballRGBA(1, fr) : null, region: regionOfView(v), tick: v.tick | 0 }); break;   // (dex)
      case 'bag': case 'learn': case 'remind': {                            // (items track) the BAG: ROM item icons, names, counts; the ROM description below ([t5] + the learn prompt, the Move Reminder: the same list)
        if (v.rom && v.list) { romBag(f, v); break; }                       // [bag-rom] SoulGold's own bag screen
        bg(f, 0);
        if (v.arrows) {                                                     // [bag] the ROM pocket's name between the ROM font's arrows (LEFT / RIGHT)
          ui.drawWindow(f, 8, 6, 150, 14);
          const hf = h.fitFont(v.header, 150 - 28);
          h.textCentre(f, hf, h.fitText(hf, v.header, 150 - 28), 8 + 75, 5);
          pocketArrow(f, 12, 9, -1); pocketArrow(f, 8 + 150 - 8, 9, 1);
        } else header(f, v.header, 8, 150);
        if (v.list) {
          const L = v.list;
          ui.drawWindow(f, L.x, L.y, L.w, L.h);
          L.rows.forEach((r, i) => {
            const y = L.y + i * L.pitch, on = L.top + i === L.cursor;
            const ic = items && r.id ? items.mini(r.id) : null; if (ic) f.blit(ic.width, ic.height, ic.rgba, L.x + 10, y);   // [t5] (a move row: no icon)
            const nf = h.fitFont(r.name, L.w - 60, ['small', 'smallNarrow']);
            const col = r.moving ? TEXT.red : r.grey ? ui.COL.line : TEXT.dark;      // [bag] MOVE: the item being moved in red
            h.text(f, nf, h.fitText(nf, r.name, L.w - 60), L.x + 24, y - 3, col);
            h.textRight(f, 'smallNarrow', r.count, L.x + L.w - 1, y - 3, col);
            if (on) h.text(f, 'small', '{CURSOR}', L.x + 1, y - 3);
          });
          if (L.empty) h.textCentre(f, 'small', L.empty, L.x + L.w / 2, L.y + L.h / 2 - 8, ui.COL.line);      // (F37) an empty bag says so
          const S = v.side;
          ui.drawWindow(f, S.x, S.y, S.w, S.h);
          const big = items && S.item ? items.icon(S.item) : null;
          if (big) f.blit(big.width, big.height, big.rgba, S.x + (S.w - 24) / 2, S.y + 4);
          else if (S.species) ui.drawIcon(f, S.species, S.x + (S.w - 32) / 2, S.y, { bob: (v.tick >> 4) & 1 });   // [t5] the member (learn / remind)
          if (S.tag) h.textCentre(f, h.fitFont(S.tag, S.w - 2, ['small', 'smallNarrow']), S.tag, S.x + S.w / 2, S.y + 34, S.grey ? ui.COL.line : TEXT.dark);
          if (S.pocket) h.textCentre(f, h.fitFont(S.pocket, S.w - 2, ['small', 'smallNarrow']), h.fitText(h.fitFont(S.pocket, S.w - 2, ['small', 'smallNarrow']), S.pocket, S.w - 2), S.x + S.w / 2, S.y + 50, TEXT.dark);   // (teachy) the ROM pocket name
          if (v.chip) h.chip(f, v.chip, v.chip.label, v.chip.on);
        } else grid(f, v);
        if (v.msg) h.drawMessage(f, v.msg);
        if (v.qty) { const q = v.qty; ui.drawWindow(f, q.x, q.y, q.w, q.h); h.textRight(f, 'normal', q.text, q.x + q.w - 2, q.y - 1); }   // [bag] TOSS: how many
        break;
      }
      case 'deploy': case 'recruit': case 'gain': case 'party': case 'loot': case 'bond' /* [track-b:support] */: case 'box': case 'caught': case 'pc': /* [catch] */ {
        if (v.scene === 'party' && v.partyRom) { OBJ = v.partyRom.open >= 0 && v.partyRom.open < 16 ? new Uint8Array(240 * 160) : null; OBJ_RGB = OBJ ? new Uint8Array(240 * 160 * 3) : null; PREF = null; const done = romParty(f, v); if (done) { if (v.msg && done !== 'msg') h.drawMessage(f, v.msg); break; } }   // [party-rom] SoulGold's own party screen
        bg(f, 0);
        if (v.prepChips) for (const ch of v.prepChips) h.chip(f, ch, ch.label, ch.on);   // [track-b:prep] PREPARATIONS: MAP, ITEMS (the stage name is on the MAP)
        else header(f, v.header, 8, v.count ? 98 : 156);
        if (v.count) { ui.drawWindow(f, 114, 6, 52, 14); h.textCentre(f, 'smallNarrow', v.count, 140, 7); }
        if (v.headRight) h.textRight(f, 'small', v.headRight, 8 + 156 - 4, 7);      // the EXP screen: the turns the stage took, in the VICTORY header
        if (v.phase === 'lv') {                // a level-up page: the member, its stat window, the ROM line
          const G = v.grid, k = v.cells.findIndex((c) => c.on !== false);
          if (k >= 0) cell(f, G.x, G.y, G.w, G.h, v.cells[k], false, v.tick | 0);
          if (v.lvPanel) {
            const P = v.lvPanel, n = P.rows.length;
            ui.drawWindow(f, P.x, P.y, P.w, n * P.pitch + 2);
            P.rows.forEach((r, i) => {
              const y = P.y + i * P.pitch - 2;
              h.text(f, h.fitFont(r.label, 50, ['small', 'smallNarrow']), h.fitText('smallNarrow', r.label, 50), P.x + 2, y);
              h.textRight(f, 'small', String(r.value), P.x + 76, y);
              if (r.rise) h.textRight(f, 'small', '+' + r.rise, P.x + P.w - 3, y, TEXT.red);
            });
          }
          if (v.chip) h.chip(f, v.chip, v.chip.label, true);
          if (v.msg) h.drawMessage(f, v.msg);
          break;
        }
        grid(f, v);
        if (v.foes) {        // a wild battle (F69 / F103): what you are about to fight, each wild Pokemon's ROM icon, name and level, under the squad
          const rowsUsed = Math.ceil(v.cells.length / v.grid.cols), gy = v.grid.y + rowsUsed * v.grid.pitch;
          // [deploy5] more than 4 wild Pokemon (5 after Misty): two rows of 3 when they fit under the squad, so every name reads (one row of 5 leaves 18 px a name).
          // More than fit at once (7+ in two rows, 5+ in one): pages of them, turning by themselves every 2 s with a "1/2" in the corner, so no name is cut
          const two = v.foes.length > 4 && Math.max(gy + 2, SCREEN_H - 62) + 58 <= SCREEN_H, y = Math.max(gy + 2, SCREEN_H - (two ? 62 : 34));
          const cap = two ? 6 : 4, per = two ? 3 : Math.min(v.foes.length, cap), pages = Math.ceil(v.foes.length / cap), W = Math.floor(232 / Math.max(1, per));
          const page = pages > 1 ? (v.tick >> 7) % pages : 0, shown = v.foes.slice(page * cap, page * cap + cap);
          if (two || y + 30 <= SCREEN_H) {
            ui.drawWindow(f, 4, y, 232, two ? 56 : 28);
            shown.forEach((m, j) => {
              const i = page * cap + j, x = 4 + (j % per) * W, yy = y + ((j / per) | 0) * 28;
              ui.drawIcon(f, m.species, x - 2, yy - 2, { bob: ((v.tick >> 4) + i) & 1, clip: [yy - 2, yy + 28], centerIn: [yy - 2, yy + 28] });
              const nf = h.fitFont(m.name, W - 28, ['small', 'smallNarrow']);
              h.text(f, nf, h.fitText(nf, m.name, W - 28), x + 28, yy - 3);
              h.text(f, 'small', m.lv, x + 28, yy + 9);
            });
            if (pages > 1) h.textRight(f, 'small', (page + 1) + '/' + pages, 4 + 232 - 3, y + (two ? 56 : 28) - 13);
          }
        }
        if (v.detail) {      // RECRUIT (F42): the candidate's ROM types, HP and stats, and the moves it would know
          const D = v.detail;
          ui.drawWindow(f, D.x, D.y, D.w, D.h);
          if (art) D.types.forEach((t, k) => { const b = art.typeBadge(t); f.blit(b.width, b.height, b.rgba, D.x + 56 + k * 33, D.y - 1); });       // beside HP, clear of the stat rows
          h.text(f, 'smallNarrow', D.hpLabel, D.x + 1, D.y - 2); h.textRight(f, 'small', String(D.hp), D.x + 46, D.y - 2);
          D.stats.forEach((st, i) => {
            const x = D.x + 2 + (i % 3) * 76, y = D.y + 10 + ((i / 3) | 0) * 12;
            const lf = h.fitFont(st.label, 50, ['small', 'smallNarrow']);
            h.text(f, lf, h.fitText(lf, st.label, 50), x, y); h.textRight(f, 'small', String(st.value), x + 70, y);
          });
          const mvs = D.moves.join('  '), mf = h.fitFont(mvs, D.w - 2, ['small', 'smallNarrow']);
          h.text(f, mf, h.fitText(mf, mvs, D.w - 2), D.x + 1, D.y + 34);
        }
        if (v.full) { const y = SCREEN_H - 18; ui.drawWindow(f, 4, y, 232, 14); h.textCentre(f, 'smallNarrow', v.full.join('  '), 120, y + 1, TEXT.red); }
        if (v.msg && v.scene !== 'caught' && v.scene !== 'pc' /* [catch] its own, below */ && (v.cells.length <= 8 || v.scene !== 'box')) h.drawMessage(f, v.msg);
        if (v.split) {       // the EXP screen's breakdown: a ROM window, one row per member; [tr3-f:F141] four labelled columns (KOs, KO EXP, ASSISTS, ASSIST EXP)
          const S = v.split, n = S.rows.length + 1;
          ui.drawWindow(f, S.x, S.y, S.w, n * S.pitch);
          S.head.forEach((t, k) => h.textCentre(f, 'smallNarrow', t, S.x + S.cols[k], S.y - 2, TEXT.dark, TEXT.shadow));
          S.rows.forEach((r, i) => {
            const y = S.y + (i + 1) * S.pitch - 2;
            h.text(f, h.fitFont(r.name, S.name, ['small', 'smallNarrow']), h.fitText('smallNarrow', r.name, S.name), S.x + 2, y);
            r.cols.forEach((t, k) => h.textCentre(f, 'smallNarrow', t, S.x + S.cols[k], y));
          });
        }
        if (v.scene === 'caught' || v.scene === 'pc') { if (v.msg) h.drawMessage(f, v.msg); if (v.menu) menu(f, v.menu); }   // [catch] NICKNAME? / the PC's notes
        break;
      }
      case 'story': case 'lost': {
        if (!v.inner) bg(f, 0);
        if (v.fade) fadeFrame(f, v.fade);
        if (v.summary) {                       // the loss summary (F80): the stage, the turn, the foes left
          const S = v.summary; ui.drawWindow(f, S.x, S.y, S.w, S.h);
          // one line a row; a row of several pieces (TURN n, FOES LEFT n) is spread across the window, each piece drawn on its own
          S.lines.forEach((ln, i) => {
            const parts = Array.isArray(ln) ? ln : [ln], cw = (S.w - 4) / parts.length;
            parts.forEach((t, k) => { const ft = h.fitFont(t, cw); h.textCentre(f, ft, h.fitText(ft, t, cw), S.x + 2 + cw * k + cw / 2, S.y - 1 + i * 14); });
          });
        }
        if (v.msg) h.drawMessage(f, v.msg, v.msgOpts || null);          // (C2) a defeat line: the speaker's plate and the ROM "more" arrow
        if (v.menu) menu(f, v.menu);
        break;
      }
      default: bg(f, 0);
    }
    if (v.ask) askBox(f, v.ask);
    if (OBJ && !(v.scene === 'party' && v.partyRom)) OBJ = null;
    if (OBJ) {                                                              // [party-fade] the screen fading in: its sprites a frame behind the rest
      const k = v.partyRom.open, bg = openFade(k), ob = k <= 0 ? 16 : openFade(k - 1), one = new Uint8Array(4);
      // a sprite pixel the screen drew over afterwards (the game's text and windows over a sprite of lower priority) is the background's
      for (let p = 0, i = 0; p < OBJ.length; p++, i += 4) {
        const o = OBJ[p] && f.rgba[i] === OBJ_RGB[p * 3] && f.rgba[i + 1] === OBJ_RGB[p * 3 + 1] && f.rgba[i + 2] === OBJ_RGB[p * 3 + 2];
        if (!o && PREF && f.rgba[i] === PREF[i] && f.rgba[i + 1] === PREF[i + 1] && f.rgba[i + 2] === PREF[i + 2]) continue;   // faded already
        one.set(f.rgba.subarray(i, i + 4)); fadeToBlack(one, o ? ob : bg); f.rgba.set(one.subarray(0, 3), i);
      }
      OBJ = null; PREF = null;
    }
    return full(f.rgba);
  }
  /** A NO / YES question: the lines in the ROM message box, the two rows in a ROM window above its right end. */
  function askBox(f, a) { if (!a.noBox) h.drawMessage(f, a.lines); menu(f, a.menu); }   // [party-custom] noBox: the menu alone
  /** CONTINUE's summary (F155): the zone, the place, the story so far, the play time and the party's ROM icons. */
  function summaryBox(f, s, tick) {
    ui.drawWindow(f, s.x, s.y, s.w, s.h);
    const zui = (regions && regions[s.region] && regions[s.region].ui) || ui0;
    const lines = [s.zone, s.place, s.story, s.time].filter(Boolean);
    lines.forEach((ln, i) => { const lf = h.fitFont(ln, s.w - 4, ['small', 'smallNarrow']); h.text(f, lf, h.fitText(lf, ln, s.w - 4), s.x + 2, s.y - 2 + i * 12, i === 0 ? TEXT.red : TEXT.dark); });
    const iy = s.y + s.h - 26;
    s.party.forEach((sp, i) => zui.drawIcon(f, sp, s.x - 4 + i * 20, iy, { bob: ((tick >> 4) + i) & 1, clip: [iy, s.y + s.h + 2], centerIn: [iy, s.y + s.h + 2] }));
  }
  return {
    render,
    said() { const out = [...saidSet]; saidSet.clear(); return out; },
  };
}
