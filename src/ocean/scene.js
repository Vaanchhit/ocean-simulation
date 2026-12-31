// Builds the ocean and films it. Sky and sea above, open water below, sea
// life, air, and the drop into the water; then every frame is seen through a
// simulated camera: shutter (motion blur), exposure that adapts, lens
// (distortion, colour fringing, soft corners), a colour grade and grain.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { createWater, underwaterUniforms, UNDERWATER_GLSL } from './water.js';
import { createSpectrum } from './spectrum.js';
import { createRipples } from './ripples.js';
import { createSky } from './sky.js';
import { createShafts } from './shafts.js';
import { createRain } from './rain.js';
import { createProp, POSES, LENS, LENS_R } from './prop.js';
import { IRIS_GLSL } from './iris.js';
import { createPlate } from './plate.js';
import { createSplash } from './splash.js';
import { sample, KEYS } from './timeline.js';
import { createLife } from './life.js';
import { createBubbles } from './bubbles.js';
import { createWords } from './words.js';
import { dropPose, fallTime, DROP } from './intro.js';
import { handheld } from './handheld.js';

// The camera. Every number here is a taste dial.
export const LOOK = {
  fov: 46,
  shutter: 1 / 48, // exposure time: how much fast movement smears (1/48 s = a film camera's 180° shutter)
  adapt: 1.1, // seconds the exposure takes to catch up when the light changes
  handheld: 1, // how much the operator's hands move the camera (0 = locked off)
  grain: 0.055,
  vignette: 0.45,
  rayColor: [0.35, 0.75, 0.8],
  dawnRay: [0.34, 0.58, 0.52],
  rays: 0.6, // overall strength of the underwater light shafts
  whiteWater: [0.3, 0.55, 0.58], // colour of the churned, bubble-filled water right after the hit
  maxPixelRatio: 1.5,
  // Keep motion smooth: if frames run slow for a few seconds, draw at a lower
  // resolution (down to minScale), and step back up when there is room.
  minScale: 0.55,
};

// Choices you can flip in the options panel while comparing against references.
export const LENSES = {
  clean: { distort: 0.03, ca: 0.001, soft: 0.12, halation: 0.2 },
  vintage: { distort: 0.075, ca: 0.0045, soft: 0.8, halation: 0.65 },
};
export const GRADES = {
  natural: { lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1], contrast: 1, sat: 1, tone: 0 },
  film: { lift: [0.01, 0.007, 0.004], gamma: [0.97, 1, 1.04], gain: [1.03, 1, 0.95], contrast: 1.16, sat: 0.97, tone: 1 },
  bleach: { lift: [0.004, 0.006, 0.008], gamma: [1, 1, 1], gain: [0.98, 1, 1.03], contrast: 1.2, sat: 0.6, tone: 0.4 },
};
export const DROWN = { subtle: 0.5, noticeable: 1 };

// Going into the lens, in seconds: how long the push takes, when the blades snap shut, when they open on the sea.
const SHUTTER = { push: 1.25, shut: 1.0, open: 1.3 };

// ---------- the camera's own processing ----------

const FilmShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0 },
    uVignette: { value: 0 },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
    uSat: { value: 1 },
    uAspect: { value: 1 },
    uDistort: { value: 0 },
    uCA: { value: 0 },
    uSoft: { value: 0 },
    uFocusSlip: { value: 0 },
    uClose: { value: 0 },
    uHeart: { value: 0 },
    uLift: { value: new THREE.Vector3() },
    uGamma: { value: new THREE.Vector3(1, 1, 1) },
    uGain: { value: new THREE.Vector3(1, 1, 1) },
    uContrast: { value: 1 },
    uGradeSat: { value: 1 },
    uShade: { value: new THREE.Vector3(1, 1, 1) },
    uLight: { value: new THREE.Vector3(1, 1, 1) },
    uIris: { value: 2 }, // the shutter across the whole picture: 0 shut, above 1.3 gone
    uIrisR: { value: 2 },
    uSubject: { value: new THREE.Vector4(0, 0, 1, 0) }, // where the camera is on screen, its size, and how much to favour it
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uGrain, uVignette, uSat, uAspect, uDistort, uCA, uSoft, uFocusSlip, uClose, uHeart, uContrast, uGradeSat;
    uniform vec3 uTint, uLift, uGamma, uGain, uShade, uLight;
    uniform float uIris, uIrisR;
    uniform vec4 uSubject;
    ${IRIS_GLSL}
    varying vec2 vUv;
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
    // barrel distortion, scaled so the corners stay filled
    vec2 lens(vec2 uv, float k) {
      vec2 c = (uv - 0.5) * vec2(uAspect, 1.0);
      float norm = 1.0 + k * (uAspect * uAspect + 1.0) * 0.25;
      c *= (1.0 + k * dot(c, c)) / norm;
      return c / vec2(uAspect, 1.0) + 0.5;
    }
    // lateral colour: red and blue land in slightly different places toward the edges
    vec3 fetch(vec2 uv) {
      return vec3(
        texture2D(tDiffuse, lens(uv, uDistort + uCA)).r,
        texture2D(tDiffuse, lens(uv, uDistort)).g,
        texture2D(tDiffuse, lens(uv, uDistort - uCA)).b
      );
    }
    void main() {
      vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
      float edge = dot(q, q);
      vec3 c = fetch(vUv);

      // softness: the lens corners, plus the moment of the hit
      float rad = (uSoft * edge * 1.2 + uFocusSlip) * 0.0035;
      if (rad > 0.0006) {
        vec3 acc = c;
        for (int i = 0; i < 6; i++) {
          float a = float(i) * 2.39996;
          vec2 o = vec2(cos(a), sin(a)) * rad * (0.6 + 0.4 * float(i) / 5.0);
          acc += texture2D(tDiffuse, lens(vUv + o * vec2(1.0 / uAspect, 1.0), uDistort)).rgb;
        }
        c = acc / 7.0;
      }

      if (uIris < 1.3) {
        vec2 ip = q * 2.0 / uIrisR;
        vec4 blades = iris(ip, uIris, 2.0 * fwidth(vUv.y) / uIrisR);
        c = mix(c, blades.rgb * 1.6, blades.a);
      }

      // the grade: lift, gamma, gain, contrast around mid grey, saturation, tint
      c = max(c, 0.0);
      c = c * uGain + uLift * (1.0 - min(c, 1.0));
      c = pow(c, uGamma);
      c = pow(c / 0.18, vec3(uContrast)) * 0.18;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, uSat * uGradeSat), 0.0) * uTint;

      // split toning: shadows lean one way and lights the other, a different pair at each depth
      l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(uShade, uLight, smoothstep(0.015, 0.42, l));

      // The colourist's "power window": the eye goes to the brightest, most
      // contrasty, most coloured place, so give that to the subject and hold
      // everything round it back. Soft enough never to be seen as a shape.
      float win = exp(-dot(q - uSubject.xy, q - uSubject.xy) / (uSubject.z * uSubject.z));
      l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.0 + uSubject.w * mix(-0.16, 0.12, win));
      c *= 1.0 + uSubject.w * mix(-0.3, 0.14, win);

      // highlights roll off instead of clipping: above a point they are pressed
      // together, and lose a little colour as they go, like film
      float hi = max(c.r, max(c.g, c.b));
      float knee = 0.85;
      if (hi > knee) {
        float to = knee + (hi - knee) / (1.0 + 0.55 * (hi - knee));
        c = mix(c * to / hi, vec3(to), 0.12 * smoothstep(knee, 4.0, hi));
      }

      // vignette, closing in as air runs out; a faint pulse with the heartbeat
      vec2 vq = (vUv - 0.5) * vec2(1.0, 0.82);
      float vr = length(vq);
      float v = smoothstep(0.86 - uClose * 0.3, 0.2 - uClose * 0.15, vr);
      c *= mix(1.0, v, clamp(uVignette + uClose * 0.45, 0.0, 1.0));
      c *= 1.0 - 0.08 * uHeart * smoothstep(0.15, 0.7, vr);

      // grain: stronger in the shadows, like a real sensor, with a little colour
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float amt = uGrain * (1.0 + 1.6 * (1.0 - smoothstep(0.0, 0.3, lum)));
      vec2 gp = gl_FragCoord.xy + fract(uTime) * 917.0;
      vec3 n = vec3(hash(gp), hash(gp + 17.3), hash(gp + 41.1)) - 0.5;
      c *= 1.0 + amt * (n.g + (n - n.g) * 0.25);
      gl_FragColor = vec4(c, 1.0);
    }
  `,
};

// ---------- drawing the scene: above, below, or both at once ----------

// Joins the two halves along a moving waterline on the lens, with drops of
// water on the glass above it. Motion blur is added here too, by working out
// where every pixel was a moment ago.
const COMPOSITE = /* glsl */ `
  uniform sampler2D tA, tB, dA, dB;
  uniform float uSplit, uLine, uTime, uAspect, uDrops, uBlur, uStorm, uAir;
  uniform sampler2D tMid, tFine, tLace;
  uniform vec2 uLens;
  uniform vec3 uAirColor, uDeepA, uDeepB;
  uniform vec2 uRes, uClip;
  uniform float uKeep, uDof;
  uniform mat4 uInvVP, uPrevVP;
  varying vec2 vUv;

  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  // Where the waterline crosses the lens: the very same waves, sampled in a
  // slice right in front of the glass, plus the curve of the dome.
  float wave(float x) {
    vec2 p = uLens + vec2(x * 0.62, 0.0);
    float mid = textureLod(tMid, p / 37.0, 0.0).y - textureLod(tMid, uLens / 37.0, 0.0).y;
    float fine = textureLod(tFine, p / 7.3, 0.6).y;
    float chop = texture2D(tFine, (p * 3.1 + 0.7) / 7.3).y; // water slopping against the housing
    return clamp(mid * 0.55, -0.13, 0.13) + fine * 1.5 + chop * (0.35 + 0.5 * uStorm);
  }
  float lineAt(float x) {
    return uLine + wave(x) + 0.035 * x * x;
  }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  vec3 side(vec2 uv, bool above) {
    if (above) return texture2D(tA, uv).rgb;
    vec3 c = texture2D(tB, uv).rgb;
    // water is never black: if the lower picture is missing, show plain water rather than a hole
    return c.r + c.g + c.b > 0.0 ? c : mix(uDeepB, uDeepA, uv.y);
  }
  float far(vec2 uv, bool above) {
    float z = (above ? texture2D(dA, uv).r : texture2D(dB, uv).r) * 2.0 - 1.0;
    return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x));
  }
  // one layer of drops on the glass: xy = position inside the drop, z = coverage, w = size
  vec4 drop(vec2 uv, float scale, float density, float seed) {
    vec2 p = uv * vec2(uAspect, 1.0) * scale;
    vec2 cell = floor(p);
    vec2 f = fract(p) - 0.5;
    float h = hash(cell + seed);
    float phase = fract(uTime * 0.06 + h * 13.7); // drops form, sit, and run off
    float life = smoothstep(0.0, 0.08, phase) * (1.0 - smoothstep(0.75, 1.0, phase));
    if (h > density || life <= 0.0) return vec4(0.0);
    vec2 c = (vec2(hash(cell + seed + 1.7), hash(cell + seed + 3.1)) - 0.5) * 0.5;
    c = c * 0.7;
    c.y -= phase * 0.1 * hash(cell + seed + 7.7); // heavier drops creep down the glass
    float r = (0.05 + 0.14 * pow(hash(cell + seed + 5.3), 2.0)) * life;
    vec2 q = (f - c) / r;
    q.y *= 0.88;
    return vec4(q, smoothstep(1.0, 0.82, length(q)), r / scale);
  }

  void main() {
    vec2 uv = vUv;
    float x = (uv.x * 2.0 - 1.0) * uAspect;
    float d = 1.0;
    if (uSplit > 0.5) d = (uv.y * 2.0 - 1.0) - lineAt(x);
    bool above = d > 0.0;

    // the film of water on the lens bends the picture near the line
    vec2 suv = uv;
    if (uSplit > 0.5) {
      float sheet = exp(-abs(d) * 14.0);
      suv += vec2(0.003 * sin(uv.y * 70.0 + uTime * 2.5), 0.01 * sign(d)) * sheet;
    }

    // motion blur: where was this point a moment ago?
    float depth = above ? texture2D(dA, suv).r : texture2D(dB, suv).r;
    vec4 wp = uInvVP * vec4(suv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    wp /= wp.w;
    vec4 pp = uPrevVP * vec4(wp.xyz, 1.0);
    vec2 vel = pp.w > 0.0 ? (suv - (pp.xy / pp.w * 0.5 + 0.5)) * uBlur : vec2(0.0);
    float vl = length(vel);
    if (vl > 0.035) vel *= 0.035 / vl;
    // The lens is focused on the camera in front of it, which also moves with
    // us: that stays sharp, and the distance behind it falls gently out of focus.
    float dist = far(suv, above);
    float coc = uDof * smoothstep(uKeep, uKeep + 5.0, dist) * uRes.y * 0.0056;
    if (dist < uKeep) vel = vec2(0.0);
    vec3 col;
    if (length(vel * uRes) < 1.0 && coc < 0.6) {
      col = side(suv, above);
    } else {
      col = vec3(0.0);
      float j = hash(gl_FragCoord.xy + fract(uTime) * 311.0); // offset per pixel, so the smear is smooth, not stepped
      float n = 0.0;
      for (int i = 0; i < 18; i++) {
        float a = (float(i) + j) * 2.39996;
        vec2 p = suv + vel * ((float(i) + j) / 18.0 - 0.5) + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 18.0) * coc / uRes;
        float w = coc > 0.6 && far(p, above) < uKeep ? 0.0 : 1.0; // the sharp subject does not smear into what is behind it
        col += side(p, above) * w;
        n += w;
      }
      col = n > 0.0 ? col / n : side(suv, above);
    }

    if (uSplit > 0.5) {
      // the meniscus: a dark band just under the line, a bright edge where it catches the sky
      // it is never even: it thickens where the water piles up and thins where it drains
      float thick = 0.006 + 0.022 * smoothstep(-0.025, 0.03, wave(x + 0.05)) + 0.006 * vn(vec2(x * 9.0, uTime * 0.6));
      col *= 1.0 - 0.5 * exp(-pow((d + thick) / thick, 2.0));
      col = mix(col, side(uv + vec2(0.0, -0.09), false) * 0.85, 0.35 * smoothstep(thick * 1.4, 0.0, d) * step(0.0, d));
      vec3 skyAtLine = texture2D(tA, vec2(uv.x, (lineAt(x) + 1.0) * 0.5 + 0.03)).rgb;
      float lit = 0.15 + 0.85 * vn(vec2(x * 13.0 + uTime * 0.5, uTime * 0.4));
      col += skyAtLine * 0.7 * lit * exp(-pow(d / max(3.0 / uRes.y, 0.002), 2.0));
    }

    if (above && uDrops > 0.001) {
      vec4 a = drop(uv, 6.0, 0.35 * uDrops, 0.0);
      vec4 b = drop(uv, 15.0, 0.45 * uDrops, 11.0);
      vec4 dd = a.z > b.z ? a : b;
      if (dd.z > 0.0) {
        // each drop is a tiny lens: it shows the scene behind it, upside down
        vec2 ruv = uv - dd.xy * dd.w * vec2(1.0 / uAspect, 1.0) * 1.6;
        float dl = length(dd.xy);
        vec3 seen = side(ruv, true) * (1.0 - 0.28 * smoothstep(0.7, 1.0, dl));
        seen += (dot(col, vec3(0.33)) * 0.9 + 0.01) * smoothstep(0.22, 0.0, length(dd.xy - vec2(-0.3, 0.36)));
        col = mix(col, seen, dd.z);
      }
    }
    // The hit: for a moment there is more air than water in front of the lens.
    // It is bubbles all the way back: a milk of the finest far off, then smaller
    // and larger ones in front of each other. The nearest race past; the far ones
    // hang. The far milk clears first, so that depth opens up as the air leaves.
    if (uAir > 0.004) {
      vec2 q = vec2(uv.x * uAspect, uv.y);
      float t = uTime;
      vec2 w = vec2(vn(q * 2.6 + vec2(3.0, -t * 1.1)), vn(q * 3.1 + vec2(-t * 0.3, 9.0 - t * 0.9))) - 0.5;
      vec2 r = q * 2.4 + 0.5 * w - vec2(0.0, t * 0.7);
      float b = 0.0, amp = 0.5;
      for (int i = 0; i < 5; i++) { b += amp * vn(r); r = mat2(1.6, 1.2, -1.2, 1.6) * r + 3.7; amp *= 0.52; }
      float lit = 0.5 + 0.8 * uv.y;
      float milk = smoothstep(0.95 - uAir * 1.05, 1.4 - uAir * 1.0, b + 0.2 * uv.y) * smoothstep(0.25, 0.7, uAir);
      float curl = smoothstep(0.25, 0.8, b) * (0.7 + 0.6 * vn(q * 9.0 + w * 4.0 - vec2(0.0, t * 1.4)));
      col = mix(col, uAirColor * lit * (0.5 + 0.85 * curl), milk * 0.92);
      for (int i = 0; i < 6; i++) {
        float k = float(i) / 5.0; // 0 far, 1 at the glass
        float scale = mix(74.0, 5.0, pow(k, 0.55));
        float fill = mix(0.95, 0.3, k) * smoothstep(mix(0.34, 0.02, k), mix(1.0, 0.7, k), uAir + 1.5 * (vn(q * 1.7 + w + float(i) * 3.1 - vec2(0.0, t * 0.5)) - 0.55)); // it comes in clouds, not evenly
        vec2 g = (q + w * mix(0.05, 0.12, k)) * scale;
        g.y -= t * mix(0.16, 0.6, k) * scale; // the same rise looks faster from close by
        g.x += float(i) * 17.3;
        vec2 cell = floor(g);
        for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
          vec2 c = cell + vec2(float(x), float(y)) - step(fract(g), vec2(0.5));
          float h = hash(c + float(i) * 31.0);
          if (h > fill) continue;
          float h2 = hash(c * 1.7 + 5.0), h3 = hash(c * 2.3 + 11.0);
          float rad = 0.1 + 0.34 * h2 * h2;
          vec2 d = (g - c - 0.5 - 0.98 * (vec2(hash(c * 3.1 + 2.0), h3) - 0.5)) / rad;
          d.y *= 1.0 + 0.35 * h2; // large ones are flattened by their own rise
          d *= 1.0 + 0.07 * sin(atan(d.y, d.x) * 3.0 + t * 9.0 + h * 40.0);
          float l = length(d);
          float soft = mix(0.3, 0.1, k) + 0.35 * smoothstep(0.75, 1.0, k); // the closest are out of focus
          float in_ = 1.0 - smoothstep(1.0 - soft, 1.0 + soft * 0.3, l);
          if (in_ <= 0.0) continue;
          // a bubble is a mirror: bright above, dark where it shows the deep, clear in the middle
          float rim = smoothstep(0.45, 0.95, l);
          float top = 0.5 + 0.5 * d.y / max(l, 0.001);
          float glint = smoothstep(0.4, 0.0, length(d - vec2(-0.32, 0.42)));
          vec3 shine = uAirColor * lit * (0.42 + 0.95 * rim * top + 1.4 * glint);
          float body = in_ * mix(0.72, 0.3 + 0.6 * rim + glint, smoothstep(0.1, 0.5, k)) * mix(1.0, 0.7, k);
          col = mix(col, shine, clamp(body, 0.0, 1.0));
        }
      }
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

class OceanPass extends Pass {
  constructor(w, h, draw) {
    super();
    this.needsSwap = false;
    const rt = () =>
      new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(w, h) });
    this.rtA = rt();
    this.rtB = rt();
    this.rtA.samples = this.rtB.samples = 4; // smooth edges on the horizon, the camera and its strap
    this.draw = draw;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tA: { value: this.rtA.texture },
        tB: { value: this.rtB.texture },
        dA: { value: this.rtA.depthTexture },
        dB: { value: this.rtB.depthTexture },
        uSplit: { value: 0 },
        uLine: { value: 0 },
        uTime: { value: 0 },
        uAspect: { value: 1 },
        uDrops: { value: 0 },
        uStorm: { value: 0 },
        uAir: { value: 0 },
        uAirColor: { value: new THREE.Color() },
        uLens: { value: new THREE.Vector2() },
        tMid: { value: null },
        tFine: { value: null },
        tLace: { value: null },
        uBlur: { value: 0 },
        uKeep: { value: 0.1 },
        uDof: { value: 0 },
        uClip: { value: new THREE.Vector2(0.05, 60000) },
        uDeepA: { value: new THREE.Color() },
        uDeepB: { value: new THREE.Color() },
        uRes: { value: new THREE.Vector2(w, h) },
        uInvVP: { value: new THREE.Matrix4() },
        uPrevVP: { value: new THREE.Matrix4() },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: COMPOSITE,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }
  setSize(w, h) {
    w = Math.round(w);
    h = Math.round(h);
    this.rtA.setSize(w, h);
    this.rtB.setSize(w, h);
    this.material.uniforms.uRes.value.set(w, h);
  }
  render(renderer, writeBuffer, readBuffer) {
    this.draw(renderer, this.rtA, this.rtB);
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.quad.render(renderer);
  }
}

// Open water in every direction: what you see behind and below the surface.
function createDeep() {
  const m = new THREE.ShaderMaterial({
    uniforms: underwaterUniforms(),
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * viewMatrix * vec4(position * 1000.0 + cameraPosition, 1.0);
        gl_Position = p.xyww; // always behind everything else
      }
    `,
    fragmentShader: /* glsl */ `
      ${UNDERWATER_GLSL}
      varying vec3 vDir;
      void main() { gl_FragColor = vec4(uwBackdrop(normalize(vDir)), 1.0); }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), m);
  mesh.frustumCulled = false;
  return mesh;
}

// Marine snow: specks drifting in the water. They are what makes sinking feel
// like sinking. In the deep, some of them glow.
function createSnow() {
  const count = 2600;
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < count; i++) {
    pos.set([r(), r(), r()], i * 3);
    seed[i] = r();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPx: { value: 1000 },
      uBox: { value: 24 },
      uColor: { value: new THREE.Color() },
      uBio: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float uTime, uPx, uBox, uBio;
      uniform vec3 uColor;
      varying vec3 vColor;
      void main() {
        vec3 p = position * uBox;
        p.y -= uTime * 0.04 * (0.4 + seed);
        p.x += sin(uTime * 0.3 + seed * 40.0) * 0.12;
        vec3 rel = mod(p - cameraPosition, uBox) - 0.5 * uBox; // the cloud of specks follows the camera
        vec4 mv = viewMatrix * vec4(cameraPosition + rel, 1.0);
        float d = -mv.z;
        gl_Position = projectionMatrix * mv;
        float size = 0.01 + 0.03 * seed * seed;
        gl_PointSize = clamp(size * uPx / max(d, 0.1), 1.0, 36.0);
        float a = smoothstep(uBox * 0.5, uBox * 0.22, length(rel)) * smoothstep(0.25, 1.4, d);
        a /= 1.0 + 0.012 * gl_PointSize * gl_PointSize; // close ones are big, soft and faint
        float glows = step(0.86, fract(seed * 7.31));
        float pulse = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (0.6 + seed) + seed * 90.0), 3.0);
        vColor = uColor * a + vec3(0.1, 0.75, 1.0) * (glows * pulse * uBio * a * 5.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vColor * smoothstep(0.5, 0.05, d), 1.0);
      }
    `,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  return points;
}

const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rad = THREE.MathUtils.degToRad;
const smoothstep = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);

export function createOcean(canvas, { reducedMotion = false, ideas = [] } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOOK.maxPixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(LOOK.fov, 1, 0.05, 60000);
  camera.rotation.order = 'YXZ';

  const sunDir = new THREE.Vector3(0, 0.05, -1);
  const sky = createSky(sunDir);
  scene.add(sky);
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const seaSize = small ? 128 : 256;
  const spectrum = createSpectrum(renderer, { size: seaSize });
  const ripples = createRipples(renderer);

  const deep = createDeep();
  scene.add(deep);
  const water = createWater(spectrum, ripples, seaSize);
  scene.add(water);
  const snow = createSnow();
  scene.add(snow);

  // Everything in the water shares the water's colours, so it is lit and
  // hazed exactly like its surroundings.
  const shared = {
    ...deep.material.uniforms,
    uClarity: water.material.uniforms.uClarity,
    uTime: snow.material.uniforms.uTime,
    uPx: snow.material.uniforms.uPx,
  };
  const shafts = createShafts(shared, spectrum);
  scene.add(shafts);
  let shaftsOn = true;
  const rain = createRain();
  scene.add(rain);
  const prop = createProp(shared, water.material.uniforms, spectrum, renderer);
  scene.add(prop.group);
  const splash = createSplash();
  scene.add(splash.mesh);
  const plate = createPlate(`${import.meta.env.BASE_URL}splash.bin`);
  scene.add(plate.mesh);
  const life = createLife(shared, prop.uniforms);
  scene.add(life.group);
  const bubbles = createBubbles(shared);
  scene.add(bubbles.mesh);
  const words = createWords(shared, ideas);
  scene.add(words.group);

  // The sky is also captured into a small cube so the water can mirror it.
  const cubeTarget = new THREE.WebGLCubeRenderTarget(256, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const cubeCamera = new THREE.CubeCamera(1, 60000, cubeTarget);
  scene.add(cubeCamera);
  water.material.uniforms.uSky.value = cubeTarget.texture;

  // What the camera is doing this frame: above the water, below it, or straddling it.
  const view = { mode: 'above', camY: 0, aboveY: 0, belowY: 0, line: 0 };
  let wordsOn = true;
  let submerged = false; // is the camera prop in the water yet?

  function setMedium(under) {
    sky.visible = !under;
    deep.visible = under;
    snow.visible = under;
    life.group.visible = under;
    bubbles.mesh.visible = under;
    words.group.visible = under && wordsOn;
    shafts.visible = under && shaftsOn;
    rain.visible = !under && rain.material.uniforms.uRain.value > 0.01;
    splash.mesh.visible = !under && splash.active;
    plate.mesh.visible = !under && plate.playing;
    prop.group.visible = under === submerged;
    prop.place(camera, under);
    water.visible = true;
    water.material.uniforms.uUnder.value = under ? 1 : 0;
  }

  function draw(r, rtA, rtB) {
    if (view.mode !== 'split') {
      camera.updateMatrixWorld();
      setMedium(view.mode === 'under');
      if (prop.group.visible) prop.drawShadow();
      rtA.scissorTest = false;
      r.setRenderTarget(rtA);
      r.render(scene, camera);
      return;
    }
    // At the waterline, draw the scene twice (in air, in water), each only
    // where it can be seen plus a margin for the waves in the line, the water
    // sheet and the drops; so this costs little more than one ordinary frame.
    const W = rtA.width;
    const H = rtA.height;
    const px = (ndc) => Math.max(0, Math.min(H, Math.round((ndc + 1) * 0.5 * H)));
    const y0 = px(view.line - 0.34);
    const y1 = px(view.line + 0.34 + 0.045 * camera.aspect * camera.aspect);
    camera.position.y = view.aboveY;
    camera.updateMatrixWorld();
    setMedium(false);
    rtA.scissor.set(0, y0, W, H - y0);
    rtA.scissorTest = true;
    r.setRenderTarget(rtA);
    r.render(scene, camera);
    camera.position.y = view.belowY;
    const keepPitch = camera.rotation.x;
    camera.rotation.x = lerp(keepPitch, -view.lift, view.lift === 0 ? 0 : 0.85);
    camera.updateMatrixWorld();
    setMedium(true);
    prop.drawShadow();
    rtB.scissor.set(0, 0, W, y1);
    rtB.scissorTest = true;
    r.setRenderTarget(rtB);
    r.render(scene, camera);
    camera.position.y = view.camY;
    camera.rotation.x = keepPitch;
    camera.updateMatrixWorld();
  }

  const pr = renderer.getPixelRatio();
  let scale = 1; // resolution scale chosen by the frame-rate governor
  const w0 = Math.max(2, Math.round(window.innerWidth * pr));
  const h0 = Math.max(2, Math.round(window.innerHeight * pr));
  const target = new THREE.WebGLRenderTarget(w0, h0, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(pr);
  const oceanPass = new OceanPass(w0, h0, draw);
  composer.addPass(oceanPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(w0, h0), 0.3, 0.6, 1.4);
  composer.addPass(bloom);
  const film = new ShaderPass(FilmShader);
  composer.addPass(film);
  composer.addPass(new OutputPass());

  const tanHalf = Math.tan(rad(LOOK.fov / 2));
  let hasPrev = false;

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr * scale);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const px = h * pr * scale;
    snow.material.uniforms.uPx.value = px / (2 * tanHalf);
    prop.setAspect(camera.aspect);
    film.uniforms.uAspect.value = camera.aspect;
    oceanPass.material.uniforms.uAspect.value = camera.aspect;
    hasPrev = false;
  }
  window.addEventListener('resize', resize);

  // ---------- state ----------

  const listeners = {};
  const emit = (name, data) => (listeners[name] || []).forEach((fn) => fn(data));
  const options = { grade: 'film', lens: 'clean', drown: 'subtle', words: 'on' };
  const drop = { stage: 'waiting', s: 0, t: 0, w: 1, hit: false, skipping: false };
  const pointer = { x: 0, y: 0, active: false };
  const speed = reducedMotion ? 0.35 : 1;
  const weather = { storm: 0, dir: 0.9 };
  const weatherTarget = { storm: 0, dir: 0.9 };
  let uTarget = 0;
  let u = 0;
  let time = 0;
  let travelled = 0;
  let last = performance.now();
  let skyAge = 1e9;
  let lastKey = '';
  let exposure = KEYS[0].exposure;
  let drops = 0;
  let foam = 0;
  let foamR = 1;
  const foamCenter = new THREE.Vector2();
  let prevMode = null;
  let drownNow = 0;
  let puffTimer = 3;
  let lastBreath = false;
  let lastBeat = 0;
  let lastCamY = 0;
  let lastTrail = 0;
  let stage = 1; // 1 = the dark studio, 0 = the real world
  let propHit = false;
  let trail = 0;
  let landed = false;
  let frames = 0;
  let readyResolve;
  const ready = new Promise((r) => (readyResolve = r));
  const lightDir = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const down = new THREE.Vector3();
  const curVP = new THREE.Matrix4();
  const prevVP = new THREE.Matrix4();
  let state = { ...sample(0), mode: 'above', under: false, air: 1, imagination: 0, drown: 0, fallSpeed: 0, camY: 14 };

  resize();

  function captureSky() {
    for (const o of [water, snow, deep, life.group, bubbles.mesh, words.group, shafts, rain, prop.group, splash.mesh, plate.mesh]) o.visible = false;
    sky.visible = true;
    sky.material.uniforms.uShowSun.value = 0; // the sun's reflection is computed separately
    cubeCamera.position.set(camera.position.x, Math.max(view.camY, 1), camera.position.z);
    cubeCamera.update(renderer, scene);
    sky.material.uniforms.uShowSun.value = 1;
  }

  function impact() {
    foam = 1;
    foamR = 1.2;
    foamCenter.set(camera.position.x, camera.position.z);
    tmp.set(camera.position.x, -1.2, camera.position.z);
    bubbles.burst(tmp, time, window.innerWidth < 700 ? 260 : 560, 9);
    emit('impact');
  }

  // A breath let go: bubbles from just below the lens, rising past it.
  function breathe(air) {
    camera.getWorldDirection(fwd);
    down.set(0, -1, 0).applyQuaternion(camera.quaternion);
    tmp.copy(camera.position).addScaledVector(fwd, 0.3).addScaledVector(down, 0.4);
    const n = air > 0 ? Math.round(5 + 9 * air) : 1;
    bubbles.puff(tmp, time, n, air > 0 ? 0.6 + 0.6 * air : 1.3);
    emit('puff', n);
  }

  function rayPoint(x, y, dist, out) {
    out.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
    return out.multiplyScalar(dist).add(camera.position);
  }

  // Where a point on screen meets the sea, if it does within arm's reach of the ripples.
  function touchSea(x, y, out) {
    const under = view.mode === 'under';
    if (view.mode === 'split' && y < view.line) return false;
    out.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
    const from = under ? camera.position.y : view.aboveY;
    if (under ? out.y < 0.05 : out.y > -0.01) return false;
    const t = -(from - spectrum.height(0, camera.position.z - 8, time)) / out.y;
    if (t < 0 || t > 18) return false;
    out.multiplyScalar(t).add(camera.position);
    out.y = 0;
    return true;
  }

  // ---------- the camera we are following ----------

  const aimAt = new THREE.Vector3();
  const aimQ = new THREE.Quaternion();
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const keyA = new THREE.Vector3();
  const hitAt = new THREE.Vector3(); // where the camera went in
  const LAMP_FROM = new THREE.Vector3(-0.62, 0.62, 0.48).normalize(); // a diver's lamp, held high and to the left
  const FLOOR = -182.4;
  let keep = 0.1;
  const tf = fallTime();

  function framed(pose, out) {
    const narrow = THREE.MathUtils.clamp(camera.aspect / 1.6, 0.3, 1);
    const d = pose.dist * (1 + (1 - narrow) * 0.75);
    return out.set(pose.x * d * tanHalf * camera.aspect, pose.y * d * tanHalf, -d);
  }

  function moveProp(rdt, dt, s, camY, camZ, st) {
    const vy = (view.camY - lastCamY) / Math.max(rdt, 1e-3);
    const i = Math.min(Math.floor(u), POSES.keys.length - 2);
    const f = smoothstep(u - i, 0, 1);
    const [p0, p1] = [POSES.keys[i], POSES.keys[i + 1]];
    const [a0, a1] = camera.aspect < 1 ? [POSES.narrow[i], POSES.narrow[i + 1]] : [p0, p1];
    // a tablet shows more water than a phone, so there the camera can hang clear of the waves
    const sunk = camera.aspect < 1 ? smoothstep(camera.aspect, 0.55, 0.7) * -0.16 * (1 - Math.min(1, i + f)) : 0;
    const mixPose = { x: lerp(a0.x, a1.x, f), y: lerp(a0.y, a1.y, f) + sunk, dist: lerp(a0.dist, a1.dist, f) };
    let snap = false;
    let held = 0;
    let flow = 0.12 + Math.min(1.2, Math.max(0, -vy) * 0.12);
    let floorY = -1;
    let size = 1;

    if (drop.stage === 'shutter') {
      // Into the lens. It turns to face us, we go in, the blades snap shut
      // around us; when they open again we are above the sea.
      stage = 1;
      submerged = false;
      snap = true;
      held = 1;
      const k = Math.min(1, drop.s / SHUTTER.push);
      const near = (LENS_R / (tanHalf * Math.hypot(1, camera.aspect))) * 0.96; // here the blades fill the picture
      const d = POSES.studio.dist * (1 + (1 - THREE.MathUtils.clamp(camera.aspect / 1.6, 0.3, 1)) * 0.75);
      const e = k * k * (1.6 - 0.6 * k);
      const dist = d * Math.pow(near / d, e);
      const line = smoothstep(k, 0, 0.72);
      aimQ.copy(shutterFrom).slerp(qa.identity(), line);
      framed(POSES.studio, keyA);
      tmp.copy(LENS).applyQuaternion(aimQ);
      aimAt.set(-tmp.x, -tmp.y, 0).multiplyScalar(line);
      aimAt.x += keyA.x * (1 - line);
      aimAt.y += keyA.y * (1 - line);
      aimAt.z = -dist - lerp(0, tmp.z, line);
    } else if (drop.stage === 'waiting') {
      // hanging by its strap, turning a little, following the visitor's hand
      stage = 1;
      submerged = false;
      snap = true;
      held = 1;
      framed(POSES.studio, aimAt);
      const [px, yaw, ro] = POSES.studio.rot;
      prop.pose([px + (pointer.active ? pointer.y * 7 : 0), yaw + Math.sin(time * 0.32) * 13 + (pointer.active ? pointer.x * 20 : 0), ro + Math.sin(time * 0.5) * 1.6], qa);
      aimQ.copy(prop.body.quaternion).slerp(qa, frames < 3 ? 1 : 1 - Math.exp(-rdt * 3));
    } else if (drop.stage === 'running' && !drop.hit) {
      // let go: it falls first, we go after it
      stage = 0;
      snap = true;
      const lead = 0.5 * 9.81 * (drop.t ** 2 - Math.max(0, drop.t - DROP.hold) ** 2);
      const propY = DROP.height - 0.02 - 0.5 * 9.81 * drop.t ** 2;
      submerged = false;
      size = 1 + Math.min(lead, 6) * 0.5; // the long lens we are watching it through
      // ahead of us in the world, then seen from the lens
      aimAt.set(0, -lead, -POSES.studio.dist - Math.min(lead, 5) * 0.7);
      aimAt.applyQuaternion(qa.copy(camera.quaternion).invert());
      framed(POSES.studio, keyA);
      aimAt.y = Math.max(aimAt.y, aimAt.z * tanHalf * 0.36); // we never lose sight of it
      aimAt.lerp(keyA, Math.max(0, 1 - drop.t / 0.3));
      const k = drop.t;
      qb.setFromEuler(new THREE.Euler(-0.5 * k * k - 0.35 * k, 0.8 * k, 0.65 * k * k));
      aimQ.copy(prop.pose(POSES.studio.rot, qa)).multiply(qb);
      flow = 9.81 * drop.t * 0.45;
      if (propY <= 0) {
        if (!propHit) {
          propHit = true;
          keyA.copy(aimAt).applyQuaternion(camera.quaternion).add(camera.position);
          keyA.y = spectrum.height(keyA.x, keyA.z, time);
          hitAt.copy(keyA);
          if (!plate.ready) splash.emit(keyA, time, 1.5, 3); // only when the footage could not be had
          else {
            const from = drop.t;
            splash.around(keyA, time, (s) => ({ x: camera.position.x, y: dropPose(from + s, KEYS[0]).camY, z: camera.position.z }), window.innerWidth < 700 ? 60 : 130);
          }
          plate.play(time);
          ripples.push(keyA.x, keyA.z, 0.6, -0.05); // the plate carries the real hole and jet; the sea only takes the ring
          foam = 0.68;
          foamR = 0.8;
          foamCenter.set(keyA.x, keyA.z);
          emit('splash');
        }
        submerged = true; // gone under; we are right behind it
      }
    } else {
      stage = 0;
      submerged = true;
      framed(mixPose, aimAt);
      // water holds it back when we move, so it trails and catches up
      aimAt.y += THREE.MathUtils.clamp(-vy * 0.012, -0.12, 0.16);
      prop.pose(p0.rot, qa);
      prop.pose(p1.rot, qb);
      aimQ.copy(qa).slerp(qb, f);
      const calm = 1 - smoothstep(u, 3.6, 3.95);
      qa.setFromEuler(new THREE.Euler(Math.sin(time * 0.41) * 0.1 * calm, Math.sin(time * 0.23 + 1) * 0.2 * calm, Math.sin(time * 0.34 + 2) * 0.09 * calm));
      aimQ.multiply(qa);
      // the seabed: it stops being carried, and rests there under its own weight
      if (u > 3) {
        const rest = 0.0385;
        keyA.copy(aimAt).applyQuaternion(camera.quaternion).add(camera.position);
        const land = smoothstep(u, 3.72, 3.96);
        const floorAt = FLOOR + rest;
        if (land > 0) {
          const portrait = camera.aspect < 1;
          tmp.set(portrait ? 0.09 : 0.4, lerp(keyA.y, floorAt, land), camZ - (portrait ? 0.98 : 1.12));
          keyA.lerp(tmp, land);
        }
        if (keyA.y < floorAt) keyA.y = floorAt;
        floorY = FLOOR - keyA.y;
        aimAt.copy(keyA).sub(camera.position).applyQuaternion(qa.copy(camera.quaternion).invert());
        if (land >= 1) snap = true;
        if (land > 0.9 && !landed) {
          landed = true;
          life.settle?.(keyA.x, keyA.z, time);
          emit('settle');
        }
        if (land < 0.3) landed = false;
      }
      // air trapped in the body works its way out
      trail -= dt;
      if (trail <= 0 && u < 2.4 && !reducedMotion && view.mode !== 'above') {
        trail = drop.stage === 'running' ? 0.012 : 0.5 + Math.random() * 1.6 + u;
        tmp.copy(prop.position);
        tmp.y += 0.035;
        tmp.x += (Math.random() - 0.5) * 0.1;
        bubbles.single(tmp, time, 0.0007 + Math.random() * (drop.stage === 'running' ? 0.004 : 0.0016), 0.05);
      }
    }
    prop.scale = size;
    prop.aim(aimAt, aimQ, Math.min(rdt, 0.05), snap);
    prop.simulate(Math.min(rdt, 0.05), time, flow, held, floorY);
    life.prop.copy(prop.position);
    shafts.material.uniforms.uProp.value.copy(prop.position);
    keep = stage > 0 ? 3 : prop.at.length() + 0.7;
    if (drop.stage === 'running' && !drop.hit) keep = prop.at.length() + 0.6;

    // what lights it
    const pu = prop.uniforms;
    pu.uStage.value = stage;
    pu.uSweep.value = Math.sin(time * 0.27) * 0.6 + (pointer.active && stage > 0 ? pointer.x * 0.7 : 0);
    pu.uWet.value = submerged ? 1 : 0;
    const lamp = 0.42 * smoothstep(u, 0.35, 0.95) + 0.58 * smoothstep(u, 1.3, 2.7); // a photographer's strobe: warm subject, cool water
    pu.uLampOn.value = lamp;
    const dir = pu.uKeyDir.value;
    keyA.copy(LAMP_FROM);
    if (!submerged) {
      dir.copy(sunDir).setY(sunDir.y + 0.12).normalize();
      dir.lerp(tmp.set(-0.72, 0.6, 0.42), stage).normalize();
      pu.uKeyCol.value.setRGB(...lerp3(s.sun.map((v) => v * 1.6), [24, 22.6, 20.5], stage));
      pu.uFill.value.setRGB(0, 0, 0);
    } else {
      // near the surface the sun comes from ahead: keep it, but let it wrap round to our side
      dir.set(lightDir.x - 0.45, lightDir.y, lightDir.z * 0.35 + 0.34).normalize().lerp(keyA, lamp).normalize();
      const sun = [(s.uwUp[0] + s.uwSun[0]) * 17 + 1.2, (s.uwUp[1] + s.uwSun[1]) * 15 + 0.6, (s.uwUp[2] + s.uwSun[2]) * 14 + 0.5];
      const dim = (1 - 0.6 * st) * (u < 1 ? 0.8 : 1);
      pu.uKeyCol.value.setRGB(...lerp3(sun.map((v) => v * dim), [15, 13.4, 11.2], lamp));
      pu.uFill.value.setRGB(...[lerp(0.3, 0.17, lamp), lerp(0.62, 0.21, lamp), lerp(0.68, 0.23, lamp)]);
    }
    splash.uniforms.uTime.value = time;
    splash.uniforms.uLit.value.setRGB(1.25, 1.12, 1.08).multiplyScalar(1 - 0.5 * st);
    splash.uniforms.uDark.value.setRGB(0.16, 0.2, 0.27);
  }

  // The blades: a slow breath while it hangs, a click when asked, and the way in.
  let blink = 9;
  const shutterFrom = new THREE.Quaternion();
  const snapAt = (x) => (x < 0 ? 1 : x < 0.06 ? 1 - x / 0.06 : x < 0.16 ? 0 : smoothstep(x, 0.16, 0.36)); // shut fast, open again
  function moveShutter(rdt) {
    blink += rdt;
    let open = (0.6 + 0.05 * Math.sin(time * 0.6)) * snapAt(blink);
    let across = 2;
    if (drop.stage === 'shutter') {
      const before = drop.s;
      drop.s += rdt;
      open = lerp(0.6, 0.72, smoothstep(drop.s, 0, 0.6)) * (1 - THREE.MathUtils.clamp((drop.s - SHUTTER.shut) / 0.07, 0, 1));
      if (before < SHUTTER.shut && drop.s >= SHUTTER.shut) emit('shutter');
      if (drop.s >= SHUTTER.open) {
        Object.assign(drop, { stage: 'running', t: 0, w: 1, hit: false, skipping: false });
        skyAge = 1e9;
        exposure = KEYS[0].exposure;
        hasPrev = false;
      }
    }
    if (drop.s > 0) {
      const x = drop.s - SHUTTER.open;
      if (drop.stage === 'running') drop.s += rdt;
      if (drop.stage !== 'shutter') across = x < 0.8 ? 1.32 * (1 - (1 - THREE.MathUtils.clamp(x / 0.8, 0, 1)) ** 2.4) : 2;
      if (across >= 1.3 && drop.stage !== 'shutter') drop.s = 0;
    }
    prop.iris.uOpen.value = open;
    film.uniforms.uIris.value = across;
    film.uniforms.uIrisR.value = Math.hypot(1, camera.aspect) * 1.04;
    const near = drop.stage === 'shutter' ? 0.003 : 0.05;
    if (camera.near !== near) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
  }

  let paused = false; // dev only: stop drawing so frames can be timed in isolation
  const perf = { avg: 1 / 60, hold: 3, adaptive: true };
  function govern(rdt) {
    perf.avg += (rdt - perf.avg) * 0.05;
    perf.hold -= rdt;
    if (!perf.adaptive || document.hidden || perf.hold > 0) return;
    if (perf.avg > 1 / 42 && scale > LOOK.minScale) {
      scale = Math.max(LOOK.minScale, scale - 0.15);
      resize();
      perf.hold = 2.5;
    } else if (perf.avg < 1 / 57 && scale < 1) {
      scale = Math.min(1, scale + 0.15);
      resize();
      perf.hold = 5;
    }
  }
  function frame(now) {
    if (paused) {
      last = now;
      requestAnimationFrame(frame);
      return;
    }
    const rdt = THREE.MathUtils.clamp((now - last) / 1000, 0, 0.1); // a frame can be stamped earlier than the one before it
    last = now;
    govern(rdt);
    advance(rdt);
    requestAnimationFrame(frame);
  }
  function advance(rdt) {
    // the speed ramp: time stretches as the camera meets the water, then snaps back
    let ramp = 1;
    if (drop.stage === 'running' && !drop.skipping) {
      const x = drop.t - tf;
      ramp = lerp(1, DROP.slow, smoothstep(x, -0.1, 0.0) * (1 - smoothstep(x, DROP.hold - 0.06, DROP.hold - 0.01)));
    }
    const dt = rdt * speed * ramp;
    time += dt;

    moveShutter(rdt);

    // Scrolling moves you through the water; the deeper you are, the more it resists.
    u += (uTarget - u) * (1 - Math.exp((-rdt * 3.2) / (1 + 1.8 * drownNow)));
    const s = sample(u);

    // The drop overrides the camera until it hands over to the scroll.
    let camY = s.camY;
    let pitch = s.pitch;
    let roll = 0;
    let aerated = 0;
    let fallSpeed = 0;
    if (drop.stage === 'waiting' || drop.stage === 'shutter') {
      const p = dropPose(0, KEYS[0]);
      camY = p.camY;
      pitch = p.pitch;
    } else if (drop.stage === 'running') {
      drop.t += rdt * ramp;
      const p = dropPose(drop.t, KEYS[0]);
      if (p.under && !drop.hit) {
        drop.hit = true;
        impact();
      }
      if (drop.skipping) drop.w = Math.max(0, drop.w - rdt / 0.7);
      const w = drop.w;
      camY = lerp(camY, p.camY, w);
      pitch = lerp(pitch, p.pitch, w);
      roll = p.roll * w;
      aerated = p.aerated * w;
      fallSpeed = p.speed * w;
      if (p.done || w <= 0) {
        drop.stage = 'off';
        emit('landed');
      }
    }

    // Air runs out as you go deeper; imagination takes its place.
    const air = camY < 0 ? THREE.MathUtils.clamp(1 - u / 4, 0, 1) : 1;
    const drownAmt = DROWN[options.drown] ?? 0.5;
    const drown = (1 - air) * drownAmt;
    drownNow = drown;

    // The sun, and where it appears once its light has bent into the water.
    // on narrow screens keep the sun in frame, but off to the right, away from the text column
    const aspectFit = Math.max(0.55, Math.min(1, camera.aspect / 1.6));
    const el = rad(s.el);
    const az = rad(s.az * aspectFit);
    sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const flat = Math.hypot(sunDir.x, sunDir.z) / 1.333;
    lightDir.set(sunDir.x / 1.333, Math.sqrt(1 - flat * flat), sunDir.z / 1.333).normalize();

    // Weather eases toward what was asked for, so the sea has time to build.
    weather.storm += (weatherTarget.storm - weather.storm) * (1 - Math.exp(-rdt / 2.2));
    weather.dir += (weatherTarget.dir - weather.dir) * (1 - Math.exp(-rdt / 2.2));
    const st = weather.storm;
    const wind = lerp(4.2, 19, st);
    const q = (v, n) => Math.round(v * n) / n; // rebuild the spectrum only when it has really changed
    spectrum.set({ wind: q(wind, 20), direction: q(weather.dir, 100), swell: q(lerp(0.55, 1.5, st), 50), chop: lerp(1.0, 1.25, st), foam: q(lerp(0.74, 0.795, st), 100) });
    const day = smoothstep(s.el, 4, 30);
    const su = sky.material.uniforms;
    su.uDay.value = day;
    su.uStorm.value = smoothstep(st, 0.1, 0.8);
    su.uDrift.value = time * (0.004 + 0.012 * st);
    const sunlit = 1 - smoothstep(st, 0.08, 0.62);

    // Near the surface the camera rides the swell, tilting as each wave passes.
    travelled += dt * s.drift;
    const camZ = -travelled;
    const nearSurf = 1 - smoothstep(Math.abs(camY), 0.6, 5 + 7 * st);
    const hAt = (x, z) => spectrum.height(x, z, time);
    const baseY = hAt(0, camZ) * nearSurf;
    const rollSwell = Math.atan((hAt(0.7, camZ) - hAt(-0.7, camZ)) / 1.4) * 57.3 * 0.5 * nearSurf;
    const pitchSwell = Math.atan((hAt(0, camZ - 0.7) - hAt(0, camZ + 0.7)) / 1.4) * 57.3 * 0.4 * nearSurf;

    const SPLIT = 0.5;
    view.mode = camY >= SPLIT ? 'above' : camY <= -SPLIT ? 'under' : 'split';
    const tt = THREE.MathUtils.clamp((camY + SPLIT) / (2 * SPLIT), 0, 1);
    view.line = -1.35 + 2.7 * (1 - tt);
    view.camY = baseY + camY;
    view.aboveY = view.camY + 0.8 * Math.sqrt(1 - tt);
    view.belowY = view.camY - (0.32 + 0.6 * st) * Math.sqrt(tt);
    // Water bends light, so through the lens the underwater half appears lifted
    // to meet the line: what floats is joined to what hangs below it.
    view.lift = Math.atan((view.line - 0.05) * tanHalf) * (1 - smoothstep(Math.abs(view.line), 0.35, 1.2));

    const hh = handheld(time, camY < 0, reducedMotion ? 0 : LOOK.handheld);
    camera.position.set(0, view.camY + hh.y, camZ);
    camera.rotation.set(rad(pitch + hh.pitch + pitchSwell), rad(hh.yaw), rad(roll + hh.roll + rollSwell));
    camera.updateMatrixWorld();
    spectrum.update(time, dt, day > 0.5 ? sunDir : lightDir);
    const raining = smoothstep(st, 0.45, 0.85);
    rain.material.uniforms.uRain.value = raining;
    rain.material.uniforms.uTime.value = time;
    rain.material.uniforms.uWind.value.set(Math.cos(weather.dir), Math.sin(weather.dir)).multiplyScalar(wind * 0.32);
    if (raining > 0.05 && camY > -4) {
      for (let n = raining * dt * 420 + Math.random(); n >= 1; n--)
        ripples.push((Math.random() - 0.5) * 18, camZ - 8 + (Math.random() - 0.5) * 18, 0.09, -0.006 - Math.random() * 0.008);
    }
    moveProp(rdt * ramp, dt, s, camY, camZ, st);
    ripples.update(camera.position.x, camZ - 8, dt);

    // The white water you punched through: bright, bubble-filled, short sight.
    const ww = aerated * 0.85;
    const white = LOOK.whiteWater;
    // Under a storm the water near the surface loses its sun and fills with
    // churned air: greyer, dimmer, shorter sight. A dozen metres down, no change.
    const murk = st * smoothstep(camY, -16, -3);
    const dull = (c, k) => {
      const l = c[0] * 0.21 + c[1] * 0.62 + c[2] * 0.17;
      return lerp3(c, [l * 0.52 * k, l * 0.74 * k, l * 0.76 * k], murk * 0.85);
    };
    const uwUp = lerp3(dull(s.uwUp, 0.85), white.map((v) => v * 1.5), ww);
    const uwSide = lerp3(dull(s.uwSide, 1.0), white, ww);
    const uwDown = lerp3(dull(s.uwDown, 1.0), white.map((v) => v * 0.6), ww);

    const wu = water.material.uniforms;
    wu.uTime.value = time;
    wu.uHs.value = lerp(0.5, 3.4, st);
    wu.uFoamAmt.value = lerp(0.5, 1.1, st);
    wu.uStorm.value = st;
    wu.uWindDir.value.set(Math.cos(weather.dir), Math.sin(weather.dir));
    wu.uCenter.value.set(camera.position.x, camera.position.z);
    wu.uSunDir.value.copy(sunDir);
    wu.uSunColor.value.setRGB(...s.sun).multiplyScalar(sunlit);
    wu.uWaterColor.value.setRGB(...s.water);
    wu.uSssColor.value.setRGB(...s.sss);
    wu.uFogDist.value = lerp(s.fog, 420, st * st);
    wu.uWindow.value = s.window;
    wu.uNear.value = submerged && drop.stage === 'off' ? prop.at.length() + 0.2 : 0; // no trough comes between us and the camera
    wu.uClarity.value = lerp(lerp(s.clarity, 8, murk), 0.9, Math.min(1, aerated * 1.5));
    foam *= Math.exp(-rdt / 7);
    foamR = Math.min(7, foamR + rdt * 2.2 * foam);
    wu.uFoam.value = foam;
    wu.uFoamRadius.value = foamR;
    wu.uFoamCenter.value.copy(foamCenter);
    for (const un of [wu, deep.material.uniforms]) {
      un.uUwUp.value.setRGB(...uwUp);
      un.uUwSide.value.setRGB(...uwSide);
      un.uUwDown.value.setRGB(...uwDown);
      un.uUwSun.value.setRGB(...s.uwSun).multiplyScalar(1 - 0.9 * murk);
      un.uLightDir.value.copy(lightDir);
    }

    const nu = snow.material.uniforms;
    nu.uTime.value = time;
    nu.uColor.value.setRGB(uwUp[0] * 2 + 0.012, uwUp[1] * 2 + 0.018, uwUp[2] * 2 + 0.024).multiplyScalar(s.snow);
    nu.uBio.value = s.bio;

    // The camera's exposure catches up with the light, as a real one does.
    const target = (view.mode === 'under' ? s.uwExposure : s.exposure * (1 + 0.35 * st)) * (1 + 0.04 * drown * Math.sin(time * 0.5));
    exposure = Math.exp(lerp(Math.log(exposure), Math.log(target), 1 - Math.exp(-rdt / LOOK.adapt)));
    renderer.toneMappingExposure = exposure;

    // Crossing the surface.
    if (prevMode && prevMode !== view.mode) {
      if (view.mode === 'under') emit('submerge');
      if (prevMode === 'under') {
        drops = 1; // water streams off the lens
        emit('surface');
      }
    }
    prevMode = view.mode;
    drops *= Math.exp(-rdt * 0.4);

    // Air: breaths let go, and the rush of bubbles when you rise fast.
    const vy = (view.camY - lastCamY) / Math.max(rdt, 1e-3);
    lastCamY = view.camY;
    if (view.mode === 'under' && drop.stage === 'off' && !reducedMotion) {
      puffTimer -= dt;
      if (air > 0.02 && puffTimer <= 0) {
        breathe(air);
        puffTimer = lerp(7, 3.4, air) + Math.random() * 1.5;
      }
      if (air <= 0.02 && !lastBreath) {
        breathe(0); // the last one
        lastBreath = true;
      }
      if (air > 0.1) lastBreath = false;
      if (vy > 3) {
        const n = Math.min(6, Math.floor((vy - 3) * rdt * 25 + Math.random()));
        for (let i = 0; i < n; i++) {
          tmp.set((Math.random() - 0.5) * 4, view.camY + 2 + Math.random() * 4, camZ - 0.5 - Math.random() * 3);
          bubbles.single(tmp, time, 0.001 + Math.random() * 0.004, 0.1);
        }
      }
    }
    bubbles.flush();

    if (view.mode !== 'above') life.update(time, camera, camY, dt, pointer);
    wordsOn = options.words === 'on';
    const fit = THREE.MathUtils.clamp(camera.aspect / 1.6, 0.35, 1);
    // on portrait screens the text fills the width, so the words would sit on top of it
    words.update(time, camera, pointer, wordsOn && view.mode !== 'above' && camera.aspect > 1, fit);

    // The camera's processing.
    const lens = LENSES[options.lens] || LENSES.clean;
    const grade = GRADES[options.grade] || GRADES.film;
    const fu = film.uniforms;
    bloom.strength = s.bloom;
    const warm = [1.25, 0.72, 0.5]; // halation: the warm glow film gets around bright edges
    bloom.bloomTintColors.forEach((c, i) => {
      const k = lens.halation * (i / 4);
      c.set(lerp(1, warm[0], k), lerp(1, warm[1], k), lerp(1, warm[2], k));
    });
    fu.uTime.value = time;
    fu.uGrain.value = LOOK.grain;
    fu.uVignette.value = LOOK.vignette;
    fu.uTint.value.set(...s.tint);
    fu.uSat.value = s.sat;
    fu.uDistort.value = lens.distort;
    fu.uCA.value = lens.ca;
    fu.uSoft.value = lens.soft;
    fu.uFocusSlip.value = aerated * 1.2; // only the white water of the hit takes the focus away
    fu.uLift.value.set(...grade.lift);
    fu.uGamma.value.set(...grade.gamma);
    fu.uGain.value.set(...grade.gain);
    fu.uContrast.value = grade.contrast;
    fu.uGradeSat.value = grade.sat;
    fu.uShade.value.set(...lerp3([1, 1, 1], s.shade, grade.tone));
    fu.uLight.value.set(...lerp3([1, 1, 1], s.light, grade.tone));
    // the camera's place in the picture
    tmp.copy(prop.at);
    const sw = Math.max(-tmp.z, 0.1) * tanHalf * 2;
    fu.uSubject.value.set(tmp.x / sw, tmp.y / sw, 0.36, stage > 0 || drop.stage !== 'off' ? 0 : 1);
    // a slow heartbeat, felt only in the deepest water
    const heartAmt = smoothstep(u, 2.4, 3.4) * drownAmt * (camY < 0 ? 1 : 0) * (reducedMotion ? 0 : 1);
    const beat = (time * 52) / 60;
    const f = beat - Math.floor(beat);
    const pulse = Math.exp(-((f / 0.06) ** 2)) + 0.6 * Math.exp(-(((f - 0.2) / 0.06) ** 2));
    if (Math.floor(beat) !== lastBeat) {
      lastBeat = Math.floor(beat);
      if (heartAmt > 0.05) emit('beat', heartAmt);
    }
    fu.uHeart.value = pulse * heartAmt;
    fu.uClose.value = drown * 0.8;
    const ray = s.rays * LOOK.rays * (1 - aerated) ** 2 * sunlit;
    shafts.material.uniforms.uShaft.value.setRGB(...(day > 0.5 ? LOOK.rayColor : LOOK.dawnRay)).multiplyScalar(ray);
    shaftsOn = ray > 0.002;

    // Re-capture the sky when the light changes, and now and then for cloud drift.
    const key = u.toFixed(3);
    skyAge += dt;
    if (key !== lastKey || skyAge > 0.5) {
      captureSky();
      lastKey = key;
      skyAge = 0;
    }

    const cu = oceanPass.material.uniforms;
    curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    cu.uInvVP.value.copy(curVP).invert();
    cu.uPrevVP.value.copy(hasPrev ? prevVP : curVP);
    cu.uBlur.value = reducedMotion ? 0 : LOOK.shutter / Math.max(rdt, 1 / 240);
    cu.uKeep.value = keep;
    cu.uDof.value = s.dof * (1 - stage);
    cu.uClip.value.set(camera.near, camera.far);
    cu.uDeepA.value.setRGB(...uwSide);
    cu.uDeepB.value.setRGB(...uwDown);
    cu.uSplit.value = view.mode === 'split' ? 1 : 0;
    cu.uLine.value = view.line;
    cu.uTime.value = time;
    cu.uDrops.value = view.mode === 'under' ? 0 : drops;
    cu.uStorm.value = st;
    cu.uAir.value = aerated;
    cu.uAirColor.value.setRGB(uwUp[0] * 1.5 + 0.4, uwUp[1] * 1.2 + 0.47, uwUp[2] * 1.1 + 0.51).multiplyScalar(1 - 0.35 * st);
    cu.uLens.value.set(camera.position.x, camZ - 0.35);
    cu.tMid.value = spectrum.uniforms.uDisp.value[1];
    cu.tFine.value = spectrum.uniforms.uDisp.value[2];
    cu.tLace.value = spectrum.uniforms.uCaustic.value;

    if (plate.playing) {
      if (drop.stage !== 'running') plate.stop();
      else plate.update(time, camera, hitAt, sunDir, 1 - 0.5 * st);
    }
    composer.render(rdt);
    prevVP.copy(curVP);
    hasPrev = true;

    const under = camY < 0;
    state = {
      ...s,
      camY,
      mode: view.mode,
      under,
      depth: under ? (drop.stage === 'running' ? Math.max(-camY, 0) : Math.max(s.depth, -camY)) : 0,
      zone: under ? (s.zone === KEYS[0].zone ? KEYS[1].zone : s.zone) : KEYS[0].zone,
      air,
      imagination: 1 - air,
      drown,
      fallSpeed,
      dropStage: drop.stage,
    };

    if (++frames === 3) Promise.allSettled([prop.ready, sky.ready]).then(() => {
      skyAge = 1e9; // let the water mirror the sky that has just arrived
      readyResolve();
    });
  }

  return {
    ready,
    onLoad: (f) => prop.onProgress(f),
    propReady: prop.ready,
    start() {
      last = performance.now();
      requestAnimationFrame(frame);
    },
    setProgress(v) {
      if (Number.isFinite(v)) uTarget = Math.max(0, v); // a page measured before it has a size gives nonsense
    },
    // cursor position in screen space (-1..1): fish keep away from it, and under water it trails air
    setPointer(x, y, active = true) {
      const moved = Math.hypot(x - pointer.x, y - pointer.y) > 0.01;
      const dx = x - pointer.x;
      Object.assign(pointer, { x, y, active });
      // at the surface, the cursor is a hand trailing in the water
      if (active && moved && touchSea(x, y, tmp)) {
        ripples.push(tmp.x, tmp.z, 0.16, -Math.min(0.02, 0.004 + Math.hypot(dx) * 0.12));
      }
      if (active && moved && view.mode === 'under' && time - lastTrail > 0.09 && !reducedMotion) {
        lastTrail = time;
        bubbles.single(rayPoint(x, y, 0.9 + Math.random() * 0.6, tmp), time, 0.0006 + Math.random() * 0.0016, 0.05);
      }
    },
    // a click under water lets out a little air
    puffAt(x, y) {
      if (touchSea(x, y, tmp)) {
        ripples.push(tmp.x, tmp.z, 0.4, -0.2); // a stone's throw: rings spread out across the swell
        emit('touch');
        return;
      }
      if (view.mode !== 'under' || reducedMotion) return;
      bubbles.puff(rayPoint(x, y, 1.1, tmp), time, 9, 0.8);
      emit('puff', 9);
    },
    // the splash footage, fetched while the loader is up
    loadSplash() {
      return plate.load();
    },
    startDrop() {
      plate.load();
      propHit = false;
      shutterFrom.copy(drop.stage === 'waiting' ? prop.body.quaternion : prop.pose(POSES.studio.rot, qa));
      Object.assign(drop, { stage: 'shutter', s: 0, t: 0, w: 1, hit: false, skipping: false });
    },
    // the shutter fires once, where it hangs
    click() {
      if (drop.stage !== 'waiting') return;
      blink = 0;
      emit('shutter');
    },
    // jump to a moment in the drop (for checking it frame by frame)
    seekDrop(t) {
      propHit = false;
      Object.assign(drop, { stage: 'running', t, w: 1, hit: false, skipping: false });
    },
    skipDrop(immediate = false) {
      if (drop.stage === 'off' || drop.stage === 'shutter') return;
      if (immediate || drop.stage === 'waiting') {
        drop.stage = 'off';
        emit('landed');
      } else drop.skipping = true;
    },
    get dropRunning() {
      return drop.stage === 'running' || drop.stage === 'shutter';
    },
    // storm 0..1 (calm to gale); dir in radians, the way the wind blows
    setWeather(o, immediate = false) {
      Object.assign(weatherTarget, o);
      if (immediate) Object.assign(weather, weatherTarget);
    },
    get weather() {
      return weather;
    },
    setOptions(o) {
      Object.assign(options, o);
    },
    on(name, fn) {
      (listeners[name] ||= []).push(fn);
    },
    get state() {
      return state;
    },
    set paused(v) {
      paused = v;
    },
    // dev: stop the clock and move it by hand, to look at one exact moment
    stepBy(seconds) {
      paused = true;
      for (let i = Math.max(1, Math.round(seconds * 60)); i--; ) advance(1 / 60);
    },
    // dev: turn the resolution governor off (the hidden preview pane runs at a few frames a second)
    set adaptive(v) {
      perf.adaptive = v;
      if (!v && scale !== 1) {
        scale = 1;
        resize();
      }
    },
    get resolutionScale() {
      return scale;
    },
    debug: { hitAt, plate, spectrum, ripples, prop, splash, shafts, rain, renderer, composer, bloom, film, oceanPass, cubeTarget, water, sky, deep, snow, life, bubbles, words, camera, view },
  };
}
