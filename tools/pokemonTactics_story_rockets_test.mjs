// tools/pokemonTactics_story_rockets_test.mjs -- JOHTO'S STORY, THE ROCKETS' SPAN (story.part.johto-rockets.json): Mahogany Town, Route 43 and the
// Lake of Rage (the red Gyarados, Lance), the Rocket Hideout under the souvenir shop (Petrel, the Murkrow, Ariana's two-on-one, the Electrodes, HM
// Whirlpool), Pryce and the Glacierbadge, the Radio Tower takeover (Elm's call, the fake Director, the Underground and its warehouse, the rival, the
// real Director's Card Key, Proton, Ariana, Archer, the wing and the Mega Ring), Route 44, the Ice Path and the friend's battle, Clair, the Dragon's
// Den, the Elder's quiz and the Risingbadge -- every beat SoulGold's own script on SoulGold's own map. (The Elder's optional Dratini gift is left out:
// its script calls native code 0x0A2380E5 whose inline arguments are not measured, so the VM cannot step past it.)
//   1. the part conforms (story_parts.js checkPart), merges after the zone's story ('@prev'), and the result is a BeatFile;
//   2. every beat's ROM script statically walked: every command decodes (the hack's 0xE3 dynmultichoice included), every line decodes, every movement
//      ends; the researched ROM offsets (the chapter research's script / text addresses: numbers only, never the text) are lines or commands of the beat;
//   3. every stage of the part loads from its ROM map with its ROM trainers, and every foe stands where the deployed party can reach it (walking, or a
//      Flying / Water unit on the water: the battle grid's own step rule); the Blackthorn Gym's `open` cells are exactly the cells the Gym's own
//      floor-puzzle scripts open (setmetatile ... 0);
//   4. the ROM's picks: the Underground rival's trainer for each starter (var 0x4023), Pryce's trainer for each badge count (the Chuck / Jasmine flags);
//   5. the span PLAYED as a player (tools/pokemonTactics_story_autoplay.mjs) from a Johto save at the span's first stage to its end: every chapter,
//      every beat that is not optional seen, every stage won, no command the VM does not know; the ROM's own state at the end (badges, the Rocket
//      vars, the key items); PNGs at each chapter (TACTICS_SHOTS, else the scratch folder);
//   6. every Johto save of the span (stages won K0 .. all) CONTINUEs onto the story settled at its place;
//   7. (TACTICS_BROWSER=1) the page, 390x844, headless and muted: a save at the start of each chapter CONTINUEd on the page lands on the same scene,
//      beats, ROM vars and picture as Node.
// The span before this one (Falkner .. Jasmine) is another part file: a save here holds what that span's ROM scripts give (HMs Cut / Fly / Surf /
// Strength, the five badges' flags, the friend's var after Jasmine) -- the play gives them only when the story merged here did not already.
//   node tools/pokemonTactics_story_rockets_test.mjs      TACTICS_PORT=26000 TACTICS_CDP=26500 TACTICS_BROWSER=1 node tools/pokemonTactics_story_rockets_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, tfile, fnv, outDir, J, startServer, stopServer, reapLeaks, sleep, BASE, CDP0 } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, beatFile, walkScript, mergedStory, JOHTO } from './pokemonTactics_story_lib.mjs';
import { createAutoplay } from './pokemonTactics_story_autoplay.mjs';

const c = makeCounter('story johto rockets');
const { OPS_EMER } = await tmod('script_ops_emer.js');
const SC = await tmod('story_contract.js');
const P = await tmod('progress.js');
const { checkPart } = await tmod('story_parts.js');
const { mapConnections } = await tmod('town.js');
const { textScreens } = await tmod('scene_screen.js');
const { DIRS, stepTo } = await tmod('terrain.js');
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const shots = process.env.TACTICS_SHOTS || outDir('story-rockets');
const t0 = Date.now();
const STARTER = 155;
const PART = 'story.part.johto-rockets.json';

// 1. the part
const SM = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
c.ok(SM.regions.johto.parts.includes(PART), 'story.manifest.json names the part for Johto', J(SM.regions.johto.parts));
const part = JSON.parse(fs.readFileSync(tfile(PART), 'utf8'));
c.eq(checkPart(part), [], PART + ' conforms to the part shape');
c.eq([part.zone, part.part, part.order], ['johto', 'johto-rockets', 30], 'the part is Johto\'s, placed at order 30 (after the spans before Mahogany)');
c.eq(part.chapters[0].requires, ['@prev'], 'its first chapter waits for whatever chapter the story has before it');
const own = beatFile(JOHTO);
const ms = await mergedStory(SM, { [JOHTO]: own });
const bf = ms.beatFiles[JOHTO];
c.ok((ms.merged[JOHTO] || []).includes('johto-rockets'), 'the part merges onto the Johto story', J(ms.merged));
c.eq(SC.checkBeatFile(bf), [], 'the Johto story with the parts merged is a BeatFile');
const at = bf.chapters.findIndex((ch) => ch.id === part.chapters[0].id);
c.eq(bf.chapters.slice(at, at + part.chapters.length).map((ch) => ch.id), part.chapters.map((ch) => ch.id), 'the part\'s chapters follow the story before it, in the part\'s order');
c.eq(bf.chapters[at].requires, [bf.chapters[at - 1].id], 'the first chapter\'s \'@prev\' is the chapter before it (' + bf.chapters[at - 1].id + ')');
const G = await buildJohtoGame({ parts: true });
const R = G.regions[JOHTO], M = R.storyMode, rom = R.kit.rom, W = R.world, pack = R.pack;
const K0 = R.story.stages.findIndex((s) => s.id === part.stages[0].id), KEND = K0 + part.stages.length;   // (story merge) the span's stages: [K0, KEND)
const NEXT = (bf.chapters[bf.chapters.findIndex((ch) => ch.id === part.chapters[part.chapters.length - 1].id) + 1] || {}).id || null;   // (story merge) the next part's first chapter: the play stops there
c.eq(R.story.stages.map((s) => s.id).slice(K0, K0 + part.stages.length), part.stages.map((s) => s.id), 'the game has the part\'s stages in the story\'s order');
c.eq(M.B.chapters.map((ch) => ch.id), bf.chapters.map((ch) => ch.id), 'the game plays the merged chapters');

// 2. every beat's script, walked; the researched ROM offsets
const names = { player: 'PLAYER', rival: 'RIVAL', str: ['', '', ''] };
const LINES = {   // beat -> ROM offsets from the chapter research (j3): a line its script shows, or a command of its script (numbers only)
  'mahogany-arrive': [0x387ca2], ragecandybar: [0x387f3d], 'r43-toll': [0x39d105], 'red-gyarados': [0x39372e], 'lance-lake': [0x3934a1, 0x393709],
  'souvenir-shop': [0x3bd4d9, 0x3bd4f7], 'hideout-alarm': [0x3cac74], 'hideout-switch': [0x3caffe], 'hideout-lance-heal': [0x3cc223],
  'hideout-passwords': [0x3cc625], 'hideout-rival': [0x3cc983], 'hideout-password-1': [0x3cd23c], 'hideout-password-2': [0x3cd38e], 'hideout-password-door': [0x3cc7e7, 0x3cc820],
  'petrel-hideout': [0x3ccd6e, 0x3ccfe6], 'murkrow-1': [0x3cd157], 'hideout-door': [0x3cd1b1], 'ariana-hideout': [0x3cb4a3, 0x3cb61e, 0x3cbbab],
  'lance-electrodes': [0x3cbe54], 'lance-whirlpool': [0x3cbe72], pryce: [0x3bc94a, 0x3bca73, 0x3bcafb], 'elm-radio-call': [0x388242],
  'goldenrod-rockets': [0x385387], 'radio-1f': [0x3b499d], 'fake-director': [0x3b74c8, 0x3b74e6], 'underground-stranger': [0x3af10b],
  'underground-door': [0x3afab9], 'underground-rival': [0x3b05ce, 0x3b06b1, 0x3b071a], 'director-card-key': [0x3b115f], 'card-key-slot': [0x3b6784],
  proton: [0x3b6db8], 'ariana-radio': [0x3b780a], archer: [0x3b89b5, 0x3b8afd, 0x3b8bf1, 0x3b87e0], 'ice-path-friend': [0x38c8af, 0x38c9b9],
  'ice-path-kimono': [0x38c534], 'den-guard': [0x3888b4], clair: [0x3be663, 0x3be744, 0x3be77c], 'elder-quiz': [0x392596, 0x392b14, 0x392bdb],
  'clair-apology': [0x391a75],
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
    for (const a of LINES[b.id] || []) c.ok(texts.has(a) || pcs.has(a), 'beat ' + b.id + ': the researched ROM offset 0x' + a.toString(16) + ' is a line its script shows or a command of its script', [...texts].map((x) => x.toString(16)).join(','));
    if (b.stage) c.ok(stageIds.has(b.stage), 'beat ' + b.id + ': its stage ' + b.stage + ' exists');
  }
}
console.log('beats ' + beats + ', commands reached ' + cmds + ', lines decoded ' + lines);
c.ok(beats >= 100 && lines >= 300, 'the part is the whole road Mahogany .. the Dragon\'s Den (' + beats + ' beats, ' + lines + ' ROM lines)');
c.eq(Object.keys(LINES).filter((id) => !part.chapters.some((ch) => ch.beats.some((b) => b.id === id))), [], 'every researched beat is a beat of the part');
{
  const e3 = OPS_EMER.args(rom, 0x3b85a4);
  c.eq(e3 && e3.name, 'dynmultichoice', 'the hack\'s command 0xE3 after the Director\'s thanks (0x3B85A4) decodes as the expansion\'s dynmultichoice');
  c.eq(e3 && [e3.next - 0x3b85a4, e3.a[7]], [20, [0x3b8cd9, 0x3b8ce6]], '0xE3 there is 20 bytes, and its two rows are the ROM\'s two wing names (0x3B8CD9, 0x3B8CE6)');
}

// 3. the stages: built as the campaign builds them; every foe reachable by the deployed party (the grid's own step rule)
{
  const team = [STARTER, 248, 149, 6].map((sp) => P.newMember(pack, sp, 50));
  part.stages.forEach((s, j) => {
    let g = null, err = null;
    try { g = R.stageGame(K0 + j, STARTER, team.map((m) => ({ ...m }))); } catch (e) { err = String((e && e.message) || e); }
    c.ok(!!g && !err, 'stage ' + s.id + ': built from its ROM map ' + s.map.group + '.' + s.map.num + ' with its ROM trainers', err);
    c.ok(s.trainers.length > 0 && s.trainers.every((t) => Number.isInteger(t.id)), 'stage ' + s.id + ': its trainers are ROM trainer ids');
    if (!g) return;
    const st = g.tactics.begin(1).sim, t = st.terrain, w = t.w, me = st.units.filter((u) => u.side === 0), foes = st.units.filter((u) => u.side === 1);
    const seen = new Set(me.map((u) => u.cell)), q = [...seen];
    while (q.length) { const a = q.shift(); for (const u of me) for (const dir of DIRS) { const r = stepTo(t, u, a, dir); if (r && !seen.has(r.to)) { seen.add(r.to); q.push(r.to); } } }
    const far = foes.filter((f) => !seen.has(f.cell) && ![f.cell - 1, f.cell + 1, f.cell - w, f.cell + w].some((x) => seen.has(x)));
    c.eq(far.map((f) => f.species + '@' + (f.cell % w + s.rect.x) + ',' + ((f.cell / w | 0) + s.rect.y)), [], 'stage ' + s.id + ': every foe (' + foes.length + ') stands where the deployed party can reach it');
  });
  // the Blackthorn Gym's floor: the `open` cells are the cells its own floor-puzzle scripts lay (setmetatile x y id 0), all of them
  const gym = part.stages.find((s) => s.id === 'blackthorn-gym'), gm = W.map(gym.map.group, gym.map.num), laid = new Set();
  for (const ce of gm.events.coords || []) { const a = (ce.script >>> 0) - 0x08000000; const wk = walkScript(rom, OPS_EMER, a); for (const pc of wk.pcs) { const dd = OPS_EMER.args(rom, pc); if (dd && dd.name === 'setmetatile' && dd.a[3] === 0) laid.add(dd.a[0] + ',' + dd.a[1]); } }
  const opened = new Set(); for (const [x, y, ww, hh] of gym.open) for (let yy = y; yy < y + hh; yy++) for (let xx = x; xx < x + ww; xx++) opened.add(xx + ',' + yy);
  c.eq([...opened].filter((k) => !laid.has(k)), [], 'the Blackthorn Gym\'s open cells are all cells its ROM floor scripts lay');
  c.eq([...laid].filter((k) => !opened.has(k)), [], 'and every cell those scripts lay is open on the grid (' + laid.size + ')');
}
c.eq(part.rivals.underground.trainer, [621, 503, 552], 'the Underground rival meeting carries the three starters\' trainer ids (var 0x4023 = 0, 1, 2)');

// 4. the ROM's picks: the Underground rival per starter; Pryce per badge count
function firstTrainer(beatId, setup) {
  const b = bf.chapters.flatMap((ch) => ch.beats).find((q) => q.id === beatId);
  const S = M.freshStory(1); setup(S);
  const addr = M.beatScript(b, S), ev = W.map(b.map.group, b.map.num).events;
  const pos = 'coord' in b.trigger ? ev.coords[b.trigger.coord] : (() => { const o = ev.objects.find((q) => q.localId === b.trigger.object); return { x: o.x, y: o.y + 1 }; })();
  const ow = M.town.enter(S, { map: { ...b.map }, x: pos.x, y: pos.y, dir: 'up' }, { fadeIn: false });
  let got = null;
  M.town.runHeadless(ow, S, addr, 'object' in b.trigger ? { talked: b.trigger.object, facing: 2 } : { facing: 2 }, { follow: false, battle: (w) => { if (got === null) got = w.tb && w.tb.trainer; return 'won'; } });
  return got;
}
for (let i = 0; i < 3; i++) c.eq(firstTrainer('underground-rival', (S) => { S.vars[0x4059] = 8; S.vars[0x4023] = i; }), part.rivals.underground.trainer[i], 'the Underground rival: starter index ' + i + ' meets trainer ' + part.rivals.underground.trainer[i]);
{
  const pryce = part.stages.find((s) => s.id === 'mahogany-gym').trainers.find((t) => t.ai === 'boss'), ids = [pryce.id, ...pryce.alias];
  const picks = [[], [0x4f4], [0x4f4, 0x4f5]].map((fl) => firstTrainer('pryce', (S) => { S.vars[0x405b] = 14; for (const f of fl) S.flags[f] = true; }));
  c.eq(picks, [546, 578, 707], 'Pryce: the ROM\'s script picks T546 / T578 / T707 by the Chuck and Jasmine flags');
  c.ok(picks.every((t) => ids.includes(t)), 'every one of those is the Mahogany Gym stage\'s leader (its id and aliases)', J(ids));
}

// 5. played as a player, from a save at the span's first stage to the end
function saveAt(k) {
  const f = { v: P.SAVE_SCHEMA /* (v3) the current order: a schema-4 save counts without the friend's stage 0 */, kind: 'tactics.campaign', run: { starter: STARTER, roster: [P.newMember(pack, STARTER, 40)], cleared: k, at: 'newbark', bag: {}, region: 'johto' }, battle: null, at: 1 };
  return P.decodeSave(pack, JSON.stringify(f), R.story.stages.length, G.saveWorld);
}
const starts = [];
function grab(d, name) {
  const r = d.render(), colours = new Set();
  for (let i = 0; i < r.rgba.length; i += 4 * 37) colours.add((r.rgba[i] << 16) | (r.rgba[i + 1] << 8) | r.rgba[i + 2]);
  c.ok(colours.size > 3, 'picture ' + name + ' is drawn (' + colours.size + ' colours sampled)');
  writePNG(path.join(shots, 'rockets_' + name + '.png'), 480, 320, scaleRGBA(240, 160, r.rgba, 2).rgba);
}
/** what the span before this one leaves in the ROM's state (its own scripts give these): set where the merged story has not already */
function priorSpan(S) {
  for (const it of [0x2aa, 0x2ab, 0x2ac, 0x2ad]) if (!((S.items[String(it)] | 0) > 0)) S.items[String(it)] = 1;   // HM Cut, Fly, Surf, Strength
  for (const f of [0x994, 0x995, 0x996, 0x997, 0x998, 0x4f4, 0x4f5]) if (!S.flags[f]) S.flags[f] = true;   // Hive .. Mineral badges; Chuck, Jasmine
  if ((S.vars[0x40de] | 0) < 9) S.vars[0x40de] = 9;                                                    // the friend's var after Jasmine's Gym
}
{
  const d = makeDriver(G, 11, JOHTO);
  d.c = G.C.init({ seed: 11, saved: saveAt(K0) }); d.press('a');
  c.eq(d.S().chapterId, part.chapters[0].id, 'a save at the span\'s first stage CONTINUEs onto its first chapter, Mahogany');
  d.c.run.roster = [STARTER, 150, 149, 130, 248, 6].map((sp) => P.newMember(pack, sp, 100));   // a team that wins: the test is the story, not the battles
  priorSpan(d.S());
  const seenCh = [];
  const AP = createAutoplay(G, d, JOHTO, M.B, {
    fieldScripts: [0x336f92, 0x3372c9, 0x33708d, 0x33788a], connections: mapConnections,
    onChapter: (cid) => {
      seenCh.push(cid);
      grab(d, 'chapter_' + String(seenCh.length).padStart(2, '0') + '_' + cid);
      if (d.c.run && ['card', 'world', 'ow'].includes(d.c.scene)) starts.push({ chapter: cid, save: P.encodeSave(d.c.run, null, 1) });
    },
    onCard: (cid) => grab(d, 'card_' + cid),
    onMsg: (id) => grab(d, 'msg_' + id),
  });
  const r = AP.play({ stopAt: NEXT });
  fs.writeFileSync(path.join(shots, 'rockets_autoplay.log'), r.log.join('\n') + '\n');
  c.ok(NEXT ? r.chapter === NEXT : r.done, 'the span is played to its end' + (NEXT ? ', the next part\'s first chapter (' + NEXT + ') opening' : '') + ' (the autoplay log is written beside the pictures)', r.log.slice(-6).join(' | '));
  c.eq(d.c.run.cleared, KEND, 'every stage of the story up to the span\'s end is won (' + KEND + ')');
  c.eq(seenCh, part.chapters.map((ch) => ch.id), 'every chapter of the part is played, in order');
  const seen = new Set(d.S().seen), must = part.chapters.flatMap((ch) => ch.beats).filter((b) => !b.optional).map((b) => b.id);
  c.eq(must.filter((id) => !seen.has(id)), [], 'every beat of the part that is not optional is seen');
  const order = d.S().seen.filter((id) => must.includes(id));
  for (const b of part.chapters.flatMap((ch) => ch.beats)) for (const q of b.requires || []) if (seen.has(b.id) && seen.has(q) && must.includes(q)) c.ok(order.indexOf(q) < order.indexOf(b.id), 'beat ' + b.id + ' is seen after ' + q);
  c.eq(M.stops(), [], 'no command the VM does not know was met on the whole road');
  // the ROM's own state at the end, set by the ROM's own scripts
  const S = d.S(), v = (k) => S.vars[k] | 0;
  c.eq([v(0x405b), v(0x4059), v(0x405f), v(0x4052), v(0x40de)], [17, 11, 5, 7, 10], 'the story vars: the Rocket chain 0x405B = 17, the Radio Tower 0x4059 = 11, Clair 0x405F = 5, the hand-off 0x4052 = 7, the friend 0x40DE = 10');
  c.eq([0x4f6, 0x4f7, 0x999].map((f) => !!S.flags[f]), [true, true, true], 'Pryce\'s and Clair\'s flags and the Glacierbadge flag are set');
  c.ok(!!S.flags[0x392], 'flag 0x392 is set: the Rockets are gone from Goldenrod and the Radio Tower');
  c.ok([691, 881, 705, 588, 583].every((it) => (S.items[String(it)] | 0) > 0), 'HM Whirlpool, the Red Scale, the Mega Ring, TM07 and TM02 are in the bag, given by the ROM\'s own scripts', J(S.items));
  c.ok((S.items['880'] | 0) + (S.items['883'] | 0) === 1, 'one wing, the one chosen at the Director\'s two-row list', J(S.items));
  d.press('select'); if (d.c.scene === 'chron') { d.tick(); grab(d, 'chronicle'); c.ok(d.view().chron.total >= 60, 'the Chronicle lists the beats seen (its EVENTS total; a page shows LOG_ROWS)', d.view().chron.total); d.press('b'); }
  console.log('played ' + seenCh.length + ' chapters, ' + r.fights + ' fights, ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

// 6. every save of the span continues, its progress kept
for (let k = K0; k <= KEND; k++) {
  const s = saveAt(k);
  c.ok(!!s, 'a Johto save of ' + k + ' stages won loads');
  const d = makeDriver(G, 11, JOHTO); d.c = G.C.init({ seed: 11, saved: s }); d.press('a');
  const S = d.S(), Wk = M.settle({ cleared: k, starter: STARTER, seed: 1 });
  c.eq([d.c.run.cleared, S.seen, S.chapterId], [k, Wk.seen, Wk.chapterId], 'cleared ' + k + ': CONTINUE keeps the progress and settles the story as settle(' + k + ') does');
  c.ok(['card', 'world', 'ow'].includes(d.c.scene), 'cleared ' + k + ': CONTINUE lands on the story or the world map', d.c.scene);
}

// 7. the page: each chapter's start CONTINUEd on the page, compared with Node
{
  // tick0: the page's campaign frame counter when it is paused after boot (it runs real frames while booting); the world map's markers move with
  // that counter (campaign_screen.js: v.tick), so Node starts from the same count to draw the same picture (as the johto-2 test does)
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
          let k0 = 0;
          for (const k of p.checks) {
            const chunk = p.rec.slice(k0, k.at); k0 = k.at;
            for (let i = 0; i < chunk.length; i += 400) await ev(`(() => { const H = ${H}; for (const [k, v] of ${J(chunk.slice(i, i + 400))}) { if (k === 'p') H.press(v); else H.tick(v); } return 1; })()`);
            await ev(`${H}.tick(0)`);
            const got = await ev(`(() => { const H = ${H}, c = H.campaign(), z = c.run && c.run.story ? c.run.story['${JOHTO}'] : null; return { scene: c.scene, hash: H.frameHash(), seen: z ? z.seen : [], vars: z ? z.vars : {} }; })()`);
            c.eq([got.scene, got.seen], [k.scene, k.seen], 'browser ' + k.name + ': the page is in the same scene with the same beats seen as Node');
            c.eq(got.vars, JSON.parse(JSON.stringify(k.vars)), 'browser ' + k.name + ': the same ROM vars');
            c.eq(got.hash, k.hash, 'browser ' + k.name + ': the page draws the same picture as Node (frame hash)');
            await page.screenshot(path.join(shots, 'phone_rockets_' + k.name + '.png'));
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
