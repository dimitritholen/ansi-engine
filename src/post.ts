import * as THREE from 'three';
import { ANSI_GLSL, type Ansi } from './ansi.ts';
import type { TextLayer } from './text.ts';

const screenVertex = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const downFragment = /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uFirst;
in vec2 vUv;
out vec4 fragColor;
vec3 take(vec2 o) {
  vec3 c = min(texture(uSource, vUv + o * uTexel).rgb, vec3(12.0));
  float peak = max(c.r, max(c.g, c.b));
  return uFirst > 0.5 ? c * (0.06 + smoothstep(1.02, 1.9, peak)) : c;
}
void main() {
  vec3 c = take(vec2(0.0)) * 4.0 + take(vec2(-1.0)) + take(vec2(1.0)) + take(vec2(1.0, -1.0)) + take(vec2(-1.0, 1.0));
  fragColor = vec4(c / 8.0, 1.0);
}
`;

const upFragment = /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec3 c = texture(uSource, vUv + vec2(-2.0, 0.0) * uTexel).rgb + texture(uSource, vUv + vec2(2.0, 0.0) * uTexel).rgb
    + texture(uSource, vUv + vec2(0.0, 2.0) * uTexel).rgb + texture(uSource, vUv + vec2(0.0, -2.0) * uTexel).rgb
    + 2.0 * (texture(uSource, vUv + vec2(-1.0, 1.0) * uTexel).rgb + texture(uSource, vUv + vec2(1.0, 1.0) * uTexel).rgb
    + texture(uSource, vUv + vec2(1.0, -1.0) * uTexel).rgb + texture(uSource, vUv + vec2(-1.0, -1.0) * uTexel).rgb);
  fragColor = vec4(c / 12.0, 1.0);
}
`;

const finalFragment = /* glsl */ `
${ANSI_GLSL}
uniform sampler2D uSource, uBloomMap;
uniform usampler2D uText;
uniform vec2 uSize, uShock;
uniform vec3 uTint;
uniform float uTime, uBloom, uCurve, uScan, uVignette, uSplit, uFlat, uFade, uShockSize, uShockPower, uScale;
in vec2 vUv;
out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 textMode(ivec2 px, ivec2 block) {
  vec3 sum = vec3(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 at = (vec2(block) + (vec2(x, y) + 0.5) / 4.0) * 8.0 * uScale;
    vec2 uv = vec2(at.x, uSize.y - at.y) / uSize;
    vec3 c = texture(uSource, uv).rgb + texture(uBloomMap, uv).rgb * uBloom * 0.18;
    sum += min(c, vec3(1.4));
  }
  uvec3 cell = quantize(pow(sum / 16.0, vec3(1.12)) * 1.45);
  return mix(uVga[cell.y], uVga[cell.x], shadeBit(px, cell.z));
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float aspect = uSize.x / uSize.y;
  vec2 bent = p * (1.0 + uCurve * vec2(p.y * p.y, p.x * p.x));
  vec2 fromShock = (p - uShock) * vec2(aspect, 1.0);
  float ring = exp(-pow((length(fromShock) - uShockSize) * 5.0, 2.0)) * uShockPower;
  vec2 pushed = bent - normalize(fromShock + 1e-4) / vec2(aspect, 1.0) * ring * 0.1;
  vec2 uv = pushed * 0.5 + 0.5;
  vec2 split = p * dot(p, p) * (uSplit + ring * 0.02);
  vec3 color = vec3(texture(uSource, uv - split).r, texture(uSource, uv).g, texture(uSource, uv + split).b);
  color += texture(uBloomMap, uv).rgb * uBloom;

  vec2 still = bent * 0.5 + 0.5;
  ivec2 px = ivec2(vec2(still.x, 1.0 - still.y) * uSize / uScale);
  ivec2 at = ivec2(px.x >> 3, px.y >> 4);
  if (uFlat > 0.0) {
    vec2 middle = (vec2(at) * vec2(8.0, 16.0) * uScale / uSize - 0.5) * vec2(aspect, 1.0);
    float order = hash(vec2(at)) * 0.35 + length(middle) * 0.62;
    float gone = 1.0 - uFlat * 1.4;
    if (order > gone) {
      color = textMode(px & 7, px >> 3);
      if (order < gone + 0.05 && uFlat < 1.0) color = uVga[uInk[11]] * 1.6;
    }
  }
  float dark = 1.0 - clamp((uFade * 1.4 - hash(vec2(at)) * 0.4) * 1.2, 0.0, 1.0);
  color *= floor(dark * 4.0 + 0.5) / 4.0;
  color *= uTint;
  color *= 1.0 - uVignette * smoothstep(0.35, 1.5, dot(p, p) * 0.75);
  uvec4 cell = texelFetch(uText, at, 0);
  if (cell.a > 0u) {
    bool lit = glyphBit(int(cell.r), ivec2(px.x & 7, px.y & 15));
    if (lit) color = uVga[uInk[cell.g]];
    else if (cell.a > 1u) color = uVga[uInk[cell.b]];
    else {
      bool shade = false;
      ivec2 back = px - 1;
      uvec4 other = texelFetch(uText, ivec2(back.x >> 3, back.y >> 4), 0);
      if (other.a == 1u && glyphBit(int(other.r), ivec2(back.x & 7, back.y & 15))) shade = true;
      if (shade) color = vec3(0.0);
    }
  }
  float line = 0.5 + 0.5 * cos(still.y * uSize.y / max(uScale * 2.0, 3.0) * 6.2831853);
  color *= 1.0 - uScan * line * (1.0 - 0.45 * clamp(dot(color, vec3(0.3, 0.6, 0.1)), 0.0, 1.0));
  vec2 edge = smoothstep(vec2(0.0), vec2(0.004), still) * smoothstep(vec2(0.0), vec2(0.004), 1.0 - still);
  color *= mix(1.0, edge.x * edge.y, step(0.0001, uCurve));
  vec3 result = encodeSrgb(min(color, vec3(1.0)));
  fragColor = vec4(result + (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.014, 1.0);
}
`;

const triangle = new THREE.BufferGeometry();
triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

class ScreenPass {
  readonly material: THREE.ShaderMaterial;
  private readonly scene = new THREE.Scene();
  private static readonly camera = new THREE.Camera();

  constructor(fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
    this.material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: screenVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    const mesh = new THREE.Mesh(triangle, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, ScreenPass.camera);
  }
}

const LEVELS = 6;

const createTarget = (samples: number, depthBuffer: boolean) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

export class Post {
  readonly look = {
    uSource: { value: null as THREE.Texture | null }, uBloomMap: { value: null as THREE.Texture | null }, uText: { value: null as THREE.Texture | null }, uSize: { value: new THREE.Vector2() },
    uTime: { value: 0 }, uScale: { value: 2 }, uBloom: { value: 0.8 }, uCurve: { value: 0 }, uScan: { value: 0.12 }, uVignette: { value: 0.4 }, uSplit: { value: 0.0006 },
    uFlat: { value: 0 }, uFade: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) },
    uShock: { value: new THREE.Vector2() }, uShockSize: { value: 0 }, uShockPower: { value: 0 },
  };
  private readonly target = createTarget(4, true);
  private readonly mips = Array.from({ length: LEVELS }, () => createTarget(0, false));
  private readonly down = new ScreenPass(downFragment, { uSource: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  private readonly up = new ScreenPass(upFragment, { uSource: { value: null }, uTexel: { value: new THREE.Vector2() } });
  private readonly final: ScreenPass;

  constructor(ansi: Ansi) {
    this.up.material.blending = THREE.AdditiveBlending;
    this.final = new ScreenPass(finalFragment, { ...ansi.uniforms, ...this.look });
  }

  resize(width: number, height: number) {
    this.target.setSize(width, height);
    this.mips.forEach((mip, i) => mip.setSize(Math.max(width >> (i + 1), 2), Math.max(height >> (i + 1), 2)));
    this.look.uSize.value.set(width, height);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, text: TextLayer) {
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, camera);
    let source = this.target;
    this.mips.forEach((mip, i) => {
      const u = this.down.material.uniforms;
      u.uSource.value = source.texture;
      u.uTexel.value.set(1 / source.width, 1 / source.height);
      u.uFirst.value = i === 0 ? 1 : 0;
      this.down.render(renderer, mip);
      source = mip;
    });
    for (let i = LEVELS - 1; i > 0; i--) {
      const u = this.up.material.uniforms;
      u.uSource.value = this.mips[i].texture;
      u.uTexel.value.set(0.5 / this.mips[i].width, 0.5 / this.mips[i].height);
      this.up.render(renderer, this.mips[i - 1]);
    }
    this.look.uSource.value = this.target.texture;
    this.look.uBloomMap.value = this.mips[0].texture;
    this.look.uText.value = text.texture;
    this.look.uScale.value = text.scale;
    this.final.render(renderer, null);
  }
}
