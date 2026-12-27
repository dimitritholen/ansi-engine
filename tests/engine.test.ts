import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { toAns } from '../src/ans.ts';
import { Input } from '../src/input.ts';
import { TextMap } from '../src/map.ts';
import { VoxelGrid, VoxelModel } from '../src/model.ts';
import { FlowField } from '../src/nav.ts';
import { buildLut, lookup, PALETTES } from '../src/palette.ts';
import { parseVox } from '../src/vox.ts';
import { World } from '../src/world.ts';

function pillar() {
  const world = new World([64, 64, 64], 8);
  const stone = world.grid.color(0x808080);
  world.grid.box(0, 0, 0, 64, 8, 64, stone);
  world.grid.box(28, 8, 28, 36, 48, 36, stone);
  return world.build();
}

test('a model keeps only the faces you can see', () => {
  const grid = new VoxelGrid([3, 3, 3]);
  grid.box(0, 0, 0, 3, 3, 3, grid.color(0xffffff));
  assert.equal(new VoxelModel(grid).faces.length / 2, 54);
});

test('what stands on the ground stays, what loses its foot falls', () => {
  const world = pillar();
  assert.equal(world.collapse(new THREE.Vector3(32, 12, 32)).pieces.length, 0);
  world.carve(new THREE.Vector3(32, 14, 32), 8);
  const { pieces } = world.collapse(new THREE.Vector3(32, 14, 32));
  assert.equal(pieces.length, 1);
  assert.ok(pieces[0].model.grid.size[1] > 20);
  assert.equal(world.at(32, 40, 32), 0);
  assert.ok(world.at(32, 2, 32) > 0);
});

test('what hangs over the edge of the checked area falls too', () => {
  const world = pillar();
  const flag = world.grid.color(0xff0000);
  world.grid.box(36, 40, 32, 60, 44, 33, flag);
  assert.equal(world.collapse(new THREE.Vector3(32, 12, 32), 12).pieces.length, 0);
  world.carve(new THREE.Vector3(32, 14, 32), 8);
  const { pieces } = world.collapse(new THREE.Vector3(32, 14, 32), 12);
  assert.equal(pieces.length, 1);
  assert.equal(world.at(58, 42, 32), 0);
});

test('bodies stop at walls and cannot leave the world', () => {
  const world = pillar();
  const at = new THREE.Vector3(20, 8, 32);
  for (let i = 0; i < 60; i++) world.move(at, 1, 0, 3, 16);
  assert.ok(at.x <= 25);
  for (let i = 0; i < 60; i++) world.move(at, -1, 0, 3, 16);
  assert.ok(at.x >= 3);
});

test('a body slips past a small ledge and gets out of rubble', () => {
  const world = new World([64, 64, 64], 8);
  const stone = world.grid.color(0x808080);
  world.grid.box(0, 0, 0, 64, 8, 64, stone);
  world.grid.box(0, 8, 30, 30, 40, 34, stone);
  world.build();
  const at = new THREE.Vector3(32, 8, 20);
  for (let i = 0; i < 60; i++) world.move(at, 0, 1, 4, 20);
  assert.ok(at.z > 40);
  const caught = new THREE.Vector3(32, 8, 30);
  assert.ok(world.blocked(caught.x, 14, caught.z, 4, 14));
  for (let i = 0; i < 30; i++) world.move(caught, 0, -1, 4, 20);
  assert.ok(caught.z < 24);
  const wall = new THREE.Vector3(12, 8, 20);
  for (let i = 0; i < 60; i++) world.move(wall, 0, 1, 4, 20);
  assert.ok(wall.z <= 26);
});

test('a sidestep never ends inside a wall', () => {
  const world = new World([64, 64, 64], 8);
  const stone = world.grid.color(0x808080);
  world.grid.box(0, 0, 0, 64, 8, 64, stone);
  world.grid.box(29, 8, 20, 30, 40, 21, stone);
  world.grid.box(36, 8, 21, 37, 40, 22, stone);
  world.build();
  const at = new THREE.Vector3(32.25, 8, 20);
  assert.equal(world.blocked(at.x, 14, at.z, 4, 14), false);
  for (let i = 0; i < 20; i++) {
    world.move(at, 1, 0, 4, 20);
    assert.equal(world.blocked(at.x, 14, at.z, 4, 14), false);
  }
});

test('a path opens where a piece far from the blast has fallen', () => {
  const world = new World([128, 64, 32], 8);
  const stone = world.grid.color(0x808080);
  world.grid.box(0, 0, 0, 128, 8, 32, stone);
  world.grid.box(10, 8, 12, 16, 40, 20, stone);
  world.grid.box(16, 12, 0, 100, 24, 32, stone);
  world.build();
  const paths = new FlowField(world);
  const far = new THREE.Vector3(92, 8, 4);
  const goal = new THREE.Vector3(108, 8, 4);
  paths.aim(goal);
  assert.ok(paths.distance(far) > 5000);
  const at = new THREE.Vector3(13, 14, 16);
  world.carve(at, 8);
  for (const piece of world.collapse(at, 24).pieces) paths.scan(piece.at, piece.model.radius);
  paths.aim(goal);
  assert.ok(paths.distance(far) < 5000);
});

test('a text map becomes a world', () => {
  const map = new TextMap('###\n#@#\n###');
  const world = map.build({ '.': { floor: 0x111111 }, '#': { wall: 0x222222, height: 20 } });
  const [start] = map.find('@');
  assert.deepEqual(start.toArray(), [24, 8, 24]);
  assert.equal(world.ground(start.x, start.z, 60), 8);
  assert.equal(world.ground(8, 24, 60), 28);
});

test('the tutorial builds exactly the starter game', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r', '');
  const steps = [...read('../docs/tutorial.md').matchAll(/```ts\n([^]*?)\n```/g)].map((m) => m[1]);
  assert.equal(steps.join('\n\n') + '\n', read('../create-ansi-game/template/src/main.ts'));
});

test('every palette finds its own colours', () => {
  for (const palette of Object.values(PALETTES)) {
    const [fg, bg] = lookup(buildLut(palette), 0, 0, 0);
    assert.equal(palette.colors[fg], palette.colors[0]);
    assert.equal(palette.colors[bg], palette.colors[0]);
  }
  const [fg, bg, shade] = lookup(buildLut(PALETTES.vga), 1, 1, 1);
  assert.equal(shade === 4 ? fg : bg, 15);
});

test('reads MagicaVoxel files and turns z-up into y-up', () => {
  const chunk = (name: string, body: Buffer) => {
    const head = Buffer.alloc(12);
    head.write(name);
    head.writeUInt32LE(body.length, 4);
    return Buffer.concat([head, body]);
  };
  const numbers = (...list: number[]) => Buffer.from(Uint32Array.from(list).buffer);
  const rgba = Buffer.alloc(1024);
  rgba.set([255, 128, 0, 255], 4 * 4);
  const inside = Buffer.concat([chunk('SIZE', numbers(2, 3, 4)), chunk('XYZI', Buffer.concat([numbers(1), Buffer.from([1, 0, 3, 5])])), chunk('RGBA', rgba)]);
  const main = Buffer.concat([Buffer.from('MAIN'), numbers(0, inside.length), inside]);
  const file = Buffer.concat([Buffer.from('VOX '), numbers(150), main]);
  const [model] = parseVox(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
  assert.deepEqual(model.grid.size, [2, 4, 3]);
  assert.equal(model.grid.get(1, 3, 2), 5);
  assert.deepEqual([...model.grid.palette.subarray(20, 23)], [255, 128, 0]);
});

test('a snapshot is a valid .ANS file with a SAUCE record', () => {
  const file = Buffer.from(toAns(new Float32Array(80 * 2 * 2 * 4).fill(1), 80, 2, buildLut(PALETTES.vga), 'Test'));
  const sauce = file.subarray(-128);
  assert.equal(sauce.toString('latin1', 0, 7), 'SAUCE00');
  assert.equal(sauce.readUInt16LE(96), 80);
  assert.equal(sauce.readUInt32LE(90), file.indexOf(26));
});

test('unplugging a gamepad stops movement and releases its buttons', (t) => {
  const canvas = new EventTarget() as HTMLElement;
  const pad = { mapping: 'standard', connected: true, axes: [0.5, -0.5], buttons: [{ pressed: true }, { pressed: true }] };
  let slot: typeof pad | null = pad;
  Object.assign(globalThis, { addEventListener: canvas.addEventListener.bind(canvas) });
  Object.assign(navigator, { getGamepads: () => [slot] });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'addEventListener');
    Reflect.deleteProperty(navigator, 'getGamepads');
  });

  const input = new Input(canvas);
  const state = () => ({ move: input.move.toArray(), down: input.down('Pad0'), pressed: input.pressed('Pad0') });
  input.poll();
  assert.deepEqual(state(), { move: [0.5, -0.5], down: true, pressed: true });
  input.flush();
  slot = null;
  input.poll();
  assert.deepEqual(state(), { move: [0, 0], down: false, pressed: false });

  slot = pad;
  input.poll();
  assert.ok(input.pressed('Pad0'));
  input.flush();
  assert.ok(input.down('Pad1'));
  pad.buttons.pop();
  input.poll();
  assert.ok(input.down('Pad0') && !input.pressed('Pad0'));
  assert.equal(input.down('Pad1'), false);
  pad.connected = false;
  input.poll();
  assert.deepEqual(state(), { move: [0, 0], down: false, pressed: false });
});
