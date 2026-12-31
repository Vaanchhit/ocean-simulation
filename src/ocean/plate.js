// The splash itself: a fluid simulation (blender/splash.py), filmed along the
// same path our camera takes, and laid into the picture where the camera went
// in. One file holds all the frames, decoded together while the loader is up.
import * as THREE from 'three';

const FOV = 46; // how the plate was filmed
const ASPECT = 16 / 9;
const STEP = 0.319 / 47; // seconds of the drop per frame

export function createPlate(url) {
  const frames = [];
  const u = { tPlate: { value: null }, uGain: { value: 1.9 }, uHit: { value: new THREE.Vector2(0.5, 0.5) }, uSun: { value: new THREE.Vector2(0.6, 0.2) } };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: 'varying vec2 vUv; void main() { vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tPlate;
        uniform float uGain;
        uniform vec2 uHit; // where it went in, in the frame
        uniform vec2 uSun; // where the sun stands behind the splash
        varying vec2 vUv;
        float grain(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f *= f * (3.0 - 2.0 * f);
          vec4 h = fract(sin(vec4(0.0, 1.0, 57.0, 58.0) + dot(i, vec2(1.0, 57.0))) * 43758.5453);
          return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
        }
        void main() {
          vec4 c = texture2D(tPlate, vUv);
          float a = c.a * smoothstep(0.0, 0.04, min(vUv.x, 1.0 - vUv.x)); // no hard edge where water leaves the frame
          // where it meets the sea it frays into the foam, rather than ending in a line
          float below = 0.0;
          for (int i = 1; i <= 5; i++) below += texture2D(tPlate, vUv + vec2(0.0, 0.009 * float(i))).a / 5.0;
          float low = smoothstep(uHit.y - 0.16, uHit.y - 0.04, vUv.y);
          float fray = 0.6 * grain(vUv * vec2(90.0, 50.0)) + 0.4 * grain(vUv * vec2(320.0, 180.0));
          a *= mix(1.0, smoothstep(fray * 0.9, fray * 0.9 + 0.25, below + 0.12), low);
          a *= smoothstep(0.0, 0.12, max(c.r, max(c.g, c.b))); // the odd black speck from the render
          vec3 l = pow(c.rgb, vec3(2.2));
          l *= mix(vec3(0.7, 0.92, 1.08), vec3(1.0), smoothstep(0.02, 0.4, dot(l, vec3(0.33)))); // the shaded side of white water is lit by the sea, not the sun
          // The sun is behind it: thin spray lets the light through and glows, the
          // heart of it is too thick and stays in shade.
          float thick = 0.0;
          for (int i = 0; i < 8; i++) {
            float t = float(i) * 2.4;
            thick += texture2D(tPlate, vUv + vec2(cos(t), sin(t) * 1.78) * (0.004 + 0.0022 * float(i))).a / 8.0;
          }
          vec2 d = (vUv - uSun) * vec2(1.78, 1.0);
          l *= mix(1.12, 0.66, thick * thick);
          l += vec3(1.0, 0.56, 0.27) * (1.0 - thick) * (0.1 + 0.95 * exp(-dot(d, d) * 5.0)) * (0.3 + dot(l, vec3(0.33)));
          gl_FragColor = vec4(l * (1.0 + 0.9 * l) * uGain * a, a); // give the highlights back the range the file lost
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  let tex = null;
  let at = -1;
  let start = -1;
  let path = null;
  const ndc = new THREE.Vector3();
  const local = new THREE.Vector3();

  let blobs = null;
  let loaded = null;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700; // a phone: half the size, a quarter of the memory

  async function load() {
    try {
      if (!blobs) {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`${url}: ${r.status}`);
        const buf = await r.arrayBuffer();
        const head = new DataView(buf).getUint32(0, true);
        const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, head)));
        path = info.path; // where the splash sat in each filmed frame, -1..1
        let o = 4 + head;
        blobs = info.sizes.map((n) => new Blob([new Uint8Array(buf, (o += n) - n, n)], { type: 'image/webp' }));
      }
      const opt = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(small ? { resizeWidth: 640, resizeHeight: 360 } : {}) };
      frames.push(...(await Promise.all(blobs.map((b) => createImageBitmap(b, opt)))));
    } catch (e) {
      console.warn('splash plate missing, using spray only', e.message);
    }
  }

  return {
    mesh,
    // only fetched for someone who is going to see the drop
    load() {
      loaded ||= load();
      return loaded;
    },
    get loaded() {
      return loaded;
    },
    get ready() {
      return frames.length > 0;
    },
    get playing() {
      return start >= 0 && frames.length > 0;
    },
    play(time) {
      start = time;
      at = -1;
    },
    // over: hand the memory back
    stop() {
      start = -1;
      tex?.dispose();
      tex = null;
      for (const f of frames.splice(0)) f.close();
      loaded = null;
    },
    // hit: where the camera went in, in the world
    update(time, camera, hit, sunDir, dim = 1) {
      if (start < 0 || !frames.length) return;
      const i = Math.min(frames.length - 1, Math.max(0, Math.floor((time - start) / STEP)));
      if (i !== at) {
        at = i;
        if (!tex) {
          tex = new THREE.Texture(frames[i]);
          tex.flipY = false;
          tex.generateMipmaps = false;
          tex.minFilter = THREE.LinearFilter;
          tex.premultiplyAlpha = false;
          u.tPlate.value = tex;
        }
        tex.image = frames[i];
        tex.needsUpdate = true;
      }
      u.uGain.value = 1.9 * dim;
      // fill the lens as it did when it was filmed, nudged so the two impact points agree
      const d = 3;
      const h = Math.tan((FOV * Math.PI) / 360) * d;
      ndc.copy(hit).project(camera);
      const [px, py] = path[i];
      u.uHit.value.set(0.5 + px / 2, 0.5 - py / 2);
      const k = Math.tan((camera.fov * Math.PI) / 360) * d;
      local.set(ndc.x * k * camera.aspect - px * h * ASPECT, ndc.y * k - py * h, -d);
      ndc.copy(sunDir).multiplyScalar(500).add(camera.position).project(camera);
      u.uSun.value.set(0.5 + (ndc.x * k * camera.aspect - local.x) / (2 * h * ASPECT), 0.5 - (ndc.y * k - local.y) / (2 * h));
      mesh.scale.set(h * ASPECT, h, 1);
      mesh.position.copy(local).applyQuaternion(camera.quaternion).add(camera.position);
      mesh.quaternion.copy(camera.quaternion);
      mesh.updateMatrixWorld();
    },
  };
}
