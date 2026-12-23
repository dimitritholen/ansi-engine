import * as THREE from 'three';
import { VoxelGrid, VoxelModel } from './model.ts';
import { Swarm, Voxels } from './voxels.ts';
import type { Loose, Piece, World } from './world.ts';

interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  glow: number;
  life: number;
  spin: number;
}

const crumb = () => {
  const grid = new VoxelGrid([1, 1, 1]);
  grid.set(0, 0, 0, grid.color(0xffffff, 1));
  return new VoxelModel(grid, [-0.5, -0.5, -0.5]);
};

export class Debris extends THREE.Group {
  onland?: (piece: Voxels) => void;
  private readonly bits: Bit[] = [];
  private readonly swarm: Swarm;
  private readonly falling: { node: Voxels; speed: number; spin: THREE.Vector3 }[] = [];
  private readonly pose = new THREE.Matrix4();
  private readonly turn = new THREE.Euler();
  private readonly world: World;
  private readonly room: number;

  constructor(world: World, room = 6000) {
    super();
    this.world = world;
    this.room = room;
    this.swarm = new Swarm(crumb(), room);
    this.add(this.swarm);
  }

  throw(loose: Loose[], from: THREE.Vector3, force = 50, most = 900, palette = this.world.grid.palette) {
    const keep = Math.min(most / Math.max(loose.length, 1), 1);
    for (const { x, y, z, color } of loose) {
      if (Math.random() > keep) continue;
      if (this.bits.length >= this.room) this.bits.shift();
      const [dx, dy, dz] = [x - from.x, y - from.y, z - from.z];
      const push = (force * (0.4 + Math.random())) / (Math.hypot(dx, dy, dz) + 2);
      const c = color * 4;
      const linear = (v: number) => (v / 255) ** 2.2;
      this.bits.push({
        x: x + 0.5, y: y + 0.5, z: z + 0.5, vx: dx * push + (Math.random() - 0.5) * 14, vy: Math.abs(dy) * push * 0.6 + Math.random() * force * 0.9, vz: dz * push + (Math.random() - 0.5) * 14,
        r: linear(palette[c]), g: linear(palette[c + 1]), b: linear(palette[c + 2]), glow: palette[c + 3] / 255, life: 2.5 + Math.random() * 4, spin: Math.random() * 6,
      });
    }
  }

  shatter(node: Voxels, force = 40, most = 260) {
    const { model } = node;
    node.updateWorldMatrix(true, false);
    const points = model.silhouette();
    const at = new THREE.Vector3();
    const middle = model.center.clone().applyMatrix4(node.matrixWorld);
    const loose: Loose[] = [];
    for (let i = 0; i < points.length; i += 3) {
      at.set(points[i], points[i + 1], points[i + 2]);
      const color = model.grid.get(Math.floor(at.x - model.origin.x), Math.floor(at.y - model.origin.y), Math.floor(at.z - model.origin.z));
      at.applyMatrix4(node.matrixWorld);
      loose.push({ x: at.x, y: at.y, z: at.z, color });
    }
    this.throw(loose, middle, force, most, model.grid.palette);
  }

  drop({ model, at }: Piece, push?: THREE.Vector3) {
    const node = new Voxels(model);
    node.position.copy(at);
    this.add(node);
    const lean = push ? new THREE.Vector3(at.z - push.z, 0, push.x - at.x).normalize().multiplyScalar(-0.5) : new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5);
    this.falling.push({ node, speed: 0, spin: lean });
  }

  update(dt: number) {
    const { world, bits, falling, pose: matrix, turn } = this;
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i];
      const { position, rotation, model } = f.node;
      f.speed += 130 * dt;
      position.y -= f.speed * dt;
      rotation.x += f.spin.x * dt * Math.min(f.speed / 30, 1.5);
      rotation.z += f.spin.z * dt * Math.min(f.speed / 30, 1.5);
      if (position.y - model.grid.size[1] / 2 > world.ground(position.x, position.z, position.y - model.grid.size[1] / 2 + 2)) continue;
      this.shatter(f.node, 34, 900);
      this.onland?.(f.node);
      f.node.removeFromParent();
      falling.splice(i, 1);
    }
    let n = 0;
    for (let i = 0; i < bits.length; i++) {
      const b = bits[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      const moving = Math.abs(b.vy) + Math.abs(b.vx) + Math.abs(b.vz) > 1;
      if (moving) {
        b.vy -= 120 * dt;
        const [nx, ny, nz] = [b.x + b.vx * dt, b.y + b.vy * dt, b.z + b.vz * dt];
        if (world.at(nx, b.y, nz)) [b.vx, b.vz] = [b.vx * -0.4, b.vz * -0.4];
        else [b.x, b.z] = [nx, nz];
        if (world.at(b.x, ny, b.z) || ny < 1) {
          [b.vx, b.vz] = [b.vx * 0.55, b.vz * 0.55];
          b.vy = b.vy < -16 ? b.vy * -0.35 : 0;
          if (b.vy === 0 && Math.hypot(b.vx, b.vz) < 5) b.vx = b.vz = 0;
        } else b.y = ny;
        b.spin += dt * 9;
      } else if (!world.at(b.x, b.y - 1, b.z)) b.vy = -2;
      const size = Math.min(b.life * 1.4, 1);
      matrix.makeRotationFromEuler(turn.set(moving ? b.spin : 0, moving ? b.spin * 0.7 : 0, 0));
      const e = matrix.elements;
      for (let k = 0; k < 11; k++) e[k] *= size;
      matrix.setPosition(b.x, b.y - (1 - size) * 0.5, b.z);
      this.swarm.put(n, matrix, b.r, b.g, b.b, b.glow);
      bits[n++] = b;
    }
    bits.length = this.swarm.count = n;
  }
}
