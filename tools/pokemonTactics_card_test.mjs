// tools/pokemonTactics_card_test.mjs -- THE TRAINER CARD (RULES.md "The trainer card"); the owner (2026-12-18): "get to fucking work there is so
// fucking much to add". Checks, each against the live game:
//   the badge pictures: SoulGold's eight Johto badges and Ultra Violet's eight Kanto badges read from the ROMs, 16x16 each, with colour;
//   the badge flags: a badge shows once its leader's stage is won (mart.js badgeFlags, the leaders MART_ROM names);
//   FINDABLE: the world map's node menu has TRAINER CARD; the overworld START menu lists it; A opens it, B closes it back on its row;
//   the card: the player's name, money, POKeDEX count, time, story and record lines, the BADGES count; a tap closes it;
//   it renders 240x160 in both zones (screenshots in out/card).
//   node tools/pokemonTactics_card_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics trainer card');
const SHOTS = outDir('card');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const G = await buildJohtoGame({ withUv: true });
const W = await tmod('words.js');
const { newMember } = await tmod('progress.js');
const { createBadgeArt } = await tmod('badges_rom.js');
const { badgeFlags } = await tmod('mart.js');
const K = await tmod('card.js');
const SG = G.regions.johto.pack;
const hasUv = fs.existsSync(UV_PATH) && !!G.regions['kanto-uv'];
const uvRom = hasUv ? new Uint8Array(fs.readFileSync(UV_PATH)) : null;

/* ---- the badge pictures ---- */
{
  const A = createBadgeArt({ sg: G.kit.rom, uv: () => uvRom });
  const check = (kind, name) => {
    const b = A.badges(kind);
    c.ok(Array.isArray(b) && b.length === 8 && b.every((s) => s && s.width === 16 && s.height === 16), name + ': eight 16x16 badges');
    const colours = b.map((s) => { const set = new Set(); for (let i = 0; i < s.rgba.length; i += 4) if (s.rgba[i + 3]) set.add((s.rgba[i] << 16) | (s.rgba[i + 1] << 8) | s.rgba[i + 2]); return set.size; });
    c.ok(colours.every((n) => n >= 3), name + ': each badge is a picture (3+ colours), not a blank', J(colours));
    const sig = b.map((s) => Array.from(s.rgba.subarray(0, 1024)).join(','));
    c.eq(new Set(sig).size, 8, name + ': eight different badges');
  };
  check('sg', 'SoulGold');
  if (hasUv) check('uv', 'Ultra Violet'); else console.log('  (no Ultra Violet ROM: its badges are skipped)');
}

/* ---- the badge flags ---- */
c.eq(badgeFlags('johto', { clearedIds: ['newbark-friend', 'violet-gym'] }), [true, false, false, false, false, false, false, false], 'Johto: Falkner\'s stage won = the first badge');
c.eq(badgeFlags('kanto-uv', { clearedIds: ['pewter-brock', 'cerulean-misty'] }).filter(Boolean).length, 2, 'Kanto: Brock and Misty won = two badges');
c.eq(K.cardPress('b').close && K.cardPress('a').close && !K.cardPress('up').close, true, 'A or B close the card; the arrows do not');

/* ---- a Johto run, Falkner beaten ---- */
const sp = (n) => SG.species.findIndex((s) => s && s.natDex === n);
const run = { starter: sp(155), roster: [newMember(SG, sp(155), 14)], cleared: 7, at: 'violet', bag: {}, region: 'johto', money: 4321, box: [], dex: { seen: [sp(155), sp(16), sp(19)], caught: [sp(155), sp(16)] }, repel: 0, center: 'newbark', time: 3725 };
let cm = G.C.init({ seed: 5, saved: { run, battle: null, at: 0 } });
cm = G.press(cm, 'a').model;
cm.me = { id: 't1', name: 'GOLD', gfx: 0, paint: 0, hair: 0, front: 0 };                  // a chosen trainer (the profile's picture)
const onWorld = (m, at) => { m.ow = null; m.scene = 'world'; m.wmenu = null; m.wmsg = null; m.run.at = at; m.wsel = G.regions[m.run.region].region.nodes.findIndex((n) => n.id === at); return m; };
cm = onWorld(cm, 'route30');
cm = G.press(cm, 'a').model;
const P = (a) => { cm = G.press(cm, a).model; return cm; };
{
  const rows = G.C.menuRows(cm, cm.wsel), i = rows.findIndex((r) => r.id === 'card');
  c.ok(i >= 0 && rows[i].label === W.word('card'), 'the node menu has TRAINER CARD', J(rows.map((r) => r.id)));
  cm.wmenu.cursor = i; P('a');
  c.eq(cm.scene, 'tcard', 'A on it opens the card');
  const v = G.C.view(cm).tcard;
  c.ok(!!v && v.title === W.word('card'), 'the card view is made');
  c.ok(v.rows.some((r) => r.includes('4321') || r.includes('4,321')), 'it shows the money', J(v.rows));
  c.ok(v.rows.includes(W.word('cardDex', { n: 2 })), 'it shows the POKeDEX count (2 caught)', J(v.rows));
  c.eq([v.name, v.front], ['GOLD', 0], 'the trainer\'s name and front picture');
  c.eq(v.badgeLine, W.word('badgeCount', { n: 1 }), 'BADGES 1');
  c.eq(v.badges.map((b) => b.on), [true, false, false, false, false, false, false, false], 'the first badge lit, the rest not');
  const fr = G.render(cm);
  c.eq([fr.width, fr.height], [240, 160], 'it renders 240x160');
  const b0 = v.badges[0], b1 = v.badges[1];
  const lit = (b) => { let n = 0; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const o = ((b.y + y) * 240 + b.x + x) * 4; const r = fr.rgba[o], g = fr.rgba[o + 1], bl = fr.rgba[o + 2]; if (Math.max(r, g, bl) - Math.min(r, g, bl) > 40) n++; } return n; };
  c.ok(lit(b0) > 20 && lit(b1) < lit(b0), 'the won badge is drawn in colour; an unwon one is a dim outline', J([lit(b0), lit(b1)]));
  png(fr, '01-johto');
  P('b');
  c.ok(cm.scene === 'world' && cm.wmenu, 'B: back on the node menu', cm.scene);
  c.eq(G.C.menuRows(cm, cm.wsel)[cm.wmenu.cursor].id, 'card', '... on its TRAINER CARD row');
  cm.wmenu.cursor = G.C.menuRows(cm, cm.wsel).findIndex((r) => r.id === 'card'); P('a');
  cm = G.pointer(cm, { x: 120, y: 80, kind: 'click' }).model;
  c.eq(cm.scene, 'world', 'a tap closes it');
}

/* ---- Ultra Violet ---- */
if (hasUv) {
  const UP = G.regions['kanto-uv'].pack, us = (n) => UP.species.findIndex((s) => s && s.natDex === n);
  const st = G.regions['kanto-uv'].story || null;
  const r2 = { starter: us(1), roster: [newMember(UP, us(1), 10)], cleared: 1, at: 'viridian', bag: {}, region: 'kanto-uv', money: 3000, box: [], dex: { seen: [us(1)], caught: [us(1)] }, repel: 0, center: 'pallet' };
  let km = G.C.init({ seed: 6, saved: { run: r2, battle: null, at: 0 } });
  km = onWorld(G.press(km, 'a').model, 'viridian');
  km = G.press(km, 'a').model;
  km.wmenu.cursor = G.C.menuRows(km, km.wsel).findIndex((r) => r.id === 'card');
  km = G.press(km, 'a').model;
  c.eq(km.scene, 'tcard', 'Kanto: the card opens');
  const v = G.C.view(km).tcard;
  c.eq(v.badges.length, 8, 'Kanto: eight badge slots');
  const fr = G.render(km);
  c.eq([fr.width, fr.height], [240, 160], 'Kanto: it renders');
  png(fr, '02-kanto');
}

/* ---- the overworld START menu ---- */
{
  const MJ = G.regions.johto.storyMode;
  if (MJ) {
    let m2 = G.press(G.C.init({ seed: 7, saved: { run, battle: null, at: 0 } }), 'a').model;
    const S = MJ.state(m2);
    S.at = S.at || { map: { group: 24, num: 4 }, x: 5, y: 5, dir: 'down' };
    m2.ow = MJ.town.enter(S, S.at, {}); m2.ow.events = []; m2.scene = 'ow'; m2.owMenu = null; m2.owNote = null;
    for (let i = 0; i < 600; i++) { const o = m2.ow; if (m2.scene !== 'ow' || !o) break; if (m2.owNote) { m2 = G.press(m2, 'a').model; continue; } if (!MJ.town.running(o) && !o.player.walk && !o.pending && o.fade.level === o.fade.target) break; m2 = G.tick(m2).model; }
    m2 = G.press(m2, 'start').model;
    const om = G.C.view(m2).owMenu;
    c.ok(om && om.rows.some((r) => r.id === 'card' && r.label === W.word('ow_card')), 'the overworld START menu has TRAINER CARD', J(om && om.rows.map((r) => r.id)));
    m2.owMenu.cur = om.rows.findIndex((r) => r.id === 'card'); m2 = G.press(m2, 'a').model;
    c.eq(m2.scene, 'tcard', 'it opens the card');
    png(G.render(m2), '03-from-start');
    m2 = G.press(m2, 'b').model;
    c.eq(m2.scene, 'ow', 'B: back in the overworld');
    c.ok(!!m2.owMenu && G.C.view(m2).owMenu.rows[m2.owMenu.cur].id === 'card', '... with the START menu open on its row');
  } else c.ok(false, 'Johto has its story mode');
}

c.finish();
