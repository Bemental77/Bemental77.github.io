// tools/pokemonTactics_items_test.mjs -- ITEMS + DROPS of pokemonTactics: held items, the bag, drops, spoils, the ITEM action, the save (schema 2).
//
//   node tools/pokemonTactics_items_test.mjs                    the Node checks + the screen goldens (pokemonTactics/items.golden.json)
//   node tools/pokemonTactics_items_test.mjs --update           rewrite the goldens (FNV-1a 32 of the RGBA: no pixels are written into the repo)
//   TACTICS_PORT=9200 TACTICS_CDP=10400 TACTICS_BROWSER=1 node tools/pokemonTactics_items_test.mjs     + the browser journey
//   TACTICS_SHOTS=<dir>                                         also copy every screen PNG there (default: TACTICS_OUT/items)
//
// 1 ROM facts: pockets, the HP medicines' amounts against the ROM descriptions, every item icon decoded; 2 the wild held-item rule and its draw;
// 3 the sim with the REAL combat: a berry (Oran, Sitrus) after a hit, Leftovers at the phase start, Focus Sash, a type booster in the forecast, Life Orb
// recoil, a foe's drop, the ITEM command (and its errors), replay determinism; 4 the bag (equip / unequip / conservation); 5 the save (schema 2, the
// schema-1 migration, bad bags refused); 6 the campaign in Node (win a stage with a drop, the loot, the spoils, equip from the BAG, save, reload, the
// member still holds it and starts the next stage holding it); 7 screen goldens + PNGs of every new screen; 8 (TACTICS_BROWSER=1) the same journey in
// headless Chrome (muted, throwaway profile): win, equip, reload, still equipped.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, outDir, fnv, root, J, startServer, stopServer, reapLeaks, BASE, CDP0, sleep, bagGoTo, bagAct } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const UPDATE = process.argv.includes('--update');
const GOLDEN = tfile('items.golden.json');
const c = makeCounter('pokemonTactics items');
const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const storyManifest = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
const textManifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const { createItemKit, POCKET, GRID_HOLD, wildHeld, dropDraw } = await tmod('items.js');
const { bagAdd, bagTake, bagList, bagTotal, equip, unequip } = await tmod('bag.js');
const { encodeSave, decodeSave, newMember, SAVE_SCHEMA } = await tmod('progress.js');
const { createState, step, replay, SimError } = await tmod('sim.js');
const { memberUnits, foeUnits, wildUnits } = await tmod('units.js');
const { readTrainer } = await tmod('trainers_rom.js');
const { WORDS, isLedgerText } = await tmod('words.js');

const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
const { pack, items: K, combat } = G.kit;
const story = G.story, N = story.stages.length;
const idOf = (name) => pack.items.findIndex((it) => it && it.name === name);
const ID = Object.fromEntries(['Potion', 'Super Potion', 'Hyper Potion', 'Max Potion', 'Oran Berry', 'Sitrus Berry', 'Leftovers', 'Focus Sash', 'Charcoal', 'Life Orb', 'Choice Band', 'Everstone', 'Antidote'].map((n) => [n, idOf(n)]));
const SHOTS = [outDir('items'), process.env.TACTICS_SHOTS].filter(Boolean);
function png(name, rgba) { for (const d of SHOTS) { fs.mkdirSync(d, { recursive: true }); writePNG(path.join(d, name + '.png'), 480, 320, scaleRGBA(240, 160, rgba, 2).rgba); } }

/* ------------------------------------------------------------------------------------------------ 1. ROM facts */
{
  c.ok(Object.values(ID).every((x) => x > 0), 'every named item is in the ROM item table', J(ID));
  c.eq([K.info(ID.Potion).pocket, K.info(ID['Oran Berry']).pocket, K.info(ID.Leftovers).pocket], [POCKET.MEDICINE, POCKET.BERRIES, POCKET.BATTLE], 'pockets (record +0x1e bits 3-7): Potion Medicine, Oran Berry Berries, Leftovers Battle items');
  for (const n of ['Potion', 'Super Potion', 'Hyper Potion']) {
    const inf = K.info(ID[n]), m = /by\s+(\d+)\s+points/.exec(inf.desc.replace(/\s+/g, ' '));
    c.ok(m && Number(m[1]) === inf.heal && combat.medicine(ID[n]) === inf.heal, n + ': the HP it restores (holdEffectParam ' + inf.heal + ') is the number its ROM description says', inf.desc);
  }
  c.ok(/Fully/.test(K.info(ID['Max Potion']).desc) && combat.medicine(ID['Max Potion']) === 255, 'Max Potion: 255 = all HP, and its ROM description says "Fully"');
  c.eq([combat.medicine(ID['Oran Berry']), combat.medicine(ID.Leftovers), combat.medicine(ID.Antidote)], [0, 0, 0], 'a berry, a battle item and a status medicine are not HP medicines');
  c.eq([K.info(ID['Oran Berry']).hold, K.info(ID.Leftovers).hold, K.info(ID.Charcoal).hold, K.info(ID.Potion).hold, K.info(ID['Choice Band']).hold, K.info(ID.Everstone).hold], [true, true, true, false, false, true],
    'works when held: Oran Berry, Leftovers, Charcoal yes; Potion, Choice Band (its lock is not played) no; [t5] Everstone yes (rule feature held: it stops an evolution, off the grid)');
  let withIcon = 0, decoded = 0, bad = [];
  for (let id = 1; id < pack.items.length; id++) {
    const a = 0x7451c4 + id * 0x2c, pic = (rom[a + 0x24] | (rom[a + 0x25] << 8) | (rom[a + 0x26] << 16) | (rom[a + 0x27] << 24)) >>> 0;
    if (!pic) continue;
    withIcon++;
    const ic = K.icon(id); let opaque = 0;
    for (let i = 3; i < ic.rgba.length; i += 4) if (ic.rgba[i]) opaque++;
    if (opaque > 20 && opaque < 576) decoded++; else bad.push(id);
  }
  c.ok(withIcon > 800 && decoded === withIcon, 'every ROM item icon decodes to a 24x24 picture that is neither empty nor solid (' + decoded + ' of ' + withIcon + ')', J(bad.slice(0, 10)));
  c.eq(K.icon(ID.Potion) === K.icon(ID.Potion), true, 'icons are decoded once and kept');
  c.ok(K.mini(ID['Oran Berry']).width === 12 && K.mini(ID['Oran Berry']).rgba.some((x, i) => (i & 3) === 3 && x), 'the map marker is the ROM icon at half size, not empty');
}

/* ------------------------------------------------------------------------------------------------ 2. the wild rule */
{
  const zig = pack.species.findIndex((s) => s && s.name === 'Zigzagoon'), H = pack.species[zig].heldItems;
  c.eq([H.common, H.rare], [ID.Potion, idOf('Revive')], 'Zigzagoon\'s ROM held items: common Potion, rare Revive');
  const n = { c: 0, r: 0, x: 0 };
  for (let k = 0; k < 20000; k++) { const it = wildHeld(H, dropDraw(7, k)); if (it === H.common) n.c++; else if (it === H.rare) n.r++; else n.x++; }
  c.ok(Math.abs(n.c / 20000 - 0.5) < 0.02 && Math.abs(n.r / 20000 - 0.05) < 0.01, 'the wild rule over 20000 draws: common ~50 %, rare ~5 %', J(n));
  c.eq(wildHeld({ common: 5, rare: 5 }, 99), 5, 'both slots the same item: always held');
  c.eq([dropDraw(1234, 3), dropDraw(1234, 3)], [dropDraw(1234, 3), dropDraw(1234, 3)], 'the draw is a pure function of (seed, k)');
  // a wild unit's item is rolled by createState from the seed's own draw: the same seed gives the same marker, and state.rng is untouched
  const st0 = G.quick.stage;
  const wild = wildUnits(pack, [{ species: zig, level: 5 }, { species: zig, level: 5 }, { species: zig, level: 5 }, { species: zig, level: 5 }]);
  const mine = memberUnits(pack, [newMember(pack, 152, 20)]);
  const seeds = []; for (let s = 1; s <= 40; s++) { const st = createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed: s, raw: st0.raw, anchors: st0.anchors, units: [...mine, ...wild] }); seeds.push(st.units.filter((u) => u.side === 1).map((u) => u.item)); if (s === 1) c.eq(st.rng, 1, 'rolling the wild items does not advance state.rng'); }
  const again = createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed: 9, raw: st0.raw, anchors: st0.anchors, units: [...mine, ...wild] }).units.filter((u) => u.side === 1).map((u) => u.item);
  c.eq(again, seeds[8], 'a wild unit\'s held item is deterministic per seed');
  const flat = seeds.flat();
  c.ok(flat.includes(ID.Potion) && flat.includes(0), 'over 40 seeds the wild Zigzagoons sometimes hold a Potion and sometimes nothing', J(flat.slice(0, 20)));
}

/* ------------------------------------------------------------------------------------------------ 3. the sim with the real combat */
const st0 = G.quick.stage;
const falkner = readTrainer(rom, pack, 19);
function arena(mineList, foeOver = (u) => u) {
  const mine = memberUnits(pack, mineList);
  const foes = foeUnits(pack, falkner).map(foeOver);
  return { units: [...mine, ...foes] };
}
const firstHit = (evs, id) => evs.find((e) => e.t === 'hit' && e.target === id);
{
  // a berry after a hit: Oran Berry on the foe, P0 hits it to between 1 HP and half: +10 (its ROM param), used up, the ROM line event
  const run = (item, seed) => {
    const { units } = arena([newMember(pack, 155, 9)], (u) => ({ ...u, item: u.slot === 0 ? item : 0, hp: u.slot === 0 ? Math.ceil(u.maxHp * 0.6) : u.hp }));
    let s = createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed, raw: st0.raw, anchors: st0.anchors, units });
    const p = s.units.find((u) => u.id === 'P0'), f = s.units.find((u) => u.id === 'F0');
    s.units.find((u) => u.id === 'P0').cell = f.cell + 1; s.units.find((u) => u.id === 'P0').elev = s.terrain.e[f.cell + 1];
    const k = p.moves.findIndex((m) => m.kind === 'damage' && m.contact);
    return { r: step(s, { t: 'fight', unit: 'P0', move: k, target: f.cell }, combat), f };
  };
  let found = null;
  for (let seed = 1; seed < 60 && !found; seed++) { const x = run(ID['Oran Berry'], seed); const h = firstHit(x.r.events, 'F0'); const after = x.r.state.units.find((u) => u.id === 'F0'); if (h && h.hit && h.hp > 0 && h.hp * 2 <= after.maxHp) found = { x, h, after, seed }; }
  c.ok(!!found, 'a seed where P0 hits the Oran Berry holder to half HP or less without a KO');
  if (found) {
    const ev = found.x.r.events.find((e) => e.t === 'item' && e.unit === 'F0');
    c.eq(ev && [ev.kind, ev.item, ev.from, ev.hp, ev.consumed], [ 'hp', ID['Oran Berry'], found.h.hp, Math.min(found.after.maxHp, found.h.hp + 10), true], 'Oran Berry: after the hit it restores 10 HP (ROM param) and is used up');
    c.eq(found.after.item, 0, 'the eaten berry is gone from the unit');
  }
  // Sitrus: a quarter of max HP
  const { units } = arena([newMember(pack, 155, 9)], (u) => ({ ...u, item: u.slot === 0 ? ID['Sitrus Berry'] : 0 }));
  const sit = combat.itemOnHp({ ...units.find((u) => u.id === 'F0'), hp: 5 });
  const f0 = units.find((u) => u.id === 'F0');
  c.eq(sit && [sit.hp, sit.consumed], [5 + Math.floor(f0.maxHp / 4), true], 'Sitrus Berry at low HP: + max HP / 4, used up (the engine\'s own hook)');
  c.eq(combat.itemOnHp({ ...f0, item: ID['Sitrus Berry'], hp: f0.maxHp }), null, 'Sitrus Berry at full HP: nothing');
  // Leftovers at the start of the holder's phase
  const lu = arena([newMember(pack, 155, 9)], (u) => ({ ...u, item: u.slot === 1 ? ID.Leftovers : 0, hp: u.slot === 1 ? 3 : u.hp })).units;
  let s = createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed: 3, raw: st0.raw, anchors: st0.anchors, units: lu });
  const r = step(s, { t: 'end' }, combat);
  const F1 = r.state.units.find((u) => u.id === 'F1'), lev = r.events.find((e) => e.t === 'item' && e.unit === 'F1');
  c.eq(lev && [lev.kind, lev.from, lev.hp, lev.consumed, F1.item], ['turn', 3, 3 + Math.floor(F1.maxHp / 16), false, ID.Leftovers], 'Leftovers: + max HP / 16 at the start of its side\'s phase, kept');
  c.ok(r.events.findIndex((e) => e.t === 'phase') < r.events.indexOf(lev), 'the Leftovers event comes after the phase event');
  // a type booster: Charcoal raises a Fire move's forecast
  const cy = memberUnits(pack, [newMember(pack, 155, 12)])[0], foe = foeUnits(pack, falkner)[0], ember = cy.moves.find((m) => pack.moves[m.id].name === 'Ember');
  const plain = combat.forecast({ ...cy, item: 0 }, foe, ember.id), boosted = combat.forecast({ ...cy, item: ID.Charcoal }, foe, ember.id);
  c.ok(ember && boosted.max > plain.max, 'Charcoal: Ember\'s forecast is higher held than not (' + plain.max + ' -> ' + boosted.max + ')');
  c.eq(combat.forecast({ ...cy, item: ID['Choice Band'] }, foe, ember.id).max, plain.max, 'an item that does not work on the grid (Choice Band) changes nothing');
  // Focus Sash: a KO from full HP leaves 1
  const big = memberUnits(pack, [newMember(pack, 155, 60)]);
  let fs1 = null;
  for (let seed = 1; seed < 30 && !fs1; seed++) {
    const ss = createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed, raw: st0.raw, anchors: st0.anchors, units: [...big, ...foeUnits(pack, falkner).map((u) => ({ ...u, item: u.slot === 0 ? ID['Focus Sash'] : 0 }))] });
    const f = ss.units.find((u) => u.id === 'F0'); ss.units[0].cell = f.cell + 1;
    const k = ss.units[0].moves.findIndex((m) => m.kind === 'damage' && m.contact);
    const rr = step(ss, { t: 'fight', unit: 'P0', move: k, target: f.cell }, combat), h = firstHit(rr.events, 'F0');
    if (h && h.hit) fs1 = rr;
  }
  const sashEv = fs1 && fs1.events.find((e) => e.t === 'item' && e.kind === 'sash');
  // (rules version 3) the L60 attacker is fast enough for a FOLLOW-UP strike, which lands on the 1 HP the sash left (as a multi-hit move breaks a sash)
  const fsF0 = fs1 && fs1.state.units.find((u) => u.id === 'F0'), doubled = fs1 && fs1.events.some((e) => e.t === 'double' && e.unit === 'P0');
  c.ok(sashEv && sashEv.hp === 1 && fsF0.item === 0 && (fsF0.alive || doubled), 'Focus Sash: a L60 hit on a full-HP holder leaves it at 1 HP, the sash used up (a follow-up strike may then finish it)', J({ sashEv, doubled, alive: fsF0 && fsF0.alive }));
  // Life Orb: the attacker loses max HP / 10 after a hit that dealt damage
  let lo = null;
  for (let seed = 1; seed < 30 && !lo; seed++) {
    const ss = createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed, raw: st0.raw, anchors: st0.anchors, units: [...memberUnits(pack, [{ ...newMember(pack, 155, 12), held: ID['Life Orb'] }]), ...foeUnits(pack, falkner)] });
    const f = ss.units.find((u) => u.id === 'F0'); ss.units[0].cell = f.cell + 1;
    const k = ss.units[0].moves.findIndex((m) => m.kind === 'damage' && m.contact);
    const rr = step(ss, { t: 'fight', unit: 'P0', move: k, target: f.cell }, combat);
    if ((firstHit(rr.events, 'F0') || {}).hit) lo = rr;
  }
  const loEv = lo && lo.events.find((e) => e.t === 'item' && e.unit === 'P0' && e.kind === 'after');
  c.ok(loEv && loEv.from - loEv.hp === Math.floor(lo.state.units[0].maxHp / 10) && !loEv.consumed, 'Life Orb: the holder loses max HP / 10 after its hit (kept)', J(loEv));
  // a foe's DROP: a L60 member knocks out the Oran Berry carrier in one hit -> loot
  let dropRun = null;
  for (let seed = 1; seed < 30 && !dropRun; seed++) {
    const ss = createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed, raw: st0.raw, anchors: st0.anchors, units: [...big, ...foeUnits(pack, falkner)] });
    const f = ss.units.find((u) => u.item === ID['Oran Berry']); ss.units[0].cell = f.cell + 1;
    const k = ss.units[0].moves.findIndex((m) => m.kind === 'damage' && m.contact);
    const rr = step(ss, { t: 'fight', unit: 'P0', move: k, target: f.cell }, combat);
    if (rr.events.some((e) => e.t === 'faint' && e.unit === f.id)) dropRun = { rr, f };
  }
  c.ok(!!dropRun, 'Falkner\'s Pidgeotto carries the ROM\'s Oran Berry and a L60 hit knocks it out');
  if (dropRun) {
    c.eq(dropRun.rr.state.loot, [{ item: ID['Oran Berry'], from: dropRun.f.id, by: 'P0' }], 'its Oran Berry DROPS into the stage\'s loot');
    c.ok(dropRun.rr.events.some((e) => e.t === 'drop' && e.item === ID['Oran Berry']) && dropRun.rr.events.findIndex((e) => e.t === 'drop') > dropRun.rr.events.findIndex((e) => e.t === 'faint'), 'a drop event follows the faint');
  }
  // the ITEM command: a Potion from the bag on the unit itself
  const bagUnits = memberUnits(pack, [newMember(pack, 155, 12)]).map((u) => ({ ...u, hp: 5 }));
  let sb = createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed: 4, raw: st0.raw, anchors: st0.anchors, units: [...bagUnits, ...foeUnits(pack, falkner)], bag: { [ID.Potion]: 2, [ID['Oran Berry']]: 1 } });
  const ru = step(sb, { t: 'item', unit: 'P0', item: ID.Potion }, combat);
  c.eq([ru.state.units[0].hp, ru.state.bag[ID.Potion], ru.state.units[0].acted, ru.events[0].t], [Math.min(ru.state.units[0].maxHp, 25), 1, true, 'use'], 'ITEM Potion: +20 HP (ROM), one Potion spent, the unit has acted');
  const code = (f) => { try { f(); return 'none'; } catch (e) { return e instanceof SimError ? e.code : String(e); } };
  c.eq([code(() => step(sb, { t: 'item', unit: 'P0', item: ID['Oran Berry'] }, combat)), code(() => step(sb, { t: 'item', unit: 'P0', item: ID['Hyper Potion'] }, combat)),
    code(() => step(createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed: 4, raw: st0.raw, anchors: st0.anchors, units: [...memberUnits(pack, [newMember(pack, 155, 12)]), ...foeUnits(pack, falkner)], bag: { [ID.Potion]: 1 } }), { t: 'item', unit: 'P0', item: ID.Potion }, combat)),
    code(() => step(createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed: 4, raw: st0.raw, anchors: st0.anchors, units: bagUnits }), { t: 'item', unit: 'P0', item: ID.Potion }, combat))],
  ['item-off', 'no-item', 'full-hp', 'no-item'], 'ITEM refused: a berry is not a medicine, an item not in the bag, full HP, no bag at all');
  // replay: the same seed, bag and commands give the same hash (items and all)
  const cmds = [{ t: 'item', unit: 'P0', item: ID.Potion }, { t: 'end' }];
  const h1 = replay({ feat: ['act'], seed: 4, raw: st0.raw, anchors: st0.anchors, units: [...bagUnits, ...foeUnits(pack, falkner)], bag: { [ID.Potion]: 2 }, commands: cmds }, combat).hash;
  const h2 = replay({ feat: ['act'], seed: 4, raw: st0.raw, anchors: st0.anchors, units: [...bagUnits, ...foeUnits(pack, falkner)], bag: { [ID.Potion]: 2 }, commands: cmds }, combat).hash;
  c.ok(h1 === h2 && h1.length === 8, 'replay with a bag is deterministic', h1 + ' ' + h2);
  // the quick battle still plays to a win with the ROM's items live (Falkner's Pidgeotto eats or drops its berry)
  const T = G.quick.tactics, p = makePlayer(G.quick);
  let m = T.init(1);
  for (let i = 0; i < 300000; i++) { const k = p.next(m); if (k === null) break; m = k === 'tick' ? T.tick(m).model : T.press(m, k).model; }
  const qev = G.quick.replay(m.seed, T.commands(m)).events;
  c.ok(m.scene === 'result' && m.result.winner === 0, 'the quick battle (seed 1) is still won by the scripted player');
  c.ok(qev.some((e) => (e.t === 'item' || e.t === 'drop') && e.item === ID['Oran Berry']), 'and the Oran Berry did something in it (eaten or dropped)', J(qev.filter((e) => e.t === 'item' || e.t === 'drop')));
}

/* ------------------------------------------------------------------------------------------------ 4. the bag */
{
  const run = { starter: 152, roster: [newMember(pack, 152, 5), newMember(pack, 16, 5)], cleared: 0, bag: { [ID['Oran Berry']]: 2, [ID.Potion]: 1, [ID.Leftovers]: 1 } };
  const all = (r) => bagTotal(r.bag) + r.roster.filter((mb) => mb.held).length;
  let e = equip(run, 0, ID['Oran Berry'], K);
  c.eq([e.ok, e.run.roster[0].held, e.run.bag[ID['Oran Berry']], all(e.run)], [true, ID['Oran Berry'], 1, all(run)], 'EQUIP: one Oran Berry from the bag onto member 0; nothing made or lost');
  let e2 = equip(e.run, 0, ID.Leftovers, K);
  c.eq([e2.ok, e2.run.roster[0].held, e2.run.bag[ID['Oran Berry']], e2.run.bag[ID.Leftovers], all(e2.run)], [true, ID.Leftovers, 2, undefined, all(run)], 'EQUIP onto a holder swaps: the old item goes back to the bag');
  c.eq([equip(run, 0, ID.Potion, K).why, equip(run, 0, ID['Choice Band'], K).why, equip(run, 5, ID.Leftovers, K).why], ['no-effect', 'no-effect', 'no-member'], 'EQUIP refused: a Potion and a Choice Band do nothing held; no such member');
  const u = unequip(e2.run, 0);
  c.eq([u.ok, u.run.roster[0].held, u.run.bag[ID.Leftovers], all(u.run)], [true, 0, 1, all(run)], 'TAKE: the held item back into the bag');
  c.eq(unequip(u.run, 0).why, 'nothing-held', 'TAKE from an empty hand is refused');
  c.eq(run.roster[0].held, 0, 'equip / unequip never change their input');
  c.eq(bagList({ [ID.Leftovers]: 1, [ID.Potion]: 3, [ID['Oran Berry']]: 1 }, K).map((x) => x.id), [ID.Potion, ID['Oran Berry'], ID.Leftovers], 'the bag lists Medicine, then Berries, then Battle items (ROM pockets)');
  c.eq([bagTake({ [ID.Potion]: 1 }, ID.Potion, 2), bagTake({ [ID.Potion]: 1 }, ID.Potion, 1), bagAdd({}, ID.Potion, 1)], [null, {}, { [ID.Potion]: 1 }], 'bagTake / bagAdd');
}

/* ------------------------------------------------------------------------------------------------ 5. the save */
{
  const run = { starter: 152, roster: [{ ...newMember(pack, 152, 6), held: ID['Oran Berry'] }], cleared: 1, at: 'route30', bag: { [ID.Potion]: 3 } };
  const battle = { kind: 'story', stage: 1, node: 'route30', deploy: [0], roster: [run.roster[0]], seed: 77, bag: { [ID.Potion]: 3 }, commands: [{ t: 'end' }] };
  const back = decodeSave(pack, encodeSave(run, battle, 5), N);
  c.eq(SAVE_SCHEMA, 10, 'the campaign save is schema 10 (world map + items + the zone, run.region + the story, run.story; [mart] 6: money, box, dex, Repel, the last Center; 7: the saves track: stage ids, play time, the result screens; 8: the story track\'s stage order, 9 = [ow-wild] + (ow-sight) the overworld encounters, [t5] 10 = the member\'s genes / own moves / PP / status)');   // (integrated v1 + v2: story 5, mart 6, saves 7, order 8)
  c.eq(back && [back.run, back.battle], [run, battle], 'schema 3 round trip: the bag and the held items come back');
  const v1 = JSON.stringify({ v: 1, kind: 'tactics.campaign', run: { starter: 152, roster: [{ species: 152, level: 6, exp: 300 }], cleared: 1 }, battle: { stage: 1, deploy: [0], roster: [{ species: 152, level: 6, exp: 300 }], seed: 5, commands: [] }, at: 3 });
  const mig = decodeSave(pack, v1, N, G.saveWorld);
  c.eq(mig && [mig.run.bag, mig.run.roster[0].held, mig.battle.bag, mig.battle.roster[0].held], [{}, 0, {}, 0], 'a schema-1 save is migrated, not refused: an empty bag, nothing held');
  const bad = {
    'unknown item in the bag': encodeSave({ ...run, bag: { 99999: 1 } }),
    'count 0': encodeSave({ ...run, bag: { [ID.Potion]: 0 } }),
    'count 1000': encodeSave({ ...run, bag: { [ID.Potion]: 1000 } }),
    'bag is a list': encodeSave({ ...run, bag: [ID.Potion] }),
    'held item unknown': encodeSave({ ...run, roster: [{ ...run.roster[0], held: 99999 }] }),
    'battle bag bad': encodeSave(run, { ...battle, bag: { x: 1 } }),
  };
  for (const [k, t] of Object.entries(bad)) c.eq(decodeSave(pack, t, N), null, 'refused: ' + k);
}

/* ------------------------------------------------------------------------------------------------ 6. the campaign in Node */
const { C } = G;
/** A saved run ready for the Violet Gym (stage 6), four strong members: Falkner's Pidgeotto carries the ROM's Oran Berry. */
function gymSave() {
  const roster = [152, 16, 155, 158].map((sp) => ({ ...newMember(pack, sp, 40) }));
  return { run: { starter: 152, roster, cleared: N - 1, at: 'violet', bag: { [ID.Potion]: 1 } }, battle: null, at: 1 };
}
/** Plays a campaign from the title (CONTINUE) through the Violet Gym with the scripted player; returns the campaign at the hub and what it saw. */
function playGym(seed, onScene = () => {}) {
  let m = C.init({ seed, saved: gymSave() });
  m = C.press(m, 'a').model;                                 // CONTINUE -> the world map at Violet
  if (m.scene === 'world' && !m.wmenu) m = C.press(m, 'a').model;   // A on Violet: its menu, the cursor on the waiting Violet Gym
  m = C.press(m, 'a').model;                                 // deploy
  while (m.cur !== m.run.roster.length) m = C.press(m, 'right').model;
  m = C.press(m, 'a').model;                                 // BEGIN
  const g = C.stage(m).game, p = makePlayer(g);
  let marker = null;
  for (let i = 0; i < 400000 && m.scene === 'battle'; i++) {
    if (!marker) { const v = C.view(m); if (v.inner && v.inner.units && v.inner.units.some((u) => u.item)) marker = v; }
    onScene(m);
    const k = p.next(m.inner); if (k === null) break;
    m = k === 'tick' ? C.tick(m).model : C.press(m, k).model;
  }
  const seen = [];
  for (let i = 0; i < 60 && m.scene !== 'world'; i++) { seen.push(m.scene); onScene(m); m = C.press(m, m.scene === 'recruit' ? 'a' : 'a').model; }
  return { m, seen, marker };
}
let gymSeed = null, gym = null;
for (let seed = 1; seed <= 30 && !gym; seed++) { const r = playGym(seed); if (r.m.scene === 'world' && (r.m.run.bag[ID['Oran Berry']] | 0) > 0) { gymSeed = seed; gym = r; } }
c.ok(!!gym, 'a seed (of 1..30) where the Violet Gym is won and Pidgeotto\'s Oran Berry drops', gymSeed);
if (gym) {
  c.ok(gym.marker && gym.marker.inner.units.some((u) => u.side === 1 && u.item === ID['Oran Berry']), 'on the map the carrier shows its item (view.units[].item: the marker)');
  c.ok(gym.seen.includes('loot'), 'after EXP the stage shows what it gave (the loot screen)', J(gym.seen));
  c.eq(gym.m.run.bag[ID.Potion] | 0, 1, 'the unspent Potion is still in the bag');
  // equip from the BAG (R on the story map opens it)
  let m = C.press(gym.m, 'r').model;
  c.eq(m.scene, 'bag', 'R on the story map opens the BAG');
  m = bagGoTo(C, m, ID['Oran Berry']);                                                // [bag] its pocket (RIGHT), its row
  c.eq(m.bagUi.pocket, K.info(ID['Oran Berry']).pocket, '[bag] the BAG shows one ROM pocket at a time: RIGHT reaches the Oran Berry\'s');
  m = C.press(m, 'a').model;
  c.eq([m.bagUi.mode, m.bagUi.acts], ['menu', ['use', 'give', 'toss', 'cancel']], '[bag] A on the Oran Berry: the ROM item menu (Use / Give / Toss / Cancel)');
  m = C.press(m, 'down').model; m = C.press(m, 'a').model;
  c.eq([m.bagUi.mode, m.bagUi.pick], ['member', ID['Oran Berry']], 'GIVE on the Oran Berry: choose who holds it');
  m = C.press(m, 'a').model;
  c.eq([m.run.roster[0].held, m.run.bag[ID['Oran Berry']] | 0, m.bagUi.mode], [ID['Oran Berry'], 0, 'list'], 'A on member 1: it holds the Oran Berry, the bag no longer has it');
  m = bagGoTo(C, m, ID.Potion); m = bagAct(C, m, 'use');
  c.eq([m.bagUi.mode, m.bagUi.use, m.run.bag[ID.Potion]], ['member', true, 1], 'A on a Potion: [mart] a field medicine -- choose who it heals (it cannot be held), nothing spent yet');   // [mart] (was: NO EFFECT)
  m = C.press(m, 'b').model;
  c.eq(m.bagUi.mode, 'list', 'B: back to the list');                                  // [mart]
  m = C.press(m, 'b').model;
  c.eq(m.scene, 'world', 'B leaves the BAG');
  // save -> reload -> still held, and the next stage starts with the member holding it
  const rec = C.saveRecord(m);
  const back = decodeSave(pack, encodeSave(rec.record.run, rec.record.battle, 9), N);
  let m2 = C.press(C.init({ seed: 3, saved: back }), 'a').model;
  c.eq([m2.scene, m2.run.roster[0].held], ['world', ID['Oran Berry']], 'reload: CONTINUE, member 1 still holds the Oran Berry');
  if (!m2.wmenu) m2 = C.press(m2, 'a').model;
  // (F97) with no story battle waiting here the menu opens on BACK: the cursor up to the cleared Gym (a replay), then A -> DEPLOY
  for (let i = 0; i < 12 && C.menuRows(m2, m2.wsel)[m2.wmenu.cursor].id !== 'stage'; i++) m2 = C.press(m2, 'up').model;
  m2 = C.press(m2, 'a').model; c.eq(m2.scene, 'deploy', 'the replay opens DEPLOY'); for (let i = 0; i < 20 && m2.cur !== m2.run.roster.length; i++) m2 = C.press(m2, 'right').model; m2 = C.press(m2, 'a').model;
  const P0 = C.stage(m2).model.sim.units.find((u) => u.id === 'P0');
  c.eq(P0.item, ID['Oran Berry'], 'the next stage: P0 holds the Oran Berry in the sim');
  c.eq(C.stage(m2).model.sim.bag, { [ID.Potion]: 1 }, 'and the stage\'s bag is the run\'s bag');
}

/* ------------------------------------------------------------------------------------------------ 7. the screens: goldens + PNGs */
const frames = {};
function take(name, rgba) { frames[name] = fnv(rgba); png(name, rgba); }
{
  // the BAG (list, the TAKE chip, a NO EFFECT note, the member grid), the loot, the hub with its BAG chip
  const saved = gymSave(); saved.run.bag = { [ID.Potion]: 3, [ID['Oran Berry']]: 2, [ID.Leftovers]: 1, [ID.Charcoal]: 1, [ID['Sitrus Berry']]: 1, [ID['Choice Band']]: 1 /* [t5] (Everstone is held now: Choice Band is the NO EFFECT item) */, [ID['Life Orb']]: 1 };
  saved.run.roster[1].held = ID.Charcoal;
  let m = C.press(C.init({ seed: 2, saved }), 'a').model;
  take('hub-bag-chip', G.render(m).rgba);
  m = C.press(m, 'r').model; take('bag-list', G.render(m).rgba);
  m = bagGoTo(C, m, ID['Life Orb']); take('bag-list-scrolled', G.render(m).rgba);        // [bag] the held items' pocket
  m = bagGoTo(C, m, ID['Choice Band']); m = C.press(m, 'a').model; take('bag-no-effect', G.render(m).rgba);   // [bag] (now: the ROM item menu)
  c.eq(m.bagUi && [m.bagUi.mode, m.bagUi.acts], ['menu', ['toss', 'cancel']], '[bag] A on the Choice Band (it does nothing here): Toss / Cancel only');
  m = C.press(m, 'b').model; m = bagGoTo(C, m, ID.Leftovers); m = C.press(m, 'a').model;
  c.eq(m.bagUi && m.bagUi.acts, ['give', 'toss', 'cancel'], '[bag] A on Leftovers: Give / Toss / Cancel');
  m = C.press(m, 'a').model; take('bag-member', G.render(m).rgba);   // GIVE
  m = C.press(m, 'b').model; c.eq([m.scene, m.bagUi && m.bagUi.mode], ['bag', 'list'], '[bag] B: back to the pocket'); for (let i = 0; i < 9 && !(C.view(m).chip || {}).on; i++) m = C.press(m, 'down').model; take('bag-take-chip', G.render(m).rgba);
  m = C.press(m, 'a').model; m = C.press(m, 'right').model; take('bag-take-member', G.render(m).rgba);
  // the loot screen
  if (gym) {
    let lm = null; playGym(gymSeed, (x) => { if (!lm && x.scene === 'loot') lm = x; });
    if (lm) take('loot', G.render(lm).rgba);
    c.ok(!!lm, 'the loot screen was drawn');
  }
  // in a stage: the marker on the map, the STATUS screen's HELD row, the ITEM menu, a held berry's ROM line
  let b = C.press(C.init({ seed: 2, saved: { ...saved, run: { ...saved.run, roster: saved.run.roster.map((r, i) => ({ ...r, held: i === 0 ? ID['Sitrus Berry'] : r.held })) } } }), 'a').model;
  if (b.scene === 'world' && !b.wmenu) b = C.press(b, 'a').model;
  b = C.press(b, 'a').model; while (b.cur !== b.run.roster.length) b = C.press(b, 'right').model; b = C.press(b, 'a').model;
  const st = () => C.stage(b), T = () => st().game.tactics;
  for (let i = 0; i < 4000 && T().busy(b.inner); i++) b = C.press(b, 'a').model, b = C.tick(b).model;
  for (let i = 0; i < 40; i++) b = C.tick(b).model;
  // the cursor onto Pidgeotto (the carrier): the marker + its info window, then X = its STATUS (HELD Oran Berry)
  const sim = () => b.inner.sim, W = () => sim().terrain.w;
  const carrier = sim().units.find((u) => u.item === ID['Oran Berry']);
  const walkTo = (cell) => { for (let i = 0; i < 80 && b.inner.cursor !== cell; i++) { const cx = b.inner.cursor % W(), cy = (b.inner.cursor / W()) | 0, gx = cell % W(), gy = (cell / W()) | 0; b = C.press(b, cx < gx ? 'right' : cx > gx ? 'left' : cy < gy ? 'down' : 'up').model; } for (let i = 0; i < 60; i++) b = C.tick(b).model; };
  walkTo(carrier.cell); take('map-marker', G.render(b).rgba);
  c.ok(C.view(b).inner.units.some((u) => u.item === ID['Oran Berry']), 'the map view carries the marker for the carrier');
  b = C.press(b, 'x').model; take('status-foe-held', G.render(b).rgba);
  c.eq(C.view(b).inner.status && C.view(b).inner.status.held.name, 'Oran Berry', 'STATUS of the carrier: HELD Oran Berry (ROM name)');
  b = C.press(b, 'b').model;
  const me = sim().units.find((u) => u.id === 'P0');
  walkTo(me.cell); b = C.press(b, 'x').model; take('status-held', G.render(b).rgba);
  c.eq(C.view(b).inner.status.held.name, 'Sitrus Berry', 'STATUS of P0: HELD Sitrus Berry');
  b = C.press(b, 'b').model;
  // the ITEM action: lower P0's HP in a copy, select it, A (stay), ITEM, the Potion row
  b.inner.sim.units.find((u) => u.id === 'P0').hp = 7;
  b = C.press(b, 'a').model; b = C.press(b, 'a').model;
  const rows = C.view(b).inner.menu.rows;
  c.eq(rows.map((r) => r.id), ['fight', 'cxRescue', 'status', 'item', 'throw', 'wait'], 'the action menu has ITEM (the campaign has a bag), THROW (rules 3) and RESCUE');   // [catch] THROW [cx] + RESCUE (rule feature 'rescue': P0 stands beside a lighter ally)
  take('action-item', G.render(b).rgba);
  while (C.view(b).inner.menu.rows[C.view(b).inner.menu.cursor].id !== 'item') b = C.press(b, 'down').model;
  b = C.press(b, 'a').model; take('items-menu', G.render(b).rgba);
  c.eq(C.view(b).inner.items && C.view(b).inner.items.rows.map((r) => r.id), Object.keys(b.inner.sim.bag).map(Number).filter((id) => combat.itemEffect(id) && (combat.itemEffect(id).hp || combat.itemEffect(id).cure)).sort((x, y) => x - y), 'the ITEM list: [mart] under items3 every bag item with a grid effect (the Potion and the berries\' ROM HP effects)');   // [mart] (was: the HP medicines only)
  b = C.press(b, 'a').model;
  let sawUse = null;
  for (let i = 0; i < 600 && T().busy(b.inner); i++) { const v = C.view(b); if (!sawUse && v.inner.msg && /Potion/.test(v.inner.msg.join(' '))) { sawUse = v; take('item-used-message', G.render(b).rgba); } b = C.tick(b).model; }
  c.ok(!!sawUse, 'using the Potion shows the ROM line "... used Potion!"', sawUse && J(sawUse.inner.msg));
  c.eq(sim().units.find((u) => u.id === 'P0').hp, 7 + 20, 'the Potion restored 20 HP');
  c.eq(sim().bag[ID.Potion] | 0, 2, 'one Potion spent from the stage\'s bag');
  // words: every string the new screens drew is a ROM name, a ROM description line, a ledger word or a token
  const said = [...new Set(G.said(b))];
  const names = new Set(); for (const sp of pack.species) if (sp && sp.name) names.add(sp.name); for (const it of pack.items) if (it && it.name) names.add(it.name); for (const mv of pack.moves) if (mv && mv.name) names.add(mv.name);
  for (const s of story.stages) names.add(s.name);
  for (let p = 0; p < 8; p++) if (G.teachyHost && G.teachyHost.pocketName(p)) names.add(G.teachyHost.pocketName(p));   // (teachy) the BAG's pocket name: SoulGold's ROM table
  const descs = pack.items.map((it) => (it && it.desc ? it.desc.replace(/\s+/g, ' ') : '')).join(' | ');
  const token = (s) => /^[\s0-9/%\-x+.←→]*(\{(LV|PP|CURSOR)\}[0-9]*)?[\s0-9/%\-x+.]*$/.test(s);
  const romLine = (s) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > 0 && descs.includes(t); };
  const RLm = await tmod('romlines.js'), RL = RLm.romLines(readRom());   // [bag] the BAG's ROM lines and words (romlines.js BAG_KEYS)
  const bagRe = RLm.BAG_KEYS.flatMap((k) => (RL.bag(k, '\u0001', '\u0002') || '').split(/\n|\\p/)).filter(Boolean).map((t) => new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\u0001', '.+').replace('\u0002', '[0-9]+') + '$'));
  const bagLine = (s) => bagRe.some((re) => re.test(s.trim()));
  const bad = said.filter((s) => !(names.has(s) || isLedgerText(s) || token(s) || romLine(s) || bagLine(s) || s.length === 0));
  c.ok(said.length > 10, 'the item screens drew strings', said.length);
  // (battle messages are ROM lines composed by battle_text.js; they are checked by the rule audit, so only the bag/loot/status words are judged here)
  const notMsg = bad.filter((s) => !/used|restored|obtained|Pok|Pidg|HP|Falkner|Leader|[a-z]{3,} [a-z]{3,}/.test(s));
  c.eq(notMsg, [], 'every bag / loot / STATUS / ITEM string is a ROM name, a ROM item description line, a words.js entry or a token');
  for (const k of ['item', 'bag', 'take', 'hold', 'noEffect', 'noneHeld', 'takeHint', 'obtained', 'dropped', 'spoils']) { const s = WORDS[k]; c.eq(G.kit.ui.safeText(s), s, 'ledger word is in the ROM font: ' + k); }
  // purity: the same view twice -> the same pixels
  c.eq(fnv(G.render(b).rgba), fnv(G.render(b).rgba), 'the renderer is a pure function of the model');
}
const NAMES = ['hub-bag-chip', 'bag-list', 'bag-list-scrolled', 'bag-no-effect', 'bag-member', 'bag-take-chip', 'bag-take-member', 'loot', 'map-marker', 'status-foe-held', 'status-held', 'action-item', 'items-menu', 'item-used-message'];
for (const n of NAMES) c.ok(!!frames[n], 'screen drawn: ' + n);
if (UPDATE) { fs.writeFileSync(GOLDEN, JSON.stringify({ schema: 1, note: 'FNV-1a 32 of the 240x160 RGBA of each items screen (tools/pokemonTactics_items_test.mjs). Hashes only: no pixels.', frames }, null, 2) + '\n'); console.log('wrote ' + GOLDEN); }
else {
  const gold = fs.existsSync(GOLDEN) ? JSON.parse(fs.readFileSync(GOLDEN, 'utf8')).frames : {};
  for (const n of NAMES) c.eq(frames[n], gold[n], 'frame equals golden: ' + n);
}

/* ------------------------------------------------------------------------------------------------ 8. the browser journey */
async function browserJourney(page) {
  const H = 'window.__tacticsHub';
  const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78], start: ['p', 'KeyP', 80] };
  const shotDirs = SHOTS;
  const shot = async (n) => { for (const d of shotDirs) await page.screenshot(path.join(d, 'browser_' + n + '.png')); };
  const key = async (k) => { await page.press(...KEY[k]); await sleep(30); };
  const boot = async (url) => { await page.navigate(url); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 }); c.eq(st, 'ready', 'browser: the page boots to ready', await page.eval(`${H}.error`)); await sleep(300); };
  await boot(BASE + '/pokemonTactics/?story=0&seed=' + gymSeed);
  // a run at the Violet Gym, saved as the page would (schema 2), then a fresh load
  await page.eval(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${J(encodeSave(gymSave().run, null, 1))})`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=' + gymSeed);
  await page.eval(`${H}.pause(true)`);
  await key('a');                                            // CONTINUE
  c.eq(await page.eval(`${H}.campaign().scene`), 'world', 'browser: CONTINUE -> the world map');
  if (!(await page.eval(`${H}.campaign().wmenu`))) await key('a');   // A on Violet: its menu
  await key('a');
  while ((await page.eval(`${H}.campaign().cur`)) !== (await page.eval(`${H}.campaign().run.roster.length`))) await key('right');
  await key('a');
  c.eq(await page.eval(`${H}.stageId()`), story.stages[N - 1].id, 'browser: the Violet Gym begins');
  const run = await page.eval(`${H}.campaign().run`), bt = await page.eval(`${H}.campaign().battle`);
  const g = G.stageGame(N - 1, run.starter, bt.roster, bt.bag), p = makePlayer(g);
  await page.eval(`${H}.tick(60)`); await shot('i01_gym_start');
  let marked = false;
  for (let guard = 0; guard < 12000; guard++) {
    if ((await page.eval(`${H}.campaign().scene`)) !== 'battle') break;
    const m = await page.eval(`${H}.model()`);
    if (!marked && !m.queue.length && !m.cur && m.mode === 'free') { const v = await page.eval(`${H}.view()`); if (v.units.some((u) => u.item)) { marked = true; await shot('i02_marker'); } }
    const k = p.next(m);
    if (k === null) break;
    if (k === 'tick') { await page.eval(`${H}.tick(6)`); continue; }
    await page.press(...KEY[k]);
    await page.waitFor(`${H}.campaign().scene !== 'battle' || ${H}.model().tick !== ${m.tick} || ${H}.hash() !== ${J(g.tactics.hash(m))} || ${H}.model().cursor !== ${m.cursor} || ${H}.model().mode !== ${J(m.mode)}`, { timeoutMs: 3000, pollMs: 20 }).catch(() => {});
  }
  c.ok(marked, 'browser: the carrier\'s item marker was on the map');
  const scenes = [];
  for (let i = 0; i < 60; i++) {
    const sc = await page.eval(`${H}.campaign().scene`); if (sc === 'world') break;
    if (!scenes.includes(sc)) { scenes.push(sc); await page.eval(`${H}.tick(1)`); await shot('i03_' + sc); }
    await key('a');
  }
  c.ok(scenes.includes('loot'), 'browser: the Violet Gym is won and the loot screen shows', J(scenes));
  const bag = await page.eval(`${H}.campaign().run.bag`);
  c.ok((bag[ID['Oran Berry']] | 0) > 0, 'browser: Pidgeotto\'s Oran Berry is in the bag', J(bag));
  // the BAG by its chip (a tap on the picture), the Oran Berry, member 1
  await page.eval(`${H}.press('r')`);
  c.eq(await page.eval(`${H}.campaign().scene`), 'bag', 'browser: R on the world map opens the bag');
  await page.eval(`${H}.tick(1)`); await shot('i04_bag');
  const at = bagList(bag, K).findIndex((r) => r.id === ID['Oran Berry']);
  for (let i = 0; i < at; i++) await key('down');
  await key('a'); await page.eval(`${H}.tick(1)`); await shot('i05_bag_member');
  await key('a'); await page.eval(`${H}.tick(1)`); await shot('i06_equipped');
  c.eq(await page.eval(`${H}.campaign().run.roster[0].held`), ID['Oran Berry'], 'browser: member 1 holds the Oran Berry');
  await key('b');
  c.eq(await page.eval(`${H}.campaign().scene`), 'world', 'browser: B back to the world map');
  await sleep(400);
  const saved = await page.eval(`JSON.parse(localStorage.getItem('tactics.campaign.v1') || 'null')`);
  c.ok(saved && saved.v === SAVE_SCHEMA && saved.run.roster[0].held === ID['Oran Berry'], 'browser: the autosave (schema 3) holds the equipped item', J(saved && { v: saved.v, held: saved.run.roster[0].held }));
  await page.eval(`${H}.pause(false)`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=' + (gymSeed + 1));
  await page.eval(`${H}.pause(true)`);
  await key('a');
  c.eq([await page.eval(`${H}.campaign().scene`), await page.eval(`${H}.campaign().run.roster[0].held`)], ['world', ID['Oran Berry']], 'browser reload: CONTINUE, member 1 STILL holds the Oran Berry');
  await page.eval(`${H}.tick(1)`); await shot('i07_reloaded_hub');
  const errs = page.errors.concat(page.console.filter((m) => m.type === 'error').map((m) => 'console.error: ' + m.text));
  c.eq(errs, [], 'browser: no page errors');
}
if (process.env.TACTICS_BROWSER === '1' && gym) {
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
