import { lookup, oklab } from './palette.ts';

const ORDER = [0, 4, 2, 6, 1, 5, 3, 7];
const SHADES = [32, 176, 177, 178, 219];

export function toAns(pixels: Float32Array, cols: number, rows: number, lut: Uint8Array, title: string, date = new Date()) {
  const out: number[] = [];
  const write = (text: string) => out.push(...Array.from(text, (c) => c.charCodeAt(0)));
  write('\x1b[0m\x1b[2J\x1b[H');
  let ink = '';
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const half = (part: number) => {
      const i = ((y * 2 + part) * cols + x) * 4;
      return [pixels[i], pixels[i + 1], pixels[i + 2]] as [number, number, number];
    };
    const [top, bottom] = [half(0), half(1)];
    const [a, b] = [oklab(...top), oklab(...bottom)];
    const apart = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let [fg, bg, code] = [0, 0, 32];
    if (apart > 0.16) {
      const main = (c: [number, number, number]) => {
        const [f, g, s] = lookup(lut, ...c);
        return s >= 2 ? f : g;
      };
      [fg, bg, code] = [main(top), main(bottom), 223];
    } else {
      const [f, g, s] = lookup(lut, (top[0] + bottom[0]) / 2, (top[1] + bottom[1]) / 2, (top[2] + bottom[2]) / 2);
      [fg, bg, code] = [f, g, SHADES[s]];
    }
    const next = '\x1b[0' + (fg > 7 ? ';1' : '') + (bg > 7 ? ';5' : '') + ';3' + ORDER[fg & 7] + ';4' + ORDER[bg & 7] + 'm';
    if (next !== ink) write(next);
    ink = next;
    out.push(code);
    if (x === cols - 1 && cols !== 80) write('\r\n');
  }
  write('\x1b[0m');
  const size = out.length;
  const pad = (text: string, n: number) => text.slice(0, n).padEnd(n, ' ');
  const stamp = String(date.getFullYear()) + String(date.getMonth() + 1).padStart(2, '0') + String(date.getDate()).padStart(2, '0');
  out.push(26);
  write('SAUCE00' + pad(title, 35) + pad('', 20) + pad('ansi-engine', 20) + stamp);
  out.push(size & 255, (size >> 8) & 255, (size >> 16) & 255, size >>> 24, 1, 1, cols & 255, cols >> 8, rows & 255, rows >> 8, 0, 0, 0, 0, 0, 1);
  write('IBM VGA'.padEnd(22, '\0'));
  return Uint8Array.from(out);
}
