// pokemonTactics/js/mapx_view.js -- HOW THE MAP SYSTEMS ARE SHOWN (Track C): model.js calls in through hooks fenced `// [mapx:model]`; the rules are
// sim.js's (fog.js, waves.js). Pure: reads and writes the model (plain JSON), no DOM, no clock, no randomness.
//
//   const X = createMapx(env, api)     api: { ME, VS, xy, CELL }
//   X.hidden(m)            the ids of the foes the player cannot see now (fog.js hiddenIds; empty without fog)
//   X.events(m, e)         one sim event -> the animation steps it adds (true = handled): 'arrive' (the camera on the cell, REINFORCEMENTS!, the unit
//                          blinking in) and a move stopped by an ambush (the walk, then the ROM "!" bump toward the foe found, AMBUSH!)
//   X.phase(m, e)          a new phase: the warning banner at the player phase of the turn whose enemy phase brings a wave
//   X.anim(m, a, T)        the steps 'mxArrive' / 'mxBanner' (true = handled)
//   X.onNewGame(m)         the stage's own banner after the objective (FOG OF WAR / REINFORCEMENTS TURN n)
//   X.view(m, v)           v.mx = { fog: unseen cells, marks: [{ cell, on }], banner } and the hidden foes left out of v.units / v.info

import { word } from './words.js';
import { seenSet, hiddenIds } from './fog.js';
import { nextWave } from './waves.js';

export function createMapx(env, api) {
  const { ME, VS, xy, CELL } = api;
  const W = env.stage.w, H = env.stage.h;
  const hidden = (m) => (m && m.sim && m.sim.fog && !VS ? hiddenIds(m.sim) : new Set());

  function events(m, e) {
    if (e.t === 'arrive') {
      const p = xy(e.cell);
      if (!m.shown[e.unit]) m.shown[e.unit] = { cell: e.cell, x: p.x * CELL, y: p.y * CELL, ox: 0, oy: 0, dir: 'down', step: 0, hp: 0, visible: false, emote: null, walking: false, st: 0 };
      const u = m.sim.units.find((x) => x.id === e.unit);
      if (u) m.shown[e.unit].hp = u.hp;
      if (!m.mxWaveShown) { m.queue.push({ k: 'look', cell: e.cell }, { k: 'mxBanner', lines: [word('mxWave'), ''], red: true, t: 0 }); }
      m.mxWaveShown = true;
      m.queue.push({ k: 'look', cell: e.cell }, { k: 'mxArrive', unit: e.unit, t: 0 });
      return true;
    }
    if (e.t === 'move' && e.ambush) {
      m.queue.push({ k: 'walk', unit: e.unit, path: e.path, t: 0 }, { k: 'mxReveal' }, { k: 'bump', unit: e.unit, target: e.ambush, t: 0 }, { k: 'mxBanner', lines: [word('mxAmbush'), ''], red: true, t: 0 });
      return true;
    }
    return false;
  }
  function phase(m, e) {
    m.mxWaveShown = false;
    if (VS || e.side !== ME) return;
    const w = nextWave(m.sim);
    if (w && w.turn === e.turn) m.queue.push({ k: 'look', cell: w.cells[0] }, { k: 'mxBanner', lines: [word('mxWaveSoon'), word('turn', { n: w.turn })], red: true, t: 0 }, { k: 'look', cell: -1 });
  }
  function anim(m, a, T) {
    if (a.k === 'mxBanner') { a.t++; if (a.t >= T.banner) m.cur = null; return true; }
    if (a.k === 'mxReveal') { m.cur = null; return true; }
    if (a.k === 'mxArrive') {
      const sh = m.shown[a.unit];
      a.t++;
      if (sh) sh.visible = a.t < T.faint ? ((a.t >> 2) & 1) === 1 : true;
      if (a.t >= T.faint) { if (sh) sh.visible = true; m.cur = null; }
      return true;
    }
    return false;
  }
  function onNewGame(m) {
    const s = m.sim;
    if (VS || !s) return;
    const w = nextWave(s);
    const lines = [s.fog ? word('mxFog') : null, w ? word('mxWaveAt', { n: w.turn }) : null].filter(Boolean);
    if (!lines.length) return;
    m.queue.push({ k: 'mxBanner', lines: lines.length === 2 ? lines : [lines[0], s.fog ? word('mxFogHint') : ''], red: true, t: 0 });
  }
  function view(m, v) {
    if (m.scene !== 'map' || !m.sim || VS) return;
    const s = m.sim, out = {};
    if (s.fog) {
      const seen = seenSet(s, ME), hid = hidden(m), fog = [];
      for (let c = 0; c < W * H; c++) if (!seen.has(c)) fog.push(c);
      out.fog = fog;
      // a foe you cannot see is not drawn (where its picture stands now: a foe walking out of the dark shows once it is in sight); a reinforcement
      // is shown while it arrives (the warning named the place), then the dark takes it
      const arriving = m.cur && m.cur.k === 'mxArrive' ? m.cur.unit : null;
      if (v.units) for (const u of v.units) {
        if (u.side === 0 || !u.visible || u.id === arriving) continue;
        const c = Math.floor((u.y + 8) / CELL) * W + Math.floor((u.x + 8) / CELL);
        if (hid.has(u.id) || !seen.has(c)) u.visible = false;
      }
      if (v.info && hid.has(v.info.id)) delete v.info;
    }
    const w = nextWave(s);
    if (w && s.phase === ME && !s.over && s.turn >= w.turn - 1) out.marks = w.cells.map((cell) => ({ cell, on: ((m.tick >> 3) & 1) === 0 }));
    const a = m.cur;
    if (a && a.k === 'mxBanner') { out.banner = { lines: a.lines, red: !!a.red }; delete v.turnTag; }
    v.mx = out;
  }
  return { hidden, events, phase, anim, onNewGame, view };
}
