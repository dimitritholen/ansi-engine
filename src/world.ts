import * as THREE from 'three';
import { volume } from './ansi.ts';
import { VoxelGrid, VoxelModel, type Vec3 } from './model.ts';
import { Voxels } from './voxels.ts';

const CHUNK = 32;

export interface Loose {
  x: number;
  y: number;
  z: number;
  color: number;
}

export interface Piece {
  model: VoxelModel;
  at: THREE.Vector3;
}

const noise = (x: number, y: number, z: number) => ((Math.imul(x * 73856093 ^ y * 19349663 ^ z * 83492791, 0x9e3779b1) >>> 16) & 255) / 255;

export class World extends THREE.Group {
  readonly grid: VoxelGrid;
  readonly solid: THREE.Data3DTexture;
  floor: number;
  private readonly chunks: { model: VoxelModel; dirty: boolean }[] = [];
  private readonly across: number;

  constructor(size: Vec3, floor = 8) {
    super();
    if (size.some((n, i) => n % (i === 1 ? 2 : CHUNK)) || size[1] > 64) throw new Error('A world is a multiple of 32 wide and deep, and at most 64 high');
    this.grid = new VoxelGrid(size);
    this.floor = floor;
    this.solid = volume(size[0] / 2, size[2] / 2, size[1] / 2);
    this.across = size[0] / CHUNK;
  }

  build() {
    const [w, h, d] = this.grid.size;
    for (let z = 0; z < d; z += CHUNK) for (let x = 0; x < w; x += CHUNK) {
      const model = new VoxelModel(this.grid, [x, 0, z], { from: [x, 0, z], to: [x + CHUNK, h, z + CHUNK], ground: true });
      const node = new Voxels(model);
      node.terrain = true;
      this.chunks.push({ model, dirty: false });
      this.add(node);
    }
    this.shade(0, 0, 0, w, h, d);
    return this;
  }

  private shade(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const [w, h, d] = this.grid.size;
    const { data } = this.grid;
    const out = this.solid.image.data as Uint8Array;
    const [hw, hd] = [w / 2, d / 2];
    for (let y = Math.max(y0 >> 1, 0); y < Math.min((y1 + 1) >> 1, h / 2); y++) for (let z = Math.max(z0 >> 1, 0); z < Math.min((z1 + 1) >> 1, hd); z++) for (let x = Math.max(x0 >> 1, 0); x < Math.min((x1 + 1) >> 1, hw); x++) {
      const i = (y * 2 * d + z * 2) * w + x * 2;
      const up = w * d;
      let n = 0;
      for (const j of [i, i + 1, i + w, i + w + 1]) n += (data[j] ? 1 : 0) + (data[j + up] ? 1 : 0);
      out[(y * hd + z) * hw + x] = n >= 4 ? 1 : 0;
    }
    this.solid.needsUpdate = true;
  }

  private touch(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const [w, , d] = this.grid.size;
    for (let cz = Math.max(Math.floor((z0 - 5) / CHUNK), 0); cz <= Math.min(Math.floor((z1 + 5) / CHUNK), d / CHUNK - 1); cz++) {
      for (let cx = Math.max(Math.floor((x0 - 5) / CHUNK), 0); cx <= Math.min(Math.floor((x1 + 5) / CHUNK), w / CHUNK - 1); cx++) this.chunks[cz * this.across + cx].dirty = true;
    }
    this.shade(x0, y0, z0, x1, y1, z1);
  }

  refresh(budget = 4) {
    const start = performance.now();
    for (const chunk of this.chunks) {
      if (!chunk.dirty) continue;
      if (performance.now() - start > budget) return;
      chunk.model.build();
      chunk.dirty = false;
    }
  }

  at(x: number, y: number, z: number) {
    return this.grid.get(Math.floor(x), Math.floor(y), Math.floor(z));
  }

  private overlap(x: number, y: number, z: number, radius: number, height: number, most = Infinity) {
    const [w, , d] = this.grid.size;
    if (x < radius || z < radius || x > w - radius || z > d - radius) return Infinity;
    let hits = 0;
    for (let up = 0; ; up = Math.min(up + 3, height)) {
      if (this.at(x, y + up, z)) hits++;
      for (let i = 0; i < 8; i++) if (this.at(x + Math.cos((i * Math.PI) / 4) * radius, y + up, z + Math.sin((i * Math.PI) / 4) * radius)) hits++;
      if (up >= height || hits > most) return hits;
    }
  }

  blocked(x: number, y: number, z: number, radius: number, height: number) {
    return this.overlap(x, y, z, radius, height, 0) > 0;
  }

  ground(x: number, z: number, from: number) {
    for (let y = Math.min(Math.floor(from), this.grid.size[1] - 1); y >= 0; y--) if (this.at(x, y, z)) return y + 1;
    return 0;
  }

  move(at: THREE.Vector3, dx: number, dz: number, radius: number, height: number, step = 6) {
    const inside = this.overlap(at.x, at.y + step, at.z, radius, height - step);
    const free = (x: number, z: number) => this.at(x, 0, z) > 0 && this.overlap(x, at.y + step, z, radius, height - step, inside) <= inside;
    const slide = (x: number, z: number) => {
      if (free(at.x + x, at.z + z)) {
        at.x += x;
        at.z += z;
        return true;
      }
      for (let aside = 1; aside <= radius; aside++) for (const side of [aside, -aside]) {
        const [sx, sz] = x ? [0, side] : [side, 0];
        if (!free(at.x + sx, at.z + sz) || !free(at.x + x + sx, at.z + z + sz)) continue;
        const pace = Math.min(Math.abs(x + z) / aside, 1);
        if (!free(at.x + sx * pace, at.z + sz * pace)) continue;
        at.x += sx * pace;
        at.z += sz * pace;
        return true;
      }
      return false;
    };
    const across = dx !== 0 && slide(dx, 0);
    const along = dz !== 0 && slide(0, dz);
    return across || along;
  }

  sees(a: THREE.Vector3, b: THREE.Vector3) {
    const far = a.distanceTo(b);
    for (let t = 2; t < far; t += 2) if (this.at(a.x + ((b.x - a.x) * t) / far, a.y + ((b.y - a.y) * t) / far, a.z + ((b.z - a.z) * t) / far)) return false;
    return true;
  }

  carve(at: THREE.Vector3, radius: number, { bottom = this.floor - 3, char = 0 } = {}) {
    const { grid } = this;
    const loose: Loose[] = [];
    const reach = Math.ceil(radius * 1.15) + 2;
    const [cx, cy, cz] = [Math.floor(at.x), Math.floor(at.y), Math.floor(at.z)];
    const [y0, y1] = [Math.max(cy - reach, bottom), Math.min(cy + reach, grid.size[1] - 1)];
    for (let y = y0; y <= y1; y++) for (let z = cz - reach; z <= cz + reach; z++) for (let x = cx - reach; x <= cx + reach; x++) {
      const color = grid.get(x, y, z);
      if (!color) continue;
      const far = Math.hypot(x - at.x, y - at.y, z - at.z) - radius * (0.85 + 0.3 * noise(x >> 1, y >> 1, z >> 1));
      if (far <= 0) {
        grid.set(x, y, z, 0);
        loose.push({ x, y, z, color });
      } else if (char && far < 2.4 && noise(x, y, z) > 0.35) grid.set(x, y, z, char);
    }
    for (let pass = 0; pass < 3; pass++) {
      const rags: Loose[] = [];
      for (let y = Math.max(y0, this.floor); y <= y1; y++) for (let z = cz - reach; z <= cz + reach; z++) for (let x = cx - reach; x <= cx + reach; x++) {
        const color = grid.get(x, y, z);
        if (!color || Math.hypot(x - at.x, y - at.y, z - at.z) > radius * 1.15 + 2) continue;
        let near = -1;
        for (let b = y - 1; b <= y + 1; b++) for (let c = z - 1; c <= z + 1; c++) for (let a = x - 1; a <= x + 1; a++) if (grid.get(a, b, c)) near++;
        if (near < 10) rags.push({ x, y, z, color });
      }
      for (const { x, y, z } of rags) grid.set(x, y, z, 0);
      loose.push(...rags);
    }
    if (loose.length) this.touch(cx - reach, y0, cz - reach, cx + reach, y1 + 1, cz + reach);
    return loose;
  }

  collapse(at: THREE.Vector3, reach = 40, crumb = 14): { pieces: Piece[]; loose: Loose[] } {
    const { grid: { size: [w, h, d], data, palette }, floor } = this;
    const [x0, z0] = [Math.max(Math.floor(at.x) - reach, 0), Math.max(Math.floor(at.z) - reach, 0)];
    const [x1, z1] = [Math.min(Math.floor(at.x) + reach, w), Math.min(Math.floor(at.z) + reach, d)];
    const [bw, bh, bd] = [x1 - x0 + 2, h - floor + 2, z1 - z0 + 2];
    const layer = bw * bd;
    const open = new Uint8Array(layer * bh);
    const queue = new Int32Array(layer * bh);
    const steps = [1, -1, bw, -bw, layer, -layer];
    const world = (i: number): Vec3 => {
      const rest = i % layer;
      return [(rest % bw) - 1 + x0, Math.floor(i / layer) - 1 + floor, Math.floor(rest / bw) - 1 + z0];
    };
    for (let y = 1; y < bh - 1; y++) for (let z = 1; z < bd - 1; z++) {
      const start = ((y - 1 + floor) * d + z - 1 + z0) * w + x0;
      const row = (y * bd + z) * bw + 1;
      for (let x = 0; x < x1 - x0; x++) if (data[start + x]) open[row + x] = 1;
    }
    let tail = 0;
    const push = (i: number) => {
      if (!open[i]) return;
      open[i] = 0;
      queue[tail++] = i;
    };
    const flood = (head: number) => {
      for (let next = head; next < tail; next++) for (let k = 0; k < 6; k++) push(queue[next] + steps[k]);
    };
    for (let z = 1; z < bd - 1; z++) for (let x = 1; x < bw - 1; x++) if (data[((floor - 1) * d + z - 1 + z0) * w + x - 1 + x0]) push(layer + z * bw + x);
    flood(0);
    const pieces: Piece[] = [];
    const loose: Loose[] = [];
    const release = (cells: Vec3[]) => {
      const low = [0, 1, 2].map((n) => cells.reduce((m, c) => Math.min(m, c[n]), Infinity));
      const high = [0, 1, 2].map((n) => cells.reduce((m, c) => Math.max(m, c[n] + 1), 0));
      const small = cells.length < crumb;
      const part = small ? undefined : new VoxelGrid(high.map((v, n) => v - low[n]) as Vec3, palette);
      for (const [x, y, z] of cells) {
        const at = (y * d + z) * w + x;
        if (part) part.set(x - low[0], y - low[1], z - low[2], data[at]);
        else loose.push({ x, y, z, color: data[at] });
        data[at] = 0;
        if (x >= x0 && x < x1 && z >= z0 && z < z1) open[((y - floor + 1) * bd + z - z0 + 1) * bw + x - x0 + 1] = 0;
      }
      this.touch(low[0], low[1], low[2], high[0], high[1], high[2]);
      if (part) pieces.push({ model: new VoxelModel(part, part.size.map((n) => -n / 2) as Vec3), at: new THREE.Vector3(...low.map((v, n) => (v + high[n]) / 2)) });
    };
    const edge = (i: number) => {
      if (!open[i]) return;
      const start = tail;
      push(i);
      flood(start);
      const cells = this.hanging(world(i));
      if (cells) release(cells);
    };
    for (let y = 1; y < bh - 1; y++) {
      for (let x = 1; x < bw - 1; x++) for (const z of [1, bd - 2]) edge((y * bd + z) * bw + x);
      for (let z = 1; z < bd - 1; z++) for (const x of [1, bw - 2]) edge((y * bd + z) * bw + x);
    }
    for (let i = open.indexOf(1); i >= 0; i = open.indexOf(1, i)) {
      const start = tail;
      push(i);
      flood(start);
      release(Array.from(queue.subarray(start, tail), world));
    }
    return { pieces, loose };
  }

  private hanging([x, y, z]: Vec3, most = 60000): Vec3[] | undefined {
    const { grid: { size: [w, h, d], data }, floor } = this;
    const layer = w * d;
    const seen = new Set<number>();
    const stack: number[] = [];
    const visit = (i: number) => {
      if (!data[i] || seen.has(i)) return;
      seen.add(i);
      stack.push(i);
    };
    visit((y * d + z) * w + x);
    while (stack.length) {
      const i = stack.pop()!;
      if (i < (floor + 1) * layer && data[i - layer]) return;
      if (seen.size > most) return;
      const [a, c] = [i % w, Math.floor((i % layer) / w)];
      if (i + layer < h * layer) visit(i + layer);
      if (a > 0) visit(i - 1);
      if (a < w - 1) visit(i + 1);
      if (c > 0) visit(i - w);
      if (c < d - 1) visit(i + w);
      if (i >= (floor + 1) * layer) visit(i - layer);
    }
    return Array.from(seen, (i) => [i % w, Math.floor(i / layer), Math.floor((i % layer) / w)]);
  }
}
