import * as THREE from 'three';
import { VGA_FONT } from './font.ts';
import { buildLut, channels, LUT_SIZE, matchVga, toLinear, type Palette } from './palette.ts';

export const FONT = Uint8Array.from(atob(VGA_FONT), (c) => c.charCodeAt(0));

export function bytes(data: Uint8Array<ArrayBuffer>, width: number, height: number, format: THREE.PixelFormat, internal: THREE.PixelFormatGPU) {
  const t = new THREE.DataTexture(data, width, height, format, THREE.UnsignedByteType);
  t.internalFormat = internal;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

export function volume(w: number, h: number, d: number) {
  const t = new THREE.Data3DTexture(new Uint8Array(w * h * d), w, h, d);
  t.format = THREE.RedIntegerFormat;
  t.type = THREE.UnsignedByteType;
  t.internalFormat = 'R8UI';
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

export class Ansi {
  lut!: Uint8Array<ArrayBuffer>;
  palette!: Palette;
  private readonly cube = new THREE.Data3DTexture(null, LUT_SIZE, LUT_SIZE, LUT_SIZE);
  readonly uniforms = {
    uLut: { value: this.cube },
    uFont: { value: bytes(FONT, 16, 256, THREE.RedIntegerFormat, 'R8UI') },
    uVga: { value: Array.from({ length: 16 }, () => new THREE.Vector3()) },
    uInk: { value: new Array<number>(16).fill(0) },
  };

  constructor(palette: Palette) {
    this.cube.format = THREE.RGBAIntegerFormat;
    this.cube.type = THREE.UnsignedByteType;
    this.cube.internalFormat = 'RGBA8UI';
    this.use(palette);
  }

  use(palette: Palette) {
    this.palette = palette;
    this.lut = buildLut(palette);
    this.cube.image.data = this.lut;
    this.cube.needsUpdate = true;
    palette.colors.forEach((hex, i) => this.uniforms.uVga.value[i].fromArray(channels(hex).map(toLinear)));
    this.uniforms.uInk.value = matchVga(palette);
  }
}

export const ANSI_GLSL = /* glsl */ `
precision highp float;
precision highp int;
precision highp usampler3D;
precision highp usampler2D;
uniform usampler3D uLut;
uniform usampler2D uFont;
uniform vec3 uVga[16];
uniform int uInk[16];

vec3 encodeSrgb(vec3 c) {
  c = max(c, 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

uvec3 quantize(vec3 linear) {
  ivec3 i = ivec3(clamp(encodeSrgb(linear), 0.0, 0.9999) * 32.0);
  return texelFetch(uLut, i.bgr, 0).rgb;
}

float shadeBit(ivec2 p, uint shade) {
  if (shade == 0u) return 0.0;
  if (shade >= 4u) return 1.0;
  int x = p.x & 3, y = p.y & 1;
  if (shade == 1u) return float(y == 0 ? x == 0 : x == 2);
  if (shade == 2u) return float(((p.x + p.y) & 1) == 0);
  return float(!(y == 0 ? x == 1 : x == 3));
}

bool glyphBit(int code, ivec2 px) {
  return ((texelFetch(uFont, ivec2(px.y, code), 0).r >> uint(7 - px.x)) & 1u) == 1u;
}
`;

export const DITHER_GLSL = /* glsl */ `
float dither(vec2 uv, uint shade) {
  if (shade == 0u) return 0.0;
  if (shade == 4u) return 1.0;
  float average = float(shade) * 0.25;
  float footprint = max(length(dFdx(uv)), length(dFdy(uv)));
  float n = footprint * 8.0 < 0.62 ? 8.0 : footprint * 4.0 < 0.7 ? 4.0 : 2.0;
  float w = footprint * n;
  if (w > 1.25) return average;
  vec2 t = uv * n - 0.5;
  vec2 f = clamp((fract(t) - 0.5) / max(w, 1e-4) + 0.5, 0.0, 1.0);
  ivec2 i = ivec2(floor(t));
  float bits = mix(
    mix(shadeBit(i, shade), shadeBit(i + ivec2(1, 0), shade), f.x),
    mix(shadeBit(i + ivec2(0, 1), shade), shadeBit(i + ivec2(1, 1), shade), f.x), f.y);
  return mix(bits, average, smoothstep(0.75, 1.25, w));
}

vec3 cellColor(uvec3 cell, vec2 uv) {
  return mix(uVga[cell.y], uVga[cell.x], dither(uv, cell.z));
}
`;
