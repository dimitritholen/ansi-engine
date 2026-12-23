import { Game } from './game.ts';

const canvas = document.querySelector('canvas')!;

try {
  const game = new Game(canvas);
  if (import.meta.env.DEV) Object.assign(window, { game });
} catch (error) {
  document.body.textContent = 'NO CARRIER. This game needs WebGL 2 and a graphics card.';
  throw error;
}
