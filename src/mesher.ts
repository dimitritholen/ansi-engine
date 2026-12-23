import type { Vec3, VoxelGrid } from './model.ts';

const PAD = 5;
const DIRECTIONS: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const ORDER = [1, 2, 4, 0, 3, 5];

const BALL: Vec3[] = [];
for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) if ((x || y || z) && x * x + y * y + z * z <= 6) BALL.push([x, y, z]);

const VIEWS = DIRECTIONS.map(([dx, dy, dz]) => {
  const rays: { at: Vec3; weight: number }[] = [];
  for (const [reach, rise, weight] of [[1, 1, 1], [2, 1, 0.75], [3, 2, 0.6], [4, 3, 0.45], [5, 5, 0.3]]) for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const [u, v] = [Math.round(Math.cos(a) * reach), Math.round(Math.sin(a) * reach)];
    rays.push({ at: dx ? [dx * rise, u, v] : dy ? [u, dy * rise, v] : [u, v, dz * rise], weight });
  }
  const total = rays.reduce((n, r) => n + r.weight, 0);
  return rays.map((r) => ({ at: r.at, weight: r.weight / total }));
});

function packNormal(x: number, y: number, z: number) {
  const sum = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let [u, v] = [x / sum, y / sum];
  if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u >= 0 ? 1 : -1), (1 - Math.abs(u)) * (v >= 0 ? 1 : -1)];
  return Math.round(u * 31 + 31) | (Math.round(v * 31 + 31) << 6);
}

let scratch = new Uint8Array(0);

export function mesh(grid: VoxelGrid, from: Vec3, to: Vec3, ground: boolean) {
  const [w, h, d] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const [pw, ph, pd] = [w + PAD * 2, h + PAD * 2, d + PAD * 2];
  const length = pw * ph * pd;
  if (scratch.length < length) scratch = new Uint8Array(length);
  const s = scratch.fill(0, 0, length);
  const { data, size } = grid;
  for (let y = 0; y < ph; y++) {
    const gy = y - PAD + from[1];
    if (gy >= size[1]) break;
    for (let z = 0; z < pd; z++) {
      const gz = z - PAD + from[2];
      if (gz < 0 || gz >= size[2]) continue;
      const row = (y * pd + z) * pw;
      const x0 = Math.max(from[0] - PAD, 0);
      const x1 = Math.min(to[0] + PAD, size[0]);
      if (gy < 0) {
        if (ground) s.fill(1, row + x0 - from[0] + PAD, row + x1 - from[0] + PAD);
        continue;
      }
      const start = (gy * size[2] + gz) * size[0];
      s.set(data.subarray(start + x0, start + x1), row + x0 - from[0] + PAD);
    }
  }
  const offset = ([x, y, z]: Vec3) => (y * pd + z) * pw + x;
  const ball = BALL.map(offset);
  const steps = DIRECTIONS.map(offset);
  const views = VIEWS.map((rays) => rays.map((r) => ({ at: offset(r.at), weight: r.weight })));
  const lists: number[][] = DIRECTIONS.map(() => []);
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const i = ((y + PAD) * pd + z + PAD) * pw + x + PAD;
    const color = s[i];
    if (!color) continue;
    let normal = -1;
    let random = 0;
    for (let face = 0; face < 6; face++) {
      if (s[i + steps[face]]) continue;
      if (normal < 0) {
        let [nx, ny, nz] = [0, 0, 0];
        for (let k = 0; k < ball.length; k++) if (s[i + ball[k]]) {
          nx -= BALL[k][0];
          ny -= BALL[k][1];
          nz -= BALL[k][2];
        }
        normal = nx || ny || nz ? packNormal(nx, ny, nz) : packNormal(...DIRECTIONS[face]);
        random = (Math.imul((x + from[0]) * 73856093 ^ (y + from[1]) * 19349663 ^ (z + from[2]) * 83492791, 0x9e3779b1) >>> 24) & 255;
      }
      let open = 1;
      for (const { at, weight } of views[face]) if (s[i + at]) open -= weight;
      lists[face].push(x | (y << 9) | (z << 18) | (face << 27), (color | (Math.round(Math.max(open, 0) * 15) << 8) | (normal << 12) | (random << 24)) >>> 0);
    }
  }
  const groups = [0];
  const faces = new Uint32Array(lists.reduce((n, list) => n + list.length, 0));
  for (const face of ORDER) {
    const start = groups[groups.length - 1];
    faces.set(lists[face], start * 2);
    groups.push(start + lists[face].length / 2);
  }
  return { faces, groups };
}
