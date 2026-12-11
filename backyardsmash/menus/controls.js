// menus/controls.js — the platform-fighter control scheme (CONTRACT-2D.md section 2): per-controller button map from
// app.input.labels(controllerId) (pressed buttons light up live), then a readable list of what the buttons do and short tips.
import { app, h } from '../app.js';
import { mountControlsPanel } from './ctlpanel.js';
import { onBindingsChange } from '../engine/input.js';

const NAMES = { move: 'Move (stick)', smash: 'C-stick (smash / aerials)', atk: 'Attack', spc: 'Special', jump: 'Jump', shield: 'Shield / air dodge', grab: 'Grab', taunt: 'Taunt', start: 'Pause', confirm: 'Menu OK', back: 'Menu back', cx: 'C-stick X', cy: 'C-stick Y', up: 'Up', down: 'Down', left: 'Left', right: 'Right' };

/** [what, how] - what each input does in a match */
export const MOVES = [
  ['Walk, dash, run', 'Tilt the stick a little to walk. Push it all the way (or flick it) to dash, keep holding to run. Flick the other way early in a dash to dash-dance. Reverse while running to skid and turn around.'],
  ['Crouch, drop, fast fall', 'Hold down to crouch. Press down while standing on a platform to drop through it. Press down in the air after the top of your jump to fast fall.'],
  ['Jump', 'Tap the jump button for a short hop, hold it for a full hop. Press it again in the air for a double jump. Gamepad: flick the stick up to jump too (Tap jump, see Options).'],
  ['Attack','Attack alone = jab. Attack + a stick direction = tilts. Flick the stick, or use the C-stick, for a smash attack (hold to charge). Attack while running = dash attack.'],
  ['Aerials', 'Attack in the air: neutral, forward, back, up or down by the stick direction. The C-stick throws the aerial in its own direction whichever way you face (C-stick left while facing right = back air).'],
  ['Special','No direction = neutral special (projectile). Stick pointed: side = lunge, up = recovery (then you fall helpless until you land or grab a ledge), down = counter / burst.'],
  ['Shield and dodges', 'Hold shield to block (the bubble shrinks as it takes hits and breaks at zero). In the air, shield = air dodge: aim it with the stick. On the ground: shield + left / right = roll, shield + down = spot dodge.'],
  ['Out of shield', 'Shield + attack or grab = shield grab. Shield + jump = jump out of shield.'],
  ['Grab', 'Grab, or run and grab. Attack = pummel. Stick or C-stick direction = throw. Mash buttons to break free when you are grabbed.'],
  ['Taunt, pause', 'The taunt button taunts. Start pauses the match.'],
];
/** [name, text] - short tips */
export const TIPS = [
  ['L-cancel', 'Press shield just before you land from an aerial (within about 7 frames) and the landing lag is halved.'],
  ['Wavedash', 'Jump, then air dodge diagonally down into the ground. You land at once and slide along the floor.'],
  ['Ledge', 'Fall next to a ledge to grab it; you are briefly untouchable. From the ledge: up = climb up, toward the stage = roll up, attack = ledge attack, jump = ledge jump, down = let go. Grabbing again and again gives less and less protection.'],
  ['Tech', 'In hitstun, press shield just before you hit the ground, a wall or the ceiling to tech. You bounce up instead of lying down; hold left or right to tech-roll.'],
  ['DI', 'When a hit lands, hold the stick across the launch direction (sideways if you are flying up) to bend the knockback and live longer. Flick the stick during the freeze to nudge yourself (smash DI).'],
  ['Power shield', 'Tap shield just before a hit lands: no shield stun, and projectiles bounce back.'],
  ['Knocked down', 'Stick up or neutral = stand up, left / right = roll, attack = get-up attack.'],
];

let raf = 0, panelObj = null, offBind = null;

const list = rows => h('ul', { class: 'tips' }, rows.map(([a, b]) => h('li', null, h('b', { text: a }), ' ' + b)));

app.registerScreen('controls', {
  title: 'Controls',
  mount(el) {
    const left = h('div', { class: 'ctl-col' });
    const panelBox = h('div', { class: 'panel ctl-card ctl-rebind' });
    const cards = h('div', { class: 'ctl-cards' });   // the per-controller maps with live highlight (rebuilt when a binding changes)
    left.append(panelBox, cards);
    const right = h('div', { class: 'ctl-col' });
    const live = {}; // ctrlId -> { action: <tr> }
    const mk = (id, heading, note) => {
      let labels = {}, err = null;
      try { labels = app.input.labels(id) || {}; } catch (e) { err = String(e.message || e); }
      const rows = {};
      const tb = h('tbody');
      for (const k of Object.keys(labels)) {
        const tr = h('tr', null, h('td', { text: NAMES[k] || k }), h('td', { text: typeof labels[k] === 'string' ? labels[k] : JSON.stringify(labels[k]) }));
        rows[k] = tr; tb.append(tr);
      }
      if (note) tb.append(h('tr', null, h('td', { text: note[0] }), h('td', { text: note[1] })));
      live[id] = rows;
      cards.append(h('div', { class: 'panel ctl-card', 'data-nav': true }, h('h3', { text: heading }), err ? h('div', { class: 'bad', text: 'labels() error: ' + err }) : h('table', null, tb)));
    };
    const buildCards = () => {
    cards.replaceChildren(); for (const k in live) delete live[k];
    const connected = (() => { try { return app.input.connected(); } catch (e) { return ['kb0', 'kb1']; } })();
    const tap = app.settings.tapJump !== false;
    const kbTap = ['Tap jump', 'Not on keyboards: use the jump key'];
    const padTap = ['Tap jump', tap ? 'On: flick the stick up to jump (Options)' : 'Off: use the jump button (Options)'];
    if (app.touchMode()) mk('touch0', 'Touch screen (on-screen controller)', ['Tap jump', 'Flick the stick up to jump, or use the JUMP button']);
    mk('kb0', 'Keyboard 1 (P1 default)', kbTap);
    mk('kb1', 'Keyboard 2', kbTap);
    const pads = connected.filter(c => /^pad/.test(c));
    if (pads.length) pads.forEach(p => mk(p, app.ctrlName(p) + ' (connected)', padTap));
    else mk('pad0', 'Gamepad (none connected - plug one in and press a button)', padTap);
    cards.append(h('div', { class: 'panel ctl-card', 'data-nav': true }, h('h3', { text: 'Menus' }),
      h('table', null, h('tbody', null,
        ...[['Move', 'Arrows / WASD / D-pad / left stick'], ['OK', 'Enter / Space / A / Start'], ['Back', 'Esc / Backspace / B'], ['Select screen', 'Join: press any button. A / J / , = OK. B / K / . = back. Start / Enter / Backspace = go to stage select (2+ ready)'], ['Add CPU', 'I (kb1: \') or gamepad Y, while ready - or the + CPU buttons'], ['Edit a CPU', 'U (kb1: ;) or gamepad RB, while ready; I / Y removes it while editing'], ['In battle', 'Start / Enter / Backspace / Esc pauses (touch: the II button, top right)'], ['Touch screen', 'Tap anything. Select screen: tap Join (touch), tap a fighter, tap TAP WHEN READY, then START']].map(([a, b]) => h('tr', null, h('td', { text: a }), h('td', { text: b })))))));
    };
    buildCards();
    panelObj = mountControlsPanel(panelBox);
    offBind = onBindingsChange(() => { buildCards(); });
    right.append(
      h('div', { class: 'panel ctl-card', 'data-nav': true }, h('h3', { text: 'How it plays' }), h('div', { class: 'hint', text: 'Side-view platform fighter: damage % builds up and hits send you further. Get knocked past the edge of the blast zone and you lose a stock.' }), list(MOVES)),
      h('div', { class: 'panel ctl-card', 'data-nav': true }, h('h3', { text: 'Tips' }), list(TIPS)));
    el.append(
      h('div', { class: 'topbar' }, h('h1', { text: 'Controls' }), h('div', { class: 'grow' }), h('div', { class: 'hint', text: 'Choose a key or button, then press the new one. Pressed buttons light up in the maps below. Gamepads: standard mapping.' })),
      h('div', { class: 'ctl-wrap' }, left, right),
      h('div', { class: 'btn', 'data-nav': true, 'data-nav-default': true, onclick: () => app.back(), text: 'Back', style: { alignSelf: 'flex-start', marginTop: '8px' } }),
    );
    const tick = () => {
      raf = requestAnimationFrame(tick);
      let p; try { p = app.input.poll(); } catch (e) { return; }
      for (const id in live) {
        const o = p[id]; if (!o) continue;
        for (const k in live[id]) {
          const on = k === 'move' ? (o.left || o.right || o.up || o.down || o.x || o.y) : k === 'smash' ? (o.cx || o.cy) : o[k];
          live[id][k].classList.toggle('live', !!on);
        }
      }
    };
    raf = requestAnimationFrame(tick);
    app.music('menu');
  },
  unmount() { cancelAnimationFrame(raf); if (panelObj) panelObj.destroy(); panelObj = null; if (offBind) offBind(); offBind = null; },
});
