// Simulator: snow, sleet or freezing rain from a temperature profile.
import { stage, css, clamp, lerp, reduce } from './common.js';

/* ---------- 1. Snow, sleet or freezing rain ---------- */
export function precipType(Ta, Tg, D) {
  const melt = Ta <= 32 ? 0 : Ta < 38 ? 0.5 : 1;
  if (Tg <= 32) {
    if (!melt) return { k: 'snow', name: 'Snow', why: 'The whole column is at or below freezing, so the crystal reaches the ground intact.' };
    if (melt < 1) return { k: 'sleet', name: 'Sleet', why: 'A shallow warm layer only half melts the flake. The slushy pellet refreezes in the cold air below and bounces when it lands.' };
    if (D >= 2500) return { k: 'sleet', name: 'Sleet', why: 'The warm layer melts the flake into a raindrop, but the cold layer below is deep enough to refreeze it into an ice pellet.' };
    return { k: 'fzra', name: 'Freezing rain', why: 'The flake melts completely aloft. The cold layer at the ground is too shallow to refreeze the drop, so it freezes on contact and glazes everything.' };
  }
  if (melt) return { k: 'rain', name: 'Rain', why: 'Above-freezing air aloft and at the ground melts the snow on the way down.' };
  if (Tg <= 35) return { k: 'snow', name: 'Wet snow', why: 'Only the last few hundred feet are above freezing. Flakes start to melt but land as heavy, wet snow.' };
  if (Tg <= 40) return { k: 'mix', name: 'Rain and snow mix', why: 'A thin warm layer near the ground melts some flakes and not others. With dry air, evaporation can cool it enough for snow even in the upper 30s.' };
  return { k: 'rain', name: 'Rain', why: 'The surface layer is too warm and too deep for flakes to survive.' };
}

/* ---------- helpers ---------- */
const TAU = Math.PI * 2;
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const fmt = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function rrect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

// Monotone cubic through the profile knots, so the curve is smooth and never overshoots.
function pchip(xs, ys) {
  const n = xs.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else { const h0 = xs[i] - xs[i - 1], h1 = xs[i + 1] - xs[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
  }
  return x => {
    let i = 0; while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], s = (x - xs[i]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * ys[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * ys[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}

/* ---------- sprites (drawn once, 24 unit box centered on 0) ---------- */
let SP = null;
function mk(draw) {
  const s = document.createElement('canvas'); s.width = s.height = 56;
  const g = s.getContext('2d'); g.scale(56 / 24, 56 / 24); g.translate(12, 12); g.lineCap = 'round'; g.lineJoin = 'round';
  draw(g); return s;
}
function armsPath(g, R) {
  g.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3, ca = Math.cos(a), sa = Math.sin(a);
    g.moveTo(0, 0); g.lineTo(ca * R, sa * R);
    for (const [f, l] of [[0.4, 0.32], [0.68, 0.22]]) {
      const bx = ca * R * f, by = sa * R * f;
      for (const s of [-1, 1]) { const b = a + s * Math.PI / 3; g.moveTo(bx, by); g.lineTo(bx + Math.cos(b) * R * l, by + Math.sin(b) * R * l); }
    }
  }
}
function platePath(g, R) {
  g.beginPath();
  for (const rr of [0.62, 0.3]) for (let k = 0; k <= 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6, x = Math.cos(a) * R * rr, y = Math.sin(a) * R * rr; k ? g.lineTo(x, y) : g.moveTo(x, y); }
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; g.moveTo(Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3); g.lineTo(Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98); }
}
function dropPath(g, r) {
  g.beginPath(); g.moveTo(0, -r * 1.6); g.bezierCurveTo(r * 0.3, -r * 0.8, r, -r * 0.35, r, r * 0.35);
  g.arc(0, r * 0.35, r, 0, Math.PI, false); g.bezierCurveTo(-r, -r * 0.35, -r * 0.3, -r * 0.8, 0, -r * 1.6); g.closePath();
}
function initSprites() {
  if (SP) return;
  const EDGE = 'rgba(80,135,200,.9)';
  const flakeSprite = v => mk(g => {
    const R = 10.6;
    (v ? platePath : armsPath)(g, R); g.strokeStyle = EDGE; g.lineWidth = 3.1; g.stroke();
    if (v) { g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; k ? g.lineTo(Math.cos(a) * R * .62, Math.sin(a) * R * .62) : g.moveTo(Math.cos(a) * R * .62, Math.sin(a) * R * .62); } g.closePath(); g.fillStyle = 'rgba(235,246,255,.7)'; g.fill(); }
    (v ? platePath : armsPath)(g, R); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke();
  });
  const blob = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = 'rgba(205,230,252,.95)'; g.fill(); g.strokeStyle = 'rgba(80,135,200,.75)'; g.lineWidth = 0.8; g.stroke(); };
  const slA = mk(g => {
    armsPath(g, 9.5); g.strokeStyle = 'rgba(80,135,200,.7)'; g.lineWidth = 2.6; g.stroke(); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.2; g.stroke();
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; for (const [f, r] of [[0.4, 1.9], [0.72, 1.6], [0.98, 1.3]]) blob(g, Math.cos(a) * 9.5 * f, Math.sin(a) * 9.5 * f, r); }
    blob(g, 0, 0, 3.2);
  });
  const slB = mk(g => {
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 8.5, Math.sin(a) * 8.5); g.strokeStyle = EDGE; g.lineWidth = 2.8; g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.stroke(); }
    const gr = g.createRadialGradient(-1.5, -1.5, 0.5, 0, 0, 6); gr.addColorStop(0, '#f6fbff'); gr.addColorStop(1, '#a9d0f2');
    g.beginPath(); g.arc(0, 0, 5.6, 0, TAU); g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(60,115,185,.85)'; g.lineWidth = 0.9; g.stroke();
  });
  const drop = mk(g => {
    dropPath(g, 5.4); const gr = g.createRadialGradient(-1.6, 1, 0.5, 0, 1.5, 6.5); gr.addColorStop(0, '#cfeaff'); gr.addColorStop(1, '#3b86dc');
    g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(25,80,160,.9)'; g.lineWidth = 0.9; g.stroke();
    g.beginPath(); g.ellipse(-1.8, 1.4, 1, 1.9, 0.3, 0, TAU); g.fillStyle = 'rgba(255,255,255,.75)'; g.fill();
  });
  const sdrop = mk(g => {
    dropPath(g, 5.4); const gr = g.createRadialGradient(-1.6, 1, 0.5, 0, 1.5, 6.5); gr.addColorStop(0, '#e6fbff'); gr.addColorStop(1, '#2fb8ea');
    g.fillStyle = gr; g.fill(); g.strokeStyle = '#0f7fb0'; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.ellipse(-1.8, 1.4, 1, 1.9, 0.3, 0, TAU); g.fillStyle = 'rgba(255,255,255,.85)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(3.5, -6); g.lineTo(3.5, -3.5); g.moveTo(2.2, -4.7); g.lineTo(4.8, -4.7); g.stroke();
  });
  const frost = mk(g => {
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1;
    for (let k = 0; k < 10; k++) { const a = k * TAU / 10 + 0.2; g.beginPath(); g.moveTo(Math.cos(a) * 5.4, Math.sin(a) * 5.4); g.lineTo(Math.cos(a) * 7.4, Math.sin(a) * 7.4); g.stroke(); }
    const gr = g.createRadialGradient(-1.5, -1.5, 0.5, 0, 0, 6); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#8fc2ee');
    g.beginPath(); g.arc(0, 0, 5.4, 0, TAU); g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(55,110,180,.9)'; g.lineWidth = 0.9; g.stroke();
  });
  const pellet = mk(g => {
    const gr = g.createRadialGradient(-1.6, -1.6, 0.6, 0, 0, 6); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#d3e8fa'); gr.addColorStop(1, '#8fbbe6');
    g.beginPath(); g.arc(0, 0, 5.2, 0, TAU); g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(50,100,170,.95)'; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.arc(-1.6, -1.8, 1.2, 0, TAU); g.fillStyle = 'rgba(255,255,255,.95)'; g.fill();
  });
  SP = { fl: [flakeSprite(0), flakeSprite(1)], slA, slB, drop, sdrop, frost, pellet };
}
function spr(c, s, x, y, sz, rot, al) {
  c.globalAlpha = al;
  if (rot) { c.save(); c.translate(x, y); c.rotate(rot); c.drawImage(s, -sz / 2, -sz / 2, sz, sz); c.restore(); }
  else c.drawImage(s, x - sz / 2, y - sz / 2, sz, sz);
  c.globalAlpha = 1;
}
function drawMelt(c, x, y, sz, rot, m, al, v) {
  const u = clamp(m, 0, 1) * 3, i = Math.min(2, Math.floor(u)), f = u - i;
  const seq = [SP.fl[v], SP.slA, SP.slB, SP.drop];
  const rr = r => r * (1 - clamp(m * 1.6, 0, 1));
  spr(c, seq[i], x, y, sz, rr(rot), al);
  if (f > 0.01) spr(c, seq[i + 1], x, y, sz, rr(rot), al * f);
}

/* ---------- tree geometry (unit height) ---------- */
let TREE = null;
function buildTree() {
  if (TREE) return TREE;
  let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const segs = [];
  const br = (x, y, ang, len, wd, d) => {
    const x2 = x + Math.sin(ang) * len, y2 = y - Math.cos(ang) * len; segs.push([x, y, x2, y2, wd, d]);
    if (d >= 4) return;
    br(x2, y2, ang - 0.42 - rnd() * 0.3, len * 0.72, wd * 0.64, d + 1);
    br(x2, y2, ang + 0.4 + rnd() * 0.3, len * 0.7, wd * 0.64, d + 1);
    if (d === 1 || d === 2) br(x2, y2, ang + (rnd() - 0.5) * 0.3, len * 0.62, wd * 0.6, d + 1);
  };
  br(0, 0, 0, 0.3, 3.4, 0);
  TREE = [0, 1, 2, 3, 4].map(d => segs.filter(q => q[5] === d));
  return TREE;
}

/* ---------- scenery pieces ---------- */
function icicle(c, x, y, len, wd, a) {
  if (len < 1.5) return;
  c.beginPath(); c.moveTo(x - wd, y); c.lineTo(x + wd, y); c.lineTo(x + wd * 0.15, y + len); c.closePath();
  c.fillStyle = `rgba(215,244,255,${a})`; c.fill(); c.strokeStyle = `rgba(80,160,210,${a * 0.9})`; c.lineWidth = 0.8; c.stroke();
  c.beginPath(); c.moveTo(x - wd * 0.3, y + 1); c.lineTo(x, y + len * 0.7); c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 0.7; c.stroke();
}
function bez(x0, y0, x1, y1, x2, y2, t) { const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t; return [a * x0 + b * x1 + d * x2, a * y0 + b * y1 + d * y2]; }

function drawHouse(c, x, y, W, u, q, t) {
  const bh = W * 0.46, rh = W * 0.3, ov = W * 0.07, xm = x + W / 2;
  const roofY = xx => y - bh - rh * (1 - Math.abs(xx - xm) / (W / 2 + ov));
  // chimney
  const cx = x + W * 0.7; c.fillStyle = '#8a5a4a'; c.fillRect(cx, roofY(cx) - rh * 0.5, W * 0.1, rh * 0.8);
  // wall
  const wg = c.createLinearGradient(x, 0, x + W, 0); wg.addColorStop(0, '#ecdcc0'); wg.addColorStop(1, '#cdb897');
  c.fillStyle = wg; c.fillRect(x, y - bh, W, bh);
  // window and door
  const wx = x + W * 0.55, ww = W * 0.24, wy = y - bh * 0.78;
  const gl = c.createRadialGradient(wx + ww / 2, wy + ww / 2, 2, wx + ww / 2, wy + ww / 2, ww * 1.5); gl.addColorStop(0, 'rgba(255,215,130,.45)'); gl.addColorStop(1, 'rgba(255,215,130,0)');
  c.fillStyle = gl; c.fillRect(wx - ww, wy - ww, ww * 3, ww * 3);
  c.fillStyle = '#ffd98a'; c.fillRect(wx, wy, ww, ww * 0.9); c.strokeStyle = '#6a5240'; c.lineWidth = 1.2; c.strokeRect(wx, wy, ww, ww * 0.9);
  c.beginPath(); c.moveTo(wx + ww / 2, wy); c.lineTo(wx + ww / 2, wy + ww * 0.9); c.moveTo(wx, wy + ww * 0.45); c.lineTo(wx + ww, wy + ww * 0.45); c.stroke();
  c.fillStyle = '#7a4e3a'; c.fillRect(x + W * 0.14, y - bh * 0.62, W * 0.17, bh * 0.62);
  c.fillStyle = '#f0c36a'; c.beginPath(); c.arc(x + W * 0.28, y - bh * 0.3, 1.1, 0, TAU); c.fill();
  // roof
  c.beginPath(); c.moveTo(x - ov, y - bh); c.lineTo(xm, y - bh - rh); c.lineTo(x + W + ov, y - bh); c.closePath();
  const rg = c.createLinearGradient(0, y - bh - rh, 0, y - bh); rg.addColorStop(0, '#7f6372'); rg.addColorStop(1, '#5d4753');
  c.fillStyle = rg; c.fill();
  const L = [x - ov, y - bh], P = [xm, y - bh - rh], R = [x + W + ov, y - bh];
  const slab = (th, fill, top) => {
    c.beginPath(); c.moveTo(L[0] - 1, L[1] + 1); c.lineTo(P[0], P[1]); c.lineTo(R[0] + 1, R[1] + 1);
    c.lineTo(R[0] + 1, R[1] + 1 - th); c.lineTo(P[0], P[1] - th); c.lineTo(L[0] - 1, L[1] + 1 - th); c.closePath();
    c.fillStyle = fill; c.fill();
    if (top) { c.strokeStyle = top; c.lineWidth = Math.max(1, th * 0.45); c.lineJoin = 'round'; c.beginPath(); c.moveTo(L[0] - 1, L[1] - th); c.lineTo(P[0], P[1] - th); c.lineTo(R[0] + 1, R[1] - th); c.stroke(); }
  };
  // coatings
  if (q.S > 0.02) {
    const th = q.S * 8 * u; slab(th, q.wet ? '#e4edf6' : '#f7fbff', '#ffffff');
    c.fillStyle = '#f7fbff'; c.fillRect(cx - 1, roofY(cx) - rh * 0.5 - th * 0.8, W * 0.1 + 2, th * 0.8 + 1);
    c.fillRect(wx - 2, wy - th * 0.5, ww + 4, th * 0.5);
  }
  if (q.P > 0.02) {
    const th = q.P * 4.5 * u; slab(th, '#cfdae6', null);
    for (let i = 0; i < 16; i++) { const f = hash(i * 3.1) , xx = lerp(L[0] + 4, R[0] - 4, f), yy = roofY(xx) - hash(i) * th * 0.9; c.beginPath(); c.arc(xx, yy, 1.1 * u, 0, TAU); c.fillStyle = i % 2 ? '#f4f8fc' : '#aebfd2'; c.fill(); }
  }
  if (q.I > 0.02) {
    const th = q.I * 4 * u; slab(th, 'rgba(190,236,255,.7)', 'rgba(255,255,255,.9)');
    const n = Math.floor((W + 2 * ov) / (8 * u));
    for (let i = 0; i <= n; i++) { const xx = L[0] + 3 + i * (W + 2 * ov - 6) / n; icicle(c, xx, y - bh + 1, q.I * (6 + 9 * hash(i * 1.7)) * u, 1.5 * u, 0.9); }
  }
  if (q.W > 0.02) {
    c.beginPath(); c.moveTo(L[0], L[1]); c.lineTo(P[0], P[1]); c.lineTo(R[0], R[1]); c.closePath(); c.fillStyle = `rgba(20,35,70,${0.22 * q.W})`; c.fill();
    c.strokeStyle = `rgba(210,235,255,${0.5 * q.W})`; c.lineWidth = 1.2; c.beginPath(); c.moveTo(P[0] + 3, P[1] + 2); c.lineTo(R[0] - 4, R[1] - 1); c.stroke();
    for (let i = 0; i < 3; i++) {
      const ph = (t * 0.9 + i * 0.37) % 1, xx = L[0] + (0.2 + i * 0.3) * (W + 2 * ov);
      c.fillStyle = `rgba(100,170,235,${0.9 * (1 - ph * 0.6) * q.W})`; c.beginPath(); c.ellipse(xx, y - bh + 3 + ph * 16 * u, 1.1 * u, 1.8 * u, 0, 0, TAU); c.fill();
    }
  }
  return { rx: R[0], ry: R[1] };
}

function drawCar(c, x, y, W, u, q, t) {
  const H = W * 0.46, wr = W * 0.115, bt = -H * 0.56, bb = -wr * 0.7;
  const body = '#c0504d';
  rrect(c, x, y + bt, W, bb - bt, W * 0.07); c.fillStyle = body; c.fill();
  c.beginPath(); c.moveTo(x + W * 0.2, y + bt); c.lineTo(x + W * 0.32, y - H); c.lineTo(x + W * 0.68, y - H); c.lineTo(x + W * 0.82, y + bt); c.closePath(); c.fillStyle = body; c.fill();
  c.beginPath(); c.moveTo(x + W * 0.25, y + bt); c.lineTo(x + W * 0.35, y - H * 0.93); c.lineTo(x + W * 0.65, y - H * 0.93); c.lineTo(x + W * 0.77, y + bt); c.closePath(); c.fillStyle = 'rgba(175,210,235,.92)'; c.fill();
  c.beginPath(); c.moveTo(x + W * 0.5, y + bt); c.lineTo(x + W * 0.5, y - H * 0.93); c.strokeStyle = body; c.lineWidth = 2; c.stroke();
  for (const f of [0.22, 0.78]) {
    c.beginPath(); c.arc(x + W * f, y - wr, wr, 0, TAU); c.fillStyle = '#1f2630'; c.fill();
    c.beginPath(); c.arc(x + W * f, y - wr, wr * 0.48, 0, TAU); c.fillStyle = '#a3adb8'; c.fill();
  }
  c.fillStyle = '#ffe9a8'; c.fillRect(x + W - 3, y + bt + 2, 3, 3);
  if (q.S > 0.02) {
    const th = Math.max(1, q.S * 3.6 * u), col = q.wet ? '#e4edf6' : '#fff';
    c.fillStyle = col; rrect(c, x + W * 0.3, y - H - th + 1, W * 0.4, th + 1, th * 0.5); c.fill();
    rrect(c, x + W * 0.82, y + bt - th + 1, W * 0.17, th + 1, th * 0.5); c.fill();
    rrect(c, x + W * 0.01, y + bt - th + 1, W * 0.2, th + 1, th * 0.5); c.fill();
  }
  if (q.P > 0.02) {
    const th = Math.max(1, q.P * 2.6 * u); c.fillStyle = '#d3dde8';
    c.fillRect(x + W * 0.3, y - H - th + 1, W * 0.4, th + 1); c.fillRect(x + W * 0.82, y + bt - th + 1, W * 0.17, th + 1); c.fillRect(x + W * 0.01, y + bt - th + 1, W * 0.2, th + 1);
    for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(x + W * (0.32 + 0.36 * hash(i + 4)), y - H - th * hash(i), 1 * u, 0, TAU); c.fillStyle = '#f4f8fc'; c.fill(); }
  }
  if (q.I > 0.02) {
    c.beginPath(); c.moveTo(x, y + bb); c.lineTo(x, y + bt); c.lineTo(x + W * 0.2, y + bt); c.lineTo(x + W * 0.32, y - H); c.lineTo(x + W * 0.68, y - H); c.lineTo(x + W * 0.82, y + bt); c.lineTo(x + W, y + bt); c.lineTo(x + W, y + bb); c.closePath();
    c.fillStyle = `rgba(190,238,255,${0.3 * q.I})`; c.fill(); c.strokeStyle = `rgba(215,246,255,${0.9 * q.I})`; c.lineWidth = 1 + q.I * 2.2 * u; c.lineJoin = 'round'; c.stroke();
    c.strokeStyle = `rgba(255,255,255,${0.8 * q.I})`; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x + W * 0.38, y - H * 0.88); c.lineTo(x + W * 0.46, y + bt - 2); c.moveTo(x + W * 0.55, y - H * 0.88); c.lineTo(x + W * 0.62, y + bt - 2); c.stroke();
    for (let i = 0; i < 6; i++) icicle(c, x + W * (0.1 + i * 0.16), y + bb, q.I * (4 + 6 * hash(i + 9)) * u, 1.3 * u, 0.9);
  }
  if (q.W > 0.02) {
    c.strokeStyle = `rgba(255,255,255,${0.5 * q.W})`; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x + W * 0.06, y + bt + 3); c.lineTo(x + W * 0.94, y + bt + 3); c.stroke();
    c.strokeStyle = `rgba(90,150,215,${0.6 * q.W})`; c.lineWidth = 1; c.beginPath();
    for (let i = 0; i < 3; i++) { const xx = x + W * (0.36 + i * 0.12); c.moveTo(xx, y - H * 0.86); c.lineTo(xx - 2, y - H * 0.86 + 8 + i * 2); }
    c.stroke();
  }
}

function drawPole(c, x, y, ph, u, q) {
  c.fillStyle = '#6d5645'; c.fillRect(x - 2 * u, y - ph, 4 * u, ph);
  c.fillRect(x - 11 * u, y - ph + 5 * u, 22 * u, 3 * u);
  c.fillStyle = '#c9d4de'; for (const dx of [-9, 9]) c.fillRect(x + dx * u - 1, y - ph + 1 * u, 2, 5 * u);
  if (q.S > 0.02) { c.fillStyle = '#fff'; c.fillRect(x - 11 * u, y - ph + 5 * u - q.S * 2 * u, 22 * u, q.S * 2 * u); }
  if (q.I > 0.02) { c.fillStyle = `rgba(200,240,255,${0.7 * q.I})`; c.fillRect(x - 12 * u, y - ph + 4 * u, 24 * u, 5 * u); }
}

function drawWires(c, ui, px, py, hx, hy, u, q, t) {
  const sag = (16 + q.I * 7) * u;
  for (const [dx, dy, off] of [[-9, 0, 0], [9, 0, 7]]) {
    const x0 = px + dx * u, y0 = py + dy, x2 = hx, y2 = hy + off * u * 0.5, x1 = (x0 + x2) / 2, y1 = Math.max(y0, y2) + sag * 2 - off * 0.3;
    const path = () => { c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x1, y1, x2, y2); };
    if (q.S > 0.02) { path(); c.strokeStyle = '#fff'; c.lineWidth = 1.5 + q.S * 3 * u; c.translate(0, -1); c.stroke(); c.translate(0, 1); }
    if (q.I > 0.02) { path(); c.strokeStyle = `rgba(195,238,255,${0.85 * q.I})`; c.lineWidth = 2 + q.I * 8 * u; c.stroke(); path(); c.strokeStyle = 'rgba(80,160,210,.7)'; c.lineWidth = 0.8; c.translate(0, q.I * 2.5 * u); c.stroke(); c.translate(0, -q.I * 2.5 * u); }
    path(); c.strokeStyle = ui.ink; c.globalAlpha = 0.85; c.lineWidth = 1.2; c.stroke(); c.globalAlpha = 1;
    if (q.I > 0.02 && off === 0) {
      for (let i = 1; i < 10; i++) { const [xx, yy] = bez(x0, y0, x1, y1, x2, y2, i / 10); icicle(c, xx, yy + q.I * 2.5 * u, q.I * (4 + 9 * hash(i * 2.3)) * u, 1.4 * u, 0.9); }
    }
    if (q.W > 0.02 && off === 0) {
      for (let i = 1; i < 6; i++) { const [xx, yy] = bez(x0, y0, x1, y1, x2, y2, i / 6.3), ph = (t * 0.7 + hash(i)) % 1; c.fillStyle = `rgba(110,175,235,${0.85 * q.W * (1 - ph * 0.5)})`; c.beginPath(); c.ellipse(xx, yy + 2 + ph * 9 * u, 1 * u, 1.6 * u, 0, 0, TAU); c.fill(); }
    }
  }
}

function drawTree(c, x, y, H, u, q, t) {
  const T = buildTree(), wood = '#6e5440';
  const stroke = (col, extra, dy, alpha) => {
    for (let d = 0; d < 5; d++) {
      c.beginPath();
      for (const s of T[d]) { c.moveTo(x + s[0] * H, y + s[1] * H + dy); c.lineTo(x + s[2] * H, y + s[3] * H + dy); }
      c.lineWidth = Math.max(0.8, T[d][0][4] * u * 0.62 + extra); c.strokeStyle = col; c.globalAlpha = alpha; c.stroke();
    }
    c.globalAlpha = 1;
  };
  c.lineCap = 'round';
  if (q.W > 0.02) { stroke('#3d2f26', 0, 0, 1); } else stroke(wood, 0, 0, 1);
  if (q.S > 0.02) stroke(q.wet ? '#e4edf6' : '#ffffff', q.S * 1.6 * u, -q.S * 1.1 * u, 0.96);
  if (q.P > 0.02) stroke('#d3dde8', q.P * 0.9 * u, -q.P * 0.6 * u, 0.9);
  if (q.I > 0.02) {
    stroke('rgba(195,238,255,1)', q.I * 5 * u, 0, 0.65 * q.I + 0.2);
    stroke('rgba(255,255,255,1)', 0, -0.5, 0.7 * q.I);
    T[4].forEach((s, i) => { if (i % 2 === 0) icicle(c, x + s[2] * H, y + s[3] * H + q.I * 1.5 * u, q.I * (4 + 7 * hash(i)) * u, 1.2 * u, 0.9); });
  }
  if (q.W > 0.02) {
    T[4].forEach((s, i) => { if (i % 3 === 0) { const ph = (t * 0.6 + hash(i)) % 1; c.fillStyle = `rgba(110,175,235,${0.85 * q.W * (1 - ph * 0.6)})`; c.beginPath(); c.ellipse(x + s[2] * H, y + s[3] * H + 2 + ph * 10 * u, 1 * u, 1.6 * u, 0, 0, TAU); c.fill(); } });
  }
}

/* ---------- UI bits ---------- */
function pill(c, ui, text, x, y, align, o = {}) {
  const sub = o.sub || '';
  c.font = `700 12px ${ui.body}`; const w1 = c.measureText(text).width;
  c.font = `500 12px ${ui.body}`; const w2 = sub ? c.measureText(sub).width : 0;
  const pw = Math.max(w1, w2) + 14, ph = sub ? 34 : 20;
  const lx = align === 'r' ? x - pw : align === 'c' ? x - pw / 2 : x, ty = y - ph / 2;
  rrect(c, lx, ty, pw, ph, 7); c.globalAlpha = o.alpha || 0.88; c.fillStyle = ui.card; c.fill(); c.globalAlpha = 1;
  c.lineWidth = 1; c.strokeStyle = o.tint || ui.line; c.stroke();
  c.textBaseline = 'middle'; c.textAlign = 'left';
  c.font = `700 12px ${ui.body}`; c.fillStyle = o.color || ui.ink; c.fillText(text, lx + 7, sub ? ty + 10.5 : y + 0.5);
  if (sub) { c.font = `500 12px ${ui.body}`; c.fillStyle = ui.muted; c.fillText(sub, lx + 7, ty + 25); }
  return { x: lx, w: pw };
}
function fitText(c, ui, variants, maxW) {
  c.font = `700 12px ${ui.body}`;
  for (const v of variants) if (c.measureText(v).width + 14 <= maxW) return v;
  return variants[variants.length - 1];
}

/* ---------- main ---------- */
export function profileSim(canvas, get) {
  initSprites();
  const NP = 150;
  const parts = Array.from({ length: NP }, () => ({ x: Math.random(), ft: 100 + Math.random() * 9850, a: Math.random() * TAU, sp: 0.8 + Math.random() * 0.4, ph: Math.random() * TAU, r: Math.random(), v: Math.random() < 0.5 ? 0 : 1 }));
  const dots = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random() }));
  const T = new Float32Array(101), PM = new Float32Array(101), RF = new Float32Array(101);
  let key = '', acc = 0.45;

  stage(canvas, (c, w, h, t, dt) => {
    const { Ta, Tg, D } = get(); const res = precipType(Ta, Tg, D);
    const kk = Ta + '|' + Tg + '|' + D; if (kk !== key) { key = kk; acc = 0.45; }
    const still = dt === 0;
    if (!still) acc += (1 - acc) * 0.045 * dt;
    const A = still ? 0.92 : acc;
    const ui = { body: css('--body'), ink: css('--ink'), muted: css('--muted'), line: css('--line'), card: css('--card'), accent: css('--accent'), earth: css('--earth') };

    // layout
    const cw = clamp(Math.round(w * 0.4), 132, 252), sx = cw + 6, sw = w - sx - 4;
    const u = clamp(sw / 250, 0.75, 1.35);
    const gy = h - 48, ytop = 44, py = ft => gy - ft / 10000 * (gy - ytop);
    const pl = 34, pr = cw - 10, Tmin = 4, Tmax = 52, tx = Tk => pl + (Tk - Tmin) / (Tmax - Tmin) * (pr - pl);

    // profile (same knots as before, smoothed)
    const xs = [0, D, D + 1250, D + 2500, 10000];
    const ys = [Tg, Ta > 32 ? (Tg <= 32 ? 32 : (Tg + Ta) / 2) : (Tg + Ta) / 2, Ta, Ta > 32 ? 32 : Ta - 3, 8];
    const prof = pchip(xs, ys);
    for (let i = 0; i <= 100; i++) T[i] = prof(i * 100);
    // melt and refreeze progress along the fall
    let total = 0; for (let i = 0; i <= 100; i++) total += Math.max(0, T[i] - 32);
    let ac = 0, seenWarm = false, totC = 0;
    for (let i = 100; i >= 0; i--) { if (T[i] > 32) seenWarm = true; else if (seenWarm) totC += 32 - T[i]; }
    let cc = 0; seenWarm = false;
    for (let i = 100; i >= 0; i--) {
      const ex = Math.max(0, T[i] - 32);
      PM[i] = total > 0 ? Math.min(1, (ac + ex * 0.5) / total) : 0; ac += ex;
      if (T[i] > 32) seenWarm = true;
      else if (seenWarm) { const e = 32 - T[i]; RF[i] = totC > 0 ? Math.min(1, 1.15 * (cc + e * 0.5) / totC) : 0; cc += e; }
      if (T[i] > 32 || !seenWarm) RF[i] = 0;
    }
    // crossings and layers
    const cr = [];
    for (let i = 0; i < 100; i++) { const s0 = T[i] - 32, s1 = T[i + 1] - 32; if ((s0 > 0) !== (s1 > 0)) cr.push((i + (s1 === s0 ? 0 : -s0 / (s1 - s0))) * 100); }
    const edges = [0, ...cr, 10000], runs = [];
    for (let i = 0; i < edges.length - 1; i++) {
      const a = edges[i], b = edges[i + 1], mid = (a + b) / 2; let mx = -99;
      for (let f = a; f <= b; f += 100) mx = Math.max(mx, prof(Math.min(f, 10000)));
      runs.push({ a, b, warm: prof(mid) > 32, max: mx });
    }

    // ---- background ----
    c.clearRect(0, 0, w, h);
    const sky = c.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, css('--sky1')); sky.addColorStop(1, css('--sky2'));
    c.fillStyle = sky; c.fillRect(0, 0, w, h);
    // temperature heat bands (red where above 32, blue where below)
    const hg = c.createLinearGradient(0, ytop, 0, gy);
    for (let i = 100; i >= 0; i -= 2) {
      const Tm = T[i];
      hg.addColorStop((100 - i) / 100, Tm > 32 ? `rgba(255,95,75,${clamp(0.12 + (Tm - 32) * 0.014, 0, 0.36)})` : `rgba(70,140,255,${clamp(0.05 + (32 - Tm) * 0.006, 0, 0.2)})`);
    }
    c.fillStyle = hg; c.fillRect(0, ytop, w, gy - ytop);

    // ---- scene (clipped) ----
    c.save(); c.beginPath(); c.rect(sx, 0, sw + 4, h); c.clip();
    // cloud deck
    {
      const cy = ytop - 6, n = Math.ceil(sw / 44) + 2;
      const puffs = []; for (let i = 0; i < n; i++) puffs.push([sx - 10 + i * (sw + 20) / (n - 1) + Math.sin(t * 0.25 + i) * 3, cy + 4 * Math.sin(i * 1.7) + Math.sin(t * 0.3 + i * 2) * 1.2, (21 + 8 * hash(i + 2)) * u]);
      c.fillStyle = '#8fa4bd'; for (const [x, y, r] of puffs) { c.beginPath(); c.arc(x, y + 6, r, 0, TAU); c.fill(); }
      c.fillStyle = '#d2deea'; for (const [x, y, r] of puffs) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
      c.fillStyle = 'rgba(248,252,255,.85)'; for (const [x, y, r] of puffs) { c.beginPath(); c.arc(x - 2, y - 5, r * 0.75, 0, TAU); c.fill(); }
    }
    // ground back
    c.fillStyle = ui.earth; c.fillRect(sx, gy, sw + 4, h - gy);
    const gg = c.createLinearGradient(0, gy, 0, h); gg.addColorStop(0, 'rgba(0,0,0,0)'); gg.addColorStop(1, 'rgba(0,0,0,.3)'); c.fillStyle = gg; c.fillRect(sx, gy, sw + 4, h - gy);
    c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(sx, gy, sw + 4, 1.5);

    // coating weights
    const k = res.k, wet = res.name === 'Wet snow';
    const act = { S: 0, P: 0, I: 0, W: 0 };
    if (k === 'snow') { act.S = 1; if (wet) act.W = 0.3; } else if (k === 'mix') { act.S = 0.5; act.W = 0.7; } else if (k === 'sleet') act.P = 1; else if (k === 'fzra') act.I = 1; else act.W = 1;
    const q = { S: act.S * A, P: act.P * A, I: act.I * Math.min(1, 0.35 + A * 0.9), W: act.W * (k === 'snow' ? 1 : Math.min(1, A + 0.3)), wet };

    // objects
    const houseW = clamp(sw * 0.34, 62, 120), houseX = sx + 6;
    const carW = clamp(sw * 0.2, 38, 64), carX = houseX + houseW + 8 + sw * 0.03;
    const treeX = sx + sw * 0.77, poleX = sx + sw - 14 * u, treeH = 62 * u;
    const poleH = Math.max(houseW * 0.76 + 14 * u, 70 * u);
    drawPole(c, poleX, gy, poleH, u, q);
    drawTree(c, treeX, gy, treeH, u, q, t);
    drawCar(c, carX, gy, carW, u, q, t);
    const hs = drawHouse(c, houseX, gy, houseW, u, q, t);
    drawWires(c, ui, poleX, gy - poleH + 6 * u, hs.rx, hs.ry, u, q, t);

    if (q.I > 0.05) {
      const spots = [[hs.rx - (hs.rx - poleX) * 0.35, hs.ry + 10 * u], [treeX - 8 * u, gy - treeH * 0.7], [treeX + 9 * u, gy - treeH * 0.85], [carX + carW * 0.5, gy - carW * 0.46], [houseX + houseW * 0.3, gy - houseW * 0.62], [poleX - 30 * u, gy - poleH + 22 * u], [carX + carW * 0.9, gy - carW * 0.26], [treeX, gy - treeH * 0.5]];
      spots.forEach(([gx, gyy], i) => {
        const a = Math.max(0, Math.sin(t * 2.2 + i * 1.7)), r = (3 + 4 * a) * u;
        c.strokeStyle = `rgba(255,255,255,${0.35 + 0.65 * a})`; c.lineWidth = 1.3; c.beginPath(); c.moveTo(gx - r, gyy); c.lineTo(gx + r, gyy); c.moveTo(gx, gyy - r); c.lineTo(gx, gyy + r); c.stroke();
      });
    }
    // particles
    const ps = clamp(sw / 14, 13, 20), npart = clamp(Math.round(sw / 3.3), 70, NP);
    for (let i = 0; i < npart; i++) {
      const p = parts[i];
      const fi = clamp(p.ft / 100, 0, 100), i0 = Math.floor(fi), i1 = Math.min(100, i0 + 1), f = fi - i0;
      const pm = lerp(PM[i0], PM[i1], f), rf = lerp(RF[i0], RF[i1], f);
      let fm;
      if (k === 'snow') fm = wet ? 0.4 : 0; else if (k === 'mix') fm = p.r < 0.5 ? 1 : 0.3; else if (k === 'rain') fm = 1;
      else if (k === 'sleet') fm = Ta < 38 ? 0.5 : 1; else fm = 1;
      const m = fm * pm;
      const liquid = m > 0.85 && !(k === 'sleet' && rf > 0.3);
      const v = lerp(620, 1500, clamp((m - 0.4) / 0.5, 0, 1)) * p.sp * (rf > 0 && k === 'sleet' ? 0.95 : 1);
      if (!still) { p.ft -= v * dt; p.a += dt * 0.8 * (p.sp - 0.7); }
      const y = py(p.ft);
      if (p.ft <= 0) { p.ft = 9700 + Math.random() * 260; p.x = Math.random(); p.r = Math.random(); p.v = Math.random() < 0.5 ? 0 : 1; p.a = Math.random() * TAU; continue; }
      const x = sx + 6 + p.x * (sw - 12) + Math.sin(t * 1.2 + p.ph) * 4 * (1 - clamp(m * 1.3, 0, 1));
      const al = clamp((9950 - p.ft) / 350, 0, 1);
      const sz = ps * (wet && m > 0.2 ? 1.12 : 1);
      if (k === 'sleet' && rf > 0.02) {
        if (fm >= 1) {
          const s = rf * 2; if (s < 1) { spr(c, SP.drop, x, y, sz, 0, al); spr(c, SP.frost, x, y, sz, 0, al * s); } else { spr(c, SP.frost, x, y, sz, 0, al); spr(c, SP.pellet, x, y, sz, 0, al * (s - 1)); }
        } else { drawMelt(c, x, y, sz, p.a, m, al, p.v); spr(c, SP.pellet, x, y, sz, 0, al * clamp(rf * 1.2, 0, 1)); }
      } else if (k === 'fzra' && rf > 0.02) {
        spr(c, SP.drop, x, y, sz, 0, al); spr(c, SP.sdrop, x, y, sz, 0, al * clamp(rf * 4, 0, 1));
      } else drawMelt(c, x, y, sz, p.a, m, al, p.v);
      if (liquid && p.ft < 9300) { c.strokeStyle = 'rgba(130,190,245,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y - ps * 0.42); c.lineTo(x, y - ps * 0.42 - ps * 0.7); c.stroke(); }
    }

    // ground front: piles
    const bump = (xx, ph) => 0.78 + 0.22 * Math.sin(xx * 0.045 + ph) + 0.1 * Math.sin(xx * 0.13 + ph * 2);
    if (q.S > 0.02) {
      const th = q.S * 9 * u, patchy = k === 'mix';
      c.beginPath(); c.moveTo(sx, gy + 4);
      for (let xx = 0; xx <= sw + 4; xx += 5) { let tt = th * bump(xx, 1.3); if (patchy) tt = Math.max(0, tt * (Math.sin(xx * 0.05) + 0.35)); c.lineTo(sx + xx, gy + 1 - tt); }
      c.lineTo(sx + sw + 4, gy + 4); c.closePath();
      const sg = c.createLinearGradient(0, gy - th, 0, gy + 4); sg.addColorStop(0, wet ? '#e9f1f8' : '#ffffff'); sg.addColorStop(1, wet ? '#bfd0e2' : '#d6e4f2');
      c.fillStyle = sg; c.fill();
    }
    if (q.P > 0.02) {
      const th = q.P * 6 * u;
      c.beginPath(); c.moveTo(sx, gy + 4); for (let xx = 0; xx <= sw + 4; xx += 5) c.lineTo(sx + xx, gy + 1 - th * bump(xx, 2.1)); c.lineTo(sx + sw + 4, gy + 4); c.closePath(); c.fillStyle = '#c9d6e4'; c.fill();
      const nd = Math.round(dots.length * clamp(sw / 440, 0.5, 1));
      for (let i = 0; i < nd; i++) { const d = dots[i], xx = d.x * (sw + 4), yy = gy + 2.5 - d.y * th * bump(xx, 2.1); c.beginPath(); c.arc(sx + xx, yy, 1.5 * u, 0, TAU); c.fillStyle = i % 3 ? '#f2f7fc' : '#a9bdd2'; c.fill(); }
    }
    if (q.I > 0.02) {
      const th = q.I * 3 * u;
      c.fillStyle = `rgba(190,236,255,${0.55 + 0.25 * q.I})`; c.fillRect(sx, gy + 1 - th, sw + 4, th + 3);
      c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(sx, gy + 1 - th, sw + 4, 1);
      for (let i = 0; i < 7; i++) { const ph = Math.sin(t * 2 + i * 1.9) * 0.5 + 0.5, xx = sx + (hash(i + 20) * (sw - 20)) + 6; c.strokeStyle = `rgba(255,255,255,${0.3 + 0.6 * ph})`; c.lineWidth = 1.2; c.beginPath(); c.moveTo(xx, gy + 2); c.lineTo(xx + 7 * u, gy + 2); c.stroke(); }
    }
    // puddles
    if (q.W > 0.02) {
      for (let i = 0; i < 3; i++) {
        const cxp = sx + sw * (0.2 + i * 0.3 + 0.05 * hash(i)), pw = (14 + 20 * hash(i + 5)) * u * Math.min(1, q.W * 1.1 + 0.2), pyy = gy + 12 + i * 3;
        c.beginPath(); c.ellipse(cxp, pyy, pw, 3.4, 0, 0, TAU); c.fillStyle = 'rgba(105,165,230,.7)'; c.fill();
        c.strokeStyle = 'rgba(235,246,255,.7)'; c.lineWidth = 1; c.beginPath(); c.ellipse(cxp - pw * 0.15, pyy - 0.6, pw * 0.6, 1.5, 0, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      }
    }
    // pellet hoppers
    if (act.P > 0) {
      const th = q.P * 6 * u, n = Math.round(Math.min(14, sw / 22) * act.P);
      for (let i = 0; i < n; i++) {
        const ph = t * 1.15 + i * 0.37, cy = Math.floor(ph), uu = ph - cy, x = sx + 8 + hash(cy * 13 + i * 7) * (sw - 16);
        const hh = uu < 0.6 ? Math.sin(Math.PI * uu / 0.6) * 16 * u : Math.sin(Math.PI * (uu - 0.6) / 0.4) * 5 * u;
        spr(c, SP.pellet, x, gy - th - 3 - hh, ps * 0.6, 0, 1);
      }
    }
    // splashes
    if (act.W > 0) {
      const n = Math.round(Math.min(14, sw / 20) * act.W);
      for (let i = 0; i < n; i++) {
        const ph = t * 1.5 + i * 0.31, cy = Math.floor(ph), uu = ph - cy, x = sx + 8 + hash(cy * 17 + i * 5) * (sw - 16), yy = gy + 5;
        c.strokeStyle = `rgba(190,225,250,${0.9 * (1 - uu)})`; c.lineWidth = 1.1; c.beginPath(); c.ellipse(x, yy, 2 + uu * 8 * u, 1 + uu * 2.4 * u, 0, 0, TAU); c.stroke();
        if (uu < 0.5) for (const s of [-1, 0, 1]) { const dy = Math.sin(Math.PI * uu / 0.5) * 7 * u; c.fillStyle = `rgba(150,200,245,${0.9 * (1 - uu * 1.6)})`; c.beginPath(); c.arc(x + s * uu * 12 * u, yy - dy, 1.1, 0, TAU); c.fill(); }
      }
    }
    // freeze-on-contact flashes
    if (act.I > 0) {
      const n = Math.round(Math.min(12, sw / 24));
      for (let i = 0; i < n; i++) {
        const ph = t * 1.1 + i * 0.29, cy = Math.floor(ph), uu = ph - cy, x = sx + 8 + hash(cy * 11 + i * 3) * (sw - 16), r = (2 + uu * 5) * u;
        c.strokeStyle = `rgba(255,255,255,${0.95 * (1 - uu)})`; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - r, gy + 2); c.lineTo(x + r, gy + 2); c.moveTo(x, gy + 2 - r); c.lineTo(x, gy + 2 + r * 0.5); c.stroke();
      }
    }

    if (q.I > 0.05) {
      const lab = fitText(c, ui, ['Ice coats everything it touches', 'Ice coats everything', 'Clear ice'], sw - 12);
      pill(c, ui, lab, sx + sw / 2, gy + 26, 'c', { tint: 'rgba(80,160,210,.9)', alpha: 0.92 });
    }
    // cloud label
    pill(c, ui, 'Snow forms here', sx + sw / 2, 24, 'c', { alpha: 0.9 });
    c.restore();

    // ---- chart panel ----
    rrect(c, 4, 4, cw - 2, h - 8, 12); c.globalAlpha = 0.82; c.fillStyle = ui.card; c.fill(); c.globalAlpha = 1; c.strokeStyle = ui.line; c.lineWidth = 1; c.stroke();
    c.font = `700 12px ${ui.body}`; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillStyle = ui.ink; c.fillText('Altitude (ft)', 12, 18);
    c.font = `500 12px ${ui.body}`; c.textAlign = 'right';
    for (let ft = 0; ft <= 10000; ft += 2000) {
      const y = py(ft); c.strokeStyle = ui.line; c.globalAlpha = 0.8; c.lineWidth = 1; c.beginPath(); c.moveTo(pl, y); c.lineTo(pr, y); c.stroke(); c.globalAlpha = 1;
      c.fillStyle = ui.muted; c.fillText(ft ? ft / 1000 + 'k' : '0', pl - 5, y);
    }
    // temperature ticks
    const x32 = tx(32); c.textAlign = 'center';
    const used = [[x32 - 9, x32 + 9]];
    c.strokeStyle = ui.line; c.globalAlpha = 0.8; c.lineWidth = 1;
    const ticks = [32, 10, 20, 40, 50];
    for (const tk of ticks) {
      const xt = tx(tk), half = String(tk).length * 3.6 + 3;
      if (tk !== 32 && used.some(r => xt + half > r[0] && xt - half < r[1])) continue;
      if (tk !== 32) used.push([xt - half, xt + half]);
      c.beginPath(); c.moveTo(xt, ytop); c.lineTo(xt, gy + 4); c.stroke();
    }
    c.globalAlpha = 1;
    for (const tk of ticks) {
      const xt = tx(tk);
      if (tk === 32) { c.font = `700 12px ${ui.body}`; c.fillStyle = ui.accent; } else { if (!used.some(r => Math.abs((r[0] + r[1]) / 2 - xt) < 0.5)) continue; c.font = `500 12px ${ui.body}`; c.fillStyle = ui.muted; }
      c.fillText(String(tk), xt, gy + 14);
    }
    c.font = `500 12px ${ui.body}`; c.fillStyle = ui.muted; c.fillText(c.measureText('Temperature (°F)').width < cw - 24 ? 'Temperature (°F)' : '°F', (pl + pr) / 2, gy + 32);
    // fills
    const warmPoly = (clampFn, g, c0, c1) => {
      c.beginPath(); for (let i = 0; i <= 100; i++) { const x = clampFn(tx(T[i]), x32), y = py(i * 100); i ? c.lineTo(x, y) : c.moveTo(x, y); }
      for (let i = 100; i >= 0; i--) c.lineTo(x32, py(i * 100)); c.closePath();
      const gr = c.createLinearGradient(x32, 0, g, 0); gr.addColorStop(0, c0); gr.addColorStop(1, c1); c.fillStyle = gr; c.fill();
    };
    warmPoly(Math.max, tx(Tmax), 'rgba(255,120,90,.30)', 'rgba(230,50,50,.72)');
    warmPoly(Math.min, tx(Tmin), 'rgba(90,160,255,.28)', 'rgba(35,95,225,.68)');
    // 32 line (emphasized)
    c.strokeStyle = ui.accent; c.lineWidth = 2; c.beginPath(); c.moveTo(x32, ytop - 3); c.lineTo(x32, gy); c.stroke();
    // curve
    const cg = c.createLinearGradient(tx(Tmin), 0, tx(Tmax), 0), s32 = (x32 - tx(Tmin)) / (tx(Tmax) - tx(Tmin));
    cg.addColorStop(0, '#3f8cf0'); cg.addColorStop(Math.max(0, s32 - 0.001), '#3f8cf0'); cg.addColorStop(Math.min(1, s32 + 0.001), '#ee4a3f'); cg.addColorStop(1, '#ee4a3f');
    c.strokeStyle = cg; c.lineWidth = 3; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath();
    for (let i = 0; i <= 100; i++) { const x = tx(T[i]), y = py(i * 100); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
    // key dots and tags
    const keyPts = [[Tg, 0], [Ta, D + 1250]];
    for (const [Tk, ft] of keyPts) {
      const x = tx(Tk), y = py(ft);
      c.beginPath(); c.arc(x, y, 4, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2; c.strokeStyle = Tk > 32 ? '#ee4a3f' : '#3f8cf0'; c.stroke();
    }
    for (const [Tk, ft] of keyPts) {
      const x = tx(Tk), y = py(ft), txt = `${Tk}°F`; c.font = `700 12px ${ui.body}`;
      const tw = c.measureText(txt).width + 14;
      const cxp = clamp(x, 8 + tw / 2, cw - 8 - tw / 2), up = ft === 0 ? y - 16 : y - 15;
      pill(c, ui, txt, cxp, up, 'c', { tint: Tk > 32 ? '#ee4a3f' : '#3f8cf0', alpha: 0.92 });
    }
    // 32 label pill at top
    pill(c, ui, '32°F', clamp(x32, 8 + 20, cw - 28), ytop - 11, 'c', { tint: ui.accent, color: ui.accent, alpha: 0.95 });

    // ---- freezing lines and layer labels (across both parts) ----
    c.save(); c.setLineDash([5, 4]); c.strokeStyle = ui.accent; c.lineWidth = 1.4; c.globalAlpha = 0.85;
    for (const f of cr) { const y = py(f); c.beginPath(); c.moveTo(sx, y); c.lineTo(w - 4, y); c.stroke(); }
    c.restore();
    const fz = '32°F';
    for (const f of cr) pill(c, ui, fz, sx + 8, py(f), 'l', { tint: ui.accent, color: ui.accent, alpha: 0.92 });

    // layer labels
    const hasWarm = runs.some(r => r.warm);
    const cloudBot = ytop + 30;
    for (const r of runs) {
      const hpx = py(r.a) - py(r.b);
      if (hpx < 13) continue;
      const touchesG = r.a < 1, touchesT = r.b > 9999;
      let names, sub = '';
      if (r.warm) {
        if (touchesG && Ta > 32) names = ['Warm air all the way down', 'Warm all the way down', 'Warm air'];
        else if (touchesG) names = ['Melting layer at the ground', 'Melting layer', 'Warm layer'];
        else names = ['Melting layer', 'Warm layer'];
        sub = `up to ${Math.round(r.max)}°F`;
      } else if (touchesG && hasWarm) {
        names = res.k === 'sleet' ? ['Refreezing layer', 'Refreezing'] : ['Cold layer at the ground', 'Cold at the ground', 'Cold layer'];
        sub = `${fmt(r.b / 50 * 50)} ft deep`;
      } else if (touchesG && touchesT) { names = ['Below freezing all the way', 'Below freezing']; sub = 'Flakes stay frozen'; }
      else { names = ['Cold layer aloft', 'Cold aloft']; sub = 'Snow stays frozen'; }
      const avail = sw - 16 - 50;
      const name = fitText(c, ui, names, avail);
      const withSub = hpx >= 40;
      let y = py((r.a + r.b) / 2); y = clamp(y, cloudBot + (withSub ? 20 : 12), gy - (withSub ? 22 : 12));
      pill(c, ui, name, w - 8, y, 'r', { sub: withSub ? sub : '', tint: r.warm ? 'rgba(238,74,63,.8)' : 'rgba(63,140,240,.8)' });
    }
  });
}
