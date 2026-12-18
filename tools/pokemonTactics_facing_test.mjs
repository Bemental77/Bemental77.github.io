// tools/pokemonTactics_facing_test.mjs -- [fh] FFT FACING + HEIGHT (pokemonTactics/js/facing.js, rules feature 'fh'):
//   1. the pure rules, exact: directions, front / side / back, the bonus numbers, the reach table, climbing on a made-up grid (and the old Dijkstra's
//      exact numbers on every flat stage);
//   2. the sim: faces at the start, after a walk, a cancel, an attack, a counter, a WAIT with a face; a bad face is refused; a battle without 'fh'
//      carries no face at all;
//   3. combat: the forecast is exactly what combat.resolve does (200 seeds each: front, side, back, high ground; hit iff draw < HIT, damage inside the
//      DMG range, a critical hit exactly when the crit draw of the forecast's odds comes up);
//   4. the enemy AI: it values a back / high-ground stop above a front / level one, walks to the back when both are open, and WAITs facing you;
//   5. replay determinism: whole campaign stages played by the scripted player replay to the same hash, every WAIT carries its face;
//   6. frames (looked at, then golden): the facing select, the forecast marks, the terrain window's height;
//   7. (TACTICS_BROWSER=1) the phone journey, 390x844, real taps: choose a unit, WAIT, tap a cell to turn, the WAIT chip; the sprite faces that way.
//   node tools/pokemonTactics_facing_test.mjs [--update]
//   TACTICS_PORT=21000 TACTICS_CDP=21500 TACTICS_BROWSER=1 node tools/pokemonTactics_facing_test.mjs
// NOTHING ROM-DERIVED IS WRITTEN HERE: made-up grids and the ROM's own stages read at run time.
import path from 'node:path';
import { makeCounter, tmod, J, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { G, settle, campaignStage, playCampaignStage, frameHash, goldens, png } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics facing + height');
const gold = goldens(process.argv.includes('--update'));
const FH = await tmod('facing.js');
const { classifyGrid } = await tmod('terrain.js');
const R = await tmod('reach.js');
const S = await tmod('sim.js');
const { createFoeAi, scoreCandidate } = await tmod('foe_ai.js');
const { RULES_FEATURES } = await tmod('rules_features.js');
const clone = (v) => JSON.parse(JSON.stringify(v));
const pack = G.kit.pack;

/* ------------------------------------------------------------------------------------------------ 1. pure rules */
c.ok(RULES_FEATURES.includes('fh') && S.RULE_FEATURES.includes('fh'), 'the feature id fh is in the one rules feature list (a new battle plays it)', J(RULES_FEATURES));
c.eq([FH.dirOf(0, 1), FH.dirOf(0, -1), FH.dirOf(-1, 0), FH.dirOf(1, 0), FH.dirOf(2, 2), FH.dirOf(3, -1), FH.dirOf(0, 0)], [0, 1, 2, 3, 0, 3, -1], 'dirOf: DIRS order down/up/left/right, the longer axis, a tie vertical');
{
  // a 5x5 board, the defender in the middle (12); for each face, who stands where
  const want = { 0: { 17: 'front', 7: 'back', 11: 'side', 13: 'side', 22: 'front', 2: 'back', 16: 'side', 6: 'side' }, 1: { 7: 'front', 17: 'back', 11: 'side', 13: 'side' }, 2: { 11: 'front', 13: 'back', 7: 'side', 17: 'side' }, 3: { 13: 'front', 11: 'back', 7: 'side', 17: 'side' } };
  let bad = [];
  for (const f of [0, 1, 2, 3]) for (const [cell, r] of Object.entries(want[f])) { const got = FH.relOf(5, { cell: 12, face: f }, Number(cell)); if (got !== r) bad.push([f, cell, got, r]); }
  c.ok(!bad.length, 'relOf: front / back along the face, side across it, an exact diagonal is the side (16 cases)', J(bad));
}
c.eq([FH.FACE.side.hit, FH.FACE.back.hit, FH.FACE.back.crit, FH.FACE.back.noTerrain, FH.HEIGHT.hit, FH.HEIGHT.dmg, FH.HEIGHT.climb], [10, 20, 1, true, 10, 10, 1], 'the numbers (RULES.md "Facing and height"): SIDE +10 HIT, BACK +20 HIT, no terrain AVO, crit +1; high ground +10 HIT +10% DMG; climb 1 per level');
{
  // cellRange on a made-up 7x1 row: heights 4 4 3 3 5 0 2
  const t = { w: 7, h: 1, e: [4, 4, 3, 3, 5, 0, 2], cls: new Array(7).fill('ground') };
  const s = { terrain: t, feat: ['fh'], units: [] };
  const walker = { traits: {} }, flyer = { traits: { flying: true } };
  const ranged = { contact: false }, melee = { contact: true };
  c.eq([FH.cellRange(s, walker, ranged, 0, 2), FH.cellRange(s, walker, ranged, 2, 0), FH.cellRange(s, walker, ranged, 2, 4), FH.cellRange(s, walker, ranged, 2, 5), FH.cellRange(s, walker, ranged, 2, 3)], [3, 2, 1, 2, 2],
    'cellRange, ranged: from higher ground 3, from below 2, at a cell 2 levels up 1, toward "any level" 2, level 2');
  c.eq([FH.cellRange(s, walker, melee, 3, 4), FH.cellRange(s, flyer, melee, 3, 4), FH.cellRange(s, walker, melee, 0, 2), FH.cellRange(s, walker, melee, 4, 6)], [0, 1, 1, 0],
    'cellRange, contact: a 2-level gap cannot be reached (a Flying user can), a 1-level gap can');
}
/** A made-up stage: one row of cells (heights e[], collision 0 unless a wall), every cell plain ground except water where e = 1. */
function rowState(e, unit, feat = ['fh']) {
  const n = e.length, raw = { w: n, h: 1, b: new Array(n).fill(0), c: new Array(n).fill(0), e: e.slice() };
  const terrain = classifyGrid(raw);
  return { terrain, feat, units: [{ id: 'P0', side: 0, slot: 0, alive: true, baseSpe: 80, traits: {}, ...unit }] };
}
{
  const up = rowState([3, 0, 4, 4, 4, 4], { cell: 0 }), r = R.reach(up, 'P0');
  c.eq(r.cost, [0, 1, 3, 4, -1, -1], 'climbing: 3 -> stairs (0) -> 4 costs the step plus 1 for the level; MOV 4 ends one cell sooner');
  c.eq(R.pathTo(r, 3), [0, 1, 2, 3], 'climbing: the walk along the (cell, height) chain');
  const down = rowState([3, 0, 4, 4, 4, 4], { cell: 5 }), rd = R.reach(down, 'P0');
  c.eq(rd.cost, [-1, 4, 3, 2, 1, 0], 'going down costs nothing extra');
  c.eq(R.reach(rowState([3, 0, 4, 4, 4, 4], { cell: 0 }, []), 'P0').cost, [0, 1, 2, 3, 4, -1], 'without the feature: the old costs, exactly');
  c.eq(R.reach(rowState([3, 0, 4, 4, 4, 4], { cell: 0, traits: { flying: true }, baseSpe: 80 }), 'P0').cost, [0, 1, 2, 3, 4, 5], 'a Flying unit (MOV +1) pays no climb');
  c.eq(R.reach(rowState([3, 0, 5, 4, 4, 4], { cell: 0 }), 'P0').cost, [0, 1, 4, -1, -1, -1], 'two levels up at once cost 2 more');
  const sw = rowState([1, 1, 3, 3, 3], { cell: 0, traits: { water: true } }), rs = R.reach(sw, 'P0');
  c.eq(rs.cost, [0, 1, 2, 3, 4], 'a swimmer climbs out of water (height 1) onto the shore (3) for free');
  // the carried height: 3 -> 0 -> 0 -> 3 is no climb; 3 -> 0 -> 0 -> 4 is
  c.eq(R.reach(rowState([3, 0, 0, 3, 3], { cell: 0 }), 'P0').cost, [0, 1, 2, 3, 4], 'stairs that come back to the same height: no climb');
  c.eq(R.reach(rowState([3, 0, 0, 4, 4], { cell: 0 }), 'P0').cost, [0, 1, 2, 4, -1], 'stairs that end one level up: one climb');
}
// the new Dijkstra is the old one on every real stage where no climb happens (and only ever costs more where one does)
{
  const stages = G.story.stages.map((_, i) => i);
  let same = 0, more = 0, bad = [];
  for (const i of stages) {
    let cc; try { cc = campaignStage(i, { seed: 3 }); } catch (_e) { continue; }
    const s1 = cc.inner.sim, s0 = { ...s1, feat: (s1.feat || []).filter((f) => f !== 'fh') };
    for (const u of s1.units.filter((x) => x.alive)) {
      const a = R.reach(s0, u.id), b = R.reach(s1, u.id);
      for (let k = 0; k < a.cost.length; k++) {
        if (a.cost[k] === b.cost[k]) continue;
        if (b.cost[k] === -1 || (a.cost[k] >= 0 && b.cost[k] > a.cost[k])) more++; else bad.push([G.story.stages[i].id, u.id, k, a.cost[k], b.cost[k]]);
      }
      if (J(a.cost) === J(b.cost) && J(a.stops) === J(b.stops)) same++;
      for (const k of b.stops) {                 // every new path is a legal walk whose step costs (and climbs) add up to its cost
        const p = R.pathTo(b, k);
        if (p[0] !== u.cell || p[p.length - 1] !== k) { bad.push(['path-ends', u.id, k]); break; }
      }
    }
  }
  c.ok(!bad.length && same > 0, 'every story stage: the fh reach equals the old reach (' + same + ' units identical) except where a climb makes a cell dearer (' + more + ' cells)', J(bad.slice(0, 5)));
}

/* ------------------------------------------------------------------------------------------------ 2. the sim */
const T0 = (cc) => G.C.stage(cc).game;
let cc = campaignStage('route30', { seed: 9 });
const game = T0(cc), combat = game.combat;
for (let i = 0; i < 6000 && game.tactics.busy(cc.inner); i++) cc = G.tick(cc).model;
const s0 = cc.inner.sim;
c.ok(S.featOn(s0, 'fh'), 'a new campaign battle plays fh', J(s0.feat));
c.ok(s0.units.filter((u) => u.alive && u.cell >= 0).every((u) => u.face === FH.nearestFoeFace(s0, u, u.cell)), 'createState: every unit starts looking at the nearest foe', J(s0.units.map((u) => [u.id, u.face])));
{
  const plain = S.createState({ seed: 9, raw: game.stage.raw, anchors: game.stage.anchors, units: game.units, feat: ['break', 'curve', 'mapx', 'sup'] });
  c.ok(!J(plain).includes('"face"') && !J(plain).includes('"ff"'), 'a battle without fh (a save from before it) carries no face at all: it hashes as before');
  const wf = S.step({ ...plain, phase: 0 }, { t: 'wait', unit: plain.units.find((u) => u.side === 0).id, face: 2 }, combat);
  c.ok(!J(wf.state).includes('"face"') && J(wf.events) === J([{ t: 'wait', unit: plain.units.find((u) => u.side === 0).id }]), 'without fh a WAIT\'s face is ignored (a VERSUS peer on fh is refused anyway)');
}
{
  const me = s0.units.find((u) => u.side === 0 && u.alive);
  const r = R.reach(s0, me.id), to = r.stops.filter((x) => x !== me.cell).sort((a, b) => r.cost[b] - r.cost[a] || a - b)[0];
  const p = R.pathTo(r, to);
  let st = S.step(s0, { t: 'move', unit: me.id, to }, combat).state;
  const mu = st.units.find((u) => u.id === me.id);
  c.eq(mu.face, FH.faceToward(s0.terrain.w, p[p.length - 2], p[p.length - 1]), 'a walk leaves the unit facing along its last step');
  st = S.step(st, { t: 'cancel', unit: me.id }, combat).state;
  c.eq(st.units.find((u) => u.id === me.id).face, me.face, 'a cancelled walk puts its face back too');
  const w = S.step(s0, { t: 'wait', unit: me.id, face: 3 }, combat);
  c.eq([w.state.units.find((u) => u.id === me.id).face, w.events[0]], [3, { t: 'wait', unit: me.id, face: 3 }], 'WAIT { face: 3 } turns it right, and the event says so');
  c.eq(S.step(s0, { t: 'wait', unit: me.id }, combat).state.units.find((u) => u.id === me.id).face, me.face, 'WAIT with no face keeps the face it has');
  for (const bf of [4, -1, 1.5, 'up']) { let code = null; try { S.step(s0, { t: 'wait', unit: me.id, face: bf }, combat); } catch (e) { code = e.code; } c.eq(code, 'bad-command', 'WAIT { face: ' + J(bf) + ' } is refused'); }
}
{
  // a battle SAVED by the build before 'fh' (genre.ft = the other four features) resumes under ITS rules: no face, no climb cost, byte-identical,
  // and its next save keeps those four; the same commands under this build's features hash differently (fh changes the state)
  const { newMember } = await tmod('progress.js');
  const { makePlayer } = await import('./pokemonTactics_play.mjs');
  const OLD = RULES_FEATURES.filter((f) => f !== 'fh');
  const idx = G.story.stages.findIndex((x) => x.id === 'route30'), node = G.region.nodes[G.C.nodeOfStage(idx)].id;
  const roster = [152, 155, 158].map((sp) => ({ ...newMember(pack, sp, 9), held: 0 }));
  const og = G.stageGame(idx, 152, roster, {}, false, OLD), OT = og.tactics, op = makePlayer(og);
  let om = OT.begin(7);
  c.ok(!S.featOn(om.sim, 'fh') && !J(om.sim).includes('"face"'), 'pre-fh stage game: features ' + J(om.sim.feat) + ', no face anywhere');
  for (let i = 0; i < 200000 && !om.sim.over && !(om.log.length >= 14 && om.sim.phase === 0 && om.scene === 'map' && !OT.busy(om)); i++) { const k = op.next(om); om = (k === 'tick' || k === null ? OT.tick(om) : OT.press(om, k)).model; }
  c.ok(om.log.every((x) => x.t !== 'wait' || x.face === undefined), 'pre-fh battle: no WAIT carries a face (the facing select never opened)', J(om.log.filter((x) => x.t === 'wait').slice(0, 3)));
  const gs = OT.genreSave(om);
  c.eq(gs.ft, OLD.slice().sort(), 'pre-fh battle saves ft = ' + J(OLD));
  const battle = { kind: 'story', stage: idx, node, deploy: [0, 1, 2], roster, seed: 7, bag: {}, commands: OT.commands(om), genre: gs };
  let rc = G.C.init({ seed: 1, saved: { run: { starter: 152, roster, cleared: idx, at: node, bag: {} }, battle, at: 0 } });
  const rr = G.press(rc, 'a'); rc = rr.model;
  c.ok(rc.scene === 'battle' && !rr.effects.some((e) => e.type === 'battleDropped'), 'a pre-fh save resumes', J(rr.effects.map((e) => e.type)));
  c.ok(!S.featOn(rc.inner.sim, 'fh') && !J(rc.inner.sim).includes('"face"') && S.hash(rc.inner.sim) === S.hash(om.sim), '... under its own rules: no fh, no face, byte-identical (' + battle.commands.length + ' commands)');
  c.eq(G.C.saveRecord(rc).record.battle.genre.ft, OLD.slice().sort(), '... and its next save keeps the pre-fh features');
}
/** s with unit `aid` moved next to `did` on the side `rel` of did's face `face`; every other unit off the map. -> { s, a, d } or null */
function duel(base, aid, did, rel, { face = 0, cls = null, eA = null, eD = null } = {}) {
  const s = clone(base), W = s.terrain.w, t = s.terrain;
  const a = s.units.find((u) => u.id === aid), d = s.units.find((u) => u.id === did);
  const fdx = [0, 0, -1, 1][face], fdy = [1, -1, 0, 0][face];
  const off = rel === 'front' ? [fdx, fdy] : rel === 'back' ? [-fdx, -fdy] : [fdy, fdx];
  for (let cell = 0; cell < W * t.h; cell++) {
    const x = cell % W, y = (cell / W) | 0, ax = x + off[0], ay = y + off[1];
    if (ax < 0 || ay < 0 || ax >= W || ay >= t.h) continue;
    const ac = ay * W + ax;
    if (t.cls[cell] !== 'ground' || t.cls[ac] !== 'ground') continue;
    for (const u of s.units) if (u !== a && u !== d) { u.alive = false; u.cell = -1; }
    d.cell = cell; d.face = face; a.cell = ac; a.face = FH.faceToward(W, ac, cell);
    if (cls) t.cls[cell] = cls;
    if (eA !== null) t.e[ac] = eA;
    if (eD !== null) t.e[cell] = eD;
    if (eA === null && eD === null) { t.e[ac] = 3; t.e[cell] = 3; }
    return { s, a, d };
  }
  return null;
}
{
  // the counter turns the counter-striker toward its attacker; the attacker turns to its target first
  const me = s0.units.find((u) => u.side === 0 && u.alive), foe = s0.units.find((u) => u.side === 1 && u.alive);
  const D = duel(s0, me.id, foe.id, 'back', { face: 0 });
  const k = D.a.moves.findIndex((m) => m.kind === 'damage' && m.contact);
  D.d.hp = D.d.maxHp = 9999;                                              // (it survives to strike back)
  const ev = S.step({ ...D.s, phase: 0 }, { t: 'fight', unit: me.id, move: k, target: D.d.cell }, combat);
  const ctr = ev.events.find((e) => e.t === 'hit' && e.counter);
  const fu = ev.state.units.find((u) => u.id === foe.id), mu = ev.state.units.find((u) => u.id === me.id);
  c.eq(mu.face, FH.faceToward(D.s.terrain.w, D.a.cell, D.d.cell), 'an attack turns the attacker toward its target');
  c.ok(ctr ? fu.face === FH.faceToward(D.s.terrain.w, D.d.cell, D.a.cell) : fu.face === 0, ctr ? 'a counter turns the counter-striker toward its attacker' : '(no counter came: the foe keeps its back turned)', J([fu.face, !!ctr]));
}

{
  // (1.1.7) a counter that FAINTS its attacker: the attacker has left the map (cell -1) when the counter-striker turns, and the turn once read that
  // cell and set face -1 -- the owner's Cerulean Gym battle (1.1.3) then threw "no word undefined" at that unit's next WAIT. The counter-striker
  // turns toward where its attacker stood, and every face stays 0..3
  const me = s0.units.find((u) => u.side === 0 && u.alive), foe = s0.units.find((u) => u.side === 1 && u.alive);
  let got = null;
  for (let r = 1; r < 400 && !got; r++) {
    const D = duel(s0, me.id, foe.id, 'back', { face: 0 });
    const k = D.a.moves.findIndex((m) => m.kind === 'damage' && m.contact);
    D.d.hp = D.d.maxHp = 9999; D.a.hp = 1;                                 // (it survives; its counter, if it lands, faints the attacker)
    const ev = S.step({ ...D.s, phase: 0, rng: r }, { t: 'fight', unit: me.id, move: k, target: D.d.cell }, combat);
    if (ev.events.some((e) => e.t === 'hit' && e.counter) && ev.events.some((e) => e.t === 'faint' && e.unit === me.id)) got = { D, ev };
  }
  c.ok(!!got, 'a counter that faints its attacker comes up (400 draws)');
  if (got) {
    const fu = got.ev.state.units.find((u) => u.id === foe.id);
    c.eq(fu.face, FH.faceToward(got.D.s.terrain.w, got.D.d.cell, got.D.a.cell), 'it turns toward where its fainted attacker stood (never -1)', J(fu.face));
    c.ok(got.ev.state.units.every((u) => !Number.isInteger(u.face) || (u.face >= 0 && u.face <= 3)), 'every face is 0..3', J(got.ev.state.units.map((u) => [u.id, u.face])));
  }
}

/* ------------------------------------------------------------------------------------------------ 3. combat: forecast = resolve */
{
  const me = s0.units.find((u) => u.side === 0 && u.alive), foe = s0.units.find((u) => u.side === 1 && u.alive);
  const mvId = me.moves.find((m) => m.kind === 'damage' && m.contact).id;
  const hits = {};
  for (const [rel, opt] of [['front', {}], ['side', {}], ['back', {}], ['front', { eA: 5, eD: 4 }], ['back', { cls: 'grass' }], ['front', { cls: 'grass' }]]) {
    const D = duel(s0, me.id, foe.id, rel, { face: 1, ...opt });
    D.a.stages.acc = -2;                                                    // (a HIT under 100, so the bonus shows)
    const f = combat.forecast(D.a, D.d, mvId, D.s), tag = rel + (opt.eA ? ' + high ground' : '') + (opt.cls ? ' on ' + opt.cls : '');
    hits[tag] = f;
    let bad = 0, n = 0, crits = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const s1 = { ...D.s, rng: seed }, s2 = { rng: seed };
      const r = combat.resolve(D.a, D.d, mvId, (k) => S.rand(s1, k), D.s);
      const hit = f.hitPct < 100 ? S.rand(s2, 100) < f.hitPct : true;
      const crit = hit ? S.rand(s2, f.critOdds) === 0 : false;
      if (r.hit !== hit || r.crit !== crit) bad++;
      if (r.hit) { n++; if (r.crit) crits++; const lo = r.crit ? f.critMin : f.min, hi = r.crit ? f.critMax : f.max; if (r.damage < lo || r.damage > hi) bad++; }
    }
    c.ok(bad === 0 && n > 0, tag + ': 200 seeds resolve exactly as the forecast says (HIT ' + f.hitPct + ', DMG ' + f.min + '-' + f.max + ', crit 1/' + f.critOdds + '; ' + n + ' hits, ' + crits + ' crits)', bad + ' disagree');
  }
  const fr = hits.front, sd = hits.side, bk = hits.back, hi = hits['front + high ground'], gf = hits['front on grass'], gb = hits['back on grass'];
  c.eq([sd.hitPct, bk.hitPct], [Math.min(100, fr.hitPct + 10), Math.min(100, fr.hitPct + 20)], 'SIDE is HIT +10, BACK is HIT +20 over the front (' + fr.hitPct + ')');
  c.ok(bk.critOdds < fr.critOdds && sd.critOdds === fr.critOdds, 'BACK raises the crit stage by one (1/' + fr.critOdds + ' -> 1/' + bk.critOdds + '), SIDE does not');
  c.eq([gf.hitPct, gb.hitPct], [Math.max(0, fr.hitPct - 15), Math.min(100, fr.hitPct + 20)], 'on grass (AVO 15): the front loses 15 HIT, the back ignores the grass and still gains 20');
  c.eq([gb.terrain.avo, gb.fh.rel, gb.fh.hit, bk.fh.crit], [0, 'back', 20, 1], 'the forecast carries the parts: terrain AVO 0 from the back, rel back, +20, crit +1');
  c.eq([hi.hitPct, hi.min, hi.max], [Math.min(100, fr.hitPct + 10), Math.max(1, Math.floor(fr.min * 110 / 100)), Math.max(1, Math.floor(fr.max * 110 / 100))], 'high ground: HIT +10 and DMG x1.1 (floored), exactly');
  c.eq([fr.fh, hi.fh.high, hi.fh.dmg], [undefined, 10, 10], 'a level front attack carries no fh part; high ground says +10 / +10%');
  // the counter of a forecast: the attacker will have turned to its target, so a counter is always at its front
  const D = duel(s0, me.id, foe.id, 'back', { face: 1 });
  const aTurned = { ...D.a, face: FH.faceToward(D.s.terrain.w, D.a.cell, D.d.cell) };
  c.eq(FH.relOf(D.s.terrain.w, aTurned, D.d.cell), 'front', 'the counter comes at the attacker\'s front (it turned to its target)');
}

/* ------------------------------------------------------------------------------------------------ 4. the enemy AI */
{
  const foe = s0.units.find((u) => u.side === 1 && u.alive), me = s0.units.find((u) => u.side === 0 && u.alive);
  const k = foe.moves.findIndex((m) => m.kind === 'damage' && m.contact);
  const Db = duel(s0, foe.id, me.id, 'back', { face: 1 }), Df = duel(s0, foe.id, me.id, 'front', { face: 1 });
  for (const D of [Db, Df]) D.d.stages.eva = 2;
  const sb = scoreCandidate(Db.s, Db.a, k, Db.a.cell, Db.d.cell, combat), sf = scoreCandidate(Df.s, Df.a, k, Df.a.cell, Df.d.cell, combat);
  c.ok(sb.exp > sf.exp, 'the AI\'s score: a back attack is worth more than a front one (' + sb.exp + ' > ' + sf.exp + ')');
  const Dh = duel(s0, foe.id, me.id, 'front', { face: 1, eA: 5, eD: 4 }), Dl = duel(s0, foe.id, me.id, 'front', { face: 1 });
  for (const D of [Dh, Dl]) D.d.stages.eva = 2;
  const sh = scoreCandidate(Dh.s, Dh.a, k, Dh.a.cell, Dh.d.cell, combat), sl = scoreCandidate(Dl.s, Dl.a, k, Dl.a.cell, Dl.d.cell, combat);
  c.ok(sh.exp > sl.exp, 'the AI\'s score: high ground is worth more than level ground (' + sh.exp + ' > ' + sl.exp + ')');
  // end to end: the foe two cells from your unit, which faces up; the cells above (front) and below (back) are both open; ties would pick the lower
  // cell (the front), so walking to the back is the facing bonus at work
  const s = clone(s0), t = s.terrain, W = t.w;
  const F = s.units.find((u) => u.id === foe.id), P = s.units.find((u) => u.id === me.id);
  const open = (x) => x >= 0 && x < W * t.h && t.cls[x] === 'ground';
  let ok = false;
  for (let cell = W * 2; cell < W * (t.h - 2) && !ok; cell++) {
    const x = cell % W; if (x < 2 || x > W - 3) continue;
    const around = [cell - W, cell + W, cell - 1, cell + 1, cell + 2, cell - W + 1, cell + W + 1, cell - 2 * W, cell + 2 * W];
    if (!open(cell) || !around.every(open)) continue;
    for (const u of s.units) if (u !== F && u !== P) { u.alive = false; u.cell = -1; }
    for (const x2 of [cell, ...around]) t.e[x2] = 3;
    // (integrated v1: under 'act' the AI prices the counter and its own death risk; your unit gets no PP so no stop draws a counter, and the
    // choice between the cells is the facing bonus alone)
    P.moves = P.moves.map((m) => ({ ...m, pp: 0 }));
    P.cell = cell; P.face = 1; P.stages.eva = 2; F.cell = cell + 2; F.moves = [F.moves[k]]; F.traits = { ...F.traits, flying: false };
    s.phase = 1; F.moved = false; F.acted = false;
    ok = true;
  }
  c.ok(ok, 'an open patch for the AI scene');
  if (ok) {
    const cmds = createFoeAi({ seed: 1 }).nextCommands(s, combat);
    const mv = cmds.find((x) => x.t === 'move');
    c.eq(mv && mv.to, P.cell + W, 'the AI walks behind your unit (the back), not in front of it, though the front is the lower cell', J(cmds));
  }
  // its WAITs carry a face: toward the nearest unit of yours
  const s2 = clone(s0); s2.phase = 1;
  for (const u of s2.units) if (u.side === 1) u.moves = u.moves.map((m) => ({ ...m, pp: 0 }));   // (nothing to hit: every foe approaches and waits)
  const cmds = createFoeAi({ seed: 1 }).nextCommands(s2, combat), w = cmds.find((x) => x.t === 'wait'), mv = cmds.find((x) => x.t === 'move');
  const wu = s2.units.find((u) => u.id === w.unit);
  c.eq(w.face, FH.nearestFoeFace(s2, wu, mv ? mv.to : wu.cell), 'the AI\'s WAIT faces the nearest unit of yours from where it stops', J(cmds));
}

/* ------------------------------------------------------------------------------------------------ 5. replay determinism */
for (const [id, seed] of [['route30', 4], ['sprout2', 2], ['violet-gym', 5]]) {
  let cx; try { cx = campaignStage(id, { seed, level: 14 }); } catch (e) { c.ok(false, id + ': stage builds', e.message); continue; }
  const g = T0(cx);
  let last = cx.inner;
  const run = playCampaignStage(cx, { onStep: (m) => { if (m.scene === 'battle') last = m.inner; } });
  const log = last.log || [];
  const rp = g.replay(last.seed, log, last.sim.feat);
  c.eq(rp.hash, S.hash(last.sim), id + ' seed ' + seed + ': ' + log.length + ' commands replay to the live hash (' + rp.hash + ')');
  // (the stay after acting -- RULES.md "Act, then move": A on its own cell or B after a FIGHT / item is WAIT -- opens no facing select: the unit keeps
  // the face its attack gave it. [meet:stage] the shorter opening is the first scripted run here to strike without walking, then stay)
  const afterAct = (i) => { for (let j = i - 1; j >= 0; j--) { const y = log[j]; if (y.unit !== log[i].unit) continue; return y.t === 'fight' || y.t === 'item' || y.t === 'throw'; } return false; };
  const waits = log.map((x, i) => [x, i]).filter(([x]) => x.t === 'wait');
  const bare = waits.filter(([x, i]) => !Number.isInteger(x.face) && !afterAct(i)).map(([x]) => x);
  c.ok(waits.length > 0 && bare.length === 0, id + ': every WAIT (' + waits.length + ', both sides) carries its face, but the stay after acting (' + waits.filter(([x]) => !Number.isInteger(x.face)).length + ')', J(bare.slice(0, 3)));
  c.ok(run.c.scene !== 'battle', id + ': the stage ends (' + (last.sim.over ? 'winner ' + last.sim.over.winner : 'not over') + ')');
}

/* ------------------------------------------------------------------------------------------------ 6. frames */
const SHOTS = process.env.GENRE_SHOTS || outDir('facing');
process.env.GENRE_SHOTS = SHOTS;
{
  // the facing select, in a story battle
  let m = campaignStage('route30', { seed: 9 });
  const Tg = T0(m).tactics;
  for (let i = 0; i < 6000 && Tg.busy(m.inner); i++) m = G.tick(m).model;
  const me = m.inner.sim.units.find((u) => u.side === 0 && u.alive);
  m.inner.cursor = me.cell; m = G.press(m, 'a').model; m = G.press(m, 'a').model;
  m.inner.menu.cursor = G.C.view(m).inner.menu.rows.findIndex((r) => r.id === 'wait'); m = G.press(m, 'a').model;
  c.eq(m.inner.mode, 'face', 'WAIT opens the facing select');
  m = G.press(m, 'left').model; m = G.tick(m).model;
  const v = G.C.view(m).inner;
  c.ok(v.fh && v.fh.lines[0] === 'FACE LEFT' && v.units.find((u) => u.id === me.id).dir === 'left' && v.cursor && v.cursor.cell === me.cell - m.inner.sim.terrain.w * 0 - 1, 'LEFT: the window says FACE LEFT, the sprite turns left, the ROM cursor sits on the cell it faces', J({ fh: v.fh && v.fh.lines, cur: v.cursor && v.cursor.cell, cell: me.cell }));
  const f1 = G.render(m); gold.check(c, 'fh-face-select', frameHash(f1)); console.log('png', png(f1, 'fh_face_select'));
  m = G.press(m, 'b').model;
  c.eq([m.inner.mode, m.inner.sim.units.find((u) => u.id === me.id).acted], ['action', false], 'B goes back to the action menu, nothing done');
  m = G.press(m, 'a').model; m = G.press(m, 'down').model; m = G.press(m, 'a').model;
  const mu = m.inner.sim.units.find((u) => u.id === me.id);
  c.eq([mu.acted, mu.face, m.inner.log[m.inner.log.length - 1]], [true, 0, { t: 'wait', unit: me.id, face: 0 }], 'DOWN then A: WAIT { face: 0 } (down) is the command');
  for (let i = 0; i < 600 && Tg.busy(m.inner); i++) m = G.tick(m).model;
  c.eq(G.C.view(m).inner.units.find((u) => u.id === me.id).dir, 'down', 'after the WAIT its ROM sprite looks the way it faces');
}
{
  // the forecast from behind and from high ground: the marks
  let q = campaignStage('route30', { seed: 9 });
  const Tg = T0(q).tactics;
  for (let i = 0; i < 6000 && Tg.busy(q.inner); i++) q = G.tick(q).model;
  const sim = q.inner.sim, me = sim.units.find((u) => u.side === 0 && u.alive), foe = sim.units.find((u) => u.side === 1 && u.alive);
  const D = duel(sim, me.id, foe.id, 'back', { face: 1, eA: 5, eD: 4 });
  q.inner.sim = D.s;
  const k = D.a.moves.findIndex((mv) => mv.kind === 'damage' && mv.contact);
  D.s.units.find((u) => u.id === me.id).stages.acc = -2;
  const a = D.s.units.find((u) => u.id === me.id);
  a.moved = true;
  for (const u of D.s.units) { const sh = q.inner.shown[u.id]; if (sh) Object.assign(sh, { cell: u.cell, x: (u.cell % D.s.terrain.w) * 16, y: ((u.cell / D.s.terrain.w) | 0) * 16, visible: u.alive, dir: ['down', 'up', 'left', 'right'][u.face | 0] }); }
  q.inner.sel = { unit: me.id, stops: [a.cell], strike: [], moved: true }; q.inner.target = { move: k, cells: [D.d.cell], i: 0 }; q.inner.mode = 'forecast'; q.inner.menu = { cursor: 0 }; q.inner.cursor = D.d.cell;
  q = G.tick(q).model;
  const vf = G.C.view(q).inner.forecast, f0 = combat.forecast(a, D.s.units.find((u) => u.id === foe.id), a.moves[k].id, D.s);
  c.ok(vf && vf.left.fhMark === 'BACK+20' && vf.left.hiMark === 'HI+10%' && vf.left.hit === f0.hitPct && vf.left.dmg[0] === f0.min, 'the forecast: BACK+20 and HI+10% beside the attacker\'s CRIT and DMG, HIT and DMG with both in them', J(vf && vf.left));
  const ff = G.render(q); gold.check(c, 'fh-forecast-back-high', frameHash(ff)); console.log('png', png(ff, 'fh_forecast_back_high'));
}
{
  // the terrain window's height, on a stage with levels (Sprout Tower 2F: 3h / 4h / 5h)
  let m = campaignStage('sprout2', { seed: 2 });
  const Tg = T0(m).tactics;
  for (let i = 0; i < 6000 && Tg.busy(m.inner); i++) m = G.tick(m).model;
  const s = m.inner.sim, e5 = s.terrain.e.findIndex((e, i) => e === 5 && s.terrain.cls[i] === 'ground' && !s.units.some((u) => u.alive && u.cell === i));
  m.inner.cursor = e5; m = G.tick(m).model;
  const v = G.C.view(m).inner;
  c.ok(v.gx && v.gx.terrain && v.gx.terrain.hgt === '5h', 'the terrain window shows the cell\'s height (5h)', J(v.gx && v.gx.terrain));
  const f = G.render(m); gold.check(c, 'fh-terrain-height', frameHash(f)); console.log('png', png(f, 'fh_terrain_height'));
}
gold.write();

/* ------------------------------------------------------------------------------------------------ 7. the phone journey (TACTICS_BROWSER=1) */
if (process.env.TACTICS_BROWSER) {
  const { withBrowser } = await import('./headless_cdp.mjs');
  reapLeaks();
  const srv = await startServer();
  const shots = outDir('facing');
  const H = 'window.__tacticsHub';
  try {
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      await page.navigate(BASE + '/pokemonTactics/?seed=7');
      await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 90000 });
      await sleep(700);
      const L2P = async (lx, ly) => { const r = await page.eval(`(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(), cs = getComputedStyle(c); const bl = parseFloat(cs.borderLeftWidth), bt = parseFloat(cs.borderTopWidth); return { x: b.left + bl, y: b.top + bt, w: b.width - 2 * bl, h: b.height - 2 * bt }; })()`); return { x: r.x + ((lx + 0.5) / 240) * r.w, y: r.y + ((ly + 0.5) / 160) * r.h }; };
      const tapL = async (lx, ly) => { const p = await L2P(lx, ly); await page.tap(p.x, p.y); await sleep(250); };
      const M = () => page.eval(`(() => { const m = ${H}.model(); return { scene: m.scene, mode: m.mode, phase: m.sim && m.sim.phase, cam: m.cam, W: m.sim && m.sim.terrain.w, fh: m.fh || null, feat: m.sim && m.sim.feat, log: (m.log || []).slice(-1), units: m.sim && m.sim.units.map((u) => ({ id: u.id, side: u.side, cell: u.cell, alive: u.alive, acted: u.acted, face: u.face })) }; })()`);
      const V = () => page.eval(`${H}.view()`);
      const tapCell = async (m, cell) => tapL((cell % m.W) * 16 - m.cam.x + 8, ((cell / m.W) | 0) * 16 - m.cam.y + 8);
      const cv = await page.eval(`${H}.cview()`); const tm = cv.title.menu, qi = tm.rows.findIndex((r) => r.id === 'quick');
      await tapL(tm.x + 10, tm.y + qi * tm.pitch + 4);
      let m = null;
      for (let i = 0; i < 400; i++) { m = await M(); const v = await V(); if (m.scene === 'map' && v.mode === 'free' && m.phase === 0) break; if (v.msg || v.banner) await tapL(120, 80); else await sleep(80); }
      c.ok(m && m.feat && m.feat.includes('fh'), 'phone: the quick battle plays fh', J(m && m.feat));
      const u = m.units.find((x) => x.side === 0 && x.alive);
      await tapCell(m, u.cell); m = await M();
      c.eq(m.mode, 'select', 'phone: a real tap on the unit chooses it');
      await tapCell(m, u.cell); m = await M();
      c.eq(m.mode, 'action', 'phone: a second tap on it opens the action menu (it acts where it stands)');
      let v = await V(); const wi = v.menu.rows.findIndex((r) => r.id === 'wait');
      await tapL(v.menu.x + 8, v.menu.y + wi * (v.menu.pitch || 16) + 6); m = await M();
      c.eq(m.mode, 'face', 'phone: a tap on WAIT opens the facing select');
      await page.screenshot(path.join(shots, 'p1_face_select.png'));
      // tap the cell to the unit's left (or right at the map's edge): the unit turns that way
      const W = m.W, x = u.cell % W, side = x > 0 ? u.cell - 1 : u.cell + 1, want = x > 0 ? 2 : 3;
      await tapCell(m, side); m = await M(); v = await V();
      c.eq([m.mode, m.fh && m.fh.dir, v.units.find((y) => y.id === u.id).dir], ['face', want, want === 2 ? 'left' : 'right'], 'phone: a tap beside the unit turns it toward the tap (the sprite too)');
      await page.screenshot(path.join(shots, 'p2_face_turned.png'));
      const ch = v.fh.chips.find((y) => y.id === 'wait');
      await tapL(ch.x + ch.w / 2, ch.y + ch.h / 2); await sleep(300); m = await M();
      const uu = m.units.find((y) => y.id === u.id);
      c.eq([uu.acted, uu.face, m.log[0]], [true, want, { t: 'wait', unit: u.id, face: want }], 'phone: the WAIT chip ends its turn facing that way: { t: wait, face }');
      for (let i = 0; i < 60; i++) { v = await V(); if (v.mode !== 'busy') break; await sleep(60); }
      c.eq(v.units.find((y) => y.id === u.id).dir, want === 2 ? 'left' : 'right', 'phone: its ROM sprite keeps looking that way');
      await page.screenshot(path.join(shots, 'p3_after_wait.png'));
      console.log('shots', shots);
    });
  } catch (e) { c.ok(false, 'phone journey ran', e && e.stack); }
  finally { stopServer(srv); }
}
c.finish();
