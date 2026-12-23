import * as THREE from 'three';
import { clamp, damp, easeIn, lerp, smooth, turn } from './math.ts';
import type { VoxelModel } from './model.ts';
import { ball, box, limb, Sculpt } from './sculpt.ts';
import { Voxels } from './voxels.ts';

export interface Kit {
  torso: VoxelModel;
  head: VoxelModel;
  upper: VoxelModel;
  fore: VoxelModel;
  thigh: VoxelModel;
  shin: VoxelModel;
  weapon?: VoxelModel;
  cape?: VoxelModel;
}

export interface Build {
  hip: number;
  spread: number;
  shoulder: [number, number];
  neck: number;
  upper: number;
  fore: number;
  thigh: number;
}

const person: Build = { hip: 11, spread: 2.2, shoulder: [5.2, 8], neck: 9.5, upper: 4.6, fore: 4.6, thigh: 5.4 };

export function humanoid({ body = 0x3366ff, skin = 0xc88c60, legs = 0x444455, eyes = 0x202030, blade = 0xd8f4ff } = {}): Kit {
  const part = (from: number, thick: number, color: number) => new Sculpt([-3, -from - 3, -3], [3, 3, 3]).add(limb([0, 0, 0], [0, -from, 0], thick), color);
  return {
    torso: new Sculpt([-6, -3, -4], [6, 12, 4]).add(box([0, 4.5, 0], [4.2, 5.4, 2.6], 1.4), body).add(box([0, -0.5, 0], [3.8, 1.6, 2.4], 1), legs).model(),
    head: new Sculpt([-5, -1, -5], [5, 9, 5]).add(ball([0, 3.8, 0], 3.7), skin).paint(box([-1.5, 4, 4], [0.6, 0.8, 2]), eyes, 0.6).paint(box([1.5, 4, 4], [0.6, 0.8, 2]), eyes, 0.6).model(),
    upper: part(4.4, 1.6, body).model(),
    fore: part(4.4, 1.5, skin).model(),
    thigh: part(5, 1.9, legs).model(),
    shin: part(4.4, 1.8, legs).model(),
    weapon: new Sculpt([-3, -3, -2], [3, 17, 2]).add(box([0, 8, 0], [1.3, 8, 0.6]), blade).add(box([0, 0.4, 0], [2.8, 0.7, 0.9]), 0x8a6030).model(),
  };
}

const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};

export class Biped extends THREE.Group {
  readonly parts: Voxels[] = [];
  readonly body: THREE.Group;
  readonly neck: THREE.Group;
  readonly weapon: THREE.Group;
  readonly arms: { shoulder: THREE.Group; elbow: THREE.Group }[] = [];
  readonly legs: { hip: THREE.Group; knee: THREE.Group }[] = [];
  readonly cape: THREE.Group[] = [];
  heading = 0;
  stride = 0;
  going = 0;
  strike = -1;
  side = 1;
  flash = 0;
  heavy = 0;
  private readonly seed = Math.random() * 9;
  private readonly build: Build;
  private swing = 0;
  private clock = 0;

  constructor(kit: Kit = humanoid(), build = person) {
    super();
    this.build = build;
    this.body = group(this, 0, build.hip);
    this.put(this.body, kit.torso);
    this.neck = group(this.body, 0, build.neck);
    this.put(this.neck, kit.head);
    for (const side of [-1, 1]) {
      const shoulder = group(this.body, side * build.shoulder[0], build.shoulder[1]);
      const elbow = group(shoulder, 0, -build.upper);
      this.put(shoulder, kit.upper);
      this.put(elbow, kit.fore);
      this.arms.push({ shoulder, elbow });
      const hip = group(this.body, side * build.spread);
      const knee = group(hip, 0, -build.thigh);
      this.put(hip, kit.thigh);
      this.put(knee, kit.shin);
      this.legs.push({ hip, knee });
    }
    this.weapon = group(this.arms[0].elbow, 0, -build.fore);
    if (kit.weapon) this.put(this.weapon, kit.weapon);
    if (!kit.cape) return;
    const long = -kit.cape.origin.y * 0.92;
    let from = group(this.body, 0, build.shoulder[1] + 1, -build.shoulder[0] * 0.62);
    for (let i = 0; i < 3; i++) {
      this.cape.push(from);
      this.put(from, kit.cape);
      from = group(from, 0, -long);
    }
  }

  private put(to: THREE.Object3D, model: Kit['torso']) {
    const part = new Voxels(model);
    to.add(part);
    this.parts.push(part);
    return part;
  }

  set form(value: number) {
    for (const part of this.parts) part.form = value;
  }

  tip(out: THREE.Vector3, along: number) {
    return this.weapon.localToWorld(out.set(0, along, 0));
  }

  get striking() {
    return this.swing > 0;
  }

  attack(seconds = 0.4) {
    if (this.swing > 0) return false;
    this.swing = seconds;
    this.strike = 0;
    this.side *= -1;
    return true;
  }

  update(dt: number, speed = 0) {
    this.clock += dt;
    this.going = damp(this.going, Math.min(speed / 40, 1), 12, dt);
    this.stride += dt * Math.min(speed, 90) * 0.24;
    if (this.swing > 0) {
      this.strike += dt / this.swing;
      if (this.strike >= 1) [this.swing, this.strike] = [0, -1];
    }
    this.pose(dt, this.clock);
  }

  pose(dt: number, time: number) {
    const { arms: [right, left], legs, body, neck, weapon, build, going, seed, strike } = this;
    const unit = build.hip / 11;
    const breath = Math.sin(time * 2.2 + seed);
    const swing = Math.sin(this.stride) * 0.85 * going;
    this.rotation.y = turn(this.rotation.y, this.heading, 1 - Math.exp(-dt * (unit > 2 ? 4 : 18)));
    body.position.set(0, build.hip - going * 0.5 * unit + breath * 0.15 * unit + Math.abs(Math.sin(this.stride)) * going * 1.1 * unit, 0);
    body.rotation.set(0.05 + going * 0.2, Math.sin(this.stride) * 0.12 * going, 0);
    neck.rotation.set(-going * 0.1, 0, 0);
    right.shoulder.rotation.set(-0.25 + swing * 0.7 + breath * 0.03, 0, -0.2);
    right.elbow.rotation.set(-0.75, 0, 0);
    left.shoulder.rotation.set(-0.2 - swing * 0.9, 0, 0.2);
    left.elbow.rotation.set(-0.5 - going * 0.5, 0, 0);
    weapon.rotation.set(1.35, 0, this.heavy * 0.95);
    legs[0].hip.rotation.set(-0.05 - swing, 0, -0.05);
    legs[0].knee.rotation.set(0.1 + Math.max(Math.cos(this.stride) * going, 0) * 1.1, 0, 0);
    legs[1].hip.rotation.set(-0.05 + swing, 0, 0.05);
    legs[1].knee.rotation.set(0.1 + Math.max(-Math.cos(this.stride) * going, 0) * 1.1, 0, 0);

    if (strike >= 0 && this.heavy) {
      const up = smooth(clamp(strike / 0.55));
      const cut = easeIn(clamp((strike - 0.55) / 0.12));
      const rest = smooth(clamp((strike - 0.78) / 0.22));
      const k = 1 - rest;
      for (const [arm, side] of [[right, 1], [left, -1]] as const) {
        arm.shoulder.rotation.set(lerp(-0.25, lerp(-2.9, -1.05, cut), up * k), 0, side * 0.42 * up * k - side * 0.2 * (1 - up * k));
        arm.elbow.rotation.x = lerp(-0.75, lerp(-0.9, -0.15, cut), up * k);
      }
      weapon.rotation.x = lerp(1.35, lerp(0.5, 1.75, cut), up * k);
      weapon.rotation.z = 0.95 * (1 - up * k);
      body.rotation.x = lerp(0.05, lerp(-0.28, 0.72, cut), up * k);
      body.position.y -= cut * k * 5 * unit * 0.4;
      legs[0].hip.rotation.x -= cut * k * 0.7;
      legs[1].hip.rotation.x += cut * k * 0.2;
      legs[0].knee.rotation.x += cut * k * 0.6;
    } else if (strike >= 0) {
      const { side } = this;
      const cut = smooth(clamp((strike - 0.12) / 0.38));
      const rest = smooth(clamp((strike - 0.62) / 0.38));
      const k = smooth(clamp(strike / 0.12)) * (1 - rest);
      const sweep = lerp(-1.25, 1.35, cut) * side;
      right.shoulder.rotation.set(lerp(-0.25, -1.45, k), sweep * 0.75 * k, 0);
      right.elbow.rotation.x = lerp(-0.75, -0.12, k);
      weapon.rotation.set(lerp(1.35, 1.6, k), 0, -sweep * 0.55 * k);
      body.rotation.y = sweep * 0.7 * k;
      body.rotation.x += 0.16 * k;
      legs[0].hip.rotation.x -= 0.4 * k;
      legs[1].hip.rotation.x += 0.5 * k;
    }
    this.cape.forEach((link, i) => (link.rotation.x = lerp(link.rotation.x, i === 0 ? 0.16 + going * 0.62 + breath * 0.03 : going * (0.12 - i * 0.05) + Math.sin(time * 5 + seed - i * 0.9) * (0.05 + going * 0.12), 1 - Math.exp(-dt * 10))));
    this.flash = damp(this.flash, 0, 10, dt);
    for (const part of this.parts) part.flash = this.flash;
  }
}
