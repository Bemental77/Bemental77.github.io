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

import { VERSION_PARTS } from './version.js';

// (teachy) begin -- THE SITE'S TACTICS PROGRAMS (RULES.md "The Teachy TV and HOW TO PLAY"): this game's own rules, written by this site, shown on the
// TEACHY TV after the ROM's programs under the SITE GUIDE heading, and alone on HOW TO PLAY (Johto, and Kanto before the old man's gift). Never put
// in a ROM character's mouth: every page says SITE GUIDE beside its number. A page is at most 5 lines of at most 192 px in the ROM's normal font
// (tools/pokemonTactics_teachy_test.mjs measures each); a `demo` page is a real battle frame drawn by the game's own renderer (teachy_game.js
// demo: 'menu' the action menu on THROW, 'balls' the ball list, 'aim' the aim with its CATCH %) under its caption. Each line is a ledger key of its
// own: g_<program>_<page>_<line>; the title is g_<program>.
export const GUIDE_TEXT = Object.freeze({
  catch: { title: 'HOW TO CATCH', pages: [
    ['YOU CATCH POK{E}MON ONLY IN', 'WILD BATTLES. ON THE WORLD MAP,', 'ARRIVING ON A ROUTE MAY START', 'ONE, OR PRESS A ON A ROUTE AND', 'CHOOSE WILD POK{E}MON.'],
    ['SOME STORY STAGES HAVE WILD', 'POK{E}MON IN THEM TOO.', 'A TRAINER\'S POK{E}MON BLOCKS', 'THE BALL (IT IS NOT SPENT). NO', 'STARTER\'S FAMILY CAN BE CAUGHT.'],
    { demo: 'menu', lines: ['THROW IS IN THE ACTION MENU,', 'AFTER ITEM.'] },
    ['THROW IS GREYED WHEN THE BAG', 'HOLDS NO BALL, OR WHEN NO WILD', 'POK{E}MON IS 1 OR 2 CELLS AWAY.', 'THE THROW IS THE UNIT\'S', 'ACTION FOR THE TURN.'],
    { demo: 'balls', lines: ['CHOOSE A BALL.'] },
    { demo: 'aim', lines: ['AIM AT A WILD POK{E}MON: THE', 'FORECAST SHOWS CATCH %. A THROWS.'] },
    ['CATCH % GOES UP WHEN YOU:', 'WEAKEN IT (LOWER HP); PUT IT', 'TO SLEEP OR FREEZE IT (TIMES 2)', 'OR GIVE IT ANY OTHER STATUS', '(TIMES 1.5).'],
    ['PIN IT: +20% FOR EACH OF YOUR', 'UNITS NEXT TO IT, AT MOST 4.', 'A WILD POK{E}MON AT 1/4 HP OR', 'LESS WITH NONE OF YOURS NEXT', 'TO IT MAY FLEE; A PIN STOPS IT.'],
  ] },
  wild: { title: 'WHERE WILD POK{E}MON ARE', pages: [
    ['WILD POK{E}MON LIVE ON ROUTES', 'AND IN CAVES AND TOWERS. EACH', 'PLACE HAS ITS OWN WILD TABLE', 'FROM THE GAME: WHICH POK{E}MON,', 'HOW OFTEN AND AT WHAT LEVEL.'],
    ['ON THE WORLD MAP, ARRIVING ON A', 'ROUTE WITH NO STORY BATTLE', 'WAITING MAY START A WILD', 'BATTLE: TWICE THE GAME\'S OWN', 'ENCOUNTER RATE.'],
    ['TO FIGHT ONE ON PURPOSE: PRESS', 'A ON THE ROUTE YOU STAND ON', 'AND CHOOSE WILD POK{E}MON.', 'B ON ITS DEPLOY SCREEN', 'RUNS AWAY.'],
    ['A REPEL KEEPS AWAY WILD', 'POK{E}MON BELOW YOUR LEAD\'S', 'LEVEL. SOME STORY STAGES HAVE', 'WILD POK{E}MON TOO: THEY CAN', 'BE CAUGHT THERE.'],
  ] },
  basics: { title: 'BATTLE BASICS', pages: [
    ['PLAYER PHASE: CHOOSE A UNIT.', 'BLUE: WHERE IT CAN STOP. RED:', 'WHAT IT CAN HIT FROM THERE.', 'CHOOSE A CELL; IT WALKS THERE,', 'THEN CHOOSE ITS ACTION.'],
    ['TO ATTACK IN PLACE, CHOOSE THE', 'UNIT, THEN ITS OWN CELL AGAIN.', 'OR CHOOSE A FOE: THE UNIT', 'WALKS TO A CELL IN RANGE AND', 'THE FORECAST OPENS.'],
    ['ACT BEFORE MOVING AND THE UNIT', 'KEEPS ITS WHOLE MOV TO WALK', 'AFTER. WHEN EVERY UNIT IS', 'DONE, OR ON END TURN (START),', 'THE ENEMY PHASE PLAYS.'],
    ['COUNTER: A UNIT HIT BY A', 'SINGLE-TARGET MOVE STRIKES BACK', 'ONCE IF ITS MOVE REACHES. A', 'UNIT 1.5 TIMES AS FAST STRIKES', 'ONE MORE TIME.'],
    ['FACING: AFTER WAIT, TURN THE', 'UNIT. HIT FROM THE SIDE: +10', 'HIT. FROM THE BACK: +20 HIT,', 'NO TERRAIN AVO, CRITICAL HITS', 'MORE LIKELY.'],
    ['HEIGHT: FROM HIGHER GROUND,', '+10 HIT AND +10% DAMAGE, AND A', 'RANGED MOVE REACHES 1 CELL', 'MORE. EACH LEVEL CLIMBED COSTS', '1 MORE MOVEMENT.'],
  ] },
  items: { title: 'ITEMS & MART', pages: [
    ['THE BAG: BAG IN A MENU, OR R,', 'SELECT OR X ON THE WORLD MAP.', 'A ON AN ITEM THAT WORKS HELD:', 'CHOOSE WHO HOLDS IT. TAKE', 'PUTS A HELD ITEM BACK.'],
    ['ITEM IN BATTLE IS THE UNIT\'S', 'ACTION: ON ITSELF OR AN ALLY', 'NEXT TO IT. POTIONS, CURES,', 'REVIVES, X ITEMS, ETHERS. A', 'BALL IS THROWN WITH THROW.'],
    ['A FOE THAT HOLDS AN ITEM DROPS', 'IT WHEN IT IS KNOCKED OUT.', 'A LOST BATTLE KEEPS THE BAG AS', 'THE BATTLE LEFT IT (WHAT WAS', 'USED IS GONE).'],
    ['POK{E} MART: A TOWN WITH ONE HAS', 'IT IN ITS MENU. BUY, OR SELL', 'FOR HALF PRICE. MONEY COMES', 'FROM WINNING TRAINER STAGES,', 'REPLAYS TOO.'],
    ['ON THE MAP: ESCAPE ROPE GOES', 'BACK TO THE LAST CENTER; REPEL', 'SKIPS WEAKER WILD POK{E}MON;', 'RARE CANDY GIVES A LEVEL;', 'POTIONS HEAL BETWEEN BATTLES.'],
  ] },
  rescue: { title: 'RESCUE', pages: [
    ['RESCUE (THE ACTION MENU): PICK', 'UP AN ALLY NEXT TO THE UNIT', 'THAT WEIGHS LESS. IT LEAVES', 'THE MAP: NO ONE CAN HIT IT,', 'BUT IT CANNOT ACT.'],
    ['THE CARRIER\'S SPEED AND HIT', 'ARE HALVED. DROP (A LATER', 'TURN): SET THE ALLY ON A FREE', 'CELL BESIDE THE CARRIER. IT', 'ACTS AGAIN NEXT TURN.'],
    ['IF THE CARRIER FAINTS, THE', 'ALLY IS SET DOWN WHERE IT', 'FELL (OR ON THE NEAREST FREE', 'CELL IT CAN STAND ON).'],
  ] },
  charge: { title: 'CHARGE MOVES', pages: [
    ['A TWO-TURN MOVE CHARGES: AIM', 'IT NOW, AND IT STRIKES THE', 'AIMED CELLS AT THE START OF', 'THE UNIT\'S NEXT PHASE. WHOEVER', 'STANDS THERE THEN IS HIT.'],
    ['FLY AND DIG: UNTIL IT STRIKES,', 'THE UNIT IS IN THE AIR OR', 'UNDERGROUND. MOST MOVES MISS', 'IT; THE FORECAST SAYS CAN HIT', 'OR OUT OF REACH.'],
    ['THE AIMED CELLS BLINK ON THE', 'MAP AND THE CHARGE STRIP LISTS', 'EVERY CHARGE. WALK OUT OF A', 'FOE\'S CELLS TO DODGE. A', 'RECHARGE MOVE LOSES A TURN.'],
  ] },
});
/** GUIDE_TEXT's ledger keys: g_<id> (the title) and g_<id>_<page>_<line> */
function guideWords() {
  const out = {};
  for (const [id, g] of Object.entries(GUIDE_TEXT)) {
    out['g_' + id] = g.title;
    g.pages.forEach((p, i) => (Array.isArray(p) ? p : p.lines).forEach((s, j) => { out['g_' + id + '_' + i + '_' + j] = s; }));
  }
  return out;
}
/** The site programs in their order: [{ id, title: key, pages: [{ lines: [keys], demo: null | 'menu' | 'balls' | 'aim' }] }] */
export const GUIDE = Object.freeze(Object.entries(GUIDE_TEXT).map(([id, g]) => Object.freeze({
  id, title: 'g_' + id,
  pages: Object.freeze(g.pages.map((p, i) => Object.freeze({ lines: Object.freeze((Array.isArray(p) ? p : p.lines).map((_, j) => 'g_' + id + '_' + i + '_' + j)), demo: Array.isArray(p) ? null : p.demo }))),
})));
// (teachy) end

export const WORDS = Object.freeze({
  title: 'POK{E}MON TACTICS',
  version: 'v{a}.{b}.{c}',        // the title screen's corner: the game's version (the numbers are js/version.js GAME_VERSION, the one place it is written)
  stageName: 'VIOLET GYM',          // TEMPORARY (M1): the ROM's map-section name table (plan.md §5 M3) is not decoded yet; RULES.md lists this
  start: 'START',
  continue: 'CONTINUE',
  controls: 'CONTROLS',
  playerPhase: 'PLAYER PHASE',
  enemyPhase: 'ENEMY PHASE',
  turn: 'TURN {n}',
  readyCount: 'READY {a}/{b}',           // your units that can still act this phase / your units (labelled: F28)
  foesTag: 'FOES {n}',                    // the turn tag: foes still standing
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
  noPp: 'NO PP',
  offMove: 'UNAVAILABLE',                 // a move this game does not run yet (units.js offReason): greyed, and says so
  // the map + forecast readouts (C2 map/HUD): arrows are the ROM font's own {UP} {DOWN} {LEFT} {RIGHT} glyphs
  foeRange: 'FOE RANGE',
  hpAfter: '{a}{RIGHT}{b}',
  noCounter: 'NO COUNTER',
  friendlyFire: 'FRIENDLY FIRE',
  arrowL: '{LEFT}',
  arrowR: '{RIGHT}',
  effUp: '{UP}',
  effDown: '{DOWN}',
  effNone: 'x0',
  stageUp: '{UP}',
  stageDown: '{DOWN}',
  stageUpN: '{UP}{n}',
  stageDownN: '{DOWN}{n}',
  stageAtUp: '{RIGHT}+{n}',               // (stages) where a stat move leaves the stat: -1 then {RIGHT}-3 (the forecast's EFFECT row)
  stageAtDown: '{RIGHT}-{n}',
  stageAtZero: '{RIGHT}0',
  next: 'NEXT',
  pageOf: '{LEFT}{a}/{b}{RIGHT}',
  ability: 'ABILITY',
  nature: 'NATURE',
  exp: 'EXP',
  toNextN: 'NEXT {n}',
  expPts: '{n}',
  pow: 'POW',
  acc: 'ACC',
  eva: 'EVA',                             // (stages) the STATUS page's short evasion word, beside ACC when both stages stand off 0
  powVal: 'POW {n}',
  accVal: 'ACC {n}',
  accNever: 'ACC --',
  powNone: 'POW --',
  moveCount: 'MOVES',
  // the campaign (story v1)
  newGame: 'NEW GAME',
  quick: 'QUICK BATTLE',
  choose: 'CHOOSE A POK{E}MON',
  // the zones (RULES.md "Zones"): the ROM has no region name as a label, so the zone names are the site's; the start town under each is the ROM's
  chooseZone: 'CHOOSE A STARTING ZONE',
  zoneJohto: 'JOHTO',
  zoneKanto: 'KANTO',
  zone: 'ZONE',
  zoneLoading: 'LOADING...',              // a zone on the second ROM (Kanto: Ultra Violet) while that ROM downloads
  heldRun: 'RUN',                         // the title row of the run kept aside (zone word + this: KANTO RUN); the stored runs swap places
  playerDefault: 'PLAYER',                // the player's name in a FireRed line ({FD}{01}) when no Arena trainer is signed in
  thisOne: 'THIS POK{E}MON?',
  yes: 'YES',
  no: 'NO',
  story: 'STORY',
  stageNo: '{n}',
  cleared: 'CLEAR',
  deploy: 'DEPLOY {a}/{b}',
  begin: 'BEGIN',
  expGain: '+{n} EXP',
  // [tr3-f:F141] the EXP screen's breakdown: four labelled columns (the counts of foes, the EXP each brought); [tr3-f:F89] no EVOLVED word: the EXP screen never evolves
  expKoN: 'KOs',                          // foes this member knocked out
  expKoExp: 'KO EXP',                     // the EXP those knock-outs gave it
  expAssistN: 'ASSISTS',                  // foes it fought that another unit knocked out
  expAssistExp: 'ASSIST EXP',             // its shares of their EXP
  expPlus: '+{n}',
  lvUp: 'LV UP',
  recruit: 'RECRUIT ONE',
  skip: 'SKIP',
  saved: 'SAVED',
  // the world map
  wild: 'WILD POK{E}MON',
  wildBattle: 'WILD BATTLE',
  center: 'POK{E}MON CENTER',
  party: 'PARTY',
  save: 'SAVE',
  swap: 'SWAP',
  summary: 'SUMMARY',                     // [party] the party menu's first row when the ROM's own word cannot be read
  healed: 'YOUR POK{E}MON ARE HEALED',
  home: 'HOME',                  // [t5] the start town heals as a Center does (no Center there)
  reminder: 'MOVE REMINDER',     // [t5] a Center's Move Reminder
  movesN: '{n} MOVES',
  ppN: 'PP {n}',
  noMoves: 'NO MOVE TO REMEMBER',
  remindHint: 'A: REMEMBER  B: BACK',
  newMove: 'NEW',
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
  badgeCount: 'BADGES {n}',      // [t5] (F19 / F59) the TRAINER card
  wonLost: 'WON {a} LOST {b}',   // [t5]
  yourName: 'YOUR NAME?',
  notSaved: 'NOT SAVED',
  notKept: 'THIS BROWSER KEEPS NO SAVES',
  readOnly: 'MADE BY A NEWER VERSION',
  badName: 'THAT NAME CANNOT BE USED',
  // items + drops (the BAG, a unit's HELD item, the ITEM action, the stage's drops and spoils)
  item: 'ITEM',
  bag: 'BAG',
  take: 'TAKE',
  moveItem: 'MOVE',                     // [party-more] the item menu's MOVE (the ROM's word when it reads)
  hold: 'HOLD',
  noEffect: 'NO EFFECT',
  noneHeld: 'NO ITEM HELD',
  takeHint: 'TAKE A HELD ITEM BACK',
  teachTag: 'TEACH',             // [tm] a TM / HM in the BAG (RULES.md "TMs and HMs")
  able: 'ABLE',                  // [tm] the party, a TM's move: the ROM's TM / HM table says the species learns it
  notAble: 'NOT ABLE',
  learnedTag: 'LEARNED',         // [tm] it knows the move now
  // [bag] the BAG's item menu and sort menu when a ROM word did not read (RULES.md "The BAG": the ROM's own words are drawn otherwise)
  bagUse: 'USE', bagGive: 'GIVE', bagToss: 'TOSS', bagReg: 'REGISTER', bagDesel: 'DESELECT',
  sortName: 'NAME', sortType: 'TYPE', sortAmount: 'AMOUNT', sortIndex: 'INDEX',
  obtained: 'OBTAINED',
  dropped: 'DROP',
  spoils: 'SPOILS',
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
  teamNo: 'TEAM {n}',
  pickMap: 'CHOOSE A MAP',
  linkLost: 'LINK LOST',
  linkWait: 'WAITING FOR THE OTHER PLAYER',
  linkBack: 'THE SAME LINK REJOINS',
  desync: 'OUT OF SYNC',
  desyncAt: 'COMMAND {n}',
  refused: 'TEAM REFUSED',
  refusedRules: 'OTHER GAME VERSION',          // a VERSUS peer on another rule set (RULES_VERSION / feature key): not the team's fault
  refusedRules2: 'RELOAD BOTH PAGES',
  refusedRom: 'OTHER ROM',
  noRoom: 'COULD NOT JOIN',
  player1: 'PLAYER 1',
  player2: 'PLAYER 2',
  lvFifty: 'ALL {LV}{n}',
  vsYourTurn: 'YOUR TURN',
  vsTurnOf: "PLAYER {n}'S TURN",
  vsForfeit: 'FORFEIT',
  vsForfeitAsk: 'FORFEIT THE MATCH?',
  vsEven: 'BOTH SIDES PLAY {n} POK{E}MON.',          // (F104) the squads differed in size: each side plays its first n
  vsEvenWhy: 'THE SQUADS WERE {a} AND {b}.',
  vsForfeited: 'PLAYER {n} FORFEITED.',
  vsWinner: 'PLAYER {n} WINS!',
  rematch: 'REMATCH',
  rematchWait: 'WAITING',
  rematchAsked: 'PLAYER {n} WANTS A REMATCH',
  // [vsmodes] VERSUS modes, PRACTICE, rental sets and BUILD A SET (versus.js, versus_sets.js)
  practice: 'PRACTICE',
  buildSet: 'BUILD A SET',
  pickMode: 'CHOOSE A MODE',
  modeRout: 'BATTLE',
  modeCaptain: 'CAPTAIN',
  modeHill: 'KING OF THE HILL',
  modeTimed: '{n}-TURN SCORE',
  modeRoutWhy: 'KNOCK OUT EVERY POK{E}MON',
  modeRoutWhy2: 'OF THE OTHER SIDE TO WIN.',
  modeCaptainWhy: 'YOUR FIRST POK{E}MON LEADS. KO',
  modeCaptainWhy2: "THE OTHER SIDE'S LEADER TO WIN.",
  modeHillWhy: 'STAND ON THE MARK AND KEEP IT',
  modeHillWhy2: "THROUGH THE OTHER SIDE'S TURN.",
  modeTimedWhy: 'AFTER {n} TURNS, MORE POK{E}MON',
  modeTimedWhy2: 'STANDING WINS. THEN MORE HP.',
  txCaptain: 'KO THE CAPTAIN',
  txHill: 'HOLD THE MARK',
  txTimed: 'MOST LEFT AFTER {n} TURNS',
  vsCpu: 'CPU',
  auto: 'AUTO',
  setNo: 'SET {n}',
  saveSet: 'SAVE {a}/{b}',
  buildAuto: 'AUTO ADDS POK{E}MON OF TYPES',
  buildAuto2: 'YOUR SET DOES NOT HAVE YET.',
  buildSave: 'SAVE IT. THEN PICK IT AS YOUR',
  buildSave2: 'SQUAD IN PRACTICE OR A ROOM.',
  setStarter: 'STARTER SET',
  setKanto: 'KANTO CLASSICS',
  setJohto: 'JOHTO SET',
  setHoenn: 'HOENN SET',
  setSinnoh: 'SINNOH SET',
  setEevee: 'EEVEE SET',
  setSteel: 'STEEL WALL',
  setPower: 'HEAVY HITTERS',
  poolKanto: 'KANTO 1',
  poolKanto2: 'KANTO 2',
  poolJohto: 'JOHTO 1',
  poolJohto2: 'JOHTO 2',
  poolHoenn: 'HOENN',
  poolSinnoh: 'SINNOH',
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
  // sound (audio.js): the title's and the world map's row that opens the Arena's SOUND panel
  sound: 'SOUND',
  // [genre:words] begin -- the tactics-genre layer (genre.js, genre_screen.js, campaign title SPEED row)
  txDanger: 'DANGER',
  txDangerOn: 'DANGER ON',
  txDangerOff: 'DANGER OFF',
  txDangerHint: "SELECT: all foes' reach",
  txGrass: 'GRASS',
  txSand: 'SAND',
  txWater: 'WATER',
  txHigh: 'HIGH',
  txFlat: 'FLAT',
  txDef: 'DEF {n}',
  txAvo: 'AVO {n}',
  txMinus: '-{n}',
  txRout: 'DEFEAT ALL FOES',
  // [genre:words] end
  // [genre:words] begin -- (continued)
  txBoss: 'DEFEAT',
  txSeize: 'REACH THE MARK',
  txDefend: 'HOLD THE MARK {n} TURNS',
  txSurvive: 'SURVIVE {n} TURNS',
  txAlly: 'ALLY {n}',
  txFoe: 'FOE {n}',
  txTurn: 'TURN {a}/{b}',
  // [tracker:words] begin -- THE QUEST TRACKER (genre.js tracker): the goal row on the turn tag, every phase of a campaign battle (owner, v1.0.4: "maybe a
  // tiny little quota or quest tracker"); its live progress is the tag's own TURN a/b (defend / survive) and FOES n (foes still standing)
  trkRout: 'DEFEAT ALL FOES',
  trkBoss: 'DEFEAT',                     // a DEFEAT battle saved before 'rout': followed by the boss's ROM species name (genre.js)
  trkSeize: 'REACH THE MARK',
  trkDefend: 'HOLD THE MARK',
  trkSurvive: 'SURVIVE',
  // WHY the battle was won, under VICTORY (model.js clear banner): a defend / survive win with foes standing is never a surprise
  whyRout: 'ALL FOES DEFEATED',
  whyBoss: 'DEFEATED',                   // after the boss's ROM species name
  whySeize: 'REACHED THE MARK',
  whyDefend: 'HELD THE MARK {n} TURNS',
  whySurvive: 'SURVIVED {n} TURNS',
  // [tracker:words] end
  txSpeedRow: 'SPEED {n}x',
  txSpeedSkip: 'SPEED SKIP',
  txRewind: 'REWIND {n}',
  txRewindAt: 'REWIND {a}/{b}',
  txRewindHint: 'LEFT/RIGHT: STEP   A: OK   B: BACK',
  txRewindUses: '{n} USES',
  txRetreat: 'RETREAT',
  txRetreatAsk: 'RETREAT?',
  // [genre:words] end
  // the saves, the title and the campaign screens (saves track)
  resumeQuick: 'RESUME QUICK BATTLE',     // the title row of a suspended quick battle (its own row: CONTINUE is the campaign's only)
  options: 'OPTIONS',
  exportSave: 'EXPORT SAVE',
  importSave: 'IMPORT SAVE',
  eraseJohto: 'YOUR JOHTO RUN WILL BE ERASED.',
  eraseKanto: 'YOUR KANTO RUN WILL BE ERASED.',
  eraseOk: 'START A NEW GAME?',
  playTime: 'TIME {a}:{b}',
  playTime0: 'TIME {a}:0{b}',
  saving: 'SAVING...',
  noStorage: 'THIS BROWSER IS NOT KEEPING SAVES',
  notSavedNote: 'PROGRESS IS NOT BEING SAVED',
  badRun: 'THE SAVED RUN COULD NOT BE LOADED.',
  badQuick: 'THE QUICK BATTLE COULD NOT BE LOADED.',
  setAside: 'IT WAS KEPT ASIDE (EXPORT SAVE).',
  stageChanged: 'THIS STAGE CHANGED SINCE IT WAS SAVED.',
  battleSetAside: 'THE BATTLE WAS SET ASIDE.',
  imported: 'SAVE IMPORTED.',
  importBad: 'THAT FILE IS NOT A TACTICS SAVE.',
  exported: 'SAVE FILE WRITTEN.',
  linkCopied: 'SAVE LINK COPIED: TEXT IT.',
  oldKept: 'THE RUNS IT REPLACED WERE KEPT ASIDE.',
  otherTab: 'THIS GAME IS OPEN IN ANOTHER TAB.',
  playHere: 'A: PLAY HERE (THE OTHER TAB STOPS)',
  zoneTap: 'CHOOSE TO LOAD',             // a zone on the second ROM before its download starts (highlighting the row starts it)
  zonePct: 'LOADING {n}%',
  nextGoal: 'NEXT',
  plusN: '+{n}',
  foeCount: 'FOES {n}',
  box: 'BOX',
  boxPage: 'BOX {a}/{b}',
  depositHint: 'A: PUT IN THE BOX',
  withdrawHint: 'A: TAKE INTO THE PARTY',
  releaseHint: 'SELECT: RELEASE',
  releaseAsk: 'RELEASE THIS POK{E}MON?',
  lastOne: 'THE PARTY NEEDS ONE POK{E}MON',
  boxFull: 'THE BOX IS FULL',
  partyFull: 'THE PARTY IS FULL.',
  sentToBox: 'IT WAS SENT TO THE BOX.',
  toBox: 'A RECRUIT GOES TO THE BOX',
  moveWhere: 'MOVE TO WHERE?',
  deployIn: 'IN',
  deployOut: 'OUT',
  pageInfo: 'INFO',
  pageMoves: 'MOVES',
  typeLabel: 'TYPE',
  expPoints: 'EXP. POINTS',
  toNext: 'NEXT LV.',
  power: 'POW',
  accuracy: 'ACC',
  noItems: 'NO ITEMS',
  bagEmpty: 'THE BAG IS EMPTY.',
  // battle presentation (tfix-4): the map's hit marks, the end-of-stage banner, the loss summary, the animation setting
  miss: 'MISS',                           // over a unit that dodged (Fire Emblem's / FFT's map mark)
  victory: 'VICTORY',                     // the end-of-stage banner and the EXP screen's header (FE's map-clear banner)
  foesLeft: 'FOES LEFT {n}',              // the loss summary (F80)
  rivalName: 'RIVAL',                     // the rival's name when the ROM's own spelling of it cannot be read (the ROM writes it as a placeholder)
  frameClassic: 'FRAME CLASSIC',          // [frame] OPTIONS > FRAME: the site's own window ring, or SoulGold's TYPE 1..20
  frameType: 'FRAME TYPE {n}',
  btnNormal: 'BUTTONS NORMAL',           // [options] the games' BUTTON MODE: NORMAL, or L=A (L does what A does)
  btnLR: 'BUTTONS LR',                    // [optguide] SoulGold's LR: L / R are left / right in the menus
  btnLA: 'BUTTONS L=A',
  txtMid: 'TEXT NORMAL',                  // [options] SoulGold's TEXT SPEED: NORMAL / FAST / INST (the overworld's letters)
  txtFast: 'TEXT FAST',
  txtInst: 'TEXT INST',
  autoOn: 'AUTORUN ON',                   // [optguide] SoulGold's AUTORUN
  autoOff: 'AUTORUN OFF',
  sndStereo: 'SOUND STEREO',              // [optguide] SoulGold's SOUND: MONO / STEREO
  sndMono: 'SOUND MONO',
  owSpeed: 'OW SPEED {n}x',               // [owspeed] SoulGold's OW SPEED 1x..4x
  guideOws: 'Sets how fast the overworld moves. Hold R for 1x.',
  surfMusOn: 'SURF MUSIC ON',             // [surfmus] SoulGold's SURF MUSIC
  surfMusOff: 'SURF MUSIC OFF',
  lvCapNone: 'LEVEL CAPS NONE',           // [battleopts] SoulGold's battle options (battle_opts.js)
  lvCapSoft: 'LEVEL CAPS SOFT',
  lvCapHard: 'LEVEL CAPS HARD',
  tScaleOff: 'TRAINER SCALING OFF',
  tScaleOn: 'TRAINER SCALING ON',
  wScaleOff: 'WILD SCALING OFF',
  wScaleOn: 'WILD SCALING ON',
  diffNormal: 'DIFFICULTY NORMAL',
  diffHard: 'DIFFICULTY HARD',
  guideDiff: 'Normal uses standard trainer teams. Hard uses tougher teams for Gym Leaders, the Elite Four and other bosses.',
  pstyleHgss: 'PARTY MENU HGSS',          // [party-styles] SoulGold's OPTIONS > Party menu: the two DS-style screens
  pstyleBw: 'PARTY MENU BW',
  pstyleCustom: 'PARTY MENU CUSTOM',     // [party-custom] the hack's own list
  bIntroOn: 'BATTLE INTRO ON',            // [bintro] SoulGold's BATTLE INTRO (the overworld's wild battle transition)
  bIntroOff: 'BATTLE INTRO OFF',
  uiAnimOn: 'UI ANIMATIONS ON',           // [uianim] SoulGold's UI ANIMATIONS: the START menu slides in, a conversation's box slides up
  uiAnimOff: 'UI ANIMATIONS OFF',
  followOn: 'FOLLOWERS ON',               // [follow] SoulGold's FOLLOWERS: the first Pokemon with HP walks behind you
  followOff: 'FOLLOWERS OFF',
  bagLight: 'UI LIGHT',                   // [bagdark] [darkui] SoulGold's Battle/Bag UI LIGHT / DARK, on every screen
  bagDark: 'UI DARK',
  guideDark: 'Dark uses dark windows, menus, panels and message boxes on every screen, and the dark Bag screen.',
  guideHint: 'SELECT: HELP',              // [optguide] the guide: SELECT opens it; the site's own rows' lines
  guideControls: 'Sets which keys and touch buttons do what.',
  guideSpeed: 'Sets how fast battles on the map play out.',
  guideEnc: 'Sets how often wild Pokemon appear in the overworld.',
  guideSound: 'Opens the volume and soundtrack settings.',
  guideExport: 'Saves every run to a file on this device.',
  guideImport: 'Loads runs back from a saved file.',
  txAnimOn: 'ANIM ON',                    // the ROM move animations as a cut-in (FE's battle animations ON)
  txAnimMap: 'ANIM MAP',                  // on the map only: the strike, the blink, the number, and the move's ROM sounds
  txAnimOff: 'ANIM OFF',                  // on the map only, the move's ROM sounds off (the hit sound stays)
  txTickOn: 'CLICK ON',                   // the map cursor's tick sound
  txTickOff: 'CLICK OFF',
  // [genre:words] begin -- (continued)
  txTimeUp: 'TIME UP',
  txEndReady: '{n} READY. END TURN?',
  txAiCharge: 'CHARGES AT YOU',          // the foe's AI tag (ai_tags.js) in plain words on its STATUS screen
  txAiHold: 'NEVER MOVES',               // ai_tags.js 'hold': attacks only from where it stands
  txAiZone: 'WAITS TILL PROVOKED',       // 'zone': its group wakes when one is hurt or you step into its reach
  txAiGuard: 'STAYS AT ITS POST',         // 'guard': within 1 cell of its start
  txAiBoss: 'LEADER: STAYS AT POST',
  // [genre:words] end
  // [story:words] begin -- the story mode's own words (story_mode.js); every line a ROM character says is the ROM's
  chapterNo: 'CHAPTER {n}',              // the chapter card's label over the ROM section name (FFT)
  storyRow: 'STORY',                     // world-map menu: walk the chapter waiting at this node
  storyLater: 'NOT YET',                 // a ROM trainer whose stage comes later in the campaign order
  storyLaterChapter: 'FINISH THIS CHAPTER FIRST',   // (the Nugget Bridge fix) NOT YET's second line when that stage is a later chapter's
  storyNoStage: 'NO BATTLE HERE',        // a ROM trainer with no campaign stage
  storyEdge: 'THE STORY IS NOT THIS WAY',   // [playtest:edge] a step off the chapter's maps that no chapter still to come walks
  storyEdgeWorld: 'THE WORLD MAP IS IN THE MENU',   // ... its second line: how to go somewhere else
  ow_chronicle: 'CHRONICLE',
  ow_party: 'PARTY',
  ow_bag: 'BAG',                         // [ow-wild] the overworld menu's BAG (Repel, Escape Rope, medicine)
  ow_save: 'SAVE',
  ow_world: 'WORLD MAP',
  ow_title: 'TITLE',
  chronEvents: 'EVENTS',
  chronLog: 'LOG',
  chronEmpty: 'NOTHING YET',
  // [credits] the end credits (credits.js): the Hall of Fame's title, THE END, the level mark (site words in the ROM font)
  creditsFame: 'HALL OF FAME', creditsEnd: 'THE END', creditsLv: 'Lv',
  // (slots) the slot machine's controls bar: the ROM writes its A and B buttons as pictures the site's font does not have; these are their letters
  slotA: 'A', slotB: 'B',
  vflipL: 'L', vflipR: 'R',
  rouletteX: 'x',   // (roulette) the multiplier's mark beside its number (the ROM draws it as a picture)   // (vflip) Voltorb Flip's mode keys (the ROM's board has no words)
  ariaMenuStory: 'MENU: Chronicle, party, save, world map',   // the touch pad's MENU button in the story's overworld (screen readers)
  ariaMenuBattle: 'MENU: the menu (story mode: party, save, map; battle: the map menu, END TURN)',   // ... everywhere else: index.html's own label (= HINTS.pad.start; the full merge: was 'MENU: end turn')
  storySide: 'SIDE STORY',               // [story:parts] world-map menu: walk a side chapter (optional, FE's side chapters) at this node
  // [story:words] end
  // [ow-wild] OPTIONS > ENCOUNTERS: the story overworld's wild Pokemon at the ROM's rate, half of it (LESS), or none (site choice: RULES.md)
  encRom: 'ENCOUNTERS: ROM',
  encLess: 'ENCOUNTERS: LESS',
  encOff: 'ENCOUNTERS: OFF',
  // [trackA:words] begin -- BREAK (sim.js feature 'break'), the CLASSIC / CASUAL fainting modes (fainting.js)
  txBreak: 'BREAK',
  txBreakCue: 'BREAK! NO COUNTER.',
  fmHeader: 'FAINTED POK{E}MON',
  fmClassic: 'CLASSIC',
  fmCasual: 'CASUAL',
  fmClassicHint1: 'A POK{E}MON THAT FAINTS IN A STORY',   // (the two lines of the message box, each a whole entry: the rule audit)
  fmClassicHint2: 'BATTLE LEAVES THE TEAM FOR GOOD.',
  fmCasualHint1: 'A POK{E}MON THAT FAINTS COMES BACK',
  fmCasualHint2: 'AFTER THE BATTLE.',
  fmGone: 'IT HAS LEFT THE TEAM FOR GOOD.',
  // [trackA:words] end
  // [track-b:words] begin -- PREPARATIONS, PROMOTION, SUPPORTS (RULES.md)
  prepMap: 'MAP',
  prepItems: 'ITEMS',
  formation: 'FORMATION',
  swapWith: 'SWAP WITH?',
  promotion: 'PROMOTION',
  chooseForm: 'CHOOSE A FORM',
  cancel: 'CANCEL',
  canEvolve: 'EVOLVE',
  supports: 'SUPPORTS',
  support: 'SUPPORT',
  supUp: 'RANK UP',
  supPts: '{a}/{b}',
  supMark: 'SUP+{n}',
  // [fh:words] begin -- FFT facing + height (facing.js)
  fhFaceDown: 'FACE DOWN',
  fhFaceUp: 'FACE UP',
  fhFaceLeft: 'FACE LEFT',
  fhFaceRight: 'FACE RIGHT',
  fhFaceHint: 'ARROWS TO TURN',                // the facing select opened from the keys
  fhFaceHintPtr: 'TAP OR CLICK TO TURN',        // ... from a tap or a click
  fhBack: 'BACK+{n}',
  fhSide: 'SIDE+{n}',
  fhHigh: 'HI+{n}%',
  fhHeight: '{n}h',
  fhAny: '-h',
  // [fh:words] end
  noSupports: 'NO SUPPORTS YET',
  rankC: 'C',
  rankB: 'B',
  rankA: 'A',
  // [track-b:words] end
  // [mapx:words] begin -- Track C: fog of war and reinforcements
  mxFog: 'FOG OF WAR',
  mxWaveAt: 'REINFORCEMENTS TURN {n}',
  mxWave: 'REINFORCEMENTS!',
  mxWaveSoon: 'REINFORCEMENTS INCOMING',
  mxAmbush: 'AMBUSH!',
  mxFogHint: 'FOES HIDE OUTSIDE YOUR SIGHT',
  // [mapx:words] end
  // the controls pass (2026-12-16): the forecast of a stat move, the reasons beside a greyed row, the map menu's UNITS / MAP / SHOW-HIDE DANGER rows,
  // the enemy phase's shortcut
  txPlus: '+{n}',
  txEffect: 'EFFECT',
  txHpFull: 'HP FULL',
  txNoMedicine: 'NO MEDICINE',
  txRewindNone: 'NO MOVE YET',
  txRewindEmpty: 'NONE LEFT',
  txUnits: 'UNITS',
  txMap: 'MAP',
  txDangerShow: 'SHOW DANGER',
  txDangerHide: 'HIDE DANGER',
  txHoldB: 'HOLD B: FAST',
  // [teach] begin -- where and how to catch (RULES.md "Teaching the catch"): the world map's WILD POKeMON box, the BAG's Poke Balls
  wildChance: 'ON ARRIVAL {n}%',
  wildHint: 'WEAKEN, THEN THROW',
  ballHint: 'IN A WILD BATTLE: ITEM OR THROW',   // (integration) balls are listed under ITEM too ([ballblock])
  owWildHint: 'CATCH THEM ON THE WORLD MAP',
  owWildHintGrass: 'MEET THEM IN TALL GRASS',   // (integration) the overworld box with ENCOUNTERS on: the ROM's wild encounters on this map
  owWildHintCave: 'MEET THEM WALKING HERE',    // ...on a dungeon map (every floor tile rolls)
  cNoBall: 'NO BALLS',
  cNoWild: 'NO WILD ONES',
  cTooFar: 'WITHIN 2 CELLS',
  // [teach] end
  // [catch] begin -- catching (RULES.md "Catching"): the THROW row, the catch forecast, the catches screen, the PC box
  cThrow: 'THROW',
  cCatch: 'CATCH',
  cPct: '{n}%',
  cUnder1: 'UNDER 1%',
  cSure: 'SURE',
  cTimes: 'x{a}.{b}',
  cPlus: '+{n}%',
  cBall: 'BALL',
  cStatus: 'STATUS',
  cPin: 'PIN',
  cTrainerMon: 'A TRAINER',
  cBarred: 'CANNOT BE CAUGHT',
  cNoCatch: 'OUT OF REACH',
  cNoReach: 'NO POK{E}MON 1-2 TILES AWAY TO THROW AT.',   // [ballblock] a greyed ball in the ITEM list
  cHintWild: 'BALLS: ITEM OR THROW. WILD POK{E}MON ONLY, 1-2 TILES AWAY.',   // [ballblock] the hint at a wild battle's start while nothing is caught yet (model.js)
  cCaught: 'CAUGHT',
  cToParty: 'TO PARTY',
  cToBox: 'TO BOX',
  cNickname: 'NICKNAME?',
  cNickAsk: 'GIVE A NICKNAME?',
  cBox: 'BOX',
  cBoxCount: 'BOX {a}/{b}',
  cBoxEmpty: 'THE BOX IS EMPTY',
  cBoxFull: 'THE BOX IS FULL',
  cPartyLast: 'THE LAST ONE STAYS',
  cPartyFull: 'THE PARTY IS FULL',
  cWithdrawAsk: 'WITHDRAW?',     // [catch-fix] the PC asks before a move
  cDepositAsk: 'DEPOSIT?',
  cSwapAsk: 'SWAP?',
  // [catch] end
  // [mart] begin -- the POKe MART row of a town's menu (the shop's own words are the ROM's: mart.js SHOP_TEXT)
  mart: 'POK{E} MART',
  // [mart] end
  // [cx:words] begin -- charge time and rescue (rule features 'charge', 'rescue'); move and species names beside them are the ROM's
  cxRescue: 'RESCUE',
  cxDrop: 'DROP',
  cxCanHit: 'CAN HIT',
  cxNoReach: 'OUT OF REACH',
  cxTimes: 'x{n}',
  cxNextTurn: 'STRIKES NEXT TURN',
  cxRecharge: 'THEN RECHARGES',
  cxCharge: 'CHARGE',
  cxCarrying: 'CARRYING',
  // [cx:words] end
  // [ctrlhelp] begin -- the key hints drawn in the picture on a keyboard (ctrlhelp.js): {K} is the BOUND key's label (input.glyph, so a rebinding
  // shows), filled by keyWord(); the once-only title note points at the header's Controls button
  kbMenu: '{K}: MENU',
  kbNext: '{K}: NEXT',
  kbChoose: '{K}: CHOOSE',
  ctlNote: 'CONTROLS: THE BUTTON AT THE TOP',
  // [ctrlhelp] end
  // (teachy) begin -- the TEACHY TV / HOW TO PLAY screen (RULES.md "The Teachy TV and HOW TO PLAY") and the first-ball hint
  tvHowTo: 'HOW TO PLAY',            // the world map's menu row where the run has no TEACHY TV (Johto; Kanto before the old man's gift)
  tvSite: 'SITE GUIDE',              // the heading over the site's own programs in the TEACHY TV's list
  tvPage: 'SITE GUIDE {a}/{b}',      // a site page's number, beside its title
  tvKeys: 'A: WATCH   B: BACK',
  tvUse: 'USE',                      // the BAG's tag on the TEACHY TV (A watches it)
  tvSiteNote: 'NOT IN THE GAME: THIS SITE\'S RULES',
  tipTv: 'SITE TIP: TEACHY TV: HOW TO CATCH',     // the first-ball hint (site text: SITE TIP, never a ROM character's line; 174 px of the box's 204)
  tipHowTo: 'SITE TIP: HOW TO PLAY: HOW TO CATCH',  // (183 px) no TEACHY TV yet (Kanto before the old man), or Johto
  ow_howto: 'HOW TO PLAY',
  ...guideWords(),
  // (teachy) end
  // (dex) begin -- THE POKeDEX (dex.js, RULES.md "The Pokedex"): the menu rows, its orders (FireRed's and Ruby / Sapphire's mode names), its labels
  dex: 'POK{E}DEX',
  ow_dex: 'POK{E}DEX',
  card: 'TRAINER CARD',                // (card)
  ow_card: 'TRAINER CARD',
  ow_gear: 'POK{E}GEAR',                 // (gear) the START menu's Pokégear row (the ROM's own row is mixed case: the menu's other rows are capitals)
  dexnavUnseen: '?',                     // (dexnav) a Pokemon of the place not seen yet (the ROM draws a question-mark picture)
  cardDex: 'POK{E}DEX {n}',
  cardKeys: 'B: BACK',
  // (pc) THE PC's boxes: the screen's two buttons (pictures in the ROM, not text), its keys, a level, the NAME entry's title (RULES.md "The PC")
  pcParty: 'PARTY POK{E}MON', pcClose: 'CLOSE BOX', pcKeys: 'L R: BOX', pcLv: 'Lv{a}', pcBoxName: 'BOX NAME?',
  // (daycare) the node menu's DAY-CARE row (RULES.md "The Day Care"; the house's sign: every other word there is the ROM's own)
  dayCare: 'DAY-CARE',
  nameRater: 'NAME RATER', moveDeleter: 'MOVE DELETER',   // (services) the two houses' rows
  // (friend) the node menu's row for the friendship rater (RULES.md "Friendship"; the rater's words are the ROM's own)
  friendRow: 'FRIENDSHIP',
  dexSeen: 'SEEN {n}',
  dexOwn: 'OWN {n}',
  dexMode_num: 'NUMERICAL MODE',
  dexMode_az: 'A TO Z MODE',
  dexMode_type: 'TYPE MODE',
  dexMode_heavy: 'HEAVIEST MODE',
  dexMode_light: 'LIGHTEST MODE',
  dexMode_tall: 'TALLEST MODE',
  dexMode_small: 'SMALLEST MODE',
  dexKeys: 'A: OPEN  B: BACK',
  dexKeys2: 'SELECT: ORDER',
  dexKeysInfo: 'A: CRY  {LEFT}{RIGHT}: AREA  {UP}{DOWN}: NEXT',
  dexKeysArea: '{LEFT}{RIGHT}: INFO  {UP}{DOWN}: NEXT  B: BACK',
  dexNoneSeen: 'NONE SEEN YET',
  dexNoneOwn: 'NONE CAUGHT YET',
  dexNo: 'No.',
  dexHt: 'HT',
  dexWt: 'WT',
  dexLbs: 'lbs.',
  dexArea: 'FOUND IN {n} PLACES',
  dexAreaUnknown: 'AREA UNKNOWN',
  dexInfo: 'INFO',
  dexAreaTab: 'AREA',
  dexTypeKeys: 'L / R: TYPE',
  // (dex) end
});

/** THE PAGE'S OWN WORDS AROUND THE PICTURE (DOM text, not drawn on the picture): the keys list (ctrlhelp.js), the Controls panel's guide and row names,
 *  the touch pad's names. The keys in them come from the live bindings (input.glyph), so a rebinding shows. */
export const HINTS = Object.freeze({
  // the Controls panel rows, named for what they do HERE (the shared panel names them for the Arena: Previous tab, Filter ...)
  // the page's own keys (pcfull.js: not game actions, so the Controls panel lists them instead of offering a row to rebind) and the volume key's toast
  page: Object.freeze({ keys: 'Page keys: F fullscreen (Esc leaves it) \u00b7 Minus / Equals: volume down / up \u00b7 O mute. A key you bind to a game action stays that action\'s.', volume: 'Volume {P}%', muted: ' (muted: O)' }),
  ctl: Object.freeze({ x: 'Unit stats (INFO)', y: 'Not used', l: 'Next ready unit', r: 'Unit stats / next ready unit', start: 'Menu', select: 'Chronicle / foes\' reach', a: 'Choose / talk', b: 'Back (hold: faster)' }),
  // THE TOUCH-CONTROLS EDITOR (js/padlayout.js): page UI over the picture, never drawn on it. {N} = a control's name, {O} = portrait / landscape.
  padEdit: Object.freeze({
    open: 'Edit touch controls',
    openHelp: 'Move and resize the on-screen buttons, make them more see-through, and move the picture. Each way you hold the phone keeps its own layout. Shortcut: hold an empty spot beside the buttons.',
    title: 'Edit controls ({O})', portrait: 'portrait', landscape: 'landscape',
    help: 'Drag a button to move it. Drag its round corner, pinch it, or use Size to resize it.',
    selected: '{N}', none: 'Tap a button to choose it',
    size: 'Size', allSize: 'All sizes', opacity: 'Opacity',
    picture: 'Picture', top: 'Top', middle: 'Middle', bottom: 'Bottom', snap: 'Snap',
    fold: 'Fewer', unfold: 'More', dock: 'Move panel', reset: 'Reset', cancel: 'Cancel', done: 'Done',
    nudged: 'No room there: {N} moved to the nearest free spot.', putBack: 'No free spot for {N}: put back.', tooBig: 'No room for that size.',
    resetDone: 'Back to the standard layout for {O}. Done keeps it.',
    hide: 'Hide', show: 'Show', hidden: 'hidden', hiddenMsg: '{N} is hidden. Tap its dotted box here and Show to bring it back.', shownMsg: '{N} is shown again.',
    names: Object.freeze({ dpad: 'D-pad', a: 'A', b: 'B', l: 'L', r: 'R STATS', menu: 'MENU', info: 'INFO', picture: 'Picture' }),
  }),
  // THE KEYS LIST (ctrlhelp.js; boot.js paints it beside the picture on a PC, under it otherwise): one action a line, per screen, in the words of the
  // device class in use. A row is [keys, words]: keys is an action ('a', 'start' ...), 'move' (the four directions), 'updown' or 'lr' (two of them).
  help: Object.freeze({
    hide: 'Hide', show: 'Keys', hideLabel: 'Hide the keys list', showLabel: 'Show the keys list',
    head: Object.freeze({ keyboard: 'Keys', gamepad: 'Controller', touch: 'Touch' }),
    screens: Object.freeze({ walk: 'Story mode', scene: 'Story: talking', text: 'Reading', menu: 'Menus', world: 'World map', battle: 'Battle', lost: 'Battle lost', lobby: 'Versus', vsbattle: 'Versus battle', slots: 'Slot machine', safari: 'Safari battle' }),
    rows: Object.freeze({
      walk: [['move', 'Walk'], ['a', 'Talk / check'], ['start', 'Menu: party, save, map'], ['select', 'Chronicle'], ['b', 'Hold: run']],
      scene: [['a', 'Next'], ['b', 'Hold: faster'], ['updown', 'Pick an answer'], ['start', 'Skip the scene']],
      text: [['a', 'Next']],
      menu: [['move', 'Move the cursor'], ['a', 'Choose'], ['b', 'Back']],
      world: [['move', 'Move the cursor'], ['a', 'Go / choose'], ['b', 'Back'], ['select', 'Bag']],
      battle: [['move', 'Move the cursor'], ['a', 'Select a unit / act'], ['b', 'Back (hold: faster)'], ['start', 'Map menu: END TURN'], ['l', 'Next ready unit'], ['r', 'Unit stats'], ['select', 'All foes\' reach']],
      lost: [['a', 'Next / choose'], ['updown', 'RETRY or BACK']],
      lobby: [['move', 'Move'], ['a', 'Choose'], ['b', 'Back'], ['lr', 'Squad page'], ['start', 'READY']],
      vsbattle: [['move', 'Move the cursor'], ['a', 'Select a unit / act'], ['b', 'Back'], ['start', 'END TURN / FORFEIT'], ['l', 'Next ready unit'], ['r', 'Unit stats']],
      slots: [['down', 'Bet a coin (up to 3)'], ['a', 'Spin, then stop each reel'], ['right', 'The payouts'], ['b', 'Quit']],
      safari: [['move', 'BALL, BAIT, ROCK or RUN'], ['a', 'Choose / next'], ['b', 'Next']],
    }),
    // touch has no keys: the same screens in taps (the pad's buttons by their own names)
    touch: Object.freeze({
      walk: [['move', 'D-pad: walk'], ['a', 'A: talk / check'], ['start', 'MENU: party, save, map'], ['b', 'Hold B: run']],
      scene: [['a', 'A: next'], ['b', 'Hold B: faster'], ['start', 'MENU: skip the scene']],
      text: [['a', 'Tap or A: next']],
      menu: [['a', 'Tap a row: choose it'], ['b', 'B: back']],
      world: [['a', 'Tap a place: go there'], ['b', 'B: back']],
      battle: [['a', 'Tap a unit: choose it'], ['r', 'Hold a unit: its stats'], ['move', 'Drag the map: look around'], ['start', 'MENU: map menu, END TURN']],
      lost: [['a', 'Tap: next, then RETRY or BACK']],
      lobby: [['a', 'Tap a row: choose it'], ['lr', 'Tap the page name: next squad page']],
      vsbattle: [['a', 'Tap a unit: choose it'], ['start', 'MENU: END TURN / FORFEIT']],
      slots: [['down', 'D-pad down: bet a coin'], ['a', 'A: spin, then stop each reel'], ['right', 'D-pad right: the payouts'], ['b', 'B: quit']],
      safari: [['move', 'D-pad: BALL, BAIT, ROCK or RUN'], ['a', 'A: choose / next']],
    }),
    // ONE fixed line under the keyboard list: the mouse never changes the list
    mouse: 'Mouse: click = choose, right-click = back, drag or wheel: look around',
    gamepadMove: 'D-pad / stick',
    gamepadDir: { up: 'D-pad up', down: 'D-pad down', left: 'D-pad left', right: 'D-pad right' },
  }),
  // THE CONTROLS PANEL'S GUIDE (boot.js, above the rebinding table): every control, what it does IN THIS GAME, grouped
  guide: Object.freeze({
    title: 'What each button does',
    cols: Object.freeze(['Keyboard', 'Controller', 'Touch', 'What it does']),
    groups: Object.freeze([
      ['Moving', [['move', 'Walk in story mode; move the cursor in menus and battle'], ['b', 'Hold while walking: run']]],
      ['Choosing', [['a', 'Confirm, talk, select a unit'], ['b', 'Back / cancel; hold to speed up text and the enemy turn']]],
      ['Menus', [['start', 'The menu: the field menu in story mode (party, save, map), the map menu in battle (END TURN); skips a story scene'], ['select', 'Story mode: the Chronicle. Battle: all foes\' reach']]],
      ['Battle', [['l', 'Next ready unit (in the forecast: the other moves)'], ['r', 'The stats of the unit under the cursor (an empty cell: next ready unit)'], ['x', 'INFO: a unit\'s stats'], ['y', 'Not used']]],
      ['Sound & screen', [['page:mute', 'Mute / unmute'], ['page:vol', 'Volume down / up'], ['page:full', 'Fullscreen']]],
    ]),
    touch: Object.freeze({ move: 'D-pad', a: 'A', b: 'B', start: 'MENU', select: '', l: 'L', r: 'R STATS', x: 'INFO', y: '', 'page:mute': 'speaker', 'page:vol': 'speaker', 'page:full': 'corner button' }),
    mouse: 'Mouse: click = A, right-click = B, drag or the wheel looks around the battle map, hold the button on a unit for its stats.',
    rebind: 'The keys follow your changes in the table below.',
  }),
  // THE TOUCH PAD'S NAMES (aria-label and title of each pad button): each starts with the word on the button
  pad: Object.freeze({
    start: 'MENU: the menu (story mode: party, save, map; battle: the map menu, END TURN)', l: 'L: next ready unit', x: 'INFO: a unit\'s stats',
    r: 'R STATS: the stats of the unit under the cursor', a: 'A: confirm, talk, select a unit', b: 'B: back (hold: faster)',
    up: 'Up', down: 'Down', left: 'Left', right: 'Right',
  }),
});

/** THE DEBUG REPORT's page words (the Controls panel's button, the fullscreen corner button and the PC fullscreen overlay's `corner`, the report window: debug_ui.js). Page chrome, not the
 *  picture: they are never drawn in the ROM font. {name} is the file name. */
export const DEBUG = Object.freeze({
  button: 'Debug report',
  corner: 'Debug',
  tip: 'Save a debug report file (the game, this battle, the errors) to send to the developer. Nothing is sent anywhere.',
  saved: 'Saved as {name} (in your downloads). Nothing was sent anywhere. Copy it to paste it to the developer:',
  refused: 'The browser refused the download. Nothing was sent anywhere. Copy the report to paste it to the developer:',
});

const used = new Set();

/** The game's version as the title draws it: 'v' + GAME_VERSION (js/version.js), through the ledger. */
export function versionLabel() { const [a, b, c] = VERSION_PARTS; return word('version', { a, b, c }); }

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

/** KEY_LABEL: what a {K} hole may hold -- a key's label in the ROM font's letters (input.glyph: 'P', 'ENTER', 'PAGE UP', 'NUM ENTER'). */
export const KEY_LABEL = /^[A-Z0-9][A-Z0-9 ]{0,9}$/;
/** A ledger word with its key hole filled: keyWord('kbMenu', 'P') -> 'P: MENU'. The label is upper-cased; one the ROM font cannot set (a symbol key)
 *  or that is too long gives null, and the caller draws no hint. */
export function keyWord(key, label) {
  if (!Object.prototype.hasOwnProperty.call(WORDS, key) || WORDS[key].indexOf('{K}') < 0) throw new Error('words.js: no key word ' + key);
  const k = String(label || '').toUpperCase();
  if (!KEY_LABEL.test(k)) return null;
  used.add(key);
  return WORDS[key].replace('{K}', k);
}

/** The ledger keys drawn since the last reset (sorted). */
export function fallbacks() { return [...used].sort(); }
export function resetFallbacks() { used.clear(); }

/** Does a drawn string come from the ledger? (any key, holes as digits). Used by the rule audit. */
export function isLedgerText(s) {
  for (const v of Object.values(WORDS)) {
    const re = new RegExp('^' + v.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&').replace(/\\\{[a-z]\\\}/g, '-?[0-9]+').replace(/\\\{K\\\}/g, '[A-Z0-9][A-Z0-9 ]{0,9}') + '$');
    if (re.test(s)) return true;
  }
  return false;
}
