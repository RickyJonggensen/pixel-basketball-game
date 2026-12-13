import { Vec2 } from 'planck';
import { CONFIG } from '../config';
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

/**
 * Kontrol ragdoll Fase 2 (BLUEPRINT 6.3b/6.4):
 * - gerak horizontal pada torso,
 * - motor servo di pinggul & lutut untuk berdiri/melangkah,
 * - PD controller agar torso tegak (lebih kuat saat terjatuh = recovery),
 * - kepala distabilkan ringan terhadap torso.
 * Aksi lengan/lempar belum ada (Fase 3).
 */
export class RagdollController {
  private phase = 0;
  private timeSinceGrounded = 999;
  private jumpBuffer = 0;

  constructor(private readonly ragdoll: Ragdoll) {}

  reset(): void {
    this.phase = 0;
    this.timeSinceGrounded = 999;
    this.jumpBuffer = 0;
  }

  update(dt: number, direction: number, jumpPressed: boolean): void {
    const grounded = this.ragdoll.isGrounded();
    const jump = CONFIG.ragdoll.jump;

    this.timeSinceGrounded = grounded ? 0 : this.timeSinceGrounded + dt;
    if (jumpPressed) this.jumpBuffer = jump.bufferTime;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    const canJump = grounded || this.timeSinceGrounded <= jump.coyoteTime;
    if (this.jumpBuffer > 0 && canJump) {
      this.ragdoll.jump();
      this.jumpBuffer = 0;
      this.timeSinceGrounded = 999;
    }

    this.driveTorso(dt, direction, grounded);
    this.applyTorsoPid();
    this.applyLegServos(dt, direction, grounded);
    this.applyHeadPid();
  }

  private driveTorso(dt: number, direction: number, grounded: boolean): void {
    const T = CONFIG.ragdoll.walk;
    const torso = this.ragdoll.torso;

    if (Math.abs(normalizeAngle(torso.getAngle())) > T.maxMoveAngleRad) return;

    const acceleration = (grounded ? T.groundAccel : T.airAccel) * dt;
    const target = direction * T.speed;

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
