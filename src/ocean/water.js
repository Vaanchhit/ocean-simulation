// The sea surface. Its shape comes from the wave spectrum (spectrum.js) and
// the ripples you make (ripples.js); this file decides how light meets it:
// from above, a rough mirror of the sky over dark water; from below, a bright
// window onto the sky inside a mirror of the deep.
import * as THREE from 'three';
import { RIPPLE_SIZE } from './ripples.js';

// A disc of rings that get wider with distance: fine detail at your feet,
// reaching past the horizon without millions of triangles.
function buildGrid() {
  const rings = 196;
  const spokes = 384;
  const growth = 1.046;
  const pos = new Float32Array((rings * spokes + 1) * 3);
  let p = 3; // vertex 0 is the centre
  for (let j = 0; j < rings; j++) {
    const radius = (0.12 * (Math.pow(growth, j + 1) - 1)) / (growth - 1);
    for (let i = 0; i < spokes; i++) {
      const t = (i / spokes) * Math.PI * 2;
      pos[p++] = Math.cos(t) * radius;
      pos[p++] = 0;
      pos[p++] = Math.sin(t) * radius;
    }
  }
  const idx = [];
  for (let i = 0; i < spokes; i++) idx.push(0, 1 + ((i + 1) % spokes), 1 + i);
  for (let j = 0; j < rings - 1; j++) {
    for (let i = 0; i < spokes; i++) {
      const a = 1 + j * spokes + i;
      const b = 1 + j * spokes + ((i + 1) % spokes);
      const c = a + spokes;
      const d = b + spokes;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// Colour of open water in a given direction, shared by the surface (as its
// haze) and by the backdrop behind it, so the two always match.
export const UNDERWATER_GLSL = /* glsl */ `
  uniform vec3 uUwUp;
  uniform vec3 uUwSide;
  uniform vec3 uUwDown;
  uniform vec3 uUwSun;
  uniform vec3 uLightDir; // where the sun appears to be, seen from under water
  vec3 uwBackdrop(vec3 d) {
    vec3 c = d.y > 0.0 ? mix(uUwSide, uUwUp, pow(d.y, 0.8)) : mix(uUwSide, uUwDown, pow(-d.y, 0.55));
    c += uUwSun * pow(max(dot(d, uLightDir), 0.0), 6.0);
    return c;
  }
`;

const SEA_GLSL = /* glsl */ `
  uniform sampler2D uDisp[3];
  uniform sampler2D uSlope[3];
  uniform vec3 uPatch;
  uniform float uTexel;
  uniform sampler2D uRip;
  uniform vec2 uRipCenter;
  vec2 ripUv(vec2 p) { return (p - uRipCenter) / ${RIPPLE_SIZE.toFixed(1)} + 0.5; }
`;

const vertexShader = /* glsl */ `
  ${SEA_GLSL}
  uniform vec2 uCenter;
  varying vec3 vWorld;
  varying vec2 vBase;
  vec3 disp(sampler2D t, vec2 p, float L, float spacing) {
    // waves finer than the mesh here are averaged away, not aliased
    float lod = max(0.0, log2(spacing * 1.4 / (L * uTexel)));
    return textureLod(t, p / L + 0.5 * uTexel, lod).xyz;
  }
  void main() {
    vec2 base = position.xz + uCenter;
    float spacing = max(0.12, length(position.xz) * 0.046);
    vec3 d = disp(uDisp[0], base, uPatch.x, spacing) + disp(uDisp[1], base, uPatch.y, spacing) + disp(uDisp[2], base, uPatch.z, spacing);
    vec2 r = ripUv(base);
    if (all(greaterThan(r, vec2(0.0))) && all(lessThan(r, vec2(1.0)))) d.y += textureLod(uRip, r, 0.0).r;
    vWorld = vec3(base.x + d.x, d.y, base.y + d.z);
    vBase = base;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  ${SEA_GLSL}
  uniform samplerCube uSky;
  uniform sampler2D uNoise, uCaustic;
  uniform vec3 uSunDir, uSunColor, uWaterColor, uSssColor;
  uniform float uTime, uFogDist, uUnder, uWindow, uClarity, uHs, uFoamAmt, uStorm;
  uniform vec2 uWindDir;
  uniform float uPolar, uShimmer, uNear;
  uniform float uFoam, uFoamRadius;
  uniform vec2 uFoamCenter;
  ${UNDERWATER_GLSL}
  varying vec3 vWorld;
  varying vec2 vBase;

  float fresnel(float c, float n) { // exact, for light leaving medium 1 into 2, n = n1/n2
    float s2 = n * n * (1.0 - c * c);
    if (s2 >= 1.0) return 1.0;
    float t = sqrt(1.0 - s2);
    float a = (n * c - t) / (n * c + t), b = (c - n * t) / (c + n * t);
    return 0.5 * (a * a + b * b);
  }
  // Foam is a net of bubbles: solid where fresh, lace as it dissolves.
  float lace(vec2 p) {
    float w = texture2D(uNoise, p * 0.004 + uTime * 0.0002).r;
    vec2 q = p + 0.4 * vec2(w, texture2D(uNoise, p * 0.004 + 0.37).g);
    float a = texture2D(uCaustic, q * 0.21).r, b = texture2D(uCaustic, q.yx * 0.67 + 0.3).r;
    return clamp(a * 0.33 + b * 0.27, 0.0, 1.0);
  }

  void main() {
    vec3 V = cameraPosition - vWorld;
    float dist = length(V);
    V /= dist;
    if (uUnder > 0.5 && dist > uClarity * 6.0) {
      gl_FragColor = vec4(uwBackdrop(-V), 1.0);
      return;
    }

    // Slopes of all three scales. The mip chain also stores squared slopes, so
    // whatever is too small to see from here comes back as roughness.
    vec2 off = vec2(0.5 * uTexel);
    vec4 s0 = texture2D(uSlope[0], vBase / uPatch.x + off, uUnder);
    vec4 s1 = texture2D(uSlope[1], vBase / uPatch.y + off, uUnder * 1.6);
    vec4 s2 = texture2D(uSlope[2], vBase / uPatch.z + off, uUnder * 2.2); // from below, water between softens the finest detail
    // gusts: the wind roughens the sea in drifting patches, never evenly
    float gust = texture2D(uNoise, vBase * 0.00013 + uTime * 0.00006).r * 0.6 + texture2D(uNoise, vBase.yx * 0.00051 - uTime * 0.0001).g * 0.4;
    gust = mix(0.45, 1.35, smoothstep(0.25, 0.75, gust));
    vec2 slope = s0.xy + s1.xy + s2.xy * gust;
    vec2 var = max(s0.zw - s0.xy * s0.xy, 0.0) + max(s1.zw - s1.xy * s1.xy, 0.0) + max(s2.zw - s2.xy * s2.xy, 0.0) * gust * gust;
    vec2 ru = ripUv(vBase);
    if (all(greaterThan(ru, vec2(0.01))) && all(lessThan(ru, vec2(0.99)))) {
      float e = 1.0 / 256.0, w = ${(RIPPLE_SIZE / 128).toFixed(5)};
      slope += vec2(texture2D(uRip, ru + vec2(e, 0.0)).r - texture2D(uRip, ru - vec2(e, 0.0)).r,
                    texture2D(uRip, ru + vec2(0.0, e)).r - texture2D(uRip, ru - vec2(0.0, e)).r) / w;
    }
    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    float sig2 = 0.5 * (var.x + var.y);
    float sigma = sqrt(sig2);

    float cov = texture2D(uDisp[0], vBase / uPatch.x + off).a + 0.6 * texture2D(uDisp[1], vBase / uPatch.y + off).a;
    cov = clamp(cov * uFoamAmt, 0.0, 1.0);
    cov *= mix(1.0, 0.64, uStorm); // even a gale leaves dark water showing through the lace
    if (uFoam > 0.002) cov = max(cov, uFoam * smoothstep(uFoamRadius, uFoamRadius * 0.25, length(vBase - uFoamCenter)));
    float foam = 0.0;
    if (cov > 0.01) foam = mix(smoothstep(1.0 - cov, 1.35 - cov + 0.55 * uFoam * smoothstep(uFoamRadius * 1.2, 0.0, length(vBase - uFoamCenter)), lace(vBase)) * smoothstep(0.0, 0.25, cov), cov * cov * 0.4, smoothstep(60.0, 260.0, dist));
    // fresh foam is a froth of fine bubbles, not flat white paint
    if (uFoam > 0.002) foam *= mix(1.0, 0.25 + 0.5 * lace(vBase * 4.3), smoothstep(uFoamRadius * 1.3, uFoamRadius * 0.5, length(vBase - uFoamCenter)));
    // a gale combs old foam into long streaks down the wind
    if (uStorm > 0.35) {
      vec2 al = vec2(dot(vBase, uWindDir), dot(vBase, vec2(-uWindDir.y, uWindDir.x)));
      float st = texture2D(uNoise, al * vec2(0.0006, 0.0065) + uTime * vec2(-0.0003, 0.0)).r * 0.6 + texture2D(uNoise, al * vec2(0.0019, 0.021)).g * 0.4;
      float fine = lace(vBase * 0.8);
      foam = max(foam, smoothstep(0.5, 0.78, st) * smoothstep(0.25, 0.7, fine) * smoothstep(0.35, 1.0, uStorm) * 0.42);
    }

    if (uUnder > 0.5) {
      if (dist < uNear || dot(N, V) > 0.03) discard; // a trough dipping below the lens: look straight through it
      vec3 Nd = -N, I = -V;
      float c = clamp(-dot(I, Nd), 0.0, 1.0);
      // ripples smaller than a pixel blur the edge of the window
      float Fr = 0.0;
      float spread = 0.32 + 2.2 * sigma;
      for (int i = -4; i <= 4; i++) Fr += fresnel(clamp(c + float(i) * 0.25 * spread, 0.0, 1.0), 1.333) / 9.0;
      vec3 T = refract(I, Nd, 1.333);
      vec3 Td = dot(T, T) > 0.0 ? T : vec3(I.x, 0.02, I.z);
      Td.y = max(abs(Td.y), 0.02);
      Td = normalize(Td);
      vec3 through = textureLod(uSky, Td, 3.2).rgb * uWindow; // the sky, blurred by metres of water
      // each ripple is a lens: light gathers into bright threads and leaves soft shade between
      float focus = texture2D(uCaustic, vBase / uPatch.z).r * 0.6 + texture2D(uCaustic, vBase.yx / uPatch.z * 0.43 + 0.2).r * 0.4;
      // on the steep wall of a crater the ripple pattern would smear into bars
      float steep = smoothstep(0.35, 1.1, length(slope));
      focus = mix(focus, 0.7, steep);
      foam *= 1.0 - 0.85 * steep;
      focus = mix(0.75, focus, uShimmer);
      through *= 0.5 + 0.6 * focus;
      // light that crossed metres of water to reach the lens has lost its red
      vec3 tint = exp(-vec3(0.075, 0.018, 0.014) * min(dist, 30.0));
      through *= tint;
      through += uSunColor * uWindow * (1.4 * pow(max(dot(Td, uSunDir), 0.0), 900.0) + 0.12 * pow(max(dot(Td, uSunDir), 0.0), 24.0));
      vec3 R = reflect(I, Nd);
      R.y = -abs(R.y);
      vec3 col = mix(through, uwBackdrop(R) * (0.95 + 0.25 * focus), Fr);
      col = mix(col, uwBackdrop(vec3(0.0, 1.0, 0.0)) * 1.4 + through * 0.2, foam * mix(0.85, 0.4, uStorm)); // from below, foam is a soft shadowed veil
      col = mix(uwBackdrop(I), col, exp(-dist / uClarity));
      gl_FragColor = vec4(col, 1.0);
      return;
    }

    float NV = dot(N, V);
    if (NV < 0.02) { N = normalize(N + V * (0.02 - NV)); NV = 0.02; } // faces turned away are hidden by the crest in front
    // Fresnel averaged over the roughness the pixel hides (Bruneton 2010)
    float F = 0.02 + 0.98 * pow(1.0 - NV, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
    // A polarising filter on the lens, as any photographer would use here: glare
    // off water is polarised, so the filter removes most of it (nearly all at
    // Brewster's angle, less toward the horizon) and shows the water itself.
    float ci = clamp(NV, 0.03, 1.0), ct = sqrt(1.0 - (1.0 - ci * ci) / 1.777);
    float rs = (ci - 1.333 * ct) / (ci + 1.333 * ct), rp = (1.333 * ci - ct) / (1.333 * ci + ct);
    float filterOut = mix(1.0, clamp(2.0 * rp * rp / (rs * rs + rp * rp), 0.0, 1.0), uPolar);
    F *= filterOut;
    vec3 R = reflect(-V, N);
    // light arriving from below the horizon has bounced off another wave: darker
    float low = smoothstep(-0.25, 0.02, R.y);
    R.y = abs(R.y) + 0.9 * sigma;
    R = normalize(R);
    vec3 refl = textureLod(uSky, R, clamp(log2(1.0 + sigma * 190.0), 0.0, 6.0)).rgb * mix(0.45, 1.0, low);

    // inside the hole the camera punched, the far wall faces the near one, not the sky
    float open = uFoam > 0.002 ? 1.0 - uFoam * smoothstep(0.2, 0.6, length(slope)) * smoothstep(1.7, 0.9, length(vBase - uFoamCenter)) : 1.0;
    refl *= mix(0.12, 1.0, open);

    vec3 amb = textureLod(uSky, vec3(0.0, 1.0, 0.0), 7.0).rgb;
    // light that went in, scattered and came back: more of it through thin crests
    float height = clamp(vWorld.y / max(uHs, 0.1) + 0.35, 0.0, 1.6);
    vec3 body = uWaterColor * amb * (0.7 + 0.5 * height);
    float toward = pow(max(dot(-V, normalize(vec3(uSunDir.x, 0.1, uSunDir.z))), 0.0), 4.0);
    float face = max(0.0, 0.5 - 0.5 * dot(uSunDir, N));
    body += uSssColor * uSunColor * (toward * height * face * face * 0.32 + 0.012 * height);
    vec3 col = mix(body, refl, F);

    // Sun glitter, stretched along the wind like the real slope distribution
    vec3 H = normalize(V + uSunDir);
    vec2 hs = -H.xz / max(H.y, 0.05) - slope;
    vec2 v2 = var + 0.00035;
    float D = exp(-0.5 * (hs.x * hs.x / v2.x + hs.y * hs.y / v2.y)) / (6.2831853 * sqrt(v2.x * v2.y));
    float Fh = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
    float up = smoothstep(-0.02, 0.03, uSunDir.y);
    vec3 glit = uSunColor * (Fh * D / (4.0 * max(NV, 0.08) * pow(max(H.y, 0.1), 4.0)) * 0.06 * up);
    glit *= mix(1.0, filterOut, 0.6) * open * open * open;
    col += glit / (1.0 + 0.07 * max(glit.r, max(glit.g, glit.b)));

    vec3 foamCol = amb * mix(1.05, 1.35, uStorm) + uSunColor * 0.05 * max(dot(N, uSunDir), 0.0);
    col = mix(col, foamCol, foam * 0.88);

    vec3 horizon = textureLod(uSky, normalize(vec3(-V.x, 0.02, -V.z)), 2.0).rgb;
    col = mix(col, horizon, 1.0 - exp(-pow(dist / uFogDist, 1.2)));
    gl_FragColor = vec4(col, 1.0);
  }
`;

function buildNoise() {
  const n = 256;
  let s = 99;
  const d = new Uint8Array(n * n * 4);
  for (let i = 0; i < d.length; i++) d[i] = ((s = (s * 16807) % 2147483647) >> 8) & 255;
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function underwaterUniforms() {
  return {
    uUwUp: { value: new THREE.Color() },
    uUwSide: { value: new THREE.Color() },
    uUwDown: { value: new THREE.Color() },
    uUwSun: { value: new THREE.Color() },
    uLightDir: { value: new THREE.Vector3(0, 1, 0) },
  };
}

export function createWater(spectrum, ripples, size) {
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...spectrum.uniforms,
      ...ripples.uniforms,
      uTexel: { value: 1 / size },
      uTime: { value: 0 },
      uHs: { value: 0.5 },
      uFoamAmt: { value: 1 },
      uStorm: { value: 0 },
      uWindDir: { value: new THREE.Vector2(1, 0) },
      uCenter: { value: new THREE.Vector2() },
      uSky: { value: null },
      uNoise: { value: buildNoise() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color() },
      uWaterColor: { value: new THREE.Color() },
      uSssColor: { value: new THREE.Color() },
      uFogDist: { value: 9000 },
      uUnder: { value: 0 },
      uWindow: { value: 1 },
      uPolar: { value: 0.8 }, // 0 = no filter, 1 = fully turned
      uNear: { value: 0 },
      uShimmer: { value: 0.35 }, // how much the surface sparkles, seen from below
      uClarity: { value: 28 },
      uFoam: { value: 0 },
      uFoamRadius: { value: 1 },
      uFoamCenter: { value: new THREE.Vector2() },
      ...underwaterUniforms(),
    },
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(buildGrid(), material);
  mesh.frustumCulled = false;
  return mesh;
}
