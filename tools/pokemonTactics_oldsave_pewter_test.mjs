// tools/pokemonTactics_oldsave_pewter_test.mjs -- THE PEWTER FIX ON A SAVE THE OLD GAME REALLY WROTE (1.1.8, the audit: "the Pewter fix was only
// tested on rebuilt saves"). The owner (v1.0.3): "I got the bolderbadge and the guyu blocking to cerulean is still bringin me to brock".
// v1.0.4 (8b4200d9) repairs, on CONTINUE, a save whose Brock win lost his ROM continue script (var 0x406C still 0); story_pewter_test.mjs (f) checks
// that on a save it BUILDS with today's code. Here the save is written by v1.0.3 ITSELF: its code (git archive of 8b4200d9^, the commit before the
// fix) beats Brock after a reload in the middle of his battle -- one of the paths that lost the script -- and writes the page's save text. Today's
// build reads that text, CONTINUE settles the story past Brock (his continue script, then the Running Shoes scene: 0x406C 2, Pewter done), and
// Pewter's east exit is walked: the gym guide stays away. Nothing is written to the repo: the old code goes to a temp folder (SKIP when this clone has no 8b4200d9^ or no Ultra Violet ROM).
//   node tools/pokemonTactics_oldsave_pewter_test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execSync } from 'node:child_process';
import { makeCounter, tmod, J, root } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('oldsave pewter (a save v1.0.3 wrote)');
const OLD = '8b4200d9^';
const has = spawnSync('git', ['-C', root, 'cat-file', '-e', OLD + '^{commit}']).status === 0;
const G = await buildStoryGame();
if (!has || !G) { console.log('SKIP: ' + (!has ? 'this clone has no ' + OLD + ' (git fetch --deepen)' : 'no Ultra Violet ROM')); c.finish(); process.exit(0); }

// 1. v1.0.3 writes the save
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tactics-v103-'));
execSync(`git -C "${root}" archive ${OLD} pokemonTactics pokemonarena tools | tar -x -C "${dir}"`);
fs.symlinkSync(path.join(root, 'gba'), path.join(dir, 'gba'));
const MAKE = `
import { tmod } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
const G = await buildStoryGame(), P = await tmod('progress.js'), { varRaw } = await tmod('script_vm.js'), { GAME_VERSION } = await tmod('version.js'), R = G.regions[ZONE];
const strong = () => [P.newMember(R.pack, 4, 40), P.newMember(R.pack, 7, 40)];
const run = { starter: 4, roster: strong(), cleared: 3, at: 'viridian-forest', bag: {}, region: ZONE };
const dec = P.decodeSave(R.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), G.story.stages.length, G.saveWorld);
const d = makeDriver(G, 10); d.c = G.C.init({ seed: 10, saved: dec }); d.press('a'); d.card();
const ws = R.world.map(3, 2).events.warps; d.door(ws.findIndex((w) => w.destGroup === 6 && w.destNum === 2));
d.talk(2); d.fight(); d.scene(); d.c.run.roster = strong(); d.talk(1);
for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right'); d.press('a');
for (let i = 0; i < 30; i++) d.tick();
const inBattle = d.c.scene;
const r = G.C.saveRecord(d.c), s = P.decodeSave(R.pack, P.encodeSave(r.record.run, r.record.battle, 1, r.record.after || null), G.story.stages.length, G.saveWorld);
const e = makeDriver(G, 10); e.c = G.C.init({ seed: 10, saved: s }); e.press('a'); e.card();
const st = G.C.stage(e.c), p = makePlayer(st.game);
for (let i = 0; i < 300000 && e.c.scene === 'battle'; i++) { const k = p.next(e.c.inner); if (k === null) break; if (k === 'tick') e.tick(); else e.press(k); }
for (let i = 0; i < 400 && e.c.scene === 'battle'; i++) e.tick();
const after = e.c.scene;
for (let i = 0; i < 200 && ['story', 'gain', 'loot', 'recruit', 'bond'].includes(e.c.scene); i++) e.press('a');
const r2 = G.C.saveRecord(e.c);
console.log(JSON.stringify({ version: GAME_VERSION, inBattle, after, scene: e.c.scene, var: varRaw(e.S(), 0x406c), cleared: e.c.run.cleared, text: P.encodeSave(r2.record.run, r2.record.battle, 1, r2.record.after || null) }));
`;
fs.writeFileSync(path.join(dir, 'tools', 'oldsave_make.mjs'), MAKE);
const out = spawnSync(process.execPath, [path.join(dir, 'tools', 'oldsave_make.mjs')], { cwd: path.join(dir, 'tools'), encoding: 'utf8', maxBuffer: 1 << 26 });
let made = null; try { made = JSON.parse(out.stdout.trim().split('\n').pop()); } catch (_e) { made = null; }
fs.rmSync(dir, { recursive: true, force: true });
c.ok(!!made, 'v1.0.3\'s own code ran and wrote a save', (out.stderr || '').slice(-400));
if (!made) { c.finish(); process.exit(1); }
c.eq([made.version, made.inBattle, made.after], ['1.0.3', 'battle', 'story'], 'v1.0.3: Brock\'s battle, saved and CONTINUEd in the middle, then won');
c.eq([made.var, made.cleared], [0, 5], 'v1.0.3 lost his ROM continue script on that path: the save it wrote has Brock beaten (cleared past him) and Pewter\'s var 0x406C still 0');

// 2. today's build reads that text
const P = await tmod('progress.js');
const { varRaw } = await tmod('script_vm.js');
const R = G.regions[ZONE], VAR = 0x406c;
const s = P.decodeSave(R.pack, made.text, G.story.stages.length, G.saveWorld);
c.ok(!!(s && s.run), 'today\'s build reads the save v1.0.3 wrote', J(s && Object.keys(s)));
const e = makeDriver(G, 12); e.c = G.C.init({ seed: 12, saved: s }); e.press('a'); e.card();
c.ok(varRaw(e.S(), VAR) >= 1 && e.fx.some((x) => x.type === 'storySettled'), 'CONTINUE repairs it: today\'s build settles the story past Brock (0x406C = ' + varRaw(e.S(), VAR) + ': his continue script and the Running Shoes scene after it)', J(e.fx.map((x) => x.type)));
if (e.c.scene === 'world') { e.node('pewter', (r) => r.id === 'story'); e.card(); }
if (e.c.scene === 'ow' && e.c.ow.map.group + '.' + e.c.ow.map.num !== '3.2') e.travel(3, 2);
c.ok(e.c.scene === 'ow' && e.where().startsWith('3.2'), 'back in Pewter', e.c.scene);
const res = { guide: false, shoes: false };
for (const [x, y] of [[42, 22], [46, 22]]) {
  const r = e.go(x, y);
  if (r === 'script') { const k = e.c.ow.trig && 'coord' in e.c.ow.trig ? e.c.ow.trig.coord : -1; if (k >= 0 && k <= 3) { res.guide = true; e.scene(); break; } if (k >= 4 && k <= 6) { res.shoes = true; e.scene(); } }
}
res.done = (e.S().done || []).includes('pewter');
c.ok(!res.guide && res.done, 'Pewter\'s east exit: the gym guide stays away and Pewter\'s chapter is over (the owner\'s bug, gone on a save the old game wrote)', J(res));
c.finish();
