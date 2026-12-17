// tools/pokemonTactics_rules_test.mjs -- the CORE rules suite of pokemonTactics (Node, no ROM).
// Covers pokemonTactics/js/{terrain,reach,turn,sim,foe_ai}.js against CONTRACT.md sections 1-9 on synthetic grids, with a fake
// Combat (CONTRACT.md section 6, "CORE fake") so no ROM is read.
//
// Then SOURCE MUTANTS: each mutant is one exact-snippet edit of a CORE file (the harness refuses a snippet that does not occur
// exactly once, so a refactor cannot silently turn a mutant into a no-op). For each mutant the five CORE files are copied twice
// into a scratch tree: the MUTANT copy gets the edit, the TWIN copy does not. A mutant counts as killed only when its NAMED check
// fails on the mutant copy AND passes on the unmutated twin (so the copy step itself cannot be what fails the check).
//
// Usage: node tools/pokemonTactics_rules_test.mjs [--no-mutants] [--only <check-name>]
// Exit code 0 only when every check passes on the live source and every mutant is killed by its named check.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SRC = path.join(ROOT, 'pokemonTactics', 'js');
const CORE = ['terrain.js', 'reach.js', 'turn.js', 'sim.js', 'foe_ai.js', 'drops.js', 'status.js', 'objective.js', 'ai_tags.js', 'danger.js', 'fog.js', 'waves.js', 'rules_features.js', 'terrain_fx.js', 'catch.js' /* [catch] sim.js's THROW and flight */, 'item_use.js', 'facing.js' /* [fh] reach.js / sim.js / foe_ai.js import it */, 'charge_sim.js', 'rescue.js' /* [cx] sim.js imports them */];   // [items3] item_use.js (sim.js imports it)   // [mapx] fog.js + waves.js + rules_features.js; (terrain_fx.js: the AI's terrain tie-break, rule feature 'act')
const argv = process.argv.slice(2);
const NO_MUTANTS = argv.includes('--no-mutants');
const ONLY = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;

let importNonce = 0;
async function loadCore(dir) {
  const M = {};
  const q = '?n=' + (++importNonce);
  for (const f of CORE) M[f.replace('.js', '').replace('foe_ai', 'ai')] = await import(pathToFileURL(path.join(dir, f)).href + q);
  return M;
}

/* ============================================================================================ fixtures */

// Synthetic grid from ASCII rows. Each char -> { b (behaviour), c (collision), e (elevation) }.
const CH = {
  '.': [0x00, 0, 3], 'g': [0x02, 0, 3], 'd': [0x06, 0, 3], 'S': [0x17, 0, 3], 's': [0x21, 0, 3],
  'w': [0x15, 0, 1], 'W': [0x10, 0, 3], 'o': [0x00, 0, 1], '#': [0x00, 1, 3],
  'v': [0x3b, 1, 3], '<': [0x39, 1, 3], '>': [0x38, 1, 3], '^': [0x3a, 1, 3], 'j': [0x3b, 0, 3],
  'h': [0x00, 0, 4], 'z': [0x00, 0, 0], 'f': [0x00, 0, 15], 'x': [0x38, 1, 3],
};
function grid(rows) {
  const h = rows.length, w = rows[0].length;
  const raw = { w, h, b: [], c: [], e: [] };
  for (const r of rows) {
    if (r.length !== w) throw new Error('ragged grid');
    for (const ch of r) { const t = CH[ch]; if (!t) throw new Error('bad grid char ' + ch); raw.b.push(t[0]); raw.c.push(t[1]); raw.e.push(t[2]); }
  }
  return raw;
}
const open = (w, h) => grid(Array.from({ length: h }, () => '.'.repeat(w)));

// Move ids used with the fake Combat. forecast numbers are fixed per id.
const MV = { TACKLE: 1, GUN: 2, LEAF: 3, QUAKE: 4, HARDEN: 5, GROWL: 6, BIG: 7, SURE: 8, MISS: 9, BITE: 10,
  STING: 11, FANG: 12, SAP: 13, RAM: 14, POWDER: 15, WAVE: 16, LEER: 17, RAY: 18, STING30: 19,
  // rules version 3 (grid kinds, self effects, a sound move)
  MULTI: 20, BEAM: 21, BOOM: 22, JUMP: 23, FAKE: 24, PROTECT: 25, RECOVER: 26, FUTURE: 27, UTURN: 28, FOCUS: 29, SUCKER: 30, ENDURE: 31, SHOUT: 32 };
const FC = {
  1: { min: 8, max: 10, critMin: 12, critMax: 15, hitPct: 100, critOdds: 24 },
  2: { min: 5, max: 7, critMin: 8, critMax: 10, hitPct: 90, critOdds: 24 },
  3: { min: 4, max: 6, critMin: 6, critMax: 9, hitPct: 95, critOdds: 8 },
  4: { min: 6, max: 6, critMin: 9, critMax: 9, hitPct: 100, critOdds: 24 },
  5: { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 100, critOdds: 24 },
  6: { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 100, critOdds: 24 },
  7: { min: 50, max: 60, critMin: 75, critMax: 90, hitPct: 100, critOdds: 24 },
  8: { min: 3, max: 3, critMin: 4, critMax: 4, hitPct: 100, critOdds: 1 },
  9: { min: 9, max: 9, critMin: 9, critMax: 9, hitPct: 0, critOdds: 24 },
  10: { min: 8, max: 10, critMin: 12, critMax: 15, hitPct: 100, critOdds: 24 },
  11: { min: 6, max: 6, critMin: 6, critMax: 6, hitPct: 100, critOdds: 24 },
  12: { min: 6, max: 6, critMin: 6, critMax: 6, hitPct: 100, critOdds: 24 },
  13: { min: 6, max: 6, critMin: 6, critMax: 6, hitPct: 100, critOdds: 24 },
  14: { min: 10, max: 10, critMin: 10, critMax: 10, hitPct: 100, critOdds: 24 },
  15: { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 75, critOdds: 24 },
  16: { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 90, critOdds: 24 },
  17: { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 100, critOdds: 24 },
  18: { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 100, critOdds: 24 },
  19: { min: 6, max: 6, critMin: 6, critMax: 6, hitPct: 100, critOdds: 24 },
  20: { min: 3, max: 3, critMin: 3, critMax: 3, hitPct: 100, critOdds: 24 },
  21: { min: 20, max: 20, critMin: 20, critMax: 20, hitPct: 100, critOdds: 24 },
  22: { min: 30, max: 30, critMin: 30, critMax: 30, hitPct: 100, critOdds: 24 },
  23: { min: 9, max: 9, critMin: 9, critMax: 9, hitPct: 0, critOdds: 24 },
  24: { min: 4, max: 4, critMin: 4, critMax: 4, hitPct: 100, critOdds: 24 },
  25: { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 100, critOdds: 24 },
  26: { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 100, critOdds: 24 },
  27: { min: 12, max: 12, critMin: 12, critMax: 12, hitPct: 100, critOdds: 24 },
  28: { min: 5, max: 5, critMin: 5, critMax: 5, hitPct: 100, critOdds: 24 },
  29: { min: 15, max: 15, critMin: 15, critMax: 15, hitPct: 100, critOdds: 24 },
  30: { min: 7, max: 7, critMin: 7, critMax: 7, hitPct: 100, critOdds: 24 },
  31: { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 100, critOdds: 24 },
  32: { min: 0, max: 0, critMin: 0, critMax: 0, hitPct: 100, critOdds: 24 },
};
const META = {
  1: { target: 1, contact: true, kind: 'damage' },
  2: { target: 1, contact: false, kind: 'damage' },
  3: { target: 6, contact: false, kind: 'damage' },
  4: { target: 11, contact: false, kind: 'damage' },
  5: { target: 7, contact: false, kind: 'selfStat', self: { def: 1 } },
  6: { target: 6, contact: false, kind: 'off' },
  7: { target: 1, contact: true, kind: 'damage' },
  8: { target: 1, contact: false, kind: 'damage' },
  9: { target: 1, contact: true, kind: 'damage' },
  10: { target: 1, contact: true, kind: 'damage' },
  11: { target: 1, contact: true, kind: 'damage', fx: [{ k: 'status', s: 2, chance: 0 }] },          // always poisons
  12: { target: 1, contact: true, kind: 'damage', fx: [{ k: 'flinch', chance: 0 }] },               // always flinches
  13: { target: 1, contact: false, kind: 'damage', drain: 50 },
  14: { target: 1, contact: true, kind: 'damage', recoil: 25 },
  15: { target: 1, contact: false, kind: 'status', inflict: 1 },                                     // sleep, 75%
  16: { target: 1, contact: false, kind: 'status', inflict: 5 },                                     // paralysis, 90%
  17: { target: 6, contact: false, kind: 'status', foe: { def: -1 } },
  18: { target: 1, contact: false, kind: 'status', conf: true },
  19: { target: 1, contact: true, kind: 'damage', fx: [{ k: 'status', s: 2, chance: 30 }, { k: 'stat', self: { atk: 1 }, chance: 0 }] },
  20: { target: 1, contact: true, kind: 'damage', gk: 'multihit', hits: [2, 5] },
  21: { target: 1, contact: false, kind: 'damage', gk: 'recharge' },
  22: { target: 11, contact: false, kind: 'damage', gk: 'selfko' },
  23: { target: 1, contact: true, kind: 'damage', gk: 'crash' },
  24: { target: 1, contact: true, kind: 'damage', gk: 'firstturn', fx: [{ k: 'flinch', chance: 0 }] },
  25: { target: 7, contact: false, kind: 'selfStat', self: {}, sx: 'protect' },
  26: { target: 7, contact: false, kind: 'selfStat', self: {}, sx: 'heal', frac: 2 },
  27: { target: 1, contact: false, kind: 'damage', gk: 'futuresight' },
  28: { target: 1, contact: true, kind: 'damage', gk: 'uturn' },
  29: { target: 1, contact: true, kind: 'damage', gk: 'focuspunch' },
  30: { target: 1, contact: true, kind: 'damage', gk: 'suckerpunch' },
  31: { target: 7, contact: false, kind: 'selfStat', self: {}, sx: 'endure' },
  32: { target: 1, contact: false, kind: 'foeStat', foe: { atk: -1 }, sound: true },
};
function mv(id, over = {}) {
  const m = META[id];
  const extra = {};
  for (const k of ['fx', 'drain', 'recoil', 'inflict', 'conf', 'foe', 'gk', 'hits', 'sx', 'frac', 'sound']) if (m[k] !== undefined) extra[k] = JSON.parse(JSON.stringify(m[k]));
  return { id, pp: 10, maxPp: 10, target: m.target, contact: m.contact, kind: m.kind, self: m.self ? { ...m.self } : null, ...extra, ...over };
}
function unit(id, opts = {}) {
  const side = id[0] === 'P' ? 0 : 1;
  const hp = opts.hp ?? 100;
  return {
    id, side, slot: Number(id.slice(1)), species: opts.species ?? 1, level: 10,
    traits: { flying: !!opts.flying, water: !!opts.water, surf: !!opts.surf },
    baseSpe: opts.baseSpe ?? 70, maxHp: opts.maxHp ?? hp, hp, stats: { atk: 10, def: 10, spa: 10, spd: 10, spe: 10 },
    stages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0, ...(opts.stages || {}) },
    moves: (opts.moves || [MV.TACKLE]).map((m) => (typeof m === 'number' ? mv(m) : m)),
    rec: { species: opts.species ?? 1, level: 10 }, cell: -1, elev: 0, alive: true, moved: false, acted: false, from: -1,
  };
}

function lcg(seed) {   // the engine generator, written independently of sim.js
  let s = seed >>> 0;
  const f = (n) => { s = (Math.imul(s, 0x41C64E6D) + 0x6073) >>> 0; return (s >>> 16) % n; };
  f.state = () => s;
  return f;
}

/** The CORE fake (CONTRACT.md section 6): fixed forecasts; resolve draws accuracy (only under 100), crit, roll. */
function fakeCombat() {
  const log = { draws: [], resolves: [], forecasts: 0, picks: [], selfHits: [] };
  return {
    log,
    forecast(att, def, moveId) { log.forecasts++; return { ...FC[moveId] }; },
    resolve(att, def, moveId, rand) {
      const f = FC[moveId];
      const r = (n) => { log.draws.push(n); return rand(n); };
      log.resolves.push([att.id, def.id, moveId]);
      if (f.hitPct < 100 && !(r(100) < Math.max(1, f.hitPct)) ) return { hit: false, crit: false, roll: -1, damage: 0 };
      if (f.hitPct <= 0) return { hit: false, crit: false, roll: -1, damage: 0 };
      const crit = r(f.critOdds) === 0;
      const roll = r(16);
      const hi = crit ? f.critMax : f.max, lo = crit ? f.critMin : f.min;
      return { hit: true, crit, roll, damage: hi - Math.floor(roll * (hi - lo) / 15) };
    },
    accuracy(att, def, moveId) { return FC[moveId].hitPct; },
    selfHit(u, roll) { log.selfHits.push(roll); return 7; },
    pickCounter(def, att, ids) {
      log.picks.push([def.id, att.id, ids.slice()]);
      if (!ids.length) return null;
      let best = ids[0], bv = -1;
      for (const id of ids) { const v = FC[id].max * FC[id].hitPct; if (v > bv) { bv = v; best = id; } }
      return best;
    },
  };
}
// The fake MISS move (hitPct 0) draws accuracy and then always misses (the second test in resolve), so it is deterministic.

/** A state with units placed by hand (cells override createState's spawn). */
function stateWith(M, raw, units, cells, seed = 1) {
  // createState on an open grid of the same size (so spawning cannot fail), then the real terrain and hand-placed cells
  const st = M.sim.createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed, raw: open(raw.w, raw.h), anchors: { 0: 0, 1: raw.w * raw.h - 1 }, units });
  st.terrain = M.terrain.classifyGrid(raw);
  for (const u of st.units) if (cells[u.id] !== undefined) { u.cell = cells[u.id]; u.elev = u.cell >= 0 ? st.terrain.e[u.cell] : 0; }
  return st;
}
const U = (st, id) => st.units.find((u) => u.id === id);
const J = (v) => JSON.stringify(v);
const eq = (a, b) => J(a) === J(b);
function throwsCode(fn, code) { try { fn(); return 'no throw'; } catch (e) { return e && e.code === code ? true : 'threw ' + (e && (e.code || e.message)); } }

/* ============================================================================================ checks */

function buildChecks(M) {
  const C = [];
  const add = (name, fn) => C.push([name, fn]);
  const { terrain: T, reach: R, turn: TU, sim: S, ai: A } = M;
  const G = M.ai_tags, O = M.objective;

  // ---------------------------------------------------------------- terrain
  add('terrain-classes', () => {
    const t = T.classifyGrid(grid(['.gdSswWo#j']));
    const want = ['ground', 'grass', 'grass', 'sand', 'sand', 'water', 'water', 'water', 'wall', 'ground'];
    return eq(t.cls, want) || 'got ' + J(t.cls);
  });
  add('ledge-classify', () => {
    // a real ledge, a ledge at the border, a ledge with water beyond, a ledge with a wall before, 0x3a (no direction)
    const t = T.classifyGrid(grid(['.v.v.', '.v#..', '.wvv.', '..^..']));
    // (1,0) border -> wall; (3,0) border -> wall; (1,1): before (1,0) is c=1 -> wall
    const t2 = T.classifyGrid(grid(['...', '.v.', '...']));
    const t3 = T.classifyGrid(grid(['...', '.v.', '.w.']));
    const t4 = T.classifyGrid(grid(['.<.', '.>.', 'x.x']));
    const ok = t.cls[1] === 'wall' && t.cls[3] === 'wall' && t.cls[6] === 'wall' && t.cls[17] === 'wall' && t2.cls[4] === 'ledge' && t2.ledge[4] === 'down'
      && t3.cls[4] === 'wall' && t4.cls[1] === 'ledge' && t4.ledge[1] === 'left' && t4.cls[4] === 'ledge' && t4.ledge[4] === 'right' && t4.cls[6] === 'wall' && t4.cls[8] === 'wall';
    return ok || J({ t: t.cls, t2: t2.cls, t3: t3.cls, t4: t4.cls, l4: t4.ledge });
  });
  add('ledge-jump', () => {
    const t = T.classifyGrid(grid(['...', '...', '#v#', '...', 'g..']));
    const u = unit('P0');
    const a = T.stepTo(t, u, 4, 'down');          // (1,1) -> over (1,2) -> lands (1,3)
    const t2 = T.classifyGrid(grid(['...', '.v.', '.g.']));
    const b = T.stepTo(t2, u, 1, 'down');         // lands on grass: cost 2 + 1
    return (eq(a, { to: 10, cost: 2, elev: 3 }) && eq(b, { to: 7, cost: 3, elev: 3 })) || J({ a, b });
  });
  add('ledge-one-way', () => {
    const t = T.classifyGrid(grid(['...', '#v#', '...']));
    const u = unit('P0');
    const up = T.stepTo(t, u, 7, 'up');
    const t2 = T.classifyGrid(grid(['.<.', '.>.']));
    const l = T.stepTo(t2, u, 2, 'left'), lr = T.stepTo(t2, u, 0, 'right');
    const r = T.stepTo(t2, u, 3, 'right'), rl = T.stepTo(t2, u, 5, 'left');
    const side = T.stepTo(T.classifyGrid(grid(['...', '.v.', '...'])), u, 3, 'right');
    return (up === null && eq(l, { to: 0, cost: 2, elev: 3 }) && lr === null && eq(r, { to: 5, cost: 2, elev: 3 }) && rl === null && side === null) || J({ up, l, lr, r, rl, side });
  });
  add('ledge-needs-open-sides', () => {
    const t = T.classifyGrid(grid(['...', '.x.', '...', '.v.', '.w.']));
    const t2 = T.classifyGrid(grid(['w>.']));
    return (t.cls[4] === 'ledge' && t.cls[10] === 'wall' && t2.cls[1] === 'wall') || J([t.cls, t2.cls]);
  });
  add('water-access', () => {
    const t = T.classifyGrid(grid(['.w.W']));
    const land = unit('P0'), wat = unit('P1', { water: true }), surf = unit('P2', { surf: true }), fly = unit('P3', { flying: true });
    const r = [T.stepTo(t, land, 0, 'right'), T.stepTo(t, wat, 0, 'right'), T.stepTo(t, surf, 0, 'right'), T.stepTo(t, fly, 0, 'right'), T.stepTo(t, land, 2, 'right'), T.stepTo(t, surf, 2, 'right')];
    return (r[0] === null && eq(r[1], { to: 1, cost: 1, elev: 1 }) && eq(r[2], { to: 1, cost: 1, elev: 1 }) && eq(r[3], { to: 1, cost: 1, elev: 1 }) && r[4] === null && eq(r[5], { to: 3, cost: 1, elev: 3 })) || J(r);
  });
  add('elevation-rule', () => {
    const t = T.classifyGrid(grid(['.h.z.f.', 'w......']));
    const land = unit('P0'), fly = unit('P1', { flying: true }), wat = unit('P2', { water: true });
    const r = {
      up: T.stepTo(t, land, 0, 'right'),            // e3 -> e4: blocked
      down: T.stepTo(t, land, 2, 'left'),           // e3 -> e4: blocked
      fly: T.stepTo(t, fly, 0, 'right'),            // flying ignores elevation
      zeroIn: T.stepTo(t, land, 2, 'right'),        // into e0: allowed
      zeroOut: T.stepTo(t, land, 3, 'right'),       // out of e0: allowed
      fifIn: T.stepTo(t, land, 4, 'right'),         // into e15: allowed
      fifOut: T.stepTo(t, land, 5, 'right'),        // out of e15: allowed
      wleave: T.stepTo(t, wat, 7, 'right'),         // water e1 -> ground e3 for a water unit: allowed
      landUp: T.stepTo(t, land, 7, 'up'),           // land unit cannot be on water; check from ground into e3 water? n/a
    };
    const ok = r.up === null && r.down === null && eq(r.fly, { to: 1, cost: 1, elev: 4 }) && eq(r.zeroIn, { to: 3, cost: 1, elev: 0 })
      && eq(r.zeroOut, { to: 4, cost: 1, elev: 3 }) && eq(r.fifIn, { to: 5, cost: 1, elev: 15 }) && eq(r.fifOut, { to: 6, cost: 1, elev: 3 })
      && eq(r.wleave, { to: 8, cost: 1, elev: 3 });
    return ok || J(r);
  });
  add('can-stand', () => {
    const t = T.classifyGrid(grid(['.gsw#', '.v...', '.....']));
    const land = unit('P0'), wat = unit('P1', { water: true });
    const r = [0, 1, 2, 3, 4, 6].map((c) => T.canStand(t, land, c)).concat([T.canStand(t, wat, 3), T.canStand(t, land, -1), T.canStand(t, land, 15)]);
    return eq(r, [true, true, true, false, false, false, true, false, false]) || J(r);
  });
  add('grid-edges', () => {
    const t = T.classifyGrid(open(3, 3));
    const u = unit('P0');
    const r = [T.stepTo(t, u, 3, 'left'), T.stepTo(t, u, 2, 'right'), T.stepTo(t, u, 0, 'up'), T.stepTo(t, u, 6, 'down'), T.neighbor(5, 5, 5, 'left'), T.neighbor(5, 5, 4, 'right')];
    return eq(r, [null, null, null, null, -1, -1]) || J(r);
  });

  // ---------------------------------------------------------------- reach
  add('mov-formula', () => {
    const cases = [[{ baseSpe: 100 }, 5], [{ baseSpe: 99 }, 4], [{ baseSpe: 51 }, 4], [{ baseSpe: 50 }, 3], [{ baseSpe: 70, flying: true }, 5],
      [{ baseSpe: 45, flying: true }, 4], [{ baseSpe: 120, flying: true }, 6], [{ baseSpe: 43 }, 3], [{ baseSpe: 65 }, 4]];
    const got = cases.map(([o]) => R.movOf(unit('P0', o)));
    return eq(got, cases.map((c) => c[1])) || J(got);
  });
  add('reach-costs', () => {
    // 5x3, grass at (2,1); unit at (0,1) with MOV 4
    const raw = grid(['.....', '..g..', '.....']);
    const st = stateWith(M, raw, [unit('P0'), unit('F0')], { P0: 5, F0: 14 });
    const r = R.reach(st, 'P0');
    const want = { 6: 1, 7: 3, 8: 4, 2: 3, 3: 4, 4: -1, 9: -1, 12: 3, 13: 4 };
    const bad = Object.entries(want).filter(([c, v]) => r.cost[c] !== v);
    return !bad.length || J(bad.map(([c, v]) => [c, v, r.cost[c]]));
  });
  add('mov-budget', () => {
    const raw = open(9, 1);
    const st = stateWith(M, raw, [unit('P0'), unit('F0')], { P0: 0, F0: 8 });   // MOV 4
    const r = R.reach(st, 'P0');
    return (r.cost[4] === 4 && r.cost[5] === -1 && eq(r.stops, [0, 1, 2, 3, 4])) || J(r);
  });
  add('reach-tie-prev', () => {
    const st = stateWith(M, open(3, 3), [unit('P0'), unit('F0')], { P0: 0, F0: 8 });
    const r = R.reach(st, 'P0');
    return (r.prev[4] === 1 && r.prev[8] === -1 && eq(R.pathTo(r, 4), [0, 1, 4])) || J({ prev: r.prev });
  });
  add('reach-matches-reference', () => {
    const rnd = lcg(12345);
    const chars = '....gggsSSwWho#vvh<>z';
    for (let k = 0; k < 80; k++) {
      const w = 6 + rnd(4), h = 6 + rnd(4);
      const rows = [];
      for (let y = 0; y < h; y++) { let s = ''; for (let x = 0; x < w; x++) s += chars[rnd(chars.length)]; rows.push(s); }
      const raw = grid(rows);
      const t = T.classifyGrid(raw);
      const opts = [{}, { flying: true, baseSpe: 100 }, { water: true }, { baseSpe: 100 }][k % 4];
      const u = unit('P0', opts);
      const standable = [];
      for (let i = 0; i < w * h; i++) if (T.canStand(t, u, i)) standable.push(i);
      if (!standable.length) continue;
      const start = standable[rnd(standable.length)];          // anywhere, so index order and cost order disagree
      const others = [];
      for (let i = w * h - 1; i >= 0 && others.length < 3; i--) if (i !== start && T.canStand(t, u, i) && rnd(3) === 0) others.push(i);
      const units = [u, unit('P1'), unit('F0'), unit('F1')];
      const st = stateWith(M, raw, units, { P0: start, P1: others[0] ?? -1, F0: others[1] ?? -1, F1: others[2] ?? -1 });
      for (const x of st.units) if (x.cell < 0) x.alive = false;
      const r = R.reach(st, 'P0');
      // reference: Bellman-Ford relaxation over the same step rule and occupancy rule
      const n = w * h, cost = new Array(n).fill(-1), budget = R.movOf(u);
      const occ = {}; for (const x of st.units) if (x.alive && x.id !== 'P0') occ[x.cell] = x;
      cost[start] = 0;
      for (let changed = true; changed;) {
        changed = false;
        for (let c = 0; c < n; c++) {
          if (cost[c] < 0) continue;
          for (const d of T.DIRS) {
            const s = T.stepTo(t, u, c, d);
            if (!s) continue;
            const nc = cost[c] + s.cost;
            if (nc > budget) continue;
            if (occ[s.to] && occ[s.to].side !== 0) continue;
            if (cost[s.to] < 0 || nc < cost[s.to]) { cost[s.to] = nc; changed = true; }
          }
        }
      }
      const stops = []; for (let c = 0; c < n; c++) if (cost[c] >= 0 && !occ[c]) stops.push(c);
      if (!eq(r.cost, cost) || !eq(r.stops, stops)) return 'grid ' + k + ' ' + J(rows) + ' got ' + J(r.cost) + ' want ' + J(cost);
      for (const c of stops) { const p = R.pathTo(r, c); if (p[0] !== start || p[p.length - 1] !== c) return 'path ' + k + ' ' + c; }
    }
    return true;
  });
  add('enemy-blocks', () => {
    const st = stateWith(M, open(7, 1), [unit('P0'), unit('F0')], { P0: 0, F0: 2 });
    const r = R.reach(st, 'P0');
    return (r.cost[2] === -1 && r.cost[3] === -1 && eq(r.stops, [0, 1])) || J(r);
  });
  add('ally-pass-through', () => {
    const st = stateWith(M, open(7, 1), [unit('P0'), unit('P1'), unit('F0')], { P0: 0, P1: 2, F0: 6 });
    const r = R.reach(st, 'P0');
    return (r.cost[3] === 3 && r.cost[4] === 4 && eq(r.stops, [0, 1, 3, 4]) && eq(R.pathTo(r, 3), [0, 1, 2, 3])) || J(r);
  });
  add('path-to', () => {
    const st = stateWith(M, grid(['...', '#v#', '...', '...']), [unit('P0'), unit('F0')], { P0: 1, F0: 11 });
    const r = R.reach(st, 'P0');
    return (eq(R.pathTo(r, 10), [1, 7, 10]) && r.cost[10] === 3 && eq(R.pathTo(r, 4), []) && eq(R.pathTo(r, 1), [1])) || J({ c: r.cost, p: R.pathTo(r, 10) });
  });
  add('shape-cells', () => {
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE, MV.GUN, MV.QUAKE, MV.HARDEN, MV.GROWL] }), unit('F0')], { P0: 12, F0: 24 });
    const r = {
      contact: R.shapeCells(st, 'P0', 0, 12), ranged: R.shapeCells(st, 'P0', 1, 12), quake: R.shapeCells(st, 'P0', 2, 12),
      self: R.shapeCells(st, 'P0', 3, 12), off: R.shapeCells(st, 'P0', 4, 12), corner: R.shapeCells(st, 'P0', 1, 0), edge: R.shapeCells(st, 'P0', 0, 4),
      none: R.shapeCells(st, 'P0', 9, 12),
    };
    const ok = eq(r.contact, [7, 11, 13, 17]) && eq(r.ranged, [2, 6, 7, 8, 10, 11, 13, 14, 16, 17, 18, 22]) && eq(r.quake, [12]) && eq(r.self, [12])
      && eq(r.off, []) && eq(r.corner, [1, 2, 5, 6, 10]) && eq(r.edge, [3, 9]) && eq(r.none, []);
    return ok || J(r);
  });
  add('targets-order', () => {
    // LEAF (code 6) from 2 on primary F0 at 12; foes at 17 (down), 7 (up), 11 (left); ally P1 at 13 (right) is not hit
    const us = [unit('P0', { moves: [MV.LEAF, MV.GUN, MV.HARDEN, MV.GROWL] }), unit('P1'), unit('F0'), unit('F1'), unit('F2'), unit('F3')];
    const st = stateWith(M, open(5, 5), us, { P0: 2, P1: 13, F0: 12, F1: 11, F2: 7, F3: 17 });
    const r = { leaf: R.targetsOf(st, 'P0', 0, 2, 12), leafEmpty: R.targetsOf(st, 'P0', 0, 2, 6), gun: R.targetsOf(st, 'P0', 1, 2, 12),
      gunAlly: R.targetsOf(st, 'P0', 1, 2, 13), self: R.targetsOf(st, 'P0', 2, 2, 2), off: R.targetsOf(st, 'P0', 3, 2, 12) };
    return (eq(r.leaf, ['F0', 'F3', 'F2', 'F1']) && eq(r.leafEmpty, []) && eq(r.gun, ['F0']) && eq(r.gunAlly, []) && eq(r.self, ['P0']) && eq(r.off, [])) || J(r);
  });
  add('friendly-fire', () => {
    const us = [unit('P0', { moves: [MV.QUAKE] }), unit('P1'), unit('F0'), unit('F1')];
    const st = stateWith(M, open(5, 5), us, { P0: 12, P1: 7, F0: 17, F1: 11 });
    const t = R.targetsOf(st, 'P0', 0, 12, 12);
    return eq(t, ['F0', 'P1', 'F1']) || J(t);
  });
  add('spawn-order', () => {
    const t = T.classifyGrid(open(3, 3));
    const u = unit('P0');
    const a = R.spawnCells(t, u, 4, 5, []);
    const b = R.spawnCells(t, u, 4, 5, [7]);
    const c = R.spawnCells(T.classifyGrid(grid(['...', '.#.', '...'])), u, 4, 4, []);
    const tw = T.classifyGrid(grid(['.w.', '...']));
    const d = R.spawnCells(tw, u, 1, 3, []), e = R.spawnCells(tw, unit('P1', { water: true }), 1, 3, []);
    return (eq(a, [4, 7, 1, 3, 5]) && eq(b, [4, 1, 3, 5, 6]) && eq(c, [7, 1, 3, 5]) && eq(d, [4, 0, 2]) && eq(e, [1, 4, 0])) || J({ a, b, c, d, e });
  });

  // ---------------------------------------------------------------- turn
  add('turn-order-api', () => {
    const o = TU.turnOrder();
    let threw = false; try { TU.turnOrder('ct'); } catch { threw = true; }
    const st = { phase: 0, turn: 3, units: [{ id: 'P0', side: 0, alive: true, acted: false }, { id: 'F0', side: 1, alive: true, acted: false }] };
    const r = [o.kind, o.canAct(st, 'P0'), o.canAct(st, 'F0'), o.canAct(st, 'X'), o.phaseOver(st), o.advance(st), o.advance({ ...st, phase: 1 })];
    return (threw && eq(r, ['fe', true, false, false, false, { phase: 1, turn: 3 }, { phase: 0, turn: 4 }])) || J(r);
  });

  // ---------------------------------------------------------------- sim
  const fight = (st, unitId, move, target, cb) => S.step(st, { t: 'fight', unit: unitId, move, target }, cb);

  add('create-state', () => {
    const units = [unit('P0'), unit('P1'), unit('P2'), unit('F0'), unit('F1'), unit('F2')];
    const before = J(units);
    const st = S.createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed: 0x1234567, raw: open(5, 5), anchors: { 0: 12, 1: 17 }, units });
    const cells = st.units.map((u) => u.cell);
    // anchors 12 (2,2) and 17 (2,3): BFS order, skipping a cell with a unit directly above or below it (17 sits under 12, so the foes start on row 4)
    const ok = eq(cells, [12, 11, 13, 22, 21, 23]) && st.rng === 0x1234567 && st.seed === 0x1234567 && st.turn === 1 && st.phase === 0 && st.over === null
      && st.v === 1 && S.SIM_VERSION === 1 && J(units) === before && !('events' in st) && st.units.every((u) => u.alive && !u.moved && !u.acted && u.from === -1 && u.elev === 3);
    return ok || J({ cells, st: { ...st, terrain: 0, units: 0 } });
  });
  add('step-pure', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GUN] }), unit('F0', { moves: [MV.GUN] })], { P0: 12, F0: 13 });
    const before = J(st);
    const r1 = S.step(st, { t: 'move', unit: 'P0', to: 11 }, cb);
    const r2 = fight(r1.state, 'P0', 0, 13, cb);
    return (J(st) === before && r1.state !== st && U(r1.state, 'P0').cell === 11 && U(st, 'P0').cell === 12 && r2.events.length > 0) || 'input mutated';
  });
  add('move-cancel', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(7, 7), [unit('P0'), unit('P1'), unit('F0')], { P0: 24, P1: 0, F0: 48 });
    const a = S.step(st, { t: 'move', unit: 'P0', to: 26 }, cb);
    const again = throwsCode(() => S.step(a.state, { t: 'move', unit: 'P0', to: 25 }, cb), 'already-moved');
    const b = S.step(a.state, { t: 'cancel', unit: 'P0' }, cb);
    const notMoved = throwsCode(() => S.step(b.state, { t: 'cancel', unit: 'P0' }, cb), 'not-moved');
    const far = throwsCode(() => S.step(st, { t: 'move', unit: 'P0', to: 48 }, cb), 'unreachable');
    const ally = throwsCode(() => S.step(stateWith(M, open(7, 7), [unit('P0'), unit('P1'), unit('F0')], { P0: 24, P1: 25, F0: 48 }), { t: 'move', unit: 'P0', to: 25 }, cb), 'unreachable');
    const w = S.step(a.state, { t: 'wait', unit: 'P0' }, cb);
    const afterAct = throwsCode(() => S.step(w.state, { t: 'cancel', unit: 'P0' }, cb), 'already-acted');
    const ok = eq(a.events, [{ t: 'move', unit: 'P0', from: 24, to: 26, path: [24, 25, 26] }]) && U(a.state, 'P0').moved && U(a.state, 'P0').from === 24
      && again === true && eq(b.events, [{ t: 'cancel', unit: 'P0', to: 24 }]) && U(b.state, 'P0').cell === 24 && !U(b.state, 'P0').moved && U(b.state, 'P0').from === -1
      && notMoved === true && far === true && ally === true && afterAct === true;
    return ok || J({ a: a.events, again, b: b.events, notMoved, far, ally, afterAct });
  });
  add('errors', () => {
    const cb = fakeCombat();
    const p0 = unit('P0', { moves: [MV.TACKLE, MV.GROWL, mv(MV.GUN, { pp: 0 }), MV.GUN] });
    const st = stateWith(M, open(5, 5), [p0, unit('P1'), unit('F0'), unit('F1')], { P0: 12, P1: 0, F0: 13, F1: 24 });
    U(st, 'P1').alive = false; U(st, 'P1').cell = -1;
    const r = {
      phase: throwsCode(() => S.step(st, { t: 'wait', unit: 'F0' }, cb), 'not-your-phase'),
      noUnit: throwsCode(() => S.step(st, { t: 'wait', unit: 'Q9' }, cb), 'no-unit'),
      fainted: throwsCode(() => S.step(st, { t: 'wait', unit: 'P1' }, cb), 'fainted'),
      off: throwsCode(() => fight(st, 'P0', 1, 13, cb), 'move-off'),
      noMove: throwsCode(() => fight(st, 'P0', 7, 13, cb), 'move-off'),
      noPp: throwsCode(() => fight(st, 'P0', 2, 13, cb), 'no-pp'),
      badTarget: throwsCode(() => fight(st, 'P0', 0, 14, cb), 'bad-target'),
      noTargets: throwsCode(() => fight(st, 'P0', 3, 2, cb), 'no-targets'),
      badCmd: throwsCode(() => S.step(st, { t: 'dance' }, cb), 'bad-command'),
    };
    const w = S.step(st, { t: 'move', unit: 'P0', to: 11 }, cb);
    const acted = S.step(w.state, { t: 'wait', unit: 'P0' }, cb);
    r.acted = throwsCode(() => S.step(acted.state, { t: 'move', unit: 'P0', to: 10 }, cb), 'not-your-phase');   // phase passed (P1 fainted)
    r.codes = eq(S.ERROR_CODES.slice(0, 12), ['over', 'not-your-phase', 'no-unit', 'fainted', 'already-acted', 'already-moved', 'not-moved', 'unreachable', 'move-off', 'no-pp', 'bad-target', 'no-targets']);
    return Object.values(r).every((v) => v === true) || J(r);
  });
  add('rng-engine-lcg', () => {
    const a = { rng: 1 }, b = { rng: 0 };
    const x = S.rand(a, 65536), y = S.rand(b, 65536);
    const ref = lcg(0xdeadbeef), st = { rng: 0xdeadbeef };
    const seq = [], want = [];
    for (let i = 0; i < 50; i++) { seq.push(S.rand(st, 97)); want.push(ref(97)); }
    return (x === 0x41C6 && a.rng === 0x41C6AEE0 && y === 0 && b.rng === 0x6073 && eq(seq, want) && st.rng === ref.state()) || J({ x, y, a, b });
  });
  add('draw-order', () => {
    // P0 GUN (hit 90) on adjacent F0 (who has GUN): draws per target = acc 100, crit 24, roll 16; the counter the same after.
    const out = [];
    for (const seed of [1, 7, 99, 12345, 0xabcdef]) {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GUN] }), unit('F0', { moves: [MV.GUN] }), unit('F1')], { P0: 12, F0: 13, F1: 24 }, seed);
      const r = fight(st, 'P0', 0, 13, cb);
      const ref = lcg(seed), want = [], hits = [];
      for (let k = 0; k < 2; k++) {
        want.push(100);
        if (ref(100) < 90) { want.push(24); const crit = ref(24) === 0; want.push(16); hits.push([true, crit, ref(16)]); } else hits.push([false, false, -1]);
      }
      const ev = r.events.filter((e) => e.t === 'hit').map((e) => [e.hit, e.crit, e.roll]);
      if (!eq(cb.log.draws, want) || r.state.rng !== ref.state() || !eq(ev, hits)) return 'seed ' + seed + ' draws ' + J(cb.log.draws) + ' want ' + J(want) + ' ev ' + J(ev) + ' ' + J(hits);
      out.push(r.state.rng);
    }
    // a 100% move draws no accuracy; a miss draws nothing after accuracy; selfStat/move/wait draw nothing
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE, MV.MISS, MV.HARDEN] }), unit('P1'), unit('P2'), unit('F0', { moves: [MV.GROWL] }), unit('F1')], { P0: 12, P1: 0, P2: 4, F0: 13, F1: 24 });
    fight(st, 'P0', 0, 13, cb);
    const d1 = cb.log.draws.splice(0);
    fight(st, 'P0', 1, 13, cb);
    const d2 = cb.log.draws.splice(0);
    const h = fight(st, 'P0', 2, 12, cb);
    const mvd = S.step(st, { t: 'move', unit: 'P0', to: 11 }, cb);
    const wt = S.step(st, { t: 'wait', unit: 'P0' }, cb);
    return (eq(d1, [24, 16]) && eq(d2, [100]) && cb.log.draws.length === 0 && h.state.rng === st.rng && mvd.state.rng === st.rng && wt.state.rng === st.rng) || J({ d1, d2, d3: cb.log.draws });
  });
  add('damage-cap-faint', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.BIG] }), unit('P1'), unit('F0', { hp: 40 }), unit('F1')], { P0: 12, P1: 0, F0: 13, F1: 24 });
    const r = fight(st, 'P0', 0, 13, cb);
    const f = U(r.state, 'F0');
    const hit = r.events[0];
    return (hit.t === 'hit' && hit.damage === 40 && hit.hp === 0 && eq(r.events[1], { t: 'faint', unit: 'F0' }) && !f.alive && f.cell === -1 && f.hp === 0 && r.events.length === 2) || J(r.events);
  });
  add('pp-once-per-use', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.LEAF] }), unit('F0'), unit('F1'), unit('F2')], { P0: 2, F0: 12, F1: 13, F2: 24 });
    const r = fight(st, 'P0', 0, 12, cb);
    const hits = r.events.filter((e) => e.t === 'hit' && !e.counter);
    return (U(r.state, 'P0').moves[0].pp === 9 && hits.length === 2 && hits.every((e) => e.pp === 9)) || J({ pp: U(r.state, 'P0').moves[0].pp, ev: r.events });
  });
  add('counter-basic', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1'), unit('F0', { moves: [MV.GROWL, MV.TACKLE] }), unit('F1')], { P0: 12, P1: 0, F0: 13, F1: 24 });
    const r = fight(st, 'P0', 0, 13, cb);
    const hits = r.events.filter((e) => e.t === 'hit');
    return (hits.length === 2 && hits[0].unit === 'P0' && !hits[0].counter && hits[1].unit === 'F0' && hits[1].target === 'P0' && hits[1].counter && hits[1].move === MV.TACKLE
      && eq(cb.log.picks, [['F0', 'P0', [MV.TACKLE]]]) && U(r.state, 'P0').hp === 100 - hits[1].damage && U(r.state, 'P0').acted && !U(r.state, 'F0').acted) || J({ ev: r.events, picks: cb.log.picks });
  });
  add('counter-range', () => {
    const cb = fakeCombat();
    // P0 GUN from distance 2: F0 has only TACKLE (contact) -> no counter; F1 has GUN -> counter at distance 2
    const st = stateWith(M, open(7, 7), [unit('P0', { moves: [MV.GUN] }), unit('P1', { moves: [MV.GUN] }), unit('F0', { moves: [MV.TACKLE] }), unit('F1', { moves: [MV.GUN] })], { P0: 0, P1: 6, F0: 2, F1: 20 });
    const a = fight(st, 'P0', 0, 2, cb).events.filter((e) => e.t === 'hit');
    const b = fight(st, 'P1', 0, 20, cb).events.filter((e) => e.t === 'hit');
    return (a.length === 1 && b.length === 2 && b[1].counter && b[1].unit === 'F1') || J({ a, b });
  });
  add('counter-pp', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1', { moves: [MV.TACKLE] }), unit('F0', { moves: [MV.TACKLE] }), unit('F1', { moves: [mv(MV.TACKLE, { pp: 0 })] })], { P0: 12, P1: 0, F0: 13, F1: 1 });
    const r = fight(st, 'P0', 0, 13, cb);
    const r2 = fight(r.state, 'P1', 0, 1, cb);
    const n2 = r2.events.filter((e) => e.t === 'hit').length;
    const hits = r.events.filter((e) => e.t === 'hit');
    return (U(r.state, 'F0').moves[0].pp === 9 && hits[1].pp === 9 && hits.length === 2 && n2 === 1) || J({ ev: r.events, n2 });
  });
  add('counter-faints-attacker', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { hp: 5, moves: [MV.TACKLE] }), unit('F0', { moves: [MV.BIG] })], { P0: 12, F0: 13 });
    const r = fight(st, 'P0', 0, 13, cb);
    const t = r.events.map((e) => e.t);
    return (eq(t, ['hit', 'hit', 'faint', 'over']) && r.events[1].damage === 5 && eq(r.state.over, { winner: 1 })) || J(r.events);
  });
  add('counter-primary-only', () => {
    const cb = fakeCombat();
    // LEAF on F0 (primary, no damaging move) with F1 (GUN, in range of P0) adjacent: no counter at all
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.LEAF] }), unit('F0', { moves: [MV.GROWL] }), unit('F1', { moves: [MV.GUN] })], { P0: 2, F0: 12, F1: 7 });
    const r = fight(st, 'P0', 0, 12, cb);
    const hits = r.events.filter((e) => e.t === 'hit');
    // and the other way round: primary F1 counters
    const r2 = fight(st, 'P0', 0, 7, cb);
    const h2 = r2.events.filter((e) => e.t === 'hit');
    return (hits.length === 2 && hits.every((e) => !e.counter) && h2.length === 3 && h2[2].counter && h2[2].unit === 'F1') || J({ hits, h2 });
  });
  add('no-counter-code11', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.QUAKE] }), unit('F0', { moves: [MV.TACKLE] }), unit('F1')], { P0: 12, F0: 13, F1: 24 });
    const r = fight(st, 'P0', 0, 12, cb);
    const hits = r.events.filter((e) => e.t === 'hit');
    return (hits.length === 1 && hits[0].target === 'F0' && cb.log.picks.length === 0) || J(r.events);
  });
  add('counter-code11-reach', () => {
    const cb = fakeCombat();
    // F0's only damaging move is QUAKE (code 11): it counters an adjacent attacker, hitting the attacker only (not P1, also adjacent)
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1'), unit('F0', { moves: [MV.QUAKE] })], { P0: 12, P1: 18, F0: 13 });
    const r = fight(st, 'P0', 0, 13, cb);
    const hits = r.events.filter((e) => e.t === 'hit');
    return (hits.length === 2 && hits[1].counter && hits[1].target === 'P0' && U(r.state, 'P1').hp === 100) || J(r.events);
  });
  add('no-counter-when-fainted', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.BIG] }), unit('P1'), unit('F0', { hp: 30, moves: [MV.TACKLE] }), unit('F1')], { P0: 0, P1: 12, F0: 1, F1: 24 });
    // P0 on cell 0 kills F0 on cell 1: a fainted unit's cell is -1, whose contact shape would wrongly contain cell 0
    const r = fight(st, 'P0', 0, 1, cb);
    return (eq(r.events.map((e) => e.t), ['hit', 'faint']) && cb.log.picks.length === 0) || J(r.events);
  });
  add('selfstat', () => {
    const cb = fakeCombat();
    const harden2 = mv(MV.HARDEN, { self: { def: 1, atk: -1 } });
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [harden2], stages: { def: 6, atk: -5 } }), unit('P1', { moves: [MV.HARDEN], stages: { def: 5 } }), unit('F0')], { P0: 12, P1: 0, F0: 24 });
    const r = fight(st, 'P0', 0, 12, cb);
    const r2 = fight(r.state, 'P1', 0, 0, cb);
    const ok = eq(r.events, [{ t: 'stat', unit: 'P0', move: MV.HARDEN, stat: 'atk', delta: -1, stage: -6, pp: 9 }, { t: 'stat', unit: 'P0', move: MV.HARDEN, stat: 'def', delta: 0, stage: 6, pp: 9 }])
      && eq(r2.events.slice(0, 1), [{ t: 'stat', unit: 'P1', move: MV.HARDEN, stat: 'def', delta: 1, stage: 6, pp: 9 }]) && U(r2.state, 'P0').stages.atk === -6;
    return ok || J({ a: r.events, b: r2.events });
  });
  add('win-lose', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.BIG] }), unit('F0', { hp: 40 })], { P0: 12, F0: 13 });
    const w = fight(st, 'P0', 0, 13, cb);
    const over = throwsCode(() => S.step(w.state, { t: 'wait', unit: 'P0' }, cb), 'over');
    // lose: foe phase, F0 BIG on the last player unit
    const st2 = stateWith(M, open(5, 5), [unit('P0', { hp: 20, moves: [MV.GROWL] }), unit('F0', { moves: [MV.BIG] })], { P0: 12, F0: 13 });
    const p = S.step(st2, { t: 'end' }, cb);
    const l = fight(p.state, 'F0', 0, 12, cb);
    return (eq(w.events.map((e) => e.t), ['hit', 'faint', 'over']) && eq(w.events[2], { t: 'over', winner: 0 }) && eq(w.state.over, { winner: 0 }) && over === true
      && eq(l.events.slice(-1), [{ t: 'over', winner: 1 }]) && eq(l.state.over, { winner: 1 })) || J({ w: w.events, l: l.events, over });
  });
  add('phase-cycle', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0'), unit('P1'), unit('F0'), unit('F1')], { P0: 0, P1: 1, F0: 23, F1: 24 });
    const a = S.step(st, { t: 'move', unit: 'P0', to: 5 }, cb);
    const b = S.step(a.state, { t: 'wait', unit: 'P0' }, cb);
    const c = S.step(b.state, { t: 'wait', unit: 'P1' }, cb);
    const d = S.step(c.state, { t: 'wait', unit: 'F0' }, cb);
    const e = S.step(d.state, { t: 'wait', unit: 'F1' }, cb);
    const p0 = U(e.state, 'P0');
    const ok = eq(b.events, [{ t: 'wait', unit: 'P0' }]) && b.state.phase === 0 && eq(c.events, [{ t: 'wait', unit: 'P1' }, { t: 'phase', side: 1, turn: 1 }])
      && c.state.phase === 1 && c.state.turn === 1 && eq(e.events.slice(-1), [{ t: 'phase', side: 0, turn: 2 }]) && e.state.turn === 2 && e.state.phase === 0
      && !p0.acted && !p0.moved && p0.from === -1 && p0.cell === 5 && U(e.state, 'F0').acted;
    return ok || J({ b: b.events, c: c.events, e: e.events, p0 });
  });
  add('end-command', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0'), unit('P1'), unit('P2'), unit('F0')], { P0: 0, P1: 1, P2: 2, F0: 24 });
    U(st, 'P2').alive = false; U(st, 'P2').cell = -1;
    const a = S.step(st, { t: 'wait', unit: 'P0' }, cb);
    const b = S.step(a.state, { t: 'end' }, cb);
    return eq(b.events, [{ t: 'wait', unit: 'P1' }, { t: 'phase', side: 1, turn: 1 }]) || J(b.events);
  });
  add('hash-vector', () => {
    const r = [S.fnv1a(''), S.fnv1a('a'), S.fnv1a('foobar')];
    return eq(r, ['811c9dc5', 'e40c292c', 'bf9cf968']) || J(r);
  });
  add('hash-canonical', () => {
    const c = S.canonicalJSON({ b: [2, 1, { z: 1, y: 2 }], a: { d: 1, c: null } });
    const h1 = S.hash({ b: 1, a: 2 }), h2 = S.hash({ a: 2, b: 1 });
    return (c === '{"a":{"c":null,"d":1},"b":[2,1,{"y":2,"z":1}]}' && h1 === h2 && h1 === S.fnv1a('{"a":2,"b":1}') && /^[0-9a-f]{8}$/.test(h1)) || J({ c, h1, h2 });
  });
  add('replay-determinism', () => {
    const raw = grid(['.........', '...g.g...', '..#...#..', '.........', '...ggg...', '.........', '.........']);
    const pp = (id) => mv(id, { pp: 40, maxPp: 40 });
    const mk = () => [unit('P0', { moves: [pp(MV.GUN), pp(MV.TACKLE)] }), unit('P1', { moves: [pp(MV.LEAF)] }), unit('P2', { moves: [pp(MV.TACKLE)], baseSpe: 100 }),
      unit('F0', { moves: [pp(MV.GUN)], flying: true }), unit('F1', { moves: [pp(MV.TACKLE), pp(MV.GUN)] }), unit('F2', { moves: [pp(MV.LEAF)] })];
    const play = (seed) => {
      const cb = fakeCombat();
      const ai = A.createFoeAi({ seed: 5 });
      let st = S.createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed, raw, anchors: { 0: 58, 1: 4 }, units: mk() });
      const commands = [];
      const run = (c) => { const r = S.step(st, c, cb); st = r.state; commands.push(c); };
      for (let guard = 0; guard < 5000 && !st.over; guard++) {
        if (st.phase === 1) { for (const c of ai.nextCommands(st, cb)) { if (st.over) break; run(c); } continue; }
        const u = st.units.find((x) => x.side === 0 && x.alive && (!x.acted || (x.canto | 0) > 0));
        if (u.acted) { run({ t: 'wait', unit: u.id }); continue; }            // (rules version 3: a unit that acted where it stood keeps its MOV; it waits)
        // the scripted player: move toward the nearest foe as far as reach allows, then fight with move 0 if a target exists
        const r = R.reach(st, u.id);
        const foes = st.units.filter((x) => x.side === 1 && x.alive);
        const dist = (c) => Math.min(...foes.map((f) => Math.abs((c % raw.w) - (f.cell % raw.w)) + Math.abs(((c / raw.w) | 0) - ((f.cell / raw.w) | 0))));
        let best = u.cell; for (const c of r.stops) if (dist(c) < dist(best)) best = c;
        if (best !== u.cell) run({ t: 'move', unit: u.id, to: best });
        let did = false;
        if (U(st, u.id).moves[0].pp > 0) for (const tc of R.shapeCells(st, u.id, 0, U(st, u.id).cell)) if (R.targetsOf(st, u.id, 0, U(st, u.id).cell, tc).length) { run({ t: 'fight', unit: u.id, move: 0, target: tc }); did = true; break; }
        if (!did) run({ t: 'wait', unit: u.id });
      }
      return { st, commands };
    };
    const g = play(0xC0FFEE);
    if (!g.st.over) return 'game did not finish';
    const r1 = S.replay({ feat: ['act'], seed: 0xC0FFEE, raw, anchors: { 0: 58, 1: 4 }, units: mk(), commands: g.commands }, fakeCombat());
    const r2 = S.replay({ feat: ['act'], seed: 0xC0FFEE, raw, anchors: { 0: 58, 1: 4 }, units: mk(), commands: g.commands }, fakeCombat());
    const r3 = S.replay({ feat: ['act'], seed: 0xC0FFEF, raw, anchors: { 0: 58, 1: 4 }, units: mk(), commands: g.commands.slice(0, 4) }, fakeCombat());
    const r4 = S.replay({ feat: ['act'], seed: 0xC0FFEE, raw, anchors: { 0: 58, 1: 4 }, units: mk(), commands: g.commands.slice(0, 4) }, fakeCombat());
    const ok = r1.hash === r2.hash && r1.hash === S.hash(g.st) && eq(r1.events, r2.events) && r3.hash !== r4.hash && g.commands.length > 10
      && r1.events.some((e) => e.t === 'hit' && e.counter) && r1.events.some((e) => e.t === 'phase');
    return ok || J({ h1: r1.hash, h2: r2.hash, live: S.hash(g.st), n: g.commands.length });
  });

  // ---------------------------------------------------------------- foe_ai
  const foeTurn = (st, cb) => S.step(st, { t: 'end' }, cb).state;   // pass the player phase
  add('ai-score-exact', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1', { hp: 7, moves: [MV.GROWL] }), unit('P2', { hp: 5, moves: [MV.TACKLE] }), unit('F0', { moves: [MV.TACKLE, MV.GUN] })], { P0: 11, P1: 13, P2: 17, F0: 12 });
    const a = A.scoreCandidate(st, U(st, 'F0'), 0, 12, 11, cb);   // TACKLE on P0: exp 900, no KO, counter TACKLE 900
    const b = A.scoreCandidate(st, U(st, 'F0'), 1, 12, 13, cb);   // GUN on P1 (hp 7): exp floor(12*90/2)=540, KO 50*90
    const c = A.scoreCandidate(st, U(st, 'F0'), 0, 12, 7, cb);    // empty cell
    const d = A.scoreCandidate(st, U(st, 'F0'), 0, 12, 17, cb);   // TACKLE on P2 (hp 5): exp 900 >= 500, so no counter estimate; KO 5000
    // (rules version 3) the KO bonus is max(50, target max HP) x hit chance x the share of rolls that kill: GUN 5..7 on hp 7 kills 1 roll in 3
    // -> 50 x 90 / 3 = 1500; TACKLE 8..10 on hp 5 always kills -> 5000. `death`: P0's counter (8..10) cannot knock F0 (100 HP) out -> 0
    return (eq(a, { score: 0, exp: 900, ko: 0, counter: 900, death: 0 }) && eq(b, { score: 540 + 1500, exp: 540, ko: 1500, counter: 0, death: 0 }) && c === null
      && eq(d, { score: 5900, exp: 900, ko: 5000, counter: 0, death: 0 })) || J({ a, b, c, d });
  });
  add('ai-ko-bonus', () => {
    const cb = fakeCombat();
    // P1 (lower cell) at full HP, P0 KO-able; both adjacent to F0's start, neither can counter
    const st = foeTurn(stateWith(M, open(5, 5), [unit('P0', { hp: 9, moves: [MV.GROWL] }), unit('P1', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.TACKLE], baseSpe: 40 })], { P0: 13, P1: 11, F0: 12 }), cb);
    const cmds = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    // [genre:ai] focus fire (ai_tags.js) would also pick the hurt P0 on an equal score, so the KO bonus is read off the score itself too
    const ko = A.scoreCandidate(st, U(st, 'F0'), 0, 8, 13, cb).ko;
    return (ko > 0 && eq(cmds, [{ t: 'move', unit: 'F0', to: 8 }, { t: 'fight', unit: 'F0', move: 0, target: 13 }])) || J({ cmds, ko });
  });
  add('ai-counter-penalty', () => {
    const cb = fakeCombat();
    // P1 (lower cell) can counter with TACKLE, P0 cannot: F0 hits P0
    const st = foeTurn(stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('P1', { moves: [MV.TACKLE] }), unit('F0', { moves: [MV.TACKLE], baseSpe: 40 })], { P0: 13, P1: 11, F0: 12 }), cb);
    const cmds = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    return eq(cmds, [{ t: 'move', unit: 'F0', to: 8 }, { t: 'fight', unit: 'F0', move: 0, target: 13 }]) || J(cmds);
  });
  add('ai-friendly-fire', () => {
    const cb = fakeCombat();
    // QUAKE (code 11): from 12 it hits P0 (17) and ally F1 (7); from 22 it hits P0 only. MOV 3 (baseSpe 40).
    const st = foeTurn(stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.QUAKE], baseSpe: 40 }), unit('F1', { moves: [MV.GROWL] })], { P0: 17, F0: 12, F1: 7 }), cb);
    const cmds = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    const okScore = A.scoreCandidate(st, U(st, 'F0'), 0, 12, 12, cb);
    return (eq(okScore, { score: 0, exp: 0, ko: 0, counter: 0, death: 0 }) && eq(cmds, [{ t: 'move', unit: 'F0', to: 16 }, { t: 'fight', unit: 'F0', move: 0, target: 16 }])) || J({ cmds, okScore });
  });
  add('ai-tie-break', () => {
    const cb = fakeCombat();
    // two identical targets with equal scores from many stops: lowest stop, then lowest move index, then lowest target cell
    const st = foeTurn(stateWith(M, open(7, 7), [unit('P0', { moves: [MV.GROWL] }), unit('P1', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.TACKLE, MV.BITE], baseSpe: 40 })], { P0: 23, P1: 25, F0: 24 }), cb);
    const cmds = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    // stops of F0 (MOV 3) start at cell 3; the lowest stop with a target in contact range is 16 (above P0 at 23)
    return eq(cmds, [{ t: 'move', unit: 'F0', to: 16 }, { t: 'fight', unit: 'F0', move: 0, target: 23 }]) || J(cmds);
  });
  add('ai-approach', () => {
    const cb = fakeCombat();
    const st = foeTurn(stateWith(M, open(12, 1), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.TACKLE] })], { P0: 11, F0: 0 }), cb);
    const a = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    // 2-D: two stops equally near the player; the lower cell wins
    const st2 = foeTurn(stateWith(M, open(9, 9), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.TACKLE], baseSpe: 40 })], { P0: 80, F0: 0 }), cb);
    const b = A.createFoeAi({ seed: 1 }).nextCommands(st2, cb);
    // b: MOV 3 from 0: stops at distance 3 are 3, 11, 19, 27 -> all 13 from cell 80 (8,8): lowest = 3
    return (eq(a, [{ t: 'move', unit: 'F0', to: 4 }, { t: 'wait', unit: 'F0' }]) && eq(b, [{ t: 'move', unit: 'F0', to: 3 }, { t: 'wait', unit: 'F0' }])) || J({ a, b });
  });
  add('ai-approach-ledge', () => {
    // a one-way ledge (south) at (0,3) between the player (0,0) and the foe (0,6); the way round is column x=2. The foe must head round, not into
    // the dead end under the ledge (it can jump down a ledge, never climb one), and from that dead end it must walk back out.
    const cb = fakeCombat();
    const raw = grid(['...', '.#.', '.#.', 'v#.', '.#.', '.#.', '...']);
    const st = foeTurn(stateWith(M, raw, [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.TACKLE] })], { P0: 0, F0: 18 }), cb);
    const a = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    const st2 = JSON.parse(JSON.stringify(st)); U(st2, 'F0').cell = 12;
    const b = A.createFoeAi({ seed: 1 }).nextCommands(st2, cb);
    return (eq(a, [{ t: 'move', unit: 'F0', to: 14 }, { t: 'wait', unit: 'F0' }]) && eq(b, [{ t: 'move', unit: 'F0', to: 20 }, { t: 'wait', unit: 'F0' }])) || J({ a, b });
  });
  add('ai-end', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0'), unit('F0')], { P0: 0, F0: 24 });
    const ai = A.createFoeAi({ seed: 1 });
    const inPlayer = ai.nextCommands(st, cb);
    const s1 = foeTurn(st, cb);
    const s2 = JSON.parse(JSON.stringify(s1)); U(s2, 'F0').acted = true;
    return (eq(inPlayer, []) && eq(ai.nextCommands(s2, cb), [{ t: 'end' }])) || J({ inPlayer });
  });
  add('ai-rng-untouched', () => {
    const cb = fakeCombat();
    const st = foeTurn(stateWith(M, open(7, 7), [unit('P0', { moves: [MV.TACKLE] }), unit('P1', { moves: [MV.GUN] }), unit('F0', { moves: [MV.GUN, MV.TACKLE] }), unit('F1', { moves: [MV.LEAF] })], { P0: 10, P1: 30, F0: 24, F1: 40 }), cb);
    const before = J(st);
    const a = A.createFoeAi({ seed: 77 }), b = A.createFoeAi({ seed: 77 });
    const s0 = a.rng.state();
    const ca = a.nextCommands(st, cb), cbb = b.nextCommands(st, cb);
    return (eq(ca, cbb) && a.rng.state() === s0 && J(st) === before && cb.log.resolves.length === 0 && ca.length > 0) || J({ ca, cbb });
  });
  add('ai-selfstat', () => {
    // (rules version 3) a foe whose only move raises its own stat (Kakuna, Metapod: Harden) uses it where it stands until the stat is +2, then walks
    const cb = fakeCombat();
    const st = foeTurn(stateWith(M, open(9, 1), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.HARDEN] })], { P0: 8, F0: 0 }), cb);
    const a = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    const st2 = JSON.parse(JSON.stringify(st)); U(st2, 'F0').stages.def = 2;
    const b = A.createFoeAi({ seed: 1 }).nextCommands(st2, cb);
    return (eq(a, [{ t: 'fight', unit: 'F0', move: 0, target: 0 }]) && eq(b, [{ t: 'move', unit: 'F0', to: 4 }, { t: 'wait', unit: 'F0' }])) || J({ a, b });
  });
  add('ai-skips-no-pp', () => {
    const cb = fakeCombat();
    const st = foeTurn(stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [mv(MV.BIG, { pp: 0 }), MV.TACKLE], baseSpe: 40 })], { P0: 13, F0: 12 }), cb);
    const cmds = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    return eq(cmds, [{ t: 'move', unit: 'F0', to: 8 }, { t: 'fight', unit: 'F0', move: 1, target: 13 }]) || J(cmds);
  });

  // ---------------------------------------------------------------- rules version 3 (RULES.md "A turn", "Speed", "Counter", "Moves")
  add('act-then-move', () => {
    const cb = fakeCombat();
    // P0 acts where it stands: it keeps its whole MOV (4), may move after, and that move ends it; a second move is refused
    const st = stateWith(M, open(7, 7), [unit('P0', { moves: [MV.TACKLE] }), unit('P1', { moves: [MV.TACKLE] }), unit('P2', { moves: [MV.TACKLE], flying: true }), unit('F0', { moves: [MV.GROWL] }), unit('F1', { moves: [MV.GROWL] })], { P0: 24, P1: 0, P2: 6, F0: 25, F1: 48 });
    const a = fight(st, 'P0', 0, 25, cb);
    const p0 = U(a.state, 'P0');
    const okA = p0.acted && p0.canto === 4 && R.reach(a.state, 'P0').stops.includes(20) && !R.reach(a.state, 'P0').stops.includes(19 - 7 - 7);
    const b = S.step(a.state, { t: 'move', unit: 'P0', to: 10 }, cb);
    const okB = U(b.state, 'P0').cell === 10 && U(b.state, 'P0').canto === 0 && b.events.some((e) => e.t === 'move' && e.canto) && throwsCode(() => S.step(b.state, { t: 'move', unit: 'P0', to: 17 }, cb), 'already-acted') === true;
    // P1 moves, then acts: no MOV left (not a flier, base Speed below 100); the flier P2 moves, acts, and keeps Canter 2
    const c = S.step(S.step(b.state, { t: 'move', unit: 'P1', to: 1 }, cb).state, { t: 'wait', unit: 'P1' }, cb);
    const d1 = S.step(c.state, { t: 'move', unit: 'P2', to: 5 }, cb);
    const okC = U(c.state, 'P1').canto === 0;
    const d2 = S.step(d1.state, { t: 'wait', unit: 'P2' }, cb);
    const okD = d2.state.phase === 1;
    // a flier that moved then fought: Canter 2
    const st2 = stateWith(M, open(7, 7), [unit('P0', { moves: [MV.TACKLE], flying: true }), unit('P1'), unit('F0', { moves: [MV.GROWL] })], { P0: 22, P1: 0, F0: 25 });
    const e = fight(S.step(st2, { t: 'move', unit: 'P0', to: 24 }, cb).state, 'P0', 0, 25, cb);
    const okE = U(e.state, 'P0').canto === 2 && Math.max(...R.reach(e.state, 'P0').stops.map((x) => Math.abs((x % 7) - 3) + Math.abs(((x / 7) | 0) - 3))) === 2;
    // the rules of version 1 (plain): no MOV after acting
    const st3 = stateWith(M, open(7, 7), [unit('P0', { moves: [MV.TACKLE] }), unit('F0', { moves: [MV.GROWL] })], { P0: 24, F0: 25 }); st3.plain = 1;
    const f = fight(st3, 'P0', 0, 25, cb);
    const okF = !U(f.state, 'P0').canto && f.state.phase === 1;
    return (okA && okB && okC && okD && okE && okF) || J({ okA, okB, okC, okD, okE, okF, ev: e.events });
  });
  add('counter-status-gate', () => {
    // asleep / frozen: no counter (a 'cant' line, no draw); paralysis stops it 1 in 4 and confusion hits itself 33 in 100, on state.rng
    const out = [];
    for (const st0 of [1, 4]) {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1'), unit('F0', { moves: [MV.TACKLE] })], { P0: 12, P1: 0, F0: 13 });
      U(st, 'F0').st = st0; U(st, 'F0').sc = 3;
      const r = fight(st, 'P0', 0, 13, cb);
      out.push(!r.events.some((e) => e.t === 'hit' && e.counter) && r.events.some((e) => e.t === 'cant' && e.unit === 'F0' && e.counter) && eq(cb.log.draws, [24, 16]));
    }
    let par = [0, 0], conf = [0, 0];
    for (const seed of Array.from({ length: 160 }, (_, i) => Math.imul(i + 3, 0x2545F491) >>> 0)) {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1'), unit('F0', { moves: [MV.TACKLE] })], { P0: 12, P1: 0, F0: 13 }, seed);
      U(st, 'F0').st = 5;
      const r = fight(st, 'P0', 0, 13, cb);
      const d = drawsOf(seed, [24, 16, 4]);
      const stopped = r.events.some((e) => e.t === 'cant' && e.why === 'par');
      if (stopped !== (d[2] === 0)) return 'par seed ' + seed + ' ' + J(r.events);
      par[stopped ? 1 : 0]++;
      const cb2 = fakeCombat();
      const s2 = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1'), unit('F0', { moves: [MV.TACKLE] })], { P0: 12, P1: 0, F0: 13 }, seed);
      U(s2, 'F0').conf = 3;
      const r2 = fight(s2, 'P0', 0, 13, cb2);
      const d2 = drawsOf(seed, [24, 16, 100]);
      const self = r2.events.some((e) => e.t === 'confhit' && e.unit === 'F0');
      if (self !== (d2[2] < 33) || self === r2.events.some((e) => e.t === 'hit' && e.counter)) return 'conf seed ' + seed;
      conf[self ? 1 : 0]++;
    }
    return (out.every(Boolean) && par[0] > 0 && par[1] > 0 && conf[0] > 0 && conf[1] > 0) || J({ out, par, conf });
  });
  add('follow-up', () => {
    // effective Speed at least 1.5x the other's: the attacker strikes again after the counter; a faster defender counters twice
    const cb = fakeCombat();
    const fast = (id, o = {}) => { const u = unit(id, o); u.stats.spe = 15; return u; };
    const st = stateWith(M, open(5, 5), [fast('P0', { moves: [MV.TACKLE] }), unit('P1'), unit('F0', { moves: [MV.TACKLE] })], { P0: 12, P1: 0, F0: 13 });
    const a = fight(st, 'P0', 0, 13, cb).events.filter((e) => e.t === 'hit').map((e) => e.unit + (e.counter ? 'c' : ''));
    const st2 = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1'), fast('F0', { moves: [MV.TACKLE] })], { P0: 12, P1: 0, F0: 13 });
    const b = fight(st2, 'P0', 0, 13, fakeCombat()).events.filter((e) => e.t === 'hit').map((e) => e.unit + (e.counter ? 'c' : ''));
    const st3 = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1'), unit('F0', { moves: [MV.TACKLE] })], { P0: 12, P1: 0, F0: 13 });
    U(st3, 'P0').stats.spe = 14;                                         // 14 < 15: no follow-up
    const c = fight(st3, 'P0', 0, 13, fakeCombat()).events.filter((e) => e.t === 'hit').length;
    // a Speed stage counts: +1 stage x1.5 makes 10 -> 15
    const st4 = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1'), unit('F0', { moves: [MV.TACKLE] })], { P0: 12, P1: 0, F0: 13 });
    U(st4, 'P0').stages.spe = 1;
    const d = fight(st4, 'P0', 0, 13, fakeCombat()).events.filter((e) => e.t === 'hit').length;
    return (eq(a, ['P0', 'F0c', 'P0']) && eq(b, ['P0', 'F0c', 'F0c']) && c === 2 && d === 3) || J({ a, b, c, d });
  });
  add('mov-stages', () => {
    const u = unit('P0');
    const at = (sg) => R.movOf({ ...u, stages: { ...u.stages, spe: sg } }, { plain: 0, feat: ['act'] /* [act] */ });
    const r = [at(0), at(1), at(2), at(4), at(-1), at(-2), at(-6)];
    const plain = R.movOf({ ...u, stages: { ...u.stages, spe: 2 } }, { plain: 1 });
    return (eq(r, [4, 4, 5, 6, 3, 2, 1]) && plain === 4) || J({ r, plain });
  });
  add('ranges-v3', () => {
    const st = stateWith(M, open(9, 9), [unit('P0', { moves: [MV.SHOUT, MV.GUN, MV.TACKLE] }), unit('F0')], { P0: 40, F0: 0 });
    const far = (k) => Math.max(...R.shapeCells(st, 'P0', k, 40).map((c) => Math.abs((c % 9) - 4) + Math.abs(((c / 9) | 0) - 4)));
    const a = [far(0), far(1), far(2)];
    const st2 = JSON.parse(JSON.stringify(st)); st2.plain = 1;
    const b = Math.max(...R.shapeCells(st2, 'P0', 0, 40).map((c) => Math.abs((c % 9) - 4) + Math.abs(((c / 9) | 0) - 4)));
    return (eq(a, [3, 2, 1]) && b === 2 && eq(R.rangeOf({ kind: 'status', contact: false }), [1, 3])) || J({ a, b });
  });
  add('grid-moves', () => {
    const res = {};
    // multi-strike: N from the engine's 35/35/15/15 draw (first), then each strike's crit + roll; one 'hits' event
    {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.MULTI] }), unit('P1'), unit('F0', { moves: [MV.GROWL] })], { P0: 12, P1: 0, F0: 13 }, 7);
      const r = fight(st, 'P0', 0, 13, cb);
      const d = lcg(7)(100), n = d < 35 ? 2 : d < 70 ? 3 : d < 85 ? 4 : 5;
      res.multi = r.events.filter((e) => e.t === 'hit').length === n && r.events.some((e) => e.t === 'hits' && e.n === n) && U(r.state, 'F0').hp === 100 - 3 * n;
    }
    // recharge: the user loses its next phase
    {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.BEAM] }), unit('F0', { moves: [MV.GROWL] })], { P0: 12, F0: 13 });
      let r = fight(st, 'P0', 0, 13, cb);
      r = S.step(r.state, { t: 'wait', unit: 'P0' }, cb);
      r = S.step(r.state, { t: 'end' }, cb);
      res.recharge = r.events.some((e) => e.t === 'cant' && e.unit === 'P0' && e.why === 'recharge') && !U(r.state, 'P0').lock;
    }
    // self-KO, crash on a miss
    {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.BOOM] }), unit('P1'), unit('F0', { moves: [MV.GROWL] })], { P0: 12, P1: 0, F0: 13 });
      const r = fight(st, 'P0', 0, 12, cb);
      res.selfko = !U(r.state, 'P0').alive && U(r.state, 'F0').hp === 70;
      const st2 = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.JUMP] }), unit('P1'), unit('F0', { moves: [MV.GROWL] })], { P0: 12, P1: 0, F0: 13 });
      const r2 = fight(st2, 'P0', 0, 13, fakeCombat());
      res.crash = U(r2.state, 'P0').hp === 50 && r2.events.some((e) => e.t === 'recoil' && e.why === 'crash');
    }
    // Fake Out: the first action only; Protect blocks the attack and its counter; a second Protect in a row fails
    {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.FAKE, MV.TACKLE] }), unit('F0', { moves: [MV.TACKLE] })], { P0: 12, F0: 13 });
      const before = R.shapeCells(st, 'P0', 0, 12).length;
      const r = fight(st, 'P0', 0, 13, cb);
      res.fakeout = before > 0 && R.shapeCells(r.state, 'P0', 0, 12).length === 0 && R.shapeCells(r.state, 'P0', 1, 12).length > 0 && !r.events.some((e) => e.t === 'hit' && e.counter);
      const st2 = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.PROTECT, MV.TACKLE] }), unit('F0', { moves: [MV.TACKLE] })], { P0: 12, F0: 13 });
      let p = fight(st2, 'P0', 0, 12, cb);
      p = S.step(p.state, { t: 'wait', unit: 'P0' }, cb);
      const hit = S.step(p.state, { t: 'fight', unit: 'F0', move: 0, target: 12 }, cb);
      res.protect = U(hit.state, 'P0').hp === 100 && hit.events.some((e) => e.t === 'guarded') && !hit.events.some((e) => e.t === 'hit' && e.counter);
      let q = S.step(S.step(hit.state, { t: 'wait', unit: 'F0' }, cb).state, { t: 'end' }, cb);
      q = S.step(q.state, { t: 'end' }, cb);   // (back to the player: the guard has worn off)
      res.protectOff = !U(q.state, 'P0').guard;
      const again = fight(q.state, 'P0', 0, 12, cb);                   // (its last action was Protect: a second one in a row fails)
      res.protect2 = again.events.some((e) => e.t === 'fail' && e.unit === 'P0') && !U(again.state, 'P0').guard;
    }
    // heal; Endure
    {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { hp: 30, maxHp: 100, moves: [MV.RECOVER] }), unit('F0')], { P0: 12, F0: 0 });
      const r = fight(st, 'P0', 0, 12, cb);
      res.heal = U(r.state, 'P0').hp === 80;
      const st2 = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.BIG] }), unit('P1'), unit('F0', { hp: 20, moves: [MV.GROWL] })], { P0: 12, P1: 0, F0: 13 });
      U(st2, 'F0').guard = 'endure';
      const r2 = fight(st2, 'P0', 0, 13, cb);
      res.endure = U(r2.state, 'F0').hp === 1 && r2.events.some((e) => e.t === 'endure');
    }
    // Future Sight: rolled now, lands at the start of the user's side's next phase
    {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.FUTURE] }), unit('F0', { moves: [MV.GROWL] })], { P0: 12, F0: 14 });
      let r = fight(st, 'P0', 0, 14, cb);
      const now = U(r.state, 'F0').hp;
      r = S.step(r.state, { t: 'wait', unit: 'P0' }, cb);
      r = S.step(r.state, { t: 'end' }, cb);
      res.future = now === 100 && U(r.state, 'F0').hp === 88 && r.events.some((e) => e.t === 'hit' && e.later);
    }
    // U-turn: after moving AND hitting, the user keeps its whole MOV
    {
      const cb = fakeCombat();
      const st = stateWith(M, open(7, 7), [unit('P0', { moves: [MV.UTURN] }), unit('F0', { moves: [MV.GROWL] })], { P0: 22, F0: 25 });
      const r = fight(S.step(st, { t: 'move', unit: 'P0', to: 24 }, cb).state, 'P0', 0, 25, cb);
      res.uturn = U(r.state, 'P0').canto === 4;
    }
    // Focus Punch fails once the user took damage since its own phase; Sucker Punch fails on a target that cannot strike back
    {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.FOCUS, MV.SUCKER] }), unit('P1'), unit('F0', { moves: [MV.GROWL] })], { P0: 12, P1: 0, F0: 13 });
      U(st, 'P0').hurt = 1;
      const r = fight(st, 'P0', 0, 13, cb);
      const r2 = fight(stateWith(M, open(5, 5), [unit('P0', { moves: [MV.FOCUS, MV.SUCKER] }), unit('P1'), unit('F0', { moves: [MV.GROWL] })], { P0: 12, P1: 0, F0: 13 }), 'P0', 1, 13, cb);
      const r3 = fight(stateWith(M, open(5, 5), [unit('P0', { moves: [MV.FOCUS, MV.SUCKER] }), unit('P1'), unit('F0', { moves: [MV.TACKLE] })], { P0: 12, P1: 0, F0: 13 }), 'P0', 1, 13, cb);
      res.focus = U(r.state, 'F0').hp === 100 && r.events.some((e) => e.t === 'cant' && e.why === 'focus');
      res.sucker = U(r2.state, 'F0').hp === 100 && U(r3.state, 'F0').hp === 93;
    }
    return Object.values(res).every(Boolean) || J(res);
  });
  add('guard-equip', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE, MV.GUN] }), unit('P1'), unit('F0', { moves: [MV.TACKLE] })], { P0: 12, P1: 0, F0: 13 });
    const g = S.step(st, { t: 'guard', unit: 'P0' }, cb);
    const okG = U(g.state, 'P0').guard === 'guard' && U(g.state, 'P0').acted && !U(g.state, 'P0').canto;
    // "counter with": P0 strikes back with GUN (move 1) though TACKLE scores higher; equipping is not an action
    const e = S.step(st, { t: 'equip', unit: 'P0', move: 1 }, cb);
    const okE = !U(e.state, 'P0').acted && U(e.state, 'P0').ctr === 1;
    let f = S.step(S.step(e.state, { t: 'end' }, cb).state, { t: 'fight', unit: 'F0', move: 0, target: 12 }, cb);
    const ctr = f.events.find((x) => x.t === 'hit' && x.counter);
    const plainSt = JSON.parse(JSON.stringify(st)); plainSt.plain = 1;
    return (okG && okE && ctr && ctr.move === MV.GUN && throwsCode(() => S.step(plainSt, { t: 'guard', unit: 'P0' }, cb), 'bad-command') === true) || J({ okG, okE, ev: f.events });
  });
  add('ai-death-term', () => {
    // F0 (10 HP) next to P0 whose counter BIG (50..60) would knock it out: it does not attack; below a third of its HP it pulls back out of reach
    const cb = fakeCombat();
    const st = foeTurn(stateWith(M, open(15, 1), [unit('P0', { moves: [MV.BIG] }), unit('F0', { hp: 10, maxHp: 40, moves: [MV.TACKLE], baseSpe: 100, flying: true })], { P0: 3, F0: 4 }), cb);
    const cmds = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    const sc = A.scoreCandidate(st, U(st, 'F0'), 0, 4, 3, cb);
    // P0 (MOV 4, contact) strikes up to cell 8; F0 (MOV 6) reaches 10: it pulls back to 9
    return (sc.death > 0 && sc.score < 0 && eq(cmds, [{ t: 'move', unit: 'F0', to: 9 }, { t: 'wait', unit: 'F0' }])) || J({ cmds, sc });
  });
  add('ai-stat-drop', () => {
    // a foe whose only move lowers a stat (Leer, Growl, String Shot) uses it (version 2 never did)
    const cb = fakeCombat();
    const st = foeTurn(stateWith(M, open(9, 1), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.SHOUT] })], { P0: 2, F0: 6 }), cb);
    const cmds = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    return (cmds.some((c) => c.t === 'fight' && c.move === 0)) || J(cmds);
  });
  add('zone-wake-boss', () => {
    // a ZONE party far from everyone wakes by itself on turn 4; the boss is the party's highest level (ties: the later member)
    const st = stateWith(M, open(30, 1), [unit('P0', { moves: [MV.TACKLE] }), unit('F0', { moves: [MV.TACKLE] })], { P0: 0, F0: 29 });
    U(st, 'F0').trainer = 0;
    const tags = { trainers: ['zone'] };
    const t1 = G.stance(st, U(st, 'F0'), tags).mode;
    const st4 = JSON.parse(JSON.stringify(st)); st4.turn = 4;
    const t4 = G.stance(st4, U(st4, 'F0'), tags).mode;
    const us = [{ side: 1, trainer: 0, id: 'F0', level: 9 }, { side: 1, trainer: 0, id: 'F1', level: 12 }, { side: 1, trainer: 0, id: 'F2', level: 12 }, { side: 1, trainer: 0, id: 'F3', level: 7 }];
    const boss = O.resolve({ kind: 'boss', trainer: 0 }, us).unit;
    return (t1 === 'hold' && t4 === 'charge' && boss === 'F2') || J({ t1, t4, boss });
  });

  // ---------------------------------------------------------------- status.js (secondary effects, status moves, upkeep, berries)
  const D = (st, id) => S.rand.bind(null, st);
  const drawsOf = (seed, ns) => { const ref = lcg(seed); return ns.map((n) => ref(n)); };
  const endPhase = (st, cb) => S.step(st, { t: 'end' }, cb);
  const SEEDS = Array.from({ length: 24 }, (_, i) => Math.imul(i + 1, 0x9E3779B1) >>> 0);   // spread seeds (neighbouring small seeds give correlated first draws)
  add('sec-status', () => {
    // STING (poison, chance 0 = always): the hit draws crit and roll, the secondary draws nothing; the target is poisoned
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.STING] }), unit('P1'), unit('F0', { moves: [MV.GROWL] }), unit('F1')], { P0: 12, P1: 0, F0: 13, F1: 24 }, 5);
    const r = fight(st, 'P0', 0, 13, cb);
    const a = eq(cb.log.draws, [24, 16]) && U(r.state, 'F0').st === 2 && r.events.some((e) => e.t === 'status' && e.unit === 'F0' && e.st === 2 && e.by === 'P0');
    // STING30: chance 30 draws rand(100) after the roll; the self +1 Attack always happens (chance 0) and draws nothing
    const out = [];
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const cb2 = fakeCombat();
      const s2 = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.STING30] }), unit('P1'), unit('F0', { moves: [MV.GROWL] }), unit('F1')], { P0: 12, P1: 0, F0: 13, F1: 24 }, seed);
      const r2 = fight(s2, 'P0', 0, 13, cb2);
      const d = drawsOf(seed, [24, 16, 100]);
      const want = d[2] < 30 ? 2 : 0;
      if (!eq(cb2.log.draws, [24, 16]) || U(r2.state, 'F0').st !== want || U(r2.state, 'P0').stages.atk !== 1 || r2.state.rng !== lcg(seed).state() && false) return 'seed ' + seed + ' ' + J(r2.events);
      const ref = lcg(seed); ref(24); ref(16); ref(100);
      if (r2.state.rng !== ref.state()) return 'rng seed ' + seed;
      out.push(want);
    }
    return (a && out.includes(2) && out.includes(0)) || J({ a, ev: r.events, out });
  });
  add('sec-immune-already', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.STING] }), unit('P1', { moves: [MV.STING] }), unit('F0', { moves: [MV.GROWL] }), unit('F1', { moves: [MV.GROWL] })], { P0: 12, P1: 6, F0: 13, F1: 7 });
    U(st, 'F0').immune = [2, 6];
    U(st, 'F1').st = 3;
    const r = fight(st, 'P0', 0, 13, cb), r2 = fight(r.state, 'P1', 0, 7, cb);
    return (U(r2.state, 'F0').st === 0 && U(r2.state, 'F1').st === 3 && !r2.events.some((e) => e.t === 'status') && !r.events.some((e) => e.t === 'status')) || J({ a: r.events, b: r2.events });
  });
  add('status-move', () => {
    // POWDER (sleep, 75%): accuracy rand(100), then on a hit the sleep counter 1 + rand(3); no counter answers it
    const res = [];
    for (const seed of SEEDS) {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.POWDER] }), unit('P1'), unit('F0', { moves: [MV.GUN] }), unit('F1')], { P0: 12, P1: 0, F0: 14, F1: 24 }, seed);
      const r = fight(st, 'P0', 0, 14, cb);
      const ref = lcg(seed), hit = ref(100) < 75, sc = hit ? 1 + ref(3) : 0;
      const f = U(r.state, 'F0');
      if (r.state.rng !== ref.state() || f.st !== (hit ? 1 : 0) || f.sc !== sc || r.events.some((e) => e.t === 'hit') || U(r.state, 'P0').moves[0].pp !== 9) return 'seed ' + seed + ' ' + J(r.events);
      if (r.events[0].t !== 'smove' || (hit ? !r.events.some((e) => e.t === 'status' && e.st === 1) : !r.events.some((e) => e.t === 'miss'))) return 'events ' + J(r.events);
      res.push(hit);
    }
    return (res.includes(true) && res.includes(false)) || J(res);
  });
  add('status-move-fails', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.WAVE] }), unit('P1', { moves: [MV.RAY] }), unit('F0'), unit('F1')], { P0: 12, P1: 6, F0: 13, F1: 7 });
    U(st, 'F0').immune = [5]; U(st, 'F1').conf = 2;
    const r = fight(st, 'P0', 0, 13, cb), r2 = fight(r.state, 'P1', 0, 7, cb);
    const ok = cb.log.draws.length === 0 && r.state.rng === st.rng && eq(r.events.filter((e) => e.t === 'fail'), [{ t: 'fail', unit: 'F0', why: 'immune', st: 5 }])
      && eq(r2.events.filter((e) => e.t === 'fail'), [{ t: 'fail', unit: 'F1', why: 'already', st: -1 }]);
    return ok || J({ a: r.events, b: r2.events });
  });
  add('status-move-stats', () => {
    // LEER (code 6, foe def -1, 100%): the primary and the foes around it, no draw, no counter
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.LEER] }), unit('F0', { moves: [MV.GUN] }), unit('F1', { moves: [MV.GUN] })], { P0: 12, F0: 14, F1: 19 });
    const r = fight(st, 'P0', 0, 14, cb);
    const stat = r.events.filter((e) => e.t === 'stat').map((e) => [e.unit, e.stat, e.delta, e.by]);
    return (eq(stat, [['F0', 'def', -1, 'P0'], ['F1', 'def', -1, 'P0']]) && cb.log.draws.length === 0 && !r.events.some((e) => e.t === 'hit')) || J(r.events);
  });
  add('flinch', () => {
    // (rules version 3) FANG always flinches the foe it hits: the flinch costs F0 the COUNTER of that exchange (the attacker moved first), never
    // its next phase; a counter hit never flinches
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.FANG] }), unit('F0', { moves: [MV.FANG] })], { P0: 12, F0: 13 });
    const r = fight(st, 'P0', 0, 13, cb);
    const counter = r.events.some((e) => e.t === 'hit' && e.counter);
    const cant = r.events.filter((e) => e.t === 'cant').map((e) => [e.unit, e.why, !!e.counter]);
    const w = S.step(r.state, { t: 'wait', unit: 'P0' }, cb);                 // (P0 acted where it stood: it keeps its MOV until it waits)
    const ph = w.events.filter((e) => e.t === 'phase').map((e) => [e.side, e.turn]);
    const cant2 = w.events.filter((e) => e.t === 'cant');
    return (!counter && U(r.state, 'F0').flinch === 0 && eq(cant, [['F0', 'flinch', true]]) && r.state.phase === 0 && eq(ph, [[1, 1]]) && !cant2.length && w.state.phase === 1) || J({ ev: r.events, w: w.events });
  });
  add('upkeep-sleep', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.GROWL] })], { P0: 0, F0: 24 });
    U(st, 'F0').st = 1; U(st, 'F0').sc = 2;
    const a = endPhase(st, cb), b = endPhase(a.state, cb), c = endPhase(b.state, cb);
    const k = (r) => r.events.filter((e) => e.t === 'cant' || e.t === 'wake').map((e) => e.t + ':' + (e.why || ''));
    const ok = eq(k(a), ['cant:slp']) && U(a.state, 'F0').sc === 1 && a.state.phase === 0 && eq(k(b), ['cant:slp']) && U(b.state, 'F0').sc === 0
      && eq(k(c), ['wake:']) && U(c.state, 'F0').st === 0 && c.state.phase === 1 && !U(c.state, 'F0').acted && cb.log.draws.length === 0;
    return ok || J({ a: a.events, b: b.events, c: c.events });
  });
  add('upkeep-residual', () => {
    const cb = fakeCombat();
    const mk = (st0, sc, hp) => { const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.GROWL], hp, maxHp: 100 }), unit('F1', { moves: [MV.GROWL] })], { P0: 0, F0: 24, F1: 20 }); U(st, 'F0').st = st0; U(st, 'F0').sc = sc; return st; };
    const hurt = (r) => r.events.filter((e) => e.t === 'hurt').map((e) => [e.unit, e.st, e.damage, e.hp]);
    const psn = endPhase(mk(2, 0, 100), cb), tox = endPhase(mk(6, 1, 100), cb), brn = endPhase(mk(3, 0, 100), cb), fbt = endPhase(mk(7, 0, 100), cb);
    const tox2 = endPhase(endPhase(tox.state, cb).state, cb);
    const ko = endPhase(mk(2, 0, 5), cb);
    const ok = eq(hurt(psn), [['F0', 2, 12, 88]]) && eq(hurt(tox), [['F0', 6, 6, 94]]) && U(tox.state, 'F0').sc === 2 && eq(hurt(tox2), [['F0', 6, 12, 82]])
      && eq(hurt(brn), [['F0', 3, 6, 94]]) && eq(hurt(fbt), [['F0', 7, 6, 94]])
      && eq(hurt(ko), [['F0', 2, 5, 0]]) && ko.events.some((e) => e.t === 'faint' && e.unit === 'F0') && !U(ko.state, 'F0').alive && U(ko.state, 'F0').cell === -1;
    // the last foe fainting from poison ends the stage at once, the player winning
    const st1 = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.GROWL], hp: 3, maxHp: 100 })], { P0: 0, F0: 24 });
    U(st1, 'F0').st = 2;
    const over = endPhase(st1, cb);
    return (ok && eq(over.state.over, { winner: 0 }) && over.events[over.events.length - 1].t === 'over') || J({ psn: psn.events, tox: tox.events, tox2: tox2.events, ko: ko.events, over: over.events });
  });
  add('upkeep-para-conf', () => {
    const res = [];
    for (const seed of SEEDS) {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.GROWL] }), unit('F1', { moves: [MV.GROWL] })], { P0: 0, F0: 24, F1: 20 }, seed);
      const withPara = (seed & 1) === 1;                   // (half the runs without the paralysis draw first: consecutive draws of this LCG are correlated)
      if (withPara) U(st, 'F0').st = 5;
      U(st, 'F1').conf = 3;
      const r = endPhase(st, cb);
      const ref = lcg(seed), para = withPara ? ref(4) === 0 : false, selfHit = ref(100) < 33, roll = selfHit ? ref(16) : -1;
      const f0 = U(r.state, 'F0'), f1 = U(r.state, 'F1');
      if (r.state.rng !== ref.state() || f0.acted !== para || f1.conf !== 2 || f1.acted !== selfHit || (selfHit ? f1.hp !== 93 || !eq(cb.log.selfHits, [roll]) : f1.hp !== 100)) return 'seed ' + seed + ' ' + J(r.events);
      res.push([para, selfHit]);
    }
    // confusion ends when its counter reaches 0 (no draw that phase)
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.GROWL] })], { P0: 0, F0: 24 });
    U(st, 'F0').conf = 1;
    const e = endPhase(st, cb);
    return (res.some((x) => x[0]) && res.some((x) => !x[0]) && res.some((x) => x[1]) && res.some((x) => !x[1]) && e.events.some((x) => x.t === 'confend') && e.state.rng === st.rng) || J(res);
  });
  add('upkeep-freeze', () => {
    const res = [];
    for (const seed of SEEDS) {
      const cb = fakeCombat();
      const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.GROWL] })], { P0: 0, F0: 24 }, seed);
      U(st, 'F0').st = 4;
      const r = endPhase(st, cb);
      const thaw = lcg(seed)(5) === 0;
      if (U(r.state, 'F0').st !== (thaw ? 0 : 4) || r.events.some((e) => e.t === 'thaw') !== thaw) return 'seed ' + seed + ' ' + J(r.events);
      res.push(thaw);
    }
    return (res.includes(true) && res.includes(false)) || J(res);
  });
  add('all-asleep-passes', () => {
    // every foe unable to act: the foe phase passes straight back to the player (turn 2)
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.GROWL] })], { P0: 0, F0: 24 });
    U(st, 'F0').st = 1; U(st, 'F0').sc = 3;
    const r = endPhase(st, cb);
    return (r.state.phase === 0 && r.state.turn === 2 && eq(r.events.filter((e) => e.t === 'phase').map((e) => [e.side, e.turn]), [[1, 1], [0, 2]])) || J(r.events);
  });
  add('drain-recoil', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.SAP], hp: 50, maxHp: 100 }), unit('P1', { moves: [MV.RAM] }), unit('F0', { moves: [MV.GROWL] }), unit('F1', { moves: [MV.GROWL] })], { P0: 12, P1: 6, F0: 14, F1: 7 });
    const r = fight(st, 'P0', 0, 14, cb), r2 = fight(r.state, 'P1', 0, 7, cb);
    const heal = r.events.filter((e) => e.t === 'heal'), rec = r2.events.filter((e) => e.t === 'recoil');
    return (eq(heal, [{ t: 'heal', unit: 'P0', why: 'drain', from: 'F0', amount: 3, hp: 53 }]) && eq(rec, [{ t: 'recoil', unit: 'P1', damage: 2, hp: 98 }]) && U(r2.state, 'P1').hp === 98) || J({ a: r.events, b: r2.events });
  });
  add('berries', () => {
    const cb = fakeCombat();
    const st = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.TACKLE] }), unit('P1', { moves: [MV.STING] }), unit('F0', { moves: [MV.GROWL], hp: 20, maxHp: 30 }), unit('F1', { moves: [MV.GROWL] })], { P0: 12, P1: 6, F0: 13, F1: 7 });
    U(st, 'F0').berry = { heal: 10 }; U(st, 'F0').item = 99;
    U(st, 'F1').berry = { cures: [2, 6] }; U(st, 'F1').item = 98;
    const r = fight(st, 'P0', 0, 13, cb);
    const hit = r.events.find((e) => e.t === 'hit'), heal = r.events.find((e) => e.t === 'heal');
    const r2 = fight(r.state, 'P1', 0, 7, cb);
    const cure = r2.events.find((e) => e.t === 'cure');
    const ok = heal && heal.item === 99 && heal.amount === 10 && U(r.state, 'F0').hp === hit.hp + 10 && U(r.state, 'F0').berry === null && U(r.state, 'F0').item === 0
      && cure && cure.st === 2 && cure.item === 98 && U(r2.state, 'F1').st === 0 && U(r2.state, 'F1').berry === null;
    // a berry above half HP is kept
    const st2 = stateWith(M, open(5, 5), [unit('P0', { moves: [MV.SAP] }), unit('F0', { moves: [MV.GROWL], hp: 30, maxHp: 30 })], { P0: 12, F0: 13 });
    U(st2, 'F0').berry = { heal: 10 };
    const r3 = fight(st2, 'P0', 0, 13, cb);
    return (ok && !r3.events.some((e) => e.t === 'heal' && e.unit === 'F0') && U(r3.state, 'F0').berry !== null) || J({ a: r.events, b: r2.events, c: r3.events });
  });
  add('ai-status', () => {
    const cb = fakeCombat();
    // no damaging move: F0 paralyses the adjacent P0 (WAVE), and once P0 is paralysed it has nothing worth doing (approach + wait)
    const st = foeTurn(stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.GROWL, MV.WAVE], baseSpe: 40 })], { P0: 13, F0: 12 }), cb);
    const a = A.createFoeAi({ seed: 1 }).nextCommands(st, cb);
    const st2 = JSON.parse(JSON.stringify(st)); U(st2, 'P0').st = 5;
    const b = A.createFoeAi({ seed: 1 }).nextCommands(st2, cb);
    // a KO beats a status; on a healthy target the status (100 * 35 * 90 / 100 = 3150) beats a 900 hit
    const st3 = foeTurn(stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL], hp: 9 }), unit('F0', { moves: [MV.TACKLE, MV.WAVE], baseSpe: 40 })], { P0: 13, F0: 12 }), cb);
    const c = A.createFoeAi({ seed: 1 }).nextCommands(st3, cb);
    const st4 = foeTurn(stateWith(M, open(5, 5), [unit('P0', { moves: [MV.GROWL] }), unit('F0', { moves: [MV.TACKLE, MV.WAVE], baseSpe: 40 })], { P0: 13, F0: 12 }), cb);
    const d = A.createFoeAi({ seed: 1 }).nextCommands(st4, cb);
    const sc = A.scoreStatus(st4, U(st4, 'F0'), 1, 12, 13, cb);
    const ok = a.length && a[a.length - 1].t === 'fight' && a[a.length - 1].move === 1 && a[a.length - 1].target === 13 && b[b.length - 1].t === 'wait'
      && c[c.length - 1].t === 'fight' && c[c.length - 1].move === 0 && d[d.length - 1].t === 'fight' && d[d.length - 1].move === 1 && eq(sc, { score: 3150 });
    return ok || J({ a, b, c, d, sc });
  });
  add('status-replay', () => {
    const raw = open(7, 5);
    const pp = (id) => mv(id, { pp: 40, maxPp: 40 });
    const mk = () => [unit('P0', { moves: [pp(MV.POWDER), pp(MV.STING30)] }), unit('P1', { moves: [pp(MV.SAP)] }), unit('F0', { moves: [pp(MV.FANG), pp(MV.WAVE)] }), unit('F1', { moves: [pp(MV.RAY), pp(MV.TACKLE)] })];
    const cb = fakeCombat();
    const ai = A.createFoeAi({ seed: 3 });
    let st = S.createState({ feat: ['act'] /* [act] the rule feature these rules are */, seed: 0xBEEF, raw, anchors: { 0: 0, 1: 34 }, units: mk() });
    const commands = [];
    const run = (c) => { st = S.step(st, c, cb).state; commands.push(c); };
    for (let guard = 0; guard < 3000 && !st.over; guard++) {
      if (st.phase === 1) { const cs = ai.nextCommands(st, cb); for (const c of cs) { if (st.over) break; run(c); } continue; }
      const u = st.units.find((x) => x.side === 0 && x.alive && !x.acted);
      if (!u) { run({ t: 'end' }); continue; }
      let did = false;
      for (let k = 0; k < u.moves.length && !did; k++) for (const tc of R.shapeCells(st, u.id, k, u.cell)) if (R.targetsOf(st, u.id, k, u.cell, tc).length) { run({ t: 'fight', unit: u.id, move: (k + st.turn) % u.moves.length === k ? k : k, target: tc }); did = true; break; }
      if (!did) { const r = R.reach(st, u.id); const foe = st.units.find((x) => x.side === 1 && x.alive); let best = u.cell; const d = (c) => Math.abs((c % 7) - (foe.cell % 7)) + Math.abs(((c / 7) | 0) - ((foe.cell / 7) | 0)); for (const c of r.stops) if (d(c) < d(best)) best = c; if (best !== u.cell) run({ t: 'move', unit: u.id, to: best }); run({ t: 'wait', unit: u.id }); }
    }
    const r1 = S.replay({ feat: ['act'], seed: 0xBEEF, raw, anchors: { 0: 0, 1: 34 }, units: mk(), commands }, fakeCombat());
    const r2 = S.replay({ feat: ['act'], seed: 0xBEEF, raw, anchors: { 0: 0, 1: 34 }, units: mk(), commands }, fakeCombat());
    const kinds = new Set(r1.events.map((e) => e.t));
    return (st.over && r1.hash === r2.hash && r1.hash === S.hash(st) && eq(r1.events, r2.events) && kinds.has('status') && kinds.has('smove')) || J({ over: st.over, n: commands.length, kinds: [...kinds] });
  });
  return C;
}

async function runChecks(dir, only) {
  const M = await loadCore(dir);
  const res = new Map();
  for (const [name, fn] of buildChecks(M)) {
    if (only && name !== only) continue;
    let r;
    try { r = fn(); } catch (e) { r = 'threw ' + (e && e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : e); }
    res.set(name, r === true ? { ok: true } : { ok: false, detail: String(r).slice(0, 400) });
  }
  return res;
}

/* ============================================================================================ mutants */

// [name, file, exact snippet, replacement, named check that must fail]
export const MUTANTS = [
  ['T01 grass cost 2 -> 1', 'terrain.js', 'COST = Object.freeze({ ground: 1, grass: 2,', 'COST = Object.freeze({ ground: 1, grass: 1,', 'reach-costs'],
  ['T02 0x17 classed as water (the Step 0 correction reverted)', 'terrain.js', 'MB_WATER = Object.freeze([0x10, 0x15]);', 'MB_WATER = Object.freeze([0x10, 0x15, 0x17]);', 'terrain-classes'],
  ['T03 elevation 1 is not water', 'terrain.js', 'return raw.e[i] === 1 || MB_WATER.indexOf(raw.b[i]) >= 0;', 'return MB_WATER.indexOf(raw.b[i]) >= 0;', 'terrain-classes'],
  ['T04 0x06 classed as sand (the Step 0 correction reverted)', 'terrain.js', 'MB_GRASS = Object.freeze([0x02, 0x03, 0x06, 0x07]);', 'MB_GRASS = Object.freeze([0x02, 0x03, 0x07]);', 'terrain-classes'],
  ['T05 a ledge can be climbed the wrong way', 'terrain.js', 'if (terrain.ledge[n] !== dir) return null;', 'if (!terrain.ledge[n]) return null;', 'ledge-one-way'],
  ['T06 the ledge jump costs no extra', 'terrain.js', 'return { to: m, cost: COST[cls[m]] + 1, elev: e[m] };', 'return { to: m, cost: COST[cls[m]], elev: e[m] };', 'ledge-jump'],
  ['T07 a ledge needs no open non-water sides', 'terrain.js', ' && !isWaterRaw(raw, before) && !isWaterRaw(raw, beyond);', ';', 'ledge-needs-open-sides'],
  ['T08 land units may enter water', 'terrain.js', 'if (!mayWater(unit)) return null;', '', 'water-access'],
  ['T09 Surf does not give water access', 'terrain.js', 'return !!(t.flying || t.water || t.surf);', 'return !!(t.flying || t.water);', 'water-access'],
  ['T10 the elevation rule is ignored', 'terrain.js', 'if (!flying && !leavingWater && !elevOk(e[from], e[n])) return null;', 'if (false) return null;', 'elevation-rule'],
  ['T11 elevation 15 is not a wildcard', 'terrain.js', 'return e1 === 0 || e1 === 15 || e0 === 0 || e0 === 15 || e1 === e0;', 'return e1 === 0 || e0 === 0 || e1 === e0;', 'elevation-rule'],
  ['T12 leaving water does not pass the elevation rule', 'terrain.js', 'const leavingWater = cls[from] === CLASS.WATER && mayWater(unit);', 'const leavingWater = false;', 'elevation-rule'],
  ['T13 neighbours wrap around the row', 'terrain.js', 'if (x < 0 || y < 0 || x >= w || y >= h) return -1;', 'if (y < 0 || y >= h || y * w + x < 0) return -1;', 'grid-edges'],
  ['T14 flying units obey the elevation rule', 'terrain.js', "const flying = !!(unit && unit.traits && unit.traits.flying);", 'const flying = false;', 'elevation-rule'],
  ['R01 Speed 100 does not add MOV', 'reach.js', 'if (unit.baseSpe >= 100) m += 1;', 'if (unit.baseSpe > 100) m += 1;', 'mov-formula'],
  ['R02 no MOV bonus for Flying', 'reach.js', 'if (unit.traits && unit.traits.flying) m += 1;', '', 'mov-formula'],
  ['R03 Speed 50 does not cost MOV', 'reach.js', 'if (unit.baseSpe <= 50) m -= 1;', 'if (unit.baseSpe < 50) m -= 1;', 'mov-formula'],
  ['R04 MOV budget off by one', 'reach.js', 'if (nc > budget) continue;', 'if (nc >= budget) continue;', 'mov-budget'],
  ['R05 enemies can be passed', 'reach.js', 'if (o && o.side !== u.side) continue;', 'if (false) continue;', 'enemy-blocks'],
  ['R06 allies block', 'reach.js', 'if (o && o.side !== u.side) continue;', 'if (o) continue;', 'ally-pass-through'],
  ['R07 an ally cell is a stop', 'reach.js', 'if (cost[i] >= 0 && !occ[i]) stops.push(i);', 'if (cost[i] >= 0) stops.push(i);', 'ally-pass-through'],
  ['R08 equal-cost relaxation overwrites prev', 'reach.js', 'if (cost[s.to] < 0 || nc < cost[s.to]) { cost[s.to] = nc; prev[s.to] = cur; }', 'if (cost[s.to] < 0 || nc <= cost[s.to]) { cost[s.to] = nc; prev[s.to] = cur; }', 'reach-tie-prev'],
  ['R09 queue ignores cost (index order)', 'reach.js', '(cur < 0 || cost[i] < cost[cur])) cur = i;   // (cost, cell) order', '(cur < 0)) cur = i;', 'reach-matches-reference'],
  ['R10 contact moves reach 2', 'reach.js', '  if (m.contact) return [1, 1];', '', 'shape-cells'],
  ['V01 no MOV after acting (act-then-move off)', 'sim.js', "u.canto = !u.alive || s.over ? 0 : pivot || !u.moved ? movOf(u, s) : canterOf(u);", 'u.canto = 0;', 'act-then-move'],
  ['V02 a sleeping unit still counters', 'status.js', "  if (u.st === ST.SLP) return 'slp';", '', 'counter-status-gate'],
  ['V03 paralysis never stops a counter', 'sim.js', "if (p.st === ST.PAR && rand(s, 4) === 0)", 'if (false)', 'counter-status-gate'],
  ['V04 no follow-up hit', 'status.js', 'return x > y && x * 2 >= y * 3;', 'return false;', 'follow-up'],
  ['V05 Speed stages do not move MOV', 'reach.js', '  if (sg > 0) m += Math.floor(sg / 2);', '', 'mov-stages'],
  ['V06 stat-drop moves reach only 2', 'reach.js', "if (m.kind === 'status' || m.kind === 'foeStat' || m.sound) return [1, 3];", "if (m.sound) return [1, 3];", 'ranges-v3'],
  ['V07 multi-strike moves strike once', 'sim.js', '  if (!m.hits) return 1;', '  return 1;', 'grid-moves'],
  ['V08 Protect does nothing', 'sim.js', "if (actOn(s) && def.guard === 'protect' && def.side !== u.side) {", 'if (false) {', 'grid-moves'],
  ['V09 the AI walks into a counter that kills it', 'foe_ai.js', 'if (v3) death = Math.floor(r.kill * (u.maxHp + u.hp) * 100);', '', 'ai-death-term'],
  ['V10 the AI never uses stat drops', 'foe_ai.js', "if (!(sm.kind === 'status' || (v3 && sm.kind === 'foeStat')) || sm.pp <= 0) continue;", "if (sm.kind !== 'status' || sm.pp <= 0) continue;", 'ai-stat-drop'],
  ['V11 zone parties never wake on their own', 'ai_tags.js', "  if (actOn(state) && state.turn >= (tags && Number.isInteger(tags.wake) && tags.wake > 0 ? tags.wake : WAKE_TURN)) return true;", '', 'zone-wake-boss'],
  ['V12 the boss is the last party member', 'objective.js', 'for (const u of mine) if ((u.level | 0) >= (ace.level | 0)) ace = u;', 'ace = mine[mine.length - 1];', 'zone-wake-boss'],
  ['V13 the counter-with choice is ignored', 'sim.js', 'if (actOn(s) && Number.isInteger(p.ctr) && p.moves[p.ctr] && ids.indexOf(p.moves[p.ctr].id) >= 0) return [p.moves[p.ctr].id];', '', 'guard-equip'],
  ['R11 code 6 splash is around the user, not the primary', 'reach.js', 'const o = foeAt(neighbor(w, h, targetCell, dir)); if (o) out.push(o.id);', 'const o = foeAt(neighbor(w, h, fromCell, dir)); if (o) out.push(o.id);', 'targets-order'],
  ['R12 code 11 spares allies', 'reach.js', 'if (o && o.id !== unitId) out.push(o.id); }', 'if (o && o.id !== unitId && o.side !== u.side) out.push(o.id); }', 'friendly-fire'],
  ['R13 spawn returns taken cells', 'reach.js', 'if (canStand(terrain, unitLike, c) && !tk.has(c)) out.push(c);', 'if (canStand(terrain, unitLike, c)) out.push(c);', 'spawn-order'],
  ['R14 code 11 never strikes for a counter', 'reach.js', 'if (m.target === 11) return manhattan(state.terrain.w, fromCell, cell) === 1;', 'if (m.target === 11) return false;', 'counter-code11-reach'],
  ['R15 spawn BFS in reversed direction order', 'reach.js', "    for (const dir of DIRS) {\n      const nb = neighbor(terrain.w, terrain.h, c, dir);", "    for (const dir of DIRS.slice().reverse()) {\n      const nb = neighbor(terrain.w, terrain.h, c, dir);", 'spawn-order'],
  ['U01 the turn grows every phase', 'turn.js', 'return { phase, turn: phase === 0 ? state.turn + 1 : state.turn };', 'return { phase, turn: state.turn + 1 };', 'phase-cycle'],
  ['U02 an acted unit can still act', 'turn.js', 'return u.side === state.phase && u.alive && (!u.acted || (actOn(state) && (u.canto | 0) > 0));', 'return u.side === state.phase && u.alive;', 'phase-cycle'],
  ['S01 RNG increment 0x6073 -> 0x6071', 'sim.js', 'const s = (Math.imul(state.rng, 0x41C64E6D) + 0x6073) >>> 0;', 'const s = (Math.imul(state.rng, 0x41C64E6D) + 0x6071) >>> 0;', 'rng-engine-lcg'],
  ['S02 RNG state is not written back', 'sim.js', '  state.rng = s;\n', '\n', 'draw-order'],
  ['S03 damage is not capped at HP', 'sim.js', 'Math.min(Math.max(0, r.damage | 0), def.hp)', 'Math.max(0, r.damage | 0)', 'damage-cap-faint'],
  ['S04 a fainted unit keeps its cell', 'sim.js', 'def.hp = 0; def.alive = false; def.cell = -1;', 'def.hp = 0; def.alive = false;', 'damage-cap-faint'],
  ['S05 PP is spent per target', 'sim.js', '      const dealt = strike(s, u, def, m.id, counter, combat, events,', '      m.pp -= 1; const dealt = strike(s, u, def, m.id, counter, combat, events,', 'pp-once-per-use'],
  ['S06 code 11 moves are countered', 'sim.js', 'if (m.target !== 1 && m.target !== 6) { clearFlinch(s); return; }', 'if (m.target !== 1 && m.target !== 6 && m.target !== 11) { clearFlinch(s); return; }', 'no-counter-code11'],
  ['S07 the counter ignores range', 'sim.js', " /* [cx:sim] a two-turn or recharge move is no counter */ && strikes(s, p.id, j, p.cell, u.cell)) ids.push(pm.id);", " /* [cx:sim] a two-turn or recharge move is no counter */) ids.push(pm.id);", 'counter-range'],   // [cx] snippet after the charge-feature clause
  ['S08 the counter costs no PP', 'sim.js', "  pm.pp -= 1;\n  const back = strike(s, p, u, pick, true, combat, events, !actOn(s) ? null : { hit: 0 });", "  const back = strike(s, p, u, pick, true, combat, events, !actOn(s) ? null : { hit: 0 });", 'counter-pp'],
  ['S09 the counter comes from the last target', 'sim.js', '  const p = unitById(s, tids[0]);\n  if (!p || p.side', '  const p = unitById(s, tids[tids.length - 1]);\n  if (!p || p.side', 'counter-primary-only'],
  ['S10 a fainted primary still counters', 'sim.js', '  if (!p || !p.alive || !u || !u.alive || p.side === u.side) return [];', '  if (!p || !u || !u.alive || p.side === u.side) return [];', 'no-counter-when-fainted'],
  ['S11 player victory awards the foe', 'sim.js', 'if (alive[1] === 0 && !pending(s) /* [mapx:sim] foes still to come */) s.over = { winner: 0 };', 'if (alive[1] === 0 && !pending(s) /* [mapx:sim] foes still to come */) s.over = { winner: 1 };', 'win-lose'],
  ['S12 commands run after the stage is over', 'sim.js', "if (s.over) throw new SimError('over');", '', 'win-lose'],
  ['S13 the new phase side is not reset', 'sim.js', '    if (u.side === s.phase) { u.moved = false; u.acted = false; u.from = -1;', '    if (u.side !== s.phase) { u.moved = false; u.acted = false; u.from = -1;', 'phase-cycle'],
  ['S14 stat stages are not clamped', 'sim.js', 'function clampStage(v) { return v < -6 ? -6 : v > 6 ? 6 : v; }', 'function clampStage(v) { return v; }', 'selfstat'],
  ['S15 stat events in a different order', 'sim.js', "STAT_ORDER = Object.freeze(['atk', 'def',", "STAT_ORDER = Object.freeze(['def', 'atk',", 'selfstat'],
  ['S16 canonical JSON keeps insertion order', 'sim.js', 'const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();', 'const keys = Object.keys(v).filter((k) => v[k] !== undefined);', 'hash-canonical'],
  ['S17 FNV prime 0x01000193 -> 0x01000197', 'sim.js', 'h = Math.imul(h, 0x01000193) >>> 0;', 'h = Math.imul(h, 0x01000197) >>> 0;', 'hash-vector'],
  ['S18 step mutates its input', 'sim.js', '  const s = clone(state);\n  const events = [];', '  const s = state;\n  const events = [];', 'step-pure'],
  ['S19 cancel does not move the unit back', 'sim.js', 'u.cell = u.from; u.elev', 'u.cell = u.cell; u.elev', 'move-cancel'],
  ['S20 a unit may move twice', 'sim.js', "if (u.moved && !after) throw new SimError('already-moved', u.id);", '', 'move-cancel'],
  ['S21 end makes acted units wait again', 'sim.js', 'if (!order.canAct(s, u.id)) continue;', 'if (u.side !== s.phase || !u.alive) continue;', 'end-command'],
  ['S22 the foe side spawns first', 'sim.js', 'for (const side of [0, 1]) {', 'for (const side of [1, 0]) {', 'create-state'],
  ['S24 the counter happens before the other targets', 'sim.js', '  const first = attack(s, u, m, tids, combat, events, false);', '  const first = attack(s, u, m, tids.slice(0, 1), combat, events, false);', 'counter-primary-only'],
  ['S25 a counter can KO-trigger no game over', 'sim.js', 'else if (alive[0] === 0) s.over = { winner: 1 };', '', 'counter-faints-attacker'],
  ['A01 no KO bonus', 'foe_ai.js', 'if (f.max >= t.hp) ko += 50 * f.hitPct;', '', 'ai-ko-bonus'],
  ['A02 the counter is not subtracted', 'foe_ai.js', 'return { score: exp + ko - counter - death, exp, ko, counter, death };', 'return { score: exp + ko - death, exp, ko, counter, death };', 'ai-counter-penalty'],
  ['A03 friendly fire counts as damage dealt', 'foe_ai.js', 'if (t.side === u.side) exp -= e;', 'if (t.side === u.side) exp += e;', 'ai-friendly-fire'],
  ['A04 ties go to the last candidate', 'ai_tags.js', '  return a.left < b.left;', '  return a.left <= b.left;', 'ai-tie-break'],   // [genre:ai] the tie-break moved into ai_tags.js better()
  ['A05 approach ties go to the higher cell', 'foe_ai.js', 'if (best < 0 || dist[c] < dist[best]) best = c;', 'if (best < 0 || dist[c] <= dist[best]) best = c;', 'ai-approach'],
  ['A06 expected damage uses max only', 'foe_ai.js', 'const expOf = (f) => Math.floor((f.min + f.max) * f.hitPct / 2);', 'const expOf = (f) => Math.floor(f.max * f.hitPct);', 'ai-score-exact'],
  ['A07 the AI draws from its stream', 'foe_ai.js', 'const u = ready[0];', 'const u = ready[0]; rng(7);', 'ai-rng-untouched'],
  ['A08 the AI never uses selfStat moves', 'foe_ai.js', '          const sc = scoreSelf(state, u, k, here > 0);', '          const sc = null;', 'ai-selfstat'],
  ['A09 the AI uses moves with no PP', 'foe_ai.js', "          if (m.kind !== 'damage' || !(m.pp > 0)) continue;", "          if (m.kind !== 'damage') continue;", 'ai-skips-no-pp'],
  ['A10 the counter estimate is always made', 'foe_ai.js', "    if (primaryExp < p.hp * 100 && !((p.chg || p.sinv) && featOn(state, 'charge'))) {", "    if (!((p.chg || p.sinv) && featOn(state, 'charge'))) {", 'ai-score-exact'],   // [cx] (the charge clause kept)
  ['A12 approach measures the players\' walk (forward steps from the players), not the foe\'s', 'foe_ai.js', 'if (s) rev[s.to].push([a, s.cost]);', 'if (s) rev[a].push([s.to, s.cost]);', 'ai-approach-ledge'],
  ['S26 spawns may stack vertically', 'sim.js', 'const free = got.find((c) => !stacked(c) && back(c));', 'const free = got.find((c) => back(c));', 'create-state'],   // [deploy5] the line moved (+ the walled-pocket rule)
  ['A11 the AI acts outside its phase', 'foe_ai.js', 'if (state.over || state.phase !== FOE_SIDE) return [];', 'if (state.over) return [];', 'ai-end'],
  ['X01 sleep lasts one turn longer', 'status.js', 'SE.sleepMin + R(SE.sleepSpan)', 'SE.sleepMin + 1 + R(SE.sleepSpan)', 'status-move'],
  ['X02 poison takes 1/16', 'status.js', 'psnDiv: 8,', 'psnDiv: 16,', 'upkeep-residual'],
  ['X03 the toxic counter does not grow', 'status.js', 'u.sc = Math.min(15, u.sc + 1);', 'u.sc = Math.min(15, u.sc);', 'upkeep-residual'],
  ['X04 a flinch does not stop the counter', 'status.js', "  if (u.flinch) return 'flinch';", '', 'flinch'],
  ['X05 the ROM chance is ignored', 'status.js', 'if (chance < 100 && R(100) >= chance) continue;', 'if (chance < 100 && R(100) >= 100) continue;', 'sec-status'],
  ['X06 type immunity is ignored', 'status.js', "if (t.immune && t.immune.indexOf(st) >= 0) return 'immune';", '', 'status-move-fails'],
  ['X07 drain heals the whole damage', 'status.js', 'Math.floor(dealt * m.drain / 100)', 'Math.floor(dealt * m.drain / 50)', 'drain-recoil'],
  ['X08 no recoil', 'status.js', 'if (att.alive && m.recoil && dealt > 0 && !(ab && ab.rockHead)) lose(', 'if (false) lose(', 'drain-recoil'],
  ['X09 the berry waits for a quarter HP', 'status.js', 'u.hp * 2 > u.maxHp) return;', 'u.hp * 4 > u.maxHp) return;', 'berries'],
  ['X10 paralysis stops 3 in 4', 'status.js', 'R(SE.paraFullChance) === 0', 'R(SE.paraFullChance) !== 0', 'upkeep-para-conf'],
  ['X11 confusion hits itself half the time', 'status.js', 'R(100) < SE.confSelfHitPct', 'R(100) < 50', 'upkeep-para-conf'],
  ['X12 sleep loses one turn fewer', 'status.js', 'if (u.sc > 0) { u.sc -= 1;', 'if (u.sc > 1) { u.sc -= 1;', 'upkeep-sleep'],
  ['X13 freeze thaws 2 in 5', 'status.js', 'R(SE.thawChance) === 0', 'R(SE.thawChance) < 2', 'upkeep-freeze'],
  ['X14 a side that cannot act keeps the phase', 'sim.js', 'if (!order.phaseOver(s)) return;', 'return;', 'all-asleep-passes'],
  ['X15 a residual faint does not end the stage', 'sim.js', 'if (w >= 0) { s.over', 'if (false) { s.over', 'upkeep-residual'],
  ['X16 status moves are played as hits', 'sim.js', "if (m.kind === 'status') {", 'if (false) {', 'status-move'],
  ['X17 cure berries do nothing', 'status.js', 'if (u.st && b.cures && b.cures.indexOf(u.st) >= 0) {', 'if (false) {', 'berries'],
  ['X18 stat-drop moves do nothing', 'status.js', 'else if (m.foe) stages(d, m.foe, m.id, u.id, events);', '', 'status-move-stats'],
  ['A13 the AI never uses status moves', 'foe_ai.js', "if (!(sm.kind === 'status' || (v3 && sm.kind === 'foeStat')) || sm.pp <= 0) continue;", 'continue;', 'ai-status'],
  ['A14 the AI statuses a target that has one', 'foe_ai.js', 'if (!statusBlock(t, m.inflict)) w =', 'if (true) w =', 'ai-status'],
];

function copyCore(dir, edit) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}\n');
  for (const f of CORE) fs.copyFileSync(path.join(SRC, f), path.join(dir, f));
  if (!edit) return;
  const [, file, from, to] = edit;
  const p = path.join(dir, file);
  const src = fs.readFileSync(p, 'utf8');
  const n = src.split(from).length - 1;
  if (n !== 1) throw new Error('snippet occurs ' + n + ' times');
  fs.writeFileSync(p, src.replace(from, () => to));
}

/* ============================================================================================ main */

const t0 = Date.now();
const live = await runChecks(SRC, ONLY);
let pass = 0, fail = 0;
for (const [name, r] of live) {
  if (r.ok) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + ' :: ' + r.detail); }
}
console.log(`checks: ${pass} passed, ${fail} failed (of ${live.size})`);

let killed = 0, survived = 0;
if (!NO_MUTANTS && !ONLY) {
  const known = new Set(live.keys());
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tactics-mutants-'));
  try {
    for (let i = 0; i < MUTANTS.length; i++) {
      const mu = MUTANTS[i];
      const [name, , , , check] = mu;
      let verdict;
      if (!known.has(check)) verdict = 'BAD named check ' + check + ' does not exist';
      else {
        try {
          const twinDir = path.join(scratch, 'm' + i + '-twin'), mutDir = path.join(scratch, 'm' + i + '-mut');
          copyCore(twinDir, null);
          copyCore(mutDir, mu);
          const twin = (await runChecks(twinDir, check)).get(check);
          let mut;
          try { mut = (await runChecks(mutDir, check)).get(check); } catch (e) { mut = { ok: false, detail: 'import threw ' + e.message }; }
          if (!twin.ok) verdict = 'BAD twin fails ' + check + ' :: ' + twin.detail;
          else if (mut.ok) verdict = 'SURVIVED (named check ' + check + ' still passes)';
          else verdict = 'KILLED by ' + check;
        } catch (e) { verdict = 'BAD ' + e.message; }
      }
      if (verdict.startsWith('KILLED')) killed++; else survived++;
      console.log((verdict.startsWith('KILLED') ? 'KILL ' : 'MISS ') + name + ' :: ' + verdict);
    }
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
  console.log(`mutants: ${killed} killed, ${survived} not killed (of ${MUTANTS.length}); each twin passed its named check unless listed`);
}
console.log(`time ${Date.now() - t0} ms`);
const ok = fail === 0 && survived === 0;
console.log(ok ? 'RESULT PASS' : 'RESULT FAIL');
process.exit(ok ? 0 : 1);
