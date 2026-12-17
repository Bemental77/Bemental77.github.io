// pokemonTactics/js/debug_ui.js -- the page side of THE DEBUG REPORT (debug_report.js builds it): the "Debug report" button in the Controls panel,
// the corner button in fullscreen held sideways (#debugFull) and the overlay's button in fullscreen on a PC (#debugPc) -- the two layouts where the
// header's Controls is hidden -- the console / window-error capture, the download and the copy.
//
//   const dbg = createDebugUi({ doc, win, log, collect, hook });
//     collect() -> the report's parts (boot.js: taken AT THE PRESS, so the file holds the moment the player saw)
//     dbg.open()  -> true while the report's window (the site's overlay, lib/debugreport.js showOverlay) is up: boot.js pauses the game behind it
//     dbg.run()   -> Promise<{ name, text, report }>: build, download, offer the copy (what the buttons do). Everything happens INSIDE the press
//                    (no await before the download): iOS Safari drops the user activation across an await, and with it the download.
//
// THE SITE'S DEBUG LIBRARY IS REUSED (lib/debugreport.js, loaded by index.html before this page's modules, as on every emulator page): its device /
// display / audio-context / input / main-thread sections and its console ring (collect(), synchronous: this file's own frame ring has the timing) go
// into the file's `site` field as its plain text; its overlay (Copy, Share, Save, Close; the copy is a fresh tap there, which iOS Safari needs) shows
// the file. Without it the file is still made and downloaded (site: null) and the copy is tried directly.
//
// NOTHING IS SENT ANYWHERE: the file is made in the page and downloaded; the copy goes to this device's clipboard.

import { buildDebugReport, reportFileName } from './debug_report.js';
import { DEBUG } from './words.js';

export function createDebugUi({ doc, win, log, collect, hook = {} }) {
  /* ---- capture: console.error / console.warn (an Error's stack is kept) and window errors / rejected promises ---- */
  const con = win.console;
  for (const level of ['error', 'warn']) {
    const orig = con && con[level];
    if (typeof orig !== 'function' || orig.__tacticsDebug) continue;
    const w = function () { try { log.consoleLine(level, arguments); } catch (_e) { /* never in the way */ } return orig.apply(con, arguments); };
    w.__tacticsDebug = true;
    try { con[level] = w; } catch (_e) { /* read-only console */ }
  }
  win.addEventListener('error', (e) => { try { if (e && e.target && e.target !== win && e.target.tagName) log.fault('resource', new Error('failed to load <' + String(e.target.tagName).toLowerCase() + '> ' + (e.target.src || e.target.href || ''))); else log.fault('window', (e && e.error) || new Error(String(e && e.message) + ' @ ' + (e && e.filename) + ':' + (e && e.lineno))); } catch (_e) { /* ignore */ } }, true);
  win.addEventListener('unhandledrejection', (e) => { try { log.fault('rejection', e && e.reason !== undefined ? e.reason : e); } catch (_e) { /* ignore */ } });

  const site = () => { try { return win.DebugReport && typeof win.DebugReport.collect === 'function' ? win.DebugReport : null; } catch (_e) { return null; } };
  const open = () => !!doc.getElementById('debugReportOverlay');

  function download(name, text) {
    const url = win.URL.createObjectURL(new win.Blob([text], { type: 'application/json' }));
    const a = doc.createElement('a'); a.href = url; a.download = name; a.style.display = 'none';
    (doc.body || doc.documentElement).appendChild(a); a.click(); a.remove();
    win.setTimeout(() => { try { win.URL.revokeObjectURL(url); } catch (_e) { /* gone */ } }, 20000);
  }
  function siteText() {
    const S = site(); if (!S) return null;
    let t; try { t = S.collect(); } catch (e) { t = 'n/a (' + String(e && e.message) + ')'; }
    return { library: 'lib/debugreport.js v' + (S.version || '?'), text: String(t) };
  }

  function run() {
    let parts;
    try { parts = collect(); } catch (e) { log.fault('debug-collect', e); parts = { at: Date.now(), errors: { collect: String(e && e.message) } }; }
    if (!parts || typeof parts !== 'object') parts = { at: Date.now() };
    if (!Number.isFinite(parts.at)) parts.at = Date.now();
    parts.site = siteText();
    const report = buildDebugReport(parts);
    const text = JSON.stringify(report, null, 1);
    const name = reportFileName(parts.at);
    let saved = true;
    try { download(name, text); } catch (e) { saved = false; log.fault('debug-download', e); }
    hook.debugReport = { name, bytes: text.length, at: parts.at, saved, text, copied: null };
    const why = saved ? DEBUG.saved.replace('{name}', name) : DEBUG.refused;
    const S = site();
    if (S && typeof S.showOverlay === 'function') { try { S.showOverlay(text, why); hook.debugReport.overlay = true; } catch (e) { log.fault('debug-overlay', e); } }
    if (!hook.debugReport.overlay) {
      try { return win.navigator.clipboard.writeText(text).then(() => { hook.debugReport.copied = true; return { name, text, report }; }, () => { hook.debugReport.copied = false; return { name, text, report }; }); }
      catch (_e) { hook.debugReport.copied = false; }
    }
    return Promise.resolve({ name, text, report });
  }

  for (const id of ['debugBtn', 'debugFull', 'debugPc']) {
    const b = doc.getElementById(id);
    if (!b) continue;
    b.textContent = id === 'debugBtn' ? DEBUG.button : DEBUG.corner;            // the corner / the PC overlay: the short word
    b.title = DEBUG.tip; b.setAttribute('aria-label', DEBUG.button);
    b.addEventListener('mousedown', (e) => e.preventDefault());       // the keyboard stays on the game (Enter / Space are A)
    b.addEventListener('click', () => { try { b.blur(); } catch (_e) { /* ignore */ } run(); });
  }
  return { run, open };
}
