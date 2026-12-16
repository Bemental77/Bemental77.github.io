// pokemonTactics/js/chronicle.js -- THE CHRONICLE (SELECT in the overworld; FFT's Chronicle / Fire Emblem's support log): EVENTS, every story beat
// seen, in the order it was seen, named by the ROM's own first line of that scene (A plays it again, story_mode.js); LOG, the ROM lines shown, newest
// last (run.story.log = [[scriptAddr, textAddr]]: addresses only -- the text is decoded from the ROM each time it is drawn).
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

import { textScreens } from './scene_screen.js';

export const LOG_ROWS = 6;

/** The file offset of the first message a script can show: a walk of its commands, breadth first (goto / call and the *_if branches; a trainer's
 *  intro or defeat line), -1 when there is none in reach. */
export function firstText(rom, ops, addr, budget = 400) {
  const seen = new Set(), q = [addr];
  while (q.length && seen.size < budget) {
    let pc = q.shift();
    while (pc > 0 && pc < rom.length && !seen.has(pc) && seen.size < budget) {
      seen.add(pc);
      const d = ops.args(rom, pc);
      if (!d) break;
      const nm = d.name, a = d.a || [];
      if (nm === 'message' && a[0] > 0) return a[0];
      if (nm === 'loadword' && a[0] === 0 && a[1] > 0) return a[1];
      if (nm === 'trainerbattle' && a[0]) { const t = a[0]; if (t.intro > 0) return t.intro; if (t.defeat > 0) return t.defeat; }
      if ((nm === 'goto' || nm === 'call') && a[0] > 0) { if (nm === 'call') q.push(d.next); pc = a[0]; continue; }
      if ((nm === 'goto_if' || nm === 'call_if') && a[1] > 0) q.push(a[1]);
      if (ops.terminal(nm) && !nm.endsWith('_if')) break;
      pc = d.next;
    }
  }
  return -1;
}
const lineOf = (rom, ops, t, names) => { if (!(t > 0)) return ''; const sc = textScreens(rom, ops, t, names); return sc.length ? sc[0].lines.filter(Boolean).join(' ') : ''; };

/** The rows of a Chronicle tab: 0 EVENTS [{ beat, chapter, text }], 1 LOG [{ text }] (one row per line of the box, oldest first). */
export function chronicleRows(rom, ops, B, S, tab, names, scriptOf) {
  if (!S) return [];
  if (tab === 0) {
    return (S.seen || []).filter((id) => B.byId(id)).map((id) => {
      const b = B.byId(id), at = scriptOf ? scriptOf(b) : -1;
      return { beat: id, chapter: B.chapters.findIndex((c) => c.id === b.chapter) + 1, text: lineOf(rom, ops, firstText(rom, ops, at), names) };
    });
  }
  const rows = [];
  for (const [, t] of S.log || []) {
    let prev = null;
    for (const sc of textScreens(rom, ops, t, names)) for (const ln of sc.lines) { if (ln && ln !== prev) rows.push({ text: ln }); prev = ln || prev; }   // a scrolled box shows its last line again: once in the log
  }
  return rows;
}
