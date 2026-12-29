// Rain, as a camera sees it: each drop falls about 17 cm while the shutter is
// open, so it is a short faint streak, slanted by the wind.
import * as THREE from 'three';

export function createRain() {
  const n = 5200;
  const pos = new Float32Array(n * 6);
  const end = new Float32Array(n * 2);
  let s = 77;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < n; i++) {
    const p = [r(), r(), r()];
    pos.set([...p, ...p], i * 6);
    end.set([0, 1], i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('end', new THREE.BufferAttribute(end, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uRain: { value: 0 }, uWind: { value: new THREE.Vector2() }, uLight: { value: new THREE.Color(0.55, 0.58, 0.6) } },
    vertexShader: /* glsl */ `
      attribute float end;
      uniform float uTime;
      uniform vec2 uWind;
      varying float vA;
      void main() {
        vec3 box = vec3(16.0, 9.0, 16.0);
        vec3 v = vec3(uWind.x, -8.2, uWind.y);
        vec3 p = mod(position * box + v * uTime - cameraPosition, box) - box * 0.5;
        float d = length(p);
        p += cameraPosition + v * (end / 48.0);
        vA = smoothstep(0.6, 2.0, d) * smoothstep(8.0, 4.0, d) * (0.4 + 0.6 * end);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uRain;
      uniform vec3 uLight;
      varying float vA;
      void main() { gl_FragColor = vec4(uLight, vA * uRain * 0.95); }
    `,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.LineSegments(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
