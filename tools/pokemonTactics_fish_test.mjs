// tools/pokemonTactics_fish_test.mjs -- FISHING (RULES.md "Fishing"). Checks, each against the live game:
//   fishing.js: the rods by ROM item, the best one held; the bite odds (SoulGold 25 / 50 / 75 % by rod, doubled for Suction Cups / Sticky Hold;
//   Ultra Violet 50 %); the dots a cast needs (4-10); each rod's slots of the fishing table and its odds; the ROM's own lines;
//   the overworld (Johto): A facing water with no rod does nothing; with the Old Rod it casts, the dots come one by one, then a bite ("Oh! A bite!",
//   then A) or "Not even a nibble..."; the hook starts the wild battle's intro with a Pokemon from the Old Rod's slots; a map with no fishing table
//   never bites; A facing land does not cast. Kanto (Ultra Violet): the bite goes straight to the hook. Screens in out/fish.
//   node tools/pokemonTactics_fish_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics fishing');
const SHOTS = outDir('fish');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const FI = await tmod('fishing.js');
const WO = await tmod('wild_ow.js');
const P = await tmod('progress.js');

/* ---- fishing.js ---- */
{
  c.eq(FI.bestRod('emer', { 711: 1 }), 'old', 'SoulGold: item 711 is the Old Rod');
  c.eq(FI.bestRod('emer', { 711: 1, 713: 1 }), 'super', '... the Super Rod is used over the Old Rod');
  c.eq(FI.bestRod('emer', { 712: 1 }), 'good', '... 712 the Good Rod');
  c.eq(FI.bestRod('emer', {}), null, '... no rod: none');
  c.eq(FI.bestRod('frlg', { 263: 1 }), 'good', 'Ultra Violet: item 263 is the Good Rod');
  c.eq(['old', 'good', 'super'].map((r) => FI.biteOdds('emer', r)), [25, 50, 75], 'SoulGold bites at 25 / 50 / 75 %');
  c.eq(['old', 'good', 'super'].map((r) => FI.biteOdds('emer', r, 21)), [50, 100, 100], '... doubled (at most 100) with Suction Cups');
  c.eq(FI.biteOdds('emer', 'old', 60), 50, '... and with Sticky Hold');
  c.eq(['old', 'good', 'super'].map((r) => FI.biteOdds('frlg', r, 21)), [50, 50, 50], 'Ultra Violet: 50 % whatever the rod or ability');
  const needs = new Set(); for (let r = 0; r < 40; r++) needs.add(FI.fishStart('old', r, true).need);
  c.eq([...needs].sort((a, b) => a - b), [4, 5, 6, 7, 8, 9, 10], 'a cast needs 4 to 10 dots');
  const tab = { rate: 20, slots: Array.from({ length: 10 }, (_, i) => ({ min: 10 + i, max: 12 + i, species: 100 + i })) };
  c.eq(FI.rodTable(tab, 'old').table.slots.map((s) => s.species), [100, 101], 'the Old Rod draws slots 0-1');
  c.eq(FI.rodTable(tab, 'good').table.slots.map((s) => s.species), [102, 103, 104], 'the Good Rod slots 2-4');
  c.eq(FI.rodTable(tab, 'super').table.slots.map((s) => s.species), [105, 106, 107, 108, 109], 'the Super Rod slots 5-9');
  c.eq(FI.rodTable(tab, 'super').odds, [...WO.FISH_ODDS.super], '... at the ROM\'s odds');
  c.eq(FI.rodTable(null, 'old'), null, 'no fishing table: nothing to draw');
  const sub = FI.rodTable(tab, 'old');
  let ok = true; for (let r = 0; r < 200; r++) { const g = FI.fishPick(sub, r * 7, r * 13); const sl = sub.table.slots[g.slot]; if (!(g.species === sl.species && g.level >= sl.min && g.level <= sl.max)) ok = false; }
  c.ok(ok, 'the Pokemon on the hook is its slot\'s species, at a level in the slot\'s range');
  c.eq(FI.fishPick(sub, 69, 0).slot, 0, 'Old Rod: a roll of 69 is slot 0');
  c.eq(FI.fishPick(sub, 70, 0).slot, 1, '... 70 is slot 1');
  // a whole cast, frame by frame: 60 frames, then a dot each 20
  const F = FI.fishStart('old', 0, true);
  let t = 0, firstDot = -1; while (F.phase === 'cast' || F.phase === 'dots') { FI.fishTick(F, 'emer', () => 0, 25); t++; if (F.dots === 1 && firstDot < 0) firstDot = t; if (t > 1000) break; }
  c.eq(firstDot, 80, 'the first dot shows 20 frames after the 60-frame cast');
  c.eq(F.phase, 'bite', 'SoulGold: a roll under the odds bites (then waits for A)', F.phase);
  const U = FI.fishStart('old', 0, true); for (let i = 0; i < 400 && (U.phase === 'cast' || U.phase === 'dots'); i++) FI.fishTick(U, 'frlg', () => 0, 50);
  c.eq(U.phase, 'hook', 'Ultra Violet: an even roll bites, straight to the hook');
  const N = FI.fishStart('old', 0, false); for (let i = 0; i < 400 && (N.phase === 'cast' || N.phase === 'dots'); i++) FI.fishTick(N, 'emer', () => 0, 100);
  c.eq(N.phase, 'nibble', 'no fishing table on the map: not even a nibble, whatever the roll');
}

const G = await buildJohtoGame({ withUv: true, parts: true });
const hasUv = fs.existsSync(UV_PATH) && !!G.regions['kanto-uv'];

/** a map cell on land (no collision) with water right of it, on a map that has / has not a fishing table */
function findSpot(R, engine, wantFish) {
  const W = R.world, M = R.storyMode;
  for (let g = 0; g < 50; g++) for (let n = 0; n < 120; n++) {
    let m = null; try { m = W.map(g, n); } catch (_e) { m = null; }
    if (!m || !m.width) continue;
    const hd = M.wildHeaderAt ? M.wildHeaderAt(g, n) : null;
    if (!!(hd && hd.fish) !== wantFish) continue;
    for (let y = 1; y < m.height - 1; y++) for (let x = 1; x < m.width - 2; x++) {
      const i = y * m.width + x;
      if (m.collision[i] || WO.tileKind(engine, m, x, y)) continue;
      if (WO.tileKind(engine, m, x + 1, y) === 'water') return { g, n, x, y };
    }
  }
  return null;
}

async function zone(Z, engine, rodId, label) {
  const R = G.regions[Z], M = R.storyMode;
  const d = makeDriver(G, 11, Z, { enc: 'off' });
  d.newGame(); d.tick(30); d.c.hour = 12;
  const pk = R.pack;
  if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: Z };
  if (!d.c.run.roster.length) d.c.run.roster.push(P.newMember(pk, 1, 10));   // the lead (a new game has no Pokemon yet)
  const S = () => M.state(d.c);   // the driver's model is a new one after each press
  const spot = findSpot(R, engine, true), dry = findSpot(R, engine, false);
  c.ok(!!spot, label + ': a map with a fishing table has land by water', J(spot));
  if (!spot) return;
  const at = (p, dir = 'right') => { d.c.ow = M.town.enter(S(), { map: { group: p.g, num: p.n }, x: p.x, y: p.y, dir }, { area: null, fadeIn: false }); d.c.owMenu = null; d.c.owNote = null; d.c.owFish = null; d.c.owWild = null; for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick(); };
  S().items = S().items || {};
  delete S().items[String(rodId)];
  at(spot);
  d.press('a');
  c.ok(!d.c.owFish, label + ': no rod, A facing water does nothing');
  S().items = S().items || {}; S().items[String(rodId)] = 1;
  at(spot, 'left');
  d.press('a');
  c.ok(!d.c.owFish, label + ': A facing land does not cast');
  // casts: until one gets no bite, then until one bites (each from a fresh cast)
  let bit = null, nib = false, shotDots = false, stepOk = true;
  const cast = () => {
    at(spot); d.press('a');
    if (!d.c.owFish) return null;
    let lastDots = 0;
    for (let i = 0; i < 500 && (d.c.owFish.phase === 'cast' || d.c.owFish.phase === 'dots'); i++) {
      const v0 = d.view().owFish; if (v0.dots < lastDots) stepOk = false; lastDots = v0.dots;
      if (!shotDots && v0.dots === 3) { png(d.render(), label + '-01-dots'); shotDots = true; }
      d.tick();
    }
    return d.c.owFish.phase;
  };
  for (let k = 0; k < 40 && !nib; k++) {
    const ph = cast();
    if (!ph) { c.ok(false, label + ': A facing water with the rod casts'); return; }
    if (ph === 'nibble') { nib = true; png(d.render(), label + '-02-nibble'); c.ok(/nibble/i.test((d.view().owFish.lines || [])[0] || ''), label + ': the ROM\'s no-bite line'); d.press('a'); c.ok(!d.c.owFish && !d.c.owWild, label + ': A puts the rod away, no battle'); }
  }
  for (let k = 0; k < 40 && !bit; k++) { const ph = cast(); if (ph && ph !== 'nibble') bit = ph; }
  c.ok(stepOk, label + ': the dots only grow, one at a time');
  c.eq(d.c.owFish ? d.view().owFish.glyph : 0xaf, 0xaf, label + ': the dot is the ROM font\'s glyph 0xAF');
  c.ok(nib, label + ': some casts get no bite');
  c.ok(!!bit, label + ': some casts bite', bit);
  if (!bit) return;
  if (engine === 'emer') {
    c.eq(bit, 'bite', label + ': a bite shows the ROM\'s bite line and waits for A');
    png(d.render(), label + '-03-bite');
    c.ok(/bite/i.test((d.view().owFish.lines || [])[1] || ''), label + ': the bite line is on the box\'s second line, under the dots');
    d.tick(300); c.eq(d.c.owFish && d.c.owFish.phase, 'bite', label + ': no time limit (SoulGold\'s A-press step)');
    d.press('a');
  } else c.eq(bit, 'hook', label + ': the bite goes straight to the hook');
  c.eq(d.c.owFish && d.c.owFish.phase, 'hook', label + ': the hook line');
  c.ok(/hook/i.test((d.view().owFish.lines || [])[0] || ''), label + ': the ROM\'s hook line');
  png(d.render(), label + '-04-hook');
  d.press('a');
  c.ok(!d.c.owFish && !!d.c.owWild, label + ': A on the hook starts the wild battle\'s intro');
  const hd = M.wildHeaderAt(spot.g, spot.n), old = FI.rodTable(hd.fish, 'old').table.slots.map((s) => s.species);
  const rodName = engine === 'emer' ? 'old' : FI.bestRod(engine, S().items);
  const mine = FI.rodTable(hd.fish, rodName).table.slots.map((s) => s.species);
  c.ok(d.c.owWild && mine.includes(d.c.owWild.species), label + ': the Pokemon is from the rod\'s slots of the fishing table', J({ got: d.c.owWild && d.c.owWild.species, mine, old }));
  c.eq(d.c.owWild && d.c.owWild.area, 'fish', label + ': the encounter is a fishing one');
  if (dry) {
    let any = false;
    for (let k = 0; k < 12; k++) { at(dry); d.press('a'); if (!d.c.owFish) break; for (let i = 0; i < 500 && (d.c.owFish.phase === 'cast' || d.c.owFish.phase === 'dots'); i++) d.tick(); if (d.c.owFish.phase !== 'nibble') any = true; }
    c.ok(!any, label + ': water on a map with no fishing table never bites');
  }
}

await zone(JOHTO, 'emer', 711, 'johto');
if (hasUv) await zone('kanto-uv', 'frlg', 262, 'kanto');
c.finish();
