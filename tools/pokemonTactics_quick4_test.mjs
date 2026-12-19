// tools/pokemonTactics_quick4_test.mjs -- (quick4, 1.1.20) THE QUICK BATTLE IS 4 A SIDE: the title's QUICK BATTLE puts four Pokemon on each side
// (the manifest squad + team4.squad against Falkner's ROM party + team4.foes), every one on its own standable cell; the scripted player plays it to a
// result on many seeds (no stand-off); ((quickr) the title's QUICK BATTLE is now 4 RANDOM a side: quickr_test; this game stays for a suspend from
// 1.1.20 on) a 4-a-side suspend record carries team 4 and resumes on the same sim hash; a quick battle suspended before 1.1.20
// (a record with no team) still resumes on the 3-a-side game it was played on. Node + ROM, no browser.
//   node tools/pokemonTactics_quick4_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { readRom, tmod, root, makeCounter, J } from './pokemonTactics_lib.mjs';
import { playStage } from './pokemonTactics_play.mjs';

const t = makeCounter('quick4');
const rd = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const rom = readRom();
const manifest = rd('pokemonTactics/stage.manifest.json');
const { buildCampaignGame } = await tmod('campaign_game.js');
const { buildGame } = await tmod('game.js');
const { classifyGrid, canStand } = await tmod('terrain.js');
const G = buildCampaignGame({ rom, manifest, storyManifest: rd('pokemonTactics/story.manifest.json'), textManifest: rd('pokemonarena/text_manifest.json') });
const C = G.C, pack = G.kit.pack;
const name = (u) => pack.species[u.species].name;
const side = (us, s) => us.filter((u) => u.side === s);

// A. the units
const Q = G.quick, Q3 = G.quickOld();
t.eq(Q.team, 4, 'A1 G.quick is the 4-a-side game');
t.eq(side(Q.units, 0).map(name), ['Chikorita', 'Cyndaquil', 'Totodile', 'Mareep'], 'A2 your four: the three starters + Mareep');
t.eq(side(Q.units, 1).map(name), ['Pidgey', 'Gligar', 'Pidgeotto', 'Natu'], 'A3 Falkner\'s four: his ROM party + Bird Keeper Rod\'s Natu');
t.eq(Q.units.map((u) => u.id), ['P0', 'P1', 'P2', 'P3', 'F0', 'F1', 'F2', 'F3'], 'A4 unit ids');
t.ok(Q.units.every((u) => u.level >= 10 && u.level <= 12 && u.moves.length >= 1), 'A5 levels 10..12, every unit has a move', J(Q.units.map((u) => [u.id, u.level, u.moves.length])));
t.eq(side(Q.units, 0).map((u) => u.level), [12, 12, 12, 12], 'A6 your side at the squad level (12)');
t.eq(Q3.team, 3, 'A7 quickOld is the 3-a-side game');
t.eq(Q3.units.map((u) => u.id), ['P0', 'P1', 'P2', 'F0', 'F1', 'F2'], 'A8 the 3-a-side game is unchanged');
t.eq(J(buildGame({ rom, manifest, kit: G.kit }).units), J(Q3.units), 'A9 buildGame without team = the 3-a-side game (the old default)');
let threw = false; try { buildGame({ rom, manifest, kit: G.kit, team: 5 }); } catch (_e) { threw = true; }
t.ok(threw, 'A10 any other team size throws');

// B. the start through the title, on many seeds: four each side, own cells, standable
const startQuick = (seed, quick = null) => {
  let c = C.init({ seed, quick });
  const rows = C.titleRows(c), qi = rows.findIndex((r) => r.id === 'quick');
  for (let i = 0; i < 12 && c.cur !== qi; i++) c = C.press(c, 'down').model;
  return C.press(c, 'a').model;
};
for (const seed of [1, 2, 7, 42, 1234, 99991, 0xdeadbeef]) {
  const c = startQuick(seed), st = C.stage(c);
  const us = st && st.model.sim ? st.model.sim.units : [];
  t.ok(c.scene === 'quick' && st && st.game.team === 4, 'B1 QUICK BATTLE starts a 4-a-side game (seed ' + seed + ')');
  t.eq([side(us, 0).length, side(us, 1).length], [4, 4], 'B2 4 v 4 on the map (seed ' + seed + ')');
  const cells = us.map((u) => u.cell);
  t.ok(new Set(cells).size === cells.length && cells.every((x) => x >= 0), 'B3 every unit on its own cell (seed ' + seed + ')', J(cells));
  const ter = classifyGrid(st.game.stage.raw);
  t.ok(us.every((u) => canStand(ter, u, u.cell)), 'B4 every unit stands where it may (seed ' + seed + ')');
}

// C. it plays to a result (both sides act; no stand-off) on several seeds
for (const seed of [1, 7, 42, 2025, 31337]) {
  const r = playStage(Q, seed, { maxTurns: 60 });
  t.ok(!r.stalled && (r.winner === 0 || r.winner === 1), 'C1 the 4-a-side battle ends (seed ' + seed + ')', J({ winner: r.winner, turn: r.model.sim && r.model.sim.turn }));
  const log = Q.tactics.commands(r.model);
  t.ok(log.some((x) => x.unit === 'P3') && log.some((x) => x.unit === 'F3'), 'C2 Mareep and Natu both take turns (seed ' + seed + ')');
  t.eq(Q.replay(r.model.seed, log, r.model.sim.feat || []).hash, Q.tactics.hash(r.model), 'C3 sim.replay of the log = the live hash (seed ' + seed + ')');
}

// D. suspend + resume (4 a side, (quickr) a record from 1.1.20 on: team 4 and no roster) comes back on the fixed battle with the same hash
{
  const { makePlayer } = await import('./pokemonTactics_play.mjs');
  const p = makePlayer(Q);
  let m = Q.tactics.begin(77);
  for (let i = 0; i < 20000 && Q.tactics.commands(m).length < 8; i++) { const k = p.next(m); if (k === null) break; m = (k === 'tick' ? Q.tactics.tick(m) : Q.tactics.press(m, k)).model; }
  for (let i = 0; i < 5000 && (m.scene !== 'map' || Q.tactics.busy(m)); i++) m = Q.tactics.tick(m).model;
  const rec = { key: 'quick', record: { v: 1, team: 4, seed: 77, commands: Q.tactics.commands(m), genre: Q.tactics.genreSave(m) } };
  t.ok(rec.record.commands.length >= 8, 'D1 a 4-a-side record of 8+ commands', rec.record.commands.length);
  const h0 = Q.tactics.hash(m);
  const back = JSON.parse(JSON.stringify(rec.record));
  const c2 = startQuick(5, back);
  const st2 = C.stage(c2);
  t.ok(c2.scene === 'quick' && st2 && st2.game === Q && !c2.q3 && c2.q4 === true, 'D2 RESUME QUICK BATTLE comes back on the 4-a-side game');
  t.eq(st2 && Q.tactics.hash(st2.model), h0, 'D3 the resumed battle has the same sim hash');
  t.eq(side(st2.model.sim.units, 0).length + side(st2.model.sim.units, 1).length, 8, 'D4 eight units after the resume');
  const rec2 = C.saveRecord(c2);
  t.ok(rec2 && rec2.record && rec2.record.team === 4 && rec2.record.roster === undefined, 'D5 saved again: still team 4, no roster');
}

// E. a quick battle suspended before 1.1.20 (no team): resumes on the 3-a-side game, and keeps saving as one
{
  // the record exactly as campaign.js saveRecord wrote it up to 1.1.16: the 3-a-side game begun on its seed, a few moves, { v: 1, seed, commands, genre }
  const { makePlayer } = await import('./pokemonTactics_play.mjs');
  const T3 = Q3.tactics, p3 = makePlayer(Q3);
  let m3 = T3.begin(11);
  for (let i = 0; i < 20000 && T3.commands(m3).length < 6; i++) { const k = p3.next(m3); if (k === null) break; m3 = (k === 'tick' ? T3.tick(m3) : T3.press(m3, k)).model; }
  for (let i = 0; i < 5000 && (m3.scene !== 'map' || T3.busy(m3)); i++) m3 = T3.tick(m3).model;
  const cmds = T3.commands(m3);
  t.ok(cmds.length >= 6, 'E0 a 3-a-side log of 6+ commands', cmds.length);
  const old = JSON.parse(JSON.stringify({ v: 1, seed: 11, commands: cmds, genre: T3.genreSave(m3), at: 1 }));
  const h = T3.hash(m3);
  const c = startQuick(3, old), st = C.stage(c);
  t.ok(c.scene === 'quick' && st && st.game === Q3 && c.q3 === true, 'E1 an old suspend resumes on the 3-a-side game', J({ scene: c.scene, note: c.note }));
  t.eq(st && st.model.sim.units.length, 6, 'E2 six units (3 v 3)');
  t.eq(st && Q3.tactics.hash(st.model), h, 'E3 same sim hash as its replay');
  const rec = C.saveRecord(c);
  t.ok(rec && rec.record && rec.record.team === undefined && rec.record.commands.length === cmds.length, 'E4 its save stays a 3-a-side record (no team)', J(rec && rec.record && Object.keys(rec.record)));
  // RETREAT / the end leaves it: the next QUICK BATTLE is 4 a side
  const after = C.press(C.init({ seed: 3 }), 'a');
  const c3 = startQuick(9);
  t.ok(C.stage(c3).game.team === 4 && !c3.q3, 'E5 a new QUICK BATTLE after it is 4 a side');
  void after;
}

// F. the debug report's record follows the game
{
  const { battleOf } = await tmod('debug_report.js');
  const c = { ...startQuick(21), q4: true };   // (quickr) the fixed 4-a-side battle (an older suspend resumed)
  let m = Q.tactics.begin(21); const p = (await import('./pokemonTactics_play.mjs')).makePlayer(Q);
  for (let i = 0; i < 20000 && Q.tactics.commands(m).length < 3; i++) { const k = p.next(m); if (k === null) break; m = (k === 'tick' ? Q.tactics.tick(m) : Q.tactics.press(m, k)).model; }
  const b = battleOf({ camp: { ...c, inner: m }, C, model: m, T: Q.tactics, game: Q });
  t.ok(b.record && b.record.team === 4 && b.replayHash === b.simHash, 'F1 the debug report\'s quick record says team 4 and replays', J({ team: b.record && b.record.team, ok: b.replayHash === b.simHash }));
}

t.finish();
