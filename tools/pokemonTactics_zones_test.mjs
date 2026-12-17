// tools/pokemonTactics_zones_test.mjs -- THE ZONES ("choose a starting zone: Johto, Kanto, ..."): the schema-2 story manifest (one block per zone, the
// Johto block the old manifest moved byte for byte, so Johto loads EXACTLY as before), the save schema 4 (run.region) and its migration, the CHOOSE A
// STARTING ZONE screen (keys + touch), Kanto from the ROM (its starters, its stitched world picture made of the ROM's own overworld maps, its nodes and
// roads, its stages with scaled ROM trainers, its borrowed wild tables, its map music), the screens' goldens (pokemonTactics/zones.golden.json: FNV-1a
// hashes only); then (TACTICS_BROWSER=1) a headless muted Chrome journey: NEW GAME -> the zone list (JOHTO, KANTO) and NEW GAME -> JOHTO -> the Johto
// world as before. KANTO is now the Ultra Violet zone ('kanto-uv', tools/pokemonTactics_uv_test.mjs has its checks and its browser journey); the
// SoulGold stand-in Kanto ('kanto') is HIDDEN: never listed, still loaded, so a run saved in it CONTINUEs (sections 2-4 below play it through a save).
//
//   node tools/pokemonTactics_zones_test.mjs                  check
//   node tools/pokemonTactics_zones_test.mjs --update         rewrite zones.golden.json (after LOOKING at the contact sheets in TACTICS_OUT/zones)
//   TACTICS_PORT=9900 TACTICS_CDP=11100 TACTICS_BROWSER=1 node tools/pokemonTactics_zones_test.mjs
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: expected values are ids (the manifest's) or are read from the ROM at run time.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { makeCounter, readRom, tmod, tfile, root, J, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep, fnv } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics zones');
const rom = readRom();
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = rd(tfile('stage.manifest.json')), storyManifest = rd(tfile('story.manifest.json')), textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const S = await tmod('story.js');
const W = await tmod('world.js');
const P = await tmod('progress.js');
const A = await tmod('audio.js');
const { levelUpMoves } = await tmod('units.js');
const { WORDS } = await tmod('words.js');
const { buildCampaignGame } = await tmod('campaign_game.js');
const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
const { C } = G, pack = G.kit.pack, world = G.kit.world;
const shots = outDir('zones');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const GOLDEN = tfile('zones.golden.json');
const frames = {};
const snap = (m, n) => { const r = G.render(m); frames[n] = fnv(r.rgba); writePNG(path.join(shots, n + '.png'), 480, 320, scaleRGBA(240, 160, r.rgba, 2).rgba); return r; };

/* ------------------------------------------------------------------------------------------------ 1. the manifest: schema 2, Johto unchanged */
c.eq([storyManifest.schema, storyManifest.order], [2, ['johto', 'kanto-uv', 'kanto']], 'the story manifest is schema 2 with the zones in order: Johto, Kanto (Ultra Violet), the hidden SoulGold Kanto');
c.eq(S.regionIds(storyManifest), ['johto', 'kanto-uv', 'kanto'], 'regionIds reads the zone order');
c.eq(G.order, ['johto', 'kanto'], 'the SoulGold zones load from the ROM (the Ultra Violet zone waits for its ROM)');
c.eq(G.regionErrors, {}, 'no zone failed to load');
c.eq([G.zones(), G.romsWanted()], [[{ id: 'johto', ready: true, pct: 100 }, { id: 'kanto-uv', ready: false, pct: null }], ['uv']], 'the zone list: JOHTO and KANTO (waiting for Ultra Violet); the hidden SoulGold Kanto is not listed (pct: how much of its ROM has arrived, null before its download starts: F105)');
c.eq([storyManifest.regions.kanto.hidden, G.regions.kanto.hidden], [true, true], 'the SoulGold stand-in Kanto is flagged hidden (kept for saves)');
let old = null;
try { old = JSON.parse(execFileSync('git', ['show', 'fa7806ff:pokemonTactics/story.manifest.json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch (_e) { old = null; }
if (old) {
  c.eq(old.schema, 1, 'the manifest before the zones (fa7806ff) is schema 1');
  const { schema, version, deploy, sectionNames, ...johtoOld } = old;
  // [genre] the tactics-genre track adds its own stage fields to Johto (genre_stage.js: objective, turnLimit, foeCap, extraWild, a trainer's ai): without
  // them the block is the old manifest's content, moved unchanged; with them it is exactly the genre track's own manifest (68ba9345)
  const GENRE_KEYS = ['objective', 'turnLimit', 'foeCap', 'extraWild', 'fog', 'reinforce', 'storyTrainers'];   // (+ storyTrainers, the v1 merge: story hand-off ids, not battle content)   // [mapx] Track C's stage fields (mapx_stage.js) aside too
  const MAPX_KEYS = ['fog', 'reinforce'];
  const unMapx = (blk) => ({ ...blk, stages: blk.stages.map((st) => { const o = { ...st }; for (const k of MAPX_KEYS) delete o[k]; return o; }) });
  // [story] the story track adds to Johto: its beat file's name (`beats`, story.beats.johto.json) and (schema 8) the friend's battle as stage 0,
  // `newbark-friend`, on New Bark's node (and [story:johto-rockets] its story parts' file names, `parts`), every later unlock count + 1; everything else is as it was
  const FRIEND = 'newbark-friend';
  // [ow-wild] the overworld encounters add one key to the wild header's entry: world.wild.text (the ROM's "wild X appeared" line's address)
  const unOw = (blk) => (blk.world && blk.world.wild && 'text' in blk.world.wild ? { ...blk, world: { ...blk.world, wild: (({ text: _t, ...w }) => w)(blk.world.wild) } } : blk);
  const unStory = ({ beats: _b, parts: _p /* [story:johto-rockets] its part files */, ...blk0 }) => { const blk = unOw(blk0); return { ...blk, stages: blk.stages.filter((st) => st.id !== FRIEND),
    ...(blk.world ? { world: { ...blk.world, nodes: blk.world.nodes.map((n) => { const o = { ...n }; if (o.need > 0) o.need -= 1; if (Array.isArray(o.stages)) { o.stages = o.stages.filter((x) => x !== FRIEND); if (!o.stages.length) delete o.stages; } return o; }) } } : {}) }; };
  c.eq(storyManifest.regions.johto.stages[0].id, FRIEND, 'Johto\'s stage 0 is the friend\'s battle (the story track, schema 8)');
  const unGenre = (blk0) => { const blk = unStory(blk0); return { ...blk, stages: blk.stages.map((st) => { const o = { ...st }; for (const k of GENRE_KEYS) delete o[k]; o.trainers = st.trainers.map(({ ai, ...t }) => t); return o; }) }; };
  // (rules version 3, F71) Sprout Tower 2F was unwinnable: its two trainers stand on floors the ROM does not join. It now starts at the west
  // ladder (ROM warp 0) with the west sage only (RULES.md "Objectives"); that is the one non-genre change to the old Johto block
  const v3Patch = (blk) => ({ ...blk, stages: blk.stages.map((st) => (st.id === 'sprout2' ? { ...st, entryWarp: 0, trainers: st.trainers.slice(0, 1) } : st)) });
  c.eq(unGenre(storyManifest.regions.johto), v3Patch(johtoOld), 'the Johto block is the old manifest\'s content, moved unchanged (deep-equal, the genre track\'s stage fields, the friend\'s stage and the Sprout 2F fix aside)');
  let genreM = null;
  try { genreM = JSON.parse(execFileSync('git', ['show', '68ba9345:pokemonTactics/story.manifest.json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch (_e) { genreM = null; }
  if (genreM) {
    const { schema: _s, version: _v, deploy: _d, sectionNames: _n, ...johtoGenre } = genreM;
    // (rules version 3) the stages it changed on purpose: the Cherrygrove opener (SURVIVE 3 against a CHARGING rival), Sprout 2F (F71: SEIZE the ladder up, 2 extra wild, the west
    // sage GUARD), Violet Gym's first trainer CHARGE (F74); every other stage is the genre track's own exactly
    const CHANGED = ['cherrygrove', 'sprout2', 'violet-gym'];
    const keep = (blk) => ({ ...blk, stages: blk.stages.filter((st) => !CHANGED.includes(st.id)) });
    c.eq(keep(unStory(unMapx(storyManifest.regions.johto))), keep(johtoGenre), 'the Johto block with its genre fields is the genre track\'s manifest (68ba9345) exactly, the three rules-version-3 stages and the friend\'s stage aside');
    const by = (id) => unMapx(storyManifest.regions.johto).stages.find((st) => st.id === id);
    c.eq([by('cherrygrove').objective, by('cherrygrove').trainers[0].ai, by('sprout2').objective, by('sprout2').extraWild, by('sprout2').trainers.map((t) => [t.id, t.ai]), by('violet-gym').trainers.map((t) => t.ai || null)],
      [{ kind: 'survive', turns: 3 }, 'charge', { kind: 'seize', cell: [10, 16] }, 2, [[491, 'guard']], ['charge', null, 'boss']], 'the rules-version-3 stage changes are exactly the documented ones');
    c.eq(storyManifest.regions.johto.beats, 'story.beats.johto.json', 'Johto names its story beat file');   // [story]
  }
  c.eq([storyManifest.version, storyManifest.deploy, storyManifest.sectionNames], [version, deploy, sectionNames], 'the shared keys (version, deploy, section names) are unchanged');
  // the Johto story and world, loaded from the OLD schema-1 manifest and from the NEW schema-2 manifest: deep-equal (the friend's stage aside)
  const s1 = S.loadStory(rom, pack, world, v3Patch(old)), s2j = G.regions.johto.story, s2 = { ...s2j, stages: s2j.stages.filter((st) => st.id !== FRIEND) };
  const storyOf = (s) => ({ starters: s.starters, deploy: s.deploy, version: s.version, rival: s.starters.map((x) => s.rivalFor(x.species)),
    stages: s.stages.map((st) => ({ id: st.id, name: st.name, entry: unGenre({ stages: [st.entry] }).stages[0], trainers: s.starters.map((x) => st.trainers(x.species)) })) });
  c.eq(storyOf(s2), storyOf(s1), 'Johto\'s story (starters, rival, stages, trainers, lines) is deep-equal to the one the schema-1 manifest gives');
  const r1 = W.loadRegion(rom, world, old, s1), r2j = G.regions.johto.region;
  const r2 = { ...r2j, nodes: r2j.nodes.map((n) => ({ ...n, need: n.need > 0 ? n.need - 1 : n.need, stages: n.stages.filter((i) => i !== 0).map((i) => i - 1) })) };   // the friend's stage 0 taken out
  c.eq([r2.nodes, r2.adj, r2.start], [r1.nodes, r1.adj, r1.start], 'Johto\'s world (nodes, boxes, roads, wild tables, start) is deep-equal to the schema-1 one');
  c.eq(fnv(r2.picture.rgba), fnv(r1.picture.rgba), 'Johto\'s region map picture is the same picture');
  c.ok(!('stitched' in r2), 'Johto still uses the ROM region map (no stitched picture)');
  // a schema-1 manifest still loads as the one zone 'johto'
  const G1 = buildCampaignGame({ rom, manifest, storyManifest: old, textManifest, kit: G.kit });
  c.eq(G1.order, ['johto'], 'a schema-1 manifest is still read: one zone, Johto');
  let m1 = G1.C.press(G1.C.init({ seed: 1 }), 'a').model;
  c.eq(m1.scene, 'fmode', 'with one zone the picker is skipped: NEW GAME opens the fainting-mode picker (track A), then the starters');   // [trackA:fainting]
  c.eq(G1.C.press(m1, 'a').model.scene, 'starter', '... A (CASUAL) -> the starter choice as before');
} else c.ok(false, 'git show fa7806ff:pokemonTactics/story.manifest.json (the manifest before the zones) is readable');
{
  let e = null; try { S.loadStory(rom, pack, world, storyManifest, 'hoenn'); } catch (x) { e = x; }
  c.eq(e && [e.name, e.code], ['StoryError', 'region'], 'an unknown zone id throws StoryError(region)');
  const one = { ...storyManifest, order: ['johto'], regions: { johto: storyManifest.regions.johto } };
  const G2 = buildCampaignGame({ rom, manifest, storyManifest: one, textManifest, kit: G.kit });
  c.eq([G2.order, G2.C.press(G2.C.init({ seed: 1 }), 'a').model.scene], [['johto'], 'fmode'], 'a schema-2 manifest with order ["johto"] skips the picker (straight to the fainting-mode picker)');   // [trackA:fainting]
  const broken = JSON.parse(JSON.stringify(storyManifest)); broken.regions.kanto.stages[0].trainers[0].script += 1;
  const G3 = buildCampaignGame({ rom, manifest, storyManifest: broken, textManifest, kit: G.kit });
  c.eq([G3.order, Object.keys(G3.regionErrors)], [['johto'], ['kanto']], 'a zone that does not load from the ROM is left out of the picker (never shown disabled)');
  c.eq(G3.C.press(G3.C.init({ seed: 1 }), 'a').model.scene, 'zone', 'the picker still lists KANTO (Ultra Violet) while its ROM may come');
  G3.failRom('uv');
  c.eq([G3.zones(), G3.romsWanted(), G3.C.press(G3.C.init({ seed: 1 }), 'a').model.scene], [[{ id: 'johto', ready: true, pct: 100 }], [], 'fmode'], 'Ultra Violet unavailable: its zone is hidden, and with one zone left the picker is skipped');   // [trackA:fainting] (then FAINTED POKeMON)
}

/* ------------------------------------------------------------------------------------------------ 2. the hidden SoulGold Kanto (kept for saves) */
const K = G.regions.kanto, KM = storyManifest.regions.kanto, KN = K.region.nodes;
const kidx = (id) => KN.findIndex((n) => n.id === id);
{
  c.eq(K.story.starters.map((s) => [s.species, s.level]), KM.starters.species.map((sp) => [sp, KM.starters.level]), 'Kanto\'s starters are the manifest\'s species (site choice: the ROM has no Kanto starter event) at the manifest level');
  c.ok(K.story.starters.every((s) => !!pack.species[s.species] && pack.species[s.species].name), 'each Kanto starter is a ROM species with a ROM name');
  c.eq(KM.starters.source, 'site', 'the Kanto starters are flagged as a site choice in the manifest');
  c.eq(KN.map((n) => n.id), KM.world.nodes.map((n) => n.id), 'one Kanto node per manifest node, in order');
  c.eq(KN[K.region.start].id, 'pallet', 'Kanto starts at Pallet Town');
  for (const n of KN) {
    c.ok(n.name.length > 0, 'Kanto node ' + n.id + ': its ROM section name decodes (' + n.name + ')');
    c.ok(n.box.w > 0 && n.box.h > 0 && n.box.x >= 0 && n.box.y >= 0 && n.box.x + n.box.w <= 240 && n.box.y + n.box.h <= 160, 'Kanto node ' + n.id + ': a nonzero box on the picture', J(n.box));
  }
  const outdoor = KN.filter((n) => K.region.stitched.rects.has(n.maps[0].join('.')));
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const pairs = [];
  for (let i = 0; i < outdoor.length; i++) for (let j = i + 1; j < outdoor.length; j++) if (overlap(outdoor[i].box, outdoor[j].box)) pairs.push(outdoor[i].id + '/' + outdoor[j].id);
  c.eq(pairs, [], 'the boxes of the Kanto nodes on the picture (towns, routes) do not overlap');
  for (const n of KN.filter((x) => !outdoor.includes(x))) {
    const others = KN.filter((x) => x !== n);
    const near = others.reduce((a, b) => (Math.hypot(b.cx - n.cx, b.cy - n.cy) < Math.hypot(a.cx - n.cx, a.cy - n.cy) ? b : a));
    c.ok(Math.hypot(near.cx - n.cx, near.cy - n.cy) >= 8, 'Kanto dungeon ' + n.id + ' (no map on the picture) sits at its warps, at least 8 px from any other node centre (' + near.id + ')');
  }
  // the picture: every map of picture.maps placed by the ROM connections; each node map's rectangle is its map's size times the scale
  const rects = K.region.stitched.rects, s = K.region.stitched.scale;
  c.eq([...rects.keys()].sort(), KM.world.picture.maps.map((m) => m.join('.')).sort(), 'every map of the stitched picture is placed (all joined to Pallet by ROM connections)');
  for (const [k, r] of rects) { const [g, n] = k.split('.').map(Number), m = world.map(g, n); c.ok(Math.abs(r.w - m.width * s) <= 1 && Math.abs(r.h - m.height * s) <= 1, 'map ' + k + ' is drawn at its ROM size x the scale'); }
  for (const [k, r] of rects) {
    const [g, n] = k.split('.').map(Number);
    for (const cn of W.connectionsOf(rom, g, n)) {
      const o = rects.get(cn.group + '.' + cn.num);
      if (!o || cn.dir < 1 || cn.dir > 4) continue;
      const want = cn.dir === 1 ? [r.mx + cn.offset, r.my + world.map(g, n).height] : cn.dir === 2 ? [r.mx + cn.offset, r.my - world.map(cn.group, cn.num).height] : cn.dir === 3 ? [r.mx - world.map(cn.group, cn.num).width, r.my + cn.offset] : [r.mx + world.map(g, n).width, r.my + cn.offset];
      c.eq([o.mx, o.my], want, 'the ROM connection ' + k + ' -> ' + cn.group + '.' + cn.num + ' (dir ' + cn.dir + ') places the map where the ROM says');
    }
  }
  const pic = K.region.picture;
  c.eq([pic.width, pic.height, pic.rgba.length], [240, 160, 240 * 160 * 4], 'the Kanto world picture is one 240x160 picture');
  let lit = 0; for (let i = 0; i < pic.rgba.length; i += 4) if (pic.rgba[i] | pic.rgba[i + 1] | pic.rgba[i + 2]) lit++;
  c.ok(lit > 240 * 160 * 0.12, 'the stitched maps cover a good part of the picture (' + lit + ' px)');
  c.eq(fnv(W.stitchedPicture(rom, world, KM.world.picture).picture.rgba), fnv(pic.rgba), 'the stitched picture is the same twice (cached per ROM)');
  let topLit = 0; for (let y = 0; y < W.STITCH_TOP; y++) for (let x = 0; x < 240; x++) { const i = (y * 240 + x) * 4; if (pic.rgba[i] | pic.rgba[i + 1] | pic.rgba[i + 2]) topLit++; }
  c.eq(topLit, 0, 'the band under the header window stays clear (no node hides under the header)');
  // the roads: ROM connections and warps (through the forest's gates)
  const edges = []; K.region.adj.forEach((a, i) => a.forEach((j) => { if (i < j) edges.push([KN[i].id, KN[j].id].sort().join('+')); }));
  const want = [['pallet', 'route1'], ['route1', 'viridian'], ['viridian', 'route2'], ['route2', 'viridian-forest'], ['route2', 'pewter'], ['pewter', 'route3'], ['route3', 'route4'], ['route4', 'mt-moon'], ['route4', 'cerulean']].map((p) => p.sort().join('+'));
  c.eq(edges.sort(), want.sort(), 'the Kanto roads follow the ROM: Pallet - Route 1 - Viridian - Route 2 - (Viridian Forest) - Pewter - Route 3 - Route 4 - (Mt. Moon) - Cerulean');
  for (const id of ['viridian', 'pewter', 'cerulean']) c.ok(!!KN[kidx(id)].center && world.centers.some((x) => x.group === KN[kidx(id)].center.group && x.num === KN[kidx(id)].center.num), 'Kanto ' + id + ' has a ROM Pokemon Center (its warp into a Center map)');
  c.eq(W.pathBetween(K.region, K.region.start, kidx('cerulean'), K.story.stages.length).map((i) => KN[i].id), ['pallet', 'route1', 'viridian', 'route2', 'pewter', 'route3', 'route4', 'cerulean'], 'with every stage cleared, the road from Pallet to Cerulean is the walkthrough\'s');
  c.eq(KN.filter((n) => W.isOpen(n, 0)).map((n) => n.id), ['pallet', 'route1', 'viridian', 'route2', 'viridian-forest'], 'a new Kanto run is open from Pallet to Viridian Forest');
  // the stages: the ROM trainers (their trainerbattle commands), the walkthrough order, scaled levels, re-derived moves
  c.eq(K.story.stages.map((s) => s.id), KM.stages.map((s) => s.id), 'Kanto\'s stages in the manifest (walkthrough) order');
  c.eq(K.story.stages.map((s) => KN[W.nodeOfStage(K.region, K.story.stages.indexOf(s))].id), ['viridian-forest', 'viridian-forest', 'pewter', 'pewter', 'route3', 'route4', 'cerulean', 'cerulean'], 'each Kanto stage sits on its walkthrough node: Viridian Forest, Pewter Gym, Route 3, Route 4, Cerulean Gym');
  for (const [i, st] of K.story.stages.entries()) {
    const e = st.entry, tr = st.trainers(K.story.starters[0].species), [lo, hi] = e.levels;
    c.ok(tr.length === e.trainers.length && tr.every((t, k) => t.id === e.trainers[k].id && !!t.trainer), 'Kanto stage ' + st.id + ': every trainer is the ROM trainer its trainerbattle names');
    const raw = e.trainers.map((t) => (S.trainerLines(rom, t.id, t.script, t.introAt || 0), t.id));
    c.eq(raw, e.trainers.map((t) => t.id), 'Kanto stage ' + st.id + ': each script offset holds a trainerbattle for that trainer');
    const romParty = tr.flatMap((t) => t.trainer.party.map((p) => p.romLevel));
    c.ok(romParty.every((L) => L >= 50), 'Kanto stage ' + st.id + ': the ROM levels are the late-game ones (' + Math.min(...romParty) + '-' + Math.max(...romParty) + ')');
    const lv = tr.flatMap((t) => t.trainer.party.map((p) => p.level));
    c.ok(lv.every((L) => L >= lo && L <= hi), 'Kanto stage ' + st.id + ': every scaled level is in the band ' + lo + '-' + hi + ' (' + lv.join(',') + ')');
    c.ok(tr.every((t) => t.trainer.party.every((p) => Array.isArray(p.moves) && p.moves.length === 0)), 'Kanto stage ' + st.id + ': the ROM move sets are dropped (re-derived at the scaled level)');
    const g = K.stageGame(i, K.story.starters[0].species, [{ species: K.story.starters[0].species, level: 5, exp: 0, held: 0 }], {});
    const foes = g.units.filter((u) => u.side === 1);
    c.eq(foes.map((u) => u.species), tr.flatMap((t) => t.trainer.party.map((p) => p.species)), 'Kanto stage ' + st.id + ': the foes are the ROM species in ROM party order');
    c.ok(foes.every((u) => J(u.moves.map((m) => m.id)) === J(levelUpMoves(pack, u.species, u.level))), 'Kanto stage ' + st.id + ': each foe knows the ROM learnset\'s last four moves at its scaled level (no illegal move)');
    c.ok(st.name.length > 0, 'Kanto stage ' + st.id + ': the ROM section name decodes (' + st.name + ')');
  }
  c.eq(S.scaleTrainers([{ party: [{ level: 54, moves: [1] }, { level: 66, moves: [2] }] }], [4, 10])[0].party.map((p) => [p.level, p.romLevel, p.moves.length]), [[4, 54, 0], [10, 66, 0]], 'scaleTrainers maps the stage\'s ROM levels linearly onto the band, keeps romLevel, drops the moves');
  c.eq(S.scaleTrainers([{ party: [{ level: 60, moves: [] }] }], [3, 5])[0].party[0].level, 5, 'scaleTrainers: one ROM level -> the top of the band');
  // the scaled foe is the form of its ROM line a Pokemon of that level can be (site choice): back down while the evolution into it is not a plain level-up one at or below the level
  const plainAt = (from, to, L) => (pack.species[from].evolutions || []).some((e) => e.target === to && e.method === 1 && e.param > 0 && (!e.conditions || !e.conditions.length) && L >= e.param);
  const preOf = (s) => pack.species.findIndex((sp, i) => i !== s && sp && (sp.evolutions || []).some((e) => e.target === s));
  for (const st of K.story.stages) for (const t of st.trainers(K.story.starters[0].species)) for (const p of t.trainer.party) {
    const pre = preOf(p.species);
    c.ok(pre < 0 || plainAt(pre, p.species, p.level), 'Kanto ' + st.id + ': ' + pack.species[p.species].name + ' L' + p.level + ' is a form a Pokemon of that level can be (ROM ' + pack.species[p.romSpecies].name + ')');
    c.eq(S.preForm(pack, p.romSpecies, p.level), p.species, 'Kanto ' + st.id + ': the foe is preForm of its ROM species');
  }
  const brock = K.story.stages.find((s) => s.id === 'pewter-brock').trainers(4)[0].trainer.party;
  c.ok(brock.some((p) => p.species !== p.romSpecies), 'Brock\'s scaled party holds early forms (his ROM party is fully evolved)');
  const hiLvl = pack.species.findIndex((sp, i) => sp && (sp.evolutions || []).some((e) => e.method === 1 && e.param > 0 && (!e.conditions || !e.conditions.length) && pack.species[e.target] && preOf(e.target) === i));
  const ev = pack.species[hiLvl].evolutions.find((e) => e.method === 1 && e.param > 0);
  c.eq([S.preForm(pack, ev.target, ev.param), S.preForm(pack, ev.target, ev.param - 1)], [ev.target, hiLvl], 'preForm: an evolved form stays at its evolution level, steps back one level below it');
  // the wild Pokemon: borrowed ROM tables (site choice), each node's field cut from the Kanto map
  for (const n of KN.filter((x) => x.wild)) {
    const t = W.wildLand(rom, KM.world.wild, n.wild.group, n.wild.num);
    c.eq(n.wild.slots, t.slots, 'Kanto ' + n.id + ': its wild Pokemon are the ROM land table of map ' + n.wild.group + '.' + n.wild.num + ' (borrowed: this ROM has no Kanto wild table)');
    c.ok(n.field && n.maps.some(([g, k]) => g === n.field.map.group && k === n.field.map.num) && !(n.field.map.group === n.wild.group && n.field.map.num === n.wild.num), 'Kanto ' + n.id + ': its wild battle is fought on its own Kanto map ' + (n.field && n.field.map.group + '.' + n.field.map.num));
    const d = W.drawWild(n.wild, 7, 4), g = K.wildGame(kidx(n.id), d.foes, [{ species: 4, level: 5, exp: 0, held: 0 }], {});
    c.ok(g.units.filter((u) => u.side === 1).length === 4, 'Kanto ' + n.id + ': a wild battle builds on its field');
  }
  // the music: each Kanto node plays its own ROM map music
  const plan = A.buildSongPlan({ rom, G, manifest });
  c.eq(plan.zones.kanto.nodes, KN.map((n) => 'song:' + A.mapMusic(rom, n.maps[0][0], n.maps[0][1])), 'each Kanto node plays its first map\'s ROM header music');
  c.ok(plan.zones.kanto.nodes[kidx('pallet')] !== plan.zones.johto.nodes[0], 'Pallet Town does not play New Bark Town\'s song');
  c.eq(plan.nodes, plan.zones.johto.nodes, 'the plan\'s top level is still Johto\'s (unchanged for Johto runs)');
}

/* ------------------------------------------------------------------------------------------------ 3. the save: schema 4, run.region */
{
  c.eq([P.SAVE_SCHEMA, P.SAVE_SCHEMAS_READ], [10, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], 'the campaign save is schema 10 (run.region from 4, run.story from 5, [mart] money, box, dex, Repel, the last Center from 6, stage ids + the saves track from 7, the story\'s stage order, 9 = [ow-wild] + (ow-sight) the overworld encounters, [t5] 10 = the member\'s genes / own moves / PP / status from 10); schemas 1-9 are still read');
  const SW = G.saveWorld, NJ = G.regions.johto.story.stages.length, NK = K.story.stages.length;
  c.eq(Object.keys(SW.regions), ['johto', 'kanto'], 'the save checks know every zone');
  const runJ = { starter: 155, roster: [{ species: 155, level: 7, exp: 300, held: 0, hp: 9 }], cleared: 2, at: 'route30', bag: { 17: 2 } };
  const v3 = JSON.stringify({ v: 3, kind: 'tactics.campaign', run: runJ, battle: null, at: 5 });
  const d3 = P.decodeSave(pack, v3, NJ, SW);
  const catch5 = (r, zone) => ({ money: SW.regions[zone].startMoney, box: [], dex: { seen: [...new Set([r.starter, ...r.roster.map((m) => m.species)])].sort((a, b) => a - b), caught: [...new Set([r.starter, ...r.roster.map((m) => m.species)])].sort((a, b) => a - b) }, repel: 0, center: SW.regions[zone].start });   // [mart]
  c.eq(d3 && [d3.run, d3.migrated], [{ ...runJ, cleared: runJ.cleared + 1, region: 'johto', story: {}, ...catch5(runJ, 'johto') }, true], 'a schema-3 save migrates (through 4, 5, 6 and 7 to 8): every field kept but the count of stages won (+ 1: the friend\'s battle is Johto\'s stage 0 since schema 8), run.region = johto, run.story = {} (settled on Continue), [mart] the schema-6 fields added');
  const runK = { starter: 4, roster: [{ species: 4, level: 9, exp: 700, held: 0 }], cleared: 3, at: 'pewter', bag: {}, region: 'kanto' };
  const dk = P.decodeSave(pack, P.encodeSave(runK, null, 1), NJ, SW);
  c.eq(dk && dk.run, runK, 'a Kanto run round-trips (checked against Kanto\'s nodes and story length)');
  c.eq(P.decodeSave(pack, P.encodeSave({ ...runK, at: 'cherrygrove' }, null, 1), NJ, SW), null, 'a Kanto run standing on a Johto node is refused');
  c.eq(P.decodeSave(pack, P.encodeSave({ ...runJ, region: 'johto', at: 'pewter' }, null, 1), NJ, SW), null, 'a Johto run standing on a Kanto node is refused');
  c.eq(P.decodeSave(pack, P.encodeSave({ ...runK, region: 'hoenn' }, null, 1), NJ, SW), null, 'a save in an unknown zone is refused');
  c.eq(P.decodeSave(pack, P.encodeSave({ ...runK, cleared: NK + 1 }, null, 1), NJ, SW), null, 'a Kanto run past Kanto\'s story length is refused');
  c.eq(P.decodeSave(pack, JSON.stringify({ v: P.SAVE_SCHEMA + 1, kind: 'tactics.campaign', run: runK, battle: null }), NJ, SW), null, 'a newer schema (' + (P.SAVE_SCHEMA + 1) + ') is not read');
  const kb = { kind: 'story', stage: 2, node: 'pewter', deploy: [0], roster: [runK.roster[0]], seed: 3, commands: [], bag: {} };
  const db = P.decodeSave(pack, P.encodeSave(runK, kb, 1), NJ, SW);
  c.eq(db && db.battle, kb, 'a Kanto story battle in progress round-trips');
  const res = C.press(C.init({ seed: 4, saved: db }), 'a').model;
  c.eq([res.scene, res.run.region, C.stage(res) && C.stage(res).game.entry.id], ['battle', 'kanto', K.story.stages[2].id], 'CONTINUE resumes the Kanto battle in Kanto');
}

/* ------------------------------------------------------------------------------------------------ 4. CHOOSE A STARTING ZONE (keys + touch), a (saved) SoulGold Kanto run */
let firstKanto = null;
{
  let m = C.init({ seed: 1 });
  snap(m, 'title');
  const opened = C.press(m, 'a'); m = opened.model;
  let v = C.view(m);
  c.eq([m.scene, v.header, v.zones.map((z) => z.id), v.zones.map((z) => z.label)], ['zone', WORDS.chooseZone, ['johto', 'kanto-uv'], [WORDS.zoneJohto, WORDS.zoneKanto]], 'NEW GAME opens CHOOSE A STARTING ZONE: JOHTO, KANTO (site words)');
  c.ok(!opened.effects.some((e) => e.type === 'zoneList'), 'opening the zone list on JOHTO asks for no ROM (a player who picks Johto never downloads Ultra Violet)');
  c.eq(v.zones.map((z) => [z.sub, z.ready]), [[G.regions.johto.region.nodes[G.regions.johto.region.start].name, true], [WORDS.zoneTap, false]], 'JOHTO shows its start town\'s ROM name; KANTO shows CHOOSE TO LOAD until its download starts (F105)');
  snap(m, 'zone-johto');
  const dn = C.press(m, 'down'); m = dn.model; v = C.view(m);
  c.eq([v.preview, v.zones[1].on], [null, true], 'down moves to KANTO; nothing to preview while its ROM is on the way');
  c.eq(dn.effects.map((e) => e.type), ['zoneList'], 'highlighting KANTO (still loading) asks for its ROM (effect zoneList: the page fetches Ultra Violet)');
  c.eq(C.press(m, 'up').effects.map((e) => e.type), [], 'highlighting JOHTO again asks for nothing');
  { const kr = v.hits && v.hits[1]; if (kr) c.eq(C.pointer(C.press(C.init({ seed: 1 }), 'a').model, { kind: 'move', x: kr.x + 4, y: kr.y + 4 }).effects.map((e) => e.type), ['zoneList'], 'hovering the KANTO row (pointer) asks for its ROM too'); else c.ok(false, 'the zone list has a hit row for KANTO'); }
  snap(m, 'zone-kanto-loading');
  c.eq(C.press(m, 'b').model.scene, 'title', 'B on the zone list goes back to the title');
  const mk = C.press(m, 'a');
  c.eq([mk.model.scene, mk.effects.map((e) => e.type)], ['zone', ['zoneList']], 'A on a KANTO still loading stays on the list (and asks for the ROM again)');
  const jr = C.view(C.press(C.init({ seed: 1 }), 'a').model).hits[0];
  const tj = C.press(C.pointer(C.press(C.init({ seed: 1 }), 'a').model, { kind: 'click', x: jr.x + 4, y: jr.y + 4 }).model, 'a').model;   // [trackA:fainting] (A: CASUAL)
  c.eq([tj.scene, tj.zone, C.view(tj).starters.map((s) => s.species)], ['starter', 'johto', G.regions.johto.story.starters.map((s) => s.species)], 'a tap on the JOHTO row picks Johto and its starters');
  // the run KEPT ASIDE (boot.js tactics.campaign.v1.held): a title row under NEW GAME, greyed while its ROM is missing, else A asks the page to swap
  {
    const { titleGeom } = await tmod('campaign.js');
    const heldRow = (h) => C.view(C.init({ seed: 1, held: h })).title.menu.rows;
    const r0 = heldRow({ region: 'kanto-uv', ready: false });
    c.eq(r0.map((r) => [r.id, r.label, !!r.disabled]).slice(0, 2), [['new', WORDS.newGame, false], ['held', WORDS.zoneKanto + ' ' + WORDS.heldRun, true]], 'a held Kanto run whose ROM is missing: a greyed KANTO RUN row under NEW GAME');
    c.eq(C.press(C.press(C.init({ seed: 1, held: { region: 'kanto-uv', ready: false } }), 'down').model, 'a').effects, [], 'A on the greyed KANTO RUN does nothing');
    c.eq(C.press(C.press(C.init({ seed: 1, held: { region: 'kanto-uv', ready: true } }), 'down').model, 'a').effects.map((e) => e.type), ['swapRun'], 'A on an enabled KANTO RUN asks the page to swap the runs (effect swapRun)');
    c.eq(heldRow({ region: 'johto' }).filter((r) => r.id === 'held').map((r) => r.label), [WORDS.zoneJohto + ' ' + WORDS.heldRun], 'a held Johto run reads JOHTO RUN');
    c.eq(heldRow(null).some((r) => r.id === 'held'), false, 'no held run: no row');
    for (let n = 1; n <= 7; n++) { const g = titleGeom(n); c.ok(g.y >= 52 && g.y + n * g.pitch <= 154 && g.pitch >= 14, 'the title menu of ' + n + ' rows fits between the title window and the picture\'s bottom (y ' + g.y + ', pitch ' + g.pitch + ')'); }
  }
  // a SoulGold Kanto run saved before Ultra Violet came: CONTINUE plays it on (the hidden zone)
  const legacy = P.decodeSave(pack, P.encodeSave({ starter: K.story.starters[1].species, roster: [{ species: K.story.starters[1].species, level: 5, exp: 0, held: 0 }], cleared: 0, at: 'pallet', bag: {}, region: 'kanto' }, null, 1), G.story.stages.length, G.saveWorld);
  m = C.press(C.init({ seed: 1, saved: legacy }), 'a').model;
  c.eq([m.scene, m.run.region, m.run.at, m.run.starter], ['world', 'kanto', 'pallet', K.story.starters[1].species], 'CONTINUE of a saved SoulGold Kanto run opens its world map at Pallet Town');
  v = C.view(m);
  c.eq([v.region, v.header], ['kanto', KN[K.region.start].name], 'the world view is Kanto\'s (header: Pallet Town)');
  snap(m, 'kanto-world');
  const rec = C.saveRecord(m);
  c.eq(rec && rec.record.run.region, 'kanto', 'the save record carries run.region = kanto');
  // walk to Viridian Forest (a tap), its menu opens on stage 1
  const f = KN[kidx('viridian-forest')];
  m = C.pointer(m, { kind: 'click', x: f.cx, y: f.cy }).model;
  for (let i = 0; i < 400 && m.walk; i++) m = C.tick(m).model;
  c.eq([m.scene, m.run.at, !!m.wmenu], ['world', 'viridian-forest', true], 'a tap on Viridian Forest walks there and opens its menu');
  snap(m, 'kanto-forest-menu');
  // a tap inside a pin's own box picks the pin even where a route's box lies under it (the smallest box wins)
  { const r2 = KN[kidx('route2')], fb = f.box; const inside = (b, x, y) => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h;
    let pt = null; for (let y = fb.y; y < fb.y + fb.h && !pt; y++) for (let x = fb.x; x < fb.x + fb.w && !pt; x++) if (inside(r2.box, x, y)) pt = [x, y];
    c.ok(!!pt, 'the forest pin overlaps Route 2 on the Kanto picture');
    const w0 = { ...m, wmenu: null }; const tapd = C.pointer(w0, { kind: 'tap', x: fb.x + fb.w - 1, y: fb.y + fb.h - 1 }).model;
    c.eq(tapd.wsel, kidx('viridian-forest'), 'a tap on the forest pin\'s far corner (nearer Route 2\'s centre) still selects the forest'); }
  c.ok(C.view(m).nodes.filter((n) => n.pin).map((n) => n.id).join() === 'viridian-forest,mt-moon', 'the pinned nodes are Viridian Forest and Mt. Moon');
  // after a Center heal at a two-stage node the menu opens on the stage that waits (not the cleared one)
  { const pw = { ...m, scene: 'center', wmenu: null, run: { ...m.run, at: 'pewter', cleared: 3 } };
    const after = C.press(pw, 'a').model, vr = C.view(after);
    c.eq([after.scene, !!after.wmenu], ['world', true], 'A in the Center goes back to the Pewter menu');
    c.eq(vr.menu.rows[after.wmenu.cursor].stage, 3, 'after the heal the cursor is on the stage that waits here (Brock), not the cleared one'); }
  m = C.press(m, 'a').model;
  c.eq([m.scene, m.pending && m.pending.stage], ['deploy', 0], 'its first row is Kanto stage 1 (deploy)');
  while (m.cur !== m.run.roster.length) m = C.press(m, 'right').model;
  m = C.press(m, 'a').model;
  c.eq([m.scene, C.stage(m).game.entry.id], ['battle', K.story.stages[0].id], 'BEGIN starts the first Kanto battle');
  firstKanto = m;
  const p = makePlayer(C.stage(m).game);
  for (let i = 0; i < 300000 && m.scene === 'battle'; i++) { const k = p.next(m.inner); if (k === null) break; m = k === 'tick' ? C.tick(m).model : C.press(m, k).model; }
  c.ok(['story', 'gain', 'lost'].includes(m.scene), 'the first Kanto battle plays to an end (' + m.scene + ')');
  if (m.scene !== 'lost') { for (let i = 0; i < 30 && m.scene !== 'world'; i++) m = C.press(m, 'a').model; c.eq([m.scene, m.run.cleared, m.run.region], ['world', 1, 'kanto'], 'won: back on the Kanto map, 1 cleared'); }
  // Johto unchanged: NEW GAME -> JOHTO -> the Johto world as before
  let j = C.press(C.press(C.init({ seed: 1 }), 'a').model, 'a').model;
  if (j.scene === 'fmode') j = C.press(j, 'a').model;   // [trackA:fainting] CASUAL
  j = C.press(C.press(j, 'a').model, 'a').model;
  c.eq([j.scene, j.run.region, j.run.at], ['world', 'johto', 'newbark'], 'NEW GAME -> JOHTO -> a starter starts at New Bark Town as before');
  snap(j, 'johto-world');
}

/* ------------------------------------------------------------------------------------------------ 5. the goldens (hashes only) */
// JOHTO UNCHANGED, frame by frame: the Johto moments below (title -> NEW GAME [-> JOHTO] -> starter -> YES -> world -> walk to Cherrygrove -> deploy ->
// battle) hashed by THE CODE BEFORE THE ZONES (fa7806ff, run once from a git archive of that commit; zones.golden.json "johtoBefore") must equal the
// same moments now. The zones' own moments are in "frames".
const johto = {};
{
  const H = (m, n) => { const r = G.render(m); johto[n] = fnv(r.rgba); if (process.env.ZONES_JOHTO_PNG) writePNG(path.join(process.env.ZONES_JOHTO_PNG, 'johto-' + n + '.png'), 240, 160, r.rgba); };   // (ZONES_JOHTO_PNG=<dir>: the Johto moments as PNGs, to LOOK at before a johtoIntended entry)
  let m = C.init({ seed: 1 }); H(m, 'title'); m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; if (m.scene === 'fmode') m = C.press(m, 'a').model;   /* [trackA:fainting] CASUAL */ H(m, 'starter');
  m = C.press(m, 'right').model; H(m, 'starter-right'); m = C.press(m, 'a').model; H(m, 'starter-confirm'); m = C.press(m, 'a').model;
  // schema 6: Johto's stage 0 is the friend's battle at New Bark (the story track, RULES.md); with it won, the road to Cherrygrove is the one before
  // (the unlock counts moved + 1 with it), so these moments are the code before the zones' (the friend's own stage: pokemonTactics_story_johto_test)
  c.eq(G.regions.johto.story.stages[0].id, 'newbark-friend', 'Johto\'s stage 0 is the friend\'s battle');
  m = { ...m, run: { ...m.run, cleared: 1 } }; H(m, 'world');
  const n = G.region.nodes.find((x) => x.id === 'cherrygrove'); m = C.pointer(m, { kind: 'click', x: n.cx, y: n.cy }).model;
  for (let i = 0; i < 3; i++) m = C.tick(m).model; c.ok(!!m.walk, 'the Johto walking moment is mid-walk'); H(m, 'walking'); for (let i = 0; i < 400 && m.walk; i++) m = C.tick(m).model; H(m, 'cherrygrove-menu');
  m = C.press(m, 'a').model; H(m, 'deploy'); while (m.cur !== m.run.roster.length) m = C.press(m, 'right').model; m = C.press(m, 'a').model;
  for (let i = 0; i < 30; i++) m = C.tick(m).model; H(m, 'battle');
}
if (process.argv.includes('--update')) {
  const prev = fs.existsSync(GOLDEN) ? rd(GOLDEN) : {};
  fs.writeFileSync(GOLDEN, JSON.stringify({ schema: 1, note: 'FNV-1a 32 of the 240x160 RGBA of each named moment (tools/pokemonTactics_zones_test.mjs). Hashes only: no pixels. johtoBefore: the Johto moments rendered by the code before the zones (fa7806ff); --update never rewrites them.', johtoBefore: prev.johtoBefore || johto, ...(prev.johtoIntended ? { johtoIntended: prev.johtoIntended } : {}), frames }, null, 2) + '\n');
  console.log('golden written: ' + GOLDEN);
}
const golden = fs.existsSync(GOLDEN) ? rd(GOLDEN) : null;
c.ok(!!golden, 'zones.golden.json exists (run with --update once, after looking)');
if (golden) {
  for (const [n, h] of Object.entries(frames)) c.eq(h, golden.frames[n], 'frame equals golden: ' + n);
  c.eq(Object.keys(golden.johtoBefore || {}).length, 9, 'the golden holds the nine Johto moments of the code before the zones');
  // johtoIntended: a Johto moment changed ON PURPOSE since, each with its reason (hand-written after looking; --update keeps it, never writes it)
  const intended = golden.johtoIntended || {};
  for (const [n, h] of Object.entries(golden.johtoBefore || {})) {
    if (intended[n]) c.eq(johto[n], intended[n].hash, 'Johto ' + n + ' is the frame changed on purpose: ' + intended[n].why);
    else c.eq(johto[n], h, 'Johto unchanged: ' + n + ' is the frame the code before the zones drew');
  }
  c.eq(frames.title, intended.title ? intended.title.hash : golden.johtoBefore && golden.johtoBefore.title, 'the title is the code before the zones\' (or its intended change)');
}

/* ------------------------------------------------------------------------------------------------ 6. the browser journey */
async function browserJourney(page) {
  const H = 'window.__tacticsHub';
  const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78] };
  const shotDir = process.env.TACTICS_SHOTS || shots;
  const shot = (n) => page.screenshot(path.join(shotDir, n + '.png'));
  const key = async (k) => { await page.press(...KEY[k]); await sleep(40); };
  const ev = (s) => page.eval(s);
  const boot = async (url) => { await page.navigate(url); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 }); c.eq(st, 'ready', 'browser: the page boots to ready', await ev(`${H}.error`)); await sleep(300); };
  const camp = () => ev(`${H}.campaign()`);
  const canvasRect = () => ev(`(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
  const tapAt = async (x, y) => { const r = await canvasRect(); await page.tap(r.x + (x / 240) * r.w, r.y + (y / 160) * r.h); await sleep(80); };
  await boot(BASE + '/pokemonTactics/?story=0&seed=1');
  await ev(`localStorage.clear()`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=1');
  await ev(`${H}.pause(true)`);
  await key('a');
  let cv = await ev(`${H}.cview()`);
  c.eq([cv.scene, cv.zones && cv.zones.map((z) => z.id)], ['zone', ['johto', 'kanto-uv']], 'browser: NEW GAME (keys) opens CHOOSE A STARTING ZONE with Johto and Kanto');
  await ev(`${H}.tick(1)`); await shot('b01_zone');
  const said = await ev(`${H}.said()`);
  c.ok(said.includes(WORDS.chooseZone) && said.includes(WORDS.zoneKanto), 'browser: the zone words were drawn in the picture');
  // a stored SoulGold Kanto run (the hidden zone) still CONTINUEs after a reload
  const legacy = P.encodeSave({ starter: 4, roster: [{ species: 4, level: 5, exp: 0, held: 0 }], cleared: 0, at: 'pallet', bag: {}, region: 'kanto' }, null, 1);
  await ev(`localStorage.setItem('tactics.campaign.v1', ${JSON.stringify(legacy)})`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=1');
  await ev(`${H}.pause(true)`);
  c.eq((await ev(`${H}.cview()`)).title.menu.rows.map((r) => r.id)[0], 'continue', 'browser: a stored SoulGold Kanto run offers CONTINUE');
  await key('a');
  const cc = await camp();
  c.eq([cc.scene, cc.run.region, cc.run.at], ['world', 'kanto', 'pallet'], 'browser: CONTINUE resumes the SoulGold Kanto run');
  await ev(`${H}.tick(1)`); await shot('b04_kanto_world');
  // Johto unchanged: a fresh profile, NEW GAME -> JOHTO -> the starter -> New Bark Town
  await ev(`localStorage.clear()`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=1');
  await ev(`${H}.pause(true)`);
  await key('a'); await ev(`${H}.tick(1)`); await key('a'); await key('a');   // [trackA:fainting] (the fainting-mode picker: CASUAL)
  c.eq([(await camp()).scene, (await camp()).zone], ['starter', 'johto'], 'browser: NEW GAME -> JOHTO -> CASUAL opens the Johto starters');
  await key('a'); await key('a');
  const jr = (await camp()).run;
  c.eq([(await camp()).scene, jr.region, jr.at], ['world', 'johto', 'newbark'], 'browser: the Johto run starts at New Bark Town as before');
  await ev(`${H}.tick(1)`); await shot('b07_johto_world');
}
if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => { await page.setViewport(390, 844, { mobile: true, dpr: 2 }); await browserJourney(page); });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
console.log('screenshots: ' + shots);
c.finish();
