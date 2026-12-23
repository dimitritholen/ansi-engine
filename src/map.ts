import * as THREE from 'three';
import type { Ink } from './sculpt.ts';
import { World } from './world.ts';

export interface Tile {
  floor?: Ink;
  wall?: Ink;
  height?: number;
}

export class TextMap {
  readonly rows: string[];
  readonly tile: number;
  readonly floor: number;

  constructor(text: string, { tile = 16, floor = 8 } = {}) {
    this.rows = text.split('\n').filter((row) => row.trim());
    this.tile = tile;
    this.floor = floor;
  }

  at(x: number, z: number) {
    return this.rows[z]?.[x] ?? ' ';
  }

  find(mark: string) {
    const { tile, floor } = this;
    return this.rows.flatMap((row, z) => [...row].flatMap((c, x) => (c === mark ? [new THREE.Vector3((x + 0.5) * tile, floor, (z + 0.5) * tile)] : [])));
  }

  world() {
    const whole = (tiles: number) => Math.ceil((tiles * this.tile) / 32) * 32;
    return new World([whole(Math.max(...this.rows.map((row) => row.length))), 64, whole(this.rows.length)], this.floor);
  }

  build(tiles: Record<string, Tile>) {
    const { tile, floor } = this;
    const world = this.world();
    const { grid } = world;
    const paint = (ink: Ink) => (typeof ink === 'number' ? grid.color(ink) : (x: number, y: number, z: number) => grid.color(ink(x, y, z)));
    this.rows.forEach((row, z) => [...row].forEach((c, x) => {
      const kind = tiles[c] ?? (c === ' ' ? undefined : tiles['.']);
      if (!kind) return;
      const [x0, z0] = [x * tile, z * tile];
      const ground = kind.floor ?? tiles['.']?.floor ?? kind.wall ?? 0x808080;
      grid.box(x0, 0, z0, x0 + tile, floor, z0 + tile, paint(ground));
      if (kind.wall !== undefined) grid.box(x0, floor, z0, x0 + tile, floor + (kind.height ?? 32), z0 + tile, paint(kind.wall));
    }));
    return world.build();
  }
}
