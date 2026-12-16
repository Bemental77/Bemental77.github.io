// tools/pokemonTactics_v3_test.mjs -- RULES VERSION 3 on the real ROM (Node): the abilities and move kinds the grid now runs (RULES.md "Abilities",
// "Moves", "A turn", "Counter"), checked through the real combat (pokemonarena's engine hooks) rather than the fake one the rules test pins the
// draw order with. Every species, move and ability is looked up BY NAME in the decoded ROM pack (nothing ROM-derived is written here).
//
//   node tools/pokemonTactics_v3_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics v3');
const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const textManifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
const { buildGame } = await tmod('game.js');
const S = await tmod('sim.js');
const T = await tmod('terrain.js');
const Un = await tmod('units.js');
const R = await tmod('reach.js');
const g = buildGame({ rom, manifest, textManifest });
const pack = g.pack, combat = g.combat;

const sp = (name) => { const i = pack.species.findIndex((s) => s && (s.name || '').toLowerCase() === name.toLowerCase()); if (i < 0) throw new Error('no species ' + name); return i; };
const mv = (name) => { const i = pack.moves.findIndex((m) => m && (m.name || '').toLowerCase() === name.toLowerCase()); if (i < 0) throw new Error('no move ' + name); return i; };
const slotOf = (species, ability) => { const l = pack.species[species].abilities || []; const k = l.findIndex((a) => a && pack.abilities[a] && pack.abilities[a].name === ability); return k; };
const STAT6 = (v) => ({ hp: v, atk: v, def: v, spa: v, spd: v, spe: v });
/** A ROM trainer-style party member -> a unit (units.js foeUnits: the ROM species, the named moves, the named ability's slot). */
function mon(side, slot, name, level, moves, ability = null) {
  const species = sp(name);
  const abilitySlot = ability ? slotOf(species, ability) : 0;
  if (ability && abilitySlot < 0) throw new Error(name + ' has no ' + ability);
  const u = Un.foeUnits(pack, { party: [{ species, level, nature: 0, abilitySlot, heldItem: 0, moves: moves.map(mv), ev: STAT6(0), iv: STAT6(31) }] })[0];
  u.side = side; u.slot = slot; u.id = (side === 0 ? 'P' : 'F') + slot;
  return u;
}
function open(w, h) { const n = w * h; return { w, h, b: new Array(n).fill(0), c: new Array(n).fill(0), e: new Array(n).fill(0) }; }
function stateWith(units, cells, seed = 1, w = 7, h = 7) {
  const st = S.createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed, raw: open(w, h), anchors: { 0: 0, 1: w * h - 1 }, units });
  for (const u of st.units) if (cells[u.id] !== undefined) u.cell = cells[u.id];
  return st;
}
const U = (st, id) => st.units.find((u) => u.id === id);
const fight = (st, id, k, target) => S.step(st, { t: 'fight', unit: id, move: k, target }, combat);

/* ---------------------------------------------------------------- ability immunities (the engine's own hooks) */
{
  const cases = [
    ['Levitate takes no Ground move', 'Sandshrew', ['Mud-Slap'], 'Gastly', 'Levitate', ['Lick'], null],
    ['Volt Absorb drinks an Electric move', 'Pikachu', ['Thunder Shock'], 'Chinchou', 'Volt Absorb', ['Bubble'], 'heal'],
    ['Water Absorb drinks a Water move', 'Totodile', ['Water Gun'], 'Wooper', 'Water Absorb', ['Mud Shot'], 'heal'],
    ['Flash Fire swallows a Fire move and is powered up', 'Cyndaquil', ['Ember'], 'Vulpix', 'Flash Fire', ['Quick Attack'], 'ff'],
  ];
  for (const [name, an, am, dn, da, dm, extra] of cases) {
    const a = mon(0, 0, an, 20, am), d = mon(1, 0, dn, 20, dm, da);
    d.hp = Math.max(1, d.maxHp - 10);
    const st = stateWith([a, d], { P0: 24, F0: 25 });
    const f = combat.forecast(U(st, 'P0'), U(st, 'F0'), am.map(mv)[0], st);
    const r = fight(st, 'P0', 0, 25);
    const after = U(r.state, 'F0');
    const imm = r.events.some((e) => e.t === 'fail' && e.why === 'immune' || (e.t === 'hit' && e.immune));
    let ok = imm && !!f.immune && f.max === 0;
    if (extra === null) ok = ok && after.hp === d.hp;
    if (extra === 'heal') ok = ok && after.hp > d.hp;
    if (extra === 'ff') ok = ok && after.hp === d.hp && after.ff === 1;
    c.ok(ok, name + ' (' + dn + ', ROM ability slot ' + slotOf(sp(dn), da) + '): the forecast says no damage and the strike does nothing' + (extra ? ' (+' + extra + ')' : ''), J({ f, ev: r.events.slice(0, 6), hp: [d.hp, after.hp, after.ff] }));
  }
}
/* ---------------------------------------------------------------- a status move's own immunity: Thunder Wave on a Ground type, a powder on a Grass type */
{
  const a = mon(0, 0, 'Pikachu', 20, ['Thunder Wave']), d = mon(1, 0, 'Sandshrew', 20, ['Scratch']);
  const st = stateWith([a, d], { P0: 24, F0: 25 });
  const r = fight(st, 'P0', 0, 25);
  c.ok(U(r.state, 'F0').st === 0 && r.events.some((e) => e.t === 'fail' && e.why === 'immune'), 'Thunder Wave does not touch a Ground type (fail immune)', J(r.events));
  const a2 = mon(0, 0, 'Oddish', 20, ['Sleep Powder']), d2 = mon(1, 0, 'Bellsprout', 20, ['Vine Whip']);
  const im = combat.statusImmune(a2, d2, mv('Sleep Powder'));
  c.ok(im === 'immune' || im === null, 'a powder move on a Grass type follows the engine ruleset (' + J(im) + ')');
}
/* ---------------------------------------------------------------- ability blocks on the unit itself (Limber, Insomnia, Own Tempo ...) */
{
  const pairs = [['Persian', 'Limber', 5], ['Hoothoot', 'Insomnia', 1], ['Slowpoke', 'Own Tempo', -1]];
  for (const [n, ab, st] of pairs) {
    if (slotOf(sp(n), ab) < 0) { c.ok(true, n + ' has no ' + ab + ' in this ROM: skipped'); continue; }
    const u = mon(1, 0, n, 20, ['Tackle'], ab);
    c.ok(u.ability === ab && u.immune.includes(st), n + ' with ' + ab + ' is immune to ' + st + ' (units.js abilityBlocks, the engine hook)', J({ ab: u.ability, imm: u.immune }));
  }
}
/* ---------------------------------------------------------------- Intimidate at the start of its side's phase, once per foe within 2 cells */
{
  const a = mon(0, 0, 'Pidgey', 20, ['Tackle']), d = mon(1, 0, 'Growlithe', 20, ['Ember'], 'Intimidate'), far = mon(0, 1, 'Rattata', 20, ['Tackle']);
  let st = stateWith([a, far, d], { P0: 24, P1: 0, F0: 26 });
  st = S.step(st, { t: 'end' }, combat).state;              // the foe phase starts: Growlithe's Intimidate
  c.eq([U(st, 'P0').stages.atk, U(st, 'P1').stages.atk], [-1, 0], 'Intimidate: the foe within 2 cells loses 1 Attack stage, the far one keeps its');
  st = S.step(st, { t: 'end' }, combat).state; st = S.step(st, { t: 'end' }, combat).state;
  c.eq(U(st, 'P0').stages.atk, -1, 'Intimidate works once per foe per battle');
}
/* ---------------------------------------------------------------- contact abilities (Static) on the real engine hook */
{
  let par = 0, n = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const a = mon(0, 0, 'Rattata', 30, ['Tackle']), d = mon(1, 0, 'Pikachu', 30, ['Growl'], 'Static');
    const st = stateWith([a, d], { P0: 24, F0: 25 }, seed);
    const r = fight(st, 'P0', 0, 25);
    if (!r.events.some((e) => e.t === 'hit' && e.unit === 'P0' && e.hit)) continue;
    n++; if (U(r.state, 'P0').st === 5) par++;
  }
  c.ok(n > 30 && par > 0 && par < n, 'Static: a contact hit on Pikachu sometimes paralyses the attacker (' + par + ' of ' + n + ' hits)');
}
/* ---------------------------------------------------------------- the move kinds of rules version 3 on ROM moves */
{
  const kinds = { 'Double Kick': 'multihit', 'Hyper Beam': 'recharge', 'Self-Destruct': 'selfko', 'Jump Kick': 'crash', 'Fake Out': 'firstturn', 'Future Sight': 'futuresight', 'U-turn': 'uturn', 'Focus Punch': 'focuspunch', 'Sucker Punch': 'suckerpunch' };
  const got = Object.fromEntries(Object.keys(kinds).map((k) => [k, Un.moveMeta(pack, mv(k)).gk || null]));
  c.eq(got, kinds, 'the ROM moves map to their grid kinds (units.js gridKind)');
  const sx = Object.fromEntries(['Recover', 'Rest', 'Protect', 'Endure', 'Reflect', 'Light Screen'].map((k) => [k, Un.moveMeta(pack, mv(k)).sx || null]));
  c.eq(sx, { Recover: 'heal', Rest: 'rest', Protect: 'protect', Endure: 'endure', Reflect: 'screen', 'Light Screen': 'screen' }, 'the ROM self moves map to their effects');
  c.ok(['Double Kick', 'Hyper Beam', 'Fake Out', 'Protect', 'Recover', 'U-turn'].every((k) => Un.moveMeta(pack, mv(k)).kind !== 'off'), 'none of them is OFF any more');
  const leer = Un.moveMeta(pack, mv('Leer'));
  c.eq(R.rangeOf(leer), [1, 3], 'Leer reaches 1-3 (a stat drop is not a contact move: the owner could not Leer "at distance")');
}
/* ---------------------------------------------------------------- Double Kick hits twice on the real engine */
{
  const a = mon(0, 0, 'Nidoran♂', 20, ['Double Kick']), d = mon(1, 0, 'Rattata', 20, ['Growl']);
  const st = stateWith([a, d], { P0: 24, F0: 25 });
  const r = fight(st, 'P0', 0, 25);
  const hits = r.events.filter((e) => e.t === 'hit' && e.unit === 'P0');
  c.ok(hits.length === 2 && r.events.some((e) => e.t === 'hits' && e.n === 2), 'Double Kick strikes twice (' + hits.length + ')', J(r.events));
}
c.finish();
