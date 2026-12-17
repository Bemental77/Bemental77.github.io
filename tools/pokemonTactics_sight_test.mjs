// tools/pokemonTactics_sight_test.mjs -- (ow-sight) TRAINERS WHO SPOT YOU in the story overworld, as the ROM does it (pokefirered src/trainer_see.c):
// the sight geometry (facing, range, collision / objects block the line), the "!" + the ROM encounter music + the walk up, the battle it starts
// (a trainer that is a story stage's hands that stage off; any other ROM trainer is fought where it stands: battle kind 'trainer', its ROM party,
// lines and prize), its ROM flag set for good, no rematch, a loss (no flag, no re-spot where you stand), the schema-8 save of such a battle, and
// both regions (Ultra Violet's Route 24 / 25, Viridian Forest, Route 3, Mt. Moon; SoulGold's Route 30 and Sprout Tower).
//   node tools/pokemonTactics_sight_test.mjs            (frames written to $TACTICS_OUT/sight/*.png)
//   TACTICS_BROWSER=1 node tools/pokemonTactics_sight_test.mjs   + the page on a phone (headless, muted)
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, ZONE, JOHTO } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('trainer sight');
const G = await buildJohtoGame({ withUv: true });
const P = await tmod('progress.js');
const { flagGet } = await tmod('script_vm.js');
const { readFrlgTrainer, frlgTrainerLines, uvEncounterSong, encounterTable } = await tmod('rom_frlg.js');
const { encounterSong } = await tmod('audio.js');
const { trainerField } = await tmod('story_mode.js');
const shots = outDir('sight');
const shot = (d, name) => { const f = G.render(d.c), big = scaleRGBA(f.width, f.height, f.rgba, 3); writePNG(path.join(shots, name + '.png'), big.width, big.height, big.rgba); };
const hasUv = !!G.regions[ZONE];

/** a run of `zone` with `cleared` stages won, CONTINUEd (the story settled), standing at map g.n (x, y) facing dir */
function standAt(zone, cleared, g, n, x, y, dir, { seed = 7, level = 40, pick = 0 } = {}) {
  const R = G.regions[zone], M = R.storyMode;
  const starter = R.story.starters[pick].species;
  const run = { starter, roster: [P.newMember(R.pack, starter, level), P.newMember(R.pack, starter, level)], cleared, at: R.region.nodes[0].id, bag: {}, region: zone };
  const dec = P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), R.story.stages.length, G.saveWorld);
  const d = makeDriver(G, seed, zone);
  d.c = G.C.init({ seed, saved: dec });
  d.press('a'); d.card();
  const S = d.S(), ch = M.B.chapters.find((q) => q.id === S.chapterId);
  d.c.ow = M.town.enter(S, { map: { group: g, num: n }, x, y, dir }, { area: ch && ch.walk ? ch.area : null, fadeIn: false });
  d.c.scene = 'ow'; d.c.owMenu = null; d.c.owNote = null; d.c.card = null;
  return { d, R, M, S, ch };
}
const obj = (d, id) => d.c.ow.objs.find((o) => o.id === id);
const tickUntil = (d, f, max = 600) => { for (let i = 0; i < max; i++) { if (f()) return i; d.tick(); } return -1; };
/** (merge: story intro-first) tick until the scene leaves the field, pressing A through a trainer's intro box shown there before its battle */
const untilHandOff = (d, max = 400) => { for (let i = 0; i < max && d.c.scene === 'ow'; i++) { if (d.c.ow.msg && !d.c.ow.sight) d.press('a'); else d.tick(); } };
/** put the player in object `id`'s line of sight (the farthest open tile it sees, along its facing) -> the approach distance, 0 when none */
function placeInSight(d, M, id) {
  const o = obj(d, id), m = d.c.ow, DX = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }[o.dir];
  for (let k = o.range; k >= 1; k--) {
    const x = o.x + DX[0] * k, y = o.y + DX[1] * k;
    if (m.objs.some((q) => q.vis && q.x === x && q.y === y)) continue;
    m.player.x = x; m.player.y = y; m.player.dir = { down: 'up', up: 'down', left: 'right', right: 'left' }[o.dir];
    if (M.town.sightDistance(m, o, o.dir) === k) return k;
  }
  return 0;
}
/** from the deploy screen: BEGIN, then the suite's player fights to the end -> 'won' | 'lost' | 'stuck:<scene>' */
function fightOn(d) {
  if (d.c.scene === 'deploy') { for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right'); d.press('a'); }
  const st = G.C.stage(d.c); if (!st) return 'nobattle:' + d.c.scene;
  const p = makePlayer(st.game);
  for (let i = 0; i < 300000 && d.c.scene === 'battle'; i++) { const k = p.next(d.c.inner); if (k === null) break; if (k === 'tick') d.tick(); else d.press(k); }
  for (let i = 0; i < 400 && d.c.scene === 'battle'; i++) d.tick();
  if (d.c.scene === 'lost') return 'lost';
  for (let i = 0; i < 200 && ['story', 'gain', 'loot', 'recruit', 'bond', 'caught', 'card'].includes(d.c.scene); i++) { d.tick(); d.press('a'); }
  for (let i = 0; i < 60 && d.c.scene === 'ow' && d.c.ow && (d.c.ow.running || d.c.ow.msg); i++) { d.tick(); d.press('a'); }
  return d.c.scene === 'ow' || d.c.scene === 'world' ? 'won' : 'stuck:' + d.c.scene;
}
/** from the deploy screen: BEGIN, then END TURN every player phase until the battle is lost -> the scene */
function concede(d) {
  if (d.c.scene === 'deploy') { for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right'); d.press('a'); }
  for (let i = 0; i < 60000 && d.c.scene === 'battle'; i++) {
    const m = d.c.inner, v = d.view().inner;
    if (m && m.mode === 'free' && m.sim && m.sim.phase === 0 && !m.queue.length && !m.cur && !m.intro) {
      d.press('start');
      const rows = (d.view().inner.menu || {}).rows || [], k = rows.findIndex((r) => r.id === 'end');
      if (k < 0) { d.press('b'); d.tick(); continue; }
      for (let g = 0; g < 12 && d.c.inner.menu && d.c.inner.menu.cursor !== k; g++) d.press(d.c.inner.menu.cursor > k ? 'up' : 'down');
      d.press('a');
      if (d.c.inner && d.c.inner.mode === 'gxConfirm') { d.press('up'); d.press('a'); }
    } else if (v && v.menu && m.mode !== 'free') d.press('b');
    else d.press('a');
    d.tick();
  }
  return d.c.scene;
}

if (!hasUv) console.log('NOTE: no Ultra Violet ROM -- the Kanto parts are skipped');

/* ---- 0. the ROM's encounter music, decoded from each ROM's own code / table ---- */
if (hasUv) {
  const uv = G.regions[ZONE].kit.rom, t = encounterTable(uv);
  c.ok(!!t && t.cases.length === 14, 'Ultra Violet: PlayTrainerEncounterMusic\'s switch is read from the ROM (14 cases + the default)', J(t));
  c.eq(t && [t.cases[0], t.cases[1], t.cases[2], t.cases[3], t.cases[9], t.other], [285, 284, 284, 283, 284, 283], 'its songs are pret\'s MUS_ENCOUNTER_BOY 285 / GIRL 284 / ROCKET 283 for male / female / girl / suspicious / twins / default');
  c.eq(uvEncounterSong(uv, 123), 284, 'Route 24 trainer 123 (a Lass: encounter id female) -> 284');
}
c.ok(encounterSong(G.kit.rom, 322) > 0, 'SoulGold: Youngster Joey\'s encounter song is read from the ROM table', encounterSong(G.kit.rom, 322));

/* ---- 1. the field cut around a trainer fought where it stands ---- */
{
  const m = { width: 40, height: 60 };
  c.eq(trainerField(m, [5, 18], [5, 21]), { x: 0, y: 12, w: 18, h: 16 }, 'the field: 18 x 16 around the player and the trainer, clamped to the map');
  c.eq(trainerField({ width: 10, height: 8 }, [2, 2], [7, 2]), { x: 0, y: 0, w: 10, h: 8 }, 'a map smaller than the field: the whole map');
}

/* ---- 2. SIGHT GEOMETRY (Route 24, Ultra Violet: trainer 143 = object 7 at 5,21 facing up, sight range 5) ---- */
if (hasUv) {
  const { d, M } = standAt(ZONE, 11, 3, 43, 5, 16, 'down');
  const T = M.town, o7 = obj(d, 7);
  c.eq([o7.x, o7.y, o7.dir, o7.range, o7.tt], [5, 21, 'up', 5, 1], 'Route 24 object 7: at 5,21 facing up, sight range 5, trainer type NORMAL (the ROM template)');
  const at = (x, y) => { d.c.ow.player.x = x; d.c.ow.player.y = y; return T.sightDistance(d.c.ow, obj(d, 7), 'up'); };
  c.eq(at(5, 16), 5, 'the player 5 tiles up the line: seen (approach distance 5)');
  c.eq(at(5, 15), 0, '6 tiles: beyond its range, not seen');
  c.eq(at(6, 18), 0, 'one column over: not seen');
  c.eq(at(5, 22), 0, 'behind it (it faces up): not seen');
  at(5, 22); d.tick(30);
  c.ok(!d.c.ow.sight && d.c.scene === 'ow', 'a NORMAL trainer looks only along its facing: the player right behind it is not spotted');
  at(5, 18);
  d.c.ow.tiles['5,19'] = { id: 0, c: 1 };
  c.eq(T.sightDistance(d.c.ow, obj(d, 7), 'up'), 0, 'a collision tile between them blocks the line');
  delete d.c.ow.tiles['5,19'];
  const other = d.c.ow.objs.find((o) => o.id !== 7 && o.vis); const ox = other.x, oy = other.y;
  other.x = 5; other.y = 20;
  c.eq(T.sightDistance(d.c.ow, obj(d, 7), 'up'), 0, 'another object between them blocks the line');
  other.x = ox; other.y = oy;
  c.eq(T.sightDistance(d.c.ow, obj(d, 7), 'up'), 3, 'clear again: seen at 3');
}

/* ---- 3. SPOTTED: "!", the encounter music, the walk up, input locked, then the battle (a trainer that is no stage's) ---- */
// (merge v1.1.0) Route 24's trainers are the story's stages now (k1k2: route24-south holds trainer 143, object 7): the trainer outside the stages is
// Route 4's (3.22) object 2, trainer 119, at 75,3 facing right, sight range 4 (its ROM encounter id: female -> 284). The player stands 4 tiles
// along its line at 79,3, facing up (not toward it)
let won = null;
if (hasUv) {
  const { d, M, S } = standAt(ZONE, 11, 3, 22, 79, 3, 'up');
  const map0 = d.c.ow.mapMusic;
  d.tick();
  c.ok(!!d.c.ow.sight && d.fx.some((e) => e.type === 'storyBattle') === false, 'one frame with the player in its line: the trainer has spotted the player (sight running, no battle yet)');
  c.eq([obj(d, 2).emote && obj(d, 2).emote.e, d.c.ow.music], ['!', 284], 'the "!" over it and its ROM encounter music (284) playing');
  shot(d, 'uv_route4_spotted');
  const p0 = [d.c.ow.player.x, d.c.ow.player.y];
  d.press('down'); d.press('a'); d.tick();
  c.eq([d.c.ow.player.x, d.c.ow.player.y, !!d.c.ow.player.walk], [...p0, false], 'while it comes, the player cannot move');
  const exclEnd = tickUntil(d, () => !obj(d, 2).emote);
  c.ok(exclEnd >= 55 && exclEnd <= 60, 'the "!" stands 60 frames (the ROM emoticon: 4 + 4 + 52)', exclEnd);
  tickUntil(d, () => obj(d, 2).x === 77, 40); d.tick(4);
  shot(d, 'uv_route4_walking');
  const n = tickUntil(d, () => d.c.scene !== 'ow', 200);
  c.ok(n >= 0 && d.c.scene === 'deploy', 'it walks up to the player and the battle is handed off (PREPARATIONS)', d.c.scene);
  c.eq([d.c.ow.player.dir, obj(d, 2).x, obj(d, 2).y], ['up', 78, 3], 'it stopped beside the player; Ultra Violet does not turn the player (pokefirered: that line is commented out)');
  const p = d.c.pending;
  c.eq(p && [p.kind, p.trainer.id, p.trainer.obj, p.trainer.player, p.trainer.foe], ['trainer', 119, 2, [79, 3], [75, 3]], 'pending: a TRAINER battle with trainer 119 (object 2), the player at 79,3, the trainer from where it stood (75,3)');
  c.ok(d.fx.some((e) => e.type === 'storyBattle' && e.kind === 'trainer' && e.trainer === 119), 'effect storyBattle (kind trainer, trainer 119)');
  const v = d.view();
  c.ok(typeof v.header === 'string' && v.header.length > 2 && !!v.prepChips, 'the deploy screen names the ROM trainer and offers PREPARATIONS\' MAP and ITEMS', J([v.header, !!v.prepChips]));
  shot(d, 'uv_route4_deploy');
  // the battle: its ROM party and lines
  for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right');
  d.press('a');
  c.eq(d.c.scene, 'battle', 'BEGIN: the battle');
  const st = G.C.stage(d.c), uv = G.regions[ZONE].kit.rom, tr = readFrlgTrainer(uv, G.regions[ZONE].pack, 119);
  c.eq(st.game.units.filter((u) => u.side === 1).map((u) => [u.species, u.level]), tr.party.map((m) => [m.species, m.level]), 'the foes are trainer 119\'s ROM party', J(tr.party.map((m) => [m.species, m.level])));
  const lines = frlgTrainerLines(uv, 119, p.trainer.at, 0, '');
  c.ok(st.game.env.intro.length === 1 && st.game.env.intro[0].text === lines.intro.split('{PLAYER}').join(st.game.env.intro[0].text.includes('{PLAYER}') ? '{PLAYER}' : d.c.me && d.c.me.name || st.game.env.intro[0].text), 'its ROM intro line opens the battle (the camera on it)', J(st.game.env.intro.map((x) => x.text)));
  tickUntil(d, () => d.c.inner && d.c.inner.intro, 30); d.tick(20);
  shot(d, 'uv_route4_battle_intro');
  const money0 = d.c.run.money | 0;
  // fight it (the suite's player)
  const r = fightOn(d);
  c.eq(r, 'won', 'the battle is won');
  c.ok(d.fx.some((e) => e.type === 'won' && e.kind === 'trainer'), 'effect won (kind trainer)');
  c.ok((d.c.run.money | 0) > money0, 'its ROM prize is paid', J([money0, d.c.run.money]));
  c.eq(d.c.run.cleared, 11, 'a trainer outside the stages clears no stage');
  c.ok(flagGet(d.S(), M.ops.trainerFlag(119)), 'its ROM trainer flag is set: beaten for good');
  c.eq([d.c.scene, d.c.ow && d.c.ow.music === map0], ['ow', true], 'back in the overworld, the map\'s music again');
  shot(d, 'uv_route4_after');
  // no rematch: it never spots the player again, talking to it gives its after-battle line and no battle
  { const t2 = obj(d, 2); d.c.ow.player.x = t2.x + 2; d.c.ow.player.y = t2.y; } d.tick(120);
  c.ok(!d.c.ow.sight && d.c.scene === 'ow', 'beaten: standing in its line again, it does not spot the player');
  const tr7 = obj(d, 2); d.c.ow.player.x = tr7.x + 1; d.c.ow.player.y = tr7.y; d.c.ow.player.dir = 'left';
  const nb = d.fx.filter((e) => e.type === 'storyBattle').length;
  d.press('a'); d.tick(10);
  c.ok(d.c.scene === 'ow' && !!d.c.ow.msg && d.fx.filter((e) => e.type === 'storyBattle').length === nb, 'beaten: talking to it shows its ROM line after the battle, no battle', J(d.c.ow.msg && d.c.ow.msg.addr));
  shot(d, 'uv_route4_after_talk');
  won = d;
}

/* ---- 4. a trainer battle LOST: no flag, the trainer is calm where you stand (no endless re-spot), talking fights it again ---- */
if (hasUv) {
  const { d, M } = standAt(ZONE, 11, 3, 22, 76, 3, 'left', { level: 2 });
  // (merge v1.1.0) trainer 119 is Route 4's object 2 at 75,3 facing right (Route 24's trainer 123 is a stage's now): the player stands right beside it, in its line
  d.tick(200);
  c.eq([d.c.scene, d.c.pending && d.c.pending.trainer && d.c.pending.trainer.id], ['deploy', 119], 'Route 4 object 2 (trainer 119) spots the player beside it and the battle comes');
  const r = concede(d);
  c.eq(r, 'lost', 'a level-2 party that only ends its turns loses', r);
  shot(d, 'uv_route4_lost');
  for (let i = 0; i < 12 && d.c.scene === 'lost' && !(d.view().menu); i++) d.press('a');
  d.press('down');                                     // BACK
  d.press('a');
  c.eq(d.c.scene, 'ow', 'BACK: the overworld again, where the battle was');
  c.ok(!flagGet(d.S(), M.ops.trainerFlag(119)), 'lost: the trainer\'s flag is NOT set');
  d.tick(200);
  c.ok(!d.c.ow.sight && d.c.scene === 'ow', 'lost: the trainer stays calm where the player stands (no endless re-spot)');
  d.c.ow.player.dir = 'left';
  d.press('a'); d.tick(5);
  c.eq(d.c.scene, 'deploy', 'talking to it again starts the battle again');
}

/* ---- 5. the schema-8 save of a trainer battle; a schema-7 save still reads ---- */
if (hasUv) {
  const { d } = standAt(ZONE, 11, 3, 22, 79, 3, 'up');   // (merge v1.1.0) Route 4's trainer 119 (section 3)
  d.tick(200);
  for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right');
  d.press('a');
  d.tick(30);
  const rec = G.C.saveRecord(d.c);
  c.ok(rec && rec.record && rec.record.battle && rec.record.battle.kind === 'trainer' && rec.record.battle.trainer.id === 119, 'mid-battle the save holds the trainer battle (kind trainer, its spec)', J(rec && rec.record && rec.record.battle && rec.record.battle.kind));
  const text = P.encodeSave(rec.record.run, rec.record.battle, 1);
  c.eq(JSON.parse(text).v, P.SAVE_SCHEMA, 'encodeSave writes today\'s schema (' + P.SAVE_SCHEMA + '; schema 8 brought the trainer battle)');
  const R = G.regions[ZONE], dec = P.decodeSave(R.pack, text, R.story.stages.length, G.saveWorld);
  c.ok(!!dec && dec.battle && dec.battle.kind === 'trainer', 'it decodes (schema 8)');
  const d2 = makeDriver(G, 9, ZONE); d2.c = G.C.init({ seed: 9, saved: dec }); d2.press('a');
  c.eq(d2.c.scene, 'battle', 'CONTINUE resumes the trainer battle');
  c.eq(G.C.stage(d2.c).game.units.filter((u) => u.side === 1).length, G.C.stage(d.c).game.units.filter((u) => u.side === 1).length, 'the same foes');
  const bad = JSON.parse(text); bad.battle.trainer.foe = bad.battle.trainer.player.slice();
  c.eq(P.decodeSave(R.pack, JSON.stringify(bad), R.story.stages.length, G.saveWorld), null, 'a trainer spec whose cells coincide is refused');
  const v7 = JSON.parse(text); v7.v = 7; v7.battle = null;
  const d7 = P.decodeSave(R.pack, JSON.stringify(v7), R.story.stages.length, G.saveWorld);
  c.ok(!!d7 && d7.migrated, 'a schema-7 save (no trainer battle) is read and migrated to 8');
}

/* ---- 6. a STAGE trainer spots the player only when its stage is open, and hands that stage off (no double battle) ---- */
{
  // SoulGold Route 30 (0.12): object 4 is trainer 775, a route30 trainer (stage 2 in the schema-8 order: the friend's battle is stage 0; a v4 save's
  // cleared counts one more after migrateOrder); object 2 (Joey) is hidden by the ROM's own flag 885 here and
  // object 7 (trainer 497) has two objects standing in its line
  const a = standAt(JOHTO, 0, 0, 12, 0, 0, 'down');
  const ka = placeInSight(a.d, a.M, 4);
  a.d.tick(150);
  c.ok(ka > 0 && !a.d.c.ow.sight && a.d.c.scene === 'ow', 'Johto, cleared 0: trainer 775 (stage route30 not open yet) does not spot the player in its line', ka);
  const b = standAt(JOHTO, 1, 0, 12, 0, 0, 'down', { pick: 1 });
  const kb = placeInSight(b.d, b.M, 4);
  b.d.c.ow.player.dir = 'left';
  b.d.tick();
  c.ok(kb > 0 && !!b.d.c.ow.sight && b.d.c.ow.sight.trainer === 775, 'Johto, cleared 1: trainer 775 spots the player', J([kb, b.d.c.ow.sight]));
  c.eq(b.d.c.ow.music, encounterSong(G.kit.rom, 775), 'with its ROM encounter music');
  shot(b.d, 'sg_route30_spotted');
  untilHandOff(b.d);
  c.eq(b.d.c.ow.player.dir, 'up', 'SoulGold (the Emerald engine) turns the player to face the trainer');
  c.eq([b.d.c.scene, b.d.c.pending && b.d.c.pending.kind, b.d.c.pending && b.d.c.pending.stage], ['deploy', 'story', 2], 'and hands off ITS STAGE (route30, all three of its trainers), not a second battle');
  const rb = fightOn(b.d);
  c.eq(rb, 'won', 'the route30 stage is won');
  c.ok([322, 497, 775].every((t) => flagGet(b.d.S(), b.M.ops.trainerFlag(t))), 'every trainer of the stage is beaten (flags 322, 497, 775): none of them spots or battles again');
  if (b.d.c.scene === 'ow') { placeInSight(b.d, b.M, 4); b.d.tick(60); c.ok(!b.d.c.ow.sight, 'trainer 775 does not spot the player again'); }
  // Sprout Tower 1F (24.2): Sage object 4 (trainer 577, no stage) at 1,2 facing down, range 1
  const sp = standAt(JOHTO, 3, 24, 2, 1, 3, 'up', { pick: 1 });   // (its Gastly is immune to a Chikorita party's Normal moves: a Fire starter)
  sp.d.tick();
  c.ok(!!sp.d.c.ow.sight && sp.d.c.ow.sight.trainer === 577, 'Sprout Tower: Sage 577 (no stage) spots the player below him');
  shot(sp.d, 'sg_sprout_sage_spotted');
  tickUntil(sp.d, () => sp.d.c.scene !== 'ow', 400);
  c.eq([sp.d.c.scene, sp.d.c.pending && sp.d.c.pending.kind, sp.d.c.pending && sp.d.c.pending.trainer.id], ['deploy', 'trainer', 577], 'and is fought where he stands (a trainer battle)');
  shot(sp.d, 'sg_sprout_sage_deploy');
  const r = fightOn(sp.d);
  c.eq(r, 'won', 'the Sage is beaten');
  c.ok(flagGet(sp.d.S(), sp.M.ops.trainerFlag(577)), 'his ROM flag (SoulGold\'s trainer flag range) is set');
  if (sp.d.c.scene === 'ow') { sp.d.c.ow.player.x = 1; sp.d.c.ow.player.y = 3; sp.d.tick(100); }
  c.ok(sp.d.c.scene === 'ow' && !sp.d.c.ow.sight, 'and he never spots the player again', sp.d.c.scene);
  // Sprout Tower 2F (24.3): Sages 491 / 222 are stage sprout2's (stage 4): open at cleared 3 (v4) -> 4
  const s3 = standAt(JOHTO, 3, 24, 3, 0, 0, 'up');
  const k3 = placeInSight(s3.d, s3.M, 1);
  untilHandOff(s3.d, 200);
  c.eq([k3 > 0, s3.d.c.scene, s3.d.c.pending && s3.d.c.pending.kind, s3.d.c.pending && s3.d.c.pending.stage], [true, 'deploy', 'story', 4], 'Sprout Tower: Sage 491 spots the player and hands off stage sprout2');
  // Sprout Tower 3F (24.4): the Sages are stage sprout3's, whose battle beat (Elder Li) waits on the rival's scene: before it they do not look
  const s4 = standAt(JOHTO, 4, 24, 4, 0, 0, 'up');
  s4.d.S().seen = s4.d.S().seen.filter((x) => x !== 'sprout-rival');      // (the settled run played it headless: as before it)
  const k4 = placeInSight(s4.d, s4.M, 2);
  s4.d.tick(120);
  c.ok(k4 > 0 && !s4.d.c.ow.sight && s4.d.c.scene === 'ow', 'Sprout Tower 3F before the rival\'s scene: Sage 803 (stage sprout3, Elder Li\'s beat not ready) does not look', J([k4, s4.d.c.scene]));
  s4.d.S().seen.push('sprout-rival');
  s4.d.tick(2);
  c.ok(!!s4.d.c.ow.sight && s4.d.c.ow.sight.trainer === 803, 'after the rival\'s scene: Sage 803 spots the player');
  // Violet Gym (3.5): a gym trainer of Falkner's stage spots the player; the stage is won through him, and Falkner's own beat (the badge) still runs
  const vg = standAt(JOHTO, 5, 3, 5, 0, 0, 'up', { pick: 1 });
  const gi = vg.d.c.ow.objs.filter((o) => o.tt === 1 && o.range > 0 && vg.M.town.sightBattle(o)).map((o) => o.id).find((id) => placeInSight(vg.d, vg.M, id) > 0);
  vg.d.tick(2);
  c.ok(gi !== undefined && !!vg.d.c.ow.sight, 'Violet Gym: gym trainer (object ' + gi + ') spots the player', J(vg.d.c.ow.sight));
  untilHandOff(vg.d);
  c.eq([vg.d.c.scene, vg.d.c.pending && vg.d.c.pending.stage], ['deploy', 6], 'and hands off Falkner\'s stage (violet-gym, stage 6)');
  const rv = fightOn(vg.d);
  c.eq(rv, 'won', 'the Violet Gym stage is won');
  c.ok(vg.d.fx.some((e) => e.type === 'storyBeat' && e.beat === 'falkner') && vg.d.S().seen.includes('falkner'), 'Falkner\'s battle beat ran (headless: the badge, the TM) though his gym trainer started the battle');
}

/* ---- 7. Viridian Forest, Route 3, Mt. Moon (Ultra Violet): their trainers see as the ROM says. These maps are world-map stages, not a walked
 *      chapter (story.beats.kanto-uv.json walk: false), so in play they are fought from the world map; the sight works on any ROM map ---- */
if (hasUv) {
  const R = G.regions[ZONE], M = R.storyMode;
  for (const [g, n, label] of [[1, 0, 'Viridian Forest'], [3, 21, 'Route 3'], [1, 1, 'Mt. Moon 1F']]) {
    let m = null; try { m = R.world.map(g, n); } catch (_e) { m = null; }
    if (!m) { c.ok(false, label + ': map ' + g + '.' + n + ' loads'); continue; }
    const tr = m.events.objects.filter((o) => (o.trainerType === 1 || o.trainerType === 3) && M.town.sightBattle({ script: (o.script >>> 0) - 0x08000000 }));
    c.ok(tr.length > 0, label + ': ' + tr.length + ' ROM trainers with a trainerbattle and a sight range', J(tr.map((o) => [o.localId, o.x, o.y, o.facing, o.trainerRange])));
    let seen = 0;
    for (const o of tr) {
      const S = M.freshStory(1);
      const DX = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }[o.facing] || [0, 1];
      for (let k = Math.max(1, o.trainerRange); k >= 1; k--) {
        const x = o.x + DX[0] * k, y = o.y + DX[1] * k;
        if (!m.inside(x, y) || m.collision[y * m.width + x]) continue;
        const ow = M.town.enter(S, { map: { group: g, num: n }, x, y, dir: 'down' }, { fadeIn: false });
        const oo = ow.objs.find((q) => q.id === o.localId);
        if (M.town.sightDistance(ow, oo, oo.dir) === k) { seen++; break; }
      }
    }
    c.ok(seen >= Math.ceil(tr.length / 2), label + ': the player in a trainer\'s line within its range is seen (' + seen + ' of ' + tr.length + ' trainers checked on an open tile of their line)');
  }
  // the FireRed camera: a trainer facing south more than 2 tiles away is shown by scrolling up to it and back
  let found = null;
  for (const mi of R.world.maps ? R.world.maps() : []) {
    let m = null; try { m = R.world.map(mi.group, mi.num); } catch (_e) { continue; }
    for (const o of m.events.objects) {
      if (o.trainerType !== 1 || o.facing !== 'down' || o.trainerRange < 4 || !M.town.sightBattle({ script: (o.script >>> 0) - 0x08000000 })) continue;
      const y = o.y + 4; if (!m.inside(o.x, y)) continue;
      let clear = true; for (let k = 1; k <= 4; k++) if (m.collision[(o.y + k) * m.width + o.x]) clear = false;
      if (clear) { found = { g: mi.group, n: mi.num, o }; break; }
    }
    if (found) break;
  }
  if (found) {
    const { d, S: S0, M: M0 } = standAt(ZONE, 11, found.g, found.n, found.o.x, found.o.y + 4, 'up');
    d.c.ow.area = null;
    const tid = M0.town.sightBattle(obj(d, found.o.localId)).trainer;
    delete d.S().flags[M0.ops.trainerFlag(tid)];                    // (a stage trainer already beaten in this settled run: fight it again for the check)
    const tr = obj(d, found.o.localId);
    const cnt = (n) => { let up = 0; for (let i = 0; i < n; i++) { d.tick(); if (d.c.ow.cam.y < up) up = d.c.ow.cam.y; } return up; };
    d.tick();
    const top = d.c.ow.sight ? cnt(40) : 0;
    c.ok(d.c.ow.sight !== undefined && top <= -2, 'Ultra Violet: a trainer 4 tiles above, facing down: the camera scrolls up to it (' + top + ' tiles) before the "!"', J([found.g + '.' + found.n, found.o.localId, top]));
    shot(d, 'uv_camera_up');
    tickUntil(d, () => !d.c.ow.sight || d.c.scene !== 'ow', 400);
    c.eq(d.c.ow ? [d.c.ow.cam.x, d.c.ow.cam.y] : [0, 0], [0, 0], 'and back down to the player');
  } else c.ok(true, 'NOTE: no south-facing Ultra Violet trainer with range >= 4 and a clear line was found for the camera check');
}

/* ---- 8. sight is off in a Chronicle replay and before the run has a Pokemon ---- */
{
  const R = G.regions[JOHTO], M = R.storyMode;
  const d = makeDriver(G, 3, JOHTO);
  d.c = G.C.init({ seed: 3 });
  const S = M.freshStory(1);
  d.c.pre = { S }; d.c.ow = M.town.enter(S, { map: { group: 0, num: 12 }, x: 23, y: 28, dir: 'left' }, { fadeIn: false }); d.c.scene = 'ow';
  d.tick(60);
  c.ok(!d.c.ow.sight, 'no run yet (no Pokemon): no trainer spots the player');
}

/* ---- 9. (TACTICS_BROWSER=1) the page on a phone (390 x 844, touch, headless + muted): a Johto run saved beside Sprout Tower's Sage 577 CONTINUEs,
 *      the Sage spots the player ("!"), the trainer battle's PREPARATIONS come, BEGIN opens it with his ROM line ---- */
if (process.env.TACTICS_BROWSER === '1') {
  const R = G.regions[JOHTO], sp = R.story.starters[1].species;
  const run = { starter: sp, roster: [P.newMember(R.pack, sp, 40), P.newMember(R.pack, sp, 40)], cleared: 3, at: R.region.nodes[0].id, bag: {}, region: JOHTO };
  const d = makeDriver(G, 7, JOHTO);
  d.c = G.C.init({ seed: 7, saved: P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), R.story.stages.length, G.saveWorld) });
  d.press('a'); d.card();
  d.S().at = { map: { group: 24, num: 2 }, x: 1, y: 3, dir: 'up' };      // Sprout Tower 1F, right below Sage 577 (range 1, facing down)
  const rec = G.C.saveRecord(d.c), text = P.encodeSave(rec.record.run, null, Date.now());
  const { withBrowser } = await import('./headless_cdp.mjs');
  const { startServer, stopServer, reapLeaks, BASE, CDP0, sleep } = await import('./pokemonTactics_lib.mjs');
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      const H = 'window.__tacticsHub', ev = (x) => page.eval(x);
      const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=7'); return page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); };
      await boot();
      await ev(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${J(text)}); 1`);
      c.eq(await boot(), 'ready', 'browser (phone): the page boots with the saved run');
      await ev(`${H}.pause(true)`);
      const rows = (await ev(`${H}.cview()`)).title.menu.rows.map((r) => r.id), cur = (await ev(`${H}.cview()`)).title.menu.cursor;
      c.eq(rows[cur], 'continue', 'browser (phone): the title offers CONTINUE first', J(rows));
      await ev(`${H}.press('a')`);
      let saw = null;
      for (let i = 0; i < 400 && !saw; i++) {
        const st = await ev(`(() => { const c = ${H}.campaign(); return { scene: c.scene, sight: c.ow && c.ow.sight, map: c.ow && c.ow.map, emote: c.ow && (c.ow.objs.find((o) => o.id === 4) || {}).emote }; })()`);
        if (st.scene === 'card') await ev(`${H}.press('a')`);
        if (st.sight && st.emote) saw = st; else await ev(`${H}.tick(1)`);
      }
      c.ok(!!saw && saw.sight.trainer === 577 && saw.emote.e === '!', 'browser (phone): CONTINUE in Sprout Tower, and Sage 577 spots the player ("!" over him)', J(saw));
      await ev(`${H}.tick(10)`);
      await page.screenshot(path.join(shots, 'phone_sprout_spotted.png'));
      let sc = '';
      for (let i = 0; i < 200 && sc !== 'deploy'; i++) { await ev(`${H}.tick(2)`); sc = await ev(`${H}.campaign().scene`); }
      c.eq([sc, await ev(`(${H}.campaign().pending || {}).kind`)], ['deploy', 'trainer'], 'browser (phone): the trainer battle\'s PREPARATIONS (kind trainer)');
      await page.screenshot(path.join(shots, 'phone_sprout_deploy.png'));
      for (let g = 0; g < 20 && (await ev(`${H}.campaign().cur`)) !== (await ev(`${H}.campaign().run.roster.length`)); g++) await ev(`${H}.press('right')`);
      await ev(`${H}.press('a')`);
      for (let i = 0; i < 40; i++) await ev(`${H}.tick(2)`);
      c.eq(await ev(`${H}.campaign().scene`), 'battle', 'browser (phone): BEGIN: the battle');
      await page.screenshot(path.join(shots, 'phone_sprout_battle.png'));
      const errs = page.errors.concat(page.console.filter((m) => m.type === 'error').map((m) => 'console.error: ' + m.text));
      c.eq(errs, [], 'browser (phone): no page errors');
    });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}

c.ok(fs.readdirSync(shots).filter((f) => f.endsWith('.png')).length >= 6, 'frames written to ' + shots);
c.finish();
