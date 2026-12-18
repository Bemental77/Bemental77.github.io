// pokemonTactics/js/mart.js -- THE POKe MART, FROM THE ROMS (the MART track): what each town's clerks sell, buying and selling, and the shop's own
// screen logic (the ROM's BUY / SELL / QUIT flow). mart_screen.js draws it; campaign.js opens it from a town's node menu (`// [mart]`).
//
//   martNode(zoneId, nodeId)                         the town's ROM clerks (MART_ROM) or null: no POKe MART row
//   stockOf(ctx, zoneId, nodeId, progress)           -> [SoulGold item id] the clerks' lists, in clerk then list order, each id once
//                                                    ctx = { sg: SoulGold bytes, uv: Ultra Violet bytes | null, pack (loadFrlgPack's bridge for Kanto), kit (items.js) }
//                                                    progress = { cleared: run.cleared, clearedIds: [stage id, ...] (story order) }
//   buy(run, id, n, kit) / sell(run, id, n, kit)     -> { run, ok, why, bonus }    pure: a NEW run (money and bag), never the input changed
//   maxBuy(run, id, kit) / maxSell(run, id, kit)     how many the player can buy / sell now
//   sellable(kit, id)                                a bag item with a price that is not a key item
//   openMart(ctx...) / martPress(st, run, action, kit, text) / martView(st, run, kit, text)    the shop scene (see below)
//
// ROM FACTS USED (the decode report of 2026-12-16; every list is READ here from the ROM at run time, nothing ROM-derived is written in this file):
//   The clerk scripts' `pokemart` command (script opcode 0x86, then a u32 pointer to a u16 item list that ends in 0x0000). A NULL pointer is the
//   BADGE-TIERED list: SetShopItemsForSale (0x0823a670) counts the badge flags and reads the pointer table at 0xf35174 (9 u32 pointers, by badge count).
//   SoulGold's shared clerk (0x3a406e, Cherrygrove): `compare VAR 0x4050, 5; goto_if >= ...` -> `pokemart NULL` at 0x3a40c0, else `pokemart` at 0x3a4081
//   (the early list: Potion, Antidote). Violet's own clerk (0x3a3efa) goes straight to `pokemart NULL` at 0x3a3f02. The specialty clerks: Cherrygrove
//   0x3a41e6 (`pokemart` at 0x3a41f9, after the same VAR 0x4050 check), Violet 0x3a401a (`pokemart` at 0x3a4022).
//   Ultra Violet's clerks (FireRed layouts): Viridian `pokemart` at 0x16a289, Pewter 0x16a6f6, Cerulean 0x16acc6; their item ids are Ultra Violet's
//   and are mapped to SoulGold's by name (rom_frlg.js pack.bridge.itemIds: RULES.md "Zones", the item bridge); an item with no SoulGold namesake is dropped.
// SITE CHOICES (RULES.md "Money, Marts, items"): VAR 0x4050 >= 5 is read as "story stage 1 is cleared" (its meaning is INFERRED); a badge is a cleared
// gym-leader stage (MART_ROM badgeStages); the two clerks of a town are one shop (one list, each item once); a mart sells only what this game can use
// (usable(): a ball, a medicine or battle item with a ROM battle use, a field item this game plays (FIELD_USE), an item that works held on the grid) --
// a TM, a Mail or a Galarica item is left off the shelf. Prices are SoulGold's (its item record's first word) in every zone.
// Pure ES module: no DOM, no clock, no storage.

import { POCKET, USE } from './items.js';
import { bagAdd, bagTake, BAG_MAX, bagList } from './bag.js';
import { decodeText } from '../../pokemonarena/js/charset.js';
import { sellPrice, addMoney } from './money.js';

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const clone = (v) => JSON.parse(JSON.stringify(v));

export const OP_POKEMART = 0x86;
/** The field-use function pointers (SoulGold item record +8) this game plays from the BAG on the world map. */
export const FIELD_USE = Object.freeze({ MEDICINE: 0x081911c1, PP: 0x081912a1, RARE_CANDY: 0x081912d9, REPEL: 0x08191311, ESCAPE_ROPE: 0x081914cd });
export const BUY_MAX = 99;                               // the ROM shop's quantity window counts to 99
/** Each zone's towns with a POKe MART: the zone ROM ('sg' / 'uv'), its badge stages (story stage ids of the gym leaders), and per node the clerks:
 *  { at: the `pokemart` command's file offset, early?: { at, until: stages cleared } (the list sold before that) , after?: stages cleared first },
 *  `room`: the mart's own map (group, num) in the zone ROM, drawn behind the shop's windows and playing its header's music (audio.js): the map whose
 *  object event runs that clerk's script ([martmusic] Pewter / Cerulean read 5.9 / 5.21, maps Ultra Violet does not have: their shop drew black). */
export const MART_ROM = Object.freeze({
  johto: Object.freeze({ rom: 'sg', badgeTable: 0xf35174, badges: 9,
    // (the full merge) every gym leader's stage now the story reaches them all (story beats falkner .. clair; azalea-gym-hall is Bugsy's trainers,
    // azalea-gym Bugsy): the TRAINER card's BADGES, the badge-tiered mart lists and the deploy limit (deploy_limit.js: 5 at Bugsy's Hive Badge) count them
    badgeStages: Object.freeze(['violet-gym', 'azalea-gym', 'goldenrod-gym', 'morty-gym', 'cianwood-gym', 'olivine-gym', 'mahogany-gym', 'blackthorn-gym']),
    greet: 0x31accc, bye: 0x31acea,
    nodes: Object.freeze({
      cherrygrove: Object.freeze({ room: [2, 1], clerks: Object.freeze([{ at: 0x3a40c0, early: { at: 0x3a4081, until: 1 } }, { at: 0x3a41f9, after: 1 }]) }),
      violet: Object.freeze({ room: [3, 1], clerks: Object.freeze([{ at: 0x3a3f02 }, { at: 0x3a4022 }]) }),
    }) }),
  'kanto-uv': Object.freeze({ rom: 'uv', badgeStages: Object.freeze(['pewter-brock', 'cerulean-misty', 'vermilion-surge', 'celadon-erika', 'fuchsia-koga', 'saffron-sabrina', 'cinnabar-blaine', 'viridian-giovanni']),   // (the full merge) all eight leaders
    greet: 0x1a6211, bye: 0x1a5190,
    nodes: Object.freeze({
      viridian: Object.freeze({ room: [5, 3], clerks: Object.freeze([{ at: 0x16a289 }]) }),
      pewter: Object.freeze({ room: [6, 3], clerks: Object.freeze([{ at: 0x16a6f6 }]) }),
      cerulean: Object.freeze({ room: [7, 7], clerks: Object.freeze([{ at: 0x16acc6 }]) }),
    }) }),
});
/** SoulGold's shop strings (file offsets): the BUY / SELL / QUIT menu, the prompts, the money box. {FD}{02} / {03} / {04} are the values filled in. */
export const SHOP_TEXT = Object.freeze({ buy: 0xf445a4, sell: 0xf4459c, quit: 0xf44594, money: 0xf441d4, inBag: 0xf44554, howMany: 0xf444f4,
  thatllBe: 0xf4443c, thanks: 0xf443e4, noMoney: 0xf4436c, noRoom: 0xf44328, premier: 0xf44294, premierN: 0xf4426c, anythingElse: 0xf442e0,
  sellHowMany: 0xf44224, canPay: 0xf44200, turnedOver: 0xf441d8, cantBuy: 0xf4424c, quitShop: 0xf44544 });

/** The other ROM lines the money / field-item track shows (SoulGold file offsets): "It won't have any effect.", "{mon}'s HP was restored by {n}
 *  point(s).", "{mon} was elevated to Lv. {n}.", "{PLAYER} used the {item}.", "{item}'s effect wore off...", "You got ${n} for winning!" (a battle
 *  buffer, FD 00), "You got away safely!". */
export const FIELD_TEXT = Object.freeze({ noEffect: 0xf44198, hpRestored: 0xf43c14, elevated: 0xf43af8, usedThe: 0x34b348, repelOff: 0x34b2ef, prize: 0x443640, gotAway: 0x43c564 });
export function martNode(zoneId, nodeId) { const z = MART_ROM[zoneId]; return z && z.nodes[nodeId] ? z.nodes[nodeId] : null; }

/** The argument bytes of each FC control code (Generation III's EXT_CTRL_CODE_*: colour 1, highlight 1, shadow 1, all three 3, palette 1, font 1,
 *  pause 1, play BGM 2, escape 1, shift right 1, shift down 1, play SE 2, clear 1, skip 1, clear to 1, letter spacing 1; the rest none). */
const FC_ARGS = Object.freeze({ 0x01: 1, 0x02: 1, 0x03: 1, 0x04: 3, 0x05: 1, 0x06: 1, 0x08: 1, 0x0b: 2, 0x0c: 1, 0x0d: 1, 0x0e: 1, 0x10: 2, 0x11: 1, 0x12: 1, 0x13: 1, 0x14: 1 });
/** A ROM string at file offset `at` with its {FD} buffers filled: FD 02 -> vals[0], 03 -> vals[1], 04 -> vals[2], any code in `codes` (e.g. { 1: the
 *  player's name, 0: a battle buffer }) -> codes[code]; FB a new page ('\\p'), FE a new line; FC, its code and the code's argument bytes left out (a pause, a colour, a sound). */
export function romFill(rom, at, vals = [], codes = {}) {
  if (!rom || !(at >= 0) || at >= rom.length) return '';
  let out = '', seg = [];
  const flush = () => { if (seg.length) { out += decodeText(Uint8Array.from([...seg, 0xff])); seg = []; } };
  for (let o = at; o < rom.length && o - at < 400; o++) {
    const b = rom[o];
    if (b === 0xff) break;
    if (b === 0xfd) { flush(); const c = rom[++o], k = c - 2; out += c in codes ? String(codes[c]) : k >= 0 && k < vals.length ? String(vals[k]) : ''; continue; }
    if (b === 0xfc) { flush(); const c = rom[++o]; o += FC_ARGS[c] | 0; continue; }
    if (b === 0xfb) { flush(); out += '\\p'; continue; }
    if (b === 0xfe) { flush(); out += '\n'; continue; }
    seg.push(b);
  }
  flush();
  return out;
}
/** The u16 item list a `pokemart` command at `at` points to ([] for a NULL pointer), or null when there is no pokemart command there. */
export function pokemartList(rom, at) {
  if (!rom || !(at >= 0) || at + 5 > rom.length || rom[at] !== OP_POKEMART) return null;
  const p = u32(rom, at + 1);
  if (p === 0) return [];
  if (p < 0x08000000 || p - 0x08000000 >= rom.length) return null;
  const out = [];
  for (let o = p - 0x08000000, k = 0; k < 64 && o + 1 < rom.length; o += 2, k++) { const v = u16(rom, o); if (!v) break; out.push(v); }
  return out;
}
/** The badge-tiered list for `badges` badges (SoulGold's pointer table, clamped to its last entry). */
export function badgeList(rom, table, badges, n = 9) {
  const k = Math.max(0, Math.min(n - 1, badges | 0));
  const p = u32(rom, table + 4 * k);
  if (p < 0x08000000 || p - 0x08000000 >= rom.length) return [];
  const out = [];
  for (let o = p - 0x08000000, i = 0; i < 64; o += 2, i++) { const v = u16(rom, o); if (!v) break; out.push(v); }
  return out;
}
/** Can this game use the item (site choice: what a mart puts on the shelf, what the BAG can use)? */
export function usable(inf) {
  if (!inf || !(inf.price > 0) || inf.pocket === POCKET.TMS || inf.pocket === POCKET.KEY) return false;
  if (inf.pocket === POCKET.BALLS) return inf.battleUsage === USE.THROW_BALL;
  if (inf.battleUsage > 0) return true;
  if (Object.values(FIELD_USE).includes(inf.fieldUse) && (inf.effect || inf.fieldUse === FIELD_USE.REPEL || inf.fieldUse === FIELD_USE.ESCAPE_ROPE)) return true;
  return !!inf.hold;
}
/** How many badges a run has: its cleared gym-leader stages. */
export function badgesOf(zoneId, progress) {
  const z = MART_ROM[zoneId];
  if (!z || !progress) return 0;
  const ids = progress.clearedIds || [];
  return z.badgeStages.filter((s) => ids.includes(s)).length;
}
/** (card) Which of the zone's eight badges a run has, in the ROM's badge order (its leaders' stages, MART_ROM badgeStages). */
export function badgeFlags(zoneId, progress) {
  const z = MART_ROM[zoneId];
  if (!z) return [];
  const ids = (progress && progress.clearedIds) || [];
  return z.badgeStages.map((s) => ids.includes(s));
}
/** The items a town's mart sells now (SoulGold ids, each once, in clerk order, only what usable() allows). */
export function stockOf(ctx, zoneId, nodeId, progress) {
  const z = MART_ROM[zoneId], node = martNode(zoneId, nodeId);
  if (!z || !node) return [];
  const rom = z.rom === 'uv' ? ctx.uv : ctx.sg;
  if (!rom) return [];
  const cleared = (progress && progress.cleared) | 0, out = [];
  const add = (sgId) => { if (sgId > 0 && !out.includes(sgId) && usable(ctx.kit.info(sgId))) out.push(sgId); };
  for (const c of node.clerks) {
    if (c.after && cleared < c.after) continue;
    let list = c.early && cleared < c.early.until ? pokemartList(rom, c.early.at) : pokemartList(rom, c.at);
    if (list === null) continue;
    if (!list.length && z.badgeTable) list = badgeList(rom, z.badgeTable, badgesOf(zoneId, progress), z.badges);
    for (const id of list) add(z.rom === 'uv' ? ((ctx.pack && ctx.pack.bridge && ctx.pack.bridge.itemIds[id]) || 0) : id);
  }
  return out;
}

/* ---------------------------------------------------------------------------------------------- buying and selling (pure) */
export const sellable = (kit, id) => { const inf = kit.info(id); return !!inf && inf.price > 0 && inf.pocket !== POCKET.KEY; };
export function maxBuy(run, id, kit) {
  const inf = kit.info(id);
  if (!inf || !(inf.price > 0)) return 0;
  const have = ((run.bag || {})[id] | 0);
  return Math.max(0, Math.min(BUY_MAX, Math.floor((run.money | 0) / inf.price), BAG_MAX - have));
}
export function maxSell(run, id, kit) { return sellable(kit, id) ? Math.min(BUY_MAX, (run.bag || {})[id] | 0) : 0; }
/** The Premier Ball a purchase of 10 or more Poke Balls adds (Generation III's rule; this ROM has the line, 0xf44294; the rule itself was NOT traced
 *  in this ROM's shop code): the item whose ball id is 5 for 10+ of the item whose ball id is 1. -> the bonus item id or 0. */
export function premierFor(kit, id, n) {
  const inf = kit.info(id);
  if (!inf || inf.ball !== 1 || n < 10) return 0;
  for (let k = 1; k < 64; k++) { const b = kit.info(k); if (b && b.ball === 5) return k; }
  return 0;
}
export function buy(run, id, n, kit) {
  const inf = kit.info(id);
  if (!inf || !(n > 0) || !(inf.price > 0)) return { run, ok: false, why: 'bad', bonus: 0 };
  const cost = inf.price * n;
  if (cost > (run.money | 0)) return { run, ok: false, why: 'money', bonus: 0 };
  if (((run.bag || {})[id] | 0) + n > BAG_MAX) return { run, ok: false, why: 'room', bonus: 0 };
  const r = clone(run);
  r.money = addMoney(r.money, -cost);
  r.bag = bagAdd(r.bag, id, n);
  const bonus = premierFor(kit, id, n);
  if (bonus && ((r.bag[bonus] | 0) < BAG_MAX)) r.bag = bagAdd(r.bag, bonus, 1);
  return { run: r, ok: true, why: null, bonus: bonus && ((run.bag || {})[bonus] | 0) < BAG_MAX ? bonus : 0 };
}
export function sell(run, id, n, kit) {
  if (!sellable(kit, id) || !(n > 0)) return { run, ok: false, why: 'cant', bonus: 0 };
  const b = bagTake(run.bag, id, n);
  if (!b) return { run, ok: false, why: 'count', bonus: 0 };
  const r = clone(run);
  r.bag = b;
  r.money = addMoney(r.money, sellPrice(kit.info(id).price) * n);
  return { run: r, ok: true, why: null, bonus: 0 };
}

/* ---------------------------------------------------------------------------------------------- the shop scene (the ROM's flow) */
// st = { mode: 'menu' | 'buy' | 'sell' | 'qty' | 'confirm' | 'msg', cur, top, menu, list: [ids], pick, n, side: 'buy' | 'sell', msg: { pages, i, then } }
export const MGEOM = Object.freeze({
  list: Object.freeze({ x: 116, y: 8, w: 114, pitch: 16, rows: 9 }),
  menu: Object.freeze({ x: 8, y: 32, w: 64, pitch: 16 }),
  money: Object.freeze({ x: 8, y: 8, w: 92, h: 14 }),
  icon: Object.freeze({ x: 6, y: 72 }),
  desc: Object.freeze({ x: 4, y: 102, w: 104 }),
  inBag: Object.freeze({ x: 36, y: 76, w: 72 }),
  qty: Object.freeze({ x: 146, y: 84, w: 84, h: 14 }),
  yesNo: Object.freeze({ x: 180, y: 86, w: 44, pitch: 16 }),
});
/** A new shop scene: `stock` the items for sale, `greet` the clerk's welcome (ROM text). */
export function openMart(stock, greet) {
  return { mode: 'msg', cur: 0, top: 0, menu: 0, list: stock.slice(), stock: stock.slice(), pick: 0, n: 1, side: 'buy', yes: 0, msg: msgOf(greet, 'menu') };
}
/** A ROM line as the shop shows it: one page per {FB} (the ROM's own page breaks), read on with A. */
const msgOf = (text, then) => ({ pages: String(text || '').split('\\p').map((x) => x.trim()).filter(Boolean), i: 0, then });
const sellList = (run, kit) => bagList(run.bag || {}, kit).filter((r) => sellable(kit, r.id)).map((r) => r.id);
/** One input on the shop. text(key, vals) -> a ROM shop line (SHOP_TEXT via romFill). -> { st, run, fx, close } (close: leave the mart). */
export function martPress(st0, run0, action, kit, text) {
  const st = clone(st0), fx = [];
  let run = run0, close = false;
  const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0, lr = action === 'left' ? -1 : action === 'right' ? 1 : 0;
  const A = action === 'a' || action === 'start', B = action === 'b';
  const say = (t, then) => { st.mode = 'msg'; st.msg = msgOf(t, then); };
  const L = MGEOM.list;
  const listN = () => st.list.length + 1;                                    // the last row is QUIT (CANCEL)
  const scroll = () => { if (st.cur < st.top) st.top = st.cur; if (st.cur >= st.top + L.rows) st.top = st.cur - L.rows + 1; };
  switch (st.mode) {
    case 'msg':
      if ((A || B) && st.msg.i + 1 < st.msg.pages.length) { st.msg.i++; break; }
      if (A || B) { const then = st.msg.then; st.msg = null; st.mode = then; if (then === 'close') close = true; if (then === 'list') { st.list = st.side === 'buy' ? st.stock.slice() : sellList(run, kit); st.cur = Math.min(st.cur, st.list.length); scroll(); } }
      break;
    case 'menu':
      if (ud) st.menu = (st.menu + 3 + ud) % 3;
      else if (B || (A && st.menu === 2)) { say(text('bye'), 'close'); fx.push({ type: 'martBye' }); }
      else if (A) { st.side = st.menu === 0 ? 'buy' : 'sell'; st.list = st.side === 'buy' ? st.stock.slice() : sellList(run, kit); st.cur = 0; st.top = 0; st.mode = 'list'; }
      break;
    case 'list':
      if (ud) { st.cur = Math.max(0, Math.min(listN() - 1, st.cur + ud)); scroll(); }
      else if (B || (A && st.cur === st.list.length)) { st.mode = 'menu'; say(text('anythingElse'), 'menu'); }
      else if (A) {
        const id = st.list[st.cur], name = kit.info(id).name;
        st.pick = id; st.n = 1;
        if (st.side === 'buy') {
          if (maxBuy(run, id, kit) < 1) say(((run.bag || {})[id] | 0) >= BAG_MAX ? text('noRoom') : text('noMoney'), 'list');
          else { st.mode = 'qty'; st.prompt = text('howMany', [name]); }
        } else { st.mode = 'qty'; st.prompt = text('sellHowMany', [name]); }
      }
      break;
    case 'qty': {
      const max = st.side === 'buy' ? maxBuy(run, st.pick, kit) : maxSell(run, st.pick, kit);
      if (ud || lr) { const d = ud ? -ud : lr * 10; st.n = ((st.n - 1 + d) % max + max) % max + 1; if (lr) st.n = Math.max(1, Math.min(max, st.n)); }
      else if (B) st.mode = 'list';
      else if (A) {
        const inf = kit.info(st.pick), total = st.side === 'buy' ? inf.price * st.n : sellPrice(inf.price) * st.n;
        st.yes = 0; st.mode = 'confirm';
        st.prompt = st.side === 'buy' ? text('thatllBe', [inf.name, total]) : text('canPay', [total]);
      }
      break;
    }
    case 'confirm':
      if (ud) st.yes = 1 - st.yes;
      else if (B || (A && st.yes === 1)) st.mode = 'list';
      else if (A) {
        const r = st.side === 'buy' ? buy(run, st.pick, st.n, kit) : sell(run, st.pick, st.n, kit);
        if (!r.ok) { say(r.why === 'room' ? text('noRoom') : text('noMoney'), 'list'); break; }
        run = r.run;
        const inf = kit.info(st.pick);
        fx.push({ type: st.side === 'buy' ? 'martBuy' : 'martSell', item: st.pick, n: st.n, money: run.money, bonus: r.bonus || 0 });
        if (st.side === 'buy') say(text('thanks') + (r.bonus ? '\\p' + text('premier') : ''), 'list');
        else say(text('turnedOver', [sellPrice(inf.price) * st.n, inf.name]), 'list');   // the ROM line fills {FD 03} with the item and {FD 02} with the money ('Turned over the {3} and received ${2}.')
      }
      break;
    default: break;
  }
  return { st, run, fx, close };
}
/** What mart_screen.js draws. */
export function martView(st, run, kit, text) {
  const L = MGEOM.list, v = { mode: st.mode, side: st.side, money: text('money', [run.money | 0]) };
  const priceOf = (id) => (st.side === 'buy' ? kit.info(id).price : sellPrice(kit.info(id).price));
  if (st.mode === 'menu' || (st.mode === 'msg' && st.msg && st.msg.then === 'menu')) v.menu = { ...MGEOM.menu, rows: [text('buy'), text('sell'), text('quit')], cursor: st.mode === 'menu' ? st.menu : -1 };
  if (st.mode !== 'menu' && st.list && !(st.mode === 'msg' && (st.msg.then === 'menu' || st.msg.then === 'close'))) {
    const rows = st.list.map((id) => ({ id, name: kit.info(id).name, price: text('money', [priceOf(id)]), count: st.side === 'sell' ? (run.bag || {})[id] | 0 : 0 }));
    rows.push({ id: 0, name: text('quit'), price: '' });
    v.list = { ...L, top: st.top, cursor: st.mode === 'list' ? st.cur : st.list.indexOf(st.pick), rows: rows.slice(st.top, st.top + L.rows), more: st.top + L.rows < rows.length, less: st.top > 0 };
    const id = st.mode === 'list' ? st.list[st.cur] : st.pick;
    if (id) { const inf = kit.info(id); v.item = { id, desc: inf.desc || '', inBag: text('inBag', [(run.bag || {})[id] | 0]) }; }
    else v.item = { id: 0, desc: text('quitShop'), inBag: '' };
  }
  if (st.mode === 'qty') { const inf = kit.info(st.pick); v.qty = { ...MGEOM.qty, n: st.n, total: text('money', [(st.side === 'buy' ? inf.price : sellPrice(inf.price)) * st.n]) }; }
  if (st.mode === 'confirm') v.yesNo = { ...MGEOM.yesNo, cursor: st.yes };
  if (st.mode === 'msg') v.msg = st.msg.pages[st.msg.i] || ''; else if (st.mode === 'confirm' || st.mode === 'qty') v.msg = st.prompt || null;
  return v;
}
