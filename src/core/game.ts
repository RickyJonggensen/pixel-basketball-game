import { CONFIG, TeamId } from '../config';
import { Match } from '../gameplay/match';
import { Ball } from '../physics/ball';
import { Hoop } from '../physics/hoop';
import { Ragdoll } from '../physics/ragdoll';
import {
  AimTarget,
  ControllerInput,
  RagdollController,
} from '../physics/ragdollController';
import { PhysicsWorld } from '../physics/world';
import {
  BodyView,
  PlayerRender,
  RagdollRenderPart,
  Renderer,
} from '../render/renderer';
import { HudData } from '../render/ui';
import { Input } from './input';

const TEAMS: readonly TeamId[] = ['a', 'b'];

/**
 * Loop utama: fixed timestep + akumulator, render dengan interpolasi.
 * Mengatur dua ragdoll, bola, dua ring, skor, timer, reset posisi, jump ball.
 */
export class Game {
  private readonly physics = new PhysicsWorld();
  private readonly ball = new Ball(this.physics.world);
  private readonly leftHoop = new Hoop(this.physics.world, 'left');
  private readonly rightHoop = new Hoop(this.physics.world, 'right');
  private readonly ragdolls: Record<TeamId, Ragdoll>;
  private readonly controllers: Record<TeamId, RagdollController>;
  private readonly match = new Match();
  private readonly input = new Input(window);
  private readonly renderer: Renderer;

  private accumulator = 0;
  private lastTime: number | null = null;
  private previousViews: Record<TeamId, BodyView[]>;
  private previousBallView: BodyView;
  private previousArm: Record<TeamId, boolean> = { a: false, b: false };
  private stuckTimer = 0;
  private elapsed = 0;
  private fps = 60;
  private frameCount = 0;
  private fpsElapsed = 0;
  private running = false;

  constructor(canvas: HTMLCanvasElement) {
    this.ragdolls = {
      a: new Ragdoll(this.physics.world, {
        spawnX: CONFIG.teams.a.spawnX,
        groupIndex: CONFIG.teams.a.groupIndex,
        palette: CONFIG.teams.a.palette,
      }),
      b: new Ragdoll(this.physics.world, {
        spawnX: CONFIG.teams.b.spawnX,
        groupIndex: CONFIG.teams.b.groupIndex,
        palette: CONFIG.teams.b.palette,
      }),
    };

    this.controllers = {
      a: new RagdollController(this.ragdolls.a, this.ball, 'a', CONFIG.teams.a.facing),
      b: new RagdollController(this.ragdolls.b, this.ball, 'b', CONFIG.teams.b.facing),
    };

    this.renderer = new Renderer(canvas);
    this.previousViews = {
      a: this.captureViews('a'),
      b: this.captureViews('b'),
    };
    this.previousBallView = this.captureBallView();

    // Hook dev untuk pengukuran/simulasi gerak jalan otomatis (perintah prompt).
    (this as unknown as { simulateWalkTest?: (team: TeamId, direction: number, seconds: number) => { startX: number; endX: number; elapsed: number; speed: number } }).simulateWalkTest = (team: TeamId, direction: number, seconds: number) => {
      this.resetPositions();
      const ragdoll = this.ragdolls[team];
      const startX = ragdoll.torso.getPosition().x;
      const startTime = this.elapsed;
      const targetTime = startTime + seconds;

      while (this.elapsed < targetTime) {
        const input: ControllerInput = {
          direction,
          jumpPressed: false,
          armHeld: false,
          armReleased: false,
        };
        this.controllers[team].update(CONFIG.physics.fixedDt, input, { x: 16, y: 5 });
        this.ball.update(CONFIG.physics.fixedDt);
        this.physics.step();
        this.elapsed += CONFIG.physics.fixedDt;
      }

      const endX = ragdoll.torso.getPosition().x;
      const actualElapsed = this.elapsed - startTime;
      const distance = Math.abs(endX - startX);
      return {
        startX,
        endX,
        elapsed: actualElapsed,
        speed: distance / actualElapsed,
      };
    };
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
      this.previousViews = {
        a: this.captureViews('a'),
        b: this.captureViews('b'),
      };
      this.previousBallView = this.captureBallView();
      this.step();
      this.accumulator -= CONFIG.physics.fixedDt;
      steps += 1;
    }

    // Jika frame sangat lambat, buang sisa akumulasi agar tidak menumpuk.
    if (steps === CONFIG.physics.maxStepsPerFrame) this.accumulator = 0;

    const alpha = Math.min(1, this.accumulator / CONFIG.physics.fixedDt);
    this.renderer.render({
      world: this.physics.world,
      players: this.buildPlayers(alpha),
      ballView: this.lerpView(this.previousBallView, this.captureBallView(), alpha),
      hoops: [this.leftHoop, this.rightHoop],
      hud: this.buildHud(),
      showSensors: CONFIG.render.showSensors,
      time: this.elapsed,
    });

    // Jangan buang input jika frame ini belum sempat menjalankan satu step.
    if (steps > 0) this.input.endFrame();

    requestAnimationFrame(this.frame);
  };

  private step(): void {
    if (this.input.consumeGlobal('reset')) {
      this.restartMatch();
      return;
    }

    if (this.match.state === 'over') return;

    if (this.match.state === 'scored') {
      this.match.tick(CONFIG.physics.fixedDt);
      if (this.match.consumeResetDue()) this.resetPositions();
      return;
    }

    const inputA = this.readPlayer('a');
    const inputB = this.readPlayer('b');

    this.controllers.a.update(CONFIG.physics.fixedDt, inputA, this.targetFor('a'));
    this.controllers.b.update(CONFIG.physics.fixedDt, inputB, this.targetFor('b'));

    this.ball.update(CONFIG.physics.fixedDt);
    this.physics.step();
    this.elapsed += CONFIG.physics.fixedDt;

    for (const hoop of [this.leftHoop, this.rightHoop]) {
      hoop.update(CONFIG.physics.fixedDt);
      if (hoop.consumeScore()) this.handleScore(hoop);
    }

    this.match.tick(CONFIG.physics.fixedDt);
    if (this.match.consumeResetDue()) this.resetPositions();

    this.trackStuckBall(CONFIG.physics.fixedDt);
  }

  private readPlayer(team: TeamId): ControllerInput {
    const held = this.input.isDown(team, 'arm');
    const released = this.previousArm[team] && !held;
    this.previousArm[team] = held;

    const direction =
      (this.input.isDown(team, 'right') ? 1 : 0) -
      (this.input.isDown(team, 'left') ? 1 : 0);

    return {
      direction,
      jumpPressed: this.input.consume(team, 'jump'),
      armHeld: held,
      armReleased: released,
    };
  }

  private targetFor(team: TeamId): AimTarget {
    const hoop = team === 'a' ? this.rightHoop : this.leftHoop;
    return { x: hoop.rimCenter.x, y: hoop.rimCenter.y };
  }

  private handleScore(hoop: Hoop): void {
    const record = this.ball.lastThrow;
    const fromScorer = record?.team === hoop.scoringTeam;
    const distance =
      record && fromScorer
        ? Math.hypot(record.x - hoop.rimCenter.x, record.y - hoop.rimCenter.y)
        : 0;
    const points =
      distance >= CONFIG.match.threePointDistance
        ? CONFIG.match.scoreLong
        : CONFIG.match.scoreNormal;

    this.match.registerScore(hoop.scoringTeam, points);
  }

  private trackStuckBall(dt: number): void {
    if (this.ball.isHeld()) {
      this.stuckTimer = 0;
      return;
    }

    const speed = this.ball.body.getLinearVelocity().length();
    if (speed >= CONFIG.ball.stuckSpeed) {
      this.stuckTimer = 0;
      return;
    }

    const ballPosition = this.ball.getPosition();
    for (const team of TEAMS) {
      const torso = this.ragdolls[team].torso.getPosition();
      const distance = Math.hypot(ballPosition.x - torso.x, ballPosition.y - torso.y);
      if (distance < CONFIG.ball.stuckClearRadius) {
        this.stuckTimer = 0;
        return;
      }
    }

    this.stuckTimer += dt;
    if (this.stuckTimer >= CONFIG.ball.stuckTime) this.resetJumpBall();
  }

  private resetJumpBall(): void {
    this.ball.reset();
    this.leftHoop.reset();
    this.rightHoop.reset();
    this.stuckTimer = 0;
    this.previousBallView = this.captureBallView();
  }

  private restartMatch(): void {
    this.match.reset();
    this.resetPositions();
  }

  private resetPositions(): void {
    for (const team of TEAMS) {
      this.ragdolls[team].reset();
      this.controllers[team].reset();
    }
    this.ball.reset();
    this.leftHoop.reset();
    this.rightHoop.reset();
    this.stuckTimer = 0;

    this.previousViews = {
      a: this.captureViews('a'),
      b: this.captureViews('b'),
    };
    this.previousBallView = this.captureBallView();
    this.previousArm = {
      a: this.input.isDown('a', 'arm'),
      b: this.input.isDown('b', 'arm'),
    };
  }

  private captureViews(team: TeamId): BodyView[] {
    return this.ragdolls[team].parts.map((part) => {
      const position = part.body.getPosition();
      return { x: position.x, y: position.y, angle: part.body.getAngle() };
    });
  }

  private captureBallView(): BodyView {
    const position = this.ball.body.getPosition();
    return { x: position.x, y: position.y, angle: this.ball.body.getAngle() };
  }

  private buildPlayers(alpha: number): PlayerRender[] {
    return TEAMS.map((team) => {
      const current = this.captureViews(team);
      const parts: RagdollRenderPart[] = this.ragdolls[team].parts.map((part, index) => ({
        name: part.name,
        body: part.body,
        color: part.color,
        view: this.lerpView(this.previousViews[team][index], current[index], alpha),
      }));

      return {
        parts,
        charge: this.controllers[team].charge01,
        facing: this.controllers[team].facingDirection,
      };
    });
  }

  private buildHud(): HudData {
    return {
      scoreA: this.match.scoreA,
      scoreB: this.match.scoreB,
      timeLeft: this.match.timeLeft,
      state: this.match.state,
      lastScorer: this.match.lastScorer,
      lastPoints: this.match.lastPoints,
      winner: this.match.winner,
      fps: this.fps,
    };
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
