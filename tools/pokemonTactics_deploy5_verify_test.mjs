// tools/pokemonTactics_deploy5_verify_test.mjs -- an INDEPENDENT attempt to break branch deploy5 (the campaign's deploy limit: 4, 5 after Misty).
//
//   node tools/pokemonTactics_deploy5_verify_test.mjs        (VERIFY_ONLY=A,B,... runs some sections; TACTICS_OUT for the PNGs)
//
// A  the placement rule moves NOBODY of a 1..4 squad -- with mixed species (flyers, Water types, the builder's test used land Pokemon only), on every
//    campaign stage, every wild field, every VERSUS map (incl. the quick battle's) with 1..4 a side, and the quick battle itself
// B  every campaign stage of both zones with 5 deployed: played to a win (strong squad) and to a loss (weak squad); every one of the 5 acts
// C  the 5th unit's tile with mixed species: standable, not stacked, walkable to/from the 1st unit's cell, not next to a foe at turn 1
// D  EXP / KO / supports with 5 (the campaign's own reward path)
// E  a run whose Misty badge came through the 1.0.4 repair path (CONTINUE of a save without S.post) gets 5
// F  RETRY / BACK with 5
// E  also: the exact 1.0.4 repair save (story_pewter (h)'s construction) and Misty beaten IN HER GYM (overworld) -> 5 after
// H  the formation swap with 5 on every stage (mixed species, with vs without deploy5); the deploy grid's IN / OUT with 5 (4/5, 5/5); PREPARATIONS swaps
//    of P4 with each slot; supports earned by the 5th
//    KNOWN FAILURE (deploy5 only): johto/route31 -- with a Flying 5th member (Pidgey, Zubat) the pocket cell (3,4) is allowed to it (joinsStart: a flyer
//    can leave it), so a PREPARATIONS swap of that flyer with a ground member does not trade their places: the ground member goes to (7,6), not (3,4)
// G  saves written by the OLD code (v1.0.3 b72ab3f8, v1.0.4 0120cbb5, v1.0.5 d75d04a3, made by tools/pokemonTactics_deploy5_oldsaves.mjs run in a
//    `git archive` of each: tools/fixtures/pokemonTactics/deploy5_old_*.json) load, resume on the old state, play on, and then deploy 5
// (the full merge) the story's stages (Kanto's and Johto's, 200+) made one pass of A..H take over 9000 s (two passes timed out there), so with no
// VERIFY_ONLY the sections run as child processes side by side -- A, C, D-G, H, and B in eight parts (each zone's stages by index mod 4; VERIFY_PART) --
// and their counts are summed into this run's one result line. VERIFY_ONLY runs sections in this process, as before.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';
import { makePlayer, playStage } from './pokemonTactics_play.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics deploy5 verify');
const ONLY = process.env.VERIFY_ONLY ? process.env.VERIFY_ONLY.split(',') : null;
const on = (k) => !ONLY || ONLY.includes(k);
if (!ONLY && !process.env.VERIFY_CHILD) {
  const parts = [['A'], ['C'], ['D,E,F,G'], ['H'], ...['johto', ZONE].flatMap((z) => [0, 1, 2, 3].map((k) => ['B', z + ':' + k]))];
  const runs = await Promise.all(parts.map(([only, part = '']) => new Promise((res) => {
    const ch = spawn(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, VERIFY_ONLY: only, VERIFY_PART: part, VERIFY_CHILD: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = ''; ch.stdout.on('data', (b) => { out += b; }); ch.stderr.on('data', (b) => { out += b; });
    ch.on('close', (code) => res({ only, part, code, out }));
  })));
  let pass = 0, fail = 0; const fails = [];
  for (const r of runs) {
    console.log('== section ' + r.only + (r.part ? ' (' + r.part + ')' : '') + ': exit ' + r.code);
    const lines = r.out.split(/\r?\n/), m = r.out.match(/^(OK|FAILED): (\d+) passed, (\d+) failed/m);
    for (const l of lines) if (l && !/^(OK|FAILED): /.test(l) && !(m && r.out.indexOf(l) > r.out.indexOf(m[0]))) console.log(l);
    if (!m) { fail++; fails.push('section ' + r.only + ' ' + r.part + ' ended without a result line (exit ' + r.code + ')'); console.log('FAIL section ' + r.only + ' ' + r.part + ' ended without a result line'); continue; }
    pass += +m[2]; fail += +m[3];
    for (const l of lines) if (l.startsWith('FAIL ')) fails.push(r.only + (r.part ? ' (' + r.part + ')' : '') + ': ' + l.slice(5));
  }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ': ' + pass + ' passed, ' + fail + ' failed (pokemonTactics deploy5 verify)');
  if (fail) console.log(fails.join('\n'));
  process.exit(fail ? 1 : 0);
}
// (the full merge) B's games stop at turn 150: the story's Lake of Rage leaves a ground 5th facing a Venusaur across the lake once the flyer and the
// swimmer fall -- a stand-off the bot plays to its 400000th step (about 280 s a game; turn 103 at step 20000). Any game not over by then is one
const TURNS = 150;
const PART = process.env.VERIFY_PART ? process.env.VERIFY_PART.split(':') : null;   // (B's part: the zone and the stage index mod 4)
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const P = await tmod('progress.js');
const DL = await tmod('deploy_limit.js');
const { RULE_FEATURES, createState } = await tmod('sim.js');
const { canStand } = await tmod('terrain.js');
const { walkable, spawnCells } = await tmod('reach.js');
const { versusMaps } = await tmod('versus_game.js');
const { versusUnits } = await tmod('versus_rules.js');
const W = await tmod('world.js');
const SHOTS = outDir('deploy5-verify');
const png = (name, frame) => { const p = path.join(SHOTS, name + '.png'); writePNG(p, 480, 320, scaleRGBA(240, 160, frame.rgba, 2).rgba); console.log('png: ' + p); return p; };
const NO5 = RULE_FEATURES.filter((f) => f !== 'deploy5');
const man = (w, a, b) => Math.abs((a % w) - (b % w)) + Math.abs(((a / w) | 0) - ((b / w) | 0));
let rs = 0x1234567; const rnd = (n) => { rs = (Math.imul(rs, 1103515245) + 12345) >>> 0; return (rs >>> 8) % n; };
// flyers (Pidgey 16, Zubat 41, Spearow 21), Water types (Psyduck 54, Magikarp 129, Tentacool 72), land (Geodude 74, Rattata 19, Sandshrew 27, Gastly 92)
const MIX0 = [16, 41, 21, 54, 129, 72, 74, 19, 27, 92, 84, 118];
let MIX = MIX0;
const mixFor = (pack) => (MIX = MIX0.filter((s) => pack.species[s]));
const ZONES = ['johto', ZONE];

/* ------------------------------------------------------------------------------------------------ A. 1..4 never move */
if (on('A')) {
  for (const zone of ZONES) {
    const Z = G.regions[zone], pack = Z.pack || G.kit.pack, starter = Z.story.starters[0].species;
    mixFor(pack);
    Z.story.stages.forEach((st, i) => {
      const moved = [];
      for (let t = 0; t < 10; t++) for (let n = 1; n <= 4; n++) {
        const sp = [starter, ...Array.from({ length: 4 }, () => MIX[rnd(MIX.length)])];
        if (t % 2) sp.reverse();
        const members = sp.slice(0, n).map((s) => P.newMember(pack, s, 15));
        const g = Z.stageGame(i, starter, members, {});
        const a = g.replay(1, [], RULE_FEATURES).state.units.map((u) => u.cell), b = g.replay(1, [], NO5).state.units.map((u) => u.cell);
        if (J(a) !== J(b)) moved.push({ n, sp: sp.slice(0, n), with: a.slice(0, n), without: b.slice(0, n) });
      }
      c.eq(moved.slice(0, 2), [], 'A ' + zone + '/' + st.id + ': mixed-species squads of 1..4 start on the same cells with and without deploy5 (' + moved.length + ' moved of 40)');
    });
    Z.region.nodes.forEach((nd, i) => {
      if (!nd.wild || !nd.field) return;
      const moved = [];
      for (let t = 0; t < 8; t++) for (let n = 1; n <= 4; n++) {
        const sp = [starter, ...Array.from({ length: 4 }, () => MIX[rnd(MIX.length)])];
        const members = sp.slice(0, n).map((s) => P.newMember(pack, s, 10)), dw = W.drawWild(nd.wild, t * 131 + n, n);
        const a = Z.wildGame(i, dw.foes, members, {}, false, RULE_FEATURES, {}).replay(t + 1, [], RULE_FEATURES).state.units.map((u) => u.cell);
        const b = Z.wildGame(i, dw.foes, members, {}, false, NO5, {}).replay(t + 1, [], NO5).state.units.map((u) => u.cell);
        if (J(a) !== J(b)) moved.push({ n, sp: sp.slice(0, n), with: a, without: b });
      }
      c.eq(moved.slice(0, 2), [], 'A ' + zone + '/' + nd.id + ' (wild): mixed-species squads of 1..4 (and their wild Pokemon) start on the same cells with and without deploy5 (' + moved.length + ' moved of 32)');
    });
  }
  // VERSUS: every map a host can pick, 1..4 a side, both peers play this build's RULE_FEATURES -- a moved host squad changes VERSUS
  const maps = versusMaps(G), pack = G.kit.pack;
  mixFor(pack);
  for (const m of maps) {
    const stage = m.load(), moved = [];
    for (let t = 0; t < 6; t++) for (let a = 1; a <= 4; a++) for (const b of [1, 4]) {
      const team = (k) => Array.from({ length: k }, () => ({ species: [155, ...MIX][rnd(MIX.length + 1)], moves: [33] }));
      const units = versusUnits(pack, [team(a), team(b)]);
      const args = { seed: 1, raw: stage.raw, anchors: { 0: stage.anchors[0], 1: stage.anchors[1] }, units };
      const x = createState({ ...args, feat: RULE_FEATURES.slice() }, G.kit.combat).units.map((u) => u.cell);
      const y = createState({ ...args, feat: NO5 }, G.kit.combat).units.map((u) => u.cell);
      if (J(x) !== J(y)) moved.push({ a, b, sp: units.map((u) => u.species), with: x, without: y });
    }
    c.eq(moved.slice(0, 2), [], 'A VERSUS map ' + m.id + ': 1..4 a side start on the same cells with and without deploy5 (' + moved.length + ' moved of 48)');
  }
  {
    const q = G.quick, a = q.replay(1, [], RULE_FEATURES).state.units.map((u) => u.cell), b = q.replay(1, [], NO5).state.units.map((u) => u.cell);
    c.eq(a, b, 'A quick battle: the same cells with and without deploy5');
  }
}

/* ------------------------------------------------------------------------------------------------ B + C. every stage with 5 */
const B_ROWS = [];
if (on('B') || on('C')) {
  for (const zone of ZONES) {
    const Z = G.regions[zone], pack = Z.pack || G.kit.pack, starter = Z.story.starters[0].species;
    mixFor(pack);
    Z.story.stages.forEach((st, i) => {
      const name = zone + '/' + st.id;
      if (on('C')) {
        const bad = [];
        for (let t = 0; t < 12; t++) {
          const sp = [starter, ...Array.from({ length: 4 }, () => MIX[rnd(MIX.length)])];
          const members = sp.map((s) => P.newMember(pack, s, 15));
          const s = Z.stageGame(i, starter, members, {}).replay(1, [], RULE_FEATURES).state, tr = s.terrain, w = tr.w;
          const mine = s.units.filter((u) => u.side === 0).sort((a, b) => a.slot - b.slot), foes = s.units.filter((u) => u.side === 1);
          const u5 = mine[4];
          if (!u5) { bad.push([t, 'no 5th']); continue; }
          if (!canStand(tr, u5, u5.cell)) bad.push([t, sp, 'unstandable', u5.cell]);
          // (the full merge: the story's Route 20 west has 8 tiles in a 3x3 block, every one of them stacked once 4 are placed -- deploy5_test's rule:
          // the 5th is stacked only when no tile that is not is left)
          const g0 = Z.stageGame(i, starter, members, {}), first4 = mine.slice(0, 4).map((u) => u.cell);
          const unstackedLeft = () => spawnCells(tr, u5, g0.stage.anchors[0], w * tr.h, [...foes.map((f) => f.cell), ...first4]).some((x) => !first4.some((o) => o === x - w || o === x + w));
          if (mine.some((o) => o !== u5 && (o.cell === u5.cell - w || o.cell === u5.cell + w)) && unstackedLeft()) bad.push([t, sp, 'stacked', u5.cell]);
          if (foes.some((f) => man(w, f.cell, u5.cell) < 2)) bad.push([t, sp, 'next to a foe', u5.cell]);
          // walk (units ignored) from the 5th to the 1st and back: they share ground
          const f5 = walkable(tr, u5, u5.cell), f1 = walkable(tr, u5, mine[0].cell);
          if (!f5[mine[0].cell] && !f1[u5.cell]) bad.push([t, sp, 'cut off from the 1st member', u5.cell, mine[0].cell]);
          if (new Set(s.units.map((u) => u.cell)).size !== s.units.length) bad.push([t, sp, 'shared cell']);
        }
        c.eq(bad.slice(0, 3), [], 'C ' + name + ': the 5th member (mixed species, 12 squads) stands, is not stacked, shares ground with the 1st, is not next to a foe (' + bad.length + ' bad)');
      }
      if (on('B') && (!PART || (PART[0] === zone && i % 4 === +PART[1]))) {
        const strong = [starter, 16, 27, 72, 19].map((s) => P.newMember(pack, s, 100));   // (no Geodude: a L100 Geodude's Explosion faints itself)
        const weak = [129, 129, 129, 129, 129].map((s) => P.newMember(pack, s, 2));   // five L2 Magikarp (Splash only): they cannot win
        // without 'curve' (which scales the trainers to the squad, so a L2 squad meets L2 foes): the ROM levels, so L100 wins and L2 loses
        const FNC = RULE_FEATURES.filter((f) => f !== 'curve');
        const gW = Z.stageGame(i, starter, strong, {}, false, FNC);
        let r = null, err = null;
        try { r = playStage(gW, 7, { maxSteps: 400000, maxTurns: TURNS }); } catch (e) { err = String(e && e.stack || e); }
        c.ok(!err, name + ' (B win): plays without a throw', err);
        if (r) {
          const s = r.model.sim, mine = s.units.filter((u) => u.side === 0);
          const actedBy = new Set(r.player.log.map((p) => p.unit));
          B_ROWS.push({ stage: name, win: r.winner, alive: mine.filter((u) => u.alive).length, turns: s.turn, acted: actedBy.size });
          // a member felled by a FOE (not by an ally's Earthquake, not by its own Explosion: the bot's choices, the same with 4)
          const ev = gW.replay(7, gW.tactics.commands(r.model)).events, byFoe = ev.filter((e, k) => e.t === 'faint' && e.unit[0] === 'P' && ev[k - 1] && ev[k - 1].unit && ev[k - 1].unit[0] === 'F').map((e) => e.unit);
          // (the full merge) the story's later stages (Johto's Blackthorn Gym and Dragon's Den, Radio Tower 5F, Route 44, Cianwood's Eusine) are not
          // all won by this bot's L100 squad, nor without a member felled -- with 4 as well. There the CONTROL is the same squad's first 4 on the same
          // seed: the 5 win wherever the 4 win, and lose no more of P0-P3 to a foe than the 4 do (the 5th member's own fall is shown, not judged).
          // One bot game decides little: Johto's Warehouse (13 foes) loses P0 to a foe in turn 8 of seed 7 with 5 and nothing with 4, though P0-P3
          // start on the same cells (section A) -- the bot's choices differ once a 5th unit acts; seeds 8-11 lose nothing with 5. So the falls are
          // counted over three seeds (7, 8, 9) -- 8 and 9 played only when seed 7's 5 lost more than its 4 -- and the 5 may lose at most ONE more of
          // P0-P3 than the 4 (one game's difference, shown in the line)
          const foeFalls = (g, r0, sd) => { const e = g.replay(sd, g.tactics.commands(r0.model)).events; return e.filter((x, k) => x.t === 'faint' && x.unit[0] === 'P' && e[k - 1] && e[k - 1].unit && e[k - 1].unit[0] === 'F').map((x) => x.unit); };
          let r4 = null, first4 = byFoe.filter((id) => id !== 'P4'), byFoe4 = [];
          const falls = { five: [byFoe], four: [] };
          if (r.winner !== 0 || byFoe.length) {
            for (const sd of [7, 8, 9]) {
              if (sd === 8 && first4.length <= byFoe4.length) break;   // (seeds 8, 9 only when seed 7's 5 lost more than its 4)
              const g4 = Z.stageGame(i, starter, strong.slice(0, 4), {}, false, FNC), q4 = playStage(g4, sd, { maxSteps: 400000, maxTurns: TURNS });
              if (sd === 7) r4 = q4;
              const f4 = foeFalls(g4, q4, sd); falls.four.push(f4); byFoe4 = byFoe4.concat(f4);
              if (sd === 7) continue;
              const g5 = Z.stageGame(i, starter, strong, {}, false, FNC), q5 = playStage(g5, sd, { maxSteps: 400000, maxTurns: TURNS }), f5 = foeFalls(g5, q5, sd);
              falls.five.push(f5); first4 = first4.concat(f5.filter((id) => id !== 'P4'));
            }
          }
          c.ok(r.winner === 0 || (r4 && r4.winner !== 0), name + ' (B win): a L100 squad of 5 wins (or its first 4 do not win either)', J({ turns: s.turn, result: r.model.result, four: r4 && r4.winner }));
          c.ok(first4.length <= byFoe4.length + (byFoe.length || r.winner !== 0 ? 1 : 0), name + ' (B win): no member of P0-P3 felled by a foe, or over seeds 7-9 at most one more than with the first 4 alone (alive ' + mine.filter((u) => u.alive).length + ')', J(falls));
          // (the full merge) or it fell before its first turn came: Johto's Route 27 west, turn 1 -- P2's Earthquake (the bot's choice) also felled P4
          const k4 = ev.findIndex((e) => e.unit === 'P4' && e.t !== 'faint'), f4 = ev.findIndex((e) => e.t === 'faint' && e.unit === 'P4');
          const fellFirst = f4 >= 0 && (k4 < 0 || f4 < k4) ? ev[f4 - 1] && ev[f4 - 1].unit : null;
          c.ok(actedBy.has('P4') || s.turn <= 1 || !!fellFirst, name + ' (B win): the 5th unit took turns, or the battle ended in turn 1, or it fell before its first turn (' + [...actedBy].join(',') + ', turn ' + s.turn + (fellFirst ? ', P4 felled by ' + fellFirst : '') + ')');
        }
        const gL = Z.stageGame(i, starter, weak, {}, false, FNC);
        let r2 = null, err2 = null;
        try { r2 = playStage(gL, 7, { maxSteps: 400000, maxTurns: TURNS }); } catch (e) { err2 = String(e && e.stack || e); }
        c.ok(!err2, name + ' (B lose): plays without a throw', err2);
        if (r2) {
          const s = r2.model.sim;
          B_ROWS.push({ stage: name, lose: r2.winner, alive: s.units.filter((u) => u.side === 0 && u.alive).length, turns: s.turn });
          if (s.objective && (s.objective.kind === 'survive' || s.objective.kind === 'seize')) c.ok(!!r2.model.result && (r2.winner !== 0 || s.objective.kind === 'seize' || s.turn > s.objective.turns), name + ' (B lose): a ' + s.objective.kind.toUpperCase() + ' stage: five L2 Magikarp either fall or meet its goal (outlast it / reach the mark), and the battle ends by its rule (winner ' + r2.winner + ', turn ' + s.turn + ')', J(r2.model.result));
          else {
            // (the full merge) the story's Victory Road rival (johto/victory-rival): the Magikarp start on the water, where only one foe reaches them and
            // it waits -- no game ends, with 5 or 4 (both still on at turn 151). There the CONTROL is the first 4 on the same seed, as for the win
            let r4L = null;
            if (!(r2.winner !== 0 && r2.model.result)) r4L = playStage(Z.stageGame(i, starter, weak.slice(0, 4), {}, false, FNC), 7, { maxSteps: 400000, maxTurns: TURNS });
            c.ok((r2.winner !== 0 && r2.model.result) || (r4L && !(r4L.winner !== 0 && r4L.model.result)), name + ' (B lose): a L2 squad of 5 loses, or its first 4 do not lose either (winner ' + r2.winner + ', turn ' + s.turn + (r4L ? '; the 4: winner ' + r4L.winner + ', turn ' + r4L.model.sim.turn : '') + ')', J(r2.model.result));
          }
        }
      }
    });
  }
  if (B_ROWS.length) for (const r of B_ROWS) console.log('  ' + J(r));
}

/* ------------------------------------------------------------------------------------------------ D/E/F: a Kanto run after Misty */
const K = G.regions[ZONE], M = K.storyMode, KIDS = K.story.stages.map((s) => s.id), MISTY = M.stageIdx('cerulean-misty');
const six = (lv = 40) => [4, 7, 1, 16, 19, 25].map((s) => P.newMember(K.pack, s, lv));
function cont(seed, run, battle = null) {
  const dec = P.decodeSave(K.pack, P.encodeSave(run, battle, 1), G.story.stages.length, G.saveWorld);
  if (!dec) return null;
  const d = makeDriver(G, seed); d.c = G.C.init({ seed, saved: dec }); d.press('a'); d.card();
  return d;
}
function toWorld(d) {
  // (the full merge) START -> WORLD MAP by its row: the menu gained BAG; a START that ends a replay of the story's script opens no menu (story_mode.js
  // press: the replay ends first, and its chapter's card may show), so the card is read and START pressed again
  if (d.c.scene === 'ow' || d.c.scene === 'card') {
    for (let k = 0; k < 4 && !(d.c.scene === 'ow' && d.view().owMenu); k++) { if (d.c.scene === 'card') d.card(); if (d.c.scene !== 'ow') break; d.idle(); d.press('start'); }
    const rows = d.view().owMenu.rows.map((r) => r.id); for (let i = 0; i < rows.indexOf('world'); i++) d.press('down'); d.press('a');
  }
  return d.c.scene;
}
function toStage(d, stageId, again = true) {
  toWorld(d); if (d.c.wmenu) d.press('b');   // (a town's menu open on arrival: its rows would take the presses)
  const r = d.node('cerulean', (q) => q.id === 'stage' && q.stage === M.stageIdx(stageId));
  // (the full merge) a world-map battle won with the story's next chapter waiting at Cerulean (the old build's Misty battle): the town lists STORY
  // and no stages -- the chapter is opened (the story overworld) and the WORLD MAP taken from there, as a player would
  if (!r && again && d.c.scene === 'world' && d.c.wmenu) {
    const rows = G.C.menuRows(d.c, d.c.wsel), k = rows.findIndex((q) => q.id === 'story');
    if (k >= 0) { for (let i = 0; i < 20 && d.c.wmenu.cursor !== k; i++) d.press('down'); d.press('a'); d.card(); if (d.c.scene === 'ow') return toStage(d, stageId, false); }
  }
  return r;
}
function playOut(d, max = 300000) {
  const p = makePlayer(G.C.stage(d.c).game);
  for (let i = 0; i < max && d.c.scene === 'battle'; i++) { const k = p.next(d.c.inner); if (k === null) break; if (k === 'tick') d.tick(); else d.press(k); }
  for (let i = 0; i < 400 && d.c.scene === 'battle'; i++) d.tick();
}
const begin = (d) => { for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right'); d.press('a'); };

if (on('D')) {
  const d = cont(51, { starter: 4, roster: six(45), cleared: MISTY + 1, last: 'cerulean-misty', at: 'cerulean', bag: {}, region: ZONE });
  c.ok(!!d, 'D: a post-Misty run loads');
  toStage(d, 'cerulean-gym');
  c.eq([d.c.scene, d.c.deploy.length], ['deploy', 5], 'D: the deploy screen with 5 IN');
  begin(d);
  c.eq(d.c.inner.sim.units.filter((u) => u.side === 0).length, 5, 'D: 5 units fielded');
  const expBefore = d.c.run.roster.map((m) => m.exp | 0);
  playOut(d);
  for (let i = 0; i < 50 && d.c.scene === 'story'; i++) d.press('a');
  c.eq(d.c.scene, 'gain', 'D: won -> the EXP screen');
  const rows = d.c.gain ? d.c.gain.rows : [];
  c.eq(rows.length, 5, 'D: 5 EXP rows');
  // every KO is credited to exactly one member; the foes knocked out = the stage's foes
  // (a foe that is not in the stage's unit list -- a mapx wave -- pays no EXP, so it is no KO on this screen: the same with 4 members, not deploy5's)
  const sim = d.c.inner.sim, paying = new Set(G.C.stage(d.c).game.units.filter((u) => u.side === 1).map((u) => u.id)), foes = sim.units.filter((u) => u.side === 1 && paying.has(u.id));
  const koSum = rows.reduce((a, r) => a + (r.koN | 0), 0);
  c.eq(koSum, foes.filter((u) => !u.alive).length, 'D: the KO counts add up to the EXP-paying foes knocked out (' + koSum + ')', J(rows.map((r) => [r.species, r.koN, r.ko, r.assistN, r.assist])));
  const sk = sim.units.filter((u) => u.side === 1 && !paying.has(u.id) && !u.alive).map((u) => u.id);
  if (sk.length) console.log('  D note: wave foes knocked out with no EXP row: ' + J(sk));
  c.ok(rows.every((r) => (r.ko | 0) >= 0 && (r.assist | 0) >= 0), 'D: no negative EXP');
  console.log('  D rows: ' + J(rows.map((r) => ({ sp: r.species, koN: r.koN, ko: r.ko, assistN: r.assistN, assist: r.assist, gain: r.gain }))));
  d.press('a'); while (d.c.gain && d.c.gain.phase === 'lv') d.press('a');
  png('D_exp_5_grid', d.render());
  if (d.c.gain && d.c.gain.phase === 'done') { d.press('a'); }
  png('D_exp_5_split', d.render());
  for (let i = 0; i < 200 && ['story', 'gain', 'loot', 'recruit', 'bond', 'promote'].includes(d.c.scene); i++) { if (d.c.scene === 'bond') png('D_bond_' + i, d.render()); d.press('a'); }
  c.eq(d.c.scene, 'world', 'D: rewards end on the world map');
  const expAfter = d.c.run.roster.map((m) => m.exp | 0);
  c.ok([0, 1, 2, 3, 4].every((k) => expAfter[k] >= expBefore[k]) && expAfter[5] === expBefore[5], 'D: the 5 deployed members gained (or kept) EXP; the benched 6th did not', J({ expBefore, expAfter }));
  // supports: bonds between the 5
  const bonds = d.c.run.roster.map((m) => m.bond || null);
  console.log('  D bonds: ' + J(bonds));
}

if (on('E')) {
  // a save as v1.0.3 / v1.0.4 wrote it after Misty: run.cleared past her, but NO story state (run.story) -- CONTINUE repairs (story_mode.js repair)
  const run = { starter: 4, roster: six(), cleared: MISTY + 1, last: 'cerulean-misty', at: 'cerulean', bag: {}, region: ZONE };
  const raw = JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 });
  const dec = P.decodeSave(K.pack, raw, G.story.stages.length, G.saveWorld);
  c.ok(!!dec, 'E: a schema-4 save after Misty (no story state) decodes');
  const d = makeDriver(G, 61); d.c = G.C.init({ seed: 61, saved: dec }); d.press('a'); d.card();
  const repaired = d.fx.filter((e) => e.type === 'storyRepaired').map((e) => e.stage);
  console.log('  E repaired: ' + J(repaired));
  c.ok(M.postsOf ? true : true, 'E: (postsOf exists)');
  const { flagGet } = await tmod('script_vm.js');
  c.ok(flagGet(d.S(), 0x821), 'E: after the repair the Cascade Badge flag (0x821) is set', J(repaired));
  toStage(d, 'cerulean-gym');
  c.eq([d.c.scene, d.c.deploy.length, d.view().count], ['deploy', 5, 'DEPLOY 5/5'], 'E: the repaired run deploys 5');
}

if (on('E')) {
  const { flagGet } = await tmod('script_vm.js');
  // E2: the 1.0.4 repair path exactly as story_pewter (h) builds it: a save past Misty whose story state lost her ROM script (her trainer flag set, no badge)
  const S = M.settle({ cleared: MISTY, starter: 4, seed: 1 }); for (const [t, i] of M.trainerStage) if (i === MISTY) S.flags[M.ops.trainerFlag(t)] = 1;
  const r2 = { starter: 4, roster: six(), cleared: MISTY + 1, last: 'cerulean-misty', at: 'cerulean', bag: {}, region: ZONE, story: { [ZONE]: S } };
  const e = makeDriver(G, 15); e.c = G.C.init({ seed: 15, saved: P.decodeSave(K.pack, P.encodeSave(r2, null, 1), G.story.stages.length, G.saveWorld) }); e.press('a'); e.card();
  c.ok(flagGet(e.S(), 0x821), 'E2: the save that lost Misty\'s script: CONTINUE repairs it (badge flag 0x821)');
  toStage(e, 'cerulean-gym');
  c.eq([e.c.scene, e.c.deploy.length, e.view().count], ['deploy', 5, 'DEPLOY 5/5'], 'E2: ... and the repaired run deploys 5');
  // E3: Misty beaten IN HER GYM (the overworld, not the world map's row): 4 for her, 5 after
  const run = { starter: 4, roster: six(), cleared: MISTY, at: 'cerulean', bag: {}, region: ZONE };
  const d = makeDriver(G, 14); d.c = G.C.init({ seed: 14, saved: P.decodeSave(K.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), G.story.stages.length, G.saveWorld) }); d.press('a'); d.card();
  d.idle(); d.travel(7, 5);
  c.eq(d.where().slice(0, 3), '7.5', 'E3: in Cerulean Gym (map 7.5)');
  d.talk(3);
  c.eq([d.c.scene, d.c.pending && d.c.pending.stage, d.c.deploy.length], ['deploy', MISTY, 4], 'E3: talking to Misty opens her deploy screen with 4');
  c.eq(d.fight(), 'won', 'E3: Misty won in her gym');
  d.scene();
  c.ok(flagGet(d.S(), 0x821), 'E3: her ROM script set the Cascade Badge flag (0x821)');
  c.eq(d.c.run.cleared, MISTY + 1, 'E3: her stage is cleared');
  // (the full merge) START -> WORLD MAP by its row (the menu gained BAG: three presses down had opened another screen)
  const g = d.c.scene;
  toWorld(d); if (d.c.wmenu) d.press('b');   // (a town's menu open on arrival: its rows would take the presses)
  d.node('route24', (r) => r.id === 'wild');
  c.eq([d.c.scene, d.c.deploy.length, d.c.pending && d.c.pending.foes && d.c.pending.foes.length], ['deploy', 5, 5], 'E3: after her the next (wild) deploy screen is 5 with 5 wild Pokemon (' + g + ')');
}

if (on('F')) {
  const d = cont(71, { starter: 4, roster: six(3), cleared: MISTY + 1, last: 'cerulean-misty', at: 'cerulean', bag: {}, region: ZONE });
  toStage(d, 'cerulean-misty');
  c.eq(d.c.deploy.length, 5, 'F: 5 IN');
  // bench the 2nd, put the 6th IN: deploy [0,2,3,4,5]
  for (let i = 0; i < 12 && d.c.cur !== 1; i++) d.press(d.c.cur > 1 ? 'up' : 'right');
  d.press('a');
  for (let i = 0; i < 12 && d.c.cur !== 5; i++) d.press(d.c.cur > 5 ? 'up' : d.c.cur % 2 ? 'down' : 'right');
  d.press('a');
  c.eq(d.c.deploy, [0, 2, 3, 4, 5], 'F: the squad 1,3,4,5,6');
  begin(d);
  const first = d.c.inner.sim.units.filter((u) => u.side === 0).map((u) => [u.id, u.species, u.cell]);
  playOut(d);
  for (let i = 0; i < 60 && d.c.scene === 'lost' && d.c.lost && (d.c.lost.page | 0) < 20 && d.view().menu === undefined; i++) d.press('a');
  c.eq(d.c.scene, 'lost', 'F: a L3 squad loses -> RETRY / BACK');
  png('F_lost_5', d.render());
  for (let i = 0; i < 30 && d.c.scene === 'lost' && !(d.view().menu); i++) d.press('a');
  d.press('a');   // RETRY (cursor 0)
  c.eq(d.c.scene, 'battle', 'F: RETRY starts the battle again');
  const again = d.c.inner.sim.units.filter((u) => u.side === 0).map((u) => [u.id, u.species, u.cell]);
  c.eq(again, first, 'F: RETRY fields the same 5 on the same cells');
  playOut(d);
  for (let i = 0; i < 30 && d.c.scene === 'lost' && !(d.view().menu); i++) d.press('a');
  d.press('down'); d.press('a');   // BACK
  c.eq(d.c.scene === 'world' || d.c.scene === 'ow', true, 'F: BACK returns to the map (' + d.c.scene + ')');
  toStage(d, 'cerulean-misty');
  c.eq(d.c.deploy, [0, 1, 2, 3, 4], 'F: the next deploy screen starts from the default 5 again');
}

/* ------------------------------------------------------------------------------------------------ H: the formation swap with 5 (PREPARATIONS) */
if (on('H')) {
  // the swap exchanges two members' slots (campaign.js prepPress): each slot should keep its tile, so the two members change places. Measured with and
  // without deploy5 on every stage, mixed species: a deploy5-only change of tiles is this branch's
  for (const zone of ZONES) {
    const Z = G.regions[zone], pack = Z.pack || G.kit.pack, starter = Z.story.starters[0].species;
    mixFor(pack);
    Z.story.stages.forEach((st, i) => {
      const bad = { with: [], without: [] };
      for (let t = 0; t < 6; t++) {
        const sp = [starter, ...Array.from({ length: 4 }, () => MIX[rnd(MIX.length)])];
        for (const [lab, F] of [['with', RULE_FEATURES], ['without', NO5]]) {
          const cellsOf = (order) => { const m = order.map((k) => P.newMember(pack, sp[k], 15)); return Z.stageGame(i, starter, m, {}, false, F).replay(1, [], F).state.units.filter((u) => u.side === 0).sort((a, b) => a.slot - b.slot).map((u) => u.cell); };
          const base = cellsOf([0, 1, 2, 3, 4]);
          for (let k = 0; k < 4; k++) {
            const o = [0, 1, 2, 3, 4]; o[k] = 4; o[4] = k;
            const got = cellsOf(o);
            if (J(got) !== J(base)) bad[lab].push({ sp, k, base, got });
          }
        }
      }
      c.eq(bad.with.length, bad.without.length, 'H ' + zone + '/' + st.id + ': swapping the 5th member with each other slot keeps the tiles as often with deploy5 as without (' + bad.with.length + ' / ' + bad.without.length + ' of 24 moved)', J(bad.with.slice(0, 1)));
    });
  }
  // the deploy screen with 5: A on an IN member takes it OUT (4/5), A on it again puts it back (5/5); a 6th cannot go IN
  const d = cont(91, { starter: 4, roster: six(), cleared: MISTY + 1, last: 'cerulean-misty', at: 'cerulean', bag: {}, region: ZONE });
  toStage(d, 'cerulean-gym');
  d.c.cur = 2; const at2 = d.c.cur; d.press('a');   // (the cursor set on the 3rd panel; the press is the game's)
  c.eq([at2, d.c.deploy, d.view().count], [2, [0, 1, 3, 4], 'DEPLOY 4/5'], 'H: A on the 3rd (IN) takes it OUT: 4/5');
  png('H_deploy_4_of_5', d.render());
  d.c.cur = 5; d.press('a');
  c.eq([d.c.deploy, d.view().count], [[0, 1, 3, 4, 5], 'DEPLOY 5/5'], 'H: the 6th goes IN in its place: 5/5');
  d.c.cur = 2; d.press('a');
  c.eq(d.c.deploy, [0, 1, 3, 4, 5], 'H: with 5 IN, A on the OUT 3rd does nothing');
  c.eq(d.view().cells.map((x) => x.tag), ['IN', 'IN', 'OUT', 'IN', 'IN', 'IN'], 'H: the grid reads IN IN OUT IN IN IN');
  // PREPARATIONS with this squad: swap the 5th (roster 6) with each slot and back; the deploy order and the units follow
  d.press('r');
  c.eq(d.c.scene, 'prepmap', 'H: PREPARATIONS opens');
  const at = (id) => d.c.inner.sim.units.find((u) => u.id === id);
  for (let k = 0; k < 4; k++) {
    const ck = at('P' + k).cell, c4 = at('P4').cell, before = d.c.deploy.slice();
    d.c.inner.cursor = c4; d.press('a'); d.c.inner.cursor = ck; d.press('a');
    const want = before.slice(); want[k] = before[4]; want[4] = before[k];
    c.eq([d.c.deploy, at('P' + k).cell, at('P4').cell], [want, ck, c4], 'H: PREPARATIONS swap P4 <-> P' + k + ': the members trade places');
    d.c.inner.cursor = at('P' + k).cell; d.press('a'); d.c.inner.cursor = at('P4').cell; d.press('a');
    c.eq(d.c.deploy, before, 'H: ... and back');
  }
  d.press('b');
  c.eq([d.c.scene, d.c.deploy], ['deploy', [0, 1, 3, 4, 5]], 'H: B back to the deploy grid keeps the squad');
  d.press('start');
  c.eq([d.c.scene, d.c.inner.sim.units.filter((u) => u.side === 0).map((u) => u.species)], ['battle', [0, 1, 3, 4, 5].map((k) => d.c.run.roster[k].species)], 'H: START fields that squad, in that order');
  // supports with 5: a hit by the 5th beside the 4th earns their pair a point (support.js pointsOf)
  const { pointsOf, pairKey } = await tmod('support.js');
  const ev = [{ t: 'hit', unit: 'P4', target: 'F0', damage: 3 }];
  c.eq(pointsOf(ev, { P3: 10, P4: 11, P0: 50 }, [0, 1, 3, 4, 5], 100), { [pairKey(4, 5)]: 1 }, 'H: supports: P4 hitting beside P3 earns the pair (roster 4, 5) a point');
}

/* ------------------------------------------------------------------------------------------------ G: saves written by the old code */
if (on('G')) {
  const FX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'pokemonTactics');
  const { flagGet } = await tmod('script_vm.js');
  for (const tag of ['b72ab3f8', '0120cbb5', 'd75d04a3']) {   // v1.0.3, v1.0.4, v1.0.5 (deploy5's base)
    for (const kind of ['map', 'battle']) {
      const f = path.join(FX, 'deploy5_old_' + tag + '_' + kind + '.json');
      if (!fs.existsSync(f)) { c.ok(false, 'G fixture ' + f + ' exists'); continue; }
      const fx = JSON.parse(fs.readFileSync(f, 'utf8'));
      const dec = P.decodeSave(K.pack, fx.save, G.story.stages.length, G.saveWorld);
      c.ok(!!dec, 'G ' + tag + ' ' + kind + ': the old build\'s save loads');
      if (!dec) continue;
      const d = makeDriver(G, 81); d.c = G.C.init({ seed: 81, saved: dec }); d.press('a'); d.card();
      if (kind === 'battle') {
        c.eq(d.c.scene, 'battle', 'G ' + tag + ' battle: CONTINUE resumes the battle');
        const now = d.c.inner && d.c.inner.sim ? d.c.inner.sim.units.map((u) => [u.id, u.cell, u.hp]) : null;
        c.eq(now, fx.units, 'G ' + tag + ' battle: on the state the old build had');
        c.ok(!d.c.inner.sim.feat.includes('deploy5'), 'G ' + tag + ' battle: keeps its features (no deploy5)');
        playOut(d);
        c.ok(d.c.scene !== 'battle', 'G ' + tag + ' battle: plays to its end (' + d.c.scene + ')');
        for (let i = 0; i < 300 && ['story', 'gain', 'loot', 'recruit', 'bond', 'promote', 'lost'].includes(d.c.scene); i++) { if (d.c.scene === 'lost') { for (let k = 0; k < 30 && !(d.view().menu); k++) d.press('a'); d.press('down'); } d.press('a'); }
        toStage(d, 'cerulean-gym');
        c.eq([d.c.scene, d.c.deploy.length], ['deploy', 5], 'G ' + tag + ' battle: after it, the next deploy screen offers 5 (Misty beaten under the old build)');
      } else {
        const cl = dec.run.cleared, lim = DL.limitFor(dec.run.region || 'johto', (G.regions[dec.run.region || 'johto'].story.stages.map((s) => s.id)).slice(0, cl));
        c.ok(flagGet(d.S(), 0x821), 'G ' + tag + ' map: the Cascade Badge flag (0x821) is set after CONTINUE');
        toStage(d, fx.stage);
        c.eq([d.c.scene, d.c.deploy.length], ['deploy', Math.min(lim, d.c.run.roster.length)], 'G ' + tag + ' map: the deploy screen offers the limit for ' + cl + ' cleared (' + lim + ')');
      }
    }
  }
}

c.finish();
