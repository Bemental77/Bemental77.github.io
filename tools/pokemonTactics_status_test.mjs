// tools/pokemonTactics_status_test.mjs -- the STATUS LAYER of pokemonTactics on the real ROM (Node): status moves, secondary effects, upkeep, berries,
// the enemy AI's status moves, and how all of it is SHOWN (the ROM's battle lines, the ROM status icons on the map and in the windows, the status
// forecast). The exact rules (draw order, counters, chances) are pinned by tools/pokemonTactics_rules_test.mjs on a fake combat; this file checks the
// same code against the ROM's own data and pictures. Screens go to TACTICS_OUT/status (scratch, never committed) for a person to look at.
//
// Usage: node tools/pokemonTactics_status_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, outDir } from './pokemonTactics_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics status');
const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const textManifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
const { buildGame } = await tmod('game.js');
const { reach, unitById, targetsOf, shapeCells } = await tmod('reach.js');
const S = await tmod('sim.js');
const U = await tmod('units.js');
const { createFoeAi } = await tmod('foe_ai.js');
const { ST } = await tmod('status.js');
const g = buildGame({ rom, manifest, textManifest });
const T = g.tactics, env = g.env, pack = g.pack, combat = g.combat;
const dir = outDir('status');
const shot = (name, v) => { const f = g.screen.render(v); writePNG(path.join(dir, name + '.png'), 480, 320, scaleRGBA(240, 160, f.rgba, 2).rgba); return f; };
const clone = (v) => JSON.parse(JSON.stringify(v));
const W = g.stage.raw.w;
const manh = (a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
const idle = (m, n = 4000) => { for (let i = 0; i < n && T.busy(m); i++) m = T.tick(m).model; return m; };
const toward = (m, cell) => { for (let i = 0; i < 80 && m.cursor !== cell; i++) { const cx = m.cursor % W, cy = (m.cursor / W) | 0, gx = cell % W, gy = (cell / W) | 0; m = T.press(m, cx < gx ? 'right' : cx > gx ? 'left' : cy < gy ? 'down' : 'up').model; } return m; };

/** END TURN from the map menu, as a person does: START, the END TURN row, A; (genre) with units still ready it asks first: YES. */
function endTurnByMenu(m) {
  // (rules version 3) a unit that acted and kept MOV has its reach open: B is its WAIT, then the map menu opens
  for (let i = 0; i < 4 && T.view(m).mode !== 'free' && T.view(m).mode !== 'mapmenu'; i++) { m = T.press(m, 'b').model; for (let k = 0; k < 400 && T.view(m).mode === 'busy'; k++) m = T.tick(m).model; }
  m = T.press(m, 'start').model; if (T.view(m).mode !== 'mapmenu') { m = T.press(m, 'b').model; m = T.press(m, 'start').model; }
  m.menu.cursor = T.view(m).menu.rows.findIndex((r) => r.id === 'end'); m = T.press(m, 'a').model;
  if (m.mode === 'gxConfirm') { m = T.press(m, 'up').model; m = T.press(m, 'a').model; }
  return m;
}

/* ---------------------------------------------------------------- the ROM's battle lines exist for every status event */
{
  const keys = ['st.slp', 'st.psn', 'st.tox', 'st.brn', 'st.frz', 'st.par', 'st.frb', 'conf.start', 'conf.end', 'confhit', 'hurt.psn', 'hurt.brn', 'hurt.frb',
    'cant.slp', 'cant.frz', 'cant.par', 'cant.flinch', 'clr.wake', 'clr.thaw', 'drained', 'recoil', 'heal.berry', 'cure.par', 'cure.psn', 'cure.brn', 'cure.slp',
    'cure.frz', 'cure.frb', 'cure.conf', 'already.slp', 'already.psn', 'already.brn', 'already.par', 'already.conf', 'immune', 'failed', 'miss'];
  const bad = [];
  for (const k of keys) {
    let s = '';
    try { s = env.msg(k, { subj: 'AAAA', other: 'BBBB', item: 'CCCC' }); } catch (e) { s = ''; }
    if (!s || /[{}]/.test(s) || (/\{(f|10|11|13)\}/.test(k) && !s.includes('AAAA'))) bad.push(k);
  }
  c.eq(bad, [], 'every battle line the status layer shows composes from the ROM text (' + keys.length + ' keys)');
  c.ok(env.msg('heal.berry', { subj: 'AAAA', item: env.itemName(520) }).includes(env.itemName(520)) && env.itemName(520).length > 0, 'a berry line names the ROM item');
}

/* ---------------------------------------------------------------- the stage's units carry the ROM's data */
{
  const foes = g.units.filter((u) => u.side === 1);
  const withBerry = foes.filter((u) => u.berry);
  // an HP berry (Oran / Sitrus) is the items track's (the Arena engine through combat.itemOnHp); status.js keeps only a CURE berry (units.js cureBerry)
  c.ok(foes.some((u) => u.item > 0 && U.berryOf(pack, u.item) && U.berryOf(pack, u.item).heal && u.berry === null) && withBerry.every((u) => u.berry.cures || u.berry.conf), 'a ROM party HP berry is held as an item (run by the items track), a cure berry by status.js (Falkner\'s party)', J(foes.map((u) => [u.species, u.item, u.berry])));
  const p0 = g.units.find((u) => u.id === 'P0');
  c.ok(p0.moves.some((m) => m.kind === 'status' && m.inflict === ST.PSN) && p0.moves.some((m) => m.kind === 'foeStat' && m.foe), 'the squad\'s status moves are playable (a poison move and a stat drop)', J(p0.moves));
  const cy = g.units.find((u) => u.id === 'P1');
  c.ok(cy.immune.includes(ST.BRN) && cy.moves.some((m) => m.fx && m.fx.some((x) => x.k === 'status' && x.s === ST.BRN)), 'a Fire unit is immune to burn and its Fire move burns at the ROM chance', J([cy.immune, cy.moves.map((m) => m.fx)]));
}

/* ---------------------------------------------------------------- combat: burn and frostbite change the damage, accuracy, confusion's self-hit */
{
  const s0 = clone(T.begin(3).sim);
  const P0 = unitById(s0, 'P0'), F0 = unitById(s0, 'F0');
  const phys = F0.moves.find((m) => m.kind === 'damage' && pack.moves[m.id].category === 0);
  const a = combat.forecast(F0, P0, phys.id);
  const burnt = { ...F0, st: ST.BRN };
  const b = combat.forecast(burnt, P0, phys.id);
  c.ok(b.max < a.max && Math.abs(b.max - Math.floor(a.max / 2)) <= 1, 'burn halves a physical hit (engine_exec.js burnMod through combat.js)', J({ a, b }));
  const spec = P0.moves.find((m) => m.kind === 'damage' && pack.moves[m.id].category === 1) || unitById(s0, 'P1').moves.find((m) => m.kind === 'damage' && pack.moves[m.id].category === 1);
  const owner = P0.moves.includes(spec) ? P0 : unitById(s0, 'P1');
  const f1 = combat.forecast(owner, F0, spec.id), f2 = combat.forecast({ ...owner, st: ST.FBT }, F0, spec.id);
  c.ok(f2.max < f1.max, 'frostbite cuts a special hit', J({ f1, f2 }));
  const pp = P0.moves.find((m) => m.inflict === ST.PSN);
  c.eq(combat.accuracy(P0, F0, pp.id), pack.moves[pp.id].accuracy, 'a status move\'s hit chance is its ROM accuracy at stage 0');
  const sh = [combat.selfHit(P0, 0), combat.selfHit(P0, 15)];
  c.ok(sh[0] >= sh[1] && sh[1] >= 1 && sh[0] < P0.maxHp, 'confusion\'s self-hit is a small 40-power hit (roll 0 >= roll 15 >= 1)', J(sh));
}

/* ---------------------------------------------------------------- a status move played by keys: menu, forecast, the ROM lines, the icon */
let poisoned = null;
for (let seed = 1; seed < 40 && !poisoned; seed++) {
  let m = idle(T.begin(seed));
  // put the first foe two cells from Chikorita (P0), on a cell it can stand on
  const P0 = unitById(m.sim, 'P0');
  const spot = reach(m.sim, 'F0').stops.concat(reach(m.sim, 'P0').stops).find((cl) => manh(cl, P0.cell) === 2 && !m.sim.units.some((u) => u.alive && u.cell === cl));
  if (spot === undefined) continue;
  unitById(m.sim, 'F0').cell = spot;
  m.shown.F0.cell = spot; m.shown.F0.x = (spot % W) * 16; m.shown.F0.y = ((spot / W) | 0) * 16;
  m = toward(m, P0.cell); m = idle(T.tick(m).model);
  m = T.press(m, 'a').model;                                  // select
  m = T.press(m, 'a').model;                                  // stay
  const act = T.view(m);
  if (act.mode !== 'action') continue;
  m = T.press(m, 'a').model;                                  // FIGHT
  const k = P0.moves.findIndex((x) => x.inflict === ST.PSN);
  for (let i = 0; i < 4 && T.view(m).moves.cursor !== k; i++) m = T.press(m, T.view(m).moves.cursor < k ? 'down' : 'up').model;
  const mv = T.view(m);
  if (seed === 1 || !fs.existsSync(path.join(dir, 'moves.png'))) shot('moves', mv);
  m = T.press(m, 'a').model;                                  // target mode
  for (let i = 0; i < 8 && m.cursor !== spot; i++) m = T.press(m, 'right').model;
  m = T.press(m, 'a').model;                                  // forecast
  const fv = T.view(m);
  if (fv.mode !== 'forecast') continue;
  c.ok(fv.forecast.inflict === ST.PSN && fv.forecast.left.dmg === null && fv.forecast.left.hit === pack.moves[P0.moves[k].id].accuracy && fv.forecast.right.counter === null,
    'the forecast of a status move: its status icon, its ROM accuracy as HIT, no damage, no counter', J(fv.forecast));
  const ff = shot('forecast-status', fv);
  m = T.press(m, 'a').model;                                  // FIGHT
  const lines = [];
  let sawIconInDuel = false;
  for (let i = 0; i < 3000 && T.busy(m) && m.sim.phase === 0; i++) {
    const v = T.view(m);
    if (v.msg) { const l = v.msg.join(' '); if (lines[lines.length - 1] !== l) lines.push(l); }
    if (v.duel && v.duel.right.st === ST.PSN && !sawIconInDuel) { sawIconInDuel = true; shot('duel-poisoned', v); }
    m = T.tick(m).model;
  }
  const F0 = unitById(m.sim, 'F0');
  if (F0.st !== ST.PSN) continue;
  const name = (u) => env.msg('pfx.foe.cap', {}) + env.speciesName(u.species);
  const want = env.msg('st.psn', { subj: name(F0) }).replace('\n', ' ');
  c.ok(lines.some((l) => l === want || want.startsWith(l) || l.startsWith(want.slice(0, 12))), 'the ROM line for the poisoning is read', J({ lines, want }));
  c.ok(sawIconInDuel, 'the foe\'s window shows the ROM PSN icon once it is poisoned');
  poisoned = { m, seed };
}
c.ok(!!poisoned, 'a seed where the status move hits was found (75% accuracy)');

/* ---------------------------------------------------------------- the map icon and the upkeep (enemy phase start): the solo window, the ROM line, the HP */
if (poisoned) {
  let m = idle(poisoned.m);
  const v = T.view(m);
  const F0 = unitById(m.sim, 'F0');
  const vu = v.units.find((u) => u.id === 'F0');
  c.eq(vu.st, ST.PSN, 'the map view carries the unit\'s status');
  const f = shot('map-icon', v);
  // every opaque pixel of the ROM PSN icon is on the frame at the unit's feet (screen.js: centred on the cell, 4 px above its lower edge)
  const icons = g.ui.assets.get('icon.status'), rgba = g.ui.assets.rgba(icons, { transparent0: true });
  let w = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 32; x++) if (rgba[((0 * 8 + y) * icons.width + x) * 4 + 3]) w = Math.max(w, x + 1);
  const ox = vu.x - v.cam.x + ((16 - w) >> 1), oy = vu.y - v.cam.y + 16 - 4;
  let same = 0, total = 0;
  const top = v.units.filter((u) => u.visible && u.st && u.id !== 'F0').every((u) => Math.abs(u.x - vu.x) > 32 || Math.abs(u.y - vu.y) > 16);
  for (let y = 0; y < 8; y++) for (let x = 0; x < w; x++) {
    const si = (y * icons.width + x) * 4; if (!rgba[si + 3]) continue;
    const fx = ox + x, fy = oy + y; if (fx < 0 || fy < 0 || fx >= 240 || fy >= 160) continue;
    total++; const di = (fy * 240 + fx) * 4;
    if (f.rgba[di] === rgba[si] && f.rgba[di + 1] === rgba[si + 1] && f.rgba[di + 2] === rgba[si + 2]) same++;
  }
  c.ok(total > 40 && (same === total || (!top && same > total * 0.8)), 'the map shows the ROM PSN icon pixel for pixel under the poisoned unit', same + '/' + total);
  // end the player phase from the map menu: the foe phase starts with the poison
  const hp0 = F0.hp;
  m = endTurnByMenu(m);
  let soloShot = false; const lines = [];
  for (let i = 0; i < 4000 && (m.sim.phase === 1 || T.busy(m)); i++) {
    const vv = T.view(m);
    if (vv.solo && vv.msg && !soloShot) { soloShot = true; shot('upkeep-solo', vv); c.ok(vv.solo.id === 'F0' && vv.solo.st === ST.PSN, 'the start of the foe phase opens the poisoned unit\'s own window', J(vv.solo)); }
    if (vv.msg) { const l = vv.msg.join(' '); if (lines[lines.length - 1] !== l) lines.push(l); }
    m = T.tick(m).model;
    if (m.sim.phase === 0 && !T.busy(m)) break;
  }
  const want = env.msg('hurt.psn', { subj: env.msg('pfx.foe.cap', {}) + env.speciesName(F0.species) });
  c.ok(soloShot, 'the upkeep window was shown');
  c.ok(lines.some((l) => want.replace('\n', ' ').startsWith(l.slice(0, 10))), 'the ROM poison line is read at the start of the foe phase', J({ lines: lines.slice(0, 6), want }));
  const F0b = unitById(m.sim, 'F0');
  c.ok(!F0b.alive || F0b.hp < hp0, 'poison took HP at the start of the foe phase', hp0 + ' -> ' + F0b.hp);
}

/* ---------------------------------------------------------------- sleep at the start of the player phase: the unit is skipped */
{
  let m = idle(T.begin(5));
  const P1 = unitById(m.sim, 'P1');
  P1.st = ST.SLP; P1.sc = 2; m.shown.P1.st = ST.SLP;
  m = endTurnByMenu(m);
  const lines = [];
  for (let i = 0; i < 8000; i++) {
    const v = T.view(m);
    if (v.msg) { const l = v.msg.join(' '); if (lines[lines.length - 1] !== l) lines.push(l); }
    if (m.sim.phase === 0 && m.sim.turn === 2 && !T.busy(m)) break;
    m = T.tick(m).model;
  }
  const p1 = unitById(m.sim, 'P1');
  const v = T.view(m);
  c.ok(p1.alive ? p1.acted && p1.st === ST.SLP && p1.sc === 1 : true, 'a sleeping unit loses its phase (marked acted, one sleep turn used)', J({ st: p1.st, sc: p1.sc, acted: p1.acted }));
  const mine = m.sim.units.filter((u) => u.side === 0 && u.alive), ready = mine.filter((u) => !u.acted).length;
  c.ok(!v.turnTag || v.turnTag.lines[1].includes(String(ready)), 'the turn tag counts only the units that may act', J(v.turnTag));
  const want = env.msg('cant.slp', { subj: env.speciesName(p1.species) }).replace('\n', ' ');
  c.ok(!p1.alive || lines.some((l) => want.startsWith(l.slice(0, 10))), 'the ROM "fast asleep" line is read at the start of the player phase', J({ lines: lines.slice(-6), want }));
  const under = m.sim.units.find((u) => u.cell === m.cursor);
  c.ok(!p1.alive || !under || under.id !== 'P1', 'the next-ready cursor skips the sleeping unit');
  shot('sleep-turn2', v);
}

/* ---------------------------------------------------------------- a held berry on the real stage (Falkner's party) */
{
  const s0 = clone(T.begin(9).sim);
  const holder = s0.units.find((u) => u.side === 1 && u.item > 0 && U.berryOf(pack, u.item) && U.berryOf(pack, u.item).heal);
  if (holder) {
    const att = s0.units.find((u) => u.id === 'P1');
    const free = (cl) => !s0.units.some((u) => u.alive && u.cell === cl);
    const spot = reach(s0, holder.id).stops.concat(reach(s0, att.id).stops).find((cl) => manh(cl, holder.cell) === 1 && free(cl)) ?? null;
    holder.hp = Math.floor(holder.maxHp / 2) + 2;
    att.cell = spot !== null ? spot : att.cell;
    const k = att.moves.findIndex((m) => m.kind === 'damage' && m.contact && !m.fx) >= 0 ? att.moves.findIndex((m) => m.kind === 'damage' && m.contact && !m.fx) : att.moves.findIndex((m) => m.kind === 'damage');
    let got = null;
    for (let seed = 1; seed < 30 && !got; seed++) {
      const st = clone(s0); st.rng = seed;
      if (shapeCells(st, att.id, k, att.cell).indexOf(holder.cell) < 0) break;
      const r = S.step(st, { t: 'fight', unit: att.id, move: k, target: holder.cell }, combat);
      const heal = r.events.find((e) => e.t === 'item' && e.kind === 'hp' && e.unit === holder.id && e.hp > e.from);
      if (heal) got = { heal, after: unitById(r.state, holder.id) };
    }
    c.ok(got && got.heal.item === holder.item && got.heal.consumed && got.after.item === 0 && got.after.hp > 0,
      'the ROM berry heals its holder once it falls to half HP (items track, the Arena engine), then is gone', J(got));
  } else c.ok(false, 'a foe of the stage holds an Oran-type berry', J(s0.units.map((u) => [u.id, u.item, u.berry])));
}

/* ---------------------------------------------------------------- the enemy AI uses a status move sensibly (real combat) */
{
  const s0 = clone(T.begin(11).sim);
  s0.phase = 1;
  const F0 = unitById(s0, 'F0'), P0 = unitById(s0, 'P0');
  F0.moves = [U.moveMeta(pack, 86)];                         // the ROM's paralysis move only
  const spot = reach(s0, 'P0').stops.concat(reach(s0, 'F0').stops).find((cl) => manh(cl, P0.cell) === 2 && !s0.units.some((u) => u.alive && u.cell === cl && u.id !== 'F0'));
  if (spot !== undefined) F0.cell = spot;
  for (const u of s0.units) if (u.side === 1 && u.id !== 'F0') u.acted = true;
  const cmds = createFoeAi({ seed: 1 }).nextCommands(s0, combat);
  const last = cmds[cmds.length - 1];
  c.ok(last && last.t === 'fight' && last.move === 0 && targetsOf(s0, 'F0', 0, cmds.length > 1 ? cmds[0].to : F0.cell, last.target).length > 0, 'with only a status move, the AI uses it on a player unit', J(cmds));
  const s1 = clone(s0); for (const u of s1.units) if (u.side === 0) u.st = ST.PAR;
  const cmds1 = createFoeAi({ seed: 1 }).nextCommands(s1, combat);
  c.ok(cmds1[cmds1.length - 1].t === 'wait', 'the AI does not waste it on units that are already paralysed', J(cmds1));
}

/* ---------------------------------------------------------------- determinism: a scripted game with statuses replays to the same hash */
{
  const { playStage } = await import('./pokemonTactics_play.mjs');
  for (const seed of [1, 2, 3]) {
    const r = playStage(g, seed);
    const rp = g.replay(r.model.seed, T.commands(r.model));
    const kinds = new Set(rp.events.map((e) => e.t));
    c.ok(rp.hash === T.hash(r.model), 'seed ' + seed + ': the played game replays to the same hash (' + [...kinds].filter((k) => ['status', 'hurt', 'cant', 'heal', 'recoil', 'confuse', 'use'].includes(k)).join(',') + ')', rp.hash + ' ' + T.hash(r.model));
  }
}

console.log('screens: ' + dir);
c.finish();
