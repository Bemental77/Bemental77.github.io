// tools/pokemonTactics_trophy_test.mjs -- THE POKeGEAR'S TROPHIES (RULES.md "The Pokégear"). Checks, against SoulGold's own code and text: the table
//   (121 trophies at 0x083EE264, ids, names, tiers, counters, goals, the rematch trainers), the checks decoded from its functions (a badge flag, a
//   group of flags, a VAR, a species caught, Lv. 100, the counters and their goals, "Master of Johto" after every other one), the saved record; the
//   live game: a badge's flag gives its trophy within a second (an effect), the Pokégear's DOWN opens the list -- the ROM's "Trophies", the held count
//   ("{STR_VAR_1}/{STR_VAR_2}"), each row's name, "Locked" or a counter's progress, the description below -- and the pad scrolls it. A screen in
//   out/gear.
//   node tools/pokemonTactics_trophy_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics trophies');
const SHOTS = outDir('gear');
const TR = await tmod('trophy.js');
const GR = await tmod('gear.js');
const P = await tmod('progress.js');
const MART = await tmod('mart.js');
const { OPS_EMER } = await tmod('script_ops_emer.js');

const G = await buildJohtoGame();
if (!G) { console.log('  (no SoulGold ROM: the trophy checks skipped)'); c.finish(); process.exit(0); }
const RG = G.regions[JOHTO], M = RG.storyMode, rom = RG.kit.rom, T = TR.TROPHY_ROM.emer;
const text = (a, v = []) => MART.romFill(rom, a, v).trim();

/* ---- the table ---- */
c.ok(TR.trophyOk(rom, T), 'the table at 0x083EE264: 121 entries, the last "Master of Johto" (0x5B)');
c.ok(OPS_EMER.trophy === T, 'the engine\'s ops carry it');
const L = TR.readTrophies(rom, T);
c.eq(L.length, 121, '121 trophies');
c.eq(new Set(L.map((t) => t.id)).size, 121, 'each id once');
c.eq(L.slice(0, 3).map((t) => [t.id, text(t.name), t.tier, t.counter, t.goal]), [[0, 'I Choose You!', 0, 0xff, 0], [1, 'First Catch', 0, 1, 1], [2, 'Lucky Strike', 0, 0, 1]], 'the first three: id, name, tier, counter, goal');
c.eq(text(L.find((t) => t.id === 0x21).desc), 'Obtain Zephyrbadge\nby defeating Falkner.', 'Clipped Wings\' description');
c.eq(L.filter((t) => t.trainer >= 0).map((t) => text(t.name)), ['Wings Grounded', 'Bug Squasher', 'Stomped Twice', 'Ghost Buster', 'Luchador', 'Steelmind', 'Cold Heart', 'Dragon Master', 'Mineralogy'], 'the rematch trophies (a trainer id)');
c.eq([text(T.title), text(T.locked), text(T.frac, ['3', '121'])], ['Trophies', 'Locked', '3/121'], 'the screen\'s ROM words');
const how = (t) => (t.counter !== 0xff ? 'ctr' : t.trainer >= 0 ? 'trn' : TR.CHECKS[t.id] ? 'chk' : Object.values(TR.GIVEN).includes(t.id) || t.id === T.all ? 'given' : 'never');
c.eq(L.filter((t) => how(t) === 'never').map((t) => text(t.name)), ['Let\'s Go!', 'Johto Professor', 'Mega Collector', 'Café Regular', 'Rush Hour', 'Full Course', 'Endless Master', 'Blood Moon', 'Crown Jewel', 'Paradoxical'], 'the ten whose award is not decoded (locked)');

/* ---- the checks ---- */
const S0 = () => ({ flags: {}, vars: {}, seen: [] });
const ctx = (o = {}) => ({ flag: (f) => !!(o.flags || {})[f], var: (v) => (o.vars || {})[v] | 0, caught: (sp) => (o.caught || []).includes(sp), caughtCount: () => o.count | 0, level100: () => !!o.lv100, starter: () => !!o.starter, champion: () => !!o.champion, beaten: (t) => (o.beaten || []).includes(t), tms: () => o.tms | 0 });
const byId = (id) => L.find((t) => t.id === id);
c.ok(!TR.trophyMet(byId(0x21), S0(), ctx()) && TR.trophyMet(byId(0x21), S0(), ctx({ flags: { 0x993: 1 } })), 'Clipped Wings: flag 0x993 (0x0039A8)');
c.ok(TR.trophyMet(byId(0x0d), S0(), ctx({ flags: { 0x944: 1 } })) && !TR.trophyMet(byId(0x5d), S0(), ctx({ flags: { 0x944: 1 } })), 'Say Cheese!: one of 0x942..0x946; Autophotographer: all five');
c.ok(!TR.trophyMet(byId(0x47), S0(), ctx({ vars: { 0x40e1: 2 } })) && TR.trophyMet(byId(0x47), S0(), ctx({ vars: { 0x40e1: 3 } })), 'Buena Superfan: VAR 0x40E1 at least 3 (0x003AEC)');
c.ok(TR.trophyMet(byId(0x44), S0(), ctx({ caught: [0x83] })), 'Gentle Voyager: Lapras caught (0x003E10)');
c.ok(TR.trophyMet(byId(0x69), S0(), ctx({ caught: [0x17c, 0x17d] })) && !TR.trophyMet(byId(0x69), S0(), ctx({ caught: [0x17c] })), 'Eon Duo: both Latias and Latios');
c.ok(TR.trophyMet(byId(0x61), S0(), ctx({ lv100: true })), 'Peak of Power: a Pokemon at Lv. 100');
c.ok(TR.trophyMet(byId(0x00), S0(), ctx({ starter: true })) && TR.trophyMet(byId(0x33), S0(), ctx({ champion: true })), 'I Choose You! (the starter), Champion (the Hall of Fame)');
c.ok(TR.trophyMet(byId(0x29), S0(), ctx({ beaten: [0x1a] })), 'Wings Grounded: Falkner\'s rematch trainer (0x1A) beaten');
{
  const S = S0(); TR.trophyAdd(S, 1, 99);
  c.ok(!TR.trophyMet(byId(0x04), S, ctx()), 'Collector: 99 caught is not 100');
  TR.trophyAdd(S, 1, 1);
  c.ok(TR.trophyMet(byId(0x04), S, ctx()) && TR.trophyMet(byId(0x01), S, ctx()), 'Collector at 100 (and First Catch)');
  c.ok(TR.trophyMet(byId(0x13), S, ctx({ count: 200 })) && !TR.trophyMet(byId(0x14), S, ctx({ count: 200 })), 'Field Researcher: 200 registered caught, not yet 350');
  c.ok(TR.trophyMet(byId(0x0f), S, ctx({ tms: 1 })) && !TR.trophyMet(byId(0x10), S, ctx({ tms: 19 })), 'TM Student at 1 TM, TM Seeker not at 19');
  c.ok(TR.trophyMet(byId(0x6b), S, ctx({ vars: { 0x411b: 10 } })), 'Green Thumb: VAR 0x411B (Berries planted) at 10');
  TR.trophyAdd(S, 5, 999);
  c.ok(!TR.trophyMet(byId(0x09), S, ctx()), 'the Battle Tower\'s trophies stay locked (no Battle Tower here)');
}
c.eq(TR.tmsHeld(T, { [0x246]: 2, [0x247]: 1 }, { [String(0x247)]: 1, [String(0x2a9)]: 1, [String(0x2aa)]: 3 }), 3, 'the TMs held: TM01..TM100 (items 0x246..0x2A9), each once over both bags');
{
  const S = S0(), all = ctx({ starter: true });
  const fresh = TR.trophyCheck(S, L, all);
  c.eq(fresh, [0], 'a check gives what now holds (I Choose You!) and nothing else');
  c.eq(TR.trophyCheck(S, L, all), [], 'and not again');
  const S2 = S0(); S2.trophy = { got: L.filter((t) => t.id !== T.all).map((t) => t.id), n: {} };
  c.eq(TR.trophyCheck(S2, L, ctx()), [T.all], 'every other trophy held: "Master of Johto" (0x004458)');
  c.ok(TR.trophyGive(S, TR.GIVEN.contest) && !TR.trophyGive(S, TR.GIVEN.contest), 'Bug Catcher is given once');
}
{
  const st = { vars: {}, flags: { 5: 1 }, seen: [], log: [], trophy: { got: [0, 0x21], n: { 1: 4, 249: 300 } } };
  const back = P.unpackStory(P.packStory(st));
  c.eq(back.trophy, { got: [0, 0x21], n: { 1: 4, 249: 300 } }, 'the record is saved and read back');
  c.ok(!P.unpackStory(P.packStory({ ...st, trophy: { got: [900], n: {} } })).trophy, 'a bad record is dropped');
}

/* ---- the live game ---- */
function inField(seed) {
  const d = makeDriver(G, seed, JOHTO, { enc: 'off' });
  d.newGame(); d.tick(30);
  if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: JOHTO };
  d.c.run.roster = [P.newMember(RG.pack, 155, 20)];
  const S = M.state(d.c);
  S.flags[GR.GEAR_ROM.emer.flag] = 1;
  d.c.ow = M.town.enter(S, { map: { group: 5, num: 34 }, x: 10, y: 10, dir: 'up' }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
  return d;
}
{
  const d = inField(21);
  let S = M.state(d.c);
  S.flags[0x993] = 1;
  const f0 = d.fx.length; d.tick(61); const fx = d.fx.slice(f0).filter((e) => e.type === 'trophy');
  S = M.state(d.c);
  c.ok(fx.some((e) => e.id === 0x21) && S.trophy.got.includes(0x21) && S.trophy.got.includes(0), 'the Zephyrbadge\'s flag: Clipped Wings within a second (and I Choose You!)', J(fx));
  d.press('start'); const rows = d.view().owMenu.rows; for (let i = 0; i < rows.findIndex((r) => r.id === 'gear'); i++) d.press('down');
  d.press('a'); d.tick(1); d.press('down');
  let v = d.view().owGear;
  c.ok(v.app === 'trophy' && v.words.title === 'Trophies' && v.held === S.trophy.got.length + '/121', 'DOWN: the trophies, the ROM\'s title and the count held', J([v.app, v.words.title, v.held]));
  c.eq(v.rows.slice(0, 3).map((r) => [r.name, r.got, r.right]), [['I Choose You!', true, ''], ['First Catch', false, '0/1'], ['Lucky Strike', false, '0/1']], 'held, and a counter\'s progress');
  c.eq(v.desc, ['Receive your first partner Pokémon.'], 'the cursor\'s description below');
  for (let i = 0; i < 6; i++) d.press('down');
  v = d.view().owGear;
  c.ok(v.cur === 6 && v.rows.some((r) => r.i === 6 && r.name === 'Clipped Wings' && r.got), 'DOWN scrolls: Clipped Wings held', J(v.rows.map((r) => r.name)));
  c.ok(v.rows.some((r) => r.name === 'Say Cheese!' && r.right === 'Locked'), 'a trophy not held: Locked');
  { const fr = d.render(); const s2 = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, 'trophies.png'), s2.width, s2.height, s2.rgba); }
  d.press('right'); c.eq(d.view().owGear.cur, 11, 'RIGHT: a page on (five rows)');
  d.press('b'); c.eq(d.view().owGear.app, 'home', 'B: back to the apps');
  M.trophyCount(d.c, 1, 1);
  c.eq(M.state(d.c).trophy.n['1'], 1, 'a catch counts (campaign.js: each Pokemon caught with a Ball)');
}

c.finish();
