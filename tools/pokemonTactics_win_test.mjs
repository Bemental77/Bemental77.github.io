// tools/pokemonTactics_win_test.mjs -- [win:stage] the rule feature 'win' (pokemonTactics/js/win.js, RULES.md "The ground a trainer battle is fought
// on"): a TRAINER battle is fought on a window of the ROM map cut around where its trainers stand. For every trainer stage of every zone: the window
// holds every trainer on the map at the start on its ROM cell (and the mark), it is bounded (WIN), your units and the foes start inside it on cells
// they can stand on, every foe and mark that could be met on foot before still can be, the opening is the same whatever the seed and whoever is
// deployed, meet's band still holds, and the stages left on their own rect are the pinned ones (with why). A battle saved before the feature (no
// 'win' in its features) builds exactly as ec93a425 built it (hashes pinned) and resumes so. Prints the table.
//
//   node tools/pokemonTactics_win_test.mjs
import fs from 'node:fs';
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { bandRoom } from './pokemonTactics_meetband.mjs';

const c = makeCounter('pokemonTactics win');
const { RULE_FEATURES, hash } = await tmod('sim.js');
const { WIN } = await tmod('win.js');
const { MEET, gapOf, placeCells } = await tmod('meet.js');
const TR = await tmod('terrain.js');
const { reach, movOf, strikes } = await tmod('reach.js');
const { newMember } = await tmod('progress.js');
const withUv = fs.existsSync(UV_PATH);
const G = await buildJohtoGame({ withUv });

// ec93a425's feature list (meet, before the window) and replay(1, []).hash of each trainer stage under it, teams [[s0], [s0, s1, s2], [s2, s1, s0, s1]]
// (the zone's starters, member k at level 8 + k), printed by ec93a425's own code (a git archive of it)
const EC93_FEAT = ['act', 'break', 'catch', 'charge', 'curve', 'fh', 'items3', 'mapx', 'meet', 'near', 'rescue', 'sup'];
const EC93_HASH = {
  'johto:cherrygrove': ['b52073c4','ac075549','639d90b1'], 'johto:route30': ['cbad7e75','162f508a','14228fca'], 'johto:route31': ['92d540d9','6e38e038','27627b65'],
  'johto:sprout2': ['9160ca9c','8f04584f','798da9f8'], 'johto:sprout3': ['61fc07eb','bc54855b','789c55e8'], 'johto:violet-gym': ['e71fddd7','57ff4032','cef3425c'],
  'kanto-uv:lab-rival': ['ed4987b1','8d7fdf85','ae69afd0'], 'kanto-uv:forest-east': ['69b5deb0','4744e130','e3a4381b'], 'kanto-uv:forest-north': ['c7366a1f','9852919f','e3f9d884'],
  'kanto-uv:pewter-liam': ['f7deef5c','90432fba','df0caa24'], 'kanto-uv:pewter-brock': ['6eee06a4','c4c614da','961736c1'], 'kanto-uv:route22-rival': ['4633e188','b1a57a44','0eb474d2'],
  'kanto-uv:route3-west': ['73e3fac8','135f5828','42982f8b'], 'kanto-uv:route3-east': ['5317006a','05fea148','c58377e3'], 'kanto-uv:mtmoon-1f': ['80ff4b61','8bb58d79','a9d37789'],
  'kanto-uv:mtmoon-b2f': ['e001eda4','bb2d2664','311a325a'], 'kanto-uv:cerulean-rival': ['888e4ff9','4c736c49','3fbc8024'], 'kanto-uv:nugget-bridge': ['420196cb','3bcb7a19','829a9832'],
  'kanto-uv:cerulean-gym': ['f42cfaa5','dfa44b11','506af04d'], 'kanto-uv:cerulean-misty': ['9c4870b4','698ca657','6415421c'], 'kanto:forest-doug': ['9e7b47f0','898ceb0b','393a0f33'],
  'kanto:forest-ed': ['5e1bcd18','08d99b77','4ad8af22'], 'kanto:pewter-jerry': ['f8e779c7','18a4f48d','b82d264f'], 'kanto:pewter-brock': ['dd315b34','97389aa5','3c1ea144'],
  'kanto:route3': ['193de6c7','54ce8498','be855437'], 'kanto:route4': ['47525077','617fad74','e9355e63'], 'kanto:cerulean-swimmers': ['08690657','ca65c241','f1a0c9ec'],
  'kanto:cerulean-misty': ['270b0653','adbaaf1b','477d51ca'],
};
// (merge v1.1.0) the trainer stages the story parts added: no build before v1.1.0 had them, so no battle on one was saved before win. Printed by
// this build under EC93_FEAT (meet with v1.1.0's fix for an entry on water, the same three teams), to pin them from here on
Object.assign(EC93_HASH, { 'johto:newbark-friend': ['3ec190ab', '2514f39a', 'd9bb6d08'], 'kanto-uv:route24-south': ['6f31ea45', 'e0cf9b01', '0522b3e0'], 'kanto-uv:route25-west': ['cbe99a46', 'a14cd008', 'a6d080e5'], 'kanto-uv:route25-east': ['70e8948a', 'effeaba0', '051a6c0f'], 'kanto-uv:cerulean-backyard': ['b39ed70a', 'cc7c14c6', 'bf03185b'], 'kanto-uv:route6': ['26675a6e', '18499700', '22d5a81e'], 'kanto-uv:ssanne-1f-a': ['bb594a62', 'c0ecc5c0', 'ad88a2d3'], 'kanto-uv:ssanne-1f-b': ['0d3f18d6', '7e5de284', 'ea2a116c'], 'kanto-uv:ssanne-1f-c': ['50fb6e9b', '103192ef', '0578dd30'], 'kanto-uv:ssanne-b1f-a': ['a3162128', '8f34c928', 'acbbdf6d'], 'kanto-uv:ssanne-b1f-b': ['b590e08f', 'f935913c', '5e9e2bce'], 'kanto-uv:ssanne-b1f-c': ['af978172', 'd2b68402', '1b4632c6'], 'kanto-uv:ssanne-b1f-d': ['9a21e7e3', '253a01de', '995b49be'], 'kanto-uv:ssanne-2f-a': ['cbbdd946', '36f806e5', 'e5bd7e62'], 'kanto-uv:ssanne-2f-b': ['dc4f8019', '9e0be1c8', '826d0682'], 'kanto-uv:ssanne-deck': ['dd85f0d3', '53723db9', '43e0ad4f'], 'kanto-uv:ssanne-rival': ['46eda33d', '67dd0ddd', '4c8ed9e2'], 'kanto-uv:vermilion-gym': ['14623f6c', '9bb02418', 'c7c0222f'], 'kanto-uv:vermilion-surge': ['e557d329', '0fb9092b', 'd4913046'], 'kanto-uv:route9-west': ['3093af7d', '01d8707d', 'eaef5815'], 'kanto-uv:route9-east': ['552f789a', '99064613', '13e0fc9c'], 'kanto-uv:route10-north': ['b78b4bd2', 'ad1518e2', '0565cf30'], 'kanto-uv:rocktunnel-1f-north': ['c9d3eb3c', '3204cf57', '652b0ae1'], 'kanto-uv:rocktunnel-b1f-west': ['5aa245b9', '08f0820b', 'cbefbf18'], 'kanto-uv:rocktunnel-1f-east': ['be0ec13a', '625a91dc', '7f9cab20'], 'kanto-uv:rocktunnel-b1f-east': ['e7e4a380', '75ba5b82', '1fe10c21'], 'kanto-uv:rocktunnel-b1f-south': ['ac9340b4', 'dbc27a4c', '2b5de9b9'], 'kanto-uv:rocktunnel-1f-south': ['88c98990', 'bb7adf74', '26111e08'], 'kanto-uv:route10-south': ['e62e8d40', '68d9c67a', '1784abd4'], 'kanto-uv:tower-rival': ['470ca4f7', '29677431', 'f925d77a'], 'kanto-uv:route8-east': ['20049269', '4787d149', 'ee211101'], 'kanto-uv:route8-west': ['39df204d', '0ffdc999', 'be0f50b0'], 'kanto-uv:route8-far-west': ['53359d44', '9c0d5b00', '03a88a82'], 'kanto-uv:celadon-gym-a': ['666ea8b0', 'd77062b5', 'ebf24629'], 'kanto-uv:celadon-gym-b': ['335f68cf', '7790aa56', 'e5cb43cb'], 'kanto-uv:celadon-erika': ['77c5b2df', '6f3c1ecf', '42d99a1e'], 'kanto-uv:gamecorner-grunt': ['e3adc812', '8c94874a', '1e18256f'], 'kanto-uv:hideout-b1f-north': ['fd50b099', '8f55fda3', 'db524877'], 'kanto-uv:hideout-b1f-south': ['b2841858', 'b4930b6a', 'c9ed3b9e'], 'kanto-uv:hideout-b2f': ['855067a1', '6d1d4e37', 'e58ad605'], 'kanto-uv:hideout-b3f': ['7f9d6674', 'e907254a', '0c6710a2'], 'kanto-uv:hideout-b4f': ['0dabb5a6', '93184699', '32de9ad5'], 'kanto-uv:hideout-giovanni': ['7e6d1ed1', '302d202b', '2df76796'], 'kanto-uv:tower-3f': ['232329d6', 'fa1ff902', 'a341834f'], 'kanto-uv:tower-4f': ['551ea566', '48c728d2', 'd54a1e55'], 'kanto-uv:tower-5f': ['3817cc1c', 'baac83aa', '80f2287c'], 'kanto-uv:tower-6f': ['ad208327', 'fcd38296', '29a152c6'], 'kanto-uv:tower-7f': ['fc61d11a', '3fd723b8', 'f3ce7e5d'], 'kanto-uv:route12-north': ['6e0a7809', 'e8d5ac49', '82e19f52'], 'kanto-uv:route12-mid': ['1cfaf467', '4d3a5263', 'a10bc959'], 'kanto-uv:route12-south': ['f0553928', '99bcbebe', 'f4abd24c'], 'kanto-uv:route13-east': ['c97a47fc', 'c94bbd8c', 'b6e2efde'], 'kanto-uv:route13-west': ['7894f6d9', 'aefeee62', 'be5b2f3e'], 'kanto-uv:route14-north': ['44b4438a', '4f150f80', '5330c266'], 'kanto-uv:route14-mid': ['50768ce8', 'b92030ac', '6adad236'], 'kanto-uv:route14-south': ['6535cd53', 'd0c9c107', '83a13427'], 'kanto-uv:route15-east': ['dabbf475', '231b1c3b', '7c9c8183'], 'kanto-uv:route15-north': ['51f7f503', '7b7f26c7', '0e45f467'], 'kanto-uv:route15-west': ['33a24706', '6bf64626', 'e276eb1d'], 'kanto-uv:fuchsia-gym': ['bfea0b17', 'd811b2c4', 'e751b790'], 'kanto-uv:fuchsia-koga': ['46548fca', '4af9fd08', '26de284a'], 'kanto-uv:silph-2f': ['a3b5db4b', '953e3469', 'e403f571'], 'kanto-uv:silph-3f': ['93ba8e28', '9f969550', 'da61b94e'], 'kanto-uv:silph-4f': ['bd3a1c51', '563297ef', '98b9575f'], 'kanto-uv:silph-5f': ['30b38371', '2d916af8', 'b56efe23'], 'kanto-uv:silph-6f': ['376b7f32', '881ae500', '4134e468'], 'kanto-uv:silph-7f': ['9f0279f7', '31c570f7', '3f571263'], 'kanto-uv:silph-rival': ['e4a55eb8', 'cb1302c1', '09c6703f'], 'kanto-uv:silph-8f': ['88dd6825', '2ea72c51', '2056aac2'], 'kanto-uv:silph-9f': ['56aa48c6', '5ea0e5bc', '5b4801ae'], 'kanto-uv:silph-10f': ['df8f6434', '86b63a9e', '4edc9c2c'], 'kanto-uv:silph-11f': ['d46e0408', '9e7bc9d8', 'fad8882e'], 'kanto-uv:silph-giovanni': ['22fb4c7a', '3e03f34e', 'ca19599f'], 'kanto-uv:saffron-dojo': ['62982c93', '7321dfd3', '36a45c50'], 'kanto-uv:saffron-gym-1': ['56570ff8', '0965723e', 'eb2b7701'], 'kanto-uv:saffron-gym-2': ['75e80cde', 'cd35a5ec', 'd25bd42b'], 'kanto-uv:saffron-gym-3': ['7d26489b', '4ccbed9f', '36813088'], 'kanto-uv:saffron-gym-4': ['497c9c71', '7ab2ce2b', 'fb34abfe'], 'kanto-uv:saffron-gym-5': ['0c19e0d4', 'c568c976', 'ee4a7cb3'], 'kanto-uv:saffron-gym-6': ['dad447cf', '546634d5', 'b1da9af8'], 'kanto-uv:saffron-gym-7': ['907ad2dd', '665d226f', 'dc0b5116'], 'kanto-uv:saffron-sabrina': ['4b650401', '5f664dc5', '5c34370e'], 'kanto-uv:route20-east': ['5892e836', '1c750078', '2da63458'], 'kanto-uv:route20-mid': ['3d09b36c', '4bef9dc6', 'c702a41c'], 'kanto-uv:route20-west': ['00199d59', '170b1b5b', '189e1303'], 'kanto-uv:mansion-1f': ['340d94df', '64733f59', '1b587845'], 'kanto-uv:mansion-2f': ['be593756', 'dc49012c', '43109db8'], 'kanto-uv:mansion-3f': ['af98c03e', '3b3cd2df', '88cdde68'], 'kanto-uv:mansion-b1f': ['cad7757f', '5925dc85', '37d2cf92'], 'kanto-uv:cinnabar-gym-a': ['3efe4d3d', '79b949f3', '39df82d8'], 'kanto-uv:cinnabar-gym-b': ['8f25929a', '2c59cb3a', '5957d513'], 'kanto-uv:cinnabar-blaine': ['b24e1a2d', 'f47f7d5b', '976173e8'], 'kanto-uv:viridian-gym-a': ['06047220', '364ded80', '08f5d4ac'], 'kanto-uv:viridian-gym-b': ['61fffba0', '84940f6e', '510a3553'], 'kanto-uv:viridian-giovanni': ['61141f85', '738daa97', '48720d78'], 'kanto-uv:route22-rival2': ['8a6f5b29', '303c056d', 'c2755a41'], 'kanto-uv:vroad-1f': ['5f83cb56', 'd9366838', 'f7e047e8'], 'kanto-uv:vroad-2f-west': ['da07ff20', 'c9b958c2', '94216e8b'], 'kanto-uv:vroad-2f-east': ['a4cbc727', 'ce0cf297', '2bcfb1cb'], 'kanto-uv:vroad-3f-west': ['195ea0d6', '1762b295', '068b60d8'], 'kanto-uv:vroad-3f-east': ['1dbd0d32', '7bf5abbc', '114ec747'], 'kanto-uv:lorelei': ['ac95d88b', 'c43f4691', 'd9f01e72'], 'kanto-uv:bruno': ['369ce02c', '588697b6', '54a18451'], 'kanto-uv:agatha': ['78268270', '6c17e60a', '2e1220f1'], 'kanto-uv:lance': ['283df159', 'c2c16a11', '7270718c'], 'kanto-uv:champion': ['bd999268', 'd6ea0e5e', 'aff7c242'], 'kanto-uv:buried-alive': ['39f50bf3', 'ed7bcb91', '3cbdbcb2'], 'kanto-uv:sevii-bikers': ['e8f144de', '848ac04c', 'ff4dfedb'], 'kanto-uv:bond-bridge-west': ['389efc08', '744488fc', 'b82eaa6b'], 'kanto-uv:bond-bridge-east': ['036fd904', 'fa982d00', '717b14ce'] });
// the stages fought on their own rect, and why (RULES.md)
const OWN = {
  'kanto-uv:route20-east': '(v1.1.0 story) 47 x 16 of sea, its trainers out on the water: no place a ground walker reaches opens in the band (GAP -1 on the whole rect): every window win.js tried was refused by game.js\'s judge (win.js returns \'own\' only then)',
  'kanto-uv:route20-mid': '(v1.1.0 story) 26 x 15 of sea, its trainers out on the water: no place a ground walker reaches opens in the band (GAP -1 on the whole rect): every window win.js tried was refused by game.js\'s judge (win.js returns \'own\' only then)',
  'kanto-uv:route20-west': '(v1.1.0 story) 26 x 16 of sea, its trainers out on the water: no place a ground walker reaches opens in the band (GAP -1 on the whole rect; meet mode none): every window win.js tried was refused by game.js\'s judge (win.js returns \'own\' only then)',
  'kanto-uv:bond-bridge-east': '(v1.1.0 story) 30 x 15, three trainers from column 1 to 28; on the whole rect meet opens at GAP 4: every window win.js tried was refused by game.js\'s judge (win.js returns \'own\' only then)',
};
// [win2] (1.1.8, the audit: "Viridian Forest north and Misty still start on the whole map") the stages no window of at most wMax x hMax was taken
// on: under 'win2' the window grows past it (win.js, the smallest first) and these are cut too; a battle begun under 'win' alone keeps its rect
const GROWN = {
  'kanto-uv:forest-north': 'its two trainers 17 rows apart: no 20-wide piece keeps your walk to both; a wider one does',
  'kanto-uv:hideout-b3f': '22 x 24, trainers 17 columns and 11 rows apart', 'kanto-uv:silph-7f': '30 x 19, four trainers across it',
  'kanto-uv:mansion-1f': '26 x 26, trainers 14 columns and 16 rows apart', 'kanto-uv:vroad-2f-east': '22 x 20, three trainers from row 4 to 15',
  'kanto:cerulean-misty': 'the pool\'s walkway and its island path meet only at the door row: a taller piece holds both',
};
const TWO_TURNS = { 'kanto:forest-doug': 'every cell around DOUG is ROM tall grass (2 a step)' };

c.ok(RULE_FEATURES.includes('win'), 'this build plays a new battle under the rule feature win');
c.eq(RULE_FEATURES.filter((f) => f !== 'win' && f !== 'win2' /* [win2] 1.1.8 */ && f !== 'rout' /* [blockers:rout], v1.0.5's track */ && f !== 'deploy5' /* [deploy5], a later track */ && f !== 'ballblock' && f !== 'carry' && f !== 'curve2' && f !== 'genes' && f !== 'held' && f !== 'sexp' && f !== 'struggle' /* (merge v1.1.0) the features v1.1.0 added */ && f !== 'afoot' /* [afoot] a later track */), EC93_FEAT, 'without win and rout the list is ec93a425\'s');
c.eq(RULE_FEATURES.slice(), RULE_FEATURES.slice().sort(), 'the feature list stays sorted');
c.ok(WIN.w0 <= WIN.wMax && WIN.h0 <= WIN.hMax && WIN.w0 >= 15 && WIN.h0 >= 10, 'WIN: at least one picture (15 x 10 cells), at most ' + WIN.wMax + ' x ' + WIN.hMax + ': ' + J(WIN));
if (!withUv) console.log('NOTE: no Ultra Violet ROM at ' + UV_PATH + ': the Kanto zones are not checked');

const man = (W, a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
function stuckOf(sim) {
  const t = sim.terrain, p = sim.units.find((u) => u.side === 0), seen = new Set([p.cell]), q = [p.cell];
  while (q.length) { const x = q.shift(); for (const d of TR.DIRS) { const r = TR.stepTo(t, p, x, d); if (r && !seen.has(r.to)) { seen.add(r.to); q.push(r.to); } } }
  const near = (cl) => seen.has(cl) || TR.DIRS.some((d) => seen.has(TR.neighbor(t.w, t.h, cl, d)));
  const out = sim.units.filter((u) => u.side === 1 && u.alive && !near(u.cell)).map((u) => u.id);
  if (sim.objective && Number.isInteger(sim.objective.cell) && !seen.has(sim.objective.cell)) out.push('mark');
  return out;
}
function opening(s, feat) {
  const W = s.terrain.w, mine = s.units.filter((u) => u.side === 0 && u.alive), foes = s.units.filter((u) => u.side === 1 && u.alive);
  let mm = 1e9, turn = -1;
  for (const u of mine) {
    for (const f of foes) mm = Math.min(mm, man(W, u.cell, f.cell));
    const r = reach(s, u.id, 999), M = movOf(u, s);
    for (let x = 0; x < r.cost.length; x++) {
      if (r.cost[x] < 0 || s.units.some((o) => o.alive && o.cell === x && o.id !== u.id)) continue;
      let hit = false;
      for (let mi = 0; mi < u.moves.length && !hit; mi++) for (const f of foes) if (strikes(s, u.id, mi, x, f.cell)) { hit = true; break; }
      const t = r.cost[x] === 0 ? 1 : Math.ceil(r.cost[x] / M);
      if (hit && (turn < 0 || t < turn)) turn = t;
    }
  }
  return { man: mm, gap: gapOf(s.terrain, feat, mine.map((u) => u.cell), foes.map((u) => u.cell), 99), turn };
}

const rows = [];
for (const zid of G.order) {
  const R = G.regions[zid], st = R.story, sp = st.starters.map((x) => x.species);
  for (let i = 0; i < st.stages.length; i++) {
    const key = zid + ':' + st.stages[i].id, entry = st.stages[i].entry;
    const build = (team, feat) => R.stageGame(i, sp[0], team.map((x, k) => newMember(R.pack, x, 8 + k)), {}, false, feat);
    // 1. a battle saved before the feature: byte-identical to ec93a425
    if (EC93_HASH[key]) c.eq([[sp[0]], [sp[0], sp[1], sp[2]], [sp[2], sp[1], sp[0], sp[1]]].map((t) => build(t, EC93_FEAT).replay(1, [], EC93_FEAT).hash), EC93_HASH[key], key + ': without win (ec93a425\'s features) the opening hashes as ec93a425 built it');
    else c.ok(false, key + ': a trainer stage with no pinned ec93a425 hash (a new stage? pin it)');
    const TEAMS = [[sp[0], sp[1], sp[2], sp[0]], [sp[2], sp[0], sp[1], sp[1]], [sp[1]], [16, sp[1], sp[2], sp[0]]];
    const g0 = build(TEAMS[0], RULE_FEATURES), s0 = g0.replay(1, [], RULE_FEATURES).state, wn = g0.win;
    const gb = build(TEAMS[0], EC93_FEAT), sb = gb.replay(1, [], EC93_FEAT).state, Rb = gb.stage.rect;
    const Rw = g0.stage.rect, W = Rw.w, xyOf = (r, cl) => [r.x + (cl % r.w), r.y + ((cl / r.w) | 0)];
    const late = new Set((entry.reinforce || []).filter((w) => Number.isInteger(w.trainer)).map((w) => w.trainer));
    const romXY = gb.stage.trainerAnchors.map((cl) => xyOf(Rb, cl));
    // (merge v1.1.0) 'whole' (win.js: a rect no bigger than the window it would cut -- the S.S. Anne's cabins, Saffron Gym's rooms): taken exactly
    // where win.js's size rule says the window would hold the whole rect, on both axes
    const kxy = romXY.filter((_, k) => !late.has(k)).concat(sb.objective && Number.isInteger(sb.objective.cell) ? [xyOf(Rb, sb.objective.cell)] : []);
    const axisWhole = (n, lo, hi, w0, wMax) => { const span = hi - lo + 1, need = Math.min(n, span + 2 * WIN.pad), far = Math.min(n, span + 2) > wMax; return far ? need >= n : Math.min(n, wMax, Math.max(w0, need)) >= n; };
    const wholeOk = kxy.length > 0 && axisWhole(Rb.w, Math.min(...kxy.map((p) => p[0])), Math.max(...kxy.map((p) => p[0])), WIN.w0, WIN.wMax) && axisWhole(Rb.h, Math.min(...kxy.map((p) => p[1])), Math.max(...kxy.map((p) => p[1])), WIN.h0, WIN.hMax);
    c.ok(wn && (wn.mode === 'cut' || wn.mode === 'own' || (wn.mode === 'whole' && wholeOk)), key + ': a window ' + (wn && wn.mode));
    if (wn.mode === 'whole') c.ok(wholeOk && J(Rw) === J(Rb), key + ': whole (the window would hold the whole ' + Rb.w + ' x ' + Rb.h + ' rect): its own rect', J([Rw, Rb]));
    else c.ok(OWN[key] ? wn.mode === 'own' : wn.mode === 'cut', key + ': ' + (OWN[key] ? 'its own rect (' + OWN[key] + ')' : 'cut around its trainers'), J(wn));
    if (GROWN[key]) {   // [win2] cut only by the grown window: under 'win' alone (a battle saved before 1.1.8) the rect, as before
      const F1 = RULE_FEATURES.filter((f) => f !== 'win2'), g1 = build(TEAMS[0], F1);
      c.ok(wn.mode === 'cut' && g1.win.mode === 'own' && J(g1.stage.rect) === J(Rb), key + ': [win2] cut on a grown window ' + Rw.w + ' x ' + Rw.h + ' of ' + Rb.w + ' x ' + Rb.h + ' (' + GROWN[key] + '); without win2 its own rect, as a battle saved before 1.1.8 was', J([wn, g1.win.mode]));
    }
    if (wn.mode === 'cut') {
      // far apart: on an axis where the key cells (trainers at the start + the mark) need more than wMax / hMax with one cell around them, the
      // window is the smallest piece holding them with WIN.pad around them
      const kx = romXY.filter((_, k) => !late.has(k)).concat(sb.objective && Number.isInteger(sb.objective.cell) ? [xyOf(Rb, sb.objective.cell)] : []);
      const sx = Math.max(...kx.map((p) => p[0])) - Math.min(...kx.map((p) => p[0])) + 1, sy = Math.max(...kx.map((p) => p[1])) - Math.min(...kx.map((p) => p[1])) + 1;
      const farW = Math.min(Rb.w, sx + 2) > WIN.wMax, farH = Math.min(Rb.h, sy + 2) > WIN.hMax;
      const okW = GROWN[key] ? Rw.w >= Math.min(Rb.w, WIN.w0) : farW ? Rw.w === Math.min(Rb.w, sx + 2 * WIN.pad) : Rw.w <= WIN.wMax && Rw.w >= Math.min(Rb.w, WIN.w0);   // [win2] a grown window: smaller than the rect (checked below)
      const okH = GROWN[key] ? Rw.h >= Math.min(Rb.h, WIN.h0) : farH ? Rw.h === Math.min(Rb.h, sy + 2 * WIN.pad) : Rw.h <= WIN.hMax && Rw.h >= Math.min(Rb.h, WIN.h0);
      c.ok(okW && okH, key + ': window ' + Rw.w + ' x ' + Rw.h + (farW || farH ? ' (trainers far apart: ' + sx + ' x ' + sy + ' with ' + WIN.pad + ' around them on the far axis)' : ' within ' + WIN.w0 + 'x' + WIN.h0 + '..' + WIN.wMax + 'x' + WIN.hMax + ' (or the rect)'));
      c.ok(Rw.x >= Rb.x && Rw.y >= Rb.y && Rw.x + Rw.w <= Rb.x + Rb.w && Rw.y + Rw.h <= Rb.y + Rb.h && (Rw.w < Rb.w || Rw.h < Rb.h), key + ': the window is a smaller piece of the stage\'s ROM rect', J([Rw, Rb]));
      romXY.forEach((xy, k) => {
        if (late.has(k)) return;
        c.ok(xy[0] >= Rw.x && xy[1] >= Rw.y && xy[0] < Rw.x + Rw.w && xy[1] < Rw.y + Rw.h, key + ': trainer ' + k + '\'s ROM cell ' + J(xy) + ' is in the window');
        c.eq(xyOf(Rw, g0.stage.trainerAnchors[k]), xy, key + ': trainer ' + k + ' stays on its ROM cell');
      });
      if (s0.objective && Number.isInteger(s0.objective.cell)) c.eq(xyOf(Rw, s0.objective.cell), xyOf(Rb, sb.objective.cell), key + ': the mark is the same ROM cell');
      // the window's cells are the ROM's, as they are
      let same = true;
      for (let y = 0; y < Rw.h; y++) for (let x = 0; x < Rw.w; x++) { const a = y * Rw.w + x, b = (Rw.y - Rb.y + y) * Rb.w + (Rw.x - Rb.x + x); if (g0.stage.raw.b[a] !== gb.stage.raw.b[b] || g0.stage.raw.c[a] !== gb.stage.raw.c[b] || g0.stage.raw.e[a] !== gb.stage.raw.e[b]) same = false; }
      c.ok(same, key + ': every window cell is the ROM\'s (behaviour, collision, height)');
    } else c.eq(Rw, Rb, key + ': its own rect');
    // 2. inside, standable, reachable, deterministic, meet's band
    c.ok(s0.units.every((u) => u.cell >= 0 && u.cell < W * Rw.h && TR.canStand(s0.terrain, u, u.cell)), key + ': every unit starts inside the window on a cell it can stand on');
    c.eq(g0.replay(77, [], RULE_FEATURES).state.units.map((u) => u.cell), s0.units.map((u) => u.cell), key + ': the opening does not depend on the battle seed');
    c.eq(build(TEAMS[0], RULE_FEATURES).replay(1, [], RULE_FEATURES).hash, hash(s0), key + ': built twice, the same state');
    const sbA = stuckOf(sb);
    c.ok(stuckOf(s0).every((x) => sbA.includes(x)), key + ': every foe (and the mark) that could be met on foot before still can be', J([stuckOf(s0), sbA]));
    for (let ti = 1; ti < TEAMS.length; ti++) {
      const s = build(TEAMS[ti], RULE_FEATURES).replay(1, [], RULE_FEATURES).state;
      if (TEAMS[ti].length === 4 && g0.meet && g0.meet.mode !== 'none') c.eq(s.units.map((u) => u.cell), s0.units.map((u) => u.cell), key + ': team ' + ti + ': the same cells (who is deployed does not move them)');   // (merge v1.1.0) meet 'none': createState places as before
      const sbt = stuckOf(build(TEAMS[ti], EC93_FEAT).replay(1, [], EC93_FEAT).state);
      c.ok(stuckOf(s).every((x) => sbt.includes(x)), key + ": team " + ti + ": reachable as before", J([stuckOf(s), sbt, s.units.map((u) => [u.id, u.cell, u.species])]));
    }
    const o = opening(s0, RULE_FEATURES), ob = opening(sb, EC93_FEAT);
    // (merge v1.1.0) what the ROM map allows meet (pokemonTactics_meetband.mjs): the band is asserted wherever some place your walk reaches opens in it
    const room = bandRoom(s0, RULE_FEATURES, { TR, gapOf, placeCells, MEET }), forbid = !TWO_TURNS[key] && !room.band;
    c.ok(o.man >= MEET.man || !room.man, key + ': no unit of yours within ' + (MEET.man - 1) + ' of a foe (' + o.man + ')' + (room.man ? '' : ' (the map has no such place)'));
    if (forbid) c.ok(!room.band, key + ': the map allows meet no opening in the band (no place your walk reaches): GAP ' + o.gap);
    else c.ok(TWO_TURNS[key] ? o.gap > MEET.max && o.gap <= 8 : o.gap >= MEET.min && o.gap <= MEET.max, key + ': GAP ' + o.gap + ' in meet\'s band' + (TWO_TURNS[key] ? ' (' + TWO_TURNS[key] + ')' : ''));
    if (!forbid) c.ok(o.turn >= 1 && o.turn <= 2, key + ': first strike on turn ' + o.turn);
    const cellsXY = (side) => s0.units.filter((u) => u.side === side).sort((a, b) => a.slot - b.slot).map((u) => xyOf(Rw, u.cell));
    rows.push({ key, mode: wn.mode, rom: romXY.filter((_, k) => !late.has(k)), win: [Rw.x, Rw.y, Rw.w, Rw.h], rect: [Rb.x, Rb.y, Rb.w, Rb.h], you: cellsXY(0), foe: cellsXY(1), o, ob });
  }
}

// 3. a battle begun before the feature and saved mid-way resumes under its own features, byte-identical, on its old field (Johto Cherrygrove: the first rival)
{
  const idx = G.story.stages.findIndex((s) => s.id === 'cherrygrove'), node = G.region.nodes[G.C.nodeOfStage(idx)].id;
  const roster = [152, 155, 158].map((x) => ({ ...newMember(G.kit.pack, x, 9), held: 0 }));
  const old = G.stageGame(idx, 152, roster, {}, false, EC93_FEAT), T = old.tactics, p = makePlayer(old);
  let m = T.begin(5);
  for (let i = 0; i < 200000 && !m.sim.over && !(m.log.length >= 4 && m.sim.phase === 0 && m.scene === 'map' && !T.busy(m)); i++) { const k = p.next(m); m = (k === 'tick' || k === null ? T.tick(m) : T.press(m, k)).model; }
  c.ok(m.log.length >= 4 && !m.sim.over, 'cherrygrove: a battle under ec93a425\'s features mid-way (' + m.log.length + ' commands)');
  c.eq([m.sim.terrain.w, m.sim.terrain.h], [old.stage.rect.w, old.stage.rect.h], 'cherrygrove: ... on the stage\'s own rect (' + old.stage.rect.w + ' x ' + old.stage.rect.h + ')');
  const run = { starter: 152, roster, cleared: idx, at: node, bag: {} };
  const battle = { kind: 'story', stage: idx, node, deploy: [0, 1, 2], roster, seed: 5, bag: {}, commands: T.commands(m), genre: T.genreSave(m) };
  c.eq(battle.genre.ft, EC93_FEAT, 'cherrygrove: its save carries ec93a425\'s features (no win)');
  let cc = G.C.init({ seed: 1, saved: { run, battle, at: 0 } });
  const r = G.press(cc, 'a'); cc = r.model;
  c.ok(cc.scene === 'battle' && !r.effects.some((e) => e.type === 'badSave' || e.type === 'battleDropped'), 'cherrygrove: CONTINUE resumes it', J(r.effects.map((e) => e.type)));
  c.eq(hash(cc.inner.sim), hash(m.sim), 'cherrygrove: ... byte-identical to the battle as it was saved');
  const fresh = G.stageGame(idx, 152, roster, {}, false, RULE_FEATURES);
  c.ok(fresh.win && fresh.win.mode === 'cut' && fresh.stage.rect.w * fresh.stage.rect.h < old.stage.rect.w * old.stage.rect.h, 'cherrygrove: a new battle is fought on the window ' + J(fresh.stage.rect));
}

const pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
const xy = (a) => a.map((p) => p.join(',')).join(' ');
console.log('\nthe ground of every trainer stage (map cells x,y; window/rect = x,y,w,h), team = the zone\'s starters (4 deployed), seed 1');
console.log(pad('stage', 25) + pad('mode', 5) + pad('trainer ROM', 22) + pad('window', 14) + pad('rect', 14) + pad('your cells', 26) + pad('foe cells', 44) + ' man GAP turn | before: man GAP turn');
for (const x of rows) console.log(pad(x.key, 25) + pad(x.mode, 5) + pad(xy(x.rom), 22) + pad(x.win.join(','), 14) + pad(x.rect.join(','), 14) + pad(xy(x.you), 26) + pad(xy(x.foe), 44) + lp(x.o.man, 4) + lp(x.o.gap, 4) + lp(x.o.turn, 5) + ' |' + lp(x.ob.man, 12) + lp(x.ob.gap, 4) + lp(x.ob.turn, 5));
c.finish();
