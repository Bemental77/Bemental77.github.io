// pokemonTactics/js/stage_doors.js -- A STAGE'S OPENED DOORS, read from the ROM's own scripts. A gym or a dungeon whose rooms the cartridge opens with
// scripts (the Cinnabar Gym's quiz doors, the Pokemon Mansion's statue switches) is walled shut in its map layout; a stage cut from it would leave
// the trainers in rooms no unit can reach. A story.manifest.json stage may name those scripts, `doors: [file offset ...]`: every setmetatile they
// can run (every branch, read statically, nothing executed) whose collision argument is 0 opens that map cell on the stage's grid (field.js).
//
//   doorCells(rom, ops, addrs) -> [[x, y], ...]     map cells (deduplicated, in the order met)
//
// NOTHING ROM-DERIVED IS WRITTEN HERE. Pure ES module.

const BRANCH = { goto: 0, call: 0, goto_if: 1, call_if: 1 };

export function doorCells(rom, ops, addrs, limit = 2000) {
  const out = [], have = new Set(), seen = new Set(), q = [...(addrs || [])];
  while (q.length && seen.size < limit) {
    let pc = q.shift();
    while (pc > 0 && pc < rom.length && !seen.has(pc) && seen.size < limit) {
      seen.add(pc);
      const d = ops.args(rom, pc);
      if (!d) break;
      const a = d.a || [];
      if (d.name === 'setmetatile' && a[3] === 0 && a[0] < 0x4000 && a[1] < 0x4000) { const k = a[0] + ',' + a[1]; if (!have.has(k)) { have.add(k); out.push([a[0], a[1]]); } }
      if (d.name in BRANCH && a[BRANCH[d.name]] > 0) q.push(a[BRANCH[d.name]]);
      if (ops.terminal(d.name) && !d.name.endsWith('_if')) break;
      pc = d.next;
    }
  }
  return out;
}
