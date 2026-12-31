// The splash itself: a fluid simulation (blender/impact.py), filmed along the
// same path our camera takes, and laid into the picture where the camera went
// in. One file holds all the frames, decoded together while the loader is up.
import * as THREE from 'three';

const FOV = 46; // how the plate was filmed
const ASPECT = 16 / 9;

export function createPlate(url) {
  const frames = [];
  const u = { tPlate: { value: null }, uGain: { value: 1.9 }, uSun: { value: new THREE.Vector2(0.6, 0.2) } };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: 'varying vec2 vUv; void main() { vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tPlate;
        uniform float uGain;
        uniform vec2 uSun; // where the sun stands behind the splash
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(tPlate, vUv);
          float a = c.a * smoothstep(0.0, 0.04, min(vUv.x, 1.0 - vUv.x)); // no hard edge where water leaves the frame
          vec3 l = pow(c.rgb, vec3(2.2));
          l *= mix(vec3(0.72, 1.0, 1.06), vec3(1.0), smoothstep(0.02, 0.4, dot(l, vec3(0.33)))); // the shaded side of white water is lit by the sea, not the sun
          // Away from the sun, white water takes the colour of the sky; and where a
          // sheet is in shade it is clear, so what shows is the sea behind it.
          vec2 away = (vUv - uSun) * vec2(1.78, 1.0);
          float far = smoothstep(0.05, 0.6, length(away));
          float lum = dot(l, vec3(0.3, 0.55, 0.15));
          l = mix(l, lum * vec3(0.84, 1.0, 1.16), 0.85 * far);
          float shade = 1.0 - smoothstep(0.02, 0.3, lum);
          l = mix(l, lum * vec3(0.3, 0.95, 1.5) + vec3(0.0, 0.012, 0.026), shade * 0.85);
          a *= 1.0 - 0.5 * shade;
          // The sun is behind it: thin spray lets the light through and glows, the
          // heart of it is too thick and stays in shade.
          float thick = 0.0;
          for (int i = 0; i < 8; i++) {
            float t = float(i) * 2.4;
            thick += texture2D(tPlate, vUv + vec2(cos(t), sin(t) * 1.78) * (0.004 + 0.0022 * float(i))).a / 8.0;
          }
          vec2 d = (vUv - uSun) * vec2(1.78, 1.0);
          l *= mix(1.08, 0.82, thick * thick);
          l += vec3(1.0, 0.56, 0.27) * (1.0 - thick) * (0.04 + 0.7 * exp(-dot(d, d) * 5.0)) * (0.12 + dot(l, vec3(0.33)));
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
  let elapsed = 0;
  let path = null;
  let fps = 120; // the same clock the water was simulated on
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
        fps = info.fps ?? fps;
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
    get elapsed() {
      return elapsed;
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
      elapsed = time - start;
      const i = Math.min(frames.length - 1, Math.max(0, Math.floor((time - start) * fps)));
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
