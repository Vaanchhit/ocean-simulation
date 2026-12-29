// The operator's hands. Smooth noise layered at a few speeds: a slow drift,
// a gentler sway and a faint tremor, like a camera held by a person rather
// than moved by sine waves. In water the tremor goes and everything slows:
// the camera floats instead of shaking.
export const HANDHELD = {
  drift: 0.55, // degrees: the slow wander of someone framing a shot
  sway: 0.22, // degrees: breathing and balance
  tremor: 0.05, // degrees: muscle tremor (only in air)
  lift: 0.03, // metres of up-and-down
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothNoise(seed) {
  const r = rng(seed);
  const v = Float32Array.from({ length: 256 }, () => r() * 2 - 1);
  return (t) => {
    const i = Math.floor(t);
    const f = t - i;
    const s = f * f * (3 - 2 * f);
    const a = v[i & 255];
    return a + (v[(i + 1) & 255] - a) * s;
  };
}

const N = Array.from({ length: 10 }, (_, i) => smoothNoise(101 + i * 17));

export function handheld(t, underwater, strength = 1) {
  const slow = underwater ? 0.55 : 1;
  const tremor = underwater ? 0 : HANDHELD.tremor;
  const axis = (k) =>
    (N[k](t * 0.23 * slow) * HANDHELD.drift + N[k + 3](t * 0.9 * slow) * HANDHELD.sway + N[k + 6](t * 4.3) * tremor) *
    strength;
  return {
    pitch: axis(0),
    yaw: axis(1) * 1.2,
    roll: axis(2) * 0.7,
    y: N[9](t * 0.31 * slow) * HANDHELD.lift * strength,
  };
}
