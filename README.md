# ansi-engine

3D games in 16 colours and `░▒▓█`. An ANSI voxel engine for [Three.js](https://threejs.org).

**[Play the demo in your browser](https://dimitritholen.github.io/ansi-engine/)** · [Build a dungeon in 15 minutes](docs/tutorial.md)

![A knight faces a giant with a CRT monitor for a head](docs/boss.png)

It is not a text filter over a 3D picture. Every side of every voxel picks its own two colours and its own character, so the pattern sits on the model and moves with it.

- **Real light.** Up to 16 lamps at once, and every one of them can cast shadows through the voxel world, also from things that move.
- **Everything breaks.** Carve a hole in the world and what no longer has support falls down.
- **Crowds.** The same model a hundred times is one draw call. You don't have to do anything for it.
- **No assets needed.** Font, palettes and sounds are in the code. Sculpt models with a few shapes, or load them from [MagicaVoxel](https://ephtracy.github.io).
- **Any palette.** VGA, CGA, C64, amber, Game Boy, or your own 16 colours. Switch while the game runs.
- **Text mode.** Turn the picture into real character cells and back, or save the frame as an `.ANS` file.

## Start your own game

```
npx https://github.com/dimitritholen/ansi-engine/releases/download/v0.1.0/create-ansi-game-0.1.0.tgz my-game
cd my-game
npm install
npm run dev
```

You get a small game that already works: a hero, ghouls, a sword, fire and a wall to blow up, in one file of about 150 lines. Change it into yours. The [tutorial](docs/tutorial.md) builds the same game step by step.

![The starter game](docs/starter.png)

You need Node.js 20 or newer and some JavaScript or TypeScript. In a project you already have:

```
npm install three https://github.com/dimitritholen/ansi-engine/releases/download/v0.1.0/ansi-engine-0.1.0.tgz
```

## Your first scene

```ts
import { ball, box, Engine, Light, Sculpt, Voxels } from 'ansi-engine';

const engine = new Engine(document.querySelector('canvas')!);
const planet = new Voxels(
  new Sculpt([-30, -30, -30], [30, 30, 30])
    .add(ball([0, 0, 0], 24), 0x4488ff)
    .cut(box([0, 0, 0], [30, 5, 30]))
    .add(ball([0, 0, 0], 13), 0xff6622, { glow: 1 })
    .model(),
);

engine.scene.add(planet);
engine.lighting.add(new Light(0xffaa66, 60)).position.set(-50, 40, 50);
engine.rig.span = 90;
engine.start((dt) => (planet.rotation.y += dt));
```

The canvas needs a size in CSS. `Voxels` is a normal `Object3D`: put it in groups, move it, turn it.

## A world you can break

```ts
const world = new World([128, 64, 128]);        // multiples of 32, at most 64 high
const stone = world.grid.color(0x808080);
world.grid.box(0, 0, 0, 128, 8, 128, stone);    // the floor is 8 voxels thick
world.grid.box(60, 8, 60, 68, 48, 68, stone);   // a pillar
engine.world = world.build();

const debris = new Debris(world);
engine.scene.add(debris);

const at = new Vector3(64, 14, 64);
debris.throw(world.carve(at, 8), at);
for (const piece of world.collapse(at).pieces) debris.drop(piece, at);

engine.start((dt) => debris.update(dt));
```

## The demo

**NO CARRIER** is a small dungeon crawler in `game/`. A dead BBS, a hundred leechers and a SysOp who doesn't like visitors.

```
git clone https://github.com/dimitritholen/ansi-engine
cd ansi-engine
npm install
npm run dev
```

| | |
|---|---|
| WASD, mouse | walk, aim |
| Left, right mouse button | sword, fire (fire breaks walls) |
| Space | dash |
| Tab | play in text mode |
| 1 to 5 | palette |
| P | save the screen as `NOCARR.ANS` |

Touch screens work too. There is gamepad support, but nobody has tested it yet.

![The same scene in four palettes](docs/palettes.png)

## What is in it

| | |
|---|---|
| `Engine` | loop, camera, `follow`, `tween`, `wait`, `snapshot` |
| `Sculpt`, `loadVox`, `lettering` | make models |
| `TextMap` | turn a drawing in text into a level |
| `Biped`, `humanoid` | characters that walk and strike |
| `World` | `carve`, `collapse`, `move` with collisions, `sees`, `ground` |
| `FlowField` | paths for a crowd, also through the holes you make |
| `Debris`, `Glyphs` | flying voxels, particles made of characters |
| `TextLayer` | text, boxes and bars on top of the picture |
| `Input` | keyboard, mouse, touch, gamepad |
| `Synth` | sound effects and music without files |

There is no editor, no network code and no general physics engine. `game/` shows how the parts work together.

## Good to know

- It needs WebGL 2. When the picture is too slow, the engine lowers the resolution by itself.
- A model or world has at most 255 colours before the light is added, and a model is at most 512 voxels in each direction.
- Lights and shadows are calculated once per voxel side, not per pixel.
- This is version 0.1. Names can still change.

## Commands

```
npm run dev         the demo; the first scene is at /examples/hello.html
npm test            tests
npm run check       types
npm run build       the library, in dist
npm run build:site  the demo as a static site, in site
```

## License

MIT. The font is by VileR and has its own license: see [FONT-LICENSE.md](FONT-LICENSE.md).

Grown out of [tholen.dev](https://tholen.dev), a bulletin board that never shut down.
