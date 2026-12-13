import { CONFIG } from '../config';
import { Ragdoll } from '../physics/ragdoll';
import { RagdollController } from '../physics/ragdollController';
import { PhysicsWorld } from '../physics/world';
import { BodyView, RagdollRenderPart, Renderer } from '../render/renderer';
import { Input } from './input';

/**
 * Loop utama: fixed timestep + akumulator, render dengan interpolasi.
 * delta di-clamp agar tab yang di-background tidak memicu "spiral of death".
 */
export class Game {
  private readonly physics = new PhysicsWorld();
  private readonly ragdoll = new Ragdoll(this.physics.world);
  private readonly controller = new RagdollController(this.ragdoll);
  private readonly input = new Input(window);
  private readonly renderer: Renderer;

  private accumulator = 0;
  private lastTime: number | null = null;
  private previousViews: BodyView[];
  private fps = 60;
  private frameCount = 0;
  private fpsElapsed = 0;
  private running = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas);
    this.previousViews = this.captureViews();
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
      this.previousViews = this.captureViews();
      this.step();
      this.accumulator -= CONFIG.physics.fixedDt;
      steps += 1;
    }

    // Jika frame sangat lambat, buang sisa akumulasi agar tidak menumpuk.
    if (steps === CONFIG.physics.maxStepsPerFrame) this.accumulator = 0;

    const alpha = Math.min(1, this.accumulator / CONFIG.physics.fixedDt);
    this.renderer.render(
      this.physics.world,
      this.buildRenderParts(alpha),
      this.fps,
      {
        torsoAngleRad: this.ragdoll.torso.getAngle(),
        grounded: this.ragdoll.isGrounded(),
      },
    );

    // Jangan buang input jika frame ini belum sempat menjalankan satu step.
    if (steps > 0) this.input.endFrame();

    requestAnimationFrame(this.frame);
  };

  private step(): void {
    if (this.input.consume('reset')) {
      this.ragdoll.reset();
      this.controller.reset();
      this.previousViews = this.captureViews();
    }

    const direction =
      (this.input.isDown('right') ? 1 : 0) - (this.input.isDown('left') ? 1 : 0);
    const jumpPressed = this.input.consume('jump');

    this.controller.update(CONFIG.physics.fixedDt, direction, jumpPressed);
    this.physics.step();
  }

  private captureViews(): BodyView[] {
    return this.ragdoll.parts.map((part) => {
      const position = part.body.getPosition();
      return { x: position.x, y: position.y, angle: part.body.getAngle() };
    });
  }

  private buildRenderParts(alpha: number): RagdollRenderPart[] {
    const current = this.captureViews();
    return this.ragdoll.parts.map((part, index) => ({
      body: part.body,
      color: part.color,
      view: this.lerpView(this.previousViews[index], current[index], alpha),
    }));
  }

  private lerpView(previous: BodyView, current: BodyView, alpha: number): BodyView {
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
