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
  next: 'NEXT',
  pageOf: '{LEFT}{a}/{b}{RIGHT}',
  ability: 'ABILITY',
  nature: 'NATURE',
  exp: 'EXP',
  toNextN: 'NEXT {n}',
  expPts: '{n}',
  pow: 'POW',
  acc: 'ACC',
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
  storyNoStage: 'NO BATTLE HERE',        // a ROM trainer with no campaign stage
  ow_chronicle: 'CHRONICLE',
  ow_party: 'PARTY',
  ow_bag: 'BAG',                         // [ow-wild] the overworld menu's BAG (Repel, Escape Rope, medicine)
  ow_save: 'SAVE',
  ow_world: 'WORLD MAP',
  ow_title: 'TITLE',
  chronEvents: 'EVENTS',
  chronLog: 'LOG',
  chronEmpty: 'NOTHING YET',
  // [story:words] end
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
});

/** THE PAGE'S OWN WORDS UNDER THE PICTURE (DOM text, not drawn on the picture): the device hint line and the Controls panel's row names. {A}-style
 *  holes take the glyph of that action on the device in use (input.glyph, so a rebinding shows); boot.js fills them. */
export const HINTS = Object.freeze({
  keys: '{A} on a unit: choose it · {A} on a foe: its range (your unit chosen: attack it) · {A} twice on an empty cell or {START}: map menu · {X} or {R}: a unit\'s stats · {L}: next ready unit · {SELECT}: all foes\' reach · in the forecast {L} / {R}: other moves · hold {B} in the enemy phase: fast',
  touch: 'tap a unit: choose it · tap a foe: its range (your unit chosen: attack it) · hold a unit: its stats · drag the map: look around · tap an empty cell twice or MENU: map menu · tap the move name in the forecast: other moves',
  mouse: 'click a unit: choose it · click a foe: its range (your unit chosen: attack it) · hold the button on a unit: its stats · drag or wheel: look around · click an empty cell twice: map menu · click the move name in the forecast: other moves',
  battle: '{A} on an empty cell or {START}: END TURN or FORFEIT · {A} on a foe: its range (your unit chosen: attack it) · {L}: next ready unit · {R}: a unit\'s stats',
  // the Controls panel rows, named for what they do HERE (the shared panel names them for the Arena: Previous tab, Filter ...)
  ctl: Object.freeze({ x: 'Unit stats (INFO)', y: 'Not used', l: 'Next ready unit', r: 'Unit stats / next ready unit', start: 'Map menu', select: 'Enemy danger zone', a: 'Choose', b: 'Back (hold: fast enemy phase)' }),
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
