// The blades of the lens. The same drawing is used twice: small, inside the
// lens of the camera on the loading page, and then across the whole picture
// once we have gone into that lens and the shutter opens on the sea.
import * as THREE from 'three';

export const IRIS_GLSL = /* glsl */ `
  const float BLADES = 9.0;
  // p: position in the lens (1 = the rim). open: 0 shut, 1 fully open.
  // Returns the metal of the blades, and in w how much of the hole they cover.
  vec4 iris(vec2 p, float open, float px) {
    float hole = open * 0.98 - 0.012; // shut, the blades overlap a little
    float turn = 0.5 + open * 0.75; // they swing round as they open
    float r = length(p);
    float cover = 0.0, best = 0.0, under = 0.0, id = 0.0, edge = 0.0;
    for (float k = 0.0; k < BLADES; k++) {
      float a = turn + k * 6.2831853 / BLADES, b = a + 6.2831853 / BLADES;
      vec2 da = vec2(cos(a), sin(a)), db = vec2(cos(b), sin(b));
      // each blade has a slightly bowed inner edge
      float ta = dot(p, vec2(-da.y, da.x)), tb = dot(p, vec2(-db.y, db.x));
      float fa = dot(p, da) - hole + 0.13 * ta * ta * (0.25 + open);
      float fb = dot(p, db) - hole + 0.13 * tb * tb * (0.25 + open);
      cover = max(cover, smoothstep(-px, px, fa));
      // the blade on top here: it reaches this point, and the next one does not
      float top = smoothstep(-px, px, fa) * (1.0 - smoothstep(-px, px, fb));
      if (top > best) { best = top; id = k; edge = fa; under = -fb; }
    }
    float a = turn + (id + 0.5) * 6.2831853 / BLADES;
    // brushed, blackened steel: a long soft gleam that jumps from blade to blade
    float da = atan(p.y, p.x) - a;
    float ang = a - 2.2 + atan(sin(da), cos(da)) * 0.18;
    float gleam = pow(0.5 + 0.5 * cos(ang), 5.0) + 0.32 * pow(0.5 + 0.5 * cos(ang + 2.7), 9.0);
    vec2 g = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
    float brush = fract(sin(floor(g.x * 420.0) * 91.7 + id * 17.0) * 4375.5);
    vec3 c = vec3(0.012, 0.0135, 0.016) + vec3(0.115, 0.12, 0.13) * gleam * (0.86 + 0.14 * brush);
    c *= 0.3 + 0.7 * smoothstep(0.0, 0.16, under); // the shadow of the blade lying over it
    c += vec3(0.2, 0.21, 0.23) * (0.15 + gleam) * smoothstep(0.012 + px, 0.0, abs(edge - 0.006)); // its ground edge
    c *= 1.0 - 0.75 * smoothstep(0.55, 1.05, r); // the barrel shades the rim
    return vec4(c, cover);
  }
`;

// The disc that sits behind the front glass.
export function createIris(radius) {
  const uniforms = { uOpen: { value: 0.6 }, uShow: { value: 1 } };
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 64),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${IRIS_GLSL}
        uniform float uOpen, uShow;
        varying vec2 vP;
        void main() {
          vec4 c = iris(vP, uOpen, max(fwidth(vP.x), fwidth(vP.y)));
          if (c.a * uShow < 0.02) discard;
          gl_FragColor = vec4(c.rgb * 1.6, c.a * uShow);
        }`,
      transparent: true,
    }),
  );
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
