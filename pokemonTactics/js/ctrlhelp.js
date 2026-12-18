// pokemonTactics/js/ctrlhelp.js -- WHAT EACH KEY DOES, readable at a glance (the owner, on a PC, lost to Brock and was "stuck in stroy mode": "what button
// do i hit on pc?" ... "maybe improve the control descriptons" ... "like they can just be read handy on the side on pc or something" ... "they are on the
// bottom, they just read like shit and flip around").
//
// The hint under the picture used to be ONE run-on sentence that was repainted on EVERY change of input source: a mouse move swapped it to the mouse text,
// the next key press swapped it back. This module is what replaced it (boot.js paints it):
//   * a LIST, one action a line: the bound key(s) as key caps + plain words, written for the SCREEN in use (story overworld, a story scene, reading,
//     menus, the world map, battle, the loss screen, VERSUS),
//   * for a DEVICE CLASS, not an input source: keyboard | gamepad | touch. The mouse never changes it (deviceAfter): on a PC the keyboard list stays put
//     and the mouse gets one fixed extra line under it. Only a real switch of device class (keyboard <-> touch <-> gamepad) rewrites the list.
//   * the bound keys come from the live bindings (input.glyph / bindings), so a rebinding in the Controls panel shows at once.
// It also decides the key hints drawn IN the picture (pictureHints: "P: MENU" in the story overworld, "M: NEXT" / "M: CHOOSE" on the loss screen, on a
// keyboard only) and the side panel's room rule (sideRoom). Pure: no DOM, no storage. Words: words.js HINTS.help / HINTS.guide / WORDS kb*.

import { HINTS, keyWord, word } from './words.js';
import { fitScale } from '../../pokemonarena/js/screenfit.js';

export const DEVICES = Object.freeze(['keyboard', 'gamepad', 'touch']);
export const SCREENS = Object.freeze(Object.keys(HINTS.help.rows));
const DIRS = ['up', 'left', 'down', 'right'];                    // the W A S D order
const ARROW = Object.freeze({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' });

/** The device class the list is written for after an input from `source`. The mouse never changes it -- except right after touch, where a mouse means the
 *  touch pad goes away (boot.js padTo(false)) and the visitor is at a PC. */
export function deviceAfter(prev, source) {
  if (source === 'keyboard' || source === 'gamepad' || source === 'touch') return source;
  if (source === 'mouse' && prev === 'touch') return 'keyboard';
  return DEVICES.includes(prev) ? prev : 'keyboard';
}

/** Which screen's list: v = the campaign view (campaign.js view), vs = boot.js's VERSUS mode ('game' | 'lobby' | 'battle'). */
export function helpScreenOf(v, vs = 'game') {
  if (vs === 'lobby') return 'lobby';
  if (vs === 'battle') return 'vsbattle';
  if (!v) return 'menu';
  switch (v.scene) {
    case 'ow':
      if (v.owSlots) return 'slots';                                 // (slots) the slot machine owns the buttons
      if (v.owSafari) return 'safari';                               // (safari) the safari battle owns the buttons
      if (v.owMenu) return 'menu';
      if (v.owNote || v.replaying || (v.ow && (v.ow.scene || v.ow.msg || v.ow.choice))) return 'scene';
      return 'walk';
    case 'card': case 'story': case 'gain': case 'loot': return 'text';
    case 'battle': case 'quick': return 'battle';
    case 'lost': return 'lost';
    case 'world': return v.menu || v.msg ? 'menu' : 'world';
    default: return 'menu';
  }
}

/** The labels of a key list as key caps: single letters run together ('WASD'), longer names apart ('Page Up'). */
const joinCaps = (labels) => (labels.every((l) => l.length === 1) ? labels.join('') : labels.join(' '));

/**
 * The key caps of a row's keys on a device. io = { glyph(action, device), codes(action) -> the action's bound keyboard codes, label(code) }.
 * keys: an action ('a', 'start' ...), 'move' (the four directions), 'updown', one direction ('down' ...), 'lr', or a page key 'page:mute' | 'page:vol' | 'page:full'.
 */
export function capsOf(keys, device, io) {
  const g = (a) => { try { return io.glyph(a, device) || ''; } catch (_e) { return ''; } };
  const codes = (a) => { try { const l = io.codes(a); return Array.isArray(l) ? l : []; } catch (_e) { return []; } };
  const label = (c) => ARROW[c] || (() => { try { return io.label(c) || c; } catch (_e) { return c; } })();
  if (keys.startsWith('page:')) {
    if (device !== 'keyboard') return [];
    return { 'page:mute': ['O'], 'page:vol': ['-', '='], 'page:full': ['F'] }[keys] || [];
  }
  if (device === 'touch') return [];
  if (keys === 'move' || keys === 'updown') {
    const dirs = keys === 'move' ? DIRS : ['up', 'down'];
    if (device === 'gamepad') return [HINTS.help.gamepadMove];
    const out = [];
    for (let i = 0; i < 4; i++) {                                 // the first key of each direction, then the second (arrows, then W A S D) ...
      const set = dirs.map((d) => codes(d)[i]);
      if (!set.every(Boolean)) break;
      out.push(joinCaps(set.map(label)));
      if (out.length === 2) break;                                 // ... two sets at most: a list line, not the rebinding table
    }
    return out;
  }
  if (DIRS.includes(keys)) {                                      // one direction: its keys (arrow, then the letter), or the pad's
    if (device === 'gamepad') return [HINTS.help.gamepadDir[keys]];
    return codes(keys).slice(0, 2).map(label);
  }
  if (keys === 'lr') return [g('l'), g('r')].filter(Boolean);
  const one = g(keys);
  return one ? [one] : [];
}

/**
 * The list for a screen on a device: { device, screen, head, title, rows: [{ keys, caps: [..], text }], mouse }.
 * Touch rows carry no caps (the words name the pad's buttons); a keyboard list carries the ONE fixed mouse line.
 */
export function helpList(screen, device, io) {
  const scr = SCREENS.includes(screen) ? screen : 'menu';
  const dev = DEVICES.includes(device) ? device : 'keyboard';
  const H = HINTS.help;
  const src = dev === 'touch' ? H.touch[scr] : H.rows[scr];
  const rows = src.map(([keys, text]) => ({ keys, caps: dev === 'touch' ? [] : capsOf(keys, dev, io), text }));
  return { device: dev, screen: scr, head: H.head[dev], title: H.screens[scr], rows, mouse: dev === 'keyboard' ? H.mouse : null };
}

/** A string that says the whole list (a test's and a screen reader's view of it). */
export function listText(list) {
  return list.rows.map((r) => (r.caps.length ? r.caps.join(' / ') + ' ' : '') + r.text).join('; ') + (list.mouse ? '; ' + list.mouse : '');
}

/**
 * THE CONTROLS PANEL'S GUIDE: every control grouped (Moving, Choosing, Menus, Battle, Sound & screen), with its keyboard keys (ALL the bound ones), its
 * controller button and its touch button, and what it does in this game. -> [{ group, rows: [{ keys, kb: [..], pad: [..], touch, text }] }]
 */
export function guideRows(io) {
  const G = HINTS.guide;
  const kbAll = (keys) => {
    if (keys.startsWith('page:')) return capsOf(keys, 'keyboard', io);
    if (keys === 'move') return capsOf('move', 'keyboard', io);
    let l = [];
    try { l = io.codes(keys) || []; } catch (_e) { l = []; }
    return l.map((c) => ARROW[c] || (() => { try { return io.label(c) || c; } catch (_e) { return c; } })());
  };
  return G.groups.map(([group, rows]) => ({
    group,
    rows: rows.map(([keys, text]) => ({ keys, kb: kbAll(keys), pad: keys.startsWith('page:') ? [] : capsOf(keys, 'gamepad', io), touch: G.touch[keys] || '', text })),
  }));
}

/**
 * THE KEY HINTS IN THE PICTURE (campaign_screen.js draws them in the ROM font): on a keyboard only (help = { a, start } bound key labels; null on touch or a
 * controller). The story overworld while the player walks: '<START>: MENU'; the loss screen: '<A>: NEXT' over the white-out lines, '<A>: CHOOSE' at
 * RETRY / BACK. And once, on the title: the pointer to the Controls button (help.note). -> [{ text, where }] (where: 'ow' | 'lost' | 'title').
 */
export function pictureHints(v, help) {
  if (!v || !help) return [];
  const out = [];
  if (v.scene === 'title' && help.note && !(v.title && v.title.summary) && !v.msg && !v.ask) out.push({ text: word('ctlNote'), where: 'title' });
  if (!help.keys) return out;
  if (v.scene === 'ow' && helpScreenOf(v) === 'walk' && !(v.ow && v.ow.fade && v.ow.fade.level)) {
    const t = keyWord('kbMenu', help.keys.start); if (t) out.push({ text: t, where: 'ow' });
  }
  if (v.scene === 'lost') {
    const t = keyWord(v.menu ? 'kbChoose' : 'kbNext', help.keys.a); if (t) out.push({ text: t, where: 'lost' });
  }
  return out;
}

/* ---- THE SIDE PANEL'S ROOM (boot.js fit) ---- */
export const PANEL_W = 248;          // the panel's width beside the picture (css px): a key cap + the longest line of a list ('Talk / check')
export const PANEL_HIDDEN_W = 76;    // the column when the player hid the list: only its Keys button
export const PANEL_GAP = 16;         // between the picture and the panel
export const OLD_LINE = 40;          // what the old hint line under the picture took at the least (arena.css #keys min-height 32 + the 8 px gap)
export const FULL_MIN = 180;         // PC fullscreen: the narrowest panel that may sit in the black margin

/**
 * May the list sit BESIDE the picture, and how big is the picture then? The rule: the picture keeps at least the size it had with the old hint line under
 * it (never smaller than before), and the panel takes its width beside it. room = { availW, availH (the room with nothing under the picture but the status
 * line), dpr }, hidden = the player hid the list. -> { side: bool, scale: fitScale result for the side layout | null, floor: the old size }
 */
export function sideRoom({ availW, availH, dpr = 1 }, hidden = false) {
  const w = hidden ? PANEL_HIDDEN_W : PANEL_W;
  const floor = fitScale({ availW, availH: availH - OLD_LINE, dpr });
  const s = fitScale({ availW: availW - w - PANEL_GAP, availH, dpr });
  const side = availW - w - PANEL_GAP > 0 && s.cssW + 0.5 >= floor.cssW;
  return { side, scale: side ? s : null, floor, width: w };
}

/** PC fullscreen: the picture fills the screen (pcfull.js pcFullScale, the exact fit of v1.0.3); the list sits in the right-hand black margin when that is at least FULL_MIN wide
 *  plus a gap each side, else it is hidden. -> { show, left, top, width } (css px). */
export function fullRoom({ vw, picLeft, picW, picTop }, hidden = false) {
  const margin = vw - (picLeft + picW);
  const need = (hidden ? PANEL_HIDDEN_W : FULL_MIN) + 2 * PANEL_GAP;
  if (margin < need) return { show: false };
  const width = hidden ? PANEL_HIDDEN_W : Math.min(PANEL_W, margin - 2 * PANEL_GAP);
  return { show: true, left: picLeft + picW + PANEL_GAP, top: Math.max(picTop, 72), width };
}
