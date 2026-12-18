// Wires the page together: hero, crystal lab, simulators, 3D map, calculators.
import * as THREE from 'three';
import { CrystalView, habit, heroFlake } from './crystal.js';
import { SnowMap, TYPE_COLORS } from './map3d.js';
import { profileSim, precipType } from './sim-precip.js';
import { lakeSim, lakeIntensity } from './sim-lake.js';
import { mountainSim } from './sim-mountain.js';
import { coastSim } from './sim-coast.js';
import { cloudSim } from './sim-cloud.js';
import { steerGame } from './sim-steer.js';
import { coolSim } from './sim-cool.js';
import { deepSim } from './sim-deep.js';

{
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const F = c => Math.round(c * 9 / 5 + 32);
  const fmt = n => n.toLocaleString('en-US');
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Wet-bulb guide thresholds (°F); see the cooling chapter's sources.
  const WB = { snow: 33, mix: 35, note: 'National Weather Service studies use a wet-bulb of about 33°F (0.5°C) to mark the snow level, with the most mixed precipitation between 32°F and 34°F. Stull\'s sea-level formula is typically within about 1°F, occasionally off by up to 2°F.' };

  /* ---------- Hero ---------- */
  // If WebGL is unavailable, fall back to a stub so the rest of the page still works.
  const safeView = (canvas, opts) => {
    try { return new CrystalView(canvas, opts); }
    catch (e) { console.error(e); canvas.hidden = true; return { set() {}, resize() {}, scene: { add() {} }, cam: { position: { setLength() {} } }, ctl: {}, group: {} }; }
  };
  const hero = safeView($('heroCanvas'), { autoSpin: 0.16, dist: 3.5 });
  hero.shift = (w, h) => {
    hero.cam.position.setLength(w > 760 ? 3.9 : 7.6);
    return w > 760 ? [0.24, 0] : [0, 0.22];
  };
  hero.resize();
  hero.speed = 0.3;
  let seed = (Math.random() * 1e9) | 0;
  const small = () => ($('heroCanvas').clientWidth || innerWidth) < 760;
  hero.set(heroFlake(seed, small()));
  $('newFlake').addEventListener('click', () => { seed = (seed * 16807 + 11) % 2147483647; hero.set(heroFlake(seed, small())); });
  // falling snow behind the flake
  {
    const N = 900, pos = new Float32Array(N * 3), sp = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 12; pos[i * 3 + 1] = (Math.random() - 0.5) * 8; pos[i * 3 + 2] = -Math.random() * 8 + 1; sp[i] = 0.2 + Math.random() * 0.5; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.09, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, opacity: 0.85 }));
    hero.scene.add(pts);
    let t = 0;
    hero.onFrame = dt => {
      if (reduce()) return;
      t += dt;
      const a = g.attributes.position;
      for (let i = 0; i < N; i++) {
        let y = a.getY(i) - sp[i] * dt; if (y < -4) y = 4;
        a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(t * 0.6 + i) * dt * 0.05);
      }
      a.needsUpdate = true;
    };
    if (reduce()) hero.ctl.autoRotate = false;
  }

  /* ---------- Inside a cloud ---------- */
  {
    let step = 0, auto = true;
    const cards = [...document.querySelectorAll('#steps .card')];
    const setStep = (i, user) => {
      step = i; if (user) auto = false;
      cards.forEach((c, j) => c.setAttribute('aria-pressed', j === i));
    };
    cards.forEach((c, i) => {
      c.addEventListener('click', e => { if (!e.target.closest('button.g')) setStep(i, true); });
      c.addEventListener('keydown', e => { if (e.target !== c) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStep(i, true); } });
    });
    setInterval(() => { if (auto && !reduce() && !document.hidden) setStep((step + 1) % 4); }, 9000);
    cloudSim($('cloudCanvas'), () => step);
  }

  /* ---------- Crystal lab ---------- */
  const lab = safeView($('labCanvas'), { autoSpin: 0.3, dist: 5 });
  lab.shift = () => [0, -0.12];
  lab.resize();
  lab.speed = 0.45;
  const tempR = $('tempR'), humR = $('humR'), svg = $('diagram');
  const X = T => 50 + (-T / 40) * 535, Yh = s => 350 - s * 320;
  const bands = [
    { a: 0, b: -4, fam: 'p', lo: 'Plates', hi: 'Sectored' },
    { a: -4, b: -10, fam: 'c', lo: 'Columns', hi: 'Needles' },
    { a: -10, b: -22, fam: 'p', lo: 'Plates', hi: 'Stars' },
    { a: -22, b: -40, fam: 'c', lo: 'Columns + plates', hi: 'Rosettes' }
  ];
  const ticks = [[0, '32°F', '0°C'], [-5, '23°F', '-5°C'], [-10, '14°F', '-10°C'], [-15, '5°F', '-15°C'], [-22, '-8°F', '-22°C'], [-30, '-22°F', '-30°C'], [-40, '-40°F', '-40°C']];
  svg.innerHTML = `
    <defs>
      <linearGradient id="gp" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#6cb8ff" stop-opacity=".12"/><stop offset="1" stop-color="#6cb8ff" stop-opacity=".55"/></linearGradient>
      <linearGradient id="gc" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff5a6e" stop-opacity=".1"/><stop offset="1" stop-color="#ff5a6e" stop-opacity=".42"/></linearGradient>
    </defs>
    ${bands.map(b => `<rect x="${X(b.a)}" y="30" width="${X(b.b) - X(b.a)}" height="320" fill="url(#g${b.fam})"/>
      <text class="rl" x="${(X(b.a) + X(b.b)) / 2}" y="338" text-anchor="middle">${b.lo.length > 12 && X(b.b) - X(b.a) < 140 ? b.lo.split(' ')[0] : b.lo}</text>
      <text class="rl${X(b.b) - X(b.a) < 90 ? ' narrow' : ''}" x="${(X(b.a) + X(b.b)) / 2}" y="52" text-anchor="middle">${X(b.b) - X(b.a) < 90 ? b.hi.split(',')[0] : b.hi}</text>`).join('')}
    <ellipse cx="${X(-15)}" cy="${Yh(0.8)}" rx="48" ry="62" fill="none" style="stroke:var(--ice)" stroke-width="2" stroke-dasharray="5 4"/>
    <text class="ss" x="${X(-15)}" y="${Yh(0.8) + 80}" text-anchor="middle" style="font-size:12px">classic snowflakes</text>
    <line x1="50" y1="350" x2="585" y2="350" stroke="currentColor" opacity=".4"/>
    ${ticks.map(([T, f, c]) => `<line x1="${X(T)}" y1="350" x2="${X(T)}" y2="356" stroke="currentColor" opacity=".5"/><text x="${X(T)}" y="372" text-anchor="middle">${f}</text><text class="tc" x="${X(T)}" y="389" text-anchor="middle" opacity=".65" style="font-size:11px">${c}</text>`).join('')}
    <text transform="translate(26 190) rotate(-90)" text-anchor="middle">more water vapor →</text>
    <text x="40" y="346" text-anchor="end" class="tc" style="font-size:11px" opacity=".7">dry</text>
    <text x="40" y="40" text-anchor="end" class="tc" style="font-size:11px" opacity=".7">humid</text>
    <g class="glyphs" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity=".62">${glyphs()}</g>
    <g id="hand"><circle r="15" fill="#fff" style="stroke:var(--ice)" stroke-width="4"/><circle r="4" style="fill:var(--ice)"/></g>`;
  svg.style.color = 'var(--ink)';
  function glyphs() {
    const hex = (x, y, r, rot = 0) => Array.from({ length: 6 }, (_, k) => { const t = k * Math.PI / 3 + rot; return `${(x + r * Math.cos(t)).toFixed(1)},${(y + r * Math.sin(t)).toFixed(1)}`; }).join(' ');
    const arms = (x, y, r, side) => Array.from({ length: 6 }, (_, k) => {
      const t = k * Math.PI / 3 - Math.PI / 2, ex = x + r * Math.cos(t), ey = y + r * Math.sin(t);
      let s = `M${x} ${y}L${ex.toFixed(1)} ${ey.toFixed(1)}`;
      if (side) for (const u of [0.45, 0.72]) {
        const bx = x + r * u * Math.cos(t), by = y + r * u * Math.sin(t), L = r * side * (1 - u);
        for (const d of [-1, 1]) s += `M${bx.toFixed(1)} ${by.toFixed(1)}l${(L * Math.cos(t + d * Math.PI / 3)).toFixed(1)} ${(L * Math.sin(t + d * Math.PI / 3)).toFixed(1)}`;
      }
      return s;
    }).join('');
    const col = (x, y, w, hh) => `<path d="M${x - w} ${y - hh}v${hh * 2}M${x + w} ${y - hh}v${hh * 2}M${x} ${y - hh - 3}v${hh * 2}"/><ellipse cx="${x}" cy="${y - hh}" rx="${w}" ry="3"/><ellipse cx="${x}" cy="${y + hh}" rx="${w}" ry="3"/>`;
    const X1 = (X(0) + X(-4)) / 2, X2 = (X(-4) + X(-10)) / 2, X4 = (X(-22) + X(-40)) / 2;
    return [
      `<polygon points="${hex(X1, 300, 12)}" fill="currentColor" fill-opacity=".12"/><polygon points="${hex(X1, 300, 6)}"/>`,
      `<polygon points="${hex(X1, 104, 13)}"/><path d="${arms(X1, 104, 13, 0)}" stroke-width="1.4"/>`,
      col(X2, 296, 7, 14),
      `<path d="M${X2 - 9} 84l4 40M${X2} 80l0 46M${X2 + 9} 84l-4 40" stroke-width="1.6"/>`,
      `<polygon points="${hex(X(-17.5), 300, 15)}" fill="currentColor" fill-opacity=".12"/>`,
      `<polygon points="${hex(X(-11.5), 228, 13)}"/><path d="${arms(X(-11.5), 228, 13, 0)}" stroke-width="1.4"/>`,
      `<path d="${arms(X(-20), 150, 16, 0.6)}" stroke-width="1.6"/>`,
      col(X4, 296, 5, 12) + `<polygon points="${hex(X4, 282, 12)}" fill="currentColor" fill-opacity=".12"/><polygon points="${hex(X4, 310, 12)}" fill="currentColor" fill-opacity=".12"/>`,
      `<path d="M${X4} 110l-18 -18M${X4} 110l20 -14M${X4} 110l-14 20M${X4} 110l18 16" stroke-width="5" stroke-opacity=".55"/>`,
      `<text x="${X4}" y="238" text-anchor="middle" stroke="none" fill="currentColor" style="font-size:12px" class="tc">very cold: mixed shapes</text>`
    ].join('');
  }
  const hand = svg.querySelector('#hand');
  let curName = '';
  function labUpdate(force) {
    const T = +tempR.value, s = +humR.value;
    hand.setAttribute('transform', `translate(${X(T)},${Yh(s)})`);
    $('tempV').textContent = `${F(T)}°F (${T}°C)`;
    $('humV').textContent = s < 0.3 ? 'Low' : s < 0.6 ? 'Moderate' : s < 0.8 ? 'High' : 'Very high';
    const h = habit(T, s, (Math.random() * 1e6) | 0);
    $('labCond').textContent = `${F(T)}°F, ${$('humV').textContent.toLowerCase()} humidity`;
    if (h.blurb !== curName || force) {
      curName = h.blurb; lab.set(h.pieces);
      $('habitName').textContent = h.name; $('habitBlurb').textContent = h.blurb;
    }
  }
  tempR.addEventListener('input', () => labUpdate()); humR.addEventListener('input', () => labUpdate());
  let dragging = false;
  const fromPtr = e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 600, y = (e.clientY - r.top) / r.height * 400;
    tempR.value = Math.max(-40, Math.min(0, -((x - 50) / 535) * 40)).toFixed(1);
    humR.value = Math.max(0, Math.min(1, (350 - y) / 320)).toFixed(2);
    labUpdate();
  };
  svg.addEventListener('pointerdown', e => { dragging = true; svg.setPointerCapture(e.pointerId); fromPtr(e); });
  svg.addEventListener('pointermove', e => dragging && fromPtr(e));
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) svg.addEventListener(ev, () => { dragging = false; });
  const presets = [['Classic star', -15, 0.62], ['Fernlike star', -15, 0.92], ['Needles', -5, 0.82], ['Hexagonal plate', -14, 0.1], ['Hollow column', -7.5, 0.5], ['Sectored plate', -2, 0.85], ['Bullet rosette', -30, 0.7], ['Capped column', -28, 0.2]];
  $('presets').innerHTML = presets.map((p, i) => `<button type="button" data-i="${i}">${p[0]}</button>`).join('');
  $('presets').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const p = presets[b.dataset.i]; tempR.value = p[1]; humR.value = p[2]; labUpdate(true);
  });
  labUpdate(true);

  /* ---------- Steer a snowflake ---------- */
  steerGame($('steerCanvas'), { start: $('steerStart'), auto: $('steerAuto'), status: $('steerStatus') });

  /* ---------- Cooling effect and depth comparison ---------- */
  coolSim($('coolCanvas'), { t: $('clT'), rh: $('clRH'), p: $('clP'), tv: $('clTV'), rhv: $('clRHV'), pv: $('clPV'), play: $('clPlay'), reset: $('clReset'), status: $('clStatus') });
  deepSim($('deepCanvas'), { presets: $('deepPresets'), range: $('deepR'), value: $('deepV'), status: $('deepStatus') });


  /* ---------- Wet-bulb calculator (Stull 2011) ---------- */
  {
    const toC = f => (f - 32) * 5 / 9, toF = c => c * 9 / 5 + 32;
    const wetBulbC = (T, RH) => T * Math.atan(0.151977 * Math.sqrt(RH + 8.313659)) + Math.atan(T + RH) - Math.atan(RH - 1.676331)
      + 0.00391838 * RH ** 1.5 * Math.atan(0.023101 * RH) - 4.686035;
    const upd = () => {
      const T = +$('wbT').value, RH = +$('wbRH').value;
      $('wbTV').textContent = `${T}°F`; $('wbRHV').textContent = `${RH}%`;
      $('wbT').setAttribute('aria-valuetext', `${T}°F`); $('wbRH').setAttribute('aria-valuetext', `${RH}%`);
      const tw = Math.min(T, toF(wetBulbC(toC(T), RH)));
      const kind = tw <= WB.snow ? 'snow' : tw <= WB.mix ? 'mix' : 'rain';
      $('wbOut').textContent = `Wet bulb ${tw.toFixed(1)}°F`;
      $('wbSay').textContent = kind === 'snow'
        ? (T > 32 ? `It reads ${T}°F, but falling snow can cool this air to about ${Math.round(tw)}°F. Snow is likely if precipitation starts.` : 'Cold enough for snow.')
        : kind === 'mix' ? `Evaporation can cool the air to about ${Math.round(tw)}°F: right on the line, so a rain and snow mix is likely, and heavy precipitation could tip it to snow.`
        : `Even after evaporation, the air stays near ${Math.round(tw)}°F. Rain is likely.`;
      $('wbMark').style.left = `calc(${Math.max(0, Math.min(1, (tw - 27) / 12)) * 100}% - 2px)`;
      if (T - tw < 1 && T > 32) $('wbSay').textContent = `At ${RH}% humidity the air is already close to saturated, so falling snow can barely cool it. At ${T}°F, ${T <= 33 ? 'snow or a mix is likely.' : T <= 35 ? 'a rain and snow mix is likely.' : 'rain is likely.'}`;
      $('wbNote').textContent = `${T <= 23 && RH < 50 ? 'The formula is least reliable in cold, dry air like this. ' : ''}${T - tw >= 1 ? `The gap between ${T}°F and ${tw.toFixed(1)}°F is the cooling that evaporation can do. ` : 'Saturated air cannot cool by evaporation. '}${WB.note}`;
    };
    ['wbT', 'wbRH'].forEach(id => $(id).addEventListener('input', upd));
    upd();
  }

  /* ---------- Snow, sleet or freezing rain ---------- */
  const pv = () => ({ Ta: +$('pTa').value, Tg: +$('pTg').value, D: +$('pD').value });
  function profUpdate() {
    const { Ta, Tg, D } = pv(), r = precipType(Ta, Tg, D);
    $('pTaV').textContent = `${Ta}°F`; $('pTgV').textContent = `${Tg}°F`; $('pDV').textContent = `${fmt(D)} ft`;
    $('pName').textContent = r.name; $('pWhy').textContent = r.why;
  }
  ['pTa', 'pTg', 'pD'].forEach(id => $(id).addEventListener('input', profUpdate));
  const pp = [['Classic snow', 28, 29, 1500], ['Ice storm', 42, 30, 1200], ['Sleet', 36, 28, 2000], ['Deep cold, sleet', 42, 25, 3200], ['Snow at 34°F', 28, 34, 1500], ['Cold rain', 44, 42, 1500]];
  $('pPresets').innerHTML = pp.map((p, i) => `<button type="button" data-i="${i}">${p[0]}</button>`).join('');
  $('pPresets').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const p = pp[b.dataset.i]; $('pTa').value = p[1]; $('pTg').value = p[2]; $('pD').value = p[3]; profUpdate();
  });
  profUpdate();
  profileSim($('profCanvas'), pv);

  /* ---------- Snow machines ---------- */
  document.querySelector('.tabs').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    document.querySelectorAll('.tabs button').forEach(x => { x.setAttribute('aria-pressed', x === b); x.setAttribute('aria-selected', x === b); });
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('on', p.id === 'p-' + b.dataset.p));
  });
  const lv = () => ({ lake: +$('lkW').value, air: +$('lkA').value, fetch: +$('lkF').value, frozen: $('lkI').checked });
  function lakeUpdate() {
    const v = lv(), r = lakeIntensity(v.lake, v.air, v.fetch, v.frozen);
    $('lkWV').textContent = `${v.lake}°F`; $('lkAV').textContent = `${v.air}°F`; $('lkFV').textContent = `${v.fetch} mi`;
    $('lkDT').textContent = `Lake minus air: ${Math.round(r.dT)}°F ${r.dT >= 23 ? '(enough contrast)' : '(needs about 23°F)'}`;
    $('lkName').textContent = r.label; $('lkWhy').textContent = r.why;
  }
  ['lkW', 'lkA', 'lkF', 'lkI'].forEach(id => $(id).addEventListener('input', lakeUpdate));
  $('lkI').addEventListener('change', lakeUpdate);
  lakeUpdate(); lakeSim($('lakeCanvas'), lv);

  const mv = () => ({ moist: +$('mtM').value, temp: +$('mtT').value });
  function mtnUpdate() {
    const { moist, temp } = mv();
    $('mtMV').textContent = moist < 0.3 ? 'Light showers' : moist < 0.7 ? 'Wet Pacific storm' : 'Atmospheric river';
    const wet = moist >= 0.7;
    $('mtTV').textContent = `${temp}°F`;
    const snowFt = Math.max(0, Math.round(((temp - 32) / 3.5 * 1000 - 1000) / 100) * 100);
    $('mtWhy').textContent = (snowFt === 0 ? 'Snow level at sea level: cold enough for snow all the way to the coast. ' : `Snow level near ${fmt(snowFt)} ft. Below it, the storm brings rain; above it, snow piles up on the windward slopes. `) +
      (wet ? (snowFt >= 5000 ? 'A storm this wet but this warm can rain on the ski areas and melt the snowpack.' : 'A storm this wet can bury the upper slopes under several feet.') : 'Air that crosses the crest has already dropped most of its water, so the lee side stays dry.');
  }
  ['mtM', 'mtT'].forEach(id => $(id).addEventListener('input', mtnUpdate));
  mtnUpdate(); mountainSim($('mtnCanvas'), mv);

  function coastUpdate() {
    const o = +$('csO').value;
    $('csOV').textContent = o < -25 ? 'Inland' : o <= 20 ? 'Near the benchmark' : o <= 45 ? 'Offshore' : 'Far offshore';
  }
  $('csO').addEventListener('input', coastUpdate); coastUpdate();

  // South bars
  const sb = [['Milton, FL, Jan 21, 2025', 8.8], ['New Orleans airport, same day', 8], ['New Orleans, old record (1963)', 2.7], ['Atlanta, normal year', 2.2], ['Dallas, normal year', 1.7], ['Houston, normal year', 0.1]];
  $('southBars').innerHTML = sb.map(([n, v]) => `<div class="hb"><span>${n}</span><span class="t"><i style="width:${v / 9 * 100}%"></i></span><b>${v} in</b></div>`).join('');

  /* ---------- 3D map, your snow, months, records, scatter ---------- */
  const LABELS = { lake: 'Lake effect', mountain: 'Mountains and high West', coastal: 'Northeast and Mid-Atlantic', plains: 'Plains and Midwest', south: 'Rarely snowy', alaska: 'Alaska' };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const SEASON = [6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5]; // Jul..Jun
  const PLAY = [9, 10, 11, 0, 1, 2, 3, 4];               // Oct..May
  const SUMMITS = new Set(['Paradise, Mt. Rainier', 'Crater Lake', 'Alta', 'Soda Springs, Donner Pass', 'Mount Washington', 'Tug Hill Plateau']);
  const fmtIn = v => (v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(1)) + ' in';
  const miles = (a, b) => { const R = 3958.8, r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  window.__snow = {};
  Promise.all([fetch('states.json').then(r => r.json()), fetch('places.json').then(r => r.json())]).then(([geo, pl]) => {
    const places = pl.places;
    places.forEach(p => { if (p.name === 'Reno' || p.name === 'Boise') p.type = 'mountain'; });
    const tops = $('mapCanvas').clientWidth < 600
      ? ['Paradise, Mt. Rainier', 'Alta', 'Syracuse', 'Denver', 'New York City']
      : ['Paradise, Mt. Rainier', 'Alta', 'Crater Lake', 'Soda Springs, Donner Pass', 'Syracuse', 'Mount Washington', 'Chicago', 'Denver', 'Valdez', 'New York City'];
    places.forEach(p => { p.top = tops.includes(p.name); });
    const nyc = places.find(p => p.name === 'New York City');
    const active = new Set(Object.keys(LABELS));
    let sel = -1, month = -1; // -1 = average year
    const val = p => month < 0 ? p.snow : (p.m ? p.m[month] : 0);
    const rankOf = p => places.filter(q => q.snow > p.snow).length + 1;
    const mark = () => document.querySelectorAll('#rank li').forEach(li => +li.dataset.i === sel ? li.setAttribute('aria-current', 'true') : li.removeAttribute('aria-current'));
    const mini = (p, hi) => p.m ? `<div class="mini" aria-hidden="true">${SEASON.map(k => `<i class="${k === hi ? 'on' : ''}" style="height:${Math.max(1, p.m[k] / Math.max(...p.m) * 100)}%" title="${MONTHS[k]}: ${p.m[k]} in"></i>`).join('')}</div><div class="minil" aria-hidden="true">${SEASON.map(k => `<span>${MONTHS[k][0]}</span>`).join('')}</div>` : '';
    const pick = i => {
      const p = places[i]; if (!p) return;
      const x = p.snow / nyc.snow, big = p.m ? SEASON.reduce((b, k) => p.m[k] > p.m[b] ? k : b, SEASON[0]) : -1;
      $('pick').innerHTML = `<h3>${esc(p.name)}, ${esc(p.st)}</h3>
        <div class="big">${esc(fmtIn(val(p)))}</div>
        <p style="margin:2px 0 0">${month < 0 ? (p.snow >= 12 ? `About ${(p.snow / 12).toFixed(1)} feet in an average year` : 'Less than a foot in an average year') : `in an average ${MONTH_FULL[month]}, out of ${esc(fmtIn(p.snow))} a year`}${month >= 0 || p === nyc ? '.' : x >= 1.2 ? `, ${x.toFixed(1)} times New York City.` : x < 0.85 ? `, ${Math.round(x * 100)}% of New York City's total.` : ', close to New York City.'}</p>
        ${mini(p, month)}
        <div class="pickstats"><div><b>${big >= 0 ? MONTHS[big] : 'n/a'}</b>snowiest month</div><div><b>${p.days ?? 'n/a'}</b>snowy days a year</div><div><b>${p.jan != null ? Math.round(p.jan) + '°F' : 'n/a'}</b>January average</div></div>
        <p class="note" style="margin:8px 0 0"><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${TYPE_COLORS[p.type]}"></i> ${LABELS[p.type]} · #${rankOf(p)} of ${places.length} · ${p.elev != null ? fmt(p.elev) + ' ft · ' : ''}${esc(p.period)} normals</p>`;
      sel = i; mark();
      const ps2 = $('placeSel'); if (ps2) ps2.value = i;
    };
    const map = new SnowMap($('mapCanvas'), $('labels'), geo, places, pick);
    window.__snow.map = map;
    const apply = () => map.setValues(month < 0 ? null : places.map(p => p.m ? p.m[month] : 0), active, month < 0 ? 1 : 5);
    const rank = () => {
      const list = places.map((p, i) => [p, i]).filter(([p]) => active.has(p.type)).sort((a, b) => val(b[0]) - val(a[0])).slice(0, 12);
      const max = val(list[0]?.[0] || {}) || 1;
      setTimeout(mark);
      $('rank').innerHTML = list.map(([p, i]) => `<li data-i="${i}" tabindex="0"><b>${esc(p.name)}, ${esc(p.st)}</b><em>${esc(fmtIn(val(p)))}</em><span class="bar" style="width:${val(p) / max * 100}%;background:${TYPE_COLORS[p.type]}"></span></li>`).join('');
    };
    const syncFilters = () => document.querySelectorAll('#filters button').forEach(x => x.setAttribute('aria-pressed', active.has(x.dataset.k)));
    $('filters').innerHTML = Object.entries(LABELS).map(([k, l]) => `<button type="button" class="chip" aria-pressed="true" data-k="${k}"><i style="background:${TYPE_COLORS[k]}"></i>${l}</button>`).join('');
    $('filters').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const k = b.dataset.k; active.has(k) ? active.delete(k) : active.add(k);
      if (!active.size) Object.keys(LABELS).forEach(x => active.add(x));
      syncFilters(); apply(); rank();
    });
    const go = e => { const li = e.target.closest('li'); if (li) map.pick(+li.dataset.i, true); };
    const ps = $('placeSel');
    places.map((p, i) => [p, i]).sort((a, b) => a[0].name.localeCompare(b[0].name)).forEach(([p, i]) => {
      const o = document.createElement('option'); o.value = i; o.textContent = `${p.name}, ${p.st}`; ps.appendChild(o);
    });
    const show = i => { const p = places[i]; if (!active.has(p.type)) { active.add(p.type); syncFilters(); apply(); rank(); } map.pick(i, true); };
    ps.addEventListener('change', () => { if (ps.value !== '') show(+ps.value); });
    $('zIn').addEventListener('click', () => map.zoom(0.7));
    $('zOut').addEventListener('click', () => map.zoom(1.4));
    $('zHome').addEventListener('click', () => map.reset());
    $('rank').addEventListener('click', go);
    $('rank').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });

    // Months
    $('monthBtns').innerHTML = `<button type="button" data-m="-1" aria-pressed="true">Year</button>` + PLAY.map(k => `<button type="button" data-m="${k}" aria-pressed="false">${MONTHS[k]}</button>`).join('');
    const setMonth = m => {
      month = m;
      document.querySelectorAll('#monthBtns button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.m === m));
      $('monthTag').textContent = m < 0 ? 'Average year' : `Average ${MONTH_FULL[m]} · columns 5× taller`;
      apply(); rank(); if (sel >= 0) pick(sel);
      $('recToggle').disabled = m >= 0;
    };
    $('monthBtns').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { stopPlay(); setMonth(+b.dataset.m); } });
    let timer = null;
    const stopPlay = () => { if (timer) { clearInterval(timer); timer = null; $('mPlay').textContent = '▶ Play the winter'; } };
    const play = () => {
      if (timer) return;
      let k = 0; setMonth(PLAY[0]); $('mPlay').textContent = '❚❚ Pause';
      timer = setInterval(() => { k++; if (k >= PLAY.length) { stopPlay(); setMonth(-1); return; } setMonth(PLAY[k]); }, reduce() ? 2600 : 1700);
    };
    $('mPlay').addEventListener('click', () => timer ? stopPlay() : play());

    // Record setters
    const recs = (pl.extra.records || []);
    map.setRecords(recs, i => {
      const r = recs[i];
      $('pick').innerHTML = `<h3>${esc(r.name)}</h3><div class="big">${r.name.startsWith('Silver Lake') ? 'about ' : ''}${esc(fmt(r.value))} in</div><p style="margin:2px 0 0">${esc(r.record)}</p><p class="note" style="margin:8px 0 0">Record setter · ${r.elev_ft ? fmt(r.elev_ft) + ' ft' : ''}</p>`;
    });
    $('recToggle').addEventListener('click', () => {
      const on = $('recToggle').getAttribute('aria-pressed') !== 'true';
      $('recToggle').setAttribute('aria-pressed', on); $('recToggle').textContent = on ? 'Hide record setters' : 'Show record setters';
      map.showRecordBeams(on); if (on) map.reset();
    });
    if (!recs.length) $('recToggle').hidden = true;

    // Your snow
    let lookup = null, sugg = [], cur = -1, picked = null, lastQ = null;
    const loadLookup = () => lookup ? Promise.resolve(lookup) : fetch('lookup.json').then(r => r.json()).then(d => (lookup = d));
    const q = $('youQ'), ul = $('youSug');
    const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ,]/g, '').replace(/\s+/g, ' ').trim();
    const setOpen = open => { ul.hidden = !open; q.setAttribute('aria-expanded', open); };
    const suggest = () => {
      if (!lookup) return;
      lastQ = q.value; picked = null; sugg = []; cur = -1;
      const raw = q.value.trim(), t = norm(raw);
      if (!t) { setOpen(false); return; }
      const digits = raw.replace(/[\s-]/g, '');
      if (/^\d{3,9}$/.test(digits)) {
        const zip = digits.slice(0, 5), z = lookup.zip3[zip.slice(0, 3)];
        if (z) sugg = [{ name: `ZIP ${zip}${zip.length < 5 ? '…' : ''} (${z[4]} area)`, lat: z[0], lon: z[1], x: z[2], y: z[3] }];
      } else {
        const [cityPart, stPart] = t.split(',').map(s => s.trim());
        sugg = lookup.cities.filter(c => norm(c[0]).startsWith(cityPart) && (!stPart || c[1].toLowerCase().startsWith(stPart))).slice(0, 6)
          .map(c => ({ name: `${c[0]}, ${c[1]}`, lat: c[2], lon: c[3], x: c[4], y: c[5] }));
      }
      cur = sugg.length ? 0 : -1;
      ul.innerHTML = sugg.length ? sugg.map((s, i) => `<li role="option" id="ys${i}" aria-selected="${i === cur}">${esc(s.name)}</li>`).join('') : `<li aria-disabled="true">No match. Try a nearby larger town (20,000 people or more) or a ZIP code.</li>`;
      if (cur >= 0) q.setAttribute('aria-activedescendant', 'ys0'); else q.removeAttribute('aria-activedescendant');
      setOpen(true);
    };
    const choose = s => {
      setOpen(false);
      if (!s) { if (q.value.trim()) $('youOut').innerHTML = '<p class="note" style="margin:0">No match for that. Try a nearby larger town (20,000 people or more) or a 5-digit ZIP code.</p>'; return; }
      q.value = s.name; picked = s; lastQ = q.value;
      const cands = places.map((p, i) => ({ p, i, d: miles(s, p) })).filter(c => !SUMMITS.has(c.p.name) || c.d <= 25).sort((a, b) => a.d - b.d);
      const n = cands[0], n2 = cands[1], p = n.p;
      const more = places.filter(o => o.snow < p.snow).length;
      const big = p.m ? SEASON.reduce((b, k) => p.m[k] > p.m[b] ? k : b, SEASON[0]) : -1;
      const x = p.snow / nyc.snow;
      const far = n.d > 300;
      $('youOut').innerHTML = `<p style="margin:0">${far ? `No place on this map is near you. The closest one with snowfall records is` : 'Nearest place with snowfall records:'} <b>${esc(p.name)}, ${esc(p.st)}</b>, about ${fmt(Math.round(n.d))} mi away.</p>
        <div class="big">${esc(fmtIn(p.snow))} a year</div>
        <div class="youstats">
          <div><b>${more} of ${places.length - 1}</b>other places on the map get less</div>
          <div><b>${p === nyc ? 'Same as NYC' : x >= 1 ? x.toFixed(1) + '×' : x < 0.01 ? 'Under 1%' : Math.round(x * 100) + '%'}</b>${p === nyc ? '' : x >= 1 ? 'New York City\'s total' : 'of New York City\'s total'}</div>
          <div><b>${big >= 0 && p.m[big] > 0 ? MONTH_FULL[big] : 'n/a'}</b>snowiest month${big >= 0 && p.m[big] > 0 ? ` (${p.m[big]} in)` : ''}</div>
          <div><b>${p.days ?? 'n/a'}</b>days with snow in a typical year</div>
        </div>
        <p class="note" style="margin:10px 0 0">Next closest: ${esc(n2.p.name)}, ${esc(n2.p.st)} (${esc(fmtIn(n2.p.snow))}, ${fmt(Math.round(n2.d))} mi). ${n.d > 60 ? 'Your nearest station is far away, so treat this as a rough guide. ' : ''}Elevation and nearby lakes can change totals a lot over a few miles.</p>`;
      if (!active.has(p.type)) { active.add(p.type); syncFilters(); apply(); rank(); }
      map.setUser({ x: s.x, y: s.y, label: s.name.replace(/ \(.*\)$/, '') });
      map.sel = n.i; pick(n.i);
      map.flyTo(s.x, s.y, 40, Math.max(320, map.base * 0.5));
    };
    q.addEventListener('focus', loadLookup, { once: true });
    q.addEventListener('input', () => loadLookup().then(suggest));
    q.addEventListener('keydown', e => {
      if (ul.hidden || !sugg.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + sugg.length) % sugg.length;
        ul.querySelectorAll('li').forEach((li, i) => li.setAttribute('aria-selected', i === cur));
        q.setAttribute('aria-activedescendant', 'ys' + cur);
      } else if (e.key === 'Escape') setOpen(false);
    });
    ul.addEventListener('pointerdown', e => { const li = e.target.closest('li[id]'); if (li) { e.preventDefault(); choose(sugg[+li.id.slice(2)]); } });
    $('youForm').addEventListener('submit', e => {
      e.preventDefault();
      loadLookup().then(() => {
        if (picked && q.value === lastQ) return choose(picked);
        if (q.value !== lastQ) suggest();
        choose(sugg[Math.max(0, cur)]);
      });
    });
    document.addEventListener('click', e => { if (!e.target.closest('.yousug')) setOpen(false); });

    // Scatter: January temperature vs yearly snowfall
    const sv = $('scatter');
    const drawScatter = () => {
      const W = sv.clientWidth, H = sv.clientHeight; if (!W) return;
      const m = { l: 52, r: 14, t: 14, b: 40 };
      const pts = places.map((p, i) => [p, i]).filter(([p]) => p.jan != null && p.snow > 0);
      const X = t => m.l + (t + 15) / 90 * (W - m.l - m.r);
      const Y = s => m.t + (1 - (Math.log10(s) + 1) / 4) * (H - m.t - m.b);
      const named = new Set(['Paradise, Mt. Rainier', 'Syracuse', 'Fairbanks', 'Bismarck', 'Houston', 'Denver', 'Alta', 'Marquette', 'Atlanta', 'Mount Washington']);
      const narrow = W < 520;
      let s = `<line x1="${X(32)}" x2="${X(32)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--ice)" stroke-dasharray="4 4"/><text x="${X(32) + 4}" y="${H - m.b - 6}">freezing</text>`;
      for (const v of [0.1, 1, 10, 100, 1000]) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v >= 1 ? fmt(v) : v} in</text>`;
      for (const t of [-15, 0, 15, 30, 45, 60, 75]) s += `<text x="${X(t)}" y="${H - m.b + 18}" text-anchor="middle">${t}°F</text>`;
      s += `<text x="${(m.l + W - m.r) / 2}" y="${H - 4}" text-anchor="middle">Average January temperature</text>`;
      for (const [p, i] of pts) {
        s += `<circle class="dot" data-i="${i}" cx="${X(p.jan).toFixed(1)}" cy="${Y(p.snow).toFixed(1)}" r="${narrow ? 5 : 6}" fill="${TYPE_COLORS[p.type]}" stroke="var(--bg)" stroke-width="1.5"><title>${esc(p.name)}, ${esc(p.st)}: ${p.jan}°F in January, ${p.snow} in a year</title></circle>`;
        if (named.has(p.name) && (!narrow || ['Paradise, Mt. Rainier', 'Syracuse', 'Fairbanks', 'Houston'].includes(p.name))) s += `<text x="${(X(p.jan) + 9).toFixed(1)}" y="${(Y(p.snow) + 4).toFixed(1)}" style="fill:var(--ink)">${esc(p.name.replace(', Mt. Rainier', ''))}</text>`;
      }
      sv.innerHTML = s;
    };
    const sro = new ResizeObserver(drawScatter); sro.observe(sv);
    sv.addEventListener('click', e => { const d = e.target.closest('.dot'); if (d) { show(+d.dataset.i); $('map').scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth' }); } });

    rank(); map.pick(places.findIndex(p => p.name === 'Syracuse'));
    const retheme = () => { map.theme(); drawScatter(); };
    new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme);
    Object.assign(window.__snow, { setMonth, show, places, play, stop: stopPlay, choose: name => loadLookup().then(() => { q.value = name; suggest(); choose(sugg[0]); }) });

    coastSim($('coastCanvas'), geo, pl.extra, places, () => ({ off: +$('csO').value }), zones => {
      $('zones').innerHTML = zones.map(([n, z]) => `<li class="${z.k}">${esc(n === 'Portland' ? 'Portland, ME' : n)}: ${z.name}</li>`).join('');
    });
  }).catch(err => {
    $('pick').textContent = 'The 3D map could not start. Reload the page, or try a browser with WebGL turned on.';
    console.error(err);
  });

  /* ---------- Snow math ---------- */
  const RT = [[2, 11], [8, 15], [15, 20], [22, 14], [28, 10], [32, 8], [34, 6]];
  const ratioAt = T => { for (let i = 1; i < RT.length; i++) if (T <= RT[i][0]) { const [a, ra] = RT[i - 1], [b, rb] = RT[i]; return ra + (rb - ra) * (T - a) / (b - a); } return 6; };
  function mathUpdate() {
    const L = +$('mL').value, T = +$('mT').value, r = Math.round(ratioAt(T)), d = L * r;
    const len = +$('mDl').value, wid = +$('mDw').value, lb = Math.round(len * wid * L * 5.2);
    $('mLV').textContent = `${L.toFixed(2)} in`; $('mTV').textContent = `${T}°F`; $('mDlV').textContent = `${len} ft`; $('mDwV').textContent = `${wid} ft`;
    $('mDepth').textContent = `${d.toFixed(d < 10 ? 1 : 0)} in of snow`;
    $('mRatio').textContent = `${r}:1 ratio, ${T >= 30 ? 'heavy, wet snow' : T >= 22 ? 'typical snow' : T >= 10 ? 'light, fluffy powder' : 'fine, cold crystals that pack down'}`;
    $('gS').style.height = '100%'; $('gW').style.height = `${Math.max(1.5, 100 / r)}%`;
    $('gWv').textContent = `${L.toFixed(2)} in`; $('gSv').textContent = `${d.toFixed(d < 10 ? 1 : 0)} in`;
    $('mWeight').textContent = `${fmt(lb)} lb`;
    $('mWhy').textContent = `That is ${(lb / 2000).toFixed(1)} tons of snow on a ${len} by ${wid} ft driveway, ${lb >= 3500 ? `about ${(lb / 3500).toFixed(1)} times the weight of a typical midsize car (about 3,500 lb)` : 'less than the weight of a midsize car'}. Wet snow with the same depth would weigh far more.`;
  }
  ['mL', 'mT', 'mDl', 'mDw'].forEach(id => $(id).addEventListener('input', mathUpdate));
  const mp = [['Wet coastal snow', 1, 32], ['Typical storm', 0.8, 26], ['Fluffy powder', 0.6, 15], ['Arctic cold', 0.3, 4]];
  $('mPresets').innerHTML = mp.map((p, i) => `<button type="button" data-i="${i}">${p[0]}</button>`).join('');
  $('mPresets').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const p = mp[b.dataset.i]; $('mL').value = p[1]; $('mT').value = p[2]; mathUpdate(); });
  mathUpdate();


  /* ---------- Season so far: western snowpack bars ---------- */
  {
    const swe = [['California', 194], ['Nevada', 148], ['Alaska', 114], ['Utah', 98], ['Colorado', 78], ['Wyoming', 73], ['Montana', 66], ['Arizona', 53], ['Idaho (north)', 47], ['Washington', 40], ['Oregon', 38]];
    $('sweBars').innerHTML = swe.map(([n, v]) => `<div class="hb"><span>${n}</span><span class="t"><i style="width:${Math.min(100, v / 2)}%;background:${v >= 100 ? 'var(--ice)' : '#e0663c'}"></i></span><b>${v}%</b></div>`).join('');
  }

  /* ---------- EPA snowpack change by state, 1955-2020 ---------- */
  {
    const st = [['Oregon', -35.24, 52, 54], ['Washington', -28.94, 28, 29], ['Montana', -26.69, 59, 63], ['Idaho', -25.17, 63, 64], ['Nevada', -23.0, 28, 36], ['Utah', -20.49, 58, 63], ['Wyoming', -16.54, 62, 66], ['Colorado', -14.62, 67, 78], ['California', -10.43, 148, 205]];
    $('trendBars').innerHTML = st.map(([n, v, d, s]) => `<div class="hb"><span>${n}</span><span class="t"><i style="width:${Math.abs(v) / 40 * 100}%"></i></span><b>${v.toFixed(0)}%<small style="display:block;font-weight:400;color:var(--muted)">${d} of ${s} sites fell</small></b></div>`).join('');
  }

  /* ---------- Glossary pop-ups ---------- */
  {
    const G = {
      nucleus: ['Ice nucleus', 'A tiny particle, such as clay, desert dust or certain bacteria, whose surface helps a supercooled droplet freeze. Without one, pure droplets can stay liquid to about -36°F (-38°C).'],
      wbf: ['Wegener-Bergeron-Findeisen process', 'In a cloud holding both ice and supercooled droplets, air that is saturated for liquid water is oversaturated for ice, so vapor leaves the droplets and deposits on the ice. Ice crystals grow while droplets shrink.'],
      super: ['Supersaturation', 'Air holding more water vapor than it can keep in balance with a flat ice (or water) surface. The extra vapor is what deposits onto a growing crystal; more of it means faster, branchier growth.'],
      lattice: ['Hexagonal ice lattice', 'In ordinary ice (ice Ih), water molecules bond into rings of six. That geometry is why snow crystals have six sides and six arms.'],
      habit: ['Crystal habit', 'The basic shape a crystal grows into, such as a plate, column or needle. Temperature mostly sets the habit; humidity sets how elaborate it gets.'],
      dendrite: ['Stellar dendrite', 'The classic six-armed, branched snowflake. Its arms grow fastest near 5°F (-15°C) in very humid air, where corners outrun faces and sprout side branches.'],
      graupel: ['Graupel', 'Soft, white pellets made when a snow crystal collects so many frozen cloud droplets (rime) that its shape is hidden.'],
      sleet: ['Sleet', 'In US usage, ice pellets: raindrops or melted flakes that refreeze while falling through a deep cold layer, and bounce when they land.'],
      fzra: ['Freezing rain', 'Rain that falls as liquid through a shallow cold layer and freezes on contact with cold surfaces, building a glaze of clear ice.'],
      lake: ['Lake-effect snow', 'Snow made when cold air crosses a warmer lake, picks up heat and moisture, and dumps it in narrow bands downwind.'],
      fetch: ['Fetch', 'The distance wind travels over open water. A longer fetch lets the air gather more heat and moisture; about 50 mi (80 km) gives flurries and 100 mi (160 km) or more gives significant lake-effect snow.'],
      inversion: ['Inversion', 'A layer where temperature rises with height. It acts as a lid on rising air, capping how tall lake-effect clouds can grow.'],
      mb850: ['850 mb level', 'The height where air pressure is 850 millibars, usually about 5,000 ft up. Forecasters compare its temperature with the lake surface.'],
      orographic: ['Orographic lift', 'Air forced up the side of a mountain range. It cools as it rises, and its moisture condenses into cloud, rain and snow.'],
      shadow: ['Rain shadow', 'The dry side of a mountain range, where air that already dropped its moisture sinks, warms and dries out.'],
      snowlevel: ['Snow level', 'The elevation where falling snow turns to rain, usually about 1,000 ft below the freezing level.'],
      noreaster: ["Nor'easter", 'A strong low-pressure storm that tracks up the East Coast. Its counterclockwise winds blow in from the northeast along the shore, pulling Atlantic moisture into cold air.'],
      benchmark: ['40/70 benchmark', 'The point at 40°N, 70°W, south of Nantucket. A coastal storm tracking near it is a classic setup for heavy snow in the big Northeast cities.'],
      ratio: ['Snow-to-liquid ratio', 'Inches of snow per inch of water it melts down to. About 10 to 1 is the textbook value; fluffy powder can run 20 to 1 or more.'],
      swe: ['Snow water equivalent', 'How much water a snowpack holds: the depth of water you would get if it all melted. It is the number water managers track.'],
      snotel: ['SNOTEL', 'A network of automated snow and weather stations in the western US run by the USDA Natural Resources Conservation Service, reporting snow water equivalent.'],
      albedo: ['Albedo', 'The share of sunlight a surface reflects. Fresh snow reflects most of it; dirty or melting snow much less.'],
      wetbulb: ['Wet-bulb temperature', 'The temperature air would cool to if water evaporated into it until it was saturated. Falling rain or snow pulls the air toward it, so it is a better guide to rain versus snow than the thermometer alone.'],
      latent: ['Latent heat', 'Heat taken in or given off when water changes state without changing temperature. Melting ice absorbs about 334 joules per gram; evaporating water about 2,500.'],
      isothermal: ['Isothermal layer', 'A layer of air with the same temperature from bottom to top. Melting snow can hold a deep layer at exactly 32°F, because it cools the air to freezing but no further.'],
      enso: ['El Niño', 'A periodic warming of the tropical Pacific that shifts the jet stream. Strong events often bring a stormier, wetter southern US and milder winters across the northern tier.']
    };
    const pop = $('gpop');
    let openBtn = null;
    const close = () => { pop.hidden = true; openBtn?.setAttribute('aria-expanded', 'false'); openBtn = null; };
    document.addEventListener('click', e => {
      const b = e.target.closest('button.g');
      if (!b) { if (!e.target.closest('#gpop')) close(); return; }
      const g = G[b.dataset.g]; if (!g) return;
      if (openBtn === b) return close();
      close(); openBtn = b; b.setAttribute('aria-expanded', 'true');
      $('gpopT').textContent = g[0]; $('gpopD').textContent = g[1];
      pop.style.left = '0px'; pop.style.top = '0px'; pop.hidden = false;
      const r = b.getBoundingClientRect(), pw = pop.offsetWidth;
      pop.style.left = Math.max(12, Math.min(innerWidth - pw - 12, r.left + r.width / 2 - pw / 2)) + scrollX + 'px';
      pop.style.top = r.bottom + 8 + scrollY + 'px';
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && openBtn) { const b = openBtn; close(); b.focus(); } });
    document.querySelectorAll('button.g').forEach(b => { b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'gpop'); });
  }

  /* ---------- Low-power mode ---------- */
  {
    const box = $('lowPow');
    box.checked = !!window.__snowLow;
    const setLow = (on, save = true) => {
      window.__snowLow = on; box.checked = on;
      if (save) try { localStorage.setItem('snowLow', on ? '1' : '0'); } catch (e) {}
      dispatchEvent(new Event('snowlowpower'));
      window.__snow.map?.lowPower();
    };
    box.addEventListener('change', () => setLow(box.checked));
    // Auto-detect: measure frame rate while the hero is on screen for the first few seconds.
    let stored = null; try { stored = localStorage.getItem('snowLow'); } catch (e) {}
    if (stored === null && !reduce()) {
      let n = 0, t0 = 0;
      let hid = false; document.addEventListener('visibilitychange', () => { if (document.hidden) hid = true; });
      const tick = t => { if (!t0) t0 = t; n++; if (t - t0 < 3000) requestAnimationFrame(tick); else if (!hid && !document.hidden && n / 3 < 30) setLow(true, false); };
      setTimeout(() => requestAnimationFrame(tick), 1500);
    }
  }

  /* ---------- Guided tour ---------- */
  {
    const click = sel => document.querySelector(sel)?.click();
    const setVals = o => Object.entries(o).forEach(([id, v]) => { const e = $(id); if (!e) return; if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
    const steps = [
      ['formation', 'Every snowflake starts here: supercooled droplets, a speck of dust, and a crystal that grows by stealing their water. Tap the steps under the animation to move through it.', () => click('#steps .card[data-s="0"]')],
      ['lab', 'Temperature picks the shape and humidity picks the detail. This is the classic star, which grows best near 5°F in humid air. Drag the marker to grow others.', () => click('#presets button[data-i="0"]')],
      ['steer', 'Now steer one yourself. The path you take through warmer, colder, wetter and drier air becomes the flake\'s shape. Press Start a new flake, or Let it drift to watch.', () => {}],
      ['falling', 'On the way down, a warm layer a mile up can melt it. This setup makes an ice storm: rain that freezes on contact.', () => click('#pPresets button[data-i="1"]')],
      ['map', 'Where does snow pile up? Watch a winter unfold month by month across 71 places. Then type your own town into "Your snow".', () => window.__snow.play?.()],
      ['engines', 'Lake effect at full power: frigid air over a warm lake with a long run of open water.', () => { click('.tabs button[data-p=lake]'); setVals({ lkW: 50, lkA: -10, lkF: 190, lkI: false }); }],
      ['engines', 'Mountains wring snow out of Pacific storms. A wet storm with a cold coast brings snow almost to sea level.', () => { click('.tabs button[data-p=mtn]'); setVals({ mtM: 0.9, mtT: 38 }); }],
      ['engines', 'A nor\'easter passing near the 40°N 70°W benchmark puts the heaviest snow over the I-95 cities.', () => { click('.tabs button[data-p=coast]'); setVals({ csO: 0 }); }],
      ['season', 'This winter so far: a very strong El Niño, record-warm Great Lakes and record-late first snows across the Midwest.', () => {}],
      ['math', 'Snow is mostly air. The same water can fall as dense, wet snow or as fluffy powder twice as deep.', () => click('#mPresets button[data-i="2"]')],
      ['impacts', 'In the West, snowpack is the water supply, and from 1955 to 2020 it shrank at most of the places it is measured.', () => {}],
      ['records', 'And the records: the most snow in one US season fell on a ski area in Washington.', () => {}]
    ];
    let i = 0, pending = 0;
    const show = () => {
      clearTimeout(pending);
      const [sec, text, act] = steps[i];
      $('tourN').textContent = `Tour · ${i + 1} of ${steps.length}`;
      $('tourT').textContent = text;
      $('tourB').disabled = i === 0;
      $('tourF').textContent = i === steps.length - 1 ? 'Finish' : 'Next';
      $(sec).scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' });
      pending = setTimeout(act, reduce() ? 0 : 600);
    };
    const end = () => { clearTimeout(pending); $('tour').hidden = true; window.__snow.stop?.(); };
    $('tourBtn').addEventListener('click', () => { i = 0; $('tour').hidden = false; show(); $('tourF').focus(); });
    $('tourF').addEventListener('click', () => { if (i >= steps.length - 1) return end(); i++; show(); });
    $('tourB').addEventListener('click', () => { if (i > 0) { i--; show(); } });
    $('tourX').addEventListener('click', end);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('tour').hidden && $('gpop').hidden) end(); });
  }


  /* ---------- Fall speeds and density ladder ---------- */
  {
    const fs = [['Powder (dendrites)', 0.5], ['Graupel', 1.06], ['Dendrites, measured', 1.14], ['Aggregate flakes', 1.37], ['Needles', 1.45], ['Large raindrop', 10, 1]];
    $('fallBars').innerHTML = fs.map(([n, v, r]) => `<div class="hb${r ? ' rain' : ''}"><span>${n}</span><span class="t"><i style="width:${Math.max(2, v / 10 * 100)}%"></i></span><b>${v} m/s<small style="display:block;font-weight:400;color:var(--muted)">${(v * 2.237).toFixed(1)} mph</small></b></div>`).join('');
    const ld = [['Fresh falling snow', 50, 100], ['New snow on top', 100, 200], ['Settled snow', 200, 300], ['Compacted snow', 300, 500], ['Névé', 500, 550], ['Firn', 550, 830], ['Bubbly ice', 830, 917], ['Solid ice', 917, 917]];
    $('ladder').innerHTML = ld.map(([n, lo, hi]) => `<div><span>${n}</span><span class="bar"><i style="width:${hi / 917 * 100}%"></i></span><b>${lo === hi ? lo : lo + ' to ' + hi}</b></div>`).join('');
  }

  /* ---------- Records ---------- */
  const rec = [
    ['Mount Baker Ski Area, WA', 'Most in one season, 1998-99', 1140],
    ['Paradise, Mount Rainier, WA', 'Season, 1971-72', 1122],
    ['Tamarack, CA', 'Deepest snow on the ground, March 1911', 451],
    ['Tamarack, CA', 'Most in one month, January 1911', 390],
    ['Mount Shasta Ski Bowl, CA', 'Most in one storm, February 1959', 189],
    ['Thompson Pass, AK', 'Three days, December 1955', 147],
    ['Silver Lake, CO', 'Most in 24 hours, April 1921', 76],
    ['Central Park, New York City', 'Its biggest storm, January 2016', 27.5]
  ];
  $('recBars').innerHTML = rec.map(([n, w, v]) => `<div class="hb"><span>${n}<small>${w}</small></span><span class="t"><i style="width:${Math.max(1.5, v / 1140 * 100)}%"></i></span><b>${n === 'Silver Lake, CO' ? 'about ' : ''}${fmt(v)} in<small style="display:block;font-weight:400;color:var(--muted)">${n === 'Silver Lake, CO' ? 'about ' : ''}${(v / 12).toFixed(v >= 120 ? 0 : 1)} ft</small></b></div>`).join('');

  /* ---------- Quiz ---------- */
  const qs = [
    ['Is snow actually white?', ['Yes, ice crystals are white', 'No, ice is clear'], 1, 'Ice is clear. Snow looks white because its many crystal faces scatter every color of light about equally. Deep snow can even look blue, since ice absorbs a little red light.'],
    ['Can it snow when it is 40°F outside?', ['Yes', 'No, it has to be 32°F or colder'], 0, 'If the air is dry, falling flakes partly evaporate and cool the air around them. Snow has been reported with surface temperatures in the 40s.'],
    ['At 23°F (-5°C) in humid air, which crystals grow?', ['Six-armed stars', 'Needles', 'Flat hexagonal plates'], 1, 'Needles. Classic stars need colder air, near 5°F (-15°C), and plenty of moisture.'],
    ['How long can a flake take to fall from a cloud 10,000 ft up?', ['About 5 minutes', 'Roughly 45 minutes or more', 'About 3 hours'], 1, 'Most snowflakes drift down at about 1 to 6 feet per second, so the trip can take 45 minutes or more.'],
    ['Why does thunder in a snowstorm sound so faint?', ['Falling snow muffles it', 'Thundersnow makes no thunder at all'], 0, 'Snow muffles the sound, so thundersnow is usually heard only within a few miles of the lightning.'],
    ['What turns "watermelon snow" pink?', ['Iron in the ice', 'An alga living in the snow', 'Frozen berry juice'], 1, 'An alga, Chlamydomonas nivalis, makes reddish pigments to shield itself from ultraviolet light.'],
    ['About how many cloud droplets evaporate to build one large star crystal?', ['About 100', 'About 100,000', 'About 100 million'], 1, 'Roughly 100,000 droplets, each 10 to 20 microns across, give up their water to one large stellar crystal (Libbrecht).'],
    ['Fresh, fluffy snow insulates about as well as what?', ['Solid ice', 'Mineral wool insulation', 'A sheet of steel'], 1, 'Fresh snow conducts heat about as poorly as mineral wool, roughly 55 times worse than solid ice, because it is mostly trapped air.']
  ];
  const quiz = () => {
    $('quizGrid').innerHTML = qs.map(([q, opts, , a], i) => `<div class="card" data-q="${i}"><h3>${q}</h3><div class="opts">${opts.map((o, k) => `<button type="button" data-k="${k}">${o}</button>`).join('')}</div><p class="ans" id="qa${i}">${a}</p></div>`).join('');
    $('qScore').textContent = '0'; $('qOf').textContent = qs.length;
  };
  quiz();
  $('qReset').addEventListener('click', quiz);
  $('quizGrid').addEventListener('click', e => {
    const b = e.target.closest('.opts button'), card = b?.closest('.card'); if (!b || card.classList.contains('done')) return;
    const q = qs[card.dataset.q], k = +b.dataset.k;
    card.classList.add('done');
    card.querySelectorAll('.opts button').forEach(x => { x.disabled = true; if (+x.dataset.k === q[2]) x.classList.add('right'); });
    if (k !== q[2]) b.classList.add('wrong');
    const p = card.querySelector('.ans'); p.textContent = (k === q[2] ? 'Right. ' : 'Not quite. ') + q[3];
    const done = document.querySelectorAll('#quizGrid .done').length, wrong = document.querySelectorAll('#quizGrid .wrong').length;
    $('qScore').textContent = String(done - wrong);
  });
}
