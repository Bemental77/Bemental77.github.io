// menus/framepace.js - frame pacing for the battle screen: a FIXED 60 Hz sim step driven by a proper accumulator, plus the render
// interpolation factor. RENDER-SIDE ONLY: nothing in here touches the sim; the sim only ever sees "step N times now".
//
// How it works ("run slightly ahead, display wall-clock time"):
//   * owed += dt each animation frame; the sim steps while owed > 0 (owed -= STEP per step), so after stepping owed is in (-STEP, 0]:
//     the sim state is at most one tick AHEAD of the wall clock and the frame shows the wall-clock moment between the last two states:
//     alpha = 1 + owed / STEP  (1 = the newest state, no added input latency at 60 Hz; 0.5 on the first of two 120 Hz frames, ...).
//   * dt is SNAPPED to the exact 60 Hz grid when a frame lands within a hair of a multiple (60 / 59.94 / 30 Hz hiccups) or a divisor
//     (120 / 180 / 240 Hz) of the tick, so rAF timestamp jitter and the 59.94 Hz drift never turn into a 0-step / 2-step frame.
//     144 / 165 / 75 Hz displays are not on the grid: they get 0 or 1 steps per frame and the interpolation makes the motion uniform.
//   * a long gap (tab hidden, debugger) resumes with one step instead of fast-forwarding; a slow machine is capped at MAXSTEPS per frame
//     and the debt is dropped (the match slows down, never spirals).
export const STEP = 1000 / 60;
export const MAXSTEPS = 5;
export const MAXDT = 100;       // ms of catch-up we are willing to run after one slow frame
export const HIDDEN = 250;      // a frame gap longer than this is a hidden tab / stall: do not fast-forward
const SNAP_MULT = 0.5;          // ms: |dt - n * STEP| below this snaps to n steps (n = 1..4)
const SNAP_LOCKED = 1.6;        // ms: the same for n = 1 once the display has proven to be a steady 60 Hz one (EMA of dt within LOCK of STEP): absorbs timestamp jitter
const LOCK = 0.35;
const SNAP_DIV = 0.7;           // ms: |dt - STEP / n| below SNAP_DIV / n snaps to the exact divisor (n = 2, 3, 4)
const EPS = 1e-6;

export class FramePacer {
  constructor(o = {}) {
    this.step = o.step || STEP;
    this.owed = 0;              // ms owed to the sim; <= 0 right after stepping
    this.last = null;
    this.alpha = 1;             // render interpolation: 0 = previous sim state, 1 = newest
    this.dropped = 0;           // ticks given up because the machine could not keep up (cap) - for debugging
    this.snap = true;
    this.ema = 0;               // running mean of normal frame deltas (ms); a steady ~16.67 means a 60 Hz display
  }
  /** forget the clock (pause / resume / first frame): the next frame owes exactly nothing */
  reset(now) { this.last = now == null ? null : now; this.owed = 0; this.alpha = 1; this.ema = 0; }
  /** snap a raw frame delta to the 60 Hz grid when it is within tolerance */
  snapDt(dt) {
    const S = this.step;
    if (!this.snap) return dt;
    const tol = this.ema && Math.abs(this.ema - S) < LOCK ? SNAP_LOCKED : SNAP_MULT;
    for (let n = 1; n <= 4; n++) if (Math.abs(dt - n * S) < (n === 1 ? tol : SNAP_MULT)) return n * S;
    for (let n = 2; n <= 4; n++) if (Math.abs(dt - S / n) < SNAP_DIV / n) return S / n;
    return dt;
  }
  /** call once per animation frame with the rAF timestamp; returns how many sim ticks to run NOW (then read .alpha for the draw) */
  advance(now) {
    const S = this.step;
    if (this.last == null) { this.last = now; this.owed = 0; this.alpha = 1; return 0; }
    let dt = now - this.last; this.last = now;
    if (!(dt > 0)) { this.alpha = this.owed < 0 ? 1 + this.owed / S : 1; return 0; }        // same timestamp twice / clock went back
    if (dt > HIDDEN) dt = S;                                                                 // hidden tab: resume with one step
    else if (dt > MAXDT) dt = MAXDT;
    if (dt > 4 && dt < 40) this.ema = this.ema ? this.ema + (dt - this.ema) * 0.05 : dt;
    dt = this.snapDt(dt);
    this.owed += dt;
    let n = 0;
    while (this.owed > EPS && n < MAXSTEPS) { this.owed -= S; n++; }
    if (this.owed > EPS) { this.dropped += Math.ceil(this.owed / S); this.owed = 0; }       // cannot keep up: drop the debt
    if (this.owed > -EPS) this.owed = 0;                                                     // float dust
    this.alpha = 1 + this.owed / S;
    if (this.alpha > 1) this.alpha = 1; else if (this.alpha < 0) this.alpha = 0;
    return n;
  }
  /** the sim could not step (online: waiting for the peer's input): do not build debt, show the newest state */
  stall() { if (this.owed > 0) this.owed = 0; this.alpha = 1; }
}
