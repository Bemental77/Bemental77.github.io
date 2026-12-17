// tools/pokemonTactics_uv_test.mjs -- KANTO FROM THE SECOND ROM (Pokemon Ultra Violet, a FireRed hack; RULES.md "Zones"): the FireRed-layout adapter
// (pokemonTactics/js/rom_frlg.js: species, moves, learnsets, trainers, text, pictures; world_frlg.js: maps, tilesets, region map, section grid), the
// 'kanto-uv' zone built on it (Oak's starter event, the rival per starter, the walkthrough stages with the ROM's own trainers and levels, the ROM's
// wild tables and map music), its units in the Arena engine's pack format (one zone = one ROM: no SoulGold species number in it), the screens'
// goldens (pokemonTactics/uv.golden.json: FNV-1a hashes only); then (TACTICS_BROWSER=1) a headless muted Chrome journey: NEW GAME -> KANTO (the page
// fetches Ultra Violet) -> Oak's starter -> the Kanto world -> the rival's first battle -> a reload -> CONTINUE.
//
//   node tools/pokemonTactics_uv_test.mjs                  check
//   node tools/pokemonTactics_uv_test.mjs --update         rewrite uv.golden.json (after LOOKING at the screenshots in TACTICS_OUT/uv)
//   TACTICS_PORT=10600 TACTICS_CDP=11800 TACTICS_BROWSER=1 node tools/pokemonTactics_uv_test.mjs
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: expected values are ids and levels (the walkthrough's), or are read from one of the two ROMs at run time
// (Bulbasaur's numbers are checked against SoulGold's own Bulbasaur: the same Pokemon in two ROMs read by two decoders).
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep, fnv } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics uv');
const rom = readRom();
const UV_PATH = process.env.TACTICS_UV || path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
const uvBuf = fs.readFileSync(UV_PATH), uv = new Uint8Array(uvBuf.buffer, uvBuf.byteOffset, uvBuf.length);
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = rd(tfile('stage.manifest.json')), storyManifest = rd(tfile('story.manifest.json')), textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const F = await tmod('rom_frlg.js');
const UV_CURVE0 = (await tmod('curve.js')).CURVE['kanto-uv'] || {};   // [v2] the difficulty curve's Kanto stages (the Route 22 rival)
const UV_ACT = (await tmod('sim.js')).RULE_FEATURES.includes('act');
const UV_CURVE = Object.fromEntries(Object.entries(UV_CURVE0).map(([k, p]) => [k, p.act && UV_ACT ? { ...p, ...p.act } : p]));   // (v2 + v1 merge) the patch a new battle plays: its `act` overrides under 'act'
const WF = await tmod('world_frlg.js');
const W = await tmod('world.js');
const TR = await tmod('terrain.js');
const P = await tmod('progress.js');
const A = await tmod('audio.js');
const { memberUnits, levelUpMoves } = await tmod('units.js');
const { WORDS } = await tmod('words.js');
const { buildCampaignGame } = await tmod('campaign_game.js');
const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
const sg = G.kit.pack;
const shots = outDir('uv');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const GOLDEN = tfile('uv.golden.json');
const frames = {};
const snap = (m, n) => { const r = G.render(m); frames[n] = fnv(r.rgba); writePNG(path.join(shots, n + '.png'), 480, 320, scaleRGBA(240, 160, r.rgba, 2).rgba); return r; };
const UM = storyManifest.regions['kanto-uv'];

/** (F71) Every foe of a story stage can be met on foot: from the player's first unit, by the ROM step rule (terrain.js stepTo: ledges one way,
 *  heights, walls), some cell next to the foe is reachable, and so is a SEIZE / DEFEND mark. -> the stuck foe ids (and 'mark'). */
function stuckOf(sim) {
  const t = sim.terrain, p = sim.units.find((u) => u.side === 0), seen = new Set([p.cell]), q = [p.cell];
  while (q.length) { const x = q.shift(); for (const d of TR.DIRS) { const r = TR.stepTo(t, p, x, d); if (r && !seen.has(r.to)) { seen.add(r.to); q.push(r.to); } } }
  const near = (c) => seen.has(c) || TR.DIRS.some((d) => seen.has(TR.neighbor(t.w, t.h, c, d)));
  const out = sim.units.filter((u) => u.side === 1 && u.alive && !near(u.cell)).map((u) => u.id);
  if (sim.objective && Number.isInteger(sim.objective.cell) && !seen.has(sim.objective.cell)) out.push('mark');
  return out;
}


/* ------------------------------------------------------------------------------------------------ 1. the ROM: pinned, verified */
{
  c.eq(F.identifyUv(uv), { ok: true, reasons: [] }, 'the second ROM is Ultra Violet (length, header title, game code, maker)');
  c.eq(await F.verifyUv(uv), F.UV_PIN.sha256, 'its SHA-256 is the pinned one (music_map.js ROM_PROFILES.ultraviolet)');
  const bad = uv.slice(); bad[0x200] ^= 1;
  let e = null; try { await F.verifyUv(bad); } catch (x) { e = x; }
  c.eq(e && e.kind, 'hash', 'one flipped byte is refused (RomLoadError hash)');
  e = null; try { await F.verifyUv(uv.subarray(0, 1024)); } catch (x) { e = x; }
  c.eq(e && e.kind, 'length', 'a short file is refused (RomLoadError length)');
  c.ok(/pokemonUltraViolet\.gba$/.test(F.uvUrl({ window: {} })), 'the ROM is fetched from this site\'s ROM folder, the file the music map pins (' + F.uvUrl({ window: {} }) + ')');
  // loadUvRom: from the network once, then from Cache Storage (checked again on the way out)
  const store = new Map(), cache = { open: async () => ({ match: async (k) => (store.has(k) ? { arrayBuffer: async () => store.get(k).slice().buffer } : undefined), put: async (k, r) => { store.set(k, new Uint8Array(await r.arrayBuffer())); }, delete: async (k) => store.delete(k) }) };
  let fetches = 0;
  const fetchImpl = async () => { fetches++; return new Response(uv.slice(), { status: 200, headers: { 'content-length': String(uv.length) } }); };
  const r1 = await F.loadUvRom({ url: 'http://x/pokemonUltraViolet.gba', fetchImpl, cache });
  const r2 = await F.loadUvRom({ url: 'http://x/pokemonUltraViolet.gba', fetchImpl, cache });
  c.eq([r1.cached, r2.cached, fetches, r2.sha256], [false, true, 1, F.UV_PIN.sha256], 'loadUvRom fetches once, then serves the verified copy from Cache Storage');
  e = null; try { await F.loadUvRom({ url: 'http://x/missing.gba', fetchImpl: async () => new Response('', { status: 404 }), cache: null }); } catch (x) { e = x; }
  c.ok(!!e && ['missing', 'network', 'length'].includes(e.kind), 'a 404 is a RomLoadError (' + (e && e.kind) + '): the zone is hidden, never half-built');
}

/* ------------------------------------------------------------------------------------------------ 2. the FireRed-layout adapter */
const U = F.loadFrlgPack(uv, sg);
{
  const b = U.species[1], sgB = sg.species.find((s) => s && s.natDex === 1);
  c.eq(b.label, sgB.name.toUpperCase(), 'species 1 decodes as BULBASAUR (its ROM name; SoulGold calls the same Pokemon ' + sgB.name + ')');
  c.eq(b.baseStats, sgB.baseStats, 'Bulbasaur\'s base stats read through FireRed\'s layout equal SoulGold\'s Bulbasaur (' + J(b.baseStats) + ')');
  c.eq(b.types, sgB.types, 'its types map onto SoulGold\'s type ids (Grass / Poison)');
  c.eq(b.abilities[0], sgB.abilities[0], 'its ability maps by name onto SoulGold\'s ability id (' + sg.abilities[b.abilities[0]].name + ')');
  c.ok(b.levelUp.length >= 8 && b.levelUp[0][1] === 1, 'its ROM learnset decodes (' + b.levelUp.length + ' moves, the first at level 1)');
  c.eq(U.moves[b.levelUp[0][0]].label, sg.moves[b.levelUp[0][0]].name.toUpperCase(), 'its level-1 move is the same move in both ROMs (' + U.moves[b.levelUp[0][0]].label + ')');
  c.ok(b.evolutions.some((e) => e.target === 2 && e.method === 1 && e.param > 1), 'Bulbasaur evolves into species 2 by plain level-up (FireRed EVO_LEVEL -> the engine\'s method 1)');
  c.eq(b.sgSpecies, sgB.id, 'its SoulGold twin (cries) is SoulGold\'s Bulbasaur');
  c.ok(U.roster.every((id) => U.species[id] && U.species[id].label && U.species[id].baseStats.hp > 0), 'every roster species has a ROM name and base stats (' + U.roster.length + ')');
  const learned = new Set(); for (const id of U.roster) { for (const [mv] of U.species[id].levelUp) learned.add(mv); for (const mv of U.species[id].teachable) learned.add(mv); }
  c.ok([...learned].every((mv) => mv >= 1 && mv < F.FRLG.moves.count && U.moves[mv] && U.moves[mv].rom === 'uv'), 'every move a species of this ROM learns is one of this ROM\'s moves (no SoulGold-only move)');
  c.eq(U.moves[33].label, sg.moves[33].name.toUpperCase(), 'moves keep their ids across the two ROMs (move 33)');
  const fire = U.types.findIndex((t) => t && /fire/i.test(t.name)), grass = U.types.findIndex((t) => t && /grass/i.test(t.name));
  c.eq(U.typeChart[fire][grass], 0x2000, 'the ROM type chart: Fire is super effective on Grass');
  const ic = F.frlgIcon(uv, 1), fr = F.frlgPicture(uv, 1), bk = F.frlgPicture(uv, 1, 'me');
  const ink = (p) => { let n = 0; for (let i = 3; i < p.rgba.length; i += 4) if (p.rgba[i]) n++; return n; };
  c.ok(ink(ic) > 100 && ink(fr) > 400 && ink(bk) > 400, 'Bulbasaur\'s party icon, front and back pictures decode (' + ink(ic) + ' / ' + ink(fr) + ' / ' + ink(bk) + ' px)');
  // Brock: his ROM party
  const brock = F.readFrlgTrainer(uv, U, 414);
  c.eq([brock.party.map((p) => p.species), brock.party.map((p) => p.level)], [[74, 95], [12, 14]], 'Brock\'s ROM party is Geodude L12 and Onix L14');
  c.eq(brock.party.map((p) => U.species[p.species].label), brock.party.map((p) => sg.species[U.species[p.species].sgSpecies].name.toUpperCase()), 'their names agree with SoulGold\'s Geodude and Onix');
  c.ok(brock.party.every((p) => p.moves.length >= 2 && p.moves.every((mv) => U.moves[mv])), 'Brock\'s Pokemon carry their ROM move sets');
  const lines = F.frlgTrainerLines(uv, 414, UM.stages.find((s) => s.id === 'pewter-brock').trainers[0].script, 0, 'TERRY');
  c.ok(/BROCK/.test(lines.intro) && lines.defeat.length > 10 && !/\{F[A-F]\}/.test(lines.intro + lines.defeat), 'Brock\'s intro and defeat lines decode from his trainerbattle, no control codes left');
  // Route 1's wild table
  const r1 = W.wildLand(uv, UM.world.wild, 3, 19);
  c.ok(!!r1 && r1.rate > 0 && r1.slots.length === 12, 'Route 1 (map 3.19) has a ROM land table: 12 slots, rate ' + (r1 && r1.rate));
  c.eq([...new Set(r1.slots.map((s) => s.species))].sort((a, b) => a - b), [16, 19], 'Route 1\'s wild Pokemon are Pidgey and Rattata (ids 16, 19)');
  c.ok(r1.slots.every((s) => s.min >= 2 && s.max <= 5), 'at levels 2-5');
}

/* ------------------------------------------------------------------------------------------------ 3. the world: maps, region map, section boxes */
const UW = WF.loadFrlgWorld(uv, G.kit.world);
{
  c.eq([UW.maps().length, UW.groupSizes.length], [468, 45], 'gMapGroups: 45 groups, 468 maps');
  const r1 = UW.map(3, 19);
  c.eq([r1.width, r1.height], [24, 40], 'Route 1 is 24 x 40 cells');
  c.ok(r1.behavior.some((b) => b === 0x02) && r1.behavior.some((b) => b === 0x3b), 'Route 1 holds tall grass (0x02) and south ledges (0x3B): FireRed\'s behaviour numbers are the ones terrain.js reads');
  const ledges = []; for (let i = 0; i < r1.behavior.length; i++) if (r1.behavior[i] === 0x3b) ledges.push(r1.collision[i]);
  c.ok(ledges.every((x) => x === 1), 'every ledge cell is solid (collision 1), as terrain.js expects of a ledge');
  const pic = UW.renderMap(r1);
  c.eq([pic.width, pic.height], [384, 640], 'Route 1 renders at 16 px a cell');
  let lit = 0; for (let i = 0; i < pic.under.length; i += 4) if (pic.under[i] | pic.under[i + 1] | pic.under[i + 2]) lit++;
  c.ok(lit > pic.width * pic.height * 0.95, 'every Route 1 pixel is a ROM tile colour (' + lit + ')');
  writePNG(path.join(shots, 'map_route1.png'), pic.width, pic.height, pic.under);
  c.ok(UW.centers.some((x) => x.group === 5 && x.num === 4), 'the Viridian Pokemon Center (5.4) is a Center (its nurse)');
  const lab = UW.mapSprites(UW.map(4, 3));
  c.ok(lab.filter((s) => s.sprite).length >= 4, 'Oak\'s lab: its people and Poke Balls resolve to ROM sprites');
  const walk = UW.ow.walker(0x4000 | 4, 'down', 1);
  c.eq([walk.width, walk.height], [32, 32], 'a unit on a stage is its ROM party icon (32 x 32)');
  // the region map
  const RM = UM.world.regionMap, picture = WF.frlgRegionPicture(uv, RM);
  writePNG(path.join(shots, 'region_map.png'), 480, 320, scaleRGBA(240, 160, picture.rgba, 2).rgba);
  const at = (x, y) => { const o = (y * 240 + x) * 4; return [picture.rgba[o], picture.rgba[o + 1], picture.rgba[o + 2]]; };
  const boxes = WF.frlgSectionBoxes(uv, UM.world.sections);
  const Z = G.addRom('uv', uv);
  c.eq(Z, ['kanto-uv'], 'G.addRom("uv") loads the Kanto zone');
  const K = G.regions['kanto-uv'], KN = K.region.nodes;
  for (const n of KN.filter((x) => x.kind === 'town')) {
    let red = 0; for (let y = n.box.y; y < n.box.y + n.box.h; y++) for (let x = n.box.x; x < n.box.x + n.box.w; x++) { const [r, g, bb] = at(x, y); if (r > 180 && g < 110 && bb < 110) red++; }
    c.ok(red >= 4, 'town ' + n.id + ': its ROM section box holds the town\'s dot on the ROM region map (' + red + ' red px in ' + J(n.box) + ')');
  }
  for (const n of KN) c.ok(n.box.x >= 0 && n.box.y >= 0 && n.box.x + n.box.w <= 240 && n.box.y + n.box.h <= 160 && n.box.w >= 8, 'node ' + n.id + ': a box on the picture ' + J(n.box));
  c.eq(KN.filter((n) => !n.box.pin && boxes.get(n.section)).map((n) => n.id).filter((id) => id !== 'route2').every((id) => { const n = KN.find((x) => x.id === id), b = boxes.get(n.section); return b.x === n.box.x && b.y === n.box.y && b.w === n.box.w && b.h === n.box.h; }), true, 'every node\'s box is its ROM section\'s box (Route 2 aside: gridBox, a site choice)');
  c.eq([boxes.get(KN.find((n) => n.id === 'viridian-forest').section).layer, boxes.get(KN.find((n) => n.id === 'mt-moon').section).layer], [1, 1], 'Viridian Forest and Mt. Moon come from the grid\'s dungeon layer');
  const centres = KN.map((n) => n.cx + ',' + n.cy);
  c.eq(new Set(centres).size, KN.length, 'no two nodes share a centre (the cursor can reach every node)');
  c.eq(KN.map((n) => n.name), KN.map((n) => n.name.toUpperCase()), 'the node names are the ROM\'s section names (FireRed spells them in capitals)');
  c.eq(KN[K.region.start].name, K.story.stages[0].name, 'the start (Pallet Town) is where the first stage (Oak\'s lab) is');
}

/* ------------------------------------------------------------------------------------------------ 4. the Kanto zone: story, stages, rival, wild, music */
const K = G.regions['kanto-uv'], KN = K.region.nodes, kidx = (id) => KN.findIndex((n) => n.id === id);
{
  c.eq(G.order, ['johto', 'kanto-uv', 'kanto'], 'with Ultra Violet in, the zones in order: Johto, Kanto (Ultra Violet), the hidden SoulGold Kanto');
  c.eq(G.zones(), [{ id: 'johto', ready: true, pct: 100 }, { id: 'kanto-uv', ready: true, pct: 100 }], 'the zone list: JOHTO and KANTO, both ready');
  c.eq(G.regionErrors, {}, 'no zone failed to load');
  c.eq(K.pack.zoneRom, 'uv', 'the Kanto zone has its own pack: Ultra Violet\'s');
  // Oak's starter event: the lab script's setvar 0x4002 commands
  c.eq(K.story.starters.map((s) => [s.species, s.level]), [[1, 5], [4, 5], [7, 5]], 'Kanto\'s starters are the three species Oak\'s lab script sets (Bulbasaur, Charmander, Squirtle) at level 5');
  for (const [i, o] of UM.starters.setvarAt.entries()) c.eq([uv[o], uv[o + 1] | (uv[o + 2] << 8), uv[o + 3] | (uv[o + 4] << 8)], [F.OP.setvar, 0x4002, UM.starters.species[i]], 'the lab script at ' + o + ' is setvar 0x4002, ' + UM.starters.species[i]);
  // the rival: one trainer per starter at each meeting, his starter the one that beats yours
  const beats = { 1: 4, 4: 7, 7: 1 };
  for (const key of Object.keys(UM.rivals)) for (const s of [1, 4, 7]) {
    const st = K.story.stages.find((x) => x.entry.trainers.some((t) => t.rival === key)), t = st.trainers(s)[0];
    const last = t.trainer.party[t.trainer.party.length - 1].species;
    c.eq([U_line(last), t.trainer.name.length > 0], [U_line(beats[s]), true], 'rival at ' + key + ' for starter ' + s + ': his last Pokemon is of the line that beats yours (' + K.pack.species[last].label + ')');
  }
  function U_line(sp) { let x = sp; for (let i = 0; i < 3; i++) { const pre = K.pack.species.findIndex((q, k) => k !== x && q && q.evolutions.some((e) => e.target === x)); if (pre < 0) break; x = pre; } return x; }
  c.eq(K.story.stages.find((s) => s.id === 'cerulean-rival').trainers(1)[0].trainer.party.map((p) => p.level), [17, 16, 15, 18], 'the Cerulean rival: his ROM party levels (Pidgeotto 17, Abra 16, Rattata 15, the starter 18)');
  // the walkthrough
  c.eq(K.story.stages.map((s) => s.id), ['lab-rival', 'route22-rival', 'forest-east', 'forest-north', 'pewter-liam', 'pewter-brock', 'route3-west', 'route3-east', 'mtmoon-1f', 'mtmoon-b2f', 'cerulean-rival', 'nugget-bridge', 'cerulean-gym', 'cerulean-misty'], 'the stages follow the FireRed walkthrough: Oak\'s lab, Route 22 (the rival, where the ROM\'s var 0x4054 puts him), Viridian Forest, Pewter Gym (Brock), Route 3, Mt. Moon, Cerulean (the rival), Nugget Bridge, Cerulean Gym (Misty)');
  c.eq(K.story.stages.map((s, i) => KN[W.nodeOfStage(K.region, i)].id), ['pallet', 'route22', 'viridian-forest', 'viridian-forest', 'pewter', 'pewter', 'route3', 'route3', 'mt-moon', 'mt-moon', 'cerulean', 'route24', 'cerulean', 'cerulean'], 'each stage sits on its walkthrough node');
  const brockSt = K.story.stages.find((s) => s.id === 'pewter-brock').trainers(1)[0];
  c.eq(brockSt.trainer.party.map((p) => p.level), [12, 14], 'Brock\'s stage plays his ROM levels (12 / 14): no level band, no scaling');
  c.ok(/BROCK/.test(brockSt.intro), 'Brock\'s stage opens with his ROM line');
  const misty = K.story.stages.find((s) => s.id === 'cerulean-misty').trainers(1)[0];
  c.eq([misty.id, misty.trainer.party.map((p) => p.level)], [415, [18, 21]], 'Misty\'s stage: her ROM party levels (Staryu 18, Starmie 21)');
  for (const [i, st] of K.story.stages.entries()) {
    for (const s of [1, 4, 7]) {
      const tr = st.trainers(s);
      c.ok(tr.length === st.entry.trainers.length && tr.every((t) => !!t.trainer && t.trainer.rom === 'uv' && t.trainer.party.length >= 1), 'stage ' + st.id + ' (starter ' + s + '): every trainer is a ROM trainer of Ultra Violet');
    }
    const g = K.stageGame(i, 4, [{ species: 4, level: 5, exp: 0, held: 0 }], {});
    const foes = [...g.units.filter((u) => u.side === 1), ...(g.env.waves || []).flatMap((w) => w.units)].sort((a, b) => a.slot - b.slot);   // [mapx] a wave trainer's party comes later (reinforcements)
    // [v2] a stage the difficulty curve patches (curve.js CURVE['kanto-uv']: the Route 22 rival, right after the lab) keeps the ROM species in order at
    // the curve's levels; every other stage is the ROM's levels; (v1) up to the stage's foe cap
    const lv = UV_CURVE[st.id] && UV_CURVE[st.id].levels, rom = st.trainers(4).flatMap((t) => t.trainer.party.map((p) => [p.species, p.level])).slice(0, st.entry.foeCap || Infinity);
    if (lv) c.ok(J(foes.map((u) => u.species)) === J(rom.map((x) => x[0])) && foes.every((u) => u.level >= lv[0] && u.level <= lv[1]), 'stage ' + st.id + ': the foes are the ROM parties, ROM species in order, at the curve\'s levels ' + J(lv), J(foes.map((u) => [u.species, u.level])));
    else c.eq(foes.map((u) => [u.species, u.level]), rom, 'stage ' + st.id + ': the foes are the ROM parties, ROM species and levels, in order (up to the stage\'s foe cap)');
    c.ok(g.units.every((u) => !!K.pack.species[u.species] && u.moves.every((mv) => mv.id >= 1 && mv.id < F.FRLG.moves.count)), 'stage ' + st.id + ': every unit is an Ultra Violet species knowing Ultra Violet moves');
    c.ok(st.name.length > 0 && st.name === st.name.toUpperCase(), 'stage ' + st.id + ': its ROM section name decodes (' + st.name + ')');
    c.eq(stuckOf(g.tactics.begin(1).sim), [], 'stage ' + st.id + ': every foe (and the objective mark) can be met on foot from the deploy (ROM steps, ledges one way)');
    c.ok(!g.env.intro.some((x) => /\{PLAYER\}|\{F[A-F]\}/.test(x.text)), 'stage ' + st.id + ': no buffer token is left in the lines the battle shows');
  }
  // the roads and the unlocks
  const edges = []; K.region.adj.forEach((a, i) => a.forEach((j) => { if (i < j) edges.push([KN[i].id, KN[j].id].sort().join('+')); }));
  for (const [a, b] of [['pallet', 'route1'], ['route1', 'viridian'], ['viridian', 'route22'], ['viridian', 'route2'], ['route2', 'viridian-forest'], ['route2', 'pewter'], ['pewter', 'route3'], ['route3', 'route4'], ['route4', 'mt-moon'], ['route4', 'cerulean'], ['cerulean', 'route24']]) c.ok(edges.includes([a, b].sort().join('+')), 'a ROM road joins ' + a + ' and ' + b);
  c.eq(W.pathBetween(K.region, K.region.start, kidx('route24'), K.story.stages.length).map((i) => KN[i].id), ['pallet', 'route1', 'viridian', 'route2', 'pewter', 'route3', 'route4', 'cerulean', 'route24'], 'with every stage cleared, the road from Pallet to Nugget Bridge is the walkthrough\'s');
  c.eq(KN.filter((n) => W.isOpen(n, 0)).map((n) => n.id), ['pallet'], 'a new run is in Pallet Town until the lab battle is won');
  for (let i = 0; i < K.story.stages.length; i++) { const n = KN[W.nodeOfStage(K.region, i)]; c.ok(W.isOpen(n, i) && W.pathBetween(K.region, K.region.start, kidx(n.id), i).length > 0, 'stage ' + (i + 1) + ' (' + K.story.stages[i].id + ') can be reached when it is the next one'); }
  for (const id of ['viridian', 'pewter', 'cerulean']) c.ok(!!KN[kidx(id)].center, id + ' has its ROM Pokemon Center');
  // the wild Pokemon: each route's own ROM table, its battle on its own map
  for (const n of KN.filter((x) => x.wild)) {
    const t = W.wildLand(uv, UM.world.wild, n.wild.group, n.wild.num);
    c.eq(n.wild.slots, t.slots, n.id + ': its wild Pokemon are Ultra Violet\'s land table of its own map ' + n.wild.group + '.' + n.wild.num);
    c.ok(n.maps.some(([g, k]) => g === n.wild.group && k === n.wild.num), n.id + ': the table is one of the node\'s own maps (no borrowed table)');
    const d = W.drawWild(n.wild, 7, 3), g = K.wildGame(kidx(n.id), d.foes, [{ species: 7, level: 5, exp: 0, held: 0 }], {});
    c.ok(g.units.filter((u) => u.side === 1).length === 3 && g.units.every((u) => !!K.pack.species[u.species]), n.id + ': a wild battle builds on its field with Ultra Violet species');
  }
  // the units in the engine's pack format, one zone = one ROM
  const mu = memberUnits(K.pack, [{ species: 1, level: 5, exp: 0, held: 0 }])[0];
  c.eq([mu.species, mu.moves.map((m) => m.id)], [1, levelUpMoves(K.pack, 1, 5)], 'a Kanto member is a unit of Ultra Violet\'s pack (its ROM learnset at its level)');
  c.ok(K.stats({ species: 1, level: 5 }).maxHp > 0, 'the zone\'s own stats (party screen) come from its pack');
  const run = { starter: 1, roster: [{ species: 1, level: 5, exp: 0, held: 0 }], cleared: 0, at: 'pallet', bag: {}, region: 'kanto-uv' };
  const dsv = P.decodeSave(G.packFor('kanto-uv'), P.encodeSave(run, null, 1), G.story.stages.length, G.saveWorld);
  c.eq(dsv && dsv.run, run, 'a Kanto (Ultra Violet) run round-trips through the save, checked against Ultra Violet\'s pack and Kanto\'s nodes');
  c.eq(P.decodeSave(G.packFor('kanto-uv'), P.encodeSave({ ...run, roster: [{ species: 412, level: 5, exp: 0, held: 0 }] }, null, 1), G.story.stages.length, G.saveWorld), null, 'a species Ultra Violet does not have is refused in a Kanto save');
  // the music: Ultra Violet's map headers, SoulGold's Kanto songs as the fallback
  const plan = A.buildSongPlan({ rom, G, manifest }), zp = plan.zones['kanto-uv'];
  c.eq(zp.nodes.map((k) => /^uvsong:(\d+)\|/.exec(k)[1] | 0), KN.map((n) => UW.map(n.maps[0][0], n.maps[0][1]).music), 'each Kanto node plays its first map\'s Ultra Violet header music (uvsong:N)');
  const legacy = plan.zones.kanto;
  c.ok(zp.nodes.every((k, i) => { const j = legacy.ids.indexOf(KN[i].id); return k.split('|')[1] === (j < 0 ? 'town' : legacy.nodes[j]); }), 'with the SoulGold soundtrack each node falls back to the SoulGold Kanto song of the same place (else town)');
  c.eq(zp.stageClasses(K.story.stages.findIndex((s) => s.id === 'pewter-brock'), 1), [32], 'Brock (FireRed class Leader) plays the Leader battle rule');
  c.eq(A.battleKey(zp.stageClasses(0, 1)), 'battle_rival', 'the lab rival plays the rival rule');
  c.eq([zp.cry(1), zp.cry(277) > 0], [sg.species.find((s) => s && s.natDex === 1).id, true], 'cries: a Kanto Pokemon cries as its SoulGold twin');
}

/* ------------------------------------------------------------------------------------------------ 5. the screens: NEW GAME -> KANTO -> Oak's starter -> world -> the lab battle */
let firstUv = null;
{
  const { C } = G;
  let m = C.init({ seed: 1 });
  m = C.press(m, 'a').model; m = C.press(m, 'down').model;
  let v = C.view(m);
  c.eq([v.zones.map((z) => [z.id, z.ready, z.sub]), v.preview], [[['johto', true, G.regions.johto.region.nodes[G.regions.johto.region.start].name], ['kanto-uv', true, KN[K.region.start].name]], 'kanto-uv'], 'the zone list: KANTO is ready, its start town is the ROM\'s PALLET TOWN, its region map is previewed');
  snap(m, 'u01_zone_kanto');
  m = C.press(m, 'a').model;
  c.eq(m.scene, 'fmode', 'A on KANTO: the fainting-mode picker');   // [trackA:fainting]
  m = C.press(m, 'a').model;
  v = C.view(m);
  c.eq([m.scene, m.zone, v.starters.map((s) => s.species)], ['starter', 'kanto-uv', [1, 4, 7]], '... CASUAL: Oak\'s three starters');
  c.eq(v.starters.map((s) => s.name), [1, 4, 7].map((s) => K.pack.species[s].label), 'the starters are named as Ultra Violet names them');
  snap(m, 'u02_starter');
  m = C.press(C.press(m, 'a').model, 'a').model;
  c.eq([m.scene, m.run.region, m.run.at, m.run.starter], ['world', 'kanto-uv', 'pallet', 4], 'YES: a Kanto run on the Ultra Violet world map at Pallet Town');
  v = C.view(m);
  c.eq(v.header, KN[K.region.start].name, 'the world header is the ROM\'s PALLET TOWN');
  snap(m, 'u03_world');
  m = C.press(m, 'a').model;
  c.eq(C.view(m).menu.rows[0].stage, 0, 'Pallet Town\'s menu opens on stage 1 (Oak\'s lab)');
  m = C.press(m, 'a').model;
  c.eq(m.scene, 'deploy', 'stage 1 -> deploy');
  snap(m, 'u04_deploy');
  while (m.cur !== m.run.roster.length) m = C.press(m, 'right').model;
  m = C.press(m, 'a').model;
  const g = C.stage(m).game;
  c.eq([m.scene, g.entry.id, g.trainers[0].id], ['battle', 'lab-rival', 326], 'BEGIN: the rival\'s lab battle (Charmander -> the rival holds Squirtle, trainer 326)');
  for (let i = 0; i < 6; i++) m = C.tick(m).model;
  // (tfix-4) the line types itself in: the frame is taken once its letters are all out
  for (let i = 0; i < 400; i++) { const v = C.stage(m).game.tactics.view(m.inner); if (v.msg && v.msgFull && v.msg.join('') === v.msgFull.join('')) break; m = C.tick(m).model; }
  snap(m, 'u05_battle_intro');
  firstUv = m;
  const p = makePlayer(g);
  for (let i = 0; i < 300000 && m.scene === 'battle'; i++) { const k = p.next(m.inner); if (k === null) break; m = k === 'tick' ? C.tick(m).model : C.press(m, k).model; if (i === 400) snap(m, 'u06_battle'); }
  c.ok(['story', 'gain', 'lost'].includes(m.scene), 'the lab battle plays to an end (' + m.scene + ')');
  if (m.scene !== 'lost') {
    for (let i = 0; i < 30 && m.scene !== 'world'; i++) m = C.press(m, 'a').model;
    c.eq([m.scene, m.run.cleared, m.run.region], ['world', 1, 'kanto-uv'], 'won: back on the Kanto map, 1 cleared');
    c.ok(m.run.roster.every((x) => !!K.pack.species[x.species]), 'the roster holds Ultra Violet species only');
    c.eq(KN.filter((n) => W.isOpen(n, 1)).map((n) => n.id), ['pallet', 'route1', 'viridian', 'route22', 'route2', 'viridian-forest'], 'Route 1, Viridian City, Route 22, Route 2 and Viridian Forest open');
    c.eq(KN.filter((n) => W.pendingAt(K.region, KN.indexOf(n), 1) >= 0).map((n) => n.id), ['route22'], 'the next story stage waits on Route 22 (the rival, where the ROM puts him once the Pokedex is given)');
  }
}

/* ------------------------------------------------------------------------------------------------ 6. the goldens (hashes only) */
if (process.argv.includes('--update')) {
  fs.writeFileSync(GOLDEN, JSON.stringify({ schema: 1, note: 'FNV-1a 32 of the 240x160 RGBA of each named moment of the Kanto (Ultra Violet) zone (tools/pokemonTactics_uv_test.mjs). Hashes only: no pixels.', frames }, null, 2) + '\n');
  console.log('golden written: ' + GOLDEN);
}
const golden = fs.existsSync(GOLDEN) ? rd(GOLDEN) : null;
c.ok(!!golden, 'uv.golden.json exists (run with --update once, after looking)');
if (golden) for (const [n, h] of Object.entries(frames)) c.eq(h, golden.frames[n], 'frame equals golden: ' + n);

/* ------------------------------------------------------------------------------------------------ 7. the browser journey */
async function browserJourney(page) {
  const H = 'window.__tacticsHub';
  const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78] };
  const shotDir = process.env.TACTICS_SHOTS || shots;
  const shot = (n) => page.screenshot(path.join(shotDir, n + '.png'));
  const key = async (k) => { await page.press(...KEY[k]); await sleep(40); };
  const ev = (s) => page.eval(s);
  const boot = async (url) => { await page.navigate(url); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); c.eq(st, 'ready', 'browser: the page boots to ready', await ev(`${H}.error`)); await sleep(300); };
  const camp = () => ev(`${H}.campaign()`);
  await boot(BASE + '/pokemonTactics/?seed=1&story=0');
  await ev(`localStorage.clear()`);
  await boot(BASE + '/pokemonTactics/?seed=1&story=0');
  await ev(`${H}.pause(true)`);
  c.eq(await ev(`${H}.uv || null`), null, 'browser: Ultra Violet is not fetched while nobody looks at the zones');
  await key('a');
  let cv = await ev(`${H}.cview()`);
  c.eq([cv.scene, cv.zones && cv.zones.map((z) => z.id)], ['zone', ['johto', 'kanto-uv']], 'browser: NEW GAME opens the zone list with JOHTO and KANTO');
  await sleep(300);
  c.eq(await ev(`${H}.uv || null`), null, 'browser: the zone list open on JOHTO fetches nothing');
  await key('down');
  const st = await page.waitFor(`${H}.uv && ${H}.uv.state !== 'loading' && ${H}.uv.state`, { timeoutMs: 180000 });
  c.eq(st, 'ready', 'browser: highlighting KANTO fetched and verified Ultra Violet', J(await ev(`${H}.uv`)));
  c.eq(await ev(`${H}.uv.sha256`), F.UV_PIN.sha256, 'browser: the fetched Ultra Violet has the pinned SHA-256');
  await ev(`${H}.tick(1)`); await shot('b01_zone_kanto');
  cv = await ev(`${H}.cview()`);
  c.eq([cv.preview, cv.zones[1].ready], ['kanto-uv', true], 'browser: KANTO is ready and previewed');
  await key('a'); await key('a');   // [trackA:fainting] KANTO, then CASUAL
  cv = await ev(`${H}.cview()`);
  c.eq([cv.scene, (await camp()).zone, cv.starters.map((s) => s.species)], ['starter', 'kanto-uv', [1, 4, 7]], 'browser: KANTO -> CASUAL -> Oak\'s starters');
  await ev(`${H}.tick(1)`); await shot('b02_starter');
  await key('a'); await key('a');
  const run = (await camp()).run;
  c.eq([(await ev(`${H}.cview()`)).scene, run.region, run.at, run.starter], ['world', 'kanto-uv', 'pallet', 4], 'browser: the Kanto run opens on the Ultra Violet world at Pallet Town');
  await ev(`${H}.tick(1)`); await shot('b03_world');
  const saved = JSON.parse(await ev(`localStorage.getItem('tactics.campaign.v1')`) || 'null');
  c.eq(saved && [saved.v, saved.run.region], [P.SAVE_SCHEMA /* [mart] 6 */, 'kanto-uv'], 'browser: the autosave carries run.region kanto-uv');
  await key('a'); await key('a');
  c.eq((await ev(`${H}.cview()`)).scene, 'deploy', 'browser: Pallet Town -> stage 1 -> deploy');
  for (let i = 0; i < 8 && (await ev(`${H}.campaign().cur`)) !== (await ev(`${H}.campaign().run.roster.length`)); i++) await key('right');
  await key('a');
  const cm = await camp();
  c.eq([cm.scene, cm.battle && cm.battle.stage, cm.run.region], ['battle', 0, 'kanto-uv'], 'browser: BEGIN starts the rival\'s lab battle');
  await ev(`${H}.tick(8)`); await shot('b04_battle_intro');
  await ev(`${H}.tick(200)`); await shot('b05_battle');
  // reload: Ultra Violet comes back from Cache Storage before the save is read, and CONTINUE resumes the battle
  await boot(BASE + '/pokemonTactics/?seed=1&story=0');
  await ev(`${H}.pause(true)`);
  const uvh = await ev(`${H}.uv`);
  c.eq(uvh && [uvh.state, uvh.cached], ['ready', true], 'browser: after a reload the Kanto save brought Ultra Violet back from Cache Storage');
  c.eq((await ev(`${H}.cview()`)).title.menu.rows.map((r) => r.id)[0], 'continue', 'browser: the title offers CONTINUE');
  await key('a');
  const cc = await camp();
  c.eq([cc.scene, cc.run.region, cc.battle && cc.battle.stage], ['battle', 'kanto-uv', 0], 'browser: CONTINUE resumes the Kanto lab battle');
  await ev(`${H}.tick(8)`); await shot('b06_continue');
  const said = await ev(`${H}.said()`);
  c.ok(said.some((s) => /TERRY/.test(s)), 'browser: the rival\'s ROM line was drawn in the picture');

  // Ultra Violet unavailable with a Kanto run stored: the run is HELD (never overwritten by a NEW GAME) and comes back when Ultra Violet does
  const CK = 'tactics.campaign.v1', HK = 'tactics.campaign.v1.held';
  const kantoRec = await ev(`localStorage.getItem('${CK}')`);
  c.eq(JSON.parse(kantoRec || 'null') && JSON.parse(kantoRec).run.region, 'kanto-uv', 'browser: a Kanto run is stored');
  await page.send('Network.enable'); await page.send('Network.setBlockedURLs', { urls: ['*pokemonUltraViolet*'] });
  await ev(`caches.delete('tactics-uv-v1')`);
  await boot(BASE + '/pokemonTactics/?seed=1&story=0');
  await ev(`${H}.pause(true)`);
  c.eq([await ev(`${H}.uv && ${H}.uv.state`), await ev(`${H}.uvSaveBlocked || false`)], ['failed', true], 'browser: Ultra Violet blocked -> it failed and the Kanto run is blocked');
  c.eq([await ev(`localStorage.getItem('${CK}')`), await ev(`localStorage.getItem('${HK}')`)], [null, kantoRec], 'browser: the Kanto run moved, byte for byte, to the held slot');
  let rows = (await ev(`${H}.cview()`)).title.menu.rows;
  c.eq(rows.filter((r) => r.id === 'held').map((r) => [r.label, !!r.disabled]), [['KANTO RUN', true]], 'browser: the title shows the held run as a greyed KANTO RUN row');
  c.ok(!rows.some((r) => r.id === 'continue'), 'browser: no CONTINUE (nothing playable is stored)');
  const note = await ev(`(() => { const n = document.getElementById('note'); return n.hidden ? null : n.textContent; })()`);
  c.ok(!!note && /Kanto run/.test(note) && /Ultra Violet/.test(note), 'browser: the page note says the Kanto run is kept and needs Ultra Violet', note);
  await ev(`${H}.tick(1)`); await shot('b07_title_kanto_held');
  c.eq(rows.slice(0, 2).map((r) => r.id), ['new', 'held'], 'browser: the cursor starts on NEW GAME, the greyed KANTO RUN under it');
  await key('a');
  cv = await ev(`${H}.cview()`);
  c.eq([cv.scene, (await camp()).zone], ['fmode', 'johto'], 'browser: Kanto hidden, so NEW GAME goes straight to Johto (one zone: no zone list): the fainting-mode picker');   // [trackA:fainting]
  await key('a');
  await key('a'); await key('a');
  const jr = JSON.parse(await ev(`localStorage.getItem('${CK}')`) || 'null');
  c.eq([(await camp()).scene, jr && jr.run.region], ['world', 'johto'], 'browser: a new Johto run is played and saved');
  c.eq(await ev(`localStorage.getItem('${HK}')`), kantoRec, 'browser: the held Kanto run is untouched by the new game');
  // Ultra Violet back: CONTINUE is the Johto run, KANTO RUN swaps the two
  await page.send('Network.setBlockedURLs', { urls: [] });
  await boot(BASE + '/pokemonTactics/?seed=1&story=0');
  await ev(`${H}.pause(true)`);
  c.eq(await ev(`${H}.uv && ${H}.uv.state`), 'ready', 'browser: unblocked, the held Kanto run fetched Ultra Violet at boot');
  c.ok(/Ultra Violet verified/.test(await ev(`document.getElementById('romStatus').textContent`)), 'browser: the ROM status line names Ultra Violet when it arrived during the boot');
  rows = (await ev(`${H}.cview()`)).title.menu.rows;
  c.eq(rows.slice(0, 3).map((r) => [r.id, r.label, !!r.disabled]), [['continue', 'CONTINUE', false], ['new', 'NEW GAME', false], ['held', 'KANTO RUN', false]], 'browser: the title offers CONTINUE (Johto), NEW GAME and an enabled KANTO RUN');
  await ev(`${H}.tick(1)`); await shot('b08_title_two_runs');
  await key('down'); await key('down'); await key('a');
  c.eq([JSON.parse(await ev(`localStorage.getItem('${CK}')`)).run.region, JSON.parse(await ev(`localStorage.getItem('${HK}')`)).run.region], ['kanto-uv', 'johto'], 'browser: KANTO RUN swapped the slots (Johto is now held)');
  rows = (await ev(`${H}.cview()`)).title.menu.rows;
  c.eq(rows.slice(0, 3).map((r) => [r.id, r.label]), [['continue', 'CONTINUE'], ['new', 'NEW GAME'], ['held', 'JOHTO RUN']], 'browser: after the swap the title offers CONTINUE (Kanto) and JOHTO RUN');
  c.eq((await camp()).cur, 0, 'browser: after the swap the cursor is on CONTINUE');
  await key('a');
  const ks = await camp();
  c.eq([ks.scene, ks.run.region, ks.battle && ks.battle.stage], ['battle', 'kanto-uv', 0], 'browser: CONTINUE resumes the Kanto lab battle after the swap');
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
