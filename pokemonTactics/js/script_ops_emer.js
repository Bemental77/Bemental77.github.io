// pokemonTactics/js/script_ops_emer.js -- THE EMERALD-ENGINE EVENT-SCRIPT COMMAND SET (Pokemon SoulGold, a pokeemerald-expansion hack, game code BPEE):
// the per-engine table the story VM (script_vm.js) runs SoulGold's own scripts with. It satisfies story_contract.js OpsTable.
//
//   import { OPS_EMER } from './script_ops_emer.js';
//   OPS_EMER.len(rom, pc) / args(rom, pc) / movement(code) / trainerbattle(rom, pc)    (story_contract.js; args() steps over a callnative's inline bytes)
//
// WHERE EACH NUMBER COMES FROM:
//   - the command list 0x00-0xC6 is the one Emerald shares with FireRed (pokeemerald data/script_cmd_table.inc; script_ops_frlg.js has it); 0xC7-0xE2
//     are Emerald's own (the FireRed help / world-map / text-colour commands are no-ops there; the rotating-tile, trainer-approach, Pokenav-call and
//     white-fade-warp commands follow). MEASURED on this ROM: every script reachable from every map's object / coord / bg / map-script entry decodes with
//     this table and the callnative lengths below; the stops left are opcodes 0xE3 and up (the hack's own commands) -- the story decode test lists them
//     and fails on any new one (tools/pokemonTactics_story_johto_test.mjs).
//   - trainerbattle: the expansion's FIXED 40-byte command (opcode + the packed TrainerBattleParameter: u8 flags -- bit 0 double, bit 1 rematch, bit 2
//     play music, upper nibble the battle MODE --, u8 local id, u16 trainer, intro*, defeat*, return-script*, then trainer B's u8 / u16 / 3 pointers,
//     victory*, cannot-battle*). MEASURED: Youngster Joey's command at 0x37A794 reads trainer 322 with its intro and defeat lines; Elder Li (0x3963EC),
//     Falkner (0x3AAB3F) and the Cherrygrove rival (0x372BBE) read mode 3 (no intro: the script goes on after the battle) and the manifest's trainers.
//     The MODE numbers are Emerald's (0 single ... 8), the same as FireRed's types 0-8, so the VM's rules for them hold.
//   - gStdScripts at 0x2D0488: 11 entries (index 2 the NPC message box, 4 the plain one, 5 yes / no -- pokeemerald's order); measured: 11 ROM script
//     pointers, the 12th word is script bytes.
//   - the new-game flag script 0x317587: the longest run of setflag commands in the ROM (55, then clearflags), and its only code reference (the literal
//     pool at 0x1B76F0) -- INFERRED to be EventScript_ResetAllMapFlags, run at a new game.
//   - callnative arguments: SoulGold's callnative targets that read bytes after the command (the expansion's NATIVE commands). Their lengths are
//     INFERRED by scoring: for each target, the argument length after which the most call sites continue with a decodable command (research script
//     cnlen.mjs; 81 sites of 0x8154B81 all decode with 4). Not located in the ROM's code; a wrong one shows up as a decode stop in the test.
//   - the movement codes: pokeemerald include/constants/event_object_movement.h (MOVEMENT_ACTION_*), as recalled -- INFERRED; the Johto beat test
//     checks the walks the beats use end where the scripts then need the actors.
//   - trainer flags: this ROM's TRAINER_FLAGS_START is NOT located (the expansion moves it with its flag count), so the story keeps the trainer-beaten
//     flags in a private range above every ROM flag (0x10000 + trainer): the scripts' trainerbattle / checktrainerflag / settrainerflag all go through
//     it, so they agree with each other; a script that reads a trainer flag with plain checkflag would not see it (none on the story's path does: the
//     Johto beat test runs them).
// NOTHING ROM-DERIVED IS WRITTEN HERE: opcodes, layouts and addresses only. Pure ES module.

import { FIELD_FX } from './field_fx.js';
import { BERRY_ROM } from './berry.js';   // (berry)
import { TRADE_ROM } from './trade.js';   // (trade)
import { CONTEST_ROM } from './contest.js';   // (contest)
import { VFLIP_ROM } from './voltorb.js';   // (vflip)
import { SLOT_EMER_ROM } from './slots_emer.js';   // (slots-emer)
import { ROULETTE_ROM } from './roulette.js';   // (roulette)
import { GEAR_ROM } from './gear.js';   // (gear)
import { TROPHY_ROM } from './trophy.js';   // (trophy)
import { DEXNAV_ROM } from './dexnav.js';   // (dexnav)

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };

// argument layout letters: b u8, h u16, w u32, s script pointer, t text pointer, m movement pointer, p other pointer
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
  ['showcoinsbox', 'bb'], ['hidecoinsbox', 'bb'], ['updatecoinsbox', 'bb'], ['incrementgamestat', 'b'], ['setescapewarp', W], ['waitmoncry', ''], ['bufferboxname', 'bh'],
  // 0xC7.. Emerald's own
  ['nop1', ''], ['nop1', ''], ['nop1', ''], ['signmsg', ''], ['normalmsg', ''], ['comparehiddenvar', 'bw'], ['setmodernfatefulencounter', 'h'], ['checkmodernfatefulencounter', 'h'],
  ['trywondercardscript', ''], ['nop1', ''], ['warpspinenter', W], ['setmonmetlocation', 'hb'], ['moverotatingtileobjects', 'h'], ['turnrotatingtileobjects', ''], ['initrotatingtilepuzzle', 'h'], ['freerotatingtilepuzzle', ''],
  ['warpmossdeepgym', W], ['selectapproachingtrainer', ''], ['lockfortrainer', ''], ['closebraillemessage', ''], ['messageinstant', 't'], ['fadescreenswapbuffers', 'b'], ['buffertrainerclassname', 'bh'], ['buffertrainername', 'bh'],
  ['pokenavcall', 't'], ['warpwhitefade', W], ['buffercontestname', 'bh'], ['bufferitemnameplural', 'bhh'],
];
const TERMINAL = new Set(['end', 'return', 'goto', 'gotostd', 'returnram', 'endram', 'gotopostbattlescript', 'gotobeatenscript', 'vgoto', 'gotonative']);
export const TB_LEN = 40;

/** The expansion's packed trainerbattle (see the header): -> the contract's { type, trainer, local, intro, defeat, cont, notEnough, victory, next }. */
function trainerbattle(rom, pc) {
  const flags = rom[pc + 1], mode = flags >> 4;
  return { type: mode <= 8 ? mode : 0, double: !!(flags & 1), rematch: !!(flags & 2), local: rom[pc + 2], trainer: u16(rom, pc + 3), intro: ptrOf(rom, pc + 5), defeat: ptrOf(rom, pc + 9),
    cont: ptrOf(rom, pc + 13), trainerB: u16(rom, pc + 18), victory: ptrOf(rom, pc + 32), notEnough: ptrOf(rom, pc + 36), next: pc + TB_LEN };
}
/** callnative targets (the raw u32, Thumb bit set) -> the inline argument bytes after the command (INFERRED by scoring; see the header). */
const CALLNATIVE_ARGS = new Map([[0x8154b81, 4], [0x82330dd, 8], [0x8154ba9, 2], [0x81d182d, 12], [0x81d19c5, 11], [0x810037d, 1], [0x807e72d, 1], [0x8169c41, 1],
  [0x80bf5d1, 14]]);   // [story:parts] the two-trainer battle (u16 trainer, ptr text, u16 trainer, ptr text, u16): both ROM sites (0x2E4666, 0x3CB798) are followed by special 0x111
// [story:league] 0xA05BDC1, called before a legendary's cry (Tin Tower's Ho-Oh 0x395672 / 0x395712, Whirl Islands' Lugia): 8 inline bytes (u32 2 or 4,
// u32 0x6E). MEASURED: at both Ho-Oh sites the command 8 bytes on is playmoncry of species 250 (0xA1 FA 00), and the script then decodes to its end
CALLNATIVE_ARGS.set(0xa05bdc1, 8);
// [story:johto-2] begin -- three more callnative targets and one hack command, met on the road Falkner .. Jasmine (story.part.johto-2.json). The ROM is
// also mapped at 0x0A000000 (the GBA's second ROM wait-state mirror), so 0x0A...... targets are ROM code too. Lengths MEASURED from their call sites:
//   0x0A23393D: 4 bytes (u16 species, u16 2) -- Burned Tower B1F 0x394AB1: three calls, species 243 / 244 / 245, each followed by a decodable command;
//   0x0A13F479: 6 bytes (u16 0x8004, u16 0x039D, u16 0x8004) -- all 5 sites (the Cut tree 0x336FCE ...) go on with `dofieldeffect n` (0x9C), the
//               field-move effect; 0x0A13F395: 4 bytes (u16 0x8005, u16 0xFFFF) -- its one site (0x337126) goes on with specialvar.
CALLNATIVE_ARGS.set(0xa23393d, 4).set(0xa13f479, 6).set(0xa13f395, 4);
/** The hack's own commands past Emerald's 0xE2 that the story's road reaches (every other one still stops the scene: the decode test lists them).
 *  0xED: u16 var -- Route 34's friend scene (0x37D525) runs it right after "My grandparents found this strange egg", then compares VAR_RESULT with 2
 *  ("no space") and 1 ("sent to your PC") before "Received the Odd Egg." -- INFERRED to be the hack's give-random-egg; it runs as Emerald's `giveegg`
 *  (the VM: result 0, the Egg is the ROM's line only, as the Violet aide's Egg is). Length 3 MEASURED: the next byte decodes as callnative 0x815495D. */
// (contest) 0xE9: no argument -- the Bug-Catching Contest gate runs it right after special 0x30 (SavePlayerParty), then compares VAR_RESULT with 2
// ("The first Pokemon in your party can't battle") before "...'s Pokemon were left with the Contest Helper." -- INFERRED to keep the first
// Pokemon only (contest.js). Length 1 MEASURED: the next byte decodes as compare_var_to_value 0x800D 2 (0x39BBDC).
const HACK_CMDS = new Map([[0xed, ['giveegg', 'h']], [0xe9, ['contesthold', '']]]);
// [story:johto-2] end

// [story:parts] 0xE3, the expansion's dynmultichoice (a list whose rows are ROM strings): u16 left, u16 top, u8 ignoreBPress, u8 maxBeforeScroll,
// u8 shouldSort, u16 initialSelected, u8 callbacks, u8 argc, then argc string pointers -- 12 + 4 * argc bytes. MEASURED on this ROM: 15 commands
// after a message box, every one followed by a decodable command at that length (the Radio Director's wing choice at 0x3B85A4: 2 rows, 20 bytes)
const DYN_MULTICHOICE = 0xe3;
function dynmultichoice(rom, pc) {
  const n = rom[pc + 11], texts = [];
  for (let i = 0; i < n; i++) texts.push(ptrOf(rom, pc + 12 + 4 * i));
  return { op: DYN_MULTICHOICE, name: 'dynmultichoice', a: [u16(rom, pc + 1), u16(rom, pc + 3), rom[pc + 5], rom[pc + 6], rom[pc + 7], u16(rom, pc + 8), rom[pc + 10], texts], next: pc + 12 + 4 * n };
}
// [story:parts] end
function args(rom, pc) {
  const op = rom[pc], d = CMDS[op] || HACK_CMDS.get(op);   // [story:johto-2] HACK_CMDS
  if (op === DYN_MULTICHOICE) return dynmultichoice(rom, pc);   // [story:parts]
  if (!d) return null;
  if (d[1] === 'TB') { const t = trainerbattle(rom, pc); return { op, name: d[0], a: [t], next: t.next }; }
  let q = pc + 1;
  const a = [];
  for (const k of d[1]) {
    if (k === 'b') { a.push(rom[q]); q += 1; } else if (k === 'h') { a.push(u16(rom, q)); q += 2; } else if (k === 'w') { a.push(u32(rom, q)); q += 4; } else { a.push(ptrOf(rom, q)); q += 4; }
  }
  if (d[0] === 'callnative') { const n = CALLNATIVE_ARGS.get(a[0]); if (n) q += n; }
  return { op, name: d[0], a, next: q };
}
function len(rom, pc) { const r = args(rom, pc); return r ? r.next - pc : -1; }

/* ---- movement codes (applymovement): pokeemerald MOVEMENT_ACTION_* ---- */
const DIRS = ['down', 'up', 'left', 'right'];
const MOVE = new Map();
const span = (from, kind, extra) => DIRS.forEach((dir, i) => MOVE.set(from + i, { kind, dir, ...extra }));
span(0x00, 'face', { frames: 1 });
span(0x04, 'walk', { frames: 32, tiles: 1 });            // WALK_SLOW
span(0x08, 'walk', { frames: 16, tiles: 1 });            // WALK_NORMAL
span(0x0c, 'jump', { frames: 32, tiles: 2 });            // JUMP_2
[[0x10, 1], [0x11, 2], [0x12, 4], [0x13, 8], [0x14, 16]].forEach(([c, n]) => MOVE.set(c, { kind: 'delay', frames: n }));
span(0x15, 'walk', { frames: 8, tiles: 1 });             // WALK_FAST
span(0x19, 'inplace', { frames: 32 }); span(0x1d, 'inplace', { frames: 16 }); span(0x21, 'inplace', { frames: 8 }); span(0x25, 'inplace', { frames: 4 });
span(0x29, 'walk', { frames: 16, tiles: 1 });            // RIDE_WATER_CURRENT
span(0x2d, 'walk', { frames: 4, tiles: 1 });             // WALK_FASTER
span(0x31, 'slide', { frames: 8, tiles: 1 });
span(0x35, 'walk', { frames: 8, tiles: 1 });             // PLAYER_RUN
span(0x3a, 'jump', { frames: 32, tiles: 1 });            // JUMP_SPECIAL
span(0x42, 'jump', { frames: 16, tiles: 1 });            // JUMP
span(0x46, 'inplace', { frames: 16 });                   // JUMP_IN_PLACE
MOVE.set(0x54, { kind: 'hide', frames: 1 }); MOVE.set(0x55, { kind: 'show', frames: 1 });
MOVE.set(0x56, { kind: 'emote', emote: '!', frames: 48 }); MOVE.set(0x57, { kind: 'emote', emote: '?', frames: 48 }); MOVE.set(0x58, { kind: 'emote', emote: 'smile', frames: 48 });
MOVE.set(0xfe, { kind: 'end', frames: 0 });
function movement(code) { return MOVE.get(code) || { kind: 'noop', frames: 1, code }; }

export const OPS_EMER = Object.freeze({
  engine: 'emer',
  count: CMDS.length,
  name: (op) => (CMDS[op] ? CMDS[op][0] : op === DYN_MULTICHOICE ? 'dynmultichoice' : HACK_CMDS.has(op) ? HACK_CMDS.get(op)[0] : null),   // [story:parts] 0xE3, [story:johto-2] HACK_CMDS
  len, args, movement, trainerbattle,
  terminal: (name) => TERMINAL.has(name),
  stdScripts: 0x2d0488, stdCount: 11,
  newGame: 0x317587,
  trainerFlag: (id) => 0x10000 + id,
  /** the callnative argument lengths (args() already steps over them, so the VM's own callnative hook is not given: no double step) */
  nativeArgs: (target) => CALLNATIVE_ARGS.get(target) || 0,
  /** the native routines the story needs, by meaning: 0x8234F55 is the routine the starter case's script calls before it shows the chosen Pokemon
   *  (showmonpic var 0x40B8) -- the hack's own starter screen (INFERRED from that script). The site answers it with its own choice of the region's
   *  three starters (story.manifest.json); the chosen species goes into var 0x40B8 and its index into var 0x4023, the var the Cherrygrove rival's
   *  script reads to pick his trainer (0, 1, 2 -> the manifest's rival trainers for Chikorita, Cyndaquil, Totodile: INFERRED from that script). */
  natives: Object.freeze({ 0x8234f55: 'starter', 0x810037d: 'choosePartyMon' /* (trade) ChoosePartyMon: the party screen (read where the trade scripts call it) */ }),
  starterVars: Object.freeze({ species: 0x40b8, index: 0x4023 }),
  textCodes: Object.freeze({ player: 1, str1: 2, str2: 3, str3: 4, rival: 6, scroll: 0xfa, box: 0xfb, line: 0xfe, ext: 0xfc, buf: 0xfd, end: 0xff,
    extLen: Object.freeze([1, 2, 2, 2, 4, 2, 2, 1, 2, 1, 1, 3, 2, 2, 2, 1, 3, 2, 2, 2, 2, 1, 1, 1, 1]) }),
  mapScriptsAt: 8,
  mapGroups: 0x1572e10,                        // gMapGroups (pokemonarena world_rom.js WORLD_OFFSETS.mapGroups)
  /** The specials the Johto beat path calls (the rest return 0, reported once). 0x0 HealPlayerParty is pokeemerald's gSpecials[0] (INFERRED); 0x25E is
   *  the special the police scene calls where the rival is named (INFERRED from that scene: 'nameEntry' -- the site's rival name is used). 0x12E is
   *  the Hall of Fame's last special (`fadescreenspeed; special 0x12E; waitstate; releaseall; end`, its two paths at 0x3D1239 / 0x3D1282): pokeemerald's
   *  GameClear, the Hall of Fame and the credits (INFERRED from that script: 'credits' -- credits.js). */
  specials: Object.freeze({ 0x00: 'heal', 0x25e: 'nameEntry', 0x12e: 'credits',
    // (berry) the berry-tree script's specials (gSpecials 0x2CFAB4, each routine read: berry.js): GetBerryTreeData, the berry's name, its name and
    // count, the bag's berries, plant, pick, remove, water, has berries; has mulch, the bag's mulch, put mulch down, can water; two game stats and
    // the watering animation (nothing here)
    0x34: 'berryData', 0x35: 'berryName', 0x36: 'berryCount', 0x37: 'berryChoose', 0x38: 'berryPlant', 0x39: 'berryPick', 0x3a: 'berryClear',
    0x3b: 'berryWater', 0x3c: 'berryHave', 0x235: 'mulchHave', 0x236: 'mulchChoose', 0x237: 'mulchPut', 0x23c: 'berryCanWater',
    0x17e: 'berryNone', 0x17f: 'berryNone', 0x69: 'berryNone',
    // (trade) the in-game trade script's specials (gSpecials, each routine read: trade.js): GetInGameTradeSpeciesInfo, CreateInGameTradePokemon, the
    // trade scene, the species in the chosen party slot
    0x115: 'tradeInfo', 0x116: 'tradeMake', 0x117: 'tradeScene', 0x118: 'tradeSpecies',
    // (contest) the Bug-Catching Contest's specials (gSpecials, each routine read: contest.js): SavePlayerParty / LoadPlayerParty, the clock, the
    // PA's party screen, the judging, the prize, the PC, the balls
    ...CONTEST_ROM.emer.specials, [VFLIP_ROM.emer.special]: 'voltorbFlip' /* (vflip) */,
    // (slots-emer) 0x13D GetSlotMachineId (0x15CBE8): the machine the seat in VAR 0x8004 plays, into VAR_RESULT for playslotmachine
    0x13d: 'slotMachineId',
    // (roulette) 0xAD PlayRoulette (0x22C0E0): the table in VAR 0x8004 (roulette.js); the script waits
    [ROULETTE_ROM.emer.special]: 'roulette' }),
  contest: CONTEST_ROM.emer,                   // (contest) the Bug-Catching Contest (contest.js)
  vflip: VFLIP_ROM.emer,                       // (vflip) Voltorb Flip (voltorb.js)
  slots: SLOT_EMER_ROM.emer,                   // (slots-emer) the Goldenrod Game Corner's slot machines (slots_emer.js)
  roulette: ROULETTE_ROM.emer,                 // (roulette) the Goldenrod Game Corner's roulette tables (roulette.js)
  gear: GEAR_ROM.emer,                         // (gear) the Pokégear (gear.js)
  trophy: TROPHY_ROM.emer,                     // (trophy) the Pokégear's trophies (trophy.js)
  dexnav: DEXNAV_ROM.emer,                     // (dexnav) the Pokégear's DexNav (dexnav.js)
  trades: TRADE_ROM.emer,                      // (trade) the in-game trade table (trade.js)
  boxText: Object.freeze({ money: 0xf4156c, coins: 0xf448a0 }),   // (corner) the Money box's word, the Coins box's "{STR_VAR_1} Coins" (SoulGold)
  berry: BERRY_ROM.emer,                       // (berry) the berry trees' ROM numbers (berry.js)
  // [story:johto-2] begin -- THE FIELD MOVES (site rule, RULES.md "Story": HMs are key items): `checkpartymove move` answers "a Pokemon knows it"
  //   when the bag holds the HM the ROM's own gift script gave and the badge flag is set (tactics roster slots are not the game's move slots). The move
  //   ids are the ones the ROM's field scripts ask for: the Cut tree 0x336F92 (move 0x100, the HM item 0x2AA Ilex Forest's charcoal man gives, Hive
  //   Badge flag 0x994 set by Bugsy's script), the Strength boulder 0x3372C9 (move 0x103, HM04 0x2AD from Olivine's cafe sailor; its own script also
  //   checks the Fog Badge flag 0x996).
  fieldMoves: Object.freeze({ 0x100: Object.freeze({ item: 0x2aa, flag: 0x994 }), 0x103: Object.freeze({ item: 0x2ad, flag: 0x996 }),
    15: Object.freeze({ item: 691, flag: 0x999 }) /* [story:johto-rockets] Whirlpool, below */ }),
  // STRENGTH: the flag the boulder's field script 0x3372C9 sets once Strength is used (`setflag 0x9B5`, pokeemerald FLAG_SYS_USE_STRENGTH) and the
  // pushable boulder's graphics id (87, pokeemerald OBJ_EVENT_GFX_PUSHABLE_BOULDER: the gfx of the Strength objects on SoulGold's maps)
  strength: Object.freeze({ flag: 0x9b5, gfx: Object.freeze([87]) }),
  // the field effects that name the party Pokemon of field-effect argument 0 in STR_VAR_1 (0x28 FLDEFF_USE_STRENGTH: the boulder script 0x3372C9 runs
  // `setfieldeffectargument 0 0x800D`, `dofieldeffect 0x28`, then shows "used Strength!" with no buffer command of its own)
  fieldEffectNick: Object.freeze([0x28]),
  eggLineOnly: Object.freeze([0xed]),         // (merge v3b) HACK_CMDS 0xED runs as `giveegg` with no Pokemon given (script_vm.js): the Odd Egg is the ROM's line only
  // [story:johto-2] end
  objectGfxVarBase: 331, gfxVar0: 0x4010,      // a graphics id 331..346 is the value of var 0x4010 + (id - 331): the ROM's GetObjectEventGraphicsInfo (0x813c744: id - 0x14b <= 15 -> VarGet(0x4010 + n), the routine at 0x8132da0); 330 ids in the info table. New Bark's friend is 331
  counterBehavior: 0x80,                       // MB_COUNTER (pokemonarena world_rom.js MB.COUNTER, confirmed in the Center)
  waterBehaviors: [0x10, 0x11, 0x12, 0x13, 0x14, 0x15],        // pond, interior deep, deep, waterfall, Sootopolis deep, ocean (puddles and shallow water are walked)
  // [story:surf] HM03 Surf (this ROM's item table: 682 HM01 Cut .. 691 HM10 Whirlpool, MEASURED by name) and the waterfall behaviour Surf does not cross
  surfItem: 684, waterfallBehavior: 0x13,
  // [story:parts] sMultichoiceLists ({ MenuAction *list, u8 count } x 136, MEASURED: the only run of 100+ such entries in the ROM; list 0x7A is the Elder's
  // 'Weak person / Tough person / Anybody'): a multichoice's rows are its ROM strings, and the player can pick any of them
  multichoiceLists: 0xf3353c, multichoiceCount: 136,
  ledges: Object.freeze({ 0x38: 'right', 0x39: 'left', 0x3a: 'up', 0x3b: 'down' }),
  // [story:johto-rockets] THE FIELD MOVES (the site's HM rule, as story:johto-2 has it: `checkpartymove move` answers "a Pokemon knows it" when the bag
  //   holds the HM and the badge flag is set). The whirlpool's field script 0x33788A asks for move 15 (after its own Glacierbadge check, flag 0x999);
  //   the HM is Whirlpool, item 691, the one Lance's hideout script gives (**inferred**: the move -> HM pairing is read off the scripts, not a table)
  //   (merge story: ONE fieldMoves table -- this entry is added to story:johto-2's above; two keys of one name kept only the last)
  // [story:johto-rockets] the one-way walls (MB_IMPASSABLE_EAST .. _SOUTHWEST, 0x30-0x37): the edges of the cell a step cannot cross (the Radio
  // Tower's shutter, closed until the Card Key's script lays an open tile)
  blockedEdges: Object.freeze({ 0x30: 'e', 0x31: 'w', 0x32: 'n', 0x33: 's', 0x34: 'ne', 0x35: 'nw', 0x36: 'se', 0x37: 'sw' }),
  playerGfx: 0,
  /** gStdStrings (INFERRED by layout: the pointer table whose entries 0..0x12 are pokeemerald's STDSTRING order -- Cool, Beauty, Cute, Smart, Tough,
   *  Normal, Super, Hyper, Master, the five contest names again, Items, Key Items, Poke Balls, TMs & HMs, Berries -- and whose 0x1E..0x20 are this
   *  hack's Medicine, Mega Stones, Battle Items: the eight indices the ROM's own pocket switch at 0x3199D7 passes to bufferstdstring) */
  stdStrings: 0xf334b8,
  /** checkitemtype = the pocket (INFERRED: the high 5 bits of byte +0x1E of the 44-byte item record at pokemonarena tables.js LAYOUT.items 0x7451C4:
   *  Rare Candy 0, Potion / Antidote 1, Poke Ball 3, TM 4, berries 6, Town Map / Mystery Egg / Parcel 7 -- each the pocket whose name the ROM's switch
   *  gives it: 0 Items, 1 Medicine, 3 Poke Balls, 4 TMs & HMs, 6 Berries, 7 Key Items) */
  itemPocket: (rom, item) => (item > 0 && item < 930 ? rom[0x7451c4 + item * 0x2c + 0x1e] >> 3 : 0),
  fieldFx: FIELD_FX.emer,                      // the ground field effects' ROM tables and behaviours (field_fx.js: town.js draws the grass, footprints, splashes)
  /** [credits] the ROM's credits: 22 pages of 5 pointers to { u8, bool8 isTitle, u16, ptr text } entries (pokeemerald credits.c
   *  sCreditsEntryPointerTable / struct CreditsEntry; MEASURED: the table at 0x487034 is the literal at 0x1122EC, 110 entry pointers end at 0x4871EC,
   *  page 0 reads "Pokemon Soulgold" / "Credits") */
  credits: Object.freeze({ table: 0x487034, pages: 22, per: 5 }),
  owInfoPointers: 0x4f1078, owInfoCount: 330,   // the graphics infos (pokemonarena world_rom.js WORLD_OFFSETS.owInfoPointers): +13 the tracks a person leaves (field_fx footprints)
});
export default OPS_EMER;
