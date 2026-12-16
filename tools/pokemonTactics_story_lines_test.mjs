// tools/pokemonTactics_story_lines_test.mjs -- THE STORY'S LINE GOLDENS: for every beat of story.beats.kanto-uv.json, the SHA-1 of the ROM lines its
// script can show (a static walk, every message in order, decoded with the names PLAYER / RIVAL), compared with pokemonTactics/story.lines.golden.json.
// The golden holds HASHES ONLY -- never a line of the ROM's text (the asset rule). A changed hash means the decoder, the walk or the beat file changed.
//   node tools/pokemonTactics_story_lines_test.mjs            TACTICS_UPDATE=1 rewrites the golden (review the diff: hashes only)
import fs from 'node:fs';
import { makeCounter, tmod, tfile, sha1, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, mergedBeatFile, walkScript, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story lines');
const { OPS_FRLG } = await tmod('script_ops_frlg.js');
const { textScreens } = await tmod('scene_screen.js');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const R = G.regions[ZONE], M = R.storyMode, rom = R.kit.rom;
const names = { player: 'PLAYER', rival: 'RIVAL', str: ['', '', ''] };
const got = {};
for (const ch of (await mergedBeatFile()).chapters) for (const b of ch.beats) {   // [story:parts] the base file's beats and every story part's
  const all = [];
  for (const t of [b.trigger, ...(b.alt || [])]) {
    const w = walkScript(rom, OPS_FRLG, M.beatScript(b, null, t));
    for (const tx of w.texts) for (const sc of textScreens(rom, OPS_FRLG, tx, names)) all.push(sc.lines.join('\n'));
  }
  got[b.id] = { n: all.length, sha1: sha1(new TextEncoder().encode(all.join('\f'))) };
  // [story:parts] a map-load scene may be movement only (the S.S. Anne casting off): its hash is then of no lines, and it is still held
  if (!('mapScript' in b.trigger)) c.ok(all.length > 0, 'beat ' + b.id + ' shows ROM lines (' + all.length + ' screens)');
}
const GOLD = tfile('story.lines.golden.json');
if (process.env.TACTICS_UPDATE === '1' || !fs.existsSync(GOLD)) { fs.writeFileSync(GOLD, JSON.stringify({ schema: 1, note: 'SHA-1 of each beat\'s decoded ROM lines; hashes only', beats: got }, null, 1) + '\n'); console.log('wrote ' + GOLD); }
const gold = JSON.parse(fs.readFileSync(GOLD, 'utf8'));
for (const id of Object.keys(got)) c.eq(got[id], gold.beats[id], 'beat ' + id + ': its ROM lines match the golden hash');
c.eq(Object.keys(gold.beats).sort(), Object.keys(got).sort(), 'the golden lists exactly the beats of the file');
c.ok(!/[a-z]{4,} [a-z]{4,}/.test(fs.readFileSync(GOLD, 'utf8').replace(/"note": "[^"]*"/, '')), 'the golden holds no ROM text (hashes only)');
c.finish();
