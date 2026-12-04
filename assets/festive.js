/* Festive mode. Loaded only when someone flips the switch in the Appearance menu.
   The page's own rules become wires: a string of glass bulbs hangs from the header like lights from an eave, and
   smaller strings hang from the rule above each section. Snow falls in front of everything with real depth (far
   flakes small, slow and faint; near ones big and soft), drifts on one slow wind that also sways the bulbs, parts
   around the cursor, and settles in little caps on the cards, which shake it off when you hover them. */
(() => {
  'use strict';
  if (window.Festive) return;

  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dark = () => root.dataset.theme === 'dark';
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ss = t => t * t * (3 - 2 * t);
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (h, k) => { const t = k < 0 ? 0 : 255, a = Math.abs(k); return `rgb(${hex(h).map(v => Math.round(v + (t - v) * a)).join(',')})`; };
  const rgba = (h, a) => `rgba(${hex(h).join(',')},${a})`;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

  /* ---------- weather: one slow, gusty wind shared by the snow and the bulbs ---------- */
  let T = 0, WIND = 0;
  // every lit bulb on screen this frame, in viewport coordinates, so passing snow can pick up its color
  let LIGHTS = [];
  const windSeed = rand(0, 500);
  const windAt = t => { t += windSeed; return 9 * Math.sin(t * .067) + 6 * Math.sin(t * .17 + 1.3) + 7 * Math.sin(t * .43 + 4.1) * Math.max(0, Math.sin(t * .041 + .6)) ** 2; };

  /* ---------- pointer, in viewport coordinates; velocity is in px per 16 ms and decays every frame ---------- */
  const ptr = { x: -1e4, y: -1e4, vx: 0, t: 0 };
  function onMove(e) {
    const now = performance.now(), dt = Math.max(8, now - ptr.t);
    if (ptr.t && now - ptr.t < 120) ptr.vx = clamp((e.clientX - ptr.x) / dt * 16, -40, 40);
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = now;
  }
  const onLeave = () => { ptr.x = ptr.y = -1e4; };

  /* ---------- sprites: bulbs are painted once per color and stamped every frame ---------- */
  // classic C7 colors, nudged to sit with the site's red, amber, green and blue
  const BULBS = ['#ff4a3d', '#ffb22e', '#2fd27a', '#3f8cff', '#ff6bb5'];
  const BW = 16, BH = 25, AX = 8, AY = 1, GLASS = 12.2; // sprite box, the clip point, and how far down the glass glows from
  const S = {};
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function bulbSprite(col, lit, dpr) {
    const c = canvas(BW * dpr, BH * dpr), g = c.getContext('2d'); g.scale(dpr, dpr); g.translate(AX, AY);
    const s = 4.6;
    g.beginPath(); g.moveTo(-2.4, s); g.bezierCurveTo(-5.1, s + 2.9, -4.3, s + 10, 0, s + 14); g.bezierCurveTo(4.3, s + 10, 5.1, s + 2.9, 2.4, s); g.closePath();
    const rg = g.createRadialGradient(-.9, s + 5.4, .2, 0, s + 6.4, 8.4);
    if (lit) { rg.addColorStop(0, mix(col, .86)); rg.addColorStop(.3, mix(col, .3)); rg.addColorStop(.68, col); rg.addColorStop(1, mix(col, -.4)); }
    else { rg.addColorStop(0, mix(col, -.38)); rg.addColorStop(.7, mix(col, -.62)); rg.addColorStop(1, mix(col, -.74)); }
    g.fillStyle = rg; g.fill();
    if (!lit) { g.lineWidth = .5; g.strokeStyle = 'rgba(0,0,0,.3)'; g.stroke(); }
    g.beginPath(); g.ellipse(-1.75, s + 4.8, .75, 2.6, -.26, 0, 6.283); g.fillStyle = `rgba(255,255,255,${lit ? .62 : .26})`; g.fill();
    g.beginPath(); g.ellipse(1.6, s + 9.6, .45, 1.2, .3, 0, 6.283); g.fillStyle = `rgba(255,255,255,${lit ? .3 : .1})`; g.fill();
    // the socket, a little ridged cap in dark green plastic
    const sg = g.createLinearGradient(-2.7, 0, 2.7, 0); sg.addColorStop(0, '#2c3c2c'); sg.addColorStop(.4, '#22301f'); sg.addColorStop(1, '#141c13');
    g.fillStyle = sg; rr(g, -2.7, 0, 5.4, 5.6, 1.3); g.fill();
    g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(-1.8, .9, .8, 3.8);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-2.7, 2.2, 5.4, .45); g.fillRect(-2.7, 4.5, 5.4, .55);
    return c;
  }
  function glowSprite(col, R, a, dpr) {
    const c = canvas(2 * R * dpr, 2 * R * dpr), g = c.getContext('2d'); g.scale(dpr, dpr);
    const rg = g.createRadialGradient(R, R, 0, R, R, R);
    rg.addColorStop(0, rgba(col, a)); rg.addColorStop(.14, rgba(col, a * .6)); rg.addColorStop(.42, rgba(col, a * .16)); rg.addColorStop(.72, rgba(col, a * .04)); rg.addColorStop(1, rgba(col, 0));
    g.fillStyle = rg; g.fillRect(0, 0, 2 * R, 2 * R); c.R = R; return c;
  }
  function flakeSprite(light) {
    const R = 32, c = canvas(2 * R, 2 * R), g = c.getContext('2d'), rg = g.createRadialGradient(R, R, 0, R, R, R);
    if (light) { // on paper a white flake vanishes, so it gets a soft cool shadow just below it
      const sh = g.createRadialGradient(R, R + 5, 0, R, R + 5, R * .62);
      sh.addColorStop(0, 'rgba(88,104,134,.42)'); sh.addColorStop(.5, 'rgba(88,104,134,.16)'); sh.addColorStop(1, 'rgba(88,104,134,0)');
      g.fillStyle = sh; g.fillRect(0, 0, 2 * R, 2 * R);
      rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(.36, 'rgba(255,255,255,1)'); rg.addColorStop(.5, 'rgba(250,252,255,.55)'); rg.addColorStop(.66, 'rgba(250,252,255,0)');
    } else {
      rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(.3, 'rgba(246,249,255,.92)'); rg.addColorStop(.58, 'rgba(236,242,255,.32)'); rg.addColorStop(1, 'rgba(236,242,255,0)');
    }
    g.fillStyle = rg; g.fillRect(0, 0, 2 * R, 2 * R); return c;
  }
  function crystalSprite(light) {
    const R = 40, c = canvas(2 * R, 2 * R), g = c.getContext('2d');
    g.translate(R, R); g.lineCap = 'round';
    const arm = () => { g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -R * .78); for (const [p, l] of [[.32, .2], [.55, .16], [.74, .1]]) { g.moveTo(0, -R * p); g.lineTo(-R * l, -R * (p + l * .9)); g.moveTo(0, -R * p); g.lineTo(R * l, -R * (p + l * .9)); } g.stroke(); };
    const pass = (col, w) => { g.strokeStyle = col; g.lineWidth = w; for (let i = 0; i < 6; i++) { arm(); g.rotate(Math.PI / 3); } };
    if (light) { g.shadowColor = 'rgba(70,86,116,.55)'; g.shadowBlur = 5; g.shadowOffsetY = 2.5; } else { g.shadowColor = 'rgba(210,226,255,.95)'; g.shadowBlur = 9; }
    pass('rgba(255,255,255,.97)', 3.1);
    g.shadowBlur = 0; g.shadowOffsetY = 0; g.fillStyle = '#fff';
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, -5.5); g.lineTo(3.2, -1.8); g.lineTo(0, 0); g.lineTo(-3.2, -1.8); g.closePath(); g.fill(); g.rotate(Math.PI / 3); }
    return c;
  }
  function makeSprites() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (S.dpr === dpr) return; S.dpr = dpr;
    S.bulbs = BULBS.map(c => ({ on: bulbSprite(c, true, dpr), off: bulbSprite(c, false, dpr), gD: glowSprite(c, 38, .7, dpr), gL: glowSprite(c, 22, .5, dpr),
      // the mini lights on the section rules: same colors, in the same order, just smaller
      mD: glowSprite(c, 14, .9, dpr), mL: glowSprite(c, 9, .75, dpr), bead: mix(c, -.66), hot: mix(c, .5) }));
    // a flake caught in a bulb's light: white at the heart, the bulb's color around it
    S.tint = BULBS.map(c => { const R = 32, t = canvas(2 * R, 2 * R), g = t.getContext('2d'), rg = g.createRadialGradient(R, R, 0, R, R, R);
      rg.addColorStop(0, 'rgba(255,255,255,.85)'); rg.addColorStop(.2, rgba(c, .95)); rg.addColorStop(.5, rgba(c, .38)); rg.addColorStop(1, rgba(c, 0));
      g.fillStyle = rg; g.fillRect(0, 0, 2 * R, 2 * R); return t; });
    S.flakeD = flakeSprite(false); S.flakeL = flakeSprite(true); S.crysD = crystalSprite(false); S.crysL = crystalSprite(true);
  }

  /* ---------- strings of lights, hung from a rule ---------- */
  // at: where the rule sits on the host. pad: canvas room above the rule. span: hook spacing. per: bulbs per swag.
  const HEADER = { at: 'fixed', kind: 'bulb', span: 162, sag: 13, per: 3, sc: 1.14, hang: 84, tuck: 50, windK: 1 };
  const SECTION = { at: 'top', kind: 'fairy', span: 230, sag: 9, gap: 21, pad: 8, h: 44, windK: 0 };
  const SECTION_ACCENT = { at: 'top', kind: 'bulb', span: 176, sag: 10, per: 3, sc: .8, pad: 8, h: 62, windK: .8 };
  const FOOTER = { at: 'top', kind: 'bulb', span: 160, sag: 10, per: 3, sc: .88, pad: 8, h: 64, windK: .9 };

  class Strand {
    constructor(host, o) {
      this.host = host; this.o = o; this.vis = true;
      this.phase = Math.random(); this.c0 = Math.floor(Math.random() * BULBS.length);
      this.sagJ = Array.from({ length: 64 }, () => rand(.86, 1.14));
      const cv = this.cv = document.createElement('canvas');
      cv.className = 'fx-strand'; cv.setAttribute('aria-hidden', 'true');
      this.tk = 0;
      if (o.at === 'fixed') {
        // the header string lives just behind the header, so it can draw up out of sight beneath it
        cv.classList.add('fx-top'); document.body.appendChild(cv);
      } else { cv.style.height = o.h + 'px'; cv.style.top = `${-o.pad - 1}px`; host.appendChild(cv); }
      this.ctx = cv.getContext('2d');
      this.io = new IntersectionObserver(es => { this.vis = es[es.length - 1].isIntersecting; }, { rootMargin: '80px 0px' });
      this.io.observe(cv);
      this.layout();
    }
    layout() {
      const o = this.o, W = this.host.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1);
      const y0 = o.at === 'fixed' ? Math.round(this.host.getBoundingClientRect().height) - .5 : o.pad + .5;
      if (W === this.W && dpr === this.dpr && y0 === this.y0) return;
      this.W = W; this.dpr = dpr; this.y0 = y0; this.h = o.at === 'fixed' ? Math.ceil(y0 + o.hang) : o.h;
      if (o.at === 'fixed') this.cv.style.height = this.h + 'px';
      this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(this.h * dpr);
      const n = Math.max(2, Math.round(W / o.span)), span = W / n, sh = this.phase * span;
      const wy = x => { const q = (x + sh) / span, k = Math.floor(q), u = q - k; return y0 + .8 + o.sag * this.sagJ[(k + 64) % 64] * 4 * u * (1 - u); };
      this.wy = wy;
      this.hooks = []; for (let k = 0; k <= n + 1; k++) this.hooks.push(k * span - sh);
      const path = new Path2D(), twist = new Path2D(), a = this.hooks[0], b = this.hooks[this.hooks.length - 1];
      for (let x = a; x <= b + 1; x += 2) {
        const y = wy(x), t = y + Math.sin(x * .85) * .55;
        if (x === a) { path.moveTo(x, y); twist.moveTo(x, t); } else { path.lineTo(x, y); twist.lineTo(x, t); }
      }
      this.path = path; this.twist = twist;
      const old = this.bulbs || [];
      this.bulbs = [];
      if (o.kind === 'bulb') {
        let idx = 0;
        for (let k = 0; k < this.hooks.length - 1; k++) for (let i = 0; i < o.per; i++) {
          const x = this.hooks[k] + span * (i + .5) / o.per;
          if (x < -12 || x > W + 12) continue;
          const m = (wy(x + 1) - wy(x - 1)) / 2, th0 = -Math.atan(m) * .55 + rand(-.05, .05);
          this.bulbs.push({ x, y: wy(x), th: th0, th0, w: 0, c: (this.c0 + idx++) % BULBS.length, f: rand(.5, 1.25), p: rand(0, 6.283), flk: 0, ign: .2 + x / W * 1.1 + rand(0, .18), v: 0 });
        }
      } else {
        for (let x = rand(3, o.gap); x < W - 2; x += o.gap * rand(.8, 1.2)) {
          this.bulbs.push({ x, y: wy(x) + .6, c: (this.c0 + this.bulbs.length) % BULBS.length, f: rand(.7, 2.2), p: rand(0, 6.283), sp: 0, ign: .3 + x / W * 1.3 + rand(0, .3), v: 0 });
        }
      }
      // keep ignition progress when only the width changed
      if (old.length && T > 3) this.bulbs.forEach(bb => { bb.ign = 0; });
    }
    frame(dt, offAt) {
      if (!this.vis) return;
      const { ctx, o, W } = this, D = dark(), dpr = this.dpr, isBulb = o.kind === 'bulb', sc = o.sc || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, this.h);
      // the header string is all or nothing: hanging at the top of the page, and once you scroll it draws all the way
      // up under the eave and fades out, so no half-hidden bulbs ever sit over the text. Back at the top it drops again.
      let lift = 0, shown = 1;
      if (o.tuck) {
        const goal = scrollY > 40 ? 1 : 0, prev = this.tk;
        this.tk += (goal - this.tk) * Math.min(1, dt * (reduce ? 99 : 5));
        if (Math.abs(goal - this.tk) < .004) this.tk = goal;
        const dk = this.tk - prev; if (Math.abs(dk) > .002 && !reduce) for (const b of this.bulbs) b.w += dk * rand(-14, 14);
        const k = ss(this.tk), op = (1 - k).toFixed(3); shown = 1 - k;
        if (this.cv.style.opacity !== op) this.cv.style.opacity = op;
        if (this.tk === 1) return; // fully stowed: nothing to draw
        lift = k * o.tuck; ctx.translate(0, -lift);
      }
      const r = this.cv.getBoundingClientRect(), near = isBulb && ptr.y > r.top - 6 && ptr.y < r.bottom + 6 && Math.abs(ptr.vx) > .4;
      const chase = ((T % 21) / 6.5) * (W + 600) - 300; // a soft wave of brightness runs along now and then
      for (const b of this.bulbs) {
        let v, pw;
        if (isBulb) {
          v = .8 + .2 * Math.sin(T * b.f + b.p) + .3 * Math.exp(-(((b.x - chase) / 120) ** 2));
          if (b.flk > 0) { b.flk -= dt; v *= Math.sin(b.flk * 55) > -.2 ? .95 : .2; }
          else if (!reduce && Math.random() < dt * .01) b.flk = rand(.2, .55); // an old bulb, loose in its socket
        } else {
          v = .5 + .32 * Math.sin(T * b.f + b.p);
          if (b.sp > 0) { b.sp -= dt; v += b.sp * 1.6; } else if (!reduce && Math.random() < dt * .05) b.sp = .45;
        }
        // power: bulbs catch left to right with a sputter, and go out right to left when switched off
        pw = T < b.ign ? 0 : T < b.ign + .3 ? (Math.random() < .55 ? 1 : .1) : 1;
        if (offAt != null) { const e = T - (offAt + (1 - b.x / W) * .5); if (e > 0) pw *= Math.max(0, 1 - e / .16); }
        b.v = clamp(v, 0, 1.25) * pw;
        if (isBulb && !reduce) {
          // each bulb is a damped pendulum on its clip, leaning with the wind and knocked by the cursor
          const target = b.th0 + WIND * .006 * o.windK;
          let acc = -52 * (b.th - target) - 3.2 * b.w;
          if (near) {
            const L = GLASS * sc, cx = r.left + b.x + Math.sin(b.th) * L, cy = r.top - lift + b.y + Math.cos(b.th) * L, d = Math.hypot(ptr.x - cx, ptr.y - cy);
            if (d < 22) acc += ptr.vx * 7.5 * (1 - d / 22);
          }
          b.w += acc * dt; b.th = clamp(b.th + b.w * dt, -.95, .95);
        }
      }
      // light first, so the wire and glass sit in their own glow
      ctx.globalCompositeOperation = D ? 'lighter' : 'source-over';
      for (const b of this.bulbs) {
        if (b.v < .02) continue;
        let G, gx, gy;
        if (isBulb) { G = D ? S.bulbs[b.c].gD : S.bulbs[b.c].gL; const L = GLASS * sc; gx = b.x + Math.sin(b.th) * L; gy = b.y + Math.cos(b.th) * L; }
        else { G = D ? S.bulbs[b.c].mD : S.bulbs[b.c].mL; gx = b.x; gy = b.y + 1.5; }
        const R = G.R * (isBulb ? sc : 1);
        const lx = r.left + gx, ly = r.top - lift + gy, reach = isBulb ? (D ? 64 : 44) * sc : (D ? 28 : 20);
        if (shown > .05 && lx > -reach && lx < innerWidth + reach) LIGHTS.push({ x: lx, y: ly, c: b.c, v: b.v * shown, R: reach });
        ctx.globalAlpha = Math.min(1, b.v * (D ? .95 : (isBulb ? .7 : .8)));
        ctx.drawImage(G, gx - R, gy - R, 2 * R, 2 * R);
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      // the wire: a twisted pair of dark green for the big bulbs, a single fine strand of the same green for the mini lights
      if (isBulb) {
        ctx.lineWidth = 1.35; ctx.strokeStyle = D ? '#3a4a36' : '#2b3a29'; ctx.stroke(this.path);
        ctx.lineWidth = .6; ctx.strokeStyle = D ? 'rgba(150,175,140,.3)' : 'rgba(255,255,255,.28)'; ctx.stroke(this.twist);
      } else {
        ctx.lineWidth = .85; ctx.strokeStyle = D ? 'rgba(74,94,70,.9)' : 'rgba(43,58,41,.75)'; ctx.stroke(this.path);
      }
      // little clips where the wire meets the rule
      ctx.fillStyle = D ? '#4a5745' : '#2b3a29';
      const y0 = this.y0;
      for (const x of this.hooks) if (x > -4 && x < W + 4) { ctx.beginPath(); ctx.ellipse(x, y0 + .8, isBulb ? 1.9 : 1.2, isBulb ? 1.4 : 1, 0, 0, 6.283); ctx.fill(); }
      if (isBulb) {
        for (const b of this.bulbs) {
          const sp = S.bulbs[b.c];
          ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(-b.th); ctx.scale(sc, sc);
          ctx.drawImage(sp.off, -AX, -AY, BW, BH);
          if (b.v > .01) { ctx.globalAlpha = Math.min(1, b.v); ctx.drawImage(sp.on, -AX, -AY, BW, BH); }
          ctx.restore();
        }
      } else {
        for (const b of this.bulbs) {
          const y = b.y + 1.5;
          const m = S.bulbs[b.c];
          ctx.globalAlpha = 1; ctx.fillStyle = m.bead;
          ctx.beginPath(); ctx.arc(b.x, y, 1.65, 0, 6.283); ctx.fill();
          if (b.v > .02) {
            ctx.globalAlpha = Math.min(1, b.v); ctx.fillStyle = BULBS[b.c]; ctx.beginPath(); ctx.arc(b.x, y, 1.5, 0, 6.283); ctx.fill();
            ctx.fillStyle = m.hot; ctx.beginPath(); ctx.arc(b.x - .3, y - .3, .75, 0, 6.283); ctx.fill(); // a bright core, like a lit LED
          }
        }
        ctx.globalAlpha = 1;
      }
    }
    destroy() { this.io.disconnect(); this.cv.remove(); }
  }

  /* ---------- snow ---------- */
  class Snow {
    constructor() {
      const cv = this.cv = document.createElement('canvas');
      cv.className = 'fx-snow'; cv.setAttribute('aria-hidden', 'true');
      document.body.appendChild(cv);
      this.ctx = cv.getContext('2d'); this.flakes = []; this.debris = []; this.spawning = true;
      this.size(true);
    }
    size(first) {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1), W = innerWidth, H = innerHeight;
      this.W = W; this.H = H; this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr); this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.round(clamp(W * H / 6800, 48, 240));
      while (this.flakes.length < target) this.flakes.push(this.make({}, true, first));
      if (this.flakes.length > target) this.flakes.length = target;
    }
    make(f, anywhere, first) {
      const z = Math.random() ** 1.7, W = this.W, H = this.H; // most flakes are far away
      f.z = z; f.r = .55 + z * z * 2.7; f.vy = 14 + z * 42 + rand(-3, 3);
      f.amp = 3 + z * 15; f.fr = rand(.35, 1.05); f.ph = rand(0, 6.283); f.a = .28 + z * .66;
      f.cr = z > .8 && Math.random() < .16;
      if (f.cr) { f.r = rand(4.2, 7); f.a = rand(.5, .78); f.vy *= .7; f.amp *= 1.3; }
      f.rot = rand(0, 6.283); f.spin = rand(-.45, .45) * (f.cr ? 1 : 0);
      f.x = rand(-20, W + 20); f.y = anywhere ? rand(-H * .2, H) : rand(-36, -8); f.py = f.y;
      f.born = reduce ? -99 : first ? T + rand(0, 1.8) : anywhere ? T : T - 9; f.dead = false; // reduced motion: a still scatter, shown at once
      return f;
    }
    frame(dt, dS, caps) {
      const W = this.W, H = this.H;
      for (const f of this.flakes) {
        if (f.dead) continue;
        f.py = f.y;
        f.y += f.vy * dt - dS * (.08 + f.z * .34); // a little parallax when the page scrolls
        f.x += (WIND * (.3 + f.z * .7) + Math.cos(T * f.fr + f.ph) * f.amp * f.fr) * dt;
        f.rot += f.spin * dt;
        const dx = f.x - ptr.x, dy = f.y - ptr.y, d2 = dx * dx + dy * dy;
        if (d2 < 7225 && d2 > 1) { const d = Math.sqrt(d2), k = (1 - d / 85) ** 2 * (55 + f.z * 120) * dt; f.x += dx / d * k; f.y += dy / d * k * .45; }
        if (f.x < -30) f.x += W + 60; else if (f.x > W + 30) f.x -= W + 60;
        if (f.y < -70) { f.y += H + 80; f.py = f.y; }
        if (f.y > H + 12 || (caps && f.z > .2 && !f.cr && caps.catch(f))) { if (this.spawning) this.make(f, false); else f.dead = true; }
      }
      for (const p of this.debris) { p.vy += 560 * dt; p.vx *= .985; p.x += (p.vx + WIND * .4) * dt; p.y += p.vy * dt - dS; p.life += dt; }
      if (this.debris.length) this.debris = this.debris.filter(p => p.y < H + 10 && p.life < 2.5);
    }
    burst(pts) { for (const p of pts) this.debris.push(Object.assign({ life: 0 }, p)); }
    draw(fade) {
      const { ctx, W, H } = this, D = dark(), dot = D ? S.flakeD : S.flakeL, crys = D ? S.crysD : S.crysL;
      ctx.clearRect(0, 0, W, H);
      for (const f of this.flakes) {
        if (f.dead) continue;
        const a = f.a * fade * clamp((T - f.born) / 1.4, 0, 1) * (D ? 1 : (f.z < .3 ? .45 : 1));
        if (a < .01) continue;
        ctx.globalAlpha = a;
        if (f.cr) { const s = f.r * 1.5; ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.drawImage(crys, -s, -s, 2 * s, 2 * s); ctx.restore(); }
        else { const s = f.r * 2.7; ctx.drawImage(dot, f.x - s, f.y - s, 2 * s, 2 * s); }
      }
      // flakes drifting past a lit bulb catch its color, brighter the closer they pass and in step with its twinkle
      if (LIGHTS.length) {
        let y0 = 1e9, y1 = -1e9; for (const L of LIGHTS) { if (L.y - L.R < y0) y0 = L.y - L.R; if (L.y + L.R > y1) y1 = L.y + L.R; }
        ctx.globalCompositeOperation = D ? 'lighter' : 'source-over';
        for (const f of this.flakes) {
          if (f.dead || f.y < y0 || f.y > y1) continue;
          const a = f.a * fade * clamp((T - f.born) / 1.4, 0, 1);
          for (const L of LIGHTS) {
            const dx = f.x - L.x, dy = f.y - L.y;
            if (dx > L.R || dx < -L.R || dy > L.R || dy < -L.R) continue;
            const d = Math.sqrt(dx * dx + dy * dy); if (d >= L.R) continue;
            const k = 1 - d / L.R, al = a * Math.min(1, L.v) * (k * k * .7 + k * .3) * (D ? 1.35 : 1.1);
            if (al < .02) continue;
            const ts = (f.cr ? f.r * 1.3 : f.r * 2.7) * (D ? 1.6 : 1.3);
            ctx.globalAlpha = Math.min(1, al); ctx.drawImage(S.tint[L.c], f.x - ts, f.y - ts, 2 * ts, 2 * ts);
          }
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      for (const p of this.debris) { const s = p.r * 2.7; ctx.globalAlpha = .95 * fade * (1 - p.life / 2.5); ctx.drawImage(dot, p.x - s, p.y - s, 2 * s, 2 * s); }
      ctx.globalAlpha = 1;
    }
    destroy() { this.cv.remove(); }
  }

  /* ---------- caps: snow that settles on the cards ---------- */
  const COL = 2, CAPH = 15; // heightmap resolution in px, and canvas room above a ledge
  // the floor is the bottom of the footer, measured from the footer so the drift's own canvas never makes the page longer
  const groundRect = foot => { const r = foot.getBoundingClientRect(); return { left: 0, top: r.bottom, width: document.documentElement.clientWidth, height: 1 }; };
  class Caps {
    constructor(snow) {
      this.snow = snow; this.list = [];
      const layer = this.layer = document.createElement('div');
      layer.className = 'fx-caps'; layer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(layer);
      this.kanban = document.getElementById('kanban');
      const add = (el, max, shakes, ground) => {
        const cv = document.createElement('canvas'); layer.appendChild(cv);
        const L = { el, cv, ctx: cv.getContext('2d'), max, on: false, dirty: true, w: 0, ground: !!ground, caph: ground ? 40 : CAPH };
        this.list.push(L);
        if (shakes) { L.enter = () => this.shake(L); el.addEventListener('pointerenter', L.enter); }
      };
      document.querySelectorAll('.card').forEach(el => add(el, 9, true));
      [['.hero-meta', 5.5], ['.caps', 8.5], ['.composer', 9]].forEach(([q, m]) => { const el = document.querySelector(q); if (el) add(el, m, false); });
      // and a drift along the very bottom of the page, under the footer, that every flake reaching the floor adds to
      const foot = document.querySelector('.foot'); if (foot) add(foot, 30, false, true);
      this.layout();
    }
    seed(L) {
      const n = L.n, ph = [rand(0, 9), rand(0, 9), rand(0, 9)], nz = i => .5 + .22 * Math.sin(i * .09 + ph[0]) + .18 * Math.sin(i * .23 + ph[1]) + .1 * Math.sin(i * .61 + ph[2]);
      const lump = [];
      if (L.ground) for (let k = 0; k < n / 45; k++) lump.push([rand(0, n), rand(16, 60), rand(.15, .45)]); // broad dunes
      else for (let k = 0; k < n / 14; k++) lump.push([rand(0, n), rand(4, 11), rand(.15, .4)]);
      const bump = i => lump.reduce((a, [c, w, h]) => a + h * Math.exp(-(((i - c) / w) ** 2)), 0);
      L.lim = Float32Array.from({ length: n }, (_, i) => .7 + .3 * nz(i) + .25 * bump(i));
      L.h = Float32Array.from({ length: n }, (_, i) => Math.min(L.max * L.lim[i], L.max * (.3 + .28 * nz(i + 40) + bump(i))));
      if (L.ground) for (let it = 0; it < 40; it++) for (let i = 1; i < n - 1; i++) L.h[i] = (L.h[i - 1] + 2 * L.h[i] + L.h[i + 1]) / 4; // start it smooth
    }
    layout() {
      const listView = this.kanban && this.kanban.classList.contains('list');
      for (const L of this.list) {
        const r = L.ground ? groundRect(L.el) : L.el.getBoundingClientRect();
        const on = r.width > 40 && r.height > 0 && !(listView && this.kanban.contains(L.el));
        if (on !== L.on) { L.on = on; L.cv.style.display = on ? '' : 'none'; }
        if (!on) continue;
        const w = Math.round(r.width), x0 = r.left + scrollX, top = Math.round(r.top + scrollY);
        if (w !== L.w) {
          L.w = w; L.n = Math.ceil(w / COL) + 1;
          L.rad = L.ground || L.el.classList.contains('hero-meta') ? 0 : parseFloat(getComputedStyle(L.el).borderTopLeftRadius) || 0;
          this.seed(L); L.dirty = true;
        }
        if (x0 !== L.x0 || top !== L.top) { L.x0 = x0; L.top = top; L.cv.style.left = (x0 - 1) + 'px'; L.cv.style.top = (top - L.caph) + 'px'; }
      }
    }
    catch(f) {
      for (const L of this.list) {
        if (!L.on) continue;
        const y = L.top - scrollY;
        if (y < 70 || f.py > y || f.y < y) continue; // only a flake that crossed this ledge in this frame
        if (!L.ground && f.z < .42) continue; // far flakes fall behind the cards, but everything reaches the floor
        const x = f.x - (L.x0 - scrollX);
        if (x < 2 || x > L.w - 2 || Math.random() > (L.ground ? .9 : .55)) continue; // most fall past the cards in front
        if (!L.ground && L.el.matches(':hover')) continue;
        this.land(L, x, f.r); return true;
      }
      return false;
    }
    land(L, x, r) {
      const c = x / COL, amp = .3 + r * .4, sp = 1.3 + r * .9, h = L.h, lim = L.lim, n = L.n;
      const i0 = Math.max(0, Math.floor(c - sp * 2.5)), i1 = Math.min(n - 1, Math.ceil(c + sp * 2.5));
      for (let i = i0; i <= i1; i++) { const d = (i - c) / sp; h[i] = Math.min(L.max * lim[i], h[i] + amp * Math.exp(-d * d)); }
      // let it slump to a natural angle so it mounds instead of spiking
      const rest = L.ground ? .45 : .9, reach = L.ground ? 10 : 4; // the floor drift settles flatter, into soft dunes
      for (let it = 0; it < (L.ground ? 6 : 3); it++) for (let i = Math.max(0, i0 - reach); i < Math.min(n - 1, i1 + reach); i++) {
        const d = h[i] - h[i + 1];
        if (Math.abs(d) > rest) { const m = (Math.abs(d) - rest) / 2 * Math.sign(d); h[i] -= m; h[i + 1] += m; }
      }
      L.dirty = true;
    }
    shake(L) {
      if (!L.on || reduce) return;
      const pts = [], sx = L.x0 - scrollX, sy = L.top - scrollY;
      for (let i = 0; i < L.n; i += 2) {
        const hh = L.h[i]; if (hh < .7) continue;
        for (let j = 0, k = Math.min(3, Math.round(hh / 1.7)); j < k; j++) pts.push({ x: sx + i * COL + rand(-1, 1), y: sy - rand(0, hh), vx: rand(-45, 45), vy: rand(-110, -15), r: rand(.6, 1.5) });
      }
      if (pts.length) this.snow.burst(pts);
      L.h = Float32Array.from(L.h, () => rand(0, .35)); L.dirty = true;
    }
    dirtyAll() { this.list.forEach(L => { L.dirty = true; }); }
    flush() { for (const L of this.list) if (L.on && L.dirty) { L.dirty = false; this.paint(L); } }
    paint(L) {
      const dpr = Math.min(2, window.devicePixelRatio || 1), R = L.rad, w = L.w + 2, CH = L.caph, Hc = L.ground ? CH : CH + R + 3, D = dark(); // the floor drift must not reach past the page end
      const cv = L.cv, g = L.ctx;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(Hc * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(Hc * dpr); cv.style.width = w + 'px'; cv.style.height = Hc + 'px'; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, Hc);
      const W0 = L.w, base = x => { if (R <= 0) return CH; const d = x < R ? R - x : x > W0 - R ? x - (W0 - R) : 0; return CH + (R - Math.sqrt(Math.max(0, R * R - d * d))); };
      const edge = x => { if (L.ground) return 1; const e = R * .85 + 3; return .2 + .8 * ss(clamp(x / e, 0, 1)) * ss(clamp((W0 - x) / e, 0, 1)); };
      const pts = [];
      for (let i = 0; i < L.n; i++) { const x = Math.min(W0, i * COL); pts.push([x + 1, base(x) - L.h[i] * edge(x)]); }
      g.beginPath(); g.moveTo(pts[0][0], base(0) + .4);
      g.lineTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
      const lp = pts[pts.length - 1]; g.lineTo(lp[0], lp[1]);
      for (let x = W0; x >= 0; x -= 2) g.lineTo(x + 1, base(x) + .4);
      g.closePath();
      const gr = g.createLinearGradient(0, CH - L.max, 0, CH + 1);
      if (D) { gr.addColorStop(0, '#f7faff'); gr.addColorStop(.6, '#e3e9f2'); gr.addColorStop(1, '#b9c4d3'); }
      else { gr.addColorStop(0, '#ffffff'); gr.addColorStop(.55, '#f4f7fb'); gr.addColorStop(1, '#cdd6e3'); }
      g.save(); g.shadowColor = D ? 'rgba(0,0,0,.5)' : 'rgba(64,78,104,.28)'; g.shadowBlur = D ? 3 : 3.5; g.shadowOffsetY = 1;
      g.fillStyle = gr; g.fill(); g.restore();
      // a crisp top edge: bright at night, a cool hairline by day so it reads against the paper
      g.lineWidth = .8; g.strokeStyle = D ? 'rgba(255,255,255,.75)' : 'rgba(126,140,166,.45)';
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y + .2) : g.moveTo(x, y + .2))); g.stroke();
    }
    out() { this.layer.classList.add('out'); }
    destroy() { this.list.forEach(L => { if (L.enter) L.el.removeEventListener('pointerenter', L.enter); }); this.layer.remove(); }
  }

  /* ---------- the controller ---------- */
  let on = false, raf = 0, last = 0, offAt = null, lastScroll = 0;
  let strands = [], snow = null, caps = null, iv = 0, ro = null, mo = null, relayT = 0;
  function hosts() {
    const out = [], bar = document.querySelector('.bar'), foot = document.querySelector('.foot');
    if (bar) out.push([bar, HEADER]);
    // mini lights on most section rules; the contact section gets a second string of bulbs as a finale
    document.querySelectorAll('main .sec').forEach(s => out.push([s, s.id === 'contact' ? SECTION_ACCENT : SECTION]));
    if (foot) out.push([foot, FOOTER]);
    return out;
  }
  function relayout() {
    clearTimeout(relayT);
    relayT = setTimeout(() => {
      if (!on) return;
      makeSprites(); strands.forEach(s => s.layout()); if (snow) snow.size(false); if (caps) caps.layout();
      if (reduce) render(0);
    }, 120);
  }
  function render(dt) {
    WIND = windAt(T); LIGHTS = [];
    const dS = scrollY - lastScroll; lastScroll = scrollY;
    ptr.vx *= .8;
    const fade = offAt == null ? 1 : Math.max(0, 1 - (T - offAt) / 1.1);
    for (const s of strands) s.frame(dt, offAt);
    snow.frame(reduce ? 0 : dt, reduce ? 0 : dS, offAt == null && Math.abs(dS) < 5 ? caps : null);
    snow.draw(fade);
    caps.flush();
  }
  function loop(now) {
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now; T += dt;
    render(dt);
    if (offAt != null && T - offAt > 1.3) { teardown(); return; }
    raf = requestAnimationFrame(loop);
  }
  function onScroll() { if (reduce && on) render(0); }
  function start() {
    if (on) { if (offAt == null) return; teardown(); }
    on = true; offAt = null; T = reduce ? 10 : 0;
    makeSprites();
    strands = hosts().map(([h, o]) => new Strand(h, o));
    snow = new Snow(); caps = new Caps(snow);
    addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    addEventListener('resize', relayout);
    addEventListener('scroll', onScroll, { passive: true });
    ro = new ResizeObserver(relayout); ro.observe(document.body);
    mo = new MutationObserver(ms => {
      for (const m of ms) {
        if (m.target === root) { caps.dirtyAll(); if (reduce) render(0); }
        else setTimeout(() => caps && caps.layout(), 500); // the board and list views animate for about half a second
      }
    });
    mo.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    if (caps.kanban) mo.observe(caps.kanban, { attributes: true, attributeFilter: ['class'] });
    iv = setInterval(() => caps && caps.layout(), 1500);
    lastScroll = scrollY; last = performance.now();
    if (reduce) render(0); else raf = requestAnimationFrame(loop);
  }
  function stop() {
    if (!on || offAt != null) return;
    if (reduce) { teardown(); return; }
    offAt = T; snow.spawning = false; caps.out();
  }
  function teardown() {
    cancelAnimationFrame(raf); raf = 0; clearInterval(iv); clearTimeout(relayT);
    removeEventListener('pointermove', onMove); document.removeEventListener('pointerleave', onLeave);
    removeEventListener('resize', relayout); removeEventListener('scroll', onScroll);
    if (ro) ro.disconnect(); if (mo) mo.disconnect();
    strands.forEach(s => s.destroy()); strands = [];
    if (snow) snow.destroy(); if (caps) caps.destroy(); snow = caps = null;
    on = false; offAt = null;
  }

  window.Festive = { start, stop, get on() { return on && offAt == null; } };
})();
