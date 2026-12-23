import * as THREE from 'three';
import { mesh } from './mesher.ts';

export type Vec3 = [number, number, number];

export class VoxelGrid {
  readonly data: Uint8Array<ArrayBuffer>;
  readonly size: Vec3;
  readonly palette: Uint8Array<ArrayBuffer>;
  private used = 1;
  private readonly known = new Map<string, number>();

  constructor(size: Vec3, palette = new Uint8Array(1024), data = new Uint8Array(size[0] * size[1] * size[2])) {
    this.size = size;
    this.palette = palette;
    this.data = data;
  }

  color(hex: number, glow = 0) {
    const key = hex + ':' + glow;
    const known = this.known.get(key);
    if (known) return known;
    if (this.used > 255) throw new Error('A voxel grid holds at most 255 colours');
    this.palette.set([hex >> 16, (hex >> 8) & 255, hex & 255, Math.round(glow * 255)], this.used * 4);
    this.known.set(key, this.used);
    return this.used++;
  }

  index(x: number, y: number, z: number) {
    return (y * this.size[2] + z) * this.size[0] + x;
  }

  inside(x: number, y: number, z: number) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.size[0] && y < this.size[1] && z < this.size[2];
  }

  get(x: number, y: number, z: number) {
    return this.inside(x, y, z) ? this.data[this.index(x, y, z)] : 0;
  }

  set(x: number, y: number, z: number, color: number) {
    if (this.inside(x, y, z)) this.data[this.index(x, y, z)] = color;
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number | ((x: number, y: number, z: number) => number)) {
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) this.set(x, y, z, typeof color === 'number' ? color : color(x, y, z));
  }
}

export class VoxelModel {
  faces = new Uint32Array(0);
  groups: number[] = [];
  version = 0;
  radius = 0;
  readonly center = new THREE.Vector3();
  readonly grid: VoxelGrid;
  readonly origin: THREE.Vector3;
  readonly from: Vec3;
  readonly to: Vec3;
  private readonly ground: boolean;
  private points?: Float32Array;

  constructor(grid: VoxelGrid, origin: Vec3 = [0, 0, 0], region: { from?: Vec3; to?: Vec3; ground?: boolean } = {}) {
    this.grid = grid;
    this.origin = new THREE.Vector3(...origin);
    this.from = region.from ?? [0, 0, 0];
    this.to = region.to ?? grid.size;
    this.ground = region.ground ?? false;
    this.build();
  }

  build() {
    const { from, to } = this;
    ({ faces: this.faces, groups: this.groups } = mesh(this.grid, from, to, this.ground));
    const half = [0, 1, 2].map((i) => (to[i] - from[i]) / 2);
    this.radius = Math.hypot(...half);
    this.center.set(half[0], half[1], half[2]).add(this.origin);
    this.points = undefined;
    this.version++;
  }

  silhouette() {
    if (this.points) return this.points;
    const found = new Map<number, Vec3>();
    for (let i = 0; i < this.faces.length; i += 2) {
      const f = this.faces[i];
      const [x, y, z] = [f & 511, (f >> 9) & 511, (f >> 18) & 511];
      found.set(((x >> 1) << 16) | ((y >> 1) << 8) | (z >> 1), [x, y, z]);
    }
    const { origin } = this;
    return (this.points = Float32Array.from([...found.values()].flatMap(([x, y, z]) => [x + 0.5 + origin.x, y + 0.5 + origin.y, z + 0.5 + origin.z])));
  }
}
