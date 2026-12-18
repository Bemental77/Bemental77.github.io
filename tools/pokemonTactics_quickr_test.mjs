// tools/pokemonTactics_quickr_test.mjs -- (quickr) THE RANDOM QUICK BATTLE: each new QUICK BATTLE draws 4 Pokemon a side from game.js QUICK_POOL, all at
// L15, from the battle's seed (the same seed always gives the same eight); every pool member knows 2+ damaging moves at L15 in this ROM; both sides
// are built by the same rule; the battle plays to a result; a suspend record says roster 'r15' and resumes on the same sim hash; an older 4-a-side
// record (team 4, no roster) still resumes on the fixed Mareep / Natu battle; the debug report's record replays. Node + ROM, no browser.
//   node tools/pokemonTactics_quickr_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { readRom, tmod, root, makeCounter, J } from './pokemonTactics_lib.mjs';
import { playStage, makePlayer } from './pokemonTactics_play.mjs';

const t = makeCounter('quickr');
const rd = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const rom = readRom();
const manifest = rd('pokemonTactics/stage.manifest.json');
const { buildCampaignGame } = await tmod('campaign_game.js');
const { buildGame, quickRoster, QUICK_POOL, QUICK_LEVEL, QUICK_SIDE } = await tmod('game.js');
const { levelUpMoves, moveMeta } = await tmod('units.js');
const { classifyGrid, canStand } = await tmod('terrain.js');
const G = buildCampaignGame({ rom, manifest, storyManifest: rd('pokemonTactics/story.manifest.json'), textManifest: rd('pokemonarena/text_manifest.json') });
const C = G.C, pack = G.kit.pack;
const side = (us, s) => us.filter((u) => u.side === s);

// A. the pool
t.eq([QUICK_LEVEL, QUICK_SIDE], [15, 4], 'A1 level 15, 4 a side');
t.ok(QUICK_POOL.length >= 40 && new Set(QUICK_POOL).size === QUICK_POOL.length, 'A2 40+ different species in the pool', QUICK_POOL.length);
const weak = QUICK_POOL.filter((s) => !pack.species[s] || levelUpMoves(pack, s, QUICK_LEVEL).filter((m) => moveMeta(pack, m).kind === 'damage').length < 2);
t.eq(weak, [], 'A3 every pool species is in the ROM and knows 2+ damaging moves at L15');
const types = new Set(QUICK_POOL.flatMap((s) => pack.species[s].types || []));
t.ok(types.size >= 14, 'A4 the pool covers 14+ types', [...types].join(','));

// B. the draw
const seeds = Array.from({ length: 40 }, (_, i) => (i * 2654435761 + 17) >>> 0);
t.ok(seeds.every((s) => J(quickRoster(s)) === J(quickRoster(s))), 'B1 the same seed gives the same roster');
t.ok(seeds.every((s) => { const r = quickRoster(s); return [r.squad, r.foes].every((x) => x.length === 4 && new Set(x).size === 4 && x.every((y) => QUICK_POOL.includes(y))); }), 'B2 4 different pool species a side');
t.ok(new Set(seeds.map((s) => J(quickRoster(s)))).size === seeds.length, 'B3 40 seeds give 40 different rosters');
const seen = new Set(seeds.flatMap((s) => [...quickRoster(s).squad, ...quickRoster(s).foes]));
t.ok(seen.size >= QUICK_POOL.length * 0.8, 'B4 most of the pool turns up over 40 battles', seen.size + ' of ' + QUICK_POOL.length);

// C. the game of a roster
{
  const r = quickRoster(5), g = buildGame({ rom, manifest, kit: G.kit, roster: r });
  t.eq(side(g.units, 0).map((u) => u.species), r.squad, 'C1 your four are the roster\'s squad');
  t.eq(side(g.units, 1).map((u) => u.species), r.foes, 'C2 the foes are the roster\'s foes');
  t.eq(g.units.map((u) => u.id), ['P0', 'P1', 'P2', 'P3', 'F0', 'F1', 'F2', 'F3'], 'C3 unit ids');
  t.ok(g.units.every((u) => u.level === 15), 'C4 every unit at L15');
  t.ok(g.units.every((u) => J(u.rec.iv) === J(g.units[0].rec.iv) && u.rec.nature === 0), 'C5 both sides on the same IV and nature rule');
  t.ok(g.team === 4 && J(g.roster) === J(r), 'C6 the game says team 4 and keeps its roster');
}

// D. QUICK BATTLE from the title: the roster of its seed; the next one a new seed and a new roster
const startQuick = (c0) => {
  let c = c0;
  const rows = C.titleRows(c), qi = rows.findIndex((r) => r.id === 'quick');
  for (let i = 0; i < 12 && c.cur !== qi; i++) c = C.press(c, 'down').model;
  return C.press(c, 'a').model;
};
for (const seed of [1, 7, 42, 0xdeadbeef]) {
  const c = startQuick(C.init({ seed })), st = C.stage(c), us = st.model.sim.units, r = quickRoster(st.model.seed);
  t.ok(c.scene === 'quick' && st.game.roster && J(st.game.roster) === J(r), 'D1 QUICK BATTLE fields the roster of its seed (seed ' + seed + ')');
  t.eq([side(us, 0).map((u) => u.species), side(us, 1).map((u) => u.species)], [r.squad, r.foes], 'D2 those eight are on the map (seed ' + seed + ')');
  const cells = us.map((u) => u.cell), ter = classifyGrid(st.game.stage.raw);
  t.ok(new Set(cells).size === 8 && us.every((u) => canStand(ter, u, u.cell)), 'D3 every unit on its own cell, where it may stand (seed ' + seed + ')');
}
{
  let c = startQuick(C.init({ seed: 3 }));
  const r1 = C.stage(c).game.roster, s1 = C.stage(c).model.seed;
  // back on the title (as after a finished battle): the next QUICK BATTLE has a new seed
  c = { ...c, scene: 'title', inner: null, cur: 0 };
  const c2 = startQuick(c), s2 = C.stage(c2).model.seed;
  t.ok(s2 !== s1 && J(C.stage(c2).game.roster) === J(quickRoster(s2)) && J(C.stage(c2).game.roster) !== J(r1), 'D4 the next QUICK BATTLE: a new seed, a new roster');
}

// E. it plays to a result on several seeds, and replays
for (const seed of [1, 7, 42, 2025, 31337, 777]) {
  const g = G.quickFor(seed), r = playStage(g, seed, { maxTurns: 60 });
  t.ok(!r.stalled && (r.winner === 0 || r.winner === 1), 'E1 the battle ends (seed ' + seed + ')', J({ winner: r.winner, turn: r.model.sim && r.model.sim.turn }));
  const log = g.tactics.commands(r.model);
  t.ok(['P0', 'P1', 'P2', 'P3', 'F0', 'F1', 'F2', 'F3'].filter((id) => log.some((x) => x.unit === id)).length >= 6, 'E2 most units take turns (seed ' + seed + ')');
  t.eq(g.replay(r.model.seed, log, r.model.sim.feat || []).hash, g.tactics.hash(r.model), 'E3 sim.replay of the log = the live hash (seed ' + seed + ')');
}

// F. suspend + resume: roster r15, same hash
{
  let c = startQuick(C.init({ seed: 77 }));
  const g = C.stage(c).game, p = makePlayer(g);
  for (let i = 0; i < 20000 && g.tactics.commands(C.stage(c).model).length < 8; i++) { const k = p.next(C.stage(c).model); if (k === null) break; c = (k === 'tick' ? C.tick(c, null) : C.press(c, k)).model; }
  for (let i = 0; i < 5000 && (C.stage(c).model.scene !== 'map' || g.tactics.busy(C.stage(c).model)); i++) c = C.tick(c, null).model;
  const rec = C.saveRecord(c);
  t.ok(rec && rec.record && rec.record.team === 4 && rec.record.roster === 'r15' && rec.record.commands.length >= 8, 'F1 the suspend record says team 4, roster r15', J(rec && rec.record && { team: rec.record.team, roster: rec.record.roster }));
  const h0 = g.tactics.hash(C.stage(c).model);
  const c2 = startQuick(C.init({ seed: 5, quick: JSON.parse(JSON.stringify(rec.record)) })), st2 = C.stage(c2);
  t.ok(c2.scene === 'quick' && st2 && J(st2.game.roster) === J(g.roster) && !c2.q3 && !c2.q4, 'F2 RESUME QUICK BATTLE comes back on the same eight');
  t.eq(st2 && st2.game.tactics.hash(st2.model), h0, 'F3 the same sim hash');
  const rec2 = C.saveRecord(c2);
  t.ok(rec2 && rec2.record && rec2.record.roster === 'r15', 'F4 saved again: still roster r15');
}

// G. an older 4-a-side record (team 4, no roster): the fixed Mareep / Natu battle, and it keeps saving as one
{
  const Q = G.quick, T = Q.tactics, p = makePlayer(Q);
  let m = T.begin(11);
  for (let i = 0; i < 20000 && T.commands(m).length < 6; i++) { const k = p.next(m); if (k === null) break; m = (k === 'tick' ? T.tick(m) : T.press(m, k)).model; }
  for (let i = 0; i < 5000 && (m.scene !== 'map' || T.busy(m)); i++) m = T.tick(m).model;
  const old = JSON.parse(JSON.stringify({ v: 1, team: 4, seed: 11, commands: T.commands(m), genre: T.genreSave(m) }));
  const c = startQuick(C.init({ seed: 3, quick: old })), st = C.stage(c);
  t.ok(c.scene === 'quick' && st && st.game === Q && c.q4 === true, 'G1 an older 4-a-side suspend resumes on the fixed battle');
  t.eq(st && T.hash(st.model), T.hash(m), 'G2 the same sim hash');
  const rec = C.saveRecord(c);
  t.ok(rec && rec.record && rec.record.team === 4 && rec.record.roster === undefined, 'G3 its save stays a fixed 4-a-side record');
}

// H. the debug report's record follows the game and replays
{
  const { battleOf } = await tmod('debug_report.js');
  const c = startQuick(C.init({ seed: 21 })), st = C.stage(c), g = st.game;
  let m = st.model; const p = makePlayer(g);
  for (let i = 0; i < 20000 && g.tactics.commands(m).length < 3; i++) { const k = p.next(m); if (k === null) break; m = (k === 'tick' ? g.tactics.tick(m) : g.tactics.press(m, k)).model; }
  const b = battleOf({ camp: { ...c, inner: m }, C, model: m, T: g.tactics, game: g });
  t.ok(b.record && b.record.roster === 'r15' && b.replayHash === b.simHash, 'H1 the debug report\'s quick record says roster r15 and replays');
}

t.finish();
