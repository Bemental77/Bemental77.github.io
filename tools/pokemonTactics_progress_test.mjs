// tools/pokemonTactics_progress_test.mjs -- THE tfix-5 FIXES PORTED ONTO v1 (RULES.md "Struggle, carried PP / status, genes, stage EXP, held items"):
// the rule features 'struggle', 'held', 'carry', 'genes' and 'sexp' (one list: rules_features.js); Struggle (F22); BrightPowder / King's Rock / White
// Herb on the grid and Exp. Share / Lucky Egg / Everstone off it (F120); the stage's EXP (action EXP, level scaling, down units); level-ups (HP rises,
// Everstone, the learn prompt in the ROM's lines); genes (IVs, nature, gender, ability) and EVs; PP / status / HP carried between battles, a Center
// and HOME healing them; the Move Reminder; the TRAINER card's BADGES (F19 / F59); the save (schema 8 holds the new member fields; a schema-7 save migrates, its members load as they were).
// v1's economy (catch + Mart) is the only economy: nothing of tfix-5's mart.js / capture.js / dex.js is ported or tested here.
//
//   node tools/pokemonTactics_progress_test.mjs
//
// Every expected value is read from the ROM at run time or computed from the rule (no ROM line is written here as a literal).
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics progress');
const rom = readRom();
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const storyManifest = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
const textManifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const { HOLD, GRID_HOLD, TACTICS_HOLD, OFFGRID_HOLD } = await tmod('items.js');
const P = await tmod('progress.js');
const { createState, step, SimError, RULE_FEATURES, featOn } = await tmod('sim.js');
const { RULES_FEATURES } = await tmod('rules_features.js');
const { memberUnits, foeUnits } = await tmod('units.js');
const { readTrainer } = await tmod('trainers_rom.js');
const { romLines, LINES } = await tmod('romlines.js');
const { isLedgerText, WORDS } = await tmod('words.js');

const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
const { pack, items: K, combat } = G.kit;
const C = G.C;
const idOf = (name) => pack.items.findIndex((it) => it && it.name === name);
const env0msg = (k, roles) => G.kit.text.compose(k, roles);
const code = (f) => { try { f(); return 'none'; } catch (e) { return e instanceof SimError ? e.code : String(e); } };
const st0 = G.quick.stage;
const falkner = readTrainer(rom, pack, 19);
const W = st0.raw.w;
const clone = (v) => JSON.parse(JSON.stringify(v));
const T5 = ['carry', 'genes', 'held', 'sexp', 'struggle'];
/** P0 and the first foe next to each other: the foe moved to the first free cell beside P0 that a fight from P0 can reach with move k. */
function besideP0(s, k) {
  const p0 = s.units[0], f0 = s.units.find((u) => u.side === 1), H = s.terrain.h;
  const x = p0.cell % W, y = (p0.cell / W) | 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const cell = ny * W + nx;
    if (s.units.some((u) => u.alive && u.cell === cell)) continue;
    const t = clone(s); t.units.find((u) => u.id === f0.id).cell = cell; t.units.find((u) => u.id === f0.id).elev = t.terrain.e[cell];
    if (code(() => step(clone(t), { t: 'fight', unit: 'P0', move: k, target: cell }, combat)) === 'none') return t;
  }
  return null;
}

/* ------------------------------------------------------------------------------------------------ 1. the rule features: one list */
{
  c.eq(T5.every((f) => RULES_FEATURES.includes(f)), true, 'struggle, held, carry, genes and sexp are in the ONE rule-feature list (rules_features.js)');
  c.eq(RULE_FEATURES, RULES_FEATURES, 'sim.js RULE_FEATURES is that list');
  c.eq(RULES_FEATURES.slice(), RULES_FEATURES.slice().sort(), 'the list stays sorted');
  c.eq([P.SAVE_SCHEMA, P.SAVE_SCHEMAS_READ.includes(7), P.SAVE_SCHEMAS_READ.includes(9)], [10, true, true], 'save schema 10 (the new member fields; 8 = the story track\'s stage order, 9 = the overworld encounters); schemas 7 and 9 are still read (migrateGenes: 9 -> 10)');
}

/* ------------------------------------------------------------------------------------------------ 2. held items, rule feature 'held' (F120) */
{
  const bp = idOf('Bright Powder'), kr = idOf("King's Rock"), wh = idOf('White Herb');
  c.eq([pack.items[bp].holdEffect, pack.items[wh].holdEffect, pack.items[kr].holdEffect], [HOLD.BRIGHT_POWDER, HOLD.WHITE_HERB, HOLD.KINGS_ROCK], 'the ROM hold effects of Bright Powder / White Herb / King\'s Rock are the ones the grid plays');
  c.eq([pack.items[idOf('Exp. Share')].holdEffect, pack.items[idOf('Everstone')].holdEffect, pack.items[idOf('Lucky Egg')].holdEffect], [HOLD.EXP_SHARE, HOLD.EVERSTONE, HOLD.LUCKY_EGG], 'Exp. Share / Everstone / Lucky Egg hold effects (ROM item data)');
  c.ok([bp, wh, kr, idOf('Exp. Share'), idOf('Everstone'), idOf('Lucky Egg')].every((id) => id > 0 && K.info(id).hold), 'all six can be held (not NO EFFECT)');
  c.ok(TACTICS_HOLD.every((h) => !GRID_HOLD.includes(h)) && OFFGRID_HOLD.every((h) => !GRID_HOLD.includes(h)), 'none of them is handed to the engine (GRID_HOLD): a battle without the feature is unchanged');
  const one = memberUnits(pack, [P.newMember(pack, 155, 12), P.newMember(pack, 152, 12)]), foe = foeUnits(pack, falkner).slice(0, 1);
  const mk = (feat, item) => { const s = createState({ seed: 4, raw: st0.raw, anchors: st0.anchors, units: [...one, ...foe], feat }, combat); s.units[0].item = item; return s; };
  const k = foe[0].moves.findIndex((mv) => mv.kind === 'damage' && pack.moves[mv.id].accuracy > 0);
  const on = mk(['held'], bp), off = mk([], bp), none = mk(['held'], 0);
  const f = (s) => combat.forecast(s.units[2], s.units[0], s.units[2].moves[k].id, s).hitPct;
  c.eq([f(on) < f(none), f(off) === f(none)], [true, true], 'Bright Powder lowers a foe\'s HIT on its holder (x3686/4096), only under the feature', J([f(on), f(off), f(none)]));
  // White Herb: after an exchange that leaves a stat lowered, the stages go back to 0 and the herb is used up
  const pk = one[0].moves.findIndex((mv) => mv.kind === 'damage');
  for (const [feat, want] of [[['held'], true], [[], false]]) {
    const w = besideP0(mk(feat, wh), pk);
    if (!w) { c.ok(false, 'fixture: a foe beside P0'); continue; }
    w.units[0].stages.def = -1;
    const r = step(w, { t: 'fight', unit: 'P0', move: pk, target: w.units.find((u) => u.side === 1).cell }, combat);
    const he = r.events.find((e) => e.t === 'item' && e.kind === 'herb');
    if (want) c.eq([!!he, r.state.units[0].stages.def, r.state.units[0].item], [true, 0, 0], 'White Herb: the lowered stat back to 0, the herb used up', J(he));
    else c.eq([!!he, r.state.units[0].stages.def, r.state.units[0].item], [false, -1, wh], 'White Herb without the feature: nothing (the old battle)');
  }
  c.ok(env0msg('herb', { subj: 'X', item: 'Y' }).length > 5, 'the ROM line for White Herb is found', env0msg('herb', { subj: 'X', item: 'Y' }));
  // King's Rock: over many seeds some hits make the foe flinch, never without the item or without the feature
  let fl = 0, fl0 = 0, flOff = 0, tries = 0;
  for (let sd = 1; sd < 160; sd++) for (const [feat, it, inc] of [[['held'], kr, 1], [['held'], 0, 0], [[], kr, 2]]) {
    const t = besideP0(mk(feat, it), pk); if (!t) continue;
    t.rng = sd; const fo = t.units.find((u) => u.side === 1); fo.hp = fo.maxHp;
    const rr = step(t, { t: 'fight', unit: 'P0', move: pk, target: fo.cell }, combat);
    const ff = rr.state.units.find((u) => u.side === 1);
    if (inc === 1) tries++;
    if (ff.alive && ff.flinch) { if (inc === 1) fl++; else if (inc === 0) fl0++; else flOff++; }
  }
  c.ok(fl > 0 && fl < tries / 3 && fl0 === 0 && flOff === 0, 'King\'s Rock: some hits flinch (about 1 in 10), none without it or without the feature', J([fl, tries, fl0, flOff]));
}

/* ------------------------------------------------------------------------------------------------ 3. Struggle (F22), rule feature 'struggle' */
{
  const sid = pack.moves.findIndex((mv) => mv && mv.name === 'Struggle');
  c.ok(sid > 0 && combat.struggleId === sid, 'combat.struggleId is the ROM move named Struggle', sid);
  const one = memberUnits(pack, [P.newMember(pack, 155, 12), P.newMember(pack, 152, 12)]);
  one[0].moves.forEach((mv) => { mv.pp = 0; });
  const foe = foeUnits(pack, falkner).slice(0, 1);
  const mk = (feat) => createState({ seed: 4, raw: st0.raw, anchors: st0.anchors, units: [...one, ...foe], feat }, combat);
  const s = mk(['struggle']), p0 = s.units[0];
  const k = p0.moves.findIndex((mv) => mv.struggle);
  c.eq([k, p0.moves.length, p0.moves[k] && p0.moves[k].id], [one[0].moves.length, one[0].moves.length + 1, sid], 'a unit that starts with 0 PP on every move gets Struggle as one more move');
  c.ok(!mk([]).units[0].moves.some((mv) => mv.struggle), 'without the feature: no Struggle (the old battle)');
  c.ok(!s.units[1].moves.some((mv) => mv.struggle), 'a unit with PP left gets no Struggle');
  const s2 = besideP0(s, k);
  let r = null;
  for (let seed = 1; s2 && seed < 40 && !(r && r.events.some((e) => e.t === 'hit' && e.unit === 'P0' && e.hit)); seed++) { const t = clone(s2); t.rng = seed; r = step(t, { t: 'fight', unit: 'P0', move: k, target: t.units.find((u) => u.side === 1).cell }, combat); }
  const hit = r && r.events.find((e) => e.t === 'hit' && e.unit === 'P0'), rec = r && r.events.find((e) => e.t === 'recoil' && e.unit === 'P0');
  c.ok(hit && hit.hit && hit.damage > 0 && hit.move === sid, 'Struggle hits the foe next to it for engine damage', J(hit));
  c.eq(rec && rec.damage, Math.max(1, Math.floor(p0.maxHp / 4)), 'Struggle recoil: 1/4 of the user\'s max HP (the engine rule)');
  c.eq(r && r.state.units[0].moves[k] && r.state.units[0].moves[k].pp, 1, 'Struggle spends no PP');
  c.ok(/no moves left/i.test(env0msg('cant.struggle', { subj: 'X' })), 'the ROM line read before Struggle is found', env0msg('cant.struggle', { subj: 'X' }));
  // an Ether brings PP back: Struggle goes (items3: the Ether names its move)
  const ether = idOf('Ether');
  const e = mk(['items3', 'struggle']); e.bag = { [ether]: 1 };
  r = step(e, { t: 'item', unit: 'P0', item: ether, target: 'P0', move: 0 }, combat);
  c.ok(!r.state.units[0].moves.some((mv) => mv.struggle) && r.state.units[0].moves[0].pp > 0, 'an Ether: PP back on a move, Struggle removed');
  // [t5-fix] the Ether's move picker on the battle screen lists the moves the unit knows, never Struggle
  {
    const nm = P.newMember(pack, 155, 12), mv = P.movesOf(pack, nm);
    const ge = G.stageGame(0, 155, [{ ...nm, moves: mv, pp: mv.map(() => 0) }], { [ether]: 1 }, false, RULES_FEATURES.slice()), T = ge.tactics;
    let mm = T.begin(5);
    const settle = () => { for (let i = 0; i < 3000; i++) { const vv = T.view(mm); if (vv.mode && vv.mode !== 'busy' && !vv.msg) break; mm = T.tick(mm).model; } };
    settle(); mm = T.press(mm, 'a').model; settle(); mm = T.press(mm, 'a').model; settle();
    let vv = T.view(mm);
    for (let i = 0; i < 8 && vv.menu && vv.menu.rows[vv.menu.cursor].id !== 'item'; i++) { mm = T.press(mm, 'down').model; vv = T.view(mm); }
    mm = T.press(mm, 'a').model; mm = T.press(mm, 'a').model; vv = T.view(mm);
    c.eq([vv.mode, vv.items && vv.items.rows.map((x) => x.label)], ['itemMove', mv.map((id) => pack.moves[id].label || pack.moves[id].name)], '[t5-fix] the Ether picker on a unit with Struggle lists its own moves only (no Struggle row)', J(vv.items && vv.items.rows.map((x) => x.label)));
  }
  // the battle screen: FIGHT goes straight to Struggle, and the move list never shows it
  const g = G.stageGame(0, 155, [{ ...P.newMember(pack, 155, 12), moves: P.movesOf(pack, P.newMember(pack, 155, 12)), pp: P.movesOf(pack, P.newMember(pack, 155, 12)).map(() => 0) }], {}, false, RULES_FEATURES.slice());
  const m0 = g.tactics.begin(5);
  const pu = m0.sim && m0.sim.units.find((u) => u.id === 'P0');
  c.ok(pu && pu.moves.some((mv) => mv.struggle) && pu.moves.filter((mv) => !mv.struggle).every((mv) => mv.pp === 0), 'a member carrying 0 PP on every move starts its battle with Struggle', J(pu && pu.moves.map((mv) => [mv.id, mv.pp])));
}

/* ------------------------------------------------------------------------------------------------ 4. EXP, level-ups, genes, EVs */
{
  const ev = [{ t: 'phase', side: 0, turn: 1 }, { t: 'hit', unit: 'P1', target: 'F0', counter: false }, { t: 'hit', unit: 'P0', target: 'F0', counter: false }, { t: 'hit', unit: 'P0', target: 'F0', counter: false }, { t: 'faint', unit: 'F0' }];
  const info = (o = {}) => ({ n: 3, poolOf: () => 100, foeLevel: () => 10, levelOf: () => 10, down: new Set(), share: new Set(), egg: new Set(), avgPool: 100, avgLevel: 10, ...o });
  const x = P.stageExp(ev, info());
  c.eq([x[0].ko, x[1].assist, x[0].act, x[1].act, x[0].actN], [75, 25, 10, 10, 1], 'stageExp at equal levels: the KO split (50 + 25 / 25) plus a tenth of the pool for each unit\'s first action of the phase, once');
  const two = P.stageExp([ev[0], ev[2], { t: 'phase', side: 1, turn: 1 }, { t: 'phase', side: 0, turn: 2 }, { t: 'hit', unit: 'P0', target: 'F0', counter: false }], info());
  c.eq(two[0].act, 20, 'a new phase: the action EXP is paid again (once per unit per phase)');
  c.eq(P.stageExp([{ t: 'phase' }, { t: 'hit', unit: 'P0', target: 'F0', counter: true }], info())[0].act, 0, 'a counter is not an action');
  const down = P.stageExp(ev, info({ down: new Set([1]) }));
  c.eq([down[1].exp, down[0].ko], [0, 100], 'a unit down at the end gets nothing and its share goes to the others (the KO-er alone: all 100)');
  const hi = P.stageExp(ev, info({ levelOf: (k) => (k === 0 ? 30 : 10) }));
  c.ok(hi[0].ko < 75 && hi[1].assist === 25, 'level scaling: an over-levelled KO-er gets less ((2Lf+10)/(Lf+Lu+10))^2.5', J([hi[0].ko, hi[1].assist]));
  const sh = P.stageExp(ev, info({ share: new Set([2]) }));
  c.eq([sh[2].share, sh[0].ko + sh[1].assist], [50, 50], 'an Exp. Share holder that did not fight takes half the pool; the fighters split the other half');
  const egg = P.stageExp(ev, info({ egg: new Set([0]) }));
  c.eq(egg[0].exp, Math.floor((75 + 10) * 1.5), 'a Lucky Egg: x1.5');
  c.eq(P.stageExp(ev, info()).map((r) => r.ko + r.assist), P.expSplit(ev, () => 100, 3).map((r) => r.exp), 'at equal levels with no action EXP the knock-out part is expSplit\'s');
  // gainExp: Everstone, HP rises, the learn prompt
  const bulb = pack.species.findIndex((s) => s && s.name === 'Bulbasaur');
  const evo = pack.species[bulb].evolutions.find((e) => e.method === 1);
  const m15 = P.newMember(pack, bulb, evo.param - 1);
  const need = P.expAt(pack, bulb, evo.param) - m15.exp;
  c.eq(P.gainExp(pack, m15, need).member.species, evo.target, 'without an Everstone it evolves at its ROM level');
  c.eq(P.gainExp(pack, m15, need, { everstone: true }).member.species, bulb, 'holding an Everstone it does not evolve');
  const stats = G.stats;
  const up = P.gainExp(pack, { ...m15, hp: 5 }, need, { statsOf: stats, hold: true });
  c.eq(up.member.hp, 5 + (stats(up.member).maxHp - stats(m15).maxHp), 'a level-up raises the HP it carries by what its max HP rose');
  c.eq(P.gainExp(pack, { ...m15, hp: 5 }, need, { hold: true }).member.hp, 5, 'without statsOf (no \'carry\') the HP is left as it was');
  // levelUp entries are [move, level] pairs (tfix-5 read them as objects, so its prompt and reminder were always empty)
  c.ok(pack.species[bulb].levelUp.every((e) => Array.isArray(e) && e.length === 2), 'pack levelUp entries are [move, level] pairs');
  // a Pokemon that learns a move at a level: four known moves -> ASKED; three -> learned into the free slot
  let lu = null;
  for (let sp = 1; sp < pack.species.length && !lu; sp++) {
    const S = pack.species[sp]; if (!S || !S.levelUp) continue;
    for (const [mv, lv] of S.levelUp) if (lv >= 10 && lv <= 60 && !P.evolutionAt(pack, sp, lv) && pack.moves[mv]) { lu = { sp, mv, lv }; break; }
  }
  c.ok(!!lu, 'fixture: a species that learns a move at a level with no evolution there', J(lu));
  const base = P.newMember(pack, lu.sp, lu.lv - 1), known = P.movesOf(pack, base).filter((id) => id !== lu.mv);
  const filler = pack.moves.findIndex((mv, i) => i > 0 && mv && !known.includes(i) && i !== lu.mv && mv.pp > 0);
  const four = { ...base, moves: [...known, filler, filler + 1, filler + 2].filter((id, i, a) => a.indexOf(id) === i && pack.moves[id]).slice(0, 4) };
  four.pp = four.moves.map((id) => pack.moves[id].pp);
  const g4 = P.gainExp(pack, four, P.expAt(pack, lu.sp, lu.lv) - four.exp, { hold: true });
  c.eq([g4.ask.includes(lu.mv), g4.member.moves.length, g4.member.moves.includes(lu.mv)], [true, 4, false], 'with four moves of its own a new ROM level-up move is ASKED, not learned');
  const three = { ...four, moves: four.moves.slice(0, 3), pp: four.pp.slice(0, 3) };
  const g3 = P.gainExp(pack, three, P.expAt(pack, lu.sp, lu.lv) - three.exp, { hold: true });
  c.eq([g3.ask.length, g3.member.moves[3], g3.member.pp[3], g3.learned.includes(lu.mv)], [0, lu.mv, pack.moves[lu.mv].pp, true], 'with three a new move fills the free slot at full PP');
  const old = P.gainExp(pack, base, P.expAt(pack, lu.sp, lu.lv) - base.exp, { hold: true });
  c.eq([old.ask, old.member.moves], [[], undefined], 'a member without its own list keeps the old rule (the newest four, never asked)');
  // genes
  const a = P.rollMember(pack, 152, 5, 77), b = P.rollMember(pack, 152, 5, 77), d = P.rollMember(pack, 152, 5, 78);
  c.eq(a, b, 'rollMember is a pure function of the seed');
  c.ok(JSON.stringify(a.iv) !== JSON.stringify(d.iv) || a.nature !== d.nature, 'another seed, other genes');
  let ok = true; const g = { M: 0, F: 0, '-': 0 };
  for (let s = 1; s < 400; s++) { const r = P.rollMember(pack, 152, 5, s); ok = ok && Object.values(r.iv).every((v) => v >= 0 && v <= 31) && r.nature >= 0 && r.nature < 25 && (r.ability === 0 || r.ability === 1) && r.moves.length >= 1 && r.pp.length === r.moves.length; g[r.gender]++; }
  c.ok(ok, 'IVs 0..31, nature 0..24, ability slot 0/1, its own moves and PP over 400 rolls');
  const ratio = pack.species[152].genderRatio;
  c.ok(Math.abs(g.F / 399 - ratio / 256) < 0.08, 'the gender follows the ROM gender ratio (' + ratio + '/256 female)', J(g));
  const mag = pack.species.findIndex((s) => s && s.genderRatio === 255);
  if (mag > 0) c.eq(P.rollMember(pack, mag, 5, 3).gender, '-', 'a genderless species (ratio 255) is genderless');
  const u0 = memberUnits(pack, [{ ...a, iv: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } }])[0], u31 = memberUnits(pack, [{ ...a, iv: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } }])[0];
  c.ok(u31.maxHp > u0.maxHp, 'a member\'s own IVs reach its stats');
  const nat = pack.natures.findIndex((n) => n && n.up !== n.down);
  const un = memberUnits(pack, [{ ...a, nature: nat }])[0], uz = memberUnits(pack, [{ ...a, nature: pack.natures.findIndex((n) => n && n.up === n.down) }])[0];
  c.ok(JSON.stringify(un.stats) !== JSON.stringify(uz.stats), 'a member\'s own nature reaches its stats');
  c.ok(G.stats({ ...a, iv: u0.iv || { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } }).maxHp !== G.stats({ ...a, iv: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } }).maxHp, 'the campaign\'s stats cache keys on the member\'s genes (not species:level only)');
  // EVs
  c.eq([P.EV_MAX, P.EV_TOTAL], [255, 510], '[t5-fix] the EV caps are the Gen III-V ones: 255 a stat, 510 in all');
  const e1 = P.addEvs({ ev: { atk: P.EV_MAX - 1 } }, { atk: 3, spe: 1 });
  c.eq([e1.ev.atk, e1.ev.spe], [P.EV_MAX, 1], 'EVs: the ROM yield added, capped at EV_MAX a stat');
  // [t5-fix] the EV yield goes to the units that FOUGHT the foe (foughtBy: the EXP split's participants), not to every unit that earned EXP
  const fb = P.foughtBy([{ t: 'hit', unit: 'P0', target: 'F0' }, { t: 'hit', unit: 'F1', target: 'P2' }, { t: 'faint', unit: 'F0' }, { t: 'hit', unit: 'P1', target: 'F1' }, { t: 'faint', unit: 'F1' }], 3);
  c.eq([[...fb.get('F0')].sort(), [...fb.get('F1')].sort()], [[0], [1, 2]], '[t5-fix] foughtBy: F0 fought by P0 only; F1 by P1 (the KO) and P2 (it hit P2)');
  const fbS = P.foughtBy([{ t: 'status', unit: 'F0', by: 'P1', st: 2 }, { t: 'hurt', unit: 'F0' }, { t: 'faint', unit: 'F0' }], 2);
  c.eq([...fbS.get('F0')], [1], '[t5-fix] foughtBy: a foe knocked out by a status counts the unit that gave it');
  // [t5-fix] the status carried to the map: TOX leaves as PSN with no counter, a sleep keeps its turns
  c.eq([P.carriedStatus(6, 15), P.carriedStatus(1, 3), P.carriedStatus(2, 4), P.carriedStatus(0, 0), P.carriedStatus(1, 0)], [{ st: 2 }, { st: 1, sc: 3 }, { st: 2 }, null, { st: 1 }], '[t5-fix] carriedStatus: TOX (sc 15) -> PSN, SLP keeps sc, PSN drops sc, none -> null');
  const mu = (st, sc) => { const u = memberUnits(pack, [{ ...a, st, sc }])[0]; return [u.st, u.sc]; };
  c.eq([mu(6, 15), mu(1, 3), mu(2, 9)], [[6, 1], [1, 3], [2, 0]], '[t5-fix] a member carrying TOX (a save from before the fix) starts its battle at counter 1, not 15; a sleep keeps its turns');
  const e2 = P.addEvs({ ev: { hp: 252, atk: 252, def: 5 } }, { spe: 3 });
  c.eq(e2.ev.spe, 1, 'EVs: capped at EV_TOTAL in all');
  // teach / reminder (non-empty: tfix-5's reminder read levelUp wrongly and returned nothing)
  const t5 = P.teach(pack, four, lu.mv, 1);
  c.eq([t5.moves[1], t5.moves.length, t5.pp[1]], [lu.mv, 4, pack.moves[lu.mv].pp], 'teach in place of slot 1, full PP');
  const m20 = P.newMember(pack, 152, 20), r20 = P.reminderMoves(pack, m20);
  c.ok(r20.length > 0, 'the Move Reminder lists something for a L20 Chikorita', J(r20));
  c.ok(r20.every((id) => pack.species[152].levelUp.some(([mv, lv]) => mv === id && lv <= 20)) && r20.every((id) => !P.movesOf(pack, m20).includes(id)), 'the Move Reminder lists ROM level-up moves at or below its level that it does not know');
  c.eq(P.learnAt(pack, lu.sp, lu.lv).includes(lu.mv), true, 'learnAt reads the [move, level] pairs');
}

/* ------------------------------------------------------------------------------------------------ 5. the save: schema 8 holds the new member fields */
{
  const w = G.saveWorld;
  const run = { starter: 152, roster: [P.rollMember(pack, 152, 5, 9)], cleared: 0, at: G.region.nodes[G.region.start].id, bag: {}, region: 'johto' };
  run.roster[0].ev = { atk: 4 }; run.roster[0].st = 2; run.roster[0].sc = 0; run.roster[0].pp = run.roster[0].pp.map((x) => x - 1);
  const back = P.decodeSave(pack, P.encodeSave(run, null, 1), G.story.stages.length, w);
  c.ok(back && J(back.run.roster[0]) === J(run.roster[0]), 'a member with genes, EVs, its own moves, PP and a status round-trips in schema 8');
  const bad = (f, why) => c.eq(P.decodeSave(pack, P.encodeSave({ ...run, roster: [{ ...run.roster[0], ...f }] }, null, 1), G.story.stages.length, w), null, why);
  bad({ iv: { hp: 40 } }, 'an IV over 31 is refused');
  bad({ ev: { hp: 252, atk: 252, def: 10 } }, 'EVs over 510 in all are refused');
  bad({ ev: { hp: 256 } }, '[t5-fix] an EV over 255 is refused');
  const e255 = { ...run, roster: [{ ...run.roster[0], ev: { hp: 255 } }] };
  c.ok(!!P.decodeSave(pack, P.encodeSave(e255, null, 1), G.story.stages.length, w), '[t5-fix] an EV of 255 (the Gen III-V cap) loads');
  bad({ nature: 25 }, 'a nature over 24 is refused');
  bad({ gender: 'X' }, 'an unknown gender is refused');
  bad({ moves: [1, 2, 3, 4, 5] }, 'five moves are refused');
  bad({ moves: [33, 33] }, 'a move twice is refused');
  bad({ pp: [1] }, 'a PP list of another length is refused');
  bad({ st: 9 }, 'an unknown status is refused');
  const plain = { ...run, roster: [P.newMember(pack, 152, 5)] };
  const pb = P.decodeSave(pack, P.encodeSave(plain, null, 1), G.story.stages.length, w);
  c.ok(pb && pb.run.roster[0].iv === undefined && pb.run.roster[0].moves === undefined, 'a member without the new fields (every save before) still loads, unchanged');
  const after = (learn) => ({ scene: 'learn', kind: 'story', stage: 0, node: G.region.nodes[G.region.start].id, pages: null, gain: { rows: [] }, loot: null, recruit: null, learn });
  c.ok(P.validAfter(pack, after({ q: [{ ri: 0, move: 33 }] }), w.regions ? w.regions.johto : w, run.roster), 'an after record on the learn prompt validates');
  c.ok(!P.validAfter(pack, after({ q: [{ ri: 3, move: 33 }] }), w.regions ? w.regions.johto : w, run.roster), 'a learn entry for a member that is not there is refused');
  c.ok(!P.validAfter(pack, after({ q: [{ ri: 0, move: 99999 }] }), w.regions ? w.regions.johto : w, run.roster), 'a learn entry with no ROM move is refused');
}

/* ------------------------------------------------------------------------------------------------ 6. the ROM's learn lines */
{
  const L = romLines(rom), rep = L.report();
  c.ok(['wantLearn', 'fourMoves', 'replaceAsk', 'notLearn', 'whichForget'].every((k) => rep[k] === 'pinned'), 'the five learn-prompt lines are found at their pinned ROM offsets', J(rep));
  c.ok(L.wantLearn('AA', 'BB').includes('AA') && L.wantLearn('AA', 'BB').includes('BB'), 'wantLearn fills the Pokemon and the move', L.wantLearn('AA', 'BB'));
  c.ok(L.fourMoves('AA').includes('AA') && L.replaceAsk('BB').includes('BB') && L.notLearn('AA', 'BB').includes('BB'), 'fourMoves / replaceAsk / notLearn fill their holes');
  c.ok(L.whichForget().length > 10 && !/[{}]/.test(L.whichForget()), 'whichForget has no hole', L.whichForget());
  c.ok(Object.values(LINES).every((x) => Number.isInteger(x.at) && typeof x.has === 'string'), 'every line is an offset + its search words (no line text in the code)');
  for (const k of ['badgeCount', 'wonLost', 'home', 'reminder', 'movesN', 'ppN', 'noMoves', 'remindHint', 'newMove']) {
    const s = WORDS[k].replace(/\{[a-z]\}/g, '1'); c.eq(G.kit.ui.safeText(s), s, 'the new site word is in the ROM font: ' + k);
  }
}

/* ------------------------------------------------------------------------------------------------ 7. the campaign in Node: genes, HOME, the Center, the Reminder, BADGES */
function newRun(seed) { let m = C.init({ seed }); m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; if (m.scene === 'fmode') m = C.press(m, 'a').model; m = C.press(m, 'a').model; return C.press(m, 'a').model; }
const rg = G.region;
{
  const m = newRun(11);
  c.eq(m.scene === 'world' || m.scene === 'ow', true, 'a new run is on the map', m.scene);
  const s0 = m.run.roster[0];
  c.ok(!!s0.iv && Number.isInteger(s0.nature) && typeof s0.gender === 'string' && Array.isArray(s0.moves) && s0.pp.length === s0.moves.length, 'the new run\'s starter has its own genes and moves (rule feature genes)', J(s0));
  c.ok(J(newRun(11).run.roster[0]) === J(s0) && J(newRun(12).run.roster[0]) !== J(s0), 'the starter\'s genes are a function of the run seed');
  // HOME at the start town (no Center there) heals HP, PP and status
  const sn = rg.start, hasC = !!rg.nodes[sn].center;
  let h = clone(m); h.scene = 'world'; h.run.at = rg.nodes[sn].id; h.wsel = sn; h.wmenu = null; h.walk = null; h.wmsg = null;
  h.run.roster[0].hp = 1; h.run.roster[0].st = 2; h.run.roster[0].pp = h.run.roster[0].pp.map(() => 0);
  h = C.press(h, 'a').model;
  const hr = C.menuRows(h, sn);
  c.eq(hr.some((r) => r.id === 'home'), !hasC, 'the start town has HOME exactly when it has no Center', J(hr.map((r) => r.id)));
  if (!hasC && h.wmenu) {
    h.wmenu.cursor = hr.findIndex((r) => r.id === 'home');
    const r = C.press(h, 'a'); h = r.model;
    const m0 = h.run.roster[0];
    c.eq([m0.hp, m0.st, m0.pp.every((x, i) => x === pack.moves[m0.moves[i]].pp), r.effects.some((e) => e.type === 'heal')], [undefined, undefined, true, true], 'HOME heals HP, status and PP');
  }
  // a Center town: POKeMON CENTER heals PP and status too; MOVE REMINDER is on its menu
  const ci = rg.nodes.findIndex((n) => n.center);
  let k = clone(m); k.scene = 'world'; k.run.at = rg.nodes[ci].id; k.wsel = ci; k.wmenu = null; k.walk = null; k.wmsg = null;
  k.run.roster[0].hp = 1; k.run.roster[0].st = 3; k.run.roster[0].sc = 2; k.run.roster[0].pp = k.run.roster[0].pp.map(() => 0);
  k = C.press(k, 'a').model;
  const rows = C.menuRows(k, ci);
  c.ok(rows.some((r) => r.id === 'reminder') && !rows.some((r) => r.id === 'home'), 'a Center town has MOVE REMINDER (and no HOME)', J(rows.map((r) => r.id)));
  let kc = clone(k); kc.wmenu.cursor = rows.findIndex((r) => r.id === 'center'); kc = C.press(kc, 'a').model;
  const mc = kc.run.roster[0];
  c.eq([kc.scene, mc.hp, mc.st, mc.sc, mc.pp.every((x, i) => x === pack.moves[mc.moves[i]].pp)], ['center', undefined, undefined, undefined, true], 'the Pokemon Center restores HP, PP and status');
  // the Move Reminder: a member that forgot moves -> its list; a free slot learns at once, with the ROM's line
  let rm = clone(k); rm.run.roster = [{ ...P.newMember(pack, 152, 20) }]; rm.run.roster[0].moves = [33]; rm.run.roster[0].pp = [pack.moves[33].pp];
  rm.wmenu.cursor = C.menuRows(rm, ci).findIndex((r) => r.id === 'reminder');
  rm = C.press(rm, 'a').model;
  c.eq(rm.scene, 'remind', 'MOVE REMINDER opens');
  let v = C.view(rm);
  c.ok(v.cells && v.cells.length === 1 && isLedgerText(v.header), 'the Reminder shows the party, the header a site word', J(v.header));
  rm = C.press(rm, 'a').model; v = C.view(rm);
  const list = P.reminderMoves(pack, rm.run.roster[0]);
  c.ok(v.list && v.list.rows.length === Math.min(list.length, v.list.rows.length) && v.list.rows.length > 0, 'its list: the ROM level-up moves it does not know', J(v.list && v.list.rows.map((r) => r.name)));
  const pick = list[0];
  rm = C.press(rm, 'a').model; v = C.view(rm);
  c.eq([rm.run.roster[0].moves.includes(pick), rm.run.roster[0].moves.length], [true, 2], 'A: the move is learned into a free slot');
  c.ok(v.msg && v.msg.join(' ').includes(pack.moves[pick].name), 'the ROM\'s learned line names it', J(v.msg));
  rm = C.press(rm, 'a').model; rm = C.press(rm, 'b').model;
  c.eq(rm.scene, 'world', 'B leaves the Reminder');
  const fr = G.render(rm); c.ok(fr && fr.width === 240 && fr.height === 160, 'the campaign renders inside the 240x160 picture');
  // a full list: the Reminder opens the learn prompt, B keeps the four (the ROM's "did not learn" line)
  let fl = clone(k); fl.run.roster = [P.rollMember(pack, 152, 20, 3)]; fl.run.roster[0].moves = fl.run.roster[0].moves.slice(0, 4);
  while (fl.run.roster[0].moves.length < 4) { const id = pack.moves.findIndex((mv, i) => i > 0 && mv && mv.pp > 0 && !fl.run.roster[0].moves.includes(i) && !P.reminderMoves(pack, fl.run.roster[0]).includes(i)); fl.run.roster[0].moves.push(id); }
  fl.run.roster[0].pp = fl.run.roster[0].moves.map((id) => pack.moves[id].pp);
  fl.wmenu.cursor = C.menuRows(fl, ci).findIndex((r) => r.id === 'reminder');
  fl = C.press(fl, 'a').model; fl = C.press(fl, 'a').model;
  const want = P.reminderMoves(pack, fl.run.roster[0])[0], before = fl.run.roster[0].moves.slice();
  fl = C.press(fl, 'a').model;
  c.eq([fl.scene, fl.learn && fl.learn.phase], ['learn', 'ask'], 'a full list: the learn prompt opens on the ROM\'s question');
  const said = [];
  for (let i = 0; i < 8 && fl.learn && fl.learn.phase === 'ask'; i++) { said.push(...C.view(fl).msg); fl = C.press(fl, 'a').model; }
  const L = romLines(rom), nm = pack.species[152].name, mvn = pack.moves[want].name;
  // [t5-fix] the ROM's "Should another move be forgotten...?" is asked over a NO / YES window, NO first
  const vq = C.view(fl);
  c.eq([fl.learn.phase, vq.ask && vq.ask.menu.rows.map((r) => r.id), vq.ask && vq.ask.menu.cursor], ['yn', ['no', 'yes'], 0], '[t5-fix] the replace question stands over a NO / YES window, the cursor on NO', J(vq.ask));
  said.push(...(vq.ask ? vq.ask.lines : []));
  const flat = said.join(' ').replace(/\s+/g, ' ');
  c.ok([L.wantLearn(nm, mvn), L.fourMoves(nm), L.replaceAsk(mvn)].every((t) => flat.includes(t.replace(/\s+/g, ' '))), 'the prompt reads the three ROM lines in order', J(said));
  const fno = C.press(clone(fl), 'a').model;
  c.ok(fno.learn && fno.learn.phase === 'note' && C.view(fno).msg.join(' ').replace(/\s+/g, ' ').includes(L.notLearn(nm, mvn).replace(/\s+/g, ' ')) && J(fno.run.roster[0].moves) === J(before), '[t5-fix] NO: the ROM\'s "did not learn" line, the four kept', J(C.view(fno).msg));
  const fbq = C.press(clone(fl), 'b').model;
  c.ok(fbq.learn && fbq.learn.phase === 'note' && J(fbq.run.roster[0].moves) === J(before), '[t5-fix] B on the question: the same as NO');
  const g2 = vq.ask.menu, fyes = C.pointer(clone(fl), { kind: 'click', x: g2.x + 4, y: g2.y + g2.pitch + 4 });
  c.eq(fyes.model.learn && fyes.model.learn.phase, 'pick', '[t5-fix] a tap on YES opens the list');
  fl = C.press(C.press(fl, 'down').model, 'a').model;                    // YES
  v = C.view(fl);
  c.eq([fl.learn.phase, v.list.rows.length, v.list.rows[4] && v.list.rows[4].count], ['pick', 5, WORDS.newMove], 'then its four moves and the new one (NEW) under the ROM\'s "which move" line');
  c.eq(v.list.rows.slice(0, 4).map((r) => r.count), fl.run.roster[0].pp.map((n) => WORDS.ppN.replace('{n}', String(n))), '[t5-fix] each of the four shows the PP it has now');
  // [t5-fix] a tap on another row only moves the cursor; a tap on the row under the cursor picks it
  const hit1 = v.hits[1], tap = (x) => C.pointer(x, { kind: 'click', x: hit1.x + 4, y: hit1.y + 4 }).model;
  const t1 = tap(clone(fl));
  c.eq([t1.scene, t1.learn && t1.learn.phase, t1.learn && t1.learn.cur, J(t1.run.roster[0].moves) === J(before)], ['learn', 'pick', 1, true], '[t5-fix] one tap on the second move: the cursor goes there, nothing is forgotten');
  const t2 = tap(t1);
  c.eq([t2.run.roster[0].moves[1], t2.learn && t2.learn.phase], [want, 'note'], '[t5-fix] a second tap on it: forgotten, the new move learned');
  c.ok(v.msg.join(' ').replace(/\s+/g, ' ').includes(L.whichForget().replace(/\s+/g, ' ')), 'the list\'s line is the ROM\'s', J(v.msg));
  let fb = C.press(clone(fl), 'b').model;
  c.ok(C.view(fb).msg.join(' ').replace(/\s+/g, ' ').includes(L.notLearn(nm, mvn).replace(/\s+/g, ' ')) && J(fb.run.roster[0].moves) === J(before), 'B: the ROM\'s "did not learn" line, the four kept', J(C.view(fb).msg));
  for (let i = 0; i < 4 && fb.scene === 'learn'; i++) fb = C.press(fb, 'a').model;
  c.eq(fb.scene, 'remind', 'after the prompt: back to the Reminder');
  let fa = C.press(clone(fl), 'down').model; fa = C.press(fa, 'a').model;
  c.eq([fa.run.roster[0].moves[1], fa.run.roster[0].moves.length, fa.run.roster[0].pp[1]], [want, 4, pack.moves[want].pp], 'A on the second move: forgotten, the new one in its place at full PP');
  c.ok(C.view(fa).msg.join(' ').includes(pack.moves[before[1]].name), 'the ROM\'s forgot line names the move forgotten', J(C.view(fa).msg));
}

/* ------------------------------------------------------------------------------------------------ 8. a won stage: carried PP and status, EVs, the learn prompt after a battle, old battles under their own rules */
function walkTo(m, id) {
  const n = rg.nodes.find((x) => x.id === id);
  m = C.pointer(m, { kind: 'click', x: n.cx, y: n.cy }).model;
  for (let i = 0; i < 400 && m.scene === 'world' && m.walk; i++) m = C.tick(m).model;
  return m;
}
const CG = G.story.stages.findIndex((st) => st.id === 'cherrygrove');   // (merge) the rival's Cherrygrove stage (1: the friend's battle is stage 0)
function toStage1(seed, k) {
  let m = C.init({ seed });
  const Pr = (a) => { m = C.press(m, a).model; };
  Pr('a'); if (m.scene === 'zone') Pr('a'); if (m.scene === 'fmode') Pr('a');
  while (m.cur !== k) Pr('right');
  Pr('a'); Pr('a');
  m = { ...m, run: { ...m.run, cleared: Math.max(m.run.cleared, CG) } };   // (merge: save schema 8) Johto's stage 0 is the friend's battle: won here, as campaign_test's wonFriend
  m = walkTo(m, 'cherrygrove'); Pr('a');
  for (let g = 0; g < 20 && m.cur !== m.run.roster.length; g++) Pr('right');
  Pr('a');
  return m;
}
function playOut(m) {
  const p = makePlayer(C.stage(m).game);
  for (let i = 0; i < 300000 && m.scene === 'battle'; i++) { const k = p.next(m.inner); if (k === null) break; m = k === 'tick' ? C.tick(m).model : C.press(m, k).model; }
  return m;
}
{
  let won = null, seedK = null;
  for (let seed = 1; seed <= 12 && !won; seed++) for (let k = 0; k < 3 && !won; k++) {
    const m = playOut(toStage1(seed, k));
    if (m.scene !== 'lost' && m.run.cleared === CG + 1 && m.inner && m.inner.sim.units.filter((u) => u.side === 1).every((u) => !u.alive)) { won = m; seedK = [seed, k]; }
  }
  c.ok(!!won, 'a Node journey clears stage 1 with every foe down', J(seedK));
  if (won) {
    const end = won.inner.sim, u = end.units.find((x) => x.id === 'P0'), mb = won.run.roster[0];
    c.ok(featOn(end, 'carry') && featOn(end, 'sexp') && featOn(end, 'genes'), 'a new battle is played under this build\'s features');
    const ids = u.moves.filter((mv) => !mv.struggle).map((mv) => mv.id), pps = u.moves.filter((mv) => !mv.struggle).map((mv) => mv.pp);
    c.eq([J(mb.moves), J(mb.pp)], [J(ids), J(pps)], 'carry: the member keeps the moves and PP its unit ended with', J({ ids, pps, mb: [mb.moves, mb.pp] }));
    c.ok(pps.some((x, i) => x < pack.moves[ids[i]].pp), 'some PP was spent in the battle and stays spent');
    c.ok(mb.ev && Object.values(mb.ev).reduce((a, x) => a + x, 0) > 0, 'genes: the foes knocked out gave their ROM EV yield', J(mb.ev));
    const gr = won.gain.rows[0];
    c.ok(gr && gr.exp > 0, 'sexp: the stage paid EXP', J(gr && gr.exp));
    // the save on the result screens holds the run with the carried fields, and reloads
    const rec = C.saveRecord(won);
    const back = rec && P.decodeSave(pack, JSON.stringify({ v: P.SAVE_SCHEMA, kind: 'tactics.campaign', ...rec.record }), G.story.stages.length, G.saveWorld);
    c.ok(back && J(back.run.roster[0].pp) === J(mb.pp), 'the save on the result screens keeps the carried PP', J(rec && rec.record.after && rec.record.after.scene));
    // [t5-fix] the INFO card shows the PP the member carries (not the full PP of the stats cache) and a carried status
    const card = C.summaryCard(won, mb);
    c.eq(card.moves.map((x) => x.pp), mb.pp, '[t5-fix] the INFO card\'s PP is the PP the member carries', J([card.moves.map((x) => x.pp), mb.pp]));
    const zero = { ...mb, pp: mb.pp.map(() => 0), st: 2 }, cz = C.summaryCard(won, zero);
    c.eq([cz.moves.every((x) => x.pp === 0 && x.maxPp > 0), cz.st], [true, 2], '[t5-fix] a member carrying 0 PP and PSN: the card reads 0/max and the status');
    const shot = (mbr) => { const x = clone(won); x.run.roster[0] = mbr; x.scene = 'member'; x.member = { i: 0, page: 0, mv: 0 }; x.ask = null; return G.render(x); };
    const sA = shot({ ...mb, st: 2 }), sB = shot({ ...mb, st: 0 });
    let diff = 0, outside = 0;
    for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) { const i = (y * 240 + x) * 4; if (sA.rgba[i] !== sB.rgba[i] || sA.rgba[i + 1] !== sB.rgba[i + 1] || sA.rgba[i + 2] !== sB.rgba[i + 2]) { if (x >= 10 && x < 42 && y >= 82 && y < 90) diff++; else outside++; } }
    c.ok(diff > 0 && outside === 0, '[t5-fix] the INFO card draws the ROM status icon for a carried status (in the picture\'s corner, nothing else changes)', J({ diff, outside }));
    let pa = clone(won); pa.scene = 'party'; pa.party = { cur: 0, hold: -1 }; pa.ask = null; pa.run.roster[0] = { ...mb, st: 2 };
    c.eq(C.view(pa).cells[0].st, 2, '[t5-fix] PARTY: the cell carries the status (drawn as the ROM icon)');
  }
  // an OLD battle (saved before these features) resumes under its own rules: no carry, no genes on the EXP, the old split
  let bm = toStage1(seedK ? seedK[0] : 1, seedK ? seedK[1] : 0);
  const p = makePlayer(C.stage(bm).game);
  const ncmd = (x) => C.stage(x).game.tactics.commands(x.inner).length;
  for (let i = 0; i < 300000 && bm.scene === 'battle' && ncmd(bm) < 4; i++) { const k = p.next(bm.inner); if (k === null) break; bm = k === 'tick' ? C.tick(bm).model : C.press(bm, k).model; }
  const sr = C.saveRecord(bm);
  if (sr && sr.record.battle && sr.record.battle.commands.length && sr.record.battle.genre) {
    const rec = clone(sr.record);
    rec.battle.genre.ft = rec.battle.genre.ft.filter((f) => !T5.includes(f));
    rec.run.roster = rec.run.roster.map((x) => { const y = { ...x }; for (const f of ['iv', 'ev', 'nature', 'gender', 'ability', 'moves', 'pp', 'st', 'sc']) delete y[f]; return y; });
    rec.battle.roster = rec.battle.roster.map((x) => { const y = { ...x }; for (const f of ['iv', 'ev', 'nature', 'gender', 'ability', 'moves', 'pp', 'st', 'sc']) delete y[f]; return y; });
    let om = C.init({ seed: 5, saved: { ...rec, at: 0 } });
    om = C.press(om, 'a').model;                                          // CONTINUE
    c.eq([om.scene, om.battle && T5.some((f) => om.battle.feat.includes(f))], ['battle', false], 'an old battle resumes with its own feature list (none of the new five)');
    om = playOut(om);
    if (om.scene !== 'lost' && om.run.cleared === CG + 1) {
      const mb = om.run.roster[0];
      c.eq([mb.moves, mb.pp, mb.ev, mb.st], [undefined, undefined, undefined, undefined], 'won under its old rules: no moves / PP / EVs / status written to the member');
    } else c.ok(false, '[t5-fix] fixture: the old battle is won on this seed (so "nothing written" is checked)', J([om.scene, om.run.cleared]));
  } else c.ok(false, 'fixture: a saved battle with commands', J(sr && sr.record.battle && sr.record.battle.commands.length));
  // the learn prompt after a battle (an after record on 'learn', as a reload resumes it)
  const run = clone((won || bm).run);
  run.roster[0] = { ...P.rollMember(pack, run.roster[0].species, run.roster[0].level, 4) };
  while (run.roster[0].moves.length < 4) { const id = pack.moves.findIndex((mv, i) => i > 0 && mv && mv.pp > 0 && !run.roster[0].moves.includes(i)); run.roster[0].moves.push(id); run.roster[0].pp.push(pack.moves[id].pp); }
  const nm = pack.moves.findIndex((mv, i) => i > 0 && mv && mv.pp > 0 && !run.roster[0].moves.includes(i));
  const node = run.at;
  const after = { scene: 'learn', kind: 'story', stage: 0, node, ow: 0, pages: null, gain: { rows: [{ species: run.roster[0].species, level: run.roster[0].level, exp: 0 }] }, loot: null, recruit: null, bond: null, promo: null, learn: { q: [{ ri: 0, move: nm }] } };
  let lm = C.init({ seed: 3, saved: { run, battle: null, at: 0, after } });
  lm = C.press(lm, 'a').model;
  c.eq([lm.scene, lm.learn && lm.learn.q[0].move], ['learn', nm], 'a reload on the learn prompt resumes it');
  for (let i = 0; i < 8 && lm.learn && lm.learn.phase === 'ask'; i++) lm = C.press(lm, 'a').model;
  lm = C.press(C.press(lm, 'down').model, 'a').model;                    // [t5-fix] YES to the ROM's question
  lm = C.press(lm, 'a').model;                                            // the first move: forgotten
  c.eq(lm.run.roster[0].moves[0], nm, 'A on the first move: the new move in its place');
  for (let i = 0; i < 12 && lm.scene === 'learn'; i++) lm = C.press(lm, 'a').model;
  c.ok(lm.scene !== 'learn', 'after the note the rewards go on', lm.scene);
}

/* ------------------------------------------------------------------------------------------------ 9. the TRAINER card: BADGES (F19 / F59) */
{
  const { badgesOf, MART_ROM } = await tmod('mart.js');
  const gym = MART_ROM.johto.badgeStages[0], gi = G.story.stages.findIndex((s) => (s.entry ? s.entry.id : s.id) === gym);
  c.ok(gi >= 0, 'fixture: the Johto gym stage is in the story', gym);
  const prog = (n) => ({ cleared: n, clearedIds: G.story.stages.slice(0, n).map((s) => (s.entry ? s.entry.id : s.id)) });
  c.eq([badgesOf('johto', prog(gi)), badgesOf('johto', prog(gi + 1))], [0, 1], 'a badge counts once its gym stage is cleared');
  // the card itself: TRAINER in a town, a run with the gym cleared
  const cg = rg.nodes.findIndex((n) => n.id === 'cherrygrove');
  for (const [n, want] of [[gi, 'BADGES 0'], [gi + 1, 'BADGES 1']]) {
    let m = newRun(11); m = clone(m); m.scene = 'world'; m.run.cleared = n; m.run.at = 'cherrygrove'; m.wsel = cg; m.walk = null; m.wmsg = null; m.wmenu = null;
    m = C.press(m, 'a').model;
    const rows = C.menuRows(m, cg);
    if (!rows.some((r) => r.id === 'trainer')) { c.ok(false, '[t5-fix] fixture: the TRAINER row is on the town menu', J(rows.map((r) => r.id))); break; }
    m.wmenu.cursor = rows.findIndex((r) => r.id === 'trainer'); m = C.press(m, 'a').model;
    c.eq(C.view(m).stats[1], want, 'the TRAINER card shows ' + want + ' with ' + n + ' stages cleared');
  }
}

c.finish();
