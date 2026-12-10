// engine/battle.js — Smash-style brawler on a 2.5D ground plane (x,y) + height z. 2..4 fighters, humans and CPUs.
// Public API (see CONTRACT.md): createBattle(config) -> Battle; battle.step(inputsArray) @60Hz; battle.draw(ctx,w,h);
// battle.state 'countdown'|'fight'|'ended'; battle.results; battle.pause()/resume(). Extra: prepareBattle(config), battle.ready, stepPolled(polled).
import { loadKid, loadImage, loadJSON, loadColors, colorsFor, getColored, getSilhouette, frameFor, frameForProgress, drawFrame, frameBox, dirFromVector, vectorFromDir, DIRS } from './sprites.js';
import { loadMoveData, buildMoveset, moveDataSync, KB_SCALE } from './moves.js';
import * as P from './physics.js';
import { Camera, FX } from './fx.js';

export const PLAYER_COLORS = ['#ff5a5a', '#5aa0ff', '#ffd84a', '#5adf7a'];
const PNAME = ['P1', 'P2', 'P3', 'P4'];
const TICK_HZ = 60;
const COUNTDOWN_TICKS = 210;        // 3 s of "3 2 1" + 0.5 s of "GO!" overlap
const GO_AT = 180;
const FINISH_TICKS = 130;
const AIR_ACTIONABLE = { jump: 1, fall: 1 };
const GROUND_ACTIONABLE = { idle: 1, run: 1 };

let aiFn = null, aiTried = false;
function ensureAI() {
  if (aiTried) return; aiTried = true;
  import('./ai.js').then((m) => { aiFn = m.cpuInput || null; }).catch(() => { console.warn('[battle] engine/ai.js not available yet: CPU players stand still'); });
}

const clamp = P.clamp;
const NEUTRAL = Object.freeze({ x: 0, y: 0, cx: 0, cy: 0, atk: false, spc: false, jump: false, shield: false, grab: false, taunt: false, start: false });
function readInput(raw) {
  const i = raw || NEUTRAL;
  let x = +i.x || 0, y = +i.y || 0;
  if (!x && !y && (i.left || i.right || i.up || i.down)) { x = (i.right ? 1 : 0) - (i.left ? 1 : 0); y = (i.down ? 1 : 0) - (i.up ? 1 : 0); }
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  return { x, y, cx: clamp(+i.cx || 0, -1, 1), cy: clamp(+i.cy || 0, -1, 1), atk: !!i.atk, spc: !!i.spc, jump: !!i.jump, shield: !!i.shield, grab: !!i.grab, taunt: !!i.taunt, start: !!i.start };
}
function sector(x, y) {
  if (Math.hypot(x, y) < 0.4) return 'n';
  const a = Math.abs((Math.atan2(x, -y) * 180) / Math.PI);
  return a <= 38 ? 'up' : a >= 142 ? 'down' : 'side';
}

function sfxCall(key, o) { try { const a = window.app && window.app.audio; if (a && a.playSfx) a.playSfx(key, o); } catch (e) { /* ignore */ } }
function voiceCall(id) { try { const a = window.app && window.app.audio; if (a && a.playVoice) a.playVoice(id); } catch (e) { /* ignore */ } }

function fallbackStage() { return { id: 'placeholder', name: 'Placeholder Yard', bg: null, w: 640, h: 420, arena: { x: 70, y: 130, w: 500, h: 230 } }; }

export class Battle {
  constructor(config) {
    ensureAI();
    this.config = config;
    const st = Object.assign({}, config.stage || fallbackStage());
    if (!st.arena) st.arena = null;
    this.stage = st;
    this.state = 'countdown';
    this.results = null;
    this.winnerSlot = null;
    this.paused = false;
    this.onPause = null;
    this.loaded = false;
    this.debug = false;
    this.showArena = true;
    this.pauseOverlay = config.pauseOverlay !== false;   // set false when the shell draws its own pause menu
    this.t = 0; this.countT = 0; this.goT = 0; this.finishT = 0; this.finishing = false;
    this.timeLimit = config.time ? Math.round(config.time * TICK_HZ) : null;
    this.timeLeft = this.timeLimit;
    this.stocks = clamp(config.stocks | 0 || 3, 1, 99);
    this.items = !!config.items;
    this.fighters = []; this.projectiles = []; this.events = []; this.listeners = []; this.elimCount = 0;
    this.fx = new FX();
    this.cam = null; this.bg = null; this.kbScale = KB_SCALE; this.fieldScale = 1;
    this.viewW = 960; this.viewH = 540;
    const ps = (config.players || []).slice(0, 4);
    ps.forEach((p, i) => this.fighters.push(this._makeFighter(p, i, ps.length)));
    this.portraits = new Map();
    this.ready = this._load();
  }

  // ---------- setup ----------
  _makeFighter(p, i, n) {
    const slot = p.slot != null ? p.slot : i;
    const ms = buildMoveset({ id: p.kidId, stats: p.stats }, moveDataSync());
    const f = {
      idx: i, slot, kidId: p.kidId, name: p.name || PNAME[slot] || 'P' + (slot + 1), colorSet: p.colorSet || 0,
      controller: p.controller || 'cpu', cpuLevel: clamp(p.cpuLevel | 0 || 5, 1, 9), team: p.team == null ? null : p.team,
      color: PLAYER_COLORS[slot % 4], kid: null, canvas: null, info: p.kidInfo || null,
      ms, attrs: ms.attrs, moves: ms.moves, radius: ms.attrs.radius,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, face: [0, 1], dir: 'S',
      pct: 0, stocks: this.stocks, kos: 0, falls: 0, damageDealt: 0, selfDestructs: 0,
      state: 'idle', stateT: 0, animT: 0, move: null, moveT: 0, hitSet: new Map(), charge: 0, charging: false, nextJab: false,
      hitlag: 0, stun: 0, invuln: 0, lag: 0, grounded: true, below: false, dead: false, out: false, respawnT: 0, invincible: false,
      shieldHP: 1, shield: 0, jumpsLeft: 1, upUsed: false, airDodgeUsed: false, techBuf: 0, launchKB: 0, rot: 0, spin: 0,
      held: null, heldBy: null, holdT: 0, escape: 0, dodgeDir: [0, 0], dodgeT: 0, squat: 0, shortHop: false, tauntIdx: 0, voiceCool: 0,
      lastHitBy: null, lastHitT: -999, flashT: 0, collides: true, busy: false, elimOrder: 0, comboHits: 0,
      inp: readInput(null), prev: readInput(null), buf: { atk: 0, spc: 0, jump: 0, grab: 0, taunt: 0, shield: 0 }, bufSmash: false, hist: [0, 0, 0, 0, 0, 0], flickT: 99, cFlickT: 99, cPrev: 0, age: 0,
    };
    f.jumpsLeft = f.attrs.airJumps;
    const a = this._arena();
    const n2 = Math.max(1, n);
    const sp = Math.min(a.w / (n2 + 1), 230);
    f.x = a.x + a.w / 2 + (i - (n2 - 1) / 2) * sp;
    f.y = a.y + a.h * (i % 2 ? 0.62 : 0.4);
    const toC = P.norm(a.x + a.w / 2 - f.x, a.y + a.h / 2 - f.y, 0, 1);
    f.face = toC; f.dir = dirFromVector(toC[0], toC[1]);
    return f;
  }
  _arena() {
    const s = this.stage;
    if (!s.arena) s.arena = { x: s.w * 0.1, y: s.h * 0.25, w: s.w * 0.8, h: s.h * 0.55 };
    return s.arena;
  }
  async _load() {
    try {
      const [, mv, kidsJson] = await Promise.all([loadColors(), loadMoveData(), this._kidsJson()]);
      const bgP = this.stage.bg ? loadImage(this.stage.bg) : Promise.resolve(null);
      const kidsP = Promise.all(this.fighters.map((f) => loadKid(f.kidId)));
      const [bg, kids] = await Promise.all([bgP, kidsP]);
      this.bg = bg;
      if (bg) { this.stage.w = this.stage.w || bg.naturalWidth; this.stage.h = this.stage.h || bg.naturalHeight; }
      if (!this.stage.w) { this.stage.w = 640; this.stage.h = 420; }
      const a = this._arena();
      this.fieldScale = clamp(a.w / 900, 1, 1.5);
      this.kbScale = Math.sqrt(Math.max(60, a.w / 2 - 20) / 1.8) / 222;
      this.fighters.forEach((f, i) => {
        const info = f.info || (kidsJson && kidsJson.kids && kidsJson.kids.find((k) => k.id === f.kidId)) || { id: f.kidId };
        f.info = info;
        if (f.name === PNAME[f.slot] && info.label && false) f.name = info.label;
        f.ms = buildMoveset(info, mv); f.attrs = f.ms.attrs; f.attrs.run *= this.fieldScale; f.attrs.walk *= this.fieldScale; f.attrs.airSpeed *= this.fieldScale; f.attrs.groundAccel *= Math.sqrt(this.fieldScale); f.moves = f.ms.moves; f.radius = f.attrs.radius; f.jumpsLeft = f.attrs.airJumps;
        f.kid = kids[i];
        f.canvas = getColored(f.kid, colorsFor(f.kidId, f.colorSet));
        const pp = info.icon || info.portrait;
        if (pp) loadImage(pp).then((im) => { if (im) this.portraits.set(f.kidId, im); });
      });
      this.cam = new Camera(this.stage);
      this.loaded = true;
    } catch (e) {
      console.error('[battle] load failed', e);
      this.stage.w = this.stage.w || 640; this.stage.h = this.stage.h || 420;
      this.cam = new Camera(this.stage); this.loaded = true;
    }
    return this;
  }
  async _kidsJson() {
    const k = window.app && window.app.assets && window.app.assets.kids;
    if (k) return k;
    return loadJSON('kids.json');
  }

  on(fn) { this.listeners.push(fn); }
  emit(type, data = {}) {
    const e = Object.assign({ t: this.t, type }, data);
    this.events.push(e); if (this.events.length > 300) this.events.shift();
    for (const l of this.listeners) { try { l(e); } catch (err) { console.error(err); } }
    try { if (this.config.onEvent) this.config.onEvent(e); } catch (err) { console.error(err); }
  }
  pause() { this.paused = true; }
  resume() { this.paused = false; }

  // ---------- main tick ----------
  stepPolled(polled) { return this.step(this.fighters.map((f) => polled && polled[f.controller])); }
  step(inputs) {
    if (!this.loaded || this.paused || this.state === 'ended') return;
    const ins = this.fighters.map((f, i) => {
      let raw = null;
      if (Array.isArray(inputs)) raw = inputs[i];
      else if (inputs) raw = inputs[f.controller] || inputs[f.slot];
      if (f.controller === 'cpu') {
        raw = null;
        if (aiFn && this.state === 'fight' && !f.dead) { try { raw = aiFn(f, this, f.cpuLevel); } catch (e) { if (!this._aiWarned) { this._aiWarned = 1; console.error('[battle] cpuInput threw', e); } } }
      }
      return readInput(raw);
    });
    // pause hook (start button edge)
    for (let i = 0; i < ins.length; i++) {
      if (ins[i].start && !this.fighters[i].prev.start && this.state === 'fight' && !this.finishing) { this.paused = true; this.pausedBy = this.fighters[i].slot; if (this.onPause) this.onPause(this.fighters[i].slot); this.emit('pause', { slot: this.fighters[i].slot }); }
    }
    if (this.paused) { this.fighters.forEach((f, i) => { f.prev = ins[i]; }); return; }

    this.fighters.forEach((f, i) => this._readIn(f, ins[i]));
    if (this.state === 'countdown') {
      this.countT++;
      if (this.countT === 1) sfxCall('ready');
      if (this.countT === GO_AT) { this.state = 'fight'; this.goT = 36; sfxCall('whistle'); sfxCall('go'); this.emit('go'); }
      this.fighters.forEach((f) => { this._idleSettle(f); });
    } else {
      this.t++;
      if (this.goT > 0) this.goT--;
      for (const f of this.fighters) this._stepFighter(f);
      this._stepProjectiles();
      const live = this.fighters.filter((f) => f.collides && !f.dead);
      P.separate(live);
      for (const f of live) if (f.grounded && (GROUND_ACTIONABLE[f.state] || f.state === 'shield')) P.clampToArena(f, this._arena(), 4);
      for (const f of this.fighters) this._checkKO(f);
      this._checkEnd();
      if (this.timeLeft != null && !this.finishing) { this.timeLeft--; if (this.timeLeft <= 0) this._endMatch('time'); }
    }
    this.fx.update();
    if (this.cam) this.cam.update(this.fighters, this.viewW, this.viewH, this.projectiles);
    if (this.finishing) { this.finishT++; if (this.finishT >= FINISH_TICKS) { this.state = 'ended'; } }
    this.fighters.forEach((f) => { f.prev = f.inp; });
  }

  _readIn(f, inp) {
    const prev = f.prev;
    f.inp = inp;
    const pr = { atk: inp.atk && !prev.atk, spc: inp.spc && !prev.spc, jump: inp.jump && !prev.jump, shield: inp.shield && !prev.shield, grab: inp.grab && !prev.grab, taunt: inp.taunt && !prev.taunt };
    f.pr = pr;
    // flick detection (stick went from rest to far in a few ticks)
    const mag = Math.hypot(inp.x, inp.y);
    f.flickT++;
    if (mag > 0.66 && Math.min(...f.hist) < 0.3) f.flickT = 0;
    f.hist.shift(); f.hist.push(mag);
    const cm = Math.hypot(inp.cx, inp.cy);
    f.cFlickT++;
    if (cm > 0.6 && f.cPrev < 0.35) f.cFlickT = 0;
    f.cPrev = cm;
    for (const k of ['atk', 'spc', 'jump', 'grab', 'taunt', 'shield']) { if (pr[k]) f.buf[k] = 7; else if (f.buf[k] > 0) f.buf[k]--; }
    if (pr.atk) f.bufSmash = f.flickT <= 6;
  }
  _idleSettle(f) { f.animT++; f.vx = f.vy = 0; f.state = 'idle'; }

  // ---------- fighter state machine ----------
  _setState(f, s) { if (f.state !== s) { f.state = s; f.stateT = 0; f.animT = 0; } }
  _want(f, k) { return f.buf[k] > 0; }
  _eat(f, k) { f.buf[k] = 0; }

  _stepFighter(f) {
    f.age++;
    if (f.dead) { this._stepDead(f); return; }
    f.stateT++; f.animT++;
    if (f.invuln > 0) f.invuln--;
    if (f.voiceCool > 0) f.voiceCool--;
    if (f.flashT > 0) f.flashT--;
    f.invincible = f.invuln > 0;
    if (f.hitlag > 0) { f.hitlag--; this._publish(f); return; }
    if (f.state !== 'shield' && f.shieldHP < 1) f.shieldHP = Math.min(1, f.shieldHP + 0.0013);
    if (f.techBuf > 0) f.techBuf--;
    const a = f.attrs;
    switch (f.state) {
      case 'idle': case 'run': this._ground(f); break;
      case 'jumpsquat': this._jumpsquat(f); break;
      case 'jump': case 'fall': this._air(f); break;
      case 'attack': case 'smash': case 'aerial': case 'special': case 'grab': case 'throw': case 'taunt': this._moveStep(f); break;
      case 'hold': this._hold(f); break;
      case 'grabbed': this._grabbed(f); break;
      case 'shield': this._shield(f); break;
      case 'dodge': this._dodge(f); break;
      case 'hitstun': case 'launch': this._hitstun(f); break;
      case 'knockdown': this._knockdown(f); break;
      case 'getup': this._getup(f); break;
      case 'dizzy': this._dizzy(f); break;
      case 'respawn': this._respawn(f); break;
      case 'celebrate': f.vx *= 0.8; f.vy *= 0.8; break;
      default: this._setState(f, 'idle');
    }
    this._integrate(f);
    this._publish(f);
    f.busy = !(GROUND_ACTIONABLE[f.state] || AIR_ACTIONABLE[f.state]);
    void a;
  }
  _publish(f) {
    f.shield = Math.max(0, f.shieldHP); f.shielding = f.state === 'shield'; f.airJumps = f.attrs.airJumps; f.specialUsed = f.upUsed; f.reach = 38;
    f.invincible = f.invuln > 0 || (f.state === 'dodge' && f.dodgeT >= 3 && f.dodgeT <= 17);
    f.collides = !f.dead && !['launch', 'hitstun', 'dodge', 'respawn', 'grabbed', 'knockdown'].includes(f.state);
  }

  _face(f, x, y) { const [nx, ny] = P.norm(x, y, f.face[0], f.face[1]); f.face = [nx, ny]; f.dir = dirFromVector(nx, ny); }

  // grounded, actionable
  _ground(f) {
    const inp = f.inp, a = f.attrs, pr = f.pr;
    if (f.lag > 0) { f.lag--; f.vx *= 0.7; f.vy *= 0.7; return; }
    if (f.charging) f.charging = false;
    // actions (priority order)
    if (inp.shield && f.shieldHP > 0.04) { this._setState(f, 'shield'); f.vx *= 0.3; f.vy *= 0.3; this._eat(f, 'shield'); sfxCall('shield', { vol: 0.5 }); return; }
    if (this._want(f, 'jump')) { this._eat(f, 'jump'); this._setState(f, 'jumpsquat'); f.squat = a.jumpsquat; f.shortHop = false; return; }
    if (f.cFlickT <= 5 && Math.hypot(inp.cx, inp.cy) > 0.5) { f.cFlickT = 99; this._startSmash(f, inp.cx, inp.cy, true); return; }
    if (this._want(f, 'atk')) {
      this._eat(f, 'atk');
      const s = sector(inp.x, inp.y);
      if (f.bufSmash && s !== 'n') { this._startSmash(f, inp.x, inp.y, false); return; }
      if (f.state === 'run' && Math.hypot(f.vx, f.vy) > a.run * 0.7) { this._startMove(f, 'dashAttack', { aimX: f.face[0], aimY: f.face[1] }); return; }
      if (s === 'n') this._startMove(f, 'jab', { aimX: f.face[0], aimY: f.face[1] });
      else if (s === 'up') this._startMove(f, 'upTilt', { aimX: 0, aimY: -1 });
      else if (s === 'down') this._startMove(f, 'downTilt', { aimX: 0, aimY: 1 });
      else this._startMove(f, 'forwardTilt', { aimX: inp.x, aimY: inp.y });
      return;
    }
    if (this._want(f, 'grab')) { this._eat(f, 'grab'); this._startMove(f, 'grab', { aimX: f.face[0], aimY: f.face[1] }); return; }
    if (this._want(f, 'spc')) { this._eat(f, 'spc'); this._startSpecial(f); return; }
    if (this._want(f, 'taunt')) { this._eat(f, 'taunt'); this._startTaunt(f); return; }
    // movement
    const mag = Math.hypot(inp.x, inp.y);
    let tx = 0, ty = 0;
    if (mag > 0.12) {
      const sp = mag > 0.72 ? a.run : a.walk + (a.run - a.walk) * clamp((mag - 0.3) / 0.42, 0, 1);
      tx = (inp.x / mag) * sp * Math.min(1, mag * 1.15); ty = (inp.y / mag) * sp * Math.min(1, mag * 1.15) * P.Y_SQUASH;
      this._face(f, inp.x, inp.y);
    }
    const acc = a.groundAccel * (mag > 0.12 ? 1 : 0.8);
    f.vx = approach(f.vx, tx, mag > 0.12 ? acc : a.friction);
    f.vy = approach(f.vy, ty, mag > 0.12 ? acc : a.friction);
    const sp = Math.hypot(f.vx, f.vy);
    this._setState(f, sp > 0.6 ? 'run' : 'idle');
    if (f.state === 'run' && f.stateT % 14 === 1 && sp > a.run * 0.7) this.fx.dust(f.x, f.y, 1);
    if (f.state === 'run') f.animT = f.animT; // anim speed is handled in draw from speed
    // walking into the arena rim stops you
    if (f.grounded) P.clampToArena(f, this._arena(), P.WALK_INSET);
  }

  _jumpsquat(f) {
    f.vx *= 0.8; f.vy *= 0.8;
    if (!f.inp.jump) f.shortHop = true;
    if (--f.squat > 0) return;
    f.vz = f.shortHop ? f.attrs.shortV : f.attrs.jumpV;
    f.z = 0.5; f.grounded = false; f.jumpsLeft = f.attrs.airJumps; f.upUsed = false; f.airDodgeUsed = false;
    f.vx += f.inp.x * 1.2; f.vy += f.inp.y * 1.0;
    this._setState(f, 'jump'); sfxCall('jump'); this.fx.dust(f.x, f.y, 3);
  }

  _air(f) {
    const inp = f.inp, a = f.attrs;
    this._setState(f, f.vz > 0 ? 'jump' : 'fall');
    // air drift
    const mag = Math.hypot(inp.x, inp.y);
    if (mag > 0.15) { f.vx += inp.x * a.airAccel; f.vy += inp.y * a.airAccel * P.Y_SQUASH; const sp = Math.hypot(f.vx, f.vy); const mx = a.airSpeed; if (sp > mx) { f.vx *= mx / sp; f.vy *= mx / sp; } this._face(f, inp.x, inp.y); }
    else { f.vx *= 0.97; f.vy *= 0.97; }
    if (f.cFlickT <= 5 && Math.hypot(inp.cx, inp.cy) > 0.5) { f.cFlickT = 99; this._startAerial(f, inp.cx, inp.cy, true); return; }
    if (this._want(f, 'atk')) { this._eat(f, 'atk'); this._startAerial(f, inp.x, inp.y, false); return; }
    if (this._want(f, 'spc')) { this._eat(f, 'spc'); this._startSpecial(f); return; }
    if (this._want(f, 'jump') && f.jumpsLeft > 0) {
      this._eat(f, 'jump'); f.jumpsLeft--; f.vz = a.airJumpV;
      if (mag > 0.3) { f.vx = inp.x * a.airSpeed * 0.9; f.vy = inp.y * a.airSpeed * 0.8 * 0.9; }
      this._setState(f, 'jump'); this.fx.ring(f.x, f.y, f.z, '#fff', 6, 3, 10); sfxCall('jump');
      return;
    }
    if (this._want(f, 'shield') && !f.airDodgeUsed) {
      this._eat(f, 'shield'); f.airDodgeUsed = true;
      const [dx, dy] = mag > 0.3 ? P.norm(inp.x, inp.y) : [0, 0];
      f.dodgeDir = [dx, dy]; f.dodgeT = 0; f.airDodge = true; this._setState(f, 'dodge'); f.invuln = Math.max(f.invuln, 22); sfxCall('whoosh', { vol: 0.5 });
      return;
    }
    if (this._want(f, 'grab')) this._eat(f, 'grab');
  }

  // ---------- attacks ----------
  _autoAim(f, aimX, aimY) {
    let ax = aimX, ay = aimY;
    const m = Math.hypot(ax, ay); if (m < 0.05) { ax = f.face[0]; ay = f.face[1]; } else { ax /= m; ay /= m; }
    let best = null, bd = 120;
    for (const o of this.fighters) {
      if (o === f || o.dead || !this._hostile(f, o)) continue;
      const d = Math.hypot(o.x - f.x, (o.y - f.y) / P.Y_SQUASH);
      if (d < bd) { const [ux, uy] = P.norm(o.x - f.x, o.y - f.y); const dot = ux * ax + uy * ay; if (dot > 0.6) { best = [ux, uy]; bd = d; } }
    }
    return best || [ax, ay];
  }
  _hostile(a, b) { return a !== b && !(a.team != null && a.team === b.team); }

  _startMove(f, slot, o = {}) {
    const m = f.moves[slot];
    if (!m) return false;
    f.move = m; f.moveT = 0; f.hitSet = new Map(); f.charge = 0; f.charging = false; f.nextJab = false; f.moveSlot = slot;
    let ax = o.aimX, ay = o.aimY;
    if (m.kind !== 'taunt' && m.kind !== 'burst') { [ax, ay] = this._autoAim(f, ax, ay); this._face(f, ax, ay); }
    f.state = m.kind === 'smash' ? 'smash' : m.kind === 'aerial' ? 'aerial' : m.kind === 'taunt' ? 'taunt' : m.kind === 'grab' ? 'grab' : m.kind === 'throw' ? 'throw'
      : ['projectile', 'rush', 'recover', 'burst'].includes(m.kind) ? 'special' : 'attack';
    f.stateT = 0; f.animT = 0;
    f.moveFlip = slot === 'backAir' || slot === 'backThrow';
    if (!(m.kind === 'dash' || m.kind === 'rush' || m.kind === 'aerial' || m.kind === 'recover')) { f.vx *= 0.3; f.vy *= 0.3; }
    return true;
  }
  _startSmash(f, x, y, fromC) {
    this._eat(f, 'atk');
    const s = sector(x, y);
    if (s === 'n') { return this._startMove(f, 'jab', {}); }
    const slot = s === 'up' ? 'upSmash' : s === 'down' ? 'downSmash' : 'forwardSmash';
    const [ax, ay] = s === 'up' ? [0, -1] : s === 'down' ? [0, 1] : [x, y];
    f.cSmash = fromC; f.cDir = [x, y];
    this._startMove(f, slot, { aimX: ax, aimY: ay });
    if (f.voiceCool <= 0 && Math.random() < 0.5) { voiceCall(f.kidId); f.voiceCool = 150; }
    return true;
  }
  _startAerial(f, x, y, fromC) {
    const s = sector(x, y);
    let slot = 'neutralAir', ax = f.face[0], ay = f.face[1];
    if (s === 'up') slot = 'upAir'; else if (s === 'down') slot = 'downAir';
    else if (s === 'side') {
      const d = x * f.face[0] + y * f.face[1];
      if (d >= -0.2) { slot = 'forwardAir'; ax = x; ay = y; } else { slot = 'backAir'; ax = x; ay = y; }
    }
    this._startMove(f, slot, { aimX: ax, aimY: ay });
  }
  _startSpecial(f) {
    const inp = f.inp, s = sector(inp.x, inp.y);
    if (s === 'up') { if (f.upUsed) { return; } return this._startMove(f, 'upSpecial', { aimX: inp.x, aimY: inp.y || -1 }); }
    if (s === 'down') return this._startMove(f, 'downSpecial', { aimX: f.face[0], aimY: f.face[1] });
    if (s === 'side') return this._startMove(f, 'sideSpecial', { aimX: inp.x, aimY: inp.y });
    return this._startMove(f, 'neutralSpecial', { aimX: f.face[0], aimY: f.face[1] });
  }
  _startTaunt(f) {
    const slot = ['taunt1', 'taunt2', 'taunt3'][f.tauntIdx++ % 3];
    this._startMove(f, slot, {});
    voiceCall(f.kidId); this.fx.text(f.x, f.y, f.z + 62, f.move.name, '#fff', 11, 70);
  }

  _endMove(f) {
    const m = f.move; f.move = null; f.charging = false;
    if (m && m.kind === 'aerial' && f.grounded) f.lag = Math.max(f.lag, 4);
    if (f.z > 0 || !f.grounded) this._setState(f, f.vz > 0 ? 'jump' : 'fall');
    else this._setState(f, 'idle');
  }

  _moveStep(f) {
    const m = f.move, inp = f.inp, a = f.attrs;
    if (!m) { this._setState(f, f.grounded ? 'idle' : 'fall'); return; }
    // smash charge
    if (m.kind === 'smash' && f.moveT === 3 && !f.charging && f.charge === 0 && (inp.atk || (f.cSmash && Math.hypot(inp.cx, inp.cy) > 0.45))) f.charging = true;
    if (f.charging) {
      const hold = inp.atk || (f.cSmash && Math.hypot(inp.cx, inp.cy) > 0.45);
      if (hold && f.charge < 60) { f.charge++; if (f.charge % 6 === 0) this.fx.ring(f.x, f.y, f.z + 10, '#ffe066', 14, -0.6, 8); return; }
      f.charging = false;
    }
    f.moveT++;
    const t = f.moveT;
    // air physics while attacking in the air (reduced control)
    if (!f.grounded) {
      if (Math.hypot(inp.x, inp.y) > 0.2) { f.vx += inp.x * a.airAccel * 0.5; f.vy += inp.y * a.airAccel * 0.4; }
      f.vx *= 0.985; f.vy *= 0.985;
    } else if (m.kind !== 'dash' && m.kind !== 'rush') { f.vx *= 0.82; f.vy *= 0.82; }
    if (t === m.startup && m.kind !== 'taunt' && m.kind !== 'grab' && m.kind !== 'throw') this._onActivate(f);
    const active = t >= m.startup && t <= m.hitEnd;
    if (m.kind === 'dash' || m.kind === 'rush') {
      const lg = m.lunge * this.fieldScale;
      if (active && f.grounded) { f.vx = f.face[0] * lg; f.vy = f.face[1] * lg * P.Y_SQUASH; if (t % 5 === 0) this.fx.dust(f.x, f.y, 1); }
      else if (active) { f.vx = f.face[0] * lg * 0.8; f.vy = f.face[1] * lg * 0.6; f.vz = Math.max(f.vz, 0) * 0.7; }
      else if (t > m.hitEnd) { f.vx *= 0.8; f.vy *= 0.8; }
    }
    if (m.kind === 'recover' && t >= m.startup && t <= m.hitEnd) {
      const mag = Math.hypot(inp.x, inp.y);
      if (mag > 0.2) { f.vx = approach(f.vx, inp.x * a.airSpeed * 1.5, 0.5); f.vy = approach(f.vy, inp.y * a.airSpeed * 1.2, 0.5); }
      else { f.vx = approach(f.vx, f.face[0] * 1.2, 0.3); f.vy = approach(f.vy, f.face[1] * 1.0, 0.3); }
    }
    if (active && (m.kind === 'jab' || m.kind === 'tilt' || m.kind === 'smash' || m.kind === 'dash' || m.kind === 'aerial' || m.kind === 'rush' || m.kind === 'recover' || m.kind === 'burst')) this._hitCheck(f, m);
    if (m.kind === 'grab' && active) this._grabCheck(f, m);
    if (m.kind === 'throw' && t === (m.release || m.startup)) this._doThrow(f, m);
    // jab combo
    if (m.slot === 'jab' && t === m.hitEnd + 1 && f.buf.atk > 0 && f.moves.jab2) { this._eat(f, 'atk'); const [ax, ay] = this._autoAim(f, f.face[0], f.face[1]); this._startMove(f, 'jab2', { aimX: ax, aimY: ay }); return; }
    if (t >= m.total) { if (m.kind === 'throw') { f.held = null; } this._endMove(f); }
  }
  _onActivate(f) {
    const m = f.move;
    sfxCall(m.kind === 'smash' || m.kind === 'recover' ? 'whoosh' : 'whoosh', { vol: 0.55 });
    if (m.kind === 'projectile') this._spawnProjectile(f, m);
    else if (m.kind === 'recover') {
      f.upUsed = true; f.z = Math.max(f.z, 0.5); f.grounded = false; f.vz = m.rise; this.fx.ring(f.x, f.y, f.z, '#9ff', 8, 4, 12);
      this.fx.text(f.x, f.y, f.z + 62, m.name, '#9ff', 11, 50);
    } else if (m.kind === 'burst') this.fx.ring(f.x, f.y, f.z + 4, f.color, 10, 5, 16);
    else if (m.kind === 'rush' || m.kind === 'smash') this.fx.text(f.x, f.y, f.z + 62, m.name, '#ffe066', 11, 46);
    if (m.kind === 'projectile') this.fx.text(f.x, f.y, f.z + 62, m.name, '#ffe066', 11, 46);
  }

  _spawnProjectile(f, m) {
    const sp = m.proj.speed * this.fieldScale;
    this.projectiles.push({ owner: f, m, x: f.x + f.face[0] * 20, y: f.y + f.face[1] * 16, z: f.z + 18, vx: f.face[0] * sp, vy: f.face[1] * sp * 0.85, life: m.proj.life, radius: m.proj.radius, rot: 0, hit: false });
    sfxCall('throw', { vol: 0.7 });
  }
  _stepProjectiles() {
    for (const p of this.projectiles) {
      p.x += p.vx; p.y += p.vy; p.life--; p.rot += 0.35;
      if (p.life <= 0) { p.dead = true; continue; }
      const a = this._arena();
      if (P.inBlast(a, p.x, p.y)) { p.dead = true; continue; }
      for (const v of this.fighters) {
        if (v === p.owner || v.dead || !this._hostile(p.owner, v)) continue;
        if (Math.abs(v.z + 16 - p.z) > 36) continue;
        if (Math.hypot(v.x - p.x, (v.y - p.y) / P.Y_SQUASH) < p.radius + v.radius * 0.7) {
          if (this._applyHit(p.owner, v, p.m, { px: p.x, py: p.y, face: P.norm(p.vx, p.vy), noHitlagAtk: true })) { p.dead = true; break; }
        }
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  _hitCheck(f, m) {
    const rch = m.kind === 'aerial' && m.slot === 'neutralAir' ? m.reach * 0.6 : m.reach;
    const cx = f.x + f.face[0] * rch, cy = f.y + f.face[1] * rch * 0.85;
    f.hbox = { x: cx, y: cy, z: f.z, r: m.radius };
    for (const v of this.fighters) {
      if (v === f || v.dead || !this._hostile(f, v)) continue;
      if (f.hitSet.has(v.idx)) continue;
      if (Math.abs(v.z - f.z) > m.zr + (m.slot.startsWith('up') ? 22 : 0)) continue;
      if (Math.hypot(v.x - cx, (v.y - cy) / P.Y_SQUASH) > m.radius + v.radius * 0.7) continue;
      const mult = m.kind === 'smash' ? 1 + ((m.chargeMax || 1.4) - 1) * (f.charge / 60) : 1;
      if (this._applyHit(f, v, m, { mult, radial: m.kind === 'burst' })) f.hitSet.set(v.idx, this.t);
    }
  }

  // returns true if the hit connected (or was blocked)
  _applyHit(att, vic, m, o = {}) {
    if (vic.dead || vic.invuln > 0 || vic.state === 'respawn' || vic.heldBy) return false;
    if (vic.state === 'dodge' && vic.dodgeT >= 3 && vic.dodgeT <= 17) return false;
    if (vic.state === 'dodge' && vic.airDodge) return false;
    const dmg = m.dmg * (o.mult || 1);
    const ax = o.px != null ? o.px : att.x, ay = o.py != null ? o.py : att.y;
    const toV = P.norm(vic.x - ax, vic.y - ay, att.face[0], att.face[1]);
    const face = o.face || att.face;
    if (vic.state === 'shield') {
      vic.shieldHP -= dmg * 0.0125 + 0.012;
      const push = P.norm(toV[0], toV[1]);
      vic.vx += push[0] * Math.min(2.5, 0.8 + dmg * 0.1); vic.vy += push[1] * Math.min(2.5, 0.8 + dmg * 0.1) * 0.7;
      const hs = P.hitstopFor(dmg, false) - 1;
      vic.hitlag = Math.max(vic.hitlag, hs); if (!o.noHitlagAtk) att.hitlag = Math.max(att.hitlag, hs);
      this.fx.ring(vic.x, vic.y, vic.z + 20, vic.color, 10, 3, 10); sfxCall('shield');
      this.emit('block', { by: vic.slot, from: att.slot, dmg });
      if (vic.shieldHP <= 0) this._shieldBreak(vic);
      return true;
    }
    vic.pct = Math.min(999, vic.pct + dmg);
    att.damageDealt += dmg;
    let ang = m.angle;
    if (att.moveFlip && o.px == null) ang = ang == null || ang === 361 ? 361 : 180 - ang;
    const L = P.launchFor({ kbScale: this.kbScale, pctAfter: vic.pct, dmg, weight: vic.attrs.weight, bkb: m.bkb, kbg: m.kbg, angle: ang, face, toVictim: toV, victimGrounded: vic.grounded, radial: !!o.radial });
    const heavy = L.kb >= 70;
    const hs = P.hitstopFor(dmg, heavy);
    vic.hitlag = hs; if (!o.noHitlagAtk) att.hitlag = hs;
    vic.flashT = Math.min(hs, 4);
    vic.lastHitBy = att; vic.lastHitT = this.t;
    // victim reacts
    this._cancelMove(vic);
    if (vic.heldBy) { vic.heldBy = null; }
    if (vic.held) { vic.held.heldBy = null; vic.held = null; }
    this._face(vic, ax - vic.x, ay - vic.y);
    vic.launchKB = L.kb; vic.stun = L.stun; vic.escape = 0;
    if (L.flinch) {
      this._setState(vic, 'hitstun'); vic.vx = L.vx; vic.vy = L.vy; vic.vz = vic.grounded ? 0 : Math.max(vic.vz, 0.5);
      if (!vic.grounded) { vic.vx = L.vx * 1.5; vic.vy = L.vy * 1.5; }
      vic.stun = Math.max(8, Math.round(L.kb * 0.35));
    } else {
      this._setState(vic, 'launch');
      vic.vx = L.vx; vic.vy = L.vy; vic.vz = L.vz;
      if (vic.grounded && L.vz > 0.5) { vic.grounded = false; vic.z = 0.6; }
      else if (vic.grounded && L.vz <= 0.5) { vic.vz = 0; }
      vic.spin = L.speed > 7 ? (L.vx >= 0 ? 1 : -1) * 0.3 : 0;
    }
    this.fx.spark(vic.x, vic.y, vic.z + 22, Math.min(2.2, L.kb / 60), att.color);
    if (heavy) { this.fx.addShake(Math.min(10, 2 + L.kb / 25)); this.fx.ring(vic.x, vic.y, vic.z + 22, att.color, 8, 6, 14); }
    sfxCall(L.kb >= 62 ? 'hitHeavy' : 'hitLight');
    this.emit('hit', { from: att.slot, to: vic.slot, dmg, kb: Math.round(L.kb), pct: Math.round(vic.pct * 10) / 10, move: m.slot });
    return true;
  }
  _cancelMove(f) { f.move = null; f.charging = false; f.charge = 0; f.moveT = 0; if (f.held) { f.held.heldBy = null; f.held = null; } }

  _shieldBreak(f) {
    f.shieldHP = 0; this._cancelMove(f);
    this._setState(f, 'dizzy'); f.stun = 170; f.vz = 7; f.grounded = false; f.z = 1; f.vx = 0; f.vy = 0;
    this.fx.spark(f.x, f.y, f.z + 24, 2, '#fff'); this.fx.addShake(8); this.fx.text(f.x, f.y, f.z + 70, 'SHIELD BREAK!', '#ff8', 12, 70);
    sfxCall('ko', { vol: 0.5 }); this.emit('shieldbreak', { slot: f.slot });
  }

  // ---------- grab / throw ----------
  _grabCheck(f, m) {
    const cx = f.x + f.face[0] * m.reach, cy = f.y + f.face[1] * m.reach * 0.85;
    for (const v of this.fighters) {
      if (v === f || v.dead || !this._hostile(f, v) || v.heldBy || v.held) continue;
      if (v.invuln > 0 || ['respawn', 'launch', 'hitstun', 'dodge', 'knockdown', 'getup'].includes(v.state)) continue;
      if (Math.abs(v.z - f.z) > 30) continue;
      if (Math.hypot(v.x - cx, (v.y - cy) / P.Y_SQUASH) > m.radius + v.radius * 0.7) continue;
      this._cancelMove(v);
      v.heldBy = f; f.held = v; f.move = null; f.moveT = 0;
      this._setState(v, 'grabbed'); this._setState(f, 'hold');
      f.holdT = Math.round(clamp(130 - v.pct * 0.45, 50, 130)); v.escape = 0; f.pummelCool = 0;
      f.vx = f.vy = v.vx = v.vy = 0;
      sfxCall('catch'); this.fx.ring(v.x, v.y, v.z + 20, '#fff', 8, 3, 10); this.emit('grab', { by: f.slot, to: v.slot });
      return;
    }
  }
  _hold(f) {
    const v = f.held, inp = f.inp;
    if (!v || v.dead || v.heldBy !== f) { f.held = null; this._setState(f, 'idle'); return; }
    f.vx = f.vy = 0;
    f.holdT--;
    if (f.pummelCool > 0) f.pummelCool--;
    const place = () => { v.x = f.x + f.face[0] * (f.radius + v.radius - 2); v.y = f.y + f.face[1] * (f.radius + v.radius - 2) * 0.8; v.z = f.z; v.vx = v.vy = v.vz = 0; };
    place();
    if (v.escape >= 6 + Math.floor(v.pct / 30)) { this._release(f, v, true); return; }
    if (f.holdT <= 0) { this._release(f, v, false); return; }
    if (this._want(f, 'atk') && f.pummelCool <= 0) {
      this._eat(f, 'atk'); f.pummelCool = 14; const pm = f.moves.pummel;
      v.pct += pm.dmg; f.damageDealt += pm.dmg; v.hitlag = 3; f.hitlag = 3; f.holdT -= 3;
      this.fx.spark(v.x, v.y, v.z + 20, 0.5, f.color); sfxCall('hitLight', { vol: 0.5 }); this.emit('pummel', { from: f.slot, to: v.slot });
      f.animT = 0;
      return;
    }
    const throwWanted = this._want(f, 'grab') || f.flickT === 0 || this._want(f, 'jump') || (f.cFlickT <= 5 && Math.hypot(inp.cx, inp.cy) > 0.5);
    if (throwWanted) {
      this._eat(f, 'grab'); this._eat(f, 'jump');
      let x = inp.x, y = inp.y;
      if (f.cFlickT <= 5 && Math.hypot(inp.cx, inp.cy) > 0.5) { x = inp.cx; y = inp.cy; f.cFlickT = 99; }
      const s = sector(x, y);
      let slot = 'forwardThrow', ax = f.face[0], ay = f.face[1];
      if (s === 'up') slot = 'upThrow'; else if (s === 'down') slot = 'downThrow';
      else if (s === 'side') { const d = x * f.face[0] + y * f.face[1]; if (d < -0.2) { slot = 'backThrow'; ax = x; ay = y; } }
      const hold = f.held;
      this._startMove(f, slot, { aimX: ax, aimY: ay });
      f.held = hold; // _startMove does not clear 'held'
      if (slot === 'backThrow') { v.vx = v.vy = 0; }
    }
  }
  _doThrow(f, m) {
    const v = f.held; if (!v) return;
    v.heldBy = null; f.held = null; v.invuln = 0;
    this._applyHit(f, v, m, { radial: false });
    this.emit('throw', { by: f.slot, to: v.slot, move: m.slot });
  }
  _release(f, v, escaped) {
    v.heldBy = null; f.held = null;
    const away = P.norm(v.x - f.x, v.y - f.y, f.face[0], f.face[1]);
    v.vx = away[0] * 3; v.vy = away[1] * 2; v.invuln = 20;
    f.vx = -away[0] * 2; f.vy = -away[1] * 1.2; f.lag = escaped ? 20 : 14;
    this._setState(v, 'idle'); this._setState(f, 'idle'); this.emit('release', { by: f.slot, escaped });
  }
  _grabbed(f) {
    const h = f.heldBy;
    if (!h || h.dead || h.held !== f) { f.heldBy = null; this._setState(f, f.grounded ? 'idle' : 'fall'); return; }
    const pr = f.pr;
    if (pr.atk || pr.spc || pr.jump || pr.shield || pr.grab || f.flickT === 0) f.escape++;
    this._face(f, h.x - f.x, h.y - f.y);
    f.vx = f.vy = 0;
  }

  // ---------- shield / dodge ----------
  _shield(f) {
    const inp = f.inp;
    f.vx *= 0.6; f.vy *= 0.6;
    f.shieldHP -= 0.0028;
    if (f.shieldHP <= 0) { this._shieldBreak(f); return; }
    if (!inp.shield) { this._setState(f, 'idle'); f.lag = 3; return; }
    if (this._want(f, 'jump')) { this._eat(f, 'jump'); this._setState(f, 'jumpsquat'); f.squat = f.attrs.jumpsquat; f.shortHop = false; return; }
    if (this._want(f, 'grab') || this._want(f, 'atk')) { this._eat(f, 'grab'); this._eat(f, 'atk'); this._startMove(f, 'grab', { aimX: f.face[0], aimY: f.face[1] }); return; }
    if (f.flickT === 0 && Math.hypot(inp.x, inp.y) > 0.6) {
      f.dodgeDir = P.norm(inp.x, inp.y); f.dodgeT = 0; f.airDodge = false; this._setState(f, 'dodge'); f.shieldHP -= 0.05; sfxCall('whoosh', { vol: 0.5 });
    }
  }
  _dodge(f) {
    f.dodgeT++;
    const t = f.dodgeT;
    if (f.airDodge) {
      const sp = t < 10 ? 4.4 : 1.0;
      if (t === 1) { f.vx = f.dodgeDir[0] * 4.6 * this.fieldScale; f.vy = f.dodgeDir[1] * 3.6 * this.fieldScale; f.vz = Math.max(f.vz * 0.2, 0); }
      else if (t > 8) { f.vx *= 0.88; f.vy *= 0.88; }
      void sp;
      f.vz *= 0.8;
      if (t >= 24) { f.airDodge = false; this._setState(f, 'fall'); }
      return;
    }
    if (t < 20) { const k = t < 4 ? 0.3 : 1; f.vx = f.dodgeDir[0] * 4.2 * this.fieldScale * k * (1 - t / 26); f.vy = f.dodgeDir[1] * 3.4 * this.fieldScale * k * (1 - t / 26); }
    else { f.vx *= 0.6; f.vy *= 0.6; }
    if (f.grounded) P.clampToArena(f, this._arena(), P.WALK_INSET);
    if (t >= 26) { this._setState(f, f.inp.shield ? 'shield' : 'idle'); f.lag = 2; }
  }

  // ---------- hitstun / knockdown ----------
  _hitstun(f) {
    const inp = f.inp;
    f.stun--;
    f.vx *= P.LAUNCH_DRAG; f.vy *= P.LAUNCH_DRAG;
    if (f.state === 'launch') { f.vx += inp.x * 0.07; f.vy += inp.y * 0.05; } // DI
    if (f.pr.shield || this._want(f, 'shield')) f.techBuf = 10;
    if (f.spin && Math.abs(f.vz) + Math.hypot(f.vx, f.vy) > 4) f.rot += f.spin; else f.rot *= 0.8;
    if (f.grounded) { f.vx *= 0.9; f.vy *= 0.9; }
    if (f.stun <= 0) {
      f.rot = 0; f.spin = 0;
      if (!f.grounded) { f.state = 'fall'; f.stateT = 0; f.animT = 0; }
      else this._setState(f, 'idle');
    }
  }
  _knockdown(f) {
    f.vx *= 0.8; f.vy *= 0.8;
    if (f.stateT >= 38) { this._setState(f, 'getup'); f.invuln = Math.max(f.invuln, 26); }
  }
  _getup(f) {
    f.vx *= 0.8; f.vy *= 0.8;
    if (f.stateT >= 22) { this._setState(f, 'idle'); }
  }
  _dizzy(f) {
    f.stun--; f.vx *= 0.9; f.vy *= 0.9;
    if (f.stateT % 14 === 2) this.fx.ring(f.x, f.y, f.z + 52, '#ff8', 6, 0.3, 10);
    if (f.stun <= 0) { f.shieldHP = 0.4; this._setState(f, f.grounded ? 'idle' : 'fall'); }
  }
  _onLand(f) {
    f.grounded = true; f.z = 0; f.jumpsLeft = f.attrs.airJumps; f.upUsed = false; f.airDodgeUsed = false; f.airDodge = false; f.rot = 0; f.spin = 0;
    this.fx.dust(f.x, f.y, 4); sfxCall('land', { vol: 0.5 });
    const s = f.state;
    if (s === 'launch' || s === 'hitstun') {
      if (f.techBuf > 0) { f.techBuf = 0; f.invuln = 14; this._setState(f, 'getup'); f.vx *= 0.3; f.vy *= 0.3; this.fx.ring(f.x, f.y, 4, '#fff', 8, 4, 10); return; }
      if (f.launchKB >= 52 && f.vz < -2.5) { f.vz = 0; this._setState(f, 'knockdown'); f.vx *= 0.5; f.vy *= 0.5; this.fx.addShake(3); this.emit('knockdown', { slot: f.slot }); return; }
      if (f.stun <= 0) this._setState(f, 'idle'); else f.vz = 0;
      return;
    }
    if (s === 'dizzy') { f.vz = 0; return; }
    if (s === 'aerial' || s === 'special') {
      const m = f.move;
      if (m && s === 'aerial' && f.moveT < m.total) { f.lag = clamp(Math.round((m.total - f.moveT) * 0.4), 5, 16); }
      this._cancelMove(f); this._setState(f, 'idle'); return;
    }
    if (s === 'dodge') { f.airDodge = false; this._setState(f, 'idle'); f.lag = 6; return; }
    if (s === 'jump' || s === 'fall') { this._setState(f, 'idle'); f.lag = 2; return; }
    if (s === 'respawn') return;
  }

  // ---------- physics integration ----------
  _integrate(f) {
    const a = f.attrs, arena = this._arena();
    if (f.state === 'grabbed' || f.state === 'hold' && false) return;
    const nearTop = false; void nearTop;
    f.x += f.vx; f.y += f.vy;
    const inside = P.inArena(arena, f.x, f.y);
    const wasGround = f.grounded;
    // gravity / vertical
    if (f.state === 'respawn') { f.z += f.vz; f.grounded = false; return; }
    if (f.grounded && inside && f.z === 0 && f.vz <= 0) {
      // standing / sliding on the floor
      const unclamped = f.state === 'launch' || (f.state === 'hitstun' && f.launchKB >= 30);
      if (!unclamped && !(f.state === 'dodge')) { P.clampToArena(f, arena, 3); }
      if (!P.inArena(arena, f.x, f.y)) { f.grounded = false; }
      return;
    }
    if (f.grounded && !inside) { f.grounded = false; f.vz = Math.min(f.vz, 0); }
    // airborne (or outside = no floor)
    let g = a.gravity;
    if (f.state === 'launch' || f.state === 'hitstun') g *= P.GRAVITY_LAUNCH;
    f.vz = Math.max(-a.terminal * (f.state === 'launch' ? 1.5 : 1), f.vz - g);
    f.z += f.vz;
    const insideNow = P.inArena(arena, f.x, f.y);
    if (!insideNow) {
      if (f.z < -3) f.below = true;
      this._edgeAssist(f, arena);
    } else if (f.below) {
      // fell below the floor level outside, now under the stage: hit the side wall and bounce out
      if (f.z < 0) {
        const e = P.edgeInfo(arena, f.x, f.y);
        const cx = arena.x + arena.w / 2, cy = arena.y + arena.h / 2;
        const dx = f.x - cx, dy = f.y - cy;
        // push out through the nearest side
        const sx = arena.w / 2 - Math.abs(dx), sy = arena.h / 2 - Math.abs(dy);
        if (sx < sy) { f.x = cx + Math.sign(dx || 1) * (arena.w / 2 + 1); f.vx = Math.sign(dx || 1) * Math.abs(f.vx) * 0.5; }
        else { f.y = cy + Math.sign(dy || 1) * (arena.h / 2 + 1); f.vy = Math.sign(dy || 1) * Math.abs(f.vy) * 0.5; }
        void e;
      } else f.below = false;
    }
    if (f.z <= 0 && f.vz <= 0 && P.inArena(arena, f.x, f.y) && !f.below) { f.z = 0; f.vz = Math.min(0, f.vz); this._onLandFromAir(f, wasGround); }
    else if (f.z > 0) f.grounded = false;
    if (f.z >= 0 && f.below && !P.inArena(arena, f.x, f.y)) f.below = false;
  }
  _onLandFromAir(f, wasGround) {
    if (f.grounded && wasGround) return;
    const vzHit = f.vz;
    f.vz = 0;
    this._onLand(f);
    void vzHit;
  }
  _edgeAssist(f, arena) {
    // forgiving ledge catch so recovery is possible: close to the rim, not too deep, moving toward the stage
    if (!(AIR_ACTIONABLE[f.state] || f.state === 'special' || f.state === 'aerial')) return;
    if (f.z < -46 || f.z > 40) return;
    const e = P.edgeInfo(arena, f.x, f.y);
    if (e.d > 22 || e.d === 0) return;
    const inp = f.inp;
    const toA = P.norm(e.nx - f.x, e.ny - f.y);
    if (inp.x * toA[0] + inp.y * toA[1] < 0.35 && !(f.state === 'special' && f.move && f.move.kind === 'recover')) return;
    const inx = arena.x + arena.w / 2, iny = arena.y + arena.h / 2;
    const back = P.norm(inx - e.nx, iny - e.ny);
    f.x = e.nx + back[0] * 8; f.y = e.ny + back[1] * 6; f.z = 0; f.vz = 0; f.vx = back[0] * 1.2; f.vy = back[1] * 0.9;
    f.below = false; f.grounded = true; f.invuln = Math.max(f.invuln, 26);
    this._cancelMove(f); this._onLand(f); this._setState(f, 'idle'); f.lag = 4;
    this.fx.text(f.x, f.y, 50, 'SAVED!', '#9ff', 10, 40); this.emit('edge', { slot: f.slot });
  }

  // ---------- KO / respawn ----------
  _checkKO(f) {
    if (f.dead || f.out) return;
    const arena = this._arena();
    let reason = null;
    if (P.inBlast(arena, f.x, f.y)) reason = 'blast';
    else if (f.z < -P.FALL_KO_DEPTH) reason = 'fall';
    else if (f.z > P.SKY_KO) reason = 'sky';
    if (!reason) return;
    this._ko(f, reason);
  }
  _ko(f, reason) {
    const arena = this._arena();
    f.dead = true; f.falls++; f.stocks--; f.respawnT = 80; this._cancelMove(f); f.collides = false;
    const att = f.lastHitBy && this.t - f.lastHitT < 360 && f.lastHitBy !== f ? f.lastHitBy : null;
    if (att) att.kos++; else f.selfDestructs++;
    // blast point projected into the view
    let ex = clamp(f.x, arena.x - 40, arena.x + arena.w + 40), ey = clamp(f.y, arena.y - 40, arena.y + arena.h + 40);
    if (this.cam) { const hw = this.viewW / this.cam.zoom / 2 - 110, hh = this.viewH / this.cam.zoom / 2 - 90; ex = clamp(ex, this.cam.cx - hw, this.cam.cx + hw); ey = clamp(ey, this.cam.cy - hh, this.cam.cy + hh); }
    this.fx.koBlast(ex, ey, reason === 'sky' ? 180 : 20, f.color);
    this.fx.text(ex, ey, 60, f.name + ' KO!', f.color, 16, 70);
    sfxCall('ko'); sfxCall('cheer', { vol: 0.5 }); this.fx.addShake(10);
    this.emit('ko', { slot: f.slot, by: att ? att.slot : null, reason, stocks: f.stocks, pct: Math.round(f.pct) });
    if (f.stocks <= 0) { f.out = true; f.elimOrder = ++this.elimCount; this.emit('eliminated', { slot: f.slot }); }
    f.state = 'dead'; f.vx = f.vy = f.vz = 0; f.held = null; f.heldBy = null;
    // release anyone holding / held
    for (const o of this.fighters) { if (o.held === f) { o.held = null; this._setState(o, 'idle'); } if (o.heldBy === f) { o.heldBy = null; this._setState(o, 'idle'); } }
  }
  _stepDead(f) {
    f.invincible = false;
    if (f.out) return;
    if (this.finishing) return;
    if (--f.respawnT > 0) return;
    const a = this._arena();
    f.dead = false; f.pct = 0; f.x = a.x + a.w / 2 + (f.idx - (this.fighters.length - 1) / 2) * 46; f.y = a.y + a.h * 0.45; f.z = 150; f.vx = f.vy = 0; f.vz = 0;
    f.grounded = false; f.below = false; f.shieldHP = 1; f.invuln = 200; f.jumpsLeft = f.attrs.airJumps; f.upUsed = false; f.rot = 0; f.spin = 0; f.lag = 0;
    f.lastHitBy = null; f.respawnWait = 150;
    f.face = [0, 1]; f.dir = 'S';
    this._setState(f, 'respawn');
    this.emit('respawn', { slot: f.slot });
  }
  _respawn(f) {
    f.vz = 0; f.vx = f.vy = 0;
    f.respawnWait--;
    const act = f.pr.atk || f.pr.spc || f.pr.jump || f.pr.shield || f.pr.grab || Math.hypot(f.inp.x, f.inp.y) > 0.5;
    f.animT++;
    if (act && f.respawnWait < 130 || f.respawnWait <= 0) { this._setState(f, 'fall'); f.vz = -0.5; f.jumpsLeft = f.attrs.airJumps; }
  }

  // ---------- end of match ----------
  _checkEnd() {
    if (this.finishing || this.state !== 'fight') return;
    const alive = this.fighters.filter((f) => !f.out);
    const teams = new Set(alive.map((f) => (f.team != null ? 't' + f.team : 'p' + f.idx)));
    if (teams.size <= 1) this._endMatch('stocks');
  }
  _endMatch(reason) {
    if (this.finishing) return;
    this.finishing = true; this.finishT = 0; this.endReason = reason;
    // rank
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
    // team games: every member shares the best placement of the team
    for (const r of res) if (r.f.team != null) { const b = teamBest.get(r.f.team); if (b == null || r.placement < b) teamBest.set(r.f.team, r.placement); }
    this.results = res.map((r) => ({
      slot: r.f.slot, idx: r.f.idx, kidId: r.f.kidId, name: r.f.name, colorSet: r.f.colorSet, controller: r.f.controller, team: r.f.team,
      placement: r.f.team != null ? 1 + [...teamBest.values()].filter((v) => v < teamBest.get(r.f.team)).length : r.placement, kos: r.f.kos, falls: r.f.falls, damageDealt: Math.round(r.f.damageDealt * 10) / 10,
      stocksLeft: Math.max(0, r.f.stocks), percent: Math.round(r.f.pct * 10) / 10, selfDestructs: r.f.selfDestructs,
    }));
    const winners = this.results.filter((r) => r.placement === 1);
    this.winnerSlot = winners.length === 1 ? winners[0].slot : null;
    for (const f of this.fighters) if (!f.dead && winners.some((w) => w.slot === f.slot) && !f.out) { this._cancelMove(f); this._setState(f, 'celebrate'); f.vx = f.vy = 0; }
    sfxCall('whistle'); sfxCall('winner'); sfxCall('cheer');
    this.fx.text(this.stage.arena.x + this.stage.arena.w / 2, this.stage.arena.y + this.stage.arena.h / 2, 80, reason === 'time' ? 'TIME!' : 'GAME!', '#fff', 30, 110);
    this.emit('end', { reason, winner: this.winnerSlot });
  }

  // =====================================================================================================
  // ----------------------------------------------- DRAW -----------------------------------------------
  // =====================================================================================================
  draw(ctx, w, h) {
    this.viewW = w; this.viewH = h;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#10141c'; ctx.fillRect(0, 0, w, h);
    if (!this.loaded || !this.cam) { this._drawText(ctx, 'Loading...', w / 2, h / 2, 28, '#fff'); ctx.restore(); return; }
    const cam = this.cam;
    const live = this.fighters.filter((f) => !f.dead && !f.out);
    if (cam.vw !== w || cam.vh !== h) { cam.snap = true; cam.update(this.fighters, w, h, this.projectiles); }
    const sh = this.fx.shake;
    ctx.translate((Math.random() - 0.5) * sh * 2, (Math.random() - 0.5) * sh * 2);
    this._drawStage(ctx, cam, w, h);
    // sprites sorted by depth
    const items = [];
    for (const f of this.fighters) if (!f.dead) items.push({ y: f.y, d: () => this._drawFighter(ctx, cam, f), s: () => this._drawShadow(ctx, cam, f) });
    for (const p of this.projectiles) items.push({ y: p.y, d: () => this._drawProjectile(ctx, cam, p), s: () => {} });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.s();
    for (const it of items) it.d();
    this.fx.draw(ctx, cam);
    if (this.debug) this._drawDebug(ctx, cam);
    for (const f of this.fighters) if (!f.dead) this._drawTag(ctx, cam, f);
    ctx.restore();
    if (this.fx.flash > 0) { ctx.save(); ctx.globalAlpha = this.fx.flash; ctx.fillStyle = this.fx.flashColor; ctx.fillRect(0, 0, w, h); ctx.restore(); }
    this._drawHUD(ctx, w, h);
    this._drawOverlay(ctx, w, h);
    void live;
  }
  _drawText(ctx, str, x, y, size, color, stroke = '#000') {
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold ${size}px "Arial Black", Impact, sans-serif`;
    ctx.lineWidth = Math.max(3, size / 6); ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.strokeText(str, x, y);
    ctx.fillStyle = color; ctx.fillText(str, x, y); ctx.restore();
  }
  _drawStage(ctx, cam, w, h) {
    const s = this.stage, z = cam.zoom, a = this._arena();
    ctx.imageSmoothingEnabled = false;
    if (this.bg) ctx.drawImage(this.bg, cam.sx(0), cam.sy(0), s.w * z, s.h * z);
    else {
      const x0 = cam.sx(0), y0 = cam.sy(0);
      const g = ctx.createLinearGradient(0, y0, 0, y0 + s.h * z); g.addColorStop(0, '#2c6b36'); g.addColorStop(1, '#3f8a45');
      ctx.fillStyle = g; ctx.fillRect(x0, y0, s.w * z, s.h * z);
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2;
      for (let i = 0; i <= 10; i++) { const x = cam.sx(a.x + (a.w * i) / 10); ctx.beginPath(); ctx.moveTo(x, cam.sy(a.y)); ctx.lineTo(x, cam.sy(a.y + a.h)); ctx.stroke(); }
    }
    if (this.showArena) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
      ctx.strokeRect(cam.sx(a.x), cam.sy(a.y), a.w * z, a.h * z);
      ctx.restore();
    }
  }
  _drawShadow(ctx, cam, f) {
    if (f.z < -2 && !P.inArena(this._arena(), f.x, f.y)) return;
    const z = cam.zoom, k = clamp(1 - f.z / 260, 0.35, 1);
    ctx.save(); ctx.globalAlpha = 0.38 * k; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(cam.sx(f.x), cam.sy(f.y), (f.radius + 2) * z * k, (f.radius * 0.5 + 1) * z * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    if (f.state === 'respawn') {
      ctx.save(); ctx.strokeStyle = f.color; ctx.lineWidth = 3; ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.ellipse(cam.sx(f.x), cam.sy(f.y, f.z), 26 * z, 13 * z, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = f.color; ctx.globalAlpha = 0.25; ctx.fill(); ctx.restore();
    }
  }
  _animFor(f) {
    const s = f.state;
    const m = f.move;
    switch (s) {
      case 'run': return { a: 'run', tick: f.animT * clamp(Math.hypot(f.vx, f.vy) / f.attrs.run, 0.5, 1.3) };
      case 'idle': return { a: 'idle', tick: f.animT };
      case 'jumpsquat': return { a: 'jump', p: 0 };
      case 'jump': return { a: 'jump', tick: f.animT };
      case 'fall': case 'respawn': return { a: s === 'respawn' ? 'idle' : 'fall', tick: f.animT };
      case 'attack': case 'smash': case 'aerial': case 'special': case 'grab': case 'throw':
        if (m) return { a: m.anim, p: clamp((f.moveT + (f.charging ? 0 : 0)) / m.total, 0, 1) };
        return { a: 'idle', tick: f.animT };
      case 'taunt': return { a: 'taunt', p: m ? clamp(f.moveT / m.total, 0, 0.999) : 0 };
      case 'hold': return { a: 'throw', p: 0.45 };
      case 'grabbed': case 'hitstun': case 'launch': return { a: 'hurt', tick: f.animT };
      case 'knockdown': return { a: 'knockdown', p: clamp(f.stateT / 18, 0, 1) };
      case 'getup': return { a: 'getup', p: clamp(f.stateT / 22, 0, 1) };
      case 'shield': return { a: 'shield', tick: f.animT };
      case 'dodge': return { a: 'run', tick: f.animT * 1.6 };
      case 'dizzy': return { a: 'hurt', tick: f.animT };
      case 'celebrate': return { a: 'celebrate', tick: f.animT };
      default: return { a: 'idle', tick: f.animT };
    }
  }
  _drawFighter(ctx, cam, f) {
    if (!f.kid || !f.canvas) return;
    const z = cam.zoom, an = this._animFor(f);
    const fr = an.p != null ? frameForProgress(f.kid, an.a, f.dir, an.p) : frameFor(f.kid, an.a, f.dir, an.tick);
    let sx = cam.sx(f.x), sy = cam.sy(f.y, f.z);
    let alpha = 1;
    if (f.z < 0 && !P.inArena(this._arena(), f.x, f.y)) alpha = clamp(1 + f.z / (P.FALL_KO_DEPTH * 1.1), 0.25, 1);
    if (f.invuln > 0 && f.state !== 'respawn' && f.state !== 'getup' && f.state !== 'dodge') alpha *= this.t % 6 < 3 ? 0.45 : 0.9;
    if (f.state === 'respawn') alpha *= 0.85;
    if (f.state === 'dodge') alpha *= 0.5;
    const opts = { flip: fr.flip, scale: z, alpha, rot: f.rot };
    if (f.charging) { sx += (Math.random() - 0.5) * 2 * z; }
    if (f.state === 'dizzy') sx += Math.sin(f.animT * 0.5) * 2 * z;
    if (f.state === 'shield') { this._drawShield(ctx, cam, f); }
    drawFrame(ctx, f.kid, f.canvas, fr.frameIdx, sx, sy, opts);
    if (f.flashT > 0 && f.hitlag > 0) {
      drawFrame(ctx, f.kid, getSilhouette(f.kid, [255, 255, 255]), fr.frameIdx, sx, sy, { flip: fr.flip, scale: z, alpha: 0.65, rot: f.rot });
    }
    if (f.charging) {
      drawFrame(ctx, f.kid, getSilhouette(f.kid, [255, 230, 90]), fr.frameIdx, sx, sy, { flip: fr.flip, scale: z, alpha: 0.25 + 0.25 * Math.sin(f.charge * 0.6), rot: f.rot });
    }
  }
  _drawShield(ctx, cam, f) {
    const z = cam.zoom, r = (16 + 15 * f.shieldHP) * z;
    ctx.save();
    ctx.globalAlpha = 0.28 + 0.2 * f.shieldHP; ctx.fillStyle = f.color;
    ctx.beginPath(); ctx.ellipse(cam.sx(f.x), cam.sy(f.y, f.z + 22), r, r * 1.15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.8; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }
  _drawProjectile(ctx, cam, p) {
    const z = cam.zoom, x = cam.sx(p.x), y = cam.sy(p.y, p.z);
    ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
    ctx.fillStyle = '#8a4b1f'; ctx.beginPath(); ctx.ellipse(0, 0, 11 * z, 6.5 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8d8c0'; ctx.lineWidth = Math.max(1, 1.6 * z); ctx.beginPath(); ctx.moveTo(-4 * z, 0); ctx.lineTo(4 * z, 0); ctx.stroke();
    for (let i = -2; i <= 2; i += 2) { ctx.beginPath(); ctx.moveTo(i * 1.6 * z, -2 * z); ctx.lineTo(i * 1.6 * z, 2 * z); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.3; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(cam.sx(p.x), cam.sy(p.y), 8 * z, 4 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  _drawTag(ctx, cam, f) {
    const z = cam.zoom;
    if (f.z < 0 && !P.inArena(this._arena(), f.x, f.y)) { if (f.z < -80) return; }
    let top = -44;
    if (f.kid) { const an = this._animFor(f); const fr = an.p != null ? frameForProgress(f.kid, an.a, f.dir, an.p) : frameFor(f.kid, an.a, f.dir, an.tick); const b = frameBox(f.kid, fr.frameIdx); top = b.oy; }
    const x = cam.sx(f.x), y = cam.sy(f.y, f.z) + (top - 12) * z;
    ctx.save();
    ctx.fillStyle = f.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x - 6, y - 8); ctx.lineTo(x + 6, y - 8); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.font = 'bold 12px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    const label = (f.controller === 'cpu' ? 'CPU' : PNAME[f.slot]);
    ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(label, x, y - 9); ctx.fillStyle = f.color; ctx.fillText(label, x, y - 9);
    ctx.restore();
  }
  _drawDebug(ctx, cam) {
    ctx.save(); ctx.font = '10px monospace'; ctx.fillStyle = '#fff';
    for (const f of this.fighters) {
      if (f.dead) continue;
      const x = cam.sx(f.x), y = cam.sy(f.y, f.z);
      ctx.strokeStyle = '#0f0'; ctx.beginPath(); ctx.ellipse(x, cam.sy(f.y), f.radius * cam.zoom, f.radius * cam.zoom * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
      if (f.hbox && f.move && f.moveT >= f.move.startup && f.moveT <= f.move.hitEnd) { ctx.strokeStyle = '#f33'; ctx.beginPath(); ctx.ellipse(cam.sx(f.hbox.x), cam.sy(f.hbox.y, f.hbox.z), f.hbox.r * cam.zoom, f.hbox.r * cam.zoom * 0.8, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillText(`${f.state} z${f.z.toFixed(0)} v${f.vx.toFixed(1)},${f.vy.toFixed(1)},${f.vz.toFixed(1)}`, x - 30, y + 12);
    }
    ctx.restore();
  }

  _drawHUD(ctx, w, h) {
    const n = this.fighters.length;
    const pw = Math.min(236, (w - 24) / n - 10), ph = 76, gap = 10;
    const total = n * pw + (n - 1) * gap;
    const x0 = (w - total) / 2, y0 = h - ph - 10;
    this.fighters.forEach((f, i) => {
      const x = x0 + i * (pw + gap), y = y0;
      ctx.save();
      ctx.globalAlpha = f.out ? 0.5 : 1;
      ctx.fillStyle = 'rgba(8,10,16,0.78)'; ctx.fillRect(x, y, pw, ph);
      ctx.fillStyle = f.color; ctx.fillRect(x, y, pw, 5);
      ctx.strokeStyle = f.color; ctx.lineWidth = 1.5; ctx.strokeRect(x + 0.5, y + 0.5, pw - 1, ph - 1);
      // portrait
      const ps = 56, px = x + 8, py = y + 12;
      ctx.fillStyle = '#222'; ctx.fillRect(px, py, ps, ps);
      const im = this.portraits.get(f.kidId);
      if (im) {
        ctx.imageSmoothingEnabled = true;
        const sc = Math.min(ps / im.naturalWidth, ps / im.naturalHeight);
        const dw = im.naturalWidth * sc, dh = im.naturalHeight * sc;
        ctx.save(); ctx.beginPath(); ctx.rect(px, py, ps, ps); ctx.clip();
        ctx.drawImage(im, px + (ps - dw) / 2, py + (ps - dh) / 2, dw, dh); ctx.restore();
      } else if (f.kid && f.canvas) {
        const fr = f.kid.frames[frameFor(f.kid, 'idle', 'S', 0).frameIdx]; if (fr) { ctx.imageSmoothingEnabled = false; const sc = Math.min((ps - 4) / fr.w, (ps - 4) / fr.h); ctx.drawImage(f.canvas, fr.x, fr.y, fr.w, fr.h, px + (ps - fr.w * sc) / 2, py + (ps - fr.h * sc) / 2, fr.w * sc, fr.h * sc); }
      }
      ctx.strokeStyle = f.color; ctx.lineWidth = 2; ctx.strokeRect(px, py, ps, ps);
      // tag
      ctx.fillStyle = f.color; ctx.fillRect(px, py + ps - 14, 26, 14);
      ctx.fillStyle = '#000'; ctx.font = 'bold 11px Arial, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.fillText(f.controller === 'cpu' ? 'CPU' : PNAME[f.slot], px + 13, py + ps - 7);
      // name
      ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = 'bold 13px Arial, sans-serif'; ctx.textBaseline = 'top';
      const nm = (f.name || '').slice(0, 14);
      ctx.fillText(nm, px + ps + 8, y + 10);
      // percent
      const pc = Math.floor(f.pct);
      const t = clamp(pc / 180, 0, 1);
      const col = `rgb(255,${Math.round(255 - 200 * t)},${Math.round(255 - 230 * t)})`;
      ctx.font = 'bold 30px "Arial Black", Impact, sans-serif'; ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 4; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round';
      const pt = f.out ? 'OUT' : pc + '%';
      ctx.strokeText(pt, px + ps + 8, y + 56); ctx.fillStyle = f.out ? '#888' : col; ctx.fillText(pt, px + ps + 8, y + 56);
      // stocks
      const sx0 = px + ps + 8, sy0 = y + 63;
      const stk = Math.max(0, f.stocks);
      if (stk <= 5) for (let k = 0; k < stk; k++) { ctx.fillStyle = f.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(sx0 + 6 + k * 15, sy0 + 5, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      else { ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(sx0 + 6, sy0 + 5, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = 'bold 12px Arial'; ctx.fillText('x' + stk, sx0 + 15, sy0 - 1); }
      ctx.restore();
    });
    if (this.timeLeft != null) {
      const sec = Math.max(0, Math.ceil(this.timeLeft / TICK_HZ));
      this._drawText(ctx, Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'), w / 2, 26, 26, sec <= 10 ? '#ff6b6b' : '#fff');
    }
  }
  _drawOverlay(ctx, w, h) {
    if (this.state === 'countdown') {
      const c = this.countT;
      const n = c < 60 ? '3' : c < 120 ? '2' : c < 180 ? '1' : 'GO!';
      const ph = c < 180 ? (c % 60) / 60 : 0;
      this._drawText(ctx, n, w / 2, h * 0.38, 110 * (1.25 - 0.25 * ph) * (h / 540), '#ffe066');
    } else if (this.goT > 0) {
      this._drawText(ctx, 'GO!', w / 2, h * 0.3, 84 * (h / 540) * (1 + (36 - this.goT) / 140), '#7dff7d');
    }
    if (this.paused && this.pauseOverlay !== false) { ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, w, h); ctx.restore(); this._drawText(ctx, 'PAUSED', w / 2, h / 2, 60, '#fff'); }
    if (this.finishing) {
      const a = clamp(this.finishT / 20, 0, 1);
      ctx.save(); ctx.globalAlpha = a; this._drawText(ctx, this.endReason === 'time' ? 'TIME!' : 'GAME!', w / 2, h * 0.36, 120 * (h / 540), '#fff'); ctx.restore();
    }
  }
}

function approach(v, target, step) { return v < target ? Math.min(target, v + step) : Math.max(target, v - step); }

export function createBattle(config) { return new Battle(config); }
export async function prepareBattle(config) { const b = new Battle(config); await b.ready; return b; }
