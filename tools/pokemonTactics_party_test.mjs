// tools/pokemonTactics_party_test.mjs -- THE PARTY MENU (RULES.md "The party menu"): A on a party member = SoulGold's own menu under "Do what with
// this <name>?" (Summary / Switch / Item / Cancel, the ROM's words), Item = Give / Take / Cancel under "Do what with an item?" (Give opens the BAG and
// the item chosen is held: "<name> was given the <item> to hold."; Take: "Received the <item> from <name>." or "<name> isn't holding anything."),
// the summary's MOVES page reorders moves ("Move to where?", A on a move, A on another: the two change places with their PP, saved), and the title's
// OPTIONS gets the battle scene (ANIM ON / MAP / OFF, the battle map menu's setting).
//   node tools/pokemonTactics_party_test.mjs          (PNGs for a person to look at: TACTICS_OUT/party)
// NOTHING ROM-DERIVED IS WRITTEN HERE: expected values are read from the ROM at run time.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, tfile, readRom, J, outDir, root, bagGoTo } from './pokemonTactics_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('party');
const SHOTS = outDir('party');
const png = (frame, name) => { writePNG(path.join(SHOTS, name + '.png'), 480, 320, scaleRGBA(240, 160, frame.rgba, 2).rgba); };
const { newMember, encodeSave, decodeSave, movesOf } = await tmod('progress.js');
const { romLines, PARTY_KEYS } = await tmod('romlines.js');
const { word } = await tmod('words.js');

const sg = readRom(), L = romLines(sg);
/* ---- 1. the ROM's party lines are where they are pinned ---- */
{
  const rep = L.report();
  for (const k of PARTY_KEYS) c.ok(rep[k] === 'pinned', 'ROM line ' + k + ' is at its pinned offset', rep[k]);
  c.eq(['partySummary', 'partySwitch', 'partyItem', 'menuCancel'].map((k) => L.party(k)), ['Summary', 'Switch', 'Item', 'Cancel'], 'the party menu\'s ROM words');
  c.eq(['menuGive', 'partyTake', 'menuCancel'].map((k) => L.party(k)), ['Give', 'Take', 'Cancel'], 'the item menu\'s ROM words');
  c.eq(L.party('partyDo'), 'Do what with this\nPok\u00e9mon?'.replace('\n', L.party('partyDo').includes('\n') ? '\n' : ' '), 'the menu\'s question, the PKMN ligature written out', L.party('partyDo'));
  c.ok(/Leftovers/.test(L.party('givenHold', 'Cyndaquil', 'Leftovers')) && /Cyndaquil/.test(L.party('givenHold', 'Cyndaquil', 'Leftovers')), 'Give\'s line names both', L.party('givenHold', 'Cyndaquil', 'Leftovers'));
  c.ok(/^Received the Leftovers/.test(L.party('takeItem', 'Cyndaquil', 'Leftovers').replace(/\n/g, ' ')), 'Take\'s line', L.party('takeItem', 'Cyndaquil', 'Leftovers'));
  c.ok(/Cyndaquil/.test(L.party('notHolding', 'Cyndaquil')), 'nothing held: the ROM line names it', L.party('notHolding', 'Cyndaquil'));
  c.eq(L.party('nope'), null, 'a key that is not the party\'s: nothing');
  c.eq([L.party('partyMove'), L.party('partyDex')], ['Move', 'Pok\u00e9dex'], '[party-more] Move and Pokedex: the ROM\'s words');
  c.eq([L.party('swapAnd', 'Bob', 'Leftovers'), L.party('swapped', 'Ann', 'Oran Berry')], ["Bob's Leftovers and", "Ann's Oran Berry were swapped!"], '[party-more] the swap\'s two ROM lines');
}

const V0hold = (C, m) => C.view(m).partyRom.hold;
/* ---- 2. the menus, in the campaign ---- */
const { buildCampaignGame } = await tmod('campaign_game.js');
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const G = buildCampaignGame({ rom: sg, manifest: rd(tfile('stage.manifest.json')), storyManifest: rd(tfile('story.manifest.json')), textManifest: rd(path.join(root, 'pokemonarena', 'text_manifest.json')) });
const C = G.C, pack = G.kit.pack, K = G.kit.items;
const ID = {}; pack.items.forEach((it, i) => { if (it && it.name && !ID[it.name]) ID[it.name] = i; });
const P = (m, ...keys) => { for (const k of keys) m = C.press(m, k).model; return m; };
const ask = (m) => { const v = C.view(m); return v.ask ? { lines: v.ask.lines.join('\n'), rows: v.ask.menu.rows.map((r) => r.label), cur: v.ask.menu.cursor } : null; };
const nameOf = (m, i) => pack.species[m.run.roster[i].species].name;
function toParty(bag, roster) {
  const run = { starter: 155, roster, cleared: 1, at: 'route29', bag };
  let m = C.press(C.init({ seed: 3, saved: { run, battle: null, at: 0 } }), 'a').model;
  if (!m.wmenu) m = C.press(m, 'a').model;
  for (let g = 0; g < 20 && C.menuRows(m, m.wsel)[m.wmenu.cursor].id !== 'party'; g++) m = C.press(m, 'down').model;
  return C.press(m, 'a').model;
}
{
  const roster = [newMember(pack, 155, 14), newMember(pack, 16, 9), newMember(pack, 19, 6)];
  let m = toParty({ [ID.Leftovers]: 1, [ID.Potion]: 3 }, roster);
  c.eq(m.scene, 'party', 'PARTY opens the party');
  // [party-rom] SoulGold's own party screen: the ROM background, the members in its six slots in reading order, its CANCEL and prompt
  {
    const { readPartyScreen, PARTY_SLOTS, PARTY_CANCEL } = await tmod('party_rom.js');
    const S = readPartyScreen(G.kit.rom), V = C.view(m), fr = G.render({ ...m, tick: (m.tick | 0) + 20 }).rgba;   // [party-fade] after the fade in
    c.ok(S && V.partyRom && V.partyRom.slots.length === 6, 'the ROM party screen reads, and the view uses it', J(V.partyRom && V.partyRom.slots.length));
    const bgp = S.draw(['sel', 'normal', 'normal', 'empty', 'empty', 'empty'], false), at = (r, x, y) => [r[(y * 240 + x) * 4], r[(y * 240 + x) * 4 + 1], r[(y * 240 + x) * 4 + 2]].join();
    c.ok([[2, 2], [236, 60], [234, 4], [200, 131]].every(([x, y]) => at(fr, x, y) === at(bgp, x, y)), 'the screen around the slots is the ROM\'s, pixel for pixel');
    c.eq(V.partyRom.line, L.party('chooseMon'), 'its prompt is the ROM\'s "Choose a Pokemon."');
    c.eq(V.partyRom.cancel.label, L.party('menuCancel'), 'its CANCEL is the ROM\'s word');
    c.eq(J(V.hits.map((h) => [h.x, h.y])), J([...PARTY_SLOTS.slice(0, 3), PARTY_CANCEL].map((h) => [h.x, h.y])), 'the taps are the ROM slots (1 left, 2 right, 3 left) and CANCEL');
    const t = C.pointer(m, { x: PARTY_SLOTS[1].x + 50, y: PARTY_SLOTS[1].y + 20, kind: 'click' }).model;
    c.ok(t.party.cur === 1 || (t.party.menu && t.party.cur === 1), 'a tap on the right slot picks member 2', J(t.party));
    c.eq(C.press(C.press(m, 'down').model, 'down').model.party.cur, 3, 'DOWN twice from slot 1: CANCEL (the last cell; three members)');
  }
  // [party-styles] OPTIONS > PARTY MENU: HGSS (the default) or BW; each slot the style's own ROM window for its state (cursor, fainted), the BW
  // windows' layer blended over the background as the running game does (layer x 16/16 + background x 8/16)
  {
    const { createPartyArt, PARTY_SLOTS: SL, PARTY_STYLES } = await tmod('party_rom.js');
    const A = createPartyArt(G.kit.rom);
    c.eq(C.view(m).partyRom.style, 'hgss', 'the party screen is HGSS by default');
    for (const style of ['hgss', 'bw']) {
      const S = A.screen(style), mm = { ...m, pstyle: style, tick: (m.tick | 0) + 20 }, V = C.view(mm), fr = G.render(mm).rgba, bg = S.bg(false);
      c.ok(S && S.blend === (PARTY_STYLES[style].blend || null), style + ': the screen reads', J(S && S.blend));
      let bad = 0, n = 0;
      const w8 = (x) => { const c5 = x >> 3; return (c5 << 3) | (c5 >> 2); };   // the site's mGBA blends 5-bit colours widened to 8 bits
      V.partyRom.slots.forEach((sl, i) => {
        const st = i >= V.cells.length ? 'empty' : i === V.cursor ? 'sel' : 'normal', w = S.slot(st, i < V.cells.length ? V.partyRom.hp[i] : 0);
        for (let y = 0; y < 40; y++) for (let x = 104; x < 112; x++) {         // the window's right edge: nothing is drawn over it
          const q = (y * 112 + x) * 4; if (!w[q + 3]) continue; n++;
          const o = ((sl.y + y) * 240 + sl.x + x) * 4, want = S.blend ? [0, 1, 2].map((k) => Math.min(255, (w8(w[q + k]) * S.blend[0] + w8(bg[o + k]) * S.blend[1]) >> 4)) : [w[q], w[q + 1], w[q + 2]];
          if (want.some((v, k) => v !== fr[o + k])) bad++;
        }
      });
      c.ok(n > 600 && bad === 0, style + ': every slot is the ROM window for its state (cursor on member 1; three empty)', J({ n, bad }));
      c.ok(S.ball(false) ? style === 'hgss' : style === 'bw', style + ': ' + (style === 'hgss' ? 'its Poke Balls are drawn' : 'its ball sheet is blank: no balls'));
    }
    // [party-custom] the third style, CUSTOM: the hack's own list beside the highlighted member (read from the running game: see party_rom.js)
    {
      const { CUSTOM_ROWS, customPalette, customColours } = await tmod('party_rom.js');
      const S = A.screen('custom'), r0 = m.run.roster.map((x) => ({ ...x }));
      r0[2] = { ...r0[2], hp: 0 };                                              // member 3 fainted
      const settle = (x) => ({ ...x, tick: (x.tick | 0) + 40 });                // [party-motion] the slides and the glide done
      const mm = settle({ ...m, pstyle: 'custom', run: { ...m.run, roster: r0 } }), V = C.view(mm), fr = G.render(mm).rgba, R = V.partyRom;
      c.ok(S && S.kind === 'custom' && R.style === 'custom' && R.rows.length === 6, 'custom: the screen reads, and the view uses it', J(S && Object.keys(S)));
      c.eq([S.heldLabel, S.noneLabel], ['Held Item', 'None'], 'custom: the panel\'s ROM words');
      const raw = (b, i) => { const a = PARTY_STYLES.custom.palette + (b * 16 + i) * 2; return G.kit.rom[a] | (G.kit.rom[a + 1] << 8); };
      const pk = (b, i) => { const p0 = PARTY_STYLES.custom.patch, at = { '5:1': 0, '5:5': 4, '5:8': 10, '9:1': 12, '9:8': 22 }[b + ':' + i]; return G.kit.rom[p0 + at] | (G.kit.rom[p0 + at + 1] << 8); };
      const CP = customPalette(G.kit.rom), five = (c5) => [(c5 & 31) << 3, ((c5 >> 5) & 31) << 3, ((c5 >> 10) & 31) << 3].join();
      c.ok([[5, 1], [5, 5], [5, 8], [9, 1], [9, 8]].every(([b, i]) => CP[b * 16 + i].join() === five(pk(b, i))) && CP[3 * 16 + 1].join() === five(raw(3, 1)), 'custom: the palette is the ROM\'s, with its loading code\'s own patch of banks 5 and 9');
      c.eq(J(V.hits.map((h) => [h.x, h.y])), J(CUSTOM_ROWS.slice(0, 3).map((h) => [h.x, h.y])), 'custom: the taps are the three rows; no CANCEL');
      const at = (x, y) => [fr[(y * 240 + x) * 4], fr[(y * 240 + x) * 4 + 1], fr[(y * 240 + x) * 4 + 2]].join(), bg = S.bg(), atb = (x, y) => [bg[(y * 240 + x) * 4], bg[(y * 240 + x) * 4 + 1], bg[(y * 240 + x) * 4 + 2]].join();
      c.ok([[2, 2], [236, 4], [150, 100], [200, 130], [20, 150]].every(([x, y]) => at(x, y) === atb(x, y)), 'custom: the screen around the rows is the ROM\'s, pixel for pixel');
      let bad = 0, n = 0;
      for (let i = 0; i < 3; i++) {
        const w = S.row({ hi: i === 0, grey: i === 2, gender: R.gender[i] === 'F' ? 'F' : 'M' }, R.hp[i]), x0 = CUSTOM_ROWS[i].x - (i === 0 ? 8 : 0), y0 = CUSTOM_ROWS[i].y;
        for (let y = 0; y < 24; y++) for (let x = 100; x < 112; x++) { const q = (y * 112 + x) * 4; if (!w[q + 3] || (y >= 15 && x < 108)) continue; n++; if ([w[q], w[q + 1], w[q + 2]].join() !== at(x0 + x, y0 + y)) bad++; }
      }
      c.ok(n > 150 && bad === 0, 'custom: each row is the ROM window for its state, the highlighted one 8 px left (cursor on 1; 3 fainted)', J({ n, bad }));
      const hi = customColours(CP, { hi: true }), lo = customColours(CP, {}), gr = customColours(CP, { grey: true });
      c.ok(hi[1].join() === CP[6 * 16 + 1].join() && hi[4].join() === CP[7 * 16 + 4].join() && hi[2].join() === CP[7 * 16 + 4].join() && gr[1].join() === CP[5 * 16 + 1].join() && lo[1].join() === CP[3 * 16 + 1].join(), 'custom: a row\'s colours by its state (bank 3; highlighted 6 and 7; fainted 5)');
      const A0 = S.arrow; let ok = !!A0;
      for (let y = 0; y < 16 && ok; y++) for (let x = 0; x < 16; x++) { const q = (y * 16 + x) * 4; if (A0[q + 3] && [A0[q], A0[q + 1], A0[q + 2]].join() !== at(x, CUSTOM_ROWS[0].y + 5 + y)) { ok = false; break; } }
      c.ok(ok, 'custom: the ROM cursor arrow at the highlighted row');
      const F = S.status(8); let fok = !!F;
      for (let y = 0; y < 8 && fok; y++) for (let x = 0; x < 32; x++) { const q = (y * 32 + x) * 4; if (F[q + 3] && [F[q], F[q + 1], F[q + 2]].join() !== at(CUSTOM_ROWS[2].x + 76 + x, CUSTOM_ROWS[2].y + 15 + y)) { fok = false; break; } }
      c.ok(fok, 'custom: the fainted member\'s ROM FNT mark (this style\'s own sheet)');
      let shade = 0; for (let y = 50; y < 118; y++) for (let x = 160; x < 230; x++) if (at(x, y) === S.shadow.join()) shade++;
      c.ok(shade > 40, 'custom: the highlighted member\'s picture over its shadow', J(shade));
      c.eq([P(mm, 'up').party.cur, P(mm, 'down', 'down', 'down').party.cur, P(mm, 'left').party.cur, P(mm, 'right').party.cur], [2, 0, 0, 0], 'custom: UP / DOWN wrap round the list; LEFT / RIGHT do nothing');
      const ma = P(mm, 'a'), Va = C.view(ma);
      c.ok(Va.ask && Va.ask.noBox && !Va.ask.lines.length && Va.ask.menu.x === 152 && Va.ask.menu.w === 80 && Va.ask.menu.y + Va.ask.menu.rows.length * 16 === 152, 'custom: A opens the member\'s menu alone, at the bottom right, as the game draws it', J(Va.ask && Va.ask.menu));
      const mi = P(ma, 'down', 'down', 'a'), Vi = C.view(mi);
      c.ok(mi.party.menu.kind === 'item' && Vi.ask.menu.x === 184 && Vi.ask.menu.w === 48, 'custom: the item menu, six tiles wide', J(Vi.ask.menu));
      const sw = settle(P(ma, 'down', 'a', 'down')), Vs = C.view(sw), frs = G.render(sw).rgba;
      c.eq([sw.party.hold, sw.party.cur], [0, 1], 'custom: Switch picks member 1 up; the cursor moves on');
      const ws = S.row({ hi: true, gender: Vs.partyRom.gender[0] === 'F' ? 'F' : 'M' }, Vs.partyRom.hp[0]), q0 = (12 * 112 + 108) * 4;
      c.ok([ws[q0], ws[q0 + 1], ws[q0 + 2]].join() === [frs[((16 + 12) * 240 + 8 + 108) * 4], frs[((16 + 12) * 240 + 8 + 108) * 4 + 1], frs[((16 + 12) * 240 + 8 + 108) * 4 + 2]].join(), 'custom: the member picked up stays highlighted, 8 px left');
      png(G.render(mm), 'party-custom'); png(G.render(ma), 'party-custom-menu');
      // [party-more] a held item: the style's mark on the row; its line in the style's own dark box, white on the ROM message colours
      const rh = r0.map((x, i) => ({ ...x, held: i === 1 ? ID.Leftovers : 0 })), mh = { ...mm, run: { ...mm.run, roster: rh } }, fh = G.render(mh).rgba;
      let mk = !!S.mark && S.mark.some((v, k) => k % 4 === 3 && v);
      for (let y = 0; y < 8 && mk; y++) for (let x = 0; x < 8; x++) { const q = (y * 8 + x) * 4; if (S.mark[q + 3] && [S.mark[q], S.mark[q + 1], S.mark[q + 2]].join() !== [fh[((CUSTOM_ROWS[1].y + 16 + y) * 240 + 36 + x) * 4], fh[((CUSTOM_ROWS[1].y + 16 + y) * 240 + 36 + x) * 4 + 1], fh[((CUSTOM_ROWS[1].y + 16 + y) * 240 + 36 + x) * 4 + 2]].join()) { mk = false; break; } }
      c.ok(mk, 'custom: a held item: the style\'s ROM mark at the row\'s icon');
      const mt = P(mh, 'down', 'a', 'down', 'down', 'a', 'down', 'a'), fm = G.render(mt).rgba, box = S.msgBox();
      c.ok(mt.party.say && box && [0, 30, 100, 200].every((x) => { const q = (40 * 240 + x) * 4, o = ((112 + 40) * 240 + x) * 4; return !box[q + 3] || [box[q], box[q + 1], box[q + 2]].join() === [fm[o], fm[o + 1], fm[o + 2]].join(); }), 'custom: Take\'s line in the style\'s dark box', J(mt.party.say));
      let white = 0; for (let y = 120; y < 152; y++) for (let x = 8; x < 200; x++) if ([fm[(y * 240 + x) * 4], fm[(y * 240 + x) * 4 + 1], fm[(y * 240 + x) * 4 + 2]].join() === S.msgText.fg.join()) white++;
      c.ok(white > 100, 'custom: its words in the ROM\'s message colours', J(white));
    }
    const S = A.screen('hgss'), g = S.gender('M'), gf = S.gender('F');
    c.ok(g.fg.join() !== gf.fg.join(), 'the gender marks: the male and female colours of the ROM palette', J([g, gf]));
    c.eq(V0hold(C, m), -1, 'nobody picked up to switch');
  }
  // [party-more] POKeDEX: the member's own entry; B to its row of the list, B again back on the member's menu
  {
    const d = P(m, 'right', 'a', 'down', 'down', 'down', 'a');
    c.ok(d.scene === 'dex' && d.dexUi && d.dexUi.from === 'party' && d.dexUi.page === 'info' && d.dexUi.sp === d.run.roster[1].species, 'Pokedex opens member 2\'s own entry', J(d.dexUi));
    const d1 = P(d, 'b'), d2 = P(d1, 'b');
    c.ok(d1.scene === 'dex' && !d1.dexUi.page && d2.scene === 'party' && d2.party.menu && d2.party.menu.kind === 'main' && d2.party.menu.cur === 0 && d2.party.cur === 1, 'B: the list; B again: back on the member\'s menu', J([d1.scene, d2.scene, d2.party]));
  }
  // [party-more] MOVE: the held item rides with the cursor; to an empty member: given; to a member holding one: the two swapped; to itself: nothing
  {
    const r0 = m.run.roster.map((x, i) => ({ ...x, held: i === 0 ? ID.Leftovers : i === 1 ? ID.Potion : 0 }));
    const mm = { ...m, run: { ...m.run, roster: r0 } }, mv = P(mm, 'a', 'down', 'down', 'a', 'down', 'down', 'a');
    c.ok(mv.party.item === 0 && !mv.party.menu && C.view(mv).partyRom.hold === 0 && C.view(mv).partyRom.moving === ID.Leftovers, 'Move picks the item up (member 1 held, the item with the cursor)', J(mv.party));
    c.eq(C.view(mv).partyRom.line, L.party('moveWhere'), 'under the ROM\'s "Move to where?"');
    const g2 = P(mv, 'down', 'a');                                    // the grid: DOWN is member 3
    c.eq([g2.run.roster.map((x) => x.held), (C.view(g2).msg || []).join('\n')], [[0, ID.Potion, ID.Leftovers], L.party('givenHold', nameOf(g2, 2), K.info(ID.Leftovers).name)], 'to member 3 (holding nothing): given, with the ROM\'s line');
    const s2 = P(mv, 'right', 'a');
    c.eq([s2.run.roster.map((x) => x.held), (C.view(s2).msg || []).join('\n')], [[ID.Potion, ID.Leftovers, 0], L.party('swapAnd', nameOf(s2, 0), K.info(ID.Leftovers).name) + '\n' + L.party('swapped', nameOf(s2, 1), K.info(ID.Potion).name)], 'to member 2 (holding one): the two swapped, the ROM\'s two lines');
    c.eq([P(mv, 'a').run.roster.map((x) => x.held), P(mv, 'a').party.say || null, P(mv, 'b').party.item, P(mv, 'b').run.roster[0].held], [[ID.Leftovers, ID.Potion, 0], null, -1, ID.Leftovers], 'to itself, or B: nothing moves, no line');
    const e2 = P(mm, 'down', 'a', 'down', 'down', 'a', 'down', 'down', 'a');
    c.eq([e2.party.item >= 0 ? e2.party.item : -1, (C.view(e2).msg || []).join('\n')], [-1, L.party('notHolding', nameOf(e2, 2))], 'Move on a member holding nothing: the ROM says so');
  }
  // A: the menu
  m = P(m, 'a');
  let a = ask(m);
  c.ok(m.party.menu && m.party.menu.kind === 'main', 'A on a member opens its menu (not straight to the summary)', J(m.party));
  c.eq(a && a.lines, L.party('partyDo'), 'the question is the ROM\'s');
  c.eq(a && a.rows, ['Summary', 'Switch', 'Item', L.party('partyDex'), 'Cancel'], 'the rows are the ROM\'s words (Pokedex after Item, as the running game shows)');
  png(G.render(m), 'party-menu');
  c.eq(P(m, 'b').party.menu, null, 'B closes the menu');
  c.eq(P(m, 'up', 'a').party.menu, null, 'UP wraps to Cancel; A on it closes the menu');
  // Summary
  const s = P(m, 'a');
  c.ok(s.scene === 'member' && s.member.i === 0 && s.member.page === 0, 'Summary opens the member\'s card', J(s.member));
  c.eq(P(s, 'b').scene, 'party', 'B from the card: back on the party');
  // Switch
  let w = P(m, 'down', 'a');
  c.eq([w.party.menu, w.party.hold], [null, 0], 'Switch picks the member up (the swap that was already here)');
  w = P(w, 'right', 'a');
  c.eq(w.run.roster.map((x) => x.species), [16, 155, 19], 'A on another member: the two change places');
  // Item -> Give
  let it = P(m, 'down', 'down', 'a');
  a = ask(it);
  c.eq([it.party.menu.kind, a.rows], ['item', ['Give', 'Take', 'Move', 'Cancel']], 'Item: Give / Take / Move / Cancel');
  c.eq(a.lines, L.party('itemDo'), 'under the ROM\'s own question');
  png(G.render(it), 'party-item-menu');
  c.eq(P(it, 'b').party.menu, { kind: 'main', cur: 2 }, 'B from the item menu: back on the first menu, on Item');
  let g = P(it, 'a');
  c.ok(g.scene === 'bag' && g.bagUi.giveTo === 0, 'Give opens the BAG for that member', J(g.bagUi && { from: g.bagUi.from, giveTo: g.bagUi.giveTo }));
  c.eq(P(g, 'b').scene, 'party', 'B from that BAG: back on the party');
  const gp = P(bagGoTo(C, g, ID.Potion), 'a');
  c.ok(gp.scene === 'bag' && gp.run.roster[0].held === 0 && gp.run.bag[ID.Potion] === 3, 'a Potion does nothing held: not given (the item stays)', J({ s: gp.scene, h: gp.run.roster[0].held }));
  g = P(bagGoTo(C, g, ID.Leftovers), 'a');
  c.ok(g.scene === 'party' && g.run.roster[0].held === ID.Leftovers && !g.run.bag[ID.Leftovers], 'Leftovers: given; back on the party; out of the bag', J({ s: g.scene, h: g.run.roster[0].held, bag: g.run.bag }));
  c.eq((C.view(g).msg || []).join('\n'), L.party('givenHold', nameOf(g, 0), K.info(ID.Leftovers).name), 'the ROM\'s line says it');
  png(G.render(g), 'party-given');
  g = P(g, 'a');
  c.ok(!g.party.say, 'A reads on past the line');
  // Take
  let t = P(g, 'a', 'down', 'down', 'a', 'down', 'a');
  c.ok(t.run.roster[0].held === 0 && t.run.bag[ID.Leftovers] === 1, 'Take: the item goes back in the bag', J({ h: t.run.roster[0].held, bag: t.run.bag }));
  c.eq((C.view(t).msg || []).join('\n'), L.party('takeItem', nameOf(t, 0), K.info(ID.Leftovers).name), 'with the ROM\'s line');
  t = P(t, 'a', 'a', 'down', 'down', 'a', 'down', 'a');
  c.eq((C.view(t).msg || []).join('\n'), L.party('notHolding', nameOf(t, 0)), 'Take on a member holding nothing: the ROM says so');
  // pointer: a tap on a menu row picks it; a tap off the menu closes it
  const tap = (mm, x, y) => C.pointer(mm, { kind: 'click', x, y }).model;
  const rowHit = (mm, i) => C.view(mm).hits.find((h) => h.kind === 'ask' && h.i === i);
  const h1 = rowHit(m, 1);
  c.ok(h1 && tap(m, h1.x + 4, h1.y + 4).party.hold === 0, 'a tap on Switch picks the member up', J(h1));
  c.eq(tap(m, 2, 2).party.menu, null, 'a tap off the menu closes it');
  // the summary's MOVES page: reorder
  let mv = P(m, 'a', 'right');
  const before = movesOf(pack, mv.run.roster[0]);
  c.ok(before.length >= 2, 'the member knows two moves or more', J(before));
  mv = P(mv, 'a');
  c.eq(mv.member.swap, 0, 'A on a move picks it up');
  c.eq((C.view(mv).msg || []).join('\n'), L.party('moveWhere'), 'the ROM asks "Move to where?"');
  png(G.render(mv), 'summary-move-where');
  c.eq(P(mv, 'b').member.swap, -1, 'B leaves it where it was');
  mv = P(mv, 'down', 'a');
  const after = mv.run.roster[0].moves;
  c.eq(after.slice(0, 2), [before[1], before[0]], 'A on another move: the two change places');
  c.eq(mv.member.swap, -1, 'and the move is put down');
  const pp = mv.run.roster[0].pp.slice(); pp[0] = 1;
  mv.run.roster[0].pp = pp;
  const sw = P(mv, 'up', 'a', 'down', 'a');
  c.eq(sw.run.roster[0].pp.slice(0, 2), [pp[1], 1], 'each move keeps its own PP');
  const rec = C.saveRecord(sw), rt = decodeSave(pack, encodeSave(rec.record.run, rec.record.battle, 1), 99);
  c.eq(rt && rt.run.roster[0].moves, sw.run.roster[0].moves, 'the new order is saved');
  const one = toParty({}, [newMember(pack, 129, 5)]);
  const om = P(one, 'a', 'a', 'right', 'a');
  c.ok(movesOf(pack, om.run.roster[0]).length > 1 || om.member.swap === -1, 'a member with one move: nothing to move');
}

/* ---- 3. OPTIONS: the battle scene ---- */
{
  let m = C.init({ seed: 1 });
  const rows0 = C.view(m);
  void rows0;
  for (let g = 0; g < 10 && m.scene !== 'options'; g++) { const tv = C.view(m).title; const k = tv.menu.rows.findIndex((r) => r.id === 'options'); m.cur = k; m = C.press(m, 'a').model; }
  c.eq(m.scene, 'options', 'the title\'s OPTIONS');
  const rows = C.view(m).title.menu.rows;
  const ai = rows.findIndex((r) => r.id === 'gxAnim');
  c.ok(ai > 0 && rows[ai].label === word('txAnimOn'), 'OPTIONS has the battle scene row, on ANIM ON', J(rows.map((r) => r.label)));
  m.opt = ai;
  let r = C.press(m, 'right');
  c.ok(r.model.anim === 'map' && r.effects.some((e) => e.type === 'anim' && e.value === 'map'), 'RIGHT: ANIM MAP (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[ai].label, word('txAnimMap'), 'the row says so');
  r = C.press(r.model, 'a'); c.eq(r.model.anim, 'off', 'A: the next one (ANIM OFF)');
  r = C.press(r.model, 'left'); c.eq(r.model.anim, 'map', 'LEFT: back');
  png(G.render(r.model), 'options-battle-scene');
}


/* ---- [party-icons] [party-motion] the icons' ROM animations and the Custom screen's motion (party_rom.js; measured on the running game) ---- */
{
  const PR = await tmod('party_rom.js');
  const A = PR.readIconAnims(sg);
  c.ok(A && A.length === 5 && A.every((a) => a.length === 2), 'the icons\' five ROM animations read (full, more than half, more than a fifth, the rest, fainted)', J(A));
  const lens = (a) => { const out = []; let last = null, n = 0; for (let t = 0; t < 200; t++) { const x = PR.iconAt(a, t), k = x.k; if (last !== null && k !== last) { out.push(n); n = 0; } last = k; n++; } return out.slice(0, 2); };
  c.eq(A.map((a) => lens(a)), A.map((a) => [a[0].dur + 1, a[1].dur + 2]), 'each command shows its duration + 1 frames, the last one a frame more (as the game shows them)');
  c.eq([PR.iconAnimOf(1, false), PR.iconAnimOf(0.51, false), PR.iconAnimOf(0.5, false), PR.iconAnimOf(0.21, false), PR.iconAnimOf(0.2, false), PR.iconAnimOf(0, true)], [0, 1, 2, 2, 3, 4], 'the animation by HP: full, more than half, more than a fifth, the rest, fainted');
  const roster = [0, 1, 2, 3, 4, 5].map((i) => { const x = newMember(pack, 155, 14); x.nick = 'M' + i; return x; });
  let m = toParty({}, roster); m = { ...m, pstyle: 'custom' };
  const R0 = C.view(m).partyRom;
  c.eq(R0.motion.rows, [2, 0, 0, 0, 0, 0], 'Custom: as the screen opens, the highlighted row is on the first frame of its slide (2 of 8 px)');
  const at = (mm, k) => C.view({ ...mm, tick: (mm.tick | 0) + k }).partyRom;
  const d = P({ ...m, tick: (m.tick | 0) + 60 }, 'down');
  c.eq([at(d, 0).motion.ay, at(d, 1).motion.ay, at(d, 2).motion.ay, at(d, 14).motion.ay, at(d, 40).motion.ay], [16, 19, 22, 39, 40], 'Custom: DOWN: the arrow holds on the press\'s own frame, then glides 3, 6 .. 24 px (the game\'s curve)');
  c.eq([at(d, 0).motion.rows.slice(0, 2), at(d, 1).motion.rows.slice(0, 2), at(d, 8).motion.rows.slice(0, 2)], [[8, 0], [6, 2], [0, 8]], 'Custom: the row left slides back as the new one slides out, 8 frames');
  c.eq(at(d, 0).lag, 0, 'Custom: on the press\'s own frame the panel still shows the member left');
  const w = P({ ...m, tick: (m.tick | 0) + 60 }, 'up');
  c.eq([at(w, 1).motion.ay, at(w, 17).motion.ay], [16 + Math.round(120 * 35 / 256), 136], 'Custom: UP from the first wraps to the last, gliding 120 px the same way');
  // [party-fastpress] the game's own tweens (its code at 0x8100E40 / 0x8101150, values read from its RAM frame by frame): a row 0 to -8 px over 12
  // frames, the arrow 29 to 53 px over 20, and a row sent back from where it stood (-1976, 1/256 px) after a quick second press
  const tw = (s0, e0, fr, n) => Array.from({ length: n }, (_x, k) => PR.tweenAt({ s: s0, e: e0, at: 0 }, k + 1, fr));
  c.eq(tw(0, -2048, 12, 11), [-472, -864, -1184, -1440, -1648, -1792, -1904, -1976, -2016, -2040, -2048], 'a row\'s tween: the game\'s values, frame by frame');
  c.eq(tw(7424, 13568, 20, 8), [8264, 9080, 9800, 10424, 10976, 11456, 11888, 12248], 'the arrow\'s tween: the game\'s values');
  c.eq(tw(-1976, 0, 12, 7), [-1521, -1143, -834, -587, -386, -247, -139], 'a row sent back mid-way: the game\'s values');
  // two presses three frames apart: the rows on each frame as the running game shows them (the press frames show the rows two frames back)
  const q = P({ ...m, tick: (m.tick | 0) + 60 }, 'down'), q2 = P({ ...q, tick: (q.tick | 0) + 3 }, 'down');
  const seen = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => (k < 3 ? at(q, k) : at(q2, k - 3)).motion.rows.slice(0, 3));
  c.eq(seen, [[6, 2, 0], [5, 3, 0], [6, 2, 0], [3, 3, 2], [2, 2, 3], [2, 1, 5], [1, 1, 6], [1, 1, 6], [0, 0, 7], [0, 0, 7], [0, 0, 8]], 'Custom: two presses 3 frames apart: every frame as on the running game', J(seen));
  c.eq(at(q2, 0).motion.obj && at(q2, 0).motion.obj.rows.slice(0, 3), [5, 3, 0], 'on the second press\'s frame the sprites stand where they stood a frame before');
  // [party-fade] the screen fades in from black: the first frame black, the palette two frames a step, all there from frame 15
  c.eq(Array.from({ length: 17 }, (_x, k) => PR.openFade(k)), [16, 14, 14, 12, 12, 10, 10, 8, 8, 6, 6, 4, 4, 2, 2, 0, 0], 'the fade in: the game\'s steps');
  const lit = (mm) => { const f = G.render(mm).rgba; let n = 0; for (let i = 0; i < f.length; i += 4) n += f[i] + f[i + 1] + f[i + 2]; return n; };
  const l0 = lit(m), l7 = lit({ ...m, tick: (m.tick | 0) + 7 }), l20 = lit({ ...m, tick: (m.tick | 0) + 20 });
  c.ok(C.view(m).partyRom.open === 0 && l0 === 0 && l7 > 0 && l7 < l20, 'the screen\'s first frame is black, then it fades in', J([l0, l7, l20]));
  { const one = new Uint8Array([224, 248, 0, 255]); PR.fadeToBlack(one, 12); c.eq([...one], [56, 56, 0, 255], 'a colour faded as the game blends its palette (5-bit: c + (-c x 12 >> 4))'); }
  // [party-half] the press's own frame: the old member's picture in the new member's colours (the game loads the palette a frame before the picture)
  {
    const { createBattleUi } = await import('../pokemonarena/js/battle_ui.js');
    const { speciesGfx } = await import('../pokemonarena/js/speciesgfx.js');
    const { bitmapToRGBA } = await import('../pokemonarena/js/gfxcodec.js');
    const ui = createBattleUi(sg), mix = [newMember(pack, 155, 14), newMember(pack, 16, 9)]; mix.forEach((x, i) => { x.nick = 'H' + i; });
    let h = toParty({}, mix); h = P({ ...h, pstyle: 'custom', tick: (h.tick | 0) + 60 }, 'down');
    const fr = G.render(h).rgba, want = { rgba: bitmapToRGBA(speciesGfx(sg, 155, {}).front.frames[0], speciesGfx(sg, 16, {}).palettes.normal, { transparent0: true }) };
    let n = 0; for (let i = 0; i < want.rgba.length; i += 4) if (want.rgba[i + 3]) n++;
    const pal = new Set(); for (let i = 0; i < want.rgba.length; i += 4) if (want.rgba[i + 3]) pal.add(want.rgba[i] + ',' + want.rgba[i + 1] + ',' + want.rgba[i + 2]);
    const own = new Set(); { const o = ui.sprite(155, 'foe', { frame: 0 }).rgba; for (let i = 0; i < o.length; i += 4) if (o[i + 3]) own.add(o[i] + ',' + o[i + 1] + ',' + o[i + 2]); }
    let inNew = 0, inOld = 0; for (let y = 0; y < 112; y++) for (let x = 150; x < 240; x++) { const i = (y * 240 + x) * 4, k = fr[i] + ',' + fr[i + 1] + ',' + fr[i + 2]; if (pal.has(k) && !own.has(k)) inNew++; if (own.has(k) && !pal.has(k)) inOld++; }
    c.ok(n > 300 && inNew > 100 && inOld === 0, 'the press\'s own frame: the old picture (Cyndaquil) in the new member\'s colours (Pidgey)', J({ n, inNew, inOld }));
    const after = G.render({ ...h, tick: (h.tick | 0) + 1 }).rgba, plain = ui.sprite(16, 'foe', { frame: 0 }).rgba; let shape = 0, opaque = 0;
    for (let i = 0; i < plain.length; i += 4) if (plain[i + 3]) opaque++;
    for (let y = 0; y < 112; y++) for (let x = 150; x < 240; x++) { const i = (y * 240 + x) * 4; if (after[i] !== fr[i] || after[i + 1] !== fr[i + 1] || after[i + 2] !== fr[i + 2]) shape++; }
    c.ok(opaque > 100 && shape > 100, 'the next frame: the new member\'s own picture (the panel changes again)', J({ opaque, shape }));
  }
  const ics = [0, 30].map((k) => { const R = at(d, 40 + k); return PR.iconAt(A[PR.iconAnimOf(R.hp[3], R.fainted[3])], R.t).frame; });
  c.ok(ics[0] !== ics[1] || PR.iconAt(A[0], 1).frame !== PR.iconAt(A[0], 8).frame, 'every member\'s icon flips, not only the cursor\'s', J(ics));
}

c.finish();
