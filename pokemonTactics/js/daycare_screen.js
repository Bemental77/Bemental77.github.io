// pokemonTactics/js/daycare_screen.js -- DRAWS THE DAY-CARE (daycare_menu.js view; RULES.md "The Day Care") into a 240x160 frame: the
// campaign's ROM background; the Pokemon left there in a ROM window (their ROM icons, names, levels); the party (or the Day-Care's Pokemon) to
// choose from in a ROM window with the ROM cursor; the ROM's lines in the ROM message box; YES / NO. Pure ES module: no DOM.
//
//   drawDayCare(f, v, { ui, h, bg, tick })

export function drawDayCare(f, v, { ui, h, bg, tick = 0 }) {
  const TEXT = ui.TEXT, G = v.geom;
  const icon = (sp, x, y) => { if (sp > 0) ui.drawIcon(f, sp, x, y, { clip: true }); };
  bg(f);
  if (v.care.length) {
    const C = G.care;
    ui.drawWindow(f, C.x, C.y, C.w, v.care.length * C.pitch + 8);
    v.care.forEach((m, i) => {
      const y = C.y + 4 + i * C.pitch;
      icon(m.species, C.x + 2, y - 4);
      const nf = h.fitFont(m.name, C.w - 40, ['normal', 'narrow', 'smallNarrow']);
      h.text(f, nf, h.fitText(nf, m.name, C.w - 40), C.x + 34, y, TEXT.dark);
      h.text(f, 'smallNarrow', m.level, C.x + 34, y + 14, TEXT.dark);
    });
  }
  if (v.list) {
    const L = v.list, n = Math.min(L.shown, L.rows.length);
    ui.drawWindow(f, L.x, L.y, L.w, n * L.pitch + 8);
    for (let i = L.top; i < L.top + n; i++) {
      const r = L.rows[i], y = L.y + 3 + (i - L.top) * L.pitch;
      const rf = h.fitFont(r.name, L.w - 52, ['normal', 'narrow', 'smallNarrow']);
      h.text(f, rf, h.fitText(rf, r.name, L.w - 52), L.x + 12, y, TEXT.dark);
      if (r.level) h.textRight(f, 'smallNarrow', r.level, L.x + L.w - 6, y + 2, TEXT.dark);
      if (i === L.cur) h.text(f, 'normal', '{CURSOR}', L.x + 2, y, TEXT.dark);
    }
  }
  if (v.lines.length) h.drawMessage(f, v.lines, { more: !!v.more, tick });
  if (v.ask) {
    ui.drawWindow(f, v.ask.x, v.ask.y, 52, 32);
    h.text(f, 'normal', v.ask.yes, v.ask.x + 12, v.ask.y + 1, TEXT.dark); h.text(f, 'normal', v.ask.no, v.ask.x + 12, v.ask.y + 17, TEXT.dark);
    h.text(f, 'normal', '{CURSOR}', v.ask.x + 2, v.ask.y + 1 + v.ask.cur * 16, TEXT.dark);
  }
}
