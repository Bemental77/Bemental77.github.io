// pokemonTactics/js/words.js -- THE LEDGER of every word this site writes on the picture (plan.md §1 rule 5).
//
// The ROM has no tactics game, so a few words have no ROM line: the title, the menu rows, the phase banner, the forecast's labels. They are written by
// this site and SET IN THE ROM FONT (the screen draws them with ui.assets' fonts, like the Arena's hub menu). Every one of them is listed here and
// nowhere else; the rule audit (tools/pokemonTactics_rule_audit_test.mjs) checks that each word drawn on the picture is either the ROM's (a species,
// move, trainer or class name, or a battle message decoded from the ROM by pokemonarena/js/battle_text.js) or one of these.
// {TOKENS} such as {E} (e-acute), {LV}, {CURSOR} are glyphs of the ROM font, not site art. `{n}`-style holes take numbers only.
//
// fallbacks() is the runtime report (the pattern of pokemonarena/js/scene.js fallbacks): the keys of this ledger a run has actually drawn, so a
// session can say exactly which site words a player saw. Pure ES module: no DOM, no clock, no storage.

export const WORDS = Object.freeze({
  title: 'POK{E}MON TACTICS',
  stageName: 'VIOLET GYM',          // TEMPORARY (M1): the ROM's map-section name table (plan.md §5 M3) is not decoded yet; RULES.md lists this
  start: 'START',
  continue: 'CONTINUE',
  controls: 'CONTROLS',
  playerPhase: 'PLAYER PHASE',
  enemyPhase: 'ENEMY PHASE',
  turn: 'TURN {n}',
  readyCount: 'PLAYER {a}/{b}',
  enemy: 'ENEMY',
  fight: 'FIGHT',
  wait: 'WAIT',
  status: 'STATUS',
  mov: 'MOV {n}',
  endTurn: 'END TURN',
  back: 'BACK',
  retry: 'RETRY',
  toTitle: 'TITLE',
  hp: 'HP',
  dmg: 'DMG',
  hit: 'HIT',
  crit: 'CRIT',
  range: 'RANGE {n}',
  rangeSpan: 'RANGE {a}-{b}',
  around: 'AROUND',
  self: 'SELF',
  times: 'x{n}',
  none: '--',
  noTarget: 'NO TARGET',
  // the campaign (story v1)
  newGame: 'NEW GAME',
  quick: 'QUICK BATTLE',
  choose: 'CHOOSE A POK{E}MON',
  thisOne: 'THIS POK{E}MON?',
  yes: 'YES',
  no: 'NO',
  story: 'STORY',
  stageNo: '{n}',
  cleared: 'CLEAR',
  deploy: 'DEPLOY {a}/{b}',
  begin: 'BEGIN',
  expGain: '+{n} EXP',
  lvUp: 'LV UP',
  evolved: 'EVOLVED',
  recruit: 'RECRUIT ONE',
  skip: 'SKIP',
  next: 'NEXT',
  saved: 'SAVED',
  // the world map
  wild: 'WILD POK{E}MON',
  wildBattle: 'WILD BATTLE',
  center: 'POK{E}MON CENTER',
  party: 'PARTY',
  save: 'SAVE',
  swap: 'SWAP',
  healed: 'YOUR POK{E}MON ARE HEALED',
  hpOf: 'HP {a}/{b}',
  // the trainer (the Pokemon Arena account: name, look, colours, hair, front figure)
  trainer: 'TRAINER',
  name: 'NAME',
  look: 'LOOK',
  colours: 'COLOURS',
  hair: 'HAIR',
  figure: 'FIGURE',
  count: '{a}/{b}',
  storyCount: 'STORY {a}/{b}',
  won: 'WON {n}',
  lost: 'LOST {n}',
  yourName: 'YOUR NAME?',
  notSaved: 'NOT SAVED',
  notKept: 'THIS BROWSER KEEPS NO SAVES',
  readOnly: 'MADE BY A NEWER VERSION',
  badName: 'THAT NAME CANNOT BE USED',
  // items + drops (the BAG, a unit's HELD item, the ITEM action, the stage's drops and spoils)
  item: 'ITEM',
  bag: 'BAG',
  take: 'TAKE',
  hold: 'HOLD',
  noEffect: 'NO EFFECT',
  noneHeld: 'NO ITEM HELD',
  takeHint: 'TAKE A HELD ITEM BACK',
  obtained: 'OBTAINED',
  dropped: 'DROP',
  spoils: 'SPOILS',
});

const used = new Set();

/** A ledger word with its number holes filled: word('turn', { n: 3 }) -> 'TURN 3'. Throws on an unknown key or a hole that is not a whole number. */
export function word(key, vars = {}) {
  if (!Object.prototype.hasOwnProperty.call(WORDS, key)) throw new Error('words.js: no word ' + key);
  used.add(key);
  return WORDS[key].replace(/\{([a-z])\}/g, (all, k) => {
    const v = vars[k];
    if (!Number.isInteger(v)) throw new Error('words.js: ' + key + ' needs a whole number for {' + k + '}');
    return String(v);
  });
}

/** The ledger keys drawn since the last reset (sorted). */
export function fallbacks() { return [...used].sort(); }
export function resetFallbacks() { used.clear(); }

/** Does a drawn string come from the ledger? (any key, holes as digits). Used by the rule audit. */
export function isLedgerText(s) {
  for (const v of Object.values(WORDS)) {
    const re = new RegExp('^' + v.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&').replace(/\\\{[a-z]\\\}/g, '-?[0-9]+') + '$');
    if (re.test(s)) return true;
  }
  return false;
}
