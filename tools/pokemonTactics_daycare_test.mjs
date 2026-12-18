// tools/pokemonTactics_daycare_test.mjs -- THE DAY-CARE (RULES.md "The Day Care"). Checks, each against the live game:
//   the ROM lines: SoulGold's Day-Care Lady / Man and Ultra Violet's (FireRed's) Route 5 man, filled as the games fill them;
//   daycare.js: leaving a Pokemon (never the last), the price ($100 + $100 a level), taking it back (healed; never into a full party, never
//   without the money), 1 EXP a step with no evolution and the oldest move pushed out, compatibility (Ditto, the same species, two species,
//   one gender, no egg group), the Egg's species (the mother's line's first), taking the Egg, an Egg hatching at level 5 into the party;
//   FINDABLE: Route 34 (Johto) and Route 5 (Kanto) have the DAY-CARE row, a town has none; the whole talk in Johto (two Pokemon, the Egg,
//   taking one back) and in Kanto (one); taps; a save in the Day-Care; an Egg hatching on the world map with the ROM's line (screens in
//   out/daycare).
//   node tools/pokemonTactics_daycare_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics DAY-CARE');
const SHOTS = outDir('daycare');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const G = await buildJohtoGame({ withUv: true, parts: true });
const P = await tmod('progress.js');
const W = await tmod('words.js');
const D = await tmod('daycare.js');
const SG = G.regions.johto.pack;
const hasUv = fs.existsSync(UV_PATH) && !!G.regions['kanto-uv'];
const uvRom = hasUv ? new Uint8Array(fs.readFileSync(UV_PATH)) : null;
const sg = G.kit.rom;
const sp = (n, pk = SG) => pk.species.findIndex((s) => s && s.natDex === n);
const mon = (n, lv = 10, g = undefined, pk = SG) => { const m = P.rollMember(pk, sp(n, pk), lv, n * 31 + lv); if (g) m.gender = g; return m; };

/* ---- the ROM lines ---- */
{
  c.eq(D.dcLine(sg, 'sg', 'intro'), 'I\'m the Day-Care Lady.\\pWe can raise Pok\u00e9mon for you.\\pWould you like us to raise one?', 'SoulGold: the Day-Care Lady\'s own words');
  c.eq(D.dcLine(sg, 'sg', 'cost', ['TOGEPI', 300]), 'If you want your TOGEPI back,\nit will cost $300.', 'SoulGold: the price line, filled');
  c.eq(D.dcLine(sg, 'sg', 'gotEgg', [], 'GOLD'), 'GOLD received the Egg from\nthe Day-Care Man.', 'SoulGold: the Egg line with the player\'s name');
  c.eq(D.dcLine(sg, 'sg', 'hatched', ['PICHU']), 'PICHU hatched from the Egg!', 'SoulGold: the hatch line');
  if (hasUv) {
    c.eq(D.dcLine(uvRom, 'uv', 'cost', ['ODDISH', 500]), 'You owe me $500 for the return\nof this POK\u00e9MON.', 'Ultra Violet: FireRed\'s Day-Care Man');
    c.eq(D.dcLine(uvRom, 'uv', 'noMoney'), 'You don\'t have enough money.', 'Ultra Violet: no money');
  }
}

/* ---- daycare.js ---- */
{
  const run = { roster: [mon(25, 10, 'F'), mon(25, 12, 'M'), mon(163, 8)], money: 1000 };
  let r = D.leave(run, 0, 2); c.ok(r.ok && r.run.roster.length === 2 && r.run.care.mons[0].lv === 10, 'leave: party member 1 to the Day-Care, its level kept');
  c.eq(run.roster.length, 3, 'leave never changes its input');
  r = D.leave(r.run, 0, 2); c.ok(r.ok && r.run.care.mons.length === 2, 'two in Johto\'s Day-Care');
  c.eq(D.leave({ ...r.run, roster: [mon(163), mon(16)] }, 0, 2).why, 'full', 'never a third');
  c.eq(D.leave({ roster: [mon(25)] }, 0, 2).why, 'one', 'never the last party member');
  c.eq(D.compat(SG, r.run.care.mons[0].m, r.run.care.mons[1].m), 50, 'compatibility: the same species, one trainer: 50');
  c.eq(D.compat(SG, mon(25, 5, 'F'), mon(25, 5, 'F')), 0, '... two of one gender: none');
  c.eq(D.compat(SG, mon(25, 5, 'F'), mon(133, 5, 'M')), 20, '... two species with an egg group in common (Pikachu, Eevee): 20');
  c.eq(D.compat(SG, mon(25, 5, 'F'), mon(1, 5, 'M')), 0, '... no egg group in common (Pikachu, Bulbasaur): none');
  c.eq(D.compat(SG, mon(25, 5, 'F'), mon(132)), 20, '... with Ditto: 20');
  c.eq(D.compat(SG, mon(132), mon(132)), 0, '... two Dittos: none');
  c.eq(D.compat(SG, mon(150), mon(132)), 0, '... an Undiscovered (no Eggs) Pokemon: none');
  c.eq(D.compat(SG, mon(81), mon(25, 5, 'M')), 0, '... a genderless Pokemon without Ditto: none');
  c.eq(D.eggSpecies(SG, mon(26, 30, 'F'), mon(25, 30, 'M')), sp(172), 'the Egg: the mother\'s line\'s first (Raichu: Pichu)');
  c.eq(D.eggSpecies(SG, mon(132), mon(2, 30, 'M')), sp(1), 'with Ditto: the other parent\'s line (Ivysaur: Bulbasaur)');
  // walking: EXP, no evolution, the oldest move pushed out, an Egg
  const cat = mon(1, 15, 'F'); const cr = { roster: [mon(163)], money: 50, care: { mons: [{ m: cat, lv: 15 }], steps: 0, egg: null } };
  const w = D.walk(cr, SG, 3000, { rand: () => 0 });
  const g = w.run.care.mons[0].m;
  c.ok(g.level > 15 && g.species === sp(1) && g.exp === cat.exp + 3000, '1 EXP a step; it grew and never evolved there (Bulbasaur past 16)', J({ lv: g.level, sp: g.species }));
  c.ok(g.moves.length <= 4 && new Set(g.moves).size === g.moves.length, 'its moves: four at most, each once', J(g.moves));
  c.ok(!w.egg && !w.run.care.egg, 'one Pokemon: no Egg');
  c.eq(D.priceOf(w.run.care.mons[0]).price, 100 + 100 * (g.level - 15), 'the price: $100 + $100 a level');
  const tb = D.takeBack(w.run, 0, SG); c.eq([tb.ok, tb.why], [false, 'money'], 'never without the money');
  const ok = D.takeBack({ ...w.run, money: 5000, roster: w.run.roster }, 0, SG);
  c.ok(ok.ok && ok.run.roster.length === 2 && ok.run.money === 5000 - ok.price && ok.run.roster[1].hp === undefined, 'taken back: paid for, into the party, healed');
  const full = { ...w.run, money: 5000, roster: Array.from({ length: P.MAX_ROSTER }, () => mon(163)) };
  c.eq(D.takeBack(full, 0, SG).why, 'party', 'never into a full party');
  // two Pikachu: an Egg at the first check with the odds forced
  const pair = { roster: [mon(163)], care: { mons: [{ m: mon(25, 10, 'F'), lv: 10 }, { m: mon(25, 10, 'M'), lv: 10 }], steps: 0, egg: null } };
  c.ok(!D.walk(pair, SG, 255, { rand: () => 0 }).egg, 'no Egg before 256 steps');
  const e = D.walk(pair, SG, 256, { rand: () => 0 });
  c.eq(e.run.care.egg && e.run.care.egg.species, sp(172), 'at 256 steps (odds met): a Pichu Egg');
  c.ok(!D.walk(pair, SG, 256, { rand: () => 50 }).egg, 'odds not met (50 of 50): no Egg');
  const te = D.takeEgg(e.run, SG);
  c.ok(te.ok && !te.run.care.egg && te.run.eggs.length === 1 && te.run.eggs[0].left === 10 * 256, 'the Egg taken: it hatches after its egg cycles x 256 steps (Pichu: 10)');
  const h = D.walk(te.run, SG, 10 * 256, {});
  c.ok(h.hatched.length === 1 && h.hatched[0].species === sp(172) && h.run.roster.some((m) => m.species === sp(172) && m.level === 5) && h.run.eggs.length === 0, 'it hatches at level 5 into the party', J(h.hatched));
  c.ok(h.run.dex.caught.includes(sp(172)), 'the hatched Pokemon is caught in the dex');
}

/* ---- Johto: Route 34 ---- */
const run = { starter: sp(155), roster: [mon(155, 20, 'M'), mon(25, 12, 'F'), mon(25, 14, 'M')], cleared: 7, at: 'route34', bag: {}, region: 'johto', money: 3000, box: [], dex: { seen: P.dexList([sp(155), sp(25)]), caught: P.dexList([sp(155), sp(25)]) } };
let cm = G.C.init({ seed: 5, saved: { run, battle: null, at: 0 } });
cm = G.press(cm, 'a').model;
const onWorld = (m, at) => { m.ow = null; m.scene = 'world'; m.wmenu = null; m.wmsg = null; m.run.at = at; m.wsel = G.regions[m.run.region].region.nodes.findIndex((n) => n.id === at); return m; };
let fx = [];
const K = (...as) => { for (const a of as) { const r = G.press(cm, a); cm = r.model; fx = r.effects; } return cm; };
const V = () => G.C.view(cm).dc;
const say = (k, vals = [], pl = '') => D.dcLine(sg, 'sg', k, vals, pl);
const saveOk = (m) => { const rec = G.C.saveRecord(m), rr = rec && rec.record.run; return !!rec && P.validRun(G.regions[rr.region].pack, rr, G.regions[rr.region].story.stages.length); };
const flat = (t) => t.replace(/\\p/g, ' ').replace(/\n/g, ' ');
/** every page of the talk read, its words checked against the ROM line */
const readAll = () => { const ws = []; for (let i = 0; i < 12 && cm.scene === 'care' && !V().last; i++) { ws.push(V().lines.join(' ')); K('a'); } ws.push(V() ? V().lines.join(' ') : ''); return ws.join(' '); };
{
  cm = onWorld(cm, 'cherrygrove'); cm = G.press(cm, 'a').model;
  c.ok(!G.C.menuRows(cm, cm.wsel).some((r) => r.id === 'daycare'), 'a town has no DAY-CARE row');
  cm = onWorld(cm, 'route34'); cm = G.press(cm, 'a').model;
  const rows = G.C.menuRows(cm, cm.wsel), k = rows.findIndex((r) => r.id === 'daycare');
  c.ok(k >= 0, 'Route 34 has the DAY-CARE row', J(rows.map((r) => r.id)));
  cm.wmenu.cursor = k; K('a');
  c.eq(cm.scene, 'care', 'A on it: the Day-Care');
  c.eq(readAll(), flat(say('intro')), 'the Day-Care Lady\'s ROM line, page by page');
  c.ok(!!V().ask, '... and YES / NO');
  png(G.render(cm), '01-intro');
  K('a');
  c.eq(V().lines.join(' '), flat(say('which')), 'YES: "Which Pokemon should we raise for you?"');
  c.eq(V().list.rows.map((r) => r.name), [...cm.run.roster.map((m) => G.C.view(cm).dc.list.rows[0] && m && (m.nick || SG.species[m.species].name)), G.C.view(cm).dc.list.rows.at(-1).name], 'the party to choose from, and CANCEL');
  png(G.render(cm), '02-which');
  K('down', 'a');                                                                     // Pikachu F
  c.eq(cm.run.care.mons.map((x) => x.m.species), [sp(25)], 'it is left there');
  c.eq(readAll(), flat(say('fine', ['Pikachu'])), '"Fine, we\'ll raise your Pikachu for a while ..."');
  K('a');
  c.eq(V().lines.join(' '), flat(say('oneMore')), 'then: "We can raise two ... one more?"');
  K('a'); c.ok(!!V().list, 'YES: the party again');
  // a tap on the list row (Pikachu M is now row 1)
  const hit = V().hits.find((x) => x.kind === 'row' && x.i === 1);
  const pr = G.C.pointer(cm, { kind: 'click', x: hit.x + 4, y: hit.y + 4 }); cm = pr.model;
  c.eq(cm.run.care.mons.map((x) => x.m.gender), ['F', 'M'], 'a tap on a row: the second one left (two Pikachu, a pair)');
  png(G.render(cm), '03-two');
  readAll(); K('a');
  c.eq(cm.scene, 'world', 'the talk ends on the map');
  c.ok(saveOk(cm), 'a save with two Pokemon in the Day-Care is valid');
  // an Egg: the walk with the odds met
  const w = D.walk(cm.run, SG, 512, { rand: () => 0 }); cm.run = w.run;
  c.ok(!!cm.run.care.egg, 'they had an Egg');
  cm = onWorld(cm, 'route34'); cm = G.press(cm, 'a').model; cm.wmenu.cursor = G.C.menuRows(cm, cm.wsel).findIndex((r) => r.id === 'daycare'); K('a');
  c.eq(readAll(), flat(say('eggFound')), 'the Egg first: "Ah, it\'s you! ... You do want it, yes?"');
  png(G.render(cm), '04-egg');
  K('a');
  const me = G.C.view(cm).dc;
  c.ok(cm.run.eggs.length === 1 && !cm.run.care.egg, 'YES: the Egg carried');
  c.ok(flat(me.lines.join(' ')).includes('received the Egg'), 'the ROM\'s "... received the Egg from the Day-Care Man."', J(me.lines));
  K('a');
  c.eq(readAll(), flat(say('takeBack')), 'two there: "Will you take your Pokemon back?"');
  K('a'); c.eq(V().lines.join(' '), flat(say('whichBack')), 'YES: "Which Pokemon will you take back?"');
  K('a');
  const lv = cm.run.care.mons[0].m.level - cm.run.care.mons[0].lv, price = 100 + 100 * lv;
  c.eq(readAll(), [lv > 0 ? flat(say('grown', ['Pikachu', lv])) : null, flat(say('cost', ['Pikachu', price]))].filter(Boolean).join(' '), 'the levels grown and the price, the ROM\'s lines', J({ lv, price }));
  png(G.render(cm), '05-cost');
  const money0 = cm.run.money; K('a');
  c.ok(cm.run.money === money0 - price && cm.run.care.mons.length === 1 && cm.run.roster.length === 2, 'YES: paid, the Pokemon back in the party');
  c.eq(readAll(), flat(say('perfect')) + ' ' + flat(say('tookBack', ['Pikachu'], W.word('playerDefault'))), '"Perfect! Here\'s your Pokemon." and the took-back line');
  K('a'); c.eq(cm.scene, 'world', 'back on the map');
  c.ok(saveOk(cm), 'a save with an Egg carried is valid');
}
/* ---- an Egg hatching on the world map ---- */
{
  cm.run.eggs = [{ species: sp(172), left: 1 }];
  cm = onWorld(cm, 'cherrygrove');
  cm.wsel = G.regions.johto.region.nodes.findIndex((n) => n.id === 'route29');
  K('a', 'a');
  c.ok(cm.run.eggs.length === 0 && cm.run.roster.some((m) => m.species === sp(172) && m.level === 5), 'a road walked: the Egg hatched, a level 5 Pichu in the party', J(cm.run.eggs));
  c.ok(!!cm.wmsg && cm.wmsg.join(' ').includes('hatched from the Egg'), 'the ROM\'s "... hatched from the Egg!" on the map', J(cm.wmsg));
  png(G.render(cm), '06-hatch');
}
/* ---- Kanto: Route 5 (one Pokemon, FireRed's man) ---- */
if (hasUv) {
  const UVP = G.regions['kanto-uv'].pack;
  const kr = { starter: sp(1, UVP), roster: [mon(1, 20, 'M', UVP), mon(43, 15, 'F', UVP)], cleared: 12, at: 'route5', bag: {}, region: 'kanto-uv', money: 2000, box: [], dex: { seen: P.dexList([sp(1, UVP), sp(43, UVP)]), caught: P.dexList([sp(1, UVP), sp(43, UVP)]) } };
  let m = G.C.init({ seed: 5, saved: { run: kr, battle: null, at: 0 } }); m = G.press(m, 'a').model; m = onWorld(m, 'route5'); m = G.press(m, 'a').model;
  cm = m;
  const rows = G.C.menuRows(cm, cm.wsel); cm.wmenu.cursor = rows.findIndex((r) => r.id === 'daycare');
  c.ok(cm.wmenu.cursor >= 0, 'Kanto: Route 5 has the DAY-CARE row');
  K('a');
  const us = (k, vals = []) => flat(D.dcLine(uvRom, 'uv', k, vals, ''));
  c.eq(readAll(), us('intro'), 'FireRed\'s Day-Care Man: "I run the DAY-CARE service ..."');
  K('a', 'down', 'a');
  c.eq(cm.run.care.mons.map((x) => x.m.species), [sp(43, UVP)], 'Oddish left there');
  readAll(); K('a'); c.eq(cm.scene, 'world', 'one Pokemon: no "one more"');
  cm = onWorld(cm, 'route5'); cm = G.press(cm, 'a').model; cm.wmenu.cursor = G.C.menuRows(cm, cm.wsel).findIndex((r) => r.id === 'daycare'); K('a');
  c.eq(readAll(), us('notYet', ['ODDISH']) + ' ' + us('cost', ['ODDISH', 100]), 'back at once: "You\'re back already?" and "You owe me $100 ..."');
  png(G.render(cm), '07-kanto');
  c.ok(saveOk(cm), 'a save in the Day-Care talk (Kanto) is valid');
  K('a'); c.ok(cm.run.roster.length === 2 && cm.run.money === 1900, 'YES: $100 paid, Oddish back');
}
c.finish();
