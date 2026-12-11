// menus/footballhud.js -- play-call panel for the Football mode: tap-friendly cards with a tiny drawn diagram of every play.
//   const p = new CallPanel({ title, color, onPick(call) });   parent.append(p.el);
//   p.setChoices(list, side)      list = plays from engine/footballplays.js (offChoices(...) or DEF_PLAYS), side 'off' | 'def'; cheap to call every frame (redraws only on a change)
//   p.setState({ locked, picked, cursor, secs, head })      p.destroy()
import { OFF_PLAYS } from '../engine/footballplays.js';
import { loadImage } from '../engine/sprites.js';
import { tinted, ensureFonts, fontsReady, FONT } from '../engine/hudart.js';
import { loadIsoFx, isoFxReady, drawRing, drawRingDash, drawStar } from '../engine/isofx.js';

const BASE_OFF_POS = OFF_PLAYS[3].pos;      // the plain formation (the Short Pass uses it unchanged)

const COL = { WR1: '#fc7474', WR2: '#7c7cfc', RB: '#f8f000', QB: '#ffffff', C: '#d0cccc', G: '#d0cccc' };   // the game's own player colours (6-digit hex: the ISO art is tinted with them)
const W = 76, H = 52, LOS_Y = 33, SY = 1.72, SX = 2.35;      // logical px; 1 yard of depth = SY px, 1 yard across = SX px

const px = (lat) => W / 2 + lat * SX;
const py = (fwd) => LOS_Y - fwd * SY;

// ---- ISO art for the diagram. EVERY pixel comes from the Backyard Football ISO (nothing is stroked / filled by code):
//   background  assets/stages/dmitri_dome.png  field-art bitmap (grass + yard lines), cropped and turned so the field runs up the card
//   players     engine/isofx drawRing          makeplay-res image1828 dotted ring, tinted to the role colour
//   zones       engine/isofx drawRingDash      makeplay-res image1844 yellow dashed ring
//   routes      engine/isofx drawStar          teamname-res image998 star mask, stamped along the path (dotted trail), + the cursors/moveUpWhite arrow as the arrow head
//   lettering   assets/ui/fonts/bysbody.ttf    (kick cards)
// Cards are drawn once the art has loaded (they repaint themselves when it arrives).
const ISO = { p: null, ok: false, field: null, arrow: null };
const waiting = new Set();
function ensureIso() {
  if (ISO.p) return ISO.p;
  ISO.p = Promise.all([loadImage('stages/dmitri_dome.png'), loadImage('ui/cursors/moveUpWhite.png'), loadIsoFx(), ensureFonts()]).then(([f, a]) => {
    ISO.field = f; ISO.arrow = a; ISO.ok = !!(f && isoFxReady());
    const fns = [...waiting]; waiting.clear(); for (const fn of fns) { try { fn(); } catch (e) { /* ignore */ } }
  }).catch((e) => { console.warn('[footballhud] ISO art failed to load', e); });
  return ISO.p;
}
const hexOf = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#ffffff');

function arrowHead(g, x1, y1, ang, col, size, alpha) {
  const t = tinted(ISO.arrow, hexOf(col)); if (!t) return;
  g.save(); g.globalAlpha *= alpha; g.imageSmoothingEnabled = false; g.translate(x1, y1); g.rotate(ang + Math.PI / 2);
  g.drawImage(t, -size / 2, -size * 0.85, size, size); g.restore();
}
// dotted trail of ISO stars along a polyline; `step` bigger = sparser (dashed look)
function trail(g, pts, col, size, step, alpha) {
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 0.01) continue;
    for (let d = carry; d <= L; d += step) drawStar(g, a[0] + dx * d / L, a[1] + dy * d / L, size, hexOf(col), 0, alpha);
    carry = ((carry - L) % step + step) % step;
  }
}
function arrow(g, x0, y0, x1, y1, col, w = 1.6, alpha = 1, dash = 0) {
  const a = Math.atan2(y1 - y0, x1 - x0), back = 3;   // the trail stops under the arrow head
  trail(g, [[x0, y0], [x1 - back * Math.cos(a), y1 - back * Math.sin(a)]], col, Math.max(2, w * 1.5), dash ? 5 : 2.4, alpha);
  arrowHead(g, x1, y1, a, col, 3 + w * 2.4, alpha);
}
function path(g, pts, col, w = 1.6, dash, alpha = 1) {
  if (pts.length < 2) return;
  const n = pts.length, last = pts[n - 1], prev = pts[n - 2], a = Math.atan2(last[1] - prev[1], last[0] - prev[0]), back = 3;
  const body = pts.slice(0, n - 1).concat([[last[0] - back * Math.cos(a), last[1] - back * Math.sin(a)]]);
  trail(g, body, col, Math.max(2, w * 1.5), dash ? 5 : 2.4, alpha);
  arrowHead(g, last[0], last[1], a, col, 3 + w * 2.4, alpha);
}
function field(g) {
  const im = ISO.field; if (!im) return;
  g.save(); g.imageSmoothingEnabled = true; g.translate(W, 0); g.rotate(Math.PI / 2);   // field x -> card y (up = forward), 50-yard line sits on the line of scrimmage
  g.drawImage(im, 680 - LOS_Y * 2.63, 312, H * 2.63, W * 2.63, 0, 0, H, W); g.restore();   // rows 312..512: plain grass + hash marks, between the yard-number rows
}
const ring = (g, x, y, d, col, alpha = 1) => drawRing(g, x, y, d, d, hexOf(col), alpha);

/** draw one play into a canvas (it is sized for the device pixel ratio here) */
export function drawDiagram(canvas, play, side) {
  const dpr = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!ISO.ok) { waiting.add(() => drawDiagram(canvas, play, side)); ensureIso(); return; }
  field(g);
  if (!play || !play.pos) { // kicks
    const L = { punt: 'PUNT', fg: 'FIELD GOAL', xp: 'KICK IT' }[play && play.kind] || '?';
    arrow(g, W / 2, LOS_Y - 8, W / 2, 10, '#f8f000', 1.6);
    ring(g, W / 2, LOS_Y - 3, 6, '#ffffff'); ring(g, W / 2, LOS_Y + 11, 6, '#ffffff');
    if (fontsReady()) { g.fillStyle = '#ffffff'; g.font = '19px ' + FONT.body; g.textAlign = 'center'; g.fillText(L, W / 2, 28); }
    return;
  }
  if (side === 'def') {
    // light offense for context
    for (const k of ['QB', 'RB', 'WR1', 'WR2', 'C', 'G']) { const p = BASE_OFF_POS[k]; ring(g, px(p[1]), py(p[0]), 5, '#ffffff', 0.45); }
    for (const [role, a] of Object.entries(play.asg)) {
      const p = play.pos[role], x = px(p[1]), y = py(p[0]);
      if (a.t === 'zone') { drawRingDash(g, px(a.l), py(a.f), a.r * SX * 1.8, a.r * SY * 1.8, 0.8); arrow(g, x, y, px(a.l), py(a.f) + 2, '#fdcf0c', 1.1, 0.8); }
      else if (a.t === 'man') { const tg = ['WR1', 'WR2', 'RB'][a.r]; const q = BASE_OFF_POS[tg]; path(g, [[x, y], [px(q[1]), py(q[0] + 1.5)]], '#e0a864', 1.4, true); }
      else if (a.t === 'rush') arrow(g, x, y, px(play.pos.DL1 === play.pos[role] ? -1 : 1), py(-4), '#fc0000', 1.8);
      else if (a.t === 'spy') path(g, [[x, y], [W / 2, py(-1)]], '#b4bcf0', 1.5, true);
      else if (a.t === 'contain') arrow(g, x, y, x + (p[1] >= 0 ? 7 : -7), py(-2), '#fc0000', 1.6);
    }
    for (const p of Object.values(play.pos)) ring(g, px(p[1]), py(p[0]), 6, '#fc7474');
    return;
  }
  // offense
  for (const [role, a] of Object.entries(play.asg)) {
    const p = play.pos[role], x = px(p[1]), y = py(p[0]), col = COL[role] || '#ffffff';
    if (a.t === 'route' || a.t === 'carry') {
      const pts = [[x, y], ...a.pts.map(q => [px(q[1]), py(q[0])])];
      path(g, pts, a.t === 'carry' ? '#f8f000' : col, a.t === 'carry' ? 2.2 : 1.7);
    } else if (a.t === 'drop') path(g, [[x, y], [x, y + a.d * SY * 0.7]], '#ffffff', 1.2, true, 0.67);
    else if (a.t === 'handoff') path(g, [[x, y], [px(play.pos.RB[1]), py(play.pos.RB[0]) - 1]], '#ffffff', 1.2, true, 0.67);
    else if (a.t === 'flea') path(g, [[x, y], [x, y + 5]], '#ffffff', 1.2, true, 0.67);
    else if (a.t === 'lead') path(g, [[x, y], [x + (p[1] >= 0 ? 7 : -7), py(1.5)]], '#d0cccc', 1.3, false, 0.55);
  }
  for (const [role, p] of Object.entries(play.pos)) ring(g, px(p[1]), py(p[0]), role === 'QB' ? 7 : 6.2, COL[role] || '#ffffff');
}

export class CallPanel {
  constructor({ title = '', color = '#f8f000', onPick = null, compact = false } = {}) {
    this.onPick = onPick; this.key = ''; this.cards = []; this.list = []; this.state = {};
    const d = document;
    this.el = d.createElement('div'); this.el.className = 'fbh' + (compact ? ' compact' : '');
    this.head = d.createElement('div'); this.head.className = 'fbh-head';
    this.chip = d.createElement('i'); this.chip.style.background = color;
    this.ttl = d.createElement('b'); this.ttl.textContent = title;
    this.sub = d.createElement('span'); this.sub.className = 'fbh-sub';
    this.tim = d.createElement('em'); this.tim.className = 'fbh-t';
    this.head.append(this.chip, this.ttl, this.sub, this.tim);
    this.row = d.createElement('div'); this.row.className = 'fbh-row';
    this.el.append(this.head, this.row);
    this.row.addEventListener('contextmenu', e => e.preventDefault());
  }
  setTitle(t, color) { this.ttl.textContent = t; if (color) this.chip.style.background = color; }
  setChoices(list, side) {
    const key = side + ':' + list.map(p => p.id).join(',');
    if (key === this.key) return;
    this.key = key; this.list = list; this.row.replaceChildren(); this.cards = [];
    list.forEach((p, i) => {
      const c = document.createElement('div'); c.className = 'fbh-card'; c.dataset.i = i;
      const cv = document.createElement('canvas'); cv.className = 'fbh-dia';
      const n = document.createElement('div'); n.className = 'fbh-name'; n.textContent = p.name;
      const k = document.createElement('div'); k.className = 'fbh-key'; k.textContent = i === 9 ? '0' : String(i + 1);
      c.append(cv, n, k); c.title = p.blurb || p.name;
      c.addEventListener('pointerdown', e => { e.preventDefault(); if (this.state.locked || this.state.picked) return; if (this.onPick) this.onPick(p.call, i); });
      this.row.append(c); this.cards.push(c);
      drawDiagram(cv, p, side);
    });
    this.state = { ...this.state, _k: '' };
  }
  setState(s) {
    const st = { locked: !!s.locked, picked: s.picked || 0, cursor: s.cursor == null ? -1 : s.cursor, secs: s.secs == null ? '' : s.secs, head: s.head || '' };
    const sig = st.locked + '|' + st.picked + '|' + st.cursor + '|' + st.secs + '|' + st.head;
    if (sig === this.state._k) return;
    this.state = { ...st, _k: sig };
    this.el.classList.toggle('locked', st.locked || !!st.picked);
    this.sub.textContent = st.head; this.tim.textContent = st.secs === '' ? '' : st.secs + 's';
    this.cards.forEach((c, i) => {
      c.classList.toggle('cur', i === st.cursor && !st.locked && !st.picked);
      c.classList.toggle('pick', !!st.picked && this.list[i] && this.list[i].call === st.picked);
    });
  }
  destroy() { this.el.remove(); this.onPick = null; }
}
