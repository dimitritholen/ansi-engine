import * as THREE from 'three';
import { toAns } from './ans.ts';
import { Ansi } from './ansi.ts';
import { Rig } from './camera.ts';
import { Input } from './input.ts';
import { Lighting } from './lights.ts';
import { linear, type Ease } from './math.ts';
import { PALETTES, type Palette } from './palette.ts';
import { Glyphs } from './particles.ts';
import { Post } from './post.ts';
import { Synth } from './synth.ts';
import { TextLayer } from './text.ts';
import { VoxelRenderer } from './voxels.ts';
import { World } from './world.ts';

const MOST_PIXELS = 2560 * 1440;

export interface Options {
  palette?: Palette;
  rows?: number;
}

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly ansi: Ansi;
  readonly lighting = new Lighting();
  readonly rig = new Rig();
  readonly post: Post;
  readonly text = new TextLayer();
  readonly input: Input;
  readonly sound = new Synth();
  readonly sparks: Glyphs;
  readonly voxels: VoxelRenderer;
  readonly focus = new THREE.Vector3();
  readonly canvas: HTMLCanvasElement;
  update?: (dt: number, time: number) => void;
  time = 0;
  speed = 1;
  private readonly tasks = new Set<(dt: number) => boolean>();
  private readonly rows: number;
  private ground?: World;
  private ratio = 1;
  private frames = 0;
  private spent = 0;

  constructor(canvas: HTMLCanvasElement, { palette = PALETTES.vga, rows = 34 }: Options = {}) {
    this.canvas = canvas;
    this.rows = rows;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 1);
    this.ansi = new Ansi(palette);
    this.post = new Post(this.ansi);
    this.input = new Input(canvas);
    this.voxels = new VoxelRenderer(this.ansi, this.lighting);
    this.sparks = new Glyphs(this.ansi, this.lighting.uniforms.uTime);
    this.scene.add(this.voxels.root, this.sparks);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  get world() {
    return this.ground;
  }

  set world(world: World | undefined) {
    this.ground?.removeFromParent();
    this.ground?.solid.dispose();
    this.ground = world;
    this.lighting.solid = world?.solid;
    if (world) this.scene.add(world);
  }

  follow(at: THREE.Vector3, dt?: number, cutaway = 30) {
    this.rig.look.lerp(at, dt === undefined ? 1 : 1 - Math.exp(-dt * 6));
    this.focus.copy(this.rig.look);
    this.lighting.uniforms.uCut.value.set(at.x, at.y + 5, at.z, cutaway);
  }

  resize() {
    const box = this.canvas.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(MOST_PIXELS / Math.max(box.width * box.height, 1))) * this.ratio;
    const width = Math.max(Math.round(box.width * ratio), 2);
    const height = Math.max(Math.round(box.height * ratio), 2);
    this.renderer.setSize(width, height, false);
    this.post.resize(width, height);
    this.text.fit(width, height, this.rows);
    this.rig.camera.aspect = width / height;
  }

  wait(seconds: number) {
    return this.tween(seconds, () => {});
  }

  tween(seconds: number, step: (t: number) => void, ease: Ease = linear) {
    return new Promise<void>((resolve) => {
      let t = 0;
      step(ease(0));
      this.tasks.add((dt) => {
        t = seconds > 0 ? Math.min(t + dt / seconds, 1) : 1;
        step(ease(t));
        if (t < 1) return false;
        resolve();
        return true;
      });
    });
  }

  advance(seconds: number) {
    this.input.poll();
    for (let left = seconds; left > 1e-6; ) {
      const dt = Math.min(left, 1 / 60);
      left -= dt;
      this.time += dt;
      this.lighting.uniforms.uTime.value = this.time;
      for (const task of [...this.tasks]) if (task(dt)) this.tasks.delete(task);
      this.update?.(dt, this.time);
      this.input.flush();
    }
    this.rig.update(this.time, seconds);
  }

  private prepare(camera: THREE.Camera) {
    this.ground?.refresh();
    this.scene.updateMatrixWorld();
    this.lighting.update(this.focus);
    this.lighting.stamp(this.scene, this.focus);
    this.voxels.collect(this.renderer, this.scene, camera);
  }

  render() {
    this.post.look.uTime.value = this.time;
    this.prepare(this.rig.camera);
    this.post.render(this.renderer, this.scene, this.rig.camera, this.text);
  }

  snapshot(title = 'Untitled', cols = 80, rows = 45) {
    const [width, height] = [cols * 4, rows * 8];
    const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.FloatType, samples: 4 });
    const camera = this.rig.camera.clone();
    camera.aspect = (cols * 8) / (rows * 16);
    camera.updateProjectionMatrix();
    this.prepare(camera);
    this.renderer.setRenderTarget(target);
    this.renderer.clear();
    this.renderer.render(this.scene, camera);
    const raw = new Float32Array(width * height * 4);
    this.renderer.readRenderTargetPixels(target, 0, 0, width, height, raw);
    this.renderer.setRenderTarget(null);
    target.dispose();
    const pixels = new Float32Array(cols * rows * 2 * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const [from, to] = [((height - 1 - y) * width + x) * 4, ((y >> 2) * cols + (x >> 2)) * 4];
      for (let c = 0; c < 3; c++) pixels[to + c] += (Math.min(raw[from + c], 1.4) * 1.25) / 16;
    }
    return toAns(pixels, cols, rows, this.ansi.lut, title);
  }

  start(update?: (dt: number, time: number) => void) {
    if (update) this.update = update;
    let last = performance.now();
    this.renderer.setAnimationLoop((now: number) => {
      const elapsed = Math.min(Math.max(now - last, 0) / 1000, 0.1);
      last = now;
      if (document.hidden) return;
      this.advance(Math.min(elapsed, 0.05) * this.speed);
      this.render();
      this.adapt(elapsed);
    });
  }

  private adapt(elapsed: number) {
    this.spent += elapsed;
    if (++this.frames < 60) return;
    const average = this.spent / this.frames;
    this.frames = this.spent = 0;
    if (average <= 1 / 42 || this.ratio <= 0.5) return;
    this.ratio *= 0.85;
    this.resize();
  }
}
