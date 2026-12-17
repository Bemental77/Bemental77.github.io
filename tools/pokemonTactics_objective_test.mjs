// tools/pokemonTactics_objective_test.mjs -- CHAPTER OBJECTIVES (objective.js, the sim.js hook, genre_stage.js, the banner and the STATUS panel): a
// scripted win and a scripted loss for each kind through sim.step; a state with no objective is a rout (old saves); versus has none; the manifest's
// content (Violet Gym and Sprout 3F: DEFEAT the leader's ace, played as a ROUT under 'rout'; Route 31: SURVIVE 6 with 2 extra wild Pokemon; Route 30: 4 foes); the banner and the panel.
//   node tools/pokemonTactics_objective_test.mjs [--update]
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, quick, settle, campaignStage, playCampaignStage, frameHash, goldens, png } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics objective');
const gold = goldens(process.argv.includes('--update'));
const { createState, step, canonicalJSON } = await tmod('sim.js');
const { check, kindOf, resolve } = await tmod('objective.js');
const { createFoeAi } = await tmod('foe_ai.js');
const combat = quick.combat, S = quick.stage, U = quick.units;
const mk = (objective) => createState({ seed: 11, raw: S.raw, anchors: S.anchors, units: U, objective });
/** Run the stage: the player's side by `mine(state)` -> command, the foes by foe_ai.js; until over or `turns`. */
function run(st, mine, turns = 40) {
  const ai = createFoeAi({ seed: 11 });
  for (let i = 0; i < 4000 && !st.over && st.turn <= turns; i++) {
    const cmd = st.phase === 0 ? mine(st) : (ai.nextCommands(st, combat)[0] || { t: 'end' });
    st = step(st, cmd, combat).state;
  }
  return st;
}
const endTurn = () => ({ t: 'end' });
/** [blockers:rout] campaign model `cc` as a battle saved before the rule feature 'rout' (v1.0.5): the same stage begun under its features minus 'rout' */
function savedBeforeRout(cc) {
  cc.battle.feat = cc.battle.feat.filter((f) => f !== 'rout');
  cc.inner = G.C.stage(cc).game.tactics.begin(cc.battle.seed, { seed: cc.battle.seed });
  return cc;
}

/* 1. absent = rout; versus untouched */
{
  const st = mk(null);
  c.ok(!('objective' in st) && kindOf(st.objective) === 'rout' && check(st, 'cmd') === null, 'no objective: the state has no objective key and plays as a rout (old saves migrate unchanged)');
  c.eq(canonicalJSON(mk({ kind: 'rout' })), canonicalJSON(st), '{ kind: rout } is the same state as none');
  const vs = quick.tactics;           // versus builds model.js with env.versus and no objective: its state carries none
  c.ok(!('objective' in settle(vs, vs.begin(2)).sim), 'the quick battle (and versus, which has no objective) keep a state with no objective');
}
/* 2. survive: win at the start of player phase turns+1; loss when routed */
{
  const st = run(mk({ kind: 'survive', turns: 2 }), endTurn);
  c.ok(st.over && st.over.winner === 0 && st.turn === 3, 'survive 2: ending every turn, the player wins at the start of turn 3', J({ over: st.over, turn: st.turn }));
  const weak = mk({ kind: 'survive', turns: 30 });
  for (const u of weak.units) if (u.side === 0) u.hp = 1;
  const lost = run(weak, endTurn, 30);
  c.ok(lost.over && lost.over.winner === 1, 'survive 30 at 1 HP: routed, the player loses', J(lost.over));
}
/* 3. defend: a foe on the mark at a phase end loses; holding it `turns` wins */
{
  const st0 = mk({ kind: 'defend', cell: -1, turns: 1 });
  const foeCell = st0.units.find((u) => u.side === 1).cell;
  const lose = step(mk({ kind: 'defend', cell: foeCell, turns: 5 }), { t: 'end' }, combat).state;
  c.ok(lose.over && lose.over.winner === 1, 'defend: a foe stands on the mark when the phase ends -> the player loses');
  const far = st0.terrain.cls.findIndex((x, i) => x === 'ground' && !st0.units.some((u) => u.cell === i) && Math.abs((i % st0.terrain.w) - (foeCell % st0.terrain.w)) > 12);
  const win = run(mk({ kind: 'defend', cell: far >= 0 ? far : 0, turns: 1 }), endTurn);
  c.ok(win.over && win.over.winner === 0 && win.turn === 2, 'defend 1: the mark held through turn 1 -> the player wins at the start of turn 2', J({ over: win.over, turn: win.turn }));
}
/* 4. seize: a unit of yours ends its action on the mark wins; routed loses */
{
  const st = mk({ kind: 'seize', cell: -1 });
  const p = st.units.find((u) => u.side === 0);
  const won = step(mk({ kind: 'seize', cell: p.cell }), { t: 'wait', unit: p.id }, combat).state;
  c.ok(won.over && won.over.winner === 0, 'seize: a unit waits on the mark -> the player wins');
  const moved = step(mk({ kind: 'seize', cell: p.cell }), { t: 'end' }, combat).state;
  c.ok(moved.over && moved.over.winner === 0, 'seize: END TURN with a unit standing on the mark also ends its action there -> win');
  const weak = mk({ kind: 'seize', cell: 0 });
  for (const u of weak.units) if (u.side === 0) u.hp = 1;
  const lost = run(weak, endTurn, 30);
  c.ok(lost.over && lost.over.winner === 1, 'seize, routed: the player loses', J(lost.over));
}
/* 5. boss: the tagged foe down wins at once (the others still standing); routed loses */
{
  const boss = U.filter((u) => u.side === 1).slice(-1)[0];
  const st = mk({ kind: 'boss', unit: boss.id });
  st.units.find((u) => u.id === boss.id).hp = 1;
  // a unit of yours next to the boss strikes it: find a contact move and put it beside
  const me = st.units.find((u) => u.side === 0), W = st.terrain.w, b = st.units.find((u) => u.id === boss.id);
  const k = me.moves.findIndex((m) => m.kind === 'damage' && (m.target === 1 || m.target === 6));
  me.cell = [b.cell - 1, b.cell + 1, b.cell - W, b.cell + W].find((x) => st.terrain.cls[x] !== 'wall' && st.terrain.cls[x] !== 'ledge' && !st.units.some((u) => u.cell === x));
  let won = null;
  for (let seed = 1; seed < 40 && !won; seed++) { const s2 = { ...JSON.parse(JSON.stringify(st)), rng: seed }; const r = step(s2, { t: 'fight', unit: me.id, move: k, target: b.cell }, combat).state; if (r.over) won = r; }
  c.ok(won && won.over.winner === 0 && won.units.filter((u) => u.side === 1 && u.alive).length > 0, 'boss: the boss falls -> the player wins with other foes still standing', J(won && won.over));
  const weak = mk({ kind: 'boss', unit: boss.id });
  for (const u of weak.units) if (u.side === 0) u.hp = 1;
  const lost = run(weak, endTurn, 30);
  c.ok(lost.over && lost.over.winner === 1, 'boss, routed: the player loses', J(lost.over));
}
/* 6. the content: the manifest's objectives, the boss names, Route 30's 4 foes, Route 31's 2 extra wild Pokemon */
{
  // [blockers:rout] v1.0.5: a NEW battle on a DEFEAT stage is a ROUT (every foe down); a battle saved before the rule feature 'rout' keeps its DEFEAT
  const vn = campaignStage('violet-gym', { seed: 1 });
  c.ok(!vn.inner.sim.objective && G.C.stage(vn).game.env.bossName === null, 'Violet Gym, a new battle: ROUT (no boss objective, no boss name)', J(vn.inner.sim.objective));
  const sn = campaignStage('sprout3', { seed: 1 });
  c.ok(!sn.inner.sim.objective && G.C.stage(sn).game.env.bossName === null, 'Sprout Tower 3F, a new battle: ROUT', J(sn.inner.sim.objective));
  const vg = savedBeforeRout(campaignStage('violet-gym', { seed: 1 })), sg = G.C.stage(vg).game;
  const ob = vg.inner.sim.objective, boss = vg.inner.sim.units.find((u) => u.id === ob.unit);
  c.eq([ob.kind, G.kit.pack.species[boss.species].name, sg.env.bossName], ['boss', 'Pidgeotto', 'Falkner'], 'Violet Gym saved before rout: DEFEAT Falkner (his Pidgeotto is the boss), names from the ROM');
  const s3 = savedBeforeRout(campaignStage('sprout3', { seed: 1 })), s3g = G.C.stage(s3).game, b3 = s3.inner.sim.units.find((u) => u.id === s3.inner.sim.objective.unit);
  c.ok(s3.inner.sim.objective.kind === 'boss' && /Li$/.test(s3g.env.bossName) && b3.trainer === 3, 'Sprout Tower 3F saved before rout: DEFEAT ' + s3g.env.bossName + ' (' + G.kit.pack.species[b3.species].name + ')');
  const r31 = campaignStage('route31', { seed: 1 });
  c.eq(J(r31.inner.sim.objective), J({ kind: 'survive', turns: 6 }), 'Route 31: SURVIVE 6 TURNS');
  c.eq(r31.inner.sim.units.filter((u) => u.side === 1).length, 4, 'Route 31: the trainer\'s 2 + 2 wild Pokemon from the route\'s ROM land table');
  const r30 = campaignStage('route30', { seed: 1 });
  c.ok(!r30.inner.sim.objective && r30.inner.sim.units.filter((u) => u.side === 1).length === 3, 'Route 30: a rout of 3 foes (curve.js: foeCap 3; the manifest\'s own cap is 4)');   // [curve]
  c.eq(J(resolve({ kind: 'boss', trainer: 0 }, [{ id: 'F0', side: 1, trainer: 0 }, { id: 'F1', side: 1, trainer: 0 }, { id: 'F2', side: 1, trainer: 1 }])), J({ kind: 'boss', unit: 'F1' }), 'resolve: the boss is the trainer\'s last party member');
  // the banner at the start (scaled by SPEED) and the STATUS panel
  let cc = campaignStage('route31', { seed: 2, speed: '1x' });
  let seen = null, frames = 0;
  for (let i = 0; i < 5000 && cc.scene === 'battle'; i++) {
    const a = cc.inner.cur;
    if (a && a.k === 'gxObjective') { frames++; if (!seen && a.t === 20) { seen = G.C.view(cc).inner.gx.banner; const f = G.render(cc); gold.check(c, 'objective-banner', frameHash(f)); console.log('png', png(f, 'objective_banner')); } }
    if (!G.C.stage(cc).game.tactics.busy(cc.inner)) break;
    cc = G.tick(cc).model;
  }
  c.eq(J(seen && seen.lines), J(['SURVIVE 6 TURNS', 'TURN 1/6']), 'the battle opens with the objective banner: SURVIVE 6 TURNS, TURN 1/6 (a survive stage counts its own turns)');
  c.ok(frames >= 70 && frames <= 74, 'at 1x it holds 72 frames (' + frames + ')');
  cc = G.press(cc, 'start').model;
  const rows = G.C.view(cc).inner.menu.rows;
  cc.inner.menu.cursor = rows.findIndex((r) => r.id === 'gxStatus');
  cc = G.press(cc, 'a').model;
  const p = G.C.view(cc).inner.gx.panel;
  c.ok(p && p.line === 'SURVIVE 6 TURNS' && p.turn === 'TURN 1/6' && p.ally === 'ALLY 3' && p.foe === 'FOE 4', 'STATUS: the objective, TURN 1/6, ALLY 3, FOE 4', J(p && { line: p.line, turn: p.turn, ally: p.ally, foe: p.foe }));
  c.ok(p && p.speed.length === 7 && p.speed.every((r, i) => i === 0 || p.speed[i - 1].spe >= r.spe), 'STATUS: every unit by Speed, fastest first');
  const f = G.render(cc); gold.check(c, 'status-panel', frameHash(f)); console.log('png', png(f, 'status_panel'));
  const statusOf = (gym) => {
    const T = G.C.stage(gym).game.tactics;
    for (let i = 0; i < 6000 && T.busy(gym.inner); i++) gym = G.tick(gym).model;
    gym = G.press(gym, 'start').model; gym.inner.menu.cursor = G.C.view(gym).inner.menu.rows.findIndex((r) => r.id === 'gxStatus'); gym = G.press(gym, 'a').model;
    return gym;
  };
  const gn = statusOf(campaignStage('violet-gym', { seed: 1 })), pn = G.C.view(gn).inner.gx.panel;
  c.ok(pn && pn.line === 'DEFEAT ALL FOES' && !pn.boss, 'Violet Gym STATUS, a new battle: DEFEAT ALL FOES, no boss (every Pokemon must faint)', J(pn && { line: pn.line, boss: pn.boss }));
  const gym = statusOf(savedBeforeRout(campaignStage('violet-gym', { seed: 1 })));
  const pg = G.C.view(gym).inner.gx.panel;
  c.ok(pg && pg.line === 'DEFEAT' && pg.boss && pg.boss.name === 'Falkner' && pg.boss.mon === 'Pidgeotto', 'Violet Gym STATUS saved before rout: DEFEAT Falkner, Pidgeotto (the ROM trainer\'s and species\' names)');
  const fg = G.render(gym); gold.check(c, 'status-panel-boss', frameHash(fg)); console.log('png', png(fg, 'status_panel_boss'));
  // Route 31 played: it ends by turn 7 (survive) or earlier (rout)
  const r = playCampaignStage(campaignStage('route31', { seed: 3, level: 9 }));
  const out = r.effects.filter((e) => e.type === 'won' || e.type === 'lost');
  c.ok(out.length === 1 && out[0].type === 'won', 'Route 31 L9 scripted: won (' + J(out) + ')');
}
gold.write();
c.finish();
