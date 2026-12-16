// tools/pokemonTactics_charge_test.mjs -- FFT CHARGE TIME + FE RESCUE (rule features 'charge' and 'rescue'; RULES.md "Charge time and rescue").
//   1. THE ROM'S MOVES: which moves charge, put the user in the air / underground / underwater, or recharge, and which moves still reach a
//      semi-invulnerable Pokemon and for how much: the SoulGold hack's own records (effect ids, the move flags byte), and Ultra Violet's own FireRed
//      effect ids under the decomp's battle scripts (charge.js cites pret/pokefirered file:line). Both ROMs are read at run time.
//   2. THE EXACT RULES on the real ROM combat: the declare (PP now, no draw), semi-invulnerable misses (no draw) and x2 hits, no counter from a
//      charging unit, the release at the unit's next phase on whoever stands in the area, a target that walked out, a charge lost to sleep, Skull
//      Bash's +1 Defense, Hyper Beam's recharge turn; RESCUE / DROP by ROM weight, the carrier's halved HIT and Speed, a carried unit that cannot
//      act, the carrier falling; a battle without the features plays as before; replays are deterministic.
//   3. THE AI: no attack wasted on a target out of reach, it steps out of a telegraphed area, it declares charges.
//   4. HOW IT IS SHOWN (Node render, the same model.js / screen.js the page runs): the charge line, the telegraph, the strip, the forecast's reach
//      line, the danger zone, RESCUE / DROP; screenshots for a person to look at (TACTICS_OUT/charge or CHARGE_SHOTS), goldens in genre.golden.json.
//   5. (TACTICS_BROWSER=1) the phone journey: 390x844, real taps: RESCUE, DROP, a charge declared and released.
//
//   node tools/pokemonTactics_charge_test.mjs [--update]
//   TACTICS_PORT=21080 TACTICS_CDP=21580 TACTICS_BROWSER=1 node tools/pokemonTactics_charge_test.mjs
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: move ids and effect ids are the decomp's constants (rules); weights, names, damage come from the ROMs.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, root, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { G, pack, settle, campaignStage, frameHash, goldens } from './pokemonTactics_genre_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics charge + rescue');
const gold = goldens(process.argv.includes('--update'));
const S = await tmod('sim.js');
const CH = await tmod('charge.js');
const RX = await tmod('rescue.js');
const U = await tmod('units.js');
const F = await tmod('rom_frlg.js');
const { createFoeAi, chargeThreat } = await tmod('foe_ai.js');
const { speedOf } = await tmod('initiative.js');
const { ST } = await tmod('status.js');
const { word } = await tmod('words.js');
const { EFFECTS } = await import('../pokemonarena/js/engine_data.js');
const clone = (v) => JSON.parse(JSON.stringify(v));
const SHOTS = process.env.CHARGE_SHOTS || path.join(process.env.TACTICS_OUT || path.join(root, '..', 'tactics-out'), 'charge');
fs.mkdirSync(SHOTS, { recursive: true });
/** A crop of a frame, scaled k times, for a person to look at a small mark (the strip's underline). */
const zoomShot = (fr, name, x0, y0, w, h, k) => { const o = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) o.set(fr.rgba.subarray(((y0 + y) * 240 + x0) * 4, ((y0 + y) * 240 + x0 + w) * 4), y * w * 4); writePNG(path.join(SHOTS, name + '.png'), w * k, h * k, scaleRGBA(w, h, o, k).rgba); };
const shot = (game, v, name) => { const fr = game.screen.render(v); writePNG(path.join(SHOTS, name + '.png'), 480, 320, scaleRGBA(240, 160, fr.rgba, 2).rgba); return fr; };

/* ================================================================================================ 1. the ROM's moves */
const M = CH.MOVE;
{
  // SoulGold: the two-turn kinds are the ROM's effect ids (engine_data.js EFFECTS), the recharge an ADDITIONAL kind
  const kinds = [13, 76, 143, 130, 19, 340, 91, 291].map((id) => EFFECTS[pack.moves[id].effect].kind);
  c.eq(kinds, ['twoturn', 'solarbeam', 'twoturn', 'twoturn', 'semiinvuln', 'semiinvuln', 'semiinvuln', 'semiinvuln'], 'SoulGold: Razor Wind, Solar Beam, Sky Attack, Skull Bash, Fly, Bounce, Dig, Dive are its two-turn effect ids');
  c.eq([13, 76, 143, 130, 19, 340, 91, 291, 63, 33].map((id) => CH.chargeSpec(pack, id)),
    [{ chg: 'charge' }, { chg: 'charge' }, { chg: 'charge' }, { chg: 'charge', cself: { def: 1 } }, { chg: 'air' }, { chg: 'air' }, { chg: 'ground' }, { chg: 'water' }, { rch: 1 }, null],
    'chargeSpec (SoulGold): charge / air / ground / water, Skull Bash +1 Def on the charging turn, Hyper Beam recharges, Tackle is a plain move');
  c.eq([16, 239, 87, 327, 89, 222, 90, 57, 250, 33, 76].map((id) => [CH.reachMult(pack, id, 'air'), CH.reachMult(pack, id, 'ground'), CH.reachMult(pack, id, 'water')]),
    [[2, 0, 0], [2, 0, 0], [1, 0, 0], [1, 0, 0], [0, 2, 0], [0, 2, 0], [0, 1, 0], [0, 0, 2], [0, 0, 2], [0, 0, 0], [0, 0, 0]],
    'reachMult (SoulGold, its flags byte + doubling): Gust/Twister x2 and Thunder/Sky Uppercut x1 in the air; Earthquake/Magnitude x2 and (this hack) Fissure x1 underground; Surf/Whirlpool x2 underwater; Tackle/Solar Beam none');
  const gen3 = (k) => CH.reachList(pack, k).filter(([id]) => id <= 354);
  c.eq([gen3('air'), gen3('ground'), gen3('water')], [[[16, 2], [87, 1], [239, 2], [327, 1]], [[89, 2], [90, 1], [222, 2]], [[57, 2], [250, 2]]],
    'SoulGold: the Generation III moves that reach each state are exactly the decomp\'s list, plus Fissure underground (the hack\'s engine)');
  c.eq(['Gust', 'Twister', 'Thunder', 'Sky Uppercut', 'Earthquake', 'Magnitude', 'Surf', 'Whirlpool', 'Fly', 'Dig', 'Dive', 'Bounce'].map((n) => pack.moves.findIndex((mv) => mv && mv.name === n)),
    [16, 239, 87, 327, 89, 222, 57, 250, M.FLY, M.DIG, M.DIVE, M.BOUNCE], 'the decomp move ids name those moves in the ROM (moves.h ids = SoulGold\'s)');
}
// Ultra Violet: its OWN FireRed effect ids (rom_frlg.js effect3), read by the decomp's rules
const UV_PATH = process.env.TACTICS_UV || path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
const uvOk = fs.existsSync(UV_PATH);
c.ok(uvOk, 'the Ultra Violet ROM is here (' + UV_PATH + ')');
let uvPack = null;
if (uvOk) {
  const b = fs.readFileSync(UV_PATH), uv = new Uint8Array(b.buffer, b.byteOffset, b.length);
  uvPack = F.loadFrlgPack(uv, pack);
  const E = CH.EFFECT3;
  c.eq([16, 239, 87, 327, 89, 222, 90, 57, 250, 13, 143, 130, 76, 19, 91, 291, 340, 63].map((id) => uvPack.moves[id].effect3),
    [E.GUST, E.TWISTER, E.THUNDER, E.SKY_UPPERCUT, E.EARTHQUAKE, E.MAGNITUDE, 38, E.HIT, E.TRAP, E.RAZOR_WIND, E.SKY_ATTACK, E.SKULL_BASH, E.SOLAR_BEAM, E.SEMI_INVULNERABLE, E.SEMI_INVULNERABLE, E.SEMI_INVULNERABLE, E.SEMI_INVULNERABLE, E.RECHARGE],
    'Ultra Violet\'s own effect bytes are the decomp\'s effect ids (Fissure 38 = EFFECT_OHKO)');
  const uvOnly = (k) => CH.reachList(uvPack, k).filter(([id]) => uvPack.moves[id].rom === 'uv');   // (its own moves 1-354; above them the pack keeps SoulGold's records)
  c.eq([uvOnly('air'), uvOnly('ground'), uvOnly('water')], [[[16, 2], [87, 1], [239, 2], [327, 1]], [[89, 2], [222, 2]], [[57, 2], [250, 2]]],
    'Ultra Violet (FireRed engine, decomp battle_scripts_1.s): air Gust x2, Thunder x1, Twister x2, Sky Uppercut x1; underground Earthquake/Magnitude x2 (Fissure FAILS, battle_script_commands.c:1024); underwater Surf/Whirlpool x2');
  c.eq([13, 76, 143, 130, 19, 340, 91, 291, 63].map((id) => CH.chargeSpec(uvPack, id)), [13, 76, 143, 130, 19, 340, 91, 291, 63].map((id) => CH.chargeSpec(pack, id)),
    'Ultra Violet: the same two-turn / recharge moves, from its own effect bytes');
  const both = [1, 4, 6, 25, 143, 150].map((dex) => { const a = uvPack.species.find((s) => s && s.natDex === dex), sg = pack.species.find((s) => s && s.natDex === dex); return [a ? a.weight : -1, sg ? sg.weight : -2]; });
  c.ok(both.every(([a, b]) => a > 0 && a === b), 'Ultra Violet\'s Pokedex weights (gPokedexEntries) equal SoulGold\'s for the same Pokemon (two ROMs, two decoders)', J(both));
}

/* ================================================================================================ 2. the exact rules */
// a Totodile run at Cherrygrove with Diglett (Dig), Marill (Bounce) and Noctowl (Sky Attack): real units, the real combat
let cc = campaignStage('cherrygrove', { species: [158, 50, 183, 164], levels: [10, 32, 15, 10], seed: 2 });
const game = G.C.stage(cc).game, combat = game.combat, T = game.tactics, W = game.stage.raw.w;
cc = { ...cc, inner: settle(T, cc.inner) };
const s0 = cc.inner.sim;
const byS = (s, sp, side = 0) => s.units.find((u) => u.side === side && u.species === sp);
const dig = byS(s0, 50), mar = byS(s0, 183), noc = byS(s0, 164), cyn = byS(s0, 158), foe = s0.units.find((u) => u.side === 1);
const kOf = (u, id) => u.moves.findIndex((mv) => mv.id === id);
c.ok(S.featOn(s0, 'charge') && S.featOn(s0, 'rescue'), 'a new campaign battle plays charge and rescue (state.feat ' + J(s0.feat) + ')');
c.eq([dig.moves[kOf(dig, 91)].kind, dig.moves[kOf(dig, 91)].chg, mar.moves[kOf(mar, 340)].chg, noc.moves[kOf(noc, 143)].chg], ['damage', 'ground', 'air', 'charge'], 'Dig, Bounce and Sky Attack play (they were greyed before the feature)');
const free = (s, x) => x >= 0 && x < s.terrain.cls.length && ['ground', 'grass', 'sand'].includes(s.terrain.cls[x]) && !s.units.some((u) => u.alive && u.cell === x);
const around = (s, cell) => [cell - 1, cell + 1, cell - W, cell + W].filter((x) => free(s, x));
/** A test state: the foe gets a test-only 400 HP (never knocked out), units placed as asked (id -> cell), every unit fresh. */
function arrange(s, place, extra = null) {
  const t = clone(s);
  for (const u of t.units) { if (u.side === 1 && u.id === foe.id) { u.maxHp = 400; u.hp = 400; } u.moved = false; u.acted = false; }
  for (const [id, cell] of Object.entries(place)) { const u = t.units.find((x) => x.id === id); u.cell = cell; u.elev = t.terrain.e[cell]; }
  if (extra) extra(t);
  return t;
}
const spot = around(s0, foe.cell);
c.ok(spot.length >= 2, 'two free cells beside the rival\'s Pokemon', J(spot));
// the old rules: a state without the features keeps Dig greyed, and a battle that never declares a charge hashes as before
{
  const g0 = clone(game.env.units);
  const sOld = S.createState({ seed: 7, raw: game.stage.raw, anchors: game.stage.anchors, units: g0, feat: ['break', 'curve', 'mapx', 'sup'] }, combat);
  const sOld2 = S.createState({ seed: 7, raw: game.stage.raw, anchors: game.stage.anchors, units: g0, feat: ['break', 'curve', 'mapx', 'sup'] });
  c.eq(S.hash(sOld), S.hash(sOld2), 'without the feature, createState with the ROM combat = without it (no move changed: an old save hashes as before)');
  c.eq(byS(sOld, 50).moves[kOf(dig, 91)].kind, 'off', 'without the feature, Dig is greyed as before');
  let e = null; try { S.step(arrange(sOld, {}), { t: 'rescue', unit: byS(sOld, 164).id, to: byS(sOld, 158).cell }, combat); } catch (x) { e = x; }
  c.eq(e && e.code, 'bad-command', 'without the feature, RESCUE is not a command (bad-command)');
}
// DECLARE: Dig at the foe beside it
{
  const st = arrange(s0, { [dig.id]: spot[0] });
  const k = kOf(dig, 91), pp0 = st.units.find((u) => u.id === dig.id).moves[k].pp, rng0 = st.rng;
  const r = S.step(st, { t: 'fight', unit: dig.id, move: k, target: foe.cell }, combat);
  const d = r.state.units.find((u) => u.id === dig.id);
  c.eq(r.events.map((x) => x.t), ['charge'], 'Dig declared: one charge event (no hit, no counter)');
  c.eq([d.chg, d.sinv, d.acted, d.moves[k].pp, r.state.rng === rng0], [{ k, id: 91, cell: foe.cell }, 'ground', true, pp0 - 1, true], 'the charge: aim kept, underground, the turn spent, PP spent NOW (the ROM\'s first turn), no random draw');
  // the foe's turn: Tackle cannot reach underground (no draw); Dig's user does not counter
  const fp = clone(r.state); fp.phase = 1; for (const u of fp.units) if (u.side === 1) { u.acted = false; u.moved = false; }
  const fo = fp.units.find((u) => u.id === foe.id), fk = fo.moves.findIndex((mv) => mv.kind === 'damage' && mv.target === 1);
  if (fk >= 0) {
    const r2 = S.step(fp, { t: 'fight', unit: foe.id, move: fk, target: spot[0] }, combat);
    const h = r2.events.find((x) => x.t === 'hit');
    c.eq([h.hit, h.avoid, h.damage, h.roll, r2.events.filter((x) => x.t === 'hit' && x.counter).length], [false, 'ground', 0, -1, 0], 'the foe\'s ' + pack.moves[fo.moves[fk].id].name + ' on the dug-in Diglett: AVOIDED (the ROM\'s check), no counter');
    const avoided = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].every((seed) => { const t = clone(fp); t.rng = seed; return S.step(t, { t: 'fight', unit: foe.id, move: fk, target: spot[0] }, combat).events.find((x) => x.t === 'hit').avoid === 'ground'; });
    c.ok(avoided, 'avoided whatever the random state (no chance involved, as in the ROM)');
    const f2 = combat.forecast(fo, r.state.units.find((u) => u.id === dig.id), fo.moves[fk].id, r.state);
    c.eq([f2.hitPct, f2.max, f2.sinv], [0, 0, { kind: 'ground', mult: 0 }], 'its forecast: HIT 0, DMG 0 (out of reach)');
  }
  // the release: end the foe phase -> the player phase opens with Dig striking the foe still standing there
  const ep = clone(r.state); for (const u of ep.units) if (u.side === 0) u.acted = true;
  let x = S.step(ep, { t: 'end' }, combat);
  let guard = 0;
  while (x.state.phase !== 0 && !x.state.over && guard++ < 4) x = S.step(x.state, { t: 'end' }, combat);
  const ev = x.events, rel = ev.find((y) => y.t === 'release');
  const d2 = x.state.units.find((u) => u.id === dig.id), hit = ev.find((y) => y.t === 'hit' && y.unit === dig.id);
  c.ok(!!rel && rel.cell === foe.cell && !rel.none, 'the player phase opens with the release on the aimed cell', J(rel));
  c.ok(!!hit && hit.target === foe.id, 'Dig strikes the foe still in the area', J(hit));
  c.eq([d2.chg, d2.sinv, d2.acted, d2.moved], [undefined, undefined, true, true], 'after the release: back above ground, and that was its turn');
  c.eq(d2.moves[k].pp, pp0 - 1, 'the release spends no PP (HITMARKER_NO_PPDEDUCT)');
  // the target walked out: the release hits nothing
  const away = clone(r.state); const fa = away.units.find((u) => u.id === foe.id); const out = around(away, foe.cell).find((cc2) => cc2 !== spot[0]) ?? -1;
  if (out >= 0) {
    fa.cell = out; for (const u of away.units) if (u.side === 0) u.acted = true;
    let y = S.step(away, { t: 'end' }, combat); for (let i = 0; i < 4 && y.state.phase !== 0; i++) y = S.step(y.state, { t: 'end' }, combat);
    const rl = y.events.find((z) => z.t === 'release');
    c.eq([rl && rl.none, y.events.filter((z) => z.t === 'hit' && z.unit === dig.id).length], [true, 0], 'a target that walked out of the area: the release hits nothing (FFT\'s panel target)');
  }
  // asleep when it should strike: the charge is lost
  const sl = clone(r.state); const ds = sl.units.find((u) => u.id === dig.id); ds.st = ST.SLP; ds.sc = 2; for (const u of sl.units) if (u.side === 0) u.acted = true;
  let z = S.step(sl, { t: 'end' }, combat); for (let i = 0; i < 4 && z.state.phase !== 0; i++) z = S.step(z.state, { t: 'end' }, combat);
  c.eq([z.events.some((e2) => e2.t === 'cant' && e2.unit === dig.id), z.events.some((e2) => e2.t === 'chargeLost' && e2.unit === dig.id), z.events.some((e2) => e2.t === 'release'), z.state.units.find((u) => u.id === dig.id).sinv],
    [true, true, false, undefined], 'asleep when it should strike: "fast asleep", the charge is LOST (the ROM\'s attackcanceler), back above ground');
}
// x2 / x1 / miss on a semi-invulnerable target, with the SAME draws: damage(sinv) = factor x damage(plain)
{
  const st = arrange(s0, { [mar.id]: spot[0] });
  const fo = st.units.find((u) => u.id === foe.id), ma = st.units.find((u) => u.id === mar.id);
  const plain = combat.forecast(fo, ma, 16, st);
  const air = clone(st); const ma2 = air.units.find((u) => u.id === mar.id); ma2.sinv = 'air'; ma2.chg = { k: kOf(mar, 340), id: 340, cell: foe.cell };
  const fg = combat.forecast(fo, ma2, 16, air), ft = combat.forecast(fo, ma2, 87, air), fk = combat.forecast(fo, ma2, 33, air);
  c.eq([fg.min, fg.max, fg.sinv], [plain.min * 2, plain.max * 2, { kind: 'air', mult: 2 }], 'forecast: Gust on a Pokemon in the air is x2 (' + plain.min + '-' + plain.max + ' -> ' + fg.min + '-' + fg.max + ')');
  c.eq([ft.sinv.mult, fk.hitPct, fk.sinv.mult], [1, 0, 0], 'forecast: Thunder x1, Tackle out of reach (HIT 0)');
  // resolve through the sim on equal draws: the foe given Gust (test-only move swap) on its phase
  const gk = 0;
  const mk = (s) => { const t = clone(s); t.phase = 1; for (const u of t.units) if (u.side === 1) { u.acted = false; u.moved = false; } const f = t.units.find((u) => u.id === foe.id); f.moves[gk] = U.moveMeta(pack, 16); f.cell = foe.cell; return t; };
  let same = 0, n = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const a = mk(st), b = mk(air); a.rng = seed; b.rng = seed;
    const ha = S.step(a, { t: 'fight', unit: foe.id, move: gk, target: spot[0] }, combat).events.find((e) => e.t === 'hit' && !e.counter);
    const hb = S.step(b, { t: 'fight', unit: foe.id, move: gk, target: spot[0] }, combat).events.find((e) => e.t === 'hit' && !e.counter);
    if (!ha.hit) continue;
    n++; if (hb.hit && (hb.damage === Math.min(ha.damage * 2, ma.hp) || (ha.damage * 2 >= ma.hp && hb.damage === ma.hp))) same++;
  }
  c.ok(n > 0 && same === n, 'Gust on the airborne Marill deals exactly twice the damage of the same draws on the ground (' + same + '/' + n + ' seeds)');
}
// Skull Bash: +1 Defense on the charging turn (a test-only move swap: the ROM move's own meta under the feature)
{
  const st = arrange(s0, { [cyn.id]: spot[0] }, (t) => { const u = t.units.find((x) => x.id === cyn.id); u.moves[0] = { ...combat.chargeMeta(130) }; });
  const r = S.step(st, { t: 'fight', unit: cyn.id, move: 0, target: foe.cell }, combat);
  c.eq(r.events.map((e) => e.t + (e.stat ? ':' + e.stat + e.delta : '')), ['charge', 'stat:def1'], 'Skull Bash: the charge and +1 Defense on the first turn (battle_scripts_1.s BattleScript_EffectSkullBash)');
}
// Hyper Beam: a hit -> the next turn is spent recharging
{
  const st = arrange(s0, { [cyn.id]: spot[0] }, (t) => { const u = t.units.find((x) => x.id === cyn.id); u.moves[0] = { ...combat.chargeMeta(63) }; });
  let hitSeed = -1, r = null;
  for (let seed = 1; seed <= 40 && hitSeed < 0; seed++) { const t = clone(st); t.rng = seed; const x = S.step(t, { t: 'fight', unit: cyn.id, move: 0, target: foe.cell }, combat); if (x.events.some((e) => e.t === 'hit' && e.unit === cyn.id && e.hit)) { hitSeed = seed; r = x; } }
  c.ok(!!r && r.state.units.find((u) => u.id === cyn.id).rch === 1, 'Hyper Beam that hit: must recharge');
  if (r) {
    const t = clone(r.state); for (const u of t.units) if (u.side === 0) u.acted = true;
    let x = S.step(t, { t: 'end' }, combat); for (let i = 0; i < 4 && x.state.phase !== 0; i++) x = S.step(x.state, { t: 'end' }, combat);
    const cu = x.state.units.find((u) => u.id === cyn.id);
    c.eq([x.events.some((e) => e.t === 'recharge' && e.unit === cyn.id), cu.acted, cu.rch], [true, true, undefined], 'its next phase opens with "must recharge!": the turn is spent');
  }
  let missSeed = -1;
  for (let seed = 1; seed <= 200 && missSeed < 0; seed++) { const t = clone(st); t.rng = seed; const x = S.step(t, { t: 'fight', unit: cyn.id, move: 0, target: foe.cell }, combat); if (x.events.some((e) => e.t === 'hit' && e.unit === cyn.id && !e.hit) && !x.state.units.find((u) => u.id === cyn.id).rch) missSeed = seed; }
  c.ok(missSeed > 0, 'a Hyper Beam that missed does not recharge (the ROM sets the recharge with the hit), seed ' + missSeed);
}
// a charging unit (not semi-invulnerable: Sky Attack) is hit normally and does not counter
{
  const st = arrange(s0, { [noc.id]: spot[0] });
  const r = S.step(st, { t: 'fight', unit: noc.id, move: kOf(noc, 143), target: foe.cell }, combat);
  const fp = clone(r.state); fp.phase = 1; for (const u of fp.units) if (u.side === 1) { u.acted = false; u.moved = false; }
  const fo = fp.units.find((u) => u.id === foe.id), fk = fo.moves.findIndex((mv) => mv.kind === 'damage' && mv.target === 1);
  let hits = 0, counters = 0;
  for (let seed = 1; seed <= 20; seed++) { const t = clone(fp); t.rng = seed; const ev = S.step(t, { t: 'fight', unit: foe.id, move: fk, target: spot[0] }, combat).events; hits += ev.filter((e) => e.t === 'hit' && !e.counter && e.hit).length; counters += ev.filter((e) => e.t === 'hit' && e.counter).length; }
  c.ok(hits > 0 && counters === 0, 'a unit charging Sky Attack is hit as usual and never counters (' + hits + ' hits, ' + counters + ' counters)');
}
// RESCUE / DROP
{
  c.ok(combat.weightOf(164) > combat.weightOf(158) && combat.weightOf(158) > combat.weightOf(50), 'ROM weights: Noctowl ' + combat.weightOf(164) + ' > Totodile ' + combat.weightOf(158) + ' > Diglett ' + combat.weightOf(50) + ' (hectograms)');
  const a = around(s0, foe.cell)[0];
  const two = [a - 1, a + 1, a - W, a + W].find((x) => free(s0, x) && x !== foe.cell);
  const st = arrange(s0, { [noc.id]: a, [cyn.id]: two, [dig.id]: around(s0, two).find((x) => x !== a && x !== foe.cell) ?? two });
  c.eq(RX.rescueTargets(st, noc.id, combat.weightOf).includes(cyn.id), true, 'Noctowl can RESCUE the adjacent, lighter Totodile');
  c.eq(RX.rescueTargets(st, cyn.id, combat.weightOf).includes(noc.id), false, 'Totodile cannot carry the heavier Noctowl');
  const spe0 = speedOf(st.units.find((u) => u.id === noc.id)), hit0 = combat.forecast(st.units.find((u) => u.id === noc.id), st.units.find((u) => u.id === foe.id), noc.moves[0].id, st).hitPct;
  const r = S.step(st, { t: 'rescue', unit: noc.id, to: two }, combat);
  const n2 = r.state.units.find((u) => u.id === noc.id), c2 = r.state.units.find((u) => u.id === cyn.id);
  c.eq([r.events.map((e) => e.t), n2.held, c2.by, c2.cell, n2.acted, c2.acted], [['rescue'], cyn.id, noc.id, -1, true, true], 'RESCUE: the ally is lifted off the map, the carrier\'s turn is spent, the carried one waits');
  c.eq(speedOf(n2), Math.floor(spe0 / 2), 'the carrier\'s Speed is halved (' + spe0 + ' -> ' + speedOf(n2) + ')');
  const hit1 = combat.forecast(n2, r.state.units.find((u) => u.id === foe.id), noc.moves[0].id, r.state).hitPct;
  c.eq(hit1, Math.max(1, Math.floor(hit0 / 2)), 'the carrier\'s HIT is halved (' + hit0 + ' -> ' + hit1 + ')');
  // the foe cannot target the carried unit (it is not on the map); the next player phase: the carried unit still cannot act, the carrier can DROP
  const t1 = clone(r.state); for (const u of t1.units) if (u.side === 0 && u.id !== cyn.id) u.acted = true;
  let x = S.step(t1, { t: 'end' }, combat); for (let i = 0; i < 4 && x.state.phase !== 0; i++) x = S.step(x.state, { t: 'end' }, combat);
  let e = null; try { S.step(x.state, { t: 'wait', unit: cyn.id }, combat); } catch (y) { e = y; }
  c.eq(e && e.code, 'carried', 'a carried unit cannot act (SimError carried)');
  const n3 = x.state.units.find((u) => u.id === noc.id);
  if (n3.alive) {
    const cells = RX.dropCells(x.state, noc.id);
    c.ok(cells.length > 0, 'DROP: free cells beside the carrier', J(cells));
    const occupied = [n3.cell - 1, n3.cell + 1, n3.cell - W, n3.cell + W].find((q) => x.state.units.some((u) => u.alive && u.cell === q));
    if (occupied !== undefined) { let e2 = null; try { S.step(x.state, { t: 'drop', unit: noc.id, to: occupied }, combat); } catch (y) { e2 = y; } c.eq(e2 && e2.code, 'bad-target', 'DROP onto an occupied cell is refused'); }
    const d = S.step(x.state, { t: 'drop', unit: noc.id, to: cells[0] }, combat);
    const c3 = d.state.units.find((u) => u.id === cyn.id), n4 = d.state.units.find((u) => u.id === noc.id);
    c.eq([d.events.map((q) => q.t), c3.cell, c3.by, n4.held, c3.acted, n4.acted], [['unload'], cells[0], undefined, undefined, true, true], 'DROP: set down beside the carrier, counted as having acted this turn (Fire Emblem)');
    const t2 = clone(d.state); for (const u of t2.units) if (u.side === 0) u.acted = true;
    let y = S.step(t2, { t: 'end' }, combat); for (let i = 0; i < 4 && y.state.phase !== 0; i++) y = S.step(y.state, { t: 'end' }, combat);
    const c4 = y.state.units.find((u) => u.id === cyn.id);
    c.eq([c4.acted, speedOf(y.state.units.find((u) => u.id === noc.id))], [!c4.alive, spe0], 'the next turn the dropped unit acts again, and the carrier\'s Speed is whole again');
  }
  // the carrier falls: the carried unit is set down where it fell
  const fall = clone(r.state); const nf = fall.units.find((u) => u.id === noc.id); nf.hp = 1; fall.phase = 1; for (const u of fall.units) if (u.side === 1) { u.acted = false; u.moved = false; }
  const fo = fall.units.find((u) => u.id === foe.id), fk = fo.moves.findIndex((mv) => mv.kind === 'damage' && mv.target === 1);
  let fell = null;
  for (let seed = 1; seed <= 40 && !fell; seed++) { const t = clone(fall); t.rng = seed; const q = S.step(t, { t: 'fight', unit: foe.id, move: fk, target: a }, combat); if (q.events.some((z) => z.t === 'faint' && z.unit === noc.id)) fell = q; }
  if (fell) {
    const cz = fell.state.units.find((u) => u.id === cyn.id), un = fell.events.find((z) => z.t === 'unload');
    c.eq([cz.cell, cz.by, un && un.fell], [a, undefined, true], 'the carrier fainted: the carried unit is set down where it fell (Fire Emblem)');
  } else c.ok(false, 'the carrier fell to the foe within 40 seeds');
  // [review fixes] a carrier that faints any other way (poison here: status.js faintIf) sets its unit down too -- else the unit stayed carried by a
  // fainted carrier for ever, and a side whose last unit it was never lost (enemy phases looped)
  {
    const pz = clone(r.state); const np = pz.units.find((u) => u.id === noc.id); np.st = ST.PSN; np.hp = 1;
    for (const u of pz.units) if (u.side === 0) u.acted = true;
    let q = S.step(pz, { t: 'end' }, combat); const ev = [...q.events];
    for (let i = 0; i < 6 && q.state.phase !== 0 && !q.state.over; i++) { q = S.step(q.state, { t: 'end' }, combat); ev.push(...q.events); }
    const cp = q.state.units.find((u) => u.id === cyn.id), np2 = q.state.units.find((u) => u.id === noc.id), un = ev.find((z) => z.t === 'unload');
    c.eq([np2.alive, np2.held, cp.alive, cp.cell, cp.by, un && un.fell, J(q.state).includes('fellAt')], [false, undefined, true, a, undefined, true, false],
      'POISON faints the carrier: the carried unit is set down where it fell, nothing left carried, no fellAt left in the state');
    // with every other unit of the side down, the battle goes on to the player (it used to loop enemy phases for ever)
    const lone = clone(pz); for (const u of lone.units) if (u.side === 0 && u.id !== noc.id && u.id !== cyn.id) { u.alive = false; u.hp = 0; u.cell = -1; }
    let z = S.step(lone, { t: 'end' }, combat); for (let i = 0; i < 6 && z.state.phase !== 0 && !z.state.over; i++) z = S.step(z.state, { t: 'end' }, combat);
    const cz = z.state.units.find((u) => u.id === cyn.id);
    if (!z.state.over) { z = S.step(z.state, { t: 'end' }, combat); for (let i = 0; i < 6 && z.state.phase !== 0 && !z.state.over; i++) z = S.step(z.state, { t: 'end' }, combat); }
    const cz2 = z.state.units.find((u) => u.id === cyn.id);
    c.ok(cz.cell >= 0 && (z.state.over || (z.state.phase === 0 && cz2.alive && !cz2.acted && !cz2.by)), 'the last unit, set down by its poisoned carrier, gets its next turn (no endless enemy phases)', J({ over: z.state.over, phase: z.state.phase, c: cz2 }));
  }
  // an item faint (sim.js itemHook) / any faint path: settle() finds the fainted carrier by its fellAt
  {
    const iz = clone(r.state); const ni = iz.units.find((u) => u.id === noc.id); ni.alive = false; ni.hp = 0; ni.fellAt = a; ni.cell = -1;
    const ev = []; RX.settle(iz, ev);
    const ci = iz.units.find((u) => u.id === cyn.id);
    c.eq([ci.cell, ci.by, ni.held, ni.fellAt, ev.map((q) => q.t)], [a, undefined, undefined, undefined, ['unload']], 'settle: a fainted carrier (fellAt) sets its unit down, once');
  }
  // the carrier falls on WATER over a unit that cannot swim: set down on the nearest free cell it can stand on (Fire Emblem)
  {
    const t0 = s0.terrain, wcell = [...Array(t0.w * t0.h).keys()].find((x) => t0.cls[x] === 'water');
    if (wcell === undefined) c.ok(false, 'Cherrygrove has a water cell');
    else {
      const wz = clone(r.state); const nw = wz.units.find((u) => u.id === noc.id), dg = wz.units.find((u) => u.id === dig.id), cw = wz.units.find((u) => u.id === cyn.id);
      dg.cell = -1; dg.alive = true; dg.by = noc.id; nw.held = dig.id; cw.cell = two; delete cw.by;
      const ev = []; RX.carrierDown(wz, nw, wcell, ev);
      const { canStand } = await tmod('terrain.js');
      const dist = (p2, q2) => Math.abs(p2 % W - q2 % W) + Math.abs(((p2 / W) | 0) - ((q2 / W) | 0));
      const best = Math.min(...[...Array(t0.w * t0.h).keys()].filter((x) => canStand(wz.terrain, dg, x) && !wz.units.some((u) => u.alive && u.cell === x && u.id !== dig.id)).map((x) => dist(x, wcell)));
      c.eq([canStand(wz.terrain, dg, dg.cell), dist(dg.cell, wcell), ev[0] && ev[0].cell], [true, best, dg.cell], 'a non-swimmer whose carrier falls on water is set down on the nearest cell it can stand on (distance ' + best + ')');
    }
  }
  // DROP and RESCUE cross only a legal step: a height a walker cannot climb between the two cells refuses them
  {
    const hz = clone(st); const tc = hz.units.find((u) => u.id === cyn.id), dz = hz.units.find((u) => u.id === dig.id);
    const two2 = around(hz, tc.cell).find((x) => x !== a);
    if (two2 !== undefined) {
      for (const u of hz.units) if (u.id === noc.id) { u.cell = -1; u.alive = false; }
      dz.cell = two2; hz.terrain.e[tc.cell] = 3; hz.terrain.e[two2] = 3;
      const ok0 = RX.rescueTargets(hz, cyn.id, combat.weightOf).includes(dig.id);
      hz.terrain.e[two2] = 4;
      const ok1 = RX.rescueTargets(hz, cyn.id, combat.weightOf).includes(dig.id);
      c.eq([ok0, ok1], [true, false], 'RESCUE: an ally one height level away (3 -> 4, no stairs) cannot be picked up; on the same level it can');
      hz.terrain.e[two2] = 3;
      const rz = S.step(hz, { t: 'rescue', unit: cyn.id, to: two2 }, combat).state;
      const tz = rz.units.find((u) => u.id === cyn.id);
      const c0 = RX.dropCells(rz, cyn.id); rz.terrain.e[two2] = 4; const c1 = RX.dropCells(rz, cyn.id);
      c.eq([c0.includes(two2), c1.includes(two2), tz.held], [true, false, dig.id], 'DROP: no cell a walker could not step onto from the carrier\'s cell');
    } else c.ok(false, 'a second free cell beside Totodile');
  }
  // supports: a carried unit stands beside no one; a dropped unit stands where it was set down
  {
    const SU = await tmod('support.js');
    const cells0 = { P0: 0, P1: 1, P2: 40 }, dep = [0, 1, 2];
    const hitBy = (u) => ({ t: 'hit', unit: u, target: 'F0', damage: 5, hit: true });
    c.eq(SU.pointsOf([{ t: 'rescue', unit: 'P0', target: 'P1', from: 1 }, hitBy('P0')], cells0, dep, 20), {}, 'supports: a carried unit earns nothing beside its old cell');
    c.eq(SU.pointsOf([{ t: 'rescue', unit: 'P0', target: 'P1', from: 1 }, { t: 'unload', unit: 'P0', target: 'P1', cell: 41 }, hitBy('P2')], cells0, dep, 20), { '1-2': 1 }, 'supports: a dropped unit earns beside its real neighbour');
  }
}
// replay determinism through the real model (a charge declared and released, a rescue and a drop)
{
  let m = clone(cc.inner);
  const press = (a) => { m = T.press(m, a).model; m = settle(T, m); };
  const st = m.sim; const nocU = byS(st, 158), cynU = byS(st, 50);   // (Totodile carries the Diglett it starts beside)
  const adj = (p, q) => Math.abs(p % W - q % W) + Math.abs(((p / W) | 0) - ((q / W) | 0)) === 1;
  const actionId = (mm) => { const v = T.view(mm); return v.menu ? v.menu.rows[v.menu.cursor].id : null; };
  let did = [];
  if (adj(nocU.cell, cynU.cell)) {
    m = T.pointer(m, { kind: 'click', x: (nocU.cell % W) * 16 - m.cam.x + 8, y: ((nocU.cell / W) | 0) * 16 - m.cam.y + 8 }).model;
    m = T.pointer(m, { kind: 'click', x: (nocU.cell % W) * 16 - m.cam.x + 8, y: ((nocU.cell / W) | 0) * 16 - m.cam.y + 8 }).model;
    const rows = T.view(m).menu ? T.view(m).menu.rows.map((r) => r.id) : [];
    c.ok(rows.includes('cxRescue'), 'the action menu of Totodile beside the lighter Diglett offers RESCUE', J(rows));
    shot(game, T.view(m), 'r1_menu_rescue');
    m.menu.cursor = rows.indexOf('cxRescue'); press('a');
    c.eq(T.view(m).mode, 'cxPick', 'RESCUE -> pick the ally');
    shot(game, T.view(m), 'r2_pick'); if (process.env.CX_DEBUG) console.log('  (debug r2) ' + J({ cur: T.view(m).cursor, cx: T.view(m).cx, cam: m.cam }));
    press('a');
    // [fh] FFT: RESCUE ends the turn with the facing select (its chip says RESCUE); B goes back to the action menu, A again picks the face
    { const vf = T.view(m); c.ok(vf.mode === 'face' && vf.fh && vf.fh.chips[0].label === word('cxRescue') && vf.fh.lines[1] === word('fhFaceHint'), 'RESCUE -> the facing select, its chip RESCUE, the keys hint', J(vf.fh && { chips: vf.fh.chips.map((x) => x.label), lines: vf.fh.lines })); }
    shot(game, T.view(m), 'r2b_rescue_face');
    press('b'); c.eq([T.view(m).mode, actionId(m)], ['action', 'cxRescue'], 'B in the facing select: back to the action menu, on RESCUE');
    press('a'); press('a');
    press('left'); press('a'); m = settle(T, m);
    c.ok(!!m.sim.units.find((u) => u.id === nocU.id).held, 'A on the ally, then A on a face: rescued');
    c.eq(m.sim.units.find((u) => u.id === nocU.id).face, 2, 'the carrier faces the way it was turned (LEFT) as its turn ends');
    const v = T.view(m); shot(game, v, 'r3_carrying'); if (process.env.CX_DEBUG) console.log('  (debug r3) ' + J({ carry: v.cx && v.cx.carry, u: v.units.filter((x) => x.id === nocU.id || x.id === cynU.id), cam: m.cam }));
    c.ok(!!(v.cx && v.cx.carry && v.cx.carry.length === 1), 'the map shows the carried unit over its carrier', J(v.cx));
    did.push('rescue');
    // next turn: DROP (end the turn through the sim commands the model logs)
    const turn0 = m.sim.turn;
    for (let i = 0; i < 6 && m.sim.phase === 0 && m.sim.turn === turn0; i++) { const r = m.sim.units.find((u) => u.side === 0 && u.alive && !u.acted && u.cell >= 0); if (!r) break; m = T.pointer(m, { kind: 'click', x: (r.cell % W) * 16 - m.cam.x + 8, y: ((r.cell / W) | 0) * 16 - m.cam.y + 8 }).model; m = T.pointer(m, { kind: 'click', x: (r.cell % W) * 16 - m.cam.x + 8, y: ((r.cell / W) | 0) * 16 - m.cam.y + 8 }).model; const rr = T.view(m).menu.rows.map((q) => q.id); m.menu.cursor = rr.indexOf('wait'); press('a'); if (m.mode === 'face') press('a'); /* [fh] FFT's facing select: keep the face */ }
    m = settle(T, m);
    const car = m.sim.units.find((u) => u.id === nocU.id);
    if (car.alive && car.held && m.sim.phase === 0) {
      const tapC = (cell) => { m = T.pointer(m, { kind: 'click', x: (cell % W) * 16 - m.cam.x + 8, y: ((cell / W) | 0) * 16 - m.cam.y + 8 }).model; };
      tapC(car.cell); tapC(car.cell);
      const vm = T.view(m);
      const rr = vm.menu ? vm.menu.rows.map((q) => q.id) : [];
      c.ok(rr.includes('cxDrop'), 'next turn the carrier\'s menu offers DROP', J(rr));
      m.menu.cursor = rr.indexOf('cxDrop'); press('a');
      shot(game, T.view(m), 'r4_drop_pick');
      press('right'); press('a');
      { const vf = T.view(m); c.ok(vf.mode === 'face' && vf.fh && vf.fh.chips[0].label === word('cxDrop'), 'DROP -> the facing select, its chip DROP', J(vf.fh && vf.fh.chips.map((x) => x.label))); }
      press('up'); press('a'); m = settle(T, m);
      c.ok(m.sim.units.find((u) => u.id === cynU.id).cell >= 0, 'DROP: the Diglett is back on the map');
      { const cu = m.sim.units.find((u) => u.id === nocU.id), du = m.sim.units.find((u) => u.id === cynU.id), dx = du.cell % W - cu.cell % W, dy = ((du.cell / W) | 0) - ((cu.cell / W) | 0);
        c.eq([cu.face, du.face], [1, dy > 0 ? 0 : dy < 0 ? 1 : dx < 0 ? 2 : 3], 'DROP: the carrier faces the way it was turned (UP); the dropped unit faces the way it was set down'); }
      shot(game, T.view(m), 'r5_dropped'); if (process.env.CX_DEBUG) console.log('  (debug r5) ' + J({ u: T.view(m).units.filter((x) => x.id === nocU.id || x.id === cynU.id), cam: m.cam }));
      did.push('drop');
    }
  } else c.ok(false, 'Totodile starts beside Diglett', J([nocU.cell, cynU.cell]));
  const cmds = T.commands(m);
  c.eq(game.replay(m.seed, cmds, m.sim.feat).hash, T.hash(m), 'replay of the played commands (' + did.join(', ') + ') gives the live hash');
}

/* ================================================================================================ 3. the AI */
{
  // the foe facing only a Pokemon in the air that none of its moves reach: no attack on it
  const st = arrange(s0, { [mar.id]: spot[0] }, (t) => { const u = t.units.find((x) => x.id === mar.id); u.sinv = 'air'; u.chg = { k: kOf(mar, 340), id: 340, cell: foe.cell }; for (const o of t.units) if (o.side === 0 && o.id !== mar.id) { o.cell = -1; o.alive = false; o.hp = 0; } t.phase = 1; });
  const cmds = createFoeAi({ seed: 1 }).nextCommands(st, combat);
  c.ok(!cmds.some((x) => x.t === 'fight'), 'the AI wastes no attack on a Pokemon in the air its moves cannot reach', J(cmds));
  // a telegraphed area: the AI steps out of it when it has nothing to strike
  const st2 = arrange(s0, { [noc.id]: spot[0] }, (t) => { for (const o of t.units) if (o.side === 0 && o.id !== noc.id) { o.cell = -1; o.alive = false; o.hp = 0; } });
  const r2 = S.step(st2, { t: 'fight', unit: noc.id, move: kOf(noc, 143), target: foe.cell }, combat);
  const ph = clone(r2.state); ph.phase = 1; for (const u of ph.units) if (u.side === 1) { u.acted = false; u.moved = false; }
  const fo = ph.units.find((u) => u.id === foe.id);
  c.ok(chargeThreat(ph, fo, fo.cell, combat) > 0, 'the AI sees the Sky Attack aimed at its cell (chargeThreat ' + chargeThreat(ph, fo, fo.cell, combat) + ')');
  const c2 = createFoeAi({ seed: 1 }).nextCommands(ph, combat);
  const stop = (c2.find((x) => x.t === 'move') || { to: fo.cell }).to;
  c.ok(stop !== foe.cell, 'the AI does not stay in the telegraphed area (' + J(c2) + ')');
  // the AI declares a charge when it is its best move (test-only: the foe given Sky Attack only)
  const st3 = arrange(s0, { [cyn.id]: spot[0] }, (t) => { t.phase = 1; const f = t.units.find((u) => u.id === foe.id); f.moves = [{ ...combat.chargeMeta(143) }]; for (const o of t.units) if (o.side === 1) { o.acted = false; o.moved = false; } });
  const c3 = createFoeAi({ seed: 1 }).nextCommands(st3, combat);
  const fc = c3.find((x) => x.t === 'fight');
  c.ok(!!fc, 'the AI declares its charge move', J(c3));
  if (fc) { const r3 = S.step(st3, c3[c3.length - 1].t === 'fight' && c3.length === 1 ? fc : c3[0], combat); c.ok(r3.events.some((e) => e.t === 'charge' || e.t === 'move'), 'its command is legal in the sim'); }
}

/* ================================================================================================ 4. how it is shown */
{
  // a charge declared through the menus: FIGHT -> Sky Attack -> the foe -> the forecast's STRIKES NEXT TURN -> FIGHT
  let m = clone(cc.inner);
  m.sim = arrange(m.sim, { [noc.id]: spot[0] });
  m = T.resync(m);
  const tap = (cell) => { m = T.pointer(m, { kind: 'click', x: (cell % W) * 16 - m.cam.x + 8, y: ((cell / W) | 0) * 16 - m.cam.y + 8 }).model; };
  // (re-sync the shown units with the arranged sim through a no-op: the model's own resume path is not needed for a view check)
  m = settle(T, m);
  tap(spot[0]); tap(spot[0]);
  let v = T.view(m);
  c.eq(v.mode, 'action', 'Noctowl chosen, its own cell again: the action menu');
  m.menu.cursor = v.menu.rows.findIndex((r) => r.id === 'fight'); m = T.press(m, 'a').model;
  m.menu.cursor = kOf(noc, 143); m = T.press(m, 'a').model;
  v = T.view(m);
  c.eq(v.mode, 'target', 'Sky Attack: aim it');
  m = T.press(m, 'a').model; v = T.view(m);
  c.eq([v.mode, v.cx && v.cx.reach && v.cx.reach.words], ['forecast', [word('cxNextTurn')]], 'the forecast says the charge STRIKES NEXT TURN');
  c.eq([v.forecast.right.dmg, v.forecast.right.counter, v.forecast.brk], [null, null, null], 'and shows no counter (a declared charge is never countered)');
  const fr1 = shot(game, v, 'c1_forecast_charge'); gold.check(c, 'cx_forecast_charge', frameHash(fr1));
  m = T.press(m, 'a').model;
  const said = [];
  // (integrated v1: tfix-4 types a message out letter by letter, so a growing line replaces the shorter one it extends)
  const hear = (l) => { const j = said.findIndex((x) => l.startsWith(x)); if (j >= 0) said[j] = l; else if (!said.some((x) => x.startsWith(l))) said.push(l); };
  for (let i = 0; i < 4000 && T.busy(m); i++) { const vv = T.view(m); if (vv.msg) for (const l of vv.msg) hear(l); m = T.tick(m).model; }
  c.ok(/harsh light/i.test(said.join(' ')), 'the ROM\'s first-turn line is read: ' + J(said));
  v = T.view(m);
  c.ok(!!(v.cx && v.cx.zones && v.cx.zones.length === 1 && v.cx.zones[0].cells.includes(foe.cell) && v.cx.zones[0].side === 0), 'the map telegraphs the aimed cell (orange: yours)', J(v.cx && v.cx.zones));
  c.ok(!!(v.cx && v.cx.strip && v.cx.strip.length === 1 && v.cx.strip[0].move === game.env.moveName(143)), 'the CHARGE strip lists Noctowl and the ROM name of its move', J(v.cx && v.cx.strip));
  m.tick = 0;
  const fr2 = shot(game, T.view(m), 'c2_telegraph'); gold.check(c, 'cx_telegraph', frameHash(fr2));
  // a foe in the air and your Gust: CAN HIT <Fly> x2 (a test-only state: the foe flying, the Totodile given Gust)
  let m2 = clone(cc.inner);
  m2.sim = arrange(m2.sim, { [cyn.id]: spot[0] }, (t) => { const f = t.units.find((u) => u.id === foe.id); f.sinv = 'air'; f.chg = { k: 0, id: 19, cell: spot[0] }; const u = t.units.find((x) => x.id === cyn.id); u.moves[0] = U.moveMeta(pack, 16); u.rec = { ...u.rec, moves: [{ id: 16, ppUps: 0 }, ...u.rec.moves.slice(1)] }; });
  m2 = settle(T, T.resync(m2));
  const tap2 = (cell) => { m2 = T.pointer(m2, { kind: 'click', x: (cell % W) * 16 - m2.cam.x + 8, y: ((cell / W) | 0) * 16 - m2.cam.y + 8 }).model; };
  tap2(spot[0]); tap2(spot[0]);
  m2.menu.cursor = T.view(m2).menu.rows.findIndex((r) => r.id === 'fight'); m2 = T.press(m2, 'a').model;
  m2.menu.cursor = 0; m2 = T.press(m2, 'a').model; m2 = T.press(m2, 'a').model;
  v = T.view(m2);
  c.eq(v.cx && v.cx.reach && v.cx.reach.words, [word('cxCanHit'), game.env.moveName(19), word('cxTimes', { n: 2 })], 'the forecast on a flying foe with Gust: CAN HIT ' + game.env.moveName(19) + ' x2');
  c.ok(v.forecast && v.forecast.left.dmg && v.forecast.left.dmg[1] > 0, 'and its DMG is the doubled range', J(v.forecast && v.forecast.left.dmg));
  c.eq([v.forecast.right.dmg, v.forecast.right.counter], [null, null], 'and no counter from the flying foe (a semi-invulnerable unit never counters)');
  const fr3 = shot(game, v, 'c3_can_hit_fly'); gold.check(c, 'cx_can_hit_fly', frameHash(fr3));
  // the same foe and a move that cannot reach it: OUT OF REACH, HIT 0
  m2 = T.press(m2, 'b').model; m2 = T.press(m2, 'b').model;
  const k2 = m2.sim.units.find((u) => u.id === cyn.id).moves.findIndex((mv, i) => i > 0 && mv.kind === 'damage' && (mv.target === 1 || mv.target === 6) && !combat.invOf(mv.id, 'air'));
  if (k2 > 0) {
    m2.menu.cursor = k2; m2 = T.press(m2, 'a').model;
    if (m2.mode === 'target') { m2 = T.press(m2, 'a').model; v = T.view(m2); c.eq([v.cx && v.cx.reach && v.cx.reach.words, v.forecast && v.forecast.left.hit], [[word('cxNoReach'), game.env.moveName(19)], 0], 'a move that cannot reach it: OUT OF REACH ' + game.env.moveName(19) + ', HIT 0'); shot(game, v, 'c4_out_of_reach'); }
  }
  // the danger zone: your Marill in the air is in it only if a foe can reach it
  let m3 = clone(cc.inner);
  m3.sim = arrange(m3.sim, { [mar.id]: spot[0] }, (t) => { const u = t.units.find((x) => x.id === mar.id); u.sinv = 'air'; u.chg = { k: kOf(mar, 340), id: 340, cell: foe.cell }; });
  m3 = settle(T, T.resync(m3));
  m3 = T.press(m3, 'select').model; m3 = T.tick(m3).model;
  v = T.view(m3);
  const fly = combat.invOf && game.env.units ? null : null; void fly;
  c.ok(!!(v.gx && v.gx.danger) && !v.gx.danger.cells.includes(spot[0]), 'the danger zone leaves out your Marill in the air (the rival\'s moves cannot reach it)', J(v.gx && v.gx.danger && v.gx.danger.cells.includes(spot[0])));
  c.ok(!!(v.cx && v.cx.zones && v.cx.zones[0].cells.includes(foe.cell)), 'and the Bounce it aimed is telegraphed');
  const um = v.units.find((x) => x.id === mar.id), ub = T.view(clone(cc.inner)).units.find((x) => x.id === mar.id);
  c.ok(um && um.y === (spot[0] / W | 0) * 16 - 6, 'Marill is drawn high (in the air)', J([um && um.y, ub && ub.y]));
  m3.tick = 0; const fr4 = shot(game, T.view(m3), 'c5_danger_air'); gold.check(c, 'cx_danger_air', frameHash(fr4));
  // the danger zone when a foe CAN reach your Pokemon in the air (test-only: the rival given Gust): its cell is in the zone, marked x2
  let m4 = clone(cc.inner);
  m4.sim = arrange(m4.sim, { [mar.id]: spot[0] }, (t) => { const u = t.units.find((x) => x.id === mar.id); u.sinv = 'air'; u.chg = { k: kOf(mar, 340), id: 340, cell: foe.cell }; const f = t.units.find((x) => x.id === foe.id); f.moves[0] = U.moveMeta(pack, 16); });
  m4 = settle(T, T.resync(m4));
  m4 = T.press(m4, 'select').model; m4 = T.tick(m4).model;
  v = T.view(m4);
  c.ok(!!(v.gx && v.gx.danger) && v.gx.danger.cells.includes(spot[0]) && !!(v.cx && v.cx.dangerTags && v.cx.dangerTags.some((t) => t.cell === spot[0] && t.n === 2)),
    'the danger zone holds your Marill in the air when a foe has Gust, marked x2', J(v.cx && v.cx.dangerTags));
  m4.tick = 0; const fr5 = shot(game, T.view(m4), 'c6_danger_reach_x2'); gold.check(c, 'cx_danger_reach_x2', frameHash(fr5));
  // the initiative strip (the enemy phase's turn list): your pending charge is a turn of its own at its end, underlined (FFT's CT list)
  let m5 = clone(cc.inner);
  m5.sim = arrange(m5.sim, { [noc.id]: spot[0] }, (t) => { const u = t.units.find((x) => x.id === noc.id); u.chg = { k: kOf(noc, 143), id: 143, cell: foe.cell }; t.phase = 1; for (const o of t.units) if (o.side === 1) { o.acted = false; o.moved = false; } });
  m5 = T.resync(m5); m5.tick = 0;
  v = T.view(m5);
  const strip = v.gx && v.gx.strip;
  c.ok(!!strip && strip.length >= 2 && strip[strip.length - 1].id === noc.id && strip[strip.length - 1].cx === 1 && !!(v.cx && J(v.cx.stripMarks) === J([strip.length - 1])),
    'the enemy phase\'s initiative strip ends with Noctowl\'s Sky Attack release (marked)', J(strip));
  const fr6 = shot(game, v, 'c7_initiative_charge'); zoomShot(fr6, 'c7_initiative_charge_zoom', 0, 0, 64, 28, 8); gold.check(c, 'cx_initiative_charge', frameHash(fr6));
}
// counters: a two-turn or recharge move is never a counter (the ROM cannot fire it at once); the AI prices a carrier's halved HIT in its counter
{
  const st = arrange(s0, { [noc.id]: spot[0] }, (t) => { const u = t.units.find((x) => x.id === noc.id); u.moves = [{ ...combat.chargeMeta(143) }, { ...combat.chargeMeta(63) }]; t.phase = 1; for (const o of t.units) if (o.side === 1) { o.acted = false; o.moved = false; } });
  const fo = st.units.find((u) => u.id === foe.id), fk = fo.moves.findIndex((mv) => mv.kind === 'damage' && mv.target === 1);
  let counters = 0, hits = 0;
  for (let seed = 1; seed <= 20; seed++) { const t = clone(st); t.rng = seed; const ev = S.step(t, { t: 'fight', unit: foe.id, move: fk, target: spot[0] }, combat).events; counters += ev.filter((e) => e.t === 'hit' && e.counter).length; hits += ev.filter((e) => e.t === 'hit' && !e.counter).length; }
  c.ok(hits > 0 && counters === 0, 'a Pokemon whose only moves are Sky Attack and Hyper Beam never counters with them (' + hits + ' attacks, ' + counters + ' counters)');
  const AI = await tmod('foe_ai.js');
  const sc0 = AI.scoreCandidate(st, fo, fk, fo.cell, spot[0], combat);
  c.eq(sc0 && sc0.counter, 0, 'and the AI expects no counter from it');
  // a carrier (Noctowl holding Totodile) counters at half its HIT: the AI's counter estimate drops
  const a = around(s0, foe.cell)[0], two = [a - 1, a + 1, a - W, a + W].find((x) => free(s0, x) && x !== foe.cell);
  const base = arrange(s0, { [noc.id]: a, [cyn.id]: two });
  const held = S.step(base, { t: 'rescue', unit: noc.id, to: two }, combat).state;
  const asFoe = (s) => { const t = clone(s); t.phase = 1; for (const o of t.units) if (o.side === 1) { o.acted = false; o.moved = false; } return t; };
  const p0 = asFoe(base), p1 = asFoe(held), f0 = p0.units.find((u) => u.id === foe.id);
  const k0 = f0.moves.findIndex((mv) => mv.kind === 'damage' && mv.target === 1);
  const e0 = AI.scoreCandidate(p0, f0, k0, f0.cell, a, combat), e1 = AI.scoreCandidate(p1, p1.units.find((u) => u.id === foe.id), k0, f0.cell, a, combat);
  c.ok(!!e0 && !!e1 && e0.counter > 0 && e1.counter < e0.counter, 'the AI sees a carrier\'s counter at half its HIT (' + (e0 && e0.counter) + ' -> ' + (e1 && e1.counter) + ')');
}

/* ================================================================================================ 5. the phone journey (TACTICS_BROWSER=1) */
if (process.env.TACTICS_BROWSER) {
  const { withBrowser } = await import('./headless_cdp.mjs');
  const { encodeSave, newMember } = await tmod('progress.js');
  reapLeaks();
  const srv = await startServer();
  const H = 'window.__tacticsHub';
  try {
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      // a stored run at Cherrygrove: Totodile, Diglett and Noctowl (Sky Attack), as a player who got there has it
      const idx = G.story.stages.findIndex((s) => s.id === 'route30') /* (v2 merge) Route 30: Cherrygrove is SURVIVE 3 (rules v3) and ended before a foe reached Noctowl */, node = G.region.nodes[G.C.nodeOfStage(idx)].id;
      const run = { starter: 158, roster: [{ ...newMember(pack, 158, 10) }, { ...newMember(pack, 50, 12) }, { ...newMember(pack, 164, 10) }], cleared: idx, at: node, bag: {} };
      await page.navigate(BASE + '/pokemonTactics/?story=0&seed=3');
      await page.waitFor(`${H} && ${H}.state === 'ready'`, { timeoutMs: 90000 });
      await page.eval(`localStorage.setItem('tactics.campaign.v1', ${J(encodeSave(run, null, 1))}); true`);
      await page.navigate(BASE + '/pokemonTactics/?story=0&seed=3');
      await page.waitFor(`${H} && ${H}.state === 'ready'`, { timeoutMs: 90000 });
      await sleep(600);
      const L2P = async (lx, ly) => { const r = await page.eval(`(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(), cs = getComputedStyle(c); const bl = parseFloat(cs.borderLeftWidth), bt = parseFloat(cs.borderTopWidth); return { x: b.left + bl, y: b.top + bt, w: b.width - 2 * bl, h: b.height - 2 * bt }; })()`); return { x: r.x + ((lx + 0.5) / 240) * r.w, y: r.y + ((ly + 0.5) / 160) * r.h }; };
      const tapL = async (lx, ly) => { const p = await L2P(lx, ly); await page.tap(p.x, p.y); await sleep(220); };
      const MM = () => page.eval(`(() => { const m = ${H}.model(); return { scene: m.scene, mode: m.mode, phase: m.sim && m.sim.phase, cam: m.cam, W: m.sim && m.sim.terrain.w, units: m.sim && m.sim.units.map((u) => ({ id: u.id, side: u.side, species: u.species, cell: u.cell, alive: u.alive, acted: u.acted, held: u.held || null, chg: u.chg || null })) }; })()`);
      const V = () => page.eval(`${H}.view()`);
      const tapCell = async (m, cell) => tapL((cell % m.W) * 16 - m.cam.x + 8, ((cell / m.W) | 0) * 16 - m.cam.y + 8);
      // (v2 merge) START opens the map menu; a press inside the input lock after the last one (model.js locked) is refused, so it is pressed again
      const openMenu = async () => { let v = null; for (let i = 0; i < 40 && !(v && v.menu); i++) { if (i) await sleep(100); const v0 = await V(); if (v0.mode === 'select' || v0.mode === 'peek') { await page.eval(`${H}.press('b')`); await sleep(100); } /* a tap that dismissed a message may have selected a unit */ await page.eval(`${H}.press('start')`); v = await V(); } return v; };
      const tapRow = async (menu, id) => { const i = menu.rows.findIndex((r) => r.id === id); await tapL(menu.x + 14, menu.y + i * (menu.pitch || 16) + 6); };
      const idle = async () => { for (let i = 0; i < 600; i++) { const v = await V(); const m = await MM(); if (m.scene === 'map' && v.mode !== 'busy' && m.phase === 0) return; if (v.msg || v.banner) await tapL(120, 80); else await sleep(50); } };
      // CONTINUE -> the world map -> the node -> the stage -> BEGIN (the campaign's own keys; the battle below is all taps)
      for (const k of ['a', 'a', 'a', 'start']) { await page.eval(`${H}.press('${k}')`); await sleep(300); }
      await page.waitFor(`${H}.model().scene === 'map'`, { timeoutMs: 20000 });
      await idle();
      let m = await MM();
      const carU = m.units.find((u) => u.side === 0 && u.species === 158), digU = m.units.find((u) => u.side === 0 && u.species === 50), nocU = m.units.find((u) => u.side === 0 && u.species === 164);
      const adj = (a, b) => Math.abs(a % m.W - b % m.W) + Math.abs(((a / m.W) | 0) - ((b / m.W) | 0)) === 1;
      c.ok(!!carU && !!digU && !!nocU, 'phone: the stored run is in battle with Totodile, Diglett and Noctowl');
      if (carU && digU && adj(carU.cell, digU.cell)) {
        await tapCell(m, carU.cell); await tapCell(await MM(), carU.cell);
        let v = await V();
        c.ok(v.menu && v.menu.rows.some((r) => r.id === 'cxRescue'), 'phone: Totodile\'s action menu has RESCUE', J(v.menu && v.menu.rows.map((r) => r.id)));
        await page.screenshot(path.join(SHOTS, 'p1_menu_rescue.png'));
        await tapRow(v.menu, 'cxRescue');
        m = await MM(); c.eq(m.mode, 'cxPick', 'phone: a tap on RESCUE -> pick the ally');
        await tapCell(m, digU.cell);
        v = await V();
        c.ok(v.mode === 'face' && v.fh && v.fh.chips[0].label === word('cxRescue') && v.fh.lines[1] === word('fhFaceHintPtr'), 'phone: a tap on Diglett -> the facing select (chip RESCUE, the tap hint)', J(v.fh && { chips: v.fh.chips.map((x) => x.label), lines: v.fh.lines }));
        await page.screenshot(path.join(SHOTS, 'p1b_rescue_face.png'));
        await tapL(v.fh.chips[0].x + 8, v.fh.chips[0].y + 6); await idle();
        m = await MM();
        c.eq(m.units.find((u) => u.id === carU.id).held, digU.id, 'phone: a tap on Diglett -> rescued');
        await page.screenshot(path.join(SHOTS, 'p2_carrying.png'));
        // end the turn (the page's own menu), then DROP next turn
        v = await openMenu();
        await tapRow(v.menu, 'end'); v = await V(); if (v.gx && v.gx.confirm) await tapL(v.gx.confirm.menu.x + 10, v.gx.confirm.menu.y + 6);
        await idle(); m = await MM();
        const n2 = m.units.find((u) => u.id === carU.id);
        if (n2.alive) {
          await tapCell(m, n2.cell); await tapCell(await MM(), n2.cell); v = await V();
          c.ok(v.menu && v.menu.rows.some((r) => r.id === 'cxDrop'), 'phone: next turn the carrier\'s menu has DROP');
          await tapRow(v.menu, 'cxDrop'); m = await MM(); v = await V();
          await page.screenshot(path.join(SHOTS, 'p3_drop_pick.png'));
          const cell = v.cx && v.cx.pick && v.cx.pick.cells[0];
          await tapCell(m, cell); v = await V();
          c.ok(v.mode === 'face' && v.fh && v.fh.chips[0].label === word('cxDrop'), 'phone: a tap on a free cell -> the facing select (chip DROP)', J(v.fh && v.fh.chips.map((x) => x.label)));
          if (v.fh) await tapL(v.fh.chips[0].x + 8, v.fh.chips[0].y + 6);
          await idle(); m = await MM();
          c.eq([m.units.find((u) => u.id === digU.id).cell, m.units.find((u) => u.id === carU.id).held], [cell, null], 'phone: a tap on a free cell -> dropped there');
          await page.screenshot(path.join(SHOTS, 'p4_dropped.png'));
        }
      } else c.ok(false, 'phone: Totodile starts beside Diglett', J([carU, digU]));
      // a charge: each player phase Noctowl walks (real taps on its reach) to a cell beside a foe when it can, else toward one; then FIGHT -> Sky Attack
      let tgt = null, why = '';
      for (let guard = 0; guard < 12 && !tgt; guard++) {
        await idle(); m = await MM();
        if (m.scene !== 'map') { why = 'scene ' + m.scene; break; }
        const me = m.units.find((u) => u.id === nocU.id);
        if (!me || !me.alive) { why = 'Noctowl down'; break; }
        if (me.acted) { let v = null; for (let i = 0; i < 40 && !(v && v.menu); i++) { if (i) await sleep(100); v = await openMenu(); } /* (v2 merge) START again while the input lock runs */ await tapRow(v.menu, 'end'); const v2 = await V(); if (v2.gx && v2.gx.confirm) await tapL(v2.gx.confirm.menu.x + 10, v2.gx.confirm.menu.y + 6); continue; }
        await tapCell(m, me.cell);
        const stops = await page.eval(`${H}.model().sel ? ${H}.model().sel.stops : []`);
        const foes = m.units.filter((u) => u.side === 1 && u.alive && u.cell >= 0);
        const d = (a, b) => Math.abs(a % m.W - b % m.W) + Math.abs(((a / m.W) | 0) - ((b / m.W) | 0));
        const occ = new Set(m.units.filter((u) => u.alive && u.cell >= 0 && u.id !== me.id).map((u) => u.cell));
        let best = null;
        for (const st of stops) { if (occ.has(st)) continue; for (const f of foes) { const k = d(st, f.cell); if (!best || k < best.k) best = { st, f, k }; } }
        if (!best) { why = 'no stop'; break; }
        m = await MM(); await tapCell(m, best.st); await sleep(300);
        for (let i = 0; i < 100; i++) { const mm = await MM(); if (mm.mode === 'action') break; await sleep(40); }
        if (best.k === 1) { tgt = best.f; break; }
        const v = await V(); if (v.menu) await tapRow(v.menu, 'wait'); { await sleep(120); const mf = await MM(); if (mf.mode === 'face') { const vf = await V(); const ch = vf.fh && vf.fh.chips.find((x) => x.id === 'wait'); if (ch) await tapL(ch.x + 8, ch.y + 8); } }   // [fh] FFT's facing select: its WAIT chip
        await idle();
        m = await MM(); if (m.units.filter((u) => u.side === 0 && u.alive && !u.acted && u.cell >= 0).length) { let v1 = null; for (let i = 0; i < 40 && !(v1 && v1.menu); i++) { if (i) await sleep(100); await page.eval(`${H}.press('start')`); v1 = await V(); } /* (v2 merge) START is refused while the input lock after the last press runs (model.js locked): pressed again until the map menu opens */ await tapRow(v1.menu, 'end'); const v2 = await V(); if (v2.gx && v2.gx.confirm) await tapL(v2.gx.confirm.menu.x + 10, v2.gx.confirm.menu.y + 6); }
      }
      if (!tgt) console.log('  (phone charge) ' + why);
      c.ok(!!tgt, 'phone: a foe comes beside Noctowl');
      if (tgt) {
        let v = await V(); await tapRow(v.menu, 'fight');
        v = await V(); const k = v.moves.rows.findIndex((r) => r.label === (G.kit.pack.moves[143].label || G.kit.pack.moves[143].name));
        await tapL(v.moves.x + 20, v.moves.y + k * v.moves.pitch + 4);
        m = await MM(); await tapCell(m, tgt.cell);
        v = await V();
        c.eq([v.mode, v.cx && v.cx.reach && v.cx.reach.words], ['forecast', [word('cxNextTurn')]], 'phone: the forecast says STRIKES NEXT TURN');
        await page.screenshot(path.join(SHOTS, 'p5_forecast.png'));
        const ch = v.forecast.chips.find((x) => x.id === 'fight'); await tapL(ch.x + ch.w / 2, ch.y + ch.h / 2);
        for (let i = 0; i < 300; i++) { const vv = await V(); if (vv.mode !== 'busy') break; if (vv.msg) await tapL(120, 80); else await sleep(40); }
        { const vf = await V(); console.log('  (phone charge) after the declare: mode ' + vf.mode); if (vf.mode === 'face' && vf.fh && vf.fh.chips[0]) { await tapL(vf.fh.chips[0].x + 8, vf.fh.chips[0].y + 6); await idle(); } }   // (v2 merge) [fh] a facing select after the declare: its chip ends the turn
        m = await MM(); v = await V();
        c.ok(!!m.units.find((u) => u.id === nocU.id).chg && !!(v.cx && v.cx.zones), 'phone: the charge is declared and telegraphed');
        await page.screenshot(path.join(SHOTS, 'p6_telegraph.png'));
        // END TURN (unless the charge was the last unit's action: the phase then ends by itself)
        if ((await MM()).units.some((u) => u.side === 0 && u.alive && !u.acted && u.cell >= 0)) { v = await openMenu(); if (!v.menu) console.log('  (phone charge) no map menu: mode ' + v.mode + ' ' + JSON.stringify((await MM()).units.map((u) => [u.id, u.acted, u.chg ? 1 : 0]))); await tapRow(v.menu, 'end'); v = await V(); if (v.gx && v.gx.confirm) await tapL(v.gx.confirm.menu.x + 10, v.gx.confirm.menu.y + 6); }
        let released = false;
        for (let i = 0; i < 2000 && !released; i++) { const mm = await MM(); if (mm.phase === 0 && !mm.units.find((u) => u.id === nocU.id).chg) released = true; else { const vv = await V(); if (vv.msg || vv.banner) await tapL(120, 80); else await sleep(30); } }
        c.ok(released, 'phone: at the next player phase the charge is released');
        await idle();
        await page.screenshot(path.join(SHOTS, 'p7_after_release.png'));
        const h1 = await page.eval(`${H}.hash()`), h2 = await page.eval(`${H}.replayHash()`);
        c.eq(h1, h2, 'phone: the replay of the page\'s own commands gives its live hash');
      }
    });
  } finally { stopServer(srv); }
}

gold.write();
console.log('  screenshots: ' + SHOTS);
c.finish();
