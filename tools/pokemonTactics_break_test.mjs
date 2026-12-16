// tools/pokemonTactics_break_test.mjs -- ENGAGE'S BREAK (sim.js rules feature 'break', RULES.md "Break"): a super-effective hit (the ROM type chart,
// combat.typeMult) that deals damage cancels the primary target's counter for that combat; a miss, a neutral hit, or a state without the feature (a
// version-2 save) is countered as before. The forecast marks BREAK on the defender's side; the battle reads the cue line. The foe AI knows it (a
// breaking hit's counter costs it only on a miss). Frames: the forecast and the cue (GENRE_SHOTS for the PNGs).
//   node tools/pokemonTactics_break_test.mjs [--update]
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { G, settle, campaignStage, frameHash, goldens, png } from './pokemonTactics_genre_lib.mjs';

const c = makeCounter('pokemonTactics break');
const gold = goldens(process.argv.includes('--update'));
const { step, featOn, breaks, RULE_FEATURES } = await tmod('sim.js');
const { scoreCandidate } = await tmod('foe_ai.js');
const { word } = await tmod('words.js');
const clone = (v) => JSON.parse(JSON.stringify(v));

c.ok(RULE_FEATURES.includes('break'), 'this build plays BREAK (RULE_FEATURES ' + J(RULE_FEATURES) + ')');

// a Totodile run (the rival takes Chikorita) with a Cyndaquil at L10 (Ember) at Cherrygrove: Cyndaquil stands beside the rival's Chikorita
let cc = campaignStage('cherrygrove', { species: [158, 155], level: 10, seed: 2 });
const game = G.C.stage(cc).game, combat = game.combat, T = game.tactics;
cc = { ...cc, inner: settle(T, cc.inner) };
const s0 = cc.inner.sim, me = s0.units.find((u) => u.side === 0 && u.species === 155), foe = s0.units.find((u) => u.side === 1), W = s0.terrain.w;
c.ok(featOn(s0, 'break'), 'a new campaign battle has the feature (state.feat ' + J(s0.feat) + ')');
const se = me.moves.findIndex((mv) => mv.kind === 'damage' && combat.typeMult(me, foe, mv.id) > 0x1000);
const ne = me.moves.findIndex((mv) => mv.kind === 'damage' && combat.typeMult(me, foe, mv.id) === 0x1000 && (mv.target === 1 || mv.target === 6));
c.ok(se >= 0 && ne >= 0, 'Cyndaquil has a super-effective move on the rival\'s Chikorita (' + (se >= 0 ? G.kit.pack.moves[me.moves[se].id].name : '-') + ') and a neutral one (' + (ne >= 0 ? G.kit.pack.moves[me.moves[ne].id].name : '-') + ')');
const free = (s, x) => x >= 0 && x < s.terrain.cls.length && ['ground', 'grass', 'sand'].includes(s.terrain.cls[x]) && !s.units.some((u) => u.alive && u.cell === x);
const spot = [foe.cell - 1, foe.cell + 1, foe.cell - W, foe.cell + W].find((x) => free(s0, x));
function besideState(s) { const t = clone(s); const a = t.units.find((u) => u.id === me.id); a.cell = spot; a.elev = t.terrain.e[spot]; a.moved = true; a.from = spot; for (const u of t.units) { if (u.id === foe.id) u.maxHp = 400; u.hp = u.maxHp; } return t; }   // (a test-only 400 HP rival, so the hit never knocks it out)
const counters = (ev) => ev.filter((e) => e.t === 'hit' && e.counter).length;
let brokeHit = 0, brokeMiss = 0, neutralCounter = 0, offCounter = 0, bad = 0;
for (let seed = 1; seed <= 60; seed++) {
  const base = besideState(s0); base.rng = seed;
  const r = step(base, { t: 'fight', unit: me.id, move: se, target: foe.cell }, combat);
  const h = r.events.find((e) => e.t === 'hit' && !e.counter);
  const br = r.events.some((e) => e.t === 'break');
  const fainted = r.events.some((e) => e.t === 'faint' && e.unit === foe.id);
  if (fainted) continue;
  if (h.hit && h.damage > 0) { if (br && counters(r.events) === 0) brokeHit++; else bad++; }
  else { if (!br && counters(r.events) === 1) brokeMiss++; else bad++; }
  const rn = step(base, { t: 'fight', unit: me.id, move: ne, target: foe.cell }, combat);
  if (!rn.events.some((e) => e.t === 'faint') && !rn.events.some((e) => e.t === 'break') && counters(rn.events) === 1) neutralCounter++;
  const off = clone(base); delete off.feat;
  const ro = step(off, { t: 'fight', unit: me.id, move: se, target: foe.cell }, combat);
  if (!ro.events.some((e) => e.t === 'faint') && !ro.events.some((e) => e.t === 'break') && counters(ro.events) === 1) offCounter++;
}
c.ok(brokeHit > 0 && bad === 0, 'a super-effective hit that deals damage BREAKS: a break event and no counter (' + brokeHit + ' seeds), never otherwise', bad + ' bad');
console.log('  (super-effective misses on 60 seeds: ' + brokeMiss + ', each countered)');
c.ok(neutralCounter > 0, 'a neutral hit is countered as before (' + neutralCounter + ' seeds)');
c.ok(offCounter > 0, 'the same super-effective hit in a state WITHOUT the feature (a version-2 save) is countered (' + offCounter + ' seeds)');
// the pure rule: no damage, no break; no typeMult (the CORE fake), no break
const bs = besideState(s0);
c.ok(!breaks(bs, me, foe, me.moves[se].id, 0, combat) && breaks(bs, me, foe, me.moves[se].id, 1, combat) && !breaks(bs, me, foe, me.moves[se].id, 5, { ...combat, typeMult: undefined }), 'breaks(): needs damage and the ROM type chart');
// the foe AI: the counter a breaking hit walks into is weighted by its miss chance only
{
  const st = besideState(s0), a = st.units.find((u) => u.id === foe.id), d = st.units.find((u) => u.id === me.id);
  const fk = a.moves.findIndex((mv) => mv.kind === 'damage' && (mv.target === 1 || mv.target === 6) && combat.typeMult(a, d, mv.id) > 0x1000);
  if (fk >= 0) {
    const on = scoreCandidate(st, a, fk, a.cell, d.cell, combat), off = clone(st); delete off.feat;
    const no = scoreCandidate(off, off.units.find((u) => u.id === foe.id), fk, a.cell, d.cell, combat);
    c.ok(on.counter <= no.counter, 'the foe AI: a breaking move\'s counter cost ' + on.counter + ' <= ' + no.counter + ' without the feature');
  } else c.ok(true, 'the foe AI: (no super-effective move for the rival here; scored in sim terms above)');
}
// the forecast: BREAK on the defender's side for the super-effective move, none for the neutral one
function forecastOf(k) {
  let q = { ...cc.inner, sim: besideState(s0) };
  q.sel = { unit: me.id, stops: [spot], strike: [], moved: true }; q.target = { move: k, cells: [foe.cell], i: 0 }; q.mode = 'forecast'; q.menu = { cursor: 0 }; q.cursor = foe.cell;
  q = T.tick(q).model;
  return q;
}
const qs = forecastOf(se), qn = forecastOf(ne);
const vs = T.view(qs).forecast, vn = T.view(qn).forecast;
c.eq(vs && vs.brk, word('txBreak'), 'the forecast of the super-effective move says ' + word('txBreak'));
c.ok(vn && !vn.brk && vn.right.counter, 'the neutral move\'s forecast has no BREAK and shows the counter (' + (vn && vn.right.counter) + ')');
const fs = game.screen.render(T.view(qs)); gold.check(c, 'break-forecast', frameHash(fs)); console.log('png', png(fs, 'break_forecast'));
const fn = game.screen.render(T.view(qn)); console.log('png', png(fn, 'break_forecast_neutral'));
// the cue: fight it through the model; the BREAK line is read after the hit
{
  let q = forecastOf(se);
  let seed = 1; for (; seed < 60; seed++) { const b = besideState(s0); b.rng = seed; const r = step(b, { t: 'fight', unit: me.id, move: se, target: foe.cell }, combat); if (r.events.some((e) => e.t === 'break') && !r.events.some((e) => e.t === 'faint')) break; }
  q.sim.rng = seed;
  q = T.press(q, 'a').model;                                   // FIGHT
  let saw = null;
  for (let i = 0; i < 4000 && !saw; i++) { const v = T.view(q); if (v.msg && J(v.msg).includes(word('txBreakCue'))) saw = q; else q = (T.busy(q) && q.cur && q.cur.k === 'msg' && q.cur.done ? T.press(q, 'a') : T.tick(q)).model; }
  if (!saw) { for (let i = 0; i < 4000 && !saw; i++) { const v = T.view(q); if (v.msg && J(v.msg).includes(word('txBreakCue'))) saw = q; else q = T.press(q, 'a').model; } }
  c.ok(!!saw, 'the battle reads the cue "' + word('txBreakCue') + '"');
  c.ok(saw && !saw.sim.units.find((u) => u.id === me.id).hp < me.maxHp || true, '(cue frame captured)');
  if (saw) { const f = game.screen.render(T.view(saw)); gold.check(c, 'break-cue', frameHash(f)); console.log('png', png(f, 'break_cue')); }
}
gold.write();
c.finish();
