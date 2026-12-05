// pokemonarena/js/trophies_screen.js -- draws THE TROPHY CASE (trophies_hub.js view -> pixels).
//
// Pure ES module (browser + Node): no DOM, no timers. hub_screen.js hands it the frame `f` and its helpers `h` (pokemonarena/INAPP.md "The app interface").
//
// EVERY PIXEL IS THE ROM'S: the party-menu teal, the ROM's 6 px window ring, the ROM's party-menu chip (normal / selected / grey), the ROM fonts, the ROM message box, and each trophy's
// picture, which is the ROM's own ICON of the item trophies.js names (trophies_art.js decodes it the first time it is drawn, and keeps it). Nothing is drawn by hand, recoloured or scaled.
// A trophy not earned yet is the grey chip with the ROM font's "?" on it: its picture is not shown until it is earned.
//
//   render(f, view)    draw a trophies view
//   measure(f, view)   draw it and say what was written: [{ what, s, font, px, max, cut }] for EVERY text (the test checks that each fits its room)

import { itemIcon } from './trophies_art.js';
import { TPG, cellRect } from './trophies_hub.js';

export const FONTS = Object.freeze(['normal', 'narrow', 'smallNarrow']);

export function createScreen(ui, h) {
  const TEXT = ui.TEXT, COL = ui.COL, R = ui.R;
  let probe = null;
  const icons = new Map();
  /** A trophy's picture: the ROM item icon, decoded once (null when the ROM has none there: nothing is drawn). */
  function icon(item) {
    if (icons.has(item)) return icons.get(item);
    let v = null;
    try { v = itemIcon(ui.rom, item); } catch (_e) { v = null; }
    icons.set(item, v);
    return v;
  }
  function t(f, o) {
    const s = ui.safeText(String(o.s === undefined || o.s === null ? '' : o.s));
    const fonts = o.fonts || [o.font || 'normal'];
    const font = o.max ? h.fitFont(s, o.max, fonts) : fonts[0];
    const full = h.width(font, s);
    let shown = s, px = full;
    if (o.max && full > o.max) { shown = h.fitText(font, s, o.max); px = h.width(font, shown); }
    const x = Math.floor(o.align === 'right' ? o.x - px : o.align === 'centre' ? o.x - px / 2 : o.x);
    h.text(f, font, shown, x, o.y, o.fg, o.sh);
    if (probe) probe.push({ what: o.what || 'text', s, font, px: full, max: o.max === undefined ? null : o.max, cut: shown !== s });
    return { font, px, x };
  }
  function message(f, view) {
    const lines = view.msg || ['', ''];
    h.drawMessage(f, lines.map((ln) => ui.safeText(String(ln || ''))));
    if (probe) lines.forEach((ln) => probe.push({ what: 'msg', s: ln, font: 'normal', px: ln ? h.width('normal', ui.safeText(ln)) : 0, max: R.msg.w - 4, cut: false }));
  }
  function draw(f, view) {
    const v = view.trophies; if (!v) return;
    f.rect(0, 0, h.SCREEN_W, h.SCREEN_H, ui.partyArt().bg);
    const onTeal = { fg: TEXT.white, sh: TEXT.dark };
    const cw = v.count ? h.width('normal', v.count) + 8 : 0;
    t(f, { s: v.title, x: TPG.strip.title.x, y: TPG.strip.title.y, max: TPG.strip.count.right - cw - TPG.strip.title.x, fonts: FONTS, ...onTeal, what: 'title' });
    if (v.count) t(f, { s: v.count, x: TPG.strip.count.right, y: TPG.strip.count.y, align: 'right', ...onTeal, what: 'count' });
    const W = TPG.win;
    ui.drawWindow(f, W.x, W.y, W.w, W.h);
    if (v.state !== 'ready') {
      const line = v.state === 'loading' ? 'LOADING...' : v.state === 'none' ? 'NO TRAINER YET' : 'NO STORAGE HERE';
      t(f, { s: line, x: W.x + W.w / 2, y: W.y + 34, align: 'centre', max: W.w - 8, fonts: FONTS, what: 'state' });
      message(f, view);
      return;
    }
    v.cells.forEach((c, i) => {
      const r = cellRect(i);
      ui.panel(f, r.x + 1, r.y + 1, r.w - 2, r.h - 2, c.on ? 'sel' : c.earned ? 'normal' : 'grey', true);
      if (c.earned) { const ic = icon(c.item); if (ic) f.blit(ic.width, ic.height, ic.rgba, r.x + 2, r.y + 1); }
      else t(f, { s: '?', x: r.x + r.w / 2, y: r.y + 4, align: 'centre', fg: COL.line, sh: TEXT.shadow, what: 'locked' });
    });
    if (v.foot) {
      const st = v.foot.status ? t(f, { s: v.foot.status, x: TPG.foot.right, y: TPG.foot.y + 3, align: 'right', font: 'small', fg: COL.line, what: 'foot status' }) : { px: 0 };
      t(f, { s: v.foot.name, x: TPG.foot.x, y: TPG.foot.y, max: TPG.foot.right - TPG.foot.x - st.px - 6, fonts: FONTS, what: 'foot name' });
    }
    message(f, view);
  }
  return {
    render(f, view) { draw(f, view); },
    measure(f, view) { probe = []; try { draw(f, view); return probe; } finally { probe = null; } },
    /** (tests) how many icons were decoded so far. */
    cacheSize: () => icons.size,
  };
}
