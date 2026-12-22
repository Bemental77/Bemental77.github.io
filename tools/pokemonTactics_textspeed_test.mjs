// tools/pokemonTactics_textspeed_test.mjs -- [options] TEXT SPEED and BUTTON MODE (RULES.md "The party menu", OPTIONS; L=A: L does what A does,
// everywhere; OPTIONS scrolls, six rows at a time): the title's OPTIONS has the games' TEXT
// SLOW / MID / FAST; the overworld's message box prints its letters one every other frame (SLOW), one a frame (MID: as before, the default) or
// three a frame (FAST); B held in a script still prints a box at once. The setting is kept by the page (effect textSpeed), not in the save.
//   node tools/pokemonTactics_textspeed_test.mjs
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { buildStoryGame, makeDriver } from './pokemonTactics_story_lib.mjs';

const c = makeCounter('text speed');
const { word } = await tmod('words.js');
const { OPS_FRLG: FRLG_OPS } = await tmod('script_ops_frlg.js');
const G = await buildStoryGame();
const C = G.C;
const clone = (x) => JSON.parse(JSON.stringify(x));

/* ---- 1. OPTIONS ---- */
{
  let m = C.init({ seed: 1 });
  const k = C.view(m).title.menu.rows.findIndex((r) => r.id === 'options'); m.cur = k; m = C.press(m, 'a').model;
  c.eq(m.scene, 'options', 'the title\'s OPTIONS');
  const rows = C.view(m).title.menu.rows, ti = rows.findIndex((r) => r.id === 'tspd');
  c.ok(ti >= 0 && rows[ti].label === word('txtMid'), 'OPTIONS has TEXT SPEED, on NORMAL', J(rows.map((r) => r.label)));
  const g = C.view(m).title.menu;
  c.ok(g.y + g.shown * g.pitch + 6 <= 160 && g.pitch >= 14, 'its rows (the title\'s pitch) and the window\'s ring fit the picture', J({ y: g.y, pitch: g.pitch, shown: g.shown, n: rows.length }));
  { let s2 = m; for (let i = 0; i < rows.length - 1; i++) s2 = C.press(s2, 'down').model; const mv = C.view(s2).title.menu;
    c.ok(mv.cursor === rows.length - 1 && mv.top > 0 && mv.cursor >= mv.top && mv.cursor < mv.top + mv.shown, 'the window scrolls with the cursor to the last row', J({ cur: mv.cursor, top: mv.top, shown: mv.shown }));
    const hit = C.view(s2).hits.find((h) => h.i === rows.length - 1); c.ok(hit && hit.y + hit.h <= 160, 'and its rows are tapped where they are drawn', J(hit)); }
  m.opt = ti;
  let r = C.press(m, 'right'); c.ok(r.model.tspd === 'fast' && r.effects.some((e) => e.type === 'textSpeed' && e.value === 'fast'), 'RIGHT: FAST (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[ti].label, word('txtFast'), 'the row says so');
  r = C.press(r.model, 'a'); c.eq(r.model.tspd, 'inst', 'A: the next one (INST)');
  c.eq(C.view(r.model).title.menu.rows[ti].label, word('txtInst'), 'the row says INST');
  r = C.press(r.model, 'right'); c.eq(r.model.tspd, 'mid', 'RIGHT: NORMAL again (wrapping)');
  r = C.press(r.model, 'left'); c.eq(r.model.tspd, 'inst', 'LEFT: back');
  c.eq(C.init({ seed: 1, tspd: 'inst' }).tspd, 'inst', 'the page hands the kept setting back');
  c.eq(C.init({ seed: 1, tspd: 'slow' }).tspd, 'mid', 'an older SLOW reads as NORMAL (SoulGold has none)');
  c.eq(C.init({ seed: 1, tspd: 'warp' }).tspd, 'mid', 'anything else: NORMAL');
}

/* ---- 1b. BUTTON MODE (the games' NORMAL / L=A) ---- */
{
  let m = C.init({ seed: 1 });
  const k = C.view(m).title.menu.rows.findIndex((r) => r.id === 'options'); m.cur = k; m = C.press(m, 'a').model;
  const rows = C.view(m).title.menu.rows, bi = rows.findIndex((r) => r.id === 'btn');
  c.ok(bi >= 0 && rows[bi].label === word('btnNormal'), 'OPTIONS has BUTTON MODE, on NORMAL', J(rows.map((r) => r.label)));
  m.opt = bi;
  const r0 = C.press(m, 'a'); c.ok(r0.model.btn === 'lr' && r0.effects.some((e) => e.type === 'buttonMode' && e.value === 'lr'), 'A: LR (SoulGold\'s NORMAL / LR / L=A)', J(r0.effects));
  const r = C.press(r0.model, 'a'); c.ok(r.model.btn === 'la' && r.effects.some((e) => e.type === 'buttonMode' && e.value === 'la'), 'A: L=A (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[bi].label, word('btnLA'), 'the row says so');
  c.eq(C.press(r.model, 'right').model.btn, 'normal', 'RIGHT: back to NORMAL (wrapping)');
  c.eq(C.press(r.model, 'left').model.btn, 'lr', 'LEFT: LR');
  c.eq(C.view(C.press(r.model, 'left').model).title.menu.rows[bi].label, word('btnLR'), 'the row says LR');
  const t0 = C.init({ seed: 1, btn: 'la' }), t1 = C.init({ seed: 1 });
  c.ok(C.press(t0, 'l').model.scene === C.press(t0, 'a').model.scene && C.press(t0, 'a').model.scene !== 'title', 'L=A: L on the title does what A does', J(C.press(t0, 'l').model.scene));
  c.eq(C.press(t1, 'l').model.scene, 'title', 'NORMAL: L is L');
  c.eq(C.init({ seed: 1, btn: 'zz' }).btn, 'normal', 'anything else: NORMAL');
}

/* ---- 1c. FRAME: SoulGold's twenty window frames (frames_rom.js) ---- */
{
  const { readFrames, FRAME_ROM } = await tmod('frames_rom.js');
  const F = readFrames(G.kit.rom);
  c.ok(F && F.length === 20 && F.every((x) => x.tiles.length === 9), 'the ROM\'s 20 window frames read (9 tiles each)', J(F && F.length));
  let m = C.init({ seed: 1 });
  const k = C.view(m).title.menu.rows.findIndex((r) => r.id === 'options'); m.cur = k; m = C.press(m, 'a').model;
  const rows = C.view(m).title.menu.rows, fi = rows.findIndex((r) => r.id === 'frame');
  c.ok(fi >= 0 && rows[fi].label === word('frameClassic'), 'OPTIONS has FRAME, on CLASSIC (the site\'s own ring)', J(rows.map((r) => r.label)));
  m.opt = fi;
  let r = C.press(m, 'right'); c.ok(r.model.frame === 1 && r.effects.some((e) => e.type === 'frame' && e.value === 1), 'RIGHT: TYPE 1 (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[fi].label, word('frameType', { n: 1 }), 'the row says so');
  c.eq(C.press(m, 'left').model.frame, FRAME_ROM.count, 'LEFT from CLASSIC: TYPE 20 (wrapping)');
  // the menu window's top-left corner is the frame's tile 0, pixel for pixel
  const t5 = { ...m, frame: 5 }, fr = G.render(t5).rgba, g = C.view(t5).title.menu, T = F[4].tiles[0];
  let same = true; for (let y = 0; y < 6 && same; y++) for (let x = 0; x < 6 && same; x++) { const o = ((g.y - 8 + y) * 240 + g.x - 8 + x) * 4, q = (y * 8 + x) * 4; if (T[q + 3] && (fr[o] !== T[q] || fr[o + 1] !== T[q + 1] || fr[o + 2] !== T[q + 2])) same = false; }
  c.ok(same, 'TYPE 5: the window\'s corner is the ROM frame\'s own tile');
  c.ok(G.render(m).rgba.some((v, i) => v !== fr[i]), 'and the picture differs from CLASSIC');
  c.eq(C.init({ seed: 1, frame: 7 }).frame, 7, 'the page hands the kept frame back');
  c.eq(C.init({ seed: 1, frame: 99 }).frame, 0, 'anything else: CLASSIC');
}

/* ---- 1d. SoulGold's options menu: SOUND MONO / STEREO, AUTORUN, BUTTON MODE LR, and the guide (SELECT: the ROM's own descriptions) ---- */
{
  let m = C.init({ seed: 1 });
  const k = C.view(m).title.menu.rows.findIndex((r) => r.id === 'options'); m.cur = k; m = C.press(m, 'a').model;
  const rows = C.view(m).title.menu.rows, ids = rows.map((r) => r.id);
  c.ok(ids.indexOf('tspd') < ids.indexOf('gxAnim') && ids.indexOf('gxAnim') < ids.indexOf('stereo') && ids.indexOf('stereo') < ids.indexOf('btn') && ids.indexOf('btn') < ids.indexOf('frame') && ids.indexOf('frame') < ids.indexOf('auto'),
    'the rows in SoulGold\'s order: TEXT SPEED, BATTLE SCENE, SOUND, BUTTON MODE, FRAME, AUTORUN', J(ids));
  const si = ids.indexOf('stereo'), ai = ids.indexOf('auto');
  c.eq(rows[si].label, word('sndStereo'), 'SOUND starts on STEREO');
  let r = C.press({ ...m, opt: si }, 'right'); c.ok(r.model.mono === true && r.effects.some((e) => e.type === 'stereo' && e.value === 'mono'), 'RIGHT: MONO (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[si].label, word('sndMono'), 'the row says MONO');
  c.eq(C.press(r.model, 'a').model.mono, false, 'A: STEREO again');
  c.eq(rows[ai].label, word('autoOff'), 'AUTORUN starts OFF');
  r = C.press({ ...m, opt: ai }, 'a'); c.ok(r.model.auto === 'on' && r.effects.some((e) => e.type === 'autorun' && e.value === 'on'), 'A: AUTORUN ON (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[ai].label, word('autoOn'), 'the row says ON');
  c.eq(C.init({ seed: 1, auto: 'on', mono: true }).auto + '/' + C.init({ seed: 1, auto: 'on', mono: true }).mono, 'on/true', 'the page hands both back');
  // [bagdark] BAG UI: SoulGold's Battle/Bag UI LIGHT / DARK, after the battle SPEED as in its menu
  const di = ids.indexOf('dark');
  c.ok(di > ids.indexOf('gxSpeed') && rows[di].label === word('bagLight'), 'BAG UI follows SPEED, on LIGHT', J(ids));
  r = C.press({ ...m, opt: di }, 'right'); c.ok(r.model.dark === true && r.effects.some((e) => e.type === 'bagDark' && e.value === true), 'RIGHT: DARK (saved by the page)', J(r.effects));
  c.eq(C.view(r.model).title.menu.rows[di].label, word('bagDark'), 'the row says DARK');
  c.eq(C.init({ seed: 1, dark: true }).dark, true, 'the page hands it back');
  { const o = C.press({ ...m, opt: di }, 'select').model, gd = C.view(o).title.guide; c.ok(gd && !gd.rom && gd.lines[0] === word('guideDark'), 'its guide: the site\'s own line (SoulGold\'s also names the battle boxes)'); }
  // [owspeed] OW SPEED 1x..4x, after AUTORUN as in its menu
  const oi = ids.indexOf('ows');
  c.ok(oi === ids.indexOf('auto') + 1 && rows[oi].label === word('owSpeed', { n: 1 }), 'OW SPEED follows AUTORUN, on 1x', J(ids));
  r = C.press({ ...m, opt: oi }, 'left'); c.ok(r.model.ows === 4 && r.effects.some((e) => e.type === 'owSpeed' && e.value === 4), 'LEFT: 4x (wrapping; saved by the page)', J(r.effects));
  c.eq(C.press(r.model, 'a').model.ows, 1, 'A: 1x again');
  c.eq([C.init({ seed: 1, ows: 3 }).ows, C.init({ seed: 1, ows: 9 }).ows], [3, 1], 'the page hands it back; anything else: 1x');
  // [surfmus] [bintro] SURF MUSIC and BATTLE INTRO, ON by default
  for (const [id, key, on, off, eff] of [['surfmus', 'surfMus', 'surfMusOn', 'surfMusOff', 'surfMusic'], ['bintro', 'bintro', 'bIntroOn', 'bIntroOff', 'battleIntro']]) {
    const i = ids.indexOf(id); c.ok(i >= 0 && rows[i].label === word(on), id + ': ON by default', J(ids));
    const o = C.press({ ...m, opt: i }, 'a'); c.ok(o.model[key] === 'off' && o.effects.some((e) => e.type === eff && e.value === 'off'), id + ': A turns it OFF (saved by the page)', J(o.effects));
    c.eq(C.view(o.model).title.menu.rows[i].label, word(off), id + ': the row says OFF');
    c.eq(C.init({ seed: 1, [key]: 'off' })[key], 'off', id + ': the page hands it back');
  }
  // [party-styles] PARTY MENU: SoulGold's HGSS (today's screen, the default) or BW, after UI DARK
  {
    const i = ids.indexOf('pstyle');
    c.ok(i === ids.indexOf('dark') + 1 && rows[i].label === word('pstyleHgss'), 'PARTY MENU follows UI DARK, on HGSS', J(ids));
    const o = C.press({ ...m, opt: i }, 'a'); c.ok(o.model.pstyle === 'bw' && o.effects.some((e) => e.type === 'partyStyle' && e.value === 'bw'), 'A: BW (saved by the page)', J(o.effects));
    c.eq(C.view(o.model).title.menu.rows[i].label, word('pstyleBw'), 'the row says BW');
    const o2 = C.press(o.model, 'right'); c.ok(o2.model.pstyle === 'custom' && o2.effects.some((e) => e.type === 'partyStyle' && e.value === 'custom'), 'RIGHT: CUSTOM (saved by the page)', J(o2.effects));   // [party-custom]
    c.eq(C.view(o2.model).title.menu.rows[i].label, word('pstyleCustom'), 'the row says CUSTOM');
    c.eq(C.press(o2.model, 'right').model.pstyle, 'hgss', 'RIGHT: HGSS again');
    c.eq(C.press(o.model, 'left').model.pstyle, 'hgss', 'LEFT from BW: HGSS');
    c.eq(C.press({ ...m, opt: i }, 'left').model.pstyle, 'custom', 'LEFT from HGSS: CUSTOM');
    c.eq([C.init({ seed: 1, pstyle: 'bw' }).pstyle, C.init({ seed: 1, pstyle: 'custom' }).pstyle, C.init({ seed: 1, pstyle: 'x' }).pstyle, C.init({ seed: 1 }).pstyle], ['bw', 'custom', 'hgss', 'hgss'], 'the page hands it back; anything else: HGSS');
    const t = G.kit.lines.opt('optPartyMenu'), gd = C.view(C.press({ ...m, opt: i }, 'select').model).title.guide;
    c.ok(typeof t === 'string' && /^Custom uses the redesigned screen\./.test(t) && gd && gd.rom && gd.lines.join('\n') === t, 'its guide: the ROM\'s own line, now that all three styles are built', J(gd));
  }
  // the guide: SELECT opens the ROM's description of the row under the cursor
  const L = G.kit.lines;
  for (const [id, key] of [['surfmus', 'optSurfMusic'], ['bintro', 'optBattleIntro'], ['tspd', 'optTextSpeed'], ['gxAnim', 'optBattleScene'], ['stereo', 'optSound'], ['btn', 'optButton'], ['frame', 'optFrame'], ['auto', 'optAutorun'], ['back', 'optClose']]) {
    const t = L.opt(key), mm = { ...m, opt: ids.indexOf(id) };
    c.ok(typeof t === 'string' && t.length > 20, key + ': the ROM line is read', J(t));
    c.ok(C.view(mm).title.guideHint === word('guideHint') && !C.view(mm).title.guide, id + ': the corner says SELECT opens the guide');
    const o = C.press(mm, 'select').model, gd = C.view(o).title.guide;
    c.ok(gd && gd.rom && gd.lines.join('\n') === t && gd.head === L.opt('optGuide'), id + ': SELECT shows the ROM\'s own description under its own heading', J(gd));
  }
  c.eq(L.opt('optGuide'), 'Options guide', 'the heading is the ROM\'s "Options guide"');
  const mg = C.press({ ...m, opt: ids.indexOf('tspd') }, 'select').model;
  c.eq(C.press(mg, 'down').model.opt, mg.opt, 'while the guide is up, the cursor stays');
  for (const a of ['a', 'b', 'select', 'start']) { const o = C.press(mg, a).model; c.ok(!o.guide && o.scene === 'options' && o.tspd === mg.tspd, a.toUpperCase() + ' closes the guide (and changes nothing)'); }
  const own = C.press({ ...m, opt: ids.indexOf('enc') }, 'select').model;
  c.ok(C.view(own).title.guide && !C.view(own).title.guide.rom && C.view(own).title.guide.lines[0] === word('guideEnc'), 'a row SoulGold has not: the site\'s own line');
  const p0 = G.render(mg).rgba, p1 = G.render({ ...mg, guide: false }).rgba;
  c.ok(p0.some((v, i) => v !== p1[i]), 'the guide box is drawn');
  // BUTTON MODE LR: L / R are left / right in the menus (in OPTIONS: L steps TEXT SPEED back like LEFT); NORMAL leaves them alone
  const lr = { ...m, btn: 'lr', opt: ids.indexOf('tspd') };
  c.eq(C.press(lr, 'l').model.tspd, C.press(lr, 'left').model.tspd, 'LR: L in OPTIONS does what LEFT does');
  c.eq(C.press(lr, 'r').model.tspd, C.press(lr, 'right').model.tspd, 'LR: R does what RIGHT does');
  const t0 = C.init({ seed: 1, btn: 'lr' });
  c.eq(C.press(t0, 'l').model.scene, 'title', 'LR: on the title (not a menu of the list) L is L');
}

/* ---- 2. the overworld's letters ---- */
{
  const d = makeDriver(G);
  d.newGame();
  d.idle();
  const base0 = clone(d.c);
  // [optguide] AUTORUN: a held direction runs (RUN_FRAMES), B held walks; OFF: as before
  {
    const { RUN_FRAMES, WALK_FRAMES } = await tmod('town.js');
    const base = clone(d.c), stepWith = (auto, b) => {
      for (const dir of ['down', 'up', 'left', 'right']) { d.c = { ...clone(base), auto }; d.tick(1, { b, start: false, dir }); const w = d.c.ow && d.c.ow.player.walk; if (w) return w.frames; }
      return null;
    };
    c.eq(stepWith('off', false), WALK_FRAMES, 'AUTORUN OFF: a held direction walks');
    c.eq(stepWith('off', true), RUN_FRAMES, 'AUTORUN OFF: B held runs');
    c.eq(stepWith('on', false), RUN_FRAMES, 'AUTORUN ON: a held direction runs');
    c.eq(stepWith('on', true), WALK_FRAMES, 'AUTORUN ON: B held walks');
    // [owspeed] OW SPEED: n frames of the overworld a tick; R held plays it at 1x
    const ticksFor = (ows, r) => {
      for (const dir of ['down', 'up', 'left', 'right']) {
        d.c = { ...clone(base), ows }; d.tick(1, { b: false, start: false, r, dir });
        if (!d.c.ow || !d.c.ow.player.walk) continue;
        let n = 1; while (n < 100 && d.c.ow.player.walk) { d.tick(1, { b: false, start: false, r, dir: null }); n++; }
        return n;
      }
      return null;
    };
    const t1 = ticksFor(1, false), t4 = ticksFor(4, false), t4r = ticksFor(4, true), t2 = ticksFor(2, false);
    c.ok(t1 >= WALK_FRAMES - 1 && t1 <= WALK_FRAMES + 1, 'OW SPEED 1x: a step takes its ROM frames', J(t1));
    c.ok(Math.abs(t2 - WALK_FRAMES / 2) <= 1, 'OW SPEED 2x: half the ticks', J(t2));
    c.ok(Math.abs(t4 - WALK_FRAMES / 4) <= 1, 'OW SPEED 4x: a quarter of the ticks', J(t4));
    c.eq(t4r, t1, 'R held: 1x');
    d.c = base;
  }
  // [surfmus] SURF MUSIC: on the water the ROM's surf song by its name (Kanto: MUS-RG-SURF), with the map's song as the fallback; OFF: the map's song
  {
    const A = await tmod('audio.js'), fs = await import('node:fs'), { tfile } = await import('./pokemonTactics_lib.mjs');
    const plan = A.buildSongPlan({ rom: G.kit.rom, G, manifest: JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8')) });
    c.eq([plan.names['MUS-SURF'], plan.names['MUS-RG-SURF']], [365, 517], 'the ROM names its surf songs (MUS-SURF 365, MUS-RG-SURF 517)');
    const land = A.songFor(d.c, plan).key, wet = { ...clone(d.c), ow: { ...clone(d.c.ow), onWater: true } };
    c.ok(!/^sgsong:517/.test(land), 'on land: the map\'s song', land);
    c.eq(A.songFor(wet, plan).key, 'sgsong:517|' + land, 'on the water: MUS-RG-SURF, the map\'s song as the fallback');
    c.eq(A.songFor({ ...wet, surfMus: 'off' }, plan).key, land, 'SURF MUSIC OFF: the map\'s song');
    c.eq(d.c.ow.onWater, false, 'the town says when the player is on the water (here: not)');
  }
  // [bintro] BATTLE INTRO OFF: the overworld wild battle's transition is skipped
  {
    const { WILD_INTRO } = await tmod('story_mode.js');
    const w0 = { phase: 'blink', t: 0, species: 16, level: 3, fx: 'bars', line: '' };
    const on = { ...clone(d.c), owWild: { ...w0 } }; d.c = on; d.tick();
    c.eq(d.c.owWild && d.c.owWild.phase, 'blink', 'BATTLE INTRO ON: the transition plays');
    d.c = { ...clone(base0), owWild: { ...w0 }, bintro: 'off' }; d.tick();
    c.ok(d.c.owWild && d.c.owWild.phase === 'appear' && d.c.owWild.t >= WILD_INTRO.appear && d.fx.some((e) => e.type === 'owAudio' && e.kind === 'cry'), 'BATTLE INTRO OFF: the Pokemon is there at once (its cry), A starts the battle', J(d.c.owWild));
    d.c = base0;
  }
  // a ROM text box in the overworld: FireRed's catching demonstration's "what" line (script_ops_frlg.js catchDemo.text), as the town prints any
  const c0 = clone(d.c); c0.ow.msg = { addr: FRLG_OPS.catchDemo.text.what, bufs: [], color: 0, sign: 0, sc: 0, ch: 0 }; d.c = c0;
  c.ok(d.c.ow && d.c.ow.msg && d.c.ow.msg.ch === 0, 'a message box starts printing', d.where());
  const start = clone(d.c);
  const frames = (spd) => {
    d.c = { ...clone(start), tspd: spd };
    let n = 0, last = -1, still = 0;
    for (; n < 2000 && still < 3; n++) { d.tick(); const ch = d.c.ow && d.c.ow.msg ? d.c.ow.msg.ch : -1; if (ch === last) still++; else { still = 0; last = ch; } }
    return { n: n - 3, ch: last };
  };
  const mid = frames('mid'), inst = frames('inst'), fast = frames('fast');
  c.ok(mid.ch > 6 && inst.ch === mid.ch && fast.ch === mid.ch, 'each speed prints the whole box', J({ mid, inst, fast }));
  c.ok(Math.abs(mid.n - mid.ch) <= 2, 'NORMAL: a letter a frame (as before)', J(mid));
  c.ok(Math.abs(fast.n - Math.ceil(mid.ch / 3)) <= 2, 'FAST: three letters a frame', J(fast));
  c.ok(inst.n <= 1, 'INST: the whole box at once', J(inst));
  // (B held inside a script still prints a box at once at every speed: town.js checks ow.ff before the speed)
}

c.finish();
