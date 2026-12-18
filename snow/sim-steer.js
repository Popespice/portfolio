// Game: steer a snowflake through a seeded cloud. The air it passes sets how it grows,
// and the growth history is drawn as a six-fold crystal.
import { stage, css, clamp, lerp, reduce } from './common.js';

const TOP = -30, BASE = -1, PI3 = Math.PI / 3, SQ = 0.577;
const mul = s => { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const tempAt = d => lerp(TOP, BASE, clamp(d, 0, 1));
const toF = c => Math.round(c * 9 / 5 + 32);

const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const KIND = {
  plate: { n: 'Hexagonal plate', c: '#6fd6ff', r: 0.9 },
  sector: { n: 'Sectored plate', c: '#5fe0c0', r: 1.2 },
  stellar: { n: 'Stellar plate', c: '#9aa8ff', r: 1.5 },
  dend: { n: 'Stellar dendrite', c: '#ffe08a', r: 2.1 },
  col: { n: 'Column growth', c: '#ff9f6b', r: 0.7 },
  mix: { n: 'Slow mixed growth', c: '#98a6b8', r: 0.35 }
};
const DO = { plate: 'growing flat plates', sector: 'growing ribbed sectors', stellar: 'growing broad arms', dend: 'branching fast', col: 'thickening into columns', mix: 'growing slowly' };

// Temperature (C) and humidity (0..1) pick the growth habit.
function classify(T, h) {
  if (T >= -4) return h < 0.35 ? ['plate', 'Thick hexagonal plate'] : h < 0.7 ? ['plate', 'Thin plate'] : ['sector', 'Sectored plate'];
  if (T >= -10) return h < 0.35 ? ['col', 'Short column'] : (T > -6.5 && h >= 0.62) ? ['col', 'Needle-like column'] : ['col', 'Hollow column'];
  if (T >= -22) {
    if (h < 0.25) return ['plate', 'Hexagonal plate'];
    if (h < 0.5) return ['sector', 'Sectored plate'];
    if (Math.abs(T + 15) < 3.5 && h >= 0.6) return ['dend', h > 0.82 ? 'Fernlike stellar dendrite' : 'Stellar dendrite'];
    return ['stellar', 'Stellar plate'];
  }
  return ['mix', 'Slow mixed growth'];
}

// ---------- the cloud ----------
function makeCloud(seed) {
  const R = mul(seed), pk = [], nd = 11;
  const damp = (d) => pk.push({ damp: true, x: R(), d: clamp(d, 0.02, 0.98), rx: 0.12 + R() * 0.13, rd: 0.035 + R() * 0.03, a: 0.45 + R() * 0.3, v: (R() - 0.5) * 0.02 });
  for (let i = 0; i < nd; i++) damp((i + R()) / nd);
  damp(0.42 + R() * 0.08); damp(0.55 + R() * 0.08);
  for (let i = 0; i < 7; i++) pk.push({ damp: false, x: R(), d: 0.05 + R() * 0.9, rx: 0.12 + R() * 0.1, rd: 0.04 + R() * 0.03, a: 0.4 + R() * 0.15, v: (R() - 0.5) * 0.02 });
  const ups = [];
  const a0 = 0.12 + R() * 0.2; ups.push({ x: 0.2 + R() * 0.6, w: 0.07 + R() * 0.04, d0: a0, d1: a0 + 0.26 + R() * 0.08, v: (R() - 0.5) * 0.012 });
  const b0 = 0.56 + R() * 0.12; ups.push({ x: 0.2 + R() * 0.6, w: 0.07 + R() * 0.04, d0: b0, d1: b0 + 0.24 + R() * 0.08, v: (R() - 0.5) * 0.012 });
  const dots = []; for (let i = 0; i < 90; i++) dots.push({ x: R(), d: R(), s: 0.6 + R() * 1.4, p: R() * 6 });
  return { seed, pk, ups, dots, ph: R() * 6 };
}
function humAt(cl, x, d, t) {
  let h = 0.45 + 0.04 * Math.sin(d * 40 + cl.ph);
  for (const p of cl.pk) {
    let dx = x - (p.x + p.v * t); dx -= Math.round(dx);
    const gx = dx / p.rx, gd = (d - p.d) / p.rd;
    h += (p.damp ? p.a : -p.a) * Math.exp(-(gx * gx + gd * gd));
  }
  return clamp(h, 0.03, 1);
}
function liftAt(cl, x, d, t) {
  let g = 0;
  for (const u of cl.ups) {
    if (d < u.d0 || d > u.d1) continue;
    let dx = x - (u.x + u.v * t); dx -= Math.round(dx); dx /= u.w;
    g = Math.max(g, Math.exp(-dx * dx) * Math.sin(Math.PI * (d - u.d0) / (u.d1 - u.d0)));
  }
  return g;
}

// ---------- growth history ----------
function newG() {
  return { nodes: [{ r: 1.7, w: 0.9, k: 'plate', h: 0.5 }], br: [], run: -1, runEnd: [], acc: 0, segs: [], core: 0, t: 0, names: {} };
}
function growStep(G, Tc, h, dt) {
  const [k, nm] = classify(Tc, h), p = G.nodes[G.nodes.length - 1];
  const dL = KIND[k].r * (0.2 + h) * dt * (k === 'col' ? 0.5 : 1);
  const r = p.r + dL, lim = SQ * r * 0.96; let w = p.w;
  if (k === 'plate') w = Math.min(lim, w + dL * 1.1);
  else if (k === 'sector') w = Math.min(lim * 0.9, w + dL * 0.55);
  else if (k === 'stellar') w = Math.min(lim * 0.5, Math.max(1.2, w + dL * 0.22));
  else if (k === 'dend') w = Math.max(0.8, w - dL * 1.6);
  else if (k === 'col') { w = Math.min(6.2, w + dL * (w < 3.2 ? 0.9 : 0.12)); G.core = Math.min(8, G.core + dL * 2.5); }
  else w = Math.min(1.6, Math.max(0.9, w * 0.995 + dL * 0.1));
  w = Math.min(w, lim);
  G.nodes.push({ r, w, k, h });
  if (k === 'dend') {
    if (G.run < 0) { G.run = G.runEnd.length; G.runEnd.push(r); G.acc = 0; }
    G.runEnd[G.run] = r; G.acc += dL;
    const gap = 3.4 - 1.8 * h;
    while (G.acc >= gap) { G.acc -= gap; G.br.push({ r: r - G.acc, w, h, run: G.run }); }
  } else G.run = -1;
  const s = G.segs[G.segs.length - 1];
  if (s && s.k === k) s.t1 = G.t + dt; else G.segs.push({ k, t0: G.t, t1: G.t + dt });
  G.t += dt; G.names[k] = nm; G.last = { k, nm, h, Tc };
}

// ---------- history to shape ----------
const RC = [], RS = []; for (let k = 0; k < 6; k++) { RC.push(Math.cos(k * PI3)); RS.push(Math.sin(k * PI3)); }
function poly(P, a, k) {
  const c = RC[k], s = RS[k];
  P.moveTo(a[0] * c - a[1] * s, a[0] * s + a[1] * c);
  for (let i = 2; i < a.length; i += 2) P.lineTo(a[i] * c - a[i + 1] * s, a[i] * s + a[i + 1] * c);
  P.closePath();
}
function seg(P, x1, y1, x2, y2, k) {
  const c = RC[k], s = RS[k];
  P.moveTo(x1 * c - y1 * s, x1 * s + y1 * c); P.lineTo(x2 * c - y2 * s, x2 * s + y2 * c);
}
function buildShape(G) {
  const fill = new Path2D(), band = new Path2D(), line = new Path2D(), ridge = new Path2D();
  const N = G.nodes, last = N[N.length - 1];
  const tipK = last.k === 'col' ? 0.3 : (last.k === 'dend' || last.k === 'mix') ? 0.7 : SQ;
  const pts = [0, N[0].w];
  for (const n of N) pts.push(n.r, n.w);
  pts.push(last.r + last.w * tipK, 0);
  for (let i = N.length - 1; i >= 0; i--) pts.push(N[i].r, -N[i].w);
  pts.push(0, -N[0].w);
  const cr = 1.7 + G.core, hex = [], hin = [];
  for (let i = 0; i < 6; i++) { hex.push(cr * Math.cos(i * PI3), cr * Math.sin(i * PI3)); hin.push(cr * 0.62 * Math.cos(i * PI3), cr * 0.62 * Math.sin(i * PI3)); }
  const I = [0, 1, 2, 3, 4, 5];
  for (const k of I) poly(fill, pts, k);
  poly(fill, hex, 0); poly(line, hex, 0);
  if (G.core > 0.3) { poly(band, hex, 0); poly(ridge, hin, 0); }
  for (let i = 1; i < N.length; i++) {
    const a = N[i - 1], b = N[i];
    if (b.k === 'col') {
      const q = [a.r, a.w, b.r, b.w, b.r, -b.w, a.r, -a.w];
      for (const k of I) {
        poly(band, q, k); seg(ridge, a.r, a.w * 0.55, b.r, b.w * 0.55, k); seg(ridge, a.r, -a.w * 0.55, b.r, -b.w * 0.55, k);
        if (i % 3 === 0) seg(ridge, b.r, b.w, b.r, -b.w, k);
      }
    }
    if (b.k !== a.k) for (const k of I) seg(line, a.r, a.w, a.r, -a.w, k);
    if (b.k === 'mix' && i % 3 === 0) for (const k of I) { seg(line, b.r, b.w, b.r + 0.35, b.w + 0.9, k); seg(line, b.r, -b.w, b.r + 0.35, -b.w - 0.9, k); }
  }
  for (const k of I) seg(ridge, 0, 0, last.r, 0, k);
  for (const b of G.br) {
    const end = G.runEnd[b.run], kk = 0.3 + 0.5 * b.h;
    let len = Math.min(3 + 12 * b.h, (end - b.r) * kk);
    len = Math.min(len, (0.52 * b.r - b.w) / 0.606);
    if (len < 0.5) continue;
    const ex = b.r + 0.5 * len, ey = b.w + 0.866 * len;
    for (const k of I) {
      seg(line, b.r, b.w, ex, ey, k); seg(line, b.r, -b.w, ex, -ey, k);
      if (b.h > 0.75) {
        const mx = b.r + 0.275 * len, my = b.w + 0.476 * len, sl = 0.45 * len;
        seg(line, mx, my, mx + sl, my, k); seg(line, mx, -my, mx + sl, -my, k);
      }
    }
  }
  return { fill, band, line, ridge, R: Math.max(cr, last.r + last.w * tipK) };
}
const rrect = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };

// Draw a crystal shape centered at (x,y); scale = px per unit.
function drawFlake(c, S, x, y, scale, rot, glow) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(scale, scale);
  c.lineJoin = 'round'; c.lineCap = 'round';
  if (glow) { c.shadowColor = 'rgba(150,225,255,0.9)'; c.shadowBlur = glow; }
  c.fillStyle = 'rgba(190,232,255,0.2)'; c.fill(S.fill);
  c.shadowBlur = 0;
  c.fillStyle = 'rgba(235,250,255,0.34)'; c.fill(S.band);
  c.strokeStyle = 'rgba(150,222,255,0.55)'; c.lineWidth = Math.max(0.45, 0.8 / scale); c.stroke(S.ridge);
  if (glow) { c.shadowColor = 'rgba(150,225,255,0.9)'; c.shadowBlur = glow * 0.6; }
  c.strokeStyle = 'rgba(240,252,255,0.96)'; c.lineWidth = Math.max(0.7, 1.1 / scale);
  c.stroke(S.fill); c.stroke(S.line);
  c.restore();
}

// ---------- drawing ----------
const STRIP = 78;
const dOfT = T => (T - TOP) / (BASE - TOP);
function layout(w, h) {
  const pw = clamp(w * 0.3, 128, 200), ph = pw + 100;
  return { pw, ph, px: w - pw - 12, py: 12, fy: Math.max(12 + ph + 34, h * 0.55), S: h * 3.2 };
}
function pill(c, text, x, y, font, fg, bg, align) {
  c.font = font; const tw = c.measureText(text).width, pw = tw + 14, ph = 20;
  let x0 = align === 'l' ? x : align === 'r' ? x - pw : x - pw / 2;
  rrect(c, x0, y - ph / 2, pw, ph, 10); c.fillStyle = bg; c.fill();
  c.fillStyle = fg; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(text, x0 + 7, y + 0.5);
  return pw;
}
function wrap(c, text, maxW) {
  const words = text.split(' '), out = []; let cur = '';
  for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (c.measureText(t).width > maxW && cur) { out.push(cur); cur = wd; } else cur = t; }
  if (cur) out.push(cur); return out;
}
function blob(c, x, y, rx, ry, rgb, a) {
  c.save(); c.translate(x, y); c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.35, `rgba(${rgb},${a * 0.7})`); g.addColorStop(0.65, `rgba(${rgb},${a * 0.28})`); g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, 6.2832); c.fill(); c.restore();
}
function drawCloud(c, w, h, g, L) {
  const S = L.S, sy = d => L.fy + (d - g.d) * S, t = g.t, cl = g.cl;
  const y0 = sy(0), y1 = sy(1);
  c.fillStyle = '#06111f'; c.fillRect(0, 0, w, h);
  const bg = c.createLinearGradient(0, y0, 0, y1); bg.addColorStop(0, '#0a1d38'); bg.addColorStop(1, '#245284');
  c.fillStyle = bg; c.fillRect(0, Math.max(0, y0 - 40), w, h);
  if (y0 > -50 && y0 < h + 40) { const tg = c.createLinearGradient(0, y0 - 60, 0, y0 + 20); tg.addColorStop(0, 'rgba(6,17,31,1)'); tg.addColorStop(1, 'rgba(6,17,31,0)'); c.fillStyle = tg; c.fillRect(0, y0 - 60, w, 80); }
  if (y1 < h) {
    const sk = c.createLinearGradient(0, y1, 0, y1 + 260); sk.addColorStop(0, '#3d78ad'); sk.addColorStop(1, '#9fcdee');
    c.fillStyle = sk; c.fillRect(0, y1, w, h - y1);
    for (let i = 0; i < 9; i++) blob(c, (i + 0.5) / 9 * w, y1 + 2, w * 0.1, 26, '210,232,252', 0.5);
  }
  // updraft columns
  for (const u of cl.ups) {
    const ya = sy(u.d0), yb = sy(u.d1); if (yb < -20 || ya > h + 20) continue;
    let ux = (u.x + u.v * t) % 1; if (ux < 0) ux += 1; const cx = ux * w, hw = u.w * w * 1.9;
    c.save(); c.beginPath(); c.rect(0, ya, w, yb - ya); c.clip();
    for (const o of [0, -w, w]) {
      const gr = c.createLinearGradient(cx + o - hw, 0, cx + o + hw, 0);
      gr.addColorStop(0, 'rgba(150,255,220,0)'); gr.addColorStop(0.5, 'rgba(150,255,220,0.13)'); gr.addColorStop(1, 'rgba(150,255,220,0)');
      c.fillStyle = gr; c.fillRect(cx + o - hw, ya, hw * 2, yb - ya);
      c.strokeStyle = 'rgba(180,255,230,0.5)'; c.lineWidth = 1.4; c.beginPath();
      for (let i = 0; i < 12; i++) {
        const yy = yb - ((t * 34 + i * 52) % (yb - ya + 52)) + 26; if (yy < ya || yy > yb) continue;
        for (const dx of [-0.5, 0.5]) { c.moveTo(cx + o + dx * hw * 0.8 - 7, yy + 5); c.lineTo(cx + o + dx * hw * 0.8, yy - 3); c.lineTo(cx + o + dx * hw * 0.8 + 7, yy + 5); }
      }
      c.stroke();
    }
    c.restore();
  }
  // humidity pockets
  for (const dry of [false, true]) for (const p of cl.pk) {
    if (p.damp === dry) continue;
    const cy = sy(p.d), ry = p.rd * S * 1.6; if (cy + ry < 0 || cy - ry > h) continue;
    let px = (p.x + p.v * t) % 1; if (px < 0) px += 1;
    for (const o of [0, -1, 1]) {
      const cx = (px + o) * w, rx = p.rx * w * 1.6; if (cx + rx < 0 || cx - rx > w) continue;
      if (dry) blob(c, cx, cy, rx, ry, '2,8,20', Math.min(0.9, p.a * 1.1)); else blob(c, cx, cy, rx, ry, '205,232,255', Math.min(0.85, p.a * 0.95));
    }
  }
  // droplets and ice specks
  for (const q of cl.dots) {
    const yy = sy(q.d); if (yy < 0 || yy > h) continue;
    const x = (q.x + 0.004 * Math.sin(t * 0.5 + q.p)) * w, hu = humAt(cl, q.x, q.d, t);
    c.fillStyle = `rgba(215,236,255,${0.1 + 0.55 * hu * hu})`; c.fillRect(x, yy, q.s, q.s);
  }
  // pocket and updraft labels
  c.globalAlpha = 0.85;
  for (const p of cl.pk) {
    const cy = sy(p.d); if (Math.abs(cy - L.fy) > h * 0.38 || p.a < 0.5 && p.damp) continue;
    let px = (p.x + p.v * t) % 1; if (px < 0) px += 1; const cx = px * w;
    if (cx < STRIP + 50 || cx > w - 50 || (cx > L.px - 40 && cy < L.py + L.ph + 20)) continue;
    pill(c, p.damp ? 'damp air' : 'dry air', cx, cy, '12px ' + css('--body'), p.damp ? '#06223f' : '#cfe3f5', p.damp ? 'rgba(220,240,255,0.8)' : 'rgba(4,12,26,0.7)', 'c');
  }
  for (const u of cl.ups) {
    const cy = sy((u.d0 + u.d1) / 2); if (Math.abs(cy - L.fy) > h * 0.4) continue;
    let ux = (u.x + u.v * t) % 1; if (ux < 0) ux += 1; const cx = ux * w;
    if (cx < STRIP + 60 || cx > w - 70) continue;
    pill(c, 'updraft: slower fall', cx, cy - 34, '12px ' + css('--body'), '#d8fff1', 'rgba(8,60,56,0.78)', 'c');
  }
  c.globalAlpha = 1;
  if (y0 > 20 && y0 < h) pill(c, 'cloud top', STRIP + 12, y0 - 14, '12px ' + css('--body'), '#cfe3f5', 'rgba(4,12,26,0.7)', 'l');
  if (y1 > 20 && y1 < h - 6) pill(c, 'cloud base', STRIP + 12, y1 + 16, '12px ' + css('--body'), '#06223f', 'rgba(230,244,255,0.85)', 'l');
}
function drawScale(c, w, h, g, L) {
  const S = L.S, sy = d => L.fy + (d - g.d) * S;
  c.fillStyle = 'rgba(4,14,30,0.62)'; c.fillRect(0, 0, STRIP, h);
  const bx = 62, bw = 7, zones = [[0, -4, '#6fd6ff'], [-4, -10, '#ff9f6b'], [-10, -22, '#6fd6ff'], [-22, -30, '#98a6b8']];
  for (const [a, b, col] of zones) { const ya = sy(dOfT(Math.max(a, BASE))), yb = sy(dOfT(b)); c.fillStyle = col; c.globalAlpha = 0.85; c.fillRect(bx, ya, bw, yb - ya); }
  c.globalAlpha = 1;
  const ds = sy(dOfT(-15)); c.fillStyle = '#ffe08a'; c.fillRect(bx - 3, ds - 7, bw + 6, 14);
  c.textAlign = 'right'; c.textBaseline = 'middle';
  for (let f = -20; f <= 30; f += 5) {
    const Tc = (f - 32) * 5 / 9, y = sy(dOfT(Tc)); if (y < 10 || y > h - 10) continue;
    c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(bx - 5, y - 0.5, 5, 1);
    c.fillStyle = '#e8f4ff'; c.font = '700 12px ' + css('--body'); c.fillText(f + '°F', bx - 9, y - 7);
    c.fillStyle = '#9fc0da'; c.font = '12px ' + css('--body'); c.fillText(Math.round(Tc) + '°C', bx - 9, y + 7);
  }
  const lab = [[-2, 'plates'], [-7, 'columns'], [-12.2, 'plates'], [-15, 'dendrites'], [-26, 'slow growth']];
  for (const [T, n] of lab) { const y = sy(dOfT(T)); if (y < 24 || y > h - 24) continue; pill(c, n, bx + 14, y, '12px ' + css('--body'), n === 'dendrites' ? '#3b2a00' : '#e8f4ff', n === 'dendrites' ? 'rgba(255,224,138,0.92)' : 'rgba(4,14,30,0.7)', 'l'); }
  c.textAlign = 'left';
}

function drawPanel(c, g, L) {
  const { px, py, pw, ph } = L, idle = g.state === 'idle';
  c.save(); rrect(c, px, py, pw, ph, 14); c.fillStyle = 'rgba(5,18,36,0.82)'; c.fill();
  c.strokeStyle = 'rgba(150,222,255,0.35)'; c.lineWidth = 1; c.stroke(); c.clip();
  const sh = g.shape, cx = px + pw / 2, cy = py + pw / 2 + 2;
  const rg = c.createRadialGradient(cx, cy, 4, cx, cy, pw * 0.55); rg.addColorStop(0, 'rgba(60,120,180,0.35)'); rg.addColorStop(1, 'rgba(60,120,180,0)');
  c.fillStyle = rg; c.fillRect(px, py, pw, pw);
  drawFlake(c, sh, cx, cy, (pw * 0.42) / Math.max(sh.R, 16), 0, 10);
  const B = css('--body'), tx = px + 10, mw = pw - 20;
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  let y = py + pw + 14;
  const last = g.G.last;
  c.fillStyle = '#9fc0da'; c.font = '12px ' + B; c.fillText(idle ? 'Sample flake' : 'Growing:', tx, y);
  const name = idle ? 'Press Start' : last ? last.nm.toLowerCase() : 'forming';
  c.fillStyle = last && !idle ? KIND[last.k].c : '#e8f4ff'; c.font = '700 14px ' + B;
  const lines = wrap(c, name, mw).slice(0, 2);
  for (const ln of lines) { y += 16; c.fillText(ln, tx, y); }
  y = py + ph - 34;
  if (!idle) {
    c.fillStyle = '#e8f4ff'; c.font = '12px ' + B;
    c.fillText(`${toF(g.Tc)}°F (${Math.round(g.Tc)}°C)`, tx, y);
    c.fillText(`Humidity ${Math.round(g.hum * 100)}%`, tx, y + 16);
    const bw = mw, bx = tx;
    c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(bx, y + 23, bw, 5);
    c.fillStyle = g.hum > 0.65 ? '#bfe6ff' : g.hum < 0.3 ? '#6d86a3' : '#8fc0e8'; c.fillRect(bx, y + 23, bw * g.hum, 5);
  } else { c.fillStyle = '#9fc0da'; c.font = '12px ' + B; c.fillText('What your path could make', tx, y + 8); }
  c.restore();
}
function drawEnd(c, w, h, g) {
  const a = sstep(0, 0.8, g.endT), B = css('--body'), H = css('--head');
  c.fillStyle = `rgba(3,10,22,${0.45 * a})`; c.fillRect(0, 0, w, h);
  const wide = w >= 560, cw = Math.min(w - 20, 680), ch = Math.min(h - 20, wide ? 380 : 440);
  const x = (w - cw) / 2, y = (h - ch) / 2 + 14 * (1 - a);
  c.save(); c.globalAlpha = a;
  rrect(c, x, y, cw, ch, 18); c.fillStyle = 'rgba(6,20,40,0.95)'; c.fill(); c.strokeStyle = 'rgba(150,222,255,0.5)'; c.lineWidth = 1.2; c.stroke();
  const sh = g.shape, G = g.G;
  let fcx, fcy, fr, tx, tw, ty;
  if (wide) { fr = ch * 0.4; fcx = x + ch * 0.5; fcy = y + ch * 0.5; tx = x + ch + 6; tw = cw - ch - 26; ty = y + 30; }
  else { fr = Math.min(cw * 0.3, ch * 0.18); fcx = x + cw / 2; fcy = y + fr + 14; tx = x + 18; tw = cw - 36; ty = y + fr * 2 + 40; }
  const rg = c.createRadialGradient(fcx, fcy, 4, fcx, fcy, fr * 1.4); rg.addColorStop(0, 'rgba(70,140,200,0.4)'); rg.addColorStop(1, 'rgba(70,140,200,0)');
  c.fillStyle = rg; c.fillRect(fcx - fr * 1.5, fcy - fr * 1.5, fr * 3, fr * 3);
  drawFlake(c, sh, fcx, fcy, fr / Math.max(sh.R, 10), 0, 16);
  const tot = {}; for (const s of G.segs) tot[s.k] = (tot[s.k] || 0) + (s.t1 - s.t0);
  const keys = Object.keys(tot).sort((p, q) => tot[q] - tot[p]);
  const mm = Math.max(0.5, 2 * sh.R * 0.045);
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.fillStyle = '#9fc0da'; c.font = '700 13px ' + B; c.fillText('Your flake', tx, ty);
  const title = 'Mostly ' + KIND[keys[0]].n.toLowerCase();
  let fsz = wide ? 26 : 22; c.font = '400 ' + fsz + 'px ' + H;
  while (fsz > 16 && c.measureText(title).width > tw) { fsz--; c.font = '400 ' + fsz + 'px ' + H; }
  c.fillStyle = KIND[keys[0]].c;
  ty += wide ? 30 : 26; c.fillText(title, tx, ty);
  c.fillStyle = '#e8f4ff'; c.font = '14px ' + B; ty += 24;
  for (const ln of wrap(c, `${Math.round(G.t)} s in the cloud, about ${mm.toFixed(1)} mm across (a model estimate)`, tw)) { c.fillText(ln, tx, ty); ty += 18; }
  ty += 6; c.fillStyle = '#9fc0da'; c.font = '12px ' + B; c.fillText('Habits it passed through, top to base', tx, ty); ty += 8;
  let sx = tx; const sw = tw;
  c.save(); rrect(c, tx, ty, sw, 12, 6); c.clip();
  for (const s of G.segs) { const ww = (s.t1 - s.t0) / G.t * sw; c.fillStyle = KIND[s.k].c; c.fillRect(sx, ty, ww + 0.5, 12); sx += ww; }
  c.restore(); ty += 12 + 18;
  let cx = tx; c.font = '12px ' + B;
  for (const k of keys) {
    const txt = `${KIND[k].n} ${Math.round(tot[k])} s`, tw2 = c.measureText(txt).width + 18;
    if (cx + tw2 > tx + tw && cx > tx) { cx = tx; ty += 18; }
    c.fillStyle = KIND[k].c; c.beginPath(); c.arc(cx + 5, ty - 4, 4.5, 0, 6.2832); c.fill();
    c.fillStyle = '#e8f4ff'; c.fillText(txt, cx + 14, ty); cx += tw2 + 10;
  }
  ty += 30; c.fillStyle = '#e8f4ff'; c.font = 'italic 15px ' + B;
  for (const ln of wrap(c, 'No other path makes this exact flake.', tw)) { c.fillText(ln, tx, ty); ty += 20; }
  c.fillStyle = '#9fc0da'; c.font = '12px ' + B; ty += 4;
  for (const ln of wrap(c, 'Press Start a new flake to try another path.', tw)) { c.fillText(ln, tx, ty); ty += 16; }
  c.restore();
}
function drawHint(c, w, h, g, L) {
  const B = css('--body');
  if (g.state === 'idle') {
    const a = Math.min(w - 40, 420), x = STRIP + (w - STRIP - a) / 2, y = L.fy + 30;
    c.save(); rrect(c, x, y, a, 108, 14); c.fillStyle = 'rgba(5,18,36,0.82)'; c.fill(); c.strokeStyle = 'rgba(150,222,255,0.35)'; c.stroke();
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = '#e8f4ff'; c.font = '700 15px ' + B; c.fillText('Steer a snowflake down through the cloud', x + 14, y + 26);
    c.font = '13px ' + B; c.fillStyle = '#b9d2e6'; let yy = y + 48;
    for (const ln of wrap(c, 'Colder, warmer, damper or drier air changes how each new layer of ice grows. Drag, tap, or use arrow keys or A and D.', a - 28)) { c.fillText(ln, x + 14, yy); yy += 17; }
    c.fillStyle = '#ffe08a'; c.fillText('Press Start a new flake, or tap here.', x + 14, y + 98);
    c.restore();
  } else if (g.state === 'run' && g.t < 9) {
    c.save(); c.globalAlpha = 1 - sstep(6, 9, g.t);
    const msg = 'Aim for damp, bluish mist near 5°F (-15°C) to branch fast.';
    c.font = '13px ' + B; const lines = wrap(c, msg, Math.min(w - STRIP - 40, 340));
    const bw = Math.min(w - STRIP - 24, 360), x = STRIP + 12, y = h - 18 - lines.length * 17 - 10;
    rrect(c, x, y, bw, lines.length * 17 + 14, 12); c.fillStyle = 'rgba(5,18,36,0.8)'; c.fill();
    c.fillStyle = '#e8f4ff'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    lines.forEach((ln, i) => c.fillText(ln, x + 12, y + 20 + i * 17)); c.restore();
  }
  if (g.state === 'run') { c.textAlign = 'right'; pill(c, `${Math.floor(g.t)} s in cloud`, w - 14, h - 22, '12px ' + B, '#e8f4ff', 'rgba(5,18,36,0.75)', 'r'); }
}

// ---------- the game ----------
function freshRun(seed) {
  const G = newG();
  return { state: 'run', seed, cl: makeCloud(seed), G, shape: buildShape(G), t: 0, d: 0, x: 0.5, tx: 0.5, vx: 0, acc: 0, auto: false, endT: 0, Tc: TOP, hum: 0.45, dirty: false };
}
function advance(g, dt, w, keys) {
  const lo = (STRIP + 16) / w, hi = 1 - 18 / w, cl = g.cl;
  g.t += dt;
  if (keys.dir) { g.tx += keys.dir * 0.55 * dt; g.auto = false; }
  if (g.auto) g.tx = lo + (hi - lo) * clamp(0.5 + 0.42 * Math.sin(g.t * 0.31 + cl.ph) * Math.cos(g.t * 0.13 + 1) + 0.14 * Math.sin(g.t * 0.9 + cl.ph * 2), 0, 1);
  g.tx = clamp(g.tx, lo, hi);
  g.vx += ((g.tx - g.x) * 7 - g.vx * 3.6) * dt;
  g.x = clamp(g.x + (g.vx + 0.012 * Math.sin(g.t * 0.8 + cl.ph * 3)) * dt, lo, hi);
  g.d += dt / 40 * (1 - 0.55 * liftAt(cl, g.x, g.d, g.t));
  g.Tc = tempAt(g.d); g.hum = humAt(cl, g.x, g.d, g.t);
  g.acc += dt;
  while (g.acc >= 0.2) { g.acc -= 0.2; growStep(g.G, g.Tc, g.hum, 0.2); g.dirty = true; }
  if (g.dirty) { g.shape = buildShape(g.G); g.dirty = false; }
  if (g.d >= 1.04) g.state = 'end';
}
function sampleRun() {
  let best = null, bs = -1; const keys = { dir: 0 };
  for (let s = 1; s <= 30; s++) {
    const g = freshRun(s * 97); g.auto = true;
    let n = 0; while (g.state === 'run' && n++ < 2000) advance(g, 0.1, 800, keys);
    const sc = g.G.segs.reduce((a, q) => a + (q.k === 'dend' ? q.t1 - q.t0 : 0), 0);
    if (sc > bs) { bs = sc; best = g; }
  }
  return best;
}
const summary = g => {
  const tot = {}; for (const s of g.G.segs) tot[s.k] = (tot[s.k] || 0) + (s.t1 - s.t0);
  const list = Object.keys(tot).sort((a, b) => tot[b] - tot[a]).map(k => `${KIND[k].n} ${Math.round(tot[k])} s`).join(', ');
  return `Your flake is done: about ${Math.max(0.5, 2 * g.shape.R * 0.045).toFixed(1)} mm across after ${Math.round(g.G.t)} s in the cloud. Habits: ${list}. No other path makes this exact flake.`;
};

export function steerGame(canvas, ui) {
  const sample = sampleRun(), keys = { dir: 0, l: 0, r: 0 };
  const idle = { state: 'idle', cl: sample.cl, G: sample.G, shape: sample.shape, t: 0, d: 0.5, x: 0.5, Tc: tempAt(0.5), hum: 0.5, endT: 0 };
  const tiny = buildShape(newG());
  let g = idle, seedN = 0, ptr = false, lastKey = '', lastSay = -9;
  const say = s => { if (ui.status) ui.status.textContent = s; };
  const setAuto = on => { if (g.state === 'run') g.auto = on; if (ui.auto) { ui.auto.textContent = on ? 'Take control' : 'Let it drift'; ui.auto.setAttribute('aria-pressed', String(on)); } };
  const begin = auto => {
    seedN++; g = freshRun(reduce() ? 1000 + seedN * 7919 : (Math.random() * 1e9) | 0);
    lastKey = ''; lastSay = -9; setAuto(auto);
    say(auto ? 'Drifting on autopilot. Watch the habit change as the air does.' : 'Falling. Drag, use arrow keys, or A and D to steer.');
  };
  const rect = () => canvas.getBoundingClientRect();
  const aim = e => { const r = rect(); if (g.state === 'run') { g.tx = (e.clientX - r.left) / r.width; setAuto(false); } };
  canvas.addEventListener('pointerdown', e => {
    if (g.state === 'idle' || (g.state === 'end' && g.endT > 1.2)) { begin(false); return; }
    if (g.state !== 'run') return;
    ptr = true; try { canvas.setPointerCapture(e.pointerId); } catch (_) { } canvas.style.cursor = 'grabbing'; aim(e);
  });
  canvas.addEventListener('pointermove', e => { if (ptr || e.pointerType === 'mouse') aim(e); });
  const up = () => { ptr = false; canvas.style.cursor = ''; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  let vis = false; new IntersectionObserver(([en]) => { vis = en.isIntersecting; }).observe(canvas);
  const key = (e, v) => {
    if (!vis || g.state !== 'run' || e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target && e.target.tagName; if (tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT') return;
    const k = e.key.toLowerCase(); if (k === 'arrowleft' || k === 'a') keys.l = v; else if (k === 'arrowright' || k === 'd') keys.r = v; else return;
    keys.dir = keys.r - keys.l; if (keys.dir) setAuto(false); e.preventDefault();
  };
  window.addEventListener('keydown', e => key(e, 1)); window.addEventListener('keyup', e => key(e, 0));
  window.addEventListener('blur', () => { keys.l = keys.r = keys.dir = 0; });
  if (ui.start) ui.start.addEventListener('click', () => begin(false));
  if (ui.auto) ui.auto.addEventListener('click', () => { if (g.state !== 'run') begin(true); else setAuto(!g.auto); });

  stage(canvas, (c, w, h, t, dt) => {
    const L = layout(w, h);
    if (g.state === 'run') {
      if (reduce()) { g.auto = true; for (let i = 0; i < 12 && g.state === 'run'; i++) advance(g, 0.1, w, keys); }
      else advance(g, dt, w, keys);
      if (g.state === 'run' && g.G.last) {
        const k = g.G.last.k, hb = g.hum > 0.7 ? 'damp' : g.hum < 0.35 ? 'dry' : 'moderate', kk = k + hb;
        if (kk !== lastKey && g.t - lastSay > 1.8) {
          lastKey = kk; lastSay = g.t;
          say(`${toF(g.Tc)}°F, ${hb} air: ${k === 'plate' && hb === 'dry' ? 'slow faceted growth' : DO[k]}`);
        }
      }
      if (g.state === 'end') { setAuto(false); say(summary(g)); }
    } else if (g.state === 'idle') { if (dt) g.t += dt; }
    else if (g.state === 'end') g.endT = reduce() ? 2 : g.endT + dt;
    drawCloud(c, w, h, g, L);
    const fx = g.x * w, fy = L.fy;
    if (g.state !== 'end' || g.endT < 0.5) {
      const sh = g.state === 'idle' ? tiny : g.shape, rp = clamp(11 + 0.38 * sh.R, 12, 32);
      blob(c, fx, fy, 44, 44, '190,235,255', 0.5);
      drawFlake(c, sh, fx, fy, rp / Math.max(sh.R, 2), reduce() ? 0.3 : g.t * 0.25, 8);
    }
    drawScale(c, w, h, g, L);
    drawPanel(c, g, L);
    drawHint(c, w, h, g, L);
    if (g.state === 'end') drawEnd(c, w, h, g);
  });
}
