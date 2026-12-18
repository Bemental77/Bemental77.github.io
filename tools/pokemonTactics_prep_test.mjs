// tools/pokemonTactics_prep_test.mjs -- TRACK B (campaign / meta): PREPARATIONS, EVOLUTION AS PROMOTION, SUPPORTS.
//
//   node tools/pokemonTactics_prep_test.mjs [--update]      (TACTICS_BROWSER=1: also the page journey in a headless, muted Chrome)
//   TACTICS_SHOTS=<dir>  where the PNGs of every new screen go (default TACTICS_OUT/prep)
//
// 1 support.js: ranks, bonds, points from a battle's events, rank-ups, the party SWAP remap, a save's sup cleaned
// 2 the support bonus is a SIM rule: the same stage with and without a ranked pair in range forecasts and resolves a different HIT, the replay
//   hash differs, out of range it is the same; the rules feature tag ('sup') is in a campaign battle save, and a save without it resumes with no bonds
// 3 PREPARATIONS: a story battle's deploy screen has MAP / ITEMS beside BEGIN (keys R, X); MAP is the battle itself (the same seed, the same units on
//   the same cells as FIGHT then begins); X reads a foe's STATUS; A, A swaps two starting places; START fights; ITEMS opens the bag and B comes back
// 4 PROMOTION: promote.js's site rule on ROM evolutions (level, Tyrogue's branch, Eevee's friendship branch at the ROM's friendship, trade at 36 / with the held item, stones
//   from the bag), the ROM's evolution lines, the scene (choose, flash, done; B stops it; A skips), a won stage queues the offer
// 5 SUPPORTS after a won stage: points from the battle, the rank-up screen, the member card's supports page; the forecast shows SUP+n
// 6 every new screen rendered (goldens: FNV-1a hashes only) and written as PNG for a person to look at
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, fnv, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';
import { G, pack, campaignStage, playCampaignStage, settle } from './pokemonTactics_genre_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics prep / promotion / supports');
const UPDATE = process.argv.includes('--update');
const S = await tmod('support.js');
const PR = await tmod('promote.js');
const { RULES_FEATURES, rulesTag, replay } = await tmod('sim.js');
const { newMember } = await tmod('progress.js');
const { C, story } = G;
const SHOTS = [process.env.TACTICS_SHOTS || outDir('prep')];
const frames = {};
function take(name, rgba) { frames[name] = fnv(rgba); for (const d of SHOTS) { fs.mkdirSync(d, { recursive: true }); writePNG(path.join(d, name + '.png'), 480, 320, scaleRGBA(240, 160, rgba, 2).rgba); } }
const sp = (n) => pack.species.findIndex((s) => s && s.name.toUpperCase() === n);
const nameOf = (id) => pack.species[id].label || pack.species[id].name;

/* ------------------------------------------------------------------------------------------------ 1. support.js */
c.eq([0, 4, 5, 14, 15, 29, 30, 99].map(S.rankOf), [0, 0, 1, 1, 2, 2, 3, 3], 'rankOf: C at 5, B at 15, A at 30');
c.eq(S.pairKey(3, 1), '1-3', 'pairKey orders the pair');
c.eq(S.bondsFor({ '0-2': 15, '1-2': 4 }, [2, 0, 1]), [[[1, 2]], [[0, 2]], []], 'bondsFor: by deploy slot, ranked pairs only (B between roster 0 and 2)');
{
  const W = 10, cells0 = { P0: 11, P1: 12, P2: 40, F0: 13 };
  const ev = [{ t: 'hit', unit: 'P0', target: 'F0', damage: 5, counter: false }, { t: 'hit', unit: 'P0', target: 'F0', damage: 5, counter: false },
    { t: 'hit', unit: 'F0', target: 'P0', damage: 5, counter: true }, { t: 'hit', unit: 'P2', target: 'F0', damage: 3, counter: false },
    { t: 'move', unit: 'P2', from: 40, to: 21 }, { t: 'hit', unit: 'P2', target: 'F0', damage: 0, counter: false }, { t: 'hit', unit: 'P2', target: 'F0', damage: 2, counter: false },
    { t: 'faint', unit: 'P1' }, { t: 'hit', unit: 'P0', target: 'F0', damage: 1, counter: false }];
  c.eq(S.pointsOf(ev, cells0, [4, 7, 9], W), { '4-7': 2, '4-9': 2 }, 'pointsOf: +1 per damaging hit with a partner next to the attacker (not a counter, not a miss, not after a faint)');
  const many = Array.from({ length: 9 }, () => ({ t: 'hit', unit: 'P0', target: 'F0', damage: 1, counter: false }));
  c.eq(S.pointsOf(many, cells0, [0, 1, 2], W), { '0-1': S.SUPPORT.perBattle }, 'pointsOf: at most ' + S.SUPPORT.perBattle + ' per pair per battle');
}
{
  const a = S.addPoints({ '0-1': 3, '1-2': 14 }, { '0-1': 2, '1-2': 1, '0-2': 1 });
  c.eq(a.sup, { '0-1': 5, '1-2': 15, '0-2': 1 }, 'addPoints: the totals');
  c.eq(a.ups, [{ a: 0, b: 1, rank: 1 }, { a: 1, b: 2, rank: 2 }], 'addPoints: the rank-ups (C, B)');
  c.eq(S.remapSwap({ '0-1': 5, '1-3': 9 }, 1, 3), { '0-3': 5, '1-3': 9 }, 'remapSwap: the party SWAP moves the keys with the members');
  c.eq(S.cleanSup({ '0-1': 5, '1-0': 3, '0-9': 2, x: 1, '2-3': 1.5, '1-2': 999 }, 4), { '0-1': 5, '1-2': 30 }, 'cleanSup: bad keys, members that do not exist, non-integers dropped; capped');
}

/* ------------------------------------------------------------------------------------------------ 2. the support bonus through the sim */
c.ok(RULES_FEATURES.includes('sup'), 'sim.js RULE_FEATURES holds sup (integrated: one feature list)');
c.eq(rulesTag(), RULES_FEATURES.slice().sort().join(','), 'the rules tag = the one feature key');
const J0 = G.regions.johto;
const stageIdx = G.story.stages.findIndex((x) => x.id === 'route31');   // Route 31 (by id: save schema 6 put the friend's battle first)
{
  const st = story.starters[0].species;
  const mk = (bond) => { const ms = [newMember(pack, st, 12), newMember(pack, sp('PIDGEY'), 12)]; if (bond) { ms[0].bond = [[1, 3]]; ms[1].bond = [[0, 3]]; } return ms; };
  const g0 = J0.stageGame(stageIdx, st, mk(false), {}), g1 = J0.stageGame(stageIdx, st, mk(true), {});
  const s0 = replay({ seed: 7, raw: g0.stage.raw, anchors: g0.stage.anchors, units: g0.units, commands: [], objective: g0.env.objective }, g0.combat).state;
  const s1 = replay({ seed: 7, raw: g1.stage.raw, anchors: g1.stage.anchors, units: g1.units, commands: [], objective: g1.env.objective }, g1.combat).state;
  const P0 = s1.units.find((u) => u.id === 'P0'), P1 = s1.units.find((u) => u.id === 'P1'), F = s1.units.find((u) => u.side === 1);
  c.eq(P0.bond, [['P1', 3]], 'units.js: a member bond becomes the unit bond (partner id, rank)');
  const W = s1.terrain.w, d = Math.abs((P0.cell % W) - (P1.cell % W)) + Math.abs(((P0.cell / W) | 0) - ((P1.cell / W) | 0));
  c.ok(d <= S.SUPPORT.range, 'the two start within range', d);
  c.eq(S.supportOf(s1, P0), { hit: 15, avo: 15, n: 1 }, 'supportOf: rank A in range = +15 HIT / +15 AVO');
  c.eq(S.supportOf(s0, s0.units.find((u) => u.id === 'P0')), { hit: 0, avo: 0, n: 0 }, 'no bond: no bonus');
  const mv = P0.moves.find((m) => m.kind === 'damage');
  const f0 = g0.combat.forecast(s0.units.find((u) => u.id === 'P0'), s0.units.find((u) => u.id === F.id), mv.id, s0);
  const f1 = g1.combat.forecast(P0, F, mv.id, s1);
  c.ok(f1.support && f1.support.hit === 15, 'forecast carries the support part', J(f1.support));
  c.eq(f1.hitPct, Math.min(100, f0.hitPct + 15), 'forecast HIT +15 with the A partner in range', f0.hitPct + ' -> ' + f1.hitPct);
  const fBack = g1.combat.forecast(F, P0, F.moves.find((m) => m.kind === 'damage').id, s1), fBack0 = g0.combat.forecast(s0.units.find((u) => u.id === F.id), s0.units.find((u) => u.id === 'P0'), F.moves.find((m) => m.kind === 'damage').id, s0);
  c.eq(fBack.hitPct, Math.max(0, fBack0.hitPct - 15), 'a foe striking the supported unit: HIT -15 (its AVO)', fBack0.hitPct + ' -> ' + fBack.hitPct);
  const far = JSON.parse(JSON.stringify(s1)); far.units.find((u) => u.id === 'P1').cell = far.units.find((u) => u.id === 'P0').cell + 5 * W;
  c.eq(S.supportOf(far, far.units.find((u) => u.id === 'P0')).hit, 0, 'out of range (5 rows away): no bonus');
  const dead = JSON.parse(JSON.stringify(s1)); Object.assign(dead.units.find((u) => u.id === 'P1'), { alive: false, cell: -1 });
  c.eq(S.supportOf(dead, dead.units.find((u) => u.id === 'P0')).hit, 0, 'a fainted partner gives nothing');
  // a played stage: the same seed and the same commands replay to the same hash, and the bond changes the battle's state hash
  const h1 = replay({ seed: 7, raw: g1.stage.raw, anchors: g1.stage.anchors, units: g1.units, commands: [], objective: g1.env.objective }, g1.combat).hash;
  c.ok(h1 !== replay({ seed: 7, raw: g0.stage.raw, anchors: g0.stage.anchors, units: g0.units, commands: [], objective: g0.env.objective }, g0.combat).hash, 'the bonds are part of the sim state (hash differs)');
}

/* ------------------------------------------------------------------------------------------------ 3. PREPARATIONS */
function runAt(stage, roster, extra = {}) {
  const node = G.region.nodes[C.nodeOfStage(stage)].id;
  const run = { starter: roster[0].species, roster, cleared: stage, at: node, bag: {}, ...extra };
  let m = C.init({ seed: 5, saved: { run, battle: null, at: 0 } });
  m = G.press(m, 'a').model; m = G.press(m, 'a').model; m = G.press(m, 'a').model;
  return m;
}
const st0 = story.starters[0].species;
const roster3 = [newMember(pack, st0, 14), newMember(pack, sp('PIDGEY'), 12), newMember(pack, sp('RATTATA'), 12)];
let m = runAt(stageIdx, JSON.parse(JSON.stringify(roster3)), { sup: { '0-1': 16 } });
c.eq(m.scene, 'deploy', 'a story stage opens PREPARATIONS (the deploy screen)');
let v = C.view(m);
c.eq((v.prepChips || []).map((x) => x.id), ['map', 'items'], 'MAP and ITEMS beside BEGIN');
take('prep-deploy', G.render(m).rgba);
{ let mm = m; while (mm.cur !== 3) mm = G.press(mm, 'right').model; c.eq(mm.cur, 3, 'right from the last member reaches BEGIN'); mm = G.press(mm, 'left').model; c.eq(mm.cur, 5, 'left of BEGIN: ITEMS'); mm = G.press(mm, 'left').model; c.eq(mm.cur, 4, 'then MAP'); take('prep-deploy-map-chip', G.render(mm).rgba);
  mm = G.press(mm, 'a').model; c.eq(mm.scene, 'prepmap', 'A on MAP opens the map'); }
let pm = G.press(m, 'r').model;
c.eq(pm.scene, 'prepmap', 'R opens PREPARATIONS\' MAP');
v = C.view(pm);
c.ok(v.inner && v.inner.units && v.inner.units.some((u) => u.side === 1), 'the map shows the foes', v.inner && v.inner.units.length);
c.eq(v.inner.mode, 'free', 'nothing is queued: the cursor is free');
c.ok(v.inner.units.filter((u) => u.side === 0).length === 3, 'your three deployed members are on their deploy tiles');
const T = C.stage(pm).game.tactics;
const cells = (mm) => Object.fromEntries(mm.inner.sim.units.map((u) => [u.id, u.cell]));
const peekCells = cells(pm), peekSeed = pm.inner.seed;
c.ok(pm.inner.sim.units.find((u) => u.id === 'P0').bond && pm.inner.sim.units.find((u) => u.id === 'P0').bond[0][1] === 2, 'the peek carries the support ranks (B between members 0 and 1)');
take('prep-map', G.render(pm).rgba);
// a foe's STATUS (read-only)
{
  const foe = pm.inner.sim.units.find((u) => u.side === 1 && u.alive);
  let q = pm; q.inner = { ...q.inner, cursor: foe.cell }; q = G.press(q, 'a').model;
  c.eq(q.inner.mode, 'status', 'A on a foe: its STATUS screen');
  take('prep-map-foe-status', G.render(q).rgba);
  q = G.press(q, 'b').model; c.eq([q.scene, q.inner.mode], ['prepmap', 'free'], 'B closes it, back on the map');
  q = G.press(q, 'select').model; c.ok(q.inner.gx && q.inner.gx.danger, 'SELECT shows the danger zone on the map');
  take('prep-map-danger', G.render(q).rgba);
}
// swap two starting places
{
  let q = JSON.parse(JSON.stringify(pm));
  const p0 = q.inner.sim.units.find((u) => u.id === 'P0'), p2 = q.inner.sim.units.find((u) => u.id === 'P2');
  q.inner.cursor = p0.cell; q = G.press(q, 'a').model;
  c.eq(q.prep.hold, 0, 'A on your unit picks it (SWAP WITH?)');
  take('prep-map-hold', G.render(q).rgba);
  q.inner.cursor = p2.cell; q = G.press(q, 'a').model;
  c.eq(q.deploy, [2, 1, 0], 'A on another swaps their deploy order');
  const after = cells(q);
  c.eq([after.P0, after.P2], [peekCells.P0, peekCells.P2], 'the slots keep their tiles (slot 0 = the first tile)');
  c.eq([q.inner.sim.units.find((u) => u.id === 'P0').species, q.inner.sim.units.find((u) => u.id === 'P2').species], [roster3[2].species, roster3[0].species], 'and the two members changed places');
  take('prep-map-swapped', G.render(q).rgba);
  const peek2 = cells(q);
  q = G.press(q, 'start').model;
  c.eq(q.scene, 'battle', 'START on the map: FIGHT');
  c.eq(q.battle.seed, peekSeed, 'the battle begins on the seed the map showed');
  c.eq(cells(q), peek2, 'every unit begins on the cell the map showed (the peek IS the battle)');
  c.eq(q.battle.deploy, [2, 1, 0], 'the battle record keeps the formation');
  // the save: the rules tag; a save without it resumes with no bonds
  const sr = C.saveRecord(q);
  c.ok(sr.record.battle.genre && sr.record.battle.genre.ft.includes('sup'), 'a campaign battle save carries the feature set (genre.ft) with sup');
  c.ok(sr.record.battle.roster.some((r) => r.bond), 'and the members\' bonds');
  // (integrated) a battle BEGUN under features without sup (commands played) resumes with none: one turn ended, then the ft without sup
  const old = JSON.parse(JSON.stringify(sr.record)); old.battle.commands = [{ t: 'end' }]; old.battle.genre.ft = old.battle.genre.ft.filter((f) => f !== 'sup');
  let r2 = C.init({ seed: 9, saved: { run: old.run, battle: old.battle, at: 1 } }); r2 = G.press(r2, 'a').model;
  c.eq(r2.scene, 'battle', 'a save without the tag resumes');
  c.ok(!r2.inner.sim.units.some((u) => u.bond), 'with no bonds (the rules it began under)');
  const withEnd = JSON.parse(JSON.stringify(sr.record)); withEnd.battle.commands = [{ t: 'end' }];
  let r3 = C.init({ seed: 9, saved: { run: withEnd.run, battle: withEnd.battle, at: 1 } }); r3 = G.press(r3, 'a').model;
  c.ok(r3.inner.sim.units.some((u) => u.bond), 'a save with the tag resumes with its bonds');
}
// B back; ITEMS and back
{
  let q = G.press(pm, 'b').model; c.eq([q.scene, q.inner], ['deploy', null], 'B on the map: back to the deploy grid');
  q = G.press(q, 'x').model; c.eq([q.scene, q.bagUi && q.bagUi.from], ['bag', 'deploy'], 'X: ITEMS (the bag)');
  take('prep-items', G.render(q).rgba);
  q = G.press(q, 'b').model; c.eq(q.scene, 'deploy', 'B in the bag: back to PREPARATIONS');
  // the map chips by touch
  const vm = C.view(pm), back = vm.hits.find((x) => x.i === 1);
  q = C.pointer(pm, { kind: 'click', x: back.x + 4, y: back.y + 4 }).model; c.eq(q.scene, 'deploy', 'tap BACK on the map: the deploy grid');
  const fight = vm.hits.find((x) => x.i === 0);
  q = C.pointer(pm, { kind: 'click', x: fight.x + 4, y: fight.y + 4 }).model; c.eq(q.scene, 'battle', 'tap FIGHT on the map: the battle');
  const p1 = pm.inner.sim.units.find((u) => u.id === 'P1'), sc = { x: (p1.cell % pm.inner.sim.terrain.w) * 16 - pm.inner.cam.x + 4, y: ((p1.cell / pm.inner.sim.terrain.w) | 0) * 16 - pm.inner.cam.y + 4 };
  q = C.pointer(pm, { kind: 'click', ...sc }).model; c.eq([q.inner.cursor, q.prep.hold], [p1.cell, 1], 'tap your unit on the map: the cursor there, picked');
}
// a wild battle keeps the plain deploy screen
c.ok(!C.view({ ...m, pending: { kind: 'wild', node: G.region.start, foes: [{ species: 16, level: 3 }] } }).prepChips, 'a wild battle: no PREPARATIONS chips');

/* ------------------------------------------------------------------------------------------------ 4. PROMOTION */
{
  const opt = (n, lv, held = 0, bag = null) => PR.optionsAt(pack, { species: sp(n), level: lv, held }, bag).map((o) => nameOf(o.target).toUpperCase() + ':' + o.how).sort();
  c.eq(opt('CHIKORITA', 15), [], 'Chikorita L15: nothing yet');
  c.eq(opt('CHIKORITA', 16), ['BAYLEEF:level'], 'Chikorita L16: Bayleef (the ROM level)');
  c.eq(opt('CHIKORITA', 30), ['BAYLEEF:level'], 'a level passed and cancelled is offered again');
  c.eq(opt('TYROGUE', 20), ['HITMONCHAN:level', 'HITMONLEE:level', 'HITMONTOP:level'], 'Tyrogue L20: the three-way branch');
  c.eq(opt('EEVEE', 19), [], 'Eevee L19: none (friendship = L' + PR.PROMOTE.friendLevel + ')');
  // the friendship patch: Espeon and Umbreon wait for the ROM's friendship (160), not a level; the other friend-kind forms keep L20
  c.ok(!opt('EEVEE', 20).includes('ESPEON:friend') && !opt('EEVEE', 20).includes('UMBREON:friend'), 'Eevee L20 at its hatch friendship: no Espeon / Umbreon yet', J(opt('EEVEE', 20)));
  const optF = (n, lv, fr) => PR.optionsAt(pack, { species: sp(n), level: lv, held: 0, fr }, null).map((o) => nameOf(o.target).toUpperCase() + ':' + o.how).sort();
  c.ok(optF('EEVEE', 6, 160).includes('ESPEON:friend') && optF('EEVEE', 6, 160).includes('UMBREON:friend'), 'Eevee at friendship 160: the friendship branch (Espeon, Umbreon), at any level', J(optF('EEVEE', 6, 160)));
  c.ok(!optF('EEVEE', 6, 159).includes('ESPEON:friend'), 'Eevee at friendship 159: not yet');
  c.eq(opt('KADABRA', 35), [], 'Kadabra L35: no trade yet');
  c.eq(opt('KADABRA', 36), ['ALAKAZAM:trade'], 'Kadabra L36: the trade evolution (site rule: L' + PR.PROMOTE.tradeLevel + ')');
  const kr = pack.species[sp('SLOWPOKE')].evolutions.find((e) => e.method === 2).conditions[0][1];
  c.eq(opt('SLOWPOKE', 20, kr), ['SLOWKING:trade'], 'Slowpoke holding the ROM item of its trade: Slowking');
  c.eq(opt('SLOWPOKE', 37, kr), ['SLOWBRO:level', 'SLOWKING:trade'], 'Slowpoke L37 holding it: the branch Slowbro / Slowking');
  const st = PR.evoItems(pack, sp('GLOOM'));
  c.eq(st.length, 2, 'Gloom: two ROM evolution items', J(st));
  c.eq(opt('GLOOM', 30, 0, { [st[0]]: 1, [st[1]]: 1 }), ['BELLOSSOM:item', 'VILEPLUME:item'], 'Gloom levelling with both stones in the bag: the branch');
  c.eq(PR.optionsFor(pack, { species: sp('EEVEE'), level: 5 }, PR.evoItems(pack, sp('EEVEE'))[0]).length, 1, 'one stone used on Eevee: one form');
  const L = PR.romLines(G.kit.rom);
  c.ok(L && /Eevee/.test(L.evolving('Eevee')) && /evolving/.test(L.evolving('Eevee')), 'the ROM line: ... is evolving', L && L.evolving('Eevee'));
  c.ok(L && /Espeon/.test(L.done('Eevee', 'Espeon')) && /Eevee/.test(L.done('Eevee', 'Espeon')), 'the ROM line: ... evolved into ...');
  c.ok(L && /stopped/.test(L.stopped('Eevee')), 'the ROM line: ... stopped evolving');
  c.ok(PR.frameAt(0).white === 0 && PR.frameAt(PR.EVO_T.still + PR.EVO_T.whiten + 5).white === 16 && PR.frameAt(PR.EVO_END).form === 'to' && PR.frameAt(PR.EVO_END).white === 0, 'the scene: colours, white flashing, the new form in colours');
  { const forms = []; for (let t = PR.EVO_T.still + PR.EVO_T.whiten; t < PR.EVO_T.still + PR.EVO_T.whiten + PR.EVO_T.flash; t++) forms.push(PR.frameAt(t).form); const sw = forms.filter((f, i) => i && f !== forms[i - 1]).length; c.ok(sw >= 10, 'the forms flash back and forth, faster and faster', sw); }
}
// the scene, from the EXP screen
function promoModel(roster, q, from = 'gain') {
  let mm = runAt(stageIdx, roster);
  mm = JSON.parse(JSON.stringify(mm));
  Object.assign(mm, { scene: 'gain', battle: null, pending: null, inner: null, gain: { rows: roster.map((r) => ({ species: r.species, level: r.level, exp: 10, up: true, promo: true })) }, loot: null, bond: null, recruit: null,
    promo: { q, from, phase: 'idle', cur: 0, t: 0, pick: null } });
  return mm;
}
{
  let q = promoModel([newMember(pack, sp('CHIKORITA'), 16)], [{ ri: 0, opts: PR.optionsAt(pack, { species: sp('CHIKORITA'), level: 16 }) }]);
  take('promote-gain', G.render(q).rgba);
  let r = G.press(q, 'a'); q = r.model;
  c.eq([q.scene, q.promo.phase], ['promote', 'anim'], 'the EXP screen -> the evolution scene (one form: no choice)');
  c.ok(r.effects.some((e) => e.type === 'evolving'), 'effect evolving');
  take('promote-anim-start', G.render(q).rgba);
  for (let i = 0; i < 90; i++) q = G.tick(q).model;
  take('promote-anim-flash', G.render(q).rgba);
  const mid = q;
  for (let i = 0; i < PR.EVO_END; i++) q = G.tick(q).model;
  c.eq([q.promo.phase, q.run.roster[0].species], ['done', sp('BAYLEEF')], 'the flashing ends: Bayleef');
  take('promote-done', G.render(q).rgba);
  c.ok((C.view(q).msg || []).join(' ').includes(nameOf(sp('BAYLEEF'))), 'the ROM line names the new form', J(C.view(q).msg));
  q = G.press(q, 'a').model; c.eq(q.scene, 'world', 'A: on (no recruit: the world map)');
  // B stops it
  let s = G.press(mid, 'b').model;
  c.eq([s.promo.phase, s.run.roster[0].species], ['stopped', sp('CHIKORITA')], 'B during the flashing: it stops, Chikorita stays');
  take('promote-stopped', G.render(s).rgba);
  s = G.press(s, 'a').model; c.eq([s.scene, s.run.roster[0].species], ['world', sp('CHIKORITA')], 'and stays after');
  // A skips
  let k = G.press(G.press(q0(), 'a').model, 'a').model;
  function q0() { return promoModel([newMember(pack, sp('CHIKORITA'), 16)], [{ ri: 0, opts: PR.optionsAt(pack, { species: sp('CHIKORITA'), level: 16 }) }]); }
  c.eq([k.promo.phase, k.run.roster[0].species], ['done', sp('BAYLEEF')], 'A during the flashing skips to the end');
}
{
  // the branch: Tyrogue; the second form chosen
  const ty = newMember(pack, sp('TYROGUE'), 20), opts = PR.optionsAt(pack, ty);
  let q = promoModel([ty], [{ ri: 0, opts }]);
  q = G.press(q, 'a').model;
  c.eq([q.scene, q.promo.phase], ['promote', 'choose'], 'Tyrogue: CHOOSE A FORM');
  q = G.press(q, 'right').model;
  take('promote-choose', G.render(q).rgba);
  q = G.press(q, 'a').model; c.eq(q.promo.phase, 'anim', 'A on a form: the scene');
  q = G.press(q, 'a').model; c.eq(q.run.roster[0].species, opts[1].target, 'the chosen form: ' + nameOf(opts[1].target));
  let x = promoModel([newMember(pack, sp('TYROGUE'), 20)], [{ ri: 0, opts }]);
  x = G.press(G.press(x, 'a').model, 'b').model; c.eq([x.scene, x.run.roster[0].species], ['world', sp('TYROGUE')], 'B at the choice: no evolution');
  // Eevee's branch by touch
  const ee = newMember(pack, sp('EEVEE'), 20); ee.fr = 160; const eo = PR.optionsAt(pack, ee); // friendship 160: every form is offered
  let y = G.press(promoModel([ee], [{ ri: 0, opts: eo }]), 'a').model;
  take('promote-choose-eevee', G.render(y).rgba);
  const hv = C.view(y).hits[2];
  y = C.pointer(y, { kind: 'click', x: hv.x + 3, y: hv.y + 3 }).model; c.eq([y.promo.phase, y.promo.pick && y.promo.pick.target], ['anim', eo[2].target], 'a tap on a form chooses it');
}
{
  // the bag: a stone used on Eevee
  const ee = newMember(pack, sp('EEVEE'), 5), stone = PR.evoItems(pack, sp('EEVEE'))[0];
  let q = runAt(stageIdx, [ee]); q = G.press(q, 'b').model; q = G.press(q, 'b').model;
  q.run.bag = { [stone]: 1 };
  q = G.press(q, 'x').model; c.eq(q.scene, 'bag', 'the bag from the world map');
  q = G.press(q, 'a').model; c.eq([q.bagUi.mode, q.bagUi.acts], ['menu', ['use', 'toss', 'cancel']], 'the stone: its item menu, Use first');
  q = G.press(q, 'a').model; c.eq(q.bagUi.mode, 'member', 'Use: choose a member');
  q = G.press(q, 'a').model; c.eq([q.scene, q.promo.phase], ['promote', 'anim'], 'used on Eevee: the evolution scene');
  take('promote-stone', G.render(q).rgba);
  q = G.press(q, 'a').model; const to = PR.optionsFor(pack, ee, stone)[0].target;
  c.eq([q.run.roster[0].species, q.run.bag[stone] | 0], [to, 0], 'Eevee is ' + nameOf(to) + ', the stone is used up');
  q = G.press(q, 'a').model; c.eq(q.scene, 'bag', 'back in the bag');
  let s = runAt(stageIdx, [newMember(pack, sp('EEVEE'), 5)]); s = G.press(G.press(s, 'b').model, 'b').model; s.run.bag = { [stone]: 1 };
  s = G.press(G.press(G.press(G.press(G.press(s, 'x').model, 'a').model, 'a').model, 'a').model, 'b').model;
  c.eq([s.run.roster[0].species, s.run.bag[stone]], [sp('EEVEE'), 1], 'stopped: the stone is kept');
}

/* ------------------------------------------------------------------------------------------------ 5. a won stage: the offer, the points, the rank-ups */
{
  // stage 1 (the rival) with Chikorita at the EXP just below L16 and a partner: the scripted player wins, Chikorita levels, the evolution is OFFERED
  const { expAt } = await tmod('progress.js');
  const ch = newMember(pack, sp('CHIKORITA'), 15); ch.exp = expAt(pack, sp('CHIKORITA'), 16) - 1;
  const partner = newMember(pack, sp('PIDGEY'), 17); partner.exp = expAt(pack, sp('PIDGEY'), 18) - 1;   // both one EXP point short of their ROM evolution level
  let won = null;
  for (let seed = 1; seed < 9 && !won; seed++) {
    const RIVAL = G.story.stages.findIndex((x) => x.id === 'cherrygrove'), node = G.region.nodes[C.nodeOfStage(RIVAL)].id;   // (by id: save schema 6 put the friend's battle first)
    const run = { starter: sp('CHIKORITA'), roster: [JSON.parse(JSON.stringify(ch)), JSON.parse(JSON.stringify(partner))], cleared: RIVAL, at: node, bag: {}, sup: { '0-1': 4 } };
    let q = C.init({ seed, saved: { run, battle: null, at: 0 } });
    q = G.press(G.press(G.press(q, 'a').model, 'a').model, 'a').model; q = G.press(q, 'start').model;
    const r = playCampaignStage(q);
    if (r.effects.some((e) => e.type === 'won')) won = r.c;
  }
  c.ok(!!won, 'the scripted player won stage 1');
  if (won) {
    let q = won, seen = [], sawPromo = false, sawBond = false;
    for (let i = 0; i < 40 && q.scene !== 'world'; i++) {
      seen.push(q.scene);
      if (q.scene === 'gain') take('won-gain', G.render(q).rgba);
      if (q.scene === 'bond') { sawBond = true; take('bond', G.render(q).rgba); }
      if (q.scene === 'promote') { sawPromo = true; if (q.promo.phase === 'anim') { q = G.press(q, 'a').model; continue; } }
      if (q.scene === 'recruit') { q = G.press(q, 'b').model; while (q.recruit && q.recruit.cursor !== q.recruit.options.length) q = G.press(q, 'right').model; q = G.press(q, 'a').model; continue; }
      q = G.press(q, 'a').model;
    }
    const k = won.gain.rows.findIndex((r) => r.levelled);
    c.ok(k >= 0 && won.gain.rows[k].promo === true, 'the EXP row of the member that levelled says EVOLVE (offered, not taken)', J(won.gain.rows));
    const was = [sp('CHIKORITA'), sp('PIDGEY')][k], to = PR.optionsAt(pack, { species: was, level: k === 0 ? 16 : 18 })[0].target;
    c.eq(won.run.roster[k].species, was, 'it has not evolved on its own');
    c.ok(sawPromo && q.run.roster[k].species === to, 'the PROMOTION scene ran and ' + nameOf(to) + ' joined', J(seen));
    const pts = (won.run.sup || {})['0-1'] | 0;
    c.ok(pts >= 4, 'the pair kept its points (' + pts + ')');
    if (pts >= 5) c.ok(sawBond, 'reaching 5 points: the RANK UP screen');
    console.log('  stage 1 rewards: ' + seen.join(' > ') + '; sup 0-1 = ' + pts);
  }
}
{
  // the rank-up screen and the member card's supports page, drawn
  let q = runAt(stageIdx, JSON.parse(JSON.stringify(roster3)), { sup: { '0-1': 16, '0-2': 3 } });
  q = JSON.parse(JSON.stringify(q)); Object.assign(q, { scene: 'bond', battle: null, pending: null, inner: null, bond: { ups: [{ a: 0, b: 1, rank: 2 }, { a: 1, b: 2, rank: 1 }] }, loot: null, promo: null, recruit: null, gain: { rows: [] } });
  const bv = C.view(q);
  c.eq(bv.cells.map((x) => x.mark), ['B', 'C'], 'RANK UP: each pair with its new rank');
  take('bond-screen', G.render(q).rgba);
  q = G.press(q, 'a').model; c.eq(q.scene, 'world', 'A: on');
  let mc = G.press(q, 'a').model;                         // the node menu
  const rows = C.menuRows(mc, mc.wsel); mc.wmenu.cursor = rows.findIndex((r) => r.id === 'party'); mc = G.press(mc, 'a').model; mc = G.press(mc, 'a').model; mc = G.press(mc, 'a').model;   // [party] PARTY, a member, SUMMARY
  c.eq(mc.scene, 'member', 'the member card');
  take('member-card-support-chip', G.render(mc).rgba);
  mc = G.press(mc, 'x').model; const sv = C.view(mc);
  c.eq(sv.supPage.cells.map((x) => [x.mark, x.exp]), [['B', '16/30'], ['', '3/5']], 'X: its supports (rank, points to the next)');
  take('member-supports', G.render(mc).rgba);
  mc = G.press(mc, 'b').model; c.ok(!mc.member.sup && mc.scene === 'member', 'B: back to the card');
  const ch = C.view(mc).hits.find((x) => x.i === 1);
  mc = C.pointer(mc, { kind: 'click', x: ch.x + 4, y: ch.y + 4 }).model; c.ok(mc.member.sup, 'tap SUPPORT: the page');
  // the party SWAP moves the points with the members
  let pp = JSON.parse(JSON.stringify(mc)); pp.member.sup = false; pp = G.press(pp, 'b').model;      // party
  pp.party.cur = 0; pp = G.press(pp, 'a').model; pp = G.press(pp, 'down').model; pp = G.press(pp, 'a').model; pp.party.cur = 2; pp = G.press(pp, 'a').model;   // [party] A, Switch
  c.eq(pp.run.sup, { '1-2': 16, '0-2': 3 }, 'party SWAP 0 <-> 2: the points follow', J(pp.run.sup));
}
{
  // the forecast: SUP+n beside HP
  let q = runAt(stageIdx, JSON.parse(JSON.stringify(roster3)), { sup: { '0-1': 30, '0-2': 30, '1-2': 30 } });
  q = G.press(q, 'start').model;
  const g = C.stage(q).game, Tq = g.tactics;
  const im = settle(Tq, q.inner);
  const s = im.sim, P0 = s.units.find((u) => u.id === 'P0');
  const sup = S.supportOf(s, P0);
  c.ok(sup.hit > 0, 'three A partners in range: P0 has a support bonus', J(sup));
  c.eq(sup.hit, S.SUPPORT.cap, 'capped at ' + S.SUPPORT.cap);
  // the scripted player walks the first unit to a foe: the FORECAST shows each side's SUP+n (the attacker's equals supportOf at that cell)
  const p = makePlayer(g);
  let fc = null;
  let shot = null;
  for (let i = 0; i < 60000 && q.scene === 'battle' && !shot; i++) {
    const k = p.next(q.inner); q = (k === 'tick' || k === null ? G.tick(q) : G.press(q, k)).model;
    const vv = q.inner && Tq.view(q.inner);
    if (vv && vv.mode === 'forecast' && vv.forecast) {
      const f0 = { v: vv.forecast, sim: q.inner.sim, sel: q.inner.sel.unit };
      if (!fc) fc = f0;
      if (vv.forecast.left.sup > 0) { fc = f0; shot = G.render(q).rgba; }
    }
  }
  c.ok(!!fc, 'the scripted player reached a FORECAST');
  if (fc) {
    c.eq(fc.v.left.sup, S.supportOf(fc.sim, fc.sim.units.find((u) => u.id === fc.sel)).hit, 'the forecast\'s SUP is the attacker\'s support bonus where it stands');
    c.ok(!!shot, 'a forecast with a supported attacker was shown (SUP+n)');
    if (shot) take('forecast-support', shot);
  }
}

/* ------------------------------------------------------------------------------------------------ 6. goldens */
const GOLD = tfile('prep.golden.json');
if (UPDATE || !fs.existsSync(GOLD)) { fs.writeFileSync(GOLD, JSON.stringify({ schema: 1, note: 'FNV-1a 32 of the 240x160 RGBA of each named PREPARATIONS / PROMOTION / SUPPORTS frame (tools/pokemonTactics_prep_test.mjs --update). Hashes only: no pixels.', frames: Object.fromEntries(Object.keys(frames).sort().map((k) => [k, frames[k]])) }, null, 1) + '\n'); console.log('wrote ' + GOLD); }
else { const old = JSON.parse(fs.readFileSync(GOLD, 'utf8')).frames; for (const k of Object.keys(frames)) c.eq(frames[k], old[k], 'golden frame: ' + k); }
console.log('  screens: ' + SHOTS.join(', '));

/* ------------------------------------------------------------------------------------------------ 7. the page (TACTICS_BROWSER=1) */
async function browserJourney(page) {
  const H = 'window.__tacticsHub';
  const ev = (x) => page.eval(x);
  const shot = async (n) => { for (const d of SHOTS) await page.screenshot(path.join(d, 'browser_' + n + '.png')); };
  await page.navigate(BASE + '/pokemonTactics/?story=0&seed=5' /* (integrated v1) the world-map campaign: Johto opens on its story otherwise (boot.js ?story=0) */);
  let st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 });
  await ev('localStorage.clear()');
  await page.navigate(BASE + '/pokemonTactics/?story=0&seed=5' /* (integrated v1) the world-map campaign: Johto opens on its story otherwise (boot.js ?story=0) */);
  st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 });
  c.eq(st, 'ready', 'browser: the page boots to ready');
  await ev(`${H}.pause(true)`);
  const P = async (k) => { await ev(`${H}.press(${JSON.stringify(k)})`); await ev(`${H}.tick(1)`); };
  const scene = async () => (await ev(`${H}.cview()`)).scene;
  await P('a'); if ((await scene()) === 'zone') await P('a'); if ((await scene()) === 'fmode') await P('a');   // NEW GAME -> JOHTO -> CASUAL [integrate]
  await P('a'); await P('a');                                            // a starter, YES
  c.eq(await scene(), 'world', 'browser: a new run on the world map');
  const nodeId = G.region.nodes[C.nodeOfStage(0)].id;
  const nd = (await ev(`${H}.cview()`)).nodes.find((n) => n.id === nodeId);
  await ev(`${H}.pointer({ kind: 'click', x: ${nd.cx}, y: ${nd.cy} })`);
  for (let i = 0; i < 80 && (await ev(`${H}.cview()`)).walking; i++) await ev(`${H}.tick(5)`);
  if (!(await ev(`${H}.campaign()`)).wmenu) await P('a');             // already there: A opens the node's menu
  await P('a');                                                          // its first row: stage 1
  c.eq(await scene(), 'deploy', 'browser: stage 1 -> PREPARATIONS');
  await shot('prep_deploy');
  await P('r');
  c.eq(await scene(), 'prepmap', 'browser: R -> the MAP (the battle as it will begin)');
  await ev(`${H}.tick(4)`); await shot('prep_map');
  await P('b'); await P('x');
  c.eq(await scene(), 'bag', 'browser: X -> ITEMS');
  await shot('prep_items');
  await P('b'); await P('start');
  c.eq(await scene(), 'battle', 'browser: START -> the battle');
  await ev(`${H}.tick(8)`); await shot('battle');
}
if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 960, height: 720, lock: false }, async (page) => { await browserJourney(page); });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
c.finish();
