// tools/pokemonTactics_tm_test.mjs -- TMs AND HMs FROM THE BAG (RULES.md "TMs and HMs"): A on a TM / HM in the BAG boots it up with the ROM's own party
// menu lines ("Booted up a TM." / "It contained M. Teach M to a Pokemon?") over NO / YES; YES shows the party marked ABLE / NOT ABLE / LEARNED by the zone
// ROM's TM / HM table; a member that cannot learn it gets the ROM's "X and M are not compatible." line, one that knows it "X already knows M."; a member
// with a free slot learns it at once (the ROM's "X learned M!"), one with four moves goes through the learn prompt. A TM is used up when its move is
// learned, an HM never is. Johto (SoulGold: the machine is a bag item) and Kanto (Ultra Violet: the machine lives in the zone's story bag, item tmItem0 + k).
//   node tools/pokemonTactics_tm_test.mjs           (PNGs for a person to look at: TACTICS_OUT/tm)
// NOTHING ROM-DERIVED IS WRITTEN HERE: expected values are read from the ROM at run time.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, tfile, readRom, J, outDir, root, bagGoTo } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, playOpening, ZONE } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('tm');
const SHOTS = outDir('tm');
const png = (frame, name) => { writePNG(path.join(SHOTS, name + '.png'), 480, 320, scaleRGBA(240, 160, frame.rgba, 2).rgba); };
const { machineRows, compat, spendMachine } = await tmod('machines.js');
const { newMember, movesOf } = await tmod('progress.js');
const { romLines } = await tmod('romlines.js');
const { WORDS, isLedgerText, word } = await tmod('words.js');
const { OW_MENU } = await tmod('story_mode.js');

/* ---- 1. machines.js (pure) ---- */
{
  const pack = { machines: [{ item: 10, kind: 'TM', number: 1, move: 5 }, { item: 11, kind: 'HM', number: 1, move: 6 }, { item: 0, kind: 'TM', number: 2, move: 7 }, null, { item: 0, kind: 'HM', number: 2, move: 8 }],
    species: { 1: { teachable: [5, 6] } } };
  c.eq(machineRows(pack, { bag: { 10: 2, 11: 1 } }).map((r) => [r.k, r.kind, r.count]), [[0, 'TM', 2], [1, 'HM', Infinity]], 'a bag machine: its count (an HM: never runs out)');
  c.eq(machineRows(pack, { storyItems: { 102: 1, 104: 1 }, storyItem0: 100 }).map((r) => [r.k, r.sid]), [[2, 102], [4, 104]], 'a story-bag machine: item storyItem0 + k');
  c.eq(machineRows(pack, { storyItems: { 102: 1 } }), [], 'no storyItem0: no story-bag machines');
  const m = { species: 1 };
  c.eq([compat(pack, m, 5, [1, 2]), compat(pack, m, 5, [5]), compat(pack, m, 7, [])], ['able', 'learned', 'not'], 'compat: ABLE / LEARNED / NOT ABLE');
  const run = { bag: { 10: 2, 11: 1 }, story: { z: { items: { 10: 2, 102: 1 } } } };
  const r1 = spendMachine(run, 'z', { kind: 'TM', item: 10, sid: 0 });
  c.eq([r1.bag[10], r1.story.z.items[10], run.bag[10]], [1, 1, 2], 'a bag TM is used up (bag and story count), the input untouched');
  c.eq(spendMachine(run, 'z', { kind: 'HM', item: 11, sid: 0 }), run, 'an HM is kept');
  c.eq(spendMachine(run, 'z', { kind: 'TM', item: 0, sid: 102 }).story.z.items[102], undefined, 'a story-bag TM: its last one goes');
}

/* ---- 2. the ROM lines (SoulGold's party menu text) ---- */
const sg = readRom();
{
  const L = romLines(sg), rep = L.report();
  for (const k of ['bootTm', 'bootHm', 'tmContains', 'notCompat', 'knowsMove']) c.ok(rep[k] === 'pinned', 'ROM line ' + k + ' is at its pinned offset', rep[k]);
  c.ok(/TM/.test(L.bootTm()) && /HM/.test(L.bootHm()), 'the boot lines name a TM / an HM', L.bootTm() + ' / ' + L.bootHm());
  c.ok(L.tmContains('Surf').split('Surf').length === 3 && L.tmContains('Surf').includes('\\p'), 'the contained line names the move twice, over two pages', J(L.tmContains('Surf')));
  c.ok(L.notCompat('Onix', 'Surf').startsWith('Onix') && L.notCompat('Onix', 'Surf').includes('Surf'), 'the not-compatible line names the Pokemon and the move', J(L.notCompat('Onix', 'Surf')));
  c.ok(L.knowsMove('Onix', 'Surf').startsWith('Onix') && L.knowsMove('Onix', 'Surf').endsWith('Surf.'), 'the already-knows line', J(L.knowsMove('Onix', 'Surf')));
}

/* ---- helpers: the BAG's machine flow on a model at the BAG ---- */
const mach = (C, m) => C.view(m).list;
function teachFlow(C, m, G, tag, shots) {
  const said0 = G.said ? G.said(m) : [];
  // the A press on the machine row: [bag] the ROM item menu, Use first
  m = C.press(m, 'a').model;
  c.eq([m.bagUi.mode, m.bagUi.acts[0]], ['menu', 'use'], tag + ': A on the TM: the item menu, Use first');
  m = C.press(m, 'a').model;
  c.eq(m.bagUi.mode, 'tmAsk', tag + ': Use boots it up');
  if (shots) png(G.render(m), tag + '-boot');
  const p0 = m.bagUi.pages.length;
  for (let i = 0; i < 6 && m.bagUi.tphase === 'pages'; i++) m = C.press(m, 'a').model;
  c.ok(p0 >= 2 && m.bagUi.tphase === 'yn' && C.view(m).ask && C.view(m).ask.menu.cursor === 0, tag + ': the question stands over NO / YES, NO first', J(C.view(m).ask));
  if (shots) png(G.render(m), tag + '-ask');
  return { m, said0 };
}

/* ---- 3. Johto: a SoulGold TM is a bag item ---- */
{
  const { buildCampaignGame } = await tmod('campaign_game.js');
  const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const G = buildCampaignGame({ rom: sg, manifest: rd(tfile('stage.manifest.json')), storyManifest: rd(tfile('story.manifest.json')), textManifest: rd(path.join(root, 'pokemonarena', 'text_manifest.json')) });
  const C = G.C, pack = G.kit.pack, K = G.kit.items, L = romLines(sg);
  const name = (sp) => pack.species[sp].label || pack.species[sp].name;
  // a starter, a member with a free slot that can learn a TM's move, and one that cannot; the TM's move is learnable by the first
  const sp0 = 155, low = newMember(pack, sp0, 5), full = newMember(pack, sp0, 40);
  const tm = pack.machines.find((x) => x && x.kind === 'TM' && (pack.species[sp0].teachable || []).includes(x.move) && !movesOf(pack, full).includes(x.move));
  const cant = pack.species.findIndex((s, i) => i > 0 && s && s.legal && !(s.teachable || []).includes(tm.move));
  const hm = pack.machines.find((x) => x && x.kind === 'HM' && (pack.species[sp0].teachable || []).includes(x.move));
  c.ok(!!tm && cant > 0 && !!hm, 'the ROM has a TM ' + (tm && tm.number) + ' and an HM ' + (hm && hm.number) + ' the starter learns, and a species that cannot', J({ tm, cant, hm }));
  c.ok(movesOf(pack, low).length < 4 && movesOf(pack, full).length === 4, 'a member with a free slot and one with four moves', J([movesOf(pack, low), movesOf(pack, full)]));
  const run = { starter: sp0, roster: [low, newMember(pack, cant, 20), full], cleared: 1, at: 'route29', bag: { [tm.item]: 2, [hm.item]: 1, 17: 1 } };
  let m = C.press(C.init({ seed: 2, saved: { run, battle: null, at: 0 } }), 'a').model;
  if (m.wmenu) m = C.press(m, 'b').model;
  m = C.press(m, 'r').model;
  c.eq(m.scene, 'bag', 'R on the world map opens the BAG');
  m = bagGoTo(C, m, tm.item);
  c.eq([m.bagUi.pocket, C.view(m).header], [K.info(tm.item).pocket, G.teachyHost.pocketName(K.info(tm.item).pocket)], '[bag] the TMs & HMs pocket (its ROM name in the header)');
  const v = C.view(m), at = v.list.rows.findIndex((r) => r.id === tm.item);
  c.ok(at >= 0 && v.list.rows[at].name === K.info(tm.item).name && v.list.rows[at].count === word('times', { n: 2 }) && !v.list.rows[at].grey, 'the TM row: its ROM name and count, not greyed', J(v.list.rows[at]));
  const hrow = v.list.rows.findIndex((r) => r.id === hm.item);
  c.ok(hrow >= 0 && v.list.rows[hrow].count === '', 'the HM row has no count (it never runs out)', J(v.list.rows[hrow]));
  m = bagGoTo(C, m, tm.item);
  const vs = C.view(m);
  c.eq([vs.side.tag, vs.side.grey], [word('teachTag'), false], 'its side panel says TEACH');
  c.eq(vs.rom.desc.join(' ').replace(/\s+/g, ' '), String(pack.moves[tm.move].desc).replace(/\s+/g, ' ').trim(), 'its description is the ROM move\'s');
  { // [bag-rom] the ROM's disc icon, in the colours of the move's type (not item 0's "?")
    const q = K.icon(0), ti = K.icon(tm.item), hi = K.icon(hm.item), same = (a, b) => a && b && a.rgba.every((x, i) => x === b.rgba[i]);
    c.ok(ti && !same(ti, q) && hi && !same(hi, q), 'a TM and an HM have the ROM\'s disc icons, not the "?"');
    const other = pack.machines.find((x) => x && x.kind === 'TM' && x.item > 0 && pack.moves[x.move].type !== pack.moves[tm.move].type);
    c.ok(other && !same(K.icon(other.item), ti), 'a TM of another type is another colour', J(other && pack.moves[other.move].type));
  }
  png(G.render(m), 'johto-bag-tm');
  // NO: back to the list, nothing spent
  let f = teachFlow(C, m, G, 'johto', true); m = f.m;
  c.ok(C.view(m).ask.lines.join(' ').includes(pack.moves[tm.move].name), 'the question names the move', J(C.view(m).ask.lines));
  m = C.press(m, 'a').model;
  c.eq([m.bagUi.mode, m.run.bag[tm.item]], ['list', 2], 'NO: back to the BAG list, nothing spent');
  // YES: the party, ABLE / NOT ABLE / LEARNED
  m = bagGoTo(C, m, tm.item); f = teachFlow(C, m, G, 'johto2', false); m = f.m;
  m = C.press(m, 'down').model; m = C.press(m, 'a').model;
  const cells = C.view(m).cells;
  c.eq([m.bagUi.mode, cells.map((x) => x.tag), cells.map((x) => !!x.out)], ['tmMember', [word('able'), word('notAble'), word('able')], [false, true, false]], 'YES: the party, ABLE / NOT ABLE by the ROM TM table (NOT ABLE in red)');
  png(G.render(m), 'johto-tm-party');
  // NOT ABLE: the ROM's line over two pages, nothing spent
  m = C.press(m, 'right').model; m = C.press(m, 'a').model;
  c.eq(m.bagUi.say && m.bagUi.say.join(' '), (L.notCompat(name(cant), pack.moves[tm.move].name).split('\\p')[0]).replace(/\n/g, ' '), 'NOT ABLE: the ROM\'s "not compatible" line');
  png(G.render(m), 'johto-tm-not');
  m = C.press(m, 'a').model;
  c.ok(m.bagUi.say && m.bagUi.say.join(' ').includes("can't"), 'its second page', J(m.bagUi.say));
  m = C.press(m, 'a').model;
  c.eq([m.bagUi.say, m.bagUi.mode, m.run.bag[tm.item]], [null, 'tmMember', 2], 'read: back to the party, nothing spent');
  // ABLE with a free slot: learned at once, one TM used
  m = C.press(m, 'left').model; m = C.press(m, 'a').model;
  c.ok(m.run.roster[0].moves.includes(tm.move), 'a free slot: the member learns the move at once', J(m.run.roster[0].moves));
  c.eq([m.run.bag[tm.item], m.bagUi.mode, m.bagUi.say && m.bagUi.say.join(' ')], [1, 'list', L.learned(name(sp0), pack.moves[tm.move].name).replace(/\n/g, ' ')], 'one TM used; the ROM\'s learned line; back to the list');
  png(G.render(m), 'johto-tm-learned');
  m = C.press(m, 'a').model;
  // again on the same member: LEARNED, "already knows"
  m = bagGoTo(C, m, tm.item); f = teachFlow(C, m, G, 'johto3', false); m = f.m;
  m = C.press(m, 'down').model; m = C.press(m, 'a').model;
  c.eq(C.view(m).cells[0].tag, word('learnedTag'), 'now LEARNED on that member');
  m = C.press(m, 'a').model;
  c.eq(m.bagUi.say && m.bagUi.say.join(' '), L.knowsMove(name(sp0), pack.moves[tm.move].name).replace(/\n/g, ' '), 'LEARNED: the ROM\'s "already knows" line, nothing spent');
  m = C.press(m, 'a').model;
  // four moves: the learn prompt; forget the first; the last TM used; back to the BAG
  m = C.press(m, 'right').model; m = C.press(m, 'right').model; m = C.press(m, 'a').model;
  c.eq([m.scene, m.learn && m.learn.then], ['learn', 'bagtm'], 'four moves: the learn prompt (the ROM\'s "wants to learn" lines)');
  png(G.render(m), 'johto-tm-learn-prompt');
  for (let i = 0; i < 6 && m.learn.phase === 'ask'; i++) m = C.press(m, 'a').model;
  m = C.press(m, 'down').model; m = C.press(m, 'a').model;
  c.eq(m.learn.phase, 'pick', 'YES: which move to forget');
  const old = movesOf(pack, m.run.roster[2])[0];
  m = C.press(m, 'a').model;
  c.ok(m.run.roster[2].moves[0] === tm.move && !m.run.roster[2].moves.includes(old), 'the first move forgotten, the TM\'s learned', J(m.run.roster[2].moves));
  c.eq(m.run.bag[tm.item] | 0, 0, 'the last TM used up (gone from the BAG)');
  for (let i = 0; i < 8 && m.scene === 'learn'; i++) m = C.press(m, 'a').model;
  c.eq([m.scene, m.bagUi && m.bagUi.mode], ['bag', 'list'], 'the prompt read: back to the BAG list');
  // a NO in the learn prompt keeps the TM
  // the HM: learned, never used up
  m = bagGoTo(C, m, hm.item);
  m = C.press(m, 'a').model; c.eq(m.bagUi.acts, ['use', 'cancel'], '[bag] an HM: Use / Cancel (it is never tossed)'); m = C.press(m, 'b').model;
  f = teachFlow(C, m, G, 'johto-hm', false); m = f.m;
  c.ok(m.bagUi.pages[0].join(' ').includes('HM'), 'an HM boots up as an HM (the ROM\'s own line)', J(m.bagUi.pages[0]));
  m = C.press(m, 'down').model; m = C.press(m, 'a').model; m = C.press(m, 'a').model;
  c.eq([m.run.roster[0].moves.includes(hm.move), m.run.bag[hm.item]], [true, 1], 'the HM taught, and kept');
  m = C.press(m, 'a').model;
  // the four-move prompt answered NO: nothing spent
  const run2 = { ...run, roster: [newMember(pack, sp0, 40)], bag: { [tm.item]: 1 } };
  let m2 = C.press(C.init({ seed: 2, saved: { run: run2, battle: null, at: 0 } }), 'a').model;
  if (m2.wmenu) m2 = C.press(m2, 'b').model;
  m2 = C.press(m2, 'r').model; m2 = bagGoTo(C, m2, tm.item);
  m2 = teachFlow(C, m2, G, 'johto-no', false).m; m2 = C.press(m2, 'down').model; m2 = C.press(m2, 'a').model; m2 = C.press(m2, 'a').model;
  for (let i = 0; i < 6 && m2.learn.phase === 'ask'; i++) m2 = C.press(m2, 'a').model;
  m2 = C.press(m2, 'a').model;                                           // NO
  for (let i = 0; i < 8 && m2.scene === 'learn'; i++) m2 = C.press(m2, 'a').model;
  c.eq([m2.scene, m2.run.bag[tm.item], movesOf(pack, m2.run.roster[0]).includes(tm.move)], ['bag', 1, false], 'NO in the learn prompt: not learned, the TM kept');
  // touch: a tap on the NO / YES window, and a first tap on a member only selects it
  m2 = bagGoTo(C, m2, tm.item);
  m2 = C.press(m2, 'a').model; m2 = C.press(m2, 'a').model; for (let i = 0; i < 6 && m2.bagUi.tphase === 'pages'; i++) m2 = C.pointer(m2, { x: 60, y: 140, kind: 'click' }).model;
  c.eq(m2.bagUi.tphase, 'yn', 'a tap reads the ROM lines on');
  const yes = C.view(m2).hits.find((h) => h.kind === 'ask' && h.i === 1);
  m2 = C.pointer(m2, { x: yes.x + 2, y: yes.y + 2, kind: 'click' }).model;
  c.eq(m2.bagUi.mode, 'tmMember', 'a tap on YES: the party');
  const g0 = C.view(m2).hits[0];
  m2.bagUi.mcur = 1;
  m2 = C.pointer(m2, { x: g0.x + 2, y: g0.y + 2, kind: 'click' }).model;
  c.eq([m2.bagUi.mode, m2.bagUi.mcur, m2.run.bag[tm.item]], ['tmMember', 0, 1], 'a first tap on a member only selects it (a TM is never spent by one stray tap)');
  // the save in the learn prompt keeps the run (the TM is not spent until learned)
  // words
  if (G.said) {
    const said = [...new Set(G.said(m))];
    const names = new Set(); for (const sp of pack.species) if (sp && sp.name) names.add(sp.name); for (const it of pack.items) if (it && it.name) names.add(it.name); for (const mv of pack.moves) if (mv && mv.name) names.add(mv.name);
    for (let p = 0; p < 8; p++) if (G.teachyHost && G.teachyHost.pocketName(p)) names.add(G.teachyHost.pocketName(p));
    const descs = [...pack.items.map((it) => (it && it.desc ? it.desc : '')), ...pack.moves.map((mv) => (mv && mv.desc ? mv.desc : ''))].map((d) => d.replace(/\s+/g, ' ')).join(' | ');
    const { BAG_KEYS } = await tmod('romlines.js');
    const lines = [L.bootTm(), L.bootHm(), L.tmContains('@'), L.notCompat('@', '@'), L.knowsMove('@', '@'), L.learned('@', '@'), ...BAG_KEYS.map((k) => L.bag(k, '@', '@'))].join(' ');
    const token = (s) => /^[\s0-9/%\-x+.]*(\{(LV|PP|CURSOR)\}[0-9]*)?[\s0-9/%\-x+.]*$/.test(s);
    const romText = (s) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > 0 && (descs.includes(t) || lines.replace(/\\p|\n/g, ' ').split('@').some((part) => part.includes(t) || t.split(/ /).every((w) => lines.includes(w) || [...names].some((n) => n.includes(w))))); };
    const bad = said.filter((s) => !(names.has(s) || isLedgerText(s) || token(s) || romText(s) || s.length === 0));
    c.eq(bad, [], 'every string the TM screens drew is a ROM name or line, a ROM description, a words.js entry or a token');
  }
  for (const k of ['teachTag', 'able', 'notAble', 'learnedTag']) c.eq(G.kit.ui.safeText(WORDS[k]), WORDS[k], 'ledger word is in the ROM font: ' + k);
}

/* ---- 4. Kanto (Ultra Violet): the machine is the zone's story-bag item tmItem0 + k ---- */
{
  const G = await buildStoryGame();
  if (!G) console.log('SKIP Kanto: no Ultra Violet ROM');
  else {
    const R = G.regions[ZONE], pack = R.pack, C = G.C;
    c.ok(R.machineItem0 > 0 && typeof R.romItemName === 'function', 'the FireRed-engine zone names its TM item base', R.machineItem0);
    const d = makeDriver(G, 7);
    const op = playOpening(d);
    c.ok(op.ok, 'the Kanto opening plays to a run', op.log.slice(-3).join(' | '));
    for (let i = 0; i < 40 && d.c.scene !== 'ow'; i++) { if (d.c.scene === 'card') d.card(); else d.press('a'); }
    d.idle();
    const sp = d.c.run.roster[0].species, mb = d.c.run.roster[0];
    const k = pack.machines.findIndex((x) => x && x.kind === 'TM' && (pack.species[sp].teachable || []).includes(x.move) && !movesOf(pack, mb).includes(x.move));
    c.ok(k >= 0, 'a Kanto TM the starter learns: TM' + (k + 1));
    const sid = String(R.machineItem0 + k);
    d.S().items = { ...(d.S().items || {}), [sid]: 1 };
    d.press('start');
    c.ok(!!d.c.owMenu, 'START: the overworld menu');
    d.c.owMenu.cur = OW_MENU.indexOf('bag');
    d.press('a');
    c.eq(d.c.scene, 'bag', 'BAG from the overworld menu');
    for (let i = 0; i < 9 && d.c.bagUi.pocket !== 4; i++) d.press('right');   // [bag] the TMs & HMs pocket
    const v = d.view(), at = v.list.rows.findIndex((r) => r.name === (pack.moves[pack.machines[k].move].label || pack.moves[pack.machines[k].move].name));
    c.ok(at >= 0 && v.list.rows[at].count === R.romItemName(R.machineItem0 + k) && /TM/.test(v.list.rows[at].count), 'the story-bag TM is listed: the ROM move, the zone ROM\'s item name', J(v.list.rows[at]));
    d.c.bagUi.cur = at;
    png(d.render(), 'kanto-bag-tm');
    d.press('a'); c.eq(d.c.bagUi.acts, ['use', 'cancel'], '[bag] a story-bag TM: Use / Cancel'); d.press('a'); for (let i = 0; i < 6 && d.c.bagUi.tphase === 'pages'; i++) d.press('a');
    d.press('down'); d.press('a');
    c.eq([d.c.bagUi.mode, d.view().cells[0].tag], ['tmMember', word('able')], 'YES: the starter is ABLE (the Ultra Violet TM table)');
    d.press('a');
    const learnedNow = d.c.scene === 'learn';
    if (learnedNow) { for (let i = 0; i < 6 && d.c.learn.phase === 'ask'; i++) d.press('a'); d.press('down'); d.press('a'); d.press('a'); for (let i = 0; i < 8 && d.c.scene === 'learn'; i++) d.press('a'); }
    c.ok(movesOf(pack, d.c.run.roster[0]).includes(pack.machines[k].move), 'the starter learned the Kanto TM\'s move', J(movesOf(pack, d.c.run.roster[0])));
    c.eq(d.S().items[sid] | 0, 0, 'the story bag\'s TM is used up');
    png(d.render(), 'kanto-tm-learned');
  }
}

c.finish();
