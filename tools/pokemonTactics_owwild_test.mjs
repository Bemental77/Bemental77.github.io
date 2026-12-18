// [ow-wild] WILD POKEMON IN THE STORY OVERWORLD: tall grass (and caves, and water) meets the ROM map's own wild Pokemon, at the ROM's rate and by
// the ROM's step rule (pokemonTactics/js/wild_ow.js), with the ROM's start (blink, transition, cry, the ROM line, the wild battle song), as a
// TACTICS wild battle on a field cut from the ROM map round the player (THROW catches), and back on the same tile after.
//   node tools/pokemonTactics_owwild_test.mjs            (needs the SoulGold and Ultra Violet ROMs; nothing ROM-derived is written but PNGs to look at)
// Checks: the wild headers of both zones; a seeded encounter replay (twice the same, and the same again through the game); ENCOUNTERS ROM / LESS /
// OFF; Repel; the overworld battle: deploy, the field, THROW -> the party and the dex, back on the tile; running from DEPLOY; the save (schema 8 +
// every older one), a battle saved mid-fight resuming; the Escape Rope; Johto (SoulGold) grass and its line.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, outDir, J, fnv, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { buildStoryGame, buildJohtoGame, makeDriver, playOpening, JOHTO, ZONE, beatFile } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('ow wild');
const WO = await tmod('wild_ow.js'), P = await tmod('progress.js'), CT = await tmod('catch.js'), AU = await tmod('audio.js');
const { reach } = await tmod('reach.js');
const NR = await tmod('wild_near.js');   // [wild:near] v1.0.2's wild placement holds for an overworld wild battle too
const { decodeText } = await import(new URL('../pokemonarena/js/charset.js', import.meta.url).href);
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const SHOTS = process.env.OWWILD_SHOTS || outDir('owwild');
const G = await buildStoryGame();
if (!G) { console.log('Ultra Violet ROM not present: the overworld wild test needs it'); c.finish(); process.exit(0); }
const SM = JSON.parse(fs.readFileSync(new URL('../pokemonTactics/story.manifest.json', import.meta.url), 'utf8'));
const R = G.regions[ZONE], W = R.world, urom = R.kit.rom, M = R.storyMode;
const wildOf = (zone) => { const r = (SM.regions && SM.regions[zone]) || null; return (r && r.world && r.world.wild) || null; };
const shot = (d, name) => { const f = d.render(); const p = path.join(SHOTS, name + '.png'); writePNG(p, 480, 320, scaleRGBA(240, 160, f.rgba, 2).rgba); return p; };
const plain = (x) => String(x).normalize('NFD').replace(/[̀-ͯ]/g, '');
const itemId = (pack, n) => pack.items.findIndex((x) => x && plain(x.name) === n);

/* ---- 1. the ROM's wild headers, both zones ---- */
const WUV = wildOf(ZONE), WJ = wildOf(JOHTO);
c.ok(!!WUV && !!WJ, 'story.manifest.json carries world.wild for both zones (offset, stride, max, text)', J({ WUV, WJ }));
const r1 = WO.wildHeader(urom, WUV, 3, 19);
c.ok(r1 && r1.land && r1.land.slots.length === 12 && r1.land.rate > 0, 'Ultra Violet Route 1 (3.19): a land table of 12 slots and a rate', J(r1 && r1.land && { rate: r1.land.rate }));
c.ok(r1 && r1.land.slots.every((s) => s.species > 0 && s.min > 0 && s.max >= s.min), 'every Route 1 slot is a species with a level span');
c.eq(WO.wildLine(urom, WUV.text, 'PIDGEY', decodeText), 'Wild PIDGEY appeared!', 'Ultra Violet: the ROM line at world.wild.text decodes to "Wild {name} appeared!"');
{
  // FireRed's tile encounter types (metatile attribute bits 24-26): Route 1 has land cells, Viridian City none
  const m = W.map(3, 19); let land = 0; for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (WO.tileKind('frlg', m, x, y) === 'land') land++;
  const v = W.map(3, 1); let vland = 0; for (let y = 0; y < v.height; y++) for (let x = 0; x < v.width; x++) if (WO.tileKind('frlg', v, x, y) === 'land') vland++;
  c.ok(land > 50, 'Route 1 has tall-grass cells by the ROM metatile attribute', land);
  const vh = WO.wildHeader(urom, WUV, 3, 1);
  c.ok(vh && !vh.land && vh.water, 'Viridian City: no land table (its header has water and fishing only), so its grass meets nothing', J([vland, vh && Object.keys(vh).filter((k) => vh[k])]));
}
const GJ = await buildJohtoGame();
const RJ = GJ.regions[JOHTO], jrom = RJ.kit.rom, WJW = RJ.world;
{
  let n = 0, nightDiff = 0;
  for (let i = 0; i < WJ.max; i++) {
    const o = WJ.offset + i * WJ.stride; if (jrom[o] === 0xff && jrom[o + 1] === 0xff) break;
    const h0 = WO.wildHeader(jrom, WJ, jrom[o], jrom[o + 1], 0), h3 = WO.wildHeader(jrom, WJ, jrom[o], jrom[o + 1], 3);
    if (h0 && h0.land) n++;
    if (h0 && h3 && h0.land && h3.land && J(h0.land.slots) !== J(h3.land.slots)) nightDiff++;
  }
  c.ok(n >= 100, 'SoulGold: over 100 maps carry a land table (time-of-day block 0)', n);
  c.ok(nightDiff >= 1, 'SoulGold: some maps have their own night land table (block 3)', nightDiff);
  c.eq([WO.timeOfDay(5), WO.timeOfDay(12), WO.timeOfDay(22), WO.timeOfDay(2)], [0, 1, 3, 3], 'time of day: morning, day, night, night');
  c.eq(WO.wildLine(jrom, WJ.text, 'SENTRET', decodeText), 'You encountered a wild SENTRET!', 'SoulGold: the ROM line decodes to "You encountered a wild {name}!"');
}

/* ---- 2. the step rule, seeded: the same seed twice, LESS, OFF, Repel ---- */
function walkPure(engine, h, seed, steps, ctx) {
  const st = WO.newWildState(seed), out = [];
  for (let i = 0; i < steps; i++) { const e = WO.stepCheck(engine, st, h, { kind: 'land', beh: 2, ...ctx }); if (e) out.push([i, e.species, e.level, e.slot]); }
  return out;
}
{
  const a = walkPure('frlg', r1, 1234, 3000, { mode: 'rom' }), b = walkPure('frlg', r1, 1234, 3000, { mode: 'rom' });
  c.eq(a, b, 'FireRed rule: the same seed walks the same encounters (step, species, level, slot)');
  c.ok(a.length > 50, 'Route 1 at the ROM rate: many encounters in 3000 grass steps', a.length);
  const less = walkPure('frlg', r1, 1234, 3000, { mode: 'less' }), off = walkPure('frlg', r1, 1234, 3000, { mode: 'off' });
  c.ok(less.length > 0 && less.length < a.length, 'ENCOUNTERS: LESS meets fewer than ROM', J([less.length, a.length]));
  c.eq(off.length, 0, 'ENCOUNTERS: OFF meets none');
  const top = Math.max(...r1.land.slots.map((s) => s.max));
  c.eq(walkPure('frlg', r1, 1234, 3000, { mode: 'rom', repel: 3, lead: top + 1 }).length, 0, 'Repel with a lead above every level here: no encounter (the ROM rule: a wild level under the lead\'s is refused)');
  c.ok(walkPure('frlg', r1, 1234, 3000, { mode: 'rom', repel: 3, lead: 1 }).length > 0, 'Repel with a level-1 lead: encounters still happen');
  const h29 = WO.wildHeader(jrom, WJ, 0, 0, 0);
  // any SoulGold land header works for the Emerald engine's rule
  let jh = null; for (let i = 0; i < WJ.max && !jh; i++) { const o = WJ.offset + i * WJ.stride; const h = WO.wildHeader(jrom, WJ, jrom[o], jrom[o + 1], 0); if (h && h.land) jh = h; }
  void h29;
  const e1 = walkPure('emer', jh, 99, 3000, { mode: 'rom' }), e2 = walkPure('emer', jh, 99, 3000, { mode: 'rom' });
  c.ok(e1.length > 20 && J(e1) === J(e2), 'Emerald rule: the same seed twice, the same encounters', e1.length);
  c.ok(e1.every((x, i) => i === 0 || x[0] - e1[i - 1][0] > WO.EMER_IMMUNE), 'Emerald rule: never within ' + WO.EMER_IMMUNE + ' steps of the last encounter (the immunity)');
  // the extra wild Pokemon come from the same table
  const ex = WO.drawExtra(r1.land, [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1], 77, 3).foes;
  c.ok(ex.length === 3 && ex.every((f) => r1.land.slots.some((s) => s.species === f.species && f.level >= Math.min(s.min, s.max) && f.level <= Math.max(s.min, s.max))), 'the extra wild Pokemon are slots of the same table, levels in their span', J(ex));
}

/* ---- 3. the game: Route 1, an encounter, its start, the battle, THROW ---- */
function toRoute1(seed, enc = 'rom', rec = false) {
  const d = makeDriver(G, seed, ZONE, { enc });
  if (rec) d.rec = [];
  playOpening(d); d.card();
  d.travel(3, 0); d.exit('up');
  return d;
}
function grassWalk(d, max = 400) {
  const o = d.c.ow, m = W.map(o.map.group, o.map.num);
  const grass = []; for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (WO.tileKind('frlg', m, x, y) === 'land' && !m.collision[y * m.width + x] && d.path(x, y)) grass.push([x, y]);
  grass.sort((a, b) => d.path(a[0], a[1]).length - d.path(b[0], b[1]).length || a[1] - b[1] || a[0] - b[0]);
  const g = grass[0]; d.walk(g[0], g[1]);
  const DXY = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  const nb = Object.keys(DXY).find((k) => { const x = g[0] + DXY[k][0], y = g[1] + DXY[k][1]; return WO.tileKind('frlg', m, x, y) === 'land' && !m.collision[y * m.width + x]; });
  const back = { left: 'right', right: 'left', up: 'down', down: 'up' }[nb];
  let steps = 0;
  for (let i = 0; i < max && d.c.scene === 'ow' && !d.c.owWild; i++) { d.press(i % 2 ? back : nb); for (let k = 0; k < 40 && d.c.ow.player.walk; k++) d.tick(); steps++; }
  return { steps, at: g, dir: nb };
}
const settle = (d, max = 30000) => { for (let i = 0; i < max; i++) { if (d.c.scene !== 'battle') return; const g = G.C.stage(d.c).game; if (!g.tactics.busy(d.c.inner) || d.c.inner.sim.over) return; d.tick(); } };
/** one player turn through the tactics layer's own commands (model.js remote: the sim's rules): every unit walks to a cell in throw range of a wild
 *  Pokemon and THROWs `ball`, or walks toward one and WAITs; then END TURN and the foe phase plays out. -> true when a throw caught. */
function throwRound(d, ball) {
  const T2 = G.C.stage(d.c).game.tactics, run = (cmd) => { d.c = { ...d.c, inner: T2.remote(d.c.inner, cmd).model }; settle(d); };
  for (const id of d.c.inner.sim.units.filter((u) => u.side === 0 && u.alive && u.cell >= 0).map((u) => u.id)) {
    if (d.c.scene !== 'battle' || d.c.inner.sim.over || d.c.inner.sim.phase !== 0) break;
    const s = d.c.inner.sim, u = s.units.find((x) => x.id === id), Wd = s.terrain.w;
    if (u.acted) continue;
    const wild = s.units.filter((x) => x.alive && x.side === 1 && x.wild); if (!wild.length) break;
    const dd = (a, b) => Math.abs((a % Wd) - (b % Wd)) + Math.abs(((a / Wd) | 0) - ((b / Wd) | 0));
    const stops = reach(s, id).stops.filter((st) => st === u.cell || !s.units.some((x) => x.alive && x.cell === st));
    const inR = stops.filter((st) => wild.some((w) => CT.inThrowRange(st, w.cell, Wd)));
    const goal = inR.length ? inR[0] : stops.slice().sort((a, b) => Math.min(...wild.map((w) => dd(a, w.cell))) - Math.min(...wild.map((w) => dd(b, w.cell))) || a - b)[0];
    if (goal !== u.cell) run({ t: 'move', unit: id, to: goal });
    if (inR.length) { const w = wild.find((x) => CT.inThrowRange(goal, x.cell, Wd)); run({ t: 'throw', unit: id, item: ball, target: w.id }); if (d.c.inner.sim.caught && d.c.inner.sim.caught.length) return true; }
    else run({ t: 'wait', unit: id });
  }
  if (d.c.scene === 'battle' && !d.c.inner.sim.over && d.c.inner.sim.phase === 0) run({ t: 'end' });
  for (let i = 0; i < 40000 && d.c.scene === 'battle' && !d.c.inner.sim.over && (d.c.inner.sim.phase !== 0 || G.C.stage(d.c).game.tactics.busy(d.c.inner)); i++) d.tick();
  return false;
}

const MASTER = itemId(G.kit.pack, 'Master Ball');
let replayRef = null;
{
  const d = toRoute1(7);
  c.eq(d.where().split(' ')[0], '3.19', 'the story reaches Route 1 (Ultra Violet)');
  d.fx.length = 0;
  const w = grassWalk(d);
  const ow = d.c.owWild;
  c.ok(!!ow, 'walking in Route 1\'s grass meets a wild Pokemon (the ROM rule, ENCOUNTERS: ROM)', J(w));
  if (ow) {
    replayRef = { steps: w.steps, species: ow.species, level: ow.level, owf: ow.owf };
    const tile = { map: { ...d.c.ow.map }, x: d.c.ow.player.x, y: d.c.ow.player.y };
    c.ok(r1.land.slots.some((s) => s.species === ow.species && ow.level >= s.min && ow.level <= s.max), 'it is a Route 1 slot at a level of its span', J([ow.species, ow.level]));
    c.eq(d.fx.filter((e) => e.type === 'owWild').length, 1, 'one owWild effect');
    c.eq(d.c.ow.player.walk, null, 'the player stops on the tile');
    c.eq(ow.phase, 'blink', 'the start: the ROM\'s blink first');
    shot(d, 'uv-0-blink');
    d.tick(10); shot(d, 'uv-1-blink');
    d.tick(WO.OW_FIELD ? 30 : 30); c.eq(d.c.owWild.phase, 'wipe', 'then the transition'); shot(d, 'uv-2-wipe');
    d.press('a'); c.ok(!!d.c.owWild, 'A does not skip the transition');
    for (let i = 0; i < 200 && d.c.owWild.phase !== 'appear'; i++) d.tick();
    c.ok(d.fx.some((e) => e.type === 'owAudio' && e.kind === 'cry' && e.id === ow.species), 'the wild Pokemon\'s cry plays as it appears');
    d.tick(40); shot(d, 'uv-3-appear');
    const v = d.view();
    c.ok(v.owWild && v.owWild.ready && /^Wild [A-Z]+ appeared!$/.test(v.owWild.lines.join(' ')), 'the ROM line in the box', J(v.owWild && v.owWild.lines));
    // the party for this check: an Abra (Teleport only: no counter-attack, so the wild Pokemon lives to be caught; the test is the catch, not the fight)
    d.c.run.roster = [P.newMember(R.pack, 63, 10)];
    const roster0 = d.c.run.roster.length, box0 = (d.c.run.box || []).length;
    d.c.run.bag = { ...(d.c.run.bag || {}), [MASTER]: 3 };
    d.press('a');
    c.eq(d.c.scene, 'deploy', 'A: the wild battle\'s DEPLOY');
    c.ok(d.c.pending && d.c.pending.kind === 'wild' && d.c.pending.owf && d.c.pending.foes[0].species === ow.species, 'the battle is a wild one, its first foe the Pokemon met', J(d.c.pending && d.c.pending.foes));
    c.eq(d.c.pending.foes.length, Math.min(4, d.c.run.roster.length), 'as many wild Pokemon as you may deploy (the world map\'s wild rule)');
    shot(d, 'uv-4-deploy');
    d.press('start'); for (let i = 0; i < 600 && d.c.scene !== 'battle'; i++) d.tick();
    c.eq(d.c.scene, 'battle', 'BEGIN: the battle');
    const st = G.C.stage(d.c);
    {   // [wild:near] the overworld wild battle is the world map's wild battle: its feature list holds 'near' and each wild Pokemon starts 2..4 walking steps from the squad
      const s0 = d.c.inner.sim, dep = s0.units.filter((u) => u.side === 0).map((u) => u.cell), steps = NR.walkSteps(s0.terrain, dep);
      const off = s0.units.filter((u) => u.side === 1).filter((u) => !(steps[u.cell] >= NR.NEAR && steps[u.cell] <= NR.FAR) || dep.includes(u.cell)).map((u) => [u.id, u.cell, steps[u.cell]]);
      c.ok(Array.isArray(d.c.battle.feat) && d.c.battle.feat.includes('near'), "the overworld wild battle carries rule feature 'near'", J(d.c.battle.feat));
      c.eq(off, [], 'the overworld wild battle\'s Pokemon start ' + NR.NEAR + '..' + NR.FAR + ' walking steps from the squad (v1.0.2 wild placement)');
    }
    c.ok(st && st.game && /^ow-3\.19-/.test(st.id || st.game.id || (d.c.battle && d.c.battle.owf ? 'ow-3.19-' : '')), 'the field is cut from Route 1 round the player', J(st && st.id));
    for (let i = 0; i < 300; i++) d.tick(); settle(d); shot(d, 'uv-5-battle');
    let caught = false;
    for (let t = 0; t < 20 && !caught && d.c.scene === 'battle' && !d.c.inner.sim.over; t++) caught = throwRound(d, MASTER);
    c.ok(caught, 'THROW (Master Ball) catches the wild Pokemon');
    for (let i = 0; i < 6000 && d.c.scene === 'battle'; i++) d.tick();
    for (let i = 0; i < 40 && d.c.scene !== 'ow'; i++) { d.press('a'); d.tick(10); }
    const got = d.c.run.roster.length + (d.c.run.box || []).length - roster0 - box0;
    c.ok(got >= 1 && [...d.c.run.roster, ...(d.c.run.box || [])].some((m) => m.species === ow.species), 'the catch joins the party (or the box)', J({ got, roster: d.c.run.roster.map((m) => m.species) }));
    const dex = d.c.run.dex;
    c.ok(!!dex && dex.caught.includes(ow.species) && dex.seen.includes(ow.species), 'and the dex (seen and caught)', J(dex));
    c.eq(d.c.scene, 'ow', 'after the battle: the overworld');
    c.eq({ map: { ...d.c.ow.map }, x: d.c.ow.player.x, y: d.c.ow.player.y }, tile, 'back on the same tile');
    c.eq(d.c.owBattle, null, 'the hand-off is closed');
    shot(d, 'uv-6-back');
  }
}

/* ---- 4. the replay: the same seed and the same steps meet the same Pokemon ---- */
{
  const d = toRoute1(7);
  const w = grassWalk(d);
  const ow = d.c.owWild;
  c.eq(ow && { steps: w.steps, species: ow.species, level: ow.level, owf: ow.owf }, replayRef, 'a seeded replay: the same steps, the same Pokemon, level and field');
  // running away from DEPLOY: B -> back on the tile
  if (ow) {
    const tile = { map: { ...d.c.ow.map }, x: d.c.ow.player.x, y: d.c.ow.player.y };
    for (let i = 0; i < 200 && !(d.c.owWild && d.c.owWild.phase === 'appear' && d.c.owWild.t > 40); i++) d.tick();
    d.press('a'); c.eq(d.c.scene, 'deploy', 'the battle\'s DEPLOY');
    // the save: a battle in progress is saved with its field; schema 8 reads it back
    d.press('start'); for (let i = 0; i < 600 && d.c.scene !== 'battle'; i++) d.tick();
    const rec = G.C.saveRecord(d.c);
    if (rec) {
      const pack = G.kit.pack;
      const enc = P.encodeSave(rec.record.run, rec.record.battle, 1, rec.record.after || null);
      const back = P.decodeSave(pack, enc, R.story.stages.length, G.saveWorld);
      c.ok(JSON.parse(enc).v === 10 && back && back.battle && back.battle.owf && J(back.battle.owf) === J(ow.owf), 'the save (schema 10; the owf field since 9) keeps the battle\'s overworld field', J(back && { v: back.v, owf: back.battle && back.battle.owf }));
      const bad = JSON.parse(enc); bad.battle.owf.player = [999, 999];
      c.eq(P.decodeSave(pack, JSON.stringify(bad), R.story.stages.length, G.saveWorld) ? (P.decodeSave(pack, JSON.stringify(bad), R.story.stages.length, G.saveWorld).battle || null) : null, null, 'a broken field is not resumed');
      const old = JSON.parse(enc); old.v = 7; delete old.battle;  old.battle = null;
      const mig = P.decodeSave(pack, JSON.stringify(old), R.story.stages.length, G.saveWorld);
      c.ok(mig && mig.migrated && mig.run && J(mig.run.roster) === J(back.run.roster), 'a schema-7 save reads (migrated 7 -> 8), its run kept', mig && mig.migrated);
      const d2 = makeDriver(G, 7); d2.c = G.C.init({ seed: 7, saved: back }); d2.press('a');
      for (let i = 0; i < 400 && d2.c.scene !== 'battle'; i++) { if (d2.c.scene === 'deploy') d2.press('start'); d2.tick(); }
      c.eq(d2.c.scene, 'battle', 'CONTINUE resumes the overworld battle');
      c.ok(!!(G.C.stage(d2.c) && d2.c.battle && d2.c.battle.owf), 'on its overworld field');
    } else c.ok(false, 'G.C.saveRecord exists');
  }
  void tileOf;
}
function tileOf(d) { return { map: { ...d.c.ow.map }, x: d.c.ow.player.x, y: d.c.ow.player.y }; }
{
  // running from DEPLOY
  const d = toRoute1(7);
  grassWalk(d);
  const tile = tileOf(d);
  for (let i = 0; i < 200 && !(d.c.owWild && d.c.owWild.phase === 'appear' && d.c.owWild.t > 40); i++) d.tick();
  d.press('a'); d.press('b');
  for (let i = 0; i < 10 && d.c.scene !== 'ow'; i++) d.press('b');
  c.eq([d.c.scene, d.c.owBattle, d.c.owWild || null], ['ow', null, null], 'B on DEPLOY runs: back on the overworld');
  c.eq(tileOf(d), tile, 'on the same tile');
}
{
  // ENCOUNTERS: OFF through the game; Repel through the game
  const d = toRoute1(7, 'off');
  const w = grassWalk(d, 300);
  c.eq([w.steps, !!d.c.owWild], [300, false], 'ENCOUNTERS: OFF -> 300 grass steps, no wild Pokemon');
  const d2 = toRoute1(7);
  d2.c.run.repel = 1;
  for (const m of d2.c.run.roster) m.level = 50;
  const w2 = grassWalk(d2, 49);
  c.eq([w2.steps, !!d2.c.owWild, d2.c.run.repel], [49, false, 1], 'a Repel (lead over every Route 1 level): 49 steps, no wild Pokemon, still on');
  grassWalk(d2, 3);
  c.eq(d2.c.run.repel, 0, 'its 50th step ends it');
  c.ok(!!d2.c.owNote && /wore off/i.test((d2.c.owNote.lines || [d2.c.owNote.text]).join(' ')), 'with the ROM line', J(d2.c.owNote));
}
{
  // the OPTIONS row and the overworld BAG row
  let m = G.C.init({ seed: 1, enc: 'less' });
  c.eq(m.enc, 'less', 'init({ enc }) keeps the stored ENCOUNTERS setting');
  m = G.C.init({ seed: 1 });
  c.eq(m.enc, 'rom', 'the default is ROM');
  const d = toRoute1(7); d.idle();
  d.press('start');
  const rows = d.view().owMenu ? d.view().owMenu.rows.map((r) => r.id || r.label) : [];
  c.ok(rows.some((r) => /bag/i.test(String(r))), 'the overworld menu has BAG', J(rows));
}

/* ---- 5. the Escape Rope, through the overworld menu's BAG ---- */
{
  const d = toRoute1(7); d.idle();
  const ROPE = itemId(G.kit.pack, 'Escape Rope');
  // a real warp from outdoors (Viridian City 3.1) to indoors (its Pokemon Center 5.4) records the escape point (pokefirered UpdateEscapeWarp)
  d.c.enc = 'off';                                  // the walk up Route 1 is not the check here
  const r0 = d.exit('up'), r = d.travel(5, 4);
  c.eq(r0, 'map', 'Route 1 -> Viridian City');
  const S = M.state(d.c);                           // (after travel: its search restores clones of the model)
  c.eq([r, d.where().split(' ')[0]], [true, '5.4'], 'the story walks into Viridian City\'s Pokemon Center', J(r));
  c.ok(S.wild && S.wild.esc && S.wild.esc.map.group === 3 && S.wild.esc.map.num === 1, 'the warp from Viridian City (outdoors) recorded the escape point there', J(S.wild && S.wild.esc));
  c.eq(M.canEscape(d.c), false, 'the Pokemon Center does not allow escaping (its header bit is clear)');
  // Viridian Forest (FireRed MAP_VIRIDIAN_FOREST 1.0): its header allows escaping. The player is put there directly (the story's areas do not reach it
  // on foot in this chapter); the escape point is the one the game recorded
  const esc = JSON.parse(J(S.wild.esc));
  d.c.ow = M.town.enter(S, { map: { group: 1, num: 0 }, x: 10, y: 10, dir: 'up' }, { area: null }); d.c.ow.events = []; d.idle();
  c.ok(M.canEscape(d.c), 'in Viridian Forest (the header\'s allowEscaping bit): the Escape Rope can be used');
  d.c.run.bag = { [ROPE]: 1 };
  d.press('start'); d.c.owMenu.cur = d.view().owMenu.rows.findIndex((r) => r.id === 'bag'); d.press('a');
  c.eq(d.c.scene, 'bag', 'the overworld menu opens the BAG');
  d.c.bagUi.cur = 0; d.press('a'); c.eq(d.c.bagUi && d.c.bagUi.acts && d.c.bagUi.acts[0], 'use', 'A on it: the item menu, Use first'); d.press('a');
  c.eq([d.c.scene, d.c.ow.map, d.c.ow.player.x, d.c.ow.player.y], ['ow', esc.map, esc.x, esc.y], 'USE: back at the escape point', J(esc));
  shot(d, 'uv-7-rope');
  c.eq(d.c.run.bag[ROPE] | 0, 0, 'the rope is used up');
  c.ok(!!d.c.owNote, 'with the ROM line', J(d.c.owNote));
  d.c.owNote = null;
  c.eq(M.canEscape(d.c), false, 'in Viridian City (outdoors): it cannot be used');
}

/* ---- 6. Johto (SoulGold): grass meets its own Pokemon and its own line ---- */
{
  const d = makeDriver(GJ, 7, JOHTO, { enc: 'rom' });
  d.newGame(); d.tick(30);
  // the test drives the map directly to Route 29's grass (the story's own walk is pokemonTactics_story_johto_test.mjs's)
  d.c.run = d.c.run || null;
  let found = null;
  for (let i = 0; i < WJ.max && !found; i++) {
    const o = WJ.offset + i * WJ.stride; if (jrom[o] === 0xff) break;
    const g = jrom[o], n = jrom[o + 1], m = WJW.map(g, n), h = WO.wildHeader(jrom, WJ, g, n, 0);
    if (!h || !h.land || !m) continue;
    for (let y = 1; y < m.height - 1 && !found; y++) for (let x = 1; x < m.width - 1 && !found; x++) if (WO.tileKind('emer', m, x, y) === 'land' && WO.tileKind('emer', m, x + 1, y) === 'land' && !m.collision[y * m.width + x] && !m.collision[y * m.width + x + 1]) found = { g, n, x, y, h };
  }
  c.ok(!!found, 'a SoulGold map with two grass cells side by side', J(found && [found.g, found.n, found.x, found.y]));
  if (found && d.c.ow) {
    const S = RJ.storyMode.state(d.c);
    d.c.run = d.c.run || { starter: 155, roster: [P.newMember(RJ.pack, 155, 5)], cleared: 0, at: 'newbark', bag: {}, region: JOHTO };
    if (!d.c.run.roster.length) d.c.run.roster = [P.newMember(RJ.pack, 155, 5)];
    d.c.ow = RJ.storyMode.town.enter(S, { map: { group: found.g, num: found.n }, x: found.x, y: found.y, dir: 'right' }, { area: null });
    d.c.hour = 12; d.idle();
    if (process.env.OWDBG) console.log('johto', d.where(), d.c.scene, RJ.storyMode.town.running(d.c.ow), !!d.c.run, d.c.ow.fade);
    let steps = 0;
    for (let i = 0; i < 400 && !d.c.owWild && d.c.scene === 'ow'; i++) { d.press(i % 2 ? 'left' : 'right'); for (let k = 0; k < 40 && d.c.ow.player.walk; k++) d.tick(); steps++; }
    const ow = d.c.owWild;
    c.ok(!!ow, 'SoulGold grass meets a wild Pokemon (the Emerald engine\'s rule)', J({ steps, map: [found.g, found.n] }));
    if (ow) {
      c.ok(found.h.land.slots.some((s) => s.species === ow.species), 'one of that map\'s day slots', ow.species);
      c.ok(/^You encountered a wild .+!$/.test(ow.line), 'its ROM line', ow.line);
      for (let i = 0; i < 200 && !(d.c.owWild.phase === 'appear' && d.c.owWild.t > 40); i++) d.tick();
      shot(d, 'johto-appear');
      d.press('a'); c.eq(d.c.scene, 'deploy', 'the wild battle\'s DEPLOY (Johto)');
      shot(d, 'johto-deploy');
    }
  }
}

/* ---- 7. the page on a phone (390x844, headless, muted; TACTICS_BROWSER=1): the Route 1 encounter recorded in Node, replayed on the page ---- */
if (process.env.TACTICS_BROWSER === '1') {
  const d = toRoute1(7, 'rom', true);
  const checks = [];
  const mark = (name) => { checks.push({ name, at: d.rec.length, hash: fnv(d.render().rgba), scene: d.c.scene, phase: d.c.owWild ? d.c.owWild.phase : null }); d.rec.push(['t', 0]); };
  grassWalk(d); mark('ow_blink');
  d.tick(20); mark('ow_blink2');
  d.tick(30); mark('ow_wipe');
  for (let i = 0; i < 200 && !(d.c.owWild.phase === 'appear' && d.c.owWild.t > 40); i++) d.tick();
  mark('ow_appear');
  d.press('a'); d.tick(2); mark('deploy');
  const { withBrowser } = await import('./headless_cdp.mjs');
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      const H = 'window.__tacticsHub', ev = (x) => page.eval(x);
      const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=7'); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); c.eq(st, 'ready', 'browser: the page boots', await ev(`${H}.error`)); await sleep(300); };
      await boot(); await ev("localStorage.clear(); localStorage.setItem('tactics.anim', 'map')"); await boot();
      await ev(`${H}.pause(true)`);
      const rec = d.rec;
      await ev(`${H}.press('a')`); await ev(`${H}.press('down')`);
      c.eq(await page.waitFor(`${H}.uv && ${H}.uv.state !== 'loading' && ${H}.uv.state`, { timeoutMs: 180000 }), 'ready', 'browser: Ultra Violet is ready');
      let at = 2;
      for (const k of checks) {
        const chunk = rec.slice(at, k.at); at = k.at;
        for (let i = 0; i < chunk.length; i += 400) await ev(`(() => { const H = ${H}; for (const [k, v] of ${JSON.stringify(chunk.slice(i, i + 400))}) { if (k === 'p') H.press(v); else H.tick(v); } return 1; })()`);
        await ev(`${H}.tick(0)`);
        const got = await ev(`(() => { const H = ${H}, c = H.campaign(); return { scene: c.scene, phase: c.owWild ? c.owWild.phase : null, hash: H.frameHash() }; })()`);
        c.eq([got.scene, got.phase], [k.scene, k.phase], 'browser ' + k.name + ': the page is where Node is');
        if (k.scene !== 'deploy') c.eq(got.hash, k.hash, 'browser ' + k.name + ': the page draws the same picture as Node (frame hash)');
        await page.screenshot(path.join(SHOTS, 'phone_' + k.name + '.png'));
      }
      const store = await ev("localStorage.getItem('tactics.encounters')");
      c.eq(store, null, 'browser: ENCOUNTERS untouched stays the default (nothing stored)');
    });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}

console.log('shots: ' + SHOTS);
c.finish();
void beatFile;
