// tools/pokemonTactics_trainer_test.mjs -- THE PLAYER'S TRAINER, SHARED WITH THE POKEMON ARENA ACCOUNT: trainer.js (the ROM's looks / colours / hair /
// front figures, the profile row -> `me`, the Tactics-only record), account.js (the Arena's store + trainer_store.js, unchanged), the campaign's TRAINER
// screen (title and towns), the Arena's text entry for the name, SAVE writing back to the same Arena profile (and nothing else of it), a newer build's
// profile refused, the world-map marker = the trainer's ROM walker, the battle intro's front figure; then (TACTICS_BROWSER=1) the cross-app proof in
// headless Chrome: a trainer MADE ON THE ARENA PAGE appears in Tactics, and a change made in Tactics' TRAINER screen appears in the Arena hub.
//
//   node tools/pokemonTactics_trainer_test.mjs
//   TACTICS_PORT=8560 TACTICS_CDP=9800 TACTICS_BROWSER=1 node tools/pokemonTactics_trainer_test.mjs
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: expected values are read from the ROM at run time.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, mod, tfile, root, J, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics trainer');
const rom = readRom();
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = rd(tfile('stage.manifest.json')), storyManifest = rd(tfile('story.manifest.json')), textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const TR = await tmod('trainer.js');
const { openAccount } = await tmod('account.js');
const { isLedgerText, WORDS } = await tmod('words.js');
const S = await mod('store.js');
const TS = await mod('trainer_store.js');
const { lookCode } = await mod('center_look.js');
const { trainerFront } = await mod('speciesgfx.js');
const { bitmapToRGBA } = await mod('gfxcodec.js');
const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
/** (zones) title -> NEW GAME -> (CHOOSE A STARTING ZONE: JOHTO, the first row) -> the starter under the cursor -> YES */
const newJohto = (m) => { m = G.C.press(m, 'a').model; if (m.scene === 'zone') m = G.C.press(m, 'a').model; if (m.scene === 'fmode') m = G.C.press(m, 'a').model;   /* [trackA:fainting] CASUAL */ return G.C.press(G.C.press(m, 'a').model, 'a').model; };
const { C } = G, L = G.looks;
const shots = outDir('trainer');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const snap = (m, n) => writePNG(path.join(shots, n + '.png'), 480, 320, scaleRGBA(240, 160, G.render(m).rgba, 2).rgba);
const memStore = async (name, extra = {}) => S.openStore({ adapter: S.createMemoryAdapter({ durable: true, name, ...extra }), channel: false, storage: null });

/* ------------------------------------------------------------------------------------------------ 1. the ROM's choices */
c.ok(L.avatars.length > 20 && L.avatars.every(Number.isInteger), 'the looks are the ROM\'s people (world.ow.avatars): ' + L.avatars.length);
c.ok(L.fronts.length > 20 && L.fronts.includes(L.defFront), 'the front figures are trainer_figures.js frontChoices, the default among them: ' + L.fronts.length);
c.ok(L.dyes.length > 3, 'the hair colours are look_paint.js dyes: ' + L.dyes.length);
c.eq(TR.meOf(null, L), null, 'no trainer row -> no me');
{
  const m = TR.meOf({ id: 'p1', name: 'Kris', card: { look: lookCode(L.avatars[3]), front: L.fronts[2], paint: null, hair: null } }, L);
  c.eq([m.gfx, m.front, m.name, m.look], [L.avatars[3], L.fronts[2], 'Kris', lookCode(L.avatars[3])], 'a card\'s look and front figure become me');
  const j = TR.meOf({ id: 'p1', name: 'X', card: { look: 'wzzzzzz', front: 9999, paint: 1, hair: 2 } }, L);
  c.eq([j.gfx, j.front, j.paint, j.hair], [L.avatars[0], L.defFront, null, null], 'a look / figure / colour the ROM does not have falls back (the first look, the default figure, the ROM colours)');
  const s = TR.meOf({ id: 'p1', name: 'X', card: { look: null } }, L, lookCode(L.avatars[5]));
  c.eq(s.gfx, L.avatars[5], 'a card with no look takes this browser\'s stored look (arena.avatar), as the Arena does');
}
{
  let d = TR.draftOf(null, L);
  const seen = new Set();
  for (let i = 0; i < L.avatars.length; i++) { d = TR.cycle(d, 'look', 1, L); seen.add(d.gfx); }
  c.eq(seen.size, L.avatars.length, 'LOOK steps through every ROM look and comes round');
  c.eq(TR.cycle(TR.cycle(d, 'front', 1, L), 'front', -1, L).front, d.front, 'FIGURE right then left is where it was');
  let bad = 0;
  for (const g of L.avatars) { const dd = { ...d, gfx: g }; for (const k of ['paint', 'hair']) for (let i = 0; i < 4; i++) { const n = TR.cycle(dd, k, 1, L); const r = L.resolve(g, n); if (r.paint !== n.paint || r.hair !== n.hair) bad++; } }
  c.eq(bad, 0, 'every COLOURS / HAIR step is one the look can take (look_paint.js resolve keeps it)');
}
{
  let r = TR.bumpStats(null, 'p1', true); r = TR.bumpStats(r, 'p1', false); r = TR.bumpStats(r, 'p1', true); r = TR.bumpStats(r, null, true);
  c.eq([TR.statsOf(r, 'p1'), TR.statsOf(r, null), TR.statsOf(r, 'p2')], [{ won: 2, lost: 1 }, { won: 1, lost: 0 }, { won: 0, lost: 0 }], 'the Tactics record counts per trainer');
  c.eq(TR.statsOf(TR.parseStats('{junk'), 'p1'), { won: 0, lost: 0 }, 'a record that does not parse reads as nothing');
}

/* ------------------------------------------------------------------------------------------------ 2. an Arena trainer appears; SAVE writes back, only name + card */
const store = await memStore('tactics-trainer-a');
const made = await TS.createTrainer(store, { name: 'ARENAMADE', card: { made: true, look: lookCode(L.avatars[7]), front: L.fronts[4] } });
c.ok(made.ok, 'the Arena\'s trainer_store.js makes a trainer', J(made));
{
  // give the profile things Tactics must never rewrite: a team in the box, a career record (done the Arena's way, through the store)
  const l = await store.loadProfile(made.id);
  const before = l.profile;
  const acct = await openAccount({ store });
  c.eq([acct.row() && acct.row().name, acct.row() && acct.row().id], ['ARENAMADE', made.id], 'account.js reads the ACTIVE Arena trainer');
  let m = C.init({ seed: 7 });
  m = C.setMe(m, TR.meOf(acct.row(), L), { won: 3, lost: 1 });
  c.eq([m.me.name, m.me.gfx, m.me.front], ['ARENAMADE', L.avatars[7], L.fronts[4]], 'the campaign takes the Arena trainer as me');
  c.ok(C.titleRows(m).some((r) => r.id === 'trainer'), 'the title offers TRAINER');
  // the title -> TRAINER
  const P = (a) => { const r = G.press(m, a); m = r.model; return r.effects; };
  while (C.titleRows(m)[m.cur].id !== 'trainer') P('down');
  P('a');
  let v = C.view(m);
  c.eq([v.scene, v.draft.name, v.rows.map((r) => r.id)], ['profile', 'ARENAMADE', ['name', 'look', 'paint', 'hair', 'front', 'save', 'back']], 'TRAINER opens the profile screen on the Arena trainer');
  c.eq(v.stats, ['STORY 0/' + G.story.stages.length, 'BADGES 0', 'WON 3 LOST 1'], 'the profile shows the Tactics record (story progress, [t5] badges, battles won and lost)');
  snap(m, 'n01_profile');
  // the front figure is the ROM's, pixel for pixel
  {
    const f = G.render(m).rgba, t = trainerFront(rom, L.fronts[4]), px = bitmapToRGBA(t.bitmap, t.palette, { transparent0: true });
    let diff = 0, n = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const s = (y * 64 + x) * 4; if (!px[s + 3]) continue; n++; const o = ((26 + y) * 240 + 8 + x) * 4; if (f[o] !== px[s] || f[o + 1] !== px[s + 1] || f[o + 2] !== px[s + 2]) diff++; }
    c.ok(n > 300 && diff === 0, 'the profile\'s front figure is the ROM trainer picture, every opaque pixel (' + n + ')', diff);
  }
  // NAME: the Arena's text entry
  P('up');
  c.eq(C.view(m).menu.cursor, 0, 'the cursor is on NAME');
  P('a');
  c.ok(G.entry() && G.entry().title === WORDS.yourName && G.entry().value === 'ARENAMADE' && G.entry().charset === 'name', 'A on NAME opens the Arena text entry with the name', J(G.entry()));
  snap(m, 'n02_name_entry');
  const T = (inp) => { const r = G.type(m, inp); m = r.model; return r.effects; };
  for (let i = 0; i < 12; i++) T({ key: 'backspace' });
  for (const ch of 'Tacty') T({ text: ch });
  const fxName = T({ key: 'enter' });
  c.eq([G.entry(), C.view(m).draft.name, fxName[0] && fxName[0].type], [null, 'Tacty', 'nameDone'], 'OK closes the entry and the draft takes the name');
  P('a'); for (let i = 0; i < 6; i++) P('b');
  c.eq([G.entry(), C.view(m).draft.name], [null, 'Tacty'], 'B deletes, and B on the emptied field cancels: the name stays as it was');
  // LOOK right twice, FIGURE left once
  P('down'); P('right'); P('right'); P('down'); P('down'); P('down'); P('left');
  v = C.view(m);
  const want = { look: L.avatars[(L.avatars.indexOf(L.avatars[7]) + 2) % L.avatars.length], front: L.fronts[3] };
  c.eq([v.draft.gfx, v.draft.front], [want.look, want.front], 'LOOK and FIGURE step through the ROM lists');
  snap(m, 'n03_profile_edited');
  P('down');
  const fx = P('a');
  c.ok(fx.length === 1 && fx[0].type === 'saveTrainer' && C.view(m).busy, 'SAVE asks the host to write the draft', J(fx));
  const r = await acct.save(TR.patchOf(fx[0].draft));
  c.ok(r.ok && r.changed, 'account.js writes it through trainer_store.js updateTrainer', J(r));
  m = C.saved(m, r); m = C.setMe(m, TR.meOf(acct.row(), L), { won: 3, lost: 1 });
  c.eq(C.view(m).msg, [WORDS.saved], 'the screen says SAVED');
  snap(m, 'n04_saved');
  const after = (await store.loadProfile(made.id)).profile;
  c.eq([after.trainerName, after.card.look, after.card.front], ['Tacty', lookCode(want.look), want.front], 'the Arena profile now holds the new name, look and figure');
  const keep = (p) => { const o = { ...p }; for (const k of ['rev', 'updatedAt', 'trainerName', 'card']) delete o[k]; return J(o); };
  c.eq(keep(after), keep(before), 'nothing else of the profile changed (teams, box, record, Tower, identity, settings)');
  const cardKeep = (cd) => { const o = { ...cd }; for (const k of ['look', 'front', 'paint', 'hair']) delete o[k]; return J(o); };
  c.eq(cardKeep(after.card), cardKeep(before.card), 'the card\'s other keys (made, back, partner, backgrounds) are kept');
  c.eq((await S.openStore({ adapter: store.adapter, channel: false, storage: null })).status.readOnly, false, 'the store is still a writable schema the Arena reads');
  P('a');
  c.eq(C.view(m).msg, undefined, 'A clears the message');
  P('b');
  c.eq([m.scene, C.titleRows(m)[m.cur].id], ['title', 'trainer'], 'B goes back to the title, on TRAINER');
  // the world map: TRAINER in a town, the marker is the trainer's ROM walker
  m = C.press(m, 'up').model; while (C.titleRows(m)[m.cur].id !== 'new') m = C.press(m, 'up').model;
  m = newJohto(m);
  v = C.view(m);
  c.eq([v.scene, v.marker.look && v.marker.look.gfx], ['world', want.look], 'the world-map marker is the trainer\'s look');
  {
    const plain = C.setMe(m, null);
    c.ok(J(G.render(plain).rgba.slice(0, 100)) !== null && G.render(plain).rgba.some((x, i) => x !== G.render(m).rgba[i]), 'the marker is drawn differently with and without the trainer (the lead Pokemon without)');
  }
  snap(m, 'n05_world_marker');
  // walk to Cherrygrove (a town): TRAINER is on its menu
  const NODES = G.region.nodes, cg = NODES.findIndex((n) => n.id === 'cherrygrove');
  m = { ...m, wsel: cg };
  m = C.press(m, 'a').model;
  for (let i = 0; i < 200 && m.walk; i++) m = C.tick(m).model;
  c.ok(C.menuRows(m, cg).some((r) => r.id === 'trainer'), 'a town\'s menu offers TRAINER');
  c.ok(!C.menuRows(m, NODES.findIndex((n) => n.id === 'route30')).some((r) => r.id === 'trainer'), 'a route\'s menu does not');
  m = { ...m, wmenu: { cursor: C.menuRows(m, cg).findIndex((r) => r.id === 'trainer') } };
  m = C.press(m, 'a').model;
  c.eq([m.scene, m.prof.from], ['profile', 'world'], 'TRAINER in a town opens the profile');
  c.eq(C.view(m).stats[0], 'STORY 0/' + G.story.stages.length, 'the story progress is the run\'s');
  m = C.press(m, 'b').model;
  c.eq([m.scene, !!m.wmenu], ['world', true], 'B goes back to the town menu');
  // the battle intro: the trainer's front figure beside the first PLAYER PHASE banner
  // (save schema 8) stage 1 is the friend's battle at New Bark: count it won, so Cherrygrove's first row is its stage (the rival)
  m = { ...m, run: { ...m.run, cleared: 1 }, wmenu: { cursor: 0 } };
  m = C.press(m, 'a').model;
  c.eq(m.scene, 'deploy', 'stage 2 (the rival, Cherrygrove) -> deploy');
  m = C.press(m, 'start').model;
  let intro = null;
  for (let i = 0; i < 6000 && !intro; i++) { m = C.tick(m).model; intro = C.view(m).intro || null; }
  c.eq(intro && [intro.front, intro.name], [want.front, 'Tacty'], 'the battle intro shows the trainer\'s front figure and name');
  snap(m, 'n06_battle_intro');
  {
    const f = G.render(m).rgba, t = trainerFront(rom, want.front), px = bitmapToRGBA(t.bitmap, t.palette, { transparent0: true });
    let diff = 0, n = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const s = (y * 64 + x) * 4; if (!px[s + 3]) continue; n++; const o = ((34 + y) * 240 + 6 + x) * 4; if (f[o] !== px[s] || f[o + 1] !== px[s + 1] || f[o + 2] !== px[s + 2]) diff++; }
    c.ok(n > 300 && diff === 0, 'the intro figure is the ROM picture, every opaque pixel', diff);
  }
  for (let i = 0; i < 400 && C.view(m).intro; i++) m = C.tick(m).model;
  c.eq(C.view(m).intro, undefined, 'the intro figure goes when the banner does');
  // every word the trainer screens drew: the ROM's, the ledger's, the player's name or the Arena text entry's own keys and lines
  const said = G.said(m);
  const entryWords = new Set();
  { const e = (await mod('textentry.js')).createTextEntry({ id: 'x', title: WORDS.yourName, value: '', max: 10, charset: 'name' }); for (const p of [e.view(), (e.press('select'), e.view())]) { for (const row of p.rows) for (const k of row) entryWords.add(k); for (const k of p.fn) entryWords.add(k.label); entryWords.add(p.hint); } }
  const pack = G.kit.pack, romNames = new Set([...pack.species.filter(Boolean).map((s) => s.name), ...G.region.nodes.map((n) => n.name), ...G.story.stages.map((s) => s.name)]);
  // (saves track) the map's NEXT window names the stage's last ROM trainer (class + name) and the words.js +N for the others
  for (const st of G.story.stages) for (const s0 of G.story.starters) { const ts = st.trainers(s0.species), t = ts[ts.length - 1]; if (!t) continue; const nm = [t.trainer.className, t.trainer.name].filter(Boolean).join(' '); romNames.add(nm); romNames.add(nm + ' +' + (ts.length - 1)); }
  const odd = said.filter((s) => !(isLedgerText(s) || romNames.has(s) || entryWords.has(s) || ['ARENAMADE', 'Tacty', '{CURSOR}', '{LEFT}', '{RIGHT}', '{UP}', '{LV}'].includes(s) || /^\d+\/\d+$/.test(s) || /^\d+$/.test(s) || /^[A-Za-z]$/.test(s)));
  c.eq(odd, [], 'the trainer screens draw only ROM words, ledger words, the player\'s name and the Arena text entry\'s own (' + said.length + ' strings)');
}

/* ------------------------------------------------------------------------------------------------ 3. no trainer yet: SAVE makes one (named first); a newer build's profile is refused */
{
  const st = await memStore('tactics-trainer-b');
  const acct = await openAccount({ store: st });
  c.eq(acct.row(), null, 'an empty store: no trainer');
  let m = C.init({ seed: 3 });
  const P = (a) => { const r = G.press(m, a); m = r.model; return r.effects; };
  while (C.titleRows(m)[m.cur].id !== 'trainer') P('down');
  P('a');
  c.eq([m.scene, m.prof.row, C.view(m).draft.name], ['profile', 0, ''], 'TRAINER with no trainer: an empty draft, the cursor on NAME');
  for (let i = 0; i < 5; i++) P('down');
  P('a');
  c.ok(!!G.entry(), 'SAVE with no name asks for the name first');
  for (const ch of 'Newbie') m = G.type(m, { text: ch }).model;
  const r0 = G.type(m, { key: 'enter' }); m = r0.model;
  const sv = r0.effects.find((e) => e.type === 'saveTrainer');
  c.ok(!!sv, 'the name goes in, then the save goes on', J(r0.effects));
  const res = await acct.save(TR.patchOf(sv.draft));
  c.ok(res.ok && acct.row() && acct.row().name === 'Newbie', 'a NEW Arena trainer is made and is the active one', J(res));
  const p = (await st.loadProfile(acct.row().id)).profile;
  c.eq([p.card.made, p.app, p.schemaVersion], [true, 'pokemonarena', 7], 'it is an ordinary Arena profile (schema 7, card made)');
  // a profile saved by a NEWER build: shown, never written
  const ro = { ...p, schemaVersion: 99, rev: p.rev };
  const st2 = await memStore('tactics-trainer-c');
  await st2.adapter.transact(['profiles'], 'readwrite', (tx) => tx.put('profiles', ro)); await st2.setActiveId(p.id);
  const a2 = await openAccount({ store: st2 });
  const me2 = TR.meOf(a2.row(), L);
  c.ok(me2 && me2.readOnly && a2.status.readOnly, 'a newer build\'s profile reads as read-only', J(a2.row()));
  const r2 = await a2.save({ name: 'Hacked', card: {} });
  c.eq([r2.ok, r2.code], [false, 'read-only'], 'SAVE refuses it');
  c.eq((await st2.adapter.transact(['profiles'], 'readonly', (tx) => tx.get('profiles', p.id))).trainerName, 'Newbie', 'and nothing was written');
  m = C.saved({ ...m, prof: { ...m.prof, busy: true } }, r2);
  c.eq(C.view(m).msg, [WORDS.notSaved, WORDS.readOnly], 'the screen says NOT SAVED and why');
  snap(m, 'n07_read_only');
}

/* ------------------------------------------------------------------------------------------------ 4. taps: the rows and the arrows (mobile) */
{
  let m = C.setMe(C.init({ seed: 4 }), { id: 'x', name: 'Tap', gfx: L.avatars[0], look: lookCode(L.avatars[0]), paint: null, hair: null, front: L.defFront, readOnly: false });
  while (C.titleRows(m)[m.cur].id !== 'trainer') m = C.press(m, 'down').model;
  m = C.press(m, 'a').model;
  const v = C.view(m), right = v.hits.find((h) => h.i === 1 && h.arrow === 'right'), save = v.hits.find((h) => h.i === 5 && !h.arrow);
  c.ok(right && right.w >= 24 && right.h >= 16, 'the LOOK row has a right-arrow tap area', J(right));
  m = C.pointer(m, { kind: 'click', x: right.x + 4, y: right.y + 4 }).model;
  c.eq([m.prof.row, m.prof.draft.gfx], [1, L.avatars[1]], 'a tap on the right arrow moves LOOK one step');
  const left = C.view(m).hits.find((h) => h.i === 1 && h.arrow === 'left');
  m = C.pointer(m, { kind: 'click', x: left.x + 4, y: left.y + 4 }).model;
  c.eq(m.prof.draft.gfx, L.avatars[0], 'a tap on the left arrow moves it back');
  const r = G.pointer(m, { kind: 'click', x: save.x + 4, y: save.y + 4 });
  c.ok(r.effects.some((e) => e.type === 'saveTrainer'), 'a tap on SAVE saves', J(r.effects));
}

/* ------------------------------------------------------------------------------------------------ 5. the cross-app proof in the browser */
async function browserJourney(page) {
  const H = 'window.__tacticsHub', AH = 'window.__arenaHub';
  const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78], enter: ['Enter', 'Enter', 13], back: ['Backspace', 'Backspace', 8] };
  const key = async (k) => { await page.press(...KEY[k]); await sleep(60); };
  const typeWord = async (s) => { for (const ch of s) { const up = ch.toUpperCase(); await page.press(ch, 'Key' + up, up.charCodeAt(0), 20); await sleep(50); } };
  const ev = (s) => page.eval(s);
  const shot = (n) => page.screenshot(path.join(shots, n + '.png'));
  const storeRead = () => ev(`(async () => { const S = await import('/pokemonarena/js/store.js'); const st = await S.openStore(); const out = []; for (const r of await st.listProfiles()) { if (!r || !r.id) continue; const l = await st.loadProfile(r.id); if (l.ok) out.push({ id: l.profile.id, name: l.profile.trainerName, card: l.profile.card, teams: l.profile.teams.length, schema: l.profile.schemaVersion }); } return { active: await st.getActiveId(), list: out }; })()`);
  // A. the Arena page: make a trainer there, with the Arena's own trainer_store.js
  await page.navigate(BASE + '/pokemonarena/');
  c.ok(await page.waitFor(`${AH} && ${AH}.state === 'ready'`, { timeoutMs: 120000 }).then(() => true, () => false), 'browser: the Arena hub boots');
  await ev(`(async () => { const S = await import('/pokemonarena/js/store.js'); const st = await S.openStore(); for (const r of await st.listProfiles()) if (r && r.id) await st.adapter.transact(['profiles'], 'readwrite', (tx) => tx.delete('profiles', r.id)); })()`).catch(() => {});
  const arenaLook = lookCode(L.avatars[11]), arenaFront = L.fronts[6];
  const madeId = await ev(`(async () => { const S = await import('/pokemonarena/js/store.js'); const T = await import('/pokemonarena/js/trainer_store.js'); const st = await S.openStore(); const r = await T.createTrainer(st, { name: 'ARENAMADE', card: { made: true, look: ${J(arenaLook)}, front: ${arenaFront} } }); return r.ok ? r.id : 'FAIL ' + JSON.stringify(r); })()`);
  c.ok(/^p_/.test(String(madeId)), 'browser: a trainer is made on the Arena page (trainer_store.js createTrainer)', madeId);
  // B. Tactics shows it
  await page.navigate(BASE + '/pokemonTactics/?seed=21');
  c.eq(await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 }), 'ready', 'browser: Tactics boots');
  await page.waitFor(`${H}.accountReady === true`, { timeoutMs: 20000 }).catch(() => {});
  await ev(`${H}.pause(true)`);
  const me = await ev(`${H}.me()`);
  c.eq(me && [me.id, me.name, me.look, me.front], [madeId, 'ARENAMADE', arenaLook, arenaFront], 'browser: Tactics shows the Arena trainer (name, look, front figure)', J(me));
  for (let i = 0; i < 6 && (await ev(`${H}.cview().title.menu.rows[${H}.campaign().cur].id`)) !== 'trainer'; i++) await key('down');
  await key('a');
  let cv = await ev(`${H}.cview()`);
  c.eq([cv.scene, cv.draft.name], ['profile', 'ARENAMADE'], 'browser: TRAINER opens the in-picture profile on the Arena trainer');
  await ev(`${H}.tick(1)`); await shot('b01_profile_arena_trainer');
  // C. change the name with a real keyboard in the Arena's text entry, and the look with the d-pad
  for (let i = 0; i < 6 && (await ev(`${H}.campaign().prof.row`)) !== 0; i++) await key('up');
  await key('a');
  c.ok(!!(await ev(`${H}.entry()`)), 'browser: A on NAME opens the in-picture text entry');
  await ev(`${H}.tick(1)`); await shot('b02_name_entry');
  for (let i = 0; i < 10; i++) await key('back');
  await typeWord('Tacty');
  c.eq((await ev(`${H}.entry()`)).value, 'Tacty', 'browser: a real keyboard types into it (M and N are letters there, not A and B)');
  await key('enter');
  c.eq([await ev(`${H}.entry()`), (await ev(`${H}.cview()`)).draft.name], [null, 'Tacty'], 'browser: Enter is OK');
  await key('down'); await key('right');
  const newGfx = (await ev(`${H}.cview()`)).draft.gfx;
  c.eq(newGfx, L.avatars[12], 'browser: LOOK right steps to the next ROM look');
  for (let i = 0; i < 6 && (await ev(`${H}.campaign().prof.row`)) !== 5; i++) await key('down');
  await key('a');
  c.ok(await page.waitFor(`${H}.lastTrainerSave && ${H}.lastTrainerSave.ok`, { timeoutMs: 15000 }).then(() => true, () => false), 'browser: SAVE writes the Arena profile', J(await ev(`${H}.lastTrainerSave`)));
  await ev(`${H}.tick(1)`); await shot('b03_saved');
  const db = await storeRead();
  const row = db.list.find((p) => p.id === madeId);
  c.eq(row && [row.name, row.card.look, row.card.front, row.schema, db.active], ['Tacty', lookCode(newGfx), arenaFront, 7, madeId], 'browser: the Arena store holds the change (same profile, schema 7, still active)', J(db));
  c.eq(await ev(`localStorage.getItem('arena.avatar')`), lookCode(newGfx), 'browser: the Arena\'s own look copy (arena.avatar) follows');
  // D. the Arena hub shows it
  await key('a'); await key('b');
  await page.navigate(BASE + '/pokemonarena/');
  await page.waitFor(`${AH} && ${AH}.state === 'ready' && ${AH}.data !== undefined`, { timeoutMs: 120000 }).catch(() => {});
  const hub = await ev(`(${AH}.data.profiles || []).map((p) => ({ id: p.id, name: p.name, look: p.card && p.card.look }))`);
  c.ok(hub.some((p) => p.id === madeId && p.name === 'Tacty' && p.look === lookCode(newGfx)), 'browser: the Arena hub shows the name and look changed in Tactics', J(hub));
  await shot('b04_arena_hub_after');
  // E. on the phone: the world-map marker, a tap on the TRAINER arrows
  await page.navigate(BASE + '/pokemonTactics/?seed=22');
  await page.waitFor(`${H} && ${H}.state === 'ready' && ${H}.accountReady === true`, { timeoutMs: 120000 }).catch(() => {});
  await ev(`${H}.pause(true)`);
  c.eq((await ev(`${H}.me()`)).name, 'Tacty', 'browser: back in Tactics, the saved name is the trainer');
  for (let i = 0; i < 6 && (await ev(`${H}.cview().title.menu.rows[${H}.campaign().cur].id`)) !== 'trainer'; i++) await key('down');
  await key('a');
  const hits = (await ev(`${H}.cview()`)).hits, rt = hits.find((h) => h.i === 4 && h.arrow === 'right');
  const rect = await ev(`(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
  const f0 = (await ev(`${H}.cview()`)).draft.front;
  await page.tap(rect.x + ((rt.x + rt.w / 2) / 240) * rect.w, rect.y + ((rt.y + rt.h / 2) / 160) * rect.h);
  await sleep(150);
  const f1 = (await ev(`${H}.cview()`)).draft.front;
  c.ok(f1 !== f0, 'browser: a finger tap on FIGURE\'s right arrow changes the figure', J([f0, f1]));
  c.ok((rt.w / 240) * rect.w >= 40, 'browser: the arrow tap area is at least 40 CSS px wide on a 390 px phone', (rt.w / 240) * rect.w);
  await ev(`${H}.tick(1)`); await shot('b05_phone_tap_figure');
  await key('b');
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
console.log('screenshots: ' + shots);
c.finish();
