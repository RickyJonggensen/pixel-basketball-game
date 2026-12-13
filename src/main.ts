import { Game } from './core/game';

const canvas = document.querySelector<HTMLCanvasElement>('#game');

if (!canvas) {
  throw new Error('Canvas #game not found');
}

const game = new Game(canvas);
game.start();

// Dev-only handle untuk verifikasi manual/otomatis via browser console.
if (import.meta.env.DEV) {
  (window as Window & { __ragdollGame?: Game }).__ragdollGame = game;
}
