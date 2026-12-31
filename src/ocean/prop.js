// The camera that goes down with you. It hangs by its strap in a dark studio
// while the ocean loads, is let go, hits the water, and from then on sinks
// beside the work until it comes to rest on the seabed.
//
// The body is "Camera 01" by Rajil Jose Macatangay (Poly Haven, CC0), its
// engravings replaced. It is lit by whatever is really around it: softboxes in
// the studio, the photographed sky in air, the water's own light below, and a
// diver's lamp where no sunlight reaches. It casts a true shadow, on itself
// and on the seabed. The strap is a simulated band of leather.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { UNDERWATER_GLSL } from './water.js';
import { createIris } from './iris.js';

const rad = THREE.MathUtils.degToRad;

// Where it sits in the picture. x, y: -1..1 across and up the screen; dist: metres
// from the lens; rot: degrees (pitch, yaw, roll). One per section, like KEYS.
export const POSES = {
  studio: { x: 0, y: 0.12, dist: 0.33, rot: [3, -17, 0] },
  keys: [
    { x: 0.42, y: -0.55, dist: 0.6, rot: [-14, -30, 13] },
    { x: 0.56, y: 0.36, dist: 0.62, rot: [16, -42, -14] },
    { x: 0.6, y: 0.34, dist: 0.6, rot: [-8, -66, 12] },
    { x: 0.58, y: 0.36, dist: 0.56, rot: [12, -28, -9] },
    { x: 0.42, y: -0.4, dist: 0.95, rot: [0, -34, 0] },
  ],
  // on a phone the words fill the width, so it hangs smaller, in the gaps between them
  narrow: [
    { x: 0.6, y: -0.46, dist: 0.85 },
    { x: 0.6, y: 0.76, dist: 1.15 },
    { x: 0.52, y: 0.7, dist: 0.9 },
    { x: 0.52, y: 0.72, dist: 0.9 },
    { x: 0.3, y: -0.5, dist: 0.8 },
  ],
};
const MID = new THREE.Vector3(0, 0.039, 0.012); // the body's middle, in the model's own coordinates
const LUGS = [new THREE.Vector3(-0.0738, 0.0205, -0.001), new THREE.Vector3(0.0738, 0.0205, -0.001)];
export const LENS = new THREE.Vector3(0.0049, 0.0338, 0.0535).sub(MID); // where the blades sit in the lens barrel, from the body's middle
export const LENS_R = 0.0168;
const STRAP = { points: 44, length: 0.74, width: 0.0115 };
const SHADOW = 0.3; // half-width of the area the shadow map covers, metres

export const PROP_SHADOW_GLSL = /* glsl */ `
  uniform sampler2D uShadowMap;
  uniform mat4 uShadowVP;
  // 1 = lit, 0 = in the camera's shadow; softer the further it falls
  float propShadow(vec3 w, float bias, float soft) {
    vec4 q = uShadowVP * vec4(w, 1.0);
    vec3 c = q.xyz * 0.5 + 0.5;
    if (any(lessThan(c, vec3(0.01))) || any(greaterThan(c, vec3(0.99)))) return 1.0;
    float a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831;
    float lit = 0.0;
    for (int i = 0; i < 14; i++) {
      float a = a0 + float(i) * 2.39996;
      vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 14.0) * soft;
      lit += step(c.z - bias, texture2D(uShadowMap, c.xy + o).r);
    }
    return lit / 14.0;
  }
`;

const LIGHTING = /* glsl */ `
  ${UNDERWATER_GLSL}
  ${PROP_SHADOW_GLSL}
  uniform samplerCube uSky;
  uniform sampler2D uCaustic;
  uniform float uLampOn, uUnder, uClarity, uStage, uSweep, uWet, uTime;
  uniform vec3 uKeyDir, uKeyCol, uFill;

  // a softbox: how much of it a surface facing d, this rough, picks up
  float box(vec3 d, vec3 c, vec2 size, float rough) {
    float t = dot(d, c);
    if (t <= 0.02) return 0.0;
    vec3 r = normalize(cross(vec3(0.0, 1.0, 0.001), c)), u = cross(c, r);
    vec2 p = abs(vec2(dot(d, r), dot(d, u)) / t);
    float s = 0.05 + rough * 1.1;
    vec2 e = 1.0 - smoothstep(size - s * 0.5, size + s, p);
    return e.x * e.y / (1.0 + rough * 2.2);
  }
  vec3 studio(vec3 d, float rough) {
    vec3 c = vec3(0.045, 0.05, 0.058);
    float w = uSweep;
    c += vec3(1.0, 0.96, 0.9) * 6.5 * box(d, normalize(vec3(-1.0 + 0.5 * w, 0.35, 0.45)), vec2(0.3, 1.0), rough);
    c += vec3(0.9, 0.95, 1.0) * 5.0 * box(d, normalize(vec3(0.15 + 0.3 * w, 1.0, 0.12)), vec2(0.75, 0.3), rough);
    c += vec3(1.0, 0.72, 0.45) * 6.0 * box(d, normalize(vec3(1.0, 0.1, -0.35)), vec2(0.1, 1.1), rough);
    return c;
  }
  vec3 around(vec3 d, float rough) {
    vec3 e;
    if (uUnder > 0.5) {
      e = uwBackdrop(d) * 1.7;
      float up = smoothstep(0.55 - rough * 0.5, 0.8 + rough * 0.3, d.y); // the bright window overhead
      e += (uUwUp * 3.4 + uUwSun * 2.0) * up / (1.0 + rough);
      e += uFill * (0.25 + 0.75 * max(dot(d, uKeyDir), 0.0));
    } else {
      vec3 s = textureLod(uSky, normalize(vec3(d.x, abs(d.y) + 0.02, d.z)), 1.0 + rough * 6.0).rgb;
      e = s * mix(0.12, 1.0, smoothstep(-0.25 - rough * 0.3, 0.05 + rough * 0.3, d.y));
    }
    return uStage > 0.001 ? mix(e, studio(d, rough), uStage) : e;
  }
  float ggx(float nh, float a2) { float k = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * k * k); }
  float caustics(vec3 w) {
    if (uUnder < 0.5) return 1.0;
    float a = texture2D(uCaustic, (w.xz + uLightDir.xz / uLightDir.y * max(-w.y, 0.0)) / 2.1, 0.5).r;
    return 0.35 + 0.75 * a;
  }
  vec3 shade(vec3 alb, float metal, float rough, float ao, vec3 n, vec3 gn, vec3 w) {
    vec3 V = normalize(cameraPosition - w);
    float nv = clamp(abs(dot(n, V)), 0.02, 1.0);
    rough = clamp(rough * mix(1.0, 0.72, uWet), 0.07, 1.0);
    if (uUnder > 0.5) alb = mix(alb, vec3(dot(alb, vec3(0.3, 0.6, 0.1))), 0.45 * metal * (1.0 - uLampOn)); // brass goes grey in blue light
    vec3 F0 = mix(vec3(0.04), alb, metal);
    vec3 R = reflect(-V, n);
    vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    float a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
    vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
    vec3 c = alb * (1.0 - metal) * around(n, 1.0) * ao;
    c += around(R, rough) * (F0 * ab.x + ab.y) * mix(ao, 1.0, 0.3);
    // the one hard light, with its shadow
    float nl = dot(n, uKeyDir);
    if (nl > 0.0) {
      vec3 H = normalize(V + uKeyDir);
      float nh = max(dot(n, H), 0.0), vh = max(dot(V, H), 0.0);
      float a = max(rough * rough, 0.012), a2 = a * a, k = (rough + 1.0) * (rough + 1.0) / 8.0;
      vec3 F = F0 + (1.0 - F0) * pow(1.0 - vh, 5.0);
      vec3 sp = F * min(ggx(nh, a2), 14.0) / (4.0 * (nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
      float sh = propShadow(w + gn * 0.0012, 0.0016, 0.006);
      c += (alb * (1.0 - metal) * (1.0 - F) / 3.14159 + sp) * uKeyCol * nl * sh * caustics(w);
    }
    if (uUnder > 0.5) {
      vec3 I = w - cameraPosition;
      float d = length(I);
      c = mix(uwBackdrop(I / d), c, exp(-d / uClarity) * 0.95); // the water between us and it is lit too
    }
    return c;
  }
`;

const VERT = /* glsl */ `
  varying vec2 vT;
  varying vec3 vN, vW;
  void main() {
    vT = uv;
    vN = mat3(modelMatrix) * normal;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

function surface(uniforms, maps, side = THREE.DoubleSide) {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, tCol: { value: maps.col }, tNrm: { value: maps.nrm }, tArm: { value: maps.arm } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      ${LIGHTING}
      uniform sampler2D tCol, tNrm, tArm;
      varying vec2 vT;
      varying vec3 vN, vW;
      void main() {
        vec3 gn = normalize(vN);
        if (dot(gn, cameraPosition - vW) < 0.0) gn = -gn;
        vec3 col = texture2D(tCol, vT).rgb;
        col = pow(col, vec3(2.2));
        vec3 arm = texture2D(tArm, vT).rgb;
        vec3 t = texture2D(tNrm, vT).xyz * 2.0 - 1.0;
        vec3 q0 = dFdx(vW), q1 = dFdy(vW);
        vec2 s0 = dFdx(vT), s1 = dFdy(vT);
        vec3 q1p = cross(q1, gn), q0p = cross(gn, q0);
        vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
        float det = max(dot(T, T), dot(B, B));
        float k = det == 0.0 ? 0.0 : inversesqrt(det);
        vec3 n = normalize(T * t.x * k - B * t.y * k + gn * max(t.z, 0.2));
        gl_FragColor = vec4(shade(col, arm.b, arm.g, arm.r, n, gn, vW), 1.0);
      }
    `,
    side,
    transparent: true, // drawn after the studio backdrop; it is solid all the same
    depthWrite: true,
  });
  return m;
}

export function createProp(shared, waterUniforms, spectrum, renderer) {
  const group = new THREE.Group(); // holds everything; stays at the world origin
  const body = new THREE.Group(); // the camera itself
  const rig = new THREE.Group(); // recentres the model on its own middle
  rig.position.copy(MID).multiplyScalar(-1);
  body.add(rig);
  group.add(body);

  const shadowRT = new THREE.WebGLRenderTarget(1024, 1024, { depthTexture: new THREE.DepthTexture(1024, 1024) });
  const u = {
    ...shared,
    uUnder: waterUniforms.uUnder,
    uSky: waterUniforms.uSky,
    uCaustic: spectrum.uniforms.uCaustic,
    uStage: { value: 0 },
    uSweep: { value: 0 },
    uWet: { value: 0 }, uLampOn: { value: 0 },
    uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
    uKeyCol: { value: new THREE.Color() },
    uFill: { value: new THREE.Color() },
    uShadowMap: { value: shadowRT.depthTexture },
    uShadowVP: { value: new THREE.Matrix4() },
  };

  // The studio: near-black, with a faint pool of light behind the subject.
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { uStage: u.uStage, uAspect: { value: 1 } },
      vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.5, 1.0); }`,
      fragmentShader: `uniform float uStage, uAspect; varying vec2 vP;
        void main() {
          vec2 p = vec2(vP.x * uAspect, vP.y);
          float g = exp(-dot(p - vec2(0.1, 0.12), p - vec2(0.1, 0.12)) * 1.3);
          gl_FragColor = vec4(vec3(0.0035, 0.0045, 0.0055) + vec3(0.022, 0.026, 0.03) * g, smoothstep(0.0, 0.85, uStage));
        }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  backdrop.frustumCulled = false;
  backdrop.renderOrder = 20;
  group.add(backdrop);

  // ---------- the strap: a band of leather, simulated point by point ----------
  const n = STRAP.points;
  const seg = STRAP.length / (n - 1);
  const p = Array.from({ length: n }, (_, i) => {
    const a = (i / (n - 1)) * Math.PI;
    return new THREE.Vector3(-0.0745 * Math.cos(a), 0.03 + Math.sin(a) * 0.31, 0);
  });
  const o = p.map((v) => v.clone());
  const strapGeo = new THREE.BufferGeometry();
  const sp = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const sn = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const suv = new Float32Array(n * 2 * 2);
  const idx = [];
  for (let i = 0; i < n; i++) {
    const k = 0.03 + 0.92 * (1 - Math.abs((i / (n - 1)) * 2 - 1)); // out along one strip of the leather and back
    suv.set([k, 0.4895, k, 0.5415], i * 4);
    if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  strapGeo.setAttribute('position', sp);
  strapGeo.setAttribute('normal', sn);
  strapGeo.setAttribute('uv', new THREE.BufferAttribute(suv, 2));
  strapGeo.setIndex(idx);
  let strap = null;

  // ---------- loading ----------
  const base = import.meta.env.BASE_URL + 'camera/';
  const manager = new THREE.LoadingManager();
  const listeners = [];
  manager.onProgress = (_, done, total) => listeners.forEach((f) => f(done / Math.max(total, 11)));
  const textures = new THREE.TextureLoader(manager);
  const tex = (name) => {
    const t = textures.load(`${base}${name}.webp`);
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  const set = (k) => ({ col: tex(`${k}_diff`), nrm: tex(`${k}_nor_gl`), arm: tex(`${k}_arm`) });
  const iris = createIris(LENS_R);
  const ready = new Promise((resolve, reject) => {
    manager.onLoad = resolve;
    manager.onError = (url) => reject(new Error(`could not load ${url}`));
    const maps = { Camera_01_body: set('body'), Camera_01_lens_body: set('lens_body'), Camera_01_strap: set('strap') };
    const glass = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        ${LIGHTING}
        varying vec2 vT;
        varying vec3 vN, vW;
        void main() {
          vec3 n = normalize(vN), V = normalize(cameraPosition - vW);
          float nv = clamp(dot(n, V), 0.0, 1.0);
          float f = 0.045 + 0.95 * pow(1.0 - nv, 5.0);
          vec3 R = reflect(-V, n);
          // anti-reflection coating: what little comes back is violet, turning amber at the edge
          vec3 coat = mix(vec3(0.62, 0.42, 1.0), vec3(1.0, 0.62, 0.3), smoothstep(0.95, 0.55, nv));
          vec3 env = around(R, 0.03);
          if (uUnder > 0.5) env = max(env - uFill * 0.25, 0.0) * mix(0.25, 0.85, smoothstep(-0.25, 0.75, R.y)); // brightest where it mirrors the surface
          vec3 c = env * f * mix(mix(vec3(0.75, 0.85, 1.0), coat, mix(0.35, 0.8, uStage)) * mix(0.55, 0.7, uStage), vec3(1.0), pow(1.0 - nv, 3.0));
          vec3 H = normalize(V + uKeyDir);
          c += uKeyCol * f * min(ggx(max(dot(n, H), 0.0), 0.0004), 60.0) * 0.12 * step(0.0, dot(n, uKeyDir));
          gl_FragColor = vec4(c, f);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      side: THREE.FrontSide,
    });
    new GLTFLoader(manager).load(`${base}camera.gltf`, (g) => {
      const found = [];
      g.scene.traverse((m) => m.isMesh && found.push(m));
      for (const m of found) {
        const name = m.material.name;
        // the model's own strap is moulded lying on a table; ours moves instead
        if (name === 'Camera_01_strap' && m.geometry.attributes.position.count > 2000) continue;
        m.material = name === 'Camera_01_lens' ? glass : surface(u, maps[name]);
        m.renderOrder = name === 'Camera_01_lens' ? 23 : 21;
        m.frustumCulled = false;
        rig.add(m);
      }
      iris.mesh.position.copy(LENS).add(MID);
      iris.mesh.renderOrder = 22; // behind the glass, in front of everything deeper in
      rig.add(iris.mesh);
      strap = new THREE.Mesh(strapGeo, surface(u, maps.Camera_01_strap));
      strap.frustumCulled = false;
      strap.renderOrder = 21;
      group.add(strap);
      const ringMat = new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: VERT,
        fragmentShader: `${LIGHTING} varying vec2 vT; varying vec3 vN, vW; void main() { vec3 n = normalize(vN); gl_FragColor = vec4(shade(vec3(0.6, 0.6, 0.62), 1.0, 0.28, 1.0, n, n, vW), 1.0); }`,
        transparent: true,
        depthWrite: true,
      });
      for (const l of LUGS) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0052, 0.0007, 10, 32), ringMat);
        ring.position.copy(l).add(MID);
        ring.position.y -= 0.0045;
        ring.renderOrder = 21;
        rig.add(ring);
      }
    }, undefined, reject);
  });

  // ---------- the shadow ----------
  const lightCam = new THREE.OrthographicCamera(-SHADOW, SHADOW, SHADOW, -SHADOW, 0.01, 1.6);
  const depthOnly = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  const shadowScene = new THREE.Scene();
  shadowScene.overrideMaterial = depthOnly;
  shadowScene.matrixWorldAutoUpdate = false;
  function drawShadow() {
    const c = body.getWorldPosition(tmp);
    lightCam.position.copy(c).addScaledVector(u.uKeyDir.value, 0.6);
    lightCam.up.set(0, Math.abs(u.uKeyDir.value.y) > 0.95 ? 0 : 1, Math.abs(u.uKeyDir.value.y) > 0.95 ? 1 : 0);
    lightCam.lookAt(c);
    lightCam.updateMatrixWorld();
    u.uShadowVP.value.multiplyMatrices(lightCam.projectionMatrix, lightCam.matrixWorldInverse);
    const wasBack = backdrop.visible;
    backdrop.visible = false;
    group.updateMatrixWorld(true);
    shadowScene.children = [group]; // borrowed for one draw, not re-parented
    const rt = renderer.getRenderTarget();
    renderer.setRenderTarget(shadowRT);
    renderer.clear();
    renderer.render(shadowScene, lightCam);
    renderer.setRenderTarget(rt);
    shadowScene.children = [];
    backdrop.visible = wasBack;
  }

  const tmp = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const w = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const nor = new THREE.Vector3();
  const at = new THREE.Vector3(); // where it is, seen from the lens (x right, y up, z towards us)
  const vel = new THREE.Vector3();
  const spin = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const want = new THREE.Quaternion();
  const world = new THREE.Vector3();
  const toLens = new THREE.Vector3(0, 0, 1);
  const face = new THREE.Vector3();
  let strapFlow = 0;
  let scale = 1;
  at.set(0, 0, -POSES.studio.dist);

  // flow: how fast water or air streams upward past it (m/s). held: hung by the strap. floor: height of the seabed below its middle
  function simulate(dt, time, flow, held, floorY) {
    strapFlow += (flow - strapFlow) * (1 - Math.exp(-dt * 5));
    const steps = Math.min(4, Math.max(1, Math.round(dt / 0.008)));
    const h = Math.min(dt, 0.033) / steps;
    const grounded = floorY > -0.5;
    for (let s = 0; s < steps; s++) {
      for (let i = 1; i < n - 1; i++) {
        const q = p[i];
        const l = i / (n - 1);
        // the current: never still, never regular
        const sway = grounded ? 0.05 : 1;
        const fx = sway * (Math.sin(time * 0.9 + l * 7) * 0.35 + Math.sin(time * 2.1 + l * 13) * 0.2);
        const fz = sway * (Math.cos(time * 0.7 + l * 6) * 0.4 + Math.sin(time * 1.7 + l * 11) * 0.22);
        const up = grounded ? -2.2 : 0.7 + strapFlow * 5;
        const keep = held > 0.5 ? 0.985 : 0.95;
        a.subVectors(q, o[i]).multiplyScalar(keep);
        o[i].copy(q);
        q.add(a);
        q.x += fx * h * h * (1 + strapFlow * 3);
        q.y += (up + held * 30) * h * h;
        q.z += fz * h * h * (1 + strapFlow * 3);
      }
      p[0].copy(LUGS[0]).applyQuaternion(body.quaternion).multiplyScalar(scale);
      p[n - 1].copy(LUGS[1]).applyQuaternion(body.quaternion).multiplyScalar(scale);
      for (let it = 0; it < 14; it++) {
        for (let i = 0; i < n - 1; i++) {
          a.subVectors(p[i + 1], p[i]);
          const d = a.length() || 1e-6;
          a.multiplyScalar((0.5 * (d - seg * scale)) / d);
          if (i > 0) p[i].add(a);
          if (i < n - 2) p[i + 1].sub(a);
        }
        // leather resists bending: points a few steps apart cannot fold together
        for (const [gap, stiff] of [[2, 0.97], [5, 0.86]]) {
          const min = gap * seg * scale * stiff;
          for (let i = 0; i < n - gap; i++) {
            a.subVectors(p[i + gap], p[i]);
            const d = a.length() || 1e-6;
            if (d >= min) continue;
            a.multiplyScalar((0.35 * (d - min)) / d);
            if (i > 0) p[i].add(a);
            if (i + gap < n - 1) p[i + gap].sub(a);
          }
        }
        for (let i = 1; i < n - 1; i++) {
          if (grounded && p[i].y < floorY + 0.003) p[i].y = floorY + 0.003;
          // keep clear of the body
          a.copy(p[i]).applyQuaternion(want.copy(body.quaternion).invert());
          const e = (a.x / 0.076) ** 2 + (a.y / 0.041) ** 2 + (a.z / 0.026) ** 2;
          if (grounded && e < 1 && i > 3 && i < n - 4) p[i].multiplyScalar(1 + (1 / Math.sqrt(Math.max(e, 0.05)) - 1) * 0.3);
        }
      }
    }
    // turn the line of points into a band
    b.set(0, 0, 1).applyQuaternion(body.quaternion);
    for (let i = 0; i < n; i++) {
      tan.subVectors(p[Math.min(i + 1, n - 1)], p[Math.max(i - 1, 0)]).normalize();
      w.copy(b);
      // it leaves the rings half turned, and rolls slowly along its length
      // (flat where the rings hold it, and turned enough to the lens never to vanish edge-on)
      const end = Math.min(i, n - 1 - i);
      const side = THREE.MathUtils.clamp((n / 2 - i) / 5, -1, 1); // it turns over once, at the top of the loop
      const twist = (side * 0.75 + 0.6 * Math.sin(time * 0.35 + i * 0.12)) * (0.2 + 0.8 * THREE.MathUtils.smoothstep(end, 1, 9));
      w.addScaledVector(nor.crossVectors(tan, b), twist);
      w.addScaledVector(tan, -w.dot(tan)).normalize();
      face.crossVectors(tan, toLens).normalize();
      w.addScaledVector(face, side * 0.75).normalize();
      nor.crossVectors(tan, w).normalize();
      const hw = STRAP.width * 0.5 * scale * (0.72 + 0.28 * THREE.MathUtils.smoothstep(end, 0, 3));
      sp.setXYZ(i * 2, p[i].x - w.x * hw, p[i].y - w.y * hw, p[i].z - w.z * hw);
      sp.setXYZ(i * 2 + 1, p[i].x + w.x * hw, p[i].y + w.y * hw, p[i].z + w.z * hw);
      sn.setXYZ(i * 2, nor.x, nor.y, nor.z);
      sn.setXYZ(i * 2 + 1, nor.x, nor.y, nor.z);
    }
    sp.needsUpdate = sn.needsUpdate = true;
  }

  return {
    group,
    ready,
    uniforms: u,
    onProgress: (f) => listeners.push(f),
    body,
    at,
    get position() {
      return world;
    },
    get spin() {
      return spin;
    },
    // a hand brushes it: it rocks and turns, then settles
    nudge(dx, dy = 0) {
      spin.y += dx * 1.6;
      spin.x -= dy * 1.6;
      spin.z -= dx * 0.7;
      vel.x += dx * 0.05;
      vel.y += dy * 0.05;
    },
    setAspect(v) {
      backdrop.material.uniforms.uAspect.value = v;
    },
    // Aim for a place in the picture. snap: no lag, for moments when we carry it.
    aim(target, quat, dt, snap) {
      if (snap) {
        at.copy(target);
        vel.set(0, 0, 0);
        body.quaternion.copy(quat);
      } else {
        // water lets it lag, overshoot a little, and settle
        const k = Math.max(1, Math.ceil(dt / 0.016));
        for (let i = 0; i < k; i++) {
          const h = dt / k;
          a.subVectors(target, at).multiplyScalar(14).addScaledVector(vel, -6.2);
          vel.addScaledVector(a, h);
          at.addScaledVector(vel, h);
        }
        body.quaternion.slerp(quat, 1 - Math.exp(-dt * 2.4));
        euler.set(spin.x * dt, spin.y * dt, spin.z * dt);
        body.quaternion.multiply(want.setFromEuler(euler));
        spin.multiplyScalar(Math.exp(-dt * 1.3));
      }
    },
    pose(rot, out) {
      return out.setFromEuler(euler.set(rad(rot[0]), rad(rot[1]), rad(rot[2])));
    },
    simulate,
    set scale(v) {
      scale = v;
      body.scale.setScalar(v);
    },
    // Put it in the world for the lens that is about to look at it.
    place(camera) {
      world.copy(at).applyQuaternion(camera.quaternion);
      toLens.copy(world).negate().normalize();
      world.add(camera.position);
      body.position.copy(world);
      if (strap) strap.position.copy(world);
      group.updateMatrixWorld(true);
    },
    drawShadow,
    iris: iris.uniforms,
  };
}
