// tools/pokemonTactics_story_lib.mjs -- shared by the tools/pokemonTactics_story_*.mjs suites: the campaign game built with the story beats, and a
// Node driver that plays the story the way a player does (presses and ticks through campaign.js: walking the ROM maps, answering the ROM's boxes,
// fighting the handed-off stages with pokemonTactics_play.mjs's player).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmod, readRom } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const UV_PATH = process.env.TACTICS_UV || path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
export const ZONE = 'kanto-uv';
const rd = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
export const beatFile = (zone = ZONE) => rd('pokemonTactics/story.beats.' + zone + '.json');

export async function buildStoryGame() {
  if (!fs.existsSync(UV_PATH)) return null;
  const { buildCampaignGame } = await tmod('campaign_game.js');
  const rom = readRom();
  const uv = new Uint8Array(fs.readFileSync(UV_PATH));
  const { storyManifest, beatFiles } = await mergedStory();
  const G = buildCampaignGame({ rom, manifest: rd('pokemonTactics/stage.manifest.json'), storyManifest,
    textManifest: rd('pokemonarena/text_manifest.json'), uv, beatFiles });
  return G;
}
/** The campaign game with Johto's story (SoulGold's own scripts, story.beats.johto.json) -- and Kanto's when the Ultra Violet ROM is here. */
export const JOHTO = 'johto';
export async function buildJohtoGame({ withUv = false, parts = false } = {}) {
  const { buildCampaignGame } = await tmod('campaign_game.js');
  const rom = readRom();
  const uv = withUv && fs.existsSync(UV_PATH) ? new Uint8Array(fs.readFileSync(UV_PATH)) : null;
  // the story parts merged in as boot.js does (their stages and nodes always join the region; their chapters join the zone's beat file when it is loaded).
  // [story:johto-rockets] `parts`: Johto's own parts -- false (default) none (the base file's story: New Bark .. Falkner), true every one the manifest
  // names, a list of file names just those. Every other zone's parts are always merged
  const sm0 = rd('pokemonTactics/story.manifest.json'), beatFiles0 = { [JOHTO]: beatFile(JOHTO), ...(uv ? { [ZONE]: beatFile() } : {}) };
  const johtoParts = (sm0.regions[JOHTO] && sm0.regions[JOHTO].parts) || [];
  const only = partFiles().filter((f) => !johtoParts.includes(f) || parts === true || (Array.isArray(parts) && parts.includes(f)));
  const { storyManifest, beatFiles } = await mergedStory(sm0, beatFiles0, only);
  return buildCampaignGame({ rom, manifest: rd('pokemonTactics/stage.manifest.json'), storyManifest,
    textManifest: rd('pokemonarena/text_manifest.json'), uv, beatFiles });
}
/** [story:parts] the part file names story.manifest.json lists, every zone's */
export const partFiles = () => { const sm = rd('pokemonTactics/story.manifest.json'); return Object.values(sm.regions).flatMap((r) => (r && Array.isArray(r.parts) ? r.parts : [])); };
/** [story:parts] the zone's beat file with every part's chapters (what the game plays: the base file's chapters, then each part's) */
export const mergedBeatFile = async () => (await mergedStory()).beatFiles[ZONE];
/** [story:parts] the story manifest and the beat files with the parts story.manifest.json names merged in (story_parts.js), as boot.js does ->
 *  { storyManifest, beatFiles, merged }. mergedStory(beatFiles?) reads the manifest itself; mergedStory(storyManifest, beatFiles, only?) merges onto
 *  the manifest given (`only`: just those part file names) */
export async function mergedStory(a, b, c = null) {
  const { mergeStoryParts } = await tmod('story_parts.js');
  const given = !!(a && a.regions);
  const storyManifest = given ? a : rd('pokemonTactics/story.manifest.json'), beatFiles = given ? b : (a || { [ZONE]: beatFile() }), only = given ? c : null;
  const parts = {};
  for (const [z, r] of Object.entries(storyManifest.regions || {})) for (const f of (r && r.parts) || []) if (!only || only.includes(f)) (parts[z] = parts[z] || []).push(rd('pokemonTactics/' + f));
  return mergeStoryParts(storyManifest, beatFiles, parts);
}
// [story:parts] begin -- the story as the page loads it (boot.js) from a given manifest: each zone's story.part.*.json files (story.manifest.json
// regions[z].parts) applied (story_parts.js). parts = false: the zone's own beat file only.
const partFilesOf = (sm, zone) => ((sm.regions && sm.regions[zone] && sm.regions[zone].parts) || []).map((f) => rd('pokemonTactics/' + f));
export async function storyWithParts(sm, beatFiles, parts = true) {
  if (!parts) return { storyManifest: sm, beatFiles, errors: [] };
  const { applyStoryParts } = await tmod('story_parts.js');
  const byZone = {};
  for (const z of Object.keys(beatFiles)) byZone[z] = partFilesOf(sm, z);
  const r = applyStoryParts(sm, beatFiles, byZone);
  if (r.errors.length) throw new Error('story parts do not apply: ' + JSON.stringify(r.errors));
  return r;
}
// [story:parts] end

const DXY = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
/** A driver over one campaign model. Every step goes through G.press / G.tick (the game's own entry points). */
/** [ow-wild] enc: the OPTIONS ENCOUNTERS setting the run plays under. The story suites walk the story with ENCOUNTERS: OFF (a wild battle in the
 *  grass is not what they check); pokemonTactics_owwild_test.mjs plays the overworld's wild Pokemon at the ROM's rate. */
/** (merge: story + [t5] 'carry') a Center's heal of a roster member, as campaign.js healMember: HP, status and (a member with its own move list) every
 *  move's PP. The story suites' "the player visits a Center between battles" heals with it: HP alone leaves spent PP and a carried status */
export function centerHeal(G, zone, m) {
  delete m.hp; delete m.st; delete m.sc;
  const pack = (G.regions && G.regions[zone] && G.regions[zone].pack) || G.kit.pack;
  if (Array.isArray(m.moves) && m.moves.length) m.pp = m.moves.map((id) => (pack.moves[id] ? pack.moves[id].pp | 0 : 0));
}
export function makeDriver(G, seed = 7, zone = ZONE, { enc = 'off' } = {}) {
  const M = G.regions[zone].storyMode, W = G.regions[zone].world;
  const d = { fx: [], frames: 0 };
  // (merge: story + [ow-wild]) a model a test puts in d.c itself (d.c = G.C.init({ seed, saved }): CONTINUE of a save, the walker's cont) plays under
  // the driver's ENCOUNTERS setting too -- init's default is ROM, and a wild Pokemon met in the grass would stop a story walk mid-route. The game's own
  // presses and ticks (take) keep whatever the model holds
  let cur = G.C.init({ seed, enc });
  Object.defineProperty(d, 'c', { enumerable: true, get: () => cur, set: (v) => { cur = v && typeof v === 'object' && v.enc !== enc ? { ...v, enc } : v; } });
  const take = (r) => { cur = r.model; for (const e of r.effects) d.fx.push(e); return r.effects; };
  const IDLE = { b: false, start: false, dir: null };                // what the page's input layer reads with no key down (boot.js heldNow)
  d.rec = null;                                                     // [['p', action] | ['t', n]]: the actions, to be replayed on the page
  d.press = (a) => { if (d.rec) d.rec.push(['p', a]); return take(G.press(d.c, a)); };
  d.tick = (n = 1, held = null) => {
    if (d.rec) { const last = d.rec[d.rec.length - 1]; if (last && last[0] === 't' && !held) last[1] += n; else d.rec.push(['t', n]); }
    for (let i = 0; i < n; i++) { take(G.tick(d.c, held || IDLE)); d.frames++; }
  };
  d.view = () => G.C.view(d.c);
  d.render = () => G.render(d.c);
  d.running = () => !!d.c.ow && (M.town.busy ? M.town.busy(d.c.ow) : M.town.running(d.c.ow));   // (ow-sight) a trainer walking up counts as a scene
  d.S = () => M.state(d.c);
  d.M = M;
  d.where = () => (d.c.ow ? d.c.ow.map.group + '.' + d.c.ow.map.num + ' ' + d.c.ow.player.x + ',' + d.c.ow.player.y : d.c.scene);
  /** NEW GAME in the Ultra Violet zone, through the card */
  d.newGame = () => {
    d.press('a');
    for (let i = 0; i < 4 && d.view().zones && d.view().zones[d.c.cur].id !== zone; i++) d.press('down');
    d.press('a');
    if (d.c.scene === 'fmode') d.press('a');   // the CLASSIC / CASUAL picker comes before the story (merge with prod): the default, CASUAL
    d.card();
  };
  d.card = () => { for (let i = 0; i < 200 && d.c.scene === 'card'; i++) { d.tick(); d.press('a'); } };
  /** settle: tick until the overworld is idle (no script, no walk, no fade, no warp) */
  d.idle = (max = 600) => { for (let i = 0; i < max; i++) { const o = d.c.ow; if (d.c.scene !== 'ow' || !o) return; if (d.c.owNote) { d.press('a'); continue; } if (!d.running() && !o.player.walk && !o.pending && o.fade.level === o.fade.target) return; d.tick(); } };
  /** play the scene running now: A through the boxes, `answer(choice)` picks (default: the ROM's default), until the overworld is idle or the
   *  scene changes (a battle hand-off, a card) */
  d.scene = (answer = null, max = 30000, onFrame = null) => {
    for (let i = 0; i < max; i++) {
      if (d.c.scene !== 'ow') return d.c.scene;
      if (onFrame) onFrame(i);
      if (d.c.owNote) { d.press('a'); continue; }
      const v = d.view().ow;
      if (!d.running() && !d.c.ow.pending && d.c.ow.fade.level === d.c.ow.fade.target && !d.c.ow.player.walk) return 'idle';
      if (d.c.owNote) { d.press('a'); continue; }
      if (v.choice) {
        const want = answer ? answer(v.choice, d) : v.choice.cur;
        if (want !== v.choice.cur) d.press(want > v.choice.cur ? 'down' : 'up'); else d.press('a');
        continue;
      }
      if (d.skipMode && d.running() && !(d.c.ow.vm.wait && d.c.ow.vm.wait.kind === 'battle')) { d.press('start'); d.tick(); continue; }   // START: the scene skipped
      if (v.msg && (v.msg.more || v.msg.waiting)) { d.press('a'); continue; }
      if (!v.msg && d.c.ow.vm.wait && d.c.ow.vm.wait.kind === 'button') { d.press('a'); continue; }   // [story:k3] waitbuttonpress with no box (LATIAS's cry)
      d.tick();
    }
    return 'timeout';
  };
  /** the tiles a walker may enter on the current map (collision, ledges only downhill, objects) -> BFS path of directions to (tx, ty) */
  d.path = (tx, ty) => {
    // [story:k3] the walker's height is part of the search, as town.js stepDone: a tile of another height (not 0 / 15) is a wall to a walker of height 1..14
    const o = d.c.ow, m = W.map(o.map.group, o.map.num), key = (x, y) => y * m.width + x, sk = (k, z) => k * 16 + z;
    const occ = new Set(o.objs.filter((q) => q.vis && !q.hidden).map((q) => key(q.x, q.y)));
    for (const w of m.events.warps || []) occ.add(key(w.x, w.y));                    // a warp tile (a ladder, a mat) is stepped on only as the goal
    const water = M.ops.waterBehaviors || [];
    const S0 = d.S(), surf = !!o.surf || !!(M.ops.surfItem && S0 && S0.items && (S0.items[String(M.ops.surfItem)] | 0) > 0);   // [story:surf] town.js surfOn
    const z0 = o.player.z | 0, start = sk(key(o.player.x, o.player.y), z0);
    const prev = new Map([[start, null]]), q = [[o.player.x, o.player.y, z0]];
    let end = null;
    const EDGE = { up: ['n', 's'], down: ['s', 'n'], left: ['w', 'e'], right: ['e', 'w'] };   // [story:johto-rockets] town.js edgeBlocked
    const edgeOf = (x, y, dir, into) => { if (!m.inside(x, y) || (o.tiles && o.tiles[x + ',' + y])) return false; const e = M.ops.blockedEdges[m.behavior[key(x, y)]]; return !!e && e.includes(EDGE[dir][into]); };
    while (q.length) {
      const [x, y, z] = q.shift(); if (x === tx && y === ty) { end = sk(key(x, y), z); break; }
      for (const [dir, [dx, dy]] of Object.entries(DXY)) {
        let nx = x + dx, ny = y + dy; if (!m.inside(nx, ny)) continue;
        const ledge = M.ops.ledges[m.behavior[key(nx, ny)]];
        if (ledge) { if (ledge !== dir) continue; nx += dx; ny += dy; if (!m.inside(nx, ny)) continue; }   // a ledge: jumped downhill only, 2 tiles
        const k = key(nx, ny);
        const goal = nx === tx && ny === ty;
        if (!goal && M.ops.blockedEdges && (edgeOf(x, y, dir, 0) || edgeOf(nx, ny, dir, 1))) continue;   // [story:johto-rockets] a one-way wall (town.js tryStep's rule)
        const tl = o.tiles && o.tiles[nx + ',' + ny];                  // a metatile the ROM's script set (an opened door): its collision, as town.js
        if (((tl ? tl.c : m.collision[k]) || occ.has(k)) && !goal) continue;
        if (water.includes(m.behavior[k]) && !(surf && m.behavior[k] !== M.ops.waterfallBehavior) && !goal) continue;   // [story:k3] water, as town.js
        const e = m.elevation[k];
        const wet = (i) => water.includes(m.behavior[i]), surfing = surf && (wet(k) || wet(key(x, y)));   // [story:surf] as town.js
        if (!surfing && !ledge && z !== 0 && z !== 15 && e !== 0 && e !== 15 && e !== z && !goal) continue;
        const nz = e !== 15 && m.elevation[key(x, y)] !== 15 ? e : z, s2 = sk(k, nz); if (prev.has(s2)) continue;
        prev.set(s2, [x, y, z, dir]); q.push([nx, ny, nz]);
      }
    }
    if (end === null) return null;
    const out = []; let s = end; while (prev.get(s)) { const [x, y, z, dir] = prev.get(s); out.unshift(dir); s = sk(key(x, y), z); }
    return out;
  };
  /** walk to (tx, ty) on this map; stops when a script starts or the map changes -> 'there' | 'script' | 'map' | 'nopath' | 'scene' */
  d.go = (tx, ty) => {
    d.idle();
    const p = d.path(tx, ty); if (!p) return 'nopath';
    const m0 = d.c.ow.map.group + '.' + d.c.ow.map.num;
    for (const dir of p) {
      d.press(dir); d.idle(40);
      for (let i = 0; i < 40 && d.c.scene === 'ow' && d.c.ow.player.walk; i++) d.tick();
      if (d.c.scene !== 'ow') return 'scene';
      if (d.running()) return 'script';
      if (d.c.ow.map.group + '.' + d.c.ow.map.num !== m0) { d.idle(); return 'map'; }
    }
    return 'there';
  };
  /** go, playing any ROM scene that starts on the way (a coord event), then going on -> as go */
  d.walk = (tx, ty, tries = 6) => {
    for (let t = 0; t < tries; t++) {
      const r = d.go(tx, ty);
      if (r !== 'script') return r;
      const s = d.scene(); if (s !== 'idle') return 'scene';
    }
    return 'script';
  };
  /** leave the map over its `dir` edge (the nearest reachable edge tile, then one more step) -> the map reached ('g.n') */
  d.exit = (dir) => {
    d.idle();
    const o = d.c.ow, m = W.map(o.map.group, o.map.num), cand = [];
    for (let i = 0; i < (dir === 'up' || dir === 'down' ? m.width : m.height); i++) {
      const x = dir === 'left' ? 0 : dir === 'right' ? m.width - 1 : i, y = dir === 'up' ? 0 : dir === 'down' ? m.height - 1 : i;
      if (m.collision[y * m.width + x]) continue;
      const p = d.path(x, y); if (p) cand.push([p.length, x, y]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [, x, y] of cand) {
      const r = d.walk(x, y); if (r !== 'there') return r;
      const before = o.map.group + '.' + o.map.num; d.step(dir);
      if (d.c.ow && d.c.ow.map.group + '.' + d.c.ow.map.num !== before) return 'map';
      if (d.running()) return 'script';
    }
    return 'noexit';
  };
  /** the world map: walk the marker to node `id` (its menu opens), pick the row `pick(row)` -> the row picked or null */
  d.node = (id, pick) => {
    if (d.c.scene !== 'world') return null;
    const v0 = d.view(), target = v0.nodes.findIndex((n) => n.id === id);
    for (let i = 0; i < 60 && d.c.wsel !== target; i++) {
      const a = v0.nodes[d.c.wsel], b = v0.nodes[target], dx = b.cx - a.cx, dy = b.cy - a.cy;
      const before = d.c.wsel; d.press(Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'));
      if (d.c.wsel === before) d.press(Math.abs(dx) >= Math.abs(dy) ? (dy < 0 ? 'up' : 'down') : (dx < 0 ? 'left' : 'right'));
    }
    if (d.c.wsel !== target) {
      // [story:full-2] the greedy walk can corner itself (a far node: Saffron from Pallet): the shortest press sequence over the node graph, each
      // node's neighbours found by pressing on a copy of the model, then pressed for real
      const nbr = (w) => ['up', 'down', 'left', 'right'].map((dir) => { const m = structuredClone(d.c); m.wsel = w; return [dir, G.press(m, dir).model.wsel]; });
      const prev = new Map([[d.c.wsel, null]]), q = [d.c.wsel];
      while (q.length && !prev.has(target)) { const w = q.shift(); for (const [dir, w2] of nbr(w)) if (!prev.has(w2)) { prev.set(w2, [w, dir]); q.push(w2); } }
      const path = []; for (let w = target; prev.get(w); w = prev.get(w)[0]) path.unshift(prev.get(w)[1]);
      for (const dir of prev.has(target) ? path : []) d.press(dir);
    }
    if (d.c.wsel !== target) return null;
    if (!d.c.wmenu) { d.press('a'); for (let i = 0; i < 400 && d.c.walk; i++) d.tick(); }
    if (!d.c.wmenu) d.press('a');
    if (!d.c.wmenu) return null;
    const rows = G.C.menuRows(d.c, target), k = rows.findIndex(pick);
    if (k < 0) return null;
    for (let i = 0; i < 20 && d.c.wmenu.cursor !== k; i++) d.press('down');
    d.press('a');
    return rows[k];
  };
  /** take warp `i` of this map (walk onto it; a door mat also needs the step off it toward the edge) -> 'map' | ... */
  d.door = (i = 0) => {
    const o = d.c.ow, w = W.map(o.map.group, o.map.num).events.warps[i]; if (!w) return 'nowarp';
    const before = o.map.group + '.' + o.map.num;
    const r = d.walk(w.x, w.y); if (r === 'map') return r;
    if (r !== 'there') return r;
    d.step('down'); return d.c.ow && d.c.ow.map.group + '.' + d.c.ow.map.num !== before ? 'map' : 'stuck';
  };
  /** step into warp `w` (a door is walked into from the tile beside it; a mat is stood on, then pressed toward its wall) -> 'map' | 'stuck' */
  const mapKey = () => (d.c.ow ? d.c.ow.map.group + '.' + d.c.ow.map.num : d.c.scene);
  d.enter = (w) => {
    const k0 = mapKey();
    for (const [dx, dy, dir] of [[0, 1, 'up'], [0, -1, 'down'], [-1, 0, 'right'], [1, 0, 'left']]) {
      if (!d.c.ow || !d.path(w.x + dx, w.y + dy)) continue;
      const r = d.walk(w.x + dx, w.y + dy); if (mapKey() !== k0) return 'map'; if (r !== 'there') continue;
      d.step(dir); if (mapKey() !== k0) return 'map';
      if (d.c.ow.player.x === w.x && d.c.ow.player.y === w.y) for (const e of ['up', 'down', 'left', 'right']) { d.step(e); if (mapKey() !== k0) return 'map'; }
    }
    return 'stuck';
  };
  /** reach map g.n through the warps (a depth-first search over this map's warps, the model put back after each dead end) -> true | false */
  d.travel = (g, n, depth = 8) => {
    const target = g + '.' + n, tried = new Set();
    const dfs = (lvl) => {
      if (mapKey() === target) return true;
      if (lvl === 0 || !d.c.ow) return false;
      const here = mapKey(), ws = W.map(d.c.ow.map.group, d.c.ow.map.num).events.warps;
      for (let i = 0; i < ws.length; i++) {
        const k = lvl + ':' + here + '@' + d.c.ow.player.x + ',' + d.c.ow.player.y + '#' + i; if (tried.has(k)) continue; tried.add(k);   // per arrival point (a floor split in parts reaches different warps) and depth left
        const snap = structuredClone(d.c), nfx = d.fx.length, frames = d.frames, rec = d.rec ? d.rec.length : 0;
        if (d.enter(ws[i]) === 'map' && dfs(lvl - 1)) return true;
        d.c = snap; d.fx.length = nfx; d.frames = frames; if (d.rec) d.rec.length = rec;
      }
      return false;
    };
    return dfs(depth);
  };
  /** talk to object `id`: walk beside it, face it, A, play the scene */
  d.talk = (id, answer = null) => {
    const o = d.c.ow.objs.find((q) => q.id === id); if (!o) return 'noobject';
    const sides = [['up', [0, 1]], ['down', [0, -1]], ['left', [1, 0]], ['right', [-1, 0]]];
    // [story:k3] already beside it: just face it; a side cell that is a wall is never stood on (path() lets a walk END on a wall: the walk
    // stops short of it and the A press then faces nothing -- an item ball beside a wall)
    { const p = d.c.ow.player, here = sides.find(([, [dx, dy]]) => p.x === o.x + dx && p.y === o.y + dy); if (here) { d.face(here[0]); d.press('a'); return d.scene(answer); } }
    const m0 = W.map(d.c.ow.map.group, d.c.ow.map.num), wall = (x, y) => { const t = d.c.ow.tiles && d.c.ow.tiles[x + ',' + y]; return !m0.inside(x, y) || !!(t ? t.c : m0.collision[y * m0.width + x]); };
    // open sides first; a wall side last (a clerk across a counter: the walk ends in front of the counter, facing it)
    for (const [dir, [dx, dy]] of [...sides.filter(([, [dx, dy]]) => !wall(o.x + dx, o.y + dy)), ...sides.filter(([, [dx, dy]]) => wall(o.x + dx, o.y + dy))]) {
      const p = d.path(o.x + dx, o.y + dy); if (!p) continue;
      const r = d.walk(o.x + dx, o.y + dy); if (r !== 'there') return r;
      d.face(dir); d.press('a'); return d.scene(answer);
    }
    return 'nopath';
  };
  /** step once in `dir` (off a map edge, onto a warp) and settle */
  d.step = (dir) => { d.idle(); d.press(dir); for (let i = 0; i < 80 && d.c.scene === 'ow' && (d.c.ow.player.walk || d.c.ow.pending || d.c.ow.fade.level !== d.c.ow.fade.target); i++) d.tick(); d.idle(); };
  d.face = (dir) => { d.idle(); if (d.c.ow.player.dir !== dir) { d.press(dir); d.idle(40); } };
  /** a handed-off battle: deploy everyone (BEGIN), play it with the test player; -> 'won' | 'lost' */
  // [blockers:rout] d.foesLeft: the foes still standing when the last battle ended (0 = every foe down: a ROUT is won only so)
  const foesUp = () => { const s = d.c.inner && d.c.inner.sim; if (s && s.over) d.foesLeft = s.units.filter((u) => u.side === 1 && u.alive).length; };
  d.fight = (maxRetries = 6) => {
    if (d.c.scene !== 'deploy') return 'nodeploy';
    d.foesLeft = null;
    const fx0 = d.fx.length;
    for (let g = 0; g < 20 && d.c.cur !== d.c.run.roster.length; g++) d.press('right');
    d.press('a');
    for (let tries = 0; tries <= maxRetries; tries++) {
      const st = G.C.stage(d.c), p = makePlayer(st.game);
      for (let i = 0; i < 300000 && d.c.scene === 'battle'; i++) { const k = p.next(d.c.inner); if (k === null) break; if (k === 'tick') d.tick(); else d.press(k); foesUp(); }
      for (let i = 0; i < 400 && d.c.scene === 'battle'; i++) { d.tick(); foesUp(); }
      if (d.c.scene === 'lost') { if (tries === maxRetries) return 'lost'; d.press('a'); continue; }
      break;
    }
    for (let i = 0; i < 200 && ['story', 'gain', 'loot', 'recruit', 'promote', 'bond', 'caught', 'learn' /* [t5] the learn prompt: A reads on, NO is the default */].includes(d.c.scene); i++) d.press('a');   // (+ prod's PROMOTION and SUPPORTS reward scenes; (integrated v1) the catches' CAUGHT screen)
    if (d.fx.slice(fx0).some((e) => e.type === 'retreated')) return 'retreated';      // TIME UP (turn 31) or RETREAT: the stage was not won
    return d.c.scene === 'ow' || d.c.scene === 'card' || d.c.scene === 'world' ? 'won' : 'stuck:' + d.c.scene;
  };
  return d;
}

/** The opening of Ultra Violet played as a player: bedroom -> Pallet -> Oak stops you -> the lab -> the starter (`ball`: lab object 5 / 6 / 7) ->
 *  the rival's battle (fought) -> chapter 2. `shot(name)` (optional) is called at the named moments. -> { ok, log } */
export function playOpening(d, { ball = 7, shot = null } = {}) {
  const log = [];
  const step = (what, r) => { log.push(what + ': ' + r + ' @ ' + d.where()); return r; };
  d.newGame();
  if (shot) shot('ow_bedroom');
  step('stairs', d.go(10, 2)); d.idle();
  if (shot) shot('ow_house');
  step('mom', d.go(8, 5)); d.face('up'); d.press('a'); step('mom-scene', d.scene());
  if (shot) shot('ow_after_mom');
  step('door', d.go(4, 8)); d.step('down');
  if (shot) shot('ow_pallet');
  step('north', d.go(12, 1));
  let n = 0;
  step('oak', d.scene(null, 30000, () => { if (shot && (n++ % 300) === 150) shot('scene_oak_' + n); }));
  if (shot) shot('ow_lab');
  // the lab: walk to the ball's table and take it (the ball sits on the table: stand below it, face up)
  const o = d.c.ow.objs.find((q) => q.id === ball);
  step('to ball', d.go(o.x, o.y + 1)); d.face('up');
  d.press('a');
  let k = 0;
  step('starter', d.scene((ch) => (ch.kind === 'yesno' ? (k++ === 0 ? 0 : 1) : ch.cur), 30000, () => { const v = d.view().ow; if (shot && k === 0 && v.monpic && v.msg && v.msg.shown > 24 && !log.monpic) { log.monpic = 1; shot('scene_monpic'); } if (shot && v.choice && !log.yesno) { log.yesno = 1; shot('scene_yesno'); } }));
  step('run', d.c.run ? 'starter ' + d.c.run.starter : 'no run');
  // leave the lab: the rival stops you (the coord event south of the tables) -> the battle hand-off
  step('south', d.go(6, 8));
  step('rival', d.scene());
  if (shot) shot('deploy_rival');
  step('fight', d.fight());
  step('after', d.scene());
  return { ok: !!d.c.run && d.c.run.cleared >= 1, log };
}

/** Every command reachable from `addr` by a static walk (goto / call / the *_if branches / std scripts / a trainerbattle's pointers): -> { pcs, texts:
 *  [text offsets in visit order], specials: Set, unknown: [pc], moves: [movement offsets] }. Never runs anything. */
export function walkScript(rom, ops, addr, { limit = 4000 } = {}) {
  const ptr = (o) => { const p = (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0; return p >= 0x08000000 && p - 0x08000000 < rom.length ? p - 0x08000000 : -1; };
  const seen = new Set(), texts = [], specials = new Set(), unknown = [], moves = [], q = [addr];
  while (q.length && seen.size < limit) {
    let pc = q.shift();
    while (pc > 0 && pc < rom.length && !seen.has(pc)) {
      seen.add(pc);
      const d = ops.args(rom, pc);
      if (!d) { unknown.push(pc); break; }
      const nm = d.name, a = d.a || [];
      if (nm === 'message' || nm === 'messageautoscroll' || nm === 'messageinstant' || nm === 'pokenavcall') { if (a[0] > 0) texts.push(a[0]); }
      else if (nm === 'loadword' && a[0] === 0 && a[1] > 0) texts.push(a[1]);
      else if (nm === 'bufferstring' && a[1] > 0) texts.push(a[1]);
      else if (nm === 'special' || nm === 'specialvar') specials.add(nm === 'special' ? a[0] : a[1]);
      else if ((nm === 'applymovement' || nm === 'applymovementat') && a[1] > 0) moves.push(a[1]);
      else if (nm === 'trainerbattle') { const t = a[0]; for (const k of ['intro', 'defeat', 'notEnough', 'victory']) if (t[k] > 0) texts.push(t[k]); for (const k of ['cont']) if (t[k] > 0) q.push(t[k]); }
      if (nm === 'goto' || nm === 'call') { if (a[0] > 0) q.push(a[0]); }
      if (nm === 'goto_if' || nm === 'call_if') { if (a[1] > 0) q.push(a[1]); }
      if (nm === 'gotostd' || nm === 'callstd' || nm === 'gotostd_if' || nm === 'callstd_if') { const k = nm.endsWith('_if') ? a[1] : a[0]; if (k < ops.stdCount) { const p = ptr(ops.stdScripts + 4 * k); if (p > 0) q.push(p); } }
      if (ops.terminal(nm) && !nm.endsWith('_if')) break;
      pc = d.next;
    }
  }
  return { pcs: seen, texts, specials, unknown, moves };
}
