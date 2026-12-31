// Water thrown into the air: a crown of drops flung outward when something
// goes in, then the thin column that shoots up as the hole closes behind it.
// Each drop flies on its own arc and is stretched by the shutter, as on film.
import * as THREE from 'three';

const N = 5200;

export function createSplash() {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  const s = new Float32Array(N * 4).fill(-1e4); // where and when it left the water
  const v = new Float32Array(N * 4); // how fast, and its radius
  const aS = new THREE.InstancedBufferAttribute(s, 4).setUsage(THREE.DynamicDrawUsage);
  const aV = new THREE.InstancedBufferAttribute(v, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aS', aS);
  geo.setAttribute('aV', aV);
  geo.instanceCount = N;
  const uniforms = { uTime: { value: 0 }, uLit: { value: new THREE.Color(1, 1, 1) }, uDark: { value: new THREE.Color() } };
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aS, aV;
        uniform float uTime;
        varying vec2 vP;
        varying float vA, vMist, vSoft;
        void main() {
          float t = uTime - aS.w;
          float r = abs(aV.w);
          vMist = step(aV.w, 0.0);
          if (t < 0.0 || t > 2.2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float drag = mix(0.5, 3.2, vMist);
          float g = mix(9.8, 2.2, vMist);
          float k = (1.0 - exp(-drag * t)) / drag;
          vec3 c = aS.xyz + aV.xyz * k + vec3(0.0, -g * (t - k) / drag, 0.0);
          vec3 vel = aV.xyz * exp(-drag * t) + vec3(0.0, -g * k, 0.0);
          if (c.y < -0.15) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec4 mv = viewMatrix * vec4(c, 1.0);
          vec3 vv = mat3(viewMatrix) * vel;
          float d = max(-mv.z, 0.05);
          float size = max(r * mix(1.0, 1.0 + t * 5.0, vMist), d * 0.0008);
          // the lens is focused on the hole: a drop close to it opens into a soft disc
          float coc = (1.0 - vMist) * 0.006 * clamp(1.0 - d / 2.2, 0.0, 1.0);
          vSoft = coc / (coc + size);
          size += coc;
          vec2 dir = length(vv.xy) > 0.01 ? normalize(vv.xy) : vec2(0.0, 1.0);
          float len = size + (1.0 - vMist) * length(vv.xy) * 0.0032; // shot slowed down, so a fast shutter
          mv.xy += dir * position.y * 2.0 * len + vec2(dir.y, -dir.x) * position.x * 2.0 * size;
          vP = position.xy * 2.0;
          vA = mix(clamp(size / len * 2.2, 0.45, 1.0), 0.05, vMist) * mix(smoothstep(-0.02, 0.16, c.y - aS.y), 1.0, vMist * 0.5) * (1.0 - smoothstep(1.2, 2.2, t)) * smoothstep(0.12, 0.4, d) * mix(1.0, 0.26, vSoft);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uLit, uDark;
        varying vec2 vP;
        varying float vA, vMist, vSoft;
        void main() {
          float d = length(vP);
          float a = mix(smoothstep(1.0, mix(0.7, 0.35, vSoft), d), exp(-d * d * 3.5) * smoothstep(1.0, 0.7, d), vMist) * vA;
          if (a < 0.003) discard;
          // a drop shows the sky upside down: bright low, dark high, with a glint
          vec3 c = mix(uLit, uDark, smoothstep(-0.7, 0.45, vP.y) * (1.0 - vMist) * 0.85 * (1.0 - 0.75 * vSoft));
          c *= mix(vec3(1.0), vec3(0.86, 1.0, 1.1), (1.0 - vMist) * vSoft); // clear water, not a solid
          c += uLit * 1.8 * smoothstep(0.35, 0.0, length(vP - vec2(-0.3, 0.3))) * (1.0 - vMist);
          gl_FragColor = vec4(c, a);
        }
      `,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  let next = 0;
  let until = -1;
  const rnd = (a, b) => a + (b - a) * Math.random();
  function put(x, y, z, t, vx, vy, vz, r) {
    const i = next * 4;
    next = (next + 1) % N;
    s.set([x, y, z, t], i);
    v.set([vx, vy, vz, r], i);
  }
  return {
    mesh,
    uniforms,
    get active() {
      return uniforms.uTime.value < until;
    },
    // What the footage cannot give: the few drops that come all the way to the
    // lens, and the mist left hanging behind. Each arc is worked out so that it
    // truly leaves the hole and meets us on our way down.
    around(c, t, lensAt, count) {
      const drag = 0.5; // as in the shader
      for (let i = 0; i < count; i++) {
        const meet = rnd(0.3, 0.6);
        const born = rnd(0, 0.05);
        const fly = meet - born;
        const p = lensAt(meet);
        const away = rnd(0.35, 2.6);
        const k = (1 - Math.exp(-drag * fly)) / drag;
        const wide = away * 0.8;
        put(c.x, c.y, c.z, t + born,
          (p.x + rnd(-wide, wide) - c.x) / k,
          (p.y + rnd(-wide, wide) * 0.6 - c.y + (9.8 * (fly - k)) / drag) / k,
          (p.z - away - c.z) / k,
          0.001 + 0.0034 * Math.random() ** 3);
      }
      for (let i = 0; i < count * 0.25; i++) {
        const a = Math.random() * 6.283;
        const o = rnd(2, 6.5);
        put(c.x, c.y + 0.1, c.z - 0.2, t + rnd(0.02, 0.2), Math.cos(a) * o, rnd(1.5, 6.5), -Math.abs(Math.sin(a)) * o - 0.5, -rnd(0.08, 0.2));
      }
      mesh.renderOrder = 8; // in front of the footage
      aS.needsUpdate = aV.needsUpdate = true;
      until = t + 2.8;
    },
    // power 1 = a small heavy thing dropped from a height
    emit(c, t, power = 1, count = 1, fine = false) {
      // The crown tears into fingers. Each finger is one thread of water that
      // breaks into beads: small quick ones at the tip, fat slow ones near the root.
      const fingers = Math.round(13 * count);
      const lean = rnd(0, 6.28); // it never goes in square, so one side is thrown further
      for (let k = 0; k < (fine ? 0 : fingers); k++) {
        const a = Math.random() * Math.PI * 2;
        const strong = (0.45 + 0.55 * Math.random() ** 1.6) * (1 + 0.35 * Math.cos(a - lean));
        const out = rnd(0.5, 1.5) * power * strong;
        const up = rnd(2.8, 5.4) * power * strong;
        const beads = Math.round(rnd(24, 74));
        const born = t + rnd(0, 0.07);
        for (let i = 0; i < beads; i++) {
          const h = Math.random() ** 0.8;
          const v = 0.3 + 0.7 * h;
          const loose = 0.1 + 0.3 * h;
          const aa = a + rnd(-0.16, 0.16) * (0.4 + h);
          put(c.x + Math.cos(aa) * 0.13 * power, c.y - 0.03, c.z + Math.sin(aa) * 0.13 * power, born + rnd(0, 0.03),
            Math.cos(aa) * out * v + rnd(-loose, loose), up * v + rnd(-loose, loose), Math.sin(aa) * out * v + rnd(-loose, loose),
            (0.0032 + 0.022 * Math.random() ** 4) * (1.3 - 0.7 * h));
        }
      }
      for (let i = 0; i < 420 * count; i++) { // fine spray, everywhere and nowhere in particular
        const a = Math.random() * 6.283;
        const o = rnd(0.2, 2.2) * power;
        put(c.x + Math.cos(a) * 0.1, c.y, c.z + Math.sin(a) * 0.1, t + rnd(0, 0.12), Math.cos(a) * o, rnd(0.6, 4.6) * power * Math.random() ** 0.5, Math.sin(a) * o, rnd(0.0014, 0.0042));
      }
      for (let i = 0; i < (fine ? 0 : 90 * count); i++) // the jet, as the hole closes
        put(c.x + rnd(-0.03, 0.03), c.y, c.z + rnd(-0.03, 0.03), t + rnd(0.12, 0.3), rnd(-0.2, 0.2), rnd(1.6, 4.6) * power, rnd(-0.2, 0.2), 0.002 + 0.016 * Math.random() ** 3);
      for (let i = 0; i < 46 * count; i++) // the mist that hangs
        put(c.x + rnd(-0.15, 0.15), c.y + rnd(0, 0.1), c.z + rnd(-0.15, 0.15), t + rnd(0, 0.15), rnd(-1.8, 1.8) * power, rnd(1.2, 5) * power, rnd(-1.8, 1.8) * power, -rnd(0.05, 0.16) * power);
      aS.needsUpdate = aV.needsUpdate = true;
      until = t + 2.8;
    },
  };
}
