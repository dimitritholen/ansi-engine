import { Vector2, Vector3 } from 'three';
import { ball, Biped, Debris, Engine, FlowField, humanoid, Light, Sculpt, TextMap, Voxels } from 'ansi-engine';

const map = new TextMap(`
################
#t....s..s....t#
#..............#
#....s....s....#
#..............#
#t............t#
#######%%#######
#t............t#
#..##......##..#
#..##..s...##..#
#..............#
#t.....@......t#
################`);

const slabs = (x: number, y: number, z: number) => (x % 8 === 0 || z % 8 === 0 ? 0x2c2834 : 0x665c78);
const bricks = (x: number, y: number, z: number) => (y % 6 === 5 || (x + z + (y % 12 < 6 ? 0 : 6)) % 12 === 0 ? 0x2c2834 : 0x8c8494);

const engine = new Engine(document.querySelector('canvas')!);
const world = (engine.world = map.build({
  '.': { floor: slabs },
  '#': { wall: bricks, height: 28 },
  '%': { wall: 0xb07840, height: 20 },
}));

const flame = new Sculpt([-5, -5, -5], [5, 7, 5]).add(ball([0, 0, 0], [3, 5, 3]), 0xffa030, { glow: 1 }).model();
for (const at of map.find('t')) {
  const fire = new Voxels(flame);
  fire.position.copy(at.setY(20));
  fire.casts = false;
  engine.scene.add(fire);
  engine.lighting.add(new Light(0xff8833, 45, at));
}

const hero = new Biped(humanoid({ body: 0x3366ff }));
const stick = new Vector2();
const aim = new Vector3();
hero.position.copy(map.find('@')[0]);
engine.scene.add(hero);
engine.rig.pitch = 0.85;
engine.follow(hero.position);

function walk(dt: number) {
  const { input, rig } = engine;
  const { position } = hero;
  input.axis(stick);
  world.move(position, stick.x * 60 * dt, stick.y * 60 * dt, 4, 20);
  position.y = world.ground(position.x, position.z, position.y + 6);
  rig.ground(input.pointer.x, input.pointer.y, position.y + 10, aim);
  hero.heading = Math.atan2(aim.x - position.x, aim.z - position.z);
  hero.update(dt, stick.length() * 60);
  engine.follow(position, dt);
}

const ghoul = humanoid({ body: 0x44aa44, skin: 0x7c9c60, eyes: 0xff3020 });
const foes = map.find('s').map((at) => {
  const foe = new Biped(ghoul);
  foe.position.copy(at);
  engine.scene.add(foe);
  return foe;
});
const paths = new FlowField(world);
const way = new Vector3();
let health = 100;

function hunt(dt: number) {
  paths.aim(hero.position);
  for (const foe of foes) {
    const { position } = foe;
    const far = position.distanceTo(hero.position);
    const queued = foes.some((other) => other !== foe && other.position.distanceTo(position) < 9 && other.position.distanceTo(hero.position) < far);
    const walking = far > 15 && !queued && paths.distance(position) < 400;
    if (walking) {
      paths.steer(position, way);
      world.move(position, way.x * 34 * dt, way.z * 34 * dt, 3, 20);
    } else if (far <= 15 && foe.attack(0.8)) health -= 8;
    position.y = world.ground(position.x, position.z, position.y + 6);
    foe.heading = Math.atan2(hero.position.x - position.x, hero.position.z - position.z);
    foe.update(dt, walking ? 34 : 0);
  }
}

const debris = new Debris(world);
const flash = engine.lighting.add(new Light(0xffaa44, 50));
let rest = 0;
flash.power = 0;
engine.scene.add(debris);

function kill(foe: Biped) {
  for (const part of foe.parts) debris.shatter(part, 60, 20);
  foe.removeFromParent();
  foes.splice(foes.indexOf(foe), 1);
  engine.sparks.say(foe.position.clone().setY(34), 'KICKED', 14);
  engine.sound.play('kill', [{ wave: 'noise', from: 4000, to: 200, length: 0.15 }]);
}

function strike() {
  if (!hero.attack(0.35)) return;
  const front = new Vector3(Math.sin(hero.heading), 0, Math.cos(hero.heading)).multiplyScalar(12).add(hero.position);
  for (const foe of [...foes]) if (foe.position.distanceTo(front) < 16) kill(foe);
}

function explode() {
  const at = hero.position.clone().setY(hero.position.y + 10);
  const step = aim.clone().sub(at).setY(0).normalize().multiplyScalar(2);
  for (let i = 0; i < 40 && !world.at(at.x, at.y, at.z); i++) at.add(step);
  debris.throw(world.carve(at, 13), at);
  const fallen = world.collapse(at);
  debris.throw(fallen.loose, at);
  paths.scan(at, 54);
  for (const piece of fallen.pieces) {
    debris.drop(piece, at);
    paths.scan(piece.at, piece.model.radius);
  }
  for (const foe of [...foes]) if (foe.position.distanceTo(at) < 26) kill(foe);
  flash.position.copy(at);
  flash.power = 5;
  engine.rig.shake = 0.6;
  engine.sound.play('boom', [{ wave: 'noise', from: 3000, to: 60, length: 0.9, gain: 0.8 }]);
  rest = 1;
}

function fight(dt: number) {
  const { input, sound } = engine;
  rest = Math.max(rest - dt, 0);
  flash.power *= Math.exp(-dt * 8);
  if (health <= 0) return debris.update(dt);
  if (input.pressed('Mouse0', 'Mouse2')) sound.unlock();
  if (input.down('Mouse0')) strike();
  if (input.pressed('Mouse2') && rest === 0) explode();
  debris.update(dt);
}

function show() {
  const { text } = engine;
  text.clear();
  text.put(2, text.rows - 3, '♥', 12);
  text.bar(4, text.rows - 3, 24, health / 100, 12, 4);
  text.put(2, text.rows - 2, '☼', 14);
  text.bar(4, text.rows - 2, 24, 1 - rest, 14, 6);
  text.put(text.cols - 12, text.rows - 2, 'LEFT: ' + foes.length, 15);
  if (health > 0 && foes.length > 0) return;
  text.center(text.rows / 2 - 1, health > 0 ? ' THE BOARD IS YOURS ' : ' NO CARRIER ', 0, health > 0 ? 10 : 12);
  text.center(text.rows / 2 + 1, ' Press Enter to play again ', 15, 0);
}

engine.start((dt) => {
  if (health > 0) {
    walk(dt);
    hunt(dt);
  }
  fight(dt);
  show();
  if ((health <= 0 || foes.length === 0) && engine.input.pressed('Enter')) location.reload();
});
