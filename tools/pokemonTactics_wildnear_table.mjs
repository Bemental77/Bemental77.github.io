// tools/pokemonTactics_wildnear_table.mjs -- prints, for every route node with wild Pokemon in Johto (SoulGold) and Kanto (Ultra Violet), where a
// wild battle's foes START relative to the player's squad: for each foe, the walking steps (a plain land walker, terrain.js stepTo) and the Manhattan
// distance from the NEAREST deploy cell (the cell a member starts on, sim.createState). The cells are read from the real opening state
// (game.replay(seed, [])), so the table reports whatever the build in this tree does.
//
//   node tools/pokemonTactics_wildnear_table.mjs            the table (4 members, 4 foes drawn with drawWild(table, 7, 4), battle seed 1)
//   node tools/pokemonTactics_wildnear_table.mjs --json     the same rows as JSON
import fs from 'node:fs';
import path from 'node:path';
import { readRom, tmod, tfile, root } from './pokemonTactics_lib.mjs';

const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const rom = readRom();
const UV_PATH = process.env.TACTICS_UV || path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
const uvBuf = fs.readFileSync(UV_PATH), uv = new Uint8Array(uvBuf.buffer, uvBuf.byteOffset, uvBuf.length);
const manifest = rd(tfile('stage.manifest.json')), storyManifest = rd(tfile('story.manifest.json')), textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const W = await tmod('world.js');
const T = await tmod('terrain.js');
const { buildCampaignGame } = await tmod('campaign_game.js');
const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest, uv });

/** Walking steps from every cell of `from` (multi-source BFS, terrain.js stepTo for a land walker: no water, ledges one way). */
function walkSteps(terrain, from) {
  const n = terrain.w * terrain.h, d = new Array(n).fill(-1), q = [];
  for (const c of from) { if (d[c] < 0) { d[c] = 0; q.push(c); } }
  const walker = { traits: {} };
  for (let i = 0; i < q.length; i++) for (const dir of T.DIRS) { const s = T.stepTo(terrain, walker, q[i], dir); if (s && d[s.to] < 0) { d[s.to] = d[q[i]] + 1; q.push(s.to); } }
  return d;
}

function tableRows() {
  const rows = [];
  for (const zone of ['johto', 'kanto-uv']) {
    const Z = G.regions[zone], nodes = Z.region.nodes, starter = Z.story.starters[0].species;
    const members = [0, 1, 2, 3].map(() => ({ species: starter, level: 10, exp: 0, held: 0 }));
    nodes.forEach((nd, i) => {
      if (!nd.wild || !nd.field) return;
      const d = W.drawWild(nd.wild, 7, 4);
      const g = Z.wildGame(i, d.foes, members, {});
      const st = g.replay(1, []).state, w = st.terrain.w;
      const deploy = st.units.filter((u) => u.side === 0).map((u) => u.cell);
      const steps = walkSteps(st.terrain, deploy);
      const man = (c) => Math.min(...deploy.map((p) => Math.abs((p % w) - (c % w)) + Math.abs(((p / w) | 0) - ((c / w) | 0))));
      const foes = st.units.filter((u) => u.side === 1).map((u) => ({ cell: u.cell, steps: steps[u.cell], man: man(u.cell), grass: st.terrain.cls[u.cell] === T.CLASS.GRASS }));
      rows.push({ zone, node: nd.id, field: nd.field.id, size: st.terrain.w + 'x' + st.terrain.h, deploy, foes });
    });
  }
  return rows;
}

{
  const rows = tableRows();
  if (process.argv.includes('--json')) { console.log(JSON.stringify(rows)); process.exit(0); }
  console.log('zone      node                 field size  foes: steps/manhattan (g = on a grass cell)   min..max steps');
  for (const r of rows) {
    const s = r.foes.map((f) => f.steps);
    console.log(r.zone.padEnd(9), r.node.padEnd(20), r.size.padEnd(10), r.foes.map((f) => (f.steps + '/' + f.man + (f.grass ? 'g' : ' ')).padStart(7)).join(' '), '  ', Math.min(...s) + '..' + Math.max(...s));
  }
  const all = rows.flatMap((r) => r.foes.map((f) => f.steps));
  console.log('nodes', rows.length, 'foes', all.length, 'steps min', Math.min(...all), 'max', Math.max(...all), 'mean', (all.reduce((a, b) => a + b, 0) / all.length).toFixed(2), 'unreachable', all.filter((x) => x < 0).length);
}
