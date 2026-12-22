// tools/pokemonTactics_world_test.mjs -- THE WORLD MAP (the world outside the battles): the region map decoded from the ROM, its nodes and roads, the
// unlock order, the ROM wild tables and the wild draw, the wild battle + recruit, the Pokemon Center heal, the party screen, the save schema 2 and its
// migration from schema 1, every drawn word accounted for; then (TACTICS_BROWSER=1) a phone-sized headless-Chrome journey: new game -> starter ->
// world map -> walk to Cherrygrove -> battle -> back on the map -> a wild battle on Route 30 -> the Center heals -> reload -> CONTINUE on the map.
//
//   node tools/pokemonTactics_world_test.mjs
//   TACTICS_PORT=8520 TACTICS_CDP=9760 TACTICS_BROWSER=1 node tools/pokemonTactics_world_test.mjs
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: expected values are ids (the manifest's) or are read from the ROM at run time.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep, fnv } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics world map');
const rom = readRom();
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = rd(tfile('stage.manifest.json')), storyManifest = rd(tfile('story.manifest.json')), textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const W = await tmod('world.js');
const { encodeSave, decodeSave, newMember, expGain, SAVE_SCHEMA } = await tmod('progress.js');
const { WORDS, isLedgerText, word } = await tmod('words.js');
const { pcLines } = await tmod('catch_art.js');   // [catch]
const { romLines, PARTY_KEYS } = await tmod('romlines.js');   // [party]
const { classifyGrid, stepTo } = await tmod('terrain.js');
const { spawnCells } = await tmod('reach.js');
const { loadFieldStage } = await tmod('field.js');
const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
/** (zones) title -> NEW GAME -> (CHOOSE A STARTING ZONE: JOHTO, the first row) -> the starter under the cursor -> YES */
const newJohto = (m) => { m = G.C.press(m, 'a').model; if (m.scene === 'zone') m = G.C.press(m, 'a').model; if (m.scene === 'fmode') m = G.C.press(m, 'a').model;   /* [trackA:fainting] CASUAL */ return G.C.press(G.C.press(m, 'a').model, 'a').model; };
const SMJ = (await tmod('story.js')).regionManifest(storyManifest, 'johto');       // (zones) the Johto zone as a schema-1 manifest
const { C, story, region } = G, pack = G.kit.pack, SW = G.saveWorld, NODES = region.nodes;
const idx = (id) => NODES.findIndex((n) => n.id === id);
const shots = outDir('world');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const snap = (m, n) => writePNG(path.join(shots, n + '.png'), 480, 320, scaleRGBA(240, 160, G.render(m).rgba, 2).rgba);

/* ------------------------------------------------------------------------------------------------ 1. the region map from the ROM */
{
  const pic = region.picture;
  c.eq([pic.width, pic.height, pic.rgba.length], [240, 160, 240 * 160 * 4], 'the region map is one 240x160 picture');
  const R = SMJ.world.regionMap, pal = [];
  for (let i = 0; i < R.colors; i++) { const v = rom[R.palette + 2 * i] | (rom[R.palette + 2 * i + 1] << 8); pal.push(v); }
  c.ok(pal.every((v) => (v & 0x8000) === 0), 'the region palette is 32 BGR555 colours with bit 15 clear (GBA-valid)');
  const allowed = new Set(pal.map((v) => { const e = (x) => (x << 3) | (x >> 2); return e(v & 31) + ',' + e((v >> 5) & 31) + ',' + e((v >> 10) & 31); }));
  let bad = 0; const used = new Set();
  for (let i = 0; i < pic.rgba.length; i += 4) { const k = pic.rgba[i] + ',' + pic.rgba[i + 1] + ',' + pic.rgba[i + 2]; used.add(k); if (!allowed.has(k) || pic.rgba[i + 3] !== 255) bad++; }
  c.eq(bad, 0, 'every pixel of the region map is a colour of the ROM region palette, opaque');
  c.ok(used.size >= 12, 'the picture uses many of its colours (' + used.size + ')');
  c.eq(W.regionPicture(rom, R).rgba.length, pic.rgba.length, 'the picture decodes the same way twice');
  console.log('region map fnv ' + fnv(pic.rgba) + ', ' + used.size + ' colours');
}

/* ------------------------------------------------------------------------------------------------ 2. nodes and roads */
{
  c.eq(NODES.map((n) => n.id), SMJ.world.nodes.map((n) => n.id), 'one node per manifest node, in order');
  for (const n of NODES) {
    c.ok(n.name.length > 0, 'node ' + n.id + ': the ROM section name decodes (section ' + n.section + ')');
    c.ok(n.box.x >= 0 && n.box.y >= 0 && n.box.x + n.box.w <= 240 && n.box.y + n.box.h <= 160, 'node ' + n.id + ': its ROM box is on the visible map');
    const ms = rom.subarray(SMJ.world.sections.offset + n.section * 8, SMJ.world.sections.offset + n.section * 8 + 4);
    c.eq([n.box.x, n.box.y, n.box.w, n.box.h], [(ms[0] + 1) * 8, (ms[1] + 1) * 8, ms[2] * 8, ms[3] * 8], 'node ' + n.id + ': the box is gRegionMapEntries[section] as measured');
    const mi = G.kit.world.maps().find((x) => x.group === n.maps[0][0] && x.num === n.maps[0][1]);
    c.eq(mi.regionSection, n.section, 'node ' + n.id + ': the section is its first map\'s ROM regionSection');
  }
  for (const s of story.stages) { const i = W.nodeOfStage(region, story.stages.indexOf(s)); c.ok(NODES[i].maps.some(([g, n]) => g === s.entry.map.group && n === s.entry.map.num), 'stage ' + s.id + ' sits on the node holding its ROM map (' + NODES[i].id + ')'); }
  const edges = [];
  region.adj.forEach((a, i) => a.forEach((j) => { if (i < j) edges.push(NODES[i].id + '-' + NODES[j].id); }));
  c.eq(edges, ['newbark-route29', 'route29-cherrygrove', 'cherrygrove-route30', 'route30-route31', 'route31-violet', 'violet-sprout'], 'the roads follow the ROM: New Bark - Route 29 - Cherrygrove - Route 30 - Route 31 - Violet - Sprout Tower');
  // each road is backed by a ROM connection or a ROM warp
  const world = G.kit.world;
  region.adj.forEach((a, i) => a.forEach((j) => {
    if (i > j) return;
    const ok = NODES[i].maps.some(([g, n]) => W.connectionsOf(rom, g, n).some((x) => NODES[j].maps.some(([g2, n2]) => x.group === g2 && x.num === n2)) || world.map(g, n).events.warps.some((wp) => NODES[j].maps.some(([g2, n2]) => wp.destGroup === g2 && wp.destNum === n2)))
      || NODES[j].maps.some(([g, n]) => W.connectionsOf(rom, g, n).some((x) => NODES[i].maps.some(([g2, n2]) => x.group === g2 && x.num === n2)) || world.map(g, n).events.warps.some((wp) => NODES[i].maps.some(([g2, n2]) => wp.destGroup === g2 && wp.destNum === n2)));
    c.ok(ok, 'road ' + NODES[i].id + '-' + NODES[j].id + ' is a ROM connection or warp');
  }));
  // connections read both ways (Route 29 left -> Cherrygrove, Cherrygrove right -> Route 29)
  c.ok(W.connectionsOf(rom, 0, 11).some((x) => x.dir === 3 && x.group === 0 && x.num === 1) && W.connectionsOf(rom, 0, 1).some((x) => x.dir === 4 && x.group === 0 && x.num === 11), 'a ROM connection is read the same from both of its maps');
  c.ok(NODES[idx('cherrygrove')].center && NODES[idx('violet')].center && !NODES[idx('newbark')].center, 'Cherrygrove and Violet have a ROM Pokemon Center behind a warp; New Bark has none');
  for (const id of ['cherrygrove', 'violet']) { const ce = NODES[idx(id)].center; c.ok(G.kit.world.centers.some((x) => x.group === ce.group && x.num === ce.num), id + ': its Center map ' + ce.group + '.' + ce.num + ' is one of the ROM\'s Centers'); }
}

/* ------------------------------------------------------------------------------------------------ 3. the unlock order */
{
  const N = story.stages.length;
  for (let cl = 0; cl <= N; cl++) {
    const open = NODES.filter((n) => W.isOpen(n, cl)).map((n) => n.id);
    if (cl < N) {
      const at = W.nodeOfStage(region, cl);
      c.ok(W.pathBetween(region, region.start, at, cl).length > 0, 'with ' + cl + ' cleared, the node of stage ' + (cl + 1) + ' (' + NODES[at].id + ') can be walked to');
      c.eq(W.pendingAt(region, at, cl), cl, 'with ' + cl + ' cleared, stage ' + (cl + 1) + ' waits on its node');
    }
    for (const n of NODES) for (const s of n.stages) c.ok(n.need <= s, 'node ' + n.id + ' opens no later than its stage ' + (s + 1));
    if (cl === 0) c.eq(open, ['newbark', 'route29', 'cherrygrove'], 'a new run can walk only New Bark, Route 29 and Cherrygrove');
  }
  c.eq(W.pathBetween(region, region.start, idx('route30'), 0), [], 'a locked node cannot be walked to');
  c.eq(W.pathBetween(region, region.start, idx('cherrygrove'), 0).map((i) => NODES[i].id), ['newbark', 'route29', 'cherrygrove'], 'the road from New Bark to Cherrygrove passes Route 29');
  c.eq(NODES[W.nodeToward(region, region.start, 'left', 0)].id, 'route29', 'LEFT from New Bark moves the cursor to Route 29');
  c.eq(W.nodeToward(region, region.start, 'up', 0), region.start, 'UP from New Bark with nothing open that way keeps the cursor');
}

/* ------------------------------------------------------------------------------------------------ 4. the ROM wild tables and the draw */
{
  const Wm = SMJ.world.wild;
  for (const n of NODES.filter((x) => x.wild)) {
    const t = n.wild;
    c.eq(t.slots.length, 12, 'node ' + n.id + ': 12 land slots');
    c.ok(t.rate > 0 && t.rate <= 100, 'node ' + n.id + ': a land encounter rate (' + t.rate + ')');
    c.ok(t.slots.every((s) => pack.species[s.species] && s.min >= 1 && s.max <= 100 && s.min <= s.max), 'node ' + n.id + ': every slot a ROM species with a level range');
    // independent re-read: the header with this group/num, its first pointer, the 4-byte slots
    let hit = -1; for (let i = 0; i < Wm.max; i++) { const o = Wm.offset + i * Wm.stride; if (rom[o] === 0xff && rom[o + 1] === 0xff) break; if (rom[o] === t.group && rom[o + 1] === t.num) { hit = o; break; } }
    c.ok(hit >= 0, 'node ' + n.id + ': a wild header for map ' + t.group + '.' + t.num);
    const u32 = (o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
    const info = u32(hit + 4) - 0x08000000, mons = u32(info + 4) - 0x08000000;
    c.eq(t.slots.map((s, k) => [s.min, s.max, s.species]), t.slots.map((_, k) => [rom[mons + 4 * k], rom[mons + 4 * k + 1], rom[mons + 4 * k + 2] | (rom[mons + 4 * k + 3] << 8)]), 'node ' + n.id + ': the slots are the ROM bytes');
    // its field: both sides can reach each other on the ROM terrain
    const st = loadFieldStage(G.kit.world, n.field), t2 = classifyGrid(st.raw), unit = { traits: { flying: false, water: false, surf: false } };
    const sp = spawnCells(t2, unit, st.anchors[0], 4, []), fp = spawnCells(t2, unit, st.anchors[1], 4, sp);
    const bfs = (from) => { const seen = new Set([from]), q = [from]; while (q.length) { const x = q.shift(); for (const d of ['down', 'up', 'left', 'right']) { const r = stepTo(t2, unit, x, d); if (r && !seen.has(r.to)) { seen.add(r.to); q.push(r.to); } } } return seen; };
    c.ok(sp.length === 4 && fp.length === 4 && fp.every((x) => bfs(sp[0]).has(x)) && sp.every((x) => bfs(fp[0]).has(x)), 'node ' + n.id + ': its wild field lets both sides walk to each other (ROM collision, ledges, heights)');
  }
  c.eq(W.LAND_ODDS.reduce((a, b) => a + b, 0), 100, 'the land-slot odds add up to 100');
  const t = NODES[idx('route29')].wild, a = W.drawWild(t, 77, 4), b = W.drawWild(t, 77, 4);
  c.eq(a, b, 'the wild draw is deterministic for a seed');
  const sp = new Set(t.slots.map((s) => s.species));
  let ok = true; const seen = new Map();
  for (let s = 1; s <= 400; s++) for (const f of W.drawWild(t, s, 1).foes) { const sl = t.slots.filter((x) => x.species === f.species); ok = ok && sp.has(f.species) && sl.some((x) => f.level >= x.min && f.level <= x.max); seen.set(f.species, (seen.get(f.species) || 0) + 1); }
  c.ok(ok, 'every drawn wild Pokemon is a ROM slot species at a level its slot allows (400 draws)');
  c.eq(seen.size, sp.size, 'every species of the Route 29 table turns up in 400 draws', J([...seen]));
  c.eq(W.encounterChance(20), 40, 'the encounter chance is twice the ROM land rate (site choice)');
  c.eq(expGain(pack, 16, 4, true), Math.floor((pack.species[16].expYield * 4) / 7), 'a wild knock-out gives floor(yield*L/7) EXP (no trainer bonus)');
}

/* ------------------------------------------------------------------------------------------------ 5. a Node journey on the world map */
const ST = story.starters;
function walkTo(m, id) {
  const n = NODES[idx(id)];
  m = C.pointer(m, { kind: 'click', x: n.cx, y: n.cy }).model;
  for (let i = 0; i < 400 && m.scene === 'world' && m.walk; i++) m = C.tick(m).model;
  return m;
}
function menuTo(m, id) {
  if (!m.wmenu) m = C.press(m, 'a').model;
  const rows = C.menuRows(m, m.wsel);
  for (let i = 0; i < 10 && rows[m.wmenu.cursor].id !== id; i++) m = C.press(m, 'down').model;
  return C.press(m, 'a').model;
}
function begin(m) { while (m.cur !== m.run.roster.length) m = C.press(m, 'right').model; return C.press(m, 'a').model; }
function fight(m) {
  const p = makePlayer(C.stage(m).game);
  for (let i = 0; i < 300000 && m.scene === 'battle'; i++) { const k = p.next(m.inner); if (k === null) break; m = k === 'tick' ? C.tick(m).model : C.press(m, k).model; }
  return m;
}
function journey(seed, starterIdx) {
  const log = {};
  let m = C.init({ seed });
  m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; if (m.scene === 'fmode') m = C.press(m, 'a').model;   /* [trackA:fainting] CASUAL */     // (zones) NEW GAME -> JOHTO
  while (m.cur !== starterIdx) m = C.press(m, 'right').model; m = C.press(C.press(m, 'a').model, 'a').model;
  log.world0 = m;
  // (save schema 8) stage 0 is the friend's battle, waiting here at New Bark: A opens New Bark's menu on it
  m = C.press(m, 'a').model; if (m.wmenu) m = C.press(m, 'a').model; log.friendDeploy = m;   // A: New Bark's menu, A: its stage row
  if (m.scene !== 'deploy') return null;
  m = fight(begin(m));
  if (m.scene === 'lost') return null;
  while (m.scene === 'story') m = C.press(m, 'a').model;
  for (let i = 0; i < 4 && m.scene !== 'world'; i++) m = C.press(m, 'a').model;
  log.friendBack = m;
  m = walkTo(m, 'cherrygrove'); log.arrived = m;
  m = C.press(m, 'a').model; log.deploy = m;
  m = fight(begin(m));
  if (m.scene === 'lost') return null;
  while (m.scene === 'story') m = C.press(m, 'a').model;
  for (let i = 0; i < 40 && m.scene === 'gain'; i++) m = C.press(m, 'a').model;      // (tfix-4) the EXP bars fill, the level-up pages, NEXT
  if (m.scene === 'recruit') m = C.press(m, 'a').model;
  log.back = m;
  m = walkTo(m, 'route30'); log.r30 = m;
  m = menuTo(m, 'wild'); log.wildDeploy = m;
  m = fight(begin(m));
  if (m.scene !== 'gain' && m.scene !== 'story') return null;
  // (v2 merge) the journey wants a wild battle won by a KNOCK-OUT (a wild Pokemon at 1/4 HP may flee instead: no EXP), as the campaign test's koWin
  if (!(m.inner && m.inner.sim && m.inner.sim.units.some((u) => u.side === 1 && u.hp <= 0 && !u.caught))) return null;
  log.wildGain = m;
  for (let i = 0; i < 40 && m.scene === 'gain'; i++) m = C.press(m, 'a').model; log.wildRecruit = m;
  if (m.scene === 'recruit') { c.eq(m.recruit.cursor, m.recruit.options.length, 'F97: RECRUIT opens on SKIP'); m = C.press(m, 'left').model; while (m.recruit.cursor > 0) m = C.press(m, 'left').model; m = C.press(m, 'a').model; }   // the cursor to the first wild Pokemon, then A
  log.afterWild = m;
  return log;
}
let J1 = null, jSeed = 0, jStarter = 0;
for (let seed = 1; seed <= 30 && !J1; seed++) for (let k = 0; k < 3 && !J1; k++) { const r = journey(seed, k); if (r) { J1 = r; jSeed = seed; jStarter = k; } }
c.ok(!!J1, 'a Node journey: the friend at New Bark won, Cherrygrove won, then a wild battle on Route 30 won (seed ' + jSeed + ', starter #' + jStarter + ')');
if (J1) {
  snap(J1.world0, 'n1_world'); snap(J1.arrived, 'n2_cherrygrove_menu'); snap(J1.deploy, 'n3_deploy'); snap(J1.back, 'n4_back');
  c.eq([J1.world0.scene, J1.world0.run.at], ['world', 'newbark'], 'a new run starts on the world map at New Bark');
  c.eq([J1.friendDeploy.scene, J1.friendDeploy.pending && J1.friendDeploy.pending.stage, story.stages[0].id], ['deploy', 0, 'newbark-friend'], 'a new run: A at New Bark opens the deploy screen of stage 1, the friend\'s battle');
  c.eq([J1.friendBack.scene, J1.friendBack.run.at, J1.friendBack.run.cleared], ['world', 'newbark', 1], 'the friend beaten: back on the map at New Bark, 1 cleared');
  c.ok(!W.isOpen(NODES[idx('route30')], 1), 'Route 30 stays shut until the rival is beaten too');
  c.eq([J1.arrived.run.at, J1.arrived.wmenu && C.menuRows(J1.arrived, J1.arrived.wsel)[J1.arrived.wmenu.cursor].stage], ['cherrygrove', 1], 'walking to Cherrygrove (past Route 29 without stopping) opens its menu on stage 2');
  c.eq([J1.deploy.scene, J1.deploy.pending.kind, J1.deploy.pending.stage], ['deploy', 'story', 1], 'its first row is the preparations (deploy) screen of stage 2');
  c.eq([J1.back.scene, J1.back.run.at, J1.back.run.cleared], ['world', 'cherrygrove', 2], 'after the stage: back on the world map at Cherrygrove, 2 cleared');
  c.ok(W.isOpen(NODES[idx('route30')], J1.back.run.cleared), 'clearing stage 2 (the rival) opens Route 30');
  const wd = J1.wildDeploy;
  snap(wd, 'n5_wild_deploy');
  c.eq([wd.scene, wd.pending.kind, wd.pending.node], ['deploy', 'wild', idx('route30')], 'WILD on Route 30 opens the deploy screen of a wild battle');
  const t30 = NODES[idx('route30')].wild;
  c.ok(wd.pending.foes.every((f) => t30.slots.some((s) => s.species === f.species && f.level >= s.min && f.level <= s.max)), 'the wild Pokemon are drawn from Route 30\'s ROM table', J(wd.pending.foes));
  c.eq(wd.pending.foes.length, Math.min(4, wd.run.roster.length), 'as many wild Pokemon as members you may deploy');
  const g = G.wildGame(idx('route30'), wd.pending.foes, [newMember(pack, ST[0].species, 5)]);
  c.eq(g.units.filter((u) => u.side === 1).map((u) => [u.species, u.level]), wd.pending.foes.map((f) => [f.species, f.level]), 'the wild battle fields those wild Pokemon');
  snap(J1.wildGain, 'n6_wild_gain');
  c.ok(J1.wildGain.gain.rows.some((r) => r.exp > 0), 'a wild knock-out gave EXP', J(J1.wildGain.gain.rows));
  c.eq(J1.wildGain.run.cleared, 2, 'a wild battle does not advance the story');
  if (J1.wildRecruit.scene === 'recruit') {
    snap(J1.wildRecruit, 'n7_wild_recruit');
    c.eq(J1.wildRecruit.recruit.options.map((o) => o.species), [...new Set(wd.pending.foes.map((f) => f.species + ':' + f.level))].map((k) => Number(k.split(':')[0])), 'the recruit choice is the wild Pokemon you beat');
    c.eq(J1.afterWild.run.roster.length, J1.wildRecruit.run.roster.length + 1, 'taking one adds it to the roster');
    c.eq(J1.afterWild.run.roster[J1.afterWild.run.roster.length - 1].species, J1.wildRecruit.recruit.options[0].species, 'the recruit is the chosen wild Pokemon');
  } else c.ok((J1.wildGain.inner.sim.feat || []).includes('catch') && J1.wildRecruit.scene !== 'recruit', "the wild win offers a recruit (no feature 'catch') / none with 'catch', where catching replaces it", J1.wildRecruit.scene);   // [catch]
  let m = J1.afterWild;
  if (m.run.roster.length < 2) m = { ...m, run: { ...m.run, roster: [...m.run.roster, newMember(pack, 16, 5)] } };   // [catch] rules 3 recruits nothing: a second member (as a catch would add) for the PARTY checks below
  c.eq([m.scene, m.run.at], ['world', 'route30'], 'after the wild battle: back on the map at Route 30');
  // HP carried: a member that took damage keeps it; the Center restores it
  const hurt = m.run.roster.filter((x) => Number.isInteger(x.hp)).length;
  console.log('after two battles: ' + hurt + ' member(s) carry damage: ' + J(m.run.roster));
  m = { ...m, run: { ...m.run, roster: m.run.roster.map((x, i) => (i === 0 ? { ...x, hp: 1 } : x)) } };
  m = walkTo(m, 'cherrygrove');
  c.eq([m.scene, m.run.at, !!m.wmenu], ['world', 'cherrygrove', false], 'walking back to a cleared town opens no menu by itself');
  m = menuTo(m, 'center');
  snap(m, 'n8_center');
  c.eq(m.scene, 'center', 'POKEMON CENTER opens the Center (the town\'s ROM Center map behind the message)');
  c.ok(m.run.roster.every((x) => x.hp === undefined), 'the Center restores every member to full HP');
  m = C.press(m, 'a').model;
  c.eq([m.scene, !!m.wmenu], ['world', true], 'A leaves the Center back to the town menu');
  // the party: view a member, reorder
  m = menuTo(m, 'party');
  snap(m, 'n9_party');
  c.eq(m.scene, 'party', 'PARTY opens the roster');
  const order0 = m.run.roster.map((x) => x.species);
  m = C.press(m, 'a').model; c.ok(m.scene === 'party' && !!m.party.menu, '[party] A on a member: its menu'); m = C.press(m, 'a').model; snap(m, 'n10_member');
  const mv = C.view(m);
  c.eq(m.scene, 'member', 'A on a member shows its card');
  c.ok(mv.member.stats.length === 5 && mv.member.stats.every((s) => s.value > 0 && s.label.length > 0) && mv.member.moves.length >= 1, 'the card shows the five ROM stat names with values and the moves', J(mv.member));
  c.eq(mv.member.stats.map((s) => s.label), ['atk', 'def', 'spa', 'spd', 'spe'].map((k) => G.kit.text.compose('stat.' + k, {})), 'the stat names are the ROM\'s battle words');
  m = C.press(m, 'a').model; c.eq([m.scene, m.party.hold], ['party', 0], 'SWAP picks the member up');
  m = C.press(m, 'right').model; m = C.press(m, 'a').model;
  c.eq(m.run.roster.map((x) => x.species), [order0[1], order0[0], ...order0.slice(2)], 'A on another member swaps the two (Fire Emblem preparations)');
  m = C.press(m, 'b').model; c.eq([m.scene, !!m.wmenu], ['world', true], 'B leaves the party back to the town menu');
  // SAVE + the save record
  m = menuTo(m, 'save'); c.eq(m.wmsg, [WORDS.saving], 'SAVE says SAVING... until the page has written it (F102)');
  c.eq(C.saveResult(m, true).wmsg, [WORDS.saved], 'SAVE shows SAVED once the write succeeded'); c.eq(C.saveResult(m, false).wmsg, [WORDS.notSaved, WORDS.noStorage], 'a refused write: NOT SAVED + why (F102)'); m = C.saveResult(m, true);
  const rec = C.saveRecord(m);
  c.ok(rec && rec.key === 'campaign' && rec.record.run.at === 'cherrygrove' && rec.record.battle === null, 'the save record holds the run at Cherrygrove');
  const back = decodeSave(pack, encodeSave(rec.record.run, null, 3), story.stages.length, SW);
  c.eq(back && back.run, rec.record.run, 'save round trip (schema ' + SAVE_SCHEMA + ')');
  let m2 = C.press(C.init({ seed: 9, saved: back }), 'a').model;
  c.eq([m2.scene, m2.run.at, m2.wsel], ['world', 'cherrygrove', idx('cherrygrove')], 'CONTINUE returns to the world map at the saved node');
  // the words: every string the world screens drew
  G.said(m);
  const all = [J1.world0, J1.arrived, J1.deploy, J1.back, J1.wildDeploy, J1.wildGain, J1.wildRecruit, J1.afterWild];
  let x = walkTo(J1.back, 'route30'); all.push(x); x = menuTo(x, 'party'); all.push(x); x = C.press(x, 'a').model; all.push(x);
  x = walkTo(J1.back, 'cherrygrove'); x = menuTo(x, 'center'); all.push(x);
  for (const mm of all) G.render(mm);
  const said = [...new Set(G.said(m))];
  const names = new Set(); for (const sp of pack.species) if (sp && sp.name) names.add(sp.name); for (const mvv of pack.moves) if (mvv && mvv.name) names.add(mvv.name);
  for (const s of story.stages) names.add(s.name); for (const n of NODES) names.add(n.name);
  for (const k of ['atk', 'def', 'spa', 'spd', 'spe']) names.add(G.kit.text.compose('stat.' + k, {}));
  for (const t of Object.values(pcLines(G.kit.rom))) names.add(t);                     // [catch] the PC row is the ROM's "Move Pokemon"
  { const RL = romLines(G.kit.rom); for (const k of PARTY_KEYS) for (const t of String(RL.party(k) || '').split('\n')) names.add(t); }   // [party] the party menu's ROM words and question
  // (saves track) the summary's ROM ability name + short text and ROM nature names; a stage row's title: its last ROM trainer (class + name) + the words.js +N
  for (const a of pack.abilities || []) if (a) { names.add(a.name); names.add(String(a.short || '').replace(/\n/g, ' ')); }
  for (const n of pack.natures || []) if (n) names.add(n.name);
  for (const st of story.stages) for (const s0 of story.starters) { const ts = st.trainers(s0.species), t = ts[ts.length - 1]; if (!t) continue; const nm = [t.trainer.className, t.trainer.name].filter(Boolean).join(' '); names.add(nm); names.add(nm + ' ' + word('plusN', { n: ts.length - 1 })); }
  const lines = story.stages.flatMap((st) => ST.flatMap((s) => st.trainers(s.species).flatMap((t) => [t.intro, t.defeat]))).join(' ').replace(/\\p|\n/g, ' ').replace(/\s+/g, ' ');
  const token = (s) => /^[\s0-9/%\-x+.]*(\{(LV|PP|CURSOR|UP|DOWN|MALE|FEMALE)\}[0-9]*)?[\s0-9/%\-x+.]*$/.test(s);   // [mart] (UP, DOWN: the scrolling node menu's ROM arrow glyphs; MALE, FEMALE: the party slot's ROM gender marks)
  const bad = said.filter((s) => !(names.has(s) || isLedgerText(s) || token(s) || lines.includes(s.replace(/\s+/g, ' ').trim())));
  c.eq(bad, [], 'every string the world screens drew is a ROM name, a ROM stat word, a ROM story line, a words.js entry or a token (' + said.length + ' strings)');
  for (const k of ['wild', 'wildBattle', 'center', 'party', 'save', 'swap', 'healed', 'hpOf']) { const s = WORDS[k].replace(/\{[a-z]\}/g, '1'); c.eq(G.kit.ui.safeText(s), s, 'world ledger word is in the ROM font: ' + k); }
}

/* ------------------------------------------------------------------------------------------------ 6. a random wild battle on arrival (the FFT green dot) */
{
  let found = null, quiet = null;
  for (let seed = 1; seed <= 60 && (!found || !quiet); seed++) {
    let m = C.init({ seed }); m = newJohto(m);
    m = C.press(m, 'left').model; const r = C.press(m, 'a'); m = r.model;
    const fx = [];
    for (let i = 0; i < 100 && m.walk; i++) { const t = C.tick(m); m = t.model; fx.push(...t.effects); }
    if (m.scene === 'deploy' && !found) found = { seed, m, fx };
    if (m.scene === 'world' && !quiet) quiet = { seed, m };
  }
  c.ok(!!found && !!quiet, 'stopping on Route 29 sometimes starts a wild battle and sometimes does not (seeds ' + (found && found.seed) + ' / ' + (quiet && quiet.seed) + ')');
  if (found) {
    c.eq(found.m.pending.kind, 'wild', 'the random battle is a wild one');
    const t29 = NODES[idx('route29')].wild;
    c.ok(found.m.pending.foes.every((f) => t29.slots.some((s) => s.species === f.species)), 'its wild Pokemon are from Route 29\'s ROM table');
    c.ok(found.fx.some((e) => e.type === 'wild'), 'a wild effect is raised');
    const fled = C.press(found.m, 'b').model;
    c.eq([fled.scene, fled.run.at], ['world', 'route29'], 'B on a wild deploy screen runs away, back on the map');
  }
}

/* ------------------------------------------------------------------------------------------------ 7. the save: schema 2, migration from schema 1, corruption */
{
  const N = story.stages.length;
  const r1 = { starter: 155, roster: [newMember(pack, 155, 8), newMember(pack, 16, 6)], cleared: 3 };
  const v1 = JSON.stringify({ v: 1, kind: 'tactics.campaign', run: r1, battle: null, at: 7 });
  const m1 = decodeSave(pack, v1, N, SW);
  c.ok(m1 && m1.migrated, 'a schema-1 save is migrated, not refused');
  c.eq(m1 && m1.run.at, NODES[W.nodeOfStage(region, 3)].id, 'migration puts the run at the node of the last stage cleared (old stage 3, Route 31: stage 4 since schema 8)');
  c.eq(m1 && [m1.run.roster, m1.run.cleared, m1.at], [r1.roster, 4, 7], 'migration keeps the roster, the progress (3 old stages = 4: the friend\'s battle is stage 1 since schema 8) and the time');
  const v1b = JSON.stringify({ v: 1, kind: 'tactics.campaign', run: { ...r1, cleared: 0 }, battle: null });
  c.eq(decodeSave(pack, v1b, N, SW).run.at, 'newbark', 'a schema-1 save with nothing cleared starts at New Bark');
  const bat1 = { stage: 2, deploy: [0], roster: [r1.roster[0]], seed: 5, commands: [{ t: 'end' }] };
  const mb = decodeSave(pack, JSON.stringify({ v: 1, kind: 'tactics.campaign', run: r1, battle: bat1 }), N, SW);
  c.eq(mb && [mb.battle.kind, mb.battle.node, mb.battle.stage, mb.battle.commands], ['story', 'route31', 3, bat1.commands], 'a schema-1 battle in progress becomes a story battle on its stage\'s node (old stage 2 = Route 31\'s, 3 since schema 6)');
  const res = C.press(C.init({ seed: 4, saved: mb }), 'a').model;
  c.eq([res.scene, C.stage(res).game.entry.id], ['battle', story.stages[3].id], 'the migrated battle resumes');
  const run = { ...r1, at: 'route30', roster: [{ ...r1.roster[0], hp: 7 }, r1.roster[1]] };
  const wb = { kind: 'wild', stage: -1, node: 'route30', foes: [{ species: 13, level: 3 }], deploy: [1, 0], roster: [run.roster[1], run.roster[0]], seed: 9, commands: [] };
  const rt = decodeSave(pack, encodeSave(run, wb, 1), N, SW);
  c.eq(rt && [rt.run, rt.battle], [run, wb], 'schema 2 round trip: carried HP + a wild battle in progress');
  const enc = encodeSave(run, wb, 1);
  const bad = {
    'unknown node': enc.replace('"at":"route30"', '"at":"atlantis"'),
    'wild battle on a node with no wild table': enc.replace('"node":"route30"', '"node":"newbark"'),
    'wild battle with a stage': enc.replace('"stage":-1', '"stage":1'),
    'wild foe unknown species': enc.replace('"species":13,', '"species":99999,'),
    'hp 0': enc.replace('"hp":7', '"hp":0'),
    'no world node at all': JSON.stringify({ v: 2, kind: 'tactics.campaign', run: r1, battle: null }),
    'story battle with no kind': enc.replace('"kind":"wild"', '"kind":"other"'),
  };
  for (const [k, s] of Object.entries(bad)) c.eq(decodeSave(pack, s, N, SW), null, 'a bad schema-2 save is refused: ' + k);
  // a wild battle mid-way, saved and resumed: the same sim hash
  let m = C.init({ seed: 11 }); m = newJohto(m);
  m = { ...m, run: { ...m.run, cleared: 2 } };   // the friend and the rival beaten: Route 30 open
  m = walkTo(m, 'route30'); m = menuTo(m, 'wild'); m = begin(m);
  const p = makePlayer(C.stage(m).game);
  for (let i = 0; i < 20000 && C.stage(m).game.tactics.commands(m.inner).length < 4; i++) { const k = p.next(m.inner); if (k === null) break; m = k === 'tick' ? C.tick(m).model : C.press(m, k).model; }
  const rec = C.saveRecord(m);
  c.ok(rec && rec.record.battle && rec.record.battle.kind === 'wild' && rec.record.battle.commands.length >= 4, 'a wild battle mid-way is saved with its wild Pokemon and commands');
  const d = decodeSave(pack, encodeSave(rec.record.run, rec.record.battle, 1), N, SW);
  const m3 = C.press(C.init({ seed: 2, saved: d }), 'a').model;
  c.eq(C.stage(m3).game.tactics.hash(m3.inner), C.stage(m).game.tactics.hash(m.inner), 'CONTINUE resumes the wild battle with the same sim hash');
}

/* ------------------------------------------------------------------------------------------------ 8. the browser journey */
async function browserJourney(page) {
  const H = 'window.__tacticsHub';
  const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78], start: ['p', 'KeyP', 80] };
  const shot = (n) => page.screenshot(path.join(shots, n + '.png'));
  const key = async (k) => { await page.press(...KEY[k]); await sleep(30); };
  const ev = (s) => page.eval(s);
  const boot = async (url) => { await page.navigate(url); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 }); c.eq(st, 'ready', 'browser: the page boots to ready (' + url.replace(BASE, '') + ')', await ev(`${H}.error`)); await sleep(300); };
  const camp = () => ev(`${H}.campaign()`);
  // a tap on the picture where a node is: the real input path (the canvas's client rectangle -> the logical 240x160 point)
  const tapNode = async (id) => {
    const n = NODES[idx(id)];
    const r = await ev(`(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
    await page.tap(r.x + (n.cx / 240) * r.w, r.y + (n.cy / 160) * r.h);
    await sleep(60);
    for (let i = 0; i < 60 && (await ev(`!!${H}.campaign().walk`)); i++) await ev(`${H}.tick(10)`);
  };
  const fightIn = async () => {
    const run = await ev(`${H}.campaign().run`), bt = await ev(`${H}.campaign().battle`);
    const g = bt.kind === 'wild' ? G.wildGame(idx(bt.node), bt.foes, bt.roster) : G.stageGame(bt.stage, run.starter, bt.roster);
    const p = makePlayer(g);
    for (let guard = 0; guard < 20000; guard++) {
      if ((await ev(`${H}.campaign().scene`)) !== 'battle') break;
      const k = p.next(await ev(`${H}.model()`));
      if (k === null) break;
      if (k === 'tick') await ev(`${H}.tick(6)`); else await ev(`${H}.press(${J(k)})`);
    }
  };
  const menuRow = async (id) => {
    let v = await ev(`${H}.cview()`);
    if (!v.menu) { await key('a'); v = await ev(`${H}.cview()`); }
    for (let i = 0; i < 10 && v.menu.rows[v.menu.cursor].id !== id; i++) { await key('down'); v = await ev(`${H}.cview()`); }
    await key('a');
  };
  await boot(BASE + '/pokemonTactics/?story=0&seed=' + jSeed);
  await ev(`localStorage.clear()`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=' + jSeed);
  await ev(`${H}.pause(true)`);
  await key('a');
  if ((await ev(`${H}.campaign().scene`)) === 'zone') await key('a');      // (zones) CHOOSE A STARTING ZONE: JOHTO
  if ((await ev(`${H}.campaign().scene`)) === 'fmode') await key('a');     // [trackA:fainting] FAINTED POKeMON: CASUAL
  for (let i = 0; i < 3 && (await ev(`${H}.campaign().cur`)) !== jStarter; i++) await key('right');
  await key('a'); await key('a');
  let cv = await ev(`${H}.cview()`);
  c.eq([cv.scene, (await camp()).run.at], ['world', 'newbark'], 'browser: the new run opens on the world map at New Bark');
  await ev(`${H}.tick(1)`); await shot('b01_world');
  // (save schema 8) the friend's battle waits at New Bark: A (New Bark's menu), A (its stage row) -> its deploy screen -> BEGIN -> won
  await key('a'); if ((await ev(`${H}.cview()`)).scene === 'world') await key('a');
  c.eq((await ev(`${H}.cview()`)).scene, 'deploy', 'browser: A at New Bark -> the friend\'s stage, deploy screen');
  for (let i = 0; i < 8 && (await ev(`${H}.campaign().cur`)) !== (await ev(`${H}.campaign().run.roster.length`)); i++) await key('right');
  await key('a');
  c.eq(await ev(`${H}.stageId()`), story.stages[0].id, 'browser: BEGIN starts stage 1, the friend\'s battle (' + story.stages[0].id + ')');
  await ev(`${H}.tick(60)`); await shot('b01b_friend_battle');
  await fightIn();
  for (let i = 0; i < 30 && ['story', 'gain', 'recruit'].includes(await ev(`${H}.campaign().scene`)); i++) await key('a');
  c.eq([(await ev(`${H}.cview()`)).scene, (await camp()).run.at, (await camp()).run.cleared], ['world', 'newbark', 1], 'browser: the friend beaten, back on the map at New Bark, 1 cleared');
  await tapNode('cherrygrove');
  cv = await ev(`${H}.cview()`);
  c.eq([cv.scene, (await camp()).run.at, !!cv.menu], ['world', 'cherrygrove', true], 'browser: a tap on Cherrygrove walks there and opens its menu');
  await ev(`${H}.tick(1)`); await shot('b02_cherrygrove_menu');
  await key('a');
  c.eq((await ev(`${H}.cview()`)).scene, 'deploy', 'browser: stage 2 (the rival) -> the deploy screen');
  await shot('b03_deploy');
  for (let i = 0; i < 8 && (await ev(`${H}.campaign().cur`)) !== (await ev(`${H}.campaign().run.roster.length`)); i++) await key('right');
  await key('a');
  c.eq(await ev(`${H}.stageId()`), story.stages[1].id, 'browser: BEGIN starts stage 2');
  await fightIn();
  for (let i = 0; i < 30 && ['story', 'gain', 'recruit'].includes(await ev(`${H}.campaign().scene`)); i++) await key('a');
  cv = await ev(`${H}.cview()`);
  c.eq([cv.scene, (await camp()).run.at, (await camp()).run.cleared], ['world', 'cherrygrove', 2], 'browser: stage 2 won, back on the world map at Cherrygrove');
  await ev(`${H}.tick(1)`); await shot('b04_back_on_map');
  await tapNode('route30');
  c.eq((await camp()).run.at, 'route30', 'browser: walked to Route 30');
  await menuRow('wild');
  cv = await ev(`${H}.cview()`);
  c.eq([cv.scene, cv.kind], ['deploy', 'wild'], 'browser: WILD on Route 30 -> a wild battle\'s deploy screen');
  await ev(`${H}.tick(1)`); await shot('b05_wild_deploy');
  for (let i = 0; i < 8 && (await ev(`${H}.campaign().cur`)) !== (await ev(`${H}.campaign().run.roster.length`)); i++) await key('right');
  await key('a');
  c.eq(await ev(`${H}.stageId()`), 'wild-route30', 'browser: the wild battle begins on Route 30\'s ROM map');
  await ev(`${H}.tick(90)`); await shot('b06_wild_battle');
  await fightIn();
  cv = await ev(`${H}.cview()`);
  c.ok(cv.scene === 'gain' || cv.scene === 'story', 'browser: the wild battle is won', cv.scene);
  await shot('b07_wild_gain');
  for (let i = 0; i < 30 && ['story', 'gain'].includes(await ev(`${H}.campaign().scene`)); i++) { await sleep(350); await key('a'); }   // (tfix-4) A fills the EXP bars, then each level-up page; (F97) each after the 300-ms swallow
  if ((await ev(`${H}.campaign().scene`)) === 'recruit') { await ev(`${H}.tick(1)`); await shot('b08_wild_recruit'); await sleep(350); await key('a'); }   // (F97) a real A in the first 300 ms of a result screen is swallowed
  c.eq([(await camp()).scene, (await camp()).run.at], ['world', 'route30'], 'browser: back on the map at Route 30 after the wild battle');
  await tapNode('cherrygrove');
  await menuRow('center');
  cv = await ev(`${H}.cview()`);
  c.eq(cv.scene, 'center', 'browser: the Pokemon Center');
  c.ok((await camp()).run.roster.every((m) => m.hp === undefined), 'browser: every member is healed');
  await ev(`${H}.tick(1)`); await shot('b09_center');
  await key('a'); await key('b');
  const saved = await ev(`JSON.parse(localStorage.getItem('tactics.campaign.v1') || 'null')`);
  c.ok(saved && saved.v === SAVE_SCHEMA && saved.run.region === 'johto' && saved.run.at === 'cherrygrove' && saved.battle === null && saved.run.roster.every((m) => m.hp === undefined), 'browser: autosaved (schema ' + SAVE_SCHEMA + ', Johto, at Cherrygrove, healed)', J(saved && saved.run));
  await ev(`${H}.pause(false)`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=' + (jSeed + 5));
  await ev(`${H}.pause(true)`);
  cv = await ev(`${H}.cview()`);
  c.eq(cv.title.menu.rows[0].id, 'continue', 'browser reload: CONTINUE is offered first');
  await key('a');
  cv = await ev(`${H}.cview()`);
  c.eq([cv.scene, (await camp()).run.at, cv.header], ['world', 'cherrygrove', NODES[idx('cherrygrove')].name], 'browser reload: CONTINUE returns to the world map at Cherrygrove');
  await ev(`${H}.tick(20)`); await shot('b10_continue_world');
  // a schema-1 save in storage is migrated on load
  await ev(`localStorage.setItem('tactics.campaign.v1', ${J(JSON.stringify({ v: 1, kind: 'tactics.campaign', run: { starter: ST[0].species, roster: [newMember(pack, ST[0].species, 9)], cleared: 2 }, battle: null, at: 5 }))}); localStorage.removeItem('tactics.suspend.v1')`);
  await boot(BASE + '/pokemonTactics/?seed=3');
  await ev(`${H}.pause(true)`);
  await key('a');
  c.eq([(await ev(`${H}.cview()`)).scene, (await camp()).run.at], ['world', 'route30'], 'browser: a schema-1 save is migrated and CONTINUE lands at the node of its last cleared stage');
  await sleep(100);
  const after = await ev(`JSON.parse(localStorage.getItem('tactics.campaign.v1') || 'null')`);
  c.eq(after && [after.v, after.run.region], [SAVE_SCHEMA, 'johto'], 'browser: the migrated save is written back as the current schema (' + SAVE_SCHEMA + '), in Johto');
  const errs = page.errors.concat(page.console.filter((m) => m.type === 'error').map((m) => 'console.error: ' + m.text));
  c.eq(errs, [], 'browser: no page errors');
}

if (process.env.TACTICS_BROWSER === '1' && J1) {
  const { withBrowser } = await import('./headless_cdp.mjs');
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => { await page.setViewport(390, 844, { mobile: true, dpr: 2 }); await browserJourney(page); });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String(e && e.stack || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
console.log('screenshots: ' + shots);
c.finish();
