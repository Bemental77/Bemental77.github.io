// tools/pokemonTactics_teachy_test.mjs -- THE TEACHY TV and HOW TO PLAY (RULES.md "The Teachy TV and HOW TO PLAY"); the owner (2026-12-16): "I found
// it, was hard to find the teachy tv, and the directions were not in there". Checks, each against the live game:
//   the ROM data: Ultra Violet's Teachy TV programs, titles, CANCEL and picture read (teachy.js); SoulGold's pocket names; FireRed's item pockets;
//   the old man's gift: the run's bag holds the TEACHY TV, the ROM line says KEY ITEMS POCKET (it said ITEMS: checkitemtype answered 1);
//   FINDABLE: the BAG shows it in its ROM pocket (Key Items), not greyed, USE; A on it opens the TV; the world map's node menu has its row; the
//   overworld START menu has BAG, and the TV opens from it; a run with no TV (Johto) has HOW TO PLAY in both menus;
//   DIRECTIONS: every program (the ROM's and the site's) pages through with A, a tap, and back with B; every site page fits 240x160 in the ROM font
//   (5 lines of at most 192 px, ledger text); HOW TO CATCH's numbers are the live rules' (catch.js, world.js, the THROW row's place and greying);
//   the demo pages are the game's own frames (the action menu on THROW, the ball list, the aim with CATCH %);
//   THE HINT: the first Poke Balls of a zone show the one-line site hint once.
//   node tools/pokemonTactics_teachy_test.mjs            TACTICS_BROWSER=1 TACTICS_PORT=47000 TACTICS_CDP=47500 ... (the page: phone + desktop)
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildStoryGame, buildJohtoGame, makeDriver, playOpening, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics teachy tv');
const SHOTS = outDir('teachy');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const uv = new Uint8Array(fs.readFileSync(UV_PATH));
const T = await tmod('teachy.js');
const TV = await tmod('tv.js');
const W = await tmod('words.js');
const CT = await tmod('catch.js');
const WD = await tmod('world.js');
const { OPS_FRLG } = await tmod('script_ops_frlg.js');
const { romText } = await tmod('story.js');
const ui = G.kit.ui, K = G.kit.items, H = G.teachyHost;
const TVK = 728;   // the kit's Teachy TV (frlgToKit(366); pokemonTactics_v1fix_test.mjs B2)

/* ---- the ROM data ---- */
{
  const t = T.readTeachy(uv);
  c.eq(t.titles.map((a) => romText(uv, a)), ['Teach me how to battle.', 'What are status problems?', 'What are type matchups?', 'I want to catch POKéMON.'], 'the TV\'s own program list (ROM 0x479340)');
  c.eq(romText(uv, t.cancel), 'CANCEL', 'its CANCEL row (ROM)');
  c.ok(t.programs.every((p) => p.texts.length >= 5), 'each ROM program has its greeting, intro, POKe DUDE lines and outro', J(t.programs.map((p) => p.texts.length)));
  const pic = T.teachyPicture(t);
  c.eq([pic.width, pic.height, pic.rgba.length], [240, 160, 240 * 160 * 4], 'the TV picture is 240x160');
  const px = (x, y) => [...pic.rgba.slice((y * 240 + x) * 4, (y * 240 + x) * 4 + 3)];
  c.ok(px(120, 150).every((v) => v < 120) && px(2, 2)[0] > 150, 'the picture: a dark message box at the bottom, the TV\'s yellow frame at the top left', J([px(120, 150), px(2, 2)]));
  png(pic, '00-tv-picture');
  const tv = H.teachy();
  c.eq(tv && tv.item, TVK, 'the host\'s TEACHY TV is the kit\'s item ' + TVK);
  c.ok(tv && tv.screens.every((s) => s.length > 0 && s.every((p) => p.lines.some((l) => l.trim()))), 'every ROM program has screens, none empty', tv && J(tv.screens.map((s) => s.length)));
  c.eq(H.pocketName(K.info(TVK).pocket), 'Key Items', 'its pocket is SoulGold\'s "Key Items" (the ROM pocket-name table 0xF445C0)');
  c.eq([OPS_FRLG.itemPocket(uv, 366), OPS_FRLG.itemPocket(uv, 4), OPS_FRLG.itemPocket(uv, 13)], [2, 3, 1], 'FireRed pockets: TEACHY TV key items (2), POKe BALL balls (3), POTION items (1)');
}

/* ---- the old man's gift: the bag and the ROM line ---- */
const d = makeDriver(G, 7);
playOpening(d, { ball: 7 });
c.ok(!(d.c.run.bag || {})[TVK], 'before the old man: no TEACHY TV in the run\'s bag');
{
  const R = G.regions['kanto-uv'], M = R.storyMode, B = M.B;
  if (d.c.scene === 'card') d.card();
  let S = d.S();
  // OAK'S POKe BALLS: the Pokedex scene played in his lab (the parcel delivered), through the game's own press / tick -> THE HINT, in the overworld
  c.ok(!Object.keys(d.c.run.bag || {}).some((k) => K.info(+k).ball > 0), 'before Oak\'s gift: no Poke Balls', J(d.c.run.bag));
  M.runBeat(S, B.byId('oaks-parcel'), { pick: d.c.run.starter });
  S.at = { map: { group: 4, num: 3 }, x: 6, y: 10, dir: 'up' };
  d.c.ow = M.town.enter(S, S.at, { area: B.chapters.find((ch) => ch.id === 'pokedex').area }); d.c.ow.events = []; d.c.scene = 'ow';
  d.tick(5); d.idle();
  if (d.c.scene === 'card') { d.card(); d.idle(); }
  const oak = d.c.ow.objs.find((o) => o.id === 4);
  if (d.go(oak.x, oak.y + 1) !== 'there' && d.c.scene === 'card') { d.card(); d.idle(); d.go(oak.x, oak.y + 1); }
  d.face('up'); d.fx = [];
  d.press('a');
  const notes = [];
  let hintShot = null;
  const watch = () => { if (d.c.owNote && notes[notes.length - 1] !== d.c.owNote.text) { notes.push(d.c.owNote.text); if (d.c.owNote.text === W.word('tipHowTo')) hintShot = d.render(); } };
  d.scene(null, 30000, watch);
  if (d.c.scene === 'card') d.card();
  for (let i = 0; i < 300 && !notes.includes(W.word('tipHowTo')); i++) { d.tick(); watch(); }
  c.ok(Object.keys(d.c.run.bag).some((k) => K.info(+k).ball > 0), 'Oak\'s Pokedex scene gives the run Poke Balls (the ROM script\'s additem)', J(d.c.run.bag));
  c.eq(d.fx.filter((e) => e.type === 'tip').map((e) => e.key), ['balls:kanto-uv'], 'THE HINT: once, effect tip balls:kanto-uv');
  c.ok(notes.includes(W.word('tipHowTo')), 'in the overworld: "' + W.word('tipHowTo') + '" (no TEACHY TV yet), marked SITE TIP', J(notes));
  if (hintShot) png(hintShot, '01a-kanto-hint-oak');
  d.press('a');
  c.ok(!d.c.owNote, 'A reads it');
  S = d.S();
  S.at = { map: { group: 3, num: 1 }, x: 20, y: 10, dir: 'up' };
  d.c.ow = M.town.enter(S, S.at, { area: B.chapters.find((ch) => ch.id === 'old-man').area }); d.c.ow.events = []; d.c.scene = 'ow';
  d.tick(5); d.idle();
  for (let k = 0; k < 6 && !d.running(); k++) { if (d.c.scene === 'card') d.card(); d.idle(); if (d.running()) break; d.press('up'); d.tick(18); }
  const lines = [];
  let shot = null;
  d.scene(null, 30000, () => { const v = d.view().ow; if (v && v.msg && v.msg.screen) { const s = v.msg.screen.lines.join(' / '); if (lines[lines.length - 1] !== s) lines.push(s); } if (v && v.msg && v.msg.screen && /KEY ITEMS POCKET\./.test(v.msg.screen.lines.join(' '))) shot = d.render(); });   // the last frame of the line (fully printed)
  if (shot) png(shot, '01-key-items-pocket');
  c.ok(lines.some((s) => /TEACHY TV/.test(s)) && lines.some((s) => /in the KEY ITEMS POCKET\./.test(s)), 'the item-get line: "put the TEACHY TV in the KEY ITEMS POCKET." (the ROM\'s own std script)', J(lines.filter((s) => /POCKET|TEACHY/.test(s))));
  c.ok(!lines.some((s) => /in the ITEMS POCKET/.test(s)), 'not "ITEMS POCKET" (checkitemtype answered 1 for every item)');
  c.eq((d.c.run.bag || {})[TVK], 1, 'after the old man: the TEACHY TV is in the run\'s bag');
}
if (d.c.scene === 'card') d.card();

const kantoRun = JSON.parse(JSON.stringify(d.c.run));         // (the browser journey's save: this run, with the TEACHY TV)
/* ---- FINDABLE: the bag ---- */
const R0 = G.regions['kanto-uv'];
const toWorld = (at = 'viridian') => { d.c.ow = null; d.c.scene = 'world'; d.c.wmenu = null; d.c.run.at = at; d.c.wsel = R0.region.nodes.findIndex((n) => n.id === at); };
toWorld();
d.press('select');
c.eq(d.c.scene, 'bag', 'SELECT on the world map opens the BAG');
{
  for (let i = 0; i < 10 && d.view().list && !d.view().list.rows.some((r) => r.id === TVK); i++) d.press('right');   // [bag] the Key Items pocket
  for (let i = 0; i < 20 && d.view().list && d.view().side.item !== TVK; i++) d.press('down');
  const v = d.view(), row = v.list.rows.find((r) => r.id === TVK);
  c.ok(row && row.name === 'Teachy TV' && row.grey === false, 'the BAG lists the TEACHY TV (ROM name), not greyed', J(row));
  c.eq([v.side.item, v.side.tag, v.side.pocket, v.side.grey], [TVK, W.word('tvUse'), 'Key Items', false], 'its side panel: the ROM icon, USE, the ROM pocket "Key Items"');
  c.ok(v.rom && v.rom.desc.join(' ').includes('advice program'), 'its ROM description in the ROM bag screen\'s description box', J(v.rom));
  png(d.render(), '02-bag-teachy');
  d.press('a'); c.eq(d.c.bagUi.acts, ['use', 'reg', 'cancel'], 'A on it: Use / Register / Cancel');
  d.press('a');
  c.eq([d.c.scene, d.c.tv && d.c.tv.kind, d.c.tv && d.c.tv.from], ['tv', 'teachy', 'bag'], 'A on it opens the TEACHY TV');
  png(d.render(), '03-tv-list');
  d.press('b');
  c.eq(d.c.scene, 'bag', 'B on the list closes it: back in the BAG');
  d.press('b');
}

/* ---- FINDABLE: the world map's node menu ---- */
toWorld();
d.press('a');
{
  const rows = G.C.menuRows(d.c, R0.region.nodes.findIndex((n) => n.id === 'viridian')), i = rows.findIndex((r) => r.id === 'tv');
  c.ok(i >= 0 && rows[i].label === 'Teachy TV', 'the node menu has the TEACHY TV row (its ROM item name)', J(rows.map((r) => r.id)));
  c.ok(i >= 0 && rows[i + 1] && rows[i + 1].id === 'party', '... beside PARTY and BAG');
  png(d.render(), '04-world-menu');
  d.c.wmenu.cursor = i; d.press('a');
  c.eq([d.c.scene, d.c.tv && d.c.tv.from], ['tv', 'world'], 'it opens the TEACHY TV');
  d.press('b');
  c.ok(d.c.scene === 'world' && d.c.wmenu && rows[d.c.wmenu.cursor].id === 'tv', 'B closes it: the node menu again, on its row');
  d.press('b');
}

/* ---- FINDABLE: the overworld START menu -> BAG -> the TV ---- */
{
  const M = R0.storyMode, S = d.S();
  S.at = { map: { group: 3, num: 1 }, x: 20, y: 12, dir: 'down' };
  d.c.ow = M.town.enter(S, S.at, {}); d.c.ow.events = []; d.c.scene = 'ow'; d.c.owMenu = null; d.c.owNote = null;
  d.tick(4); d.idle();
  d.press('start');
  const om = d.view().owMenu;
  c.ok(om && om.rows.some((r) => r.id === 'bag'), 'the overworld START menu has BAG', J(om && om.rows.map((r) => r.id)));
  c.ok(om && !om.rows.some((r) => r.id === 'howto'), '... and no HOW TO PLAY row while the run has the TEACHY TV');
  png(d.render(), '05-ow-menu');
  d.c.owMenu.cur = om.rows.findIndex((r) => r.id === 'bag'); d.press('a');
  c.eq(d.c.scene, 'bag', 'BAG opens the bag from the overworld');
  for (let i = 0; i < 10 && !d.view().list.rows.some((r) => r.id === TVK); i++) d.press('right');
  for (let i = 0; i < 20 && d.view().side.item !== TVK; i++) d.press('down');
  d.press('a'); d.press('a');
  c.eq([d.c.scene, d.c.tv && d.c.tv.kind], ['tv', 'teachy'], 'A on the TEACHY TV opens it');
  d.press('b'); d.press('b');
  c.eq(d.c.scene, 'ow', 'B, B: back in the overworld');
}

/* ---- DIRECTIONS: every program pages through ---- */
toWorld(); d.press('a'); d.c.wmenu.cursor = G.C.menuRows(d.c, R0.region.nodes.findIndex((n) => n.id === 'viridian')).findIndex((r) => r.id === 'tv'); d.press('a');
{
  const rom = H.teachy(), rows = TV.tvRows(rom);
  c.eq(rows.map((r) => r.kind).join(','), 'rom,rom,rom,rom,head,site,site,site,site,site,site,cancel', 'the list: the ROM\'s 4 programs, SITE GUIDE, the 6 site programs, the ROM\'s CANCEL');
  c.eq(rows.filter((r) => r.kind === 'site').map((r) => r.label), ['HOW TO CATCH', 'WHERE WILD POK{E}MON ARE', 'BATTLE BASICS', 'ITEMS & MART', 'RESCUE', 'CHARGE MOVES'], 'the site programs');
  for (let k = 0; k < rows.length; k++) {
    const r = rows[k];
    if (r.kind === 'head' || r.kind === 'cancel') continue;
    d.c.tv = { ...d.c.tv, cur: k, top: Math.max(0, k - 2), prog: null, page: 0 };
    d.press('a');
    const n = TV.pagesOf({ kind: r.kind, i: r.i }, rom);
    let pages = 0, tapped = false;
    const name = (r.kind === 'rom' ? 'rom' + r.i : W.GUIDE[r.i].id);
    for (let p = 0; p < 200 && d.c.tv.prog; p++) {
      const v = d.view().tv;
      if (p === 0 || (v.site && v.site.demo) || k === 8) png(d.render(), '10-' + name + '-' + p);
      if (v.site) for (const s of v.site.lines) if (!W.isLedgerText(s) || ui.measure('normal', s) > 192) c.ok(false, name + ' page ' + p + ': "' + s + '" is ledger text of at most 192 px', ui.measure('normal', s));
      pages++;
      if (p === 1 && !tapped) { tapped = true; d.press('left'); d.press('right'); }    // back a page and on again
      if (p === 2) { d.c = G.pointer(d.c, { kind: 'click', x: 120, y: 80 }).model; continue; }   // a tap turns the page too
      d.press('a');
    }
    c.eq(pages, n, (r.kind === 'rom' ? 'ROM program "' + r.label + '"' : 'site program ' + r.label) + ': ' + n + ' pages, then the list again', pages);
    c.eq(d.c.tv.cur, k, '... on its own row');
  }
  c.ok(W.GUIDE.every((g) => g.pages.every((p) => p.lines.length <= 5)), 'every site page has at most 5 lines');
  // a page's B: back to the list
  d.c.tv = { ...d.c.tv, cur: 5, top: 3, prog: null, page: 0 }; d.press('a'); d.press('a'); d.press('b');
  c.ok(d.c.scene === 'tv' && !d.c.tv.prog, 'B on a page: back to the list');
  // a tap on a list row opens it
  const hit = d.view().tv.hits.find((h) => h.i === 5);
  d.c = G.pointer(d.c, { kind: 'click', x: hit.x + 4, y: hit.y + 4 }).model;
  c.ok(d.c.tv.prog && d.c.tv.prog.kind === 'site' && d.c.tv.prog.i === 0, 'a tap on HOW TO CATCH opens it');
  d.press('b'); d.press('b');
}

/* ---- THE HINT with the TEACHY TV: a Kanto run that holds the TV and no ball buys Poke Balls at Viridian's MART ---- */
{
  let cm = JSON.parse(JSON.stringify(d.c));
  cm.ow = null; cm.tv = null; cm.scene = 'world'; cm.wmenu = null; cm.wmsg = null; cm.tips = {}; cm.tipPending = null;
  cm.run.at = 'viridian'; cm.wsel = R0.region.nodes.findIndex((n) => n.id === 'viridian'); cm.run.bag = { [TVK]: 1 }; cm.run.money = 3000;
  let fx = [];
  const P1 = (a) => { const r = G.press(cm, a); cm = r.model; fx.push(...r.effects); };
  P1('a');
  cm.wmenu.cursor = G.C.menuRows(cm, cm.wsel).findIndex((r) => r.id === 'mart');
  P1('a');
  for (let i = 0; i < 4 && cm.shop && cm.shop.st.mode === 'msg'; i++) P1('a');
  P1('a'); P1('a'); P1('up'); P1('up'); P1('a'); P1('a');       // BUY, Poke Ball, x3, YES
  const ball = Object.keys(cm.run.bag).map(Number).find((k) => K.info(k).ball > 0);
  c.ok(ball && cm.run.bag[ball] === 3, 'Kanto: bought 3 Poke Balls at Viridian', J(cm.run.bag));
  for (let i = 0; i < 8 && cm.scene !== 'world'; i++) P1('b');
  if (cm.wmenu) P1('b');
  c.eq(fx.filter((e) => e.type === 'tip').map((e) => e.key), ['balls:kanto-uv'], 'Kanto, back on the map: the hint, once');
  c.eq(cm.wmsg, [W.word('tipTv')], 'the hint names the TEACHY TV: "' + W.word('tipTv') + '"');
  c.ok(ui.measure('normal', W.word('tipTv')) <= ui.R.msg.w - 4 && ui.measure('normal', W.word('tipHowTo')) <= ui.R.msg.w - 4, 'both hints fit one line of the ROM message box');
  png(G.render(cm), '06-kanto-hint-tv');
}

/* ---- HOW TO CATCH says the live rules ---- */
{
  const words = (id) => W.GUIDE.find((g) => g.id === id).pages.map((p) => p.lines.map((k) => W.word(k)).join(' '));
  const all = words('catch').join(' ');
  c.ok(all.includes('ONLY IN WILD BATTLES'), 'HOW TO CATCH: only in wild battles');
  c.ok(all.includes('THROW IS IN THE ACTION MENU, AFTER ITEM.'), 'HOW TO CATCH: THROW after ITEM');
  c.ok(all.includes(CT.THROW_MIN + ' OR ' + CT.THROW_MAX + ' CELLS AWAY'), 'HOW TO CATCH: the throw range is catch.js THROW_MIN..THROW_MAX (' + CT.THROW_MIN + '..' + CT.THROW_MAX + ')');
  c.ok(all.includes('+20% FOR EACH') && all.includes('AT MOST ' + CT.PIN_MAX), 'HOW TO CATCH: PIN +20% each, at most PIN_MAX (' + CT.PIN_MAX + ')');
  c.ok(all.includes('1/' + CT.FLEE_FRAC + ' HP'), 'HOW TO CATCH: the flight at 1/FLEE_FRAC HP');
  // the odds the words claim, against catch.js catchOdds itself
  const o = (x) => CT.catchOdds({ rate: 60, maxHp: 30, hp: 30, mul: 10, ...x });   // odds 20 at full HP: every factor exact
  c.eq([o({ st: 1 }) / o({}), o({ st: 4 }) / o({}), o({ st: 2 }) / o({}), o({ pins: 1 }) / o({}), o({ pins: 9 }) === o({ pins: 4 }), o({ hp: 5 }) > o({})], [2, 2, 1.5, 1.2, true, true],
    'the odds: sleep / freeze x2 (TIMES 2), other status x1.5, a pin +20 %, at most 4 pins, weaker = better');
  c.ok(all.includes('TIMES 2') && all.includes('TIMES 1.5') && all.includes('WEAKEN IT'), 'HOW TO CATCH names those multipliers');
  c.ok(all.includes('NOT SPENT') && all.includes("STARTER'S FAMILY CAN BE CAUGHT") && all.includes('BLOCKS'), 'HOW TO CATCH: a trainer\'s Pokemon blocks the ball (not spent); no starter family');
  const wild = words('wild').join(' ');
  c.eq(WD.encounterChance(10), 20, 'world.js encounterChance is twice the ROM rate');
  c.ok(wild.includes("TWICE THE GAME'S OWN ENCOUNTER RATE"), 'WHERE WILD POKEMON ARE: twice the encounter rate');
  // the demo frames: the game's own action menu (THROW right after ITEM), ball list and aim
  const fr = ['menu', 'balls', 'aim'].map((k) => H.demo(d.c.run, k));
  c.ok(fr.every((f) => f && f.width === 240 && f.height === 160), 'the three demo frames render (the game\'s own screen.js)');
}

/* ---- THROW's place and greying, on a real wild battle (game.js buildWildStage, the route's own field) ---- */
{
  const { buildWildStage } = await tmod('game.js');
  const R = G.regions['kanto-uv'], n = R.region.nodes.find((x) => x.wild && x.field), f0 = n.field, slot = n.wild.slots[0], lead = d.c.run.roster[0];
  const mid = [f0.rect.x + (f0.rect.w >> 1), f0.rect.y + (f0.rect.h >> 1)];
  const menuOf = (bag, dx) => {
    const g = buildWildStage(R.kit, { field: { ...f0, foe: mid, player: [mid[0] + dx, mid[1]] }, foes: [{ species: slot.species, level: slot.min }], members: [{ species: lead.species, level: lead.level, exp: 0 }], bag });
    let m = g.tactics.preview(1); const me = m.sim.units.find((u) => u.side === 0), wd = m.sim.units.find((u) => u.side === 1);
    m = { ...m, cursor: me.cell }; m = g.tactics.press(m, 'a').model; m = { ...m, cursor: me.cell }; m = g.tactics.press(m, 'a').model;
    const v = g.tactics.view(m); return { rows: v.menu ? v.menu.rows : [], d: CT.dist(me.cell, wd.cell, g.stage.raw.w) };
  };
  const near = menuOf({ 1: 5 }, 2), far = menuOf({ 1: 5 }, 4), none = menuOf({}, 2);
  const ids = near.rows.map((r) => r.id), th = (x) => x.rows.find((r) => r.id === 'throw');
  c.eq(ids.indexOf('throw'), ids.indexOf('item') + 1, 'THROW is right after ITEM in the action menu', J(ids));
  c.ok(near.d === 2 && th(near) && !th(near).disabled, 'THROW is offered with a ball and the wild Pokemon 2 cells away', J([near.d, th(near)]));
  c.ok(far.d > 2 && th(far) && th(far).disabled, 'THROW is greyed with the wild Pokemon ' + far.d + ' cells away', J(th(far)));
  c.ok(!th(none) || th(none).disabled, 'THROW is greyed with no ball', J(th(none)));
}

/* ---- Johto: HOW TO PLAY (SoulGold has no Teachy TV) ---- */
{
  const run = { starter: 155, roster: [], cleared: 1, at: 'route29', bag: {}, region: 'johto' };
  const { newMember } = await tmod('progress.js');
  run.roster = [newMember(G.regions.johto.pack, 155, 8)];
  let cm = G.C.init({ seed: 3, saved: { run, battle: null, at: 0 } });
  cm = G.press(cm, 'a').model;  // CONTINUE
  if (!cm.wmenu) cm = G.press(cm, 'a').model;  // the node menu
  const rows = G.C.menuRows(cm, G.regions.johto.region.nodes.findIndex((n) => n.id === 'route29')), i = rows.findIndex((r) => r.id === 'tv');   // (the whole list: the view shows 7)
  c.ok(i >= 0 && rows[i].label === W.word('tvHowTo'), 'Johto: the node menu has HOW TO PLAY (site words)', J(rows.map((r) => r.id + ':' + r.label)));
  png(G.render(cm), '20-johto-menu');
  cm.wmenu.cursor = i; cm = G.press(cm, 'a').model;
  c.eq([cm.scene, cm.tv && cm.tv.kind], ['tv', 'howto'], 'HOW TO PLAY opens the site programs alone');
  const tv = G.C.view(cm).tv;
  c.eq(tv.list.rows.map((r) => r.label).slice(0, 5), ['HOW TO CATCH', 'WHERE WILD POK{E}MON ARE', 'BATTLE BASICS', 'ITEMS & MART', 'RESCUE'], 'HOW TO PLAY lists the site programs (no ROM programs, no TV picture)');
  png(G.render(cm), '21-johto-howto');
  cm = G.press(cm, 'a').model; png(G.render(cm), '22-johto-catch-0');
  cm = G.press(cm, 'a').model; cm = G.press(cm, 'a').model; png(G.render(cm), '23-johto-catch-demo-menu');
  c.ok(G.C.view(cm).tv.site.demo === 'menu', 'Johto HOW TO CATCH page 3 is the action-menu demo');
}

/* ---- Johto's overworld START menu: HOW TO PLAY; THE HINT after the first Poke Balls (bought at Cherrygrove's MART) ---- */
{
  const { newMember } = await tmod('progress.js');
  const P = G.regions.johto.pack;
  const run = { starter: 155, roster: [newMember(P, 155, 12)], cleared: 1, at: 'cherrygrove', bag: {}, region: 'johto', money: 3000, box: [], dex: { seen: [155], caught: [155] }, repel: 0, center: 'newbark' };
  let cm = G.C.init({ seed: 5, saved: { run, battle: null, at: 0 } });
  cm = G.press(cm, 'a').model;                                  // CONTINUE: the world map at Cherrygrove
  if (!cm.wmenu) cm = G.press(cm, 'a').model;
  const rows = G.C.view(cm).menu.rows;
  cm.wmenu.cursor = rows.findIndex((r) => r.id === 'mart');
  let fx = [];
  const P1 = (a) => { const r = G.press(cm, a); cm = r.model; fx.push(...r.effects); };
  P1('a');
  for (let i = 0; i < 4 && cm.shop.st.mode === 'msg'; i++) P1('a');
  P1('a'); P1('a'); P1('up'); P1('up'); P1('a'); P1('a');       // BUY, Poke Ball, x3, YES
  const ball = Object.keys(cm.run.bag).map(Number).find((k) => K.info(k).ball > 0);
  c.ok(ball && cm.run.bag[ball] === 3, 'bought 3 Poke Balls at Cherrygrove', J(cm.run.bag));
  c.ok(!fx.some((e) => e.type === 'tip'), 'no hint inside the shop');
  for (let i = 0; i < 8 && cm.scene !== 'world'; i++) P1('b');
  if (cm.wmenu) P1('b');
  const tip = fx.filter((e) => e.type === 'tip');
  c.eq(tip.map((e) => e.key), ['balls:johto'], 'back on the map: the hint, once (effect tip balls:johto)');
  c.eq(cm.wmsg, [W.word('tipHowTo')], 'the hint: "' + W.word('tipHowTo') + '" (Johto has no Teachy TV)');
  png(G.render(cm), '24-johto-hint');
  P1('a');
  c.ok(!cm.wmsg, 'A reads it');
  // bought again: no second hint (the browser's record: host.tipSeen)
  H.markTip('balls:johto');
  fx = [];
  cm.run.bag = {}; P1('left'); cm.run.bag = { [ball]: 1 };
  c.ok(!fx.some((e) => e.type === 'tip'), 'shown once per zone');
  // the overworld START menu: HOW TO PLAY (no Teachy TV)
  const GJ = await buildJohtoGame(), MJ = GJ.regions.johto.storyMode;   // (Johto's story: SoulGold's own scripts)
  if (MJ) {
    const ow = GJ.C.init({ seed: 6, saved: { run, battle: null, at: 0 } });
    let m2 = GJ.press(ow, 'a').model;
    const S = MJ.state(m2);
    S.at = S.at || { map: { group: 24, num: 4 }, x: 5, y: 5, dir: 'down' };
    m2.ow = MJ.town.enter(S, S.at, {}); m2.ow.events = []; m2.scene = 'ow'; m2.owMenu = null; m2.owNote = null;
    for (let i = 0; i < 600; i++) { const o = m2.ow; if (m2.scene !== 'ow' || !o) break; if (m2.owNote) { m2 = GJ.press(m2, 'a').model; continue; } if (!MJ.town.running(o) && !o.player.walk && !o.pending && o.fade.level === o.fade.target) break; m2 = GJ.tick(m2).model; }
    c.eq(m2.scene, 'ow', 'Johto: in the overworld', J([m2.scene, m2.ow && m2.ow.map]));
    m2 = GJ.press(m2, 'start').model;
    const om = GJ.C.view(m2).owMenu;
    c.ok(om && om.rows.some((r) => r.id === 'howto' && r.label === W.word('ow_howto')), 'Johto\'s overworld START menu has HOW TO PLAY', J(om && om.rows));
    png(GJ.render(m2), '25-johto-ow-menu');
    m2.owMenu.cur = om.rows.findIndex((r) => r.id === 'howto'); m2 = GJ.press(m2, 'a').model;
    c.eq([m2.scene, m2.tv && m2.tv.kind, m2.tv && m2.tv.from], ['tv', 'howto', 'ow'], 'it opens HOW TO PLAY');
    m2 = GJ.press(m2, 'b').model;
    c.eq(m2.scene, 'ow', 'B: back in the overworld');
  } else c.ok(false, 'Johto has its story mode');
}
/* ============================================================================ BROWSER (TACTICS_BROWSER=1): a phone, then a desktop */
if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  const { startServer, stopServer, reapLeaks, BASE, CDP0, sleep } = await import('./pokemonTactics_lib.mjs');
  const P = await tmod('progress.js');
  const HK = 'window.__tacticsHub';
  const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78], start: ['p', 'KeyP', 80] };
  const saveK = P.encodeSave(kantoRun, null, 1);
  const runJ = { starter: 155, roster: [P.newMember(G.regions.johto.pack, 155, 8)], cleared: 2 /* (merge) today's order: the friend (stage 0) and Cherrygrove won */, at: 'route29', bag: {}, region: 'johto' };
  const saveJ = P.encodeSave(runJ, null, 1);
  async function journey(page, tag, mobile) {
    const ev = (x) => page.eval(x);
    const key = async (k) => { await page.press(...KEY[k]); await sleep(30); await ev(HK + '.tick(2)'); };
    const shot = (n) => page.screenshot(path.join(SHOTS, tag + '-' + n + '.png'));
    const camp = () => ev(HK + '.campaign()');
    const tap = async (x, y) => {
      const b = await ev("(() => { const r = document.getElementById('hub').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
      const X = b.x + ((x + 0.5) * b.w) / 240, Y = b.y + ((y + 0.5) * b.h) / 160;
      if (mobile) await page.tap(X, Y); else await page.click(X, Y);
      await sleep(40); await ev(HK + '.tick(2)');
    };
    const boot = async (save) => {
      await page.navigate(BASE + '/pokemonTactics/?seed=4');
      await page.waitFor(HK + " && " + HK + ".state !== 'boot'", { timeoutMs: 180000 });
      await ev("localStorage.clear(); localStorage.setItem('tactics.campaign.v1', " + J(save) + ')');
      await page.navigate(BASE + '/pokemonTactics/?seed=4');
      const st = await page.waitFor(HK + " && " + HK + ".state !== 'boot' && " + HK + '.state', { timeoutMs: 240000 });
      c.eq(st, 'ready', tag + ': the page boots with the stored run', await ev(HK + '.error'));
      await ev(HK + '.pause(true)');
      await key('a');                                                         // CONTINUE
      for (let i = 0; i < 300; i++) { const m = await camp(); if ((m.scene === 'world' && !m.walk) || (m.scene === 'ow' && !(await ev(HK + '.cview().ow && ' + HK + '.cview().ow.msg')) && m.ow && m.ow.fade.level === m.ow.fade.target /* (merge) CONTINUE's overworld fades in: START waits for it */)) break; await ev(HK + '.tick(4)'); }
    };
    /** the node menu's row `id` under the cursor (keys), then A */
    const nodeRow = async (id) => {
      if (!(await camp()).wmenu) await key('a');
      for (let i = 0; i < 16; i++) { const v = (await ev(HK + '.cview()')).menu, m = await camp(); const r = v.rows[m.wmenu.cursor - (v.top | 0)]; if (r && r.id === id) break; await key('down'); }
    };
    // KANTO: the TEACHY TV from the node menu
    await boot(saveK);
    let m = await camp();
    c.ok(m.run && m.run.bag && m.run.bag[TVK] === 1, tag + ': the stored Kanto run has the TEACHY TV', J(m.run && m.run.bag));
    if (m.scene === 'ow') { await key('start'); const om = (await ev(HK + '.cview()')).owMenu; c.ok(om && om.rows.some((r) => r.id === 'bag'), tag + ': the overworld START menu has BAG'); await key('b'); }
    // (merge) to the map the player's way: START -> WORLD (the overworld is left, c.ow cleared; setting the scene alone kept c.ow, and every
    // screen closed from the node menu went back into the overworld)
    if ((await camp()).scene === 'ow') { await key('start'); for (let i = 0; i < 12; i++) { const om = (await ev(HK + '.cview()')).owMenu; if (!om || om.rows[om.cursor].id === 'world') break; await key('down'); } await key('a'); for (let i = 0; i < 100 && (await camp()).walk; i++) await ev(HK + '.tick(4)'); }
    await nodeRow('tv');
    await shot('01-node-menu');
    await key('a');
    m = await camp();
    c.eq([m.scene, m.tv && m.tv.kind], ['tv', 'teachy'], tag + ': the node menu\'s TEACHY TV row opens the TV (keys)');
    await shot('02-tv-list');
    for (let i = 0; i < 8 && (await camp()).tv.cur !== 5; i++) await key('down');
    const hit = (await ev(HK + '.cview()')).tv.hits.find((h) => h.i === 5);
    await tap(hit.x + 20, hit.y + 6);
    m = await camp();
    c.ok(m.tv.prog && m.tv.prog.kind === 'site' && m.tv.prog.i === 0, tag + ': a tap on HOW TO CATCH opens it', J(m.tv));
    let pages = 0;
    for (let p = 0; p < 20 && (await camp()).tv.prog; p++) { pages++; await shot('03-catch-' + p); if (p % 2) await key('a'); else await tap(120, 80); }
    c.eq(pages, W.GUIDE[0].pages.length, tag + ': HOW TO CATCH pages through (taps and A): ' + W.GUIDE[0].pages.length + ' pages, then the list');
    for (let i = 0; i < 6 && (await camp()).tv.cur !== 3; i++) await key('up');
    await key('a'); await shot('04-rom-catch-0'); await key('a'); await shot('04-rom-catch-1');
    m = await camp();
    c.ok(m.tv.prog && m.tv.prog.kind === 'rom' && m.tv.page === 1, tag + ': the ROM program "I want to catch POKeMON." pages with A');
    await key('b'); await key('b');
    c.eq((await camp()).scene, 'world', tag + ': B, B: closed, the map');
    // KANTO: the BAG, A on the TEACHY TV
    await key('b');
    await page.press('c', 'KeyC', 67); await sleep(30); await ev(HK + '.tick(2)');   // the X button: key C (pokemonarena/js/input.js DEFAULT_KEYS; the keyboard's X key is B)
    c.eq((await camp()).scene, 'bag', tag + ': the X button (key C) opens the BAG');
    for (let i = 0; i < 10 && !(await ev(HK + '.cview()')).list.rows.some((r) => r.id === TVK); i++) await key('right');
    for (let i = 0; i < 12 && (await ev(HK + '.cview()')).side.item !== TVK; i++) await key('down');
    await shot('05-bag');
    const sv = (await ev(HK + '.cview()')).side;
    c.eq([sv.item, sv.pocket], [TVK, 'Key Items'], tag + ': the BAG shows the TEACHY TV in Key Items', J(sv));
    await key('a'); await key('a');
    c.eq((await camp()).scene, 'tv', tag + ': A, then Use, opens the TV');
    await key('b'); await key('b');
    // JOHTO: HOW TO PLAY
    await boot(saveJ);
    await nodeRow('tv');
    await shot('06-johto-menu');
    await key('a');
    m = await camp();
    c.eq([m.scene, m.tv && m.tv.kind], ['tv', 'howto'], tag + ': Johto\'s HOW TO PLAY opens the site guide');
    await shot('07-johto-howto');
    await key('a'); await shot('08-johto-catch-0');
    await key('b'); await key('b');
    const fit = await ev("(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(); return { w: b.width, h: b.height, vw: innerWidth, vh: innerHeight }; })()");
    c.ok(fit.w > 0 && fit.w <= fit.vw + 1 && fit.h <= fit.vh + 1, tag + ': the picture fits the viewport ' + J(fit));
  }
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => { await page.setViewport(390, 844, { mobile: true, dpr: 2 }); await journey(page, 'phone', true); });
    await withBrowser({ port: CDP0, width: 1280, height: 800, lock: false }, async (page) => { await journey(page, 'desktop', false); });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
console.log('screenshots: ' + SHOTS);
c.finish();
