// tools/pokemonTactics_deploy5_test.mjs -- [deploy5] THE CAMPAIGN'S DEPLOY LIMIT FOLLOWS THE BADGES (rule feature 'deploy5', pokemonTactics/js/deploy_limit.js).
// The owner (2026-12-16): "The amount of pokemon you are allowed to have out is based on badges, maybe it goes to 5 pokemon out at a time after misty,
// maybe later, maybe just part of the campaign".
//
//   node tools/pokemonTactics_deploy5_test.mjs          (TACTICS_BROWSER=1: also the page: a saved 5-member battle resumes; PNGs in TACTICS_OUT/deploy5)
//
// 1 the table: Kanto (Ultra Violet) and Johto 4, then 5 at 2 badges; no other row; nothing above 5; the rule feature is in this build
// 2 every campaign stage of both zones, built with 5 members: 5 distinct cells, each standable, on no foe and no mark, connected to the start, the
//   placement's own rule kept (nobody directly above / below another unit); the 5th member reaches every foe the first one reaches. A table is printed
// 3 Kanto played: before Misty (Brock's badge only) the deploy screen is 4/4 and a 5th member cannot be put IN; Misty won from the world map (her ROM
//   post-battle script sets the Cascade Badge flag 0x821) -> the next deploy screen is 5/5, BEGIN fields 5 units; the EXP screen with 5; a wild battle
//   after Misty fields 5 wild Pokemon on a 5/5 screen
// 4 Johto: Falkner's badge (the story's only one) keeps 4; the table gives 5 at the 2nd badge (Bugsy's Hive Badge: no Johto stage reaches it yet)
// 5 quick battle and VERSUS do not read the limit (the quick battle's squad, VS_MAX 4)
// 6 saves: a battle saved before 'deploy5' with 4 members loads, resumes on the same state and plays to its end; a battle with 5 loads and resumes;
//   a save claiming 5 before Misty, or 6 after, is refused (progress.js validBattle)
// 7 the wild placement rule (wild_near.js) with 5 squad members and 5 wild Pokemon on every wild field of both zones
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics deploy5');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const P = await tmod('progress.js');
const DL = await tmod('deploy_limit.js');
const { RULES_FEATURES } = await tmod('rules_features.js');
const { reach } = await tmod('reach.js');
const { canStand } = await tmod('terrain.js');
const { spawnCells } = await tmod('reach.js');
const W = await tmod('world.js');
const N = await tmod('wild_near.js');
const T = await tmod('terrain.js');
const { flagGet } = await tmod('script_vm.js');
const { VS_MAX } = await tmod('versus_rules.js');
const SHOTS = outDir('deploy5');
const shots = [];
const png = (name, frame) => { const p = path.join(SHOTS, name + '.png'); writePNG(p, 480, 320, scaleRGBA(240, 160, frame.rgba, 2).rgba); shots.push(p); return p; };

/* ------------------------------------------------------------------------------------------------ 1. the table */
c.eq(Object.keys(DL.DEPLOY_BY_BADGES).sort(), ['johto', 'kanto', 'kanto-uv'], 'the table has a row for each zone a player can choose, and for the hidden SoulGold Kanto (a run saved in it reaches 5 after Misty too)');
c.eq([0, 1, 2, 3, 8].map((b) => DL.deployLimit('kanto-uv', b)), [4, 4, 5, 5, 5], 'Kanto (Ultra Violet): 4, and 5 from the 2nd badge (Misty\'s Cascade Badge) on');
c.eq([0, 1, 2, 3, 8].map((b) => DL.deployLimit('johto', b)), [4, 4, 5, 5, 5], 'Johto: 4, and 5 from the 2nd badge (Bugsy\'s Hive Badge) on');
c.eq([DL.deployLimit('nowhere', 0), DL.deployLimit('nowhere', 8)], [4, 4], 'a zone with no row: 4');
{ // the hidden SoulGold Kanto zone: no Mart, so its own badge stages (Brock, then Misty: Cerulean needs 6 cleared, Pewter 2)
  const HK = G.regions.kanto, HIDS = HK ? HK.story.stages.map((s) => s.id) : [];
  c.ok(HIDS.includes('pewter-brock') && HIDS.includes('cerulean-misty') && HIDS.indexOf('pewter-brock') < HIDS.indexOf('cerulean-misty'), 'hidden Kanto: its story has Brock, then Misty');
  c.eq(DL.BADGE_STAGES.kanto.slice(), ['pewter-brock', 'cerulean-misty'], 'hidden Kanto: its badge stages are its two gym leaders');
  c.eq([0, 1, 2, 3, 8].map((b) => DL.deployLimit('kanto', b)), [4, 4, 5, 5, 5], 'hidden Kanto: 4, and 5 from the 2nd badge (Misty\'s Cascade Badge) on');
  c.eq([DL.limitFor('kanto', HIDS.slice(0, HIDS.indexOf('pewter-brock'))), DL.limitFor('kanto', HIDS.slice(0, HIDS.indexOf('cerulean-misty'))), DL.limitFor('kanto', HIDS)], [4, 4, 5], 'hidden Kanto: 4 before Brock, 4 before Misty, 5 after her');
  c.eq(DL.badgesHeld('johto', ['violet-gym']), 1, 'Johto still counts its badges the Mart\'s way (mart.js badgesOf)');
}
c.eq([DL.DEPLOY_BASE, DL.DEPLOY_MAX], [4, 5], 'nothing above 5 (no 6 step: the owner asked for 5)');
c.ok(Object.values(DL.DEPLOY_BY_BADGES).every((r) => r[0][0] === 0 && r[0][1] === 4 && r.every((s, i) => i === 0 || (s[0] > r[i - 1][0] && s[1] >= r[i - 1][1]))), 'each row starts at 0 badges = 4 and never falls');
c.ok(RULES_FEATURES.includes('deploy5'), 'this build plays the rule feature deploy5');
c.eq(RULES_FEATURES.slice(), RULES_FEATURES.slice().sort(), 'the feature list stays sorted');
const K = G.regions[ZONE], M = K.storyMode, KIDS = K.story.stages.map((s) => s.id);
c.eq([DL.badgesHeld(ZONE, KIDS.slice(0, KIDS.indexOf('pewter-brock'))), DL.badgesHeld(ZONE, KIDS.slice(0, KIDS.indexOf('cerulean-misty'))), DL.badgesHeld(ZONE, KIDS.slice(0, KIDS.indexOf('cerulean-misty') + 1)), DL.badgesHeld(ZONE, KIDS)], [0, 1, 2, 8], 'Kanto badges: 0 before Brock, 1 before Misty, 2 after her (the full merge: 8 with every stage won, the story reaches every leader)');
c.eq([DL.limitFor(ZONE, KIDS.slice(0, KIDS.indexOf('cerulean-misty'))), DL.limitFor(ZONE, KIDS)], [4, 5], 'Kanto: 4 until Misty is beaten, then 5');

/* ------------------------------------------------------------------------------------------------ 2. every campaign stage's deploy tiles */
const man = (w, a, b) => Math.abs((a % w) - (b % w)) + Math.abs(((a / w) | 0) - ((b / w) | 0));
const table = [];
for (const zone of ['johto', ZONE]) {
  const Z = G.regions[zone], pack = Z.pack || G.kit.pack, starter = Z.story.starters[0].species;
  const members = [starter, 19, 25, 27, 29].map((s) => P.newMember(pack, s, 12));       // the starter, then four land Pokemon (Rattata, Pikachu, Sandshrew, Nidoran F)
  Z.story.stages.forEach((st, i) => {
    const name = zone + '/' + st.id;
    const g = Z.stageGame(i, starter, members, {});
    const s = g.replay(1, []).state, t = s.terrain, w = t.w;
    const mine = s.units.filter((u) => u.side === 0).sort((a, b) => a.slot - b.slot), foes = s.units.filter((u) => u.side === 1);
    const foeCells = foes.map((u) => u.cell), anchor = g.stage.anchors[0];
    const tiles = spawnCells(t, mine[0], anchor, w * t.h, foeCells).length;           // every cell createState may place a squad member on
    const cells = mine.map((u) => u.cell);
    const stacked = mine.filter((u) => mine.some((o) => o !== u && (o.cell === u.cell - w || o.cell === u.cell + w)));   // createState's rule: among the squad
    const mark = s.objective && Number.isInteger(s.objective.cell) ? s.objective.cell : -1;
    const near = (k) => Math.min(...foeCells.map((f) => man(w, f, cells[k])));
    const reachable = (id) => { const r = reach(s, id, 9999); return foes.filter((f) => [f.cell - w, f.cell + w, f.cell - 1, f.cell + 1].some((x) => x >= 0 && x < r.cost.length && r.cost[x] >= 0)).map((f) => f.id); };
    const r0 = reachable('P0'), r4 = reachable('P4');
    const row = { stage: name, tiles, placed: mine.length, fifth: cells[4], stepsFromStart: spawnCells(t, mine[0], anchor, w * t.h, []).indexOf(cells[4]), nearestFoe5: near(4), nearestFoe4: near(3), stacked5: stacked.some((u) => u.slot === 4) };
    table.push(row);
    c.eq(mine.length, 5, name + ': 5 squad members are placed');
    c.ok(tiles >= 5, name + ': at least 5 deploy tiles (' + tiles + ')');
    c.ok(new Set(cells).size === 5 && cells.every((x) => !foeCells.includes(x)), name + ': 5 distinct cells, none a foe\'s');
    c.ok(mine.every((u) => canStand(t, u, u.cell)), name + ': every member stands on a cell it can stand on (no wall, no water for a land unit)');
    c.ok(cells[4] !== mark, name + ': the 5th member does not start on the objective mark' + (cells.slice(0, 4).includes(mark) ? ' (a 4-member start already stands on it: the mark is the warp you came in by)' : ''));
    // [deploy5]'s placement rule moves nobody of a 1..4-member squad (old battles and 4-member battles start where they did)
    const NO5 = RULES_FEATURES.filter((f) => f !== 'deploy5'), moved = [];
    for (let n = 1; n <= 4; n++) for (const mix of [members, [...members].reverse()]) {
      const gg = Z.stageGame(i, starter, mix.slice(0, n), {});
      const a = gg.replay(1, [], RULES_FEATURES).state.units.map((u) => u.cell), b = gg.replay(1, [], NO5).state.units.map((u) => u.cell);
      if (J(a) !== J(b)) moved.push([n, a, b]);
    }
    c.eq(moved, [], name + ': a squad of 1..4 starts on the same cells with and without deploy5');
    // createState's rule: the first candidate with no squad member directly above / below it; only when every candidate has one does the BFS order decide
    // (the full merge: the story's route20-west has 8 tiles in a 3x3 block, every one of them stacked once 4 are placed)
    const unstackedLeft = spawnCells(t, mine[4], anchor, w * t.h, [...foeCells, ...cells.slice(0, 4)]).some((x) => !cells.slice(0, 4).some((o) => o === x - w || o === x + w));
    c.ok(!row.stacked5 || !unstackedLeft, name + ': the 5th member keeps the placement rule (no squad member directly above / below it while such a tile is free)', J(row));
    c.eq(r4, r0, name + ': the 5th member reaches every foe the first one reaches (' + r0.length + ')');
    c.ok(row.nearestFoe5 >= 2, name + ': the 5th member does not start next to a foe', J(row));
  });
}
console.log('\nstage                          tiles  5th cell  BFS rank  nearest foe (4th / 5th)  5th stacked');
for (const r of table) console.log(r.stage.padEnd(30) + String(r.tiles).padStart(6) + String(r.fifth).padStart(10) + String(r.stepsFromStart).padStart(10) + (r.nearestFoe4 + ' / ' + r.nearestFoe5).padStart(25) + String(r.stacked5).padStart(13));

/* ------------------------------------------------------------------------------------------------ 3. Kanto played */
const MISTY = M.stageIdx('cerulean-misty');
const six = () => [4, 7, 1, 16, 19, 25].map((s) => P.newMember(K.pack, s, 40));
// (the full merge) the run is at the gym's trainer (cerulean-gym, the stage before Misty's, still to win): the walk enters the gym from its door, as a player
// does -- CONTINUE with Misty next puts the player on the trainer's talk spot, from which the test walker's static reach finds no path
const run0 = { starter: 4, roster: six(), cleared: MISTY - 1, at: 'cerulean', bag: {}, region: ZONE };
const dec0 = P.decodeSave(K.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run: run0, battle: null, at: 1 }), G.story.stages.length, G.saveWorld);
const d = makeDriver(G, 14); d.c = G.C.init({ seed: 14, saved: dec0 }); d.press('a'); d.card();
c.eq(d.S().chapterId, 'cerulean', 'Kanto: the Cerulean chapter is being played (Brock\'s badge held)');
c.ok(!flagGet(d.S(), 0x821), 'Kanto: no Cascade Badge flag yet');
// (the full merge) START -> WORLD MAP by its row: the menu gained BAG
// (the full merge) the story walks Cerulean: Misty is fought in her gym (talked to in the overworld), not from a world-map stage row. Her deploy
// screen is the one before her badge; the first deploy screen of the chapter after hers (Route 24's trainers) is the one after it
const { makeWalker } = await import('./pokemonTactics_story_walk.mjs');
const KW = makeWalker(G), BK = G.regions[ZONE].storyMode.B, STOP = {}, wlog = [];
const f0 = d.fight;
let mistyDeploy = false, mistyFight = null;
d.fight = (...args) => {
  if (d.c.scene === 'deploy' && d.c.owBattle && d.c.owBattle.stage === MISTY && !mistyDeploy) {
    mistyDeploy = true;
    c.eq([d.c.scene, d.c.deploy, d.view().count], ['deploy', [0, 1, 2, 3], 'DEPLOY 4/4'], 'before Misty: the deploy screen puts 4 IN and reads 4/4');
    png('kanto_before_misty_deploy_4', d.render());
    for (let i = 0; i < 12 && d.c.cur !== 5; i++) d.press(d.c.cur > 5 ? 'up' : d.c.cur % 2 ? 'down' : 'right');   // the cursor on the 6th member (OUT)
    const cur = d.c.cur; d.press('a');
    c.eq([cur, d.c.deploy.length], [5, 4], 'before Misty: A on an OUT member with 4 IN does not put a 5th IN');
    mistyFight = f0(...args); return mistyFight;
  }
  return f0(...args);
};
KW.playWalk(d, BK.chapters.find((ch) => ch.id === 'cerulean'), wlog);
c.ok(mistyDeploy, 'Kanto: Misty is fought in her gym (the Cerulean chapter walked)', wlog.slice(-4).join(' | '));
c.eq(mistyFight, 'won', 'Misty won in her gym');
c.ok(flagGet(d.S(), 0x821), 'her ROM post-battle script ran: the Cascade Badge flag (0x821) is set');
c.eq(d.c.run.cleared > MISTY, true, 'her stage is cleared (2 badges)');
d.fight = () => { throw STOP; };
if (d.c.scene === 'card') d.card();
try { const nx = BK.active(d.S()); KW.playWalk(d, nx, wlog); } catch (e) { if (e !== STOP) throw e; }
d.fight = f0;
c.eq([d.c.scene, d.c.deploy, d.view().count], ['deploy', [0, 1, 2, 3, 4], 'DEPLOY 5/5'], 'after Misty: the next deploy screen puts 5 IN and reads 5/5');
c.eq(d.view().cells.map((x) => x.tag), ['IN', 'IN', 'IN', 'IN', 'IN', 'OUT'], 'after Misty: the grid shows 5 IN, the 6th OUT');
png('kanto_after_misty_deploy_5', d.render());
d.press('r'); c.eq(d.c.scene, 'prepmap', 'PREPARATIONS\' MAP opens'); c.eq(d.c.prep.b.deploy.length, 5, 'the MAP is the battle with 5 members');
png('kanto_after_misty_prepmap_5', d.render());
{  // the formation swap with the 5th member: A on P4, A on P0 -> they change places (slot k keeps its tile, the members change)
  const at = (id) => d.c.inner.sim.units.find((u) => u.id === id), c0 = at('P0').cell, c4 = at('P4').cell, sp0 = at('P0').species, sp4 = at('P4').species;
  d.c.inner.cursor = c4; d.press('a'); d.c.inner.cursor = c0; d.press('a');
  c.eq([d.c.deploy, at('P0').cell, at('P4').cell, at('P0').species, at('P4').species], [[4, 1, 2, 3, 0], c0, c4, sp4, sp0], 'PREPARATIONS: A on the 5th member, A on the 1st swaps their starting places');
  d.c.inner.cursor = c0; d.press('a'); d.c.inner.cursor = c4; d.press('a');
  c.eq(d.c.deploy, [0, 1, 2, 3, 4], '... and back');
}
d.press('b');
for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right');
d.press('a');
c.eq(d.c.scene, 'battle', 'BEGIN: the battle starts');
c.eq(d.c.inner.sim.units.filter((u) => u.side === 0).map((u) => u.id), ['P0', 'P1', 'P2', 'P3', 'P4'], 'the battle fields 5 units of yours');
c.ok(d.c.inner.sim.feat.includes('deploy5'), 'the battle carries the rule feature deploy5', J(d.c.inner.sim.feat));
for (let i = 0; i < 400; i++) d.tick();
png('kanto_after_misty_battle_start_5', d.render());
// (6, save with 5) a few commands in, the page's save written and read back: it loads and resumes on the same state
const dp = makePlayer(G.C.stage(d.c).game);                                                     // one player for the whole battle (it keeps its plan)
{
  const p = dp;
  for (let i = 0; i < 4000 && d.c.scene === 'battle' && G.C.stage(d.c).game.tactics.commands(d.c.inner).length < 3; i++) { const k = p.next(d.c.inner); if (k === null) break; if (k === 'tick') d.tick(); else d.press(k); }
  const r = G.C.saveRecord(d.c), cmds = r.record.battle.commands.length;
  c.ok(r.record.battle && r.record.battle.deploy.length === 5 && cmds >= 1, 'save with 5: the battle record holds 5 members and ' + cmds + ' commands');
  const s = P.decodeSave(K.pack, P.encodeSave(r.record.run, r.record.battle, 1), G.story.stages.length, G.saveWorld);
  c.ok(!!s && s.battle && s.battle.deploy.length === 5, 'save with 5: decodeSave loads it');
  const e = makeDriver(G, 31); e.c = G.C.init({ seed: 31, saved: s }); e.press('a');
  const was = d.c.inner.sim.units.map((u) => [u.id, u.cell, u.hp]), now = e.c.inner && e.c.inner.sim ? e.c.inner.sim.units.map((u) => [u.id, u.cell, u.hp]) : null;
  c.eq([e.c.scene, now], ['battle', was], 'save with 5: CONTINUE resumes the battle on the same state (5 units)');
  // refused: 5 before Misty, 6 after
  const before = JSON.parse(JSON.stringify(r.record)); before.run.cleared = MISTY; before.run.last = KIDS[MISTY - 1]; before.battle.stage = MISTY; before.battle.stageId = KIDS[MISTY]; delete before.battle.sum;   // (the full merge) the battle after Misty is a later stage (Route 24's): before her badge the save claims her own battle
  c.eq(P.decodeSave(K.pack, P.encodeSave(before.run, before.battle, 1), G.story.stages.length, G.saveWorld), null, 'a save claiming 5 members before Misty is refused (validBattle: over the limit then)');
  const okBefore = JSON.parse(JSON.stringify(before)); okBefore.battle.deploy = okBefore.battle.deploy.slice(0, 4); okBefore.battle.roster = okBefore.battle.roster.slice(0, 4); okBefore.battle.commands = [];
  c.ok(!!P.decodeSave(K.pack, P.encodeSave(okBefore.run, okBefore.battle, 1), G.story.stages.length, G.saveWorld), '... and the same with 4 loads');
  const six6 = JSON.parse(JSON.stringify(r.record)); six6.battle.deploy = [0, 1, 2, 3, 4, 5]; six6.battle.roster = r.record.run.roster.slice(0, 6); six6.battle.commands = [];
  c.eq(P.decodeSave(K.pack, P.encodeSave(six6.run, six6.battle, 1), G.story.stages.length, G.saveWorld), null, 'a save claiming 6 members after Misty is refused');
}
// play it out: the EXP screen with 5 (the grid on 3 rows, then the breakdown on its own page)
{
  const p = dp;
  for (let i = 0; i < 300000 && d.c.scene === 'battle'; i++) { const k = p.next(d.c.inner); if (k === null) break; if (k === 'tick') d.tick(); else d.press(k); }
  for (let i = 0; i < 400 && d.c.scene === 'battle'; i++) d.tick();
  for (let i = 0; i < 50 && d.c.scene === 'story'; i++) d.press('a');
  c.eq([d.c.scene, d.c.gain && d.c.gain.rows.length], ['gain', 5], 'won: the EXP screen has 5 rows');
  d.press('a'); while (d.c.gain.phase === 'lv') d.press('a');
  const v1 = d.view();
  c.eq([d.c.gain.phase, v1.cells.length, !!v1.split], ['done', 5, false], 'EXP with 5: the 5 bars, no breakdown over them');
  c.ok(v1.cells.length === 5 && v1.grid.y + 2 * v1.grid.pitch + v1.grid.h <= 160, 'EXP with 5: the third grid row is on the picture');
  png('kanto_exp_5', d.render());
  d.press('a');
  const v2 = d.view();
  c.eq([d.c.gain.phase, v2.cells.length, v2.split && v2.split.rows.length], ['split', 0, 5], 'EXP with 5: A shows the KO / ASSIST breakdown on its own page, 5 rows');
  c.ok(v2.split && v2.split.y + (v2.split.rows.length + 1) * v2.split.pitch <= 160 - 6, 'EXP with 5: the breakdown window (+ its frame) is on the picture');
  png('kanto_exp_5_breakdown', d.render());
  for (let i = 0; i < 200 && ['story', 'gain', 'loot', 'recruit', 'bond', 'promote'].includes(d.c.scene); i++) d.press('a');
  c.ok(['world', 'ow'].includes(d.c.scene), 'the rewards end where the battle was started (the story: the overworld it was handed off from)', d.c.scene);
  // (the full merge) the world map: START -> WORLD MAP from the overworld
  if (d.c.scene === 'ow') { d.idle(); d.press('start'); const rows = d.view().owMenu.rows.map((r) => r.id); for (let i = 0; i < rows.indexOf('world'); i++) d.press('down'); d.press('a'); }
  if (d.c.wmenu) d.press('b');
}
// a wild battle after Misty: 5 wild Pokemon, 5/5
{
  c.ok(!!d.node('route24', (r) => r.id === 'wild'), 'Route 24: WILD POKeMON');
  c.eq([d.c.scene, d.c.pending && d.c.pending.kind, d.c.deploy.length, d.view().count, d.c.pending.foes.length], ['deploy', 'wild', 5, 'DEPLOY 5/5', 5], 'after Misty: a wild battle fields 5 wild Pokemon on a 5/5 deploy screen');
  const v = d.view();
  c.eq(v.foes.length, 5, 'the wild deploy screen names the 5 wild Pokemon');
  png('kanto_after_misty_wild_deploy_5', d.render());
  { // (the audit's small fixes) 7+ wild Pokemon (only reachable through toWild with a long list): pages of 6, turning every 128 ticks, no third row off the picture
    const keep = d.c.pending.foes, eight = Array.from({ length: 8 }, (_, k) => ({ ...keep[k % keep.length] }));
    d.c.pending.foes = eight;
    const a = d.render().rgba.slice(), t0 = d.view().tick;
    for (let i = 0; i < 128; i++) d.tick();
    const b = d.render().rgba.slice(), v8 = d.view();
    c.eq([v8.foes.length, (t0 >> 7) % 2 !== (v8.tick >> 7) % 2], [8, true], '8 wild Pokemon: the view names all 8, and 128 ticks later the list is on its other page');
    let diff = 0; for (let y = 98; y < 160; y++) for (let x = 0; x < 240 * 4; x++) if (a[y * 960 + x] !== b[y * 960 + x]) { diff++; break; }
    c.ok(diff > 10, '8 wild Pokemon: the second page draws other rows than the first', diff);
    png('kanto_wild_deploy_8_page1', { rgba: a }); png('kanto_wild_deploy_8_page2', { rgba: b });
    d.c.pending.foes = keep;
  }
  d.press('start');
  for (let i = 0; i < 400; i++) d.tick();
  const s = d.c.inner.sim;
  c.eq([s.units.filter((u) => u.side === 0).length, s.units.filter((u) => u.side === 1).length], [5, 5], 'the wild battle: 5 of yours, 5 wild');
  const deploy = s.units.filter((u) => u.side === 0).map((u) => u.cell), steps = N.walkSteps(s.terrain, deploy);
  c.ok(s.units.filter((u) => u.side === 1).every((u) => steps[u.cell] >= N.NEAR && steps[u.cell] <= N.FAR), 'the wild Pokemon start ' + N.NEAR + '..' + N.FAR + ' steps from the squad (rule feature near)');
  png('kanto_after_misty_wild_battle_5', d.render());
}

/* ------------------------------------------------------------------------------------------------ 4. Johto */
{
  // (the full merge) the story reaches every Johto gym: Bugsy's Hive Badge (the 2nd) is played, so 5 after him (mart.js badgeStages counts every leader)
  const JZ = G.regions.johto, JIDS = JZ.story.stages.map((s) => s.id), FALK = JIDS.indexOf('violet-gym'), BUGSY = JIDS.indexOf('azalea-gym');
  c.ok(FALK >= 0 && BUGSY > FALK, 'Johto: Violet Gym (Falkner, badge 1) and Azalea Gym (Bugsy, badge 2) are story stages', J([FALK, BUGSY]));
  c.eq([DL.badgesHeld('johto', JIDS.slice(0, FALK + 1)), DL.limitFor('johto', JIDS.slice(0, FALK + 1))], [1, 4], 'Johto after Falkner: 1 badge, 4');
  c.eq([DL.badgesHeld('johto', JIDS.slice(0, BUGSY)), DL.limitFor('johto', JIDS.slice(0, BUGSY))], [1, 4], 'Johto with Bugsy\'s hall won but not Bugsy: 1 badge, 4');
  c.eq([DL.badgesHeld('johto', JIDS.slice(0, BUGSY + 1)), DL.limitFor('johto', JIDS.slice(0, BUGSY + 1))], [2, 5], 'Johto after Bugsy (the Hive Badge): 2 badges, 5');
  const pack = JZ.pack || G.kit.pack, wildNode = JZ.region.nodes.find((nd) => nd.wild && nd.field);
  const deployAt = (cleared) => {
    const roster = [155, 19, 25, 27, 29, 16].map((s) => P.newMember(pack, s, 30));
    const run = { starter: 155, roster, cleared, at: wildNode.id, bag: {}, region: 'johto', last: JIDS[cleared - 1] };
    const sv = P.decodeSave(pack, P.encodeSave(run, null, 1), JZ.story.stages.length, G.saveWorld);
    const e = makeDriver(G, 9, 'johto'); e.c = G.C.init({ seed: 9, saved: sv }); e.press('a'); e.card();
    if (e.c.scene === 'ow') { e.idle(); e.press('start'); const rows = e.view().owMenu.rows.map((r) => r.id); for (let i = 0; i < rows.indexOf('world'); i++) e.press('down'); e.press('a'); }
    if (e.c.wmenu) e.press('b');
    const ok = !!e.node(wildNode.id, (r) => r.id === 'wild');
    return [ok, e.c.scene, e.c.deploy && e.c.deploy.length, e.view().count];
  };
  c.eq(deployAt(FALK + 1), [true, 'deploy', 4, 'DEPLOY 4/4'], 'Johto after Falkner (1 badge): a wild battle\'s deploy screen reads 4/4 (' + wildNode.id + ')');
  c.eq(deployAt(BUGSY + 1), [true, 'deploy', 5, 'DEPLOY 5/5'], 'Johto after Bugsy (2 badges): 5/5');
  c.eq(DL.deployLimit('johto', 2), 5, 'Johto at the 2nd badge (Bugsy\'s Hive Badge): 5');
}

/* ------------------------------------------------------------------------------------------------ 5. quick battle, VERSUS */
{
  const src = fs.readFileSync(new URL('../pokemonTactics/js/game.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../pokemonTactics/js/versus.js', import.meta.url), 'utf8');
  c.ok(!/deploy_limit/.test(src), 'the quick battle (game.js) and VERSUS (versus.js) do not read the campaign\'s deploy limit');
  const sq = JSON.parse(fs.readFileSync(new URL('../pokemonTactics/stage.manifest.json', import.meta.url), 'utf8')).stages[0].squad.species.length;
  c.eq(G.quick.units.filter((u) => u.side === 0).length, sq + 1, 'the quick battle fields its manifest squad + team4 (' + (sq + 1) + '), 4 a side (quick4)');   // (quick4) the 3-a-side game is G.quickOld()
  c.eq(G.quickOld().units.filter((u) => u.side === 0).length, sq, 'the old quick battle (an older suspend) still fields its manifest squad (' + sq + ')');
  c.eq(VS_MAX, 4, 'VERSUS: a team is at most 4 (VS_MAX), as before');
}

/* ------------------------------------------------------------------------------------------------ 6. an old in-progress battle (before deploy5, 4 members) */
{
  const run = { starter: 4, roster: six(), cleared: MISTY, at: 'cerulean', bag: {}, region: ZONE };
  const dec = P.decodeSave(K.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), G.story.stages.length, G.saveWorld);
  const a = makeDriver(G, 21); a.c = G.C.init({ seed: 21, saved: dec }); a.press('a'); a.card();
  // (the full merge) Misty is fought in her gym now (the story walks Cerulean): the old battle is the battle the world map starts at Route 24 before
  // her badge (from Cerulean, A on the node: its deploy screen opens on BEGIN), 4 members
  a.idle(); a.press('start'); { const rows = a.view().owMenu.rows.map((r) => r.id); for (let i = 0; i < rows.indexOf('world'); i++) a.press('down'); } a.press('a');
  if (a.c.wmenu) a.press('b');
  a.node('route24', (r) => r.id === 'wild');
  c.ok(['deploy', 'battle'].includes(a.c.scene) && a.c.deploy.length === 4, 'before Misty: the world map starts a battle with 4 deployed', J([a.c.scene, a.c.deploy]));
  if (a.c.scene === 'deploy') { for (let g = 0; g < 20 && a.c.cur !== a.c.run.roster.length; g++) a.press('right'); a.press('a'); }
  const p = makePlayer(G.C.stage(a.c).game);
  for (let i = 0; i < 4000 && a.c.scene === 'battle' && G.C.stage(a.c).game.tactics.commands(a.c.inner).length < 3; i++) { const k = p.next(a.c.inner); if (k === null) break; if (k === 'tick') a.tick(); else a.press(k); }
  const r = G.C.saveRecord(a.c), b = JSON.parse(JSON.stringify(r.record.battle));
  c.ok(b.genre && Array.isArray(b.genre.ft) && b.genre.ft.includes('deploy5'), 'a new battle saves the feature list with deploy5');
  b.genre.ft = b.genre.ft.filter((x) => x !== 'deploy5');                                  // what the build before it wrote
  c.eq(b.deploy.length, 4, 'the old battle: 4 members');
  const s = P.decodeSave(K.pack, P.encodeSave(r.record.run, b, 1), G.story.stages.length, G.saveWorld);
  c.ok(!!s, 'an old in-progress battle save (4 members, no deploy5) loads');
  const e = makeDriver(G, 22); e.c = G.C.init({ seed: 22, saved: s }); e.press('a');
  c.eq([e.c.scene, e.c.inner && e.c.inner.sim.units.map((u) => [u.id, u.cell, u.hp])], ['battle', a.c.inner.sim.units.map((u) => [u.id, u.cell, u.hp])], 'it resumes on the same state');
  c.ok(!e.c.inner.sim.feat.includes('deploy5'), 'it keeps the features it was saved with (no deploy5)', J(e.c.inner.sim.feat));
  const q = makePlayer(G.C.stage(e.c).game);
  for (let i = 0; i < 300000 && e.c.scene === 'battle'; i++) { const k = q.next(e.c.inner); if (k === null) break; if (k === 'tick') e.tick(); else e.press(k); }
  for (let i = 0; i < 400 && e.c.scene === 'battle'; i++) e.tick();
  c.ok(e.c.scene !== 'battle', 'it plays to its end (' + e.c.scene + ')');
}

/* ------------------------------------------------------------------------------------------------ 7. the wild placement with 5 + 5 on every wild field */
{
  let fields = 0;
  for (const zone of ['johto', ZONE]) {
    const Z = G.regions[zone], pack = Z.pack || G.kit.pack, starters = Z.story.starters.map((s) => s.species);
    Z.region.nodes.forEach((nd, i) => {
      if (!nd.wild || !nd.field) return;
      fields++;
      const bad = [];
      for (let s = 1; s <= 12; s++) {
        const members = Array.from({ length: 5 }, (_, k) => P.newMember(pack, [starters[s % 3], 19, 25, 27, 29][k], 5 + s));
        const dw = W.drawWild(nd.wild, s * 977 + 5, 5);
        const st = Z.wildGame(i, dw.foes, members, {}).replay(s, []).state, w = st.terrain.w;
        const sq = st.units.filter((u) => u.side === 0), wild = st.units.filter((u) => u.side === 1), steps = N.walkSteps(st.terrain, sq.map((u) => u.cell));
        if (sq.length !== 5 || wild.length !== 5) bad.push([s, 'count', sq.length, wild.length]);
        const cells = st.units.map((u) => u.cell);
        if (new Set(cells).size !== cells.length) bad.push([s, 'shared']);
        for (const u of wild) {
          const near = Math.min(...sq.map((p) => man(w, p.cell, u.cell)));
          if (!(steps[u.cell] >= N.NEAR && steps[u.cell] <= N.FAR) || near < 2 || st.terrain.cls[u.cell] === T.CLASS.WATER) bad.push([s, u.id, steps[u.cell], near]);
        }
      }
      const NO5 = RULES_FEATURES.filter((f) => f !== 'deploy5'), moved = [];
      for (let n = 1; n <= 4; n++) for (let s = 1; s <= 4; s++) {
        const members = Array.from({ length: n }, (_, k) => P.newMember(pack, [starters[s % 3], 19, 25, 27][k], 5 + s)), dw = W.drawWild(nd.wild, s * 31 + n, n);
        const a = Z.wildGame(i, dw.foes, members, {}, false, RULES_FEATURES, {}).replay(s, [], RULES_FEATURES).state.units.map((u) => u.cell);
        const b = Z.wildGame(i, dw.foes, members, {}, false, NO5, {}).replay(s, [], NO5).state.units.map((u) => u.cell);
        if (J(a) !== J(b)) moved.push([n, s, a, b]);
      }
      c.eq(moved, [], zone + '/' + nd.id + ': squads of 1..4 (and their wild Pokemon) start on the same cells with and without deploy5');
      c.eq(bad, [], zone + '/' + nd.id + ': 5 squad + 5 wild on 12 draws: every wild Pokemon ' + N.NEAR + '..' + N.FAR + ' steps from the squad, never next to one, no shared cell, no water');
    });
  }
  c.eq(fields, 13, 'the wild fields checked: Johto 4 + Kanto (Ultra Violet) 9 (the full merge: the story\'s Seafoam Islands field, story:k3)');
}

/* ------------------------------------------------------------------------------------------------ 8. (TACTICS_BROWSER=1) the page: a saved battle with 5 resumes */
if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  const { startServer, stopServer, reapLeaks, BASE, CDP0, sleep } = await import('./pokemonTactics_lib.mjs');
  const H = 'window.__tacticsHub';
  let srv = null;
  try {
    // the save: a 5-member battle after Misty's badge (the full merge: Misty is fought in her walked gym, so the world map's Route 24 WILD POKeMON row,
    // whose deploy screen reads 5/5 -- section 3), started
    const run = { starter: 4, roster: six(), cleared: MISTY + 1, last: 'cerulean-misty', at: 'cerulean', bag: {}, region: ZONE };
    const dec = P.decodeSave(K.pack, P.encodeSave(run, null, 1), G.story.stages.length, G.saveWorld);
    const a = makeDriver(G, 41); a.c = G.C.init({ seed: 41, saved: dec }); a.press('a'); a.card();
    if (a.c.scene === 'ow') { a.idle(); a.press('start'); const rows = a.view().owMenu.rows.map((r) => r.id); for (let i = 0; i < rows.indexOf('world'); i++) a.press('down'); a.press('a'); }
    if (a.c.wmenu) a.press('b');
    a.node('route24', (r) => r.id === 'wild');
    if (a.c.scene === 'deploy') a.press('start');
    for (let i = 0; i < 60; i++) a.tick();
    const rec = G.C.saveRecord(a.c).record;
    c.eq(rec.battle && rec.battle.deploy.length, 5, 'browser: the stored battle has 5 members');
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 1280, height: 800, lock: false }, async (page) => {
      const ev = (x) => page.eval(x);
      const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=4'); const st = await page.waitFor(H + ' && ' + H + ".state !== 'boot' && " + H + '.state', { timeoutMs: 180000 }); c.eq(st, 'ready', 'browser: the page boots', await ev(H + '.error')); await sleep(300); };
      await boot();
      await ev("localStorage.clear(); localStorage.setItem('tactics.campaign.v1', " + J(P.encodeSave(rec.run, rec.battle, 1)) + ')');
      await boot();
      await ev(H + '.pause(true)');
      for (let i = 0; i < 40 && (await ev(H + '.campaign().scene')) !== 'battle'; i++) { await page.press('m', 'KeyM', 77); await sleep(150); await ev(H + '.tick(30)'); }
      await ev(H + '.tick(240)');
      c.eq(await ev(H + '.campaign().scene'), 'battle', 'browser: CONTINUE resumes the saved battle');
      const s = (await ev(H + '.model()')).sim;
      c.eq(s && s.units.filter((u) => u.side === 0).length, 5, 'browser: 5 units of yours on the field');
      await ev(H + '.pause(false)');                                                     // the opening lines play in real time; M through them
      for (let i = 0; i < 40 && (await ev('(' + H + '.view() || {}).mode')) !== 'free'; i++) { await page.press('m', 'KeyM', 77); await sleep(350); }
      await sleep(1500);
      const shot = path.join(SHOTS, 'browser_battle_5.png'); await page.screenshot(shot); shots.push(shot);
    });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String(e && e.stack || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
for (const p of shots) console.log('png: ' + p);
c.finish();
