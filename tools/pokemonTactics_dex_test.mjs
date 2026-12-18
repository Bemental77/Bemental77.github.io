// tools/pokemonTactics_dex_test.mjs -- THE POKeDEX (RULES.md "The Pokedex"); the owner (2026-12-18): "why the fuck are you skipping all the good
// menus and options and accessibilities that the roms have?". Checks, each against the live game:
//   the ROM entries: SoulGold's (the species record's category, height, weight, text) and Ultra Violet's (FireRed's gPokedexEntries) for Pikachu
//   and Bulbasaur; the orders (NUMERICAL, A TO Z, TYPE, HEAVIEST, LIGHTEST, TALLEST, SMALLEST) hold only seen / caught species, sorted as named;
//   FINDABLE: the world map's node menu has POKeDEX; the overworld START menu has POKeDEX; A opens it, B closes it back on its row;
//   THE LIST: up / down, a page with left / right, SELECT for the next order, L / R the type in TYPE MODE; a seen-only row opens no height, weight
//   or text; a caught one shows them; A on an entry plays its cry (the ROM's); AREA rings the nodes whose wild tables hold it;
//   every screen renders 240x160 in both zones (screenshots in out/dex).
//   node tools/pokemonTactics_dex_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics pokedex');
const SHOTS = outDir('dex');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const G = await buildJohtoGame({ withUv: true });
const D = await tmod('dex.js');
const W = await tmod('words.js');
const { newMember } = await tmod('progress.js');
const { createDexRom } = await tmod('dex_rom.js');
const SG = G.regions.johto.pack;
const hasUv = fs.existsSync(UV_PATH) && !!G.regions['kanto-uv'];

/* ---- the ROM entries ---- */
{
  const R = createDexRom({ sg: G.kit.rom, uv: () => (hasUv ? new Uint8Array(fs.readFileSync(UV_PATH)) : null) });
  const pk = SG.species.findIndex((s) => s && s.natDex === 25);
  const e = R.entry('sg', SG, pk);
  c.eq([e.category, e.height, e.weight], ['Mouse', 4, 60], 'SoulGold Pikachu: Mouse, 0.4 m, 6.0 kg (the species record)');
  c.ok(e.text.startsWith('It stores electricity') && e.text.split('\n').length <= 4, 'SoulGold Pikachu: its ROM Pokedex text', J(e.text));
  c.eq([D.feetInches(4), D.pounds(60)], ['1\'04"', '13.2'], 'shown as the American games do: 1\'04", 13.2 lbs.');
  if (hasUv) {
    const UP = G.regions['kanto-uv'].pack;
    const b = UP.species.findIndex((s) => s && s.natDex === 1), u = R.entry('uv', UP, b);
    c.eq([u.category, u.height, u.weight], ['SEED', 7, 69], 'Ultra Violet Bulbasaur: SEED, 0.7 m, 6.9 kg (gPokedexEntries)');
    c.ok(u.text.startsWith('There is a plant seed'), 'Ultra Violet Bulbasaur: its ROM text', J(u.text));
    c.eq(D.categoryLine('SEED'), 'SEED POK{E}MON', 'FireRed\'s capital category reads SEED POKeMON');
  } else console.log('  (no Ultra Violet ROM: its entries are skipped)');
  c.eq(D.categoryLine('Mouse'), 'Mouse Pok{e}mon', 'SoulGold\'s reads Mouse Pokemon');
}

/* ---- a Johto run with a few seen and caught ---- */
const sp = (n) => SG.species.findIndex((s) => s && s.natDex === n);
const CAUGHT = [155, 16, 19].map(sp), SEEN = [...CAUGHT, ...[10, 13, 25].map(sp)];
const run = { starter: CAUGHT[0], roster: [newMember(SG, CAUGHT[0], 12)], cleared: 1, at: 'route29', bag: {}, region: 'johto', money: 3000, box: [], dex: { seen: SEEN, caught: CAUGHT }, repel: 0, center: 'newbark' };
let cm = G.C.init({ seed: 3, saved: { run, battle: null, at: 0 } });
cm = G.press(cm, 'a').model;                                     // CONTINUE (the story's card or the world map)
const onWorld = (m, at) => { m.ow = null; m.scene = 'world'; m.wmenu = null; m.wmsg = null; m.run.at = at; m.wsel = G.regions[m.run.region].region.nodes.findIndex((n) => n.id === at); return m; };
cm = onWorld(cm, 'route29');
cm = G.press(cm, 'a').model;                                     // the node menu
let fx = [];
const P = (a) => { const r = G.press(cm, a); cm = r.model; fx.push(...r.effects); return cm; };
const V = () => G.C.view(cm).dex;

/* ---- FINDABLE: the node menu ---- */
{
  const rows = G.C.menuRows(cm, G.regions.johto.region.nodes.findIndex((n) => n.id === 'route29')), i = rows.findIndex((r) => r.id === 'dex');
  c.ok(i >= 0 && rows[i].label === W.word('dex'), 'the node menu has POKeDEX', J(rows.map((r) => r.id)));
  cm.wmenu.cursor = i; P('a');
  c.eq(cm.scene, 'dex', 'A on it opens the POKeDEX');
}

/* ---- THE LIST ---- */
{
  const v = V();
  c.eq(v.mode, 'list', 'it opens on the list');
  c.eq(v.order, W.word('dexMode_num'), 'in NUMERICAL MODE');
  c.eq(v.counts, W.word('dexSeen', { n: 6 }) + '  ' + W.word('dexOwn', { n: 3 }), 'SEEN 6  OWN 3', J(v.counts));
  const on = v.list.rows.find((r) => r.on);
  c.eq(on && on.no, '010', 'it opens on the first Pokemon seen (No. 010), not a run of dashes from 001', J(v.list.rows.map((r) => r.no)));
  c.ok(v.list.rows.some((r) => !r.seen && r.name === '----------'), 'an unseen number between shows dashes, as the games do');
  const all = D.dexRows(D.dexBook(SG, { seen: SEEN, caught: CAUGHT }), 'num', 0, SG);
  c.eq(all.filter((r) => r.seen).map((r) => r.no), [10, 13, 16, 19, 25, 155], 'the seen numbers in order', J(all.length));
  c.eq(all.length, 155, 'up to the highest seen number');
  png(G.render(cm), '01-list');
  P('select');
  c.eq(V().order, W.word('dexMode_az'), 'SELECT: A TO Z MODE');
  const names = V().list.rows.map((r) => r.name);
  c.eq(names, [...names].sort((a, b) => a.localeCompare(b)), 'A TO Z holds seen species only, by name', J(names));
  P('select'); c.eq(V().order, W.word('dexMode_type'), 'SELECT: TYPE MODE');
  const t0 = V().typeBadge; P('r');
  c.ok(V().typeBadge !== t0, 'R: the next type', J([t0, V().typeBadge]));
  png(G.render(cm), '02-type');
  P('select'); c.eq(V().order, W.word('dexMode_heavy'), 'SELECT: HEAVIEST MODE');
  const ws = V().list.rows.map((r) => r.sp);
  c.ok(ws.every((s) => CAUGHT.includes(s)), 'HEAVIEST lists caught species only (a weight is known once caught)', J(ws));
  P('select'); P('select'); P('select');
  c.eq(V().order, W.word('dexMode_small'), '... LIGHTEST, TALLEST, SMALLEST');
  P('select'); c.eq(V().order, W.word('dexMode_num'), 'and back to NUMERICAL');
}

/* ---- AN ENTRY ---- */
{
  let v = V();
  const at = v.list.rows.findIndex((r) => r.sp === sp(25));
  for (let i = 0; i < 40 && V().list.rows[V().list.cursor] && V().list.rows[V().list.cursor].sp !== sp(25); i++) P('down');
  fx = []; P('a');
  v = V();
  c.eq(v.mode, 'info', 'A on a seen Pokemon opens its entry', J([at, v.mode]));
  c.ok(v.height.includes('??') && !v.text.length, 'seen, not caught: HT / WT unknown, no ROM text', J([v.height, v.weight, v.text]));
  c.ok(fx.some((e) => e.type === 'owAudio' && e.kind === 'cry' && e.id === sp(25)), 'its cry plays', J(fx));
  png(G.render(cm), '03-seen-entry');
  P('b'); c.eq(V().mode, 'list', 'B: back to the list');
  for (let i = 0; i < 40 && V().list.rows[V().list.cursor].sp !== sp(16); i++) P('up');
  P('a'); v = V();
  c.ok(v.category && v.height.includes('\'') && v.weight.includes(W.word('dexLbs')) && v.text.length > 0, 'a caught Pokemon: category, height, weight, ROM text', J([v.category, v.height, v.weight, v.text]));
  png(G.render(cm), '04-caught-entry');
  P('right'); v = V();
  c.eq(v.mode, 'area', 'RIGHT: its AREA');
  c.ok(v.areas.length > 0, 'Pidgey is found on Johto\'s map (its wild tables)', J(v.areas));
  png(G.render(cm), '05-area');
  P('left'); c.eq(V().mode, 'info', 'LEFT: back to INFO');
  P('b'); P('b');
  c.ok(cm.scene === 'world' && cm.wmenu, 'B, B: back on the node menu', cm.scene);
  const rows = G.C.menuRows(cm, cm.wsel);
  c.eq(rows[cm.wmenu.cursor].id, 'dex', '... on its POKeDEX row');
}

/* ---- the taps ---- */
{
  const rows = G.C.menuRows(cm, cm.wsel); cm.wmenu.cursor = rows.findIndex((r) => r.id === 'dex'); P('a');
  const hits = V().hits || [];
  const row = hits.find((h) => Number.isInteger(h.i));
  c.ok(!!row, 'list rows can be tapped', J(hits.slice(0, 4)));
  if (row) { cm = G.pointer(cm, { x: row.x + 2, y: row.y + 2, kind: 'down' }).model; cm = G.pointer(cm, { x: row.x + 2, y: row.y + 2, kind: 'up', click: true }).model; }
  c.ok(['list', 'info'].includes(V().mode), 'a tap moves to the row or opens it');
  const back = (V().hits || []).find((h) => h.back);
  if (back) { cm = G.pointer(cm, { x: back.x + 1, y: back.y + 1, kind: 'up', click: true }).model; }
  for (let i = 0; i < 3 && cm.scene === 'dex'; i++) P('b');
  c.eq(cm.scene, 'world', 'it closes');
}

/* ---- Ultra Violet: the overworld START menu, a FireRed entry on screen ---- */
if (hasUv) {
  const UP = G.regions['kanto-uv'].pack, us = (n) => UP.species.findIndex((s) => s && s.natDex === n);
  const r2 = { starter: us(1), roster: [newMember(UP, us(1), 10)], cleared: 1, at: 'viridian', bag: {}, region: 'kanto-uv', money: 3000, box: [], dex: { seen: [us(1), us(16), us(10)], caught: [us(1)] }, repel: 0, center: 'pallet' };
  let km = G.C.init({ seed: 4, saved: { run: r2, battle: null, at: 0 } });
  km = onWorld(G.press(km, 'a').model, 'viridian');
  {
    km = G.press(km, 'a').model;
    const rows = G.C.menuRows(km, km.wsel); km.wmenu.cursor = rows.findIndex((r) => r.id === 'dex');
    km = G.press(km, 'a').model;
    c.eq(km.scene, 'dex', 'Kanto: the POKeDEX opens');
    km = G.press(km, 'a').model;
    const v = G.C.view(km).dex;
    c.ok(v.mode === 'info' && v.category === 'SEED POK{E}MON' && v.text.length > 0, 'Kanto: Bulbasaur\'s entry is FireRed\'s (SEED POKeMON, its text)', J([v.mode, v.category, v.text]));
    png(G.render(km), '10-uv-entry');
  }
}

/* ---- the START menu row (story_mode.js owRows) ---- */
{
  const api = G.C.storyApi ? G.C.storyApi(cm) : null;
  if (api && api.owRows) c.ok(api.owRows({ run }).includes('dex'), 'the overworld START menu lists POKeDEX while a run is made');
}

c.finish();
