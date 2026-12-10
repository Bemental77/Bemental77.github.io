// engine/football.js -- Backyard Kids Smash FOOTBALL MODE: deterministic 60 Hz simulation (FootballSim) + CPU AI.
//
// DETERMINISM: no Math.random / Date / performance.now. All randomness comes from a mulberry32 PRNG held in the state (this.rs).
// Only + - * / sqrt, floor/min/max/abs/round and Math.imul are used (no sin/cos/atan2/pow/hypot: those differ between browsers).
//
// USAGE
//   const sim = new FootballSim({ seed, teams:[{name, kids:[6 kid ids], colorSet, cpu}, {...}], quarterSecs:120, quarters:2,
//                                 difficulty:'normal', kidRatings:{ kid31:{speed,arm,...}, ... } });
//   every 1/60 s:  sim.step([in0, in1])    in0 = input int of the player on team 0, in1 = team 1 (a CPU team: pass 0, its AI plays by itself)
//   sim.hash() -> uint32 of the whole state     sim.view() -> snapshot object for the renderer / HUD
//
// INPUT INT (non-negative, < 2^25):
//   bit 0 UP  bit 1 DOWN  bit 2 LEFT  bit 3 RIGHT   digital stick (y down is +)
//   bit 4 A  bit 5 B  bit 6 C  bit 7 D
//        select phase : (none)  -- the call is bits 8..15
//        presnap      : A = SNAP (offense)                  D = timeout (stops the runoff clock)
//        offense live : QB: A / B / C = throw to receiver 1 / 2 / 3 (WR1, WR2, RB), D = pump fake
//                       ball carrier: A = dive, B = juke, C = spin      pass target: A = jump for the ball
//        defense live : A = tackle lunge (or mash it to shake a blocker)  B = switch defender  C = sprint
//   bits 8..15  call: 0 = none yet. Offense: 1..8 plays, 9 punt, 10 field goal (4th down only), 11 extra point (after a TD).
//               Defense: 1..5 (blitz, man, zone, prevent, spy). The first valid non-zero call of the select phase is locked in.
//   bits 16..21 analog stick angle (0..63, 64 steps of 5.625 degrees, 0 = +x, increases toward +y = down)
//   bits 22..24 analog stick magnitude 0..7 (0 = ignore the analog field and use bits 0..3)
//
// COORDINATES (yards): x 0..120 (end zones 0..10 and 110..120), y 0..30 (top of the screen = 0). Team 0 attacks +x, team 1 attacks -x.

import { OFF_PLAYS, DEF_PLAYS, PUNT_PLAY, FG_PLAY, XP_PLAY, CALL_PUNT, CALL_FG, CALL_XP, offPlay, defPlay } from './footballplays.js';

export const TEAM_SIZE = 6;
export const FIELD = { len: 120, ez: 10, w: 30 };
const FL = 120, EZ = 10, FW = 30, DT = 1 / 60;
export const ST = { STAND: 0, RUN: 1, DOWN: 2, GETUP: 3, THROW: 4, LUNGE: 5, BLOCK: 6, STUN: 7, CATCH: 8, CELEB: 9, KICK: 10, SNAP: 11 };
export const IN = { UP: 1, DOWN: 2, LEFT: 4, RIGHT: 8, A: 16, B: 32, C: 64, D: 128 };
export const DEFAULT_RATINGS = { stamina: 50, intelligence: 50, coordination: 50, speed: 50, eye: 50, attention: 50, arm: 50, throwing: 50, block1: 50, block2: 50, block3: 50, aggression: 50, kickPower: 50, kickAccuracy: 50 };

// ---------------------------------------------------------------- input packing (used by the UI; the sim only decodes)
const ANG = [];
{ let c = 1, s = 0; const c1 = 0.9951847266721969, s1 = 0.0980171403295606; for (let i = 0; i < 64; i++) { ANG.push([c, s]); const nc = c * c1 - s * s1; s = s * c1 + c * s1; c = nc; } }
/** build an input int. x, y in -1..1 (y down = +1); keys a,b,c,d booleans; call 0..255 */
export function packInput({ x = 0, y = 0, a = false, b = false, c = false, d = false, call = 0 } = {}) {
  let v = 0;
  const len = Math.sqrt(x * x + y * y);
  if (len > 0.18) {
    if (x < -0.38) v |= IN.LEFT; else if (x > 0.38) v |= IN.RIGHT;
    if (y < -0.38) v |= IN.UP; else if (y > 0.38) v |= IN.DOWN;
    let ang = Math.round((Math.atan2(y, x) / (Math.PI * 2)) * 64); ang = ((ang % 64) + 64) % 64;
    const mag = Math.max(1, Math.min(7, Math.round(Math.min(1, len) * 7)));
    v |= (ang << 16) | (mag << 22);
  }
  if (a) v |= IN.A; if (b) v |= IN.B; if (c) v |= IN.C; if (d) v |= IN.D;
  v |= (call & 255) << 8;
  return v >>> 0;
}
function decode(v, prev) {
  let mx = (v & 8 ? 1 : 0) - (v & 4 ? 1 : 0), my = (v & 2 ? 1 : 0) - (v & 1 ? 1 : 0);
  const mag = (v >>> 22) & 7;
  if (mag > 0) { const a = ANG[(v >>> 16) & 63]; mx = a[0] * mag / 7; my = a[1] * mag / 7; }
  else if (mx && my) { mx *= 0.7071; my *= 0.7071; }
  const a = !!(v & 16), b = !!(v & 32), c = !!(v & 64), d = !!(v & 128);
  return { mx, my, a, b, c, d, call: (v >>> 8) & 255, aP: a && !(prev & 16), bP: b && !(prev & 32), cP: c && !(prev & 64), dP: d && !(prev & 128) };
}

// ---------------------------------------------------------------- tuning
const CFG = {
  spdBase: 5.2, spdPer: 0.03,         // yards / s = spdBase + spdPer * speed rating
  accel: 30, decel: 42,
  tackleReach: 0.85, lungeReach: 1.5,
  ballSpeedBase: 17, ballSpeedPer: 0.12,
  handoffAt: 8, snapFrames: 12,
  runoff: 240,                         // clock frames that tick between plays after an in-bounds play
  playClock: 360,
};
const DIFF = { easy: { spd: 0.93, react: 8, read: 30, open: 1.0, tkl: -0.07, cat: -5, call: 0.4 }, normal: { spd: 1.0, react: 0, read: 14, open: 1.5, tkl: 0, cat: 0, call: 0.75 }, hard: { spd: 1.045, react: -4, read: 0, open: 2.0, tkl: 0.06, cat: 6, call: 1 } };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); };

export const ROLE_OFF = ['QB', 'RB', 'WR1', 'WR2', 'C', 'G'], ROLE_DEF = ['S', 'LB', 'CB1', 'CB2', 'DL1', 'DL2'];

/** order kids into [QB, RB, WR1, WR2, C, G] by their ratings (deterministic). kids may be 5..8 long. */
export function assignRoster(kids, ratingsOf) {
  const list = [];
  for (let i = 0; i < TEAM_SIZE; i++) list.push(kids[i % kids.length]);
  const pool = kids.length >= TEAM_SIZE ? kids.slice() : list.slice();
  const R = (id) => ratingsOf(id) || DEFAULT_RATINGS;
  const score = {
    QB: (r) => r.throwing * 0.45 + r.arm * 0.25 + r.intelligence * 0.2 + r.coordination * 0.1,
    WR: (r) => r.speed * 0.4 + r.eye * 0.3 + r.coordination * 0.3,
    RB: (r) => r.speed * 0.4 + r.coordination * 0.25 + r.stamina * 0.15 + r.aggression * 0.2,
    OL: (r) => (r.block1 + r.block2 + r.block3) / 3 * 0.6 + r.aggression * 0.25 + r.stamina * 0.15,
  };
  const out = {};
  for (const [role, fn] of [['QB', score.QB], ['WR1', score.WR], ['WR2', score.WR], ['RB', score.RB], ['C', score.OL], ['G', score.OL]]) {
    let bi = 0, bs = -1;
    pool.forEach((id, i) => { const s = fn(R(id)); if (s > bs) { bs = s; bi = i; } });
    out[role] = pool[bi]; pool.splice(bi, 1);
  }
  return ROLE_OFF.map(r => out[r]);
}

function kickPlayFor(call) { return call === CALL_PUNT ? PUNT_PLAY : call === CALL_FG ? FG_PLAY : XP_PLAY; }

export class FootballSim {
  constructor(cfg = {}) {
    this.cfg = {
      seed: (cfg.seed >>> 0) || 1, quarterSecs: cfg.quarterSecs || 120, quarters: cfg.quarters || 2, difficulty: DIFF[cfg.difficulty] ? cfg.difficulty : 'normal',
      kidRatings: cfg.kidRatings || {}, teams: cfg.teams || [],
    };
    this.diff = DIFF[this.cfg.difficulty];
    this.rs = this.cfg.seed;
    const ratingsOf = (id) => this.cfg.kidRatings[id] || null;
    this.tm = [0, 1].map(t => {
      const src = this.cfg.teams[t] || {};
      const kids = (src.kids && src.kids.length ? src.kids : ['kid01', 'kid02', 'kid03', 'kid04', 'kid05', 'kid06']).slice();
      const roster = assignRoster(kids, ratingsOf);
      return { name: src.name || (t ? 'Away' : 'Home'), roster, colorSet: src.colorSet | 0, cpu: !!src.cpu, score: 0, to: 2,
        st: { plays: 0, rush: 0, pass: 0, comp: 0, att: 0, tds: 0, ints: 0, fum: 0, sacks: 0, fd: 0, pen: 0 } };
    });
    this.players = [];
    for (let t = 0; t < 2; t++) for (let k = 0; k < TEAM_SIZE; k++) this.players.push(this._mkPlayer(t, k, this.tm[t].roster[k], ratingsOf(this.tm[t].roster[k]) || DEFAULT_RATINGS));
    this.frame = 0; this.phase = 'intro'; this.phaseT = 0;
    this.qs = 1; this.clock = this.cfg.quarterSecs * 60; this.runoff = 0;
    this.off = 0; this.los = 35; this.fd = 45; this.down = 1; this.ballY = FW / 2; this.conv = false;
    this.firstRecv = this.rnd() < 0.5 ? 0 : 1;
    this.ball = { x: 0, y: FW / 2, z: 0, vx: 0, vy: 0, vz: 0, st: 'held', holder: -1, thrower: -1, target: -1, u: 0, T: 1, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, ap: 0, auto: 0 };
    this.sel = { conv: false, offCall: 0, defCall: 0, offLock: false, defLock: false, aiO: 40, aiD: 50, max: 720 };
    this.play = null; this.pend = null; this.res = null;
    this.prevIn = [0, 0]; this.I = [decode(0, 0), decode(0, 0)];
    this.ctl = [-1, -1]; this.ctlHold = [0, 0];
    this.over = false; this.winner = -1; this.afterConv = false;
    this.evId = 0; this.ev = [];
    this.lastRes = null;
    this._placeBall(this.firstRecv, 0, true);
    this._setTargets(offPlay(2), defPlay(3), true);
    this._teleportToTargets();
    this._emit('popup', { text: this.tm[this.firstRecv].name.toUpperCase() + ' RECEIVE', sub: 'KICKOFF', col: 0 });
    this._emit('kickoff', {});
  }

  // ---------------------------------------------------------------- basics
  rnd() { this.rs = (this.rs + 0x6D2B79F5) | 0; let t = Math.imul(this.rs ^ (this.rs >>> 15), 1 | this.rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  get dirO() { return this.off === 0 ? 1 : -1; }
  _emit(type, d) { const e = { ...d, n: ++this.evId, f: this.frame, type }; this.ev.push(e); if (this.ev.length > 80) this.ev.shift(); return e; }
  _mkPlayer(team, k, kid, r) {
    return { id: team * TEAM_SIZE + k, team, k, kid, r, spd: CFG.spdBase + CFG.spdPer * r.speed, x: 0, y: 0, vx: 0, vy: 0, fx: team ? -1 : 1, fy: 0, st: ST.STAND, stT: 0,
      ix: 0, iy: 0, sp: 1, tx: 0, ty: 0, wp: 0, eng: -1, engT: 0, cd: 0, tk: 0, lungeT: 0, lungeCD: 0, lx: 0, ly: 0, jukeT: 0, spinT: 0, sprintT: 0, sprintCD: 0, stunT: 0, freeT: 0,
      react: 10, tgt: -1, hold: 0, bias: (((k * 37 + team * 11) % 7) / 7) - 0.5, slow: 0, dive: 0, lane: 0, asg: null, aiT: 0, adir: 0 };
  }
  _P(team, k) { return this.players[team * TEAM_SIZE + k]; }
  _qb(team) { return this.players[team * TEAM_SIZE]; }
  _recv(team) { return [this._P(team, 2), this._P(team, 3), this._P(team, 1)]; }
  get ydsToGo() { return Math.max(0, Math.round((this.fd - this.los) * this.dirO)); }
  _goal(team) { return team === 0 ? FL - EZ : EZ; }          // the goal line team attacks
  _own(team) { return team === 0 ? EZ : FL - EZ; }
  _yl(team, x) { return team === 0 ? x - EZ : FL - EZ - x; }  // yards from team's own goal line
  _placeBall(team, x, kickoffSpot) {
    this.off = team; const d = this.dirO;
    this.los = kickoffSpot ? this._own(team) + d * 25 : x; this.down = 1; this.ballY = FW / 2; this.conv = false;
    this.fd = this.los + d * 10; const g = this._goal(team); if ((this.fd - g) * d > 0) this.fd = g;
    this.runoff = 0;
  }

  // ---------------------------------------------------------------- formations
  _wx(fwd) { return this.los + this.dirO * fwd; }
  _wy(lat) { return clamp(this.ballY + lat * this.dirO, 1.4, FW - 1.4); }
  _setTargets(op, dp, base) {
    const o = this.off, dd = 1 - o, dO = this.dirO;
    for (let k = 0; k < TEAM_SIZE; k++) {
      const po = this._P(o, k), pd = this._P(dd, k);
      const ro = ROLE_OFF[k], rd = ROLE_DEF[k];
      const fo = op && op.pos ? op.pos[ro] : null, fdp = dp && dp.pos ? dp.pos[rd] : null;
      if (fo) { po.tx = this._wx(fo[0]); po.ty = this._wy(fo[1]); }
      if (fdp) { pd.tx = this._wx(fdp[0]); pd.ty = this._wy(fdp[1]); }
      po.fx = dO; po.fy = 0; pd.fx = -dO; pd.fy = 0;
    }
    if (op && !op.pos) this._kickFormation(op);
  }
  _kickFormation(op) {
    const o = this.off, dd = 1 - o;
    const kicker = this._bestKicker(o, op.kind);
    this.kicker = kicker.id;
    const lats = [-4.4, 3.2, 6.2, -7.4, 9.4]; let li = 0;
    for (let k = 0; k < TEAM_SIZE; k++) {
      const p = this._P(o, k);
      if (p.id === kicker.id) { p.tx = this._wx(op.kind === 'punt' ? -8 : -6.5); p.ty = this._wy(0); }
      else if (k === 4) { p.tx = this._wx(-0.7); p.ty = this._wy(0); }
      else { p.tx = this._wx(-0.7); p.ty = this._wy(lats[li++ % lats.length]); }
    }
    const dlat = [-3, 3, -6, 6, -9, 9];
    for (let k = 0; k < TEAM_SIZE; k++) {
      const p = this._P(dd, k);
      if (k === 0 && op.kind === 'punt') { p.tx = this._wx(clamp(100 - this._yl(o, this.los) - 8, 12, 38)); p.ty = this._wy(0); }
      else { p.tx = this._wx(1.2); p.ty = this._wy(dlat[k]); }
    }
  }
  _bestKicker(team, kind) {
    let best = null, bs = -1;
    for (let k = 0; k < TEAM_SIZE; k++) { const p = this._P(team, k); const s = kind === 'punt' ? p.r.kickPower * 0.7 + p.r.kickAccuracy * 0.3 : p.r.kickPower * 0.4 + p.r.kickAccuracy * 0.6; if (s > bs) { bs = s; best = p; } }
    return best;
  }
  _teleportToTargets() { for (const p of this.players) { p.x = p.tx; p.y = p.ty; p.vx = p.vy = 0; p.st = ST.STAND; p.stT = 0; } this._ballToSpot(); }
  _ballToSpot() { const b = this.ball; b.x = this.los; b.y = this.ballY; b.z = 0.35; b.st = 'spot'; b.holder = -1; b.vx = b.vy = b.vz = 0; }

  // ---------------------------------------------------------------- main step
  step(inputs) {
    this.frame++;
    if (this.over) { this._moveIdle(); return; }
    const prev = this.prevIn;
    for (let s = 0; s < 2; s++) {
      let v = inputs && inputs[s] > 0 ? (inputs[s] >>> 0) : 0;
      if (this.tm[s].cpu) v = 0;
      this.I[s] = decode(v, prev[s]); prev[s] = v;
    }
    this.ev.length = this.ev.length; // (events are kept for the renderer; ring buffer)
    switch (this.phase) {
      case 'intro': this._stepIntro(); break;
      case 'select': this._stepSelect(); break;
      case 'presnap': this._stepPresnap(); break;
      case 'live': this._stepLive(); break;
      case 'dead': this._stepDead(); break;
      case 'between': this._stepBetween(); break;
      default: break;
    }
    this.phaseT++;
  }

  _tickRunoff() {
    if (this.runoff > 0 && this.clock > 0) { this.runoff--; this.clock--; if (this.clock <= 0) { this.clock = 0; this.runoff = 0; } }
  }
  _stepIntro() {
    this._walkToTargets(1);
    if (this.phaseT >= 150) this._beginSelect(false);
  }
  _walkToTargets(mul) {
    for (const p of this.players) {
      this._unEng(p);
      if (p.st === ST.DOWN) { p.stT++; if (p.stT > 30) { p.st = ST.GETUP; p.stT = 0; } p.ix = p.iy = 0; continue; }
      if (p.st === ST.GETUP) { p.stT++; if (p.stT > 24) { p.st = ST.STAND; p.stT = 0; } p.ix = p.iy = 0; continue; }
      if (p.st === ST.CELEB) { p.stT++; if (p.stT > 150) p.st = ST.STAND; continue; }
      const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d > 14) { p.x = p.tx - dx / d * 14; p.y = p.ty - dy / d * 14; }
      if (d < 0.08) { p.ix = p.iy = 0; } else { const s = Math.min(1, d / 1.4); p.ix = dx / d * s; p.iy = dy / d * s; }
      p.sp = mul;
    }
    this._integrate(false);
    for (const p of this.players) { if (p.st === ST.STAND || p.st === ST.RUN) { const f = Math.sqrt(p.ix * p.ix + p.iy * p.iy); if (f < 0.05 && p.st === ST.RUN) p.st = ST.STAND; } }
  }
  _moveIdle() { for (const p of this.players) { p.ix = p.iy = 0; } this._integrate(false); }

  // ---------------------------------------------------------------- select (huddle)
  _beginSelect(conv) {
    this.phase = 'select'; this.phaseT = 0;
    this.sel = { conv, offCall: 0, defCall: 0, offLock: false, defLock: false, aiO: 36 + ((this.rnd() * 40) | 0), aiD: 40 + ((this.rnd() * 40) | 0), max: 720 };
    this._setTargets(offPlay(2), defPlay(3), true);
    this.ctl[0] = this.ctl[1] = -1;
    this._emit('select', { conv });
  }
  _validOff(call) { if (call >= 1 && call <= 8) return true; if (this.sel.conv) return call === CALL_XP; return this.down >= 4 && (call === CALL_PUNT || call === CALL_FG); }
  _stepSelect() {
    const s = this.sel;
    this._walkToTargets(1);
    for (let t = 0; t < 2; t++) {
      if (this.tm[t].cpu) continue;
      const c = this.I[t].call; if (!c) continue;
      if (t === this.off) { if (!s.offLock && this._validOff(c)) { s.offCall = c; s.offLock = true; this._emit('lock', { team: t }); } }
      else if (!s.defLock && c >= 1 && c <= 5) { s.defCall = c; s.defLock = true; this._emit('lock', { team: t }); }
    }
    if (this.tm[this.off].cpu && !s.offLock && this.phaseT >= s.aiO) { s.offCall = this._cpuCallOff(); s.offLock = true; }
    if (this.tm[1 - this.off].cpu && !s.defLock && this.phaseT >= s.aiD) { s.defCall = this._cpuCallDef(); s.defLock = true; }
    this._timeoutCheck();
    this._tickRunoff();
    if (this.clock <= 0 && this.runoff === 0 && this.phaseT > 20 && !this.conv && !s.conv && this._periodOver()) { this._endPeriod(); return; }
    if (this.phaseT >= s.max) {
      if (!s.offLock) { s.offCall = this.down >= 4 && !s.conv ? (this._ydsFromGoal() <= 38 ? CALL_FG : CALL_PUNT) : s.conv ? CALL_XP : 2; s.offLock = true; }
      if (!s.defLock) { s.defCall = 3; s.defLock = true; }
    }
    if (s.offLock && s.defLock) this._beginPresnap();
  }
  _periodOver() { return this.clock <= 0; }
  _timeoutCheck() {
    for (let t = 0; t < 2; t++) if (!this.tm[t].cpu && this.I[t].dP && this.runoff > 0 && this.tm[t].to > 0) { this.tm[t].to--; this.runoff = 0; this._emit('timeout', { team: t }); this._emit('popup', { text: 'TIMEOUT', sub: this.tm[t].name, col: t }); }
  }
  _ydsFromGoal() { return Math.round(Math.abs(this._goal(this.off) - this.los)); }

  // ---------------------------------------------------------------- presnap
  _beginPresnap() {
    const s = this.sel;
    this.phase = 'presnap'; this.phaseT = 0;
    const op = s.offCall >= 9 ? kickPlayFor(s.offCall) : offPlay(s.offCall) || offPlay(2);
    const dp = defPlay(s.defCall) || defPlay(3);
    this.pend = { op, dp };
    this._setTargets(op, dp, false);
    this.snapAt = 60 + ((this.rnd() * 40) | 0);
    this._emit('presnap', { kind: op.kind });
  }
  _stepPresnap() {
    this._walkToTargets(1.3);
    this._timeoutCheck();
    this._tickRunoff();
    const o = this.off;
    let snap = false;
    if (!this.tm[o].cpu) { if (this.I[o].aP && this.phaseT >= 36) snap = true; }
    else if (this.phaseT >= this.snapAt) snap = true;
    if (this.phaseT >= CFG.playClock) snap = true;
    if (snap) { this.phase = 'live'; this.phaseT = 0; this._startPlay(); }
  }

  // ---------------------------------------------------------------- CPU play calling
  _cpuCallOff() {
    const r = this.rnd(), d = this.diff, own = this.off;
    if (this.sel.conv) { const trailing = this.tm[own].score < this.tm[1 - own].score; return trailing && this.tm[own].score + 1 < this.tm[1 - own].score - 0 && r < 0.3 * d.call ? 4 : CALL_XP; }
    const togo = Math.max(1, this.ydsToGo), yfg = this._ydsFromGoal(), secsLeft = this.clock / 60, lastQ = this.qs >= this.cfg.quarters, diff = this.tm[own].score - this.tm[1 - own].score;
    if (this.down >= 4) {
      const kickDist = yfg + 17;
      const desperate = lastQ && secsLeft < 45 && diff < 0;
      if (!desperate) {
        if (yfg <= 40 && !(togo <= 2 && yfg <= 14 && r < 0.5)) return CALL_FG;
        if (yfg > 40 && !(togo <= 1 && r < 0.35 && yfg < 70)) return CALL_PUNT;
      }
      return togo > 6 ? (r < 0.5 ? 5 : 6) : (r < 0.5 ? 2 : 4);
    }
    const twoMin = lastQ || this.qs * 2 >= this.cfg.quarters * 2 - 0 ? false : false;
    const hurry = secsLeft < 40 && diff < 0 && (lastQ || this.qs === this.cfg.quarters / 2);
    let wPass = togo >= 8 ? 0.75 : togo >= 5 ? 0.55 : togo <= 2 ? 0.3 : 0.45;
    if (hurry) wPass = 0.88;
    if (yfg <= 6) wPass *= 0.7;
    if (r < 1 - wPass) { const q = this.rnd(); return q < 0.35 ? 1 : q < 0.7 ? 3 : 2; }
    const q = this.rnd();
    if (togo <= 4) return q < 0.5 ? 4 : q < 0.8 ? 5 : q < 0.9 ? 7 : 8;
    if (togo >= 12) return q < 0.35 ? 6 : q < 0.65 ? 5 : q < 0.8 ? 7 : q < 0.9 ? 8 : 4;
    return q < 0.3 ? 4 : q < 0.6 ? 5 : q < 0.78 ? 6 : q < 0.9 ? 7 : 8;
  }
  _cpuCallDef() {
    const r = this.rnd(), togo = Math.max(1, this.ydsToGo), yfg = this._ydsFromGoal();
    if (this.sel.conv) return r < 0.5 ? 3 : 2;
    if (yfg <= 6) return r < 0.4 ? 1 : r < 0.7 ? 2 : 3;
    if (togo >= 12) return r < 0.4 ? 4 : r < 0.7 ? 3 : r < 0.85 ? 5 : 2;
    if (togo <= 3) return r < 0.4 ? 1 : r < 0.65 ? 2 : r < 0.85 ? 3 : 5;
    return r < 0.2 ? 1 : r < 0.4 ? 2 : r < 0.65 ? 3 : r < 0.8 ? 4 : 5;
  }

  // ---------------------------------------------------------------- play start
  _startPlay() {
    const { op, dp } = this.pend, o = this.off, dd = 1 - o;
    const P = this.play = { kind: op.kind, oid: op.id, did: dp.id, t: 0, snapT: 0, ballT: -1, thrown: false, caught: false, handed: false, hoT: -1, fleaStage: 0, scramble: false, turnover: false, startX: this.los,
      throwT: -1, deflect: 0, qb: this._qb(o).id, rb: this._P(o, 1).id, recv: this._recv(o).map(p => p.id), carrierTeam: o, kick: null, clockRuns: true, oob: false, td: false, fake: 0, sackable: true, rush: 0 };
    this.stPlays(o);
    for (let k = 0; k < TEAM_SIZE; k++) {
      const po = this._P(o, k), pd = this._P(dd, k);
      po.asg = op.asg ? (op.asg[ROLE_OFF[k]] || { t: 'idle' }) : { t: 'idle' };
      pd.asg = dp.asg ? (dp.asg[ROLE_DEF[k]] || { t: 'idle' }) : { t: 'idle' };
      po.wp = pd.wp = 0; po.eng = pd.eng = -1; po.cd = pd.cd = 0; po.tk = pd.tk = 0; po.tgt = pd.tgt = -1; po.hold = pd.hold = 0; po.st = pd.st = ST.STAND;
      pd.react = Math.max(3, Math.round(8 + (100 - pd.r.attention) * 0.12 + (pd.r.intelligence < 40 ? 4 : 0) + (this.tm[dd].cpu ? this.diff.react : 0)));
      pd.lane = k === 5 ? 1 : k === 4 ? -1 : (k % 2 ? 1 : -1);
    }
    const ball = this.ball, C = this._P(o, 4);
    if (op.kind === 'punt' || op.kind === 'fg' || op.kind === 'xp') {
      for (let k = 0; k < TEAM_SIZE; k++) {
        const po = this._P(o, k), pd = this._P(dd, k);
        po.asg = k === 4 || k === 5 ? { t: 'kblock' } : { t: 'cover' };
        pd.asg = op.kind === 'punt' ? (k === 0 ? { t: 'return' } : { t: 'rush' }) : { t: 'rush' };
      }
      this._P(o, 5).asg = { t: 'kblock' };
      const kk = this.players[this.kicker];
      kk.asg = { t: 'kick' };
      P.kick = { kind: op.kind, kicker: kk.id, t: 0, done: false };
      P.sackable = false;
    } else this._assignBlocks();
    ball.st = 'snap'; ball.u = 0; ball.x0 = C.x; ball.y0 = C.y; ball.holder = -1;
    C.st = ST.SNAP; C.stT = 0;
    this._emit('snap', { kind: op.kind });
  }
  stPlays(o) { this.tm[o].st.plays++; }

  _assignBlocks() { /* blockers pick targets lazily in the offense AI */ }

  // ---------------------------------------------------------------- live
  _stepLive() {
    const P = this.play; P.t++;
    this._updateControl();
    this._intents();
    this._integrate(true);
    this._separate();
    this._updateBlocks();
    this._updateBall();
    if (this.phase !== 'live') return;
    this._checkTackles();
    if (this.phase !== 'live') return;
    this._checkBounds();
    if (this.clock > 0 && P.clockRuns) { this.clock--; if (this.clock <= 0) { this.clock = 0; } }
    if (P.t > 60 * 40 && this.phase === 'live') this._endPlay({ type: 'tackle', x: this._focusPlayer().x, y: this._focusPlayer().y });
  }
  _focusPlayer() { const b = this.ball; return b.holder >= 0 ? this.players[b.holder] : { x: b.x, y: b.y }; }

  // ---- control: which player the human drives
  _humanOn(team) { return !this.tm[team].cpu; }
  _updateControl() {
    const P = this.play, b = this.ball;
    for (let t = 0; t < 2; t++) {
      if (!this._humanOn(t)) { this.ctl[t] = -1; continue; }
      if (t === this.off) {
        let c = -1;
        if (b.st === 'held' && b.holder >= 0 && this.players[b.holder].team === t) {
          c = b.holder;
          // the handoff / flea-flicker fake is automatic: nobody steers before the ball is really in a runner's hands
          if (!P.turnover && !P.scramble && c === P.qb && (P.kind === 'run' || (P.kind === 'trick' && P.fleaStage < 3))) c = -1;
          if (P.kind === 'trick' && P.fleaStage === 1 && c === P.rb) c = -1;
        }
        else if (b.st === 'snap' || b.st === 'spot') c = P.kick || P.kind === 'run' || P.kind === 'trick' ? -1 : this._qb(t).id;
        else if ((b.st === 'air' || b.st === 'kick') && b.target >= 0 && this.players[b.target].team === t) c = b.target;
        else if (b.st === 'loose') c = this._nearest(t, b.x, b.y, true);
        if (P.kick && !(b.st === 'held' && b.holder >= 0)) c = -1;
        if (P.kick && b.st === 'air') c = -1;
        this.ctl[t] = c;
      } else {
        const foc = this._focusPoint();
        const cur = this.ctl[t] >= 0 ? this.players[this.ctl[t]] : null;
        const bad = !cur || cur.team !== t || cur.st === ST.DOWN || cur.st === ST.STUN || cur.st === ST.GETUP;
        if (this.ctlHold[t] > 0) this.ctlHold[t]--;
        if (this.I[t].bP) {
          const list = this.players.filter(p => p.team === t && p.st !== ST.DOWN).map(p => ({ p, d: this._d2(p, foc) })).sort((a, b2) => a.d - b2.d || a.p.id - b2.p.id);
          if (list.length) { const ci = list.findIndex(e => e.p.id === this.ctl[t]); this.ctl[t] = list[(ci + 1) % list.length].p.id; this.ctlHold[t] = 70; }
        } else if (bad || this.ctlHold[t] <= 0) {
          const n = this._nearestTo(t, foc.x, foc.y);
          if (n >= 0 && (bad || !cur || this._d2(this.players[n], foc) < this._d2(cur, foc) - 1.6)) this.ctl[t] = n;
        }
      }
    }
  }
  _focusPoint() { const b = this.ball; if (b.st === 'air' || b.st === 'kick') return { x: b.x1, y: b.y1 }; if (b.holder >= 0) return this.players[b.holder]; return { x: b.x, y: b.y }; }
  _d2(p, q) { const dx = p.x - q.x, dy = p.y - q.y; return dx * dx + dy * dy; }
  _nearestTo(team, x, y) { let bi = -1, bd = 1e9; for (const p of this.players) { if (p.team !== team || p.st === ST.DOWN || p.st === ST.GETUP) continue; const dx = p.x - x, dy = p.y - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = p.id; } } return bi; }
  _nearest(team, x, y) { return this._nearestTo(team, x, y); }

  // ---- intents
  _go(p, tx, ty, sp, arrive) {
    const dx = tx - p.x, dy = ty - p.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d <= (arrive || 0.25)) { p.ix = 0; p.iy = 0; return d; }
    const s = Math.min(1, d / 0.9);
    p.ix = dx / d * s; p.iy = dy / d * s; p.sp = sp || 1; return d;
  }
  _intents() {
    const P = this.play, o = this.off;
    for (const p of this.players) {
      p.ix = 0; p.iy = 0; p.sp = 1;
      if (p.st === ST.DOWN || p.st === ST.GETUP || p.st === ST.STUN || p.st === ST.THROW || p.st === ST.LUNGE) continue;
      if (p.eng >= 0) continue;
      const ctl = this.ctl[p.team] === p.id && this._humanOn(p.team);
      if (ctl) this._humanIntent(p); else if (p.team === this.off) this._offenseAI(p); else this._defenseAI(p);
    }
    // human actions: throws, switch etc handled in humanIntent; kicks
    if (P.kick) this._kickStep();
  }

  _humanIntent(p) {
    const I = this.I[p.team], b = this.ball, P = this.play, off = p.team === this.off;
    p.ix = I.mx; p.iy = I.my;
    if (off) {
      const hasBall = b.holder === p.id && b.st === 'held';
      const qb = p.id === P.qb;
      if (hasBall && qb && (P.kind === 'pass' || (P.kind === 'trick' && P.fleaStage >= 3)) && !P.thrown && !P.kick) {
        const tg = I.aP ? 0 : I.bP ? 1 : I.cP ? 2 : -1;
        if (tg >= 0) { this._throw(p, this.players[P.recv[tg]], false); return; }
        if (I.dP) { P.fake = 24; this._emit('fake', {}); }
      }
      if (hasBall && !qb || (hasBall && qb && P.scramble)) this._carrierMoves(p, I);
      if (hasBall && qb && !P.thrown && P.kind !== 'pass' && P.kind !== 'trick') { /* QB before a handoff: AI does the handoff */ }
      if (!hasBall && b.st === 'air' && b.target === p.id) {
        if (I.aP && p.dive <= 0 && p.stunT <= 0) { p.dive = 14; }
        // catch assist: with the stick neutral the target runs to the ball by himself (a thumb on a touch stick is free for the A button); any stick input takes over
        if (I.mx === 0 && I.my === 0) { this._go(p, b.x1, b.y1, b.auto ? 0.6 : 1.06, 0.15); return; }
      }
    } else {
      if (I.cP && p.sprintCD <= 0) { p.sprintT = 45; p.sprintCD = 200; }
      if (I.aP) this._tryLunge(p, true);
      if (I.aP && p.st === ST.BLOCK) { p.engT -= 10; }
      if (I.aP && (b.st === 'air') && p.lungeCD <= 0) p.dive = 14;
    }
    if (I.mx === 0 && I.my === 0) { p.ix = 0; p.iy = 0; }
  }
  _carrierMoves(p, I) {
    if (I.bP && p.jukeT <= 0 && p.spinT <= 0) { p.jukeT = 18; const px = -p.fy, py = p.fx; const sgn = (I.mx * px + I.my * py) >= 0 ? 1 : -1; p.vx += px * sgn * 5; p.vy += py * sgn * 5; this._emit('juke', { id: p.id }); }
    if (I.cP && p.spinT <= 0 && p.jukeT <= 0) { p.spinT = 24; }
    if (I.aP && p.dive <= 0 && p.stunT <= 0) { p.dive = 12; p.vx += p.fx * 5.5; p.vy += p.fy * 5.5; }
    if (p.spinT > 0) p.sp = 0.8;
  }
  _tryLunge(p, human) {
    if (p.lungeCD > 0 || p.st === ST.BLOCK || p.eng >= 0 || p.st === ST.LUNGE) return false;
    const c = this.ball.holder >= 0 ? this.players[this.ball.holder] : null;
    let dx = p.fx, dy = p.fy;
    if (c && c.team !== p.team) {
      const ddx = c.x + c.vx * 0.12 - p.x, ddy = c.y + c.vy * 0.12 - p.y, d = Math.sqrt(ddx * ddx + ddy * ddy);
      if (d < 5.5 && d > 0.01) { dx = ddx / d; dy = ddy / d; }
    } else if (human && (this.I[p.team].mx || this.I[p.team].my)) { dx = this.I[p.team].mx; dy = this.I[p.team].my; const l = Math.sqrt(dx * dx + dy * dy) || 1; dx /= l; dy /= l; }
    p.st = ST.LUNGE; p.stT = 0; p.lx = dx; p.ly = dy; p.fx = dx; p.fy = dy; p.lungeT = 14; p.lungeCD = 55;
    return true;
  }

  // ---- offense AI
  _offenseAI(p) {
    const P = this.play, b = this.ball, a = p.asg || { t: 'idle' }, dO = this.dirO, o = this.off;
    const holder = b.holder >= 0 ? this.players[b.holder] : null;
    const iAmHolder = holder === p && b.st === 'held';
    if (P.kick) { this._kickAI(p, a); return; }
    // ball in the air to me: track it
    if ((b.st === 'air') && b.target === p.id) {
      const u = b.u;
      this._go(p, b.x1, b.y1, b.auto ? 0.6 : 1.06, 0.15);
      if (!b.auto && u > 0.9 && p.dive <= 0 && this.rnd() < 0.05) p.dive = 10;
      return;
    }
    if (iAmHolder) {
      if (p.id === P.qb && !P.turnover && !P.scramble && (P.kind === 'pass' || (P.kind === 'run' && !P.handed) || (P.kind === 'trick' && (P.fleaStage === 0 || P.fleaStage === 3)))) { this._qbAI(p, a); return; }
      if (P.kind === 'trick' && P.fleaStage === 1 && p.id === P.rb) {
        this._go(p, this._wx(1.2), this.ballY, 0.8, 0.3);
        if (P.t - P.fleaT >= 24) this._pitch(p, this._qb(o));
        return;
      }
      this._carrierAI(p); return;
    }
    if (p.id === P.qb && !P.turnover) { this._qbAI(p, a); return; }
    // downfield: once the ball is carried by a teammate, escort
    if (P.turnover || P.caught || (P.handed && P.kind !== 'trick')) { this._blockAI(p, true); return; }
    switch (a.t) {
      case 'route': {
        const wp = a.pts[p.wp];
        if (wp) { const tx = this._wx(wp[0]), ty = this._wy(wp[1]); const d = this._go(p, tx, ty, 1, 0.5); if (d < 0.9) p.wp++; }
        else { this._go(p, p.x, p.y, 0, 0.3); }
        break;
      }
      case 'carry': {
        const qb = this._qb(o);
        if (!P.handed && P.fleaStage < 3) {
          if (P.kind === 'trick' && P.fleaStage === 2) { this._go(p, this._wx(-1), p.y, 0.8, 0.3); return; }
          if (b.st !== 'held') { this._go(p, qb.x - dO * 0.5, qb.y + (p.y > qb.y ? 0.6 : -0.6), 0.9, 0.2); break; }
          this._go(p, qb.x + dO * 0.3, qb.y + p.bias * 0.4, 1, 0.2);
        } else if (P.kind === 'trick' && P.fleaStage >= 2) { this._go(p, p.x, p.y, 0, 0.3); }
        else this._blockAI(p, true);
        break;
      }
      case 'block': case 'lead': this._blockAI(p, a.t === 'lead'); break;
      default: this._go(p, p.tx, p.ty, 0.5, 0.4);
    }
  }
  _pitch(from, to) {
    const P = this.play, b = this.ball;
    b.st = 'air'; b.auto = 1; b.holder = -1; b.thrower = from.id; b.target = to.id; b.u = 0; b.T = 16; b.x0 = from.x; b.y0 = from.y; b.z0 = 1.2; b.ap = 0.12;
    b.x1 = to.x; b.y1 = to.y; b.away = 0; P.fleaStage = 2; P.fleaT2 = P.t;
    this._emit('pitch', {});
  }
  _qbAI(p, a) {
    const P = this.play, b = this.ball, dO = this.dirO, o = this.off;
    if (b.st !== 'held' || b.holder !== p.id) {
      if (P.kind === 'trick' && (P.fleaStage === 1 || P.fleaStage === 2)) { this._go(p, this._wx(-8), this.ballY, 0.9, 0.3); }
      else if (P.thrown || P.handed) this._go(p, p.x, p.y, 0, 0.3);
      return;
    }
    if (P.ballT < 0) P.ballT = P.t;
    const hold = P.t - P.ballT;
    if (P.kind === 'run') {
      // hand off
      const rb = this.players[P.rb];
      if (!P.handed) {
        this._go(p, p.x, p.y, 0, 0.3);
        const d = dist(p, rb);
        if (hold >= CFG.handoffAt && (d < 1.7 || hold > 50)) this._handoff(p, rb);
      }
      return;
    }
    if (P.kind === 'trick') {
      const rb = this.players[P.rb];
      if (P.fleaStage === 0) {
        this._go(p, p.x, p.y, 0, 0.3);
        if (hold >= CFG.handoffAt && (dist(p, rb) < 1.7 || hold > 50)) { this._handoff(p, rb); P.fleaStage = 1; P.fleaT = P.t; }
      } else if (P.fleaStage === 3) { this._pocket(p); if (this.tm[o].cpu) this._passDecision(p, hold, true); }
      return;
    }
    // pass: drop back, set, then read
    const dropX = this._wx(-a.d), dropY = this.ballY;
    const dd = dist(p, { x: dropX, y: dropY });
    if (dd > 0.4 && hold < 70) this._go(p, dropX, dropY, 0.85, 0.3);
    else this._pocket(p);
    if (this.tm[o].cpu) this._passDecision(p, hold, false);
  }
  _pocket(p) {
    // slide away from the nearest unblocked rusher
    let nd = 1e9, nr = null;
    for (const d of this.players) { if (d.team === p.team || d.st === ST.DOWN || d.eng >= 0) continue; const dd = this._d2(d, p); if (dd < nd) { nd = dd; nr = d; } }
    if (nr && nd < 16) { const dx = p.x - nr.x, dy = p.y - nr.y; const l = Math.sqrt(dx * dx + dy * dy) || 1; p.ix = dx / l * 0.5; p.iy = dy / l * 0.9; p.sp = 0.9; if (p.y < 6) p.iy = Math.abs(p.iy); if (p.y > FW - 6) p.iy = -Math.abs(p.iy); }
  }
  _handoff(qb, rb) {
    const P = this.play, b = this.ball;
    b.holder = rb.id; b.st = 'held'; P.handed = true; P.hoT = P.t; rb.wp = 0; rb.hold = 0; qb.st = ST.STAND;
    this._emit('handoff', {});
  }
  _passDecision(qb, hold, flea) {
    const P = this.play, dO = this.dirO, d = this.diff;
    if (P.thrown || P.fake > 0) return;
    const inte = qb.r.intelligence;
    const readT = (flea ? 20 : (qb.asg && qb.asg.rd) || 40) + d.read + (100 - inte) * 0.18;
    if (hold < readT) return;
    if ((hold & 3) !== 0) return;
    let rushers = 0, nearest = 99;
    for (const x of this.players) { if (x.team === qb.team || x.st === ST.DOWN || x.eng >= 0) continue; const dd = dist(x, qb); if (dd < nearest) nearest = dd; if (dd < 3.2) rushers++; }
    let best = null, bv = -1e9, bo = 0;
    const need = d.open - Math.min(0.6, (hold - readT) * 0.004);
    for (let i = 0; i < 3; i++) {
      const r = this.players[P.recv[i]];
      if (r.st === ST.DOWN) continue;
      const px = r.x + r.vx * 0.45, py = r.y + r.vy * 0.45;
      let o = 9;
      for (const x of this.players) { if (x.team === qb.team || x.st === ST.DOWN) continue; const dd = Math.sqrt((x.x + x.vx * 0.3 - px) * (x.x + x.vx * 0.3 - px) + (x.y + x.vy * 0.3 - py) * (x.y + x.vy * 0.3 - py)); if (dd < o) o = dd; }
      const depth = (r.x - qb.x) * dO, dq = dist(r, qb);
      if (dq > 40 || py < 1 || py > FW - 1) continue;
      const val = o * 1.0 + Math.max(0, depth) * 0.07 - (depth < -1 ? 2 : 0);
      if (val > bv) { bv = val; best = r; bo = o; }
    }
    const pressured = nearest < 2.3;
    const timeUp = hold > 190;
    if (best && (bo >= need || (pressured && bo >= 0.9) || (timeUp && bo >= 0.6))) { this._throw(qb, best, false); return; }
    if (pressured || timeUp) {
      if (hold > 150 || nearest < 1.4) {
        // nobody open: run if there is a lane, else throw it away
        if (this.rnd() < 0.5 && !flea && qb.y > 5 && qb.y < FW - 5) { P.scramble = true; return; }
        const edgeY = qb.y < FW / 2 ? -3 : FW + 3;
        this._throwTo(qb, null, qb.x + dO * 2, edgeY, true);
      }
    }
  }
  _carrierAI(p) {
    const dO = this.dirO, P = this.play, b = this.ball;
    const atkx = dO, step = 0.35;
    // candidate directions (relative to the attack direction)
    const cs = [[1, 0], [0.9397, 0.342], [0.9397, -0.342], [0.766, 0.6428], [0.766, -0.6428], [0.5, 0.866], [0.5, -0.866]];
    let bestS = -1e9, bd = null;
    const asg = p.asg, hole = asg && asg.t === 'carry' && P.hoT >= 0 && asg.pts[p.wp] ? asg.pts[p.wp] : null;
    let hx = 0, hy = 0;
    if (hole) { const tx = this._wx(hole[0]), ty = this._wy(hole[1]); const dx = tx - p.x, dy = ty - p.y, l = Math.sqrt(dx * dx + dy * dy) || 1; hx = dx / l; hy = dy / l; if (l < 1.1) p.wp++; }
    const dirNow = p.vx * p.vx + p.vy * p.vy > 1 ? Math.sqrt(p.vx * p.vx + p.vy * p.vy) : 0;
    for (const c of cs) {
      const dx = c[0] * atkx, dy = c[1];
      let clear = 4.5;
      for (const d of this.players) {
        if (d.team === p.team || d.st === ST.DOWN || d.st === ST.GETUP) continue;
        const wx = d.x + d.vx * 0.25 - p.x, wy = d.y + d.vy * 0.25 - p.y, t = wx * dx + wy * dy;
        if (t < -0.6 || t > 8) continue;
        const perp = Math.abs(wx * dy - wy * dx);
        const s = perp + Math.max(0, t) * 0.22 - (d.eng >= 0 ? 0 : 0);
        if (s < clear) clear = s;
      }
      let sc = c[0] * 1.2 + (clear / 4.5) * 1.5;
      if (hole) sc += (dx * hx + dy * hy) * 0.9;
      const ny = p.y + dy * 4;
      if (ny < 2.2) sc -= (2.2 - ny) * 0.7; if (ny > FW - 2.2) sc -= (ny - (FW - 2.2)) * 0.7;
      if (dirNow > 0) sc += (dx * p.vx + dy * p.vy) / dirNow * 0.25;
      if (sc > bestS) { bestS = sc; bd = [dx, dy]; }
    }
    p.ix = bd[0]; p.iy = bd[1];
    // AI juke / dive
    if (this.tm[p.team].cpu) {
      let nd = 99, nde = null;
      for (const d of this.players) { if (d.team === p.team || d.st === ST.DOWN || d.st === ST.STUN) continue; const dd = dist(d, p); if (dd < nd) { nd = dd; nde = d; } }
      if (nde && nd < 2.2 && p.jukeT <= 0 && p.spinT <= 0 && this.rnd() < 0.045 + p.r.coordination * 0.0007) { if (this.rnd() < 0.55) p.jukeT = 18; else p.spinT = 24; }
      if (p.spinT > 0) p.sp = 0.85;
      const gl = (this._goal(p.team) - p.x) * dO;
      if (gl < 3.2 && nd < 2.2 && p.dive <= 0 && this.rnd() < 0.08) p.dive = 12;
    }
  }
  _blockAI(p, downfield) {
    const P = this.play, dO = this.dirO, b = this.ball;
    let carrier = b.holder >= 0 ? this.players[b.holder] : null;
    if ((!carrier || carrier.id === P.qb) && P.kind === 'run') carrier = this.players[P.rb];
    // pick (and keep) a target defender
    let t = p.tgt >= 0 ? this.players[p.tgt] : null;
    if (!t || t.team === p.team || t.st === ST.DOWN || (t.eng >= 0 && t.eng !== p.id) || (P.t - p.aiT) > 25) {
      let bd = 1e9, bi = null;
      for (const d of this.players) {
        if (d.team === p.team || d.st === ST.DOWN || d.st === ST.GETUP || (d.eng >= 0 && d.eng !== p.id)) continue;
        if (downfield === false && (d.x - p.x) * dO < -1.5) continue;
        let sc = this._d2(d, p);
        if (carrier && carrier.team === p.team && carrier.id !== p.id) { const cx = this._d2(d, carrier); sc = sc * 0.4 + cx * 0.9; }
        if (d.k === 4 || d.k === 5) sc *= 0.8;
        if (sc < bd) { bd = sc; bi = d; }
      }
      p.tgt = bi ? bi.id : -1; p.aiT = P.t; t = bi;
    }
    if (!t) { this._go(p, p.x, p.y, 0, 0.3); return; }
    const anchor = this.players[P.qb];
    const useC = carrier && carrier.team === p.team && (P.kind === 'run' || carrier.id !== P.qb);
    let ax = useC ? carrier.x : anchor.x, ay = useC ? carrier.y : anchor.y;
    let dx = ax - t.x, dy = ay - t.y; const l = Math.sqrt(dx * dx + dy * dy) || 1;
    const px = t.x + dx / l * 0.9, py = t.y + dy / l * 0.9;
    this._go(p, px, py, 1.02, 0.12);
  }
  _kickAI(p, a) {
    const P = this.play, k = P.kick, dO = this.dirO;
    if (a.t === 'cover' && P.t > 24 && !k.done) { this._go(p, this._wx(60), p.y, 1, 1); }
    else if (a.t === 'cover') this._go(p, p.x, p.y, 0, 0.3);
    else if (a.t === 'kblock') this._go(p, p.x, p.y, 0, 0.3);
    else if (a.t === 'kick') { /* kicker handled in _kickStep */ }
    // after the kick: cover team sprints at the returner / carrier
    if (k.done && k.kind === 'punt' && this.ball.holder < 0 && a.t === 'cover') { const f = this._focusPoint(); this._go(p, f.x, f.y, 1, 0.5); }
  }

  // ---- defense AI
  _defenseAI(p) {
    const P = this.play, b = this.ball, a = p.asg || { t: 'idle' }, dO = this.dirO, o = this.off, diff = this.tm[p.team].cpu ? this.diff : DIFF.normal;
    const holder = b.holder >= 0 ? this.players[b.holder] : null;
    if (P.kick) { this._kickDefAI(p, a); return; }
    if (P.t < p.react) { this._go(p, p.x, p.y, 0, 0.3); if (a.t === 'rush' || a.t === 'contain') { p.ix = dO * 0.01; } return; }
    // possession changed during the play: everyone converges on the ball
    // the ball is in the air
    if (b.st === 'air' && !b.auto) {
      const since = P.t - P.throwT;
      const mine = a.t === 'man' && P.recv[a.r] === b.target;
      const dist2 = (p.x - b.x1) * (p.x - b.x1) + (p.y - b.y1) * (p.y - b.y1);
      if (since > p.react + 4 && (mine || dist2 < 18 * 18 || a.t === 'zone')) {
        // go to the landing spot; the closer I am the harder I go, and I jump for it at the end
        this._go(p, b.x1, b.y1, 1.04, 0.1);
        if (b.u > 0.88 && dist2 < 4 && p.dive <= 0 && p.lungeCD <= 0 && this.rnd() < 0.08) p.dive = 14;
        return;
      }
    }
    const carrying = holder && holder.team === o && b.st === 'held';
    if (carrying && P.kind === 'run' && !P.handed && a.t !== 'rush' && P.t < 22 + p.react) { this._go(p, p.x, p.y, 0.3, 0.3); return; }
    if (carrying && P.kind === 'trick' && P.fleaStage < 3 && !(a.t === 'rush' || p.k === 1)) { /* only the line and the linebacker bite on the fake */ }
    else if (carrying) {
      const qbPassing = holder.id === P.qb && !P.turnover && (P.kind === 'pass' || (P.kind === 'trick' && P.fleaStage === 3)) && (holder.x - this.los) * dO < 0.8;
      if (P.turnover || P.caught || P.kind === 'run' || P.kind === 'punt' || (P.kind === 'trick' && P.fleaStage < 3) || (holder.id !== P.qb) || !qbPassing) { this._pursue(p, holder, diff); return; }
    }
    if (b.st === 'loose') { this._go(p, b.x, b.y, 1.03, 0.3); return; }
    if (b.st === 'air' && b.auto) { this._go(p, p.x, p.y, 0, 0.3); return; }
    if (P.fake > 0 && (a.t === 'man' || a.t === 'zone') && p.bias > -0.2 && P.fake > 12) { p.sp = 0.2; }
    const qb = this._qb(o);
    switch (a.t) {
      case 'rush': {
        const tgt = (holder && holder.team === o) ? holder : qb;
        // run plays: the QB gives it away: flow to the handoff
        const tx = tgt.x + dO * 0.0, ty = tgt.y + p.lane * 0.9 * (dist(p, tgt) > 4 ? 1 : 0.2);
        this._go(p, tx, ty, 1.0, 0.2);
        break;
      }
      case 'contain': {
        const side = p.y < qb.y ? -1 : 1;
        const dq = dist(p, qb);
        if (dq < 6 || (P.t > 50)) this._go(p, qb.x, qb.y, 1, 0.2);
        else this._go(p, qb.x - dO * 0.5 * 0 + 0, qb.y + side * 5.5, 1, 0.3);
        break;
      }
      case 'man': {
        const r = this.players[P.recv[a.r]];
        if (r.st === ST.DOWN) { this._go(p, r.x, r.y, 0.7, 0.5); break; }
        const lead = 0.3 - p.r.coordination * 0.001;
        const tx = r.x + r.vx * lead + dO * (0.55 + (100 - p.r.speed) * 0.005), ty = r.y + r.vy * lead + p.bias * 0.5;
        this._go(p, tx, ty, 1.04, 0.12);
        break;
      }
      case 'zone': {
        const cx = this._wx(a.f), cy = this._wy(a.l);
        let best = null, bd = a.r * a.r;
        for (const rr of P.recv) { const r = this.players[rr]; if (r.st === ST.DOWN) continue; const dd = (r.x - cx) * (r.x - cx) + (r.y - cy) * (r.y - cy) * 0.7; if (dd < bd) { bd = dd; best = r; } }
        if (best && (best.x - this.los) * dO > -3) this._go(p, best.x + best.vx * 0.25 + dO * 0.9, best.y + best.vy * 0.25, 1, 0.15);
        else this._go(p, cx, cy, 0.85, 0.5);
        // QB scramble: come up
        if (qb.st !== ST.DOWN && b.holder === qb.id && (qb.x - this.los) * dO > 1.5) this._pursue(p, qb, diff);
        break;
      }
      case 'spy': {
        const tgt = qb;
        if ((tgt.x - this.los) * dO > 0.8 && b.holder === qb.id) this._pursue(p, tgt, diff);
        else this._go(p, this._wx(Math.max(2.5, ((tgt.x - this.los) * dO) + 6.5)), tgt.y + (tgt.y - FW / 2) * 0, 0.95, 0.3);
        break;
      }
      default: this._go(p, p.tx, p.ty, 0.5, 0.5);
    }
  }
  _pursue(p, c, diff) {
    const d = dist(p, c);
    const t = Math.min(1.1, d / Math.max(4, p.spd * 0.95));
    let tx = c.x + c.vx * t * 0.9, ty = c.y + c.vy * t * 0.9;
    // cut off angle: aim a little ahead toward the carrier's goal
    this._go(p, tx, ty, (this.play.kind === 'run' && (c.x - this.los) * this.dirO < 0.3 ? 0.93 : 1.0) * (diff ? diff.spd : 1), 0.05);
    // lunge when close
    if (d < 1.9 && d > 0.7 && this.tm[p.team].cpu && p.lungeCD <= 0 && p.st !== ST.LUNGE && this.rnd() < 0.2 + (p.r.attention * 0.002)) this._tryLunge(p, false);
  }
  _kickDefAI(p, a) {
    const P = this.play, k = P.kick, b = this.ball, dO = this.dirO;
    if (a.t === 'return') {
      if (b.st === 'kick' || (b.st === 'air' && b.target < 0)) this._go(p, b.x1, b.y1, 1.0, 0.2);
      else if (b.holder === p.id) this._carrierAI(p);
      else if (b.st === 'loose') this._go(p, b.x, b.y, 1, 0.3);
      return;
    }
    if (b.holder >= 0 && this.players[b.holder].team !== p.team) { this._pursue(p, this.players[b.holder], null); return; }
    if (k.done && k.kind === 'punt') { const f = this._focusPoint(); this._go(p, f.x, f.y, 1, 0.5); return; }
    if (P.t > 28) { const kk = this.players[k.kicker]; this._go(p, kk.x, kk.y, 1.0, 0.3); }
    else this._go(p, p.x, p.y, 0, 0.3);
  }

  // ---------------------------------------------------------------- throwing
  _throw(qb, target, away) { this._throwTo(qb, target, target.x, target.y, away); }
  _throwTo(qb, target, ax, ay, away) {
    const P = this.play, b = this.ball, d = this.diff;
    const v = CFG.ballSpeedBase + CFG.ballSpeedPer * qb.r.arm;
    let tx = ax, ty = ay;
    if (target) {
      let T = dist(qb, target) / v;
      for (let i = 0; i < 2; i++) { tx = target.x + target.vx * T; ty = target.y + target.vy * T; T = Math.sqrt((tx - qb.x) * (tx - qb.x) + (ty - qb.y) * (ty - qb.y)) / v; }
      // accuracy
      let press = 0; for (const x of this.players) if (x.team !== qb.team && x.st !== ST.DOWN && dist(x, qb) < 2.5) press++;
      const dd = Math.sqrt((tx - qb.x) * (tx - qb.x) + (ty - qb.y) * (ty - qb.y));
      const err = ((100 - qb.r.throwing) / 100) * 3.4 * (0.35 + dd / 26) + press * 0.5 + (P.fake > 0 ? 0.0 : 0);
      const ang = this.rnd() * 6.2831853, mag = (this.rnd() * 0.8 + 0.2) * err;
      const ex = ANG[Math.floor(ang / 6.2831853 * 64) & 63];
      tx += ex[0] * mag; ty += ex[1] * mag;
      ty = clamp(ty, -2, FW + 2);
    }
    const dx = tx - qb.x, dy = ty - qb.y, dist0 = Math.sqrt(dx * dx + dy * dy) || 0.1;
    const T = clamp(dist0 / v, 0.3, 2.6);
    b.st = 'air'; b.holder = -1; b.thrower = qb.id; b.target = target ? target.id : -1; b.u = 0; b.T = Math.round(T * 60);
    b.x0 = qb.x; b.y0 = qb.y; b.x1 = tx; b.y1 = ty; b.z0 = 1.7; b.ap = 1.3 * T * T; b.auto = 0; b.away = away ? 1 : 0;
    b.x = qb.x; b.y = qb.y; b.z = 1.7;
    P.thrown = true; P.throwT = P.t; P.away = away ? 1 : 0;
    qb.st = ST.THROW; qb.stT = 0; qb.fx = dx / dist0; qb.fy = dy / dist0;
    if (target) { this.tm[qb.team].st.att++; }
    this._emit('throw', { id: qb.id, target: b.target });
  }

  // ---------------------------------------------------------------- integrate / separate
  _integrate(live) {
    const P = this.play;
    for (const p of this.players) {
      if (p.cd > 0) p.cd--; if (p.tk > 0) p.tk--; if (p.lungeCD > 0) p.lungeCD--; if (p.jukeT > 0) p.jukeT--; if (p.spinT > 0) p.spinT--;
      if (p.sprintT > 0) p.sprintT--; if (p.sprintCD > 0) p.sprintCD--; if (p.freeT > 0) p.freeT--; if (p.slow > 0) p.slow--; if (p.dive > 0) p.dive--; if (p.stunT > 0) p.stunT--;
      const carrier = this.ball.holder === p.id && this.ball.st === 'held';
      // state timers
      if (p.st === ST.THROW) { p.stT++; if (p.stT > 16) { p.st = ST.STAND; p.stT = 0; } }
      else if (p.st === ST.STUN) { p.stT++; if (p.stT > (p.stunT > 0 ? 99 : 22)) { p.st = ST.STAND; p.stT = 0; } }
      else if (p.st === ST.DOWN) { p.stT++; }
      else if (p.st === ST.GETUP) { p.stT++; if (p.stT > 24) { p.st = ST.STAND; p.stT = 0; } }
      else if (p.st === ST.CELEB) { p.stT++; }
      else if (p.st === ST.SNAP) { p.stT++; if (p.stT > 16) { p.st = ST.STAND; p.stT = 0; } }
      else if (p.st === ST.KICK) { p.stT++; if (p.stT > 22) { p.st = ST.STAND; p.stT = 0; } }
      else if (p.st === ST.LUNGE) {
        p.stT++; p.lungeT--;
        p.vx = p.lx * 10.2; p.vy = p.ly * 10.2;
        if (p.lungeT <= 0) { p.st = ST.STUN; p.stT = 0; p.lungeCD = 40; }
      }
      let tvx = 0, tvy = 0;
      const frozen = p.st === ST.DOWN || p.st === ST.GETUP || p.st === ST.STUN || p.st === ST.CELEB || p.st === ST.SNAP || p.st === ST.KICK;
      if (p.st === ST.LUNGE) { /* velocity already set */ }
      else if (p.eng >= 0) { p.vx *= 0.6; p.vy *= 0.6; }
      else {
        let m = p.spd * p.sp * (carrier ? (this.play && this.play.kind === 'run' && p.id === this.play.rb && !this.play.turnover ? 1.08 : 0.97) : 1);
        if (this.tm[p.team].cpu) m *= this.diff.spd;
        if (p.sprintT > 0) m *= 1.13; if (p.freeT > 0) m *= 1.07; if (p.slow > 0) m *= 0.8;
        if (p.dive > 0) m *= 1.12;
        if (p.st === ST.THROW) m *= 0.15;
        if (frozen) m = 0;
        tvx = p.ix * m; tvy = p.iy * m;
        const dvx = tvx - p.vx, dvy = tvy - p.vy, dl = Math.sqrt(dvx * dvx + dvy * dvy);
        const ac = (tvx === 0 && tvy === 0 ? CFG.decel : CFG.accel) * DT * (p.jukeT > 0 ? 3 : 1);
        if (dl > ac) { p.vx += dvx / dl * ac; p.vy += dvy / dl * ac; } else { p.vx = tvx; p.vy = tvy; }
      }
      p.x += p.vx * DT; p.y += p.vy * DT;
      p.x = clamp(p.x, 0.6, FL - 0.6);
      if (!(live && carrier)) p.y = clamp(p.y, -3, FW + 3);
      const sp2 = p.vx * p.vx + p.vy * p.vy;
      if (sp2 > 0.36) {
        const sp = Math.sqrt(sp2), nx = p.vx / sp, ny = p.vy / sp;
        if (p.st !== ST.LUNGE && p.st !== ST.THROW) { const k = 0.35; let fx = p.fx + (nx - p.fx) * k, fy = p.fy + (ny - p.fy) * k; const l = Math.sqrt(fx * fx + fy * fy) || 1; p.fx = fx / l; p.fy = fy / l; }
        if (p.st === ST.STAND || p.st === ST.RUN) p.st = ST.RUN;
      } else if (p.st === ST.RUN) p.st = ST.STAND;
    }
  }
  _separate() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i]; if (a.st === ST.DOWN) continue;
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j]; if (b.st === ST.DOWN) continue;
        if (a.eng === b.id) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, R = 0.62;
        if (d2 < R * R && d2 > 1e-6) {
          const d = Math.sqrt(d2), push = (R - d) * 0.35;
          const nx = dx / d, ny = dy / d;
          const wa = a.eng >= 0 ? 0.3 : 1, wb = b.eng >= 0 ? 0.3 : 1;
          a.x -= nx * push * wa; a.y -= ny * push * wa; b.x += nx * push * wb; b.y += ny * push * wb;
        }
      }
    }
  }

  // ---------------------------------------------------------------- blocking
  _engage(blk, d) {
    const P = this.play;
    const bs = (blk.r.block1 + blk.r.block2 + blk.r.block3) / 3, ds = d.r.aggression * 0.55 + d.r.coordination * 0.2 + (d.k === 4 || d.k === 5 ? 15 : 0);
    let dur = 20 + bs * 0.55 - ds * 0.22 + this.rnd() * 38;
    const passPlay = P.kind === 'pass' || P.kind === 'trick';
    if (d.asg && (d.asg.t === 'rush' || d.asg.t === 'contain') && passPlay) dur *= 0.78;
    if (d.team !== this.off && this.tm[d.team].cpu) dur *= (1 - this.diff.tkl * 0.8);
    dur = Math.max(14, dur);
    blk.eng = d.id; d.eng = blk.id; blk.engT = Math.round(dur); d.engT = blk.engT; blk.st = ST.BLOCK; d.st = ST.BLOCK; blk.stT = d.stT = 0;
    blk.adv = bs - ds;
  }
  _unEng(p) { if (p.eng >= 0) { const q = this.players[p.eng]; if (q && q.eng === p.id) { q.eng = -1; if (q.st === ST.BLOCK) q.st = ST.STAND; } p.eng = -1; if (p.st === ST.BLOCK) p.st = ST.STAND; } }
  _release(blk, d, defWon) {
    blk.eng = -1; d.eng = -1; blk.st = ST.STAND; d.st = ST.STAND; blk.cd = 22; d.freeT = 24; blk.stT = d.stT = 0; blk.tgt = -1;
  }
  _updateBlocks() {
    const P = this.play, dO = this.dirO;
    for (const p of this.players) {
      if (p.eng < 0 && p.team === this.off && p.cd <= 0 && p.st !== ST.DOWN && p.st !== ST.STUN && p.st !== ST.GETUP && !(P.kick && P.kick.done && false)) {
        const isBlk = p.asg && (p.asg.t === 'block' || p.asg.t === 'lead' || p.asg.t === 'kblock' || (P.caught && p.id !== this.ball.holder) || (P.handed && p.id !== this.ball.holder && p.id !== P.qb));
        if (isBlk && !(this.ball.holder === p.id) && !(p.id === P.qb)) {
          for (const d of this.players) {
            if (d.team === p.team || d.eng >= 0 || d.st === ST.DOWN || d.st === ST.GETUP || d.st === ST.STUN || d.st === ST.LUNGE) continue;
            if (this.ball.holder === d.id) continue;
            const dx = d.x - p.x, dy = d.y - p.y;
            if (dx * dx + dy * dy < 0.95 * 0.95) { this._engage(p, d); break; }
          }
        }
      }
    }
    for (const p of this.players) {
      if (p.eng < 0 || p.team !== this.off) continue;
      const d = this.players[p.eng];
      if (!d || d.eng !== p.id || d.st === ST.DOWN) { p.eng = -1; if (p.st === ST.BLOCK) p.st = ST.STAND; if (d && d.eng === p.id) d.eng = -1; continue; }
      let dx = d.x - p.x, dy = d.y - p.y; const l = Math.sqrt(dx * dx + dy * dy) || 0.001;
      const ux = dx / l, uy = dy / l;
      let pv = clamp(0.25 + (p.adv || 0) / 70, -0.2, 1.1);
      if (P.kind === 'run' || P.kind === 'trick' && P.handed) pv += 0.25;
      // the defender's controller / rusher fights sideways
      const dc = this.ctl[d.team] === d.id && this._humanOn(d.team);
      if (dc && this.I[d.team].aP) p.engT -= 12;   // mash A to shake the blocker
      let sx = 0, sy = 0;
      if (dc) { sx = this.I[d.team].mx * 0.9; sy = this.I[d.team].my * 0.9; } else if (d.asg && (d.asg.t === 'rush' || d.asg.t === 'contain')) { sx = 0; sy = d.lane * 0.2; }
      p.x += (ux * pv + sx) * DT; p.y += (uy * pv + sy) * DT;
      d.x = p.x + ux * 0.8; d.y = p.y + uy * 0.8;
      p.vx = ux * pv; p.vy = uy * pv; d.vx = ux * pv; d.vy = uy * pv;
      p.engT--; d.engT = p.engT;
      if (p.engT <= 0) this._release(p, d, true);
    }
  }

  // ---------------------------------------------------------------- ball
  _updateBall() {
    const P = this.play, b = this.ball;
    if (b.st === 'snap') {
      b.u += 1 / CFG.snapFrames;
      const qb = P.kick ? this.players[P.kick.kicker] : this._qb(this.off);
      const u = Math.min(1, b.u);
      b.x = b.x0 + (qb.x - b.x0) * u; b.y = b.y0 + (qb.y - b.y0) * u; b.z = 0.9 + 0.5 * 4 * u * (1 - u);
      if (u >= 1) { b.st = 'held'; b.holder = qb.id; if (P.ballT < 0) P.ballT = P.t; }
      return;
    }
    if (b.st === 'held') {
      const h = this.players[b.holder];
      b.x = h.x + h.fx * 0.35; b.y = h.y + h.fy * 0.2; b.z = 1.0;
      return;
    }
    if (b.st === 'air') { this._ballAir(); return; }
    if (b.st === 'kick') { this._ballKick(); return; }
    if (b.st === 'loose') { this._ballLoose(); return; }
  }
  _ballAir() {
    const P = this.play, b = this.ball;
    b.u += 1 / b.T;
    const u = Math.min(b.u, 1.0);
    b.x = b.x0 + (b.x1 - b.x0) * u; b.y = b.y0 + (b.y1 - b.y0) * u;
    b.z = 4 * b.ap * u * (1 - u) + b.z0 * (1 - u) + 1.0 * u;
    if (b.auto) {
      if (b.u >= 1) { const t = this.players[b.target]; b.st = 'held'; b.holder = t.id; b.auto = 0; if (P.kind === 'trick' && P.fleaStage === 2) { P.fleaStage = 3; P.ballT = P.t; } }
      return;
    }
    if (b.u >= 0.82) {
      // who is in reach of the ball?
      const R = 1.35, cands = [];
      for (const p of this.players) {
        if (p.st === ST.DOWN || p.st === ST.GETUP || p.st === ST.STUN || p.st === ST.LUNGE && false) continue;
        if (p.id === b.thrower && b.u < 0.95) continue;
        const dx = p.x - b.x, dy = p.y - b.y, d = Math.sqrt(dx * dx + dy * dy);
        const own = this.players[b.thrower].team === p.team;
        const reach = (own ? R : R + 0.6) + (p.dive > 0 ? 0.55 : 0) + (p.id === b.target ? 0.1 : 0);
        if (d <= reach) cands.push({ p, d, reach });
      }
      if (cands.length && !b.away) { this._contest(cands); return; }
      if (cands.length && b.away) { /* thrown away: nobody catches it */ }
    }
    if (b.u >= 1.0) { // hit the ground
      b.st = 'loose'; b.vx = (b.x1 - b.x0) / b.T * 60 * 0.15; b.vy = 0; b.vz = 2; b.z = 0.3;
      P.incomplete = true;
      this._endPlay({ type: 'incomplete', away: !!b.away });
    }
  }
  _contest(cands) {
    const P = this.play, b = this.ball, o = this.off;
    // score each candidate
    let best = null, bs = -1e9;
    const dOff = this.diff;
    for (const c of cands) {
      const p = c.p, r = p.r, off = p.team === o;
      let s;
      if (b.thrower >= 0 && p.team === this.players[b.thrower].team) {
        s = 0.40 * r.eye + 0.30 * r.coordination + 0.15 * r.attention + 22 * (1 - c.d / c.reach) + (p.id === b.target ? 7 : 0) + (p.dive > 0 ? 5 : 0) + this.rnd() * 30;
        if (this.tm[p.team].cpu) s += this.diff.cat;
      } else {
        s = 0.34 * r.eye + 0.28 * r.coordination + 0.14 * r.intelligence + 22 * (1 - c.d / c.reach) + (p.dive > 0 ? 6 : 0) + this.rnd() * 30;
        if (this.tm[p.team].cpu) s += this.diff.cat * 1.2;
      }
      c.s = s;
      if (s > bs) { bs = s; best = c; }
    }
    const w = best.p, thrTeam = this.players[b.thrower].team;
    if (w.team === thrTeam) {
      const drop = 0.035 + (50 - w.r.eye) * 0.0014 + (w.id === b.target ? 0 : 0.03);
      if (this.rnd() < Math.max(0, drop)) { // dropped
        b.st = 'loose'; b.vx = 0; b.vy = 0; b.vz = 2.5; P.incomplete = true; this._emit('drop', { id: w.id });
        this._endPlay({ type: 'incomplete', drop: true });
        return;
      }
      this._catch(w);
    } else {
      // defender got there first: pick or knock down
      const pInt = 0.05 + (w.r.eye + w.r.intelligence) * 0.0009 + (bs - 40) * 0.0012;
      if (this.rnd() < pInt) this._intercept(w); else {
        b.st = 'loose'; b.vx = (this.rnd() - 0.5) * 4; b.vy = (this.rnd() - 0.5) * 4; b.vz = 3; P.incomplete = true; P.deflect = 1;
        this._emit('deflect', { id: w.id });
        this._endPlay({ type: 'incomplete', deflect: true });
      }
    }
  }
  _catch(p) {
    const P = this.play, b = this.ball;
    b.st = 'held'; b.holder = p.id; P.caught = true; P.thrown = true; p.st = ST.STAND; p.stT = 0; p.slow = Math.max(p.slow, 10);
    this.tm[p.team].st.comp++;
    P.passer = b.thrower; P.catchX = p.x;
    for (const q of this.players) { q.tgt = -1; }
    this._emit('catch', { id: p.id });
  }
  _intercept(w) {
    const P = this.play, b = this.ball;
    this.tm[this.off].st.ints++;
    this._turnover(w, 'int');
    this._emit('intercept', { id: w.id });
    this._emit('popup', { text: 'INTERCEPTED!', sub: this.tm[w.team].name, col: w.team });
  }
  _turnover(p, how) {
    const P = this.play, b = this.ball;
    b.st = 'held'; b.holder = p.id; P.turnover = !P.turnover; P.caught = true; P.carrierTeam = p.team;
    this.off = p.team; P.qb = this._qb(p.team).id;
    P.handed = true; P.scramble = true; P.fleaStage = 9; P.kind = P.kind === 'punt' ? 'punt' : 'pass';
    for (const q of this.players) { q.eng = -1; q.tgt = -1; if (q.st === ST.BLOCK) q.st = ST.STAND; q.asg = { t: 'block' }; q.cd = 0; }
    for (const q of this.players) if (q.team === p.team) q.asg = { t: 'block' }; else q.asg = { t: 'rush' };
    P.hoT = P.t; P.thrown = true; p.st = ST.STAND; p.stT = 0;
    for (const q of this.players) if (q.team !== p.team) q.react = 6;
    P.t = Math.max(P.t, 30);
  }
  _ballLoose() {
    const b = this.ball, P = this.play;
    b.x += b.vx * DT; b.y += b.vy * DT; b.vz -= 28 * DT; b.z += b.vz * DT;
    if (b.z <= 0.15) { b.z = 0.15; b.vz = -b.vz * 0.45; if (Math.abs(b.vz) < 1) b.vz = 0; b.vx *= 0.7; b.vy *= 0.7; }
    b.x = clamp(b.x, 0.5, FL - 0.5);
    if (this.phase !== 'live') return;
    if (P.incomplete) return;
    // loose ball (fumble): first player within reach grabs it
    let bi = null, bd = 1.2 * 1.2;
    for (const p of this.players) { if (p.st === ST.DOWN || p.st === ST.GETUP || p.st === ST.STUN) continue; const dx = p.x - b.x, dy = p.y - b.y, d = dx * dx + dy * dy; if (d < bd && b.z < 1.4) { bd = d; bi = p; } }
    if (bi && this.rnd() < 0.18 + bi.r.coordination * 0.003) {
      const was = P.carrierTeam;
      if (bi.team !== was) { this.tm[was].st.fum++; this._turnover(bi, 'fumble'); this._emit('popup', { text: 'FUMBLE RECOVERED!', sub: this.tm[bi.team].name, col: bi.team }); }
      else { b.st = 'held'; b.holder = bi.id; P.caught = true; }
    }
    if (b.y < -1 || b.y > FW + 1) { this._endPlay({ type: 'oob', x: b.x, y: b.y }); }
  }

  // ---------------------------------------------------------------- tackles
  _checkTackles() {
    const b = this.ball, P = this.play;
    if (b.st !== 'held' || b.holder < 0) return;
    const c = this.players[b.holder];
    if (c.st === ST.DOWN) return;
    for (const d of this.players) {
      if (d.team === c.team || d.st === ST.DOWN || d.st === ST.GETUP || d.st === ST.STUN || d.eng >= 0 || d.tk > 0) continue;
      const dx = d.x - c.x, dy = d.y - c.y, dd = Math.sqrt(dx * dx + dy * dy);
      const lunging = d.st === ST.LUNGE;
      const reach = lunging ? CFG.lungeReach : CFG.tackleReach;
      if (dd > reach) continue;
      // attempt
      let near = 0; for (const x of this.players) if (x.team === d.team && x.id !== d.id && x.st !== ST.DOWN && x.eng < 0 && dist(x, c) < 1.9) near++;
      let pr = 0.49 + (d.r.aggression - 50) * 0.0026 + (d.r.attention - 50) * 0.0015 - (c.r.coordination - 50) * 0.0022 - (c.r.speed - 50) * 0.0013 + 0.12 * near + (lunging ? 0.12 : 0);
      if (c.id === P.qb && !P.scramble) pr += 0.2;
      if (P.caught && c.id !== P.qb) pr += 0.06;
      if (c.jukeT > 0) pr -= 0.38; if (c.spinT > 0) pr -= 0.5;
      if (c.dive > 0) pr -= 0.08;
      if (this.tm[d.team].cpu) pr += this.diff.tkl;
      if (this.tm[c.team].cpu) pr -= this.diff.tkl * 0.6;
      pr = clamp(pr, 0.1, 0.96);
      d.tk = 26;
      if (this.rnd() < pr) { this._tackle(c, d); return; }
      // whiffed
      this._emit('whiff', { id: d.id });
      if (lunging) { d.st = ST.STUN; d.stT = 0; d.lungeT = 0; }
      else { d.st = ST.STUN; d.stT = 6; }
      c.slow = 8;
    }
  }
  _tackle(c, d) {
    const P = this.play, b = this.ball;
    c.st = ST.DOWN; c.stT = 0; c.vx *= 0.2; c.vy *= 0.2; c.eng = -1;
    d.st = ST.STAND; d.vx *= 0.2; d.vy *= 0.2; d.tk = 40;
    // fumble?
    let pf = 0.012 + (d.r.aggression - 50) * 0.0005 - (c.r.coordination - 50) * 0.0006 + (d.st === ST.LUNGE ? 0.01 : 0);
    if (c.id === P.qb && !P.thrown && !P.scramble) pf += 0.05;
    this._emit('tackle', { id: c.id, by: d.id });
    if (this.rnd() < clamp(pf, 0, 0.16)) {
      c.st = ST.DOWN; b.st = 'loose'; b.holder = -1; b.vx = (this.rnd() - 0.5) * 5; b.vy = (this.rnd() - 0.5) * 5; b.vz = 3; b.z = 0.8;
      this._emit('fumble', { id: c.id });
      this._emit('popup', { text: 'FUMBLE!', sub: '', col: c.team });
      P.fumbled = true;
      return;
    }
    const sack = c.id === P.qb && !P.thrown && (c.x - this.los) * this.dirO < 0.2 && !P.turnover;
    if (sack) { this.tm[d.team].st.sacks++; this._emit('sack', { id: c.id }); }
    this._endPlay({ type: 'tackle', x: c.x, y: c.y, sack });
  }
  _checkBounds() {
    const b = this.ball, P = this.play;
    if (b.st === 'held' && b.holder >= 0) {
      const c = this.players[b.holder];
      if (c.y < 0.1 || c.y > FW - 0.1) { this._endPlay({ type: 'oob', x: c.x, y: clamp(c.y, 0, FW) }); return; }
      const t = c.team, goal = this._goal(t), d = t === 0 ? 1 : -1;
      if ((c.x - goal) * d >= 0) { this._touchdown(c); return; }
    }
  }
  _touchdown(c) {
    const P = this.play;
    P.td = true;
    this.tm[c.team].st.tds += this.conv ? 0 : 1;
    this._endPlay({ type: 'td', x: c.x, y: c.y, id: c.id });
  }

  // ---------------------------------------------------------------- kicks
  _kickStep() {
    const P = this.play, k = P.kick, b = this.ball;
    if (k.done) return;
    const kk = this.players[k.kicker];
    if (b.st === 'held' && b.holder === kk.id) {
      k.t++;
      kk.ix = kk.iy = 0;
      if (k.t === 1) { k.at = 20 + ((this.rnd() * 6) | 0); }
      if (k.t >= k.at) this._doKick(kk);
    } else if (b.st !== 'snap' && !k.done) { /* waiting */ }
    // rush defenders are blocked by kblock
  }
  _doKick(kk) {
    const P = this.play, k = P.kick, b = this.ball, dO = this.dirO, o = this.off;
    k.done = true; kk.st = ST.KICK; kk.stT = 0;
    b.holder = -1; b.thrower = kk.id; b.u = 0; b.auto = 0; b.away = 0; b.z0 = 0.4; b.x0 = kk.x; b.y0 = kk.y;
    if (k.kind === 'punt') {
      const dst = 27 + kk.r.kickPower * 0.3 + (this.rnd() - 0.5) * 9;
      b.x1 = clamp(this.los + dO * dst, 1, FL - 1); b.y1 = clamp(this.ballY + (this.rnd() - 0.5) * 10 * (1.2 - kk.r.kickAccuracy / 100), 4, FW - 4);
      b.T = Math.round(60 * (1.4 + dst / 38)); b.ap = 0.3 * (b.T / 60) * (b.T / 60) * 8; b.target = -1; b.st = 'kick';
      this._emit('punt', {});
    } else {
      const g = this._goal(o), dst = Math.abs(g - this.los) + 10 + (k.kind === 'xp' ? 0 : 0);
      const kickDist = k.kind === 'xp' ? 20 + 2 : dst;
      let pg = 0.99 - kickDist * 0.0125 + (kk.r.kickAccuracy - 50) * 0.0042 + (kk.r.kickPower - 50) * 0.0025 * (kickDist / 40);
      if (k.kind === 'xp') pg = 0.93 + (kk.r.kickAccuracy - 50) * 0.0018;
      pg = clamp(pg, 0.04, 0.985);
      k.good = this.rnd() < pg;
      k.x = g + dO * 1.5;
      b.x1 = g + dO * EZ; b.y1 = k.good ? FW / 2 + (this.rnd() - 0.5) * 3 : FW / 2 + (this.rnd() < 0.5 ? -1 : 1) * (3.6 + this.rnd() * 2.5);
      if (!k.good && this.rnd() < 0.3) { b.x1 = g - dO * 1; b.y1 = FW / 2 + (this.rnd() - 0.5) * 2; }
      b.T = 66; b.ap = 0.9 + (Math.abs(g - this.los) * 0.04); b.target = -1; b.st = 'kick'; b.z0 = 0.4;
      this._emit('kick', { kind: k.kind });
    }
  }
  _ballKick() {
    const P = this.play, k = P.kick, b = this.ball, o = this.off, dO = this.dirO;
    b.u += 1 / b.T; const u = Math.min(1, b.u);
    b.x = b.x0 + (b.x1 - b.x0) * u; b.y = b.y0 + (b.y1 - b.y0) * u;
    b.z = 4 * b.ap * u * (1 - u) + b.z0 * (1 - u) + (k.kind === 'punt' ? 1.0 : 3.2) * u;
    if (b.u < 1) return;
    if (k.kind === 'punt') {
      const rec = this._P(1 - o, 0);
      const g = this._goal(1 - o); // the goal line the returning team attacks... returning team's own goal is _goal(o)
      const ownG = this._goal(o);
      if ((b.x1 - ownG) * dO >= 0) { // into the end zone: touchback
        this._emit('popup', { text: 'TOUCHBACK', sub: '', col: 1 - o });
        this._endPlay({ type: 'touchback', team: 1 - o });
        return;
      }
      // returner (or whoever is nearest) catches it
      let cat = null, bd = 2.2 * 2.2;
      for (const p of this.players) { if (p.team === o && false) continue; const d = this._d2(p, { x: b.x, y: b.y }); if (d < bd && p.st !== ST.DOWN) { bd = d; cat = p; } }
      if (!cat) { b.st = 'loose'; b.vx = dO * 4; b.vy = 0; b.vz = 3; b.z = 0.3; k.muff = true; return; }
      if (cat.team === o) { b.st = 'loose'; b.vx = 0; b.vy = 0; b.vz = 3; return; }
      if (this.rnd() < 0.04 + (50 - cat.r.eye) * 0.0008) { b.st = 'loose'; b.vx = (this.rnd() - 0.5) * 3; b.vy = (this.rnd() - 0.5) * 3; b.vz = 2.5; this._emit('popup', { text: 'MUFFED!', sub: '', col: cat.team }); return; }
      b.st = 'held'; b.holder = cat.id; this._turnover(cat, 'punt'); P.kick.after = true; P.turnover = true; this._emit('catch', { id: cat.id });
      P.kick = null; P.puntRet = true;
      return;
    }
    // field goal / extra point
    if (k.good) {
      b.st = 'loose'; b.vz = 0; b.vx = dO * 3; b.vy = 0; b.z = 3;
      this._endPlay({ type: k.kind === 'xp' ? 'xp_good' : 'fg_good' });
    } else {
      b.st = 'loose'; b.vx = dO * 2; b.vy = 0; b.vz = 0;
      this._endPlay({ type: k.kind === 'xp' ? 'xp_miss' : 'fg_miss' });
    }
  }

  // ---------------------------------------------------------------- end of play
  _endPlay(r) {
    const P = this.play;
    if (this.phase !== 'live') return;
    this.phase = 'dead'; this.phaseT = 0;
    this.res = r; r.team = r.team != null ? r.team : this.off;
    const offTeam = this.off;
    // popups / events here, bookkeeping in _resolve
    this._emit('whistle', { res: r.type });
    if (r.type === 'td') {
      const c = this.players[r.id];
      c.st = ST.CELEB; c.stT = 0;
      for (const p of this.players) if (p.team === c.team && p.id !== c.id && dist(p, c) < 9) { p.st = ST.CELEB; p.stT = 0 - ((p.id * 7) % 20); p.ix = p.iy = 0; }
    }
    for (const p of this.players) { p.eng = -1; if (p.st === ST.BLOCK) p.st = ST.STAND; p.ix = p.iy = 0; }
    this.ctl[0] = this.ctl[1] = -1;
    // clock handling
    P.clockRuns = false;
    const inb = r.type === 'tackle' || r.type === 'touchback';
    this.runoff = inb && this.clock > 0 && !r.sack ? CFG.runoff : (r.sack && this.clock > 0 ? CFG.runoff : 0);
    if (r.type === 'td' || r.type === 'incomplete' || r.type === 'oob') this.runoff = 0;
    if (this.conv) this.runoff = 0;
    // stats
    if ((r.type === 'tackle' || r.type === 'td' || r.type === 'oob') && !P.turnover && !this.conv) {
      const gain = Math.round((r.x - P.startX) * this.dirO);
      if (P.caught && P.passer != null) this.tm[offTeam].st.pass += gain; else this.tm[offTeam].st.rush += gain;
    }
  }
  _stepDead() {
    const P = this.play, r = this.res;
    for (const p of this.players) { p.ix = p.iy = 0; }
    this._integrate(false);
    this._updateBall();
    if (this.phaseT === 1) this._announce(r);
    if (this.phaseT === 40) { for (const p of this.players) if (p.st === ST.DOWN) { /* stay a bit */ } }
    this._tickRunoff();
    if (this.phaseT >= (r.type === 'td' ? 170 : 105)) { for (const p of this.players) { if (p.st === ST.DOWN) { p.st = ST.GETUP; p.stT = 0; } } this._resolve(r); }
  }
  _announce(r) {
    const t = r.type, off = this.off;
    if (t === 'td') { this._emit('popup', { text: 'TOUCHDOWN!', sub: this.tm[this.off].name, col: this.off, big: true }); this._emit('score', { team: this.off, pts: 6 }); }
    else if (t === 'incomplete') this._emit('popup', { text: r.deflect ? 'PASS DEFENDED' : r.drop ? 'DROPPED!' : r.away ? 'THROWN AWAY' : 'INCOMPLETE', sub: '', col: 2 });
    else if (t === 'tackle') { if (r.sack) this._emit('popup', { text: 'SACKED!', sub: '', col: 1 - this.off }); }
    else if (t === 'oob') this._emit('popup', { text: 'OUT OF BOUNDS', sub: '', col: 2 });
    else if (t === 'fg_good') this._emit('popup', { text: 'FIELD GOAL IS GOOD!', sub: this.tm[off].name, col: off, big: true });
    else if (t === 'fg_miss') this._emit('popup', { text: 'NO GOOD!', sub: '', col: 2 });
    else if (t === 'xp_good') this._emit('popup', { text: 'EXTRA POINT GOOD', sub: '', col: off });
    else if (t === 'xp_miss') this._emit('popup', { text: 'EXTRA POINT MISSED', sub: '', col: 2 });
  }
  _addScore(team, pts) { this.tm[team].score += pts; this._emit('score', { team, pts }); }
  _resolve(r) {
    const P = this.play, t = r.type, o = this.off, d = this.dirO;
    const wasConv = this.conv;
    this.lastRes = r;
    let next = 'select', convNext = false;
    const kickoffTo = (recv) => { this._placeBall(recv, 0, true); this._emit('kickoff', {}); };
    if (t === 'td') {
      if (wasConv) { this._addScore(o, 2); this._emit('popup', { text: '2-POINT GOOD!', sub: '', col: o }); this.conv = false; if (this._afterScore(o)) return; return; }
      this._addScore(o, 6);
      // extra point / two point try from the 3
      this.los = this._goal(o) - d * 3; this.fd = this._goal(o); this.down = 1; this.ballY = FW / 2; this.conv = true; this.runoff = 0;
      this._finishPlay(true); return;
    }
    if (t === 'xp_good') { this._addScore(o, 1); this.conv = false; if (this._afterScore(o)) return; return; }
    if (t === 'xp_miss') { this.conv = false; if (this._afterScore(o)) return; return; }
    if (t === 'fg_good') { this._addScore(o, 3); if (this._afterScore(o)) return; return; }
    if (t === 'fg_miss') {
      // other team takes over at the spot (at least their own 20)
      let x = this.los; const nt = 1 - o; const yl = this._yl(nt, x); if (yl < 20) x = this._own(nt) + (nt === 0 ? 1 : -1) * 20;
      this._placeBall(nt, x, false); this._emit('turnover', { how: 'fg' }); this._finishPlay(false); return;
    }
    if (wasConv) { // failed 2 point try
      this.conv = false; this._emit('popup', { text: 'TRY FAILED', sub: '', col: 2 });
      if (this._afterScore(o)) return; return;
    }
    if (t === 'incomplete') {
      this.down++;
      if (this.down > 4) { this._emit('turnover', { how: 'downs' }); this._emit('popup', { text: 'TURNOVER ON DOWNS', sub: '', col: 1 - o }); this._placeBall(1 - o, this.los, false); this.runoff = 0; }
      this._finishPlay(false); return;
    }
    if (t === 'touchback') {
      // punt into the end zone (or similar): the returning team gets it at its 20
      const nt = r.team; this._placeBall(nt, this._own(nt) + (nt === 0 ? 20 : -20), false); this._emit('turnover', { how: 'punt' }); this._finishPlay(false); return;
    }
    // tackle / oob: ball carried; spot
    const x = clamp(r.x, 0, FL);
    const carrierTeam = P.carrierTeam;
    if (P.turnover || carrierTeam !== o && false) {
      // possession changed during the play: new offense = this.off already (set by _turnover). x is the tackle spot.
      const nt = this.off, nd = this.dirO;
      // tackled in own end zone -> touchback at the 20
      let sx = x; const inOwnEz = (sx - this._own(nt)) * nd < 0;
      if (inOwnEz) sx = this._own(nt) + nd * 20;
      this.ballY = clamp(r.y == null ? FW / 2 : r.y, 11.5, 18.5);
      this._placeBall(nt, sx, false); this.ballY = clamp(r.y == null ? FW / 2 : r.y, 11.5, 18.5);
      this._emit('turnover', { how: 'play' }); this.runoff = r.type === 'oob' ? 0 : this.runoff; this._finishPlay(false); return;
    }
    // normal play by the offense
    const own = this._own(o);
    if ((x - own) * d < 0) { // tackled in his own end zone: safety
      this._addScore(1 - o, 2); this._emit('popup', { text: 'SAFETY!', sub: this.tm[1 - o].name, col: 1 - o, big: true }); this._emit('safety', {});
      const nt = 1 - o; this._placeBall(nt, 0, true); this.los = this._own(nt) + (nt === 0 ? 35 : -35); this.fd = this.los + this.dirO * 10; this.runoff = 0;
      this._finishPlay(false); return;
    }
    const gain = (x - this.los) * d;
    this.los = x; this.ballY = clamp(r.y == null ? FW / 2 : r.y, 11.5, 18.5);
    if ((this.los - this.fd) * d >= 0) { // first down
      this.down = 1; this.fd = this.los + d * 10; const g = this._goal(o); if ((this.fd - g) * d > 0) this.fd = g;
      this.tm[o].st.fd++; this._emit('firstdown', {}); this._emit('popup', { text: 'FIRST DOWN', sub: '', col: o });
    } else {
      this.down++;
      if (this.down > 4) { this._emit('turnover', { how: 'downs' }); this._emit('popup', { text: 'TURNOVER ON DOWNS', sub: '', col: 1 - o }); this._placeBall(1 - o, this.los, false); this.ballY = clamp(r.y == null ? FW / 2 : r.y, 11.5, 18.5); this.runoff = 0; }
    }
    this._finishPlay(false);
  }
  /** after a score: handle end of period, then kickoff */
  _afterScore(scorer) {
    // kickoff: the other team receives
    const recv = 1 - scorer;
    this._placeBall(recv, 0, true);
    this._emit('kickoff', {});
    this.runoff = 0;
    return this._finishPlay(false);
  }
  _finishPlay(conv) {
    // period over?
    if (this.clock <= 0 && this.runoff === 0 && !conv && !this.conv) { this._endPeriod(); return true; }
    if (this.clock <= 0 && conv) { /* extra point after the horn */ }
    this._resetAfterPlay();
    this._beginSelect(this.conv);
    return true;
  }
  _resetAfterPlay() {
    for (const p of this.players) { p.eng = -1; p.st = p.st === ST.DOWN ? ST.GETUP : ST.STAND; p.stT = 0; p.tgt = -1; p.stunT = 0; p.jukeT = p.spinT = 0; }
    this._ballToSpot();
    this._clampBallY();
  }
  _clampBallY() { this.ballY = clamp(this.ballY, 11.5, 18.5); this.ball.y = this.ballY; this.ball.x = this.los; }

  // ---------------------------------------------------------------- periods
  _endPeriod() {
    this.phase = 'between'; this.phaseT = 0;
    const half = this.cfg.quarters / 2;
    if (this.qs >= this.cfg.quarters) {
      this.over = true; this.phase = 'gameover';
      const a = this.tm[0].score, b = this.tm[1].score; this.winner = a > b ? 0 : b > a ? 1 : -1;
      this._emit('gameover', { winner: this.winner });
      this._emit('popup', { text: 'FINAL', sub: this.winner < 0 ? 'TIE GAME' : this.tm[this.winner].name + ' WIN', col: this.winner < 0 ? 2 : this.winner, big: true });
      return;
    }
    const wasHalf = this.qs === half;
    this.qs++; this.clock = this.cfg.quarterSecs * 60; this.runoff = 0;
    if (wasHalf) {
      this.tm[0].to = 2; this.tm[1].to = 2;
      this._placeBall(1 - this.firstRecv, 0, true);
      this._emit('popup', { text: 'HALFTIME', sub: this.tm[0].score + ' - ' + this.tm[1].score, col: 2, big: true });
      this._emit('half', {});
    } else this._emit('popup', { text: 'END OF QUARTER', sub: 'Q' + (this.qs - 1), col: 2, big: true });
    this._emit('quarter', { q: this.qs });
    this.conv = false;
  }
  _stepBetween() {
    this._walkToTargets(1);
    if (this.phaseT >= 170) { this._resetAfterPlay(); this._beginSelect(false); }
  }

  // ---------------------------------------------------------------- hash + view
  hash() {
    let h = 2166136261 >>> 0;
    const mix = (v) => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; };
    const q = (v) => mix(Math.round(v * 2048));
    const str = (s) => { for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i)); };
    mix(this.frame); str(this.phase); mix(this.phaseT); mix(this.rs); mix(this.qs); mix(this.clock); mix(this.runoff); mix(this.off); q(this.los); q(this.fd); mix(this.down); q(this.ballY); mix(this.conv ? 1 : 0);
    mix(this.ctl[0]); mix(this.ctl[1]); mix(this.ctlHold[0]); mix(this.ctlHold[1]); mix(this.prevIn[0]); mix(this.prevIn[1]); mix(this.over ? 1 : 0);
    for (let t = 0; t < 2; t++) { const T = this.tm[t]; mix(T.score); mix(T.to); for (const k in T.st) mix(T.st[k]); }
    const s = this.sel; mix(s.offCall); mix(s.defCall); mix(s.offLock ? 1 : 0); mix(s.defLock ? 1 : 0); mix(s.aiO); mix(s.aiD);
    const b = this.ball; str(b.st); q(b.x); q(b.y); q(b.z); q(b.vx); q(b.vy); q(b.vz); mix(b.holder); mix(b.target); mix(b.thrower); q(b.u); mix(b.T); q(b.x1); q(b.y1); mix(b.auto);
    if (this.play) { const P = this.play; mix(P.t); mix(P.ballT); mix(P.thrown ? 1 : 0); mix(P.caught ? 1 : 0); mix(P.handed ? 1 : 0); mix(P.fleaStage); mix(P.scramble ? 1 : 0); mix(P.turnover ? 1 : 0); mix(P.fake); mix(P.kick ? P.kick.t : -1); }
    for (const p of this.players) {
      q(p.x); q(p.y); q(p.vx); q(p.vy); q(p.fx); q(p.fy); mix(p.st); mix(p.stT); mix(p.wp); mix(p.eng); mix(p.engT); mix(p.cd); mix(p.tk); mix(p.lungeT); mix(p.lungeCD);
      mix(p.jukeT); mix(p.spinT); mix(p.sprintT); mix(p.sprintCD); mix(p.stunT); mix(p.freeT); mix(p.slow); mix(p.dive); mix(p.tgt); mix(p.react); mix(p.aiT);
    }
    return h >>> 0;
  }
  /** snapshot for the renderer / HUD (live references: treat as read-only) */
  view() {
    return this;
  }
  get quarter() { return this.qs; }
  get score() { return [this.tm[0].score, this.tm[1].score]; }
  /** events newer than id */
  eventsSince(n) { return this.ev.filter(e => e.n > n); }
}
