// tools/pokemonTactics_bag_test.mjs -- THE BAG'S POCKETS AND MENUS (RULES.md "The BAG"): SoulGold's own bag, one ROM pocket at a time (LEFT / RIGHT and
// the header's halves, the ROM's pocket names), A on an item = the ROM item menu (Use / Give / Toss / Register / Cancel, each only where it does
// something) under "<item> is selected.", TOSS with a quantity ("Toss out how many <item>?", then "Throw away this <item>?" over NO / YES and "Threw
// away <n> <item>."), SELECT = MOVE ("Move to where?"; the order is saved), START = the hack's sort menu ("Sort items how?": Name / Type / Amount /
// Index; "There's nothing to sort!"), the pocket and cursor kept between visits, and Register: the TEACHY TV on SELECT.
//   node tools/pokemonTactics_bag_test.mjs          (PNGs for a person to look at: TACTICS_OUT/bag)
// NOTHING ROM-DERIVED IS WRITTEN HERE: expected values are read from the ROM at run time.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, tfile, readRom, J, outDir, root, bagGoTo, bagAct } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, playOpening, ZONE } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('bag');
const SHOTS = outDir('bag');
const png = (frame, name) => { writePNG(path.join(SHOTS, name + '.png'), 480, 320, scaleRGBA(240, 160, frame.rgba, 2).rgba); };
const { newMember } = await tmod('progress.js');
const { romLines, BAG_KEYS } = await tmod('romlines.js');
const { WORDS, isLedgerText, word } = await tmod('words.js');
const { POCKET, POCKET_ORDER } = await tmod('items.js');
const { encodeSave, decodeSave } = await tmod('progress.js');
const { OW_MENU } = await tmod('story_mode.js');
const { createBagArt } = await tmod('bag_rom.js');   // [bag-rom]

const sg = readRom(), L = romLines(sg);
/* ---- 1. the ROM's bag lines are where they are pinned ---- */
{
  const rep = L.report();
  for (const k of BAG_KEYS) c.ok(rep[k] === 'pinned', 'ROM line ' + k + ' is at its pinned offset', rep[k]);
  c.eq(L.bag('isSelected', 'Potion'), 'Potion\nis selected.', 'the item menu\'s line');
  c.eq(L.bag('threwAway', 'Potion', 3), 'Threw away 3\nPotion.', 'TOSS\'s last line: the count, then the item');
  c.eq(['menuUse', 'menuGive', 'menuToss', 'menuRegister', 'menuCancel'].map((k) => L.bag(k)), ['Use', 'Give', 'Toss', 'Register', 'Cancel'], 'the item menu\'s ROM words');
  c.eq(['sortName', 'sortType', 'sortAmount', 'sortIndex'].map((k) => L.bag(k)), ['Name', 'Type', 'Amount', 'Index'], 'the sort menu\'s ROM words');
  c.eq(L.bag('nope'), null, 'a key that is not the BAG\'s: nothing');
}

/* ---- 2. Johto (SoulGold) ---- */
const { buildCampaignGame } = await tmod('campaign_game.js');
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const G = buildCampaignGame({ rom: sg, manifest: rd(tfile('stage.manifest.json')), storyManifest: rd(tfile('story.manifest.json')), textManifest: rd(path.join(root, 'pokemonarena', 'text_manifest.json')) });
const C = G.C, pack = G.kit.pack, K = G.kit.items, PN = (p) => G.teachyHost.pocketName(p);
const ID = {}; pack.items.forEach((it, i) => { if (it && it.name && !ID[it.name]) ID[it.name] = i; });
const said = new Set(), see = (m) => { for (const s of G.said(m)) said.add(s); return m; };
const lines = (m) => { const v = C.view(m); return (v.ask ? v.ask.lines : v.msg || []).join('\n'); };
const at = (m) => { const v = C.view(m); return v.side ? v.side.item : 0; };
{
  const tm = pack.machines.find((x) => x && x.kind === 'TM' && x.item > 0), hm = pack.machines.find((x) => x && x.kind === 'HM' && x.item > 0);
  const bag = { [ID.Potion]: 3, [ID['Super Potion']]: 1, [ID.Antidote]: 12, [ID['Oran Berry']]: 2, [ID.Leftovers]: 1, [ID.Charcoal]: 1, [ID['Poké Ball']]: 5, [tm.item]: 2, [hm.item]: 1 };
  c.ok(Object.keys(bag).every((k) => K.info(Number(k))), 'the test\'s items are ROM items', J(bag));
  const run = { starter: 155, roster: [newMember(pack, 155, 12), newMember(pack, 16, 9)], cleared: 1, at: 'route29', bag };
  let m = C.press(C.init({ seed: 2, saved: { run, battle: null, at: 0 } }), 'a').model;
  if (m.wmenu) m = C.press(m, 'b').model;
  m = see(C.press(m, 'r').model);
  // pockets
  const first = POCKET_ORDER.find((p) => Object.keys(bag).some((k) => K.info(Number(k)).pocket === p));
  c.eq([m.scene, m.bagUi.pocket, C.view(m).header], ['bag', first, PN(first)], 'the BAG opens on the first pocket that holds something, its ROM name in the header');
  c.ok(C.view(m).arrows, 'the header has its pocket arrows');
  png(G.render(m), 'pocket-first');
  // [bag-rom] SoulGold's own bag screen: its two background layers and the bag picture, read from the ROM, under the list
  {
    const A = createBagArt(sg), scr = A.screen(), b0 = A.bag(0);
    c.ok(scr && scr.width === 240 && scr.height === 160, 'the ROM bag screen reads (two smol tilemaps over 80 smol tiles)', J(scr && [scr.width, scr.height]));
    c.ok(b0 && b0.width === 64 && [0, 1, 2, 3, 4, 5].every((k) => A.bag(k)), 'the ROM bag picture reads: six 64 x 64 frames', J(b0 && b0.width));
    const fr = G.render(m).rgba, same = (x0, y0, w, hh) => { for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + w; x++) for (let k = 0; k < 3; k++) if (fr[(y * 240 + x) * 4 + k] !== scr.rgba[(y * 240 + x) * 4 + k]) return false; return true; };
    c.ok(same(0, 100, 106, 2) && same(108, 4, 128, 4) && same(0, 0, 240, 3), 'the screen is drawn from those ROM layers (the windows\' edges, pixel for pixel)');
    c.ok(C.view(m).rom && C.view(m).rom.frame >= 1 && C.view(m).rom.frame < 6, 'the bag picture\'s frame follows the pocket', J(C.view(m).rom));
    // [bagdark] OPTIONS > BAG UI DARK: the hack's dark window palette (0x6A2190) and its white letters
    const { readBagText, BAG_DARK_PAL } = await tmod('bag_rom.js');
    const dk = A.screen(true), md = { ...m, dark: true }, frd = G.render(md).rgba, tl = readBagText(sg, false), td = readBagText(sg, true);
    c.ok(dk && dk.rgba.some((v, i) => v !== scr.rgba[i]), 'the dark bag screen reads, and differs from the light one');
    c.ok(C.view(md).rom.dark === true && C.view(m).rom.dark === false, 'the bag\'s view says which');
    const sameD = (x0, y0, w, hh) => { for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + w; x++) for (let k = 0; k < 3; k++) if (frd[(y * 240 + x) * 4 + k] !== dk.rgba[(y * 240 + x) * 4 + k]) return false; return true; };
    c.ok(sameD(0, 100, 106, 2) && sameD(108, 4, 128, 4) && sameD(0, 0, 240, 3), 'DARK: the screen is drawn from the dark ROM layers, pixel for pixel');
    c.eq(J([tl && tl.fg, td && td.fg]), J([[0, 0, 0], [248, 248, 248]]), 'the ROM\'s letters: black on LIGHT, white on DARK');
    const count = (fr, col) => { let n = 0; for (let i = 0; i < fr.length; i += 4) if (fr[i] === col[0] && fr[i + 1] === col[1] && fr[i + 2] === col[2]) { const x = (i / 4) % 240, y = Math.floor(i / 960); if (x > 112 && x < 232 && y > 28 && y < 150) n++; } return n; };
    c.ok(count(frd, td.fg) > count(dk.rgba, td.fg) + 50, 'DARK: the list is written in the ROM\'s white letters', J([count(frd, td.fg), count(dk.rgba, td.fg)]));
    c.eq(BAG_DARK_PAL, 0x6a2190, 'the dark palette is the player\'s (the bag code\'s literal pool)');
    png(G.render(md), 'pocket-first-dark');
  }
  const visited = [m.bagUi.pocket];
  for (let i = 0; i < 7; i++) { m = see(C.press(m, 'right').model); visited.push(m.bagUi.pocket); }
  c.eq(visited, POCKET_ORDER.slice(), 'RIGHT walks the eight ROM pockets in the kit\'s order');
  m = C.press(m, 'right').model; c.eq(m.bagUi.pocket, POCKET_ORDER[0], 'and wraps');
  m = C.press(m, 'left').model; c.eq(m.bagUi.pocket, POCKET_ORDER[7], 'LEFT goes back (and wraps)');
  const empty = POCKET_ORDER.find((p) => !Object.keys(bag).some((k) => K.info(Number(k)).pocket === p));
  while (m.bagUi.pocket !== empty) m = C.press(m, 'right').model;
  c.eq(C.view(m).list.empty, word('noItems'), 'an empty pocket says so');
  png(G.render(m), 'pocket-empty');
  // the header's halves: a tap on the right half = RIGHT
  const hits = C.view(m).hits.filter((h) => h.kind === 'pocket'), p0 = m.bagUi.pocket;
  c.eq(hits.map((h) => h.i), [-1, 1], 'the header\'s two halves are taps');
  m = C.pointer(m, { x: hits[1].x + 4, y: hits[1].y + 4, kind: 'click' }).model;
  c.eq(m.bagUi.pocket, POCKET_ORDER[(POCKET_ORDER.indexOf(p0) + 1) % 8], 'a tap on the right half: the next pocket');
  m = C.pointer(m, { x: hits[0].x + 4, y: hits[0].y + 4, kind: 'click' }).model;
  c.eq(m.bagUi.pocket, p0, 'a tap on the left half: the one before');
  // the item menus
  const actsOf = (id) => { let q = bagGoTo(C, m, id); q = see(C.press(q, 'a').model); const a = q.bagUi.mode === 'menu' ? q.bagUi.acts : null; return { q, a }; };
  c.eq(actsOf(ID.Potion).a, ['use', 'toss', 'cancel'], 'Potion: Use / Toss / Cancel (a medicine is used, not held)');
  c.eq(actsOf(ID['Oran Berry']).a, ['use', 'give', 'toss', 'cancel'], 'Oran Berry: Use / Give / Toss / Cancel');
  c.eq(actsOf(ID.Leftovers).a, ['give', 'toss', 'cancel'], 'Leftovers: Give / Toss / Cancel');
  c.eq(actsOf(ID['Poké Ball']).a, ['use', 'toss', 'cancel'], 'a Poke Ball: Use (how a ball is thrown) / Toss / Cancel');
  c.eq(actsOf(tm.item).a, ['use', 'toss', 'cancel'], 'a TM: Use / Toss / Cancel');
  c.eq(actsOf(hm.item).a, ['use', 'cancel'], 'an HM: Use / Cancel');
  {
    const { q } = actsOf(ID.Potion), v = C.view(q);
    c.eq(v.ask.lines.join('\n'), L.bag('isSelected', K.info(ID.Potion).name), 'the ROM\'s "<item> is selected." over the menu');
    c.eq(v.ask.menu.rows.map((r) => r.label), ['Use', 'Toss', 'Cancel'], 'the menu\'s ROM words');
    png(G.render(q), 'item-menu');
    let q2 = C.press(q, 'b').model; c.eq(q2.bagUi.mode, 'list', 'B closes the item menu');
    q2 = C.press(C.press(C.press(q, 'down').model, 'down').model, 'a').model; c.eq(q2.bagUi.mode, 'list', 'Cancel closes it');
    q2 = C.press(C.press(q, 'up').model, 'a').model; c.eq(q2.bagUi.mode, 'list', 'UP from Use wraps to Cancel');
    // a tap on an entry
    const tossHit = v.hits.find((h) => h.kind === 'ask' && h.i === 1);
    q2 = C.pointer(q, { x: tossHit.x + 2, y: tossHit.y + 2, kind: 'click' }).model;
    c.eq(q2.bagUi.mode, 'qty', 'a tap on Toss: how many');
  }
  // TOSS with a quantity
  m = bagGoTo(C, m, ID.Antidote); m = see(bagAct(C, m, 'toss'));
  c.eq([m.bagUi.mode, m.bagUi.qn, lines(m)], ['qty', 1, L.bag('tossHowMany', K.info(ID.Antidote).name)], 'Toss on 12 Antidotes: the ROM\'s "Toss out how many" and a count from 1');
  png(G.render(m), 'toss-qty');
  m = C.press(m, 'up').model; c.eq(m.bagUi.qn, 2, 'UP: one more');
  m = C.press(m, 'right').model; c.eq(m.bagUi.qn, 12, 'RIGHT: ten more (at most all of them)');
  m = C.press(m, 'up').model; c.eq(m.bagUi.qn, 1, 'UP past all of them wraps to 1');
  m = C.press(m, 'down').model; c.eq(m.bagUi.qn, 12, 'DOWN from 1 wraps to all');
  m = C.press(m, 'left').model; c.eq(m.bagUi.qn, 2, 'LEFT: ten fewer');
  { const qh = C.view(m).hits.filter((h) => h.kind === 'bqty'); let q = C.pointer(m, { x: qh[2].x + 1, y: qh[2].y + 2, kind: 'click' }).model; c.eq(q.bagUi.qn, 3, 'a tap on the count\'s right third: one more'); q = C.pointer(q, { x: qh[0].x + 1, y: qh[0].y + 2, kind: 'click' }).model; c.eq(q.bagUi.qn, 2, 'its left third: one fewer'); }
  m = see(C.press(m, 'a').model);
  c.eq([m.bagUi.mode, C.view(m).ask.menu.cursor, lines(m)], ['tossAsk', 0, L.bag('throwAway', K.info(ID.Antidote).name + ' ' + word('times', { n: 2 }))], 'A: the ROM\'s "Throw away this" over NO / YES, NO first');
  png(G.render(m), 'toss-ask');
  m = C.press(m, 'a').model; c.eq([m.bagUi.mode, m.run.bag[ID.Antidote]], ['list', 12], 'NO: nothing thrown away');
  m = bagAct(C, m, 'toss'); m = C.press(m, 'up').model; m = C.press(m, 'up').model; m = C.press(m, 'a').model; m = C.press(m, 'down').model; m = see(C.press(m, 'a').model);
  c.eq([m.run.bag[ID.Antidote], lines(m)], [9, L.bag('threwAway', K.info(ID.Antidote).name, 3)], 'YES: three thrown away, the ROM\'s "Threw away" line');
  png(G.render(m), 'toss-done');
  m = C.press(m, 'a').model;
  m = bagGoTo(C, m, ID['Super Potion']); m = bagAct(C, m, 'toss');
  c.eq(m.bagUi.mode, 'tossAsk', 'one of an item: no count, straight to "Throw away this"');
  m = C.press(m, 'down').model; m = C.press(m, 'a').model; m = C.press(m, 'a').model;
  c.eq([m.run.bag[ID['Super Potion']] | 0, m.bagUi.mode], [0, 'list'], 'its last one gone');
  m = bagGoTo(C, m, tm.item); m = bagAct(C, m, 'toss'); m = C.press(m, 'a').model; m = C.press(m, 'down').model; m = C.press(m, 'a').model; m = C.press(m, 'a').model;
  c.eq(m.run.bag[tm.item], 1, 'a TM tossed');
  // MOVE (SELECT)
  m = bagGoTo(C, m, ID.Potion);
  const order = (q) => C.view(q).list.rows.map((r) => r.id);
  const med0 = order(m);
  c.ok(med0.length >= 2, 'the Medicine pocket holds two or more', J(med0));
  m.bagUi.cur = 0; m = see(C.press(m, 'select').model);
  c.eq([m.bagUi.mode, lines(m)], ['move', L.bag('moveWhere')], 'SELECT: the ROM\'s "Move to where?"');
  m = C.press(m, 'down').model;
  c.eq(order(m), [med0[1], med0[0], ...med0.slice(2)], 'the item rides with the cursor');
  c.ok(C.view(m).list.rows[1].moving, 'drawn as the one being moved');
  png(G.render(m), 'move');
  let mb = C.press(m, 'b').model; c.eq([mb.bagUi.mode, order(mb)], ['list', med0], 'B: left where it was');
  m = C.press(m, 'a').model; c.eq([m.bagUi.mode, order(m), m.run.bagOrder.slice(-med0.length)], ['list', [med0[1], med0[0], ...med0.slice(2)], [med0[1], med0[0], ...med0.slice(2)]], 'A: put there (run.bagOrder)');
  // the order is saved
  const rec = C.saveRecord(m), back = decodeSave(pack, encodeSave(rec.record.run, rec.record.battle, 1), 99);
  c.ok(!!back && J(back.run.bagOrder) === J(m.run.bagOrder), 'the BAG\'s order is saved and loads', J(back && back.run.bagOrder));
  c.eq(decodeSave(pack, encodeSave({ ...rec.record.run, bagOrder: [1, 1] }, null, 1), 99), null, 'a save with a broken order is refused');
  // SORT (START)
  m = bagGoTo(C, m, ID.Antidote); m = see(C.press(m, 'start').model);
  c.eq([m.bagUi.mode, lines(m), C.view(m).ask.menu.rows.map((r) => r.label)], ['sort', L.bag('sortHow'), ['Name', 'Type', 'Amount', 'Index', 'Cancel']], 'START: the hack\'s "Sort items how?" with its ROM words');
  png(G.render(m), 'sort');
  m = C.press(m, 'a').model;
  const nm = (id) => K.info(id).name.toLowerCase(), byName = order(m).slice().sort((a, b) => (nm(a) < nm(b) ? -1 : 1));
  c.eq(order(m), byName, 'Name: by the ROM name');
  m = C.press(m, 'start').model; m = C.press(m, 'down').model; m = C.press(m, 'down').model; m = C.press(m, 'a').model;
  const cnt = (id) => m.run.bag[id];
  c.ok(order(m).every((id, i, a) => i === 0 || cnt(a[i - 1]) >= cnt(id)), 'Amount: the most first', J(order(m).map(cnt)));
  m = C.press(m, 'start').model; m = C.press(m, 'up').model; m = C.press(m, 'up').model; m = C.press(m, 'a').model;
  c.eq(order(m), order(m).slice().sort((a, b) => a - b), 'Index: the ROM\'s item order');
  m = bagGoTo(C, m, ID.Leftovers);
  while (C.view(m).list.rows.length > 1) { m = bagAct(C, m, 'toss'); if (m.bagUi.mode === 'qty') m = C.press(m, 'a').model; m = C.press(m, 'down').model; m = C.press(m, 'a').model; m = C.press(m, 'a').model; }
  m = see(C.press(m, 'start').model);
  c.eq([m.bagUi.mode, lines(m)], ['list', L.bag('sortNone')], 'one item: the ROM\'s "There\'s nothing to sort!"');
  m = C.press(m, 'a').model;
  // GIVE and USE through the menu
  m = bagGoTo(C, m, ID['Oran Berry']); m = bagAct(C, m, 'give');
  c.eq([m.bagUi.mode, m.bagUi.pick, m.bagUi.act], ['member', ID['Oran Berry'], 'give'], 'Give: choose who holds it');
  m = C.press(m, 'a').model; c.eq(m.run.roster[0].held, ID['Oran Berry'], 'held');
  m = bagGoTo(C, m, ID['Poké Ball']); m = bagAct(C, m, 'use');
  c.eq(C.view(m).msg, [word('ballHint')], 'Use on a Poke Ball: where and how it is thrown');
  m = C.press(m, 'a').model;
  // the pocket and the cursor are kept
  m = bagGoTo(C, m, ID.Antidote); const keep = [m.bagUi.pocket, m.bagUi.cur];
  m = C.press(m, 'b').model; c.eq(m.scene, 'world', 'B leaves the BAG');
  if (m.wmenu) m = C.press(m, 'b').model; m = C.press(m, 'r').model; c.eq([m.bagUi.pocket, m.bagUi.cur], keep, 'opened again: the same pocket, the same item');
  // words: every string drawn is the ROM's or the ledger's
  const names = new Set(); for (const sp of pack.species) if (sp && sp.name) names.add(sp.name); for (const it of pack.items) if (it && it.name) names.add(it.name); for (const mv of pack.moves) if (mv && mv.name) names.add(mv.name);
  for (let p = 0; p < 8; p++) if (PN(p)) names.add(PN(p));
  const descs = [...pack.items.map((it) => (it && it.desc ? it.desc : '')), ...pack.moves.map((mv) => (mv && mv.desc ? mv.desc : ''))].map((d) => d.replace(/\s+/g, ' ')).join(' | ');
  const re = BAG_KEYS.flatMap((k) => (L.bag(k, '\u0001', '\u0002') || '').split(/\n|\\p/)).filter(Boolean).map((t) => new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\u0001', '.+').replace('\u0002', '[0-9]+') + '$'));
  const token = (s) => /^[\s0-9/%\-x+.]*(\{(LV|PP|CURSOR)\}[0-9]*)?[\s0-9/%\-x+.]*$/.test(s);
  const bad = [...said].filter((s) => !(names.has(s) || isLedgerText(s) || token(s) || descs.includes(s.replace(/\s+/g, ' ').trim()) || re.some((r) => r.test(s.trim())) || s.length === 0));
  c.eq(bad, [], 'every string the BAG drew is a ROM name, line or description, a words.js entry or a token');
  for (const k of ['bagUse', 'bagGive', 'bagToss', 'bagReg', 'bagDesel', 'sortName', 'sortType', 'sortAmount', 'sortIndex']) c.eq(G.kit.ui.safeText(WORDS[k]), WORDS[k], 'fallback word is in the ROM font: ' + k);
}

/* ---- 3. Kanto (Ultra Violet): Register the TEACHY TV, SELECT watches it ---- */
{
  const SG = await buildStoryGame();
  if (!SG) console.log('SKIP Kanto: no Ultra Violet ROM');
  else {
    const d = makeDriver(SG, 7);
    const op = playOpening(d);
    c.ok(op.ok, 'the Kanto opening plays to a run', op.log.slice(-3).join(' | '));
    for (let i = 0; i < 40 && d.c.scene !== 'ow'; i++) { if (d.c.scene === 'card') d.card(); else d.press('a'); }
    d.idle();
    const tv = SG.teachyHost && SG.teachyHost.teachy && SG.teachyHost.teachy();
    c.ok(tv && tv.item > 0, 'the TEACHY TV item reads from Ultra Violet', tv && tv.item);
    if (tv && tv.item > 0) {
      d.c.run.bag = { ...(d.c.run.bag || {}), [tv.item]: 1 };
      d.press('select'); c.eq(d.c.scene, 'chron', 'nothing registered: SELECT in the overworld is the chronicle (as before)');
      for (let i = 0; i < 4 && d.c.scene !== 'ow'; i++) d.press('b');
      d.press('start'); d.c.owMenu.cur = OW_MENU.indexOf('bag'); d.press('a');
      c.eq(d.c.scene, 'bag', 'BAG from the overworld menu');
      let m = bagGoTo(SG.C, d.c, tv.item); d.c = m;
      d.press('a');
      c.eq(d.c.bagUi.acts, ['use', 'reg', 'cancel'], 'the TEACHY TV: Use / Register / Cancel');
      d.press('down'); d.press('a');
      c.eq(d.c.run.reg, tv.item, 'Register: run.reg');
      d.press('a'); c.eq(d.c.bagUi.acts, ['use', 'dereg', 'cancel'], 'registered: the menu offers Deselect');
      c.eq(SG.C.view(d.c).ask.menu.rows[1].label, L.bag('menuDeselect'), 'the ROM\'s Deselect');
      d.press('b'); d.press('b');
      c.eq([d.c.scene, !!d.c.owMenu], ['ow', true], 'B: back on the overworld menu');
      d.press('b'); d.idle();
      d.press('select');
      c.eq([d.c.scene, d.c.tv && d.c.tv.from], ['tv', 'ow'], 'SELECT in the overworld: the registered TEACHY TV');
      png(d.render(), 'kanto-select-tv');
    }
  }
}

c.finish();
