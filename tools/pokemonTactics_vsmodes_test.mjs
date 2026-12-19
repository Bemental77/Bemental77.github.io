// tools/pokemonTactics_vsmodes_test.mjs -- VERSUS MODES, RENTAL SETS, BUILD A SET and PRACTICE in NODE (no browser, no network).
//
//   node tools/pokemonTactics_vsmodes_test.mjs
//
// Covers:
//   * every rental set and every BUILD A SET pool member: a legal squad member (versus_rules.js judgeTeam) with 4 moves, none of them a trap move;
//   * objective.js's VERSUS kinds decide for either side: captain, hill (the mark held through the other side's phase), timed (count, then HP, then side 1);
//   * hillCell on every VERSUS map: a cell a ground walker can stand on, reached on foot from both anchors where any cell is;
//   * an online match in each mode: both machines play the mode the host chose (same objective, same hash), the guest of a tampered mode is refused;
//   * a squad's READY on a rental set with nothing picked takes the whole set;
//   * BUILD A SET: picks, AUTO to 4, SAVE (a saved team the squad picker opens on), the views draw only ledger words / ROM names;
//   * PRACTICE: a match against the CPU in each mode runs (the AI plays its phase), sends nothing, and REMATCH restarts it.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics vsmodes');
const JF = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const G = buildCampaignGame({ rom: readRom(), manifest: JF(tfile('stage.manifest.json')), storyManifest: JF(tfile('story.manifest.json')), textManifest: JF(path.join(root, 'pokemonarena', 'text_manifest.json')) });
const pack = G.kit.pack;
const { createVersus } = await tmod('versus.js');
const R = await tmod('versus_rules.js');
const S = await tmod('versus_sets.js');
const O = await tmod('objective.js');
const { createState, step } = await tmod('sim.js');
const { classifyGrid, canStand } = await tmod('terrain.js');
const { createVersusScreen } = await tmod('versus_screen.js');
const W = await tmod('words.js');

/* ---- the sets ---- */
const TRAP = ['Dream Eater', 'Last Resort', 'Overheat', 'Leaf Storm', 'Draco Meteor', 'Superpower', 'Explosion', 'Self-Destruct', 'Hyper Beam', 'Solar Beam', 'Fissure', 'Sheer Cold'];
const rentals = S.rentalPages(pack), pools = S.poolPages(pack);
c.eq(rentals.length, S.RENTAL_SETS.length, 'every rental set has its page');
c.eq(pools.length, S.POOL.length, 'every pool page is built');
for (const p of rentals) {
  c.ok(p.mons.length === 4 && R.judgeTeam(pack, p.mons).ok, 'rental set ' + p.name + ': 4 members, a legal squad', J(p.mons));
}
let bad = [];
for (const p of [...rentals, ...pools]) for (const m of p.mons) {
  const names = m.moves.map((id) => pack.moves[id].name);
  if (m.moves.length !== 4 || !R.judgeTeam(pack, [m]).ok || names.some((n) => TRAP.includes(n))) bad.push(pack.species[m.species].name + ': ' + names.join(','));
}
c.eq(bad, [], 'every set / pool member has 4 legal moves and no trap move');
const af = S.autoFill(pack, [6]);
c.ok(af.length === 4 && af[0] === 6 && new Set(af).size === 4, 'AUTO keeps the pick and fills to 4 different Pokemon', J(af));
const afT = new Set(af.flatMap((s) => pack.species[s].types));
c.ok(afT.size >= 6, 'AUTO brings many types', J([...afT]));

/* ---- objective.js: the VERSUS kinds ---- */
const U = (id, side, cell, hp = 10, maxHp = 10, alive = true) => ({ id, side, cell, hp, maxHp, alive });
{
  const st = (units, phase = 0, turn = 1) => ({ objective: { kind: 'captain', units: ['P0', 'F0'] }, units, phase, turn });
  c.eq(O.check(st([U('P0', 0, 1), U('F0', 1, 2)]), 'cmd'), null, 'captain: both captains up, no winner');
  c.eq(O.check(st([U('P0', 0, 1), U('F0', 1, 2, 0, 10, false)]), 'cmd'), { winner: 0 }, "captain: side 1's captain down -> side 0 wins");
  c.eq(O.check(st([U('P0', 0, 1, 0, 10, false), U('F0', 1, 2)]), 'cmd'), { winner: 1 }, "captain: side 0's captain down -> side 1 wins");
  c.eq(O.check(st([U('P0', 0, 1, 0, 10, false), U('F0', 1, 2, 0, 10, false)], 1), 'cmd'), { winner: 1 }, 'captain: both down in one exchange -> the side whose phase it is');
}
{
  const st = (units, phase) => ({ objective: { kind: 'hill', cell: 5 }, units, phase, turn: 2 });
  c.eq(O.check(st([U('P0', 0, 5), U('F0', 1, 2)], 0), 'cmd'), null, 'hill: never after a command');
  c.eq(O.check(st([U('P0', 0, 5), U('F0', 1, 2)], 0), 'phase'), { winner: 0 }, 'hill: side 0 still on the mark when its phase begins -> wins');
  c.eq(O.check(st([U('P0', 0, 5), U('F0', 1, 2)], 1), 'phase'), null, "hill: the other side's phase beginning decides nothing for side 0");
  c.eq(O.check(st([U('P0', 0, 3), U('F0', 1, 5)], 1), 'phase'), { winner: 1 }, 'hill: side 1 holds it the same way');
  c.eq(O.check(st([U('P0', 0, 5, 0, 10, false), U('F0', 1, 2)], 0), 'phase'), null, 'hill: a fainted unit holds nothing');
}
{
  const st = (units, phase, turn) => ({ objective: { kind: 'timed', turns: 5 }, units, phase, turn });
  c.eq(O.check(st([U('P0', 0, 1), U('F0', 1, 2)], 0, 5), 'phase'), null, 'timed: nothing before turn 6');
  c.eq(O.check(st([U('P0', 0, 1), U('P1', 0, 3), U('F0', 1, 2)], 0, 6), 'phase'), { winner: 0 }, 'timed: more units standing wins');
  c.eq(O.check(st([U('P0', 0, 1, 3), U('F0', 1, 2, 9)], 0, 6), 'phase'), { winner: 1 }, 'timed: equal count -> more HP share wins');
  c.eq(O.check(st([U('P0', 0, 1, 5), U('F0', 1, 2, 5)], 0, 6), 'phase'), { winner: 1 }, 'timed: all equal -> side 1 (side 0 moved first)');
}

/* ---- hillCell on every map ---- */
const host0 = createVersus({ G, pages: rentals, rng: () => 1, romSha: 'x' });
{
  const off = [];
  for (const m of host0.maps) {
    const st = m.load(), t = classifyGrid(st.raw), cell = R.hillCell(st);
    if (!(cell >= 0) || !canStand(t, { traits: {} }, cell)) off.push(m.name + ' ' + cell);
  }
  c.eq(off, [], 'every map: the HILL mark is a cell a ground walker can stand on', J(off));
}

/* ---- the sim plays them: hill held through a phase, timed after 5 turns ---- */
{
  const st = host0.maps[0].load();
  const teams = [rentals[0].mons, rentals[1].mons];
  const units = R.versusUnits(pack, teams);
  const hill = R.modeObjective('hill', st, units);
  let s = createState({ seed: 7, raw: st.raw, anchors: st.anchors, units, objective: hill }, G.kit.combat);
  const p0 = s.units.find((u) => u.side === 0);
  const other = s.units.find((u) => u.alive && u.cell === hill.cell);
  if (other) other.cell = p0.cell;
  p0.cell = hill.cell;                                         // (a hand-placed state: P0 stands on the mark)
  s = step(s, { t: 'end' }, G.kit.combat).state;
  c.eq(s.over || null, null, "hill: side 0 ends its phase on the mark: nothing yet (side 1's phase)");
  s = step(s, { t: 'end' }, G.kit.combat).state;
  c.eq(s.over, { winner: 0 }, 'hill: still there when its phase comes back -> side 0 wins');

  const timed = R.modeObjective('timed', st, units);
  let t = createState({ seed: 7, raw: st.raw, anchors: st.anchors, units: R.versusUnits(pack, teams), objective: timed }, G.kit.combat);
  for (let i = 0; i < 10 && !t.over; i++) t = step(t, { t: 'end' }, G.kit.combat).state;
  c.eq([t.over, t.turn], [{ winner: 1 }, 6], 'timed: 5 turns of END TURN, nobody hurt -> side 1 wins at the start of turn 6');
  const cap = R.modeObjective('captain', st, units);
  c.eq(cap, { kind: 'captain', units: ['P0', 'F0'] }, 'captain: each side\'s first Pokemon');
}

/* ---- online: each mode ---- */
let seq = 4000;
const mk = (extra = {}) => createVersus({ G, pages: [...rentals], rng: () => (seq += 7919) >>> 0, romSha: 'x', ...extra });
const sends = (fx) => (fx || []).filter((e) => e.type === 'send').map((e) => e.msg);
function pump(from, to, fx, tamper = null) { for (const m of sends(fx)) { const mm = JSON.parse(JSON.stringify(m)); if (tamper) tamper(mm); pump(to, from, to.net({ k: 'msg', msg: mm }), tamper); } }
const tickUntilIdle = (V, n = 2000) => { for (let i = 0; i < n && V.tactics().busy(V.model()) && !V.model().sim.over; i++) V.tick(); };
function endTurn(V) { tickUntilIdle(V); return [...V.press('start'), ...V.press('down'), ...V.press('a')]; }
function match(modeIdx, tamper = null) {
  const H = mk(), Gs = mk();
  H.press('a'); H.press('start');                              // CREATE, READY on the STARTER SET with nothing picked: the whole set
  for (let i = 0; i < modeIdx; i++) H.press('down');
  H.press('a'); H.press('a');                                  // the mode, map 0
  Gs.press('down'); Gs.press('a'); Gs.press('r'); Gs.press('start');   // JOIN, next rental set, READY (whole set) -> the code entry, bypassed
  H.net({ k: 'room', code: 'ABCDE' });
  const hh = H.net({ k: 'up' }), gh = Gs.net({ k: 'up' });
  pump(Gs, H, gh, tamper); pump(H, Gs, hh, tamper);
  return { H, Gs };
}
R.VS_MODES.forEach((mode, i) => {
  const { H, Gs } = match(i);
  const hs = H.state(), gs = Gs.state();
  c.ok(!!hs.match && !!gs.match && hs.mode === mode && gs.mode === mode, mode + ': both machines play the host\'s mode', J([hs.mode, gs.mode, gs.error]));
  c.eq(hs.match.teams[0].length, 4, mode + ': READY on a rental set took the whole set');
  c.eq(J(H.model().sim.objective || null), J(Gs.model().sim.objective || null), mode + ': the same objective on both machines');
  c.eq(!!H.model().sim.objective, mode !== 'rout', mode + ': ' + (mode === 'rout' ? 'no objective (every foe down)' : 'its objective is in the battle'));
  pump(H, Gs, endTurn(H)); pump(Gs, H, endTurn(Gs));
  const a = H.state(), b = Gs.state();
  c.ok(a.match.hash === b.match.hash && !a.error && !b.error, mode + ': two END TURNs, the same hash, no error', J([a.error, b.error]));
  if (mode === 'timed') { tickUntilIdle(Gs); const tg = Gs.view().inner.turnTag; c.eq(tg && tg.lines, ['TURN 2/5', "PLAYER 1'S TURN"], 'timed: the waiting side sees TURN a/5'); }
});
{
  const { Gs } = match(2, (m) => { if (m.k === 'hello' && m.mode) m.mode = 'nope'; });
  c.eq(Gs.state().scene, 'notice', 'a hello with an unknown mode is refused');
  const t = match(2, (m) => { if (m.k === 'hello' && m.mode) delete m.mode; });   // a guest that reads no mode (an old build) plays BATTLE:
  c.ok(t.Gs.state().error && t.Gs.state().error.why === 'start', 'a mode the guest does not play is OUT OF SYNC at the start, not later', J(t.Gs.state().error));
}

/* ---- BUILD A SET ---- */
const vscreen = createVersusScreen({ ui: G.kit.ui });
const ledger = new Set(Object.keys(W.WORDS || {}).map((k) => W.WORDS[k]));
function drawn(V) { vscreen.render(V.view(), V.stageScreen()); return vscreen.said(); }
{
  const V = mk();
  V.press('down'); V.press('down'); V.press('down');           // BUILD A SET
  c.eq(V.view().menu.rows.map((r) => r.label), ['CREATE ROOM', 'JOIN ROOM', 'PRACTICE', 'BUILD A SET', 'BACK'], 'the VERSUS menu rows');
  V.press('a');
  c.eq(V.state().scene, 'build', 'BUILD A SET opens the builder');
  const v0 = V.view();
  c.ok(v0.cells.length === 8 && v0.moves && v0.moves.flat().length === 4, 'the builder: 8 a page, the moves of the Pokemon under the cursor', J(v0.moves));
  V.press('a'); V.press('right'); V.press('a');                 // pick Charizard, Blastoise
  c.eq(V.state().build.sel, [6, 9], 'the picks');
  V.press('up'); c.eq(V.view().save.on, true, 'UP from the top row: AUTO');
  V.press('a');
  c.eq(V.state().build.sel.length, 4, 'AUTO fills the set to 4');
  const v1 = V.view();
  c.eq(v1.msg, [W.word('buildAuto'), W.word('buildAuto2')], 'AUTO says what it does');
  V.press('right');
  const fx = V.press('a');
  const saved = fx.find((e) => e.type === 'saveTeams');
  c.ok(saved && saved.teams.length === 1 && saved.teams[0].name === 'SET 1' && R.judgeTeam(pack, saved.teams[0].mons).ok, 'SAVE keeps a legal SET 1', J(fx));
  c.eq(V.state().scene, 'menu', 'SAVE goes back to the VERSUS menu');
  V.press('a');                                                // (the cursor is on PRACTICE)
  c.eq([V.state().cpu, V.view().header, V.view().ready.label], [true, 'SET 1', 'READY 4/4'], 'PRACTICE opens on the new set, all of it picked');
  // the words on the builder and the mode screen are the ledger's or the ROM's
  const B2 = mk(); B2.press('down'); B2.press('down'); B2.press('down'); B2.press('a');
  const said = drawn(B2);
  const moveNames = new Set(Object.values(pack.moves).map((m) => m && m.name));
  const spNames = new Set(Object.values(pack.species).map((m) => m && m.name));
  const odd = said.filter((s) => !moveNames.has(s) && !spNames.has(s) && ![...ledger].some((w) => w === s || s.includes(w.replace(/\{[a-z]\}/g, ''))) && !/^\{LV\}\d+$/.test(s) && !/^\{LEFT\}.*\{RIGHT\}$/.test(s));
  c.eq(odd, [], 'BUILD A SET draws only ledger words and ROM names', J(said));
}

/* ---- PRACTICE in each mode ---- */
R.VS_MODES.forEach((mode, i) => {
  const V = mk();
  V.press('down'); V.press('down'); V.press('a');             // PRACTICE
  V.press('start');                                            // READY: the whole STARTER SET
  for (let k = 0; k < i; k++) V.press('down');
  const mv = V.view();
  if (i === 0) c.eq(mv.msg.length, 2, 'the mode screen explains the mode in two lines');
  V.press('a');
  const fx = V.press('a');                                     // map 0: the match starts at once
  const st = V.state();
  c.ok(st.scene === 'battle' && st.cpu && st.mode === mode && sends(fx).length === 0, 'practice ' + mode + ': the match starts, nothing sent', J([st.scene, st.mode, fx]));
  c.ok(J(st.match.teams[1].map((m) => m.species)) !== J(st.match.teams[0].map((m) => m.species)), 'practice ' + mode + ': the CPU plays another set');
  const out = endTurn(V);                                      // (the single-player map menu: down from BACK wraps to END TURN, then the ready-units question)
  if (V.model().mode === 'gxConfirm') out.push(...V.press('up'), ...V.press('a'));
  c.eq(sends(out).length, 0, 'practice ' + mode + ': END TURN sends nothing');
  for (let k = 0; k < 6000 && V.model().sim && !V.model().sim.over && (V.model().sim.phase === 1 || V.tactics().busy(V.model())); k++) V.tick();
  const s = V.model().sim;
  c.ok(s.over || (s.phase === 0 && s.turn === 2), 'practice ' + mode + ': the CPU played its phase and handed back (or the match ended)', J([s.phase, s.turn, s.over]));
  c.eq(V.view().overlay || null, null, 'practice ' + mode + ': no LINK LOST box');
});

{
  // PRACTICE to the end (5-TURN SCORE: END TURN until the match is decided), then REMATCH starts a fresh match at once; RETREAT goes back to the menu
  const V = mk();
  V.press('down'); V.press('down'); V.press('a'); V.press('start'); V.press('down'); V.press('down'); V.press('down'); V.press('a'); V.press('a');
  c.eq(V.state().mode, 'timed', 'practice 5-TURN SCORE');
  for (let k = 0; k < 40000 && V.model().scene !== 'result'; k++) {
    const m = V.model();
    if (m.sim && !m.sim.over && m.sim.phase === 0 && !V.tactics().busy(m) && m.mode === 'free') { endTurn(V); if (V.model().mode === 'gxConfirm') { V.press('up'); V.press('a'); } }
    else V.tick();
  }
  const s1 = V.state();
  c.ok(V.model().scene === 'result' && s1.match.over, 'practice 5-TURN SCORE: the match ends (by turn 6 at the latest)', J([V.model().scene, s1.match.over, V.model().sim.turn]));
  c.ok(V.model().sim.turn <= 6, 'practice 5-TURN SCORE: decided by the start of turn 6', V.model().sim.turn);
  c.eq(V.view().inner.result && V.view().inner.result.menu.rows.map((r) => r.id), ['rematch', 'title'], 'practice: the end offers REMATCH / TITLE');
  const seed1 = s1.match.seed;
  V.press('a');
  const s2 = V.state();
  c.ok(s2.scene === 'battle' && s2.match.seed !== seed1 && s2.match.cmds.length === 0 && s2.mode === 'timed', 'practice REMATCH: a new match at once, same mode, new seed', J([s2.scene, s2.match.seed, seed1]));
  for (let k = 0; k < 2000 && V.tactics().busy(V.model()); k++) V.tick();
  V.press('start');
  const rows = V.view().inner.menu.rows.map((r) => r.id), at = rows.indexOf('gxRetreat');
  for (let k = 0; k < rows.length - 1 - at; k++) V.press('up');
  V.press('a'); V.press('up'); V.press('a');                    // RETREAT, YES
  for (let k = 0; k < 50 && V.state().scene === 'battle'; k++) V.tick();
  c.eq([V.state().scene, V.state().cpu], ['menu', false], 'practice RETREAT: back to the VERSUS menu');
}

c.finish();
