// tools/pokemonTactics_services_test.mjs -- THE NAME RATER AND THE MOVE DELETER (RULES.md "The Name Rater and the Move Deleter"). Checks, each
// against the live game:
//   services.js: the houses' nodes (Goldenrod / Blackthorn; Lavender / Fuchsia), forgetMove (never the last move; PP kept; a member without its
//   own list gets one), renamed (the species' name or nothing: no nickname);
//   FINDABLE: Goldenrod has NAME RATER, Blackthorn MOVE DELETER, Cherrygrove neither; the rater's whole talk (YES, the party, "suggest a better
//   name?", YES, the text entry, the ROM's "It is a better name" line with the new name; the same name: "It looks no different"; the entry
//   cancelled: the goodbye line; NO: the goodbye); the deleter's (the party, a one-move Pokemon's line, the moves, "That move should be
//   forgotten?", YES: "It worked to perfection!", the move gone); taps; a save after each; Kanto's two houses with Ultra Violet's lines (screens
//   in out/services).
//   node tools/pokemonTactics_services_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics Name Rater / Move Deleter');
const SHOTS = outDir('services');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const G = await buildJohtoGame({ withUv: true, parts: true });
const P = await tmod('progress.js');
const S = await tmod('services.js');
const SG = G.regions.johto.pack;
const hasUv = fs.existsSync(UV_PATH) && !!G.regions['kanto-uv'];
const uvRom = hasUv ? new Uint8Array(fs.readFileSync(UV_PATH)) : null;
const sg = G.kit.rom;
const sp = (n, pk = SG) => pk.species.findIndex((s) => s && s.natDex === n);
const mname = (id, pk = SG) => pk.moves[id].label || pk.moves[id].name;
const flat = (t) => t.replace(/\\p/g, ' ').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
const head = (t, n = 4) => flat(t).split(' ').slice(0, n).join(' ');

/* ---- services.js ---- */
{
  c.eq(S.serviceAt('johto', 'goldenrod').map((x) => x.kind), ['rater'], 'Goldenrod: the Name Rater');
  c.eq(S.serviceAt('johto', 'blackthorn').map((x) => x.kind), ['deleter'], 'Blackthorn: the Move Deleter');
  c.eq(S.serviceAt('kanto-uv', 'lavender').map((x) => x.kind), ['rater'], 'Lavender: the NAME RATER');
  c.eq(S.serviceAt('kanto-uv', 'fuchsia').map((x) => x.kind), ['deleter'], 'Fuchsia: the MOVE DELETER');
  c.eq(S.serviceAt('johto', 'cherrygrove'), [], 'a town without either');
  c.ok(head(S.svLine(sg, S.SERVICES.johto.rater.intro)).startsWith('Hi, hi!'), 'SoulGold: the Name Rater\'s greeting', S.svLine(sg, S.SERVICES.johto.rater.intro));
  c.ok(/Move Deleter/.test(S.svLine(sg, S.SERVICES.johto.deleter.intro)), 'SoulGold: the Move Deleter\'s greeting');
  if (hasUv) {
    c.ok(/NAME RATER/.test(S.svLine(uvRom, S.SERVICES['kanto-uv'].rater.intro)), 'Ultra Violet: FireRed\'s NAME RATER');
    c.ok(/MOVE DELETER/.test(S.svLine(uvRom, S.SERVICES['kanto-uv'].deleter.intro)), 'Ultra Violet: FireRed\'s MOVE DELETER');
  }
  const m = P.newMember(SG, sp(155), 20), mv = P.movesOf(SG, m);
  c.ok(mv.length >= 2, 'Cyndaquil 20 knows ' + mv.length + ' moves');
  const f = S.forgetMove(SG, m, 0);
  c.ok(f && f.moves.length === mv.length - 1 && !f.moves.includes(mv[0]) && f.pp.length === f.moves.length, 'forgetMove: the move gone, an own list, PP for each', J(f && f.moves));
  c.eq(m.moves, undefined, 'forgetMove never changes its input');
  const one = { ...m, moves: [mv[0]], pp: [3] };
  c.eq(S.forgetMove(SG, one, 0), null, 'never the last move');
  const two = { ...m, moves: [mv[0], mv[1]], pp: [3, 7] };
  c.eq(S.forgetMove(SG, two, 0).pp, [7], 'the PP left of the others kept');
  c.eq(S.renamed(m, 'BLAZE', 'Cyndaquil').nick, 'BLAZE', 'renamed: a nickname');
  c.eq(S.renamed({ ...m, nick: 'X' }, 'Cyndaquil', 'Cyndaquil').nick, undefined, 'the species\' own name: no nickname');
  c.eq(S.renamed({ ...m, nick: 'X' }, '', 'Cyndaquil').nick, undefined, 'nothing: no nickname');
}

/* ---- Johto ---- */
const run = { starter: sp(155), roster: [P.newMember(SG, sp(155), 20), P.newMember(SG, sp(25), 12), { ...P.newMember(SG, sp(16), 8), moves: [33], pp: [35] }], cleared: 20, at: 'goldenrod', bag: {}, region: 'johto', money: 3000, box: [] };
let cm = G.C.init({ seed: 5, saved: { run, battle: null, at: 0 } });
cm = G.press(cm, 'a').model;
const onWorld = (m, at) => { m.ow = null; m.scene = 'world'; m.wmenu = null; m.wmsg = null; m.run.at = at; m.wsel = G.regions[m.run.region].region.nodes.findIndex((n) => n.id === at); return m; };
let fx = [];
const K = (...as) => { for (const a of as) { const r = G.press(cm, a); cm = r.model; fx = r.effects; } return cm; };
const V = () => G.C.view(cm).dc;
const saveOk = (m) => { const rec = G.C.saveRecord(m), rr = rec && rec.record.run; return !!rec && P.validRun(G.regions[rr.region].pack, rr, G.regions[rr.region].story.stages.length); };
const readAll = () => { const ws = []; for (let i = 0; i < 12 && cm.scene === 'svc' && !V().last; i++) { ws.push(V().lines.join(' ')); K('a'); } if (cm.scene === 'svc' && V()) ws.push(V().lines.join(' ')); return ws.join(' ').replace(/\s+/g, ' ').trim(); };
const openAt = (node, kind) => { cm = onWorld(cm, node); cm = G.press(cm, 'a').model; const rows = G.C.menuRows(cm, cm.wsel); cm.wmenu.cursor = rows.findIndex((r) => r.id === 'svc' && r.kind === kind); K('a'); return rows; };
const enter = (txt) => { c.ok(!!G.entry(), 'the text entry is open'); for (let i = 0; i < 12; i++) cm = G.type(cm, { key: 'backspace' }).model; if (txt == null) { cm = G.type(cm, { key: 'escape' }).model; return; } cm = G.type(cm, { text: txt }).model; cm = G.type(cm, { key: 'enter' }).model; };
const toEnd = () => { for (let i = 0; i < 12 && cm.scene === 'svc'; i++) K('a'); };
const R = S.SERVICES.johto.rater, D = S.SERVICES.johto.deleter, line = (at, vals = []) => flat(S.svLine(sg, at, vals));
{
  cm = onWorld(cm, 'cherrygrove'); cm = G.press(cm, 'a').model;
  c.ok(!G.C.menuRows(cm, cm.wsel).some((r) => r.id === 'svc'), 'Cherrygrove: neither house');
  // the Name Rater
  openAt('goldenrod', 'rater');
  c.eq(cm.scene, 'svc', 'Goldenrod: NAME RATER opens the talk');
  c.ok(readAll().includes(head(line(R.intro))), 'the greeting, the ROM\'s');
  c.ok(!!V().ask, 'YES / NO');
  png(G.render(cm), '01-rater');
  K('a');   // YES
  c.ok(readAll().includes(head(line(R.which))) && V().list && V().list.rows.length === 4, 'the party (and CANCEL)', J(V().list && V().list.rows.map((r) => r.name)));
  K('down', 'a');   // Pikachu
  const pk = G.C.view(cm).dc.lines.join(' ');
  c.ok(readAll().includes(head(line(R.offer, ['Pikachu']), 3)), 'the rater\'s "suggest a better name?"', pk);
  K('a');   // YES
  c.ok(fx.some((e) => e.type === 'raterEntry'), 'YES: the text entry opens');
  c.ok(readAll().includes(head(line(R.ask))), '"what shall the new nickname be?"');
  png(G.render(cm), '02-ask');
  enter('SPARKY');
  c.eq(cm.run.roster[1].nick, 'SPARKY', 'the new nickname');
  const tb = readAll(); c.ok(tb.includes(head(line(R.better, ['SPARKY']))) && tb.includes('SPARKY'), 'the ROM\'s "It is a better name" line with it', tb);
  png(G.render(cm), '03-better');
  toEnd(); c.eq(cm.scene, 'world', 'read on: the map');
  c.ok(saveOk(cm), 'a save with the new nickname is valid');
  // the same name again
  openAt('goldenrod', 'rater'); readAll(); K('a'); readAll(); K('down', 'a'); readAll(); K('a');
  enter('SPARKY');
  c.ok(readAll().includes(head(line(R.same, ['SPARKY']))), 'the same name: "It looks no different from before"');
  toEnd();
  // the entry cancelled, then NO
  openAt('goldenrod', 'rater'); readAll(); K('a'); readAll(); K('a'); readAll(); K('a');
  enter(null);
  c.ok(readAll().includes(head(line(R.bye))), 'the entry cancelled: the goodbye line');
  toEnd(); c.eq(cm.run.roster[0].nick, undefined, 'and no nickname');
  openAt('goldenrod', 'rater'); readAll(); K('down', 'a');
  c.ok(readAll().includes(head(line(R.bye))), 'NO: the goodbye line');
  toEnd(); c.eq(cm.scene, 'world', 'the map');
  // the Move Deleter
  openAt('blackthorn', 'deleter');
  c.ok(readAll().includes(head(line(D.intro))), 'Blackthorn: the Move Deleter\'s greeting');
  K('a'); readAll(); K('down', 'down', 'a');   // Pidgey: one move
  c.ok(readAll().includes(head(line(D.onlyOne, ['Pidgey']), 2)), 'a one-move Pokemon: "knows only one move"');
  toEnd();
  openAt('blackthorn', 'deleter'); readAll(); K('a'); readAll(); K('a');   // Cyndaquil
  const before = P.movesOf(SG, cm.run.roster[0]);
  c.ok(readAll().includes(head(line(D.whichMove))) && V().list.rows.length === before.length + 1, 'its moves (and CANCEL)', J(V().list.rows.map((r) => r.name)));
  png(G.render(cm), '04-moves');
  K('down', 'a');
  c.ok(readAll().includes(head(line(D.confirm, ['Cyndaquil', mname(before[1])]), 2)) && !!V().ask, '"That move should be forgotten?"', V().lines.join(' '));
  K('a');
  c.ok(fx.some((e) => e.type === 'moveForgot' && e.move === before[1]), 'YES: forgotten');
  c.ok(readAll().includes(mname(before[1])), 'the ROM\'s "It worked to perfection!" line names it');
  png(G.render(cm), '05-forgot');
  toEnd();
  c.eq(P.movesOf(SG, cm.run.roster[0]), before.filter((_, k) => k !== 1), 'the move is gone');
  c.ok(saveOk(cm), 'a save after it is valid');
  // a tap: NO on the greeting
  openAt('blackthorn', 'deleter'); readAll();
  const no = V().hits.find((h) => h.kind === 'yn' && h.i === 1);
  cm = G.C.pointer(cm, { kind: 'click', x: no.x + 4, y: no.y + 4 }).model;
  c.ok(readAll().includes(head(line(D.bye))), 'a tap on NO: the goodbye line');
  toEnd();
}
/* ---- Kanto ---- */
if (hasUv) {
  const UVP = G.regions['kanto-uv'].pack, usp = (n) => sp(n, UVP);
  const kr = { starter: usp(4), roster: [P.newMember(UVP, usp(4), 20), P.newMember(UVP, usp(25), 15)], cleared: 12, at: 'lavender', bag: {}, region: 'kanto-uv', money: 3000, box: [] };
  cm = G.C.init({ seed: 5, saved: { run: kr, battle: null, at: 0 } }); cm = G.press(cm, 'a').model;
  const UR = S.SERVICES['kanto-uv'].rater, UD = S.SERVICES['kanto-uv'].deleter, uline = (at, vals = []) => flat(S.svLine(uvRom, at, vals));
  openAt('lavender', 'rater');
  c.ok(cm.scene === 'svc' && readAll().includes(head(uline(UR.intro))), 'Lavender: FireRed\'s NAME RATER');
  K('a'); readAll(); K('a'); readAll(); K('a');
  enter('CHAR');
  c.eq(cm.run.roster[0].nick, 'CHAR', 'renamed');
  c.ok(readAll().includes('CHAR'), 'the ROM\'s line with the new name');
  png(G.render(cm), '06-kanto-rater');
  toEnd();
  openAt('fuchsia', 'deleter');
  c.ok(cm.scene === 'svc' && readAll().includes(head(uline(UD.intro))), 'Fuchsia: FireRed\'s MOVE DELETER');
  K('a'); readAll(); K('a'); readAll();
  const b2 = P.movesOf(UVP, cm.run.roster[0]);
  K('a'); readAll(); K('a'); toEnd();
  c.eq(P.movesOf(UVP, cm.run.roster[0]), b2.slice(1), 'its first move forgotten');
  c.ok(saveOk(cm), 'a save in Kanto after both is valid');
}
c.finish();
