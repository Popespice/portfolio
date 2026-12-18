// Simulator: how falling snow cools a column of air (melting + evaporation), 0 to 8,000 ft, 6 storm hours.
import { stage, css, clamp, lerp, reduce, flake, drop } from './common.js';

const N = 41, DZ = 200, ZMAX = 8000, LAPSE = 3.5, RATE = 0.25, TOTAL = 6;
// F of cooling per mm of water melted in one 200 ft layer: 334 J/g, air 1.2 kg/m3 x 1,005 J/kg/K
const K_F = 1.8 * 334000 / (1.2 * 1005 * DZ * 0.3048);
const NP = 260;
const fmt = n => Math.round(n).toLocaleString('en-US');
const fmtT = h => Math.floor(h + 1e-6) + ':' + String(Math.floor(((h + 1e-6) % 1) * 60)).padStart(2, '0');

function stull(Tc, RH) { // wet-bulb in C, Stull (2011), never above the air temperature
  const w = Tc * Math.atan(0.151977 * Math.sqrt(RH + 8.313659)) + Math.atan(Tc + RH) - Math.atan(RH - 1.676331) +
    0.00391838 * Math.pow(RH, 1.5) * Math.atan(0.023101 * RH) - 4.686035;
  return Math.min(Tc, w);
}
function rhFor(TF, twF) { // humidity that gives this wet-bulb at this temperature (wet-bulb is conserved as rain evaporates)
  const Tc = (TF - 32) / 1.8, tw = (twF - 32) / 1.8; let lo = 5, hi = 100;
  for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (stull(Tc, m) < tw) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const rate = p => p < 0.06 ? 'light' : p < 0.12 ? 'moderate' : p < 0.25 ? 'heavy' : 'very heavy';

export function coolSim(canvas, ui) {
  const T = new Float32Array(N), T0 = new Float32Array(N), RH = new Float32Array(N), RH0 = new Float32Array(N);
  const melt = new Float32Array(N), mf = new Float32Array(N), TW0 = new Float32Array(N);
  const S = { Tg: 38, RHg: 70, Pin: 0.15, Pmm: 3.81, zc: 4000, fl0: 1714, simH: 0, run: false, cov: 0, fl: 1714, snow: 714,
    type: 'Rain', avg: 0, mr: 0, mil: 0, lastType: '', seenIso: false, lastTxt: '', done: false, dryMsg: 0, timer: 0, cm: 0, ce: 0, wb0: 38 };
  const px = new Float32Array(NP), pz = new Float32Array(NP), pph = new Float32Array(NP), psz = new Float32Array(NP), pvs = new Float32Array(NP);
  const say = s => { if (s !== S.lastTxt) { S.lastTxt = s; ui.status.textContent = s; } };
  const label = () => { ui.play.textContent = S.run ? 'Pause' : 'Start the storm'; };

  function spawn(i, spread) {
    px[i] = Math.random(); pph[i] = Math.random() * 6.28; psz[i] = 0.7 + Math.random() * 0.7; pvs[i] = 0.8 + Math.random() * 0.4;
    pz[i] = spread ? Math.random() * (S.zc + 500) : S.zc - 100 + Math.random() * Math.min(1800, ZMAX - S.zc + 100);
  }
  function seed(spread) { for (let i = 0; i < NP; i++) spawn(i, spread); }

  function derive() {
    let fl = 0; // freezing level: lowest crossing of 32F going up from the ground
    if (T[0] > 32.05) {
      fl = ZMAX;
      for (let i = 1; i < N; i++) if (T[i] <= 32.05) { fl = (i - 1 + (T[i - 1] - 32) / Math.max(0.01, T[i - 1] - T[i])) * DZ; break; }
    }
    S.fl = fl;
    // how far a falling flake has melted at each height: melting goes with how far the wet-bulb is above 32F,
    // scaled so a flake in an ordinary warm layer (3.5F per 1,000 ft) is half melted about 630 ft below the
    // freezing level and fully melted about 900 ft below it (NWS rules of thumb: 750 to 1,500 ft of warm air turns snow to rain)
    let m = 0, snowZ = -1;
    for (let i = N - 1; i >= 0; i--) {
      const tw = stull((T[i] - 32) / 1.8, Math.min(99, RH[i])) * 1.8 + 32;
      if (i < N - 1) m = Math.min(1, m + Math.max(0, tw - 32) * DZ / 1400);
      if (m < 1e-4) m = 0;
      mf[i] = m;
      if (snowZ < 0 && m >= 0.5) snowZ = i < N - 1 ? (i + (m - 0.5) / Math.max(1e-4, m - mf[i + 1])) * DZ : i * DZ;
    }
    S.snow = snowZ < 0 ? 0 : snowZ; S.mg = mf[0];
    S.wb0 = stull((T[0] - 32) / 1.8, RH[0]) * 1.8 + 32;
    // what reaches the ground follows how melted the flakes are when they land
    // and agrees with the page's wet-bulb rule: snow needs a ground wet-bulb near 33F or colder; above about 35F it is rain
    S.type = S.mg >= 0.85 || S.wb0 > 35.5 ? 'Rain' : S.mg < 0.35 && S.wb0 <= 33.5 ? 'Snow' : 'Rain and snow';
    let s = 0, c = 0; const top = Math.max(1, Math.round(S.fl0 / DZ));
    for (let i = 0; i <= top; i++) { s += T0[i] - T[i]; c++; }
    S.avg = s / c;
    let mr = 0; for (let i = 0; i < N; i++) mr = Math.max(mr, melt[i]);
    S.mr = mr;
  }

  function events() {
    const d0 = S.fl0 - S.fl;
    if (S.simH > 0.02 && !S.dryMsg && S.RHg < 75 && S.simH < 0.6) { S.dryMsg = 1; say('Dry air: snow evaporates and sublimates on the way down, cooling the lower layers toward their wet-bulb temperature.'); }
    if (d0 >= 200) {
      const m = Math.floor(d0 / 600), r = fmt(Math.round(d0 / 100) * 100);
      if (!S.seenIso) { S.seenIso = true; S.mil = m; say('Melting has cooled the layer to 32°F. The freezing level has dropped ' + r + ' ft.'); }
      else if (m > S.mil) { S.mil = m; say('Melting keeps the air at 32°F. The freezing level is down ' + r + ' ft and still sinking.'); }
    }
    if (S.type !== S.lastType) {
      if (S.lastType) {
        if (S.type === 'Snow') say('Snow is reaching the ground. The ground air is at ' + Math.round(T[0]) + '°F.');
        else if (S.type === 'Rain and snow') say('Rain and snow are mixing at the ground as the snow level sinks.');
      }
      S.lastType = S.type;
    }
  }

  function step(dh) {
    melt.fill(0);
    let jt = -1;
    for (let i = N - 1; i >= 0; i--) if (T[i] > 32.05) { jt = i; break; }
    if (jt >= 0) { // melting: first ~1,000 ft below the freezing level; cannot cool air below 32F
      let carry = 0;
      for (let i = jt; i >= Math.max(0, jt - 4); i--) {
        if (T[i] <= 32.05) continue;
        const want = (S.Pmm * 0.2 + carry) * dh * K_F, room = T[i] - 32, use = Math.min(want, room);
        S.cm += use; T[i] = use >= room ? 32 : T[i] - use; carry = (want - use) / K_F / dh; melt[i] += use / dh;
      }
    }
    for (let i = 0; i < N; i++) { // evaporation and sublimation below the cloud
      if (i * DZ >= S.zc || RH[i] > 99.5) continue;
      const tw = Math.min(T[i], TW0[i]);
      const k = 4 * Math.pow(S.Pin / 0.4, 1.2) * (1 - RH[i] / 100) * 2.5, f = 1 - Math.exp(-k * dh);
      if (T[i] > tw) { const dT = (T[i] - tw) * f; S.ce += dT; T[i] -= dT; RH[i] = Math.max(RH[i], rhFor(T[i], tw)); } else RH[i] += (100 - RH[i]) * f;
    }
    if (S.type === 'Snow') S.cov = Math.min(1, S.cov + dh * S.Pin * 5);
  }

  function advance(h) {
    let left = Math.min(h, TOTAL - S.simH);
    while (left > 1e-6) { const d = Math.min(0.02, left); step(d); S.simH += d; left -= d; derive(); events(); }
  }
  function restore() {
    for (let i = 0; i < N; i++) { T[i] = T0[i]; RH[i] = RH0[i]; melt[i] = 0; }
    S.simH = 0; S.cov = 0; S.cm = 0; S.ce = 0; S.seenIso = false; S.mil = 0; S.dryMsg = 0; S.done = false; derive(); S.lastType = S.type;
  }

  function init() {
    clearTimeout(S.timer); S.run = false;
    S.Tg = +ui.t.value; S.RHg = +ui.rh.value; S.Pin = +ui.p.value; S.Pmm = S.Pin * 25.4;
    ui.tv.textContent = S.Tg + '°F'; ui.rhv.textContent = S.RHg + '%'; ui.pv.textContent = S.Pin.toFixed(2) + ' in/hr, ' + rate(S.Pin);
    S.fl0 = (S.Tg - 32) / LAPSE * 1000;
    S.zc = clamp(Math.max(4000, S.fl0 + 1500), 0, 6500);
    for (let i = 0; i < N; i++) {
      const z = i * DZ; T0[i] = S.Tg - LAPSE * z / 1000;
      RH0[i] = z >= S.zc ? 100 : S.RHg + (100 - S.RHg) * z / S.zc;
      TW0[i] = stull((T0[i] - 32) / 1.8, RH0[i]) * 1.8 + 32;
    }
    restore(); label(); S.lastTxt = '';
    if (reduce()) {
      advance(TOTAL); S.done = true; seed(true);
      say('Start (dashed) and the 6-hour result. The freezing level went from ' + fmt(S.fl0) + ' ft to ' + fmt(S.fl) + ' ft. Press Start the storm to step through it.');
    } else { seed(false); say('Ready: ' + S.Tg + '°F at the ground, ' + S.RHg + '% humidity, ' + S.Pin.toFixed(2) + ' in/hr. No new warm air flows in. Press Start the storm.'); }
  }

  function finish() {
    S.run = false; S.done = true; label();
    const d = S.fl0 - S.fl;
    say(d < 150 ? 'Six hours later: this light snowfall barely moved the freezing level.' :
      'Six hours later: the freezing level fell ' + fmt(Math.round(d / 100) * 100) + ' ft, from ' + fmt(S.fl0) + ' ft to ' + fmt(S.fl) + ' ft. The ground is ' + (S.type === 'Snow' ? 'getting snow.' : S.type === 'Rain and snow' ? 'getting rain and snow.' : 'still getting rain.'));
  }

  const MARKS = [0, 1.5, 3, 4.5, 6];
  function stepThrough(k) { // reduced motion: jump through the storm in a few steps
    if (!S.run) return;
    restore(); advance(MARKS[k]); if (MARKS[k] >= TOTAL) S.simH = TOTAL;
    if (k === MARKS.length - 1) { finish(); return; }
    say(k === 0 ? 'At the start. The dashed line is the starting profile.' : 'After ' + MARKS[k] + ' hours the freezing level is at ' + fmt(S.fl) + ' ft.');
    S.timer = setTimeout(() => stepThrough(k + 1), 1200);
  }

  ui.play.addEventListener('click', () => {
    if (reduce()) {
      if (S.run) { clearTimeout(S.timer); S.run = false; label(); return; }
      S.run = true; label(); stepThrough(0); return;
    }
    if (S.done) init();
    S.run = !S.run; label();
    if (S.run && S.simH === 0 && !S.dryMsg) say('The storm begins. Snow forms in the cloud and falls.');
  });
  ui.reset.addEventListener('click', init);
  const onSlide = () => {
    if (S.run) { ui.tv.textContent = ui.t.value + '°F'; ui.rhv.textContent = ui.rh.value + '%'; ui.pv.textContent = (+ui.p.value).toFixed(2) + ' in/hr, ' + rate(+ui.p.value); say('New settings apply when you press Reset.'); }
    else init();
  };
  const vt = () => { ui.t.setAttribute('aria-valuetext', ui.t.value + '°F'); ui.rh.setAttribute('aria-valuetext', ui.rh.value + '%'); ui.p.setAttribute('aria-valuetext', (+ui.p.value).toFixed(2) + ' inches of water per hour, ' + rate(+ui.p.value)); };
  [ui.t, ui.rh, ui.p].forEach(e => e.addEventListener('input', () => { vt(); onSlide(); })); vt();
  init();

  const INK = 'rgba(236,244,255,0.95)', MUT = 'rgba(170,196,226,0.85)';
  function pill(c, text, x, y, align, col, bold) { // y is the vertical center
    c.font = (bold ? '700 ' : '600 ') + '12px ' + css('--body');
    const tw = c.measureText(text).width, pw = tw + 12, ph = 18;
    const x0 = align === 'r' ? x - pw : align === 'c' ? x - pw / 2 : x;
    c.fillStyle = 'rgba(11,30,54,0.86)'; c.beginPath(); c.roundRect(x0, y - ph / 2, pw, ph, 9); c.fill();
    if (col) { c.strokeStyle = col; c.lineWidth = 1; c.stroke(); }
    c.fillStyle = INK; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(text, x0 + 6, y + 0.5);
    return x0;
  }

  function draw(c, w, h, t, dt) {
    if (S.run && dt > 0 && !reduce()) {
      advance(dt * RATE); if (S.simH >= TOTAL - 1e-6) { S.simH = TOTAL; finish(); }
    }
    const narrow = w < 560;
    const bandH = narrow ? 76 : 48, y0 = bandH + 10, yG = h - 98, yTop = y0 + 24, sc = (yG - yTop) / ZMAX;
    const yz = z => yG - z * sc;
    const cw = Math.round(narrow ? w * 0.4 : Math.min(w * 0.4, 440)), pl = 52, pr = 10, pw = cw - pl - pr;
    const xT = f => pl + clamp(f, 0, 50) / 50 * pw;
    const sx0 = cw + 6, sx1 = w - 6, sw = sx1 - sx0;
    const body = css('--body'), head = css('--head');
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';

    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b1f38'); g.addColorStop(1, '#14335a');
    c.fillStyle = g; c.fillRect(0, 0, w, h);

    // ---- readout band
    c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(0, 0, w, bandH);
    c.fillStyle = 'rgba(120,200,255,0.55)'; c.fillRect(0, bandH - 2, w * S.simH / TOTAL, 2);
    const cells = [['Storm time', fmtT(S.simH) + (narrow ? ' h' : ' of 6:00')], ['Freezing level', fmt(S.fl) + ' ft'], ['Snow level', fmt(S.snow) + ' ft'],
      ['Ground air', Math.round(T[0]) + '°F'], ['Average cooling', Math.max(0, S.avg).toFixed(1) + '°F'], ['Ground gets', narrow && S.type === 'Rain and snow' ? 'Mix' : S.type]];
    const cols = narrow ? 3 : 6, cwid = w / cols, rowH = narrow ? 36 : bandH;
    cells.forEach((cl, i) => {
      const cx = (i % cols) * cwid + 12, ry = Math.floor(i / cols) * rowH;
      c.font = '600 12px ' + body; c.fillStyle = MUT; c.fillText(cl[0], cx, ry + (narrow ? 15 : 19));
      c.font = (narrow ? '800 14px ' : '800 16px ') + head; c.fillStyle = i === 5 ? (S.type === 'Snow' ? '#ffffff' : S.type === 'Rain' ? '#8cc8ff' : '#cfe6ff') : INK; c.fillText(cl[1], cx, ry + (narrow ? 32 : 39));
    });

    // ---- chart
    c.font = '700 12px ' + body; c.fillStyle = INK; c.fillText(narrow ? 'Air temperature' : 'Air temperature by height', 10, y0 + 6);
    c.fillStyle = 'rgba(255,255,255,0.035)'; c.fillRect(pl, yTop, pw, yG - yTop);
    c.lineWidth = 1; c.font = '600 12px ' + body; c.textAlign = 'right'; c.textBaseline = 'middle';
    for (let z = 0; z <= ZMAX; z += 2000) {
      c.strokeStyle = 'rgba(160,190,230,0.16)'; c.beginPath(); c.moveTo(pl, yz(z)); c.lineTo(w - 4, yz(z)); c.stroke();
      c.fillStyle = MUT; c.fillText(fmt(z) + ' ft', pl - 6, yz(z));
    }
    const ticks = pw > 150 ? [10, 20, 32, 40, 50] : [10, 32, 50];
    c.textAlign = 'center';
    ticks.forEach(v => {
      const x = xT(v); c.strokeStyle = v === 32 ? 'rgba(150,230,255,0.9)' : 'rgba(160,190,230,0.14)'; c.lineWidth = v === 32 ? 1.8 : 1;
      c.beginPath(); c.moveTo(x, yTop); c.lineTo(x, yG); c.stroke();
      c.fillStyle = v === 32 ? '#9fe6ff' : MUT; c.font = (v === 32 ? '800 ' : '600 ') + '12px ' + body;
      c.fillText(v === 32 ? '32°F' : String(v), x, yG + 13);
    });
    c.fillStyle = MUT; c.font = '600 12px ' + body; c.fillText(narrow ? 'Temp. (°F)' : 'Air temperature (°F)', pl + pw / 2, yG + 31);
    c.textAlign = 'left';
    const x32 = xT(32);
    // fills and profile
    const seg = (i, fn) => { // calls fn(xa,ya,xb,yb,warm) for sub-segments split at 32F
      const ta = T[i], tb = T[i + 1], za = yz(i * DZ), zb = yz((i + 1) * DZ);
      if ((ta - 32) * (tb - 32) < 0) {
        const f = (32 - ta) / (tb - ta), ym = za + (zb - za) * f;
        fn(xT(ta), za, x32, ym, ta > 32); fn(x32, ym, xT(tb), zb, tb > 32);
      } else fn(xT(ta), za, xT(tb), zb, (ta + tb) / 2 > 32.1);
    };
    for (let i = 0; i < N - 1; i++) seg(i, (xa, ya, xb, yb, wm) => {
      c.fillStyle = wm ? 'rgba(255,100,80,0.26)' : 'rgba(90,160,255,0.2)';
      c.beginPath(); c.moveTo(x32, ya); c.lineTo(xa, ya); c.lineTo(xb, yb); c.lineTo(x32, yb); c.closePath(); c.fill();
    });
    c.setLineDash([5, 4]); c.strokeStyle = 'rgba(235,244,255,0.5)'; c.lineWidth = 1.6; c.beginPath();
    for (let i = 0; i < N; i++) { const x = xT(T0[i]), y = yz(i * DZ); i ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke(); c.setLineDash([]);
    c.lineWidth = 3.2; c.lineCap = 'round';
    for (let i = 0; i < N - 1; i++) seg(i, (xa, ya, xb, yb, wm) => {
      c.strokeStyle = wm ? '#ff6b57' : '#6db3ff'; c.beginPath(); c.moveTo(xa, ya); c.lineTo(xb, yb); c.stroke();
    });
    c.lineCap = 'butt';
    c.fillStyle = T[0] > 32.05 ? '#ff6b57' : '#6db3ff'; c.beginPath(); c.arc(xT(T[0]), yG, 4.5, 0, 7); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 1.4; c.stroke();
    const drop0 = S.fl0 - S.fl;
    if (drop0 >= 150) { // freezing level drop arrow
      const ax = pl + pw - 7, ya = yz(S.fl0), yb = yz(S.fl);
      c.strokeStyle = '#9fe6ff'; c.fillStyle = '#9fe6ff'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(ax, ya); c.lineTo(ax, yb - 2); c.stroke();
      c.beginPath(); c.moveTo(ax, yb); c.lineTo(ax - 4, yb - 7); c.lineTo(ax + 4, yb - 7); c.fill();
      pill(c, '\u2212' + fmt(Math.round(drop0 / 100) * 100) + ' ft', ax - 6, (ya + yb) / 2, 'r', '#9fe6ff', true);
    }
    // key for the lines, in place
    c.font = '600 12px ' + body; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.strokeStyle = 'rgba(235,244,255,0.6)'; c.lineWidth = 1.6; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(pl + 6, yTop + 10); c.lineTo(pl + 26, yTop + 10); c.stroke(); c.setLineDash([]);
    c.fillStyle = MUT; c.fillText('start', pl + 31, yTop + 10);
    c.strokeStyle = '#ff6b57'; c.lineWidth = 3; c.beginPath(); c.moveTo(pl + 6, yTop + 27); c.lineTo(pl + 26, yTop + 27); c.stroke();
    c.fillStyle = INK; c.fillText('now', pl + 31, yTop + 27);

    { // where the cooling came from
      const tot = S.cm + S.ce, bx = 10, bw = w - 20, by = h - 34, bh = 14;
      c.font = '600 12px ' + body; c.fillStyle = MUT; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillText('Where the cooling came from', bx, by - 5);
      c.fillStyle = 'rgba(255,255,255,0.1)'; c.beginPath(); c.roundRect(bx, by, bw, bh, 7); c.fill();
      if (tot > 0.05) {
        const mw = bw * S.cm / tot; c.save(); c.beginPath(); c.roundRect(bx, by, bw, bh, 7); c.clip();
        c.fillStyle = '#ff9f55'; c.fillRect(bx, by, mw, bh); c.fillStyle = '#b48cff'; c.fillRect(bx + mw, by, bw - mw, bh); c.restore();
        c.font = '700 12px ' + body; c.textBaseline = 'middle'; c.fillStyle = '#10223a';
        const pm = Math.round(100 * S.cm / tot), pe = 100 - pm;
        if (mw > 92) c.fillText('Melting ' + pm + '%', bx + 8, by + bh / 2 + 0.5);
        if (bw - mw > (narrow ? 112 : 128)) c.fillText((narrow ? 'Evaporation ' : 'Evaporation and sublimation ') + pe + '%', bx + mw + 8, by + bh / 2 + 0.5);
      } else { c.font = '600 12px ' + body; c.textBaseline = 'middle'; c.fillStyle = MUT; c.fillText('Melting and evaporation will fill this bar', bx + 8, by + bh / 2 + 0.5); }
      c.textBaseline = 'alphabetic';
    }
    c.strokeStyle = 'rgba(160,190,230,0.3)'; c.lineWidth = 1; c.beginPath(); c.moveTo(cw + 0.5, y0 - 4); c.lineTo(cw + 0.5, yG + 48); c.stroke();
    drawScene(c, w, h, t, dt, { narrow, y0, yG, yTop, sc, yz, sx0, sx1, sw, body, head, cw, pl });
  }

  function drawScene(c, w, h, t, dt, L) {
    const { narrow, y0, yG, yTop, sc, yz, sx0, sx1, sw, body, head, pl } = L;
    c.save(); c.beginPath(); c.rect(sx0, yTop - 24, sw, yG - yTop + 24); c.clip();
    // air tint by temperature, layer by layer
    const tg = c.createLinearGradient(0, yz(ZMAX), 0, yG);
    for (let i = N - 1; i >= 0; i--) {
      const d = T[i] - 32;
      tg.addColorStop(clamp(1 - i / (N - 1), 0, 1), d > 0.1 ? 'rgba(255,' + Math.round(150 - Math.min(d, 10) * 4) + ',' + Math.round(95 - Math.min(d, 10) * 2) + ',' + (0.2 + Math.min(d, 8) * 0.035).toFixed(3) + ')' : 'rgba(110,185,255,' + (0.14 + Math.min(-d, 14) * 0.008).toFixed(3) + ')');
    }
    c.fillStyle = tg; c.fillRect(sx0, yz(ZMAX), sw, yG - yz(ZMAX));
    // melting heat glow
    const flT = S.fl, zt = flT, zb = Math.max(0, flT - 1000);
    let hs = clamp(S.mr / 6, 0, 1); if (S.simH <= 0) hs = 0;
    // find actual melting extent from melt rates
    let mt = -1, mb = N; for (let i = 0; i < N; i++) if (melt[i] > 0.05) { mt = Math.max(mt, i); mb = Math.min(mb, i); }
    if (mt >= 0 && S.simH > 0) {
      const ya = yz(Math.min(ZMAX, (mt + 1) * DZ)), yb = yz(Math.max(0, (mb - 1) * DZ));
      const gg = c.createLinearGradient(0, ya, 0, yb); gg.addColorStop(0, 'rgba(255,150,70,0)'); gg.addColorStop(0.5, 'rgba(255,150,70,' + (0.18 + 0.28 * hs) + ')'); gg.addColorStop(1, 'rgba(255,150,70,0)');
      c.fillStyle = gg; c.fillRect(sx0, ya, sw, yb - ya);
    }
    // isothermal 32F layer
    let ib = -1, it = -1;
    for (let i = 0; i < N; i++) if (Math.abs(T[i] - 32) < 0.12) { if (ib < 0) ib = i; it = i; } else if (ib >= 0 && i * DZ > S.fl + 400 && T[i] < 31.88) break;
    if (ib >= 0 && it - ib >= 2 && S.simH > 0) {
      const ya = yz((it + 0.5) * DZ), yb = yz((ib - 0.5) * DZ);
      c.fillStyle = 'rgba(140,225,255,0.16)'; c.fillRect(sx0, ya, sw, yb - ya);
      c.strokeStyle = 'rgba(140,225,255,0.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(sx0, ya); c.lineTo(sx1, ya); c.stroke();
      L.iso = [ya, yb];
    } else L.iso = null;
    // cloud deck
    const yc = yz(S.zc);
    const cg = c.createLinearGradient(0, yTop - 24, 0, yc); cg.addColorStop(0, 'rgb(96,116,148)'); cg.addColorStop(1, 'rgb(146,164,190)');
    c.fillStyle = cg; c.fillRect(sx0, yTop - 24, sw, yc - yTop + 24);
    for (let k = 0; k < 14; k++) {
      const bx = sx0 + (k + 0.5) / 14 * sw, r = 13 + 7 * Math.sin(k * 2.3) + (k % 3) * 3;
      c.fillStyle = 'rgb(146,164,190)'; c.beginPath(); c.arc(bx, yc - 2 + 3 * Math.sin(k * 1.7), r, 0, 7); c.fill();
    }
    c.restore();

    // freezing / snow level lines across chart and scene
    const yf = yz(S.fl), ys = yz(S.snow);
    c.lineWidth = 1.6; c.setLineDash([7, 5]); c.strokeStyle = '#9fe6ff'; c.beginPath(); c.moveTo(pl, yf); c.lineTo(w, yf); c.stroke();
    c.setLineDash([]); c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(sx0, ys); c.lineTo(sx1, ys); c.stroke();

    // particles
    c.save(); c.beginPath(); c.rect(sx0, yTop - 24, sw, yG - yTop + 24); c.clip();
    const cnt = Math.round(60 + 190 * Math.min(1, S.Pin / 0.4));
    const run = S.run && dt > 0;
    c.lineCap = 'round';
    for (let i = 0; i < cnt; i++) {
      if (run) {
        const m0 = interp(pz[i]);
        pz[i] -= 46 * (1 + 0.8 * m0) * pvs[i] / sc * dt * (0.5 + psz[i] * 0.5);
        pph[i] += dt * 1.6; px[i] += Math.sin(pph[i]) * 0.012 * dt * (1 - m0 * 0.8);
        if (pz[i] <= 0 || px[i] < 0 || px[i] > 1) spawn(i, false);
      }
      const x = sx0 + 6 + (px[i] % 1) * (sw - 12) + (run ? 0 : 0), z = pz[i], y = yz(z);
      if (z < 0 || y > yG) continue;
      const m = interp(z), r = 3 * psz[i] + 1.1;
      if (m > 0.12 && m < 0.95 && S.simH > 0) { // heat leaving the air into the melting flake
        c.fillStyle = 'rgba(255,160,80,' + (0.22 * hs + 0.1) + ')'; c.beginPath(); c.arc(x, y, r + 4, 0, 7); c.fill();
        if (i % 3 === 0) {
          const o = 8 + 3 * Math.sin(pph[i] * 2); c.strokeStyle = 'rgba(255,175,95,0.85)'; c.lineWidth = 1.2;
          for (const sgn of [-1, 1]) { const ax = x + sgn * o; c.beginPath(); c.moveTo(ax + sgn * 4, y - 3); c.lineTo(ax, y); c.lineTo(ax + sgn * 4, y + 3); c.stroke(); }
        }
      }
      if (m < 0.55) { c.strokeStyle = 'rgba(255,255,255,' + (1 - m * 0.9) + ')'; c.lineWidth = 1.3; crystal(c, x, y, r * (1 - m * 0.5), pph[i] * 0.3); }
      if (m > 0.08 && m < 0.95) { c.fillStyle = 'rgba(200,225,250,' + (0.35 + m * 0.5) + ')'; c.beginPath(); c.arc(x, y, r * (0.5 + m * 0.35) + m, 0, 7); c.fill(); } // slush
      if (m >= 0.8) { c.fillStyle = m > 0.95 ? 'rgba(125,190,255,0.95)' : 'rgba(150,205,255,' + (m - 0.8) * 5 + ')'; drop(c, x, y, r * 0.7 + 0.8); }
    }
    c.lineCap = 'butt'; c.restore();

    // ground
    const gb = yG + 48;
    c.fillStyle = '#243247'; c.fillRect(sx0, yG, sw, gb - yG);
    c.fillStyle = S.type === 'Rain' ? '#2c4a6c' : '#243247'; c.fillRect(sx0, yG, sw, 4);
    if (S.cov > 0.01) {
      const d = 3 + S.cov * 11; c.fillStyle = '#f4f9ff'; c.beginPath(); c.moveTo(sx0, yG + 2);
      for (let k = 0; k <= 24; k++) c.lineTo(sx0 + sw * k / 24, yG - d + 1.6 * Math.sin(k * 1.9));
      c.lineTo(sx1, yG + 2); c.closePath(); c.fill();
    }
    // thermometer
    const tx = sx0 + 16, ty = yG + 8, tb = yG + 40, fr = clamp((T[0] - 20) / 30, 0, 1);
    c.fillStyle = '#e9f3ff'; c.beginPath(); c.roundRect(tx - 3, ty, 6, tb - ty - 3, 3); c.fill();
    c.fillStyle = T[0] > 32.05 ? '#ff5a47' : '#58a6ff'; c.fillRect(tx - 1.5, tb - 4 - fr * (tb - ty - 8), 3, fr * (tb - ty - 8) + 2);
    c.beginPath(); c.arc(tx, tb - 1, 5, 0, 7); c.fill();
    c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    c.font = '700 12px ' + body; c.fillStyle = INK; c.fillText('Ground ' + Math.round(T[0]) + '°F', tx + 12, yG + 20);
    c.font = '800 13px ' + head; c.fillStyle = S.type === 'Rain' ? '#8cc8ff' : '#ffffff'; c.fillText(S.type, tx + 12, yG + 38);
    c.fillStyle = MUT; c.font = '600 12px ' + body; c.textAlign = 'center';
    c.fillText('No new warm air in this column', w / 2, h - 6);

    // labels in place
    c.textAlign = 'left';
    pill(c, 'Cloud base ' + fmt(S.zc) + ' ft', sx0 + 6, Math.max(yTop - 4, yz(S.zc) - 15), 'l', null, false);
    if (S.zc < ZMAX - 900 && !narrow) {} 
    const minRH = Math.min.apply(null, RH.subarray(0, Math.max(1, Math.floor(S.zc / DZ))));
    const yEv = yz(S.zc) + 16;
    if (minRH < 92 && yEv < yG - 30) pill(c, narrow ? 'Dry air: evaporation cools' : 'Dry air: evaporation also cools', sx1 - 4, yEv, 'r', null, false);
    pill(c, 'Freezing level ' + fmt(S.fl) + ' ft', sx0 + 6, yf - 13, 'l', '#9fe6ff', true);
    pill(c, (narrow ? 'Snow lvl ' : 'Snow level ') + fmt(S.snow) + ' ft', sx1 - 4, narrow ? Math.min(ys - 12, yG - 12) : Math.min(ys + 13, yG + 14), 'r', 'rgba(255,255,255,0.9)', true);
    if (mt >= 0 && S.simH > 0) {
      const ym = (yz(Math.min(ZMAX, (mt + 1) * DZ)) + yz(Math.max(0, (mb - 1) * DZ))) / 2;
      if (yz(Math.max(0, (mb - 1) * DZ)) - yz(Math.min(ZMAX, (mt + 1) * DZ)) > 30) pill(c, narrow ? 'Melting cools air' : 'Melting takes heat from the air', sx0 + 6, ym, 'l', '#ffab5f', false);
    }
    if (L.iso && L.iso[1] - L.iso[0] > 50) pill(c, narrow ? 'Held at 32°F' : 'Held at 32°F by melting', sx1 - 4, L.iso[0] + 14, 'r', null, false);
  }
  function crystal(c, x, y, r, a) { // six-sided flake with little branches
    c.save(); c.translate(x, y); c.rotate(a); c.beginPath();
    for (let k = 0; k < 6; k++) {
      const t = k * Math.PI / 3, ca = Math.cos(t), sa = Math.sin(t);
      c.moveTo(0, 0); c.lineTo(ca * r, sa * r);
      if (r > 2.6) { const bx = ca * r * 0.6, by = sa * r * 0.6, q = r * 0.35; c.moveTo(bx, by); c.lineTo(bx + Math.cos(t + 0.9) * q, by + Math.sin(t + 0.9) * q); c.moveTo(bx, by); c.lineTo(bx + Math.cos(t - 0.9) * q, by + Math.sin(t - 0.9) * q); }
    }
    c.stroke(); c.restore();
  }
  function interp(z) { const f = clamp(z / DZ, 0, N - 1.001), i = Math.floor(f); return lerp(mf[i], mf[i + 1], f - i); }

  stage(canvas, draw);
}
