import { Body, Contact, Vec2 } from 'planck';
import { CONFIG, TeamId } from '../config';
import { Match } from '../gameplay/match';
import { classifyOvertimeStuck } from '../gameplay/overtime';
import { Ball } from '../physics/ball';
import { Hoop } from '../physics/hoop';
import { Ragdoll, RagdollPartName } from '../physics/ragdoll';
import { AIController } from '../gameplay/ai';
import { AIDifficulty, GameMode, SceneState } from '../gameplay/modes';
import {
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
 * Loop utama game lengkap dengan Scene (Menu, Countdown, Match, Result)
 * dan dukungan Mode VS AI serta 2 Pemain Lokal.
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

  // Scene state & options
  private scene: SceneState = 'menu';
  private mode: GameMode = 'vs_ai';
  private difficulty: AIDifficulty = 'normal';
  private aiController: AIController | null = null;
  private countdownTimer = 3.0;

  private accumulator = 0;
  private lastTime: number | null = null;
  private previousViews: Record<TeamId, BodyView[]>;
  private previousBallView: BodyView;
  private stuckTimer = 0;
  private otStillTimer = 0;
  private otPileTimer = 0;
  private pendingKicks: {
    team: TeamId;
    part: RagdollPartName;
    normalX: number;
    normalY: number;
    playerSpeed: number;
  }[] = [];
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
        teamId: 'a',
      }),
      b: new Ragdoll(this.physics.world, {
        spawnX: CONFIG.teams.b.spawnX,
        groupIndex: CONFIG.teams.b.groupIndex,
        palette: CONFIG.teams.b.palette,
        teamId: 'b',
      }),
    };

    this.controllers = {
      a: new RagdollController(
        this.ragdolls.a,
        this.ball,
        'a',
        CONFIG.teams.a.facing,
        this.rightHoop.rimCenter.x,
      ),
      b: new RagdollController(
        this.ragdolls.b,
        this.ball,
        'b',
        CONFIG.teams.b.facing,
        this.leftHoop.rimCenter.x,
      ),
    };

    this.renderer = new Renderer(canvas);
    this.previousViews = {
      a: this.captureViews('a'),
      b: this.captureViews('b'),
    };
    this.previousBallView = this.captureBallView();

    this.setupAI();
    this.setupMenuMouseListener(canvas);
    this.physics.world.on('begin-contact', this.onBeginContact);
  }

  private setupMenuMouseListener(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('click', (event) => {
      if (this.scene !== 'menu') return;
      const rect = canvas.getBoundingClientRect();
      const scaleX = CONFIG.canvas.width / rect.width;
      const scaleY = CONFIG.canvas.height / rect.height;
      const x = (event.clientX - rect.left) * scaleX;
      const y = (event.clientY - rect.top) * scaleY;

      const W = CONFIG.canvas.width;
      const H = CONFIG.canvas.height;
      const boxW = 420;
      const boxH = 50;
      const boxX = (W - boxW) / 2;
      const modeY = H * 0.42;
      const diffY = H * 0.53;

      // Klik Kotak Mode
      if (x >= boxX && x <= boxX + boxW && y >= modeY && y <= modeY + boxH) {
        this.mode = this.mode === 'vs_ai' ? 'pvp' : 'vs_ai';
        this.setupAI();
      }

      // Klik Kotak Difficulty (jika vs_ai)
      if (this.mode === 'vs_ai' && x >= boxX && x <= boxX + boxW && y >= diffY && y <= diffY + boxH) {
        if (this.difficulty === 'easy') this.difficulty = 'normal';
        else if (this.difficulty === 'normal') this.difficulty = 'hard';
        else this.difficulty = 'easy';
        this.setupAI();
      }
    });
  }

  private setupAI(): void {
    if (this.mode === 'vs_ai') {
      this.aiController = new AIController(
        this.ragdolls.b,
        this.ball,
        this.rightHoop,
        this.leftHoop,
        'b',
        this.difficulty,
      );
    } else {
      this.aiController = null;
    }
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

    if (steps > 0) this.input.endFrame();

    requestAnimationFrame(this.frame);
  };

  private step(): void {
    // Global restart or return to menu
    if (this.input.consumeGlobal('reset')) {
      if (this.scene === 'match' || this.scene === 'result') {
        this.scene = 'menu';
      }
      return;
    }

    if (this.scene === 'menu') {
      this.handleMenuInput();
      return;
    }

    if (this.scene === 'countdown') {
      this.countdownTimer -= CONFIG.physics.fixedDt;
      if (this.countdownTimer <= 0) {
        this.scene = 'match';
        this.match.reset();
        this.resetPositions();
      }
      return;
    }

    if (this.scene === 'result') {
      // Tawarkan main ulang: tombol lompat pemain mana pun langsung mulai
      // hitungan baru, R ke menu.
      if (
        this.input.consumeGlobal('confirm') ||
        this.input.consume('a', 'jump') ||
        this.input.consume('b', 'jump')
      ) {
        this.startCountdown();
      }
      return;
    }

    // Match Scene
    if (this.match.state === 'over') {
      this.scene = 'result';
      return;
    }

    if (this.match.state === 'scored') {
      this.match.tick(CONFIG.physics.fixedDt);
      if (this.match.consumeResetDue()) this.resetPositions();
      return;
    }

    const inputA = this.readPlayer('a');
    const inputB = this.readPlayerOrAI('b');

    this.controllers.a.update(CONFIG.physics.fixedDt, inputA);
    this.controllers.b.update(CONFIG.physics.fixedDt, inputB);

    // Magnet ring: bantu bola yang turun masuk lubang (pemain dan bot).
    this.applyRimMagnets();

    this.ball.update(CONFIG.physics.fixedDt);
    this.physics.step();
    this.elapsed += CONFIG.physics.fixedDt;

    // Tendangan dieksekusi SETELAH world.step: impuls pantulan solver tidak
    // lagi menimpa kecepatan bola yang baru diset kickBall.
    if (this.pendingKicks.length > 0) {
      const kicks = this.pendingKicks;
      this.pendingKicks = [];
      for (const kick of kicks) {
        this.controllers[kick.team].kickBall(
          kick.part,
          Vec2(kick.normalX, kick.normalY),
          kick.playerSpeed,
        );
      }
    }

    // Jaring pengaman batas arena: jika bola keluar batas (kiri, kanan, bawah, atau jauh di atas),
    // respawn di tengah dengan jump ball (berlaku juga di Golden Basket / match).
    const ballPos = this.ball.getPosition();
    if (
      ballPos.x < -3 ||
      ballPos.x > CONFIG.world.width + 3 ||
      ballPos.y < -3 ||
      ballPos.y > CONFIG.world.height + 5
    ) {
      this.resetJumpBall();
      return;
    }

    for (const hoop of [this.leftHoop, this.rightHoop]) {
      hoop.update(CONFIG.physics.fixedDt);
      if (hoop.consumeScore()) this.handleScore(hoop);
    }

    this.match.tick(CONFIG.physics.fixedDt);
    if (this.match.consumeResetDue()) this.resetPositions();

    // Di Golden Basket, aturan anti-stuck OT menggantikan reset bola biasa
    // agar pemain juga dikembalikan ke spawn (bukan hanya bolanya).
    if (this.match.state === 'golden') {
      this.trackOvertimeStuck(CONFIG.physics.fixedDt);
    } else {
      this.trackStuckBall(CONFIG.physics.fixedDt);
    }
  }

  private handleMenuInput(): void {
    // Ubah mode/difficulty via panah atas/bawah/kiri/kanan atau W/S
    if (this.input.consume('a', 'jump') || this.input.isDown('a', 'left') || this.input.isDown('a', 'right')) {
      // Toggle mode atau difficulty
      if (this.input.consume('a', 'jump')) {
        this.mode = this.mode === 'vs_ai' ? 'pvp' : 'vs_ai';
        this.setupAI();
      } else {
        if (this.mode === 'vs_ai') {
          if (this.difficulty === 'easy') this.difficulty = 'normal';
          else if (this.difficulty === 'normal') this.difficulty = 'hard';
          else this.difficulty = 'easy';
          this.setupAI();
        }
      }
    }

    // Enter atau Space untuk MULAI (aksi global sekali tekan, bukan kontrol pertandingan).
    if (this.input.consumeGlobal('confirm')) {
      this.startCountdown();
    }
  }

  private startCountdown(): void {
    this.scene = 'countdown';
    this.countdownTimer = 3.0;
    this.match.reset();
    this.resetPositions();
    if (this.aiController) this.aiController.reset();
  }

  private readPlayer(team: TeamId): ControllerInput {
    const direction =
      (this.input.isDown(team, 'right') ? 1 : 0) -
      (this.input.isDown(team, 'left') ? 1 : 0);

    return {
      direction,
      jumpPressed: this.input.consume(team, 'jump'),
    };
  }

  private readPlayerOrAI(team: TeamId): ControllerInput {
    if (team === 'b' && this.mode === 'vs_ai' && this.aiController) {
      return this.aiController.update(CONFIG.physics.fixedDt);
    }
    return this.readPlayer(team);
  }

  /**
   * Collision hook untuk tendang otomatis. Callback begin-contact dapat
   * dipanggil berulang dalam satu fixed step, sehingga cooldown per pemain
   * di controller yang menjadi penjaga utama.
   */
  private onBeginContact = (contact: Contact): void => {
    const fixtureA = contact.getFixtureA();
    const fixtureB = contact.getFixtureB();
    const bodyA = fixtureA.getBody();
    const bodyB = fixtureB.getBody();

    const ballBody = this.ball.body;
    let characterBody: Body | null = null;
    let characterIsA = false;

    if (bodyA === ballBody) {
      characterBody = bodyB;
      characterIsA = false;
    } else if (bodyB === ballBody) {
      characterBody = bodyA;
      characterIsA = true;
    }

    if (!characterBody) return;

    const userData = characterBody.getUserData() as {
      kind?: string;
      part?: RagdollPartName;
      team?: TeamId;
    } | undefined;
    if (userData?.kind !== 'character' || !userData.part || !userData.team) return;

    const manifold = contact.getWorldManifold(null);
    if (!manifold) return;

    // Normal manifold menunjuk dari fixture A ke fixture B. Kita membutuhkan
    // arah dari karakter menuju bola. Kick ditunda sampai setelah world.step
    // agar impuls pantulan solver tidak mendeviasikan lintasan tendangan.
    const normal = characterIsA
      ? Vec2(manifold.normal.x, manifold.normal.y)
      : Vec2(-manifold.normal.x, -manifold.normal.y);

    // Rekam kecepatan lari SEBELUM solver memproses benturan.
    const playerSpeed = this.controllers[userData.team].captureKickSpeed();

    this.pendingKicks.push({
      team: userData.team,
      part: userData.part,
      normalX: normal.x,
      normalY: normal.y,
      playerSpeed,
    });
  };

  private handleScore(hoop: Hoop): void {
    const record = this.ball.lastThrow;
    const throwerTeam = record?.team ?? null;
    const isOwnGoal = throwerTeam !== null && throwerTeam !== hoop.scoringTeam;

    // Gol bunuh diri: masuk ring sendiri -> poin untuk LAWAN pemilik ring (hoop.scoringTeam).
    const awardingTeam = hoop.scoringTeam;

    const distance =
      record && throwerTeam !== null
        ? Math.hypot(record.x - hoop.rimCenter.x, record.y - hoop.rimCenter.y)
        : 0;
    const points =
      distance >= CONFIG.match.threePointDistance
        ? CONFIG.match.scoreLong
        : CONFIG.match.scoreNormal;

    this.match.registerScore(awardingTeam, points, isOwnGoal);
  }

  private applyRimMagnets(): void {
    for (const hoop of [this.leftHoop, this.rightHoop]) {
      hoop.applyMagnet(this.ball, CONFIG.physics.fixedDt);
    }
  }

  private trackStuckBall(dt: number): void {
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
    this.pendingKicks = [];
    this.previousBallView = this.captureBallView();
  }

  /**
   * Anti-stuck khusus Golden Basket: bola diam atau tumpukan pemain+bola
   * selama `CONFIG.match.otStuckTime` -> jump ball di tengah dan pemain
   * didorong kembali ke posisi awal.
   */
  private trackOvertimeStuck(dt: number): void {
    const ballPosition = this.ball.getPosition();
    const kind = classifyOvertimeStuck({
      ballSpeed: this.ball.body.getLinearVelocity().length(),
      ball: { x: ballPosition.x, y: ballPosition.y },
      torsos: [
        this.ragdolls.a.torso.getPosition(),
        this.ragdolls.b.torso.getPosition(),
      ],
    });

    this.otStillTimer = kind === 'still' ? this.otStillTimer + dt : 0;
    this.otPileTimer = kind === 'pile' ? this.otPileTimer + dt : 0;

    if (
      this.otStillTimer >= CONFIG.match.otStuckTime ||
      this.otPileTimer >= CONFIG.match.otStuckTime
    ) {
      this.resetPositions();
    }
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
    this.otStillTimer = 0;
    this.otPileTimer = 0;
    this.pendingKicks = [];
    if (this.aiController) this.aiController.reset();

    this.previousViews = {
      a: this.captureViews('a'),
      b: this.captureViews('b'),
    };
    this.previousBallView = this.captureBallView();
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
        facing: this.controllers[team].facingDirection,
      };
    });
  }

  private buildHud(): HudData {
    return {
      scoreA: this.match.scoreA,
      scoreB: this.match.scoreB,
      timeLeft: this.match.timeLeft,
      otTimeLeft: this.match.otTimeLeft,
      state: this.match.state,
      lastScorer: this.match.lastScorer,
      lastPoints: this.match.lastPoints,
      isOwnGoal: this.match.isOwnGoal,
      winner: this.match.winner,
      fps: this.fps,
      scene: this.scene,
      mode: this.mode,
      difficulty: this.difficulty,
      countdownValue: Math.ceil(this.countdownTimer),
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
