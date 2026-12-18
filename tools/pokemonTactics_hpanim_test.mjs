// tools/pokemonTactics_hpanim_test.mjs -- THE HP IN THE ATTACK CUT-IN (owner, 2026-12-16: "the hp in the attack animations is always wrong" /
// "and doesnt move"). The ROM move animation's cut-in (anim.js) shows the two healthboxes; they must show what the ROM battle scene shows:
//   - each box opens on the HP the unit had BEFORE this strike (the HP on screen: model.js m.shown), not the sim's HP after the whole command
//     (which already holds every later hit, the counter, the recoil and the faint);
//   - after the move animation the defender's bar DRAINS to its new value at the ROM's rate (battle_ui.js hpBarStep = MoveBattleBar /
//     CalcNewBarValue), frame for frame, inside the cut-in; the player's box prints the HP counting down; a faint drains to 0;
//   - the same for every hit of a multi-strike move, a counter, a drain move's heal and a recoil (the attacker's own bar moves);
//   - while a box drains its pixels and colour come from the ROM bar value (barCurr / barTarget), as the Arena's scene draws it.
//
//   node tools/pokemonTactics_hpanim_test.mjs                 Node (the real model, the real ROM animator, the real battle UI)
//   TACTICS_BROWSER=1 TACTICS_PORT=17200 TACTICS_CDP=18200 node tools/pokemonTactics_hpanim_test.mjs    + the page in a muted headless Chrome
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, root, J, startServer, stopServer, reapLeaks, BASE, CDP0, outDir } from './pokemonTactics_lib.mjs';
import { quick } from './pokemonTactics_genre_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
const { writePNG, scaleRGBA } = await import('./arena_png.mjs');

const c = makeCounter('pokemonTactics hp in the cut-in');
const rom = readRom();
const AN = await tmod('anim.js');
const BU = await import(new URL('file:///' + path.join(root, 'pokemonarena', 'js', 'battle_ui.js').replace(/\\/g, '/')).href);
const MA = await import(new URL('file:///' + path.join(root, 'pokemonarena', 'js', 'move_anim.js').replace(/\\/g, '/')).href);
const coverage = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'js', 'anim_coverage.json'), 'utf8'));
const animator = await MA.createMoveAnimator({ rom, coverage });
const T = quick.tactics;
const shots = outDir('hpanim');
const png = (rgba, n) => writePNG(path.join(shots, n + '.png'), 480, 320, scaleRGBA(240, 160, rgba, 2).rgba);

const holds = (TA) => (typeof TA.holds === 'function' ? TA.holds() : TA.active());
const clone = (x) => JSON.parse(JSON.stringify(x));

/** Play a quick battle with ANIM ON; `mutate(m)` may change the player's moves once the stage is up. Every cut-in is recorded frame by frame:
 *  the unit ids, the HP the stage showed when it opened, the drains its exchange queued, and per frame the HP of both boxes as rendered. */
function playCuts(seed, { mutate = null, maxCuts = 40, speed = null } = {}) {
  let last = null;
  const ui = { ...quick.kit.ui, render: (v) => { last = v; return quick.kit.ui.render(v); } };
  const TA = AN.createTacticsAnim({ ui, nameOf: (sp) => quick.kit.pack.species[sp].name });
  TA.setAnimator(animator);
  const p = makePlayer(quick);
  let m = T.begin(seed), mutated = !mutate;
  if (speed) m = T.setSpeed(m, speed);
  const cuts = [];
  let cur = null, nCuts = 0;
  const close = () => { if (cur) { cuts.push(cur); cur = null; } };
  for (let i = 0; i < 400000 && cuts.length < maxCuts; i++) {
    if (!mutated && m.scene === 'map' && m.sim && !T.busy(m) && m.sim.phase === 0) { m = clone(m); mutate(m); mutated = true; }
    const r = TA.frame(m, T, 'on');
    if (r) m = r;
    const st = TA.state();
    if (st.cuts !== nCuts) {                                       // a new cut-in opened this frame
      const chained = !!cur;                                       // ... on the frame the one before it closed: the same exchange (a counter, a next hit)
      close(); nCuts = st.cuts;
      const s = m.cur;                                             // the strike it plays
      const drains = [];
      for (const q of m.queue) { if (q.k === 'strike' || q.k === 'endDuel' || q.k === 'duel' || q.k === 'solo') break; if (q.k === 'drain') drains.push({ unit: q.unit, from: q.from, to: q.to }); }
      const ua = m.sim.units.find((u) => u.id === s.unit), ud = m.sim.units.find((u) => u.id === s.target);
      cur = { sid: s.sid, a: s.unit, d: s.target, aSide: ua.side, dSide: ud.side, max: { [ua.id]: ua.maxHp, [ud.id]: ud.maxHp }, shown0: { [s.unit]: m.shown[s.unit].hp, [s.target]: m.shown[s.target].hp },
        simHp: { [s.unit]: ua.hp, [s.target]: ud.hp }, hit: !!s.hit, smove: !!s.smove, drains, frames: [], chained };
    }
    if (TA.active()) {
      const f = TA.render(m, T);
      const box = (side) => (side === 0 ? last.player : last.foe);
      const ba = box(cur.aSide === 0 ? 0 : 1), bd = box(cur.dSide === 0 ? 0 : 1);
      const q = m.cur, dDrain = !!(q && q.k === 'drain' && q.unit === cur.d && q.st && q.st.curr !== BU.HP_BAR_FIRST);
      cur.frames.push({ dDrain, a: ba ? ba.hp : null, d: bd ? bd.hp : null, aBar: ba ? ba.barCurr : undefined, dBar: bd ? bd.barCurr : undefined, dVis: bd ? bd.visible : null, dDrop: bd ? bd.drop | 0 : 0, hold: holds(TA), stageA: m.shown[cur.a] ? m.shown[cur.a].hp : null, stageD: m.shown[cur.d] ? m.shown[cur.d].hp : null, rgba: cur.frames.length % 8 === 0 || !holds(TA) ? f.rgba : null });
      if (holds(TA)) continue;                                     // the animation holds the stage still
    } else close();
    const k = p.next(m); if (k === null) break;
    m = k === 'tick' ? T.tick(m).model : T.press(m, k).model;
    if (m.scene === 'result') break;
  }
  if (cuts.length < maxCuts) close();   // (quick4) a cut-in still open when maxCuts stopped the loop (a longer 4-a-side battle) was cut short: not recorded
  return cuts;
}
/** the values a box shows while its bar moves, deduplicated (one per change) */
const dedupe = (xs) => xs.filter((x, i) => i === 0 || x !== xs[i - 1]);
/** does `xs` contain `ys` as a run of consecutive items? */
const hasRun = (xs, ys) => { if (!ys.length) return true; for (let i = 0; i + ys.length <= xs.length; i++) { let ok = true; for (let j = 0; j < ys.length; j++) if (xs[i + j] !== ys[j]) { ok = false; break; } if (ok) return true; } return false; };

function checkCuts(label, cuts) {
  let opened = 0, openBad = [], drained = 0, drainBad = [], rate = 0, rateBad = [], faints = 0, attackerMoves = 0, attackerBad = [], barBad = [];
  for (const k of cuts) {
    if (!k.frames.length) continue;
    const f0 = k.frames[0];
    opened++;
    if (f0.a !== k.shown0[k.a] || f0.d !== k.shown0[k.d]) openBad.push({ sid: k.sid, box: [f0.a, f0.d], before: [k.shown0[k.a], k.shown0[k.d]], sim: [k.simHp[k.a], k.simHp[k.d]] });
    const dSeq = k.frames.map((f) => f.d), aSeq = k.frames.map((f) => f.a);
    const hitDrain = k.drains.find((q) => q.unit === k.d);
    if (hitDrain && hitDrain.from !== hitDrain.to) {
      drained++;
      const want = BU.drainFrames(hitDrain.from, hitDrain.to, k.max[k.d]);
      if (dSeq[dSeq.length - 1] !== hitDrain.to && !k.drains.some((q) => q.unit === k.d && q !== hitDrain)) drainBad.push({ sid: k.sid, from: hitDrain.from, to: hitDrain.to, last: dSeq[dSeq.length - 1] });
      else if (!hasRun(dSeq, want)) drainBad.push({ sid: k.sid, from: hitDrain.from, to: hitDrain.to, seq: dedupe(dSeq).slice(0, 12) });
      // the ROM's rate: the frame-by-frame values (not only the order) are hpBarStep's, one a frame
      if (hasRun(dSeq, want)) rate++; else rateBad.push(k.sid);
      if (hitDrain.to === 0) faints++;
      // while the bar moves the pixels and colour are drawn from the ROM bar value
      const moving = k.frames.filter((f) => f.dDrain);
      if (!moving.length || moving.some((f) => f.dBar === undefined)) barBad.push(k.sid);
    }
    for (const q of k.drains.filter((x) => x.unit === k.a && x.from !== x.to)) {
      attackerMoves++;
      const want = BU.drainFrames(q.from, q.to, k.max[k.a]);
      if (!hasRun(aSeq, want)) attackerBad.push({ sid: k.sid, from: q.from, to: q.to, seq: dedupe(aSeq).slice(0, 12) });
    }
  }
  c.ok(opened >= 2 && openBad.length === 0, label + ': every cut-in opens on the HP each unit had BEFORE the strike (' + opened + ' cut-ins)', J(openBad.slice(0, 4)));
  c.ok(drained >= 1 && drainBad.length === 0, label + ': the defender\'s bar drains to its new value inside the cut-in (' + drained + ' drains)', J(drainBad.slice(0, 4)));
  c.ok(drained >= 1 && rateBad.length === 0, label + ': ... frame for frame at the ROM\'s rate (hpBarStep: ' + rate + '/' + drained + ')', J(rateBad.slice(0, 6)));
  c.ok(barBad.length === 0, label + ': a moving bar is drawn from the ROM bar value (barCurr), as the Arena scene draws it', J(barBad.slice(0, 6)));
  return { opened, drained, faints, attackerMoves, attackerBad };
}

/* ---- 1. plain quick battles: the hits, the counters, the faints */
{
  let faints = 0, counters = 0, total = 0;
  for (const seed of [1, 2, 3]) {
    const cuts = playCuts(seed);
    const r = checkCuts('seed ' + seed, cuts);
    faints += r.faints; total += r.opened;
    // a counter: the same two units with the roles swapped, right after
    for (let i = 1; i < cuts.length; i++) if (cuts[i].chained && cuts[i].a === cuts[i - 1].d && cuts[i].d === cuts[i - 1].a) counters++;
    if (seed === 1 && cuts.length) {
      const k = cuts.find((x) => x.drains.some((q) => q.unit === x.d && q.from !== q.to)) || cuts[0];
      const fr = k.frames.filter((f) => f.rgba);
      if (fr.length) { png(fr[0].rgba, 'seed1-open'); png(fr[fr.length - 1].rgba, 'seed1-drained'); }
    }
  }
  c.ok(counters >= 1, 'the counters were played as cut-ins too (' + counters + ' counter cut-ins in seeds 1-3; each checked above)');
  c.ok(faints >= 1, 'a faint drains its box to 0 inside the cut-in (' + faints + ' in seeds 1-3)');
  // a counter opens on the HP the first strike LEFT, never on the sim's end-of-command HP
  const cuts = playCuts(1);
  let chained = 0, chainBad = [];
  for (let i = 1; i < cuts.length; i++) {
    const p = cuts[i - 1], k = cuts[i];
    if (!k.chained || !(k.a === p.d && k.d === p.a) || !p.frames.length || !k.frames.length) continue;
    chained++;
    const pl = p.frames[p.frames.length - 1];
    if (k.frames[0].a !== pl.d || k.frames[0].d !== pl.a) chainBad.push({ sid: k.sid, open: [k.frames[0].a, k.frames[0].d], left: [pl.d, pl.a] });
  }
  c.ok(chained >= 1 && chainBad.length === 0, 'a counter opens its cut-in straight from the one before (no map between) on the HP that strike left (' + chained + ' pairs)', J(chainBad));
}

/* ---- 2. the player's box counts its HP down (the printed number is the box's hp) and the foe's has no number: the battle UI's own rule */
{
  const cuts = playCuts(2);
  const foeHit = cuts.find((k) => k.dSide === 0 && k.drains.some((q) => q.unit === k.d && q.from - q.to >= 3));
  c.ok(!!foeHit && dedupe(foeHit.frames.map((f) => f.d)).length >= 3, 'a foe\'s hit on your unit: your box\'s HP number counts down through the values in between', J(foeHit ? dedupe(foeHit.frames.map((f) => f.d)) : null));
}

/* ---- 3. multi-strike, drain and recoil moves: each hit its own cut-in from the right HP, the attacker's bar moves for a heal or a recoil */
function withMoves(fn) { return (m) => { for (const u of m.sim.units) if (u.side === 0) for (const mv of u.moves) if (mv && mv.kind === 'damage') fn(mv); }; }
{
  const cuts = playCuts(1, { mutate: withMoves((mv) => { mv.hits = [3, 3]; }) });
  const r = checkCuts('multi-strike (every damage move of yours hits 3 times)', cuts);
  let runs = 0;
  for (let i = 2; i < cuts.length; i++) if (cuts[i].chained && cuts[i - 1].chained && cuts[i].a === cuts[i - 1].a && cuts[i].d === cuts[i - 1].d && cuts[i - 1].a === cuts[i - 2].a && cuts[i - 1].d === cuts[i - 2].d && cuts[i].aSide === 0) runs++;
  c.ok(runs >= 1, 'multi-strike: the hits of one move each play a cut-in (' + runs + ' runs of 3)');
  void r;
}
{
  const cuts = playCuts(1, { mutate: withMoves((mv) => { mv.drain = 50; }) });
  const r = checkCuts('drain (every damage move of yours heals half the damage)', cuts);
  c.ok(r.attackerMoves >= 1 && r.attackerBad.length === 0, 'drain: the attacker\'s own bar fills inside the cut-in at the ROM\'s rate (' + r.attackerMoves + ')', J(r.attackerBad.slice(0, 4)));
}
{
  const cuts = playCuts(1, { mutate: withMoves((mv) => { mv.recoil = 33; }) });
  const r = checkCuts('recoil (every damage move of yours takes a third back)', cuts);
  c.ok(r.attackerMoves >= 1 && r.attackerBad.length === 0, 'recoil: the attacker\'s own bar drains inside the cut-in at the ROM\'s rate (' + r.attackerMoves + ')', J(r.attackerBad.slice(0, 4)));
}

/* ---- 4. A during the animation ends the animation; the drain still plays in the battle scene, and A then moves the lines on */
{
  const TA = AN.createTacticsAnim({ ui: quick.kit.ui }); TA.setAnimator(animator);
  const p = makePlayer(quick); let m = T.begin(1);
  for (let i = 0; i < 100000 && !TA.active(); i++) { TA.frame(m, T, 'on'); if (TA.active()) break; const k = p.next(m); if (k === null) break; m = k === 'tick' ? T.tick(m).model : T.press(m, k).model; }
  c.ok(TA.active() && TA.skip(), 'A during the animation ends it');
  const r = TA.frame(m, T, 'on');
  c.ok(!!r && r.cur.cut === 1 && TA.active() && !holds(TA), '... the stage takes over at the contact frame and the battle scene stays up for the drain');
}

/* ---- 5. the page (muted headless Chrome): the canvas's cut-in shows the drain */
if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  const H = 'window.__tacticsHub';
  const srv = await startServer();
  try {
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (pg) => {
      await pg.navigate(BASE + '/pokemonTactics/?seed=4');
      await pg.waitFor(`${H} && ${H}.state === 'ready'`, { timeoutMs: 90000 });
      await pg.waitFor(`${H}.animReady === true`, { timeoutMs: 60000 }).catch(() => null);
      c.ok(await pg.eval(`${H}.animReady === true`), 'browser: the page loaded the ROM move animator', await pg.eval(`${H}.animError || ''`));
      await pg.eval(`${H}.pause(true)`);
      for (let i = 0; i < 8; i++) { const v = await pg.eval(`${H}.cview().title.menu`); if (v.rows[v.cursor].id === 'quick') break; await pg.eval(`${H}.press('down')`); }
      for (let i = 0; i < 12 && !(await pg.eval(`${H}.campaign().scene === 'quick' && !!${H}.model().sim`)); i++) await pg.eval(`${H}.press('a')`);
      const player = makePlayer(quick);
      let rec = null;
      for (let i = 0; i < 20000; i++) {
        const st = await pg.eval(`${H}.anim()`);
        if (st && st.active) {
          // the cut-in is up: follow it frame by frame, reading what the boxes show (the hook's anim().boxes) and hashing the canvas
          const m = await pg.eval(`(() => { const m = ${H}.model(); const d = m.queue.find((q) => q.k === 'drain'); const u = d ? m.sim.units.find((x) => x.id === d.unit) : null; return { cur: m.cur, drain: d || null, max: u ? u.maxHp : 0, shown: Object.fromEntries(Object.entries(m.shown).map(([k, v]) => [k, v.hp])) }; })()`);
          if (!m.drain || !m.cur || m.cur.k !== 'strike' || m.drain.unit !== m.cur.target || m.drain.from === m.drain.to) { await pg.eval(`${H}.tick(1)`); continue; }
          rec = { from: m.drain.from, to: m.drain.to, max: m.max, unit: m.drain.unit, seq: [], canv: new Set() };
          for (let j = 0; j < 1200; j++) {
            const s = await pg.eval(`${H}.anim()`);
            if (!s || !s.active) break;
            rec.seq.push(s.boxes ? s.boxes[rec.unit] : null);
            if (j % 6 === 0) rec.canv.add(await pg.eval(`${H}.canvasHash()`));
            // the canvas itself, for a person to look at: the cut-in as it opens, while the bar drains, when it has arrived (PNG, never committed)
            const v = s.boxes ? s.boxes[rec.unit] : null, shot = j === 0 ? 'open' : v !== null && v !== rec.from && v !== rec.to && !rec.mid ? 'mid' : v === rec.to && !rec.end ? 'end' : null;
            if (shot) { if (shot === 'mid') rec.mid = 1; if (shot === 'end') rec.end = 1; const px = await pg.eval(`Array.from(document.querySelector('canvas').getContext('2d').getImageData(0, 0, 240, 160).data)`); png(Uint8Array.from(px), 'browser-' + shot + '-hp' + v); }
            await pg.eval(`${H}.tick(1)`);
          }
          break;
        }
        const m = await pg.eval(`${H}.model()`);
        const k = player.next(m); if (k === null) break;
        if (k === 'tick') await pg.eval(`${H}.tick(1)`); else await pg.eval(`${H}.press(${J(k)})`);
      }
      c.ok(!!rec, 'browser: a damaging strike played its ROM cut-in');
      if (rec) {
        const seq = rec.seq.filter((x) => x !== null && x !== undefined);
        c.ok(seq.length && seq[0] === rec.from, 'browser: the cut-in opened on the HP before the hit (' + rec.from + ')', J(seq.slice(0, 4)));
        c.ok(hasRun(seq, BU.drainFrames(rec.from, rec.to, rec.max)), 'browser: ... and drained to ' + rec.to + ' inside the cut-in, frame for frame at the ROM\'s rate', J(dedupe(seq)));
        c.ok(rec.canv.size >= 3, 'browser: the canvas kept changing through the cut-in (' + rec.canv.size + ' distinct pictures)');
      }
    });
  } finally { stopServer(srv); await reapLeaks(); }
}
c.finish();
