// pokemonTactics/js/tv_screen.js -- DRAWS THE TEACHY TV / HOW TO PLAY (tv.js view; RULES.md "The Teachy TV and HOW TO PLAY") into a 240x160 frame.
//
//   drawTv(f, tv, { ui, h, bg })   tv: campaign.js view.tv (+ campaign_game.js's render-time picture / frame); h: frame.js helpers; bg(f): the
//                                  campaign's ROM background (HOW TO PLAY has no TV picture)
// THE TEACHY TV: the ROM's own TV picture (teachy.js teachyPicture: Ultra Violet's decoded tiles, maps and palettes), the list and a site page in the
// ROM window ring on its screen, the ROM programs' lines in its dark message box in the ROM font. HOW TO PLAY: the same layout on the campaign
// background with the ROM message box. A HOW TO CATCH demo page is the battle frame the game's own renderer drew (campaign_game.js), under a ROM
// window with its caption. Every word: a ROM string (the TV's titles and lines) or a words.js ledger entry (site text, marked SITE GUIDE).
// Pure ES module: no DOM.

import { TV_GEOM } from './tv.js';

export function drawTv(f, tv, { ui, h, bg }) {
  const TEXT = ui.TEXT, L = TV_GEOM.list, P = TV_GEOM.page, B = TV_GEOM.box;
  const teachy = tv.kind === 'teachy' && !!tv.picture;
  /** the two box lines: the TV's dark box (white ROM font) or, on HOW TO PLAY, the ROM message box */
  const box = (lines) => {
    if (!teachy) { h.drawMessage(f, lines); return; }
    lines.forEach((s, i) => { if (s) h.text(f, h.fitFont(s, B.w), h.fitText(h.fitFont(s, B.w), s, B.w), B.x, B.y + i * B.pitch, TEXT.white, TEXT.dark); });
  };
  const back = () => { if (teachy) f.blit(240, 160, tv.picture.rgba, 0, 0); else bg(f); };
  const lines = (ls) => { ui.drawWindow(f, P.x - 4, P.y, P.w + 8, P.lines * P.pitch); ls.forEach((s, i) => h.text(f, h.fitFont(s, P.w), s, P.x, P.y + i * P.pitch - 1, TEXT.dark)); };
  if (tv.mode === 'list') {
    back();
    const V = tv.list;
    ui.drawWindow(f, L.x, L.y, L.w, L.h);
    V.rows.forEach((r, i) => {
      const y = L.y + i * L.pitch - 1;
      if (r.head) { h.textCentre(f, 'small', r.label, L.x + L.w / 2, y + 2, TEXT.red); return; }
      const nf = h.fitFont(r.label, L.w - 14);
      h.text(f, nf, h.fitText(nf, r.label, L.w - 14), L.x + 12, y, TEXT.dark);
      if (r.on) h.text(f, 'normal', '{CURSOR}', L.x + 2, y);
    });
    box(tv.box);
    return;
  }
  if (tv.rom) { back(); ui.drawWindow(f, L.x, L.y, L.w, 16); h.text(f, h.fitFont(tv.rom.title, L.w - 4), tv.rom.title, L.x + 2, L.y - 1, TEXT.dark); box(tv.rom.lines); return; }
  const S = tv.site;
  if (S.demo && tv.frame) {
    const C = TV_GEOM.caption, n = S.lines.length, ch = n * C.pitch + 12;   // the lines, then the page number in the small font
    const y0 = S.demo === 'menu' ? 160 - C.y - ch : C.y;          // the action menu is at the top right: its caption at the bottom; the rest at the top
    f.blit(tv.frame.width, tv.frame.height, tv.frame.rgba, 0, 0);
    ui.drawWindow(f, C.x, y0, C.w, ch);
    S.lines.forEach((s, i) => h.text(f, h.fitFont(s, C.w - 4), s, C.x + 2, y0 + i * C.pitch - 1, TEXT.dark));
    h.text(f, 'smallNarrow', S.num, C.x + 2, y0 + n * C.pitch, TEXT.red);
    return;
  }
  back();
  lines(S.lines);
  box([S.title, S.num]);
}
