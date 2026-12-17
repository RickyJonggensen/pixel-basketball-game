import { Vec2 } from 'planck';
import { CONFIG, TeamId } from '../config';
import { Ball } from './ball';
import { Ragdoll, RagdollPartName } from './ragdoll';

const DEG = Math.PI / 180;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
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
}

/**
 * Kontrol ragdoll (BLUEPRINT 6.3b/6.4):
 * - gerak, motor servo pinggul/lutut, PD torso & kepala;
 * - lengan berayun otomatis ke arah bola saat nearby;
 * - tendangan otomatis berbasis kecepatan horizontal saat bola menyentuh tubuh.
 */
export class RagdollController {
  private phase = 0;
  private timeSinceGrounded = 999;
  private jumpBuffer = 0;
  private facing: number;
  private readonly initialFacing: number;
  private currentSpeed = 0;
  private kickCooldown = 0;

  constructor(
    private readonly ragdoll: Ragdoll,
    private readonly ball: Ball,
    private readonly team: TeamId,
    initialFacing: number,
    /** Posisi horizontal ring lawan. */
    private readonly opponentHoopX: number,
  ) {
    this.facing = initialFacing;
    this.initialFacing = initialFacing;
  }

  get facingDirection(): number {
    return this.facing;
  }

  /**
   * Kecepatan lari horizontal untuk tendangan. Memakai nilai target lari
   * (currentSpeed) sebagai lantai agar ayunan langkah ragdoll yang sesaat
   * memperlambat torso tidak menurunkan tenaga tendangan.
   */
  captureKickSpeed(): number {
    return Math.max(
      Math.abs(this.ragdoll.torso.getLinearVelocity().x),
      Math.abs(this.currentSpeed),
    );
  }

  reset(): void {
    this.phase = 0;
    this.timeSinceGrounded = 999;
    this.jumpBuffer = 0;
    this.currentSpeed = 0;
    this.facing = this.initialFacing;
    this.kickCooldown = 0;
    this.setArmMotorsEnabled(false);
  }

  update(dt: number, input: ControllerInput): void {
    if (input.direction !== 0) this.facing = Math.sign(input.direction);

    const grounded = this.ragdoll.isGrounded();
    const jump = CONFIG.ragdoll.jump;
    const moveCfg = CONFIG.move;

    // Rampa kecepatan horizontal: akselerasi singkat di awal, lalu konstan di
    // maxSpeed, perlambatan singkat saat tombol dilepas.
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

    this.kickCooldown = Math.max(0, this.kickCooldown - dt);

    this.driveTorso(dt, grounded);
    this.applyTorsoPid();
    this.applyLegServos(dt, input.direction, grounded);
    this.applyHeadPid();
    this.updateAutoArm();
  }

  /**
   * Terapkan tendang otomatis ketika bola menyentuh bagian tubuh.
   * `normal` adalah normal kontak dari badan pemain menuju bola.
   */
  kickBall(
    part: RagdollPartName,
    normal: Vec2,
    playerSpeedOverride?: number,
  ): void {
    if (this.kickCooldown > 0) return;

    const HIT = CONFIG.hit;
    const torso = this.ragdoll.torso;
    const torsoPosition = torso.getPosition();
    // Pakai kecepatan pemain saat kontak (sebelum solver) jika tersedia:
    // impuls benturan bola bisa memperlambat torso sebelum kick dieksekusi.
    const playerSpeed = playerSpeedOverride ?? this.captureKickSpeed();

    // Kecepatan tendang hanya bergantung pada kecepatan horizontal pemain,
    // dikalikan power bagian tubuh, lalu dibatasi max speed bola.
    const power = HIT.bodyPower[part] ?? HIT.bodyPower.torso;
    const speed = Math.min(
      CONFIG.ball.maxSpeed,
      (HIT.baseSpeed + HIT.speedGain * playerSpeed) * power,
    );

    // Elevasi = interpolasi sudut lambat -> cepat berdasarkan kecepatan lari.
    const runRatio = clamp(
      playerSpeed / (CONFIG.move.maxSpeed * HIT.speedScalingMax),
      0,
      1,
    );
    const slowAngle =
      HIT.angleSlowMin + Math.random() * (HIT.angleSlowMax - HIT.angleSlowMin);
    const fastAngle =
      HIT.angleFastMin + Math.random() * (HIT.angleFastMax - HIT.angleFastMin);
    const airBonus = this.ragdoll.isGrounded() ? 0 : HIT.airBonusDeg;
    const jitter = (Math.random() * 2 - 1) * HIT.jitterDeg;
    const elevation =
      clamp(
        slowAngle + (fastAngle - slowAngle) * runRatio + airBonus + jitter,
        HIT.minElevationDeg,
        HIT.maxElevationDeg,
      ) * DEG;

    // Arah horizontal: normal kontak dibias ke arah ring lawan.
    const hoopSign =
      Math.sign(this.opponentHoopX - torsoPosition.x) || this.facing;
    const contactSign =
      Math.abs(normal.x) > 1e-4 ? Math.sign(normal.x) : hoopSign;
    const biasedSign =
      contactSign * (1 - HIT.hoopBias) + hoopSign * HIT.hoopBias;
    const sign = biasedSign >= 0 ? 1 : -1;

    const vx = Math.cos(elevation) * speed * sign;
    const vy = Math.sin(elevation) * speed;

    this.ball.body.setLinearVelocity(Vec2(vx, vy));
    this.ball.body.setAngularVelocity(this.facing * HIT.spin);
    // Lepaskan bola dari titik kontak SEARAH lintasan tendangan. begin-contact
    // dipanggil sebelum solver; memisahkan searah tendangan (bukan normal
    // kontak) mencegah bola terdorong ke papan/dinding lalu impuls solver
    // membatalkan tendangan (penyebab kick lemah di dekat papan sendiri).
    const ballPosition = this.ball.body.getPosition();
    this.ball.body.setTransform(
      Vec2(
        ballPosition.x + (vx / speed) * HIT.kickSeparation,
        ballPosition.y + (vy / speed) * HIT.kickSeparation,
      ),
      this.ball.body.getAngle(),
    );
    this.ball.body.setAwake(true);
    this.ball.startKickImmunity(HIT.kickImmunityTime);
    this.ball.recordThrow(this.team);
    this.kickCooldown = HIT.cooldownPerPlayer;
  }

  private updateAutoArm(): void {
    const A = CONFIG.ragdoll.arm;
    const J = CONFIG.ragdoll.joints;
    const torso = this.ragdoll.torso;
    const torsoPosition = torso.getPosition();
    const ballPosition = this.ball.getPosition();
    const distance = Math.hypot(
      ballPosition.x - torsoPosition.x,
      ballPosition.y - torsoPosition.y,
    );

    if (distance > A.autoSwingRadius) {
      this.setArmMotorsEnabled(false);
      return;
    }

    const torsoAngle = normalizeAngle(torso.getAngle());
    const joints = this.ragdoll.joints;
    const shoulders = [joints.shoulderL, joints.shoulderR];

    for (const joint of shoulders) {
      const anchor = joint.getAnchorA();
      const desiredWorld = Math.atan2(
        ballPosition.x - anchor.x,
        -(ballPosition.y - anchor.y),
      );
      const targetAngle = clamp(
        normalizeAngle(desiredWorld - torsoAngle),
        J.shoulderDeg.lower * DEG,
        J.shoulderDeg.upper * DEG,
      );
      const error = targetAngle - joint.getJointAngle();
      joint.enableMotor(true);
      joint.setMaxMotorTorque(A.shoulderMaxTorque);
      joint.setMotorSpeed(
        clamp(
          error * A.aimServoKp,
          -A.shoulderMotorSpeed,
          A.shoulderMotorSpeed,
        ),
      );
    }

    const elbowTarget = A.elbowBendDeg * DEG;
    const elbows = [joints.elbowL, joints.elbowR];
    for (const joint of elbows) {
      const error = elbowTarget - joint.getJointAngle();
      joint.enableMotor(true);
      joint.setMaxMotorTorque(A.elbowMaxTorque);
      joint.setMotorSpeed(
        clamp(
          error * A.aimServoKp,
          -A.elbowMotorSpeed,
          A.elbowMotorSpeed,
        ),
      );
    }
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

  private setArmMotorsEnabled(enabled: boolean): void {
    const joints = this.ragdoll.joints;
    for (const joint of [
      joints.shoulderL,
      joints.shoulderR,
      joints.elbowL,
      joints.elbowR,
    ]) {
      joint.enableMotor(enabled);
    }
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
