// Lettering lit by the scene. Titles add their light to whatever is behind them
// (see type.css), so the sea and the sky colour them. This file supplies the two
// things CSS cannot know: where the waterline crosses the name, and where the
// camera's lamp is hanging, since on the way down it becomes the only light.

const smooth = (x, a, b) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function mountType({ ocean, progress }) {
  const h1 = document.querySelector('h1');
  const titles = [...document.querySelectorAll('main h2')];
  if (!ocean) return;
  const seen = new Set();
  const io = new IntersectionObserver((es) =>
    es.forEach((e) => {
      if (e.isIntersecting) seen.add(e.target);
      else seen.delete(e.target);
    }),
  );
  [h1, ...titles].forEach((t) => io.observe(t));

  const { view, prop, camera } = ocean.debug;
  const at = prop.position.clone();
  const set = (el, name, value) => {
    if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
  };

  function tick() {
    requestAnimationFrame(tick);
    if (!seen.size) return;

    if (seen.has(h1)) {
      // where the sea crosses the screen right now, measured from the top of the name
      const box = h1.getBoundingClientRect();
      const mid = ((box.left + Math.min(box.width, innerWidth) * 0.25) / innerWidth) * 2 - 1;
      const x = mid * (innerWidth / innerHeight);
      const line = view.mode === 'above' ? -9 : view.mode === 'under' ? 9 : view.line + 0.035 * x * x;
      const y = (0.5 - line / 2) * innerHeight - box.top;
      set(h1, '--wl', `${Math.round(Math.max(-80, Math.min(box.height + 80, y)))}px`);
    }

    // how much of the light down here is the lamp's
    const lamp = smooth(progress(), 1.3, 2.7).toFixed(2);
    at.copy(prop.position).project(camera);
    const lx = (at.x * 0.5 + 0.5) * innerWidth;
    const ly = (0.5 - at.y * 0.5) * innerHeight;
    for (const t of seen) {
      if (t === h1) continue;
      const box = t.getBoundingClientRect();
      set(t, '--lamp', lamp);
      set(t, '--lx', `${Math.round(lx - box.left)}px`);
      set(t, '--ly', `${Math.round(ly - box.top)}px`);
    }
  }
  requestAnimationFrame(tick);
}
