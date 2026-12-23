import * as THREE from 'three';
import { clamp, damp, lerp, Light, Swarm, turn, Voxels, wobble } from 'ansi-engine';
import { Biped } from './biped.ts';
import type { Game } from './game.ts';
import { boss, bossBuild, face, spark } from './models.ts';

type Mood = 'asleep' | 'waking' | 'hunt' | 'slam' | 'beam' | 'call' | 'dying' | 'gone';

const HEALTH = 140;
const LINKS = 150;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class Boss {
  readonly at = v(0, 0, 0);
  readonly rig = new Biped(boss(), bossBuild);
  health = HEALTH;
  mood: Mood = 'asleep';
  private readonly faces: Record<string, Voxels>;
  private readonly screen = new Light(0x50ff90, 46);
  private readonly core = new Light(0xff40e0, 44);
  private readonly beam = new Swarm(spark(), LINKS);
  private readonly mark = v(0, 0, 0);
  private readonly eye = v(0, 0, 0);
  private readonly tmp = v(0, 0, 0);
  private readonly matrix = new THREE.Matrix4();
  private clock = 0;
  private rest = 2;
  private step = 0;
  private bite = 0;
  private struck = false;
  private turnToBeam = false;
  private calls = 0;
  private readonly game: Game;

  constructor(game: Game) {
    this.game = game;
    this.rig.heavy = 1;
    this.faces = Object.fromEntries([['calm', face('☻')], ['angry', face('☼', 0xff50e0)], ['hurt', face('X', 0xff4040)], ['off', face('_', 0x308850)]].map(([name, model]) => [name, new Voxels(model as Voxels['model'])]));
    for (const mesh of Object.values(this.faces)) {
      mesh.position.set(0, 5, 10.6);
      mesh.casts = false;
      mesh.visible = false;
      this.rig.neck.add(mesh);
    }
    this.core.power = 0;
    game.engine.scene.add(this.rig, this.beam);
    game.engine.lighting.add(this.screen);
    game.engine.lighting.add(this.core);
  }

  get awake() {
    return this.mood !== 'asleep' && this.mood !== 'gone';
  }

  get part() {
    return this.health / HEALTH;
  }

  place(at: THREE.Vector3) {
    this.at.copy(at);
    this.health = HEALTH;
    this.mood = 'asleep';
    this.clock = this.calls = this.beam.count = 0;
    this.rest = 1.5;
    this.rig.visible = true;
    this.rig.strike = -1;
    this.rig.heading = this.rig.rotation.y = 0;
    for (const part of this.rig.parts) part.visible = true;
  }

  wake() {
    if (this.mood !== 'asleep') return;
    this.mood = 'waking';
    this.clock = 0;
    this.game.sounds.play('roar');
  }

  private show(name: string) {
    for (const [key, mesh] of Object.entries(this.faces)) mesh.visible = key === name;
  }

  hurt(amount: number, from: THREE.Vector3) {
    if (!this.awake || this.mood === 'dying' || this.mood === 'waking') return;
    const { game } = this;
    this.health = Math.max(this.health - amount, 0);
    this.rig.flash = Math.min(0.25 + amount * 0.06, 0.8);
    game.engine.sparks.say(this.tmp.set(from.x, from.y + 26, from.z), String(amount * 10), amount > 3 ? 13 : 11, 3.4);
    game.sounds.play('hit');
    if (this.health > 0) return;
    this.mood = 'dying';
    this.clock = this.bite = 0;
    this.beam.count = 0;
    this.rig.strike = -1;
    game.falling();
  }

  private trample() {
    const { game: { world }, at } = this;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const spot = this.tmp.set(at.x + Math.sin(a) * 21, 0, at.z + Math.cos(a) * 21);
      for (const y of [14, 28, 42]) if (world.at(spot.x, y, spot.z)) return this.game.blast(v(spot.x, y, spot.z), 11, { hurts: false, quiet: true });
    }
  }

  private slam() {
    const { game, mark, tmp } = this;
    const { hero, engine } = game;
    this.rig.tip(tmp, 50);
    mark.set(tmp.x, game.world.floor, tmp.z);
    game.blast(mark.clone().setY(9), 19, { bottom: 3, hurts: false });
    engine.rig.shake = 1;
    const far = Math.hypot(hero.at.x - mark.x, hero.at.z - mark.z);
    if (far < 34) hero.hurt(24, mark);
    for (const foe of game.horde.all) if (foe.at.distanceTo(mark) < 30) game.horde.kill(foe, mark, 70);
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2;
      engine.sparks.emit({ at: v(mark.x + Math.sin(a) * 13, mark.y + 2, mark.z + Math.cos(a) * 13), glyph: '█▓▒░'[i % 4], speed: v(Math.sin(a) * 95, 6 + Math.random() * 14, Math.cos(a) * 95), pull: -20, life: 0.6, size: [5, 2], colors: [13, 13, 5, 8], glow: 0.4 });
    }
  }

  private fire(dt: number, time: number) {
    const { game, eye, mark, matrix, beam, tmp } = this;
    const { hero, engine } = game;
    const t = this.clock;
    this.rig.neck.localToWorld(eye.set(0, 12, 14));
    if (t < 0.8) {
      mark.set(hero.at.x + (this.turnToBeam ? 60 : -60), game.world.floor, hero.at.z + 14);
      for (let i = 0; i < 2; i++) {
        const from = v((Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, Math.random() * 40).add(eye);
        engine.sparks.emit({ at: from, glyph: '•+*'[i % 3], speed: eye.clone().sub(from).multiplyScalar(2.4), life: 0.4, size: [4, 1], colors: [5, 13, 13, 15], glow: 3 });
      }
      return;
    }
    const lead = tmp.set(hero.at.x - mark.x, 0, hero.at.z - mark.z);
    const far = lead.length();
    mark.addScaledVector(lead.normalize(), Math.min((this.part < 0.4 ? 62 : 54) * dt, far));
    mark.y = game.world.floor - 1;
    beam.count = LINKS;
    for (let i = 0; i < LINKS; i++) {
      const k = (i + ((time * 9) % 1)) / LINKS;
      const wide = 0.7 + 0.5 * Math.sin(k * 50 - time * 40);
      matrix.makeRotationZ(time * 8 + i);
      for (let n = 0; n < 11; n++) matrix.elements[n] *= wide * 1.5;
      matrix.setPosition(lerp(eye.x, mark.x, k) + wobble(time * 22, i) * 0.8, lerp(eye.y, mark.y, k) + wobble(time * 25, i + 9) * 0.8, lerp(eye.z, mark.z, k));
      beam.put(i, matrix, 1, 1, 1, 1.4);
    }
    this.core.position.copy(mark).setY(game.world.floor + 12);
    this.core.power = 3.4 + Math.random();
    engine.rig.shake = Math.max(engine.rig.shake, 0.32);
    game.sounds.play('beam');
    if (hero.at.distanceTo(mark) < 11) hero.hurt(9, mark);
    for (const foe of game.horde.all) if (foe.at.distanceTo(mark) < 10) game.horde.kill(foe, mark, 50);
    this.bite -= dt;
    if (this.bite > 0) return;
    this.bite = 0.07;
    game.blast(mark.clone().setY(game.world.floor + 1), 6, { hurts: false, quiet: true });
    for (let i = 0; i < 4; i++) engine.sparks.emit({ at: mark, glyph: '*▲^☼'[i], speed: v((Math.random() - 0.5) * 70, 40 + Math.random() * 50, (Math.random() - 0.5) * 70), pull: -130, life: 0.7, size: [4, 1], colors: [15, 13, 12, 4], glow: 3 });
  }

  private dying(dt: number) {
    const { game, rig, at } = this;
    this.bite -= dt;
    rig.neck.rotation.z = wobble(this.clock * 14) * 0.3;
    rig.flash = Math.max(rig.flash, Math.random() * 0.3);
    if (this.clock < 3.2) {
      if (this.bite > 0) return;
      this.bite = 0.26;
      const spot = v(at.x + (Math.random() - 0.5) * 50, 20 + Math.random() * 60, at.z + 12);
      game.flare(spot, 0.7);
      game.sounds.play('boom', 0.6);
      const loose = rig.parts.filter((p) => p.visible && p.model !== rig.parts[0].model && p.model !== rig.parts[1].model);
      const part = loose[Math.floor(Math.random() * loose.length)];
      if (!part || Math.random() < 0.4) return;
      game.debris.shatter(part, 70, 260);
      part.visible = false;
      return;
    }
    for (const part of rig.parts) if (part.visible) game.debris.shatter(part, 120, 900);
    rig.visible = false;
    this.mood = 'gone';
    this.screen.power = this.core.power = 0;
    game.blast(v(at.x, 12, at.z), 24, { hurts: false, bottom: 3 });
    game.won();
  }

  update(dt: number, time: number) {
    const { game, rig, at } = this;
    const { hero, world, engine } = game;
    if (this.mood === 'gone') return;
    this.clock += dt;
    this.core.power = damp(this.core.power, 0.9, 6, dt);
    const flicker = 0.8 + 0.2 * wobble(time * 9, 3);
    this.screen.power = (this.mood === 'asleep' ? 1.1 : 1.9) * flicker;
    rig.neck.localToWorld(this.screen.position.set(0, 12, 26));
    this.screen.color.set(this.mood === 'beam' || this.mood === 'slam' ? 0xff40e0 : 0x50ff90);
    if (this.mood !== 'beam') rig.localToWorld(this.core.position.set(0, 50, 30));
    let going = 0;
    const [dx, dz] = [hero.at.x - at.x, hero.at.z - at.z];
    const far = Math.hypot(dx, dz);

    if (this.mood === 'waking') {
      engine.rig.shake = Math.max(engine.rig.shake, 0.35);
      if (this.clock > 1.8) this.mood = 'hunt';
    } else if (this.mood === 'hunt') {
      if (far > 4) rig.heading = Math.atan2(dx, dz);
      this.rest -= dt;
      if (far > 58) {
        going = 1;
        const pace = this.part < 0.4 ? 44 : 34;
        at.x = clamp(at.x + (dx / far) * pace * dt, 44, world.grid.size[0] - 44);
        at.z = clamp(at.z + (dz / far) * pace * dt, 44, 172);
        this.trample();
      }
      if (this.rest <= 0 && hero.alive) {
        this.clock = 0;
        this.struck = false;
        if (this.part < 0.75 - this.calls * 0.25) {
          this.calls++;
          this.mood = 'call';
          game.sounds.play('roar');
        } else if (far < 92 && Math.random() < 0.72) this.mood = 'slam';
        else {
          this.mood = 'beam';
          this.turnToBeam = Math.random() < 0.5;
        }
      }
    } else if (this.mood === 'slam') {
      const t = this.clock / (this.part < 0.5 ? 1.2 : 1.5);
      if (t < 0.5) rig.heading = Math.atan2(dx, dz);
      rig.strike = clamp(t);
      if (!this.struck && t > 0.67) {
        this.struck = true;
        this.slam();
      }
      if (t >= 1) this.calm(this.part < 0.4 ? 0.5 : 1);
    } else if (this.mood === 'beam') {
      this.fire(dt, time);
      rig.heading = Math.atan2(this.mark.x - at.x, this.mark.z - at.z);
      if (this.clock > (this.part < 0.4 ? 4.6 : 3.6)) this.calm(1.4);
    } else if (this.mood === 'call') {
      rig.strike = clamp(this.clock / 1.6) * 0.54;
      engine.rig.shake = Math.max(engine.rig.shake, 0.3);
      if (!this.struck && this.clock > 0.7) {
        this.struck = true;
        game.horde.ring(hero.at, 12 + this.calls * 5, 48);
      }
      if (this.clock > 1.7) this.calm(0.6);
    } else if (this.mood === 'dying') this.dying(dt);

    if (rig.visible) {
      rig.going = damp(rig.going, going, 5, dt);
      const before = Math.sin(this.step);
      this.step += dt * 3.1 * rig.going;
      rig.stride = this.step;
      if (Math.sign(before) !== Math.sign(Math.sin(this.step)) && rig.going > 0.4) {
        engine.rig.shake = Math.max(engine.rig.shake, 0.34);
        game.sounds.play('crash', 0.35);
      }
      rig.position.copy(at);
      rig.pose(dt, time);
      if (this.mood === 'asleep') rig.neck.rotation.x = 0.32;
      if (this.mood === 'beam') rig.neck.rotation.x = 0.3;
      if (this.mood === 'dying') rig.body.rotation.x = 0.3 + wobble(time * 5) * 0.1;
      this.show(this.mood === 'dying' || rig.flash > 0.3 ? 'hurt' : this.mood === 'asleep' ? (time % 1.1 < 0.55 ? 'off' : 'none') : this.mood === 'hunt' ? 'calm' : 'angry');
      rig.neck.rotation.y = this.mood === 'dying' ? 0 : turn(0, rig.heading - rig.rotation.y, 0.6);
    }
  }

  private calm(rest: number) {
    this.mood = 'hunt';
    this.rig.strike = -1;
    this.beam.count = 0;
    this.rest = rest;
  }
}
