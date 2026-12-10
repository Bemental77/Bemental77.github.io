// engine/dmath.js - DETERMINISTIC math for the fighting-game simulation (used by online lockstep play).
// Math.sin / cos / pow / hypot are allowed to differ in the last bit between JavaScript engines (V8 vs JavaScriptCore vs SpiderMonkey).
// Two browsers running the same simulation must agree EXACTLY, so the simulation uses these instead: they only use + - * / sqrt and
// bit tricks, which IEEE-754 makes identical everywhere. Accuracy is about 1e-15 (relative), the same as the native functions.
//   sin(x) cos(x)    x in radians (any finite value; argument reduction is exact enough for |x| < ~1e6)
//   pow(x, y)        x^y (x > 0 any y; x == 0; x < 0 only for integer y)
//   hypot(x, y)      sqrt(x*x + y*y)
//   log(x) exp(x)    natural log / exp

const dv = new DataView(new ArrayBuffer(8));

// ---- sin / cos: Cody-Waite reduction by pi/2 (fdlibm constants) + Taylor kernels on [-pi/4, pi/4]
const INV_PIO2 = 6.36619772367581382433e-01;
const P1 = 1.57079632673412561417e+00;    // pi/2, first 33 bits
const P2 = 6.07710050630396597660e-11;    // next 33 bits
const P3 = 2.02226624871116645580e-21;    // next 33 bits
// 1/n! by exact IEEE division (identical everywhere)
const FACT_INV = (() => { const a = [1]; let f = 1; for (let n = 1; n <= 24; n++) { f *= n; a.push(1 / f); } return a; })();
function kSin(r) {
  const z = r * r;
  let p = FACT_INV[19]; p = FACT_INV[17] - z * p; p = FACT_INV[15] - z * p; p = FACT_INV[13] - z * p; p = FACT_INV[11] - z * p;
  p = FACT_INV[9] - z * p; p = FACT_INV[7] - z * p; p = FACT_INV[5] - z * p; p = FACT_INV[3] - z * p; p = 1 - z * p;
  return r * p;
}
function kCos(r) {
  const z = r * r;
  let p = FACT_INV[20]; p = FACT_INV[18] - z * p; p = FACT_INV[16] - z * p; p = FACT_INV[14] - z * p; p = FACT_INV[12] - z * p;
  p = FACT_INV[10] - z * p; p = FACT_INV[8] - z * p; p = FACT_INV[6] - z * p; p = FACT_INV[4] - z * p; p = FACT_INV[2] - z * p; p = 1 - z * p;
  return p;
}
function reduce(x) {
  const k = Math.round(x * INV_PIO2);
  const r = ((x - k * P1) - k * P2) - k * P3;
  return { k, r };
}
export function sin(x) {
  if (!isFinite(x)) return NaN;
  if (x === 0) return x;
  const { k, r } = reduce(x), q = ((k % 4) + 4) % 4;
  return q === 0 ? kSin(r) : q === 1 ? kCos(r) : q === 2 ? -kSin(r) : -kCos(r);
}
export function cos(x) {
  if (!isFinite(x)) return NaN;
  const { k, r } = reduce(x), q = ((k % 4) + 4) % 4;
  return q === 0 ? kCos(r) : q === 1 ? -kSin(r) : q === 2 ? -kCos(r) : kSin(r);
}

// ---- log / exp
const LN2_HI = 6.93147180369123816490e-01;
const LN2_LO = 1.90821492927058770002e-10;
const INV_LN2 = 1.44269504088896338700e+00;
const SQRT2 = Math.sqrt(2);
function pow2(k) {   // 2^k for an integer k in [-1022, 1023], exact
  dv.setUint32(0, (k + 1023) << 20); dv.setUint32(4, 0);
  return dv.getFloat64(0);
}
export function log(x) {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  if (x === Infinity) return Infinity;
  let e = 0;
  if (x < 2.2250738585072014e-308) { x *= 18014398509481984; e = -54; }   // subnormal: scale by 2^54
  dv.setFloat64(0, x);
  const hi = dv.getUint32(0);
  const be = (hi >>> 20) & 0x7ff;
  e += be - 1023;
  dv.setUint32(0, (hi & 0x000fffff) | (1023 << 20));     // mantissa m in [1, 2)
  let m = dv.getFloat64(0);
  if (m > SQRT2) { m *= 0.5; e += 1; }                     // m in [sqrt(1/2), sqrt(2)]
  const s = (m - 1) / (m + 1), z = s * s;
  // log(m) = 2 s (1 + z/3 + z^2/5 + ... + z^12/25)
  let p = 1 / 25;
  for (let n = 23; n >= 1; n -= 2) p = 1 / n + z * p;
  const lm = 2 * s * p;
  return e * LN2_HI + (e * LN2_LO + lm);
}
export function exp(x) {
  if (x !== x) return NaN;
  if (x > 709.7) return Infinity;
  if (x < -745) return 0;
  const k = Math.round(x * INV_LN2);
  const r = (x - k * LN2_HI) - k * LN2_LO;
  let p = FACT_INV[16];
  for (let n = 15; n >= 0; n--) p = FACT_INV[n] + r * p;
  if (k > 1023) return p * pow2(1023) * pow2(k - 1023);
  if (k < -1022) return p * pow2(-1022) * pow2(k + 1022);
  return p * pow2(k);
}
function powInt(x, n) { let r = 1, b = x, e = Math.abs(n); while (e > 0) { if (e & 1) r *= b; b *= b; e >>>= 1; } return n < 0 ? 1 / r : r; }
export function pow(x, y) {
  if (y === 0) return 1;
  if (x !== x || y !== y) return NaN;
  const yi = Number.isInteger(y) && Math.abs(y) <= 1024;
  if (yi && Math.abs(y) <= 64) return powInt(x, y);
  if (x === 0) return y > 0 ? 0 : Infinity;
  if (x < 0) { if (!yi) return NaN; const r = exp(y * log(-x)); return (y & 1) ? -r : r; }
  if (x === Infinity) return y > 0 ? Infinity : 0;
  return exp(y * log(x));
}
export function hypot(x, y) { return Math.sqrt(x * x + y * y); }

export default { sin, cos, pow, hypot, log, exp };
