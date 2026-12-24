# Build a dungeon in 15 minutes

You make a small game: a knight, a room full of ghouls and a wall you have to blow up to reach them. You need [Node.js](https://nodejs.org) 20 or newer and a little JavaScript.

![The finished game](starter.png)

## Set up

```
npx https://github.com/dimitritholen/ansi-engine/releases/download/v0.1.1/create-ansi-game-0.1.1.tgz my-game
cd my-game
npm install
npm run dev
```

Open the address it shows. That is the finished game. Play it, then empty `src/main.ts` and build it yourself. The page reloads every time you save.

## 1. Draw the level

```ts
import { Vector2, Vector3 } from 'three';
import { ball, Biped, Debris, Engine, FlowField, humanoid, Light, Sculpt, TextMap, Voxels } from 'ansi-engine';
```

```ts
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
```

And start it:

```js
engine.start(() => engine.follow(map.find('@')[0]));
```

You see a dungeon with torchlight and shadows.

- Every character is a tile of 16 by 16 voxels. Characters you don't describe, such as `@`, become floor.
- `t` gets a lamp, `s` will be a ghoul and `@` is where you start. You pick the letters: `map.find` tells you where they are.
- A colour can be a number, or a function that picks one for every voxel. That is how `bricks` works.
- `Sculpt` makes a model from shapes. `glow: 1` makes it shine; `casts = false` keeps it from blocking its own light.
- A voxel is 1 unit. The floor is 8 thick, so things stand at height 8.

## 2. Walk around

Put this above `engine.start`:

```ts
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
```

and change the start:

```js
engine.start((dt) => walk(dt));
```

- `dt` is the time since the last step, in seconds. Multiply speeds by it and the game runs equally fast on every computer.
- `world.move` stops at walls. The last two numbers are how wide and how tall the body is.
- `Biped` is anything with two arms and two legs. `update` makes it walk, `heading` is where it looks.

## 3. Add ghouls

```ts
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
```

```js
engine.start((dt) => {
  walk(dt);
  hunt(dt);
});
```

- Make the look once (`ghoul`) and use it for everyone. Then a hundred ghouls cost about as much as one.
- `FlowField` knows the way to you from every spot. The ghouls behind the wooden wall can't reach you, so they wait.

## 4. Fight, and break the wall

```ts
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
```

```js
engine.start((dt) => {
  walk(dt);
  hunt(dt);
  fight(dt);
});
```

Left button for the sword, right button for fire. Blow up the brown wall and see who comes through.

- `carve` cuts a ball out of the world. `collapse` finds what has lost its support. `debris` makes both fall.
- `paths.scan` tells the ghouls what has changed: around the hole, and where a piece fell away.

## 5. Win or lose

```ts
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
```

```ts
engine.start((dt) => {
  if (health > 0) {
    walk(dt);
    hunt(dt);
  }
  fight(dt);
  show();
  if ((health <= 0 || foes.length === 0) && engine.input.pressed('Enter')) location.reload();
});
```

That is the whole game.

## Make it yours

- Draw a bigger map. It becomes as large as your text.
- Change `slabs` and `bricks`: wood, moss, a carpet to the exit.
- Change the palette: `new Engine(canvas, { palette: PALETTES.amber })`.
- Load a model from MagicaVoxel: `const [ship] = await loadVox('/ship.vox')`, then `engine.scene.add(new Voxels(ship))`.
- Look at [`game/`](../game) for a complete game with a boss.

## Put it online

`npm run build` makes a folder `dist`. Any web host can serve it, for example GitHub Pages, Cloudflare or itch.io.
