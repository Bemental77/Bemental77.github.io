// engine/audio.js — Backyard Kids Smash audio (INPUT/AUDIO agent). WebAudio on the WAVs listed in assets/audio.json.
//
//   const audio = new AudioManager(audioJson /* parsed audio.json or null */, { baseUrl });
//   audio.unlock()                      call from the first user gesture (also auto-hooked to pointer/key/touch)
//   audio.playSfx('hitLight', {vol, rate})   key from audio.json sfx / announcer (random pick); 'announcer.go', 'sfx.ko' also work
//   audio.playSrc('audio/sfx/x.wav', {vol, rate, category})
//   audio.playVoice('kid07', {vol})     random line from audio.json voice.kid07
//   audio.playMusic('battle' | 'audio/music/x.wav', {loop:true, fade:300, vol})   crossfades from the current track
//   audio.stopMusic({fade}) · audio.setVolume('music'|'sfx'|'voice'|'master', 0..1) · audio.preload(keysOrSrcs)
// Categories: music; sfx (audio.json "sfx"); voice (audio.json "voice" AND "announcer" = spoken lines).
// Missing keys / files / no WebAudio => silent no-op (one console.warn per distinct missing item).

const AC = typeof globalThis !== 'undefined' ? (globalThis.AudioContext || globalThis.webkitAudioContext) : null;
const CATS = ['music', 'sfx', 'voice'];
const SECTION_CAT = { sfx: 'sfx', announcer: 'voice', voice: 'voice', music: 'music' };
const LATE_SFX_MS = 450;     // a sound whose file finishes loading later than this after the request is dropped (it would feel wrong)
const MIN_RETRIGGER_MS = 25; // same file twice within this window = one (stops machine-gun doubling on multi-hits)

let defaultBase = '';
try { defaultBase = new URL('../assets/', import.meta.url).href; } catch (e) { defaultBase = '/backyardsmash/assets/'; }

const srcOf = (it) => (typeof it === 'string' ? it : it && typeof it.src === 'string' ? it.src : null);
const looksLikeSrc = (s) => typeof s === 'string' && (/[\\/]/.test(s) || /\.(wav|ogg|mp3|m4a|flac)$/i.test(s));

class Handle {
  constructor(src, category) {
    this.src = src; this.category = category; this.source = null; this.gain = null;
    this.started = false; this.stopped = false; this._fadeOut = 0;
    this.ended = new Promise((r) => { this._end = r; });     // resolves true if it played (to the end or until stop()), false if it never started
    this.startedP = new Promise((r) => { this._start = r; }); // resolves true when audio actually starts, false if dropped
  }
  stop(fadeMs = 0) { this.stopped = true; this._stopFn && this._stopFn(fadeMs); }
}

export class AudioManager {
  constructor(index = null, opts = {}) {
    this.index = null;
    this.baseUrl = opts.baseUrl || defaultBase;
    this.rng = opts.rng || Math.random;
    this._nowFn = opts.now || null;
    this._fetch = opts.fetch || (typeof fetch === 'function' ? (u) => fetch(u) : null);
    this._ACClass = opts.AudioContext || AC;
    this.ctx = opts.ctx || null;
    this.vol = { master: 1, music: 0.7, sfx: 0.9, voice: 1, ...(opts.volumes || {}) };
    this.maxVoices = opts.maxVoices || 28;
    this.warn = opts.warn || ((m) => console.warn('[audio] ' + m));
    this.maxWarnings = opts.maxWarnings ?? 8;
    this._warned = new Set();
    this._buf = new Map();      // src -> Promise<AudioBuffer|null>
    this._ready = new Map();    // src -> AudioBuffer (sync access)
    this.missing = new Set();
    this._last = new Map();     // key -> last picked src
    this._lastPlay = new Map(); // src -> ms
    this._active = new Set();   // sfx/voice handles
    this._music = null;         // { src, handle, gain }
    this._musicToken = 0;
    this._wanted = null;        // music requested while still locked
    this._graph = null;
    this.stats = { requested: 0, loaded: 0, failed: 0 };
    this._unlockHook = null;
    this.setIndex(index);
    if (opts.autoUnlock !== false && typeof window !== 'undefined') this._hookUnlock();
  }

  /** (Re)attach the parsed audio.json (the shell may load it after constructing the manager). */
  setIndex(index) {
    this.index = index && typeof index === 'object' ? index : null;
  }
  get available() { return !!this.index; }
  get state() { return this.ctx ? this.ctx.state : 'none'; }
  get nowPlaying() { return this._music ? this._music.src : null; }
  get unlocked() { return !!this.ctx && this.ctx.state === 'running'; }

  // ------------------------------------------------------------------ context / unlock
  _ensureCtx() {
    if (this.ctx) { if (!this._graph) this._buildGraph(); return this.ctx; }
    if (!this._ACClass) return null;
    try { this.ctx = new this._ACClass({ latencyHint: 'interactive' }); } catch (e) { try { this.ctx = new this._ACClass(); } catch (e2) { this.ctx = null; return null; } }
    this._buildGraph();
    return this.ctx;
  }
  _buildGraph() {
    const c = this.ctx; if (!c || this._graph) return;
    const master = c.createGain(); master.connect(c.destination);
    const g = { master };
    for (const k of CATS) { g[k] = c.createGain(); g[k].connect(master); }
    this._graph = g;
    master.gain.value = this.vol.master;
    for (const k of CATS) g[k].gain.value = this.vol[k];
    if (c.addEventListener) c.addEventListener('statechange', () => { if (c.state !== 'running') this._hookUnlock(); });
  }
  /** Create/resume the AudioContext. Call from a user gesture (it is also hooked to the first pointer/key/touch automatically). */
  async unlock() {
    const c = this._ensureCtx();
    if (!c) return 'none';
    try { if (c.state !== 'running' && c.resume) await c.resume(); } catch (e) { /* needs a real gesture: stays suspended, hook stays */ }
    if (c.state === 'running') { this._unhook(); this._flushWanted(); } else this._hookUnlock();
    return c.state;
  }
  _hookUnlock() {
    if (this._unlockHook || typeof window === 'undefined' || !window.addEventListener) return;
    const fn = () => { this.unlock(); };
    const evs = ['pointerdown', 'mousedown', 'keydown', 'touchend', 'click'];
    for (const e of evs) window.addEventListener(e, fn, { capture: true, passive: true });
    this._unlockHook = () => { for (const e of evs) window.removeEventListener(e, fn, { capture: true }); };
  }
  _unhook() { if (this._unlockHook) { this._unlockHook(); this._unlockHook = null; } }

  // ------------------------------------------------------------------ keys
  _warnOnce(msg) {
    if (this._warned.has(msg)) return;
    this._warned.add(msg);
    if (this._warned.size <= this.maxWarnings) this.warn(msg + (this._warned.size === this.maxWarnings ? ' (further audio warnings suppressed)' : ''));
  }
  /** key -> { srcs:[...], category, name } or null. Accepts 'hitLight', 'sfx.hitLight', 'announcer.go', 'voice.kid07', 'music.battle' or a path. */
  resolve(key, defaultCategory = 'sfx') {
    if (typeof key !== 'string' || !key) return null;
    const ix = this.index;
    if (ix) {
      const sec = (s, k) => { const v = ix[s] && ix[s][k]; return Array.isArray(v) ? v : null; };
      let hit = null;
      const dot = key.indexOf('.');
      if (dot > 0 && ix[key.slice(0, dot)] && SECTION_CAT[key.slice(0, dot)]) {
        const s = key.slice(0, dot), k = key.slice(dot + 1);
        const v = sec(s, k); if (v) hit = { section: s, list: v };
      }
      if (!hit && !looksLikeSrc(key)) {
        for (const s of ['sfx', 'announcer', 'voice', 'music']) {
          const v = sec(s, key);
          if (v) { hit = { section: s, list: v }; break; }
        }
      }
      if (hit) {
        const srcs = hit.list.map(srcOf).filter(Boolean);
        return { srcs, category: SECTION_CAT[hit.section], name: key };
      }
    }
    if (looksLikeSrc(key)) return { srcs: [key], category: defaultCategory, name: key };
    return null;
  }
  _pick(name, srcs) {
    if (!srcs.length) return null;
    if (srcs.length === 1) return srcs[0];
    const last = this._last.get(name);
    let s, tries = 0;
    do { s = srcs[Math.floor(this.rng() * srcs.length) % srcs.length]; tries++; } while (s === last && tries < 6);
    this._last.set(name, s);
    return s;
  }
  /** every key in audio.json as { sfx:[..], announcer:[..], music:[..], voice:[..] } (for the demo / test lab) */
  keys() {
    const out = { sfx: [], announcer: [], music: [], voice: [] };
    const ix = this.index; if (!ix) return out;
    for (const s of Object.keys(out)) if (ix[s]) out[s] = Object.keys(ix[s]).filter((k) => Array.isArray(ix[s][k]) && ix[s][k].length && k !== 'all');   // 'all' = flat catalogue of {src,dur,note}
    return out;
  }

  // ------------------------------------------------------------------ loading
  url(src) { return /^(https?:|data:|blob:|file:|\/)/i.test(src) ? src : this.baseUrl + src; }
  _load(src) {
    if (this._buf.has(src)) return this._buf.get(src);
    this.stats.requested++;
    const p = (async () => {
      if (!this._fetch) return null;
      let ab;
      try {
        const res = await this._fetch(this.url(src));
        if (!res || !res.ok) throw new Error('HTTP ' + (res && res.status));
        ab = await res.arrayBuffer();
      } catch (e) { this.missing.add(src); this.stats.failed++; this._warnOnce('missing audio file ' + src); return null; }
      let ctx = this.ctx;
      if (!ctx && typeof OfflineAudioContext !== 'undefined') { try { ctx = new OfflineAudioContext(1, 1, 44100); } catch (e) { ctx = null; } }  // decodes without needing a user gesture
      if (!ctx) { this._ensureCtx(); ctx = this.ctx; }
      if (!ctx) return null;
      try {
        const buf = await new Promise((res, rej) => { const r = ctx.decodeAudioData(ab, res, rej); if (r && r.then) r.then(res, rej); });
        this._ready.set(src, buf); this.stats.loaded++;
        return buf;
      } catch (e) { this.missing.add(src); this.stats.failed++; this._warnOnce('cannot decode ' + src); return null; }
    })();
    this._buf.set(src, p);
    return p;
  }
  /** Warm the cache. Accepts keys ('hitLight'), sections ('sfx', 'announcer'), or paths. Resolves { loaded, failed }. */
  async preload(keysOrSrcs = []) {
    const list = Array.isArray(keysOrSrcs) ? keysOrSrcs : [keysOrSrcs];
    const srcs = new Set();
    for (const k of list) {
      if (typeof k !== 'string') continue;
      if (this.index && this.index[k] && SECTION_CAT[k] && !Array.isArray(this.index[k])) {
        for (const kk of Object.keys(this.index[k])) { if (k === 'music' && kk === 'all') continue; const r = this.resolve(k + '.' + kk); if (r) r.srcs.forEach((s) => srcs.add(s)); }
        continue;
      }
      const r = this.resolve(k);
      if (r) r.srcs.forEach((s) => srcs.add(s)); else this._warnOnce('preload: unknown audio key ' + k);
    }
    const queue = [...srcs]; let loaded = 0, failed = 0;
    const worker = async () => { while (queue.length) { const b = await this._load(queue.shift()); if (b) loaded++; else failed++; } };
    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, worker));
    return { loaded, failed };
  }

  // ------------------------------------------------------------------ one-shots
  _now() { return this._nowFn ? this._nowFn() : typeof performance !== 'undefined' ? performance.now() : Date.now(); }
  _startOneShot(h, buf, opts) {
    const ctx = this.ctx;
    if (!ctx || !this._graph || h.stopped) return false;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const rate = Math.max(0.25, Math.min(4, opts.rate || 1));
    if (src.playbackRate) src.playbackRate.value = rate;
    src.loop = !!opts.loop;
    const g = ctx.createGain(); g.gain.value = Math.max(0, opts.vol ?? 1);
    src.connect(g); g.connect(this._graph[h.category] || this._graph.sfx);
    h.source = src; h.gain = g; h.started = true;
    h._stopFn = (fade) => {
      try {
        const t = ctx.currentTime;
        if (fade > 0) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade / 1000); src.stop(t + fade / 1000 + 0.02); }
        else src.stop();
      } catch (e) { /* already stopped */ }
    };
    src.onended = () => { this._active.delete(h); try { src.disconnect(); g.disconnect(); } catch (e) { /* ignore */ } h._end(true); };
    this._active.add(h);
    if (this._active.size > this.maxVoices) { const oldest = this._active.values().next().value; if (oldest && oldest !== h) oldest.stop(10); }
    try { src.start(ctx.currentTime + (opts.delay || 0)); } catch (e) { this._active.delete(h); h._end(false); h._start(false); return false; }
    h._start(true);
    return true;
  }
  /** Play any file. Returns a Handle { src, stop(fadeMs), ended, startedP, source } or null (nothing to play / locked / no WebAudio). */
  playSrc(src, opts = {}) {
    const category = opts.category || 'sfx';
    if (typeof src !== 'string' || !src) return null;
    if (this.missing.has(src)) return null;
    const ctx = this._ensureCtx();
    if (!ctx) return null;
    if (ctx.state !== 'running') { this.unlock(); if (opts.queue !== true) return null; }
    const t0 = this._now();
    if (!opts.loop) { const lp = this._lastPlay.get(src); if (lp !== undefined && t0 - lp < MIN_RETRIGGER_MS) return null; this._lastPlay.set(src, t0); }
    const h = new Handle(src, category);
    const buf = this._ready.get(src);
    if (buf) { this._startOneShot(h, buf, opts); return h; }
    this._load(src).then((b) => {
      if (!b) { h._end(false); h._start(false); return; }
      if (!opts.loop && this._now() - t0 > (opts.lateMs ?? LATE_SFX_MS)) { h._end(false); h._start(false); return; }
      if (!this._startOneShot(h, b, opts)) { h._end(false); }
    });
    return h;
  }
  /** key from audio.json "sfx" or "announcer" (random pick). Unknown key => silent no-op. */
  playSfx(key, opts = {}) {
    const r = this.resolve(key, 'sfx');
    if (!r || !r.srcs.length) { if (this.index) this._warnOnce('unknown or empty sound key "' + key + '"'); return null; }
    const src = this._pick(r.name, r.srcs);
    return this.playSrc(src, { ...opts, category: opts.category || r.category });
  }
  /** a random voice line of one kid (audio.json voice.<kidId>) */
  playVoice(kidId, opts = {}) {
    const v = this.index && this.index.voice && this.index.voice[kidId];
    const srcs = Array.isArray(v) ? v.map(srcOf).filter(Boolean) : [];
    if (!srcs.length) { if (this.index) this._warnOnce('no voice lines for ' + kidId); return null; }
    return this.playSrc(this._pick('voice:' + kidId, srcs), { ...opts, category: 'voice' });
  }

  // ------------------------------------------------------------------ music
  /** Start/crossfade music. Resolves to the src that is now playing (or null). If still locked, starts after unlock(). */
  async playMusic(keyOrSrc, opts = {}) {
    const fade = opts.fade ?? 300, loop = opts.loop !== false;
    const r = this.resolve(keyOrSrc, 'music');
    if (!r || !r.srcs.length) { if (this.index || looksLikeSrc(keyOrSrc)) this._warnOnce('unknown music "' + keyOrSrc + '"'); return null; }
    let src;
    if (this._music && !opts.restart && r.srcs.includes(this._music.src) && this._music.loop === loop) return this._music.src;   // already on this key
    src = this._pick('music:' + r.name, r.srcs);
    if (this.missing.has(src)) return null;
    const token = ++this._musicToken;
    const ctx = this._ensureCtx();
    if (!ctx) return null;
    if (ctx.state !== 'running') { this._wanted = { keyOrSrc, opts: { ...opts, _src: src }, token }; this.unlock(); return null; }
    this._wanted = null;
    const buf = this._ready.get(src) || await this._load(src);
    if (!buf || token !== this._musicToken) return null;   // failed, or superseded by a newer playMusic/stopMusic
    return this._startMusic(src, buf, { fade, loop, vol: opts.vol ?? 1 });
  }
  _startMusic(src, buf, o) {
    const ctx = this.ctx, G = this._graph; if (!ctx || !G) return null;
    const old = this._music;
    const source = ctx.createBufferSource(); source.buffer = buf; source.loop = o.loop;
    const g = ctx.createGain(); source.connect(g); g.connect(G.music);
    const t = ctx.currentTime, fs = Math.max(0, o.fade) / 1000;
    if (fs > 0) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vol, t + fs); } else g.gain.value = o.vol;
    const h = new Handle(src, 'music'); h.source = source; h.gain = g; h.started = true;
    const cur = { src, handle: h, source, gain: g, loop: o.loop };
    source.onended = () => { try { source.disconnect(); g.disconnect(); } catch (e) { /* ignore */ } if (this._music === cur) this._music = null; h._end(true); };
    h._stopFn = (fade) => this._fadeOutMusic(cur, fade);
    this._music = cur;
    try { source.start(t); } catch (e) { this._music = old; return null; }
    h._start(true);
    if (old) this._fadeOutMusic(old, o.fade);
    return src;
  }
  _fadeOutMusic(m, fadeMs) {
    const ctx = this.ctx; if (!ctx || !m) return;
    const t = ctx.currentTime, fs = Math.max(0, fadeMs) / 1000;
    try {
      m.gain.gain.cancelScheduledValues(t); m.gain.gain.setValueAtTime(m.gain.gain.value, t);
      if (fs > 0) { m.gain.gain.linearRampToValueAtTime(0, t + fs); m.source.stop(t + fs + 0.03); } else m.source.stop();
    } catch (e) { /* already stopped */ }
    if (this._music === m && fs === 0) this._music = null;
  }
  stopMusic(opts = {}) {
    this._musicToken++; this._wanted = null;
    const m = this._music; if (!m) return;
    this._music = null;
    this._fadeOutMusic(m, opts.fade ?? 300);
  }
  _flushWanted() {
    const w = this._wanted; if (!w) return;
    this._wanted = null;
    this.playMusic(w.keyOrSrc, { ...w.opts, restart: true });
  }

  // ------------------------------------------------------------------ volume
  setVolume(category, v) {
    const k = category === 'announcer' ? 'voice' : category;
    if (!(k in this.vol)) return;
    const n = Math.max(0, Math.min(1, Number(v)));
    this.vol[k] = isFinite(n) ? n : this.vol[k];
    if (this._graph && this.ctx) {
      const p = this._graph[k].gain; try { p.cancelScheduledValues(this.ctx.currentTime); p.setTargetAtTime(this.vol[k], this.ctx.currentTime, 0.015); } catch (e) { p.value = this.vol[k]; }
    }
  }
  getVolume(category) { return this.vol[category === 'announcer' ? 'voice' : category]; }
  /** stop every one-shot (not the music) */
  stopAll(fadeMs = 0) { for (const h of [...this._active]) h.stop(fadeMs); }
}

export default AudioManager;
