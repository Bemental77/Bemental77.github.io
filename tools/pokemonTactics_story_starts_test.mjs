// tools/pokemonTactics_story_starts_test.mjs -- EVERY PLACE THE STORY PUTS THE PLAYER CAN BE WALKED FROM: each beat file's own start, each chapter's
// `start` and each side chapter's `start` (the base files and every story part merged in, as boot.js does) lands on a tile town.js lets the player
// stand on -- inside the map, no collision, not water (blockedAt's rule) -- and the walk from it (collision, water, elevation, ledges downhill, as
// town.js's tryStep) reaches more than a handful of tiles or a warp (a small cabin's door). Found by playtest: Cerulean's chapter started on the river at 3.3 (1,18), where the
// player could not move and the rival's trigger had no path.
//   node tools/pokemonTactics_story_starts_test.mjs
import { makeCounter } from './pokemonTactics_lib.mjs';
import { makeWalker } from './pokemonTactics_story_walk.mjs';
import { buildStoryGame, buildJohtoGame, mergedStory, beatFile, ZONE, JOHTO } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story starts');
const DXY = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const MIN_REACH = 24;

/** every start the story can put the player on: [label, {map, x, y}] */
function starts(bf) {
  const out = [];
  if (bf.start) out.push(['file start', bf.start]);
  const walk = (o, where) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach((x, i) => walk(x, where + '[' + i + ']')); return; }
    for (const [k, v] of Object.entries(o)) {
      if (k === 'start' && v && v.map && Number.isInteger(v.x)) out.push([where + (o.id ? ' ' + o.id : '') + '.start', v]);
      else walk(v, where + '.' + k);
    }
  };
  walk(bf.chapters, 'chapters'); walk(bf.sides || bf.side, 'sides');
  return out;
}

function check(G, zone, file) {
  const R = G.regions[zone], W = R.world, ops = R.storyMode.ops;
  const water = ops.waterBehaviors || [];
  const list = starts(file);
  c.ok(list.length >= 3, zone + ': starts found', list.length);
  for (const [label, s] of list) {
    const m = W.map(s.map.group, s.map.num), key = (x, y) => y * m.width + x;
    const at = zone + ' ' + label + ' ' + s.map.group + '.' + s.map.num + ' (' + s.x + ',' + s.y + ')';
    const inside = m.inside(s.x, s.y), k = key(s.x, s.y);
    c.ok(inside, at + ': inside the map');
    if (!inside) continue;
    c.ok(!m.collision[k], at + ': no collision', m.collision[k]);
    c.ok(!water.includes(m.behavior[k]), at + ': not water', 'behavior ' + m.behavior[k]);
    // the walk from it (town.js tryStep/blockedAt/stepDone: collision, water, elevation, ledges jumped downhill only)
    const z0 = m.elevation[k], seen = new Map([[k, z0]]), q = [[s.x, s.y]];
    while (q.length) {
      const [x, y] = q.shift(), z = seen.get(key(x, y));
      for (const [dir, [dx, dy]] of Object.entries(DXY)) {
        let nx = x + dx, ny = y + dy; if (!m.inside(nx, ny)) continue;
        const ledge = ops.ledges[m.behavior[key(nx, ny)]];
        if (ledge) { if (ledge !== dir) continue; nx += dx; ny += dy; if (!m.inside(nx, ny)) continue; }
        const nk = key(nx, ny); if (seen.has(nk)) continue;
        if (m.collision[nk] || water.includes(m.behavior[nk])) continue;
        const e = m.elevation[nk]; if (z !== 0 && z !== 15 && e !== 0 && e !== 15 && e !== z) continue;
        seen.set(nk, e === 15 || m.elevation[key(x, y)] === 15 ? z : e); q.push([nx, ny]);
      }
    }
    const warp = (m.events.warps || []).some((w) => seen.has(key(w.x, w.y)) || [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => seen.has(key(w.x + dx, w.y + dy))));
    c.ok(seen.size > MIN_REACH || warp, at + ': the walk from it reaches > ' + MIN_REACH + ' tiles or a warp', seen.size + ' tiles, warp ' + warp);
  }
}

const K = await buildStoryGame();
if (K) {
  const bf = (await mergedStory()).beatFiles[ZONE];
  check(K, ZONE, bf);
  // the playtest's case played: CONTINUE of a save with 10 stages won and no story position -> Cerulean's chapter, on its start, and the player walks
  const cer = bf.chapters.find((ch) => ch.id === 'cerulean'), W = makeWalker(K), d = W.cont(10);
  d.idle();
  c.eq(d.where(), cer.start.map.group + '.' + cer.start.map.num + ' ' + cer.start.x + ',' + cer.start.y, 'CONTINUE (10 won): on Cerulean\'s start');
  const x0 = d.c.ow.player.x; d.step('right');
  c.ok(d.c.ow.player.x === x0 + 1, 'CONTINUE (10 won): the player steps east off the start', d.where());
} else console.log('SKIP kanto-uv: no Ultra Violet ROM');
const Jo = await buildJohtoGame();
check(Jo, JOHTO, (await mergedStory({ [JOHTO]: beatFile(JOHTO) })).beatFiles[JOHTO]);
c.finish();
