// tools/pokemonTactics_online_test.mjs -- VERSUS between two players in headless Chrome (muted, throwaway profile, reaped in finally).
//
//   TACTICS_PORT=8960 TACTICS_CDP=10160 node tools/pokemonTactics_online_test.mjs
//
// ONE Chrome, TWO BROWSER CONTEXTS (Target.createBrowserContext: separate storage, separate IndexedDB -- two profiles), each in its own window so both
// pages run their clocks. The pages use the SHIPPED transport (lib/netplay.js, the Arena's), signalling over a LOCAL MQTT broker (tools/mqtt_ws_broker.mjs,
// ?signal=ws&wsbroker=): BroadcastChannel does not cross browser contexts, and the public brokers are not for tests. mqtt.js is the same file lib/netplay.js
// would load from cdnjs, fetched once by this process and defined before the page's scripts (as tools/gc_netplay_room_test.mjs does).
//
// The match:
//   * the HOST has a campaign save (tactics.campaign.v1): VERSUS on the title (keyboard), CREATE ROOM, squad from the CAMPAIGN page, SAVE it as a Tactics
//     team (tactics.teams.v1 is written), READY, a map (Cherrygrove), the room code and COPY LINK in the picture;
//   * the GUEST has an Arena account (IndexedDB 'pokemonarena', one profile with one team): it opens the host's LINK, the squad picker shows the ARENA team,
//     READY -> it joins;
//   * both reach the battle with the same seed; the whole match is played to a finish by a scripted player in each page (button presses through the page
//     hook); after EVERY command both pages hold the same list of sim hashes; nobody ever reports OUT OF SYNC;
//   * mid-match the guest's page is closed (navigated away): the host shows LINK LOST in the picture; the guest opens THE SAME LINK again and resumes the
//     match by replaying the command list (its hashes equal the host's), and the match goes on to the end;
//   * at the end both pages agree on the winner, each page's live hash equals its replay hash, and the commands replayed in NODE give the same hash.
// Screenshots of both sides go to TACTICS_SHOTS (default the scratch folder's mp/), one per step.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { makeCounter, startServer, stopServer, reapLeaks, readRom, tmod, tfile, root, BASE, CDP0, J, sleep } from './pokemonTactics_lib.mjs';
import { withBrowser } from './headless_cdp.mjs';
import { KEEP_ALIVE_FLAGS } from './headless_cdp_multi.mjs';
import { startBroker } from './mqtt_ws_broker.mjs';

const c = makeCounter('pokemonTactics online');
const H = 'window.__tacticsHub', VH = 'window.__tacticsVersus';
const SHOTS = process.env.TACTICS_SHOTS || path.join(process.env.TACTICS_OUT || path.join(os.tmpdir(), 'tactics-out'), 'online');
fs.mkdirSync(SHOTS, { recursive: true });
const KEY = { up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40], left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39], a: ['m', 'KeyM', 77], b: ['n', 'KeyN', 78], start: ['p', 'KeyP', 80] };

/* ---- Node side: the same game, for the final replay check and the campaign save ---- */
const rom = readRom();
const JF = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const { buildCampaignGame } = await tmod('campaign_game.js');
const { encodeSave, newMember } = await tmod('progress.js');
const G = buildCampaignGame({ rom, manifest: JF(tfile('stage.manifest.json')), storyManifest: JF(tfile('story.manifest.json')), textManifest: JF(path.join(root, 'pokemonarena', 'text_manifest.json')) });
const campaignSave = encodeSave({ starter: 155, roster: [newMember(G.kit.pack, 155, 14), newMember(G.kit.pack, 16, 9), newMember(G.kit.pack, 19, 8)], cleared: 2, at: 'violet', bag: {} }, null, 1);   // (schema 3: the world node + the bag)
const ARENA_PROFILE = { id: 'p-test', app: 'pokemonarena', trainerName: 'GUEST', teams: [{ id: 't1', name: 'MY TEAM', ruleset: 'arena-gen3-standard', monIds: ['m1', 'm2'] }],
  box: [{ id: 'm1', species: 6, level: 50, moves: [{ id: 53, ppUps: 0 }, { id: 17, ppUps: 0 }] }, { id: 'm2', species: 9, level: 50, moves: [{ id: 57, ppUps: 0 }, { id: 55, ppUps: 0 }] }] };

/* ---- mqtt.js (the file lib/netplay.js would load), cached ---- */
const MQTT_CACHE = path.join(os.tmpdir(), 'npdm', 'mqtt-5.3.4.min.js');
if (!fs.existsSync(MQTT_CACHE) || fs.statSync(MQTT_CACHE).size < 100000) {
  fs.mkdirSync(path.dirname(MQTT_CACHE), { recursive: true });
  execSync(`curl -sS -f -o "${MQTT_CACHE}" https://cdnjs.cloudflare.com/ajax/libs/mqtt/5.3.4/mqtt.min.js`);
}
const mqttSrc = fs.readFileSync(MQTT_CACHE, 'utf8');

/* ---- the in-page scripted player (pokemonTactics_play.mjs's plan, for either side) ---- */
const DRIVER = `(async () => {
  if (window.__drive) return true;
  const R = await import('/pokemonTactics/js/reach.js');
  let plan = null;
  const toward = (cur, goal, W) => { const cx = cur % W, cy = (cur / W) | 0, gx = goal % W, gy = (goal / W) | 0; if (cx < gx) return 'right'; if (cx > gx) return 'left'; if (cy < gy) return 'down'; if (cy > gy) return 'up'; return null; };
  function planFor(combat, s, uid) {
    const u = R.unitById(s, uid), W = s.terrain.w, stops = u.moved ? [u.cell] : R.reach(s, uid).stops;
    let best = null;
    for (const stop of stops) for (let k = 0; k < u.moves.length; k++) {
      const mv = u.moves[k]; if (mv.kind !== 'damage' || !(mv.pp > 0)) continue;
      for (const tc of R.shapeCells(s, uid, k, stop)) {
        const tids = R.targetsOf(s, uid, k, stop, tc); if (!tids.length) continue;
        let score = 0;
        for (const tid of tids) { const d = R.unitById(s, tid), f = combat.forecast(u, d, mv.id), e = ((f.min + f.max) * f.hitPct) / 2; score += d.side === u.side ? -e : e + (f.min >= d.hp ? 100000 : 0); }
        if (score > 0 && (!best || score > best.score)) best = { score, stop, k, tc };
      }
    }
    if (best) return { unit: uid, stop: best.stop, k: best.k, tc: best.tc };
    const foes = s.units.filter((o) => o.alive && o.side !== u.side);
    let stop = u.cell, bd = Infinity;
    for (const cc of stops) { let d = Infinity; for (const f of foes) d = Math.min(d, Math.abs((cc % W) - (f.cell % W)) + Math.abs(((cc / W) | 0) - ((f.cell / W) | 0))); if (d < bd) { bd = d; stop = cc; } }
    return { unit: uid, stop, k: null, tc: null };
  }
  function next() {
    const V = window.__tacticsHub.versusHost().V(), m = V.model(), T = V.tactics(), st = V.state(), me = st.me;
    if (st.error) return 'error';
    const v = T.view(m);
    if (v.scene === 'result') return null;
    if (v.mode === 'busy' || m.sim.phase !== me) return 'tick';
    const s = m.sim, W = s.terrain.w, ub = (id) => R.unitById(s, id);
    switch (v.mode) {
      case 'free': {
        if (!plan || plan.turn !== s.turn || !ub(plan.unit).alive || (ub(plan.unit).acted && !((ub(plan.unit).canto | 0) > 0 && plan.stop === ub(plan.unit).cell))) {
          // a unit that acted but still holds Canto MOV keeps the phase open (turn.js canAct): after a rejoin the replayed
          // model is in 'free', not the Canto 'select' afterAct opened, so select it and WAIT on its own cell
          const u = s.units.filter((x) => x.side === me && x.alive && (!x.acted || (x.canto | 0) > 0)).sort((a, b) => a.slot - b.slot)[0];
          if (!u) return 'tick';
          plan = u.acted ? { unit: u.id, stop: u.cell, k: null, tc: null, turn: s.turn } : { ...planFor(V.combat(), s, u.id), turn: s.turn };
        }
        return toward(m.cursor, ub(plan.unit).cell, W) || 'a';
      }
      case 'select': return toward(m.cursor, plan.stop, W) || 'a';
      case 'action': { const rowOf = (id) => v.menu.rows.findIndex((r) => r.id === id); if (v.menu.rows[rowOf('fight')].disabled) plan.k = null; const w2 = plan.k === null ? rowOf('wait') : rowOf('fight'); return v.menu.cursor === w2 ? 'a' : (v.menu.cursor < w2 ? 'down' : 'up'); }   // rows by id (FIGHT / STATUS / WAIT)
      case 'status': return 'b';
      case 'moves': return v.moves.cursor === plan.k ? 'a' : (v.moves.cursor < plan.k ? 'down' : 'up');
      case 'target': return m.cursor === plan.tc ? 'a' : 'right';
      case 'forecast': return v.forecast.chips[0].on ? 'a' : 'left';
      case 'face': return 'a';   // [fh] FFT's facing select: WAIT facing as it stands
      default: return 'b';
    }
  }
  // up to n steps; stops at the end, an error, or after 'stopAtCmds' commands; ticks run 8 frames at a time
  window.__drive = (n, stopAtCmds) => {
    const hub = window.__tacticsHub;
    hub.pause(true);
    let presses = 0;
    for (let i = 0; i < n; i++) {
      const st = hub.versusHost().V().state();
      if (!st.match) return { k: 'nomatch' };
      if (stopAtCmds !== undefined && st.match.cmds.length >= stopAtCmds) return { k: 'stop', presses };
      const k = next();
      if (k === null) return { k: 'over', presses };
      if (k === 'error') return { k: 'error', presses };
      if (k === 'tick') { hub.tick(8); if (st.match.phase !== st.me) return { k: 'wait', presses }; continue; }
      hub.press(k); presses++;
    }
    return { k: 'more', presses };
  };
  return true;
})()`;

let srv = null, broker = null;
try {
  reapLeaks();
  srv = await startServer();
  broker = await startBroker({ port: 0 });
  const Q = '&signal=ws&wsbroker=' + encodeURIComponent(broker.url);
  console.log('broker', broker.url);
  await withBrowser({ port: CDP0, width: 480, height: 560, args: [...KEEP_ALIVE_FLAGS.filter((a) => !a.startsWith('--disable-features')), '--disable-features=CalculateNativeWinOcclusion,WebRtcHideLocalIpsWithMdns'] }, async (page0) => {
    const Page = page0.constructor;
    // Target.createBrowserContext is a BROWSER command: it goes over the browser's own CDP socket (a page session is refused)
    const bver = await (await fetch(`http://127.0.0.1:${CDP0}/json/version`)).json();
    const bws = new WebSocket(bver.webSocketDebuggerUrl);
    await new Promise((res, rej) => { bws.addEventListener('open', res); bws.addEventListener('error', () => rej(new Error('browser CDP websocket error'))); });
    const browser = new Page(bws);
    async function contextWindow(label) {
      const { browserContextId } = await browser.send('Target.createBrowserContext', {});
      const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId, newWindow: true, width: 480, height: 560 });
      let t = null;
      for (let i = 0; i < 80 && !t; i++) { t = (await (await fetch(`http://127.0.0.1:${CDP0}/json/list`)).json()).find((x) => x.id === targetId); if (!t) await sleep(100); }
      const ws = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', () => rej(new Error('CDP websocket error'))); });
      const p = new Page(ws); p.label = label;
      await p.init(); await p.setViewport(480, 560);
      try { await p.send('Emulation.setFocusEmulationEnabled', { enabled: true }); } catch (_e) { /* older Chrome */ }
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: mqttSrc });
      return p;
    }
    const host = await contextWindow('host'), guest = await contextWindow('guest');
    const shot = async (p, name) => { const f = path.join(SHOTS, name + '.png'); await p.screenshot(f); return f; };
    const vstate = (p) => p.eval(`${VH} && ${VH}.state()`);
    const errs = (p) => p.errors.concat(p.console.filter((m) => m.type === 'error').map((m) => 'console.error: ' + m.text));

    /* ---- the two players' saves ---- */
    await host.navigate(BASE + '/pokemonTactics/stage.manifest.json');
    await host.eval(`localStorage.clear(); localStorage.setItem('tactics.campaign.v1', ${J(campaignSave)}); true`);
    await guest.navigate(BASE + '/pokemonTactics/stage.manifest.json');
    await guest.eval(`localStorage.clear(); new Promise((res, rej) => { const rq = indexedDB.open('pokemonarena', 1); rq.onupgradeneeded = () => { rq.result.createObjectStore('profiles', { keyPath: 'id' }); }; rq.onsuccess = () => { const db = rq.result; const tx = db.transaction('profiles', 'readwrite'); tx.objectStore('profiles').put(${J(ARENA_PROFILE)}); tx.oncomplete = () => { db.close(); res(true); }; tx.onerror = () => rej(tx.error); }; rq.onerror = () => rej(rq.error); })`);
    c.ok(!(await host.eval(`localStorage.getItem('tactics.campaign.v1') === null`)), 'the host has a campaign save');

    /* ---- HOST: title -> VERSUS -> CREATE ROOM -> squad (campaign) -> SAVE -> READY -> map -> room ---- */
    await host.navigate(BASE + '/pokemonTactics/?seed=11' + Q);
    c.eq(await host.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 }), 'ready', 'host: the page boots to ready');
    await host.eval(`document.getElementById('hub').focus()`);
    const rows = (await host.eval(`${H}.cview()`)).title.menu.rows.map((r) => r.id);
    c.eq(rows, ['continue', 'new', 'quick', 'versus', 'trainer', 'options'], 'host: the title offers VERSUS (between QUICK BATTLE and TRAINER)');
    await shot(host, 'h01_title');
    for (let i = 0; i < rows.indexOf('versus'); i++) { await host.press(...KEY.down); await sleep(60); }
    await host.press(...KEY.a);
    c.eq(await host.waitFor(`${VH} && ${VH}.state() && ${VH}.state().scene`, { timeoutMs: 20000 }), 'menu', 'host: VERSUS opens the in-picture lobby');
    await sleep(150); await shot(host, 'h02_lobby');
    await host.press(...KEY.a); await sleep(100);                                 // CREATE ROOM
    let hs = await vstate(host);
    c.eq([hs.scene, hs.role], ['squad', 'host'], 'host: CREATE ROOM opens the squad picker');
    c.eq(hs.pages.map((p) => p.kind), ['campaign', 'rental'], 'host: the squad pages are the campaign roster and the rentals');
    c.eq(hs.pages[0].n, 3, 'host: the campaign page holds the 3 roster members');
    for (const k of ['a', 'right', 'a', 'right', 'a']) { await host.press(...KEY[k]); await sleep(50); }
    hs = await vstate(host);
    c.eq(hs.sel, [0, 1, 2], 'host: three members picked with A');
    await shot(host, 'h03_squad');
    await host.press(...KEY.right); await sleep(50); await host.press(...KEY.a); await sleep(100);     // SAVE
    const savedTeams = await host.eval(`JSON.parse(localStorage.getItem('tactics.teams.v1'))`);
    c.ok(savedTeams && savedTeams.teams.length === 1 && savedTeams.teams[0].mons.length === 3, 'host: SAVE writes the squad as a Tactics team (tactics.teams.v1)', J(savedTeams));
    hs = await vstate(host);
    c.ok(hs.pages.some((p) => p.kind === 'saved'), 'host: the saved team is a page of the picker at once');
    await shot(host, 'h04_saved');
    await host.press(...KEY.start); await sleep(100);                             // READY
    hs = await vstate(host);
    c.eq(hs.scene, 'map', 'host: READY goes to the map choice');
    await shot(host, 'h05_maps');
    await host.press(...KEY.down); await sleep(50); await host.press(...KEY.a);   // Cherrygrove
    const room = await host.waitFor(`${VH}.state().scene === 'room' && ${VH}.state().room`, { timeoutMs: 60000 });
    c.ok(/^[A-Z0-9]{5}$/.test(room || ''), 'host: the room opens with a code', room);
    c.ok(/[?&]room=/.test(await host.eval('location.search')) && /host=1/.test(await host.eval('location.search')), "host: the address becomes the room's (a reload rejoins)");
    await host.press(...KEY.a); await sleep(150);                                 // COPY LINK
    c.eq((await host.eval(`${VH}.view()`)).menu.rows[0].label, 'COPIED', 'host: COPY LINK says COPIED in the picture');
    await shot(host, 'h06_room');
    const link = await host.eval(`${VH}.inviteLink()`);
    c.ok(link.indexOf('/pokemonTactics/?room=' + room) > 0, 'the invite link is /pokemonTactics/?room=CODE', link);

    /* ---- GUEST: opens the link -> squad (Arena team) -> READY -> joins ---- */
    await guest.navigate(link);
    c.eq(await guest.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 }), 'ready', 'guest: the link boots to ready');
    let gs = await guest.waitFor(`${VH} && ${VH}.state() && ${VH}.state().scene === 'squad' && ${VH}.state()`, { timeoutMs: 20000 });
    c.eq([gs.role, gs.room], ['guest', room], 'guest: the link goes straight to the squad picker as the guest of that room');
    c.eq(gs.pages.map((p) => [p.kind, p.name, p.n]), [['arena', 'MY TEAM', 2], ['rental', 'RENTAL', 7]], 'guest: the Arena account\'s saved team is a page (read from IndexedDB)');
    await guest.eval(`document.getElementById('hub').focus()`);
    for (const k of ['a', 'right', 'a']) { await guest.press(...KEY[k]); await sleep(50); }
    await shot(guest, 'g01_squad');
    await guest.press(...KEY.start);
    c.eq(await guest.waitFor(`${VH}.state().scene === 'battle' && 'battle'`, { timeoutMs: 90000 }).catch(() => null), 'battle', 'guest: READY joins and the battle starts');
    c.eq(await host.waitFor(`${VH}.state().scene === 'battle' && 'battle'`, { timeoutMs: 30000 }).catch(() => null), 'battle', 'host: the battle starts');
    hs = await vstate(host); gs = await vstate(guest);
    c.eq(hs.match && hs.match.seed, gs.match && gs.match.seed, 'both: the same seed (commit / reveal)');
    c.eq(hs.match.teams, gs.match.teams, 'both: the same two squads');
    c.eq(gs.match.teams[1], [{ species: 6, moves: [53, 17] }, { species: 9, moves: [57, 55] }], "guest: the Arena team's species and moves are the squad");
    c.eq(hs.match.map, 1, 'both: the map the host picked');
    c.eq(hs.match.hash, gs.match.hash, 'both: the same starting hash');
    await sleep(200); await shot(host, 'h07_battle'); await shot(guest, 'g02_battle');

    /* ---- the match, with a disconnect + rejoin ---- */
    await host.eval(DRIVER); await guest.eval(DRIVER);
    let ended = false, rounds = 0, rejoined = false, lostSeen = false;
    const DROP_AT = 6;
    const sameHashes = async () => { const a = await vstate(host), b = await vstate(guest); const n = Math.min(a.match.hashes.length, b.match.hashes.length); return { ok: J(a.match.hashes.slice(0, n)) === J(b.match.hashes.slice(0, n)), n, a, b }; };
    let checks = 0, mism = 0;
    while (!ended && rounds < 4000) {
      rounds++;
      const stop = rejoined ? undefined : DROP_AT;
      const rh = await host.eval(`window.__drive(400, ${stop === undefined ? 'undefined' : stop})`);
      const rg = await guest.eval(`window.__drive(400, ${stop === undefined ? 'undefined' : stop})`);
      await sleep(30);
      const sh = await sameHashes(); checks++; if (!sh.ok) mism++;
      if (rh.k === 'error' || rg.k === 'error') { c.ok(false, 'no OUT OF SYNC', J([sh.a.error, sh.b.error])); break; }
      if (!rejoined && rh.k === 'stop' && rg.k === 'stop' && sh.a.match.cmds.length >= DROP_AT && sh.b.match.cmds.length >= DROP_AT) {
        // the guest's page goes away
        await guest.navigate('about:blank');
        lostSeen = !!(await host.waitFor(`${VH}.state().link === false`, { timeoutMs: 60000 }).catch(() => false));
        c.ok(lostSeen, 'host: the lost link is noticed');
        await host.eval(`${H}.tick(2)`);
        const hv = await host.eval(`${VH}.view()`);
        c.ok(hv.overlay && hv.overlay.lines[0] === 'LINK LOST', 'host: LINK LOST is shown in the picture', J(hv.overlay));
        await shot(host, 'h08_link_lost');
        const before = (await vstate(host)).match;
        // the same link again
        await guest.navigate(link);
        c.eq(await guest.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 }), 'ready', 'guest: the same link boots again');
        gs = await guest.waitFor(`${VH} && ${VH}.state() && ${VH}.state().match && ${VH}.state().link && ${VH}.state()`, { timeoutMs: 90000 }).catch(() => null);
        c.ok(!!gs, 'guest: the same link rejoins the match (no squad picker: the match record)');
        await guest.waitFor(`${VH}.state().match.cmds.length >= ${before.cmds.length}`, { timeoutMs: 30000 }).catch(() => null);
        const ga = await vstate(guest), ha = await vstate(host);
        c.eq(ga.match.cmds.length, ha.match.cmds.length, 'rejoin: the guest replayed every command (' + ha.match.cmds.length + ')');
        c.eq(ga.match.hash, ha.match.hash, 'rejoin: the replayed state has the host\'s hash');
        c.eq(ga.match.hashes, ha.match.hashes, 'rejoin: every hash along the way is the host\'s');
        c.ok(!!(await host.waitFor(`${VH}.state().link === true`, { timeoutMs: 60000 }).catch(() => false)), 'host: the link is back');
        await host.eval(`${H}.tick(2)`); await guest.eval(`${H}.tick(2)`);
        await shot(host, 'h09_rejoined'); await shot(guest, 'g03_rejoined');
        await guest.eval(DRIVER);
        rejoined = true;
        continue;
      }
      if (rh.k === 'over' && rg.k === 'over') ended = true;
    }
    c.ok(ended, 'the match is played to a finish', 'rounds ' + rounds);
    c.ok(rejoined, 'the match went through a disconnect and a rejoin');
    c.ok(checks > 10 && mism === 0, 'both pages held the same hash after every command, every round (' + checks + ' checks)', 'mismatches ' + mism);
    hs = await vstate(host); gs = await vstate(guest);
    c.ok(hs.match.over && gs.match.over && hs.match.over.winner === gs.match.over.winner, 'both: the same winner', J([hs.match.over, gs.match.over]));
    c.eq(hs.match.cmds, gs.match.cmds, 'both: the same command list (' + hs.match.cmds.length + ' commands)');
    c.eq(hs.match.hashes, gs.match.hashes, 'both: the same hash after every command');
    c.ok(hs.match.hashes.length === hs.match.cmds.length, 'a hash for every command');
    c.eq(await host.eval(`${VH}.state() && window.__tacticsHub.versusHost().V().replayHash()`), hs.match.hash, 'host: live hash = replay hash');
    c.eq(await guest.eval(`window.__tacticsHub.versusHost().V().replayHash()`), gs.match.hash, 'guest: live hash = replay hash');
    // Node: the same squads, map, seed and commands
    const { createVersus } = await tmod('versus.js');
    const nv = createVersus({ G, pages: [], rng: () => 1, room: room, role: 'host', resume: { v: 1, rules: (await tmod('sim.js')).RULES_VERSION, feat: (await tmod('sim.js')).featKey((await tmod('sim.js')).RULE_FEATURES) /* [rules:features] */, room, role: 'host', seed: hs.match.seed, map: hs.match.map, teams: hs.match.teams, cmds: hs.match.cmds } });
    c.eq(nv.state().match && nv.state().match.hash, hs.match.hash, 'Node: the same commands replay to the same hash');
    c.eq(nv.state().match.hashes, hs.match.hashes, 'Node: the same hash after every command');
    await host.eval(`${H}.tick(4)`); await guest.eval(`${H}.tick(4)`);
    await shot(host, 'h10_result'); await shot(guest, 'g04_result');
    const hv = await host.eval(`${VH}.view()`), gv = await guest.eval(`${VH}.view()`);
    c.ok(hv.inner.result && gv.inner.result, 'both: the result screen');
    c.eq(hv.inner.result.menu.rows.map((r) => r.id), ['rematch', 'title'], 'both: the result menu has REMATCH and TITLE');
    // REMATCH on both: a new match in the same room, the same squads, a new seed
    const seed0 = hs.match.seed;
    await host.eval(`${H}.press('a')`); await sleep(300); await guest.eval(`${H}.press('a')`);
    const re = await host.waitFor(`${VH}.state().match && ${VH}.state().match.seed !== ${seed0} && ${VH}.state()`, { timeoutMs: 20000 }).catch(() => null);
    const rg = await guest.waitFor(`${VH}.state().match && ${VH}.state().match.seed !== ${seed0} && ${VH}.state()`, { timeoutMs: 20000 }).catch(() => null);
    c.ok(re && rg && re.match.seed === rg.match.seed && J(re.match.teams) === J(hs.match.teams) && re.match.hash === rg.match.hash, 'REMATCH: both start a new match over the link (same squads, a new seed, the same hash)', J([re && re.match, rg && rg.match]));
    await host.eval(`${H}.tick(4)`); await guest.eval(`${H}.tick(4)`);
    await shot(host, 'h11_rematch'); await shot(guest, 'g05_rematch');
    // FORFEIT (the host's map menu: START, DOWN to FORFEIT, A, UP to YES, A): both see the result; then TITLE leaves VERSUS and forgets the match
    await host.eval(`(() => { const hub = ${H}; for (let i = 0; i < 200 && hub.versusHost().V().tactics().busy(hub.versusHost().V().model()); i++) hub.tick(1); for (const k of ['start', 'up', 'a', 'up', 'a']) hub.press(k); return true; })()`);
    const fg = await guest.waitFor(`${VH}.state().ended && ${VH}.state()`, { timeoutMs: 20000 }).catch(() => null);
    c.ok(!!(await host.eval(`${VH}.state().ended`)) && fg && fg.ended.winner === 1, 'FORFEIT: the guest wins on both pages', J(fg && fg.ended));
    await shot(host, 'h12_forfeit'); await shot(guest, 'g06_forfeit');
    await host.eval(`${H}.press('down')`); await guest.eval(`${H}.press('down')`);
    await host.eval(`${H}.press('a')`); await guest.eval(`${H}.press('a')`);
    c.ok(!(await host.eval(`${H}.versus`)) && (await host.eval(`localStorage.getItem('tactics.versus.v1')`)) === null, 'host: TITLE leaves VERSUS and clears the match record');
    c.eq((await host.eval(`${H}.cview()`)).scene, 'title', 'host: back on the title');
    for (const p of [host, guest]) { const e = errs(p).filter((x) => !/ERR_|net::|WebSocket|favicon|peerjs|unpkg/i.test(x)); c.eq(e, [], p.label + ': no page error'); }
    console.log('shots: ' + SHOTS);
  });
} catch (e) {
  c.ok(false, 'the run threw', e && e.stack ? e.stack : e);
} finally {
  if (broker) { try { await broker.close(); } catch (_e) { /* gone */ } }
  stopServer(srv);
  reapLeaks();
}
c.finish();
