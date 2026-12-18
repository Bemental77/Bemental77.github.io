// tools/pokemonTactics_trade_test.mjs -- IN-GAME TRADES (RULES.md "In-game trades"). Checks, each against the live game:
//   trade.js: the ROM's trade table (15 trades; trade 1 offers FLUFF the Pawmi for a Cottonee; every species offered is one the pack has);
//   the overworld (Johto, SoulGold's own trade script of the trader at map 3.3): no answers "Aww"; YES opens the party screen (the roster by
//   name), B there is "Aww" too; the wrong Pokemon is turned down with the ROM's line; the asked-for one is traded (the roster slot holds the
//   trade's Pokemon at the same level with its ROM nickname, the dex marks it caught, the script's flag is set) and the trader then asks after
//   it; no special of the script is left unknown;
//   Kanto (Ultra Violet, the FireRed engine, when the ROM is here): its 9 trades (MS. NIDO the NIDORAN F for a NIDORAN M), the trader's own
//   script with its other vars, the same party screen and trade. Screens in out/trade.
//   node tools/pokemonTactics_trade_test.mjs
import path from 'node:path';
import { makeCounter, tmod, J, outDir, readRom } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, buildStoryGame, makeDriver, JOHTO, ZONE, UV_PATH } from './pokemonTactics_story_lib.mjs';
import fs from 'node:fs';
import { writePNG, scaleRGBA } from './arena_png.mjs';
import { decodeText } from '../pokemonarena/js/charset.js';

const c = makeCounter('pokemonTactics in-game trades');
const SHOTS = outDir('trade');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const TR = await tmod('trade.js');
const P = await tmod('progress.js');
const G = await buildJohtoGame({ withUv: false, parts: true });
const R = G.regions[JOHTO], M = R.storyMode, rom = readRom();
const T = TR.TRADE_ROM.emer;
const str = (a) => { let e = a; while (rom[e] !== 0xff && e - a < 20) e++; return decodeText(rom.subarray(a, e + 1)); };

/* ---- trade.js ---- */
const all = TR.trades(rom, T);
c.eq(all.length, 15, 'the ROM table holds 15 trades');
const t1 = TR.tradeAt(rom, T, 1);
c.eq([str(t1.nickAt), t1.species, t1.wants], ['Fluff', 1305, 546], 'trade 1: FLUFF (species 1305) for species 546');
c.eq(TR.tradeAt(rom, T, 15), null, 'no trade 15 (the 16th entry is not one)');
c.ok(all.every((t) => R.pack.species[t.species]), 'every species offered is in the pack (so the trade can be made)', J(all.map((t) => t.species)));
c.ok(all.every((t) => str(t.nickAt).length >= 1 && str(t.nickAt).length <= 10), 'every nickname is 1 to 10 letters', J(all.map((t) => str(t.nickAt))));

/* ---- the overworld ---- */
const d = makeDriver(G, 11, JOHTO, { enc: 'off' });
d.newGame(); d.tick(30);
if (!d.c.run) d.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: JOHTO };
d.c.run.roster = [P.newMember(R.pack, 1, 10)];
const S = () => M.state(d.c);
const AT = { g: 3, n: 3, x: 7, y: 5 };
const enter = () => {
  d.c.ow = M.town.enter(S(), { map: { group: AT.g, num: AT.n }, x: AT.x, y: AT.y + 1, dir: 'up' }, { area: null, fadeIn: false }); d.c.owMenu = null;
  for (let i = 0; i < 60 && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick();
};
/** talk to the trader: every line, each choice answered from `ans` ('yes' | 'no' | 'b' | a row number) */
function talk(ans = [], shot = '') { return talkWith(d, ans, shot); }
function talkWith(d, ans = [], shot = '') {
  const lines = [], lists = [];
  d.press('a');
  for (let k = 0; k < 200; k++) {
    d.tick(20);
    const v = d.view();
    if (v.ow && v.ow.msg && v.ow.msg.screen) { const ln = v.ow.msg.screen.lines.join(' ').trim(); if (ln && lines[lines.length - 1] !== ln) lines.push(ln); }
    if (v.ow && v.ow.choice) {
      if (v.ow.choice.kind === 'dyn') { lists.push(v.ow.choice.labels); if (shot) png(d.render(), shot); }
      const a = ans.length ? ans.shift() : 'yes';
      if (a === 'no' && v.ow.choice.kind === 'yesno') d.press('down');
      if (a === 'b') { d.press('b'); continue; }
      if (Number.isInteger(a)) for (let i = 0; i < a; i++) { d.press('down'); d.tick(2); }
      d.press('a'); continue;
    }
    if (!d.c.ow.vm || (d.c.ow.vm.done && !d.c.ow.vm.wait && !d.c.ow.msg)) break;
    d.press('a');
  }
  return { lines, lists };
}
const has = (r, s) => r.lines.some((l) => l.includes(s));

enter();
png(d.render(), 'trader');
const no = talk(['no']);
c.ok(has(no, 'Do you have a Cottonee?') && has(no, 'Want to trade it for my'), 'the trader asks for a Cottonee (the ROM line)', J(no.lines));
c.ok(has(no, 'You don\'t want to trade? Aww...'), 'NO: "You don\'t want to trade? Aww..."', J(no.lines));
c.eq(no.lists, [], '... and no party screen');
const back = talk(['yes', 'b']);
c.eq(back.lists.length, 1, 'YES: the party screen opens', J(back.lists));
c.ok(has(back, 'Aww...'), '... B there: "Aww..."', J(back.lines));
const wrong = talk(['yes', 0]);
c.ok(has(wrong, 'That doesn\'t look like a Cottonee.'), 'the wrong Pokemon: "That doesn\'t look like a Cottonee."', J(wrong.lines));
c.eq(d.c.run.roster.map((m) => m.species), [1], '... nothing traded');
const cot = P.newMember(R.pack, 546, 12); cot.nick = 'Puff';
d.c.run.roster.push(cot);
const ok = talk(['yes', 1], 'party');
c.eq(ok.lists[0], [ok.lists[0] && ok.lists[0][0], 'Puff'], 'the party screen lists the roster by name (a nickname where it has one)', J(ok.lists));
c.ok(has(ok, 'Yay! I got myself a Cottonee!'), 'the asked-for Pokemon: "Yay! I got myself a Cottonee!"', J(ok.lines));
const got = d.c.run.roster[1];
c.eq([got.species, got.level, got.nick], [1305, 12, 'Fluff'], '... the slot holds FLUFF the Pawmi at the same level (12)');
c.ok(d.c.run.dex && d.c.run.dex.caught.includes(1305), '... the dex marks it caught', J(d.c.run.dex));
c.ok(!!(S().flags && S().flags[0x2df]), '... the script\'s flag is set');
png(d.render(), 'traded');
const after = talk([]);
c.ok(has(after, 'how is my old Pawmi doing?'), 'talked to again: "Hi, how is my old Pawmi doing?"', J(after.lines));
c.eq(d.c.run.roster.length, 2, '... and no second trade');
c.ok(![0x115, 0x116, 0x117, 0x118].some((x) => (d.c.ow.unknown || []).includes(x)), 'every special of the trade script is known', J(d.c.ow.unknown));

/* ---- Kanto (Ultra Violet) ---- */
const GK = await buildStoryGame();
if (!GK) console.log('  (no Ultra Violet ROM: Kanto skipped)');
else {
  const uv = new Uint8Array(fs.readFileSync(UV_PATH)), RK = GK.regions[ZONE], MK = RK.storyMode, TK = TR.TRADE_ROM.frlg;
  const ustr = (a) => { let e = a; while (uv[e] !== 0xff && e - a < 20) e++; return decodeText(uv.subarray(a, e + 1)); };
  const allK = TR.trades(uv, TK);
  c.eq(allK.map((t) => ustr(t.nickAt)), ['MIMIEN', 'ZYNX', 'MS. NIDO', 'CH\'DING', 'NINA', 'MARC', 'ESPHERE', 'TANGENY', 'SEELOR'], 'Kanto: the ROM table\'s 9 trades');
  c.eq([allK[2].species, allK[2].wants, allK[3].held], [29, 32, 225], '... MS. NIDO (species 29) for species 32; CH\'DING holds item 225 (the STICK)');
  c.ok(allK.every((t) => RK.pack.species[t.species]), '... every species offered is in the pack', J(allK.map((t) => t.species)));
  const dk = makeDriver(GK, 11, ZONE, { enc: 'off' });
  dk.newGame(); dk.tick(30);
  if (!dk.c.run) dk.c.run = { starter: 1, roster: [], cleared: 0, at: '', bag: {}, region: ZONE };
  dk.c.run.roster = [P.newMember(RK.pack, 1, 10), P.newMember(RK.pack, 32, 9)];
  const SK = () => MK.state(dk.c);
  dk.c.ow = MK.town.enter(SK(), { map: { group: 1, num: 30 }, x: 5, y: 7, dir: 'up' }, { area: null, fadeIn: false }); dk.c.owMenu = null;
  for (let i = 0; i < 60 && dk.c.ow.fade && dk.c.ow.fade.level; i++) dk.tick();
  const tk = (ans, shot) => talkWith(dk, ans, shot);
  const kNo = tk(['no']);
  c.ok(kNo.lines.some((l) => /Do you have a NIDORAN/.test(l)), 'Kanto: the trader asks for the NIDORAN (its ROM line, the species buffered)', J(kNo.lines));
  c.ok(kNo.lines.some((l) => l.includes('That\'s too bad.')), '... NO: "That\'s too bad."', J(kNo.lines));
  const kB = tk(['yes', 'b']);
  c.ok(kB.lists.length === 1 && kB.lines.some((l) => l.includes('That\'s too bad.')), '... B on the party screen: "That\'s too bad."', J(kB));
  const kWrong = tk(['yes', 0]);
  c.ok(kWrong.lines.some((l) => l.includes('This is no NIDORAN')), '... the wrong Pokemon: "...This is no NIDORAN"', J(kWrong.lines));
  const kOk = tk(['yes', 1], 'kanto-party');
  c.ok(kOk.lines.some((l) => l.includes('Thanks, you\'re a pal!')), '... the NIDORAN M: "Thanks, you\'re a pal!"', J(kOk.lines));
  c.eq([dk.c.run.roster[1].species, dk.c.run.roster[1].level, dk.c.run.roster[1].nick], [29, 9, 'MS. NIDO'], '... the slot holds MS. NIDO at the same level (9)');
  const kAfter = tk([]);
  c.ok(kAfter.lines.some((l) => l.includes('How is my old')), '... talked to again: "How is my old ..."', J(kAfter.lines));
  c.ok(![0xfc, 0x9f, 0xff, 0xfd, 0xfe].some((x) => (dk.c.ow.unknown || []).includes(x)), '... every special of its script is known', J(dk.c.ow.unknown));
}
c.finish();
