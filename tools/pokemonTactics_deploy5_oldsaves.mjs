// tools/pokemonTactics_deploy5_oldsaves.mjs -- writes the saves an OLD build makes, for pokemonTactics_deploy5_verify_test.mjs section G.
// Run it from a tree of the old build (git archive <commit> pokemonTactics pokemonarena tools lib | tar -x -C <dir>), with TACTICS_ROM / TACTICS_UV
// pointing at the ROMs:
//   node <dir>/tools/pokemonTactics_deploy5_oldsaves.mjs <tag> <out dir>
// -> <out dir>/deploy5_old_<tag>_map.json    a Kanto run that beat Misty under the old build, saved on the world map
//    <out dir>/deploy5_old_<tag>_battle.json the same run a few commands into a Cerulean Gym battle (the old build's 4 members), saved mid-battle
// Each file: { save (the string boot.js stores), stage, units ([id, cell, hp] at the save) }
import fs from 'node:fs';
import path from 'node:path';
import { tmod } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, ZONE } from './pokemonTactics_story_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const [tag, out] = process.argv.slice(2);
const G = await buildStoryGame();
const P = await tmod('progress.js');
const K = G.regions[ZONE], M = K.storyMode, MISTY = M.stageIdx('cerulean-misty');
const roster = [4, 7, 1, 16, 19, 25].map((s) => P.newMember(K.pack, s, 40));
const run = { starter: 4, roster, cleared: MISTY, at: 'cerulean', bag: {}, region: ZONE };
const dec = P.decodeSave(K.pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run, battle: null, at: 1 }), G.story.stages.length, G.saveWorld);
const d = makeDriver(G, 14); d.c = G.C.init({ seed: 14, saved: dec }); d.press('a'); d.card();
// (the full merge) START -> WORLD MAP by its row: the menu gained BAG
const menu = () => { if (d.c.scene === 'ow') { d.idle(); d.press('start'); { const rows = d.view().owMenu.rows.map((r) => r.id); for (let i = 0; i < rows.indexOf('world'); i++) d.press('down'); } d.press('a'); } };
menu();
if (!d.node('cerulean', (r) => r.id === 'stage' && r.stage === MISTY)) throw new Error('no Misty row: ' + d.c.scene);
const deployed = d.c.deploy.length;
const res = d.fight();
if (res !== 'won') throw new Error('Misty: ' + res);
menu();
const save = (r) => P.encodeSave(r.record.run, r.record.battle, 1, r.record.after || null);
const r1 = G.C.saveRecord(d.c);
fs.writeFileSync(path.join(out, 'deploy5_old_' + tag + '_map.json'), JSON.stringify({ tag, kind: 'map', stage: 'cerulean-gym', cleared: r1.record.run.cleared, mistyDeploy: deployed, save: save(r1) }));
if (!d.node('cerulean', (r) => r.id === 'stage' && r.stage === M.stageIdx('cerulean-gym'))) throw new Error('no gym row: ' + d.c.scene);
for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right');
d.press('a');
const p = makePlayer(G.C.stage(d.c).game);
for (let i = 0; i < 4000 && d.c.scene === 'battle' && G.C.stage(d.c).game.tactics.commands(d.c.inner).length < 4; i++) { const k = p.next(d.c.inner); if (k === null) break; if (k === 'tick') d.tick(); else d.press(k); }
const r2 = G.C.saveRecord(d.c);
fs.writeFileSync(path.join(out, 'deploy5_old_' + tag + '_battle.json'), JSON.stringify({ tag, kind: 'battle', stage: 'cerulean-gym', deploy: r2.record.battle.deploy.length, commands: r2.record.battle.commands.length,
  units: d.c.inner.sim.units.map((u) => [u.id, u.cell, u.hp]), save: save(r2) }));
console.log(tag, 'Misty deploy', deployed, 'cleared', r1.record.run.cleared, 'battle deploy', r2.record.battle.deploy.length, 'commands', r2.record.battle.commands.length);
