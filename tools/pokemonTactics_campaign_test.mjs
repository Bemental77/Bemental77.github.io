// tools/pokemonTactics_campaign_test.mjs -- THE SINGLE-PLAYER CAMPAIGN (story v1): the story read from the ROM, the progression math against the ROM's
// tables, the save (round trip + corruption), every stage's sanity, a whole Node journey through the campaign state machine, the drawn words, and a
// headless-Chrome journey (new game -> choose a starter -> clear stage 1 by scripted play -> reload -> CONTINUE lands on stage 2; then a reload in the
// MIDDLE of stage 2 resumes in the middle with the same sim hash).
//
//   node tools/pokemonTactics_campaign_test.mjs                 # Node parts only
//   TACTICS_PORT=8800 TACTICS_CDP=10000 TACTICS_BROWSER=1 node tools/pokemonTactics_campaign_test.mjs     # + the browser journey
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: expected values are ids and offsets (the manifest's) or are computed from the ROM at run time.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { makePlayer, planFor } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics campaign');
const rom = readRom();
const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = rd(tfile('stage.manifest.json')), storyManifest = rd(tfile('story.manifest.json')), textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const { expAt, expGain, gainExp, evolutionAt, newMember, encodeSave, decodeSave, recruitOptions, wildRecruitOptions, starterFamilies, SAVE_SCHEMA } = await tmod('progress.js');
const { levelUpMoves } = await tmod('units.js');
const { step } = await tmod('sim.js');
const { createFoeAi } = await tmod('foe_ai.js');
const { WORDS, isLedgerText, word } = await tmod('words.js');
const { pcLines } = await tmod('catch_art.js');   // [catch]
const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
const SMJ = (await tmod('story.js')).regionManifest(storyManifest, 'johto');       // (zones) the Johto zone as a schema-1 manifest
const { story, C } = G, pack = G.kit.pack, SW = G.saveWorld;
const u16 = (o) => rom[o] | (rom[o + 1] << 8);
const u32 = (o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;

/* ------------------------------------------------------------------------------------------------ 1. the story from the ROM */
c.eq(story.starters.map((s) => s.species), SMJ.starters.species, 'the three starters are the species the lab script shows (showmonpic at each offset)');
c.ok(story.starters.every((s) => pack.species[s.species] && pack.species[s.species].name), 'each starter has a ROM name');
// the rival: the ROM's Cherrygrove script compares ONE variable with 0, 1, 2 and jumps to the three trainerbattle commands in that order
{
  const R = SMJ.rival, found = [];
  for (let o = R.introAt; o < R.introAt + 64; o++) {
    if (rom[o] === 0x21 && rom[o + 5] === 0x06) { const k = u16(o + 3), dest = u32(o + 7) - 0x08000000; found.push({ v: u16(o + 1), k, dest }); }
  }
  c.eq(found.length, 3, 'the rival script holds three compare + goto_if pairs', J(found));
  c.ok(found.length === 3 && found.every((f) => f.v === found[0].v), 'all three compare the same variable (the starter choice)');
  c.eq(found.map((f) => f.k), [0, 1, 2], 'compared with 0, 1, 2 in order');
  c.eq(found.map((f) => f.dest), R.script, 'and each jumps to its trainerbattle command (the manifest offsets)');
  R.script.forEach((o, k) => c.eq([rom[o], u16(o + 3)], [0x5c, R.trainer[k]], 'trainerbattle at ' + o + ' fights trainer ' + R.trainer[k]));
}
// (save schema 8) Johto's stage 0 is the friend's battle at New Bark; the rival is Cherrygrove's stage, CG; every later stage is one further on
const CG = story.stages.findIndex((st) => st.id === 'cherrygrove');
c.eq([story.stages[0].id, CG], ['newbark-friend', 1], 'Johto: stage 0 is the friend\'s battle at New Bark, the rival\'s Cherrygrove is stage ' + (CG + 1));
const wonFriend = (m) => ({ ...m, run: { ...m.run, cleared: Math.max(m.run.cleared, CG) } });   // the classic journeys below begin with the friend's stage won (it is fought in pokemonTactics_story_johto_test)
// each starter -> the rival's party is ONE Pokemon: the starter that is strong against the player's (the original game's rule; the ROM types decide it)
const typeOf = (sp) => pack.species[sp].types;
const { typeEffectiveness } = await import('../pokemonarena/js/tables.js');
for (const s of story.starters) {
  const tid = story.rivalFor(s.species), t = story.stages[CG].trainers(s.species)[0];
  c.eq(t.id, tid, 'starter ' + s.species + ': Cherrygrove\'s stage fights the rival trainer ' + tid);
  c.eq(t.trainer.party.length, 1, 'starter ' + s.species + ': the rival has one Pokemon');
  const rs = t.trainer.party[0].species;
  c.ok(story.starters.some((x) => x.species === rs) && rs !== s.species, 'starter ' + s.species + ': the rival holds another of the three starters (' + rs + ')');
  const typed = (a, b) => typeOf(a).some((ty) => typeOf(b).some((d) => typeEffectiveness(pack, ty, d) > 0x1000));
  c.ok(typed(rs, s.species) && !typed(s.species, rs), 'starter ' + s.species + ': the rival\'s starter is the one strong against it (ROM types)');
  c.eq(t.trainer.party[0].level, story.starters[0].level, 'starter ' + s.species + ': the rival\'s Pokemon is at the starters\' ROM level');
}
// the stage table: map, ROM section name, trainers and their ROM levels; every trainer has a ROM line
const table = [];
for (const [i, st] of story.stages.entries()) {
  for (const s of story.starters) {
    const tr = st.trainers(s.species);
    if (s !== story.starters[0] && st.entry.trainers.every((t) => t.id !== 0)) continue;
    const g = G.stageGame(i, s.species, [newMember(pack, s.species, s.level)], null, false, ['mapx']);   // [curve] the manifest's own stage (no curve; 'mapx' on: its waves); the curve's: pokemonTactics_difficulty_test.mjs
    // [genre:stage] the army is every trainer's whole party, capped by the manifest's foeCap, plus its extraWild wild Pokemon (genre_stage.js)
    const whole = tr.reduce((n, t) => n + t.trainer.party.length, 0), want = Math.min(whole, st.entry.foeCap || whole) + (st.entry.extraWild | 0);
    // [mapx:stage] a wave trainer's party is not on the map at the start (it comes in a reinforcement wave); a wild wave adds its count
    const onMap = g.units.filter((u) => u.side === 1).length, inWaves = (g.env.waves || []).reduce((n, w) => n + w.units.length, 0), wildW = (st.entry.reinforce || []).reduce((n, w) => n + (w.wild | 0), 0);
    c.ok(onMap + inWaves === want + wildW, 'stage ' + st.id + ': the foe army is every trainer\'s whole party (foeCap ' + (st.entry.foeCap || '-') + ', +' + (st.entry.extraWild | 0) + ' wild, ' + inWaves + ' in waves)', onMap + '+' + inWaves + ' vs ' + want + '+' + wildW);
    c.ok(g.units.filter((u) => u.extra).every((u) => u.wild && u.trainer === tr.length), 'stage ' + st.id + ': the extra wild Pokemon are their own group and carry a wild record');
    const placed = g.tactics.begin(1).sim.units;
    c.ok(placed.every((u) => u.cell >= 0) && new Set(placed.map((u) => u.cell)).size === placed.length, 'stage ' + st.id + ': every unit starts on its own cell');
    table.push({ stage: i + 1, id: st.id, map: st.entry.map.group + '.' + st.entry.map.num, rect: st.entry.rect, trainers: tr.map((t) => ({ id: t.id, levels: t.trainer.party.map((p) => p.level), species: t.trainer.party.map((p) => p.species) })) });
  }
  c.ok(st.name.length > 0, 'stage ' + st.id + ': the ROM map-section name decodes');
  for (const t of st.trainers(story.starters[0].species)) c.ok(t.intro.length > 0 || t.defeat.length > 0, 'stage ' + st.id + ' trainer ' + t.id + ': a ROM line was read (intro ' + t.intro.length + ', defeat ' + t.defeat.length + ' chars)');
}
console.log('STAGE TABLE (ids only):');
for (const r of table) console.log('  ' + r.stage + ' ' + r.id + ' map ' + r.map + ' rect ' + J(r.rect) + ' trainers ' + r.trainers.map((t) => t.id + ' L' + t.levels.join('/')).join(', '));

/* ------------------------------------------------------------------------------------------------ 2. progression vs the ROM tables */
{
  const sp = story.starters[1].species, row = pack.exp[pack.species[sp].growthRate];
  for (const L of [1, 5, 14, 50, 100]) c.eq(expAt(pack, sp, L), row[L], 'expAt = the ROM growth table, L' + L);
  for (const [fs2, fl] of [[story.starters[0].species, 5], [story.stages[CG + 5].trainers(sp)[2].trainer.party[2].species, 12]]) {
    const y = pack.species[fs2].expYield;
    c.eq(expGain(pack, fs2, fl), Math.floor((Math.floor((y * fl) / 7) * 3) / 2), 'expGain = floor(floor(yield*L/7)*3/2) with the ROM yield, species ' + fs2 + ' L' + fl);
  }
  const m5 = newMember(pack, sp, 5);
  c.eq(m5.exp, row[5], 'a new member starts with the EXP of its level');
  const justBelow = gainExp(pack, m5, row[6] - row[5] - 1);
  c.eq([justBelow.member.level, justBelow.levels], [5, []], 'one EXP short of the next level: no level-up');
  const exact = gainExp(pack, m5, row[6] - row[5]);
  c.eq([exact.member.level, exact.levels], [6, [6]], 'exactly the next level\'s EXP: one level-up');
  const evo = pack.species[sp].evolutions.find((e) => e.method === 1 && e.param > 0 && !e.conditions.length);
  c.ok(!!evo, 'the starter has a ROM level-up evolution');
  const pre = newMember(pack, sp, evo.param - 1), big = gainExp(pack, pre, row[evo.param] - row[evo.param - 1]);
  c.eq([big.member.level, big.member.species, big.evolved.length], [evo.param, evo.target, 1], 'reaching the ROM evolution level evolves into the ROM target');
  c.eq(evolutionAt(pack, sp, evo.param - 1), null, 'no evolution a level early');
  const want = levelUpMoves(pack, big.member.species, big.member.level).filter((m) => !levelUpMoves(pack, sp, evo.param - 1).includes(m));
  c.eq(big.learned, want, 'the moves learned are the new ones among the last four of the ROM learnset');
  const multi = gainExp(pack, newMember(pack, sp, 5), row[9] - row[5]);
  c.eq(multi.levels, [6, 7, 8, 9], 'a big gain levels up several times');
}

/* ------------------------------------------------------------------------------------------------ 3. the save */
{
  const run = { starter: 152, roster: [newMember(pack, 152, 7), newMember(pack, 16, 6)], cleared: 3, at: 'route30' };
  const battle = { kind: 'story', stage: 3, node: 'route31', deploy: [1, 0], roster: [run.roster[1], run.roster[0]], seed: 1234, commands: [{ t: 'end' }] };
  const N = story.stages.length;
  const back = decodeSave(pack, encodeSave(run, battle, 99), N, SW);
  c.eq(back && [back.run, back.battle, back.at], [run, battle, 99], 'save round trip: run + battle in progress');
  c.eq(decodeSave(pack, encodeSave(run, null, 5), N, SW).battle, null, 'save round trip: no battle');
  const enc = encodeSave(run, battle, 1);
  const corrupt = {
    'not JSON': enc.slice(0, enc.length - 7),
    'empty': '',
    'null': 'null',
    'other schema': enc.replace('"v":' + SAVE_SCHEMA, '"v":99'),
    'other kind': enc.replace('tactics.campaign', 'tactics.other'),
    'unknown species': enc.replace('"starter":152', '"starter":99999'),
    'level 0': JSON.stringify({ v: 1, kind: 'tactics.campaign', run: { ...run, roster: [{ species: 152, level: 0, exp: 0 }] }, battle: null }),
    'empty roster': JSON.stringify({ v: 1, kind: 'tactics.campaign', run: { ...run, roster: [] }, battle: null }),
    'cleared past the story': JSON.stringify({ v: 1, kind: 'tactics.campaign', run: { ...run, cleared: N + 1 }, battle: null }),
    'deploy out of range': JSON.stringify({ v: 1, kind: 'tactics.campaign', run, battle: { ...battle, deploy: [5] , roster: [run.roster[0]] } }),
    'battle ahead of progress': JSON.stringify({ v: 1, kind: 'tactics.campaign', run, battle: { ...battle, stage: 5 } }),
    'commands not a list': JSON.stringify({ v: 1, kind: 'tactics.campaign', run, battle: { ...battle, commands: 'x' } }),
  };
  for (const [k, s] of Object.entries(corrupt)) c.eq(decodeSave(pack, s, N, SW), null, 'a corrupt save is refused, never thrown on: ' + k);
}

/* ------------------------------------------------------------------------------------------------ 4. every stage: both armies can fight */
function auto(g, seed) {
  let s = g.tactics.begin(seed).sim;
  for (let guard = 0; guard < 3000 && !s.over; guard++) {
    if (s.phase === 0) {
      const u = s.units.find((x) => x.side === 0 && x.alive && !x.acted);
      if (!u) { s = step(s, { t: 'end' }, g.combat).state; continue; }
      const p = planFor(g, s, u.id);
      if (p.stop !== u.cell) s = step(s, { t: 'move', unit: u.id, to: p.stop }, g.combat).state;
      s = step(s, p.k !== null ? { t: 'fight', unit: u.id, move: p.k, target: p.tc } : { t: 'wait', unit: u.id }, g.combat).state;
    } else for (const cmd of createFoeAi({ seed }).nextCommands(s, g.combat)) { s = step(s, cmd, g.combat).state; if (s.over) break; }
  }
  return s;
}
for (const [i, st] of story.stages.entries()) {
  for (const s of story.starters) {
    const tr = st.trainers(s.species), top = Math.max(...tr.flatMap((t) => t.trainer.party.map((p) => p.level)));
    const g = G.stageGame(i, s.species, [newMember(pack, s.species, Math.max(s.level, top))]);
    const foes = g.units.filter((u) => u.side === 1), me = g.units[0];
    const idle = foes.filter((u) => !u.moves.some((m) => m.kind === 'damage' && m.pp > 0)).map((u) => u.species + ' L' + u.level);
    c.ok(foes.length - idle.length >= Math.ceil(foes.length / 2), 'stage ' + st.id + ' / ' + s.species + ': the foe army can fight (' + (foes.length - idle.length) + ' of ' + foes.length + ' foes have a usable damaging move' + (idle.length ? '; none for ' + idle.join(', ') : '') + ')');
    if (idle.length && s === story.starters[0]) console.log('  stage ' + st.id + ': foes with no M1-usable damaging move (they walk and wait): ' + idle.join(', '));
    c.ok(me.moves.some((m) => m.kind === 'damage'), 'stage ' + st.id + ' / ' + s.species + ': the starter at L' + me.level + ' has a usable damaging move');
    c.ok(foes.some((f) => me.moves.some((m) => m.kind === 'damage' && g.env.eff(m.id, f) > 0)), 'stage ' + st.id + ' / ' + s.species + ': the starter can damage at least one foe');
  }
}
{
  const wins = {};
  for (const s of story.starters) { const g = G.stageGame(CG, s.species, [newMember(pack, s.species, s.level)]); wins[s.species] = 0; for (let seed = 1; seed <= 6; seed++) if ((auto(g, seed).over || {}).winner === 0) wins[s.species]++; }
  console.log('stage 1 auto-battles won of 6 per starter: ' + J(wins));
  c.ok(Object.values(wins).every((n) => n >= 1), 'stage 1 is winnable with every starter (the scripted player wins at least one of six seeds)', J(wins));
}

/* ------------------------------------------------------------------------------------------------ 4b. recruits: no rival Pokemon, no starter family */
{
  const BARRED = starterFamilies(pack, story.starters);
  // the families from the ROM's evolution table: each starter and everything it evolves into
  const fam = (sp) => { const out = [sp]; for (let i = 0; i < out.length; i++) for (const e of pack.species[out[i]].evolutions || []) if (pack.species[e.target] && !out.includes(e.target)) out.push(e.target); return out; };
  c.ok(story.starters.every((s) => fam(s.species).length >= 3 && fam(s.species).every((x) => BARRED.has(x))), 'the barred set holds each starter and its ROM evolutions (>= 3 species each)', J([...BARRED]));
  c.eq(BARRED.size, new Set(story.starters.flatMap((s) => fam(s.species))).size, 'and nothing else');
  for (const s of story.starters) {
    const t0 = story.stages[CG].trainers(s.species);
    c.ok(t0.length === 1 && t0[0].rival === true, 'Cherrygrove (' + s.species + '): its one trainer is tagged as the rival');
    c.ok(t0[0].trainer.party.some((p) => BARRED.has(p.species)), 'the rival (' + s.species + ') carries a starter-family Pokemon (what used to be offered)', J(t0[0].trainer.party));
    c.eq(recruitOptions(t0, BARRED), [], 'Cherrygrove offers no recruit for starter ' + s.species);
    c.eq(recruitOptions(t0), [], 'and the rival is excluded even without the barred set');
  }
  let offers = 0, starterOffers = [];
  for (const s of story.starters) story.stages.forEach((st, i) => { for (const o of recruitOptions(st.trainers(s.species), BARRED)) { offers++; if (BARRED.has(o.species)) starterOffers.push([i, s.species, o.species]); } });
  c.eq(starterOffers, [], 'no stage, for any starter, offers a starter-family species');
  c.ok(offers > 0, 'the later stages still offer recruits (' + offers + ' offers over 3 starters)');
  c.eq(wildRecruitOptions([{ species: story.starters[1].species, level: 5 }, { species: 19, level: 3 }], BARRED).map((o) => o.species), [19], 'a wild battle never offers a starter-family species');
}

/* ------------------------------------------------------------------------------------------------ 4c. what is SELECTED reads at a glance (owner: "it's
   difficult to tell what is selected with the blue choice decisions"): the cursor is the ROM's own selected-button RING (the party menu's CANCEL in
   palette bank 2, its red read from the ROM at run time), and a chip under the cursor also carries the ROM {CURSOR} arrow; the fill is the STATE */
{
  const src = G.kit.ui.partyArt().cancel.selected, RED = [src[80], src[81], src[82]];
  c.ok(RED[0] > 200 && RED[1] < 80 && RED[2] < 80, 'the ROM selected-button ring colour is red', J(RED));
  const reds = (rgba, x, y, w, h) => { let n = 0; for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const o = (yy * 240 + xx) * 4; if (rgba[o] === RED[0] && rgba[o + 1] === RED[1] && rgba[o + 2] === RED[2]) n++; } return n; };
  const GR = C.CGEOM.grid, CH = C.CGEOM.chip, at = (i) => ({ x: GR.x + (i % GR.cols) * (GR.w + 4), y: GR.y + ((i / GR.cols) | 0) * GR.pitch, w: GR.w, h: GR.h });
  let w = C.init({ seed: 3 }); w = C.press(w, 'a').model; if (w.scene === 'zone') w = C.press(w, 'a').model; if (w.scene === 'fmode') w = C.press(w, 'a').model;   /* [trackA:fainting] CASUAL */ /* NEW GAME -> ZONE: JOHTO */ w = C.press(C.press(w, 'a').model, 'a').model;
  w.run.roster = [newMember(pack, story.starters[0].species, 8), newMember(pack, 16, 5), newMember(pack, 19, 5), newMember(pack, 163, 5), newMember(pack, 263, 5)];
  const dp = JSON.parse(JSON.stringify(w)); Object.assign(dp, { scene: 'deploy', pending: { kind: 'story', stage: 1, node: 1 }, deploy: [0, 1, 2, 3], cur: 4 });
  let f = G.render(dp).rgba;
  c.ok(reds(f, at(4).x, at(4).y, GR.w, GR.h) >= 2 * (GR.w + GR.h), 'DEPLOY: the cursor cell carries the ROM red ring', reds(f, at(4).x, at(4).y, GR.w, GR.h));
  c.eq([0, 1, 2, 3].map((i) => reds(f, at(i).x, at(i).y, GR.w, GR.h)), [0, 0, 0, 0], 'DEPLOY: no other cell is ringed');
  const greyOf = (rgba, i) => { const o = ((at(i).y + 10) * 240 + at(i).x + 60) * 4; return [rgba[o], rgba[o + 1], rgba[o + 2]].join(','); };
  const dp2 = JSON.parse(JSON.stringify(dp)); dp2.cur = 0; const f2 = G.render(dp2).rgba;
  // ONE SELECTION RULE (F30): the cursor's cell is the only one with the 'sel' fill; IN / OUT is a WORD on the cell, never a fill
  c.ok(greyOf(f, 4) !== greyOf(f2, 4), 'DEPLOY: the cell under the cursor has its own fill (the highlight), whatever its state', [greyOf(f, 4), greyOf(f2, 4)]);
  c.eq(greyOf(f2, 1), greyOf(f2, 4), 'DEPLOY: an IN member and an OUT member away from the cursor share one fill (the state is not a colour)');
  const dv = C.view(dp2).cells;
  c.eq(dv.map((x) => x.tag), [0, 1, 2, 3, 4].map((i) => word(i < 4 ? 'deployIn' : 'deployOut')), 'DEPLOY: each cell says IN or OUT in words');
  const begin = JSON.parse(JSON.stringify(dp)); begin.cur = 5; const fb = G.render(begin).rgba;
  c.ok(reds(fb, CH.x, CH.y, CH.w, CH.h) > 0 && reds(f, CH.x, CH.y, CH.w, CH.h) === 0, 'DEPLOY: BEGIN under the cursor is ringed, and not otherwise');
  const rc = JSON.parse(JSON.stringify(w)); Object.assign(rc, { scene: 'recruit', battle: null, recruit: { options: [{ species: 16, level: 4 }, { species: 19, level: 3 }], cursor: 1 } });
  const fr = G.render(rc).rgba;
  c.ok(reds(fr, at(1).x, at(1).y, GR.w, GR.h) > 0 && reds(fr, at(0).x, at(0).y, GR.w, GR.h) === 0 && reds(fr, CH.x, CH.y, CH.w, CH.h) === 0, 'RECRUIT: only the option under the cursor is ringed');
  c.eq(greyOf(fr, 0), greyOf(f2, 1), 'RECRUIT: an option not under the cursor has the normal fill (the same as any cell away from the cursor)');
  // the EXP screen and the items screen have no grid cursor: NEXT is the only thing A presses, so it is drawn selected (it used to look unselected)
  const gn = JSON.parse(JSON.stringify(w)); Object.assign(gn, { scene: 'gain', battle: null, gain: { rows: [{ species: story.starters[0].species, level: 9, exp: 40, up: true }] } });
  const fg = G.render(gn).rgba;
  c.ok(reds(fg, CH.x, CH.y, CH.w, CH.h) > 0 && reds(fg, at(0).x, at(0).y, GR.w, GR.h) === 0, 'EXP screen: NEXT (the only choice) is ringed, the EXP row is not', reds(fg, CH.x, CH.y, CH.w, CH.h));
  // the forecast's FIGHT / BACK: the chip under the cursor is ringed and carries the ROM arrow
  const Q = G.quick.tactics; let qm = Q.begin(7); const qp = makePlayer(G.quick);
  for (let i = 0; i < 20000 && !(qm.mode === 'forecast' && !(qm.queue && qm.queue.length) && !qm.cur); i++) { const k = qp.next(qm); if (k === null) break; qm = k === 'tick' ? Q.tick(qm).model : Q.press(qm, k).model; }
  c.eq(qm.mode, 'forecast', 'the quick battle reaches a forecast');
  if (qm.mode === 'forecast') {
    for (const mm of [qm, Q.press(qm, 'right').model]) {
      const v = Q.view(mm), fr2 = G.quick.screen.render(v).rgba, chips = v.forecast.chips;
      const on = chips.findIndex((x) => x.on), off = 1 - on;
      c.ok(on >= 0 && reds(fr2, chips[on].x, chips[on].y, chips[on].w, chips[on].h) > 0 && reds(fr2, chips[off].x, chips[off].y, chips[off].w, chips[off].h) === 0, 'FORECAST: the selected chip (' + chips[on].label + ') is ringed, the other is not');
    }
  }
}

/* ------------------------------------------------------------------------------------------------ 5. a Node journey through the campaign */
/** Tap a world-map node (its box centre) and tick until the marker arrives there. */
function walkTo(m, id) {
  const n = G.region.nodes.find((x) => x.id === id);
  m = C.pointer(m, { kind: 'click', x: n.cx, y: n.cy }).model;
  for (let i = 0; i < 400 && m.scene === 'world' && m.walk; i++) m = C.tick(m).model;
  return m;
}
function playJourney(seed, starterIdx) {
  let m = C.init({ seed });
  const P = (a) => { m = C.press(m, a).model; };
  P('a');                                                    // NEW GAME
  if (m.scene === 'zone') P('a'); if (m.scene === 'fmode') P('a');   /* [trackA:fainting] CASUAL */                            // (zones) CHOOSE A STARTING ZONE: JOHTO (the first row)
  while (m.cur !== starterIdx) P('right');
  P('a'); P('a');                                            // choose, YES
  m = wonFriend(m);
  m = walkTo(m, 'cherrygrove'); P('a');                      // the world map: walk to Cherrygrove (its menu opens on stage 1) -> deploy
  for (let g = 0; g < 20 && m.cur !== m.run.roster.length; g++) P('right');
  P('a');                                                    // BEGIN
  const st = C.stage(m), p = makePlayer(st.game);
  for (let i = 0; i < 300000 && m.scene === 'battle'; i++) { const k = p.next(m.inner); if (k === null) break; m = k === 'tick' ? C.tick(m).model : C.press(m, k).model; }
  return m;
}
let journeySeed = null, journeyStarter = null, won = null;
// (rules version 3) Cherrygrove is SURVIVE 3 TURNS: a win may come with the rival still standing (no knock-out, no EXP); the journey wants one where he
// was knocked out, so the KO-er's EXP is checked (koWin: the battle's last state has every foe down)
const koWin = (m) => !!(m.inner && m.inner.sim && m.inner.sim.units.filter((u) => u.side === 1).every((u) => !u.alive));
let anyWin = null;
for (let seed = 1; seed <= 12 && !won; seed++) for (let k = 0; k < 3 && !won; k++) { const m = playJourney(seed, k); if (m.scene !== 'lost' && m.run.cleared === CG + 1) { if (!anyWin) anyWin = m; if (koWin(m)) { won = m; journeySeed = seed; journeyStarter = k; } } }
c.ok(!!won, 'a Node journey clears stage 1 (seed ' + journeySeed + ', starter #' + journeyStarter + ')');
if (won) {
  let m = won;
  const shots = outDir('campaign');
  const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
  const snap = (n) => writePNG(path.join(shots, n + '.png'), 480, 320, scaleRGBA(240, 160, G.render(m).rgba, 2).rgba);
  c.eq(m.scene, 'story', 'after the win: the trainer\'s ROM defeat line');
  snap('n1_defeat');
  for (let i = 0; i < 40 && m.scene === 'story'; i++) m = C.press(m, 'a').model;
  c.eq(m.scene, 'gain', 'then the EXP screen');
  c.ok(m.gain.rows[0].exp > 0, 'the KO-er gained EXP', J(m.gain.rows));
  snap('n2_gain');
  // stage 1 is the RIVAL: his stolen starter never joins (HGSS gives one starter, and a trainer's Pokemon are his), so there is no recruit screen
  c.eq(m.recruit, null, 'the rival stage offers no recruit (the owner recruited "an additional Totodile" here before the fix)');
  for (let i = 0; i < 4 && m.scene !== 'world'; i++) m = C.press(m, 'a').model;      // the EXP screen (and the stage's items, if any)
  c.eq([m.scene, m.run.roster.length, m.run.cleared, m.run.at], ['world', 1, CG + 1, 'cherrygrove'], 'the world map: no rival Pokemon joined, Cherrygrove cleared, the marker at Cherrygrove');
  // a REPLAY of Cherrygrove (its row stays in the menu once cleared) must not offer the rival's starter either: the roster stays one
  {
    let r = m; r = C.press(r, 'a').model;
    const rows = C.menuRows(r, r.wsel); for (let i = 0; i < rows.length && !(rows[r.wmenu.cursor].id === 'stage' && rows[r.wmenu.cursor].stage === CG); i++) /* (merge) every row once: 14 rows now */ r = C.press(r, 'down').model;
    r = C.press(r, 'a').model; for (let g = 0; g < 20 && r.cur !== r.run.roster.length; g++) r = C.press(r, 'right').model; r = C.press(r, 'a').model;
    const p = makePlayer(C.stage(r).game);
    for (let i = 0; i < 300000 && r.scene === 'battle'; i++) { const k = p.next(r.inner); if (k === null) break; r = k === 'tick' ? C.tick(r).model : C.press(r, k).model; }
    if (r.scene !== 'lost') {
      c.eq(r.recruit, null, 'a replayed Cherrygrove win offers no recruit');
      for (let i = 0; i < 40 && r.scene !== 'world'; i++) r = C.press(r, 'a').model;
      c.eq([r.scene, r.run.roster.length], ['world', 1], 'after a replayed Cherrygrove win the roster is unchanged (no duplicate starter)');
    } else c.ok(true, 'the replay was lost (no recruit possible either way)');
  }
  const rec = C.saveRecord(m);
  c.ok(rec && rec.key === 'campaign' && rec.record.battle === null, 'the save on the world map is the run, no battle');
  const saved = decodeSave(pack, encodeSave(rec.record.run, null, 1), story.stages.length, SW);
  let m2 = C.init({ seed: 99, saved });
  c.eq(C.titleRows(m2)[0].id, 'continue', 'a new session offers CONTINUE first');
  m2 = C.press(m2, 'a').model;
  c.eq([m2.scene, m2.run.at], ['world', 'cherrygrove'], 'CONTINUE lands on the world map at Cherrygrove');
  // mid-stage: walk to Route 30, begin stage 2, play a few commands, save, a new session resumes the SAME state
  m2 = walkTo(m2, story.stages[CG + 1].id); c.eq(m2.wmenu && C.menuRows(m2, m2.wsel)[m2.wmenu.cursor].stage, CG + 1, 'arriving at Route 30 opens its menu on its stage');
  m2 = C.press(m2, 'a').model; for (let g = 0; g < 20 && m2.cur !== m2.run.roster.length; g++) m2 = C.press(m2, 'right').model; m2 = C.press(m2, 'a').model;
  c.eq([m2.scene, C.stage(m2).game.entry.id], ['battle', story.stages[CG + 1].id], 'BEGIN starts Route 30\'s stage');
  const p2 = makePlayer(C.stage(m2).game);
  for (let i = 0; i < 20000 && C.stage(m2).game.tactics.commands(m2.inner).length < 6; i++) { const k = p2.next(m2.inner); if (k === null) break; m2 = k === 'tick' ? C.tick(m2).model : C.press(m2, k).model; }
  const r2 = C.saveRecord(m2);
  c.ok(r2 && r2.record.battle && r2.record.battle.commands.length >= 6, 'the save mid-stage holds the battle and its commands', r2 && r2.record.battle && r2.record.battle.commands.length);
  const back = decodeSave(pack, encodeSave(r2.record.run, r2.record.battle, 2), story.stages.length, SW);
  let m3 = C.press(C.init({ seed: 5, saved: back }), 'a').model;
  c.eq(m3.scene, 'battle', 'CONTINUE resumes the battle');
  c.eq(C.stage(m3).game.tactics.hash(m3.inner), C.stage(m2).game.tactics.hash(m2.inner), 'the resumed battle has the same sim hash as before the save');
  snap('n4_hub');
  // the words the campaign's screens drew: ROM names, ROM story lines, the ledger, or number / glyph tokens
  G.said(m);
  let mm = C.init({ seed: 3 });
  const drawAll = (x) => { G.render(x); return x; };
  drawAll(mm); mm = drawAll(C.press(mm, 'a').model); mm = drawAll(C.press(mm, 'a').model); mm = drawAll(C.press(mm, 'a').model); mm = drawAll(C.press(mm, 'a').model);
  drawAll(won); let w2 = won; while (w2.scene !== 'world') { w2 = drawAll(C.press(w2, 'a').model); }
  w2 = drawAll(C.press(w2, 'a').model);                      // the node menu
  const said = [...new Set(G.said(w2))];
  const names = new Set(); for (const sp of pack.species) if (sp && sp.name) names.add(sp.name); for (const mv of pack.moves) if (mv && mv.name) names.add(mv.name);
  for (const it of pack.items) if (it && it.name) names.add(it.name);          // (items track) ROM item names (the stage's drops and spoils)
  for (const st of story.stages) names.add(st.name);
  for (const s of Object.values(pcLines(G.kit.rom))) names.add(s);                      // [catch] the PC's ROM menu lines (catch_art.js pcLines)
  // a stage's menu title (F64): its last trainer's ROM class + ROM name, and the words.js +N for the others
  for (const st of story.stages) for (const s0 of story.starters) { const ts = st.trainers(s0.species), t = ts[ts.length - 1]; if (!t) continue; const nm = [t.trainer.className, t.trainer.name].filter(Boolean).join(' '); names.add(nm); names.add(nm + ' ' + word('plusN', { n: ts.length - 1 })); }
  for (const id of G.order) for (const n of G.regions[id].region.nodes) names.add(n.name);     // (zones) every zone's ROM node names (the zone picker shows each start town)
  // (C2) the speaker plate: each story trainer's ROM class and ROM name (trainers_rom.js), drawn as two ROM strings
  for (const st of story.stages) for (const s of story.starters) for (const t of st.trainers(s.species)) if (t.trainer) { names.add(t.trainer.className); names.add(t.trainer.name); }
  const lines = story.stages.flatMap((st) => story.starters.flatMap((s) => st.trainers(s.species).flatMap((t) => [t.intro, t.defeat]))).join(' ').replace(/\\p|\n/g, ' ').replace(/\s+/g, ' ');
  const token = (s) => /^[\s0-9/%\-x+.]*(\{(LV|PP|CURSOR|UP|DOWN)\}[0-9]*)?[\s0-9/%\-x+.]*$/.test(s);   // [mart] (UP, DOWN: the scrolling node menu's ROM arrow glyphs)
  // [mart] the ROM's shop / field lines (mart.js SHOP_TEXT, FIELD_TEXT) with their buffers filled (a number, a name)
  const { romFill, SHOP_TEXT, FIELD_TEXT } = await tmod('mart.js');
  const romLineMart = (s) => [...Object.values(SHOP_TEXT), ...Object.values(FIELD_TEXT)].some((at) => { const t = romFill(rom, at, ['\u0001', '\u0001', '\u0001'], { 0: '\u0001', 1: '\u0001' }).replace(/\\p|\n/g, ' ').replace(/\s+/g, ' ').trim(); return t && new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\u0001/g, '.+') + '$').test(s.replace(/\s+/g, ' ').trim()); });
  // (tfix-4) the ROM's own battle lines the EXP screen and the loss screen print: the stat names (battle_text 'stat.*') and the level-up / learned /
  // forgot / white-out lines (romlines.js), recognised by their ROM template (the placeholders filled with any ROM name or number)
  for (const k of ['atk', 'def', 'spa', 'spd', 'spe']) names.add(G.kit.text.compose('stat.' + k, {}));
  const RL = G.kit.lines, esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tmpl = [RL.grew('\u0001', '\u0002'), RL.learned('\u0001', '\u0002'), RL.forgot('\u0001', '\u0002'), RL.whiteout('\u0001')].filter(Boolean)
    .flatMap((t) => t.split(/\\p|\n/)).map((t) => new RegExp('^' + esc(t.trim()).replace(/\u0001|\u0002/g, '(.+)') + '$'));
  const romLine0 = (s) => tmpl.some((re) => { const m = re.exec(s.trim()); return m && m.slice(1).every((x) => names.has(x) || /^\d+$/.test(x) || isLedgerText(x)); });
  const romLine = (s) => romLineMart(s) || romLine0(s);   // (integrated v1) [mart]'s shop lines + tfix-4's EXP / loss lines
  const bad = said.filter((s) => !(names.has(s) || isLedgerText(s) || token(s) || romLine(s) || lines.includes(s.replace(/\s+/g, ' ').trim())));
  c.eq(bad, [], 'every string the campaign screens drew is a ROM name, a ROM story line, a words.js entry or a token (' + said.length + ' strings)');
  for (const k of ['newGame', 'quick', 'choose', 'thisOne', 'yes', 'no', 'story', 'cleared', 'deploy', 'begin', 'expGain', 'lvUp', 'expKoN', 'expKoExp', 'expAssistN', 'expAssistExp', 'expPlus', 'canEvolve', 'recruit', 'skip', 'next']) {
    const s = WORDS[k].replace(/\{[a-z]\}/g, '1'); c.eq(G.kit.ui.safeText(s), s, 'campaign ledger word is in the ROM font: ' + k);
  }
}

/* ------------------------------------------------------------------------------------------------ 6. the browser journey */
async function browserJourney(page) {
  // the WORLD-MAP campaign (the starter screen, stages from the map): the page's ?story=0 (boot.js), since Johto and Kanto now both open on their
  // story (tools/pokemonTactics_story_johto_test.mjs / pokemonTactics_story_phone_test.mjs play those in the page)
  const H = 'window.__tacticsHub';
  const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78], start: ['p', 'KeyP', 80] };
  const shots = outDir('campaign');
  const shot = (n) => page.screenshot(path.join(shots, n + '.png'));
  const key = async (k) => { await page.press(...KEY[k]); await sleep(30); };
  const walk = async (id) => {        // tap the node on the picture, then let the marker walk there
    const n = G.region.nodes.find((x) => x.id === id);
    await page.eval(`${H}.pointer({ kind: 'click', x: ${n.cx}, y: ${n.cy} })`);
    for (let i = 0; i < 60 && (await page.eval(`!!${H}.campaign().walk`)); i++) await page.eval(`${H}.tick(10)`);
  };
  const boot = async (url) => { await page.navigate(url); const st = await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 }); c.eq(st, 'ready', 'browser: the page boots to ready (' + url.replace(BASE, '') + ')', await page.eval(`${H}.error`)); await sleep(300); };
  await boot(BASE + '/pokemonTactics/?story=0&seed=' + journeySeed);
  await page.eval(`localStorage.clear()`);
  await boot(BASE + '/pokemonTactics/?story=0&seed=' + journeySeed);
  await page.eval(`${H}.pause(true)`);
  let cv = await page.eval(`${H}.cview()`);
  c.eq(cv.title.menu.rows.map((r) => r.id), ['new', 'quick', 'versus', 'trainer', 'options'], 'browser: a fresh title offers NEW GAME, QUICK BATTLE, VERSUS, TRAINER, OPTIONS');
  await shot('b01_title');
  await key('a');
  cv = await page.eval(`${H}.cview()`);
  c.eq([cv.scene, cv.zones && cv.zones.map((z) => z.id)], ['zone', ['johto', 'kanto-uv']], 'browser: NEW GAME opens CHOOSE A STARTING ZONE (Johto, Kanto from Ultra Violet)');
  await key('a');                                            // JOHTO
  cv = await page.eval(`${H}.cview()`);
  c.eq(cv.scene, 'fmode', 'browser: JOHTO opens FAINTED POKeMON (CLASSIC / CASUAL)');   // [trackA:fainting]
  await page.eval(`${H}.tick(1)`); await shot('b01b_fmode');
  await key('a');                                            // CASUAL
  cv = await page.eval(`${H}.cview()`);
  c.eq(cv.scene, 'starter', 'browser: CASUAL opens the starter choice');
  await page.eval(`${H}.tick(1)`); await shot('b02_starter');
  for (let i = 0; i < 3 && (await page.eval(`${H}.campaign().cur`)) !== journeyStarter; i++) await key('right');
  await key('a'); await page.eval(`${H}.tick(1)`); await shot('b03_confirm'); await key('a');
  cv = await page.eval(`${H}.cview()`);
  c.eq(cv.scene, 'world', 'browser: YES -> the world map');
  c.eq(await page.eval(`${H}.campaign().run.starter`), story.starters[journeyStarter].species, 'browser: the chosen starter is the run\'s');
  await page.eval(`${H}.tick(1)`); await shot('b04_world');
  await page.eval(`(() => { const r = ${H}.campaign().run; r.cleared = Math.max(r.cleared, ${CG}); return 1; })()`);   // the friend's stage won (see wonFriend)
  await walk('cherrygrove');
  await key('a'); await page.eval(`${H}.tick(1)`); await shot('b05_deploy');
  for (let g = 0; g < 20 && (await page.eval(`${H}.campaign().cur`)) !== (await page.eval(`${H}.campaign().run.roster.length`)); g++) await key('right');
  await key('a');
  c.eq(await page.eval(`${H}.stageId()`), story.stages[CG].id, 'browser: BEGIN starts Cherrygrove\'s stage');
  const g = G.stageGame(CG, story.starters[journeyStarter].species, [newMember(pack, story.starters[journeyStarter].species, story.starters[journeyStarter].level)]);
  const p = makePlayer(g);
  let presses = 0;
  for (let guard = 0; guard < 8000; guard++) {
    if ((await page.eval(`${H}.campaign().scene`)) !== 'battle') break;
    const m = await page.eval(`${H}.model()`);
    if (presses === 0 && m.queue && m.queue.length) { await page.eval(`${H}.tick(20)`); await shot('b06_intro'); }
    const k = p.next(m);
    if (k === null) break;
    if (k === 'tick') { await page.eval(`${H}.tick(6)`); continue; }
    await page.press(...KEY[k]); presses++;
    await page.waitFor(`${H}.campaign().scene !== 'battle' || ${H}.model().tick !== ${m.tick} || ${H}.hash() !== ${J(g.tactics.hash(m))} || ${H}.model().cursor !== ${m.cursor} || ${H}.model().mode !== ${J(m.mode)}`, { timeoutMs: 3000, pollMs: 20 }).catch(() => {});
  }
  console.log('browser stage 1: ' + presses + ' key presses');
  cv = await page.eval(`${H}.cview()`);
  c.eq(cv.scene, 'story', 'browser: stage 1 is won by scripted play (the ROM defeat line shows)');
  await page.eval(`${H}.tick(1)`); await shot('b07_defeat');
  for (let i = 0; i < 20 && (await page.eval(`${H}.campaign().scene`)) === 'story'; i++) await key('a');
  await page.eval(`${H}.tick(1)`); await shot('b08_gain');
  await sleep(350); // past boot.js SWALLOW_MS (F97): A is swallowed for 300 ms when a result scene appears
  // tfix-4's gain screen: fill, level-up pages, done, then loot -> up to 10 presses
  for (let i = 0; i < 10 && (await page.eval(`${H}.campaign().scene`)) !== 'world'; i++) { c.ok((await page.eval(`${H}.campaign().scene`)) !== 'recruit', 'browser: the rival stage shows no recruit screen'); await key('a'); }
  c.eq(await page.eval(`${H}.campaign().run.roster.length`), 1, 'browser: the rival\'s starter did not join (roster 1)');
  cv = await page.eval(`${H}.cview()`);
  c.eq([cv.scene, await page.eval(`${H}.campaign().run.at`)], ['world', 'cherrygrove'], 'browser: back on the world map at Cherrygrove');
  const saved = await page.eval(`JSON.parse(localStorage.getItem('tactics.campaign.v1') || 'null')`);
  c.ok(saved && saved.v === SAVE_SCHEMA && saved.run && saved.run.cleared === CG + 1 && saved.run.at === 'cherrygrove' && saved.battle === null, 'browser: the stage was autosaved (schema ' + SAVE_SCHEMA + ', 1 cleared, at Cherrygrove)', J(saved && { v: saved.v, cleared: saved.run && saved.run.cleared }));
  await page.eval(`${H}.pause(false)`);
  // reload: CONTINUE lands on stage 2
  await boot(BASE + '/pokemonTactics/?story=0&seed=' + (journeySeed + 1));
  await page.eval(`${H}.pause(true)`);
  cv = await page.eval(`${H}.cview()`);
  c.eq(cv.title.menu.rows[0].id, 'continue', 'browser reload: the title offers CONTINUE first');
  await page.eval(`${H}.tick(1)`); await shot('b10_continue');
  await key('a');
  cv = await page.eval(`${H}.cview()`);
  c.eq([cv.scene, await page.eval(`${H}.campaign().run.at`)], ['world', 'cherrygrove'], 'browser reload: CONTINUE lands on the world map at Cherrygrove');
  await page.eval(`${H}.tick(1)`); await shot('b11_world_continue');
  // stage 2, a few commands, reload in the middle: the same battle comes back
  await walk('route30');
  await key('a');
  for (let g = 0; g < 20 && (await page.eval(`${H}.campaign().cur`)) !== (await page.eval(`${H}.campaign().run.roster.length`)); g++) await key('right');
  await key('a');
  c.eq(await page.eval(`${H}.stageId()`), story.stages[CG + 1].id, 'browser: Route 30\'s stage begins');
  const run = await page.eval(`${H}.campaign().run`), bt = await page.eval(`${H}.campaign().battle`);
  const g2 = G.stageGame(CG + 1, run.starter, bt.roster, bt.bag), p2 = makePlayer(g2);          // (the stage's bag is part of the stage: items track)
  for (let guard = 0; guard < 4000 && (await page.eval(`${H}.commands().length`)) < 5; guard++) {
    const m = await page.eval(`${H}.model()`), k = p2.next(m);
    if (k === null) break;
    if (k === 'tick') { await page.eval(`${H}.tick(6)`); continue; }
    await page.press(...KEY[k]);
    await page.waitFor(`${H}.model().tick !== ${m.tick} || ${H}.model().cursor !== ${m.cursor} || ${H}.model().mode !== ${J(m.mode)} || ${H}.hash() !== ${J(g2.tactics.hash(m))}`, { timeoutMs: 3000, pollMs: 20 }).catch(() => {});
  }
  await page.eval(`${H}.tick(30)`); await shot('b12_stage2_mid');
  const before = await page.eval(`({ hash: ${H}.hash(), n: ${H}.commands().length, save: JSON.parse(localStorage.getItem('tactics.campaign.v1')) })`);
  c.ok(before.n >= 5 && before.save.battle && before.save.battle.commands.length === before.n, 'browser: the mid-stage save holds every command (' + before.n + ')', J(before.save && before.save.battle && before.save.battle.commands.length));
  c.eq(g2.replay(bt.seed, before.save.battle.commands).hash, before.hash, 'Node vs Chrome: the saved commands replayed in Node give the page\'s sim hash');
  await boot(BASE + '/pokemonTactics/?story=0&seed=' + (journeySeed + 2));
  await page.eval(`${H}.pause(true)`);
  await key('a');
  const after = await page.eval(`({ hash: ${H}.hash(), n: ${H}.commands().length, scene: ${H}.campaign().scene, stage: ${H}.stageId() })`);
  c.eq([after.scene, after.stage, after.n, after.hash], ['battle', story.stages[CG + 1].id, before.n, before.hash], 'browser reload mid-stage: CONTINUE resumes Route 30\'s stage with the same commands and the same sim hash');
  await page.eval(`${H}.tick(80)`); await shot('b13_resumed');
  // a corrupt save: refused, moved aside, no CONTINUE, no page error
  await page.eval(`localStorage.setItem('tactics.campaign.v1', '{"v":1,"kind":"tactics.campaign","run":{"starter":152,"roster":[],"cleared":0}}'); localStorage.removeItem('tactics.suspend.v1')`);
  await boot(BASE + '/pokemonTactics/?seed=3');
  cv = await page.eval(`${H}.cview()`);
  c.eq(cv.title.menu.rows[0].id, 'new', 'browser: a corrupt campaign save gives no CONTINUE');
  c.ok(await page.eval(`localStorage.getItem('tactics.campaign.v1') === null && !!localStorage.getItem('tactics.campaign.v1.bad')`), 'browser: the corrupt save was moved aside to tactics.campaign.v1.bad');
  const errs = page.errors.concat(page.console.filter((m) => m.type === 'error').map((m) => 'console.error: ' + m.text));
  c.eq(errs, [], 'browser: no page errors');
}

if (process.env.TACTICS_BROWSER === '1' && won) {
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
c.finish();
