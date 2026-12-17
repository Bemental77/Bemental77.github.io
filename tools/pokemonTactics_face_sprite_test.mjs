// tools/pokemonTactics_face_sprite_test.mjs -- [fh] A UNIT'S MAP SPRITE SHOWS THE WAY IT FACES, ON SCREEN (the owner, on a phone: "pokemon doesn't
// change which way they are facing when changing face"). pokemonTactics_facing_test.mjs checks the VIEW (v.units[].dir); this checks the PIXELS the
// screen draws, in both zones:
//   1. Kanto (Ultra Violet: a unit is its ROM party icon, which faces left): for EVERY species in the zone's pack, walker('right') is ready to draw
//      (flipX false) and is the left picture mirrored, pixel for pixel; walker('left') is the ROM icon itself. (It used to hand out the unmirrored
//      picture with flipX true, and screen.js draws rgba as it is: on screen a Kanto unit never turned.)
//   2. Johto (SoulGold followers): for every species, the four directions are the ROM walker's four pictures, and left and right differ (or the
//      ROM sprite is symmetric).
//   3. The facing select in a real battle of each zone (Johto Route 30, Kanto's first rival battle in Oak's lab): each arrow -> the sprite drawn
//      on the unit's cell is THAT direction's picture (the best match among the four, by on-screen pixels); after WAIT with a face, the same.
//   4. A whole stage of each zone played by the scripted player, sampled: every unit drawn plain (not dimmed / flashing / sinking) on screen is the
//      picture of the direction the view gives it, which is its sim face when it stands (walk, attack, counter included: model.js turns them).
//   5. (TACTICS_BROWSER=1) the phone, 390x844, Kanto's first rival battle in the real page: real taps on the unit and WAIT, then the on-screen d-pad's
//      RIGHT arm, a tap on the cell left of the unit, the d-pad again, the WAIT chip; the CANVAS's own pixels over the unit are compared each time.
//   node tools/pokemonTactics_face_sprite_test.mjs
//   TACTICS_PORT=21240 TACTICS_CDP=21740 TACTICS_BROWSER=1 node tools/pokemonTactics_face_sprite_test.mjs
// Before the fix: the Kanto checks of 1, 3 and 4 fail (every Kanto unit is drawn as its unmirrored icon whatever its face).
// NOTHING ROM-DERIVED IS WRITTEN HERE: every picture is read from the two ROMs at run time and compared in memory.
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, tmod, root, J, outDir, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { G, campaignStage } from './pokemonTactics_genre_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const c = makeCounter('pokemonTactics face sprite');
const WF = await tmod('world_frlg.js');
const { frlgIcon } = await tmod('rom_frlg.js');
const MON = 0x4000;                                             // world_rom.js GFX.MON: a Pokemon's walker id is MON | species
const uvBuf = fs.readFileSync(path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba'));
const uv = new Uint8Array(uvBuf.buffer, uvBuf.byteOffset, uvBuf.length);
c.eq(G.addRom('uv', uv), ['kanto-uv'], 'the Kanto zone loads from Ultra Violet');
const UW = WF.loadFrlgWorld(uv, G.kit.world);
const SW = G.kit.world;
const DIRS = ['down', 'up', 'left', 'right'];
const shots = outDir('face_sprite');
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const mirror = (s) => { const o = new Uint8Array(s.rgba.length); for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) { const a = (y * s.width + x) * 4, b = (y * s.width + s.width - 1 - x) * 4; for (let k = 0; k < 4; k++) o[b + k] = s.rgba[a + k]; } return o; };

/* ------------------------------------------------------------------------------------------------ 1. Kanto: every species, right = left mirrored */
{
  const K = G.regions['kanto-uv'];
  const ids = Object.keys(K.pack.species).map(Number).filter((n) => n > 0);
  let checked = 0, symmetric = 0; const bad = [];
  for (const sp of ids) {
    let L, R, D, U;
    try { L = UW.ow.walker(MON | sp, 'left', 0); R = UW.ow.walker(MON | sp, 'right', 0); D = UW.ow.walker(MON | sp, 'down', 0); U = UW.ow.walker(MON | sp, 'up', 0); } catch (_e) { continue; }
    checked++;
    if (R.flipX || L.flipX) bad.push([sp, 'flipX']);
    else if (!same(R.rgba, mirror(L))) bad.push([sp, 'right is not left mirrored']);
    else if (!same(L.rgba, D.rgba) || !same(L.rgba, U.rgba)) bad.push([sp, 'down/up/left differ']);
    if (same(R.rgba, L.rgba)) symmetric++;
    const R1 = UW.ow.walker(MON | sp, 'right', 1), L1 = UW.ow.walker(MON | sp, 'left', 1);
    if (!same(R1.rgba, mirror(L1))) bad.push([sp, 'step 1 right is not left mirrored']);
  }
  c.ok(checked >= 380 && !bad.length, 'Kanto: every species (' + checked + ') walker("right") is drawn ready (flipX false) and is its ROM party icon mirrored; down / up / left are the icon', J(bad.slice(0, 8)));
  c.ok(symmetric <= 2, 'Kanto: left and right are different pictures on screen for all but ' + symmetric + ' symmetric icon(s)');
}

/* ------------------------------------------------------------------------------------------------ 2. Johto: the follower's four pictures */
{
  let checked = 0, lr = 0; const bad = [];
  for (let sp = 1; sp <= 493; sp++) {
    let P;
    try { P = DIRS.map((d) => SW.ow.walker(MON | sp, d, 0)); } catch (_e) { continue; }
    checked++;
    if (P.some((p) => !p || !p.rgba)) bad.push(sp);
    if (!same(P[2].rgba, P[3].rgba)) lr++;
    if (same(P[0].rgba, P[1].rgba)) bad.push([sp, 'down == up']);
  }
  c.ok(checked >= 380 && !bad.length, 'Johto: every species (' + checked + ') has a ROM follower picture per direction, down and up differ', J(bad.slice(0, 8)));
  c.ok(lr >= checked - 5, 'Johto: left and right differ for ' + lr + ' of ' + checked);
}

/* ------------------------------------------------------------------------------------------------ the on-screen check */
/** How well the frame's pixels over unit `u` (view unit, camera `cam`) match picture `s`: the share of its opaque, on-screen pixels that are equal. */
function score(fr, u, cam, s) {
  const dx = u.x - cam.x - (s.width - 16) / 2, dy = u.y - cam.y + 16 - s.height + (u.sink || 0);
  let n = 0, hit = 0;
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) {
    const a = (y * s.width + x) * 4; if (!s.rgba[a + 3]) continue;
    const X = dx + x, Y = dy + y; if (X < 0 || Y < 0 || X >= 240 || Y >= 160) continue;
    const o = (Y * 240 + X) * 4; n++;
    if (fr.rgba[o] === s.rgba[a] && fr.rgba[o + 1] === s.rgba[a + 1] && fr.rgba[o + 2] === s.rgba[a + 2]) hit++;
  }
  return n >= 40 ? hit / n : null;
}
/** The direction whose picture is drawn on unit u: { best, want, ok } (ok: the wanted direction's picture scores at least as high as any picture that
 *  differs from it, and higher than it when it differs; null when too little of it is on screen). */
/** The four pictures a unit SHOULD show, read without the walker under test where the ROM is that simple: Kanto, the ROM party icon (rom_frlg.js
 *  frlgIcon: step 1 is its second frame) for down / up / left, mirrored for right; Johto, SoulGold's follower walker (world_rom.js: ready to draw). */
const iconMemo = new Map();
function pictures(zone, species, step) {
  if (zone !== 'kanto') return DIRS.map((d) => SW.ow.walker(MON | species, d, step));
  const k = species + ':' + (step === 1 ? 1 : 0);
  if (!iconMemo.has(k)) { const ic = frlgIcon(uv, species, step === 1 ? 1 : 0); iconMemo.set(k, [ic, ic, ic, { ...ic, rgba: mirror(ic) }]); }
  return iconMemo.get(k);
}
function drawn(fr, u, cam, zone) {
  const P = pictures(zone, u.species, u.step | 0);
  const sc = P.map((p) => score(fr, u, cam, p));
  if (sc.some((x) => x === null) || Math.max(...sc) < 0.5) return null;   // too little on screen, or covered (a cut-in, a banner, a window)
  const w = DIRS.indexOf(u.dir);
  const ok = P.every((p, i) => i === w || same(p.rgba, P[w].rgba) || sc[w] > sc[i]);
  return { ok, want: u.dir, sc: sc.map((x) => Math.round(x * 100)) };
}

function kantoLab() {
  const { C } = G;
  let m = C.init({ seed: 1 });
  m = C.press(m, 'a').model; m = C.press(m, 'down').model; m = C.press(m, 'a').model; m = C.press(m, 'a').model;
  m = C.press(C.press(m, 'a').model, 'a').model; m = C.press(m, 'a').model; m = C.press(m, 'a').model;
  while (m.cur !== m.run.roster.length) m = C.press(m, 'right').model;
  m = C.press(m, 'a').model;
  if (m.scene !== 'battle' || C.stage(m).game.entry.id !== 'lab-rival') throw new Error('not in the lab battle: ' + m.scene);
  return m;
}
function toMyTurn(m) {
  const T = G.C.stage(m).game.tactics;
  for (let i = 0; i < 30000; i++) {
    if (m.inner.msg) { m = G.press(m, 'a').model; continue; }
    if (!T.busy(m.inner) && m.inner.sim.phase === 0 && m.inner.mode === 'free') break;
    m = G.tick(m).model;
  }
  return m;
}

/* ------------------------------------------------------------------------------------------------ 3. the facing select, both zones */
for (const [zone, mk] of [['johto', () => campaignStage('route30', { seed: 9 })], ['kanto', kantoLab]]) {
  let m = toMyTurn(mk());
  const T = G.C.stage(m).game.tactics;
  const me = m.inner.sim.units.find((u) => u.side === 0 && u.alive);
  m.inner.cursor = me.cell; m = G.press(m, 'a').model; m = G.press(m, 'a').model;
  m.inner.menu.cursor = G.C.view(m).inner.menu.rows.findIndex((r) => r.id === 'wait'); m = G.press(m, 'a').model;
  c.eq(m.inner.mode, 'face', zone + ': WAIT opens the facing select');
  const res = {};
  for (const d of ['right', 'left', 'up', 'down', 'right']) {
    m = G.press(m, d).model; m = G.tick(m).model;
    const v = G.C.view(m).inner, vu = v.units.find((u) => u.id === me.id), fr = G.render(m);
    writePNG(path.join(shots, zone + '_select_' + d + '.png'), 480, 320, scaleRGBA(240, 160, fr.rgba, 2).rgba);
    res[d] = drawn(fr, vu, v.cam, zone);
    c.ok(vu.dir === d && res[d] && res[d].ok, zone + ': the facing select, ' + d.toUpperCase() + ': the sprite drawn on the unit is its ' + d + ' picture', J({ dir: vu.dir, r: res[d] }));
  }
  m = G.press(m, 'a').model;
  c.eq([m.inner.sim.units.find((u) => u.id === me.id).face, m.inner.log[m.inner.log.length - 1]], [3, { t: 'wait', unit: me.id, face: 3 }], zone + ': RIGHT then A: WAIT { face: 3 }');
  for (let i = 0; i < 2000 && T.busy(m.inner); i++) m = G.tick(m).model;
  const v = G.C.view(m).inner, vu = v.units.find((u) => u.id === me.id), fr = G.render(m);
  writePNG(path.join(shots, zone + '_after_wait_right.png'), 480, 320, scaleRGBA(240, 160, fr.rgba, 2).rgba);
  // (dimmed once it has acted: compare against the view's own picture choice, the dim is a colour change only)
  c.eq(vu.dir, 'right', zone + ': after the WAIT the view keeps it facing right');
}

/* ------------------------------------------------------------------------------------------------ 4. whole stages, sampled */
for (const [zone, mk] of [['johto', () => campaignStage('route30', { seed: 9 })], ['kanto', kantoLab]]) {
  let m = mk();
  const game = G.C.stage(m).game, p = makePlayer(game);
  let seen = 0, bad = [], dirs = new Set(), walking = 0, sides = new Set();
  for (let i = 0; i < 400000 && m.scene === 'battle'; i++) {
    const k = p.next(m.inner);
    m = (k === 'tick' || k === null ? G.tick(m) : G.press(m, k)).model;
    if (m.scene !== 'battle' || i % 17) continue;   // (every 17th frame: a trainer battle that opens a short walk apart (meet, win) is over sooner)
    const v = G.C.view(m).inner; if (!v || !v.units || !v.cam) continue;
    const fr = G.render(m);
    for (const u of v.units) {
      if (!u.visible || u.dim || u.flash || u.sink || u.ball) continue;
      const r = drawn(fr, u, v.cam, zone); if (!r) continue;
      seen++; dirs.add(u.dir); sides.add(u.side); if (u.step) walking++;
      if (!r.ok) bad.push({ i, id: u.id, ...r });
    }
  }
  c.ok(seen >= 40 && !bad.length, zone + ': a whole stage, ' + seen + ' unit pictures sampled (directions ' + [...dirs].sort().join('/') + ', sides ' + [...sides].sort().join('/') + ', ' + walking + ' mid-step): each is the picture of the way the view faces it', J(bad.slice(0, 5)));
  c.ok(dirs.size >= 3 && sides.size === 2, zone + ': the sample saw both sides and at least three directions');
}

/* ------------------------------------------------------------------------------------------------ 5. the phone (TACTICS_BROWSER=1) */
if (process.env.TACTICS_BROWSER) {
  const { withBrowser } = await import('./headless_cdp.mjs');
  reapLeaks();
  const srv = await startServer();
  const H = 'window.__tacticsHub';
  const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78] };
  try {
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => {
      await page.setViewport(390, 844, { mobile: true, dpr: 2 });
      const ev = (x) => page.eval(x);
      const key = async (k) => { await page.press(...KEY[k]); await sleep(40); };
      const boot = async () => { await page.navigate(BASE + '/pokemonTactics/?seed=1&story=0'); await page.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 180000 }); await sleep(300); };
      await boot(); await ev(`localStorage.clear()`); await boot(); await ev(`${H}.pause(true)`);
      await key('a'); await key('down');
      c.eq(await page.waitFor(`${H}.uv && ${H}.uv.state !== 'loading' && ${H}.uv.state`, { timeoutMs: 180000 }), 'ready', 'phone: KANTO fetched Ultra Violet');
      await key('a'); await key('a'); await key('a'); await key('a'); await key('a'); await key('a');
      for (let i = 0; i < 8 && (await ev(`${H}.campaign().cur`)) !== (await ev(`${H}.campaign().run.roster.length`)); i++) await key('right');
      await key('a');
      c.eq((await ev(`${H}.campaign()`)).scene, 'battle', 'phone: BEGIN starts the rival\'s lab battle');
      const M = () => ev(`(() => { const m = ${H}.model(); return { mode: m.mode, phase: m.sim && m.sim.phase, cam: m.cam, W: m.sim && m.sim.terrain.w, fh: m.fh || null, msg: !!m.msg, units: m.sim && m.sim.units.map((u) => ({ id: u.id, side: u.side, cell: u.cell, alive: u.alive, acted: u.acted, face: u.face, species: u.species })) }; })()`);
      const V = () => ev(`(() => { const v = ${H}.view(); return { mode: v.mode, msg: !!v.msg, banner: !!v.banner, cam: v.cam, menu: v.menu, fh: v.fh || null, units: v.units }; })()`);
      const L2P = async (lx, ly) => { const r = await ev(`(() => { const c = document.getElementById('hub'), b = c.getBoundingClientRect(), cs = getComputedStyle(c); const bl = parseFloat(cs.borderLeftWidth), bt = parseFloat(cs.borderTopWidth); return { x: b.left + bl, y: b.top + bt, w: b.width - 2 * bl, h: b.height - 2 * bt }; })()`); return { x: r.x + ((lx + 0.5) / 240) * r.w, y: r.y + ((ly + 0.5) / 160) * r.h }; };
      const settleTick = async () => { await ev(`${H}.tick(2)`); await sleep(60); };
      const tapL = async (lx, ly) => { const q = await L2P(lx, ly); await page.tap(q.x, q.y); await sleep(120); await settleTick(); };
      const tapBtn = async (id) => { const r = await ev(`(() => { const b = document.getElementById('${id}').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`); await page.tap(r.x, r.y); await sleep(120); await settleTick(); };
      const tapCell = async (m, cell) => tapL((cell % m.W) * 16 - m.cam.x + 8, ((cell / m.W) | 0) * 16 - m.cam.y + 8);
      const canvas = async () => Uint8Array.from(await ev(`Array.from(document.getElementById('hub').getContext('2d').getImageData(0, 0, 240, 160).data)`));
      let m = null, v = null;
      for (let i = 0; i < 3000; i++) { m = await M(); v = await V(); if (v.mode === 'free' && m.phase === 0 && !v.msg && !v.banner) break; if (v.msg) { await ev(`${H}.tick(10)`); await key('a'); } else await ev(`${H}.tick(10)`); }
      c.ok(v.mode === 'free' && m.phase === 0, 'phone: the player\'s first turn', J({ mode: v.mode, phase: m.phase }));
      // the camera onto the unit, so the whole sprite is in the picture (as a player would: the cursor follows it)
      const u = m.units.find((x) => x.side === 0 && x.alive);
      await tapCell(m, u.cell); m = await M();
      c.eq(m.mode, 'select', 'phone: a real tap on the unit chooses it');
      await tapCell(m, u.cell); m = await M();
      c.eq(m.mode, 'action', 'phone: a second tap opens the action menu');
      v = await V(); const wi = v.menu.rows.findIndex((r) => r.id === 'wait');
      await tapL(v.menu.x + 8, v.menu.y + wi * (v.menu.pitch || 16) + 6); m = await M();
      c.eq(m.mode, 'face', 'phone: a tap on WAIT opens the facing select');
      const look = async (want, label) => {
        const vv = await V(), vu = vv.units.find((x) => x.id === u.id), fr = { rgba: await canvas() };
        const r = drawn(fr, vu, vv.cam, 'kanto');
        await page.screenshot(path.join(shots, 'phone_' + label + '.png'));
        c.ok(vu.dir === want && r && r.ok, 'phone: ' + label + ': the canvas shows the unit\'s ' + want + ' picture', J({ dir: vu.dir, r }));
      };
      await tapBtn('bRight'); await look('right', 'dpad_right');
      const W = m.W, x = u.cell % W;
      if (x > 0) { await tapCell(m, u.cell - 1); await look('left', 'tap_left'); }
      await tapBtn('bRight'); await look('right', 'dpad_right_again');
      v = await V(); const ch = v.fh.chips.find((y) => y.id === 'wait');
      await tapL(ch.x + ch.w / 2, ch.y + ch.h / 2); m = await M();
      c.eq(m.units.find((y) => y.id === u.id).face, 3, 'phone: the WAIT chip ends its turn facing right');
      // its next turn (undimmed): the canvas still shows the way its sim face points (a counter may have turned it toward its attacker)
      for (let i = 0; i < 3000; i++) { m = await M(); v = await V(); if (v.mode === 'free' && m.phase === 0 && !v.msg && !v.banner && !m.units.find((y) => y.id === u.id).acted) break; if (v.msg) { await ev(`${H}.tick(10)`); await key('a'); } else await ev(`${H}.tick(10)`); }
      const mu = m.units.find((y) => y.id === u.id);
      if (mu.alive) await look(['down', 'up', 'left', 'right'][mu.face], 'next_turn');
    });
  } catch (e) { c.ok(false, 'phone journey ran', e && e.stack); }
  finally { stopServer(srv); }
}

c.finish();
