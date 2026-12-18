// Simulator: nor'easter track along the Northeast coast, drawn as a TV-style weather map.
import { stage, css, clamp, lerp, reduce } from './common.js';

/* ---------- 4. Nor'easter track ---------- */
export const COAST_CITIES = ['Washington', 'Baltimore', 'Philadelphia', 'New York City', 'Hartford', 'Providence', 'Boston', 'Albany', 'Concord', 'Portland'];
export function zoneFor(s) {
  if (s < 12) return { k: 'rain', name: 'Rain' };
  if (s < 25) return { k: 'mix', name: 'Mix' };
  if (s < 75) return { k: 'heavy', name: 'Heavy snow' };
  if (s < 130) return { k: 'light', name: 'Light snow' };
  return { k: 'none', name: 'Little or none' };
}

const SHORT = { 'New York City': 'NYC', Washington: 'DC' };
// Priority order for placing city labels.
const CITY_ORDER = ['New York City', 'Boston', 'Providence', 'Hartford', 'Philadelphia', 'Washington', 'Baltimore', 'Albany', 'Concord', 'Portland'];
const RAIN_C = '#2f86d6', MIX_C = '#8a5cff';

const hexRgb = h => {
  h = (h || '').trim();
  if (h[0] !== '#') return [128, 128, 128];
  if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
};
const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; };

// Gulf Stream centerline in the Albers pixel frame (leaves Cape Hatteras heading northeast).
const GULF = [[893, 362], [905, 326], [925, 296], [955, 268], [995, 248], [1050, 234]];
// Cold-air streamlines from the Quebec high toward the coast (cubic Beziers, Albers px).
const COLD = [
  [[836, 104], [820, 122], [816, 146], [824, 172]],
  [[850, 110], [846, 130], [850, 150], [858, 174]],
  [[864, 104], [884, 118], [894, 142], [888, 168]],
];
const HIGH = [848, 90];
// Fixed spots over open water where northeast winds blow toward the shore.
const WIND_PTS = [[948, 126], [940, 150], [958, 184], [930, 200], [912, 232], [892, 252], [872, 276], [858, 300]];

export function coastSim(canvas, geo, extra, places, get, onZones) {
  const pts = places.filter(p => COAST_CITIES.includes(p.name) && (p.name !== 'Portland' || p.st === 'ME'));
  const bm = extra.benchmark;
  const ch = extra.capeHatteras;
  const dir = [bm[0] - ch[0], bm[1] - ch[1]], dl = Math.hypot(...dir); dir[0] /= dl; dir[1] /= dl;
  const nrm = [dir[1], -dir[0]]; // points to the northwest (inland)
  const ang = Math.atan2(dir[1], dir[0]);
  const byName = {}; for (const p of pts) byName[p.name] = p;
  const items = CITY_ORDER.map(n => byName[n]).filter(Boolean);
  let lastKey = '';

  // view box in Albers px; the map is drawn well past it so any canvas shape is filled
  const vx0 = 735, vy0 = 70, vx1 = 1000, vy1 = 335;

  // seeded particle pool
  const NP = 380;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pa = new Float32Array(NP * 5);
  for (let i = 0; i < NP * 5; i++) pa[i] = rnd();

  let SC = null, LAY = null;
  const meas = new Map();
  const tw = (c, font, text) => { const k = font + text; let v = meas.get(k); if (v === undefined) { c.font = font; v = c.measureText(text).width; meas.set(k, v); } return v; };

  function rrect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  stage(canvas, (c, w, h, t, dt) => {
    const { off } = get();
    const still = reduce();
    const sc = Math.min(w / (vx1 - vx0), h / (vy1 - vy0));
    const ox = w / 2 - ((vx0 + vx1) / 2) * sc, oy = h / 2 - ((vy0 + vy1) / 2) * sc;
    const P = ([x, y]) => [ox + x * sc, oy + y * sc];
    const dpr = c.getTransform().a || 1;
    const water = css('--water'), land = css('--land'), card = css('--card'), ink = css('--ink'), bg = css('--bg');
    const accent = css('--accent'), line = css('--line'), muted = css('--muted');
    const body = css('--body'), head = css('--head');
    const [br, bgc, bb] = hexRgb(bg);
    const dark = br * 0.299 + bgc * 0.587 + bb * 0.114 < 110;
    const FONT = `700 12px ${body}`;

    /* ================= static scenery (cached) ================= */
    const skey = [w, h, dpr, water, land, card, dark, Math.round(tw(c, FONT, 'Philadelphia'))].join('|');
    if (!SC || SC.key !== skey) {
      const oc = document.createElement('canvas'); oc.width = Math.round(w * dpr); oc.height = Math.round(h * dpr);
      let g = oc.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const ringPath = ring => { ring.forEach((p, i) => { const x = ox + p[0] * sc, y = oy + p[1] * sc; i ? g.lineTo(x, y) : g.moveTo(x, y); }); };
      const polyPath = poly => { for (const ring of poly) { g.moveTo(ox + ring[0][0] * sc, oy + ring[0][1] * sc); ringPath(ring); g.closePath(); } };
      const nearV = ring => { for (let i = 0; i < ring.length; i += 3) { const x = ring[i][0], y = ring[i][1]; if (x > vx0 - 260 && x < vx1 + 260 && y < vy1 + 260 && y > vy0 - 260) return true; } return false; };
      const inView = [];
      for (const st of geo.states) for (const poly of st.p) if (nearV(poly[0])) inView.push(poly);
      const canada = (extra.canada || []).filter(nearV);
      const canPath = () => { for (const r of canada) { g.moveTo(ox + r[0][0] * sc, oy + r[0][1] * sc); ringPath(r); g.closePath(); } };

      // ocean, darkening slowly toward the deep Atlantic
      g.fillStyle = water; g.fillRect(0, 0, w, h);
      const [dx, dy] = P([1010, 330]);
      const og = g.createRadialGradient(dx, dy, 10, dx, dy, 330 * sc);
      og.addColorStop(0, `rgba(2,16,40,${dark ? .42 : .30})`); og.addColorStop(1, 'rgba(2,16,40,0)');
      g.fillStyle = og; g.fillRect(0, 0, w, h);
      // shelf: lighter, shallower water that fades out from every shoreline
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const [wd, a] of [[34, .05], [26, .06], [19, .07], [13, .08], [8, .10], [4, .12]]) {
        g.strokeStyle = `rgba(185,228,255,${dark ? a * 0.9 : a * 1.15})`; g.lineWidth = wd * sc;
        g.beginPath(); for (const poly of inView) polyPath(poly); canPath(); g.stroke();
      }
      // land
      const lr = hexRgb(land), lf = dark ? land : `rgb(${Math.round(lr[0] * .80)},${Math.round(lr[1] * .82)},${Math.round(lr[2] * .82)})`;
      g.fillStyle = lf; g.beginPath(); for (const poly of inView) polyPath(poly); g.fill('evenodd');
      g.beginPath(); canPath(); g.fill();
      g.fillStyle = dark ? 'rgba(120,150,190,.16)' : 'rgba(90,120,170,.16)'; g.fill();
      // soft light from the northwest
      const lg = g.createLinearGradient(0, 0, w, h);
      lg.addColorStop(0, dark ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.18)'); lg.addColorStop(1, 'rgba(0,30,20,.10)');
      g.save(); g.beginPath(); for (const poly of inView) polyPath(poly); g.clip('evenodd'); g.fillStyle = lg; g.fillRect(0, 0, w, h); g.restore();
      const oc2 = document.createElement('canvas'); oc2.width = oc.width; oc2.height = oc.height;
      const g0 = g; const g2 = oc2.getContext('2d'); g2.setTransform(dpr, 0, 0, dpr, 0, 0);
      g = g2;
      // coast line
      g.strokeStyle = dark ? 'rgba(170,215,255,.55)' : 'rgba(10,45,80,.45)'; g.lineWidth = 1.1;
      g.beginPath(); for (const poly of inView) polyPath(poly); canPath(); g.stroke();
      // state lines
      g.strokeStyle = dark ? 'rgba(210,230,245,.30)' : 'rgba(255,255,255,.78)'; g.lineWidth = 1;
      g.beginPath();
      for (const b of geo.borders) { if (!nearV(b)) continue; b.forEach((p, i) => { const x = ox + p[0] * sc, y = oy + p[1] * sc; i ? g.lineTo(x, y) : g.moveTo(x, y); }); }
      g.stroke();
      g = g0;

      // Gulf Stream ribbon, smoothed with Catmull-Rom
      const gp = GULF.map(P), rib = [];
      for (let i = 0; i < gp.length - 1; i++) {
        const p0 = gp[Math.max(0, i - 1)], p1 = gp[i], p2 = gp[i + 1], p3 = gp[Math.min(gp.length - 1, i + 2)];
        for (let k = 0; k < 12; k++) {
          const u = k / 12, u2 = u * u, u3 = u2 * u;
          const cr = j => 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * u3);
          rib.push([cr(0), cr(1)]);
        }
      }
      rib.push(gp[gp.length - 1]);
      for (const [wd, a] of [[22, .13], [15, .2], [9, .3], [4, .42]]) {
        const grad = g.createLinearGradient(rib[0][0], rib[0][1], rib[rib.length - 1][0], rib[rib.length - 1][1]);
        grad.addColorStop(0, `rgba(255,110,40,${a})`); grad.addColorStop(1, `rgba(255,200,80,${a})`);
        g.strokeStyle = grad; g.lineWidth = wd * sc;
        g.beginPath(); rib.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke();
      }
      const rl = [0]; for (let i = 1; i < rib.length; i++) rl.push(rl[i - 1] + Math.hypot(rib[i][0] - rib[i - 1][0], rib[i][1] - rib[i - 1][1]));

      // cold-air halo and isobars around the Canadian high
      const [hx, hy] = P(HIGH);
      const hg = g.createRadialGradient(hx, hy, 4, hx, hy, 70 * sc);
      hg.addColorStop(0, 'rgba(120,200,255,.55)'); hg.addColorStop(.5, 'rgba(120,200,255,.20)'); hg.addColorStop(1, 'rgba(120,200,255,0)');
      g.fillStyle = hg; g.fillRect(0, 0, w, h);
      g.strokeStyle = dark ? 'rgba(190,230,255,.45)' : 'rgba(20,70,130,.38)'; g.lineWidth = 1.2; g.setLineDash([5, 4]);
      for (const r of [16, 27, 40]) { g.beginPath(); g.ellipse(hx, hy, r * sc * 0.9, r * sc * 0.75, -0.3, 0, 7); g.stroke(); }
      g.setLineDash([]);
      SC = { key: skey, oc, oc2, rib, rl, hx, hy };
    }

    /* ================= track geometry ================= */
    // track passes the benchmark shifted along the normal by -off (positive off = farther offshore)
    const base = [bm[0] - nrm[0] * off, bm[1] - nrm[1] * off];
    const S = p => (p[0] - base[0]) * nrm[0] + (p[1] - base[1]) * nrm[1];
    const [bx, by] = P(base);
    const trk = u => P([base[0] + dir[0] * u, base[1] + dir[1] * u]);
    const sPos = (u, s) => P([base[0] + dir[0] * u + nrm[0] * s, base[1] + dir[1] * u + nrm[1] * s]);

    /* ================= layout: labels that never collide (cached) ================= */
    const lkey = skey + '|' + off;
    if (!LAY || LAY.key !== lkey) {
      const occ = [];
      const inflate = (r, m) => [r[0] - m, r[1] - m, r[2] + m, r[3] + m];
      const ov = r => { let a = 0; for (const o of occ) { const iw = Math.min(r[2], o[2]) - Math.max(r[0], o[0]), ih = Math.min(r[3], o[3]) - Math.max(r[1], o[1]); if (iw > 0 && ih > 0) a += iw * ih; } return a; };
      const TH = 16;
      const narrow = w <= 420;
      const nearLab = (text, ax, ay, gap, strict) => {
        const pw = tw(c, FONT, text) + 4;
        const cands = [];
        for (const [rg, pen] of [[gap, 0], [gap + 14, 12]]) {
          cands.push([ax + rg, ay - TH / 2, pen], [ax - rg - pw, ay - TH / 2, pen + 1], [ax - pw / 2, ay - rg - TH + 2, pen + 2], [ax - pw / 2, ay + rg - 2, pen + 3],
            [ax + rg * .6, ay - rg - TH * .6, pen + 4], [ax + rg * .6, ay + rg * .6, pen + 5], [ax - rg * .6 - pw, ay - rg - TH * .6, pen + 6], [ax - rg * .6 - pw, ay + rg * .6, pen + 7]);
        }
        let best = null, bs = 1e9;
        for (const [x0, y0, pen] of cands) {
          const x = clamp(x0, 3, w - 3 - pw), y = clamp(y0, 3, h - 3 - TH), r = [x, y, x + pw, y + TH];
          const o = ov(inflate(r, 2));
          if (strict && o > 0) continue;
          const s = o * 4 + pen + Math.hypot(x + pw / 2 - ax, y + TH / 2 - ay) * 0.02;
          if (s < bs) { bs = s; best = { x, y, w: pw }; }
          if (s < 1) break;
        }
        if (!best) return null;
        occ.push([best.x, best.y, best.x + best.w, best.y + TH]);
        return best;
      };
      const among = (text, anchors, pref, strict) => {
        const pw = tw(c, FONT, text) + 4;
        let best = null, bs = 1e9;
        for (const [ax, ay] of anchors) {
          const x = ax - pw / 2, y = ay - TH / 2;
          if (x < 3 || y < 3 || x + pw > w - 3 || y + TH > h - 3) continue;
          const o = ov(inflate([x, y, x + pw, y + TH], 2));
          if (strict && o > 0) continue;
          const s = o * 4 + Math.hypot(ax - pref[0], ay - pref[1]) * 0.03;
          if (s < bs) { bs = s; best = { x, y, w: pw }; }
        }
        if (best) occ.push([best.x, best.y, best.x + best.w, best.y + TH]);
        return best;
      };
      // visible portion of the track
      let umin = 1e9, umax = -1e9;
      for (let u = -400; u <= 400; u += 4) { const [x, y] = trk(u); if (x > -30 && x < w + 30 && y > -30 && y < h + 30) { umin = Math.min(umin, u); umax = Math.max(umax, u); } }
      if (umin > umax) { umin = -150; umax = 150; }
      // text that runs along a band (parallel to the track), centered in the band
      const along = (text, s, strict) => {
        const len = tw(c, FONT, text) + 4, hl = len / 2;
        let best = null, bs = 1e9;
        for (let u = umin - 40; u <= umax + 40; u += 4) {
          const [cx, cy] = sPos(u, s);
          const ex = dir[0] * hl, ey = dir[1] * hl;
          const x0 = Math.min(cx - ex, cx + ex) - 7, x1 = Math.max(cx - ex, cx + ex) + 7, y0 = Math.min(cy - ey, cy + ey) - 7, y1 = Math.max(cy - ey, cy + ey) + 7;
          if (x0 < 4 || y0 < 4 || x1 > w - 4 || y1 > h - 4) continue;
          const o = ov([x0, y0, x1, y1]);
          if (strict && o > 0) continue;
          const sc2 = o * 4 + Math.abs(u - (umin + umax) / 2) * 0.05;
          if (sc2 < bs) { bs = sc2; best = { cx, cy, len, box: [x0, y0, x1, y1] }; }
        }
        if (best) occ.push(best.box);
        return best;
      };

      const L = { key: lkey, cities: [], zones: [] };
      const [hx, hy] = P(HIGH); occ.push([hx - 17, hy - 17, hx + 17, hy + 17]);
      const [mx, my] = P(bm); occ.push([mx - 11, my - 11, mx + 11, my + 11]);
      L.scale = { x: 12, y: h - 40, w: 34.2 * sc };
      occ.push([6, h - 46, 12 + 34.2 * sc + 62, h - 4]);
      occ.push([w - 40, 4, w - 4, 54]);
      for (const p of pts) { const [x, y] = P([p.x, p.y]); occ.push([x - 6, y - 6, x + 6, y + 6]); }
      const SHOW = new Set(['New York City', 'Boston', 'Philadelphia', 'Washington', 'Albany', 'Portland', 'Hartford']);
      for (const p of items) {
        const [x, y] = P([p.x, p.y]); const z = zoneFor(S([p.x, p.y]));
        const text = SHORT[p.name] || p.name;
        L.cities.push({ p, text, x, y, z, pl: (!narrow || SHOW.has(p.name)) ? nearLab(text, x, y, 8, narrow) : null });
      }
      L.cold = nearLab('Cold air from Canada', hx, hy, 18, narrow);
      L.bm = nearLab('40°N 70°W benchmark', mx, my, 12);
      const gA = []; for (let i = 8; i < SC.rib.length - 2; i += 2) gA.push(SC.rib[i]);
      L.gulf = among('Gulf Stream', gA, [w * 0.7, h * 0.7], narrow);
      if (!narrow) L.wind = nearLab('Northeast winds', ...P(WIND_PTS[2]), 16);
      for (const [text, s, key] of [['Heavy snow', 50, 'heavy'], ['Light snow', 102, 'light'], ['Mix', 18.5, 'mix'], ['Rain', -30, 'rain'], ['Dry', 165, 'dry']]) {
        const pl = along(text, s, false);
        if (pl) L.zones.push({ text, key, pl });
      }
      L.line = along('Rain/snow line', 25, true);
      L.track = along('Storm track', -4, true);
      L.umin = umin; L.umax = umax;
      LAY = L;
    }
    const zonesOut = pts.map(p => [p.name, zoneFor(S([p.x, p.y]))]);
    const zk = zonesOut.map(z => z[1].k).join();
    if (zk !== lastKey) { lastKey = zk; onZones(zonesOut); }

    /* ================= draw ================= */
    c.clearRect(0, 0, w, h);
    c.drawImage(SC.oc, 0, 0, w, h);
    const lowU = still ? (LAY.umin + LAY.umax) * 0.5 : LAY.umin + ((t * 0.045) % 1) * (LAY.umax - LAY.umin);
    const lowVis = still ? 1 : clamp(Math.min((lowU - LAY.umin) / 30, (LAY.umax - lowU) / 30), 0, 1);
    const [lx, ly] = trk(lowU);
    const wlow = [base[0] + dir[0] * lowU, base[1] + dir[1] * lowU];

    // --- precipitation fields in the track frame (y = -S) ---
    c.save();
    c.translate(bx, by); c.rotate(ang);
    {
      const y0 = 110 * sc, y1 = -150 * sc;
      const f = s => clamp((s + 110) / 260, 0, 1);
      const gd = c.createLinearGradient(0, y0, 0, y1);
      const stop = (s, col) => gd.addColorStop(f(s), col);
      const sn = dark ? '226,242,255' : '214,234,255';
      const ln = dark ? '170,205,240' : '196,222,248';
      stop(-110, 'rgba(30,170,190,0)'); stop(-60, 'rgba(30,170,190,.20)'); stop(-20, 'rgba(30,170,195,.32)'); stop(6, 'rgba(35,160,200,.36)');
      stop(13, 'rgba(150,100,255,.52)'); stop(18.5, 'rgba(165,110,255,.58)'); stop(24, 'rgba(150,100,255,.52)');
      stop(28, `rgba(${sn},${dark ? .60 : .82})`); stop(50, `rgba(${sn},${dark ? .74 : .90})`); stop(72, `rgba(${sn},${dark ? .60 : .82})`);
      stop(78, `rgba(${ln},${dark ? .34 : .58})`); stop(104, `rgba(${ln},${dark ? .30 : .50})`); stop(126, `rgba(${ln},${dark ? .16 : .26})`); stop(142, `rgba(${ln},0)`);
      c.fillStyle = gd; c.fillRect(-w * 3, y1, w * 6, y0 - y1);
      // snowfall hatch and soft edges on the snow bands
      c.save(); c.beginPath(); c.rect(-w * 3, -130 * sc, w * 6, 105 * sc); c.clip();
      c.strokeStyle = dark ? 'rgba(255,255,255,.30)' : 'rgba(70,120,185,.36)'; c.lineWidth = 1; c.beginPath();
      const X = Math.hypot(w, h);
      for (let yy = -128 * sc, r = 0; yy < -26 * sc; yy += 13, r++) for (let x = -X + (r % 2) * 8; x < X; x += 16) { c.moveTo(x, yy); c.lineTo(x - 3, yy + 5); }
      c.stroke(); c.restore();
      c.strokeStyle = dark ? 'rgba(200,225,255,.6)' : 'rgba(80,135,200,.75)'; c.lineWidth = 1.2; c.setLineDash([]);
      for (const sv of [75, 130]) { c.beginPath(); c.moveTo(-w * 3, -sv * sc); c.lineTo(w * 3, -sv * sc); c.stroke(); }
      // rain/snow line
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 5; c.beginPath(); c.moveTo(-w * 3, -25 * sc); c.lineTo(w * 3, -25 * sc); c.stroke();
      c.strokeStyle = dark ? '#b79cff' : '#6a3fd0'; c.lineWidth = 2.2; c.stroke();
      // storm track, dashed and flowing toward the northeast
      c.setLineDash([7, 7]); c.lineDashOffset = -t * 14;
      c.strokeStyle = 'rgba(0,25,50,.55)'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(LAY.umin * sc, 0); c.lineTo(LAY.umax * sc, 0); c.stroke();
      c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.stroke();
      c.setLineDash([]);
      const ex = LAY.umax * sc - 6;
      c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,25,50,.6)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(ex + 10, 0); c.lineTo(ex - 4, -6); c.lineTo(ex - 4, 6); c.closePath(); c.fill(); c.stroke();
      // past positions as fading dots
      for (let k = 1; k <= 9; k++) {
        const u = lowU - k * 11; if (u < LAY.umin) break;
        const a = (1 - k / 10) * 0.9 * lowVis;
        c.fillStyle = `rgba(214,47,71,${a})`; c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = 1.2;
        c.beginPath(); c.arc(u * sc, 0, 3.4, 0, 7); c.fill(); c.stroke();
      }
    }
    c.restore();
    c.drawImage(SC.oc2, 0, 0, w, h);

    // --- Gulf Stream flow chevrons ---
    {
      const rib = SC.rib, rl = SC.rl, tot = rl[rl.length - 1];
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.6; c.lineCap = 'round'; c.lineJoin = 'round';
      const n = Math.max(5, Math.round(tot / 46));
      for (let i = 0; i < n; i++) {
        const d = (((i / n) + t * 0.035) % 1) * tot;
        let seg = 1; while (seg < rl.length - 1 && rl[seg] < d) seg++;
        const a = rib[seg - 1], b = rib[seg], f = (d - rl[seg - 1]) / ((rl[seg] - rl[seg - 1]) || 1);
        const x = lerp(a[0], b[0], f), y = lerp(a[1], b[1], f), ux = b[0] - a[0], uy = b[1] - a[1], ul = Math.hypot(ux, uy) || 1;
        const tx = ux / ul, ty = uy / ul, s = 4.5;
        c.beginPath(); c.moveTo(x - tx * s - ty * s, y - ty * s + tx * s); c.lineTo(x + tx * s, y + ty * s); c.lineTo(x - tx * s + ty * s, y - ty * s - tx * s); c.stroke();
      }
    }

    // --- cold-air streamlines from the high ---
    c.lineCap = 'round';
    for (let i = 0; i < COLD.length; i++) {
      const [p0, p1, p2, p3] = COLD[i].map(P);
      c.setLineDash([]);
      c.strokeStyle = 'rgba(0,40,90,.45)'; c.lineWidth = 5; c.beginPath(); c.moveTo(...p0); c.bezierCurveTo(...p1, ...p2, ...p3); c.stroke();
      c.setLineDash([10, 9]); c.lineDashOffset = -t * 16 + i * 5;
      c.strokeStyle = dark ? '#a8e6ff' : '#bff0ff'; c.lineWidth = 2.6; c.stroke();
      c.setLineDash([]);
      const tx = p3[0] - p2[0], ty = p3[1] - p2[1], tl = Math.hypot(tx, ty) || 1, ux = tx / tl, uy = ty / tl;
      c.fillStyle = dark ? '#a8e6ff' : '#e2f8ff'; c.strokeStyle = 'rgba(0,40,90,.7)'; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(p3[0] + ux * 9, p3[1] + uy * 9); c.lineTo(p3[0] - ux * 3 - uy * 6, p3[1] - uy * 3 + ux * 6); c.lineTo(p3[0] - ux * 3 + uy * 6, p3[1] - uy * 3 - ux * 6); c.closePath(); c.fill(); c.stroke();
    }

    // --- comma-shaped cloud shield swirling counterclockwise around the low ---
    {
      const R = 44 * sc, a = lowVis;
      const nw = Math.atan2(nrm[1], nrm[0]) - 0.35;
      c.save(); c.translate(lx, ly);
      const gx = Math.cos(nw) * R * .4, gy = Math.sin(nw) * R * .4;
      const hgd = c.createRadialGradient(gx, gy, 0, gx, gy, R * 1.35);
      hgd.addColorStop(0, `rgba(255,255,255,${.34 * a})`); hgd.addColorStop(.6, `rgba(255,255,255,${.16 * a})`); hgd.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = hgd; c.beginPath(); c.arc(0, 0, R * 1.9, 0, 7); c.fill();
      c.lineCap = 'round';
      for (const [wd, al] of [[R * .62, .09], [R * .4, .12], [R * .2, .16]]) {
        c.strokeStyle = `rgba(255,255,255,${al * a})`; c.lineWidth = wd;
        c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-R * .3, R * .9, -R * 1.0, R * 1.5, -R * 1.9, R * 1.75); c.stroke();
      }
      const N = 7, ph = -t * 0.55;
      for (let k = 0; k < N; k++) {
        const a0 = ph + k * (Math.PI * 2 / N);
        for (const [wd, al, dyv] of [[R * .26, .10, 1.5], [R * .15, .17, 0], [R * .06, .28, 0]]) {
          c.strokeStyle = dyv ? `rgba(20,50,90,${.10 * a})` : `rgba(255,255,255,${al * a})`; c.lineWidth = wd;
          c.beginPath();
          for (let j = 0; j <= 22; j++) {
            const q = j / 22, r0 = 0.18 + q * 0.95, th = a0 + q * 2.5;
            const asym = 1 + 0.5 * Math.cos(th - nw);
            const x = Math.cos(th) * r0 * R * asym, y = Math.sin(th) * r0 * R * asym * 0.92 + dyv;
            j ? c.lineTo(x, y) : c.moveTo(x, y);
          }
          c.stroke();
        }
      }
      c.strokeStyle = dark ? `rgba(200,230,255,${.35 * a})` : `rgba(15,50,90,${.32 * a})`; c.lineWidth = 1.1;
      for (const r of [.55, .95, 1.4]) { c.beginPath(); c.ellipse(Math.cos(nw) * R * .12 * r, Math.sin(nw) * R * .12 * r, R * r * 1.08, R * r * .92, ang, 0, 7); c.stroke(); }
      c.restore();
    }

    // --- precipitation particles (screen space; zone follows position) ---
    {
      c.lineCap = 'round';
      if (dt > 0) for (let i = 0; i < NP; i++) {
        const sp = 0.6 + pa[i * 5 + 2] * 0.8, rainish = pa[i * 5 + 3] < 0.5;
        pa[i * 5 + 1] += (rainish ? 150 : 38 * sp) * dt / h;
        pa[i * 5] -= (rainish ? 40 : 16 * sp) * dt / w;
        if (pa[i * 5 + 1] > 1) { pa[i * 5 + 1] -= 1; pa[i * 5] = rnd(); }
        if (pa[i * 5] < 0) pa[i * 5] += 1;
      }
      const snow = [], rainP = [];
      for (let i = 0; i < NP; i++) {
        const x = pa[i * 5] * w, y = pa[i * 5 + 1] * h;
        const s = ((x - ox) / sc - base[0]) * nrm[0] + ((y - oy) / sc - base[1]) * nrm[1];
        const z = zoneFor(s).k, r = pa[i * 5 + 4], odd = pa[i * 5 + 3] < 0.5;
        if (z === 'heavy') snow.push(i);
        else if (z === 'light') { if (r < 0.5) snow.push(i); }
        else if (z === 'mix') (odd ? rainP : snow).push(i);
        else if (z === 'rain' && s > -100 && r < 0.6) rainP.push(i);
      }
      c.fillStyle = '#fff'; c.strokeStyle = 'rgba(10,50,100,.55)'; c.lineWidth = 0.9;
      c.beginPath(); for (const i of snow) { const x = pa[i * 5] * w, y = pa[i * 5 + 1] * h, rr = 1.5 + pa[i * 5 + 2] * 1.7; c.moveTo(x + rr, y); c.arc(x, y, rr, 0, 7); } c.fill(); c.stroke();
      c.strokeStyle = dark ? 'rgba(150,205,255,.85)' : 'rgba(25,100,190,.8)'; c.lineWidth = 1.4;
      c.beginPath(); for (const i of rainP) { const x = pa[i * 5] * w, y = pa[i * 5 + 1] * h; c.moveTo(x, y); c.lineTo(x - 2.2, y + 7); } c.stroke();
    }

    // --- northeast winds blowing onshore, and winds spiraling into the low ---
    {
      const sx0 = -0.66, sy0 = 0.75;
      c.lineCap = 'round'; c.lineJoin = 'round';
      const arrow = (x1, y1, x2, y2, tx, ty, hs, al) => {
        c.globalAlpha = al;
        c.strokeStyle = 'rgba(8,40,80,.85)'; c.lineWidth = 4.4; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
        const hx2 = -ty, hy2 = tx;
        c.beginPath(); c.moveTo(x2 + tx * hs, y2 + ty * hs); c.lineTo(x2 - tx * (hs - 1) + hx2 * hs, y2 - ty * (hs - 1) + hy2 * hs); c.lineTo(x2 - tx * (hs - 1) - hx2 * hs, y2 - ty * (hs - 1) - hy2 * hs); c.closePath();
        c.fillStyle = 'rgba(8,40,80,.85)'; c.fill(); c.lineWidth = 3; c.stroke();
        c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
        c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x2 + tx * (hs - 1), y2 + ty * (hs - 1)); c.lineTo(x2 - tx * (hs - 1) + hx2 * (hs - 1), y2 - ty * (hs - 1) + hy2 * (hs - 1)); c.lineTo(x2 - tx * (hs - 1) - hx2 * (hs - 1), y2 - ty * (hs - 1) - hy2 * (hs - 1)); c.closePath(); c.fill();
        c.globalAlpha = 1;
      };
      for (let i = 0; i < WIND_PTS.length; i++) {
        const [wx, wy] = WIND_PTS[i];
        const d = Math.hypot(wx - wlow[0], wy - wlow[1]), pw = 0.3 + 0.7 * Math.exp(-d * d / (2 * 75 * 75));
        const [ax, ay] = P([wx, wy]);
        const len = (13 + 20 * pw) * clamp(sc / 1.4, 0.85, 1.3);
        const ph = still ? 0.5 : ((t * 0.5 + i * 0.37) % 1);
        const slide = (ph - 0.5) * len * 0.8;
        const cx = ax + sx0 * slide, cy = ay + sy0 * slide;
        arrow(cx - sx0 * len / 2, cy - sy0 * len / 2, cx + sx0 * len / 2, cy + sy0 * len / 2, sx0, sy0, 5, 0.35 + 0.6 * pw);
      }
      const R = 44 * sc;
      for (let k = 0; k < 8; k++) {
        const th = -t * 0.55 + k * Math.PI / 4 + 0.2, rr = R * 1.18;
        const px = lx + Math.cos(th) * rr, py = ly + Math.sin(th) * rr * 0.92;
        let tx = -Math.sin(th) * 0.9 - Math.cos(th) * 0.45, ty = Math.cos(th) * 0.9 - Math.sin(th) * 0.45; const tl = Math.hypot(tx, ty); tx /= tl; ty /= tl;
        arrow(px - tx * 7.5, py - ty * 7.5, px + tx * 7.5, py + ty * 7.5, tx, ty, 5, 0.85 * lowVis);
      }
    }

    /* ================= markers ================= */
    {
      const { hx, hy } = SC;
      c.fillStyle = '#2b6fd6'; c.strokeStyle = '#fff'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(hx, hy, 13, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.font = `800 16px ${head}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('H', hx, hy + 1);
      const [mx, my] = P(bm);
      c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(mx, my, 6, 0, 7); c.moveTo(mx - 10, my); c.lineTo(mx + 10, my); c.moveTo(mx, my - 10); c.lineTo(mx, my + 10); c.stroke();
      c.strokeStyle = '#0c2236'; c.lineWidth = 1.8; c.stroke();
    }
    if (lowVis > 0) {
      c.save(); c.globalAlpha = lowVis;
      const pr = still ? 0.4 : (t * 0.8) % 1;
      c.strokeStyle = `rgba(214,47,71,${.5 * (1 - pr)})`; c.lineWidth = 2; c.beginPath(); c.arc(lx, ly, 14 + pr * 20, 0, 7); c.stroke();
      c.fillStyle = '#d62f47'; c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.arc(lx, ly, 14, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.font = `800 17px ${head}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('L', lx, ly + 1);
      c.restore();
    }
    // scale bar and north arrow
    {
      const { x, y, w: sw } = LAY.scale;
      c.font = FONT; c.textAlign = 'left'; c.textBaseline = 'middle';
      const lab = '100 mi', lw = tw(c, FONT, lab);
      c.fillStyle = rgba(card, .9); rrect(c, x - 6, y - 4, sw + lw + 26, 34, 8); c.fill(); c.strokeStyle = line; c.lineWidth = 1; c.stroke();
      c.strokeStyle = ink; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y + 8); c.lineTo(x, y + 20); c.moveTo(x, y + 20); c.lineTo(x + sw, y + 20); c.moveTo(x + sw, y + 20); c.lineTo(x + sw, y + 8); c.stroke();
      c.fillStyle = ink; c.fillText(lab, x + sw + 8, y + 16);
      const nx = w - 21, ny = 28;
      c.fillStyle = rgba(card, .9); rrect(c, nx - 15, ny - 22, 30, 46, 9); c.fill(); c.strokeStyle = line; c.stroke();
      c.fillStyle = ink; c.textAlign = 'center'; c.fillText('N', nx, ny - 11);
      c.beginPath(); c.moveTo(nx, ny - 2); c.lineTo(nx - 5, ny + 15); c.lineTo(nx, ny + 11); c.lineTo(nx + 5, ny + 15); c.closePath(); c.fill();
    }

    const halo = (text, x, y, col, align) => {
      c.font = FONT; c.textBaseline = 'middle'; c.textAlign = align || 'left'; c.lineJoin = 'round';
      c.strokeStyle = rgba(bg, .92); c.lineWidth = 4; c.strokeText(text, x, y);
      c.fillStyle = col; c.fillText(text, x, y);
    };
    const plain = (text, pl, col) => { if (pl) halo(text, pl.x + 2, pl.y + 8.5, col || ink); };
    const zcol = { rain: RAIN_C, mix: MIX_C, heavy: '#ffffff', light: '#9ccbf0', none: dark ? '#6d8092' : '#aebbc6' };
    const ztxt = dark ? { heavy: '#ffffff', light: '#cfe6ff', mix: '#cdb8ff', rain: '#9fd0ff', dry: '#aebfcf' } : { heavy: '#0c2236', light: '#2d6aa3', mix: '#6a3fd0', rain: '#1d5fa6', dry: '#47607a' };

    plain('Cold air from Canada', LAY.cold, dark ? '#a8e6ff' : '#1d6aa8');
    plain('40°N 70°W benchmark', LAY.bm);
    plain('Gulf Stream', LAY.gulf, dark ? '#ffb36b' : '#b8550a');
    plain('Northeast winds', LAY.wind);
    const rot = (text, pl, col) => { if (!pl) return; c.save(); c.translate(pl.cx, pl.cy); c.rotate(ang); halo(text, 0, 0, col, 'center'); c.restore(); };
    for (const z of LAY.zones) rot(z.text, z.pl, ztxt[z.key]);
    rot('Rain/snow line', LAY.line, dark ? '#b79cff' : '#6a3fd0');
    rot('Storm track', LAY.track, ink);
    for (const ci of LAY.cities) {
      c.fillStyle = zcol[ci.z.k]; c.strokeStyle = ci.z.k === 'heavy' ? 'rgba(12,34,54,.95)' : 'rgba(12,34,54,.8)'; c.lineWidth = 1.6;
      c.beginPath(); c.arc(ci.x, ci.y, 4.6, 0, 7); c.fill(); c.stroke();
    }
    for (const ci of LAY.cities) plain(ci.text, ci.pl, ink);
  });
}
