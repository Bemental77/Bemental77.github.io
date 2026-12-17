// pokemonTactics/js/anim.js -- THE ROM MOVE ANIMATIONS (F81 / F163): the Pokemon Arena's move animator (pokemonarena/js/move_anim.js, the ROM's own
// battle-animation scripts run on an emulated GBA, mounted UNCHANGED) played as a Fire Emblem-style CUT-IN when a unit attacks.
//
//   const A = createTacticsAnim({ ui, sounds, speciesOf, nameOf })      // ui: the SoulGold battle UI (battle_ui.js createBattleUi); sounds: { effect(index, pan),
//                                                               // cry(species, pan) }; speciesOf(sp): the SoulGold species of a unit's species (a zone on
//                                                               // the second ROM), 0 = none; nameOf(sp): its ROM name (the healthboxes)
//   A.setAnimator(animator)            // move_anim.js createMoveAnimator({ rom, coverage }) (boot.js loads it after the game is up; until then: map only)
//   A.frame(m, T, setting) -> m'|null  // once a frame BEFORE the stage ticks: may start a cut-in / a sound-only run; returns the stage model to use when a
//                                      // cut-in has just finished (T.cutDone: the strike goes straight to its contact frame), else null
//   A.active()                         // a cut-in is on screen: the page draws A.render(m, T) instead of the map
//   A.holds()                          // ... and its ROM animation is still running: the page does not tick the stage (after it: the stage ticks)
//   A.render(m, T) -> { width, height, rgba }   // m: the stage model as it is this frame; T: its tactics game (for the typed message)
//   A.skip()                           // A / B / START during the animation: it ends now (a sound already started plays out)
//   A.state()                          // for the test hook
//
// THE HP IN THE CUT-IN (owner 2026-12-16: "the hp in the attack animations is always wrong" / "and doesnt move"). The healthboxes used to print
// the SIM's HP (m.sim.units), which by the strike already holds the whole command (this hit, every later hit, the counter, the recoil, a faint),
// and the cut-in closed when the ROM script ended, so the drain only ever played on the map afterwards. Now the boxes print the HP ON SCREEN
// (model.js m.shown[id].hp: the value the stage's 'drain' steps move by battle_ui.js hpBarStep, the ROM's MoveBattleBar / CalcNewBarValue), so a
// box opens on the HP before the strike; and when the ROM script ends the battle scene STAYS UP while the stage runs the rest of this exchange
// (contact, the drain at the ROM's rate with the player's HP number counting, the crit / effectiveness lines, a drain move's heal, a recoil, a
// faint), as the ROM's battle scene does (the animation, then the target's blink and its bar moving, then the lines -- the Arena's scene.js plays
// a hit in that order; the pokeemerald script name for it was not checked against a decomp here). The next strike of the same two units (a counter, the next hit of a multi-strike move) opens its
// own cut-in on the same frame; anything else (the next unit's turn, the end of the exchange, a phase banner) closes the scene back to the map.
//
// THE SETTING (the map menu's and the title's ANIM row, stored as tactics.anim):
//   'on'   a damaging or status move that the animator can play ('exact' or 'approx' in its coverage) plays as a cut-in: the battle screen (the ROM
//          battle background, both Pokemon drawn by the animation itself, the two healthboxes, "X used Y!" in the ROM message box) for as long as the
//          ROM script runs; then the scene stays up for the rest of the exchange (the HP drain, the lines: THE HP IN THE CUT-IN below) while
//          the stage runs it underneath. A move it cannot play: as 'map'.
//   'map'  the strike plays on the map, and the move's animation runs WITHOUT a picture so its own ROM sounds play (Growl's cry, Ember's crackle...)
//   'off'  the strike on the map, no move sounds (the hit sound stays: audio.js)
// In every setting a status condition that takes hold runs its ROM status animation without a picture, for its sound (poison's bubbling...).
// Never in SKIP speed (the stage then shows no animation at all) and never in VERSUS (both machines must stay in step).
//
// Pure ES module: no DOM. The animator does the ROM work; this file only decides when, with whom, and what is drawn around it.

import { STATUS_ANIM_OF } from '../../pokemonarena/js/anim_mon.js';
import { HP_BAR_FIRST } from '../../pokemonarena/js/battle_ui.js';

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
  const disposeRun = (c) => { if (c && c.run) { try { c.run.dispose(); } catch (_e) { /* ignore */ } c.run = null; } };
  function endCut() { const c = S.cut; S.cut = null; disposeRun(c); return c; }
  /** PURE-ish: does the stage's current (or next) step still belong to cut-in c's exchange? (see THE HP IN THE CUT-IN above) */
  function inExchange(m, c) {
    if (!m || m.scene !== 'map' || !m.shown) return false;
    const q = m.cur || (m.queue && m.queue[0]);
    if (!q) return false;
    const mine = (id) => id === c.a.id || id === c.d.id;
    switch (q.k) {
      case 'strike': return q.sid === c.sid || (mine(q.unit) && mine(q.target));   // this strike's contact; the same two units' next strike (a counter,
                                                                      // the next hit) keeps the scene until it opens its own cut-in (frame)
      case 'drain': case 'faint': case 'st': case 'statfx': return mine(q.unit);
      case 'msg': return !q.emote || mine(q.emote);                    // the lines of the hit; "X used Y!" of the same two units (a counter)
      case 'hold': return true;
      default: return false;                                          // endDuel, duel (another pair), solo, look, walk, banner, clear, over...
    }
  }

  return {
    setAnimator(a) { animator = a || null; },
    ready: () => !!animator,
    active: () => !!S.cut,
    holds: () => !!(S.cut && S.cut.run),
    frame(m, T, setting) {
      if (!m || !T) return null;
      if (S.cut) {
        const c = S.cut;
        c.m = m;
        // the ROM animation running: one ROM frame a page frame, the stage held still
        if (c.run) {
          try { c.run.step(); } catch (e) { log('step threw: ' + String(e && e.message ? e.message : e).slice(0, 80)); c.run.done = true; }
          c.n++;
          if (c.run.done || c.n >= MAX_CUT_FRAMES) { disposeRun(c); const r = T.cutDone(m, c.sid); c.m = r; return r; }   // the scene stays: the stage ticks on under it
          return null;
        }
        // after the animation: the battle scene stays up while the stage plays the rest of this exchange; a new strike opens its own cut-in now
        const nx = T.strikeNow(m);
        if (!(nx && nx.sid !== c.sid) && inExchange(m, c)) { c.after++; return null; }
        endCut();                                                     // (falls through: the next strike may open its own cut-in on this frame)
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
              S.cut = { run, sid: s.sid, n: 0, after: 0, a, d, me, lines: S.lastUsed || [], m, boxes: {} };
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
    /** the cut-in's picture: the ROM battle screen, the animation drawing both Pokemon (after it: the battle UI draws them), the healthboxes at the
     *  HP ON SCREEN (m.shown; a moving bar from the ROM bar value), "X used Y!" (after the animation: the stage's own typed lines) */
    render(m0, T) {
      const c = S.cut;
      if (!c) return null;
      const m = m0 && m0.shown ? m0 : c.m;
      const q = m && m.cur;
      const mon = (u, side) => {
        const sh = m && m.shown ? m.shown[u.id] : null;
        const hp = Math.max(0, (sh ? sh.hp : u.hp) | 0), maxHp = Math.max(1, u.maxHp | 0);
        c.boxes[u.id] = hp;
        const o = { species: speciesOf(u.species) | 0, level: u.level | 0, hp, maxHp, name: nameOf(u.species) || '', visible: false, showBox: true, status: 0, exp: side === 0 ? { into: 0, span: 1 } : undefined };
        // a bar moving now (the stage's drain step of this unit): its pixels and colour from the ROM bar value, as the Arena's scene draws it
        if (q && q.k === 'drain' && q.unit === u.id && q.st && q.st.curr !== HP_BAR_FIRST) { o.barCurr = q.st.curr; o.barTarget = q.st.target; }
        if (!c.run && sh) {
          // after the animation the battle UI draws the Pokemon: the struck one blinks while the stage's hit flash runs, a fainting one sinks
          o.visible = sh.visible !== false && !(sh.flash > 0 && ((sh.flash >> 2) & 1));
          if (sh.sink > 0) o.drop = Math.min(64, (sh.sink | 0) * 2);
          if (sh.visible === false) o.showBox = false;
        }
        return o;
      };
      const sa = c.a.side === c.me ? 0 : 1, self = c.a === c.d;
      const pl = sa === 0 ? c.a : self ? null : c.d, fo = sa === 1 ? c.a : self ? null : c.d;
      let text = c.lines;
      if (!c.run && q && q.k === 'msg') {
        let typed = null;
        try { const v = T && typeof T.view === 'function' ? T.view(m) : null; typed = v && Array.isArray(v.msg) ? v.msg : null; } catch (_e) { typed = null; }
        text = typed || q.lines || text;
        c.lines = (q.lines || text).slice();                          // the line stays in the box after it is read, as the ROM's
      }
      const view = { env: 0, player: pl ? mon(pl, 0) : null, foe: fo ? mon(fo, 1) : null, box: text && text.length ? { mode: 'message', text: text.slice(0, 2) } : null };
      if (c.run) Object.defineProperty(view, 'fxDraw', { value: (f) => { try { c.run.draw(f); } catch (e) { log('draw threw: ' + String(e && e.message ? e.message : e).slice(0, 80)); } }, enumerable: false });
      return ui.render(view);
    },
    /** A / B / START during the animation: it ends now; the next frame() hands the stage back at the contact frame (the scene stays for the drain) */
    skip() { if (!S.cut || !S.cut.run) return false; S.skipped++; try { S.cut.run.done = true; } catch (_e) { /* ignore */ } return true; },
    reset() { endCut(); stopBg(); S.seen.clear(); S.lastSig = ''; },
    state: () => ({ ready: !!animator, active: !!S.cut, holds: !!(S.cut && S.cut.run), cuts: S.cuts, bgRuns: S.bgRuns, sounds: S.sounds, cries: S.cries, skipped: S.skipped, frames: S.cut ? S.cut.n : 0, after: S.cut ? S.cut.after : 0, boxes: S.cut ? { ...S.cut.boxes } : null, log: S.log.slice() }),
  };
}
