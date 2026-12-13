// tools/mtg_cardnames.mjs - writes mtg/cardnames.json: every card name the Wagic engine in mtg/wagic.data can put in a deck, plus which of them
// the engine accepts as a commander. Read straight from the shipped data package (the table in mtg/wagic.js gives each file's byte range), so it
// is the engine's own list and not a guess.
//   Names = a primitive (sets/primitives/*.txt `name=`) that is also listed in some sets/<SET>/_cards.dat (`primitive=`); the engine looks a deck line up
//           by exact lower-case name among those (MTGAllCards::getCardByName, MTGDeck.cpp:825).
//   Commander-eligible = what MTGDeck.cpp:1001-1040 checks: type has Legendary AND (Creature | ability canbecommander | Background).
//   k = one char per name, base-36 of: colours in the mana cost (W=1 U=2 B=4 R=8 G=16) + 32 if it is a Basic land. The engine's Commander start-up
//       (MTGGameZones.cpp:75-125) leaves out a non-basic card that shares no colour with the commander, and a second copy of a non-basic card.
// usage: node tools/mtg_cardnames.mjs        (run from the repo root, again whenever mtg/wagic.data is rebuilt)
import fs from 'fs';
const js = fs.readFileSync('mtg/wagic.js', 'utf8'), data = fs.readFileSync('mtg/wagic.data');
const i = js.indexOf('loadPackage({') + 12, k = js.indexOf('"remote_package_size"', i);
const files = JSON.parse(js.slice(i, js.indexOf('}', k) + 1)).files;
const text = (f) => data.subarray(f.start, f.end).toString('utf8').split(/\r?\n/);
const inSets = new Set();
for (const f of files) if (/^\/Res\/sets\/[^/]+\/_cards\.dat$/.test(f.filename)) for (const l of text(f)) { const m = /^primitive=(.*)$/.exec(l); if (m) inSets.add(m[1].trim()); }
const info = new Map();                                              // name -> eligible (first definition wins, like the engine's "primitives conflict")
for (const f of files) {
  if (!/^\/Res\/sets\/primitives\/(?!_)[^/]+\.txt$/.test(f.filename)) continue;
  let name = null, type = '', sub = '', ab = '', mana = '';
  const flush = () => { if (name !== null && !info.has(name)) { const all = type + ' ' + sub; let k = 0; for (const t of mana.match(/\{[^}]*\}/g) || []) { if (/W/i.test(t)) k |= 1; if (/U/i.test(t)) k |= 2; if (/B/i.test(t)) k |= 4; if (/R/i.test(t)) k |= 8; if (/G/i.test(t)) k |= 16; } if (/\bBasic\b/.test(type)) k |= 32; info.set(name, { ok: /\bLegendary\b/.test(type) && (/\bCreature\b/.test(type) || /\bBackground\b/.test(all) || /\bcanbecommander\b/.test(ab)), k }); } name = null; type = sub = ab = mana = ''; };
  for (const l of text(f)) {
    if (l === '[card]') { flush(); continue; }
    if (l.startsWith('name=')) name = l.slice(5).trim(); else if (l.startsWith('type=')) type = l.slice(5); else if (l.startsWith('subtype=')) sub = l.slice(8); else if (l.startsWith('abilities=')) ab = l.slice(10); else if (l.startsWith('mana=')) mana = l.slice(5);
  }
  flush();
}
const n = [], c = []; let kk = '';
for (const [name, v] of [...info].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (inSets.has(name)) { if (v.ok) c.push(n.length); n.push(name); kk += v.k.toString(36); }
fs.writeFileSync('mtg/cardnames.json', JSON.stringify({ v: 2, n, c, k: kk }));
console.log('names', n.length, 'commander-eligible', c.length, 'bytes', fs.statSync('mtg/cardnames.json').size);
