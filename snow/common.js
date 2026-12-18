// Shared helpers for the 2D canvas simulators.
export const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

// Canvas loop that only runs while visible, sized to CSS pixels.
export function stage(canvas, draw) {
  const ctx = canvas.getContext('2d');
  const st = { w: 0, h: 0, vis: false, t: 0 };
  const size = () => {
    const dpr = (window.__snowDpr ? window.__snowDpr() : Math.min(devicePixelRatio, 2));
    st.w = canvas.clientWidth; st.h = canvas.clientHeight;
    canvas.width = st.w * dpr; canvas.height = st.h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const ro = new ResizeObserver(size); ro.observe(canvas); size();
  addEventListener('snowlowpower', size);
  const io = new IntersectionObserver(([e]) => { st.vis = e.isIntersecting; }); io.observe(canvas);
  let last = performance.now();
  const loop = now => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!st.vis || !st.w) return;
    st.t += reduce() ? 0 : dt;
    draw(ctx, st.w, st.h, st.t, reduce() ? 0 : dt);
  };
  requestAnimationFrame(loop);
  return st;
}

export function flake(ctx, x, y, r, a = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const t = k * Math.PI / 3; ctx.moveTo(-Math.cos(t) * r, -Math.sin(t) * r); ctx.lineTo(Math.cos(t) * r, Math.sin(t) * r);
  }
  ctx.stroke(); ctx.restore();
}
export function drop(ctx, x, y, r) {
  ctx.beginPath(); ctx.moveTo(x, y - r * 1.8); ctx.quadraticCurveTo(x + r, y, x, y + r); ctx.quadraticCurveTo(x - r, y, x, y - r * 1.8); ctx.fill();
}

