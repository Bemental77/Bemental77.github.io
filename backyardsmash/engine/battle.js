// engine/battle.js - Melee-style SIDE-VIEW 2D PLATFORM FIGHTER sim + glue. Owner: CORE agent. Spec: build/CONTRACT-2D.md section 6.
// World: x right, y UP (feet), units "u" ~ Melee units, fixed 60 Hz (battle.step() = 1 tick). No DOM at module level: runs in plain node
// (config.headless=true, or no `document`). The sim is deterministic: the only randomness is battle.rng() (mulberry32 seeded by config.seed).
//
// Public API (unchanged for the shell): createBattle(config), async prepareBattle(config), battle.step(inputs), battle.draw(ctx,w,h),
// battle.state 'countdown'|'fight'|'ended', battle.results, pause()/resume(), onPause, ready, loaded, t, timeLeft, winnerSlot,
// fighters[], projectiles[], stage, events[], rng().  Extras: stepPolled(polled), on(fn), debug flag (render draws boxes).
//
// ---- file map ------------------------------------------------------------------------------------------------------------------
//  1 helpers/constants   2 Battle: ctor/load/api/step   3 input reading (flicks, buffers, C-stick)   4 per-state handlers (ground)
//  5 air (jump/drift/aerials/air dodge/special fall)   6 shield & dodges   7 ledge   8 hit detection, shield hits, launch, DI/SDI
//  9 hitstun/tech/knockdown/getup   10 grab/pummel/throw   11 specials+projectiles   12 KO/respawn/end/results   13 anim hints/publish
// Event payload notes (deviations/clarifications are listed in the report): hit {att,vic} are player SLOTS (+attIdx,vicIdx), hit.slot is
// the MOVE slot name; block/dodge/etc use `slot` = player slot.
import * as P from './physics.js';
import * as SP from './specials.js';   // special-move types (engine/specials.js): hooks marked SP.* below
import { loadMoveData, buildMoveset, moveDataSync } from './moves.js';
import { getStage, platRect } from './stagedata.js';
import { cos as dcos, hypot as dhypot, pow as dpow } from './dmath.js';   // deterministic math: identical results in every JS engine (online lockstep)
import { loadKid, loadImage, loadJSON, loadColors, colorsFor, getColored, frameFor, frameBox } from './sprites.js';
import { drawLoading } from './hudart.js';

export const PLAYER_COLORS = ['#ff5a5a', '#5aa0ff', '#ffd84a', '#5adf7a'];
const PNAME = ['P1', 'P2', 'P3', 'P4'];
const TICK_HZ = 60;
const GO_AT = 180;
const FINISH_TICKS = 130;
const BUF = 7;                    // input buffer (ticks)
const REF_H = 9.2;                // move geometry reference height

// Melee-ish numbers that are not part of Attrs (tuned by the feel tests)
const K = {
  dashFrames: 15, dashDanceWindow: 14, turnFrames: 2, walkDeadzone: 0.2, dashThresh: 0.79, crouchThresh: 0.62, tiltThresh: 0.3,
  flickWindow: 4, flickY: 0.75, dashFlickAge: 2, pivotWindow: 14, skidTurnAt: 4, techWindow: 20, techLockout: 20, techInvuln: 20, techLen: 26,
  airDodgeDecay: 0.9, airDodgeIntang: [4, 29], wavedashLag: 10, helplessLagUp: 30, helplessLagDodge: 10, helplessDrift: 0.4,
  shieldDecay: 0.28, shieldRegen: 0.07, shieldRelease: 5, shieldReleaseActAt: 2, powerShieldWindow: 3, shieldMin: 0.1,
  rollIntang: [4, 19], spotIntang: [3, 17],
  groundLaunchKB: 32, flinchTumbleKB: 80, knockdownKB: 40, bounceSpeed: 2.4, bounceMul: 0.8,
  knockdownLie: 28, knockdownAuto: 42, getupStandLen: 25, getupRollLen: 30,
  respawnWaitMax: 270, respawnActAfter: 30, respawnInvuln: 150, respawnDelay: 80, koCredit: 360,
  grabBase: 76, grabPerPct: 1.6, mashReduce: 6,   // Melee: floor(76 + 1.6*pct - 15*h) (h = 0 here), each mash takes 6 ticks off
  throwInvuln: 8, staleQ: 9, staleW: [0.09, 0.08, 0.07, 0.06, 0.05, 0.04, 0.03, 0.02, 0.01], hangLow: 660, hangHigh: 480, hitFloorBounce: 0.8, throwWeight: 100,
  hitlagCap: 20,
  // ---- FEEL PASS (Melee-or-better): every number here is a deliberate choice, see tuneAttrs() ----
  ledgeMaxHang: 210, ledgeGetupLen: 30, ledgeRollLen: 32, ledgeAttackLen: 28,
  aerialLandScale: 0.75, landPlain: 2,
  // GRIP PASS (the "world is on ice" fix): a full-speed run / dash release stops in brakeTicks ticks (Melee run-brake: 12-30 ticks, even its optimistic x2 bound is 6.1-15),
  // a neutral stick stops a walk in idleBrake x traction, and traction is doubled while |speed| > walk speed (Melee: Traction page, landing / wait / attack states)
  brakeTicks: 6, idleBrake: 2, walkTurnBrake: 2, airBrakeMin: 0.04, tractionPerRun: 0.06,
  // ROUND 2: ledge-stall cap. Grabs 1..ledgeFreshGrabs are normal; grabs past that give no invulnerability and refresh neither jumps nor up-B; once ledgeCount
  // reaches ledgeMaxGrabs the ledge cannot be grabbed again until the fighter touches the stage, is hit, or dies (ledgeCount is reset in _land / ledge arrival / _applyHit / respawn).
  ledgeFreshGrabs: 3, ledgeMaxGrabs: 5,
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
// the generator's whole state is ONE int32 (fn.state()), so Battle.hash() can include it and a desync is caught the moment the sequences diverge
function mulberry32(a) {
  let st = a | 0;
  const fn = function () { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  fn.state = () => st;
  return fn;
}

const ATTR_DEFAULT = {
  weight: 100, gravity: 0.095, terminal: 1.7, fastFall: 2.1, walkMax: 0.8, walkAccel: 0.1, dashInit: 1.6, runMax: 1.6, runAccel: 0.1, traction: 0.06,
  skidFrames: 12, airMax: 0.86, airAccel: 0.06, airFriction: 0.02, jumpsquat: 4, fullHopV: 2.3, shortHopV: 1.7, airJumpV: 2.2, airJumps: 1,
  jumpMomentum: 0.8, crouchFrames: 6, landing: 4, rollSpeed: 1.0, rollFrames: 30, spotFrames: 21, airDodgeFrames: 49, airDodgeSpeed: 3.1,
  shieldMax: 60, height: 9.2, size: 1, powerMul: 1, speedMul: 1,
};

// FEEL PASS. moves.js hands every kid Melee-Mario-floaty numbers (g 0.095, terminal 1.7): the whole roster fell like Mario/Marth/Peach and nobody like Falcon/Falco/Fox.
// This re-tunes the per-kid attrs ONCE at build time (pure arithmetic + Math.sqrt, which is exactly rounded in IEEE-754, so identical on every machine = lockstep safe):
//   gravity x1.4 (kid spread kept) with the jump apex HELD (launch speeds scale by sqrt(g1/g0): v^2/2g is unchanged), terminal x1.4, fast-fall x1.4,
//   ROUND 2: jumpsquat 3 for every kid (Melee fast-faller class), terminal x1.65 / fast fall x1.62 (Fox-class: neutral kid 2.8 / 3.4), jump APEX still held,
//   run/walk floors, snappier traction, air control up (the hops are shorter, so the drift must be quicker), 2-tick plain landing.
function tuneAttrs(a) {
  const g0 = a.gravity, g = clamp(g0 * 1.4, 0.09, 0.22), s = Math.sqrt(g / g0);
  a.gravity = g;
  a.fullHopV = clamp(a.fullHopV * s, 2.3, 3.5); a.shortHopV = clamp(a.shortHopV * s, 1.7, 2.7); a.airJumpV = clamp(a.airJumpV * s, 2.2, 3.4);
  a.terminal = clamp(a.terminal * 1.65, 2.3, 3.4); a.fastFall = clamp(a.fastFall * 1.62, a.terminal * 1.15, 4.2);
  a.jumpsquat = 3;
  const r0 = a.runMax, r1 = clamp(r0 * 1.08, 1.5, 2.4);
  a.runMax = r1; a.dashInit = a.dashInit * (r1 / r0); a.runAccel = Math.max(a.runAccel * 1.3, 0.13);
  a.walkMax = clamp(a.walkMax * 1.05, 0.75, 1.3); a.walkAccel = Math.max(a.walkAccel, 0.12);
  a.traction = clamp(a.traction * 1.3, 0.07, 0.12);
  a.traction = Math.min(0.16, Math.max(a.traction, K.tractionPerRun * a.runMax));   // grip never falls below 6% of run speed per tick (Melee median 5%), so fast runners are not the icy ones
  a.airMax = a.airMax * 1.1; a.airAccel = clamp(a.airAccel * 1.3, 0.07, 0.12);
  a.airBrake = Math.max(a.airFriction * 2, K.airBrakeMin, a.airMax / 26);   // neutral-stick air drift stops in <= 26 ticks from the air-speed cap (Melee 27-220); airFriction itself still governs stick-held decay
  a.airDodgeSpeed = a.airDodgeSpeed * 1.5;   // GRIP PASS: landing friction doubles above walk speed, so the air dodge is faster to keep the wavedash slide >= 20 u
  a.landing = Math.min(a.landing, K.landPlain);
  return a;
}
const mkAttrs = (ms) => tuneAttrs(Object.assign({}, ATTR_DEFAULT, (ms && ms.attrs) || {}));

// a harmless fallback move so a missing slot can never crash the sim
const FALLBACK_MOVE = { slot: 'jab', kind: 'jab', anim: 'attack1', name: 'Jab', startup: 3, hitEnd: 5, total: 16, dmg: 3, angle: 361, bkb: 20, kbg: 100, boxes: [{ x: 7, y: 5, r: 4.5 }] };

const NEUTRAL = Object.freeze({ x: 0, y: 0, cx: 0, cy: 0, atk: false, spc: false, jump: false, shield: false, grab: false, taunt: false, start: false });
// shell/input.js: y DOWN +1.  The sim works with y UP, so y and cy are negated here.
function readInput(raw) {
  const i = raw || NEUTRAL;
  let x = +i.x || 0, y = +i.y || 0;
  if (!x && !y && (i.left || i.right || i.up || i.down)) { x = (i.right ? 1 : 0) - (i.left ? 1 : 0); y = (i.down ? 1 : 0) - (i.up ? 1 : 0); }
  const m = dhypot(x, y); if (m > 1) { x /= m; y /= m; }
  let cx = +i.cx || 0, cy = +i.cy || 0; const cm = dhypot(cx, cy); if (cm > 1) { cx /= cm; cy /= cm; }
  return { x, y: -y, cx, cy: -cy, atk: !!i.atk, spc: !!i.spc, jump: !!i.jump, shield: !!i.shield, grab: !!i.grab, taunt: !!i.taunt, start: !!i.start };
}
const BLANK_IN = readInput(null);

let SILENT = 0;   // >0 while a saved match is being replayed at full speed (resume): no sound
/** one human input as the 5 numbers readInput() starts from (fallback arrows applied), so a saved input replays to the identical sim input */
function packIn(raw) {
  const i = raw || NEUTRAL;
  let x = +i.x || 0, y = +i.y || 0;
  if (!x && !y && (i.left || i.right || i.up || i.down)) { x = (i.right ? 1 : 0) - (i.left ? 1 : 0); y = (i.down ? 1 : 0) - (i.up ? 1 : 0); }
  return [x, y, +i.cx || 0, +i.cy || 0, (i.atk ? 1 : 0) | (i.spc ? 2 : 0) | (i.jump ? 4 : 0) | (i.shield ? 8 : 0) | (i.grab ? 16 : 0) | (i.taunt ? 32 : 0) | (i.start ? 64 : 0)];
}
function unpackIn(a) { const b = a[4] | 0; return { x: a[0], y: a[1], cx: a[2], cy: a[3], atk: !!(b & 1), spc: !!(b & 2), jump: !!(b & 4), shield: !!(b & 8), grab: !!(b & 16), taunt: !!(b & 32), start: !!(b & 64) }; }
const PACK0 = [0, 0, 0, 0, 0];
function sfxCall(key, o) { try { if (typeof window === 'undefined' || SILENT) return; const a = window.app && window.app.audio; if (a && a.playSfx) a.playSfx(key, o); } catch (e) { /* ignore */ } }
function voiceCall(id) { try { if (typeof window === 'undefined' || SILENT) return; const a = window.app && window.app.audio; if (a && a.playVoice) a.playVoice(id); } catch (e) { /* ignore */ } }

let aiFn = null, aiPromise = null;
function ensureAI() {
  if (aiPromise) return aiPromise;
  aiPromise = import('./ai.js').then((m) => { aiFn = m.cpuInput || null; }).catch(() => { aiFn = null; console.warn('[battle] engine/ai.js not available: CPU players stand still'); });
  return aiPromise;
}

// p.tapJump (per player) wins when set: online play needs both machines to agree on every fighter's tap-jump flag, whatever controller each one uses
function tapJumpDefault(config, controller) {
  if (config && config.tapJump != null) return !!config.tapJump;
  // (the app layer now passes config.tapJump = false unless Options > Tap jump is ON, so the engine default stays "pad + touch on" for that On case)
  return typeof controller === 'string' && (controller.indexOf('pad') === 0 || controller.indexOf('touch') === 0);
}

// FNV-1a over 32-bit words (floats by their exact bits). One instance per Battle; reset() before each use.
class StateHasher {
  constructor() { this.h = 0x811c9dc5; this._dv = new DataView(new ArrayBuffer(8)); }
  reset() { this.h = 0x811c9dc5; }
  u(w) { let h = this.h; h = Math.imul((h ^ (w & 0xff)) >>> 0, 16777619); h = Math.imul((h ^ ((w >>> 8) & 0xff)) >>> 0, 16777619); h = Math.imul((h ^ ((w >>> 16) & 0xff)) >>> 0, 16777619); this.h = Math.imul((h ^ ((w >>> 24) & 0xff)) >>> 0, 16777619); }
  i(v) { this.u(v | 0); }
  b(v) { this.u(v ? 1 : 0); }
  n(v) { if (typeof v !== 'number') v = v == null ? 0 : +v; if (v !== v) { this.u(0x7ff80000); this.u(0); return; } this._dv.setFloat64(0, v); this.u(this._dv.getUint32(0)); this.u(this._dv.getUint32(4)); }
  s(str) { const t = String(str); this.u(t.length); for (let k = 0; k < t.length; k++) this.u(t.charCodeAt(k)); }
}

export class Battle {
  constructor(config) {
    const cfg = this.config = config || {};
    this.headless = !!cfg.headless || (typeof document === 'undefined' && typeof window === 'undefined');
    this.stage = this._resolveStage(cfg.stage);
    this.state = 'countdown';
    this.results = null; this.winnerSlot = null;
    this.paused = false; this.onPause = null; this.loaded = false; this.debug = false;
    this.pauseOverlay = cfg.pauseOverlay !== false;
    this.t = 0; this.countT = 0; this.goT = 0; this.finishT = 0; this.finishing = false; this.endReason = null;
    this.timeLimit = cfg.time ? Math.round(cfg.time * TICK_HZ) : null;
    this.timeLeft = this.timeLimit;
    this.stocks = clamp((cfg.stocks | 0) || 3, 1, 99);
    this.items = false;
    this.seed = cfg.seed != null ? cfg.seed | 0 : (this.headless ? 12345 : (Date.now() & 0x7fffffff));
    this._rng = mulberry32(this.seed);
    this.fighters = []; this.projectiles = []; this.events = []; this.listeners = []; this.elimCount = 0; this.seq = 0;
    this.portraits = new Map();
    this.moveData = cfg.moveData || null;
    const ps = (cfg.players || []).slice(0, 4);
    ps.forEach((p, i) => this.fighters.push(this._makeFighter(p, i, ps.length)));
    if (this.headless) {
      this.loaded = true;
      this.ready = (async () => {
        if (!this.moveData) { try { const d = await loadMoveData(); if (d && this.countT === 0 && this.t === 0) { this.moveData = d; this._rebuildMovesets(); } } catch (e) { /* archetype fallback */ } }
        if (this.fighters.some((f) => f.controller === 'cpu')) await ensureAI();
        return this;
      })();
    }
    else this.ready = this._load();
  }
  rng() { return this._rng(); }

  // ---------- state hash (online lockstep: both machines compare this every 30 ticks) ----------
  // FNV-1a (32 bit) over everything the simulation reads on the next tick. Floats are hashed by their exact IEEE-754 bits, so a 1-bit
  // difference between two machines is caught. Cosmetic state (render, fx, sfx, events, camera) is NOT part of it.
  hash() { return this._hash(null); }
  /** like hash() but fills `parts` with the running hash after each section ('g','rng','p0','p1',..,'proj'): the first one that differs between two machines names the part that diverged */
  hashParts() { const o = {}; this._hash(o); return o; }
  _hash(parts) {
    const hh = this._hh || (this._hh = new StateHasher());
    hh.reset();
    hh.i(this.t); hh.i(this.countT); hh.i(this.goT); hh.i(this.finishT); hh.b(this.finishing); hh.s(this.state); hh.i(this.timeLeft == null ? -1 : this.timeLeft);
    hh.i(this.elimCount); hh.i(this.stocks); hh.i(this.seed); hh.i(this.fighters.length);
    if (parts) parts.g = hh.h >>> 0;
    hh.i(this._rng.state());
    if (parts) parts.rng = hh.h >>> 0;
    for (const f of this.fighters) {
      hh.i(f.idx); hh.i(f.slot); hh.s(f.kidId); hh.s(f.state); hh.s(f.moveSlot || ''); hh.s(f.techKind || ''); hh.s(f.getupKind || ''); hh.s(f.ledge ? f.ledge.id : '');
      hh.s(f.surf ? f.surf.kind + ':' + f.surf.id : '');
      hh.n(f.x); hh.n(f.y); hh.n(f.vx); hh.n(f.vy); hh.n(f.mvx); hh.n(f.mvy); hh.n(f.kx); hh.n(f.ky);
      hh.n(f.pct); hh.n(f.shieldHP); hh.n(f.height); hh.n(f.halfW); hh.n(f.launchKB); hh.n(f.damageDealt); hh.n(f.charge); hh.n(f.holdT);
      hh.n(f.dodgeDx); hh.n(f.dodgeDy); hh.n(f.dodgeSp); hh.n(f.cdx); hh.n(f.cdy); hh.n(f.cmPrev); hh.n(f.skidDecel);
      hh.i(f.face); hh.i(f.stateT); hh.i(f.moveT); hh.i(f.stocks); hh.i(f.kos); hh.i(f.falls); hh.i(f.selfDestructs); hh.i(f.elimOrder);
      hh.i(f.hitlag); hh.i(f.stun); hh.i(f.invuln); hh.i(f.jumpsLeft); hh.i(f.respawnT); hh.i(f.respawnWait); hh.i(f.shieldT); hh.i(f.shieldStun); hh.i(f.shieldLock);
      hh.i(f.techBuf); hh.i(f.techLock); hh.i(f.ledgeCount); hh.i(f.ledgeT); hh.i(f.ledgeLockT); hh.i(f.dropT); hh.i(f.downHeld); hh.i(f.fxT); hh.i(f.fyT);
      hh.i(f.fxDir); hh.i(f.fyDir); hh.i(f.fxCond); hh.i(f.fyCond); hh.i(f.cBuf); hh.i(f.turnT); hh.i(f.noLedgeT); hh.i(f.landT); hh.i(f.landAct); hh.i(f.dizzyT); hh.i(f.mashN);
      hh.i(f.pummelCool); hh.i(f.flashT); hh.i(f.comboHits); hh.i(f.lastHitT); hh.i(f.tauntIdx); hh.i(f.voiceCool); hh.i(f.age); hh.i(f.skidDir); hh.i(f.dashDir);
      hh.s(f.stale.join(',')); hh.n(f.throwSp); hh.i(f.moveSeq); hh.i(f.staleSeq);
      hh.i(f.rollDir); hh.i(f.helplessLag); hh.i(f.recoverEnd); hh.i(f.techDir); hh.i(f.getupDir); hh.i(f.throwDir);
      hh.b(f.grounded); hh.b(f.onPlat); hh.b(f.fastFall); hh.b(f.helpless); hh.b(f.upUsed); hh.b(f.jumpedAir); hh.b(f.dead); hh.b(f.out); hh.b(f.chargeHeld);
      hh.b(f.chargeDone); hh.b(f.airDodgeUsed); hh.b(f.bounced); hh.b(f.squatRel); hh.b(f.intangible); hh.b(f.invincible); hh.b(f.tapJump); hh.b(f.cSmash);
      SP.hashFighter(hh, f);
      const b = f.buf; hh.i(b.atk); hh.i(b.spc); hh.i(b.jump); hh.i(b.grab); hh.i(b.shield); hh.i(b.taunt);
      hh.s(f.atkSmash || '');
      const inp = f.inp; hh.n(inp.x); hh.n(inp.y); hh.n(inp.cx); hh.n(inp.cy); hh.b(inp.atk); hh.b(inp.spc); hh.b(inp.jump); hh.b(inp.shield); hh.b(inp.grab); hh.b(inp.taunt);
      hh.n(f.xHist[0]); hh.n(f.xHist[1]); hh.n(f.xHist[2]); hh.n(f.yHist[0]); hh.n(f.yHist[1]); hh.n(f.yHist[2]);
      hh.i(f.held ? f.held.idx : -1); hh.i(f.heldBy ? f.heldBy.idx : -1); hh.i(f.lastHitBy ? f.lastHitBy.idx : -1);
      if (f.pend) { hh.b(true); hh.n(f.pend.vx); hh.n(f.pend.vy); hh.n(f.pend.kb); hh.b(f.pend.air); hh.n(f.pend.sx || 0); hh.n(f.pend.sy || 0); } else hh.b(false);
      if (f.climb) { hh.b(true); hh.s(f.climb.kind); hh.i(f.climb.t); hh.i(f.climb.N); } else hh.b(false);
      if (parts) parts['p' + f.idx] = hh.h >>> 0;
    }
    hh.i(this.projectiles.length);
    for (const p of this.projectiles) { hh.i(p.owner ? p.owner.idx : -1); hh.s(p.slot || ''); hh.n(p.x); hh.n(p.y); hh.n(p.vx); hh.n(p.vy); hh.n(p.r); hh.i(p.life); hh.i(p.bounces); hh.i(p.face); hh.b(p.reflected); hh.b(p.dead); hh.s(p.sp || ''); }
    if (parts) parts.proj = hh.h >>> 0;
    return hh.h >>> 0;
  }

  _resolveStage(s) {
    if (s && Array.isArray(s.solids) && s.solids.length) return s;
    return (s && s.id && getStage(s.id)) || getStage('backyard');
  }

  // ---------- setup ----------
  _buildMs(p) {
    const info = p.kidInfo || { id: p.kidId, stats: p.stats };
    const data = this.moveData || moveDataSync();
    return { info, ms: buildMoveset(info, data) };
  }
  _makeFighter(p, i, n) {
    const slot = p.slot != null ? p.slot : i;
    const { info, ms } = this._buildMs(p);
    const attrs = mkAttrs(ms);
    const ctl = p.controller || 'cpu';
    const f = {
      idx: i, slot, kidId: p.kidId, name: p.name || PNAME[slot] || 'P' + (slot + 1), colorSet: p.colorSet || 0,
      controller: ctl, cpuLevel: clamp(p.cpuLevel | 0 || 5, 1, 9), team: p.team == null ? null : p.team,
      color: PLAYER_COLORS[slot % 4], info, ms, attrs, moves: ms.moves || {}, kid: null, canvas: null,
      x: 0, y: 0, vx: 0, vy: 0, face: 1, grounded: true, surf: null, onPlat: false,
      height: attrs.height || REF_H, halfW: 0, scaleU: 0.2, crouch: 0,
      state: 'idle', stateT: 0, move: null, moveT: 0, moveSlot: null, charge: 0, chargeHeld: false,
      pct: 0, stocks: this.stocks, kos: 0, falls: 0, selfDestructs: 0, damageDealt: 0,
      shield: 1, invincible: false, intangible: false, hitlag: 0, stun: 0, launchKB: 0,
      jumpsLeft: attrs.airJumps, airJumps: attrs.airJumps, fastFall: false, helpless: false, upUsed: false, ledge: null, ledgeT: 0, held: null, heldBy: null,
      dead: false, out: false, respawnT: 0, lastHitBy: null, lastHitT: -9999, flashT: 0, comboHits: 0,
      anim: { name: 'idle', t: 0, p: 0 }, inp: BLANK_IN, prev: BLANK_IN, pr: { atk: false, spc: false, jump: false, shield: false, grab: false, taunt: false },
      // ---- internals (not part of the public contract, but harmless to read) ----
      mvx: 0, mvy: 0, kx: 0, ky: 0, gravMul: 1, landT: 0, landAct: 0, lagT: 0, squatT: 0, skidDir: 0, skidDecel: 0.1, dashDir: 0, jumpedAir: false,
      shieldHP: attrs.shieldMax, shieldT: 99, shieldStun: 0, shieldLock: 0, dodgeDx: 0, dodgeDy: 0, dodgeSp: 0, airDodgeUsed: false, rollDir: 0, helplessLag: 30,
      pend: null, hitSet: new Map(), buf: { atk: 0, spc: 0, jump: 0, grab: 0, shield: 0, taunt: 0 }, atkSmash: null, cBuf: 0, cdx: 0, cdy: 0, cSmash: false,
      xHist: [0, 0, 0], yHist: [0, 0, 0], cmPrev: 0, fxT: 99, fxDir: 0, fyT: 99, fyDir: 0, sdiMark: -1,
      techBuf: 0, techLock: 0, techKind: null, techWall: 0, knockT: 0, getupKind: null, getupDir: 0, climb: null, ledgeCount: 0, ledgeLockId: null, ledgeLockT: 0,
      stale: [], moveSeq: 0, staleSeq: -1, throwSp: 1, ledgeInv: 0, dropT: 0, downHeld: 0, holdT: 0, pummelCool: 0, mashN: 0, dizzyT: 0, tauntIdx: 0, respawnWait: 0, respawnPlat: null, elimOrder: 0, invuln: 0,
      tapJump: ctl === 'cpu' ? false : (p.tapJump != null ? !!p.tapJump : tapJumpDefault(this.config, ctl)), age: 0, lastLandT: -99, voiceCool: 0, sideUsed: false, throwDir: 0, spawn: null,
      fxCond: 0, fyCond: 0, turnT: 0, noLedgeT: 0, skidFrom: null, squatRel: false, bounced: false, techDir: 0, recoverEnd: 0, chargeDone: false, hitBoxes: null, ledgeFrom: null, hang: null,
    };
    SP.initFighter(f);
    f.halfW = 0.36 * f.height;
    const sp = this._spawnPoint(i, n);
    f.x = sp.x; f.y = sp.y; f.face = sp.face || 1; f.spawn = sp;
    f.surf = P.surfaceAt(this.stage, 0, f.x, f.y, { tol: 0.6 });
    f.onPlat = !!(f.surf && f.surf.kind === 'plat');
    this._setAnim(f);
    return f;
  }
  _rebuildMovesets() {
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i], p = this.config.players[i], { info, ms } = this._buildMs(p);
      f.info = info; f.ms = ms; f.attrs = mkAttrs(ms); f.moves = ms.moves || {};
      f.jumpsLeft = f.attrs.airJumps; f.airJumps = f.attrs.airJumps; f.shieldHP = f.attrs.shieldMax;
    }
  }
  _spawnPoint(i, n) {
    const sp = this.stage.spawns && this.stage.spawns.length ? this.stage.spawns : [{ x: -20, y: 0, face: 1 }, { x: 20, y: 0, face: -1 }];
    const L = sp.length;
    const map = n <= 2 ? [1, 2] : n === 3 ? [0, 2, 3] : [0, 1, 2, 3];
    return sp[map[i] % L] || sp[i % L];
  }
  async _load() {
    try {
      const [, mv, kidsJson] = await Promise.all([loadColors(), loadMoveData(), this._kidsJson(), ensureAI()]);
      if (mv) this.moveData = mv;
      const kids = await Promise.all(this.fighters.map((f) => loadKid(f.kidId)));
      this.fighters.forEach((f, i) => {
        const info = (kidsJson && kidsJson.kids && kidsJson.kids.find((k) => k.id === f.kidId)) || f.info || { id: f.kidId };
        f.info = info;
        f.ms = buildMoveset(info, mv || moveDataSync()); f.attrs = mkAttrs(f.ms); f.moves = f.ms.moves || {};
        f.jumpsLeft = f.attrs.airJumps; f.airJumps = f.attrs.airJumps; f.shieldHP = f.attrs.shieldMax;
        f.kid = kids[i];
        f.canvas = getColored(f.kid, colorsFor(f.kidId, f.colorSet));
        let px = 48;
        try { const fr = frameFor(f.kid, 'idle', 'E', 0); px = frameBox(f.kid, fr.frameIdx).h || 48; } catch (e) { /* placeholder */ }
        f.height = clamp(REF_H * dpow(px / 48, 0.6), 7.6, 11.5); f.halfW = 0.36 * f.height; f.scaleU = f.height / px;
        const pp = info.icon || info.portrait;
        if (pp) loadImage(pp).then((im) => { if (im) this.portraits.set(f.kidId, im); });
      });
      this.loaded = true;
    } catch (e) {
      console.error('[battle] load failed', e);
      this.loaded = true;
    }
    return this;
  }
  async _kidsJson() {
    try { const k = typeof window !== 'undefined' && window.app && window.app.assets && window.app.assets.kids; if (k) return k; } catch (e) { /* ignore */ }
    return loadJSON('kids.json');
  }

  on(fn) { this.listeners.push(fn); }
  emit(type, data) {
    const e = Object.assign({ seq: ++this.seq, t: this.t, type }, data || null);
    this.events.push(e); if (this.events.length > 400) this.events.shift();
    for (const l of this.listeners) { try { l(e); } catch (err) { console.error(err); } }
    try { if (this.config.onEvent) this.config.onEvent(e); } catch (err) { console.error(err); }
    return e;
  }
  pause() { this.paused = true; }
  resume() { this.paused = false; }

  // ---------- save / resume (menus/battle.js + resume.js) ----------
  // The sim is a pure function of (config incl. seed, the HUMAN inputs of every step()). So a match is saved as that input log (run-length coded: only the
  // steps where a human's input changed) plus battle.hash() of the state it led to; resume builds a fresh Battle with the same config and replays the log
  // at full speed (silent), then compares the hash. Same idea as pokemonarena/js/battle_resume.js. CPU fighters are never logged (the AI is deterministic).
  /** start logging human inputs (call once, right after the Battle is created) */
  startRecording() { this._rec = { n: 0, last: {}, log: [] }; }
  get recording() { return !!this._rec; }
  _record(inputs) {
    const R = this._rec;
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      if (f.controller === 'cpu') continue;
      let raw = null;
      if (Array.isArray(inputs)) raw = inputs[i]; else if (inputs) raw = inputs[f.controller] || inputs[f.slot];
      const p = packIn(raw), l = R.last[i] || PACK0;
      if (p[0] !== l[0] || p[1] !== l[1] || p[2] !== l[2] || p[3] !== l[3] || p[4] !== l[4]) { R.log.push([R.n, i, p[0], p[1], p[2], p[3], p[4]]); R.last[i] = p; }
    }
    R.n++;
  }
  /** a player gives up: they are out (no KO counted); the match goes on for the others, or ends if one team is left. Logged, so a resumed match replays it. */
  forfeit(slot) {
    const f = this.fighters.find((x) => x.slot === slot);
    if (!f || f.out || this.finishing || this.state !== 'fight') return false;
    if (this._rec) this._rec.log.push([this._rec.n, slot]);
    if (f.held) this._releaseHold(f, false, false);
    if (f.heldBy) { const h = f.heldBy; this._releaseHold(h, false, false); }
    this._interrupt(f);
    f.stocks = 0; f.out = true; f.elimOrder = ++this.elimCount; f.dead = true; f.invincible = false; f.pend = null; f.hitlag = 0; f.stun = 0;
    f.mvx = f.mvy = f.kx = f.ky = 0; f.vx = f.vy = 0; f.grounded = false; f.surf = null; f.fastFall = false; f.helpless = false; f.ledge = null;
    this._setHit(f, 'dead');
    for (const p of this.projectiles) if (p.owner === f) p.dead = true;
    this.emit('eliminated', { slot: f.slot, forfeit: true });
    this._checkEnd();
    if (!this.finishing && !this.fighters.some((x) => !x.out && x.controller !== 'cpu')) this._endMatch('forfeit');   // no human left: the match is over (the CPUs do not play on alone)
    return true;
  }
  /** what a save needs (a plain JSON-able object): the input log, the seed, the hash of the state, and a readable summary of it */
  snapshot() {
    const R = this._rec;
    return { frames: R ? R.n : 0, log: R ? R.log.map((e) => e.slice()) : [], seed: this.seed, hash: this.hash(), t: this.t, countT: this.countT, state: this.state, timeLeft: this.timeLeft,
      fighters: this.fighters.map((f) => ({ slot: f.slot, kidId: f.kidId, x: Math.round(f.x * 100) / 100, y: Math.round(f.y * 100) / 100, pct: Math.round(f.pct * 10) / 10, stocks: f.stocks, state: f.state, out: !!f.out })) };
  }
  /** begin a replay of snapshot().log into THIS (fresh, loaded) battle; returns the cursor for stepReplay */
  beginReplay(snap) {
    if (!this._rec) this.startRecording();
    return { log: snap.log, frames: snap.frames | 0, pos: 0, n: 0, cur: {} };
  }
  /** run up to `count` of the saved steps, silently (no sound). Returns true when the whole log has been replayed. */
  stepReplay(rp, count) {
    const prevPause = this.onPause; this.onPause = () => { this.resume(); };      // a logged Start press paused the sim and the shell resumed it at once: do the same
    SILENT++;
    try {
      const end = Math.min(rp.frames, rp.n + count);
      while (rp.n < end) {
        while (rp.pos < rp.log.length && rp.log[rp.pos][0] <= rp.n) {
          const e = rp.log[rp.pos++];
          if (e.length === 2) this.forfeit(e[1]); else rp.cur[e[1]] = [e[2], e[3], e[4], e[5], e[6]];
        }
        this.step(this.fighters.map((f, i) => (f.controller === 'cpu' ? null : unpackIn(rp.cur[i] || PACK0))));
        rp.n++;
      }
      if (rp.n >= rp.frames) while (rp.pos < rp.log.length && rp.log[rp.pos][0] <= rp.n) { const e = rp.log[rp.pos++]; if (e.length === 2) this.forfeit(e[1]); }   // a forfeit made after the last step
    } finally { SILENT--; this.onPause = prevPause; }
    return rp.n >= rp.frames;
  }

  // ---------- main tick ----------
  stepPolled(polled) { return this.step(this.fighters.map((f) => polled && polled[f.controller])); }
  step(inputs) {
    if (!this.loaded || this.state === 'ended') return;
    if (this._rec) this._record(inputs);
    const ins = [];
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      let raw = null;
      if (Array.isArray(inputs)) raw = inputs[i];
      else if (inputs) raw = inputs[f.controller] || inputs[f.slot];
      if (f.controller === 'cpu') {
        raw = null;
        if (aiFn && this.state === 'fight' && !f.dead && !f.out) { try { raw = aiFn(f, this, f.cpuLevel); } catch (e) { if (!this._aiWarned) { this._aiWarned = 1; console.error('[battle] cpuInput threw', e); } } }
      }
      ins.push(readInput(raw));
    }
    for (let i = 0; i < ins.length; i++) {
      const f = this.fighters[i];
      if (ins[i].start && !f.inp.start && this.state === 'fight' && !this.finishing && !this.paused) {
        this.paused = true; this.pausedBy = f.slot; this.emit('pause', { slot: f.slot });
        if (this.onPause) { try { this.onPause(f.slot); } catch (e) { console.error(e); } }
      }
    }
    if (this.paused) { this.fighters.forEach((f, i) => { f.inp = Object.assign({}, f.inp, { start: ins[i].start }); }); return; }
    for (let i = 0; i < ins.length; i++) this._readIn(this.fighters[i], ins[i]);
    if (this.state === 'countdown') {
      this.countT++;
      if (this.countT === 1) sfxCall('ready');
      if (this.countT === GO_AT) { this.state = 'fight'; this.goT = 36; sfxCall('whistle'); sfxCall('go'); this.emit('go'); }
      for (const f of this.fighters) { f.stateT++; this._setAnim(f); }
    } else {
      this._tick();
    }
    if (this.finishing) { this.finishT++; if (this.finishT >= FINISH_TICKS) this.state = 'ended'; }
  }
  _tick() {
    this.t++;
    if (this.goT > 0) this.goT--;
    for (const f of this.fighters) this._stepFighter(f);
    for (const f of this.fighters) this._doHits(f);
    this._stepProjectiles();
    for (const f of this.fighters) this._checkKO(f);
    this._checkEnd();
    if (this.timeLeft != null && !this.finishing && this.state === 'fight') { this.timeLeft--; if (this.timeLeft <= 0) { this.timeLeft = 0; this._endMatch('time'); } }
  }

  // ---------- drawing (render.js owns the visuals) ----------
  draw(ctx, w, h) {
    if (typeof document === 'undefined') return;
    if (!this._render && !this._renderLoading) {
      this._renderLoading = import('./render.js').then((m) => { this._render = m; }).catch((e) => { this._renderErr = e; console.error('[battle] render.js failed to load', e); });
    }
    if (!this._render || !this.loaded) {
      drawLoading(ctx, w, h);   // ISO football-pattern background + the ISO spinning football (engine/hudart.js); no invented text, a render.js load failure is logged to the console
      return;
    }
    this._render.drawBattle(this, ctx, w, h);
  }

  // =================================================================================================================================
  // 3. input reading: edges, stick flicks, C-stick flick, 7-tick buffers
  // =================================================================================================================================
  _readIn(f, inp) {
    const prev = f.inp;
    f.prev = prev; f.inp = inp;
    const pr = f.pr;
    pr.atk = inp.atk && !prev.atk; pr.spc = inp.spc && !prev.spc; pr.jump = inp.jump && !prev.jump; pr.shield = inp.shield && !prev.shield;
    pr.grab = inp.grab && !prev.grab; pr.taunt = inp.taunt && !prev.taunt;
    // stick flicks: the stick crossed the threshold coming from (near) neutral or the other side within the last 3 ticks
    if (f.fxT < 99) f.fxT++;
    if (f.fyT < 99) f.fyT++;
    const xh = f.xHist, yh = f.yHist;
    // a flick is timed from the FIRST tick of the crossing (fxCond latches while the history still shows the swing), so a held stick ages out of the smash window
    let cx = 0, cy = 0;
    if (Math.abs(inp.x) >= K.dashThresh) { const d = sgn(inp.x); if (xh[0] * d < 0.3 || xh[1] * d < 0.3 || xh[2] * d < 0.3) { cx = d; if (f.fxCond !== d) { f.fxT = 0; f.fxDir = d; } } }
    if (Math.abs(inp.y) >= K.flickY) { const d = sgn(inp.y); if (yh[0] * d < 0.3 || yh[1] * d < 0.3 || yh[2] * d < 0.3) { cy = d; if (f.fyCond !== d) { f.fyT = 0; f.fyDir = d; } } }
    f.fxCond = cx; f.fyCond = cy;
    xh[2] = xh[1]; xh[1] = xh[0]; xh[0] = inp.x; yh[2] = yh[1]; yh[1] = yh[0]; yh[0] = inp.y;
    // C-stick: a flick is an attack input in that direction (smash on the ground, aerial in the air)
    const cm = dhypot(inp.cx, inp.cy);
    if (cm >= 0.55 && f.cmPrev < 0.4) { f.cBuf = BUF; f.cdx = inp.cx; f.cdy = inp.cy; }
    else { if (f.cBuf > 0) { f.cBuf--; if (f.cBuf >= BUF - 2 && cm >= 0.55) { f.cdx = inp.cx; f.cdy = inp.cy; } } }
    f.cmPrev = cm;
    // tap-jump (stick up flick) acts as a jump press
    if (f.tapJump && f.fyT === 0 && f.fyDir > 0 && !(f.fxT === 0)) pr.jump = true;
    const b = f.buf;
    b.atk = pr.atk ? BUF : (b.atk > 0 ? b.atk - 1 : 0);
    b.spc = pr.spc ? BUF : (b.spc > 0 ? b.spc - 1 : 0);
    b.jump = pr.jump ? BUF : (b.jump > 0 ? b.jump - 1 : 0);
    b.grab = pr.grab ? BUF : (b.grab > 0 ? b.grab - 1 : 0);
    b.shield = pr.shield ? BUF : (b.shield > 0 ? b.shield - 1 : 0);
    b.taunt = pr.taunt ? BUF : (b.taunt > 0 ? b.taunt - 1 : 0);
    if (pr.atk) f.atkSmash = this._smashDir(f, inp);
    if (pr.shield) f.shieldT = -1;      // incremented at the end of this tick: 0 when the hit lands on the press tick
  }
  // 'side'|'up'|'down'|null: was the stick flicked in that direction within the last 6 ticks (and still pushed)?
  _smashDir(f, inp) {
    const fx = f.fxT <= K.flickWindow && Math.abs(inp.x) >= 0.7 && sgn(inp.x) === f.fxDir;
    const fy = f.fyT <= K.flickWindow && Math.abs(inp.y) >= 0.7 && sgn(inp.y) === f.fyDir;
    if (fx && fy) return f.fyT < f.fxT ? (f.fyDir > 0 ? 'up' : 'down') : 'side';
    if (fx) return 'side';
    if (fy) return f.fyDir > 0 ? 'up' : 'down';
    return null;
  }
  _sector(x, y, th = 0.45) {
    const ax = Math.abs(x), ay = Math.abs(y);
    if (dhypot(x, y) < K.tiltThresh) return 'n';
    if (ay > th && ay >= ax * 0.8) return y > 0 ? 'up' : 'down';
    if (ax > K.tiltThresh) return 'side';
    return 'n';
  }

  // =================================================================================================================================
  // 4. fighter stepping + ground states
  // =================================================================================================================================
  _set(f, s) { f.state = s; f.stateT = 0; this._redo = true; }
  _mv(f, slot) {
    const m = f.moves[slot];
    if (m) return m;
    if (slot === 'jab2') return f.moves.jab || FALLBACK_MOVE;
    if (slot === 'dashGrab') return f.moves.grab || FALLBACK_MOVE;
    return f.moves.jab || FALLBACK_MOVE;
  }
  _hostile(a, b) { return a !== b && !(a.team != null && a.team === b.team); }
  // ground friction. Melee doubles traction while the speed is above walk speed (landing, waiting, attack states): a landing / shield-pushback / tumble-landing slide dies fast.
  _friction(f, mul = 1) { const a = f.attrs; f.mvx = approach(f.mvx, 0, a.traction * (mul >= 1 && Math.abs(f.mvx) > a.walkMax ? Math.max(mul, 2) : mul)); }
  // run / dash release: the speed is gone in brakeTicks ticks whatever the kid's run speed (constant decel, never below 2x traction)
  _brakeRate(f, v) { return Math.max(f.attrs.traction * 2, v / K.brakeTicks); }

  _stepFighter(f) {
    f.age++;
    if (f.state === 'dead') { this._stepDead(f); this._publish(f); return; }
    if (f.flashT > 0) f.flashT--;
    if (f.invuln > 0) f.invuln--;
    if (f.ledgeLockT > 0) f.ledgeLockT--;
    if (f.techLock > 0) f.techLock--;
    if (f.dropT > 0) f.dropT--;
    if (f.voiceCool > 0) f.voiceCool--;
    if (f.shieldLock > 0) f.shieldLock--;
    if (f.spB > 0) f.spB--;      // SP: buff timer
    if (f.hitlag > 0) { this._hitlagTick(f); this._publish(f); return; }
    f.gravMul = 1;
    const a = f.attrs;
    if (f.state !== 'shield' && f.state !== 'shieldstun') f.shieldHP = Math.min(a.shieldMax, f.shieldHP + K.shieldRegen);
    if (f.shieldT < 99) f.shieldT++;
    let guard = 0;
    do { this._redo = false; f.stateT++; this._dispatch(f); } while (this._redo && ++guard < 4);
    this._integrate(f);
    this._publish(f);
  }
  _dispatch(f) {
    switch (f.state) {
      case 'idle': case 'walk': case 'turn': case 'crouch': this._hFree(f); break;
      case 'land': this._hLand(f); break;
      case 'dash': this._hDash(f); break;
      case 'run': this._hRun(f); break;
      case 'skid': this._hSkid(f); break;
      case 'jumpsquat': this._hJumpsquat(f); break;
      case 'jump': case 'fall': case 'helpless': this._hAir(f); break;
      case 'airdodge': this._hAirDodge(f); break;
      case 'attack': case 'aerial': case 'special': case 'grab': case 'throw': case 'pummel': case 'taunt': this._hMove(f); break;
      case 'hold': this._hHold(f); break;
      case 'grabbed': this._hGrabbed(f); break;
      case 'shield': case 'shieldstun': this._hShield(f); break;
      case 'roll': case 'spotdodge': this._hDodge(f); break;
      case 'hitstun': case 'tumble': this._hHitstun(f); break;
      case 'knockdown': this._hKnockdown(f); break;
      case 'getup': this._hGetup(f); break;
      case 'tech': this._hTech(f); break;
      case 'ledge': this._hLedge(f); break;
      case 'ledgeclimb': this._hLedgeClimb(f); break;
      case 'dizzy': this._hDizzy(f); break;
      case 'rebirth': this._hRebirth(f); break;
      case 'celebrate': this._friction(f, 2); break;
      default: this._set(f, f.grounded ? 'idle' : 'fall');
    }
  }

  // ---- actions available whenever a grounded fighter is free (idle/walk/dash/run/skid/crouch/after landing lag) ----
  _groundActions(f) {
    const inp = f.inp, b = f.buf, a = f.attrs, s = f.state;
    if (b.jump > 0) { b.jump = 0; this._startJumpsquat(f); return true; }
    const shBuf = b.shield > 0;
    if ((inp.shield || shBuf) && f.shieldLock <= 0 && f.shieldHP > 1) {
      // a TAPPED shield press (released before the lag ended) is honoured at the first actionable tick, like jump / attack. A roll / spot dodge flick made
      // AFTER that press (fxT / fyT <= the press age) is buffered with it, so shield+direction during landing lag still dodges.
      if (shBuf) {
        const age = BUF - b.shield;
        b.shield = 0; f.shieldT = 0;          // the power-shield window counts from the tick the shield really comes up (0 = the press tick, as in the live-press path)
        if (f.fxT <= age && f.fxDir !== 0 && f.fxT < 99) { this._startRoll(f, f.fxDir); return true; }
        if (f.fyT <= age && f.fyDir < 0 && f.fyT < 99) { this._startSpotDodge(f); return true; }
      }
      this._startShield(f); return true;
    }
    const running = s === 'dash' || s === 'run' || (s === 'skid' && f.skidFrom === 'run');
    if (f.cBuf > 0) {
      f.cBuf = 0; b.atk = 0;
      const dir = Math.abs(f.cdx) > Math.abs(f.cdy) ? 'side' : (f.cdy > 0 ? 'up' : 'down');
      if (dir === 'side') f.face = sgn(f.cdx) || f.face;
      this._startMove(f, dir === 'side' ? 'forwardSmash' : dir === 'up' ? 'upSmash' : 'downSmash', { fromC: true });
      return true;
    }
    if (b.atk > 0) {
      b.atk = 0;
      let slot;
      if (running) slot = 'dashAttack';
      else if (f.atkSmash === 'side') { if (Math.abs(inp.x) > 0.2) f.face = sgn(inp.x); slot = 'forwardSmash'; }
      else if (f.atkSmash === 'up') slot = 'upSmash';
      else if (f.atkSmash === 'down') slot = 'downSmash';
      else {
        const sec = this._sector(inp.x, inp.y);
        if (sec === 'up') slot = 'upTilt'; else if (sec === 'down') slot = 'downTilt';
        else if (sec === 'side') { f.face = sgn(inp.x) || f.face; slot = 'forwardTilt'; } else slot = 'jab';
      }
      f.atkSmash = null;
      this._startMove(f, slot, {});
      return true;
    }
    if (b.grab > 0) { b.grab = 0; this._startMove(f, running ? 'dashGrab' : 'grab', {}); return true; }
    if (b.spc > 0) { b.spc = 0; if (this._startSpecial(f)) return true; }
    if (b.taunt > 0 && (s === 'idle' || s === 'walk' || s === 'turn')) { b.taunt = 0; this._startTaunt(f); return true; }
    void a;
    return false;
  }

  _hFree(f) {
    const inp = f.inp, a = f.attrs;
    f.crouch = 0;
    if (!f.grounded) { this._set(f, 'fall'); return; }
    if (this._groundActions(f)) return;
    // drop through a platform: stick down held >= 4 ticks while standing on one
    if (f.onPlat && f.fyT <= 2 && f.fyDir < 0 && inp.y <= -0.7) { this._dropThrough(f); return; }      // stick-down flick drops at once
    if (f.onPlat && inp.y <= -K.crouchThresh) { f.downHeld++; if (f.downHeld >= 4) { this._dropThrough(f); return; } } else f.downHeld = 0;
    if (inp.y <= -K.crouchThresh) {
      if (f.state !== 'crouch') this._set(f, 'crouch');
      f.crouch = 1; this._friction(f, 1.5); return;
    }
    // dash: flick
    if (f.fxT <= K.dashFlickAge && Math.abs(inp.x) >= K.dashThresh && sgn(inp.x) === f.fxDir) { this._startDash(f, f.fxDir); return; }
    if (Math.abs(inp.x) > K.walkDeadzone) {
      const d = sgn(inp.x);
      if (d !== f.face) { f.face = d; f.turnT = K.turnFrames; }
      const target = d * a.walkMax * Math.min(1, Math.abs(inp.x) / 0.8);
      const step = f.mvx * d < 0 ? a.walkAccel + a.traction * K.walkTurnBrake : (Math.abs(f.mvx) > Math.abs(target) ? a.traction * 2 : a.walkAccel);
      f.mvx = approach(f.mvx, target, step);
      const ns = f.turnT > 0 ? 'turn' : 'walk';
      if (f.turnT > 0) f.turnT--;
      if (f.state !== ns) { f.state = ns; f.stateT = 0; }
    } else {
      this._friction(f, K.idleBrake);
      if (f.state !== 'idle') { f.state = 'idle'; f.stateT = 0; }
      f.turnT = 0;
    }
  }
  _dropThrough(f) {
    f.grounded = false; f.surf = null; f.onPlat = false; f.dropT = 12; f.mvy = -0.3; f.y -= 0.05; f.fastFall = false; f.downHeld = 0;
    f.jumpedAir = false;
    this._set(f, 'fall');
  }

  _startDash(f, dir) {
    const a = f.attrs;
    f.face = dir; f.dashDir = dir; f.mvx = dir * a.dashInit; f.fxT = 99; f.turnT = 0;
    this._set(f, 'dash');
    this.emit('dash', { x: f.x, y: f.y, slot: f.slot, dir });
  }
  _hDash(f) {
    const inp = f.inp, a = f.attrs;
    f.crouch = 0;
    // PIVOT / smash-turn: flick the other way + attack inside the first dash ticks = a tilt (or smash) facing the new way, not a dash attack
    if (f.stateT <= K.pivotWindow && f.fxT <= 2 && f.fxDir === -f.dashDir && f.buf.atk >= BUF - 2) {
      const smash = f.atkSmash === 'side'; f.buf.atk = 0; f.atkSmash = null; f.face = f.fxDir; f.mvx *= 0.3; f.dashDir = 0;
      this._startMove(f, smash ? 'forwardSmash' : 'forwardTilt', {}); return;
    }
    // dash dance: reverse the stick inside the first 14 ticks restarts the dash the other way
    if (f.stateT <= K.dashDanceWindow && f.fxT <= K.dashFlickAge && f.fxDir === -f.dashDir && Math.abs(inp.x) >= K.dashThresh) { this._startDash(f, f.fxDir); return; }
    if (this._groundActions(f)) return;
    if (Math.abs(inp.x) > K.walkDeadzone && sgn(inp.x) === f.dashDir) f.mvx = approach(f.mvx, f.dashDir * a.runMax * Math.max(0.6, Math.min(1, Math.abs(inp.x))), a.runAccel);
    else { f.mvx = approach(f.mvx, 0, this._brakeRate(f, a.runMax)); if (f.mvx === 0) { this._set(f, 'idle'); return; } }   // GRIP PASS: released and stopped = idle at once (was: stuck in 'dash' until the 15-tick timer)
    if (f.stateT > K.dashFrames) {
      if (Math.abs(inp.x) > K.walkDeadzone && sgn(inp.x) === f.dashDir) { f.skidFrom = 'run'; this._set(f, 'run'); this.emit('run', { x: f.x, y: f.y, slot: f.slot, dir: f.dashDir }); } else this._set(f, 'idle');
    }
  }
  _hRun(f) {
    const inp = f.inp, a = f.attrs;
    f.crouch = 0;
    if (this._groundActions(f)) return;
    const x = inp.x;
    if (Math.abs(x) < K.walkDeadzone) { this._startSkid(f, 0); return; }
    if (sgn(x) !== f.face && Math.abs(x) >= 0.6) { this._startSkid(f, sgn(x)); return; }
    f.mvx = approach(f.mvx, f.face * a.runMax * Math.max(0.6, Math.min(1, Math.abs(x))), a.runAccel);
    if (inp.y <= -K.crouchThresh) { this._set(f, 'crouch'); }
  }
  _startSkid(f, dir) {
    const a = f.attrs;
    f.skidDir = dir; f.skidFrom = 'run';
    f.skidDecel = this._brakeRate(f, Math.abs(f.mvx));
    this._set(f, 'skid');
    this.emit('skid', { x: f.x, y: f.y, slot: f.slot, dir: f.face });
  }
  _hSkid(f) {
    const inp = f.inp, a = f.attrs;
    f.crouch = 0;
    if (this._groundActions(f)) return;
    f.mvx = approach(f.mvx, 0, f.skidDecel);
    const x = inp.x;
    if (f.skidDir !== 0) {
      if (f.stateT >= K.skidTurnAt && Math.abs(x) >= K.dashThresh && sgn(x) === f.skidDir) { f.face = f.skidDir; this._startDash(f, f.skidDir); return; }
      if (f.stateT > a.skidFrames || (f.mvx === 0 && f.stateT >= 2)) {   // GRIP PASS: leave the skid the tick the speed is gone, not after the full skidFrames
        if (Math.abs(x) >= 0.3 && sgn(x) === f.skidDir) { f.face = f.skidDir; if (Math.abs(x) >= K.dashThresh) this._startDash(f, f.skidDir); else this._set(f, 'walk'); }
        else this._set(f, 'idle');
      }
    } else {
      if (Math.abs(x) >= 0.5 && sgn(x) === f.face) { this._set(f, 'run'); return; }
      if (Math.abs(x) >= K.dashThresh && sgn(x) !== f.face && f.fxT <= 2) { this._startDash(f, sgn(x)); return; }
      if (Math.abs(f.mvx) < 0.05 || f.stateT > a.skidFrames) this._set(f, 'idle');
    }
  }

  _startJumpsquat(f) {
    f.squatRel = false; f.fxT = f.fxT; this._set(f, 'jumpsquat');
  }
  _hJumpsquat(f) {
    const inp = f.inp, a = f.attrs, b = f.buf;
    f.mvx = approach(f.mvx, 0, a.traction);
    // JUMP-CANCEL (Melee tech): grab / up-smash out of the jumpsquat, on the ground
    if (b.grab > 0) { b.grab = 0; this._startMove(f, 'grab', {}); return; }
    if (f.cBuf > 0 && f.cdy > 0.6 && Math.abs(f.cdx) < Math.abs(f.cdy)) { f.cBuf = 0; b.atk = 0; this._startMove(f, 'upSmash', { fromC: true }); return; }
    if (b.atk > 0 && f.atkSmash === 'up') { b.atk = 0; f.atkSmash = null; this._startMove(f, 'upSmash', {}); return; }
    const held = inp.jump || (f.tapJump && inp.y >= 0.6);
    if (!held) f.squatRel = true;
    if (f.stateT < a.jumpsquat) return;
    const sh = f.squatRel;
    f.mvy = sh ? a.shortHopV : a.fullHopV;
    let vx = f.mvx * a.jumpMomentum + inp.x * a.airMax * 0.55;
    const cap = Math.max(a.airMax * 1.05, Math.abs(f.mvx) * a.jumpMomentum);
    f.mvx = clamp(vx, -cap, cap);
    f.grounded = false; f.surf = null; f.onPlat = false; f.fastFall = false; f.jumpedAir = false; f.kx = 0; f.ky = 0;
    this.emit('jump', { x: f.x, y: f.y, slot: f.slot, air: false, short: sh });
    sfxCall('jump', { vol: 0.5 });
    this._set(f, 'jump');
  }

  _hLand(f) {
    f.crouch = 0;
    this._friction(f);
    // shield release: jump / grab / shield / attack are available from tick 2 of the release (no dead frames)
    if (f.landAct > 0 && f.stateT >= f.landAct && f.stateT < f.landT && this._groundActions(f)) { f.landAct = 0; return; }
    if (f.stateT >= f.landT) { f.landAct = 0; this._set(f, 'idle'); }
  }

  // =================================================================================================================================
  // physics integration (wraps physics.js)
  // =================================================================================================================================
  _integrate(f) {
    switch (f.state) {
      case 'ledge': case 'ledgeclimb': case 'rebirth': case 'grabbed': case 'dead': return;
      default:
    }
    if (f.grounded) this._moveGroundStep(f); else this._moveAirStep(f);
  }
  _moveGroundStep(f) {
    f.vx = f.mvx; f.vy = 0;
    if (f.mvx === 0 && (!f.surf || (!f.surf.vx && !f.surf.vy))) {
      // standing still: re-sample the surface (handles moving platforms and platforms leaving from under us)
      const s = P.surfaceAt(this.stage, this.t, f.x, f.y, { tol: 1.2 });
      if (s) { f.surf = s; f.y = s.y; f.onPlat = s.kind === 'plat'; } else this._walkOff(f);
      return;
    }
    const r = P.moveGround(f, this.stage, this.t - 1, f.surf);
    if (r && r.surf) { f.surf = r.surf; f.y = r.surf.y; f.onPlat = r.surf.kind === 'plat'; }
    if (r && r.hitWall) f.mvx = 0;
    if (r && (r.walkedOff || !r.surf)) this._walkOff(f);
  }
  _walkOff(f) {
    f.grounded = false; f.surf = null; f.onPlat = false; f.mvy = Math.min(f.mvy, 0); f.fastFall = false;
    switch (f.state) {
      case 'hitstun': case 'tumble': case 'dizzy': case 'tech': {
        // keep the state; the slide becomes a flight
        f.kx += f.mvx; f.mvx = 0; return;
      }
      case 'hold': case 'throw': case 'pummel': case 'grab': this._cancelMove(f); this._set(f, 'fall'); return;
      default:
        if (f.move) this._cancelMove(f);
        f.buf.shield = 0;      // a shield / roll press from the ground must not turn into an air dodge the instant the fighter slides off the edge (it ends helpless: a self-destruct)
        f.noLedgeT = 10;
        this._set(f, 'fall');
    }
  }
  _moveAirStep(f) {
    const a = f.attrs;
    if (f.kx !== 0 || f.ky !== 0) {
      const sp = dhypot(f.kx, f.ky), ns = Math.max(0, sp - P.KB_DECAY);
      if (ns <= 0) { f.kx = 0; f.ky = 0; } else { const k = ns / sp; f.kx *= k; f.ky *= k; }
    }
    const pvx = f.mvx + f.kx, pvy = f.mvy + f.ky;
    f.vx = pvx; f.vy = pvy;
    const r = P.moveAir(f, this.stage, this.t - 1, { dropThroughPlat: f.dropT > 0 });
    f.vx = pvx; f.vy = pvy;
    // gravity acts AFTER the move (Melee order): a jump launched this tick moves by its full initial velocity first
    if (f.gravMul > 0 && !r.landed) {
      const term = f.fastFall ? a.fastFall : a.terminal;
      const nv = f.mvy - a.gravity * f.gravMul;
      f.mvy = nv < -term ? Math.min(f.mvy, -term) : nv;
      if (f.mvy < -term) f.mvy = -term;
    }
    if (r) {
      if (r.hitCeil) this._hitCeil(f, pvx, pvy);
      if (r.hitWall) this._hitWall(f, pvx, pvy);
      if (r.landed) this._land(f, r.landed, pvx, pvy);
    }
    if (!f.grounded) this._airPost(f);
  }
  _hitWall(f, pvx, pvy) {
    const inStun = (f.state === 'hitstun' || f.state === 'tumble') && f.stun > 0;
    const sp = dhypot(f.kx, f.ky);
    if (inStun && sp > K.bounceSpeed) {
      if (f.techBuf > 0 && f.techLock <= 0) { this._startTech(f, 'wall', sgn(pvx)); return; }
      f.kx = -f.kx * K.bounceMul; f.mvx = -f.mvx * K.bounceMul;
      this.emit('bounce', { x: f.x, y: f.y + f.height * 0.5, wall: true }); sfxCall('bounce', { vol: 0.6 });
      return;
    }
    f.mvx = 0; f.kx = 0;
  }
  _hitCeil(f, pvx, pvy) {
    const inStun = (f.state === 'hitstun' || f.state === 'tumble') && f.stun > 0;
    const sp = dhypot(f.kx, f.ky);
    if (inStun && sp > K.bounceSpeed) {
      if (f.techBuf > 0 && f.techLock <= 0) { this._startTech(f, 'ceil', 0); return; }
      f.ky = -f.ky * K.bounceMul; f.mvy = -f.mvy * K.bounceMul;
      this.emit('bounce', { x: f.x, y: f.y + f.height, ceil: true }); sfxCall('bounce', { vol: 0.6 });
      return;
    }
    if (f.mvy > 0) f.mvy = 0;
    if (f.ky > 0) f.ky = 0;
  }
  // after moving in the air: ledge snap, jump/fall label
  _airPost(f) {
    if (f.state === 'jump' || f.state === 'fall') {
      const ns = f.mvy + f.ky > 0 ? 'jump' : 'fall';
      if (f.state !== ns) { f.state = ns; f.stateT = 0; }
    }
    this._ledgeCheck(f);
  }

  _land(f, surf, pvx, pvy) {
    const a = f.attrs, s = f.state;
    f.grounded = true; f.surf = surf; f.onPlat = surf.kind === 'plat'; f.y = surf.y;
    f.jumpsLeft = a.airJumps; f.upUsed = false; f.airDodgeUsed = false; f.fastFall = false; f.helpless = false; f.sideUsed = false;
    f.ledgeCount = 0; f.dropT = 0; f.jumpedAir = false; f.lastLandT = this.t; f.mvy = 0; f.noLedgeT = 0;
    if (s === 'hitstun' || s === 'tumble') { this._landHitstun(f, pvx, f.ky < 0 ? f.ky : Math.max(pvy, -1), pvy); return; }
    f.mvx += f.kx; f.kx = 0; f.ky = 0;
    const hard = pvy < -1.2;
    this.emit('land', { x: f.x, y: f.y, slot: f.slot, hard });
    sfxCall('land', { vol: 0.35 });
    switch (s) {
      case 'dizzy': f.mvx *= 0.5; return;
      case 'tech': return;
      case 'aerial': {
        const m = f.move; let lag = a.landing;
        if (m && m.kind === 'aerial') {
          const t = f.moveT, ac = m.autoCancel;
          const auto = ac && (t <= num(ac.before, 0) || t >= num(ac.after, 9999));
          if (!auto) {
            lag = Math.max(a.landing, Math.round(num(m.landLag, 8) * K.aerialLandScale));
            if (f.buf.shield > 0) { lag = Math.floor(lag / 2); f.buf.shield = 0; this.emit('lcancel', { x: f.x, y: f.y, slot: f.slot }); }
          }
        }
        this._cancelMove(f); f.landT = lag; this._set(f, 'land'); return;
      }
      case 'airdodge': {
        const sp = Math.abs(f.mvx);
        f.landT = K.wavedashLag; this._set(f, 'land');
        if (sp >= 0.6) this.emit('wavedash', { x: f.x, y: f.y, slot: f.slot, speed: sp });
        return;
      }
      case 'helpless': f.landT = f.helplessLag; this._set(f, 'land'); return;
      case 'special': {
        const m = f.move; let lag = a.landing;
        if (m && m.kind === 'recover' && m.helplessAfter !== false && f.moveT > m.startup + 2) lag = K.helplessLagUp;
        else if (m && num(m.landLag, 0) > 0) lag = Math.max(a.landing, m.landLag);
        this._cancelMove(f); f.landT = lag; this._set(f, 'land'); return;
      }
      case 'attack': case 'grab': case 'throw': case 'pummel': case 'taunt': this._cancelMove(f); f.landT = a.landing; this._set(f, 'land'); return;
      default:
        f.landT = a.landing; this._set(f, 'land');
    }
  }

  // =================================================================================================================================
  // 5. air: drift, double jump, fast fall, aerials, air dodge, special fall
  // =================================================================================================================================
  _drift(f, scale = 1) {
    const a = f.attrs, x = f.inp.x, mx = a.airMax * scale;
    if (Math.abs(x) > K.walkDeadzone) {
      const tgt = x * mx;
      if (f.mvx * sgn(x) < 0) f.mvx = approach(f.mvx, tgt, a.airAccel + a.airBrake);   // turning around in the air: accel + brake
      else if (f.mvx * sgn(x) < Math.abs(tgt)) f.mvx = approach(f.mvx, tgt, a.airAccel);
      else f.mvx = approach(f.mvx, tgt, a.airFriction);
    } else f.mvx = approach(f.mvx, 0, a.airBrake);
  }
  _fastFallCheck(f) {
    const a = f.attrs, inp = f.inp;
    if (!f.fastFall && f.mvy + f.ky <= 0.05 && ((f.fyT <= 3 && f.fyDir < 0 && inp.y <= -K.crouchThresh) || inp.y <= -0.8) && f.hitlag <= 0) { f.fastFall = true; f.mvy = -a.fastFall; f.ky = 0; }
  }
  _hAir(f) {
    const inp = f.inp, a = f.attrs, b = f.buf;
    f.crouch = 0;
    if (f.grounded) { this._set(f, 'idle'); return; }
    if (f.state === 'helpless') { this._drift(f, K.helplessDrift); return; }
    if (b.shield > 0 && !f.airDodgeUsed) { b.shield = 0; this._startAirDodge(f); return; }
    if (b.jump > 0 && f.jumpsLeft > 0) { b.jump = 0; this._doubleJump(f); return; }
    if (f.cBuf > 0) { f.cBuf = 0; b.atk = 0; this._startAerial(f, f.cdx, f.cdy); return; }
    if (b.atk > 0) { b.atk = 0; this._startAerial(f, inp.x, inp.y); return; }
    if (b.spc > 0) { b.spc = 0; if (this._startSpecial(f)) return; }
    this._fastFallCheck(f);
    this._drift(f);
    void a;
  }
  _doubleJump(f) {
    const a = f.attrs, inp = f.inp;
    f.jumpsLeft--; f.mvy = a.airJumpV; f.fastFall = false; f.jumpedAir = true;
    if (Math.abs(inp.x) > 0.3) f.mvx = inp.x * a.airMax; else f.mvx *= 0.6;
    this.emit('jump', { x: f.x, y: f.y, slot: f.slot, air: true });
    sfxCall('jump', { vol: 0.5 });
    this._set(f, 'jump');
  }
  _startAerial(f, dx, dy) {
    const rx = dx * f.face, ax = Math.abs(rx), ay = Math.abs(dy);
    let slot = 'neutralAir';
    if (dhypot(dx, dy) >= K.tiltThresh) {
      if (ay > 0.45 && ay >= ax * 0.8) slot = dy > 0 ? 'upAir' : 'downAir';
      else if (rx > K.tiltThresh) slot = 'forwardAir';
      else if (rx < -K.tiltThresh) slot = 'backAir';
    }
    this._startMove(f, slot, {});
  }
  _startAirDodge(f) {
    const a = f.attrs, inp = f.inp;
    f.airDodgeUsed = true; f.fastFall = false; f.kx = 0; f.ky = 0;
    const mag = dhypot(inp.x, inp.y);
    if (mag > 0.3) { f.dodgeDx = inp.x / mag; f.dodgeDy = inp.y / mag; f.dodgeSp = a.airDodgeSpeed; } else { f.dodgeDx = 0; f.dodgeDy = 0; f.dodgeSp = 0; }
    f.mvx = f.dodgeDx * f.dodgeSp; f.mvy = f.dodgeDy * f.dodgeSp;
    this._set(f, 'airdodge');
    this.emit('airdodge', { x: f.x, y: f.y, slot: f.slot, dx: f.dodgeDx, dy: f.dodgeDy });
    sfxCall('whoosh', { vol: 0.4 });
  }
  _hAirDodge(f) {
    const a = f.attrs, t = f.stateT;
    f.gravMul = 0; f.crouch = 0;
    if (f.dodgeSp > 0) { if (t > 1) { f.mvx *= K.airDodgeDecay; f.mvy *= K.airDodgeDecay; } }
    else { f.mvx = 0; f.mvy = 0; }
    if (t > a.airDodgeFrames) { f.helpless = true; f.helplessLag = K.helplessLagDodge; this._set(f, 'helpless'); }
  }

  // =================================================================================================================================
  // moves: start / step / end (ground attacks, aerials, specials, taunt)
  // =================================================================================================================================
  _startMove(f, slot, o) {
    const m = this._mv(f, slot);
    SP.onStart(f, m);
    f.moveSeq++;
    if (m.kind === 'throw') { f.invuln = Math.max(f.invuln, K.throwInvuln); f.throwSp = f.held ? clamp(100 / Math.max(1, f.held.attrs.weight), 0.5, 1.7) : 1; }   // Melee: 8 frames of invulnerability per throw; animation x weight/100 slower
    f.move = m; f.moveT = 0; f.moveSlot = slot; f.hitSet.clear(); f.charge = 0; f.chargeHeld = false; f.chargeDone = false; f.cSmash = !!(o && o.fromC);
    f.crouch = 0; f.fxT = f.fxT;
    let st;
    switch (m.kind) {
      case 'aerial': st = 'aerial'; break;
      case 'projectile': case 'rush': case 'recover': case 'burst': st = 'special'; break;
      case 'grab': st = 'grab'; break;
      case 'throw': st = 'throw'; break;
      case 'pummel': st = 'pummel'; break;
      case 'taunt': st = 'taunt'; break;
      default: st = 'attack';
    }
    if (m.kind === 'recover') f.upUsed = true;
    if (m.kind === 'smash' && f.voiceCool <= 0 && this.rng() < 0.5) { voiceCall(f.kidId); f.voiceCool = 150; }
    this._set(f, st);
    return true;
  }
  _startSpecial(f) {
    const inp = f.inp;
    const sec = this._sector(inp.x, inp.y, 0.55);
    let slot = 'neutralSpecial';
    if (sec === 'up') { if (f.upUsed && !f.grounded) return false; slot = 'upSpecial'; }
    else if (sec === 'down') slot = 'downSpecial';
    else if (sec === 'side') { slot = 'sideSpecial'; f.face = sgn(inp.x) || f.face; }
    this._startMove(f, slot, {});
    return true;
  }
  _startTaunt(f) {
    const slot = ['taunt1', 'taunt2', 'taunt3'][f.tauntIdx++ % 3];
    this._startMove(f, slot, {});
    voiceCall(f.kidId);
    this.emit('taunt', { x: f.x, y: f.y, slot: f.slot });
  }
  _cancelMove(f) {
    f.move = null; f.moveSlot = null; f.moveT = 0; f.chargeHeld = false; f.charge = 0;
    if (f.held) this._releaseHold(f, false, true);
  }
  _endMove(f) {
    const m = f.move;
    f.move = null; f.moveSlot = null; f.chargeHeld = false; f.charge = 0;
    if (f.grounded) this._set(f, 'idle');
    else if (m && m.kind === 'recover' && m.helplessAfter !== false) { f.helpless = true; f.helplessLag = K.helplessLagUp; this._set(f, 'helpless'); }
    else this._set(f, f.mvy + f.ky > 0 ? 'jump' : 'fall');
  }
  _finishMove(f, m) {
    if (m.kind === 'pummel' && f.held) { f.move = null; f.moveSlot = null; this._set(f, 'hold'); return; }
    if (m.kind === 'throw') { if (f.held) this._releaseHold(f, false, true); }
    this._endMove(f);
  }
  _chargeHold(f) { return f.cSmash ? dhypot(f.inp.cx, f.inp.cy) > 0.45 : f.inp.atk; }

  _hMove(f) {
    const m = f.move, inp = f.inp, a = f.attrs;
    f.crouch = 0;
    if (!m) { this._set(f, f.grounded ? 'idle' : 'fall'); return; }
    const kind = m.kind;
    // ---- smash charge: hold the button at the charge frame ----
    if (kind === 'smash') {
      const cf = Math.max(1, Math.min(3, m.startup - 1));
      if (f.moveT === cf && !f.chargeDone && !f.chargeHeld) { if (this._chargeHold(f)) f.chargeHeld = true; else f.chargeDone = true; }
      if (f.chargeHeld) {
        if (this._chargeHold(f) && f.charge < 60) { f.charge++; if (f.grounded) this._friction(f); return; }
        f.chargeHeld = false; f.chargeDone = true;
      }
    }
    if (m.sp && SP.preMove(this, f, m)) return;       // SP: charge hold
    const prevT = f.moveT;
    if (kind === 'throw') f.moveT = Math.max(prevT, Math.floor(f.stateT * f.throwSp)); else f.moveT++;
    const t = f.moveT;
    const active = t >= m.startup && t <= m.hitEnd;
    // ---- movement while the move runs ----
    if (kind === 'recover') this._recoverMotion(f, m, t);
    else if (kind === 'dash' || kind === 'rush') {
      const lg = num(m.lunge, Math.max(Math.abs(f.mvx), a.runMax * 0.9));
      if (active) { f.mvx = f.face * lg; if (!f.grounded && kind === 'rush') { f.mvy = 0; f.gravMul = 0; } }
      else if (t > m.hitEnd) { if (f.grounded) this._friction(f, 2); else this._drift(f, 0.5); }
      else if (f.grounded) this._friction(f, 0.5);
      if (!f.grounded && kind === 'rush' && t < m.startup) f.gravMul = 0.3;
    } else if (f.grounded) this._friction(f);
    else {
      if (kind === 'aerial') { this._fastFallCheck(f); this._drift(f); } else this._drift(f, 0.6);
    }
    if (kind === 'recover' && !f.upUsed) f.upUsed = true;
    if (m.sp) SP.tick(this, f, m, t);
    if (t === m.startup) this._onActivate(f, m);
    if (kind === 'throw' && prevT < num(m.release, m.startup) && t >= num(m.release, m.startup)) this._throwRelease(f, m);
    if (kind === 'pummel' && t === m.startup) this._pummelHit(f, m);
    // jab combo
    if (m.slot === 'jab' && f.moves.jab2 && t >= m.hitEnd && f.buf.atk > 0) { f.buf.atk = 0; this._startMove(f, 'jab2', {}); return; }
    if (f.move !== m) return;
    if (kind === 'recover' && f.recoverEnd && t > f.recoverEnd) { f.mvy = Math.min(f.mvy, 0.3); this._endMove(f); return; }
    if (t >= m.total) this._finishMove(f, m);
  }
  _recoverMotion(f, m, t) {
    if (m.sp && SP.recover(this, f, m, t)) return;     // SP: tele / diag / glide
    const a = f.attrs, inp = f.inp;
    const rise = num(m.rise, 2.2);
    f.recoverEnd = m.hitEnd;
    if (t < m.startup) { f.gravMul = 0; f.mvy = 0; f.mvx *= 0.85; return; }
    if (t <= f.recoverEnd) {
      f.gravMul = 0; f.mvy = rise;
      const tx = Math.abs(inp.x) > K.walkDeadzone ? inp.x * a.airMax * 1.5 : 0;
      f.mvx = approach(f.mvx, tx, 0.22);
      if (f.fastFall) f.fastFall = false;
    }
  }
  _onActivate(f, m) {
    sfxCall('whoosh', { vol: 0.5 });
    switch (m.kind) {
      case 'projectile': this._spawnProjectile(f, m); break;
      case 'recover':
        f.upUsed = true; f.fastFall = false; f.kx = 0; f.ky = 0;
        if (f.grounded) { f.grounded = false; f.surf = null; f.onPlat = false; f.y += 0.05; }
        break;
      default:
    }
  }

  // ---- projectiles ----
  _spawnProjectile(f, m) {
    if (m.sp && SP.spawn(this, f, m)) return;          // SP: multi / boomerang / mine / charge
    const pj = m.proj || {};
    const sc = f.height / REF_H;
    const hm = Object.assign({}, m, { kind: 'projectile', boxes: [], dmg: num(pj.dmg, m.dmg), angle: num(pj.angle, m.angle), bkb: num(pj.bkb, m.bkb), kbg: num(pj.kbg, m.kbg), setKb: pj.setKb != null ? pj.setKb : m.setKb });
    const p = {
      owner: f, move: hm, slot: m.slot, x: f.x + f.face * num(pj.dx, 6) * sc, y: f.y + num(pj.y, 5) * sc, vx: f.face * num(pj.speed, 2.2), vy: num(pj.vy, 0),
      r: num(pj.r, 2.6) * sc, life: num(pj.life, 90), grav: num(pj.gravity, 0), bounces: num(pj.bounces, 0), face: f.face, hitSet: new Set(), rot: 0, dead: false, reflected: false,
    };
    this.projectiles.push(p);
    this.emit('proj', { x: p.x, y: p.y, vx: p.vx, owner: f.slot });
    sfxCall('throw', { vol: 0.6 });
  }
  _stepProjectiles() {
    if (!this.projectiles.length) return;
    const st = this.stage;
    for (const p of this.projectiles) {
      if (p.sp) SP.projStep(this, p);
      p.x += p.vx; p.y += p.vy; p.vy -= p.grav; p.life--; p.rot += 0.35;
      if (p.life <= 0) { p.dead = true; continue; }
      if (P.blastZone(st, p.x, p.y)) { p.dead = true; continue; }
      // solids: inside a block = hit the wall/top (bounce off tops if it still has bounces)
      for (const s of st.solids) {
        if (p.x + p.r > s.x0 && p.x - p.r < s.x1 && p.y - p.r < s.top && p.y + p.r > s.bottom) {
          if (p.bounces > 0 && p.vy < 0 && p.y - p.vy - p.r >= s.top - 0.5) { p.y = s.top + p.r; p.vy = Math.abs(p.vy) * 0.9 + 0.2; p.bounces--; }
          else p.dead = true;
          break;
        }
      }
      if (p.dead) continue;
      if (p.bounces > 0 && p.vy < 0) {
        for (const pl of st.plats) {
          const r = platRect(pl, this.t);
          if (p.x > r.x0 && p.x < r.x1 && p.y - p.r <= r.y && p.y - p.r - p.vy >= r.y - 0.5) { p.y = r.y + p.r; p.vy = Math.abs(p.vy) * 0.9 + 0.2; p.bounces--; break; }
        }
      }
      for (const v of this.fighters) {
        if (p.dead) break;
        if (v === p.owner || v.dead || v.out || !this._hostile(p.owner, v) || v.invincible || v.heldBy || p.hitSet.has(v.idx) || (p.sp && SP.projSkip(this, p, v))) continue;
        const hr = P.hurtRect(v);
        let hit = P.circleVsRect(p.x, p.y, p.r, hr.x0, hr.y0, hr.x1, hr.y1);
        const shielding = v.state === 'shield' || v.state === 'shieldstun';
        if (!hit && shielding) { const sc = this._shieldCircle(v); hit = (p.x - sc.x) * (p.x - sc.x) + (p.y - sc.y) * (p.y - sc.y) <= (sc.r + p.r) * (sc.r + p.r); }
        if (!hit) continue;
        const ok = this._applyHit(p.owner, v, p.move, { cx: p.x, cy: p.y, proj: p, face: p.vx >= 0 ? 1 : -1, ox: p.x, noAttLag: true, mult: 1, box: null });
        if (ok) { p.hitSet.add(v.idx); if (p.keep) p.keep = false; else p.dead = true; }
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  // =================================================================================================================================
  // 6. shield, power shield, shield break, roll, spot dodge
  // =================================================================================================================================
  _shieldCircle(f) {
    const hp01 = clamp(f.shieldHP / f.attrs.shieldMax, 0, 1);
    let r = P.shieldRadius(hp01, f.attrs);
    if (!(r > 0)) r = f.height * (0.45 + 0.35 * hp01);
    return { x: f.x, y: f.y + f.height * 0.5, r };
  }
  _startShield(f) {
    f.shieldStun = 0; f.fastFall = false;
    this._set(f, 'shield');
    sfxCall('shield', { vol: 0.35 });
  }
  _hShield(f) {
    const a = f.attrs, inp = f.inp, b = f.buf;
    f.crouch = 0;
    this._friction(f, 1.5);
    if (!f.grounded) { this._set(f, 'fall'); return; }
    f.shieldHP -= K.shieldDecay;
    if (f.shieldHP <= 0) { this._shieldBreak(f); return; }
    if (f.state === 'shieldstun') {
      if (--f.shieldStun <= 0) { f.state = 'shield'; f.stateT = 0; }
      return;
    }
    if (!inp.shield && f.stateT >= 2) { f.landT = K.shieldRelease; f.landAct = K.shieldReleaseActAt; this._set(f, 'land'); return; }
    if (b.jump > 0) { b.jump = 0; this._startJumpsquat(f); return; }
    if (b.atk > 0 || b.grab > 0) { b.atk = 0; b.grab = 0; this._startMove(f, 'grab', {}); return; }
    if (f.fxT <= 2 && Math.abs(inp.x) >= K.dashThresh && sgn(inp.x) === f.fxDir) { this._startRoll(f, f.fxDir); return; }
    if (f.fyT <= 2 && f.fyDir < 0 && inp.y <= -0.7) { this._startSpotDodge(f); return; }
  }
  _startRoll(f, dir) {
    f.rollDir = dir; f.face = dir; f.fxT = 99; f.fyT = 99;
    this._set(f, 'roll');
    this.emit('dodge', { x: f.x, y: f.y, slot: f.slot, kind: 'roll', dir });
    sfxCall('whoosh', { vol: 0.4 });
  }
  _startSpotDodge(f) {
    f.fxT = 99; f.fyT = 99;
    this._set(f, 'spotdodge');
    this.emit('dodge', { x: f.x, y: f.y, slot: f.slot, kind: 'spot', dir: 0 });
    sfxCall('whoosh', { vol: 0.3 });
  }
  _hDodge(f) {
    const a = f.attrs, t = f.stateT;
    f.crouch = 0;
    if (f.state === 'roll') {
      const N = a.rollFrames, s0 = K.rollIntang[0], s1 = K.rollIntang[1];
      if (t >= s0 && t <= s1) f.mvx = f.rollDir * a.rollSpeed * 2.0 * (1 - 0.3 * (t - s0) / Math.max(1, s1 - s0));
      else f.mvx = approach(f.mvx, 0, a.traction * 4);
      if (t > N) this._set(f, 'idle');
    } else {
      f.mvx = approach(f.mvx, 0, a.traction * 3);
      if (t > a.spotFrames) this._set(f, 'idle');
    }
  }
  _shieldBreak(f) {
    f.shieldHP = 0; this._cancelMove(f);
    f.mvx = 0; f.kx = 0; f.ky = 0; f.mvy = 3.2; f.grounded = false; f.surf = null; f.onPlat = false; f.fastFall = false;
    f.dizzyT = 360; f.shieldStun = 0;
    this._setHit(f, 'dizzy');
    this.emit('shieldbreak', { x: f.x, y: f.y, slot: f.slot });
    sfxCall('ko', { vol: 0.5 });
  }
  _hDizzy(f) {
    const pr = f.pr;
    f.crouch = 0;
    f.dizzyT--;
    if (pr.atk || pr.spc || pr.jump || pr.shield || pr.grab || f.fxT === 0 || f.fyT === 0) f.dizzyT -= 5;
    if (f.grounded) this._friction(f, 2);
    if (f.dizzyT <= 0) { f.shieldHP = f.attrs.shieldMax * 0.5; f.shieldLock = 0; this._set(f, f.grounded ? 'idle' : 'fall'); }
  }

  // =================================================================================================================================
  // 7. ledges
  // =================================================================================================================================
  _lockedLedges(f) {
    const out = [];
    if (f.ledgeLockT > 0 && f.ledgeLockId) out.push(f.ledgeLockId);
    for (const o of this.fighters) if (o !== f && o.ledge && (o.state === 'ledge' || o.state === 'ledgeclimb')) out.push(o.ledge.id);
    return out;
  }
  _ledgeCheck(f) {
    if (f.grounded || f.hitlag > 0 || f.ledge) return;
    if (f.ledgeCount >= K.ledgeMaxGrabs) return;      // ledge-stall cap: no regrab until the stage is touched / a hit / a death resets ledgeCount
    if (f.noLedgeT > 0) { f.noLedgeT--; return; }
    const s = f.state;
    const ok = s === 'fall' || (s === 'jump' && f.mvy + f.ky <= 0) || s === 'helpless' ||
      (s === 'special' && f.move && f.move.kind === 'recover' && f.moveT > f.move.startup);
    if (!ok) return;
    if (f.inp.y <= -K.crouchThresh) return;
    const led = P.findLedge(this.stage, this.t, f, { lockedLedgeIds: this._lockedLedges(f) });
    if (led) this._grabLedge(f, led);
  }
  _grabLedge(f, led) {
    const a = f.attrs;
    if (f.move) { f.move = null; f.moveSlot = null; f.chargeHeld = false; }
    f.ledge = led; f.grounded = false; f.surf = null; f.onPlat = false; f.helpless = false; f.fastFall = false;
    f.mvx = 0; f.mvy = 0; f.kx = 0; f.ky = 0;
    f.face = led.side === 'L' ? 1 : -1;
    f.ledgeCount++;
    const fresh = f.ledgeCount <= K.ledgeFreshGrabs;
    if (fresh) { f.airDodgeUsed = false; f.jumpsLeft = a.airJumps; f.upUsed = false; }      // a stalled grab (4th, 5th) refreshes nothing
    const intang = fresh ? P.ledgeIntangibleFrames(f.ledgeCount - 1) : 0;
    f.ledgeInv = fresh ? P.LEDGE.catchFrames + intang : 0;
    f.invuln = Math.max(f.invuln, f.ledgeInv);
    f.ledgeFrom = { x: f.x, y: f.y };
    f.hang = P.hangPos(led, f);
    f.buf.jump = 0; f.buf.atk = 0; f.buf.shield = 0; f.buf.spc = 0; f.buf.grab = 0;
    this._set(f, 'ledge');
    this.emit('ledge', { x: led.x, y: led.y, slot: f.slot, count: f.ledgeCount, inv: f.ledgeInv });
    sfxCall('catch', { vol: 0.35 });
  }
  _hLedge(f) {
    const a = f.attrs, inp = f.inp, b = f.buf, led = f.ledge;
    f.crouch = 0; f.mvx = 0; f.mvy = 0; f.gravMul = 0;
    if (!led) { this._set(f, 'fall'); return; }
    const C = P.LEDGE.catchFrames, t = f.stateT;
    f.ledgeT = t;
    const h = f.hang;
    if (t <= C) { const k = t / C; f.x = f.ledgeFrom.x + (h.x - f.ledgeFrom.x) * k; f.y = f.ledgeFrom.y + (h.y - f.ledgeFrom.y) * k; return; }
    f.x = h.x; f.y = h.y;
    if (t > (f.pct < 100 ? K.hangLow : K.hangHigh)) { this._dropLedge(f, 0); return; }
    const toward = led.side === 'L' ? 1 : -1;
    if (b.jump > 0) { b.jump = 0; this._ledgeJump(f, toward); return; }
    if (b.atk > 0) { b.atk = 0; this._startClimb(f, 'attack', toward); return; }
    if (b.shield > 0 || (Math.abs(inp.x) >= 0.7 && sgn(inp.x) === toward)) { b.shield = 0; this._startClimb(f, 'roll', toward); return; }
    if (inp.y >= 0.6) { this._startClimb(f, 'getup', toward); return; }
    if (inp.y <= -K.crouchThresh || (Math.abs(inp.x) >= 0.7 && sgn(inp.x) === -toward)) { this._dropLedge(f, toward); return; }
    void a;
  }
  _dropLedge(f, toward) {
    const led = f.ledge;
    if (led) { f.ledgeLockId = led.id; f.ledgeLockT = P.LEDGE.regrabLock; }
    f.ledge = null; f.grounded = false; f.mvx = -toward * 0.25; f.mvy = 0; f.fxT = 99;
    this._set(f, 'fall');
  }
  _ledgeJump(f, toward) {
    const a = f.attrs, led = f.ledge;
    if (led) { f.ledgeLockId = led.id; f.ledgeLockT = P.LEDGE.regrabLock; }
    f.ledge = null; f.grounded = false;
    f.mvy = a.fullHopV * 0.9; f.mvx = toward * 0.6 + f.inp.x * 0.3; f.jumpedAir = false;
    this.emit('jump', { x: f.x, y: f.y, slot: f.slot, air: false, ledge: true });
    sfxCall('jump', { vol: 0.4 });
    this._set(f, 'jump');
  }
  _startClimb(f, kind, toward) {
    const led = f.ledge, h = f.hang;
    const N = kind === 'getup' ? K.ledgeGetupLen : kind === 'roll' ? K.ledgeRollLen : K.ledgeAttackLen;
    const gp = P.ledgeGetupPos(led, f);
    const to = { x: gp.x + (kind === 'roll' ? toward * 18 : 0), y: gp.y };
    f.climb = { kind, t: 0, N, from: { x: h.x, y: h.y }, to, toward };
    f.invuln = Math.max(f.invuln, kind === 'roll' ? 30 : 20);
    f.fxT = 99;
    this._set(f, 'ledgeclimb');
  }
  _hLedgeClimb(f) {
    const c = f.climb;
    f.crouch = 0; f.mvx = 0; f.mvy = 0;
    if (!c) { this._set(f, 'fall'); return; }
    c.t++;
    const e = c.t / c.N;
    const ky = clamp(e * 2, 0, 1), kx = clamp(e * 2 - 0.5, 0, 1);
    f.x = c.from.x + (c.to.x - c.from.x) * kx;
    f.y = c.from.y + (c.to.y - c.from.y) * ky;
    if (c.t < c.N) return;
    // arrive on the stage
    const s = P.surfaceAt(this.stage, this.t, c.to.x, c.to.y, { tol: 1.5 });
    f.climb = null; f.ledge = null; f.ledgeCount = 0;
    if (!s) { f.grounded = false; this._set(f, 'fall'); return; }
    f.x = c.to.x; f.y = s.y; f.grounded = true; f.surf = s; f.onPlat = s.kind === 'plat';
    f.face = c.toward;
    if (c.kind === 'attack') { this._startMove(f, 'ledgeAttack', {}); f.invuln = Math.max(f.invuln, 8); }
    else this._set(f, 'idle');
  }

  // =================================================================================================================================
  // 8. hit detection, shield hits, damage/knockback, hitlag + SDI + DI, launch
  // =================================================================================================================================
  _setHit(f, s) { f.state = s; f.stateT = 0; }   // state change that does not request a same-tick re-dispatch
  _hittable(v, att) { return !v.dead && !v.out && !v.invincible && v.state !== 'rebirth' && v.state !== 'dead' && (!v.heldBy || (att != null && att !== v.heldBy)); }   // a grabbed fighter can be hit by a third party (half damage, see _applyHit)

  _doHits(f) {
    if (f.hitlag > 0 || f.dead || f.out) return;
    const m = f.move;
    if (!m) return;
    const s = f.state;
    if (s !== 'attack' && s !== 'aerial' && s !== 'special' && s !== 'grab') return;
    const t = f.moveT;
    if (t < m.startup || t > m.hitEnd || f.chargeHeld) return;
    const kind = m.kind;
    if (kind === 'grab') { this._grabCheck(f, m); return; }
    if (kind === 'throw' || kind === 'pummel' || kind === 'taunt' || kind === 'projectile' || m.noHit) return;
    const boxes = m.boxes;
    if (!boxes || !boxes.length) return;
    const sc = f.height / REF_H, dt = t - m.startup, face = f.face, dr = m.drift;
    const wb = this._wb || (this._wb = []);
    wb.length = 0;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if ((b.t0 != null && t < b.t0) || (b.t1 != null && t > b.t1)) continue;
      const bx = (b.x + (dr ? dr.vx * dt : 0)) * sc, by = (b.y + (dr ? dr.vy * dt : 0)) * sc, br = b.r * sc;
      wb.push({ x: f.x + face * bx, y: f.y + by, r: br, b });
      if (m.hitsBehind) wb.push({ x: f.x - face * bx, y: f.y + by, r: br, b });
    }
    f.hitBoxes = wb.slice();     // debug draw
    for (const v of this.fighters) {
      if (v === f || !this._hostile(f, v) || !this._hittable(v, f)) continue;
      const last = f.hitSet.get(v.idx);
      if (last !== undefined && (!m.rehit || t - last < m.rehit)) continue;
      const hr = P.hurtRect(v);
      const sh = v.state === 'shield' || v.state === 'shieldstun' ? this._shieldCircle(v) : null;
      let best = null, bs = -1;
      for (let i = 0; i < wb.length; i++) {
        const w = wb[i];
        let hit = P.circleVsRect(w.x, w.y, w.r, hr.x0, hr.y0, hr.x1, hr.y1);
        if (!hit && sh) { const dx = w.x - sh.x, dy = w.y - sh.y, rr = sh.r + w.r; hit = dx * dx + dy * dy <= rr * rr; }
        if (hit) { const sc2 = (w.b.sweet ? 100 : 0) + num(w.b.dmgMul, 1); if (sc2 > bs) { bs = sc2; best = w; } }
      }
      if (!best) continue;
      const chmax = m.charge && typeof m.charge === 'object' ? num(m.charge.max, 1.4) : 1.4;
      const mult = kind === 'smash' ? 1 + (chmax - 1) * (f.charge / 60) : 1;
      const cx = clamp(best.x, hr.x0, hr.x1), cy = clamp(best.y, hr.y0, hr.y1);
      if (this._applyHit(f, v, m, { box: best.b, mult, cx, cy })) f.hitSet.set(v.idx, t);
    }
  }

  // returns true if the hit connected or was blocked
  _applyHit(att, vic, m, o) {
    if (SP.onHit(this, att, vic, m, o)) return true;      // SP: counter stance / armor
    const box = o.box || null;
    const dmg0 = num(m.dmg, 1) * (box ? num(box.dmgMul, 1) : 1) * (o.mult || 1) * (m.fromData ? clamp(num(att.attrs.powerMul, 1), 0.85, 1.2) : 1) * SP.dmgMul(att, vic);   // SP: buff. archetype moves are already power-scaled in moves.js
    const shielding = vic.state === 'shield' || vic.state === 'shieldstun';
    if (shielding && !o.throw) return this._shieldHit(att, vic, m, dmg0, o);
    // stale-move negation (Melee): the attacker's last 9 connected moves; each earlier use of the same move takes 0.09 (newest) .. 0.01 (oldest) off the damage. Projectiles are not staled.
    let dmg = dmg0;
    if (!o.proj && m.slot && m.kind !== 'pummel') {
      let red = 0; const q = att.stale;
      for (let i = 0; i < q.length; i++) if (q[i] === m.slot) red += K.staleW[i];
      dmg *= 1 - red;
      if (att.staleSeq !== att.moveSeq) { att.staleSeq = att.moveSeq; q.unshift(m.slot); if (q.length > K.staleQ) q.length = K.staleQ; }
    }
    // a grabbed fighter hit by a third party takes half damage; the grab breaks only if that deals 6% or more (Melee)
    if (vic.heldBy && vic.heldBy !== att) {
      dmg *= 0.5;
      if (dmg < 6) {
        vic.pct = Math.min(999, vic.pct + dmg); att.damageDealt += dmg;
        const gl = Math.min(K.hitlagCap, P.hitlagFrames(dmg, {})); att.hitlag = Math.max(att.hitlag, gl); vic.hitlag = Math.max(vic.hitlag, gl); vic.flashT = Math.max(gl, 3);
        this.emit('hit', { x: o.cx, y: o.cy, att: att.slot, vic: vic.slot, attIdx: att.idx, vicIdx: vic.idx, dmg, kb: 0, angle: 0, dirX: 0, dirY: 1, heavy: false, slot: m.slot, projectile: !!o.proj, cc: false });
        sfxCall('hitLight', { vol: 0.6 });
        return true;
      }
    }
    const bkb = num(m.bkb, 0) * (box ? num(box.bkbMul, 1) : 1), kbg = num(m.kbg, 100) * (box ? num(box.kbgMul, 1) : 1);
    vic.pct = Math.min(999, vic.pct + dmg);
    att.damageDealt += dmg;
    const cc = vic.grounded && vic.state === 'crouch' && !o.throw;
    let kb = P.knockback({ percentAfter: vic.pct, damage: dmg, weight: o.throw ? K.throwWeight : vic.attrs.weight, bkb, kbg, setKnockback: num(m.setKb, 0) });
    if (cc) kb *= 0.67;
    if (vic.chargeHeld) kb *= 1.2;          // Melee: interrupting a charging smash = 1.2x knockback
    const ang = P.launchAngle({ angle: box && typeof box.angle === 'number' ? box.angle : num(m.angle, 361), kb, grounded: vic.grounded });
    const rad = ang * Math.PI / 180;
    let af = o.face != null ? o.face : att.face;
    if (m.away && !o.throw) { const side = sgn(vic.x - (o.ox != null ? o.ox : att.x)) || att.face; af = (dcos(rad) >= 0 ? 1 : -1) * side; }
    else if (!o.throw && dcos(rad) > 0.05) { const ref = o.ox != null ? o.ox : att.x; const side = sgn(vic.x - ref); if (side !== 0 && side !== af) af = -af; }
    const vec = P.launchVector({ speed: P.launchSpeed(kb), angleDeg: ang, attackerFace: af, reverse: false });
    let air = !vic.grounded || (vec.vy > 0.01 && kb >= K.groundLaunchKB);
    if (cc && kb < 100) air = false;
    const stun = Math.max(1, P.hitstunFrames(kb));
    // hitlag (throws and projectiles do not freeze the attacker; throws freeze nobody)
    const lag = Math.min(K.hitlagCap, P.hitlagFrames(dmg, { electric: !!m.electric }));
    const vlag = o.noLag ? 0 : (cc ? Math.min(K.hitlagCap, P.hitlagFrames(dmg, { electric: !!m.electric, crouchCancel: true })) : lag);
    if (!o.noLag && !o.noAttLag) att.hitlag = Math.max(att.hitlag, m.electric ? Math.min(K.hitlagCap, P.hitlagFrames(dmg, {})) : lag);     // Melee: the electric 1.5x is the victim's only
    const prevHit = vic.lastHitBy === att && this.t - vic.lastHitT < 50;
    // Melee: a second hit 10+ ticks after the first, while the target is still flying in knockback, keeps the old launch velocity (added to the new one at launch)
    const stack = !vic.grounded && (vic.state === 'hitstun' || vic.state === 'tumble') && this.t - vic.lastHitT >= 10 && (vic.kx !== 0 || vic.ky !== 0);
    const sx = stack ? vic.kx : 0, sy = stack ? vic.ky : 0;
    this._interrupt(vic);
    vic.fastFall = false; vic.upUsed = false; vic.helpless = false; vic.ledgeCount = 0; vic.shieldStun = 0; vic.crouch = 0; vic.bounced = false;
    vic.mvx = 0; vic.mvy = 0; vic.kx = 0; vic.ky = 0; vic.techBuf = 0;
    vic.pend = { vx: vec.vx, vy: vec.vy, kb, air, angle: ang, sx, sy };
    vic.stun = stun; vic.launchKB = kb; vic.hitlag = vlag; vic.flashT = Math.max(vlag, 3);
    vic.comboHits = prevHit ? vic.comboHits + 1 : 1;
    vic.lastHitBy = att; vic.lastHitT = this.t;
    const toA = (o.ox != null ? o.ox : att.x) - vic.x;
    if (Math.abs(toA) > 0.01) vic.face = sgn(toA);
    this._setHit(vic, air && kb >= K.flinchTumbleKB ? 'tumble' : 'hitstun');
    if (vic.hitlag <= 0) this._launch(vic);
    const sp = dhypot(vec.vx, vec.vy) || 1;
    const heavy = kb >= 70;
    this.emit('hit', { x: o.cx, y: o.cy, att: att.slot, vic: vic.slot, attIdx: att.idx, vicIdx: vic.idx, dmg, kb, angle: ang, dirX: vec.vx / sp, dirY: vec.vy / sp, heavy, slot: m.slot, projectile: !!o.proj, cc });
    sfxCall(heavy ? 'hitHeavy' : 'hitLight', heavy ? undefined : { vol: 0.6 });
    return true;
  }
  // clear anything the victim was doing (hit out of moves, grabs, ledge...)
  _interrupt(v) {
    if (v.held) this._releaseHold(v, false, true);
    if (v.heldBy) {
      const h = v.heldBy; h.held = null; v.heldBy = null;
      if (h.state === 'hold' || h.state === 'pummel' || h.state === 'throw') { h.move = null; h.moveSlot = null; this._setHit(h, 'idle'); }
    }
    v.move = null; v.moveSlot = null; v.moveT = 0; v.chargeHeld = false; v.charge = 0; v.moveActive = false;
    if (v.ledge) { v.ledgeLockId = v.ledge.id; v.ledgeLockT = P.LEDGE.regrabLock; v.ledge = null; }
    v.climb = null; v.getupKind = null; v.techKind = null;
  }
  _shieldHit(att, vic, m, dmg, o) {
    const power = vic.shieldT <= K.powerShieldWindow;
    const lag = Math.min(K.hitlagCap, P.hitlagFrames(dmg, { electric: !!m.electric }));
    if (!o.noAttLag) att.hitlag = Math.max(att.hitlag, m.electric ? Math.min(K.hitlagCap, P.hitlagFrames(dmg, {})) : lag);
    vic.hitlag = Math.max(vic.hitlag, lag);
    this.emit('block', { x: o.cx, y: o.cy, vic: vic.slot, att: att.slot, dmg, power });
    sfxCall('shield', { vol: 0.6 });
    const pdir = sgn(vic.x - (o.ox != null ? o.ox : att.x)) || -att.face;
    if (power) {
      if (o.proj) {
        const p = o.proj; p.owner = vic; p.vx = -p.vx; p.vy = p.vy; p.face = -p.face; p.hitSet.clear(); p.hitSet.add(vic.idx); p.life += 40; p.reflected = true; p.keep = true;
        p.move = Object.assign({}, p.move, { dmg: p.move.dmg * 0.5 });      // Melee: reflected projectiles do half damage
      }
      vic.mvx = pdir * P.shieldPushback(dmg, true);
      vic.shieldT = 99;
      return true;
    }
    vic.shieldHP -= P.shieldDamage(dmg);
    vic.shieldStun = Math.max(1, P.shieldStunFrames(dmg));
    vic.mvx = pdir * P.shieldPushback(dmg);
    if (!o.proj && att.grounded) att.mvx = -pdir * (Math.floor(dmg) * 0.07 + 0.02);     // Melee: the attacker is pushed back too (damage*0.07+0.02)
    if (vic.state === 'shield') { vic.state = 'shieldstun'; vic.stateT = 0; }
    if (vic.shieldHP <= 0) this._shieldBreak(vic);
    return true;
  }

  _hitlagTick(f) {
    f.hitlag--;
    if (f.pr.shield && f.pend && f.techLock <= 0 && f.techBuf <= 0) f.techBuf = K.techWindow;     // a tech pressed during hitlag counts
    if (f.pend) {
      const inp = f.inp;
      let did = false;
      if (f.fxT === 0 || f.fyT === 0) {
        const sd = P.sdiOffset(inp.x, inp.y, true);
        if (sd && (sd.dx || sd.dy)) { this._shift(f, sd.dx, sd.dy); did = true; }
      } else if (f.cBuf === BUF) {              // C-stick SDI: a fresh C-stick flick during hitlag is an SDI in that direction
        const sd = P.sdiOffset(inp.cx, inp.cy, true);
        if (sd && (sd.dx || sd.dy)) { this._shift(f, sd.dx, sd.dy); did = true; }
      }
      if (f.hitlag <= 0) {
        if (!did) { const as = P.asdiOffset(inp.x, inp.y); if (as.dx || as.dy) this._shift(f, as.dx, as.dy); }   // ASDI on the last hitlag tick
        this._launch(f);
      }
    }
  }
  _shift(f, dx, dy) {
    if (f.grounded) dy = 0;
    const tryAt = (nx, ny) => {
      const x0 = nx - f.halfW, x1 = nx + f.halfW, y0 = ny, y1 = ny + f.height;
      for (const s of this.stage.solids) if (x1 > s.x0 && x0 < s.x1 && y1 > s.bottom + 0.01 && y0 < s.top - 0.01) return false;
      return true;
    };
    if (tryAt(f.x + dx, f.y + dy)) { f.x += dx; f.y += dy; }
    else if (dx && tryAt(f.x + dx, f.y)) f.x += dx;
    else if (dy && tryAt(f.x, f.y + dy)) f.y += dy;
  }
  _launch(f) {
    const p = f.pend; f.pend = null;
    if (!p) return;
    if (!p.air) { f.mvx = p.vx; f.kx = 0; f.ky = 0; return; }
    const v = P.applyDI({ vx: p.vx, vy: p.vy }, f.inp.x, f.inp.y);
    f.kx = v.vx + (p.sx || 0); f.ky = v.vy + (p.sy || 0); f.mvx = 0; f.mvy = 0;
    if (f.grounded) { f.grounded = false; f.surf = null; f.onPlat = false; f.y += 0.02; }
  }

  // =================================================================================================================================
  // 9. hitstun, tech, knockdown, getup
  // =================================================================================================================================
  _hHitstun(f) {
    const a = f.attrs;
    f.crouch = 0;
    if (f.state === 'tumble' && !f.grounded && f.stun > 0 && !f.pend) {          // Melee: a tumbling fighter can fast fall, jump out and tap horizontally out of the tumble
      const ti = f.inp;
      if (!f.fastFall && f.mvy + f.ky <= 0.05 && ((f.fyT <= 3 && f.fyDir < 0 && ti.y <= -K.crouchThresh) || ti.y <= -0.8)) f.fastFall = true;
      if (f.buf.jump > 0 && f.jumpsLeft > 0) { f.buf.jump = 0; f.buf.shield = 0; f.stun = 0; this._doubleJump(f); return; }       // no air dodge out of a tumble (Melee): the buffered shield press dies with it
      if (f.fxT === 0 && Math.abs(ti.x) >= K.dashThresh && f.techBuf <= 0 && !f.pr.shield) { f.stun = 0; f.buf.shield = 0; this._set(f, f.mvy + f.ky > 0 ? 'jump' : 'fall'); return; }
    }
    f.stun--;
    if (f.pr.shield && f.techLock <= 0 && f.techBuf <= 0) f.techBuf = K.techWindow;
    else if (f.techBuf > 0) { f.techBuf--; if (f.techBuf === 0) f.techLock = K.techLockout; }
    if (f.grounded) f.mvx = approach(f.mvx, 0, a.traction * 2);
    if (f.stun <= 0) {
      f.stun = 0;
      if (f.grounded) this._set(f, 'idle');
      else this._set(f, f.mvy + f.ky > 0 ? 'jump' : 'fall');
    }
  }
  _landHitstun(f, pvx, pvy, ptot) {
    f.mvx += f.kx; f.kx = 0; f.ky = 0; f.mvy = 0;
    this.emit('land', { x: f.x, y: f.y, slot: f.slot, hard: true, hit: true });
    if (f.techBuf > 0 && f.techLock <= 0) { this._startTech(f, 'floor', Math.abs(f.inp.x) > 0.4 ? sgn(f.inp.x) : 0); return; }
    const kb = f.launchKB;
    if (!f.bounced && f.stun > 0 && kb < K.knockdownKB && P.launchSpeed(kb) > 0.5) {      // Melee: a landing with launch speed > 0.5 is a 4-frame landing, not the rest of the hitstun
      f.stun = 0; f.landT = 4; f.landAct = 0; f.mvx *= 0.6;
      this._set(f, 'land');
      return;
    }
    if ((kb >= K.knockdownKB && f.stun > 0) || f.bounced) {
      if (!f.bounced && pvy <= -1.6) {
        // floor bounce for hard downward launches (a spike): hop once (stays in hitstun until it lands again), then lie
        f.bounced = true; f.grounded = false; f.surf = null; f.onPlat = false; f.y += 0.02; f.mvy = -Math.min(pvy, ptot == null ? pvy : ptot) * K.hitFloorBounce; f.mvx *= 0.7;
        {   // stays in hitstun for the whole 80% hop (up, then down at most terminal speed), then lies
          const g = f.attrs.gravity, T = f.attrs.terminal, tu = f.mvy / g, H = f.mvy * f.mvy / (2 * g), dT = T * T / (2 * g);
          const tf = H <= dT ? Math.sqrt(2 * H / g) : T / g + (H - dT) / T;
          f.stun = Math.max(f.stun, 34, Math.min(240, Math.ceil(tu + tf) + 4));
        }
        this.emit('bounce', { x: f.x, y: f.y, floor: true }); sfxCall('hitHeavy', { vol: 0.5 });
        return;
      }
      f.mvx *= 0.5; f.knockT = 0; f.stun = 0;
      this._setHit(f, 'knockdown');
      sfxCall('land', { vol: 0.6 });
      return;
    }
    f.mvx *= 0.6;
  }
  _startTech(f, where, dir) {
    f.techBuf = 0; f.techLock = 0; f.stun = 0; f.pend = null;
    f.techKind = where === 'floor' ? (dir === 0 ? 'neutral' : dir < 0 ? 'left' : 'right') : where;
    f.techDir = dir;
    f.invuln = Math.max(f.invuln, K.techInvuln);
    f.kx = 0; f.ky = 0; f.mvx = 0; f.mvy = 0;
    this._set(f, 'tech');
    this.emit('tech', { x: f.x, y: f.y, slot: f.slot, kind: f.techKind });
    sfxCall('land', { vol: 0.5 });
  }
  _hTech(f) {
    const a = f.attrs, t = f.stateT;
    f.crouch = 0;
    if (f.techKind === 'wall' || f.techKind === 'ceil') {
      f.gravMul = 0; f.mvx = 0; f.mvy = 0;
      if (t >= 14) { if (f.techKind === 'wall') f.mvx = -(f.techDir || 1) * 0.9; this._set(f, 'fall'); }
      return;
    }
    if (!f.grounded) { this._set(f, 'fall'); return; }
    if (f.techDir && t >= 3 && t <= 16) f.mvx = f.techDir * 1.5; else this._friction(f, 3);
    if (t >= K.techLen) this._set(f, 'idle');
    void a;
  }
  _hKnockdown(f) {
    const inp = f.inp, b = f.buf, t = f.stateT;
    f.crouch = 0;
    this._friction(f, 3);
    if (!f.grounded) { this._set(f, 'fall'); return; }
    if (t < K.knockdownLie) return;
    if (b.atk > 0) { b.atk = 0; this._startGetup(f, 'attack', 0); return; }
    if (Math.abs(inp.x) >= 0.6) { this._startGetup(f, 'roll', sgn(inp.x)); return; }
    if (inp.y >= 0.5 || b.jump > 0 || b.shield > 0) { b.jump = 0; b.shield = 0; this._startGetup(f, 'stand', 0); return; }
    if (t >= K.knockdownAuto) this._startGetup(f, 'stand', 0);
  }
  _startGetup(f, kind, dir) {
    f.getupKind = kind; f.getupDir = dir;
    f.invuln = Math.max(f.invuln, kind === 'roll' ? 24 : kind === 'attack' ? 10 : 15);
    if (kind === 'roll') f.face = dir;
    if (kind === 'attack') { this._startMove(f, 'getupAttack', {}); return; }
    this._set(f, 'getup');
  }
  _hGetup(f) {
    const t = f.stateT;
    f.crouch = 0;
    if (f.getupKind === 'roll') {
      if (t >= 4 && t <= 22) f.mvx = f.getupDir * 1.9; else this._friction(f, 3);
      if (t > K.getupRollLen) this._set(f, 'idle');
    } else {
      this._friction(f, 3);
      if (t > K.getupStandLen) this._set(f, 'idle');
    }
  }

  // =================================================================================================================================
  // 10. grab / pummel / throw / escape
  // =================================================================================================================================
  _grabCheck(f, m) {
    if (f.held || !f.grounded) return;
    const boxes = m.boxes || [];
    const sc = f.height / REF_H, face = f.face;
    for (const v of this.fighters) {
      if (v === f || !this._hostile(f, v) || !this._hittable(v) || v.held) continue;
      const s = v.state;
      if (s === 'hitstun' || s === 'tumble' || s === 'grabbed' || s === 'ledge' || s === 'ledgeclimb' || s === 'knockdown' || s === 'dizzy' && false) continue;
      const hr = P.hurtRect(v);
      let hit = false;
      for (const b of boxes) { if (P.circleVsRect(f.x + face * b.x * sc, f.y + b.y * sc, b.r * sc, hr.x0, hr.y0, hr.x1, hr.y1)) { hit = true; break; } }
      if (!hit) continue;
      this._grabSuccess(f, v);
      return;
    }
  }
  _grabSuccess(att, v) {
    this._interrupt(v);
    v.pend = null; v.stun = 0; v.hitlag = 0; v.shieldStun = 0;
    v.heldBy = att; att.held = v;
    att.move = null; att.moveSlot = null; att.moveT = 0; att.mvx = 0;
    att.holdT = Math.floor(K.grabBase + K.grabPerPct * v.pct);
    att.pummelCool = 0; v.mashN = 0; v.mvx = v.mvy = v.kx = v.ky = 0;
    this._setHit(att, 'hold'); this._setHit(v, 'grabbed');
    this._placeHeld(att, v);
    this.emit('grab', { x: v.x, y: v.y + v.height * 0.5, slot: att.slot, vic: v.slot });
    sfxCall('catch', { vol: 0.6 });
  }
  _placeHeld(h, v) {
    v.x = h.x + h.face * (h.halfW + v.halfW * 0.9); v.y = h.y; v.grounded = h.grounded; v.surf = h.surf; v.onPlat = h.onPlat; v.face = -h.face;
    v.mvx = v.mvy = v.kx = v.ky = 0;
  }
  _hHold(f) {
    const v = f.held, inp = f.inp, b = f.buf;
    f.crouch = 0; f.mvx = 0;
    if (!v || v.heldBy !== f || v.dead || v.out) { f.held = null; this._set(f, 'idle'); return; }
    this._placeHeld(f, v);
    f.holdT--;
    if (f.pummelCool > 0) f.pummelCool--;
    if (f.holdT <= 0) { this._releaseHold(f, v.mashN > 0, false); return; }
    let slot = null;
    if (f.cBuf > 0) {
      f.cBuf = 0;
      if (Math.abs(f.cdx) > Math.abs(f.cdy)) slot = sgn(f.cdx) === f.face ? 'forwardThrow' : 'backThrow'; else slot = f.cdy > 0 ? 'upThrow' : 'downThrow';
    } else if (f.fxT === 0 && Math.abs(inp.x) >= 0.7) slot = sgn(inp.x) === f.face ? 'forwardThrow' : 'backThrow';
    else if (f.fyT === 0 && Math.abs(inp.y) >= 0.7) slot = f.fyDir > 0 ? 'upThrow' : 'downThrow';
    else if (b.grab > 0 || b.shield > 0) {
      b.grab = 0; b.shield = 0;
      const sec = this._sector(inp.x, inp.y, 0.5);
      slot = sec === 'up' ? 'upThrow' : sec === 'down' ? 'downThrow' : sec === 'side' && sgn(inp.x) !== f.face ? 'backThrow' : 'forwardThrow';
    }
    if (slot) { b.atk = 0; this._startMove(f, slot, {}); return; }
    if (b.atk > 0 && f.pummelCool <= 0) { b.atk = 0; f.pummelCool = 6; this._startMove(f, 'pummel', {}); }
  }
  _pummelHit(f, m) {
    const v = f.held; if (!v) return;
    const dmg = num(m.dmg, 2);
    v.pct = Math.min(999, v.pct + dmg); f.damageDealt += dmg;
    f.hitlag = Math.max(f.hitlag, 3); v.hitlag = Math.max(v.hitlag, 3); v.flashT = 4;
    f.lastHitBy = null;
    v.lastHitBy = f; v.lastHitT = this.t;
    this.emit('pummel', { x: v.x, y: v.y + v.height * 0.5, slot: f.slot, vic: v.slot, dmg });
    sfxCall('hitLight', { vol: 0.5 });
  }
  _throwRelease(f, m) {
    const v = f.held;
    if (!v || v.heldBy !== f) return;
    v.heldBy = null; f.held = null;
    this._applyHit(f, v, m, { throw: true, noLag: true, cx: v.x, cy: v.y + v.height * 0.5, box: null, mult: 1 });
    this.emit('throw', { x: v.x, y: v.y + v.height * 0.5, slot: f.slot, vic: v.slot, move: m.slot });
    sfxCall('throw', { vol: 0.6 });
  }
  // end a hold: escaped (victim mashed out), timed out, or quiet (caller handles the holder's state)
  _releaseHold(h, escaped, quiet) {
    const v = h.held;
    h.held = null;
    if (v) {
      v.heldBy = null;
      if (v.state === 'grabbed') {
        v.invuln = Math.max(v.invuln, 10);
        v.mvx = sgn(v.x - h.x || h.face) * 1.2;
        this._setHit(v, v.grounded ? 'idle' : 'fall');
      }
    }
    if (!quiet && (h.state === 'hold' || h.state === 'pummel' || h.state === 'throw')) {
      h.move = null; h.moveSlot = null;
      h.mvx = -h.face * 0.5; h.landT = escaped ? 18 : 14;
      this._set(h, 'land');
    }
  }
  _hGrabbed(f) {
    const h = f.heldBy;
    f.crouch = 0;
    if (!h || h.held !== f || h.dead) { f.heldBy = null; this._set(f, f.grounded ? 'idle' : 'fall'); return; }
    const pr = f.pr;
    if (pr.atk || pr.spc || pr.jump || pr.shield || pr.grab || f.fxT === 0 || f.fyT === 0 || f.cBuf === BUF) { f.mashN++; h.holdT -= K.mashReduce; }
    f.mvx = 0; f.mvy = 0;
  }

  // =================================================================================================================================
  // 12. KO / respawn / end of match
  // =================================================================================================================================
  _checkKO(f) {
    if (f.dead || f.out || f.state === 'dead' || f.state === 'rebirth') return;
    const side = P.blastZone(this.stage, f.x, f.y);
    if (side) this._ko(f, side);
  }
  _ko(f, side) {
    const att = f.lastHitBy && this.t - f.lastHitT <= K.koCredit && this._hostile(f.lastHitBy, f) ? f.lastHitBy : null;
    f.falls++; f.stocks--;
    f.stale.length = 0;     // Melee: the stale-move queue resets when the fighter is KO'd
    if (att) att.kos++; else f.selfDestructs++;
    const st = this.stage.blast;
    const bx = clamp(f.x, st.l, st.r), by = clamp(f.y, st.b, st.t);
    this.emit('ko', { x: f.x, y: f.y, bx, by, slot: f.slot, side, vx: f.vx, vy: f.vy, pct: f.pct, by_: att ? att.slot : null, killer: att ? att.slot : null, stocks: f.stocks });
    sfxCall('ko'); sfxCall('cheer', { vol: 0.5 });
    // release anyone holding / held by this fighter
    if (f.held) this._releaseHold(f, false, false);
    if (f.heldBy) { const h = f.heldBy; this._releaseHold(h, false, false); }
    this._interrupt(f);
    f.dead = true; f.invincible = false; f.pend = null; f.hitlag = 0; f.stun = 0; f.mvx = f.mvy = f.kx = f.ky = 0; f.vx = f.vy = 0;
    f.grounded = false; f.surf = null; f.fastFall = false; f.helpless = false; f.ledge = null;
    f.respawnT = K.respawnDelay;
    this._setHit(f, 'dead');
    if (f.stocks <= 0) { f.out = true; f.elimOrder = ++this.elimCount; this.emit('eliminated', { slot: f.slot }); }
    for (const p of this.projectiles) if (p.owner === f) p.dead = true;
  }
  _stepDead(f) {
    f.invincible = false;
    if (f.out || this.finishing) return;
    if (--f.respawnT > 0) return;
    const r = this.stage.respawn || { x: 0, y: 40 };
    const a = f.attrs;
    f.dead = false; f.pct = 0; f.x = r.x; f.y = r.y; f.mvx = f.mvy = f.kx = f.ky = 0; f.grounded = false; f.surf = null;
    f.shieldHP = a.shieldMax; f.jumpsLeft = a.airJumps; f.upUsed = false; f.airDodgeUsed = false; f.helpless = false; f.fastFall = false; f.ledgeCount = 0;
    f.invuln = K.respawnInvuln; f.respawnWait = K.respawnWaitMax; f.respawnPlat = { x: r.x, y: r.y };
    f.lastHitBy = null; f.comboHits = 0; f.techBuf = 0; f.stun = 0; f.hitlag = 0;
    f.face = r.x > 0 ? -1 : (r.x < 0 ? 1 : f.face);
    f.buf.atk = f.buf.spc = f.buf.jump = f.buf.grab = f.buf.shield = f.buf.taunt = 0; f.cBuf = 0;
    this._set(f, 'rebirth');
    this.emit('respawn', { x: f.x, y: f.y, slot: f.slot });
  }
  _hRebirth(f) {
    const a = f.attrs, inp = f.inp, pr = f.pr;
    f.mvx = f.mvy = 0; f.gravMul = 0; f.crouch = 0; f.grounded = false;
    const r = f.respawnPlat; if (r) { f.x = r.x; f.y = r.y; }
    f.respawnWait--;
    const act = pr.atk || pr.spc || pr.jump || pr.shield || pr.grab || Math.abs(inp.x) > 0.5 || Math.abs(inp.y) > 0.5;
    if ((f.stateT >= K.respawnActAfter && act) || f.respawnWait <= 0) {
      f.respawnPlat = null; f.jumpsLeft = a.airJumps; f.invuln = Math.max(f.invuln, K.respawnInvuln);   // 150 ticks of invincibility once it leaves the platform
      f.mvy = -0.2; f.mvx = Math.abs(inp.x) > 0.3 ? inp.x * 0.4 : 0;
      this._set(f, 'fall');
    }
  }
  _checkEnd() {
    if (this.finishing || this.state !== 'fight') return;
    const alive = this.fighters.filter((f) => !f.out);
    const teams = new Set(alive.map((f) => (f.team != null ? 't' + f.team : 'p' + f.idx)));
    if (teams.size <= 1) this._endMatch('stocks');
  }
  _endMatch(reason) {
    if (this.finishing) return;
    this.finishing = true; this.finishT = 0; this.endReason = reason;
    const key = (f) => (f.out ? f.elimOrder : 1000 + f.stocks * 100000 - f.pct);
    const sorted = this.fighters.slice().sort((a, b) => key(b) - key(a));
    const teamBest = new Map();
    let place = 0, lastKey = null, shown = 0;
    const res = [];
    for (const f of sorted) {
      shown++;
      const k = key(f);
      if (k !== lastKey) { place = shown; lastKey = k; }
      res.push({ f, placement: place });
    }
    for (const r of res) if (r.f.team != null) { const b = teamBest.get(r.f.team); if (b == null || r.placement < b) teamBest.set(r.f.team, r.placement); }
    this.results = res.map((r) => ({
      slot: r.f.slot, idx: r.f.idx, kidId: r.f.kidId, name: r.f.name, colorSet: r.f.colorSet, controller: r.f.controller, team: r.f.team,
      placement: r.f.team != null ? 1 + [...teamBest.values()].filter((v) => v < teamBest.get(r.f.team)).length : r.placement, kos: r.f.kos, falls: r.f.falls,
      damageDealt: Math.round(r.f.damageDealt * 10) / 10, stocksLeft: Math.max(0, r.f.stocks), percent: Math.round(r.f.pct * 10) / 10, selfDestructs: r.f.selfDestructs,
    }));
    const winners = this.results.filter((r) => r.placement === 1);
    this.winnerSlot = winners.length === 1 ? winners[0].slot : null;
    for (const f of this.fighters) {
      if (!f.dead && !f.out && winners.some((w) => w.slot === f.slot)) {
        this._interrupt(f); f.pend = null; f.hitlag = 0; f.stun = 0;
        if (f.grounded) { f.mvx = 0; this._setHit(f, 'celebrate'); }
      }
    }
    sfxCall('whistle'); sfxCall('winner'); sfxCall('cheer');
    this.emit('end', { reason, winner: this.winnerSlot });
  }

  // =================================================================================================================================
  // 13. published fields + logical animation hints
  // =================================================================================================================================
  _publish(f) {
    const a = f.attrs, s = f.state, t = f.stateT;
    f.shield = clamp(f.shieldHP / a.shieldMax, 0, 1);
    let intang = false;
    if (s === 'airdodge') intang = t >= K.airDodgeIntang[0] && t <= K.airDodgeIntang[1];
    else if (s === 'roll') intang = t >= K.rollIntang[0] && t <= K.rollIntang[1];
    else if (s === 'spotdodge') intang = t >= K.spotIntang[0] && t <= K.spotIntang[1];
    f.intangible = intang;
    f.invincible = intang || f.invuln > 0 || s === 'rebirth';
    f.vx = f.mvx + f.kx; f.vy = f.mvy + f.ky;
    f.helpless = s === 'helpless';
    f.crouch = s === 'crouch' ? 1 : 0;
    f.chargeHeld = !!f.chargeHeld;
    this._setAnim(f);
  }
  _setAnim(f) {
    const s = f.state, an = f.anim, a = f.attrs, t = f.stateT;
    let name = s, p = 0;
    switch (s) {
      case 'idle': case 'walk': case 'dash': case 'run': case 'skid': case 'turn': case 'crouch': case 'helpless': case 'shield': case 'shieldstun': case 'knockdown': case 'ledge': case 'dizzy': case 'grabbed': case 'rebirth': case 'celebrate': break;
      case 'jumpsquat': p = clamp(t / Math.max(1, a.jumpsquat), 0, 1); break;
      case 'jump': name = f.jumpedAir ? 'jump2' : 'jump'; break;
      case 'fall': name = f.fastFall ? 'fastfall' : 'fall'; break;
      case 'land': p = clamp(t / Math.max(1, f.landT), 0, 1); break;
      case 'airdodge': p = clamp(t / Math.max(1, a.airDodgeFrames), 0, 1); break;
      case 'roll': p = clamp(t / Math.max(1, a.rollFrames), 0, 1); break;
      case 'spotdodge': p = clamp(t / Math.max(1, a.spotFrames), 0, 1); break;
      case 'hitstun': name = 'hit'; break;
      case 'tumble': name = 'tumble'; break;
      case 'getup': p = clamp(t / (f.getupKind === 'roll' ? K.getupRollLen : K.getupStandLen), 0, 1); break;
      case 'tech': p = clamp(t / K.techLen, 0, 1); break;
      case 'ledgeclimb': name = 'ledgeclimb'; p = f.climb ? f.climb.t / f.climb.N : 1; break;
      case 'hold': name = 'hold'; break;
      case 'pummel': name = 'pummel'; p = f.move ? clamp(f.moveT / Math.max(1, f.move.total), 0, 1) : 0; break;
      case 'throw': name = 'throw'; p = f.move ? clamp(f.moveT / Math.max(1, f.move.total), 0, 1) : 0; break;
      case 'taunt': name = 'taunt'; p = f.move ? clamp(f.moveT / Math.max(1, f.move.total), 0, 1) : 0; break;
      case 'attack': case 'aerial': case 'special': case 'grab':
        name = 'move:' + (f.moveSlot || 'jab'); p = f.move ? clamp(f.moveT / Math.max(1, f.move.total), 0, 1) : 0; break;
      case 'dead': name = 'idle'; break;
      default:
    }
    an.name = name; an.t = t; an.p = p;
  }
}

export function createBattle(config) { return new Battle(config); }
export async function prepareBattle(config) { const b = new Battle(config); await b.ready; return b; }

