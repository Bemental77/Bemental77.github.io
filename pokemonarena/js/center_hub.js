// pokemonarena/js/center_hub.js -- THE TRAINER CENTER in the hub's picture: the app's state machine (pokemonarena/INAPP.md "The app interface" is the contract every line here follows).
//
// A walkable Pokemon Center. THE ROOM IS THE ROM'S: which cells can be walked, where the door mat, the counter, the nurse, the PC, the wall map and the signs are come from the ROM's own map
// at run time (center_room.js roomFromWorld), handed to this model by its ctl (setRoom). Nothing of the map is written here; until a room is handed in the screen is empty and B goes back.
//
// Pure ES module (browser + Node): no DOM, no ROM, no clock, no storage, no network, no randomness. Everything that is not pure is center_ctl.js, which drives this model through the methods
// under "FOR THE CTL" and hears its effects ({ app: 'center', type }).
//
// SCREEN    center   (parent: 'online', where it is opened from). One path; what is on it is the MODE:
//   wait    the screen is open but the player has not walked in: Open to battles is starting, or the player is being asked first (the service's first-time disclosure, hub_presence.js, or THE
//           CENTER'S OWN QUESTION, askIn(): what walking in lists, YES / NO with NO highlighted). Nothing is published. B goes back
//   room    walking. GBA walking: one cell at a time on the 16 px grid, 16 frames a cell, the ROM's three-picture walk; a held direction keeps walking (tick(path, held)); a direction pressed
//           while standing turns at once and walks if it is still held 8 frames later; walls and the counter stop you (the ROM's collision). A is whatever you face; B / START open the menu;
//           a tap on a floor cell walks there by the shortest way, a tap on a trainer or a thing walks up to it and does what A does. People do not block people
//   menu    LOOK / EMOTE / TEAM / WHO'S HERE / EXIT (B or START closes it)
//   look    the picker over the ROM's trainer sprites (room.looks), sixteen to a page, the highlighted one walking in place
//   emote   the picker over the ROM's emote icons
//   who     WHO'S HERE: everyone who is open, in the room or not; A on a row is what A is in front of them
// WHAT A DOES in front of: another player -> "<NAME>   W-L online", what asking does, and ASK TO BATTLE / CANCEL (JOIN THEIR BATTLE when they host a listed game; a plain line when they cannot
//   be battled);
//   the nurse (across the counter) -> a welcome and the way to PLAY ONLINE; the PC -> the Team Builder (B there comes back here, to where you stood); the wall map -> WHO'S HERE;
//   a sign -> what the Center shares about you. What is FACED comes first; a trainer standing on the player's own cell is talked to only when nothing is faced. Standing on the door mat and
//   stepping down leaves.
// THE QUESTIONS are the hub's dialog layer (ROM message box and window): ids 'center:enter', 'center:talk', 'center:asking', 'center:note', 'center:nurse', 'center:sign'. The layer shows ONE dialog
//   at a time, first in first shown, so the Center's own must never stand in front of "<name> wants to battle you" (the service's question, which is a NO by itself after 25 s): makeWay() takes
//   them off the screen the moment somebody asks, and a notice that only reports something (an answer, a cancel) goes by itself after NOTE_TICKS a page.
//
// THE START OF THE GAME (2026-12-05, the owner: "the game should be loaded into the trainer center to start ... This is the tutorial area - the tower would be outside"): the page opens here
//   (boot.js), so the Center is the Arena's home and its TUTORIAL AREA. The map's own people are GUIDES (center_room.js guides): each explains one thing and offers to go there. THE DOOR
//   LEADS OUTSIDE, TO THE TOWER (B there comes back in at the door). A player who says NO to going online still walks in, OFFLINE: nobody sees them, the chat is closed, and the nurse
//   offers to go online. MAIN MENU (the menu's last row) is the hub's main menu.
// THE CHAT (the owner: "need to add a chat like world of warcraft"): a panel in the lower left of the room, the room's own picture darkened behind it (as the GBA's brightness blend does),
//   TABS (GENERAL: everything; ROOM: the people walking in this room; ONLINE: everyone who is online, wherever they are in the Arena), the lines in the ROM font in colours of the ROM's
//   text palette (ROOM white, ONLINE orange, the Center's own lines green, a refusal red), and under it the line being typed. ENTER or / on a keyboard, SELECT, or a tap on the panel opens
//   the line; a real keyboard types into it, Enter sends, Escape closes; A (or a tap on the line) opens the in-picture keyboard; a tap anywhere but its tabs and its text only closes it
//   (nothing else: no menu, no walk, no guide, no trainer); L / R change the channel; up / down scroll. "/o" or "/1"
//   sends to ONLINE, "/r" or "/s" to the ROOM. The lines fade out after CHAT_FADE frames without a new one. chat_net.js carries them.
// EFFECTS for the ctl: { app: 'center', type: 'moved' } (I stepped or turned: tell the room) | 'look' { code } | 'emote' { e } | 'ask' { id, name } | 'join' { id, room } | 'cancel-ask' |
//   'sound' { what: 'bump' | 'door' | 'pc' } | 'chat' { chan: 'room' | 'online', text } | 'go-online' | 'go-offline' | 'boot' (the first data refresh: the ctl starts with the page, for the ONLINE chat). A press in the room names its own sound ({ type: 'sfx', key: null }: a step is silent; the menu opens with the ROM's window sound).

import { createMenu } from './hub_menu.js';
import { wrapDialog, DIALOG_ARM_TICKS } from './hub_dialog.js';
import { createGrid, ahead, VEC, CELL, STATUS_EMOTE } from './center_room.js';
import { lookFor, lookCode, lookId } from './center_look.js';
import { createEntrySlot, filterText } from './textentry.js';

const ID = 'center';
const PATHS = Object.freeze(['center']);
const parent = () => 'main';          // (the Center is where the game starts: B, from a Center the page opened at, is the main menu. Opened from PLAY ONLINE it steps back there)

/** Frames (the hub's clock, 59.7275 Hz): a cell, the turn before a walk, between two bump sounds, an emote over a head; and how far (px) a trainer may lag before they are simply put where they are. */
export const WALK = Object.freeze({ step: 16, turn: 8, bump: 32, emote: 120, snap: 40 });
/** How long a notice that only REPORTS something ("Bob said not now.", "Challenge cancelled.") stays when nobody presses A: frames a page (six seconds). It then goes by itself, so a player who
 *  walked away from one is not left standing behind it. */
export const NOTE_TICKS = 360;
/** The chat: frames a line stays in the panel when nobody is typing (20 s), the longest line, how many lines a page keeps. */
export const CHAT_FADE = 1200;
export const CHAT_MAX = 80;
export const CHAT_KEEP = 120;
/** The walk cycle within one cell: the first half shows a walk picture (alternating the ROM's two), the second half the standing one. */
export const stepOf = (t, foot) => (t < WALK.step / 2 ? foot : 0);
/** The room's rectangles besides the map itself (logical pixels). A window's numbers are its INTERIOR (the ROM ring is outside it). */
export const CGEOM = Object.freeze({
  menu: Object.freeze({ x: 150, y: 10, w: 78 }),
  hint: Object.freeze({ x: 190, y: 145, w: 50, h: 15 }),                                             // what B does, in the black strip under the room; a tap on it opens the menu
  look: Object.freeze({ x: 8, y: 8, w: 224, h: 96, top: 16, cols: 8, rows: 2, cw: 28, ch: 40 }),     // a title row, then 8 x 2 sprites of 16 x 32
  emote: Object.freeze({ x: 24, y: 32, w: 192, h: 64, top: 16, cols: 8, rows: 2, cw: 24, ch: 24 }),  // a title row, then 8 x 2 icons of 16 x 16
  who: Object.freeze({ x: 12, y: 8, w: 216, h: 96, top: 16, rows: 5, pitch: 16 }),                   // a title row, then five trainers
  // THE CHAT PANEL: lines bottom-up from `bottom`, `pitch` apart, the tabs above them, the line being typed in the wall strip under the room. Narrow (left of the door mat) while walking,
  // the whole width while typing.
  chat: Object.freeze({ x: 2, w: 148, wideW: 236, lines: 4, wideLines: 7, pitch: 9, bottom: 144, tabH: 10, tabGap: 2, input: Object.freeze({ y: 146, h: 12 }) }),
});
/** The chat's tabs (GENERAL shows every line) and what each shows. */
export const CHAT_TABS = Object.freeze([Object.freeze({ id: 'general', label: 'GENERAL' }), Object.freeze({ id: 'room', label: 'ROOM' }), Object.freeze({ id: 'online', label: 'ONLINE' })]);
const TAB_SHOWS = Object.freeze({ general: null, room: Object.freeze(['room', 'sys', 'err']), online: Object.freeze(['online', 'sys', 'err']) });
/** Where a tab chip stands (the renderer and the hit test measure the same way: the label's width in the small font + 6). */
export function chatTabs(measure, wide) {
  const G = CGEOM.chat, top = G.bottom - (wide ? G.wideLines : G.lines) * G.pitch - G.tabH - G.tabGap;
  let x = G.x;
  return CHAT_TABS.map((t) => { const w = measure('small', t.label) + 6, r = { id: t.id, label: t.label, x, y: top, w, h: G.tabH }; x += w + 1; return r; });
}
export function chatBox(wide) { const G = CGEOM.chat, n = wide ? G.wideLines : G.lines; return { x: G.x, y: G.bottom - n * G.pitch - 1, w: wide ? G.wideW : G.w, h: n * G.pitch + 1, lines: n }; }
export function chatInput(wide) { const G = CGEOM.chat; return { x: G.x, y: G.input.y, w: wide ? G.wideW : G.w, h: G.input.h }; }
/** "/o hello" -> { chan: 'online', text: 'hello' }; "/r", "/s" the room; a line without a command goes to `chan`. An unknown command is said as it is. */
export function chatCommand(line, chan) {
  const m = /^\/(\w+)\s*(.*)$/.exec(String(line || '').trim());
  if (m) { const c = m[1].toLowerCase(); if (['o', '1', 'online', 'g', 'general', 'all'].includes(c)) return { chan: 'online', text: m[2] }; if (['r', 's', 'say', 'room', '2'].includes(c)) return { chan: 'room', text: m[2] }; }
  return { chan, text: String(line || '') };
}
export const DLG = Object.freeze({ enter: 'center:enter', talk: 'center:talk', asking: 'center:asking', note: 'center:note', nurse: 'center:nurse', sign: 'center:sign', guide: 'center:guide' });
export const MENU_ROWS = Object.freeze([['look', 'LOOK'], ['emote', 'EMOTE'], ['team', 'TEAM'], ['who', "WHO'S HERE"], ['chat', 'CHAT'], ['exit', 'MAIN MENU']].map(([id, label]) => Object.freeze({ id, kind: 'item', label })));
// THE ANSWER AT THE DOOR IS KEPT (center_ctl.js CENTER_START_KEY): every question whose answer is remembered as the player's start choice says so before it is answered (review finding F7)
const KEPT = 'Your answer is kept for every later start here; the nurse can change it.';
/** Every sentence of the room that this site wrote (the ROM has no line for them); each is set in the ROM font and measured against its window by the tests. */
export const WORDS = Object.freeze({
  // one more sentence for the service's first-time disclosure (hub_presence.js turnOn({ also })), which has just said "Nothing else is shared": so it is said as the exception it is; and that
  // the answer is kept (hub_presence.js disclosurePages takes 200 characters of it)
  also: 'The Trainer Center is the one exception: there your look and where you stand are listed too. ' + KEPT,
  keep: KEPT,
  nurseOnKept: 'GO ONLINE is kept: every later start walks you in online, until you choose GO OFFLINE.',
  nurseOffKept: 'GO OFFLINE switches OPEN TO BATTLES off and takes you out of the room, and every later start walks you in offline.',
  // WHAT THE CENTER SHARES (the Center's own question before walking in, and the signs), A PAGE A THOUGHT: each entry of `shares` is one page of the message box, then how it ends
  // (`sharesEnd`; `sharesStay` for a player whose OPEN TO BATTLES switch is on: their listing does not go when they leave)
  shares: Object.freeze(['While you are in the TRAINER CENTER you are open to battles.', 'On public servers: your trainer name, record, look and where you stand.', 'Anyone can see them and challenge you. Nothing else is shared.']),
  sharesEnd: 'Leaving the TRAINER CENTER takes it all down.',
  sharesStay: 'When you leave you stay listed, because OPEN TO BATTLES is on.',
  enterAsk: 'Walk in?',
  nurse: 'Welcome to the TRAINER CENTER! Everyone here is open to battles. Walk up to a trainer and press A. ENTER or SELECT opens the chat.',
  nurseOff: 'You are offline: nobody can see you here, and the chat is closed. Go online to battle and chat with everyone?',
  goOnline: 'GO ONLINE', stayOff: 'STAY OFFLINE', notNow: 'NOT NOW', goOffline: 'GO OFFLINE',
  // THE GUIDES (the map's own people; center_room.js GUIDE_TOPICS): what each explains, a page a thought, and the place it offers to take the player to
  guide: Object.freeze({
    team: Object.freeze({ says: Object.freeze(['Teams are built at the PC up there: Pokemon, moves, items, natures, EVs and IVs.', 'Then battle with them from BATTLE WITH MY TEAM in the main menu.']), go: 'OPEN THE PC' }),
    tower: Object.freeze({ says: Object.freeze(['The TOWER is outside! 30 floors of trainers, and you choose a buff after every floor.', 'Walk out of the door down there to climb it.']), go: 'GO TO THE TOWER' }),
    battle: Object.freeze({ says: Object.freeze(['New here? A QUICK BATTLE gives both sides random teams against the computer.', 'B opens the menu here any time. MAIN MENU has everything else.']), go: 'QUICK BATTLE' }),
    online: Object.freeze({ says: Object.freeze(['Everyone walking in here is online. Walk up to a trainer and press A to battle.', 'PLAY ONLINE invites a friend with a room code.']), go: 'PLAY ONLINE' }),
  }),
  tour: 'Welcome to the TRAINER CENTER! Talk to the people here to learn the Arena. The TOWER is outside. ENTER or SELECT chats with everyone here.',
  chatHello: 'Welcome to the TRAINER CENTER.',
  chatKeys: 'ENTER or SELECT: chat. A: talk. B: menu.',
  chatOffline: 'You are offline. Talk to the nurse to go online and chat.',
  chatOnline: 'You are online: everyone here can read the chat.',
  chatAuto: 'You walked in ONLINE, as you chose before. The nurse can take you offline.',
  chatFast: 'Slow down: wait a moment before the next line.',
  chatNoRoom: 'The ROOM channel is for the people walking in here: go online first.',
  chatPrompt: Object.freeze({ room: 'ROOM:', online: 'ONLINE:' }),
  chatEntry: 'SAY:',
  chatEmpty: 'Type, then ENTER.  A: keyboard  B: close',
  nurseAsk: 'To battle a friend, or anyone who is looking, use PLAY ONLINE. Go there now?',
  getting: 'is still getting ready to battle.',
  version: 'is on another version of the Arena. Reloading the page on both sides fixes it.',
  here: 'is here in the TRAINER CENTER.',
  menu: "is open from the Arena's menu.",
  askDoes: 'If they accept, a 3 v 3 battle opens on both screens.',
  joinDoes: (fmt) => 'You join their ' + fmt + ' battle at once.',
  withdrawn: (n) => 'Your challenge to ' + n + ' was withdrawn.',
  someone: 'That trainer',
  cancelled: 'Challenge cancelled.',
  off: 'OPEN TO BATTLES was switched off, so you left the TRAINER CENTER.',
  noStart: 'OPEN TO BATTLES could not start, so the TRAINER CENTER is closed for now.',
  hint: 'B: MENU', starting: 'GETTING READY...', connecting: 'CONNECTING...', offline: 'OFFLINE', noRoom: 'LOADING...', away: 'OFFLINE  B: MENU',
  lookMsg: Object.freeze(['Choose how you look.', 'A: this one   B: back']), emoteMsg: Object.freeze(['Choose an emote.', 'A: show it   B: back']), whoMsg: 'A: battle   B: back', whoNone: 'Nobody else is here yet.',
});
export const ANSWER_WORDS = Object.freeze({
  declined: (n) => n + ' said not now.',
  busy: (n) => n + ' is answering another challenge. Try again in a moment.',
  timeout: (n) => n + ' did not answer.',
  unsupported: () => 'This browser cannot send a private challenge. Use PLAY ONLINE with a room code.',
  gone: (n) => n + ' is not open to battles any more.',
  off: () => 'You are not open to battles yet. Try again in a moment.',
  storage: () => 'The battle could not be opened: this browser blocks the storage it needs.',
});
export const DOING = Object.freeze({ here: 'HERE', arriving: 'ARRIVING', menu: 'IN THE MENU', looking: 'LOOKING', waiting: 'WAITING', other: 'OTHER VERSION' });
const DIR_KEYS = Object.freeze(['up', 'down', 'left', 'right']);
const SILENT = Object.freeze({ type: 'sfx', key: null });
const inR = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
const recOf = (rec) => (Array.isArray(rec) && rec.length === 2 && rec.every((n) => Number.isInteger(n) && n >= 0) ? [rec[0], rec[1]] : null);
const recText = (rec) => (rec ? rec[0] + '-' + rec[1] : '');
const fmtText = (f) => (f === '6v6' ? '6 v 6' : '3 v 3');
// a stable number from a board id: a player who lists no look is still the same trainer every time
const hashOf = (s) => { let h = 0x811c9dc5; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0; return h; };

export function createCenterHub(ctx) {
  const menu = createMenu(CGEOM.menu);
  const me = { x: 0, y: 0, d: 'up', mv: null, turn: 0, bump: 0, foot: 1, look: null, ap: null, name: 'Player', rec: null, emote: null, placed: false };          // (ap: the look's colours, center_look.js paintCode)
  const S = {
    room: null, grid: null, phase: 'closed', mode: 'room', net: 'off', why: null,
    walk: null,               // a tapped walk: { steps, face, after }
    lastDir: null,            // the direction pressed last (of several held, it is the one that counts)
    people: [], disp: new Map(), spotOf: new Map(),
    talk: null, asking: null, keep: false,
    entering: false,          // the Center's own question (DLG.enter) is waiting for its answer
    enterHeld: false,         // ... and was taken off the screen to make way for "<name> wants to battle you" (resume() puts it back)
    lookCur: 0, emoCur: 0, whoCur: 0, whoFrom: 'menu', tick: 0,
    online: false,            // walked in ONLINE (the room's connection is up and the player is listed); false: walked in offline, or not in
    guide: null,              // the guide whose question is on the screen
    booted: false,            // the first data refresh asked for the ctl (it runs with the page: the ONLINE chat)
    // THE CHAT: the lines kept (oldest first), the tab shown, the line being typed ({ text, caret, chan } | null), how many lines up the panel is scrolled, when the last line came (S.tick),
    // the channel last said on (where GENERAL sends)
    chat: { lines: [], tab: 'general', typing: null, scroll: 0, lastAt: -1e9, last: 'room', seq: 0 },
  };
  const entry = createEntrySlot();          // the in-picture keyboard, for the chat line (A on the line, a tap on it)
  const looks = () => (S.room ? S.room.looks : []);
  const eff = (type, o) => ({ app: ID, type, ...(o || {}) });
  const px = ctx.msgPx - 14;                                           // (a page that is followed by another leaves room for the "more" arrow)
  const pagesOf = (text) => wrapDialog(text, ctx.measure, px);
  const closeAll = () => { for (const id of [DLG.enter, DLG.talk, DLG.asking, DLG.nurse, DLG.sign, DLG.note, DLG.guide]) ctx.dialog.close(id); S.entering = false; S.enterHeld = false; S.guide = null; };
  // a notice. It goes by itself after NOTE_TICKS a page unless `stay` (a state the player waits in: "accepted! Opening the battle...")
  const note = (text, stay) => { const pages = pagesOf(text); ctx.dialog.close(DLG.note); ctx.dialog.open({ id: DLG.note, pages, choice: null, ...(stay ? {} : { ticksLeft: NOTE_TICKS * pages.length }) }); };
  const sharePages = () => (S.why || [...WORDS.shares, WORDS.sharesEnd]).flatMap((c) => pagesOf(c));
  // THE CENTER'S OWN QUESTION: what walking in lists, then "Walk in?" YES / NO. NO is highlighted and is the last option (B is NO from any page); it listens after the arm delay, because it
  // appears by itself a moment after the screen opened (the A that opened the Center must not be the A that turns its first page)
  const openEnter = () => ctx.dialog.open({ id: DLG.enter, pages: [...sharePages(), ...pagesOf(WORDS.keep), [WORDS.enterAsk, '']], choice: { options: ['YES', 'NO'], cursor: 1 }, armTicks: DIALOG_ARM_TICKS });          // (WORDS.keep: the answer is the start choice)
  const inRoom = () => S.phase === 'in' && !!S.grid;

  /* ---------------------------------------------------------------- the chat */
  const C = S.chat;
  const tabShows = (tab, c) => { const l = TAB_SHOWS[tab]; return !l || l.includes(c); };
  const fresh = () => !!C.typing || entry.isOpen() || S.tick - C.lastAt < CHAT_FADE;
  const chanOf = () => (C.tab === 'online' ? 'online' : C.tab === 'room' ? 'room' : C.last);
  function addLine(line) {
    C.lines.push({ id: ++C.seq, c: line.c, name: line.name ? String(line.name).slice(0, 12) : '', text: String(line.text || '').slice(0, 120), mine: !!line.mine });
    if (C.lines.length > CHAT_KEEP) C.lines.splice(0, C.lines.length - CHAT_KEEP);
    if (C.scroll && tabShows(C.tab, line.c)) C.scroll++;          // (a player reading older lines stays on them)
    C.lastAt = S.tick;
  }
  const sys = (text, kind) => addLine({ c: kind === 'err' ? 'err' : 'sys', text });
  const shownLines = () => C.lines.filter((l) => tabShows(C.tab, l.c));
  function openChat(text) {
    if (!inRoom()) return [];
    S.walk = null;
    if (!C.typing) C.typing = { text: '', caret: 0, chan: chanOf() };
    if (typeof text === 'string' && text) { C.typing.text = filterText('name', text).text.slice(0, CHAT_MAX); C.typing.caret = C.typing.text.length; }
    C.lastAt = S.tick;
    return [{ type: 'sfx', key: 'se_menu_open' }];
  }
  // (closing the line, or saying it, leaves no walk behind: nothing that was asked for while it was open goes on once it is gone)
  function closeChat() { C.typing = null; entry.close(); C.lastAt = S.tick; S.walk = null; return []; }
  /** Say the line: a command picks the channel ("/o", "/r"); the ctl sends it (chat_net.js). Offline, or the ROOM while not in it: a line in red says why, nothing is sent. */
  function sendChat(raw) {
    const t = C.typing; C.typing = null; C.lastAt = S.tick; S.walk = null;
    const cmd = chatCommand(raw, t ? t.chan : chanOf());
    const text = filterText('name', cmd.text.replace(/\s+/g, ' ')).text.trim().slice(0, CHAT_MAX);
    if (!text) return [];
    if (!S.online) { sys(WORDS.chatOffline, 'err'); return []; }
    C.last = cmd.chan;
    return [eff('chat', { chan: cmd.chan, text })];
  }
  /** The in-picture keyboard, over the room, with the line typed so far: OK says it, CANCEL goes back to the line. */
  function openKeyboard() {
    const t = C.typing || { text: '', caret: 0, chan: chanOf() };
    C.typing = t;
    entry.open({ id: 'chat', title: WORDS.chatPrompt[t.chan] || WORDS.chatEntry, value: t.text, max: CHAT_MAX, charset: 'name', allowEmpty: true }, (r) => {
      if (!r.ok) { C.lastAt = S.tick; return []; }
      C.typing = { ...t, text: r.value };
      return sendChat(r.value);
    });
    return [];
  }
  /** A real keyboard on the open line: letters go in, Enter says it, Escape closes it. */
  function typeChat(input) {
    const t = C.typing; if (!t || !input) return [];
    if (typeof input.text === 'string') {
      const add = filterText('name', input.text.replace(/\s+/g, ' ')).text;
      const room = CHAT_MAX - t.text.length;
      if (add && room > 0) { const a = add.slice(0, room); t.text = t.text.slice(0, t.caret) + a + t.text.slice(t.caret); t.caret += a.length; }
      return [];
    }
    switch (input.key) {
      case 'enter': return sendChat(t.text);
      case 'escape': return closeChat();
      case 'backspace': if (t.caret > 0) { t.text = t.text.slice(0, t.caret - 1) + t.text.slice(t.caret); t.caret--; } return [];
      case 'delete': if (t.caret < t.text.length) t.text = t.text.slice(0, t.caret) + t.text.slice(t.caret + 1); return [];
      case 'left': t.caret = Math.max(0, t.caret - 1); return [];
      case 'right': t.caret = Math.min(t.text.length, t.caret + 1); return [];
      case 'home': t.caret = 0; return [];
      case 'end': t.caret = t.text.length; return [];
      default: return [];
    }
  }
  const scrollChat = (d) => { const n = shownLines().length; C.scroll = Math.max(0, Math.min(Math.max(0, n - 1), C.scroll + d)); C.lastAt = S.tick; };
  function cycleChan(d) {
    const t = C.typing; if (!t) return;
    t.chan = t.chan === 'room' ? 'online' : 'room';
    if (d) { /* (two channels: either way is the other one) */ }
  }
  function setTab(id) { if (CHAT_TABS.some((t) => t.id === id)) { C.tab = id; C.scroll = 0; C.lastAt = S.tick; if (C.typing && id !== 'general') C.typing.chan = id; } }
  /** The press of a button while the line is open (a pad, the on-screen buttons, the up / down arrows: a real keyboard's letters arrive as type()). */
  function pressChat(action) {
    if (action === 'a' || action === 'select') return openKeyboard();
    if (action === 'b') return closeChat();
    if (action === 'start') return sendChat(C.typing.text);
    if (action === 'up') { scrollChat(1); return []; }
    if (action === 'down') { scrollChat(-1); return []; }
    if (action === 'l' || action === 'r') { cycleChan(action === 'r' ? 1 : -1); return []; }
    if (action === 'left') return typeChat({ key: 'left' });
    if (action === 'right') return typeChat({ key: 'right' });
    return [];
  }
  const wideChat = () => !!C.typing;
  // THE CHAT TAKES NO TAP FROM THE ROOM (WoW's chat frame: its lines are see-through to the world, its tabs fade out when it is idle): the lines and the tabs sit over floor cells,
  // and a busy room keeps the lines up all the time, so a tap there walks. Only the OPEN line takes taps: its tabs and its text (the keyboard). It is opened with ENTER, SELECT or MENU > CHAT.
  function chatHit(x, y) {
    if (!C.typing) return null;
    for (const t of chatTabs(ctx.measure, true)) if (inR(t, x, y)) return { kind: 'tab', id: t.id };
    if (inR(chatInput(true), x, y)) return { kind: 'chat-line' };
    return null;
  }
  function chatView() {
    const wide = wideChat(), n = (wide ? CGEOM.chat.wideLines : CGEOM.chat.lines) + 4;
    const list = shownLines(), end = Math.max(0, list.length - C.scroll);
    return {
      tab: C.tab, tabs: chatTabs(ctx.measure, wide), wide, fresh: fresh(), scroll: C.scroll, offline: !S.online,
      lines: list.slice(Math.max(0, end - n), end).map((l) => ({ id: l.id, c: l.c, name: l.name, text: l.text, mine: l.mine })),
      typing: C.typing ? { chan: C.typing.chan, text: C.typing.text, caret: C.typing.caret, prompt: WORDS.chatPrompt[C.typing.chan] } : null,
    };
  }

  /* ---------------------------------------------------------------- who is in the room */
  // the sprite a code draws: the ROM sprite it names; the first avatar for an old code, junk or an id the ROM's list lacks (INAPP.md "Contract 4"); for a player who lists NO look, one picked by their id
  const gfxOf = (code, id) => { const L = looks(); return (code === null || code === undefined) && L.length ? L[hashOf(id) % L.length] : lookFor(code, L); };
  /**
   * The people the room shows, from the room's walkers (center_net.js list()) and the board's open players (hub_presence.js players()). A walker's `b` names their listing (each listing is
   * claimed by the FIRST walker who names it: a copycat cannot take over somebody else's); the players nobody walks as stand at the spots, in the order they were first seen, and keep their spot;
   * those beyond the last spot are in the list only.
   */
  function compose(walkers, players) {
    const out = [], linked = new Set(), named = new Set(), byId = new Map();
    for (const p of players) if (p && typeof p.id === 'string') byId.set(p.id, p);
    for (const w of walkers) {
      if (!w || typeof w.s !== 'string') continue;
      if (w.b) named.add(w.b);
      const g = w.b && !linked.has(w.b) ? byId.get(w.b) || null : null;
      if (g) linked.add(g.id);
      out.push({ id: 'w:' + w.s, kind: 'walker', name: String(w.name).slice(0, 12), rec: recOf(w.rec) || (g ? recOf(g.rec) : null), gfx: gfxOf(w.av, w.s), ap: typeof w.ap === 'string' ? w.ap : null, x: w.x, y: w.y, d: w.d, listing: g, doing: !g ? 'arriving' : g.compatible ? 'here' : 'other', emote: w.emote && Number.isInteger(w.emote.e) ? w.emote.e : null });
    }
    const rest = [...byId.values()].filter((p) => !linked.has(p.id) && !named.has(p.id));
    const still = new Set(rest.map((p) => p.id));
    for (const id of [...S.spotOf.keys()]) if (!still.has(id)) S.spotOf.delete(id);
    const spots = S.room ? S.room.spots : [], used = new Set(S.spotOf.values());
    for (const p of rest) {
      if (!S.spotOf.has(p.id)) { const free = spots.findIndex((_s, i) => !used.has(i)); if (free >= 0) { S.spotOf.set(p.id, free); used.add(free); } }
      const sp = S.spotOf.has(p.id) ? spots[S.spotOf.get(p.id)] : null;
      const doing = !p.compatible ? 'other' : p.doing === 'looking' || p.doing === 'waiting' ? p.doing : 'menu';
      out.push({ id: 'g:' + p.id, kind: sp ? 'spot' : 'list', name: String(p.name).slice(0, 12), rec: recOf(p.rec), gfx: gfxOf(p.look, p.id), x: sp ? sp.x : -1, y: sp ? sp.y : -1, d: sp ? sp.d : 'down', listing: p, doing, emote: sp ? STATUS_EMOTE[doing] : null });
    }
    return out;
  }
  const inPicture = (p) => p.kind !== 'list';
  const personAt = (x, y) => S.people.filter((p) => inPicture(p) && p.x === x && p.y === y).pop() || null;
  const dispOf = (p) => (p.kind === 'walker' && S.disp.get(p.id)) || { px: p.x * CELL, py: p.y * CELL, anim: 0, foot: 1 };

  /* ---------------------------------------------------------------- talking */
  function talk(p) {
    const fx = [];
    const dx = p.x - me.x, dy = p.y - me.y;
    if (inPicture(p) && Math.abs(dx) + Math.abs(dy) === 1) { const want = dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'up' : 'down'; if (want !== me.d) { me.d = want; fx.push(eff('moved')); } }
    const who = p.name + (p.rec ? '   ' + recText(p.rec) + ' online' : '');
    const g = p.listing;
    ctx.dialog.close(DLG.talk);
    if (!g) { ctx.dialog.open({ id: DLG.talk, pages: [[who, WORDS.getting]], choice: null }); S.talk = null; return fx; }
    if (!g.compatible) { ctx.dialog.open({ id: DLG.talk, pages: [[who, ''], ...pagesOf(p.name + ' ' + WORDS.version)], choice: null }); S.talk = null; return fx; }
    const join = g.doing === 'looking' || g.doing === 'waiting';
    const where = join ? 'is waiting for an opponent (' + fmtText(g.fmt) + ').' : p.kind === 'walker' ? WORDS.here : WORDS.menu;
    S.talk = { id: g.id, name: p.name, join, room: join ? g.room : null };
    ctx.dialog.open({ id: DLG.talk, pages: [[who, where], ...pagesOf(join ? WORDS.joinDoes(fmtText(g.fmt)) : WORDS.askDoes)], choice: { options: [join ? 'JOIN THEIR BATTLE' : 'ASK TO BATTLE', 'CANCEL'], cursor: 0 } });
    return fx;
  }
  const guideAhead = () => { const f = ahead(me.x, me.y, me.d); return S.grid.guideAt(f.x, f.y); };
  function talkGuide(g) {
    const fx = [];
    const dx = g.x - me.x, dy = g.y - me.y;
    if (Math.abs(dx) + Math.abs(dy) === 1) { const want = dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'up' : 'down'; if (want !== me.d) { me.d = want; fx.push(eff('moved')); } }
    const w = WORDS.guide[g.topic] || WORDS.guide.battle;
    S.guide = g;
    ctx.dialog.close(DLG.guide);
    ctx.dialog.open({ id: DLG.guide, pages: w.says.flatMap((c) => pagesOf(c)), choice: { options: [w.go, WORDS.notNow], cursor: 1 } });
    return fx;
  }
  /** Where a guide's YES goes: the PC (the Team Builder), the TOWER (out of the door: the player comes back in at it), a quick battle, PLAY ONLINE. */
  function guideGo(topic) {
    if (topic === 'team') { S.keep = true; return [eff('sound', { what: 'pc' }), ...ctx.go('builder')]; }
    if (topic === 'tower') return outside();
    if (topic === 'battle') return ctx.go('quick');
    return ctx.go('online');
  }
  function use(kind) {
    if (kind === 'nurse') {
      ctx.dialog.close(DLG.nurse);
      if (!S.online) ctx.dialog.open({ id: DLG.nurse, pages: [...pagesOf(WORDS.nurseOnKept), ...pagesOf(WORDS.nurseOff)], choice: { options: [WORDS.goOnline, WORDS.stayOff], cursor: 0 } });
      else ctx.dialog.open({ id: DLG.nurse, pages: [...pagesOf(WORDS.nurse), ...pagesOf(WORDS.nurseOffKept), ...pagesOf(WORDS.nurseAsk)], choice: { options: ['PLAY ONLINE', WORDS.goOffline, 'STAY HERE'], cursor: 2 } });          // (each says what is kept: GO ONLINE / GO OFFLINE are the start choice)
      return [];
    }
    if (kind === 'pc') { S.keep = true; return [SILENT, eff('sound', { what: 'pc' }), ...ctx.go('builder')]; }
    if (kind === 'map') { openWho('room'); return []; }
    if (kind === 'sign') { ctx.dialog.close(DLG.sign); ctx.dialog.open({ id: DLG.sign, pages: sharePages(), choice: null }); return []; }
    return [];
  }
  /**
   * A: whatever is in front of me: a trainer on the cell ahead, else the thing I face (the PC, the nurse, a sign, the wall map). Only when nothing is faced: a trainer standing on my own cell
   * (people do not block people, so somebody can stand where I stand; they must not take the PC away from me by standing in front of it).
   */
  function act() {
    if (me.mv) return [SILENT];
    const f = ahead(me.x, me.y, me.d);
    const g = guideAhead();          // (a guide's cell is the guide's: a trainer reported standing on it, by a page of an older build or a forged message, does not take the guide away)
    if (g) return talkGuide(g);
    const p = personAt(f.x, f.y);
    if (p) return talk(p);
    const kind = S.grid.facing(me.x, me.y, me.d);
    if (kind) return use(kind);
    const under = personAt(me.x, me.y);
    return under ? talk(under) : [SILENT];
  }

  /* ---------------------------------------------------------------- walking */
  /** OUT OF THE DOOR: outside is the TOWER. The player comes back in on the door mat, facing into the room (the cell is kept for the way back, as for the PC). */
  function outside() {
    S.walk = null; S.keep = true; me.x = S.room.door.x; me.y = S.room.door.y; me.d = 'up'; me.mv = null;
    return [SILENT, eff('sound', { what: 'door' }), ...ctx.go('tower')];
  }
  function step(dir, fx) {
    const turned = me.d !== dir;
    me.d = dir;
    if (S.grid.isDoor(me.x, me.y) && S.room.door.d === dir) { S.walk = null; fx.push(...outside()); return; }          // off the mat, the way the mat points: OUTSIDE, to the Tower
    const n = ahead(me.x, me.y, dir);
    if (S.grid.walkable(n.x, n.y) && !S.grid.blocked(n.x, n.y)) { me.x = n.x; me.y = n.y; me.mv = { d: dir, t: 0 }; me.foot = me.foot === 1 ? 2 : 1; me.bump = 0; fx.push(eff('moved')); return; }          // (one message a step: the cell and the facing together)
    S.walk = null;
    if (turned) fx.push(eff('moved'));
    if (me.bump <= 0) { me.bump = WALK.bump; fx.push(eff('sound', { what: 'bump' })); }
  }
  function walkTo(to, after, opts) {
    const r = S.grid.findPath({ x: me.x, y: me.y }, to, opts);
    if (!r) return false;
    S.walk = { steps: r.steps.slice(), face: r.face || (after && after.face) || null, after: after || null };
    return true;
  }
  function arrive(fx) {
    const w = S.walk; S.walk = null;
    if (!w) return;
    if (w.face && w.face !== me.d) { me.d = w.face; fx.push(eff('moved')); }
    const a = w.after;
    if (!a) return;
    if (a.kind === 'person') { const p = S.people.find((q) => q.id === a.id); if (p && inPicture(p) && Math.abs(p.x - me.x) + Math.abs(p.y - me.y) <= 1) fx.push(...talk(p)); }
    else if (a.kind === 'guide') { const g = S.grid.guideAt(a.x, a.y); if (g && Math.abs(g.x - me.x) + Math.abs(g.y - me.y) === 1) fx.push(...talkGuide(g)); }
    else if (a.kind === 'thing') { if (S.grid.facing(me.x, me.y, me.d) === a.thing) fx.push(...use(a.thing)); }
    else if (a.kind === 'exit') { if (S.grid.isDoor(me.x, me.y)) step(S.room.door.d, fx); }
  }
  function approach(p) {
    const d = Math.abs(p.x - me.x) + Math.abs(p.y - me.y);
    if (!me.mv && d <= 1) return talk(p);
    walkTo({ x: p.x, y: p.y }, { kind: 'person', id: p.id }, { adjacent: true });
    return [SILENT];
  }
  const heldDir = (held) => (S.lastDir && held[S.lastDir] ? S.lastDir : DIR_KEYS.find((d) => held[d]) || null);

  /* ---------------------------------------------------------------- the menu, the pickers, the list */
  const lookIndex = () => { const i = looks().indexOf(lookFor(me.look, looks())); return i < 0 ? 0 : i; };
  const perPage = (G) => G.cols * G.rows;
  const lookPages = () => Math.max(1, Math.ceil(looks().length / perPage(CGEOM.look)));
  const cellRect = (G, i) => ({ x: G.x + (i % G.cols) * G.cw, y: G.y + G.top + Math.floor(i / G.cols) * G.ch, w: G.cw, h: G.ch });
  const LOOK_PREV = Object.freeze({ x: CGEOM.look.x + CGEOM.look.w - 76, y: CGEOM.look.y, w: 20, h: 16 }), LOOK_NEXT = Object.freeze({ x: CGEOM.look.x + CGEOM.look.w - 20, y: CGEOM.look.y, w: 20, h: 16 });
  function openMenu() { S.mode = 'menu'; S.walk = null; menu.setCursor(0); return [{ type: 'sfx', key: 'se_menu_open' }]; }
  function openWho(from) { S.mode = 'who'; S.whoFrom = from; S.whoCur = 0; S.walk = null; }
  const rank = (p) => (p.kind === 'walker' ? 0 : p.kind === 'spot' ? 1 : 2);
  const whoRows = () => S.people.slice().sort((a, b) => rank(a) - rank(b));
  const whoTop = (n) => Math.max(0, Math.min(Math.min(S.whoCur, Math.max(0, n - 1)) - 2, n - CGEOM.who.rows));
  /** Move a cursor over a grid of `n` things, `G.cols` to a row, a page at a time when it runs off one (L / R turn the page). */
  function gridMove(cur, n, G, action) {
    if (n < 1) return 0;
    const pp = perPage(G), page = Math.floor(cur / pp), at = cur % pp, row = Math.floor(at / G.cols), pages = Math.ceil(n / pp);
    if (action === 'left') return (cur + n - 1) % n;
    if (action === 'right') return (cur + 1) % n;
    if (action === 'up' || action === 'down') { const t = page * pp + (at % G.cols) + ((row + (action === 'up' ? G.rows - 1 : 1)) % G.rows) * G.cols; return t < n ? t : cur; }
    if (action === 'l') return Math.min(n - 1, ((page + pages - 1) % pages) * pp + at);
    if (action === 'r') return Math.min(n - 1, ((page + 1) % pages) * pp + at);
    return cur;
  }
  function chooseLook(i) { const L = looks(); if (!L.length) return []; const code = lookCode(L[Math.max(0, Math.min(L.length - 1, i))]); me.look = code; S.mode = 'room'; return [eff('look', { code })]; }
  function chooseEmote(e) { S.mode = 'room'; return [eff('emote', { e })]; }
  function menuAct(r) {
    if (!r) return [];
    if (r.kind === 'back') { S.mode = 'room'; return []; }
    if (r.kind !== 'choose') return [];
    const id = r.row.id;
    if (id === 'look') { S.mode = 'look'; S.lookCur = lookIndex(); return []; }
    if (id === 'emote') { S.mode = 'emote'; return []; }
    if (id === 'chat') { S.mode = 'room'; return openChat(); }
    if (id === 'team') { S.keep = true; S.mode = 'room'; return ctx.go('builder'); }
    if (id === 'who') { openWho('menu'); return []; }
    if (id === 'exit') { S.mode = 'room'; return ctx.go('main'); }
    return [];
  }

  /* ---------------------------------------------------------------- what the pointer can take */
  function roomTarget(x, y) {
    // THE OPEN LINE TAKES THE POINTER FIRST: its tabs and its text (the line runs under the corner that says what B does). While it is open NOTHING ELSE is a target: a tap anywhere else
    // only closes it (pointer()), so no menu, no walk, no guide and no trainer can open behind a line that is still taking the keyboard
    const ch = chatHit(x, y);
    if (ch) return ch;
    if (C.typing) return null;
    if (inR(CGEOM.hint, x, y)) return { kind: 'menu' };
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    // A GUIDE'S OWN CELL IS THE GUIDE'S, before the people: a trainer drawn over it (one whose head is, or one a page of an older build or a forged message put on it) does not take the guide
    // away. (The cell above a guide, where its head is drawn, stays a floor cell to walk to.)
    const gd = S.grid.guideAt(cx, cy);
    if (gd) return { kind: 'guide', x: gd.x, y: gd.y };
    const hit = S.people.filter(inPicture).map((p) => ({ p, v: dispOf(p) })).filter(({ v }) => x >= v.px && x < v.px + CELL && y >= v.py - CELL && y < v.py + CELL).sort((a, b) => b.v.py - a.v.py)[0];
    if (hit) return { kind: 'person', id: hit.p.id };
    const t = S.grid.thingAt(cx, cy);
    if (t) return { kind: 'thing', thing: t.kind, use: t.use };
    if (S.grid.isDoor(cx, cy)) return { kind: 'exit', x: cx, y: cy };
    return S.grid.walkable(cx, cy) ? { kind: 'cell', x: cx, y: cy } : null;
  }
  function pickerHit(G, n, cur, x, y) {
    const pp = perPage(G), base = Math.floor(cur / pp) * pp;
    for (let i = 0; i < pp && base + i < n; i++) if (inR(cellRect(G, i), x, y)) return { kind: 'cell', index: base + i };
    return null;
  }
  function hitOf(x, y) {
    if (!inRoom()) return null;
    if (entry.isOpen()) return entry.hit(x, y);
    if (S.mode === 'room') return roomTarget(x, y);
    if (S.mode === 'menu') return menu.hit(x, y, MENU_ROWS);
    if (S.mode === 'look') return inR(LOOK_PREV, x, y) ? { kind: 'page', dir: -1 } : inR(LOOK_NEXT, x, y) ? { kind: 'page', dir: 1 } : pickerHit(CGEOM.look, looks().length, S.lookCur, x, y);
    if (S.mode === 'emote') return pickerHit(CGEOM.emote, S.room.emotes, S.emoCur, x, y);
    if (S.mode === 'who') { const G = CGEOM.who, rows = whoRows(), top = whoTop(rows.length); const i = Math.floor((y - G.y - G.top) / G.pitch); return x >= G.x && x < G.x + G.w && i >= 0 && i < G.rows && top + i < rows.length ? { kind: 'row', index: top + i } : null; }
    return null;
  }

  return {
    id: ID, paths: PATHS, parent,
    enter() { S.phase = 'wait'; S.mode = 'room'; S.walk = null; S.talk = null; S.asking = null; me.mv = null; me.turn = 0; me.bump = 0; me.emote = null; S.people = []; S.disp.clear(); S.spotOf.clear(); return []; },
    leave() { closeAll(); C.typing = null; entry.close(); S.online = false; S.phase = 'closed'; S.mode = 'room'; S.walk = null; S.talk = null; S.asking = null; me.mv = null; me.emote = null; },
    press(_path, action, info) {
      const repeat = !!(info && info.repeat);
      if (!inRoom()) return action === 'b' && !repeat ? ctx.back() : [];
      { const fx = entry.press(action); if (fx) return fx; }
      if (C.typing) return repeat && action !== 'up' && action !== 'down' && action !== 'left' && action !== 'right' ? [SILENT] : [SILENT, ...pressChat(action)];
      if (S.mode === 'room') {
        if (VEC[action]) {
          if (repeat) return [SILENT];
          S.lastDir = action; S.walk = null;
          if (!me.mv && me.d !== action) { me.d = action; me.turn = WALK.turn; return [SILENT, eff('moved')]; }          // a direction pressed while standing TURNS at once; held on, the tick walks
          return [SILENT];
        }
        if (repeat) return [SILENT];
        if (action === 'a') return act();
        if (action === 'b' || action === 'start') return openMenu();
        if (action === 'x') { S.mode = 'emote'; S.walk = null; return [{ type: 'sfx', key: 'se_menu_open' }]; }
        if (action === 'y') { S.mode = 'look'; S.walk = null; S.lookCur = lookIndex(); return [{ type: 'sfx', key: 'se_menu_open' }]; }
        if (action === 'select') return openChat();
        if (action === 'l' || action === 'r') { const i = CHAT_TABS.findIndex((t) => t.id === C.tab); setTab(CHAT_TABS[(i + (action === 'r' ? 1 : CHAT_TABS.length - 1)) % CHAT_TABS.length].id); return [SILENT]; }
        return [SILENT];
      }
      if (S.mode === 'menu') return action === 'start' ? menuAct({ kind: 'back' }) : menuAct(menu.press(action, MENU_ROWS));
      if (S.mode === 'look') {
        if (action === 'a') return chooseLook(S.lookCur);
        if (action === 'b') { S.mode = 'menu'; return []; }
        S.lookCur = gridMove(S.lookCur, looks().length, CGEOM.look, action); return [];
      }
      if (S.mode === 'emote') {
        if (action === 'a') return chooseEmote(S.emoCur);
        if (action === 'b') { S.mode = 'menu'; return []; }
        S.emoCur = gridMove(S.emoCur, S.room.emotes, CGEOM.emote, action); return [];
      }
      if (S.mode === 'who') {
        const rows = whoRows(), n = rows.length;
        if (action === 'b') { S.mode = S.whoFrom === 'room' ? 'room' : 'menu'; return []; }
        if (action === 'a') return n ? talk(rows[Math.min(S.whoCur, n - 1)]) : [];
        if (n && (action === 'up' || action === 'down')) S.whoCur = (Math.min(S.whoCur, n - 1) + (action === 'up' ? n - 1 : 1)) % n;
        return [];
      }
      return [];
    },
    hit: (_path, x, y) => hitOf(x, y),
    pointer(_path, ev) {
      if (!ev || !inRoom()) return [];
      { const fx = entry.pointer(ev); if (fx) return fx; }
      if (S.mode === 'menu') { if (ev.kind === 'click' && !menu.hit(ev.x, ev.y, MENU_ROWS)) return menuAct({ kind: 'back' }); return menuAct(menu.pointer(ev, MENU_ROWS)); }
      if (ev.kind === 'wheel') {
        const s = ev.steps || 0;
        if (S.mode === 'look' && s) S.lookCur = gridMove(S.lookCur, looks().length, CGEOM.look, s > 0 ? 'r' : 'l');
        if (S.mode === 'who') { const n = whoRows().length; if (n) S.whoCur = Math.max(0, Math.min(n - 1, S.whoCur + (s > 0 ? 1 : -1))); }
        if (S.mode === 'room' && s) scrollChat(s > 0 ? -1 : 1);          // (in the room the wheel scrolls the chat: down is newer)
        return [];
      }
      const h = ev.x === undefined || ev.x === null ? null : hitOf(ev.x, ev.y);
      if (S.mode === 'room') {
        if (ev.kind !== 'click') return [];
        if (h && h.kind === 'tab') { setTab(h.id); return [SILENT]; }
        if (h && h.kind === 'chat-line') return openKeyboard();
        // THE OPEN LINE: a tap that is not on its tabs or its text CLOSES IT AND DOES NOTHING ELSE (a wall, the "B: MENU" corner, a guide, a trainer, the door, the nurse alike): nothing
        // opens over it, nothing opens behind it, and no walk waits for it to close
        if (C.typing) return closeChat();
        if (!h) return [];
        if (h.kind === 'menu') return openMenu();
        if (h.kind === 'guide') { const g = S.grid.guideAt(h.x, h.y); if (!g) return [SILENT]; if (!me.mv && Math.abs(g.x - me.x) + Math.abs(g.y - me.y) === 1) return talkGuide(g); walkTo({ x: g.x, y: g.y }, { kind: 'guide', x: g.x, y: g.y }, { adjacent: true }); return [SILENT]; }
        if (h.kind === 'person') { const p = S.people.find((q) => q.id === h.id); return p ? approach(p) : [SILENT]; }
        if (h.kind === 'thing') {
          if (!me.mv && me.x === h.use.x && me.y === h.use.y) { const fx = []; if (me.d !== 'up') { me.d = 'up'; fx.push(eff('moved')); } return fx.concat(use(h.thing)); }
          walkTo(h.use, { kind: 'thing', thing: h.thing, face: 'up' });
          return [SILENT];
        }
        if (h.kind === 'exit') { if (!me.mv && S.grid.isDoor(me.x, me.y)) { const fx = []; step(S.room.door.d, fx); return fx; } walkTo({ x: h.x, y: h.y }, { kind: 'exit' }); return [SILENT]; }
        walkTo({ x: h.x, y: h.y }, null);
        return [SILENT];
      }
      if (S.mode === 'look') {
        if (!h) return [];
        if (h.kind === 'page') { if (ev.kind === 'click') S.lookCur = gridMove(S.lookCur, looks().length, CGEOM.look, h.dir > 0 ? 'r' : 'l'); return []; }
        S.lookCur = h.index;
        return ev.kind === 'click' ? chooseLook(h.index) : [];
      }
      if (S.mode === 'emote') { if (!h) return []; S.emoCur = h.index; return ev.kind === 'click' ? chooseEmote(h.index) : []; }
      if (S.mode === 'who') { if (!h) return []; S.whoCur = h.index; return ev.kind === 'click' ? talk(whoRows()[h.index]) : []; }
      return [];
    },
    rects() {
      if (!inRoom()) return [];
      if (entry.isOpen()) return entry.rects();
      if (S.mode === 'menu') return menu.rects(MENU_ROWS);
      if (S.mode === 'look') { const n = looks().length, pp = perPage(CGEOM.look), base = Math.floor(S.lookCur / pp) * pp, out = []; for (let i = 0; i < pp && base + i < n; i++) out.push({ ...cellRect(CGEOM.look, i), kind: 'look', index: base + i }); return out.concat([{ ...LOOK_PREV, kind: 'page', dir: -1 }, { ...LOOK_NEXT, kind: 'page', dir: 1 }]); }
      if (S.mode === 'emote') { const out = []; for (let i = 0; i < S.room.emotes; i++) out.push({ ...cellRect(CGEOM.emote, i), kind: 'emote', index: i }); return out; }
      if (S.mode === 'who') { const G = CGEOM.who, rows = whoRows(), top = whoTop(rows.length); return rows.slice(top, top + G.rows).map((p, i) => ({ x: G.x, y: G.y + G.top + i * G.pitch, w: G.w, h: G.pitch, kind: 'row', index: top + i, id: p.id })); }
      // (the open line: its tabs and its text are all there is to tap; anywhere else only closes it, roomTarget)
      if (C.typing) return chatTabs(ctx.measure, true).map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h, kind: 'tab', id: t.id })).concat([{ ...chatInput(true), kind: 'chat-line' }]);
      const out = S.people.filter(inPicture).map((p) => { const v = dispOf(p); return { x: v.px, y: v.py - CELL, w: CELL, h: 2 * CELL, kind: 'person', id: p.id }; });
      const cell = (c, kind) => ({ x: c.x * CELL, y: c.y * CELL, w: CELL, h: CELL, kind });
      for (const t of S.room.pc) out.push(cell(t, 'pc'));
      for (const t of S.room.map) out.push(cell(t, 'map'));
      for (const t of S.room.signs) out.push(cell(t, 'sign'));
      if (S.room.nurse) out.push(cell(S.room.nurse, 'nurse'));
      for (const g of S.room.guides || []) out.push({ x: g.x * CELL, y: g.y * CELL, w: CELL, h: CELL, kind: 'guide', topic: g.topic });
      out.push(cell(S.room.door, 'exit'), { ...CGEOM.hint, kind: 'menu' });
      return out;
    },
    tick(_path, held) {
      S.tick++;
      if (!inRoom()) return [];
      const fx = [];
      if (me.emote && ++me.emote.t >= WALK.emote) me.emote = null;
      // the others glide to where they say they are, a pixel a frame (the speed they walk at); one who is far behind is simply put there
      for (const p of S.people) {
        if (p.kind !== 'walker') continue;
        const v = S.disp.get(p.id); if (!v) continue;
        const tx = p.x * CELL, ty = p.y * CELL, ex = tx - v.px, ey = ty - v.py;
        if (!ex && !ey) { v.anim = 0; continue; }
        if (Math.abs(ex) + Math.abs(ey) > WALK.snap) { v.px = tx; v.py = ty; v.anim = 0; continue; }
        if (ex) v.px += Math.sign(ex); else v.py += Math.sign(ey);
        if (v.anim % WALK.step === 0) v.foot = v.foot === 1 ? 2 : 1;
        v.anim++;
      }
      let flowing = false;
      if (me.mv && ++me.mv.t >= WALK.step) { me.mv = null; flowing = true; }
      if (me.mv) return fx;
      if (me.bump > 0) me.bump--;
      const manual = S.mode === 'room' && !C.typing && !entry.isOpen() ? heldDir(held) : null;
      if (manual) {
        S.walk = null;
        if (me.d !== manual && !flowing) { me.d = manual; me.turn = WALK.turn; fx.push(eff('moved')); return fx; }          // standing: turn first. At the end of a step the new direction is walked at once
        if (me.turn > 0) { me.turn--; return fx; }
        step(manual, fx);
        return fx;
      }
      me.turn = 0;
      if (S.walk && !C.typing) { if (S.walk.steps.length) step(S.walk.steps.shift(), fx); else arrive(fx); }
      return fx;
    },
    onData() { if (S.booted) return []; S.booted = true; return [eff('boot')]; },
    onDialog(id, value) {
      if (id === DLG.talk) {
        const t = S.talk; S.talk = null;
        if (value !== 0 || !t) return [];
        if (t.join) return [eff('join', { id: t.id, room: t.room })];
        S.asking = { id: t.id, name: t.name };
        ctx.dialog.close(DLG.asking);
        // (the A that chose ASK TO BATTLE is not the A that cancels: the question listens after the arm delay)
        ctx.dialog.open({ id: DLG.asking, pages: [['Asked ' + t.name + ' to battle.', 'Waiting for an answer...']], choice: { options: ['CANCEL'], cursor: 0 }, armTicks: DIALOG_ARM_TICKS });
        return [eff('ask', { id: t.id, name: t.name })];
      }
      if (id === DLG.asking) { if (!S.asking) return []; S.asking = null; note(WORDS.cancelled); return [eff('cancel-ask')]; }
      if (id === DLG.nurse) { if (S.online && value === 1) return [eff('go-offline')]; if (value !== 0) return []; return S.online ? ctx.go('online') : [eff('go-online')]; }          // (GO OFFLINE: the ctl takes the room down and remembers it)
      if (id === DLG.guide) { const g = S.guide; S.guide = null; return value === 0 && g ? guideGo(g.topic) : []; }
      // the Center's own question: the answer is the ctl's (YES switches Open to battles on and walks in ONLINE; anything else walks in OFFLINE: this is the tutorial area)
      if (id === DLG.enter) { S.entering = false; S.enterHeld = false; return []; }
      return [];
    },
    wantsText: () => inRoom() && (entry.isOpen() || !!C.typing),
    type(_path, input) { if (entry.isOpen()) return entry.type(input) || []; return C.typing ? typeChat(input) : []; },
    view(path, base) {
      const c = { phase: S.phase, mode: S.mode, ready: !!S.room, people: [], hint: !S.room ? WORDS.noRoom : S.phase !== 'in' ? WORDS.starting : !S.online ? WORDS.away : S.net === 'connecting' ? WORDS.connecting : S.net === 'down' ? WORDS.offline : WORDS.hint, menu: null, look: null, emote: null, who: null, chat: null };
      if (inRoom()) {
        const list = S.people.filter(inPicture).map((p) => { const v = dispOf(p); return { id: p.id, kind: p.kind, gfx: p.gfx, ap: p.ap || null, px: v.px, py: v.py, d: p.d, step: v.anim ? stepOf((v.anim - 1) % WALK.step, v.foot) : 0, name: p.name, emote: p.emote === null ? null : { e: p.emote, f: p.kind === 'walker' ? (S.tick >> 4) & 1 : 0 } }; });
        const v = VEC[me.mv ? me.mv.d : me.d], back = me.mv ? WALK.step - me.mv.t : 0;
        list.push({ id: 'me', kind: 'me', gfx: lookFor(me.look, looks()), ap: me.ap, px: me.x * CELL - v[0] * back, py: me.y * CELL - v[1] * back, d: me.d, step: me.mv ? stepOf(me.mv.t, me.foot) : me.bump > WALK.bump - WALK.step / 2 ? me.foot : 0, name: me.name, emote: me.emote ? { e: me.emote.e, f: (S.tick >> 4) & 1 } : null });
        // top to bottom (the lower a trainer stands, the later they are drawn); on one row I am drawn last, so I am never hidden behind somebody on my own cell
        list.sort((a, b) => a.py - b.py || (a.kind === 'me' ? 1 : b.kind === 'me' ? -1 : 0) || a.px - b.px);
        c.people = list;
        if (S.mode === 'menu') c.menu = menu.view(MENU_ROWS);
        if (S.mode === 'look') { const L = looks(), pp = perPage(CGEOM.look), page = Math.floor(S.lookCur / pp); c.look = { page, pages: lookPages(), cursor: S.lookCur - page * pp, items: L.slice(page * pp, page * pp + pp), step: [1, 0, 2, 0][(S.tick >> 3) & 3] }; }
        if (S.mode === 'emote') c.emote = { cursor: S.emoCur, count: S.room.emotes, f: (S.tick >> 4) & 1 };
        if (S.mode === 'room') c.chat = chatView();
        if (S.mode === 'who') { const rows = whoRows(), n = rows.length, top = whoTop(n), cur = n ? Math.min(S.whoCur, n - 1) : 0; c.who = { total: n, top, cursor: cur - top, rows: rows.slice(top, top + CGEOM.who.rows).map((p) => ({ name: p.name, rec: recText(p.rec), doing: DOING[p.doing] || '' })), up: top > 0, down: top + CGEOM.who.rows < n }; }
      }
      return { ...base, screen: path, app: ID, mascot: null, center: c, entry: entry.view() };
    },
    // (no position and no step in the words: the page reads them out whenever they CHANGE)
    speak(v) {
      const c = v && v.center; if (!c) return 'Trainer Center.';
      if (c.phase !== 'in' || !c.ready) return 'Trainer Center. Getting ready. B goes back.';
      if (c.look) return 'Your look. Trainer ' + (c.look.page * perPage(CGEOM.look) + c.look.cursor + 1) + ' of ' + looks().length + '. A chooses, B goes back, L and R turn the page.';
      if (c.emote) return 'Emote ' + (c.emote.cursor + 1) + ' of ' + c.emote.count + '. A shows it, B goes back.';
      if (c.menu) return 'Trainer Center menu: ' + c.menu.rows.map((r, i) => (i === c.menu.cursor ? 'selected ' : '') + r.label).join(', ') + '. B closes it.';
      if (c.who) return "Who's here: " + (c.who.total ? c.who.rows.map((r, i) => (i === c.who.cursor ? 'selected ' : '') + r.name + (r.rec ? ' ' + r.rec : '') + ', ' + r.doing.toLowerCase()).join('; ') + '. A battles, B goes back.' : WORDS.whoNone + ' B goes back.');
      const others = S.people.map((p) => p.name);
      const g = guideAhead();          // (what A does, in its order: a guide's cell is the guide's)
      const f = ahead(me.x, me.y, me.d), p = g ? null : personAt(f.x, f.y), kind = p || g ? null : S.grid.facing(me.x, me.y, me.d);
      const last = C.lines.length ? C.lines[C.lines.length - 1] : null;
      const said = last ? ' Chat: ' + (last.name ? last.name + (last.c === 'online' ? ' to everyone online' : '') + ' says ' : '') + last.text + '.' : '';
      if (c.chat && c.chat.typing) return 'Chat, ' + c.chat.typing.chan + ' channel. Type a line, Enter says it, Escape closes.' + said;
      const front = p ? ' In front of you: ' + p.name + '.' : g ? ' In front of you: a guide.' : kind ? ' In front of you: ' + ({ nurse: 'the nurse', pc: 'the PC, which opens the Team Builder', map: "the wall map, which lists who's here", sign: 'a sign' })[kind] + '.' : '';
      return 'Trainer Center. ' + (others.length ? others.length + (others.length === 1 ? ' other trainer is here: ' : ' other trainers are here: ') + others.join(', ') + '.' : WORDS.whoNone) + front + ' The arrows walk, A talks, B opens the menu, Enter chats.' + (S.online ? '' : ' You are offline.') + said;
    },
    title: () => 'Pokemon Arena - Trainer Center',
    state: () => ({ phase: S.phase, mode: S.mode, x: me.x, y: me.y, d: me.d, moving: !!me.mv, walking: S.walk ? S.walk.steps.length + 1 : 0, look: me.look, emote: me.emote ? me.emote.e : null, people: S.people.length, cursor: S.mode === 'menu' ? menu.cursor() : S.mode === 'look' ? S.lookCur : S.mode === 'emote' ? S.emoCur : S.mode === 'who' ? S.whoCur : null, asking: S.asking ? S.asking.id : null, entering: S.entering, net: S.net, online: S.online, chat: { tab: C.tab, lines: C.lines.length, typing: C.typing ? C.typing.text : null, chan: C.typing ? C.typing.chan : null, keyboard: entry.isOpen(), scroll: C.scroll } }),

    /* ================================================================ FOR THE CTL (center_ctl.js) and the tests ================================================================ */
    /** The ROM's room (center_room.js roomFromWorld). Until it is handed in there is nothing to walk on. */
    setRoom(room) { S.room = room || null; S.grid = room ? createGrid(room) : null; me.placed = false; },
    room: () => S.room,
    /** Who I am: { name, rec, look } (each optional; look: a look code). */
    setMe(o) { if (!o) return; if (typeof o.name === 'string' && o.name) me.name = o.name.slice(0, 12); if ('rec' in o) me.rec = recOf(o.rec); if ('look' in o && (o.look === null || lookId(o.look) !== null)) me.look = o.look; if ('ap' in o) me.ap = typeof o.ap === 'string' ? o.ap : null; },
    /** What the signs and the Center's own question say, from the ctl: a list of thoughts, a page each (or one string). Nothing: the words above. */
    setShares(text) { const list = Array.isArray(text) ? text.filter((c) => typeof c === 'string' && c) : typeof text === 'string' && text ? [text] : []; S.why = list.length ? list : null; },
    /**
     * WALK IN (the player is open to battles and has been told what that publishes): n picks the spawn cell (any unsigned integer: the ctl's random number). A player who left through the PC
     * or TEAM comes back to where they stood. -> false when there is no room or the screen is not open.
     */
    walkIn(n) {
      if (!S.grid || S.phase === 'closed') return false;
      const sp = S.room.spawns;
      if (!(S.keep && me.placed && S.grid.walkable(me.x, me.y))) { const s = sp.length ? sp[(Number.isFinite(n) ? Math.abs(Math.floor(n)) : 0) % sp.length] : { x: S.room.door.x, y: S.room.door.y, d: 'up' }; me.x = s.x; me.y = s.y; me.d = s.d; }
      S.keep = false; me.placed = true; me.mv = null; me.turn = 0; me.bump = 0; S.walk = null; S.phase = 'in'; S.mode = 'room';
      return true;
    },
    /** Am I walking in the room? */
    isIn: () => inRoom(),
    /** Walked in ONLINE (true) or OFFLINE (false: nobody sees the player, the chat is closed). */
    setOnline(on) { S.online = !!on; },
    isOnline: () => S.online,
    /** A chat line heard or said (chat_net.js onLine): { c: 'room' | 'online', name, text, mine }. */
    chatLine(line) { if (line && (line.c === 'room' || line.c === 'online') && typeof line.text === 'string') addLine(line); },
    /** One of the Center's own lines in the chat: kind 'sys' (green) or 'err' (red, a refusal). */
    chatSay(text, kind) { if (typeof text === 'string' && text) sys(text, kind); },
    /** A real keyboard's ENTER or / in the room (the ctl hears the key): open the line, with '/' already typed for /. -> effects, or null when the room cannot take it now. */
    openChat(text) { if (!inRoom() || S.mode !== 'room' || C.typing || entry.isOpen() || ctx.dialog.current()) return null; return openChat(text); },
    chatOpen: () => !!C.typing || entry.isOpen(),
    /** The welcome of the tutorial area (the ctl asks once per browser). */
    tour() { if (inRoom()) note(WORDS.tour); },
    /** What the room is told about me: { name, rec, look, x, y, d }. */
    me: () => ({ name: me.name, rec: me.rec, look: me.look, ap: me.ap, x: me.x, y: me.y, d: me.d }),
    /** The people: walkers = center_net.js list(), players = hub_presence.js players() (names already safe text). */
    setRoster(o) {
      const r = o || {};
      S.people = compose(Array.isArray(r.walkers) ? r.walkers : [], Array.isArray(r.players) ? r.players : []);
      const seen = new Set();
      for (const p of S.people) { if (p.kind !== 'walker') continue; seen.add(p.id); if (!S.disp.has(p.id)) S.disp.set(p.id, { px: p.x * CELL, py: p.y * CELL, anim: 0, foot: 1 }); }
      for (const id of [...S.disp.keys()]) if (!seen.has(id)) S.disp.delete(id);
    },
    people: () => S.people.map((p) => ({ id: p.id, kind: p.kind, name: p.name, rec: p.rec, gfx: p.gfx, x: p.x, y: p.y, d: p.d, doing: p.doing, emote: p.emote, room: p.listing ? p.listing.room : null })),
    /** The room's connection: 'off' | 'connecting' | 'up' | 'down'. */
    setNet(s) { S.net = ['off', 'connecting', 'up', 'down'].includes(s) ? s : 'off'; },
    /** My own emote went out: show it over my head. */
    myEmote(e) { if (Number.isInteger(e) && S.room && e >= 0 && e < S.room.emotes) me.emote = { e, t: 0 }; },
    /** The player I asked said yes: the battle is opening. */
    askAccepted() { const a = S.asking; S.asking = null; ctx.dialog.close(DLG.asking); note((a ? a.name : WORDS.someone) + ' accepted! Opening the battle...', true); },
    /** The challenge ended without a battle: why = 'declined' | 'busy' | 'timeout' | 'unsupported' | 'gone' | 'off' | 'storage'. */
    askFailed(why) { const a = S.asking; S.asking = null; ctx.dialog.close(DLG.asking); note((ANSWER_WORDS[why] || ANSWER_WORDS.timeout)(a ? a.name : WORDS.someone)); },
    /**
     * THE CTL WITHDREW MY CHALLENGE because somebody asked ME meanwhile (one question at a time: the one I am asked is the one on the screen). The waiting line goes without "Challenge
     * cancelled."; say: true leaves a line behind the question, for when it has been answered ("Your challenge to <NAME> was withdrawn."). -> the name of the player I was asking, or null.
     */
    askWithdrawn(say) { const a = S.asking; if (!a) return null; S.asking = null; ctx.dialog.close(DLG.asking); if (say) note(WORDS.withdrawn(a.name)); return a.name; },
    /**
     * THE CENTER'S OWN QUESTION, asked before anything is switched on or published (the ctl decides when: a player who has not yet said YES to what the Center lists). The answer is the
     * dialog's: YES (0) goes to the ctl, anything else leaves the Center. -> false when it could not be asked (the screen is not waiting to be walked into, or the dialog layer is full).
     */
    askIn() { if (S.phase === 'closed') return false; ctx.dialog.close(DLG.enter); S.enterHeld = false; S.entering = !!openEnter(); return S.entering; },
    /**
     * SOMEBODY ASKS ME TO BATTLE: the service's question is in the dialog layer, which shows one dialog at a time, first in first shown. Everything of the Center's own that stands in front of
     * it goes: a notice, a sign, the nurse, the question about a trainer (they are over: the player can open them again), and the Center's own question (put away: resume() asks it again).
     * The line that waits for an answer to MY challenge is the ctl's to settle (askWithdrawn).
     */
    makeWay() {
      for (const id of [DLG.note, DLG.sign, DLG.nurse, DLG.talk]) ctx.dialog.close(id);
      S.talk = null;
      if (S.entering && !S.enterHeld) { ctx.dialog.close(DLG.enter); S.enterHeld = true; }
    },
    /**
     * That question is gone (answered NO, withdrawn, timed out): the Center's own question, if it was put away for it, is asked again from its first page.
     * -> false only when it had to be asked again and could not be (the dialog layer is full): the ctl then takes that for a NO.
     */
    resume() { if (!S.enterHeld) return true; S.enterHeld = false; if (S.entering && S.phase !== 'closed') S.entering = !!openEnter(); return S.entering || S.phase === 'closed'; },
    /** Does the next walk-in keep the cell the player stood on (they left through the PC or TEAM)? forgetPlace(): no more (they went somewhere the Center is not on the way back from). */
    keepsPlace: () => S.keep,
    forgetPlace() { S.keep = false; },
    /** A plain line over the room. */
    say(text) { note(text); },
    /** OUT, with a line saying why ('off': Open to battles went off elsewhere; 'noStart': it could not start). -> the effects that leave the screen. */
    kick(why) { if (S.phase === 'closed') return []; ctx.notify(pagesOf(WORDS[why] || WORDS.off).flat()); return ctx.back(); },
    /** Out without a word (the player said NO to the disclosure). */
    out() { return S.phase === 'closed' ? [] : ctx.back(); },
  };
}

export const APP = Object.freeze({ id: ID, paths: PATHS, parent, create: createCenterHub });
