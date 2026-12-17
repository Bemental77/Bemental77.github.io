// tools/pokemonTactics_wildnear_test.mjs -- [wild:near] the rule feature 'near' (pokemonTactics/js/wild_near.js, RULES.md "Wild placement"): a wild
// battle's Pokemon start 2..4 walking steps from the nearest squad cell, never next to one, never on one, every one walkable to, deterministic; a
// battle saved before the feature (its feature list has no 'near') replays exactly as the build before it (hashes pinned from origin/prod 2506cd06).
//
//   node tools/pokemonTactics_wildnear_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics wildnear');
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const rom = readRom();
const UV_PATH = process.env.TACTICS_UV || path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
const uvBuf = fs.readFileSync(UV_PATH), uv = new Uint8Array(uvBuf.buffer, uvBuf.byteOffset, uvBuf.length);
const W = await tmod('world.js');
const T = await tmod('terrain.js');
const N = await tmod('wild_near.js');
const { RULES_FEATURES } = await tmod('rules_features.js');
const { buildCampaignGame } = await tmod('campaign_game.js');
const G = buildCampaignGame({ rom, manifest: rd(tfile('stage.manifest.json')), storyManifest: rd(tfile('story.manifest.json')), textManifest: rd(path.join(root, 'pokemonarena', 'text_manifest.json')), uv });

// the feature list of origin/prod before 'near' (what a battle saved there carries in genre.ft / battle.feat)
const PROD_FEAT = ['act', 'break', 'catch', 'charge', 'curve', 'fh', 'items3', 'mapx', 'rescue', 'sup'];
// replay(1, []) and replay(1, [{ t: 'end' }]) hashes of each wild node under PROD_FEAT, 4 starter members (level 10), foes drawWild(table, 7, 4),
// printed by origin/prod 2506cd06's own code (a git archive of it) and identical from this tree before the change
const PROD_HASH = { 'johto/route29': ['ba20cdea', '6cc7bdfb'], 'johto/route30': ['bee26e97', '0ba19478'], 'johto/route31': ['2ffdd8b3', '68e57e0a'], 'johto/sprout': ['25a3d88b', 'd4c86f36'], 'kanto-uv/route1': ['f2af9450', '87c9cce7'], 'kanto-uv/route22': ['c4010927', '6f71b152'], 'kanto-uv/route2': ['ab17b1fb', '366dd854'], 'kanto-uv/viridian-forest': ['789fd72f', '169ca560'], 'kanto-uv/route3': ['674176e5', '0d35f0a0'], 'kanto-uv/route4': ['a094ae8b', '110454d8'], 'kanto-uv/mt-moon': ['f05c5371', '658fd10a'], 'kanto-uv/route24': ['3edde922', 'b8df67a7'] };

c.ok(RULES_FEATURES.includes('near'), 'this build plays a new battle under the rule feature near');
c.eq(RULES_FEATURES.slice(), RULES_FEATURES.slice().sort(), 'the feature list stays sorted');

const man = (w, a, b) => Math.abs((a % w) - (b % w)) + Math.abs(((a / w) | 0) - ((b / w) | 0));
let fields = 0, battles = 0, foesSeen = 0, grassFoes = 0;
for (const zone of ['johto', 'kanto-uv']) {
  const Z = G.regions[zone], nodes = Z.region.nodes, starters = Z.story.starters.map((s) => s.species);
  nodes.forEach((nd, i) => {
    if (!nd.wild || !nd.field) return;
    fields++;
    const name = zone + '/' + nd.id;
    // 1. the rule on every wild field, for squads of 1..4 and 12 encounter draws each
    let bad = [], walk = [], stack = [], honour = [];
    for (let size = 1; size <= 4; size++) for (let s = 1; s <= 12; s++) {
      const members = Array.from({ length: size }, (_, k) => ({ species: starters[(k + s) % starters.length], level: 5 + s, exp: 0, held: 0 }));
      const d = W.drawWild(nd.wild, s * 977 + size, size);
      const g = Z.wildGame(i, d.foes, members, {});
      const st = g.replay(s, []).state, w = st.terrain.w;
      const deploy = st.units.filter((u) => u.side === 0).map((u) => u.cell), wild = st.units.filter((u) => u.side === 1);
      const steps = N.walkSteps(st.terrain, deploy);
      battles++;
      for (const u of wild) {
        foesSeen++; if (st.terrain.cls[u.cell] === T.CLASS.GRASS) grassFoes++;
        const near = Math.min(...deploy.map((p) => man(w, p, u.cell)));
        if (!(steps[u.cell] >= N.NEAR && steps[u.cell] <= N.FAR) || near < 2 || deploy.includes(u.cell)) bad.push([size, s, u.id, u.cell, steps[u.cell], near]);
        if (!(steps[u.cell] >= 0)) walk.push([size, s, u.id]);
        if (st.terrain.cls[u.cell] === T.CLASS.WATER) stack.push(['water', size, s, u.id]);
        if (u.cell !== u.anchor) honour.push([size, s, u.id, u.anchor, u.cell]);
      }
      const cells = st.units.map((u) => u.cell);
      if (new Set(cells).size !== cells.length) stack.push(['shared', size, s]);
    }
    c.eq(bad, [], name + ': every wild Pokemon starts ' + N.NEAR + '..' + N.FAR + ' walking steps from the nearest squad cell, never next to one, never on one (48 battles)');
    c.eq(walk, [], name + ': every wild Pokemon can be walked up to by a plain land walker');
    c.eq(stack, [], name + ': no two units share a cell, no wild Pokemon starts on water');
    c.eq(honour, [], name + ': createState starts each wild Pokemon on the cell wild_near.js chose (its anchor)');
    // 2. determinism: the same encounter starts on the same cells (a second build, a second replay; the battle seed does not move them)
    const members = [0, 1, 2, 3].map(() => ({ species: starters[0], level: 10, exp: 0, held: 0 }));
    const d = W.drawWild(nd.wild, 7, 4);
    const cellsOf = (g, seed) => g.replay(seed, []).state.units.map((u) => u.cell);
    const g1 = Z.wildGame(i, d.foes, members, {}), g2 = Z.wildGame(i, d.foes.map((f) => ({ ...f })), members.map((m) => ({ ...m })), {});
    c.eq(cellsOf(g2, 1), cellsOf(g1, 1), name + ': determinism: the same encounter, built twice, starts on the same cells');
    c.eq(g2.replay(3, [{ t: 'end' }]).hash, g1.replay(3, [{ t: 'end' }]).hash, name + ': determinism: the same seed and commands give the same hash');
    c.eq(cellsOf(g1, 99), cellsOf(g1, 1), name + ': the start cells are the encounter\'s (field + drawn foes), not the battle seed\'s');
    // 3. a battle saved before the feature: the old cells, the old hashes
    const old = Z.wildGame(i, d.foes, members, {}, false, PROD_FEAT, {});
    c.eq([old.replay(1, [], PROD_FEAT).hash, old.replay(1, [{ t: 'end' }], PROD_FEAT).hash], PROD_HASH[name], name + ': a battle saved without near replays with origin/prod\'s hashes (the field\'s foe cell)');
    c.ok(old.units.filter((u) => u.side === 1).every((u) => u.anchor === old.stage.trainerAnchors[0]), name + ': without near every wild Pokemon keeps the field\'s foe cell as its anchor');
    const plain = Z.wildGame(i, d.foes, members, {}, true, RULES_FEATURES, {});
    c.ok(plain.units.filter((u) => u.side === 1).every((u) => u.anchor === plain.stage.trainerAnchors[0]), name + ': a plain (pre-genre) battle keeps the field\'s foe cell');
  });
}
c.eq(fields, 12, 'the wild fields checked: Johto 4 + Kanto (Ultra Violet) 8');
c.ok(grassFoes > 0, 'some wild Pokemon start in the ROM\'s tall grass (' + grassFoes + ' of ' + foesSeen + ' in ' + battles + ' battles)');

// 4. the helper alone: a 9x5 open field, squad at the west end
{
  const w = 9, h = 5, n = w * h, raw = { w, h, b: new Array(n).fill(0), c: new Array(n).fill(0), e: new Array(n).fill(0) };
  for (let x = 5; x < 9; x++) raw.b[2 * w + x] = 0x02;   // a strip of tall grass on row 2, x 5..8
  const units = [{ side: 0, slot: 0, traits: {} }, { side: 0, slot: 1, traits: {} }, { side: 1, slot: 0, traits: {}, anchor: 44 }, { side: 1, slot: 1, traits: {}, anchor: 44 }];
  const cells = N.nearCells({ raw, anchors: { 0: 2 * w, 1: 44 }, units, key: 'k' });
  const squad = N.squadCells(T.classifyGrid(raw), { 0: 2 * w }, units);
  const steps = N.walkSteps(T.classifyGrid(raw), squad);
  c.eq(cells.map((x) => steps[x] >= 2 && steps[x] <= 4), [true, true], 'helper: both wild cells are 2..4 steps from the squad ' + J(squad) + ' -> ' + J(cells));
  c.ok(raw.b[cells[0]] === 0x02, 'helper: the first wild Pokemon prefers the tall grass (cell ' + cells[0] + ')');
  c.ok(Math.abs((cells[0] % w) - (cells[1] % w)) > 1 || Math.abs(((cells[0] / w) | 0) - ((cells[1] / w) | 0)) > 1, 'helper: the two wild Pokemon are not next to each other');
  c.eq(N.nearCells({ raw, anchors: { 0: 2 * w, 1: 44 }, units, key: 'k' }), cells, 'helper: the same key gives the same cells');
  const walled = { ...raw, c: raw.c.map((_, i) => (i % w === 1 || (i % w === 0 && i >= 2 * w) ? 1 : 0)) };   // the squad's two west cells are walled in
  const wc = N.nearCells({ raw: walled, anchors: { 0: 0, 1: 44 }, units, key: 'k' });
  c.eq(wc, [null, null], 'helper: no walkable cell at all -> null (the unit keeps its old anchor)');
}
// 5. (TACTICS_BROWSER=1) the page: a stored run at Route 29 -> WILD -> BEGIN; the opening battle has every wild Pokemon 2..4 steps from the squad
if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  const { startServer, stopServer, reapLeaks, BASE, CDP0, sleep, outDir } = await import('./pokemonTactics_lib.mjs');
  const P = await tmod('progress.js');
  const pack = G.regions.johto.pack || G.kit.pack, SHOTS = outDir('wildnear');
  const H = 'window.__tacticsHub';
  const KEY = { down: ['ArrowDown', 'ArrowDown', 40], a: ['m', 'KeyM', 77], start: ['p', 'KeyP', 80] };
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 1280, height: 800, lock: false }, async (page) => {
      const ev = (x) => page.eval(x);
      const key = async (k) => { await page.press(...KEY[k]); await sleep(25); };
      const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=4'); const st = await page.waitFor(H + ' && ' + H + ".state !== 'boot' && " + H + '.state', { timeoutMs: 120000 }); c.eq(st, 'ready', 'browser: the page boots', await ev(H + '.error')); await sleep(300); };
      await boot();
      const run = { starter: 155, roster: [P.newMember(pack, 155, 14), P.newMember(pack, 158, 14), P.newMember(pack, 152, 14)], cleared: 2 /* (merge) today's order: the friend (stage 0) and Cherrygrove won */, at: 'route29', bag: {}, region: 'johto' };
      await ev("localStorage.clear(); localStorage.setItem('tactics.campaign.v1', " + J(P.encodeSave(run, null, 1)) + ')');
      await boot();
      await ev(H + '.pause(true)');
      await key('a');                                                                      // CONTINUE
      await key('a');                                                                      // the node menu
      for (let i = 0; i < 12 && (await ev(H + '.cview()')).menu && (await ev(H + '.cview()')).menu.rows[(await ev(H + '.cview()')).menu.cursor].id !== 'wild'; i++) await key('down');
      await key('a');                                                                      // WILD -> DEPLOY
      await key('start');                                                                  // BEGIN
      for (let i = 0; i < 400 && (await ev(H + '.campaign().scene')) === 'battle' && (await ev(H + '.view().busy || false')); i++) await ev(H + '.tick(6)');
      await ev(H + '.tick(240)');
      c.eq(await ev(H + '.campaign().scene'), 'battle', 'browser: a wild battle on Route 29');
      const s = (await ev(H + '.model()')).sim;
      c.ok(Array.isArray(s.feat) && s.feat.includes('near'), 'browser: the new battle plays the feature near', J(s.feat));
      const deploy = s.units.filter((u) => u.side === 0).map((u) => u.cell), steps = N.walkSteps(s.terrain, deploy);
      const d = s.units.filter((u) => u.side === 1).map((u) => steps[u.cell]);
      c.ok(d.length > 0 && d.every((x) => x >= N.NEAR && x <= N.FAR), 'browser: every wild Pokemon opens 2..4 steps from the squad ' + J(d));
      await page.screenshot(path.join(SHOTS, 'wild_opening.png'));
      console.log('screenshot: ' + path.join(SHOTS, 'wild_opening.png'));
    });
  } catch (e) {
    c.ok(false, 'the browser journey ran to the end', String(e && e.stack || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
c.finish();
