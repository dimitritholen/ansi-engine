import * as THREE from 'three';
import { clamp, damp, easeOut, FlowField } from 'ansi-engine';
import { Biped } from './biped.ts';
import type { Game } from './game.ts';
import { boneBuild, bones } from './models.ts';

export interface Leecher {
  rig: Biped;
  at: THREE.Vector3;
  push: THREE.Vector2;
  pace: number;
  born: number;
  windup: number;
  rest: number;
  awake: boolean;
  dead: boolean;
}

const KITS = [bones(0x3a5cc0, 0xff3020), bones(0x8a2ca8, 0xffd020), bones(0x2f8a40, 0x40ffff)];

export class Horde {
  readonly all: Leecher[] = [];
  readonly flow: FlowField;
  private clock = 0;
  private quiet = 0;
  private readonly steer = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private readonly game: Game;

  constructor(game: Game) {
    this.game = game;
    this.flow = new FlowField(game.world);
  }

  spawn(at: THREE.Vector3, awake = true, delay = 0) {
    const { engine, world } = this.game;
    if (world.blocked(at.x, world.floor + 6, at.z, 3, 12)) return;
    const rig = new Biped(KITS[Math.floor(Math.random() * KITS.length)], boneBuild);
    const size = 0.94 + Math.random() * 0.22;
    rig.scale.setScalar(size);
    rig.heading = rig.rotation.y = Math.random() * 6;
    rig.form = 0;
    engine.scene.add(rig);
    this.all.push({ rig, at: at.clone(), push: new THREE.Vector2(), pace: 36 + Math.random() * 20, born: -delay, windup: 0, rest: Math.random() * 0.6, awake, dead: false });
  }

  ring(at: THREE.Vector3, count: number, radius: number) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.spawn(new THREE.Vector3(at.x + Math.sin(a) * radius, this.game.world.floor, at.z + Math.cos(a) * radius), true, i * 0.05);
    }
  }

  clear() {
    for (const { rig } of this.all) rig.removeFromParent();
    this.all.length = 0;
  }

  kill(foe: Leecher, from: THREE.Vector3, force: number) {
    if (foe.dead) return;
    const { debris, engine, sounds } = this.game;
    foe.dead = true;
    foe.rig.removeFromParent();
    for (const part of foe.rig.parts) debris.shatter(part, force, 9);
    if (engine.time > this.quiet) {
      this.quiet = engine.time + 0.35;
      engine.sparks.say(this.spot.copy(foe.at).setY(foe.at.y + 26), ['OWNED', 'K-LINED', 'KICKED', 'BANNED', '/PART', 'LAMER'][Math.floor(Math.random() * 6)], 14, 3);
    }
    for (let i = 0; i < 5; i++) engine.sparks.emit({ at: this.spot.set(foe.at.x, foe.at.y + 12, foe.at.z), glyph: '☼*•≡'[i % 4], speed: new THREE.Vector3(foe.at.x - from.x, 14, foe.at.z - from.z).normalize().multiplyScalar(30 + Math.random() * 40).add(new THREE.Vector3((Math.random() - 0.5) * 50, 30, (Math.random() - 0.5) * 50)), pull: -120, life: 0.6, size: [3, 1], colors: [15, 11, 9, 1], glow: 1 });
    sounds.play('bones', 0.8);
    this.game.kills++;
    if (Math.random() < 0.1) this.game.heart(foe.at);
  }

  update(dt: number, time: number) {
    const { game, flow, all, steer } = this;
    const { hero, world, sounds } = game;
    this.clock -= dt;
    if (this.clock <= 0) {
      this.clock = 0.2;
      flow.aim(hero.at);
    }
    for (let i = 0; i < all.length; i++) {
      const foe = all[i];
      const { rig, at, push } = foe;
      foe.born += dt;
      rig.form = easeOut(clamp(foe.born / 0.9));
      if (foe.born < 0.9) {
        rig.position.copy(at);
        rig.pose(dt, time);
        continue;
      }
      const [dx, dz] = [hero.at.x - at.x, hero.at.z - at.z];
      const far = Math.hypot(dx, dz);
      if (!foe.awake) foe.awake = game.state === 'play' && far < 74 && flow.distance(at) < 150;
      let going = 0;
      foe.rest = Math.max(foe.rest - dt, 0);
      if (foe.windup > 0) {
        const before = foe.windup;
        foe.windup -= dt / 0.56;
        const t = 1 - foe.windup;
        rig.strike = clamp(t * 0.86);
        if (before > 0.42 && foe.windup <= 0.42 && far < 19 && Math.abs(hero.at.y - at.y) < 9) hero.hurt(8, at);
        if (foe.windup <= 0) {
          rig.strike = -1;
          foe.rest = 0.3 + Math.random() * 0.6;
        }
      } else if (foe.awake && hero.alive && game.state === 'play') {
        rig.heading = Math.atan2(dx, dz);
        if (far < 17 && foe.rest === 0) {
          foe.windup = 1;
          rig.side = Math.random() < 0.5 ? -1 : 1;
          sounds.play('swing', 0.4);
        } else if (far > 11) {
          if (far < 46 && world.sees(this.spot.set(at.x, at.y + 8, at.z), hero.at.clone().setY(hero.at.y + 8))) steer.set(dx / far, 0, dz / far);
          else flow.steer(at, steer);
          if (steer.lengthSq()) {
            going = 1;
            if (far > 20) rig.heading = Math.atan2(steer.x, steer.z);
            push.x += steer.x * foe.pace * dt * 7;
            push.y += steer.z * foe.pace * dt * 7;
          }
        }
      }
      for (let j = 0; j < all.length; j++) {
        if (i === j) continue;
        const [ox, oz] = [at.x - all[j].at.x, at.z - all[j].at.z];
        const near = ox * ox + oz * oz;
        if (near > 81 || near < 1e-4) continue;
        const d = Math.sqrt(near);
        push.x += (ox / d) * (9 - d) * dt * 80;
        push.y += (oz / d) * (9 - d) * dt * 80;
      }
      push.multiplyScalar(Math.exp(-dt * 7));
      const edge = world.ground(at.x + push.x * 0.08, at.z + push.y * 0.08, at.y + 6) <= 3 && Math.hypot(push.x, push.y) < 90;
      if (edge) push.multiplyScalar(-0.4);
      world.move(at, push.x * dt, push.y * dt, 3, 16);
      const ground = world.ground(at.x, at.z, at.y + 6);
      at.y = ground > at.y ? damp(at.y, ground, 20, dt) : Math.max(at.y - 60 * dt, ground);
      rig.going = damp(rig.going, going, 9, dt);
      rig.stride += dt * foe.pace * 0.36 * rig.going;
      rig.position.copy(at);
      rig.pose(dt, time);
      if (at.y <= 3.2) this.kill(foe, at, 30);
    }
    for (let i = all.length - 1; i >= 0; i--) if (all[i].dead) all.splice(i, 1);
  }
}
