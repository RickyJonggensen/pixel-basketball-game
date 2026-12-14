import { Body, Vec2 } from 'planck';
import { CONFIG, TeamId } from '../config';
import { Ball } from './ball';
import { Ragdoll } from './ragdoll';

const DEG = Math.PI / 180;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngle(angle: number): number {
  let result = angle;
  while (result > Math.PI) result -= Math.PI * 2;
  while (result < -Math.PI) result += Math.PI * 2;
  return result;
}

export interface ControllerInput {
  direction: number;
  jumpPressed: boolean;
  armHeld: boolean;
  armReleased: boolean;
}

export interface AimTarget {
  x: number;
  y: number;
}

/**
 * Kecepatan awal agar bola melewati target dengan sudut masuk tertentu
 * (turun ke ring). Dipakai aim assist; null jika target tidak terjangkau.
 */
function requiredLaunch(
  dx: number,
  dy: number,
  entryAngleRad: number,
): { vx: number; vy: number } | null {
  if (dx < 0.05) return null;

  const g = CONFIG.physics.gravity;
  const tan = Math.tan(entryAngleRad);
  const denominator = dy + dx * tan;
  if (denominator <= 0.01) return null;

  const vx = Math.sqrt((0.5 * g * dx * dx) / denominator);
  const vy = (g * dx) / vx - vx * tan;
  if (vy <= 0) return null;

  return { vx, vy };
}

/**
 * Kontrol ragdoll (BLUEPRINT 6.3b/6.4):
 * - gerak, motor servo pinggul/lutut, PD torso & kepala,
 * - aksi lengan: ambil bola, tahan untuk charge, lepas untuk lempar
 *   dengan aim assist ke ring lawan.
 */
export class RagdollController {
  private phase = 0;
  private timeSinceGrounded = 999;
  private jumpBuffer = 0;
  private facing: number;
  private readonly initialFacing: number;
  private holding = false;
  private heldTime = 0;
  /**
   * Skala goyangan tembakan. Pemain memakai 1; AI mengubahnya sesuai kesulitan
   * sehingga bot memakai aturan jarak yang sama dengan besar goyangan berbeda.
   */
  shotSpreadScale = 1;

  private readonly handBodies: readonly Body[];

  constructor(
    private readonly ragdoll: Ragdoll,
    private readonly ball: Ball,
    private readonly team: TeamId,
    initialFacing: number,
    /** Posisi horizontal ring lawan; null berarti pakai target lempar. */
    private readonly opponentHoopX: number | null = null,
  ) {
    this.facing = initialFacing;
    this.initialFacing = initialFacing;
    this.handBodies = ragdoll.parts
      .filter((part) => part.name === 'lowerArmL' || part.name === 'lowerArmR')
      .map((part) => part.body);
  }

  get facingDirection(): number {
    return this.facing;
  }

  get isHoldingBall(): boolean {
    return this.holding;
  }

  /** 0..1 untuk bar charge di atas kepala. */
  get charge01(): number {
    if (!this.holding) return 0;
    return clamp(this.heldTime / CONFIG.ragdoll.arm.chargeMaxTime, 0, 1);
  }

  /**
   * Estimasi charge 0..1 untuk mencapai target dengan model lintasan yang sama
   * dipakai throwBall. Null berarti target di luar jangkauan model saat ini.
   */
  getShotChargeForTarget(target: AimTarget): number | null {
    const A = CONFIG.ragdoll.arm;
    const origin = this.ball.getPosition();
    const dx = Math.abs(target.x - origin.x);
    const dy = target.y - origin.y;
    const launch = requiredLaunch(dx, dy, A.entryAngleDeg * DEG);
    if (!launch) return null;

    const required = Math.hypot(launch.vx, launch.vy);
    if (required > A.throwMaxSpeed) return null;

    return clamp(
      (required - A.throwMinSpeed) / (A.throwMaxSpeed - A.throwMinSpeed),
      0,
      1,
    );
  }

  reset(): void {
    this.phase = 0;
    this.timeSinceGrounded = 999;
    this.jumpBuffer = 0;
    this.holding = false;
    this.heldTime = 0;
    this.currentSpeed = 0;
    this.facing = this.initialFacing;
    this.shotSpreadScale = 1;
    this.setArmMotorsEnabled(false);
  }

  private currentSpeed = 0;

  update(dt: number, input: ControllerInput, target: AimTarget): void {
    if (input.direction !== 0) this.facing = Math.sign(input.direction);

    const grounded = this.ragdoll.isGrounded();
    const jump = CONFIG.ragdoll.jump;
    const moveCfg = CONFIG.move;

    // Rampa kecepatan horizontal: akselerasi singkat di awal, lalu konstan di maxSpeed,
    // perlambatan singkat saat tombol dilepas.
    if (input.direction !== 0) {
      const targetSpeed = input.direction * moveCfg.maxSpeed;
      const rate = moveCfg.maxSpeed / moveCfg.accelTime;
      if (this.currentSpeed * input.direction < targetSpeed * input.direction) {
        this.currentSpeed += input.direction * rate * dt;
        if (this.currentSpeed * input.direction > targetSpeed * input.direction) {
          this.currentSpeed = targetSpeed;
        }
      } else {
        this.currentSpeed = targetSpeed;
      }
    } else {
      const rate = moveCfg.maxSpeed / moveCfg.decelTime;
      if (Math.abs(this.currentSpeed) > 0.01) {
        const sign = Math.sign(this.currentSpeed);
        this.currentSpeed -= sign * rate * dt;
        if (Math.sign(this.currentSpeed) !== sign) this.currentSpeed = 0;
      } else {
        this.currentSpeed = 0;
      }
    }

    this.timeSinceGrounded = grounded ? 0 : this.timeSinceGrounded + dt;
    if (input.jumpPressed) this.jumpBuffer = jump.bufferTime;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    const canJump = grounded || this.timeSinceGrounded <= jump.coyoteTime;
    if (this.jumpBuffer > 0 && canJump) {
      this.ragdoll.jump();
      this.jumpBuffer = 0;
      this.timeSinceGrounded = 999;
    }

    this.driveTorso(dt, grounded);
    this.applyTorsoPid();
    this.applyLegServos(dt, input.direction, grounded);
    this.applyHeadPid();
    this.updateArms(dt, input, target);
  }

  private driveTorso(dt: number, grounded: boolean): void {
    const T = CONFIG.ragdoll.walk;
    const torso = this.ragdoll.torso;

    if (Math.abs(normalizeAngle(torso.getAngle())) > T.maxMoveAngleRad) return;

    const acceleration = (grounded ? T.groundAccel : T.airAccel) * dt;
    const target = this.currentSpeed;

    // Torso dan kedua kaki didorong bersama agar tidak terjadi torsi pitching
    // besar antara torso dan kaki yang tertinggal (penyebab jatuh saat jalan).
    for (const body of this.ragdoll.locomotionBodies) {
      const velocity = body.getLinearVelocity();
      const delta = clamp(target - velocity.x, -acceleration, acceleration);
      body.setLinearVelocity(Vec2(velocity.x + delta, velocity.y));
    }
  }

  private applyTorsoPid(): void {
    const T = CONFIG.ragdoll.torso;
    const torso = this.ragdoll.torso;
    const angle = normalizeAngle(torso.getAngle());
    const fallen = Math.abs(angle) > T.fallenAngleRad;
    const kp = fallen ? T.recoverKp : T.kp;

    const torque = kp * -angle - T.kd * torso.getAngularVelocity();
    torso.applyTorque(clamp(torque, -T.maxTorque, T.maxTorque));
  }

  private applyLegServos(dt: number, direction: number, grounded: boolean): void {
    const W = CONFIG.ragdoll.walk;
    const joints = this.ragdoll.joints;
    const moving = grounded && direction !== 0;

    if (moving) this.phase += dt * W.cycleHz * Math.PI * 2;

    let hipL = 0;
    let hipR = 0;
    let kneeL = -W.stanceKneeDeg * DEG;
    let kneeR = -W.stanceKneeDeg * DEG;

    if (moving) {
      const swing = Math.sin(this.phase) * W.hipAmplitudeDeg * DEG;
      const bend = W.kneeBendDeg * DEG;
      const swingPhase = Math.cos(this.phase);

      hipL = swing;
      hipR = -swing;
      kneeL = -bend * Math.max(0, swingPhase);
      kneeR = -bend * Math.max(0, -swingPhase);
    }

    this.servo(joints.hipL, hipL, W.servoKp, W.maxServoSpeed);
    this.servo(joints.hipR, hipR, W.servoKp, W.maxServoSpeed);
    this.servo(joints.kneeL, kneeL, W.servoKp, W.maxServoSpeed);
    this.servo(joints.kneeR, kneeR, W.servoKp, W.maxServoSpeed);
  }

  private applyHeadPid(): void {
    const H = CONFIG.ragdoll.head;
    const head = this.ragdoll.head;
    const torso = this.ragdoll.torso;

    const relativeAngle = normalizeAngle(head.getAngle() - torso.getAngle());
    const relativeVelocity = head.getAngularVelocity() - torso.getAngularVelocity();
    const torque = -H.kp * relativeAngle - H.kd * relativeVelocity;

    head.applyTorque(clamp(torque, -H.maxTorque, H.maxTorque));
  }

  private updateArms(dt: number, input: ControllerInput, target: AimTarget): void {
    const A = CONFIG.ragdoll.arm;

    // Bola bisa hilang dari pegangan (reset skor, dsb.).
    if (this.holding && !this.ball.isHeldBy(this)) {
      this.holding = false;
      this.heldTime = 0;
    }

    if (input.armHeld) {
      if (!this.holding && this.ball.isFree() && this.handDistance() <= A.grabRadius) {
        if (this.ball.tryGrab(this)) {
          this.holding = true;
          this.heldTime = 0;
        }
      }

      if (this.holding) {
        this.heldTime += dt;
        const torso = this.ragdoll.torso.getPosition();
        const holdX = clamp(
          torso.x + this.facing * A.holdOffsetX,
          0.5,
          CONFIG.world.width - 0.5,
        );
        const holdY = torso.y + A.holdOffsetY;
        this.ball.holdAt(holdX, holdY);
        this.aimArms(holdX, holdY);
        return;
      }

      // Tanpa bola: lengan mengarah ke bola terdekat, atau ke atas-depan.
      const ballPosition = this.ball.getPosition();
      const torso = this.ragdoll.torso.getPosition();
      const near = Math.hypot(ballPosition.x - torso.x, ballPosition.y - torso.y) < 5;
      this.aimArms(
        near ? ballPosition.x : torso.x + this.facing * 1.5,
        near ? ballPosition.y : torso.y + 2.5,
      );
      return;
    }

    if (input.armReleased) this.throwBall(target);

    if (this.holding) this.ball.release(this);
    this.holding = false;
    this.heldTime = 0;
    this.setArmMotorsEnabled(false);
  }

  private handDistance(): number {
    const ballPosition = this.ball.getPosition();
    let nearest = Number.POSITIVE_INFINITY;

    for (const hand of this.handBodies) {
      const position = hand.getPosition();
      nearest = Math.min(
        nearest,
        Math.hypot(ballPosition.x - position.x, ballPosition.y - position.y),
      );
    }

    return nearest;
  }

  private aimArms(targetX: number, targetY: number): void {
    const A = CONFIG.ragdoll.arm;
    const J = CONFIG.ragdoll.joints;
    const torsoAngle = normalizeAngle(this.ragdoll.torso.getAngle());
    const joints = this.ragdoll.joints;

    const shoulders = [joints.shoulderL, joints.shoulderR];
    for (const joint of shoulders) {
      const anchor = joint.getAnchorA();
      const desiredWorld = Math.atan2(targetX - anchor.x, -(targetY - anchor.y));
      const targetAngle = clamp(
        normalizeAngle(desiredWorld - torsoAngle),
        J.shoulderDeg.lower * DEG,
        J.shoulderDeg.upper * DEG,
      );
      const error = targetAngle - joint.getJointAngle();
      joint.enableMotor(true);
      joint.setMaxMotorTorque(A.shoulderMaxTorque);
      joint.setMotorSpeed(
        clamp(error * A.aimServoKp, -A.shoulderMotorSpeed, A.shoulderMotorSpeed),
      );
    }

    const elbows = [joints.elbowL, joints.elbowR];
    const elbowTarget = A.elbowBendDeg * DEG;
    for (const joint of elbows) {
      const error = elbowTarget - joint.getJointAngle();
      joint.enableMotor(true);
      joint.setMaxMotorTorque(A.elbowMaxTorque);
      joint.setMotorSpeed(
        clamp(error * A.aimServoKp, -A.elbowMotorSpeed, A.elbowMotorSpeed),
      );
    }
  }

  private setArmMotorsEnabled(enabled: boolean): void {
    const joints = this.ragdoll.joints;
    for (const joint of [joints.shoulderL, joints.shoulderR, joints.elbowL, joints.elbowR]) {
      joint.enableMotor(enabled);
    }
  }

  /**
   * Goyangan arah/tenaga dari jarak horizontal pelempar ke ring lawan.
   * Kurva smoothstep (bukan if bertingkat), lalu dikalikan keadaan fisik yang
   * sudah ada: berlari, melompat, dan didorong.
   */
  private getShotSpread(distance: number): { angleRad: number; power: number } {
    const S = CONFIG.shotSpread;
    const t = clamp((distance - S.curveStart) / (S.curveEnd - S.curveStart), 0, 1);
    const curve = t * t * (3 - 2 * t);
    const baseDeg = Math.min(S.nearDeg + (S.farDeg - S.nearDeg) * curve, S.maxDeg);
    const basePower = Math.min(baseDeg * S.powerPerDeg, S.maxPower);

    const speed = Math.abs(this.ragdoll.torso.getLinearVelocity().x);
    const run = clamp(speed / CONFIG.move.maxSpeed, 0, 1);
    const push = clamp(
      (speed - CONFIG.move.maxSpeed) / Math.max(0.01, S.pushSpeed - CONFIG.move.maxSpeed),
      0,
      1,
    );
    let motion = 1 + run * (S.runFactor - 1) + push * (S.pushedFactor - 1);
    if (!this.ragdoll.isGrounded()) motion *= S.airFactor;

    const scale = motion * this.shotSpreadScale;
    return { angleRad: baseDeg * scale * DEG, power: basePower * scale };
  }

  private throwBall(target: AimTarget): void {
    if (!this.ball.isHeldBy(this)) return;

    const A = CONFIG.ragdoll.arm;
    const charge = clamp(this.heldTime / A.chargeMaxTime, 0, 1);
    const origin = this.ball.getPosition();
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const fallbackAngle = 65 * DEG;

    let dirX = this.facing * Math.cos(fallbackAngle);
    let dirY = Math.sin(fallbackAngle);
    let speed = A.throwMinSpeed + (A.throwMaxSpeed - A.throwMinSpeed) * charge;

    if (A.assistEnabled) {
      const launch = requiredLaunch(Math.abs(dx), dy, A.entryAngleDeg * DEG);
      if (launch) {
        const required = Math.hypot(launch.vx, launch.vy);
        const targetSpeed = clamp(required, A.throwMinSpeed, A.throwMaxSpeed);
        speed = A.throwMinSpeed + (targetSpeed - A.throwMinSpeed) * charge;

        const sign = Math.abs(dx) < 0.05 ? this.facing : Math.sign(dx);
        dirX = (sign * launch.vx) / required;
        dirY = launch.vy / required;
      }
    }

    // Goyangan acak jarak + keadaan fisik. Fisika yang menentukan masuk/tidak.
    const hoopX = this.opponentHoopX ?? target.x;
    const throwerX = this.ragdoll.torso.getPosition().x;
    const spread = this.getShotSpread(Math.abs(throwerX - hoopX));
    const angle = (Math.random() * 2 - 1) * spread.angleRad;
    const power = (Math.random() * 2 - 1) * spread.power;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const jitteredX = dirX * cos - dirY * sin;
    const jitteredY = dirX * sin + dirY * cos;
    const finalSpeed = Math.max(1, speed * (1 + power));

    this.ball.recordThrow(this.team);
    this.ball.release(this);
    this.ball.body.setLinearVelocity(Vec2(jitteredX * finalSpeed, jitteredY * finalSpeed));
    this.ball.body.setAngularVelocity(A.throwSpin);
    this.ball.body.setAwake(true);

    this.holding = false;
    this.heldTime = 0;
  }

  private servo(
    joint: { getJointAngle(): number; setMotorSpeed(speed: number): void },
    target: number,
    kp: number,
    maxSpeed: number,
  ): void {
    const error = target - joint.getJointAngle();
    joint.setMotorSpeed(clamp(error * kp, -maxSpeed, maxSpeed));
  }
}
