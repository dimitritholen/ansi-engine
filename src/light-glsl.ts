export const MAX_LIGHTS = 16;

export const LIGHT_GLSL = /* glsl */ `
uniform vec3 uKeyDir, uKeyCol, uAmbient, uFocus, uHaze, uActorsAt;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec4 uLightCol[${MAX_LIGHTS}];
uniform int uLightCount;
uniform vec2 uFog;
uniform vec4 uCut;
uniform float uTime;
uniform usampler3D uWorld;
uniform usampler3D uActors;

float reaches(vec3 from, vec3 to, bool actors) {
  vec3 p = from * 0.5, d = to * 0.5 - p;
  float far = length(d);
  d /= max(far, 1e-4);
  ivec3 cell = ivec3(floor(p)), stride = ivec3(sign(d)), room = textureSize(uWorld, 0).xzy, shift = ivec3(uActorsAt), crew = textureSize(uActors, 0);
  vec3 inv = 1.0 / max(abs(d), vec3(1e-4));
  vec3 next = (mix(p - floor(p), 1.0 - (p - floor(p)), step(0.0, d))) * inv;
  for (int i = 0; i < 72; i++) {
    float t = min(next.x, min(next.y, next.z));
    if (t > far - 0.6) return 1.0;
    if (next.x <= t) { next.x += inv.x; cell.x += stride.x; }
    else if (next.y <= t) { next.y += inv.y; cell.y += stride.y; }
    else { next.z += inv.z; cell.z += stride.z; }
    if (cell.y >= 32 && stride.y >= 0) return 1.0;
    if (all(greaterThanEqual(cell, ivec3(0))) && all(lessThan(cell, room)) && texelFetch(uWorld, cell.xzy, 0).r > 0u) return 0.0;
    if (!actors) continue;
    ivec3 a = cell - shift;
    if (all(greaterThanEqual(a, ivec3(0))) && all(lessThan(a, crew)) && texelFetch(uActors, a, 0).r > 0u) return 0.0;
  }
  return 1.0;
}

vec3 illuminate(vec3 p, vec3 face, vec3 n, float ao, bool ground, float random) {
  vec3 from = p + face * 1.7;
  float open = mix(ao * ao, ao, 0.4);
  vec3 light = uAmbient * ao;
  float key = max(dot(n, uKeyDir), 0.0);
  if (key > 0.0 && dot(uKeyCol, vec3(1.0)) > 0.0) light += uKeyCol * key * open * reaches(from, from + uKeyDir * 130.0, ground);
  vec3 jitter = (vec3(random, fract(random * 31.7), fract(random * 77.3)) - 0.5) * 3.0;
  for (int i = 0; i < uLightCount; i++) {
    vec3 d = uLightPos[i].xyz - p;
    float r = length(d), q = r / uLightPos[i].w;
    if (q > 4.0) continue;
    float w = clamp(dot(d / max(r, 0.001), n) * 0.8 + 0.2, 0.0, 1.0) * (1.0 - smoothstep(2.4, 4.0, q)) / (1.0 + q * q);
    if (w < 0.004) continue;
    float lit = uLightCol[i].w > 0.5 ? reaches(from, uLightPos[i].xyz + jitter, ground) : 1.0;
    light += uLightCol[i].rgb * w * (0.25 + 0.75 * open) * mix(0.06, 1.0, lit);
  }
  return light;
}

float fogAt(vec3 p) {
  return 1.0 - smoothstep(uFog.x, uFog.y, distance(p.xz, uFocus.xz));
}
`;
