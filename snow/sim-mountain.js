// Simulator: orographic snow over a Pacific Northwest (Cascades style) cross section.
import { stage, css, clamp, lerp } from './common.js';

/* ---------- helpers ---------- */
const ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const gs = (u, m, s, p = 2) => Math.exp(-Math.pow(Math.abs(u - m) / s, p));
const fmt = n => Math.round(n).toLocaleString('en-US');
function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function rgb(s) {
  s = (s || '#808080').trim();
  if (s[0] === '#') {
    if (s.length === 4) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  }
  const m = s.match(/[\d.]+/g) || [128, 128, 128];
  return [+m[0], +m[1], +m[2]];
}
const mixc = (a, b, t, al = 1) => `rgba(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)},${al})`;
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
}
function makeCanvas(W, h, dpr) {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(W * dpr); cv.height = Math.ceil(h * dpr);
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [cv, x];
}
const noise = i => 0.5 + 0.5 * Math.sin(i * 0.21 + 1.3) * Math.sin(i * 0.077 + 0.4);

/* ---------- terrain in feet, as a function of u = 0..1 across the plot ---------- */
function baseFt(u) {
  let e = 60 + 140 * ss(0.15, 0.3, u);
  e += 1700 * gs(u, 0.40, 0.08) + 1100 * gs(u, 0.31, 0.05) + 900 * gs(u, 0.5, 0.06);
  e += 1700 * ss(0.74, 0.9, u);
  return e;
}
const mainShape = u => (u < 0.58 ? gs(u, 0.58, 0.22, 1.7) : gs(u, 0.58, 0.13, 1.8)) + 0.07 * gs(u, 0.49, 0.025);
const roughFt = u => 260 * Math.sin(u * 47 + 1.3) + 170 * Math.sin(u * 113 + 0.4) + 90 * Math.sin(u * 251);
const ridgeA = u => (3200 + 5200 * gs(u, 0.55, 0.25) + 600 * Math.sin(u * 29 + 2) + 400 * Math.sin(u * 71)) * ss(0.2, 0.38, u);
const ridgeB = u => (2200 + 3500 * gs(u, 0.47, 0.2) + 350 * Math.sin(u * 43) + 250 * Math.sin(u * 97)) * ss(0.18, 0.33, u);

function geometry(w, h, bodyFont) {
  const sc = document.createElement('canvas').getContext('2d');
  sc.font = '500 12px ' + bodyFont;
  const lm = Math.ceil(sc.measureText('12,000 ft').width) + 12, ax = 0;
  const W = Math.max(120, Math.floor(w));
  const sb = clamp(h * 0.15, 50, 64);
  const y0 = h - sb - 4;
  const pp = (h * 0.6) / 14000;
  const oceanI = Math.round(0.15 * W);
  const E = new Float32Array(W + 1), Y = new Float32Array(W + 1), ES = new Float32Array(W + 1), EM = new Float32Array(W + 1);
  let k = 12600;
  for (let pass = 0; pass < 3; pass++) {
    let peak = 0;
    for (let i = 0; i <= W; i++) {
      const u = i / W;
      if (i < oceanI) { E[i] = 0; continue; }
      const m = mainShape(u);
      E[i] = Math.max(40, baseFt(u) + k * m + roughFt(u) * (0.03 + Math.min(1, m * 2.2) * ss(0.05, 0.3, m)));
      if (E[i] > peak) peak = E[i];
    }
    k += 14000 - peak;
  }
  let crestI = 0;
  for (let i = 0; i <= W; i++) { Y[i] = y0 - E[i] * pp; if (E[i] > E[crestI]) crestI = i; }
  const R = Math.max(6, Math.round(W * 0.07));
  for (let i = 0; i <= W; i++) {
    let s = 0, n = 0;
    for (let j = Math.max(0, i - R); j <= Math.min(W, i + R); j += 2) { s += E[j]; n++; }
    ES[i] = s / n;
  }
  for (let i = 0; i <= W; i++) { let m = 0; for (let j = Math.max(0, i - 8); j <= Math.min(W, i + 8); j++) if (E[j] > m) m = E[j]; EM[i] = m; }
  let parI = 0;
  for (let i = oceanI; i < crestI; i++) if (E[i] >= 5400) { parI = i; break; }
  const cw = clamp(W * 0.09, 38, 64);
  const cityX = Math.round(0.215 * W);
  return { ax, lm, W, h, sb, y0, pp, oceanI, E, Y, ES, EM, crestI, parI, cityX, cw, townX: Math.round(0.915 * W) };
}

/* ---------- static scenery (rebuilt only when size or theme changes) ---------- */
function buildStatic(G, k, dpr) {
  const { W, h, y0, pp, E, Y, oceanI, crestI, sb } = G;
  const sky1 = rgb(k.sky1), sky2 = rgb(k.sky2), rock = rgb(k.rock), earth = rgb(k.earth), land = rgb(k.land);
  const WHITE = [255, 255, 255], BLACK = [0, 0, 0], dk = k.dark;
  const sc = clamp(W / 500, 0.8, 1.3);
  // sky
  const [back, b] = makeCanvas(W, h, dpr);
  const sg = b.createLinearGradient(0, 0, 0, y0);
  sg.addColorStop(0, rgba(sky1, 1)); sg.addColorStop(1, rgba(sky2, 1));
  b.fillStyle = sg; b.fillRect(0, 0, W, h);
  const hz = b.createLinearGradient(0, y0 - 70, 0, y0);
  hz.addColorStop(0, rgba(WHITE, 0)); hz.addColorStop(1, rgba(WHITE, dk ? 0.04 : 0.28));
  b.fillStyle = hz; b.fillRect(0, y0 - 70, W, 70);

  const [front, f] = makeCanvas(W, h, dpr);
  const [crag, g] = makeCanvas(W, h, dpr);
  // distant ridges with atmospheric perspective
  const ridge = (fn, tint, haze) => {
    f.beginPath(); f.moveTo(0, y0);
    for (let i = 0; i <= W; i += 2) f.lineTo(i, y0 - fn(i / W) * pp);
    f.lineTo(W, y0); f.closePath();
    const gr = f.createLinearGradient(0, y0 - 8000 * pp, 0, y0);
    gr.addColorStop(0, mixc(rock, sky2, tint)); gr.addColorStop(1, mixc(rock, sky2, haze));
    f.fillStyle = gr; f.fill();
    f.strokeStyle = rgba(WHITE, dk ? 0.07 : 0.3); f.lineWidth = 1; f.beginPath();
    for (let i = 0; i <= W; i += 2) { const y = y0 - fn(i / W) * pp; i ? f.lineTo(i, y) : f.moveTo(i, y); }
    f.stroke();
  };
  ridge(ridgeA, 0.55, 0.8);
  ridge(ridgeB, 0.32, 0.6);

  // main terrain
  const terr = ctx => {
    ctx.beginPath(); ctx.moveTo(oceanI, y0);
    for (let i = oceanI; i <= W; i++) ctx.lineTo(i, Y[i]);
    ctx.lineTo(W, y0); ctx.closePath();
  };
  const yPeak = y0 - 14000 * pp;
  f.save(); terr(f); f.clip();
  const tg = f.createLinearGradient(0, yPeak, 0, y0);
  tg.addColorStop(0, mixc(rock, WHITE, dk ? 0.1 : 0.3)); tg.addColorStop(0.5, mixc(rock, BLACK, 0.05)); tg.addColorStop(1, mixc(rock, earth, 0.65));
  f.fillStyle = tg; f.fillRect(0, 0, W, h);
  // lit from the left: faces that rise to the right are bright, others dark
  for (let i = oceanI + 2; i < W - 2; i += 2) {
    const sh = clamp(-(Y[i + 2] - Y[i - 2]) / 4 / 1.4, -1, 1);
    if (Math.abs(sh) < 0.04) continue;
    const gr = f.createLinearGradient(0, Y[i], 0, Y[i] + 130);
    const col = sh > 0 ? rgba(WHITE, 0.3 * sh) : rgba(BLACK, 0.24 * -sh);
    gr.addColorStop(0, col); gr.addColorStop(1, sh > 0 ? rgba(WHITE, 0) : rgba(BLACK, 0));
    f.fillStyle = gr; f.fillRect(i, Y[i], 2.2, 130);
  }
  const fs = f.createLinearGradient(oceanI, 0, W, 0);
  fs.addColorStop(0, rgba(WHITE, 0)); fs.addColorStop(crestI / W, rgba(WHITE, dk ? 0.02 : 0.05)); fs.addColorStop(Math.min(1, crestI / W + 0.06), rgba(BLACK, 0.14)); fs.addColorStop(1, rgba(BLACK, 0.06));
  f.fillStyle = fs; f.fillRect(0, 0, W, h);
  // green coastal lowlands and foothills
  const cg = f.createLinearGradient(oceanI, 0, W * 0.5, 0);
  cg.addColorStop(0, rgba(land, 1)); cg.addColorStop(0.7, rgba(land, 0.8)); cg.addColorStop(1, rgba(land, 0));
  const cv = f.createLinearGradient(0, y0 - 3200 * pp, 0, y0 - 1200 * pp);
  f.globalAlpha = 0.9; f.fillStyle = cg; f.fillRect(oceanI, y0 - 3300 * pp, W * 0.5, 3300 * pp);
  f.globalAlpha = 1;
  // tan rain shadow ground
  const tan = dk ? [118, 104, 72] : [205, 180, 122];
  const tg2 = f.createLinearGradient(W * 0.7, 0, W * 0.84, 0);
  tg2.addColorStop(0, rgba(tan, 0)); tg2.addColorStop(1, rgba(tan, 1));
  f.fillStyle = tg2; f.fillRect(W * 0.7, y0 - 4800 * pp, W * 0.3, 4800 * pp);
  const tv = f.createLinearGradient(0, y0 - 2000 * pp, 0, y0);
  tv.addColorStop(0, rgba(tan, 0.0)); tv.addColorStop(1, rgba(tan, 0.0));
  f.restore();

  // rock texture: gullies, ledges
  const R = rng(11);
  const rockMarks = (ctx, a) => {
    ctx.save(); terr(ctx); ctx.clip(); ctx.lineWidth = 1;
    for (let n = 0; n < 260; n++) {
      const i0 = oceanI + Math.floor(R() * (W - oceanI));
      if (E[i0] < 3500) continue;
      let x = i0, y = Y[i0] + 2 + R() * 30;
      const dir = i0 < crestI ? -1 : 1, len = 14 + R() * 40;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < len; s += 3) { x += dir * (0.25 + R() * 0.35) + (R() - 0.5) * 0.9; y += 3; ctx.lineTo(x, y); }
      ctx.strokeStyle = rgba(BLACK, 0.2 * a); ctx.stroke();
      ctx.save(); ctx.translate(1.3, 0); ctx.strokeStyle = rgba(WHITE, (dk ? 0.1 : 0.16) * a); ctx.stroke(); ctx.restore();
    }
    for (let n = 0; n < 120; n++) {
      const i0 = oceanI + Math.floor(R() * (W - oceanI));
      if (E[i0] < 5500) continue;
      const y = Y[i0] + 10 + R() * 50, len = 5 + R() * 13;
      ctx.strokeStyle = rgba(BLACK, 0.16 * a); ctx.beginPath(); ctx.moveTo(i0, y); ctx.lineTo(i0 + len, y + (R() - 0.5) * 2); ctx.stroke();
    }
    ctx.restore();
  };
  rockMarks(f, 1);
  rockMarks(g, 1);

  // forest: dense on wet windward slopes, thin on the dry side
  const T = rng(5);
  const gf = dk ? [18, 58, 42] : [28, 84, 58], gbk = dk ? [30, 78, 58] : [54, 118, 84], olive = dk ? [60, 78, 52] : [96, 120, 78];
  f.save(); terr(f); f.clip();
  for (let row = 0; row < 5; row++) {
    const d = row * 7;
    for (let i = oceanI + 2; i < W; i += 3) {
      const x = i + (T() - 0.5) * 3, y = Y[Math.min(W, Math.round(x))] + d + T() * 3;
      if (y > y0 - 2) continue;
      const ft = (y0 - y) / pp;
      if (Math.abs(x - G.cityX) < G.cw / 2 + 3 && ft < 700) continue;
      const lee = i > crestI;
      const dens = lee ? 0.5 * (1 - ss(3000, 5400, ft)) * ss(1900, 2300, ft) : (ft < 500 ? 0.55 : 1) * (1 - ss(3800, 6600, ft));
      if (T() > dens) continue;
      const th = (8 + T() * 7) * sc * (1 - 0.35 * clamp(ft / 6600, 0, 1));
      const c0 = lee ? olive : gf;
      f.fillStyle = mixc(c0, lee ? gf : gbk, row / 4 * 0.9 + T() * 0.15);
      f.beginPath(); f.moveTo(x, y - th); f.lineTo(x + th * 0.3, y); f.lineTo(x - th * 0.3, y); f.closePath(); f.fill();
      f.beginPath(); f.moveTo(x, y - th * 1.12); f.lineTo(x + th * 0.2, y - th * 0.45); f.lineTo(x - th * 0.2, y - th * 0.45); f.closePath(); f.fill();
    }
  }
  f.restore();

  // underground strip
  const ug = f.createLinearGradient(0, y0, 0, h);
  ug.addColorStop(0, mixc(earth, WHITE, dk ? 0.05 : 0.12)); ug.addColorStop(1, mixc(earth, BLACK, 0.3));
  f.fillStyle = ug; f.fillRect(oceanI, y0, W - oceanI, h - y0);
  f.strokeStyle = rgba(BLACK, 0.13); f.lineWidth = 1;
  for (let s = 1; s <= 3; s++) {
    f.beginPath();
    for (let i = oceanI; i <= W; i += 4) { const y = y0 + s * sb / 4 + Math.sin(i * 0.03 + s * 2) * 2.2; i === oceanI ? f.moveTo(i, y) : f.lineTo(i, y); }
    f.stroke();
  }
  f.fillStyle = rgba(WHITE, dk ? 0.12 : 0.35); f.fillRect(oceanI, y0, W - oceanI, 1);

  // sagebrush in the rain shadow
  const S = rng(21);
  const vx0 = Math.round(W * 0.77);
  for (let n = 0; n < 110; n++) {
    const i = vx0 + Math.floor(S() * (W - vx0));
    const yTop = Y[i] + 3, yy = yTop + S() * Math.max(2, y0 - yTop - 3);
    const r = 1.2 + S() * 1.5;
    f.fillStyle = S() < 0.5 ? mixc([128, 134, 94], BLACK, dk ? 0.35 : 0, 0.9) : mixc([100, 112, 80], BLACK, dk ? 0.3 : 0.05, 0.9);
    f.beginPath(); f.ellipse(i, yy, r * 1.4, r, 0, 0, 6.283); f.fill();
  }
  // small town
  const tx = G.townX, ty = Y[Math.min(W, tx)];
  [[-14, 6, 5], [-6, 7, 6], [2, 6, 5], [10, 8, 7], [19, 5, 4]].forEach(([dx, wd, ht], j) => {
    const x = tx + dx * sc, hh = ht * sc, ww = wd * sc;
    f.fillStyle = dk ? '#8f8a7e' : '#efe4d0'; f.fillRect(x, ty - hh, ww, hh + 1);
    f.fillStyle = dk ? '#5b4a40' : '#a8604a';
    f.beginPath(); f.moveTo(x - 1, ty - hh); f.lineTo(x + ww / 2, ty - hh - 3 * sc); f.lineTo(x + ww + 1, ty - hh); f.closePath(); f.fill();
    if (dk && j % 2 === 0) { f.fillStyle = '#ffd877'; f.fillRect(x + ww / 2 - 1, ty - hh / 2, 2, 2); }
  });
  f.fillStyle = dk ? '#cfc8b8' : '#fff7e6'; f.fillRect(tx + 24 * sc, ty - 11 * sc, 3 * sc, 11 * sc);
  f.fillStyle = dk ? '#5b4a40' : '#a8604a'; f.beginPath(); f.moveTo(tx + 23 * sc, ty - 11 * sc); f.lineTo(tx + 25.5 * sc, ty - 16 * sc); f.lineTo(tx + 28 * sc, ty - 11 * sc); f.closePath(); f.fill();

  // Seattle area skyline
  const cx = G.cityX, cy = Y[cx] + 1, cw = G.cw, Q = rng(33);
  const bcol = dk ? [112, 134, 162] : [92, 108, 130];
  let x = cx - cw / 2, j = 0;
  while (x < cx + cw / 2) {
    const bw = (4 + Q() * 5) * sc, mid = 1 - Math.abs((x - cx) / (cw / 2)) * 0.6;
    const bh = (7 + Q() * 12 * mid + 4 * mid) * sc;
    f.fillStyle = mixc(bcol, WHITE, (j % 3) * 0.08); f.fillRect(x, cy - bh, bw, bh);
    f.fillStyle = dk ? 'rgba(255,225,140,.75)' : 'rgba(255,255,255,.55)';
    for (let wy = cy - bh + 2; wy < cy - 2; wy += 3) for (let wx = x + 1; wx < x + bw - 1; wx += 2.5) if (Q() < 0.5) f.fillRect(wx, wy, 1, 1);
    x += bw + 0.5; j++;
  }
  const nx = cx + cw * 0.12;
  f.strokeStyle = mixc(bcol, WHITE, 0.1); f.lineWidth = 1.4; f.beginPath(); f.moveTo(nx, cy); f.lineTo(nx, cy - 30 * sc); f.stroke();
  f.fillStyle = mixc(bcol, WHITE, 0.15); f.beginPath(); f.ellipse(nx, cy - 25 * sc, 5 * sc, 1.8 * sc, 0, 0, 6.283); f.fill();
  f.fillRect(nx - 0.6, cy - 36 * sc, 1.2, 7 * sc);

  return { back, front, crag };
}

/* ---------- main simulator ---------- */
export function mountainSim(canvas, get) {
  let G = null, ST = null, key = '';
  const N = 520;
  const px = new Float32Array(N), py = new Float32Array(N), pseed = new Float32Array(N);
  for (let i = 0; i < N; i++) pseed[i] = Math.random();
  let pinit = false, pack = 0.55, lastIn = '', wasMoving = false;
  const bars = { wv: -1, lee: -1 };
  let cb = null, ct = null;
  const Zs = [0, 1, 2, 3].map(() => null);
  const A = [1500, 5500, 9500, 13500];
  const M = [550, 700, 850, 1000], WA = [100, 200, 280, 320], PH = [0.3, 1.2, 2.1, 0.7];
  const towers = Array.from({ length: 10 }, (_, i) => ({ u: 0.1 + 0.5 * ((i * 0.618) % 1), r: 8 + 14 * ((i * 0.37 + 0.2) % 1), ph: i * 1.9 }));

  stage(canvas, (c, w, h, t, dt) => {
    const inp = get() || {};
    const moist = clamp(+inp.moist || 0, 0, 1), temp = +inp.temp || 44;
    const dpr = Math.min(devicePixelRatio, 2);
    const K0 = {
      sky1: css('--sky1'), sky2: css('--sky2'), rock: css('--rock'), earth: css('--earth'), land: css('--land'),
      water: css('--water'), ink: css('--ink'), muted: css('--muted'), card: css('--card'), line: css('--line'),
      accent: css('--accent'), bg: css('--bg'), body: css('--body') || 'sans-serif'
    };
    const bgc = rgb(K0.bg); K0.dark = (bgc[0] + bgc[1] + bgc[2]) / 3 < 100;
    const nk = [w, h, dpr, K0.sky1, K0.sky2, K0.rock, K0.earth, K0.land, K0.bg, K0.body].join('|');
    if (nk !== key) {
      key = nk; G = geometry(w, h, K0.body); ST = buildStatic(G, K0, dpr);
      cb = new Float32Array(G.W + 1); ct = new Float32Array(G.W + 1);
      Zs.forEach((_, i) => Zs[i] = new Float32Array(G.W + 1));
      pinit = false;
    }
    const { ax, lm, W, sb, y0, pp, oceanI, E, Y, ES, EM, crestI, parI } = G;
    const inK = moist.toFixed(2) + '|' + temp;
    if (inK !== lastIn) { lastIn = inK; pack = dt > 0 ? 0.12 : 0.6; }
    if (dt > 0) pack = clamp(pack + dt * (0.015 + 0.05 * moist), 0, 1);
    const ink = rgb(K0.ink), cardc = rgb(K0.card), linec = rgb(K0.line), dk = K0.dark;
    const freezeFt = clamp((temp - 32) / 3.5 * 1000, 0, 20000);
    const snowFt = Math.max(0, Math.round((freezeFt - 1000) / 100) * 100);
    const yF = y0 - freezeFt * pp, yS = y0 - snowFt * pp;
    const sc = clamp(W / 500, 0.8, 1.3);
    const narrow = w < 560;

    c.clearRect(0, 0, w, h);
    c.save(); c.translate(ax, 0); c.beginPath(); c.rect(0, 0, W, h); c.clip();
    c.drawImage(ST.back, 0, 0, W, h);
    // storm tint on the windward sky, clearer on the lee side
    const tint = c.createLinearGradient(0, 0, W, 0);
    tint.addColorStop(0, `rgba(70,85,110,${0.34 * moist})`); tint.addColorStop(0.62, `rgba(70,85,110,${0.2 * moist})`);
    tint.addColorStop(0.78, 'rgba(70,85,110,0)'); tint.addColorStop(1, `rgba(255,255,255,${dk ? 0.02 : 0.12 * (1 - moist)})`);
    c.fillStyle = tint; c.fillRect(0, 0, W, y0);
    // height gridlines
    c.strokeStyle = rgba(ink, 0.12); c.lineWidth = 1; c.setLineDash([2, 5]);
    [4000, 8000, 12000].forEach(ft => { const y = Math.round(y0 - ft * pp) + 0.5; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); });
    c.setLineDash([]);

    // ocean with animated waves
    {
      const ow = oceanI + 3, amp = 0.8 + moist * 0.8, water = rgb(K0.water);
      const wg = c.createLinearGradient(0, y0, 0, h);
      wg.addColorStop(0, mixc(water, [255, 255, 255], dk ? 0.12 : 0.25)); wg.addColorStop(1, mixc(water, [0, 10, 30], 0.4));
      c.fillStyle = wg; c.beginPath(); c.moveTo(0, h);
      const wv = (x, ph, a) => (Math.sin(x * 0.11 + t * 1.7 + ph) * 1.5 + Math.sin(x * 0.047 - t * 1.1 + ph) * 1.2) * a;
      for (let x = 0; x <= ow; x += 3) c.lineTo(x, y0 + wv(x, 0, amp));
      c.lineTo(ow, h); c.closePath(); c.fill();
      for (let L = 0; L < 3; L++) {
        c.strokeStyle = `rgba(255,255,255,${L === 0 ? 0.6 : 0.2})`; c.lineWidth = L === 0 ? 1.3 : 1;
        c.beginPath();
        for (let x = 0; x <= ow; x += 3) { const y = y0 + L * 9 + wv(x, L * 1.7, amp * (1 - L * 0.2)) + (L ? 4 : 0); x ? c.lineTo(x, y) : c.moveTo(x, y); }
        c.stroke();
      }
    }
    c.drawImage(ST.front, 0, 0, W, h);

    // ---- snowpack ----
    {
      const maxD = lerp(2, 11, moist) * (h / 420), snowTop = yS;
      const sg = c.createLinearGradient(0, y0 - 14000 * pp, 0, snowTop);
      sg.addColorStop(0, '#ffffff'); sg.addColorStop(1, '#dce9f6');
      const leeBand = i => 14 + 40 * ss(0.3, 0.7, noise(i));
      const thr = i => snowFt + ss(0, 0.07 * W, i - crestI) * lerp(2500, 900, moist) * (1 - 0.7 * ss(0.3, 0.7, noise(i)));
      const top = i => {
        const th = thr(i), lw = ss(0, 0.07 * W, i - crestI);
        const dep = pack * maxD * (0.4 + 0.6 * ss(th, th + 2500, E[i])) * lerp(1, 0.3 * noise(i) * 1.6, lw);
        return Y[i] - dep;
      };
      const bot = i => {
        const lw = ss(0, 0.07 * W, i - crestI), jag = (noise(i * 1.7) - 0.5) * 10;
        const lim = snowTop + jag, a = Y[i] + lerp(900, leeBand(i), lw);
        return Math.max(Y[i], Math.min(lim, a));
      };
      c.beginPath();
      let i = oceanI;
      while (i <= W) {
        if (!(E[i] > thr(i))) { i++; continue; }
        let a = i; while (i <= W && E[i] > thr(i)) i++;
        const b = i - 1;
        c.moveTo(a, top(a));
        for (let j = a; j <= b; j++) c.lineTo(j, top(j));
        for (let j = b; j >= a; j--) c.lineTo(j, bot(j));
        c.closePath();
      }
      c.globalAlpha = 0.5 + 0.47 * pack; c.fillStyle = sg; c.fill(); c.globalAlpha = 1;
      c.strokeStyle = 'rgba(120,160,205,.5)'; c.lineWidth = 1;
      c.beginPath();
      i = oceanI;
      while (i <= W) {
        if (!(E[i] > thr(i))) { i++; continue; }
        const a = i; while (i <= W && E[i] > thr(i)) i++;
        c.moveTo(a, top(a)); for (let j = a; j < i; j += 2) c.lineTo(j, top(j));
      }
      c.stroke();
      c.globalAlpha = 0.5; c.drawImage(ST.crag, 0, 0, W, h); c.globalAlpha = 1;
    }

    // ---- cloud profile ----
    const Tft = lerp(600, 3000, moist) * (0.92 + 0.08 * Math.sin(t * 0.15));
    const clr = lerp(900, 450, moist);
    for (let i = 0; i <= W; i++) {
      const th = Tft * (1 - 0.6 * clamp(E[i] / 14000, 0, 1)) * (1 + 0.06 * Math.sin(i * 0.05 + t * 0.3));
      const taper = 1 - ss(crestI - 4, crestI + 0.09 * W, i);
      const bF = E[i] + clr + 900 * (1 - ss(0, 1500, E[i]));
      cb[i] = y0 - bF * pp; ct[i] = y0 - (bF + th * taper) * pp;
    }
    const dark = 0.15 + 0.8 * Math.pow(moist, 0.9), calpha = 0.34 + 0.46 * moist;
    // deck in bands, darker at the base
    for (let bnd = 0; bnd < 5; bnd++) {
      const f0 = bnd / 5, f1 = (bnd + 1) / 5;
      c.fillStyle = mixc([252, 253, 255], [105, 120, 148], (1 - (bnd + 0.5) / 5) * dark, calpha);
      c.beginPath(); let started = false;
      for (let i = 0; i <= W; i += 3) {
        const y = lerp(cb[i], ct[i], f1);
        started ? c.lineTo(i, y) : c.moveTo(i, y); started = true;
      }
      for (let i = W - (W % 3); i >= 0; i -= 3) c.lineTo(i, lerp(cb[i], ct[i], f0 - 0.012));
      c.closePath(); c.fill();
    }
    // puffy top edge
    for (let i = 6, j = 0; i < W; i += 13, j++) {
      const th = cb[i] - ct[i]; if (th < 3) continue;
      const r = clamp(th * 0.45, 4, 9 + 11 * moist) * (1 + 0.18 * Math.sin(j * 1.9 + t * 0.5));
      const cx = i + 2 * Math.sin(t * 0.2 + j), cy = ct[i] + r * 0.25;
      c.fillStyle = `rgba(252,253,255,${0.55 + 0.4 * moist})`;
      c.beginPath(); c.arc(cx, cy, r, 0, 6.283); c.fill();
    }
    // embedded cumulus towers
    if (moist > 0.12) {
      const nT = Math.round(2 + 8 * moist);
      for (let q = 0; q < nT; q++) {
        const tw = towers[q], i = Math.round(tw.u * W);
        if (cb[i] - ct[i] < 4) continue;
        const r = tw.r * (0.5 + 0.8 * moist) * (1 + 0.06 * Math.sin(t * 0.8 + tw.ph)) * sc * 0.9;
        const cy = (cb[i] + ct[i]) / 2 - r * 0.3;
        const lobes = [[-0.7, 0.25, 0.7], [0.7, 0.15, 0.65], [0, -0.45, 0.8], [0, 0, 0.9]];
        lobes.forEach(([dx, dy, s]) => { c.fillStyle = mixc([150, 165, 190], [90, 105, 135], moist * 0.5, 0.65); c.beginPath(); c.arc(i + dx * r, cy + dy * r + r * 0.2, r * s, 0, 6.283); c.fill(); });
        lobes.forEach(([dx, dy, s]) => { c.fillStyle = 'rgba(253,254,255,.95)'; c.beginPath(); c.arc(i + dx * r, cy + dy * r, r * s * 0.92, 0, 6.283); c.fill(); });
      }
    }
    // thin high wisps on the lee side in a big storm
    if (moist > 0.55) {
      c.strokeStyle = `rgba(255,255,255,${0.35 * (moist - 0.5) * 2})`; c.lineWidth = 2; c.lineCap = 'round';
      for (let q = 0; q < 3; q++) {
        const x = W * (0.78 + q * 0.08) + Math.sin(t * 0.1 + q) * 4, y = h * (0.2 + q * 0.07);
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 14, y - 3, x + 30, y); c.stroke();
      }
      c.lineCap = 'butt';
    }

    // ---- streamlines ----
    {
      const spFt = Math.max(950, 15 / pp), esMax = Math.max(...ES);
      for (let s = 0; s < 4; s++) {
        const z = Zs[s], amp = WA[s] * (0.9 + 0.1 * Math.sin(t * 0.7 + s));
        const zc = 14000 + 500 + s * spFt;
        for (let i = 0; i <= W; i++) {
          let v = A[s] + (zc - A[s]) * (ES[i] / esMax);
          const d = (i - crestI) / W;
          if (d > 0) v += amp * Math.sin(d * 6.283 / 0.2 + PH[s]) * Math.exp(-d / 0.4) * ss(0, 0.05, d);
          z[i] = Math.max(v, EM[i] + M[s]);
        }
        for (let pass = 0; pass < 2; pass++) { let prev = z[0]; for (let i = 1; i < W; i++) { const cur = z[i]; z[i] = (prev + cur + z[i + 1]) / 3; prev = cur; } }
        for (let i = 0; i <= W; i++) {
          let v = Math.max(z[i], EM[i] + M[s] * 0.9);
          if (s) v = Math.max(v, Zs[s - 1][i] + spFt);
          z[i] = v;
        }
      }
      for (let s = 0; s < 4; s++) { const z = Zs[s]; for (let i = 0; i <= W; i++) z[i] = y0 - z[i] * pp; }
    }
    // lenticular cloud over the first lee wave crest of the top streamline
    const lensA = ss(0.3, 0.6, moist);
    if (lensA > 0.01) {
      const z = Zs[3]; let li = crestI + Math.round(0.04 * W);
      for (let i = crestI + Math.round(0.04 * W); i < Math.min(W - 6, crestI + 0.3 * W); i++) if (z[i] < z[li]) li = i;
      const lx = li + Math.sin(t * 0.15) * 1.5, ly = z[li] - 3 * sc;
      for (let L = 0; L < 3; L++) {
        const a = (34 - L * 8) * sc * (0.8 + 0.2 * moist), bh = (5.5 - L * 0.6) * sc, yy = ly - L * 5.5 * sc;
        const lg = c.createLinearGradient(0, yy - bh, 0, yy + bh);
        lg.addColorStop(0, `rgba(255,255,255,${0.97 * lensA})`); lg.addColorStop(1, `rgba(190,205,225,${0.9 * lensA})`);
        c.fillStyle = lg; c.beginPath(); c.ellipse(lx, yy, a, bh, 0, 0, 6.283); c.fill();
      }
    }
    // draw the lines
    {
      const cr = clamp(crestI / W, 0.1, 0.9);
      const lg = c.createLinearGradient(0, 0, W, 0);
      lg.addColorStop(0, '#2f7fd0'); lg.addColorStop(Math.max(0, cr - 0.04), '#2f8fe0'); lg.addColorStop(Math.min(1, cr + 0.1), '#ef8a3e'); lg.addColorStop(1, '#ee7b2c');
      c.lineWidth = 1.8; c.lineCap = 'round';
      for (let s = 0; s < 4; s++) {
        const z = Zs[s];
        c.beginPath(); for (let i = 0; i <= W; i += 3) i ? c.lineTo(i, z[i]) : c.moveTo(i, z[i]);
        c.setLineDash([]); c.strokeStyle = rgba(cardc, 0.18); c.lineWidth = 2.8; c.stroke();
        c.setLineDash([7, 6]); c.lineDashOffset = -t * 24; c.globalAlpha = 0.6; c.strokeStyle = lg; c.lineWidth = 1.2; c.stroke(); c.globalAlpha = 1;
        c.setLineDash([]);
        [[Math.round(0.1 * W), '#2f7fd0'], [Math.round(0.94 * W), '#ee7b2c']].forEach(([i, col]) => {
          const a = Math.atan2(z[i + 3] - z[i - 3], 6);
          c.save(); c.globalAlpha = 0.7; c.translate(i, z[i]); c.rotate(a); c.fillStyle = col;
          c.beginPath(); c.moveTo(5, 0); c.lineTo(-3, -3.5); c.lineTo(-3, 3.5); c.closePath(); c.fill(); c.restore();
        });
      }
      c.lineCap = 'butt';
    }

    // ---- rain and snow under the clouds ----
    const spawn = (i, first) => {
      const hi = Math.min(W, crestI + W * 0.05);
      const x = lerp(2, hi, Math.pow(Math.random(), 0.75)), ci = Math.round(x);
      px[i] = x;
      const top = ct[ci], base = cb[ci];
      py[i] = first ? lerp(Math.min(top, base), Y[ci], Math.random()) : (base - top < 1 ? base : top + (base - top) * (0.15 + 0.85 * Math.random()));
    };
    if (!pinit) { for (let i = 0; i < N; i++) spawn(i, true); pinit = true; }
    const na = Math.floor(N * (0.05 + 0.95 * Math.pow(moist, 0.9)));
    c.beginPath(); let anyS = false;
    const rain = [];
    for (let i = 0; i < na; i++) {
      let x = px[i], y = py[i];
      const snow = (y0 - y) / pp > snowFt;
      if (dt > 0) {
        const s = pseed[i];
        y += (snow ? 26 + 14 * s : 150 + 60 * s) * dt;
        x += (snow ? 14 + Math.sin(t * 2 + s * 9) * 5 : 8) * dt;
        const ci = Math.round(x);
        if (ci > W || ci < 0 || y >= Y[ci] - 0.5) { spawn(i, false); continue; }
        px[i] = x; py[i] = y;
      }
      if (snow) { const r = 1.3 + pseed[i] * 0.9; c.moveTo(x + r, y); c.arc(x, y, r, 0, 6.283); anyS = true; }
      else rain.push(i);
    }
    if (anyS) {
      c.fillStyle = 'rgba(255,255,255,.96)'; c.fill();
      c.strokeStyle = 'rgba(70,105,150,.5)'; c.lineWidth = 0.6; c.stroke();
    }
    if (rain.length) {
      c.beginPath();
      for (const i of rain) { c.moveTo(px[i], py[i]); c.lineTo(px[i] - 1.2, py[i] + 6 + pseed[i] * 3); }
      c.strokeStyle = 'rgba(55,125,212,.85)'; c.lineWidth = 1.1; c.stroke();
    }

    // ---- freezing level and snow level ----
    c.lineWidth = 1.4; c.setLineDash([3, 4]); c.strokeStyle = '#2f9bd8';
    c.beginPath(); c.moveTo(0, yF); c.lineTo(W, yF); c.stroke();
    c.setLineDash([9, 4]); c.lineWidth = 2; c.strokeStyle = K0.accent;
    c.beginPath(); c.moveTo(0, yS); c.lineTo(W, yS); c.stroke(); c.setLineDash([]);

    const fillCard = rgba(cardc, 0.92), strokeLine = rgba(linec, 1);
    const used = [];
    const tagRows = (rows, x, y, align, minW) => {
      c.font = '600 12px ' + K0.body;
      let tw = 0; for (const r of rows) tw = Math.max(tw, c.measureText(r.t).width);
      const iw = 18, bw = tw + 12 + iw, bh = rows.length * 15 + 5;
      const bx = align === 'r' ? x - bw : x;
      rr(c, bx, y, bw, bh, 7); c.fillStyle = fillCard; c.fill(); c.strokeStyle = strokeLine; c.lineWidth = 1; c.stroke();
      c.textAlign = 'left'; c.textBaseline = 'top';
      rows.forEach((r, j) => {
        const yy = y + 3 + j * 15;
        if (r.icon) r.icon(c, bx + 6 + 6, yy + 7);
        c.fillStyle = K0.ink; c.fillText(r.t, bx + 6 + iw, yy);
      });
      used.push({ x: bx, y, w: bw, h: bh });
      return { x: bx, y, w: bw, h: bh };
    };
    const dash = col => (cc, x, y) => { cc.strokeStyle = col; cc.lineWidth = 2; cc.beginPath(); cc.moveTo(x - 6, y); cc.lineTo(x + 6, y); cc.stroke(); };
    const fTxt = 'Freezing level 32°F', sTxt = snowFt === 0 ? 'Snow level: sea level' : `Snow level ${fmt(snowFt)} ft`;
    const city = { x: G.cityX - G.cw / 2 - 4, y: y0 - 40 * sc, w: G.cw + 8, h: 42 * sc };
    const hit = r => r.x < city.x + city.w && r.x + r.w > city.x && r.y < city.y + city.h && r.y + r.h > city.y;
    const placeLines = (x, align) => {
      if (snowFt < 500) return tagRows([{ t: fTxt, icon: dash('#2f9bd8') }, { t: sTxt, icon: dash(K0.accent) }], x, yF - 36, align);
      tagRows([{ t: fTxt, icon: dash('#2f9bd8') }], x, yF - 21, align);
      tagRows([{ t: sTxt, icon: dash(K0.accent) }], x, yS + 2, align);
    };
    {
      c.font = '600 12px ' + K0.body;
      const tw = Math.max(c.measureText(fTxt).width, c.measureText(sTxt).width) + 18 + 12;
      const two = snowFt < 500;
      const ok = x => {
        const p1 = { x, y: two ? yF - 36 : yF - 21, w: tw, h: two ? 35 : 20 }, p2 = { x, y: yS + 2, w: tw, h: 20 };
        const mk = r => r.x < parI + 9 && r.x + r.w > parI - 9 && r.y < Y[parI] + 9 && r.y + r.h > Y[parI] - 9;
        return !(hit(p1) || mk(p1) || (!two && (hit(p2) || mk(p2))));
      };
      const x2 = Math.max(lm, city.x + city.w + 4);
      if (ok(lm)) placeLines(lm, 'l');
      else if (x2 + tw < W - 4 && ok(x2)) placeLines(x2, 'l');
      else if (ok(W - 4 - tw)) placeLines(W - 4, 'r');
      else placeLines(lm, 'l');
    }

    // ---- Paradise marker ----
    {
      const mx = parI, my = Y[parI];
      c.font = '600 12px ' + K0.body;
      const txt = 'Paradise, Mt. Rainier', tw = c.measureText(txt).width + 12;
      const hitU = r => used.some(u => r.x < u.x + u.w && r.x + r.w > u.x && r.y < u.y + u.h && r.y + r.h > u.y);
      const cands = [[mx + 10, my - 18], [mx + 10, my - 52], [mx + 10, my - 86], [mx - tw - 6, my - 60], [mx + 10, my + 4]];
      let pos = cands[0];
      for (const q of cands) {
        const x = Math.min(q[0], W - tw - 3), r = { x, y: q[1], w: tw, h: 38 };
        if (r.y > 44 && !hitU(r)) { pos = [x, q[1]]; break; }
      }
      const px0 = Math.min(pos[0], W - tw - 3), py0 = pos[1];
      c.strokeStyle = rgba(ink, 0.5); c.lineWidth = 1; c.beginPath(); c.moveTo(mx, my); c.lineTo(clamp(mx, px0 + 6, px0 + tw - 6), py0 + 19); c.stroke();
      rr(c, px0, py0, tw, 20, 7); c.fillStyle = fillCard; c.fill(); c.strokeStyle = strokeLine; c.stroke();
      c.fillStyle = K0.ink; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(txt, px0 + 6, py0 + 11);
      c.font = '500 12px ' + K0.body; c.textBaseline = 'top';
      const ft = '5,400 ft'; const tw2 = c.measureText(ft).width + 10;
      rr(c, px0, py0 + 21, tw2, 17, 6); c.fillStyle = fillCard; c.fill(); c.strokeStyle = strokeLine; c.stroke();
      c.fillStyle = K0.muted; c.fillText(ft, px0 + 5, py0 + 24);
      c.fillStyle = '#fff'; c.strokeStyle = K0.accent; c.lineWidth = 2;
      c.beginPath(); c.arc(mx, my, 4.5, 0, 6.283); c.fill(); c.stroke();
      c.textBaseline = 'alphabetic';
    }

    // ---- airflow labels ----
    {
      const up = (cc, x, y) => { cc.strokeStyle = '#2f7fd0'; cc.fillStyle = '#2f7fd0'; cc.lineWidth = 1.8; cc.beginPath(); cc.moveTo(x - 6, y + 4); cc.lineTo(x + 4, y - 4); cc.stroke(); cc.beginPath(); cc.moveTo(x + 6, y - 6); cc.lineTo(x + 6, y); cc.lineTo(x, y - 6); cc.closePath(); cc.fill(); };
      const dn = (cc, x, y) => { cc.strokeStyle = '#e8772a'; cc.fillStyle = '#e8772a'; cc.lineWidth = 1.8; cc.beginPath(); cc.moveTo(x - 6, y - 4); cc.lineTo(x + 4, y + 4); cc.stroke(); cc.beginPath(); cc.moveTo(x + 6, y + 6); cc.lineTo(x + 6, y); cc.lineTo(x, y + 6); cc.closePath(); cc.fill(); };
      const L = narrow ? ['Rising air cools', 'and condenses'] : ['Rising air cools and condenses'];
      const R2 = narrow ? ['Sinking air', 'warms and dries'] : ['Sinking air warms and dries'];
      tagRows(L.map((t2, j) => ({ t: t2, icon: j === 0 ? up : null })), 4, 5, 'l');
      tagRows(R2.map((t2, j) => ({ t: t2, icon: j === 0 ? dn : null })), W - 4, 5, 'r');
    }

    // ---- in-place scenery labels ----
    {
      c.font = '600 12px ' + K0.body; c.textBaseline = 'top'; c.textAlign = 'left';
      const ly = y0 + 16, oceanW = oceanI;
      let oRight;
      if (oceanW < 80) { c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText('Ocean', oceanW / 2, ly); oRight = oceanW / 2 + 22; c.textAlign = 'left'; }
      else { c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText('Pacific Ocean', oceanW / 2, ly); oRight = oceanW / 2 + c.measureText('Pacific Ocean').width / 2; c.textAlign = 'left'; }
      const sl = narrow ? ['Seattle', 'area'] : ['Seattle area'];
      let tw = 0; sl.forEach(s => tw = Math.max(tw, c.measureText(s).width));
      const bx = Math.max(G.cityX - (tw + 12) / 2, oRight + 6), bh = sl.length * 15 + 5;
      rr(c, bx, ly - 3, tw + 12, bh, 7); c.fillStyle = fillCard; c.fill(); c.strokeStyle = strokeLine; c.stroke();
      c.fillStyle = K0.ink; sl.forEach((s, j) => c.fillText(s, bx + 6, ly + j * 15));
      // rain shadow valley label above the town
      const vt = narrow ? 'Rain shadow' : 'Dry rain-shadow valley';
      const vw = c.measureText(vt).width + 12;
      const vy = Y[Math.min(W, G.townX)] - 20 * sc - 26;
      rr(c, W - vw - 4, vy, vw, 20, 7); c.fillStyle = fillCard; c.fill(); c.strokeStyle = strokeLine; c.stroke();
      c.fillStyle = K0.ink; c.fillText(vt, W - vw + 2, vy + 4);
    }

    // ---- inset: windward vs lee precipitation ----
    {
      const k2 = dt > 0 ? 1 - Math.exp(-dt * 5) : 1;
      const tw2 = 0.1 + 0.9 * moist, tl = tw2 * (0.1 + 0.05 * moist);
      if (bars.wv < 0 || dt === 0) { bars.wv = tw2; bars.lee = tl; } else { bars.wv += (tw2 - bars.wv) * k2; bars.lee += (tl - bars.lee) * k2; }
      const bw = 128, bx = W - bw - 4, by = y0 + 3, bh = h - y0 - 6;
      rr(c, bx, by, bw, bh, 8); c.fillStyle = fillCard; c.fill(); c.strokeStyle = strokeLine; c.stroke();
      c.font = '600 12px ' + K0.body; c.textAlign = 'left'; c.textBaseline = 'middle';
      const rowH = (bh - 6) / 3;
      c.fillStyle = K0.muted; c.fillText('Relative precipitation', bx + 8, by + 3 + rowH * 0.5);
      const maxL = bw - 8 - 66 - 8;
      [['Windward', bars.wv, '#3d8fe0'], ['Lee', bars.lee, '#d9a65a']].forEach(([lab, v, col], j) => {
        const cy = by + 3 + rowH * (1.5 + j);
        c.fillStyle = K0.ink; c.fillText(lab, bx + 8, cy);
        const len = Math.max(2.5, v * maxL);
        rr(c, bx + 8 + 62, cy - 4, len, 8, 4); c.fillStyle = col; c.fill();
      });
      c.textBaseline = 'alphabetic';
    }

    // height axis over the scene, with a soft halo
    c.font = '600 12px ' + K0.body; c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    [0, 4000, 8000, 12000].forEach(ft => {
      const y = y0 - ft * pp - (ft === 0 ? 8 : 0), txt = fmt(ft) + ' ft';
      c.strokeStyle = ft === 0 ? 'rgba(20,50,90,.55)' : rgba(cardc, 0.85); c.lineWidth = 4; c.strokeText(txt, 6, y);
      c.fillStyle = ft === 0 ? '#fff' : K0.ink; c.fillText(txt, 6, y);
      c.strokeStyle = rgba(ink, 0.5); c.lineWidth = 1; c.beginPath(); c.moveTo(0, Math.round(y0 - ft * pp) + 0.5); c.lineTo(4, Math.round(y0 - ft * pp) + 0.5); c.stroke();
    });
    c.textBaseline = 'alphabetic';
    c.restore();
  });
}
