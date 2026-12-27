import * as THREE from 'three';

export class Input {
  readonly pointer = new THREE.Vector2();
  readonly move = new THREE.Vector2();
  touch = false;
  private readonly held = new Set<string>();
  private readonly fresh = new Set<string>();
  private stick?: { id: number; x: number; y: number };
  private readonly taps = new Map<number, { x: number; y: number; at: number }>();
  private readonly buttons = new Set<string>();

  constructor(canvas: HTMLElement) {
    const down = (code: string) => {
      if (!this.held.has(code)) this.fresh.add(code);
      this.held.add(code);
    };
    const aim = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      this.pointer.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    };
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
      down(e.code);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      this.touch = e.pointerType === 'touch';
      if (!this.touch) {
        aim(e);
        down('Mouse' + e.button);
      } else if (e.clientX < innerWidth / 2 && !this.stick) this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      else this.taps.set(e.pointerId, { x: e.clientX, y: e.clientY, at: e.timeStamp });
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') return aim(e);
      if (this.stick?.id === e.pointerId) this.move.set(e.clientX - this.stick.x, e.clientY - this.stick.y).divideScalar(44).clampLength(0, 1);
    });
    const up = (e: PointerEvent) => {
      this.held.delete('Mouse' + e.button);
      if (this.stick?.id === e.pointerId) {
        this.stick = undefined;
        this.move.set(0, 0);
      }
      const tap = this.taps.get(e.pointerId);
      this.taps.delete(e.pointerId);
      if (!tap || e.type !== 'pointerup') return;
      this.fresh.add('Tap');
      this.fresh.add(Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 40 ? 'Swipe' : e.timeStamp - tap.at > 260 ? 'Hold' : 'Touch');
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  poll() {
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === 'standard' && p.connected !== false);
    // Detect new presses before replacing the held buttons with this frame's snapshot.
    pad?.buttons.forEach((b, i) => {
      const code = 'Pad' + i;
      if (b.pressed && !this.buttons.has(code)) this.fresh.add(code);
    });
    this.buttons.clear();
    pad?.buttons.forEach((b, i) => {
      if (b.pressed) this.buttons.add('Pad' + i);
    });
    if (!this.stick) {
      this.move.set(pad?.axes[0] ?? 0, pad?.axes[1] ?? 0);
      if (this.move.length() < 0.2) this.move.set(0, 0);
    }
  }

  down(...codes: string[]) {
    return codes.some((code) => this.held.has(code) || this.buttons.has(code));
  }

  pressed(...codes: string[]) {
    return codes.some((code) => this.fresh.has(code));
  }

  axis(out: THREE.Vector2) {
    const key = (a: string, b: string) => (this.down(a, b) ? 1 : 0);
    out.set(key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft'), key('KeyS', 'ArrowDown') - key('KeyW', 'ArrowUp'));
    return out.add(this.move).clampLength(0, 1);
  }

  flush() {
    this.fresh.clear();
  }
}
