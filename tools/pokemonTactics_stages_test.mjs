// tools/pokemonTactics_stages_test.mjs -- STAT STAGES on the real ROM (Node): Gen III's -6..+6 stages stack, stop at the limits and scale the stats
// by the ROM's own ratios, and the screens show the stacked stage, not only the last change (the owner's report, v1.1.14: "the modifier only ever
// shows -1"). Screens go to TACTICS_OUT/stages (scratch, never committed) for a person to look at.
//
//   MATH      Growl x7 on one foe: -1 .. -6, then no change; Screech -2 a use; Swords Dance +2 a use, +6 at most; a damage forecast scales with the
//             attacker's Attack stage by the ROM ratio (2+n)/2 or 2/(2-n); the accuracy stage by the ROM's thirds table.
//   LINES     fell / harshly fell / rose / sharply rose / won't go any lower, the ROM's own lines, as the battle reads them.
//   FORECAST  a stat move on a stat already off 0 shows the change AND where it lands (-1 {RIGHT}-3); at 0 the change alone (-1); at the limit
//             NONE {RIGHT}-6; a self move the same on the user's side (+2 {RIGHT}+4).
//   WINDOWS   the unit window's arrows carry the furthest stage past 1 ({DOWN}3); the map keeps the bare arrows; STATUS shows Accuracy and Evasion
//             both when both are off 0.
//
// Usage: node tools/pokemonTactics_stages_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, outDir } from './pokemonTactics_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics stages');
const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const textManifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
const { buildGame } = await tmod('game.js');
const { LOCK_AFTER_TEXT } = await tmod('model.js');
const { CELL } = await tmod('camera.js');
const S = await tmod('sim.js');
const U = await tmod('units.js');
const { word } = await tmod('words.js');
const g = buildGame({ rom, manifest, textManifest });
const T = g.tactics, env = g.env, pack = g.pack, combat = g.combat;
const dir = outDir('stages');
const shot = (name, m) => { const f = g.screen.render(T.view(m)); writePNG(path.join(dir, name + '.png'), 480, 320, scaleRGBA(240, 160, f.rgba, 2).rgba); return f; };
const clone = (v) => JSON.parse(JSON.stringify(v));
const settle = (m) => { for (let i = 0; i < 60000 && T.busy(m) && !(m.sim && m.sim.over); i++) m = T.tick(m).model; for (let i = 0; i < LOCK_AFTER_TEXT + 2; i++) m = T.tick(m).model; return m; };
const MV = { GROWL: 45, SCREECH: 103, SWORDS_DANCE: 14 };
c.eq([MV.GROWL, MV.SCREECH, MV.SWORDS_DANCE].map((id) => pack.moves[id].name), ['Growl', 'Screech', 'Swords Dance'], 'the ROM names the three moves this test uses');

const m0 = settle(T.begin(7));
const W = m0.sim.terrain.w;
const xyOf = (m, cell, cam = m.cam) => ({ x: (cell % W) * CELL - cam.x + 8, y: ((cell / W) | 0) * CELL - cam.y + 8 });
const tapM = (m, cell) => T.pointer(m, { kind: 'click', ...xyOf(m, cell) }).model;
/** a state with P0 holding `ids` (ROM MoveMeta), standing next to the first foe, every other foe stepped away (one target) */
function setup(ids) {
  const s = clone(m0.sim);
  const u = s.units.find((x) => x.id === 'P0'), f = s.units.find((x) => x.side === 1 && x.alive);
  ids.forEach((id, i) => { u.moves[i] = U.moveMeta(pack, id); });
  const occ = (cl) => s.units.some((x) => x.alive && x.cell === cl);
  const spot = [f.cell - 1, f.cell + 1, f.cell - W, f.cell + W].find((cl) => cl >= 0 && !occ(cl) && s.terrain.cells ? !occ(cl) : !occ(cl));
  u.cell = spot;
  for (const x of s.units) if (x.side === 1 && x.id !== f.id) x.alive = false;     // one foe: the spread moves (Growl) hit it alone
  return { s, u, f };
}
const fresh = (u) => Object.assign(u, { acted: false, moved: false, used: 0 });

/* ---------------------------------------------------------------- MATH: stacking and the limits (sim.js, the ROM's move effects) */
{
  const { s, f } = setup([MV.GROWL, MV.SCREECH, MV.SWORDS_DANCE]);
  let st = s; const seen = [];
  for (let i = 0; i < 7; i++) {
    fresh(st.units.find((x) => x.id === 'P0'));
    const r = S.step(st, { t: 'fight', unit: 'P0', move: 0, target: f.cell }, combat);
    st = r.state; const e = r.events.find((x) => x.t === 'stat');
    seen.push(e ? [e.delta, e.stage] : 'miss');
  }
  c.eq(seen.filter((x) => x !== 'miss').slice(0, 7), [[-1, -1], [-1, -2], [-1, -3], [-1, -4], [-1, -5], [-1, -6], [0, -6]].slice(0, seen.filter((x) => x !== 'miss').length), 'Growl stacks: -1 a use down to -6, then no change at the limit (seen ' + J(seen) + ')');
  c.eq(st.units.find((x) => x.id === f.id).stages.atk, Math.max(-6, -seen.filter((x) => x !== 'miss').length), 'the foe\'s Attack stage is the sum of the hits, never under -6');

  let s2 = clone(s), got = [];
  for (let i = 0; i < 4; i++) { fresh(s2.units.find((x) => x.id === 'P0')); const r = S.step(s2, { t: 'fight', unit: 'P0', move: 1, target: f.cell }, combat); s2 = r.state; const e = r.events.find((x) => x.t === 'stat'); if (e) got.push([e.delta, e.stage]); }
  c.eq(got, [[-2, -2], [-2, -4], [-2, -6], [0, -6]].slice(0, got.length), 'Screech: -2 a use, stacking to -6', J(got));
  c.ok(got.length >= 2, 'Screech hit at least twice in four uses', got.length);

  let s3 = clone(s); got = [];
  const p0 = s3.units.find((x) => x.id === 'P0');
  for (let i = 0; i < 4; i++) { fresh(s3.units.find((x) => x.id === 'P0')); const r = S.step(s3, { t: 'fight', unit: 'P0', move: 2, target: p0.cell }, combat); s3 = r.state; const e = r.events.find((x) => x.t === 'stat'); if (e) got.push([e.delta, e.stage]); }
  c.eq(got, [[2, 2], [2, 4], [2, 6], [0, 6]], 'Swords Dance: +2 a use, +6 at most (cannot miss)');
}

/* ---------------------------------------------------------------- MATH: the stage scales the stat by the ROM ratio */
{
  const { s, u, f } = setup([MV.GROWL]);
  const P = s.units.find((x) => x.id === 'P0'), F = s.units.find((x) => x.id === f.id);
  const dmg = F.moves.find((m) => m.kind === 'damage' && pack.moves[m.id].category === 0) || F.moves.find((m) => m.kind === 'damage');
  const strong = { ...F, id: 'F_L100', rec: { ...F.rec, level: 100, iv: { ...F.rec.iv, atk: 31 }, ev: { ...F.rec.ev, atk: 252 } } };   // a level-100 hitter: the hit is near proportional to Attack
  const at = (n) => combat.forecast({ ...strong, stages: { ...F.stages, atk: n } }, P, dmg.id).max;
  const base = at(0), r = { '-2': at(-2), '-6': at(-6), '2': at(2), '6': at(6) };
  const near = (got, want) => Math.abs(got - want) <= Math.max(2, Math.ceil(want * 0.1));
  c.ok(base > 4 && near(r['-2'], base / 2) && near(r['-6'], base / 4) && near(r['2'], base * 2) && near(r['6'], base * 4), 'a foe\'s hit scales with its Attack stage: x1/2 at -2, x1/4 at -6, x2 at +2, x4 at +6 (the ROM ratios)', J({ base, ...r }));
  c.ok(at(-3) < at(-2) && at(-2) < at(-1) && at(-1) <= base, 'each further drop lowers the hit (the stages stack in the damage)', J([at(-3), at(-2), at(-1), base]));
  void u;
  const acc = (a, e) => combat.accuracy({ ...P, stages: { ...P.stages, acc: a } }, { ...F, stages: { ...F.stages, eva: e } }, MV.GROWL);
  c.eq([acc(0, 0), acc(-1, 0), acc(-6, 0), acc(0, 1)], [100, 75, 33, 75], 'accuracy stages: the ROM thirds (75% at -1, 33% at -6), evasion the other way');
}

/* ---------------------------------------------------------------- LINES and FORECAST, through the game as a person plays it */
/** the model on `s` with the forecast of P0's move k on the foe (A on own cell, FIGHT, the move, A on the target) */
function forecastOn(s, u, k) {
  let m = settle(T.press({ ...m0, sim: s }, 'b').model);
  let a = tapM(tapM(m, u.cell), u.cell);
  a.menu.cursor = T.view(a).menu.rows.findIndex((r) => r.id === 'fight');
  let mv = T.press(a, 'a').model; mv = { ...mv, menu: { ...mv.menu, cursor: k } };
  let st = T.press(mv, 'a').model; if (st.mode === 'target') st = T.press(st, 'a').model;
  return st;
}
const linesOf = (m) => { const lines = []; for (let i = 0; i < 6000 && T.busy(m); i++) { const v = T.view(m); if (v.msg) { const l = v.msg.join(' '); if (lines[lines.length - 1] !== l) lines.push(l); } m = T.tick(m).model; } return { m, lines }; };
const foeName = (f) => env.msg('pfx.foe.cap', {}) + env.speciesName(f.species);
{
  for (const [atk0, k, wantText, wantTo, key] of [
    [0, 0, '-1', null, 'stat.down'], [-2, 0, '-1', '{RIGHT}-3', 'stat.down'], [-6, 0, word('none'), '{RIGHT}-6', 'stat.min'], [-1, 1, '-2', '{RIGHT}-3', 'stat.down']]) {
    const { s, u, f } = setup([MV.GROWL, MV.SCREECH]);
    const F = s.units.find((x) => x.id === f.id);
    F.stages.atk = atk0; F.stages.def = k === 1 ? atk0 : 0; if (k === 1) F.stages.atk = 0;
    const st = forecastOn(s, u, k);
    const ef = T.view(st).forecast && T.view(st).forecast.effect;
    const row = ef && ef.rows[0];
    c.ok(st.mode === 'forecast' && ef && ef.right && row && row.text === wantText && (row.to || null) === wantTo,
      'FORECAST ' + pack.moves[u.moves[k].id].name + ' on a stat at ' + atk0 + ': ' + wantText + (wantTo ? ' ' + wantTo : ''), J({ mode: st.mode, ef }));
    shot('forecast-' + pack.moves[u.moves[k].id].name.toLowerCase() + '-at' + atk0, st);
    // FIGHT, until it hits: the ROM line
    let hitLine = null;
    for (let seed = 1; seed < 12 && !hitLine; seed++) {
      const st2 = { ...st, sim: { ...clone(st.sim), rng: seed } };
      const { lines } = linesOf(T.press(st2, 'a').model);
      const stat = env.msg('stat.' + (k === 1 ? 'def' : 'atk'), {});
      const want = (key === 'stat.min' ? env.msg('stat.min', { subj: foeName(F), b1: stat }) : env.msg('stat.down', { subj: foeName(F), b1: stat, b2: k === 1 ? env.msg('adv.harshly', {}) : '' })).replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
      const flat = lines.map((l) => l.replace(/\s+/g, ' ').trim());
      if (flat.some((l) => l === want)) hitLine = { want, lines: flat };
      else if (flat.some((l) => /miss/i.test(l))) continue;
      else { hitLine = { want, lines: flat, bad: true }; }
    }
    c.ok(hitLine && !hitLine.bad, 'LINE ' + key + (k === 1 ? ' (harshly)' : '') + ' read in the battle', J(hitLine));
  }
  // a self move on the user's side: +2 {RIGHT}+4
  {
    const { s, u } = setup([MV.SWORDS_DANCE]);
    s.units.find((x) => x.id === 'P0').stages.atk = 2;
    const st = forecastOn(s, u, 0);
    const ef = T.view(st).forecast && T.view(st).forecast.effect;
    c.ok(ef && !ef.right && ef.rows[0].text === '+2' && ef.rows[0].to === '{RIGHT}+4', 'FORECAST Swords Dance at +2: +2 {RIGHT}+4 on the user\'s side', J(ef));
    shot('forecast-swords-dance-at2', st);
    const { lines } = linesOf(T.press(st, 'a').model);
    const want = env.msg('stat.up', { subj: env.speciesName(u.species), b1: env.msg('stat.atk', {}), b2: env.msg('adv.sharply', {}) }).replace(/\s+/g, ' ').trim();
    c.ok(lines.some((l) => l.replace(/\s+/g, ' ').trim() === want), 'LINE sharply rose read in the battle', J({ want, lines }));
  }
}

/* ---------------------------------------------------------------- WINDOWS: the unit window, the map, STATUS */
{
  const { s, f } = setup([MV.GROWL]);
  const F = s.units.find((x) => x.id === f.id);
  F.stages = { atk: -3, def: 2, spa: 0, spd: 0, spe: -1, acc: -1, eva: 2 };
  let m = settle(T.press({ ...m0, sim: s }, 'b').model);
  m = { ...m, cursor: F.cell }; m = settle(m);
  const v = T.view(m);
  const win = v.info && v.info.id === F.id ? v.info : null;
  c.ok(win && win.stg === 2 && win.stgN && win.stgN.up === 2 && win.stgN.dn === 3, 'the unit window carries the furthest raise and drop ({UP}2 {DOWN}3)', J(win));
  shot('window', m);
  let sv = settle(T.press(m, 'r').model);
  const stv = T.view(sv).status;
  c.ok(sv.mode === 'status' && stv && stv.extra && stv.extra.length === 2 && stv.extra.map((r) => r.short).join() === 'ACC,EVA', 'STATUS lists both Accuracy and Evasion when both are off 0', J(stv && stv.extra));
  const at = stv && stv.stats.find((r) => r.key === 'atk');
  c.ok(at && at.stage === -3 && at.value === Math.floor((at.base * 2) / 5), 'STATUS shows Attack at -3 as base x 2/5 (the ROM ratio)', J(at));
  shot('status', sv);
}

console.log('screens: ' + dir);
c.finish();
