// tools/pokemonTactics_win_test.mjs -- [win:stage] the rule feature 'win' (pokemonTactics/js/win.js, RULES.md "The ground a trainer battle is fought
// on"): a TRAINER battle is fought on a window of the ROM map cut around where its trainers stand. For every trainer stage of every zone: the window
// holds every trainer on the map at the start on its ROM cell (and the mark), it is bounded (WIN), your units and the foes start inside it on cells
// they can stand on, every foe and mark that could be met on foot before still can be, the opening is the same whatever the seed and whoever is
// deployed, meet's band still holds, and the stages left on their own rect are the pinned ones (with why). A battle saved before the feature (no
// 'win' in its features) builds exactly as ec93a425 built it (hashes pinned) and resumes so. Prints the table.
//
//   node tools/pokemonTactics_win_test.mjs
import fs from 'node:fs';
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics win');
const { RULE_FEATURES, hash } = await tmod('sim.js');
const { WIN } = await tmod('win.js');
const { MEET, gapOf } = await tmod('meet.js');
const TR = await tmod('terrain.js');
const { reach, movOf, strikes } = await tmod('reach.js');
const { newMember } = await tmod('progress.js');
const withUv = fs.existsSync(UV_PATH);
const G = await buildJohtoGame({ withUv });

// ec93a425's feature list (meet, before the window) and replay(1, []).hash of each trainer stage under it, teams [[s0], [s0, s1, s2], [s2, s1, s0, s1]]
// (the zone's starters, member k at level 8 + k), printed by ec93a425's own code (a git archive of it)
const EC93_FEAT = ['act', 'break', 'catch', 'charge', 'curve', 'fh', 'items3', 'mapx', 'meet', 'near', 'rescue', 'sup'];
const EC93_HASH = {
  'johto:cherrygrove': ['b52073c4','ac075549','639d90b1'], 'johto:route30': ['cbad7e75','162f508a','14228fca'], 'johto:route31': ['92d540d9','6e38e038','27627b65'],
  'johto:sprout2': ['9160ca9c','8f04584f','798da9f8'], 'johto:sprout3': ['61fc07eb','bc54855b','789c55e8'], 'johto:violet-gym': ['e71fddd7','57ff4032','cef3425c'],
  'kanto-uv:lab-rival': ['ed4987b1','8d7fdf85','ae69afd0'], 'kanto-uv:forest-east': ['69b5deb0','4744e130','e3a4381b'], 'kanto-uv:forest-north': ['c7366a1f','9852919f','e3f9d884'],
  'kanto-uv:pewter-liam': ['f7deef5c','90432fba','df0caa24'], 'kanto-uv:pewter-brock': ['6eee06a4','c4c614da','961736c1'], 'kanto-uv:route22-rival': ['4633e188','b1a57a44','0eb474d2'],
  'kanto-uv:route3-west': ['73e3fac8','135f5828','42982f8b'], 'kanto-uv:route3-east': ['5317006a','05fea148','c58377e3'], 'kanto-uv:mtmoon-1f': ['80ff4b61','8bb58d79','a9d37789'],
  'kanto-uv:mtmoon-b2f': ['e001eda4','bb2d2664','311a325a'], 'kanto-uv:cerulean-rival': ['888e4ff9','4c736c49','3fbc8024'], 'kanto-uv:nugget-bridge': ['420196cb','3bcb7a19','829a9832'],
  'kanto-uv:cerulean-gym': ['f42cfaa5','dfa44b11','506af04d'], 'kanto-uv:cerulean-misty': ['9c4870b4','698ca657','6415421c'], 'kanto:forest-doug': ['9e7b47f0','898ceb0b','393a0f33'],
  'kanto:forest-ed': ['5e1bcd18','08d99b77','4ad8af22'], 'kanto:pewter-jerry': ['f8e779c7','18a4f48d','b82d264f'], 'kanto:pewter-brock': ['dd315b34','97389aa5','3c1ea144'],
  'kanto:route3': ['193de6c7','54ce8498','be855437'], 'kanto:route4': ['47525077','617fad74','e9355e63'], 'kanto:cerulean-swimmers': ['08690657','ca65c241','f1a0c9ec'],
  'kanto:cerulean-misty': ['270b0653','adbaaf1b','477d51ca'],
};
// the stages fought on their own rect, and why (RULES.md)
const OWN = {
  'kanto-uv:forest-north': 'its two trainers stand 17 rows apart (rows 5..22): no smaller piece of the forest holding both keeps your walk to both of them inside it',
  'kanto:cerulean-misty': 'no window opens as close as the gym does: the pool\'s walkway (where you meet her party) and its island path meet only at the door row, 14 rows down',
};
const TWO_TURNS = { 'kanto:forest-doug': 'every cell around DOUG is ROM tall grass (2 a step)' };

c.ok(RULE_FEATURES.includes('win'), 'this build plays a new battle under the rule feature win');
c.eq(RULE_FEATURES.filter((f) => f !== 'win' && f !== 'rout' /* [blockers:rout], v1.0.5's track */ && f !== 'deploy5' /* [deploy5], a later track */), EC93_FEAT, 'without win, rout and deploy5 the list is ec93a425\'s');
c.eq(RULE_FEATURES.slice(), RULE_FEATURES.slice().sort(), 'the feature list stays sorted');
c.ok(WIN.w0 <= WIN.wMax && WIN.h0 <= WIN.hMax && WIN.w0 >= 15 && WIN.h0 >= 10, 'WIN: at least one picture (15 x 10 cells), at most ' + WIN.wMax + ' x ' + WIN.hMax + ': ' + J(WIN));
if (!withUv) console.log('NOTE: no Ultra Violet ROM at ' + UV_PATH + ': the Kanto zones are not checked');

const man = (W, a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
function stuckOf(sim) {
  const t = sim.terrain, p = sim.units.find((u) => u.side === 0), seen = new Set([p.cell]), q = [p.cell];
  while (q.length) { const x = q.shift(); for (const d of TR.DIRS) { const r = TR.stepTo(t, p, x, d); if (r && !seen.has(r.to)) { seen.add(r.to); q.push(r.to); } } }
  const near = (cl) => seen.has(cl) || TR.DIRS.some((d) => seen.has(TR.neighbor(t.w, t.h, cl, d)));
  const out = sim.units.filter((u) => u.side === 1 && u.alive && !near(u.cell)).map((u) => u.id);
  if (sim.objective && Number.isInteger(sim.objective.cell) && !seen.has(sim.objective.cell)) out.push('mark');
  return out;
}
function opening(s, feat) {
  const W = s.terrain.w, mine = s.units.filter((u) => u.side === 0 && u.alive), foes = s.units.filter((u) => u.side === 1 && u.alive);
  let mm = 1e9, turn = -1;
  for (const u of mine) {
    for (const f of foes) mm = Math.min(mm, man(W, u.cell, f.cell));
    const r = reach(s, u.id, 999), M = movOf(u, s);
    for (let x = 0; x < r.cost.length; x++) {
      if (r.cost[x] < 0 || s.units.some((o) => o.alive && o.cell === x && o.id !== u.id)) continue;
      let hit = false;
      for (let mi = 0; mi < u.moves.length && !hit; mi++) for (const f of foes) if (strikes(s, u.id, mi, x, f.cell)) { hit = true; break; }
      const t = r.cost[x] === 0 ? 1 : Math.ceil(r.cost[x] / M);
      if (hit && (turn < 0 || t < turn)) turn = t;
    }
  }
  return { man: mm, gap: gapOf(s.terrain, feat, mine.map((u) => u.cell), foes.map((u) => u.cell), 99), turn };
}

const rows = [];
for (const zid of G.order) {
  const R = G.regions[zid], st = R.story, sp = st.starters.map((x) => x.species);
  for (let i = 0; i < st.stages.length; i++) {
    const key = zid + ':' + st.stages[i].id, entry = st.stages[i].entry;
    const build = (team, feat) => R.stageGame(i, sp[0], team.map((x, k) => newMember(R.pack, x, 8 + k)), {}, false, feat);
    // 1. a battle saved before the feature: byte-identical to ec93a425
    if (EC93_HASH[key]) c.eq([[sp[0]], [sp[0], sp[1], sp[2]], [sp[2], sp[1], sp[0], sp[1]]].map((t) => build(t, EC93_FEAT).replay(1, [], EC93_FEAT).hash), EC93_HASH[key], key + ': without win (ec93a425\'s features) the opening hashes as ec93a425 built it');
    else c.ok(false, key + ': a trainer stage with no pinned ec93a425 hash (a new stage? pin it)');
    const TEAMS = [[sp[0], sp[1], sp[2], sp[0]], [sp[2], sp[0], sp[1], sp[1]], [sp[1]], [16, sp[1], sp[2], sp[0]]];
    const g0 = build(TEAMS[0], RULE_FEATURES), s0 = g0.replay(1, [], RULE_FEATURES).state, wn = g0.win;
    const gb = build(TEAMS[0], EC93_FEAT), sb = gb.replay(1, [], EC93_FEAT).state, Rb = gb.stage.rect;
    c.ok(wn && (wn.mode === 'cut' || wn.mode === 'own'), key + ': a window ' + (wn && wn.mode));
    c.ok(OWN[key] ? wn.mode === 'own' : wn.mode === 'cut', key + ': ' + (OWN[key] ? 'its own rect (' + OWN[key] + ')' : 'cut around its trainers'), J(wn));
    const Rw = g0.stage.rect, W = Rw.w, xyOf = (r, cl) => [r.x + (cl % r.w), r.y + ((cl / r.w) | 0)];
    const late = new Set((entry.reinforce || []).filter((w) => Number.isInteger(w.trainer)).map((w) => w.trainer));
    const romXY = gb.stage.trainerAnchors.map((cl) => xyOf(Rb, cl));
    if (wn.mode === 'cut') {
      // far apart: on an axis where the key cells (trainers at the start + the mark) need more than wMax / hMax with one cell around them, the
      // window is the smallest piece holding them with WIN.pad around them
      const kx = romXY.filter((_, k) => !late.has(k)).concat(sb.objective && Number.isInteger(sb.objective.cell) ? [xyOf(Rb, sb.objective.cell)] : []);
      const sx = Math.max(...kx.map((p) => p[0])) - Math.min(...kx.map((p) => p[0])) + 1, sy = Math.max(...kx.map((p) => p[1])) - Math.min(...kx.map((p) => p[1])) + 1;
      const farW = Math.min(Rb.w, sx + 2) > WIN.wMax, farH = Math.min(Rb.h, sy + 2) > WIN.hMax;
      const okW = farW ? Rw.w === Math.min(Rb.w, sx + 2 * WIN.pad) : Rw.w <= WIN.wMax && Rw.w >= Math.min(Rb.w, WIN.w0);
      const okH = farH ? Rw.h === Math.min(Rb.h, sy + 2 * WIN.pad) : Rw.h <= WIN.hMax && Rw.h >= Math.min(Rb.h, WIN.h0);
      c.ok(okW && okH, key + ': window ' + Rw.w + ' x ' + Rw.h + (farW || farH ? ' (trainers far apart: ' + sx + ' x ' + sy + ' with ' + WIN.pad + ' around them on the far axis)' : ' within ' + WIN.w0 + 'x' + WIN.h0 + '..' + WIN.wMax + 'x' + WIN.hMax + ' (or the rect)'));
      c.ok(Rw.x >= Rb.x && Rw.y >= Rb.y && Rw.x + Rw.w <= Rb.x + Rb.w && Rw.y + Rw.h <= Rb.y + Rb.h && (Rw.w < Rb.w || Rw.h < Rb.h), key + ': the window is a smaller piece of the stage\'s ROM rect', J([Rw, Rb]));
      romXY.forEach((xy, k) => {
        if (late.has(k)) return;
        c.ok(xy[0] >= Rw.x && xy[1] >= Rw.y && xy[0] < Rw.x + Rw.w && xy[1] < Rw.y + Rw.h, key + ': trainer ' + k + '\'s ROM cell ' + J(xy) + ' is in the window');
        c.eq(xyOf(Rw, g0.stage.trainerAnchors[k]), xy, key + ': trainer ' + k + ' stays on its ROM cell');
      });
      if (s0.objective && Number.isInteger(s0.objective.cell)) c.eq(xyOf(Rw, s0.objective.cell), xyOf(Rb, sb.objective.cell), key + ': the mark is the same ROM cell');
      // the window's cells are the ROM's, as they are
      let same = true;
      for (let y = 0; y < Rw.h; y++) for (let x = 0; x < Rw.w; x++) { const a = y * Rw.w + x, b = (Rw.y - Rb.y + y) * Rb.w + (Rw.x - Rb.x + x); if (g0.stage.raw.b[a] !== gb.stage.raw.b[b] || g0.stage.raw.c[a] !== gb.stage.raw.c[b] || g0.stage.raw.e[a] !== gb.stage.raw.e[b]) same = false; }
      c.ok(same, key + ': every window cell is the ROM\'s (behaviour, collision, height)');
    } else c.eq(Rw, Rb, key + ': its own rect');
    // 2. inside, standable, reachable, deterministic, meet's band
    c.ok(s0.units.every((u) => u.cell >= 0 && u.cell < W * Rw.h && TR.canStand(s0.terrain, u, u.cell)), key + ': every unit starts inside the window on a cell it can stand on');
    c.eq(g0.replay(77, [], RULE_FEATURES).state.units.map((u) => u.cell), s0.units.map((u) => u.cell), key + ': the opening does not depend on the battle seed');
    c.eq(build(TEAMS[0], RULE_FEATURES).replay(1, [], RULE_FEATURES).hash, hash(s0), key + ': built twice, the same state');
    const sbA = stuckOf(sb);
    c.ok(stuckOf(s0).every((x) => sbA.includes(x)), key + ': every foe (and the mark) that could be met on foot before still can be', J([stuckOf(s0), sbA]));
    for (let ti = 1; ti < TEAMS.length; ti++) {
      const s = build(TEAMS[ti], RULE_FEATURES).replay(1, [], RULE_FEATURES).state;
      if (TEAMS[ti].length === 4) c.eq(s.units.map((u) => u.cell), s0.units.map((u) => u.cell), key + ': team ' + ti + ': the same cells (who is deployed does not move them)');
      const sbt = stuckOf(build(TEAMS[ti], EC93_FEAT).replay(1, [], EC93_FEAT).state);
      c.ok(stuckOf(s).every((x) => sbt.includes(x)), key + ": team " + ti + ": reachable as before", J([stuckOf(s), sbt, s.units.map((u) => [u.id, u.cell, u.species])]));
    }
    const o = opening(s0, RULE_FEATURES), ob = opening(sb, EC93_FEAT);
    c.ok(o.man >= MEET.man, key + ': no unit of yours within ' + (MEET.man - 1) + ' of a foe (' + o.man + ')');
    c.ok(TWO_TURNS[key] ? o.gap > MEET.max && o.gap <= 8 : o.gap >= MEET.min && o.gap <= MEET.max, key + ': GAP ' + o.gap + ' in meet\'s band' + (TWO_TURNS[key] ? ' (' + TWO_TURNS[key] + ')' : ''));
    c.ok(o.turn >= 1 && o.turn <= 2, key + ': first strike on turn ' + o.turn);
    const cellsXY = (side) => s0.units.filter((u) => u.side === side).sort((a, b) => a.slot - b.slot).map((u) => xyOf(Rw, u.cell));
    rows.push({ key, mode: wn.mode, rom: romXY.filter((_, k) => !late.has(k)), win: [Rw.x, Rw.y, Rw.w, Rw.h], rect: [Rb.x, Rb.y, Rb.w, Rb.h], you: cellsXY(0), foe: cellsXY(1), o, ob });
  }
}

// 3. a battle begun before the feature and saved mid-way resumes under its own features, byte-identical, on its old field (Johto Cherrygrove: the first rival)
{
  const idx = G.story.stages.findIndex((s) => s.id === 'cherrygrove'), node = G.region.nodes[G.C.nodeOfStage(idx)].id;
  const roster = [152, 155, 158].map((x) => ({ ...newMember(G.kit.pack, x, 9), held: 0 }));
  const old = G.stageGame(idx, 152, roster, {}, false, EC93_FEAT), T = old.tactics, p = makePlayer(old);
  let m = T.begin(5);
  for (let i = 0; i < 200000 && !m.sim.over && !(m.log.length >= 4 && m.sim.phase === 0 && m.scene === 'map' && !T.busy(m)); i++) { const k = p.next(m); m = (k === 'tick' || k === null ? T.tick(m) : T.press(m, k)).model; }
  c.ok(m.log.length >= 4 && !m.sim.over, 'cherrygrove: a battle under ec93a425\'s features mid-way (' + m.log.length + ' commands)');
  c.eq([m.sim.terrain.w, m.sim.terrain.h], [old.stage.rect.w, old.stage.rect.h], 'cherrygrove: ... on the stage\'s own rect (' + old.stage.rect.w + ' x ' + old.stage.rect.h + ')');
  const run = { starter: 152, roster, cleared: idx, at: node, bag: {} };
  const battle = { kind: 'story', stage: idx, node, deploy: [0, 1, 2], roster, seed: 5, bag: {}, commands: T.commands(m), genre: T.genreSave(m) };
  c.eq(battle.genre.ft, EC93_FEAT, 'cherrygrove: its save carries ec93a425\'s features (no win)');
  let cc = G.C.init({ seed: 1, saved: { run, battle, at: 0 } });
  const r = G.press(cc, 'a'); cc = r.model;
  c.ok(cc.scene === 'battle' && !r.effects.some((e) => e.type === 'badSave' || e.type === 'battleDropped'), 'cherrygrove: CONTINUE resumes it', J(r.effects.map((e) => e.type)));
  c.eq(hash(cc.inner.sim), hash(m.sim), 'cherrygrove: ... byte-identical to the battle as it was saved');
  const fresh = G.stageGame(idx, 152, roster, {}, false, RULE_FEATURES);
  c.ok(fresh.win && fresh.win.mode === 'cut' && fresh.stage.rect.w * fresh.stage.rect.h < old.stage.rect.w * old.stage.rect.h, 'cherrygrove: a new battle is fought on the window ' + J(fresh.stage.rect));
}

const pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
const xy = (a) => a.map((p) => p.join(',')).join(' ');
console.log('\nthe ground of every trainer stage (map cells x,y; window/rect = x,y,w,h), team = the zone\'s starters (4 deployed), seed 1');
console.log(pad('stage', 25) + pad('mode', 5) + pad('trainer ROM', 22) + pad('window', 14) + pad('rect', 14) + pad('your cells', 26) + pad('foe cells', 44) + ' man GAP turn | before: man GAP turn');
for (const x of rows) console.log(pad(x.key, 25) + pad(x.mode, 5) + pad(xy(x.rom), 22) + pad(x.win.join(','), 14) + pad(x.rect.join(','), 14) + pad(xy(x.you), 26) + pad(xy(x.foe), 44) + lp(x.o.man, 4) + lp(x.o.gap, 4) + lp(x.o.turn, 5) + ' |' + lp(x.ob.man, 12) + lp(x.ob.gap, 4) + lp(x.ob.turn, 5));
c.finish();
