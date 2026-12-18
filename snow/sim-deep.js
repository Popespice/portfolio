// Diagram: snow depth compared with familiar objects, drawn to scale.
import { stage, css, clamp, lerp, reduce } from './common.js';

/* ---------- OBJECT HEIGHTS: edit here ----------
   h = labeled height in feet (what the label says and what the ruler measures).
   top = highest point of the drawing in feet; an object counts as buried only when the snow is
   deeper than top (defaults to h). w = drawn width in feet (front or side view, to scale).
   Sources: CDC adult 5.75; Camry 56.9 in; RAV4 67 in; USPS mailbox 41-45 in; MUTCD stop sign top 9.5;
   NBA rim 10; school bus 121-128 in; giraffe 18 (Smithsonian); utility pole 34 above ground (40 ft pole,
   6 ft set); moose 6.5 at shoulder, antlers reach 7 (NPS 6-7 ft). Vehicles and the bus are drawn in side profile with shortened lengths so more objects fit. Houses vary, so they are labeled "typical".
   The building is drawn story by story at 10 ft per story, 10 stories. */
export const OBJECTS = [
  { id: 'hydrant', name: 'Fire hydrant, typical', short: 'Hydrant', h: 2.5, w: 1.0, bury: 'a fire hydrant' },
  { id: 'mailbox', name: 'Mailbox', short: 'Mailbox', h: 3.6, w: 1.7, bury: 'a mailbox' },
  { id: 'car', name: 'Midsize car', short: 'Car', h: 4.75, w: 10.5, bury: 'a car' },
  { id: 'suv', name: 'SUV', short: 'SUV', h: 5.6, w: 11, bury: 'an SUV' },
  { id: 'person', name: 'Adult', short: 'Person', h: 5.75, w: 2, bury: 'a person' },
  { id: 'moose', name: 'Moose', short: 'Moose', h: 6.5, top: 7, w: 8.6, bury: 'a moose' },
  { id: 'sign', name: 'Stop sign (top)', short: 'Stop sign', h: 9.5, w: 2.4, bury: 'a stop sign' },
  { id: 'hoop', name: 'Basketball rim', short: 'Hoop rim', h: 10, top: 11, w: 5.4, bury: 'a basketball hoop' },
  { id: 'bus', name: 'School bus', short: 'School bus', h: 10.5, w: 20, bury: 'a school bus' },
  { id: 'house1', name: 'One-story house, typical', short: '1-story house', h: 13, w: 20, bury: 'a one-story house' },
  { id: 'giraffe', name: 'Giraffe', short: 'Giraffe', h: 18, w: 8.8, bury: 'a giraffe' },
  { id: 'house2', name: 'Two-story house, typical', short: '2-story house', h: 20, w: 22, bury: 'a two-story house' },
  { id: 'pole', name: 'Utility pole', short: 'Utility pole', h: 34, w: 7, bury: 'a utility pole' },
  { id: 'building', name: '10-story apartment building', short: '10 stories', h: 100, w: 28, bury: 'a 10-story apartment building', stories: 10 },
];
OBJECTS.sort((a, b) => a.h - b.h);

export const PRESETS = [
  ["New York City's biggest storm, Jan 2016", 27.5, 'storm'],
  ["Chicago's average year", 38.4, 'year'],
  ['Near Buffalo, Nov 2014, in two days', 65, 'storm'],
  ['Silver Lake, CO, in 24 hours', 76, 'storm', 'about 76 in'],
  ["Syracuse's average year", 127.8, 'year'],
  ["Valdez, AK, average year", 325.3, 'year'],
  ['Deepest snow on the ground: Tamarack, CA, 1911', 451, 'ground'],
  ['Paradise, Mt. Rainier, average year', 670.8, 'year'],
  ['Record season: Mount Baker, 1998-99', 1140, 'year'],
];

/* ---------- color + path helpers ---------- */
const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = h.replace(/./g, m => m + m); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); };
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
function gx(c, x0, x1, col, k = 0.22) {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, mix(col, '#ffffff', k)); g.addColorStop(0.45, col); g.addColorStop(1, mix(col, '#0b1a2a', k * 1.7));
  return g;
}
function gy(c, y0, y1, a, b) { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; }
function poly(c, p) { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); }
function rrect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function fs(c, fill, u, line = 'rgba(15,30,50,.55)') { c.fillStyle = fill; c.fill(); if (line) { c.strokeStyle = line; c.lineWidth = u * 1.1; c.stroke(); } }
function ell(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 6.2832); }

/* ---------- drawings: y is up, origin at ground center, units are feet, u = one pixel in feet ---------- */
function vehicle(c, u, o) {
  const hw = o.w / 2;
  for (const sx of [-1, 1]) { rrect(c, sx > 0 ? hw - 0.75 : -hw + 0.1, 0, 0.65, o.by * 0.5, 0.15); fs(c, '#1b222b', u, null); }
  poly(c, [-hw + 0.5, o.by - 0.2, -o.ri, o.ry, o.ri, o.ry, hw - 0.5, o.by - 0.2]); fs(c, gx(c, -hw, hw, o.color, 0.28), u);
  const gi = 0.28;
  poly(c, [-hw + 0.85, o.by + 0.1, -o.ri + gi * 0.8, o.ry - gi, o.ri - gi * 0.8, o.ry - gi, hw - 0.85, o.by + 0.1]);
  fs(c, gy(c, o.ry, o.by, '#c8e4f6', '#5f86a8'), u, 'rgba(15,30,50,.45)');
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = u * 1.4; c.beginPath(); c.moveTo(-o.ri * 0.45, o.ry - gi * 1.4); c.lineTo(-hw * 0.55, o.by + 0.25); c.stroke();
  rrect(c, -hw, 0.45, o.w, o.by - 0.2, 0.55); fs(c, gx(c, -hw, hw, o.color, 0.26), u);
  c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(-hw + 0.3, o.by - 0.45, o.w - 0.6, 0.12);
  for (const sx of [-1, 1]) { ell(c, sx * (hw - 0.85), o.by * 0.62, 0.5, 0.26); fs(c, '#fff7d6', u); }
  rrect(c, -1.05, o.by * 0.38, 2.1, o.by * 0.38, 0.2); fs(c, '#27303a', u, null);
  c.strokeStyle = 'rgba(180,200,220,.5)'; c.lineWidth = u; for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(-0.95, o.by * (0.38 + 0.095 * i)); c.lineTo(0.95, o.by * (0.38 + 0.095 * i)); c.stroke(); }
  rrect(c, -hw + 0.05, 0.4, o.w - 0.1, 0.5, 0.2); fs(c, '#39434e', u, null);
  rrect(c, -0.4, 0.5, 0.8, 0.3, 0.05); fs(c, '#e8edf2', u, null);
  for (const sx of [-1, 1]) { rrect(c, sx * (hw + 0.1) - 0.2, o.by + 0.2, 0.4, 0.55, 0.15); fs(c, mix(o.color, '#000000', 0.2), u, null); }
}
const DRAW = {
  hydrant(c, u) {
    rrect(c, -0.5, 0, 1, 0.22, 0.05); fs(c, gx(c, -0.5, 0.5, '#b32b25'), u);
    rrect(c, -0.32, 0.2, 0.64, 1.7, 0.08); fs(c, gx(c, -0.32, 0.32, '#d23a30'), u);
    for (const sx of [-1, 1]) { rrect(c, sx * 0.34 - (sx > 0 ? 0 : 0.22), 1.0, 0.22, 0.34, 0.08); fs(c, gx(c, -0.5, 0.5, '#b32b25'), u); }
    rrect(c, -0.4, 1.78, 0.8, 0.16, 0.05); fs(c, gx(c, -0.4, 0.4, '#b32b25'), u);
    c.beginPath(); c.moveTo(-0.34, 1.94); c.quadraticCurveTo(0, 2.55, 0.34, 1.94); c.closePath(); fs(c, gx(c, -0.34, 0.34, '#d23a30'), u);
    ell(c, 0, 2.5, 0.09, 0.07); fs(c, '#b32b25', u, null);
  },
  mailbox(c, u) {
    rrect(c, -0.12, 0, 0.24, 2.7, 0.04); fs(c, gx(c, -0.12, 0.12, '#8a6a4c'), u);
    rrect(c, -0.8, 2.55, 1.6, 0.18, 0.05); fs(c, gx(c, -0.8, 0.8, '#7b5c40'), u);
    c.beginPath(); c.moveTo(-0.68, 2.7); c.lineTo(-0.68, 3.0); c.arc(0, 3.0, 0.68, Math.PI, 0, true); c.lineTo(0.68, 2.7); c.closePath(); fs(c, gx(c, -0.68, 0.68, '#3f6b94', 0.3), u);
    c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(-0.55, 3.05, 1.1, 0.07);
    rrect(c, 0.68, 3.0, 0.14, 0.6, 0.04); fs(c, '#d23a30', u, null);
    rrect(c, 0.62, 3.42, 0.3, 0.18, 0.05); fs(c, '#d23a30', u, null);
  },
  person(c, u) {
    for (const sx of [-1, 1]) { rrect(c, sx * 0.3 - 0.27, 0, 0.54, 2.9, 0.15); fs(c, gx(c, -0.6, 0.6, '#35435a'), u, null); rrect(c, sx * 0.3 - 0.3, 0, 0.6, 0.22, 0.1); fs(c, '#1d242d', u, null); }
    for (const sx of [-1, 1]) { rrect(c, sx * 0.82 - 0.2, 2.6, 0.4, 2.0, 0.2); fs(c, gx(c, -1, 1, '#d8602f'), u, null); ell(c, sx * 0.82, 2.5, 0.2, 0.2); fs(c, '#f1c8a2', u, null); }
    rrect(c, -0.7, 2.7, 1.4, 2.0, 0.4); fs(c, gx(c, -0.7, 0.7, '#e2692f', 0.25), u);
    c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(-0.03, 2.75, 0.06, 1.85);
    rrect(c, -0.42, 4.55, 0.84, 0.32, 0.14); fs(c, '#2f6f9f', u, null);
    ell(c, 0, 5.2, 0.4, 0.46); fs(c, gx(c, -0.4, 0.4, '#f1c8a2', 0.12), u);
    c.beginPath(); c.arc(0, 5.3, 0.46, Math.PI, 0, true); c.closePath(); fs(c, gx(c, -0.46, 0.46, '#3c6e8f', 0.25), u);
    ell(c, 0, 5.72, 0.12, 0.1); fs(c, '#f4f7fa', u, null);
    c.fillStyle = '#26303b'; c.fillRect(-0.2, 5.17, 0.07, 0.07); c.fillRect(0.13, 5.17, 0.07, 0.07);
  },
  car(c, u) { vehicle(c, u, { w: 6, by: 2.5, ry: 4.75, ri: 1.75, color: '#3d73a8' }); },
  suv(c, u) { vehicle(c, u, { w: 6.6, by: 3.2, ry: 5.6, ri: 2.9, color: '#2f7058' }); },
  moose(c, u) {
    c.save(); c.scale(1.08, 1.08); u /= 1.08;
    const br = '#5a4030', dk = '#3b2a20';
    for (const x of [-2.6, -1.9, 1.6, 2.4]) { poly(c, [x - 0.22, 2.9, x + 0.22, 2.9, x + 0.14, 0.3, x - 0.14, 0.3]); fs(c, gx(c, x - 0.2, x + 0.2, '#4a3426'), u, null); rrect(c, x - 0.2, 0, 0.4, 0.35, 0.1); fs(c, '#1f1812', u, null); }
    c.beginPath(); c.moveTo(-3.3, 3.2); c.quadraticCurveTo(-3.3, 5.6, -1.4, 5.9); c.quadraticCurveTo(0.3, 6.0, 1.4, 5.2); c.lineTo(2.1, 3.1); c.quadraticCurveTo(2.2, 2.8, 1.7, 2.8); c.lineTo(-2.9, 2.8); c.quadraticCurveTo(-3.3, 2.8, -3.3, 3.2); c.closePath();
    fs(c, gy(c, 6, 2.8, mix(br, '#ffffff', 0.15), dk), u);
    c.beginPath(); c.moveTo(1.0, 5.4); c.quadraticCurveTo(2.0, 5.3, 2.9, 4.5); c.lineTo(3.7, 3.0); c.quadraticCurveTo(4.0, 2.6, 3.6, 2.5); c.lineTo(2.9, 2.6); c.quadraticCurveTo(2.2, 3.6, 1.3, 4.0); c.closePath(); fs(c, gx(c, 1, 4, br, 0.15), u);
    rrect(c, 3.3, 2.4, 0.8, 0.75, 0.3); fs(c, '#6a4e3b', u);
    ell(c, 2.9, 4.4, 0.08, 0.08); c.fillStyle = '#111'; c.fill();
    c.strokeStyle = '#d9c7a4'; c.lineWidth = Math.max(u * 1.6, 0.16); c.lineCap = 'round';
    c.beginPath(); c.moveTo(2.3, 5.3); c.lineTo(2.1, 6.0); c.moveTo(2.2, 5.7); c.lineTo(1.2, 5.95); c.moveTo(2.2, 5.7); c.lineTo(1.6, 6.0); c.moveTo(2.15, 5.85); c.lineTo(2.7, 6.0); c.stroke(); c.lineCap = 'butt';
    c.restore();
  },
};
function house(c, u, o) {
  const hw = o.w / 2, wh = o.wall, pk = o.peak, ov = 1.2;
  rrect(c, -hw + 0.6, 0, o.w - 1.2, wh, 0.05); fs(c, gx(c, -hw, hw, o.color, 0.18), u);
  c.strokeStyle = 'rgba(0,0,0,.09)'; c.lineWidth = u; for (let y = 1; y < wh; y += 0.9) { c.beginPath(); c.moveTo(-hw + 0.6, y); c.lineTo(hw - 0.6, y); c.stroke(); }
  poly(c, [-hw - ov * 0.4, wh - 0.2, 0, pk, hw + ov * 0.4, wh - 0.2]); fs(c, gy(c, pk, wh, '#6a5a52', '#4a3f3a'), u);
  c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = u; for (let k = 1; k < 5; k++) { const y = wh - 0.2 + (pk - wh + 0.2) * k / 5, x = (hw + ov * 0.4) * (1 - k / 5); c.beginPath(); c.moveTo(-x, y); c.lineTo(x, y); c.stroke(); }
  c.fillStyle = mix('#ffffff', o.color, 0.4); c.fillRect(-hw + 0.6, wh - 0.4, o.w - 1.2, 0.4);
  for (const f of o.floors) { for (const wx of f.win) { rrect(c, wx - 0.9, f.y, 1.8, 2.4, 0.08); fs(c, gy(c, f.y + 2.4, f.y, '#f6e3a4', '#e0a95a'), u); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = u * 1.5; c.beginPath(); c.moveTo(wx, f.y); c.lineTo(wx, f.y + 2.4); c.moveTo(wx - 0.9, f.y + 1.2); c.lineTo(wx + 0.9, f.y + 1.2); c.stroke(); } }
  rrect(c, o.door - 0.8, 0, 1.6, 3.4, 0.08); fs(c, gx(c, o.door - 0.8, o.door + 0.8, '#8b3a2f', 0.2), u);
  ell(c, o.door + 0.45, 1.6, 0.1, 0.1); c.fillStyle = '#e8c660'; c.fill();
  if (o.attic) { ell(c, 0, pk - 2.6, 0.9, 0.9); fs(c, gy(c, pk - 1.7, pk - 3.5, '#bfe0f2', '#6c97b8'), u); }
  c.fillStyle = '#4a3f3a'; c.fillRect(hw * 0.45, wh + 0.3, 1.2, (pk - wh) * 0.55);
}
Object.assign(DRAW, {
  sign(c, u) {
    rrect(c, -0.1, 0, 0.2, 7.5, 0.03); fs(c, gx(c, -0.1, 0.1, '#8d99a5'), u);
    const R = 1.2, cy = 8.3, p = []; for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; p.push(Math.cos(a) * R, cy + Math.sin(a) * R); }
    poly(c, p); fs(c, '#f2f4f6', u);
    const q = []; for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; q.push(Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * 0.9); }
    poly(c, q); fs(c, gx(c, -R, R, '#c8322b', 0.18), u, null);
    if (u < 0.08) { c.save(); c.translate(0, cy); c.scale(1, -1); c.fillStyle = '#fff'; c.font = `800 0.55px Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('STOP', 0, 0.02); c.restore(); }
  },
  hoop(c, u) {
    rrect(c, -2.5, 0, 0.35, 11, 0.06); fs(c, gx(c, -2.5, -2.15, '#5d6a77'), u);
    c.fillStyle = '#5d6a77'; c.beginPath(); c.moveTo(-2.25, 10.2); c.lineTo(-1.2, 9.4); c.lineTo(-1.2, 9.9); c.lineTo(-2.25, 10.8); c.fill();
    rrect(c, -1.4, 8.7, 0.2, 2.6, 0.04); fs(c, '#f5f8fa', u);
    c.strokeStyle = '#d8502a'; c.lineWidth = Math.max(u * 1.6, 0.14); c.beginPath(); c.moveTo(-1.2, 10); c.lineTo(0.6, 10); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = u * 1.2; for (let k = 0; k < 5; k++) { c.beginPath(); c.moveTo(-1.1 + k * 0.42, 10); c.lineTo(-0.9 + k * 0.34, 8.9); c.stroke(); }
    c.beginPath(); c.moveTo(-1.0, 9.1); c.lineTo(0.5, 9.1); c.stroke();
    rrect(c, -3.2, 0, 1.8, 0.5, 0.1); fs(c, '#39434e', u, null);
  },
  bus(c, u) {
    const hw = 4.2;
    for (const sx of [-1, 1]) { rrect(c, sx > 0 ? hw - 1.0 : -hw + 0.25, 0, 0.8, 1.6, 0.2); fs(c, '#161b21', u, null); }
    rrect(c, -hw, 0.9, 2 * hw, 9.1, 0.5); fs(c, gx(c, -hw, hw, '#f2b705', 0.3), u);
    rrect(c, -hw + 0.4, 5.8, 2 * hw - 0.8, 3.7, 0.3); fs(c, gy(c, 9.5, 5.8, '#cfe8f7', '#5f86a8'), u, 'rgba(15,30,50,.45)');
    c.strokeStyle = '#15191e'; c.lineWidth = Math.max(u * 1.6, 0.14); c.beginPath(); c.moveTo(0, 5.8); c.lineTo(0, 9.5); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.moveTo(-3.4, 9.2); c.lineTo(-2.2, 9.2); c.lineTo(-3.3, 6.4); c.lineTo(-3.5, 6.4); c.fill();
    c.fillStyle = '#15191e'; c.fillRect(-hw + 0.1, 4.9, 2 * hw - 0.2, 0.5); c.fillRect(-hw + 0.1, 1.9, 2 * hw - 0.2, 0.28);
    for (const sx of [-1, 1]) { ell(c, sx * 3.6, 10.2, 0.34, 0.24); fs(c, '#f46b2a', u, null); ell(c, sx * 2.9, 10.2, 0.34, 0.24); fs(c, '#d9302a', u, null); ell(c, sx * 3.4, 3.5, 0.34, 0.34); fs(c, '#fff7d6', u); }
    rrect(c, -2.0, 2.4, 4.0, 1.9, 0.2); fs(c, '#262e37', u, null);
    rrect(c, -hw - 0.1, 0.6, 2 * hw + 0.2, 0.7, 0.2); fs(c, '#39434e', u, null);
    rrect(c, -0.9, 0.75, 1.8, 0.4, 0.05); fs(c, '#e8edf2', u, null);
    rrect(c, -hw - 0.5, 6.5, 0.5, 0.4, 0.1); fs(c, '#d9302a', u, null);
  },
  house1(c, u) { house(c, u, { w: 20, wall: 8.5, peak: 14, color: '#d9b98c', door: 2.5, floors: [{ y: 3.2, win: [-6, -2.5, 6.5] }] }); },
  house2(c, u) { house(c, u, { w: 22, wall: 17, peak: 24, color: '#a9c1d4', door: 0, attic: true, floors: [{ y: 3.4, win: [-7, -3.5, 3.5, 7] }, { y: 10, win: [-7, -3.5, 0, 3.5, 7] }] }); },
  giraffe(c, u) {
    const co = '#d7a24a', sp = '#8a5326';
    for (const x of [-2.1, -1.3, 1.5, 2.3]) { poly(c, [x - 0.28, 6.4, x + 0.28, 6.4, x + 0.16, 0.45, x - 0.16, 0.45]); fs(c, gx(c, x - 0.3, x + 0.3, co), u, null); rrect(c, x - 0.22, 0, 0.44, 0.5, 0.1); fs(c, '#3b2a20', u, null); }
    c.beginPath(); c.moveTo(-3.0, 8.4); c.quadraticCurveTo(-3.2, 6.3, -1.8, 6.2); c.lineTo(2.2, 6.2); c.quadraticCurveTo(3.0, 6.3, 3.0, 8.2); c.quadraticCurveTo(2.8, 10.0, 0.4, 10.0); c.quadraticCurveTo(-2.8, 10.2, -3.0, 8.4); c.closePath(); fs(c, gx(c, -3, 3, co, 0.2), u);
    c.beginPath(); c.moveTo(1.6, 9.4); c.lineTo(2.7, 15.4); c.lineTo(3.5, 15.2); c.lineTo(3.0, 9.0); c.closePath(); fs(c, gx(c, 1.6, 3.5, co, 0.2), u);
    c.beginPath(); c.moveTo(2.6, 15.6); c.quadraticCurveTo(3.1, 17.4, 3.8, 17.1); c.lineTo(5.0, 16.7); c.quadraticCurveTo(5.3, 16.1, 4.8, 15.9); c.lineTo(3.8, 15.4); c.closePath(); fs(c, gx(c, 2.6, 5.2, co, 0.2), u);
    c.strokeStyle = '#6e5a46'; c.lineWidth = Math.max(u * 1.6, 0.13); for (const x of [3.2, 3.9]) { c.beginPath(); c.moveTo(x, 17.2); c.lineTo(x - 0.05, 17.9); c.stroke(); ell(c, x - 0.05, 17.97, 0.14, 0.14); c.fillStyle = '#3b2a20'; c.fill(); }
    ell(c, 2.6, 16.9, 0.28, 0.17); fs(c, co, u, null); ell(c, 4.0, 16.9, 0.08, 0.08); c.fillStyle = '#111'; c.fill();
    c.beginPath(); c.moveTo(-3.0, 8.4); c.quadraticCurveTo(-3.8, 7.0, -3.5, 5.6); c.strokeStyle = '#6e5a46'; c.lineWidth = Math.max(u * 1.6, 0.12); c.stroke();
    c.fillStyle = sp; for (const [x, y, r] of [[-2, 8.6, .42], [-0.9, 7.2, .38], [0.3, 8.8, .46], [1.4, 7.4, .36], [-1.6, 7.0, .3], [2.3, 8.2, .34], [2.4, 11.5, .3], [2.7, 13.4, .27], [2.9, 9.8, .28], [-0.4, 9.4, .3], [2.3, 7.0, .28], [-2.2, 9.5, .3]]) { ell(c, x, y, r, r * 0.85); c.fill(); }
  },
  pole(c, u) {
    c.beginPath(); c.moveTo(-0.45, 0); c.lineTo(-0.3, 34); c.lineTo(0.3, 34); c.lineTo(0.45, 0); c.closePath(); fs(c, gx(c, -0.45, 0.45, '#8a6a4a', 0.25), u);
    rrect(c, -3.3, 31.2, 6.6, 0.45, 0.06); fs(c, gx(c, -3.3, 3.3, '#7b5c40'), u);
    for (const x of [-3, -1.2, 1.2, 3]) { rrect(c, x - 0.12, 31.6, 0.24, 0.7, 0.08); fs(c, '#5aa6a0', u, null); }
    rrect(c, 0.5, 26.4, 1.2, 2.3, 0.3); fs(c, gx(c, 0.5, 1.7, '#7f8b97', 0.3), u);
    c.strokeStyle = 'rgba(25,30,38,.8)'; c.lineWidth = Math.max(u * 1.2, 0.05); for (const x of [-3, -1.2, 1.2, 3]) { c.beginPath(); c.moveTo(x, 32.3); c.quadraticCurveTo(x * 1.6, 31.2, x * 2.4, 30.4); c.stroke(); }
  },
  building(c, u, ex) {
    const hw = 11, n = 10, lit = ex && ex.t || 0;
    rrect(c, -hw, 0, 2 * hw, 100, 0.3); fs(c, gx(c, -hw, hw, '#b9877a', 0.18), u);
    for (let s = 0; s < n; s++) {
      const y0 = s * 10;
      c.strokeStyle = 'rgba(0,0,0,.2)'; c.lineWidth = u; c.beginPath(); c.moveTo(-hw, y0); c.lineTo(hw, y0); c.stroke();
      for (let k = 0; k < 5; k++) { const x = -hw + 1.1 + k * 4.4; if (s === 0 && k === 2) { rrect(c, x, 0, 2.4, 5.2, 0.2); fs(c, gx(c, x, x + 2.4, '#4c5d6e'), u, null); continue; } rrect(c, x, y0 + 3.2, 2.4, 4.2, 0.2); fs(c, ((s * 7 + k * 3) % 5 === 0) ? gy(c, y0 + 7.4, y0 + 3.2, '#f6e3a4', '#e0a95a') : gy(c, y0 + 7.4, y0 + 3.2, '#b9d6ea', '#5f86a8'), u, null); }
    }
    rrect(c, -hw - 0.3, 99.2, 2 * hw + 0.6, 1.4, 0.2); fs(c, gx(c, -hw, hw, '#8c5f55', 0.1), u);
  },
});

/* ---------- side-profile vehicles, bus, moose, giraffe (override the first drafts) ---------- */
function wheel(c, u, x, r) {
  ell(c, x, r, r + 0.2, r + 0.2); c.fillStyle = '#161c23'; c.fill();
  ell(c, x, r, r, r); fs(c, '#262e38', u, null);
  ell(c, x, r, r * 0.56, r * 0.56); fs(c, gy(c, r * 1.6, r * 0.4, '#eef3f8', '#9fb0c2'), u, null);
  ell(c, x, r, r * 0.16, r * 0.16); c.fillStyle = '#4a5663'; c.fill();
}
function carSide(c, u, o) {
  const hw = o.L / 2, col = o.color;
  // cabin
  poly(c, [-hw + o.rb, o.ty, -hw + o.rr, o.roof, hw - o.fr, o.roof, hw - o.fb, o.by]); fs(c, gy(c, o.roof, o.by, mix(col, '#ffffff', 0.25), col), u);
  const i = 0.35;
  poly(c, [-hw + o.rb + i * 0.8, o.ty + 0.2, -hw + o.rr + i * 0.7, o.roof - i, hw - o.fr - i * 0.2, o.roof - i, hw - o.fb - i * 1.1, o.by + 0.12]);
  fs(c, gy(c, o.roof, o.by, '#d9eefb', '#7ea6c6'), u, 'rgba(15,30,50,.4)');
  c.fillStyle = col; c.fillRect(o.pil - 0.16, o.by + 0.05, 0.32, o.roof - o.by - 0.4);
  // body
  poly(c, [-hw, 0.8, -hw, o.ty, -hw + 0.55, o.ty + 0.25, hw - o.fb - 0.2, o.by + 0.1, hw - 0.5, o.hy, hw, o.hy - 0.7, hw, 0.8]);
  c.lineJoin = 'round'; fs(c, gy(c, o.by + 0.3, 0.7, mix(col, '#ffffff', 0.28), mix(col, '#0b1a2a', 0.25)), u); c.lineJoin = 'miter';
  c.strokeStyle = 'rgba(15,30,50,.35)'; c.lineWidth = u; c.beginPath(); c.moveTo(o.pil, o.by + 0.05); c.lineTo(o.pil, 1.3); c.stroke();
  rrect(c, o.pil + 0.4, o.by - 0.45, 0.8, 0.14, 0.05); fs(c, 'rgba(255,255,255,.7)', u, null);
  c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(-hw + 0.5, o.by - 0.1, hw * 2 - 1.2, 0.1);
  rrect(c, hw - 0.5, o.hy - 1.0, 0.5, 0.42, 0.12); fs(c, '#fff3c4', u, null);
  rrect(c, -hw, o.ty - 0.8, 0.3, 0.5, 0.08); fs(c, '#d9302a', u, null);
  rrect(c, -hw - 0.05, 0.75, o.L + 0.1, 0.4, 0.15); fs(c, '#2c3540', u, null);
  wheel(c, u, -hw + o.wx, o.r); wheel(c, u, hw - o.wx, o.r);
}
function mooseBody(c) {
  c.beginPath(); c.moveTo(-3.2, 4.8); c.quadraticCurveTo(-3.4, 5.5, -2.4, 5.7); c.quadraticCurveTo(-0.7, 5.95, 0.3, 6.5); c.quadraticCurveTo(1.0, 6.75, 1.7, 6.1);
  c.quadraticCurveTo(2.6, 5.6, 3.3, 5.1); c.quadraticCurveTo(3.9, 4.8, 4.2, 4.3); c.quadraticCurveTo(4.55, 3.8, 4.3, 3.4); c.quadraticCurveTo(4.0, 3.2, 3.6, 3.5);
  c.quadraticCurveTo(3.2, 3.7, 2.9, 3.7); c.quadraticCurveTo(2.9, 3.2, 2.7, 2.8); c.quadraticCurveTo(2.45, 3.3, 2.3, 3.9); c.quadraticCurveTo(1.8, 4.2, 1.6, 3.8);
  c.quadraticCurveTo(1.6, 3.2, 1.4, 3.0); c.lineTo(-2.4, 3.0); c.quadraticCurveTo(-3.1, 3.1, -3.2, 3.9); c.closePath();
}
Object.assign(DRAW, {
  car(c, u) { carSide(c, u, { L: 10.5, r: 1.0, wx: 2.2, ty: 2.8, by: 2.7, hy: 2.55, roof: 4.75, rb: 2.2, rr: 3.2, fr: 3.9, fb: 2.8, pil: 0.1, color: '#3d73a8' }); },
  suv(c, u) { carSide(c, u, { L: 11, r: 1.25, wx: 2.4, ty: 3.5, by: 3.4, hy: 3.1, roof: 5.6, rb: 0.5, rr: 0.7, fr: 3.0, fb: 2.7, pil: -0.3, color: '#2f7058' }); },
  bus(c, u) {
    c.save(); c.scale(20 / 24, 1); u *= 24 / 20;
    const hw = 12;
    rrect(c, -hw, 1.5, 21.4, 8.9, 0.8); fs(c, gy(c, 10.4, 1.5, '#ffd33a', '#e0a406'), u);
    poly(c, [8.4, 1.5, 8.4, 7.4, 9.6, 7.8, 11.2, 6.4, 12, 5.6, 12, 1.5]); fs(c, gy(c, 7.8, 1.5, '#ffd33a', '#e0a406'), u);
    for (let k = 0; k < 7; k++) { rrect(c, -10.8 + k * 2.55, 6.1, 2.1, 2.5, 0.25); fs(c, gy(c, 8.6, 6.1, '#d6edfb', '#7ea6c6'), u, 'rgba(15,30,50,.4)'); }
    rrect(c, 7.2, 3.1, 1.9, 5.5, 0.25); fs(c, gy(c, 8.6, 3.1, '#d6edfb', '#7ea6c6'), u, 'rgba(15,30,50,.4)');
    c.fillStyle = '#1b2026'; c.fillRect(-hw, 4.7, 21.4, 0.45); c.fillRect(-hw, 3.4, 20.8, 0.22);
    rrect(c, 8.4, 2.0, 3.8, 0.45, 0.15); fs(c, '#39434e', u, null);
    ell(c, 11.8, 4.4, 0.3, 0.45); fs(c, '#fff3c4', u, null);
    rrect(c, -hw - 0.1, 3.0, 0.3, 0.7, 0.1); fs(c, '#d9302a', u, null);
    for (const sx of [-1, 1]) { ell(c, sx > 0 ? 7.0 : -9.6, 10.15, 0.4, 0.24); fs(c, sx > 0 ? '#e8352c' : '#f58a2a', u, null); }
    const R = 0.75; c.beginPath(); for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; c[k ? 'lineTo' : 'moveTo'](5.6 + Math.cos(a) * R, 5.2 + Math.sin(a) * R); } c.closePath(); fs(c, '#d9302a', u);
    wheel(c, u, -7.4, 1.4); wheel(c, u, 8.8 - 0.4, 1.4);
    c.restore();
  },
  moose(c, u) {
    for (const [x, f] of [[-2.2, 0.8], [1.45, 0.8], [-1.6, 1], [0.95, 1]]) { poly(c, [x - 0.3, 3.3, x + 0.3, 3.3, x + 0.17, 0.35, x - 0.17, 0.35]); fs(c, gy(c, 3.3, 0.3, f < 1 ? '#4a3a2e' : '#5e4838', f < 1 ? '#8a7a68' : '#b49f86'), u, null); rrect(c, x - 0.2, 0, 0.4, 0.4, 0.1); fs(c, '#1f1812', u, null); }
    mooseBody(c); fs(c, gy(c, 6.6, 2.9, '#7a5640', '#3c2b21'), u);
    c.fillStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.ellipse(-0.6, 5.0, 2.0, 0.6, -0.1, 0, 6.2832); c.fill();
    ell(c, 3.2, 4.55, 0.07, 0.07); c.fillStyle = '#0f0b08'; c.fill();
    c.save(); c.translate(2.5, 5.2); c.rotate(0.6); ell(c, 0, 0, 0.5, 0.18); fs(c, '#5a4030', u, null); c.restore();
    poly(c, [2.8, 5.3, 2.35, 6.1, 1.5, 6.4, 1.95, 6.8, 2.4, 6.6, 2.55, 7.0, 3.0, 6.6, 3.4, 6.85, 3.55, 6.2, 3.15, 5.4]); fs(c, gx(c, 1.5, 3.6, '#dccaa6', 0.1), u);
  },
  giraffe(c, u) {
    const co = '#e3b35e', sp = '#a0612c';
    for (const [x, d] of [[-2.1, 1], [1.5, 1], [-1.4, 0.9], [2.2, 0.9]]) { poly(c, [x - 0.28, 6.5, x + 0.28, 6.5, x + 0.17, 0.5, x - 0.17, 0.5]); fs(c, gx(c, x - 0.3, x + 0.3, d < 1 ? '#c99c4e' : co), u, null); rrect(c, x - 0.22, 0, 0.44, 0.5, 0.1); fs(c, '#3b2a20', u, null); }
    const shape = () => {
      c.beginPath(); c.moveTo(-3.1, 8.3); c.quadraticCurveTo(-3.3, 6.3, -1.8, 6.3); c.lineTo(2.3, 6.3); c.quadraticCurveTo(3.1, 6.4, 3.1, 8.2); c.quadraticCurveTo(2.9, 9.9, 1.6, 9.9); c.lineTo(-1.0, 9.9); c.quadraticCurveTo(-2.9, 10.1, -3.1, 8.3);
      c.moveTo(1.2, 9.3); c.lineTo(2.55, 15.9); c.lineTo(3.55, 15.7); c.lineTo(3.1, 9.2); c.closePath();
    };
    shape(); fs(c, gx(c, -3.2, 3.6, co, 0.2), u);
    c.save(); shape(); c.clip(); c.fillStyle = sp;
    for (let r = 0; r < 13; r++) for (let k = 0; k < 8; k++) { const x = -3.4 + k * 1.15 + (r % 2) * 0.58, y = 6.7 + r * 0.82, a = 0.34 + ((r * 7 + k * 3) % 4) * 0.03; rrect(c, x - a, y - a * 0.9, a * 2, a * 1.8, a * 0.5); c.fill(); }
    c.restore();
    poly(c, [2.5, 15.6, 2.7, 16.9, 3.7, 17.25, 4.9, 16.5, 4.75, 15.95, 3.7, 15.55]); fs(c, gx(c, 2.5, 4.9, '#e9c783', 0.2), u);
    ell(c, 4.9, 16.2, 0.17, 0.12); fs(c, '#5a4030', u, null);
    c.strokeStyle = '#6e5a46'; c.lineWidth = Math.max(u * 1.5, 0.13); for (const x of [3.0, 3.6]) { c.beginPath(); c.moveTo(x, 17.2); c.lineTo(x, 17.8); c.stroke(); ell(c, x, 17.9, 0.15, 0.15); c.fillStyle = '#3b2a20'; c.fill(); }
    ell(c, 4.25, 16.8, 0.07, 0.07); c.fillStyle = '#111'; c.fill();
    c.strokeStyle = '#6e5a46'; c.lineWidth = Math.max(u * 1.6, 0.12); c.beginPath(); c.moveTo(-3.1, 8.3); c.quadraticCurveTo(-3.8, 7.2, -3.6, 5.6); c.stroke(); ell(c, -3.6, 5.5, 0.14, 0.28); c.fillStyle = '#3b2a20'; c.fill();
  },
});

/* ---------- scene engine ---------- */
const OFFS = {};
const fmtNum = v => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1));
const fmtFt = v => (v >= 20 ? String(Math.round(v)) : String(Math.round(v * 100) / 100));
function wrapText(c, text, maxW) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
function equiv(dft) {
  if (dft < 0.05) return 'No snow yet';
  if (dft >= 40) { const n = Math.min(10, Math.floor(dft / 10)); return `Deep enough to bury a ${n}-story apartment building`; }
  let best = null; for (const o of OBJECTS) if (!o.stories && (o.top || o.h) <= dft) best = o;
  return best ? `Deep enough to bury ${best.bury}` : 'Not yet as tall as a fire hydrant';
}

export function deepSim(canvas, ui) {
  const S = { d: 127.8, dc: 127.8, kind: 'year', approx: false, Vc: 0, reported: '', st: {}, drag: null, padH: 0 };
  const rnd = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
  const dots = Array.from({ length: 300 }, () => [rnd(), rnd(), rnd()]);
  const flakes = Array.from({ length: 60 }, () => ({ x: rnd(), y: rnd(), v: 14 + rnd() * 22, r: 1 + rnd() * 1.6, p: rnd() * 6 }));
  const btns = [];
  const kindText = k => (k === 'ground' ? 'Measured on the ground' : 'If it never settled or melted');

  function report() {
    const ft = S.d / 12, e = equiv(ft);
    ui.value.textContent = `${S.approx ? 'about ' : ''}${fmtNum(S.d)} in · ${ft.toFixed(1)} ft`;
    const base = `${S.approx ? 'About ' : ''}${fmtNum(S.d)} inches is ${ft.toFixed(1)} feet. ${e}.`;
    ui.status.textContent = S.kind === 'ground' ? `${base} This is snow depth measured on the ground.` : `${base} This counts fresh snowfall as if none of it settled or melted.`;
  }
  function set(inches, kind, approx, instant) {
    S.d = clamp(inches, 0, 1200); S.kind = kind; S.approx = !!approx;
    ui.range.value = String(Math.round(S.d));
    ui.value.textContent = `${S.approx ? 'about ' : ''}${fmtNum(S.d)} in · ${(S.d / 12).toFixed(1)} ft`;
    if (instant || reduce()) S.dc = S.d;
    S.reported = '';
    btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(S.d) && kind !== 'year-manual')));
  }
  PRESETS.forEach(([label, v, kind, ap]) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.v = String(v); b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => set(v, kind, !!ap)); ui.presets.appendChild(b); btns.push(b);
  });
  ui.range.addEventListener('input', () => set(+ui.range.value, 'total', false));
  set(127.8, 'year', false, true);

  // pointer drag on the canvas: the snow surface follows the pointer (mouse and pen; touch scrolls the page)
  canvas.style.cursor = 'ns-resize'; canvas.style.touchAction = 'pan-y';
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') return;
    const r = canvas.getBoundingClientRect(); S.drag = { y: e.clientY - r.top, d: S.d, s: S.sPx || 1 };
    canvas.setPointerCapture(e.pointerId); e.preventDefault();
  });
  canvas.addEventListener('pointermove', e => {
    if (!S.drag) return; const r = canvas.getBoundingClientRect(), y = e.clientY - r.top;
    set(Math.round(S.drag.d + (S.drag.y - y) / S.drag.s * 12), 'total', false, true);
  });
  const up = () => { S.drag = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  stage(canvas, (c, w, h, t, dt) => {
    const dark = (() => { const m = css('--card').match(/[\d.]+/g) || [255]; const v = css('--card').startsWith('#') ? hex(css('--card')) : m.slice(0, 3).map(Number); return (v[0] + v[1] + v[2]) / 3 < 110; })();
    const narrow = w < 560, RW = 54, gh = 78, groundY = h - gh, ax0 = RW + 14, ax1 = w - 14, availW = ax1 - ax0;
    const body = css('--body'), head = css('--head'), ink = css('--ink'), muted = css('--muted');
    const dtgt = S.d / 12, topPad = S.padH || (narrow ? 150 : 118);
    // frame height: max(12 ft, depth x 1.6)
    const Vt = Math.max(12, dtgt * 1.6);
    if (!S.Vc) S.Vc = Vt;
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 4.2);
      S.dc += (S.d - S.dc) * k; if (Math.abs(S.d - S.dc) < 0.03) S.dc = S.d;
      S.Vc = Math.exp(Math.log(S.Vc) + (Math.log(Vt) - Math.log(S.Vc)) * k);
    } else { S.dc = S.d; S.Vc = Vt; }
    const V = S.Vc, s = (groundY - topPad) / V; S.sPx = s;
    const dft = S.dc / 12, dpx = dft * s;
    const settled = S.dc === S.d && Math.abs(Math.log(V / Vt)) < 0.01;
    if (settled && S.reported !== S.d + S.kind) { S.reported = S.d + S.kind; report(); }

    /* sky and hills */
    const sk = dark ? ['#1b3048', '#4b7096'] : ['#86b2d9', '#dcebf7'];
    c.fillStyle = gy(c, 0, groundY, sk[0], sk[1]); c.fillRect(0, 0, w, h);
    for (let L = 0; L < 2; L++) {
      c.fillStyle = mix(dark ? '#4b7096' : '#dcebf7', dark ? '#9fc0de' : '#ffffff', 0.35 + L * 0.25); c.beginPath(); c.moveTo(0, groundY);
      for (let x = 0; x <= w + 8; x += 8) c.lineTo(x, groundY - 22 - L * 8 - (Math.sin(x * 0.011 + L * 2) * 0.5 + 0.5) * (26 - L * 8) - Math.sin(x * 0.037 + L) * 4);
      c.lineTo(w, groundY); c.fill();
    }
    c.fillStyle = gy(c, groundY, h, '#46566a', '#2a3544'); c.fillRect(0, groundY, w, gh);

    /* choose and place objects: every object under the frame top that fits, nearest the depth first */
    const cand = OBJECTS.filter(o => (o.top || o.h) <= V * 0.97)
      .sort((p, q) => Math.abs(Math.log(p.h / Math.max(dtgt, 2))) - Math.abs(Math.log(q.h / Math.max(dtgt, 2))));
    let sel = [];
    for (const o of cand) {
      const tr = [...sel, o], sw = tr.reduce((a, x) => a + x.w * s, 0), g = tr.length > 1 ? (availW - 16 - sw) / (tr.length - 1) : 1;
      if (tr.length === 1 ? sw <= availW : g >= 6) sel = tr;
    }
    sel.sort((p, q) => p.h - q.h);
    const sumW = sel.reduce((a, o) => a + o.w * s, 0), n = sel.length;
    let gap = n > 1 ? (availW - 16 - sumW) / (n - 1) : 0; gap = Math.min(gap, 40);
    const total = sumW + gap * Math.max(0, n - 1), lay = []; let cx = ax0 + (availW - total) / 2;
    for (const o of sel) { lay.push({ o, x: cx + o.w * s / 2 }); cx += o.w * s + gap; }
    for (const o of OBJECTS) {
      const st = S.st[o.id] || (S.st[o.id] = { x: null, a: 0 }), L = lay.find(l => l.o === o);
      if (L) { if (st.x === null || st.a < 0.02 || dt === 0) st.x = L.x; else st.x += (L.x - st.x) * (1 - Math.exp(-dt * 7)); }
      const ta = L ? 1 : 0; st.a = dt > 0 ? st.a + (ta - st.a) * (1 - Math.exp(-dt * 8)) : ta;
    }
    const vis = OBJECTS.filter(o => S.st[o.id].a > 0.02 && S.st[o.id].x !== null);
    const drawAll = () => {
      for (let i = vis.length - 1; i >= 0; i--) {   // tall ones behind, small ones in front
        const o = vis[i], st = S.st[o.id];
        c.save(); c.globalAlpha = st.a; c.translate(st.x, groundY); c.scale(s, -s); DRAW[o.id](c, 1 / s); c.restore();
      }
    };

    /* snow: icy base behind the objects, translucent body in front, caps where the surface meets each object */
    const amp = clamp(dpx * 0.02, 1, 5) * clamp(dpx / 14, 0, 1);
    const surf = x => groundY - dpx + (dpx > 0.5 ? amp * (Math.sin(x * 0.011 + 1.3) * 0.6 + Math.sin(x * 0.031 + 0.4) * 0.3 + Math.sin(x * 0.07) * 0.1) : 0);
    const path = () => { c.beginPath(); c.moveTo(0, groundY); for (let x = 0; x <= w + 6; x += 6) { const xx = Math.min(x, w); c.lineTo(xx, surf(xx)); } c.lineTo(w, groundY); c.closePath(); };
    const top = groundY - dpx - amp, hasSnow = dpx > 0.4;
    if (hasSnow) {
      const g = c.createLinearGradient(0, top, 0, groundY);
      g.addColorStop(0, dark ? '#e9f3fd' : '#f6fbff'); g.addColorStop(0.3, '#d9eaf9'); g.addColorStop(1, '#8db3da');
      path(); c.fillStyle = g; c.fill();
    }
    drawAll();
    if (hasSnow) {
      const g2 = c.createLinearGradient(0, top, 0, groundY);
      g2.addColorStop(0, 'rgba(246,251,255,.55)'); g2.addColorStop(0.35, 'rgba(196,221,244,.62)'); g2.addColorStop(1, 'rgba(94,140,196,.7)');
      c.save(); path(); c.clip(); c.fillStyle = g2; c.fillRect(0, top - 2, w, dpx + amp + 4);
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.2;
      const ns = clamp(Math.round(dpx / 42), 1, 14);
      for (let i = 1; i < ns; i++) { const yy = groundY - dpx * i / ns; c.beginPath(); for (let x = 0; x <= w; x += 12) { const y = yy + Math.sin(x * 0.02 + i * 2.1) * 2.4; x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
      for (const [a, b, r] of dots) { const x = a * w, y = groundY - b * dpx; if (y < surf(x) + 5) continue; c.fillStyle = r > 0.45 ? 'rgba(255,255,255,.7)' : 'rgba(70,110,170,.22)'; c.fillRect(x, y, 1.6, 1.6); }
      const lip = c.createLinearGradient(0, top, 0, top + 24); lip.addColorStop(0, 'rgba(255,255,255,.0)'); lip.addColorStop(0.15, 'rgba(255,255,255,.55)'); lip.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = lip; c.fillRect(0, top, w, 24);
      c.restore();
      c.beginPath(); for (let x = 0; x <= w + 6; x += 6) { const xx = Math.min(x, w); x ? c.lineTo(xx, surf(xx)) : c.moveTo(xx, surf(xx)); }
      c.strokeStyle = 'rgba(90,135,190,.5)'; c.lineWidth = 3; c.stroke(); c.strokeStyle = '#ffffff'; c.lineWidth = 1.8; c.stroke();
      // drifts against objects the surface crosses
      for (const o of vis) {
        const st = S.st[o.id], tp = o.top || o.h; if (!(tp > dft + 0.05)) continue;
        const sy = surf(st.x), hw = Math.min(o.w * s * 0.5, 70) * 0.8 + 6, bh = clamp(s * 0.45, 3, 9) * (o.w > 10 ? 0.6 : 1);
        c.globalAlpha = st.a;
        c.beginPath(); c.moveTo(st.x - hw * 1.2, sy + 1); c.quadraticCurveTo(st.x - hw * 0.5, sy - bh * 1.2, st.x, sy - bh); c.quadraticCurveTo(st.x + hw * 0.5, sy - bh * 1.2, st.x + hw * 1.2, sy + 1); c.closePath();
        const dg = c.createLinearGradient(0, sy - bh, 0, sy + 1); dg.addColorStop(0, '#ffffff'); dg.addColorStop(1, '#d4e6f7'); c.fillStyle = dg; c.fill();
        c.strokeStyle = 'rgba(90,135,190,.45)'; c.lineWidth = 1; c.stroke(); c.globalAlpha = 1;
      }
    }
    c.fillStyle = '#eaf3fb'; c.fillRect(0, groundY, w, 2);
    c.fillStyle = 'rgba(255,255,255,.85)';
    for (const f of flakes) {
      if (dt > 0) { f.y += f.v * dt / h; if (f.y > 1) f.y -= 1; }
      const x = f.x * w + Math.sin(t * 0.8 + f.p) * 8, y = f.y * groundY;
      if (y < surf(clamp(x, 0, w)) - 2) { c.beginPath(); c.arc(x, y, f.r, 0, 6.2832); c.fill(); }
    }
    /* ruler */
    c.fillStyle = dark ? 'rgba(12,24,40,.78)' : 'rgba(255,255,255,.72)'; c.fillRect(0, 0, RW, groundY);
    c.fillStyle = dark ? 'rgba(180,205,230,.5)' : 'rgba(40,70,100,.35)'; c.fillRect(RW - 0.5, 0, 1, groundY);
    const rt = dark ? '#dbe8f4' : '#1d2b3a';
    const step = [1, 2, 5, 10, 20, 25, 50, 100].find(v => v * s >= 38) || 100, sub = step >= 5 ? 5 : step === 2 ? 2 : 1;
    c.strokeStyle = rt; c.fillStyle = rt; c.font = `600 12px ${body}`; c.textAlign = 'left'; c.textBaseline = 'bottom';
    c.globalAlpha = 0.9;
    for (let v = 0; v * s <= groundY - 6; v += step / sub) {
      const y = groundY - v * s, major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      c.lineWidth = major ? 1.4 : 1; c.beginPath(); c.moveTo(RW - (major ? 12 : 6), y); c.lineTo(RW, y); c.stroke();
      if (major && v > 0 && y > 14) c.fillText(`${Math.round(v)} ft`, 6, y - 2);
    }
    c.globalAlpha = 1; c.textBaseline = 'alphabetic';
    // depth tag riding the surface; doubles as the drag handle
    if (dpx > 0.4 || true) {
      const y = clamp(groundY - dpx, topPad + 12, groundY - 12);
      const label = `${(S.dc / 12).toFixed(1)} ft`; c.font = `700 12px ${body}`; const lw = c.measureText(label).width + 34;
      c.fillStyle = '#2f6fb0'; c.beginPath(); c.moveTo(RW + 1, y); c.lineTo(RW + 8, y - 11); c.lineTo(RW + 8 + lw, y - 11); c.lineTo(RW + 8 + lw, y + 11); c.lineTo(RW + 8, y + 11); c.closePath(); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 1.8; c.lineCap = 'round'; const hx = RW + 19;
      c.beginPath(); c.moveTo(hx - 4, y - 2); c.lineTo(hx, y - 6); c.lineTo(hx + 4, y - 2); c.moveTo(hx - 4, y + 2); c.lineTo(hx, y + 6); c.lineTo(hx + 4, y + 2); c.stroke(); c.lineCap = 'butt';
      c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(label, RW + 30, y + 0.5); c.textBaseline = 'alphabetic';
    }

    /* labels under the objects (two staggered rows) */
    const rows = [-1e9, -1e9]; const lab = [...vis].sort((a, b) => S.st[a.id].x - S.st[b.id].x);
    for (const o of lab) {
      const st = S.st[o.id]; if (st.a < 0.5 || o.h * s < 15) continue;
      const x = st.x, l2 = o.id.startsWith('house') ? `about ${fmtFt(o.h)} ft` : `${fmtFt(o.h)} ft`;
      let done = false;
      for (const nm of [narrow ? o.short : o.name, o.short]) {
        c.font = `700 12px ${body}`; const tw = Math.max(c.measureText(nm).width, 40);
        for (let r = 0; r < 2 && !done; r++) {
          if (x - tw / 2 > rows[r] + 8 && x - tw / 2 > 2 && x + tw / 2 < w - 2) {
            const y = groundY + 17 + r * 31;
            if (r) { c.strokeStyle = 'rgba(200,220,240,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, groundY + 2); c.lineTo(x, y - 12); c.stroke(); }
            c.textAlign = 'center'; c.fillStyle = '#f3f7fb'; c.font = `700 12px ${body}`; c.fillText(nm, x, y);
            c.fillStyle = '#b4c6d8'; c.font = `600 12px ${body}`; c.fillText(l2, x, y + 14); c.textAlign = 'left';
            rows[r] = x + tw / 2; done = true;
          }
        }
        if (done) break;
      }
    }

    /* readout panels */
    const shown = settled ? S.d : S.dc, sd = settled ? fmtNum(S.d) : String(Math.round(S.dc));
    const eq = equiv(S.dc / 12), cft = S.dc / 12;
    const buried = OBJECTS.filter(o => (o.top || o.h) <= cft).map(o => o.short), above = OBJECTS.filter(o => (o.top || o.h) > cft).map(o => o.short);
    const flow = (lead, text, x, y, maxW, lh, cap, draw) => {
      c.font = `700 12.5px ${body}`; let cx = x + c.measureText(lead + ' ').width, line = 0; const words = text.split(' ');
      if (draw) { c.fillStyle = ink; c.fillText(lead, x, y); }
      c.font = `500 12.5px ${body}`; const out = [];
      for (const wd of words) {
        const ww = c.measureText(wd + ' ').width;
        if (cx + ww - c.measureText(' ').width > x + maxW && cx > x + 4) { if (cap && line + 1 >= cap) { if (draw) { c.fillStyle = muted; c.fillText('…', cx - 2, y + line * lh); } return cap * lh; } line++; cx = x; }
        if (draw) { c.fillStyle = muted; c.fillText(wd, cx, y + line * lh); } cx += ww;
      }
      return (line + 1) * lh;
    };
    const pillBg = (x, y, pw, ph) => { c.globalAlpha = 0.93; c.fillStyle = css('--card'); rrect(c, x, y, pw, ph, 14); c.fill(); c.globalAlpha = 0.6; c.strokeStyle = css('--line'); c.lineWidth = 1; c.stroke(); c.globalAlpha = 1; };
    const cap = narrow ? 1 : 0, bText = buried.length ? (narrow ? [...buried].reverse() : buried).join(', ') : 'nothing yet', aText = above.length ? above.join(', ') : 'nothing';
    const lp = 12, lx = ax0, ly = 10, lw = narrow ? availW : Math.min(440, availW * 0.52), inner = lw - lp * 2;
    c.textAlign = 'left'; c.font = `700 ${narrow ? 28 : 36}px ${head}`;
    const big = `${S.approx && settled ? 'about ' : ''}${sd} in`, bw = c.measureText(big).width;
    c.font = `600 ${narrow ? 15 : 18}px ${body}`; const ftT = `· ${(shown / 12).toFixed(1)} ft`;
    c.font = `700 ${narrow ? 14 : 16}px ${body}`; const eqLines = wrapText(c, eq, inner);
    let ph = lp + (narrow ? 32 : 40) + 18 + eqLines.length * 21 + 6;
    c.font = `500 12.5px ${body}`;
    const callH = (x, wd, d) => flow('Buried:', bText, x, 0, wd, 16, cap, false) + 6 + flow('Still above the snow:', aText, x, 0, wd, 16, cap, false);
    if (narrow) ph += callH(0, inner) + 4 + 6;
    let padBottom = ly + ph;
    pillBg(lx, ly, lw, ph);
    let y = ly + lp + (narrow ? 26 : 33);
    c.textAlign = 'left'; c.fillStyle = ink; c.font = `700 ${narrow ? 28 : 36}px ${head}`; c.fillText(big, lx + lp, y);
    c.fillStyle = muted; c.font = `600 ${narrow ? 15 : 18}px ${body}`; c.fillText(ftT, lx + lp + bw + 8, y);
    y += 20; c.font = `600 12.5px ${body}`; c.fillStyle = S.kind === 'ground' ? '#2f6fb0' : muted; c.fillText(kindText(S.kind), lx + lp, y);
    y += 22; c.fillStyle = ink; c.font = `700 ${narrow ? 14 : 16}px ${body}`; for (const ln of eqLines) { c.fillText(ln, lx + lp, y); y += 21; }
    if (narrow) { y -= 6; c.strokeStyle = css('--line'); c.lineWidth = 1; c.beginPath(); c.moveTo(lx + lp, y); c.lineTo(lx + lw - lp, y); c.stroke(); y += 16; c.font = `500 12.5px ${body}`; y += flow('Buried:', bText, lx + lp, y, inner, 16, cap, true) + 6; flow('Still above the snow:', aText, lx + lp, y, inner, 16, cap, true); }
    else {
      const rw = Math.min(330, availW * 0.36), rx = ax1 - rw, ip = rw - 24;
      c.font = `500 12.5px ${body}`; const hh = callH(0, ip) + 24;
      if (rx > lx + lw + 12) { padBottom = Math.max(padBottom, 10 + hh); pillBg(rx, 10, rw, hh); const yy = 10 + 12 + 14; const used = flow('Buried:', bText, rx + 12, yy, ip, 16, 0, true); flow('Still above the snow:', aText, rx + 12, yy + used + 6, ip, 16, 0, true); }
    }
    S.padH = Math.ceil((padBottom + 14) / 4) * 4;
  });
}
