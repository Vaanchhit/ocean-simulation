// Lettering that feels the water. Two things happen here: titles put on weight
// as you sink, and the part of the name below the waterline ripples.

const SLICE = 3; // px; thin, and on whole pixels, so the joins between slices do not show
const LIGHT = 190; // font weight at the surface
const HEAVY = 840; // and on the seabed

export function mountType({ ocean, progress, reducedMotion }) {
  const h1 = document.querySelector('h1');
  const titles = [h1, ...document.querySelectorAll('main h2')];
  const seen = new Set();
  const io = new IntersectionObserver((es) =>
    es.forEach((e) => {
      if (e.isIntersecting) seen.add(e.target);
      else seen.delete(e.target);
    }),
  );
  titles.forEach((t) => io.observe(t));

  const lines = h1.innerHTML;
  h1.innerHTML = `<span class="name"><span class="dry">${lines}</span><span class="wet" aria-hidden="true"></span></span>`;
  const name = h1.firstElementChild;
  const under = name.lastElementChild;
  let wet = [];
  new ResizeObserver(() => {
    const n = Math.ceil(name.offsetHeight / SLICE);
    if (n === wet.length) return;
    // each slice reaches a little under the next, or the joins show as faint stripes
    under.innerHTML = Array.from({ length: n }, (_, i) =>
      `<span class="slice" style="clip-path:polygon(-9% ${i * SLICE}px,109% ${i * SLICE}px,109% ${(i + 1) * SLICE + 0.8}px,-9% ${(i + 1) * SLICE + 0.8}px)">${lines}</span>`,
    ).join('');
    wet = [...under.children];
  }).observe(name);

  let goal = progress();
  let u = goal;
  const onScroll = () => (goal = progress());
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);

  let last = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    u += (goal - u) * (reducedMotion ? 1 : 1 - Math.exp(-dt * 6));

    const k = Math.min(1, Math.max(0, u / 4));
    const w = String(Math.round((LIGHT + (HEAVY - LIGHT) * k) / 4) * 4);
    const soft = String(Math.round(k * 20) * 5);
    for (const t of seen) {
      if (t.dataset.w === w) continue;
      t.dataset.w = w;
      t.style.setProperty('--w', w);
      t.style.setProperty('--soft', soft);
    }

    if (!seen.has(h1) || !ocean) return;
    const view = ocean.debug.view;
    // where the sea crosses the screen right now, measured from the top of the name
    const box = name.getBoundingClientRect();
    const mid = ((box.left + box.width * 0.3) / innerWidth) * 2 - 1;
    const x = mid * (innerWidth / innerHeight);
    const line = view.mode === 'above' ? -9 : view.mode === 'under' ? 9 : view.line + 0.035 * x * x;
    const y = (0.5 - line / 2) * innerHeight - box.top;
    name.style.setProperty('--wl', `${Math.max(-20, Math.min(box.height + 20, y)).toFixed(1)}px`);
    if (reducedMotion) return;
    const t = now / 1000;
    const h = SLICE;
    for (let i = 0; i < wet.length; i++) {
      const d = (i + 0.5) * h - y; // depth of this slice below the waterline
      if (d < -h) continue;
      const amp = Math.min(1, Math.max(0, d) / 40) * box.height * 0.0075;
      const p = i * h;
      const dx = Math.sin(p * 0.036 - t * 1.7) + 0.5 * Math.sin(p * 0.021 + t * 1.1 + 2);
      wet[i].style.transform = `translateX(${(dx * amp).toFixed(2)}px)`;
    }
  }
  requestAnimationFrame(tick);
}
