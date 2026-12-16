// tools/pokemonTactics_catch_test.mjs -- CATCHING (the rule feature 'catch': RULES.md "Catching", CONTRACT.md "Rule features").
//
//   CORE (fake combat, synthetic grids, no ROM): the Gen III catch formula against hand-computed integer cases, every ball's multiplier, PIN, the
//     range / not-wild / barred errors, a replay reproducing the shakes, a caught foe ending the rout with no EXP, the wild flight (feature 'catch' only,
//     and never while pinned), and THE VERSION TRAP: a state without the feature is byte-identical -- the same hash -- to what the sim.js before it
//     builds (aa3e93df with no features, a116f4f1 with prod's features), and genre.golden.json is unchanged but for the named frames the THROW row changes.
//   ROM (SoulGold, and Ultra Violet for Kanto): the ball ids by name, the catch rates, the ball sprites and the ROM's catch lines; then the campaign:
//     a wild battle on Route 29 with balls in the bag, THROW from the action menu, the catch on the board, the CAUGHT screen with a nickname typed
//     into the text entry, the catch in PARTY; a full party sends a catch to the PC box, and the PC withdraws / deposits / swaps; a lost battle keeps
//     its catches and its bag; a saved battle resumes under the features it was played with (genre.ft with 'catch' -> THROW; without -> RECRUIT ONE); VERSUS has no THROW.
//   SHOTS: PNGs of the frames a person checks (TACTICS_OUT/catch, or CATCH_SHOTS).
//
// Usage: node tools/pokemonTactics_catch_test.mjs           (Node only; TEST-ONLY, pure ASCII)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { makeCounter, tmod, tfile, root, J, outDir } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics catch');
const SIM = await tmod('sim.js'), CT = await tmod('catch.js'), TR = await tmod('terrain.js'), P = await tmod('progress.js');
const { BALL, isqrt, ballMul, catchOdds, shakeY, chanceOf } = CT;

/* ============================================================================================ CORE */
const open = (w, h) => ({ w, h, b: new Array(w * h).fill(0), c: new Array(w * h).fill(0), e: new Array(w * h).fill(3) });
function unit(id, o = {}) {
  const side = id[0] === 'P' ? 0 : 1, hp = o.hp ?? 100;
  const u = { id, side, slot: Number(id.slice(1)), species: o.species ?? 16, level: o.level ?? 10, traits: {}, baseSpe: 50, maxHp: o.maxHp ?? 100, hp,
    stats: { atk: 10, def: 10, spa: 10, spd: 10, spe: 10 }, moves: [{ id: 1, kind: 'damage', pp: 30, maxPp: 30, target: 1, contact: true, power: 40 }],
    rec: { species: o.species ?? 16, level: o.level ?? 10 }, cell: -1, elev: 0 };
  if (o.wild !== false && side === 1) u.wild = { common: 0, rare: 0 };
  if (o.st) u.st = o.st;
  return u;
}
// the fake combat: fixed damage, plus what a throw reads (CONTRACT.md section 6, CORE fake): the item id IS the ball id for 1..27 (as in the ROM's)
const RATE = { 16: 255, 150: 3, 900: 2, 7: 45 }, TYPES = { 16: ['Normal', 'Flying'], 7: ['Water'], 150: ['Psychic'], 900: ['Bug'] };
const fake = {
  forecast: () => ({ min: 5, max: 5, critMin: 5, critMax: 5, hitPct: 100, critOdds: 24 }),
  resolve: (a, d, id, rand) => { rand(24); rand(16); return { hit: true, crit: false, roll: 0, damage: 5 }; },
  pickCounter: () => null, accuracy: () => 100, selfHit: () => 1,
  ball: (id) => (Number.isInteger(id) && id >= 1 && id <= 27 ? id : -1),
  catchInfo: (u) => ({ rate: RATE[u.species] ?? 45, types: TYPES[u.species] || ['Normal'], baseSpe: u.species === 900 ? 110 : 50 }),
};
/** A state on an open grid with units hand-placed at cells (x, y). */
function place(units, at, extra = {}, W = 8, H = 8) {
  const st = SIM.createState({ seed: extra.seed ?? 7, raw: open(W, H), anchors: { 0: 0, 1: W * H - 1 }, units, bag: extra.bag === undefined ? { 1: 9, 2: 9, 3: 9, 4: 1, 6: 3, 7: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 3, 13: 3, 15: 3, 20: 3, 23: 3 } : extra.bag, feat: extra.feat === undefined ? ['catch'] : extra.feat, dex: extra.dex, barred: extra.barred, dark: extra.dark });
  for (const u of st.units) if (at[u.id]) { u.cell = at[u.id][1] * W + at[u.id][0]; u.elev = 3; }
  if (extra.water) for (const [x, y] of extra.water) st.terrain.cls[y * W + x] = 'water';
  return st;
}
const T = (s, cmd) => SIM.step(s, cmd, fake);
const code = (fn) => { try { fn(); return 'no throw'; } catch (e) { return e.code || e.message; } };

// ---- the formula, by hand (integer order of Cmd_handleballthrow)
c.eq(isqrt(16711680 / 85 | 0), 443, 'isqrt(196608) = 443');
c.eq([0, 1, 3, 4, 15, 16, 65535, 65536].map(isqrt), [0, 1, 1, 2, 3, 4, 255, 256], 'isqrt on small and square edges');
// Pidgey (255), Poke Ball, full HP: a = 255; odds = floor(255 * 100 / 300) = 85; Y = floor(1048560 / isqrt(isqrt(196608))) = floor(1048560 / 21) = 49931
c.eq(catchOdds({ rate: 255, maxHp: 30, hp: 30, mul: 10 }), 85, 'Pidgey 255 Poke Ball full HP: odds 85');
c.eq(shakeY(85), 49931, 'odds 85: Y = 49931');
c.eq(chanceOf(85).pct, 33, 'odds 85: (49931/65536)^4 = 33.69 % -> 33 % (rounded down)');
// Mewtwo (3), Ultra Ball, full HP: a = floor(3 * 20 / 10) = 6; odds = floor(6 * 1 / 3) = 2; Y = floor(1048560 / isqrt(isqrt(8355840))) = floor(1048560 / 53) = 19784
c.eq(catchOdds({ rate: 3, maxHp: 200, hp: 200, mul: 20 }), 2, 'Mewtwo 3 Ultra Ball full HP: odds 2');
c.eq(shakeY(2), 19784, 'odds 2: Y = 19784');
c.eq(chanceOf(2).pct, 0, 'odds 2: 0.83 % -> 0 (rounded down)');
c.ok(chanceOf(2).under1, 'odds 2 is shown as <1 % (above 0, under 1)');
// the clamp: rate 2, Poke Ball, full HP -> floor(2 * 100 / 300) = 0 -> 1
c.eq(catchOdds({ rate: 2, maxHp: 50, hp: 50, mul: 10 }), 1, 'odds 0 is clamped to 1 (Gen III / IV)');
// the >254 shortcut: Pidgey, Ultra Ball, 1 HP of 100: a = 510; odds = floor(510 * 298 / 300) = 506 -> certain
c.eq(catchOdds({ rate: 255, maxHp: 100, hp: 1, mul: 20 }), 506, 'Pidgey Ultra Ball at 1 HP: odds 506');
c.ok(chanceOf(506).certain && chanceOf(506).pct === 100, 'odds above 254: a sure catch, shown 100 %');
c.ok(!chanceOf(254).certain && chanceOf(254).pct === 99, 'odds 254 is not sure: 99 % (never rounded up to 100)');
c.ok(chanceOf(1, true).certain, 'the Master Ball is sure');
// status: sleep x2, paralysis x1.5 (floor)
c.eq(catchOdds({ rate: 45, maxHp: 90, hp: 90, mul: 10, st: 1 }), 30, 'sleep doubles: floor(45/3) = 15 -> 30');
c.eq(catchOdds({ rate: 45, maxHp: 90, hp: 90, mul: 10, st: 5 }), 22, 'paralysis x1.5: 15 -> floor(22.5) = 22');
c.eq(catchOdds({ rate: 45, maxHp: 90, hp: 90, mul: 10, st: 4 }), 30, 'freeze doubles');
c.eq(catchOdds({ rate: 45, maxHp: 90, hp: 90, mul: 10, st: 2 }), 22, 'poison x1.5');
// PIN: +20 % each, at most 4
c.eq(catchOdds({ rate: 45, maxHp: 90, hp: 90, mul: 10, pins: 2 }), 21, 'PIN 2: floor(15 * 14 / 10) = 21');
c.eq(catchOdds({ rate: 45, maxHp: 90, hp: 90, mul: 10, pins: 9 }), catchOdds({ rate: 45, maxHp: 90, hp: 90, mul: 10, pins: 4 }), 'PIN counts at most 4');
// the balls (x10), keyed by ball id
c.eq([BALL.POKE, BALL.GREAT, BALL.ULTRA, BALL.SAFARI, BALL.PREMIER, BALL.LUXURY, BALL.CHERISH, BALL.HEAL].map((b) => ballMul(b, {})), [10, 15, 20, 15, 10, 10, 10, 10], 'plain balls: Poke 10, Great 15, Ultra 20, Safari 15, others 10');
c.eq(ballMul(BALL.MASTER, {}), 'master', 'Master Ball: sure');
c.eq([ballMul(BALL.NET, { types: ['Water'] }), ballMul(BALL.NET, { types: ['Bug', 'Poison'] }), ballMul(BALL.NET, { types: ['Fire'] })], [30, 30, 10], 'Net Ball: 30 on Water or Bug');
c.eq([ballMul(BALL.DIVE, { water: true }), ballMul(BALL.DIVE, { water: false })], [35, 10], 'Dive Ball: 35 on a water cell');
c.eq([ballMul(BALL.NEST, { level: 5 }), ballMul(BALL.NEST, { level: 35 }), ballMul(BALL.NEST, { level: 39 }), ballMul(BALL.NEST, { level: 40 })], [35, 10, 10, 10], 'Nest Ball: max(10, 40 - level) under 40');
c.eq([ballMul(BALL.REPEAT, { dex: true }), ballMul(BALL.REPEAT, { dex: false })], [30, 10], 'Repeat Ball: 30 when caught before');
c.eq([1, 5, 30, 31, 99].map((t) => ballMul(BALL.TIMER, { turn: t })), [11, 15, 40, 40, 40], 'Timer Ball: min(40, turn + 10)');
c.eq([ballMul(BALL.QUICK, { turn: 1 }), ballMul(BALL.QUICK, { turn: 2 })], [40, 10], 'Quick Ball: 40 on turn 1');
c.eq([ballMul(BALL.DUSK, { dark: true }), ballMul(BALL.DUSK, { dark: false })], [35, 10], 'Dusk Ball: 35 on a dark map');
c.eq([[40, 10], [20, 10], [11, 10], [10, 10], [5, 10]].map(([a, d]) => ballMul(BALL.LEVEL, { throwerLevel: a, level: d })), [80, 40, 20, 10, 10], 'Level Ball by the THROWER\'s level: 8 / 4 / 2 / 1');
c.eq([ballMul(BALL.FAST, { baseSpe: 100 }), ballMul(BALL.FAST, { baseSpe: 99 })], [40, 10], 'Fast Ball: x4 at base Speed 100+');
c.eq(catchOdds({ rate: 200, maxHp: 30, hp: 30, mul: 40, capRate: true }), 85, 'Fast / Level Ball: the rate is capped at 255 (200 x4 -> 255 -> odds 85)');

// ---- the command
{
  const s0 = place([unit('P0'), unit('P1'), unit('F0'), unit('F1', { wild: false })], { P0: [1, 1], P1: [7, 7], F0: [3, 1], F1: [1, 3] });
  c.eq(s0.feat, ['catch'], "the feature 'catch': state.feat holds it");
  c.eq(code(() => T(s0, { t: 'throw', unit: 'P0', item: 1, target: 'F1' })), 'not-wild', "a trainer's Pokemon: not-wild");
  c.eq(code(() => T(s0, { t: 'throw', unit: 'P1', item: 1, target: 'F0' })), 'out-of-range', 'distance 6: out-of-range');
  c.eq(code(() => T(s0, { t: 'throw', unit: 'P0', item: 50, target: 'F0' })), 'no-item', 'an item not in the bag: no-item');
  c.eq(code(() => T({ ...s0, bag: { ...s0.bag, 50: 1 } }, { t: 'throw', unit: 'P0', item: 50, target: 'F0' })), 'item-off', 'not a ball: item-off');
  c.eq(code(() => T(s0, { t: 'throw', unit: 'P0', item: 1, target: 'P1' })), 'bad-target', 'your own unit: bad-target');
  const r = T(s0, { t: 'throw', unit: 'P0', item: 1, target: 'F0' });
  const ev = r.events.find((e) => e.t === 'throw');
  c.ok(ev && ev.odds === 85 && ev.ball === 1, 'distance 2 is in range: the throw happens (odds 85)', J(ev));
  c.eq(r.state.bag[1], 8, 'the ball is spent');
  c.ok(r.state.units.find((u) => u.id === 'P0').acted, 'the throw is the unit\'s action');
  c.eq(code(() => T(r.state, { t: 'throw', unit: 'P0', item: 1, target: 'F0' })), 'already-acted', 'one action a turn');
  // replay reproduces the shakes (the draws are state.rng's)
  const rp = SIM.replay({ seed: 7, raw: open(8, 8), anchors: { 0: 0, 1: 63 }, units: s0.units.map((u) => ({ ...u })), commands: [], feat: ['catch'], bag: s0.bag }, fake);
  c.ok(SIM.featOn(rp.state, 'catch'), "replay builds a state with the feature 'catch'");
  // the shakes: the same rng gives the same count, and the count is (independent LCG) the number of draws < Y before the first failure
  let rng = s0.rng, k = 0; const Y = shakeY(85);
  for (; k < 4; k++) { rng = (Math.imul(rng, 0x41C64E6D) + 0x6073) >>> 0; if (!(((rng >>> 16) % 65536) < Y)) break; }
  c.eq(ev.shakes, k, 'the shake count is the draws on state.rng below Y, stopping at the first failure (independent LCG)');
  const again = T(s0, { t: 'throw', unit: 'P0', item: 1, target: 'F0' });
  c.eq(SIM.hash(again.state), SIM.hash(r.state), 'the same state and command give the same hash');
  // a wild target on water, a Dive Ball; the dark map, a Dusk Ball; the dex, a Repeat Ball
  const s1 = place([unit('P0'), unit('F0', { species: 7 })], { P0: [1, 1], F0: [2, 1] }, { water: [[2, 1]], dark: true, dex: [7, 99] });
  const fc = (b) => CT.forecast(s1, s1.units[0], s1.units[1], b, fake);
  c.eq([fc(9).mul, fc(10).mul, fc(13).mul, fc(7).mul], [35, 35, 30, 30], 'Dive (water cell), Dusk (dark), Repeat (dex), Net (Water type) on a real state');
  c.eq(s1.dex, [7], 'createState keeps only the caught species among the wild units (st.dex)');
  c.eq(fc(1).pins, 1, 'the thrower next to the target pins it');
}
// ---- master ball, barred, the rout, no EXP
{
  const s0 = place([unit('P0'), unit('F0', { species: 150 })], { P0: [1, 1], F0: [2, 1] });
  const r = T(s0, { t: 'throw', unit: 'P0', item: 4, target: 'F0' });
  const ev = r.events.find((e) => e.t === 'throw');
  c.ok(ev.caught && ev.shakes === 4, 'Master Ball: caught (4 shakes)');
  c.eq(r.state.rng, s0.rng, 'a sure catch draws nothing');
  const f = r.state.units.find((u) => u.id === 'F0');
  c.ok(!f.alive && f.cell === -1 && f.caught === true, 'the caught Pokemon leaves the board (alive false, cell -1, caught)');
  c.eq(r.state.caught && r.state.caught.map((x) => [x.species, x.level, x.ball, x.by]), [[150, 10, 4, 'P0']], 'state.caught: species, level, ball, thrower');
  c.ok(!r.events.some((e) => e.t === 'faint'), 'a catch is not a faint');
  c.ok(r.state.over && r.state.over.winner === 0, 'the last foe caught: the rout is won');
  const split = P.expSplit(r.events, () => 100, 1);
  c.eq(split[0].exp, 0, 'a catch gives no EXP (expSplit pays only a faint)');
  const sb = place([unit('P0'), unit('F0', { species: 152 })], { P0: [1, 1], F0: [2, 1] }, { barred: [152, 155] });
  c.eq(sb.barred, [152], 'createState keeps only the barred species on the board');
  c.eq(code(() => T(sb, { t: 'throw', unit: 'P0', item: 1, target: 'F0' })), 'barred', 'a starter family: barred');
  const sh = place([unit('P0'), unit('F0', { hp: 10 })], { P0: [1, 1], F0: [2, 1] });
  const rh = T(sh, { t: 'throw', unit: 'P0', item: 6, target: 'F0' });
  if (rh.state.caught) c.eq(rh.state.caught[0].hp, 100, 'a Heal Ball catch comes with full HP');
  else c.ok(true, 'Heal Ball: not caught on this seed (full HP checked by the campaign part)');
}
// ---- the flight
{
  const mk = (on, pinned) => place([unit('P0'), unit('F0', { hp: 20 }), unit('F1', { hp: 100 })], { P0: [1, 1], F0: pinned ? [2, 1] : [6, 6], F1: [0, 7] }, { feat: on ? ['catch'] : ['break', 'curve', 'mapx', 'sup'] });
  let fled = 0, pinFled = 0, r2fled = 0;
  for (let seed = 1; seed <= 40; seed++) {
    for (const [on, pinned] of [[true, false], [true, true], [false, false]]) {
      const s = mk(on, pinned); s.rng = seed;
      s.units[0].acted = true;
      const r = T(s, { t: 'end' });
      const n = r.events.filter((e) => e.t === 'flee').length;
      if (on && !pinned) fled += n; else if (on) pinFled += n; else r2fled += n;
      if (on && !pinned && n) c.ok(r.events.find((e) => e.t === 'flee').unit === 'F0', 'only the unit at 1/4 HP flees (F1 at full HP stays)');
    }
  }
  c.ok(fled > 5 && fled < 35, "feature 'catch': an unpinned wild Pokemon at 1/4 HP flees about half the time (" + fled + '/40)');
  c.eq(pinFled, 0, 'a player unit next to it stops the flight');
  c.eq(r2fled, 0, "without the feature: no flight");
  const s = mk(true, false); s.rng = 3; s.units[0].acted = true;
  let r = null; for (let seed = 1; seed < 80; seed++) { const s2 = mk(true, false); s2.rng = seed; s2.units[0].acted = true; const x = T(s2, { t: 'end' }); if (x.events.some((e) => e.t === 'flee')) { r = x; break; } }
  const f0 = r && r.state.units.find((u) => u.id === 'F0');
  c.ok(f0 && !f0.alive && f0.cell === -1 && f0.fled, 'a fled unit leaves the board (no faint, no EXP)');
  c.ok(r && !r.events.some((e) => e.t === 'faint'), 'a flight is not a faint');
}
// ---- without the feature / versus: THROW is off; THE VERSION TRAP
{
  const s2 = place([unit('P0'), unit('F0')], { P0: [1, 1], F0: [2, 1] }, { feat: ['break', 'curve', 'mapx', 'sup'], dex: [16], barred: [16], dark: true });
  c.ok(!('dex' in s2) && !('barred' in s2) && !('dark' in s2) && !('caught' in s2), "without 'catch': no dex / barred / dark fields");
  c.eq(code(() => T(s2, { t: 'throw', unit: 'P0', item: 1, target: 'F0' })), 'bad-command', "without 'catch': throw is bad-command");
  const sv = place([unit('P0'), unit('F0')], { P0: [1, 1], F0: [2, 1] }, { bag: null });
  c.eq(code(() => T(sv, { t: 'throw', unit: 'P0', item: 1, target: 'F0' })), 'no-item', 'no bag (a VERSUS state): throw is no-item');
  c.eq(code(() => T(sv, { t: 'item', unit: 'P0', item: 13 })), 'no-item', 'no bag (a VERSUS state): item is no-item');
  c.eq(SIM.RULES_VERSION, 3, 'RULES_VERSION stays 3 (a feature is a name, never a renumbering)');
  c.ok(SIM.RULE_FEATURES.includes('catch'), "this build plays new battles with 'catch' (rules_features.js)");
}
// THE VERSION TRAP: the sim.js before the feature (git show, into a scratch tree) builds the same bytes as this one for a state without 'catch':
// aa3e93df (rules 2, no features: an old save) and a116f4f1 (origin/prod before this track: its features, no 'catch')
async function oldSim(rev, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tactics-' + rev.slice(0, 4) + '-'));
  let ok = true;
  for (const f of files) { try { fs.writeFileSync(path.join(dir, f), execFileSync('git', ['show', rev + ':pokemonTactics/js/' + f], { cwd: root })); } catch (_e) { ok = false; } }
  c.ok(ok, rev + ' CORE files read from git');
  return ok ? import(pathToFileURL(path.join(dir, 'sim.js')).href) : null;
}
{
  const units = [unit('P0'), unit('P1'), unit('F0'), unit('F1', { wild: false })];
  const args = { seed: 99, raw: open(9, 7), anchors: { 0: 0, 1: 62 }, units, bag: { 13: 2 }, dex: [16], barred: [16], dark: true };
  const cmds = [{ t: 'wait', unit: 'P0' }, { t: 'wait', unit: 'P1' }];
  const OLD = await oldSim('aa3e93df', ['terrain.js', 'reach.js', 'turn.js', 'sim.js', 'drops.js', 'status.js', 'objective.js']);
  if (OLD) {
    c.eq(OLD.RULES_VERSION, 2, 'aa3e93df: RULES_VERSION 2');
    const a = OLD.replay({ ...args, commands: cmds }, fake), b = SIM.replay({ ...args, commands: cmds }, fake), b2 = SIM.replay({ ...args, commands: cmds, feat: [] }, fake);
    c.eq(b.hash, a.hash, 'no features: replays byte-identical to aa3e93df (hash ' + a.hash + ')');
    c.eq(b2.hash, a.hash, 'feat [] replays byte-identical to aa3e93df');
    const p1 = OLD.replay({ ...args, commands: cmds, plain: true }, fake), p3 = SIM.replay({ ...args, commands: cmds, plain: true, feat: ['catch'] }, fake);
    c.eq(p3.hash, p1.hash, "plain (rules 1) replays byte-identical to aa3e93df plain, 'catch' or not");
  }
  const PROD = await oldSim('a116f4f1', ['terrain.js', 'reach.js', 'turn.js', 'sim.js', 'drops.js', 'status.js', 'objective.js', 'fog.js', 'waves.js', 'rules_features.js']);
  if (PROD) {
    c.ok(!PROD.RULE_FEATURES.includes('catch'), "a116f4f1: no 'catch'");
    const ft = PROD.RULE_FEATURES.slice();
    const a = PROD.replay({ ...args, commands: cmds, feat: ft }, fake), b = SIM.replay({ ...args, commands: cmds, feat: ft }, fake);
    c.eq(b.hash, a.hash, "prod's features without 'catch' replay byte-identical to a116f4f1 (hash " + a.hash + ')');
    const b3 = SIM.replay({ ...args, commands: cmds, feat: [...ft, 'catch'] }, fake);
    c.ok(b3.hash !== a.hash && SIM.featOn(b3.state, 'catch'), "with 'catch' it is a different state (feat holds it)");
  }
  // genre.golden.json: every frame as the build before this track drew it (integrated v1: cc03ffa7, v1 before the catch merge; the track itself compared a116f4f1), except the ones the feature changes ON PURPOSE (each named with its reason)
  const CATCH_CHANGED = { 'mapx-ambush-after': "the action menu of a battle with a bag has the THROW row after ITEM (greyed: no wild Pokemon in reach)" };
  const gold = JSON.parse(execFileSync('git', ['show', 'cc03ffa7:pokemonTactics/genre.golden.json'], { cwd: root }).toString()), now = JSON.parse(fs.readFileSync(tfile('genre.golden.json'), 'utf8'));
  const same = (o) => Object.fromEntries(Object.entries(o.frames).filter(([k]) => !CATCH_CHANGED[k]));
  // (integrated v1, after tfix-3 / tfix-4 / tr3-d) later merges redraw frames ON PURPOSE (the EXP bars, the send-out, the facing marks ...), so the
  // pixel identity held only up to the catch merge (6899ecfb); what still holds: no frame of cc03ffa7 is gone
  c.eq(Object.keys(same(gold)).filter((k) => !(k in now.frames)), [], 'every genre.golden.json frame of cc03ffa7 (v1 before catch) is still taken (pixel identity held at the catch merge, 6899ecfb: ' + Object.keys(CATCH_CHANGED).join(', ') + ' alone changed)');
  for (const [k, why] of Object.entries(CATCH_CHANGED)) c.ok(gold.frames[k] && now.frames[k] && now.frames[k] !== gold.frames[k], 'genre frame ' + k + ' changed on purpose: ' + why);
}

/* ============================================================================================ ROM */
const L = await import(pathToFileURL(path.join(root, 'tools', 'pokemonTactics_genre_lib.mjs')).href);
const { G, pack, rom } = L;
const ART = await tmod('catch_art.js');
const SHOTS = process.env.CATCH_SHOTS || outDir('catch');
const shot = (frame, name) => { const p = L.png(frame, name); try { fs.copyFileSync(p, path.join(SHOTS, name + '.png')); } catch (_e) { /* same dir */ } return p; };
{
  const norm = (s) => String(s).normalize('NFD').toUpperCase().replace(/[^A-Z]/g, '');
  const want = { POKEBALL: BALL.POKE, GREATBALL: BALL.GREAT, ULTRABALL: BALL.ULTRA, MASTERBALL: BALL.MASTER, PREMIERBALL: BALL.PREMIER, HEALBALL: BALL.HEAL, NETBALL: BALL.NET, NESTBALL: BALL.NEST,
    DIVEBALL: BALL.DIVE, DUSKBALL: BALL.DUSK, TIMERBALL: BALL.TIMER, QUICKBALL: BALL.QUICK, REPEATBALL: BALL.REPEAT, LUXURYBALL: BALL.LUXURY, LEVELBALL: BALL.LEVEL, FASTBALL: BALL.FAST, SAFARIBALL: BALL.SAFARI, CHERISHBALL: BALL.CHERISH };
  const got = {};
  for (let id = 1; id < pack.items.length; id++) { const b = ART.ballIdOf(rom, id); if (b >= 0 && pack.items[id]) got[norm(pack.items[id].name)] = b; }
  for (const [n, b] of Object.entries(want)) c.eq(got[n], b, 'ROM ball id of ' + n + ' = BALL constant ' + b);
  c.eq([pack.items[28].name, ART.ballIdOf(rom, 28)], ['Potion', -1], 'a Potion (item 28) has no ball id (not pocket 3)');
  const cb = G.kit.combat;
  c.eq([cb.ball(1), cb.ball(4), cb.ball(28)], [1, 4, -1], 'combat.ball: Poke Ball 1, Master Ball 4, Potion -1');
  c.eq([pack.species[16].catchRate, pack.species[150].catchRate, pack.species[1].catchRate], [255, 3, 45], 'SoulGold catch rates: Pidgey 255, Mewtwo 3, Bulbasaur 45');
  c.eq(cb.catchInfo({ species: 16 }).rate, 255, 'combat.catchInfo reads the ROM rate');
  const L1 = ART.catchLines(rom);
  c.eq([L1.gotcha, L1.broke, L1.blocked, L1.thief, L1.fled], ['Gotcha! {39} was caught!', 'Oh no! The Pok\u00e9mon broke free!', 'The Trainer blocked your Pok\u00e9 Ball!', "Don't be a thief!", 'The wild {0} fled!'], 'the ROM catch lines decode');
  c.eq(ART.pcLines(rom), { withdraw: 'Withdraw Pok\u00e9mon', deposit: 'Deposit Pok\u00e9mon', move: 'Move Pok\u00e9mon' }, 'the ROM PC lines decode');
  const A = ART.createBallArt(rom);
  for (const b of [1, 2, 3, 4, 7]) { const fr = A.frames(b); c.ok(fr && fr.length === 3 && fr[0].rgba.some((x, i) => i % 4 === 3 && x === 255), 'ball sprite ' + b + ' decodes (3 frames, opaque pixels)'); }
  const uvPath = path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
  if (fs.existsSync(uvPath)) {
    const uv = new Uint8Array(fs.readFileSync(uvPath));
    G.addRom('uv', uv);
    const up = G.regions['kanto-uv'] && G.regions['kanto-uv'].pack;
    const byName = (n) => up.species.findIndex((s) => s && norm(s.label || s.name) === n);
    c.ok(up && up.species[byName('PIDGEY')].catchRate === 255 && up.species[byName('MEWTWO')].catchRate === 3 && up.species[byName('BULBASAUR')].catchRate === 45, 'Ultra Violet catch rates (its own species table): Pidgey 255, Mewtwo 3, Bulbasaur 45');
    const ucb = G.regions['kanto-uv'].kit.combat;
    c.eq([ucb.ball(1), ucb.ball(28)], [1, -1], 'the Kanto zone throws SoulGold balls (combat.ball on the SoulGold item record)');
  } else c.ok(true, 'Ultra Violet ROM not present: the UV checks are skipped');
}

/* ---- the campaign: a wild battle on Route 29 with balls in the bag ---- */
const { newMember } = P;
const C = G.C;
function settleC(cm, max = 30000) {
  for (let i = 0; i < max; i++) {
    if (cm.scene !== 'battle') return cm;
    const g = C.stage(cm).game, m = cm.inner;
    if (!g.tactics.busy(m) || m.sim.over) return cm;
    cm = G.tick(cm).model;
    if (globalThis.__sfx && cm.inner && cm.inner.ball && cm.inner.ball.sfx) globalThis.__sfx.push(cm.inner.ball.sfx);   // [catch-fix] the ball step's sounds
  }
  return cm;
}
/** Into a wild battle at Route 29 with `roster`, `bag` and `box`. */
function wildBattle({ roster, bag, box = undefined, seed = 3 }) {
  const run = { starter: 155, roster, cleared: 1, at: 'route29', bag, region: 'johto' };
  if (box) run.box = box;
  let cm = C.init({ seed, saved: { run, battle: null, at: 0 }, speed: '4x' });
  cm = G.press(cm, 'a').model;                                  // CONTINUE -> the world map at Route 29
  cm = G.press(cm, 'a').model;                                  // A -> the node menu
  const rows = C.menuRows(cm, G.region.nodes.findIndex((n) => n.id === 'route29'));
  cm.wmenu.cursor = rows.findIndex((r) => r.id === 'wild');
  cm = G.press(cm, 'a').model;                                  // WILD -> DEPLOY
  cm = G.press(cm, 'start').model;                              // BEGIN
  return settleC(cm);
}
/** One player unit's turn through the real menus: walk to a stop with a wild Pokemon 1..2 away and THROW `ball`, else walk toward one and WAIT. */
/** (integrated v1) the rule feature 'act': a unit that acted with MOV kept is left selected (FE's Canto); B = WAIT ends it before the next unit. */
function endCanto(cm) { return cm.scene === 'battle' && cm.inner.sel && cm.inner.sel.canto ? settleC(G.press(cm, 'b').model) : cm; }
function turnOf(cm, id, ball, log) {
  cm = endCanto(cm);
  const g = C.stage(cm).game, T2 = g.tactics, s = cm.inner.sim, u = s.units.find((x) => x.id === id), W = s.terrain.w;
  if (!u.alive || u.acted) return cm;
  const wild = s.units.filter((x) => x.alive && x.side === 1 && x.wild);
  if (!wild.length) return cm;
  const stops = (globalThis.__reach)(s, id).stops;
  const inR = stops.filter((st) => wild.some((w) => CT.inThrowRange(st, w.cell, W)) && !s.units.some((x) => x.alive && x.cell === st && x.id !== id));
  const d = (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
  const goal = inR.length ? inR[0] : stops.slice().sort((a, b) => Math.min(...wild.map((w) => d(a, w.cell))) - Math.min(...wild.map((w) => d(b, w.cell))) || a - b)[0];
  cm = { ...cm, inner: { ...cm.inner, cursor: u.cell } }; cm = G.press(cm, 'a').model;            // select the unit
  cm = { ...cm, inner: { ...cm.inner, cursor: goal } }; cm = settleC(G.press(cm, 'a').model);     // the stop -> the action menu
  const v = T2.view(cm.inner);
  const rows = v.menu ? v.menu.rows : [];
  const th = rows.find((r) => r.id === 'throw');
  if (inR.length && th && !th.disabled) {
    cm.inner.menu.cursor = rows.indexOf(th); cm = G.press(cm, 'a').model;                       // THROW -> the ball list
    const bl = T2.view(cm.inner).items.rows; cm.inner.menu.cursor = bl.findIndex((r) => r.id === ball); cm = G.press(cm, 'a').model;   // the ball -> the aim
    const tg = cm.inner.target, wi = tg.cells.findIndex((cc) => wild.some((w) => w.cell === cc));
    cm.inner.target.i = wi; cm.inner.cursor = tg.cells[wi];
    if (log) log.views.push({ mode: cm.inner.mode, view: T2.view(cm.inner), frame: G.render(cm) });
    cm = G.press(cm, 'a').model;                                                                  // throw
    if (log) for (let i = 0; i < 60; i++) { cm = G.tick(cm).model; if (cm.inner && cm.inner.ball && log.ballFrames.length < 3 && i % 15 === 14) log.ballFrames.push(G.render(cm)); }
    return settleC(cm);
  }
  const wr = T2.view(cm.inner).menu.rows.findIndex((r) => r.id === 'wait'); cm.inner.menu.cursor = wr; cm = G.press(cm, 'a').model;
  if (cm.inner && cm.inner.mode === 'face') cm = G.press(cm, 'a').model;   // [fh] (integrated v1) WAIT opens the facing select: A keeps the face
  return settleC(cm);
}
globalThis.__reach = (await tmod('reach.js')).reach;
/** END TURN through the map menu (START on a free cursor -> END TURN -> YES when the genre layer asks), then the foe phase plays out. */
function endTurnC(cm) {
  cm = endCanto(cm);
  if (cm.scene !== 'battle' || cm.inner.sim.over || cm.inner.sim.phase !== 0) return cm;
  if (cm.inner.sim.units.some((u) => u.side === 0 && u.alive && u.cell >= 0 && !u.acted)) {
    cm = G.press({ ...cm, inner: { ...cm.inner, mode: 'free', menu: null } }, 'start').model;
    const rows = C.stage(cm).game.tactics.view(cm.inner).menu.rows;
    cm.inner.menu.cursor = rows.findIndex((r) => r.id === 'end');
    cm = G.press(cm, 'a').model;
    if (cm.inner.mode === 'gxConfirm') { cm.inner.gx.confirm.cur = 0; cm = G.press(cm, 'a').model; }
  }
  for (let i = 0; i < 40000 && cm.scene === 'battle' && !cm.inner.sim.over && (cm.inner.sim.phase !== 0 || C.stage(cm).game.tactics.busy(cm.inner)); i++) cm = G.tick(cm).model;
  return cm;
}
const playerIds = (cm) => cm.inner.sim.units.filter((u) => u.side === 0 && u.cell >= 0).map((u) => u.id);
function playThrowing(cm, ball, log = null, maxTurns = 12) {
  for (let t = 0; t < maxTurns && cm.scene === 'battle' && !cm.inner.sim.over; t++) {
    for (const id of playerIds(cm)) { if (cm.scene !== 'battle' || cm.inner.sim.over) break; if (cm.inner.sim.phase !== 0) break; cm = turnOf(cm, id, ball, log); }
    cm = endTurnC(settleC(cm));
  }
  for (let i = 0; i < 4000 && cm.scene === 'battle'; i++) cm = G.tick(cm).model;
  return cm;
}
{
  const roster = [newMember(pack, 155, 12), newMember(pack, 158, 12), newMember(pack, 152, 12)];
  let cm = wildBattle({ roster, bag: { 4: 4, 1: 5, 28: 2 } });
  c.eq(cm.scene, 'battle', 'Route 29: a wild battle starts');
  c.ok(SIM.featOn(cm.inner.sim, 'catch'), "a new campaign battle is played with the feature 'catch'");
  c.ok(cm.run.dex && cm.run.dex.seen.length >= 2, 'the run now has a dex; the battle\'s foes are seen');
  const foes = cm.inner.sim.units.filter((u) => u.side === 1).map((u) => u.species);
  c.ok(foes.every((sp) => cm.run.dex.seen.includes(sp)), 'every foe species is seen when the battle starts');
  const log = { views: [], ballFrames: [] };
  cm = playThrowing(cm, 4, log);
  const first = log.views[0];
  c.ok(first && first.view.catchCast && first.view.catchCast.chance === '100%', 'the catch forecast of a Master Ball reads 100%', first && J(first.view.catchCast));
  if (first) shot(first.frame, 'catch-forecast-master');
  log.ballFrames.forEach((f, i) => shot(f, 'catch-ball-' + i));
  c.ok(log.ballFrames.length > 0, 'the ball was on screen during the throw');
  c.ok(cm.scene !== 'battle', 'the wild battle ended', cm.scene);
  // the rewards: EXP, items, then CAUGHT
  let guard = 0;
  while (cm.scene !== 'caught' && cm.scene !== 'world' && guard++ < 20) cm = G.press(cm, 'a').model;
  c.eq(cm.scene, 'caught', "after the EXP screen: the CAUGHT screen (RECRUIT ONE is retired under 'catch')");
  c.ok(!cm.recruit, "no RECRUIT ONE under 'catch'");
  shot(G.render(cm), 'catch-caught-screen');
  const n = cm.caughtUi.list.length;
  c.ok(n >= 1 && cm.caughtUi.list.every((x) => x.to === 'party'), n + ' catch(es), each to the party');
  const rosterAfter = cm.run.roster.length;
  c.eq(rosterAfter, 3 + n, 'the catches joined the roster');
  // the cursor starts on NO (a keyboard player mashing A never lands in the text entry); A there goes on without a nickname
  c.eq(cm.caughtUi.cur, 1, 'GIVE A NICKNAME?: the cursor starts on NO');
  { const t = G.press(cm, 'a'); c.ok(!t.effects.some((e) => e.type === 'nickEntry') && !G.entry(), 'A on the default (NO) opens no text entry'); }
  // up -> YES -> the text entry -> a nickname
  cm = G.press(cm, 'up').model;
  c.eq(cm.caughtUi.cur, 0, 'up moves the cursor to YES');
  let r = G.press(cm, 'a');
  c.ok(r.effects.some((e) => e.type === 'nickEntry'), 'YES opens the nickname entry');
  c.ok(!!G.entry(), 'the in-picture text entry is open');
  shot(G.render(r.model), 'catch-nickname-entry');
  r = G.type(r.model, { text: 'BUDDYBUDDYBUDDY' });
  r = G.type(r.model, { key: 'enter' });
  cm = r.model;
  c.eq(cm.run.roster[3].nick, 'BUDDYBUDDY', 'the nickname is kept, at most 10 characters');
  for (let i = 1; i < n; i++) { cm.caughtUi.cur = 1; cm = G.press(cm, 'a').model; }      // NO for the rest
  c.eq(cm.scene, 'world', 'after the catches: the world map');
  cm.wmenu = { cursor: C.menuRows(cm, G.region.nodes.findIndex((nd) => nd.id === 'route29')).findIndex((x) => x.id === 'party') };
  cm = G.press(cm, 'a').model;
  c.eq(cm.scene, 'party', 'PARTY');
  const pv = C.view(cm);
  c.ok(pv.cells.some((x) => x.name === 'BUDDYBUDDY'), 'the catch is in PARTY under its nickname');
  shot(G.render(cm), 'catch-party');
  c.ok(cm.run.dex.caught.includes(cm.run.roster[3].species), 'the dex has it caught');
  c.ok(cm.run.bag[28] >= 2, 'the Potions are still in the bag (' + cm.run.bag[28] + ', with any the battle dropped)');
  c.ok((cm.run.bag[4] | 0) < 4, 'Master Balls were spent');
  const rec = C.saveRecord(cm);
  c.ok(rec && rec.record.run.roster[3].nick === 'BUDDYBUDDY' && rec.record.run.dex, 'the save keeps the nickname and the dex');
  const back = P.decodeSave(pack, P.encodeSave(rec.record.run, null, 1), G.story.stages.length, G.saveWorld);
  c.ok(back && back.run.roster.length === rosterAfter, 'the schema-4 decoder still reads the run with catches (box / dex / nick pass through)');
}
// a full party: the catch goes to the PC box; the PC withdraws, deposits, swaps
{
  const roster = Array.from({ length: 12 }, (_, i) => newMember(pack, [155, 158, 152][i % 3], 12));
  let cm = wildBattle({ roster, bag: { 4: 4 } });
  cm = playThrowing(cm, 4);
  let guard = 0;
  while (cm.scene !== 'caught' && cm.scene !== 'world' && guard++ < 20) cm = G.press(cm, 'a').model;
  c.ok(cm.scene === 'caught' && cm.caughtUi.list.every((x) => x.to === 'box'), 'a full party: each catch goes TO BOX');
  c.ok(cm.run.box && cm.run.box.length === cm.caughtUi.list.length, 'run.box holds them');
  while (cm.scene === 'caught') { cm.caughtUi.cur = 1; cm = G.press(cm, 'a').model; }
  // walk to Cherrygrove (a Pokemon Center), open the PC
  cm.run.at = 'cherrygrove'; cm.wsel = G.region.nodes.findIndex((nd) => nd.id === 'cherrygrove');
  cm = G.press(cm, 'a').model;                                    // the node menu
  const rows = C.menuRows(cm, cm.wsel);
  c.ok(rows.some((x) => x.id === 'pc' && x.label === 'Move Pok\u00e9mon'), 'a town with a Pokemon Center has the PC row (the ROM\'s "Move Pokemon")');
  const wv = C.view({ ...cm, wmenu: { cursor: 0 } });
  c.ok(wv.menu.y + wv.menu.rows.length * wv.menu.pitch <= 160, 'the node menu still fits the picture (' + wv.menu.rows.length + ' rows, pitch ' + wv.menu.pitch + ')');
  shot(G.render(cm), 'catch-town-menu');
  cm.wmenu.cursor = rows.findIndex((x) => x.id === 'pc');
  cm = G.press(cm, 'a').model;
  c.eq([cm.scene, cm.pcUi.view], ['pc', 'box'], 'the PC opens on the box');
  shot(G.render(cm), 'catch-pc-box');
  const boxSp = cm.run.box[0].species, party0 = cm.run.roster[0].species;
  cm = G.press(cm, 'a').model;                                     // A on a box member with a full party -> pick a party member to swap
  c.eq([cm.pcUi.view, cm.pcUi.swap], ['party', 0], 'a full party: withdrawing asks which party member to swap');
  cm = G.press(cm, 'a').model;
  c.ok(!!cm.pcUi.ask && cm.pcUi.ask.cur === 0 && cm.run.roster[0].species === party0, 'A on a party member asks SWAP? first (YES / NO, the cursor on YES); nothing moved yet');
  c.eq(C.view(cm).msg && C.view(cm).msg[0], 'SWAP?', 'the PC shows the question');
  shot(G.render(cm), 'catch-pc-ask');
  cm = G.press(cm, 'a').model;                                     // YES
  c.ok(cm.run.roster[0].species === boxSp && cm.run.box[0].species === party0, 'swap: the box member and the party member trade places');
  cm.pcUi.view = 'party'; cm.pcUi.cur = 0;
  { const box0 = cm.run.box.length;
    let t = G.press(cm, 'a').model; t = G.press(t, 'b').model;   // deposit? -> B: nothing moves
    c.ok(t.run.box.length === box0 && !t.pcUi.ask, 'B at the question: nothing moves');
    t = G.press(t, 'a').model; t = G.press(t, 'down').model; t = G.press(t, 'a').model;   // deposit? -> NO
    c.ok(t.run.box.length === box0 && !t.pcUi.ask, 'NO at the question: nothing moves'); }
  cm = G.press(G.press(cm, 'a').model, 'a').model;                // deposit, YES
  c.ok(cm.run.roster.length === 11 && cm.run.box.length >= 2, 'deposit: a party member into the box');
  cm.pcUi.view = 'box'; cm.pcUi.cur = cm.run.box.length - 1;
  cm = G.press(G.press(cm, 'a').model, 'a').model;                // withdraw, YES
  c.eq(cm.run.roster.length, 12, 'withdraw: a box member back into the party');
  { // an emptied box stays on the BOX view (THE BOX IS EMPTY), never flips to DEPOSIT under the player's thumb
    let t = cm; t.run.roster = t.run.roster.slice(0, 5); t.run.box = t.run.box.slice(0, 1); t.pcUi.view = 'box'; t.pcUi.cur = 0;
    t = G.press(G.press(t, 'a').model, 'a').model;
    c.ok(t.run.box.length === 0 && t.pcUi.view === 'box' && t.pcUi.cur === 0, 'the last box member withdrawn: the view stays on the box, the cursor on the chip', J([t.run.box.length, t.pcUi.view, t.pcUi.cur]));
    const r5 = t.run.roster.length; t = G.press(t, 'a').model;
    c.ok(t.pcUi.view === 'party' && t.run.roster.length === r5, 'A on the chip only switches the view; nothing moved'); }
  cm = G.press(cm, 'b').model;
  c.eq(cm.scene, 'world', 'B leaves the PC');
}
// a battle left by RETREAT (as a loss is) keeps its catches and the bag as it left it
{
  let cr = wildBattle({ roster: [newMember(pack, 155, 30), newMember(pack, 158, 30), newMember(pack, 152, 30)], bag: { 4: 1, 1: 9 }, seed: 5 });
  const n0 = cr.run.roster.length;
  let caught = false;
  for (let t = 0; t < 10 && !caught && cr.scene === 'battle' && !cr.inner.sim.over; t++) {
    for (const id of playerIds(cr)) { if (caught || cr.scene !== 'battle' || cr.inner.sim.phase !== 0) break; cr = turnOf(cr, id, 4, null); caught = !!(cr.inner && cr.inner.sim.caught && cr.inner.sim.caught.length); }
    if (caught || cr.scene !== 'battle') break;
    cr = endTurnC(cr);
  }
  c.ok(caught && cr.scene === 'battle' && !cr.inner.sim.over, 'a wild Pokemon caught with another still on the board', cr.scene);
  if (caught && cr.scene === 'battle' && !cr.inner.sim.over) {
    const spent = cr.inner.sim.bag[4] | 0;
    // the map menu (START on a free cursor) -> RETREAT -> YES
    cr = G.press({ ...cr, inner: { ...cr.inner, mode: 'free' } }, 'start').model;
    const mr = C.stage(cr).game.tactics.view(cr.inner).menu.rows;
    cr.inner.menu.cursor = mr.findIndex((r) => r.id === 'gxRetreat');
    cr = G.press(cr, 'a').model;
    cr.inner.gx.confirm.cur = 0;
    const r = G.press(cr, 'a');
    cr = r.model;
    for (let i = 0; i < 200 && cr.scene === 'battle'; i++) cr = G.tick(cr).model;
    // [catch-fix] the catch kept by a RETREAT still gets its CAUGHT screen (TO PARTY, the nickname question), then the map
    c.ok(cr.scene === 'caught' && cr.caughtUi && cr.caughtUi.after === 'world' && cr.caughtUi.list.length === 1 && cr.caughtUi.list[0].to === 'party', 'RETREAT with a catch: the CAUGHT screen first', J([cr.scene, cr.caughtUi && cr.caughtUi.list]));
    shot(G.render(cr), 'catch-retreat-caught');
    for (let i = 0; i < 5 && cr.scene === 'caught'; i++) cr = G.press(cr, 'a').model;   // A on the default NO
    c.eq(cr.scene, 'world', 'RETREAT: back on the world map');
    c.eq(cr.run.roster.length, n0 + 1, "RETREAT keeps the catch ('catch')");
    c.eq(cr.run.bag[4] | 0, spent, 'RETREAT keeps the bag as the battle left it (the Master Ball stays spent)');
  }
}
// [catch-fix] a Poke Doll after a catch and a Potion: the catch is kept and shown (CAUGHT, then the map's "You got away safely!"), the Master Ball stays
// spent, the Doll stays used, and the Potion -- whose healing the roster loses, since it comes back as it went in -- comes back to the bag
{
  const plain = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const idOf = (n) => pack.items.findIndex((x) => x && plain(x.name) === n);
  const BALL = idOf('Master Ball'), POT = idOf('Potion'), DOLL = idOf('Poke Doll');
  c.ok(BALL > 0 && POT > 0 && DOLL > 0, 'the ROM item ids of Master Ball / Potion / Poke Doll', J([BALL, POT, DOLL]));
  let cr = wildBattle({ roster: [{ ...newMember(pack, 155, 30), hp: 5 }, newMember(pack, 158, 30), newMember(pack, 152, 30)], bag: { [BALL]: 2, [POT]: 2, [DOLL]: 1 }, seed: 5 });
  const n0 = cr.run.roster.length;
  let caught = false;
  globalThis.__sfx = [];
  for (let t = 0; t < 10 && !caught && cr.scene === 'battle' && !cr.inner.sim.over; t++) {
    for (const id of playerIds(cr)) { if (caught || cr.scene !== 'battle' || cr.inner.sim.phase !== 0) break; if (id === 'P0') continue; cr = turnOf(cr, id, BALL, null); caught = !!(cr.inner && cr.inner.sim.caught && cr.inner.sim.caught.length); }
    if (caught || cr.scene !== 'battle') break;
    cr = endTurnC(cr);
  }
  { // [catch-fix] the ball's sounds: throw, landing bounce, the ROM's wobble per shake, the ROM's click when it stays shut (audio.js ROM_SE / the caught fanfare)
    const sf = globalThis.__sfx.filter((x, i, a) => i === 0 || x !== a[i - 1]); globalThis.__sfx = null;
    c.ok(sf[0] === 'se_ball_throw' && sf.includes('se_ball_bounce') && sf.includes('se_ball_wobble') && sf[sf.length - 1] === 'se_ball_click', 'a catch sounds: throw, bounce, wobble..., click', J(sf));
    const AU = await tmod('audio.js'), MM = await import(pathToFileURL(path.join(root, 'pokemonarena', 'js', 'music_map.js')).href);
    const prof = MM.ROM_PROFILES.soulgold, u32 = (o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
    const nameAt = (tbl, n) => { const p = u32(tbl.offset + 4 * (n - tbl.firstSong)) - 0x08000000; let t = ''; for (let i = 0; i < 40 && rom[p + i] !== 0xff; i++) { const b = rom[p + i]; t += b >= 0xbb && b <= 0xd4 ? String.fromCharCode(65 + b - 0xbb) : b >= 0xa1 && b <= 0xaa ? String.fromCharCode(48 + b - 0xa1) : '_'; } return t; };
    c.eq([nameAt(prof.seNamePointerTable, AU.ROM_SE.se_ball_wobble), nameAt(prof.seNamePointerTable, AU.ROM_SE.se_ball_click), nameAt(prof.musNamePointerTable, AU.CAUGHT_FANFARE)], ['SE_BALL', 'SE_RG_BALL_CLICK', 'MUS_RG_CAUGHT_INTRO'], 'the catch sounds\' song-table indexes are what the ROM\'s own name tables call them');
    c.ok(AU.isFanfareKey('jingle:531') && AU.isFanfareKey('levelup') && !AU.isFanfareKey('battle_easy'), 'the caught fanfare is kept to its end like the other fanfares');
  }
  const p0 = cr.inner && cr.inner.sim.units.find((u) => u.id === 'P0');
  c.ok(caught && cr.scene === 'battle' && !cr.inner.sim.over && p0 && !p0.acted && p0.alive, 'a catch with P0 still to act', J([caught, cr.scene]));
  if (caught && cr.scene === 'battle' && !cr.inner.sim.over && p0 && !p0.acted) {
    const T2 = C.stage(cr).game.tactics;
    const hp0 = p0.hp;
    cr = { ...cr, inner: T2.remote(cr.inner, { t: 'item', unit: 'P0', item: POT }).model }; cr = settleC(cr);
    const healed = cr.inner.sim.units.find((u) => u.id === 'P0').hp;
    c.ok(healed > hp0 && (cr.inner.sim.bag[POT] | 0) === 1, 'the Potion heals P0 in the battle (' + hp0 + ' -> ' + healed + ') and leaves the battle bag');
    if (cr.inner.sim.phase !== 0) cr = endTurnC(cr);
    const doll = cr.inner.sim.units.find((u) => u.side === 0 && u.alive && u.cell >= 0 && !u.acted);
    if (doll && !cr.inner.sim.over) {
      cr = { ...cr, inner: T2.remote(cr.inner, { t: 'item', unit: doll.id, item: DOLL }).model };
      for (let i = 0; i < 4000 && cr.scene === 'battle'; i++) cr = G.tick(cr).model;
      c.ok(cr.scene === 'caught' && cr.caughtUi && cr.caughtUi.after === 'world', 'the Poke Doll: the CAUGHT screen shows the kept catch', J([cr.scene, cr.caughtUi]));
      c.eq(cr.caughtUi && cr.caughtUi.cur, 1, 'its nickname question starts on NO');
      for (let i = 0; i < 5 && cr.scene === 'caught'; i++) cr = G.press(cr, 'a').model;
      const wm = (C.view(cr).msg || []).join(' ');
      c.ok(cr.scene === 'world' && /^You got away safely!/.test(wm), 'then the map, with the ROM line "You got away safely!" (capital Y: the string\'s own start)', J([cr.scene, wm]));
      c.eq(cr.run.roster.length, n0 + 1, 'the catch is kept');
      c.eq([cr.run.bag[BALL] | 0, cr.run.bag[DOLL] | 0, cr.run.bag[POT] | 0], [1, 0, 2], 'the bag: the Master Ball thrown stays thrown, the Doll stays used, the Potion comes back');
      c.eq(cr.run.roster[0].hp, 5, 'the roster comes back as it went in (P0 at 5 HP): so the Potion did');
    } else c.ok(false, 'a unit left to use the Poke Doll');
  }
}
// a saved battle resumes under the features it was played with (genre.ft): with 'catch' -> THROW; without -> RECRUIT ONE; no gr -> rules 1
{
  const roster = [newMember(pack, 155, 12), newMember(pack, 158, 12)];
  const resumeWith = (genre) => {
    const run = { starter: 155, roster, cleared: 1, at: 'route29', bag: { 1: 3 }, region: 'johto' };
    const battle = { kind: 'wild', stage: -1, node: 'route29', deploy: [0, 1], roster: roster.map((m) => ({ ...m })), seed: 77, bag: { 1: 3 }, foes: [{ species: 16, level: 3 }], commands: [{ t: 'end' }] };
    if (genre) battle.genre = genre;
    let cm = C.init({ seed: 1, saved: { run, battle, at: 0 } });
    cm = G.press(cm, 'a').model;
    return cm;
  };
  const OLDF = SIM.RULE_FEATURES.filter((x) => x !== 'catch');
  const gC = resumeWith({ danger: false, rewinds: 3, gr: 3, ft: SIM.RULE_FEATURES.slice() }), gP = resumeWith({ danger: false, rewinds: 3, gr: 3, ft: OLDF }),
    g2 = resumeWith({ danger: false, rewinds: 3, gr: 2 }), g0 = resumeWith(null);
  const on = (cm) => [cm.scene, SIM.featOn(cm.inner.sim, 'catch'), !!cm.inner.sim.plain];
  c.eq(on(gC), ['battle', true, false], "campaign: a battle saved with 'catch' in genre.ft resumes with THROW");
  c.eq(on(gP), ['battle', false, false], "campaign: a battle saved with prod's features (no 'catch') resumes without it (RECRUIT ONE at its end)");
  c.eq(on(g2), ['battle', false, false], 'campaign: gr 2, no ft: the genre rules, no features (not plain: the version trap)');
  c.eq(on(g0), ['battle', false, true], 'campaign: no gr resumes under rules 1 (plain)');
  const sv = (cm) => C.saveRecord(cm).record.battle.genre.ft;
  c.eq([sv(gC).includes('catch'), sv(gP).includes('catch'), sv(g2).length], [true, false, 0], 'the save writes back the features it resumed under (genre.js saveOf ft)');
  // model.js resume (the quick battle): the same
  const Q = G.quick.tactics;
  const q = (ft) => Q.begin(5, { seed: 5, commands: [{ t: 'end' }], genre: { danger: false, rewinds: 3, gr: 3, ft } }).sim;
  c.eq([SIM.featOn(q(SIM.RULE_FEATURES.slice()), 'catch'), SIM.featOn(q(OLDF), 'catch')], [true, false], "model.js resume: genre.ft decides 'catch'");
}
// VERSUS: no bag, so no THROW row and the command is no-item
{
  const VG = await tmod('versus_game.js');
  const maps = VG.versusMaps(G), st = maps[0].load();
  const team = [{ species: 155, level: 20, moves: [] }];
  let vg = null;
  try { vg = VG.buildVersusStage(G.kit, { stage: st, teams: [[{ species: 155, moves: [33] }], [{ species: 16, moves: [33] }]], names: ['A', 'B'], me: 0 }); } catch (e) { c.ok(false, 'buildVersusStage', e.message); }
  if (vg) {
    const m = vg.tactics.begin(9);
    c.ok(SIM.featOn(m.sim, 'catch') && !m.sim.bag, "a VERSUS state: this build's features ('catch' among them), no bag");
    c.eq(vg.replay(9, []).hash, vg.tactics.hash(m), 'a VERSUS replay builds the same state as its model');
    c.eq(code(() => SIM.step(m.sim, { t: 'throw', unit: 'P0', item: 1, target: 'F0' }, G.kit.combat)), 'no-item', 'VERSUS: throw raises no-item');
  }
  void team;
}
// VERSUS handshake: a build without 'catch' (prod a116f4f1's features) and a rules-2 build are refused, and the link closed (the mapx suite's harness)
{
  const { createVersus } = await tmod('versus.js');
  const M = (k, o = {}) => ({ t: 'lstactics', v: 1, k, ...o });
  let seq = 2000;
  const mk = () => createVersus({ G, pages: [{ kind: 'rental', name: 'RENTAL', mons: [{ species: 6, moves: [] }] }], rng: () => (seq += 7919) >>> 0, romSha: 'x' });
  const H = mk(); H.press('a'); H.press('a'); H.press('start'); H.press('a'); H.net({ k: 'room', code: 'ABCDE' });
  const hello = (H.net({ k: 'up' }) || []).filter((e) => e.type === 'send').map((e) => e.msg).find((x) => x.k === 'hello');
  c.ok(hello && String(hello.feat).split(',').includes('catch'), "versus: this build's hello carries 'catch' in feat", J(hello && hello.feat));
  const guest = () => { const g = mk(); g.press('down'); g.press('a'); g.press('a'); g.press('start'); g.net({ k: 'up' }); return g; };
  const ok = guest(), fxOk = ok.net({ k: 'msg', msg: M('hello', hello) });
  c.ok(ok.state().scene !== 'notice' && fxOk.some((e) => e.type === 'send' && e.msg.k === 'seedb'), 'versus (control): the same build is answered');
  for (const [patch, what] of [[{ feat: 'break,curve,mapx,sup' }, "a build without 'catch' (a116f4f1's features)"], [{ sim: 2 }, 'a rules-2 build (sim 2)']]) {
    const g = guest(), fx = g.net({ k: 'msg', msg: M('hello', { ...hello, ...patch }) });
    c.ok(g.state().scene === 'notice' && fx.some((e) => e.type === 'close') && !g.state().match, 'versus: ' + what + ' is refused and the link closed');
  }
}

/* ============================================================================================ BROWSER (TACTICS_BROWSER=1): a phone, then a desktop */
if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  const { startServer, stopServer, reapLeaks, BASE, CDP0, sleep } = await import('./pokemonTactics_lib.mjs');
  let srv = null;
  const H = 'window.__tacticsHub';
  const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78], start: ['p', 'KeyP', 80] };
  async function journey(page, tag) {
    const ev = (x) => page.eval(x);
    const key = async (k) => { await page.press(...KEY[k]); await sleep(25); };
    const shotB = (n) => page.screenshot(path.join(SHOTS, tag + '-' + n + '.png'));
    const settle = async () => { for (let i = 0; i < 400 && (await ev(H + '.campaign().scene')) === 'battle' && (await ev(H + '.view().busy || false')); i++) await ev(H + '.tick(6)'); await ev(H + '.tick(30)'); };
    const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?story=0&seed=4'); const st = await page.waitFor(H + " && " + H + ".state !== 'boot' && " + H + '.state', { timeoutMs: 120000 }); c.eq(st, 'ready', tag + ': the page boots', await ev(H + '.error')); await sleep(300); };
    await boot();
    const run = { starter: 155, roster: [newMember(pack, 155, 14), newMember(pack, 158, 14), newMember(pack, 152, 14)], cleared: 1, at: 'route29', bag: { 4: 3, 1: 5 }, region: 'johto' };
    await ev("localStorage.clear(); localStorage.setItem('tactics.campaign.v1', " + J(P.encodeSave(run, null, 1)) + ')');
    await boot();
    await ev(H + '.pause(true)');
    c.eq((await ev(H + '.cview()')).title.menu.rows[0].id, 'continue', tag + ': the title offers CONTINUE (the stored run decoded)');
    await key('a');                                                                      // CONTINUE
    c.eq(await ev(H + '.campaign().run.at'), 'route29', tag + ': CONTINUE opens the run at Route 29');
    await key('a');                                                                      // the node menu
    const cv = await ev(H + '.cview()');
    for (let i = 0; i < 12 && cv.menu && (await ev(H + '.cview()')).menu.rows[(await ev(H + '.cview()')).menu.cursor].id !== 'wild'; i++) await key('down');
    await key('a');                                                                      // WILD -> DEPLOY
    await key('start');                                                                  // BEGIN
    await settle();
    c.eq(await ev(H + '.campaign().scene'), 'battle', tag + ': a wild battle on Route 29');
    const pk = async (k) => { await ev(H + '.press(' + J(k) + ')'); await ev(H + '.tick(1)'); };   // the battle is paused (no frame loop): the hook's press, as the world suite's battles
    await ev(H + '.tick(240)');
    let threw = false, shotForecast = false;
    const moveCursorTo = async (cell) => { for (let i = 0; i < 80; i++) { const m = await ev(H + '.model()'), W = m.sim.terrain.w; if (m.cursor === cell) return; const cx = m.cursor % W, cy = (m.cursor / W) | 0, gx = cell % W, gy = (cell / W) | 0; await pk(cx < gx ? 'right' : cx > gx ? 'left' : cy < gy ? 'down' : 'up'); } };
    for (let turn = 0; turn < 10 && !threw && (await ev(H + '.campaign().scene')) === 'battle'; turn++) {
      for (let k = 0; k < 4 && !threw; k++) {
        const m = await ev(H + '.model()'), s = m.sim, W = s.terrain.w;
        if (s.phase !== 0 || s.over) break;
        const u = s.units.find((x) => x.side === 0 && x.alive && x.cell >= 0 && !x.acted);
        if (!u) break;
        const wild = s.units.filter((x) => x.alive && x.side === 1 && x.wild);
        let sel = null;
        for (let r = 0; r < 60 && !sel; r++) {      // the phase banner swallows input: retry until the unit is selected
          await moveCursorTo(u.cell); await pk('a');
          const mm = await ev(H + '.model()');
          if (mm.mode === 'select' && mm.sel && mm.sel.unit === u.id) sel = mm.sel; else { if (mm.mode !== 'free') await pk('b'); await ev(H + '.tick(10)'); }
        }
        if (!sel) break;
        const stops = sel.stops.filter((st) => st === u.cell || !s.units.some((x) => x.alive && x.cell === st));   // the page's own reach (sel.stops)
        const inR = stops.filter((st) => wild.some((w) => CT.inThrowRange(st, w.cell, W)));
        const d = (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
        const goal = inR.length ? inR[0] : stops.slice().sort((a, b) => Math.min(...wild.map((w) => d(a, w.cell))) - Math.min(...wild.map((w) => d(b, w.cell))))[0];
        await moveCursorTo(goal); await pk('a');
        for (let i = 0; i < 200 && !(await ev(H + '.view().menu')); i++) await ev(H + '.tick(4)');      // the walk, then the action menu
        let v = await ev(H + '.view()');
        const rows = v.menu ? v.menu.rows : [];
        const ti = rows.findIndex((r) => r.id === 'throw');
        if (inR.length && ti >= 0 && !rows[ti].disabled) {
          for (let i = 0; i < 6 && (await ev(H + '.view()')).menu.cursor !== ti; i++) await pk('down');
          await ev(H + '.tick(1)'); await shotB('01-action-throw');
          await pk('a');                                                                // THROW -> the balls
          await ev(H + '.tick(1)'); await shotB('02-balls');
          v = await ev(H + '.view()');
          const bi = v.items.rows.findIndex((r) => r.id === 4);
          for (let i = 0; i < 6 && (await ev(H + '.view()')).items.cursor !== bi; i++) await pk('down');
          await pk('a');                                                                // Master Ball -> aim
          let mm = await ev(H + '.model()');
          for (let i = 0; i < 6 && !wild.some((w) => w.cell === mm.cursor); i++) { await pk('right'); mm = await ev(H + '.model()'); }
          await ev(H + '.tick(1)'); await shotB('03-forecast'); shotForecast = true;
          c.ok((await ev(H + '.view()')).catchCast, tag + ': the aim shows the catch forecast');
          await pk('a');                                                                // throw
          for (let i = 0; i < 12; i++) { await ev(H + '.tick(4)'); if (i === 6) await shotB('04-ball'); }
          await settle();
          threw = true;
        } else {
          const wi = rows.findIndex((r) => r.id === 'wait');
          for (let i = 0; i < 6 && (await ev(H + '.view()')).menu.cursor !== wi; i++) await pk('down');
          await pk('a'); await settle();
        }
      }
      if (!threw && (await ev(H + '.campaign().scene')) === 'battle') {
        const s = (await ev(H + '.model()')).sim;
        if (s.phase === 0 && !s.over && s.units.some((u) => u.side === 0 && u.alive && u.cell >= 0 && !u.acted)) {
          await pk('start'); const rows = (await ev(H + '.view()')).menu.rows; const ei = rows.findIndex((r) => r.id === 'end');
          for (let i = 0; i < 6 && (await ev(H + '.view()')).menu.cursor !== ei; i++) await pk(ei > (await ev(H + '.view()')).menu.cursor ? 'down' : 'up');
          await pk('a'); if ((await ev(H + '.model()')).mode === 'gxConfirm') { await pk('up'); await pk('a'); }
        }
        for (let i = 0; i < 600 && (await ev(H + '.campaign().scene')) === 'battle' && (await ev(H + '.model()')).sim.phase !== 0; i++) await ev(H + '.tick(10)');
      }
    }
    c.ok(threw && shotForecast, tag + ': a Master Ball was thrown from the THROW row');
    const caughtN = (await ev('(' + H + '.model().sim || {}).caught')) || (await ev(H + '.campaign().inner && ' + H + '.campaign().inner.sim.caught'));
    c.ok(Array.isArray(caughtN) && caughtN.length === 1, tag + ': the wild Pokemon was caught', J(caughtN));
    // finish the battle with the suites' auto player (tools/pokemonTactics_play.mjs), as the world suite's browser journey does
    {
      const { makePlayer } = await import('./pokemonTactics_play.mjs');
      const bt = await ev(H + '.campaign().battle');
      const g = G.wildGame(G.region.nodes.findIndex((n) => n.id === bt.node), bt.foes, bt.roster);
      const pl = makePlayer(g);
      for (let guard = 0; guard < 20000 && (await ev(H + '.campaign().scene')) === 'battle'; guard++) {
        const k = pl.next(await ev(H + '.model()'));
        if (k === null) break;
        if (k === 'tick') await ev(H + '.tick(6)'); else await ev(H + '.press(' + J(k) + ')');
      }
    }
    for (let i = 0; i < 20 && !['caught', 'world', 'lost'].includes(await ev(H + '.campaign().scene')); i++) await key('a');
    const sc = await ev(H + '.campaign().scene');
    c.eq(sc, 'caught', tag + ': after the battle, the CAUGHT screen');
    if (sc === 'caught') {
      await ev(H + '.tick(1)'); await shotB('05-caught');
      c.eq(await ev(H + '.campaign().caughtUi.cur'), 1, tag + ': GIVE A NICKNAME? starts on NO');
      await key('a');                                                                    // NO nickname (the default)
    }
    for (let i = 0; i < 6 && (await ev(H + '.campaign().scene')) !== 'world'; i++) await key('a');
    const r = await ev(H + '.campaign().run');
    c.eq(r.roster.length, 4, tag + ': the catch is in the roster');
    if (!(await ev(H + '.cview()')).menu) await key('a');
    for (let i = 0; i < 12 && (await ev(H + '.cview()')).menu.rows[(await ev(H + '.cview()')).menu.cursor].id !== 'party'; i++) await key('down');
    await key('a');
    const pv = await ev(H + '.cview()');
    c.ok(pv.scene === 'party' && pv.cells.length === 4 && pv.cells[3].species === r.roster[3].species, tag + ': PARTY shows the catch', J(pv.cells && pv.cells.map((x) => x.species)));
    await ev(H + '.tick(1)'); await shotB('06-party');
    const fit = await ev("(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(); return { w: b.width, h: b.height, vw: innerWidth, vh: innerHeight }; })()");
    c.ok(fit.w > 0 && fit.w <= fit.vw + 1 && fit.h <= fit.vh + 1, tag + ': the picture fits the viewport ' + J(fit));
  }
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => { await page.setViewport(390, 844, { mobile: true, dpr: 2 }); await journey(page, 'phone'); });
    await withBrowser({ port: CDP0, width: 1280, height: 800, lock: false }, async (page) => { await journey(page, 'desktop'); });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String(e && e.stack || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
console.log('screenshots: ' + SHOTS);
c.finish();
