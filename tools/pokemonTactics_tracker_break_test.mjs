// tools/pokemonTactics_tracker_break_test.mjs -- INDEPENDENT VERIFY of v1.0.5's quest tracker (d75d04a3): tries to BREAK it.
//   1. every story stage of every built region, played to its end by the scripted player: in EVERY frame the turn tag is up (player and foe phase) the
//      tracker shows the stage's mode, TURN (a/b), FOES = foes standing, and FOES never runs ahead of what the picture still shows standing;
//      the tag never covers the cursor, the selected unit, the unit window, a menu, the NEXT strip, a unit in the current attack animation, or the mark;
//   2. how each battle ended matches its rule, and VICTORY's WHY line names how it was really won;
//   3. a rout / seize stage's turn line agrees with the objective banner's (TURN n/limit -- TIME UP);
//   4. REWIND after a KO: FOES goes back up;
//   5. battles saved mid-fight by the 1.0.4 code (scratch: OLD_SAVES json from old_saves.mjs) restore under 1.0.5 with their objective and the tracker.
//   node tools/pokemonTactics_tracker_break_test.mjs        (OLD_SAVES=<json> for part 5; STAGES=id,id[,rewind,old] to limit the parts)
//   OLD_SAVES: `git archive 0120cbb5 pokemonTactics pokemonarena tools lib | tar -x -C <old>`, then the verify's scratch old_saves.mjs run against <old>
//   (each save: { z, id, stageIdx, starter, level, n, seed, commands, genre (1.0.4's genreSave: ft = the features it was played under), objective, turn, foes }).
//   v1.0.6 (the fixes): every turn line is the banner's TURN n/limit (part 3 now holds in parts 1 and 5 too); the tag's box reads the model's own y
//   (its top corners sit under the NEXT strip in the foe's phase).
//   Part 1's geometry categories also fire on 1.0.4 for some stages (the same file run in the 1.0.4 tree is the baseline); the verify report says which are new.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, root } from './pokemonTactics_story_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('tracker break');
const G = await buildJohtoGame({ withUv: true });
const P = await tmod('progress.js');
const { RULE_FEATURES } = await tmod('sim.js');
const { kindOf, TURN_LIMIT } = await tmod('objective.js');
// the stage's turn limit, as genre.js reads it (a campaign battle: the stage's own turnLimit, else TURN_LIMIT)
const limitOf = (g) => (g.env && Number.isInteger(g.env.turnLimit) && g.env.turnLimit > 0 ? g.env.turnLimit : TURN_LIMIT);
const SM = JSON.parse(fs.readFileSync(path.join(root, 'pokemonTactics/story.manifest.json'), 'utf8'));
const OUT = outDir('trkbreak');
const MAXT = 12;   // a battle the scripted player has not ended by turn 12 is stopped there (its frames so far are still checked)
const ONLY = process.env.STAGES ? process.env.STAGES.split(',') : null;

const alive = (s, side) => s.units.filter((u) => u.side === side && u.alive).length;
const png = (g, v, name) => { const f = g.screen.render(v), p = path.join(OUT, name + '.png'); writePNG(p, 480, 320, scaleRGBA(240, 160, f.rgba, 2).rgba); return p; };
const GOAL = { rout: 'DEFEAT ALL FOES', seize: 'REACH THE MARK', defend: 'HOLD THE MARK', survive: 'SURVIVE' };
// covered = the two boxes overlap by at least 4 px both ways (a 1-2 px graze of the ROM ring is not counted)
const hits = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) >= 4 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) >= 4;
/** the turn tag's window with its 6 px ROM ring (screen.js drawTurnTag) */
const tagBox = (t) => { const w = t.w || 84, h = t.h || 26, x = t.left ? 8 : 240 - 8 - w, y = Number.isInteger(t.y) ? t.y /* drawTurnTag's own y when the model gives one */ : t.place === 'top' ? 10 : 160 - 10 - h; return { x: x - 6, y: y - 6, w: w + 12, h: h + 12 }; };
// a unit's body: its cell and the 8 px of sprite above it (the 32x32 sprite's top rows are mostly empty, so they are not counted)
const unitBox = (v, id) => { const u = v.units.find((x) => x.id === id); return u && u.visible ? { x: u.x - v.cam.x, y: u.y - v.cam.y - 8, w: 16, h: 24 } : null; };
const cellBox = (v, cell) => { const W = v.map.w; return { x: (cell % W) * 16 - v.cam.x, y: ((cell / W) | 0) * 16 - v.cam.y, w: 16, h: 16 }; };
const onScreen = (b) => b && b.x + b.w > 0 && b.x < 240 && b.y + b.h > 0 && b.y < 160;
function stageGame(z, id, { feat = RULE_FEATURES, level = 25, n = 3 } = {}) {
  const R = G.regions[z], i = R.story.stages.findIndex((s) => s.id === id);
  const sp = R.story.starters[0].species, mem = Array.from({ length: n }, () => P.newMember(R.pack, sp, level));
  return { g: R.stageGame(i, sp, mem, null, false, feat), i, sp, mem };
}
function whyWant(k, ob) { return k === 'rout' ? 'ALL FOES DEFEATED' : k === 'seize' ? 'REACHED THE MARK' : k === 'defend' ? 'HELD THE MARK ' + ob.turns + ' TURNS' : k === 'survive' ? 'SURVIVED ' + ob.turns + ' TURNS' : null; }

/* 1 + 2: every stage played to its end */
const summary = [];
for (const [z, reg] of Object.entries(SM.regions)) {
  if (!G.regions[z]) continue;
  for (const st of reg.stages || []) {
    if (ONLY && !ONLY.includes(st.id)) continue;
    const { g } = stageGame(z, st.id), T = g.tactics, p = makePlayer(g);
    let m = T.begin(7);
    const ob = m.sim.objective, k = kindOf(ob), timed = k === 'defend' || k === 'survive';
    const bad = { goal: [], turn: [], foes: [], lead: [], cursor: [], sel: [], info: [], menu: [], strip: [], anim: [], mark: [], terrain: [], cxstrip: [] };
    const shot = {};
    let frames = 0, clear = null, wonHow = null, prev = null;
    const fainted = new Set();
    for (let i = 0; i < 250000 && m.scene !== 'result' && m.sim.turn <= MAXT; i++) {
      const key = p.next(m); m = (key === 'tick' || key === null ? T.tick(m) : T.press(m, key)).model;
      const v = T.view(m), s = m.sim, a = m.cur;
      if (a && a.k === 'faint') fainted.add(a.unit);
      if (v.clear && v.clear.lines && !clear) { clear = v.clear.lines.slice(); shot.clear = png(g, v, z + '_' + st.id + '_victory'); }
      if (!v.turnTag || s.over) continue;
      frames++;
      const t = v.turnTag, where = 'p' + s.phase + ' t' + s.turn + (a ? ' ' + a.k : '') + ' ' + m.mode;
      const note = (cat, d) => { bad[cat].push(where + ' ' + d); if (!shot[cat]) shot[cat] = png(g, v, z + '_' + st.id + '_' + cat); };
      if (t.goal !== GOAL[k]) note('goal', J(t.goal));
      const wantTurn = timed ? 'TURN ' + Math.min(s.turn, ob.turns) + '/' + ob.turns : 'TURN ' + s.turn + '/' + limitOf(g);   // (part 3: the banner's TURN n/limit)
      if (t.lines[0] !== wantTurn) note('turn', J(t.lines[0]) + ' want ' + wantTurn);
      if (t.foes !== 'FOES ' + alive(s, 1)) note('foes', J(t.foes) + ' alive ' + alive(s, 1));
      // foes the picture still shows standing: alive, or knocked out in the sim but their faint not yet played
      const standing = s.units.filter((u) => u.side === 1 && (u.alive || (!fainted.has(u.id) && m.shown[u.id] && m.shown[u.id].visible))).length;
      if (alive(s, 1) < standing) note('lead', 'tag ' + t.foes + ' while ' + standing + ' still drawn standing');
      const B = tagBox(t);
      if (v.cursor && hits(B, { x: v.cursor.x - v.cam.x, y: v.cursor.y - v.cam.y - 16, w: 16, h: 32 })) note('cursor', J(B) + ' cursor ' + v.cursor.cell);
      if (m.sel) { const ub = unitBox(v, m.sel.unit); if (ub && hits(B, ub)) note('sel', J(ub)); }
      if (v.info) { const span = 132 + 8 + v.info.types.length * 34, ib = { x: v.info.side === 1 ? 240 - 2 - span : 2, y: (v.info.place === 'top' ? 10 : 160 - 36) - 6, w: span, h: 38 }; if (hits(B, ib)) note('info', J(ib)); }
      if (v.menu) { const mb = { x: v.menu.x - 6, y: v.menu.y - 6, w: v.menu.w + 12, h: v.menu.rows.length * (v.menu.pitch || 16) + 12 }; if (hits(B, mb)) note('menu', J(mb)); }
      if (v.gx && v.gx.strip && v.gx.strip.length && !v.duel && !v.banner && hits(B, { x: 0, y: 0, w: 240, h: 26 })) note('strip', J(B));
      if (a && ['strike', 'walk', 'faint', 'drain', 'statfx', 'snap', 'hold'].includes(a.k)) {
        for (const id of [a.unit, a.target].filter(Boolean)) { const ub = unitBox(v, id); if (onScreen(ub) && hits(B, ub)) note('anim', a.k + ' unit ' + id + ' ' + J(ub)); }
      }
      if (v.gx && v.gx.mark) { const mb = cellBox(v, v.gx.mark.cell); if (onScreen(mb) && hits(B, mb)) note('mark', J(mb)); }
      if (v.gx && v.gx.terrain) { const tb = v.gx.terrain, r = { x: tb.x - 6, y: tb.y - 6, w: tb.w + 12, h: tb.h + 12 }; if (hits(B, r)) note('terrain', J(r)); }
      prev = t;
    }
    const s = m.sim, over = s.over;
    // 2. the ending agrees with the rule, and VICTORY says how it was really won
    if (over && over.winner === 0) {
      const foesLeft = alive(s, 1);
      if (k === 'rout') c.ok(foesLeft === 0, z + ' ' + st.id + ' (rout): VICTORY only with every foe down', J({ foesLeft }));
      if (k === 'seize') wonHow = s.units.some((u) => u.side === 0 && u.alive && u.acted && u.cell === ob.cell) ? 'seize' : foesLeft === 0 ? 'rout' : '?';
      if (timed) wonHow = s.turn > ob.turns && s.phase === 0 ? k : foesLeft === 0 ? 'rout' : '?';
      if (k === 'rout') wonHow = 'rout';
      c.ok(wonHow !== '?', z + ' ' + st.id + ': won by its rule or by a rout', J({ turn: s.turn, foesLeft }));
      const want = whyWant(wonHow === 'rout' ? 'rout' : k, ob);
      c.eq(clear && clear[1], want, z + ' ' + st.id + ' (' + k + ', won by ' + wonHow + ' at turn ' + s.turn + ', ' + foesLeft + ' foes left): VICTORY\'s WHY line' + (shot.clear ? ' [' + shot.clear + ']' : ''));
    }
    for (const [cat, list] of Object.entries(bad)) c.eq(list.length, 0, z + ' ' + st.id + ' (' + k + '): ' + cat + ' frames' + (list.length ? ' e.g. ' + list.slice(0, 2).join(' | ') + (shot[cat] ? ' [' + shot[cat] + ']' : '') : ''));
    summary.push([z, st.id, k, frames, over ? 'w' + over.winner : 'none', 't' + s.turn, 'foes ' + alive(s, 1), wonHow || '-', Object.entries(bad).filter(([, l]) => l.length).map(([q, l]) => q + ':' + l.length).join(',')]);
  }
}
console.log('stage, mode, tag frames, end, turn, foes left, won by, frames per failing category:\n' + summary.map((r) => '  ' + r.join(' | ')).join('\n'));

function settleT(T, m, onFrame = null) { for (let k = 0; k < 40000 && T.busy(m) && !(m.sim.over && m.scene === 'result'); k++) { m = T.tick(m).model; if (onFrame) onFrame(m, T.view(m)); } return m; }

/* 3. the turn line: the tracker against the objective banner of the same battle (a rout / seize stage has a turn limit: TIME UP retreats) */
for (const [z, id] of [['johto', 'route30'], ['kanto-uv', 'mtmoon-1f'], ['kanto-uv', 'pewter-brock'], ['kanto-uv', 'route3-west']]) {
  if (ONLY && !ONLY.includes(id)) continue;
  const { g } = stageGame(z, id), T = g.tactics;
  let banner = null;
  const m = settleT(T, T.begin(3), (mm, v) => { if (v.gx && v.gx.banner && !banner) banner = v.gx.banner.lines.slice(); });
  const t = T.view(m).turnTag;
  console.log(z + ' ' + id + ': objective banner ' + J(banner) + ', tracker ' + J(t && [t.goal, t.lines[0]]) + ', limit ' + limitOf(g));
  c.eq(t && t.lines[0], banner && banner[1], z + ' ' + id + ': the tracker\'s turn line = the objective banner\'s (the turn limit before TIME UP)');
}

/* 4. REWIND after a KO in the player's phase: FOES goes back up */
if (!ONLY || ONLY.includes('rewind')) {
  const { g } = stageGame('kanto-uv', 'route3-west', { level: 25 }), T = g.tactics, p = makePlayer(g);
  let m = T.begin(9), atPhase = null, done = false;
  for (let i = 0; i < 300000 && !m.sim.over && !done; i++) {
    const idle = m.scene === 'map' && !T.busy(m) && m.sim.phase === 0 && m.mode === 'free';
    if (idle && atPhase === null) atPhase = { turn: m.sim.turn, foes: alive(m.sim, 1) };
    if (m.sim.phase !== 0) atPhase = null;
    if (idle && atPhase && alive(m.sim, 1) < atPhase.foes && m.gx && m.gx.wheel && m.gx.wheel.stack.length && m.gx.wheel.charges > 0) {
      const before = T.view(m).turnTag.foes;
      let r = T.press(m, 'start').model;
      const rows = T.view(r).menu.rows, k = rows.findIndex((x) => x.id === 'gxRewind');
      if (k < 0 || rows[k].disabled) break;
      r.menu.cursor = k; r = T.press(r, 'a').model;                       // the scrubber: one unit action back
      const depth = r.gx.wheel.stack.length;
      for (let q = 1; q < depth; q++) r = T.press(r, 'left').model;     // all the way back to the start of the phase
      r = settleT(T, T.press(r, 'a').model);
      const v = T.view(r);
      console.log('rewind: before ' + before + ', after ' + J(v.turnTag && v.turnTag.foes) + ', sim alive ' + alive(r.sim, 1) + ', phase start ' + atPhase.foes);
      c.eq(v.turnTag && v.turnTag.foes, 'FOES ' + atPhase.foes, 'REWIND to the start of the phase after a KO: FOES back to ' + atPhase.foes + ' (was ' + before + ')');
      c.eq(v.turnTag && v.turnTag.foes, 'FOES ' + alive(r.sim, 1), 'after REWIND: FOES = the foes standing');
      console.log('png', png(g, v, 'rewind_after'));
      done = true; break;
    }
    const key = p.next(m); m = (key === 'tick' || key === null ? T.tick(m) : T.press(m, key)).model;
  }
  c.ok(done, 'REWIND: a player-phase KO with a rewind left was reached');
}

/* 5. battles saved mid-fight by 1.0.4 (0120cbb5) code restore under this build */
if (process.env.OLD_SAVES && (!ONLY || ONLY.includes('old'))) {
  const OLD = JSON.parse(fs.readFileSync(process.env.OLD_SAVES, 'utf8'));
  c.eq(OLD.version, '1.0.4', 'the old saves were written by 1.0.4');
  c.ok(!OLD.feat.includes('rout'), '1.0.4 played new battles without rout', J(OLD.feat));
  for (const sv of OLD.saves) {
    if (sv.over) continue;
    const R = G.regions[sv.z], mem = Array.from({ length: sv.n }, () => P.newMember(R.pack, sv.starter, sv.level));
    const feat = sv.genre && Array.isArray(sv.genre.ft) ? sv.genre.ft.slice() : [];       // campaign.js resumeBattle: the features it was played under
    const g = R.stageGame(sv.stageIdx, sv.starter, mem, null, false, feat), T = g.tactics;
    let m = null, err = null;
    try { m = settleT(T, T.begin(sv.seed, { seed: sv.seed, commands: sv.commands, genre: sv.genre })); } catch (e) { err = String(e && e.message || e); }
    c.ok(!err && m && m.scene === 'map', sv.z + ' ' + sv.id + ' (1.0.4 save, ' + sv.commands.length + ' commands): restores', err);
    if (!m) continue;
    const ob = m.sim.objective, k = kindOf(ob), v = T.view(m), t = v.turnTag;
    c.eq([m.sim.turn, alive(m.sim, 1)], [sv.turn, sv.foes], sv.z + ' ' + sv.id + ': restored at the saved turn with the saved foes');
    c.eq(J(ob), J(sv.objective), sv.z + ' ' + sv.id + ': keeps its 1.0.4 objective (' + (sv.objective && sv.objective.kind) + ')');
    const boss = k === 'boss' ? m.sim.units.find((u) => u.id === ob.unit) : null;
    const wantGoal = k === 'boss' ? 'DEFEAT ' + g.env.speciesName(boss.species) : GOAL[k];
    const timed = k === 'defend' || k === 'survive';
    c.eq(t && [t.goal, t.lines[0], t.foes], [wantGoal, timed ? 'TURN ' + sv.turn + '/' + ob.turns : 'TURN ' + sv.turn + '/' + limitOf(g), 'FOES ' + sv.foes], sv.z + ' ' + sv.id + ': the tracker on the restored battle');
    const said = (g.screen.said(), g.screen.render(v), g.screen.said());
    c.ok(t && said.includes(wantGoal), sv.z + ' ' + sv.id + ': the restored frame draws ' + wantGoal, J(said.slice(0, 10)));
    console.log('png', png(g, v, 'old104_' + sv.id));
    // played on to its end under the restored rules: VICTORY says why
    const p = makePlayer(g); let clear = null;
    for (let i = 0; i < 250000 && m.scene !== 'result' && m.sim.turn <= MAXT + sv.turn; i++) { const key = p.next(m); m = (key === 'tick' || key === null ? T.tick(m) : T.press(m, key)).model; const vv = T.view(m); if (vv.clear && vv.clear.lines && !clear) clear = vv.clear.lines.slice(); }
    console.log(sv.z + ' ' + sv.id + ' played on: over ' + J(m.sim.over) + ' turn ' + m.sim.turn + ' foes ' + alive(m.sim, 1) + ' clear ' + J(clear));
    if (m.sim.over && m.sim.over.winner === 0 && k === 'boss') c.eq(clear && clear[1], g.env.speciesName(boss.species) + ' DEFEATED', sv.z + ' ' + sv.id + ': an old boss battle won: VICTORY says <boss> DEFEATED');
  }
  // the campaign's own resume (campaign.js resumeBattle) for the Johto saves
  for (const sv of OLD.saves.filter((x) => x.z === 'johto' && !x.over)) {
    const R = G.regions.johto, roster = Array.from({ length: sv.n }, () => ({ ...P.newMember(R.pack, sv.starter, sv.level), held: 0 }));
    const node = R.region.nodes[G.C.nodeOfStage(sv.stageIdx)].id;
    const run = { starter: sv.starter, roster, cleared: sv.stageIdx, at: node, bag: {} };
    const battle = { kind: 'story', stage: sv.stageIdx, node, deploy: roster.map((_, i) => i), roster, seed: sv.seed, bag: {}, commands: sv.commands, genre: sv.genre };
    let cc = G.C.init({ seed: 1, saved: { run, battle, at: 0 } });
    const r = G.press(cc, 'a'); cc = r.model;
    const CT = cc.scene === 'battle' ? G.C.stage(cc).game.tactics : null;
    for (let i = 0; CT && i < 20000 && CT.busy(cc.inner); i++) cc = G.tick(cc).model;
    const t = cc.scene === 'battle' ? G.C.view(cc).inner.turnTag : null;
    console.log('campaign resume ' + sv.id + ': scene ' + cc.scene + ' effects ' + J(r.effects.map((e) => e.type)) + ' objective ' + J(cc.inner && cc.inner.sim && cc.inner.sim.objective) + ' tag ' + J(t));
    c.ok(cc.scene === 'battle' && J(cc.inner.sim.objective) === J(sv.objective), 'campaign CONTINUE of the 1.0.4 ' + sv.id + ' save: in battle with its objective', J({ scene: cc.scene, fx: r.effects.map((e) => e.type) }));
    c.ok(!!(t && t.goal), 'campaign CONTINUE of the 1.0.4 ' + sv.id + ' save: the tracker is up', J(t));
  }
}

c.finish();
