// tools/pokemonTactics_story_walk_test.mjs -- KANTO PLAYED ON FOOT, VIRIDIAN TO CERULEAN: every chapter after the Pokedex is walked in the ROM's own
// overworld and every stage of it is met where the ROM puts it -- the Route 22 rival on Route 22 (the ROM's coord event, var 0x4054), the forest's
// trainers in Viridian Forest, Liam and Brock in the gym (their ROM intro box shown in the field before the hand-off), Route 3's trainers, Mt. Moon's
// trainers, Miguel's coord event and the fossil the player picks -- with no world-map stage fought and no chapter skipped; the item-gift lines name
// the pocket (the ROM's own std strings: checkitemtype -> bufferstdstring); a step-trigger battle refused (NOT YET) puts the player back off the tile.
// The roster is three members at level 30 (newMember): this suite checks the story's flow, not the difficulty (tools/pokemonTactics_*_test cover that).
//   node tools/pokemonTactics_story_walk_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('story walk');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const P = await tmod('progress.js');
const { romText } = await tmod('story.js');
const R = G.regions[ZONE], M = R.storyMode, W = R.world, B = M.B, ops = M.ops, rom = R.kit.rom;
const OUT = outDir('story-walk');
const d = makeDriver(G, 7);
const shot = (n) => { const r = d.render(); writePNG(path.join(OUT, n + '.png'), 480, 320, scaleRGBA(240, 160, r.rgba, 2).rgba); };
const sid = (i) => (R.story.stages[i] ? R.story.stages[i].id : String(i));
// what the player sees: every message box (its ROM address and its lines), the cards, the scenes
const boxes = [];
const look = () => { const v = d.c.scene === 'ow' && d.c.ow ? d.view().ow : null; if (v && v.msg) { const k = v.msg.addr + '|' + v.msg.screen.lines.join('/'); if (!boxes.length || boxes[boxes.length - 1].k !== k) boxes.push({ k, addr: v.msg.addr, lines: v.msg.screen.lines.slice(), at: d.where() }); } };
// (merge: story + ow-sight) a trainer that SPOTS the player while it walks up ends the walk in the hand-off: the talk reads the scene it ended in
{ const talk0 = d.talk; d.talk = (...a) => { const r = talk0(...a); return r === 'scene' && d.c.scene !== 'ow' ? d.c.scene : r; }; }
const t0 = d.tick, p0 = d.press;
d.tick = (n = 1, held = null) => { for (let i = 0; i < n; i++) { t0(1, held); look(); } };
d.press = (a) => { const r = p0(a); look(); return r; };
const scenes = [];
const ev = (type) => d.fx.filter((e) => e.type === type);
/** fight the stage waiting on the deploy screen (a TIME UP retreat is met again by talking / stepping, up to 3 times) */
function fight(again) {
  for (let t = 0; t < 3; t++) { const r = d.fight(); if (r === 'won') return 'won'; if (r !== 'retreated' || !again) return r; d.scene(); again(); }
  return 'retreated';
}
/** (merge: story + ow-sight) do `act` (a walk, an exit, a talk); a trainer OUTSIDE the stages that spots the player on the way (battle kind
 *  'trainer', RULES.md "Trainers who spot you") is fought where it stands, then `act` again. -> act's result */
const sideTrainers = [];
function past(act) {
  for (let t = 0; t < 6; t++) {
    const r = act();
    if (!(d.c.scene === 'deploy' && d.c.pending && d.c.pending.kind === 'trainer')) return r;
    sideTrainers.push(d.c.pending.trainer); const f = d.fight(); if (f !== 'won') return 'side-' + f; d.scene();
  }
  return 'side-trainers';
}
const stageOrder = [];
const watch = () => { for (const e of ev('storyBattle')) if (e.stage >= 0 /* (merge) -1: a trainer outside the stages (ow-sight) */ && !stageOrder.includes(e.stage)) stageOrder.push(e.stage); };

// a run that has won the lab battle (schema 8), its story settled on CONTINUE: the old man's chapter
const run = { starter: 4, roster: [4, 25, 16].map((s) => P.newMember(R.pack, s, 30)), cleared: 1, at: 'viridian', bag: {}, region: ZONE };
d.c = G.C.init({ seed: 7, saved: P.decodeSave(R.pack, J({ v: P.SAVE_SCHEMA, kind: 'tactics.campaign', run, battle: null, at: 1 }), G.story.stages.length, G.saveWorld) });
d.press('a');
c.eq([d.c.scene, d.S().chapterId], ['card', 'old-man'], 'CONTINUE after the lab: the old man\'s chapter card (the parcel and the Pokedex settled)');
d.card();
c.ok(d.where().startsWith('3.1 '), 'the chapter is walked in Viridian City', d.where());

// 1. Route 22: the rival meets the player where the ROM puts him (var 0x4054 == 1 after the Pokedex), before the forest
c.eq(d.S().vars[0x4054], 1, 'the ROM\'s Route 22 var is 1 (the rival waits there)');
c.eq(d.exit('left'), 'map', 'west out of Viridian onto Route 22 (walkable in this chapter)');
c.ok(d.where().startsWith('3.41 '), 'on Route 22', d.where());
const rc = W.map(3, 41).events.coords[0];
d.walk(rc.x + 1, rc.y); d.go(rc.x, rc.y);
c.eq(d.scene(), 'deploy', 'the rival\'s scene plays and hands his battle to its stage');
c.eq(d.c.pending && sid(d.c.pending.stage), 'route22-rival', 'the stage is the Route 22 rival\'s (stage 2 of the order)');
watch();
c.eq(fight(null), 'won', 'the Route 22 rival is beaten');
d.scene();
c.ok((d.S().vars[0x4054] | 0) >= 2, 'the ROM\'s script moved var 0x4054 on after the battle', d.S().vars[0x4054]);
c.eq([d.c.scene, d.S().chapterId], ['card', 'forest'], 'the old man and the rival done: Viridian Forest\'s chapter card, in the overworld');
scenes.push('forest'); d.card();
c.ok(d.where().startsWith('3.41 '), 'the forest\'s chapter goes on from where the rival was met (Route 22 is in its area: no jump)', d.where());

// 2. Viridian Forest, walked: Viridian -> Route 2 -> the south gate -> the forest; its two stages from its trainers
d.exit('right'); c.ok(d.where().startsWith('3.1 '), 'back east into Viridian', d.where());
c.eq(d.exit('up'), 'map', 'north onto Route 2');
c.ok(d.travel(1, 0, 4), 'through the south gate into Viridian Forest', d.where());
shot('forest');
c.eq(d.talk(3), 'deploy', 'the forest\'s first trainer hands off to his stage'); watch();
c.eq(sid(d.c.pending.stage), 'forest-east', 'the stage is forest-east');
c.eq(fight(() => d.talk(3)), 'won', 'forest-east won'); d.scene();
d.fx.length = 0;
// (merge: story + ow-sight) a forest trainer with no stage is no longer refused (NO BATTLE HERE): it is fought where it stands (battle kind
// 'trainer', RULES.md "Trainers who spot you"), then the forest goes on
c.eq(d.talk(9), 'deploy', 'a forest trainer with no stage: its battle is handed off where it stands (ow-sight), not refused');
c.eq(d.c.pending && d.c.pending.kind, 'trainer', 'the battle is kind trainer (no stage)');
c.eq(d.fight(), 'won', 'the forest trainer outside the stages won'); d.scene();
c.eq(d.talk(5), 'deploy', 'the north trainer hands off to the second stage'); watch();
c.eq(fight(() => d.talk(5)), 'won', 'forest-north won'); d.scene();
c.eq([d.c.scene, d.S().chapterId], ['card', 'pewter'], 'both forest stages won: Pewter\'s chapter card, still in the forest');
d.card();
c.ok(d.where().startsWith('1.0 '), 'Pewter\'s chapter goes on in the forest (its area holds the forest: the player walks out)', d.where());

// 3. Pewter: out through the north gate, the gym (Liam's ROM intro in the field first), Brock, TM39 into the TM CASE, the Running Shoes
c.ok(d.travel(15, 3, 4), 'to the north gate', d.where());
c.eq(d.enter(W.map(15, 3).events.warps[3]), 'map', 'out onto Route 2 north');
c.eq(d.exit('up'), 'map', 'north into Pewter City'); c.ok(d.where().startsWith('3.2 '), 'in Pewter', d.where());
const gi = W.map(3, 2).events.warps.findIndex((w) => w.destGroup === 6 && w.destNum === 2);
c.eq(d.door(gi), 'map', 'into the gym');
const liamObj = W.map(6, 2).events.objects.find((o) => o.localId === 2), liamTb = ops.args(rom, liamObj.script - 0x08000000);
c.eq(liamTb && liamTb.name, 'trainerbattle', 'Liam\'s object script starts with his trainerbattle');
boxes.length = 0;
c.eq(d.talk(2), 'deploy', 'Liam hands off to his stage'); watch();
c.ok(boxes.some((b) => b.addr === liamTb.a[0].intro), 'Liam\'s ROM intro line was shown in the field before the battle (the trainer\'s approach)', J(boxes.map((b) => b.addr)));
c.eq(sid(d.c.pending.stage), 'pewter-liam', 'the stage is Liam\'s');
c.eq(fight(() => d.talk(2)), 'won', 'Liam won'); d.scene();
c.eq(d.talk(1), 'deploy', 'Brock hands off to his stage'); watch();
c.eq(fight(() => d.talk(1)), 'won', 'Brock won');
boxes.length = 0;
d.scene();
// the gift line: {PLAYER} put the {STR_VAR_2} in the {STR_VAR_3} -- STR_VAR_3 is the pocket's std string (TM39's pocket 4 -> std 0x1B)
const u32 = (o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
const pocketStd = romText(rom, u32(ops.stdStrings + 4 * 0x1b) - 0x08000000);
c.ok(pocketStd.length > 0, 'the ROM\'s std string 0x1B (the TM pocket) reads', pocketStd);
c.ok(boxes.some((b) => b.lines.join(' ').includes(pocketStd)), 'Brock\'s TM line names the pocket (STR_VAR_3 is the ROM\'s pocket string, not empty)', J(boxes.map((b) => b.lines.join(' / '))));
c.eq(ops.itemPocket(rom, 327), 4, 'checkitemtype: TM39 is in pocket 4 (the item record\'s pocket byte)');
c.eq(d.door(0), 'map', 'out of the gym');
const sc = W.map(3, 2).events.coords[4];
d.walk(sc.x, sc.y);
c.eq([d.c.scene, d.S().chapterId], ['card', 'mt-moon'], 'the Running Shoes scene ends Pewter: Mt. Moon\'s chapter card');
c.ok(d.S().seen.includes('running-shoes'), 'the Running Shoes beat was seen');
d.card();

// 4. Route 3 and Mt. Moon, walked; Miguel's coord event refused before its stage, then fought; the fossil picked by the player
c.eq(past(() => d.exit('right')), 'map', 'east onto Route 3');
c.eq(past(() => d.talk(8)), 'deploy', 'a Route 3 trainer (west) hands off to his stage'); watch();
c.eq(fight(() => d.talk(8)), 'won', 'route3-west won'); d.scene();
c.eq(past(() => d.talk(4)), 'deploy', 'a Route 3 trainer (east) hands off to his stage'); watch();
c.eq(sid(d.c.pending.stage), 'route3-east', 'the stage is route3-east');
c.eq(fight(() => d.talk(4)), 'won', 'route3-east won (its deploy cell is no longer shut in below the ledges)'); d.scene();
c.eq(past(() => d.exit('up')), 'map', 'north onto Route 4');
c.ok(past(() => d.travel(1, 1, 3)), 'into Mt. Moon', d.where());
c.ok(true, '(merge: ow-sight) trainers outside the stages fought on the way: ' + J(sideTrainers));
// Miguel before Mt. Moon 1F is won: his coord event is refused and the player is put back off the tile (the way past stays shut)
{
  const snap = structuredClone(d.c), nfx = d.fx.length;
  c.ok(d.travel(1, 3, 6), 'down to B2F', d.where());
  const mc = W.map(1, 3).events.coords[0];
  d.walk(mc.x, mc.y + 1); d.go(mc.x, mc.y); d.scene();
  c.ok(ev('storyRefused').some((e) => sid(e.stage) === 'mtmoon-b2f'), 'Miguel before Mt. Moon 1F: refused (NOT YET)');
  c.ok(d.c.ow.player.x !== mc.x || d.c.ow.player.y !== mc.y, 'the player is put back off Miguel\'s trigger tile', d.where());
  c.ok(!d.S().flags[0x232], 'no fossil taken past a refused Miguel');
  d.c = snap; d.fx.length = nfx;
}
c.eq(d.talk(6), 'deploy', 'a Mt. Moon 1F trainer hands off to his stage'); watch();
c.eq(fight(() => d.talk(6)), 'won', 'mtmoon-1f won (every foe reachable from the deploy cells)'); d.scene();
c.ok(d.travel(1, 3, 6), 'down to B2F', d.where());
{
  const mc = W.map(1, 3).events.coords[0];
  d.walk(mc.x, mc.y + 1); d.go(mc.x, mc.y);
  c.eq(d.scene(), 'deploy', 'Miguel\'s coord event plays and hands his battle off'); watch();
  c.eq(sid(d.c.pending.stage), 'mtmoon-b2f', 'the stage is mtmoon-b2f');
  c.eq(fight(() => { d.step('down'); d.go(mc.x, mc.y); d.scene(); }), 'won', 'Miguel won'); d.scene();
}
shot('miguel_after');
c.eq(d.talk(1, (ch) => (ch.kind === 'yesno' ? 0 : ch.cur)), 'card', 'the player picks a fossil (the ROM\'s YES / NO) and Mt. Moon\'s chapter ends');
c.ok(d.S().flags[0x232], 'the ROM\'s fossil flag (0x232) is set');
c.ok(Object.keys(d.S().items).length >= 2, 'the fossil is in the story bag', J(d.S().items));
c.eq(d.S().chapterId, 'cerulean', 'Cerulean\'s chapter');
d.card();
c.ok(d.where().startsWith('1.3 '), 'the Cerulean chapter goes on in Mt. Moon (its area holds the cave and Route 4: the player walks out)', d.where());

// 5. the whole road: no world-map stage, every stage in the manifest's order, each from the overworld
c.eq(stageOrder.map(sid), ['route22-rival', 'forest-east', 'forest-north', 'pewter-liam', 'pewter-brock', 'route3-west', 'route3-east', 'mtmoon-1f', 'mtmoon-b2f'], 'every stage was met in the overworld, in the manifest\'s order');
c.eq(d.c.run.cleared, 10, '10 stages won');
c.ok(!d.fx.some((e) => e.type === 'storyStop'), 'no ROM command the VM does not know was met');
for (const id of ['forest', 'pewter', 'mt-moon']) c.ok(d.S().done.includes(id), 'chapter ' + id + ' is done on its ROM condition');
shot('end');
c.finish();
