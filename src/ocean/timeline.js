// The dive. Each entry is one section of the page: where the camera is and
// what the water looks like there. The scene blends between neighbours as you
// scroll. Every number is a taste dial: change it, save, and the page updates.
//
//  zone / depth / temp   what the dive gauge reads (depth in metres, temp in °C)
//  camY / pitch          camera height (m, negative = under water) and tilt (degrees, + = looking up)
//  drift                 forward glide, metres per second
//  el / az               sun height and side-to-side position, degrees
//  turbidity, rayleigh, mie   haze and colour of the air (surface only)
//  exposure              overall brightness, like a camera's exposure
//  sun / water / sss     sunlight on the sea, colour of the sea, glow through crests
//  sea                   wave height (1 = moderate swell)
//  uwUp / uwSide / uwDown    colour of the water looking up, sideways and down
//  uwSun                 glow of the sun seen through the water
//  window                brightness of the sky seen through the surface from below
//  clarity               how far you can see under water, metres
//  rays                  strength of the light shafts
//  snow / bio            drifting particles, and how many of them glow (deep-sea plankton)
//  tint / sat            final colour grade
//  shade / light         split toning: the lean of the shadows, and of the lights
//  dof                   how far the distance falls out of focus behind the camera (0 = all sharp)
//  uwExposure            exposure used when the camera is fully under water here
//
// The gauge depth is storytelling (real ocean zones); camY is what the camera
// actually travels, kept shorter so the surface stays in view for a while.
const AIR = { turbidity: 2.5, rayleigh: 1.2, mie: 0.003, mieG: 0.8, clouds: 0.25, fog: 9000 };
const NOON_SEA = { sun: [13, 12.4, 11], water: [0.01, 0.085, 0.16], sss: [0.03, 0.45, 0.4] };

export const KEYS = [
  {
    id: 'surface', zone: 'Surface', depth: 0, temp: 24,
    // the hero: the camera floats at the waterline, half in and half out
    camY: 0.1, pitch: 1.5, drift: 0.5,
    el: 2.1, az: 10, turbidity: 6.5, rayleigh: 3.0, mie: 0.004, mieG: 0.85, clouds: 0.34, fog: 9000,
    exposure: 0.46, uwExposure: 1.15, sun: [5, 2.6, 1.1], water: [0.03, 0.1, 0.14], sss: [0.05, 0.5, 0.42], sea: 0.6,
    uwUp: [0.1, 0.42, 0.55], uwSide: [0.014, 0.12, 0.2], uwDown: [0.004, 0.04, 0.09], uwSun: [0.3, 0.5, 0.5],
    window: 1.0, clarity: 28, rays: 0.5, snow: 0.5, bio: 0,
    shade: [0.8, 0.98, 1.1], light: [1.12, 1, 0.84], dof: 0.4, bloom: 0.05, tint: [1, 1, 1], sat: 1.08,
  },
  {
    id: 'sunlight', zone: 'Sunlight zone', depth: 15, temp: 22,
    camY: -6, pitch: 22, drift: 0.5,
    el: 52, az: 22, ...AIR,
    exposure: 1, uwExposure: 1, ...NOON_SEA, sea: 1.0,
    uwUp: [0.05, 0.27, 0.35], uwSide: [0.012, 0.115, 0.185], uwDown: [0.003, 0.028, 0.06], uwSun: [0.3, 0.5, 0.5],
    window: 0.95, clarity: 30, rays: 0.8, snow: 0.6, bio: 0,
    shade: [0.74, 0.98, 1.08], light: [1.1, 1.02, 0.92], dof: 1, bloom: 0.08, tint: [1, 1, 1], sat: 1,
  },
  {
    id: 'twilight', zone: 'Twilight zone', depth: 400, temp: 9,
    camY: -30, pitch: 16, drift: 0.4,
    el: 52, az: 22, ...AIR,
    exposure: 1, uwExposure: 1, ...NOON_SEA, sea: 1.0,
    uwUp: [0.014, 0.11, 0.19], uwSide: [0.005, 0.042, 0.082], uwDown: [0.001, 0.007, 0.018], uwSun: [0.03, 0.09, 0.12],
    window: 0.2, clarity: 14, rays: 0.22, snow: 0.8, bio: 0,
    shade: [0.86, 0.99, 1.06], light: [1.1, 1.02, 0.92], dof: 1, bloom: 0.14, tint: [1, 1, 1], sat: 0.92,
  },
  {
    id: 'midnight', zone: 'Midnight zone', depth: 1800, temp: 4,
    camY: -90, pitch: 4, drift: 0.3,
    el: 52, az: 22, ...AIR,
    exposure: 1, uwExposure: 1, ...NOON_SEA, sea: 1.0,
    uwUp: [0.003, 0.02, 0.06], uwSide: [0.001, 0.007, 0.022], uwDown: [0, 0.001, 0.004], uwSun: [0, 0, 0],
    window: 0.7, clarity: 28, rays: 0, snow: 1, bio: 0.3,
    shade: [0.86, 0.93, 1.2], light: [1.16, 1.02, 0.86], dof: 1, bloom: 0.16, tint: [1, 1, 1], sat: 1,
  },
  {
    id: 'seabed', zone: 'Abyssal plain', depth: 3800, temp: 2,
    camY: -181.86, pitch: -9, drift: 0,
    el: 52, az: 22, ...AIR,
    exposure: 1, uwExposure: 1, ...NOON_SEA, sea: 1.0,
    uwUp: [0.0006, 0.004, 0.012], uwSide: [0.0003, 0.002, 0.006], uwDown: [0, 0.0003, 0.001], uwSun: [0, 0, 0],
    window: 0.7, clarity: 28, rays: 0, snow: 1, bio: 1,
    shade: [0.7, 0.96, 1.2], light: [1.12, 1.0, 0.86], dof: 1, bloom: 0.18, tint: [1, 1, 1], sat: 1,
  },
];

const lerp = (a, b, t) => a + (b - a) * t;

// u runs 0..KEYS.length-1 (section index, fractional while between sections).
export function sample(u) {
  const max = KEYS.length - 1;
  const c = Math.min(Math.max(u, 0), max);
  const i = Math.min(Math.floor(c), max - 1);
  let t = c - i;
  t = t * t * (3 - 2 * t);
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const out = {};
  for (const key of Object.keys(a)) {
    const va = a[key];
    const vb = b[key];
    if (typeof va === 'number') out[key] = lerp(va, vb, t);
    else if (Array.isArray(va)) out[key] = va.map((v, n) => lerp(v, vb[n], t));
  }
  // The gauge reads the surface until the camera is actually under water.
  out.under = out.camY < 0;
  out.zone = out.under ? (t < 0.5 && i > 0 ? a : b).zone : KEYS[0].zone;
  if (!out.under) out.depth = 0;
  return out;
}
