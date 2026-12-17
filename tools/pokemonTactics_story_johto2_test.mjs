// tools/pokemonTactics_story_johto2_test.mjs -- JOHTO'S STORY, PART 2 (story.part.johto-2.json): after Falkner through Jasmine -- Route 32, Union
// Cave, Slowpoke Well, Bugsy, the Azalea rival, Ilex Forest (Farfetch'd, HM Cut, the Kimono girl; Celebi as an optional side chapter), Route 34 and
// the friend's battle, Goldenrod (Radio Quiz, Whitney, Plainbadge, the Squirtbottle), Routes 35-36 / National Park, Sudowoodo, Ecruteak (the
// Dance Theater Rocket, HM Surf), the Burned Tower (Eusine, the rival, the three beasts), Morty, Routes 38-39, Olivine (the rival, HM Strength, the
// Lighthouse, Amphy), Routes 40-41, Cianwood (Eusine's battle, the Secret Potion, Chuck, HM Fly) and Jasmine -- every beat the ROM's own script.
//   1. the part conforms (story_parts.js checkPart), applies on top of the zone's story at its pinned seam, and the result is a BeatFile;
//   2. every beat's ROM script statically walked: every command decodes (the hack's 0xED and the callnative targets this stretch meets included),
//      every line decodes, every movement ends; the researched first lines are at their ROM offsets (numbers only, never the text);
//   3. every stage of the part loads from its ROM map (the stage builder), its trainers the ROM's; the rival stages carry the three starters' ids;
//   4. the rival meetings for each starter: the ROM script's own pick (var 0x4023) hands the trainer the manifest names;
//   5. the story PLAYED as a player from a Johto save at Falkner to the end (tools/pokemonTactics_story_autoplay.mjs): every chapter, every beat
//      seen, every stage won, no command the VM does not know, the PNGs written at each chapter (TACTICS_SHOTS, else the scratch folder);
//   6. every Johto save (stages won 6 .. all) CONTINUEs onto the story settled at its place;
//   7. (TACTICS_BROWSER=1) the page, 390x844, headless and muted: a save at the start of each chapter CONTINUEd on the page lands on the same scene,
//      beats, ROM vars and picture as Node; the first beat of the chapter played there by Node's recorded presses, compared again; screenshots.
//   node tools/pokemonTactics_story_johto2_test.mjs      TACTICS_PORT=22000 TACTICS_CDP=22500 TACTICS_BROWSER=1 node tools/pokemonTactics_story_johto2_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, tfile, fnv, outDir, J, startServer, stopServer, reapLeaks, sleep, BASE, CDP0 } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, beatFile, walkScript, storyWithParts, JOHTO } from './pokemonTactics_story_lib.mjs';
import { createAutoplay } from './pokemonTactics_story_autoplay.mjs';

const c = makeCounter('story johto 2');
const { OPS_EMER } = await tmod('script_ops_emer.js');
const SC = await tmod('story_contract.js');
const P = await tmod('progress.js');
const { checkPart } = await tmod('story_parts.js');
const { mapConnections } = await tmod('town.js');
const { textScreens } = await tmod('scene_screen.js');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const shots = process.env.TACTICS_SHOTS || outDir('story-johto2');
const t0 = Date.now();

const STARTER0 = 155;   // the Cyndaquil run (the zone's own test covers the three starters' openings)

// 1. the part
const SM = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
c.eq(SM.regions.johto.parts[0], 'story.part.johto-2.json', 'story.manifest.json names the part for Johto, first (the later parts follow it)', J(SM.regions.johto.parts));
const part = JSON.parse(fs.readFileSync(tfile('story.part.johto-2.json'), 'utf8'));
c.eq(checkPart(part), [], 'story.part.johto-2.json conforms to the part shape');
c.eq([part.zone, part.after], ['johto', { stage: 'violet-gym', chapter: 'violet' }], 'the part continues Johto after Falkner\'s stage and the Violet chapter');
const own = beatFile(JOHTO);
const ap = await storyWithParts(SM, { [JOHTO]: own });
const bf = ap.beatFiles[JOHTO];
c.eq(SC.checkBeatFile(bf), [], 'the Johto story with the part applied is a BeatFile');
c.eq(bf.chapters.slice(0, own.chapters.length + part.chapters.length).map((ch) => ch.id), [...own.chapters, ...part.chapters].map((ch) => ch.id), 'every chapter of the part follows the zone\'s own (the later parts after it)');
c.eq(part.chapters[0].requires, ['violet'], 'the part\'s first chapter waits for Violet');
const G = await buildJohtoGame({ parts: true });
const R = G.regions[JOHTO], M = R.storyMode, rom = R.kit.rom, W = R.world, pack = R.pack;
const PK = R.story.stages.findIndex((s) => s.id === part.stages[0].id), PEND = PK + part.stages.length;   // (story merge) the part's stages: [PK, PEND); later parts follow
c.eq([PK, R.story.stages.map((s) => s.id).slice(PK, PEND)], [SM.regions.johto.stages.length, part.stages.map((s) => s.id)], 'the game has the part\'s stages after the zone\'s own, in the story\'s order');
c.eq(M.B.chapters.map((ch) => ch.id), bf.chapters.map((ch) => ch.id), 'the game plays the applied chapters');

// 2. every beat's script, walked; the researched lines at their offsets
const names = { player: 'PLAYER', rival: 'RIVAL', str: ['', '', ''] };
const LINES = {   // beat -> ROM offsets from the chapter research: a line its script shows, or a command of its script (numbers only)
  'miracle-seed': [0x37b9a7], 'r32-north': [0x37b6b4], 'grotto-friend': [0x37c6d0], 'slowpoke-tail': [0x37b7f3], 'r32-south': [0x37b621], 'r32-cave': [0x37b778],
  'union-north': [0x38e254], 'union-south': [0x38e285], route33: [0x37c978], kurt: [0x3a32c0], 'slowpoke-well': [0x38f0b9, 0x38f129], 'kurt-balls': [0x3a2dcc],
  bugsy: [0x3ad2fc, 0x3ad40f], 'azalea-rival': [0x384487, 0x384570], farfetchd: [0x38cea1], 'hm-cut': [0x38d627], 'ilex-wayne': [0x38d0d3], 'kimono-ilex': [0x38d27d],
  'celebi-sound': [0x3a3767], 'gs-ball': [0x38491d], celebi: [0x38d153], 'r34-gate': [0x39b56f], 'r34-mid': [0x37cc3c], 'r34-friend': [0x37d5cd, 0x37d765],
  daycare: [0x3ae3c4], 'r34-north': [0x37cc9e], 'elm-goldenrod': [0x384b8f], 'radio-quiz': [0x3b41fd, 0x3b40d1], whitney: [0x3b184a], 'whitney-cry': [0x3b17ba],
  plainbadge: [0x3b175b], 'friend-goldenrod': [0x385b38], squirtbottle: [0x3b1f02], 'bike-shop': [0x3b328f], 'r35-south': [0x37d8ef], 'national-park': [0x39c954],
  sudowoodo: [0x37e13d, 0x37e2eb], route37: [0x37ec6c], 'dance-rocket': [0x39df2d], 'dance-grunt': [0x39e104, 0x39e1f2], surf: [0x39e5a5, 0x39e621],
  eusine: [0x394233], 'bt-rival': [0x394587, 0x3946af], beasts: [0x394b0a], morty: [0x3a825e, 0x3a8435], 'friend-ecruteak': [0x38677c], 'olivine-rival': [0x386afd],
  'friend-olivine': [0x38725b], strength: [0x3a1f64], amphy: [0x3a0e20, 0x3a0f07], 'cianwood-eusine': [0x387890, 0x387a24], pharmacy: [0x3bb9ea, 0x3bba8d],
  chuck: [0x3bbd83], fly: [0x387543], 'amphy-cured': [0x3a0fd9, 0x3a1156], 'jasmine-gym-1': [0x3a1421], 'jasmine-gym-2': [0x3a1600], jasmine: [0x3a1abc, 0x3a1c38],
};
const stageIds = new Set(R.story.stages.map((s) => s.id));
let beats = 0, cmds = 0, lines = 0;
for (const ch of part.chapters) {
  for (const a of ch.area || []) { let ok = true; try { W.map(a[0], a[1]); } catch (_e) { ok = false; } c.ok(ok, 'chapter ' + ch.id + ': area map ' + a.join('.') + ' is a ROM map'); }
  if (ch.start) c.ok(W.map(ch.start.map.group, ch.start.map.num).walkable(ch.start.x, ch.start.y), 'chapter ' + ch.id + ': its start tile is walkable', J(ch.start));
  for (const s of [...(ch.stages || []), ...(ch.gates || [])]) c.ok(stageIds.has(s), 'chapter ' + ch.id + ': stage ' + s + ' is a story stage');
  if (ch.node) c.ok(R.region.nodes.some((n) => n.id === ch.node), 'chapter ' + ch.id + ': its world node ' + ch.node + ' exists');
  for (const b of ch.beats) {
    beats++;
    const texts = new Set(), pcs = new Set();
    for (const t of [b.trigger, ...(b.alt || [])]) {
      const addr = M.beatScript(b, null, t);
      c.ok(addr > 0, 'beat ' + b.id + ' ' + J(t) + ': its ROM trigger has a script', addr);
      if (!(addr > 0)) continue;
      const w = walkScript(rom, OPS_EMER, addr);
      cmds += w.pcs.size; for (const q of w.pcs) pcs.add(q);
      c.eq(w.unknown.map((p) => p.toString(16) + ':' + rom[p].toString(16)), [], 'beat ' + b.id + ' ' + J(t) + ': every command reached is one the table decodes');
      for (const tx of w.texts) { texts.add(tx); const sc = textScreens(rom, OPS_EMER, tx, names); lines++; c.ok(sc.length > 0 && sc.some((s) => s.lines.some((l) => l && l.length)), 'beat ' + b.id + ': the line at ' + tx.toString(16) + ' decodes'); }
      for (const mv of w.moves) { let end = false; for (let i = 0; i < 400; i++) if (OPS_EMER.movement(rom[mv + i]).kind === 'end') { end = true; break; } c.ok(end, 'beat ' + b.id + ': movement ' + mv.toString(16) + ' ends'); }
    }
    for (const at of LINES[b.id] || []) c.ok(texts.has(at) || pcs.has(at), 'beat ' + b.id + ': the researched ROM offset 0x' + at.toString(16) + ' is a line its script shows or a command of its script', [...texts].map((x) => x.toString(16)).join(','));
    if (b.stage) c.ok(stageIds.has(b.stage), 'beat ' + b.id + ': its stage ' + b.stage + ' exists');
  }
}
console.log('beats ' + beats + ', commands reached ' + cmds + ', lines decoded ' + lines);
c.ok(beats >= 75 && lines >= 300, 'the part is the whole road Route 32 .. Jasmine (' + beats + ' beats, ' + lines + ' ROM lines)');
c.eq(Object.keys(LINES).filter((id) => !bf.chapters.some((ch) => ch.beats.some((b) => b.id === id))), [], 'every researched line belongs to a beat of the story');
c.eq(OPS_EMER.args(rom, 0x37d525).name, 'giveegg', 'the hack\'s command 0xED at Route 34\'s friend scene (0x37D525) decodes (the Odd Egg)');
c.eq(OPS_EMER.args(rom, 0x37d525).next, 0x37d528, '0xED is 3 bytes: the next command is the speaker close');

// 3. the stages: each built as the campaign builds it (its ROM map cut to the rect, the ROM trainers' parties, a party of four deployed)
{
  const base = PK, team = [STARTER0, 25, 16, 6].map((sp) => P.newMember(pack, sp, 30));
  part.stages.forEach((s, j) => {
    let g = null, err = null;
    try { g = R.stageGame(base + j, STARTER0, team.map((m) => ({ ...m }))); } catch (e) { err = String((e && e.message) || e); }
    c.ok(!!g && !err, 'stage ' + s.id + ': built from its ROM map ' + s.map.group + '.' + s.map.num + ' with its ROM trainers', err);
    c.ok(s.trainers.length > 0 && s.trainers.every((t) => Number.isInteger(t.id)), 'stage ' + s.id + ': its trainers are ROM trainer ids');
  });
  for (const n of part.nodes.filter((q) => q.field)) {
    const i = R.region.nodes.findIndex((q) => q.id === n.id); let g = null, err = null;
    try { g = R.wildGame(i, [{ species: 185, level: 30 }], team.map((m) => ({ ...m }))); } catch (e) { err = String((e && e.message) || e); }
    c.ok(!!g && !err, 'node ' + n.id + ': its wild field (a story script\'s static battle) is built', err);
  }
}
c.eq([part.rivals.azalea.trainer, part.rivals.burned.trainer], [[351, 625, 252], [749, 326, 253]], 'the rival meetings carry the three starters\' trainer ids (var 0x4023 = 0, 1, 2)');

// 4. the rival, per starter: the ROM's script picks the trainer the manifest names
for (const [beatId, key, vars] of [['azalea-rival', 'azalea', { 0x4058: 5 }], ['bt-rival', 'burned', { 0x405a: 2 }]]) {
  const b = bf.chapters.flatMap((ch) => ch.beats).find((q) => q.id === beatId);
  for (let i = 0; i < 3; i++) {
    const S = M.freshStory(1);
    for (const [k, v] of Object.entries(vars)) S.vars[k] = v;
    S.vars[0x4023] = i;
    const addr = M.beatScript(b, S), ce = W.map(b.map.group, b.map.num).events.coords[b.trigger.coord];
    const ow = M.town.enter(S, { map: { ...b.map }, x: ce.x, y: ce.y, dir: 'up' }, { fadeIn: false });
    let got = null;
    M.town.runHeadless(ow, S, addr, { facing: 2 }, { follow: false, battle: (w) => { if (got === null) got = w.tb && w.tb.trainer; return 'won'; } });
    c.eq(got, part.rivals[key].trainer[i], beatId + ': starter index ' + i + ' meets trainer ' + part.rivals[key].trainer[i]);
  }
}

// 4b. Strength: the boulder's own ROM script (0x3372C9) sets the use flag and names the party Pokemon (dofieldeffect 0x28); then a boulder moves
{
  const { createVm, newRec } = await tmod('script_vm.js');
  const S = { vars: {}, flags: { [0x996]: true }, items: {} }, rec = newRec(), shown = [];
  const vm = createVm({ rom, ops: OPS_EMER, state: S, rec, host: { partyMove: (mv) => (mv === 0x103 ? 0 : 6), message: (addr) => { shown.push({ addr, bufs: J(rec.bufs) }); } } });
  vm.start(0x3372c9);
  for (let n = 0; n < 40 && vm.busy(); n++) { vm.run(); if (rec.wait) vm.resume(rec.wait.kind === 'choice' ? 1 : undefined); }
  c.ok(!!S.flags[0x9b5], 'the Strength boulder script sets the use flag 0x9B5 (YES, a party Pokemon knows Strength)', J(S.flags));
  const used = shown.find((m) => m.addr === 0x3373a0);
  c.ok(!!used, 'it shows "used Strength!" (0x3373A0)', J(shown));
  c.eq(used && JSON.parse(used.bufs)[0], { nick: 0 }, 'that line names party slot 0 (STR_VAR_1 from dofieldeffect 0x28), not an empty name');
  // the push itself, in free roam on Cianwood's Gym (8.5): boulder object 7 at 10,4; stand below it with the flag set and step up
  const d = makeDriver(G, 11, JOHTO);
  const S2 = { vars: {}, flags: { [0x996]: true }, items: {}, seen: [], log: [] };
  const ow = M.town.enter(S2, { map: { group: 8, num: 5 }, x: 10, y: 5, dir: 'up' }, { fadeIn: false });
  const b = ow.objs.find((o) => o.id === 7);
  c.eq(b && [b.x, b.y, b.gfx], [10, 4, 87], 'Cianwood Gym: Strength boulder 7 stands at 10,4 (gfx 87)');
  M.town.press(ow, S2, 'up'); c.eq([b.x, b.y], [10, 4], 'without the use flag the boulder does not move');
  S2.flags[0x9b5] = true; M.town.press(ow, S2, 'up');
  c.eq([b.x, b.y], [10, 3], 'with the use flag, walking into it pushes it one tile');
  void d;
}

// 5. played as a player, from Falkner's save to the end
const STARTER = STARTER0, K0 = PK;   // Falkner's stage won: the zone's own story done
const NEXT = (bf.chapters[bf.chapters.findIndex((ch) => ch.id === part.chapters[part.chapters.length - 1].id) + 1] || {}).id || null;   // (story merge) the next part's first chapter: the play stops there
function saveAt(k) {
  // a save in the current schema (progress.js SAVE_SCHEMA): its count is in today's stage order (an older schema's count is renumbered on load)
  const f = { v: P.SAVE_SCHEMA, kind: 'tactics.campaign', run: { starter: STARTER, roster: [P.newMember(pack, STARTER, 40)], cleared: k, at: 'newbark', bag: {}, region: 'johto' }, battle: null, at: 1 };
  return P.decodeSave(pack, JSON.stringify(f), R.story.stages.length, G.saveWorld);
}
const starts = [];   // [{ chapter, save (text), rec }]: each chapter's start, for the page
function grab(d, name) {
  const r = d.render(), colours = new Set();
  for (let i = 0; i < r.rgba.length; i += 4 * 37) colours.add((r.rgba[i] << 16) | (r.rgba[i + 1] << 8) | r.rgba[i + 2]);
  c.ok(colours.size > 3, 'picture ' + name + ' is drawn (' + colours.size + ' colours sampled)');
  writePNG(path.join(shots, 'johto2_' + name + '.png'), 480, 320, scaleRGBA(240, 160, r.rgba, 2).rgba);
}
{
  const d = makeDriver(G, 11, JOHTO);
  d.c = G.C.init({ seed: 11, saved: saveAt(K0) }); d.press('a');
  c.eq(d.S().chapterId, 'route32', 'a save at Falkner CONTINUEs onto the part\'s first chapter, Route 32');
  d.c.run.roster = [STARTER, 248, 149, 6, 130, 65].map((sp) => P.newMember(pack, sp, 60));   // a team that wins: the test is the story, not the battles
  const seenCh = []; let cards = 0;
  const AP = createAutoplay(G, d, JOHTO, bf, {
    fieldScripts: [0x336f92, 0x3372c9, 0x33708d], connections: mapConnections,
    onChapter: (cid) => {
      seenCh.push(cid);
      grab(d, 'chapter_' + String(seenCh.length).padStart(2, '0') + '_' + cid);
      if (d.c.run && ['card', 'world', 'ow'].includes(d.c.scene)) starts.push({ chapter: cid, save: P.encodeSave(d.c.run, null, 1) });
    },
    onCard: () => grab(d, 'card_' + String(++cards).padStart(2, '0')),
    onMsg: (id) => grab(d, 'msg_' + id),
  });
  const r = AP.play({ stopAt: NEXT });
  fs.writeFileSync(path.join(shots, 'johto2_autoplay.log'), r.log.join('\n') + '\n');
  c.ok(NEXT ? r.chapter === NEXT : r.done, 'the part is played to its end' + (NEXT ? ', the next part\'s first chapter (' + NEXT + ') opening' : '') + ' (the autoplay log is written beside the pictures)', r.log.slice(-6).join(' | '));
  c.eq(d.c.run.cleared, PEND, 'every stage of the story up to the part\'s end is won (' + PEND + ')');
  c.eq(seenCh, part.chapters.map((ch) => ch.id), 'every chapter of the part is played, in order');
  const seen = new Set(d.S().seen), must = part.chapters.flatMap((ch) => ch.beats).filter((b) => !b.optional).map((b) => b.id);
  c.eq(must.filter((id) => !seen.has(id)), [], 'every beat of the part that is not optional is seen');
  const order = d.S().seen.filter((id) => must.includes(id));
  for (const b of part.chapters.flatMap((ch) => ch.beats)) for (const q of b.requires || []) if (seen.has(b.id) && seen.has(q)) c.ok(order.indexOf(q) < order.indexOf(b.id) || !must.includes(q), 'beat ' + b.id + ' is seen after ' + q);
  c.eq(M.stops(), [], 'no command the VM does not know was met on the whole road');
  // the ROM's own state at the end: the four badges' flags, the field-move HMs in the bag, the leaders' flags
  const S = d.S();
  c.eq([0x994, 0x995, 0x996, 0x997, 0x998].map((f) => !!S.flags[f]), [true, true, true, true, true], 'the Hive, Plain, Fog, Storm and Mineral badge flags are set by the ROM\'s scripts');
  c.ok([0x2aa, 0x2ac, 0x2ad, 0x2ab].every((it) => (S.items[String(it)] | 0) > 0), 'Cut, Surf, Strength and Fly are in the bag, given by the ROM\'s own gift scripts', J(S.items));
  c.ok((d.c.run.roster.length | 0) >= 6, 'the party is kept through the whole road');
  d.press('select'); if (d.c.scene === 'chron') { d.tick(); grab(d, 'chronicle'); c.ok(d.view().chron.total >= 60, 'the Chronicle lists the beats seen (its EVENTS total; a page shows LOG_ROWS)', d.view().chron.total); d.press('b'); }
  console.log('played ' + seenCh.length + ' chapters, ' + r.fights + ' fights, ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

// 6. every Johto save continues, its progress kept
for (let k = K0; k <= PEND; k++) {
  const s = saveAt(k);
  c.ok(!!s, 'a Johto save of ' + k + ' stages won loads');
  const d = makeDriver(G, 11, JOHTO); d.c = G.C.init({ seed: 11, saved: s }); d.press('a');
  const S = d.S(), Wk = M.settle({ cleared: k, starter: STARTER, seed: 1 });
  c.eq([d.c.run.cleared, S.seen, S.chapterId], [k, Wk.seen, Wk.chapterId], 'cleared ' + k + ': CONTINUE keeps the progress and settles the story as settle(' + k + ') does');
  c.ok(['card', 'world', 'ow'].includes(d.c.scene), 'cleared ' + k + ': CONTINUE lands on the story or the world map', d.c.scene);
}

// 7. the page: each chapter's start CONTINUEd on the page, compared with Node; the card played through, compared again
{
  // tick0: the page's campaign frame counter when it is paused after boot (it runs real frames while booting); the world map's markers move with
  // that counter (campaign_screen.js: v.tick), so Node starts from the same count to draw the same picture
  const planOf = (st, tick0 = 0) => {
    const d = makeDriver(G, 11, JOHTO);
    d.c = G.C.init({ seed: 11, saved: P.decodeSave(pack, st.save, R.story.stages.length, G.saveWorld) });
    d.c.tick = tick0 >>> 0;
    d.rec = [];
    const checks = [];
    const mark = (name) => { checks.push({ name, at: d.rec.length, hash: fnv(d.render().rgba), scene: d.c.scene, seen: (d.S() && d.S().seen.slice()) || [], vars: d.S() ? { ...d.S().vars } : {} }); d.rec.push(['t', 0]); };
    d.press('a'); d.tick(30); mark(st.chapter + '_continue');
    if (d.c.scene === 'card') { d.card(); d.tick(10); mark(st.chapter + '_after_card'); }
    return { chapter: st.chapter, save: st.save, rec: d.rec, checks };
  };
  const plan = starts.map((st) => planOf(st));
  c.eq(plan.length, part.chapters.length, 'a save at the start of every chapter of the part (' + plan.length + ')');
  if (process.env.TACTICS_BROWSER === '1') {
    const { withBrowser } = await import('./headless_cdp.mjs');
    let srv = null;
    try {
      srv = await startServer();
      await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
        await page.setViewport(390, 844, { mobile: true, dpr: 2 });
        const H = 'window.__tacticsHub', ev = (s) => page.eval(s);
        const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=11'); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); c.eq(st, 'ready', 'browser: the page boots', await ev(`${H}.error`)); await sleep(300); };
        await boot();
        for (const p0 of plan) {
          await ev(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${J(p0.save)}); 1`);
          await boot(); await ev(`${H}.pause(true)`);
          const p = planOf({ chapter: p0.chapter, save: p0.save }, await ev(`${H}.campaign().tick`));
          let at = 0;
          for (const k of p.checks) {
            const chunk = p.rec.slice(at, k.at); at = k.at;
            for (let i = 0; i < chunk.length; i += 400) await ev(`(() => { const H = ${H}; for (const [k, v] of ${J(chunk.slice(i, i + 400))}) { if (k === 'p') H.press(v); else H.tick(v); } return 1; })()`);
            await ev(`${H}.tick(0)`);
            const got = await ev(`(() => { const H = ${H}, c = H.campaign(), z = c.run && c.run.story ? c.run.story['${JOHTO}'] : null; return { scene: c.scene, hash: H.frameHash(), seen: z ? z.seen : [], vars: z ? z.vars : {} }; })()`);
            c.eq([got.scene, got.seen], [k.scene, k.seen], 'browser ' + k.name + ': the page is in the same scene with the same beats seen as Node');
            c.eq(got.vars, JSON.parse(JSON.stringify(k.vars)), 'browser ' + k.name + ': the same ROM vars');
            c.eq(got.hash, k.hash, 'browser ' + k.name + ': the page draws the same picture as Node (frame hash)');
            await page.screenshot(path.join(shots, 'phone_johto2_' + k.name + '.png'));
          }
        }
        c.eq(page.errors.filter((e) => !/favicon/.test(e)), [], 'browser: no page errors');
      });
    } catch (e) {
      c.ok(false, 'the browser journey ran to the end', String((e && e.stack) || e));
    } finally {
      if (srv) stopServer(srv);
      reapLeaks();
    }
  }
}
console.log('screenshots: ' + shots + ', ' + Math.round((Date.now() - t0) / 1000) + ' s');
c.finish();
