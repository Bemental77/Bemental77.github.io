// tools/pokemonTactics_ballblock_test.mjs -- POKe BALLS IN BATTLE (the rule feature 'ballblock', RULES.md "Catching"): the owner bought balls and "couldn't
// use them? They were not listed in items during the battle."
//
//   CORE (fake combat, no ROM): under 'ballblock' a ball thrown at a TRAINER's Pokemon in reach is blocked as the ROM blocks it (pokefirered
//     Cmd_handleballthrow BATTLE_TYPE_TRAINER -> BattleScript_TrainerBallBlock ... finishaction; the bag's BattleUseFunc_PokeBallEtc RemoveBagItem first):
//     the ball is spent, the thrower has acted, the target is untouched, nothing is drawn from the RNG; out of reach / not a ball are refused; a state
//     without the feature keeps the old rule (not-wild); a replay is deterministic.
//   ROM (SoulGold, the campaign in Node): the bag's balls are LISTED in the battle ITEM list after its medicines (the ROM bag's POKe BALLS pocket after
//     ITEMS), with the ROM names, counts and icon; one chosen from ITEM goes to the same aim and catch forecast as THROW (the chance shown); in a TRAINER
//     battle the ball is thrown, spent, and the ROM's two lines follow ("The Trainer blocked your Poke Ball!" / "Don't be a thief!") with the ROM's
//     SE_M_DOUBLE_SLAP; a wild battle opens with the site hint while nothing has been caught; a long bag scrolls ({UP} / {DOWN}, keys and taps).
//   SHOTS: PNGs a person checks (TACTICS_OUT/ballblock).
//
// Usage: node tools/pokemonTactics_ballblock_test.mjs           (Node only; TEST-ONLY, pure ASCII)
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics ballblock');
const SIM = await tmod('sim.js'), CT = await tmod('catch.js'), P = await tmod('progress.js'), RF = await tmod('rules_features.js'), W0 = await tmod('words.js');
const AU = await tmod('audio.js');

/* ============================================================================================ CORE */
const open = (w, h) => ({ w, h, b: new Array(w * h).fill(0), c: new Array(w * h).fill(0), e: new Array(w * h).fill(3) });
function unit(id, o = {}) {
  const side = id[0] === 'P' ? 0 : 1;
  const u = { id, side, slot: Number(id.slice(1)), species: o.species ?? 16, level: 10, traits: {}, baseSpe: 50, maxHp: 100, hp: o.hp ?? 100,
    stats: { atk: 10, def: 10, spa: 10, spd: 10, spe: 10 }, moves: [{ id: 1, kind: 'damage', pp: 30, maxPp: 30, target: 1, contact: true, power: 40 }],
    rec: { species: o.species ?? 16, level: 10 }, cell: -1, elev: 0 };
  if (o.wild !== false && side === 1) u.wild = { common: 0, rare: 0 };
  return u;
}
const fake = {
  forecast: () => ({ min: 5, max: 5, critMin: 5, critMax: 5, hitPct: 100, critOdds: 24 }),
  resolve: (a, d, id, rand) => { rand(24); rand(16); return { hit: true, crit: false, roll: 0, damage: 5 }; },
  pickCounter: () => null, accuracy: () => 100, selfHit: () => 1,
  ball: (id) => (Number.isInteger(id) && id >= 1 && id <= 27 ? id : -1),
  catchInfo: () => ({ rate: 255, types: ['Normal'], baseSpe: 50 }),
};
function place(feat, at, W = 8, H = 8) {
  const units = [unit('P0'), unit('P1'), unit('F0'), unit('F1', { wild: false })];
  const st = SIM.createState({ seed: 7, raw: open(W, H), anchors: { 0: 0, 1: W * H - 1 }, units, bag: { 1: 3, 50: 1 }, feat });
  for (const u of st.units) if (at[u.id]) { u.cell = at[u.id][1] * W + at[u.id][0]; u.elev = 3; }
  return st;
}
const T = (s, cmd) => SIM.step(s, cmd, fake);
const code = (fn) => { try { fn(); return 'no throw'; } catch (e) { return e.code || e.message; } };
const AT = { P0: [1, 1], P1: [7, 7], F0: [6, 6], F1: [1, 3] };
{
  c.ok(RF.RULES_FEATURES.includes('ballblock') && SIM.RULE_FEATURES.includes('ballblock'), "the rule feature 'ballblock' is in the one feature list (a new battle plays it)", J(RF.RULES_FEATURES));
  const s0 = place(['ballblock', 'catch'], AT);
  const r = T(s0, { t: 'throw', unit: 'P0', item: 1, target: 'F1' });
  const ev = r.events.find((e) => e.t === 'throw');
  c.ok(ev && ev.blocked === true && ev.caught === false && ev.shakes === 0 && ev.ball === 1, "'ballblock': a ball at a trainer's Pokemon is blocked (event blocked, no shakes)", J(ev));
  c.eq(r.state.bag[1], 2, 'the ball is spent (BattleUseFunc_PokeBallEtc: RemoveBagItem before the throw)');
  c.ok(r.state.units.find((u) => u.id === 'P0').acted, 'the throw is the unit\'s action (BattleScript_TrainerBallBlock ends with finishaction)');
  const f1a = s0.units.find((u) => u.id === 'F1'), f1b = r.state.units.find((u) => u.id === 'F1');
  c.eq([f1b.alive, f1b.hp, f1b.cell, !!f1b.caught], [f1a.alive, f1a.hp, f1a.cell, false], "the trainer's Pokemon is untouched");
  c.eq(J(r.state.rng), J(s0.rng), 'a blocked ball draws nothing from the RNG');
  c.eq(code(() => T(r.state, { t: 'throw', unit: 'P0', item: 1, target: 'F1' })), 'already-acted', 'one action a turn');
  c.eq(code(() => T(s0, { t: 'throw', unit: 'P1', item: 1, target: 'F1' })), 'out-of-range', 'a trainer\'s Pokemon out of reach: out-of-range');
  c.eq(code(() => T(s0, { t: 'throw', unit: 'P0', item: 50, target: 'F1' })), 'item-off', 'not a ball: item-off');
  c.eq(code(() => T(s0, { t: 'throw', unit: 'P0', item: 2, target: 'F1' })), 'no-item', 'a ball not in the bag: no-item');
  const one = place(['ballblock', 'catch'], AT); one.bag = { 1: 1 };
  c.eq(J(T(one, { t: 'throw', unit: 'P0', item: 1, target: 'F1' }).state.bag), '{}', 'the last ball thrown leaves the bag without it');
  const old = place(['catch'], AT);
  c.eq(code(() => T(old, { t: 'throw', unit: 'P0', item: 1, target: 'F1' })), 'not-wild', "a battle saved without 'ballblock' keeps the old rule: not-wild (nothing spent)");
  const run2 = () => { let st = place(['ballblock', 'catch'], AT); for (const cmd of [{ t: 'throw', unit: 'P0', item: 1, target: 'F1' }, { t: 'wait', unit: 'P1' }]) st = T(st, cmd).state; return SIM.hash(st); };
  const h1 = run2(), h2 = run2();
  c.ok(h1 === h2 && typeof h1 === 'string', 'the same throw from the same state gives the same hash (deterministic)', h1 + ' ' + h2);
  c.ok(SIM.hash(place(['catch'], AT)) !== SIM.hash(place(['ballblock', 'catch'], AT)), 'the feature is part of the state (a battle saved with it never replays as one without)');
  c.eq(AU.ROM_SE.se_ball_block, 134, 'the block sound is song 134 (SE_M_DOUBLE_SLAP, BallThrowTrainerBlock)');
  for (const k of ["cHintWild", "cNoReach"]) c.ok(!!W0.WORDS[k], 'words.js has ' + k);
}

/* ============================================================================================ ROM: the campaign */
const L = await import(new URL('./pokemonTactics_genre_lib.mjs', import.meta.url).href);
const { G, pack } = L;
const C = G.C;
const { newMember } = P;
const SHOTS = outDir('ballblock');
const shot = (frame, name) => { const p = L.png(frame, name); try { fs.copyFileSync(p, path.join(SHOTS, name + '.png')); } catch (_e) { /* same dir */ } return p; };
const ID = {};
for (let id = 1; id < pack.items.length; id++) if (pack.items[id] && !(pack.items[id].name in ID)) ID[pack.items[id].name] = id;
const POKE = ID['Poké Ball'], GREAT = ID['Great Ball'], POT = ID.Potion, SUPER = ID['Super Potion'], ANTI = ID.Antidote, ULTRA = ID['Ultra Ball'];
c.ok(POKE > 0 && GREAT > 0 && POT > 0, 'ROM item ids by name: Poke Ball ' + POKE + ', Great Ball ' + GREAT + ', Potion ' + POT);

const sfxLog = [];
function settleC(cm, max = 30000) {
  for (let i = 0; i < max; i++) {
    if (cm.scene !== 'battle') return cm;
    const g = C.stage(cm).game, m = cm.inner;
    if (!g.tactics.busy(m) || m.sim.over) return cm;
    cm = G.tick(cm).model;
    if (cm.inner && cm.inner.ball && cm.inner.ball.sfx) sfxLog.push(cm.inner.ball.sfx);
  }
  return cm;
}
const TV = (cm) => C.stage(cm).game.tactics;
const view = (cm) => TV(cm).view(cm.inner);
/** A trainer stage (story stage `idx`) with `bag`. */
function trainerBattle(bag, idx = 0, seed = 1) {
  const node = G.region.nodes[C.nodeOfStage(idx)].id;
  const roster = [152, 155, 158].map((sp) => newMember(pack, sp, 12));
  const run = { starter: 152, roster, cleared: idx, at: node, bag };
  let cm = C.init({ seed, saved: { run, battle: null, at: 0 }, speed: '4x' });
  cm = G.press(cm, 'a').model; cm = G.press(cm, 'a').model; cm = G.press(cm, 'a').model; cm = G.press(cm, 'start').model;
  return cm;
}
/** A wild battle on Route 29 with `bag`; `caught` = the run's dex caught list. */
function wildBattle(bag, caught = null, seed = 3, hinted = false) {
  const roster = [newMember(pack, 155, 12), newMember(pack, 158, 12), newMember(pack, 152, 12)];
  const run = { starter: 155, roster, cleared: 1, at: 'route29', bag, region: 'johto' };
  if (caught) run.dex = { seen: caught.slice(), caught: caught.slice() };
  let cm = C.init({ seed, saved: { run, battle: null, at: 0 }, speed: '4x' });
  if (hinted) cm.ballHinted = true;
  cm = G.press(cm, 'a').model; cm = G.press(cm, 'a').model;
  const rows = C.menuRows(cm, G.region.nodes.findIndex((n) => n.id === 'route29'));
  cm.wmenu.cursor = rows.findIndex((r) => r.id === 'wild');
  cm = G.press(cm, 'a').model; cm = G.press(cm, 'start').model;
  return cm;
}
const reach = (await tmod('reach.js')).reach;
const dist = (a, b, W) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
function endCanto(cm) { return cm.scene === 'battle' && cm.inner.sel && cm.inner.sel.canto ? settleC(G.press(cm, 'b').model) : cm; }
function endTurnC(cm) {
  cm = endCanto(cm);
  if (cm.scene !== 'battle' || cm.inner.sim.over || cm.inner.sim.phase !== 0) return cm;
  if (cm.inner.sim.units.some((u) => u.side === 0 && u.alive && u.cell >= 0 && !u.acted)) {
    cm = G.press({ ...cm, inner: { ...cm.inner, mode: 'free', menu: null } }, 'start').model;
    const rows = view(cm).menu.rows;
    cm.inner.menu.cursor = rows.findIndex((r) => r.id === 'end');
    cm = G.press(cm, 'a').model;
    if (cm.inner.mode === 'gxConfirm') { cm.inner.gx.confirm.cur = 0; cm = G.press(cm, 'a').model; }
  }
  for (let i = 0; i < 40000 && cm.scene === 'battle' && !cm.inner.sim.over && (cm.inner.sim.phase !== 0 || TV(cm).busy(cm.inner)); i++) cm = G.tick(cm).model;
  return cm;
}
/** Select unit `id`, walk to a stop 1..2 from a foe matching `want` (else toward the nearest one) and leave the action menu open; -> { cm, inRange } */
function toActionMenu(cm, id, want) {
  cm = endCanto(settleC(cm));
  const s = cm.inner.sim, u = s.units.find((x) => x.id === id), W = s.terrain.w;
  const foes = s.units.filter((x) => x.alive && x.side === 1 && x.cell >= 0 && want(x));
  if (!u || !u.alive || u.acted || !foes.length) return { cm, inRange: false };
  const stops = reach(s, id).stops.filter((st) => st === u.cell || !s.units.some((x) => x.alive && x.cell === st));
  const inR = stops.filter((st) => foes.some((f) => CT.inThrowRange(st, f.cell, W)));
  const goal = inR.length ? inR[0] : stops.slice().sort((a, b) => Math.min(...foes.map((f) => dist(a, f.cell, W))) - Math.min(...foes.map((f) => dist(b, f.cell, W))) || a - b)[0];
  cm = { ...cm, inner: { ...cm.inner, cursor: u.cell } }; cm = G.press(cm, 'a').model;
  cm = { ...cm, inner: { ...cm.inner, cursor: goal } }; cm = settleC(G.press(cm, 'a').model);
  return { cm, inRange: inR.length > 0 };
}
function waitNow(cm) {
  const rows = view(cm).menu.rows; cm.inner.menu.cursor = rows.findIndex((r) => r.id === 'wait'); cm = G.press(cm, 'a').model;
  if (cm.inner && cm.inner.mode === 'face') cm = G.press(cm, 'a').model;
  return settleC(cm);
}
/** Play turns until a player unit stands 1..2 from a foe matching `want` with its action menu open. */
function approach(cm, want, maxTurns = 10) {
  for (let t = 0; t < maxTurns && cm.scene === 'battle' && !cm.inner.sim.over; t++) {
    for (const id of cm.inner.sim.units.filter((u) => u.side === 0 && u.cell >= 0).map((u) => u.id)) {
      if (cm.scene !== 'battle' || cm.inner.sim.over || cm.inner.sim.phase !== 0) break;
      const r = toActionMenu(cm, id, want);
      cm = r.cm;
      if (r.inRange) return cm;
      if (cm.inner.mode === 'action') cm = waitNow(cm);
    }
    cm = endTurnC(settleC(cm));
  }
  return cm;
}
const actRow = (cm, id) => view(cm).menu.rows.find((r) => r.id === id);
function openItems(cm) { const rows = view(cm).menu.rows; cm.inner.menu.cursor = rows.findIndex((r) => r.id === 'item'); return G.press(cm, 'a').model; }

/* ---- a TRAINER battle with balls in the bag: listed under ITEM, and the ROM's block ---- */
{
  let cm = trainerBattle({ [POT]: 1, [POKE]: 3, [GREAT]: 1 });
  c.eq(cm.scene, 'battle', 'a trainer stage starts');
  cm = settleC(cm);
  c.ok(SIM.featOn(cm.inner.sim, 'ballblock') && SIM.featOn(cm.inner.sim, 'catch'), "a new campaign battle plays 'ballblock' (and 'catch')");
  c.ok(!cm.inner.sim.units.some((u) => u.side === 1 && u.wild), 'every foe is a trainer\'s');
  const tq = (cm.inner.queue || []).concat(cm.inner.cur ? [cm.inner.cur] : []);
  // the unit's own cell: the action menu with no foe in reach
  const u0 = cm.inner.sim.units.find((u) => u.side === 0 && u.cell >= 0);
  cm = { ...cm, inner: { ...cm.inner, cursor: u0.cell } }; cm = G.press(cm, 'a').model; cm = settleC(G.press(cm, 'a').model);
  c.eq(cm.inner.mode, 'action', 'A on the unit, A on its own cell: the action menu');
  c.ok(actRow(cm, 'item') && !actRow(cm, 'item').disabled, 'ITEM is offered: the bag holds balls (they are always listed)', J(view(cm).menu.rows));
  cm = openItems(cm);
  c.eq(cm.inner.mode, 'items', 'ITEM opens the bag list');
  let v = view(cm);
  c.eq(v.items.rows.map((r) => [r.id, !!r.ball]), [[POT, false], [POKE, true], [GREAT, true]], 'the ITEM list: the medicine, then every ball (the ROM bag: POKe BALLS after ITEMS)');
  c.eq(v.items.rows.filter((r) => r.ball).map((r) => [r.label, r.count]), [[pack.items[POKE].name, 3], [pack.items[GREAT].name, 1]], 'each ball by its ROM name, with its count');
  c.ok(v.items.rows.filter((r) => r.ball).every((r) => r.disabled), 'no foe 1-2 tiles away: the balls are greyed');
  cm = G.press(cm, 'down').model; v = view(cm);
  c.eq([v.items.item, v.items.desc], [POKE, W0.word('cNoReach')], 'the cursor on a greyed ball: its ROM icon, and why it is greyed');
  shot(TV(cm).render ? TV(cm).render(cm.inner) : G.render(cm), 'trainer-item-list-greyed');
  c.ok(G.press(cm, 'a').effects.some((e) => e && e.type === 'blocked'), 'A on a greyed ball: the ROM error buzz, nothing else');
  cm = G.press(cm, 'b').model;
  c.eq(cm.inner.mode, 'action', 'B: back to the action menu');
  cm = G.press(cm, 'b').model; cm = settleC(cm);
  for (let i = 0; i < 4 && cm.inner.mode !== 'free'; i++) cm = settleC(G.press(cm, 'b').model);
  // walk into reach of a trainer's Pokemon
  cm = approach(cm, (f) => !f.wild);
  c.eq(cm.inner.mode, 'action', 'a unit stands 1-2 tiles from a trainer\'s Pokemon with its action menu open');
  c.ok(actRow(cm, 'throw') && !actRow(cm, 'throw').disabled, "THROW is offered at a trainer's Pokemon too (the ROM lets the ball be used; the trainer blocks it)");
  cm = openItems(cm); v = view(cm);
  const bi = v.items.rows.findIndex((r) => r.id === POKE);
  c.ok(bi >= 0 && !v.items.rows[bi].disabled, 'in reach: the Poke Ball row can be chosen');
  cm.inner.menu.cursor = bi; v = view(cm);
  shot(G.render(cm), 'trainer-item-list-ball');
  cm = G.press(cm, 'a').model;
  c.eq(cm.inner.mode, 'throwTarget', 'a ball from ITEM: the same aim as THROW');
  v = view(cm);
  c.ok(v.catchCast && v.catchCast.grey === W0.word('cTrainerMon'), "the forecast says the target is A TRAINER's", J(v.catchCast && { grey: v.catchCast.grey, ball: v.catchCast.ballName }));
  shot(G.render(cm), 'trainer-forecast');
  const backed = G.press(cm, 'b').model;
  c.eq([backed.inner.mode, backed.inner.menu && backed.inner.menu.cursor], ['items', bi], 'B from the aim: back to the ITEM list on the same ball');
  const thrower = cm.inner.sel.unit, before = cm.inner.sim.bag[POKE], turn0 = cm.inner.sim.turn, othersActed = cm.inner.sim.units.filter((u) => u.side === 0 && u.alive && u.id !== thrower).every((u) => u.acted);
  sfxLog.length = 0;
  cm = G.press(cm, 'a').model;
  const balls = [];
  for (let i = 0; i < 400 && TV(cm).busy(cm.inner); i++) {
    cm = G.tick(cm).model;
    if (cm.inner.ball) { if (cm.inner.ball.sfx) sfxLog.push(cm.inner.ball.sfx); balls.push({ ...cm.inner.ball }); if (balls.length === 12 || balls.length === 24) shot(G.render(cm), 'trainer-block-ball-' + balls.length); }
    const cur = cm.inner.cur;
    if (cur && cur.k === 'msg' && cur.t === 1) { const txt = cur.lines.join(' '); if (!balls.textSeen) balls.textSeen = []; balls.textSeen.push(txt); }
    if (cur && cur.k === 'msg' && /blocked/.test(cur.lines.join(' '))) balls.lineFrame = G.render(cm);
  }
  if (balls.lineFrame) shot(balls.lineFrame, 'trainer-block-line');
  c.eq(cm.inner.sim.bag[POKE], before - 1, 'the Poke Ball is spent (as the ROM spends it)');
  // (merge v1.1.0) the first stage is the friend's now: its approach leaves the thrower the last unit to act, so its spent action ends the phase
  c.ok(cm.inner.sim.units.find((u) => u.id === thrower).acted || (othersActed && cm.inner.sim.turn > turn0), 'the thrower has acted (the last of yours to act: the phase ended on it)', J({ turn0, turn: cm.inner.sim.turn, othersActed }));
  const said = balls.textSeen || [];
  const L1 = G.kit.catchText;
  const iBlock = said.findIndex((t) => t.includes('blocked')), iThief = said.findIndex((t) => t.includes('thief'));
  c.ok(iBlock >= 0 && iThief > iBlock, 'the ROM lines, in the ROM order: "' + L1.blocked + '" then "' + L1.thief + '"', J(said));
  c.ok(sfxLog[0] === 'se_ball_throw' && sfxLog.includes('se_ball_block') && !sfxLog.includes('se_ball_wobble'), 'the sounds: throw, the ROM block sound, no wobble', J(sfxLog));
  const after = balls.slice(CT ? 20 : 0);
  c.ok(after.length >= 6 && after[after.length - 1].y > after[0].y, 'the ball falls away after the block (TrainerBallBlock2)', J(after.map((b) => [b.x, b.y])));
}

/* ---- the old rule: a battle saved without 'ballblock' (resumed under its own features) keeps THROW for wild Pokemon only ---- */
{
  let cm = settleC(trainerBattle({ [POKE]: 2 }));
  cm = approach(cm, (f) => !f.wild);
  cm.inner.sim = { ...cm.inner.sim, feat: cm.inner.sim.feat.filter((f) => f !== 'ballblock') };
  c.ok(actRow(cm, 'throw').disabled, "without 'ballblock' (an old save): THROW is greyed at a trainer's Pokemon, as before");
  cm = openItems(cm);
  const r = view(cm).items.rows.find((x) => x.id === POKE);
  c.ok(r && r.ball && r.disabled, "without 'ballblock': the ball is still LISTED under ITEM, greyed", J(r));
  c.eq(cm.inner.sim.bag[POKE], 2, 'nothing spent');
}

/* ---- a WILD battle: the hint, the balls under ITEM, the catch chance ---- */
{
  let cm = wildBattle({ [POT]: 1, [POKE]: 5 });
  const hint = W0.word('cHintWild');
  const texts = (q) => q.filter((s) => s.k === 'msg').map((s) => s.lines.join(' ')).join(' | ');
  const q0 = texts(cm.inner.queue || []);
  c.ok(q0.includes('ITEM OR THROW'), 'the first wild battle of a visit with balls in the bag: the site hint is read before the first turn', q0);
  c.ok(cm.ballHinted === true, 'the campaign remembers the hint was read (this visit; nothing is saved)');
  let shotHint = false, last = null;
  for (let i = 0; i < 4000 && TV(cm).busy(cm.inner); i++) { cm = G.tick(cm).model; const cur = cm.inner.cur; if (cur && cur.k === 'msg' && cur.lines.join(' ').includes('THROW')) { last = G.render(cm); } else if (last && !shotHint) { shot(last, 'wild-hint'); shotHint = true; } }
  c.ok(shotHint, 'the hint was on screen (shot wild-hint)');
  void hint;
  const wq = texts(wildBattle({ [POKE]: 5 }, null, 3, true).inner.queue || []);
  c.ok(!wq.includes('ITEM OR THROW'), 'a later wild battle in the same visit: no hint again', wq);
  const nq = texts(wildBattle({ [POT]: 2 }).inner.queue || []);
  c.ok(!nq.includes('ITEM OR THROW'), 'no ball in the bag: no hint');
  const tq = texts(trainerBattle({ [POKE]: 2 }).inner.queue || []);
  c.ok(!tq.includes('ITEM OR THROW'), 'a trainer battle: no hint');
  cm = settleC(cm);
  cm = approach(cm, (f) => !!f.wild);
  c.eq(cm.inner.mode, 'action', 'a unit 1-2 tiles from a wild Pokemon, its action menu open');
  c.ok(!actRow(cm, 'throw').disabled && !actRow(cm, 'item').disabled, 'THROW and ITEM are both offered');
  cm = openItems(cm);
  const rows = view(cm).items.rows;
  c.eq(rows.map((r) => r.id), [POT, POKE], 'ITEM lists the Potion and the Poke Ball');
  cm.inner.menu.cursor = 1;
  cm = G.press(cm, 'a').model;
  const v = view(cm);
  c.eq(cm.inner.mode, 'throwTarget', 'the ball from ITEM aims');
  c.ok(v.catchCast && /%|SURE/.test(v.catchCast.chance) && v.catchCast.chanceLabel === W0.word('cCatch'), 'the forecast shows the catch chance', J(v.catchCast && { chance: v.catchCast.chance, rows: v.catchCast.rows }));
  shot(G.render(cm), 'wild-forecast-from-item');
  const n0 = cm.inner.sim.bag[POKE];
  cm = settleC(G.press(cm, 'a').model);
  c.eq(cm.inner.sim.bag[POKE] | 0, n0 - 1, 'thrown from ITEM: one Poke Ball spent');
}

/* ---- a long bag scrolls: keys and taps ---- */
{
  let cm = settleC(trainerBattle({ [POT]: 1, [SUPER]: 1, [ANTI]: 1, [POKE]: 1, [GREAT]: 1, [ULTRA]: 1 }));
  const u0 = cm.inner.sim.units.find((u) => u.side === 0 && u.cell >= 0);
  cm = { ...cm, inner: { ...cm.inner, cursor: u0.cell } }; cm = G.press(cm, 'a').model; cm = settleC(G.press(cm, 'a').model);
  cm = openItems(cm);
  let v = view(cm);
  const n = v.items.rows.length;
  c.ok(n >= 5 && v.items.rows.slice(-3).every((r) => r.ball), 'six bag items: ' + n + ' rows, the three balls last', J(v.items.rows.map((r) => r.label)));
  c.eq(v.items.top, 0, 'the list starts at the top');
  const f0 = G.render(cm);
  shot(f0, 'scroll-top');
  for (let i = 0; i < n - 1; i++) cm = G.press(cm, 'down').model;
  v = view(cm);
  c.eq([v.items.cursor, v.items.top], [n - 1, n - 4], 'DOWN to the last row: the list scrolled, the cursor on the picture');
  shot(G.render(cm), 'scroll-bottom');
  cm = G.press(cm, 'down').model;
  c.eq([view(cm).items.cursor, view(cm).items.top], [0, 0], 'DOWN on the last row wraps to the top');
  // taps: the {DOWN} arrow under the rows scrolls one row; the {UP} arrow over them scrolls back; a row on the picture is its index plus the top
  const g = view(cm).items;
  const down = () => { cm = G.pointer(cm, { kind: 'click', x: g.x + g.w / 2, y: g.y + 4 * g.pitch - 2 }).model; return view(cm).items; };
  let t1 = down();
  c.eq([t1.top, t1.cursor], [1, 1], 'a tap on {DOWN}: the list scrolls one row (the cursor comes along when its row leaves the picture)');
  t1 = down();
  c.eq([t1.top, t1.cursor], [2, 2], 'another tap on {DOWN}: the last rows on the picture');
  t1 = down();
  c.eq([t1.top, t1.cursor], [2, 5], 'at the bottom there is no {DOWN}: the same tap is the last row (the list stays)');
  shot(G.render(cm), 'scroll-tapped');
  cm = G.pointer(cm, { kind: 'click', x: g.x + g.w / 2, y: g.y - 2 }).model;
  c.ok(g.y - 9 >= 0 && g.y + 4 * g.pitch + 5 <= 160, 'both arrow targets are on the 240x160 picture', J([g.y, g.pitch]));
  c.eq([view(cm).items.top, view(cm).items.cursor], [1, 4], 'a tap on {UP}: back one row; the cursor, whose row left the picture, comes onto its last row');
  const before = view(cm).items;
  const hit = G.pointer(cm, { kind: 'move', x: g.x + 20, y: g.y + 3 * g.pitch + 4 }).model;
  c.eq(view(hit).items.cursor, before.top + 3, 'pointing at the 4th row on the picture = row top + 3');
}


/* ============================================================================================ THE PAGE ON A PHONE (390x844, touch): the balls under ITEM, by taps */
{
  const { withBrowser } = await import('./headless_cdp.mjs');
  const { startServer, stopServer, reapLeaks, BASE, CDP0, sleep } = await import('./pokemonTactics_lib.mjs');
  const H = 'window.__tacticsHub';
  let srv = null;
  async function phone(page) {
    const ev = (x) => page.eval(x);
    const shotB = (n) => page.screenshot(path.join(SHOTS, 'phone-' + n + '.png'));
    const pk = async (k) => { await ev(H + '.press(' + J(k) + ')'); await ev(H + '.tick(1)'); };
    const settle = async () => { for (let i = 0; i < 400 && (await ev(H + '.campaign().scene')) === 'battle' && (await ev(H + '.view().busy || false')); i++) await ev(H + '.tick(6)'); await ev(H + '.tick(30)'); };
    const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=4'); const st = await page.waitFor(H + " && " + H + ".state !== 'boot' && " + H + '.state', { timeoutMs: 120000 }); c.eq(st, 'ready', 'phone: the page boots', await ev(H + '.error')); await sleep(300); };
    await boot();
    const run = { starter: 155, roster: [newMember(pack, 155, 14), newMember(pack, 158, 14), newMember(pack, 152, 14)], cleared: 2 /* (merge) today's order: the friend (stage 0) and Cherrygrove won */, at: 'route29', bag: { [POT]: 1, [POKE]: 5 }, region: 'johto' };
    await ev("localStorage.clear(); localStorage.setItem('tactics.campaign.v1', " + J(P.encodeSave(run, null, 1)) + ')');
    await boot();
    await ev(H + '.pause(true)');
    await pk('a'); await pk('a');                                                           // CONTINUE, the node menu
    for (let i = 0; i < 12 && (await ev(H + '.cview()')).menu.rows[(await ev(H + '.cview()')).menu.cursor].id !== 'wild'; i++) await pk('down');
    await pk('a'); await pk('start');                                                       // WILD -> DEPLOY -> BEGIN
    // the hint, on the phone's picture
    let hinted = false;
    for (let i = 0; i < 400 && !hinted; i++) { await ev(H + '.tick(4)'); const cur = await ev('(' + H + '.model().cur || null)'); if (cur && cur.k === 'msg' && cur.lines.join(' ').includes('THROW') && cur.t > 40) { await shotB('01-hint'); hinted = true; } }
    c.ok(hinted, 'phone: the first wild battle reads the hint (shot phone-01-hint)');
    await settle();
    c.eq(await ev(H + '.campaign().scene'), 'battle', 'phone: a wild battle on Route 29');
    const cv = await ev("(() => { const r = document.getElementById('hub').getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height }; })()");
    const tapPic = async (x, y) => { await page.tap(cv.left + (x / 240) * cv.w, cv.top + (y / 160) * cv.h); await sleep(40); await ev(H + '.tick(2)'); };
    const moveCursorTo = async (cell) => { for (let i = 0; i < 80; i++) { const m = await ev(H + '.model()'), W = m.sim.terrain.w; if (m.cursor === cell) return; const cx = m.cursor % W, cy = (m.cursor / W) | 0, gx = cell % W, gy = (cell / W) | 0; await pk(cx < gx ? 'right' : cx > gx ? 'left' : cy < gy ? 'down' : 'up'); } };
    let done = false;
    for (let turn = 0; turn < 10 && !done && (await ev(H + '.campaign().scene')) === 'battle'; turn++) {
      for (let k = 0; k < 4 && !done; k++) {
        const m = await ev(H + '.model()'), s = m.sim, W = s.terrain.w;
        if (s.phase !== 0 || s.over) break;
        const u = s.units.find((x) => x.side === 0 && x.alive && x.cell >= 0 && !x.acted);
        if (!u) break;
        const wild = s.units.filter((x) => x.alive && x.side === 1 && x.wild);
        let sel = null;
        for (let r = 0; r < 60 && !sel; r++) { await moveCursorTo(u.cell); await pk('a'); const mm = await ev(H + '.model()'); if (mm.mode === 'select' && mm.sel && mm.sel.unit === u.id) sel = mm.sel; else { if (mm.mode !== 'free') await pk('b'); await ev(H + '.tick(10)'); } }
        if (!sel) break;
        const stops = sel.stops.filter((st) => st === u.cell || !s.units.some((x) => x.alive && x.cell === st));
        const inR = stops.filter((st) => wild.some((w) => CT.inThrowRange(st, w.cell, W)));
        const goal = inR.length ? inR[0] : stops.slice().sort((a, b) => Math.min(...wild.map((w) => dist(a, w.cell, W))) - Math.min(...wild.map((w) => dist(b, w.cell, W))))[0];
        await moveCursorTo(goal); await pk('a');
        for (let i = 0; i < 200 && !(await ev(H + '.view().menu')); i++) await ev(H + '.tick(4)');
        let v = await ev(H + '.view()');
        if (inR.length && v.menu) {
          // TAP the ITEM row, then the Poke Ball row, then the wild Pokemon
          const g = v.menu, ii = g.rows.findIndex((r) => r.id === 'item');
          await tapPic(g.x + 20, g.y + ii * (g.pitch || 16) + 8);
          c.eq(await ev(H + '.model().mode'), 'items', 'phone: a tap on ITEM opens the bag list');
          v = await ev(H + '.view()');
          c.eq(v.items.rows.map((r) => r.label), [pack.items[POT].name, pack.items[POKE].name], 'phone: the ITEM list shows the Potion and the Poke Ball');
          await shotB('02-item-list');
          const bi = v.items.rows.findIndex((r) => r.id === POKE);
          await tapPic(v.items.x + 30, v.items.y + (bi - (v.items.top | 0)) * v.items.pitch + 8);
          c.eq(await ev(H + '.model().mode'), 'throwTarget', 'phone: a tap on the Poke Ball aims it');
          v = await ev(H + '.view()');
          c.ok(v.catchCast && /%|SURE/.test(v.catchCast.chance || ''), 'phone: the forecast shows the catch chance', J(v.catchCast && v.catchCast.chance));
          await shotB('03-forecast');
          const mm = await ev(H + '.model()'), tc = mm.target.cells[mm.target.i], n0 = mm.sim.bag[POKE];
          await tapPic((tc % W) * 16 - mm.cam.x + 8, ((tc / W) | 0) * 16 - mm.cam.y + 8);
          for (let i = 0; i < 12; i++) { await ev(H + '.tick(4)'); if (i === 5) await shotB('04-ball'); }
          await settle();
          const after = await ev('(' + H + '.model().sim || {}).bag || ' + H + '.campaign().run.bag');
          c.eq((after[POKE] | 0), n0 - 1, 'phone: a tap on the wild Pokemon throws the ball (one spent)');
          done = true;
        } else if (v.menu) {
          const wi = v.menu.rows.findIndex((r) => r.id === 'wait');
          for (let i = 0; i < 6 && (await ev(H + '.view()')).menu.cursor !== wi; i++) await pk('down');
          await pk('a'); if ((await ev(H + '.model().mode')) === 'face') await pk('a'); await settle();
        }
      }
      if (!done && (await ev(H + '.campaign().scene')) === 'battle') {
        const s = (await ev(H + '.model()')).sim;
        if (s.phase === 0 && !s.over && s.units.some((u) => u.side === 0 && u.alive && u.cell >= 0 && !u.acted)) {
          await pk('start'); const rows = (await ev(H + '.view()')).menu.rows; const ei = rows.findIndex((r) => r.id === 'end');
          for (let i = 0; i < 6 && (await ev(H + '.view()')).menu.cursor !== ei; i++) await pk(ei > (await ev(H + '.view()')).menu.cursor ? 'down' : 'up');
          await pk('a'); if ((await ev(H + '.model()')).mode === 'gxConfirm') { await pk('up'); await pk('a'); }
        }
        for (let i = 0; i < 600 && (await ev(H + '.campaign().scene')) === 'battle' && (await ev(H + '.model()')).sim.phase !== 0; i++) await ev(H + '.tick(10)');
      }
    }
    c.ok(done, 'phone: a ball was thrown from the ITEM list by taps');
  }
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => { await page.setViewport(390, 844, { mobile: true, dpr: 2 }); await phone(page); });
  } catch (e) {
    c.ok(false, 'the phone journey ran to the end', String(e && e.stack || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
console.log("screenshots: " + SHOTS);
c.finish();
