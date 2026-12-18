// tools/pokemonTactics_landfit_test.mjs -- A PHONE HELD SIDEWAYS: the picture fills the height between the pad columns (pokemonTactics/js/landfit.js, 1.1.13).
// The owner (1.1.10 on an Android phone held sideways, fullscreen): "WHY THE FUCK IS IT NOT FULL SCREEN??? WE ALREADY DID THIS!!!"
//
//   node tools/pokemonTactics_landfit_test.mjs        (Node only, no browser: the layout model, and the page wired to it)
//
// What it holds, at common Android sideways sizes (css px at their density) and the owner's own screenshot (2244x1008 device px at 2.625 = 855x384 css),
// each in fullscreen (no header, no body padding) and in the normal layout (the 44 px header):
//   * the picture is BIGGER than the 1.1.10 layout gave (52 px columns, a 44 px band for the ROM line, the 6 % whole-scale snap), and in fullscreen it
//     takes >= 85 % of the screen's height on every 2:1-or-wider phone 800 css px or wider listed;
//   * it either fills the height, or the arms are already at their 44 px floor (no width is left to the columns that the picture could use);
//   * the arms are 44 .. 52 px; the picture is 3:2 on whole device pixels and never wider or taller than its room (nothing over the columns, P3);
//   * the ROM line is shown only where it clears the picture;
//   * the page uses it: boot.js fit() calls landFit for the touch pad held sideways and sizes the canvas from it; index.html's sideways columns, A / B
//     and ROM line read the arm from --larm; the hidden-ROM-line and fullscreen-padding rules are there.
// The browser half (every pad button's size, gaps and zones with the new arms) is tools/pokemonTactics_controls_test.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeCounter, tmod } from './pokemonTactics_lib.mjs';

const c = makeCounter('pokemonTactics landfit');
const { landFit, ARM_MIN, ARM_MAX, colWidth, SCREEN_W, SCREEN_H } = await tmod('landfit.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { fitScale } = await import(new URL('../pokemonarena/js/screenfit.js', import.meta.url).href);

// [name, css w, css h, dpr]
const SIZES = [
  ['owner 2244x1008 @2.625', 855, 384, 2.625],
  ['915x412 (S20 / S21 Ultra)', 915, 412, 3.5],
  ['851x393 (Pixel 5)', 851, 393, 2.75],
  ['800x360 (Galaxy S8/S9)', 800, 360, 4],
  ['844x390 (iPhone 12-14)', 844, 390, 3],
  ['932x430 (iPhone Pro Max)', 932, 430, 3],
  ['892x412 (Pixel 6/7)', 892, 412, 2.625],
  ['740x360 (Galaxy S8 Chrome bar)', 740, 360, 4],
];
const HEADER = 44 + 8, PAD_T = 6, PAD_B = 8, SIDE = 16, ROM_H = 29, ROM_B = 8;

// what 1.1.10 gave (screenfit.js fitPicture with 164 px columns, 12 px gaps, hint max(44, ROM line), 12 px slack, and the SNAP)
function old({ vw, vh, dpr, full }) {
  const header = full ? 0 : HEADER + 8;                                        // fitPicture: topH + 16
  const availW = vw - SIDE - (164 + 164 + 2 * 12 + 4) - 4;
  const availH = vh - header - 44 - 12;
  return fitScale({ availW, availH, dpr });
}

for (const [name, vw, vh, dpr] of SIZES) {
  for (const full of [true, false]) {
    const tag = name + (full ? ' fullscreen' : ' normal');
    const room = { vw, vh, dpr, header: full ? 0 : HEADER, padTop: full ? 0 : PAD_T, padBottom: full ? 0 : PAD_B, sideX: SIDE, romH: ROM_H, romBottom: ROM_B };
    const r = landFit(room), o = old({ vw, vh, dpr, full });
    c.ok(r.arm >= ARM_MIN && r.arm <= ARM_MAX && Number.isInteger(r.arm), tag + ': the arm is a whole 44 .. 52 px', r.arm);
    c.ok(Math.abs(r.cssW * SCREEN_H - r.cssH * SCREEN_W) < 1e-6, tag + ': the picture is 3:2', r.cssW + 'x' + r.cssH);
    c.ok(Math.abs(r.cssH * dpr - Math.round(r.cssH * dpr)) < 1e-6 && Math.abs(r.cssW * dpr - Math.round(r.cssW * dpr)) < 1e-6, tag + ': on whole device pixels', r.cssW * dpr + 'x' + r.cssH * dpr);
    c.ok(r.cssW <= r.availW + 1e-6 && r.cssH <= r.availH + 1e-6, tag + ': never larger than its room (nothing over the columns)', JSON.stringify({ w: r.cssW, aw: r.availW, h: r.cssH, ah: r.availH }));
    c.ok(r.availW === vw - SIDE - 2 * (colWidth(r.arm) + 12) - 2, tag + ': the room is the width between the columns', r.availW);
    c.ok(r.fills || r.arm === ARM_MIN, tag + ': fills the height, or the arms are at their 44 px floor', JSON.stringify(r));
    if (r.arm < ARM_MAX) c.ok(r.availW - 6 < r.availH * 1.5, tag + ': the largest arm that still fills (one more px of arm would not)', r.arm);
    c.ok(r.cssH > o.cssH + 5, tag + ': bigger than 1.1.10 (' + o.cssW.toFixed(0) + 'x' + o.cssH.toFixed(0) + ')', r.cssW.toFixed(1) + 'x' + r.cssH.toFixed(1));
    if (full && vw >= 800 && vw / vh >= 2) c.ok(r.cssH >= 0.85 * vh, tag + ': fullscreen takes >= 85 % of the height', (100 * r.cssH / vh).toFixed(1) + ' %');
    if (r.romLine) c.ok(room.padTop + room.header + r.cssH + 4 <= vh - ROM_B - ROM_H, tag + ': the ROM line clears the picture', r.cssH);
    console.log('  ' + tag.padEnd(46) + ' arm ' + r.arm + '  picture ' + r.cssW.toFixed(1) + 'x' + r.cssH.toFixed(1) + ' (' + (100 * r.cssH / vh).toFixed(0) + ' % of the height; 1.1.10: '
      + o.cssW.toFixed(0) + 'x' + o.cssH.toFixed(0) + ', ' + (100 * o.cssH / vh).toFixed(0) + ' %)' + (r.romLine ? '  ROM line under it' : '  ROM line hidden'));
  }
}
// the owner's screenshot: 1.1.10 drew the picture 457x305 css (the screenshot's 1197x797 device px); now >= 345 css tall in fullscreen
{
  const r = landFit({ vw: 855, vh: 384, dpr: 2.625, header: 0, padTop: 0, padBottom: 0, sideX: SIDE, romH: ROM_H, romBottom: ROM_B });
  const o = old({ vw: 855, vh: 384, dpr: 2.625, full: true });
  c.ok(Math.abs(o.cssH - 304.8) < 1, 'the model reproduces 1.1.10 on the owner\'s phone (picture 305 css tall)', o.cssH);
  c.ok(r.cssH >= 345, 'the owner\'s phone in fullscreen: the picture is >= 345 css tall', r.cssH);
}
// a narrow room: the 1:1 floor, never under the GBA's own size
{ const r = landFit({ vw: 480, vh: 300, dpr: 1 }); c.ok(r.cssW >= SCREEN_W && r.cssH >= SCREEN_H && r.arm === ARM_MIN, 'a narrow phone: the arms at 44, the picture never under 240x160', JSON.stringify(r)); }

// the page is wired to it
const boot = fs.readFileSync(path.join(root, 'pokemonTactics', 'js', 'boot.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'pokemonTactics', 'index.html'), 'utf8');
c.ok(/import \{ landFit \} from '\.\/landfit\.js'/.test(boot), 'boot.js imports landFit');
const fitBody = boot.slice(boot.indexOf('function fit()'), boot.indexOf("window.addEventListener('resize', fit)"));
c.ok(/body\.dataset\.layout === 'landscape'/.test(fitBody) && /landFit\(/.test(fitBody), 'fit() lays the picture out with landFit when the pad is held sideways');
c.ok(/canvas\.style\.height = lf\.cssH/.test(fitBody) && /setProperty\('--larm'/.test(fitBody) && /dataset\.romline/.test(fitBody), 'fit() sizes the canvas, the arm and the ROM line from it');
c.ok(/--arm: var\(--larm, 52px\)/.test(html), 'index.html: the sideways columns read the arm from --larm');
c.ok(/3 \* var\(--larm, 52px\)/.test(html) && !/3 \* 52px/.test(html), 'index.html: the ROM line sits between the columns at their real width');
c.ok(/#ab \.abrow \.pbtn \{ width: calc\(var\(--arm\) \+ 4px\)/.test(html), 'index.html: A / B follow the arm');
c.ok(/\[data-romline="off"\]:not\(\[data-padlayout="custom"\]\) #romStatus \{ visibility: hidden; \}/.test(html), 'index.html: the ROM line hides where it does not fit');
c.ok(/body\[data-pad="on"\]\[data-full="1"\]\[data-layout="landscape"\] \{ padding-top: env\(safe-area-inset-top, 0px\); padding-bottom: env\(safe-area-inset-bottom, 0px\); \}/.test(html), 'index.html: fullscreen sideways gives the picture the top and bottom edges');

c.finish();
