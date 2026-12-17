// tools/pokemonTactics_story_decode_test.mjs -- THE STORY'S DECODE COVERAGE: the engine table (script_ops_frlg.js) against the pinned contract
// (story_contract.js checkOps), the Kanto beat file (checkBeatFile, loadBeats), and every beat's ROM script statically walked: every command reached is
// one the table knows, every line it can show decodes from the ROM, every movement ends, every map / area / start / stage the file names is there;
// then every beat run HEADLESS in story order (story_mode.js settle at each stage count) with no command the VM does not know.
//   node tools/pokemonTactics_story_decode_test.mjs           (needs gba/gbaWasm/roms/pokemonUltraViolet.gba or TACTICS_UV)
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, beatFile, mergedBeatFile, walkScript, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story decode');
const { OPS_FRLG } = await tmod('script_ops_frlg.js');
const SC = await tmod('story_contract.js');
const { textScreens } = await tmod('scene_screen.js');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.eq(M.stops(), [], 'no headless run met a command the VM does not know');
c.finish(); process.exit(0); }
const R = G.regions[ZONE], M = R.storyMode, rom = R.kit.rom, W = R.world;
c.eq(SC.checkOps(OPS_FRLG, rom), [], 'OPS_FRLG conforms to the pinned OpsTable contract (with the ROM: the std-script table holds ROM pointers)');
c.eq(OPS_FRLG.engine, 'frlg', 'the table is the FireRed engine');
c.eq(SC.checkBeatFile(beatFile()), [], 'story.beats.kanto-uv.json conforms to the pinned BeatFile contract');
const bf = await mergedBeatFile();   // [story:parts] the base file's chapters and every story part's (story.manifest.json regions[z].parts)
c.eq(SC.checkBeatFile(bf), [], 'the beat file merged with its story parts conforms to the pinned BeatFile contract');
c.ok(bf.chapters.length >= 8, 'the Kanto file has the 8 chapters of the design (Pallet .. Cerulean)', bf.chapters.length);
const stageIds = new Set(R.story.stages.map((s) => s.id));
const names = { player: 'PLAYER', rival: 'RIVAL', str: ['', '', ''] };
let beats = 0, cmds = 0, lines = 0;
for (const ch of bf.chapters) {
  for (const a of ch.area) { let ok = true; try { W.map(a[0], a[1]); } catch (_e) { ok = false; } c.ok(ok, 'chapter ' + ch.id + ': area map ' + a.join('.') + ' is a ROM map'); }
  if (ch.start) { const m = W.map(ch.start.map.group, ch.start.map.num); c.ok(m.walkable(ch.start.x, ch.start.y), 'chapter ' + ch.id + ': its start tile is walkable', J(ch.start)); }
  for (const s of ch.stages || []) c.ok(stageIds.has(s), 'chapter ' + ch.id + ': stage ' + s + ' is a story.manifest.json stage');
  for (const s of ch.gates || []) c.ok(stageIds.has(s), 'chapter ' + ch.id + ': gated stage ' + s + ' exists');
  for (const b of ch.beats) {
    beats++;
    for (const t of [b.trigger, ...(b.alt || [])]) {
      const addr = M.beatScript(b, null, t);
      c.ok(addr > 0, 'beat ' + b.id + ' ' + J(t) + ': its ROM trigger has a script', addr);
      if (!(addr > 0)) continue;
      const w = walkScript(rom, OPS_FRLG, addr);
      cmds += w.pcs.size;
      c.eq(w.unknown, [], 'beat ' + b.id + ' ' + J(t) + ': every command reached is one the table decodes');
      for (const tx of w.texts) { const sc = textScreens(rom, OPS_FRLG, tx, names); lines++; c.ok(sc.length > 0 && sc.some((s) => s.lines.some((l) => l && l.length)), 'beat ' + b.id + ': the line at ' + tx.toString(16) + ' decodes'); }
      for (const mv of w.moves) { let end = false; for (let i = 0; i < 400; i++) if (OPS_FRLG.movement(rom[mv + i]).kind === 'end') { end = true; break; } c.ok(end, 'beat ' + b.id + ': movement ' + mv.toString(16) + ' ends'); }
    }
    if (b.stage) c.ok(stageIds.has(b.stage), 'beat ' + b.id + ': its stage ' + b.stage + ' exists');
  }
}
console.log('beats ' + beats + ', commands reached ' + cmds + ', lines decoded ' + lines);
// every stage count: the whole story up to it run headless; the VM never stops on an unknown command
for (let k = 0; k <= R.story.stages.length; k++) {
  const S = M.settle({ cleared: k, starter: 4, seed: 1 });
  c.ok(S && Array.isArray(S.seen), 'settle(cleared ' + k + ') runs the ROM beats headless to a story state');
}
c.eq(M.stops(), [], 'no headless run met a command the VM does not know');
c.finish();
