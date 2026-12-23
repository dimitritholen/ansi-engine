import * as THREE from 'three';
import { World, type VoxelGrid } from 'ansi-engine';

const MAP = `
########################
##t.b....b.....b...b.t##
#......................#
#..I...I........I...I..#
#..........B...........#
#t....................t#
#..I...I........I...I..#
#......................#
#......................#
#..I...I........I...I..#
#t....................t#
#......................#
##....................##
###########%%###########
###########..###########
###t.b..b......b..b.t###
###..I..s.ss.ss.s.I..###
###...s........s.....###
###..I.s.s.ss.s.s.I..###
###~~~~~~~~..~~~~~~~~###
###~~~~~~~~..~~~~~~~~###
###..I..o......o..I..###
###t................t###
##########%%%%##########
#######..........#######
#######...b..b...#######
#######t..s..s..t#######
#######..o.......#######
#######..........#######
#######t....@...t#######
#######o........o#######
########################`.trim().split('\n').map((row) => row.trim());

export const TILE = 16;
const TALL = 40;
export const FLOOR = 8;

export interface Level {
  world: World;
  start: THREE.Vector3;
  throne: THREE.Vector3;
  braziers: THREE.Vector3[];
  graves: THREE.Vector3[];
  char: number;
}

const hash = (x: number, y: number, z = 0) => ((Math.imul((x * 374761393) ^ (y * 668265263) ^ (z * 1274126177), 0x9e3779b1) >>> 12) & 1023) / 1023;
const tile = (x: number, z: number) => MAP[z]?.[x] ?? ' ';
const wall = (c: string) => c === '#' || c === '%';
const pick = <T>(list: T[], at: number) => list[Math.min(Math.floor(at * list.length), list.length - 1)];

function lay(grid: VoxelGrid) {
  const ink = (...hexes: number[]) => hexes.map((hex) => grid.color(hex));
  const stone = ink(0x74707e, 0x807a86, 0x68646f, 0x8a8078, 0x5e6474);
  const weak = ink(0xa07850, 0xb08458, 0x8c6844);
  const slab = ink(0x66606c, 0x726a74, 0x5c5864, 0x6c6c78);
  const dark = ink(0x5c4a66, 0x68506c, 0x50425e, 0x62566e);
  const moss = ink(0x3e7038, 0x4c8040);
  const [grout, top, carpet, trim] = ink(0x302c36, 0x46424e, 0xb01c24, 0xd89c30);
  const [magma, hot] = [grid.color(0xff5010, 1), grid.color(0xffa020, 1)];
  const [banner, sign] = [grid.color(0x9c1cb0), grid.color(0xffd040, 0.5)];
  const [w, h, d] = grid.size;

  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const [tx, tz] = [Math.floor(x / TILE), Math.floor(z / TILE)];
    const c = tile(tx, tz);
    let near = false;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) near ||= !wall(tile(tx + dx, tz + dz)) && tile(tx + dx, tz + dz) !== ' ';
    if (!near) continue;
    const boil = hash(x >> 2, z >> 2, 7) > 0.6 ? hot : magma;
    for (let y = 0; y < 3; y++) grid.set(x, y, z, wall(c) ? grout : boil);
    if (c === '~') continue;
    const arena = tz < 13;
    const [sx, sz] = [Math.floor(x / 8), Math.floor((z + (Math.floor(x / 8) % 2) * 4) / 8)];
    const seam = x % 8 === 0 || (z + (sx % 2) * 4) % 8 === 0;
    const middle = Math.abs(x - w / 2 + 0.5);
    let ground = pick(arena ? dark : slab, hash(sx, sz));
    if (hash(sx, sz, 3) > 0.86 && hash(x, z) > 0.4) ground = pick(moss, hash(x, z, 1));
    if (seam) ground = grout;
    if (tz > 0 && middle < 12 && !(arena && tz < 3)) ground = middle > 10 ? trim : middle > 9 ? grout : carpet;
    const ring = arena ? Math.hypot(x - w / 2, z - 7 * TILE) : 0;
    if (arena && Math.abs(ring - 62) < 2) ground = trim;
    for (let y = 3; y < FLOOR; y++) grid.set(x, y, z, y === FLOOR - 1 ? ground : grout);
    if (seam && ground === grout) grid.set(x, FLOOR - 1, z, 0);
    if (!wall(c)) continue;
    const cracked = c === '%';
    const high = Math.min(TALL + Math.floor(hash(x >> 3, z >> 3, 5) * 5) - (cracked ? 8 : 0), h - 1);
    const edge = (dx: number, dz: number) => !wall(tile(Math.floor((x + dx) / TILE), Math.floor((z + dz) / TILE)));
    const [ex, ez] = [edge(1, 0) || edge(-1, 0), edge(0, 1) || edge(0, -1)];
    for (let y = FLOOR; y < high; y++) {
      const course = Math.floor(y / 6);
      const along = (ez ? x : z) + (course % 2) * 6;
      const joint = y % 6 === 5 || along % 12 === 0;
      if ((ex || ez) && joint && y < high - 1) continue;
      const brick = hash(Math.floor(along / 12), course, ez ? 1 : 2);
      const color = y >= high - 1 ? top : joint ? grout : cracked ? pick(weak, brick) : hash(x, y, z) > 0.93 && y < 20 ? moss[0] : pick(stone, brick);
      grid.set(x, y, z, color);
    }
  }

  for (let tz = 0; tz < MAP.length; tz++) for (let tx = 0; tx < MAP[tz].length; tx++) {
    const c = tile(tx, tz);
    const [cx, cz] = [tx * TILE + 8, tz * TILE + 8];
    if (c === 'I') grid.box(cx - 9, FLOOR, cz - 9, cx + 9, 54, cz + 9, (x, y, z) => {
      const [dx, dz] = [x - cx + 0.5, z - cz + 0.5];
      const flute = Math.cos(Math.atan2(dz, dx) * 10) * 0.7;
      const cap = y < FLOOR + 4 || y > 49;
      const inside = cap ? Math.max(Math.abs(dx), Math.abs(dz)) < 8.5 : Math.hypot(dx, dz) < 6.2 + flute;
      const band = y === FLOOR + 4 || y === 49 || y === 30;
      return inside ? (band ? trim : pick(stone, hash(y >> 3, tx, tz))) : grid.get(x, y, z);
    });
    if (c === 'b') {
      const z0 = tz * TILE;
      for (let y = 14; y < 38; y++) for (let x = cx - 5; x < cx + 5; x++) {
        const v = y - 14;
        if (v < 5 && Math.abs(x - cx + 0.5) > v + 0.5) continue;
        const [gx, gy] = [Math.abs(x - cx + 0.5), y - 27];
        grid.set(x, y, z0, gx + Math.abs(gy) < 4 && gx + Math.abs(gy) > 1.6 ? sign : y > 35 ? trim : banner);
      }
    }
    if (c === 'o') for (const [ox, oz, r, tall] of [[-3, 1, 4.2, 11], [4, -3, 3.4, 8], [4, 4, 2.6, 6]]) grid.box(cx - 9, FLOOR, cz - 9, cx + 9, FLOOR + tall, cz + 9, (x, y, z) => {
      const v = (y - FLOOR) / tall;
      const wide = r * (0.72 + Math.sin(v * 3.1) * 0.4 - (v > 0.8 ? 0.25 : 0));
      return Math.hypot(x - cx - ox + 0.5, z - cz - oz + 0.5) < wide ? (Math.abs(v - 0.55) < 0.1 ? trim : pick(weak, hash(ox, oz))) : grid.get(x, y, z);
    });
  }
}

export function createLevel(): Level {
  const world = new World([MAP[0].length * TILE, 64, MAP.length * TILE], FLOOR);
  lay(world.grid);
  const char = world.grid.color(0x201c22);
  world.build();
  const all = (mark: string) => MAP.flatMap((row, z) => [...row].flatMap((c, x) => (c === mark ? [new THREE.Vector3(x * TILE + 8, FLOOR, z * TILE + 8)] : [])));
  const [start] = all('@');
  start.x = (MAP[0].length * TILE) / 2;
  const [throne] = all('B');
  throne.x = start.x;
  return { world, start, throne, braziers: all('t'), graves: all('s'), char };
}
