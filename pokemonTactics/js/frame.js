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

export const SCREEN_W = 240, SCREEN_H = 160;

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
 *   chip(f, r, label, on)   a ROM party-menu panel with a centred label
 */
export function makeHelpers(ui, say = () => {}) {
  const TEXT = ui.TEXT, A = ui.assets, R = ui.R;
  const textbox = A.get('textbox.message');
  const boxRGBA = A.rgba(textbox, { transparent0: false });
  const text = (f, font, s, x, y, fg, sh) => { say(String(s)); f.blitRoles(A.drawText(font, ui.safeText(String(s))), x, y, fg || TEXT.dark, sh === undefined ? TEXT.shadow : sh); };
  const width = (font, s) => ui.measure(font, String(s));
  const textRight = (f, font, s, rx, y, fg, sh) => text(f, font, s, rx - width(font, s), y, fg, sh);
  const textCentre = (f, font, s, cx, y, fg, sh) => text(f, font, s, cx - Math.floor(width(font, s) / 2), y, fg, sh);
  const fitFont = (s, maxPx, fonts = ['normal', 'narrow', 'smallNarrow']) => ui.fitFont(String(s), maxPx, fonts);
  const fitText = (font, s, maxPx) => { let t = ui.safeText(String(s)); while (t.length > 0 && width(font, t) > maxPx) t = t.slice(0, -1); return t; };
  function drawMessage(f, lines) {
    f.blit(240, 48, boxRGBA, 0, 112);
    f.rect(R.msg.x, R.msg.y, R.msg.w, R.msg.h, TEXT.white);
    (lines || []).forEach((ln, i) => { if (ln) text(f, fitFont(ln, R.msg.w - 4), ln, R.msg.x + 2, R.msg.y + 1 + i * 16); });
  }
  const chip = (f, r, label, on) => { ui.panel(f, r.x, r.y, r.w, r.h, on ? 'sel' : 'normal', true); textCentre(f, fitFont(label, r.w - 6), label, r.x + r.w / 2, r.y, TEXT.dark, TEXT.shadow); };
  return Object.freeze({ text, textRight, textCentre, width, fitFont, fitText, drawMessage, chip, msgPx: R.msg.w - 4, SCREEN_W, SCREEN_H });
}
