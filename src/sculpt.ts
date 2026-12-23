import { FONT } from './ansi.ts';
import { encode } from './cp437.ts';
import { VoxelGrid, VoxelModel, type Vec3 } from './model.ts';

export type Shape = (x: number, y: number, z: number) => number;
export type Ink = number | ((x: number, y: number, z: number) => number);

export const ball = ([cx, cy, cz]: Vec3, r: number | Vec3): Shape => {
  const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
  const least = Math.min(rx, ry, rz);
  return (x, y, z) => (Math.hypot((x - cx) / rx, (y - cy) / ry, (z - cz) / rz) - 1) * least;
};

export const box = ([cx, cy, cz]: Vec3, [hx, hy, hz]: Vec3, round = 0): Shape => (x, y, z) => {
  const [a, b, c] = [Math.abs(x - cx) - hx + round, Math.abs(y - cy) - hy + round, Math.abs(z - cz) - hz + round];
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - round;
};

export const limb = (a: Vec3, b: Vec3, ra: number, rb = ra): Shape => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const long = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
  return (x, y, z) => {
    const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
    const t = Math.min(Math.max((px * d[0] + py * d[1] + pz * d[2]) / long, 0), 1);
    return Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - (ra + (rb - ra) * t);
  };
};

export const curve = (points: Vec3[], ra: number, rb = ra): Shape => {
  const parts = points.slice(1).map((p, i) => {
    const at = (k: number) => ra + ((rb - ra) * k) / (points.length - 1);
    return limb(points[i], p, at(i), at(i + 1));
  });
  return (x, y, z) => Math.min(...parts.map((part) => part(x, y, z)));
};

export const cylinder = ([cx, cy, cz]: Vec3, r: number, h: number): Shape => (x, y, z) => Math.max(Math.hypot(x - cx, z - cz) - r, Math.abs(y - cy) - h);

export const mirror = (shape: Shape): Shape => (x, y, z) => shape(Math.abs(x), y, z);
export const both = (a: Shape, b: Shape): Shape => (x, y, z) => Math.max(a(x, y, z), b(x, y, z));
export const without = (a: Shape, b: Shape): Shape => (x, y, z) => Math.max(a(x, y, z), -b(x, y, z));

export class Sculpt {
  readonly grid: VoxelGrid;
  private readonly distance: Float32Array;
  private readonly low: Vec3;

  constructor(low: Vec3, high: Vec3) {
    this.low = low;
    this.grid = new VoxelGrid([high[0] - low[0], high[1] - low[1], high[2] - low[2]]);
    this.distance = new Float32Array(this.grid.data.length).fill(1e3);
  }

  private each(visit: (i: number, x: number, y: number, z: number) => void) {
    const [w, h, d] = this.grid.size;
    const [lx, ly, lz] = this.low;
    for (let y = 0, i = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++, i++) visit(i, x + lx + 0.5, y + ly + 0.5, z + lz + 0.5);
    return this;
  }

  private ink(ink: Ink, glow: number) {
    if (typeof ink === 'number') {
      const color = this.grid.color(ink, glow);
      return () => color;
    }
    return (x: number, y: number, z: number) => this.grid.color(ink(x, y, z), glow);
  }

  add(shape: Shape, ink: Ink, { glow = 0, blend = 0 } = {}) {
    const color = this.ink(ink, glow);
    const { data } = this.grid;
    return this.each((i, x, y, z) => {
      const [a, b] = [this.distance[i], shape(x, y, z)];
      const k = blend ? Math.max(blend - Math.abs(a - b), 0) / blend : 0;
      const d = Math.min(a, b) - k * k * blend * 0.25;
      this.distance[i] = d;
      if (d <= 0 && (b <= a || !data[i])) data[i] = color(x, y, z);
    });
  }

  cut(shape: Shape) {
    return this.each((i, x, y, z) => {
      const d = -shape(x, y, z);
      if (d <= this.distance[i]) return;
      this.distance[i] = d;
      if (d > 0) this.grid.data[i] = 0;
    });
  }

  paint(shape: Shape, ink: Ink, glow = 0) {
    const color = this.ink(ink, glow);
    const { data } = this.grid;
    return this.each((i, x, y, z) => {
      if (data[i] && shape(x, y, z) <= 0) data[i] = color(x, y, z);
    });
  }

  model() {
    return new VoxelModel(this.grid, this.low);
  }
}

export function lettering(text: string, color: number, { depth = 2, glow = 0, size = 1 } = {}) {
  const codes = encode(text);
  const grid = new VoxelGrid([codes.length * 8 * size, 16 * size, depth]);
  const ink = grid.color(color, glow);
  codes.forEach((code, n) => {
    for (let row = 0; row < 16; row++) for (let col = 0; col < 8; col++) {
      if (!((FONT[code * 16 + row] >> (7 - col)) & 1)) continue;
      const [x, y] = [(n * 8 + col) * size, (15 - row) * size];
      grid.box(x, y, 0, x + size, y + size, depth, ink);
    }
  });
  return new VoxelModel(grid, [-codes.length * 4 * size, 0, -depth / 2]);
}
