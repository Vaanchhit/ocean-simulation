// Sound, made in the browser (no audio files): open air and waves at the
// surface, wind while falling, the hit, a pressurised rumble under water that
// gets more muffled the deeper you go, bubbles, a heartbeat in the deep, and a
// gasp when you come back up. Off until the visitor asks for it.
export function createAudio() {
  let ctx = null;
  let on = false;
  let master, surf, uw, uwFilter, wind, sfx, noiseBuf, brownBuf;

  function buffer(seconds, brown) {
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return b;
  }
  function loop(buf) {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start();
    return s;
  }
  function filter(type, freq, q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }
  function gain(v = 0) {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }

  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = gain(0);
    master.connect(ctx.destination);
    noiseBuf = buffer(4, false);
    brownBuf = buffer(6, true);
    // open air: slow, washing waves
    surf = gain(0);
    loop(brownBuf).connect(filter('lowpass', 900)).connect(surf).connect(master);
    // under water: a deep, pressurised rumble
    uwFilter = filter('lowpass', 420);
    uw = gain(0);
    loop(brownBuf).connect(uwFilter).connect(uw).connect(master);
    // the rush of air while falling
    wind = gain(0);
    loop(noiseBuf).connect(filter('bandpass', 800, 0.6)).connect(wind).connect(master);
    // one-off sounds
    sfx = gain(1);
    sfx.connect(master);
  }

  const now = () => ctx.currentTime;
  const ramp = (param, v, tc = 0.15) => param.setTargetAtTime(v, now(), tc);

  function noiseShot(t0, length, from, to, peak, type = 'lowpass', q = 0.7) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = filter(type, from, q);
    f.frequency.setValueAtTime(from, t0);
    f.frequency.exponentialRampToValueAtTime(to, t0 + length);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.03, length * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
    src.connect(f).connect(g).connect(sfx);
    src.start(t0);
    src.stop(t0 + length + 0.05);
  }
  function thump(t0, from, to, length, peak) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(from, t0);
    o.frequency.exponentialRampToValueAtTime(to, t0 + length);
    const g = gain(0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
    o.connect(g).connect(sfx);
    o.start(t0);
    o.stop(t0 + length + 0.05);
  }

  let gale = 0; // 0 calm .. 1 storm, from the weather control
  return {
    weather(v) {
      gale = v;
    },
    get enabled() {
      return on;
    },
    enable() {
      if (!ctx) init();
      ctx.resume();
      on = true;
      ramp(master.gain, 0.9, 0.4);
    },
    disable() {
      if (!ctx) return;
      on = false;
      ramp(master.gain, 0, 0.2);
    },
    update({ mode, fallSpeed = 0, drown = 0, time = 0 }) {
      if (!on) return;
      const swell = 0.75 + 0.25 * Math.sin(time * 0.55);
      ramp(surf.gain, mode === 'under' ? 0.05 * gale : (0.2 + 0.45 * gale) * swell, 0.2);
      ramp(uw.gain, mode === 'under' ? 0.5 : mode === 'split' ? 0.16 : 0, 0.08);
      ramp(uwFilter.frequency, 420 - 260 * drown, 0.5);
      ramp(wind.gain, Math.max(Math.min(1, fallSpeed / 16) * 0.45, mode === 'under' ? 0 : gale * 0.3), 0.05);
    },
    impact() {
      if (!on) return;
      const t = now();
      noiseShot(t, 1.1, 5000, 220, 0.9);
      thump(t, 80, 34, 0.45, 0.8);
    },
    // a leaf shutter: the blades snap shut, a breath, and they spring back
    shutter() {
      if (!on) return;
      const t = now();
      noiseShot(t, 0.03, 7000, 2600, 0.5);
      thump(t, 320, 150, 0.03, 0.35);
      noiseShot(t + 0.15, 0.045, 5600, 1800, 0.4);
      thump(t + 0.15, 240, 110, 0.04, 0.3);
    },
    // something small and heavy goes in, a moment before you do
    plop() {
      if (!on) return;
      const t = now();
      noiseShot(t, 0.35, 3800, 500, 0.5);
      thump(t + 0.05, 190, 70, 0.16, 0.5);
    },
    // each bubble rings at its own pitch as it pinches off (smaller = higher)
    bubbles(n = 6) {
      if (!on) return;
      const t = now();
      for (let i = 0; i < n; i++) {
        const t0 = t + Math.random() * 0.45;
        const r = 0.0015 + 0.005 * Math.pow(Math.random(), 2);
        const f = Math.min(2600, Math.max(320, 3.26 / r));
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(f, t0);
        o.frequency.exponentialRampToValueAtTime(f * 1.5, t0 + 0.06);
        const g = gain(0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
        o.connect(filter('lowpass', 1800)).connect(g).connect(sfx);
        o.start(t0);
        o.stop(t0 + 0.1);
      }
    },
    beat(strength = 1) {
      if (!on) return;
      const t = now();
      thump(t, 62, 40, 0.16, 0.45 * strength);
      thump(t + 0.22, 58, 38, 0.14, 0.3 * strength);
    },
    gasp() {
      if (!on) return;
      noiseShot(now() + 0.05, 0.9, 900, 1800, 0.35, 'bandpass', 1.2);
    },
  };
}
