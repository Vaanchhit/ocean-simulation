// The patch of sea within reach. A small wave-equation simulation follows the
// camera; anything that touches the water (your cursor, the camera, raindrops,
// the dive) pushes on it, and rings spread, cross and die away.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const RIPPLE_SIZE = 22; // metres across
const N = 256;
const MAX = 24;
const CELL = RIPPLE_SIZE / N;

export function createRipples(renderer) {
  const rt = () =>
    new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  let a = rt();
  let b = rt();
  const pushes = Array.from({ length: MAX }, () => new THREE.Vector4());
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPrev: { value: null }, uShift: { value: new THREE.Vector2() }, uPush: { value: pushes }, uN: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uPrev;
      uniform vec2 uShift;
      uniform vec4 uPush[${MAX}];
      uniform int uN;
      varying vec2 vUv;
      void main() {
        vec2 uv = vUv + uShift;
        float e = 1.0 / ${N}.0;
        vec2 c = texture2D(uPrev, uv).rg;
        float around = texture2D(uPrev, uv + vec2(e, 0.0)).r + texture2D(uPrev, uv - vec2(e, 0.0)).r
                     + texture2D(uPrev, uv + vec2(0.0, e)).r + texture2D(uPrev, uv - vec2(0.0, e)).r;
        float h = 2.0 * c.r - c.g + 0.11 * (around - 4.0 * c.r);
        h = mix(h, around * 0.25, 0.012) * 0.991;
        for (int i = 0; i < ${MAX}; i++) {
          if (i >= uN) break;
          vec2 d = (vUv - uPush[i].xy) * ${RIPPLE_SIZE.toFixed(1)} / uPush[i].z;
          float r = dot(d, d);
          h += uPush[i].w * (1.0 - r) * exp(-r); // water pushed down rises around the edge
        }
        vec2 q = min(vUv, 1.0 - vUv);
        h *= smoothstep(0.0, 0.05, min(q.x, q.y));
        gl_FragColor = vec4(clamp(h, -0.4, 0.4), c.r, 0.0, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
  const quad = new FullScreenQuad(mat);
  const center = new THREE.Vector2();
  const queue = [];
  const uniforms = { uRip: { value: a.texture }, uRipCenter: { value: center } };
  let acc = 0;
  return {
    uniforms,
    push(x, z, radius, strength) {
      if (queue.length < 80) queue.push([x, z, radius, strength]);
    },
    update(cx, cz, dt) {
      acc = Math.min(acc + dt, 0.05);
      const keep = renderer.getRenderTarget();
      while (acc >= 1 / 60) {
        acc -= 1 / 60;
        const nx = Math.round(cx / CELL) * CELL;
        const nz = Math.round(cz / CELL) * CELL;
        mat.uniforms.uShift.value.set((nx - center.x) / RIPPLE_SIZE, (nz - center.y) / RIPPLE_SIZE);
        center.set(nx, nz);
        const n = Math.min(MAX, queue.length);
        for (let i = 0; i < n; i++) {
          const [x, z, r, s] = queue.shift();
          pushes[i].set((x - nx) / RIPPLE_SIZE + 0.5, (z - nz) / RIPPLE_SIZE + 0.5, Math.max(r, CELL * 1.6), s);
        }
        mat.uniforms.uN.value = n;
        mat.uniforms.uPrev.value = a.texture;
        renderer.setRenderTarget(b);
        quad.render(renderer);
        [a, b] = [b, a];
      }
      uniforms.uRip.value = a.texture;
      renderer.setRenderTarget(keep);
    },
  };
}
