// pokemonTactics/js/account.js -- THE POKEMON ARENA ACCOUNT, READ AND WRITTEN THE ARENA'S OWN WAY (pokemonarena/js/store.js + trainer_store.js, unchanged).
//
//   const acct = await openAccount({ store, storage });   // store: an opened ArenaStore (store.js openStore); storage: localStorage (the Arena's arena.avatar copy)
//   acct.row()          the active trainer (trainer_store.js listTrainers row) or null (none made yet, or the store cannot be read)
//   await acct.refresh()                      read again (another tab saved: store.on('external'))
//   await acct.save(patch)                    patch = trainer.js patchOf(draft): the active trainer's name + card (updateTrainer: a compare-and-swap that
//                                             reads again when another tab saved first), or a NEW trainer made active when there is none (createTrainer)
//                                             -> trainer_store.js result ({ ok, code?, message? }); a look that saved is copied to arena.avatar (saveLook),
//                                             as the Arena's trainer_ctl.js does, so the Arena's Trainer Center draws the same person
//   acct.status         { notSaved, readOnly } of the store (the browser keeps nothing / a newer build's database)
//   acct.onChange(fn)   fn() after another tab changed a profile or switched the active trainer
//
// SAFETY: the profile is only ever touched through trainer_store.js (which changes trainerName, avatar and card and nothing else, and refuses a profile
// of a newer schema: 'read-only'), so its teams, box, battle record, Tower record and unknown keys are never rewritten by Tactics. Tactics' own numbers
// (battles won) stay in localStorage (trainer.js STATS_KEY), out of the profile and its undo ring.

import { listTrainers, createTrainer, updateTrainer } from '../../pokemonarena/js/trainer_store.js';
import { saveLook } from '../../pokemonarena/js/center_look.js';

export async function openAccount({ store, storage = null }) {
  let row = null;
  const fns = [];
  async function refresh() {
    let rows = [];
    try { rows = await listTrainers(store); } catch (_e) { rows = []; }
    row = rows.find((r) => r.active) || null;
    return row;
  }
  await refresh();
  try { store.on('external', (m) => { if (m && (m.t === 'saved' || m.t === 'meta')) refresh().then(() => { for (const f of fns) { try { f(); } catch (_e) { /* a listener */ } } }); }); } catch (_e) { /* no channel */ }
  async function save(patch) {
    if (status().readOnly) return { ok: false, code: 'read-only', message: 'This trainer was saved by a newer version of the app.' };
    const r = row ? await updateTrainer(store, row.id, { name: patch.name, card: patch.card }) : await createTrainer(store, { name: patch.name, card: { made: true, ...patch.card } });
    if (r.ok) { await refresh(); if (patch.card && patch.card.look) saveLook(storage, patch.card.look); }
    return r;
  }
  function status() { const s = (store && store.status) || {}; return { notSaved: !!s.notSaved, readOnly: !!s.readOnly || !!(row && row.readOnly) }; }
  return { row: () => row, refresh, save, get status() { return status(); }, onChange: (fn) => fns.push(fn) };
}
