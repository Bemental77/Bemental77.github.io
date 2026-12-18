// tools/pokemonTactics_mart_test.mjs -- THE MART TRACK of pokemonTactics: money, the POKe MARTs, the field items, the wider ITEM action (rule feature
// 'items3'), save schema 8 (progress.js SAVE_SCHEMA; 8 = [ow-sight]).
//
//   node tools/pokemonTactics_mart_test.mjs                    the Node checks + the screen goldens (pokemonTactics/mart.golden.json)
//   node tools/pokemonTactics_mart_test.mjs --update           rewrite the goldens (FNV-1a 32 of the RGBA: no pixels are written into the repo)
//   TACTICS_PORT=20080 TACTICS_CDP=20580 TACTICS_BROWSER=1 node tools/pokemonTactics_mart_test.mjs     + the browser journey (headless, muted)
//   TACTICS_SHOTS=<dir>                                         also copy every screen PNG there (default: TACTICS_OUT/mart)
//
// 1 ROM facts: prices, effect bytes against the ROM descriptions, starting money from both ROMs, prize money against the class tables; 2 the marts'
// stock from the ROM scripts (early list, badge tiers, the Ultra Violet lists mapped by name); 3 buy / sell arithmetic and limits, the shop scene's
// flow; 4 the ITEM action under 'items3' with the REAL combat (an adjacent ally, cures, X items, Dire Hit, Ether, Revive, Poke Doll; every error), the
// old path without the feature, VERSUS (no bag); 5 save schema 5 (migration, refusals); 6 the campaign in Node (a new run's money, the MART row, a
// purchase, the prize on the first clear only, the BAG's field items: Escape Rope, Repel, Rare Candy, a Potion; a loss keeps the bag under 'items3');
// 7 screens: goldens + PNGs; 8 (TACTICS_BROWSER=1) the browser: buy in Cherrygrove, reload, the money and the bag are kept.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, outDir, fnv, root, J, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const UPDATE = process.argv.includes('--update');
const GOLDEN = tfile('mart.golden.json');
const c = makeCounter('pokemonTactics mart');
const rom = readRom();
const UV_PATH = process.env.TACTICS_UV || path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
const uvBuf = fs.readFileSync(UV_PATH), uv = new Uint8Array(uvBuf.buffer, uvBuf.byteOffset, uvBuf.length);
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = rd(tfile('stage.manifest.json')), storyManifest = rd(tfile('story.manifest.json')), textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const M = await tmod('mart.js');
const Mo = await tmod('money.js');
const P = await tmod('progress.js');
const { createState, step, SimError, ERROR_CODES, RULE_FEATURES, featOn, hash } = await tmod('sim.js');
const { RULES_FEATURES } = await tmod('rules_features.js');
const { memberUnits, foeUnits, wildUnits } = await tmod('units.js');
const { readTrainer } = await tmod('trainers_rom.js');
const { ST } = await tmod('status.js');
const { itemTargets, gridEffect, hpGain } = await tmod('item_use.js');
const { WORDS } = await tmod('words.js');
const { CLASS_TABLE } = await import('../pokemonarena/js/trainer_figures.js');
const BAGMOD = await tmod('bag.js');
const { FRLG, romName } = await tmod('rom_frlg.js');

const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest, uv });
const { pack, items: K, combat } = G.kit;
const { C } = G;
const idOf = (name) => pack.items.findIndex((it) => it && it.name === name);
const NAMES = ['Poké Ball', 'Great Ball', 'Premier Ball', 'Potion', 'Super Potion', 'Antidote', 'Paralyze Heal', 'Awakening', 'Full Heal', 'Full Restore', 'Revive', 'Max Revive',
  'Ether', 'Max Ether', 'Elixir', 'X Attack', 'X Defense', 'X Speed', 'Dire Hit', 'Guard Spec.', 'Repel', 'Super Repel', 'Max Repel', 'Escape Rope', 'Rare Candy', 'Poké Doll', 'Fluffy Tail'];
const ID = Object.fromEntries(NAMES.map((n) => [n, idOf(n)]));
const SHOTS = [outDir('mart'), process.env.TACTICS_SHOTS].filter(Boolean);
function png(name, rgba) { for (const d of SHOTS) { fs.mkdirSync(d, { recursive: true }); writePNG(path.join(d, name + '.png'), 480, 320, scaleRGBA(240, 160, rgba, 2).rgba); } }
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/* ------------------------------------------------------------------------------------------------ 1. ROM facts */
{
  c.ok(Object.values(ID).every((x) => x > 0), 'every named item is in the SoulGold item table', J(ID));
  const price = (n) => K.info(ID[n]).price;
  c.eq([price('Poké Ball'), price('Potion'), price('Antidote'), price('Repel'), price('Escape Rope')], [100, 200, 200, 400, 1000], 'prices = the item record\'s first word (Poke Ball 100, Potion 200, Antidote 200, Repel 400, Escape Rope 1000)');
  for (const n of NAMES) c.eq(K.info(ID[n]).price, u32(rom, 0x7451c4 + ID[n] * 0x2c), n + ': price read from record +0');
  const E = (n) => K.info(ID[n]).effect, D = (n) => K.info(ID[n]).desc.replace(/\s+/g, ' ');
  c.eq([E('Potion').hp, /20 points/.test(D('Potion'))], [20, true], 'Potion: HP 20, its ROM description says 20 points');
  c.eq([E('Full Restore').hp, E('Full Restore').cure, E('Full Restore').conf, /Fully restores the HP and status/.test(D('Full Restore'))], [255, 254, true, true], 'Full Restore: all HP + every status bit + confusion ("Fully restores the HP and status")');
  c.eq([E('Antidote').cure, (1 << ST.PSN) | (1 << ST.TOX), /poisoned/.test(D('Antidote'))], [68, 68, true], 'Antidote: the cure bits for poison and bad poison ("Heals a poisoned Pokemon")');
  c.eq([E('Paralyze Heal').cure, 1 << ST.PAR, E('Awakening').cure, 1 << ST.SLP], [32, 32, 2, 2], 'Paralyze Heal / Awakening: the PAR / SLP bits');
  c.eq([E('Revive').revive, /half/.test(D('Revive')), E('Max Revive').revive, /all its HP/.test(D('Max Revive'))], ['half', true, 'full', true], 'Revive half ("with half its HP"), Max Revive full ("with all its HP")');
  c.eq([E('Ether').pp, E('Ether').ppOne, E('Max Ether').pp, E('Elixir').pp, E('Elixir').ppOne], [10, true, 'full', 10, false], 'Ether 10 PP one move, Max Ether all of one move, Elixir 10 every move');
  c.ok(/by 10/.test(D('Ether')) && /selected move/.test(D('Ether')) && /all moves by 10/.test(D('Elixir')), 'and the ROM descriptions say so', D('Ether') + ' | ' + D('Elixir'));
  c.eq([E('X Attack').stages, E('X Defense').stages, E('X Speed').stages, /Sharply/.test(D('X Attack'))], [{ atk: 2 }, { def: 2 }, { spe: 2 }, true], 'X items: +2 of their stat ("Sharply raises")');
  const sit = K.info(idOf('Sitrus Berry'));
  c.eq([sit.effect.hp, hpGain(sit.effect, 100), hpGain(K.info(idOf('Max Potion')).effect, 100), hpGain(E('Potion'), 100)], [252, 25, 100, 20], 'HP bytes: 252 a quarter (Sitrus Berry, as its held effect), 255 all, else the amount');
  c.eq([E('Dire Hit').focus, E('Guard Spec.').mist, E('Rare Candy').levelUp], [2, true, true], 'Dire Hit focus, Guard Spec. mist, Rare Candy level-up');
  c.eq([E('Poké Doll').escape, E('Fluffy Tail').escape, /flee/.test(D('Poké Doll')), E('Poké Ball').ball], [true, true, true, true], 'Poke Doll / Fluffy Tail escape ("flee from any battle with a wild Pokemon"); Poke Ball a ball');
  c.eq([E('Repel'), E('Escape Rope'), K.info(ID.Repel).fieldUse, K.info(ID['Escape Rope']).fieldUse], [null, null, M.FIELD_USE.REPEL, M.FIELD_USE.ESCAPE_ROPE], 'Repel and Escape Rope: no battle effect, their ROM field-use functions');
  c.eq(['Repel', 'Super Repel', 'Max Repel'].map((n) => [K.info(ID[n]).param, /(\d+) steps/.exec(D(n))[1] | 0]), [[100, 100], [200, 200], [250, 250]], 'the Repels\' param = the steps their ROM descriptions say');
  // starting money: the literal the new-game code loads, in each ROM
  c.eq([Mo.startMoney(rom, 'sg'), Mo.startMoney(uv, 'uv')], [3000, 3000], 'starting money: SoulGold 3000, Ultra Violet 3000 (the ROMs\' own Thumb literals)');
  c.eq([Mo.thumbLiteral(rom, 0x1b74a4 + 1), Mo.startMoney(rom.subarray(0, 0x1000), 'sg')], [null, 0], 'a halfword that is not an ldr reads null; a short ROM gives 0');
  // prize money: the class money byte (SoulGold class table +13, 0 -> 5) x 4 x the last Pokemon's level
  const falkner = readTrainer(rom, pack, 19);
  const fm = rom[CLASS_TABLE.offset + falkner.classId * CLASS_TABLE.stride + 13] || 5, last = falkner.party[falkner.party.length - 1].level;
  c.eq(Mo.trainerPrize(rom, 'sg', falkner), 4 * last * fm, 'Falkner\'s prize = 4 x ' + last + ' (his last Pokemon) x ' + fm + ' (his class\'s money byte)');
  c.eq(Mo.prizeOf(rom, 'sg', [{ trainer: falkner }, falkner]), 2 * 4 * last * fm, 'a stage\'s prize sums its trainers ({ trainer } or bare)');
  c.eq([Mo.sellPrice(200), Mo.sellPrice(1), Mo.addMoney(999990, 50), Mo.addMoney(10, -50)], [100, 0, 999999, 0], 'sell = floor(price / 2); money stays in 0..999999');
  // romFill: the shop's ROM lines with their buffers
  c.eq(M.romFill(rom, M.SHOP_TEXT.thatllBe, ['Potion', 600]).replace(/\\p|\n/g, ' '), 'You wanted Potion? That\'ll be $600. Will that be okay?', 'romFill: the ROM\'s "That\'ll be" line with the item and the total');
  c.eq(M.romFill(rom, M.FIELD_TEXT.prize, [], { 0: 1234 }).replace(/\\p$/, ''), 'You got $1234 for winning!', 'the ROM prize line (battle buffer FD 00)');
}

/* ------------------------------------------------------------------------------------------------ 2. the marts' stock */
const ctx = { sg: rom, uv, pack: G.regions['kanto-uv'].pack, kit: K };
const names = (ids) => ids.map((i) => K.info(i).name);
{
  const early = M.stockOf(ctx, 'johto', 'cherrygrove', { cleared: 0, clearedIds: [] });
  c.eq(names(early), ['Potion', 'Antidote'], 'Cherrygrove before stage 1: the ROM early list (Potion, Antidote)');
  const zero = M.badgeList(rom, 0xf35174, 0), one = M.badgeList(rom, 0xf35174, 1);
  const cg = M.stockOf(ctx, 'johto', 'cherrygrove', { cleared: 1, clearedIds: ['cherrygrove'] });
  c.eq(cg.slice(0, zero.filter((i) => M.usable(K.info(i))).length), zero.filter((i) => M.usable(K.info(i))), 'Cherrygrove after stage 1: the badge-0 list first', J(names(cg)));
  c.ok(cg.includes(ID['Poké Ball']) && cg.includes(ID['Escape Rope']), 'Poke Balls and the Escape Rope are on sale after stage 1', J(names(cg)));
  c.ok(one.length > zero.length, 'the ROM badge table: one badge sells more than none (' + zero.length + ' -> ' + one.length + ')');
  const v0 = M.stockOf(ctx, 'johto', 'violet', { cleared: 5, clearedIds: [] }), v1 = M.stockOf(ctx, 'johto', 'violet', { cleared: 6, clearedIds: ['violet-gym'] });
  c.ok(v1.length > v0.length && v0.every((i) => v1.includes(i)), 'Violet after the Violet Gym (a badge): more on the shelf', J([v0.length, v1.length]));
  c.ok(v0.concat(v1).every((i) => { const f = K.info(i); return f.pocket !== 5 && f.price > 0; }), 'no TM and nothing priceless is sold');
  for (const node of ['viridian', 'pewter', 'cerulean']) {
    const at = M.MART_ROM['kanto-uv'].nodes[node].clerks[0].at, raw = M.pokemartList(uv, at);
    const st = M.stockOf(ctx, 'kanto-uv', node, { cleared: 0, clearedIds: [] });
    const uvNames = raw.map((i) => romName(uv, FRLG.items.offset + i * FRLG.items.stride, FRLG.items.nameLen));   // (this ROM's own item names)
    c.ok(raw.length > 0 && st.length > 0, node + ': the Ultra Violet clerk\'s pokemart list reads (' + raw.length + ' ids)');
    const norm = (x) => String(x).toUpperCase().replace(/[^A-Z0-9]/g, '');
    c.ok(st.every((i) => uvNames.some((n) => norm(n) === norm(K.info(i).name))), node + ': each item sold is the SoulGold item of the same name', J(names(st)) + ' vs ' + J(uvNames));
  }
  c.eq([M.stockOf(ctx, 'johto', 'newbark', {}), M.martNode('johto', 'newbark')], [[], null], 'a town without a ROM mart has none');
}

/* ------------------------------------------------------------------------------------------------ 3. buy / sell, the shop scene */
{
  const run = { money: 3000, bag: {} };
  let r = M.buy(run, ID['Poké Ball'], 3, K);
  c.eq([r.ok, r.run.money, r.run.bag[ID['Poké Ball']], run.money], [true, 2700, 3, 3000], 'buy 3 Poke Balls: 300 paid, 3 in the bag, the input untouched');
  r = M.buy({ money: 100, bag: {} }, ID.Potion, 1, K);
  c.eq([r.ok, r.why], [false, 'money'], 'not enough money: refused');
  r = M.buy({ money: 3000, bag: { [ID.Potion]: 999 } }, ID.Potion, 1, K);
  c.eq([r.ok, r.why], [false, 'room'], 'a full slot (999): refused');
  r = M.buy({ money: 3000, bag: {} }, ID['Poké Ball'], 10, K);
  c.eq([r.ok, r.run.money, r.run.bag[ID['Premier Ball']] | 0, r.bonus], [true, 2000, 1, ID['Premier Ball']], '10 Poke Balls in one go: a Premier Ball too');
  c.eq(M.buy({ money: 3000, bag: {} }, ID.Potion, 10, K).bonus, 0, '10 Potions: no Premier Ball');
  r = M.sell({ money: 0, bag: { [ID.Potion]: 2 } }, ID.Potion, 2, K);
  c.eq([r.ok, r.run.money, r.run.bag[ID.Potion] | 0], [true, 200, 0], 'sell 2 Potions: 2 x 100');
  c.eq(M.maxBuy({ money: 450, bag: {} }, ID.Potion, K), 2, 'maxBuy: what the money allows');
  // the scene: greet -> BUY -> the list -> Poke Ball -> x3 -> YES -> thanks
  const text = (k, v) => M.romFill(rom, M.SHOP_TEXT[k], v || []);
  let st = M.openMart([ID['Poké Ball'], ID.Potion], 'Welcome!'), rr = { money: 3000, bag: {} };
  const press = (a) => { const o = M.martPress(st, rr, a, K, text); st = o.st; rr = o.run; return o; };
  press('a'); c.eq(st.mode, 'menu', 'A reads the greeting: BUY / SELL / QUIT');
  press('a'); c.eq(st.mode, 'list', 'BUY: the list');
  press('a'); c.eq(st.mode, 'qty', 'A on Poke Ball: how many');
  press('up'); press('up'); c.eq(st.n, 3, 'up twice: 3');
  press('a'); c.eq(st.mode, 'confirm', 'A: "That\'ll be $300. Will that be okay?"');
  const o = press('a');
  c.eq([rr.money, rr.bag[ID['Poké Ball']], o.fx.map((e) => e.type)], [2700, 3, ['martBuy']], 'YES: paid and in the bag');
  const v = M.martView(st, rr, K, text);
  c.ok(v.msg === M.romFill(rom, M.SHOP_TEXT.thanks) && /Thank you/.test(v.msg) && v.money.includes('2700'), 'the ROM "Here you go! Thank you very much." and the money box', J(v.msg));
}

/* ------------------------------------------------------------------------------------------------ 4. the ITEM action (rule feature 'items3') */
const st0 = G.quick.stage;
const falkner = readTrainer(rom, pack, 19);
const FEAT = ['items3'];
function arena({ bag, foes = foeUnits(pack, falkner), feat = FEAT, over = () => {} }) {
  const mine = memberUnits(pack, [P.newMember(pack, 155, 20), P.newMember(pack, 152, 20), P.newMember(pack, 158, 20)]);
  const s = createState({ seed: 5, raw: st0.raw, anchors: st0.anchors, units: [...mine, ...foes], bag, feat });
  // P1 right next to P0, P2 two cells away
  const p0 = s.units.find((u) => u.id === 'P0'), w = s.terrain.w;
  const free = (cell) => cell >= 0 && cell < w * s.terrain.h && !s.units.some((u) => u.alive && u.cell === cell);
  const p1 = s.units.find((u) => u.id === 'P1'), p2 = s.units.find((u) => u.id === 'P2');
  for (const d of [1, -1, w, -w]) if (free(p0.cell + d) && Math.abs(((p0.cell + d) % w) - (p0.cell % w)) <= 1) { p1.cell = p0.cell + d; p1.elev = s.terrain.e[p1.cell]; break; }
  over(s);
  return s;
}
const tryStep = (s, cmd) => { try { return step(s, cmd, combat); } catch (e) { if (e instanceof SimError) return { error: e.code }; throw e; } };
{
  c.ok(RULES_FEATURES.includes('items3') && RULE_FEATURES.includes('items3'), 'the rule feature \'items3\' is in the one feature list (rules_features.js)');
  c.ok(ERROR_CODES.includes('no-effect') && ERROR_CODES.includes('bad-target') && ERROR_CODES.includes('no-item') && ERROR_CODES.includes('item-off'), 'error codes no-effect, bad-target, no-item, item-off');
  // a Potion on the adjacent ally
  let s = arena({ bag: { [ID.Potion]: 2 }, over: (s) => { s.units.find((u) => u.id === 'P1').hp = 10; } });
  c.ok(featOn(s, 'items3'), 'the state plays items3');
  let r = tryStep(s, { t: 'item', unit: 'P0', item: ID.Potion, target: 'P1' });
  const p1 = r.state && r.state.units.find((u) => u.id === 'P1');
  c.eq([p1 && p1.hp, r.state && r.state.bag[ID.Potion], r.events && r.events[0].t, r.events && r.events[0].target], [Math.min(p1 ? p1.maxHp : 0, 30), 1, 'use', 'P1'], 'Potion on the ally next to P0: +20 HP, one spent, event use with target');
  c.eq(r.state && r.state.units.find((u) => u.id === 'P0').acted, true, 'the user has acted');
  r = tryStep(arena({ bag: { [ID.Potion]: 1 }, over: (s) => {
    const p0 = s.units[0], q = s.units.find((u) => u.id === 'P2'), w = s.terrain.w, man = (a, b) => Math.abs((a % w) - (b % w)) + Math.abs(Math.floor(a / w) - Math.floor(b / w));
    q.hp = 5; if (man(q.cell, p0.cell) < 2) { for (let k = 0; k < w * s.terrain.h; k++) if (man(k, p0.cell) >= 3 && !s.units.some((u) => u.alive && u.cell === k) && s.terrain.e[k] !== undefined) { q.cell = k; break; } }
  } }), { t: 'item', unit: 'P0', item: ID.Potion, target: 'P2' });
  c.eq(r.error, 'bad-target', 'an ally out of reach: bad-target');
  r = tryStep(arena({ bag: { [ID.Potion]: 1 } }), { t: 'item', unit: 'P0', item: ID.Potion, target: 'F0' });
  c.eq(r.error, 'bad-target', 'a foe: bad-target');
  r = tryStep(arena({ bag: { [ID.Potion]: 1 } }), { t: 'item', unit: 'P0', item: ID.Potion });
  c.eq(r.error, 'no-effect', 'a Potion at full HP: no-effect');
  r = tryStep(arena({ bag: {} }), { t: 'item', unit: 'P0', item: ID.Potion });
  c.eq(r.error, 'no-item', 'none in the bag: no-item');
  r = tryStep(arena({ bag: { [ID['Guard Spec.']]: 1, [ID['Poké Ball']]: 1 } }), { t: 'item', unit: 'P0', item: ID['Guard Spec.'] });
  c.eq([r.error, tryStep(arena({ bag: { [ID['Poké Ball']]: 1 } }), { t: 'item', unit: 'P0', item: ID['Poké Ball'] }).error], ['item-off', 'item-off'], 'Guard Spec. and a Poke Ball: item-off (no grid rule)');
  // a cure
  s = arena({ bag: { [ID.Antidote]: 1 }, over: (s) => { const u = s.units.find((x) => x.id === 'P1'); u.st = ST.PSN; } });
  r = tryStep(s, { t: 'item', unit: 'P0', item: ID.Antidote, target: 'P1' });
  c.eq([r.state && r.state.units.find((u) => u.id === 'P1').st, r.events && r.events.some((e) => e.t === 'cure' && e.unit === 'P1' && e.bag)], [0, true], 'Antidote on a poisoned ally: cured (event cure, bag)');
  r = tryStep(arena({ bag: { [ID['Paralyze Heal']]: 1 }, over: (s) => { s.units.find((x) => x.id === 'P0').st = ST.PSN; } }), { t: 'item', unit: 'P0', item: ID['Paralyze Heal'] });
  c.eq(r.error, 'no-effect', 'Paralyze Heal on a poisoned unit: no-effect');
  // X Attack, Dire Hit
  r = tryStep(arena({ bag: { [ID['X Attack']]: 1 } }), { t: 'item', unit: 'P0', item: ID['X Attack'] });
  c.eq([r.state && r.state.units[0].stages.atk, r.events && r.events.find((e) => e.t === 'stat').delta], [2, 2], 'X Attack: Attack +2');
  s = arena({ bag: { [ID['Dire Hit']]: 1 } });
  const foe = s.units.find((u) => u.side === 1), me = s.units.find((u) => u.id === 'P0'), mv = me.moves.find((m) => m.kind === 'damage');
  const before = combat.forecast(me, foe, mv.id).critOdds;
  r = tryStep(s, { t: 'item', unit: 'P0', item: ID['Dire Hit'] });
  const after = combat.forecast(r.state.units.find((u) => u.id === 'P0'), foe, mv.id).critOdds;
  c.ok(r.state && r.state.units[0].focus === 2 && after < before, 'Dire Hit: unit.focus 2, the crit odds rise (1 in ' + before + ' -> 1 in ' + after + ')');
  // Ether on one move
  s = arena({ bag: { [ID.Ether]: 1 }, over: (s) => { s.units[0].moves[0].pp = 0; } });
  c.eq(tryStep(s, { t: 'item', unit: 'P0', item: ID.Ether }).error, 'bad-target', 'Ether with no move chosen: bad-target');
  r = tryStep(arena({ bag: { [ID.Ether]: 1 }, over: (s) => { s.units[0].moves[0].pp = 0; } }), { t: 'item', unit: 'P0', item: ID.Ether, move: 0 });
  c.eq(r.state && r.state.units[0].moves[0].pp, Math.min(10, r.state ? r.state.units[0].moves[0].maxPp : 0), 'Ether on move 0: +10 PP (to its max)');
  // Revive: a fainted ally stands next to the user
  s = arena({ bag: { [ID.Revive]: 1 }, over: (s) => { const u = s.units.find((x) => x.id === 'P2'); u.alive = false; u.hp = 0; u.cell = -1; } });
  c.eq(itemTargets(s, s.units[0], ID.Revive, combat), ['P2'], 'Revive: its only target is the fainted ally');
  r = tryStep(s, { t: 'item', unit: 'P0', item: ID.Revive, target: 'P2' });
  const p2 = r.state && r.state.units.find((u) => u.id === 'P2'), p0 = r.state && r.state.units[0];
  c.ok(p2 && p2.alive && p2.hp === Math.floor(p2.maxHp / 2) && p2.acted && Math.abs((p2.cell % st0.raw.w) - (p0.cell % st0.raw.w)) + Math.abs(Math.floor(p2.cell / st0.raw.w) - Math.floor(p0.cell / st0.raw.w)) === 1, 'Revive: back with half HP on a cell next to the user, done for the turn', J(p2 && [p2.hp, p2.cell, p0.cell]));
  c.eq(tryStep(arena({ bag: { [ID.Revive]: 1 } }), { t: 'item', unit: 'P0', item: ID.Revive, target: 'P1' }).error, 'bad-target', 'Revive on a living ally: bad-target');
  // Poke Doll: only against wild Pokemon
  c.eq(tryStep(arena({ bag: { [ID['Poké Doll']]: 1 } }), { t: 'item', unit: 'P0', item: ID['Poké Doll'] }).error, 'no-effect', 'Poke Doll against a trainer: no-effect');
  const wild = wildUnits(pack, [{ species: 16, level: 3 }, { species: 19, level: 3 }]);
  r = tryStep(arena({ bag: { [ID['Poké Doll']]: 1 }, foes: wild }), { t: 'item', unit: 'P0', item: ID['Poké Doll'] });
  c.eq([r.state && r.state.over, r.events && r.events.map((e) => e.t)], [{ winner: -1, fled: true }, ['escape', 'over']], 'Poke Doll against wild Pokemon: fled (over winner -1)');
  // without the feature: the old HP-only, on-yourself item
  s = arena({ bag: { [ID.Potion]: 1, [ID.Antidote]: 1 }, feat: [], over: (s) => { s.units[0].hp = 10; s.units[0].st = ST.PSN; } });
  c.eq(featOn(s, 'items3'), false, 'a state without the feature');
  c.eq(tryStep(s, { t: 'item', unit: 'P0', item: ID.Antidote }).error, 'item-off', 'without items3: an Antidote is item-off (HP medicine only)');
  r = tryStep(arena({ bag: { [ID.Potion]: 1 }, feat: [], over: (s) => { s.units[0].hp = 10; } }), { t: 'item', unit: 'P0', item: ID.Potion, target: 'P1' });
  c.eq([r.state && r.state.units[0].hp, r.events && r.events[0].target], [30, undefined], 'without items3: a Potion heals the user whatever the target says (the old path)');
  // VERSUS: no bag
  c.eq(tryStep(arena({ bag: null }), { t: 'item', unit: 'P0', item: ID.Potion }).error, 'no-item', 'a battle with no bag (VERSUS): no-item');
  // gridEffect vs the ROM
  c.eq([!!gridEffect(combat, ID['Full Restore']), gridEffect(combat, ID.Repel), gridEffect(combat, ID['Rare Candy'])], [true, null, null], 'on the grid: Full Restore yes; Repel, Rare Candy no');
}

/* ------------------------------------------------------------------------------------------------ 5. the save, schema 8 (progress.js SAVE_SCHEMA) */
const N = G.story.stages.length, W = G.saveWorld;
{
  c.eq([P.SAVE_SCHEMA, P.SAVE_SCHEMAS_READ.includes(4), P.SAVE_SCHEMAS_READ.includes(5), P.SAVE_SCHEMAS_READ.includes(6), P.SAVE_SCHEMAS_READ.includes(7)], [10, true, true, true, true], 'SAVE_SCHEMA 10 (integrated v1 + v2: the story shipped schema 5, the MART fields are 6, the saves track 7, the story track\'s stage order, 9 = [ow-wild] + (ow-sight) the overworld encounters, [t5] 10 = the member\'s genes / own moves / PP / status); schemas 4-7 still read');
  const run4 = { starter: 155, roster: [P.newMember(pack, 155, 9), P.newMember(pack, 16, 4)], cleared: 1, at: 'cherrygrove', bag: {}, region: 'johto' };
  const back = P.decodeSave(pack, JSON.stringify({ v: 4, kind: 'tactics.campaign', run: run4, battle: null, at: 0 }), N, W);
  c.eq(back && [back.migrated, back.run.money, back.run.box, back.run.dex, back.run.repel, back.run.center], [true, 3000, [], { seen: [16, 155], caught: [16, 155] }, 0, 'newbark'],
    'a schema-4 save migrates (through 5): the ROM starting money, an empty box, the dex = the roster, no Repel, the start as the last Center');
  const ok5 = { ...run4, money: 500, box: [], dex: { seen: [16, 155], caught: [155] }, repel: 2, center: 'cherrygrove' };
  c.ok(!!P.decodeSave(pack, P.encodeSave(ok5), N, W), 'a valid schema-6 run decodes');
  { const b5 = P.decodeSave(pack, JSON.stringify({ v: 5, kind: 'tactics.campaign', run: { ...run4, story: {} }, battle: null, at: 0 }), N, W);
    c.eq(b5 && [b5.migrated, b5.run.money, b5.run.box, b5.run.repel, b5.run.center, J(b5.run.story)], [true, 3000, [], 0, 'newbark', '{}'], 'a schema-5 (story) save migrates (through 6): the story kept, the [mart] fields added'); }
  const bad = { money: -1, money2: 1000000, box: 'x', nick: 'ABCDEFGHIJK', dexUnsorted: { seen: [155, 16], caught: [] }, repel: 6, center: 'nowhere' };
  for (const [k, v] of Object.entries(bad)) {
    const r = { ...ok5 };
    if (k === 'money2') r.money = v; else if (k === 'nick') r.roster = [{ ...r.roster[0], nick: v }]; else if (k === 'dexUnsorted') r.dex = v; else r[k] = v;
    c.eq(P.decodeSave(pack, P.encodeSave(r), N, W), null, 'refused: ' + k + ' = ' + J(v));
  }
  c.eq(P.decodeSave(pack, P.encodeSave({ ...ok5, box: Array.from({ length: 421 }, () => P.newMember(pack, 16, 2)) }), N, W), null, 'refused: a box of 421');
}

/* ------------------------------------------------------------------------------------------------ 6. the campaign in Node */
const frames = {};
const shot = (m, n) => { const r = G.render(m); frames[n] = fnv(r.rgba); png(n, r.rgba); return r; };
function atNode(run) { return C.press(C.init({ seed: 3, saved: { run, battle: null, at: 1 } }), 'a').model; }   // CONTINUE -> the world map
function openRow(m, id) {
  if (!m.wmenu) m = C.press(m, 'a').model;
  const rows = C.menuRows(m, G.regions[m.run.region || 'johto'].region.nodes.findIndex((n) => n.id === m.run.at));
  const k = rows.findIndex((r) => r.id === id);
  if (k < 0) return { m, rows };
  while (m.wmenu.cursor !== k) m = C.press(m, m.wmenu.cursor < k ? 'down' : 'up').model;
  return { m: C.press(m, 'a').model, rows };
}
{
  // a new run's money
  let m = C.init({ seed: 7 });
  for (let i = 0; i < 12 && m.scene !== 'world'; i++) m = C.press(m, 'a').model;
  c.eq([m.scene, m.run.money, m.run.repel, m.run.center, m.run.dex.caught], ['world', 3000, 0, 'newbark', [m.run.starter]], 'a NEW GAME: $3000 (the ROM), no Repel, New Bark as the last Center, the starter in the dex');
  // Cherrygrove's MART: buy 3 Poke Balls
  const base = { starter: 155, roster: [P.newMember(pack, 155, 12), P.newMember(pack, 16, 10)], cleared: 2 /* (v2 merge) the friend (stage 0) and the Cherrygrove rival won */, at: 'cherrygrove', bag: {}, region: 'johto', money: 3000, box: [], dex: { seen: [16, 155], caught: [16, 155] }, repel: 0, center: 'newbark' };
  let o = openRow(atNode(base), 'mart');
  c.ok(o.rows.some((r) => r.id === 'mart' && r.label === WORDS.mart), 'Cherrygrove\'s menu has the POKe MART row');
  c.eq(openRow(atNode({ ...base, at: 'newbark' }), 'mart').rows.some((r) => r.id === 'mart'), false, 'New Bark (no ROM mart): no MART row');
  {                                                                              // the thirteen-row menu scrolls (seven shown) ([t5] + MOVE REMINDER) (integration: the catch track's PC row, the saves track's BOX row)
    let w = atNode(base); if (!w.wmenu) w = C.press(w, 'a').model;
    // (playtest M2) a town menu with no story battle waiting opens on its CENTER row, at the top, not on BACK at the bottom; down to BACK for the scroll check
    c.eq(C.view(w).menu.rows[C.view(w).menu.cursor].id, 'center', 'M2: Cherrygrove\'s node menu (no stage waiting) opens on CENTER');
    for (let i = 0; i < 16 && C.view(w).menu.rows[C.view(w).menu.cursor].id !== 'back'; i++) w = C.press(w, 'down').model;
    const v0 = C.view(w).menu; w = C.press(w, 'up').model; const v1 = C.view(w).menu;
    c.eq([o.rows.length, v0.rows.length, v0.down, v0.up, v1.top, v1.cursor, v1.rows[v1.cursor].id, v1.up], [15, 7, false, true, 8, 5, 'title', true], 'the node menu (integrated v1: + the saves track\'s BOX row, (pc) folded into the PC row; [t5] + MOVE REMINDER; (teachy) + HOW TO PLAY / TEACHY TV; (dex) + POKeDEX; (card) + TRAINER CARD): fifteen rows (PC + MART + REMINDER + POKeDEX + TRAINER CARD + HOW TO PLAY), seven shown (CGEOM.wmenu.max, the window scrolled to the cursor with {UP} at its top); UP reads TITLE');
    shot(w, 'menu-scrolled');
  }
  m = o.m;
  c.eq([m.scene, m.shop && m.shop.st.mode], ['mart', 'msg'], 'MART: the shop opens with the clerk\'s ROM greeting');
  shot(m, 'mart-greet');
  for (let i = 0; i < 4 && m.shop.st.mode === 'msg'; i++) m = C.press(m, 'a').model;      // the greeting's ROM pages
  c.eq(m.shop.st.mode, 'menu', 'the greeting read: BUY / SELL / QUIT'); shot(m, 'mart-menu');
  m = C.press(m, 'a').model; shot(m, 'mart-list');
  m = C.press(m, 'a').model; m = C.press(m, 'up').model; m = C.press(m, 'up').model; shot(m, 'mart-qty');
  m = C.press(m, 'a').model; shot(m, 'mart-confirm');
  m = C.press(m, 'a').model; shot(m, 'mart-thanks');
  c.eq([m.run.money, m.run.bag[ID['Poké Ball']]], [2700, 3], 'bought 3 Poke Balls: $2700 left');
  for (let i = 0; i < 6 && m.scene === 'mart'; i++) m = C.press(m, 'b').model;
  c.eq(m.scene, 'world', 'B backs out of the shop to the map');
  { // [catch-fix] SELL: the ROM line fills the item and the money in their own places ("Turned over the {item} and received ${money}.")
    let t = openRow(atNode({ ...base, bag: { [ID['Poké Ball']]: 2 } }), 'mart').m;
    for (let i = 0; i < 4 && t.shop.st.mode === 'msg'; i++) t = C.press(t, 'a').model;
    t = C.press(t, 'down').model; t = C.press(t, 'a').model;                 // SELL -> the bag's list
    t = C.press(t, 'a').model; t = C.press(t, 'a').model; t = C.press(t, 'a').model;   // the Poke Ball, 1, YES
    const said = (C.view(t).mart.msgLines || []).join(' ');
    c.ok(/^Turned over the Pok. Ball/.test(said) && /received \$50\.$/.test(said) && t.run.money === 3050, 'SELL one Poke Ball: "Turned over the Poke Ball and received $50."', J([said, t.run.money]));
    shot(t, 'mart-sold');
  }
  // the same by taps: BUY, Potion, the quantity's middle (OK), YES
  {
    let t = openRow(atNode(base), 'mart').m;
    const tap = (k, i) => { const v = C.view(t), r = (v.hits || []).find((x) => x.kind === k && x.i === i); if (!r) return false; t = C.pointer(t, { x: r.x + 2, y: r.y + 2, kind: 'click' }).model; return true; };
    for (let i = 0; i < 4 && t.shop.st.mode === 'msg'; i++) t = C.pointer(t, { x: 120, y: 140, kind: 'click' }).model;
    const ok = tap('mmenu', 0) && tap('mlist', 1) && tap('mqty', 0) && tap('myn', 0);
    c.eq([ok, t.run.money, t.run.bag[ID.Potion]], [true, 2800, 1], 'by taps: BUY, Potion, OK, YES -- one Potion for $200');
  }
  const rec = C.saveRecord(m);
  const back = P.decodeSave(pack, P.encodeSave(rec.record.run, rec.record.battle, 1), N, W);
  c.eq(back && [back.run.money, back.run.bag[ID['Poké Ball']]], [2700, 3], 'saved and loaded: the money and the bag');
  // the BAG: Repel, Escape Rope (route), Rare Candy, a Potion
  const bagRun = { ...base, bag: { [ID.Repel]: 1, [ID['Escape Rope']]: 2, [ID['Rare Candy']]: 1, [ID.Potion]: 1 }, roster: [{ ...P.newMember(pack, 155, 12), hp: 5 }, P.newMember(pack, 16, 10)] };
  const useBag = (run, id, member) => {
    let m = C.press(atNode(run), 'r').model;
    const list = BAGMOD.bagList(m.run.bag, K).map((r) => r.id);
    const k = list.findIndex((r) => r === id);
    while (m.bagUi.cur < k) m = C.press(m, 'down').model;
    m = C.press(m, 'a').model;
    if (member !== undefined) { while (m.bagUi.mcur < member) m = C.press(m, 'right').model; m = C.press(m, 'a').model; }
    return m;
  };
  m = useBag(bagRun, ID.Repel);
  c.eq([m.run.repel, m.run.bag[ID.Repel] | 0, (C.view(m).msg || []).join(' ')], [2, 0, (C.view(m).msg || []).join(' ')], 'Repel from the BAG: 2 node arrivals (param 100 / 50), one spent');
  c.ok(/used the Repel/.test((C.view(m).msg || []).join(' ')), 'and the ROM line "... used the Repel."', J(C.view(m).msg));
  shot(m, 'bag-repel');
  { // [catch-fix] a Repel step is used only on an arrival where a wild Pokemon can appear: a town arrival keeps it
    const R = G.regions.johto.region, at = (id) => R.nodes.findIndex((n) => n.id === id);
    let t = atNode({ ...base, at: 'route29', repel: 2 }); if (t.wmenu) t = C.press(t, 'b').model;
    const toward = (id) => { for (const d of ['left', 'right', 'up', 'down']) { const u = C.press(t, d).model; if (u.wsel === at(id)) return u; } return null; };
    let u = toward('cherrygrove');
    if (u) { u = C.press(u, 'a').model; for (let i = 0; i < 200 && u.walk; i++) u = C.tick(u).model; }
    c.ok(!!u && u.run.at === 'cherrygrove' && u.run.repel === 2, 'Repel: arriving in Cherrygrove (a town, no wild Pokemon) uses no step', J(u && [u.run.at, u.run.repel, u.scene]));
  }
  m = useBag({ ...bagRun, repel: 1 }, ID.Repel);
  c.eq([m.run.repel, m.run.bag[ID.Repel] | 0], [1, 1], 'Repel while one is active: "It won\'t have any effect.", nothing spent');
  m = useBag(bagRun, ID['Escape Rope']);
  c.eq([m.run.at, m.run.bag[ID['Escape Rope']]], ['cherrygrove', 2], 'Escape Rope in a town: no effect');
  const dungeon = G.regions.johto.region.nodes.find((n) => n.kind === 'dungeon');
  if (dungeon) {
    m = useBag({ ...bagRun, at: dungeon.id }, ID['Escape Rope']);
    c.eq([m.scene, m.run.at, m.run.bag[ID['Escape Rope']]], ['world', 'newbark', 1], 'Escape Rope on ' + dungeon.id + ' (a dungeon node): back at the last Center, one spent');
    shot(m, 'bag-rope');
  } else c.ok(false, 'a dungeon node in Johto for the Escape Rope');
  m = useBag(bagRun, ID['Rare Candy'], 1);
  c.eq([m.run.roster[1].level, m.run.bag[ID['Rare Candy']] | 0], [11, 0], 'Rare Candy on member 2: level 10 -> 11, spent');
  c.ok(/elevated to Lv\. 11/.test((C.view(m).msg || []).join(' ')), 'the ROM line "... was elevated to Lv. 11."', J(C.view(m).msg));
  shot(m, 'bag-candy');
  m = useBag(bagRun, ID.Potion, 0);
  c.eq([m.run.roster[0].hp, m.run.bag[ID.Potion] | 0], [25, 0], 'a Potion on member 1 (5 HP): 25 HP, spent');
  m = useBag(bagRun, ID.Potion, 1);
  c.eq(m.run.bag[ID.Potion], 1, 'a Potion on a member at full HP: no effect, nothing spent');
}

/* ---- the prize on the first clear; a loss keeps the bag under items3 ---- */
function gymSave(level, extra = {}) {
  const roster = [152, 16, 155, 158].map((sp) => P.newMember(pack, sp, level));
  return { run: { starter: 152, roster, cleared: N - 1, at: 'violet', bag: { [ID.Potion]: 1 }, region: 'johto', money: 1000, box: [], dex: { seen: [16, 152, 155, 158], caught: [16, 152, 155, 158] }, repel: 0, center: 'violet', ...extra }, battle: null, at: 1 };
}
function playGym(seed, level, edit = () => {}) {
  let m = C.init({ seed, saved: gymSave(level) });
  m = C.press(m, 'a').model;
  if (m.scene === 'world' && !m.wmenu) m = C.press(m, 'a').model;
  m = C.press(m, 'a').model;
  for (let i = 0; i < 20 && m.scene !== 'deploy'; i++) m = C.press(m, 'a').model;
  while (m.cur !== m.run.roster.length) m = C.press(m, 'right').model;
  m = C.press(m, 'a').model;
  if (m.scene !== 'battle') return { m, fail: 'no battle: ' + m.scene };
  edit(m);
  const g = C.stage(m).game, p = makePlayer(g);
  for (let i = 0; i < 400000 && m.scene === 'battle'; i++) { const k = p.next(m.inner); if (k === null) break; m = k === 'tick' ? C.tick(m).model : C.press(m, k).model; }
  const seen = [], said = [];
  for (let i = 0; i < 80 && m.scene !== 'world'; i++) { seen.push(m.scene); const v = C.view(m); if (v.msg) said.push(v.msg.join(' ')); if (m.scene === 'story') shot(m, 'prize-' + i); m = C.press(m, 'a').model; }
  return { m, seen, said };
}
{
  let won = null;
  for (let seed = 1; seed <= 12 && !won; seed++) { const r = playGym(seed, 40); if (r.m.scene === 'world' && r.m.run.cleared === N) won = r; }
  c.ok(!!won, 'the Violet Gym is won with a level-40 team');
  if (won) {
    const prize = Mo.prizeOf(rom, 'sg', G.story.stages[N - 1].trainers ? G.story.stages[N - 1].trainers(152) : []);
    c.ok(prize > 0 && won.m.run.money === 1000 + prize, 'the first clear pays the ROM prize: $1000 + ' + prize, J([won.m.run.money, prize]));
  }
  let lost = null;
  for (let seed = 1; seed <= 6 && !lost; seed++) {
    const r = playGym(seed, 2, (m) => { m.inner.sim.bag = {}; });     // (as if the Potion had been used in the battle)
    if (r.m.run && r.m.run.cleared === N - 1 && r.seen.includes('lost')) lost = r;
  }
  if (won) { // [catch-fix] a replay of the cleared gym pays its prize again (the series' rematches): money never runs out for good
    let m = won.m, ok = false;
    const prize = won.m.run.money - 1000;
    for (let seed = 1; seed <= 12 && !ok; seed++) {
      let r = C.init({ seed, saved: { run: JSON.parse(JSON.stringify(won.m.run)), battle: null, at: 1 } });
      r = C.press(r, 'a').model; if (!r.wmenu) r = C.press(r, 'a').model;
      const rows = C.menuRows(r, G.regions.johto.region.nodes.findIndex((n) => n.id === r.run.at)), k = rows.findIndex((x) => x.id === 'stage' && x.stage === N - 1);
      if (k < 0) break;
      while (r.wmenu.cursor !== k) r = C.press(r, r.wmenu.cursor < k ? 'down' : 'up').model;
      r = C.press(r, 'a').model;
      for (let i = 0; i < 20 && r.scene !== 'deploy'; i++) r = C.press(r, 'a').model;
      while (r.cur !== r.run.roster.length) r = C.press(r, 'right').model;
      r = C.press(r, 'a').model;
      if (r.scene !== 'battle') break;
      const g = C.stage(r).game, p = makePlayer(g);
      for (let i = 0; i < 400000 && r.scene === 'battle'; i++) { const kk = p.next(r.inner); if (kk === null) break; r = kk === 'tick' ? C.tick(r).model : C.press(r, kk).model; }
      for (let i = 0; i < 80 && r.scene !== 'world'; i++) r = C.press(r, 'a').model;
      if (r.scene === 'world' && r.run.money > won.m.run.money) { ok = true; m = r; }
    }
    c.ok(ok && m.run.money === won.m.run.money + prize && m.run.cleared === N, 'a replay of the cleared Violet Gym pays the ROM prize again (+' + prize + ')', J([m.run.money, won.m.run.money, prize]));
  }
  c.ok(!!lost, 'the Violet Gym is lost with a level-2 team');
  if (lost) c.eq([lost.m.run.bag[ID.Potion] | 0, lost.m.run.money], [0, 1000], 'a loss under items3: the bag as the battle left it (the Potion spent), no money lost');
}

/* ------------------------------------------------------------------------------------------------ 7. the screens: Ultra Violet's Viridian mart, the battle ITEM target picker */
{
  const uvRun = { starter: 1, roster: [P.newMember(G.regions['kanto-uv'].pack, 1, 8)], cleared: 0, at: 'viridian', bag: {}, region: 'kanto-uv', money: 3000, box: [], dex: { seen: [1], caught: [1] }, repel: 0, center: 'pallet' };
  const okUv = G.saveWorld.regions['kanto-uv'] && G.saveWorld.regions['kanto-uv'].ids.includes('viridian');
  if (okUv) {
    if (!G.saveWorld.regions['kanto-uv'].ids.includes(uvRun.center)) uvRun.center = G.saveWorld.regions['kanto-uv'].start;
    let o = openRow(atNode(uvRun), 'mart');
    let m = o.m;
    c.eq(m.scene, 'mart', 'Viridian (Ultra Violet): the MART opens');
    shot(m, 'uv-mart-greet');
    for (let i = 0; i < 4 && m.shop.st.mode === 'msg'; i++) m = C.press(m, 'a').model;
    m = C.press(m, 'a').model; shot(m, 'uv-mart-list');
    c.ok(C.view(m).mart.list.rows.some((r) => r.id === ID['Poké Ball']), 'Viridian sells Poke Balls (SoulGold\'s id)', J(C.view(m).mart.list.rows.map((r) => r.name)));
  } else c.ok(false, 'the Kanto (Ultra Violet) zone has Viridian');
}

/* ---- the battle's ITEM window under items3: the items, then WHO (an adjacent ally, with its HP) ---- */
{
  let m = C.init({ seed: 4, saved: gymSave(30) });
  m = C.press(m, 'a').model;
  if (m.scene === 'world' && !m.wmenu) m = C.press(m, 'a').model;
  m = C.press(m, 'a').model;
  for (let i = 0; i < 20 && m.scene !== 'deploy'; i++) m = C.press(m, 'a').model;
  while (m.cur !== m.run.roster.length) m = C.press(m, 'right').model;
  m = C.press(m, 'a').model;
  for (let i = 0; i < 3000 && m.scene === 'battle' && (m.inner.cur || (m.inner.queue && m.inner.queue.length) || m.inner.scene !== 'map'); i++) m = m.inner.scene !== 'map' ? C.press(m, 'a').model : C.tick(m).model;
  const s = m.inner.sim, p0 = s.units.find((u) => u.id === 'P0'), w = s.terrain.w;
  const near = s.units.find((u) => u.side === 0 && u.id !== 'P0' && Math.abs((u.cell % w) - (p0.cell % w)) + Math.abs(Math.floor(u.cell / w) - Math.floor(p0.cell / w)) === 1);
  c.ok(featOn(s, 'items3'), 'a new campaign battle plays items3');
  if (near) {
    near.hp = 7; if (m.inner.shown && m.inner.shown[near.id]) m.inner.shown[near.id].hp = 7;
    s.bag = { [ID.Potion]: 2, [ID['X Attack']]: 1, [ID['Guard Spec.']]: 1 };
    m.inner.sel = { unit: 'P0', from: p0.cell }; m.inner.mode = 'items'; m.inner.menu = { cursor: 0 };
    let v = C.view(m);
    const rows = v.inner && v.inner.items ? v.inner.items.rows : [];
    c.eq(rows.map((r) => r.id), [ID.Potion, ID['X Attack']], 'the ITEM window lists what works on the grid (Guard Spec. is not offered)');
    shot(m, 'battle-items');
    m = C.press(m, 'a').model;
    v = C.view(m);
    c.eq([m.inner.mode, v.inner.items && v.inner.items.rows.map((r) => r.id).sort()], ['itemTarget', [near.id]], 'A on the Potion: WHO -- the hurt ally next to P0 (P0 itself is at full HP: not offered)');
    shot(m, 'battle-item-who');
  } else c.ok(false, 'an ally starts next to P0 in the Violet Gym');
}

/* ---- goldens ---- */
{
  if (UPDATE || !fs.existsSync(GOLDEN)) { fs.writeFileSync(GOLDEN, JSON.stringify(frames, null, 1) + '\n'); console.log('wrote', GOLDEN, Object.keys(frames).length, 'frames'); }
  else {
    const gold = rd(GOLDEN);
    for (const [k, v] of Object.entries(frames)) if (gold[k]) c.eq(v, gold[k], 'golden: ' + k);
    c.ok(Object.keys(gold).every((k) => k in frames), 'every golden frame was drawn', J(Object.keys(gold).filter((k) => !(k in frames))));
  }
}

/* ------------------------------------------------------------------------------------------------ 8. the browser */
async function browserJourney(page) {
  const H = 'window.__tacticsHub';
  const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78] };
  const shotB = async (n) => { for (const d of SHOTS) await page.screenshot(path.join(d, 'browser_' + n + '.png')); };
  const key = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.press(...KEY[k]); await sleep(30); } };
  const boot = async (url) => { await page.navigate(url); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 }); c.eq(st, 'ready', 'browser: the page boots to ready', await page.eval(`${H}.error`)); await sleep(300); };
  const camp = () => page.eval(`(() => { const m = ${H}.campaign(); return { scene: m.scene, money: m.run && m.run.money, bag: m.run && m.run.bag, wmenu: m.wmenu, mode: m.shop && m.shop.st.mode }; })()`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=3');
  const run = { starter: 155, roster: [P.newMember(pack, 155, 12)], cleared: 2 /* (v2 merge) the friend and the Cherrygrove rival won */, at: 'cherrygrove', bag: {}, region: 'johto', money: 3000, box: [], dex: { seen: [155], caught: [155] }, repel: 0, center: 'newbark' };
  await page.eval(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${J(P.encodeSave(run, null, 1))})`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=3');
  await page.eval(`${H}.pause(true)`);
  await key('a');                                            // CONTINUE
  c.eq((await camp()).scene, 'world', 'browser: CONTINUE -> the world map at Cherrygrove');
  if (!(await camp()).wmenu) await key('a');
  const rows = C.menuRows(C.press(atNode(run), 'a').model, G.regions.johto.region.nodes.findIndex((n) => n.id === 'cherrygrove')).map((r) => r.id);
  const want = rows.indexOf('mart');
  for (let i = 0; i < 12 && (await camp()).wmenu && (await camp()).wmenu.cursor !== want; i++) await key('down');
  await key('a');
  c.eq((await camp()).scene, 'mart', 'browser: the POKe MART opens from Cherrygrove\'s menu');
  await page.eval(`${H}.tick(1)`); await shotB('m01_greet');
  for (let i = 0; i < 4 && (await camp()).mode === 'msg'; i++) await key('a');
  await key('a'); await page.eval(`${H}.tick(1)`); await shotB('m02_list');
  await key('a'); await key('up', 2); await key('a'); await page.eval(`${H}.tick(1)`); await shotB('m03_confirm');
  await key('a'); await page.eval(`${H}.tick(1)`); await shotB('m04_bought');
  const s = await camp();
  c.eq([s.money, s.bag && s.bag[ID['Poké Ball']]], [2700, 3], 'browser: 3 Poke Balls bought, $2700 left');
  for (let i = 0; i < 8 && (await camp()).scene === 'mart'; i++) await key('b');
  c.eq((await camp()).scene, 'world', 'browser: B leaves the shop');
  await sleep(400);
  const saved = await page.eval(`JSON.parse(localStorage.getItem('tactics.campaign.v1') || 'null')`);
  c.eq(saved && [saved.v, saved.run.money, saved.run.bag[ID['Poké Ball']]], [P.SAVE_SCHEMA, 2700, 3], 'browser: the autosave holds schema ' + P.SAVE_SCHEMA + ' (the current save schema), $2700 and the Poke Balls');
  await page.eval(`${H}.pause(false)`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=4');
  await page.eval(`${H}.pause(true)`);
  await key('a');
  const back = await camp();
  c.eq([back.scene, back.money, back.bag && back.bag[ID['Poké Ball']]], ['world', 2700, 3], 'browser reload: CONTINUE, the money and the Poke Balls are kept');
  const errs = page.errors.concat(page.console.filter((m) => m.type === 'error').map((m) => 'console.error: ' + m.text));
  c.eq(errs, [], 'browser: no page errors');
}
if (process.env.TACTICS_BROWSER === '1') {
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

c.finish();
