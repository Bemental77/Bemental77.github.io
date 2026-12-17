// tools/pokemonTactics_tracker_test.mjs -- v1.0.5, THE QUEST TRACKER (owner, v1.0.4, after Route 3 west -- a DEFEND stage -- was won with 3 foes standing:
// "Oh, I didn't know it was a different mode, maybe a tiny little quota or quest tracker if we are doing stuff like that"). Every story stage of every
// built region shows its goal on the turn tag (genre.js tracker -> model.js turnTag.goal -> screen.js drawTurnTag) in the player's AND the foe's phase,
// with live progress (TURN a/b of a defend / survive objective, FOES n standing); a DEFEAT (boss) stage is a ROUT (DEFEAT ALL FOES, from ready-rout);
// the VICTORY banner says WHY (HELD THE MARK 7 TURNS, REACHED THE MARK, SURVIVED n TURNS, ALL FOES DEFEATED). Checked in the view JSON AND in the
// rendered frame (screen.said(): every string the frame drew). PNGs: TACTICS_OUT/tracker.
//   node tools/pokemonTactics_tracker_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, root, ZONE } from './pokemonTactics_story_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('tracker');
const G = await buildJohtoGame({ withUv: true });
const P = await tmod('progress.js');
const { RULE_FEATURES } = await tmod('sim.js');
const { kindOf, TURN_LIMIT } = await tmod('objective.js');
const { WORDS } = await tmod('words.js').catch(() => ({ WORDS: null }));
const SM = JSON.parse(fs.readFileSync(path.join(root, 'pokemonTactics/story.manifest.json'), 'utf8'));
const OUT = outDir('tracker');

function stageGame(z, id, { feat = RULE_FEATURES, level = 60, n = 2, starter = 0 } = {}) {
  const R = G.regions[z], i = R.story.stages.findIndex((s) => s.id === id);
  if (i < 0) throw new Error('no stage ' + z + ':' + id);
  const sp = R.story.starters[starter].species, mem = Array.from({ length: n }, () => P.newMember(R.pack, sp, level));
  return R.stageGame(i, sp, mem, null, false, feat);
}
/** the strings a frame of view `v` drew */
function drawn(g, v) { g.screen.said(); g.screen.render(v); return g.screen.said(); }
const png = (g, v, name) => { const f = g.screen.render(v), p = path.join(OUT, name + '.png'); writePNG(p, 480, 320, scaleRGBA(240, 160, f.rgba, 2).rgba); return p; };
const alive = (s, side) => s.units.filter((u) => u.side === side && u.alive).length;
/** tick the stage model until the player may act (or the battle ended); onFrame(m, v) every frame */
function settle(g, m, onFrame = null) {
  const T = g.tactics;
  for (let k = 0; k < 40000 && T.busy(m) && !(m.sim.over && m.scene === 'result'); k++) { m = T.tick(m).model; if (onFrame) onFrame(m, T.view(m)); }
  return m;
}
/** END TURN from the map menu (YES on the prompt) */
function endTurn(g, m) {
  const T = g.tactics;
  m = T.press(m, 'start').model; const v = T.view(m);
  if (!v.menu) throw new Error('no map menu (' + m.mode + ')');
  m.menu.cursor = v.menu.rows.findIndex((r) => r.id === 'end'); m = T.press(m, 'a').model;
  if (m.mode === 'gxConfirm') { m.gx.confirm.cur = 0; m = T.press(m, 'a').model; }
  return m;
}
const GOAL = { rout: 'DEFEAT ALL FOES', seize: 'REACH THE MARK', defend: 'HOLD THE MARK', survive: 'SURVIVE' };

/* 1. every story stage of every built region: the tracker's goal on the first frame of the player's phase (view JSON + drawn) */
const table = [];
for (const [z, reg] of Object.entries(SM.regions)) {
  if (!G.regions[z]) continue;
  for (const st of reg.stages || []) {
    const g = stageGame(z, st.id), m = settle(g, g.tactics.begin(3)), v = g.tactics.view(m), ob = m.sim.objective, k = kindOf(ob);
    const want = GOAL[k], mk = st.objective ? st.objective.kind : 'rout';
    table.push([z, st.id, mk + (mk === 'boss' ? '->rout' : ''), v.turnTag && v.turnTag.goal, v.turnTag && v.turnTag.lines[0], v.turnTag && v.turnTag.foes]);
    c.ok(mk === 'boss' ? k === 'rout' : k === mk, z + ' ' + st.id + ': played as ' + k + ' (manifest ' + mk + ')');
    c.eq(v.turnTag && v.turnTag.goal, want, z + ' ' + st.id + ': the tracker says ' + want);
    const timed = k === 'defend' || k === 'survive';
    c.eq(v.turnTag && v.turnTag.lines[0], timed ? 'TURN 1/' + ob.turns : 'TURN 1/' + (Number.isInteger(g.env.turnLimit) && g.env.turnLimit > 0 ? g.env.turnLimit : TURN_LIMIT), z + ' ' + st.id + ': its turn line (the objective banner\'s: TURN a/b of a defend / survive objective, else of the turn limit)');
    c.eq(v.turnTag && v.turnTag.foes, 'FOES ' + alive(m.sim, 1), z + ' ' + st.id + ': FOES = the foes standing');
    const said = drawn(g, v);
    c.ok(said.includes(want) && said.includes(v.turnTag.lines[0]), z + ' ' + st.id + ': the frame draws "' + want + '" and "' + v.turnTag.lines[0] + '"', J(said.slice(0, 12)));
  }
}
console.log('stage table (region, id, mode, tracker goal, turn line, foes):\n' + table.map((r) => '  ' + r.join(' | ')).join('\n'));
c.ok(table.length >= 28, 'every story stage checked: ' + table.length);

/* 2. Route 3 west: a DEFEND that is won at turn 8 with foes standing -- the tracker said HOLD THE MARK + TURN n/7 in every phase of every turn */
{
  const g = stageGame(ZONE, 'route3-west'), T = g.tactics;
  const phases = new Set(), bad = [];
  let clearLines = null, clearSaid = null, shots = {};
  const watch = (m, v) => {
    if (v.turnTag && !m.sim.over) {
      const t = v.turnTag, key = m.sim.phase + '/' + m.sim.turn; phases.add(key);
      if (t.goal !== 'HOLD THE MARK' || t.lines[0] !== 'TURN ' + m.sim.turn + '/7' || t.foes !== 'FOES ' + alive(m.sim, 1)) bad.push(key + ' ' + J(t));
      if (m.sim.phase === 1 && m.sim.turn === 3 && !shots.foe) { shots.foe = png(g, v, 'defend_route3west_foe_t3'); const s = drawn(g, v); if (!s.includes('HOLD THE MARK') || !s.includes('TURN 3/7')) bad.push('foe frame ' + J(s)); }
    }
    if (v.clear && v.clear.lines && !clearLines) { clearLines = v.clear.lines.slice(); }
    if (v.clear && v.clear.lines && v.clear.t === 30) { clearSaid = drawn(g, v); shots.clear = png(g, v, 'defend_route3west_victory'); }
  };
  let m = settle(g, T.begin(5), watch);
  for (let t = 1; t <= 7 && !m.sim.over; t++) {
    const v = T.view(m), s = drawn(g, v);
    if (!s.includes('HOLD THE MARK') || !s.includes('TURN ' + t + '/7')) bad.push('player frame t' + t + ' ' + J(s));
    if (t === 4) shots.player = png(g, v, 'defend_route3west_t4');
    m = settle(g, endTurn(g, m), watch);
  }
  c.eq(bad, [], 'Route 3 west: every frame with the turn tag said HOLD THE MARK, TURN n/7 and FOES = the foes standing');
  c.eq([...Array(7)].flatMap((_, i) => ['0/' + (i + 1), '1/' + (i + 1)]).filter((k) => !phases.has(k)), [], 'Route 3 west: the tracker was up in the player\'s and the foe\'s phase of turns 1-7');
  c.ok(m.sim.over && m.sim.over.winner === 0 && m.sim.turn === 8 && alive(m.sim, 1) > 0, 'Route 3 west is still a DEFEND won at turn 8 with foes standing', J({ over: m.sim.over, turn: m.sim.turn, foes: alive(m.sim, 1) }));
  c.eq(clearLines && clearLines.slice(0, 2), ['VICTORY', 'HELD THE MARK 7 TURNS'], 'Route 3 west: VICTORY says why: HELD THE MARK 7 TURNS');
  c.ok(clearSaid && clearSaid.includes('HELD THE MARK 7 TURNS'), 'Route 3 west: the VICTORY frame draws HELD THE MARK 7 TURNS', J(clearSaid));
  console.log('png', shots.player, shots.foe, shots.clear);
  // a battle resumed from its save (the commands replayed) gets the tracker too
  const g2 = stageGame(ZONE, 'route3-west'); let m2 = settle(g2, g2.tactics.begin(5)); m2 = settle(g2, endTurn(g2, m2)); m2 = settle(g2, endTurn(g2, m2));
  const r = settle(g2, g2.tactics.begin(5, { seed: 5, commands: g2.tactics.commands(m2), genre: g2.tactics.genreSave(m2) /* as campaign.js saves and resumes a battle: without it the replay runs the plain rules */ })), rt = g2.tactics.view(r).turnTag;
  c.eq(rt && [rt.goal, rt.lines[0]], ['HOLD THE MARK', 'TURN 3/7'], 'Route 3 west resumed from a save at turn 3: HOLD THE MARK, TURN 3/7');
}

/* 3. a ROUT (Brock, a DEFEAT stage): FOES n falls as foes faint; won only with every foe down; VICTORY says ALL FOES DEFEATED */
{
  const g = stageGame(ZONE, 'pewter-brock', { level: 40, starter: 1 /* the second starter: under meet + win Geodude and Onix stand side by side and the first's Razor Leaf (both foes, 4x) downs them in one strike, so FOES 1 is never shown */ }), T = g.tactics, p = makePlayer(g);
  const seen = new Set(), bad = []; let clearLines = null, shot = null;
  let m = T.begin(2);
  for (let i = 0; i < 400000 && m.scene !== 'result'; i++) {
    const k = p.next(m); m = (k === 'tick' || k === null ? T.tick(m) : T.press(m, k)).model;
    const v = T.view(m);
    if (v.turnTag && !m.sim.over) { const n = alive(m.sim, 1); seen.add(n); if (v.turnTag.goal !== 'DEFEAT ALL FOES' || v.turnTag.foes !== 'FOES ' + n) bad.push(J(v.turnTag) + ' alive ' + n); if (n === 1 && !shot) shot = png(g, v, 'rout_brock_one_left'); }
    if (v.clear && v.clear.lines && !clearLines) clearLines = v.clear.lines.slice();
  }
  const total = m.sim.units.filter((u) => u.side === 1).length;
  c.eq(bad, [], 'Brock (ROUT): every turn tag said DEFEAT ALL FOES and FOES = the foes standing');
  c.ok(seen.has(total) && seen.has(1), 'Brock: the tracker counted the foes down (' + [...seen].sort().join(',') + ' of ' + total + ')');
  c.ok(m.sim.over && m.sim.over.winner === 0 && alive(m.sim, 1) === 0, 'Brock: won with every foe down (foesLeft 0)', J(m.sim.over));
  c.eq(clearLines && clearLines.slice(0, 2), ['VICTORY', 'ALL FOES DEFEATED'], 'Brock: VICTORY says ALL FOES DEFEATED');
  console.log('png', shot);
}

/* 4. SEIZE (Mt. Moon 1F): the mark on the field, REACH THE MARK; a unit ends its action on it -> VICTORY: REACHED THE MARK */
{
  const g = stageGame(ZONE, 'mtmoon-1f'), T = g.tactics;
  let m = settle(g, T.begin(4)); const ob = m.sim.objective, W = g.env.stage.w;
  const v0 = T.view(m);
  c.ok(v0.gx && v0.gx.mark && v0.gx.mark.cell === ob.cell, 'Mt. Moon 1F: the mark is on the field (genre view mark)', J(v0.gx && v0.gx.mark));
  // the camera on the mark, the mark shown lit: the frame for a person to look at
  m.cursor = ob.cell; m.cam = { x: Math.max(0, Math.min(W * 16 - 240, (ob.cell % W) * 16 - 112)), y: Math.max(0, Math.min(g.env.stage.h * 16 - 160, ((ob.cell / W) | 0) * 16 - 72)) }; m.camGoal = m.cam; m.tick = 0;
  console.log('png', png(g, T.view(m), 'seize_mtmoon1f'));
  c.eq(T.view(m).turnTag && T.view(m).turnTag.goal, 'REACH THE MARK', 'Mt. Moon 1F: the tracker says REACH THE MARK');
  // a unit of yours placed on the mark by hand (test), then END TURN: its action ends there
  const me = m.sim.units.find((u) => u.side === 0 && u.alive);
  c.ok(!m.sim.units.some((u) => u.alive && u.cell === ob.cell), 'Mt. Moon 1F: the mark is free');
  me.cell = ob.cell; m = T.resync(m);
  let clearLines = null; m = settle(g, endTurn(g, m), (mm, v) => { if (v.clear && v.clear.lines && !clearLines) clearLines = v.clear.lines.slice(); });
  c.ok(m.sim.over && m.sim.over.winner === 0 && alive(m.sim, 1) > 0, 'Mt. Moon 1F: won on the mark with foes standing', J(m.sim.over));
  c.eq(clearLines && clearLines.slice(0, 2), ['VICTORY', 'REACHED THE MARK'], 'Mt. Moon 1F: VICTORY says REACHED THE MARK');
}

/* 5. SURVIVE (Johto Route 31, 6 turns): SURVIVE + TURN n/6 every turn; VICTORY: SURVIVED 6 TURNS */
{
  const g = stageGame('johto', 'route31', { level: 60, n: 3 }), T = g.tactics, bad = [];
  let clearLines = null, shot = null;
  const watch = (m, v) => { if (v.turnTag && !m.sim.over && (v.turnTag.goal !== 'SURVIVE' || v.turnTag.lines[0] !== 'TURN ' + m.sim.turn + '/6')) bad.push(J(v.turnTag)); if (v.clear && v.clear.lines && !clearLines) clearLines = v.clear.lines.slice(); };
  let m = settle(g, T.begin(6), watch);
  for (let t = 1; t <= 6 && !m.sim.over; t++) { const v = T.view(m); watch(m, v); if (t === 2) shot = png(g, v, 'survive_route31_t2'); m = settle(g, endTurn(g, m), watch); }
  c.eq(bad, [], 'Route 31: the tracker said SURVIVE and TURN n/6 in every frame of the tag');
  c.ok(m.sim.over && m.sim.over.winner === 0 && m.sim.turn === 7, 'Route 31: survived, won at turn 7', J({ over: m.sim.over, turn: m.sim.turn }));
  c.eq(clearLines && clearLines.slice(0, 2), ['VICTORY', 'SURVIVED 6 TURNS'], 'Route 31: VICTORY says SURVIVED 6 TURNS');
  console.log('png', shot);
}

/* 6. a DEFEAT battle saved before 'rout' keeps its boss -- and the tracker names it from the ROM */
{
  const g = stageGame(ZONE, 'pewter-brock', { feat: RULE_FEATURES.filter((f) => f !== 'rout') }), m = settle(g, g.tactics.begin(3)), ob = m.sim.objective;
  const boss = m.sim.units.find((u) => u.id === ob.unit), name = g.env.speciesName(boss.species), v = g.tactics.view(m);
  c.eq([ob.kind, v.turnTag && v.turnTag.goal], ['boss', 'DEFEAT ' + name], 'Brock saved before rout: the tracker says DEFEAT ' + name + ' (the ROM species name)');
  console.log('png', png(g, v, 'boss_old_save_brock'));
}

/* 7. through the campaign (the page's own model): Route 31's battle view carries the tracker on the turn tag */
{
  const GL = await import('./pokemonTactics_genre_lib.mjs');
  let cc = GL.campaignStage('route31', { seed: 2 });
  for (let i = 0; i < 3000 && GL.G.C.stage(cc).game.tactics.busy(cc.inner); i++) cc = GL.G.tick(cc).model;
  const t = GL.G.C.view(cc).inner.turnTag;
  c.eq(t && [t.goal, t.lines[0]], ['SURVIVE', 'TURN 1/6'], 'the campaign\'s battle view (Route 31): the turn tag carries SURVIVE, TURN 1/6');
}

/* 8. words: every tracker / reason word is in words.js */
if (WORDS) for (const k of ['trkRout', 'trkBoss', 'trkSeize', 'trkDefend', 'trkSurvive', 'whyRout', 'whyBoss', 'whySeize', 'whyDefend', 'whySurvive']) c.ok(typeof WORDS[k] === 'string', 'words.js ' + k);

c.finish();
