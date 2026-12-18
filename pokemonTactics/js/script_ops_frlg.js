// pokemonTactics/js/script_ops_frlg.js -- THE FIRERED EVENT-SCRIPT COMMAND SET (Pokemon Ultra Violet, a FireRed US 1.0 hack): the per-engine table the
// story VM (script_vm.js) runs the ROM's own scripts with. It satisfies story_contract.js OpsTable.
//
//   import { OPS_FRLG } from './script_ops_frlg.js';
//   OPS_FRLG.len(rom, pc) -> bytes of the command at pc (-1: an opcode this table does not have)
//   OPS_FRLG.args(rom, pc) -> { op, name, a: [arguments], next }   (pointers are FILE offsets, -1 for none)
//   OPS_FRLG.movement(code) -> { kind, dir, frames, emote? }       one movement-script byte (applymovement)
//   OPS_FRLG.trainerbattle(rom, pc) -> { type, trainer, local, intro, defeat, cont, notEnough, next }
//
// WHERE EACH NUMBER COMES FROM:
//   - the command list (opcode -> name + argument layout, 0x00-0xD5): the pokefirered decomp's asm/macros/event.inc order, the table every FireRed
//     script is assembled with; MEASURED on this ROM: every script reachable from every map's object / coord / bg / map-script entry (3,063 entry
//     points, 26,117 commands) decodes with it with 0 unknown opcodes and 0 stops (tools/pokemonTactics_story_vm_test.mjs re-measures it).
//     The ROM's own gScriptCmdTable is at 0x15F9B4 (214 entries, code references at 0x69A9C / 0x69B1C / 0x69B78): the test checks the count.
//   - gStdScripts 0x160450 (10 entries; index 2 = the NPC message box, 4 = the plain message box, 5 = the yes/no box; checked byte for byte by the test).
//   - the new-game map-flag script 0x1A6481 (49 setflag commands and a setvar; its only code reference is at 0x54B6C, the new-game routine's literal
//     pool -- INFERRED from that one reference: it is what sets FLAG_HIDE_OAK_IN_HIS_LAB (0x2B) and FLAG_HIDE_OAK_IN_PALLET_TOWN (0x2C) at a new game).
//   - the movement codes: pokefirered's MOVEMENT_ACTION_* list as I recall it, INFERRED; the codes the Kanto beats use are checked by the beat test
//     (Oak's walks end on the tiles the scripts then use: the lab door 16,13 and the lab's 6,3).
//   - trainerbattle: FireRed's variable-length command (type u8, trainer u16, local u16, then 1-4 pointers by type: pokefirered
//     src/battle_setup.c's per-type layouts; type 9 = the early rival, a defeat and a victory text).
//   - the trainer flags: FireRed's TRAINER_FLAGS_START 0x500 (INFERRED from the decomp; the stage-clear hook sets 0x500 + trainer id).
// NOTHING ROM-DERIVED IS WRITTEN HERE: opcodes, layouts and addresses only. Pure ES module.

import { FIELD_FX } from './field_fx.js';
import { TRADE_ROM } from './trade.js';   // (trade)
import { SLOT_ROM } from './slots.js';     // (slots)
import { SAFARI_ROM } from './safari.js';   // (safari)

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };

// argument layout letters: b u8, h u16, w u32, s script pointer, t text pointer, m movement pointer, p other pointer, W = warp (b b b h h)
const W = 'bbbhh';
const CMDS = [
  ['nop', ''], ['nop1', ''], ['end', ''], ['return', ''], ['call', 's'], ['goto', 's'], ['goto_if', 'bs'], ['call_if', 'bs'],
  ['gotostd', 'b'], ['callstd', 'b'], ['gotostd_if', 'bb'], ['callstd_if', 'bb'], ['returnram', ''], ['endram', ''], ['setmysteryeventstatus', 'b'], ['loadword', 'bt'],
  ['loadbyte', 'bb'], ['setptr', 'bw'], ['loadbytefromptr', 'bw'], ['setptrbyte', 'bw'], ['copylocal', 'bb'], ['copybyte', 'ww'], ['setvar', 'hh'], ['addvar', 'hh'],
  ['subvar', 'hh'], ['copyvar', 'hh'], ['setorcopyvar', 'hh'], ['compare_local_to_local', 'bb'], ['compare_local_to_value', 'bb'], ['compare_local_to_ptr', 'bw'], ['compare_ptr_to_local', 'wb'], ['compare_ptr_to_value', 'wb'],
  ['compare_ptr_to_ptr', 'ww'], ['compare_var_to_value', 'hh'], ['compare_var_to_var', 'hh'], ['callnative', 'w'], ['gotonative', 'w'], ['special', 'h'], ['specialvar', 'hh'], ['waitstate', ''],
  ['delay', 'h'], ['setflag', 'h'], ['clearflag', 'h'], ['checkflag', 'h'], ['initclock', 'hh'], ['dotimebasedevents', ''], ['gettime', ''], ['playse', 'h'],
  ['waitse', ''], ['playfanfare', 'h'], ['waitfanfare', ''], ['playbgm', 'hb'], ['savebgm', 'h'], ['fadedefaultbgm', ''], ['fadenewbgm', 'h'], ['fadeoutbgm', 'b'],
  ['fadeinbgm', 'b'], ['warp', W], ['warpsilent', W], ['warpdoor', W], ['warphole', 'bb'], ['warpteleport', W], ['setwarp', W], ['setdynamicwarp', W],
  ['setdivewarp', W], ['setholewarp', W], ['getplayerxy', 'hh'], ['getpartysize', ''], ['additem', 'hh'], ['removeitem', 'hh'], ['checkitemspace', 'hh'], ['checkitem', 'hh'],
  ['checkitemtype', 'h'], ['addpcitem', 'hh'], ['checkpcitem', 'hh'], ['adddecoration', 'h'], ['removedecoration', 'h'], ['checkdecor', 'h'], ['checkdecorspace', 'h'], ['applymovement', 'hm'],
  ['applymovementat', 'hmbb'], ['waitmovement', 'h'], ['waitmovementat', 'hbb'], ['removeobject', 'h'], ['removeobjectat', 'hbb'], ['addobject', 'h'], ['addobjectat', 'hbb'], ['setobjectxy', 'hhh'],
  ['showobjectat', 'hbb'], ['hideobjectat', 'hbb'], ['faceplayer', ''], ['turnobject', 'hb'], ['trainerbattle', 'TB'], ['dotrainerbattle', ''], ['gotopostbattlescript', ''], ['gotobeatenscript', ''],
  ['checktrainerflag', 'h'], ['settrainerflag', 'h'], ['cleartrainerflag', 'h'], ['setobjectxyperm', 'hhh'], ['moveobjectoffscreen', 'h'], ['setobjectmovementtype', 'hb'], ['waitmessage', ''], ['message', 't'],
  ['closemessage', ''], ['lockall', ''], ['lock', ''], ['releaseall', ''], ['release', ''], ['waitbuttonpress', ''], ['yesnobox', 'bb'], ['multichoice', 'bbbb'],
  ['multichoicedefault', 'bbbbb'], ['multichoicegrid', 'bbbbb'], ['drawbox', ''], ['erasebox', 'bbbb'], ['drawboxtext', 'bbbb'], ['showmonpic', 'hbb'], ['hidemonpic', ''], ['showcontestpainting', 'b'],
  ['braillemessage', 'p'], ['givemon', 'hbhwwb'], ['giveegg', 'h'], ['setmonmove', 'bbh'], ['checkpartymove', 'h'], ['bufferspeciesname', 'bh'], ['bufferleadmonspeciesname', 'b'], ['bufferpartymonnick', 'bh'],
  ['bufferitemname', 'bh'], ['bufferdecorationname', 'bh'], ['buffermovename', 'bh'], ['buffernumberstring', 'bh'], ['bufferstdstring', 'bh'], ['bufferstring', 'bt'], ['pokemart', 'p'], ['pokemartdecoration', 'p'],
  ['pokemartdecoration2', 'p'], ['playslotmachine', 'h'], ['setberrytree', 'bbb'], ['choosecontestmon', ''], ['startcontest', ''], ['showcontestresults', ''], ['contestlinktransfer', ''], ['random', 'h'],
  ['addmoney', 'wb'], ['removemoney', 'wb'], ['checkmoney', 'wb'], ['showmoneybox', 'bbb'], ['hidemoneybox', ''], ['updatemoneybox', 'bbb'], ['getpokenewsactive', 'h'], ['fadescreen', 'b'],
  ['fadescreenspeed', 'bb'], ['setflashlevel', 'h'], ['animateflash', 'b'], ['messageautoscroll', 't'], ['dofieldeffect', 'h'], ['setfieldeffectargument', 'bh'], ['waitfieldeffect', 'h'], ['setrespawn', 'h'],
  ['checkplayergender', ''], ['playmoncry', 'hh'], ['setmetatile', 'hhhh'], ['resetweather', ''], ['setweather', 'h'], ['doweather', ''], ['setstepcallback', 'b'], ['setmaplayoutindex', 'h'],
  ['setobjectsubpriority', 'hbb'], ['resetobjectsubpriority', 'hbb'], ['createvobject', 'bbhhbb'], ['turnvobject', 'bb'], ['opendoor', 'hh'], ['closedoor', 'hh'], ['waitdooranim', ''], ['setdooropen', 'hh'],
  ['setdoorclosed', 'hh'], ['addelevmenuitem', 'bhhh'], ['showelevmenu', ''], ['checkcoins', 'h'], ['addcoins', 'h'], ['removecoins', 'h'], ['setwildbattle', 'hbh'], ['dowildbattle', ''],
  ['setvaddress', 'w'], ['vgoto', 'w'], ['vcall', 'w'], ['vgoto_if', 'bw'], ['vcall_if', 'bw'], ['vmessage', 'w'], ['vbuffermessage', 'w'], ['vbufferstring', 'bw'],
  ['showcoinsbox', 'bb'], ['hidecoinsbox', 'bb'], ['updatecoinsbox', 'bb'], ['incrementgamestat', 'b'], ['setescapewarp', W], ['waitmoncry', ''], ['bufferboxname', 'bh'], ['textcolor', 'b'],
  ['loadhelp', 'p'], ['unloadhelp', ''], ['signmsg', ''], ['normalmsg', ''], ['comparehiddenvar', 'bw'], ['setmodernfatefulencounter', 'h'], ['checkmodernfatefulencounter', 'h'], ['trywondercardscript', ''],
  ['setworldmapflag', 'h'], ['warpspinenter', W], ['setmonmetlocation', 'hb'], ['getbraillestringwidth', 'p'], ['bufferitemnameplural', 'bhh'], ['nop_d5', ''],
];
/** The commands that end a run of straight-line code (nothing follows them on the same path). */
const TERMINAL = new Set(['end', 'return', 'goto', 'gotostd', 'returnram', 'endram', 'gotopostbattlescript', 'gotobeatenscript', 'vgoto', 'gotonative']);
/** FireRed trainerbattle: the pointers each battle type carries after (type u8, trainer u16, local u16): pokefirered src/battle_setup.c. */
const TB_PTRS = Object.freeze({ 0: ['intro', 'defeat'], 1: ['intro', 'defeat', 'cont'], 2: ['intro', 'defeat', 'cont'], 3: ['defeat'], 4: ['intro', 'defeat', 'notEnough'],
  5: ['intro', 'defeat'], 6: ['intro', 'defeat', 'notEnough', 'cont'], 7: ['intro', 'defeat', 'notEnough'], 8: ['intro', 'defeat', 'notEnough', 'cont'], 9: ['defeat', 'victory'] });

function trainerbattle(rom, pc) {
  const type = rom[pc + 1], names = TB_PTRS[type] || TB_PTRS[0];
  const out = { type, trainer: u16(rom, pc + 2), local: u16(rom, pc + 4), intro: -1, defeat: -1, cont: -1, notEnough: -1, victory: -1 };
  names.forEach((k, i) => { out[k] = ptrOf(rom, pc + 6 + 4 * i); });
  out.next = pc + 6 + 4 * names.length;
  return out;
}
function args(rom, pc) {
  const op = rom[pc], d = CMDS[op];
  if (!d) return null;
  if (d[1] === 'TB') { const t = trainerbattle(rom, pc); return { op, name: d[0], a: [t], next: t.next }; }
  let q = pc + 1;
  const a = [];
  for (const k of d[1]) {
    if (k === 'b') { a.push(rom[q]); q += 1; } else if (k === 'h') { a.push(u16(rom, q)); q += 2; } else if (k === 'w') { a.push(u32(rom, q)); q += 4; } else { a.push(ptrOf(rom, q)); q += 4; }
  }
  return { op, name: d[0], a, next: q };
}
function len(rom, pc) { const r = args(rom, pc); return r ? r.next - pc : -1; }

/* ---- movement codes (applymovement) ---- */
const DIRS = ['down', 'up', 'left', 'right'];
const MOVE = new Map();
const span = (from, kind, extra) => DIRS.forEach((dir, i) => MOVE.set(from + i, { kind, dir, ...extra }));
span(0x00, 'face', { frames: 1 }); span(0x04, 'face', { frames: 1 });
span(0x08, 'walk', { frames: 64, tiles: 1 }); span(0x0c, 'walk', { frames: 32, tiles: 1 }); span(0x10, 'walk', { frames: 16, tiles: 1 });
span(0x14, 'jump', { frames: 32, tiles: 2 });
[[0x18, 1], [0x19, 2], [0x1a, 4], [0x1b, 8], [0x1c, 16]].forEach(([c, n]) => MOVE.set(c, { kind: 'delay', frames: n }));
span(0x1d, 'walk', { frames: 8, tiles: 1 });
span(0x21, 'inplace', { frames: 32 }); span(0x25, 'inplace', { frames: 16 }); span(0x29, 'inplace', { frames: 8 }); span(0x2d, 'inplace', { frames: 4 });
span(0x31, 'walk', { frames: 4, tiles: 1 }); span(0x35, 'slide', { frames: 8, tiles: 1 }); span(0x39, 'walk', { frames: 8, tiles: 1 }); span(0x3d, 'walk', { frames: 16, tiles: 1 });
MOVE.set(0x60, { kind: 'hide', frames: 1 }); MOVE.set(0x61, { kind: 'show', frames: 1 });
MOVE.set(0x62, { kind: 'emote', emote: '!', frames: 48 }); MOVE.set(0x63, { kind: 'emote', emote: '?', frames: 48 }); MOVE.set(0x64, { kind: 'emote', emote: 'x', frames: 48 });
MOVE.set(0x65, { kind: 'emote', emote: '!!', frames: 48 }); MOVE.set(0x66, { kind: 'emote', emote: 'smile', frames: 48 });
MOVE.set(0xfe, { kind: 'end', frames: 0 });
/** One movement byte -> { kind: walk | face | inplace | jump | slide | delay | emote | hide | show | end | noop, dir?, frames, tiles?, emote? }. A code
 *  this list does not name is a one-frame no-op (story_vm test lists the codes the beats use, so an unnamed one on the beat path is seen). */
function movement(code) { return MOVE.get(code) || { kind: 'noop', frames: 1, code }; }

export const OPS_FRLG = Object.freeze({
  engine: 'frlg',
  count: CMDS.length,
  name: (op) => (CMDS[op] ? CMDS[op][0] : null),
  len, args, movement, trainerbattle,
  terminal: (name) => TERMINAL.has(name),
  stdScripts: 0x160450, stdCount: 10,
  cmdTable: 0x15f9b4, cmdTableCount: 214,
  /** (teachy) checkitemtype's answer: the item's bag pocket, byte +26 of the ROM's 44-byte item record (the table rom_frlg.js FRLG.items reads:
   *  0x3DB028, 375 items; pocket 1 ITEMS, 2 KEY ITEMS, 3 POKe BALLS, 4 TM CASE, 5 BERRY POUCH -- the layout and numbers INFERRED from pokefirered;
   *  checked on this ROM by tools/pokemonTactics_teachy_test.mjs: the old man's gift prints KEY ITEMS POCKET, Oak's balls POKe BALLS POCKET) */
  itemPocket: (b, id) => (id > 0 && id < 375 ? b[0x3db028 + id * 44 + 26] : 0),
  newGame: 0x1a6481,
  trainerFlag: (id) => 0x500 + id,
  /** The text buffer codes: {FD}{01} the player, {FD}{02..04} STR_VAR_1..3, {FD}{06} the rival; 0xFA scroll, 0xFB new box, 0xFE new line, 0xFC xx a
   *  control code (EXT_LEN its length), 0xFF the end. */
  textCodes: Object.freeze({ player: 1, str1: 2, str2: 3, str3: 4, rival: 6, scroll: 0xfa, box: 0xfb, line: 0xfe, ext: 0xfc, buf: 0xfd, end: 0xff,
    extLen: Object.freeze([1, 2, 2, 2, 4, 2, 2, 1, 2, 1, 1, 3, 2, 2, 2, 1, 3, 2, 2, 2, 2, 1, 1, 1, 1]) }),
  /** Map header: +8 the map-scripts table ({u8 type, ptr}; types 2 and 4 are {u16 var, u16 value, ptr} tables ending at var 0). */
  mapScriptsAt: 8,
  mapGroups: 0x72af04,                         // gMapGroups (world_frlg.js FW.mapGroups: the hack's table)
  /** The specials the beat path calls, by meaning (the rest return 0 and are reported once): 0x00 HealPlayerParty and 0x9E the nickname screen are
   *  pokefirered's gSpecials order (INFERRED); 0xD4 is read by Oak's later Pokedex check into 0x8005 / 0x8006 (meaning INFERRED: the Pokedex count). */
  specials: Object.freeze({ 0x00: 'heal', 0x9e: 'nickname', 0xd4: 'dexCount', 0x174: 'none', 0x16f: 'none', 0x9d: 'catchDemo' /* [teach] */,
    // [story:legend] 0x138 StartLegendaryBattle and 0xB4 GetBattleOutcome (pokefirered gSpecials order, INFERRED; both read in the ROM's own legendary
    // scripts: setwildbattle, special 0x138, waitstate, specialvar VAR_RESULT 0xB4, then B_OUTCOME_WON == 1 sets the gone flag)
    0x138: 'legendaryBattle', 0xb4: 'battleOutcome',
    // [story:full-2] the Kanto story's middle (meanings INFERRED from the ROM scripts that call them): 0x156 the Pokemon Tower ghost's battle (after
    // setwildbattle; VAR_RESULT 0 = the spirit calmed, read by the script after waitstate), 0x15B Vermilion Gym's trash-can switches (writes 0x8004 /
    // 0x8005, which the gym copies to 0x4000 / 0x4001 and compares with each can's number 1..15), 0x187 / 0x188 the quest-log hooks around field
    // actions (0x187 answers in VAR_RESULT: 2 = a quest-log replay, the script ends at once; here never), 0x8E the map redraw after setmetatile
    0x156: 'marowak', 0x15b: 'trashCans', 0x187: 'questLog', 0x188: 'none', 0x8e: 'none',
    // [story:k3] 0x17B the Seagallop ferry (DoSeagallopFerryScene: every ferry script -- Bill's to ONE ISLAND, the VERMILION man's to 4-POINTS ISLE --
    // sets the destination in 0x8006 and calls it; meaning INFERRED from that use and pokefirered's gSpecials order)
    0x17b: 'seagallop',
    // [playtest:listmenu] 0x158 ListMenu / 0x159 ReturnToListMenu (pokefirered gSpecials order, INFERRED from the ROM scripts that call them: the
    // CERULEAN badge-explainer sets 0x8004 = 0, calls 0x158, waits, reads VAR_RESULT 0..8 or 127; after each answer 0x159 shows the list again).
    // Unanswered they left VAR_RESULT at 0 and the conversation looped forever (a soft lock)
    0x158: 'listMenu', 0x159: 'listMenuAgain',
    // (trade) the in-game trades (trade.js; meanings read from the ROM's trade scripts: setvar 0x8008 = the trade, 0x8004 = it, specialvar 0xFC
    // = the species asked for, special 0x9F the party screen into 0x8004, 0xFF the species in slot 0x8005, 0xFD the trade, 0xFE its scene)
    0xfc: 'tradeInfo', 0x9f: 'choosePartyMon', 0xff: 'tradeSpecies', 0xfd: 'tradeMake', 0xfe: 'tradeScene',
    // (slots) 0x11E the machine a seat plays (read from its code at 0x0CAABC: a byte of slots.js ids, Random() % 22), into VAR_RESULT for playslotmachine
    0x11e: 'slotMachineId',
    // (safari) the SAFARI ZONE (safari.js; gSpecials 0x15FD60 read: 0xCD EnterSafariMode, 0xCE ExitSafariMode; 0x130 the entrance asks it when the
    // party is full, VAR_RESULT 1 = a PC box has room)
    0xcd: 'safariEnter', 0xce: 'safariExit', 0x130: 'boxRoom' }),
  trades: TRADE_ROM.frlg,   // (trade)
  slots: SLOT_ROM.frlg,     // (slots) the Game Corner's slot machines (playslotmachine)
  safari: SAFARI_ROM.frlg,  // (safari) the SAFARI ZONE's game
  boxText: Object.freeze({ money: 0x1b7d27, coins: 0x4162c4 }),   // (corner) the MONEY box's word, the COINS box's "{STR_VAR_1} COINS" (Ultra Violet)
  /** [playtest:listmenu] the ListMenu special's rows (pokefirered sListMenuLabels: per list, 12 text pointers, the unused ones 0): found in the hack by its
   *  first row (BOULDERBADGE .. EARTHBADGE, EXIT) and read by the code at 0xCBA68; 7 lists (badges, SILPH CO. floors, ROCKET HIDEOUT floors, the
   *  DEPT. STORE floors, the wireless lecture, BERRY POWDER, TRAINER TOWER floors). The answer is the row's index, B 127 (LIST_CANCEL) */
  listMenu: Object.freeze({ table: 0x3f5bcc, lists: 7, per: 12, caseVar: 0x8004 }),
  tmItem0: 289,                                // [story:full-2] ITEM_TM01's number; TM/HM k (the ROM's machine table order, HM01 = k 50) is item tmItem0 + k ([story:k3]: Giovanni's TM26 is 0x13A = 289 + 25)
  scopeItem: 0x167,                            // [story:full-2] the SILPH SCOPE's item number (the ghost battle's condition, pokefirered StartMarowakBattle)
  /** [story:k3] the Seagallop's spawn table ({group, num, x, y} bytes per destination, pokefirered sSeagallopSpawnLocations; found by its first entry
   *  VERMILION 3.5 and its ninth CINNABAR 3.8) and the var holding the destination */
  seagallop: Object.freeze({ table: 0x46aefc, count: 11, destVar: 0x8006 }),
  /** [story:k3] FireRed's sMultichoiceLists ({ MenuAction *list; u8 count } per list id; town.js multiRows): found in the hack by its shape -- 65
   *  entries, list 0 YES / NO, lists 44 / 45 the SEAGALLOP's island lists -- each row's text is the ROM's own */
  multichoiceLists: 0x3e04b0, multichoiceCount: 65,
  /** [story:k3] STRENGTH: the pushable boulder's object graphics id and the field flag its ROM script sets (DREAD MOUNTAIN's boulder, 0x1be11d: setflag 0x805) */
  boulderGfx: 97, strengthFlag: 0x805,
  /** [story:surf] HM03 SURF's bag id (tmItem0 + 50 TMs + 2: INFERRED from the machine order) and MB_WATERFALL (INFERRED: pokefirered metatile_behaviors.h) */
  surfItem: 341, waterfallBehavior: 0x13,
  /** [teach] THE CATCHING DEMONSTRATION: special 0x9D is the old man's tutorial battle (MEASURED on this ROM: the `special` command (0x25)'s handler
   *  loads gSpecials 0x15FD60; entry 0x9D's routine at 0x7F888 creates its Pokemon with movs r1 / movs r2 and sets battle type 0x200, pokefirered's
   *  StartOldManTutorialBattle; catch_demo.js demoMon reads the species and level from that code at run time). The battle's ROM lines (file
   *  offsets, found by decoding the battle string table at 0x3FE2xx and the intro string the code loads at 0xD7420): the wild-appeared line (B_DEF),
   *  the old man's what-will-he-do line, the item-used line (B_LAST_ITEM; table entry 0x3FE314), the caught line with {PLAY_BGM}{PAUSE} (entry
   *  0x3FE33C, the variant with no button prompt -- the one the tutorial prints: INFERRED from pokefirered). Their buffer codes: 6 the wild Pokemon,
   *  0x16 the item. The ball the old man throws: item 4 (FireRed's ITEM_POKE_BALL; the tutorial controller's constant, INFERRED). */
  catchDemo: Object.freeze({ special: 0x9d, specialCmd: 0x25, ball: 4, bufMon: 6, bufItem: 0x16, bgmCode: 0x0b,
    text: Object.freeze({ appeared: 0x3fd284, what: 0x3fe6fa, used: 0x3fd65c, gotcha: 0x3fd7c0 }) }),
  objectGfxVarBase: 240, gfxVar0: 0x4010,      // a graphics id 240..255 is the value of var 0x4010 + (id - 240) (FireRed OBJ_EVENT_GFX_VAR_0)
  counterBehavior: 0x80,                       // MB_COUNTER: talk across it (INFERRED: pokefirered metatile_behaviors.h)
  waterBehaviors: [0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x19, 0x1a],
  ledges: Object.freeze({ 0x38: 'right', 0x39: 'left', 0x3a: 'up', 0x3b: 'down' }),
  playerGfx: 0,                                // FireRed's hero walker (graphics id 0)
  /** gStdStrings: the literal-pool word of ScrCmd_bufferstdstring (cmdTable[0x54] -> 0x6BED4, pool word 0x83E06B8). The item-gift script picks the
   *  pocket's string by checkitemtype (std 0x18..0x1C: ITEMS POCKET, KEY ITEMS POCKET, POKe BALLS POCKET, TM CASE, BERRY POUCH -- read from the ROM). */
  stdStrings: 0x3e06b8, stdStringCount: 40,   // the table's 40 entries (playtest M8, v1)
  /** checkitemtype = the item record's pocket byte (+26 of the 44-byte record at rom_frlg.js FRLG.items; OAK'S PARCEL 2, POTION 1, POKe BALL 3, TM 4,
   *  berry 5 -- the five cases of the ROM's own pocket switch at 0x1A66BC) */
  itemPocket: (rom, item) => (item > 0 && item < 375 ? rom[0x3db028 + item * 44 + 26] : 0),
  fieldFx: FIELD_FX.frlg,                      // the ground field effects' ROM tables and behaviours (field_fx.js: town.js draws the grass, footprints, splashes)
  owInfoPointers: 0x741100, owInfoCount: 158,   // the graphics infos (world_frlg.js FW.owInfoPointers): +13 the tracks a person leaves (field_fx footprints)
});
export default OPS_FRLG;
