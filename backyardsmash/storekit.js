// storekit.js - the PURE parts of the profile store's safety net (no DOM, no storage, no clock): SHA-256, canonical JSON, the export envelope with its checksum and size cap,
// the revision ring, and the import preview. Mirrors Pokemon Arena's store.js / export rules (SHA-256 checksum, size cap, history of the last revisions, newer files are read-only).
// profiles.js uses these; node tests (tools/tests-records) run them directly.

export const MAX_FILE_BYTES = 4 * 1024 * 1024;     // an export / an import file may not be larger than this (Pokemon Arena: 8 MiB; a Smash profile is a few KB)
export const HISTORY_KEEP = 5;                     // revisions kept per profile
export const SHA_RE = /^[0-9a-f]{64}$/;

// ---------------------------------------------------------------------------------------------- SHA-256 (synchronous, so exportAll can stay synchronous)
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
export function utf8(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  const s = unescape(encodeURIComponent(str)), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
/** SHA-256 of a string (UTF-8) or a Uint8Array -> 64 lower-case hex characters */
export function sha256(data) {
  const msg = typeof data === 'string' ? utf8(data) : data;
  const len = msg.length, padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(msg); padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, Math.floor(len / 0x20000000), false); dv.setUint32(padded.length - 4, (len << 3) >>> 0, false);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g), t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), maj = (a & b) ^ (a & c) ^ (b & c), t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0; H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H, (x) => x.toString(16).padStart(8, '0')).join('');
}

// ---------------------------------------------------------------------------------------------- canonical JSON (keys sorted: the same data always has the same checksum)
export function canon(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}

// ---------------------------------------------------------------------------------------------- the export envelope
/** the part of an export the checksum covers (everything except the checksum itself and the human-readable exportedAt / bytes) */
export const payloadOf = (o) => ({ app: o.app, version: o.version, profiles: o.profiles, active: o.active, story: o.story === undefined ? null : o.story });
export const checksumOf = (o) => sha256(canon(payloadOf(o)));
/**
 * Build the export text: { app, version, exportedAt, sha256, profiles, active, story }. Throws RangeError('size') when the text would exceed MAX_FILE_BYTES.
 */
export function buildExport({ app, version, exportedAt, profiles, active, story }) {
  const body = { app, version, profiles, active, story: story === undefined ? null : story };
  const text = JSON.stringify({ app, version, exportedAt, sha256: checksumOf(body), profiles, active, story: body.story }, null, 2);
  if (text.length > MAX_FILE_BYTES) throw new RangeError('size');
  return text;
}
/** Check the checksum of a parsed file: 'ok' | 'missing' (older file without one) | 'mismatch' (changed or damaged after it was made) */
export function verifyChecksum(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return 'missing';
  if (o.sha256 === undefined) return 'missing';
  if (typeof o.sha256 !== 'string' || !SHA_RE.test(o.sha256)) return 'mismatch';
  return checksumOf(o) === o.sha256 ? 'ok' : 'mismatch';
}

// ---------------------------------------------------------------------------------------------- revision ring (per profile, newest first)
/** add a revision to a ring: `ring` = [{ at, reason, json }], newest first, at most HISTORY_KEEP; an identical json as the newest one is not added twice. */
export function pushRevision(ring, rev, keep = HISTORY_KEEP) {
  const r = Array.isArray(ring) ? ring.slice() : [];
  if (r.length && r[0].json === rev.json) return r;
  r.unshift({ at: rev.at, reason: String(rev.reason || '').slice(0, 24), json: rev.json });
  return r.slice(0, keep);
}
/** a stored history document {id: ring} cleaned: at most `maxIds` profiles, each at most HISTORY_KEEP well-formed revisions */
export function cleanHistoryDoc(doc, maxIds = 40) {
  const out = {};
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return out;
  for (const id of Object.keys(doc).slice(0, maxIds)) {
    if (!/^[A-Za-z0-9_.-]{1,40}$/.test(id) || !Array.isArray(doc[id])) continue;
    const ring = doc[id].filter((r) => r && typeof r === 'object' && typeof r.json === 'string' && r.json.length <= 200000 && Number.isFinite(r.at)).slice(0, HISTORY_KEEP).map((r) => ({ at: r.at, reason: String(r.reason || '').slice(0, 24), json: r.json }));
    if (ring.length) out[id] = ring;
  }
  return out;
}

/** human text for a byte count */
export function bytesText(n) { n = Math.max(0, n | 0); return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB'; }
