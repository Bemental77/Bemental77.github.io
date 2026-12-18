// tools/pokemonTactics_pc_test.mjs -- THE PC'S BOXES (RULES.md "The PC"); the owner (2026-12-18): "why the fuck are you skipping all the good
// menus and options and accessibilities that the roms have?". Checks, each against the live game:
//   the ROM pieces: each zone's own storage-system words and lines, and its wallpapers (SoulGold 40, Ultra Violet 16), 160x144 pictures;
//   storage.js: 14 boxes of 30; an old save's box lays itself out; STORE / WITHDRAW / MOVE / SHIFT / RELEASE / NAME / WALLPAPER;
//   FINDABLE: a town with a Pokemon Center has the PC row (one: the old BOX row is gone); A opens the box screen, B closes it on that row;
//   the box screen: the ROM menu on a Pokemon (MOVE / WITHDRAW / RELEASE / CANCEL), on a party member (STORE), on the banner (JUMP /
//   WALLPAPER / NAME); a held Pokemon put down or SHIFTed in another box; RELEASE asked on NO, then the ROM's two lines; THE BOX IS FULL /
//   YOUR PARTY'S FULL / THAT'S YOUR LAST POKeMON as the ROM's lines; the box's name from the text entry; taps; a save on the box screen;
//   it renders 240x160 in both zones with the zone's own wallpaper (screenshots in out/pc).
//   node tools/pokemonTactics_pc_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics PC boxes');
const SHOTS = outDir('pc');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const G = await buildJohtoGame({ withUv: true });
const W = await tmod('words.js');
const P = await tmod('progress.js');
const S = await tmod('storage.js');
const { createPcRom } = await tmod('pcbox_rom.js');
const SG = G.regions.johto.pack;
const hasUv = fs.existsSync(UV_PATH) && !!G.regions['kanto-uv'];
const uvRom = hasUv ? new Uint8Array(fs.readFileSync(UV_PATH)) : null;
const R = createPcRom({ sg: G.kit.rom, uv: () => uvRom });

/* ---- the ROM pieces ---- */
{
  const sg = R.text('sg');
  c.eq([sg.menu.store, sg.menu.withdraw, sg.menu.move, sg.menu.release, sg.menu.jump, sg.menu.wallpaper, sg.menu.name, sg.box], ['Store', 'Withdraw', 'Move', 'Release', 'Jump', 'Wallpaper', 'Name', 'Box'], 'SoulGold: the storage system\'s own words');
  c.eq([sg.msg.full, sg.msg.partyFull, sg.msg.last, sg.msg.released, sg.msg.byebye], ['The Box is full.', 'Your party\'s full!', 'That\'s your last Pok\u00e9mon!', '{NAME} was released.', 'Bye-bye, {NAME}!'], 'SoulGold: its lines');
  c.eq(sg.wallNames.length, 40, 'SoulGold: 40 wallpaper names (the HGSS set)');
  c.eq([sg.wallNames[0], sg.wallNames[R.defaultWall('sg', 0)]], ['HEART', 'FOREST'], 'SoulGold: HEART first; a new box 1 is FOREST');
  const walls = Array.from({ length: R.count('sg') }, (_, k) => R.wall('sg', k));
  c.ok(walls.every((w) => w && w.width === 160 && w.height === 144), 'SoulGold: 40 wallpapers, 160x144');
  const cols = (w) => { const s = new Set(); for (let i = 0; i < w.rgba.length; i += 16) if (w.rgba[i + 3]) s.add((w.rgba[i] << 16) | (w.rgba[i + 1] << 8) | w.rgba[i + 2]); return s.size; };
  c.ok(walls.every((w) => cols(w) >= 6), 'SoulGold: each wallpaper is a picture (6+ colours)', J(walls.map(cols)));
  c.eq(new Set(walls.map((w) => Array.from(w.rgba.subarray(30000, 31000)).join(','))).size, 40, 'SoulGold: 40 different wallpapers');
  if (hasUv) {
    const uv = R.text('uv');
    c.eq([uv.menu.store, uv.menu.withdraw, uv.menu.move, uv.menu.release, uv.box, uv.msg.full], ['STORE', 'WITHDRAW', 'MOVE', 'RELEASE', 'BOX', 'The BOX is full.'], 'Ultra Violet: FireRed\'s own words');
    c.eq(uv.wallNames.slice(0, 4), ['FOREST', 'CITY', 'DESERT', 'SAVANNA'], 'Ultra Violet: FOREST, CITY, DESERT, SAVANNA ...');
    const uw = Array.from({ length: R.count('uv') }, (_, k) => R.wall('uv', k));
    c.ok(uw.length === 16 && uw.every((w) => w && w.width === 160 && cols(w) >= 3), 'Ultra Violet: 16 wallpapers, 160x144', J(uw.map((w) => w && cols(w))));
  } else console.log('  (no Ultra Violet ROM: its PC is skipped)');
}

/* ---- storage.js ---- */
const sp = (n) => SG.species.findIndex((s) => s && s.natDex === n);
const mon = (n, lv = 10) => P.newMember(SG, sp(n), lv);
{
  const run = { roster: [mon(155), mon(16)], box: [mon(19), mon(163), mon(41)] };
  const r = S.layout(run);
  c.eq(r.box.map((m) => [m.bx, m.slot]), [[0, 0], [0, 1], [0, 2]], 'an old save\'s box: its members take box 1\'s first places, in order');
  c.eq(run.box[0].bx, undefined, 'layout never changes its input');
  c.eq(S.counts(r).slice(0, 2), [3, 0], 'counts: three in box 1');
  let d = S.deposit(r, 1, 3); c.ok(d.ok && d.run.roster.length === 1 && S.boxOf(d.run, 3)[0].species === sp(16), 'STORE: a party member into box 4\'s first place');
  c.eq(S.deposit(d.run, 0, 0).why, 'last-one', 'STORE: never the last party member');
  let m = S.place(d.run, { box: 0, slot: 0 }, { box: 5, slot: 29 }); c.ok(m.ok && S.boxOf(m.run, 5)[29].species === sp(19) && !S.boxOf(m.run, 0)[0], 'MOVE: to another box\'s last place');
  m = S.place(m.run, { box: 0, slot: 1 }, { box: 5, slot: 29 }); c.ok(m.ok && S.boxOf(m.run, 5)[29].species === sp(163) && S.boxOf(m.run, 0)[1].species === sp(19), 'SHIFT: the two change places');
  m = S.place(m.run, { box: 5, slot: 29 }, { party: 0 }); c.ok(m.ok && m.run.roster[0].species === sp(163) && S.boxOf(m.run, 5)[29].species === sp(155), 'SHIFT with a party member');
  const w = S.withdraw(m.run, 0, 1); c.ok(w.ok && w.run.roster.length === 2 && w.run.roster[1].bx === undefined, 'WITHDRAW: into the party (its box place forgotten)');
  const rl = S.release(w.run, 0, 2); c.ok(rl.ok && rl.run.box.length === w.run.box.length - 1, 'RELEASE');
  const full = { roster: [mon(155)], box: Array.from({ length: 30 }, (_, i) => ({ ...mon(19), bx: 2, slot: i })) };
  c.eq(S.deposit({ ...full, roster: [mon(155), mon(16)] }, 1, 2).why, 'box-full', 'a full box: THE BOX IS FULL');
  const pf = { roster: Array.from({ length: P.MAX_ROSTER }, () => mon(16)), box: [mon(19)] };
  c.eq(S.withdraw(pf, 0, 0).why, 'party-full', 'a full party: YOUR PARTY\'S FULL');
  let nm = S.rename(r, 2, 'GRASSTYPES'); c.eq(S.boxName(nm, 2, 'Box'), 'GRASSTYP', 'NAME: at most 8 letters (the ROM\'s)');
  c.eq(S.boxName(nm, 0, 'Box'), 'Box1', 'an unnamed box: the ROM\'s word and its number');
  nm = S.setWall(nm, 2, 7); c.eq(S.wallOf(nm, 2, () => 0), 7, 'WALLPAPER: chosen per box');
  c.eq(S.setCur(nm, -1).boxes.cur, 13, 'the boxes wrap (box 1 left of it is box 14)');
}

/* ---- a Johto run with a full box at Cherrygrove ---- */
const box0 = [mon(19, 5), mon(163, 6), mon(41, 7)];
const run = { starter: sp(155), roster: [mon(155, 14), mon(16, 9)], cleared: 7, at: 'cherrygrove', bag: {}, region: 'johto', money: 500, box: box0, dex: { seen: P.dexList([sp(155), sp(16), sp(19), sp(163), sp(41)]), caught: P.dexList([sp(155), sp(16), sp(19), sp(163), sp(41)]) }, repel: 0, center: 'newbark', time: 60 };
let cm = G.C.init({ seed: 5, saved: { run, battle: null, at: 0 } });
cm = G.press(cm, 'a').model;
const onWorld = (m, at) => { m.ow = null; m.scene = 'world'; m.wmenu = null; m.wmsg = null; m.run.at = at; m.wsel = G.regions[m.run.region].region.nodes.findIndex((n) => n.id === at); return m; };
cm = onWorld(cm, 'cherrygrove');
cm = G.press(cm, 'a').model;
let fx = [];
const K = (...as) => { for (const a of as) { const r = G.press(cm, a); cm = r.model; fx = r.effects; } return cm; };
const V = () => G.C.view(cm).pcb;
const T = R.text('sg');
{
  const rows = G.C.menuRows(cm, cm.wsel);
  c.ok(rows.filter((r) => r.id === 'pc').length === 1 && !rows.some((r) => r.id === 'box'), 'a Center town has one PC row (the old BOX row folded into it)', J(rows.map((r) => r.id)));
  cm.wmenu.cursor = rows.findIndex((r) => r.id === 'pc'); K('a');
  c.eq(cm.scene, 'pcb', 'A on it opens the PC\'s boxes');
  let v = V();
  c.eq([v.name, v.count, v.cells.filter(Boolean).length, v.wall], ['Box1', 3, 3, R.defaultWall('sg', 0)], 'box 1: its ROM name, three Pokemon, the ROM\'s first wallpaper');
  c.eq([v.info && v.info.species, v.info && v.info.level], [sp(19), W.word('pcLv', { a: 5 })], 'the Pokemon under the cursor: its picture, name and level');
  const fr = G.render(cm); c.eq([fr.width, fr.height], [240, 160], 'it renders 240x160');
  { const w = R.wall('sg', v.wall); let same = 0, n = 0; for (let y = 60; y < 140; y += 3) for (let x = 20; x < 150; x += 3) { const a = (y * 160 + x) * 4; if (!w.rgba[a + 3]) continue; const b = ((y + 4) * 240 + x + 80) * 4; n++; if (fr.rgba[b] === w.rgba[a] && fr.rgba[b + 1] === w.rgba[a + 1] && fr.rgba[b + 2] === w.rgba[a + 2]) same++; } c.ok(n > 100 && same / n > 0.7, 'the ROM wallpaper is what is drawn behind the box', J([same, n])); }
  png(fr, '01-box');
  K('a'); v = V();
  c.eq(v.menu && v.menu.rows, [T.menu.move, T.menu.withdraw, T.menu.release, T.menu.cancel], 'A on a Pokemon: the ROM\'s MOVE / WITHDRAW / RELEASE / CANCEL');
  c.eq(v.msg, T.msg.what, '... under the ROM\'s "What do you want to do?"');
  png(G.render(cm), '02-menu');
  K('down', 'a');                                                              // WITHDRAW
  c.ok(cm.run.roster.length === 3 && cm.run.roster[2].species === sp(19) && cm.run.box.length === 2, 'WITHDRAW: into the party');
  K('right', 'a', 'a');                                                       // place 2 (Hoothoot): MOVE
  c.ok(!!cm.pcb.held && V().held.species === sp(163), 'MOVE: it is held over the cursor');
  K('r');                                                                     // box 2
  c.eq([cm.pcb.b, V().name, V().wall], [1, 'Box2', R.defaultWall('sg', 1)], 'R: box 2 (its own ROM wallpaper), still holding it');
  c.eq(V().action, T.menu.place, 'over an empty place the ROM\'s PLACE');
  png(G.render(cm), '03-held');
  K('a');
  c.ok(!cm.pcb.held && S.boxOf(cm.run, 1)[1].species === sp(163), 'A: put down in box 2');
  K('l', 'right', 'a', 'a', 'r', 'left');                                    // MOVE Ekans (box 1, place 3) to box 2, over Hoothoot
  c.eq(V().action, T.menu.shift, 'over another Pokemon the ROM\'s SHIFT');
  K('a');
  c.ok(S.boxOf(cm.run, 1)[1].species === sp(41), 'SHIFT: Zubat in its place ...', J(S.boxOf(cm.run, 1).map((m) => m && m.species)));
  c.ok(cm.pcb.held && V().held.species === sp(163), '... and Hoothoot now held');
  K('b'); c.ok(!cm.pcb.held, 'B puts a held Pokemon back');
  c.ok(S.counts(cm.run)[0] === 1 && S.counts(cm.run)[1] === 1, 'nothing lost: one in box 1, one in box 2', J(S.counts(cm.run)));
  // the banner: JUMP / WALLPAPER / NAME
  K('up'); c.ok(V().cursor.banner, 'up from the top row: the banner');
  K('a'); c.eq(V().menu.rows, [T.menu.jump, T.menu.wallpaper, T.menu.name, T.menu.cancel], 'A on the banner: JUMP / WALLPAPER / NAME / CANCEL');
  K('a'); c.eq([V().list.kind, V().msg], ['jump', T.msg.jump], 'JUMP: the boxes, under "Jump to which Box?"');
  for (let i = 0; i < 8; i++) K('down');
  K('a'); c.eq([cm.pcb.b, cm.run.boxes.cur], [9, 9], 'JUMP to box 10');
  K('a', 'down', 'a'); c.eq([V().list.kind, V().msg, V().list.total], ['wall', T.msg.pickWall, 40], 'WALLPAPER: the 40 names, under "Pick the wallpaper."');
  { const L = V().list; c.eq([L.cur, L.rows.map((r) => r.label)], [R.defaultWall('sg', 9), T.wallNames.slice(L.top, L.top + L.shown)], '... the ROM\'s names, on the box\'s own wallpaper'); }
  K('down'); c.eq(V().wall, R.defaultWall('sg', 9) + 1, 'the list shows the wallpaper under its cursor'); K('up');
  png(G.render(cm), '04-wallpaper');
  K('up', 'a'); c.eq(V().wall, R.defaultWall('sg', 9) - 1, 'a wallpaper chosen');
  png(G.render(cm), '05-wall39');
  K('a', 'down', 'down', 'a');
  const ne = fx.find((e) => e.type === 'boxNameEntry');
  c.ok(!!ne && ne.value === 'Box10' && ne.max === 8, 'NAME: opens the text entry on the box\'s name, 8 letters', J(fx));
  c.ok(!!G.entry(), 'the text entry is open');
  for (let i = 0; i < 5; i++) cm = G.type(cm, { key: 'backspace' }).model;
  cm = G.type(cm, { text: 'JOHTO' }).model; cm = G.type(cm, { key: 'enter' }).model;
  c.ok(!G.entry() && cm.scene === 'pcb', 'the entry closes on the box screen');
  c.eq([V().name, cm.run.boxes.names[9]], ['JOHTO', 'JOHTO'], 'the name the entry gave');
  // RELEASE (asked, on NO), the ROM's lines
  K('l');
  K('down'); c.eq(cm.pcb.area, 'grid', 'down from the banner: the box');
  cm = (() => { const m = cm; m.pcb.b = 0; m.pcb.i = 2; return m; })();
  const before = cm.run.box.length, gone = V().info.name;
  K('a', 'down', 'down', 'a');
  c.ok(!!V().ask && V().ask.cur === 1 && V().msg === T.msg.releaseAsk, 'RELEASE asks the ROM\'s "Release this Pokemon?", on NO');
  png(G.render(cm), '06-release');
  K('a'); c.ok(cm.run.box.length === before && !V().ask, 'NO keeps it');
  K('a', 'down', 'down', 'a', 'up', 'a');
  c.ok(cm.run.box.length === before - 1, 'YES releases it');
  c.eq(V().msg, T.msg.released.replace('{NAME}', gone) , 'the ROM\'s "... was released."');
  K('a'); c.eq(V().msg, T.msg.byebye.replace('{NAME}', gone), '... then "Bye-bye, ...!"');
  K('a'); c.ok(!V().msg, 'A reads on');
  // the party: PARTY POKeMON, STORE, THAT'S YOUR LAST POKeMON
  for (let i = 0; i < 5; i++) K('down');
  c.eq([cm.pcb.area, cm.pcb.i], ['btn', 0], 'down from the bottom row: PARTY POKeMON');
  K('a'); c.ok(!!V().party && cm.pcb.area === 'party', 'A: the party beside the box');
  png(G.render(cm), '07-party');
  K('a'); c.eq(V().menu.rows, [T.menu.move, T.menu.store, T.menu.cancel], 'A on a party member: MOVE / STORE / CANCEL');
  const r0 = cm.run.roster.length;
  K('down', 'a'); c.ok(cm.run.roster.length === r0 - 1, 'STORE: into the box shown');
  while (cm.run.roster.length > 1) K('a', 'down', 'a');
  K('a', 'down', 'a'); c.eq(V().msg, T.msg.last, 'the last party member: the ROM\'s "That\'s your last Pokemon!"');
  K('a', 'b'); c.eq(cm.pcb.area, 'btn', 'B: the party closes');
  K('b');
  c.ok(cm.scene === 'world' && cm.wmenu && G.C.menuRows(cm, cm.wsel)[cm.wmenu.cursor].id === 'pc', 'B closes the PC: the node menu, on its PC row');
  const rec = G.C.saveRecord(cm);
  { const rr = rec && rec.record.run; c.ok(!!rec && P.validRun(SG, rr, G.regions.johto.story.stages.length), 'the run with its boxes is a valid save', J([rr && rr.boxes, rr && rr.cleared, G.regions.johto.story.stages.length, rr && rr.box, rr && rr.roster.length])); }
}
// a full party and a full box: the ROM's lines
{
  const r2 = JSON.parse(JSON.stringify(cm.run));
  r2.roster = Array.from({ length: P.MAX_ROSTER }, () => mon(16, 5));
  r2.box = Array.from({ length: 30 }, (_, i) => ({ ...mon(19, 3), bx: 0, slot: i }));
  r2.boxes.cur = 0;
  let m = G.press(G.C.init({ seed: 5, saved: { run: r2, battle: null, at: 0 } }), 'a').model;
  m = onWorld(m, 'cherrygrove'); m = G.press(m, 'a').model;
  m.wmenu.cursor = G.C.menuRows(m, m.wsel).findIndex((r) => r.id === 'pc'); m = G.press(m, 'a').model;
  c.eq(m.scene, 'pcb', '(a full box) the PC opens');
  m = G.press(G.press(G.press(m, 'a').model, 'down').model, 'a').model;
  c.eq(G.C.view(m).pcb.msg, T.msg.partyFull, 'WITHDRAW with a full party: "Your party\'s full!"');
  m = G.press(m, 'a').model;
  for (let i = 0; i < 5; i++) m = G.press(m, 'down').model;
  m = G.press(m, 'a').model; m = G.press(G.press(G.press(m, 'a').model, 'down').model, 'a').model;
  c.eq(G.C.view(m).pcb.msg, T.msg.full, 'STORE into a full box: "The Box is full."');
  // taps: a place, then the same place opens its menu; a tap off the menu closes it
  m = G.press(m, 'a').model; m = G.press(m, 'b').model;
  const hit = (k, i) => G.C.view(m).pcb.hits.find((h) => h.kind === k && (i === undefined || h.i === i));
  const tap = (h) => { m = G.pointer(m, { kind: 'click', x: h.x + 2, y: h.y + 2 }).model; };
  tap(hit('cell', 7)); c.eq([m.pcb.area, m.pcb.i, !!m.pcb.menu], ['grid', 7, false], 'a tap on a place moves the cursor there');
  tap(hit('cell', 7)); c.ok(!!m.pcb.menu, 'a second tap opens its menu');
  tap(hit('menu', 3)); c.ok(!m.pcb.menu, 'a tap on CANCEL closes it');
  tap(hit('next')); c.eq(m.pcb.b, 1, 'a tap on the right arrow: the next box');
  tap(hit('btn', 1)); c.eq(m.scene, 'world', 'a tap on CLOSE BOX closes the PC');
}
// Kanto: FireRed's words and wallpaper
if (hasUv) {
  const kr = { starter: 0, roster: [], cleared: 0, at: '', bag: {}, region: 'kanto-uv', money: 0, box: [], dex: { seen: [], caught: [] }, repel: 0, center: '', time: 0 };
  const UP = G.regions['kanto-uv'].pack, us = (n) => UP.species.findIndex((s) => s && s.natDex === n);
  kr.starter = us(1); kr.roster = [P.newMember(UP, us(1), 10)]; kr.box = [P.newMember(UP, us(25), 8)]; kr.dex = { seen: P.dexList([us(1), us(25)]), caught: P.dexList([us(1), us(25)]) };
  const nodes = G.regions['kanto-uv'].region.nodes, town = nodes.find((n) => n.center);
  kr.at = town.id; kr.center = town.id;
  let m = G.C.init({ seed: 5, saved: { run: kr, battle: null, at: 0 } }); m = G.press(m, 'a').model; m = onWorld(m, town.id); m = G.press(m, 'a').model;
  m.wmenu.cursor = G.C.menuRows(m, m.wsel).findIndex((r) => r.id === 'pc'); m = G.press(m, 'a').model;
  const v = G.C.view(m).pcb;
  c.eq([m.scene, v.name, v.wall], ['pcb', 'BOX1', 0], 'Kanto: BOX1 on FOREST (FireRed\'s)');
  m = G.press(m, 'a').model;
  c.eq(G.C.view(m).pcb.menu.rows, ['MOVE', 'WITHDRAW', 'RELEASE', 'CANCEL'], 'Kanto: FireRed\'s menu words');
  png(G.render(m), '08-kanto');
}
c.finish();
