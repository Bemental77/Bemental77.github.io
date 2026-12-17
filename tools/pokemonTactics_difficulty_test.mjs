// tools/pokemonTactics_difficulty_test.mjs -- THE EARLY-STAGE DIFFICULTY CURVE (curve.js, rules feature 'curve'; RULES.md "Difficulty curve").
// 1. The curve's stage compositions, on (a new battle) and off (a battle saved before the curve: the manifest's own stage).
// 2. The measurement the curve was tuned on: the whole Johto campaign through the real campaign state machine with the scripted player, each starter,
//    up to TRIES tries a stage, a Center visit before each try (the roster at full HP: what the CENTER row does, campaign.js) -- "a reasonable player"
//    (the scripted player never heals by itself). Prints every battle; passes when every starter clears the first four stages (the early chapters),
//    and no early stage after the two prologue duels is won by every starter on every first try in fewer than 6 turns (not trivial).
//    (integrated v1 + catch) RECRUIT ONE is retired under the rule feature 'catch': the reasonable player now CATCHES one Pokemon on the route of
//    each stage it wins (the route's first ROM encounter slot at its lowest level -- what a throw there brings in; the THROW itself is
//    pokemonTactics_catch_test.mjs's), so the roster grows as it did with a recruit. Without 'catch' the campaign's own recruit screen is used.
//   node tools/pokemonTactics_difficulty_test.mjs [seeds=1] [tries=4]
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, pack, campaignStage } from './pokemonTactics_genre_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics difficulty');
const { CURVE } = await tmod('curve.js');
const { RULE_FEATURES } = await tmod('sim.js');
const { newMember, MAX_ROSTER } = await tmod('progress.js');
const caughtLog = [];
const { C, story } = G;
const seeds = (process.argv[2] || '1').split(',').map(Number), TRIES = +(process.argv[3] || 4), CAP = 400000, EARLY = 4, DUELS = 2;   // (save schema 8) the two prologue duels -- the friend at New Bark, the rival at Cherrygrove -- then Routes 30 and 31

/* 1. compositions */
c.ok(RULE_FEATURES.includes('curve'), 'this build plays the curve (RULE_FEATURES ' + J(RULE_FEATURES) + ')');
const idxOf = (id) => story.stages.findIndex((s) => s.id === id);
const roster = [152, 155, 158].map((sp) => ({ ...newMember(pack, sp, 9), held: 0 }));
const foesOf = (g) => g.units.filter((u) => u.side === 1 && !u.extra);   // (integrated) the curve sets the TRAINERS' levels; a stage's extraWild Pokemon (genre_stage.js u.extra, e.g. sprout2's two since rules v3) keep their ROM land levels
for (const id of Object.keys(CURVE.johto)) {
  const i = idxOf(id), p0 = CURVE.johto[id], p = p0.act && RULE_FEATURES.includes('act') ? { ...p0, ...p0.act } : p0;   // (integrated) the patch a new game plays: its `act` overrides under 'act'
  const on = G.stageGame(i, 155, roster, {}, false, RULE_FEATURES), off = G.stageGame(i, 155, roster, {}, false, []);
  const fo = foesOf(on), ff = foesOf(off);
  if (p.foeCap) c.eq(fo.length, Math.min(p.foeCap, ff.length), id + ': foeCap ' + p.foeCap + ' (without the curve: ' + ff.length + ' foes)');
  if (p.levels) c.ok(fo.every((u) => u.level >= p.levels[0] && u.level <= p.levels[1]) && Math.max(...fo.map((u) => u.level)) === p.levels[1], id + ': foe levels inside ' + J(p.levels) + ' (' + J(fo.map((u) => u.level)) + '; without: ' + J(ff.map((u) => u.level)) + ')');
  if (p.ai) c.ok(p.ai.every((t, k) => !t || on.env.aiTags.trainers[k] === t), id + ': AI tags ' + J(on.env.aiTags.trainers) + ' (without: ' + J(off.env.aiTags.trainers) + ')');
  // [blockers:rout] a DEFEAT (boss) stage is played as a ROUT under 'rout' (v1.0.5): its objective is none (every foe down); the rest are the stage's own
  const bossRout = off.env.objective && off.env.objective.kind === 'boss' && RULE_FEATURES.includes('rout') && on.env.objective === null;
  c.ok(bossRout || J(on.env.objective) === J(off.env.objective) || (on.env.objective && off.env.objective && on.env.objective.kind === off.env.objective.kind), id + ': the objective is the stage\'s own (' + J(on.env.objective && on.env.objective.kind) + (bossRout ? ', DEFEAT played as ROUT' : '') + ')');
}
c.eq(foesOf(campaignStage('route30', { seed: 1 }).inner.sim).length, 3, 'a new campaign battle on Route 30 is the curve\'s (3 foes)');

/* 2. the measurement */
function walkTo(m, id) { const n = G.region.nodes.find((x) => x.id === id); m = C.pointer(m, { kind: 'click', x: n.cx, y: n.cy }).model; for (let i = 0; i < 600 && m.scene === 'world' && m.walk; i++) m = C.tick(m).model; return m; }
const firstTry = {};                                      // stage id -> [turns of each first-try win]
const cleared = [];
for (const seed of seeds) for (let starter = 0; starter < 3; starter++) {
  let m = C.init({ seed });
  const P = (a) => { const r = C.press(m, a); m = r.model; return r; };
  P('a'); if (m.scene === 'zone') P('a'); if (m.scene === 'fmode') P('a');
  while (m.cur !== starter) P('right');
  P('a'); P('a');
  const out = [];
  let gaveUp = false;
  while (m.run.cleared < story.stages.length && !gaveUp) {
    const idx = m.run.cleared, node = G.region.nodes[C.nodeOfStage(idx)].id;
    let tries = 0, won = false;
    while (!won && tries < TRIES) {
      tries++;
      for (let i = 0; i < 200 && m.scene !== 'world'; i++) P('a');
      for (const mb of m.run.roster) delete mb.hp;             // the Center (campaign.js 'center': the same line)
      if (m.run.at !== node) m = walkTo(m, node); else P('a');
      if (m.scene === 'world' && m.wmenu) { const rows = C.menuRows(m, m.wsel); m.wmenu.cursor = Math.max(0, rows.findIndex((r) => r.stage === idx)); P('a'); }
      for (let g = 0; g < 20 && m.scene === 'deploy' && m.cur !== m.run.roster.length; g++) P('right');
      if (m.scene === 'deploy') P('a');
      if (m.scene !== 'battle') { c.ok(false, 'seed ' + seed + ' starter ' + starter + ': BEGIN did not start ' + story.stages[idx].id); gaveUp = true; break; }
      const team = m.run.roster.map((x) => 'L' + x.level).join('/');
      const p = makePlayer(C.stage(m).game);
      let how = null, turn = 0;
      for (let s = 0; s < CAP && m.scene === 'battle'; s++) { const k = p.next(m.inner); const r = k === 'tick' || k === null ? C.tick(m) : C.press(m, k); m = r.model; if (m.inner && m.inner.sim) turn = m.inner.sim.turn; for (const e of r.effects) if (e.type === 'won' || e.type === 'lost' || e.type === 'retreated') how = e.type + (e.why ? ':' + e.why : ''); }
      out.push(story.stages[idx].id + ' ' + how + ' t' + turn + ' (' + team + ')');
      won = how === 'won';
      if (won && RULE_FEATURES.includes('catch')) {                  // (integrated) the catch a reasonable player makes on this route (see the header)
        const n = G.region.nodes[C.nodeOfStage(idx)], sl = n.wild && n.wild.slots && n.wild.slots[0];
        if (sl && m.run.roster.length < MAX_ROSTER) { m.run.roster.push({ ...newMember(pack, sl.species, sl.min), held: 0 }); caughtLog.push(story.stages[idx].id + ': caught ' + sl.species + ' L' + sl.min); }
      }
      if (won && tries === 1) (firstTry[story.stages[idx].id] = firstTry[story.stages[idx].id] || []).push(turn);
      for (let i = 0; i < 200 && m.scene !== 'world'; i++) P('a');
    }
    if (!won) gaveUp = true;
  }
  cleared.push(m.run.cleared);
  console.log('seed ' + seed + ' starter ' + story.starters[starter].species + ': cleared ' + m.run.cleared + '/' + story.stages.length + '\n  ' + out.join('\n  '));
  c.ok(m.run.cleared >= EARLY, 'seed ' + seed + ' starter ' + story.starters[starter].species + ': the first ' + EARLY + ' stages are cleared (' + m.run.cleared + '/' + story.stages.length + ')');
}
for (const id of story.stages.slice(DUELS, EARLY).map((s) => s.id)) {   // (the friend's and the rival's battles are the prologue duels: one Pokemon each)
  const t = firstTry[id] || [];
  const runs = seeds.length * 3;
  c.ok(!(t.length === runs && t.every((x) => x < 6)), id + ': not trivial (first-try wins ' + t.length + '/' + runs + ', turns ' + J(t) + ')');
}
console.log('cleared per run: ' + J(cleared) + (caughtLog.length ? '; catches: ' + caughtLog.join(', ') : ''));

/* 3. [v2] Kanto (Ultra Violet): the Route 22 rival right after the lab, the run's lone starter at L6 -- the curve's levels, and the chapter walked and
 *    the battle fought once (no retry) through the story driver, 3 starters x seeds 1-4 (RULES.md: 0/12 at the ROM's L9, 11/12 with the curve) */
{
  const { buildStoryGame, makeDriver, ZONE } = await import('./pokemonTactics_story_lib.mjs');
  const KG = await buildStoryGame();
  if (!KG) console.log('SKIP Kanto: no Ultra Violet ROM');
  else {
    const { makeWalker } = await import('./pokemonTactics_story_walk.mjs');
    const R = KG.regions[ZONE], K = makeWalker(KG), i = R.story.stages.findIndex((s) => s.id === 'route22-rival'), p0 = CURVE[ZONE]['route22-rival'], p = p0.act && RULE_FEATURES.includes('act') ? { ...p0, ...p0.act } : p0;   // (v2 + v1 merge) the patch a new game plays
    c.eq(i, 1, 'kanto-uv: the Route 22 rival is stage 1 (right after the lab)');
    for (const st of [1, 4, 7]) {
      const on = foesOf(R.stageGame(i, st, [newMember(R.pack, st, 6)], {}, false, RULE_FEATURES)), off = foesOf(R.stageGame(i, st, [newMember(R.pack, st, 6)], {}, false, []));
      c.eq(on.map((u) => u.level), [p.levels[1], p.levels[1]], 'kanto-uv route22-rival, starter ' + st + ': both foes at L' + p.levels[1] + ' (without the curve: ' + J(off.map((u) => u.level)) + ')');
    }
    let won = 0;
    for (const starter of [1, 4, 7]) for (const seed of [1, 2, 3, 4]) {
      const d = makeDriver(KG, seed);
      const save = { v: 4, kind: 'tactics.campaign', run: { starter, roster: [newMember(R.pack, starter, 6)], cleared: 1, at: 'viridian', bag: {}, region: ZONE }, battle: null, at: 1 };
      d.c = KG.C.init({ seed, saved: (await tmod('progress.js')).decodeSave(R.pack, JSON.stringify(save), KG.story.stages.length, KG.saveWorld) });
      d.press('a'); d.card();
      const f0 = d.fight; d.fight = () => f0(0);
      K.playStory(d, { last: 'old-man', log: [] });
      const ok = d.c.run.cleared >= 2; won += ok ? 1 : 0;
      console.log('kanto-uv route22-rival: starter ' + starter + ' L6 seed ' + seed + ': ' + (ok ? 'won' : 'lost (' + d.c.scene + ')'));
    }
    c.ok(won >= 10, 'kanto-uv: a lone L6 starter wins the Route 22 rival on the first try in >= 10 of 12 runs (' + won + '/12)');
  }
}
c.finish();
