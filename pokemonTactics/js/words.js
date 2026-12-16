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
  // VERSUS (versus.js, versus_screen.js): the lobby, the squad picker, the link notices
  versus: 'VERSUS',
  createRoom: 'CREATE ROOM',
  joinRoom: 'JOIN ROOM',
  roomCode: 'ROOM CODE?',
  room: 'ROOM',
  copyLink: 'COPY LINK',
  share: 'SHARE',
  copyCode: 'COPY CODE',
  closeRoom: 'CLOSE THE ROOM',
  copied: 'COPIED',
  waiting: 'WAITING FOR A PLAYER',
  connecting: 'CONNECTING',
  campaign: 'CAMPAIGN',
  arena: 'ARENA',
  rental: 'RENTAL',
  squadReady: 'READY {a}/{b}',
  save: 'SAVE',
  teamNo: 'TEAM {n}',
  pickMap: 'CHOOSE A MAP',
  linkLost: 'LINK LOST',
  linkWait: 'WAITING FOR THE OTHER PLAYER',
  linkBack: 'THE SAME LINK REJOINS',
  desync: 'OUT OF SYNC',
  desyncAt: 'COMMAND {n}',
  refused: 'TEAM REFUSED',
  noRoom: 'COULD NOT JOIN',
  player1: 'PLAYER 1',
  player2: 'PLAYER 2',
  lvFifty: 'ALL {LV}{n}',
  vsYourTurn: 'YOUR TURN',
  vsTurnOf: "PLAYER {n}'S TURN",
  vsForfeit: 'FORFEIT',
  vsForfeitAsk: 'FORFEIT THE MATCH?',
  vsForfeited: 'PLAYER {n} FORFEITED.',
  vsWinner: 'PLAYER {n} WINS!',
  rematch: 'REMATCH',
  rematchWait: 'WAITING',
  rematchAsked: 'PLAYER {n} WANTS A REMATCH',
  // COPIES of pokemonarena/js/textentry.js's own strings (it draws its own text; these are listed so the ledger names every site word a player sees)
  entryDel: 'DEL',
  entryCancel: 'CANCEL',
  entryOk: 'OK',
  entryHint: 'B: delete   START: OK',
  entryEmpty: 'Type something first.',
  entryShort: 'It needs at least {n} characters.',
  entryLong: 'That is as long as it can be ({n}).',
  entryBad: 'That character cannot be used here.',
  entryBadSome: 'Some characters cannot be used here.',
  entryCount: '{a}/{b}',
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
