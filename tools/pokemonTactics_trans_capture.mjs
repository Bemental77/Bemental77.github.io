// tools/pokemonTactics_trans_capture.mjs -- TEST-ONLY. FRAME-BY-FRAME CAPTURE OF EVERY SCREEN CHANGE in a real play of the Kanto opening (title ->
// zone -> chapter card -> bedroom -> Pallet -> Oak -> the lab -> the starter -> the rival -> PREPARATIONS -> the battle -> its end -> chapter 2), drawn by
// the game's own presenter (boot.js draws present.js's output of G.render each frame), one frame per 59.7275 Hz tick, as the page would show it.
//
// It reports, per transition, the frames around it and what kind it was:
//   CUT    -- the picture changed to another screen in ONE frame with no fade / wipe between them (neither frame dark or white, most pixels changed)
//   BLIP   -- a frame that differs from both neighbours while the neighbours match (a box drawn for one frame, a frame of another screen)
//   BLACK  -- a run of 1-2 all-black frames between two lit frames (a blank frame, not a fade)
// and writes each transition as a PNG strip (TACTICS_SHOTS, else the scratch folder) to be LOOKED at.
//   node tools/pokemonTactics_trans_capture.mjs [--presenter=off]      -> prints a JSON summary; exit 0
import path from 'node:path';
import { tmod, outDir } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver, playOpening } from './pokemonTactics_story_lib.mjs';

export async function capture({ presenter = true, strips = true, label = 'trans' } = {}) {
  const G = await buildStoryGame();
  if (!G) return null;
  let P = null;
  try { P = presenter ? await tmod('present.js') : null; } catch (_e) { P = null; }
  const { writePNG, scaleRGBA } = await import('./arena_png.mjs');
  const shots = process.env.TACTICS_SHOTS || outDir(label);
  const d = makeDriver(G, 7);
  const pres = P ? P.createPresenter() : null;
  const frames = [];       // { k, scene, lum, rgba (kept only around events) }
  const keep = [];         // a ring of the last 40 frames
  const events = [];
  const W = 240, H = 160, N = W * H;
  const lumOf = (rgba) => { let s = 0; for (let i = 0; i < rgba.length; i += 16) s += rgba[i] * 3 + rgba[i + 1] * 6 + rgba[i + 2]; return s / (rgba.length / 16) / 10; };
  const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return n / N; };
  let pending = [];        // events waiting for frames after them
  /** a frame change that is ONE STEP of a fade / blend / wipe: every changed pixel moves the same way relative to one colour (toward or away from
   *  black, white or the battle intro's grey), or goes to black (a wipe's edge) */
  const isStep = (a, b) => {
    const T = [0, 255, 90]; let changed = 0; const tw = [0, 0, 0], aw = [0, 0, 0];
    for (let i = 0; i < a.length; i += 4 * 3) {
      if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2]) continue;
      changed++;
      for (let k = 0; k < 3; k++) {
        let toward = true, away = true;
        for (let ch = 0; ch < 3; ch++) { const da = Math.abs(a[i + ch] - T[k]), db = Math.abs(b[i + ch] - T[k]); if (db > da) toward = false; if (db < da) away = false; }
        if (toward) tw[k]++; if (away) aw[k]++;
      }
    }
    if (!changed) return true;
    return Math.max(...tw, ...aw) / changed > 0.97;
  };
  const present = (why) => {
    const raw = G.render(d.c);
    const out = pres ? pres.frame(raw, P.keyOf(d.c), () => G.C.battleInfo(d.c)) : raw;
    const rgba = Uint8Array.from(out.rgba);
    const camOf = () => { try { const c = d.c; if (c.inner && c.inner.cam) return JSON.stringify(c.inner.cam); const v = c.ow ? G.C.view(c).ow : null; return v && v.cam ? JSON.stringify(v.cam) : ''; } catch (_e) { return ''; } };
    const fr = { cam: camOf(), k: frames.length, why, scene: d.c.scene + (d.c.ow ? ':' + d.c.ow.map.group + '.' + d.c.ow.map.num : ''), lum: lumOf(rgba), rgba };
    frames.push(fr); keep.push(fr); if (keep.length > 40) keep.shift();
    fr.busy = !!(pres && pres.busy());
    if (frames.length >= 2) {
      const a = frames[frames.length - 2];
      fr.dPrev = diff(a.rgba, rgba);
      fr.step = isStep(a.rgba, rgba);
      const sceneChange = a.scene !== fr.scene;
      if (sceneChange || (fr.dPrev > 0.5 && !fr.step)) {
        const ev = { at: fr.k, from: a.scene, to: fr.scene, kind: fr.dPrev > 0.5 && !fr.step ? (sceneChange ? 'CUT' : 'JUMP') : 'soft', d: +fr.dPrev.toFixed(3), lumA: +a.lum.toFixed(1), lumB: +fr.lum.toFixed(1), busy: fr.busy };
        events.push(ev); pending.push({ ev, before: keep.slice(-12, -1).concat(), after: [fr], need: 12 });
      }
    }
    if (frames.length >= 3) {
      const a = frames[frames.length - 3], b = frames[frames.length - 2], c = fr;
      if (b.dPrev > 0.02 && diff(b.rgba, c.rgba) > 0.02 && diff(a.rgba, c.rgba) < 0.002 && !(b.step && c.step)) events.push({ at: b.k, kind: 'BLIP', scene: b.scene, d: +b.dPrev.toFixed(3), busy: b.busy });
      const lit = (f) => f.lum > 10;
      if (lit(a) && b.lum < 1 && lit(c)) events.push({ at: b.k, kind: 'BLACK', scene: b.scene, busy: b.busy });
    }
    // BOX: a window / box on screen for ONE frame only, with no press around it (a box drawn and gone before a person could read it): the 8x8
    // tiles that frame b has and neither a nor c has, when they are a box's worth (24+) but not a scroll (half the screen)
    if (frames.length >= 3) {
      const a = frames[frames.length - 3], b = frames[frames.length - 2], c = fr;
      if (a.cam === b.cam && b.cam === c.cam && b.why !== 'press' && c.why !== 'press' && a.rgba && !b.busy && !c.busy && !b.step && !c.step) {
        let n = 0, still = 0;
        for (let ty = 0; ty < 20; ty++) for (let tx = 0; tx < 30; tx++) {
          let ab = false, cb = false, ac = false;
          for (let y = ty * 8; y < ty * 8 + 8; y++) for (let x = tx * 8; x < tx * 8 + 8; x++) { const o = (y * W + x) * 4; if (a.rgba[o] !== b.rgba[o] || a.rgba[o + 1] !== b.rgba[o + 1] || a.rgba[o + 2] !== b.rgba[o + 2]) ab = true; if (c.rgba[o] !== b.rgba[o] || c.rgba[o + 1] !== b.rgba[o + 1] || c.rgba[o + 2] !== b.rgba[o + 2]) cb = true; if (c.rgba[o] !== a.rgba[o] || c.rgba[o + 1] !== a.rgba[o + 1] || c.rgba[o + 2] !== a.rgba[o + 2]) ac = true; }
          if (ab && cb) n++;
          if (!ac) still++;
        }
        if (n >= 24 && still >= 300) { const ev = { at: b.k, kind: 'BOX', from: a.scene, to: c.scene, tiles: n }; events.push(ev); pending.push({ ev, before: keep.slice(-6, -2).concat(), after: [b, c], need: 6 }); }
      }
    }
    for (const p of pending) if (p.after[p.after.length - 1] !== fr) p.after.push(fr);
    pending = pending.filter((p) => { if (p.after.length < p.need) return true; if (strips) dump(p); return false; });
    if (frames.length > 60) for (let i = frames.length - 61; i >= 0 && frames[i].rgba; i--) frames[i].rgba = null;
  };
  let nStrip = 0;
  function dump(p) {
    const seq = p.before.concat(p.after).filter((f) => f.rgba), cols = 8, rows = Math.ceil(seq.length / cols);
    const S = new Uint8Array(cols * W * rows * H * 4);
    seq.forEach((f, i) => { const ox = (i % cols) * W, oy = ((i / cols) | 0) * H; for (let y = 0; y < H; y++) S.set(f.rgba.subarray(y * W * 4, (y + 1) * W * 4), ((oy + y) * cols * W + ox) * 4); });
    const name = label + '_' + String(nStrip++).padStart(2, '0') + '_' + p.ev.kind + '_' + p.ev.from.replace(/[:.]/g, '-') + '__' + p.ev.to.replace(/[:.]/g, '-') + '.png';
    p.ev.png = path.join(shots, name);
    writePNG(p.ev.png, cols * W, rows * H, S);
  }
  const p0 = d.press, t0 = d.tick;
  // a press is taken only when the page would take it (present.js busy(): no input while a transition is on screen); the page's clock does not run
  // the game while the old screen is leaving (holding()): the driver waits those frames out first
  const settle = () => { while (pres && pres.busy()) { if (pres.holding()) { pres.step(); present('hold'); } else { t0(1, null); pres.step(); present('tick'); } } };
  d.press = (a) => { settle(); const r = p0(a); present('press'); return r; };
  d.tick = (n = 1, held = null) => { for (let i = 0; i < n; i++) { if (pres && pres.holding()) { pres.step(); present('hold'); continue; } t0(1, held); if (pres) pres.step(); present('tick'); } };
  present('start');
  const r = playOpening(d);
  // after the opening: a few seconds on chapter 2, then START -> the world map (if offered) to see the menus
  d.tick(60);
  for (const p of pending) if (strips) dump(p);
  return { ok: r.ok, log: r.log, frames: frames.length, events, presenter: !!pres, plans: pres ? pres.state().log : [] };
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/').replace(/^([A-Za-z]):/, '/$1:')}` || process.argv[1].endsWith('pokemonTactics_trans_capture.mjs')) {
  const presenter = !process.argv.includes('--presenter=off');
  const r = await capture({ presenter });
  if (!r) { console.log('SKIP: no Ultra Violet ROM'); process.exit(0); }
  const counts = {}; for (const e of r.events) counts[e.kind + (e.kind === 'soft' ? '' : '')] = (counts[e.kind] || 0) + 1;
  console.log(JSON.stringify({ ok: r.ok, frames: r.frames, presenter: r.presenter, counts, events: r.events }, null, 1));
}
