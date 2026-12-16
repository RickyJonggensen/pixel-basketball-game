import { CONFIG, TeamId } from '../config';
import { Ball } from '../physics/ball';
import { Hoop } from '../physics/hoop';
import { Ragdoll } from '../physics/ragdoll';
import {
  AimTarget,
  ControllerInput,
  RagdollController,
} from '../physics/ragdollController';

export type AIState = 'CHASE_BALL' | 'ATTACK' | 'SHOOT' | 'DEFEND' | 'RECOVER';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * AI State Machine (BLUEPRINT 8.1 + tembakan fleksibel):
 * - CHASE_BALL, ATTACK, SHOOT, DEFEND, RECOVER.
 * - Tidak ada batas jarak yang memblokir tembakan: shot clock memaksa lepas,
 *   dan jalur yang terhalang / dorongan keras memicu lob langsung.
 * - SHOOT memakai target charge dari jarak/tinggi ring, dengan timeout absolut.
 * - Watchdog anti-stuck tetap aktif, tetapi tidak memotong SHOOT yang sah.
 */
export class AIController {
  private currentState: AIState = 'CHASE_BALL';
  private noiseDirection = 0;
  private noiseTimer = 0;
  private decisionCooldown = 0;
  private isHolding = false;
  private shootTimer = 0;
  private shotCooldownTimer = 0;
  private shotReleased = false;
  /** Lama bola terus dipegang; dipakai shot clock. */
  private holdTimer = 0;
  /** Jarak torso ke ring lawan saat bola mulai dipegang (deteksi terdorong jauh). */
  private holdStartDistance = 0;
  private wasHolding = false;
  /** Tembakan paksa (shot clock / terhalang / terdorong) memakai lob lebih tinggi. */
  private forceLob = false;
  private shotAimTarget: AimTarget | null = null;
  private shotChargeTarget = 0;
  private lastX = 0;
  private stateTimer = 0;
  private stuckWatchdogTimer = 0;

  constructor(
    private readonly ragdoll: Ragdoll,
    private readonly controller: RagdollController,
    private readonly ball: Ball,
    private readonly ownHoop: Hoop,
    private readonly opponentHoop: Hoop,
    private readonly team: TeamId,
    private readonly difficulty: 'easy' | 'normal' | 'hard',
    /** Torso lawan, untuk mendeteksi jalur tembakan yang terhalang. */
    private readonly opponentRagdoll: Ragdoll | null = null,
  ) {
    // Bot memakai aturan jarak yang sama; kesulitan hanya menskalakan goyangan.
    this.controller.shotSpreadScale = CONFIG.shotSpread.difficultyScale[difficulty];
  }

  reset(): void {
    this.currentState = 'CHASE_BALL';
    this.noiseDirection = 0;
    this.noiseTimer = 0;
    this.decisionCooldown = 0;
    this.isHolding = false;
    this.shootTimer = 0;
    this.shotCooldownTimer = 0;
    this.shotReleased = false;
    this.holdTimer = 0;
    this.holdStartDistance = 0;
    this.wasHolding = false;
    this.forceLob = false;
    this.shotAimTarget = null;
    this.shotChargeTarget = 0;
    this.lastX = this.ragdoll.torso.getPosition().x;
    this.stateTimer = 0;
    this.stuckWatchdogTimer = 0;
    this.controller.shotSpreadScale = CONFIG.shotSpread.difficultyScale[this.difficulty];
  }

  /** Target lempar untuk controller; dipakai Game/headless. */
  getAimTarget(): AimTarget {
    if (this.currentState === 'SHOOT' && this.shotAimTarget) {
      return this.shotAimTarget;
    }
    // Selalu ring lawan, tidak pernah ring sendiri.
    return this.opponentHoop.rimCenter;
  }

  update(dt: number): ControllerInput {
    const config = CONFIG.ai[this.difficulty];
    const torsoPos = this.ragdoll.torso.getPosition();
    const ballPos = this.ball.getPosition();
    const isBallGrabbed = this.ball.isHeldBy(this.controller);

    // Shot clock berjalan selama bola benar-benar dipegang.
    this.holdTimer = isBallGrabbed ? this.holdTimer + dt : 0;
    const distanceToRim = Math.abs(torsoPos.x - this.opponentHoop.rimCenter.x);
    if (isBallGrabbed && !this.wasHolding) this.holdStartDistance = distanceToRim;
    this.wasHolding = isBallGrabbed;

    // Watchdog anti-stuck: SHOOT sengaja dikecualikan agar charge tidak diputus.
    this.stateTimer += dt;
    this.stuckWatchdogTimer += dt;
    if (this.stuckWatchdogTimer >= 1.0) {
      if (this.currentState !== 'SHOOT') {
        const movedDist = Math.abs(torsoPos.x - this.lastX);
        if (movedDist < 0.2 && !isBallGrabbed && this.currentState !== 'RECOVER') {
          this.currentState = 'CHASE_BALL';
          this.stateTimer = 0;
        }
        if (this.stateTimer >= 3.0) {
          this.currentState = 'CHASE_BALL';
          this.stateTimer = 0;
        }
      }
      this.lastX = torsoPos.x;
      this.stuckWatchdogTimer = 0;
    }

    this.decisionCooldown -= dt;
    if (this.decisionCooldown <= 0) {
      this.decisionCooldown = config.reactionTime + (Math.random() * 0.2 - 0.1);
      this.evaluateState();
      // Debug log state AI
      if (CONFIG.render.showDebugHud || (window as any).__aiDebug) {
        console.log(`[AI Team ${this.team}] State: ${this.currentState}, holding: ${isBallGrabbed}`);
      }
    }

    this.noiseTimer -= dt;
    if (this.noiseTimer <= 0) {
      this.noiseTimer = 1.2 + Math.random() * 1.5;
      if (Math.random() < config.mistakeChance) {
        this.noiseDirection = (Math.random() > 0.5 ? 1 : -1) * 0.8;
      } else {
        this.noiseDirection = 0;
      }
    }

    let targetX = ballPos.x;
    let jump = false;
    let armHeld = false;
    let armReleased = false;

    // Terdorong/terjatuh membatalkan SHOOT, lalu masuk RECOVER.
    if (this.ragdoll.isFallen()) {
      if (this.currentState === 'SHOOT') this.cancelShot('RECOVER');
      this.currentState = 'RECOVER';
    }

    // Shot clock / jalur terhalang / terdorong jauh: tembak sekarang juga dari
    // posisi mana pun. Tidak ada syarat jarak maksimum yang menahan.
    if (this.currentState === 'ATTACK' && isBallGrabbed) {
      if (this.shouldForceShot()) {
        this.startShot(true);
      } else if (this.shouldTakeNormalShot()) {
        this.startShot(false);
      }
    }

    switch (this.currentState) {
      case 'RECOVER':
        targetX = CONFIG.ball.spawnX;
        jump = Math.random() < 0.4;
        if (!this.ragdoll.isFallen()) {
          this.currentState = 'CHASE_BALL';
        }
        break;

      case 'DEFEND':
        // Jaga di antara ownHoop dan tengah lapangan
        targetX = (this.ownHoop.rimCenter.x + CONFIG.ball.spawnX) / 2;
        if (Math.abs(ballPos.x - this.ownHoop.rimCenter.x) < 6.0) {
          targetX = ballPos.x;
        }
        if (isBallGrabbed || Math.hypot(ballPos.x - torsoPos.x, ballPos.y - torsoPos.y) < config.reachRadius) {
          armHeld = true;
          this.isHolding = true;
        } else if (this.isHolding) {
          armHeld = false;
          armReleased = true;
          this.isHolding = false;
        }
        break;

      case 'SHOOT':
        if (this.shotReleased) {
          // Tetap di tempat selama follow-through: jangan mengejar bola yang
          // baru dilepas (bisa menabrak/menangkap tembakan sendiri).
          targetX = torsoPos.x;
          // Tetap di SHOOT selama cooldown: tidak boleh langsung grab lagi.
          this.shotCooldownTimer -= dt;
          if (this.shotCooldownTimer <= 0) {
            this.currentState = 'CHASE_BALL';
            this.stateTimer = 0;
            this.shotReleased = false;
            this.shotAimTarget = null;
            this.shotChargeTarget = 0;
            this.forceLob = false;
            this.evaluateState();
          }
          break;
        }

        // Bola hilang saat mencharge: batalkan tanpa melempar.
        if (!isBallGrabbed) {
          this.cancelShot('CHASE_BALL');
          break;
        }

        this.shootTimer += dt;
        armHeld = true;
        this.isHolding = true;

        // Dorongan keras saat mencharge tetap boleh menaikkan lob.
        const torsoSpeed = Math.abs(this.ragdoll.torso.getLinearVelocity().x);
        if (torsoSpeed >= CONFIG.ai.pushShotSpeed) this.forceLob = true;

        // Perbarui aim dari posisi bola saat ini agar lemparan tetap presisi.
        this.shotAimTarget = this.makeShotAimTarget();
        this.shotChargeTarget = this.makeShotChargeTarget();

        if (Math.abs(ballPos.x - this.opponentHoop.rimCenter.x) < CONFIG.ai.shootMinDistance) {
          // Terlalu dekat/di bawah ring: mundur sedikit dan/atau lompat sambil charge.
          const awaySign = ballPos.x >= this.opponentHoop.rimCenter.x ? 1 : -1;
          targetX = this.opponentHoop.rimCenter.x + awaySign * CONFIG.ai.tooCloseBackoff;
          jump = Math.random() < CONFIG.ai.tooCloseJumpChance;
        } else {
          // Berhenti bergerak agar arah hadap tidak berbalik selama charge.
          targetX = torsoPos.x;
        }

        // Timeout absolut: apa pun jaraknya, lengan wajib dilepas di sini.
        if (
          this.controller.charge01 >= this.shotChargeTarget ||
          this.shootTimer >= CONFIG.ragdoll.arm.aiMaxChargeTime
        ) {
          armHeld = false;
          armReleased = true;
          this.isHolding = false;
          this.shotReleased = true;
          this.shotCooldownTimer = CONFIG.ai.shootCooldown;
        }
        break;

      case 'ATTACK':
        if (isBallGrabbed) {
          // Bergerak ke jarak tembak yang nyaman dari ring LAWAN sambil
          // mempertahankan pegangan bola.
          const sideSign = this.team === 'a' ? -1 : 1;
          targetX =
            this.opponentHoop.rimCenter.x +
            sideSign * CONFIG.ai.attackHoldDistance;
          armHeld = true;
          this.isHolding = true;
        } else {
          targetX = ballPos.x;
          if (Math.hypot(ballPos.x - torsoPos.x, ballPos.y - torsoPos.y) < config.reachRadius) {
            armHeld = true;
            this.isHolding = true;
          }
        }
        break;

      case 'CHASE_BALL':
      default:
        targetX = ballPos.x + this.noiseDirection;
        if (Math.hypot(ballPos.x - torsoPos.x, ballPos.y - torsoPos.y) < config.reachRadius) {
          armHeld = true;
          this.isHolding = true;
        } else if (this.isHolding && Math.random() < 0.4) {
          armHeld = false;
          armReleased = true;
          this.isHolding = false;
        }
        break;
    }

    const dx = targetX - torsoPos.x;
    let direction = 0;
    if (Math.abs(dx) > 0.25) {
      direction = dx > 0 ? 1 : -1;
    }

    if (ballPos.y < torsoPos.y - 1.2 && Math.abs(ballPos.x - torsoPos.x) < 2.5 && Math.random() < 0.3) {
      jump = true;
    }

    return {
      direction,
      jumpPressed: jump,
      armHeld,
      armReleased,
    };
  }

  private evaluateState(): void {
    // Tembakan dan cooldown-nya tidak boleh dipotong evaluasi reaksi/watchdog.
    if (this.currentState === 'SHOOT') return;

    const ballPos = this.ball.getPosition();
    const isBallGrabbed = this.ball.isHeldBy(this.controller);
    const opponentGrabbed = !isBallGrabbed && !this.ball.isFree();

    if (this.ragdoll.isFallen()) {
      this.currentState = 'RECOVER';
      this.stateTimer = 0;
      return;
    }

    if (isBallGrabbed) {
      if (this.currentState !== 'ATTACK') {
        this.currentState = 'ATTACK';
        this.stateTimer = 0;
      }
      return;
    }

    const defendingSide = this.team === 'a' ? ballPos.x < 16 : ballPos.x > 16;
    if (opponentGrabbed || defendingSide) {
      if (this.currentState !== 'DEFEND') {
        this.currentState = 'DEFEND';
        this.stateTimer = 0;
      }
      return;
    }

    if (this.currentState !== 'CHASE_BALL') {
      this.currentState = 'CHASE_BALL';
      this.stateTimer = 0;
    }
  }

  /**
   * Kapan bot wajib menembak tanpa menunggu jarak ideal:
   * - shot clock hampir habis (masih menyisakan waktu charge maksimum),
   * - jalur ke ring terhalang lawan,
   * - bot terdorong keras atau terdorong jauh dari titik pegang awal.
   */
  private shouldForceShot(): boolean {
    const chargeTime = CONFIG.ragdoll.arm.aiMaxChargeTime;
    const clockDeadline = Math.max(0, CONFIG.ai.shotClock - chargeTime);
    if (this.holdTimer >= clockDeadline) return true;
    if (this.isPathBlocked()) return true;
    if (Math.abs(this.ragdoll.torso.getLinearVelocity().x) >= CONFIG.ai.pushShotSpeed) {
      return true;
    }
    const distanceToRim = Math.abs(
      this.ragdoll.torso.getPosition().x - this.opponentHoop.rimCenter.x,
    );
    return distanceToRim - this.holdStartDistance >= CONFIG.ai.pushDistanceDelta;
  }

  /** Tembakan normal: sudah cukup lama memegang dan berada di jarak ideal. */
  private shouldTakeNormalShot(): boolean {
    if (this.holdTimer < CONFIG.ai.shotSetupTime) return false;
    const distanceToRim = Math.abs(
      this.ragdoll.torso.getPosition().x - this.opponentHoop.rimCenter.x,
    );
    return (
      distanceToRim >= CONFIG.ai.idealMinDistance &&
      distanceToRim <= CONFIG.ai.idealMaxDistance
    );
  }

  /** Ada lawan di antara torso bot dan ring lawan. */
  private isPathBlocked(): boolean {
    if (!this.opponentRagdoll) return false;

    const rim = this.opponentHoop.rimCenter;
    const self = this.ragdoll.torso.getPosition();
    const opponent = this.opponentRagdoll.torso.getPosition();

    const span = rim.x - self.x;
    if (Math.abs(span) < 0.5) return false;

    const t = (opponent.x - self.x) / span;
    if (t <= 0.05 || t >= 0.95) return false;

    const lineY = self.y + (rim.y - self.y) * t;
    return Math.abs(opponent.y - lineY) <= CONFIG.ai.contestedLineToleranceY;
  }

  private startShot(forceLob = false): void {
    this.currentState = 'SHOOT';
    this.stateTimer = 0;
    this.shootTimer = 0;
    this.shotCooldownTimer = 0;
    this.shotReleased = false;
    this.forceLob = forceLob;
    // Charge yang terkumpul saat ATTACK tidak boleh membuat tembakan langsung
    // penuh; mulai dari nol agar target charge benar-benar dihormati.
    this.controller.resetCharge();
    this.shotAimTarget = this.makeShotAimTarget();
    this.shotChargeTarget = this.makeShotChargeTarget();
  }

  private makeShotAimTarget(): AimTarget {
    // Target sama dengan pemain: pusat ring lawan; goyangan ditangani controller.
    const rim = this.opponentHoop.rimCenter;
    return { x: rim.x, y: rim.y };
  }

  private makeShotChargeTarget(): number {
    const base = this.controller.getShotChargeForTarget(this.shotAimTarget!)
      ?? CONFIG.ai.shootMaxCharge;
    const bonus = this.forceLob ? CONFIG.ai.lobChargeBonus : 0;

    return clamp(base + bonus, CONFIG.ai.shootMinCharge, CONFIG.ai.shootMaxCharge);
  }

  private cancelShot(nextState: AIState): void {
    this.currentState = nextState;
    this.stateTimer = 0;
    this.shootTimer = 0;
    this.shotCooldownTimer = 0;
    this.shotReleased = false;
    this.shotAimTarget = null;
    this.shotChargeTarget = 0;
    this.forceLob = false;
    this.isHolding = false;
  }
}
