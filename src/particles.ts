import * as THREE from 'three';
import { ANSI_GLSL, type Ansi } from './ansi.ts';
import { encode } from './cp437.ts';

export interface Spark {
  at: THREE.Vector3;
  speed?: THREE.Vector3;
  pull?: number;
  life?: number;
  glyph?: string;
  size?: [number, number];
  colors?: [number, number, number, number];
  glow?: number;
  shift?: number;
}

const NAMES = ['aFrom', 'aSpeed', 'aLook', 'aRamp'];
const still = new THREE.Vector3();

export class Glyphs extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  private next = 0;
  private readonly clock: { value: number };
  private readonly room: number;

  constructor(ansi: Ansi, clock: { value: number }, room = 3000) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const name of NAMES) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(room * 4).fill(name === 'aFrom' ? -1e6 : 0), 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = room;
    super(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...ansi.uniforms, uTime: clock },
      vertexShader: /* glsl */ `
        in vec4 aFrom, aSpeed, aLook, aRamp;
        uniform float uTime;
        out vec2 vUv; flat out int vGlyph; flat out int vColor; flat out float vGlow;
        void main() {
          float t = uTime - aFrom.w, age = t / max(aSpeed.w, 0.01);
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          if (age < 0.0 || age >= 1.0) return;
          vColor = int(aRamp[int(age * 3.999)]);
          vGlow = fract(aLook.w) * 10.0 * (1.0 - age);
          vGlyph = int(aLook.x);
          vUv = position.xy;
          float s = mix(aLook.y, aLook.z, age);
          vec3 world = aFrom.xyz + aSpeed.xyz * t;
          float pull = floor(aLook.w / 64.0) - 512.0, shift = mod(floor(aLook.w), 64.0) - 32.0;
          world.y += pull * t * t * 0.5;
          vec4 view = viewMatrix * vec4(world, 1.0);
          view.xy += (position.xy - 0.5 + vec2(shift * 0.5, 0.0)) * vec2(s, s * 2.0);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `${ANSI_GLSL} in vec2 vUv; flat in int vGlyph; flat in int vColor; flat in float vGlow; out vec4 fragColor;
        void main() {
          ivec2 px = clamp(ivec2(vUv.x * 8.0, (1.0 - vUv.y) * 16.0), ivec2(0), ivec2(7, 15));
          if (!glyphBit(vGlyph, px)) discard;
          fragColor = vec4(uVga[uInk[vColor]] * (1.0 + vGlow), 1.0);
        }`,
    }));
    this.clock = clock;
    this.room = room;
    this.frustumCulled = false;
  }

  emit({ at, speed = still, pull = 0, life = 1, glyph = '*', size = [2, 2], colors = [15, 14, 12, 4], glow = 0, shift = 0 }: Spark) {
    const i = (this.next++ % this.room) * 4;
    const values = [
      [at.x, at.y, at.z, this.clock.value], [speed.x, speed.y, speed.z, life],
      [encode(glyph)[0], size[0], size[1], (Math.round(pull) + 512) * 64 + Math.round(shift * 2) + 32 + Math.min(glow, 9) / 10], colors,
    ];
    NAMES.forEach((name, n) => {
      const attribute = this.geometry.attributes[name] as THREE.InstancedBufferAttribute;
      attribute.array.set(values[n], i);
      attribute.needsUpdate = true;
    });
  }

  say(at: THREE.Vector3, text: string, color: number, size = 3) {
    [...text].forEach((glyph, i) => this.emit({ at, glyph, speed: new THREE.Vector3(0, 16, 0), pull: -14, life: 0.9, size: [size, size], colors: [15, color, color, color], glow: 1, shift: (i - (text.length - 1) / 2) * 2 }));
  }
}
