// pokemonarena/js/trainer_ctl.js -- THE TRAINER app's side effects: what the ROM gives the pickers, the store's trainers, saving, LATER, SWITCH TRAINER (trainer_hub.js is the pure half).
//
// createCtl(env) (pokemonarena/INAPP.md "The app interface": env.app is this app's model, env.run carries out effects, env.refreshData re-reads the store for every screen).
//
// WHAT IT HANDS THE MODEL (when it is made, and again on every enter / 'opened'): setChoices (the ROM's looks: world.ow.avatars; the battle figures: trainer_figures.js frontChoices /
// backChoices, always read, never a list of its own; the 52 trainer heads; the pack's legal species and their names; profile schema 7: each look's palettes and hair (look_paint.js), the hair
// colours, and the battle backgrounds: battle_ui.js envBackground 0..ENV_COUNT-1, each picture once, as the ROM draws them, with bgSame: which left-out record draws like which), setSeed (env.freshSeed(): a new trainer's default look), setMascot
// (hub_data.js pickMascot of today: the default partner), setStoredLook (center_look.js loadLook: this browser's look, the default look when there is one), setTrainers (trainer_store.js
// listTrainers: every trainer with its name, portrait and card; and the ACTIVE one's shown trophy, activeTrophy below: INAPP.md TROPHIES).
//
// EFFECTS IT CARRIES OUT (app 'trainer'):
//   'opened'   hand the model what it needs (above)
//   'later'    sessionStorage 'arena.welcome' = 'later': the first-visit opening is not asked again in this tab
//   'save'     the new-trainer screens' YES: trainer_store.js createTrainer (a new trainer, made the active one) or updateTrainer (a profile from before schema 6, pre-filled); then the look
//              to localStorage 'arena.avatar' (center_look.js saveLook: the Trainer Center reads it), env.refreshData(), the success sound, and the model's saved() (its move back)
//   'update'   the editor's A: updateTrainer(id, patch); the look to 'arena.avatar' too when it is the active trainer's
//   'switch'   setActiveTrainer, then refreshData
// A refusal of the store is handed to the model as saved({ ok: false, why }) (or failed(why) for a switch): its words stay in the picture and the screen stays.
//
// Storage keys: sessionStorage 'arena.welcome' (written 'later'), localStorage 'arena.avatar' (center_look.js LOOK_KEY). Every use is inside a try.

import { centerWorld } from './center_world.js';
import { lookPaint } from './look_paint.js';
import { envBackground, ENV_COUNT } from './battle_ui.js';
import { frontChoices, backChoices } from './trainer_figures.js';
import { TRAINER_HEAD_COUNT } from './speciesgfx.js';
import { pickMascot } from './hub_data.js';
import { loadLook, saveLook } from './center_look.js';
import { createTrainer, updateTrainer, setActiveTrainer, listTrainers } from './trainer_store.js';
import { LATER } from './trainer_hub.js';
import { shownTrophy } from './trophies.js';

/** The trophy the ACTIVE trainer's card shows (INAPP.md TROPHIES: trophies.js shownTrophy, the stored choice only while it is earned), read from its profile; null for anything else. Never throws. */
export async function activeTrophy(store, list) {
  const act = list.find((t) => t.active) || (list.length === 1 ? list[0] : null);
  if (!act) return { id: null, trophy: null };
  try { const r = await store.loadProfile(act.id); return { id: act.id, trophy: r && r.ok ? shownTrophy(r.profile) : null }; } catch (_e) { return { id: act.id, trophy: null }; }
}

/** How a ROM class name is shown on a chip: the ROM font has no {PK}{MN} token here, so it is spelt; the sex signs and the accent become the font's own tokens. */
export function classLabel(cls) {
  return String(cls || '').replace(/\{PK\}\{MN\}/g, 'PKMN').replace(/♂/g, '{MALE}').replace(/♀/g, '{FEMALE}').replace(/é/g, '{E}').trim();
}
/** A species name as the partner picker lists it. */
export const speciesLabel = (name) => String(name || '').replace(/é/g, '{E}').replace(/♂/g, '{MALE}').replace(/♀/g, '{FEMALE}');

/** What the pickers pick from, decoded from the ROM and the pack. Never throws: what cannot be read is an empty list (the model then says it is loading / has nothing). */
export function choicesOf(rom, pack) {
  let looks = [], fronts = [], backs = [], species = [], paints = {}, hairs = {}, dyes = [];
  try { looks = centerWorld(rom).world.ow.avatars.slice(); } catch (_e) { looks = []; }
  try { const lp = lookPaint(centerWorld(rom).world); for (const g of looks) { paints[g] = lp.paints(g).slice(); const h = lp.hair(g); if (h) hairs[g] = h.word; } dyes = lp.dyes().map((d) => d.code); } catch (_e) { paints = {}; hairs = {}; dyes = []; }
  try { fronts = frontChoices(rom).map((c) => ({ pic: c.pic, cls: classLabel(c.cls) })); } catch (_e) { fronts = []; }
  try { backs = backChoices(rom).slice(); } catch (_e) { backs = []; }
  try { species = (pack && Array.isArray(pack.species) ? pack.species : []).map((s, id) => (s && s.legal && s.name ? { id, name: speciesLabel(s.name) } : null)).filter(Boolean); } catch (_e) { species = []; }
  return { looks, fronts, backs, heads: TRAINER_HEAD_COUNT, species, paints, hairs, dyes, bgs: bgChoices(rom), bgSame: bgCopies(rom) };
}
/** The battle backgrounds a player can choose: every environment record of the ROM (battle_ui.js envBackground 0..ENV_COUNT-1) whose picture is not the same as an earlier one's
 *  (two of the ROM's records draw the same picture as another). Never throws; kept per ROM. */
const bgMemo = new WeakMap();
function bgScan(rom) {
  if (rom && typeof rom === 'object' && bgMemo.has(rom)) return bgMemo.get(rom);
  const out = [], kept = [], copies = {};
  const same = (a, b) => { if (a.length !== b.length) return false; for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return false; return true; };
  for (let i = 0; i < ENV_COUNT; i++) {
    let px; try { px = envBackground(rom, i).rgba; } catch (_e) { continue; }
    const k = kept.findIndex((q) => same(q, px));
    if (k >= 0) { copies[i] = out[k]; continue; }          // (byte for byte: a picture already offered; kept[k] is out[k]'s picture)
    kept.push(px); out.push(i);
  }
  const r = { out, copies };
  if (rom && typeof rom === 'object') bgMemo.set(rom, r);
  return r;
}
export function bgChoices(rom) { return bgScan(rom).out.slice(); }
/** The records bgChoices leaves out because they draw the same picture as one it offers: { record: the offered record it draws like } (environment indexes only; this ROM: 11 -> 10,
 *  16 -> 12). A card that stores one (an imported profile) is shown on the one it draws like. Never throws. */
export function bgCopies(rom) { return Object.assign({}, bgScan(rom).copies); }

/** trainer_store.js's refusal codes -> the model's words (trainer_hub.js WORDS.failed). */
export const WHY = Object.freeze({ 'read-only': 'readonly', 'not-saved': 'notsaved', conflict: 'conflict', name: 'invalid', avatar: 'invalid', card: 'invalid', 'not-found': 'failed', unreadable: 'failed', store: 'failed' });
export const whyOf = (code) => WHY[code] || 'failed';

export function createCtl(env) {
  const app = env.app;
  let stamped = false;
  const storeNow = async () => { try { return env.store() || (typeof env.whenStore === 'function' ? await env.whenStore() : null); } catch (_e) { return null; } };
  function hand() {
    try {
      if (!stamped) {
        app.setChoices(choicesOf(env.rom, env.pack));
        app.setMascot(pickMascot(env.pack, Math.floor(Date.now() / 86400000)));
        stamped = true;
      }
      app.setSeed(env.freshSeed());
      app.setStoredLook(loadLook(env.storage));
    } catch (e) { console.warn('[trainer] could not read the ROM choices:', e); }
  }
  async function refreshTrainers() {
    const store = await storeNow();
    if (!store) { app.setTrainers(null); env.redraw(); return; }
    const list = await listTrainers(store);
    const act = list.find((t) => t.active), shown = await activeTrophy(store, list);
    app.setTrainers({ activeId: act ? act.id : null, list: list.map((t) => ({ id: t.id, name: t.name, readOnly: t.readOnly, avatar: t.avatar, card: t.card, trophy: t.id === shown.id ? shown.trophy : null })) });
    env.redraw();
  }
  async function afterWrite(look, ok) {
    if (look) { try { saveLook(env.storage, look); } catch (_e) { /* the Center falls back to the card's look */ } }
    await refreshTrainers();
    try { await env.refreshData(); } catch (_e) { /* the next refresh shows it */ }
    if (ok) env.sound.sfx('se_success');
  }
  // The model is told how a write went EXACTLY ONCE, whatever throws on the way (the store, the refresh, the sound, a redraw): a model left "saving" swallows every press,
  // B included, and the player is stuck on "Saving..." until a reload. A write that landed is reported ok even when what follows it throws.
  async function finishing(work) {
    let res = { ok: false, why: 'failed' };
    try { res = await work((r) => { res = r; }); } catch (e) { console.warn('[trainer] a save threw:', e); }
    try { env.run(app.saved(res)); } catch (e) { console.warn('[trainer] saved() threw:', e); }
    try { env.redraw(); } catch (_e) { /* the next frame draws it */ }
  }
  function save(eff) {
    return finishing(async (landed) => {
      const store = await storeNow();
      if (!store) return { ok: false, why: 'nostore' };
      const input = { name: eff.name, avatar: eff.avatar, card: eff.card };
      const r = eff.mode === 'update' && eff.profileId ? await updateTrainer(store, eff.profileId, input) : await createTrainer(store, input);
      if (!r || !r.ok) return { ok: false, why: whyOf(r && r.code), message: r && r.message };
      const ok = { ok: true, notSaved: !!r.notSaved };
      landed(ok);
      await afterWrite(eff.card && eff.card.look, true);
      return ok;
    });
  }
  function update(eff) {
    return finishing(async (landed) => {
      const store = await storeNow();
      if (!store) return { ok: false, why: 'nostore' };
      const r = await updateTrainer(store, eff.profileId, eff.patch || {});
      if (!r || !r.ok) return { ok: false, why: whyOf(r && r.code), message: r && r.message };
      const ok = { ok: true, notSaved: !!r.notSaved };
      landed(ok);
      let look = null;
      if (eff.patch && eff.patch.card && eff.patch.card.look) { const act = await store.getActiveId().catch(() => null); if (act === eff.profileId) look = eff.patch.card.look; }
      await afterWrite(look, true);
      return ok;
    });
  }
  async function switchTo(eff) {
    const store = await storeNow();
    const r = store ? await setActiveTrainer(store, eff.id) : { ok: false, code: 'store' };
    if (!r.ok) { app.failed(whyOf(r.code)); env.redraw(); return; }
    let look = null;
    try { const t = (await listTrainers(store)).find((x) => x.id === eff.id); look = t && t.card ? t.card.look : null; } catch (_e) { look = null; }
    await afterWrite(look, false);
    env.redraw();
  }
  hand();
  refreshTrainers();

  return {
    enter() { hand(); refreshTrainers(); env.redraw(); },
    effect(eff) {
      switch (eff && eff.type) {
        case 'opened': hand(); env.redraw(); return refreshTrainers();
        case 'data': return refreshTrainers();
        case 'later': try { if (env.session) env.session.setItem(LATER.key, LATER.value); } catch (_e) { /* storage refused: asked again next time */ } return undefined;
        case 'save': return save(eff);
        case 'update': return update(eff);
        case 'switch': return switchTo(eff);
        default: return undefined;
      }
    },
    leave() {},
    dispose() {},
    /** (tests) the trainers read again from the store. */
    refresh: refreshTrainers,
  };
}
