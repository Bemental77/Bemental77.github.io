// tools/pokemonTactics_genre_lib.mjs -- helpers shared by the tactics-genre tests (danger, tempo, retreat, terrain, objective, ai, turnwheel,
// initiative). TEST-ONLY. Builds the quick battle and the campaign from the ROM (nothing ROM-derived is written), drives the campaign state machine to a
// story stage with a chosen roster, plays a stage with the scripted player, and keeps the genre goldens (pokemonTactics/genre.golden.json: FNV-1a 32
// hashes of the RGBA only, never pixels).
import fs from 'node:fs';
import path from 'node:path';
import { readRom, tmod, tfile, root, fnv, outDir } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';
import { writePNG, scaleRGBA } from './arena_png.mjs';

const rd = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
export const rom = readRom();
export const manifest = rd(tfile('stage.manifest.json'));
export const storyManifest = rd(tfile('story.manifest.json'));
export const textManifest = rd(path.join(root, 'pokemonarena', 'text_manifest.json'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const { newMember } = await tmod('progress.js');
export const G = buildCampaignGame({ rom, manifest, storyManifest, textManifest });
export const quick = G.quick;
export const pack = G.kit.pack;

/** Tick the stage model until nothing is shown and it is the player's turn (or the stage is over). */
export function settle(T, m, max = 20000) {
  for (let i = 0; i < max && (T.busy(m) && !(m.sim && m.sim.over && m.scene === 'result')); i++) m = T.tick(m).model;
  return m;
}
/** A campaign model inside story stage `idx` (by id or index), with `species` at `level`, battle seed chosen by `seed` (the run seed). */
export function campaignStage(stage, { species = [152, 155, 158], level = 9, seed = 1, speed = '2x', held = [], levels = null } = {}) {   // levels: one level per member (default: all `level`)
  const idx = typeof stage === 'number' ? stage : G.story.stages.findIndex((s) => s.id === stage);
  const node = G.region.nodes[G.C.nodeOfStage(idx)].id;
  const roster = species.map((sp, i) => ({ ...newMember(pack, sp, levels && levels[i] ? levels[i] : level), held: held[i] | 0 }));
  const run = { starter: species[0], roster, cleared: idx, at: node, bag: {} };
  let c = G.C.init({ seed, saved: { run, battle: null, at: 0 }, speed });
  c = G.press(c, 'a').model;                        // CONTINUE -> the world map at the node
  c = G.press(c, 'a').model;                        // A on the node -> its menu on the waiting stage
  c = G.press(c, 'a').model;                        // the stage -> DEPLOY
  c = G.press(c, 'start').model;                    // BEGIN
  if (c.scene !== 'battle') throw new Error('campaignStage: not in battle (' + c.scene + ')');
  return c;
}
/** Play the campaign's current stage with the scripted player until it leaves the battle (won, lost, retreated) or `maxSteps`. */
export function playCampaignStage(c, { maxSteps = 400000, onStep = null } = {}) {
  const game = G.C.stage(c).game, p = makePlayer(game);
  let steps = 0, effects = [];
  for (; steps < maxSteps && c.scene === 'battle'; steps++) {
    const k = p.next(c.inner);
    const r = k === 'tick' || k === null ? G.tick(c) : G.press(c, k);
    c = r.model; effects.push(...r.effects);
    if (onStep) onStep(c, k);
  }
  return { c, steps, effects };
}
export const frameHash = (f) => fnv(f.rgba);
const GOLD = tfile('genre.golden.json');
export function goldens(update) {
  const old = fs.existsSync(GOLD) ? rd(GOLD).frames : {};
  const now = {};
  return {
    check(c, name, hash) { now[name] = hash; if (!update) c.eq(hash, old[name], 'golden frame: ' + name); },
    write() {
      if (!update) return;
      const merged = { ...old, ...now };
      fs.writeFileSync(GOLD, JSON.stringify({ schema: 1, note: 'FNV-1a 32 of the 240x160 RGBA of each named tactics-genre frame (tools/pokemonTactics_*_test.mjs --update). Hashes only: no pixels.', frames: Object.fromEntries(Object.keys(merged).sort().map((k) => [k, merged[k]])) }, null, 2) + '\n');
      console.log('wrote ' + GOLD);
    },
  };
}
/** A PNG of a frame (2x) for a person to look at (GENRE_SHOTS, else TACTICS_OUT/genre). */
export function png(frame, name) {
  const dir = process.env.GENRE_SHOTS || outDir('genre');
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, name + '.png');
  writePNG(p, 480, 320, scaleRGBA(240, 160, frame.rgba, 2).rgba);
  return p;
}
