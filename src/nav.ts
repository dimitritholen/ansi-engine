import * as THREE from 'three';
import type { World } from './world.ts';

const CELL = 8;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class FlowField {
  private readonly wide: number;
  private readonly deep: number;
  private readonly cost: Uint16Array;
  private readonly open: Uint8Array;
  private readonly world: World;

  constructor(world: World) {
    this.world = world;
    this.wide = world.grid.size[0] / CELL;
    this.deep = world.grid.size[2] / CELL;
    this.cost = new Uint16Array(this.wide * this.deep);
    this.open = new Uint8Array(this.wide * this.deep);
    this.scan();
  }

  scan(at?: THREE.Vector3, reach = 0) {
    const { world, wide, deep } = this;
    const span = (middle: number, most: number) => (at ? [Math.max(Math.floor((middle - reach) / CELL), 0), Math.min(Math.ceil((middle + reach) / CELL), most)] : [0, most]);
    const [x0, x1] = span(at?.x ?? 0, wide);
    const [z0, z1] = span(at?.z ?? 0, deep);
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const [cx, cz] = [(x + 0.5) * CELL, (z + 0.5) * CELL];
      this.open[z * wide + x] = !world.at(cx, world.floor - 4, cz) || world.blocked(cx, world.floor + 5, cz, 3, 12) ? 0 : 1;
    }
  }

  aim(at: THREE.Vector3) {
    const { cost, open, wide, deep } = this;
    cost.fill(65535);
    const start = Math.floor(at.z / CELL) * wide + Math.floor(at.x / CELL);
    if (start < 0 || start >= cost.length) return;
    const queue = [start];
    cost[start] = 0;
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head];
      const [x, z] = [i % wide, Math.floor(i / wide)];
      for (const [dx, dz] of AROUND.slice(0, 4)) {
        const [nx, nz] = [x + dx, z + dz];
        const j = nz * wide + nx;
        if (nx < 0 || nz < 0 || nx >= wide || nz >= deep || !open[j] || cost[j] < 65535) continue;
        cost[j] = cost[i] + 1;
        queue.push(j);
      }
    }
  }

  distance(at: THREE.Vector3) {
    return (this.cost[Math.floor(at.z / CELL) * this.wide + Math.floor(at.x / CELL)] ?? 65535) * CELL;
  }

  steer(at: THREE.Vector3, out: THREE.Vector3) {
    const { cost, wide } = this;
    const [x, z] = [Math.floor(at.x / CELL), Math.floor(at.z / CELL)];
    let best = cost[z * wide + x] ?? 65535;
    out.set(0, 0, 0);
    for (const [dx, dz] of AROUND) {
      if (dx && dz && (cost[z * wide + x + dx] === 65535 || cost[(z + dz) * wide + x] === 65535)) continue;
      const c = cost[(z + dz) * wide + x + dx] ?? 65535;
      if (c >= best) continue;
      best = c;
      out.set((x + dx + 0.5) * CELL - at.x, 0, (z + dz + 0.5) * CELL - at.z);
    }
    return out.normalize();
  }
}
