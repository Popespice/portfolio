// Procedural ice crystals: geometry pieces + an instanced, animated three.js view.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const Y = new THREE.Vector3(0, 1, 0);
const Zq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

// A piece: k = 'b' box | 'h' hex prism. Unit geometries run -0.5..0.5 along local Y.
// grow 'out' extends from base along dir; 'mid' scales about its centre; 'plate' widens.
function bar(base, ang, len, w, th, t, d) {
  const dir = new THREE.Vector3(Math.cos(ang), Math.sin(ang), 0);
  const q = new THREE.Quaternion().setFromUnitVectors(Y, dir);
  return { k: 'b', g: 'out', base: base.clone(), dir, L: len, a: w, b: th, q, t, d };
}
function plate(pos, R, th, t, d, spin = 0) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), spin).multiply(Zq);
  return { k: 'h', g: 'plate', base: pos.clone(), dir: new THREE.Vector3(0, 0, 1), L: th, a: R, b: R, q, t, d };
}
function prism(center, dir, len, r, t, d, mode = 'mid') {
  const q = new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().normalize());
  const base = mode === 'out' ? center.clone() : center.clone();
  return { k: 'h', g: mode, base, dir: dir.clone().normalize(), L: len, a: r, b: r, q, t, d };
}

// Six-fold symmetric branched star. opts: branch density, tips, fern, plateCore.
function star(R, o) {
  const P = [];
  const core = o.core ?? 0.16;
  P.push(plate(new THREE.Vector3(), core, 0.05, 0, 0.18));
  // One pattern of side branches, shared by all six arms (same conditions everywhere).
  const br = [];
  let u = o.start ?? 0.22;
  while (u < 0.93) {
    const len = (o.side ?? 0.42) * (1 - u) * (0.65 + R() * 0.55) + 0.03;
    const subs = [];
    if (o.fern) {
      let v = 0.18;
      const step = o.fernStep ?? 0.16;
      while (v < 0.85) { subs.push({ v, l: len * (0.25 + R() * 0.2) * (1 - v) }); v += step + R() * 0.12; }
    }
    br.push({ u, len, subs, tip: o.tips && R() < 0.5 });
    u += (o.gap ?? 0.09) * (0.6 + R() * 0.9);
  }
  const armW = o.armW ?? 0.042;
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3 + Math.PI / 2;
    const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
    P.push(bar(new THREE.Vector3(), a, 1, armW, 0.035, 0.08, 0.88));
    if (o.tipPlate) P.push(plate(dir.clone().multiplyScalar(1), o.tipPlate, 0.03, 0.85, 0.15, a));
    for (const b of br) {
      const base = dir.clone().multiplyScalar(b.u);
      for (const s of [-1, 1]) {
        const ba = a + s * Math.PI / 3;
        const t0 = 0.08 + b.u * 0.8;
        P.push(bar(base, ba, b.len, armW * 0.8, 0.03, t0, 0.25 + b.len * 0.6));
        if (b.tip) P.push(plate(base.clone().add(new THREE.Vector3(Math.cos(ba), Math.sin(ba), 0).multiplyScalar(b.len)), 0.04, 0.025, t0 + 0.2, 0.12, ba));
        const bd = new THREE.Vector3(Math.cos(ba), Math.sin(ba), 0);
        for (const sb of b.subs) {
          const sbase = base.clone().add(bd.clone().multiplyScalar(b.len * sb.v));
          for (const s2 of [-1, 1]) {
            P.push(bar(sbase, ba + s2 * Math.PI / 3, sb.l, armW * 0.55, 0.025, t0 + 0.15 + sb.v * 0.2, 0.2));
          }
        }
      }
    }
  }
  return P;
}

function sectored(R, ridged) {
  const P = [plate(new THREE.Vector3(), 0.95, 0.035, 0, 1)];
  P.push(plate(new THREE.Vector3(0, 0, 0.001), 0.3, 0.06, 0, 0.4));
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3 + Math.PI / 2;
    P.push(bar(new THREE.Vector3(0, 0, 0.012), a, ridged ? 0.95 : 0.8, 0.035, 0.05, 0.05, 0.9));
    if (ridged) {
      for (const u of [0.45, 0.7]) {
        const base = new THREE.Vector3(Math.cos(a), Math.sin(a), 0).multiplyScalar(u);
        base.z = 0.012;
        for (const s of [-1, 1]) P.push(bar(base, a + s * Math.PI / 3, 0.22 * (1.1 - u), 0.02, 0.04, 0.2 + u * 0.6, 0.3));
      }
    }
  }
  return P;
}

const tilt = new THREE.Vector3(0.18, 1, 0.12).normalize();

// Returns { name, blurb, pieces } for a temperature (°C) and supersaturation 0..1.
export function habit(T, s, seed = 7) {
  const R = rng(seed);
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  if (T > -4) {
    if (s < 0.35) return { name: 'Thick hexagonal plate', blurb: 'Near freezing with little spare vapor, ice grows slowly into stubby six-sided tablets.', pieces: [plate(v(0, 0, 0), 0.6, 0.38, 0, 1)] };
    if (s < 0.7) return { name: 'Thin plate', blurb: 'More vapor lets the edges outrun the faces, so the crystal spreads into a flat hexagon.', pieces: [plate(v(0, 0, 0), 0.9, 0.05, 0, 1)] };
    return { name: 'Sectored plate', blurb: 'The six corners stick out into fresher vapor and grow fastest, raising ridges across the plate.', pieces: sectored(R, true) };
  }
  if (T > -10) {
    const needle = T > -6.5 && s >= 0.62;
    if (needle) {
      const P = [];
      for (let i = 0; i < 3; i++) {
        const d = v((R() - 0.5) * 0.25, 1, (R() - 0.5) * 0.25);
        P.push(prism(v((i - 1) * 0.09, (R() - 0.5) * 0.3, (R() - 0.5) * 0.1), d, 2.1 - i * 0.25, 0.035, i * 0.1, 0.9));
      }
      return { name: 'Needles', blurb: 'Around 23°F (-5°C) with plenty of vapor, columns stretch into slender needles that can mat into fluffy clumps.', pieces: P };
    }
    if (s < 0.35) return { name: 'Short column', blurb: 'In this band ice favors growing along its axis, making little six-sided pencils.', pieces: [prism(v(0, 0, 0), tilt, 0.9, 0.3, 0, 1)] };
    return {
      name: 'Hollow column', blurb: 'With more vapor the column edges grow faster than the middle of each end, leaving hourglass hollows.',
      pieces: [prism(v(0, 0, 0), tilt, 1.7, 0.28, 0, 1), prism(v(0, 0, 0), tilt, 1.72, 0.17, 0.3, 0.7)]
    };
  }
  if (T > -22) {
    const near15 = Math.abs(T + 15) < 3.2;
    if (s < 0.22) return { name: 'Hexagonal plate', blurb: 'Back in plate territory, a dry cloud makes clean, glassy hexagons.', pieces: [plate(v(0, 0, 0), 0.85, 0.045, 0, 1)] };
    if (s < 0.45) return { name: 'Sectored plate', blurb: 'Corners pull ahead of the faces and the plate grows ribbed sectors.', pieces: sectored(R, true) };
    if (s < 0.72) return near15
      ? { name: 'Stellar dendrite', blurb: 'The classic snowflake. Near 5°F (-15°C) with high humidity, each arm sprouts side branches as it grows.', pieces: star(R, { side: 0.36, gap: 0.11 }) }
      : { name: 'Stellar plate', blurb: 'Six broad arms with plate-like tips, a halfway house between a plate and a full dendrite.', pieces: star(R, { side: 0.18, gap: 0.16, tipPlate: 0.17, armW: 0.07 }) };
    return near15
      ? { name: 'Fernlike stellar dendrite', blurb: 'The most vapor at the sweet spot: branches on branches, the big feathery flakes of a quiet snowfall.', pieces: star(R, { side: 0.46, gap: 0.075, fern: true }) }
      : { name: 'Stellar dendrite', blurb: 'Lots of vapor, a little off the -15°C sweet spot: branching arms, but less feathery.', pieces: star(R, { side: 0.3, gap: 0.12, tips: true }) };
  }
  if (s < 0.4) {
    return {
      name: 'Capped column', blurb: 'Very cold clouds mix columns and plates. A column that drifts through a plate zone gets a hexagonal cap on each end.',
      pieces: [prism(v(0, 0, 0), tilt, 0.9, 0.18, 0, 0.6),
        prism(tilt.clone().multiplyScalar(0.45), tilt, 0.04, 0.55, 0.45, 0.5),
        prism(tilt.clone().multiplyScalar(-0.45), tilt, 0.04, 0.55, 0.45, 0.5)]
    };
  }
  const P = [];
  const n = 4 + Math.floor(R() * 3);
  for (let i = 0; i < n; i++) {
    const d = v(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
    P.push(prism(v(0, 0, 0), d, 1, 0.13, i * 0.05, 0.8, 'out'));
  }
  return { name: 'Bullet rosette', blurb: 'In the coldest clouds, several columns can sprout from one frozen droplet, like a cluster of bullets.', pieces: P };
}

// Seeded hero flake: always a dendrite variant.
// Seeded hero flake: always a branched star. Small screens get the cleaner shapes,
// since overlapping glass branches read as noise when the flake is small.
export function heroFlake(seed, small = false) {
  const R = rng(seed);
  const kind = R();
  if (small) return star(R, kind < 0.5 ? { side: 0.36, gap: 0.14, tips: true, armW: 0.055 } : { side: 0.26, gap: 0.16, tipPlate: 0.13, armW: 0.065 });
  return star(R, kind < 0.33 ? { side: 0.44, gap: 0.1, fern: true, fernStep: 0.26, armW: 0.05 } : kind < 0.66 ? { side: 0.34, gap: 0.11, tips: true, armW: 0.05 } : { side: 0.24, gap: 0.13, tipPlate: 0.12, armW: 0.06 });
}

const envs = new WeakMap();
export class CrystalView {
  constructor(canvas, { tint = 0xdff1ff, autoSpin = 0.25, dist = 3.2, controls = true } = {}) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.setPixelRatio(window.__snowDpr ? window.__snowDpr() : Math.min(devicePixelRatio, 2));
    addEventListener('snowlowpower', () => { r.setPixelRatio(window.__snowDpr()); this.resize(); });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    if (!envs.has(r)) envs.set(r, new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture);
    this.scene.environment = envs.get(r);
    this.cam = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
    this.cam.position.set(0, 0, dist);
    // Clear ice: faces stay see-through, edges and grazing angles catch the light (fresnel).
    const mat = new THREE.MeshPhysicalMaterial({
      color: tint, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02,
      iridescence: 0.7, iridescenceIOR: 1.31, iridescenceThicknessRange: [200, 600],
      specularIntensity: 1, ior: 1.31, envMapIntensity: 2.6,
      transparent: true, depthWrite: false, side: THREE.DoubleSide
    });
    mat.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float fr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2);
        gl_FragColor.rgb += vec3(0.55, 0.78, 1.0) * fr * 0.55;
        gl_FragColor.a = clamp(0.16 + fr * 0.85 + dot(gl_FragColor.rgb, vec3(0.08)), 0.0, 1.0);`);
    };
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 3, 4);
    const rim = new THREE.DirectionalLight(0x8fd3ff, 1.2); rim.position.set(-3, -1, -2);
    this.scene.add(key, rim, new THREE.AmbientLight(0xbcd8ff, 0.35));
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0, 0);
    const hex = new THREE.CylinderGeometry(1, 1, 1, 6);
    this.group = new THREE.Group();
    this.mb = new THREE.InstancedMesh(box, mat, 4000);
    this.mh = new THREE.InstancedMesh(hex, mat, 400);
    this.mb.count = 0; this.mh.count = 0;
    this.group.add(this.mb, this.mh);
    this.scene.add(this.group);
    this.pieces = [];
    this.G = 1; this.speed = 0.4; this.spin = autoSpin;
    if (controls) {
      const c = this.ctl = new OrbitControls(this.cam, canvas);
      c.enableZoom = false; c.enablePan = false; c.enableDamping = true;
      c.autoRotate = autoSpin > 0; c.autoRotateSpeed = autoSpin * 4;
      canvas.style.touchAction = 'pan-y';
    }
    this.m = new THREE.Matrix4(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3();
    this.visible = true;
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; }).observe(canvas);
    const ro = new ResizeObserver(() => this.resize()); ro.observe(canvas);
    this.resize();
    this.last = performance.now();
    const loop = t => { requestAnimationFrame(loop); this.frame(t); };
    requestAnimationFrame(loop);
  }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    if (this.shift) { const [sx, sy] = this.shift(w, h); this.cam.setViewOffset(w, h, -w * sx, -h * sy, w, h); } else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
    this.dirty = true;
  }
  set(pieces, grow = true) {
    this.pieces = pieces;
    let nb = 0, nh = 0;
    for (const p of pieces) p.i = p.k === 'b' ? nb++ : nh++;
    this.mb.count = nb; this.mh.count = nh;
    this.G = grow && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
    this.apply();
  }
  apply() {
    const G = this.G, { m, p, s } = this;
    for (const q of this.pieces) {
      let g = Math.min(1, Math.max(0, (G - q.t) / Math.max(q.d, 0.01)));
      g = 1 - (1 - g) ** 2;
      if (q.g === 'plate') { p.copy(q.base); s.set(q.a * g, q.L * Math.min(1, g * 3), q.b * g); }
      else if (q.g === 'out') { p.copy(q.base).addScaledVector(q.dir, q.L * g / 2); const c = Math.min(1, g * 4 + 0.001); s.set(q.a * c, q.L * g, q.b * c); }
      else { p.copy(q.base); const c = Math.min(1, g * 3 + 0.001); s.set(q.a * c, q.L * g, q.b * c); }
      if (g <= 0) s.set(0, 0, 0);
      m.compose(p, q.q, s);
      (q.k === 'b' ? this.mb : this.mh).setMatrixAt(q.i, m);
    }
    this.mb.instanceMatrix.needsUpdate = true;
    this.mh.instanceMatrix.needsUpdate = true;
    this.dirty = true;
  }
  frame(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t;
    if (!this.visible) return;
    if (this.G < 1) { this.G = Math.min(1, this.G + dt * this.speed); this.apply(); }
    this.onFrame?.(dt);
    if (this.ctl) this.ctl.update();
    else if (this.spin) this.group.rotation.y += dt * this.spin * 0.6;
    this.renderer.render(this.scene, this.cam);
  }
}
