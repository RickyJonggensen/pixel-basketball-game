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

const DEG = Math.PI / 180;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * AI State Machine (BLUEPRINT 8.1 + tembakan fleksibel):
 * - CHASE_BALL, ATTACK, SHOOT, DEFEND, RECOVER.
 * - SHOOT memakai target charge dari jarak/tinggi ring, dengan timeout absolut.
 * - Hysteresis jarak mencegah keputusan tembak berubah di perbatasan jarak.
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
  private shootRangeLatched = false;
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
  ) {}

  reset(): void {
    this.currentState = 'CHASE_BALL';
    this.noiseDirection = 0;
    this.noiseTimer = 0;
    this.decisionCooldown = 0;
    this.isHolding = false;
    this.shootTimer = 0;
    this.shotCooldownTimer = 0;
    this.shotReleased = false;
    this.shootRangeLatched = false;
    this.shotAimTarget = null;
    this.shotChargeTarget = 0;
    this.lastX = this.ragdoll.torso.getPosition().x;
    this.stateTimer = 0;
    this.stuckWatchdogTimer = 0;
  }

  /** Target lempar untuk controller; dipakai Game/headless agar error arah AI nyata. */
  getAimTarget(): AimTarget {
    if (this.currentState === 'SHOOT' && this.shotAimTarget) {
      return this.shotAimTarget;
    }
    return this.opponentHoop.rimCenter;
  }

  update(dt: number): ControllerInput {
    const config = CONFIG.ai[this.difficulty];
    const torsoPos = this.ragdoll.torso.getPosition();
    const ballPos = this.ball.getPosition();
    const isBallGrabbed = this.ball.isHeldBy(this.controller);

    // Watchdog anti-stuck: SHOOT sengaja dikecualikan agar charge tidak diputus.
    this.stateTimer += dt;
    this.stuckWatchdogTimer += dt;
    if (this.stuckWatchdogTimer >= 1.0) {
      if (this.currentState !== 'SHOOT') {
        const movedDist = Math.abs(torsoPos.x - this.lastX);
        if (movedDist < 0.2 && !isBallGrabbed && this.currentState !== 'RECOVER') {
          this.currentState = 'CHASE_BALL';
          this.stateTimer = 0;
          this.shootRangeLatched = false;
        }
        if (this.stateTimer >= 3.0) {
          this.currentState = 'CHASE_BALL';
          this.stateTimer = 0;
          this.shootRangeLatched = false;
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

    // Latch hanya untuk batas jauh: masuk <= max, baru terbuka di luar max + margin.
    // Terlalu dekat tetap boleh SHOOT dan ditangani dengan mundur/lompat.
    if (this.currentState === 'ATTACK' && isBallGrabbed) {
      const distanceToOpponentRim = Math.abs(torsoPos.x - this.opponentHoop.rimCenter.x);
      if (distanceToOpponentRim <= CONFIG.ai.shootMaxDistance) {
        this.shootRangeLatched = true;
      } else if (distanceToOpponentRim > CONFIG.ai.shootMaxDistance + CONFIG.ai.shootDistanceHysteresis) {
        this.shootRangeLatched = false;
      }

      const directionToOpponent = this.opponentHoop.rimCenter.x >= torsoPos.x ? 1 : -1;
      const facingOpponent = this.controller.facingDirection === directionToOpponent;
      if (this.shootRangeLatched && facingOpponent) {
        this.startShot();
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
          // Tetap di SHOOT selama cooldown: tidak boleh langsung grab lagi.
          this.shotCooldownTimer -= dt;
          if (this.shotCooldownTimer <= 0) {
            this.currentState = 'CHASE_BALL';
            this.stateTimer = 0;
            this.shootRangeLatched = false;
            this.shotReleased = false;
            this.shotAimTarget = null;
            this.shotChargeTarget = 0;
            this.evaluateState();
          }
          break;
        }

        // Bola hilang saat mencharge: batalkan tanpa melempar.
        if (!isBallGrabbed) {
          this.cancelShot('CHASE_BALL');
          break;
        }

        // Terdorong terlalu jauh: batalkan charge, lalu ATTACK mendekat lagi.
        const shootDistance = Math.abs(ballPos.x - this.opponentHoop.rimCenter.x);
        if (shootDistance > CONFIG.ai.shootMaxDistance + CONFIG.ai.shootDistanceHysteresis) {
          this.cancelShot('ATTACK');
          targetX = this.opponentHoop.rimCenter.x + (this.team === 'a' ? -2.0 : 2.0);
          break;
        }

        this.shootTimer += dt;
        armHeld = true;
        this.isHolding = true;

        // Perbarui aim dari posisi bola saat ini agar lemparan tetap presisi.
        this.shotAimTarget = this.makeShotAimTarget();
        this.shotChargeTarget = this.makeShotChargeTarget();

        if (shootDistance < CONFIG.ai.shootMinDistance) {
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
          // Bergerak mendekati ring LAWAN sambil mempertahankan pegangan bola.
          targetX = this.opponentHoop.rimCenter.x + (this.team === 'a' ? -2.0 : 2.0);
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
      this.shootRangeLatched = false;
      return;
    }

    if (isBallGrabbed) {
      if (this.currentState !== 'ATTACK') {
        this.currentState = 'ATTACK';
        this.stateTimer = 0;
        this.shootRangeLatched = false;
      }
      return;
    }

    const defendingSide = this.team === 'a' ? ballPos.x < 16 : ballPos.x > 16;
    if (opponentGrabbed || defendingSide) {
      if (this.currentState !== 'DEFEND') {
        this.currentState = 'DEFEND';
        this.stateTimer = 0;
        this.shootRangeLatched = false;
      }
      return;
    }

    if (this.currentState !== 'CHASE_BALL') {
      this.currentState = 'CHASE_BALL';
      this.stateTimer = 0;
      this.shootRangeLatched = false;
    }
  }

  private startShot(): void {
    this.currentState = 'SHOOT';
    this.stateTimer = 0;
    this.shootTimer = 0;
    this.shotCooldownTimer = 0;
    this.shotReleased = false;
    this.shotAimTarget = this.makeShotAimTarget();
    this.shotChargeTarget = this.makeShotChargeTarget();
  }

  private makeShotAimTarget(): AimTarget {
    const errorDeg = (Math.random() * 2 - 1) * CONFIG.ai[this.difficulty].shootAimErrorDeg;
    const errorRad = errorDeg * DEG;
    const ballPosition = this.ball.getPosition();
    const rim = this.opponentHoop.rimCenter;
    const targetY = rim.y + CONFIG.hoop.sensorOffsetY;
    const dx = rim.x - ballPosition.x;
    const dy = targetY - ballPosition.y;

    return {
      x: ballPosition.x + dx * Math.cos(errorRad) - dy * Math.sin(errorRad),
      y: ballPosition.y + dx * Math.sin(errorRad) + dy * Math.cos(errorRad),
    };
  }

  private makeShotChargeTarget(): number {
    // Hitung charge pada target hasil error agar model lintasan sama dengan lemparan.
    const base = this.controller.getShotChargeForTarget(this.shotAimTarget!)
      ?? CONFIG.ai.shootMaxCharge;
    const error = (Math.random() * 2 - 1) * CONFIG.ai[this.difficulty].shootChargeError;

    return clamp(
      base + error,
      CONFIG.ai.shootMinCharge,
      CONFIG.ai.shootMaxCharge,
    );
  }

  private cancelShot(nextState: AIState): void {
    this.currentState = nextState;
    this.stateTimer = 0;
    this.shootTimer = 0;
    this.shotCooldownTimer = 0;
    this.shotReleased = false;
    this.shootRangeLatched = false;
    this.shotAimTarget = null;
    this.shotChargeTarget = 0;
    this.isHolding = false;
  }
}
