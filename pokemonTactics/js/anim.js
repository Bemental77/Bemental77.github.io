// pokemonTactics/js/anim.js -- THE ROM MOVE ANIMATIONS (F81 / F163): the Pokemon Arena's move animator (pokemonarena/js/move_anim.js, the ROM's own
// battle-animation scripts run on an emulated GBA, mounted UNCHANGED) played as a Fire Emblem-style CUT-IN when a unit attacks.
//
//   const A = createTacticsAnim({ ui, sounds, speciesOf, nameOf })      // ui: the SoulGold battle UI (battle_ui.js createBattleUi); sounds: { effect(index, pan),
//                                                               // cry(species, pan) }; speciesOf(sp): the SoulGold species of a unit's species (a zone on
//                                                               // the second ROM), 0 = none; nameOf(sp): its ROM name (the healthboxes)
//   A.setAnimator(animator)            // move_anim.js createMoveAnimator({ rom, coverage }) (boot.js loads it after the game is up; until then: map only)
//   A.frame(m, T, setting) -> m'|null  // once a frame BEFORE the stage ticks: may start a cut-in / a sound-only run; returns the stage model to use when a
//                                      // cut-in has just finished (T.cutDone: the strike goes straight to its contact frame), else null
//   A.active()                         // a cut-in is on screen: the page draws A.render() and does not tick the stage
//   A.render() -> { width, height, rgba }
//   A.skip()                           // A / B / START during a cut-in: it ends now (a sound already started plays out)
//   A.state()                          // for the test hook
//
// THE SETTING (the map menu's and the title's ANIM row, stored as tactics.anim):
//   'on'   a damaging or status move that the animator can play ('exact' or 'approx' in its coverage) plays as a cut-in: the battle screen (the ROM
//          battle background, both Pokemon drawn by the animation itself, the two healthboxes, "X used Y!" in the ROM message box) for as long as the
//          ROM script runs; the strike on the map then lands at once (its blink, number, hit sound and drain). A move it cannot play: as 'map'.
//   'map'  the strike plays on the map, and the move's animation runs WITHOUT a picture so its own ROM sounds play (Growl's cry, Ember's crackle...)
//   'off'  the strike on the map, no move sounds (the hit sound stays: audio.js)
// In every setting a status condition that takes hold runs its ROM status animation without a picture, for its sound (poison's bubbling...).
// Never in SKIP speed (the stage then shows no animation at all) and never in VERSUS (both machines must stay in step).
//
// Pure ES module: no DOM. The animator does the ROM work; this file only decides when, with whom, and what is drawn around it.

import { STATUS_ANIM_OF } from '../../pokemonarena/js/anim_mon.js';

export const ANIM_SETTINGS = Object.freeze(['on', 'map', 'off']);
export const MAX_CUT_FRAMES = 900;               // a script that has not ended after 15 s is cut (one that never ends must not freeze the stage)
export const MAX_SOUND_FRAMES = 600;

/** PURE: does this strike play as a cut-in? s = T.strikeNow(m); avail = animator.available('move', s.move). */
export function wantsCut(s, setting, avail, speed) {
  return !!s && setting === 'on' && speed !== 'skip' && (avail === 'exact' || avail === 'approx');
}

export function createTacticsAnim({ ui, sounds = null, speciesOf = (sp) => sp, nameOf = () => '' } = {}) {
  let animator = null;
  const S = { cut: null, bg: null, seen: new Set(), lastSig: '', lastUsed: null, cuts: 0, bgRuns: 0, sounds: 0, cries: 0, skipped: 0, log: [], seed: 1 };
  const log = (s) => { S.log.push(s); if (S.log.length > 60) S.log.shift(); };
  const avail = (kind, id) => { try { return animator ? animator.available(kind, id) || 'none' : 'none'; } catch (_e) { return 'none'; } };

  // a battler as the animator wants it: side 0 = the player's (the back sprite, low left), 1 = the foe's (the front sprite, high right)
  function battler(u, side) {
    const sp = speciesOf(u.species) | 0, c = side === 0 ? ui.LAYOUT.playerCenter : ui.LAYOUT.foeCenter;
    let y = c[1];
    try { const s = ui.sprite(sp, side === 0 ? 'player' : 'foe', {}); y += s.yOffset - (side === 0 ? 0 : s.elevation); } catch (_e) { /* no picture: the centre stands */ }
    return { side, x: c[0], y, species: sp, shiny: false, female: false, visible: true, hidden: false, level: u.level | 0, w: 64, h: 64 };
  }
  function wire(run, mute) {
    if (run && typeof run.on === 'function') {
      run.on('sound', (ev) => { S.sounds++; if (!mute && sounds && ev) sounds.effect(ev.index, ev.pan); });
      run.on('cry', (ev) => { S.cries++; if (!mute && sounds && ev && sounds.cry) sounds.cry(ev.species, ev.pan); });
    }
  }
  function start(kind, id, a, d, me, opts = {}) {
    if (!animator) return null;
    const sa = a.side === me ? 0 : 1, sd = d === a ? sa : sa ^ 1;
    try {
      const run = animator.start(kind, id, { attacker: battler(a, sa), target: battler(d, sd), isDouble: false, args: [], animArg: opts.animArg | 0, terrain: 0, seed: (S.seed = (Math.imul(S.seed, 1103515245) + 12345) >>> 0) });
      return run && typeof run.step === 'function' ? run : null;
    } catch (e) { log('start ' + kind + ':' + id + ' threw: ' + String(e && e.message ? e.message : e).slice(0, 80)); return null; }
  }
  const stopBg = () => { if (S.bg) { try { S.bg.run.dispose(); } catch (_e) { /* ignore */ } S.bg = null; } };
  function endCut() { const c = S.cut; S.cut = null; if (c) { try { c.run.dispose(); } catch (_e) { /* ignore */ } } return c; }

  return {
    setAnimator(a) { animator = a || null; },
    ready: () => !!animator,
    active: () => !!S.cut,
    frame(m, T, setting) {
      if (!m || !T) return null;
      // a running cut-in: one ROM frame a page frame
      if (S.cut) {
        const c = S.cut;
        try { c.run.step(); } catch (e) { log('step threw: ' + String(e && e.message ? e.message : e).slice(0, 80)); c.run.done = true; }
        c.n++;
        if (c.run.done || c.n >= MAX_CUT_FRAMES) { endCut(); return T.cutDone(m, c.sid); }
        return null;
      }
      // a sound-only run (MAP setting, a status animation) keeps stepping under the map
      if (S.bg) { try { S.bg.run.step(); } catch (_e) { S.bg.run.done = true; } S.bg.n++; if (S.bg.run.done || S.bg.n >= MAX_SOUND_FRAMES) stopBg(); }
      if (m.scene !== 'map') return null;
      const units = m.sim ? m.sim.units : [], byId = (id) => units.find((u) => u.id === id), me = 0;
      const speed = m.gx ? m.gx.speed : null;
      // "X used Y!": the line the stage read just before the strike, for the cut-in's message box
      if (m.cur && m.cur.k === 'msg' && m.cur.lines) S.lastUsed = m.cur.lines.slice();
      const s = T.strikeNow(m);
      if (s && !S.seen.has(s.sid)) {
        S.seen.add(s.sid); if (S.seen.size > 64) S.seen.delete(S.seen.values().next().value);
        const a = byId(s.unit), d = byId(s.target);
        if (a && d && speed !== 'skip' && setting !== 'off' && speciesOf(a.species) && speciesOf(d.species)) {
          const av = avail('move', s.move);
          if (wantsCut(s, setting, av, speed)) {
            stopBg();
            const run = start('move', s.move, a, d, me);
            if (run) {
              wire(run, false);
              S.cut = { run, sid: s.sid, n: 0, a, d, me, lines: S.lastUsed || [] };
              S.cuts++;
              return null;
            }
          }
          if (av === 'exact' || av === 'approx') {            // MAP (or a cut-in that could not start): the move's own sounds, no picture
            stopBg();
            const run = start('move', s.move, a, d, me);
            if (run) { wire(run, false); S.bg = { run, n: 0 }; S.bgRuns++; }
          }
        }
      }
      // a status condition taking hold: its ROM status animation, for the sound
      const sig = m.cur ? JSON.stringify(m.cur) : '';
      if (sig !== S.lastSig) {
        S.lastSig = sig;
        const c = m.cur;
        if (c && c.k === 'st' && c.st > 0 && STATUS_ANIM_OF[c.st] !== undefined && speed !== 'skip') {
          const u = byId(c.unit);
          if (u && speciesOf(u.species) && !S.cut) {
            const id = STATUS_ANIM_OF[c.st];
            if (avail('status', id) === 'exact' || avail('status', id) === 'approx') { stopBg(); const run = start('status', id, u, u, me); if (run) { wire(run, false); S.bg = { run, n: 0 }; S.bgRuns++; } }
          }
        }
      }
      return null;
    },
    /** the cut-in's picture: the ROM battle screen, the animation drawing both Pokemon, the healthboxes, "X used Y!" */
    render() {
      const c = S.cut;
      if (!c) return null;
      const mon = (u, side) => ({ species: speciesOf(u.species) | 0, level: u.level | 0, hp: Math.max(0, u.hp | 0), maxHp: Math.max(1, u.maxHp | 0), name: nameOf(u.species) || '', visible: false, showBox: true, status: 0, exp: side === 0 ? { into: 0, span: 1 } : undefined });
      const sa = c.a.side === c.me ? 0 : 1, self = c.a === c.d;
      const pl = sa === 0 ? c.a : self ? null : c.d, fo = sa === 1 ? c.a : self ? null : c.d;
      const view = { env: 0, player: pl ? mon(pl, 0) : null, foe: fo ? mon(fo, 1) : null, box: c.lines && c.lines.length ? { mode: 'message', text: c.lines.slice(0, 2) } : null };
      Object.defineProperty(view, 'fxDraw', { value: (f) => { try { c.run.draw(f); } catch (e) { log('draw threw: ' + String(e && e.message ? e.message : e).slice(0, 80)); } }, enumerable: false });
      return ui.render(view);
    },
    /** A / B / START during a cut-in: it ends now; the next frame() hands the stage back at the contact frame */
    skip() { if (!S.cut) return false; S.skipped++; try { S.cut.run.done = true; } catch (_e) { /* ignore */ } return true; },
    reset() { endCut(); stopBg(); S.seen.clear(); S.lastSig = ''; },
    state: () => ({ ready: !!animator, active: !!S.cut, cuts: S.cuts, bgRuns: S.bgRuns, sounds: S.sounds, cries: S.cries, skipped: S.skipped, frames: S.cut ? S.cut.n : 0, log: S.log.slice() }),
  };
}
