export const fragmentShader = /* glsl */ `
uniform float uTransition;

varying float vRandom;
varying float vAlpha;

const vec3 TEAL = vec3(0.392, 0.882, 0.843);

void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  if (d > 0.5) discard;

  float gray = 0.15 + vRandom * 0.25;
  vec3 grayColor = vec3(gray);
  vec3 color = mix(grayColor, TEAL, uTransition);

  float core = smoothstep(0.5, 0.05, d);
  float glow = smoothstep(0.5, 0.2, d) * 0.4;
  float alpha = (core + glow) * vAlpha;

  gl_FragColor = vec4(color, alpha);
}
`;
