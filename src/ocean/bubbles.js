// Air in the water, at real sizes and speeds: the cloud you drag down with
// you when you hit the water, the breaths you let go of, the trail behind the
// cursor. Bubbles are drawn the way a lens sees them: crisp, silvery rings
// near the focus distance, and soft round discs (bokeh) when close to the lens.
import * as THREE from 'three';
import { UNDERWATER_GLSL } from './water.js';

export const BUBBLES = {
  pool: 900, // how many can exist at once
  focus: 3, // metres: where the lens is focused under water
  aperture: 0.04, // metres: lens opening; bigger = softer, larger out-of-focus discs
  maxDisc: 0.09, // metres: cap on how big a blurred disc can grow
};

export function createBubbles(shared) {
  const N = BUBBLES.pool;
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  const start = new Float32Array(N * 4); // x, y, z, birth time
  const move = new Float32Array(N * 4); // initial velocity x, y, z, radius (m)
  for (let i = 0; i < N; i++) start[i * 4 + 3] = -1e4;
  const aStart = new THREE.InstancedBufferAttribute(start, 4).setUsage(THREE.DynamicDrawUsage);
  const aMove = new THREE.InstancedBufferAttribute(move, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aStart', aStart);
  geo.setAttribute('aMove', aMove);
  geo.instanceCount = N;

  const uniforms = {
    ...shared,
    uFocus: { value: BUBBLES.focus },
    uAperture: { value: BUBBLES.aperture },
    uMaxDisc: { value: BUBBLES.maxDisc },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aStart;
      attribute vec4 aMove;
      uniform float uTime, uFocus, uAperture, uMaxDisc, uClarity;
      varying vec2 vUv;
      varying float vA;
      varying float vSharp;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = aStart.x * 57.0 + uTime * 5.0;
        float age = uTime - aStart.w;
        float r = aMove.w;
        if (age < 0.0 || age > 14.0 || r <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        // the air first carries the momentum it was given, then rises at its own speed
        vec3 p = aStart.xyz + aMove.xyz * (1.0 - exp(-age * 2.5)) / 2.5;
        p.y += min(0.3, 0.1 + r * 70.0) * age; // small bubbles rise slowly, large ones about 0.3 m/s
        p.x += sin(age * (5.0 + r * 900.0) + aStart.x * 40.0) * r * 5.0; // big ones wobble as they rise
        p.z += cos(age * 4.0 + aStart.z * 30.0) * r * 4.0;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = max(-mv.z, 0.02);
        // out of focus, a point of light spreads into a disc (circle of confusion)
        float size = min(max(r * 2.0, uAperture * abs(d / uFocus - 1.0)), uMaxDisc);
        vSharp = clamp(r * 2.0 / size, 0.0, 1.0);
        vA = max(vSharp * vSharp, 0.025); // the same light spread over a bigger disc is dimmer
        vA *= smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(10.0, 14.0, age));
        vA *= step(p.y, -0.03); // bubbles burst at the surface
        vA *= exp(-d / uClarity);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        gl_Position = projectionMatrix * viewMatrix * vec4(p + (right * position.x + up * position.y) * size, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${UNDERWATER_GLSL}
      varying vec2 vUv;
      varying float vA;
      varying float vSharp;
      varying float vSeed;
      void main() {
        vec2 q = vUv * 2.0 - 1.0;
        q *= 1.0 + 0.09 * sin(atan(q.y, q.x) * 3.0 + vSeed) + 0.13 * vec2(-1.0, 1.0) * abs(sin(vSeed)); // rising bubbles flatten and wobble
        float d = length(q);
        if (d > 1.0) discard;
        // bubbles act as mirrors of the bright water above them
        vec3 light = uUwUp * 2.4 + uUwSun * 0.6 + uUwSide * 0.5 + 0.004;
        float rim = smoothstep(0.72, 0.97, d) * (1.0 - smoothstep(0.97, 1.0, d));
        float glint = smoothstep(0.32, 0.0, length(q - vec2(-0.34, 0.38)));
        vec3 sharp = light * (rim * 0.8 * (0.35 + 0.65 * smoothstep(-0.6, 0.9, q.y)) + glint * 2.4 + 0.1);
        vec3 bokeh = light * 0.5 * smoothstep(1.0, 0.45, d);
        gl_FragColor = vec4(mix(bokeh, sharp, vSharp) * vA, 1.0);
      }
    `,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;

  let next = 0;
  let dirty = false;
  function spawn(x, y, z, t, vx, vy, vz, r) {
    const i = next;
    next = (next + 1) % N;
    start[i * 4] = x;
    start[i * 4 + 1] = y;
    start[i * 4 + 2] = z;
    start[i * 4 + 3] = t;
    move[i * 4] = vx;
    move[i * 4 + 1] = vy;
    move[i * 4 + 2] = vz;
    move[i * 4 + 3] = r;
    dirty = true;
  }
  const rnd = (a, b) => a + (b - a) * Math.random();
  // mostly small bubbles, a few big ones, as in real entrained air
  const radius = (lo, hi) => lo + (hi - lo) * Math.pow(Math.random(), 3);

  return {
    mesh,
    uniforms,
    // The cloud of air you drag down when you hit the water.
    burst(c, t, count, downSpeed) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(Math.random()) * 1.6;
        spawn(
          c.x + Math.cos(a) * rr,
          c.y + rnd(-1.2, 0.6),
          c.z + Math.sin(a) * rr - rnd(0, 1.2),
          t + rnd(0, 0.35),
          rnd(-0.6, 0.6),
          -downSpeed * rnd(0.05, 0.45),
          rnd(-0.6, 0.6),
          radius(0.0005, 0.012),
        );
      }
    },
    // One breath let out: a short, bubbling cluster.
    puff(o, t, count, scale = 1) {
      for (let i = 0; i < count; i++) {
        spawn(
          o.x + rnd(-0.05, 0.05),
          o.y + rnd(-0.05, 0.05),
          o.z + rnd(-0.05, 0.05),
          t + rnd(0, 0.45),
          rnd(-0.12, 0.12),
          rnd(0.2, 0.5),
          rnd(-0.12, 0.12),
          radius(0.0015, 0.007) * scale,
        );
      }
    },
    single(p, t, r, vy = 0) {
      spawn(p.x, p.y, p.z, t, rnd(-0.05, 0.05), vy, rnd(-0.05, 0.05), r);
    },
    flush() {
      if (!dirty) return;
      aStart.needsUpdate = true;
      aMove.needsUpdate = true;
      dirty = false;
    },
  };
}
