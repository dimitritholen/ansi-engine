export interface Palette {
  name: string;
  colors: number[];
  families?: number[][];
}

const spread = (colors: number[]) => Array.from({ length: 16 }, (_, i) => colors[Math.floor((i * colors.length) / 16)]);

export const PALETTES = {
  vga: {
    name: 'VGA',
    colors: [0x000000, 0x0000aa, 0x00aa00, 0x00aaaa, 0xaa0000, 0xaa00aa, 0xaa5500, 0xaaaaaa, 0x555555, 0x5555ff, 0x55ff55, 0x55ffff, 0xff5555, 0xff55ff, 0xffff55, 0xffffff],
    families: [
      [0, 8, 7, 15], [0, 4, 12], [0, 6, 14], [0, 1, 9], [0, 2, 10], [0, 3, 11], [0, 5, 13],
      [4, 6], [6, 12], [12, 14], [14, 15], [11, 15], [1, 3], [9, 11], [1, 5], [5, 4], [13, 15], [12, 15], [10, 14], [10, 15], [9, 15],
      [8, 4], [8, 6], [8, 1], [8, 3], [8, 2], [8, 5], [7, 11], [7, 12], [7, 14], [3, 9], [2, 3], [10, 11], [9, 13], [5, 9],
    ],
  },
  c64: { name: 'C64', colors: [0x000000, 0x352879, 0x588d43, 0x70a4b2, 0x68372b, 0x6f3d86, 0x433900, 0x959595, 0x444444, 0x6c5eb5, 0x9ad284, 0x6c6c6c, 0x9a6759, 0x6f4f25, 0xb8c76f, 0xffffff] },
  cga: { name: 'CGA', colors: spread([0x000000, 0xff55ff, 0x55ffff, 0xffffff]) },
  amber: { name: 'AMBER', colors: spread([0x000000, 0x4a1d00, 0xa85000, 0xffb000]) },
  gameboy: { name: 'DMG', colors: spread([0x0b1f0b, 0x306230, 0x8bac0f, 0xcadc6f]) },
} satisfies Record<string, Palette>;

export const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const toSrgb = (c: number) => (c <= 0.0031308 ? Math.max(c, 0) * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
export const channels = (hex: number): [number, number, number] => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

export function oklab(r: number, g: number, b: number): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

export const LUT_SIZE = 32;

export function buildLut({ colors, families }: Palette, contrast = 0.05, chroma = 2.1) {
  const linear = colors.map((hex) => channels(hex).map(toLinear));
  const lab = linear.map(([r, g, b]) => oklab(r, g, b));
  const all = [...new Map(colors.map((hex, i) => [hex, i])).values()];
  const seen = new Set<number>();
  const table: number[] = [];
  const mixes: number[] = [];
  const add = (f: number, b: number, shade: number, noise: number) => {
    const c = shade / 4;
    const [x, y, z] = oklab(...([0, 1, 2].map((i) => linear[b][i] * (1 - c) + linear[f][i] * c) as [number, number, number]));
    table.push(f, b, shade);
    mixes.push(x, y * chroma, z * chroma, noise * contrast);
  };
  for (const i of all) add(i, i, 4, 0);
  for (const family of families ?? [all]) for (const f of family) for (const b of family) {
    if (f === b || seen.has(f * 16 + b)) continue;
    seen.add(f * 16 + b);
    const gap = lab[f].reduce((n, v, i) => n + (v - lab[b][i]) ** 2, 0);
    const dim = Math.min(lab[f][0], lab[b][0]) < 0.05;
    const weight = dim ? (Math.max(lab[f][0], lab[b][0]) < 0.62 ? 0.12 : 1.6) : 1;
    for (let shade = 1; shade < 4; shade++) add(f, b, shade, gap * (shade / 4) * (1 - shade / 4) * 4 * weight);
  }
  const n = LUT_SIZE;
  const axis = Array.from({ length: n }, (_, i) => (i ? toLinear((i + 0.5) / n) : 0));
  const out = new Uint8Array(n ** 3 * 4);
  for (let r = 0, at = 0; r < n; r++) for (let g = 0; g < n; g++) for (let b = 0; b < n; b++, at += 4) {
    const [x, y, z] = oklab(axis[r], axis[g], axis[b]);
    let best = 0;
    let least = Infinity;
    for (let i = 0; i < mixes.length; i += 4) {
      const score = (x - mixes[i]) ** 2 + (y * chroma - mixes[i + 1]) ** 2 + (z * chroma - mixes[i + 2]) ** 2 + mixes[i + 3];
      if (score < least) [least, best] = [score, i];
    }
    const j = (best / 4) * 3;
    out[at] = table[j];
    out[at + 1] = table[j + 1];
    out[at + 2] = table[j + 2];
  }
  return out;
}

export function lookup(lut: Uint8Array, r: number, g: number, b: number) {
  const q = (c: number) => Math.min(Math.floor(Math.min(toSrgb(c), 0.9999) * LUT_SIZE), LUT_SIZE - 1);
  const i = ((q(r) * LUT_SIZE + q(g)) * LUT_SIZE + q(b)) * 4;
  return [lut[i], lut[i + 1], lut[i + 2]] as const;
}

export function matchVga(palette: Palette) {
  const lab = palette.colors.map((hex) => oklab(...(channels(hex).map(toLinear) as [number, number, number])));
  return PALETTES.vga.colors.map((hex, i) => {
    if (palette.colors[i] === hex) return i;
    const [x, y, z] = oklab(...(channels(hex).map(toLinear) as [number, number, number]));
    const score = lab.map(([a, b, c]) => (a - x) ** 2 + ((b - y) ** 2 + (c - z) ** 2) * 0.6);
    return score.indexOf(Math.min(...score));
  });
}
