// Life in the water. Deliberately sparse: each depth gets one or two things,
// and you sink past them rather than through a crowd.
//
//   sunlight zone   a small school of silver fish, bubble threads
//   twilight zone   three moon jellies
//   midnight zone   a siphonophore (a chain of living lights) and an anglerfish's lure
//   seabed          lit sediment with nodules, a crawl trail
//
// Everything is shaded by the same water as the backdrop, so it fades into
// the blue with distance instead of looking pasted on.
import * as THREE from 'three';
import { UNDERWATER_GLSL } from './water.js';
import { PROP_SHADOW_GLSL } from './prop.js';

// How much of everything. Turn a number down to 0 to remove that creature.
export const LIFE = {
  fish: 20,
  fishShyness: 0.2, // how close (in screen widths) the cursor can get before the school scatters
  kelp: 0, // open ocean has no kelp; the camera (prop.js) gives the scale instead
  bubbles: 40,
  jellies: 2,
  chainLights: 26,
  nodules: 110,
  seabedY: -182.4, // the camera's last stop is 2.4 m above this
};

const SUBMERGE = /* glsl */ `
  ${UNDERWATER_GLSL}
  uniform float uClarity;
  // soft light from above, a little from the sides, almost none from below
  vec3 ambient(vec3 n) {
    return uUwSide * 1.4 + uUwUp * 1.8 * max(n.y, 0.0) + uUwDown * max(-n.y, 0.0);
  }
  float visibility(vec3 world) {
    return exp(-length(world - cameraPosition) / uClarity);
  }
  vec3 submerge(vec3 col, vec3 world) {
    vec3 I = world - cameraPosition;
    float d = length(I);
    return mix(uwBackdrop(I / d), col, exp(-d / uClarity));
  }
`;

// The lamp we carry at the bottom: a soft cone of light ahead of the camera.
const LAMP = /* glsl */ `
  uniform vec3 uLampDir;
  uniform vec3 uLamp;
  vec3 lamp(vec3 world) {
    vec3 to = world - cameraPosition;
    float d = length(to);
    float cone = 0.1 * smoothstep(0.45, 0.95, dot(to / d, uLampDir)) + 0.95 * pow(smoothstep(0.76, 0.998, dot(to / d, uLampDir)), 1.5); // a pool of light, and a little spill
    return uLamp * cone / (1.0 + 0.07 * d * d);
  }
`;

const NOISE = /* glsl */ `
  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`;

let seed = 5;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (a, b) => a + (b - a) * rand();

// ---------- fish ----------

// A herring-like body, one unit long, nose at +x. Built as rings along the
// length with a deeper belly than back, then forked tail, dorsal and anal fins.
function fishGeometry() {
  const rings = 28;
  const segs = 16;
  const H = 0.1; // half height at the deepest point (body depth = 20% of length)
  const W = 0.052; // half width
  const g0 = (s) => Math.pow(s, 0.42) * Math.pow(1 - 0.9 * s, 0.9);
  let peak = 0;
  for (let i = 0; i <= 100; i++) peak = Math.max(peak, g0(i / 100));
  const prof = (s) => g0(s) / peak;

  const pos = [];
  const idx = [];
  for (let i = 0; i < rings; i++) {
    const s = i / (rings - 1); // 0 at the nose, 1 at the base of the tail
    const f = prof(s);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const sy = Math.sin(a);
      pos.push(0.5 - s, H * f * sy * (sy < 0 ? 1.1 : 1), W * f * Math.cos(a));
    }
  }
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * segs + j;
      const b = i * segs + ((j + 1) % segs);
      idx.push(a, a + segs, b, b, a + segs, b + segs);
    }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setIndex(idx);
  body.computeVertexNormals();
  const flat = body.toNonIndexed();

  // Fins: flat, see-through, flagged so the shader treats them differently.
  const fins = [
    // forked tail
    [-0.48, 0.032], [-0.75, 0.17], [-0.63, 0.0],
    [-0.48, -0.032], [-0.63, 0.0], [-0.75, -0.17],
    [-0.48, 0.032], [-0.63, 0.0], [-0.48, -0.032],
    // dorsal
    [0.04, 0.088], [-0.15, 0.074], [-0.11, 0.17],
    // anal
    [-0.22, -0.074], [-0.36, -0.05], [-0.33, -0.11],
  ];
  const p = [...flat.attributes.position.array];
  const nrm = [...flat.attributes.normal.array];
  const finFlag = new Array(flat.attributes.position.count).fill(0);
  for (const [x, y] of fins) {
    p.push(x, y, 0);
    nrm.push(0, 0, 1);
    finFlag.push(1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aFin', new THREE.Float32BufferAttribute(finFlag, 1));
  return g;
}

function createFish(shared) {
  const n = LIFE.fish;
  const g = fishGeometry();
  const beat = new Float32Array(n);
  const beatAttr = new THREE.InstancedBufferAttribute(beat, 1);
  beatAttr.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aBeat', beatAttr);

  const fish = [];
  for (let i = 0; i < n; i++) {
    fish.push({
      lag: between(-1.5, 1.5), // where along the school's route this fish sits
      off: new THREE.Vector3(between(-0.4, 0.4), between(-0.3, 0.3), between(-0.4, 0.4)),
      wander: [rand() * 6.28, rand() * 6.28, rand() * 6.28],
      size: between(0.22, 0.32),
      freq: between(-1.5, 1.5),
      beat: rand() * 6.28,
      flee: new THREE.Vector3(),
      fleeV: new THREE.Vector3(),
    });
  }

  const m = new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: /* glsl */ `
      attribute float aBeat;
      attribute float aFin;
      varying vec3 vWorld;
      varying vec3 vN;
      varying vec3 vLocal;
      varying vec3 vLocalN;
      varying float vFin;
      void main() {
        vec3 p = position;
        // a wave travels from head to tail; the front stays steady, the tail sweeps
        float back = clamp((0.28 - p.x) / 1.0, 0.0, 1.0);
        p.z += sin(aBeat - (0.5 - p.x) * 5.5) * 0.15 * back * back;
        vLocal = position;
        vLocalN = normal;
        vFin = aFin;
        vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vWorld = w.xyz;
        vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      ${SUBMERGE}
      varying vec3 vWorld;
      varying vec3 vN;
      varying vec3 vLocal;
      varying vec3 vLocalN;
      varying float vFin;
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 env = uwBackdrop(reflect(-V, n)); // what the scales mirror
        vec3 col;
        if (vFin > 0.5) {
          // fins: thin and see-through
          col = mix(uwBackdrop(-V), ambient(n) * 0.7 + env * 0.25, 0.45);
        } else {
          float up = vLocalN.y;
          float dorsal = smoothstep(0.2, 0.65, up);
          float belly = smoothstep(-0.25, -0.75, up);
          // silver flanks are mirrors, with a faint shift of colour as they turn
          float facing = abs(dot(n, V));
          vec3 irid = mix(vec3(0.72, 0.95, 1.08), vec3(1.06, 0.92, 1.0), facing);
          vec3 silver = env * irid + ambient(n) * 0.12;
          vec3 back = vec3(0.03, 0.09, 0.12) * ambient(n) * 1.3 + env * 0.07;
          col = mix(silver, back, dorsal);
          col = mix(col, ambient(n) + env * 0.55, belly);

          float side = step(0.3, abs(vLocalN.z));
          // a row of faint spots behind the gill
          vec2 sp = vec2((fract((vLocal.x + 0.5) * 13.0) - 0.5) / 13.0, vLocal.y - 0.04);
          float spots = smoothstep(0.014, 0.006, length(sp)) * step(-0.12, vLocal.x) * step(vLocal.x, 0.26);
          col *= 1.0 - 0.5 * spots * side;
          // gill cover
          float gill = smoothstep(0.007, 0.0, abs(length(vec2(vLocal.x - 0.43, vLocal.y * 1.25)) - 0.12));
          col *= 1.0 - 0.35 * gill * step(vLocal.x, 0.43) * side;
          // eye: dark pupil, silver iris, a pinprick of light
          float e = length(vec2(vLocal.x - 0.375, vLocal.y - 0.012));
          col = mix(col, env * 0.8 + 0.01, smoothstep(0.03, 0.026, e) * side);
          col = mix(col, vec3(0.004), smoothstep(0.02, 0.016, e) * side);
          col += env * 1.6 * smoothstep(0.007, 0.002, length(vec2(vLocal.x - 0.381, vLocal.y - 0.019))) * side;
        }
        gl_FragColor = vec4(submerge(col, vWorld), 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(g, m, n);
  mesh.frustumCulled = false;

  // The school circles slowly in the open water above the photographs,
  // between the camera and the bright surface.
  const W = 0.2;
  // (it dips when it swings close, so it stays in the band above the frames)
  const path = (t, fit, v) =>
    v.set(
      fit * (2.4 + 3.2 * Math.sin(W * t)),
      -1.8 - 0.9 * Math.cos(W * t) + 0.2 * Math.sin(W * 1.7 * t + 1),
      -8.5 + 1.6 * Math.cos(W * t), // far enough off to read as a school, not as models
    );
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const ndc = new THREE.Vector3();
  const push = new THREE.Vector3();
  const right = new THREE.Vector3();
  const upv = new THREE.Vector3();
  const x = new THREE.Vector3();
  const y = new THREE.Vector3();
  const z = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const mat = new THREE.Matrix4();
  const scl = new THREE.Vector3();
  return {
    mesh,
    range: [-70, 0],
    update({ time, dt, camZ, camera, fit, pointer }) {
      const e = camera.matrixWorld.elements;
      right.set(e[0], e[1], e[2]);
      upv.set(e[4], e[5], e[6]);
      const R = LIFE.fishShyness;
      fish.forEach((f, i) => {
        const t = time + f.lag;
        path(t, fit, a);
        path(t + 0.05, fit, b);
        vel.subVectors(b, a).divideScalar(0.05);
        const w = f.wander;
        pos.set(
          a.x + f.off.x + Math.sin(time * 0.5 + w[0]) * 0.2,
          a.y + f.off.y + Math.sin(time * 0.37 + w[1]) * 0.14,
          a.z + f.off.z + Math.cos(time * 0.43 + w[2]) * 0.2 + camZ,
        ).add(f.flee);

        // The cursor is a predator: fish near it bolt away, then drift back.
        if (pointer.active && R > 0) {
          ndc.copy(pos).project(camera);
          const dx = (ndc.x - pointer.x) * camera.aspect;
          const dy = ndc.y - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < R && ndc.z < 1) {
            const k = 1 - d / R;
            push.copy(right).multiplyScalar(dx).addScaledVector(upv, dy).normalize();
            f.fleeV.addScaledVector(push, k * k * dt * 30);
          }
        }
        f.fleeV.multiplyScalar(Math.exp(-dt * 2.2));
        if (f.fleeV.length() > 3) f.fleeV.setLength(3);
        f.flee.addScaledVector(f.fleeV, dt).multiplyScalar(Math.exp(-dt * 0.3));
        if (pos.y > -0.4) f.flee.y -= pos.y + 0.4; // never break the surface

        // tail beats faster while escaping
        f.beat += dt * (9 + f.freq + f.fleeV.length() * 7);
        beat[i] = f.beat;

        x.copy(vel).add(f.fleeV).normalize();
        z.crossVectors(x, up).normalize();
        y.crossVectors(z, x);
        mat.makeBasis(x, y, z);
        mat.scale(scl.setScalar(f.size));
        mat.setPosition(pos);
        mesh.setMatrixAt(i, mat);
      });
      mesh.instanceMatrix.needsUpdate = true;
      beatAttr.needsUpdate = true;
    },
  };
}

// ---------- kelp ----------

function createKelp(shared) {
  const spots = [
    [-8.5, -9],
    [-10.2, -12.5],
    [-7.2, -15.5],
    [9.8, -11],
    [11.8, -15],
  ].slice(0, LIFE.kelp);
  const g = new THREE.PlaneGeometry(1.5, 34, 4, 96);
  g.translate(0, 17, 0); // base at the origin
  const group = new THREE.Group();
  spots.forEach(([x, z], i) => {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, uPhase: { value: i * 1.9 } },
      vertexShader: /* glsl */ `
        uniform float uTime, uPhase;
        varying vec3 vWorld;
        varying vec2 vUv;
        void main() {
          vec3 p = position;
          float h = p.y / 34.0; // the top moves most, the holdfast not at all
          p.x += (sin(uTime * 0.45 + p.y * 0.25 + uPhase) * 0.5 + sin(uTime * 0.21 + p.y * 0.11 + uPhase * 2.0) * 0.9) * h;
          p.z += cos(uTime * 0.33 + p.y * 0.19 + uPhase) * 0.4 * h;
          vec4 w = modelMatrix * vec4(p, 1.0);
          vWorld = w.xyz;
          vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        ${SUBMERGE}
        uniform float uPhase;
        varying vec3 vWorld;
        varying vec2 vUv;
        void main() {
          // one flat ribbon, cut into a stem with blades alternating left and right
          float u = vUv.x - 0.5;
          float n = vUv.y * 58.0 + uPhase;
          float id = floor(n);
          float f = fract(n) - 0.5;
          float side = mod(id, 2.0) * 2.0 - 1.0;
          float len = 0.3 + 0.12 * fract(sin(id * 12.9898) * 43758.5453);
          float along = u * side / len; // 0 at the stem, 1 at the blade tip
          float blade = step(0.0, along) * step(along, 1.0) * step(abs(f + along * 0.25), 0.36 * sqrt(max(along * (1.0 - along), 0.0)) + 0.02);
          float stem = step(abs(u), 0.012);
          // a small gas bladder at the base of each blade keeps the kelp afloat
          float bulb = smoothstep(0.034, 0.026, length(vec2((u - side * 0.03) * 1.5, f * 0.586)));
          if (max(max(blade, stem), bulb) < 0.5) discard;
          vec3 albedo = mix(vec3(0.2, 0.24, 0.05), vec3(0.34, 0.33, 0.1), bulb);
          vec3 col = albedo * (ambient(vec3(0.0, 0.3, 1.0)) + uUwUp * 1.2); // thin blades let some light through
          gl_FragColor = vec4(submerge(col, vWorld), 1.0);
        }
      `,
      side: THREE.DoubleSide,
    });
    const strand = new THREE.Mesh(g, m);
    strand.position.set(x, -35.5 + (i % 2) * 1.5, z);
    strand.frustumCulled = false;
    group.add(strand);
  });
  return {
    mesh: group,
    range: [-75, 0],
    update({ camZ, fit }) {
      group.position.z = camZ;
      group.children.forEach((s, i) => (s.position.x = spots[i][0] * Math.max(fit, 0.5)));
    },
  };
}

// ---------- bubble threads ----------

function createBubbles(shared) {
  const n = LIFE.bubbles;
  const pos = new Float32Array(n * 3);
  const sd = new Float32Array(n);
  const columns = [
    [-6.5, -8],
    [5.5, -10],
    [-1.5, -14],
  ];
  for (let i = 0; i < n; i++) {
    const c = columns[i % columns.length];
    pos.set([c[0] + between(-0.25, 0.25), 0, c[1] + between(-0.25, 0.25)], i * 3);
    sd[i] = rand();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uPx, uClarity;
      varying float vA;
      void main() {
        vec3 p = position;
        float rise = mod(aSeed * 44.0 + uTime * (0.5 + aSeed * 0.5), 44.0);
        p.y = -44.0 + rise;
        p.x += sin(uTime * 2.0 + aSeed * 50.0 + rise) * 0.07;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vec4 mv = viewMatrix * w;
        gl_Position = projectionMatrix * mv;
        float size = 0.012 + 0.03 * aSeed * aSeed + rise * 0.0006; // bubbles swell as they rise
        gl_PointSize = clamp(size * uPx / max(-mv.z, 0.1), 1.5, 30.0);
        vA = exp(length(mv.xyz) / -uClarity) * smoothstep(0.0, 1.5, 44.0 - rise);
      }
    `,
    fragmentShader: /* glsl */ `
      ${UNDERWATER_GLSL}
      varying float vA;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q);
        float ring = smoothstep(0.5, 0.42, d) * smoothstep(0.26, 0.44, d);
        float glint = smoothstep(0.16, 0.0, length(q - vec2(-0.14, -0.16)));
        gl_FragColor = vec4((uUwUp * 2.2 + 0.02) * (ring * 0.8 + glint) * vA, 1.0);
      }
    `,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  return {
    mesh: points,
    range: [-80, 0],
    update({ camZ, fit }) {
      points.position.z = camZ;
      points.scale.x = fit;
    },
  };
}

// ---------- moon jellies ----------

function createJellies(shared) {
  const bellGeo = new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const steps = 18;
  const tp = [];
  const ta = [];
  const strand = (x, z, len, id) => {
    for (let k = 0; k < steps; k++) {
      for (const t of [k / steps, (k + 1) / steps]) {
        tp.push(x, 0, z);
        ta.push(t, len, id);
      }
    }
  };
  // fine tentacles around the rim
  const rim = 22;
  for (let s = 0; s < rim; s++) {
    const ang = (s / rim) * Math.PI * 2;
    strand(Math.cos(ang), Math.sin(ang), between(1.6, 3.2), s);
  }
  // four frilled oral arms from the centre, each drawn as a few close lines so it reads thicker
  for (let a = 0; a < 4; a++) {
    const ang = (a / 4) * Math.PI * 2 + 0.4;
    const len = between(1.3, 1.8);
    for (let k = 0; k < 3; k++) strand(Math.cos(ang) * (0.12 + k * 0.025), Math.sin(ang) * (0.12 + k * 0.025), len, 40 + a);
  }
  const tentGeo = new THREE.BufferGeometry();
  tentGeo.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
  tentGeo.setAttribute('aStrand', new THREE.Float32BufferAttribute(ta, 3));

  const PULSE = /* glsl */ `
    uniform float uTime, uPhase;
    // a slow squeeze and a slower release, like the real stroke
    float pulse() { return pow(0.5 + 0.5 * sin(uTime * 1.25 + uPhase), 2.2); }
  `;
  const homes = [
    { at: [5.2, -27.2, -10], r: 0.34, tint: [1.0, 0.82, 0.95] },
    { at: [-6.8, -22.5, -13], r: 0.52, tint: [0.82, 0.9, 1.0] },
    { at: [1.8, -36, -10.5], r: 0.26, tint: [0.92, 0.86, 1.0] },
  ].slice(0, LIFE.jellies);

  const group = new THREE.Group();
  const jellies = homes.map((h, i) => {
    const uniforms = { ...shared, uPhase: { value: i * 2.3 }, uTintColor: { value: new THREE.Color(...h.tint) } };
    const bell = new THREE.Mesh(
      bellGeo,
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: /* glsl */ `
          ${PULSE}
          varying vec3 vWorld;
          varying vec3 vN;
          varying vec3 vLocal;
          void main() {
            vec3 p = position;
            float rim = smoothstep(0.9, -0.15, p.y);
            float k = pulse();
            p.xz *= 1.0 - 0.3 * k * rim;
            p.y = p.y * (0.72 + 0.14 * k);
            vLocal = position;
            vec4 w = modelMatrix * vec4(p, 1.0);
            vWorld = w.xyz;
            vN = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * w;
          }
        `,
        fragmentShader: /* glsl */ `
          ${SUBMERGE}
          uniform vec3 uTintColor;
          varying vec3 vWorld;
          varying vec3 vN;
          varying vec3 vLocal;
          void main() {
            vec3 V = normalize(cameraPosition - vWorld);
            float edge = pow(1.0 - abs(dot(normalize(vN), V)), 2.0); // see-through body, bright outline
            float ang = atan(vLocal.z, vLocal.x);
            float ribs = 0.8 + 0.2 * sin(ang * 16.0);
            vec3 light = uUwUp * 5.0 + vec3(0.01, 0.02, 0.03);
            vec3 col = uTintColor * light * (0.2 + 0.42 * edge) * mix(1.0, ribs, 0.35);

            // four horseshoe-shaped gonads seen through the dome: the moon jelly's signature
            vec2 q = vLocal.xz;
            float g = 0.0;
            for (int k = 0; k < 4; k++) {
              float a = 0.785398 + float(k) * 1.570796;
              vec2 c = 0.33 * vec2(cos(a), sin(a));
              vec2 dq = q - c;
              float ring = smoothstep(0.045, 0.0, abs(length(dq) - 0.12));
              float gap = smoothstep(0.75, 0.35, dot(normalize(dq + 1e-4), -normalize(c))); // open toward the centre
              g += ring * gap;
            }
            g *= smoothstep(0.6, 0.8, vLocal.y);
            col += vec3(1.0, 0.55, 0.85) * light * g * 0.45;

            // a fringe of tiny bright points along the rim
            float rimBand = smoothstep(-0.05, -0.17, vLocal.y);
            col += light * rimBand * (0.12 + 0.1 * smoothstep(0.2, 1.0, sin(ang * 56.0)));

            gl_FragColor = vec4(col * visibility(vWorld), 1.0);
          }
        `,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    const tentacles = new THREE.LineSegments(
      tentGeo,
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: /* glsl */ `
          ${PULSE}
          attribute vec3 aStrand; // x: 0 at the bell, 1 at the tip; y: length; z: which strand
          varying float vFade;
          varying vec3 vWorld;
          void main() {
            float t = aStrand.x;
            float k = pulse();
            float arm = step(length(position.xz), 0.5); // oral arms hang from the centre
            vec3 p = position * (0.86 * (1.0 - 0.3 * k * (1.0 - arm)));
            p.y = -0.12 - t * aStrand.y;
            // the stroke travels down each strand as a slow wave
            p.x += (sin(uTime * 0.9 + uPhase - t * 4.0 + aStrand.z * 0.35) * 0.3 + 0.5 * t) * t;
            p.z += cos(uTime * 0.7 + uPhase - t * 3.2 + aStrand.z * 0.5) * 0.34 * t;
            p.xz *= 1.0 - 0.45 * t * (1.0 - arm);
            // the arms are frilled: a quicker, smaller ripple along their length
            p.x += arm * 0.05 * sin(t * 28.0 - uTime * 2.0 + aStrand.z);
            vFade = (1.0 - t) * (0.55 + 1.3 * arm);
            vec4 w = modelMatrix * vec4(p, 1.0);
            vWorld = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }
        `,
        fragmentShader: /* glsl */ `
          ${SUBMERGE}
          uniform vec3 uTintColor;
          varying float vFade;
          varying vec3 vWorld;
          void main() {
            gl_FragColor = vec4(uTintColor * (uUwUp * 2.2 + 0.006) * vFade * visibility(vWorld), 1.0);
          }
        `,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    const jelly = new THREE.Group();
    jelly.add(bell, tentacles);
    jelly.scale.setScalar(h.r);
    jelly.rotation.z = between(-0.25, 0.25);
    bell.frustumCulled = tentacles.frustumCulled = false;
    group.add(jelly);
    return { jelly, h, i };
  });
  return {
    mesh: group,
    range: [-90, -10],
    update({ time, camZ, fit }) {
      for (const { jelly, h, i } of jellies) {
        // each stroke lifts the jelly a little; between strokes it sinks back
        const k = Math.pow(0.5 + 0.5 * Math.sin(time * 1.25 + i * 2.3), 2.2);
        jelly.position.set(
          (h.at[0] + Math.sin(time * 0.07 + i * 2) * 0.6) * fit,
          h.at[1] + Math.sin(time * 0.11 + i) * 0.5 + k * 0.06 * h.r * 4,
          h.at[2] + camZ,
        );
      }
    },
  };
}

// ---------- midnight zone ----------

function createDeepLights(shared) {
  const pos = [];
  const info = []; // x: index along the chain, y: size in metres, z: 0 chain / 1 lure
  const n = LIFE.chainLights;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    // a siphonophore: one long colony, hanging in a loose curve
    pos.push(2 + t * 5.5, -87.2 - Math.sin(t * 2.6) * 1.2 - t * 1.0, -11 + Math.sin(t * 4.0) * 0.9);
    info.push(i, 0.05 + 0.03 * Math.sin(i * 1.7), 0);
  }
  const chainPos = pos.slice();
  const chainInfo = info.slice();
  pos.push(6.2, -84.6, -14); // an anglerfish's lure, far off; the fish itself stays in the dark
  info.push(0, 0.3, 1);

  const BOB = /* glsl */ `
    attribute vec3 aInfo;
    uniform float uTime;
    vec3 bob(vec3 p) {
      p.y += sin(uTime * 0.3 + aInfo.x * 0.3) * 0.15;
      float lure = aInfo.z;
      // anglerfish twitch their lures: a slow sway with small sudden flicks
      p.x += lure * (sin(uTime * 0.23) * 0.7 + sin(uTime * 3.1) * sin(uTime * 0.7) * 0.06);
      p.y += lure * (sin(uTime * 0.5) * 0.25 + pow(max(sin(uTime * 0.9), 0.0), 8.0) * 0.12);
      return p;
    }
    float wave() { return 0.3 + 0.9 * pow(0.5 + 0.5 * sin(uTime * 1.1 - aInfo.x * 0.42), 4.0); } // a glow that runs along the chain
  `;

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3));
  const m = new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: /* glsl */ `
      ${BOB}
      uniform float uPx, uClarity;
      varying vec3 vColor;
      varying float vLure;
      void main() {
        vec3 p = bob(position);
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aInfo.y * uPx / max(-mv.z, 0.1), 2.0, 80.0);
        float lure = aInfo.z;
        // the lure breathes on and off, with a faint shimmer
        float glow = (0.45 + 0.55 * smoothstep(-0.4, 0.7, sin(uTime * 0.8))) * (0.88 + 0.12 * sin(uTime * 13.0));
        vColor = mix(vec3(0.1, 0.55, 1.0) * wave(), vec3(0.4, 1.0, 0.85) * glow * 1.6, lure) * exp(length(mv.xyz) / -uClarity * 0.6);
        vLure = lure;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vLure;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float core = smoothstep(mix(0.14, 0.07, vLure), 0.0, d);
        float halo = pow(smoothstep(0.5, 0.0, d), mix(2.5, 3.2, vLure));
        gl_FragColor = vec4(vColor * (core * 2.0 + halo * mix(0.6, 0.9, vLure)), 1.0);
      }
    `,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;

  // The colony's stem: a faint thread joining the lights.
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(chainPos, 3));
  sg.setAttribute('aInfo', new THREE.Float32BufferAttribute(chainInfo, 3));
  const stem = new THREE.Line(
    sg,
    new THREE.ShaderMaterial({
      uniforms: shared,
      vertexShader: /* glsl */ `
        ${BOB}
        uniform float uClarity;
        varying float vA;
        void main() {
          vec4 mv = viewMatrix * modelMatrix * vec4(bob(position), 1.0);
          gl_Position = projectionMatrix * mv;
          vA = (0.35 + 0.4 * wave()) * exp(length(mv.xyz) / -uClarity * 0.6);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() { gl_FragColor = vec4(vec3(0.02, 0.1, 0.22) * vA, 1.0); }
      `,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  stem.frustumCulled = false;

  const group = new THREE.Group();
  group.add(stem, points);
  return {
    mesh: group,
    range: [-150, -50],
    update({ camZ, fit }) {
      group.position.z = camZ;
      group.scale.x = fit;
    },
  };
}

// ---------- seabed ----------

function createSeabed(shared) {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: shared,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        ${SUBMERGE}
        ${LAMP}
        ${NOISE}
        ${PROP_SHADOW_GLSL}
        uniform vec3 uKeyDir, uProp;
        varying vec3 vWorld;

        // Height of the sediment, in metres.
        float height(vec2 p) {
          float n = vnoise(p * 0.45) * 0.6 + vnoise(p * 1.9) * 0.3;
          float ripple = sin(p.x * 3.2 + sin(p.y * 0.55) * 1.7 + n * 4.0);
          float h = n * 0.08 + ripple * 0.012 * (0.4 + 0.6 * vnoise(p * 0.3));

          // a trail left by something that crawled past: a shallow groove with raised edges
          float tx = 0.7 + 1.1 * sin(p.y * 0.31) + 0.35 * sin(p.y * 0.97 + 1.3);
          float d = abs(p.x - tx);
          h += -0.006 * exp(-pow(d / 0.04, 2.0)) + 0.0025 * exp(-pow((d - 0.065) / 0.025, 2.0));

          return h;
        }

        void main() {
          vec2 xz = vWorld.xz;
          float e = 0.008;
          float hx = height(xz + vec2(e, 0.0)) - height(xz - vec2(e, 0.0));
          float hz = height(xz + vec2(0.0, e)) - height(xz - vec2(0.0, e));
          vec3 n = normalize(vec3(-hx, 2.0 * e, -hz));

          // pale grey-beige ooze, mottled
          float mott = vnoise(xz * 0.8) * 0.6 + vnoise(xz * 4.0) * 0.4;
          vec3 sediment = vec3(0.6, 0.5, 0.38) * (0.72 + 0.32 * mott) * (0.92 + 0.16 * hash(floor(xz * 220.0)));
          vec3 albedo = sediment;

          float diffuse = max(dot(n, uKeyDir), 0.0) * 1.5; // the lamp is held high and to one side, so every ripple shows
          vec3 to = vWorld - uProp;
          diffuse *= mix(1.0, propShadow(vWorld, 0.002, 0.004 + 0.05 * length(to.xz)), 0.93);
          float touch = 1.0 - 0.75 * exp(-dot(to.xz, to.xz) * 190.0) * smoothstep(0.16, 0.05, abs(to.y)); // no light gets underneath it
          vec3 lit = lamp(vWorld);
          vec3 col = albedo * (lit * diffuse + ambient(n)) * touch;
          gl_FragColor = vec4(submerge(col, vWorld), 1.0);
        }
      `,
    }),
  );
  floor.position.y = LIFE.seabedY;
  floor.frustumCulled = false;

  // Manganese nodules: dark lumps, half buried, that grow a few millimetres in
  // a million years. Real geometry, so they sit on the mud and hide what is behind.
  const n = LIFE.nodules;
  const g = new THREE.IcosahedronGeometry(1, 4);
  const gp = g.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const [x, y, z] = [gp.getX(i), gp.getY(i), gp.getZ(i)];
    const k = 1 + 0.09 * Math.sin(x * 4.1 + y * 2.3) * Math.sin(z * 3.7 + 1.1) + 0.05 * Math.sin(y * 9 + x * 7) * Math.sin(z * 8);
    gp.setXYZ(i, x * k, y * k * 0.68, z * k);
  }
  g.computeVertexNormals();
  const lumps = [];
  for (let i = 0; i < n; i++) {
    // they lie in loose fields, not evenly
    const patch = Math.floor(rand() * 7);
    const px = Math.sin(patch * 2.4) * 5;
    const pz = (patch * 3.1) % 16;
    lumps.push({ x: px + (rand() + rand() + rand() - 1.5) * 3.4, z: (pz + (rand() + rand() - 1) * 3 + 16) % 16, s: 0.02 + 0.075 * rand() ** 2.2, r: rand() * 6.28 });
  }
  const stones = new THREE.InstancedMesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: shared,
      vertexShader: /* glsl */ `
        varying vec3 vWorld, vN;
        varying float vH;
        void main() {
          vH = position.y;
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        ${SUBMERGE}
        ${LAMP}
        ${NOISE}
        uniform vec3 uKeyDir;
        varying vec3 vWorld, vN;
        varying float vH;
        void main() {
          float g = vnoise(vWorld.xz * 90.0 + vWorld.y * 70.0);
          vec3 n = normalize(vN + (g - 0.5) * 0.5);
          vec3 V = normalize(cameraPosition - vWorld);
          vec3 L = uKeyDir;
          vec3 lit = lamp(vWorld);
          vec3 col = mix(vec3(0.1, 0.075, 0.055), vec3(0.2, 0.15, 0.11), g);
          col = mix(col, vec3(0.42, 0.38, 0.32), smoothstep(0.35, 0.68, vH) * 0.5); // a dusting of sediment on top
          col *= smoothstep(-0.05, 0.3, vH) * 0.75 + 0.25;
          col = col * (lit * max(dot(n, L), 0.0) + ambient(n)) + lit * 0.12 * pow(max(dot(reflect(-L, n), V), 0.0), 24.0);
          gl_FragColor = vec4(submerge(col, vWorld), 1.0);
        }
      `,
    }),
    n,
  );
  stones.frustumCulled = false;
  // Silt, kicked up by whatever lands: it billows outward and takes its time to clear.
  const puffs = 54;
  const pg = new THREE.InstancedBufferGeometry();
  const pq = new THREE.PlaneGeometry(1, 1);
  pg.index = pq.index;
  pg.setAttribute('position', pq.attributes.position);
  pg.setAttribute('aR', new THREE.InstancedBufferAttribute(Float32Array.from({ length: puffs * 4 }, () => rand()), 4));
  pg.instanceCount = puffs;
  const silt = new THREE.Mesh(
    pg,
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uAt: { value: new THREE.Vector4(0, 0, 0, -1e4) } },
      vertexShader: /* glsl */ `
        attribute vec4 aR;
        uniform vec4 uAt;
        uniform float uTime;
        varying vec2 vP;
        varying vec3 vWorld;
        varying float vA, vS;
        void main() {
          float t = uTime - uAt.w;
          vP = position.xy * 2.0;
          vS = aR.z * 40.0;
          if (t < 0.0 || t > 16.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float a = aR.x * 6.2831, k = 1.0 - exp(-t * 1.1);
          float out_ = 0.05 + (0.1 + 0.34 * aR.y) * k + t * 0.008;
          vec3 c = uAt.xyz + vec3(cos(a) * out_, 0.02 + 0.13 * aR.w * k * exp(-t * 0.05), sin(a) * out_ * 0.8);
          float size = (0.05 + 0.17 * k + t * 0.012) * (0.6 + 0.8 * aR.z);
          vWorld = c;
          vec4 mv = viewMatrix * vec4(c, 1.0);
          mv.xy += position.xy * size;
          vA = 0.2 * smoothstep(0.0, 0.25, t) * exp(-t * 0.26) * (1.0 - smoothstep(12.0, 16.0, t));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        ${SUBMERGE}
        ${LAMP}
        ${NOISE}
        varying vec2 vP;
        varying vec3 vWorld;
        varying float vA, vS;
        void main() {
          float d = length(vP);
          float n = vnoise(vP * 1.7 + vS) * 0.65 + vnoise(vP * 4.1 + vS) * 0.35;
          float a = smoothstep(1.0, 0.1, d + (n - 0.5) * 0.9) * vA;
          if (a < 0.002) discard;
          gl_FragColor = vec4(submerge(vec3(0.42, 0.35, 0.27) * (lamp(vWorld) * (0.35 + 0.5 * n + 0.2 * vP.y) + ambient(vec3(0.0, 1.0, 0.0))), vWorld), a);
        }
      `,
      transparent: true,
      depthWrite: false,
    }),
  );
  silt.frustumCulled = false;
  silt.renderOrder = 22;
  const group = new THREE.Group();
  group.add(floor, stones, silt);
  const o = new THREE.Object3D();
  return {
    mesh: group,
    range: [-1e4, -135],
    settle(x, z, time) {
      silt.material.uniforms.uAt.value.set(x, LIFE.seabedY, z, time);
    },
    update({ camZ }) {
      floor.position.z = camZ;
      lumps.forEach((w, i) => {
        // stones stay put in the mud; ones left behind reappear far ahead, in the dark
        const rel = ((((w.z - camZ) % 16) + 16) % 16) - 15;
        o.position.set(w.x, LIFE.seabedY + 0.03 + w.s * 0.15, camZ + rel);
        o.rotation.y = w.r;
        o.scale.setScalar(w.s);
        o.updateMatrix();
        stones.setMatrixAt(i, o.matrix);
      });
      stones.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------- everything together ----------

export function createLife(shared, light) {
  const group = new THREE.Group();
  const uniforms = {
    ...shared,
    uLampDir: { value: new THREE.Vector3(0, -0.4, -1).normalize() },
    uLamp: { value: new THREE.Color() },
    uShadowMap: light.uShadowMap,
    uShadowVP: light.uShadowVP,
    uKeyDir: light.uKeyDir,
    uProp: { value: new THREE.Vector3() },
  };
  const parts = [
    createFish(uniforms),
    createKelp(uniforms),
    createBubbles(uniforms),
    createJellies(uniforms),
    createDeepLights(uniforms),
    createSeabed(uniforms),
  ];
  parts.forEach((p) => group.add(p.mesh));
  const fwd = new THREE.Vector3();
  const lampAt = new THREE.Vector3();
  const noPointer = { x: 0, y: 0, active: false };
  return {
    group,
    prop: uniforms.uProp.value, // where the camera is, for the shade beneath it
    settle: parts[5].settle,
    update(time, camera, camY, dt = 1 / 60, pointer = noPointer) {
      // the lamp comes on as the seabed nears
      const near = THREE.MathUtils.smoothstep(-camY, 140, 176);
      uniforms.uLamp.value.setRGB(1.0, 0.89, 0.76).multiplyScalar(near * 0.85);
      camera.getWorldDirection(fwd);
      uniforms.uLampDir.value.set(fwd.x, fwd.y - 0.42, fwd.z).normalize();
      if (near > 0) uniforms.uLampDir.value.lerp(lampAt.copy(uniforms.uProp.value).sub(camera.position).normalize(), near).normalize(); // it finds the camera lying there
      // narrow screens see less sideways, so creatures gather toward the middle
      const fit = THREE.MathUtils.clamp(camera.aspect / 1.6, 0.35, 1);
      const ctx = { time, dt, camZ: camera.position.z, camera, fit, pointer };
      for (const p of parts) {
        p.mesh.visible = camY < p.range[1] && camY > p.range[0];
        if (p.mesh.visible) p.update(ctx);
      }
    },
  };
}
