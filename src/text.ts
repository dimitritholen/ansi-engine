import * as THREE from 'three';
import { encode } from './cp437.ts';

export class TextLayer {
  cols = 1;
  rows = 1;
  scale = 1;
  cells = new Uint8Array(4);
  texture = this.create();

  private create() {
    const t = new THREE.DataTexture(this.cells, this.cols, this.rows, THREE.RGBAIntegerFormat, THREE.UnsignedByteType);
    t.internalFormat = 'RGBA8UI';
    t.needsUpdate = true;
    return t;
  }

  fit(width: number, height: number, rows: number) {
    this.scale = Math.max(Math.round(height / (rows * 16)), 1);
    this.cols = Math.max(Math.ceil(width / (8 * this.scale)), 1);
    this.rows = Math.max(Math.ceil(height / (16 * this.scale)), 1);
    this.cells = new Uint8Array(this.cols * this.rows * 4);
    this.texture.dispose();
    this.texture = this.create();
  }

  clear() {
    this.cells.fill(0);
    this.texture.needsUpdate = true;
  }

  put(x: number, y: number, text: string, fg = 7, bg = -1) {
    encode(text).forEach((code, i) => {
      const [cx, cy] = [Math.floor(x) + i, Math.floor(y)];
      if (cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows) this.cells.set([code, fg, Math.max(bg, 0), bg < 0 ? 1 : 2], (cy * this.cols + cx) * 4);
    });
    this.texture.needsUpdate = true;
  }

  center(y: number, text: string, fg = 7, bg = -1) {
    this.put(Math.floor((this.cols - Array.from(text).length) / 2), y, text, fg, bg);
  }

  box(x: number, y: number, width: number, height: number, fg = 7, bg = 0, title = '') {
    this.put(x, y, '╔' + '═'.repeat(width - 2) + '╗', fg, bg);
    for (let row = 1; row < height - 1; row++) this.put(x, y + row, '║' + ' '.repeat(width - 2) + '║', fg, bg);
    this.put(x, y + height - 1, '╚' + '═'.repeat(width - 2) + '╝', fg, bg);
    if (title) this.put(x + 2, y, ' ' + title + ' ', 15, bg);
  }

  bar(x: number, y: number, width: number, value: number, fg: number, bg = 0) {
    const full = Math.min(Math.max(value, 0), 1) * width;
    const whole = Math.floor(full);
    const rest = full - whole > 0.66 ? '▓' : full - whole > 0.33 ? '▒' : full - whole > 0.05 ? '░' : '';
    this.put(x, y, ('█'.repeat(whole) + rest).padEnd(width, ' '), fg, bg);
  }
}
