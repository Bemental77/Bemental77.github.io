// tools/pokemonTactics_terrain_test.mjs -- TERRAIN BONUSES (terrain_fx.js, the combat.js hook, the forecast, the terrain window): for each class the
// forecast numbers are exactly what combat.resolve does over 200 seeds (the same draws: a miss exactly when the accuracy draw is at or over the
// forecast HIT; a hit's damage inside the forecast DMG range); the type extras; Flying ignores terrain; high ground; the window's words; frames.
//   node tools/pokemonTactics_terrain_test.mjs [--update]
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, quick, settle, campaignStage, frameHash, goldens, png } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics terrain');
const gold = goldens(process.argv.includes('--update'));
const { terrainFx, cellFx, FX } = await tmod('terrain_fx.js');
const { rand } = await tmod('sim.js');
const combat = quick.combat, pack = G.kit.pack;

const base = settle(quick.tactics, quick.tactics.begin(1)).sim;
const att = base.units.find((u) => u.side === 1), def0 = base.units.find((u) => u.side === 0 && !u.traits.flying);   // (the quick battle's foes all fly: a foe attacks a ground-walking unit of yours)
const mvId = att.moves.find((m) => m.kind === 'damage').id;
/** The base state with the defender's cell set to class `cls` (and elevations as given). */
function withClass(cls, eDef = 0, eAtt = 0, def = def0) {
  const s = JSON.parse(JSON.stringify(base));
  s.terrain.cls[def.cell] = cls; s.terrain.e[def.cell] = eDef; s.terrain.e[att.cell] = eAtt;
  return s;
}
const plain = combat.forecast(att, def0, mvId);
for (const [cls, eD, eA] of [['grass', 0, 0], ['sand', 0, 0], ['water', 0, 0], ['ground', 0, 0], ['ground', 4, 3]]) {
  const s = withClass(cls, eD, eA), d = s.units.find((u) => u.id === def0.id), a = s.units.find((u) => u.id === att.id);
  const f = combat.forecast(a, d, mvId, s), fx = terrainFx(s, d, a, combat.typesOf), tag = cls + (eD > eA ? ' (high ground)' : '');
  c.eq(f.hitPct, Math.max(0, Math.min(100, plain.hitPct - fx.avo)), tag + ': forecast HIT = plain HIT - AVO ' + fx.avo);
  let bad = 0, hits = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const s1 = { ...s, rng: seed }, s2 = { rng: seed };
    const r = combat.resolve(a, d, mvId, (n) => rand(s1, n), s);
    const want = f.hitPct < 100 ? rand(s2, 100) < f.hitPct : true;
    if (r.hit !== want) bad++;
    if (r.hit) { hits++; const lo = r.crit ? f.critMin : f.min, hi = r.crit ? f.critMax : f.max; if (r.damage < lo || r.damage > hi) bad++; }
  }
  c.ok(bad === 0 && hits > 0, tag + ': 200 seeds resolve exactly as the forecast says (hit iff draw < HIT ' + f.hitPct + ', damage in ' + f.min + '-' + f.max + '; ' + hits + ' hits)', bad + ' disagree');
}
// the numbers themselves (RULES.md)
{
  const grass = withClass('grass'), d = grass.units.find((u) => u.id === def0.id);
  const fx = terrainFx(grass, d, att, combat.typesOf), types = combat.typesOf(d);
  c.eq([fx.def, fx.avo], [FX.grass.def, FX.grass.avo + (types.some((t) => t === 'Bug' || t === 'Grass') ? FX.grass.typeAvo : 0)], 'grass: DEF 10, AVO 15 (+5 for a Bug or Grass foe)');
  const sand = cellFx(withClass('sand'), def0.cell, { ...d, species: pack.species.findIndex((sp) => sp && sp.types && sp.types.some((t) => pack.types[t] && pack.types[t].name === 'Rock')) }, combat.typesOf);
  c.eq([sand.def, sand.avo], [10, 5], 'sand: AVO 5, and a Rock type also DEF 10');
  const wat = cellFx(withClass('water'), def0.cell, { ...d, species: pack.species.findIndex((sp) => sp && sp.types && sp.types.some((t) => pack.types[t] && pack.types[t].name === 'Water')) }, combat.typesOf);
  c.eq([wat.def, wat.avo], [0, 30], 'water: AVO 10, a Water type +20');
  const hi = terrainFx(withClass('ground', 4, 3), d, att, combat.typesOf);
  c.eq([hi.def, hi.avo, hi.key], [10, 10, 'txHigh'], 'high ground: DEF 10, AVO 10 (the attacker\'s -10 HIT from below), the word HIGH');
  const any = terrainFx(withClass('ground', 15, 3), d, att, combat.typesOf);
  c.eq([any.def, any.avo], [0, 0], 'elevation 15 (the ROM\'s "any level") is never high ground');
  // Flying: no bonus
  const flyer = base.units.find((u) => u.traits && u.traits.flying);
  if (flyer) {
    const s = withClass('grass', 0, 0, flyer), fl = s.units.find((u) => u.id === flyer.id), a2 = s.units.find((u) => u.side !== flyer.side);
    const mv2 = a2.moves.find((m) => m.kind === 'damage').id;
    // (rules version 3) compared with the same state on plain ground, not with no state: with a state the forecast also counts the rules-version-3
    // modifiers (a both-foes move that will hit two units does 3/4 to each), which have nothing to do with the terrain
    const g0 = withClass('ground', 0, 0, flyer), fl0 = g0.units.find((u) => u.id === flyer.id), a20 = g0.units.find((u) => u.id === a2.id);
    c.eq(J(combat.forecast(a2, fl, mv2, s)), J(combat.forecast(a20, fl0, mv2, g0)), 'a Flying unit on tall grass gets no terrain bonus (' + G.kit.pack.species[fl.species].name + ')');
  } else c.ok(false, 'a Flying unit exists in the quick battle');
  // a sure-hit move (accuracy 0) still never misses
  const sureId = pack.moves.findIndex((m) => m && m.accuracy === 0 && m.power > 0 && m.category !== 2);
  if (sureId > 0) { const a3 = { ...att, moves: [...att.moves] }; c.eq(combat.forecast(a3, d, sureId, grass).hitPct, 100, 'a move that cannot miss (accuracy 0) ignores AVO'); }
}
/* the terrain window + the forecast marker, in the picture */
{
  let cc = campaignStage('route30', { seed: 9 });
  const T = G.C.stage(cc).game.tactics;
  for (let i = 0; i < 6000 && T.busy(cc.inner); i++) cc = G.tick(cc).model;
  const s = cc.inner.sim, grass = s.terrain.cls.findIndex((x, i) => x === 'grass' && !s.units.some((u) => u.alive && u.cell === i));
  cc.inner.cursor = grass;
  cc = G.tick(cc).model;
  const v = G.C.view(cc).inner;
  c.ok(v.gx && v.gx.terrain && v.gx.terrain.name === 'GRASS' && v.gx.terrain.def === 'DEF 10' && v.gx.terrain.avo === 'AVO 15', 'the terrain window on a grass cell: GRASS, DEF 10, AVO 15', J(v.gx && v.gx.terrain));
  const f = G.render(cc); gold.check(c, 'terrain-window', frameHash(f)); console.log('png', png(f, 'terrain_window'));
  // the forecast against a foe standing in grass: HIT and DMG include the terrain, and "+15" sits by the HIT
  const T2 = quick.tactics;
  let q = settle(T2, T2.begin(1));
  const sim = q.sim, me = sim.units.find((u) => u.side === 0), foe = sim.units.find((u) => u.side === 1), W = sim.terrain.w;
  foe.traits = { ...foe.traits, flying: false };          // (a test-only grounded foe: the quick battle's foes all fly, and Flying ignores terrain)
  const k = me.moves.findIndex((mv) => mv.kind === 'damage' && (mv.target === 1 || mv.target === 6));
  const next = [foe.cell - 1, foe.cell + 1, foe.cell - W, foe.cell + W].find((x) => x >= 0 && sim.terrain.cls[x] !== 'wall' && sim.terrain.cls[x] !== 'ledge' && !sim.units.some((u) => u.alive && u.cell === x));
  sim.terrain.cls[foe.cell] = 'grass';
  foe.face = (await tmod('facing.js')).faceToward(W, foe.cell, next);   // [fh] the foe looks at the attacker: a FRONT attack, where the terrain AVO counts (facing.js: from the back it does not)
  me.cell = next; me.moved = true;
  q.sel = { unit: me.id, stops: [next], strike: [], moved: true }; q.target = { move: k, cells: [foe.cell], i: 0 }; q.mode = 'forecast'; q.menu = { cursor: 0 }; q.cursor = foe.cell;
  q = T2.tick(q).model;
  const vf = T2.view(q).forecast;
  const f0 = combat.forecast(me, foe, me.moves[k].id, sim);
  c.ok(vf && vf.left.hit === f0.hitPct && vf.left.terr >= 15 && vf.left.dmg[0] === f0.min && vf.left.dmg[1] === f0.max, 'the forecast shows HIT ' + (vf && vf.left.hit) + ' and DMG with the grass in them, and the +' + (vf && vf.left.terr) + ' marker', J(vf && vf.left));
  const ff = quick.screen.render(T2.view(q)); gold.check(c, 'forecast-terrain', frameHash(ff)); console.log('png', png(ff, 'forecast_terrain'));
}
gold.write();
c.finish();
