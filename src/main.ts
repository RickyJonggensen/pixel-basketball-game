import { Game } from './core/game';

const canvas = document.querySelector<HTMLCanvasElement>('#game');

if (!canvas) {
  throw new Error('Canvas #game not found');
}

new Game(canvas).start();
