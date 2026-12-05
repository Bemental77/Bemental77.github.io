#!/usr/bin/env node
// tools/pokemonarena_trophies_test.mjs -- THE TROPHIES (pokemonarena/INAPP.md "TROPHIES"): trophies.js (the rules), trophies_art.js (the ROM item icons), the TROPHY CASE
// (trophies_hub.js / trophies_screen.js / trophies_ctl.js) and the TRAINER CARD's trophy slot (trainer_*.js), in Node. No browser.
//
//   R  THE RULES      every trophy on a crafted profile that earns it and one that does not; junk earns nothing; a fresh profile earns nothing; the record's RESET takes the record's
//                     trophies and keeps the Tower's and TRAINER CARD; the Tower achievements named exist in achievements.js; nothing in the engine imports a trophy module
//   A  THE ART        trophies_art.js's item table is tables.js LAYOUT.items; every trophy's ROM icon decodes (24x24, not empty, all different); its ROM item name and icon match
//                     pokemonarena/trophies.golden.json (FNV-1a HASHES ONLY); a record that holds no icon is refused, never guessed; the case draws nothing for an icon it cannot decode
//   K  THE CASE       the registry; opening it from the card's slot; keys (d-pad, A, B), taps, hovers, the wheel; saving; the words of every outcome; the empty states; the screen reader;
//                     K10: the press that opened the case (a double tap on the card's slot, A A) does not act on it (the arm delay, DIALOG_ARM_TICKS long: one tick short it still holds)
//                     K11: the same for the card's OTHER parts: a tap on NAME / LOOK / PORTRAIT / FIGURE / PARTNER, a STYLE row or a part of the new-trainer card opens a picker (trainer_hub.js
//                          tapOpened), and the second tap of a double tap (within TAP_SLOP of the first) takes nothing on it for DIALOG_ARM_TICKS (end to end: the stored look is not
//                          rewritten); a pointer aimed farther away acts at once
//   C  THE CARD       the trophy slot: in the focus walk, tapped, its words; the shown trophy on the card
//   S  SHOWING ONE    end to end against a memory store: the case's A -> trophies_ctl.js -> trainer_store.js -> the stored card.trophy -> the TRAINER CARD; taking it off; nothing else changes;
//                     S4: nothing is written to a trainer that is not the active one (the case re-reads on opening; the ctl refuses 'switched'; the newest read wins)
//   J  JUNK           in card.trophy: trainer_card.js refuses / repairs it, profile.js and the store open such a profile, the card and the case show nothing;
//                     J4: 'constructor', '__proto__' ... are not trophies (own lookups only; isEarned / shownTrophy never throw)
//   U  UNEARNED       a trophy not earned can never be shown: the case refuses it, the ctl refuses it, a stored one is not shown, and a RESET stops showing a record trophy
//   W  WORDS          every text of the case and of the card's slot fits its room in the ROM font
//   G  PICTURES       the screens draw without a fault and match trophies.golden.json (hashes only)
//
//   node tools/pokemonarena_trophies_test.mjs             the checks
//   node tools/pokemonarena_trophies_test.mjs --update    rewrite pokemonarena/trophies.golden.json from what the ROM gives now (hashes only, never pixels or names)
//   TROPHIES_SHOTS=<dir>                                  also write the screens as PNGs there (to LOOK at them)
// Pure ASCII. Writes nothing but the golden file (with --update) and the PNGs (with TROPHIES_SHOTS).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const SRC = path.join(root, 'pokemonarena', 'js');
const GOLDEN = path.join(root, 'pokemonarena', 'trophies.golden.json');
const ROM_PATH = process.env.ARENA_ROM || path.join(root, 'gba', 'gbaWasm', 'roms', 'Pokemon SoulGold (v1.1.1).gba');
const UPDATE = process.argv.includes('--update');
const SHOTS = process.env.TROPHIES_SHOTS || null;
const J = (x) => JSON.stringify(x);
const clone = (x) => JSON.parse(JSON.stringify(x));
const fnv = (u8) => { let h = 0x811c9dc5; for (let i = 0; i < u8.length; i++) h = Math.imul(h ^ u8[i], 0x01000193) >>> 0; return h.toString(16).padStart(8, '0'); };
const mod = (n) => import(pathToFileURL(path.join(SRC, n)).href);
const t0 = Date.now();
const rom = (() => { const b = fs.readFileSync(ROM_PATH); return new Uint8Array(b.buffer, b.byteOffset, b.length); })();
console.log('pokemonarena trophies test; ROM', ROM_PATH, rom.length, 'B; node', process.version);

const results = [];
async function check(name, fn) {
  let r;
  try { r = await fn(); } catch (e) { r = 'threw ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e); }
  results.push({ name, ok: r === true });
  if (r !== true) console.log('FAIL', name, String(r).slice(0, 900));
}

const [TR, TA, TH, TS, TC, TRH, TRC, TG, TCard, P, ST, TST, HM, HS, B, T, HA, HAS, HAC, ACH, TREC] = await Promise.all(['trophies.js', 'trophies_art.js', 'trophies_hub.js', 'trophies_screen.js', 'trophies_ctl.js',
  'trainer_hub.js', 'trainer_ctl.js', 'trainer_geom.js', 'trainer_card.js', 'profile.js', 'store.js', 'trainer_store.js', 'hub_model.js', 'hub_screen.js', 'battle_ui.js', 'tables.js', 'hub_apps.js',
  'hub_app_screens.js', 'hub_app_ctls.js', 'achievements.js', 'tower_record.js'].map(mod));
const HDL = await mod('hub_dialog.js');
const ui = B.createBattleUi(rom), screen = HS.createHubScreen(ui);
const pack = T.loadPack(rom, { verify: 'header', dexText: false });
const CHOICES = TRC.choicesOf(rom, pack);
const IDS = TR.TROPHIES.map((t) => t.id);
const NOW = 1700000999999;
let counter = 0;
const deps = () => ({ now: () => NOW, randomBytes: (n) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + (++counter) * 11 + 5) & 255) });

/* ================================================================================================ the hub, as the game makes it */
function makeHub() { return HM.createHubModel({ mascot: 25, env: 0, measure: screen.measure, msgPx: screen.msgPx, measureFont: screen.measureFont }); }
/** Let the open case's arm delay (trophies_hub.js: DIALOG_ARM_TICKS after it opened, an A or a tap does not act) run out; the hub's frame counter is put back, so a picture is the same. */
function armCase(hub) { const t = hub.view().tick; for (let i = 0; i < HDL.DIALOG_ARM_TICKS; i++) hub.tick(); hub.setTick(t); return hub; }
/** Open the case (goto) and let its arm delay run out. -> the effects of opening it. */
function openCase(hub) { const fx = hub.goto('trophies'); armCase(hub); return fx; }
const CARD = { made: true, look: null, front: 71, back: 0, partner: 157 };
const hubData = (o = {}) => ({ state: 'ready', activeId: 'p1', profiles: [{ id: 'p1', name: 'CASEY', readOnly: !!o.readOnly, teams: [], record: { battles: 142, resettable: true, pages: [{}] }, tower: null, card: { ...CARD }, avatar: { kind: 'preset', id: 3 } }] });
const ready = (facts, stored, o = {}) => ({ state: 'ready', profileId: 'p1', name: 'CASEY', readOnly: !!o.readOnly, facts, stored });
const SOME_FACTS = { made: true, battles: 142, wins: 61, best: 7, hardWins: 3, online: 4, onlineWins: 2, wins3: 40, wins6: 0, koStreak: 4, fastest: 5, towerFloors: 37, ach: ['climb-15', 'climb-5', 'first-floor', 'gatekeeper', 'hat-trick'] };
const ALL_FACTS = { made: true, battles: 600, wins: 300, best: 20, hardWins: 30, online: 40, onlineWins: 30, wins3: 1, wins6: 1, koStreak: 6, fastest: 2, towerFloors: 200, ach: ACH.ACHIEVEMENTS.map((a) => a.id) };
const NO_FACTS = TR.trophyFacts(null);
const SOME = TR.earnedFrom(SOME_FACTS);
/** A hub on the TRAINER CARD of trainer p1 (the trainer ctl's list handed over, with the shown trophy). */
function cardHub(trophy, o = {}) {
  const hub = makeHub(); hub.setData(hubData(o));
  const tr = hub.apps.trainer; tr.setChoices(CHOICES);
  tr.setTrainers({ activeId: 'p1', list: [{ id: 'p1', name: 'CASEY', readOnly: !!o.readOnly, avatar: { kind: 'preset', id: 3 }, card: { ...CARD, trophy: trophy === undefined ? null : trophy }, trophy, rec: { battles: 142 } }] });
  hub.goto('trainer');
  return hub;
}
const caseOf = (hub) => hub.view().trophies;
/** The new-trainer screens of trainer p1 (kind 'back': update mode, or 'another': a new trainer) walked with A to the confirm step ("Is this right?"). */
function confirmHub(kind, trophy) {
  const hub = cardHub(trophy), tr = hub.apps.trainer;
  tr.welcome({ kind, name: 'CASEY', profileId: kind === 'back' ? 'p1' : null });
  hub.goto('trainer-new');
  for (let i = 0; i < HDL.DIALOG_ARM_TICKS + 2; i++) hub.tick();
  for (let i = 0; i < 40; i++) {
    const w = hub.state().apps.trainer.wiz;
    if (!hub.dialog.isOpen() && w && w.step === 'card') return hub;
    const d = hub.dialog.isOpen() ? hub.dialog.current() : null;
    if (d && d.page >= d.pages - 1 && d.choice && d.choice.cursor !== 0) hub.press('down'); else hub.press('a');
  }
  throw new Error('the confirm step was not reached: ' + J(hub.state().apps.trainer.wiz));
}
const curId = (hub) => { const c = caseOf(hub).cells.find((x) => x.on); return c ? c.id : null; };
const centre = (i) => { const r = TH.cellRect(i); return { x: r.x + (r.w >> 1), y: r.y + (r.h >> 1) }; };

/* ================================================================================================ R: the rules */
const st = (o) => ({ stats: o });
const tw = (o) => ({ tower: o });
const ach = (...ids) => tw({ achievements: Object.fromEntries(ids.map((k) => [k, NOW])) });
const ACH25 = ACH.ACHIEVEMENTS.slice(0, 25).map((a) => a.id);
/** For every trophy: [a profile that EARNS it (exactly at its need), a profile that does NOT (one short, or the wrong thing)]. */
const RULES = {
  card_made: [{ card: { made: true } }, { card: { made: false, front: 3 } }],
  battle_1: [st({ forfeits: 1 }), st({ byCpu: { hard: { w: 1 } } })],
  battles_25: [st({ wins: 10, losses: 10, draws: 3, forfeits: 2 }), st({ wins: 10, losses: 10, draws: 3, forfeits: 1 })],
  battles_100: [st({ losses: 100 }), st({ losses: 99 })],
  battles_500: [st({ wins: 250, losses: 250 }), st({ wins: 250, losses: 249 })],
  win_1: [st({ wins: 1 }), st({ losses: 5, draws: 2 })],
  wins_50: [st({ wins: 50 }), st({ wins: 49, losses: 100 })],
  wins_250: [st({ wins: 250 }), st({ wins: 249 })],
  streak_5: [st({ best: 5 }), st({ best: 4, wins: 40 })],
  streak_15: [st({ best: 15 }), st({ best: 14 })],
  hard_1: [st({ byCpu: { hard: { w: 1 } } }), st({ byCpu: { hard: { l: 3, dr: 1, f: 1 }, normal: { w: 9 } } })],
  hard_25: [st({ byCpu: { hard: { w: 25 } } }), st({ byCpu: { hard: { w: 24 } } })],
  both_formats: [st({ byFormat: { '3v3': { w: 1 }, '6v6': { w: 1 } } }), st({ byFormat: { '3v3': { w: 50 }, '6v6': { l: 5, dr: 1, f: 1 } } })],
  online_1: [st({ byCpu: { online: { f: 1 } } }), st({ byCpu: { hard: { w: 1 } } })],
  online_win: [st({ byCpu: { online: { w: 1 } } }), st({ byCpu: { online: { l: 4, dr: 1, f: 2 } } })],
  online_25: [st({ byCpu: { online: { w: 25 } } }), st({ byCpu: { online: { w: 24 } } })],
  six_ko: [st({ bests: { koStreak: 6 } }), st({ bests: { koStreak: 5 } })],
  fast_win: [st({ bests: { fastestWin: { turns: 3, at: NOW } } }), st({ bests: { fastestWin: { turns: 4, at: NOW } } })],
  tower_gate: [ach('gatekeeper'), ach('first-floor', 'climb-5')],
  tower_warden: [ach('warden'), ach('gatekeeper')],
  tower_master: [ach('tower-master'), ach('gatekeeper', 'warden')],
  tower_streak: [ach('hat-trick'), ach('gatekeeper')],
  tower_floors: [tw({ floors: 100 }), tw({ floors: 99, runs: 50 })],
  achiever: [ach(...ACH25), ach(...ACH25.slice(1))],
};

await check('R1 the catalogue: 24 trophies, ids unique and of the stored shape (/^[a-z0-9_]{1,24}$/, the same as trainer_card.js), names unique, items unique, every source known, every need a whole number >= 1, every trophy has a rule case here', () => {
  const bad = [];
  if (TR.TROPHIES.length !== 24) bad.push('count ' + TR.TROPHIES.length);
  if (new Set(IDS).size !== IDS.length) bad.push('ids repeat');
  if (new Set(TR.TROPHIES.map((t) => t.name)).size !== IDS.length) bad.push('names repeat');
  if (new Set(TR.TROPHIES.map((t) => t.item)).size !== IDS.length) bad.push('items repeat');
  if (String(TR.TROPHY_ID_RE) !== String(TCard.CARD_TROPHY_RE)) bad.push('the id pattern differs from trainer_card.js');
  for (const t of TR.TROPHIES) {
    if (!TR.TROPHY_ID_RE.test(t.id)) bad.push('id ' + t.id);
    if (!TR.TROPHY_SOURCES.includes(t.src)) bad.push('src ' + t.id);
    if (!Number.isInteger(t.need) || t.need < 1) bad.push('need ' + t.id);
    if (!Object.isFrozen(t)) bad.push('not frozen ' + t.id);
    if (TR.TROPHY_BY_ID[t.id] !== t) bad.push('by id ' + t.id);
  }
  const cases = Object.keys(RULES);
  for (const id of IDS) if (!cases.includes(id)) bad.push('no rule case for ' + id);
  for (const id of cases) if (!IDS.includes(id)) bad.push('a rule case for no trophy: ' + id);
  return bad.length ? J(bad) : true;
});
await check('R2 every trophy: the profile that earns it does (progress = need), the one that does not does not (progress < need); isEarned and earnedTrophies agree', () => {
  const bad = [];
  for (const t of TR.TROPHIES) {
    const [yes, no] = RULES[t.id];
    const fy = TR.trophyFacts(yes), fn = TR.trophyFacts(no), py = TR.progressOf(t, fy), pn = TR.progressOf(t, fn);
    if (!TR.earnedOn(t, fy) || !TR.isEarned(yes, t.id) || !TR.earnedTrophies(yes).includes(t.id) || py.have !== t.need || py.need !== t.need) bad.push(t.id + ' not earned on ' + J(yes) + ' ' + J(py));
    if (TR.earnedOn(t, fn) || TR.isEarned(no, t.id) || TR.earnedTrophies(no).includes(t.id) || !(pn.have < t.need)) bad.push(t.id + ' earned on ' + J(no) + ' ' + J(pn));
  }
  return bad.length ? J(bad) : true;
});
await check('R3 junk earns NOTHING: null, a string, an array, {}, counters that are negative / fractional / NaN / Infinity / strings / booleans / arrays, achievement ids that are not ids; the facts are plain JSON and cleanFacts(junk) earns nothing', () => {
  const bad = [];
  const JUNK = [-1, 2.5, NaN, Infinity, 1e400, '500', true, [], {}, null, undefined, 2 ** 60];
  const plain = [null, undefined, 'x', 5, [], {}, { card: 'made', stats: [], tower: 7 }, { card: { made: 'true' } }, { card: { made: 1 } }];
  for (const p of plain) if (TR.earnedTrophies(p).length) bad.push(J(p) + ' -> ' + J(TR.earnedTrophies(p)));
  for (const j of JUNK) {
    const p = { stats: { wins: j, losses: j, draws: j, forfeits: j, best: j, byCpu: { hard: { w: j }, online: { w: j, l: j, dr: j, f: j } }, byFormat: { '3v3': { w: j }, '6v6': { w: j } }, bests: { koStreak: j, fastestWin: { turns: j } } }, tower: { floors: j } };
    const e = TR.earnedTrophies(p);
    if (e.length) bad.push(String(j) + ' -> ' + J(e));
  }
  const weird = { tower: { achievements: { 'Gate keeper': NOW, '': NOW, GATEKEEPER: NOW, 'gate_keeper': NOW, ['x'.repeat(41)]: NOW } } };
  if (TR.earnedTrophies(weird).length || TR.trophyFacts(weird).ach.length) bad.push('weird achievement ids counted ' + J(TR.trophyFacts(weird).ach));
  const fx = TR.trophyFacts({ stats: { wins: 3 } });
  if (J(JSON.parse(J(fx))) !== J(fx)) bad.push('facts are not plain JSON');
  for (const j of [null, 'x', { wins: 'many', ach: [5, 'Gate', null], fastest: -1, made: 'yes' }, { wins: -5, ach: 'gatekeeper' }]) if (TR.earnedFrom(j).length) bad.push('cleanFacts ' + J(j) + ' -> ' + J(TR.earnedFrom(j)));
  return bad.length ? J(bad) : true;
});
const memStore = async (o = {}) => {
  const name = 'troph-' + (++counter) + '-' + Math.random().toString(36).slice(2);
  const inner = ST.createMemoryAdapter({ name, durable: o.durable !== false });
  const store = await ST.openStore({ adapter: inner, channel: false, deps: deps() });
  return { store, inner, name, raw: (id) => inner.transact(['profiles'], 'readonly', (tx) => tx.get('profiles', id)), put: (doc) => inner.transact(['profiles'], 'readwrite', (tx) => tx.put('profiles', doc)), done: async () => { await store.close(); ST.dropMemoryDb(name); } };
};
/** A trainer in `M` whose record and Tower are set by `f(profile)`. -> its id. */
async function trainerWith(M, name, f, card = { made: true }) {
  const r = await TST.createTrainer(M.store, { name, card });
  if (!r.ok) throw new Error('createTrainer ' + J(r));
  const l = await M.store.loadProfile(r.id);
  f(l.profile);
  await M.store.saveProfile(l.profile);
  return r.id;
}
const someRecord = (p) => { p.stats.wins = 3; p.stats.best = 3; p.stats.streak = 3; p.stats.byFormat['3v3'].w = 3; p.stats.byCpu.hard.w = 3; p.tower.achievements = { gatekeeper: NOW, 'first-floor': NOW }; p.tower.floors = 12; };
await check('R4 a profile the store makes earns nothing until the NEW TRAINER card is finished, then exactly TRAINER CARD', async () => {
  const M = await memStore();
  try {
    const a = await M.store.createProfile({ trainerName: 'ASH' });
    const b = await TST.createTrainer(M.store, { name: 'BOB', card: { made: true } });
    const ea = TR.earnedTrophies((await M.store.loadProfile(a.id)).profile), eb = TR.earnedTrophies((await M.store.loadProfile(b.id)).profile);
    return J(ea) === '[]' && J(eb) === J(['card_made']) ? true : J([ea, eb]);
  } finally { await M.done(); }
});
await check('R5 the record\'s RESET (store.resetRecord) takes the record\'s trophies away and keeps the Tower\'s and TRAINER CARD (nothing about trophies is stored: they follow the record)', async () => {
  const M = await memStore();
  try {
    const id = await trainerWith(M, 'ASH', someRecord);
    const before = TR.earnedTrophies((await M.store.loadProfile(id)).profile);
    await M.store.resetRecord(id);
    const after = TR.earnedTrophies((await M.store.loadProfile(id)).profile);
    const kept = TR.TROPHIES.filter((t) => t.src !== 'record' && before.includes(t.id)).map((t) => t.id);
    return before.includes('win_1') && before.includes('hard_1') && before.includes('tower_gate') && before.includes('card_made') && J(after) === J(kept) && J(after) === J(['card_made', 'tower_gate']) ? true : J([before, after]);
  } finally { await M.done(); }
});
await check('R6 BUILT ON THE ACHIEVEMENTS: every Tower achievement a trophy reads exists in achievements.js (and is listed in TROPHY_ACHIEVEMENTS); ACHIEVER asks no more than there are; the Tower record keeps floors and achievements', () => {
  const src = fs.readFileSync(path.join(SRC, 'trophies.js'), 'utf8');
  const named = [...src.matchAll(/f\.ach\.includes\('([^']+)'\)/g)].map((m) => m[1]);
  const bad = [];
  for (const id of named) if (!TR.TROPHY_ACHIEVEMENTS.includes(id)) bad.push('not listed ' + id);
  for (const id of TR.TROPHY_ACHIEVEMENTS) if (!ACH.ACHIEVEMENT_BY_ID[id]) bad.push('no achievement ' + id);
  for (const a of ACH.ACHIEVEMENTS) if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(a.id)) bad.push('an achievement id the facts would not count: ' + a.id);
  if (TR.TROPHY_BY_ID.achiever.need > ACH.ACHIEVEMENTS.length) bad.push('ACHIEVER needs more than exist');
  if (!TREC.TOWER_KEYS.includes('floors') || !TREC.TOWER_KEYS.includes('achievements')) bad.push('tower_record.js keys');
  return named.length === 4 && !bad.length ? true : J([named, bad]);
});
await check('R7 COSMETIC: only the trophy app, the trainer app and the three registries import a trophy module (nothing of the battle engine, the Tower or online play does); trophies.js imports nothing', () => {
  const ALLOWED = ['trophies.js', 'trophies_art.js', 'trophies_hub.js', 'trophies_screen.js', 'trophies_ctl.js', 'trainer_hub.js', 'trainer_screen.js', 'trainer_ctl.js', 'hub_apps.js', 'hub_app_screens.js', 'hub_app_ctls.js'];
  const bad = [];
  for (const f of fs.readdirSync(SRC).filter((n) => n.endsWith('.js'))) {
    const s = fs.readFileSync(path.join(SRC, f), 'utf8');
    if (/(from\s+|import\s*\(\s*)['"]\.\/trophies[a-z_]*\.js['"]/.test(s) && !ALLOWED.includes(f)) bad.push(f);
  }
  const own = fs.readFileSync(path.join(SRC, 'trophies.js'), 'utf8');
  if (/^\s*import\b/m.test(own)) bad.push('trophies.js imports');
  const hubSrc = fs.readFileSync(path.join(SRC, 'trophies_hub.js'), 'utf8'), hubImports = [...hubSrc.matchAll(/from '\.\/([a-z_]+\.js)'/g)].map((m) => m[1]).sort();
  if (J(hubImports) !== J(['hub_dialog.js', 'trainer_hub.js', 'trophies.js'])) bad.push('trophies_hub.js imports ' + J(hubImports));          // (hub_dialog.js: DIALOG_ARM_TICKS, the case's arm delay; it imports nothing)
  return bad.length ? J(bad) : true;
});

/* ================================================================================================ A: the art */
const iconOf = (id) => TA.itemIcon(rom, TR.TROPHY_BY_ID[id].item);
await check('A1 trophies_art.js reads the item table tables.js reads (LAYOUT.items: offset, stride, count)', () => {
  const L = T.LAYOUT.items;
  return TA.ITEM_TABLE === L.offset && TA.ITEM_STRIDE === L.stride && TA.ITEM_COUNT === L.count && pack.items.length === L.count ? true : J([TA.ITEM_TABLE, TA.ITEM_STRIDE, TA.ITEM_COUNT, L]);
});
const art = {};
await check('A2 every trophy\'s ROM icon decodes: 24x24, 2304 RGBA bytes, at least 40 opaque pixels and some transparent ones, every icon different; the picture and palette are inside the ROM', () => {
  const bad = [], seen = new Map();
  for (const t of TR.TROPHIES) {
    const at = TA.itemIconAt(rom, t.item), ic = iconOf(t.id);
    let opaque = 0; for (let i = 3; i < ic.rgba.length; i += 4) if (ic.rgba[i]) opaque++;
    const h = fnv(ic.rgba);
    art[t.id] = { item: t.item, name: fnv(new TextEncoder().encode(pack.items[t.item].name)), icon: h };
    if (ic.width !== 24 || ic.height !== 24 || ic.rgba.length !== 2304) bad.push(t.id + ' size');
    if (opaque < 40 || opaque === 576) bad.push(t.id + ' opaque ' + opaque);
    if (at.pic + 4 > rom.length || at.pal + 32 > rom.length || at.record !== TA.ITEM_TABLE + t.item * TA.ITEM_STRIDE) bad.push(t.id + ' offsets');
    if (seen.has(h)) bad.push(t.id + ' looks like ' + seen.get(h));
    seen.set(h, t.id);
  }
  return bad.length ? J(bad) : true;
});
let golden = {};
try { golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8')); } catch (_e) { golden = {}; }
await check('A3 every trophy\'s ROM item NAME and ICON are the ones looked at (trophies.golden.json: FNV-1a hashes, never the name or the pixels)', () => {
  const want = golden.items || {};
  const off = IDS.filter((id) => !want[id] || J(want[id]) !== J(art[id]));
  const onlyHashes = Object.values(want).every((v) => /^[0-9a-f]{8}$/.test(v.name) && /^[0-9a-f]{8}$/.test(v.icon) && Number.isInteger(v.item));
  return UPDATE || (!off.length && Object.keys(want).length === IDS.length && onlyHashes) ? true : J(off);
});
await check('A4 a record that holds no icon is REFUSED (TrophyArtError), never guessed: item 0, 930, -1, 1.5, "1"; a ROM cut short; a record whose picture pointer is not a ROM pointer; one whose picture is not a 24x24 icon', () => {
  const bad = [];
  const refused = (fn, what) => { try { fn(); bad.push(what + ' was not refused'); } catch (e) { if (!(e instanceof TA.TrophyArtError)) bad.push(what + ' threw ' + e); } };
  for (const id of [0, 930, -1, 1.5, '1', null]) refused(() => TA.itemIcon(rom, id), 'item ' + J(id));
  refused(() => TA.itemIcon(rom.subarray(0, 0x100000), 133), 'a short ROM');
  const item = TR.TROPHY_BY_ID.streak_5.item, rec = TA.ITEM_TABLE + item * TA.ITEM_STRIDE;
  const zero = rom.slice(0, rec + TA.ITEM_STRIDE + 0x10); zero.set([0, 0, 0, 0], rec + TA.ICON_PIC);
  refused(() => TA.itemIcon(zero, item), 'a zero picture pointer');
  const other = new Uint8Array(rom); other.set(rom.subarray(rec + TA.ICON_PIC + 4, rec + TA.ICON_PIC + 8), rec + TA.ICON_PIC);          // the PALETTE (32 raw bytes) where the picture should be
  refused(() => TA.itemIcon(other, item), 'a palette as the picture');
  return bad.length ? J(bad) : true;
});
await check('A5 the case and the card draw nothing (and do not fault) where the ROM has no icon: a screen given a ROM cut short draws every chip and no picture', () => {
  const shortUi = Object.assign({}, ui, { rom: rom.subarray(0, 0x100000) });
  const s2 = HS.createHubScreen(shortUi), hub = makeHub();
  hub.goto('trophies'); hub.apps.trophies.setData(ready(ALL_FACTS, null));
  const a = s2.render(hub.view()), b = screen.render(hub.view());
  const card = cardHub('tower_master'), c = s2.render(card.view()), d = screen.render(card.view());
  return !a.fault && !b.fault && fnv(a.rgba) !== fnv(b.rgba) && !c.fault && !d.fault && fnv(c.rgba) !== fnv(d.rgba) ? true : J([a.fault, b.fault, c.fault, d.fault]);
});

/* ================================================================================================ K: the case */
await check('K1 the registry: "trophies" is a hub app (hub_apps.js, hub_app_screens.js, hub_app_ctls.js), its parent is the TRAINER CARD, the registry passes its own rules, the model is well formed, its title is said', () => {
  const desc = HA.appOfPath('trophies'), bad = [];
  if (!desc || desc.id !== 'trophies' || desc.parent('trophies') !== 'trainer') bad.push('descriptor');
  if (!HA.APP_PATHS.includes('trophies')) bad.push('paths');
  if (typeof HAS.APP_SCREENS.trophies !== 'function' || typeof HAC.APP_CTLS.trophies !== 'function') bad.push('screen / ctl');
  const reg = HA.checkRegistry(HA.APPS, ['main', 'quick', 'team', 'record', 'about', 'tower', 'tower-new'], () => 'main'); if (reg.length) bad.push(J(reg));
  const hub = makeHub(); const m = hub.apps.trophies; const ca = HA.checkApp(desc, m); if (ca.length) bad.push(J(ca));
  if (hub.title('trophies') !== 'Pokemon Arena - Trophy Case') bad.push('title ' + hub.title('trophies'));
  return bad.length ? J(bad) : true;
});
await check('K2 the card\'s TROPHY slot opens the case (A, and a tap); before the ctl answers the case says it is opening, has no targets and only B works (back to the card)', () => {
  const bad = [];
  let hub = cardHub('tower_gate');
  hub.press('down'); hub.press('left'); hub.press('up');
  if (hub.state().apps.trainer.card.focus !== 'trophy') bad.push('focus ' + hub.state().apps.trainer.card.focus);
  const fx = hub.press('a');
  if (hub.path() !== 'trophies' || J(hub.trail()) !== J(['trainer', 'trophies']) || !fx.some((e) => e.app === 'trophies' && e.type === 'opened')) bad.push('A ' + J(fx) + ' ' + hub.path());
  const v = caseOf(hub);
  if (v.state !== 'loading' || J(hub.view().msg) !== J(TH.WORDS.loading) || hub.rects().length) bad.push('loading ' + J(v));
  for (const a of ['a', 'up', 'down', 'left', 'right']) if (hub.press(a).length) bad.push('loading ' + a);
  hub.press('b'); if (hub.path() !== 'trainer') bad.push('B ' + hub.path());
  hub = cardHub(null);
  const slot = hub.rects().find((r) => r.kind === 'part' && r.id === 'trophy');
  if (!slot || J([slot.x, slot.y, slot.w, slot.h]) !== J([TG.TG.card.trophy.x, TG.TG.card.trophy.y, TG.TG.card.trophy.w, TG.TG.card.trophy.h])) bad.push('slot rect ' + J(slot));
  else { hub.pointer({ kind: 'click', x: slot.x + 5, y: slot.y + 5 }); if (hub.path() !== 'trophies') bad.push('tap ' + hub.path()); }
  return bad.length ? J(bad) : true;
});
await check('K3 keys: the highlight starts on the trophy the card shows (else the first); the d-pad moves it over the 8x3 grid (trainer_hub.js moveCursor); the foot and the message say its name, rule, progress and what A does', () => {
  const bad = [], hub = makeHub(); hub.setData(hubData()); hub.goto('trophies');
  hub.apps.trophies.setData(ready(SOME_FACTS, 'tower_gate'));
  if (curId(hub) !== 'tower_gate') bad.push('start ' + curId(hub));
  const v = hub.view();
  if (v.trophies.count !== SOME.length + '/24' || v.trophies.foot.name !== 'GATEKEEPER' || v.trophies.foot.status !== TH.WORDS.footShown || J(v.msg) !== J([TR.TROPHY_BY_ID.tower_gate.rule, TH.WORDS.keys.off])) bad.push('view ' + J([v.trophies.count, v.trophies.foot, v.msg]));
  const h2 = makeHub(); h2.setData(hubData()); h2.goto('trophies'); h2.apps.trophies.setData(ready(SOME_FACTS, null));
  if (curId(h2) !== 'card_made') bad.push('first ' + curId(h2));
  const walk = [['right', 'battle_1'], ['down', 'streak_15'], ['down', 'fast_win'], ['down', 'fast_win'], ['left', 'six_ko'], ['up', 'streak_5'], ['up', 'card_made'], ['up', 'card_made'], ['left', 'achiever'], ['left', 'tower_floors'], ['right', 'achiever'], ['right', 'card_made']];
  for (const [a, want] of walk) { h2.press(a); if (curId(h2) !== want) { bad.push(a + ' -> ' + curId(h2) + ' (wanted ' + want + ')'); break; } }
  // a trophy with a need above 1, not earned: its progress
  h2.pointer({ kind: 'move', ...centre(IDS.indexOf('tower_floors')) });
  const w = h2.view();
  if (w.trophies.foot.name !== 'TOWER VETERAN' || w.trophies.foot.status !== '37/100' || J(w.msg) !== J([TR.TROPHY_BY_ID.tower_floors.rule, TH.WORDS.so(37, 100)])) bad.push('progress ' + J([w.trophies.foot, w.msg]));
  h2.pointer({ kind: 'move', ...centre(IDS.indexOf('win_1')) });
  if (J(h2.view().msg) !== J([TR.TROPHY_BY_ID.win_1.rule, TH.WORDS.keys.show]) || h2.view().trophies.foot.status !== TH.WORDS.footEarned) bad.push('earned words ' + J(h2.view().msg));
  h2.pointer({ kind: 'move', ...centre(IDS.indexOf('tower_master')) });
  if (J(h2.view().msg) !== J([TR.TROPHY_BY_ID.tower_master.rule, TH.WORDS.keys.locked]) || h2.view().trophies.foot.status !== '') bad.push('locked words ' + J(h2.view().msg));
  return bad.length ? J(bad) : true;
});
await check('K4 A on an EARNED trophy asks the ctl to show it ({ app, type: "show", profileId, trophy }); input waits while it saves; saved({ ok }) plays the success sound, says so, and the case shows it ON YOUR CARD; A on it again asks to take it off (trophy null); saved() answers once', () => {
  const bad = [], hub = makeHub(); hub.setData(hubData()); openCase(hub); const m = hub.apps.trophies;
  m.setData(ready(SOME_FACTS, null));
  hub.pointer({ kind: 'move', ...centre(IDS.indexOf('hard_1')) });
  const fx = hub.press('a');
  if (J(fx.filter((e) => e.app === 'trophies')) !== J([{ app: 'trophies', type: 'show', profileId: 'p1', trophy: 'hard_1' }]) || !m.saving()) bad.push('A ' + J(fx));
  if (J(hub.view().msg) !== J(TH.WORDS.saving) || hub.rects().length) bad.push('saving view');
  for (const a of ['right', 'b', 'a']) if (hub.press(a).filter((e) => e.app === 'trophies').length || hub.path() !== 'trophies') bad.push('while saving ' + a);
  if (hub.pointer({ kind: 'click', ...centre(0) }).length) bad.push('a tap while saving');
  const s = m.saved({ ok: true, trophy: 'hard_1' });
  if (J(s) !== J([{ type: 'sfx', key: 'se_success' }]) || m.saving() || J(hub.view().msg) !== J(TH.WORDS.shown) || m.state().shown !== 'hard_1' || hub.view().trophies.foot.status !== TH.WORDS.footShown) bad.push('saved ' + J([s, hub.view().msg, m.state()]));
  if (m.saved({ ok: true, trophy: 'hard_1' }).length) bad.push('saved twice');
  const off = hub.press('a');
  if (J(off.filter((e) => e.app === 'trophies')) !== J([{ app: 'trophies', type: 'show', profileId: 'p1', trophy: null }])) bad.push('off ' + J(off));
  m.saved({ ok: true, trophy: null });
  if (m.state().shown !== null || J(hub.view().msg) !== J(TH.WORDS.off)) bad.push('taken off ' + J(m.state()));
  hub.press('left'); if (J(hub.view().msg) === J(TH.WORDS.off)) bad.push('the words stayed after the next input');
  return bad.length ? J(bad) : true;
});
await check('K5 a refused save says why in words for every refusal (readonly / notsaved / conflict / invalid / nostore / unearned / switched / failed, an unknown one -- \'constructor\' and \'__proto__\' too -- as failed) with the failure sound, and the card keeps what it showed', () => {
  const bad = [], hub = makeHub(); hub.setData(hubData()); openCase(hub); const m = hub.apps.trophies;
  m.setData(ready(SOME_FACTS, 'tower_gate'));
  for (const why of ['readonly', 'notsaved', 'conflict', 'invalid', 'nostore', 'unearned', 'switched', 'failed', 'what', undefined, 'constructor', '__proto__']) {
    hub.pointer({ kind: 'move', ...centre(IDS.indexOf('win_1')) });
    hub.press('a'); if (!m.saving()) { bad.push('no save for ' + why); continue; }
    const s = m.saved({ ok: false, why });
    if (J(s) !== J([{ type: 'sfx', key: 'se_failure' }]) || J(hub.view().msg) !== J(TH.WORDS.failed[Object.prototype.hasOwnProperty.call(TH.WORDS.failed, why === undefined ? '' : why) ? why : 'failed']) || m.state().shown !== 'tower_gate' || !hub.view().trophies.bad) bad.push(why + ' ' + J([s, hub.view().msg]));
  }
  if (m.saved(null).length) bad.push('saved with nothing under way');
  return bad.length ? J(bad) : true;
});
await check('K6 taps: each of the 24 cells is a target (hit and rects agree with cellRect); a hover moves the highlight and does nothing else; a click acts (show / refuse); the wheel moves a row; outside the grid nothing; B goes back to the card', () => {
  const bad = [], hub = makeHub(); hub.setData(hubData()); hub.goto('trainer'); openCase(hub); const m = hub.apps.trophies;
  m.setData(ready(SOME_FACTS, null));
  const rs = hub.rects();
  if (rs.length !== 24) bad.push('rects ' + rs.length);
  for (let i = 0; i < 24; i++) {
    const c = centre(i), h = hub.hit(c.x, c.y), r = TH.cellRect(i);
    if (!h || h.kind !== 'trophy' || h.index !== i || h.id !== IDS[i]) bad.push('hit ' + i + ' ' + J(h));
    if (!rs.some((x) => x.index === i && x.x === r.x && x.y === r.y && x.w === r.w && x.h === r.h && x.id === IDS[i])) bad.push('rect ' + i);
    if (hub.pointer({ kind: 'move', ...c }).length || curId(hub) !== IDS[i]) bad.push('hover ' + i);
  }
  for (const [x, y] of [[2, 2], [120, 150], [7, 30], [232, 30], [120, 17], [120, 93]]) if (hub.hit(x, y)) bad.push('hit outside ' + x + ',' + y);
  const lockedI = IDS.indexOf('tower_master'), shownI = IDS.indexOf('streak_5');
  const lk = hub.pointer({ kind: 'click', ...centre(lockedI) });
  if (J(lk) !== J([{ type: 'sfx', key: 'se_failure' }]) || J(hub.view().msg) !== J(TH.WORDS.locked)) bad.push('click locked ' + J(lk));
  const ok = hub.pointer({ kind: 'click', ...centre(shownI) });
  if (J(ok.filter((e) => e.app === 'trophies')) !== J([{ app: 'trophies', type: 'show', profileId: 'p1', trophy: 'streak_5' }])) bad.push('click earned ' + J(ok));
  m.saved({ ok: false, why: 'conflict' });
  hub.pointer({ kind: 'move', ...centre(2) }); hub.pointer({ kind: 'wheel', x: 100, y: 50, steps: 1 }); if (curId(hub) !== IDS[10]) bad.push('wheel down ' + curId(hub));
  hub.pointer({ kind: 'wheel', x: 100, y: 50, steps: -2 }); if (curId(hub) !== IDS[2]) bad.push('wheel up ' + curId(hub));
  hub.press('b'); if (hub.path() !== 'trainer') bad.push('B ' + hub.path());
  return bad.length ? J(bad) : true;
});
await check('K7 the empty states: no trainer ("none") and no storage ("unavailable") say so, have no targets, ignore A and the d-pad; B goes back; junk handed over reads as loading / none, never a fault', () => {
  const bad = [];
  for (const [d, words, state] of [[{ state: 'none' }, TH.WORDS.none, 'none'], [{ state: 'unavailable' }, TH.WORDS.unavailable, 'unavailable'], [{ state: 'ready', profileId: 5 }, TH.WORDS.none, 'none'], [null, TH.WORDS.loading, 'loading'], ['x', TH.WORDS.loading, 'loading']]) {
    const hub = makeHub(); hub.setData(hubData()); hub.goto('trainer'); hub.goto('trophies'); hub.apps.trophies.setData(d);
    if (J(hub.view().msg) !== J(words) || caseOf(hub).state !== state || hub.rects().length) bad.push(J(d) + ' ' + J([hub.view().msg, caseOf(hub).state]));
    for (const a of ['a', 'up', 'right']) if (hub.press(a).length) bad.push(J(d) + ' ' + a);
    if (screen.render(hub.view()).fault) bad.push(J(d) + ' fault');
    hub.press('b'); if (hub.path() !== 'trainer') bad.push(J(d) + ' B');
    if (hub.faults().length) bad.push('faults');
  }
  return bad.length ? J(bad) : true;
});
await check('K8 a READ-ONLY trainer may look at its trophies; A on an earned one is refused in words, no save is asked for', () => {
  const hub = makeHub(); hub.setData(hubData({ readOnly: true })); openCase(hub); const m = hub.apps.trophies;
  m.setData(ready(SOME_FACTS, null, { readOnly: true }));
  hub.pointer({ kind: 'move', ...centre(IDS.indexOf('win_1')) });
  const keys = hub.view().msg[1];
  const fx = hub.press('a');
  return J(fx) === J([{ type: 'sfx', key: 'se_failure' }]) && !m.saving() && J(hub.view().msg) === J(TH.WORDS.readOnly) && keys === TH.WORDS.keys.readOnly ? true : J([fx, hub.view().msg, keys]);
});
await check('K9 the screen reader is told the case in words: how many are earned, the highlighted one and whether it is earned / on the card / how far; no font token is read', () => {
  const hub = makeHub(); hub.setData(hubData()); hub.goto('trophies'); hub.apps.trophies.setData(ready(SOME_FACTS, 'tower_gate'));
  const s1 = hub.speak(hub.view());
  hub.pointer({ kind: 'move', ...centre(IDS.indexOf('tower_floors')) }); const s2 = hub.speak(hub.view());
  hub.pointer({ kind: 'move', ...centre(IDS.indexOf('six_ko')) }); const s3 = hub.speak(hub.view());
  return /Trophy case\./.test(s1) && s1.includes(SOME.length + ' of 24 earned') && /GATEKEEPER, on your card/.test(s1) && /TOWER VETERAN, not earned yet, 37 of 100/.test(s2) && /KO 6 POKEMON/.test(s3) && ![s1, s2, s3].some((s) => /[{}]/.test(s)) ? true : J([s1, s2, s3]);
});

await check('K10 THE PRESS THAT OPENED THE CASE does not act on it (review finding F15): on a RETURN visit, with the ctl answering between the taps, the second tap of a double tap on the card\'s TROPHY slot (which lies over the case\'s first trophy) and a second A write nothing and play no sound; the highlight follows the tap, the d-pad and B work; after DIALOG_ARM_TICKS the same tap and A act', async () => {
  const bad = [], S0 = TG.TG.card.trophy, c0 = TH.cellRect(0), P0 = { x: 20, y: 20 };
  const inR = (r) => P0.x >= r.x && P0.x < r.x + r.w && P0.y >= r.y && P0.y < r.y + r.h;
  if (!inR(S0) || !inR(c0) || IDS[0] !== 'card_made') return 'the point is not on both the slot and the first trophy ' + J([S0, c0, IDS[0]]);
  const M = await memStore();
  try {
    for (const stored of ['win_1', 'card_made']) {          // (card_made is the first trophy: a second tap would take it OFF)
      const id = await trainerWith(M, 'ASH', (p) => { someRecord(p); p.card.trophy = stored; });
      await TST.setActiveTrainer(M.store, id);
      const hub = cardHub(stored), { env, log } = ctlEnv(M, hub), ctl = TC.createCtl(env);
      const runFx = async (fx) => { for (const e of fx.filter((x) => x.app === 'trophies')) await ctl.effect(e); return fx; };
      const tap = async () => { hub.pointer({ kind: 'move', ...P0 }); return runFx(hub.pointer({ kind: 'click', ...P0 })); };
      const shows = (fx) => fx.filter((e) => e.app === 'trophies' && e.type === 'show');
      // visit 1: the slot opens the case, the ctl answers, B back to the card
      await tap(); await ctl.refresh(); armCase(hub);
      if (hub.path() !== 'trophies' || hub.apps.trophies.state().state !== 'ready' || hub.apps.trophies.state().profileId !== id) { bad.push(stored + ' visit 1 ' + J(hub.apps.trophies.state())); continue; }
      hub.press('b'); if (hub.path() !== 'trainer') bad.push(stored + ' B ' + hub.path());
      // the double tap: tap 1 opens (its 'opened' read lands), tap 2 lands on the first trophy
      const fx1 = await tap(), fx2 = await tap();
      const st = hub.apps.trophies.state();
      if (hub.path() !== 'trophies' || !fx1.some((e) => e.type === 'opened') || shows(fx2).length || J(fx2) !== J([{ type: 'sfx', key: null }]) || st.state !== 'ready' || st.saving || st.cursor !== 0 || st.armed) bad.push(stored + ' double tap ' + J([fx1, fx2, st]));
      if ((await M.raw(id)).card.trophy !== stored || log.saved) bad.push(stored + ' written by the double tap: ' + (await M.raw(id)).card.trophy);
      // the d-pad and B work meanwhile
      hub.press('right'); if (hub.apps.trophies.state().cursor !== 1) bad.push(stored + ' d-pad while armed ' + hub.apps.trophies.state().cursor);
      hub.press('b'); if (hub.path() !== 'trainer') bad.push(stored + ' B while armed ' + hub.path());
      // the keyboard: A on the slot opens the case, a second A does nothing
      if (hub.state().apps.trainer.card.focus !== 'trophy') bad.push(stored + ' focus ' + hub.state().apps.trainer.card.focus);
      const k1 = await runFx(hub.press('a')), k2 = await runFx(hub.press('a'));
      if (hub.path() !== 'trophies' || !k1.some((e) => e.type === 'opened') || shows(k2).length || J(k2) !== J([{ type: 'sfx', key: null }]) || (await M.raw(id)).card.trophy !== stored) bad.push(stored + ' A A ' + J([k1, k2]));
      // the arm delay is DIALOG_ARM_TICKS long, not shorter: one tick before it ends the same tap still does nothing (silent, nothing written); one tick later it acts (and the ctl writes it)
      { const t = hub.view().tick; for (let i = 0; i < HDL.DIALOG_ARM_TICKS - 1; i++) hub.tick(); hub.setTick(t); }
      const early = await tap();
      if (hub.apps.trophies.state().armed || shows(early).length || J(early) !== J([{ type: 'sfx', key: null }]) || (await M.raw(id)).card.trophy !== stored) bad.push(stored + ' acted ' + (HDL.DIALOG_ARM_TICKS - 1) + ' ticks after opening ' + J(early));
      { const t = hub.view().tick; hub.tick(); hub.setTick(t); }
      if (!hub.apps.trophies.state().armed) bad.push(stored + ' still not armed after ' + HDL.DIALOG_ARM_TICKS + ' ticks');
      const fx3 = await tap(), want = stored === 'card_made' ? null : 'card_made';
      if (J(shows(fx3).map((e) => e.trophy)) !== J([want]) || (await M.raw(id)).card.trophy !== want) bad.push(stored + ' armed tap ' + J([fx3, (await M.raw(id)).card.trophy]));
    }
  } finally { await M.done(); }
  return bad.length ? J(bad) : true;
});

await check('K11 THE TAP THAT OPENS A PICKER FROM A CARD does not let the next one take a choice (review F15, the card\'s other parts): a double tap at every point (4 px apart) of every TRAINER CARD part (NAME, LOOK, PORTRAIT, FIGURE, PARTNER), on each STYLE row, and on each part of the new-trainer card takes nothing on the picker it opened (no update, the step and the draft unchanged, no text entry, no sound, the highlight follows); the keys still work; DIALOG_ARM_TICKS - 1 ticks later a tap there still takes nothing, one tick later it does; a tap within TAP_SLOP of the opening one is held, one a pixel farther (or after the pointer went farther: a mouse slid across) acts at once; the hold ends when the picker is left; end to end through trainer_ctl.js and a memory store a double tap on LOOK writes nothing', async () => {
  const bad = [], took = {};
  const tap2 = (hub, x, y) => [...hub.pointer({ kind: 'move', x, y }), ...hub.pointer({ kind: 'click', x, y })];
  const upd = (fx) => fx.some((e) => e.app === 'trainer' && e.type === 'update');
  const editOf = (hub) => { const e = hub.state().apps.trainer.edit; return e ? J({ field: e.field, step: e.step, draft: e.draft }) : null; };
  const wizOf = (hub) => { const w = hub.state().apps.trainer.wiz; return w ? J({ step: w.step, draft: w.draft }) : null; };
  const pts = (r, d) => { const out = []; for (let y = r.y; y < r.y + r.h; y += d) for (let x = r.x; x < r.x + r.w; x += d) out.push([x, y]); return out; };
  // the TRAINER CARD's parts -> the editor
  const parts = cardHub(null).rects().filter((r) => r.kind === 'part' && r.id !== 'trophy');          // (the TROPHY slot opens the case: K10)
  if (J(parts.map((r) => r.id).sort()) !== J(TG.CARD_PARTS.slice().sort())) bad.push('parts ' + J(parts.map((r) => r.id)));
  for (const part of parts) {
    for (const [x, y] of pts(part, 4)) {
      const hub = cardHub(null), f1 = tap2(hub, x, y);
      if (hub.path() !== 'trainer-edit') continue;          // (a point a neighbour's rectangle takes)
      const e1 = editOf(hub), f2 = tap2(hub, x, y);
      if (J(f2) === J([{ type: 'sfx', key: null }])) took[part.id] = (took[part.id] || 0) + 1;          // (it landed on a cell of the picker: what the second tap used to take)
      if (upd(f1) || upd(f2) || hub.path() !== 'trainer-edit' || editOf(hub) !== e1 || hub.wantsText() || (f2.length && J(f2) !== J([{ type: 'sfx', key: null }]))) { bad.push(part.id + ' ' + x + ',' + y + ' ' + J([f2, e1, editOf(hub), hub.path()])); break; }
    }
  }
  if (!(took.look > 0 && took.portrait > 0)) bad.push('no second tap landed on a LOOK / PORTRAIT cell: the check would prove nothing ' + J(took));
  // each STYLE row (the list opened by a tap on STYLE) -> the editor on that field
  for (let row = 0; row < TRH.STYLE_ROWS.length; row++) {
    const probe = cardHub(null), chip = probe.rects().find((r) => r.kind === 'chip' && r.id === 'style'); tap2(probe, chip.x + 3, chip.y + 3);
    const rr = probe.rects().find((r) => r.kind === 'style' && r.index === row);
    for (const [x, y] of [[rr.x + 2, rr.y + 2], [rr.x + (rr.w >> 1), rr.y + (rr.h >> 1)], [rr.x + rr.w - 3, rr.y + rr.h - 3]]) {
      const hub = cardHub(null), c = hub.rects().find((r) => r.kind === 'chip' && r.id === 'style'); tap2(hub, c.x + 3, c.y + 3);
      const f1 = tap2(hub, x, y), e1 = editOf(hub);
      if (hub.path() !== 'trainer-edit' || !e1) { bad.push('style row ' + row + ' did not open the editor ' + J(f1)); continue; }
      const f2 = tap2(hub, x, y);
      if (upd(f2) || hub.path() !== 'trainer-edit' || editOf(hub) !== e1) bad.push('style row ' + row + ' ' + x + ',' + y + ' ' + J([f2, e1, editOf(hub)]));
    }
  }
  // the new-trainer card ("Is this right?"): a part opens its step there
  const cparts = confirmHub('another', null).rects().filter((r) => r.kind === 'part');
  if (!cparts.length) bad.push('no parts on the new-trainer card');
  for (const part of cparts) {
    for (const [x, y] of pts(part, 6)) {
      const hub = confirmHub('another', null), d0 = wizOf(hub), f1 = tap2(hub, x, y), w1 = hub.state().apps.trainer.wiz;
      if (!w1 || w1.step === 'card') continue;
      const f2 = tap2(hub, x, y);
      if (upd(f2) || hub.state().apps.trainer.wiz.step !== w1.step || J(hub.state().apps.trainer.wiz.draft) !== J(JSON.parse(d0).draft) || hub.wantsText()) { bad.push('new-trainer card ' + part.id + ' ' + x + ',' + y + ' ' + J([f1, f2, w1.step, hub.state().apps.trainer.wiz])); break; }
    }
  }
  // the keys are not held: tap LOOK open, right, A takes the next look at once
  { const hub = cardHub(null), lk = parts.find((r) => r.id === 'look'); tap2(hub, lk.x + (lk.w >> 1), lk.y + (lk.h >> 1)); hub.press('right'); const fx = hub.press('a'); if (!upd(fx)) bad.push('keys after a tap-open ' + J(fx)); }
  // the arm's length: DIALOG_ARM_TICKS - 1 ticks after the tap that opened LOOK a tap on the same spot takes nothing; one tick later it takes the cell there
  const SLOP = TRH.TAP_SLOP, lk = parts.find((r) => r.id === 'look'), P = [lk.x + (lk.w >> 1), lk.y + (lk.h >> 1)];
  const held = (hub, fx) => J(fx) === J([{ type: 'sfx', key: null }]) && hub.path() === 'trainer-edit';
  const acted = (hub, fx) => upd(fx) || hub.path() !== 'trainer-edit';          // (a take writes, or (the cell it opened on) keeps and goes back to the card)
  const cellAt = (hub, x, y) => hub.rects().find((r) => r.kind === 'cell' && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  if (!(Number.isInteger(SLOP) && SLOP >= 8 && SLOP < TG.TG.list.pitch)) bad.push('TAP_SLOP is not a whole number from 8 to under a list row ' + J([SLOP, TG.TG.list.pitch]));
  {
    const hub = cardHub(null); tap2(hub, ...P);
    if (!cellAt(hub, ...P)) bad.push('the LOOK part\'s centre is not over a cell of the LOOK picker ' + J(P));
    const t = hub.view().tick; for (let i = 0; i < HDL.DIALOG_ARM_TICKS - 1; i++) hub.tick(); hub.setTick(t);
    const early = tap2(hub, ...P), heldEarly = held(hub, early);
    hub.tick();
    const late = tap2(hub, ...P);
    if (!heldEarly || upd(early) || !acted(hub, late)) bad.push('arm length ' + J([early, late, hub.path()]));
  }
  // a tap within TAP_SLOP of the opening one (either way) is held; one a pixel farther, or after the pointer went farther and came back, is aimed and acts at once
  for (const [what, moves, at, want] of [
    ['near, +SLOP +SLOP', [], [P[0] + SLOP, P[1] + SLOP], 'held'], ['near, -SLOP +SLOP', [], [P[0] - SLOP, P[1] + SLOP], 'held'],
    ['a pixel farther, +SLOP+1 across', [], [P[0] + SLOP + 1, P[1]], 'acts'], ['a pixel farther, +SLOP+1 down', [], [P[0], P[1] + SLOP + 1], 'acts'],
    ['slid far away and back', [[P[0] + 60, P[1]], [P[0] + 30, P[1]]], P, 'acts'],
  ]) {
    const hub = cardHub(null); tap2(hub, ...P);
    if (!cellAt(hub, ...at)) { bad.push('slop ' + what + ': ' + J(at) + ' is not over a cell'); continue; }
    for (const [x, y] of moves) hub.pointer({ kind: 'move', x, y });
    const fx = tap2(hub, ...at);
    if (want === 'held' ? !held(hub, fx) : !acted(hub, fx)) bad.push('slop ' + what + ' (' + want + ') ' + J([at, fx, hub.path()]));
  }
  // the mouse slid from LOOK to another look and clicked at once: it takes that look (a click there is aimed, not a double tap's second)
  {
    const hub = cardHub(null); tap2(hub, ...P);
    const cell = hub.rects().find((r) => r.kind === 'cell' && r.index === 5), at = [cell.x + (cell.w >> 1), cell.y + (cell.h >> 1)];
    for (let x = P[0]; x < at[0]; x += 4) hub.pointer({ kind: 'move', x, y: P[1] });
    const fx = tap2(hub, ...at), u = fx.find((e) => e.type === 'update');          // (the editor then waits for the ctl's save: the path stays until it is saved)
    if (!u || u.field !== 'look' || hub.state().apps.trainer.saving !== 'edit') bad.push('slid to look 5 and clicked ' + J([fx, hub.state().apps.trainer.saving]));
  }
  // the hold belongs to the picker the tap opened: B back to the card at once, A opens LOOK again by the keys, and a tap on the spot is taken at once
  {
    const hub = cardHub(null); tap2(hub, ...P); hub.press('b');
    const back = hub.path(), focus = hub.state().apps.trainer.card.focus, f1 = hub.press('a'), opened = hub.path(), fx = tap2(hub, ...P);
    if (back !== 'trainer' || focus !== 'look' || opened !== 'trainer-edit' || !acted(hub, fx)) bad.push('left and opened again by the keys ' + J([back, focus, f1, opened, fx, hub.path()]));
  }
  // end to end: the real trainer ctl and a memory store; a double tap on LOOK leaves the stored look and revision as they were
  {
    const HD = await mod('hub_data.js'), CL = await mod('center_look.js'), M = await memStore();
    try {
      const code = CL.lookCode(CHOICES.looks[3]);
      const r = await TST.createTrainer(M.store, { name: 'ASH', card: { made: true, look: code } }); if (!r.ok) throw new Error('createTrainer ' + J(r));
      await TST.setActiveTrainer(M.store, r.id);
      const before = (await M.store.loadProfile(r.id)).profile;
      const hub = makeHub(); hub.setData(await HD.readHubData(M.store, pack));
      const mapStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
      const env = { win: {}, doc: {}, hook: {}, model: hub, app: hub.apps.trainer, store: () => M.store, whenStore: async () => M.store, pack, rom, ui, navigate: () => {}, input: null, storage: mapStorage(), session: mapStorage(),
        async refreshData() { hub.setData(await HD.readHubData(M.store, pack)); }, redraw() {}, run() {}, freshSeed: () => 12345, sound: { sfx: () => {}, music: () => {}, system: () => null } };
      const ctl = TRC.createCtl(env); await ctl.refresh();
      hub.goto('trainer');
      const lk = hub.rects().find((x) => x.kind === 'part' && x.id === 'look'), x = lk.x + 4, y = lk.y + 10;
      const run = async (fx) => { for (const e of fx.filter((q) => q.app === 'trainer')) await ctl.effect(e); return fx; };
      const f1 = await run(tap2(hub, x, y)), f2 = await run(tap2(hub, x, y));
      const after = (await M.store.loadProfile(r.id)).profile;
      if (!before.card.look || after.card.look !== before.card.look || after.rev !== before.rev || upd(f2)) bad.push('end to end ' + J([f1.map((e) => e.type), f2, before.card.look, after.card.look, before.rev, after.rev]));
    } finally { await M.done(); }
  }
  return bad.length ? J(bad) : true;
});

/* ================================================================================================ C: the card's slot */
await check('C1 the card\'s TROPHY slot: on the card screen of a trainer only (not with no trainer, not on the new-trainer card); in the focus walk (up from LOOK, left from NAME; right goes back to NAME); its words with and without a trophy', () => {
  const bad = [];
  let hub = cardHub('tower_master');
  const v0 = hub.view().trainer;
  if (!v0 || !v0.card || v0.card.trophy !== 'tower_master' || !v0.card.slot) bad.push('card view ' + J(v0 && v0.card && [v0.card.trophy, v0.card.slot]));
  hub.press('left');
  if (hub.state().apps.trainer.card.focus !== 'trophy') bad.push('left from name ' + hub.state().apps.trainer.card.focus);
  if (J(hub.view().msg) !== J(['Your trophy: TOWER MASTER.', TRH.WORDS.trophyKeys])) bad.push('words ' + J(hub.view().msg));
  hub.press('right'); if (hub.state().apps.trainer.card.focus !== 'name') bad.push('right from trophy ' + hub.state().apps.trainer.card.focus);
  hub.press('down'); hub.press('left'); hub.press('up'); if (hub.state().apps.trainer.card.focus !== 'trophy') bad.push('up from look');
  hub = cardHub(null); hub.press('left');
  if (J(hub.view().msg) !== J([TRH.WORDS.trophyNone, TRH.WORDS.trophyKeys])) bad.push('no trophy words ' + J(hub.view().msg));
  const none = makeHub(); none.setData({ state: 'ready', activeId: null, profiles: [] }); none.apps.trainer.setChoices(CHOICES); none.goto('trainer');
  if (none.rects().some((r) => r.id === 'trophy') || none.hit(TG.TG.card.trophy.x + 4, TG.TG.card.trophy.y + 4)) bad.push('a slot with no trainer');
  return bad.length ? J(bad) : true;
});
await check('C2 the trainer ctl hands the ACTIVE trainer\'s shown trophy (trainer_ctl.js activeTrophy reads its profile: the stored choice while it is earned), and the card draws that trophy\'s ROM icon in the slot', async () => {
  const M = await memStore();
  try {
    const id = await trainerWith(M, 'ASH', (p) => { someRecord(p); p.card.trophy = 'hard_1'; });
    const other = await trainerWith(M, 'BOB', (p) => { someRecord(p); p.card.trophy = 'win_1'; });
    await TST.setActiveTrainer(M.store, id);
    const list = await TST.listTrainers(M.store), a = await TRC.activeTrophy(M.store, list);
    const hubW = cardHub('hard_1'), hubN = cardHub(null);
    const f1 = screen.render(hubW.view()).rgba, f2 = screen.render(hubN.view()).rgba;
    // the slot's pixels differ, and the icon's opaque pixels are the ROM's
    const ic = iconOf('hard_1'), S = TG.TG.card.trophy; let same = 0, opaque = 0;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) { const i = (y * 24 + x) * 4; if (!ic.rgba[i + 3]) continue; opaque++; const o = ((S.y + y) * 240 + S.x + x) * 4; if (f1[o] === ic.rgba[i] && f1[o + 1] === ic.rgba[i + 1] && f1[o + 2] === ic.rgba[i + 2]) same++; }
    return J(a) === J({ id, trophy: 'hard_1' }) && other !== id && fnv(f1) !== fnv(f2) && opaque > 40 && same === opaque ? true : J([a, same, opaque]);
  } finally { await M.done(); }
});

await check('C3 wherever the card appears: the new-trainer screens\' confirm step of an EXISTING trainer (update mode) shows its shown trophy (and no slot to focus); a new trainer\'s shows none', () => {
  const up = confirmHub('back', 'hard_1'), nw = confirmHub('another', 'hard_1');
  const cu = up.view().trainer.card, cn = nw.view().trainer.card;
  const fu = screen.render(up.view()), fn = screen.render(nw.view());
  return up.state().apps.trainer.wiz.mode === 'update' && nw.state().apps.trainer.wiz.mode === 'create' && cu.trophy === 'hard_1' && !cu.slot && !cn.trophy && !up.rects().some((r) => r.id === 'trophy') && !fu.fault && !fn.fault ? true : J([up.state().apps.trainer.wiz, cu.trophy, cn.trophy, fu.fault, fn.fault]);
});

/* ================================================================================================ S: showing one, end to end */
function ctlEnv(M, hub) {
  const log = { run: [], refreshData: 0, redraw: 0, saved: 0 };
  const app = hub.apps.trophies, saved = app.saved;
  app.saved = (r) => { log.saved++; return saved(r); };
  const env = { app, store: () => M.store, whenStore: async () => M.store, run: (fx) => { log.run.push(...(fx || [])); }, redraw: () => { log.redraw++; }, refreshData: async () => { log.refreshData++; } };
  return { env, log };
}
await check('S1 end to end: the case\'s A on an earned trophy -> trophies_ctl.js -> the stored card.trophy; the success sound, refreshData once, saved() once; the trainer ctl then hands it to the card; nothing of the profile but the card (and rev) changes', async () => {
  const M = await memStore();
  try {
    const id = await trainerWith(M, 'ASH', someRecord);
    const before = (await M.store.loadProfile(id)).profile;
    const hub = makeHub(); hub.setData(hubData()); hub.goto('trainer'); const fx0 = openCase(hub);
    const { env, log } = ctlEnv(M, hub), ctl = TC.createCtl(env);
    for (const e of fx0.filter((x) => x.app === 'trophies')) await ctl.effect(e);
    await ctl.refresh();
    const st0 = hub.apps.trophies.state();
    hub.pointer({ kind: 'move', ...centre(IDS.indexOf('hard_1')) });
    const fx = hub.press('a').filter((e) => e.app === 'trophies');
    for (const e of fx) await ctl.effect(e);
    const after = (await M.store.loadProfile(id)).profile;
    const strip = (p) => { const c = clone(p); delete c.card; delete c.rev; delete c.updatedAt; return J(c); };
    const list = await TST.listTrainers(M.store), shown = await TRC.activeTrophy(M.store, list);
    const ok = st0.state === 'ready' && st0.profileId === id && st0.earned === TR.earnedTrophies(before).length && fx.length === 1 && after.card.trophy === 'hard_1' && after.rev === before.rev + 1
      && strip(after) === strip(before) && J({ ...after.card, trophy: undefined }) === J({ ...before.card, trophy: undefined }) && log.saved === 1 && log.refreshData === 1 && log.run.some((e) => e.key === 'se_success')
      && hub.apps.trophies.state().shown === 'hard_1' && J(shown) === J({ id, trophy: 'hard_1' });
    return ok ? true : J([st0, fx, after.card, after.rev, before.rev, log, shown]);
  } finally { await M.done(); }
});
await check('S2 taking it off: A on the shown trophy stores card.trophy null, and the card shows none', async () => {
  const M = await memStore();
  try {
    const id = await trainerWith(M, 'ASH', (p) => { someRecord(p); p.card.trophy = 'tower_gate'; });
    const hub = makeHub(); hub.setData(hubData()); openCase(hub);
    const { env, log } = ctlEnv(M, hub), ctl = TC.createCtl(env); await ctl.refresh();
    const start = curId(hub);
    for (const e of hub.press('a').filter((x) => x.app === 'trophies')) await ctl.effect(e);
    const after = (await M.store.loadProfile(id)).profile, shown = await TRC.activeTrophy(M.store, await TST.listTrainers(M.store));
    return start === 'tower_gate' && after.card.trophy === null && shown.trophy === null && log.saved === 1 && J(hub.view().msg) === J(TH.WORDS.off) ? true : J([start, after.card, shown, log]);
  } finally { await M.done(); }
});
await check('S4 NOTHING IS WRITTEN TO A TRAINER THAT IS NOT THE ACTIVE ONE (review finding F16): re-opened after a SWITCH the case holds nothing of the last trainer until the ctl has read the active one (loading, no target, A and a tap do nothing); showTrophy for another trainer says "switched" and writes nothing (taking off too); a stale "show" that reaches the ctl writes nothing, the case is handed the active trainer and says so; a read asked for earlier that answers later is not handed over', async () => {
  const bad = [], M = await memStore();
  try {
    const ash = await trainerWith(M, 'ASH', (p) => { someRecord(p); p.card.trophy = 'win_1'; }), bob = await trainerWith(M, 'BOB', someRecord);
    await TST.setActiveTrainer(M.store, ash);
    const hub = makeHub(); hub.setData(hubData()); hub.goto('trainer');
    const { env, log } = ctlEnv(M, hub), ctl = TC.createCtl(env);
    const runFx = async (fx) => { for (const e of fx.filter((x) => x.app === 'trophies')) await ctl.effect(e); return fx; };
    await runFx(openCase(hub)); await ctl.refresh();
    if (hub.apps.trophies.state().profileId !== ash || hub.apps.trophies.state().shown !== 'win_1') return 'ASH first ' + J(hub.apps.trophies.state());
    hub.press('b'); await TST.setActiveTrainer(M.store, bob);
    // (1) the case opened again: nothing of ASH's before the ctl reads (the arm delay over, so only the missing data holds A back)
    const fxo = openCase(hub), s1 = hub.apps.trophies.state();
    if (s1.state !== 'loading' || s1.profileId !== null || s1.shown !== null || hub.rects().length || J(hub.view().msg) !== J(TH.WORDS.loading)) bad.push('re-opened before the read ' + J(s1));
    const a1 = hub.press('a'), c1 = hub.pointer({ kind: 'click', ...centre(IDS.indexOf('win_1')) });
    if ([...a1, ...c1].some((e) => e.type === 'show')) bad.push('acted before the read ' + J([a1, c1]));
    await runFx(fxo);
    if (hub.apps.trophies.state().profileId !== bob || hub.apps.trophies.state().shown !== null) bad.push('after the read ' + J(hub.apps.trophies.state()));
    // (2) the ctl: a 'show' for ASH (no longer the active trainer) writes nothing, whatever it asks
    const revA = (await M.raw(ash)).rev, revB = (await M.raw(bob)).rev;
    for (const t of [null, 'win_1', 'card_made']) { const r = await TC.showTrophy(M.store, ash, t); if (r.ok || r.why !== 'switched') bad.push('showTrophy ASH ' + J(t) + ' ' + J(r)); }
    if ((await M.raw(ash)).rev !== revA || (await M.raw(ash)).card.trophy !== 'win_1' || (await M.raw(bob)).rev !== revB) bad.push('showTrophy wrote');
    // (3) a stale 'show' that reaches the ctl anyway (the case handed ASH's data by a read that landed late): nothing written, BOB's case shown, the words say why
    hub.apps.trophies.setData({ state: 'ready', profileId: ash, name: 'ASH', readOnly: false, facts: TR.trophyFacts((await M.store.loadProfile(ash)).profile), stored: 'win_1' });
    hub.pointer({ kind: 'move', ...centre(IDS.indexOf('win_1')) });
    const fxs = hub.press('a');
    if (!fxs.some((e) => e.type === 'show' && e.profileId === ash && e.trophy === null)) bad.push('no stale show was asked for ' + J(fxs));
    await runFx(fxs);
    const after = await M.raw(ash), st = hub.apps.trophies.state();
    if (after.card.trophy !== 'win_1' || after.rev !== revA || (await M.raw(bob)).rev !== revB || st.profileId !== bob || st.saving || J(hub.view().msg) !== J(TH.WORDS.failed.switched) || !log.run.some((e) => e.key === 'se_failure')) bad.push('stale show ' + J([after.card.trophy, st, hub.view().msg]));
    // (4) a read asked for EARLIER that answers LATER (it read ASH, a SWITCH and a newer read came between) is dropped
    await TST.setActiveTrainer(M.store, ash);
    let holdOnce = false, release = null, hit = null;
    const gate = new Promise((r) => { release = r; }), reached = new Promise((r) => { hit = r; });
    const W = Object.create(M.store);
    W.loadProfile = async (pid) => { const r = await M.store.loadProfile(pid); if (holdOnce) { holdOnce = false; hit(); await gate; } return r; };
    const ctl2 = TC.createCtl({ ...env, store: () => W }); await ctl2.refresh();
    if (hub.apps.trophies.state().profileId !== ash) bad.push('ctl2 first read ' + J(hub.apps.trophies.state()));
    holdOnce = true;
    const early = ctl2.refresh(); await reached;
    await TST.setActiveTrainer(M.store, bob); await ctl2.refresh();
    const mid = hub.apps.trophies.state().profileId;
    release(); await early;
    if (mid !== bob || hub.apps.trophies.state().profileId !== bob) bad.push('the earlier read was handed over after the newer one: ' + J([mid, hub.apps.trophies.state().profileId === ash ? 'ASH' : hub.apps.trophies.state().profileId]));
  } finally { await M.done(); }
  return bad.length ? J(bad) : true;
});
await check('S3 trophies_ctl.js readTrophies: no store -> unavailable; no trainer -> none; two trainers and none active -> none; the active one -> ready with its facts and stored choice', async () => {
  const M = await memStore();
  try {
    const bad = [];
    if (J(await TC.readTrophies(null)) !== J({ state: 'unavailable' })) bad.push('no store');
    if (J(await TC.readTrophies(M.store)) !== J({ state: 'none' })) bad.push('empty');
    const a = await M.store.createProfile({ trainerName: 'ASH' }); await M.store.createProfile({ trainerName: 'BOB' });
    if (J(await TC.readTrophies(M.store)) !== J({ state: 'none' })) bad.push('none active ' + J(await TC.readTrophies(M.store)));
    await TST.setActiveTrainer(M.store, a.id);
    const r = await TC.readTrophies(M.store);
    if (r.state !== 'ready' || r.profileId !== a.id || r.name !== 'ASH' || r.readOnly || r.stored !== null || J(r.facts) !== J(TR.trophyFacts((await M.store.loadProfile(a.id)).profile))) bad.push('ready ' + J(r));
    return bad.length ? J(bad) : true;
  } finally { await M.done(); }
});

/* ================================================================================================ J: junk in card.trophy */
const BAD_TROPHY = ['', 'Tower', 'tower-master', 'TOWER_MASTER', 'a b', 'abcdefghijklmnopqrstuvwxy', 5, 0, true, {}, [], ['win_1']];
await check('J1 trainer_card.js: every junk card.trophy is a card issue; repairCard and cardOf leave it OUT (the card reads as having none); a good one is kept; the empty card has no trophy key; a patch with junk is refused', () => {
  const bad = [];
  for (const v of BAD_TROPHY) {
    const card = { ...TCard.emptyCard(), trophy: v };
    if (!TCard.cardIssues(card).length) bad.push('no issue for ' + J(v));
    const r = TCard.repairCard(card);
    if ('trophy' in r.card || !r.repaired.includes('trophy')) bad.push('repair kept ' + J(v));
    if ('trophy' in TCard.cardOf({ card })) bad.push('cardOf kept ' + J(v));
    if (TCard.checkCardPatch({ trophy: v }).ok) bad.push('patch took ' + J(v));
  }
  for (const v of [null, 'win_1', 'zzz_newer_build']) {
    const card = { ...TCard.emptyCard(), trophy: v };
    if (TCard.cardIssues(card).length || TCard.cardOf({ card }).trophy !== v || !TCard.checkCardPatch({ trophy: v }).ok) bad.push('good ' + J(v));
  }
  if ('trophy' in TCard.emptyCard() || TCard.cardIssues(TCard.emptyCard()).length) bad.push('empty card');
  return bad.length ? J(bad) : true;
});
await check('J2 a stored profile with junk in card.trophy still OPENS (profile.js, the store): the junk is not on its card, the case and the trainer ctl read no trophy; a well-formed id this build does not know is kept and shows nothing', async () => {
  const M = await memStore();
  try {
    const bad = [];
    for (const v of BAD_TROPHY.concat(['zzz_newer_build'])) {
      const id = await trainerWith(M, 'JUNK', someRecord);
      const raw = await M.raw(id); raw.card.trophy = v; await M.put(raw);
      const l = await M.store.loadProfile(id);
      if (!l.ok) { bad.push('did not open ' + J(v)); continue; }
      const keep = v === 'zzz_newer_build';
      if (keep ? l.profile.card.trophy !== v : l.profile.card.trophy !== undefined && l.profile.card.trophy !== null) bad.push('card ' + J(v) + ' -> ' + J(l.profile.card.trophy));
      await TST.setActiveTrainer(M.store, id);
      const r = await TC.readTrophies(M.store), a = await TRC.activeTrophy(M.store, await TST.listTrainers(M.store));
      if (r.stored !== (keep ? v : null) || a.trophy !== null || TR.shownTrophy(l.profile) !== null) bad.push('read ' + J(v) + ' ' + J([r.stored, a]));
    }
    return bad.length ? J(bad) : true;
  } finally { await M.done(); }
});
await check('J3 junk handed to the models shows nothing: the trainer app\'s list (trophy 5 / "Bad!" / an unknown id / {}) and the case\'s stored choice; no fault, the slot drawn empty', () => {
  const bad = [];
  const empty = fnv(screen.render(cardHub(null).view()).rgba);
  for (const v of [5, 'Bad!', 'zzz', {}, ['win_1'], 'tower-master']) {
    const hub = cardHub(v);
    if (hub.view().trainer.card.trophy !== null) bad.push('card ' + J(v));
    const fr = screen.render(hub.view()); if (fr.fault || fnv(fr.rgba) !== empty) bad.push('drawn ' + J(v));
    const h2 = makeHub(); h2.setData(hubData()); h2.goto('trophies'); h2.apps.trophies.setData(ready(ALL_FACTS, v));
    if (h2.apps.trophies.state().shown !== null) bad.push('case ' + J(v));
    if (hub.faults().length || h2.faults().length) bad.push('faults ' + J(v));
  }
  return bad.length ? J(bad) : true;
});

await check('J4 OWN ids only (review finding F14): \'constructor\', \'__proto__\', \'tostring\', \'valueof\', \'hasownproperty\' (each has the stored shape) and \'toString\' are not trophies: no TROPHY_BY_ID entry, trophyById null, isEarned false and shownTrophy null WITHOUT THROWING on a profile that earns everything; earnedOn / progressOf of a non-trophy; showTrophy says invalid and writes nothing; the case and the trainer ctl show none', async () => {
  const bad = [];
  const rich = { card: { made: true }, stats: { wins: 300, losses: 300, best: 20, byCpu: { hard: { w: 30 }, online: { w: 30 } }, byFormat: { '3v3': { w: 1 }, '6v6': { w: 1 } }, bests: { koStreak: 6, fastestWin: { turns: 2, at: NOW } } }, tower: { floors: 200, achievements: Object.fromEntries(ACH.ACHIEVEMENTS.map((a) => [a.id, NOW])) } };
  if (TR.earnedTrophies(rich).length !== 24) bad.push('the rich profile earns ' + TR.earnedTrophies(rich).length);
  const run = (what, fn) => { try { return fn(); } catch (e) { bad.push(what + ' THREW ' + e.message); return 'threw'; } };
  for (const id of ['constructor', '__proto__', 'tostring', 'valueof', 'hasownproperty', 'toString', 'hasOwnProperty', 'isPrototypeOf']) {
    if (TR.TROPHY_BY_ID[id] !== undefined) bad.push('TROPHY_BY_ID[' + id + '] is something');
    if (run('trophyById ' + id, () => TR.trophyById(id)) !== null) bad.push('trophyById ' + id);
    if (run('isEarned ' + id, () => TR.isEarned(rich, id)) !== false) bad.push('isEarned ' + id);
    if (run('shownTrophy ' + id, () => TR.shownTrophy({ ...rich, card: { made: true, trophy: id } })) !== null) bad.push('shownTrophy ' + id);
  }
  for (const x of [null, undefined, 5, 'win_1', {}, Object, { id: 'win_1', need: 1, have: () => 1 }]) {
    if (run('earnedOn ' + J(x), () => TR.earnedOn(x, TR.trophyFacts(rich))) !== false) bad.push('earnedOn ' + J(x));
    const pr = run('progressOf ' + J(x), () => TR.progressOf(x, TR.trophyFacts(rich)));
    if (J(pr) !== J({ have: 0, need: 1 })) bad.push('progressOf ' + J(x) + ' ' + J(pr));
  }
  if (run('trophyById win_1', () => TR.trophyById('win_1')) !== TR.TROPHIES[IDS.indexOf('win_1')] || !TR.isEarned(rich, 'win_1') || TR.shownTrophy({ ...rich, card: { made: true, trophy: 'win_1' } }) !== 'win_1') bad.push('a real trophy is no longer found');
  // the stored id goes through the store, the ctl, the trainer ctl and the case
  const M = await memStore();
  try {
    for (const id of ['constructor', '__proto__']) {
      const pid = await trainerWith(M, 'PROTO', (p) => { someRecord(p); p.card.trophy = id; });
      const rev = (await M.raw(pid)).rev, l = await M.store.loadProfile(pid);
      if (!l.ok || l.profile.card.trophy !== id) bad.push('the store did not keep ' + id + ' ' + J(l.profile && l.profile.card));
      const s = await TC.showTrophy(M.store, pid, id);
      if (s.ok || s.why !== 'invalid' || (await M.raw(pid)).rev !== rev) bad.push('showTrophy ' + id + ' ' + J(s));
      const r = await TC.readTrophies(M.store), a = await TRC.activeTrophy(M.store, await TST.listTrainers(M.store));
      if (r.stored !== id || a.trophy !== null) bad.push('read ' + id + ' ' + J([r.stored, a]));
      const hub = makeHub(); hub.setData(hubData()); openCase(hub); hub.apps.trophies.setData(ready(ALL_FACTS, id));
      if (hub.apps.trophies.state().shown !== null || hub.apps.trophies.saved({ ok: true, trophy: id }).length) bad.push('case ' + id);
      hub.pointer({ kind: 'move', ...centre(0) }); hub.press('a');
      hub.apps.trophies.saved({ ok: true, trophy: id });
      if (hub.apps.trophies.state().shown !== null || hub.faults().length) bad.push('case after a save answered ' + id + ' ' + J(hub.apps.trophies.state()));
    }
  } finally { await M.done(); }
  return bad.length ? J(bad) : true;
});

/* ================================================================================================ U: an unearned trophy cannot be shown */
await check('U1 the case never asks to show a trophy that is not earned: A and a click on each of the 24 with no facts are refused with the failure sound', () => {
  const bad = [], hub = makeHub(); hub.setData(hubData()); openCase(hub); const m = hub.apps.trophies;
  m.setData(ready(NO_FACTS, null));
  for (let i = 0; i < 24; i++) {
    hub.pointer({ kind: 'move', ...centre(i) });
    const a = hub.press('a'), c = hub.pointer({ kind: 'click', ...centre(i) });
    if (J(a) !== J([{ type: 'sfx', key: 'se_failure' }]) || J(c) !== J([{ type: 'sfx', key: 'se_failure' }]) || m.saving()) bad.push(IDS[i] + ' ' + J([a, c]));
  }
  return bad.length ? J(bad) : true;
});
await check('U2 trophies_ctl.js showTrophy re-reads the profile and REFUSES a trophy it has not earned ("unearned"), an unknown or malformed id ("invalid"), a read-only trainer ("readonly"), no store ("nostore"): nothing is written', async () => {
  const M = await memStore();
  try {
    const id = await trainerWith(M, 'ASH', someRecord);
    const rev = (await M.raw(id)).rev, bad = [];
    for (const [t, why] of [['wins_250', 'unearned'], ['tower_master', 'unearned'], ['nope', 'invalid'], ['Bad!', 'invalid'], [5, 'invalid'], [undefined, 'invalid']]) {
      const r = await TC.showTrophy(M.store, id, t);
      if (r.ok || r.why !== why) bad.push(J(t) + ' ' + J(r));
    }
    if ((await M.raw(id)).rev !== rev) bad.push('written');
    const r0 = await TC.showTrophy(null, id, 'win_1'); if (r0.ok || r0.why !== 'nostore') bad.push('nostore ' + J(r0));
    const raw = await M.raw(id); raw.schemaVersion = P.SCHEMA_VERSION + 1; await M.put(raw);
    const r1 = await TC.showTrophy(M.store, id, 'win_1'), r2 = await TC.showTrophy(M.store, id, null);
    if (r1.ok || r1.why !== 'readonly' || r2.ok || r2.why !== 'readonly') bad.push('read-only ' + J([r1, r2]));
    if ((await M.raw(id)).card.trophy !== undefined) bad.push('read-only written');
    return bad.length ? J(bad) : true;
  } finally { await M.done(); }
});
await check('U3 a stored choice that is not earned is NOT shown (trophies.js shownTrophy, the trainer ctl, the case) and is kept; after the record\'s RESET a record trophy stops showing, and shows again once it is earned again', async () => {
  const M = await memStore();
  try {
    const bad = [];
    const id = await trainerWith(M, 'ASH', (p) => { p.card.trophy = 'tower_master'; });
    await TST.setActiveTrainer(M.store, id);
    let p = (await M.store.loadProfile(id)).profile, a = await TRC.activeTrophy(M.store, await TST.listTrainers(M.store)), r = await TC.readTrophies(M.store);
    if (TR.shownTrophy(p) !== null || a.trophy !== null || p.card.trophy !== 'tower_master' || r.stored !== 'tower_master') bad.push('unearned stored ' + J([a, p.card]));
    const hub = makeHub(); hub.setData(hubData()); hub.goto('trophies'); hub.apps.trophies.setData(r);
    if (hub.apps.trophies.state().shown !== null || caseOf(hub).cells.some((c) => c.shown)) bad.push('case shows it');
    const id2 = await trainerWith(M, 'BOB', (q) => { someRecord(q); q.card.trophy = 'win_1'; });
    await M.store.resetRecord(id2);
    p = (await M.store.loadProfile(id2)).profile;
    if (TR.shownTrophy(p) !== null || p.card.trophy !== 'win_1') bad.push('after reset ' + J(p.card));
    p.stats.wins = 1; p.stats.byFormat['3v3'].w = 1; await M.store.saveProfile(p);
    if (TR.shownTrophy((await M.store.loadProfile(id2)).profile) !== 'win_1') bad.push('earned again');
    return bad.length ? J(bad) : true;
  } finally { await M.done(); }
});

/* ================================================================================================ W: words */
await check('W1 every text of the case fits its room in the ROM font (trophies_screen.js measure: each of the 24 highlighted, nothing / some / all earned, every outcome) and every message line fits the message box', () => {
  const bad = [], s = screen.app('trophies'), f = screen.frame();
  const look = (hub, what) => { const v = hub.view(); for (const t of s.measure(f, v)) if (t.cut || (t.max !== null && t.px > t.max)) bad.push(what + ' ' + t.what + ' "' + t.s + '" ' + t.px + '>' + t.max); for (const w of screen.widths(v)) if (w.px > w.max) bad.push(what + ' ' + w.what + ' ' + w.px + '>' + w.max); };
  for (const [facts, stored] of [[NO_FACTS, null], [SOME_FACTS, 'tower_gate'], [ALL_FACTS, 'achiever']]) {
    for (const ro of [false, true]) {
      const hub = makeHub(); hub.setData(hubData()); hub.goto('trophies'); hub.apps.trophies.setData(ready(facts, stored, { readOnly: ro }));
      for (let i = 0; i < 24; i++) { hub.pointer({ kind: 'move', ...centre(i) }); look(hub, IDS[i]); }
    }
  }
  const lines = [TH.WORDS.loading, TH.WORDS.none, TH.WORDS.unavailable, TH.WORDS.locked, TH.WORDS.readOnly, TH.WORDS.saving, TH.WORDS.shown, TH.WORDS.off, ...Object.values(TH.WORDS.failed)].flat()
    .concat(Object.values(TH.WORDS.keys), TR.TROPHIES.map((t) => t.rule), TR.TROPHIES.filter((t) => t.need > 1).map((t) => TH.WORDS.so(t.need - 1, t.need)));
  for (const l of lines) if (screen.measure(l) > screen.msgPx) bad.push('message "' + l + '" ' + screen.measure(l) + '>' + screen.msgPx);
  return bad.length ? J(bad.slice(0, 12)) : true;
});
await check('W2 the card\'s slot words fit the message box for every trophy ("Your trophy: <name>.", and the keys line)', () => {
  const bad = [];
  for (const t of TR.TROPHIES) { const l = 'Your trophy: ' + t.name + '.'; if (screen.measure(l) > screen.msgPx) bad.push(l); }
  for (const l of [TRH.WORDS.trophyNone, TRH.WORDS.trophyKeys]) if (screen.measure(l) > screen.msgPx) bad.push(l);
  for (const t of TR.TROPHIES) { const hub = cardHub(t.id); hub.press('left'); if (J(hub.view().msg) !== J(['Your trophy: ' + t.name + '.', TRH.WORDS.trophyKeys])) bad.push(t.id + ' ' + J(hub.view().msg)); }
  return bad.length ? J(bad) : true;
});

/* ================================================================================================ G: pictures */
const shots = {};
let PNG = null;
if (SHOTS) PNG = await import(pathToFileURL(path.join(root, 'tools', 'arena_png.mjs')).href);
function shoot(name, hub) {
  const fr = screen.render(hub.view());
  if (fr.fault) throw new Error(name + ' ' + J(fr.fault));
  shots[name] = fnv(fr.rgba);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); PNG.writePNG(path.join(SHOTS, String(Object.keys(shots).length).padStart(2, '0') + '-' + name + '.png'), 240, 160, fr.rgba); }
}
await check('G1 every screen draws without a fault: the card with a trophy, its slot focused, the empty slot; the case loading / none / some earned / a refusal / saving / shown / all earned', () => {
  let hub = cardHub('tower_master'); shoot('card-trophy', hub); hub.press('left'); shoot('card-trophy-focus', hub);
  shoot('confirm-update', confirmHub('back', 'tower_master'));
  hub = cardHub(null); hub.press('left'); shoot('card-empty-slot', hub);
  hub.press('a'); shoot('case-loading', hub);
  const h2 = makeHub(); h2.setData(hubData()); h2.goto('trophies'); h2.apps.trophies.setData({ state: 'none' }); shoot('case-none', h2);
  hub.apps.trophies.setData(ready(SOME_FACTS, 'tower_gate')); shoot('case-some', hub);
  armCase(hub);
  hub.pointer({ kind: 'click', ...centre(IDS.indexOf('tower_floors')) }); shoot('case-refused', hub);
  hub.pointer({ kind: 'click', ...centre(IDS.indexOf('online_win')) }); shoot('case-saving', hub);
  hub.apps.trophies.saved({ ok: true, trophy: 'online_win' }); shoot('case-shown', hub);
  hub.apps.trophies.setData(ready(ALL_FACTS, 'achiever')); hub.press('right'); shoot('case-all', hub);
  return hub.faults().length ? J(hub.faults()) : true;
});
await check('G2 the pictures are the ones the ROM gave when they were looked at (trophies.golden.json: hashes only)', () => {
  if (UPDATE) {
    fs.writeFileSync(GOLDEN, JSON.stringify({ note: 'tools/pokemonarena_trophies_test.mjs --update: FNV-1a hashes of each trophy\'s ROM item name and decoded ROM icon, and of the trophy screens rendered from the ROM. Hashes and item indexes only, never names or pixels.', items: art, shots }, null, 2) + '\n');
    console.log('wrote', GOLDEN);
    golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  }
  const want = golden.shots || {};
  const off = Object.keys(shots).filter((k) => want[k] !== shots[k]);
  return !off.length && Object.keys(want).length === Object.keys(shots).length && Object.values(want).every((h) => /^[0-9a-f]{8}$/.test(h)) ? true : J(off);
});

const failed = results.filter((r) => !r.ok);
console.log((failed.length ? 'FAILED: ' : 'OK: ') + (results.length - failed.length) + ' passed, ' + failed.length + ' failed (trophies) in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
process.exit(failed.length ? 1 : 0);
