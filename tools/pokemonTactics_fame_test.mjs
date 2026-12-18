// tools/pokemonTactics_fame_test.mjs -- THE HALL OF FAME'S RECORDS (RULES.md "The Hall of Fame"). Checks, each against the live game:
//   fame.js: the ROM words (SoulGold "Hall of Fame" / "Hall of Fame No. 1"; Ultra Violet "HALL OF FAME" / "HALL OF FAME No. 1"); a record keeps
//   the party (at most 6), the newest 50 only; fameOk; the viewer's keys (the Pokemon, the record, B);
//   PLAYED: the story at Lance beaten CONTINUEd in the Hall of Fame: once the Hall of Fame beat is seen the party is recorded (once); a Center
//   has the PC's HALL OF FAME row (none before a record); the viewer shows the record's number, the Pokemon and its level, RIGHT the next one,
//   B back on the row; a save with records is valid, a broken one is not (screens in out/fame).
//   node tools/pokemonTactics_fame_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics Hall of Fame');
const SHOTS = outDir('fame');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const F = await tmod('fame.js');
const P = await tmod('progress.js');
const { flagSet } = await tmod('script_vm.js');
const G = await buildJohtoGame({ withUv: true, parts: true });
const R = G.regions[JOHTO], M = R.storyMode, rom = R.kit.rom, pack = R.pack, N = R.story.stages.length;
const hasUv = fs.existsSync(UV_PATH) && !!G.regions['kanto-uv'];
const uvRom = hasUv ? new Uint8Array(fs.readFileSync(UV_PATH)) : null;
const STARTER = 155;

/* ---- fame.js ---- */
{
  c.eq(F.fameLine(rom, F.FAME_TEXT.johto.title), 'Hall of Fame', 'SoulGold: the ROM\'s "Hall of Fame"');
  c.eq(F.fameLine(rom, F.FAME_TEXT.johto.no, ['1']), 'Hall of Fame No. 1', 'SoulGold: "Hall of Fame No. 1"');
  if (hasUv) {
    c.eq(F.fameLine(uvRom, F.FAME_TEXT['kanto-uv'].title), 'HALL OF FAME', 'Ultra Violet: FireRed\'s PC row "HALL OF FAME"');
    c.eq(F.fameLine(uvRom, F.FAME_TEXT['kanto-uv'].no, ['2']), 'HALL OF FAME No. 2', 'Ultra Violet: "HALL OF FAME No. 2"');
  }
  const mons = [1, 2, 3, 4, 5, 6, 7].map((s) => ({ species: s, level: 50, name: 'MON' + s }));
  let run = { roster: [] };
  run = F.fameRecord(run, mons);
  c.eq(run.hof.length, 1, 'one record');
  c.eq(run.hof[0].mons.length, 6, 'at most six Pokemon');
  c.ok(F.fameOk(run.hof), 'fameOk: a good record');
  c.eq(F.fameRecord({ roster: [] }, []).hof, undefined, 'no party: no record');
  for (let i = 0; i < 55; i++) run = F.fameRecord(run, [{ species: 10 + i, level: 5, name: 'X' }]);
  c.eq(run.hof.length, F.FAME_MAX, 'only the newest ' + F.FAME_MAX + ' are kept');
  c.eq(run.hof[run.hof.length - 1].mons[0].species, 64, 'the newest last');
  c.eq([F.fameOk(undefined), F.fameOk([{ mons: [] }]), F.fameOk([{ mons: [{ species: 1, level: 0, name: 'A' }] }]), F.fameOk('x')], [true, false, false, false], 'fameOk refuses an empty record, a bad level, a non-list');
  const r2 = { hof: [{ mons: mons.slice(0, 3) }, { mons: mons.slice(0, 2) }] };
  let ui = F.openFame(r2);
  c.eq([ui.rec, ui.i], [1, 0], 'the viewer opens on the newest record');
  ui = F.famePress(ui, r2, 'right').ui; c.eq(ui.i, 1, 'RIGHT: the next Pokemon');
  ui = F.famePress(ui, r2, 'right').ui; c.eq(ui.i, 0, '... round to the first');
  ui = F.famePress(ui, r2, 'up').ui; c.eq([ui.rec, ui.i], [0, 0], 'UP: the record before');
  c.eq(F.famePress(ui, r2, 'b').close, true, 'B: back');
}

/* ---- played ---- */
function hofSave() {
  const S = M.settle({ cleared: N, starter: STARTER, seed: 1 });
  S.done = S.done.filter((id) => id !== 'champion');
  S.seen = S.seen.filter((id) => id !== 'hall-of-fame');
  flagSet(S, 2585, false);
  S.vars[16514] = 6;
  S.chapterId = 'champion'; S.chapter = M.B.chapters.findIndex((ch) => ch.id === 'champion');
  S.at = { map: { group: 21, num: 6 }, x: 5, y: 12, dir: 'up' };
  const run = { starter: STARTER, roster: [150, 249, STARTER].map((sp) => P.newMember(pack, sp, 100)), cleared: N, at: 'indigo', bag: {}, region: 'johto', story: { [JOHTO]: S } };
  return P.encodeSave(run, null, 1);
}
{
  const d = makeDriver(G, 11, JOHTO);
  d.c = G.C.init({ seed: 11, saved: P.decodeSave(pack, hofSave(), N, G.saveWorld) }); d.press('a'); d.card();
  c.eq(d.c.run.hof, undefined, 'before the Hall of Fame: no record');
  const centre = R.region.nodes.find((n) => n.center);
  const rowsAt = (id) => G.C.menuRows(d.c, R.region.nodes.findIndex((n) => n.id === id));
  d.scene(null, 30000, () => { if (d.c.owCredits && d.c.owCredits.phase !== 'end') d.press('start'); });
  d.idle();
  const hof = d.c.run && d.c.run.hof;
  c.ok(Array.isArray(hof) && hof.length === 1, 'the Hall of Fame beat recorded the party once', J(hof));
  c.eq(hof && hof[0].mons.map((m) => [m.species, m.level]), [[150, 100], [249, 100], [STARTER, 100]], 'the record: the party, its levels');
  c.ok(d.fx.some((e) => e.type === 'fameRecord'), 'an effect says so');
  // the world map, a Center
  let cm = d.c;
  cm.ow = null; cm.scene = 'world'; cm.wmenu = null; cm.wmsg = null; cm.run.at = centre.id; cm.wsel = R.region.nodes.findIndex((n) => n.id === centre.id);
  cm = G.press(cm, 'a').model;
  const rows = G.C.menuRows(cm, cm.wsel), k = rows.findIndex((r) => r.id === 'hof');
  c.ok(k >= 0 && rows[k].label === 'Hall of Fame', centre.id + ': the PC\'s "Hall of Fame" row', J(rows.map((r) => r.id)));
  c.ok(!rowsAt(R.region.nodes.find((n) => !n.center).id).some((r) => r.id === 'hof'), 'a place without a Center: none');
  cm.wmenu.cursor = k; cm = G.press(cm, 'a').model;
  c.eq(cm.scene, 'hof', 'A opens the record');
  let v = G.C.view(cm).fame;
  c.eq([v.head, v.mon.species, v.mon.lv, v.i, v.n], ['Hall of Fame No. 1', 150, 'Lv 100', 0, 3], 'the record\'s ROM number, the first Pokemon, its level');
  png(G.render(cm), '01-record');
  cm = G.press(cm, 'right').model; v = G.C.view(cm).fame;
  c.eq(v.mon.species, 249, 'RIGHT: the next Pokemon');
  png(G.render(cm), '02-next');
  const tap = v.hits.find((h) => h.kind === 'mon' && h.i === 2);
  cm = G.C.pointer(cm, { kind: 'click', x: tap.x + 4, y: tap.y + 4 }).model;
  c.eq(G.C.view(cm).fame.mon.species, STARTER, 'a tap on an icon: that Pokemon');
  const rec = G.C.saveRecord(cm), rr = rec && rec.record.run;
  c.ok(!!rec && P.validRun(pack, rr, N), 'a save in the viewer is valid');
  c.ok(!P.validRun(pack, { ...rr, hof: [{ mons: [] }] }, N), 'a save with a broken record is not');
  cm = G.press(cm, 'b').model;
  c.eq([cm.scene, cm.wmenu && G.C.menuRows(cm, cm.wsel)[cm.wmenu.cursor].id], ['world', 'hof'], 'B: back on the row');
}
c.finish();
