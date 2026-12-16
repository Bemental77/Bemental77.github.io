// pokemonTactics/js/campaign_screen.js -- DRAWS THE CAMPAIGN'S OWN SCREENS FROM THE ROM: campaign.js view -> 240x160 RGBA.
//
//   const cs = createCampaignScreen({ ui, art, titleScreen });     // titleScreen: the quick battle's screen.js (its title picture is reused)
//   cs.render(view, stageScreen)                                    // stageScreen: the live stage's screen.js (null when no stage is up)
//
// EVERY PIXEL IS THE ROM'S, as in screen.js: the battle backgrounds (ui.env), the front sprites of the starters (ui.sprite), the party icons
// (ui.drawIcon), the party-menu panels (ui.panel), the window ring (ui.drawWindow), the message box and the fonts (frame.js helpers). A stage's map,
// units and windows are drawn by that stage's own screen.js. Words: ROM names (species, map sections) come in the view, the site's in words.js.
// Pure ES module (browser + Node): no DOM, no timers.

import { Frame, makeHelpers, SCREEN_W, SCREEN_H } from './frame.js';

export function createCampaignScreen({ ui, titleScreen, items = null }) {
  const saidSet = new Set();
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
    // a party-menu panel (the ROM's): the cursor's is 'sel'; in DEPLOY a member left out is 'grey'
    ui.panel(f, x, y, w, hh, sel ? 'sel' : c.on === false ? 'grey' : 'normal', true);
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
  }
  function grid(f, v) {
    const G = v.grid;
    v.cells.forEach((c, i) => cell(f, G.x + (i % G.cols) * (G.w + 4), G.y + ((i / G.cols) | 0) * G.pitch, G.w, G.h, c, i === v.cursor, v.tick | 0));
    if (v.chip) h.chip(f, v.chip, v.chip.label, v.cursor === v.cells.length);
  }

  function render(v, stageScreen) {
    if (v.scene === 'title') return titleScreen.render({ scene: 'title', tick: v.tick, title: v.title });
    if ((v.scene === 'battle' || v.scene === 'quick') && stageScreen) return stageScreen.render(v.inner);
    let f = new Frame();
    if (v.inner && stageScreen) { const r = stageScreen.render(v.inner); f.rgba.set(r.rgba); }
    switch (v.scene) {
      case 'starter': {
        bg(f, 0);
        header(f, v.header, 8, 224);
        for (const s of v.starters) {
          if (s.on) ui.panel(f, s.x - 6, s.y - 6, s.w + 12, s.h + 12, 'sel', true); else ui.drawWindow(f, s.x, s.y, s.w, s.h);
          let sp = null; try { sp = ui.sprite(s.species, 'foe', { frame: s.on ? ((v.tick >> 5) & 1) : 0 }); } catch (_e) { sp = null; }
          if (sp) f.blit(64, 64, sp.rgba, s.x, s.y - 4 + sp.yOffset - sp.elevation);
          h.textCentre(f, h.fitFont(s.name, s.w), s.name, s.x + s.w / 2, s.y + 54, s.on ? TEXT.red : TEXT.dark);
        }
        if (v.msg) h.drawMessage(f, v.msg);
        if (v.menu) menu(f, v.menu);
        break;
      }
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
      case 'deploy': case 'recruit': case 'gain': case 'loot': {
        bg(f, 0);
        header(f, v.header, 8, v.scene === 'deploy' ? 98 : 156);
        if (v.count) { ui.drawWindow(f, 114, 6, 52, 14); h.textCentre(f, 'smallNarrow', v.count, 140, 7); }
        grid(f, v);
        break;
      }
      case 'story': case 'lost': {
        if (!v.inner) bg(f, 0);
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
