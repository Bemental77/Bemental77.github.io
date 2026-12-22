// pokemonTactics/js/romlines.js -- ROM LINES THE BATTLE TEXT TABLE (pokemonarena/js/battle_text.js) DOES NOT CARRY: the level-up lines, the learned /
// forgot lines, the catch line, the white-out line, and the rival's name. Each is read from the visitor's ROM at runtime and composed like a ROM
// message (its 0xFD placeholders filled in).
//
//   const L = romLines(rom);         // rom: the SoulGold v1.1.1 bytes
//   L.grew(name, level)              "<name> grew to Lv. <level>!"            (battle message table, 0x44382e)
//   L.learned(name, move)            "<name> learned <move>!"                 (battle message table, 0x443819)
//   L.forgot(name, move)             "<name> forgot <move>..."                (battle message table, 0x443761)
//   L.caught(name)                   "Gotcha! <name> was caught!"             (battle message table, 0x441d14)
//   L.whiteout(player)               "<player> is out of usable Pokemon! / <player> whited out!"   (field text, 0x31b26e)
//   [t5] THE LEARN PROMPT (a fifth level-up move: RULES.md "Moves"), the battle message table's own lines:
//   L.wantLearn(name, move)          "<name> wants to learn the move <move>."  (0x4437d3)
//   L.fourMoves(name)                "However, <name> already knows four moves."  (0x4437ab)
//   L.replaceAsk(move)               "Should another move be forgotten and replaced with <move>?"  (0x443773)
//   L.notLearn(name, move)           "<name> did not learn <move>."           (0x443717)
//   L.whichForget()                  "Which move should be forgotten?"         (0x3bf4dc)
//   [tm] A TM / HM FROM THE BAG, the party menu's own lines:
//   L.bootTm() / L.bootHm()          "Booted up a TM." / "Booted up an HM."    (0x75f3b1 / 0x75f3a0)
//   L.tmContains(move)               "It contained <move>. / Teach <move> to a Pokemon?"   (0x75f3c4)
//   L.notCompat(name, move)          "<name> and <move> are not compatible. / <move> can't be learned."   (0xf43d70)
//   L.knowsMove(name, move)          "<name> already knows <move>."           (0xf43c3b)
//   [bag] THE BAG'S MENUS: L.bag(key, ...args), key one of BAG_KEYS -- the item menu's words (Use 0xf4497c, Give 0xf44960, Toss 0xf44974, Register
//   0xf44968, Deselect 0x75ed88, Cancel 0xf44950), "<item> is selected." (0xf44884), "Toss out how many <item>?" (0xf4480c), "Throw away this <item>?"
//   (0xf43968), "Threw away <n> <item>." (0xf447f8), "Move to where?" (0xf438f0), the hack's sort menu "Sort items how?" (0x75e2e0), "There's nothing to
//   sort!" (0x75e2f0) and its words Name / Type / Amount / Index (0x75ed6c / 0x75ed64 / 0x75ed5c / 0x75ed54)
//   [party] THE PARTY MENU: L.party(key, ...args), key one of PARTY_KEYS -- "Do what with this PKMN?" (0xf43890), Summary / Switch / Item
//   (0x73c2c0 / 0x73c2b8 / 0x73c2b0), Take (0x73c2a0), "Do what with an item?" (0xf437ec), "<pk> was given the <item> to hold." (0xf43f44),
//   "Received the <item> from <pk>." (0xf43ec0), "<pk> isn't holding anything." (0xf43edc)
//   L.rival                          the rival's name as the ROM's own dialogue spells it ("<name>: ..." at 0x378451), or null
//   L.report()                       { key: 'pinned' | 'found' | 'missing' }
//
// HOW A LINE IS FOUND. Each line has a PINNED offset (found by searching the ROM for the line's words, tools probe notes in RULES.md "ROM lines") and a
// search key: the words the decoded string must contain. At the pinned offset the string is decoded and checked against the key; if it does not match
// (another build of the ROM) the whole ROM is searched for the key's first words and the string around them is used; if THAT fails the line is
// 'missing' and the caller's own fallback is used (the function returns null). NOTHING ROM-DERIVED IS WRITTEN HERE: offsets and search words only.
//
// Pure ES module (browser + Node): no DOM, no clock, no storage.

import { decodeText, encodeText } from '../../pokemonarena/js/charset.js';

/** key -> { at: pinned file offset, has: words the decoded string must contain, roles: placeholder id -> argument index } */
export const LINES = Object.freeze({
  grew: Object.freeze({ at: 0x44382e, has: 'grew to Lv.', roles: Object.freeze({ 0: 0, 1: 1 }) }),
  learned: Object.freeze({ at: 0x443819, has: 'learned', roles: Object.freeze({ 0: 0, 1: 1 }) }),
  forgot: Object.freeze({ at: 0x443761, has: 'forgot', roles: Object.freeze({ 0: 0, 1: 1 }) }),
  caught: Object.freeze({ at: 0x441d14, has: 'was caught!', roles: Object.freeze({ 0x39: 0 }) }),
  whiteout: Object.freeze({ at: 0x31b26e, has: 'whited out!', roles: Object.freeze({ 1: 0 }) }),
  // [t5] the learn prompt
  wantLearn: Object.freeze({ at: 0x4437d3, has: 'wants to learn the move', roles: Object.freeze({ 0: 0, 1: 1 }) }),
  fourMoves: Object.freeze({ at: 0x4437ab, has: 'already knows four moves', roles: Object.freeze({ 0: 0 }) }),
  replaceAsk: Object.freeze({ at: 0x443773, has: 'Should another move be forgotten', roles: Object.freeze({ 1: 0 }) }),
  notLearn: Object.freeze({ at: 0x443717, has: 'did not learn', roles: Object.freeze({ 0: 0, 1: 1 }) }),
  whichForget: Object.freeze({ at: 0x3bf4dc, has: 'Which move should be forgotten?', roles: Object.freeze({}) }),
  // [tm] TEACHING A TM / HM FROM THE BAG (RULES.md "TMs and HMs"): the party menu's own lines (pokeemerald strings.c's, in the hack's text)
  bootTm: Object.freeze({ at: 0x75f3b1, has: 'Booted up a TM.', roles: Object.freeze({}) }),
  bootHm: Object.freeze({ at: 0x75f3a0, has: 'Booted up an HM.', roles: Object.freeze({}) }),
  tmContains: Object.freeze({ at: 0x75f3c4, has: 'It contained', roles: Object.freeze({ 2: 0 }) }),
  notCompat: Object.freeze({ at: 0xf43d70, has: 'are not compatible', roles: Object.freeze({ 2: 0, 3: 1 }) }),
  knowsMove: Object.freeze({ at: 0xf43c3b, has: ' already knows\n', roles: Object.freeze({ 2: 0, 3: 1 }) }),
  // [bag] THE BAG'S OWN MENUS (RULES.md "The BAG"): the item menu's words and lines, TOSS, MOVE, and the hack's SORT (its bag sort menu)
  menuUse: Object.freeze({ at: 0xf4497c, has: 'Use', roles: Object.freeze({}) }),
  menuGive: Object.freeze({ at: 0xf44960, has: 'Give', roles: Object.freeze({}) }),
  menuToss: Object.freeze({ at: 0xf44974, has: 'Toss', roles: Object.freeze({}) }),
  menuRegister: Object.freeze({ at: 0xf44968, has: 'Register', roles: Object.freeze({}) }),
  menuDeselect: Object.freeze({ at: 0x75ed88, has: 'Deselect', roles: Object.freeze({}) }),
  menuCancel: Object.freeze({ at: 0xf44950, has: 'Cancel', roles: Object.freeze({}) }),
  isSelected: Object.freeze({ at: 0xf44884, has: 'is selected.', roles: Object.freeze({ 2: 0 }) }),
  tossHowMany: Object.freeze({ at: 0xf4480c, has: 'Toss out how many', roles: Object.freeze({ 2: 0 }) }),
  throwAway: Object.freeze({ at: 0xf43968, has: 'Throw away this', roles: Object.freeze({ 2: 0 }) }),
  threwAway: Object.freeze({ at: 0xf447f8, has: 'Threw away', roles: Object.freeze({ 2: 0, 3: 1 }) }),
  moveWhere: Object.freeze({ at: 0xf438f0, has: 'Move to where?', roles: Object.freeze({}) }),
  sortHow: Object.freeze({ at: 0x75e2e0, has: 'Sort items how?', roles: Object.freeze({}) }),
  sortNone: Object.freeze({ at: 0x75e2f0, has: "There's nothing to sort!", roles: Object.freeze({}) }),
  sortName: Object.freeze({ at: 0x75ed6c, has: 'Name', roles: Object.freeze({}) }),
  sortType: Object.freeze({ at: 0x75ed64, has: 'Type', roles: Object.freeze({}) }),
  sortAmount: Object.freeze({ at: 0x75ed5c, has: 'Amount', roles: Object.freeze({}) }),
  sortIndex: Object.freeze({ at: 0x75ed54, has: 'Index', roles: Object.freeze({}) }),
  // [party] THE PARTY MENU (RULES.md "The party menu"): the Emerald engine's party actions (Summary / Switch / Item, then Give / Take), its lines
  partyDo: Object.freeze({ at: 0xf43890, has: 'Do what with this ', roles: Object.freeze({}) }),
  partySummary: Object.freeze({ at: 0x73c2c0, has: 'Summary', roles: Object.freeze({}) }),
  partySwitch: Object.freeze({ at: 0x73c2b8, has: 'Switch', roles: Object.freeze({}) }),
  partyItem: Object.freeze({ at: 0x73c2b0, has: 'Item', roles: Object.freeze({}) }),
  partyTake: Object.freeze({ at: 0x73c2a0, has: 'Take', roles: Object.freeze({}) }),
  partyMove: Object.freeze({ at: 0x73c298, has: 'Move', roles: Object.freeze({}) }),          // [party-more] the item menu's Move
  partyDex: Object.freeze({ at: 0x73c2a8, has: 'Pok', roles: Object.freeze({}) }),             // [party-more] the member menu's Pokedex
  swapAnd: Object.freeze({ at: 0xf45338, has: "'s ", roles: Object.freeze({ 2: 0, 3: 1 }) }),   // [party-more] "<pk>'s <item> and" ..
  swapped: Object.freeze({ at: 0xf451c8, has: ' were swapped!', roles: Object.freeze({ 2: 0, 3: 1 }) }),   // .. "<pk>'s <item> were swapped!"
  itemDo: Object.freeze({ at: 0xf437ec, has: 'Do what with an item?', roles: Object.freeze({}) }),
  givenHold: Object.freeze({ at: 0xf43f44, has: ' was given the\n', roles: Object.freeze({ 2: 0, 3: 1 }) }),
  takeItem: Object.freeze({ at: 0xf43ec0, has: 'Received the ', roles: Object.freeze({ 2: 0, 3: 1 }) }),
  notHolding: Object.freeze({ at: 0xf43edc, has: " isn't holding\n", roles: Object.freeze({ 2: 0 }) }),
  // [field] the party menu's field moves: the Emerald engine's lines for a field move that cannot be used, and SOFT-BOILED / MILK DRINK's
  cantUseHere: Object.freeze({ at: 0xf43830, has: "Can't use that here.", roles: Object.freeze({}) }),
  alreadySurfing: Object.freeze({ at: 0xf43848, has: "You're already surfing.", roles: Object.freeze({}) }),
  cantSurfHere: Object.freeze({ at: 0xf43860, has: "You can't surf here.", roles: Object.freeze({}) }),
  nothingToCut: Object.freeze({ at: 0xf43878, has: "There's nothing to cut.", roles: Object.freeze({}) }),
  notEnoughHp: Object.freeze({ at: 0xf437b0, has: 'Not enough HP', roles: Object.freeze({}) }),
  useOnWhich: Object.freeze({ at: 0xf438c0, has: 'Use on which ', roles: Object.freeze({}) }),
  hpRestoredBy: Object.freeze({ at: 0xf43c14, has: "'s HP was restored\nby ", roles: Object.freeze({ 2: 0, 3: 1 }) }),
  nothingHere: Object.freeze({ at: 0x337769, has: "Looks like there's nothing here", roles: Object.freeze({}) }),
  // [party-rom] the party screen's own prompt (the party menu's message table 0x73C2D0, its first line)
  chooseMon: Object.freeze({ at: 0xf43900, has: 'Choose a ', roles: Object.freeze({}) }),
  // [optguide] THE OPTIONS GUIDE: the hack's options menu's help box (SELECT) -- its heading, and each setting's own description
  optGuide: Object.freeze({ at: 0x78b40f, has: 'Options guide', roles: Object.freeze({}) }),
  optClose: Object.freeze({ at: 0x78b3ce, has: 'Saves the current settings and', roles: Object.freeze({}) }),
  optTextSpeed: Object.freeze({ at: 0x78bd74, has: 'Controls how quickly dialogue', roles: Object.freeze({}) }),
  optBattleScene: Object.freeze({ at: 0x78bd15, has: 'Controls move animations in', roles: Object.freeze({}) }),
  optSound: Object.freeze({ at: 0x78bc44, has: 'Mono mixes audio', roles: Object.freeze({}) }),
  optButton: Object.freeze({ at: 0x78bbca, has: 'Normal uses standard controls.', roles: Object.freeze({}) }),
  optFrame: Object.freeze({ at: 0x78bb6c, has: 'Changes dialogue and text-window', roles: Object.freeze({}) }),
  optAutorun: Object.freeze({ at: 0x78ba43, has: 'runs automatically once', roles: Object.freeze({}) }),
  optSurfMusic: Object.freeze({ at: 0x78b5f6, has: 'plays the Surf theme', roles: Object.freeze({}) }),
  optBattleIntro: Object.freeze({ at: 0x78b7be, has: 'plays the sliding entrance', roles: Object.freeze({}) }),
  optLevelCaps: Object.freeze({ at: 0x78bb00, has: 'gives full EXP at all', roles: Object.freeze({}) }),          // [battleopts]
  optTrainerScale: Object.freeze({ at: 0x78b904, has: 'scales trainer levels', roles: Object.freeze({}) }),
  optWildScale: Object.freeze({ at: 0x78b884, has: 'scales wild Pok', roles: Object.freeze({}) }),
  optPartyMenu: Object.freeze({ at: 0x78b570, has: 'Custom uses the redesigned screen.', roles: Object.freeze({}) }),   // [party-custom]
  optUiAnim: Object.freeze({ at: 0x78b760, has: 'On animates dialogue boxes and', roles: Object.freeze({}) }),   // [uianim]
  optFollow: Object.freeze({ at: 0x78baa0, has: 'Shows your first usable Pok', roles: Object.freeze({}) }),   // [follow]
});
/** [optguide] the options guide's lines, by L.opt(key) */
export const OPT_KEYS = Object.freeze(['optGuide', 'optClose', 'optTextSpeed', 'optBattleScene', 'optSound', 'optButton', 'optFrame', 'optAutorun', 'optSurfMusic', 'optBattleIntro', 'optLevelCaps', 'optTrainerScale', 'optWildScale', 'optPartyMenu', 'optUiAnim', 'optFollow']);
/** [party] the party menu's words and lines, composed by L.party(key, ...args): givenHold(pk, item), takeItem(pk, item), notHolding(pk); Give / Cancel
 *  and "Move to where?" are the BAG's (the same ROM strings) */
export const PARTY_KEYS = Object.freeze(['partyDo', 'partySummary', 'partySwitch', 'partyItem', 'partyTake', 'itemDo', 'givenHold', 'takeItem', 'notHolding', 'menuGive', 'menuCancel', 'moveWhere',
  'cantUseHere', 'alreadySurfing', 'cantSurfHere', 'nothingToCut', 'notEnoughHp', 'useOnWhich', 'hpRestoredBy', 'nothingHere' /* [field] */, 'chooseMon' /* [party-rom] */, 'partyMove', 'partyDex', 'swapAnd', 'swapped' /* [party-more] */]);
/** [bag] the BAG's lines, composed by L.bag(key, ...args): isSelected(item), tossHowMany(item), throwAway(item), threwAway(item, n), the menu words */
export const BAG_KEYS = Object.freeze(['menuUse', 'menuGive', 'menuToss', 'menuRegister', 'menuDeselect', 'menuCancel', 'isSelected', 'tossHowMany', 'throwAway', 'threwAway', 'moveWhere', 'sortHow', 'sortNone', 'sortName', 'sortType', 'sortAmount', 'sortIndex']);
/** The rival speaks in the ROM's own scripts as "<name>: ..." (the SoulGold hack's rival dialogue); pinned at RIVAL_AT, checked to be letters + ':'. */
export const RIVAL_AT = 0x378451;

const SEARCH_MAX = 1 << 25;
/** The raw string at `o` (up to its 0xFF, at most 400 bytes) -> parts: { text } runs and { ph: id } placeholders; '\\p' = a new page, '\n' = a new line. */
function parse(rom, o) {
  const parts = []; let run = [];
  const flush = () => { if (run.length) { parts.push({ text: decodeText(Uint8Array.from(run)) }); run = []; } };
  for (let i = o, n = 0; i < rom.length && n < 400; i++, n++) {
    const b = rom[i];
    if (b === 0xff) break;
    if (b === 0xfd) { flush(); parts.push({ ph: rom[i + 1] }); i++; continue; }
    if (b === 0xfb) { flush(); parts.push({ text: '\\p' }); continue; }
    if (b === 0xfe || b === 0xfa) { flush(); parts.push({ text: '\n' }); continue; }
    if (b === 0xfc) {           // an extended control code: its argument bytes are skipped (0x0b PLAY_BGM / 0x10: 2, 0x08 PAUSE / 0x0c ESCAPE / ..: 1, the rest: 0)
      flush(); const c = rom[i + 1]; i += 1 + (c === 0x0b || c === 0x10 ? 2 : c === 0x01 || c === 0x02 || c === 0x03 || c === 0x08 || c === 0x0c || c === 0x0d || c === 0x0e ? 1 : 0); continue;
    }
    if (b === 0x00 && !run.length && !parts.length) continue;              // leading padding before the string
    run.push(b);
  }
  flush();
  return parts;
}
const plain = (parts) => parts.map((p) => (p.text !== undefined ? p.text : '{}')).join('');
/** The start of the 0xFF-terminated string that holds byte `h` (back to the previous 0xFF, at most 200 bytes). */
function startOf(rom, h) { let s = h; while (s > 0 && rom[s - 1] !== 0xff && h - s < 200) s--; return s; }

/** [party] the ROM's PKMN ligature ({PK}{MN}: two mini glyphs the game font does not have) written out, as game.js does for trainer classes. */
const pkmn = (s) => (typeof s === 'string' ? s.split('{PK}{MN}').join('Pok\u00e9mon') : s);

export function romLines(rom) {
  const report = {}, found = {};
  for (const [key, L] of Object.entries(LINES)) {
    let parts = null;
    try { const p = parse(rom, L.at); if (plain(p).includes(L.has)) { parts = p; report[key] = 'pinned'; } } catch (_e) { parts = null; }
    if (!parts) {
      try {
        const needle = encodeText(L.has).slice(0, -1);
        outer: for (let i = 0; i < Math.min(rom.length, SEARCH_MAX) - needle.length; i++) {
          for (let k = 0; k < needle.length; k++) if (rom[i + k] !== needle[k]) continue outer;
          const p = parse(rom, startOf(rom, i));
          if (plain(p).includes(L.has)) { parts = p; report[key] = 'found'; break; }
        }
      } catch (_e) { parts = null; }
    }
    if (!parts) report[key] = 'missing';
    found[key] = parts;
  }
  const compose = (key, args) => {
    const parts = found[key], L = LINES[key];
    if (!parts) return null;
    let s = parts.map((p) => (p.text !== undefined ? p.text : L.roles[p.ph] !== undefined ? String(args[L.roles[p.ph]]) : '')).join('');
    s = s.replace(/[ ]+\n/g, '\n').replace(/^\s+/, '').replace(/(\\p|\s)+$/, '');
    return s;
  };
  let rival = null;
  try {
    const p = parse(rom, RIVAL_AT), t = plain(p), m = /^([A-Za-z][A-Za-z .'-]{1,11}): /.exec(t);
    rival = m ? m[1] : null;
  } catch (_e) { rival = null; }
  return {
    grew: (name, level) => compose('grew', [name, level]),
    learned: (name, move) => compose('learned', [name, move]),
    forgot: (name, move) => compose('forgot', [name, move]),
    caught: (name) => compose('caught', [name]),
    whiteout: (player) => compose('whiteout', [player]),
    wantLearn: (name, move) => compose('wantLearn', [name, move]),   // [t5]
    fourMoves: (name) => compose('fourMoves', [name]),
    replaceAsk: (move) => compose('replaceAsk', [move]),
    notLearn: (name, move) => compose('notLearn', [name, move]),
    whichForget: () => compose('whichForget', []),
    bootTm: () => compose('bootTm', []),                              // [tm]
    bootHm: () => compose('bootHm', []),
    tmContains: (move) => compose('tmContains', [move]),
    notCompat: (name, move) => compose('notCompat', [name, move]),
    knowsMove: (name, move) => compose('knowsMove', [name, move]),
    bag: (key, ...a) => (BAG_KEYS.includes(key) ? compose(key, a) : null),   // [bag] the BAG's words and lines (BAG_KEYS)
    party: (key, ...a) => (PARTY_KEYS.includes(key) ? pkmn(compose(key, a)) : null),   // [party] the party menu's words and lines (PARTY_KEYS)
    opt: (key) => (OPT_KEYS.includes(key) ? pkmn(compose(key, [])) : null),   // [optguide] the options guide (OPT_KEYS)
    rival,
    report: () => ({ ...report, rival: rival ? 'pinned' : 'missing' }),
  };
}
