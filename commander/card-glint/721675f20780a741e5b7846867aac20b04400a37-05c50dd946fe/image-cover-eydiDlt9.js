function I(r = [300, 150]) {
  const [t, e] = r;
  if (!Number.isInteger(t) || !Number.isInteger(e) || t < 1 || e < 1 || t * e > 4194304)
    throw RangeError("Invalid raster size");
  if (typeof document < "u") return w(r);
  if (typeof OffscreenCanvas < "u") return new OffscreenCanvas(t, e);
  throw Error("Canvas2D preparation requires a document or OffscreenCanvas");
}
function y(r) {
  if ("getContext" in r) return r;
  const t = I([r.width, r.height]);
  try {
    const e = t.getContext("2d");
    if (!e) throw Error("Canvas2D raster unavailable");
    return e.drawImage(r, 0, 0), t;
  } catch (e) {
    throw f(t), e;
  } finally {
    r.close();
  }
}
function w(r) {
  const [t, e] = r;
  if (!Number.isInteger(t) || !Number.isInteger(e) || t < 1 || e < 1 || t * e > 4194304)
    throw RangeError("Invalid raster size");
  const n = document.createElement("canvas");
  return n.width = t, n.height = e, n;
}
async function p(r, t = !1) {
  if ("close" in r) return r;
  if ("transferToImageBitmap" in r)
    try {
      return r.transferToImageBitmap();
    } finally {
      f(r);
    }
  if (t)
    try {
      return await createImageBitmap(r);
    } finally {
      f(r);
    }
  return r;
}
function f(r) {
  "close" in r ? r.close() : r.width = r.height = 0;
}
let m = (r, t) => fetch(r, { ...t, mode: "cors" });
function C(r) {
  m = r;
}
function E(r, t) {
  return m(r, t);
}
function b(r) {
  if (!r || typeof r != "object" || Array.isArray(r)) throw Error("Invalid image fit");
  if (r.focalPoint !== void 0 && (!Array.isArray(r.focalPoint) || r.focalPoint.length !== 2 || !r.focalPoint.every((t) => Number.isFinite(t) && t >= 0 && t <= 1)))
    throw Error("Image focal point must be within 0..1");
  if (r.zoom !== void 0 && (!Number.isFinite(r.zoom) || r.zoom < 1 || r.zoom > 8))
    throw Error("Image zoom must be within 1..8");
}
function z(r, t, [e, n, o, a], s) {
  if (s && b(s), !(r > 0 && t > 0)) return [e, n, o, a];
  const u = Math.max(o / r, a / t) * (s?.zoom ?? 1), i = r * u, c = t * u, [l, h] = s?.focalPoint ?? [0.5, 0.5], d = l === 0.5 ? e + (o - i) / 2 : Math.max(e + o - i, Math.min(e, e + o / 2 - i * l)), v = h === 0.5 ? n + (a - c) / 2 : Math.max(n + a - c, Math.min(n, n + a / 2 - c * h));
  return [d, v, i, c];
}
export {
  E as a,
  z as b,
  f as c,
  w as d,
  p as f,
  y as m,
  I as r,
  C as s,
  b as v
};
