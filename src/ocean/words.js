// Ideas drifting in the deep: a few words from the craft, hanging in the
// water like plankton. Lit by the water in the twilight zone, glowing on
// their own in the dark below. Hovering one makes it brighter.
import * as THREE from 'three';
import { UNDERWATER_GLSL } from './water.js';

const H = 0.3; // metres tall
const FONT = 'italic 400 104px "EB Garamond", Georgia, serif';

function bake(word) {
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = FONT;
  const w = Math.ceil(measure.measureText(word).width + 80);
  const h = 160;
  const make = (blur) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    if (blur) {
      // a soft copy for when the word is out of focus: draw only its blurred shadow
      ctx.shadowColor = '#fff';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetX = 4000;
      ctx.fillText(word, w / 2 - 4000, h / 2);
    } else {
      ctx.fillText(word, w / 2, h / 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    return t;
  };
  return { sharp: make(false), soft: make(true), aspect: w / h };
}

export function createWords(shared, list) {
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(1, 1);
  const items = [];

  const build = () => {
    list.forEach((word, i) => {
      const { sharp, soft, aspect } = bake(word);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          ...shared,
          tSharp: { value: sharp },
          tSoft: { value: soft },
          uGlow: { value: 0 },
          uBio: { value: 0 },
          uFocus: { value: 7 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorld;
          void main() {
            vUv = uv;
            vec4 w = modelMatrix * vec4(position, 1.0);
            vWorld = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }
        `,
        fragmentShader: /* glsl */ `
          ${UNDERWATER_GLSL}
          uniform sampler2D tSharp, tSoft;
          uniform float uGlow, uBio, uFocus, uClarity;
          varying vec2 vUv;
          varying vec3 vWorld;
          void main() {
            float d = distance(cameraPosition, vWorld);
            float defocus = clamp(abs(d - uFocus) / d * 2.2, 0.0, 1.0);
            float a = mix(texture2D(tSharp, vUv).a, texture2D(tSoft, vUv).a * 0.75, defocus);
            // pale and lit by the water higher up; a faint glow of its own in the dark
            vec3 tone = mix(uUwUp * 3.5 + 0.012, vec3(0.28, 0.82, 1.0) * 0.32, uBio);
            gl_FragColor = vec4(tone * a * (0.55 + 1.1 * uGlow) * exp(-d / uClarity * 0.7), 1.0);
          }
        `,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set(H * aspect, H, 1);
      mesh.frustumCulled = false;
      group.add(mesh);
      const n = Math.max(list.length - 1, 1);
      items.push({
        mesh,
        y: -16 - (i / n) * 80, // spread through the twilight and midnight zones
        x: 1.8 + ((i * 0.618) % 1) * 2.4,
        z: -6.5 - (i % 3) * 1.6,
        phase: i * 1.7,
        glow: 0,
      });
    });
  };
  // the words need the real typeface, so wait for it
  (document.fonts?.load(FONT) ?? Promise.resolve()).then(build, build);

  const ndc = new THREE.Vector3();
  return {
    group,
    update(time, camera, pointer, on, fit) {
      group.visible = on;
      if (!on) return;
      for (const it of items) {
        const m = it.mesh;
        m.position.set(
          it.x * fit + Math.sin(time * 0.11 + it.phase) * 0.3,
          it.y + Math.sin(time * 0.2 + it.phase) * 0.25,
          camera.position.z + it.z,
        );
        m.quaternion.copy(camera.quaternion);
        // hovering a word brings it up
        ndc.copy(m.position).project(camera);
        const near =
          pointer.active && ndc.z < 1 && Math.hypot((ndc.x - pointer.x) * camera.aspect, ndc.y - pointer.y) < 0.14;
        it.glow += ((near ? 1 : 0) - it.glow) * 0.08;
        m.material.uniforms.uGlow.value = it.glow;
        m.material.uniforms.uBio.value = Math.min(Math.max((-it.y - 40) / 40, 0), 1);
      }
    },
  };
}
