import { CONFIG, TeamId } from '../config';
import { Ball } from '../physics/ball';
import { Hoop } from '../physics/hoop';
import { Ragdoll } from '../physics/ragdoll';
import { ControllerInput } from '../physics/ragdollController';

export type AIState = 'CHASE_BALL' | 'POSITION' | 'ATTACK' | 'RECOVER';

/**
 * AI sederhana (BLUEPRINT 8.1, versi tendangan otomatis):
 * - CHASE_BALL: mengejar bola dan mendekat dari sisi yang menjauh dari ring lawan;
 * - POSITION: menjaga di antara bola dan ring sendiri;
 * - ATTACK: berlari menembus bola menuju ring lawan agar tendangan otomatis terjadi;
 * - RECOVER: kembali pulih setelah terjatuh.
 *
 * Input hanya gerak dan lompat; tendangan diterapkan otomatis oleh controller.
 * Kesulitan hanya mengubah kecepatan, waktu reaksi, dan probabilitas salah langkah.
 */
export class AIController {
  private currentState: AIState = 'CHASE_BALL';
  private decisionTimer = 0;
  private mistakeTimer = 0;
  private mistakeDirection = 0;
  private watchdogTimer = 0;
  private lastWatchdogX = 0;
  private recoverTimer = 0;
  private jumpCooldown = 0;
  private forceJump = false;
  private lastKickThrow: Ball['lastThrow'] = null;
  private noKickTimer = 0;

  constructor(
    private readonly ragdoll: Ragdoll,
    private readonly ball: Ball,
    private readonly ownHoop: Hoop,
    private readonly opponentHoop: Hoop,
    private readonly team: TeamId,
    private readonly difficulty: 'easy' | 'normal' | 'hard',
  ) {
    this.reset();
  }

  reset(): void {
    this.currentState = 'CHASE_BALL';
    this.decisionTimer = 0;
    this.mistakeTimer = 0;
    this.mistakeDirection = 0;
    this.watchdogTimer = 0;
    this.lastWatchdogX = this.ragdoll.torso.getPosition().x;
    this.recoverTimer = 0;
    this.jumpCooldown = 0;
    this.forceJump = false;
    this.lastKickThrow = this.ball.lastThrow;
    this.noKickTimer = 0;
  }

  get state(): AIState {
    return this.currentState;
  }

  update(dt: number): ControllerInput {
    const difficulty = CONFIG.ai[this.difficulty];
    const T = CONFIG.ai.tuning;
    const torso = this.ragdoll.torso;
    const torsoPosition = torso.getPosition();
    const ballPosition = this.ball.getPosition();
    const dxBall = ballPosition.x - torsoPosition.x;
    const dyBall = ballPosition.y - torsoPosition.y;
    const distanceToBall = Math.hypot(dxBall, dyBall);

    this.decisionTimer -= dt;
    this.mistakeTimer -= dt;
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);

    // Deteksi kebuntuan kontak: hitung sejak tendangan apa pun terakhir
    // terjadi (lastThrow berubah). Dipakai lompatan anti-buntu di bawah.
    if (this.ball.lastThrow !== this.lastKickThrow) {
      this.lastKickThrow = this.ball.lastThrow;
      this.noKickTimer = 0;
    } else {
      this.noKickTimer += dt;
    }

    if (this.decisionTimer <= 0) {
      this.decisionTimer = difficulty.reactionTime;
      this.evaluateState(distanceToBall);
    }

    if (this.mistakeTimer <= 0) {
      this.mistakeTimer =
        T.mistakeResetMin + Math.random() * (T.mistakeResetMax - T.mistakeResetMin);
      this.mistakeDirection =
        Math.random() < difficulty.mistakeProbability
          ? Math.random() < 0.5
            ? -1
            : 1
          : 0;
    }

    // Watchdog anti-stuck: ukur perpindahan bersih selama satu interval,
    // bukan per frame, agar pemain yang berlari tidak dianggap macet.
    this.watchdogTimer += dt;
    if (this.watchdogTimer >= CONFIG.ai.stuckCheckInterval) {
      const moved = Math.abs(torsoPosition.x - this.lastWatchdogX);
      this.lastWatchdogX = torsoPosition.x;
      this.watchdogTimer = 0;
      if (moved < CONFIG.ai.stuckDistanceThreshold) {
        if (this.ragdoll.isFallen()) {
          this.currentState = 'RECOVER';
          this.recoverTimer = 0;
        } else if (this.currentState !== 'RECOVER') {
          this.currentState = 'CHASE_BALL';
        }
        this.decisionTimer = 0;
        this.forceJump = true;
      }
    }

    const ringDir =
      Math.sign(this.opponentHoop.rimCenter.x - ballPosition.x) ||
      CONFIG.teams[this.team].facing;
    const awaySign = -ringDir;
    const onAwaySide =
      (torsoPosition.x - ballPosition.x) * awaySign > -T.sideTolerance;
    // Titik kontak tengah lapangan yang terkalibrasi (dx terhadap ring lawan).
    const idealX =
      this.opponentHoop.rimCenter.x - ringDir * T.idealContactDistance;
    // Bola terlalu dalam ke arah ring lawan (di balik titik kontak ideal).
    const ballDeep = (ballPosition.x - idealX) * ringDir > T.campMargin;
    // Bola dengan energi pantulan tinggi: jangan mengejar/menendangnya (kick
    // udara selalu overshoot). Tunggu di sisi lapangan sampai pantulannya
    // rendah, lalu serbu dari tanah. Ketinggian energi = y + vy^2/(2g).
    const ballVelocity = this.ball.body.getLinearVelocity();
    const ballEnergyHeight =
      ballPosition.y +
      (ballVelocity.y * ballVelocity.y) / (2 * CONFIG.physics.gravity);
    const ballHigh = ballEnergyHeight > T.attackBallHeight;
    // Sisi dinding dekat ring sendiri: tim B (+1, kanan), tim A (-1, kiri).
    const ownWallSide =
      Math.sign(this.ownHoop.rimCenter.x - CONFIG.world.width / 2) || 1;
    // Garis aman di depan ring sendiri; bot tidak pernah masuk ke belakang
    // papan/pojok dinding sendiri (mencegah pinball trap & own goal).
    const ownSafeX = this.ownHoop.rimCenter.x - ownWallSide * T.ownCornerMargin;
    const ballBeyondOwnSafe =
      (ballPosition.x - ownSafeX) * ownWallSide > 0;

    let targetX = ballPosition.x;
    let jumpPressed = this.forceJump;
    this.forceJump = false;

    switch (this.currentState) {
      case 'RECOVER':
        targetX = CONFIG.teams[this.team].spawnX;
        this.recoverTimer += dt;
        if (
          this.jumpCooldown <= 0 &&
          !this.ragdoll.isFallen() &&
          Math.random() < difficulty.jumpProbability
        ) {
          jumpPressed = true;
          this.jumpCooldown = T.jumpCooldown;
        }
        if (
          !this.ragdoll.isFallen() &&
          this.recoverTimer >= CONFIG.ai.stuckRecoverDuration
        ) {
          this.currentState = 'CHASE_BALL';
          this.recoverTimer = 0;
        }
        break;

      case 'POSITION': {
        // Titik tengah antara bola dan ring sendiri: sisi yang tepat untuk
        // menghalau bola menjauh dari ring.
        targetX = (ballPosition.x + this.ownHoop.rimCenter.x) / 2;
        if (!ballHigh && !ballBeyondOwnSafe) {
          jumpPressed =
            jumpPressed ||
            this.tryClearJump(onAwaySide, dxBall, dyBall, difficulty.jumpProbability);
        }
        break;
      }

      case 'ATTACK':
        // Berlari menembus bola ke arah ring lawan.
        targetX = ballHigh
          ? ballPosition.x + awaySign * T.approachOffset
          : ballPosition.x + ringDir * T.attackRunAhead;
        if (!onAwaySide && !ballHigh) {
          targetX = ballPosition.x + awaySign * T.approachOffset;
        }
        if (!ballHigh) {
          jumpPressed =
            jumpPressed ||
            this.tryClearJump(onAwaySide, dxBall, dyBall, difficulty.jumpProbability);
        }
        break;

      case 'CHASE_BALL':
      default:
        // Bola terlalu dalam ke arah ring lawan (di balik titik kontak
        // ideal): jangan kejar sampai ke sudut - menunggu di zona ideal
        // jauh lebih efektif karena rebound akan melintas di depan bot.
        if (ballHigh) {
          targetX = idealX + awaySign * T.highBallWaitOffset;
        } else if (ballDeep) {
          targetX = idealX - ringDir * T.campWaitOffset;
        } else if (onAwaySide) {
          // Sudah di sisi belakang bola: terus berlari ke arah ring agar
          // kontak terjadi saat bergerak cepat menuju ring.
          targetX = ballPosition.x + ringDir * T.approachOffset;
        } else {
          // Pindah ke sisi belakang bola; lompati bola jika tepat di jalur.
          targetX = ballPosition.x + awaySign * T.approachOffset;
          jumpPressed =
            jumpPressed ||
            this.tryClearJump(onAwaySide, dxBall, dyBall, difficulty.jumpProbability);
        }
        break;
    }

    if (this.mistakeDirection !== 0 && this.currentState !== 'RECOVER') {
      targetX += this.mistakeDirection * T.mistakeOffset;
    }

    if (ballHigh) {
      // Selama bola masih tinggi, semua state menunggu di zona aman dekat
      // titik kontak ideal (bukan mengejar bola ke ring lawan).
      targetX = idealX + awaySign * T.highBallWaitOffset;
    }

    if (ballBeyondOwnSafe && !ballHigh) {
      // Bola di pojok belakang papan sendiri: jangan ikut masuk. Menjauh
      // sejauh > stuckClearRadius membiarkan aturan jump-ball mereset bola.
      targetX = ballPosition.x - ownWallSide * T.cornerRetreat;
    }

    // Jaga target tetap di sisi lapangan dari ring sendiri (tidak pernah ke
    // belakang papan atau menempel dinding sendiri).
    targetX =
      ownWallSide > 0
        ? Math.min(targetX, ownSafeX)
        : Math.max(targetX, ownSafeX);

    // Anti-buntu: bot dekat bola lama tanpa tendangan apa pun (bola terjepit
    // dinding/papan/tumpukan) -> lompat ke arah bola untuk memicu kontak baru.
    if (
      this.currentState === 'CHASE_BALL' &&
      !ballHigh &&
      this.noKickTimer >= T.noKickJumpTime &&
      distanceToBall < T.stuckKickDistance &&
      this.ragdoll.isGrounded() &&
      this.jumpCooldown <= 0
    ) {
      jumpPressed = true;
      this.jumpCooldown = T.jumpCooldown;
      this.noKickTimer = T.noKickJumpTime * 0.5;
    }

    // Jangan pernah berburu di dalam dinding/papan.
    targetX = Math.min(
      Math.max(targetX, T.targetMinX),
      CONFIG.world.width - T.targetMinX,
    );

    const dx = targetX - torsoPosition.x;
    const direction =
      Math.abs(dx) > T.moveDeadzone ? Math.sign(dx) * difficulty.moveSpeedScale : 0;

    return { direction, jumpPressed };
  }

  private tryClearJump(
    onAwaySide: boolean,
    dxBall: number,
    dyBall: number,
    jumpProbability: number,
  ): boolean {
    const T = CONFIG.ai.tuning;
    if (this.jumpCooldown > 0) return false;
    if (onAwaySide) return false;
    // Bola rendah berada di jalur saat berpindah sisi: lompati.
    if (Math.abs(dxBall) > T.clearJumpDistance || dyBall > T.lowBallMaxHeight) {
      return false;
    }
    if (this.ragdoll.isGrounded()) {
      this.jumpCooldown = T.jumpCooldown;
      return Math.random() < jumpProbability;
    }
    return false;
  }

  private evaluateState(distanceToBall: number): void {
    const difficulty = CONFIG.ai[this.difficulty];
    const T = CONFIG.ai.tuning;

    if (this.ragdoll.isFallen()) {
      this.currentState = 'RECOVER';
      this.recoverTimer = 0;
      return;
    }

    const ballPosition = this.ball.getPosition();
    const torsoPosition = this.ragdoll.torso.getPosition();
    const ballVelocity = this.ball.body.getLinearVelocity();
    const ballEnergyHeight =
      ballPosition.y +
      (ballVelocity.y * ballVelocity.y) / (2 * CONFIG.physics.gravity);
    const ringDir =
      Math.sign(this.opponentHoop.rimCenter.x - ballPosition.x) ||
      CONFIG.teams[this.team].facing;
    const awaySign = -ringDir;
    const onAwaySide =
      (torsoPosition.x - ballPosition.x) * awaySign > -T.sideTolerance;

    if (
      distanceToBall < difficulty.attackDistance &&
      onAwaySide &&
      ballEnergyHeight <= T.attackBallHeight
    ) {
      this.currentState = 'ATTACK';
      return;
    }

    const ownWallSide =
      Math.sign(this.ownHoop.rimCenter.x - CONFIG.world.width / 2) || 1;
    const ownSafeX = this.ownHoop.rimCenter.x - ownWallSide * T.ownCornerMargin;
    const ballBeyondOwnSafe =
      (ballPosition.x - ownSafeX) * ownWallSide > 0;
    const ownDistance = Math.abs(ballPosition.x - this.ownHoop.rimCenter.x);
    if (
      ownDistance < difficulty.positionDistance * T.positionTriggerScale &&
      !ballBeyondOwnSafe
    ) {
      this.currentState = 'POSITION';
      return;
    }

    this.currentState = 'CHASE_BALL';
  }
}
