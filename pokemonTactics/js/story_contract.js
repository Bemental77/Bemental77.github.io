// pokemonTactics/js/story_contract.js -- THE PINNED INTERFACE between the story engine (script_vm.js, town.js, scene.js, beats.js: Kanto, builder A)
// and a second engine table / beat file (script_ops_emer.js + story.beats.johto.json: Johto, builder B). Types, a frozen stub, and the conformance
// checks the tests run on every table and beat file. Nothing else lives here. Pure ES module.
//
// OpsTable = {                                     one per engine (script_ops_frlg.js OPS_FRLG; script_ops_emer.js for the Emerald engine)
//   engine: 'frlg' | 'emer',
//   len(rom, pc) -> n | -1,                        bytes of the command at pc; -1 = this table does not know the opcode (the VM stops the scene cleanly)
//   args(rom, pc) -> { op, name, a: [...], next } | null     decoded arguments (u8 / u16 / u32 values; pointer arguments as FILE offsets, -1 = none);
//                                                  trainerbattle's single argument is trainerbattle(rom, pc)'s object
//   name(op) -> string | null,
//   movement(code) -> { kind: 'walk'|'face'|'inplace'|'jump'|'slide'|'delay'|'emote'|'hide'|'show'|'end'|'noop', dir?, frames, tiles?, emote? },
//   trainerbattle(rom, pc) -> { type, trainer, local, intro, defeat, cont, notEnough, victory, next },   (file offsets, -1 = none)
//   terminal(name) -> bool,                        the command ends straight-line code (end, return, goto ...)
//   stdScripts: file offset of gStdScripts, stdCount,
//   newGame: file offset of the new-game flag script (run once, headless, at NEW GAME) | -1,
//   trainerFlag(id) -> flag id,
//   textCodes: { player, str1, str2, str3, rival, scroll, box, line, ext, buf, end, extLen: [] },
//   mapScriptsAt: the map-header offset of the map-scripts pointer (8 in both engines), mapGroups: file offset of gMapGroups,
//   specials: { [id]: meaning } (the allowlist: 'heal', 'nickname', 'dexCount', 'none', 'nameEntry' ...; any other special returns 0),
//   objectGfxVarBase, gfxVar0, counterBehavior, waterBehaviors: [], ledges: { [behavior]: dir }, playerGfx,
//   callnative?(target) -> inline argument bytes | undefined   (Emerald hacks: SoulGold's callnative carries inline arguments)
//   stdStrings?: file offset of gStdStrings (bufferstdstring's table: the pocket names of the item-gift lines),
//   itemPocket?(rom, item) -> the item record's pocket (checkitemtype; the ROM's own script turns it into a std-string index)
//   fieldFx?: field_fx.js FIELD_FX.* (the ground field effects' ROM tables + behaviours; absent: town.js shows none), owInfoPointers?, owInfoCount?
//   catchDemo?: { special, specialCmd, ball, bufMon, bufItem, bgmCode, text: { appeared, what, used, gotcha } }   [teach] the ROM's tutorial battle
//                                                  (special meaning 'catchDemo'; catch_demo.js reads its Pokemon from the ROM's code)
// }
//
// createVm({ rom, ops, state, host }) -> Vm          script_vm.js (state = { vars, flags }, plain JSON objects owned by the save)
//   Vm.start(addr, ctx?) / Vm.run(budget?) -> { wait } | { done }   / Vm.resume(value?) / Vm.snapshot() (plain JSON) / Vm.busy()
//   host = { message(textAddr, bufs), closeMessage(), move(obj, movAddr), object(op, id, x, y, dir?), fade(mode), audio(kind, id, arg?),
//            battle({ trainer, type, intro, defeat, victory, cont, next }), warp(g, n, warpId, x, y), givemon(species, level) -> u16,
//            item(op, id, n) -> u16, special(id) -> u16, monpic(species|null, x, y), door(op, x, y), metatile(x, y, id, collision), facePlayer(),
//            lock(all), release(all), playerXY() -> [x, y], party() -> count, mart(listAddr) }
//   every host function is optional: a missing one is a no-op returning 0.
//
// Beat = { id, kind: 'scene'|'town'|'battle'|'chapter', map: { group, num },
//          trigger: { coord: index } | { object: localId } | { bg: index } | { mapScript: { type, var, value } } | { script: fileOffset },
//          stage?: stage id (battle beats), requires: [beat ids], optional?: bool }
// Chapter = { id, title: { section } , start: { map, x, y, dir } | null, area: [[group, num], ...], until: Cond, beats: [Beat ...], node?: world node id,
//             stages?: [stage ids this chapter's battles hand off to], requires: [chapter ids] }
//             when?: Cond, optional?: bool   ([story:parts] story_parts.js: a ROM gate besides `requires`; a side chapter)
// Beat.chain?: [trigger ...]   ([story:full-2]) the triggers the player sets off next on the same map; a headless run (settle, a world-map clear) runs them on
//             at once after the beat's own, with no map load between (temp flags stay)
// Cond = { var, op: '=='|'>='|'!=', value } | { flag, set: bool } | { all: [Cond] } | { any: [Cond] } ([story:k3]) | { seen: beatId }
// BeatFile = { schema: 1, zone, rom: 'uv'|'sg', engine: 'frlg'|'emer', start: { map, x, y, dir }, chapters: [Chapter] }

export const CONTRACT_VERSION = 1;
export const BEAT_KINDS = Object.freeze(['scene', 'town', 'battle', 'chapter']);
export const WAIT_KINDS = Object.freeze(['text', 'button', 'move', 'fade', 'sound', 'delay', 'choice', 'battle', 'warp', 'givemon', 'door', 'stop']);
export const MOVE_KINDS = Object.freeze(['walk', 'face', 'inplace', 'jump', 'slide', 'delay', 'emote', 'hide', 'show', 'end', 'noop']);
export const HOST_KEYS = Object.freeze(['message', 'closeMessage', 'move', 'object', 'fade', 'audio', 'battle', 'warp', 'givemon', 'item', 'special', 'monpic', 'door', 'metatile', 'facePlayer', 'lock', 'release', 'playerXY', 'party', 'mart']);

/** A host whose every callback is a no-op (the VM's headless runs and the conformance test start from it). */
export const STUB_HOST = Object.freeze(Object.fromEntries(HOST_KEYS.map((k) => [k, () => 0])));

/** The problems of an OpsTable (an empty list = it conforms). `rom` optional: with it, the std-script table is checked to hold ROM pointers. */
export function checkOps(ops, rom = null) {
  const bad = [];
  if (!ops || typeof ops !== 'object') return ['not an object'];
  if (!['frlg', 'emer'].includes(ops.engine)) bad.push('engine');
  for (const f of ['len', 'args', 'name', 'movement', 'trainerbattle', 'terminal', 'trainerFlag']) if (typeof ops[f] !== 'function') bad.push(f + ' is not a function');
  for (const k of ['stdScripts', 'stdCount', 'mapScriptsAt']) if (!Number.isInteger(ops[k])) bad.push(k);
  if (!ops.textCodes || !Array.isArray(ops.textCodes.extLen)) bad.push('textCodes');
  if (typeof ops.movement === 'function') for (let c = 0; c < 256; c++) { const m = ops.movement(c); if (!m || !MOVE_KINDS.includes(m.kind) || !(m.frames >= 0)) { bad.push('movement ' + c); break; } }
  if (rom && Number.isInteger(ops.stdScripts)) {
    for (let i = 0; i < ops.stdCount; i++) { const p = (rom[ops.stdScripts + 4 * i] | (rom[ops.stdScripts + 4 * i + 1] << 8) | (rom[ops.stdScripts + 4 * i + 2] << 16) | (rom[ops.stdScripts + 4 * i + 3] << 24)) >>> 0; if (!(p >= 0x08000000 && p - 0x08000000 < rom.length)) { bad.push('std ' + i); break; } }
  }
  return bad;
}

const isMap = (m) => m && Number.isInteger(m.group) && Number.isInteger(m.num);
function triggerOk(t) {
  if (!t || typeof t !== 'object') return false;
  if ('coord' in t) return Number.isInteger(t.coord);
  if ('object' in t) return Number.isInteger(t.object);
  if ('bg' in t) return Number.isInteger(t.bg);
  if ('script' in t) return Number.isInteger(t.script) && t.script > 0;
  if ('mapScript' in t) return !!t.mapScript && Number.isInteger(t.mapScript.type) && Number.isInteger(t.mapScript.var) && Number.isInteger(t.mapScript.value);
  return false;
}
export function condOk(c) {
  if (!c || typeof c !== 'object') return false;
  if (Array.isArray(c.all)) return c.all.every(condOk);
  if (Array.isArray(c.any)) return c.any.length > 0 && c.any.every(condOk);     // [story:k3] one of (the Catacombs' three statues: the one the room chose)
  if ('seen' in c) return typeof c.seen === 'string';
  if ('flag' in c) return Number.isInteger(c.flag) && typeof c.set === 'boolean';
  return Number.isInteger(c.var) && ['==', '>=', '!=', '<'].includes(c.op) && Number.isInteger(c.value);
}
/** The problems of a beat file (an empty list = it conforms): ids unique, every `requires` names an earlier id, every map / trigger well formed. */
export function checkBeatFile(bf) {
  const bad = [];
  if (!bf || bf.schema !== 1 || typeof bf.zone !== 'string' || !Array.isArray(bf.chapters)) return ['not a schema-1 beat file'];
  if (!['frlg', 'emer'].includes(bf.engine)) bad.push('engine');
  const chapters = new Set(), beats = new Set();
  for (const ch of bf.chapters) {
    if (typeof ch.id !== 'string' || chapters.has(ch.id)) bad.push('chapter id ' + ch.id);
    for (const r of ch.requires || []) if (!chapters.has(r)) bad.push('chapter ' + ch.id + ' requires a later or unknown ' + r);
    chapters.add(ch.id);
    if (!Array.isArray(ch.area) || !ch.area.every((a) => Array.isArray(a) && a.length === 2 && a.every(Number.isInteger))) bad.push('chapter ' + ch.id + ' area');
    if (ch.start && !(isMap(ch.start.map) && Number.isInteger(ch.start.x) && Number.isInteger(ch.start.y))) bad.push('chapter ' + ch.id + ' start');
    if (!condOk(ch.until)) bad.push('chapter ' + ch.id + ' until');
    if (ch.when !== undefined && !condOk(ch.when)) bad.push('chapter ' + ch.id + ' when');          // [story:parts] story_parts.js
    if (ch.optional !== undefined && typeof ch.optional !== 'boolean') bad.push('chapter ' + ch.id + ' optional');
    for (const b of ch.beats || []) {
      if (typeof b.id !== 'string' || beats.has(b.id)) bad.push('beat id ' + b.id);
      if (!BEAT_KINDS.includes(b.kind)) bad.push('beat ' + b.id + ' kind');
      if (!isMap(b.map)) bad.push('beat ' + b.id + ' map');
      if (b.kind !== 'chapter' && !triggerOk(b.trigger)) bad.push('beat ' + b.id + ' trigger');
      if (b.chain !== undefined && !(Array.isArray(b.chain) && b.chain.every(triggerOk))) bad.push('beat ' + b.id + ' chain');   // [story:full-2] story_mode.js runBeat
      for (const r of b.requires || []) if (!beats.has(r)) bad.push('beat ' + b.id + ' requires a later or unknown ' + r);
      beats.add(b.id);
    }
  }
  return bad;
}
