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

import { Frame, makeHelpers, SCREEN_W, SCREEN_H } from './frame.js';
import { bldy } from './screen.js';
import { GFX } from '../../pokemonarena/js/world_rom.js';
import { lookPaint } from '../../pokemonarena/js/look_paint.js';
import { trainerFront } from '../../pokemonarena/js/speciesgfx.js';
import { bitmapToRGBA } from '../../pokemonarena/js/gfxcodec.js';
import { createTextEntryScreen } from '../../pokemonarena/js/textentry_screen.js';
import { createSceneArt } from './scene.js';
import { FW } from './world_frlg.js';
// [track-b:promote] begin
import { frameAt } from './promote.js';
// [track-b:promote] end

export const WORLD_SHADE = Object.freeze({ locked: 8 });     // BLDY EVY of a node the story has not reached yet

export function createCampaignScreen({ ui: ui0, titleScreen, world: world0 = null, region = null, regions = null, items = null }) {
  // (zones) a zone on the second ROM draws its own Pokemon (regions[id].ui: drawIcon / sprite) and its own maps (regions[id].world); render() points
  // ui / world at the view's zone. The windows, fonts, the player's look and the emotes are the same in every zone (SoulGold's).
  let ui = ui0, world = world0, ZID = '';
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
    const a = createSceneArt({ ui, h, world, sgWorld: world0, rom: kit ? kit.rom : null, frlg: kit && kit.zoneRom === 'uv' ? FW : null, lookPaint });
    arts.set(ZID, a); return a;
  }
  function story(f, v) {
    const A = artOf();
    if (v.ow) A.draw(f, v.scene === 'card' ? { ...v.ow, fade: { level: 0, target: 0, color: 'black' } } : v.ow, { look: v.look || null });
    if (v.scene === 'card' && v.card) A.card(f, v.card);
    if (v.scene === 'ow') {
      if (v.owMenu) { const rows = v.owMenu.rows, x = 156, w = 80; ui.drawWindow(f, x, 8, w, rows.length * 16); rows.forEach((r, i) => { h.text(f, h.fitFont(r.label, w - 14), r.label, x + 12, 9 + i * 16); if (i === v.owMenu.cursor) h.text(f, 'normal', '{CURSOR}', x + 2, 9 + i * 16); }); }
      if (v.owNote) h.drawMessage(f, [v.owNote]);
    }
    if (v.scene === 'chron' && v.chron) {
      const C = v.chron;
      bg(f, 0);
      ui.drawWindow(f, 8, 6, 224, 14);
      C.tabs.forEach((t, i) => h.textCentre(f, 'normal', t, 64 + i * 112, 5, i === C.tab ? TEXT.red : TEXT.dark));
      ui.drawWindow(f, 8, 28, 224, 124);
      if (!C.rows.length) h.textCentre(f, 'small', h.fitText('small', C.empty, 212), 120, 80);
      C.rows.forEach((r, i) => {
        const y = 29 + i * 20, x = C.tab === 0 ? 34 : 14, w = 232 - x - 8;
        if (C.tab === 0) h.text(f, 'small', String(r.chapter), 22, y + 2, TEXT.red);
        const tf = h.fitFont(r.text, w, ['normal', 'small', 'smallNarrow']);
        h.text(f, tf, h.fitText(tf, r.text, w), x, y);
        if (C.tab === 0 && i === C.cursor) h.text(f, 'normal', '{CURSOR}', 10, y);
      });
    }
  }
  const h = makeHelpers(ui, (s) => { if (saidSet.size < 5000) saidSet.add(s); });
  const TEXT = ui.TEXT;
  const full = (r) => ({ width: SCREEN_W, height: SCREEN_H, rgba: r });

  function bg(f, i) { f.rgba.set(ui.env(i).rgba); }
  function header(f, text, x = 8, w = 156) {
    ui.drawWindow(f, x, 6, w, 14);
    h.text(f, h.fitFont(text, w - 4), text, x + 2, 5);
  }
  function menu(f, m) {
    const p = m.pitch || 16;
    ui.drawWindow(f, m.x, m.y, m.w, m.rows.length * p);
    m.rows.forEach((row, i) => {
      h.text(f, h.fitFont(row.label, m.w - 14), row.label, m.x + 12, m.y + i * p + 1);
      if (i === m.cursor) h.text(f, 'normal', '{CURSOR}', m.x + 2, m.y + i * p + 1);
    });
  }
  function cell(f, x, y, w, hh, c, sel, tick) {
    // a party-menu panel (the ROM's): the FILL is the state (in DEPLOY a member left out is 'grey'), the ROM selection RING is the cursor -- so a
    // left-out member under the cursor still reads as left out
    ui.panel(f, x, y, w, hh, c.on === false ? 'grey' : 'normal', true);
    if (sel) h.ring(f, x, y, w, hh);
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
    if (c.mark) h.textRight(f, 'smallNarrow', c.mark, x + w - 3, y + 7, TEXT.red);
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
  function blitFlip(f, s, dx, dy) {
    if (!s.flipX) { f.blit(s.width, s.height, s.rgba, dx, dy); return; }
    const o = new Uint8Array(s.rgba.length);
    for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) { const a = (y * s.width + x) * 4, b = (y * s.width + (s.width - 1 - x)) * 4; o[b] = s.rgba[a]; o[b + 1] = s.rgba[a + 1]; o[b + 2] = s.rgba[a + 2]; o[b + 3] = s.rgba[a + 3]; }
    f.blit(s.width, s.height, o, dx, dy);
  }
  /** SITE CHOICE (RULES.md "Zones"): a pinned node's 8x8 box drawn as a ring, dark outside and light inside (dimmed while locked). */
  function pinRing(f, b, open) {
    const px = (x, y, c) => { if (x < 0 || y < 0 || x >= SCREEN_W || y >= SCREEN_H) return; const o = (y * SCREEN_W + x) * 4; f.rgba[o] = f.rgba[o + 1] = f.rgba[o + 2] = c; f.rgba[o + 3] = 255; };
    const ring = (x0, y0, x1, y1, c) => { for (let x = x0; x <= x1; x++) { px(x, y0, c); px(x, y1, c); } for (let y = y0; y <= y1; y++) { px(x0, y, c); px(x1, y, c); } };
    ring(b.x - 1, b.y - 1, b.x + b.w, b.y + b.h, 0);
    ring(b.x, b.y, b.x + b.w - 1, b.y + b.h - 1, open ? 248 : 120);
  }
  function worldMap(f, v) {
    f.rgba.set(regionOfView(v).picture.rgba);
    for (const n of v.nodes) if (!n.open) shade(f, n.box, WORLD_SHADE.locked);
    for (const n of v.nodes) if (n.pin) pinRing(f, n.box, n.open);     // a node with no map on the picture (Kanto's forest, Mt. Moon): its box, ringed
    const em = world.emotes[0];
    for (const n of v.nodes) if ((n.next || n.story) && n.open) f.blit(16, 16, em.frames[(v.tick >> 4) % em.frames.length], Math.round(n.cx - 8), n.box.y - 17 - ((v.tick >> 3) & 1));
    if (v.cursorNode >= 0) {
      const b = v.nodes[v.cursorNode].box, d = (v.tick >> 4) & 1;
      f.blit(6, 6, corners.tl, b.x - 4 - d, b.y - 4 - d); f.blit(6, 6, corners.tr, b.x + b.w - 2 + d, b.y - 4 - d);
      f.blit(6, 6, corners.bl, b.x - 4 - d, b.y + b.h - 2 + d); f.blit(6, 6, corners.br, b.x + b.w - 2 + d, b.y + b.h - 2 + d);
    }
    const mk = v.marker, s = walker(mk.species, mk.dir, mk.step, mk.look || null);
    blitFlip(f, s, mk.x - (s.width >> 1), Math.min(mk.y - s.height + 6, SCREEN_H - s.height));     // never cut off by the bottom edge
    header(f, v.header, 8, 120);
  }
  const centerPics = new Map();
  function centerRoom(f, c) {
    const k = ZID + '#' + c.group + '.' + c.num;
    let pic = centerPics.get(k);
    if (!pic) {
      const m = world.map(c.group, c.num);
      const x0 = Math.floor((m.width * 16 - SCREEN_W) / 2), y0 = -24;           // the room under the header, the counter and the nurse in view
      const vw = world.renderView(m, x0, y0, SCREEN_W, SCREEN_H), g = new Frame();
      g.rgba.set(vw.under);
      for (const sp of world.mapSprites(m).filter((x) => x.sprite).sort((a, b) => a.py - b.py)) blitFlip(g, sp.sprite, sp.px - x0, sp.py - y0);
      g.blit(SCREEN_W, SCREEN_H, vw.over, 0, 0);
      pic = g.rgba; centerPics.set(k, pic);
    }
    f.rgba.set(pic);
  }
  function memberCard(f, v) {
    const m = v.member;
    bg(f, 0);
    header(f, v.header, 8, 156);
    ui.drawWindow(f, 10, 30, 64, 64);
    let sp = null; try { sp = ui.sprite(m.species, 'foe', { frame: (v.tick >> 5) & 1 }); } catch (_e) { sp = null; }
    if (sp) f.blit(64, 64, sp.rgba, 10, 30 + sp.yOffset - sp.elevation);
    ui.drawWindow(f, 10, 100, 64, 22);
    h.text(f, h.fitFont(m.name, 62), h.fitText(h.fitFont(m.name, 62), m.name, 62), 11, 98);
    h.text(f, 'small', '{LV}' + m.level, 11, 110);
    ui.drawWindow(f, 88, 30, 142, 82);
    const rows = [{ label: m.hpLabel, value: m.hp + '/' + m.maxHp }, ...m.stats.map((s) => ({ label: s.label, value: String(s.value) }))];
    rows.forEach((r, i) => { h.text(f, h.fitFont(r.label, 80, ['small', 'smallNarrow']), r.label, 90, 28 + i * 13); h.textRight(f, 'small', r.value, 228, 28 + i * 13); });
    ui.drawWindow(f, 6, 130, 158, 26);
    m.moves.slice(0, 4).forEach((mv, k) => {
      const x = 8 + (k % 2) * 78, y = 127 + (k >> 1) * 13;
      const nf = h.fitFont(mv.name, 50, ['smallNarrow']);
      h.text(f, nf, h.fitText(nf, mv.name, 50), x, y);
      h.textRight(f, 'smallNarrow', mv.pp + '/' + mv.maxPp, x + 76, y);
    });
    h.chip(f, v.chip, v.chip.label, true);
  }

  function profile(f, v) {
    bg(f, 0);
    header(f, v.header, 8, 80);
    const d = v.draft;
    ui.drawWindow(f, 8, 26, 64, 64);
    const fr = front(d.front);
    if (fr) f.blit(fr.width, fr.height, fr.rgba, 8, 26);
    if (Number.isInteger(d.gfx)) { const w = walker(0, 'down', [1, 0, 2, 0][(v.tick >> 4) & 3], { gfx: d.gfx, paint: d.paint, hair: d.hair }); blitFlip(f, w, 86 - (w.width >> 1), 92 - w.height); }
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
  function battleIntro(f, it) {
    const fr = front(it.front);
    ui.drawWindow(f, 6, 34, 64, 64);
    if (fr) f.blit(fr.width, fr.height, fr.rgba, 6, 34);
    if (it.name) { ui.drawWindow(f, 6, 106, 64, 14); const nf = h.fitFont(it.name, 62); h.textCentre(f, nf, h.fitText(nf, it.name, 62), 38, 105); }
  }

  function fadeFrame(f, evy) { for (let i = 0; i < f.rgba.length; i += 4) { f.rgba[i] = bldy(f.rgba[i], evy); f.rgba[i + 1] = bldy(f.rgba[i + 1], evy); f.rgba[i + 2] = bldy(f.rgba[i + 2], evy); } }
  /* ---- [track-b] PREPARATIONS' map, the PROMOTION scene, the supports page ---- */
  function prepMap(f, v) {
    if (v.inner && v.inner.status) return;                       // a unit's STATUS screen fills the picture
    const hw = 156;
    ui.drawWindow(f, 8, 6, hw, 14);
    const t = v.formation + ' ' + v.header, tf = h.fitFont(t, hw - 4, ['normal', 'narrow', 'small', 'smallNarrow']);
    h.text(f, tf, h.fitText(tf, t, hw - 4), 10, 5);
    if (!v.inner || !v.inner.status) for (const ch of v.chips) h.chip(f, ch, ch.label, ch.on);
    if (v.hold) { h.ring(f, v.hold.x, v.hold.y, 16, 16); h.ring(f, v.hold.x + 1, v.hold.y + 1, 14, 14); }
    if (v.msg) h.drawMessage(f, v.msg);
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

  function render(v, stageScreen, entry = null) {
    useView(v);
    if (entry) { const f = new Frame(); entryScreen.draw(f, entry, v.tick | 0); return full(f.rgba); }
    if (v.scene === 'title') return titleScreen.render({ scene: 'title', tick: v.tick, title: v.title });
    if ((v.scene === 'battle' || v.scene === 'quick') && stageScreen) {
      const r = stageScreen.render(v.inner);
      if (!v.intro) return r;
      const f = new Frame(); f.rgba.set(r.rgba); battleIntro(f, v.intro); return full(f.rgba);
    }
    let f = new Frame();
    if (v.inner && stageScreen) { const r = stageScreen.render(v.inner); f.rgba.set(r.rgba); }
    switch (v.scene) {
      case 'ow': case 'card': case 'chron': story(f, v); break;
      case 'zone': {                                                        // CHOOSE A STARTING ZONE: the zones, the highlighted one's world picture + starters
        bg(f, 0);
        header(f, v.header, 8, 224);
        const Z = v.zoneGeom;
        for (const z of v.zones) {
          ui.panel(f, Z.x, z.y, Z.w, Z.pitch - 4, z.on ? 'sel' : 'normal', true);
          h.text(f, h.fitFont(z.label, Z.w - 14), z.label, Z.x + 12, z.y - 3, z.on ? TEXT.red : TEXT.dark);
          const sf = h.fitFont(z.sub, Z.w - 14, ['small', 'smallNarrow']);
          h.text(f, sf, h.fitText(sf, z.sub, Z.w - 14), Z.x + 12, z.y + 9);
          if (z.on) h.text(f, 'normal', '{CURSOR}', Z.x + 2, z.y - 3);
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
          if (s.on) { ui.panel(f, s.x - 6, s.y - 6, s.w + 12, s.h + 12, 'sel', true); h.ring(f, s.x - 6, s.y - 6, s.w + 12, s.h + 12); } else ui.drawWindow(f, s.x, s.y, s.w, s.h);
          let sp = null; try { sp = ui.sprite(s.species, 'foe', { frame: s.on ? ((v.tick >> 5) & 1) : 0 }); } catch (_e) { sp = null; }
          if (sp) f.blit(64, 64, sp.rgba, s.x, s.y - 4 + sp.yOffset - sp.elevation);
          h.textCentre(f, h.fitFont(s.name, s.w), s.name, s.x + s.w / 2, s.y + 54, s.on ? TEXT.red : TEXT.dark);
        }
        if (v.msg) h.drawMessage(f, v.msg);
        if (v.menu) menu(f, v.menu);
        break;
      }
      case 'world': {
        worldMap(f, v);
        if (v.menu) {
          const g = v.menu;
          ui.drawWindow(f, g.x, g.y, g.w, v.menu.rows.length * g.pitch);
          v.menu.rows.forEach((r, i) => {
            const y = g.y + i * g.pitch + 1;
            if (r.id === 'stage') {
              h.text(f, 'normal', r.no, g.x + 12, y);
              const lw = g.w - 24 - (r.clear ? 22 : 0), lf = h.fitFont(r.label, lw);
              h.text(f, lf, h.fitText(lf, r.label, lw), g.x + 22, y);
              if (r.clear) h.textRight(f, 'smallNarrow', r.clear, g.x + g.w - 1, y + 2, TEXT.red);
            } else { const lf = h.fitFont(r.label, g.w - 14); h.text(f, lf, h.fitText(lf, r.label, g.w - 14), g.x + 12, y); }
            if (i === g.cursor) h.text(f, 'normal', '{CURSOR}', g.x + 2, y);
          });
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
      case 'prepmap': prepMap(f, v); break;
      case 'promote': promote(f, v); break;
      // [track-b] end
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
      case 'bag': {                                                         // (items track) the BAG: ROM item icons, names, counts; the ROM description below
        bg(f, 0);
        header(f, v.header, 8, 150);
        if (v.list) {
          const L = v.list;
          ui.drawWindow(f, L.x, L.y, L.w, L.h);
          L.rows.forEach((r, i) => {
            const y = L.y + i * L.pitch, on = L.top + i === L.cursor;
            const ic = items && items.mini(r.id); if (ic) f.blit(ic.width, ic.height, ic.rgba, L.x + 10, y);
            const nf = h.fitFont(r.name, L.w - 60, ['small', 'smallNarrow']);
            h.text(f, nf, h.fitText(nf, r.name, L.w - 60), L.x + 24, y - 3, r.grey ? ui.COL.line : TEXT.dark);
            h.textRight(f, 'smallNarrow', r.count, L.x + L.w - 1, y - 3, r.grey ? ui.COL.line : TEXT.dark);
            if (on) h.text(f, 'small', '{CURSOR}', L.x + 1, y - 3);
          });
          const S = v.side;
          ui.drawWindow(f, S.x, S.y, S.w, S.h);
          const big = items && S.item ? items.icon(S.item) : null;
          if (big) f.blit(big.width, big.height, big.rgba, S.x + (S.w - 24) / 2, S.y + 4);
          if (S.tag) h.textCentre(f, h.fitFont(S.tag, S.w - 2, ['small', 'smallNarrow']), S.tag, S.x + S.w / 2, S.y + 34, S.grey ? ui.COL.line : TEXT.dark);
          if (v.chip) h.chip(f, v.chip, v.chip.label, v.chip.on);
        } else grid(f, v);
        if (v.msg) h.drawMessage(f, v.msg);
        break;
      }
      case 'deploy': case 'recruit': case 'gain': case 'party': case 'loot': case 'bond' /* [track-b:support] */: {
        bg(f, 0);
        if (v.foes) {        // a wild battle: the header holds the wild Pokemon's party icons
          ui.drawWindow(f, 8, 6, 98, 14);
          v.foes.forEach((m, i) => ui.drawIcon(f, m.species, 6 + i * 25, 6, { bob: ((v.tick >> 4) + i) & 1, clip: [2, 22], centerIn: [4, 22] }));
        } else if (v.prepChips) for (const ch of v.prepChips) h.chip(f, ch, ch.label, ch.on);   // [track-b:prep] PREPARATIONS: MAP, ITEMS (the stage name is on the MAP)
        else header(f, v.header, 8, v.scene === 'deploy' ? 98 : 156);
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
        if (v.split) {       // the EXP screen's breakdown: a ROM window, one row per member, KO and ASSIST columns
          const S = v.split, n = S.rows.length + 1, c1 = S.x + 120, c2 = S.x + 182;
          ui.drawWindow(f, S.x, S.y, S.w, n * S.pitch);
          h.textCentre(f, 'smallNarrow', S.head[0], c1, S.y - 2); h.textCentre(f, 'smallNarrow', S.head[1], c2, S.y - 2);
          S.rows.forEach((r, i) => {
            const y = S.y + (i + 1) * S.pitch - 2;
            h.text(f, h.fitFont(r.name, 90, ['small', 'smallNarrow']), h.fitText('smallNarrow', r.name, 90), S.x + 2, y);
            h.textCentre(f, 'smallNarrow', r.ko, c1, y); h.textCentre(f, 'smallNarrow', r.assist, c2, y);
          });
        }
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
        if (v.msg) h.drawMessage(f, v.msg);
        if (v.menu) menu(f, v.menu);
        break;
      }
      default: bg(f, 0);
    }
    return full(f.rgba);
  }
  return {
    render,
    said() { const out = [...saidSet]; saidSet.clear(); return out; },
  };
}
