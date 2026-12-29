// Light shafts, found rather than painted: walk along each line of sight and
// ask, at every step, how strongly the ripples overhead focused the sun there.
// Because they come from the same water, they waver exactly as it does.
import * as THREE from 'three';

export function createShafts(shared, spectrum) {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...shared, ...spectrum.uniforms, uShaft: { value: new THREE.Color() }, uProp: { value: new THREE.Vector3(0, 99, 0) } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = (projectionMatrix * viewMatrix * vec4(position * 1000.0 + cameraPosition, 1.0)).xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uCaustic;
      uniform float uCausticL, uClarity, uTime;
      uniform vec3 uLightDir, uShaft, uProp;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float reach = min(26.0, d.y > 0.02 ? max(-cameraPosition.y, 0.05) / d.y : 26.0);
        // spread the steps differently for every pixel and frame, so they never line up into bands
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588 * floor(fract(uTime) * 60.0), vec2(0.06711056, 0.00583715))));
        float sum = 0.0;
        const float STEPS = 36.0;
        for (float i = 0.0; i < STEPS; i++) {
          float f = (i + jitter) / STEPS;
          float t = 0.4 + reach * f * f;
          vec3 p = cameraPosition + d * t;
          float depth = max(-p.y, 0.0);
          vec2 s = p.xz + uLightDir.xz / uLightDir.y * depth; // where this light came through the surface
          float lod = min(2.4 + t * 0.12 + depth * 0.1, 5.0);
          float a = textureLod(uCaustic, s / (uCausticL * 1.9), lod).r;
          float b = textureLod(uCaustic, s.yx / (uCausticL * 5.3) + 0.31, lod).r;
          float beam = max(a * b - 0.6, 0.0);
          // anything hanging in the light leaves a dark shaft beneath it
          vec3 q = uProp - p;
          float along = dot(q, uLightDir);
          if (along > 0.0) beam *= smoothstep(0.05, 0.13 + along * 0.05, length(q - uLightDir * along) );
          sum += beam * exp(-t * 1.3 / uClarity - depth * 0.05) * (2.0 * f * reach / STEPS);
        }
        // water scatters light mostly forward, so shafts show best toward the sun
        float g = dot(d, uLightDir);
        float phase = 0.16 + 1.1 * pow(max(g, 0.0), 5.0);
        gl_FragColor = vec4(uShaft * sum * phase * 0.16, 1.0);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}
