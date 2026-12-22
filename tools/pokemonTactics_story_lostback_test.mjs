// tools/pokemonTactics_story_lostback_test.mjs -- (playtest:lostback) A STORY BATTLE LOST ON A STEP TRIGGER COMES AGAIN. The owner: "look for more
// issues like the nugget rocket, getting stuck on brock and the path to cerulean, places that feel like its soft locked".
// A battle that starts when the player steps on a tile (a coord event: Eusine on Cianwood's beach, the rival on Nugget Bridge) lost and left with
// BACK used to leave the player standing ON the tile, where the trigger never fires again (it fires on a step). In Cianwood the story then waited
// on Eusine's stage: Chuck would not fight and nothing said why. Now the player stands one step back, facing the tile, and the next step plays the
// scene again (the ROM whites out to a Center with the trigger still waiting on the road).
//   Johto: a save at Eusine's stage, the chapter played (the suite's autoplay), Eusine's battle lost with a weak team, BACK: the player is one step
//   off the trigger, facing it; one step on fights Eusine again; won, the chapter is played on to the next one (JASMINE).
//   Kanto: the Cerulean rival (Nugget Bridge's step trigger) lost the same way: one step back, facing it; one step on fights the rival again.
//   node tools/pokemonTactics_story_lostback_test.mjs
import fs from 'node:fs';
import { makeCounter, J, tmod, tfile } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, buildStoryGame, makeDriver, beatFile, storyWithParts, JOHTO } from './pokemonTactics_story_lib.mjs';
import { createAutoplay } from './pokemonTactics_story_autoplay.mjs';
import { makeWalker } from './pokemonTactics_story_walk.mjs';

const c = makeCounter('story lost back');
const P = await tmod('progress.js');
const { mapConnections } = await tmod('town.js');
const DXY = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** d.fight replaced for the first battle: lost with one L2 Magikarp, then BACK on the loss screen; later battles fought as the suite does */
function loseFirst(G, d, pack, onLost) {
  const real = d.fight; let n = 0;
  d.fight = (...a) => {
    if (d.c.scene !== 'deploy' || n++ > 0) return real(...a);
    const keep = d.c.run.roster; d.c.run.roster = [P.newMember(pack, 129, 2)]; d.c.deploy = [0];
    const r = real(0);
    const retry = () => !!(d.view().menu && d.view().menu.rows && d.view().menu.rows.some((x) => x.id === 'retry'));
    for (let i = 0; i < 20 && d.c.scene === 'lost' && !retry(); i++) d.press('a');
    const lost = d.c.scene === 'lost';
    if (lost) { if (d.c.lost.cur === 0) d.press('down'); d.press('a'); }
    for (let i = 0; i < 200 && ['caught', 'story'].includes(d.c.scene); i++) d.press('a');
    d.c.run.roster = keep;
    onLost(r, lost);
    throw new Error('LOST');
  };
  return real;
}
/** after the loss: where the player stands against the trigger tile; one step onto it; the scene played to the battle */
function stepOn(d, tile, label) {
  d.idle();
  const p = d.c.ow.player, [dx, dy] = DXY[p.dir] || [0, 0];
  c.ok(!(p.x === tile.x && p.y === tile.y), label + ': after BACK the player is not left on the trigger tile', d.where());
  c.ok(p.x + dx === tile.x && p.y + dy === tile.y, label + ': the player stands one step from it, facing it', d.where() + ' ' + p.dir);
  d.step(p.dir);
  c.eq(d.c.ow.player.x + ',' + d.c.ow.player.y, tile.x + ',' + tile.y, label + ': one step puts the player back on the tile');
  const s = d.scene();
  c.eq(s, 'deploy', label + ': the step plays the scene again, to the battle');
}

/* 1. Johto: Eusine in Cianwood */
{
  const G = await buildJohtoGame({ parts: true });
  if (!G) console.log('SKIP Johto: no ROM');
  else {
    const R = G.regions[JOHTO], M = R.storyMode, pack = R.pack, ST = R.story.stages;
    const SM = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
    const bf = (await storyWithParts(SM, { [JOHTO]: beatFile(JOHTO) })).beatFiles[JOHTO];
    const k = ST.findIndex((s) => s.id === 'cianwood-eusine');
    c.ok(k > 0, 'Eusine\'s stage is in the Johto story', J(k));
    const save = P.decodeSave(pack, JSON.stringify({ v: P.SAVE_SCHEMA, kind: 'tactics.campaign', run: { starter: 155, roster: [P.newMember(pack, 155, 40)], cleared: k, at: 'newbark', bag: {}, region: 'johto' }, battle: null, at: 1 }), ST.length, G.saveWorld);
    const d = makeDriver(G, 11, JOHTO); d.c = G.C.init({ seed: 11, saved: save }); d.press('a');
    d.c.run.roster = [155, 248, 149, 6, 130, 65].map((sp) => P.newMember(pack, sp, 60));
    c.eq(M.B.active(d.S()).id, 'cianwood', 'the save opens on the CIANWOOD chapter');
    let at = null, how = null;
    const real = loseFirst(G, d, pack, (r, lost) => { how = r; at = { stage: d.c.battle ? d.c.battle.stage : null, lost }; });
    const auto = () => createAutoplay(G, d, JOHTO, bf, { fieldScripts: [0x336f92, 0x3372c9, 0x33708d], connections: mapConnections });
    try { auto().play({ stopAt: 'jasmine' }); } catch (e) { if (!String(e).includes('LOST')) throw e; }
    c.ok(!!at && at.lost && how === 'lost', 'Eusine\'s battle is lost and left with BACK', J({ at, how }));
    c.ok(d.c.scene === 'ow' && d.c.ow.map.group === 0 && d.c.ow.map.num === 7, 'back in Cianwood after the loss', d.c.scene + ' ' + (d.c.ow ? d.where() : ''));
    c.eq(d.c.run.cleared, k, 'Eusine\'s stage is not won');
    const tile = (G.regions[JOHTO].world.map(0, 7).events.coords || [])[0];
    stepOn(d, tile, 'Eusine');
    d.fight = real;
    c.eq(d.fight(), 'won', 'Eusine is fought again and beaten');
    c.eq(d.c.run.cleared, k + 1, '... his stage is won');
    const r = auto().play({ stopAt: 'jasmine' });
    c.eq(r.chapter, 'jasmine', 'the CIANWOOD chapter is played on to the next one (Chuck fights, the badge, the medicine)', r.log.slice(-4).join(' | '));
  }
}

/* 2. Kanto: the Cerulean rival on Nugget Bridge's step trigger */
{
  const G = await buildStoryGame();
  if (!G) console.log('SKIP Kanto: no ROM');
  else {
    const R = G.regions['kanto-uv'], pack = R.pack, KW = makeWalker(G);
    const k = R.story.stages.findIndex((s) => s.id === 'cerulean-rival');
    c.ok(k > 0, 'the Cerulean rival\'s stage is in the Kanto story', J(k));
    const d = KW.cont(k, 7);
    let at = null;
    const real = loseFirst(G, d, pack, (r, lost) => { at = { r, lost, where: d.c.ow ? d.where() : d.c.scene }; });
    try { KW.playStory(d, { last: 'cerulean' }); } catch (e) { if (!String(e).includes('LOST')) throw e; }
    c.ok(!!at && at.lost, 'the rival\'s battle is lost and left with BACK', J(at));
    const m = d.c.ow.map, ev = R.world.map(m.group, m.num).events.coords || [];
    const o = d.c.ow.player, [dx, dy] = DXY[o.dir] || [0, 0];
    const tile = ev.find((q) => q.x === o.x + dx && q.y === o.y + dy) || ev.find((q) => q.x === o.x && q.y === o.y) || { x: -1, y: -1 };
    stepOn(d, tile, 'Cerulean rival');
    d.fight = real;
    c.eq(d.fight(), 'won', 'the rival is fought again and beaten');
    c.eq(d.c.run.cleared, k + 1, '... the stage is won');
  }
}
c.finish();
