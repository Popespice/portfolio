// Simulator: lake-effect snow cross section.
import { stage, flake, drop, css, clamp, lerp, reduce } from './common.js';

/* ---------- 2. Lake effect ---------- */
export function lakeIntensity(lake, air, fetch, frozen) {
  const dT = lake - air;
  if (frozen) return { dT, I: 0, label: 'Shut off', why: 'Ice cover cuts the lake off from the cold air above it. No heat, no moisture, no bands.' };
  let I = clamp((dT - 17) / 22, 0, 1) * clamp((fetch - 15) / 95, 0, 1);
  if (dT < 23) I = Math.min(I, 0.2);
  const label = I < 0.04 ? 'No bands' : I < 0.22 ? 'Flurries' : I < 0.5 ? 'Steady snow' : I < 0.8 ? 'Heavy snow' : 'Whiteout bands';
  const why = dT < 23
    ? `The air is only ${Math.round(dT)}°F colder than the water. Forecasters look for about 23°F (13°C) between the lake surface and the air near 5,000 ft.`
    : fetch < 60
      ? 'Plenty of instability, but the wind crosses too little open water to load up on moisture. About 50 miles of open water gives flurries; heavy bands need about 100 miles or more.'
      : I > 0.5
        ? 'Big temperature contrast plus a long fetch: the lake pumps heat and moisture into the cold air, building narrow bands that can bury the downwind shore.'
        : 'Bands are forming. More contrast or a longer run over the water would make them stronger.';
  return { dT, I, label, why };
}

const sm = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
const hsh = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
// Text on a soft pill. align: 'l', 'c' or 'r' relative to x. Returns the pill width.
function pill(c, text, x, y, align, weight = 600) {
  c.font = `${weight} 12px ${css('--body')}`;
  const tw = c.measureText(text).width, pw = tw + 14, ph = 20;
  const px = align === 'c' ? x - pw / 2 : align === 'r' ? x - pw : x;
  c.globalAlpha = 0.86; c.fillStyle = css('--card'); rr(c, px, y - ph / 2, pw, ph, 10); c.fill();
  c.globalAlpha = 0.5; c.strokeStyle = css('--line'); c.lineWidth = 1; c.stroke(); c.globalAlpha = 1;
  c.fillStyle = css('--ink'); c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(text, px + 7, y + 0.5);
  c.textBaseline = 'alphabetic';
  return pw;
}
function wrap(c, text, maxW) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = wd; } else cur = t; }
  lines.push(cur); return lines;
}
function chevron(c, x, y, ang, s) {
  c.beginPath(); c.moveTo(x - Math.cos(ang - 0.5) * s, y - Math.sin(ang - 0.5) * s); c.lineTo(x, y);
  c.lineTo(x - Math.cos(ang + 0.5) * s, y - Math.sin(ang + 0.5) * s); c.stroke();
}

export function lakeSim(canvas, get) {
  const NF = 420;
  const fx = new Float32Array(NF), fy = new Float32Array(NF), fs = new Float32Array(NF);
  for (let i = 0; i < NF; i++) { fx[i] = Math.random(); fy[i] = Math.random(); fs[i] = 0.6 + Math.random() * 0.8; }
  let accum = 0, lastKey = '';
  stage(canvas, (c, w, h, t, dt) => {
    const { lake, air, fetch, frozen } = get(); const r = lakeIntensity(lake, air, fetch, frozen);
    const key = `${lake}|${air}|${fetch}|${frozen}`;
    if (key !== lastKey) { lastKey = key; accum = 0; }
    const I = r.I, dT = r.dT;
    accum = Math.min(1, accum + dt * I * 0.07);
    const sc = clamp(w / 640, 0.62, 1.1);
    const ink = css('--ink'), blue = css('--blue');
    // geometry
    const gy = Math.round(h * 0.70), dep = h * 0.12, l0 = w * 0.13;
    const lw = lerp(0.27, 0.52, (fetch - 20) / 180) * w, l1 = l0 + lw, landW = w - l1;
    const hillMax = h * 0.10, yb = gy - h * 0.17;
    const hillAt = x => x < l1 ? 0 : hillMax * sm((x - l1) / (landW * 0.6)) * (1 + 0.07 * Math.sin(x * 0.045));
    const landY = x => gy - hillAt(x);
    const Amax = h * 0.17, depthFrac = dt === 0 && I > 0 ? 0.6 : accum;
    const snowH = x => {
      if (x < l1 - 2) return 0;
      const wg = 0.5 + 0.5 * hillAt(x) / hillMax;
      return (I > 0.04 ? 1.5 + 3 * I : 0) + depthFrac * I * Amax * wg;
    };
    const unstable = !frozen && dT > 12;
    const dTf = frozen ? 0 : clamp((dT - 4) / 42, 0, 1);
    const D = unstable ? 0.35 + 0.65 * I : 0;
    const Hinv = lerp(0.26, 0.48, I) * h;
    const lidAt = x => gy - Hinv + (1 - sm((x - l0) / (lw * 1.1))) * h * 0.03;
    const lift = x => (h * 0.03 + h * 0.07 * I) * sm((x - l0) / (lw * 1.1));

    c.clearRect(0, 0, w, h);
    c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    // sky and cold air mass
    const sky = c.createLinearGradient(0, 0, 0, gy); sky.addColorStop(0, css('--sky1')); sky.addColorStop(1, css('--sky2'));
    c.fillStyle = sky; c.fillRect(0, 0, w, h);
    const ca = 0.10 + 0.18 * clamp((30 - air) / 50, 0, 1);
    const cold = c.createLinearGradient(0, 0, 0, gy); cold.addColorStop(0, `rgba(105,160,235,${ca * 1.5})`); cold.addColorStop(1, `rgba(105,160,235,${ca * 0.4})`);
    c.fillStyle = cold; c.fillRect(0, 0, w, gy);
    // warm layer over the open water
    if (dTf > 0) {
      c.save(); c.translate(l0 + lw / 2, gy); c.scale(lw * 0.62, h * 0.24);
      const wg = c.createRadialGradient(0, 0, 0, 0, 0, 1); wg.addColorStop(0, `rgba(255,150,60,${0.38 * dTf})`); wg.addColorStop(1, 'rgba(255,150,60,0)');
      c.fillStyle = wg; c.fillRect(-1, -1, 2, 1); c.restore();
    }
    // streamlines of the cold wind
    c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = blue;
    for (let k = 0; k < 3; k++) {
      const y0 = Math.max(60 + k * 4, Math.min(lidAt(0) - 18 - k * 21 * Math.max(sc, 0.8), gy - 20 - k * 20));
      c.lineWidth = 1.6; c.globalAlpha = 0.28; c.beginPath();
      for (let x = -4; x <= w + 4; x += 10) { const y = y0 - lift(x) * (1 - k * 0.2); x === -4 ? c.moveTo(x, y) : c.lineTo(x, y); }
      c.stroke(); c.globalAlpha = 0.75; c.lineWidth = 1.8;
      const sp = 38 + k * 6, span = w + 80;
      for (let a = 0; a < 4; a++) {
        const x = ((t * sp + a * span / 4 + k * 37) % span) - 30; if (x < -4 || x > w - 4) continue;
        const y = y0 - lift(x) * (1 - k * 0.2), y2 = y0 - lift(x + 4) * (1 - k * 0.2);
        chevron(c, x, y, Math.atan2(y2 - y, 4), 5.5);
      }
    }
    c.globalAlpha = 1;
    // inversion lid
    c.strokeStyle = blue; c.lineWidth = 1.6; c.setLineDash([7, 5]); c.lineDashOffset = -t * 8; c.globalAlpha = unstable ? 0.9 : 0.35;
    c.beginPath();
    for (let x = l0 - 4; x <= w - 4; x += 10) { const y = lidAt(x); x === l0 - 4 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.stroke(); c.setLineDash([]); c.globalAlpha = 1;

    // land cross section
    c.fillStyle = css('--earth'); c.beginPath(); c.moveTo(0, h); c.lineTo(0, gy);
    for (let x = 0; x <= w + 5; x += 5) c.lineTo(Math.min(x, w), landY(Math.min(x, w)));
    c.lineTo(w, h); c.closePath(); c.fill();
    const sh = c.createLinearGradient(0, gy, 0, h); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.28)');
    c.fillStyle = sh; c.fillRect(0, gy, w, h - gy);
    c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 1;
    for (let k = 1; k <= 2; k++) { c.beginPath(); for (let x = 0; x <= w; x += 8) { const y = gy + dep * 0.55 * k + Math.sin(x * 0.03 + k) * 3; x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }

    // conifers
    const conifer = (x, y, s) => {
      c.fillStyle = 'rgba(35,78,66,0.95)';
      for (let k = 0; k < 3; k++) { const wy = y - s * (0.28 + k * 0.3), ww = s * (0.34 - k * 0.07); c.beginPath(); c.moveTo(x - ww, wy + s * 0.2); c.lineTo(x, wy - s * 0.3); c.lineTo(x + ww, wy + s * 0.2); c.fill(); }
      c.fillRect(x - 1.2, y - s * 0.12, 2.4, s * 0.14);
      c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath(); c.moveTo(x - 2.5, y - s * 0.95); c.lineTo(x, y - s * 1.12); c.lineTo(x + 2.5, y - s * 0.95); c.fill();
    };
    const nt = Math.max(2, Math.floor(l0 / 17));
    for (let i = 0; i < nt; i++) conifer(6 + (l0 - 14) * (i + 0.5) / nt + (hsh(i) - 0.5) * 5, gy + 1, (24 + hsh(i + 9) * 14) * sc);

    // downwind houses and trees
    const house = (x, s) => {
      const y = landY(x) + 1, bw = 17 * s, bh = 11 * s;
      c.fillStyle = '#d9c7a4'; c.fillRect(x - bw / 2, y - bh, bw, bh);
      c.fillStyle = '#a8503a'; c.beginPath(); c.moveTo(x - bw / 2 - 2, y - bh); c.lineTo(x, y - bh - 8 * s); c.lineTo(x + bw / 2 + 2, y - bh); c.fill();
      c.fillStyle = '#ffd36b'; c.fillRect(x - 2.2 * s, y - bh * 0.72, 4.4 * s, 4 * s);
      c.fillStyle = '#6d4a38'; c.fillRect(x + bw * 0.22, y - bh * 0.5, 3 * s, bh * 0.5);
    };
    house(l1 + landW * 0.15, sc); house(l1 + landW * 0.5, sc * 0.9);
    for (const f of [0.31, 0.68, 0.8]) conifer(l1 + landW * f, landY(l1 + landW * f) + 1, (f === 0.68 ? 34 : f === 0.8 ? 26 : 30) * sc);

    // lake body
    const wy = x => gy + Math.sin(x * 0.09 + t * 1.6) * 1.1 + Math.sin(x * 0.05 - t) * 0.8;
    const bed = v => dep * Math.pow(Math.sin(Math.PI * clamp(v, 0, 1)), 0.55);
    c.beginPath(); c.moveTo(l0, gy);
    for (let x = l0; x <= l1; x += 5) c.lineTo(x, frozen ? gy : wy(x));
    c.lineTo(l1, gy);
    for (let x = l1; x >= l0; x -= 5) c.lineTo(x, gy + bed((x - l0) / lw));
    c.closePath(); c.fillStyle = css('--water'); c.fill();
    c.save(); c.clip();
    const wd = c.createLinearGradient(0, gy, 0, gy + dep); wd.addColorStop(0, `rgba(255,255,255,${frozen ? 0.05 : 0.3})`); wd.addColorStop(0.5, 'rgba(20,60,120,0.18)'); wd.addColorStop(1, 'rgba(5,20,60,0.55)');
    c.fillStyle = wd; c.fillRect(l0, gy - 4, lw, dep + 6);
    if (!frozen) {
      c.strokeStyle = '#fff'; c.lineWidth = 1.2; c.lineCap = 'round';
      const ng = Math.max(6, Math.floor(lw / 15));
      for (let i = 0; i < ng; i++) {
        const gx = l0 + 6 + (lw - 12) * hsh(i * 3.1), gyy = gy + 4 + hsh(i * 7.7) * dep * 0.4, a = Math.max(0, Math.sin(t * 1.8 + i * 2.3));
        c.globalAlpha = 0.15 + 0.55 * a * a; c.beginPath(); c.moveTo(gx, gyy); c.lineTo(gx + 5 + hsh(i) * 7, gyy); c.stroke();
      }
      c.globalAlpha = 1;
    }
    c.restore();
    if (!frozen) {
      c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1.4; c.beginPath();
      for (let x = l0; x <= l1; x += 5) x === l0 ? c.moveTo(x, wy(x)) : c.lineTo(x, wy(x)); c.stroke();
    }

    if (frozen) {
      const ti = Math.max(9, h * 0.04), ig = c.createLinearGradient(0, gy - 3, 0, gy + ti); ig.addColorStop(0, '#f6fbff'); ig.addColorStop(1, '#bcd6ea');
      c.fillStyle = ig; c.fillRect(l0, gy - 3, lw, ti + 3);
      c.strokeStyle = 'rgba(80,120,160,0.7)'; c.lineWidth = 1;
      const nc = Math.max(3, Math.floor(lw / 46));
      for (let i = 0; i < nc; i++) {
        let x = l0 + lw * (0.08 + 0.84 * (i + hsh(i)) / nc), y = gy - 3; c.beginPath(); c.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += (hsh(i * 5 + k) - 0.5) * 7; y += (ti + 3) / 4; c.lineTo(x, y); } c.stroke();
      }
      c.fillStyle = '#fff';
      for (let i = 0; i < Math.max(4, lw / 36); i++) { const x = l0 + 10 + (lw - 20) * hsh(i * 2.3 + 1), s = 8 + hsh(i) * 14; c.beginPath(); c.ellipse(x, gy - 3, s, 3 + hsh(i + 5) * 2.5, 0, Math.PI, 0); c.fill(); }
      // heat that cannot get out
      const ye = gy + ti + 2;
      c.strokeStyle = '#ff8a2b'; c.lineWidth = 1.8; c.setLineDash([3, 4]);
      for (let i = 0; i < 4; i++) {
        const x = l0 + lw * (0.15 + 0.23 * i), p = (t * 0.3 + i * 0.27) % 1;
        c.globalAlpha = 0.15 + 0.5 * Math.sin(Math.PI * p); c.beginPath(); c.moveTo(x, ye + dep * 0.5 * (1 - p) + 8); c.lineTo(x, ye + 6); c.stroke();
      }
      c.setLineDash([]); c.globalAlpha = 0.8; c.lineWidth = 2.2;
      for (let i = 0; i < 4; i++) { const x = l0 + lw * (0.15 + 0.23 * i); c.beginPath(); c.moveTo(x - 6, ye + 3); c.lineTo(x + 6, ye + 3); c.stroke(); }
      c.globalAlpha = 1;
      for (let i = 0; i < 3; i++) {
        const x = l0 + lw * (0.2 + 0.3 * i) + Math.sin(t * 0.3 + i) * 8, y = yb + 4 - i * 5;
        c.fillStyle = 'rgba(235,240,247,0.42)'; c.beginPath(); c.ellipse(x, y, lw * 0.28, 4.5, 0, 0, 7); c.fill();
      }
    }

    // heat and moisture rising
    if (dTf > 0.02) {
      const rise = h * 0.15, nA = Math.round(lerp(2, 13, dTf) * clamp(lw / (w * 0.4), 0.55, 1.3)), nW = Math.round(nA * 1.5);
      for (let i = 0; i < nW; i++) {
        const p = (t * 0.22 + i * 0.618) % 1, x = l0 + lw * (0.03 + 0.94 * ((i * 0.381 + 0.1) % 1)) + Math.sin(t * 1.3 + i) * 3 + p * 10;
        const rad = (3 + 6.5 * dTf) * (0.45 + p) * sc * 1.1;
        c.globalAlpha = 0.5 * (1 - p) * Math.min(1, p * 5); c.fillStyle = '#fff';
        c.beginPath(); c.arc(x, gy - 3 - p * rise, rad, 0, 7); c.arc(x + rad * 0.7, gy - 3 - p * rise + rad * 0.3, rad * 0.7, 0, 7); c.fill();
      }
      c.lineCap = 'round';
      for (let i = 0; i < nA; i++) {
        const p = (t * 0.3 + i * 0.37 + 0.2) % 1, bx = l0 + lw * (0.05 + 0.9 * ((i * 0.618 + 0.3) % 1)), L = lerp(12, 24, dTf) * sc;
        const yh = gy - 6 - p * rise, a = Math.min(1, p * 5) * (1 - p * 0.7), amp = 2.5 + 2 * dTf;
        for (let pass = 0; pass < 2; pass++) {
          c.globalAlpha = a * (pass ? 0.95 : 0.55); c.strokeStyle = pass ? '#ff8a2b' : '#fff'; c.lineWidth = pass ? 2 : 4.2; c.beginPath();
          for (let j = 0; j <= 6; j++) { const yy = yh + L * j / 6, xx = bx + Math.sin(yy * 0.28 + t * 2.4 + i) * amp + p * 10; j ? c.lineTo(xx, yy) : c.moveTo(xx, yy); }
          c.stroke();
        }
        c.globalAlpha = a; c.strokeStyle = '#ff8a2b'; c.lineWidth = 2; chevron(c, bx + p * 10 + Math.sin(yh * 0.28 + t * 2.4 + i) * amp, yh, -Math.PI / 2, 5);
      }
      c.globalAlpha = 1;
    }

    // convection cells
    if (unstable) {
      const n = clamp(Math.round(lw / 17), 7, 24), off = (t * 0.022) % 1, i0 = Math.ceil((1 - off) * n - 1e-9) % n;
      const xEnd = l1 + landW * 0.14, xs = l0 + lw * 0.03, chMax = Math.max(8, Hinv - h * 0.17 - 8) * (0.35 + 0.65 * I);
      for (let j = 0; j < n; j++) {
        const i = (i0 + j) % n, u = (i / n + off) % 1, e = u * u * (3 - 2 * u), x = xs + (xEnd - xs) * u;
        const al = sm(u / 0.08) * (1 - sm((u - 0.95) / 0.05));
        const cw = (7 + 25 * e) * sc * (0.65 + 0.55 * D), ch0 = Math.max(6, chMax * Math.pow(u, 1.25) + 6 * sc);
        const top = Math.max(yb - ch0, lidAt(x) + 4), ch = yb - top, m = clamp(Math.round(ch / (cw * 0.65)) + 2, 3, 9);
        const dk = clamp(0.08 + 0.85 * I * e, 0, 0.9);
        const sr = lerp(222, 104, dk) | 0, sg = lerp(231, 118, dk) | 0, sb = lerp(244, 140, dk) | 0;
        c.globalAlpha = al * 0.95;
        c.fillStyle = `rgba(${sr * 0.8 | 0},${sg * 0.8 | 0},${sb * 0.85 | 0},0.5)`; c.beginPath(); c.ellipse(x, yb + 1, cw * 1.25, 3.5, 0, 0, 7); c.fill();
        for (let pass = 0; pass < 2; pass++) {
          c.fillStyle = pass ? '#fff' : `rgb(${sr},${sg},${sb})`;
          for (let k = 0; k < m; k++) {
            if (pass && k === 0) continue;
            const tk = m > 1 ? k / (m - 1) : 0, rad = cw * (0.5 + 0.32 * Math.sqrt(Math.sin(Math.PI * (0.15 + 0.85 * tk))) + 0.1 * hsh(i * 9 + k)) * (k === m - 1 ? 1.05 : 1);
            const cx = x + (hsh(i * 3 + k * 1.7) - 0.5) * cw * 0.55 * (0.3 + tk), cy = yb - (ch - rad) * tk - rad * 0.35;
            c.beginPath(); c.arc(cx - (pass ? rad * 0.1 : 0), cy - (pass ? rad * 0.16 : 0), rad * (pass ? 0.84 : 1), 0, 7); c.fill();
          }
        }
        c.globalAlpha = 1;
      }
    }

    // snow band
    const xa = Math.max(l0, l1 - lw * 0.12), xc = l1 + landW * 0.22;
    if (I > 0.04) {
      const sk = c.createLinearGradient(0, yb, 0, gy); sk.addColorStop(0, `rgba(255,255,255,${0.1 + 0.3 * I})`); sk.addColorStop(1, `rgba(255,255,255,${0.04 + 0.12 * I})`);
      const xm = l1 + landW * 0.3;
      c.fillStyle = sk; c.beginPath(); c.moveTo(xa, yb);
      c.lineTo(xc, yb); c.lineTo(w, landY(w) - snowH(w)); c.lineTo(xm, landY(xm) - snowH(xm)); c.lineTo(xa + (l1 - xa) * 0.5, gy - 2); c.closePath(); c.fill();
      const n = Math.floor(NF * Math.pow(I, 0.7)), slant = 0.95, len = (5 + 6 * I) * sc;
      c.lineCap = 'round';
      for (let pass = 0; pass < 2; pass++) {
        c.beginPath();
        for (let i = 0; i < n; i++) {
          if (!pass) {
            fy[i] += dt * (0.34 + I * 0.3) * fs[i];
            if (fy[i] >= 1) { fy[i] = 0; fx[i] = Math.random(); }
          }
          const x0 = xa + (xc - xa) * fx[i], fall = gy - hillMax * 0.5 - yb;
          const xx = x0 + slant * fy[i] * fall * (0.8 + 0.4 * fs[i]) + Math.sin(t * 1.5 + i) * 1.2;
          if (xx > w - 1) continue;
          const gtop = landY(xx) - snowH(xx), yy = yb + (gtop - yb) * fy[i];
          if (yy > gtop) continue;
          const o = pass ? 0 : 1; c.moveTo(xx + o, yy + o); c.lineTo(xx - len * 0.45 + o, yy - len + o);
        }
        c.strokeStyle = pass ? `rgba(255,255,255,${0.55 + 0.4 * I})` : 'rgba(80,115,160,0.28)'; c.lineWidth = pass ? 1.5 : 2.2; c.stroke();
      }
    }

    // snow cover on the land
    c.beginPath(); c.moveTo(0, gy + 1);
    c.lineTo(0, gy - 1.5); c.lineTo(l0, gy - 1.5); c.lineTo(l0, gy + 1); c.lineTo(l1, gy + 1); c.lineTo(l1, gy - 1.5);
    for (let x = l1; x <= w + 4; x += 4) { const xx = Math.min(x, w); c.lineTo(xx, landY(xx) - snowH(xx) - 1.5 + Math.sin(xx * 0.3) * 0.5); }
    for (let x = w; x >= l1; x -= 6) c.lineTo(x, landY(x) + 1);
    c.closePath();
    const sg2 = c.createLinearGradient(0, gy - hillMax - Amax, 0, gy); sg2.addColorStop(0, '#ffffff'); sg2.addColorStop(1, '#dbe7f4');
    c.fillStyle = sg2; c.fill();

    // snow depth stake
    {
      const xs = w - 15 * sc - 4, y0 = landY(xs), Hs = h * 0.23, sx = xs - 3;
      c.fillStyle = '#c9c1b0'; c.fillRect(sx, y0 - Hs, 6, Hs + 1);
      c.strokeStyle = '#6a5a45'; c.lineWidth = 1;
      for (let k = 0; k <= 8; k++) { const y = y0 - Hs * k / 8; c.beginPath(); c.moveTo(sx, y); c.lineTo(sx + (k % 2 ? 3 : 6), y); c.stroke(); }
      const lvl = y0 - snowH(xs);
      c.fillStyle = '#ff7a1a'; c.beginPath(); c.moveTo(sx - 1, lvl); c.lineTo(sx - 7, lvl - 4); c.lineTo(sx - 7, lvl + 4); c.fill();
      c.fillStyle = '#fff'; c.fillRect(sx - 1, lvl - 1, 8, 2.5);
      pill(c, 'Snow depth', xs + 8, y0 - Hs - 12, 'r');
    }

    // lake labels
    if (!frozen) {
      if (dTf > 0.05) pill(c, 'Heat and moisture rise', l0 + lw / 2, gy - h * 0.085 - 4, 'c');
      pill(c, `Lake ${Math.round(lake)}°F`, l0 + lw / 2, gy + Math.max(14, dep * 0.4), 'c', 700);
    } else {
      pill(c, `Lake ${Math.round(lake)}°F`, l0 + lw / 2, gy + h * 0.04 + dep * 0.55, 'c', 700);
      c.font = `700 12px ${css('--body')}`;
      const lines = wrap(c, "Ice cover shuts off the lake's heat and moisture", Math.min(250, w - 30));
      const ly = yb - 22 - (lines.length - 1) * 11;
      lines.forEach((ln, i) => {
        const hw = c.measureText(ln).width / 2 + 7;
        pill(c, ln, clamp(l0 + lw / 2, hw + 8, w - hw - 8), ly + i * 22, 'c', 700);
      });
    }
    // dimension line
    {
      const yd = gy + dep + 15; c.strokeStyle = ink; c.lineWidth = 1.4; c.globalAlpha = 0.85; c.setLineDash([]);
      c.beginPath(); c.moveTo(l0, yd); c.lineTo(l1, yd);
      c.moveTo(l0, yd - 6); c.lineTo(l0, yd + 6); c.moveTo(l1, yd - 6); c.lineTo(l1, yd + 6); c.stroke();
      c.beginPath(); c.moveTo(l0 + 6, yd - 3.5); c.lineTo(l0, yd); c.lineTo(l0 + 6, yd + 3.5); c.moveTo(l1 - 6, yd - 3.5); c.lineTo(l1, yd); c.lineTo(l1 - 6, yd + 3.5); c.stroke();
      c.globalAlpha = 1; pill(c, `${Math.round(fetch)} mi of open water`, clamp(l0 + lw / 2, 78, w - 78), yd, 'c', 700);
    }
    if (I > 0.04) pill(c, 'Hills squeeze out more snow', w - 6, h - 13, 'r');

    // wind label
    pill(c, air <= 15 ? 'Arctic air arrives,' : air <= 32 ? 'Cold air arrives,' : 'Cool air arrives,', 8, 17, 'l', 700);
    pill(c, `${Math.round(air)}°F aloft`, 8, 39, 'l', 700);
    if (unstable) pill(c, 'Inversion lid', Math.min(w - 100, l0 + 8), lidAt(l0 + 8) - 13, 'l', 600);

    // temperature gap gauge
    {
      const gw = Math.min(150, w * 0.42), gx = w - gw - 10, gyy = 8, gh = 54, over = dT >= 23;
      c.globalAlpha = 0.9; c.fillStyle = css('--card'); rr(c, gx - 6, gyy, gw + 12, gh, 9); c.fill();
      c.globalAlpha = 0.5; c.strokeStyle = css('--line'); c.lineWidth = 1; c.stroke(); c.globalAlpha = 1;
      c.fillStyle = ink; c.font = `700 12px ${css('--body')}`; c.textAlign = 'left'; c.fillText('Lake minus air', gx, gyy + 15);
      c.textAlign = 'right'; c.fillStyle = over ? '#d4650c' : ink; c.fillText(`${Math.round(dT)}°F`, gx + gw, gyy + 15);
      const by = gyy + 23, bh = 9;
      c.fillStyle = 'rgba(120,140,165,0.28)'; rr(c, gx, by, gw, bh, 4.5); c.fill();
      const fw = gw * clamp(dT / 50, 0, 1);
      if (fw > 1) {
        const g = c.createLinearGradient(gx, 0, gx + gw, 0);
        if (over) { g.addColorStop(0, '#ffb24a'); g.addColorStop(1, '#f0561c'); } else { g.addColorStop(0, '#9db6cf'); g.addColorStop(1, '#7f9bb8'); }
        c.fillStyle = g; rr(c, gx, by, Math.max(fw, 9), bh, 4.5); c.fill();
      }
      const tx = gx + gw * 23 / 50; c.strokeStyle = ink; c.lineWidth = 1.6; c.beginPath(); c.moveTo(tx, by - 3); c.lineTo(tx, by + bh + 3); c.stroke();
      c.fillStyle = css('--muted'); c.font = `600 12px ${css('--body')}`; c.textAlign = 'left'; c.fillText('0', gx, by + bh + 14);
      c.textAlign = 'right'; c.fillText('50', gx + gw, by + bh + 14); c.textAlign = 'center'; c.fillStyle = ink; c.fillText('23°F', tx, by + bh + 14); c.textAlign = 'left';
    }
  });
}
