import * as THREE from 'three';
import { Biped, clamp, damp, Light } from 'ansi-engine';
import type { Game } from './game.ts';
import { hero, heroBuild } from './models.ts';

const SWING = 0.38;
const DASH = 0.2;

export class Hero {
  readonly at = new THREE.Vector3();
  readonly rig = new Biped(hero(), heroBuild);
  readonly glow = new Light(0x66d8ff, 26);
  health = 100;
  mana = 100;
  safe = 0;
  private readonly speed = new THREE.Vector3();
  private readonly push = new THREE.Vector2();
  private readonly stick = new THREE.Vector2();
  private readonly aim = new THREE.Vector3();
  private readonly tip = new THREE.Vector3();
  private readonly way = new THREE.Vector2();
  private readonly hits = new Set<object>();
  private swing = 0;
  private dash = 0;
  private rest = 0;
  private burn = 0;
  private fall = 0;
  private readonly game: Game;

  constructor(game: Game) {
    this.game = game;
    this.glow.shadow = false;
    game.engine.scene.add(this.rig);
    game.engine.lighting.add(this.glow);
  }

  get alive() {
    return this.health > 0;
  }

  place(at: THREE.Vector3) {
    this.at.copy(at);
    this.health = this.mana = 100;
    this.fall = this.dash = this.swing = 0;
    this.speed.set(0, 0, 0);
    this.push.set(0, 0);
    this.rig.visible = true;
    this.rig.heading = this.rig.rotation.y = Math.PI;
    this.rig.form = 1;
  }

  hurt(amount: number, from: THREE.Vector3) {
    if (!this.alive || this.safe > 0 || this.dash > 0 || this.game.boss.health <= 0) return;
    const { engine, sounds, debris } = this.game;
    this.health = Math.max(this.health - amount, 0);
    this.safe = 0.3;
    this.rig.flash = 0.55;
    this.push.set(this.at.x - from.x, this.at.z - from.z).normalize().multiplyScalar(60 + amount * 2);
    engine.rig.shake = Math.max(engine.rig.shake, 0.3 + amount / 60);
    engine.sparks.say(this.tip.copy(this.at).setY(this.at.y + 30), '-' + amount, 12);
    sounds.play('hurt');
    if (this.alive) return;
    for (const part of this.rig.parts) debris.shatter(part, 60, 60);
    this.rig.visible = false;
    this.game.lost();
  }

  update(dt: number, time: number) {
    const { engine, sounds, world } = this.game;
    const { input } = engine;
    const { at, rig, stick, speed, push } = this;
    this.glow.position.set(at.x, at.y + 22, at.z);
    this.glow.power = this.alive ? 0.55 : 0;
    if (!this.alive) return;
    const playing = this.game.state === 'play';
    this.safe = Math.max(this.safe - dt, 0);
    this.rest = Math.max(this.rest - dt, 0);
    this.mana = Math.min(this.mana + dt * 13, 100);
    if (playing) input.axis(stick);
    else stick.set(0, 0);
    const going = stick.length();

    const direct = input.touch || input.move.lengthSq() > 0;
    if (direct) {
      const foe = this.game.nearest(at, 90);
      if (foe) this.aim.copy(foe);
      else if (going > 0.1) this.aim.set(at.x + stick.x * 60, at.y, at.z + stick.y * 60);
    } else engine.rig.ground(input.pointer.x, input.pointer.y, at.y + 10, this.aim);

    if (playing && this.rest === 0 && input.pressed('Space', 'ShiftLeft', 'Pad0', 'Swipe')) {
      this.dash = DASH;
      this.rest = 0.62;
      this.way.copy(going > 0.1 ? stick : this.way.set(Math.sin(rig.heading), Math.cos(rig.heading))).normalize();
      sounds.play('dash');
    }
    const pace = this.swing > 0 ? 34 : 66;
    speed.x = damp(speed.x, stick.x * pace, 14, dt);
    speed.z = damp(speed.z, stick.y * pace, 14, dt);
    let [vx, vz] = [speed.x + push.x, speed.z + push.y];
    if (this.dash > 0) {
      this.dash -= dt;
      [vx, vz] = [this.way.x * 250, this.way.y * 250];
      if (Math.random() < 0.8) engine.sparks.emit({ at: this.tip.set(at.x, at.y + 5 + Math.random() * 18, at.z), glyph: '░▒▓'[Math.floor(Math.random() * 3)], life: 0.35, size: [5, 2], colors: [15, 11, 3, 1], glow: 1 });
    }
    push.multiplyScalar(Math.exp(-dt * 9));
    world.move(at, vx * dt, vz * dt, 4, 20);
    const ground = world.ground(at.x, at.z, at.y + 6);
    this.fall = ground < at.y - 0.5 ? this.fall + 200 * dt : 0;
    at.y = this.fall ? Math.max(at.y - this.fall * dt, ground) : damp(at.y, ground, 22, dt);
    this.burn -= dt;
    if (at.y < world.floor - 3.5 && ground <= 3 && this.burn <= 0) {
      this.burn = 0.5;
      this.safe = 0;
      this.hurt(12, at);
      for (let i = 0; i < 10; i++) engine.sparks.emit({ at, glyph: '^*▲'[i % 3], speed: new THREE.Vector3((Math.random() - 0.5) * 40, 30 + Math.random() * 40, (Math.random() - 0.5) * 40), pull: -80, life: 0.7, size: [4, 1], glow: 2 });
    }

    if (playing && this.swing <= 0 && input.down('Mouse0', 'KeyJ', 'Pad2') || playing && input.pressed('Touch', 'Tap') && !input.pressed('Hold', 'Swipe')) {
      if (this.swing <= 0) {
        this.swing = 1;
        rig.side *= -1;
        this.hits.clear();
        sounds.play('swing');
      }
    }
    if (playing && input.pressed('Mouse2', 'KeyK', 'KeyE', 'Pad3', 'Pad7', 'Hold')) {
      if (this.mana >= 25) {
        this.mana -= 25;
        const from = this.tip.set(at.x, at.y + 13, at.z);
        this.game.cast(from, new THREE.Vector3(this.aim.x - at.x, 0, this.aim.z - at.z).normalize());
      } else sounds.play('empty');
    }
    const face = Math.atan2(this.aim.x - at.x, this.aim.z - at.z);
    if (direct && !this.game.nearest(at, 90)) {
      if (going > 0.1) rig.heading = Math.atan2(stick.x, stick.y);
    } else if (playing) rig.heading = face;

    if (this.swing > 0) {
      this.swing -= dt / SWING;
      const t = 1 - this.swing;
      rig.strike = clamp(t);
      if (t > 0.14 && t < 0.58) {
        this.game.slash(at, rig.heading, this.hits);
        for (const along of [19, 13]) engine.sparks.emit({ at: rig.tip(this.tip, along), glyph: along > 15 ? '▓' : '░', life: 0.2, size: [2.6, 1], colors: [11, 11, 3, 1], glow: 0.3 });
      }
    } else rig.strike = -1;
    rig.going = damp(rig.going, Math.min(Math.hypot(speed.x, speed.z) / 60, 1), 14, dt);
    rig.stride += dt * 15 * rig.going;
    rig.position.copy(at);
    rig.pose(dt, time);
  }
}
