// pokemonTactics/js/tempo.js -- BATTLE SPEED (Fire Emblem's game speed / animation skip): how long what the sim decided is SHOWN. The sim never sees it:
// a stage ends in the same state at every speed (the speed test checks the canonical JSON).
//
//   SPEEDS                           ['1x', '2x', '4x', 'skip'];  DEFAULT_SPEED '2x'
//   scaledTiming(TIMING, speed)      every value divided by the factor (1, 2, 4; skip 4), at least 1 frame; msgHold stays at least 20 frames unless skip
//   nextSpeed(speed, dir)            the next / previous setting (left / right on the SPEED row)
//   speedWord(speed)                 the words.js key of a setting (tx1x tx2x tx4x txSkip)
//                                    cps (letters a frame) goes UP with the speed; faint / clear / strike / pop keep a floor (FAINT_FLOOR ...) unless skip
//   SKIP_HOLD                        frames a SKIP result is still held (20)
//   FAST_HOLD                        frames one B TAP keeps the enemy phase at 4x; HOLDING B (the input layer's isDown, read each frame) keeps it there
//                                    while it is down (A, B and START never repeat: pokemonarena/js/input.js)
// Pure ES module.

export const SPEEDS = Object.freeze(['1x', '2x', '4x', 'skip']);
export const DEFAULT_SPEED = '2x';
export const SKIP_HOLD = 20;
export const FAST_HOLD = 30;
/** Frames a faint, the VICTORY / defeat banner, a strike and a damage number keep at ANY speed but SKIP (F87, F83, F161). */
export const FAINT_FLOOR = 40, CLEAR_FLOOR = 90, STRIKE_FLOOR = 8, POP_FLOOR = 32;
const FACTOR = Object.freeze({ '1x': 1, '2x': 2, '4x': 4, skip: 4 });

export function speedOf(v) { return SPEEDS.includes(v) ? v : DEFAULT_SPEED; }

const memo = new Map();
export function scaledTiming(TIMING, speed) {
  const sp = speedOf(speed);
  let t = memo.get(sp);
  if (t && t.__src === TIMING) return t;
  const f = FACTOR[sp], out = {};
  for (const k of Object.keys(TIMING)) out[k] = Math.max(1, Math.round(TIMING[k] / f));
  if (sp !== 'skip') out.msgHold = Math.max(Math.min(20, TIMING.msgHold), out.msgHold);
  // the letters a frame go UP with the speed (1, 2, 4; skip: the whole line at once)
  if (TIMING.cps !== undefined) out.cps = sp === 'skip' ? 999 : TIMING.cps * f;
  // FLOORS (F87 / F83): a faint and the VICTORY banner are moments, not waits: they never shrink below FAINT_FLOOR / CLEAR_FLOOR frames (SKIP excepted),
  // and a strike keeps STRIKE_FLOOR frames so its lunge always has an out, a contact and a way back
  if (sp !== 'skip') {
    if (TIMING.faint !== undefined) out.faint = Math.max(Math.min(FAINT_FLOOR, TIMING.faint), out.faint);
    if (TIMING.clear !== undefined) out.clear = Math.max(Math.min(CLEAR_FLOOR, TIMING.clear), out.clear);
    if (TIMING.strike !== undefined) out.strike = Math.max(Math.min(STRIKE_FLOOR, TIMING.strike), out.strike);
    if (TIMING.pop !== undefined) out.pop = Math.max(Math.min(POP_FLOOR, TIMING.pop), out.pop);
  }
  out.skip = sp === 'skip';
  Object.defineProperty(out, '__src', { value: TIMING, enumerable: false });
  t = Object.freeze(out);
  memo.set(sp, t);
  return t;
}
export function nextSpeed(speed, dir = 1) { const i = SPEEDS.indexOf(speedOf(speed)); return SPEEDS[(i + SPEEDS.length + (dir < 0 ? -1 : 1)) % SPEEDS.length]; }
export function speedWord(speed) { return { '1x': 'tx1x', '2x': 'tx2x', '4x': 'tx4x', skip: 'txSkip' }[speedOf(speed)]; }
