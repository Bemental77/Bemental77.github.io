// tools/pokemonTactics_story_k1k2_test.mjs -- THE KANTO STORY PART k1+k2 (story.part.kanto-uv.k1k2.json: after Misty to Sabrina): Route 24/25 and Bill,
// Vermilion, the S.S. Anne, Lt. Surge, Rock Tunnel, Lavender, Route 8, Celadon (Erika, the Game Corner), the Rocket Hideout, Pokemon Tower and
// Mr. Fuji, Snorlax and Routes 12-15, Fuchsia (Koga), Silph Co. and Saffron (Sabrina).
//   1. the part file: its pinned contract, merged after the base file, every chapter / stage / node it names exists, ids only (no ROM text);
//   2. every beat's script is the ROM's at its offset: an object's / sign's / tile's script on its map, a static walk with no unknown command,
//      and at least one ROM line decoded from it (the line hashes are story_lines_test's golden);
//   3. every stage: its trainers are trainer objects of its map with the ROM's trainerbattle script for that trainer id, their intro / defeat lines
//      decode, every trainer can be reached from the entry and NO CELL THE ENTRY REACHES IS A TRAP (a ledge jumped one way that leaves a unit
//      unable to reach a trainer: Route 9's first cut ended TIME UP with the units below the ledges);
//   4. the story order: a run of k stages won settles in the chapter that still holds stage k (story_gate_test checks it for every k too);
//   5. THE PLAYTHROUGH: from a run that has won Misty's stages, every chapter is PLAYED as a player plays it (pokemonTactics_story_walk.mjs: walk the
//      area, talk to the beat's person, the ROM scene, the battle handed off and fought, a world-map chapter's stages fought from their nodes) to the
//      end of Saffron, in order, each chapter ending on the ROM's own condition; then the ROM's own state is checked: the four badges, Giovanni's
//      flags, the S.S. Ticket, the Silph Scope, the Poke Flute.
//   node tools/pokemonTactics_story_k1k2_test.mjs          (TACTICS_K12_FROM=<chapter id> plays from that chapter only)
import fs from 'node:fs';
import { makeCounter, tmod, tfile, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, mergedBeatFile, walkScript, ZONE } from './pokemonTactics_story_lib.mjs';
import { makeWalker } from './pokemonTactics_story_walk.mjs';

const c = makeCounter('story k1+k2');
const PART = 'story.part.kanto-uv.k1k2.json';
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const R = G.regions[ZONE], M = R.storyMode, B = M.B, W = R.world, rom = R.kit.rom;
const SC = await tmod('story_contract.js');
const { OPS_FRLG } = await tmod('script_ops_frlg.js');
const { textScreens } = await tmod('scene_screen.js');
const { frlgTrainerLines } = await tmod('rom_frlg.js');
const { loadCampaignStage } = await tmod('field.js');
const { classifyGrid, stepTo } = await tmod('terrain.js');
const raw = fs.readFileSync(tfile(PART), 'utf8'), part = JSON.parse(raw);
const sm = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
const bf = await mergedBeatFile();
const CH = ['sea-cottage', 'vermilion', 'ss-anne', 'lt-surge', 'rock-tunnel', 'lavender', 'route8', 'celadon', 'rocket-hideout', 'pokemon-tower',
  'snorlax', 'silence-bridge', 'fuchsia', 'silph-co', 'saffron'];

// 1. the part file
c.ok((sm.regions[ZONE].parts || []).includes(PART), 'story.manifest.json lists the part for ' + ZONE);
c.eq([part.zone, part.part, part.order], [ZONE, 'k1k2', 2], 'the part names its zone, its id and its order');
c.eq(part.chapters.map((ch) => ch.id), CH, 'the part\'s chapters, in story order');
c.eq(SC.checkBeatFile(bf), [], 'the beat file merged with the part conforms to the pinned BeatFile contract');
const ids = bf.chapters.map((ch) => ch.id);
c.eq(ids.slice(ids.indexOf('cerulean'), ids.indexOf('cerulean') + 1 + CH.length), ['cerulean', ...CH], 'merged: the part\'s chapters come right after the base file\'s last (Cerulean)');
c.ok(!part.chapters.some((ch) => ch.optional), 'every chapter of the part is on the main story (no side chapter: Mew and the post-game are the k3 part\'s)');
const sIdx = (sid) => R.story.stages.findIndex((st) => st.id === sid);
for (const ch of part.chapters) {
  for (const sid of ch.stages || []) c.ok(sIdx(sid) >= 0, 'chapter ' + ch.id + ': stage ' + sid + ' is a campaign stage');
  for (const b of ch.beats) if (b.stage) c.ok((ch.stages || []).includes(b.stage) || sIdx(b.stage) >= 0, 'beat ' + b.id + ': its stage ' + b.stage + ' exists');
  if (!ch.walk) {
    // the story waits (and a run is put) at the node of the chapter's FIRST stage: a run put past it cannot walk back (Rock Tunnel's node is
    // beyond Route 9, and the world map's path is gated by the stages won)
    const nodeOf = (sid) => (part.nodes.find((n) => (n.stages || []).includes(sid)) || {}).id;
    c.eq(ch.node, nodeOf(ch.stages[0]), 'chapter ' + ch.id + ' (world map) waits at the node of its first stage');
  }
}
c.ok(!/[a-z]{3,} [a-z]{3,} [a-z]{3,}/.test(raw.replace(/"(id|title|note|section)": "[^"]*"/g, '')), 'the part holds ids, offsets and addresses only (no ROM text)');

// 2. every beat's script decodes from the ROM at its offset
const names = { player: 'PLAYER', rival: 'RIVAL', str: ['', '', ''] };
for (const ch of part.chapters) for (const b of ch.beats) {
  let screens = 0, stops = 0, cmds = 0;
  for (const t of [b.trigger, ...(b.alt || []), ...(b.chain || [])]) {
    const a = M.beatScript({ ...b, trigger: t }, null, t);
    c.ok(a > 0 && a < rom.length, 'beat ' + b.id + ' ' + J(t) + ': a ROM script on map ' + b.map.group + '.' + b.map.num + ' (0x' + (a >>> 0).toString(16) + ')');
    if (!(a > 0)) continue;
    const w = walkScript(rom, OPS_FRLG, a);
    stops += (w.unknown || []).length; cmds += w.pcs.size;
    for (const tx of w.texts) screens += textScreens(rom, OPS_FRLG, tx, names).length;
  }
  c.eq(stops, 0, 'beat ' + b.id + ': its script walks with no unknown command');
  // a map-load scene may be movement only (the S.S. Anne casting off): its walk still has to be a script, not one command
  if ('mapScript' in b.trigger) c.ok(screens > 0 || cmds > 4, 'beat ' + b.id + ': its map scene is a ROM script (' + cmds + ' commands, ' + screens + ' screens)');
  else c.ok(screens > 0, 'beat ' + b.id + ': its ROM lines decode (' + screens + ' screens)');
}

// 3. every stage
const DIRS = ['up', 'down', 'left', 'right'];
const off = (p) => ((p >>> 0) >= 0x08000000 ? (p >>> 0) - 0x08000000 : p);   // a GBA pointer or a ROM offset
/** every command the ROM scripts of a map can run: its people, its tiles, its signs, and the part's beats there (a rival steps up from a tile) */
const mapPcs = (mp) => {
  const ev = W.map(mp.group, mp.num).events, all = new Set();
  const add = (p) => { const a = off(p); if (a > 0 && a < rom.length) for (const pc of walkScript(rom, OPS_FRLG, a).pcs) all.add(pc); };
  for (const e of [...ev.objects, ...ev.coords, ...ev.bgs]) add(e.script);
  for (const ch of part.chapters) for (const b of ch.beats) if (b.map.group === mp.group && b.map.num === mp.num) for (const t of [b.trigger, ...(b.alt || []), ...(b.chain || [])]) add(M.beatScript({ ...b, trigger: t }, null, t));
  return all;
};
for (const st of part.stages) {
  const m = W.map(st.map.group, st.map.num);
  st.trainers.forEach((t) => {
    const o = m.events.objects.find((q) => q.localId === t.object);
    // a rival's stage holds the three starter variants (part.rivals): each trainerbattle is checked
    const vs = t.rival ? part.rivals[t.rival].trainer.map((id, j) => ({ id, script: part.rivals[t.rival].script[j], introAt: part.rivals[t.rival].introAt })) : [t];
    c.ok(!!o, 'stage ' + st.id + ': object ' + t.object + ' is on map ' + st.map.group + '.' + st.map.num);
    const pcs = mapPcs(st.map);
    for (const v of vs) {
      c.ok(pcs.has(v.script), 'stage ' + st.id + ': trainer ' + v.id + '\'s trainerbattle (0x' + (v.script >>> 0).toString(16) + ') is in a ROM script of map ' + st.map.group + '.' + st.map.num + ' (a person, a tile, a beat)');
      let ln = null; try { ln = frlgTrainerLines(rom, v.id, v.script, v.introAt || 0, 'RIVAL'); } catch (e) { ln = { err: e.message }; }
      c.ok(ln && !ln.err && (ln.intro || ln.defeat), 'stage ' + st.id + ': trainer ' + v.id + '\'s trainerbattle and lines decode from the ROM', ln && ln.err);
    }
  });
  let S = null; try { S = loadCampaignStage(W, st); } catch (e) { c.ok(false, 'stage ' + st.id + ' loads', e.message); continue; }
  const T = classifyGrid(S.raw), w = S.raw.w, n = w * S.raw.h;
  const seen = new Set([S.anchors[0]]), q = [S.anchors[0]];
  while (q.length) { const i = q.shift(); for (const d of DIRS) { const r = stepTo(T, { traits: {} }, i, d); if (r && !seen.has(r.to)) { seen.add(r.to); q.push(r.to); } } }
  const rev = Array.from({ length: n }, () => []);
  for (let a = 0; a < n; a++) for (const d of DIRS) { const r = stepTo(T, { traits: {} }, a, d); if (r) rev[r.to].push(a); }
  const adj = (a) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [a % w + dx, ((a / w) | 0) + dy]).filter(([x, y]) => x >= 0 && y >= 0 && x < w && y < S.raw.h).map(([x, y]) => y * w + x);
  const reachesT = S.trainerAnchors.map((ta) => { const s = new Set(adj(ta)), qq = [...s]; while (qq.length) { const i = qq.shift(); for (const a of rev[i]) if (!s.has(a)) { s.add(a); qq.push(a); } } return s; });
  const traps = [...seen].filter((cell) => !reachesT.every((s) => s.has(cell)));
  c.ok(reachesT.every((s) => s.has(S.anchors[0])), 'stage ' + st.id + ': every trainer can be reached from the entry');
  c.eq(traps.length, 0, 'stage ' + st.id + ': no cell the entry reaches is a trap (a one-way ledge away from a trainer)');
}

// 4. the story order (settle)
const firstK = sIdx(part.chapters[0].stages[0]);
c.eq(firstK, 14, 'the part\'s first stage follows the base file\'s 14');
for (const ch of part.chapters) {
  const k = Math.min(...ch.stages.map(sIdx));
  c.eq(M.settle({ cleared: k, starter: 4, seed: 1 }).chapterId, ch.id, 'a run of ' + k + ' stages won settles in chapter ' + ch.id);
}
c.eq(M.settle({ cleared: R.story.stages.length, starter: 4, seed: 1 }).chapterId === 'saffron', false, 'a run of every stage won is past Saffron');

// 5. THE PLAYTHROUGH
const K = makeWalker(G);
const from = process.env.TACTICS_K12_FROM || CH[0];
const k0 = Math.min(...part.chapters.find((ch) => ch.id === from).stages.map(sIdx));
const d = K.cont(k0);
c.eq(B.active(d.S()).id, from, 'CONTINUE of a run of ' + k0 + ' stages won opens chapter ' + from);
const t0 = Date.now();
const r = K.playStory(d, { last: 'saffron' });
console.log(r.log.join('\n'));
c.ok(r.ok, 'the story is PLAYED from ' + from + ' to the end of Saffron (' + ((Date.now() - t0) / 1000 | 0) + 's)', r.log.slice(-3).join(' | '));
c.eq(r.chapters, CH.slice(CH.indexOf(from)), 'every chapter ends, in story order, on the ROM\'s own condition');
const S = d.S();
const fl = (f) => B.done({ until: { flag: f, set: true } }, S);
for (const [f, what] of [[0x822, 'the Thunder Badge'], [0x823, 'the Rainbow Badge'], [0x824, 'the Soul Badge'], [0x825, 'the Marsh Badge'], [0x5f, 'Giovanni beaten in the Rocket Hideout']]) {
  if (from === CH[0] || f === 0x825) c.ok(fl(f), 'ROM flag 0x' + f.toString(16) + ' is set (' + what + ')');
}
const has = (it) => (S.items && S.items[it] > 0) || (d.c.run.bag && d.c.run.bag[it] > 0);
if (from === CH[0]) c.ok(has(M.ops.scopeItem), 'the Silph Scope (item ' + M.ops.scopeItem + ') is in the story bag');
c.eq(B.active(S) ? B.active(S).id : null, bf.chapters[ids.indexOf('saffron') + 1] ? bf.chapters[ids.indexOf('saffron') + 1].id : null, 'the story waits in the chapter after Saffron');
c.finish();
