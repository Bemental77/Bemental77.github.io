// tools/pokemonTactics_weekday_test.mjs -- THE WEEKDAY FAMILY (RULES.md "The Weekday family"). Checks, each against the live game:
//   weekday.js: the seven, each on the road the ROM's notice names, their ROM names, the ROM's day list (Sunday .. Saturday), each one's day
//   (the notice: Monica Monday ... Sunny Sunday) and item (Sharp Beak ... Magnet: the ROM's item names); a gift once;
//   FINDABLE: Route 40 has MONICA's row (her ROM name), a town has none; the whole talk: her intro, the day list, a wrong day ("Not that one."),
//   the right day (her line, the ROM's "obtained" line with the item, what it does), the item in the bag, the second talk (her after line);
//   B on the list ends it; taps on a day; a save with a gift given; every one of the seven gives their item on their day (screens in
//   out/weekday).
//   node tools/pokemonTactics_weekday_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics Weekday family');
const SHOTS = outDir('weekday');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const G = await buildJohtoGame({ withUv: false, parts: true });
const P = await tmod('progress.js');
const WD = await tmod('weekday.js');
const SG = G.regions.johto.pack;
const sg = G.kit.rom;
const sp = (n) => SG.species.findIndex((s) => s && s.natDex === n);
const L = WD.WEEKDAY.johto.list;
const iname = (id) => SG.items[id].name;

/* ---- weekday.js ---- */
{
  const days = WD.dayNames(sg);
  c.eq(days.length, 7, 'the ROM\'s day list: seven names');
  c.eq([days[0], days[1], days[6]].map((d) => d.length > 0), [true, true, true], 'each a name', J(days));
  const names = L.map((s) => WD.sibName(sg, s));
  c.ok(names.every((n) => n.length > 2 && !/\s/.test(n)), 'seven ROM names, one word each', J(names));
  // the ROM's notice ("Monday, Monica\nRoute 40 ...") names each one's day and road: read it and hold the table to it
  const notice = WD.wkLine(sg, 0x3bfeb7).replace(/\\p/g, '\n').split('\n');
  for (const s of L) {
    const nm = WD.sibName(sg, s), k = notice.findIndex((ln) => ln.endsWith(', ' + nm));
    c.ok(k >= 0 && notice[k].startsWith(days[s.day] + ','), nm + ': the notice gives their day, ' + days[s.day], J(notice[k]));
  }
  c.eq(L.map((s) => s.node), ['route40', 'route29', 'lake-of-rage', 'route36', 'route32', 'blackthorn', 'route37'], 'their roads, the notice\'s order');
  c.ok(L.every((s) => SG.items[s.item] && SG.items[s.item].holdEffect > 0), 'each item a ROM hold item', J(L.map((s) => iname(s.item))));
  c.ok(L.every((s) => WD.wkLine(sg, s.intro).startsWith(WD.sibName(sg, s) + ':')), 'each intro line is theirs');
  c.ok(WD.wkLine(sg, L[0].wrong).length > 0 && WD.wkLine(sg, L[6].wrong).length > 0, 'a wrong-day line for each');
  const r0 = { roster: [], bag: {} };
  const g = WD.giveGift(r0, L[0]);
  c.ok(g.ok && g.run.bag[L[0].item] === 1 && WD.gotGift(g.run, L[0]) && !WD.gotGift(g.run, L[1]), 'a gift: the item in the bag, their bit set');
  c.eq(WD.giveGift(g.run, L[0]).ok, false, 'never twice');
  c.eq(r0.bag, {}, 'giveGift never changes its input');
}

/* ---- Johto: Route 40, Monica ---- */
const run = { starter: sp(155), roster: [P.newMember(SG, sp(155), 30)], cleared: 20, at: 'route40', bag: {}, region: 'johto', money: 3000, box: [] };
let cm = G.C.init({ seed: 5, saved: { run, battle: null, at: 0 } });
cm = G.press(cm, 'a').model;
const onWorld = (m, at) => { m.ow = null; m.scene = 'world'; m.wmenu = null; m.wmsg = null; m.run.at = at; m.wsel = G.regions[m.run.region].region.nodes.findIndex((n) => n.id === at); return m; };
let fx = [];
const K = (...as) => { for (const a of as) { const r = G.press(cm, a); cm = r.model; fx = r.effects; } return cm; };
const V = () => G.C.view(cm).dc;
const saveOk = (m) => { const rec = G.C.saveRecord(m), rr = rec && rec.record.run; return !!rec && P.validRun(G.regions[rr.region].pack, rr, G.regions[rr.region].story.stages.length); };
const flat = (t) => t.replace(/\\p/g, ' ').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
const line = (at, vals = []) => flat(WD.wkLine(sg, at, vals, G.C.view(cm).playerName || ''));
const readAll = () => { const ws = []; for (let i = 0; i < 12 && cm.scene === 'wkd' && !V().last; i++) { ws.push(V().lines.join(' ')); K('a'); } if (cm.scene === 'wkd' && V()) ws.push(V().lines.join(' ')); return ws.join(' ').replace(/\s+/g, ' ').trim(); };
const openAt = (node) => { cm = onWorld(cm, node); cm = G.press(cm, 'a').model; const rows = G.C.menuRows(cm, cm.wsel); cm.wmenu.cursor = rows.findIndex((r) => r.id === 'weekday'); return rows; };
{
  cm = onWorld(cm, 'goldenrod'); cm = G.press(cm, 'a').model;
  c.ok(!G.C.menuRows(cm, cm.wsel).some((r) => r.id === 'weekday'), 'a town with none of them: no row');
  const rows = openAt('route40'), r = rows.find((x) => x.id === 'weekday');
  c.eq(r && r.label, WD.sibName(sg, L[0]), 'Route 40: a row with her ROM name');
  png(G.render(cm), '01-row');
  K('a');
  c.eq(cm.scene, 'wkd', 'A: her talk');
  const t1 = readAll();
  c.ok(t1.includes(flat(WD.wkLine(sg, L[0].intro)).split(' ').slice(0, 6).join(' ')), 'her intro, the ROM\'s', t1);
  c.ok(V().list && V().list.rows.length === 8, 'the ROM\'s day list and CANCEL', J(V().list && V().list.rows.map((x) => x.name)));
  png(G.render(cm), '02-days');
  K('a');   // Sunday: wrong
  c.ok(readAll().includes(flat(WD.wkLine(sg, L[0].wrong))), 'a wrong day: "' + flat(WD.wkLine(sg, L[0].wrong)) + '"');
  png(G.render(cm), '03-wrong');
  K('a'); c.eq(cm.scene, 'world', 'and the talk ends');
  c.ok(!cm.run.bag[L[0].item], 'no item');
  openAt('route40'); K('a'); readAll(); K('b'); c.eq(cm.scene, 'world', 'B on the day list: the talk ends');
  openAt('route40'); K('a'); readAll(); K('down', 'a');   // Monday
  c.ok(fx.some((e) => e.type === 'wkGift' && e.item === L[0].item), 'the right day: the gift');
  const t2 = readAll();
  c.ok(t2.includes(flat(WD.wkLine(sg, L[0].right)).split(' ').slice(0, 4).join(' ')), 'her line for the right day', t2);
  c.ok(t2.includes(iname(L[0].item)), 'the ROM\'s obtained line names the item (' + iname(L[0].item) + ')', t2);
  png(G.render(cm), '04-right');
  for (let i = 0; i < 10 && cm.scene === 'wkd'; i++) K('a');
  c.eq(cm.scene, 'world', 'read on: the map');
  c.eq(cm.run.bag[L[0].item], 1, 'the Sharp Beak in the bag');
  c.ok(saveOk(cm), 'a save with her gift given is valid');
  openAt('route40'); K('a');
  c.ok(flat(V().lines.join(' ')).length > 0 && !V().list, 'the second talk: no day list');
  const t3 = readAll();
  c.ok(t3.includes(flat(WD.wkLine(sg, L[0].after)).split(' ').slice(0, 4).join(' ')), 'her after line', t3);
  for (let i = 0; i < 10 && cm.scene === 'wkd'; i++) K('a');
  c.eq(cm.run.bag[L[0].item], 1, 'still one');
  // a tap on a day (Tuesday, Route 29: Tuscany)
  openAt('route29'); K('a'); readAll();
  const hit = V().hits.find((h) => h.kind === 'row' && h.i === 2);
  cm = G.C.pointer(cm, { kind: 'click', x: hit.x + 4, y: hit.y + 4 }).model;
  c.ok(cm.run.bag[L[1].item] === 1, 'a tap on Tuesday: Tuscany\'s ' + iname(L[1].item));
  for (let i = 0; i < 10 && cm.scene === 'wkd'; i++) K('a');
  // every one of the seven on their day
  for (const s of L.slice(2)) {
    openAt(s.node); K('a'); readAll();
    for (let k = 0; k < s.day; k++) K('down');
    K('a');
    for (let i = 0; i < 12 && cm.scene === 'wkd'; i++) K('a');
    c.ok(cm.run.bag[s.item] === 1, WD.sibName(sg, s) + ' (' + s.node + '): their ' + iname(s.item));
  }
  c.eq(cm.run.wk, 127, 'all seven: every bit');
  c.ok(saveOk(cm), 'a save with all seven is valid');
  c.eq(P.validRun(SG, { ...cm.run, wk: 128 }, G.regions.johto.story.stages.length), false, 'a save with a bit past the seven is refused');
}
c.finish();
