// tools/pokemonTactics_story_island_test.mjs -- (playtest:island) THE NEXT STAGE CAN ALWAYS BE GONE TO. Kanto's Route 20 is open from its first
// battle while Seafoam and Cinnabar (its only roads) wait for later stages; Johto's Route 44 is the same. The story puts the marker there when the
// chapter starts -- but a CONTINUE whose marker stood elsewhere (an older save; a save from the world map) showed NEXT ROUTE 20 and every A on it
// was refused ("blocked"): the main story could not go on. Now the next stage's own node, with no open road to it, is gone to straight; the marker
// stays where it was saved (a side story's node it stands on stays playable), and any other node with no road is still refused.
//   1. Kanto: a save of 95 stages won with the marker at Pallet (and Saffron, and 97 at Vermilion): CONTINUE keeps the marker; the cursor on
//      Route 20 and A -> the marker crosses, Route 20's menu opens on its next battle, no refusal; from there Vermilion (no road) is refused;
//   2. Johto: the same on Route 44 from New Bark;
//   3. for EVERY k in both stories: after a CONTINUE onto the world map, A on the next stage's node (when its battle is open) gets there.
//   node tools/pokemonTactics_story_island_test.mjs
import { makeCounter, J, tmod } from './pokemonTactics_lib.mjs';
import { buildStoryGame, buildJohtoGame, makeDriver, ZONE, JOHTO } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('story island');
const P = await tmod('progress.js');
const Wd = await tmod('world.js');
const K = await buildStoryGame();
if (!K) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }

function cont(G, zone, k, at) {
  const R = G.regions[zone], sp = R.story.starters[0].species;
  const save = { v: 4, kind: 'tactics.campaign', run: { starter: sp, roster: [P.newMember(R.pack, sp, 50)], cleared: k, at, bag: {}, region: zone }, battle: null, at: 1 };
  const d = makeDriver(G, 7, zone);
  d.c = G.C.init({ seed: 7, saved: P.decodeSave(R.pack, JSON.stringify(save), R.story.stages.length, G.saveWorld) });
  d.press('a'); d.card(); d.idle();
  return d;
}
function go(d, G, node) {          // the cursor on `node` and A (d.node opens its menu; picks no row) -> the effects of that walk
  const fx0 = d.fx.length; d.node(node, () => false); for (let i = 0; i < 400 && d.c.walk; i++) d.tick();
  return d.fx.slice(fx0);
}
function opens(G, zone, k, at, node, label) {
  const R = G.regions[zone], st = R.story.stages, d = cont(G, zone, k, at);
  c.eq([d.c.scene, d.c.run.at], ['world', at], label + ': CONTINUE keeps the marker where it was saved');
  const fx = go(d, G, node), rows = d.c.wmenu ? G.C.menuRows(d.c, d.c.wsel) : [];
  const cur = d.c.wmenu && rows[d.c.wmenu.cursor], cl = d.c.run.cleared;   // (a schema-4 Johto save's count is renumbered: the friend's battle is stage 0)
  c.eq([d.c.scene, d.c.run.at], ['world', node], label + ': A on ' + node + ' (no open road to it) takes the marker there');
  c.ok(!fx.some((e) => e.type === 'blocked'), label + ': no refusal', J(fx.map((e) => e.type)));
  c.ok(!!cur && cur.id === 'stage' && cur.stage === cl, label + ': ' + node + '\'s menu opens with the cursor on ' + st[cl].id, J(cur));
  return d;
}

// 1. Kanto: Route 20
const KR = K.regions[ZONE], k95 = KR.story.stages.findIndex((s) => s.id === 'route20-east');
c.eq(k95, 95, 'route20-east is stage 95');
{ const d = opens(K, ZONE, k95, 'pallet', 'route20', 'Kanto 95 won, marker at Pallet');
  d.press('b'); const fx = go(d, K, 'vermilion');
  c.eq([d.c.run.at, fx.some((e) => e.type === 'blocked')], ['route20', true], 'from Route 20, Vermilion (no open road, not the next stage) is still refused'); }
opens(K, ZONE, k95, 'saffron', 'route20', 'Kanto 95 won, marker at Saffron');
opens(K, ZONE, k95 + 2, 'vermilion', 'route20', 'Kanto 97 won, marker at Vermilion');
{ const d = cont(K, ZONE, 94, 'pallet'); const fx = go(d, K, 'saffron'); c.ok(fx.some((e) => e.type === 'arrive') && d.c.run.at === 'saffron', 'Kanto 94 won: Saffron is walked to by its roads as before', J(fx.map((e) => e.type))); }

// 2. Johto: Route 44
const J1 = await buildJohtoGame({ withUv: true, parts: true });
const JR = J1.regions[JOHTO], k44 = JR.story.stages.findIndex((s, i) => JR.region.nodes[Wd.nodeOfStage(JR.region, i)].id === 'route44');
c.ok(k44 > 0, 'Johto has a Route 44 stage', k44);
opens(J1, JOHTO, k44 - 1, JR.region.nodes[JR.region.start].id, 'route44', 'Johto: a schema-4 save of ' + (k44 - 1) + ' won (' + k44 + ' now), marker at the start');

// 3. every k, both stories
for (const [G, zone] of [[K, ZONE], [J1, JOHTO]]) {
  const R = G.regions[zone], reg = R.region, N = reg.nodes, st = R.story.stages, M = R.storyMode, start = N[reg.start].id;
  const cut = [];
  let tried = 0;
  for (let k = 0; k < st.length; k++) {
    const d = cont(G, zone, k, start);
    if (d.c.scene !== 'world') continue;
    const cl = d.c.run.cleared, t = Wd.nodeOfStage(reg, cl);
    if (t < 0 || !M.stageOpen(d.c, cl)) continue;
    tried++; go(d, G, N[t].id);
    if (d.c.run.at !== N[t].id || !d.c.wmenu) cut.push(k + ':' + st[cl].id + '@' + d.c.run.at);
  }
  c.ok(tried > 10, zone + ': the next stage was gone to from the map at ' + tried + ' points');
  c.eq(cut, [], zone + ': after every CONTINUE onto the world map, A on the next stage\'s node gets there and opens its menu');
}
c.finish();
