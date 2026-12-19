// pokemonTactics/js/script_vm.js -- THE ROM'S EVENT SCRIPTS, RUN AS THE GAME RUNS THEM: an interpreter for the Generation III field-script language
// (the bytecode every map's objects, signs, step triggers and map scripts point at). It knows nothing about drawing: it reads the ROM through an
// engine table (script_ops_frlg.js; story_contract.js OpsTable), keeps its registers in a plain JSON record, keeps the game's vars and flags in the
// save's own plain objects, and reaches the game only through the host callbacks (story_contract.js). It stops at every command that waits (a
// message, a movement, a fade, a choice, a battle, a warp) and says why.
//
//   const vm = createVm({ rom, ops, state, host, rec });   // state = { vars: { [id]: u16 }, flags: { [id]: 1 }, rng }, rec = a record from newRec()
//   vm.start(fileOffset, { talked, facing })                // a script from its entry point (VAR_LAST_TALKED / VAR_FACING set as the game sets them)
//   vm.run(budget) -> rec.wait | null                         // runs until a wait (rec.wait = { kind, ... }) or the end (rec.done)
//   vm.resume(value)                                          // the wait is over (a choice's answer, a battle's result); run() goes on
//   varGet / varSet / flagGet / flagSet (state, id[, v])     the game's VarGet / VarSet / FlagGet / FlagSet rules
//
// The interpreter's rules are the game's (pokefirered src/scrcmd.c, src/script.c): the 3-way comparison and the 6 conditions of goto_if, a call stack,
// 4 data registers (loadword), VarGet's rule (an id below 0x4000 is the value itself), msgbox through the ROM's OWN std scripts (callstd), message 0 =
// the text in register 0. Commands the story does not need (contests, decorations, RAM pokes, mystery events) do nothing; money
// and coins go to the host's money() / coins() where it has them ((corner)).
// A command the table does not know ends the script cleanly (rec.wait { kind: 'stop' }): the scene is skipped to its end, never a crash.
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module: no DOM, no clock, no storage.

import { STUB_HOST } from './story_contract.js';

export const VAR = Object.freeze({ result: 0x800d, item: 0x800e, talked: 0x800f, facing: 0x800c, s0: 0x8000, s4: 0x8004, s5: 0x8005, s6: 0x8006 });
export const MAX_STACK = 20;
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };
/** sScriptConditionTable: goto_if / call_if conditions 0 '<', 1 '==', 2 '>', 3 '<=', 4 '>=', 5 '!=' against the comparison result 0 / 1 / 2. */
const COND = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 1, 1], [1, 0, 1]];
const isVar = (id) => (id >= 0x4000 && id < 0x4200) || (id >= 0x8000 && id <= 0x8016);   // (vflip) to 0x41FF: SoulGold's own vars (the Game Corner's 0x410C / 0x410E)

export function varGet(st, id) { return isVar(id) ? (st.vars[id] | 0) & 0xffff : id & 0xffff; }
export function varRaw(st, id) { return isVar(id) ? (st.vars[id] | 0) & 0xffff : 0; }
export function varSet(st, id, v) { if (!isVar(id)) return; v &= 0xffff; if (v) st.vars[id] = v; else delete st.vars[id]; }
export function flagGet(st, id) { return !!(st.flags && st.flags[id]); }
export function flagSet(st, id, on = true) { if (!(id > 0)) return; if (on) st.flags[id] = 1; else delete st.flags[id]; }
/** The game's 3-way compare: 0 less, 1 equal, 2 greater. */
const cmp3 = (a, b) => (a < b ? 0 : a === b ? 1 : 2);
/** A fresh story state (no vars, no flags), the shape the save keeps. */
export const newState = (seed = 1) => ({ vars: {}, flags: {}, rng: seed >>> 0 || 1 });
/** A fresh VM record (nothing running). */
export const newRec = () => ({ pc: -1, stack: [], regs: [0, 0, 0, 0], cmp: 0, wait: null, done: true, entry: -1, bufs: [null, null, null], wild: null, color: 0, sign: 0, ops: 0, stop: null });

export function createVm({ rom, ops, state, host: host0 = null, rec }) {
  const host = { ...STUB_HOST, ...(host0 || {}) };
  const st = state;
  if (!st.vars) st.vars = {};
  if (!st.flags) st.flags = {};
  const R = rec;
  const vg = (id) => varGet(st, id);
  const vs = (id, v) => varSet(st, id, v);
  const result = (v) => vs(VAR.result, v | 0);
  const std = (i) => (Number.isInteger(ops.stdScripts) && i >= 0 && i < (ops.stdCount || 10) ? ptrOf(rom, ops.stdScripts + 4 * i) : -1);
  const rand = () => { st.rng = (Math.imul(st.rng >>> 0 || 1, 1103515245) + 12345) >>> 0; return st.rng >>> 16; };

  function start(addr, ctx = {}) {
    R.intro = 0; R.pc = addr; R.stack = []; R.regs = [0, 0, 0, 0]; R.cmp = 0; R.wait = null; R.done = !(addr > 0); R.entry = addr; R.bufs = [null, null, null]; R.wild = null; R.color = 0; R.sign = 0; R.ops = 0; R.stop = null; delete R.fxArgs;   // [story:johto-2] field-effect arguments: kept on the record only by a script that sets them
    if (Number.isInteger(ctx.talked)) vs(VAR.talked, ctx.talked);
    if (Number.isInteger(ctx.facing)) vs(VAR.facing, ctx.facing);
  }
  const wait = (w) => { R.wait = w; return w; };
  function finish() { R.done = true; R.wait = null; R.pc = -1; R.stack = []; return null; }
  /** The wait is over: a choice's answer (VAR_RESULT), a battle's outcome { result: 'won' | 'lost' | 'beaten' }. */
  function resume(value) {
    const w = R.wait;
    R.wait = null;
    if (!w) return;
    if (w.kind === 'choice') {
      result(value | 0);
      // a choice made on a screen the engine draws itself (SoulGold's starter case: ops.natives): the chosen value goes into the vars the ROM's script
      // reads next (w.sets: [[var, 'value' | 'index']]), and w.give gives the chosen Pokemon at that level (the native screen's own givemon)
      if (Array.isArray(w.values)) { const i = value | 0, v = w.values[i]; if (v !== undefined) { for (const [k, what] of w.sets || []) vs(k, what === 'index' ? i : v); if (w.give) host.givemon(v, w.give, 0); } }
    }
    if (w.kind === 'battle' && w.tb) {
      const t = w.tb, r = value && value.result;
      if (r === 'won') { flagSet(st, ops.trainerFlag(t.trainer)); R.pc = t.cont > 0 ? t.cont : (t.type === 9 || t.type === 3 ? t.next : -1); if (R.pc < 0) finish(); }   // types 3 (no intro: a scripted battle) and 9 return to the script (pokefirered battle_setup.c: the script's return address)
      else if (r === 'lost') { if (t.type === 9) R.pc = t.next; else finish(); }
      else R.pc = t.next;                                   // 'beaten' (or nothing): the script after the command (the post-battle lines)
    }
    if (w.kind === 'battle' && w.wild) { R.pc = w.next; if (w.resultVar) vs(w.resultVar, value && value.result === 'won' ? 0 : 1); }   // [story:full-2] a special's battle (the Tower ghost) reports in VAR_RESULT: 0 won
    if (w.kind === 'warp' || w.kind === 'stop') finish();
  }

  /** One command. Returns a wait object, or null to go on. */
  function step() {
    const pc = R.pc;
    if (!(pc >= 0 && pc < rom.length)) { finish(); return null; }
    const d = ops.args(rom, pc);
    if (!d) { R.stop = { pc, op: rom[pc] }; finish(); return wait({ kind: 'stop', pc, op: rom[pc] }); }
    const a = d.a;
    R.pc = d.next;
    R.ops++;
    switch (d.name) {
      case 'nop': case 'nop1': return null;
      case 'end': case 'returnram': case 'endram': case 'gotopostbattlescript': case 'gotobeatenscript': case 'gotonative': finish(); return null;
      case 'return': if (R.stack.length) R.pc = R.stack.pop(); else finish(); return null;
      case 'call': if (R.stack.length >= MAX_STACK) { finish(); return null; } R.stack.push(R.pc); R.pc = a[0]; return null;
      case 'goto': R.pc = a[0]; return null;
      case 'goto_if': if (COND[a[0]] && COND[a[0]][R.cmp]) R.pc = a[1]; return null;
      case 'call_if': if (COND[a[0]] && COND[a[0]][R.cmp]) { if (R.stack.length >= MAX_STACK) { finish(); return null; } R.stack.push(R.pc); R.pc = a[1]; } return null;
      case 'gotostd': { const p = std(a[0]); if (p > 0) R.pc = p; return null; }
      case 'callstd': { const p = std(a[0]); if (p > 0) { R.stack.push(R.pc); R.pc = p; } return null; }
      case 'gotostd_if': { if (COND[a[0]] && COND[a[0]][R.cmp]) { const p = std(a[1]); if (p > 0) R.pc = p; } return null; }
      case 'callstd_if': { if (COND[a[0]] && COND[a[0]][R.cmp]) { const p = std(a[1]); if (p > 0) { R.stack.push(R.pc); R.pc = p; } } return null; }
      case 'loadword': R.regs[a[0] & 3] = a[1]; return null;
      case 'loadbyte': R.regs[a[0] & 3] = a[1]; return null;
      case 'copylocal': R.regs[a[0] & 3] = R.regs[a[1] & 3]; return null;
      case 'compare_local_to_local': R.cmp = cmp3(R.regs[a[0] & 3], R.regs[a[1] & 3]); return null;
      case 'compare_local_to_value': R.cmp = cmp3(R.regs[a[0] & 3], a[1]); return null;
      case 'compare_local_to_ptr': case 'compare_ptr_to_local': case 'compare_ptr_to_value': case 'compare_ptr_to_ptr': R.cmp = 1; return null;    // RAM reads: not modelled
      case 'setvar': vs(a[0], a[1]); return null;
      case 'addvar': vs(a[0], varRaw(st, a[0]) + a[1]); return null;
      case 'subvar': vs(a[0], varRaw(st, a[0]) - vg(a[1])); return null;
      case 'copyvar': vs(a[0], varRaw(st, a[1])); return null;
      case 'setorcopyvar': vs(a[0], vg(a[1])); return null;
      case 'compare_var_to_value': R.cmp = cmp3(varRaw(st, a[0]), a[1]); return null;
      case 'compare_var_to_var': R.cmp = cmp3(varRaw(st, a[0]), varRaw(st, a[1])); return null;
      case 'callnative': {
        const n = ops.callnative ? ops.callnative(a[0]) : undefined; if (Number.isInteger(n)) R.pc += n;
        const nat = ops.natives ? ops.natives[a[0]] : undefined;              // a native routine the story needs (a named meaning, the host's special)
        if (nat) { const r = host.special(nat, R); if (r && typeof r === 'object' && r.kind) return wait(r); }
        return null;
      }
      case 'special': { const r = host.special(a[0], R); if (r && typeof r === 'object' && r.kind) return wait(r); return null; }
      case 'specialvar': { const r = host.special(a[1], R); vs(a[0], typeof r === 'number' ? r : 0); return null; }
      case 'waitstate': return null;
      case 'delay': return wait({ kind: 'delay', frames: a[0] });
      case 'setflag': flagSet(st, a[0], true); return null;
      case 'clearflag': flagSet(st, a[0], false); return null;
      case 'checkflag': R.cmp = flagGet(st, a[0]) ? 1 : 0; return null;
      case 'initclock': case 'dotimebasedevents': case 'gettime': return null;
      case 'playse': host.audio('se', a[0]); return null;
      case 'waitse': return null;
      case 'playfanfare': host.audio('fanfare', a[0]); return null;
      case 'waitfanfare': return wait({ kind: 'sound', frames: 90 });
      case 'playbgm': host.audio('bgm', a[0]); return null;
      case 'savebgm': host.audio('savebgm', a[0]); return null;
      case 'fadedefaultbgm': host.audio('default', 0); return null;
      case 'fadenewbgm': host.audio('bgm', a[0]); return null;
      case 'fadeoutbgm': host.audio('fadeout', 0); return null;
      case 'fadeinbgm': return null;
      case 'warp': case 'warpsilent': case 'warpdoor': case 'warpteleport': case 'warpspinenter': {
        const w = { kind: 'warp', group: a[0], num: a[1], warpId: a[2], x: vg(a[3]), y: vg(a[4]), how: d.name };
        host.warp(w.group, w.num, w.warpId, w.x, w.y); afterWarp(); return wait(w);
      }
      case 'warphole': { const w = { kind: 'warp', group: a[0], num: a[1], warpId: 255, x: -1, y: -1, how: d.name }; host.warp(w.group, w.num, 255, -1, -1); afterWarp(); return wait(w); }
      case 'setdynamicwarp': if (host.dynWarp) host.dynWarp(a[0], a[1], a[2], vg(a[3]), vg(a[4])); return null;   // [story:full-2] where a warp to map 127.127 goes (an elevator)
      case 'setwarp': case 'setdivewarp': case 'setholewarp': case 'setescapewarp': return null;
      case 'getplayerxy': { const p = host.playerXY() || [0, 0]; vs(a[0], p[0] | 0); vs(a[1], p[1] | 0); return null; }
      case 'getpartysize': result(host.party ? host.party() : 1); return null;
      case 'additem': result(host.item('add', vg(a[0]), vg(a[1]))); return null;
      case 'removeitem': result(host.item('remove', vg(a[0]), vg(a[1]))); return null;
      case 'checkitemspace': result(1); return null;
      case 'checkitem': result(host.item('check', vg(a[0]), vg(a[1]))); return null;
      case 'checkitemtype': result(ops.itemPocket ? ops.itemPocket(rom, vg(a[0])) : 1); return null;   // (teachy) the item's ROM pocket (the item-get line names it)
      case 'addpcitem': result(1); return null;
      case 'checkpcitem': result(0); return null;
      case 'adddecoration': case 'removedecoration': case 'checkdecor': case 'checkdecorspace': result(0); return null;
      case 'applymovement': case 'applymovementat': host.move(vg(a[0]), a[1]); return null;
      case 'waitmovement': case 'waitmovementat': return wait({ kind: 'move', obj: vg(a[0]) });
      case 'removeobject': case 'removeobjectat': host.object('remove', vg(a[0])); return null;
      case 'addobject': case 'addobjectat': host.object('add', vg(a[0])); return null;
      case 'setobjectxy': host.object('xy', vg(a[0]), vg(a[1]), vg(a[2])); return null;
      case 'setobjectxyperm': host.object('perm', vg(a[0]), vg(a[1]), vg(a[2])); return null;
      case 'showobjectat': host.object('show', vg(a[0])); return null;
      case 'hideobjectat': host.object('hide', vg(a[0])); return null;
      case 'faceplayer': host.facePlayer(); return null;
      case 'turnobject': host.object('turn', vg(a[0]), 0, 0, a[1]); return null;
      case 'setobjectmovementtype': host.object('mtype', vg(a[0]), 0, 0, a[1]); return null;
      case 'moveobjectoffscreen': return null;
      case 'trainerbattle': {
        const t = a[0];
        if (flagGet(st, ops.trainerFlag(t.trainer))) { R.pc = t.next; return null; }          // already beaten: the lines after the command
        // the trainer's intro line, in the field, before the battle starts (the game's trainer approach: the intro box, A, then the battle) -- when the
        // host will start this battle (host.introFirst); the command runs again after the box (R.intro marks it shown)
        if (t.intro > 0 && t.type !== 3 && t.type !== 9 && R.intro !== pc && host.introFirst && host.introFirst(t)) {
          R.intro = pc; R.pc = pc; host.message(t.intro, R.bufs.slice(), R.color, R.sign); return wait({ kind: 'button' });
        }
        R.intro = 0;
        host.battle(t, pc);                                                                  // pc: the command's own offset (its lines are read from it)
        return wait({ kind: 'battle', tb: t, trainer: t.trainer });
      }
      case 'dotrainerbattle': return null;
      case 'checktrainerflag': R.cmp = flagGet(st, ops.trainerFlag(vg(a[0]))) ? 1 : 0; return null;
      case 'settrainerflag': flagSet(st, ops.trainerFlag(vg(a[0])), true); return null;
      case 'cleartrainerflag': flagSet(st, ops.trainerFlag(vg(a[0])), false); return null;
      case 'message': case 'messageautoscroll': case 'messageinstant': case 'pokenavcall': { const t = a[0] > 0 ? a[0] : (R.regs[0] > 0 ? R.regs[0] : -1); host.message(t, R.bufs.slice(), R.color, R.sign); return null; }
      case 'waitmessage': return wait({ kind: 'text' });
      case 'closemessage': host.closeMessage(); return null;
      case 'lockall': host.lock(true); return null;
      case 'lock': host.lock(false); return null;
      case 'releaseall': host.release(true); return null;
      case 'release': host.release(false); return null;
      case 'waitbuttonpress': return wait({ kind: 'button' });
      case 'yesnobox': return wait({ kind: 'choice', choice: 'yesno', x: a[0], y: a[1] });
      case 'multichoice': return wait({ kind: 'choice', choice: 'multi', x: a[0], y: a[1], list: a[2], noB: a[3], def: 0 });
      case 'multichoicedefault': return wait({ kind: 'choice', choice: 'multi', x: a[0], y: a[1], list: a[2], def: a[3], noB: a[4] });
      // [story:parts] the expansion's dynmultichoice (script_ops_emer.js 0xE3): rows are ROM strings; the answer is the row's index (VAR_RESULT)
      case 'dynmultichoice': return wait({ kind: 'choice', choice: 'dyn', x: a[0], y: a[1], noB: a[2], def: vg(a[5]), values: a[7].map((_t, i) => i), texts: a[7].slice() });
      case 'multichoicegrid': return wait({ kind: 'choice', choice: 'multi', x: a[0], y: a[1], list: a[2], noB: a[3], def: 0 });
      case 'drawbox': case 'erasebox': case 'drawboxtext': case 'showcontestpainting': case 'braillemessage': return null;
      case 'showmonpic': host.monpic(vg(a[0]), a[1], a[2]); return null;
      case 'hidemonpic': host.monpic(null, 0, 0); return null;
      case 'givemon': result(host.givemon(vg(a[0]), a[1], vg(a[2]))); return null;
      // [story:k3] an egg joins as the mon it hatches into (a Gen III hatchling is level 5); [story:johto-2] (merge v3b) a hack's own egg command
      // (ops.eggLineOnly: SoulGold's 0xED Odd Egg, its argument a var, not a species) stays the ROM's line only, result 0 as before
      case 'contesthold': result(host.contest ? host.contest('hold') | 0 : 0); return null;   // (contest) SoulGold's 0xE9: the party but its first (VAR_RESULT 2: it cannot battle)
      case 'giveegg': if ((ops.eggLineOnly || []).includes(d.op)) { result(0); return null; } result(host.givemon(vg(a[0]), 5)); return null;
      case 'setmonmove': return null;
      case 'checkpartymove': result(host.partyMove ? host.partyMove(a[0]) : 6); return null;   // [story:full-2] the party slot that can use field move a[0] (6: none)
      case 'bufferspeciesname': R.bufs[a[0] % 3] = { species: vg(a[1]) }; return null;
      case 'bufferleadmonspeciesname': R.bufs[a[0] % 3] = { lead: 1 }; return null;
      case 'bufferpartymonnick': R.bufs[a[0] % 3] = { nick: vg(a[1]) }; return null;
      case 'bufferitemname': R.bufs[a[0] % 3] = { item: vg(a[1]) }; return null;
      case 'bufferitemnameplural': R.bufs[a[0] % 3] = { item: vg(a[1]), n: vg(a[2]) }; return null;
      case 'bufferdecorationname': case 'bufferboxname': R.bufs[a[0] % 3] = null; return null;
      case 'buffermovename': R.bufs[a[0] % 3] = { move: vg(a[1]) }; return null;
      case 'buffernumberstring': R.bufs[a[0] % 3] = { num: vg(a[1]) }; return null;
      case 'bufferstdstring': R.bufs[a[0] % 3] = { std: vg(a[1]) }; return null;
      case 'bufferstring': R.bufs[a[0] % 3] = { text: a[1] }; return null;
      case 'pokemart': case 'pokemartdecoration': case 'pokemartdecoration2': if (host.mart) host.mart(a[0]); return null;
      case 'playslotmachine': { const r = host.slots ? host.slots(vg(a[0])) : null; return r && r.kind ? wait(r) : null; }   // (slots) the slot machine (slots.js) the story plays
      case 'setberrytree': case 'choosecontestmon': case 'startcontest': case 'showcontestresults': case 'contestlinktransfer': return null;
      case 'random': result(a[0] > 0 ? rand() % a[0] : 0); return null;
      // (corner) the money and the coins: a host with money() / coins() / box() keeps them (the story's run); without one (a headless run) money is
      // always enough and nothing is spent, as before, and there are no coins
      case 'addmoney': if (host.money) host.money('add', a[0] >>> 0); return null;
      case 'removemoney': if (host.money) host.money('remove', a[0] >>> 0); return null;
      case 'checkmoney': result(host.money ? (host.money('check', a[0] >>> 0) ? 1 : 0) : 1); return null;
      case 'showmoneybox': case 'updatemoneybox': if (host.box) host.box('money', true, a[0], a[1]); return null;
      case 'hidemoneybox': if (host.box) host.box('money', false); return null;
      case 'getpokenewsactive': result(0); return null;
      case 'fadescreen': host.fade(a[0]); return wait({ kind: 'fade', mode: a[0] });
      case 'fadescreenspeed': host.fade(a[0]); return wait({ kind: 'fade', mode: a[0] });
      // [story:johto-2] a field effect the game names a party Pokemon in (ops.fieldEffectNick: Strength's, pokeemerald FldEff_UseStrength copies the
      // nickname of the Pokemon in field-effect argument 0 to STR_VAR_1 for "{STR_VAR_1} used Strength!"); the others draw only
      case 'setfieldeffectargument': R.fxArgs = R.fxArgs || []; R.fxArgs[a[0] & 7] = vg(a[1]); return null;
      case 'dofieldeffect': if ((ops.fieldEffectNick || []).includes(a[0]) && R.fxArgs && R.fxArgs[0] !== undefined) R.bufs[0] = { nick: R.fxArgs[0] }; return null;
      case 'setflashlevel': case 'animateflash': return null;
      case 'waitfieldeffect': return wait({ kind: 'delay', frames: 16 });
      case 'setrespawn': return null;
      case 'checkplayergender': result(0); return null;
      case 'playmoncry': host.audio('cry', vg(a[0])); return null;
      case 'waitmoncry': return wait({ kind: 'sound', frames: 30 });
      case 'setmetatile': host.metatile(vg(a[0]), vg(a[1]), vg(a[2]), vg(a[3])); return null;
      case 'resetweather': case 'setweather': case 'doweather': case 'setstepcallback': case 'setmaplayoutindex': return null;
      case 'setobjectsubpriority': case 'resetobjectsubpriority': case 'createvobject': case 'turnvobject': return null;
      case 'opendoor': host.door('open', vg(a[0]), vg(a[1])); return null;
      case 'closedoor': host.door('close', vg(a[0]), vg(a[1])); return null;
      case 'waitdooranim': return wait({ kind: 'door', frames: 16 });
      case 'setdooropen': case 'setdoorclosed': case 'addelevmenuitem': case 'showelevmenu': return null;
      case 'checkcoins': vs(a[0], host.coins ? host.coins('check', 0) : 0); return null;   // (corner) the coins into the var (GetCoins)
      case 'addcoins': result(host.coins && host.coins('add', vg(a[0])) ? 0 : 1); return null;      // (corner) VAR_RESULT 0: done, 1: the COIN CASE is full
      case 'removecoins': result(host.coins && host.coins('remove', vg(a[0])) ? 0 : 1); return null; // (corner) 1: not that many
      case 'setwildbattle': R.wild = { species: vg(a[0]), level: a[1], item: vg(a[2]) }; return null;
      case 'dowildbattle': host.battle({ wild: R.wild }); return wait({ kind: 'battle', wild: R.wild, next: R.pc });
      case 'setvaddress': case 'vgoto': case 'vcall': case 'vgoto_if': case 'vcall_if': case 'vmessage': case 'vbuffermessage': case 'vbufferstring': finish(); return null;
      case 'showcoinsbox': case 'updatecoinsbox': if (host.box) host.box('coins', true, a[0], a[1]); return null;   // (corner)
      case 'hidecoinsbox': if (host.box) host.box('coins', false); return null;
      case 'incrementgamestat': return null;
      case 'textcolor': R.color = a[0]; return null;
      case 'loadhelp': case 'unloadhelp': return null;
      case 'signmsg': R.sign = 1; return null;
      case 'normalmsg': R.sign = 0; return null;
      case 'comparehiddenvar': R.cmp = 0; return null;
      case 'setmodernfatefulencounter': case 'trywondercardscript': case 'setworldmapflag': case 'setmonmetlocation': case 'getbraillestringwidth': return null;
      case 'checkmodernfatefulencounter': result(0); return null;
      case 'setmysteryeventstatus': case 'setptr': case 'loadbytefromptr': case 'setptrbyte': case 'copybyte': return null;
      default: return null;                                      // every other known command: nothing the story needs
    }
  }
  /** [story:johto-2] a warp command only starts the warp: the game runs the script on while the screen fades (script.c runs a command that returned
   *  TRUE again from the next one), so the var / flag commands right after it still happen before the map changes (Burned Tower's rival scene:
   *  `warphole`, then `setvar 0x405A 3`, then `waitstate`). Those state commands are run here, then the warp is waited for. */
  const AFTER_WARP = new Set(['setvar', 'addvar', 'subvar', 'copyvar', 'setorcopyvar', 'setflag', 'clearflag']);
  function afterWarp() {
    for (let n = 0; n < 16 && R.pc >= 0 && R.pc < rom.length; n++) { const d = ops.args(rom, R.pc); if (!d || !AFTER_WARP.has(d.name)) return; step(); }
  }
  /** Run until a wait or the end; at most `budget` commands (an endless loop yields a one-frame delay instead of hanging the page). */
  function run(budget = 4000) {
    if (R.wait) return R.wait;
    for (let n = 0; n < budget && !R.done; n++) {
      const w = step();
      if (w) return w;
    }
    if (!R.done) return wait({ kind: 'delay', frames: 1 });
    return null;
  }
  return { start, run, resume, step, rec: R, state: st, busy: () => !R.done || !!R.wait, snapshot: () => JSON.parse(JSON.stringify(R)) };
}
