// tools/pokemonTactics_meet_test.mjs -- [meet:stage] the rule feature 'meet' (pokemonTactics/js/meet.js, RULES.md "Where a trainer battle starts"):
// every TRAINER stage of every zone (Johto; Kanto on Ultra Violet; the hidden Kanto zone) opens with a battlefield between the sides that is crossed in
// one or two turns: the GAP (least walking cost from a unit of yours to a free cell next to a foe) in MEET.min..MEET.max, no unit of yours within
// MEET.man - 1 cells (Manhattan) of a foe, no foe on your tiles or on the mark, every foe and mark still walkable to, the same opening whoever is
// deployed and whatever the seed; the stages the map forbids (pinned below, with why) open at the least GAP the map allows, still crossed in 2 turns.
// A battle saved before the feature (its features have no 'meet') replays exactly as origin/prod 2506cd06 built it (hashes pinned), and resumes so.
// Prints the opening table (before = the build without 'meet', after = with it).
//
//   node tools/pokemonTactics_meet_test.mjs
import fs from 'node:fs';
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { bandRoom } from './pokemonTactics_meetband.mjs';

const c = makeCounter('pokemonTactics meet');
const { RULE_FEATURES, hash } = await tmod('sim.js');
const { MEET, gapOf, placeCells } = await tmod('meet.js');
const TR = await tmod('terrain.js');
const { reach, movOf, strikes } = await tmod('reach.js');
const { newMember } = await tmod('progress.js');
const withUv = fs.existsSync(UV_PATH);
const G = await buildJohtoGame({ withUv });

// the feature list of origin/prod 2506cd06 (before 'near' and 'meet'): what a battle saved there carries in genre.ft
const PROD_FEAT = ['act', 'break', 'catch', 'charge', 'curve', 'fh', 'items3', 'mapx', 'rescue', 'sup'];
const OLD = RULE_FEATURES.filter((f) => f !== 'meet' && f !== 'win' && f !== 'win2');   // [win:stage] before = the build before meet (and before the window)
// replay(1, []).hash of each trainer stage under PROD_FEAT, teams [[s0], [s0, s1, s2], [s2, s1, s0, s1]] (the zone's starters, member k at level 8 + k),
// printed by origin/prod 2506cd06's own code (a git archive of it)
const PROD_HASH = {
  'johto:cherrygrove': ['0e189bc6', '90bf035b', 'e09b1c3a'], 'johto:route30': ['d2738294', 'a001951f', '1628a258'], 'johto:route31': ['34c9629d', 'b476a114', 'efef34a1'],
  'johto:sprout2': ['206a6f06', '11ffdc9e', '35902611'], 'johto:sprout3': ['d6785326', '30344b47', 'f1169c28'], 'johto:violet-gym': ['2b29e59b', '669a23e3', '493b3bb4'],
  'kanto-uv:lab-rival': ['e7c6b3d8', '687fb656', '191bffd0'], 'kanto-uv:forest-east': ['a964ec8d', '05a2f997', 'ddc5fb34'], 'kanto-uv:forest-north': ['7f4dc05d', '0d3aa2f5', '40132c62'],
  'kanto-uv:pewter-liam': ['924d3cda', '9db302b4', '11a91085'], 'kanto-uv:pewter-brock': ['f84afb6d', '53992ff5', 'f387c71a'], 'kanto-uv:route22-rival': ['74852892', '8010ea68', '4e1d5c5e'],
  'kanto-uv:route3-west': ['d9ea91ff', '2dd38d59', '8ac4e4e6'], 'kanto-uv:route3-east': ['ec57746c', 'b64749a0', '9080bf88'], 'kanto-uv:mtmoon-1f': ['4f5aec56', 'a80aab76', '77bb820a'],
  'kanto-uv:mtmoon-b2f': ['6ac7b478', '072f8f27', '636be960'], 'kanto-uv:cerulean-rival': ['a1fd0c83', 'bbff0571', '3132cfd0'], 'kanto-uv:nugget-bridge': ['8ac4b05a', 'cd2b0c8e', '0e5d771b'],
  'kanto-uv:cerulean-gym': ['12ef9c0b', '648e360b', '4b8706cd'], 'kanto-uv:cerulean-misty': ['39a88285', '18bb1575', 'c572483b'], 'kanto:forest-doug': ['19d40bdf', '27c6ca2e', '03238135'],
  'kanto:forest-ed': ['16bb7cfb', '7624cc4c', '0197e68c'], 'kanto:pewter-jerry': ['c66ff95f', '89fdf84e', '6062b7ed'], 'kanto:pewter-brock': ['7007e3ff', 'cb7bec74', 'e8356205'],
  'kanto:route3': ['3e624e8f', 'd770ae71', '0f4700a3'], 'kanto:route4': ['fb455002', '629937d5', '182cf927'], 'kanto:cerulean-swimmers': ['ea37e235', 'cafc4ca4', '2602012e'],
  'kanto:cerulean-misty': ['29b86e71', '82e4b9ac', '08f7e6e2'],
};
// (merge v1.1.0) the trainer stages the story parts added (Johto's friend, Johto 2 / Rockets / League, Kanto k1k2 / k3): no build before v1.1.0 had
// them, so no battle on one was saved before meet. Printed by this build under PROD_FEAT (the same three teams), to pin them from here on
Object.assign(PROD_HASH, { 'johto:newbark-friend': ['e8c490eb', '22317af6', '8b08bedc'], 'kanto-uv:route24-south': ['1bc0710b', 'af032737', '916e3ec1'], 'kanto-uv:route25-west': ['93140939', 'cddaecc7', 'c708e8f6'], 'kanto-uv:route25-east': ['b7d1d4b3', '3bb39089', '42c2c12a'], 'kanto-uv:cerulean-backyard': ['e1cd0845', '4e759458', 'c154e5e0'], 'kanto-uv:route6': ['90ccd8ff', '2e1d01b3', '7a2f2246'], 'kanto-uv:ssanne-1f-a': ['a1fd7840', '50d80587', 'f9029634'], 'kanto-uv:ssanne-1f-b': ['11f3fc09', 'c41404c1', '98c34bc0'], 'kanto-uv:ssanne-1f-c': ['2efe2bfc', 'a7d99b06', 'c64dce82'], 'kanto-uv:ssanne-b1f-a': ['3ea8d288', '37370b6a', '9814dae6'], 'kanto-uv:ssanne-b1f-b': ['bbef0f0c', '067d36ae', '3453c316'], 'kanto-uv:ssanne-b1f-c': ['3e59d212', '60182430', '69ed435e'], 'kanto-uv:ssanne-b1f-d': ['d4016efb', 'e6501ac4', 'd70fa0d6'], 'kanto-uv:ssanne-2f-a': ['60121fe3', '30e6b7b3', '11f51b3a'], 'kanto-uv:ssanne-2f-b': ['a3499411', 'ad3d67a6', 'c7b510fa'], 'kanto-uv:ssanne-deck': ['6d620f70', '8d160696', '163e17b9'], 'kanto-uv:ssanne-rival': ['34f1b6e9', '68644e5b', '1b9ce626'], 'kanto-uv:vermilion-gym': ['e086e269', '469bfa32', 'a3b63771'], 'kanto-uv:vermilion-surge': ['e1787387', 'b7cf835c', 'ffacdaea'], 'kanto-uv:route9-west': ['b3ca77b1', 'f2be843a', '5e002705'], 'kanto-uv:route9-east': ['6a40ef86', 'da4b6da4', '48e1b13e'], 'kanto-uv:route10-north': ['3608dfb5', '9658f870', 'f0b4f394'], 'kanto-uv:rocktunnel-1f-north': ['aebcc0f1', 'a69c00df', 'fe6888ec'], 'kanto-uv:rocktunnel-b1f-west': ['2f38cae8', '1b20ca84', '475702b2'], 'kanto-uv:rocktunnel-1f-east': ['4a6cc9e3', '5643d34d', '050a1222'], 'kanto-uv:rocktunnel-b1f-east': ['7315094e', '42e53fc6', 'bbc1d93b'], 'kanto-uv:rocktunnel-b1f-south': ['c074890e', 'e8a1f992', 'e2334558'], 'kanto-uv:rocktunnel-1f-south': ['3105c0ff', 'e1197aab', '44127667'], 'kanto-uv:route10-south': ['e0fdeb5d', '1f3faf52', 'a89eedf6'], 'kanto-uv:tower-rival': ['af501101', 'b9cf6ec3', '520d31f6'], 'kanto-uv:route8-east': ['ec8012cf', 'b7c5f673', '5498378e'], 'kanto-uv:route8-west': ['0363c98b', '2f5829cf', '6714a8da'], 'kanto-uv:route8-far-west': ['b8c23409', '5ea7570c', 'd8798476'], 'kanto-uv:celadon-gym-a': ['e6cdd0ea', '4e936d0c', '3e9725c1'], 'kanto-uv:celadon-gym-b': ['86bad822', '958852c5', 'be76917a'], 'kanto-uv:celadon-erika': ['abaf834e', '20b3a945', '1a55cf36'], 'kanto-uv:gamecorner-grunt': ['b27ebeb8', '8663f6c0', '9a68fb31'], 'kanto-uv:hideout-b1f-north': ['978f6d8a', '69683605', 'c3034733'], 'kanto-uv:hideout-b1f-south': ['578e3a17', '37f040df', '1a7ea701'], 'kanto-uv:hideout-b2f': ['9e52fc46', '23578d42', '62271fad'], 'kanto-uv:hideout-b3f': ['748ef9a4', '3e4b39e0', '9048de05'], 'kanto-uv:hideout-b4f': ['9f8b821a', 'efd70476', '94842634'], 'kanto-uv:hideout-giovanni': ['c5ddc5b3', 'c8530329', 'b08fe09d'], 'kanto-uv:tower-3f': ['6bebb7aa', '352fbcba', 'a96d19a7'], 'kanto-uv:tower-4f': ['d2f4da9a', 'faaba9a8', '5b4cae90'], 'kanto-uv:tower-5f': ['2354165b', 'daca8880', 'ecf7c79e'], 'kanto-uv:tower-6f': ['2f4da6b0', '66484300', 'd6706e86'], 'kanto-uv:tower-7f': ['01b09e27', 'ae62467f', 'fe9271ae'], 'kanto-uv:route12-north': ['7150699e', 'cb9db50d', '4ce8b9e2'], 'kanto-uv:route12-mid': ['9bbfba06', 'b87bf39c', '61ac4479'], 'kanto-uv:route12-south': ['ba530993', 'c62edc8b', 'd9d39d6e'], 'kanto-uv:route13-east': ['17d948a0', '337a2628', '4dde24f9'], 'kanto-uv:route13-west': ['994191df', 'c9fa094f', '9a78aa31'], 'kanto-uv:route14-north': ['f86c7221', 'ad7caece', 'adfd9519'], 'kanto-uv:route14-mid': ['f9792e43', '83f76c71', '97ebd8bf'], 'kanto-uv:route14-south': ['22e2aa6c', '16c01cb2', '149ef6f2'], 'kanto-uv:route15-east': ['88686f91', '95f12c05', '6c1eaad5'], 'kanto-uv:route15-north': ['d1ea5312', 'ecf3cf1d', '311f418a'], 'kanto-uv:route15-west': ['e802312c', '0520bb57', 'f3086acf'], 'kanto-uv:fuchsia-gym': ['b259ea53', '54da2df0', '91cbc7b1'], 'kanto-uv:fuchsia-koga': ['b76cd891', '3b1a6803', '7c9934d8'], 'kanto-uv:silph-2f': ['f55ad84d', 'f07536a7', 'edaf4910'], 'kanto-uv:silph-3f': ['54c42a72', '75032644', '8e41ae89'], 'kanto-uv:silph-4f': ['36f37406', '60a9de05', '06ea6dd4'], 'kanto-uv:silph-5f': ['816aa2bb', '5a795bc7', '6600a127'], 'kanto-uv:silph-6f': ['915a6ce6', '66710af9', '8e3db191'], 'kanto-uv:silph-7f': ['255ffaa2', '11dac17c', '0e23f5ac'], 'kanto-uv:silph-rival': ['f893dc7d', 'fa5be2c6', '138c8f30'], 'kanto-uv:silph-8f': ['cfba03dd', '64a96c3f', '75536930'], 'kanto-uv:silph-9f': ['65067b8a', '190b52c8', 'db0e236c'], 'kanto-uv:silph-10f': ['89c0679f', 'f53b9654', '52dcb4c0'], 'kanto-uv:silph-11f': ['07e179e7', 'c582156e', '033caeb1'], 'kanto-uv:silph-giovanni': ['ac777ade', 'e39ba54d', '2c43c26a'], 'kanto-uv:saffron-dojo': ['1cf17ae4', 'f93214cf', '511aaae4'], 'kanto-uv:saffron-gym-1': ['682daac2', 'b05d621c', '4f5ad5f2'], 'kanto-uv:saffron-gym-2': ['0234d69e', '90682ad8', '6bb59a4e'], 'kanto-uv:saffron-gym-3': ['4b7e4fdb', 'b529cbb1', '1784edbe'], 'kanto-uv:saffron-gym-4': ['312ae5b7', 'a75986cd', '78b539e7'], 'kanto-uv:saffron-gym-5': ['18a55a94', '5bdfef4e', 'fd09ce44'], 'kanto-uv:saffron-gym-6': ['3227018f', '9238c4b1', '6595a97f'], 'kanto-uv:saffron-gym-7': ['0e4e1b1d', 'b534f667', '4abae12d'], 'kanto-uv:saffron-sabrina': ['eb0931c5', '001cc86b', '9c2be9f2'], 'kanto-uv:route20-east': ['ebf89ab2', '68624686', 'f8b7e1f9'], 'kanto-uv:route20-mid': ['3484d933', '542e8b8d', '0a82e3ff'], 'kanto-uv:route20-west': ['d5ba9af1', '30c96878', '620ab204'], 'kanto-uv:mansion-1f': ['54550ea5', 'e9715521', 'c0950506'], 'kanto-uv:mansion-2f': ['814f6222', 'f96fb56c', 'fe9b984a'], 'kanto-uv:mansion-3f': ['e4268bdf', '22b2a7a2', 'c7ddfe98'], 'kanto-uv:mansion-b1f': ['2285d043', '61a8736d', '6ddc27ff'], 'kanto-uv:cinnabar-gym-a': ['d02b46f6', '16ab8cbe', '266574c0'], 'kanto-uv:cinnabar-gym-b': ['ab3dd85c', '82a37fd0', '6ab36e59'], 'kanto-uv:cinnabar-blaine': ['bfe184f7', '7684ffdc', '317f1595'], 'kanto-uv:viridian-gym-a': ['d79cc73c', 'e45ca58c', '80270a35'], 'kanto-uv:viridian-gym-b': ['1aec9c8e', '865d0e2d', 'fe9e7730'], 'kanto-uv:viridian-giovanni': ['9abf0d10', '0ad01e3d', '4e96db0f'], 'kanto-uv:route22-rival2': ['5cea7827', 'a46e09f7', '6a8a0c05'], 'kanto-uv:vroad-1f': ['bfb2edd1', '7f29a6d0', 'd5f4aae8'], 'kanto-uv:vroad-2f-west': ['51cb52a3', '5cb7c088', '195167da'], 'kanto-uv:vroad-2f-east': ['99a58266', '20b3b666', 'c6a95e70'], 'kanto-uv:vroad-3f-west': ['b197307f', '2915d64f', 'f370ae25'], 'kanto-uv:vroad-3f-east': ['796b9cb5', '1204aee3', 'c0782789'], 'kanto-uv:lorelei': ['66349229', '6a5631d1', 'b7386458'], 'kanto-uv:bruno': ['69f5c25e', '2ce8a7f6', 'b9a7f3ef'], 'kanto-uv:agatha': ['c6ee45a2', 'ca6cf44a', '83332ad1'], 'kanto-uv:lance': ['2613df7d', '2f6e3d3c', 'da391085'], 'kanto-uv:champion': ['03aef210', '00cf13cc', '3f0e6cbc'], 'kanto-uv:buried-alive': ['1763f94c', '8f4f666a', 'b4162b90'], 'kanto-uv:sevii-bikers': ['49dd8379', 'e0540288', '865413e5'], 'kanto-uv:bond-bridge-west': ['394641ba', 'dcb28be2', 'e9b39aff'], 'kanto-uv:bond-bridge-east': ['d0445a82', '70e31d9f', '64044bfb'] });
// the stages whose map allows no opening in the band, and why (they open at the least GAP the map allows, crossed in 2 turns at MOV 4)
const TWO_TURNS = { 'kanto:forest-doug': 'the foe stands in a tall-grass lane of Viridian Forest: every cell around it is ROM tall grass (2 a step), so 4 cells apart is a GAP of 6' };
const MODE = { 'kanto-uv:route3-west': 'foe' };   // the DEFEND stage: the nearest trainer's party walks up to the mark

c.ok(RULE_FEATURES.includes('meet'), 'this build plays a new battle under the rule feature meet');
c.eq(RULE_FEATURES.slice(), RULE_FEATURES.slice().sort(), 'the feature list stays sorted');
c.eq(RULE_FEATURES.filter((f) => f !== 'meet' && f !== 'near' && f !== 'win' && f !== 'win2' && f !== 'rout' /* [blockers:rout], v1.0.5's track */ && f !== 'deploy5' /* [deploy5], a later track */ && f !== 'ballblock' && f !== 'carry' && f !== 'curve2' && f !== 'genes' && f !== 'held' && f !== 'sexp' && f !== 'struggle' /* (merge v1.1.0) the features v1.1.0 added */ && f !== 'afoot' /* [afoot] a later track */), PROD_FEAT, 'without meet, near, win and rout the list is origin/prod\'s');
c.ok(MEET.min >= 1 && MEET.min <= MEET.max && MEET.man >= 2, 'MEET is a band: ' + J(MEET));
if (!withUv) console.log('NOTE: no Ultra Violet ROM at ' + UV_PATH + ': the Kanto zones are not checked');

const man = (W, a, b) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
const ground = { traits: {} };
/** F71's rule (the story suites): from the first unit of yours, by the ROM step rule, a cell next to every foe and the mark can be reached */
function stuckOf(sim) {
  const t = sim.terrain, p = sim.units.find((u) => u.side === 0), seen = new Set([p.cell]), q = [p.cell];
  while (q.length) { const x = q.shift(); for (const d of TR.DIRS) { const r = TR.stepTo(t, p, x, d); if (r && !seen.has(r.to)) { seen.add(r.to); q.push(r.to); } } }
  const near = (cl) => seen.has(cl) || TR.DIRS.some((d) => seen.has(TR.neighbor(t.w, t.h, cl, d)));
  const out = sim.units.filter((u) => u.side === 1 && u.alive && !near(u.cell)).map((u) => u.id);
  if (sim.objective && Number.isInteger(sim.objective.cell) && !seen.has(sim.objective.cell)) out.push('mark');
  return out;
}
/** the opening of a state: least Manhattan, the GAP (ground walker), the real walk of the team and the first turn one of them can strike */
function opening(s, feat) {
  const W = s.terrain.w, mine = s.units.filter((u) => u.side === 0 && u.alive), foes = s.units.filter((u) => u.side === 1 && u.alive);
  let mm = 1e9, walk = -1, turn = -1;
  for (const u of mine) {
    for (const f of foes) mm = Math.min(mm, man(W, u.cell, f.cell));
    const r = reach(s, u.id, 999), M = movOf(u, s);
    for (let x = 0; x < r.cost.length; x++) {
      if (r.cost[x] < 0 || s.units.some((o) => o.alive && o.cell === x && o.id !== u.id)) continue;
      if (foes.some((f) => man(W, x, f.cell) === 1) && (walk < 0 || r.cost[x] < walk)) walk = r.cost[x];
      let hit = false;
      for (let mi = 0; mi < u.moves.length && !hit; mi++) for (const f of foes) if (strikes(s, u.id, mi, x, f.cell)) { hit = true; break; }
      const t = r.cost[x] === 0 ? 1 : Math.ceil(r.cost[x] / M);
      if (hit && (turn < 0 || t < turn)) turn = t;
    }
  }
  return { man: mm, gap: gapOf(s.terrain, feat, mine.map((u) => u.cell), foes.map((u) => u.cell), 99), walk, turn, foes: foes.length, mark: s.objective && Number.isInteger(s.objective.cell) ? s.objective.cell : -1 };
}

const rows = [];
for (const zid of G.order) {
  const R = G.regions[zid], st = R.story, sp = st.starters.map((x) => x.species);
  for (let i = 0; i < st.stages.length; i++) {
    const key = zid + ':' + st.stages[i].id;
    const build = (team, feat, lv = (k) => 8 + k) => R.stageGame(i, sp[0], team.map((x, k) => newMember(R.pack, x, lv(k))), {}, false, feat);
    // 1. a battle saved before the feature: byte-identical to origin/prod
    if (PROD_HASH[key]) {
      const got = [[sp[0]], [sp[0], sp[1], sp[2]], [sp[2], sp[1], sp[0], sp[1]]].map((t) => build(t, PROD_FEAT).replay(1, [], PROD_FEAT).hash);
      c.eq(got, PROD_HASH[key], key + ': without meet (origin/prod\'s features) the opening hashes as origin/prod built it');
    } else c.ok(false, key + ': a trainer stage with no pinned origin/prod hash (a new stage? pin it)');
    // 2. the new opening, four teams (the zone's starters in two orders, one alone, one with a Flying unit) and two seeds
    const TEAMS = [[sp[0], sp[1], sp[2], sp[0]], [sp[2], sp[0], sp[1], sp[1]], [sp[1]], [16, sp[1], sp[2], sp[0]]];
    const before = build(TEAMS[0], OLD).replay(1, [], OLD).state;
    const g0 = build(TEAMS[0], RULE_FEATURES), s0 = g0.replay(1, [], RULE_FEATURES).state;
    const W = s0.terrain.w, cellsOf = (s, side) => s.units.filter((u) => u.side === side).sort((a, b) => a.slot - b.slot).map((u) => u.cell);
    c.ok(Array.isArray(s0.feat) && s0.feat.includes('meet'), key + ': a new battle is played under meet');
    c.eq(cellsOf(g0.replay(77, [], RULE_FEATURES).state, 0).concat(cellsOf(g0.replay(77, [], RULE_FEATURES).state, 1)), cellsOf(s0, 0).concat(cellsOf(s0, 1)), key + ': the opening does not depend on the battle seed');
    c.eq(build(TEAMS[0], RULE_FEATURES).replay(1, [], RULE_FEATURES).hash, hash(s0), key + ': built twice, the same state (deterministic)');
    const mt = g0.meet;
    // (merge v1.1.0) what the ROM map allows (pokemonTactics_meetband.mjs): the band is asserted wherever some cell your walk reaches could open in it
    const room = bandRoom(s0, RULE_FEATURES, { TR, gapOf, placeCells, MEET }), forbid = !TWO_TURNS[key] && !room.band;
    if (forbid) console.log('NOTE ' + key + ': the map allows no opening in the band (' + room.cells + ' cells reached, none ' + MEET.man + '+ from every foe with a GAP ' + MEET.min + '..' + MEET.max + (room.man ? '' : '; none ' + MEET.man + '+ from every foe at all') + '): mode ' + mt.mode);
    if (mt.mode === 'none') c.ok(forbid && mt.tiles.length === 0, key + ': mode none (meet.js: no strict tiles at the entry, createState places as before) only where the map allows no band', J(room));
    else c.eq(cellsOf(s0, 0), mt.tiles, key + ': your units stand on meet.js\'s deploy tiles, slot by slot');
    c.ok(MODE[key] ? mt.mode === MODE[key] : mt.mode === 'you' || mt.mode === 'kept' || (forbid && mt.mode === 'none'), key + ': mode ' + mt.mode);
    if (mt.mode === 'foe') c.ok((g0.env.intro || []).some((x) => x.cell === mt.cell) && s0.units.some((u) => u.side === 1 && u.anchor === mt.cell), key + ': the trainer that walks up reads its intro with the camera on its party (anchor ' + mt.cell + ')', J(g0.env.intro && g0.env.intro.map((x) => x.cell)));
    const o = opening(s0, RULE_FEATURES);
    for (let ti = 1; ti < TEAMS.length; ti++) {
      const gt = build(TEAMS[ti], RULE_FEATURES), s = gt.replay(1, [], RULE_FEATURES).state, k = TEAMS[ti].length;
      if (gt.meet.mode !== 'none') c.eq(cellsOf(s, 0), gt.meet.tiles, key + ': team ' + ti + ' (' + k + ' deployed) stands on its deploy tiles');
      if (k === 4 && mt.mode !== 'none') c.eq(cellsOf(s, 0), cellsOf(s0, 0), key + ': team ' + ti + ': the same tiles as team 0 (who is deployed does not move them)');
      if (k === 4) c.eq(cellsOf(s, 1), cellsOf(s0, 1), key + ': team ' + ti + ': the foes start on the same cells');
      const oo = opening(s, RULE_FEATURES);
      c.ok(oo.man >= MEET.man || !room.man, key + ': team ' + ti + ': no unit of yours within ' + (MEET.man - 1) + ' of a foe' + (room.man ? '' : ' (the map has no such cell)'), J(oo));
      if (!forbid) c.ok(TWO_TURNS[key] ? oo.gap > MEET.max && oo.gap <= 8 : oo.gap >= MEET.min && oo.gap <= MEET.max, key + ': team ' + ti + ': GAP ' + oo.gap + ' in the band', J(oo));
      const sb = stuckOf(build(TEAMS[ti], OLD).replay(1, [], OLD).state);
      c.ok(stuckOf(s).every((x) => sb.includes(x)), key + ': team ' + ti + ': every foe (and the mark) that could be met on foot before still can be', J([stuckOf(s), sb]));
    }
    c.ok(o.man >= MEET.man || !room.man, key + ': no unit of yours within ' + (MEET.man - 1) + ' cells of a foe (least ' + o.man + ')' + (room.man ? '' : ' (the map has no such cell)'));
    if (forbid) c.ok(!room.band, key + ': the map allows no opening in the band (no reachable cell ' + MEET.man + '+ from every foe with a GAP ' + MEET.min + '..' + MEET.max + '): GAP ' + o.gap + ', mode ' + mt.mode);
    else if (TWO_TURNS[key]) c.ok(o.gap > MEET.max && o.gap <= 8, key + ': the map forbids the band (' + TWO_TURNS[key] + '): GAP ' + o.gap + ', crossed in 2 turns at MOV 4');
    else c.ok(o.gap >= MEET.min && o.gap <= MEET.max, key + ': GAP ' + o.gap + ' in ' + MEET.min + '..' + MEET.max + ' (a MOV 4 unit on the nearest tile strikes on turn 1)');
    if (!forbid) c.ok(o.turn >= 1 && o.turn <= 2, key + ': one of your units can strike a foe on turn ' + o.turn + ' (<= 2)');
    const sb0 = stuckOf(before);
    c.ok(stuckOf(s0).every((x) => sb0.includes(x)), key + ': every foe (and the mark) that could be met on foot before still can be, from your first tile', J([stuckOf(s0), sb0]));
    if (sb0.length) console.log('NOTE ' + key + ': ' + J(sb0) + ' cannot be met on foot from the deploy, before and after (the map: a foe out on the water)');
    const mine = new Set(cellsOf(s0, 0));
    c.ok(cellsOf(s0, 1).every((x) => !mine.has(x) && x !== o.mark), key + ': no foe on a tile of yours or on the mark');
    if (o.mark >= 0) {
      const ob = opening(before, OLD);
      c.ok(s0.objective.kind !== 'defend' || cellsOf(s0, 0).includes(o.mark), key + ': DEFEND: you still start on the mark');
      rows.push({ key, before: { ...opening(before, OLD), mk: ob.mark }, after: o, mode: mt.mode });
    } else rows.push({ key, before: opening(before, OLD), after: o, mode: mt.mode });
  }
}

// 3. a battle begun before the feature and saved mid-way resumes under its own features, byte-identical, on the old opening (Johto Route 30)
{
  const idx = G.story.stages.findIndex((s) => s.id === 'route30'), node = G.region.nodes[G.C.nodeOfStage(idx)].id;
  const roster = [152, 155, 158].map((x) => ({ ...newMember(G.kit.pack, x, 9), held: 0 }));
  const old = G.stageGame(idx, 152, roster, {}, false, PROD_FEAT), T = old.tactics, p = makePlayer(old);
  let m = T.begin(5);
  const startCells = m.sim.units.map((u) => u.cell);
  for (let i = 0; i < 200000 && !m.sim.over && !(m.log.length >= 14 && m.sim.phase === 0 && m.scene === 'map' && !T.busy(m)); i++) { const k = p.next(m); m = (k === 'tick' || k === null ? T.tick(m) : T.press(m, k)).model; }
  c.ok(m.log.length >= 14 && !m.sim.over, 'route30: a battle under origin/prod\'s features mid-way (' + m.log.length + ' commands)');
  const run = { starter: 152, roster, cleared: idx, at: node, bag: {} };
  const battle = { kind: 'story', stage: idx, node, deploy: [0, 1, 2], roster, seed: 5, bag: {}, commands: T.commands(m), genre: T.genreSave(m) };
  c.eq(battle.genre.ft, PROD_FEAT, 'route30: its save carries origin/prod\'s features (no meet)');
  let cc = G.C.init({ seed: 1, saved: { run, battle, at: 0 } });
  const r = G.press(cc, 'a'); cc = r.model;
  c.ok(cc.scene === 'battle' && !r.effects.some((e) => e.type === 'badSave' || e.type === 'battleDropped'), 'route30: CONTINUE resumes it', J(r.effects.map((e) => e.type)));
  c.eq(hash(cc.inner.sim), hash(m.sim), 'route30: ... byte-identical to the battle as it was saved');
  c.ok(!(cc.inner.sim.feat || []).includes('meet'), 'route30: ... still without meet');
  c.eq(old.replay(5, [], PROD_FEAT).state.units.map((u) => u.cell), startCells, 'route30: its replay begins on the old opening');
  const fresh = G.stageGame(idx, 152, roster, {}, false, RULE_FEATURES).replay(5, [], RULE_FEATURES).state;
  c.ok(J(fresh.units.filter((u) => u.side === 0).map((u) => u.cell)) !== J(startCells.slice(0, 3)), 'route30: a new battle opens elsewhere (the meeting)');
}

// the table
const pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
console.log('\nopening of every trainer stage, team = the zone\'s starters (4 deployed), seed 1    GAP = walk to a cell next to the nearest foe (ground walker)');
console.log(pad('stage', 26) + ' before: man  GAP walk turn   after: man  GAP walk turn  mode');
for (const x of rows) console.log(pad(x.key, 26) + '        ' + lp(x.before.man, 4) + lp(x.before.gap, 5) + lp(x.before.walk, 5) + lp(x.before.turn, 5) + '          ' + lp(x.after.man, 4) + lp(x.after.gap, 5) + lp(x.after.walk, 5) + lp(x.after.turn, 5) + '  ' + x.mode);
c.finish();
