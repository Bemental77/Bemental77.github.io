// tools/pokemonTactics_genre_campaign_test.mjs -- THE WHOLE CAMPAIGN, SCRIPTED, END TO END (genre track): on 3 run seeds, NEW GAME -> a starter -> every
// story stage in order through the real campaign state machine (world map walk, DEPLOY, BEGIN, the scripted player's button presses at the default
// SPEED 2x, the story / EXP / recruit screens), a lost or timed-out stage retried. Every battle must END (won, lost, or TIME UP) inside the step cap:
// a battle that does not is a hang. Prints every stage's outcome and turn count.
//   node tools/pokemonTactics_genre_campaign_test.mjs [seeds=1,2,3]
import { makeCounter, J } from './pokemonTactics_lib.mjs';
import { G, campaignStage, playCampaignStage } from './pokemonTactics_genre_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics genre campaign');
const { C, story } = G;
const seeds = (process.argv[2] || '1,2,3').split(',').map(Number);
const CAP = 400000, TRIES = 8;
function walkTo(m, id) {
  const n = G.region.nodes.find((x) => x.id === id);
  m = C.pointer(m, { kind: 'click', x: n.cx, y: n.cy }).model;
  for (let i = 0; i < 600 && m.scene === 'world' && m.walk; i++) m = C.tick(m).model;
  return m;
}
for (const seed of seeds) {
  let m = C.init({ seed });
  const P = (a) => { const r = C.press(m, a); m = r.model; return r; };
  P('a');                                                          // NEW GAME
  if (m.scene === 'zone') P('a'); if (m.scene === 'fmode') P('a');   /* [trackA:fainting] CASUAL */                                  // (zones) CHOOSE A STARTING ZONE: JOHTO (the first row)
  const starter = (seed - 1) % 3;
  while (m.cur !== starter) P('right');
  P('a'); P('a');                                                  // choose, YES
  const out = [];
  let hang = false, gaveUp = false;
  while (m.run.cleared < story.stages.length && !hang && !gaveUp) {
    const idx = m.run.cleared, node = G.region.nodes[C.nodeOfStage(idx)].id;
    let tries = 0, won = false;
    while (!won && tries < TRIES) {
      tries++;
      for (let i = 0; i < 200 && m.scene !== 'world'; i++) P('a');
      if (m.run.at !== node) m = walkTo(m, node); else P('a');    // arriving opens the node's menu; already there: A opens it
      if (m.scene === 'world' && m.wmenu) { const rows = C.menuRows(m, m.wsel); m.wmenu.cursor = Math.max(0, rows.findIndex((r) => r.stage === idx)); P('a'); }
      for (let g = 0; g < 20 && m.scene === 'deploy' && m.cur !== m.run.roster.length; g++) P('right');
      if (m.scene === 'deploy') P('a');
      if (m.scene !== 'battle') { c.ok(false, 'seed ' + seed + ' stage ' + idx + ': BEGIN did not start a battle (scene ' + m.scene + ')'); gaveUp = true; break; }
      const p = makePlayer(C.stage(m).game);
      let steps = 0, turn = 0, how = null;
      for (; steps < CAP && m.scene === 'battle'; steps++) {
        const k = p.next(m.inner);
        const r = k === 'tick' || k === null ? C.tick(m) : C.press(m, k);
        m = r.model; if (m.inner && m.inner.sim) turn = m.inner.sim.turn;
        for (const e of r.effects) if (e.type === 'won' || e.type === 'lost' || e.type === 'retreated') how = e.type + (e.why ? ':' + e.why : '');
      }
      if (m.scene === 'battle') { hang = true; c.ok(false, 'seed ' + seed + ' ' + story.stages[idx].id + ' try ' + tries + ': the battle did not end in ' + CAP + ' steps (turn ' + turn + ')'); break; }
      out.push(story.stages[idx].id + ' ' + how + ' t' + turn);
      won = how === 'won';
      for (let i = 0; i < 200 && m.scene !== 'world'; i++) P('a');  // the story line, EXP, evolution, recruit (the first option), spoils
    }
    if (!won && !hang && !gaveUp) gaveUp = true;
  }
  console.log('seed ' + seed + ': ' + out.join(', '));
  c.ok(!hang, 'seed ' + seed + ': no battle hung (' + out.length + ' battles)');
  // (not a pass/fail: the scripted player is greedy, and at fa7806ff it lost Route 30 on every try too; recorded for the report)
  console.log('seed ' + seed + ': the run cleared ' + m.run.cleared + '/' + story.stages.length + ' stages' + (gaveUp ? ' (stopped after ' + TRIES + ' tries at ' + story.stages[m.run.cleared].id + ')' : ''));
}
/* every stage in order, each entered with the three starters at the stage's highest foe level + 2: every battle ENDS (won, lost or TIME UP) */
for (const seed of seeds) {
  const out = [];
  for (let i = 0; i < story.stages.length; i++) {
    const probe = campaignStage(i, { seed });
    const lv = Math.min(100, Math.max(...probe.inner.sim.units.filter((u) => u.side === 1).map((u) => u.level | 0)) + 2);
    const r = playCampaignStage(campaignStage(i, { seed, level: lv }), { maxSteps: CAP });
    const how = r.effects.filter((e) => ['won', 'lost', 'retreated'].includes(e.type)).map((e) => e.type + (e.why ? ':' + e.why : '')).join('/');
    const t = r.c.inner && r.c.inner.sim ? r.c.inner.sim.turn : '-';
    out.push(story.stages[i].id + ' L' + lv + ' ' + (how || 'none') + ' (' + r.steps + ' steps)');
    c.ok(r.c.scene !== 'battle' && how.length > 0, 'seed ' + seed + ' ' + story.stages[i].id + ' at L' + lv + ': the battle ends (' + (how || 'still running at turn ' + t) + ')');
  }
  console.log('seed ' + seed + ' stage by stage: ' + out.join(', '));
}
c.finish();
