import { CONFIG } from '../config';
import { PhysicsWorld } from '../physics/world';
import { Renderer, BoxView } from '../render/renderer';
import { Input } from './input';

/**
 * Loop utama Fase 1: fixed timestep + akumulator, render dengan interpolasi.
 * delta di-clamp agar tab yang di-background tidak memicu "spiral of death".
 */
export class Game {
  private readonly physics = new PhysicsWorld();
  private readonly input = new Input(window);
  private readonly renderer: Renderer;

  private accumulator = 0;
  private lastTime: number | null = null;
  private previousBox: BoxView;
  private fps = 60;
  private frameCount = 0;
  private fpsElapsed = 0;
  private running = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas);
    this.previousBox = this.captureBox();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = null;
    requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;

    const delta = this.lastTime === null ? 0 : (now - this.lastTime) / 1000;
    this.lastTime = now;
    this.accumulator += Math.min(delta, CONFIG.physics.maxFrameDelta);
    this.trackFps(delta);

    let steps = 0;
    while (
      this.accumulator >= CONFIG.physics.fixedDt &&
      steps < CONFIG.physics.maxStepsPerFrame
    ) {
      this.previousBox = this.captureBox();
      this.step();
      this.accumulator -= CONFIG.physics.fixedDt;
      steps += 1;
    }

    // Jika frame sangat lambat, buang sisa akumulasi agar tidak menumpuk.
    if (steps === CONFIG.physics.maxStepsPerFrame) this.accumulator = 0;

    const alpha = Math.min(1, this.accumulator / CONFIG.physics.fixedDt);
    this.renderer.render(
      this.physics.world,
      this.physics.box,
      this.lerpBox(alpha),
      this.fps,
    );

    // Jangan buang input jika frame ini belum sempat menjalankan satu step.
    if (steps > 0) this.input.endFrame();

    requestAnimationFrame(this.frame);
  };

  private step(): void {
    if (this.input.consume('reset')) {
      this.physics.resetBox();
      this.previousBox = this.captureBox();
    }

    const direction =
      (this.input.isDown('right') ? 1 : 0) - (this.input.isDown('left') ? 1 : 0);
    this.physics.moveBox(direction, CONFIG.physics.fixedDt);

    if (this.input.consume('jump')) this.physics.jumpBox();

    this.physics.step();
  }

  private captureBox(): BoxView {
    const position = this.physics.box.getPosition();
    return { x: position.x, y: position.y, angle: this.physics.box.getAngle() };
  }

  private lerpBox(alpha: number): BoxView {
    const current = this.captureBox();
    const previous = this.previousBox;
    return {
      x: previous.x + (current.x - previous.x) * alpha,
      y: previous.y + (current.y - previous.y) * alpha,
      angle: previous.angle + (current.angle - previous.angle) * alpha,
    };
  }

  private trackFps(delta: number): void {
    this.frameCount += 1;
    this.fpsElapsed += delta;
    if (this.fpsElapsed >= 0.5) {
      this.fps = this.frameCount / this.fpsElapsed;
      this.frameCount = 0;
      this.fpsElapsed = 0;
    }
  }
}
