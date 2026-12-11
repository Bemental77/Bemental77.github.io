'use strict';
// Backyard Football: LOOK at the real game's screen. The game is a ScummVM WebAssembly build that draws into a WebGL canvas and tells the page nothing about which
// screen it is on, so the online sign-in used to click at fixed coordinates after fixed sleeps. On a slow phone a click landed on the wrong screen (the password typed
// into the coach name, a script error that drops ScummVM into its debugger console). This module reads the canvas back (bf.js keeps the drawing buffer readable),
// shrinks it to a 64x48 thumbnail and compares it to reference thumbnails taken from the real game, so the sign-in can WAIT for the screen it needs.
//   BFScreens.thumb()              -> Uint8ClampedArray(64*48*4) of the game screen right now, or null when the canvas cannot be read
//   BFScreens.score(name)          -> 0..1, the share of (unmasked) thumbnail cells that look like reference screen `name` (null when unreadable / unknown)
//   BFScreens.now()                -> { name, score, all:{name:score} } the best matching screen at or above the match threshold, else name '' ('unknown')
//   BFScreens.waitFor(names, ms)   -> Promise<name|''>  resolves the first time one of `names` matches (checked every 150 ms), '' after ms
//   BFScreens.region(x,y,w,h)      -> { r, g, b } mean colour of a rectangle in GAME coordinates (640x480), or null
//   BFScreens.refs                 -> { name: { rgb:Uint8Array(64*48*3), mask:[[x,y,w,h]...] } }   (filled by js/bf-screens-refs.js)
//   BFScreens.capture()            -> base64 of the current thumbnail rgb (used to make the references with tools/bf-capture, see NOTES in bf-screens-refs.js)
(function (root) {
  const TW = 64, TH = 48, GW = 640, GH = 480, THRESH = 0.86, TOL = 44;
  const refs = {};
  let sc = null, sx = null;
  function ctx() {
    if (sx) return sx;
    sc = document.createElement('canvas'); sc.width = TW; sc.height = TH;
    sx = sc.getContext('2d', { willReadFrequently: true });
    return sx;
  }
  function thumb() {
    const cv = document.getElementById('canvas'); if (!cv || !cv.width || !cv.height) return null;
    try { const x = ctx(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(cv, 0, 0, cv.width, cv.height, 0, 0, TW, TH); return x.getImageData(0, 0, TW, TH).data; } catch (e) { return null; }
  }
  const masked = (mask, cx, cy) => { for (const m of mask) { if (cx * 10 + 5 >= m[0] && cx * 10 + 5 < m[0] + m[2] && cy * 10 + 5 >= m[1] && cy * 10 + 5 < m[1] + m[3]) return true; } return false; };
  function scoreWith(t, ref) {
    if (!t || !ref) return null;
    let n = 0, ok = 0;
    for (let cy = 0; cy < TH; cy++) for (let cx = 0; cx < TW; cx++) {
      if (ref.mask && masked(ref.mask, cx, cy)) continue;
      if (ref.only && !masked(ref.only, cx, cy)) continue; // 'only' = compare just these rectangles (a screen whose background changes: Today's Game)
      const i = (cy * TW + cx) * 4, j = (cy * TW + cx) * 3; n++;
      if (Math.max(Math.abs(t[i] - ref.rgb[j]), Math.abs(t[i + 1] - ref.rgb[j + 1]), Math.abs(t[i + 2] - ref.rgb[j + 2])) <= TOL) ok++;
    }
    return n ? ok / n : null;
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const api = {
    refs, THRESH,
    thumb,
    score(name) { return scoreWith(thumb(), refs[name]); },
    now() {
      const t = thumb(), all = {}; let best = '', bs = 0;
      if (!t) return { name: '', score: 0, all, unreadable: true };
      for (const k of Object.keys(refs)) { const s = scoreWith(t, refs[k]); all[k] = s === null ? null : Math.round(s * 1000) / 1000; if (s !== null && s > bs) { bs = s; best = k; } }
      return bs >= THRESH ? { name: best, score: bs, all } : { name: '', score: bs, all };
    },
    async waitFor(names, ms) {
      names = [].concat(names); const t0 = Date.now();
      for (;;) { const n = api.now(); if (names.includes(n.name)) return n.name; if (Date.now() - t0 > ms) return ''; await sleep(150); }
    },
    region(x, y, w, h) {
      const t = thumb(); if (!t) return null; let r = 0, g = 0, b = 0, n = 0;
      for (let cy = Math.floor(y / 10); cy <= Math.floor((y + h - 1) / 10); cy++) for (let cx = Math.floor(x / 10); cx <= Math.floor((x + w - 1) / 10); cx++) { if (cx < 0 || cy < 0 || cx >= TW || cy >= TH) continue; const i = (cy * TW + cx) * 4; r += t[i]; g += t[i + 1]; b += t[i + 2]; n++; }
      return n ? { r: r / n, g: g / n, b: b / n } : null;
    },
    capture() {
      const t = thumb(); if (!t) return null; const rgb = new Uint8Array(TW * TH * 3);
      for (let i = 0, j = 0; i < t.length; i += 4) { rgb[j++] = t[i]; rgb[j++] = t[i + 1]; rgb[j++] = t[i + 2]; }
      let s = ''; for (let i = 0; i < rgb.length; i++) s += String.fromCharCode(rgb[i]); return btoa(s);
    },
    addRef(name, b64, mask, only) { const s = atob(b64), rgb = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) rgb[i] = s.charCodeAt(i); refs[name] = { rgb, mask: mask || [], only: only && only.length ? only : null }; },
    // findBox(x, y, w, h, bw, bh, minWhite, minDark): look at the game picture at FULL resolution inside the rectangle (x, y, w, h) (game coordinates) for the bw x bh window that holds the most near-white pixels
    // (r, g, b all >= 238 and nearly equal) and also some dark ones: the HIKE! sign. -> { x, y, white, dark } (centre of the window, game coordinates) or null.
    // crop(x, y, w, h): the game picture at full resolution in that rectangle as { w, h, rgb: Uint8Array } (tests / reference making)
    crop(x, y, w, h) { const cv = document.getElementById('canvas'); if (!cv || !cv.width) return null; const k = cv.width / GW, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(cv, x * k, y * k, w * k, h * k, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3); for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; } return { w, h, rgb }; },
    // findHike(): the HIKE! sign (a 32 x 12 pixel box in the game picture: a black frame line on top and bottom, 11 rows apart, white with black letters between). The stadium floor is full of white lines, so a
    // 'white box' search finds the sideline; this looks for the two long black frame lines instead. -> { x, y } (centre, game coordinates) or null.
    findHike() {
      // the sign sits on the side of the offense: right (x 430..640) or LEFT (x 0..210) of the picture, so both are searched (right first)
      for (const X of [430, 0]) { const r = findHikeAt(X); if (r) return r; } return null;
      function findHikeAt(X) {
      const Y = 40, w = 210, h = 290, c = api.crop(X, Y, w, h); if (!c) return null; const d = c.rgb;
      const dark = (i, j) => { const p = (j * w + i) * 3; return Math.max(d[p], d[p + 1], d[p + 2]) < 72; };
      const white = (i, j) => { const p = (j * w + i) * 3, r = d[p], g = d[p + 1], b = d[p + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mn >= 225 && mx - mn <= 20; };
      const runs = j => { const o = []; let s = -1; for (let i = 0; i <= w; i++) { const dk = i < w && dark(i, j); if (dk && s < 0) s = i; else if (!dk && s >= 0) { if (i - s >= 26 && i - s <= 42) o.push([s, i - s]); s = -1; } } return o; };
      const R = []; for (let j = 0; j < h; j++) R.push(runs(j));
      for (let j = 0; j + 12 < h; j++) for (const [x0, L] of R[j]) for (let dy = 10; dy <= 12; dy++) for (const [x1, L1] of R[j + dy]) {
        if (Math.abs(x1 - x0) > 2 || Math.abs(L1 - L) > 3) continue;
        let n = 0, tot = 0; for (let y = j + 2; y < j + dy - 1; y++) for (let x = x0 + 1; x < x0 + L - 1; x++) { tot++; if (white(x, y)) n++; }
        if (tot && n / tot >= 0.4) return { x: X + x0 + L / 2, y: Y + j + dy / 2, white: n, tot };
      }
      return null;
      }
    },
    findBox(x, y, w, h, bw, bh, minWhite, minDark) {
      const cv = document.getElementById('canvas'); if (!cv || !cv.width) return null; const k = cv.width / GW; let d;
      try { if (!api._fc) { api._fc = document.createElement('canvas'); api._fx = api._fc.getContext('2d', { willReadFrequently: true }); } const c = api._fc; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } api._fx.drawImage(cv, x * k, y * k, w * k, h * k, 0, 0, w, h); d = api._fx.getImageData(0, 0, w, h).data; } catch (e) { return null; }
      const W = w + 1, iw = new Int32Array(W * (h + 1)), id = new Int32Array(W * (h + 1));
      for (let j = 0; j < h; j++) { let rw = 0, rd = 0; for (let i = 0; i < w; i++) { const p = (j * w + i) * 4, r = d[p], g = d[p + 1], b = d[p + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mn >= 238 && mx - mn <= 16) rw++; else if (mx < 72) rd++; iw[(j + 1) * W + i + 1] = iw[j * W + i + 1] + rw; id[(j + 1) * W + i + 1] = id[j * W + i + 1] + rd; } }
      let best = null; const sum = (a, i, j) => a[(j + bh) * W + i + bw] - a[j * W + i + bw] - a[(j + bh) * W + i] + a[j * W + i];
      for (let j = 0; j + bh <= h; j += 2) for (let i = 0; i + bw <= w; i += 2) { const wh = sum(iw, i, j); if (wh >= minWhite && (!best || wh > best.white)) { const dk = sum(id, i, j); if (dk >= minDark) best = { x: x + i + bw / 2, y: y + j + bh / 2, white: wh, dark: dk }; } }
      return best;
    },
    GW, GH,
  };
  root.BFScreens = api;
})(window);
