import * as THREE from 'three';
import { clamp, damp, Debris, easeOut, Engine, lerp, lettering, Light, PALETTES, smooth, Voxels, wobble, type World } from 'ansi-engine';
import { Boss } from './boss.ts';
import { Hero } from './hero.ts';
import { Horde } from './horde.ts';
import { createLevel, TILE, type Level } from './level.ts';
import { brazier, flame } from './models.ts';
import { Sounds } from './sounds.ts';

type State = 'title' | 'intro' | 'play' | 'dead' | 'won';

interface Bolt {
  node: Voxels;
  light: Light;
  way: THREE.Vector3;
  life: number;
}

interface Heart {
  at: THREE.Vector3;
  life: number;
  clock: number;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HALL = 21 * TILE;
const ARENA = 12.4 * TILE;

export class Game {
  readonly engine: Engine;
  readonly sounds: Sounds;
  world!: World;
  debris!: Debris;
  hero: Hero;
  boss: Boss;
  horde!: Horde;
  state: State = 'title';
  kills = 0;
  private level!: Level;
  private readonly stage = new THREE.Group();
  private readonly fires: { light: Light; flame: Voxels; at: THREE.Vector3 }[] = [];
  private readonly bolts: Bolt[] = [];
  private readonly hearts: Heart[] = [];
  private readonly title = new THREE.Group();
  private readonly flash = new Light(0xff9030, 60);
  private readonly fireball = flame();
  private readonly eye = v(0, 0, 0);
  private clock = 0;
  private slow = 0;
  private message = { text: '', color: 15, left: 0 };
  private hordeUp = false;
  private behind = false;
  private flat = 1;
  private flatGoal = 1;
  private palette = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas);
    this.sounds = new Sounds(this.engine.sound);
    this.build();
    this.hero = new Hero(this);
    this.boss = new Boss(this);
    this.flash.power = 0;
    this.engine.lighting.add(this.flash);
    this.engine.scene.add(this.stage, this.title);
    this.sign();
    this.reset();
    this.look(1);
    this.engine.start((dt, time) => this.update(dt, time));
  }

  private build() {
    const { engine } = this;
    this.level = createLevel();
    this.world = engine.world = this.level.world;
    this.debris?.removeFromParent();
    this.debris = new Debris(this.world);
    engine.scene.add(this.debris);
    this.debris.onland = ({ position, model }) => {
      const reach = Math.max(model.grid.size[0], model.grid.size[2]) / 2 + 8;
      if (model.grid.size[1] < 5) return;
      this.sounds.play('crash', 0.6);
      engine.rig.shake = Math.max(engine.rig.shake, 0.5);
      for (const foe of this.horde.all) if (Math.hypot(foe.at.x - position.x, foe.at.z - position.z) < reach) this.horde.kill(foe, position, 50);
    };
    this.horde = new Horde(this);
    if (this.fires.length) return;
    const bowl = brazier();
    for (const at of this.level.braziers) {
      const base = new Voxels(bowl);
      base.position.copy(at);
      const fire = new Voxels(this.fireball);
      fire.position.copy(at).setY(at.y + 17);
      fire.casts = base.casts = false;
      const light = engine.lighting.add(new Light(0xff8a3c, 40, at.clone().setY(at.y + 27)));
      this.stage.add(base, fire);
      this.fires.push({ light, flame: fire, at });
    }
  }

  private sign() {
    const { title, level: { throne } } = this;
    title.position.set(throne.x, 0, throne.z + 34);
    const rows = innerWidth > innerHeight ? ['NO CARRIER'] : ['NO', 'CARRIER'];
    rows.forEach((text, i) => {
      const word = new Voxels(lettering(text, 0x55ffff, { size: 2, depth: 6, glow: 0.35 }));
      word.position.y = 84 + (rows.length - 1 - i) * 30;
      title.add(word);
    });
  }

  private reset() {
    this.horde.clear();
    for (const bolt of this.bolts) this.drop(bolt);
    this.bolts.length = this.hearts.length = 0;
    this.hero.place(this.level.start);
    this.boss.place(this.level.throne);
    this.kills = this.clock = 0;
    this.hordeUp = this.behind = false;
    for (const at of this.level.graves) if (at.z > HALL + 32) this.horde.spawn(at, false);
  }

  say(text: string, color = 15, seconds = 3) {
    this.message = { text, color, left: seconds };
  }

  nearest(at: THREE.Vector3, reach: number) {
    let best: THREE.Vector3 | undefined;
    for (const foe of this.horde.all) {
      const far = foe.at.distanceTo(at);
      if (far < reach && this.world.sees(v(at.x, at.y + 10, at.z), v(foe.at.x, foe.at.y + 10, foe.at.z))) [best, reach] = [foe.at, far];
    }
    if (!best && this.boss.awake && this.boss.at.distanceTo(at) < 190) return this.boss.at;
    return best;
  }

  slash(at: THREE.Vector3, heading: number, hits: Set<object>) {
    const facing = (x: number, z: number) => Math.cos(Math.atan2(x - at.x, z - at.z) - heading) > 0.1;
    for (const foe of this.horde.all) {
      if (foe.born < 0.5 || hits.has(foe) || Math.hypot(foe.at.x - at.x, foe.at.z - at.z) > 24 || !facing(foe.at.x, foe.at.z)) continue;
      hits.add(foe);
      this.horde.kill(foe, at, 70);
      this.sounds.play('hit');
      this.slow = Math.max(this.slow, 0.035);
      this.engine.rig.shake = Math.max(this.engine.rig.shake, 0.24);
    }
    const { boss } = this;
    if (hits.has(boss) || !boss.awake || Math.hypot(boss.at.x - at.x, boss.at.z - at.z) > 48 || !facing(boss.at.x, boss.at.z)) return;
    hits.add(boss);
    boss.hurt(2, v(at.x + Math.sin(heading) * 20, at.y, at.z + Math.cos(heading) * 20));
    this.slow = Math.max(this.slow, 0.04);
  }

  cast(from: THREE.Vector3, way: THREE.Vector3) {
    const node = new Voxels(this.fireball);
    node.casts = false;
    node.position.copy(from).addScaledVector(way, 8);
    const light = this.engine.lighting.add(new Light(0xff7a28, 40, node.position));
    light.power = 2.6;
    this.engine.scene.add(node);
    this.bolts.push({ node, light, way, life: 1.8 });
    this.sounds.play('cast');
  }

  private drop({ node, light }: Bolt) {
    node.removeFromParent();
    this.engine.lighting.lights.delete(light);
  }

  heart(at: THREE.Vector3) {
    this.hearts.push({ at: at.clone(), life: 14, clock: 0 });
  }

  flare(at: THREE.Vector3, power = 1) {
    const { engine } = this;
    this.flash.position.copy(at).setY(Math.max(at.y, this.world.floor + 8));
    this.flash.power = 5 * power;
    for (let i = 0; i < 44 * power; i++) {
      const way = v(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).normalize().multiplyScalar(30 + Math.random() * 90);
      engine.sparks.emit({ at: way.clone().multiplyScalar(0.09).add(at), glyph: '█▓▒░*☼'[i % 6], speed: way, pull: -60, life: 0.35 + Math.random() * 0.6, size: [6 * power, 1], colors: [i % 5 ? 14 : 15, 14, 12, 4], glow: 0.7 });
    }
  }

  blast(at: THREE.Vector3, radius: number, { bottom = this.world.floor - 3, hurts = true, quiet = false } = {}) {
    const { world, debris, engine, horde, hero, boss } = this;
    const loose = world.carve(at, radius, { bottom, char: this.level.char });
    debris.throw(loose, at, quiet ? 34 : 60, quiet ? 40 : 700);
    const fallen = world.collapse(at, Math.ceil(radius) + 26);
    debris.throw(fallen.loose, at, 20, 120);
    horde.flow.scan(at, radius + 40);
    for (const piece of fallen.pieces) {
      debris.drop(piece, at);
      horde.flow.scan(piece.at, piece.model.radius);
    }
    if (quiet) return;
    this.flare(at);
    this.sounds.play('boom');
    engine.rig.shake = Math.max(engine.rig.shake, clamp(1 - at.distanceTo(hero.at) / 260, 0.2, 0.75));
    const { uShock, uShockPower, uShockSize } = engine.post.look;
    const mark = at.clone().project(engine.rig.camera);
    uShock.value.set(mark.x, mark.y);
    void engine.tween(0.5, (t) => {
      uShockSize.value = t * 1.1;
      uShockPower.value = (1 - t) * 0.7;
    });
    if (!hurts) return;
    for (const foe of horde.all) if (foe.at.distanceTo(v(at.x, foe.at.y, at.z)) < radius + 13) horde.kill(foe, at, 110);
    for (const foe of horde.all) {
      const far = Math.hypot(foe.at.x - at.x, foe.at.z - at.z);
      if (far < radius + 40) foe.push.set(foe.at.x - at.x, foe.at.z - at.z).multiplyScalar(190 / Math.max(far, 1));
    }
    if (Math.hypot(boss.at.x - at.x, boss.at.z - at.z) < radius + 26) boss.hurt(6, at);
    this.slow = Math.max(this.slow, 0.05);
  }

  lost() {
    this.state = 'dead';
    this.sounds.mood = 'none';
    this.sounds.play('lost');
    this.engine.speed = 0.3;
    void this.engine.wait(0.5).then(() => (this.engine.speed = 1));
    this.clock = 0;
  }

  falling() {
    for (const foe of [...this.horde.all]) this.horde.kill(foe, this.boss.at, 60);
    this.sounds.mood = 'none';
    this.engine.speed = 0.35;
    void this.engine.wait(0.55).then(() => (this.engine.speed = 1));
  }

  won() {
    this.state = 'won';
    this.clock = 0;
    this.sounds.play('crash');
    void this.engine.wait(1.2).then(() => this.sounds.play('connect'));
  }

  private async begin() {
    const { engine, title, hero } = this;
    this.state = 'intro';
    engine.sound.unlock();
    this.sounds.play('dial');
    void engine.tween(1.5, (t) => (this.flat = 1 - t));
    this.flatGoal = 0;
    await engine.wait(1.1);
    this.sounds.play('boom');
    engine.rig.shake = 0.8;
    for (const word of title.children) if (word instanceof Voxels) void engine.tween(1.5, (t) => (word.burst = t * 1.7 + 0.001)).then(() => (word.visible = false));
    await engine.wait(0.6);
    const from = { x: engine.rig.look.x, y: engine.rig.look.y, z: engine.rig.look.z, span: engine.rig.span, pitch: engine.rig.pitch, yaw: engine.rig.yaw, fov: engine.rig.fov };
    await engine.tween(2.6, (t) => {
      const goal = this.goal();
      engine.rig.look.set(lerp(from.x, hero.at.x, t), lerp(from.y, hero.at.y + 8, t), lerp(from.z, hero.at.z - 14, t));
      Object.assign(engine.rig, { span: lerp(from.span, goal.span, t), pitch: lerp(from.pitch, goal.pitch, t), yaw: lerp(from.yaw, 0, t), fov: lerp(from.fov, 30, t) });
      engine.focus.copy(engine.rig.look);
    }, smooth);
    this.state = 'play';
    this.sounds.mood = 'calm';
    this.say(engine.input.touch ? 'Drag left to walk. Tap to strike, hold for fire, swipe to dash.' : 'The line is dead. Someone down there is still online.', 11, 5);
  }

  private async again() {
    const { engine } = this;
    const { uFade } = engine.post.look;
    this.state = 'intro';
    await engine.tween(0.5, (t) => (uFade.value = t));
    this.horde.clear();
    this.build();
    this.reset();
    this.look(1);
    await engine.tween(0.6, (t) => (uFade.value = 1 - t));
    this.state = 'play';
    this.sounds.mood = 'calm';
  }

  private goal() {
    const fight = this.boss.awake || this.state === 'won';
    const tall = innerWidth / innerHeight;
    return fight ? { span: Math.max(196, 200 / tall), pitch: 0.52 } : { span: Math.max(128, 130 / tall), pitch: 0.86 };
  }

  private look(ease: number) {
    const { engine: { rig, input, focus }, hero, boss, level: { throne } } = this;
    const tall = innerWidth / innerHeight;
    if (this.state === 'title') {
      rig.look.set(throne.x, 64, throne.z);
      Object.assign(rig, { fov: 52, span: Math.max(158, (tall < 1 ? 165 : 250) / tall), pitch: 0.08 + input.pointer.y * 0.05, yaw: input.pointer.x * 0.3 + wobble(this.engine.time * 0.4) * 0.12 });
      focus.set(throne.x, 0, throne.z + 40);
      return;
    }
    const goal = this.goal();
    const eye = this.eye.copy(hero.at);
    eye.y = this.world.floor + 8;
    if (boss.awake) eye.lerp(this.eye.clone().set(boss.at.x, 64, boss.at.z), boss.mood === 'dying' ? 0.7 : 0.42);
    else if (!input.touch) eye.add(v(input.pointer.x * 14, 0, -input.pointer.y * 12 - 8));
    rig.look.lerp(eye, ease);
    rig.span = lerp(rig.span, goal.span, ease * 0.5);
    rig.pitch = lerp(rig.pitch, goal.pitch, ease * 0.5);
    focus.copy(rig.look).setY(0);
  }

  private triggers() {
    const { hero, boss, horde, level, engine } = this;
    if (!this.hordeUp && hero.at.z < HALL + 26) {
      this.hordeUp = true;
      this.sounds.mood = 'fight';
      this.sounds.play('roar', 0.6);
      engine.rig.shake = 0.5;
      for (const at of level.graves) if (at.z < HALL) for (let i = 0; i < 6; i++) horde.spawn(v(at.x + (i % 3) * 11 - 11, at.y, at.z + Math.floor(i / 3) * 12 - 6), true, Math.random() * 1.6);
      this.say(horde.all.length + ' LEECHERS HAVE JOINED THE CHANNEL', 12, 3.5);
    }
    if (this.hordeUp && !this.behind && horde.all.length < 30) {
      this.behind = true;
      this.sounds.play('roar', 0.5);
      for (let i = 0; i < 40; i++) horde.spawn(v(hero.at.x + ((i % 10) - 4.5) * 14, hero.at.y, HALL + (hero.at.z < HALL - 60 ? 0 : -110) + Math.floor(i / 10) * 11), true, Math.random());
      this.say('* NETSPLIT: ' + horde.all.length + ' MORE BEHIND YOU', 12, 3);
    }
    if (boss.mood === 'asleep' && hero.at.z < ARENA) {
      boss.wake();
      hero.health = hero.mana = 100;
      this.sounds.mood = 'boss';
      this.say('THE SYSOP: "WHO GAVE YOU ACCESS?"', 13, 3.5);
    }
  }

  private keys() {
    const { engine, state } = this;
    const { input, sound } = engine;
    const names = Object.values(PALETTES);
    names.forEach((palette, i) => {
      if (!input.pressed('Digit' + (i + 1)) || this.palette === i) return;
      this.palette = i;
      engine.ansi.use(palette);
      this.say('PALETTE: ' + palette.name, 15, 1.5);
    });
    if (input.pressed('Tab') && state !== 'title') this.flatGoal = this.flatGoal ? 0 : 1;
    if (input.pressed('KeyM')) sound.mute();
    if (input.pressed('KeyP')) this.save();
    if (state === 'title' && input.pressed('Enter', 'Space', 'Mouse0', 'Tap', 'Pad0', 'Pad9')) void this.begin();
    if ((state === 'dead' || state === 'won') && this.clock > 1.6 && input.pressed('Enter', 'Space', 'Mouse0', 'Tap', 'Pad0', 'Pad9')) void this.again();
  }

  private save() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([this.engine.snapshot('No Carrier')]));
    link.download = 'NOCARR.ANS';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    this.say('SAVED NOCARR.ANS', 10, 1.5);
  }

  private update(raw: number, time: number) {
    const { engine, hero, boss, horde, debris, world } = this;
    this.slow = Math.max(this.slow - raw, 0);
    const dt = this.slow > 0 ? raw * 0.12 : raw;
    this.clock += raw;
    this.keys();
    if (this.state === 'play') this.triggers();
    hero.update(dt, time);
    horde.update(dt, time);
    boss.update(dt, time);
    debris.update(dt);

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      const { position } = bolt.node;
      bolt.life -= dt;
      position.addScaledVector(bolt.way, 190 * dt);
      bolt.node.rotation.set(time * 9, time * 7, 0);
      bolt.light.position.copy(position);
      engine.sparks.emit({ at: position, glyph: '█▓▒*'[Math.floor(Math.random() * 4)], speed: v((Math.random() - 0.5) * 22, 10 + Math.random() * 14, (Math.random() - 0.5) * 22), life: 0.45, size: [5.5, 1], glow: 2 });
      const met = world.at(position.x, position.y, position.z) || horde.all.some((foe) => foe.at.distanceTo(v(position.x, foe.at.y, position.z)) < 8) || (boss.awake && Math.hypot(boss.at.x - position.x, boss.at.z - position.z) < 24);
      if (!met && bolt.life > 0) continue;
      this.bolts.splice(i, 1);
      this.drop(bolt);
      this.blast(position.clone().addScaledVector(bolt.way, 5), 16);
    }

    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const heart = this.hearts[i];
      heart.life -= dt;
      heart.clock -= dt;
      if (heart.clock <= 0) {
        heart.clock = 0.12;
        engine.sparks.emit({ at: v(heart.at.x, heart.at.y + 9 + Math.sin(time * 4) * 2, heart.at.z), glyph: '♥', life: 0.14, size: [6, 6], colors: [12, 12, 12, 12] });
      }
      const taken = hero.alive && heart.at.distanceTo(hero.at) < 15;
      if (taken) {
        hero.health = Math.min(hero.health + 15, 100);
        engine.sparks.say(v(hero.at.x, hero.at.y + 30, hero.at.z), '+15', 10);
        this.sounds.play('heal');
      }
      if (taken || heart.life <= 0) this.hearts.splice(i, 1);
    }

    this.fires.forEach(({ light, flame: fire, at }, i) => {
      const flicker = 1 + wobble(time * 6, i) * 0.2;
      light.power = 2.1 * flicker;
      fire.scale.set(0.9, 1.15 * flicker, 0.9);
      fire.rotation.y = time * 2 + i;
      if (Math.abs(at.z - engine.focus.z) < 220 && Math.random() < dt * 16) engine.sparks.emit({ at: v(at.x + (Math.random() - 0.5) * 7, at.y + 19, at.z + (Math.random() - 0.5) * 7), glyph: '▓▒░*°'[Math.floor(Math.random() * 5)], speed: v((Math.random() - 0.5) * 5, 16 + Math.random() * 12, (Math.random() - 0.5) * 5), life: 0.7 + Math.random() * 0.5, size: [4, 1], colors: [14, 12, 4, 8], glow: 0.6 });
    });
    this.flash.power = damp(this.flash.power, 0, 7, dt);

    if (this.state !== 'intro') {
      this.look(this.state === 'title' ? 1 : 1 - Math.exp(-raw * 5));
      if (this.state !== 'title') this.flat = damp(this.flat, this.flatGoal, 7, raw);
      if (Math.abs(this.flat - this.flatGoal) < 0.004) this.flat = this.flatGoal;
    }
    engine.post.look.uFlat.value = this.flat;
    const cut = this.state === 'title' || this.state === 'won' ? 0 : 30;
    engine.lighting.uniforms.uCut.value.set(hero.at.x, world.floor + 5, hero.at.z, cut);
    engine.lighting.uniforms.uFog.value.set(engine.rig.span * 1.25, engine.rig.span * 2.1);
    this.message.left -= raw;
    this.draw(time);
  }

  private draw(time: number) {
    const { engine: { text, input }, hero, boss, state, message } = this;
    const { cols, rows } = text;
    text.clear();
    const blink = time % 1 < 0.6;
    if (state === 'title') {
      if (cols < 60) text.center(3, ' N O   C A R R I E R ', 11, 0);
      text.center(rows - 9, 'A DUNGEON MADE OF TEXT', 15, 0);
      if (blink) text.center(rows - 7, input.touch || cols < 60 ? ' TAP TO DIAL IN ' : ' PRESS ENTER TO DIAL IN ', 0, 11);
      const keys = ['WASD move   MOUSE aim   LEFT strike   RIGHT fire   SPACE dash', 'TAB text mode   1-5 palette   P save as .ANS   M mute'];
      if (cols > 64) keys.forEach((line, i) => text.center(rows - 4 + i, line, i ? 8 : 7, 0));
      return;
    }
    if (state === 'intro') return;
    const wide = Math.min(Math.floor(cols * 0.3), 30);
    text.put(2, rows - 3, '♥', 12);
    text.bar(4, rows - 3, wide, hero.health / 100, hero.health < 30 && blink ? 15 : 12, 4);
    text.put(2, rows - 2, '♦', 11);
    text.bar(4, rows - 2, wide, hero.mana / 100, hero.mana < 25 ? 8 : 11, 1);
    const count = 'KICKED ' + String(this.kills).padStart(3, '0');
    text.put(cols - count.length - 2, rows - 2, count, 14);
    if (boss.awake) {
      const long = Math.min(cols - 8, 64);
      const x = Math.floor((cols - long) / 2);
      text.center(0, ' THE SYSOP ', 0, 13);
      text.bar(x, 1, long, boss.part, boss.rig.flash > 0.2 ? 15 : 13, 5);
    }
    if (message.left > 0) {
      const shown = message.text.slice(0, Math.ceil(message.text.length * easeOut(clamp(4 - message.left + 1))));
      const lines = shown.length > cols - 6 ? shown.match(new RegExp('.{1,' + (cols - 8) + '}(\\s|$)', 'g')) ?? [shown] : [shown];
      lines.forEach((line, i) => text.center(Math.floor(rows * 0.2) + i, ' ' + line.trim() + ' ', message.color, 0));
    }
    if ((state === 'dead' || state === 'won') && this.clock > 0.9) {
      const won = state === 'won';
      const width = Math.min(44, cols - 2);
      const [x, y] = [Math.floor((cols - width) / 2), Math.floor(rows / 2) - 4];
      text.box(x, y, width, 8, won ? 10 : 12, 0);
      text.center(y + 2, won ? 'CONNECT 57600' : 'NO CARRIER', 15, 0);
      text.center(y + 3, won ? 'The board is yours now.' : 'The connection was lost.', 7, 0);
      text.center(y + 4, this.kills + ' leechers kicked', 14, 0);
      if (blink && this.clock > 1.6) text.center(y + 6, won ? ' ENTER: call again ' : ' ENTER: redial ', 0, won ? 10 : 12);
    }
  }
}
