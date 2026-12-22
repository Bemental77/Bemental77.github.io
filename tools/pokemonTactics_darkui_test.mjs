// tools/pokemonTactics_darkui_test.mjs -- [darkui] OPTIONS > UI DARK on every screen (js/dark_ui.js): the UI's own pieces (the window ring and
// fill, the panels, the message box, the letters on them) are recoloured; the pictures drawn on or beside them (Pokemon sprites and icons, the maps)
// are not; UI LIGHT draws exactly as before.
//   node tools/pokemonTactics_darkui_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('dark ui');
const { darkColour } = await tmod('dark_ui.js');
const G = await buildStoryGame();
const C = G.C;
const px = (r, x, y) => [r[(y * 240 + x) * 4], r[(y * 240 + x) * 4 + 1], r[(y * 240 + x) * 4 + 2]];
const L = (p) => 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2];

// the colour rule
c.ok(L(darkColour(255, 255, 255)) < 70 && L(darkColour(24, 24, 24)) > 180, 'a white fill turns dark grey, dark letters light', J([darkColour(255, 255, 255), darkColour(24, 24, 24)]));
c.eq(darkColour(255, 0, 0), [255, 0, 0], 'a strong dark colour (red letters) is kept');
c.ok(L(darkColour(49, 189, 132)) < 80, 'a light colour (the teal panel) is darkened', J(darkColour(49, 189, 132)));

// the title: the menu window's fill is dark, the Pokemon sprite beside it untouched
{
  const m = C.init({ seed: 1 }), md = C.init({ seed: 1, dark: true });
  const a = G.render(m).rgba, b = G.render(md).rgba, g = C.view(m).title.menu;
  c.ok(L(px(a, g.x + g.w - 4, g.y + 2)) > 200 && L(px(b, g.x + g.w - 4, g.y + 2)) < 70, 'TITLE: the menu window\'s fill: white on LIGHT, dark on DARK', J([px(a, g.x + g.w - 4, g.y + 2), px(b, g.x + g.w - 4, g.y + 2)]));
  let same = true; for (let y = 70; y < 128 && same; y++) for (let x = 170; x < 228 && same; x++) if (px(a, x, y).join() !== px(b, x, y).join()) same = false;
  c.ok(same, 'TITLE: the Pokemon sprite (and the field behind it) is the same on DARK');
  const lit = (r) => { let n = 0; for (let y = g.y; y < g.y + g.pitch; y++) for (let x = g.x + 10; x < g.x + g.w - 4; x++) if (L(px(r, x, y)) > 180) n++; return n; };
  c.ok(lit(b) > 20 && lit(b) < lit(a), 'TITLE: the first row\'s letters are light on DARK', J([lit(a), lit(b)]));
  c.ok(G.render(m).rgba.every((v, i) => v === a[i]), 'LIGHT after DARK draws exactly as before (no mark is left over)');
}
// the overworld: the map is the same, a message box is dark
{
  const d = makeDriver(G); d.newGame(); d.idle();
  const a = d.render().rgba; d.c = { ...d.c, dark: true }; const b = d.render().rgba;
  c.ok(a.every((v, i) => v === b[i]), 'OVERWORLD: the map with no box is the same on DARK');
  d.c = { ...d.c, owNote: ['Hello.'] };
  const n = d.render().rgba;
  c.ok(L(px(n, 120, 140)) < 90, 'OVERWORLD: a message box is dark on DARK', J(px(n, 120, 140)));
  d.c = { ...d.c, dark: false }; c.ok(L(px(d.render().rgba, 120, 140)) > 180, 'and light on LIGHT', J(px(d.render().rgba, 120, 140)));
}
c.finish();
