// tools/pokemonTactics_present_test.mjs -- THE BATTLE PRESENTATION (tfix-4): how a stage LOOKS and SOUNDS while it plays, checked on the real model
// (model.js), the real renderer, the ROM, and (last) the page in a muted headless Chrome.
//
//   node tools/pokemonTactics_present_test.mjs                                   Node checks + the page (TACTICS_NO_BROWSER=1: Node only)
//   TACTICS_PORT=17160 TACTICS_CDP=18160 TACTICS_BROWSER=1 node tools/pokemonTactics_present_test.mjs
//
// What is checked (the finding each one closes in brackets):
//   the attack order: "X used Y!" (the ROM '!' over the attacker) -> the strike -> the hit sound and the HP drain on the strike's CONTACT frame [F160]
//   the lunge: out to 4 px at the contact frame, back to 0 px after it, at every speed (it is sampled over the step's own length) [F161]
//   the hit: the target blinks (GBA brightness increase), its damage number rises in the ROM font, a critical or super-effective hit shakes [F82]
//   a miss: the target sidesteps, MISS rises, the dodge sound (se_flee) plays on the contact frame [F162]
//   a faint: the slide down out of its place, FAINT_FLOOR frames at the least at every speed [F87]
//   the end: the VICTORY banner with the ROM "You defeated X!" line over the map, CLEAR_FLOOR frames at the least, before the result; its music [F83/F33]
//   the typewriter: the letters come in at the ROM's fast text speed times the battle speed; A shows the whole line first [F93]
//   the send-out: every unit is hidden until it comes out (a trainer's / yours: ball, ball-open sound, cry; a wild one: its cry) [F92/F164]
//   RETRY skips the trainers' lines; START skips the whole opening [F166]
//   the foe's name: the rival is named, the PKMN ligature spelled out [F35]
//   the ROM lines (romlines.js): grew / learned / forgot / caught / whited out, and the rival's name, all at their pinned offsets [F84/F90]
//   the EXP screen: the bars fill, the level counts up, SE-EXP / SE-EXP-MAX, the level-up page (ROM line + the stat window), the fanfare [F84]
//   the loss: the white-out page, then the loss line wrapped left of RETRY / BACK, the stage / turn / foes-left summary [F90/F34/F80]
//   the music: the trainer's ROM encounter music while the stage opens, the enemy-phase arrangement, the last-foe song; every name the ROM has [F85]
//   the sounds: phase banner, walking, the map cursor (and its setting), a stat change, an item, low HP, a save, a recruit, the spoils [F88/F91]
//   the cries: a STATUS card, a member card, a recruit card, the starter at YES / NO [F165/F92]
//   the ROM move animation: a cut-in with the animator's own picture and sounds (ON), sounds only (MAP), none (OFF); Growl plays a cry [F81/F163]
//   (the HP the cut-in's boxes show and their drain: tools/pokemonTactics_hpanim_test.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, startServer, stopServer, reapLeaks, BASE, CDP0, sleep, fnv, outDir } from './pokemonTactics_lib.mjs';
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
const shots = outDir('present');   // contact sheets (PNG) for a person to look at; never committed
const png = (rgba, n) => writePNG(path.join(shots, n + '.png'), 480, 320, scaleRGBA(240, 160, rgba, 2).rgba);
import { G, quick, campaignStage, playCampaignStage } from './pokemonTactics_genre_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics present');
const rom = readRom();
const { TIMING, contactFrame, STRIKE_CONTACT, glyphs } = await tmod('model.js');
const { scaledTiming, FAINT_FLOOR, CLEAR_FLOOR } = await tmod('tempo.js');
const A = await tmod('audio.js');
const AN = await tmod('anim.js');
const { romLines, LINES } = await tmod('romlines.js');
const { foeNameOf } = await tmod('game.js');
const { readTrainer } = await tmod('trainers_rom.js');
const { word } = await tmod('words.js');
const T = quick.tactics;

/* ---------------------------------------------------------------- 1. a whole quick battle, frame by frame, at each speed */
function playLog(seed, speed) {
  const p = makePlayer(quick);
  let m = T.setSpeed(T.begin(seed), speed);
  const log = [];
  for (let i = 0; i < 400000; i++) {
    const k = p.next(m);
    if (k === null) break;
    const prev = m;
    m = k === 'tick' ? T.tick(m).model : T.press(m, k).model;
    if (k === 'tick') log.push({ prev, m });
    if (m.scene === 'result') break;
  }
  return { m, log };
}
const runs = {};
for (const sp of ['1x', '2x', '4x']) runs[sp] = playLog(1, sp);
const L1 = runs['1x'].log;
c.ok(runs['1x'].m.scene === 'result', 'the seed-1 quick battle is played to its result at 1x');

// [F160] the order: the "used" line (with the '!' over the attacker), then the strike, then the drain starting the tick after contact
{
  const strikes = [], bad = [];
  for (let i = 0; i < L1.length; i++) {
    const { prev, m } = L1[i];
    if (m.hitAt && !(prev.hitAt && prev.hitAt.sid === m.hitAt.sid)) strikes.push(i);
  }
  c.ok(strikes.length >= 5, 'strikes reach their contact frame (' + strikes.length + ')');
  let hitsAfter = 0, emoteBefore = 0;
  for (const i of strikes) {
    const { m } = L1[i], h = m.hitAt;
    // the "used" message came before the strike with the '!' over the attacker
    let j = i; while (j > 0 && !(L1[j].m.cur && L1[j].m.cur.k === 'msg')) j--;
    const msg = L1[j].m.cur;
    if (msg && msg.emote === h.from && L1[j].m.shown[h.from].emote) emoteBefore++; else bad.push('no emote before strike ' + i);
    // (quick4) a hit on an immune target (the 4-a-side quick battle's Mareep: Thunder Shock on Gligar) is the ROM's "It doesn't affect..." line, no drain
    const immune = !!(m.shown && m.shown[h.unit] && m.shown[h.unit].pop && m.shown[h.unit].pop.kind === 'immune');
    if (h.hit && !h.smove && !immune) {
      // within two ticks the drain is on with its hit sound
      const k = L1.slice(i, i + 3).findIndex((x) => x.m.cur && x.m.cur.k === 'drain' && A.hitSoundBetween(x.prev, x.m));
      if (k >= 0) hitsAfter++; else bad.push('no drain right after contact ' + i);
    }
  }
  c.ok(emoteBefore === strikes.length, '"X used Y!" is read, with the ROM "!" over the attacker, BEFORE every strike (' + emoteBefore + '/' + strikes.length + ')', J(bad.slice(0, 3)));
  c.ok(hitsAfter >= 3 && bad.length === 0, 'every landed hit starts its drain and hit sound on the tick after the strike connects (' + hitsAfter + ')', J(bad.slice(0, 3)));
}
// [F161] the lunge: 4 px at contact, never more, 0 again before the next strike, at every speed
for (const sp of ['1x', '2x', '4x']) {
  const log = runs[sp].log, peaks = [], rest = [];
  let max = 0;
  for (const { m } of log) for (const u of Object.values(m.shown || {})) max = Math.max(max, Math.abs(u.ox | 0), Math.abs(u.oy | 0) * (u.walking ? 0 : 1));
  for (let i = 0; i < log.length; i++) {
    const { prev, m } = log[i];
    if (m.hitAt && !(prev.hitAt && prev.hitAt.sid === m.hitAt.sid) && m.hitAt.hit && !m.hitAt.smove) { const sh = m.shown[m.hitAt.from]; peaks.push(Math.max(Math.abs(sh.ox), Math.abs(sh.oy))); }
    if (prev.cur && prev.cur.k === 'strike' && m.cur && m.cur.k === 'endDuel') rest.push(m.shown[prev.cur.unit] ? Math.abs(m.shown[prev.cur.unit].ox) + Math.abs(m.shown[prev.cur.unit].oy) : 0);
  }
  const L = scaledTiming(TIMING, sp).strike;
  c.ok(peaks.length >= 3 && peaks.every((x) => x === 4), sp + ': the lunge reaches exactly 4 px on the contact frame (' + peaks.length + ' strikes, strike ' + L + ' frames, contact at ' + contactFrame(L) + ')', J(peaks.slice(0, 8)));
  // every attacker is back on its tile (0 px) by the time its exchange ends
  let off = 0;
  for (let i = 0; i < log.length; i++) { const { prev, m } = log[i]; if (prev.cur && prev.cur.k === 'endDuel') for (const u of Object.values(m.shown)) if (!u.walking && !u.dodge && (u.ox || u.oy) && !u.sink) off++; }
  c.eq(off, 0, sp + ': every unit stands at 0 px when an exchange ends (the lunge eases back over the rest of the step)');
}
c.ok(STRIKE_CONTACT > 0.3 && STRIKE_CONTACT < 0.6, 'the contact frame is mid-step (' + STRIKE_CONTACT + ')');
// [F82] the hit: blink + number + (crit / super) shake
{
  let flashes = 0, pops = 0, shakes = 0, supers = 0, popOk = 0;
  for (const { prev, m } of L1) {
    if (!(m.hitAt && !(prev.hitAt && prev.hitAt.sid === m.hitAt.sid) && m.hitAt.hit && !m.hitAt.smove)) continue;
    const sh = m.shown[m.hitAt.unit], st = prev.cur;
    if (sh.flash > 0) flashes++;
    if (sh.pop) { pops++; if (st && st.k === 'strike' && sh.pop.text === String(st.dmg)) popOk++; }
    if (st && st.k === 'strike' && (st.crit || st.eff > 0x1000)) { supers++; if (m.shake > 0) shakes++; }
  }
  c.ok(flashes >= 3 && flashes === pops, 'a landed hit blinks the target and raises its damage number (' + flashes + ' / ' + pops + ')');
  c.eq(popOk, pops, 'the number is the HP the hit took');
  c.ok(supers === 0 || shakes === supers, 'a critical or super-effective hit shakes the picture (' + shakes + '/' + supers + ')');
  // the frames
  const k = L1.findIndex((x) => Object.values(x.m.shown || {}).some((u) => u.pop && u.pop.kind !== 'miss'));
  if (k >= 0) {
    const v = T.view(L1[k].m), mapOnly = JSON.parse(JSON.stringify(v));
    for (const u of mapOnly.units) { delete u.pop; delete u.flash; }
    const a = quick.screen.render(v).rgba, b = quick.screen.render(mapOnly).rgba;
    c.ok(fnv(a) !== fnv(b), 'the damage number / blink is drawn on the map frame');
  }
  const tagged = TIMING.pop >= 32 && scaledTiming(TIMING, '4x').pop >= 32;
  c.ok(tagged, 'a damage number stays up at least 32 frames at every speed (POP_FLOOR)', J([TIMING.pop, scaledTiming(TIMING, '4x').pop]));
}
// [F162] a miss: MISS + sidestep + se_flee (any seed with a miss)
{
  let found = null;
  for (let seed = 1; seed <= 30 && !found; seed++) {
    const r = seed === 1 ? runs['1x'] : playLog(seed, '1x');
    for (const x of r.log) if (x.m.hitAt && !(x.prev.hitAt && x.prev.hitAt.sid === x.m.hitAt.sid) && !x.m.hitAt.hit && !x.m.hitAt.smove) { found = { seed, ...x }; break; }
  }
  c.ok(!!found, 'a miss happens in the scripted quick battles (seed ' + (found && found.seed) + ')');
  if (found) {
    const sh = found.m.shown[found.m.hitAt.unit];
    c.ok(sh.pop && sh.pop.kind === 'miss' && sh.pop.text === word('miss') && !!sh.dodge, 'a miss: the target sidesteps and MISS rises over it', J({ pop: sh.pop, dodge: sh.dodge }));
    c.ok(A.cuesBetween(found.prev, found.m).some((q) => q.se === 'se_flee'), 'a miss plays the dodge sound (se_flee) on the contact frame');
  }
}
// [F87] faint: a slide, at least FAINT_FLOOR frames at every speed
for (const sp of ['1x', '2x', '4x']) {
  const lens = []; let n = 0, sunk = 0;
  for (const { prev, m } of runs[sp].log) {           // the ticks that ran the faint step (the last one ends it)
    if ((m.cur && m.cur.k === 'faint') || (prev.cur && prev.cur.k === 'faint' && !(m.cur && m.cur.k === 'faint'))) { n++; if (m.cur && m.cur.k === 'faint') sunk = Math.max(sunk, m.shown[m.cur.unit].sink | 0); }
    if (!(m.cur && m.cur.k === 'faint') && n) { lens.push(n); n = 0; }
  }
  c.ok(lens.length >= 1 && lens.every((x) => x >= Math.min(FAINT_FLOOR, TIMING.faint)), sp + ': every faint lasts at least ' + FAINT_FLOOR + ' frames (' + J(lens) + ')');
  c.ok(sunk >= 24, sp + ': the fainted Pokemon slides down out of its place (' + sunk + ' px)');
}
// [F83/F33] the VICTORY banner before the result
for (const sp of ['1x', '4x']) {
  const log = runs[sp].log;
  const k = log.findIndex((x) => x.m.cur && x.m.cur.k === 'clear'), r = log.findIndex((x) => x.m.scene === 'result');
  const len = log.filter((x) => (x.m.cur && x.m.cur.k === 'clear') || (x.prev.cur && x.prev.cur.k === 'clear')).length;
  c.ok(k >= 0 && r > k, sp + ': the stage\'s end shows its VICTORY banner over the map before the result');
  c.ok(len >= Math.min(CLEAR_FLOOR, TIMING.clear), sp + ': the banner is held at least ' + CLEAR_FLOOR + ' frames (' + len + ')');
  if (k >= 0) {
    const v = T.view(log[k + 2].m);
    const want = quick.env.msg('result.win', { foeName: quick.env.foeName }).split('\\p')[0].replace(/\n/g, ' ').trim();
    c.ok(v.clear && v.clear.lines[0] === word('victory') && v.clear.lines.slice(1).join(' ') === want, sp + ': the banner reads VICTORY and the ROM\'s own result.win line for the Leader', J(v.clear));
    c.eq(A.songFor({ scene: 'quick', inner: log[k].m }, A.buildSongPlan({ rom, G, manifest: JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8')) })), { key: 'victory_gym', then: null }, sp + ': the victory music starts with the banner');
  }
}
// [F93] the typewriter
{
  const k = L1.findIndex((x) => x.m.cur && x.m.cur.k === 'msg' && x.m.cur.t === 1);
  const v1 = T.view(L1[k].m), full = v1.msgFull.join('');
  c.ok(v1.msg.join('').length < full.length && v1.msg.join('').length >= 1, 'a message types itself in: frame 1 shows ' + J(v1.msg) + ' of ' + J(v1.msgFull));
  const v2 = T.view(L1[k + 1].m);
  c.eq(glyphs(v2.msg.join('')).length - glyphs(v1.msg.join('')).length, scaledTiming(TIMING, '1x').cps, 'one letter a frame at 1x (the ROM\'s fast text speed)');
  c.eq([scaledTiming(TIMING, '2x').cps, scaledTiming(TIMING, '4x').cps, scaledTiming(TIMING, 'skip').cps >= 100], [2, 4, true], 'two letters a frame at 2x, four at 4x, the whole line in SKIP');
  const pr = T.press(L1[k].m, 'a').model;
  c.eq(T.view(pr).msg.join(''), full, 'A shows the whole line first (it does not skip the line)');
  c.ok(pr.cur && pr.cur.k === 'msg', '... and the line stays up until the next A or its hold');
}
// [F92/F164] the send-out
{
  const m0 = T.begin(1);
  const foes = m0.sim.units.filter((u) => u.side === 1), mine = m0.sim.units.filter((u) => u.side === 0);
  c.ok([...foes, ...mine].every((u) => m0.shown[u.id].visible === false), 'nobody stands on the map before the send-out');
  const outs = [];
  let m = m0;
  for (let i = 0; i < 3000 && !(m.cur && m.cur.k === 'banner'); i++) { const prev = m; m = T.tick(m).model; for (const q of A.cuesBetween(prev, m)) outs.push(q); }
  const cries = outs.filter((q) => q.cry).map((q) => q.cry), opens = outs.filter((q) => q.se === 'se_ball_open').length;
  c.eq(cries.length, foes.length + mine.length, 'every unit sent out cries as it appears (' + cries.length + ')');
  c.eq(opens, foes.length + mine.length, 'a trainer\'s and your Pokemon come out of the ROM ball (se_ball_open each)');
  c.ok([...foes, ...mine].every((u) => m.shown[u.id].visible), 'everyone is out when the first banner comes');
  // a wild one: no ball, only its cry
  const fake = (vis) => ({ shown: { F0: { visible: vis } }, sim: { units: [{ id: 'F0', species: 16, side: 1, alive: true }] }, cur: { k: 'sendout', units: ['F0'], ball: false, t: 1 } });
  c.eq(A.cuesBetween(fake(false), fake(true)), [{ cry: 16, mode: 'normal' }], 'a wild Pokemon appears with its cry, no ball');
  const v = T.view(m0);
  c.ok(!v.turnTag, 'the turn box is not up while the stage opens');
}
// [F166] RETRY / START skip the opening
{
  const full = T.begin(1), skip = T.begin(1, null, { skipIntro: true });
  const firstKinds = (m) => { const ks = []; for (let i = 0; i < 4000 && !(m.cur && m.cur.k === 'banner'); i++) { if (m.cur && ks[ks.length - 1] !== m.cur.k) ks.push(m.cur.k); m = T.tick(m).model; } return ks; };
  c.ok(firstKinds(full).includes('msg') && !firstKinds(skip).includes('msg'), 'RETRY (skipIntro) opens without the trainers\' lines: ' + J(firstKinds(skip)));
  let m = T.tick(full).model; m = T.press(m, 'start').model;
  c.ok(m.queue.length && (m.queue[0].k === 'banner' || (m.cur && m.cur.k === 'banner')) && m.sim.units.every((u) => !u.alive || m.shown[u.id].visible), 'START while the stage opens skips straight to the first banner, everyone out');
  // the campaign's RETRY
  const lost = G.C.init({ seed: 1 });
  void lost;
}
// [F35] the foe's name
{
  for (const tid of [558, 605, 251]) {
    const nm = foeNameOf(G.kit, readTrainer(rom, G.kit.pack, tid));
    c.ok(!/\?\?\?|\{PK\}|\{MN\}|\{FD\}/.test(nm) && /Silver$/.test(nm) && /Pokémon Trainer/.test(nm), 'rival trainer ' + tid + ' is named in the battle lines: ' + J(nm));
  }
  c.eq(foeNameOf({ lines: null }, { className: 'Youngster', name: '???' }), 'Youngster ' + word('rivalName'), 'without the ROM\'s rival name the words.js RIVAL stands in');
  c.eq(foeNameOf(G.kit, { className: 'Bird Keeper', name: 'Abe' }), 'Bird Keeper Abe', 'an ordinary trainer keeps the ROM name');
}
// the ROM lines
{
  const R = romLines(rom), rep = R.report();
  c.ok(Object.keys(LINES).every((k) => rep[k] === 'pinned') && rep.rival === 'pinned', 'every ROM line is at its pinned offset in this ROM', J(rep));
  c.eq([R.grew('Cyndaquil', 6), R.learned('Cyndaquil', 'Ember'), R.caught('Pidgey')], ['Cyndaquil grew to Lv. 6!', 'Cyndaquil learned Ember!', 'Gotcha! Pidgey was caught!'], 'the level-up / learned / caught lines compose like the ROM\'s');
  c.ok(/^GOLD is out of usable\nPokémon!\\pGOLD whited out!$/.test(R.whiteout('GOLD')), 'the white-out line: two pages, the player named twice', J(R.whiteout('GOLD')));
  // a broken pin falls back to the search, then to null
  const bent = Uint8Array.from(rom); bent[LINES.grew.at + 8] ^= 0x7f;
  const R2 = romLines(bent);
  c.ok(R2.report().grew === 'found' || R2.report().grew === 'missing', 'a bent pinned line is searched for, or reported missing (' + R2.report().grew + ')');
}

/* ---------------------------------------------------------------- 2. the campaign: EXP screen, loss, cards */
{
  // (integrated v1) Route 30, a rout: Cherrygrove is a SURVIVE stage; here it was won without a knock-out (seeds 1-6 tried), so it gave no EXP
  let cc = campaignStage('route30', { seed: 3, level: 4 });
  // every member one EXP point short of its next level, so the win surely levels somebody up (the level-up page is tested, never skipped)
  { const { expAt } = await tmod('progress.js'); for (const m of cc.run.roster) m.exp = expAt(G.kit.pack, m.species, m.level + 1) - 1; }
  cc = playCampaignStage(cc, { maxSteps: 600000 }).c;
  while (cc.scene === 'story') cc = G.press(cc, 'a').model;
  c.eq(cc.scene, 'gain', 'the Route 30 win reaches the EXP screen');
  if (cc.scene === 'gain') {
    const v0 = G.C.view(cc);
    c.eq([v0.header, v0.phase], [word('victory'), 'fill'], 'the EXP screen\'s header says VICTORY and its bars start filling');
    png(G.render(cc).rgba, 'gain-start');
    const plan = A.buildSongPlan({ rom, G, manifest: JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8')) });
    c.eq(A.songFor(cc, plan).key, 'victory', 'the bars fill under the victory music');
    const cues = []; let prev = cc, bars = [];
    for (let i = 0; i < 400 && cc.gain.phase === 'fill'; i++) { cc = G.tick(cc).model; cues.push(...A.campaignCues(prev, cc, plan)); bars.push(G.C.view(cc).cells.map((x) => x.bar)); if (i === 24) png(G.render(cc).rgba, 'gain-filling'); prev = cc; }
    const up = cc.gain.rows.some((r) => r.up);
    c.ok(up, 'somebody levelled up (a member one EXP point short of its level)');
    c.ok(bars.length > 20 && bars.some((b, i) => i && J(b) !== J(bars[i - 1])), 'the ROM EXP bars move as they fill (' + bars.length + ' frames)');
    c.ok(!up || cues.some((q) => q.se === 'se_exp_max'), 'a bar that fills up plays SE-EXP-MAX (the level counts up on it)', J(cues));
    c.ok(A.campaignCues({ scene: 'story' }, { ...cc, gain: { ...cc.gain, phase: 'fill' } }).some((q) => q.se === 'se_exp'), 'the fill starts with SE-EXP');
    if (up) {
      c.eq(cc.gain.phase, 'lv', 'then the level-up pages');
      const v = G.C.view(cc);
      c.ok(/grew to Lv\. \d+!$/.test(v.msg.join(' ')) && v.lvPanel && v.lvPanel.rows.length === 6 && v.lvPanel.rows.every((r) => r.rise >= 0) && v.lvPanel.rows.some((r) => r.rise > 0), 'a level-up page: the ROM "grew to Lv." line and the six stats with their rise', J({ msg: v.msg, rows: v.lvPanel && v.lvPanel.rows }));
      c.eq(A.songFor(cc, plan).key, 'levelup', 'the level-up fanfare plays on the level-up page');
      const fr = G.render(cc).rgba; png(fr, 'levelup-page'); c.ok(new Set(Array.from({ length: 400 }, (_, i) => fr[i * 384])).size > 4, 'the level-up page is drawn');
    }
    for (let i = 0; i < 40 && cc.scene === 'gain'; i++) cc = G.press(cc, 'a').model;
    c.ok(cc.scene !== 'gain', 'A steps through the EXP screen to the next screen (' + cc.scene + ')');
  }
}
{
  let cc = campaignStage('violet-gym', { seed: 3, level: 5 });
  cc = playCampaignStage(cc, { maxSteps: 600000 }).c;
  c.eq(cc.scene, 'lost', 'a level-5 squad loses the Violet Gym');
  if (cc.scene === 'lost') {
    const v0 = G.C.view(cc);
    png(G.render(cc).rgba, 'lost-whiteout');
    c.ok(v0.msg && /out of usable/.test(v0.msg.join(' ')) && !v0.menu, 'the loss opens on the ROM white-out line, no menu yet', J(v0.msg));
    let k = 0; while (G.C.view(cc).msg && !G.C.view(cc).menu && k++ < 6) cc = G.press(cc, 'a').model;
    const v = G.C.view(cc); png(G.render(cc).rgba, 'lost-retry');
    c.ok(v.menu && v.menu.rows.map((r) => r.id).join() === 'retry,back', 'then RETRY / BACK');
    const w = Math.max(...v.msg.map((ln) => G.kit.ui.measure('normal', ln)));
    c.ok(w <= v.msgW && v.msgW + 8 + 6 <= v.menu.x, 'the loss line wraps left of the RETRY / BACK window (' + w + ' px of ' + v.msgW + ', window at ' + v.menu.x + ')');
    c.ok(/Falkner/.test(v.msg.join(' ')), 'the loss line names the Leader');
    c.ok(v.summary && v.summary.lines[0] === 'Violet City' && J(v.summary.lines[1]).includes('TURN') && J(v.summary.lines[1]).includes('FOES LEFT'), 'the summary: the stage, the turn, the foes left', J(v.summary && v.summary.lines));
    const r = G.press(cc, 'a').model;
    c.ok(r.scene === 'battle' && !r.inner.queue.some((x) => x.k === 'msg'), 'RETRY starts at the send-out (no trainer lines)', J(r.inner.queue.slice(0, 4).map((x) => x.k)));
  }
}
// the cards and the campaign sounds
{
  const roster = [{ species: 155 }, { species: 158 }];
  c.eq(A.campaignCues({ scene: 'party', run: { roster } }, { scene: 'member', member: { i: 1 }, run: { roster } }), [{ cry: 158, mode: 'normal' }], 'a member card opens with its cry');
  const rec = (cur) => ({ scene: 'recruit', recruit: { options: [{ species: 16 }, { species: 19 }], cursor: cur }, run: { roster } });
  c.eq(A.campaignCues(rec(0), rec(1)), [{ cry: 19, mode: 'normal' }], 'the recruit card under the cursor cries');
  const plan = A.buildSongPlan({ rom, G, manifest: JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8')) });
  c.eq(A.campaignCues({ scene: 'starter', cur: 1, zone: 'johto' }, { scene: 'starter', cur: 1, zone: 'johto', confirm: { cur: 0 } }, plan), [{ cry: plan.starters[1], mode: 'normal' }], 'the starter cries at the YES / NO prompt');
  c.eq(A.campaignCues({ scene: 'recruit', run: { roster } }, { scene: 'world', run: { roster: [...roster, { species: 16 }] } }), [{ se: 'se_ball_throw' }, { fan: 'MUS-CAUGHT' }], 'a recruit: the ball throw, then the ROM caught fanfare');
  c.eq(A.campaignCues({ scene: 'world' }, { scene: 'world', wmsg: [word('saved')] }), [{ se: 'se_save' }], 'a save plays se_save');
  c.eq(A.songFor({ scene: 'loot', run: { starter: 155, region: 'johto' }, battle: { kind: 'wild', stage: -1 } }, plan), { key: 'item', then: 'victory' }, 'the spoils: the ROM item fanfare');
}

/* ---------------------------------------------------------------- 3. music and sounds by ROM name */
{
  const plan = A.buildSongPlan({ rom, G, manifest: JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8')) });
  const need = ['SE-MUGSHOT', 'SE-BRIDGE-WALK', 'SE-LEDGE', 'SE-M-STAT-INCREASE', 'SE-M-STAT-DECREASE', 'MUS-CAUGHT', ...Object.values(A.PHASE_TWIN)];
  c.ok(need.every((n) => Number.isInteger(plan.names[n])), 'every sound / song the presentation names is in the ROM\'s name tables', J(need.filter((n) => !Number.isInteger(plan.names[n]))));
  c.eq([plan.names['SE-USE-ITEM'], plan.names['MUS-CAUGHT'], plan.names['MUS-VS-RIVAL']], [1, 352, 481], 'the name tables read: SE-USE-ITEM = 1, MUS-CAUGHT = 352, MUS-VS-RIVAL = 481');
  c.eq(A.encounterSong(rom, 558), 860, 'the rival\'s ROM encounter music (trainer +29 -> the table at 0x447620) is song 860');
  const stage0 = G.story.stages.findIndex((s) => s.id === 'cherrygrove');
  const enc = plan.stageEnc(stage0, 155);
  c.ok(enc > 0, 'the Cherrygrove stage has its trainer\'s encounter music (' + enc + ')');
  const mm = (o) => ({ sim: { units: [{ side: 1, alive: true }, { side: 1, alive: o.left > 1 }, { side: 0, alive: true }] }, intro: !!o.intro, shownPhase: o.phase === undefined ? 0 : o.phase });
  c.eq(A.stageBattleSong(mm({ intro: true, left: 2 }), 'battle_rival', plan, enc), 'sgsong:' + enc + '|battle_rival', 'while the stage opens: the trainer\'s encounter music');
  c.eq(A.stageBattleSong(mm({ left: 2 }), 'battle_rival', plan, enc), 'battle_rival', 'from the first banner: the battle song');
  c.eq(A.stageBattleSong(mm({ left: 2, phase: 1 }), 'battle_rival', plan, enc), 'sgsong:' + plan.names['MUS-VS-RIVAL'] + '|battle_rival', 'the enemy phase: its own arrangement');
  c.eq(A.stageBattleSong(mm({ left: 1, phase: 1 }), 'battle_normal', plan, enc), 'battle_hard', 'the last foe of a trainer stage: the leader\'s battle song');
  c.eq(A.stageBattleSong(mm({ left: 1 }), 'battle_easy', plan, 0, true), 'battle_easy', '... not in a wild stage');
  // the stage cues
  const S = (o) => ({ shown: o.shown || {}, sim: { units: o.units || [] }, cur: o.cur || null, mode: o.mode || 'busy', cursor: o.cursor | 0, gx: o.gx || null, hitAt: null, status: o.status || null });
  c.ok(A.cuesBetween(S({}), S({ cur: { k: 'banner', side: 1, turn: 1, t: 0 } })).some((q) => q.sg === 'SE-MUGSHOT'), 'a phase banner plays SE-MUGSHOT');
  c.ok(A.cuesBetween(S({}), S({ cur: { k: 'statfx', unit: 'P0', stat: 'atk', delta: 1 } })).some((q) => q.sg === 'SE-M-STAT-INCREASE') && A.cuesBetween(S({}), S({ cur: { k: 'statfx', unit: 'P0', stat: 'atk', delta: -1 } })).some((q) => q.sg === 'SE-M-STAT-DECREASE'), 'a stat change plays the ROM stat up / down sound');
  c.ok(A.cuesBetween(S({}), S({ cur: { k: 'useItem', unit: 'P0', item: 17 } })).some((q) => q.se === 'se_use_item'), 'an item used plays se_use_item');
  const walk = (x, oy = 0) => S({ shown: { P0: { x, y: 0, oy } }, cur: { k: 'walk', unit: 'P0', path: [0, 1], t: 0 } });
  c.ok(A.cuesBetween(walk(14), walk(16)).some((q) => q.sg === 'SE-BRIDGE-WALK') && A.cuesBetween(walk(30, -3), walk(32)).some((q) => q.sg === 'SE-LEDGE') && A.cuesBetween(walk(6), walk(8)).length === 0, 'arriving on a cell plays a footstep (over a ledge: SE-LEDGE); between cells none');
  { let steps = 0, cells = 0; for (const { prev, m } of L1) { if (A.cuesBetween(prev, m).some((q) => q.sg === 'SE-BRIDGE-WALK' || q.sg === 'SE-LEDGE')) steps++; if (prev.cur && prev.cur.k === 'walk' && m.cur === null) cells += Math.max(0, prev.cur.path.length - 1); }
    c.ok(steps >= 10, 'a real stage plays its footsteps (' + steps + ' for the walks of the seed-1 battle)'); }
  const free = (cur, tick) => S({ mode: 'free', cursor: cur, gx: { tick } });
  c.ok(A.cuesBetween(free(1, true), free(2, true), 0, 'right').some((q) => q.se === 'se_cursor') && A.cuesBetween(free(1, false), free(2, false), 0, 'right').length === 0, 'the map cursor ticks per cell, and not when CURSOR SE is off');
  const drain = (to, side = 0) => ({ shown: {}, sim: { units: [{ id: 'P0', side, maxHp: 50 }] }, cur: { k: 'drain', unit: 'P0', from: 40, to, t: 3 } });
  c.ok(A.cuesBetween(drain(8), { shown: {}, sim: { units: [{ id: 'P0', side: 0, maxHp: 50 }] }, cur: { k: 'msg' } }).some((q) => q.low) && !A.cuesBetween(drain(20), { shown: {}, sim: { units: [{ id: 'P0', side: 0, maxHp: 50 }] }, cur: { k: 'msg' } }).some((q) => q.low), 'an HP drain of yours that ends in the red (<= 1/5) starts the ROM low-HP beep; one that stays out of it does not');
  c.ok(A.cuesBetween(S({}), S({ cur: { k: 'endDuel' } })).some((q) => q.lowStop), 'the beep stops when the exchange ends');
  const sound = await import(new URL('file:///' + path.join(root, 'pokemonarena', 'js', 'sound_system.js').replace(/\\/g, '/')).href).catch(() => null);
  if (sound && sound.isLowHp) { let same = true; for (let mx = 2; mx < 120; mx += 7) for (let hp = 0; hp <= mx; hp++) if (sound.isLowHp(hp, mx) !== A.lowHp(hp, mx)) same = false; c.ok(same, 'the low-HP rule is the Arena\'s isLowHp'); }
  const st = S({ mode: 'status', status: { unit: 'P0' }, units: [{ id: 'P0', species: 155, side: 0 }] });
  c.eq(A.cuesBetween(S({ mode: 'free' }), st), [{ cry: 155, mode: 'normal' }], 'a STATUS card opens with the Pokemon\'s cry');
}

/* ---------------------------------------------------------------- 4. the ROM move animation (the Arena's animator, real) */
{
  const MA = await import(new URL('file:///' + path.join(root, 'pokemonarena', 'js', 'move_anim.js').replace(/\\/g, '/')).href);
  const coverage = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'js', 'anim_coverage.json'), 'utf8'));
  const animator = await MA.createMoveAnimator({ rom, coverage });
  // Growl (move 45): its script plays the user's cry
  const cries = []; const run = animator.start('move', 45, { attacker: { side: 0, x: 72, y: 80, species: 155, visible: true, level: 5, w: 64, h: 64 }, target: { side: 1, x: 176, y: 40, species: 16, visible: true, level: 5, w: 64, h: 64 }, isDouble: false, args: [], animArg: 0, terrain: 0, seed: 1 });
  run.on('cry', (e) => cries.push(e.species));
  for (let i = 0; i < 400 && !run.done; i++) run.step();
  c.ok(cries.includes(155), 'Growl\'s ROM animation plays the user\'s cry (' + J(cries) + ')');
  for (const setting of ['on', 'map', 'off']) {
    const snd = [];
    const TA = AN.createTacticsAnim({ ui: quick.kit.ui, sounds: { effect: (i) => snd.push(i), cry: (s) => snd.push('cry' + s) }, nameOf: (sp) => quick.kit.pack.species[sp].name });
    TA.setAnimator(animator);
    const p = makePlayer(quick);
    let m = T.begin(1), cutFrames = 0, map0 = null, cut0 = null, ended = 0;
    for (let i = 0; i < 200000; i++) {
      const r = TA.frame(m, T, setting);
      if (r) { m = r; ended++; c.ok(m.cur && m.cur.k === 'strike' && m.cur.cut === 1, setting + ': when the cut-in ends the strike goes straight to its contact'); if (ended >= 2) break; }
      if (TA.holds()) { cutFrames++; if (cutFrames === 30) { cut0 = TA.render(m, T).rgba; map0 = quick.screen.render(T.view(m)).rgba; if (setting === 'on') png(cut0, 'cutin-30'); } if (setting === 'on' && cutFrames === 12) png(TA.render(m, T).rgba, 'cutin-12'); continue; }   // (hpanim) the animation holds the stage; after it the scene stays while the stage runs
      const k = p.next(m); if (k === null) break; m = k === 'tick' ? T.tick(m).model : T.press(m, k).model;
      if (setting !== 'on' && TA.state().bgRuns >= 2 && !TA.active()) { for (let j = 0; j < 120; j++) { TA.frame(m, T, setting); } break; }
      if (setting === 'off' && i > 20000) break;
    }
    const s = TA.state();
    if (setting === 'on') {
      c.ok(s.cuts >= 2 && cutFrames > 20, 'ANIM ON: strikes play as ROM cut-ins (' + s.cuts + ' cut-ins, ' + cutFrames + ' frames)');
      c.ok(cut0 && fnv(cut0) !== fnv(map0) && new Set(Array.from({ length: 600 }, (_, i) => cut0[i * 256] << 16 | cut0[i * 256 + 1] << 8 | cut0[i * 256 + 2])).size > 12, 'the cut-in is its own picture (the ROM battle screen), not the map');
      c.ok(s.sounds >= 1 && snd.length >= 1, 'the cut-in plays the move\'s own ROM sounds (' + s.sounds + ')');
    } else if (setting === 'map') {
      c.ok(s.cuts === 0 && s.bgRuns >= 1 && s.sounds >= 1, 'ANIM MAP: no cut-in, the move\'s ROM sounds still play (' + s.bgRuns + ' runs, ' + s.sounds + ' sounds)');
    } else {
      c.ok(s.cuts === 0 && s.bgRuns === 0, 'ANIM OFF: no cut-in and no move sounds', J(s));
    }
  }
  c.eq([AN.wantsCut({ sid: 1 }, 'on', 'exact', '2x'), AN.wantsCut({ sid: 1 }, 'on', 'fallback', '2x'), AN.wantsCut({ sid: 1 }, 'on', 'exact', 'skip'), AN.wantsCut({ sid: 1 }, 'map', 'exact', '2x')], [true, false, false, false], 'a cut-in only for a playable animation, in ON, never in SKIP');
  // skip
  const TA = AN.createTacticsAnim({ ui: quick.kit.ui }); TA.setAnimator(animator);
  const p = makePlayer(quick); let m = T.begin(1);
  for (let i = 0; i < 100000 && !TA.active(); i++) { TA.frame(m, T, 'on'); if (TA.active()) break; const k = p.next(m); if (k === null) break; m = k === 'tick' ? T.tick(m).model : T.press(m, k).model; }
  c.ok(TA.active() && TA.skip(), 'A during a cut-in ends its animation');
  const r = TA.frame(m, T, 'on');
  c.ok(r && TA.active() && !TA.holds() && r.cur.cut === 1, '... and the stage takes over at the contact frame (hpanim: the battle scene stays up for the drain)');
  { let mm = r, n = 0; for (; n < 4000 && TA.active(); n++) { const r2 = TA.frame(mm, T, 'on'); if (r2) mm = r2; if (TA.holds()) continue; const k = p.next(mm); if (k === null) break; mm = k === 'tick' ? T.tick(mm).model : T.press(mm, k).model; }
    c.ok(!TA.active(), '... and the scene closes back to the map when the exchange ends (' + n + ' frames)'); }
}

/* ---------------------------------------------------------------- 5. the page (muted headless Chrome) */
if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  const H = 'window.__tacticsHub';
  const srv = await startServer();
  try {
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (p) => {
      await p.navigate(BASE + '/pokemonTactics/?seed=4');
      await p.waitFor(`${H} && ${H}.state === 'ready'`, { timeoutMs: 90000 });
      await p.waitFor(`${H}.animReady === true`, { timeoutMs: 60000 }).catch(() => null);
      c.ok(await p.eval(`${H}.animReady === true`), 'browser: the page loaded the ROM move animator', await p.eval(`${H}.animError || ''`));
      await p.eval(`${H}.pause(true)`);
      for (let i = 0; i < 8; i++) { const v = await p.eval(`${H}.cview().title.menu`); if (v.rows[v.cursor].id === 'quick') break; await p.eval(`${H}.press('down')`); }
      for (let i = 0; i < 12 && !(await p.eval(`${H}.campaign().scene === 'quick' && !!${H}.model().sim`)); i++) await p.eval(`${H}.press('a')`);
      const player = makePlayer(G.quick);
      let cutSeen = false, canvasCut = null, canvasMap = null;
      for (let i = 0; i < 20000 && !cutSeen; i++) {
        const st = await p.eval(`${H}.anim()`);
        if (st && st.active) { await p.eval(`${H}.tick(20)`); canvasCut = await p.eval(`${H}.canvasHash()`); canvasMap = await p.eval(`${H}.frameHash()`); cutSeen = true; break; }
        const m = await p.eval(`${H}.model()`);
        const k = player.next(m); if (k === null) break;
        if (k === 'tick') await p.eval(`${H}.tick(1)`); else await p.eval(`${H}.press(${J(k)})`);
      }
      c.ok(cutSeen, 'browser: a strike in the quick battle plays its ROM cut-in');
      c.ok(canvasCut && canvasMap && canvasCut !== canvasMap, 'browser: the canvas shows the cut-in, not the map', J([canvasCut, canvasMap]));
      await p.eval(`${H}.press('a')`); await p.eval(`${H}.tick(2)`);
      c.ok(!(await p.eval(`${H}.anim().holds`)), 'browser: A ends the cut-in\'s animation (hpanim: the scene stays for the drain)');
      for (let i = 0; i < 200 && (await p.eval(`${H}.anim().active`)); i++) await p.eval(`${H}.tick(5)`);   // (the exchange's lines read themselves out)
      c.ok(!(await p.eval(`${H}.anim().active`)), 'browser: ... and the scene closes back to the map when the exchange ends');
      c.ok((await p.eval(`${H}.anim().sounds`)) >= 1, 'browser: the cut-in delivered its ROM sounds to the page');
    });
  } finally { stopServer(srv); await reapLeaks(); }
}
c.finish();
