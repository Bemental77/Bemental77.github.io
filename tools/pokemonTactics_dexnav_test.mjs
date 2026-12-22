// tools/pokemonTactics_dexnav_test.mjs -- THE POKeGEAR'S DEXNAV (RULES.md "The Pokégear"). Checks, against SoulGold's own text and tables: the module
//   (the place's Pokemon from its wild tables, each once and capped; the hiding cell's distance; a step's outcomes: found, ran near it, another
//   map; the signal's time; the level in the slot's range; the ROM's lines); the live game: the Pokégear's RIGHT is the DexNav once flags 0x98D
//   and 0x36B are set; it lists Route 29's land Pokemon (one not seen: "?", "--------"); A on one not seen does nothing; A on one seen closes the
//   Pokégear and hides it near the player (the cell marked); walking onto the cell meets it (a wild battle, its search level up); a search left
//   alone loses the signal with the ROM's line. Screens in out/gear.
//   node tools/pokemonTactics_dexnav_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics dexnav');
const SHOTS = outDir('gear');
const DX = await tmod('dexnav.js');
const GR = await tmod('gear.js');
const P = await tmod('progress.js');
const MART = await tmod('mart.js');
const WO = await tmod('wild_ow.js');
const { OPS_EMER } = await tmod('script_ops_emer.js');

const G = await buildJohtoGame();
if (!G) { console.log('  (no SoulGold ROM: the DexNav checks skipped)'); c.finish(); process.exit(0); }
const RG = G.regions[JOHTO], M = RG.storyMode, rom = RG.kit.rom, T = DX.DEXNAV_ROM.emer;
const text = (a, v = []) => MART.romFill(rom, a, v).trim();
const shot = (d, name) => { const fr = d.render(); const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, name + '.png'), s.width, s.height, s.rgba); };

/* ---- the module ---- */
c.ok(OPS_EMER.dexnav === T, 'the engine\'s ops carry it');
c.eq([text(T.title), text(T.none), text(T.capture), text(T.level, ['3']).replace('{34}', 'Lv')], ['DexNav', '--------', 'Capture first!', 'SEARCH Lv. 3'], 'the screen\'s ROM words');
c.eq(Object.values(T.lines).map((a) => text(a)), ['It couldn\'t be found nearby.\nTry looking in a different area!', 'The Pokémon got away!\nTry moving more slowly.', 'The Pokémon got away!', 'There is no reaction.\nThe signal was lost!', 'It\'s too dark to search\nfor a Pokémon!'], 'the field scripts\' ROM lines');
const h29 = M.wildHeaderAt(0, 11, 1);
const L29 = DX.dexnavList(T, h29);
c.eq(L29.land.map((r) => r.species), [16, 263, 19, 187, 163], 'Route 29\'s land Pokemon: each once, in the table\'s order');
c.eq(L29.water, [], 'no water table there');
c.eq(L29.land.find((r) => r.species === 16), { species: 16, min: Math.min(...h29.land.slots.filter((s) => s.species === 16).map((s) => s.min)), max: Math.max(...h29.land.slots.filter((s) => s.species === 16).map((s) => s.max)) }, 'a Pokemon in several slots: their whole level range');
c.eq(DX.dexnavList(T, { land: { slots: Array.from({ length: 20 }, (_x, i) => ({ species: i + 1, min: 2, max: 3 })) } }).land.length, 12, 'at most 12 land Pokemon');
{
  let k = 0; const rnd = () => k++;
  const cell = DX.hideCell(T, 50, 50, () => true, rnd);
  const dist = Math.abs(cell.x - 50) + Math.abs(cell.y - 50);
  c.ok(dist >= T.near && dist <= T.far, 'the hiding cell: 3 to 8 cells away', J(cell));
  c.eq(DX.hideCell(T, 50, 50, (x, y) => x === 50 && y === 52, rnd), null, 'a cell of the kind only 2 away: none (too near)');
  c.eq(DX.hideCell(T, 50, 50, (x, y) => x === 50 && y === 54, rnd), { x: 50, y: 54 }, 'the one cell of the kind in range');
  c.eq(DX.hideCell(T, 50, 50, () => false, rnd), null, 'no cell of the kind: none');
}
{
  const D = DX.searchStart(16, 'land', { x: 10, y: 10 }, { group: 0, num: 11 }, 2, 4), at = (x, y, g = 0, n = 11) => ({ map: { group: g, num: n }, x, y });
  c.eq([DX.searchStep(T, D, at(10, 10), false), DX.searchStep(T, D, at(10, 13), true), DX.searchStep(T, D, at(10, 15), true), DX.searchStep(T, D, at(10, 13), false), DX.searchStep(T, D, at(10, 10, 0, 12), false)],
    ['found', 'slowly', null, null, 'away'], 'a step: on the cell found; running within 4 cells it got away; walking is fine; another map: away');
  let lost = null; for (let i = 0; i < T.timeout && !lost; i++) lost = DX.searchTick(T, D);
  c.eq([lost, D.t], ['lost', T.timeout], 'the signal is lost after 15 seconds');
  const lv = new Set(); let k = 0; for (let i = 0; i < 60; i++) lv.add(DX.searchLevel(D, () => k++));
  c.eq([...lv].sort(), [2, 3, 4], 'the level: in the slot\'s range');
}

/* ---- the live game ---- */
function onRoute(seed, { dexnav = true, seen = [16, 19] } = {}) {
  const d = makeDriver(G, seed, JOHTO, { enc: 'off' });
  d.newGame(); d.tick(30);
  if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: JOHTO };
  d.c.run.roster = [P.newMember(RG.pack, 155, 20)];
  d.c.run.dex = { seen: seen.slice(), caught: [16] };
  const S = M.state(d.c);
  S.flags[GR.GEAR_ROM.emer.flag] = 1;
  for (const f of T.flags) if (dexnav) S.flags[f] = 1; else delete S.flags[f];
  const m = RG.kit.world.map(0, 11);
  let at = null;
  for (let y = 4; y < m.height - 4 && !at; y++) for (let x = 10; x < m.width - 10 && !at; x++) if (WO.tileKind('emer', m, x, y) === 'land' && !m.collision[y * m.width + x]) at = { x, y };
  d.c.ow = M.town.enter(S, { map: { group: 0, num: 11 }, x: at.x, y: at.y, dir: 'down' }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
  return d;
}
const openGear = (d) => { d.press('start'); const rows = d.view().owMenu.rows; for (let i = 0; i < rows.findIndex((r) => r.id === 'gear'); i++) d.press('down'); d.press('a'); d.tick(1); };
{
  const d = onRoute(31, { dexnav: false });
  openGear(d);
  c.ok(!d.view().owGear.apps.some((a) => a.app === 'dexnav'), 'before flags 0x98D and 0x36B: no DexNav');
}
{
  const d = onRoute(32);
  openGear(d);
  c.eq(d.view().owGear.apps.map((a) => [a.app, a.key, a.name]), [['map', 'up', 'Map'], ['dexnav', 'right', 'DexNav'], ['trophy', 'down', 'Trophies'], ['radio', 'left', 'Radio']], 'the DexNav by RIGHT');
  d.press('right');
  let v = d.view().owGear;
  c.ok(v.app === 'dexnav' && v.words.title === 'DexNav' && v.place === 'Route 29', 'RIGHT: the DexNav, the place\'s name', J([v.app, v.place]));
  c.eq(v.rows.map((r) => [r.species, r.seen]), [[16, true], [263, false], [19, true], [187, false], [163, false]], 'Route 29\'s Pokemon, the ones seen');
  c.eq([v.name, v.level, v.capture], ['Pidgey', 'SEARCH Lv. 0', ''], 'Pidgey (caught): its name and search level');
  shot(d, 'dexnav');
  d.press('right');
  v = d.view().owGear;
  c.eq([v.cur, v.name, v.level], [1, '--------', ''], 'one not seen: "--------"');
  d.press('a');
  c.ok(!!d.c.owGear && !d.c.owDexnav, 'A on one not seen: nothing');
  d.press('right');
  v = d.view().owGear;
  c.eq([v.name, v.capture], ['Rattata', 'Capture first!'], 'Rattata seen, not caught: "Capture first!"');
  d.press('a');
  const D = d.c.owDexnav, p = d.c.ow.player;
  c.ok(!d.c.owGear && D && D.species === 19 && Math.abs(D.x - p.x) + Math.abs(D.y - p.y) >= 3 && Math.abs(D.x - p.x) + Math.abs(D.y - p.y) <= 8, 'A: the Pokégear closes and Rattata hides 3 to 8 cells away', J(D));
  c.ok(WO.tileKind('emer', RG.kit.world.map(0, 11), D.x, D.y) === 'land', 'in the grass');
  c.ok(d.view().owDexnav && d.view().owDexnav.x === D.x * 16, 'the cell marked on the field');
  shot(d, 'dexnav_search');
  const r = d.walk(D.x, D.y);
  c.ok(!!d.c.owWild && d.c.owWild.species === 19, 'walking onto it: the wild battle with Rattata', J([r, d.c.owWild && d.c.owWild.species]));
  c.eq((M.state(d.c).dexnav || { lv: {} }).lv['19'], 1, 'its search level up');
  c.ok(!d.c.owDexnav, 'the search over');
}
{
  const d = onRoute(33);
  openGear(d); d.press('right'); d.press('a');
  c.ok(!!d.c.owDexnav, 'a search started');
  d.tick(T.timeout + 2);
  c.ok(!d.c.owDexnav && d.c.owNote && d.c.owNote.text === 'There is no reaction.\nThe signal was lost!', 'left alone 15 seconds: the signal is lost (the ROM\'s line)', J(d.c.owNote));
}
{
  const st = { vars: {}, flags: {}, seen: [], log: [], dexnav: { lv: { 19: 4 } } };
  c.eq(P.unpackStory(P.packStory(st)).dexnav, { lv: { 19: 4 } }, 'the search levels are saved and read back');
}

c.finish();
