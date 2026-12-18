// tools/pokemonTactics_mapx_test.mjs -- TRACK C, THE MAP SYSTEMS (rule feature 'mapx'): REINFORCEMENTS (waves.js) and FOG OF WAR (fog.js) through
// sim.step on the quick stage (arrival on the enemy phase of turn N, acted that phase; a rout is not won while a wave is still to come; sight, the
// Dark / Ghost / Speed bonus; reach walks through what it cannot see; the ambush stop and its refused cancel; the danger zone, the initiative strip and the
// STATUS panel leave hidden foes out; replay and hash are deterministic; a state without them is the state as before); the manifest content (fog on
// Sprout Tower 2F / 3F and Mt. Moon 1F; waves on Sprout Tower 3F, the Violet Gym and the Cerulean Gym); the save's rule features (`gf`: a battle saved
// before 'mapx' resumes without fog or waves) and the versus handshake (peers on other features refuse each other); the screens (PNG + goldens).
//   node tools/pokemonTactics_mapx_test.mjs [--update]
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, root, tfile } from './pokemonTactics_lib.mjs';
import { G, quick, settle, campaignStage, frameHash, goldens, png } from './pokemonTactics_genre_lib.mjs';
const TR = await tmod('terrain.js');   // [win:stage]
const { newMember } = await tmod('progress.js');   // [win:stage]

const c = makeCounter('pokemonTactics mapx');
const gold = goldens(process.argv.includes('--update'));
const { createState, step, replay, hash, canonicalJSON, RULES_FEATURES, RULES_VERSION, featKey } = await tmod('sim.js');   // (integrated: one feature list; saves carry genre.ft, versus carries feat)
const { seenSet, hiddenIds, sightOf, ambushCut, SIGHT } = await tmod('fog.js');
const { pending, nextWave } = await tmod('waves.js');
const { reach } = await tmod('reach.js');
const { dangerCells } = await tmod('danger.js');
const { eyeOf, applyMapx } = await tmod('mapx_stage.js');
const { hasFeature, sameFeatures } = await tmod('rules_features.js');
const { createFoeAi } = await tmod('foe_ai.js');
const combat = quick.combat, S = quick.stage, U = quick.units, pack = G.kit.pack;
const base = (extra = {}) => ({ seed: 21, raw: S.raw, anchors: S.anchors, units: U, ...extra });
const foeTemplate = U.filter((u) => u.side === 1)[0];
const W = S.raw.w;
const dist = (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
const SHOTS = process.env.GENRE_SHOTS || null;

/* 1. the feature list and old states */
{
  c.ok(hasFeature(RULES_FEATURES, 'mapx'), "RULES_FEATURES carries 'mapx'", J(RULES_FEATURES));
  c.ok(sameFeatures(['b', 'a'], ['a', 'b']) && !sameFeatures(['mapx'], []) && !sameFeatures(undefined, ['mapx']) && sameFeatures(undefined, []), 'sameFeatures: order ignored; a missing list is the empty list');
  const a = createState(base()), b = createState(base({ fog: null, waves: null }));
  c.eq(canonicalJSON(a), canonicalJSON(b), 'no fog and no waves: the state is the state as before (no fog / reserve keys)');
  c.ok(!('fog' in a) && !('reserve' in a), 'an old stage has no fog and no reserve key (old saves hash the same)');
}

/* 2. reinforcements: arrive on the enemy phase of their turn, acted; telegraphed by nextWave; a rout waits for them */
const waveUnit = (slot) => ({ ...JSON.parse(JSON.stringify(foeTemplate)), slot, id: 'F' + slot, extra: true, cell: -1 });
const far = S.anchors[1];
{
  const waves = [{ turn: 2, cell: far, units: [waveUnit(20), waveUnit(21)] }];
  let st = createState(base({ waves }));
  c.eq(pending(st), 2, 'two reinforcements pending at the start');
  c.eq(J(nextWave(st)), J({ turn: 2, cells: [far] }), 'nextWave: turn 2 at the wave cell');
  c.ok(!st.units.some((u) => u.id === 'F20'), 'a pending unit is not on the map');
  const ai = createFoeAi({ seed: 21 });
  const evs = [];
  // turn 1: player ends; enemy phase 1 (no arrival); turn 2 player ends; enemy phase 2: arrival
  for (let i = 0; i < 200 && !st.over && !(st.turn === 2 && st.phase === 1); i++) {
    const cmd = st.phase === 0 ? { t: 'end' } : (ai.nextCommands(st, combat)[0] || { t: 'end' });
    const r = step(st, cmd, combat); st = r.state; evs.push(...r.events);
  }
  const arr = evs.filter((e) => e.t === 'arrive');
  c.eq(arr.map((e) => e.unit), ['F20', 'F21'], 'both arrive, in order, when the enemy phase of turn 2 begins');
  const ph = evs.findIndex((e) => e.t === 'phase' && e.side === 1 && e.turn === 2), ai0 = evs.findIndex((e) => e.t === 'arrive');
  c.ok(ph >= 0 && ai0 === ph + 1, 'the arrival comes right after the PHASE event of that enemy phase');
  const a20 = st.units.find((u) => u.id === 'F20'), a21 = st.units.find((u) => u.id === 'F21');
  c.ok(a20 && a20.acted && a20.cell >= 0 && a21.cell !== a20.cell, 'arrivals stand on distinct cells and have acted (they move from the next enemy phase)', J([a20 && a20.cell, a21 && a21.cell]));
  c.ok(a20.cell === far || !st.units.some((u) => u !== a20 && u.alive && u.cell === far) || dist(a20.cell, far) <= 2, 'the first takes the wave cell, or the free cell nearest it');
  c.eq(pending(st), 0, 'none pending after the arrival');
  // replay rebuilds it exactly
  const cmds = [];
  let s2 = createState(base({ waves })); const ai2 = createFoeAi({ seed: 21 });
  for (let i = 0; i < 400 && !s2.over && s2.turn <= 4; i++) { const cmd = s2.phase === 0 ? { t: 'end' } : (ai2.nextCommands(s2, combat)[0] || { t: 'end' }); cmds.push(cmd); s2 = step(s2, cmd, combat).state; }
  const rp = replay({ ...base({ waves }), commands: cmds }, combat);
  c.eq(rp.hash, hash(s2), 'replay of the same commands gives the same hash (waves are in the state)');
  c.ok(hash(s2) !== replay({ ...base(), commands: cmds.slice(0, 2) }, combat).hash, 'a stage with waves hashes differently from one without');
}
{
  // a rout is not won while a wave is still to come: every foe on the map down, a wave pending -> not over; it is over once they are down too
  const st0 = createState(base({ waves: [{ turn: 3, cell: far, units: [waveUnit(20)] }] }));
  const s = JSON.parse(JSON.stringify(st0));
  for (const u of s.units) if (u.side === 1) { u.alive = false; u.hp = 0; u.cell = -1; }
  const p = s.units.find((u) => u.side === 0);
  const r = step(s, { t: 'wait', unit: p.id }, combat);
  c.ok(!r.state.over, 'every foe on the map down but a wave to come: the stage is not won');
  let t = r.state, evs = [];
  for (let i = 0; i < 20 && !t.over && !t.units.some((u) => u.id === 'F20'); i++) { const rr = step(t, { t: 'end' }, combat); t = rr.state; evs.push(...rr.events); }
  const ph3 = evs.findIndex((e) => e.t === 'phase' && e.side === 1 && e.turn === 3);
  c.ok(t.units.some((u) => u.id === 'F20' && u.alive) && !t.over && ph3 >= 0 && evs[ph3 + 1] && evs[ph3 + 1].t === 'arrive', 'the wave comes on the enemy phase of turn 3 into an empty field; the stage goes on', J({ turn: t.turn, over: t.over }));
  const w = JSON.parse(JSON.stringify(t)); const f = w.units.find((u) => u.id === 'F20'); f.alive = false; f.hp = 0; f.cell = -1;
  w.phase = 0; for (const u of w.units) if (u.side === 0) { u.acted = false; u.moved = false; }
  const done = step(w, { t: 'wait', unit: p.id }, combat).state;
  c.ok(done.over && done.over.winner === 0, 'with the wave down too: the rout is won');
}

/* 3. fog: sight, hidden foes, reach, ambush, danger zone */
{
  c.eq(SIGHT, 3, 'default sight 3 (site choice, RULES.md)');
  const gastly = pack.species.findIndex((s) => s && s.name === 'Gastly'), umbreon = pack.species.findIndex((s) => s && s.name === 'Umbreon'), jolteon = pack.species.findIndex((s) => s && s.name === 'Jolteon'), geodude = pack.species.findIndex((s) => s && s.name === 'Geodude');
  const expEye = (sp) => (pack.species[sp].types.some((t) => ['Dark', 'Ghost'].includes(pack.types[t] && pack.types[t].name)) ? 1 : 0) + (pack.species[sp].baseStats.spe >= 100 ? 1 : 0);
  c.eq([eyeOf(pack, gastly), eyeOf(pack, umbreon), eyeOf(pack, jolteon), eyeOf(pack, geodude)], [1, 1, 1, 0], 'eye: Gastly (Ghost) +1, Umbreon (Dark) +1, Jolteon (base Speed 130) +1, Geodude 0');
  c.eq([gastly, umbreon, jolteon, geodude].map(expEye), [1, 1, 1, 0], 'eye agrees with the ROM types and base Speed read independently');
  const st = createState(base({ fog: { sight: 3 } }));
  c.eq(J(st.fog), J({ sight: 3 }), 'a fog stage carries { sight }');
  const seen = seenSet(st, 0), me = st.units.filter((u) => u.side === 0);
  const expectSeen = (cell) => me.some((u) => dist(u.cell, cell) <= sightOf(st, u));
  let ok = true; for (let i = 0; i < W * S.raw.h; i++) if (seen.has(i) !== expectSeen(i)) ok = false;
  c.ok(ok, 'seenSet = every cell within sight (Manhattan) of a living unit of yours');
  const hid = hiddenIds(st);
  c.ok(hid.size > 0 && [...hid].every((id) => { const u = st.units.find((x) => x.id === id); return u.side === 1 && !seen.has(u.cell); }), 'hiddenIds: the foes standing outside every sight', J([...hid]));
  const dz = dangerCells(st, 1), dzAll = dangerCells({ ...st, fog: undefined }, 1);
  c.ok(dz.length < dzAll.length || hid.size === 0, 'the danger zone leaves the hidden foes out', dz.length + ' vs ' + dzAll.length);
  // an eye bonus widens the sight by one
  // (quick4) every unit of yours gets the bonus: with 4 a side one unit's extra ring can fall wholly inside the others' sight
  const st2 = JSON.parse(JSON.stringify(st)); for (const u of st2.units) if (u.side === 0) u.eye = 1;
  c.ok(seenSet(st2, 0).size > seen.size, 'unit.eye 1 sees one step further');
}
{
  // THE AMBUSH: a foe hidden on a cell between a unit of yours and a cell it chooses beyond it; the unit stops before it
  let found = null;
  const st0 = createState(base({ fog: { sight: 1 } }));
  outer: for (const p of st0.units.filter((u) => u.side === 0)) {
    const r = reach(st0, p.id);
    for (const to of r.stops) {
      // a straight path p -> to of length >= 3 whose middle cell is free and open: put a foe there (hidden: farther than sight 1 from all of yours)
      let path = []; for (let c2 = to; c2 >= 0; c2 = r.prev[c2]) path.push(c2); path = path.reverse();
      if (path.length < 4) continue;
      const mid = path[2];
      const s = JSON.parse(JSON.stringify(st0));
      const f = s.units.find((u) => u.side === 1);
      f.cell = mid;
      if (s.units.some((u) => u !== f && u.alive && u.cell === mid)) continue;
      if (!hiddenIds(s).has(f.id)) continue;
      if (reach(s, p.id).stops.indexOf(to) < 0) continue;
      found = { s, p: p.id, to, mid, f: f.id, path }; break outer;
    }
  }
  c.ok(!!found, 'a hidden foe can stand on the path of a reachable stop (reach walks through what you cannot see)');
  if (found) {
    const r = step(found.s, { t: 'move', unit: found.p, to: found.to }, combat);
    const mv = r.events.find((e) => e.t === 'move'), u = r.state.units.find((x) => x.id === found.p);
    c.ok(mv && mv.ambush === found.f && u.cell === found.path[1] && mv.to === found.path[1], 'AMBUSH: the walk stops on the cell before the hidden foe; the event names it', J({ mv, cell: u.cell, path: found.path }));
    c.ok(u.moved && !u.acted && u.amb === 1, 'the ambushed unit has moved and may still act');
    let threw = null; try { step(r.state, { t: 'cancel', unit: found.p }, combat); } catch (e) { threw = e; }
    c.ok(threw && threw.code === 'already-moved', 'its move cannot be cancelled (the foe was seen)', threw && threw.code);
    const nofog = JSON.parse(JSON.stringify(found.s)); delete nofog.fog;
    let thr2 = null; try { step(nofog, { t: 'move', unit: found.p, to: found.to }, combat); } catch (e) { thr2 = e; }
    c.ok(!thr2 ? reach(nofog, found.p).stops.indexOf(found.to) >= 0 : thr2.code === 'unreachable', 'without fog the same foe blocks the path (the old rule)');
    c.eq(J(ambushCut(found.s, found.s.units.find((x) => x.id === found.p), found.path)), J({ to: found.path[1], path: found.path.slice(0, 2), foe: found.f }), 'ambushCut names the stop, the cut path and the foe');
    c.ok(!hiddenIds(r.state).has(found.f), 'after the ambush the foe is in sight');
    // the hash differs from the fogless walk and replay matches
    c.eq(replay({ ...base({ fog: { sight: 1 } }), units: found.s.units, commands: [] }, combat).hash.length, 8, 'replay with fog hashes (8 hex)');
  }
}

/* 4. the manifest: fog and waves on the named stages; applyMapx */
const sm = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
{
  const J0 = sm.regions.johto.stages, K = sm.regions['kanto-uv'].stages;
  const by = (L, id) => L.find((s) => s.id === id);
  c.ok(by(J0, 'sprout2').fog && by(J0, 'sprout3').fog && by(K, 'mtmoon-1f').fog, 'fog on Sprout Tower 2F and 3F (dark in the ROM) and Mt. Moon 1F');
  c.ok(by(J0, 'sprout3').reinforce && by(J0, 'violet-gym').reinforce && by(K, 'cerulean-gym').reinforce, 'waves on Sprout Tower 3F, the Violet Gym and the Cerulean Gym');
  const others = [...J0, ...K].filter((s) => !['sprout2', 'sprout3', 'mtmoon-1f'].includes(s.id) && s.fog);
  c.eq(others.map((s) => s.id), [], 'no other stage has fog');
}
{
  let cc = campaignStage('sprout3', { level: 12 });
  const g = G.C.stage(cc).game, m = cc.inner;
  c.ok(m.sim.fog && m.sim.reserve && m.sim.reserve.length === 2 && m.sim.reserve.every((r) => r.turn === 3 && r.unit.extra), 'Sprout 3F: fog, and 2 wild Pokemon due on turn 3', J(m.sim.reserve && m.sim.reserve.map((r) => [r.turn, r.unit.species, r.unit.level])));
  const node = G.region.nodes.find((n) => n.id === 'sprout');
  c.ok(m.sim.reserve.every((r) => node.wild.slots.some((sl) => sl.species === r.unit.species && r.unit.level >= Math.min(sl.min, sl.max) && r.unit.level <= Math.max(sl.min, sl.max))), "the wave's species and levels are slots of the ROM's Sprout Tower land table");
  const wmap = G.region && G.kit.world.map(24, 4);
  const wp = wmap.events.warps[1];
  const sr = g.stage.rect;   // [win:stage] the battle's window of the map (rect in map cells)
  c.eq(m.sim.reserve[0].cell, (wp.y - sr.y) * sr.w + (wp.x - sr.x), 'the wave comes at the ROM warp 1 of map 24.4 (the ladder)');
  c.ok(m.sim.units.filter((u) => u.eye).every((u) => u.eye === eyeOf(G.kit.pack, u.species)), 'every unit carries its own eye bonus on a fog stage');
  const gym = campaignStage('violet-gym', { level: 12 });
  const gm = gym.inner, foes = gm.sim.units.filter((u) => u.side === 1);
  c.ok(gm.sim.reserve && gm.sim.reserve.length > 0 && gm.sim.reserve.every((r) => r.turn === 3) && !foes.some((u) => (u.trainer | 0) === 0), "Violet Gym: trainer 0's ROM party is not on the map; it walks in on turn 3", J(gm.sim.reserve && gm.sim.reserve.map((r) => r.unit.id)));
  c.ok(!gm.sim.fog, 'the Violet Gym has no fog');
  const rt = campaignStage('route31', { level: 9 });
  c.ok(!rt.inner.sim.fog && !rt.inner.sim.reserve, 'Route 31: neither (the stage as before)');
}

/* 5. play: the warning, the arrival, the STATUS line; screenshots */
{
  let cc = campaignStage('sprout3', { level: 14, seed: 4 });
  const g = G.C.stage(cc).game, T = g.tactics;
  let introShot = false, markShot = false, warnShot = false, arriveShot = false, panelShot = false, arrived = 0, warnLines = null, introLines = null;
  const sh = (name) => { const f = G.render(cc); gold.check(c, name, frameHash(f)); console.log('png', png(f, name)); };
  for (let i = 0; i < 200000 && cc.scene === 'battle' && !arriveShot; i++) {
    const a = cc.inner.cur, s = cc.inner.sim;
    if (a && a.k === 'mxBanner' && a.t === 20 && !introShot && s.turn === 1) { introShot = true; introLines = G.C.view(cc).inner.mx.banner.lines; sh('mapx-intro-banner'); }
    if (a && a.k === 'mxBanner' && a.t === 20 && !warnShot && s.turn === 3 && s.phase === 0) { warnShot = true; warnLines = G.C.view(cc).inner.mx.banner.lines; sh('mapx-wave-warning'); }
    if (a && a.k === 'mxArrive') { if (a.t === 1) arrived++; if (a.t === 4 && !arriveShot) { arriveShot = true; sh('mapx-wave-arrive'); } }
    if (!T.busy(cc.inner) && s.phase === 0 && !s.over) {
      const v = G.C.view(cc).inner;
      if (s.turn === 2 && !markShot && v.mx && v.mx.marks) {
        // the turn before: the marks blink on the wave cell; the camera on it
        const mk = v.mx.marks[0]; cc.inner.cursor = mk.cell; cc.inner.cam = { x: Math.max(0, Math.min(23 * 16 - 240, (mk.cell % 23) * 16 - 112)), y: Math.max(0, Math.min(19 * 16 - 160, ((mk.cell / 23) | 0) * 16 - 72)) }; cc.inner.camGoal = cc.inner.cam;
        cc.inner.tick = 0; markShot = true; sh('mapx-wave-mark');
        c.ok(v.mx.marks.length === 1 && v.mx.marks[0].cell === s.reserve[0].cell, 'turn 2 (the turn before): the mark is on the wave cell');
        cc = G.press(cc, 'start').model; cc.inner.menu.cursor = G.C.view(cc).inner.menu.rows.findIndex((r) => r.id === 'gxStatus'); cc = G.press(cc, 'a').model;
        const p = G.C.view(cc).inner.gx.panel;
        c.eq(J(p.mx), J(['FOG OF WAR', 'REINFORCEMENTS TURN 3']), 'STATUS: FOG OF WAR and REINFORCEMENTS TURN 3');
        c.ok(p.speed.filter((r) => r.side === 1).length === s.units.filter((u) => u.side === 1 && u.alive).length - hiddenIds(s).size, 'STATUS lists only the foes in sight', p.speed.filter((r) => r.side === 1).length);
        sh('mapx-status-panel'); panelShot = true;
        cc = G.press(cc, 'b').model; cc = G.press(cc, 'b').model;
      }
      cc = G.press(cc, 'start').model;                              // END TURN (the prompt if units are ready: YES)
      const vv = G.C.view(cc).inner;
      if (vv.menu) { cc.inner.menu.cursor = vv.menu.rows.findIndex((r) => r.id === 'end'); cc = G.press(cc, 'a').model; }
      if (cc.inner.mode === 'gxConfirm') { cc.inner.gx.confirm.cur = 0; cc = G.press(cc, 'a').model; }
      continue;
    }
    cc = G.tick(cc).model;
  }
  c.ok(introShot && J(introLines) === J(['FOG OF WAR', 'REINFORCEMENTS TURN 3']), 'the stage opens with FOG OF WAR / REINFORCEMENTS TURN 3', J(introLines));
  c.ok(markShot && panelShot, 'the turn before, the wave mark and the STATUS line were shown');
  c.ok(warnShot && J(warnLines) === J(['REINFORCEMENTS INCOMING', 'TURN 3']), 'turn 3 player phase: REINFORCEMENTS INCOMING', J(warnLines));
  c.ok(arriveShot && arrived >= 1, 'the enemy phase of turn 3: the wave blinks in (' + arrived + ')');
}
{
  // the Violet Gym's wave from the door, and the fog frames of Sprout 2F and Mt. Moon (with the hidden foes not drawn)
  let cc = campaignStage('sprout2', { level: 12 });
  const T = G.C.stage(cc).game.tactics;
  for (let i = 0; i < 6000 && T.busy(cc.inner); i++) cc = G.tick(cc).model;
  const v = G.C.view(cc).inner, hid = hiddenIds(cc.inner.sim);
  c.ok(v.mx && v.mx.fog && v.mx.fog.length > 0, 'Sprout 2F: unseen cells are fogged');
  c.ok(v.units.filter((u) => hid.has(u.id)).every((u) => !u.visible) && hid.size > 0, 'a hidden foe is not drawn', J([...hid]));
  const f = G.render(cc); gold.check(c, 'mapx-fog-sprout2', frameHash(f)); console.log('png', png(f, 'mapx-fog-sprout2'));
  cc = G.press(cc, 'select').model;
  const dz = G.C.view(cc).inner.gx.danger;
  const allDz = dangerCells({ ...cc.inner.sim, fog: undefined }, 1);
  c.ok(dz && dz.cells.length < allDz.length, 'the danger zone (SELECT) shows only the foes in sight', dz && dz.cells.length + ' < ' + allDz.length);
  const { dangerOf } = await tmod('danger.js');
  const want = [...new Set(cc.inner.sim.units.filter((u) => u.side === 1 && u.alive && !hid.has(u.id)).flatMap((u) => dangerOf(cc.inner.sim, u.id)))].sort((a, b) => a - b);
  c.eq(J(dangerCells(cc.inner.sim, 1)), J(want), 'the danger zone is exactly the union over the foes in sight');
}

{
  // THE AMBUSH through the buttons (Sprout 2F, sight 2): a unit of yours chooses a stop whose path runs through a foe it cannot see.
  // [win:stage] on the stage's whole rect (a battle begun before the rule feature 'win', resumed): in the window your units start in its corner,
  // with no walk long enough to pass a foe unseen
  let cc = (() => {
    const idx = G.story.stages.findIndex((s) => s.id === 'sprout2'), node = G.region.nodes[G.C.nodeOfStage(idx)].id, F = RULES_FEATURES.filter((f) => f !== 'win');
    const roster = [152, 155, 158, 152].map((sp) => ({ ...newMember(pack, sp, 12), held: 0 }));
    const g0 = G.stageGame(idx, 152, roster, {}, false, F), m0 = g0.tactics.begin(1);
    // one command (the fourth unit waits) so the save is a battle under way: CONTINUE resumes it on its own features (campaign.js)
    const battle = { kind: 'story', stage: idx, node, deploy: [0, 1, 2, 3], roster, seed: 1, bag: {}, commands: [{ t: 'wait', unit: 'P3' }], genre: g0.tactics.genreSave(m0) };
    const c0 = G.C.init({ seed: 1, saved: { run: { starter: 152, roster, cleared: idx, at: node, bag: {} }, battle, at: 0 }, speed: '2x' });
    return G.press(c0, 'a').model;
  })();
  c.ok(cc.scene === 'battle' && !(cc.inner.sim.feat || []).includes('win') && cc.inner.sim.terrain.h === 18, 'Sprout 2F on its whole rect (a battle begun before win)', J([cc.scene, cc.inner && cc.inner.sim.feat]));
  const T = G.C.stage(cc).game.tactics;
  for (let i = 0; i < 6000 && T.busy(cc.inner); i++) cc = G.tick(cc).model;
  const s = cc.inner.sim;
  c.eq(J(s.fog), J({ sight: 2 }), 'Sprout 2F: sight 2 in the dark tower (manifest)');
  let plan = null;
  for (const p of s.units.filter((u) => u.side === 0 && !u.acted)) {
    const r = reach(s, p.id);
    for (const to of r.stops) {
      let path = []; for (let x = to; x >= 0; x = r.prev[x]) path.push(x); path = path.reverse();
      for (let i = 2; i < path.length - 1 && !plan; i++) {
        const t2 = JSON.parse(JSON.stringify(s)), f = t2.units.find((u) => u.side === 1 && u.alive && hiddenIds(s).has(u.id));
        if (!f || t2.units.some((u) => u.alive && u.cell === path[i])) continue;
        f.cell = path[i];                                      // (test only: a hidden foe stands on that path cell)
        if (hiddenIds(t2).has(f.id) && reach(t2, p.id).stops.includes(to)) plan = { st: t2, p: p.id, to, foe: f.id, stop: path[i - 1] };
      }
      if (plan) break;
    }
    if (plan) break;
  }
  c.ok(!!plan, 'a stop exists whose path runs through a cell a hidden foe can stand on (MOV 4 against sight 2)');
  if (plan) {
    cc.inner.sim = plan.st; { const fc = plan.st.units.find((u) => u.id === plan.foe).cell, w = plan.st.terrain.w; Object.assign(cc.inner.shown[plan.foe], { cell: fc, x: (fc % w) * 16, y: ((fc / w) | 0) * 16 }); }
    const me = plan.st.units.find((u) => u.id === plan.p);
    cc.inner.cursor = me.cell; cc = G.press(cc, 'a').model;
    c.ok(cc.inner.mode === 'select', 'A on the unit: its reach');
    cc.inner.cursor = plan.to; cc = G.press(cc, 'a').model;
    const ev = cc.inner.sim.units.find((u) => u.id === plan.p);
    c.ok(ev.cell === plan.stop && ev.amb === 1, 'the walk stopped on the cell before the foe (AMBUSH)', J({ cell: ev.cell, want: plan.stop }));
    let shot = false;
    for (let i = 0; i < 3000 && T.busy(cc.inner); i++) { const a = cc.inner.cur; if (a && a.k === 'mxBanner' && a.t === 20 && !shot) { shot = true; c.eq(J(G.C.view(cc).inner.mx.banner.lines), J(['AMBUSH!', '']), 'the AMBUSH! banner'); const f = G.render(cc); gold.check(c, 'mapx-ambush', frameHash(f)); console.log('png', png(f, 'mapx-ambush')); } cc = G.tick(cc).model; }
    c.ok(shot, 'the ambush was shown');
    c.ok(cc.inner.mode === 'action', 'then the action menu: the ambushed unit may still act');
    cc = G.press(cc, 'b').model;
    c.ok(cc.inner.mode === 'action' && cc.inner.sim.units.find((u) => u.id === plan.p).cell === plan.stop, 'B does not take the move back');
    const fa = G.render(cc); gold.check(c, 'mapx-ambush-after', frameHash(fa)); console.log('png', png(fa, 'mapx-ambush-after'));
  }
}

/* 6. saves: gf; a battle saved before 'mapx' resumes without fog or waves */
{
  let cc = campaignStage('sprout3', { level: 12 });
  const T = G.C.stage(cc).game.tactics;
  for (let i = 0; i < 6000 && T.busy(cc.inner); i++) cc = G.tick(cc).model;
  const gs = T.genreSave(cc.inner);
  c.eq(J(gs.ft), J(RULES_FEATURES), "a campaign battle saves ft = the rule features it plays (with 'mapx')");
  const p = cc.inner.sim.units.find((u) => u.side === 0);
  cc = G.press(cc, 'a').model;
  // a save made by a build before 'mapx': genre without gf; the battle must resume with no fog and no reserve
  const b = { kind: 'story', stage: G.story.stages.findIndex((s) => s.id === 'sprout3'), node: 'sprout', deploy: cc.battle.deploy, roster: cc.battle.roster, seed: cc.battle.seed, bag: {}, commands: [{ t: 'wait', unit: p.id }], genre: { danger: false, rewinds: 3, gr: 2 } };
  const run = { ...cc.run };
  let c2 = G.C.init({ seed: 5, saved: { run, battle: b, at: 0 }, speed: '2x' });
  c2 = G.press(c2, 'a').model;
  c.ok(c2.scene === 'battle' && !c2.inner.sim.fog && !c2.inner.sim.reserve && c2.inner.log.length === 1, 'a save with no ft resumes the battle WITHOUT fog or waves (the rules it began under)', J({ scene: c2.scene, fog: c2.inner.sim && c2.inner.sim.fog, log: c2.inner.log && c2.inner.log.length }));
  c.eq(J(G.C.stage(c2).game.tactics.genreSave(c2.inner).ft), '[]', 'and it saves again as ft [] (it stays under its own rules)');
  const b2 = { ...b, genre: { ...b.genre, gr: RULES_VERSION, ft: ['mapx'] } };
  let c3 = G.C.init({ seed: 5, saved: { run, battle: b2, at: 0 }, speed: '2x' });
  c3 = G.press(c3, 'a').model;
  c.ok(c3.scene === 'battle' && c3.inner.sim.fog && c3.inner.sim.reserve, "a save with ft ['mapx'] resumes WITH fog and waves");
}

/* 7. versus: the hello carries the features; a peer on other features is refused (the compat test's harness) */
{
  const { createVersus } = await tmod('versus.js');
  const M = (k, o = {}) => ({ t: 'lstactics', v: 1, k, ...o });
  let seq = 1000;
  const mk = (extra = {}) => createVersus({ G, pages: [{ kind: 'rental', name: 'RENTAL', mons: [{ species: 6, moves: [] }] }], rng: () => (seq += 7919) >>> 0, romSha: 'x', ...extra });
  const H = mk(); H.press('a'); H.press('a'); H.press('start'); H.press('a'); H.net({ k: 'room', code: 'ABCDE' });
  const hello = (H.net({ k: 'up' }) || []).filter((e) => e.type === 'send').map((e) => e.msg).find((x) => x.k === 'hello');
  c.eq(hello && hello.feat, featKey(RULES_FEATURES), 'versus: the hello carries feat = the rule features key');
  const guest = () => { const g = mk(); g.press('down'); g.press('a'); g.press('a'); g.press('start'); g.net({ k: 'up' }); return g; };
  const ok = guest(), fxOk = ok.net({ k: 'msg', msg: M('hello', hello) });
  c.ok(ok.state().scene !== 'notice' && fxOk.some((e) => e.type === 'send' && e.msg.k === 'seedb'), 'versus (control): a hello with the same features is answered');
  for (const [ft, what] of [[undefined, 'no feat (a build before the features)'], ['', "feat ''"], ['mapx', "feat 'mapx' (track C's own build)"]]) {
    const g = guest(), h2 = { ...hello }; if (ft === undefined) delete h2.feat; else h2.feat = ft;
    const fx = g.net({ k: 'msg', msg: M('hello', h2) });
    c.ok(g.state().scene === 'notice' && fx.some((e) => e.type === 'close') && !g.state().match, 'versus: a hello with ' + what + ' is refused and the link closed');
  }
  const teams = [[{ species: 6, moves: [] }], [{ species: 6, moves: [] }]];
  c.ok(!mk({ room: 'ABCDE', role: 'host', resume: { v: 1, rules: RULES_VERSION, room: 'ABCDE', role: 'host', seed: 5, map: 0, teams, cmds: [] } }).state().match, 'versus: a saved match with no feat is not replayed');
  c.ok(!!mk({ room: 'ABCDE', role: 'host', resume: { v: 1, rules: RULES_VERSION, feat: featKey(RULES_FEATURES), room: 'ABCDE', role: 'host', seed: 5, map: 0, teams, cmds: [] } }).state().match, 'versus (control): a saved match with this build\'s feat is replayed');
}

/* 8. the Kanto gym approach on the second ROM: the Cerulean Gym's first trainer walks in on turn 3; Mt. Moon 1F is fogged */
{
  const UV_PATH = process.env.TACTICS_UV || path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
  if (!fs.existsSync(UV_PATH)) c.ok(false, 'Ultra Violet ROM missing at ' + UV_PATH);
  else {
    const b = fs.readFileSync(UV_PATH); G.addRom('uv', new Uint8Array(b.buffer, b.byteOffset, b.length));
    const R = G.regions['kanto-uv'], { newMember } = await tmod('progress.js');
    const idx = (id) => R.story.stages.findIndex((s) => s.id === id);
    const mem = [newMember(R.pack, 7, 20), newMember(R.pack, 4, 20)];
    const gym = R.stageGame(idx('cerulean-gym'), 7, mem);
    const T = gym.tactics, m = T.begin(9);
    const tr = R.story.stages[idx('cerulean-gym')].trainers(7);
    c.ok(m.sim.reserve && m.sim.reserve.length === tr[0].trainer.party.length && m.sim.reserve.every((r) => r.turn === 3), "Cerulean Gym: trainer 0's whole ROM party waits as the turn-3 wave", J(m.sim.reserve && m.sim.reserve.map((r) => [r.unit.species, r.unit.level])));
    const wp = R.world.map(7, 5).events.warps[2], gr = gym.stage.rect, gt = m.sim.terrain;   // [win:stage] the battle's window of the gym
    const wx = wp.x - gr.x, wy = wp.y - gr.y, inWin = wx >= 0 && wy >= 0 && wx < gr.w && wy < gr.h;
    const dDoor = (cl) => Math.abs((cl % gr.w) - wx) + Math.abs(((cl / gr.w) | 0) - wy);
    const standable = [...Array(gr.w * gr.h).keys()].filter((cl) => TR.canStand(gt, { traits: {} }, cl));
    if (inWin) c.eq(m.sim.reserve[0].cell, wy * gr.w + wx, 'it comes at the gym door (ROM warp 2)');
    else c.ok(standable.includes(m.sim.reserve[0].cell) && standable.every((cl) => dDoor(cl) >= dDoor(m.sim.reserve[0].cell)), 'it comes at the gym door (ROM warp 2), outside the window: at the window cell nearest it', J({ door: [wp.x, wp.y], win: gr, cell: m.sim.reserve[0].cell }));
    c.ok(m.sim.units.filter((u) => u.side === 1).every((u) => (u.trainer | 0) === 1), 'only the second trainer stands in the gym at the start');
    let mm = m; for (let i = 0; i < 4000 && T.busy(mm); i++) mm = T.tick(mm).model;
    const f = gym.screen.render(T.view(mm)); gold.check(c, 'mapx-cerulean-start', frameHash(f)); console.log('png', png(f, 'mapx-cerulean-start'));
    const moon = R.stageGame(idx('mtmoon-1f'), 7, mem), mt = moon.tactics.begin(9);
    c.ok(mt.sim.fog && mt.sim.fog.sight === 2 && hiddenIds(mt.sim).size > 0, 'Mt. Moon 1F: fog of war, sight 2, foes hidden at the start', J([...hiddenIds(mt.sim)]));
    let mo = mt; for (let i = 0; i < 4000 && moon.tactics.busy(mo); i++) mo = moon.tactics.tick(mo).model;
    const fm = moon.screen.render(moon.tactics.view(mo)); gold.check(c, 'mapx-fog-mtmoon', frameHash(fm)); console.log('png', png(fm, 'mapx-fog-mtmoon'));
  }
}
gold.write();
c.finish();
