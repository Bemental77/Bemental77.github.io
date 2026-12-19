// pokemonTactics/js/versus_screen.js -- DRAWS VERSUS FROM THE ROM: versus.js view -> 240x160 RGBA.
//
//   const vs = createVersusScreen({ ui });   vs.render(view, stageScreen) -> { width, height, rgba }   vs.said() -> the strings drawn since the last call
//
// EVERY PIXEL IS THE ROM'S, as in campaign_screen.js: the battle background (ui.env), the window ring (ui.drawWindow), the party-menu panels and
// chips (ui.panel), the party icons (ui.drawIcon), the message box and the ROM fonts (frame.js helpers); the room code is the ROM font drawn at twice
// its size (the Arena's online screen does the same); the code entry is the Arena's own in-picture text entry (textentry_screen.js). A match is drawn
// by its stage's screen.js; a lost link or an OUT OF SYNC stop is the ROM message box over it. Words: ROM names in the view, the site's in words.js.
// Pure ES module (browser + Node): no DOM, no timers.

import { Frame, makeHelpers, SCREEN_W, SCREEN_H } from './frame.js';
import { createTextEntryScreen } from '../../pokemonarena/js/textentry_screen.js';

export function createVersusScreen({ ui }) {
  const saidSet = new Set();
  const h = makeHelpers(ui, (s) => { if (saidSet.size < 5000) saidSet.add(s); });
  const TEXT = ui.TEXT;
  const entryScreen = createTextEntryScreen(ui, h);
  const full = (r) => ({ width: SCREEN_W, height: SCREEN_H, rgba: r });

  function header(f, text, x = 8, w = 156) { ui.drawWindow(f, x, 6, w, 14); h.text(f, h.fitFont(text, w - 4), text, x + 2, 5); }
  function menu(f, m) {
    const p = m.pitch || 16;
    ui.drawWindow(f, m.x, m.y, m.w, m.rows.length * p);
    m.rows.forEach((row, i) => {
      h.text(f, h.fitFont(row.label, m.w - 14), row.label, m.x + 12, m.y + i * p + 1);
      if (i === m.cursor) h.text(f, 'normal', '{CURSOR}', m.x + 2, m.y + i * p + 1);
    });
  }
  function cell(f, x, y, w, hh, c, sel, tick) {
    ui.panel(f, x, y, w, hh, c.on ? 'normal' : 'grey', true);           // the fill is the state (picked / not), the ROM ring is the cursor
    if (sel) h.ring(f, x, y, w, hh);
    ui.drawIcon(f, c.species, x + 1, y, { bob: sel && ((tick >> 4) & 1) === 1, clip: [y, y + hh], centerIn: [y, y + hh] });
    const lv = '{LV}' + c.level, lvw = h.width('small', lv);
    h.textRight(f, 'small', lv, x + w - 3, y - 3);
    const nf = h.fitFont(c.name, w - 34 - lvw, ['small', 'smallNarrow']);
    h.text(f, nf, h.fitText(nf, c.name, w - 34 - lvw), x + 32, y - 3);
  }
  /** The ROM font at twice its size (the room code). */
  function big(f, s, cx, y) {
    const t = new Frame();
    const w = h.width('normal', s);
    h.text(t, 'normal', s, 0, 0, TEXT.dark, TEXT.shadow);
    const x0 = Math.floor(cx - w);
    for (let yy = 0; yy < 16; yy++) for (let xx = 0; xx < Math.min(w + 2, 120); xx++) {
      const o = (yy * SCREEN_W + xx) * 4;
      if (!t.rgba[o + 3]) continue;
      f.rect(x0 + xx * 2, y + yy * 2, 2, 2, [t.rgba[o], t.rgba[o + 1], t.rgba[o + 2]]);
    }
  }

  function render(v, stageScreen) {
    if (v.scene === 'battle' && stageScreen) {
      const r = stageScreen.render(v.inner);
      if (!v.overlay) return r;
      const f = new Frame(); f.rgba.set(r.rgba);
      h.drawMessage(f, v.overlay.lines);
      if (v.overlay.menu) menu(f, v.overlay.menu);      // FORFEIT? YES / NO, or a forfeit's REMATCH / TITLE
      return full(f.rgba);
    }
    const f = new Frame();
    if (v.scene === 'entry' && v.entry) { entryScreen.draw(f, v.entry, v.tick | 0); return full(f.rgba); }
    f.rgba.set(ui.env(0).rgba);
    switch (v.scene) {
      case 'menu':
        header(f, v.header, 8, 100);
        ui.drawWindow(f, 150, 6, 82, 14); h.textCentre(f, h.fitFont(v.sub, 78), v.sub, 191, 5);
        menu(f, v.menu);
        break;
      case 'squad': {
        const G = v.grid;
        const head = v.pages > 1 ? '{LEFT}' + v.header + '{RIGHT}' : v.header;
        header(f, head, 8, 100);
        if (v.headOn) h.text(f, 'normal', '{CURSOR}', 1, 5);   // the header is a cursor stop: LEFT / RIGHT change the page
        v.cells.forEach((c, i) => cell(f, G.x + (i % G.cols) * (G.w + 4), G.y + ((i / G.cols) | 0) * G.pitch, G.w, G.h, c, i === v.cursor, v.tick | 0));
        h.chip(f, v.save, v.save.label, v.save.on);
        h.chip(f, v.ready, v.ready.label, v.ready.on);
        break;
      }
      case 'map': header(f, v.header, 8, 156); menu(f, v.menu); break;
      case 'mode': header(f, v.header, 8, 156); menu(f, v.menu); h.drawMessage(f, v.msg); break;   // [vsmodes] the mode's rule under the list
      case 'build': {                                    // [vsmodes] BUILD A SET: the pool page, AUTO and SAVE, the moves of the Pokemon under the cursor
        const G = v.grid;
        header(f, v.pages > 1 ? '{LEFT}' + v.header + '{RIGHT}' : v.header, 8, 100);
        v.cells.forEach((c, i) => cell(f, G.x + (i % G.cols) * (G.w + 4), G.y + ((i / G.cols) | 0) * G.pitch, G.w, G.h, c, i === v.cursor, v.tick | 0));
        h.chip(f, v.save, v.save.label, v.save.on);
        h.chip(f, v.ready, v.ready.label, v.ready.on);
        h.drawMessage(f, v.msg);
        if (v.moves) { const M = ui.R.msg, cw = Math.floor((M.w - 4) / 2); v.moves.forEach((row, li) => row.forEach((name, k) => h.text(f, h.fitFont(name, cw - 4), name, M.x + 2 + k * cw, M.y + 1 + li * 16))); }
        break;
      }
      case 'room': case 'connecting': {
        header(f, v.header, 8, 40);
        ui.drawWindow(f, 70, 6, 162, 32);
        if (v.code) big(f, v.code, 151, 6);
        ui.drawWindow(f, 8, 138, 224, 14);
        h.textCentre(f, h.fitFont(v.status, 220), v.status, 120, 137);
        menu(f, v.menu);
        break;
      }
      case 'notice': h.drawMessage(f, v.msg); menu(f, v.menu); break;
      default: break;
    }
    return full(f.rgba);
  }
  return { render, said() { const out = [...saidSet]; saidSet.clear(); return out; } };
}
