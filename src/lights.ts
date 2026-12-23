import * as THREE from 'three';
import { volume } from './ansi.ts';
import { MAX_LIGHTS } from './light-glsl.ts';
import { Voxels } from './voxels.ts';

const [WIDE, TALL] = [112, 32];

export class Light {
  readonly position = new THREE.Vector3();
  readonly color = new THREE.Color();
  radius: number;
  power = 1;
  shadow = true;

  constructor(color: THREE.ColorRepresentation, radius: number, at?: THREE.Vector3) {
    this.color.set(color);
    this.radius = radius;
    if (at) this.position.copy(at);
  }
}

export class Lighting {
  readonly lights = new Set<Light>();
  private readonly actors = volume(WIDE, TALL, WIDE);
  private readonly corner = new THREE.Vector3();
  private readonly nobody = volume(1, 1, 1);
  readonly uniforms = {
    uKeyDir: { value: new THREE.Vector3(-0.5, 0.75, 0.42).normalize() },
    uKeyCol: { value: new THREE.Color(0.35, 0.4, 0.62) },
    uAmbient: { value: new THREE.Color(0.05, 0.045, 0.07) },
    uLightPos: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4(0, 0, 0, 1)) },
    uLightCol: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
    uLightCount: { value: 0 },
    uFocus: { value: new THREE.Vector3() },
    uFog: { value: new THREE.Vector2(1e5, 2e5) },
    uHaze: { value: new THREE.Color(0, 0, 0) },
    uCut: { value: new THREE.Vector4() },
    uTime: { value: 0 },
    uWorld: { value: this.nobody as THREE.Data3DTexture },
    uActors: { value: this.actors },
    uActorsAt: { value: this.corner },
  };

  add(light: Light) {
    this.lights.add(light);
    return light;
  }

  set solid(texture: THREE.Data3DTexture | undefined) {
    this.uniforms.uWorld.value = texture ?? this.nobody;
  }

  update(focus: THREE.Vector3) {
    const { uLightPos, uLightCol, uLightCount, uFocus } = this.uniforms;
    uFocus.value.copy(focus);
    const near = [...this.lights].filter((l) => l.power > 0.01).map((l) => ({ l, far: l.position.distanceTo(focus) - l.radius * 3 })).sort((a, b) => a.far - b.far).slice(0, MAX_LIGHTS);
    near.forEach(({ l }, i) => {
      uLightPos.value[i].set(l.position.x, l.position.y, l.position.z, l.radius);
      uLightCol.value[i].set(l.color.r * l.power, l.color.g * l.power, l.color.b * l.power, l.shadow ? 1 : 0);
    });
    uLightCount.value = near.length;
  }

  stamp(scene: THREE.Object3D, focus: THREE.Vector3) {
    const data = this.actors.image.data as Uint8Array;
    data.fill(0);
    const { corner } = this;
    corner.set(Math.floor(focus.x / 2) - WIDE / 2, 0, Math.floor(focus.z / 2) - WIDE / 2);
    const visit = (node: THREE.Object3D) => {
      if (!node.visible) return;
      if (node instanceof Voxels && node.casts && !node.terrain && node.form > 0.6 && !node.burst) {
        const e = node.matrixWorld.elements;
        const far = node.model.radius * node.matrixWorld.getMaxScaleOnAxis();
        if (Math.abs(e[12] - focus.x) < WIDE + far && Math.abs(e[14] - focus.z) < WIDE + far) {
          const p = node.model.silhouette();
          for (let i = 0; i < p.length; i += 3) {
            const x = Math.floor((e[0] * p[i] + e[4] * p[i + 1] + e[8] * p[i + 2] + e[12]) / 2) - corner.x;
            const y = Math.floor((e[1] * p[i] + e[5] * p[i + 1] + e[9] * p[i + 2] + e[13]) / 2);
            const z = Math.floor((e[2] * p[i] + e[6] * p[i + 1] + e[10] * p[i + 2] + e[14]) / 2) - corner.z;
            if (x >= 0 && y >= 0 && z >= 0 && x < WIDE && y < TALL && z < WIDE) data[(z * TALL + y) * WIDE + x] = 1;
          }
        }
      }
      for (const child of node.children) visit(child);
    };
    visit(scene);
    this.actors.needsUpdate = true;
  }
}
