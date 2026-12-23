import { VoxelGrid, VoxelModel } from './model.ts';

export function parseVox(buffer: ArrayBuffer, glow: Record<number, number> = {}) {
  const view = new DataView(buffer);
  const tag = (at: number) => String.fromCharCode(...new Uint8Array(buffer, at, 4));
  if (tag(0) !== 'VOX ') throw new Error('Not a MagicaVoxel file');
  const sizes: [number, number, number][] = [];
  const clouds: Uint8Array[] = [];
  const palette = new Uint8Array(1024);
  let colored = false;
  for (let at = 20; at < buffer.byteLength; ) {
    const [name, length] = [tag(at), view.getUint32(at + 4, true)];
    const body = at + 12;
    if (name === 'SIZE') sizes.push([view.getUint32(body, true), view.getUint32(body + 4, true), view.getUint32(body + 8, true)]);
    if (name === 'XYZI') clouds.push(new Uint8Array(buffer, body + 4, view.getUint32(body, true) * 4));
    if (name === 'RGBA') {
      palette.set(new Uint8Array(buffer, body, 1020), 4);
      colored = true;
    }
    at = body + length + view.getUint32(at + 8, true);
  }
  if (!colored) throw new Error('This MagicaVoxel file has no palette; save it again from the editor');
  for (let i = 1; i < 256; i++) palette[i * 4 + 3] = Math.round((glow[i] ?? 0) * 255);
  return clouds.map((cloud, n) => {
    const [w, d, h] = sizes[n];
    const grid = new VoxelGrid([w, h, d], palette);
    for (let i = 0; i < cloud.length; i += 4) grid.set(cloud[i], cloud[i + 2], d - 1 - cloud[i + 1], cloud[i + 3]);
    return new VoxelModel(grid, [-w / 2, 0, -d / 2]);
  });
}

export async function loadVox(url: string, glow?: Record<number, number>) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url + ': ' + response.status);
  return parseVox(await response.arrayBuffer(), glow);
}
