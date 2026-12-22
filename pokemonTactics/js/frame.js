// pokemonTactics/js/frame.js -- the 240x160 frame and the text / window helpers every Tactics screen draws with.
//
// COPIED, NOT IMPORTED: `Frame` is a private class of pokemonarena/js/hub_screen.js (lines 28-58; battle_ui.js:155 has another), and the helpers `h`
// (text, textRight, textCentre, width, fitFont, fitText, drawMessage, chip) are built inside createHubScreen (hub_screen.js:60-67,102-106,160-166). The
// Arena exports neither, and Tactics may not edit pokemonarena/ (plan.md "Reuse table": "Frame + h helpers ... copy"). Behaviour is the same; the only
// change is that every text call goes through `say` so the screen can record what it drew (words.js: the rule audit checks that every word on the
// picture is the ROM's or is listed in words.js).
//
// Pure ES module (browser + Node): no DOM, no timers. Every pixel drawn through these helpers comes from the ROM through `ui` (battle_ui.js
// createBattleUi): the fonts, the window ring, the message box, the party-menu chips. The only colours named are ui.TEXT (the ROM text palette).

import { drawGlyphs } from '../../pokemonarena/js/uiassets.js';   // [mart] the money sign's glyph

export const SCREEN_W = 240, SCREEN_H = 160;
/** [mart] The ROM font's money sign: Generation III character 0xB7, the "$" of the ROM's shop and prize strings (mart.js romFill writes it as "$";
 *  the Arena's text encoder has no ASCII for it, so text() draws it as its own glyph). */
export const GLYPH_DOLLAR = 0xb7;

// (every coordinate is taken as a WHOLE pixel: a half pixel -- the centre of an odd-width chip -- would otherwise address the buffer two channels off and smear the colours)
export class Frame {
  constructor() { this.width = SCREEN_W; this.height = SCREEN_H; this.rgba = new Uint8Array(SCREEN_W * SCREEN_H * 4); }
  rect(x0, y0, w, h, c) {
    x0 = Math.floor(x0); y0 = Math.floor(y0); w = Math.floor(w); h = Math.floor(h);
    for (let y = Math.max(0, y0); y < Math.min(this.height, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(this.width, x0 + w); x++) {
      const o = (y * this.width + x) * 4; this.rgba[o] = c[0]; this.rgba[o + 1] = c[1]; this.rgba[o + 2] = c[2]; this.rgba[o + 3] = 255;
    }
  }
  blit(sw, sh, src, dx, dy) {
    dx = Math.floor(dx); dy = Math.floor(dy);
    for (let y = 0; y < sh; y++) {
      const Y = dy + y; if (Y < 0 || Y >= this.height) continue;
      for (let x = 0; x < sw; x++) {
        const X = dx + x; if (X < 0 || X >= this.width) continue;
        const s = (y * sw + x) * 4; if (src[s + 3] === 0) continue;
        const o = (Y * this.width + X) * 4; this.rgba[o] = src[s]; this.rgba[o + 1] = src[s + 1]; this.rgba[o + 2] = src[s + 2]; this.rgba[o + 3] = 255;
      }
    }
  }
  blitRoles(bm, dx, dy, fg, shadow) {
    dx = Math.floor(dx); dy = Math.floor(dy);
    for (let y = 0; y < bm.height; y++) {
      const Y = dy + y; if (Y < 0 || Y >= this.height) continue;
      for (let x = 0; x < bm.width; x++) {
        const v = bm.pixels[y * bm.width + x]; if (!v) continue;
        const X = dx + x; if (X < 0 || X >= this.width) continue;
        const c = v === 1 ? fg : shadow; if (!c) continue;
        const o = (Y * this.width + X) * 4; this.rgba[o] = c[0]; this.rgba[o + 1] = c[1]; this.rgba[o + 2] = c[2]; this.rgba[o + 3] = 255;
      }
    }
  }
}

/**
 * The helpers `h` (hub_screen.js's, copied). `say(s)` is called with every string drawn (the screen records them for the rule audit); it returns nothing.
 *   text / textRight / textCentre (f, font, s, x, y, fg?, shadow?)   width(font, s)   fitFont(s, maxPx, fonts?)   fitText(font, s, maxPx)
 *   drawMessage(f, lines)   the ROM battle message box across the bottom 48 px, up to two lines
 *   chip(f, r, label, on)   a ROM party-menu panel with a centred label (on: + the ROM selection ring and {CURSOR} arrow)
 *   ring(f, x, y, w, h)     the ROM's selected-button ring (the bank-2 CANCEL's red outline) around any rect
 */
/** [darkui] the UI pieces' hook: dark_ui.js sets run to mark what a piece draws (the message box) as chrome; by default it just draws */
export const UI_HOOK = { run: (fn) => fn() };
export function makeHelpers(ui, say = () => {}) {
  const TEXT = ui.TEXT, A = ui.assets, R = ui.R;
  const textbox = A.get('textbox.message');
  const boxRGBA = A.rgba(textbox, { transparent0: false });
  // [mart] begin -- a string holding "$" is drawn piecewise: the pieces in the ROM font, the money sign as glyph 0xB7 of the same font
  const dollar = (font) => { const F = A.font(font); return { bm: drawGlyphs(F, [GLYPH_DOLLAR]), adv: F.width(GLYPH_DOLLAR) + F.info.letterSpacing }; };
  const width = (font, s) => { s = String(s); return s.indexOf('$') < 0 ? ui.measure(font, s) : s.split('$').reduce((a, p, i) => a + (i ? dollar(font).adv : 0) + (p ? ui.measure(font, p) : 0), 0); };
  const text = (f, font, s, x, y, fg, sh) => {
    s = String(s); say(s);
    const draw = (p, X) => f.blitRoles(A.drawText(font, ui.safeText(p)), X, y, fg || TEXT.dark, sh === undefined ? TEXT.shadow : sh);
    if (s.indexOf('$') < 0) { draw(s, x); return; }
    let X = x;
    s.split('$').forEach((p, i) => {
      if (i) { const d = dollar(font); f.blitRoles(d.bm, X, y, fg || TEXT.dark, sh === undefined ? TEXT.shadow : sh); X += d.adv; }
      if (p) { draw(p, X); X += ui.measure(font, p); }
    });
  };
  // [mart] end
  const textRight = (f, font, s, rx, y, fg, sh) => text(f, font, s, rx - width(font, s), y, fg, sh);
  const textCentre = (f, font, s, cx, y, fg, sh) => text(f, font, s, cx - Math.floor(width(font, s) / 2), y, fg, sh);
  const fitFont = (s, maxPx, fonts = ['normal', 'narrow', 'smallNarrow']) => (String(s).indexOf('$') < 0 ? ui.fitFont(String(s), maxPx, fonts) : fonts.find((fo) => width(fo, s) <= maxPx) || fonts[fonts.length - 1]);   // [mart] ("$")
  const fitText = (font, s, maxPx) => { let t = ui.safeText(String(s)); while (t.length > 0 && width(font, t) > maxPx) t = t.slice(0, -1); return t; };
  // THE ROM's "more text" ARROW (the battle message box's: 8x8 4bpp at ROM 0xf2c688, index 2 = the dark text colour, the rest its BGR555 0x000e red;
  // the same bytes and rule as battle_ui.js arrowRGBA, which the Arena does not export) and its bob
  const ARROW_BOB = [0, 0, 0, 0, 0, -1, -1, -1, -1, 0, 0, 0, 0, 0, 1, 1, 1, 1];
  const arrow = (() => {
    const rom = ui.rom; if (!rom || rom.length < 0xf2c688 + 32) return null;
    const out = new Uint8Array(8 * 8 * 4), fill = [14 << 3 | 14 >> 2, 0, 0];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const b = rom[0xf2c688 + y * 4 + (x >> 1)], v = (x & 1) ? b >> 4 : b & 15, d = (y * 8 + x) * 4;
      if (v === 0) continue;
      const col = v === 2 ? TEXT.dark : fill; out[d] = col[0]; out[d + 1] = col[1]; out[d + 2] = col[2]; out[d + 3] = 255;
    }
    return out;
  })();
  /** opts: { more: the ROM arrow after the last line (the box waits for A), tick, who: the speaker's name on a ROM window plate over the box, slide,
   *  top: the box at the TOP of the picture (the speaker stands where the bottom box would cover them) }. */
  function drawMessage(f, lines, opts = null) {
    const o = opts || {}, by = (o.top ? 0 : 112) + (o.slide | 0), dy = by - 112;   // [uianim] slide: the box this far below its place (UI ANIMATIONS)
    f.blit(240, 48, boxRGBA, 0, by);
    f.rect(R.msg.x, R.msg.y + dy, R.msg.w, R.msg.h, TEXT.white);
    const ls = lines || [];
    ls.forEach((ln, i) => { if (ln) text(f, fitFont(ln, R.msg.w - 4), ln, R.msg.x + 2, R.msg.y + dy + 1 + i * 16); });
    if (o.more && arrow) {
      let li = -1; for (let i = ls.length - 1; i >= 0; i--) if (ls[i]) { li = i; break; }
      if (li >= 0) f.blit(8, 8, arrow, Math.min(R.msg.x + R.msg.w - 9, R.msg.x + 2 + width(fitFont(ls[li], R.msg.w - 4), ls[li]) + 1), R.msg.y + dy + 1 + li * 16 + 4 + ARROW_BOB[((o.tick | 0) % 18 + 18) % 18]);
    }
    if (o.who) {
      // who: a string, or [ROM class, ROM name] drawn as two ROM strings side by side
      const parts = (Array.isArray(o.who) ? o.who : [o.who]).filter(Boolean).map(String);
      const all = parts.join(' '), nf = fitFont(all, 150), gap = 4;
      const w = Math.min(160, parts.reduce((a, p, i) => a + width(nf, p) + (i ? gap : 0), 0) + 6), py = o.top ? 48 + 8 : 112 - 6 - 14;
      ui.drawWindow(f, 8, py, w, 14);
      let x = 11;
      for (const p of parts) { const t = fitText(nf, p, 156 - (x - 11)); if (!t) break; text(f, nf, t, x, py - 1, TEXT.dark); x += width(nf, t) + gap; }
    }
  }
  // THE SELECTION RING: the ROM's own SELECTED button -- the party menu's CANCEL in palette bank 2 (ui.partyArt().cancel.selected, 56x16; its box is
  // x 3..55, y 0..15 of that cut): a 2-px ring in palette index 13 (red in bank 2). Only the ring pixels are kept, 9-sliced (4-px corners) onto any
  // rect's own border, so a choice under the cursor reads as the ROM marks it -- not only as a lighter fill.
  const SEL = (() => {
    const src = ui.partyArt().cancel.selected, SW = 56, X0 = 3;
    const at = (x, y) => (y * SW + x) * 4, k = at(20, 0), red = [src[k], src[k + 1], src[k + 2]];
    const isRed = (x, y) => { const o = at(X0 + x, y); return !!src[o + 3] && src[o] === red[0] && src[o + 1] === red[1] && src[o + 2] === red[2]; };
    return { isRed, red, BW: 53, BH: 16 };
  })();
  const ring = (f, x, y, w, hh) => {
    const C = 4;
    for (let yy = 0; yy < hh; yy++) for (let xx = 0; xx < w; xx++) {
      const sx = xx < C ? xx : xx >= w - C ? SEL.BW - (w - xx) : C + ((xx - C) % (SEL.BW - 2 * C));
      const sy = yy < C ? yy : yy >= hh - C ? SEL.BH - (hh - yy) : C + ((yy - C) % (SEL.BH - 2 * C));
      if (SEL.isRed(sx, sy)) f.rect(x + xx, y + yy, 1, 1, SEL.red);
    }
  };
  // a chip under the cursor: the 'sel' panel, the ROM ring AND the ROM {CURSOR} arrow (the one every list menu uses)
  const chip = (f, r, label, on) => {
    ui.panel(f, r.x, r.y, r.w, r.h, on ? 'sel' : 'normal', true);
    if (on) { ring(f, r.x, r.y, r.w, r.h); text(f, 'normal', '{CURSOR}', r.x + 3, r.y); }
    const lw = on ? r.w - 16 : r.w - 6;
    textCentre(f, fitFont(label, lw), label, r.x + (on ? 5 : 0) + r.w / 2, r.y, TEXT.dark, TEXT.shadow);
  };
  /** (fish) one ROM glyph by its code, for a character the shared charset has no letter for (the fishing dot, 0xAF) */
  const glyph = (f, font, code, x, y, fg, sh) => f.blitRoles(drawGlyphs(A.font(font), [code & 0x1ff]), x, y, fg || TEXT.dark, sh === undefined ? TEXT.shadow : sh);
  const drawMessageUI = (f, lines, opts = null) => UI_HOOK.run(() => drawMessage(f, lines, opts));   // [darkui] the message box is a UI piece
  return Object.freeze({ text, textRight, textCentre, width, fitFont, fitText, drawMessage: drawMessageUI, chip, ring, glyph, msgPx: R.msg.w - 4, SCREEN_W, SCREEN_H });
}
