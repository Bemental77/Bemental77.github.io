// pokemonTactics/js/machines.js -- TMs AND HMs: what the run holds, who can learn what, and using one (RULES.md "TMs and HMs").
//
//   machineRows(pack, { bag, storyItems, storyItem0 })  -> [{ k, kind, number, move, count, item, sid }]   the zone's machines the run holds, in the ROM's
//                                                          machine-table order (TM01.., then HM01..); count Infinity for an HM (the series: never used up)
//   compat(pack, member, move, known)                   -> 'able' | 'learned' | 'not'      the zone ROM's TM/HM table (pack species.teachable);
//                                                          known: the moves the member knows now (progress.js movesOf)
//   spendMachine(run, zone, entry, storyItem0)          -> a NEW run with the TM used up (an HM is kept; the run is returned unchanged)
//
// WHERE A ZONE'S MACHINES ARE HELD (two ROM engines):
//   SoulGold (Johto, SoulGold's Kanto): every TM / HM is a bag item (pack.machines[k].item, the ROM's own TM01 .. HM10 records), so the run's BAG
//     holds them (run.bag). A story script's additem also counts it in the story's own bag (run.story[zone].items, the same ROM numbers): both go down.
//   A FireRed-engine ROM (Ultra Violet's Kanto): its machines have no item in SoulGold's numbering (pack.machines[k].item 0: the names differ,
//     "TM26" against "TM26 Earthquake"), so they stay in the story's own bag only, as ITEM_TM01 + k (k: the ROM's machine table, HM01 = k 50):
//     storyItem0 is that ITEM_TM01 number (script_ops_frlg.js tmItem0). The BAG lists them from there.
// The series' rule (Gold / Silver / Crystal, HeartGold / SoulGold, FireRed): a TM is used up when its move is learned; an HM is not.
// Pure ES module: no DOM, no clock, no storage. Never changes its input.

const n0 = (v) => (Number.isInteger(v) && v > 0 ? v : 0);

export function machineRows(pack, { bag = {}, storyItems = {}, storyItem0 = 0 } = {}) {
  const out = [];
  (pack.machines || []).forEach((m, k) => {
    if (!m || !(m.move > 0)) return;
    const fromBag = m.item > 0, sid = fromBag ? 0 : storyItem0 > 0 ? storyItem0 + k : 0;
    const have = fromBag ? n0((bag || {})[m.item]) : sid ? n0((storyItems || {})[String(sid)]) : 0;
    if (!have) return;
    out.push({ k, kind: m.kind === 'HM' ? 'HM' : 'TM', number: m.number | 0, move: m.move, count: m.kind === 'HM' ? Infinity : have, item: m.item | 0, sid });
  });
  return out;
}

export function compat(pack, member, move, known = []) {
  const sp = pack.species[member && member.species];
  if (!sp) return 'not';
  if ((known || []).includes(move)) return 'learned';
  return (sp.teachable || []).includes(move) ? 'able' : 'not';
}

export function spendMachine(run, zone, entry, storyItem0 = 0) {
  if (!entry || entry.kind === 'HM') return run;
  const r = JSON.parse(JSON.stringify(run));
  const S = r.story && r.story[zone];
  const drop = (obj, key) => { if (!obj) return; const v = n0(obj[key]); if (v > 1) obj[key] = v - 1; else delete obj[key]; };
  if (entry.item > 0) { drop(r.bag || (r.bag = {}), String(entry.item)); if (S && S.items) drop(S.items, String(entry.item)); }
  else if (entry.sid > 0 && S && S.items) drop(S.items, String(entry.sid));
  return r;
}
