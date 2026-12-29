// The sky is a photograph: a real sunrise over the Indian Ocean (Umhlanga,
// by Greg Zaal, Poly Haven, CC0). A sharp strip covers the part the camera
// looks at, a small dome covers the rest. Clouds drift, weather greys it, and
// for the daytime dives (seen only through the surface) it turns blue.
import * as THREE from 'three';

export const SKY_GLSL = /* glsl */ `
  uniform sampler2D uFront, uDome;
  uniform vec3 uSunDir;
  uniform float uDay, uStorm, uDrift, uDisc;
  vec3 expand(vec3 e) {
    e.b = max(e.b, 0.74 * smoothstep(0.6, 0.95, e.g)); // the camera clipped blue in the sun itself
    e = min(e, vec3(0.84));
    return e / (1.0 - e);
  }
  // smooth (cubic) lookup: the dome is small, and plain filtering shows its pixels as stripes
  vec3 soft(vec2 uv) {
    vec2 size = vec2(1024.0, 256.0);
    vec2 p = uv * size - 0.5, f = fract(p);
    p -= f;
    vec2 f2 = f * f, f3 = f2 * f;
    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0;
    vec2 w2 = 1.0 - w0 - w1 - w3, a = w0 + w1, b = w2 + w3;
    vec2 s = (p - 0.5 + w1 / a) / size, t = (p + 1.5 + w3 / b) / size;
    s.y = max(s.y, 0.004); t.y = max(t.y, 0.004);
    return mix(mix(texture2D(uDome, t).rgb, texture2D(uDome, vec2(s.x, t.y)).rgb, a.x),
               mix(texture2D(uDome, vec2(t.x, s.y)).rgb, texture2D(uDome, s).rgb, a.x), a.y);
  }
  vec3 photo(float az, float el) {
    vec3 dome = expand(soft(vec2(0.5 + az / 6.2831853, clamp(el / 1.5707963, 0.004, 0.996))));
    // the sun burned out the sensor here: rebuild its glow as a smooth fall-off
    float sr = length(vec2(az, (el - 0.037) * 1.7));
    dome = mix(vec3(1.0, 0.7, 0.4) * (1.7 + 3.4 * exp(-sr * 34.0)), dome, smoothstep(0.02, 0.17, sr));
    vec2 f = vec2((az + 1.0471976) / 2.6179939, el / 0.6108652);
    vec2 e = min(f, 1.0 - f);
    // right beside the sun the strip has no detail left, only stripes: use the soft copy there
    float w = smoothstep(0.0, 0.06, e.x) * smoothstep(0.0, 0.12, 1.0 - f.y) * smoothstep(0.09, 0.2, sr);
    if (w <= 0.0) return dome;
    return mix(dome, expand(texture2D(uFront, clamp(f, vec2(0.001, 0.004), vec2(0.999))).rgb), w);
  }
  vec3 skyColor(vec3 d) {
    float el = asin(clamp(d.y, -1.0, 1.0));
    float az = atan(d.x, -d.z) - atan(uSunDir.x, -uSunDir.z);
    az = mod(az + 3.14159265, 6.2831853) - 3.14159265;
    el = max(el, 0.0);
    // clouds move: two copies slide with the wind and take turns, so there is no jump
    float high = smoothstep(0.07, 0.3, el);
    float p = uDrift;
    float a = fract(p), b = fract(p + 0.5);
    vec3 c = mix(photo(az + (a - 0.5) * 0.09 * high, el), photo(az + (b - 0.5) * 0.09 * high, el), abs(a * 2.0 - 1.0));
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // daylight: the same clouds, whitened, over blue
    float cloud = smoothstep(0.45, 1.1, l);
    vec3 blue = mix(vec3(0.62, 0.78, 0.92), vec3(0.09, 0.24, 0.55), pow(clamp(d.y, 0.0, 1.0), 0.5));
    c = mix(c, mix(blue, vec3(1.5), cloud * 0.9), uDay);
    // storm: low, heavy, almost colourless, darkest overhead
    vec3 grey = vec3(0.30, 0.335, 0.36) * (0.3 + 0.95 * pow(min(l, 1.05), 2.1)) * mix(1.1, 0.5, smoothstep(0.0, 0.7, d.y));
    return mix(c, grey, uStorm * 0.985);
  }
  vec3 sunGlow(vec3 d) {
    float m = max(dot(d, uSunDir), 0.0);
    float ang = acos(min(m, 1.0));
    float disc = smoothstep(0.0062, 0.0044, ang);
    vec3 c = vec3(1.0, 0.72, 0.42) * (uDisc * 0.55 * exp(-pow(ang / 0.013, 2.0)) + 7.0 * exp(-ang * 44.0) + 0.35 * exp(-ang * 14.0));
    return c * (1.0 - uStorm) * (1.0 - uDay * 0.6);
  }
`;

export function createSky(sunDir) {
  const loader = new THREE.TextureLoader();
  const waits = []; // until both halves of the photograph are here, the sky is black
  const load = (url) => {
    let done;
    waits.push(new Promise((r) => (done = r)));
    const t = loader.load(url, done, undefined, done);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    return t;
  };
  const base = import.meta.env.BASE_URL;
  const dome = load(base + 'sky/dawn-dome.jpg');
  dome.wrapS = THREE.RepeatWrapping;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uFront: { value: load(base + 'sky/dawn-front.jpg') },
      uDome: { value: dome },
      uSunDir: { value: sunDir },
      uDay: { value: 0 },
      uStorm: { value: 0 },
      uDrift: { value: 0 },
      uDisc: { value: 60 },
      uShowSun: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * viewMatrix * vec4(position * 1000.0 + cameraPosition, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      uniform float uShowSun;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        gl_FragColor = vec4(skyColor(d) + sunGlow(d) * uShowSun, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  mesh.frustumCulled = false;
  mesh.ready = Promise.all(waits);
  return mesh;
}
