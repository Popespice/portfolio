// 3D map of the US: extruded states with a snow column per location,
// a "you" marker, record-setter beams, and an adjustable vertical scale for monthly views.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TYPE_COLORS = {
  lake: '#3aa0ff', mountain: '#9b7bff', coastal: '#18c3a6', plains: '#f2a541', south: '#ff6b81', alaska: '#7fd8ff'
};
const CX = 487.5, CY = 305, K = 0.32; // inches of snow to scene units at scale 1
const dprNow = () => (window.__snowDpr ? window.__snowDpr() : Math.min(devicePixelRatio, 2));

export class SnowMap {
  constructor(canvas, labelLayer, geo, places, onPick) {
    this.canvas = canvas; this.layer = labelLayer; this.places = places; this.onPick = onPick;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.setPixelRatio(dprNow());
    const sc = this.scene = new THREE.Scene();
    sc.fog = new THREE.Fog(0x0b1a2b, 900, 2200);
    const cam = this.cam = new THREE.PerspectiveCamera(38, 1, 5, 4000);
    cam.position.set(0, 700, 620);
    const c = this.ctl = new OrbitControls(cam, canvas);
    c.target.set(0, 20, 30); c.enableDamping = true; c.maxPolarAngle = 1.32; c.minDistance = 250; c.maxDistance = 3000;
    c.enablePan = false; c.enableZoom = false; c.autoRotate = false;
    canvas.style.touchAction = 'pan-y';
    sc.add(new THREE.HemisphereLight(0xeaf6ff, 0x24384d, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.3); sun.position.set(-300, 600, 300); sc.add(sun);

    // Land
    const geos = [];
    for (const st of geo.states) for (const poly of st.p) {
      const sh = new THREE.Shape(poly[0].map(([x, y]) => new THREE.Vector2(x - CX, -(y - CY))));
      for (const h of poly.slice(1)) sh.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x - CX, -(y - CY)))));
      geos.push(new THREE.ExtrudeGeometry(sh, { depth: 8, bevelEnabled: false }));
    }
    const land = mergeGeometries(geos);
    land.rotateX(-Math.PI / 2);
    this.landMat = new THREE.MeshStandardMaterial({ color: 0xeef5fb, roughness: 0.85, metalness: 0 });
    sc.add(new THREE.Mesh(land, this.landMat));
    const pts = [];
    for (const l of geo.borders) for (let i = 1; i < l.length; i++) {
      pts.push(l[i - 1][0] - CX, 8.3, l[i - 1][1] - CY, l[i][0] - CX, 8.3, l[i][1] - CY);
    }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.borderMat = new THREE.LineBasicMaterial({ color: 0x8aa6bf, transparent: true, opacity: 0.6 });
    sc.add(new THREE.LineSegments(bg, this.borderMat));

    // Columns
    const cyl = new THREE.CylinderGeometry(4.2, 4.2, 1, 20); cyl.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.05, emissive: 0x112233, emissiveIntensity: 0.4 });
    const m = this.cols = new THREE.InstancedMesh(cyl, mat, places.length);
    const col = new THREE.Color();
    places.forEach((p, i) => { m.setColorAt(i, col.set(TYPE_COLORS[p.type] || '#fff')); p.cur = 0; p.goal = p.snow; });
    sc.add(m);
    const cap = new THREE.SphereGeometry(4.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    this.caps = new THREE.InstancedMesh(cap, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), places.length);
    sc.add(this.caps);
    for (const im of [m, this.caps]) { im.frustumCulled = false; im.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 120, 0), 900); }

    // Flurries
    const N = window.__snowLow ? 450 : 1400, fp = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { fp[i * 3] = (Math.random() - 0.5) * 1100; fp[i * 3 + 1] = Math.random() * 420; fp[i * 3 + 2] = (Math.random() - 0.5) * 700; }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    this.flur = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.4, transparent: true, opacity: 0.75, depthWrite: false }));
    sc.add(this.flur);

    // "You" marker: a downward cone over a pulsing ring
    const you = this.you = new THREE.Group();
    const iceMat = new THREE.MeshStandardMaterial({ color: 0x8fd6ff, emissive: 0x3b9ad9, emissiveIntensity: 0.9, roughness: 0.3 });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(7, 20, 24), iceMat); cone.rotation.x = Math.PI; cone.position.y = 36;
    const ring = this.youRing = new THREE.Mesh(new THREE.RingGeometry(8, 11, 40), new THREE.MeshBasicMaterial({ color: 0x8fd6ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 9;
    you.add(cone, ring); you.visible = false; sc.add(you);
    this.youLabel = document.createElement('div'); this.youLabel.className = 'mlabel me'; this.youLabel.textContent = 'You';
    labelLayer.appendChild(this.youLabel);

    // Record-setter beams
    this.beams = []; this.beamLabels = []; this.records = []; this.showRecords = false;
    this.beamMat = new THREE.MeshStandardMaterial({ color: 0xbfe9ff, emissive: 0x6cc8ff, emissiveIntensity: 0.8, transparent: true, opacity: 0.55, depthWrite: false });

    this.ks = 1; this.ksGoal = 1;
    this.ray = new THREE.Raycaster(); this.ptr = new THREE.Vector2(); this.hover = -1; this.sel = -1;
    this.tmp = new THREE.Matrix4(); this.v = new THREE.Vector3();
    canvas.addEventListener('pointermove', e => this.pointer(e, false));
    let down = null;
    canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) this.pointer(e, true); down = null; });
    canvas.addEventListener('pointerleave', () => { this.hover = -1; this.canvas.style.cursor = ''; });

    this.labels = places.map(p => {
      const d = document.createElement('div'); d.className = 'mlabel'; d.textContent = p.name;
      labelLayer.appendChild(d); return d;
    });
    this.visible = false; this.grown = false;
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (e.isIntersecting) this.grown = true; }, { threshold: 0.2 }).observe(canvas);
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.theme();
    this.update();
    const loop = () => { requestAnimationFrame(loop); this.frame(); }; requestAnimationFrame(loop);
  }
  theme() {
    const dark = matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light' || document.documentElement.dataset.theme === 'dark';
    this.landMat.color.set(dark ? 0xc9d8e6 : 0xf4f8fc);
    this.borderMat.color.set(dark ? 0x7f99b3 : 0x9fb7cc);
    this.scene.fog.color.set(dark ? 0x0b1a2b : 0xdcebf7);
  }
  lowPower() { this.renderer.setPixelRatio(dprNow()); this.resize(); }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w) return;
    this.renderer.setSize(w, h, false); this.cam.aspect = w / h;
    const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * this.cam.aspect);
    const dist = Math.max(620, 540 / Math.tan(hf / 2));
    const first = !this.base;
    this.base = dist;
    if (first) {
      this.home = { t: this.ctl.target.clone(), dir: this.cam.position.clone().sub(this.ctl.target).normalize() };
      this.ctl.addEventListener('start', () => { this.goal = null; });
    }
    const off = this.cam.position.clone().sub(this.ctl.target).setLength(first ? dist : Math.min(this.cam.position.distanceTo(this.ctl.target), dist * 1.6));
    this.cam.position.copy(this.ctl.target).add(off);
    this.cam.far = dist * 4; this.scene.fog.near = dist * 0.9; this.scene.fog.far = dist * 2.6;
    this.ctl.maxDistance = dist * 1.6; this.ctl.minDistance = 160;
    this.cam.updateProjectionMatrix();
  }
  // Camera moves: zoom by a factor, fly to a point or a column, or go home.
  zoom(f) {
    const d = this.cam.position.distanceTo(this.ctl.target);
    this.goal = { t: this.ctl.target.clone(), d: Math.min(this.base * 1.6, Math.max(160, d * f)), dir: this.cam.position.clone().sub(this.ctl.target).normalize() };
  }
  reset() { this.goal = { t: this.home.t.clone(), d: this.base, dir: this.home.dir.clone() }; }
  flyTo(x, y, h, d) {
    const dir = this.cam.position.clone().sub(this.ctl.target).normalize();
    if (dir.y < 0.45) { dir.y = 0.45; dir.normalize(); }
    this.goal = { t: new THREE.Vector3(x - CX, 8 + h * 0.45, y - CY), d, dir };
  }
  focus(i) {
    const p = this.places[i]; if (!p) return;
    const h = Math.max(p.goal, 1) * K * this.ksGoal;
    this.flyTo(p.x, p.y, h, Math.max(260, Math.min(this.base * 0.55, 240 + h * 1.6)));
  }
  // values: inches per place index (annual or a month); types: Set of visible types; scale: vertical exaggeration
  setValues(values, types, scale = 1) {
    this.values = values; this.types = types;
    this.places.forEach((p, i) => { p.goal = types.has(p.type) ? (values ? values[i] ?? 0 : p.snow) : 0; });
    this.ksGoal = scale;
  }
  setFilter(types) { this.setValues(this.values, types, this.ksGoal); }
  pick(i, fly) { this.sel = i; if (fly) this.focus(i); this.onPick?.(i); }
  setUser(u) {
    this.user = u;
    this.you.visible = !!u;
    if (u) { this.you.position.set(u.x - CX, 0, u.y - CY); this.youLabel.textContent = u.label || 'You'; }
  }
  setRecords(list, onPick) {
    this.records = list; this.onRecord = onPick;
    const g = new THREE.CylinderGeometry(2.6, 2.6, 1, 16); g.translate(0, 0.5, 0);
    list.forEach((r, i) => {
      const b = new THREE.Mesh(g, this.beamMat); b.userData.i = i; b.visible = false;
      this.scene.add(b); this.beams.push(b);
      const el = document.createElement('div'); el.className = 'mlabel rec'; el.textContent = r.short;
      this.layer.appendChild(el); this.beamLabels.push(el);
    });
  }
  showRecordBeams(on) { this.showRecords = on; }
  pointer(e, click) {
    const b = this.canvas.getBoundingClientRect();
    this.ptr.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    this.ray.setFromCamera(this.ptr, this.cam);
    if (this.showRecords) {
      const hb = this.ray.intersectObjects(this.beams.filter(x => x.visible))[0];
      if (hb) { this.canvas.style.cursor = 'pointer'; this.hover = -1; if (click) this.onRecord?.(hb.object.userData.i); return; }
    }
    const hit = this.ray.intersectObject(this.cols)[0];
    let i = hit ? hit.instanceId : -1;
    if (i < 0) {
      let best = 18;
      this.places.forEach((p, j) => {
        if (p.cur < 0.2) return;
        this.v.set(p.x - CX, 8 + p.cur * K * this.ks, p.y - CY).project(this.cam);
        const dx = (this.v.x - this.ptr.x) * b.width / 2, dy = (this.v.y - this.ptr.y) * b.height / 2;
        const d = Math.hypot(dx, dy); if (d < best) { best = d; i = j; }
      });
    }
    this.hover = i; this.canvas.style.cursor = i >= 0 ? 'pointer' : '';
    if (click && i >= 0) this.pick(i);
  }
  update() {
    const { tmp } = this; const q = new THREE.Quaternion(); const s = new THREE.Vector3(); const p = new THREE.Vector3();
    this.places.forEach((pl, i) => {
      const h = Math.max(0.001, pl.cur * K * this.ks);
      const r = pl === this.places[this.sel] || i === this.hover ? 1.35 : 1;
      tmp.compose(p.set(pl.x - CX, 8, pl.y - CY), q, s.set(r, h, r)); this.cols.setMatrixAt(i, tmp);
      tmp.compose(p.set(pl.x - CX, 8 + h, pl.y - CY), q, s.set(r, pl.cur > 0.3 ? r : 0.001, r)); this.caps.setMatrixAt(i, tmp);
    });
    this.cols.instanceMatrix.needsUpdate = true; this.caps.instanceMatrix.needsUpdate = true;
  }
  label(el, x, y, h, b) {
    this.v.set(x - CX, h, y - CY).project(this.cam);
    el.style.transform = `translate(${(this.v.x + 1) / 2 * b.width}px,${(1 - this.v.y) / 2 * b.height}px) translate(-50%,-130%)`;
  }
  frame() {
    if (!this.visible) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const p of this.places) {
      const goal = this.grown ? p.goal : 0;
      if (Math.abs(p.cur - goal) > 0.05) p.cur += (goal - p.cur) * (reduce ? 1 : 0.06); else p.cur = goal;
    }
    this.ks += (this.ksGoal - this.ks) * (reduce ? 1 : 0.06);
    this.update();
    const t = performance.now() / 1000;
    if (!reduce) {
      const a = this.flur.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        let y = a.getY(i) - 0.6; if (y < 8) y = 420; a.setY(i, y);
        a.setX(i, a.getX(i) + Math.sin(y * 0.03 + i) * 0.15);
      }
      a.needsUpdate = true;
      if (this.you.visible) { const s = 1 + 0.35 * (0.5 + 0.5 * Math.sin(t * 3)); this.youRing.scale.set(s, s, s); this.youRing.material.opacity = 0.9 - 0.5 * (s - 1); }
    }
    // record beams grow when shown (annual scale only)
    const showB = this.showRecords && this.ksGoal === 1 && this.grown;
    this.beams.forEach((b, i) => {
      const r = this.records[i], goal = showB ? r.value * K : 0;
      const cur = b.scale.y + (goal - b.scale.y) * (reduce ? 1 : 0.05);
      b.scale.y = Math.max(0.001, cur); b.visible = cur > 0.5;
      b.position.set(r.x - CX, 8, r.y - CY);
    });
    if (this.goal) {
      const g = this.goal, k = reduce ? 1 : 0.08;
      const dir = this.cam.position.clone().sub(this.ctl.target).normalize().lerp(g.dir, k).normalize();
      const d = this.cam.position.distanceTo(this.ctl.target);
      this.ctl.target.lerp(g.t, k);
      this.cam.position.copy(this.ctl.target).addScaledVector(dir, d + (g.d - d) * k);
      if (this.ctl.target.distanceTo(g.t) < 0.5 && Math.abs(d - g.d) < 1 && dir.distanceTo(g.dir) < 0.002) this.goal = null;
    }
    this.ctl.update();
    const b = this.canvas.getBoundingClientRect();
    this.places.forEach((p, i) => {
      const el = this.labels[i];
      const show = i === this.hover || i === this.sel || (p.top && p.goal > 0 && p.cur > p.goal * 0.9);
      if (!show) { el.style.opacity = 0; return; }
      el.style.opacity = 1;
      this.label(el, p.x, p.y, 14 + p.cur * K * this.ks, b);
      el.classList.toggle('on', i === this.hover || i === this.sel);
    });
    this.beams.forEach((bm, i) => {
      const el = this.beamLabels[i];
      if (!bm.visible || bm.scale.y < this.records[i].value * K * 0.9) { el.style.opacity = 0; return; }
      el.style.opacity = 1; this.label(el, this.records[i].x, this.records[i].y, 14 + bm.scale.y, b);
    });
    if (this.you.visible) { this.youLabel.style.opacity = 1; this.label(this.youLabel, this.user.x, this.user.y, 50, b); }
    else this.youLabel.style.opacity = 0;
    this.renderer.render(this.scene, this.cam);
  }
}
