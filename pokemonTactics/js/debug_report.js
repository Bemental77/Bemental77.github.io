// pokemonTactics/js/debug_report.js -- THE DEBUG REPORT: one JSON file a player saves after a freeze or a glitch (the Controls panel's "Debug report",
// and the corner button in fullscreen: debug_ui.js), so the developer can see what the game was doing and REPLAY THE BATTLE in Node
// (tools/pokemonTactics_debug_replay.mjs). Nothing is sent anywhere: the page downloads the file and offers to copy it. No ROM bytes are in it (the ROM's
// SHA-256 only).
//
//   const log = createDebugLog({ now });      // the rings the page fills while it runs (each O(1) per call; nothing runs on a timer):
//     log.fault(where, error)                 //   a frame that threw (boot.js loopFault), a window error, a rejected promise: message + stack, counted
//     log.consoleLine(level, args)            //   console.error / console.warn (an Error argument keeps its stack)
//     log.input(kind, value, scene, real)     //   a press / click / tap / typed key (a hovering mouse's moves are only counted)
//     log.frame(at, dt, steps, workMs)        //   one requestAnimationFrame of the clock: its interval, the 59.7275 Hz steps it ran, the time it took
//     log.snapshot()                          //   all of it, oldest first, plus the frame-time statistics
//   buildDebugReport(parts) -> object         // the file's content (REPORT_FIELDS, in that order); every part is optional and stays a key (null)
//   battleOf({ camp, C, model, T, quickGame }) // the battle on the stage, as the save keeps it + its seed, features, command log and hashes
//   sceneOf({ camp, C, model, T, ... })       // what the game is showing: scene, mode, the stage's phase / turn / units, what holds the clock
//   missingFields(report) -> string[]         // the REPORT_FIELDS a report lacks (the tests and the replay tool read it)
//   reportFileName(atMs) -> 'pokemon-tactics-debug-<UTC date>T<time>.json'
//
// Pure ES module: no DOM, no clock of its own (the page passes `now`), no storage, no randomness. NOTHING ROM-DERIVED IS WRITTEN HERE.

export const REPORT_KIND = 'tactics.debug';
export const REPORT_V = 1;
/** Every key of a report, in file order (README "Debug report" says what each holds). */
export const REPORT_FIELDS = Object.freeze(['kind', 'v', 'at', 'atMs', 'game', 'rom', 'device', 'page', 'scene', 'battle', 'save', 'settings', 'errors', 'input', 'audio', 'timing', 'site']);

const clip = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '...(+' + (s.length - n) + ')' : s; };
const errText = (e) => { try { return e && (e.message || e.reason) ? String(e.message || e.reason) : String(e); } catch (_e) { return '?'; } };
const stackOf = (e) => { try { return e && typeof e.stack === 'string' ? clip(e.stack, 2400) : null; } catch (_e) { return null; } };
/** f() or d (undefined -> d); a throw becomes { error } (one failing part never takes the report down). */
export const safe = (f, d = null) => { try { const v = f(); return v === undefined ? d : v; } catch (e) { return { error: clip(errText(e), 300) }; } };
/** A plain-JSON copy (functions are dropped; typed arrays and buffers become short strings; a reference back to an object that CONTAINS it becomes
 *  '[cycle]' -- the same object reached twice side by side, as the battle's command list is, is copied both times; a failure is said, never thrown). */
export function plain(v, max = 400000) {
  const anc = new Set();
  const walk = (x) => {
    if (x === null) return null;
    const t = typeof x;
    if (t === 'function' || t === 'undefined' || t === 'symbol') return undefined;
    if (t === 'bigint') return String(x);
    if (t === 'number') return Number.isFinite(x) ? x : null;
    if (t !== 'object') return x;
    if (ArrayBuffer.isView(x)) return '[' + x.constructor.name + ' ' + (x.length === undefined ? x.byteLength : x.length) + ']';
    if (x instanceof ArrayBuffer) return '[ArrayBuffer ' + x.byteLength + ']';
    if (anc.has(x)) return '[cycle]';
    if (typeof x.toJSON === 'function') return walk(x.toJSON());
    anc.add(x);
    try {
      if (Array.isArray(x)) return x.map((e) => { const w = walk(e); return w === undefined ? null : w; });
      const o = {};
      for (const k of Object.keys(x)) { const w = walk(x[k]); if (w !== undefined) o[k] = w; }
      return o;
    } finally { anc.delete(x); }
  };
  try {
    const out = walk(v);
    if (out === undefined) return null;
    const s = JSON.stringify(out);
    if (s.length > max) return { truncated: true, bytes: s.length, head: s.slice(0, 2000) };
    return out;
  } catch (e) { return { error: clip(errText(e), 300) }; }
}

/** A fixed-size ring: push is O(1); list() is oldest first. */
function ring(n) {
  const a = new Array(n); let k = 0;
  return { push: (x) => { a[k % n] = x; k++; }, list: () => { const m = Math.min(k, n), out = []; for (let i = k - m; i < k; i++) out.push(a[i % n]); return out; }, get total() { return k; } };
}

export const FAULT_MAX = 40, CONSOLE_MAX = 60, INPUT_MAX = 160, FRAME_MAX = 300;
const LONG_FRAME_MS = 50;
/** (brock) the most GBA ticks the page loop runs in one frame to catch up (boot.js runLoop); a frame that ran that many is counted as clamped */
export const CATCH_UP = 4;

export function createDebugLog({ now = () => 0 } = {}) {
  const faults = ring(FAULT_MAX), cons = ring(CONSOLE_MAX), inputs = ring(INPUT_MAX), dts = ring(FRAME_MAX), works = ring(FRAME_MAX);
  const faultBy = {}, inputBy = {};
  let firstFault = null;
  const fr = { frames: 0, steps: 0, long: 0, clamped: 0, maxDt: 0, maxWork: 0, lastAt: null, firstAt: null };
  return {
    fault(where, e) {
      const x = { t: Math.round(now()), where: String(where), message: clip(errText(e), 600), stack: stackOf(e) };
      faultBy[x.where] = (faultBy[x.where] | 0) + 1;
      if (!firstFault) firstFault = x;
      faults.push(x);
    },
    consoleLine(level, args) {
      const parts = [], stacks = [];
      for (const a of Array.prototype.slice.call(args || [], 0, 8)) {
        if (a && typeof a === 'object' && (typeof a.stack === 'string' || a instanceof Error)) { parts.push((a.name || 'Error') + ': ' + errText(a)); const st = stackOf(a); if (st) stacks.push(st); }
        else if (a && typeof a === 'object') { let s; try { s = JSON.stringify(a); } catch (_e) { s = String(a); } parts.push(clip(s, 300)); }
        else parts.push(clip(a, 600));
      }
      cons.push({ t: Math.round(now()), level: String(level), text: clip(parts.join(' '), 1200), stack: stacks.length ? stacks.join('\n---\n') : null });
    },
    input(kind, value, scene = null, real = true) {
      inputBy[kind] = (inputBy[kind] | 0) + 1;
      if (kind === 'move' || kind === 'pan') return;          // a hovering mouse / a drag: counted, not listed (they come every frame)
      inputs.push({ t: Math.round(now()), k: String(kind), v: value == null ? null : clip(typeof value === 'string' ? value : JSON.stringify(value), 120), scene, real: !!real });
    },
    frame(at, dt, steps, workMs) {
      fr.frames++; fr.steps += steps | 0; fr.lastAt = at; if (fr.firstAt === null) fr.firstAt = at;
      if (dt > fr.maxDt) fr.maxDt = dt;
      if (dt > LONG_FRAME_MS) fr.long++;
      if ((steps | 0) >= CATCH_UP) fr.clamped++;
      if (workMs > fr.maxWork) fr.maxWork = workMs;
      dts.push(Math.round(dt * 100) / 100); works.push(Math.round(workMs * 100) / 100);
    },
    snapshot() {
      const d = dts.list(), w = works.list(), sorted = d.slice().sort((a, b) => a - b), ws = w.slice().sort((a, b) => a - b);
      const q = (s, p) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null);
      const mean = d.length ? d.reduce((s, x) => s + x, 0) / d.length : null;
      const at = now();
      return {
        faults: { total: faults.total, byWhere: { ...faultBy }, first: firstFault, last: faults.list() },
        console: { total: cons.total, last: cons.list() },
        input: { total: inputs.total, byKind: { ...inputBy }, last: inputs.list() },
        frames: { count: fr.frames, gbaSteps: fr.steps, longOver50ms: fr.long, clampedFrames: fr.clamped, maxDtMs: Math.round(fr.maxDt * 100) / 100, maxWorkMs: Math.round(fr.maxWork * 100) / 100,
          lastFrameAgoMs: fr.lastAt === null ? null : Math.round(at - fr.lastAt), runningMs: fr.firstAt === null ? null : Math.round(at - fr.firstAt),
          recent: { n: d.length, meanMs: mean === null ? null : Math.round(mean * 100) / 100, fps: mean ? Math.round(1000 / mean * 10) / 10 : null, p50Ms: q(sorted, 0.5), p95Ms: q(sorted, 0.95), maxMs: sorted.length ? sorted[sorted.length - 1] : null,
            workP95Ms: q(ws, 0.95), dtMs: d, workMs: w } },
      };
    },
  };
}

/** The unit as the report lists it (no move records, no engine record). */
const unitRow = (u) => ({ id: u.id, side: u.side, species: u.species, level: u.level, hp: u.hp, maxHp: u.maxHp, cell: u.cell, alive: !!u.alive, moved: !!u.moved, acted: !!u.acted,
  ...(u.status ? { status: u.status } : {}), ...(u.face !== undefined ? { face: u.face } : {}), moves: (u.moves || []).map((m) => [m.id, m.pp, m.maxPp]) });

/** What the game is showing and what could be holding it: the campaign scene, the stage's own scene / mode / phase / turn, the animation queue, the
 *  units, and the page's own holds (a panel open, the test hook's pause, a ROM move animation, a screen transition). */
export function sceneOf({ camp = null, C = null, model = null, T = null, versus = false, paused = false, dialogOpen = false, present = null, anim = null, busy = null } = {}) {
  const cv = camp && C ? safe(() => C.view(camp), null) : null;
  const s = model && model.sim ? model.sim : null;
  return {
    campaign: camp ? { scene: camp.scene, mode: cv && cv.mode ? cv.mode : null, region: camp.run ? camp.run.region || null : null, at: camp.run ? camp.run.at || null : null,
      starter: camp.run ? camp.run.starter : null, cleared: camp.run ? camp.run.cleared : null, roster: camp.run && Array.isArray(camp.run.roster) ? camp.run.roster.map((m) => [m.species, m.level]) : null,
      battle: camp.battle ? { kind: camp.battle.kind, stage: camp.battle.stage, stageId: camp.battle.stageId || null, node: camp.battle.node } : null,
      pending: camp.pending ? plain(camp.pending) : null, ow: camp.ow && camp.ow.map ? { map: camp.ow.map.group + '.' + camp.ow.map.num, x: camp.ow.player ? camp.ow.player.x : null, y: camp.ow.player ? camp.ow.player.y : null } : null,
      seed: camp.seed >>> 0, games: camp.games | 0 } : null,
    stage: model ? { scene: model.scene, mode: model.mode, tick: model.tick | 0, cursor: model.cursor, sel: model.sel == null ? null : model.sel,
      queue: Array.isArray(model.queue) ? model.queue.length : null, queueHead: Array.isArray(model.queue) && model.queue.length ? plain(model.queue.slice(0, 3)) : null,
      aiPending: Array.isArray(model.aiPending) ? model.aiPending.length : null, cur: model.cur ? plain(model.cur) : null, busy: busy === null ? (T ? safe(() => !!T.busy(model), null) : null) : busy,
      menu: model.menu ? plain(model.menu) : null, result: model.result ? plain(model.result) : null,
      sim: s ? { turn: s.turn, phase: s.phase, over: s.over || null, rng: s.rng >>> 0, units: s.units.map(unitRow) } : null } : null,
    holds: { versus: !!versus, paused: !!paused, dialogOpen: !!dialogOpen, anim: plain(anim), present: plain(present) },
  };
}

/** THE BATTLE on the stage: enough to rebuild it (the campaign: the run + the battle as the save keeps it; the quick battle: its suspend record) and to
 *  check a rebuild (the live sim hash, and sim.replay's hash of the same log). mode null when no battle is held. */
export function battleOf({ camp = null, C = null, model = null, T = null, game = null } = {}) {
  if (!camp || !model || !model.sim || !T) return { mode: null };
  const commands = safe(() => T.commands(model), []);
  const feat = Array.isArray(model.sim.feat) ? model.sim.feat.slice() : [];
  const out = { mode: camp.scene === 'quick' ? 'quick' : 'campaign', seed: model.seed >>> 0, feat, plain: !!model.sim.plain, commandCount: Array.isArray(commands) ? commands.length : null, commands,
    simHash: safe(() => T.hash(model), null), replayHash: game ? safe(() => game.replay(model.seed, commands, feat).hash, null) : null, over: model.sim.over || null, turn: model.sim.turn, phase: model.sim.phase };
  if (out.mode === 'quick') {
    out.record = { v: 1, ...(game && game.roster ? { team: 4, roster: 'r15' } : game && game.team === 4 ? { team: 4 } : {}) /* (quick4, quickr) as campaign.js saveRecord */, seed: model.seed >>> 0, commands, genre: safe(() => T.genreSave(model), null) };
  } else {
    out.record = C && typeof C.battleRecord === 'function' ? plain(safe(() => C.battleRecord(camp), null)) : null;
    out.run = camp.run ? plain(camp.run) : null;
    out.me = camp.me ? { name: camp.me.name || '' } : null;          // the player's name (the stage game is built with it: campaign.js ME)
  }
  return out;
}

/** The report object. parts: { at (ms since 1970), game, rom, device, page, scene, battle, save, settings, errors, input, audio, timing, site }. */
export function buildDebugReport(parts = {}) {
  const at = Number.isFinite(parts.at) ? parts.at : 0;
  const r = { kind: REPORT_KIND, v: REPORT_V, at: new Date(at).toISOString(), atMs: at };
  for (const k of REPORT_FIELDS) if (!(k in r)) r[k] = parts[k] === undefined ? null : plain(parts[k]);
  return r;
}

/** The REPORT_FIELDS a parsed report lacks, plus the battle fields a replay needs when it says it holds a battle. */
export function missingFields(r) {
  if (!r || typeof r !== 'object') return ['(not an object)'];
  const out = REPORT_FIELDS.filter((k) => !(k in r));
  if (r.kind !== REPORT_KIND) out.push('kind=' + REPORT_KIND);
  const g = r.game || {};
  for (const k of ['version', 'rulesVersion', 'features', 'saveSchema']) if (!(k in g)) out.push('game.' + k);
  const b = r.battle;
  if (b && b.mode) for (const k of ['seed', 'feat', 'commands', 'simHash', 'record']) if (!(k in b)) out.push('battle.' + k);
  if (b && b.mode === 'campaign' && !b.run) out.push('battle.run');
  return out;
}

export function reportFileName(atMs) {
  const d = new Date(Number.isFinite(atMs) ? atMs : 0).toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-');
  return 'pokemon-tactics-debug-' + d + '.json';
}
