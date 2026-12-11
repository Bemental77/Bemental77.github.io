// engine/stagedata.js - side-view platform-fighter STAGE GEOMETRY (pure data + tiny helpers). Node-safe: no DOM, no imports.
// Owner: STAGES agent.  Spec: build/CONTRACT-2D.md section 3.
//
// World: x right, y UP, units "u" (~Melee units). The main stage surface is y = 0. A kid is ~9.2u tall; a full hop apex is ~28u
// (fullHopV 2.3, gravity 0.095), the double jump adds ~24u. Every platform height below was chosen against those numbers
// (see tools/tests/stages.test.mjs for the reachability proof).
//
// EXPORTS (contract):
//   STAGES                  Stage[]  in menu order
//   getStage(id)            Stage|null
//   platRect(plat, t)       { x0, x1, y, vx, vy } rectangle of a platform at battle tick t. Static platforms: vx = vy = 0.
//                           Moving platform: plat.move = { ax:'x'|'y', amp, period, phase }, offset = amp*sin(2*PI*(t/period + phase)),
//                           vx / vy = EXACT DERIVATIVE of that offset (u per tick) at tick t = amp*(2PI/period)*cos(2PI*(t/period+phase)).
//   validateStage(stage)    string[] of problems (empty = ok)
// EXTRA helpers (not in the contract, safe to use):
//   STAGE_IDS               ids in menu order
//   stageExtents(stage)     { x0, x1, y0, y1 } bounding box of every solid and platform (moving platforms over their whole sweep)
//   platSweep(plat)         { x0, x1, y0, y1 } bounding box of one platform over its whole motion
//   allSurfaces(stage, t)   [{ kind:'solid'|'plat', id, x0, x1, y, ledgeL, ledgeR, vx, vy }] standing surfaces at tick t
//   surfaceUnder(stage, t, x, yFeet, tol)  highest standing surface under (x, yFeet) within tol above / unlimited below, or null
//
// Stage = { id, name, blurb, solids[], plats[], blast{l,r,t,b}, cam{minX,maxX,minY,maxY,zoomMin,zoomMax}, spawns[4], respawn{x,y},
//           theme }.   (no music: the ISO plays none on the field)   solids: { id, x0, x1, top, bottom, ledgeL, ledgeR }   plats: { id, x0, x1, y, move? }
// cam.zoom: zoom 1 = 0.16 u per screen px (pxPerU = zoom / 0.16). zoomMin 0.46 on a 1280 px canvas shows ~445u of world.
// theme: flat colours SAMPLED from the stage's ISO field bitmap (tools/asset-pipeline/stages-side-colors.mjs): used only for plain outlines / fallbacks.
// Each stage is drawn from a real Backyard Football field bitmap (see ART in stagedraw.js); stage ids are kept, names / blurbs are the ISO field names.

import { sin as dsin, cos as dcos } from "./dmath.js";   // deterministic math (identical in every JS engine: needed for online lockstep)
const TAU = Math.PI * 2;

export function platRect(p, t = 0) {
  const m = p.move;
  if (!m) return { x0: p.x0, x1: p.x1, y: p.y, vx: 0, vy: 0 };
  const a = TAU * (t / m.period + (m.phase || 0));
  const off = m.amp * dsin(a);
  const d = m.amp * (TAU / m.period) * dcos(a);
  return m.ax === 'x'
    ? { x0: p.x0 + off, x1: p.x1 + off, y: p.y, vx: d, vy: 0 }
    : { x0: p.x0, x1: p.x1, y: p.y + off, vx: 0, vy: d };
}

// bounding box of a platform over its whole motion
export function platSweep(p) {
  const m = p.move, a = m ? m.amp : 0;
  const hx = m && m.ax === 'x' ? a : 0, hy = m && m.ax === 'y' ? a : 0;
  return { x0: p.x0 - hx, x1: p.x1 + hx, y0: p.y - hy, y1: p.y + hy };
}

export function stageExtents(stage) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of stage.solids) { x0 = Math.min(x0, s.x0); x1 = Math.max(x1, s.x1); y0 = Math.min(y0, s.bottom); y1 = Math.max(y1, s.top); }
  for (const p of stage.plats) { const w = platSweep(p); x0 = Math.min(x0, w.x0); x1 = Math.max(x1, w.x1); y0 = Math.min(y0, w.y0); y1 = Math.max(y1, w.y1); }
  return { x0, x1, y0, y1 };
}

export function allSurfaces(stage, t = 0) {
  const out = [];
  for (const s of stage.solids) out.push({ kind: 'solid', id: s.id, x0: s.x0, x1: s.x1, y: s.top, ledgeL: !!s.ledgeL, ledgeR: !!s.ledgeR, vx: 0, vy: 0 });
  for (const p of stage.plats) { const r = platRect(p, t); out.push({ kind: 'plat', id: p.id, x0: r.x0, x1: r.x1, y: r.y, ledgeL: false, ledgeR: false, vx: r.vx, vy: r.vy }); }
  return out;
}

// highest surface whose top is at or below yFeet + tol and whose x range contains x
export function surfaceUnder(stage, t, x, yFeet, tol = 0.5) {
  let best = null;
  for (const s of allSurfaces(stage, t)) {
    if (x < s.x0 || x > s.x1 || s.y > yFeet + tol) continue;
    if (!best || s.y > best.y) best = s;
  }
  return best;
}

export function getStage(id) { return STAGES.find(s => s.id === id) || null; }

// ---------------------------------------------------------------------------------------------------------------------------
// camera limit helper: centre limits follow the blast box; zoom limits are per stage
function camFor(blast, zoomMin, zoomMax, extra) {
  return Object.assign({
    minX: Math.round(blast.l * 0.62), maxX: Math.round(blast.r * 0.62),
    minY: Math.round(blast.b * 0.55), maxY: Math.round(blast.t * 0.5),
    zoomMin, zoomMax,
  }, extra || null);
}

const BACKYARD = {
  id: 'backyard', name: "Dmitri Dome", blurb: 'Dmitri Dome backyard: one stage, three platforms, no tricks.',
  solids: [{ id: 'main', x0: -68.4, x1: 68.4, top: 0, bottom: -34, ledgeL: true, ledgeR: true }],
  plats: [
    { id: 'left', x0: -57.6, x1: -20, y: 27 },
    { id: 'right', x0: 20, x1: 57.6, y: 27 },
    { id: 'top', x0: -18.8, x1: 18.8, y: 54 },
  ],
  blast: { l: -224, r: 224, t: 200, b: -108 },
  spawns: [{ x: -48, y: 0, face: 1 }, { x: -16, y: 0, face: 1 }, { x: 16, y: 0, face: -1 }, { x: 48, y: 0, face: -1 }],
  respawn: { x: 0, y: 44 },
  theme: { kind: 'backyard', sky: ['#005208', '#005208', '#005208'], turf: '#005208', grass: '#005208', soil: '#000000', wood: '#f4f2f0', woodDark: '#000000', accent: '#f4f2f0', line: '#f4f2f0', ink: '#000000', dust: '#f4f2f0' },
};
BACKYARD.cam = camFor(BACKYARD.blast, 0.46, 1.25);

const ENDZONE = {
  id: 'endzone', name: "King Sized Dome", blurb: 'Flat King Sized Dome field. Nowhere to hide.',
  solids: [{ id: 'main', x0: -85.7, x1: 85.7, top: 0, bottom: -38, ledgeL: true, ledgeR: true }],
  plats: [],
  blast: { l: -246, r: 246, t: 188, b: -140 },
  spawns: [{ x: -60, y: 0, face: 1 }, { x: -20, y: 0, face: 1 }, { x: 20, y: 0, face: -1 }, { x: 60, y: 0, face: -1 }],
  respawn: { x: 0, y: 46 },
  theme: { kind: 'endzone', sky: ['#105a08', '#105a08', '#105a08'], turf: '#105a08', grass: '#105a08', soil: '#000000', wood: '#ebefef', woodDark: '#000000', accent: '#ebefef', line: '#ebefef', ink: '#000000', dust: '#ebefef' },
};
ENDZONE.cam = camFor(ENDZONE.blast, 0.42, 1.2);

const TREEHOUSE = {
  id: 'treehouse', name: "Skyway Municipal Park", blurb: 'Small turf deck in Skyway Municipal Park. Tight and fast.',
  solids: [{ id: 'main', x0: -56, x1: 56, top: 0, bottom: -28, ledgeL: true, ledgeR: true }],
  plats: [
    { id: 'left', x0: -50, x1: -24, y: 23 },
    { id: 'right', x0: 24, x1: 50, y: 23 },
    { id: 'top', x0: -14, x1: 14, y: 42 },
  ],
  blast: { l: -200, r: 200, t: 184, b: -104 },
  spawns: [{ x: -40, y: 0, face: 1 }, { x: -14, y: 0, face: 1 }, { x: 14, y: 0, face: -1 }, { x: 40, y: 0, face: -1 }],
  respawn: { x: 0, y: 50 },
  theme: { kind: 'treehouse', sky: ['#316b31', '#316b31', '#316b31'], turf: '#316b31', grass: '#316b31', soil: '#081008', wood: '#efece5', woodDark: '#081008', accent: '#efece5', line: '#efece5', ink: '#081008', dust: '#efece5' },
};
TREEHOUSE.cam = camFor(TREEHOUSE.blast, 0.5, 1.35);

const ROOFTOP = {
  id: 'rooftop', name: "Playground Commons", blurb: 'Playground Commons: wide field, three ledges to hop between.',
  solids: [{ id: 'main', x0: -77, x1: 77, top: 0, bottom: -36, ledgeL: true, ledgeR: true }],
  plats: [
    { id: 'left', x0: -70, x1: -42, y: 22 },
    { id: 'right', x0: 42, x1: 70, y: 22 },
    { id: 'centre', x0: -17, x1: 17, y: 46 },
  ],
  blast: { l: -236, r: 236, t: 196, b: -112 },
  spawns: [{ x: -52, y: 0, face: 1 }, { x: -18, y: 0, face: 1 }, { x: 18, y: 0, face: -1 }, { x: 52, y: 0, face: -1 }],
  respawn: { x: 0, y: 56 },
  theme: { kind: 'rooftop', sky: ['#105a21', '#105a21', '#105a21'], turf: '#105a21', grass: '#105a21', soil: '#103110', wood: '#eeefef', woodDark: '#103110', accent: '#eeefef', line: '#eeefef', ink: '#103110', dust: '#eeefef' },
};
ROOFTOP.cam = camFor(ROOFTOP.blast, 0.46, 1.25);

const MOUNDPIT = {
  id: 'moundpit', name: "Dirt Yards", blurb: 'Stepped Dirt Yards ground with a raised mound: walls, steps and sneaky ledges.',
  solids: [
    { id: 'lgnd', x0: -92, x1: -30, top: 0, bottom: -32, ledgeL: true, ledgeR: false },
    { id: 'mound', x0: -30, x1: 30, top: 10, bottom: -32, ledgeL: false, ledgeR: false },
    { id: 'rgnd', x0: 30, x1: 92, top: 0, bottom: -32, ledgeL: false, ledgeR: true },
  ],
  plats: [
    { id: 'left', x0: -50, x1: -24, y: 24 },
    { id: 'right', x0: 24, x1: 50, y: 24 },
  ],
  blast: { l: -240, r: 240, t: 192, b: -118 },
  spawns: [{ x: -68, y: 0, face: 1 }, { x: -14, y: 10, face: 1 }, { x: 14, y: 10, face: -1 }, { x: 68, y: 0, face: -1 }],
  respawn: { x: 0, y: 50 },
  theme: { kind: 'moundpit', sky: ['#f7ce94', '#f7ce94', '#f7ce94'], turf: '#f7ce94', grass: '#f7ce94', soil: '#001810', wood: '#eedaa8', woodDark: '#001810', accent: '#eedaa8', line: '#eedaa8', ink: '#001810', dust: '#eedaa8' },
};
MOUNDPIT.cam = camFor(MOUNDPIT.blast, 0.44, 1.25);

const SKATEPARK = {
  id: 'skatepark', name: "Metro Civic Playfield", blurb: 'Metro Civic Playfield slab with two moving boards: one rides up and down, one slides across.',
  solids: [{ id: 'main', x0: -76, x1: 76, top: 0, bottom: -30, ledgeL: true, ledgeR: true }],
  plats: [
    { id: 'lift', x0: -58, x1: -30, y: 24, move: { ax: 'y', amp: 11, period: 300, phase: 0 } },
    { id: 'slide', x0: 0, x1: 28, y: 36, move: { ax: 'x', amp: 30, period: 480, phase: 0.25 } },
  ],
  blast: { l: -230, r: 230, t: 190, b: -112 },
  spawns: [{ x: -52, y: 0, face: 1 }, { x: -18, y: 0, face: 1 }, { x: 18, y: 0, face: -1 }, { x: 52, y: 0, face: -1 }],
  respawn: { x: 0, y: 52 },
  theme: { kind: 'skatepark', sky: ['#006308', '#006308', '#006308'], turf: '#006308', grass: '#006308', soil: '#000000', wood: '#e7e9e5', woodDark: '#000000', accent: '#e7e9e5', line: '#e7e9e5', ink: '#000000', dust: '#e7e9e5' },
};
SKATEPARK.cam = camFor(SKATEPARK.blast, 0.46, 1.25);

const SNOWFORT = {
  id: 'snowfort', name: "Dmitri Dome (Snowy)", blurb: 'Two snowy turf blocks with a gap between them and a bridge board overhead.',
  solids: [
    { id: 'blockL', x0: -90, x1: -20, top: 0, bottom: -34, ledgeL: true, ledgeR: true },
    { id: 'blockR', x0: 20, x1: 90, top: 0, bottom: -34, ledgeL: true, ledgeR: true },
  ],
  plats: [{ id: 'bridge', x0: -30, x1: 30, y: 25 }],
  blast: { l: -230, r: 230, t: 190, b: -118 },
  spawns: [{ x: -64, y: 0, face: 1 }, { x: -38, y: 0, face: 1 }, { x: 38, y: 0, face: -1 }, { x: 64, y: 0, face: -1 }],
  respawn: { x: 0, y: 46 },
  theme: { kind: 'snowfort', sky: ['#adcede', '#adcede', '#adcede'], turf: '#adcede', grass: '#adcede', soil: '#000000', wood: '#f8fbfb', woodDark: '#000000', accent: '#f8fbfb', line: '#f8fbfb', ink: '#000000', dust: '#f8fbfb' },
};
SNOWFORT.cam = camFor(SNOWFORT.blast, 0.45, 1.25);

const DOCK = {
  id: 'dock', name: "Sandy Flats", blurb: 'Long, thin strip of Sandy Flats. Low risers, high centre, deep drop.',
  solids: [{ id: 'main', x0: -94, x1: 94, top: 0, bottom: -14, ledgeL: true, ledgeR: true }],
  plats: [
    { id: 'left', x0: -74, x1: -48, y: 20 },
    { id: 'right', x0: 48, x1: 74, y: 20 },
    { id: 'centre', x0: -16, x1: 16, y: 44 },
  ],
  blast: { l: -250, r: 250, t: 195, b: -150 },
  spawns: [{ x: -60, y: 0, face: 1 }, { x: -20, y: 0, face: 1 }, { x: 20, y: 0, face: -1 }, { x: 60, y: 0, face: -1 }],
  respawn: { x: 0, y: 48 },
  theme: { kind: 'dock', sky: ['#efd694', '#efd694', '#efd694'], turf: '#efd694', grass: '#efd694', soil: '#4a3110', wood: '#f7f3b0', woodDark: '#4a3110', accent: '#f7f3b0', line: '#f7f3b0', ink: '#4a3110', dust: '#f7f3b0' },
};
DOCK.cam = camFor(DOCK.blast, 0.42, 1.2, { minY: -80 });

export const STAGES = [BACKYARD, ENDZONE, TREEHOUSE, ROOFTOP, MOUNDPIT, SKATEPARK, SNOWFORT, DOCK];
export const STAGE_IDS = STAGES.map(s => s.id);

// ---------------------------------------------------------------------------------------------------------------------------
const num = v => typeof v === 'number' && Number.isFinite(v);
const KID_H = 9.2;

// returns an array of error strings (empty = ok)
export function validateStage(stage) {
  const E = [];
  const err = m => E.push(`${stage && stage.id || '?'}: ${m}`);
  if (!stage || typeof stage !== 'object') return ['stage is not an object'];
  if (typeof stage.id !== 'string' || !stage.id) err('id missing');
  if (typeof stage.name !== 'string' || !stage.name) err('name missing');
  if (typeof stage.blurb !== 'string' || !stage.blurb) err('blurb missing');
  if (!stage.theme || typeof stage.theme !== 'object') err('theme missing');
  if (!Array.isArray(stage.solids) || !stage.solids.length) { err('no solids'); return E; }
  if (!Array.isArray(stage.plats)) { err('plats is not an array'); return E; }

  // ids unique across solids + plats
  const ids = new Set();
  for (const o of [...stage.solids, ...stage.plats]) {
    if (typeof o.id !== 'string' || !o.id) err('object without id');
    else if (ids.has(o.id)) err(`duplicate id ${o.id}`);
    ids.add(o.id);
  }

  for (const s of stage.solids) {
    for (const k of ['x0', 'x1', 'top', 'bottom']) if (!num(s[k])) err(`solid ${s.id}.${k} not a finite number`);
    if (!(s.x1 - s.x0 >= 20)) err(`solid ${s.id} too narrow (${s.x1 - s.x0})`);
    if (!(s.top - s.bottom >= 8)) err(`solid ${s.id} too thin (${s.top - s.bottom})`);
    if (typeof s.ledgeL !== 'boolean' || typeof s.ledgeR !== 'boolean') err(`solid ${s.id} ledgeL/ledgeR must be booleans`);
  }
  // solids may touch but not overlap
  for (let i = 0; i < stage.solids.length; i++) for (let j = i + 1; j < stage.solids.length; j++) {
    const a = stage.solids[i], b = stage.solids[j];
    if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-6 && Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) > 1e-6) err(`solids ${a.id} and ${b.id} overlap`);
  }
  // a ledge flag on a corner that is covered by a neighbouring solid at least as tall is nonsense
  for (const s of stage.solids) for (const side of ['L', 'R']) {
    if (!s['ledge' + side]) continue;
    const cx = side === 'L' ? s.x0 : s.x1;
    for (const o of stage.solids) {
      if (o === s) continue;
      const touches = side === 'L' ? Math.abs(o.x1 - cx) < 1e-6 : Math.abs(o.x0 - cx) < 1e-6;
      if (touches && o.top >= s.top - 1e-6 && o.bottom < s.top) err(`solid ${s.id} ledge${side} is covered by solid ${o.id}`);
    }
  }
  // at least one main surface at y = 0 and at least one ledge
  if (!stage.solids.some(s => Math.abs(s.top) < 1e-9)) err('no solid has top = 0 (the main stage surface)');
  if (!stage.solids.some(s => s.ledgeL || s.ledgeR)) err('no grabbable ledge at all');

  for (const p of stage.plats) {
    for (const k of ['x0', 'x1', 'y']) if (!num(p[k])) err(`plat ${p.id}.${k} not a finite number`);
    if (!(p.x1 - p.x0 >= 14)) err(`plat ${p.id} too narrow (${p.x1 - p.x0})`);
    if (p.move) {
      const m = p.move;
      if (m.ax !== 'x' && m.ax !== 'y') err(`plat ${p.id} move.ax must be 'x' or 'y'`);
      if (!(num(m.amp) && m.amp > 0 && m.amp <= 60)) err(`plat ${p.id} move.amp invalid`);
      if (!(num(m.period) && m.period >= 120)) err(`plat ${p.id} move.period invalid`);
      if (!(num(m.phase) && m.phase >= 0 && m.phase < 1)) err(`plat ${p.id} move.phase must be in [0,1)`);
    }
  }
  // platforms never overlap solids (checked over the whole sweep of moving ones) and never sit so low that a kid cannot stand under them
  for (const p of stage.plats) {
    const w = platSweep(p);
    for (const s of stage.solids) {
      if (Math.min(w.x1, s.x1) - Math.max(w.x0, s.x0) <= 1e-6) continue;
      if (w.y1 >= s.bottom - 1e-6 && w.y0 <= s.top + 1e-6) err(`plat ${p.id} overlaps solid ${s.id}`);
      else if (w.y0 > s.top && w.y0 - s.top < KID_H + 1) err(`plat ${p.id} is only ${(w.y0 - s.top).toFixed(1)}u above solid ${s.id}: no room to stand under it`);
    }
  }
  for (let i = 0; i < stage.plats.length; i++) for (let j = i + 1; j < stage.plats.length; j++) {
    const a = platSweep(stage.plats[i]), b = platSweep(stage.plats[j]);
    if (Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) && Math.min(a.y1, b.y1) >= Math.max(a.y0, b.y0) - 3) err(`plats ${stage.plats[i].id} and ${stage.plats[j].id} overlap`);
  }

  // blast zone: sensible and contains the whole stage with room
  const B = stage.blast, ext = stageExtents(stage);
  if (!B || !['l', 'r', 't', 'b'].every(k => num(B[k]))) { err('blast malformed'); return E; }
  if (!(B.l < 0 && B.r > 0 && B.t > 0 && B.b < 0)) err('blast must surround the origin');
  if (!(ext.x0 - B.l >= 60 && B.r - ext.x1 >= 60)) err(`blast l/r too close to the stage edge (${(ext.x0 - B.l).toFixed(0)} / ${(B.r - ext.x1).toFixed(0)}u)`);
  if (!(ext.y0 - B.b >= 60)) err(`blast bottom too close to the lowest stage point (${(ext.y0 - B.b).toFixed(0)}u)`);
  if (!(B.t - ext.y1 >= 90)) err(`blast top too close to the highest platform (${(B.t - ext.y1).toFixed(0)}u)`);
  if (!(B.r - B.l >= 380 && B.r - B.l <= 560)) err(`blast width ${B.r - B.l} outside 380..560`);
  if (!(B.t >= 150 && B.t <= 260)) err(`blast top ${B.t} outside 150..260`);
  if (!(B.b <= -90 && B.b >= -220)) err(`blast bottom ${B.b} outside -220..-90`);

  // camera
  const C = stage.cam;
  if (!C || !['minX', 'maxX', 'minY', 'maxY', 'zoomMin', 'zoomMax'].every(k => num(C[k]))) err('cam malformed');
  else {
    if (!(C.minX < C.maxX && C.minY < C.maxY)) err('cam limits inverted');
    if (!(C.zoomMin > 0.25 && C.zoomMin < C.zoomMax && C.zoomMax <= 2)) err('cam zoom limits invalid');
    if (B && !(C.minX >= B.l && C.maxX <= B.r && C.minY >= B.b && C.maxY <= B.t)) err('cam centre limits leave the blast box');
    if (!(C.minX <= ext.x0 && C.maxX >= ext.x1)) err('cam x limits do not cover the stage');
    if (!(C.minY <= 0 && C.maxY >= ext.y1)) err('cam y limits do not cover the stage heights');
    // at max zoom-out the stage must fit on a 16:9 view: visible width = (1280px * 0.16 u/px) / zoom
    if (205 / C.zoomMin < ext.x1 - ext.x0 + 60) err(`zoomMin ${C.zoomMin} cannot frame the whole stage (${(205 / C.zoomMin).toFixed(0)}u visible)`);
  }

  // spawns: >= 2 (we ship 4), left to right, on a surface at its exact y, facing the centre, away from the edges and from each other
  const sp = stage.spawns;
  if (!Array.isArray(sp) || sp.length < 2) err('need at least 2 spawns');
  else {
    if (sp.length !== 4) err(`expected 4 spawns, got ${sp.length}`);
    for (let i = 0; i < sp.length; i++) {
      const q = sp[i];
      if (!(num(q.x) && num(q.y) && (q.face === 1 || q.face === -1))) { err(`spawn ${i} malformed`); continue; }
      if (i > 0 && !(q.x > sp[i - 1].x + 12)) err(`spawn ${i} is not right of spawn ${i - 1} by at least 12u`);
      const surf = stage.solids.find(s => q.x >= s.x0 + 4 && q.x <= s.x1 - 4 && Math.abs(s.top - q.y) < 1e-9);
      const pl = stage.plats.find(p => !p.move && q.x >= p.x0 + 4 && q.x <= p.x1 - 4 && Math.abs(p.y - q.y) < 1e-9);
      if (!surf && !pl) err(`spawn ${i} (${q.x},${q.y}) does not stand exactly on a surface (>= 4u from its edges)`);
      // nothing solid in the way of the standing body
      for (const s of stage.solids) if (q.x + 3.4 > s.x0 && q.x - 3.4 < s.x1 && s.top > q.y + 0.01 && s.bottom < q.y + KID_H) err(`spawn ${i} body intersects solid ${s.id}`);
      const toCentre = q.x < -1 ? 1 : q.x > 1 ? -1 : q.face;
      if (q.face !== toCentre) err(`spawn ${i} must face the centre`);
    }
  }

  // respawn hover point
  const R = stage.respawn;
  if (!R || !num(R.x) || !num(R.y)) err('respawn malformed');
  else {
    if (R.y < 28 || R.y > 60) err(`respawn.y ${R.y} should be about 28..60 above the main surface`);
    if (B && !(R.x > B.l && R.x < B.r && R.y < B.t)) err('respawn outside blast');
    for (const s of stage.solids) if (R.x + 3.4 > s.x0 && R.x - 3.4 < s.x1 && R.y + KID_H > s.bottom && R.y < s.top) err(`respawn body intersects solid ${s.id}`);
    for (const p of stage.plats) { const w = platSweep(p); if (R.x + 3.4 > w.x0 && R.x - 3.4 < w.x1 && w.y1 > R.y - 0.5 && w.y0 < R.y + KID_H) err(`respawn body intersects platform ${p.id} (platform ${w.y0}..${w.y1}, body ${R.y}..${(R.y + KID_H).toFixed(1)})`); }
  }
  return E;
}
