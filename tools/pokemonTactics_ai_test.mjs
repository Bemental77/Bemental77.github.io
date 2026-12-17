// tools/pokemonTactics_ai_test.mjs -- FOE AI TAGS (ai_tags.js through the foe_ai.js hook): a HOLD foe never moves in 50 turns; a ZONE group sleeps until a
// unit of yours enters its danger cells (or one of it is hurt) and not before; a BOSS / GUARD foe never leaves 1 cell of its anchor; a stranded foe (no
// path to you: Sprout Tower 2F) walks to the nearest cell of its own floor; CHARGE focuses fire; the same seed gives the same actions; the STATUS screen
// names the tag.
//   node tools/pokemonTactics_ai_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, quick, settle, campaignStage } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics ai');
const { step } = await tmod('sim.js');
const { createFoeAi } = await tmod('foe_ai.js');
const { stance, awake, stranded, tagOf } = await tmod('ai_tags.js');
const { dangerOf } = await tmod('danger.js');
const TR = await tmod('terrain.js');
const combat = quick.combat;
const man = (W, a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));

/** 50 turns: the player ends every turn, the foes act under `tags`; -> every command and the states after each foe command. */
function fifty(st, tags, turns = 50) {
  const log = [], states = [];
  for (let i = 0; i < 20000 && !st.over && st.turn <= turns; i++) {
    const cmd = st.phase === 0 ? { t: 'end' } : (createFoeAi({ seed: 3, tags }).nextCommands(st, combat)[0] || { t: 'end' });
    if (st.phase === 1) log.push(cmd);
    st = step(st, cmd, combat).state;
    if (st.phase === 1 || cmd.t !== 'end') states.push(st);
  }
  return { log, states, end: st };
}
const stageState = (id, seed = 1) => campaignStage(id, { seed, level: 9 }).inner.sim;
// [meet:stage] the ROM opening (the stage built without the rule feature 'meet': you at the entry, every group far off), the fixture for ZONE's
// 'asleep until you enter': under 'meet' you start a 3..4 walk from the nearest group, inside its danger cells, so that group is awake at once
const { RULE_FEATURES } = await tmod('sim.js');
const { newMember } = await tmod('progress.js');
const romOpening = (id, seed = 1) => { const f = RULE_FEATURES.filter((x) => x !== 'meet' && x !== 'win'); return G.stageGame(G.story.stages.findIndex((s) => s.id === id), 152, [152, 155, 158].map((sp) => newMember(quick.kit.pack, sp, 9)), {}, false, f).replay(seed, [], f).state; };

/** (F71) Every foe of a story stage can be met on foot: from the player's first unit, by the ROM step rule (terrain.js stepTo: ledges one way,
 *  heights, walls), some cell next to the foe is reachable, and so is a SEIZE / DEFEND mark. -> the stuck foe ids (and 'mark'). */
function stuckOf(sim) {
  const t = sim.terrain, p = sim.units.find((u) => u.side === 0), seen = new Set([p.cell]), q = [p.cell];
  while (q.length) { const x = q.shift(); for (const d of TR.DIRS) { const r = TR.stepTo(t, p, x, d); if (r && !seen.has(r.to)) { seen.add(r.to); q.push(r.to); } } }
  const near = (c) => seen.has(c) || TR.DIRS.some((d) => seen.has(TR.neighbor(t.w, t.h, c, d)));
  const out = sim.units.filter((u) => u.side === 1 && u.alive && !near(u.cell)).map((u) => u.id);
  if (sim.objective && Number.isInteger(sim.objective.cell) && !seen.has(sim.objective.cell)) out.push('mark');
  return out;
}
/* 0. (F71) every Johto story stage's foes and mark can be walked to from where you start */
for (const st of G.story.stages) { const stuck = stuckOf(stageState(st.id)); c.eq(stuck, [], 'stage ' + st.id + ': every foe (and the objective mark) can be met on foot from the deploy'); }


/* 1. HOLD never moves over 50 turns (Route 30, every trainer HOLD) */
{
  const st = stageState('route30');
  const r = fifty(st, { trainers: ['hold', 'hold', 'hold'] });
  c.ok(r.log.length > 50 && !r.log.some((x) => x.t === 'move'), 'HOLD: over 50 turns no foe ever moves (' + r.log.length + ' foe commands)');
}
/* 2. ZONE: asleep while you are out of its danger cells; awake once a unit of yours stands in them, or one of the group is hurt */
{
  const st = romOpening('route30');
  const tags = { trainers: ['zone', 'zone', 'zone'] };
  const foes = st.units.filter((u) => u.side === 1);
  const inDanger = (s, f) => { const d = new Set(dangerOf(s, f.id)); return s.units.some((u) => u.side === 0 && u.alive && d.has(u.cell)); };
  c.ok(foes.every((f) => !inDanger(st, f)), 'Route 30 (the ROM opening, no meet) starts with you outside every foe\'s danger cells');
  { const sm = stageState('route30'), fm = sm.units.filter((u) => u.side === 1); c.ok(fm.some((f) => inDanger(sm, f)) && fm.some((f) => !inDanger(sm, f)), 'Route 30 under meet: you start inside the nearest group\'s danger cells, outside a farther one\'s'); }
  c.ok(foes.every((f) => stance(st, f, tags).mode === 'hold'), 'ZONE: every group sleeps (holds) before you enter');
  const r = fifty(st, tags, 3);
  c.ok(!r.log.some((x) => x.t === 'move'), 'ZONE: while you stay away (3 turns of END TURN) nothing moves');
  // move one unit of yours into the first group's danger cells (by hand, as a walk would) -> that group wakes, the others still sleep
  const s2 = JSON.parse(JSON.stringify(st)), g0 = s2.units.find((u) => u.side === 1 && u.trainer === 0), d0 = dangerOf(s2, g0.id);
  const others = s2.units.filter((u) => u.side === 1 && u.trainer !== 0);
  const spot = d0.find((x) => !s2.units.some((u) => u.alive && u.cell === x) && others.every((o) => !dangerOf(s2, o.id).includes(x)));
  s2.units.find((u) => u.side === 0).cell = spot;
  c.ok(awake(s2, g0, tags) && stance(s2, g0, tags).mode === 'charge', 'ZONE: a unit of yours in its danger cells wakes the group (it charges)');
  c.ok(others.every((o) => !awake(s2, o, tags)), 'ZONE: the other groups (other trainers) still sleep');
  const s3 = JSON.parse(JSON.stringify(st)); s3.units.find((u) => u.side === 1 && u.trainer === 1).hp -= 1;
  c.ok(s3.units.filter((u) => u.side === 1 && u.trainer === 1).every((u) => awake(s3, u, tags)), 'ZONE: one of a group hurt wakes the whole group');
}
/* 3. BOSS / GUARD never leaves 1 cell of its anchor (Violet Gym: Falkner's party is BOSS) over 50 turns */
{
  const st = stageState('violet-gym');
  const tags = { trainers: ['zone', 'zone', 'boss'] }, W = st.terrain.w;
  const boss = st.units.filter((u) => u.side === 1 && u.trainer === 2);
  const lim = Object.fromEntries(boss.map((u) => [u.id, Math.max(1, man(W, u.cell, u.anchor))]));
  // wake the gym by putting the player right in front of the boss group, so it has every reason to chase
  const s2 = JSON.parse(JSON.stringify(st)), anc = boss[0].anchor, used = new Set(s2.units.filter((u) => u.side === 1).map((u) => u.cell));
  for (const p of s2.units.filter((u) => u.side === 0)) {
    const spot = s2.terrain.cls.findIndex((x, i) => (x === 'ground' || x === 'grass') && !used.has(i) && man(W, i, anc) >= 3 && man(W, i, anc) <= 4);
    if (spot >= 0) { p.cell = spot; used.add(spot); p.hp = p.maxHp; }
  }
  const r = fifty(s2, tags);
  const bossFights = r.log.filter((x) => x.t === 'fight' && lim[x.unit] !== undefined).length;
  c.ok(bossFights > 0, 'BOSS: with you 3-4 cells from its anchor it fights (' + bossFights + ' attacks) instead of only waiting');
  let worst = 0;
  for (const s of r.states) for (const u of s.units) if (lim[u.id] !== undefined && u.alive) worst = Math.max(worst, man(W, u.cell, u.anchor) - lim[u.id]);
  c.ok(worst <= 0, 'BOSS: over 50 turns no unit of Falkner\'s leaves 1 cell of its anchor (worst overshoot ' + worst + ')');
  c.eq(tagOf(boss[0], tags), 'boss', 'the tag reads boss');
}
/* 4. a stranded foe (no path to you) walks to the nearest cell of its own floor (the old Sprout Tower 2F deadlock: the stage now starts at the
   west ladder with the west sage only, RULES.md "Zones"; the test puts one of his party on the walled-off centre floor, where Sage Nico stood) */
{
  const st = JSON.parse(JSON.stringify(stageState('sprout2', 2)));
  const W0 = st.terrain.w, nico = [st.units.find((u) => u.side === 1 && u.trainer === 0)];
  nico[0].cell = 3 * W0 + 14;                                       // map (14, 3): the centre floor, no path to the west column
  const goal = stranded(st, nico[0]);
  c.ok(goal >= 0, 'Sprout 2F: a foe on the centre floor has no path to you (stranded), goal cell ' + goal);
  const tags = { trainers: ['zone'] };
  c.ok(stance(st, nico[0], tags).mode === 'charge', 'a stranded ZONE foe does not wait to be found');
  const W = st.terrain.w, before = man(W, nico[0].cell, goal);
  const r = fifty(st, tags, 4);
  const after = r.end.units.find((u) => u.id === nico[0].id);
  c.ok(!after.alive || man(W, after.cell, goal) < before, 'it walks toward that cell (' + before + ' -> ' + (after.alive ? man(W, after.cell, goal) : 'down') + ')');
}
/* 5. determinism + focus fire */
{
  const st = stageState('route30', 4), tags = { trainers: ['charge', 'charge', 'charge'] };
  const a = fifty(st, tags, 12), b = fifty(st, tags, 12);
  c.eq(J(a.log), J(b.log), 'the same seed and state give the same foe commands (' + a.log.length + ')');
  // focus fire: two equal targets, one already hurt -> the hurt one
  const { better } = await tmod('ai_tags.js');
  const s = JSON.parse(JSON.stringify(stageState('route30', 4))), W = s.terrain.w;
  const u = s.units.find((x) => x.side === 1 && x.moves.some((m) => m.kind === 'damage' && (m.target === 1 || m.target === 6)));
  const k = u.moves.findIndex((m) => m.kind === 'damage' && (m.target === 1 || m.target === 6));
  const mine = s.units.filter((x) => x.side === 0);
  const around = [u.cell - 1, u.cell + 1, u.cell - W, u.cell + W].filter((x) => s.terrain.cls[x] !== 'wall' && s.terrain.cls[x] !== 'ledge' && !s.units.some((o) => o.alive && o.cell === x && o.side === 1));
  mine[0].cell = around[0]; mine[1].cell = around[1]; mine[0].hp = mine[0].maxHp - 1;      // two targets; the first one already hurt
  const stc = { mode: 'charge' };
  const A = { score: 500, k, stop: u.cell, tc: around[0], exp: 300 }, B = { score: 500, k, stop: u.cell, tc: around[1], exp: 300 };
  c.ok(better(s, u, A, B, stc) && !better(s, u, B, A, stc), 'CHARGE focus fire: on an equal score the target already hurt is preferred');
  const hurtBoth = (h0, h1) => { mine[0].hp = h0; mine[1].hp = h1; };
  hurtBoth(mine[0].maxHp - 1, 4);
  c.ok(better(s, u, B, A, stc), 'CHARGE focus fire: both hurt -> the one left with the lowest HP after the hit');
  c.ok(!better(s, u, A, B, { mode: 'hold' }) && !better(s, u, B, A, { mode: 'hold' }), 'a non-charging stance keeps the first of equal candidates (today\'s order)');
}
/* 6. the STATUS screen names the tag */
{
  let cc = campaignStage('route30', { seed: 1 });
  const T = G.C.stage(cc).game.tactics;
  for (let i = 0; i < 6000 && T.busy(cc.inner); i++) cc = G.tick(cc).model;
  const f = cc.inner.sim.units.find((u) => u.side === 1);
  cc.inner.cursor = f.cell; cc = G.press(cc, 'x').model;
  c.eq(G.C.view(cc).inner.gx.ai, 'WAITS TILL PROVOKED', 'a story trainer\'s foe: STATUS reads its ZONE tag in plain words (WAITS TILL PROVOKED)');
  let q = settle(quick.tactics, quick.tactics.begin(1));
  q.cursor = q.sim.units.find((u) => u.side === 1).cell; q = quick.tactics.press(q, 'x').model;
  c.eq(quick.tactics.view(q).gx.ai, 'CHARGES AT YOU', 'the quick battle\'s foes: CHARGE in plain words (CHARGES AT YOU, today\'s behaviour)');
}
c.finish();
