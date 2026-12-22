// tools/pokemonTactics_gear_test.mjs -- THE POKeGEAR (RULES.md "The Pokégear"). Checks, against SoulGold's own code and text: the module (the START
//   table's Pokégear, the dial's stations, Team Rocket and the Unown's signal, the password's formula and its 30 words, the lines cut where the ROM
//   cuts them, each station's lines and song); the live game: the START menu has the Pokégear row only once flag 0x98E is set, after the Bag; it
//   opens on its apps (Map UP, Trophies DOWN, Radio LEFT: the ROM's names); LEFT opens the radio; LEFT / RIGHT turn the dial (0..63); a station shows
//   its name and its lines one at a time; the music is the station's song; B goes back to the apps (no song), B again closes it; UP: the map, its
//   cursor on the player's place and that place's ROM name, the pad moving it. Screens in out/gear.
//   node tools/pokemonTactics_gear_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics pokegear');
const SHOTS = outDir('gear');
const GR = await tmod('gear.js');
const P = await tmod('progress.js');
const MART = await tmod('mart.js');
const AU = await tmod('audio.js');
const { OPS_EMER } = await tmod('script_ops_emer.js');

const G = await buildJohtoGame();
if (!G) { console.log('  (no SoulGold ROM: the Pokégear checks skipped)'); c.finish(); process.exit(0); }
const RG = G.regions[JOHTO], M = RG.storyMode, rom = RG.kit.rom, T = GR.GEAR_ROM.emer, R = T.radio;
const text = (a, v = []) => MART.romFill(rom, a, v).trim();
const slice = ([a, b]) => MART.romFill(Uint8Array.from([...rom.subarray(a, b), 0xff]), 0).trim();

/* ---- the module ---- */
c.ok(GR.gearOk(rom, T), 'the START table\'s fourth row is the Pokégear (0x08F3C858)');
c.ok(OPS_EMER.gear === T, 'the engine\'s ops carry it');
c.eq([text(T.name), text(R.title)], ['Pokégear', 'Radio'], 'the ROM\'s words');
c.eq([0, 12, 13, 14, 22, 32, 41, 63].map((d) => GR.stationAt(R, d)), [0, 0, 1, 0, 2, 3, 0, 0], 'the stations at 13, 22, 32 (41 away from the Ruins)');
c.eq([GR.stationAt(R, 41, { section: 0xfa }), GR.stationAt(R, 13, { rocketVar: 6 }), GR.stationAt(R, 13, { rocketVar: 9 }), GR.stationAt(R, 13, { rocketVar: 10 })], [4, 5, 5, 1], 'the Unown\'s signal in section 0xFA; Team Rocket over Oak while VAR 0x4059 is 6..9');
c.eq([0, 1, 2, 3, 4, 5].map((k) => text(R.names[k])), ['- - - -', 'Oak\'s Pokémon Talk', 'Pokémon Music', 'Buena\'s Password', '?????', 'Team Rocket'], 'the station names');
{
  const a = Math.imul(100, 0x41c64e6d) >>> 0, b = (a ^ 0x045d9f3b) >>> 0;
  c.eq(GR.passwordIndex(100, 0), (((a ^ (a >>> 16)) >>> 0) % 10) * 3 + (((b ^ (b >>> 16)) >>> 0) % 3), 'the password: the ROM\'s formula (0x0FD0D8)');
  const seen = new Set(); for (let d = 0; d < 400; d++) seen.add(GR.passwordIndex(d, 0));
  c.ok(seen.size > 20 && [...seen].every((i) => i >= 0 && i < 30), 'the days reach most of the 30 words', seen.size);
}
const rnd = (v) => () => v << 16;
const oak = GR.tune(R, 1, { rom, text, slice, rand: rnd(3) });
c.ok(oak.show === 3 && oak.lines[0].startsWith('Mary:') && oak.lines.length > 4 && oak.lines.length <= 12 && oak.song === 0x36a, 'Oak\'s Pokémon Talk: show (Random() >> 16) & 7, cut at its line breaks, song 0x36A', J(oak.lines.slice(0, 2)));
c.eq(GR.tune(R, 2, { rom, text, slice, rand: rnd(0), days: 10 }), { lines: ['Ben: Pokémon Music Channel!', 'It\'s me, DJ Ben!', 'Today\'s tune is Pokémon March!'], song: 0x367 }, 'Pokémon Music on an even day: March');
c.eq(GR.tune(R, 2, { rom, text, slice, rand: rnd(0), days: 11 }).lines[2], 'Today\'s tune is Pokémon Lullaby!', 'an odd day: Lullaby');
const pw = GR.tune(R, 3, { rom, text, slice, rand: rnd(0), days: 5, hour: 18 });
c.ok(pw.lines.length === 6 && pw.lines[0] === 'Buena: Buena here!' && pw.lines[3] === pw.password + '!' && pw.song === 0x36b, 'Buena from 18:00: today\'s password in its lines', J(pw.lines));
c.eq(GR.tune(R, 3, { rom, text, slice, rand: rnd(0), days: 5, hour: 17 }), { lines: ['Buena\'s Password is off air.', 'Tune in from 6 PM to midnight!'], song: 0, off: true }, 'before 18:00: off air');
c.eq(GR.tune(R, 5, { rom, text, slice, rand: rnd(0) }).lines[1], 'Team Rocket!', 'Team Rocket\'s broadcast');
c.eq(GR.tune(R, 0, { rom, text, slice, rand: rnd(0) }), { lines: [], song: 0 }, 'noise: no lines, no song');

/* ---- the live game ---- */
function inField(seed, gear = true) {
  const d = makeDriver(G, seed, JOHTO, { enc: 'off' });
  d.newGame(); d.tick(30); d.c.hour = 20; d.c.day = 40;
  if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: JOHTO };
  d.c.run.roster = [P.newMember(RG.pack, 155, 20)];
  const S = M.state(d.c);
  if (gear) S.flags[T.flag] = 1; else delete S.flags[T.flag];
  d.c.ow = M.town.enter(S, { map: { group: 5, num: 34 }, x: 10, y: 10, dir: 'up' }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
  return d;
}
const rowsOf = (d) => { d.press('start'); const r = d.view().owMenu.rows.map((x) => x.id); return r; };
{
  const d = inField(11, false);
  c.ok(!rowsOf(d).includes('gear'), 'no Pokégear row before flag 0x98E');
}
{
  const d = inField(12);
  const rows = rowsOf(d);
  c.eq(rows.indexOf('gear'), rows.indexOf('bag') + 1, 'the Pokégear row, after the Bag', J(rows));
  c.eq(d.view().owMenu.rows.find((r) => r.id === 'gear').label, 'POK{E}GEAR', 'its word');
  for (let i = 0; i < rows.indexOf('gear'); i++) d.press('down');
  d.press('a'); d.tick(2);
  const home = d.view().owGear;
  c.ok(!!d.c.owGear && home.app === 'home', 'A: the Pokégear, on its apps');
  c.eq(home.apps.map((a) => [a.app, a.key, a.name]), [['map', 'up', 'Map'], ['trophy', 'down', 'Trophies'], ['radio', 'left', 'Radio']], 'its apps: the ROM\'s names by their pad buttons (0x087C4CE8)');
  { const fr = d.render(); const s2 = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, 'home.png'), s2.width, s2.height, s2.rgba); }
  d.press('up');
  let mv = d.view().owGear;
  c.ok(mv.app === 'map' && mv.here >= 0 && mv.cur === mv.here && mv.name === 'Goldenrod City', 'UP: the map, its cursor on the player\'s place (the Game Corner: Goldenrod City)', J([mv.here, mv.name]));
  { const fr = d.render(); const s2 = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, 'map.png'), s2.width, s2.height, s2.rgba); }
  const names = new Set([mv.name]);
  for (const k of ['left', 'left', 'up', 'right', 'right', 'down', 'down']) { d.press(k); names.add(d.view().owGear.name); }
  c.ok(names.size >= 4 && [...names].every((n) => n.length > 0), 'the pad moves it from place to place, each with its ROM name', J([...names]));
  d.press('b');
  c.eq(d.view().owGear.app, 'home', 'B: back to the apps');
  d.press('left');
  c.ok(d.view().owGear.app === 'radio', 'LEFT: the radio');
  c.eq([d.view().owGear.dial, d.view().owGear.state, d.view().owGear.name], [0, 0, '- - - -'], 'the dial at 0: noise');
  d.press('left'); c.eq(d.view().owGear.dial, 0, 'not below 0');
  for (let i = 0; i < 22; i++) d.press('right');
  d.tick(1);
  let v = d.view().owGear;
  c.eq([v.dial, v.name, v.line, v.song], [22, 'Pokémon Music', 'Ben: Pokémon Music Channel!', 0x367], '22: Pokémon Music (day 40: March)');
  const plan = { zones: {}, names: null };
  c.eq(AU.songFor(d.c, plan) && AU.songFor(d.c, plan).key, 'song:' + 0x367, 'the music: the station\'s ROM song');
  d.tick(90);
  c.eq(d.view().owGear.line, 'It\'s me, DJ Ben!', 'the next line 90 frames on');
  d.tick(180);
  c.eq(d.view().owGear.line, 'Ben: Pokémon Music Channel!', 'and round again');
  for (let i = 0; i < 10; i++) d.press('right');
  v = d.view().owGear;
  c.ok(v.dial === 32 && v.name === 'Buena\'s Password' && v.song === 0x36b, '32: Buena on air at 20:00', J(v));
  const fr = d.render(); const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, 'radio.png'), s.width, s.height, s.rgba);
  for (let i = 0; i < 40; i++) d.press('right');
  c.eq(d.view().owGear.dial, 63, 'not past 63');
  d.press('b');
  c.ok(d.view().owGear.app === 'home' && !AU.songFor(d.c, plan).key.startsWith('song:' + 0x36b), 'B: back to the apps, the station\'s song stopped');
  d.press('b');
  c.ok(!d.c.owGear && !d.c.owMenu, 'B again: closed');
}

c.finish();
