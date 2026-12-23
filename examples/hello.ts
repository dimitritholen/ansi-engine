import { ball, box, Engine, Light, Sculpt, Voxels } from 'ansi-engine';

const engine = new Engine(document.querySelector('canvas')!);
const planet = new Voxels(new Sculpt([-30, -30, -30], [30, 30, 30]).add(ball([0, 0, 0], 24), 0x4488ff).cut(box([0, 0, 0], [30, 5, 30])).add(ball([0, 0, 0], 13), 0xff6622, { glow: 1 }).model());

engine.scene.add(planet);
engine.lighting.add(new Light(0xffaa66, 60)).position.set(-50, 40, 50);
engine.rig.span = 90;
engine.start((dt) => (planet.rotation.y += dt));
