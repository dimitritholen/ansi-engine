import { ball, box, curve, cylinder, lettering, limb, mirror, Sculpt, type VoxelModel } from 'ansi-engine';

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

const [STEEL, DARK, GOLD, RED, BONE, OLD] = [0xb4bccc, 0x5a6070, 0xe8b040, 0xd82828, 0xe8dcc0, 0xa08c68];

export const heroBuild: Build = { hip: 11, spread: 2.4, shoulder: [5.6, 8], neck: 9.5, upper: 4.6, fore: 4.6, thigh: 5.4 };

export const hero = (): Kit => ({
  torso: new Sculpt([-8, -3, -5], [8, 12, 5])
    .add(box([0, 4.5, 0], [4.4, 5, 2.8], 1.4), STEEL)
    .add(box([0, -0.5, 0], [4, 2, 2.6], 1), DARK)
    .paint(box([0, 3, 3], [2.1, 7, 1.6]), RED)
    .paint(box([0, 0.6, 0], [6, 0.7, 6]), GOLD)
    .add(mirror(ball([6, 8.6, 0], [2.8, 2.3, 2.8])), STEEL)
    .paint(mirror(ball([6.6, 6.8, 0], [3.4, 0.9, 3.4])), GOLD).model(),
  head: new Sculpt([-5, -1, -8], [5, 13, 5])
    .add(ball([0, 3.6, 0], [3.7, 4.2, 3.9]), STEEL)
    .paint(box([0, 3.6, 4], [2.7, 0.55, 3]), 0x40f0ff, 1)
    .paint(box([0, 5.6, 3], [0.6, 2, 3]), GOLD)
    .add(curve([[0, 7.5, 1.5], [0, 10.4, -1], [0, 9.6, -4.5], [0, 6, -6.5]], 1.5, 0.8), 0x40a0ff).model(),
  upper: new Sculpt([-3, -7, -3], [3, 2, 3]).add(limb([0, 0, 0], [0, -4.4, 0], 1.7, 1.5), DARK).model(),
  fore: new Sculpt([-3, -7, -3], [3, 2, 3]).add(limb([0, 0, 0], [0, -4.4, 0], 1.7, 2), STEEL).paint(box([0, -1.4, 0], [3, 0.6, 3]), GOLD).model(),
  thigh: new Sculpt([-3, -8, -3], [3, 2, 3]).add(limb([0, 0, 0], [0, -5, 0], 2.1, 1.8), DARK).model(),
  shin: new Sculpt([-3, -7, -3], [3, 2, 5]).add(limb([0, 0, 0], [0, -4.6, 0], 1.9, 1.7), STEEL).add(box([0, -5, 1], [1.8, 0.9, 3], 0.5), DARK).model(),
  weapon: new Sculpt([-4, -4, -3], [4, 21, 3])
    .add(box([0, 10, 0], [1.4, 9.5, 0.6]), 0xd8f4ff)
    .paint(box([0, 10, 0], [0.6, 8, 2]), 0x50e8ff, 0.9)
    .add(box([0, 0.5, 0], [3.4, 0.8, 1]), GOLD)
    .add(limb([0, -3, 0], [0, 0, 0], 0.9), 0x7a4a1a).model(),
  cape: new Sculpt([-6, -6, -1], [6, 1, 1]).add(box([0, -2.6, 0], [4.8, 3.2, 0.7]), 0x2c5cff).model(),
});

export const boneBuild: Build = { hip: 9.5, spread: 1.9, shoulder: [3.9, 6.6], neck: 8, upper: 4.4, fore: 4.4, thigh: 4.7 };

export const bones = (cloth: number, eyes: number): Kit => ({
  torso: new Sculpt([-6, -2, -4], [6, 10, 4])
    .add(limb([0, -1, -0.6], [0, 8, -0.8], 1), OLD)
    .add(box([0, 0, 0], [2.6, 1, 1.7], 0.5), BONE)
    .add(box([0, 7.4, -0.3], [4, 0.8, 1.2], 0.4), BONE)
    .add(box([0, 5.4, 0.3], [3.2, 0.55, 2.2]), BONE)
    .add(box([0, 3.6, 0.3], [2.9, 0.55, 2]), BONE)
    .cut(box([0, 4.4, 0.4], [1.8, 2.2, 1.1]))
    .add(box([0, -0.8, 0], [2.9, 1.1, 2]), cloth).model(),
  head: new Sculpt([-5, -1, -5], [5, 9, 5])
    .add(ball([0, 4.4, -0.2], [3.4, 3.3, 3.6]), BONE)
    .add(box([0, 1.3, 1], [2.1, 1.3, 2], 0.6), BONE)
    .cut(mirror(ball([1.5, 4, 3.4], [1.1, 1.2, 1.4])))
    .cut(box([0, 1.2, 3], [1.6, 0.4, 1]))
    .add(mirror(ball([1.5, 4, 2.1], 0.9)), eyes, { glow: 1 }).model(),
  upper: new Sculpt([-2, -6, -2], [2, 2, 2]).add(limb([0, 0, 0], [0, -4.2, 0], 0.9), BONE).add(ball([0, 0, 0], 1.3), OLD).model(),
  fore: new Sculpt([-2, -6, -2], [2, 2, 2]).add(limb([0, 0, 0], [0, -4.2, 0], 0.9), BONE).add(ball([0, -4.4, 0], 1.2), BONE).model(),
  thigh: new Sculpt([-2, -7, -2], [2, 2, 2]).add(limb([0, 0, 0], [0, -4.6, 0], 1), BONE).model(),
  shin: new Sculpt([-2, -6, -2], [2, 2, 4]).add(limb([0, 0, 0], [0, -4.2, 0], 0.9), BONE).add(box([0, -4.3, 0.8], [1, 0.6, 2]), OLD).model(),
  weapon: new Sculpt([-3, -3, -2], [3, 13, 2]).add(box([0, 6, 0], [1.1, 6, 0.6]), 0x9a8878).paint(box([0, 9, 0], [0.6, 4, 2]), 0x8a3a20).add(box([0, 0.4, 0], [2.4, 0.7, 0.8]), 0x6a4a2a).add(limb([0, -2, 0], [0, 0, 0], 0.8), 0x4a3020).model(),
});

export const bossBuild: Build = { hip: 31, spread: 9, shoulder: [23, 28], neck: 35, upper: 17, fore: 16, thigh: 15 };

const [IRON, RUST, PLUM, BEIGE] = [0x7c7488, 0x8a4a2c, 0x7a2c98, 0xd0c8a8];

export const boss = (): Kit => {
  const torso = new Sculpt([-30, -7, -17], [30, 42, 18])
    .add(box([0, 20, 0], [18, 13, 10], 5), IRON)
    .add(box([0, 3, 0], [11, 8, 7], 3), 0x4a4458, { blend: 4 })
    .add(mirror(ball([23, 30, 0], [9.5, 8.5, 10])), IRON)
    .paint(mirror(ball([24, 24, 0], [11, 2, 12])), GOLD)
    .add(mirror(curve([[25, 34, 0], [31, 41, 0], [29, 49, 1]], 3.4, 0.6)), BONE)
    .add(box([0, 19, 9], [11, 9, 3], 1), 0x34303e)
    .add(box([0, -3, 6], [6, 4, 2]), PLUM);
  for (let row = 0; row < 4; row++) {
    torso.paint(box([0, 13.5 + row * 4, 12], [9, 1.2, 2]), 0x181820);
    for (let i = 0; i < 5; i++) torso.paint(box([-6 + i * 3, 13.5 + row * 4, 12], [0.7, 0.7, 2]), [0x40ff60, 0xffc030, 0xff3040][(i * 7 + row * 5) % 3], 1);
  }
  return {
    torso: torso.model(),
    head: new Sculpt([-19, -3, -16], [19, 30, 15])
      .add(box([0, 12, 1], [15, 11, 11], 2), BEIGE)
      .add(box([0, 12, -9], [9, 7, 6], 2), 0x9a927a)
      .cut(box([0, 13, 12], [11.6, 8.2, 2.5], 1))
      .add(box([0, 13, 9], [11.4, 8, 1]), 0x0c1c14)
      .paint(box([10, 2.8, 12], [1.2, 0.8, 2]), 0x40ff60, 1)
      .add(cylinder([0, 0, 0], 6, 3), 0x3a3640)
      .add(mirror(curve([[13, 20, 0], [17, 25, 0], [15, 30, 1]], 2.8, 0.7)), GOLD)
      .add(curve([[0, 22, 0], [0, 29, 0]], 2.6, 0.8), GOLD).model(),
    upper: new Sculpt([-8, -21, -8], [8, 6, 8]).add(limb([0, 0, 0], [0, -16, 0], 6, 5), 0x4a4458).model(),
    fore: new Sculpt([-9, -23, -9], [9, 6, 9]).add(limb([0, 0, 0], [0, -14, 0], 5.5, 7), IRON).add(ball([0, -17, 0], 5), 0x34303e).paint(box([0, -11, 0], [9, 1.2, 9]), GOLD).paint(box([0, -5, 0], [9, 1.2, 9]), RUST).model(),
    thigh: new Sculpt([-9, -20, -9], [9, 6, 9]).add(limb([0, 0, 0], [0, -14, 0], 7, 6), 0x4a4458).model(),
    shin: new Sculpt([-9, -19, -9], [9, 6, 14]).add(limb([0, 0, 0], [0, -13, 0], 6.4, 7), IRON).add(box([0, -13.5, 3], [7, 2.8, 10], 1.5), RUST).paint(box([0, -2, 0], [9, 1, 9]), GOLD).model(),
    weapon: new Sculpt([-20, -14, -11], [20, 62, 11])
      .add(limb([0, -12, 0], [0, 48, 0], 2), 0x6a4424)
      .add(box([0, 48, 0], [17, 10, 9], 2), 0x605868)
      .paint(box([0, 48, 0], [30, 1.2, 30]), 0xff40e0, 1)
      .paint(box([14.6, 48, 0], [1, 30, 30]), GOLD)
      .paint(box([-14.6, 48, 0], [1, 30, 30]), GOLD).model(),
    cape: new Sculpt([-20, -16, -2], [20, 1, 2]).add(box([0, -7.5, 0], [17, 8.4, 1]), PLUM).model(),
  };
};

export const face = (glyph: string, color = 0x50ff80) => lettering(glyph, color, { depth: 1, glow: 1 });

export const brazier = () => new Sculpt([-8, 0, -8], [8, 20, 8])
  .add(mirror(limb([6, 0, 4], [2, 12, 1], 1)), 0x4a4450)
  .add(limb([0, 0, -6], [0, 12, -1], 1), 0x4a4450)
  .add(ball([0, 14, 0], [6.4, 4.4, 6.4]), 0x8a6030)
  .cut(box([0, 20, 0], [9, 4.6, 9]))
  .paint(ball([0, 15.6, 0], [5, 1.6, 5]), 0xff7020, 1).model();

export const flame = () => new Sculpt([-6, -6, -6], [6, 6, 6]).add(ball([0, 0, 0], 4.2), 0xff9020, { glow: 0.8 }).paint(ball([0, 1, 0], 3.7), 0xffe060, 0.8).model();
export const spark = () => new Sculpt([-2, -2, -2], [2, 2, 2]).add(box([0, 0, 0], [1.5, 1.5, 1.5]), 0xff50f0, { glow: 1 }).model();
