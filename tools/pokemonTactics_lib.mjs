// tools/pokemonTactics_lib.mjs -- helpers shared by the pokemonTactics tests (cloned in shape from pokemonarena_hub_lib.mjs): a pass/fail counter, the
// Range-capable dev server (tools/devserver.mjs, never python), the leak reaper, module loaders and the ROM. TEST-ONLY. Pure ASCII.
//
// Environment: TACTICS_PORT (dev server, default 8400), TACTICS_CDP (Chrome debugging port, default 9600), TACTICS_BASE (use a running server),
// TACTICS_ROM (the ROM path), TACTICS_OUT (scratch output: contact sheets, screenshots; default the OS temp folder), TACTICS_VERBOSE (print passes).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '..');
export const ROM_PATH = process.env.TACTICS_ROM || path.join(root, 'gba', 'gbaWasm', 'roms', 'Pokemon SoulGold (v1.1.1).gba');
export const PORT = Number(process.env.TACTICS_PORT || 8400);
export const CDP0 = Number(process.env.TACTICS_CDP || 9600);
export const BASE = process.env.TACTICS_BASE || `http://127.0.0.1:${PORT}`;
export const OUT = process.env.TACTICS_OUT || path.join(os.tmpdir(), 'tactics-out');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** An Arena module (pokemonarena/js/<n>), imported unchanged. */
export const mod = (n) => import(pathToFileURL(path.join(root, 'pokemonarena', 'js', n)).href);
/** A Tactics module (pokemonTactics/js/<n>). */
export const tmod = (n) => import(pathToFileURL(path.join(root, 'pokemonTactics', 'js', n)).href);
export const tfile = (...p) => path.join(root, 'pokemonTactics', ...p);
export const J = (x) => JSON.stringify(x);

export function makeCounter(label) {
  const c = { pass: 0, fail: 0, failures: [], label };
  c.ok = (cond, name, detail) => {
    if (cond) { c.pass++; if (process.env.TACTICS_VERBOSE) console.log('  ok  ', name); return true; }
    c.fail++; const d = detail === undefined ? '' : String(detail).slice(0, 400);
    c.failures.push(name + (d ? ' :: ' + d : '')); console.log('FAIL', name, d ? ':: ' + d : ''); return false;
  };
  c.eq = (got, want, name) => c.ok(J(got) === J(want), name, 'got ' + J(got) + ' want ' + J(want));
  c.finish = () => {
    console.log('\n' + (c.fail ? 'FAILED' : 'OK') + ': ' + c.pass + ' passed, ' + c.fail + ' failed' + (label ? ' (' + label + ')' : ''));
    if (c.fail) { console.log(c.failures.join('\n')); process.exitCode = 1; }
  };
  return c;
}

export function readRom() { const b = fs.readFileSync(ROM_PATH); return new Uint8Array(b.buffer, b.byteOffset, b.length); }
export function fnv(u8) { let h = 0x811c9dc5; for (let i = 0; i < u8.length; i++) h = Math.imul(h ^ u8[i], 0x01000193) >>> 0; return h.toString(16).padStart(8, '0'); }
export const sha1 = (bytes) => crypto.createHash('sha1').update(Buffer.from(Uint8Array.from(bytes))).digest('hex');
export function outDir(sub = '') { const d = path.join(OUT, sub); fs.mkdirSync(d, { recursive: true }); return d; }

/** Start tools/devserver.mjs on PORT (null when TACTICS_BASE points at a running server). */
export async function startServer(probe = '/pokemonTactics/stage.manifest.json') {
  if (process.env.TACTICS_BASE) return null;
  const child = spawn(process.execPath, [path.join(root, 'tools', 'devserver.mjs')], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(BASE + probe); if (r.ok) return child; } catch (_e) { /* not up yet */ }
    await sleep(250);
  }
  stopServer(child); throw new Error('dev server did not come up on ' + PORT);
}
export function stopServer(child) {
  if (!child) return;
  try { if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill('SIGKILL'); } catch (_e) { /* gone */ }
}
/** Kill browsers whose owner process is gone (tools/browser_leak_guard.js reap: never touches a live run or the user's own browser). */
export function reapLeaks() { spawnSync(process.execPath, [path.join(root, 'tools', 'browser_leak_guard.js'), 'reap'], { stdio: 'inherit', cwd: root }); }

// [bag] THE BAG's pockets and item menu, for tests (RULES.md "The BAG"): bagGoTo puts the BAG's cursor on item `id` (LEFT / RIGHT through the pockets,
// UP / DOWN through each), bagAct presses A on it and picks `key` in the item menu ('use' | 'give' | 'toss' | 'reg' | 'dereg' | 'cancel').
export function bagGoTo(C, m, id) {
  for (let p = 0; p < 10; p++) {
    for (let i = 0; i < 99 && m.bagUi.cur > 0; i++) m = C.press(m, 'up').model;
    for (let i = 0; i < 99; i++) { const v = C.view(m); if (v.side && v.side.item === id && !(v.chip && v.chip.on)) return m; if (v.chip && v.chip.on) break; m = C.press(m, 'down').model; }
    m = C.press(m, 'right').model;
  }
  return m;
}
export function bagAct(C, m, key) {
  m = C.press(m, 'a').model;
  if (!m.bagUi || m.bagUi.mode !== 'menu') return m;
  const k = m.bagUi.acts.indexOf(key);
  if (k < 0) return C.press(m, 'b').model;
  for (let i = 0; i < k; i++) m = C.press(m, 'down').model;
  return C.press(m, 'a').model;
}
