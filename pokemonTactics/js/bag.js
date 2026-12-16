// pokemonTactics/js/bag.js -- THE CAMPAIGN'S BAG AND THE ROSTER'S HELD ITEMS (Fire Emblem's convoy + preparations, Final Fantasy Tactics' equip).
//
//   bag = { [itemId]: count }                       counts 1..999; an item at 0 is removed
//   bagAdd(bag, id, n) / bagTake(bag, id, n)        -> a NEW bag (bagTake: null when the bag holds fewer than n)
//   bagList(bag, kit)                               -> [{ id, count, pocket }] in the ROM's pocket order (items.js POCKET_ORDER), then by id
//   equip(run, k, id, kit) -> { run, ok, why }      item `id` from the bag onto roster member k (one held item each: what it held goes back to the bag)
//   unequip(run, k) -> { run, ok, why }             member k's held item back into the bag
//   bagTotal(bag)                                   how many items in all
// A member's held item is `member.held` (0 = none). Every function returns new objects and never changes its input. Pure ES module.

import { POCKET_ORDER } from './items.js';

export const BAG_MAX = 999;
const clone = (v) => JSON.parse(JSON.stringify(v));
const okId = (id) => Number.isInteger(id) && id > 0 && id < 65536;

export function bagAdd(bag, id, n = 1) {
  const b = { ...(bag || {}) };
  if (!okId(id) || !(n > 0)) return b;
  b[id] = Math.min(BAG_MAX, (b[id] | 0) + (n | 0));
  return b;
}
export function bagTake(bag, id, n = 1) {
  const b = { ...(bag || {}) };
  if (!okId(id) || (b[id] | 0) < n) return null;
  b[id] = (b[id] | 0) - n;
  if (b[id] <= 0) delete b[id];
  return b;
}
export function bagTotal(bag) { return Object.values(bag || {}).reduce((a, n) => a + (n | 0), 0); }
export function bagList(bag, kit) {
  const out = [];
  for (const [k, n] of Object.entries(bag || {})) {
    const id = Number(k), inf = kit.info(id);
    if (!inf || !(n > 0)) continue;
    out.push({ id, count: n | 0, pocket: inf.pocket });
  }
  const rank = (p) => { const i = POCKET_ORDER.indexOf(p); return i < 0 ? 99 : i; };
  return out.sort((a, b) => rank(a.pocket) - rank(b.pocket) || a.id - b.id);
}

export function equip(run, k, id, kit) {
  const r = clone(run);
  const m = r.roster[k];
  if (!m) return { run, ok: false, why: 'no-member' };
  const inf = kit.info(id);
  if (!inf || !inf.hold) return { run, ok: false, why: 'no-effect' };
  const b = bagTake(r.bag, id, 1);
  if (!b) return { run, ok: false, why: 'not-in-bag' };
  r.bag = (m.held | 0) ? bagAdd(b, m.held, 1) : b;
  m.held = id;
  return { run: r, ok: true, why: null };
}
export function unequip(run, k) {
  const r = clone(run);
  const m = r.roster[k];
  if (!m) return { run, ok: false, why: 'no-member' };
  if (!(m.held | 0)) return { run, ok: false, why: 'nothing-held' };
  r.bag = bagAdd(r.bag, m.held, 1);
  m.held = 0;
  return { run: r, ok: true, why: null };
}
