// tools/pokemonTactics_menuwalk_test.mjs -- THE START MENU WHILE WALKING (1.0.3; the owner: "the ability to use the menu while walking in story mode").
// The story overworld (town.js + story_mode.js through the game's own entry points, G.press / G.tick / G.pointer), every way the menu is asked for:
// standing still, on each frame of a step (its first, the middle, its last), with a direction held (walking and running), bumping a wall, during a
// ROM script's textbox and after it, on a step that ends in a coord event (Oak stops you in Pallet), on a step onto a warp and during the fade-in
// after it; the rows of a menu opened mid-walk (CHRONICLE, PARTY, SAVE, WORLD, TITLE: each one works and the screens it opens come back to it);
// the pointer on the menu. Each case prints one CASE line (menu yes / no) so a run on the old tree is the "before" table.
// The page part (TACTICS_BROWSER=1, headless + muted, the phone viewport): a REAL keyboard (an arrow held, P = START), the phone's MENU button with
// the d-pad held, a tap on a menu row.
//   node tools/pokemonTactics_menuwalk_test.mjs
//   TACTICS_PORT=55000 TACTICS_CDP=55500 TACTICS_BROWSER=1 node tools/pokemonTactics_menuwalk_test.mjs
// The ROM's own rule (pokefirered src/field_control_avatar.c): FieldGetPlayerInput registers START only on a frame the avatar stands on a tile
// centre (or is not moving); ProcessPlayerFieldInput runs the map's ON_FRAME scripts and the step's coord event / warp BEFORE the START menu. The
// site keeps a START pressed between tiles until the step ends (a press on the one centre frame is not reachable from a button); the ROM's order
// decides what happens then: a script, a warp or a fade that the step starts drops it.
import { makeCounter, startServer, stopServer, reapLeaks, BASE, CDP0, sleep, J, tmod } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, playOpening, ZONE } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('menu while walking');
const G = await buildStoryGame();
if (!G) { console.log('SKIP: no Ultra Violet ROM'); c.finish(); process.exit(0); }
const { WALK_FRAMES, RUN_FRAMES } = await tmod('town.js');
const W = G.regions[ZONE].world;
const DXY = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const IDLE = { b: false, start: false, select: false, dir: null };
const cases = [];
const CASE = (name, menu, note = '') => { cases.push({ name, menu }); console.log('CASE ' + name + ': menu=' + (menu ? 'yes' : 'no') + (note ? ' (' + note + ')' : '')); };

/* ---- the run's overworld: the opening played (Squirtle's ball), chapter 2's card read, standing in Oak's lab ---- */
const d = makeDriver(G, 7);
const op = playOpening(d, { ball: 6 });
d.card(); d.idle();
c.ok(op.ok && d.c.scene === 'ow' && !!d.c.run, 'the opening is played: the run is made, the lab overworld is idle', J(op.log));
const snap = structuredClone(d.c);
const fresh = () => { d.c = structuredClone(snap); d.fx = []; };
const menu = () => !!d.c.owMenu;
const P = () => d.c.ow.player;
const at = () => [P().x, P().y];
const map = () => d.c.ow.map.group + '.' + d.c.ow.map.num;
const ROWS = ['chronicle', 'party', 'bag', 'save', 'world', 'title', 'dex', 'card', 'howto'];   // (merge) + BAG ([ow-wild] / teachy), POKeDEX (dex), TRAINER CARD (card) and HOW TO PLAY (teachy: a run with no TEACHY TV)
const rowsNow = () => { const v = d.view().owMenu; return v ? v.rows.map((r) => r.id) : null; };
/** the straight run of free tiles from the player in `dir` */
const free = (dir) => { const [dx, dy] = DXY[dir]; let n = 0; for (let k = 1; k < 10; k++) { const p = d.path(P().x + dx * k, P().y + dy * k); if (p && p.length === k && p.every((s) => s === dir)) n = k; else break; } return n; };
const UP = free('up');
c.ok(UP >= 4, 'the lab has a straight walk north to test on', UP);

// 1. standing still
fresh(); d.press('start');
CASE('idle', menu());
c.ok(menu(), 'idle: START opens the menu');
c.eq(rowsNow(), ROWS, 'the story menu\'s rows (a run is made): CHRONICLE, PARTY, BAG, SAVE, WORLD, TITLE, POKeDEX, TRAINER CARD, HOW TO PLAY');

// 2-4. one step (a tapped direction), START on its first frame / halfway / its last frame: the step finishes, then the menu opens (no frame later)
for (const [name, k] of [['step-first-frame', 0], ['step-middle', WALK_FRAMES >> 1], ['step-last-frame', WALK_FRAMES - 1]]) {
  fresh(); const a0 = at(); d.press('up');
  c.ok(!!P().walk, name + ': UP starts a step');
  d.tick(k); d.press('start');
  const mid = menu();
  d.tick(WALK_FRAMES - k);
  CASE(name, menu(), 'at ' + at());
  c.ok(!mid, name + ': the menu does not open over a step under way (the step finishes first)');
  c.ok(menu() && !P().walk, name + ': the menu opens on the frame the step ends', J({ menu: menu(), walk: P().walk }));
  c.eq(at(), [a0[0], a0[1] - 1], name + ': the step is finished (one tile north), no more');
}

// 5. a direction held (walking): the menu opens at the end of the step under way; the held direction waits for it; closing it walks on
{
  fresh(); const held = { ...IDLE, dir: 'up' }, a0 = at();
  d.tick(WALK_FRAMES + 3, held);
  c.ok(!!P().walk, 'held UP: walking (the second step under way)');
  const y1 = P().y - 1;
  d.press('start'); d.tick(WALK_FRAMES * 3, held);
  CASE('held-direction-walk', menu(), 'at ' + at());
  c.ok(menu(), 'held UP: START opens the menu');
  c.eq(at(), [a0[0], y1], 'held UP: the player stops at the end of the step under way (the held direction does not take another)');
  d.tick(30, held);
  c.eq(at(), [a0[0], y1], 'held UP: no step while the menu is open');
  d.press('b'); d.tick(WALK_FRAMES + 1, held);
  c.ok(!menu() && P().y < y1, 'held UP: B closes the menu and the held direction walks on', J(at()));
}
// 6. a direction held with B (running)
{
  fresh(); const held = { ...IDLE, dir: 'up', b: true }, a0 = at();
  d.tick(RUN_FRAMES + 2, held);
  c.ok(!!P().walk && P().walk.frames === RUN_FRAMES, 'held UP + B: running');
  const y1 = P().y - 1;
  d.press('start'); d.tick(RUN_FRAMES * 3, held);
  CASE('held-direction-run', menu(), 'at ' + at());
  c.ok(menu(), 'held UP + B: START opens the menu');
  c.eq(at(), [a0[0], y1], 'held UP + B: stopped at the end of the running step');
}
// 7. a direction held into a wall (the bump: no step under way)
{
  fresh(); const dir = ['right', 'left', 'down', 'up'].find((k) => free(k) === 0) || 'right';
  let n = free(dir); const held = { ...IDLE, dir };
  d.tick((n + 1) * WALK_FRAMES + 8, held);
  c.ok(!P().walk, 'held ' + dir + ' into the wall: no step under way', J(P().walk));
  d.press('start');
  CASE('held-direction-wall', menu());
  c.ok(menu(), 'held ' + dir + ' into the wall: START opens the menu at once');
  n = 0;
}

// 8. a ROM script's textbox (a person in the lab): START is the scene skip there (site rule, story_skip_test) -- never the menu, nothing kept for later
{
  fresh();
  let talked = null;
  for (const o of d.c.ow.objs.filter((q) => q.vis && !q.hidden)) {
    for (const [dir, [dx, dy]] of [['up', [0, 1]], ['down', [0, -1]], ['left', [1, 0]], ['right', [-1, 0]]]) {
      if (!d.path(o.x + dx, o.y + dy)) continue;
      d.c = structuredClone(snap);
      if (d.go(o.x + dx, o.y + dy) !== 'there') continue;
      d.face(dir); d.press('a');
      for (let i = 0; i < 40 && d.running() && !(d.view().ow.msg); i++) d.tick();
      if (d.running() && d.view().ow.msg) { talked = o.id; break; }
    }
    if (talked !== null) break;
  }
  c.ok(talked !== null, 'a person in the lab talks (a ROM textbox is open)', talked);
  if (talked !== null) {
    d.press('start');
    CASE('script-textbox', menu(), 'object ' + talked);
    c.ok(!menu(), 'textbox: START does not open the menu');
    const r = d.scene();
    c.ok(r === 'idle' && !menu(), 'after the script: no menu was kept for later', r);
    d.press('start');
    CASE('after-script', menu());
    c.ok(menu(), 'after the script: START opens the menu');
  }
}

// 9. a step onto the lab's exit mat (a warp), START pressed on it: dropped (the warp comes first); during the fade-in after it: dropped; then it works
{
  fresh(); const m0 = map();
  const wp = W.map(d.c.ow.map.group, d.c.ow.map.num).events.warps.find((w) => d.path(w.x, w.y - 1));
  c.ok(!!wp, 'the lab has an exit mat to walk onto');
  if (wp) {
    c.eq(d.go(wp.x, wp.y - 1), 'there', 'walked to the tile above the mat');
    d.press('down'); d.tick(3); d.press('start');
    let seen = false;
    for (let i = 0; i < 200 && (map() === m0 || d.c.ow.fade.level !== d.c.ow.fade.target || d.c.ow.pending || P().walk); i++) { d.tick(); seen = seen || menu(); }
    CASE('step-onto-warp', seen || menu(), 'now ' + map());
    c.ok(map() !== m0, 'the mat warped (Pallet)', map());
    c.ok(!seen && !menu(), 'step onto a warp: the START pressed on it is dropped (no menu during or after the warp)');
  }
  // the fade-in after a warp: step back in through the door
  fresh(); d.go(wp.x, wp.y - 1); d.press('down'); for (let i = 0; i < 200 && (map() === m0 || d.c.ow.fade.level !== d.c.ow.fade.target); i++) d.tick();
  d.idle(); const m1 = map(); d.press('up');
  let fading = false;
  for (let i = 0; i < 200 && map() === m1; i++) d.tick();
  if (d.c.ow.fade.level !== d.c.ow.fade.target) { fading = true; d.press('start'); }
  let seen = menu();
  for (let i = 0; i < 100 && d.c.ow.fade.level !== d.c.ow.fade.target; i++) { d.tick(); seen = seen || menu(); }
  d.tick(2); seen = seen || menu();
  c.ok(fading, 'back through the door: the new map is fading in', J(d.c.ow.fade));
  CASE('fade-in-after-warp', seen);
  c.ok(!seen, 'during the fade-in: START is dropped (the field is locked; nothing kept)');
  d.press('start');
  CASE('after-warp-settled', menu());
  c.ok(menu(), 'after the warp has settled: START opens the menu');
}

// 10. a step that ends in a coord event (a new game: Pallet, Oak stops you): the script comes first, the START is dropped, no menu after it
{
  const e = makeDriver(G, 7);
  e.newGame();
  e.go(10, 2); e.idle(); e.go(8, 5); e.face('up'); e.press('a'); e.scene(); e.go(4, 8); e.step('down');
  const o = e.c.ow, m = W.map(o.map.group, o.map.num), S = e.S();
  const live = (m.events.coords || []).filter((k) => k.script > 0 && (k.trigger === 0 || (S.vars[k.trigger] | 0) === (k.index & 0xffff)));
  let hit = null;
  for (const k of live) {
    for (const [dir, [dx, dy]] of Object.entries(DXY)) {
      const sx = k.x - dx, sy = k.y - dy;
      if (live.some((q) => q.x === sx && q.y === sy)) continue;
      const p = e.path(sx, sy); if (!p) continue;
      const pre = structuredClone(e.c);
      if (e.go(sx, sy) === 'there') { hit = { k, dir }; break; }
      e.c = pre;
    }
    if (hit) break;
  }
  c.ok(!!hit, 'Pallet: a live coord event (Oak) can be stepped onto', J(live.map((k) => [k.x, k.y])));
  if (hit) {
    e.press(hit.dir); e.tick(4); e.press('start');
    let seen = false;
    for (let i = 0; i < 40 && !e.running(); i++) { e.tick(); seen = seen || !!e.c.owMenu; }
    c.ok(e.running(), 'the step ended on the coord event: its ROM script runs');
    const r = e.scene(null, 30000, () => { seen = seen || !!e.c.owMenu; });
    CASE('step-into-coord-event', seen || !!e.c.owMenu, 'scene ' + r);
    c.ok(!seen && !e.c.owMenu, 'a step that starts a ROM script: the START pressed on it is dropped (no menu during or after the scene)');
  }
}

// 11. THE ROWS of a menu opened mid-walk
const openMid = () => { fresh(); d.press('up'); d.press('start'); d.tick(WALK_FRAMES); return menu(); };
const pick = (id) => { const k = ROWS.indexOf(id); while (d.c.owMenu && d.c.owMenu.cur !== k) d.press('down'); d.press('a'); };
{
  c.ok(openMid(), 'rows: the menu is open (asked for mid-step)');
  pick('chronicle');
  CASE('row-chronicle', d.c.scene === 'chron');
  c.eq(d.c.scene, 'chron', 'CHRONICLE opens the Chronicle');
  d.press('b');
  c.ok(d.c.scene === 'ow' && menu() && d.c.owMenu.cur === 0, 'CHRONICLE -> B: back on the START menu, on CHRONICLE', J({ s: d.c.scene, m: d.c.owMenu }));
  pick('party');
  CASE('row-party', d.c.scene === 'party');
  c.eq(d.c.scene, 'party', 'PARTY opens the party');
  d.press('a'); c.ok(d.c.scene === 'party' && !!d.c.party.menu, '[party] PARTY -> A: the member\'s menu'); d.press('a'); c.eq(d.c.scene, 'member', 'PARTY -> A, SUMMARY: the member\'s card'); d.press('b'); c.eq(d.c.scene, 'party', 'the card -> B: the party');
  d.press('b');
  c.ok(d.c.scene === 'ow' && menu() && d.c.owMenu.cur === 1, 'PARTY -> B: back on the START menu, on PARTY (the ROM\'s START menu comes back after its POKeMON screen)', J({ s: d.c.scene, m: d.c.owMenu }));
  d.press('b'); c.ok(!menu() && d.c.scene === 'ow', 'B closes the menu');
  // a screen this menu does not open (the world map's BAG / BOX / TRAINER rows share toWorld's row argument): back on the field, no menu
  for (const r of ['box', 'trainer']) { fresh(); d.M.openMenu(d.c, r); c.ok(!menu(), 'back from ' + r + ' (not a story menu row): the field, no menu'); }
  fresh(); d.M.openMenu(d.c, 'bag'); c.ok(menu() && d.c.owMenu.cur === 2, '(merge) back from BAG (a story menu row since [ow-wild]): the menu, on it', J(d.c.owMenu));
  fresh(); d.M.openMenu(d.c, 'save'); c.ok(menu() && d.c.owMenu.cur === 3, 'back on a story menu row (SAVE): the menu, on it', J(d.c.owMenu));
}
{
  openMid(); pick('save');
  const said = d.view().owNote;
  CASE('row-save', d.fx.some((e) => e.type === 'save'));
  c.ok(d.fx.some((e) => e.type === 'save'), 'SAVE asks the page to write the save');
  c.ok(!!said, 'SAVE: the note shows', J(said));
  const bad = G.C.saveResult(d.c, false);
  c.ok(J(bad.owNote) !== J(d.c.owNote) && !J(bad.owNote).includes('"' + said + '"'), 'SAVE when the write failed: the note does not claim SAVED', J(bad.owNote));
  d.press('start'); c.ok(!d.c.owNote && !menu(), 'the note: START closes it');
}
{
  openMid(); const a0 = at(), m0 = d.c.ow.map;
  pick('world');
  CASE('row-world', d.c.scene === 'world');
  c.eq(d.c.scene, 'world', 'WORLD: the world map');
  c.eq([d.S().at.x, d.S().at.y, d.S().at.map.group, d.S().at.map.num], [a0[0], a0[1], m0.group, m0.num], 'WORLD keeps where the player stood (the step finished)');
}
{
  openMid(); pick('title');
  CASE('row-title', d.c.scene === 'title');
  c.eq(d.c.scene, 'title', 'TITLE: the title screen');
}

// 12. THE POINTER on the menu (a hover moves the cursor, a tap picks the row, a tap off the menu closes it, a tap reads on past the note)
{
  const ptr = (ev) => { const r = G.pointer(d.c, ev); d.c = r.model; for (const e of r.effects) d.fx.push(e); };
  fresh(); const m0 = J(d.c);
  ptr({ kind: 'click', x: 120, y: 80 });
  c.ok(J(d.c) === m0, 'a tap on the walking field does nothing (no menu opens from the picture: MENU / START does that)');
  openMid();
  const box = (d.view().owMenu && d.view().owMenu.box) || { x: 156, y: 8, w: 80, pitch: 16 };
  const rowAt = (i) => ({ x: box.x + 20, y: box.y + i * box.pitch + 8 });
  ptr({ kind: 'move', ...rowAt(2) });
  CASE('pointer-hover-row', menu() && d.c.owMenu.cur === 2);
  c.ok(menu() && d.c.owMenu.cur === 2, 'pointer: a hover on SAVE moves the cursor there', J(d.c.owMenu));
  ptr({ kind: 'click', ...rowAt(1) });
  CASE('pointer-tap-row', d.c.scene === 'party');
  c.eq(d.c.scene, 'party', 'pointer: a tap on PARTY opens the party');
  d.press('b');
  ptr({ kind: 'click', x: 20, y: 140 });
  CASE('pointer-tap-off', menu() === false && d.c.scene === 'ow');
  c.ok(!menu() && d.c.scene === 'ow', 'pointer: a tap off the menu closes it');
  d.press('start'); ptr({ kind: 'click', ...rowAt(ROWS.indexOf('save')) });   // (merge) SAVE is row 3 since BAG
  c.ok(!!d.c.owNote, 'pointer: a tap on SAVE saves (the note)');
  ptr({ kind: 'click', x: 120, y: 140 });
  CASE('pointer-tap-note', !d.c.owNote);
  c.ok(!d.c.owNote, 'pointer: a tap reads on past the note');
}
// the picture: the menu opened mid-walk draws (the window, the rows, the cursor)
{
  openMid(); const a = G.render(d.c).rgba; d.press('b'); const b = G.render(d.c).rgba;
  let diff = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) diff++;
  c.ok(diff > 2000, 'the open menu is drawn over the field (pixels that differ from the field alone)', diff);
}

/* ---------------------------------------------------------------- the page (headless, muted; the phone viewport) */
if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (p) => {
      await p.setViewport(390, 844, { mobile: true, dpr: 2 });
      const H = 'window.__tacticsHub', ev = (s) => p.eval(s);
      await p.navigate(BASE + '/pokemonTactics/?seed=7');
      c.eq(await p.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }), 'ready', 'browser: the page boots');
      await ev(`localStorage.clear()`);
      const goRow = async (id) => { for (let i = 0; i < 8; i++) { const v = await ev(`${H}.cview().title.menu`); if (v.rows[v.cursor].id === id) break; await ev(`${H}.press('down')`); } };
      await goRow('new'); for (let i = 0; i < 40 && (await ev(`${H}.campaign().scene`)) !== 'ow'; i++)   /* (merge) the story's chapter card holds CARD_MIN frames: more presses */ { await ev(`${H}.press('a')`); await sleep(150); }
      c.eq(await ev(`${H}.campaign().scene`), 'ow', 'browser: NEW GAME -> the story overworld (the bedroom)');
      await ev(`${H}.pause(true)`);
      for (let i = 0; i < 200 && (await ev(`(() => { const o = ${H}.campaign().ow; return o.fade.level !== o.fade.target || !!o.player.walk; })()`)); i++) await ev(`${H}.tick(1)`);
      const st = () => ev(`(() => { const c = ${H}.campaign(), o = c.ow; return { scene: c.scene, menu: !!c.owMenu, walk: !!(o && o.player.walk), x: o && o.player.x, y: o && o.player.y }; })()`);
      const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39] };
      const down = (k) => p.key('keyDown', k[0], k[1], { windowsVirtualKeyCode: k[2] }), up = (k) => p.key('keyUp', k[0], k[1], { windowsVirtualKeyCode: k[2] });
      // a direction the bedroom lets the player walk (held on the REAL keyboard: the input layer's isDown is what the page's clock reads)
      let dir = null;
      for (const k of ['left', 'right', 'down', 'up']) {
        const s0 = await st(); await down(KEY[k]); await sleep(30); await ev(`${H}.tick(3)`);
        const s1 = await st();
        if (s1.walk) { dir = k; break; }
        await up(KEY[k]); await sleep(30); await ev(`${H}.tick(${WALK_FRAMES * 2})`);
        void s0;
      }
      c.ok(!!dir, 'browser: an arrow key held walks the player', dir);
      if (dir) {
        // KEYBOARD: the arrow still held, P (START) pressed mid-step
        await ev(`${H}.tick(${WALK_FRAMES + 2})`);
        const s1 = await st();
        await p.press('p', 'KeyP', 80); await sleep(30);
        const s2 = await st();
        await ev(`${H}.tick(${WALK_FRAMES})`);
        const s3 = await st();
        await ev(`${H}.tick(30)`);
        const s4 = await st();
        const [dx, dy] = DXY[dir];
        CASE('page-keyboard-P-arrow-held', s3.menu, J({ s1, s2, s3 }));
        c.ok(s1.walk && s2.walk && !s2.menu, 'browser keyboard: P pressed mid-step (the arrow held): the step goes on', J({ s1, s2 }));
        c.ok(s3.menu && !s3.walk, 'browser keyboard: the menu opens when the step ends', J(s3));
        c.eq([s3.x, s3.y], [s1.x + dx, s1.y + dy], 'browser keyboard: the player stopped at the end of the step P was pressed in');
        c.eq([s4.x, s4.y, s4.menu], [s3.x, s3.y, true], 'browser keyboard: the held arrow takes no step while the menu is open');
        await p.press('n', 'KeyN', 80); await sleep(30);
        c.ok(!(await st()).menu, 'browser keyboard: N (B) closes the menu');
        await up(KEY[dir]); await sleep(30); await ev(`${H}.tick(${WALK_FRAMES * 2})`);
        // THE PHONE: a tap shows the touch pad; the d-pad held (the input layer's press, what the d-pad's arms call), the MENU button TAPPED for real
        const cr = await ev(`(() => { const b = document.querySelector('canvas').getBoundingClientRect(); return { x: b.x + 4, y: b.y + b.height - 6 }; })()`);
        await p.tap(cr.x, cr.y); await sleep(700);
        const back = (k) => ({ up: 'down', down: 'up', left: 'right', right: 'left' }[k]);
        const mb = await ev(`(() => { const b = document.getElementById('bStart').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, pad: document.body.dataset.pad }; })()`);
        c.ok(mb.w > 20 && mb.h > 20 && mb.pad === 'on', 'browser phone: the MENU button is on screen with the touch pad', J(mb));
        let pd = null;
        for (const k of [back(dir), dir, 'up', 'down', 'left', 'right']) {
          await ev(`${H}.input.press('${k}')`); await ev(`${H}.tick(3)`);
          if ((await st()).walk) { pd = k; break; }
          await ev(`${H}.input.release('${k}')`); await ev(`${H}.tick(${WALK_FRAMES * 2})`);
        }
        c.ok(!!pd, 'browser phone: the d-pad held walks the player', pd);
        if (pd) {
          await ev(`${H}.tick(4)`);
          const t1 = await st();
          await p.tap(mb.x, mb.y); await sleep(40);
          const t2 = await st();
          await ev(`${H}.tick(${WALK_FRAMES})`);
          const t3 = await st();
          await ev(`${H}.input.release('${pd}')`);
          CASE('page-phone-MENU-dpad-held', t3.menu, J({ t1, t2, t3 }));
          c.ok(t1.walk && !t2.menu, 'browser phone: MENU tapped mid-step (the d-pad held): the step goes on', J({ t1, t2 }));
          c.ok(t3.menu && !t3.walk, 'browser phone: the menu opens when the step ends', J(t3));
          // a TAP on a menu row (the picture's pointer): TITLE is the bedroom's last row -- tap the first (CHRONICLE)
          const v = await ev(`${H}.cview()`);
          const bx = (v.owMenu && v.owMenu.box) || { x: 156, y: 8, w: 80, pitch: 16 };
          const rr = await ev(`(() => { const b = document.querySelector('canvas').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
          await p.tap(rr.x + (bx.x + 24) * rr.w / 240, rr.y + (bx.y + 8) * rr.h / 160); await sleep(80);
          const sc = (await st()).scene;
          CASE('page-tap-menu-row', sc === 'chron', sc);
          c.eq(sc, 'chron', 'browser pointer: a tap on CHRONICLE opens the Chronicle');
        }
      }
    });
  } catch (e) {
    c.ok(false, 'the browser part ran to the end', String((e && e.stack) || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
console.log('CASES: ' + cases.filter((k) => k.menu).length + ' of ' + cases.length + ' open (or work)');
c.finish();
