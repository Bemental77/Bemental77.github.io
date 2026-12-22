// tools/pokemonTactics_follow_test.mjs -- OPTIONS > FOLLOWERS (SoulGold's option; RULES.md "Followers"): OFF (the default) keeps today's overworld;
// ON, the first Pokemon with HP walks a tile behind the player in its own ROM follower sprite, taking each tile the player leaves, a step with each
// of the player's; after a warp it waits on the player's tile until the player walks off; none on the Kanto zone (its ROM has no follower sprites).
//   node tools/pokemonTactics_follow_test.mjs
// NOTHING ROM-DERIVED IS WRITTEN HERE: the guide's line and the sprite are read from the ROM at run time.
import { makeCounter, J } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, buildStoryGame, makeDriver, playOpening, JOHTO } from './pokemonTactics_story_lib.mjs';
import { word } from '../pokemonTactics/js/words.js';

const c = makeCounter('followers');
const G = await buildJohtoGame();
if (!G) { console.log('SKIP: no ROM'); c.finish(); process.exit(0); }
const C = G.C;

/* ---- 1. the OPTIONS row ---- */
{
  const m = { ...C.init({ seed: 1 }), scene: 'options', opt: 0 };
  const rows = C.view(m).title.menu.rows, ids = rows.map((r) => r.id), i = ids.indexOf('follow');
  c.ok(i === ids.indexOf('lvcap') + 1 && rows[i].label === word('followOff'), 'FOLLOWERS follows LEVEL CAPS (as in SoulGold), OFF by default', J(ids));
  const o = C.press({ ...m, opt: i }, 'a');
  c.ok(o.model.follow === 'on' && o.effects.some((e) => e.type === 'followers' && e.value === 'on'), 'A: ON (saved by the page)', J(o.effects));
  c.eq([C.init({ seed: 1, follow: 'on' }).follow, C.init({ seed: 1, follow: 1 }).follow, C.init({ seed: 1 }).follow], ['on', 'off', 'off'], 'the page hands it back; anything else: OFF');
  const t = G.kit.lines.opt('optFollow'), gd = C.view(C.press({ ...m, opt: i }, 'select').model).title.guide;
  c.ok(typeof t === 'string' && /^Shows your first usable Pok/.test(t) && gd && gd.rom && gd.lines.join('\n') === t, 'its guide: the ROM\'s own line', J(gd));
}

/* ---- 2. New Bark Town, after the friend's battle ---- */
const d = makeDriver(G, 7, JOHTO);
const p = (dd, _n, ans) => dd.scene(ans);
d.newGame(); d.fx.length = 0; d.tick(30);
d.go(9, 3); p(d, 'clock'); d.go(9, 2); d.go(10, 3); p(d, 'mom', null, 3); d.door(0); p(d, 'marill');
d.walk(10, 9); d.step('up'); d.walk(6, 7);
const o = d.c.ow.objs.find((q) => q.id === 5); d.go(o.x, o.y + 2); d.go(o.x, o.y + 1); d.face('up'); d.press('a');
p(d, 'starter', (ch) => (ch.kind === 'starter' ? 1 : ch.cur), 1); d.walk(8, 6); p(d, 'errand'); d.walk(6, 12); p(d, 'aide'); d.step('down'); p(d, 'friend');
d.c.run.roster = [{ ...d.c.run.roster[0], level: 12 }];
c.eq(d.fight(), 'won', 'the friend\'s battle is won'); p(d, 'friend_after', null, 2); d.tick(30); d.card(); d.idle();
c.ok(d.c.scene === 'ow' && d.c.ow.map.group === 0 && d.c.ow.map.num === 0, 'New Bark Town, the overworld idle', J(d.c.ow && d.c.ow.map));
const snap = structuredClone(d.c);
const fol = () => (d.view().ow.actors || []).find((a) => a.follower) || null;
const pl = () => (d.view().ow.actors || []).find((a) => a.player);
const same = (a, b) => a.every((v, k) => v === b[k]);

d.c = structuredClone(snap); d.c.follow = 'off';
d.step('left'); const offFrame = G.render(d.c).rgba;
c.ok(!fol() && !d.c.fol, 'OFF: nobody follows');

d.c = structuredClone(snap); d.c.follow = 'on'; d.tick();
c.ok(!fol(), 'ON: standing where the story left the player, the follower is not out yet (it waits on the player\'s tile)');
const p0 = [d.c.ow.player.x, d.c.ow.player.y];
d.step('left');
const F = fol(), lead = d.c.run.roster.find((m) => m.hp === undefined || m.hp > 0);
c.ok(F && F.x === p0[0] * 16 && F.y === p0[1] * 16 && (F.gfx & 0x1fff) === lead.species && (F.gfx & 0x4000), 'ON: after a step left the lead Pokemon stands on the tile the player left, in its follower sprite', J(F));
let spr = null; try { spr = G.regions[JOHTO].world.ow.walker(F.gfx, 'left', 0); } catch (e) { spr = null; }
c.ok(spr && spr.width > 0, 'its sprite is the ROM\'s', J(spr && [spr.width, spr.height]));
c.ok(!same(G.render(d.c).rgba, offFrame), 'ON: it is drawn (the picture differs from OFF\'s)');
// a step down: it walks into the tile the player leaves, with the player's step
const p1 = [d.c.ow.player.x, d.c.ow.player.y];
d.press('down'); d.tick(4);
const mid = fol(), P1 = pl();
c.ok(mid && P1 && mid.x > p1[0] * 16 && mid.x < p1[0] * 16 + 16 && mid.y === p1[1] * 16 && mid.frame > 0, 'mid-step: it walks toward the player\'s old tile, in a walking frame', J([mid, P1]));
d.idle();
const F2 = fol();
c.ok(F2 && F2.x === p1[0] * 16 && F2.y === p1[1] * 16 && F2.dir === 'left', 'the step done: it stands on that tile, facing the way it walked', J(F2));
// the next step: it follows into the tile left again (the trail: every turn the player made)
const p2 = [d.c.ow.player.x, d.c.ow.player.y]; d.step('right');
c.ok(fol() && fol().x === p2[0] * 16 && fol().y === p2[1] * 16 && fol().dir === 'down', 'the next step (right): it turns the corner after the player', J([fol(), pl()]));
// its lead: a fainted first member is passed over
d.c.run.roster = [{ ...d.c.run.roster[0], hp: 0 }, { ...d.c.run.roster[0], species: 16 }];
c.eq(fol() && fol().gfx & 0x1fff, 16, 'the first member with HP is the one that follows');
// the Kanto zone: none
{
  const K = await buildStoryGame(); const dk = makeDriver(K, 7); playOpening(dk, { ball: 6 }); dk.card(); dk.idle(); dk.c.follow = 'on'; dk.step('up'); dk.step('down');
  c.ok(!(K.C.view(dk.c).ow.actors || []).some((a) => a.follower), 'the Kanto zone (Ultra Violet\'s ROM, no follower sprites): nobody follows');
}
c.finish();
