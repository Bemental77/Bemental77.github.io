// pokemonTactics/js/trainer.js -- THE PLAYER'S TRAINER, SHARED WITH THE POKEMON ARENA ACCOUNT: who the player is (the Arena profile's trainerName and
// trainer card: look, look colours, hair, front figure) and which choices the ROM offers for each of them.
//
//   const T = trainerOptions(rom, world)     // the ROM's choices: T.avatars (world.ow.avatars: the people a look can be), T.paints(gfx), T.hairOk(gfx),
//                                            // T.dyes (every hair colour code), T.fronts (trainer_figures.js frontChoices: every front figure a battle can show)
//   meOf(row, T, storedLook)                 // listTrainers row (trainer_store.js) -> the campaign's `me` (plain JSON) or null
//   draftOf(me, T)                           // the profile screen's editable copy
//   cycle(draft, key, dir, T)                // LOOK / COLOURS / HAIR / FIGURE one step left or right (the ROM's lists; colours / hair the look cannot take drop out)
//   patchOf(draft)                           // -> { name, card: { look, paint, hair, front } }: what trainer_store.js updateTrainer / createTrainer is given
//   statsOf(record, id) / bumpStats(record, id, won)   the Tactics-only record kept beside the profile (localStorage tactics.stats.v1), never inside it
//
// THE ARENA DECIDES WHAT IS VALID: looks are look codes (center_look.js), colours and hair go through look_paint.js resolve (a colour the look cannot take
// is dropped, as the Arena's own picker does), the front figure is one of frontChoices. Nothing here writes: account.js does, through trainer_store.js.
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module (browser + Node): no DOM, no clock, no storage.

import { cardOf } from '../../pokemonarena/js/trainer_card.js';
import { lookCode, lookId, lookFor } from '../../pokemonarena/js/center_look.js';
import { lookPaint } from '../../pokemonarena/js/look_paint.js';
import { frontChoices } from '../../pokemonarena/js/trainer_figures.js';
import { FRONT_DEFAULT_PIC } from '../../pokemonarena/js/trainer_hub.js';

export const NAME_MAX = 10;                              // profile.js PROFILE_LIMITS.trainerName (trainer_store.js nameIssue checks it again)
export const DRAFT_KEYS = Object.freeze(['look', 'paint', 'hair', 'front']);

export function trainerOptions(rom, world) {
  const LP = lookPaint(world);
  const avatars = world.ow.avatars.slice();
  const fronts = frontChoices(rom).map((c) => c.pic);
  const dyes = LP.dyes().map((d) => d.code);
  const defFront = fronts.includes(FRONT_DEFAULT_PIC) ? FRONT_DEFAULT_PIC : fronts.length ? fronts[0] : null;
  return {
    avatars, fronts, dyes, defFront, LP,
    paints: (gfx) => LP.paints(gfx),
    hairOk: (gfx) => !!LP.hair(gfx),
    resolve: (gfx, ap) => LP.resolve(gfx, ap || {}),
  };
}

/** A trainer (listTrainers row) -> the campaign's `me`: { id, name, gfx, look, paint, hair, front, readOnly } (plain JSON); null for no row. A look the
 *  card does not hold falls back to this browser's stored look, then to the first avatar (the Arena's rule, center_look.js lookFor). */
export function meOf(row, T, storedLook = null) {
  if (!row) return null;
  const card = row.card || cardOf({});
  const gfx = lookFor(card.look || storedLook, T.avatars);
  const ap = T.resolve(gfx, { paint: card.paint, hair: card.hair });
  const front = Number.isInteger(card.front) && T.fronts.includes(card.front) ? card.front : T.defFront;
  return { id: row.id, name: String(row.name || ''), gfx, look: lookCode(gfx), paint: ap.paint, hair: ap.hair, front, readOnly: !!row.readOnly };
}

export function draftOf(me, T) {
  if (me) return { name: me.name, gfx: me.gfx, paint: me.paint, hair: me.hair, front: me.front };
  return { name: '', gfx: T.avatars.length ? T.avatars[0] : null, paint: null, hair: null, front: T.defFront };
}

const step = (list, cur, dir) => { if (!list.length) return cur; const i = list.indexOf(cur); return list[((i < 0 ? 0 : i + dir) % list.length + list.length) % list.length]; };
/** The options of one row for the draft's look: [values] (null = as the ROM draws it). */
export function optionsOf(key, d, T) {
  if (key === 'look') return T.avatars;
  if (key === 'front') return T.fronts;
  if (key === 'paint') { const p = T.paints(d.gfx); return p.length > 1 ? [null, ...p.slice(1)] : [null]; }
  if (key === 'hair') return T.hairOk(d.gfx) ? [null, ...T.dyes] : [null];
  return [];
}
/** -> a new draft with `key` moved one step (dir -1 / +1); changing the look drops colours / hair the new look cannot take. */
export function cycle(d0, key, dir, T) {
  const d = { ...d0 };
  if (key === 'look') d.gfx = step(T.avatars, d.gfx, dir);
  else if (key === 'front') d.front = step(T.fronts, d.front, dir);
  else if (key === 'paint') d.paint = step(optionsOf('paint', d, T), d.paint, dir);
  else if (key === 'hair') d.hair = step(optionsOf('hair', d, T), d.hair, dir);
  const r = T.resolve(d.gfx, { paint: d.paint, hair: d.hair });
  d.paint = r.paint; d.hair = r.hair;
  return d;
}
/** Where the draft stands in a row's options: { i (1-based), n }. */
export function placeOf(key, d, T) {
  const list = optionsOf(key, d, T), v = key === 'look' ? d.gfx : d[key];
  return { i: Math.max(0, list.indexOf(v)) + 1, n: list.length };
}
export function patchOf(d) {
  return { name: d.name, card: { look: lookCode(d.gfx), paint: d.paint, hair: d.hair, front: d.front } };
}
export const gfxOfLook = (code) => lookId(code);

/* ---- the Tactics-only record (kept OUT of the Arena profile: every profile save goes into its 5-entry undo ring, store.js HISTORY_KEEP) ---- */
export const STATS_KEY = 'tactics.stats.v1';
const NOBODY = '_';
export function statsOf(record, id) {
  const r = record && record.v === 1 && record.by && record.by[id || NOBODY];
  return { won: r && Number.isInteger(r.won) ? r.won : 0, lost: r && Number.isInteger(r.lost) ? r.lost : 0 };
}
export function bumpStats(record, id, won) {
  const rec = record && record.v === 1 && record.by && typeof record.by === 'object' ? { v: 1, by: { ...record.by } } : { v: 1, by: {} };
  const k = id || NOBODY, s = statsOf(rec, k === NOBODY ? null : k);
  rec.by[k] = won ? { won: s.won + 1, lost: s.lost } : { won: s.won, lost: s.lost + 1 };
  return rec;
}
export function parseStats(raw) { try { const r = JSON.parse(raw || 'null'); return r && r.v === 1 && r.by && typeof r.by === 'object' ? r : { v: 1, by: {} }; } catch (_e) { return { v: 1, by: {} }; } }
