// The sea, as oceanographers describe it: not a handful of sine waves but a
// spectrum. Wind speed, direction and fetch give a JONSWAP energy spectrum;
// every frame the GPU evolves tens of thousands of waves with real deep-water
// dispersion and sums them with an inverse FFT (Tessendorf's method).
//
// Three patches of sea at different scales are layered so no repeat is
// visible: long swell, wind waves, and ripples down to a few centimetres.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const G = 9.81;
export const PATCHES = [241, 37, 7.3]; // metres; deliberately not multiples of each other
// which wavenumbers each patch owns, so no wave is counted twice
const CUTS = [0.0001, ((2 * Math.PI) / PATCHES[1]) * 6, ((2 * Math.PI) / PATCHES[2]) * 6, 1e4];

export const SEA_STATE = {
  wind: 5, // m/s, ten metres above the sea
  direction: 0.9, // radians; the way the wind blows (0 = +x, PI/2 = toward the camera)
  fetch: 120e3, // metres of open water the wind has worked on
  swell: 0.5, // long swell from a distant storm, 0..1
  foam: 0.74, // how easily crests break
  chop: 1.0, // how far crests are pinched forward (0 = rounded waves)
};

const quadVert = /* glsl */ `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const SPECTRUM = /* glsl */ `
  uniform float uWind, uDir, uFetch, uSwell;
  const float G = ${G};
  float dispersion(float k) { return sqrt(G * k + 7.4e-5 * k * k * k); } // gravity plus surface tension
  float jonswap(float w, float wp, float alpha, float gamma) {
    float s = w <= wp ? 0.07 : 0.09;
    float r = exp(-pow((w - wp) / (s * wp), 2.0) * 0.5);
    return alpha * G * G / pow(w, 5.0) * exp(-1.25 * pow(wp / w, 4.0)) * pow(gamma, r);
  }
  // energy per unit of wavenumber area, travelling in direction k
  float energy(vec2 k) {
    float kl = length(k);
    if (kl < 1e-4) return 0.0;
    float w = dispersion(kl);
    float dw = (G + 3.0 * 7.4e-5 * kl * kl) / (2.0 * w);
    float U = max(uWind, 0.5);
    float wp = 22.0 * pow(G * G / (U * uFetch), 1.0 / 3.0);
    float alpha = 0.076 * pow(U * U / (uFetch * G), 0.22);
    float th = atan(k.y, k.x) - uDir;
    // waves near the peak run with the wind; short ones scatter to the sides
    float x = w / wp;
    float s = x < 1.0 ? 6.97 * pow(x, 4.06) : 9.77 * pow(x, -2.33 - 1.45 * (U * wp / G - 1.17));
    s = clamp(s, 0.6, 40.0);
    float norm = 0.282 * sqrt(s + 0.27);
    float d = norm * pow(abs(cos(th * 0.5)), 2.0 * s);
    float e = jonswap(w, wp, alpha, 3.3) * d;
    // swell: narrow, long, arriving from somewhere else entirely
    e += uSwell * uSwell * 0.085 * jonswap(w, 0.75, 0.0081, 6.0) * 1.55 * pow(abs(cos((th - 0.7) * 0.5)), 60.0);
    return e * dw / kl * exp(-kl * kl * 1.2e-5);
  }
`;

// The amplitude of each wave: the spectrum's energy times a fixed random draw.
const initFrag = /* glsl */ `
  precision highp float;
  uniform sampler2D uNoise;
  uniform float uN;
  uniform vec3 uL;
  uniform vec4 uCuts;
  ${SPECTRUM}
  out vec4 o;
  vec2 amp(ivec2 q, int c, vec2 k, float dk) {
    float kl = length(k);
    if (kl < uCuts[c] || kl >= uCuts[c + 1]) return vec2(0.0);
    int N = int(uN);
    ivec2 t = ivec2((q.x + N) % N + c * N, (q.y + N) % N);
    return texelFetch(uNoise, t, 0).rg * sqrt(max(energy(k), 0.0) * dk * dk * 0.25);
  }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    int N = int(uN);
    int c = p.x / N;
    ivec2 q = ivec2(p.x - c * N, p.y);
    float dk = 6.2831853 / uL[c];
    vec2 n = vec2(q) - uN * 0.5;
    vec2 k = n * dk;
    // this wave, and the one running the opposite way, so the sum is real
    vec2 a = amp(q, c, k, dk);
    vec2 b = amp(ivec2(N - q.x, N - q.y), c, -k, dk);
    o = vec4(a, b.x, -b.y);
  }
`;

// Move every wave forward to now, and pack eight real fields into four
// complex signals: height, sideways pinch, slopes, and how much crests fold.
const evolveFrag = /* glsl */ `
  precision highp float;
  uniform sampler2D uH0;
  uniform float uN, uTime;
  uniform vec3 uL;
  layout(location = 0) out vec4 o0;
  layout(location = 1) out vec4 o1;
  vec2 mul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
  vec2 I(vec2 a) { return vec2(-a.y, a.x); }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    int N = int(uN);
    int c = p.x / N;
    vec2 k = (vec2(p.x - c * N, p.y) - uN * 0.5) * 6.2831853 / uL[c];
    float kl = max(length(k), 1e-5);
    float w = sqrt(${G} * kl + 7.4e-5 * kl * kl * kl);
    vec4 h0 = texelFetch(uH0, p, 0);
    vec2 e = vec2(cos(w * uTime), -sin(w * uTime));
    vec2 h = mul(h0.xy, e) + mul(h0.zw, vec2(e.x, -e.y));
    vec2 kn = k / kl;
    vec2 dx = I(h) * kn.x, dz = I(h) * kn.y; // pull water toward the crests, so they sharpen
    vec2 sx = I(h) * k.x, sz = I(h) * k.y;
    vec2 dxx = -h * k.x * kn.x, dzz = -h * k.y * kn.y, dxz = -h * k.x * kn.y;
    o0 = vec4(h + I(dx), dz + I(dxz));
    o1 = vec4(sx + I(sz), dxx + I(dzz));
  }
`;

// One butterfly step of the inverse FFT (Stockham, so no bit reversal).
const fftFrag = /* glsl */ `
  precision highp float;
  uniform sampler2D uA, uB;
  uniform float uN, uStep;
  uniform int uAxis;
  layout(location = 0) out vec4 o0;
  layout(location = 1) out vec4 o1;
  vec4 cm(vec4 a, vec2 w) { return vec4(a.x * w.x - a.y * w.y, a.x * w.y + a.y * w.x, a.z * w.x - a.w * w.y, a.z * w.y + a.w * w.x); }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    int N = int(uN);
    int c = p.x / N;
    int i = uAxis == 0 ? p.x - c * N : p.y;
    int m = int(uStep); // size of the transforms being joined
    int j = i % m;
    int blk = i / m;
    int half_ = m / 2;
    int jj = j % half_;
    int src = blk * half_ + jj;
    float ang = 6.2831853 * float(j) / float(m);
    vec2 w = vec2(cos(ang), sin(ang));
    ivec2 a = p, b = p;
    if (uAxis == 0) { a.x = c * N + src; b.x = a.x + N / 2; } else { a.y = src; b.y = src + N / 2; }
    o0 = texelFetch(uA, a, 0) + cm(texelFetch(uA, b, 0), w);
    o1 = texelFetch(uB, a, 0) + cm(texelFetch(uB, b, 0), w);
  }
`;

// Unpack one patch into the textures the water shader reads. Foam is
// remembered from frame to frame: it is born where a crest folds over itself
// and then slowly dissolves.
const mergeFrag = /* glsl */ `
  precision highp float;
  uniform sampler2D uA, uB, uPrev;
  uniform float uN, uChop, uDt, uFoamBias;
  uniform int uC;
  layout(location = 0) out vec4 o0; // xyz displacement, foam
  layout(location = 1) out vec4 o1; // slope xz, squared slope xz (their mips give roughness)
  void main() {
    ivec2 q = ivec2(gl_FragCoord.xy);
    float sgn = ((q.x + q.y) & 1) == 0 ? 1.0 : -1.0;
    ivec2 p = ivec2(q.x + uC * int(uN), q.y);
    vec4 a = texelFetch(uA, p, 0) * sgn;
    vec4 b = texelFetch(uB, p, 0) * sgn;
    vec3 D = vec3(a.y * uChop, a.x, a.z * uChop);
    float jxx = 1.0 + uChop * b.z, jzz = 1.0 + uChop * b.w, jxz = uChop * a.w;
    float J = jxx * jzz - jxz * jxz;
    vec2 s = vec2(b.x / max(jxx, 0.35), b.y / max(jzz, 0.35));
    float prev = texelFetch(uPrev, q, 0).a;
    float born = clamp((uFoamBias - J) * 1.8, 0.0, 1.0);
    o0 = vec4(D, max(prev * exp(-uDt * 0.42), born));
    o1 = vec4(s, s * s);
  }
`;

// Where sunlight lands after bending through ripples. A fine sheet of points
// is pushed along its refracted rays; where the sheet bunches up, light is
// bright. This is what makes real caustic lines, with real sharp folds.
const causticVert = /* glsl */ `
  uniform sampler2D uSlope;
  uniform vec3 uSun;
  uniform float uDepth, uL;
  varying vec2 vOld, vNew;
  void main() {
    vec2 p = position.xy; // patch units, a little larger than 0..1
    vec2 s = textureLod(uSlope, p, 0.0).xy;
    vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
    vec3 r = refract(-uSun, n, 0.75);
    vec3 r0 = refract(-uSun, vec3(0.0, 1.0, 0.0), 0.75);
    vec2 off = (r.xz / max(-r.y, 0.2) - r0.xz / max(-r0.y, 0.2)) * uDepth / uL;
    vOld = p * uL;
    vNew = (p + off) * uL;
    gl_Position = vec4((p + off) * 2.0 - 1.0, 0.0, 1.0);
  }
`;
const causticFrag = /* glsl */ `
  varying vec2 vOld, vNew;
  void main() {
    vec2 ox = dFdx(vOld), oy = dFdy(vOld), nx = dFdx(vNew), ny = dFdy(vNew);
    float a = abs(ox.x * oy.y - ox.y * oy.x), b = abs(nx.x * ny.y - nx.y * ny.x);
    gl_FragColor = vec4(vec3(min(a / max(b, 1e-7), 8.0)), 1.0);
  }
`;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSpectrum(renderer, { size = 256 } = {}) {
  const N = size;
  const state = { ...SEA_STATE };

  // One fixed random draw per wave. Keeping it fixed is what lets the weather
  // change smoothly: the same waves grow and shrink instead of being replaced.
  const r = rng(20261229);
  const noise = new Float32Array(N * 3 * N * 4);
  for (let i = 0; i < noise.length; i += 4) {
    const m = Math.sqrt(-2 * Math.log(Math.max(r(), 1e-9)));
    const t = r() * Math.PI * 2;
    noise[i] = m * Math.cos(t);
    noise[i + 1] = m * Math.sin(t);
  }
  const noiseTex = new THREE.DataTexture(noise, N * 3, N, THREE.RGBAFormat, THREE.FloatType);
  noiseTex.needsUpdate = true;

  const flat = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };
  const h0 = new THREE.WebGLRenderTarget(N * 3, N, flat);
  const ping = [0, 1].map(() => new THREE.WebGLRenderTarget(N * 3, N, { ...flat, count: 2 }));
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const patchRT = () => {
    const t = new THREE.WebGLRenderTarget(N, N, {
      type: THREE.HalfFloatType,
      count: 2,
      depthBuffer: false,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
    });
    t.textures.forEach((x) => (x.anisotropy = Math.min(maxAniso, 8)));
    return t;
  };
  const patches = PATCHES.map(() => [patchRT(), patchRT()]);
  let flip = 0;

  const L = { value: new THREE.Vector3(...PATCHES) };
  const pass = (fragmentShader, uniforms) => {
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: quadVert,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    return { q: new FullScreenQuad(material), u: uniforms };
  };
  const init = pass(initFrag, {
    uNoise: { value: noiseTex }, uN: { value: N }, uL: L, uCuts: { value: new THREE.Vector4(...CUTS) },
    uWind: { value: 0 }, uDir: { value: 0 }, uFetch: { value: 0 }, uSwell: { value: 0 },
  });
  const evolve = pass(evolveFrag, { uH0: { value: h0.texture }, uN: { value: N }, uTime: { value: 0 }, uL: L });
  const fft = pass(fftFrag, { uA: { value: null }, uB: { value: null }, uN: { value: N }, uStep: { value: 2 }, uAxis: { value: 0 } });
  const merge = pass(mergeFrag, {
    uA: { value: null }, uB: { value: null }, uPrev: { value: null }, uN: { value: N }, uC: { value: 0 },
    uChop: { value: 1 }, uDt: { value: 0 }, uFoamBias: { value: 0.78 },
  });

  // caustics from the ripple patch
  const cN = 224;
  const cGeo = new THREE.PlaneGeometry(1.4, 1.4, cN, cN).translate(0.5, 0.5, 0);
  const caustic = new THREE.WebGLRenderTarget(512, 512, {
    type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  const cMat = new THREE.ShaderMaterial({
    vertexShader: causticVert, fragmentShader: causticFrag,
    uniforms: { uSlope: { value: null }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uDepth: { value: 2.6 }, uL: { value: PATCHES[2] } },
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
  const cMesh = new THREE.Mesh(cGeo, cMat);
  cMesh.frustumCulled = false;
  const cScene = new THREE.Scene();
  cScene.add(cMesh);
  const cCam = new THREE.Camera();

  // ---------- the same sea on the CPU ----------
  // Floating things and the camera need to know the height of the water. The
  // biggest hundred or so waves carry nearly all of it, so sum just those,
  // using the very same random draw: what floats agrees with what you see.
  let modes = [];
  function energyJS(kx, kz) {
    const kl = Math.hypot(kx, kz);
    if (kl < 1e-4) return 0;
    const w = Math.sqrt(G * kl + 7.4e-5 * kl ** 3);
    const dw = (G + 3 * 7.4e-5 * kl * kl) / (2 * w);
    const U = Math.max(state.wind, 0.5);
    const wp = 22 * Math.cbrt((G * G) / (U * state.fetch));
    const alpha = 0.076 * ((U * U) / (state.fetch * G)) ** 0.22;
    const jon = (w_, wp_, al, ga) => {
      const s = w_ <= wp_ ? 0.07 : 0.09;
      const rr = Math.exp(-(((w_ - wp_) / (s * wp_)) ** 2) * 0.5);
      return ((al * G * G) / w_ ** 5) * Math.exp(-1.25 * (wp_ / w_) ** 4) * ga ** rr;
    };
    const th = Math.atan2(kz, kx) - state.direction;
    const x = w / wp;
    let s = x < 1 ? 6.97 * x ** 4.06 : 9.77 * x ** (-2.33 - 1.45 * ((U * wp) / G - 1.17));
    s = Math.min(Math.max(s, 0.6), 40);
    const d = 0.282 * Math.sqrt(s + 0.27) * Math.abs(Math.cos(th * 0.5)) ** (2 * s);
    let e = jon(w, wp, alpha, 3.3) * d;
    e += state.swell ** 2 * 0.085 * jon(w, 0.75, 0.0081, 6) * 1.55 * Math.abs(Math.cos((th - 0.7) * 0.5)) ** 60;
    return ((e * dw) / kl) * Math.exp(-kl * kl * 1.2e-5);
  }
  function pickModes() {
    const all = [];
    for (let c = 0; c < 2; c++) {
      const dk = (2 * Math.PI) / PATCHES[c];
      const span = Math.min(N / 2 - 1, 40);
      for (let j = -span; j <= span; j++)
        for (let i = -span; i <= span; i++) {
          const kx = i * dk;
          const kz = j * dk;
          const kl = Math.hypot(kx, kz);
          if (kl < CUTS[c] || kl >= CUTS[c + 1]) continue;
          const a = Math.sqrt(Math.max(energyJS(kx, kz), 0) * dk * dk * 0.25);
          if (a < 1e-5) continue;
          const id = ((j + N / 2) * N * 3 + (i + N / 2) + c * N) * 4;
          all.push([kx, kz, Math.sqrt(G * kl + 7.4e-5 * kl ** 3), 2 * a * noise[id], 2 * a * noise[id + 1], a * Math.hypot(noise[id], noise[id + 1])]);
        }
    }
    all.sort((p, q) => q[5] - p[5]);
    modes = all.slice(0, 420);
  }
  function sumModes(x, z, t, out) {
    let y = 0;
    let dx = 0;
    let dz = 0;
    for (const m of modes) {
      const p = m[0] * x + m[1] * z - m[2] * t;
      const c = Math.cos(p);
      const n = Math.sin(p);
      const h = m[3] * n + m[4] * c;
      const k = Math.hypot(m[0], m[1]);
      y += m[3] * c - m[4] * n;
      dx -= (m[0] / k) * h;
      dz -= (m[1] / k) * h;
    }
    out.y = y;
    out.x = dx * state.chop;
    out.z = dz * state.chop;
    return out;
  }
  // Water also moves sideways, so look for the piece of sea that ends up here.
  const o = { x: 0, y: 0, z: 0 };
  function height(x, z, t) {
    sumModes(x, z, t, o);
    for (let i = 0; i < 3; i++) sumModes(x - o.x, z - o.z, t, o); // steep seas need a few goes
    return o.y;
  }

  let dirty = true;
  let picked = -1;
  let stale = false;
  const uniforms = {
    uDisp: { value: patches.map((p) => p[0].textures[0]) },
    uSlope: { value: patches.map((p) => p[0].textures[1]) },
    uPatch: { value: new THREE.Vector3(...PATCHES) },
    uCaustic: { value: caustic.texture },
    uCausticL: { value: PATCHES[2] },
  };

  function run(p, target) {
    renderer.setRenderTarget(target);
    p.q.render(renderer);
  }

  return {
    uniforms,
    state,
    height,
    set(o) {
      for (const k of Object.keys(o)) if (Math.abs((state[k] ?? 0) - o[k]) > 1e-4) { state[k] = o[k]; dirty = true; }
    },
    update(t, dt, sun) {
      const keepTarget = renderer.getRenderTarget();
      const keepClear = renderer.autoClear;
      renderer.autoClear = false;
      if (dirty) {
        init.u.uWind.value = state.wind;
        init.u.uDir.value = state.direction;
        init.u.uFetch.value = state.fetch;
        init.u.uSwell.value = state.swell;
        run(init, h0);
        dirty = false;
        stale = true;
      }
      // re-choosing the floating-height waves is slower, so do it a few times a second at most
      if (stale && (picked < 0 || t - picked > 0.3)) {
        pickModes();
        picked = t;
        stale = false;
      }
      evolve.u.uTime.value = t;
      let src = 0;
      run(evolve, ping[0]);
      for (let axis = 0; axis < 2; axis++)
        for (let m = 2; m <= N; m *= 2) {
          fft.u.uA.value = ping[src].textures[0];
          fft.u.uB.value = ping[src].textures[1];
          fft.u.uStep.value = m;
          fft.u.uAxis.value = axis;
          src = 1 - src;
          run(fft, ping[src]);
        }
      const back = flip;
      flip = 1 - flip;
      merge.u.uA.value = ping[src].textures[0];
      merge.u.uB.value = ping[src].textures[1];
      merge.u.uChop.value = state.chop;
      merge.u.uDt.value = dt;
      merge.u.uFoamBias.value = state.foam;
      patches.forEach((p, c) => {
        merge.u.uC.value = c;
        merge.u.uPrev.value = p[back].textures[0];
        run(merge, p[flip]);
        uniforms.uDisp.value[c] = p[flip].textures[0];
        uniforms.uSlope.value[c] = p[flip].textures[1];
      });
      cMat.uniforms.uSlope.value = uniforms.uSlope.value[2];
      cMat.uniforms.uSun.value.copy(sun).setY(Math.max(sun.y, 0.35)).normalize();
      renderer.setRenderTarget(caustic);
      renderer.clear();
      renderer.render(cScene, cCam);
      renderer.autoClear = keepClear;
      renderer.setRenderTarget(keepTarget);
    },
  };
}
