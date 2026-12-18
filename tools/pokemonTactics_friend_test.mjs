// tools/pokemonTactics_friend_test.mjs -- FRIENDSHIP (RULES.md "Friendship"). Checks, each against the live game:
//   progress.js: a member's friendship (its species' ROM base until it has its own), the games' events (a level +5 / +3 / +2, a walk +1, a faint
//   -1 / -5 / -10) by the three bands, 0 .. 255; a level gained raises it, the Day-Care's levels do not;
//   promote.js: a friendship evolution is offered when the member's friendship reaches the ROM's number (SoulGold's condition: 160; FireRed's
//   220), at any level, and not before; a level evolution is unchanged;
//   the world map: roads walked raise the party's friendship; FINDABLE: Goldenrod's friendship checker and Pallet Town's DAISY (their rows), each
//   rating the first Pokemon in the ROM's seven lines; a save with friendship is valid (screens in out/friend).
//   node tools/pokemonTactics_friend_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics friendship');
const SHOTS = outDir('friend');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const G = await buildJohtoGame({ withUv: true, parts: true });
const P = await tmod('progress.js');
const PR = await tmod('promote.js');
const F = await tmod('friend_rom.js');
const D = await tmod('daycare.js');
const W = await tmod('words.js');
const SG = G.regions.johto.pack;
const hasUv = fs.existsSync(UV_PATH) && !!G.regions['kanto-uv'];
const uvRom = hasUv ? new Uint8Array(fs.readFileSync(UV_PATH)) : null;
const sp = (n, pk = SG) => pk.species.findIndex((s) => s && s.natDex === n);
const mon = (n, lv = 10, pk = SG) => P.newMember(pk, sp(n, pk), lv);

/* ---- progress.js ---- */
{
  c.eq(P.friendOf(SG, mon(172)), SG.species[sp(172)].friendship, 'a new member: its species\' ROM base friendship');
  c.eq(SG.species[sp(172)].friendship, 50, '... SoulGold\'s Pichu: 50');
  c.eq(P.friendAdd(SG, { ...mon(172), fr: 99 }, 'level').fr, 104, 'a level below 100: +5');
  c.eq(P.friendAdd(SG, { ...mon(172), fr: 150 }, 'level').fr, 153, '... below 200: +3');
  c.eq(P.friendAdd(SG, { ...mon(172), fr: 254 }, 'level').fr, 255, '... from 200: +2, never past 255');
  c.eq(P.friendAdd(SG, { ...mon(172), fr: 0 }, 'faint').fr, 0, 'a faint: -1, never under 0');
  c.eq(P.friendAdd(SG, { ...mon(172), fr: 220 }, 'faintLarge').fr, 210, 'a faint to a foe 30+ levels above, from 200: -10');
  c.eq(P.friendAdd(SG, { ...mon(172), fr: 100 }, 'walk', 3).fr, 103, 'three walks: +1 each');
  const m = { ...mon(172, 5), fr: 50 };
  const g = P.gainExp(SG, m, P.expAt(SG, m.species, 8) - m.exp, { hold: true });
  c.eq([g.member.level, g.member.fr], [8, 65], 'three levels gained: +15 friendship');
  c.eq(m.fr, 50, 'gainExp never changes its input');
  const dc = P.gainExp(SG, m, P.expAt(SG, m.species, 8) - m.exp, { hold: true, friend: false });
  c.eq(dc.member.fr, 50, 'the Day-Care\'s levels: no friendship');
  const w = D.walk({ roster: [mon(163)], care: { mons: [{ m, lv: 5 }], steps: 0, egg: null } }, SG, 1000, {});
  c.eq(w.run.care.mons[0].m.fr, 50, '... the Day-Care\'s walk too');
}
/* ---- promote.js ---- */
{
  const opt = (m, pk = SG) => PR.optionsAt(pk, m).map((o) => o.target);
  c.eq(opt({ ...mon(172, 40), fr: 159 }), [], 'Pichu at level 40 with friendship 159: no evolution (SoulGold\'s condition: 160)');
  c.eq(opt({ ...mon(172, 6), fr: 160 }), [sp(25)], 'Pichu at level 6 with friendship 160: Pikachu');
  c.eq(opt({ ...mon(42, 30), fr: 200 }), [sp(169)], 'Golbat with 200: Crobat');
  c.eq(opt({ ...mon(41, 22), fr: 0 }), [sp(42)], 'a level evolution is unchanged (Zubat 22: Golbat)');
  if (hasUv) {
    const UVP = G.regions['kanto-uv'].pack;
    c.eq(opt({ ...mon(172, 30, UVP), fr: 219 }, UVP), [], 'Kanto (FireRed\'s rule): Pichu with 219, none');
    c.eq(opt({ ...mon(172, 30, UVP), fr: 220 }, UVP), [sp(25, UVP)], '... with 220: Pikachu');
  }
}
/* ---- the world map: walking ---- */
const run = { starter: sp(155), roster: [{ ...mon(155, 20), fr: 100 }, { ...mon(172, 8), fr: 100 }], cleared: 7, at: 'cherrygrove', bag: {}, region: 'johto', money: 3000, box: [], dex: { seen: P.dexList([sp(155), sp(172)]), caught: P.dexList([sp(155), sp(172)]) } };
let cm = G.C.init({ seed: 7, saved: { run, battle: null, at: 0 } });
cm = G.press(cm, 'a').model;
const onWorld = (m, at) => { m.ow = null; m.scene = 'world'; m.wmenu = null; m.wmsg = null; m.wmsgQ = null; m.run.at = at; m.wsel = G.regions[m.run.region].region.nodes.findIndex((n) => n.id === at); return m; };
const K = (...as) => { for (const a of as) cm = G.press(cm, a).model; return cm; };
{
  for (let i = 0; i < 20; i++) {
    cm = onWorld(cm, i % 2 ? 'route30' : 'cherrygrove'); cm.tick = i * 13;
    cm.wsel = G.regions.johto.region.nodes.findIndex((n) => n.id === (i % 2 ? 'cherrygrove' : 'route30'));
    K('a', 'a'); if (cm.scene !== 'world') { cm = onWorld(cm, 'cherrygrove'); }
  }
  const fr = cm.run.roster.map((m) => m.fr);
  c.ok(fr.every((f) => f > 100 && f <= 120), 'twenty roads walked: each party member\'s friendship rose (about half the roads)', J(fr));
}
/* ---- the raters ---- */
{
  const sg = G.kit.rom;
  c.eq(F.rateOf(0), 0, 'the scale: 0'); c.eq([F.rateOf(49), F.rateOf(50), F.rateOf(199), F.rateOf(254), F.rateOf(255)], [1, 2, 4, 5, 6], '... 1-49, 50-99, 150-199, 200-254, 255');
  cm = onWorld(cm, 'goldenrod'); cm = G.press(cm, 'a').model;
  const rows = G.C.menuRows(cm, cm.wsel), k = rows.findIndex((r) => r.id === 'rater');
  c.ok(k >= 0, 'Goldenrod has the friendship checker\'s row', J(rows.map((r) => r.id)));
  c.eq(rows[k] && rows[k].label, W.word('friendRow'), '... FRIENDSHIP');
  const talk = (fr) => { cm.run.roster[0].fr = fr; cm.wmenu.cursor = k; K('a'); const pages = [cm.wmsg]; for (let i = 0; i < 6 && cm.wmsgQ && cm.wmsgQ.length; i++) { K('a'); pages.push(cm.wmsg); } const t = pages.map((p) => p.join(' ')).join(' '); K('a'); return t; };
  c.eq(talk(255), F.raterTalk(sg, F.RATER.johto, 255)[0].replace(/\n/g, ' ').replace(/\\p/g, ' '), 'friendship 255: "It adores you. It can\'t possibly love you any more. ..."');
  c.ok(talk(0).startsWith('This is a little hard for me to say'), 'friendship 0: "... Your Pokemon simply detests you."');
  cm.run.roster[0].fr = 120; cm.wmenu.cursor = k; K('a');
  c.eq(cm.wmsg.join(' '), 'It\'s getting used to you. It seems to believe in you.', 'friendship 120: "It\'s getting used to you."');
  png(G.render(cm), '01-goldenrod');
  K('a');
  c.ok(!cm.wmsg && cm.scene === 'world', 'A closes it');
  const rec = G.C.saveRecord(cm), rr = rec && rec.record.run;
  c.ok(!!rec && P.validRun(SG, rr, G.regions.johto.story.stages.length), 'a save with friendship is valid');
  c.ok(!P.validRun(SG, { ...rr, roster: [{ ...rr.roster[0], fr: 300 }] }, G.regions.johto.story.stages.length), '... friendship past 255 is not');
  cm = onWorld(cm, 'cherrygrove'); cm = G.press(cm, 'a').model;
  c.ok(!G.C.menuRows(cm, cm.wsel).some((r) => r.id === 'rater'), 'another town has none');
}
if (hasUv) {
  const UVP = G.regions['kanto-uv'].pack;
  const kr = { starter: sp(1, UVP), roster: [{ ...mon(1, 20, UVP), fr: 210 }], cleared: 3, at: 'pallet', bag: {}, region: 'kanto-uv', money: 2000, box: [], dex: { seen: P.dexList([sp(1, UVP)]), caught: P.dexList([sp(1, UVP)]) } };
  let m = G.C.init({ seed: 5, saved: { run: kr, battle: null, at: 0 } }); m = G.press(m, 'a').model; cm = onWorld(m, 'pallet'); cm = G.press(cm, 'a').model;
  const rows = G.C.menuRows(cm, cm.wsel), k = rows.findIndex((r) => r.id === 'rater');
  c.ok(k >= 0, 'Kanto: Pallet Town has DAISY\'s row');
  cm.wmenu.cursor = k; K('a');
  const pages = [cm.wmsg.join(' ')]; for (let i = 0; i < 8 && cm.wmsgQ && cm.wmsgQ.length; i++) { K('a'); pages.push(cm.wmsg.join(' ')); }
  const all = pages.join(' ');
  c.ok(all.startsWith('DAISY: Your POK\u00e9MON grow to love') && all.includes(W.word('playerDefault')), 'DAISY first: "Your POKeMON grow to love you ... may I see your first POKeMON?" with the player\'s name', J(pages));
  c.ok(all.includes('It looks very happy.'), 'friendship 210: "It looks very happy."');
  c.ok(!/I wish {2}could/.test(all), 'her line names the rival ({RIVAL} filled)', J(all));
  png(G.render(cm), '02-daisy');
}
c.finish();
