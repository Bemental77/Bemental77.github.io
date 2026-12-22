// tools/pokemonTactics_battleopts_test.mjs -- [battleopts] SoulGold's battle OPTIONS (pokemonTactics/js/battle_opts.js; RULES.md "SoulGold's battle
// options"): LEVEL CAPS (the ROM's cap table and its EXP rule), TRAINER SCALING, WILD SCALING and DIFFICULTY HARD (the ROM's hard teams). Each is
// OFF by default (a run plays as before); each is kept with the battle it began (a saved battle resumes with the same trainers).
//
//   node tools/pokemonTactics_battleopts_test.mjs
//
// NOTHING ROM-DERIVED IS WRITTEN HERE: the caps, the divisors and the hard teams are read from the ROM at run time.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, tfile, readRom, J, root } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('battle options');
const B = await tmod('battle_opts.js');
const { readTrainer } = await tmod('trainers_rom.js');
const { newMember, encodeSave, decodeSave } = await tmod('progress.js');
const { word } = await tmod('words.js');
const { buildCampaignGame } = await tmod('campaign_game.js');
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const sg = readRom();

/* ---- 1. the ROM's level caps ---- */
const L = B.readLevelCaps(sg);
c.ok(L && L.caps.length === B.CAP_ROM.count && L.caps.every((e, i) => i === 0 || e.cap > L.caps[i - 1].cap) && L.caps[L.caps.length - 1].cap < 100, 'the cap table reads: 11 caps, each above the last, all below 100', J(L && L.caps.map((e) => e.cap)));
c.ok(L && L.div.length === 5 && L.div.every((d, i) => i === 0 || d === 2 * L.div[i - 1]), 'the soft divisors read: five, each twice the last', J(L && L.div));
c.ok(L && L.caps.every((e) => B.FLAG_STEP[e.flag]), 'every cap flag is one this site knows the story step of', J(L && L.caps.map((e) => e.flag.toString(16))));
c.eq(B.readLevelCaps(sg.slice(0, 1000)), null, 'a short ROM: no table');
// the cap now, from the run's progress
const p0 = { flags: null, badges: [false, false, false, false, false, false, false, false], cleared: [], seen: [] };
c.eq(B.capNow(L, (f) => B.stepDone(f, p0)), L.caps[0].cap, 'no badge: the first cap');
const p2 = { ...p0, badges: [true, true, false, false, false, false, false, false] };
c.eq(B.capNow(L, (f) => B.stepDone(f, p2)), L.caps[2].cap, 'two badges: the third cap');
const p7 = { ...p0, badges: [true, true, true, true, true, true, true, false] };
c.eq(B.capNow(L, (f) => B.stepDone(f, p7)), L.caps[7].cap, 'seven badges, the Radio Tower not freed: the eighth cap');
c.eq(B.capNow(L, (f) => B.stepDone(f, { ...p7, cleared: ['radio-5f'] })), L.caps[8].cap, 'the Radio Tower freed (its 5F boss beaten): the ninth');
c.eq(B.capNow(L, (f) => B.stepDone(f, { ...p7, badges: p7.badges.map(() => true), cleared: ['radio-5f', 'lance'] })), 100, 'the Hall of Fame: no cap (100)');
c.eq(B.capNow(L, (f) => B.stepDone(f, { ...p0, flags: { [L.caps[0].flag]: 1 } })), L.caps[1].cap, 'a flag the story state set counts too');
// the EXP rule
c.eq([B.capExp('none', 50, 20, 1000, L.div), B.capExp('hard', 19, 20, 1000, L.div), B.capExp('hard', 20, 20, 1000, L.div)], [1000, 1000, 0], 'NONE: as it is; HARD: as it is below the cap, none at it');
c.eq([0, 1, 2, 3, 4, 9].map((d) => B.capExp('soft', 20 + d, 20, 6400, L.div)), [0, 1, 2, 3, 4, 4].map((i) => Math.floor(6400 / L.div[i])), 'SOFT: at the cap and past it, divided by the table by levels past (4 or more: the last)');
c.eq(B.capExp('soft', 19, 20, 777, L.div), 777, 'SOFT below the cap: as it is');

/* ---- 2. the party level and the two scalings ---- */
c.eq([B.partyLevel([5, 10, 11, 4]), B.partyLevel([30]), B.partyLevel([])], [8, 30, 0], 'the party level: the average of the levels within 6 of the highest (4 is left out)');
c.eq(B.scaleTrainerParty([{ level: 10 }, { level: 12 }, { level: 14 }], 30, 0).map((m) => m.level), [29, 29, 31], 'TRAINER SCALING: the ace at the party level + 1, the others at most 2 below it');
c.eq(B.scaleTrainerParty([{ level: 40 }, { level: 45 }], 20, 1).map((m) => m.level), [18, 20], 'and down as well as up (the draw takes 1 off)');
c.eq([B.scaleWildLevel(5, 30, 0), B.scaleWildLevel(5, 30, 2), B.scaleWildLevel(25, 30, 0), B.scaleWildLevel(2, 5, 0)], [22, 20, 25, 3], 'WILD SCALING: 8..10 under the party level, never under its own (3 for level 2 or less)');
c.ok([0, 1, 2, 3, 4, 5, 6, 7].every((s) => B.draw(1234, s, 3) === B.draw(1234, s, 3) && B.draw(1234, s, 3) < 3), 'the draws repeat for the same battle');

/* ---- 3. the ROM's hard teams ---- */
const G = buildCampaignGame({ rom: sg, manifest: rd(tfile('stage.manifest.json')), storyManifest: rd(tfile('story.manifest.json')), textManifest: rd(path.join(root, 'pokemonarena', 'text_manifest.json')) });
const pack = G.kit.pack;
let hardIds = [];
for (let id = 1; id < 1164 && hardIds.length < 3; id++) { const h = readTrainer(sg, pack, id, { hard: true }); if (h) hardIds.push(id); }
c.ok(hardIds.length === 3, 'the hard table holds teams', J(hardIds));
{ const id = hardIds[0], n = readTrainer(sg, pack, id), h = readTrainer(sg, pack, id, { hard: true }); c.ok(n && h && n.name === h.name && J(n.party) !== J(h.party), 'a hard team: the same trainer, another party', J([n && n.name, h && h.party.length])); }

/* ---- 4. the options ---- */
const C = G.C;
const roster = [newMember(pack, 155, 30), newMember(pack, 16, 28), newMember(pack, 19, 20)];
const run = { starter: 155, roster, cleared: 6, at: 'violet', bag: {} };
let m = C.init({ seed: 3, saved: { run, battle: null, at: 0 } });
const opt = (mm) => { const v = C.view({ ...mm, scene: 'options', opt: 0 }); return v.title && v.title.menu ? v.title.menu.rows : []; };
const ids = opt(m).map((r) => r.id);
c.ok(ids.indexOf('lvcap') === ids.indexOf('frame') + 1 && ids.indexOf('tscale') === ids.indexOf('gxSpeed') + 1 && ids.indexOf('wscale') === ids.indexOf('tscale') + 1 && ids.indexOf('diff') === ids.indexOf('wscale') + 1, 'the rows in SoulGold\'s order: LEVEL CAPS after FRAME; TRAINER SCALING, WILD SCALING, DIFFICULTY after the battle speed', J(ids));
c.eq(['lvcap', 'tscale', 'wscale', 'diff'].map((k) => opt(m)[ids.indexOf(k)].label), [word('lvCapNone'), word('tScaleOff'), word('wScaleOff'), word('diffNormal')], 'each OFF by default (a run plays as before)');
{
  const om = { ...m, scene: 'options' };
  let r = C.press({ ...om, opt: ids.indexOf('lvcap') }, 'a'); c.ok(r.model.lvcap === 'soft' && r.effects.some((e) => e.type === 'levelCaps' && e.value === 'soft'), 'A: SOFT (saved by the page)');
  c.eq(C.press(r.model, 'a').model.lvcap, 'hard', 'A again: HARD'); c.eq(C.press({ ...om, opt: ids.indexOf('lvcap') }, 'left').model.lvcap, 'hard', 'LEFT from NONE: HARD');
  for (const [id, key, on, eff] of [['tscale', 'tscale', 'on', 'trainerScale'], ['wscale', 'wscale', 'on', 'wildScale'], ['diff', 'diff', 'hard', 'difficulty']]) {
    r = C.press({ ...om, opt: ids.indexOf(id) }, 'a'); c.ok(r.model[key] === on && r.effects.some((e) => e.type === eff && e.value === on), id + ': A turns it on (saved by the page)', J(r.effects));
  }
  c.eq(['lvcap', 'tscale', 'wscale', 'diff'].map((k) => C.init({ seed: 1, lvcap: 'hard', tscale: 'on', wscale: 'on', diff: 'hard' })[k]), ['hard', 'on', 'on', 'hard'], 'the page hands them back');
  c.eq(['lvcap', 'tscale', 'wscale', 'diff'].map((k) => C.init({ seed: 1, lvcap: 'x', tscale: 'y', wscale: 1, diff: 'z' })[k]), ['none', 'off', 'off', 'normal'], 'anything else: off');
  const Lg = G.kit.lines;
  for (const [id, key] of [['lvcap', 'optLevelCaps'], ['tscale', 'optTrainerScale'], ['wscale', 'optWildScale']]) {
    const gd = C.view(C.press({ ...om, opt: ids.indexOf(id) }, 'select').model).title.guide;
    c.ok(gd && gd.rom && gd.lines.join('\n') === Lg.opt(key), id + ': SELECT shows the ROM\'s own description', J(gd));
  }
  const gd = C.view(C.press({ ...om, opt: ids.indexOf('diff') }, 'select').model).title.guide;
  c.ok(gd && !gd.rom && gd.lines[0] === word('guideDiff'), 'DIFFICULTY: the site\'s own line (the ROM\'s also makes them Doubles, which a tactics map has no use for)');
}

/* ---- 5. a story battle: the trainers it is built with ---- */
const st = G.regions.johto.story.stages, vi = st.findIndex((s) => (s.entry ? s.entry.id : s.id) === 'violet-gym');
c.ok(vi >= 0, 'the Violet Gym stage', vi);
function begin(opts) {
  const mm = { ...C.init({ seed: 7, saved: { run, battle: null, at: 0 }, ...opts }) };
  const w = C.press(mm, 'a').model;   // CONTINUE
  Object.assign(w, { scene: 'deploy', pending: { kind: 'story', stage: vi, node: C.nodeOfStage(vi) }, deploy: [0, 1, 2], cur: run.roster.length });
  return C.press(w, 'a').model;
}
const foes = (mm) => C.stage(mm).game.units.filter((u) => u.side === 1).map((u) => [u.species, u.level]);
const base = begin({}), scaled = begin({ tscale: 'on' }), hard = begin({ diff: 'hard' });
c.ok(base.scene === 'battle' && !base.battle.lvs, 'all OFF: the battle carries nothing new', J(base.battle && base.battle.lvs));
const vt = st[vi].trainers(155).map((x) => x.trainer);
const tail = (got, want) => J(got) === J(want.slice(want.length - got.length));   // the stage's foe cap leaves the first ones out (genre_stage.js)
c.ok(foes(base).length >= 3 && tail(foes(base).map((f) => f[1]), vt.flatMap((t) => t.party.map((p) => p.level))), 'all OFF: the trainers at their own levels', J(foes(base)));
const stat = B.partyLevel(roster.map((x) => x.level));
c.eq(scaled.battle.lvs && scaled.battle.lvs.stat, stat, 'TRAINER SCALING: the battle keeps the party level it began with', J(scaled.battle.lvs));
c.ok(tail(foes(scaled).map((f) => f[1]), vt.flatMap((t) => B.scaleTrainerParty(t.party, stat, B.draw(scaled.battle.seed, t.id, 2)).map((p) => p.level))), 'the foes at the scaled levels', J(foes(scaled)));
const hv = vt.map((t) => readTrainer(sg, pack, t.id, { hard: true }) || t);
c.ok(hard.battle.lvs && hard.battle.lvs.hard === 1, 'DIFFICULTY HARD: kept with the battle');
c.ok(tail(foes(hard), hv.flatMap((t) => t.party.map((p) => [p.species, p.level]))), 'the leader with a hard team fights with it', J(foes(hard)));
c.ok(J(foes(hard)) !== J(foes(base)), 'and it is not the normal team');
// saved and resumed: the same trainers
{
  const bt = { ...scaled.battle, commands: [{ t: 'end' }] }, txt = encodeSave(scaled.run, bt, 0);
  const d = decodeSave(pack, txt, st.length, G.saveWorld);
  c.ok(d && d.battle && J(d.battle.lvs) === J(scaled.battle.lvs), 'a save keeps it and reads it back', J(d && d.battle && d.battle.lvs));
  const bad = decodeSave(pack, encodeSave(scaled.run, { ...bt, lvs: { seed: 1, stat: 500 } }, 0), st.length, G.saveWorld);
  c.ok(!bad || !bad.battle, 'a party level out of range: the battle is not resumed');
}
/* ---- 7. WILD SCALING on a wild battle begun ---- */
{
  const ni = C.region.nodes.findIndex((n) => n.wild && n.field);
  const wild = (wscale) => {
    let mm = C.press(C.init({ seed: 5, saved: { run, battle: null, at: 0 }, wscale }), 'a').model;
    Object.assign(mm, { scene: 'deploy', pending: { kind: 'wild', node: ni, foes: [{ species: 16, level: 4 }, { species: 19, level: 3 }] }, deploy: [0], cur: run.roster.length });
    return C.press(mm, 'a').model;
  };
  const w0 = wild('off'), w1 = wild('on');
  c.ok(ni >= 0 && w0.scene === 'battle' && J(w0.battle.foes.map((f) => f.level)) === J([4, 3]), 'OFF: the wild Pokemon at their own levels', J(w0.battle && w0.battle.foes));
  c.eq(w1.battle.foes.map((f) => f.level), [4, 3].map((l, i) => B.scaleWildLevel(l, stat, B.draw(w1.battle.seed, 0x100 + i, 3))), 'ON: 8..10 under the party level, kept with the battle (its save holds the levels)');
  c.ok(w1.battle.foes.every((f) => f.level >= stat - 10 && f.level <= stat - 8), 'which is ' + (stat - 10) + '..' + (stat - 8), J(w1.battle.foes));
}

/* ---- 6. LEVEL CAPS on a battle won: the EXP screen ---- */
{
  const r30 = st.findIndex((s0) => (s0.entry ? s0.entry.id : s0.id) === 'route30');
  const win = (lvcap) => {
    const rr = { starter: 155, roster: [newMember(pack, 155, 30), newMember(pack, 152, 30)], cleared: r30, at: 'route30', bag: {} };
    let mm = C.press(C.init({ seed: 11, saved: { run: rr, battle: null, at: 0 }, lvcap }), 'a').model;
    Object.assign(mm, { scene: 'deploy', pending: { kind: 'story', stage: r30, node: C.nodeOfStage(r30) }, deploy: [0, 1], cur: rr.roster.length });
    mm = C.press(mm, 'a').model;
    const pl = makePlayer(C.stage(mm).game);
    for (let i = 0; i < 300000 && mm.scene === 'battle'; i++) { const k = pl.next(mm.inner); if (k === null) break; mm = k === 'tick' ? C.tick(mm).model : C.press(mm, k).model; }
    for (let i = 0; i < 40 && mm.scene === 'story'; i++) mm = C.press(mm, 'a').model;
    return mm;
  };
  const none = win('none'), soft = win('soft'), hardC = win('hard');
  const sum = (mm) => (mm.gain ? mm.gain.rows.reduce((a, r) => a + (r.exp | 0), 0) : -1);
  c.ok(none.scene === 'gain' && sum(none) > 0, 'NONE: the members past the first cap gain EXP as before', J([none.scene, sum(none)]));
  const lv = 30, cap = L.caps[0].cap;
  c.eq(none.gain.rows.map((r) => B.capExp('soft', lv, cap, r.exp, L.div)), soft.gain.rows.map((r) => r.exp), 'SOFT: each member\'s EXP cut as the ROM cuts it (' + (lv - cap) + ' levels past the cap)');
  c.ok(hardC.scene === 'gain' && sum(hardC) === 0, 'HARD: past the cap, no EXP', J(hardC.gain && hardC.gain.rows.map((r) => r.exp)));
  c.ok(soft.gain.rows.every((r) => (r.ko | 0) + (r.assist | 0) === r.exp), 'the KO and ASSIST parts still add up to the EXP');
}

c.finish();
