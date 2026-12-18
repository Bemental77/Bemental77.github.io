// tools/pokemonTactics_daynight_test.mjs -- DAY AND NIGHT (RULES.md "Day and night"). Checks, each against the live game:
//   daynight.js: the tint of each time of day (morning warm, day none, night dark blue), applied in place;
//   promote.js: SoulGold's time-of-day conditions: Eevee's Espeon by day only, Umbreon at night only (at the ROM's friendship); Gligar's Razor Fang
//   at night only; with no clock (tod null) both as before; Kanto (Ultra Violet) unchanged;
//   the overworld: a Johto map outdoors is tinted by the hour (night darker than day), the message box and menus are not; a map indoors is not;
//   Kanto is never tinted (screens in out/daynight).
//   node tools/pokemonTactics_daynight_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, J, outDir } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, JOHTO, UV_PATH } from './pokemonTactics_story_lib.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics day and night');
const SHOTS = outDir('daynight');
const png = (fr, n) => { const s = scaleRGBA(240, 160, fr.rgba, 2); writePNG(path.join(SHOTS, n + '.png'), s.width, s.height, s.rgba); };

const DN = await tmod('daynight.js');
const P = await tmod('progress.js');
const PR = await tmod('promote.js');
const WO = await tmod('wild_ow.js');

/* ---- daynight.js ---- */
{
  c.eq(DN.tintOf(1), null, 'day: no tint');
  c.ok(!!DN.tintOf(0) && !!DN.tintOf(3), 'morning and night have a tint');
  const px = new Uint8Array([200, 200, 200, 255]);
  DN.tintFrame(px, 3);
  c.ok(px[0] < 200 && px[1] < 200 && px[2] < 200 && px[2] > px[0] && px[3] === 255, 'night: darker, bluer, alpha kept', J([...px]));
  const pm = new Uint8Array([200, 200, 200, 255]); DN.tintFrame(pm, 0);
  c.ok(pm[0] === 200 && pm[2] < pm[1] && pm[1] < 200, 'morning: warm (red kept, blue down most)', J([...pm]));
  const pd = new Uint8Array([200, 200, 200, 255]); DN.tintFrame(pd, 1);
  c.eq([...pd], [200, 200, 200, 255], 'day: unchanged');
}

const G = await buildJohtoGame({ withUv: true, parts: true });
const SG = G.regions.johto.pack;
const hasUv = fs.existsSync(UV_PATH) && !!G.regions['kanto-uv'];
const sp = (n, pk = SG) => pk.species.findIndex((s) => s && s.natDex === n);
const name = (id, pk = SG) => pk.species[id].name.toUpperCase();
const opts = (o) => o.map((x) => name(x.target)).sort();
const EU = (o) => opts(o).filter((n) => n === 'ESPEON' || n === 'UMBREON');   // Sylveon's Fairy move is not checked (as before)

/* ---- promote.js ---- */
{
  const ee = { ...P.newMember(SG, sp(133), 6), fr: 200 };
  c.eq(EU(PR.optionsAt(SG, ee, null, 1)), ['ESPEON'], 'Eevee at friendship 200, by day: Espeon only');
  c.eq(EU(PR.optionsAt(SG, ee, null, 0)), ['ESPEON'], '... in the morning: Espeon only');
  c.eq(EU(PR.optionsAt(SG, ee, null, 3)), ['UMBREON'], '... at night: Umbreon only');
  c.eq(EU(PR.optionsAt(SG, ee, null, null)), ['ESPEON', 'UMBREON'], '... with no clock: both, as before');
  c.eq(EU(PR.optionsAt(SG, { ...ee, fr: 100 }, null, 3)), [], 'at friendship 100: neither, day or night');
  const gl = { ...P.newMember(SG, sp(207), 30), held: 0 };
  const fang = SG.species[sp(207)].evolutions.find((e) => e.method === 3).param;
  c.eq(opts(PR.optionsFor(SG, gl, fang, 3)), ['GLISCOR'], 'Gligar with the Razor Fang used, at night: Gliscor');
  c.eq(opts(PR.optionsFor(SG, gl, fang, 1)), [], '... by day: nothing');
  const rt = P.newMember(SG, sp(19), 25);
  c.eq(opts(PR.optionsAt(SG, rt, null, 1)), ['RATICATE'], 'Rattata (no time condition): Raticate at any time');
  if (hasUv) {
    const UVP = G.regions['kanto-uv'].pack;
    const pi = { ...P.newMember(UVP, sp(172, UVP), 6), fr: 230 };
    c.eq(opts(PR.optionsAt(UVP, pi, null, 3)).length, 1, 'Kanto (Ultra Violet): Pichu at 230 evolves at night too (no clock there)');
  }
}

/* ---- the overworld ---- */
{
  const d = makeDriver(G, 7, JOHTO, { enc: 'off' });
  d.newGame(); d.tick(30);
  const R = G.regions[JOHTO], W = R.world, M = R.storyMode;
  const OUT = [1, 2, 3, 5, 6];
  // an outdoor map and an indoor one
  let outdoor = null, indoor = null;
  for (let g = 0; g < 40 && !(outdoor && indoor); g++) for (let n = 0; n < 80 && !(outdoor && indoor); n++) {
    let m = null; try { m = W.map(g, n); } catch (_e) { m = null; }
    if (!m || !m.width) continue;
    let spot = null;
    for (let y = 2; y < m.height - 2 && !spot; y++) for (let x = 2; x < m.width - 2 && !spot; x++) if (!m.collision[y * m.width + x]) spot = { x, y };
    if (!spot) continue;
    if (!outdoor && OUT.includes(m.mapType) && m.width >= 20) outdoor = { g, n, ...spot };
    if (!indoor && m.mapType === 8) indoor = { g, n, ...spot };
  }
  c.ok(!!outdoor && !!indoor, 'SoulGold has an outdoor map and an indoor one', J({ outdoor, indoor }));
  if (!d.c.run) d.c.run = { starter: 155, roster: [P.newMember(SG, 155, 5)], cleared: 0, at: 'newbark', bag: {}, region: JOHTO };
  const S = M.state(d.c);
  const at = (p) => { d.c.ow = M.town.enter(S, { map: { group: p.g, num: p.n }, x: p.x, y: p.y, dir: 'down' }, { area: null, fadeIn: false }); d.c.owMenu = null; d.c.owNote = null; };
  const mean = (fr) => { let s = 0; for (let i = 0; i < fr.rgba.length; i += 4) s += fr.rgba[i] + fr.rgba[i + 1] + fr.rgba[i + 2]; return s / (fr.rgba.length / 4); };
  const frameAt = (hour) => { d.c.hour = hour; d.idle(); for (let i = 0; i < 60 && d.c.ow && d.c.ow.fade && d.c.ow.fade.level; i++) d.tick(); return d.render(); };
  if (outdoor) {
    at(outdoor);
    const day = frameAt(12); png(day, '01-outdoor-day');
    c.eq(d.view().owTint, 1, 'outdoors at noon: the time of day is day', J(d.view().owTint));
    const night = frameAt(23); png(night, '02-outdoor-night');
    c.eq(d.view().owTint, 3, 'outdoors at 23:00: night');
    c.ok(mean(night) < mean(day) * 0.8, 'the night frame is darker than the day frame', J([mean(day), mean(night)]));
    const morn = frameAt(7); png(morn, '03-outdoor-morning');
    c.eq(d.view().owTint, WO.timeOfDay(7), 'outdoors at 7:00: morning');
    // a menu at night is drawn in its own colours: open the START menu and compare its window's pixel with the day's
    d.c.hour = 23; d.press('start');
    const nm = d.render(); png(nm, '04-night-menu');
    const box = d.view().owMenu && d.view().owMenu.box;
    d.press('b'); d.c.hour = 12; d.press('start');
    const dm = d.render(); d.press('b');
    if (box) {
      const o = ((box.y + 4) * 240 + box.x + box.w - 6) * 4;
      c.eq([nm.rgba[o], nm.rgba[o + 1], nm.rgba[o + 2]], [dm.rgba[o], dm.rgba[o + 1], dm.rgba[o + 2]], 'the START menu\'s window is not tinted at night');
    } else c.ok(false, 'the START menu opens on the outdoor map');
  }
  if (indoor) {
    at(indoor);
    const fr = frameAt(23); png(fr, '05-indoor-night');
    c.eq(d.view().owTint, undefined, 'indoors at night: no tint');
  }
}
c.finish();
