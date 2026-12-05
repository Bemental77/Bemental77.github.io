// pokemonarena/js/trophies_ctl.js -- THE TROPHY CASE's side effects (trophies_hub.js is the pure half): reading the active trainer's profile, and saving which trophy its card shows.
//
// createCtl(env) (pokemonarena/INAPP.md "The app interface": env.app is this app's model, env.run carries out effects, env.refreshData re-reads the store for every screen).
//
// WHAT IT HANDS THE MODEL (on every enter / 'opened' / 'data'): setData(readTrophies(store)): the ACTIVE trainer (the store's active profile, else the only one: the card's rule,
// hub_model.js activeOf), the FACTS trophies.js reads from its profile (trophyFacts: the card, the battle record, the Tower record and its achievements) and its stored choice
// (card.trophy). Nothing is stored about which trophies are earned: they are derived from the profile every time (trophies.js header).
//
// EFFECTS IT CARRIES OUT (app 'trophies'):
//   'opened', 'data'   read the trainer again. Only the NEWEST read is handed over: one asked for earlier that answers later (before a SWITCH, before the case was opened again) is dropped
//   'show'             put a trophy on the card, or take it off (trophy null): only for the ACTIVE trainer (the one readTrophies reads; a 'show' for any other -- the case still held
//                      another trainer's data -- writes nothing: why 'switched', and the case is handed the active one), and the profile is read again and the trophy must be EARNED
//                      on it (else nothing is written: why 'unearned'), then trainer_store.js updateTrainer(id, { card: { trophy } }) (the card patch: nothing else of the profile
//                      changes), then the trainer is read again, env.refreshData() (the TRAINER CARD and every screen see it), and the model's saved() -- EXACTLY ONCE, whatever throws on the way.

import { trophyFacts, isEarned, storedTrophy, trophyById } from './trophies.js';
import { listTrainers, updateTrainer } from './trainer_store.js';

/** trainer_store.js's refusal codes -> the model's words (trophies_hub.js WORDS.failed). */
export const WHY = Object.freeze({ 'read-only': 'readonly', 'not-saved': 'notsaved', conflict: 'conflict', card: 'invalid', name: 'invalid', avatar: 'invalid', 'not-found': 'failed', unreadable: 'failed', store: 'failed' });
export const whyOf = (code) => WHY[code] || 'failed';

/** The trainer the case is for, of a trainer_store.js listTrainers list: the store's ACTIVE profile, else the only one (the card's rule, hub_model.js activeOf); null when neither. */
export const activeOf = (list) => (Array.isArray(list) ? list.find((t) => t && t.active) || (list.length === 1 ? list[0] : null) : null);

/** The active trainer's trophies as the model takes them (trophies_hub.js setData). Never throws. */
export async function readTrophies(store) {
  if (!store) return { state: 'unavailable' };
  let list;
  try { list = await listTrainers(store); } catch (_e) { return { state: 'unavailable' }; }
  const act = activeOf(list);
  if (!act) return { state: 'none' };
  let r = null;
  try { r = await store.loadProfile(act.id); } catch (_e) { r = null; }
  if (!r || !r.ok) return { state: 'none' };
  return { state: 'ready', profileId: act.id, name: act.name, readOnly: !!r.readOnly, facts: trophyFacts(r.profile), stored: storedTrophy(r.profile.card) };
}

/** Put `trophy` (an id, or null to take it off) on the card of trainer `id`, if `id` is the ACTIVE trainer and the trophy is earned there. -> { ok: true, trophy, notSaved } | { ok: false, why }.
 *  Never throws. */
export async function showTrophy(store, id, trophy) {
  if (!store) return { ok: false, why: 'nostore' };
  if (typeof id !== 'string' || !id) return { ok: false, why: 'failed' };
  if (trophy !== null && !trophyById(trophy)) return { ok: false, why: 'invalid' };
  try {
    const act = activeOf(await listTrainers(store));          // (listTrainers never throws: a store it cannot read lists nobody)
    if (!act) return { ok: false, why: 'failed' };
    if (act.id !== id) return { ok: false, why: 'switched' };          // the case asked for a trainer that is not the active one (it still held the last one's data): nothing is written
    if (trophy !== null) {
      const l = await store.loadProfile(id);
      if (!l || !l.ok) return { ok: false, why: 'failed' };
      if (l.readOnly) return { ok: false, why: 'readonly' };
      if (!isEarned(l.profile, trophy)) return { ok: false, why: 'unearned' };
    }
    const r = await updateTrainer(store, id, { card: { trophy } });
    if (!r || !r.ok) return { ok: false, why: whyOf(r && r.code) };
    return { ok: true, trophy, notSaved: !!r.notSaved };
  } catch (_e) { return { ok: false, why: 'failed' }; }
}

export function createCtl(env) {
  const app = env.app;
  const storeNow = async () => { try { return env.store() || (typeof env.whenStore === 'function' ? await env.whenStore() : null); } catch (_e) { return null; } };
  let reads = 0;          // (the newest read asked for: an older one that answers after it is not handed over)
  async function refresh() {
    const mine = ++reads;
    const d = await readTrophies(await storeNow());
    if (mine !== reads) return;
    try { app.setData(d); env.redraw(); } catch (e) { console.warn('[trophies] could not hand the trophies over:', e); }
  }
  async function show(eff) {
    let res = { ok: false, why: 'failed' };
    try {
      res = await showTrophy(await storeNow(), eff.profileId, eff.trophy === undefined ? null : eff.trophy);
      if (res.ok) { await refresh(); try { await env.refreshData(); } catch (_e) { /* the next refresh shows it */ } }
      else if (res.why === 'switched') await refresh();          // (the case is handed the trainer that IS active)
    } catch (e) { console.warn('[trophies] a save threw:', e); }
    try { env.run(app.saved(res)); } catch (e) { console.warn('[trophies] saved() threw:', e); }
    try { env.redraw(); } catch (_e) { /* the next frame draws it */ }
  }
  refresh();
  return {
    enter() { refresh(); },
    effect(eff) {
      switch (eff && eff.type) {
        case 'opened': case 'data': return refresh();
        case 'show': return show(eff);
        default: return undefined;
      }
    },
    leave() {},
    dispose() {},
    /** (tests) read the trainer again. */
    refresh,
  };
}
