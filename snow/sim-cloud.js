// Simulator: a magnified view inside a winter cloud, in four steps:
// seed (dust freezes a droplet), steal (vapor moves to the ice), grow (six-fold dendrite), fall.
// Everything is analytic in time (no integration), so reduced motion gets a complete still frame.
import { stage, css, clamp, lerp } from './common.js';

const TAU = Math.PI * 2, PI3 = Math.PI / 3;
const sat = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = v => { v = sat(v); return v * v * (3 - 2 * v); };
const ease = v => { v = sat(v); return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2; };
const fract = v => v - Math.floor(v);
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const mk = (w, h) => { const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w)); cv.height = Math.max(1, Math.round(h)); return cv; };

const STATIC_T = [4.5, 6.5, 9, 7];          // scene time used when motion is reduced
const TC = 2.4;                              // moment the dust touches the droplet (step 1)
const ZT = 2.8;                              // duration of the zoom-out (step 4)

/* ---------- sprites ---------- */
function makeDrop(soft) {
  const S = 128, cv = mk(S, S), c = cv.getContext('2d'), r = S / 2, R = r * 0.9;
  let g = c.createRadialGradient(r - R * 0.25, r - R * 0.3, R * 0.05, r, r, R);
  g.addColorStop(0, 'rgba(215,238,255,.55)'); g.addColorStop(0.55, 'rgba(110,175,235,.28)');
  g.addColorStop(0.86, 'rgba(120,185,240,.42)'); g.addColorStop(1, 'rgba(190,228,255,.8)');
  c.fillStyle = g; c.beginPath(); c.arc(r, r, R, 0, TAU); c.fill();
  c.save(); c.beginPath(); c.arc(r, r, R, 0, TAU); c.clip();
  g = c.createRadialGradient(r + R * 0.28, r + R * 0.42, 0, r + R * 0.28, r + R * 0.42, R * 0.6);
  g.addColorStop(0, 'rgba(190,232,255,.5)'); g.addColorStop(1, 'rgba(190,232,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, S, S); c.restore();
  c.lineWidth = S * 0.014; c.strokeStyle = 'rgba(210,238,255,.8)'; c.beginPath(); c.arc(r, r, R - c.lineWidth / 2, 0, TAU); c.stroke();
  c.save(); c.translate(r - R * 0.4, r - R * 0.44); c.rotate(-0.75);
  g = c.createRadialGradient(0, 0, 0, 0, 0, R * 0.3); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.scale(1, 0.5); c.beginPath(); c.arc(0, 0, R * 0.3, 0, TAU); c.fill(); c.restore();
  c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = S * 0.02; c.lineCap = 'round';
  c.beginPath(); c.arc(r, r, R * 0.78, 0.25, 0.85); c.stroke();
  if (!soft) return cv;
  const o = mk(S, S), oc = o.getContext('2d');
  if ('filter' in oc) oc.filter = 'blur(3px)';
  oc.drawImage(cv, 0, 0);
  return o;
}

/* ---------- ice drawing ---------- */
function hexPath(c, r) {
  c.beginPath();
  for (let k = 0; k < 6; k++) { const a = k * PI3, x = Math.cos(a) * r, y = Math.sin(a) * r; k ? c.lineTo(x, y) : c.moveTo(x, y); }
  c.closePath();
}

function plate(c, x, y, r, rot, a, bud, glow) {
  if (a <= 0.001 || r < 0.5) return;
  c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha *= a;
  if (glow > 0) {
    const g = c.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 3.2);
    g.addColorStop(0, `rgba(150,225,255,${0.4 * glow})`); g.addColorStop(1, 'rgba(150,225,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 3.2, 0, TAU); c.fill();
  }
  if (bud > 0) {
    c.lineCap = 'round';
    for (let p = 0; p < 2; p++) {
      c.strokeStyle = p ? 'rgba(240,250,255,.96)' : 'rgba(120,205,255,.3)'; c.lineWidth = Math.max(1.4, r * (p ? 0.12 : 0.3));
      c.beginPath();
      for (let k = 0; k < 6; k++) { const a2 = k * PI3; c.moveTo(Math.cos(a2) * r * 0.9, Math.sin(a2) * r * 0.9); c.lineTo(Math.cos(a2) * r * (1 + bud), Math.sin(a2) * r * (1 + bud)); }
      c.stroke();
    }
  }
  hexPath(c, r);
  const g = c.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, 'rgba(252,255,255,.97)'); g.addColorStop(0.55, 'rgba(205,236,252,.94)'); g.addColorStop(1, 'rgba(135,198,238,.92)');
  c.fillStyle = g; c.fill();
  c.lineJoin = 'round'; c.lineWidth = Math.max(1.2, r * 0.07); c.strokeStyle = 'rgba(110,212,255,.95)'; c.stroke();
  c.lineWidth = Math.max(0.8, r * 0.03); c.strokeStyle = 'rgba(80,150,210,.45)';
  hexPath(c, r * 0.66); c.stroke(); hexPath(c, r * 0.34); c.stroke();
  c.beginPath();
  for (let k = 0; k < 6; k++) { const a2 = k * PI3; c.moveTo(Math.cos(a2) * r * 0.34, Math.sin(a2) * r * 0.34); c.lineTo(Math.cos(a2) * r * 0.97, Math.sin(a2) * r * 0.97); }
  c.stroke();
  c.fillStyle = 'rgba(255,255,255,.36)'; c.beginPath();
  c.moveTo(-r, 0); c.lineTo(-r / 2, -r * 0.866); c.lineTo(r / 2, -r * 0.866); c.lineTo(0, 0); c.closePath(); c.fill();
  c.restore();
}

const DK = [1, 0.78, 0.95, 0.7, 1.05, 0.82, 0.92, 0.74];
function dust(c, x, y, r, rot, a) {
  if (a <= 0.01) return;
  c.save(); c.translate(x, y); c.globalAlpha *= a;
  let g = c.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 3);
  g.addColorStop(0, 'rgba(255,190,90,.4)'); g.addColorStop(1, 'rgba(255,190,90,0)');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 3, 0, TAU); c.fill();
  c.rotate(rot); c.beginPath();
  for (let k = 0; k < 8; k++) { const an = (k / 8) * TAU, rr = r * DK[k]; k ? c.lineTo(Math.cos(an) * rr, Math.sin(an) * rr) : c.moveTo(Math.cos(an) * rr, Math.sin(an) * rr); }
  c.closePath();
  g = c.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#f7c677'); g.addColorStop(1, '#a9682b');
  c.fillStyle = g; c.fill(); c.lineWidth = 1; c.strokeStyle = 'rgba(255,228,175,.7)'; c.stroke();
  c.fillStyle = 'rgba(255,245,215,.6)'; c.beginPath(); c.arc(-r * 0.3, -r * 0.3, r * 0.2, 0, TAU); c.fill();
  c.restore();
}

// Stellar dendrite: six identical arms with mirrored side branches and sub-branches.
const TYPES = [
  { nb: 7, f0: 0.3, df: 0.095, bl: 1.0, sub: 0.3, Rp: 0.28 },
  { nb: 3, f0: 0.45, df: 0.17, bl: 1.25, sub: 0, Rp: 0.34 },
  { nb: 2, f0: 0.6, df: 0.2, bl: 0.8, sub: 0, Rp: 0.55 },
];
const armLen = (R, Rp, g) => Rp * 0.9 + (R - Rp * 0.9) * ease((g - 0.08) / 0.92);
const C60 = Math.cos(PI3), S60 = Math.sin(PI3);

function armPass(c, R, g, o, Rp, wm, col) {
  const La = armLen(R, Rp, g);
  c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round';
  const wM = Math.max(0.8, R * 0.03 * wm), wB = Math.max(0.7, R * 0.019 * wm), wS = Math.max(0.6, R * 0.011 * wm);
  for (let k = 0; k < 6; k++) {
    c.save(); c.rotate(k * PI3);
    c.lineWidth = wM; c.beginPath(); c.moveTo(Rp * 0.8, 0); c.lineTo(La, 0); c.stroke();
    c.lineWidth = wB; c.beginPath();
    for (let i = 0; i < o.nb; i++) {
      const f = o.f0 + i * o.df, px = f * R;
      if (La <= px) break;
      const b = sat((La - px) / (0.22 * R)), Lb = R * o.bl * 0.96 * f * Math.pow(1 - f, 1.2) * b;
      for (let sg = -1; sg <= 1; sg += 2) { c.moveTo(px, 0); c.lineTo(px + C60 * Lb, sg * S60 * Lb); }
    }
    c.stroke();
    if (o.sub > 0) {
      c.lineWidth = wS; c.beginPath();
      for (let i = 0; i < o.nb; i++) {
        const f = o.f0 + i * o.df, px = f * R;
        if (La <= px) break;
        const b = sat((La - px) / (0.22 * R)), Lb = R * o.bl * 0.96 * f * Math.pow(1 - f, 1.2) * b, sl = Lb * o.sub * sat((b - 0.4) / 0.6);
        if (sl < 1) continue;
        for (let sg = -1; sg <= 1; sg += 2) { const sx = px + C60 * Lb * 0.55, sy = sg * S60 * Lb * 0.55; c.moveTo(sx, sy); c.lineTo(sx + sl, sy); }
      }
      c.stroke();
    }
    c.restore();
  }
}
function drawFlake(c, R, g, o, RpPx) {
  const Rp = RpPx == null ? o.Rp * R : RpPx;
  armPass(c, R, g, o, Rp, 3.4, 'rgba(110,195,250,.14)');
  armPass(c, R, g, o, Rp, 1.7, 'rgba(150,215,255,.4)');
  armPass(c, R, g, o, Rp, 1, 'rgba(246,252,255,.97)');
  plate(c, 0, 0, Rp, 0, 1, 0, 0);
}

/* ---------- labels ---------- */
const layCache = new Map();
function lay(c, font, txt, maxW) {
  const key = txt + '|' + Math.round(maxW) + font;
  let L = layCache.get(key); if (L) return L;
  c.font = font; const words = txt.split(' '), lines = []; let cur = '', wd = 0;
  for (const wd0 of words) {
    const t = cur ? cur + ' ' + wd0 : wd0;
    if (cur && c.measureText(t).width > maxW) { lines.push(cur); cur = wd0; } else cur = t;
  }
  lines.push(cur);
  for (const l of lines) wd = Math.max(wd, c.measureText(l).width);
  L = { lines, w: wd }; layCache.set(key, L); return L;
}
function pill(c, E, txt, x, y, o = {}) {
  const lh = 16, padX = 11, padY = 7, ex = (o.dot ? 14 : 0) + (o.arrow ? 15 : 0);
  const font = `700 13px ${E.font}`;
  const L = lay(c, font, txt, Math.min(o.maxW || 250, E.w - 24) - 2 * padX - ex);
  const wd = L.w + 2 * padX + ex, ht = L.lines.length * lh + 2 * padY;
  let x0 = o.anchor === 'r' ? x - wd : o.anchor === 'c' ? x - wd / 2 : x;
  x0 = clamp(x0, 6, E.w - wd - 6); const y0 = clamp(y - ht / 2, 6, E.h - ht - 6);
  c.save();
  c.fillStyle = 'rgba(7,22,40,.86)'; c.strokeStyle = 'rgba(143,205,240,.5)'; c.lineWidth = 1;
  c.beginPath(); const rr = Math.min(12, ht / 2);
  c.moveTo(x0 + rr, y0); c.arcTo(x0 + wd, y0, x0 + wd, y0 + ht, rr); c.arcTo(x0 + wd, y0 + ht, x0, y0 + ht, rr);
  c.arcTo(x0, y0 + ht, x0, y0, rr); c.arcTo(x0, y0, x0 + wd, y0, rr); c.closePath(); c.fill(); c.stroke();
  if (o.dot) { c.fillStyle = o.dot; c.beginPath(); c.arc(x0 + padX + 4, y0 + ht / 2, 4.5, 0, TAU); c.fill(); }
  if (o.arrow) {
    const ax = x0 + padX + 5, ay = y0 + ht / 2; c.strokeStyle = '#bfe6ff'; c.lineWidth = 2; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(ax, ay - 6); c.lineTo(ax, ay + 6); c.moveTo(ax - 4.5, ay + 1.5); c.lineTo(ax, ay + 6); c.lineTo(ax + 4.5, ay + 1.5); c.stroke();
  }
  c.font = font; c.fillStyle = '#eaf6ff'; c.textBaseline = 'middle'; c.textAlign = 'left';
  for (let i = 0; i < L.lines.length; i++) c.fillText(L.lines[i], x0 + padX + ex, y0 + padY + lh * (i + 0.5));
  c.restore();
  return { x: x0, y: y0, w: wd, h: ht };
}
function lead(c, r, tx, ty, col) {
  let px, py;
  if (ty < r.y || ty > r.y + r.h) { px = clamp(tx, r.x + 10, r.x + r.w - 10); py = ty < r.y ? r.y : r.y + r.h; }
  else { px = tx < r.x ? r.x : r.x + r.w; py = clamp(ty, r.y + 6, r.y + r.h - 6); }
  c.save(); c.strokeStyle = col || 'rgba(175,225,252,.8)'; c.lineWidth = 1.3;
  c.beginPath(); c.moveTo(px, py); c.lineTo(tx, ty); c.stroke();
  c.fillStyle = col || 'rgba(175,225,252,.95)'; c.beginPath(); c.arc(tx, ty, 3, 0, TAU); c.fill(); c.restore();
}

/* ---------- droplet field ---------- */
function genField(w, h, s) {
  const R = rng(7), n = clamp(Math.round(w * h / 5200), 28, 80), arr = [];
  const cx = w / 2, cy = h / 2, ex = 84 * s;
  const tgt = { x: cx, y: cy, rb: 28 * s, d: 1, tg: true, x1: cx, y1: cy, near: false };
  arr.push(tgt);
  for (let tr = 0; arr.length < n && tr < n * 50; tr++) {
    const d = R(), rb = (6 + 15 * Math.pow(d, 1.2)) * s, x = R() * w, y = R() * h;
    if (Math.hypot(x - cx, y - cy) < ex + rb) continue;
    let ok = true;
    for (const o of arr) if (Math.abs(o.d - d) < 0.45 && Math.hypot(o.x - x, o.y - y) < (rb + o.rb) * 1.15) { ok = false; break; }
    if (!ok) continue;
    arr.push({ x, y, rb, d, px: R() * TAU, py: R() * TAU, qx: R() * TAU, ax: (8 + 14 * R()) * s, ay: (8 + 12 * R()) * s, fx: 0.12 + 0.2 * R(), fy: 0.1 + 0.2 * R(), near: false, x1: x, y1: y });
  }
  const rest = arr.filter(o => !o.tg).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  const near = rest.slice(0, w < 600 ? 10 : 14); near.forEach((o, i) => { o.near = true; o.rank = i; });
  let lab = null, best = 1e9;
  for (const o of rest) if (o.d > 0.5 && o.d < 0.95) { const dd = Math.hypot(o.x - w * 0.8, o.y - h * 0.4); if (dd < best) { best = dd; lab = o; } }
  arr.sort((a, b) => a.d - b.d);
  return { list: arr, tgt, near, lab, w, h };
}
function stepField(F, T, s) {
  for (const o of F.list) {
    if (o.tg) { o.x1 = F.w / 2 + Math.sin(T * 0.5) * 3 * s; o.y1 = F.h / 2 + Math.cos(T * 0.43) * 2.5 * s; continue; }
    o.x1 = o.x + o.ax * Math.sin(T * o.fx + o.px) + (Math.sin(T * 6.1 + o.qx) * 0.9 + Math.sin(T * 9.7 + o.px * 2) * 0.6) * s;
    o.y1 = o.y + o.ay * Math.sin(T * o.fy + o.py) + (Math.cos(T * 7.3 + o.py) * 0.9 + Math.sin(T * 10.9 + o.qx * 2) * 0.6) * s;
  }
}
function drawField(c, E, a, amt, alpha, skipTgt) {
  for (const o of E.F.list) {
    if (o.tg && skipTgt) continue;
    const r = o.rb * (1 - amt * (o.near ? 0.72 : 0.38));
    if (r < 1.5) continue;
    c.globalAlpha = a * alpha * (0.45 + 0.55 * o.d) * (1 - 0.3 * amt * (o.near ? 1 : 0.4));
    c.drawImage(o.d < 0.35 ? E.dropSoft : E.dropSharp, o.x1 - r * 1.111, o.y1 - r * 1.111, r * 2.222, r * 2.222);
  }
  c.globalAlpha = a;
}

/* ---------- background ---------- */
const SPECKS = (() => { const R = rng(3), a = []; for (let i = 0; i < 46; i++) a.push({ u: R(), v: R(), r: 0.6 + R() * 1.1, p: R() * TAU, f: 0.1 + R() * 0.25 }); return a; })();
function drawBg(c, E, T) {
  const { w, h } = E;
  let g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#14406b'); g.addColorStop(1, '#0a2039');
  c.globalAlpha = 1; c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 5; i++) {
    const x = w * (0.1 + 0.2 * i) + Math.sin(T * 0.07 + i * 1.7) * w * 0.05, y = h * (0.3 + 0.4 * ((i * 37) % 10 / 10)) + Math.cos(T * 0.06 + i) * h * 0.06, r = Math.max(w, h) * 0.38;
    g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(120,180,230,.13)'); g.addColorStop(1, 'rgba(120,180,230,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }
  c.fillStyle = 'rgba(190,225,255,.28)';
  for (const p of SPECKS) {
    const x = p.u * w + Math.sin(T * p.f + p.p) * 10, y = p.v * h + Math.cos(T * p.f * 1.3 + p.p) * 8;
    c.beginPath(); c.arc(x, y, p.r * E.s, 0, TAU); c.fill();
  }
}

/* ---------- landscape and cloud base for the last step ---------- */
function buildLand(E) {
  const { w, h } = E, dpr = E.dpr, cv = mk(w * dpr, h * dpr), c = cv.getContext('2d');
  c.scale(dpr, dpr);
  const cb = E.cb, R = rng(21);
  let g = c.createLinearGradient(0, cb, 0, h); g.addColorStop(0, '#16385d'); g.addColorStop(0.55, '#2f628f'); g.addColorStop(0.8, '#7eaed2'); g.addColorStop(1, '#a9c9e2');
  c.fillStyle = '#16385d'; c.fillRect(0, 0, w, cb); c.fillStyle = g; c.fillRect(0, cb, w, h - cb);
  const ridge = (base, amp, col, seed, fx) => {
    c.fillStyle = col; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, base - amp * (0.5 + 0.28 * Math.sin(x * fx + seed) + 0.17 * Math.sin(x * fx * 2.3 + seed * 2) + 0.05 * Math.sin(x * fx * 5 + seed * 3)));
    c.lineTo(w + 6, h); c.closePath(); c.fill();
  };
  const ridgeY = (base, amp, seed, fx, x) => base - amp * (0.5 + 0.28 * Math.sin(x * fx + seed) + 0.17 * Math.sin(x * fx * 2.3 + seed * 2) + 0.05 * Math.sin(x * fx * 5 + seed * 3));
  ridge(h * 0.7, h * 0.14, '#244f7d', 1.3, 0.011);
  ridge(h * 0.76, h * 0.09, '#3b6c9c', 3.3, 0.014);
  ridge(h * 0.8, h * 0.07, '#8fb6d6', 4.1, 0.008);
  ridge(h * 0.855, h * 0.05, '#d2e4f3', 2.2, 0.006);
  ridge(h * 0.93, h * 0.04, '#f0f7fd', 5.5, 0.009);
  // trees
  const tree = (x, y, sz, col, snow) => {
    c.fillStyle = col; for (let k = 0; k < 3; k++) { const yy = y - sz * (0.3 * k), ww = sz * (0.5 - 0.11 * k); c.beginPath(); c.moveTo(x - ww, yy); c.lineTo(x, yy - sz * 0.55); c.lineTo(x + ww, yy); c.closePath(); c.fill(); }
    c.fillStyle = snow; c.beginPath(); c.moveTo(x - sz * 0.12, y - sz * 0.74); c.lineTo(x, y - sz * 1.0); c.lineTo(x + sz * 0.12, y - sz * 0.74); c.closePath(); c.fill();
  };
  const s = E.s, nT = Math.round(w / 26);
  for (let i = 0; i < nT; i++) { const x = R() * w; tree(x, ridgeY(h * 0.855, h * 0.05, 2.2, 0.006, x) + 2, (9 + R() * 8) * s, '#2d587f', 'rgba(235,245,252,.8)'); }
  for (let i = 0; i < nT / 2; i++) { const x = R() * w; tree(x, ridgeY(h * 0.93, h * 0.04, 5.5, 0.009, x) + 3, (16 + R() * 12) * s, '#183c60', 'rgba(245,250,255,.9)'); }
  // cabin with a lit window
  const cxh = w * 0.74, cyh = ridgeY(h * 0.855, h * 0.05, 2.2, 0.006, cxh) + 4, cs = 11 * s;
  c.fillStyle = '#26496e'; c.fillRect(cxh - cs, cyh - cs * 1.1, cs * 2, cs * 1.1);
  c.fillStyle = '#f2f8fd'; c.beginPath(); c.moveTo(cxh - cs * 1.25, cyh - cs * 1.1); c.lineTo(cxh, cyh - cs * 1.9); c.lineTo(cxh + cs * 1.25, cyh - cs * 1.1); c.closePath(); c.fill();
  g = c.createRadialGradient(cxh, cyh - cs * 0.55, 0, cxh, cyh - cs * 0.55, cs * 2.4); g.addColorStop(0, 'rgba(255,190,100,.5)'); g.addColorStop(1, 'rgba(255,190,100,0)');
  c.fillStyle = g; c.fillRect(cxh - cs * 3, cyh - cs * 3, cs * 6, cs * 5);
  c.fillStyle = '#ffc872'; c.fillRect(cxh - cs * 0.3, cyh - cs * 0.8, cs * 0.6, cs * 0.5);
  return cv;
}
function buildCloud(E) {
  const { w, h } = E, dpr = E.dpr, cw = Math.ceil(w * 1.3), ch = Math.ceil(E.cb + h * 0.1);
  const cv = mk(cw * dpr, ch * dpr), c = cv.getContext('2d'); c.scale(dpr, dpr);
  const R = rng(5), cb = E.cb, s = E.s;
  let g = c.createLinearGradient(0, 0, 0, cb); g.addColorStop(0, '#8aa8c6'); g.addColorStop(1, '#5d82a8');
  c.fillStyle = g; c.fillRect(0, 0, cw, cb - h * 0.025);
  const blob = (x, y, r, col, a) => { const gg = c.createRadialGradient(x, y, 0, x, y, r); gg.addColorStop(0, col.replace('A', a)); gg.addColorStop(1, col.replace('A', 0)); c.fillStyle = gg; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
  const n = Math.round(cw / 14);
  for (let i = 0; i < n; i++) blob(R() * cw, cb - h * 0.045 + (R() - 0.5) * h * 0.06, (30 + R() * 40) * s, 'rgba(86,120,156,A)', 0.95);
  for (let i = 0; i < n; i++) blob(R() * cw, cb - h * 0.075 + R() * h * 0.05, (16 + R() * 26) * s, 'rgba(170,196,220,A)', 0.6);
  for (let i = 0; i < n / 2; i++) blob(R() * cw, cb + (R() - 0.3) * h * 0.035, (10 + R() * 18) * s, 'rgba(96,132,168,A)', 0.7);
  return cv;
}

/* ---------- falling flakes (step 4) ---------- */
function genFlakes(w, h, s) {
  const R = rng(11), n = clamp(Math.round(w / 34), 12, 34), a = [];
  for (let i = 0; i < n; i++) { const d = R(); a.push({ x0: R() * w, d, v: (16 + 30 * d) * (h / 420), y0: R() * h, ph: R() * TAU, f: 0.5 + R() * 0.8, sw: (6 + 16 * R()) * s, rot: R() * TAU, rs: 0.3 + R() * 0.7, ty: R() * TAU, type: i % 3 === 2 ? 1 : i % 5 === 4 ? 2 : 0, r: (6 + 13 * d) * s }); }
  return a.sort((p, q) => p.d - q.d);
}
function makeFlakeSprites() {
  return TYPES.map(o => { const S = 128, cv = mk(S, S), c = cv.getContext('2d'); c.translate(S / 2, S / 2); drawFlake(c, 56, 1, o); return cv; });
}

/* ---------- scenes ---------- */
const bez = (p0, p1, p2, u, k) => { const v = 1 - u; return v * v * p0[k] + 2 * v * u * p1[k] + u * u * p2[k]; };

function scene0(c, E, T, sT, a) {
  const { s, cx, cy, F } = E, t = F.tgt, r = 28 * s;
  drawField(c, E, a, 0, 1, true);
  const m = smooth((sT - TC) / 0.8), fl = sT - TC;
  // droplet then crystal
  if (m < 1) { c.globalAlpha = a * (1 - m); c.drawImage(E.dropSharp, t.x1 - r * 1.111, t.y1 - r * 1.111, r * 2.222, r * 2.222); }
  c.globalAlpha = a;
  if (m > 0) plate(c, t.x1, t.y1, r * (0.8 + 0.2 * m), (1 - m) * 0.5, m, 0, 0.35 * m);
  // dust path
  const P0 = [cx - Math.min(0.3 * E.w, 300), cy + 0.2 * E.h], P2 = [t.x1 - r * 0.8, t.y1 + r * 0.55], P1 = [P2[0] - 90 * s, P0[1] + 10 * s];
  const dustAt = (tt, out) => {
    const u0 = sat(tt / TC), u = 0.5 * u0 + 0.5 * smooth(u0), j = (1 - u0) * 2 * s;
    out[0] = bez(P0, P1, P2, u, 0) + Math.sin(tt * 13) * j; out[1] = bez(P0, P1, P2, u, 1) + Math.cos(tt * 11) * j;
  };
  const dp = [0, 0];
  if (sT < TC + 0.05) {
    for (let j = 6; j >= 1; j--) { dustAt(Math.max(0, sT - 0.07 * j), dp); c.globalAlpha = a * 0.3 * (1 - j / 7) * sat(sT / 0.5); c.fillStyle = '#f2b35a'; c.beginPath(); c.arc(dp[0], dp[1], 3 * s * (1 - j * 0.1), 0, TAU); c.fill(); }
    c.globalAlpha = a;
  }
  dustAt(Math.min(sT, TC), dp);
  const emb = smooth((sT - TC) / 0.7), dx = lerp(dp[0], t.x1 + 3 * s, emb), dy = lerp(dp[1], t.y1 - 2 * s, emb);
  dust(c, dx, dy, 3.6 * s, sT * 0.6, sat(sT / 0.5));
  // flash
  if (fl > 0 && fl < 1.4) {
    if (fl < 0.55) { const k = 1 - fl / 0.55, g = c.createRadialGradient(t.x1, t.y1, 0, t.x1, t.y1, 90 * s); g.addColorStop(0, `rgba(255,255,255,${0.95 * k * k})`); g.addColorStop(0.35, `rgba(190,235,255,${0.5 * k * k})`); g.addColorStop(1, 'rgba(190,235,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(t.x1, t.y1, 90 * s, 0, TAU); c.fill(); }
    const k = fl / 1.4; c.strokeStyle = `rgba(210,242,255,${0.9 * (1 - k)})`; c.lineWidth = 2.2 * (1 - k) + 0.5;
    c.beginPath(); c.arc(t.x1, t.y1, r + k * 100 * s, 0, TAU); c.stroke();
    c.strokeStyle = `rgba(255,255,255,${0.9 * (1 - k)})`; c.lineWidth = 1.6; c.beginPath();
    for (let q = 0; q < 6; q++) { const an = q * PI3 + 0.5, r1 = r * 1.1, r2 = r * (1.1 + 1.2 * Math.sin(Math.min(1, fl / 0.5) * Math.PI / 2)); c.moveTo(t.x1 + Math.cos(an) * r1, t.y1 + Math.sin(an) * r1); c.lineTo(t.x1 + Math.cos(an) * r2, t.y1 + Math.sin(an) * r2); }
    c.stroke();
  }
  // labels
  const lb = F.lab;
  if (lb) {
    c.strokeStyle = 'rgba(175,225,252,.6)'; c.setLineDash([3, 3]); c.lineWidth = 1; c.beginPath(); c.arc(lb.x1, lb.y1, lb.rb * 1.1 + 4, 0, TAU); c.stroke(); c.setLineDash([]);
    const rc = pill(c, E, 'Supercooled droplets, liquid below 32°F', E.w - 14, E.w < 600 ? 74 : 34, { anchor: 'r', maxW: 250, dot: '#8fc9f2' });
    lead(c, rc, lb.x1, lb.y1 - lb.rb * 1.1 - 4);
  }
  // temperature tag
  const tx = 20, ty = 34;
  const rt = pill(c, E, '14°F (-10°C)', 14, ty, { anchor: 'l', maxW: 140, dot: null });
  c.fillStyle = 'rgba(0,0,0,0)'; void rt; void tx;
  // dust label follows the dust
  const rd = pill(c, E, 'Ice nucleus (dust)', dx, dy - 38 * s - 8, { anchor: 'c', maxW: 200, dot: '#f2b35a' });
  lead(c, rd, dx, dy - 5 * s, 'rgba(255,205,140,.9)');
  // freeze label
  const fa = smooth((sT - TC - 0.7) / 0.6);
  if (fa > 0) { c.globalAlpha = a * fa; const rf = pill(c, E, 'Droplet freezes into a hexagonal ice crystal', t.x1, t.y1 + r + 44 * s, { anchor: 'c', maxW: 330, dot: '#eaf8ff' }); lead(c, rf, t.x1, t.y1 + r * 0.95); c.globalAlpha = a; }
}

function scene1(c, E, T, sT, a) {
  const { s, F } = E, t = F.tgt, amt = ease(sT / 9) * 0.9 + 0.1 * 0;   // shrink progress
  drawField(c, E, a, amt, 1, true);
  const rc = s * (28 + 14 * ease(sT / 8)), cx = t.x1, cy = t.y1, fl = smooth(sT / 1);
  // vapor streams
  c.fillStyle = 'rgba(205,240,255,1)';
  for (const o of F.near) {
    const r = o.rb * (1 - amt * 0.72), dx = cx - o.x1, dy = cy - o.y1, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const sx = o.x1 + ux * r, sy = o.y1 + uy * r, ex = cx - ux * rc * 0.95, ey = cy - uy * rc * 0.95;
    const bend = Math.sin(o.rank * 1.7) * 0.14 * len, mx = (sx + ex) / 2 - uy * bend, my = (sy + ey) / 2 + ux * bend;
    for (let j = 0; j < 6; j++) {
      const u = fract(T * 0.2 + o.rank * 0.37 + j / 6), v = Math.pow(u, 1.25), w1 = 1 - v;
      const x = w1 * w1 * sx + 2 * w1 * v * mx + v * v * ex, y = w1 * w1 * sy + 2 * w1 * v * my + v * v * ey;
      c.globalAlpha = a * fl * Math.pow(Math.sin(Math.PI * u), 0.6) * 0.9;
      c.beginPath(); c.arc(x, y, (1.3 + 1.3 * v) * s, 0, TAU); c.fill();
    }
  }
  c.globalAlpha = a;
  const bud = 0.38 * sat((sT - 2.5) / 6);
  plate(c, cx, cy, rc, 0, 1, bud, 0.5 + 0.5 * ease(sT / 8));
  dust(c, cx + 3 * s * (rc / (28 * s)), cy - 2 * s * (rc / (28 * s)), 3.2 * s, 0.5, 0.9);
  // labels
  const r1 = pill(c, E, 'Ice crystal', cx + rc + 34 * s, cy - rc - 34 * s, { anchor: 'l', maxW: 160, dot: '#eaf8ff' });
  lead(c, r1, cx + rc * 0.7, cy - rc * 0.7);
  pill(c, E, 'Droplets evaporate, vapor deposits on the ice', E.w / 2, E.h - 26, { anchor: 'c', maxW: Math.min(420, E.w - 24), dot: '#8fc9f2' });
}

function lattice(c, E, cx, cy, q, rx, ry, a, T) {
  const dx = 1.5 * q, dy = Math.sqrt(3) * q, nx = Math.ceil(rx / dx) + 1, ny = Math.ceil(ry / dy) + 1;
  c.lineWidth = 1; c.lineJoin = 'round';
  for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) {
    const x = cx + i * dx, y = cy + dy * (j + ((i & 1) ? 0.5 : 0)), ux = (x - cx) / rx, uy = (y - cy) / ry, d = Math.sqrt(ux * ux + uy * uy);
    if (d >= 1) continue;
    const al = a * 0.2 * (1 - d) * (0.7 + 0.3 * Math.sin(d * 7 - T * 1.1));
    c.strokeStyle = `rgba(130,205,250,${al})`;
    c.beginPath();
    for (let k = 0; k < 6; k++) { const an = k * PI3, px = x + Math.cos(an) * q, py = y + Math.sin(an) * q; k ? c.lineTo(px, py) : c.moveTo(px, py); }
    c.closePath(); c.stroke();
    c.fillStyle = `rgba(190,232,255,${al * 2})`; c.beginPath(); c.arc(x + q, y, 1.5, 0, TAU); c.fill();
  }
}

function scene2(c, E, T, sT, a) {
  const { s, R, cx, cy } = E, g = sat((sT - 0.3) / 7), o = TYPES[0];
  drawField(c, E, a, 0.9, 0.3, true);
  c.globalAlpha = a;
  lattice(c, E, cx, cy, 21 * s, Math.min(E.w * 0.5, R * 2.4), R * 1.35, a, T);
  // glow
  const gg = c.createRadialGradient(cx, cy, 0, cx, cy, R * 1.25); gg.addColorStop(0, `rgba(120,200,250,${0.2 + 0.1 * g})`); gg.addColorStop(1, 'rgba(120,200,250,0)');
  c.fillStyle = gg; c.beginPath(); c.arc(cx, cy, R * 1.25, 0, TAU); c.fill();
  const Rp = lerp(42 * s, o.Rp * R, ease(g / 0.25)), La = armLen(R, Rp, g);
  // vapor flowing to the arm tips
  if (g < 1) {
    c.fillStyle = 'rgb(205,240,255)';
    for (let k = 0; k < 6; k++) for (let j = 0; j < 5; j++) {
      const u = fract(T * 0.25 + j / 5 + k * 0.17), an = k * PI3, dist = La + (1 - u) * R * 0.5 + 4, off = Math.sin(u * 6 + k + j) * 10 * s * (1 - u);
      c.globalAlpha = a * Math.sin(Math.PI * u) * 0.75;
      c.beginPath(); c.arc(cx + Math.cos(an) * dist - Math.sin(an) * off, cy + Math.sin(an) * dist + Math.cos(an) * off, 1.8 * s, 0, TAU); c.fill();
    }
    c.globalAlpha = a;
  }
  c.save(); c.translate(cx, cy); drawFlake(c, R, g, o, Rp);
  dust(c, 0, 0, 3 * s, 0.4, 0.9);
  c.restore();
  // twinkles at the tips
  if (g > 0.9) for (let k = 0; k < 6; k++) {
    const tw = Math.pow(Math.max(0, Math.sin(T * 1.6 + k * 1.1)), 6), an = k * PI3, x = cx + Math.cos(an) * R, y = cy + Math.sin(an) * R, L = 9 * s * tw;
    c.strokeStyle = `rgba(255,255,255,${0.9 * tw})`; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - L, y); c.lineTo(x + L, y); c.moveTo(x, y - L); c.lineTo(x, y + L); c.stroke();
  }
  // label with leader to a lower arm tip
  const tipX = cx + Math.cos(PI3) * La, tipY = cy + Math.sin(PI3) * La;
  const rl = pill(c, E, 'Six sides from the hexagonal ice lattice', cx, E.h - 24, { anchor: 'c', maxW: Math.min(360, E.w - 24), dot: '#8fd6ff' });
  lead(c, rl, tipX, tipY + 2);
}

function scene3(c, E, T, sT, a) {
  const { w, h, s, R, cx, cy, cb, gd } = E, span = gd - cb;
  const z = ease(sT / ZT), bgA = smooth((sT - 0.5) / 1.8), k = lerp(1.6, 1, z);
  if (bgA < 1) {
    c.save(); const kk = lerp(1, 0.35, z); c.translate(cx, cy); c.scale(kk, kk); c.translate(-cx, -cy);
    drawField(c, E, a * (1 - bgA), 0.9, 0.6, true); c.restore();
  }
  c.globalAlpha = a;
  if (bgA > 0) {
    c.globalAlpha = a * bgA; c.save(); c.translate(cx, cb); c.scale(k, k); c.translate(-cx, -cb); c.drawImage(E.land, 0, 0, w, h); c.restore();
    // flakes
    const L = span + 0.05 * h;
    for (const f of E.flakes) {
      const y = cb - 0.05 * h + ((f.y0 + f.v * sT) % L);
      const x0 = f.x0 + Math.sin(sT * f.f + f.ph) * f.sw + sT * 2 * f.d * s, x = ((x0 % w) + w) % w;
      const al = smooth((y - (cb - 0.01 * h)) / (0.07 * h)) * smooth((gd - y) / (0.12 * h)) * (0.55 + 0.45 * f.d) * bgA;
      if (al < 0.02) continue;
      c.globalAlpha = a * al;
      c.save(); c.translate(x, y); c.rotate(f.rot + Math.sin(sT * f.rs + f.ph) * 0.8); c.scale(1, 0.7 + 0.3 * Math.abs(Math.cos(sT * f.rs * 1.3 + f.ty)));
      c.drawImage(E.sprites[f.type], -f.r * 1.143, -f.r * 1.143, f.r * 2.286, f.r * 2.286); c.restore();
    }
    // cloud base over the top
    c.globalAlpha = a * bgA; c.save(); c.translate(cx, cb); c.scale(k, k); c.translate(-cx, -cb);
    c.drawImage(E.cloud, -(E.cloud.width / E.dpr - w) * (0.5 + 0.5 * Math.sin(T * 0.05)), 0, E.cloud.width / E.dpr, E.cloud.height / E.dpr); c.restore();
  }
  // the finished flake from step 3
  const hx = clamp(w * 0.3, 70, 400), hy0 = cb + 0.1 * span, rH = 20 * s, tt = sT - ZT;
  let fx, fy, fr, fa = a;
  if (tt < 0) { fx = lerp(cx, hx, z); fy = lerp(cy, hy0, z); fr = lerp(R, rH, z); }
  else {
    const life = 8.8, tc = tt % life, first = tt < life;
    fx = hx + Math.sin(tt * 0.9) * 10 * s; fy = hy0 + span * 0.07 * tc; fr = rH;
    fa = a * (first ? 1 : sat(tc / 0.6)) * sat((life - tc) / 0.8);
  }
  c.globalAlpha = fa; c.save(); c.translate(fx, fy); c.rotate(Math.sin(sT * 0.8) * 0.4 * smooth(tt / 1));
  if (tt > 0) c.scale(1, 0.8 + 0.2 * Math.cos(sT * 1.3));
  drawFlake(c, fr, 1, TYPES[0]); c.restore();
  c.globalAlpha = a;
  // labels and dimension line
  const la = smooth((sT - 2.4) / 0.8);
  if (la > 0) {
    c.globalAlpha = a * la;
    const dxl = w - 20, ya = cb + 6;
    c.strokeStyle = 'rgba(220,240,255,.8)'; c.lineWidth = 1.4; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(dxl, ya); c.lineTo(dxl, gd); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.moveTo(dxl - 6, ya); c.lineTo(dxl + 6, ya); c.moveTo(dxl - 6, gd); c.lineTo(dxl + 6, gd);
    c.moveTo(dxl - 4, ya + 7); c.lineTo(dxl, ya); c.lineTo(dxl + 4, ya + 7); c.moveTo(dxl - 4, gd - 7); c.lineTo(dxl, gd); c.lineTo(dxl + 4, gd - 7); c.stroke();
    const ym = cb + span * 0.8;
    pill(c, E, '45+ minutes from 10,000 ft', dxl - 14, ym, { anchor: 'r', maxW: 220, dot: '#8fd6ff' });
    pill(c, E, 'Cloud base', 12, cb - 16, { anchor: 'l', maxW: 140 });
    c.globalAlpha = fa * la;
    pill(c, E, '1 to 6 ft per second', fx + 16 * s + 6, fy, { anchor: 'l', maxW: 220, arrow: true });
  }
  c.globalAlpha = a;
}

const SCENES = [scene0, scene1, scene2, scene3];

/* ---------- entry ---------- */
export function cloudSim(canvas, getStep) {
  const E = { dropSharp: makeDrop(false), dropSoft: makeDrop(true), sprites: makeFlakeSprites(), key: '', F: null, font: 'sans-serif' };
  const sceneT = [0, 0, 0, 0];
  let cur = -1, prev = -1, trans = 1;
  stage(canvas, (c, w, h, t, dt) => {
    E.font = css('--body') || 'sans-serif';
    const key = w + 'x' + h;
    if (key !== E.key) {
      E.key = key; E.w = w; E.h = h; E.dpr = Math.min(devicePixelRatio || 1, 2);
      E.s = clamp(Math.min(h / 420, w / 430), 0.6, 1.15);
      E.R = Math.min(151 * E.s, h * 0.38, w * 0.43); E.cx = w / 2; E.cy = h / 2;
      E.cb = h * 0.27; E.gd = h * 0.86;
      E.F = genField(w, h, E.s); E.flakes = genFlakes(w, h, E.s); E.land = buildLand(E); E.cloud = buildCloud(E);
    }
    const step = clamp(Math.round(getStep()) || 0, 0, 3);
    if (cur < 0) { cur = step; sceneT[cur] = 0; trans = 1; }
    if (step !== cur) { prev = cur; cur = step; trans = 0; sceneT[cur] = 0; }
    stepField(E.F, t, E.s);
    c.textBaseline = 'middle';
    drawBg(c, E, t);
    if (dt === 0) {
      SCENES[cur](c, E, t, STATIC_T[cur], 1);
    } else {
      sceneT[cur] += dt; if (prev >= 0 && trans < 1) sceneT[prev] += dt;
      trans = Math.min(1, trans + dt / 1.0);
      const e = smooth(trans);
      if (trans < 1 && prev >= 0) SCENES[prev](c, E, t, sceneT[prev], 1 - e);
      SCENES[cur](c, E, t, sceneT[cur], trans < 1 && prev >= 0 ? e : 1);
    }
    c.globalAlpha = 1;
  });
}
