import { Body, Box, Contact, RevoluteJoint, Vec2, World } from 'planck';
import { CONFIG } from '../config';

const DEG = Math.PI / 180;

export type RagdollPartName =
  | 'head'
  | 'torso'
  | 'upperArmL'
  | 'upperArmR'
  | 'lowerArmL'
  | 'lowerArmR'
  | 'upperLegL'
  | 'upperLegR'
  | 'lowerLegL'
  | 'lowerLegR';

export interface RagdollPart {
  name: RagdollPartName;
  body: Body;
  color: string;
}

export interface RagdollJoints {
  neck: RevoluteJoint;
  shoulderL: RevoluteJoint;
  shoulderR: RevoluteJoint;
  elbowL: RevoluteJoint;
  elbowR: RevoluteJoint;
  hipL: RevoluteJoint;
  hipR: RevoluteJoint;
  kneeL: RevoluteJoint;
  kneeR: RevoluteJoint;
}

interface AngleLimits {
  lower: number;
  upper: number;
}

export interface RagdollPalette {
  head: string;
  torso: string;
  upperArm: string;
  lowerArm: string;
  upperLeg: string;
  lowerLeg: string;
  stroke: string;
}

export interface RagdollOptions {
  spawnX: number;
  /** groupIndex negatif per tim: self-collision off, beda tim tetap tabrakan. */
  groupIndex: number;
  palette: RagdollPalette;
  teamId?: string;
}

/**
 * Ragdoll 11 bagian (BLUEPRINT 6.1) dengan revolute joint + limit.
 * Bagian tubuh dalam satu tim diberi groupIndex negatif agar tidak saling
 * bertabrakan (self-collision off); tim lain memakai group negatif berbeda.
 */
export class Ragdoll {
  readonly parts: readonly RagdollPart[];
  readonly torso: Body;
  readonly head: Body;
  readonly joints: RagdollJoints;
  /** Body yang ikut digerakkan horizontal saat berjalan (torso + kaki). */
  readonly locomotionBodies: readonly Body[];

  private readonly footBodies: readonly Body[];
  private readonly initialState: readonly { x: number; y: number; angle: number }[];
  private readonly groupIndex: number;
  private readonly teamId: string;

  constructor(
    private readonly world: World,
    options: RagdollOptions,
  ) {
    const P = CONFIG.ragdoll;
    const palette = options.palette;
    this.groupIndex = options.groupIndex;
    this.teamId = options.teamId ?? 'unknown';
    const ppm = CONFIG.physics.pxPerMeter;
    const sizes = P.partSizesPx;

    const halfW = (size: { halfWidth: number }): number => size.halfWidth / ppm;
    const halfH = (size: { halfHeight: number }): number => size.halfHeight / ppm;

    const headH = halfH(sizes.head);
    const torsoH = halfH(sizes.torso);
    const upperArmH = halfH(sizes.upperArm);
    const lowerArmH = halfH(sizes.lowerArm);
    const upperLegH = halfH(sizes.upperLeg);
    const lowerLegH = halfH(sizes.lowerLeg);

    const feetY = P.spawnYOffset;
    const lowerLegY = feetY + lowerLegH;
    const upperLegY = feetY + 2 * lowerLegH + upperLegH;
    const hipY = feetY + 2 * (lowerLegH + upperLegH);
    const torsoY = hipY + torsoH;
    const neckY = hipY + 2 * torsoH;
    const headY = neckY + headH;
    const shoulderY = neckY - P.layout.shoulderDropY;
    const upperArmY = shoulderY - upperArmH;
    const elbowY = shoulderY - 2 * upperArmH;
    const lowerArmY = elbowY - lowerArmH;

    const x = options.spawnX;
    const legX = P.layout.legOffsetX;
    const armX = P.layout.armOffsetX;

    const make = (
      name: RagdollPartName,
      size: { halfWidth: number; halfHeight: number },
      bodyX: number,
      bodyY: number,
      color: string,
    ): RagdollPart =>
      this.createPart(name, halfW(size), halfH(size), bodyX, bodyY, color);

    const head = make('head', sizes.head, x, headY, palette.head);
    const torso = make('torso', sizes.torso, x, torsoY, palette.torso);
    const upperArmL = make('upperArmL', sizes.upperArm, x - armX, upperArmY, palette.upperArm);
    const upperArmR = make('upperArmR', sizes.upperArm, x + armX, upperArmY, palette.upperArm);
    const lowerArmL = make('lowerArmL', sizes.lowerArm, x - armX, lowerArmY, palette.lowerArm);
    const lowerArmR = make('lowerArmR', sizes.lowerArm, x + armX, lowerArmY, palette.lowerArm);
    const upperLegL = make('upperLegL', sizes.upperLeg, x - legX, upperLegY, palette.upperLeg);
    const upperLegR = make('upperLegR', sizes.upperLeg, x + legX, upperLegY, palette.upperLeg);
    const lowerLegL = make('lowerLegL', sizes.lowerLeg, x - legX, lowerLegY, palette.lowerLeg);
    const lowerLegR = make('lowerLegR', sizes.lowerLeg, x + legX, lowerLegY, palette.lowerLeg);

    this.parts = [
      head,
      torso,
      upperArmL,
      upperArmR,
      lowerArmL,
      lowerArmR,
      upperLegL,
      upperLegR,
      lowerLegL,
      lowerLegR,
    ];
    this.torso = torso.body;
    this.head = head.body;
    this.footBodies = [lowerLegL.body, lowerLegR.body];
    this.locomotionBodies = [
      torso.body,
      upperLegL.body,
      upperLegR.body,
      lowerLegL.body,
      lowerLegR.body,
    ];

    const legTorque = P.joints.hipMaxTorque;
    const kneeTorque = P.joints.kneeMaxTorque;

    this.joints = {
      neck: this.addJoint(torso.body, head.body, x, neckY, P.joints.neckDeg, 0, false),
      shoulderL: this.addJoint(
        torso.body,
        upperArmL.body,
        x - armX,
        shoulderY,
        P.joints.shoulderDeg,
        0,
        false,
      ),
      shoulderR: this.addJoint(
        torso.body,
        upperArmR.body,
        x + armX,
        shoulderY,
        P.joints.shoulderDeg,
        0,
        false,
      ),
      elbowL: this.addJoint(
        upperArmL.body,
        lowerArmL.body,
        x - armX,
        elbowY,
        P.joints.elbowDeg,
        0,
        false,
      ),
      elbowR: this.addJoint(
        upperArmR.body,
        lowerArmR.body,
        x + armX,
        elbowY,
        P.joints.elbowDeg,
        0,
        false,
      ),
      hipL: this.addJoint(
        torso.body,
        upperLegL.body,
        x - legX,
        hipY,
        P.joints.hipDeg,
        legTorque,
        true,
      ),
      hipR: this.addJoint(
        torso.body,
        upperLegR.body,
        x + legX,
        hipY,
        P.joints.hipDeg,
        legTorque,
        true,
      ),
      kneeL: this.addJoint(
        upperLegL.body,
        lowerLegL.body,
        x - legX,
        feetY + 2 * lowerLegH,
        P.joints.kneeDeg,
        kneeTorque,
        true,
      ),
      kneeR: this.addJoint(
        upperLegR.body,
        lowerLegR.body,
        x + legX,
        feetY + 2 * lowerLegH,
        P.joints.kneeDeg,
        kneeTorque,
        true,
      ),
    };

    this.initialState = this.parts.map((part) => {
      const position = part.body.getPosition();
      return { x: position.x, y: position.y, angle: part.body.getAngle() };
    });
  }

  isFallen(): boolean {
    const angle = Math.abs(this.torso.getAngle());
    return angle > CONFIG.ragdoll.torso.fallenAngleRad;
  }

  isGrounded(): boolean {
    for (let contact: Contact | null = this.world.getContactList(); contact; contact = contact.getNext()) {
      if (!contact.isTouching()) continue;

      const bodyA = contact.getFixtureA().getBody();
      const bodyB = contact.getFixtureB().getBody();
      const footA = this.footBodies.includes(bodyA);
      const footB = this.footBodies.includes(bodyB);

      if ((footA && bodyB.getType() === 'static') || (footB && bodyA.getType() === 'static')) {
        return true;
      }
    }
    return false;
  }

  jump(): void {
    const speed = CONFIG.ragdoll.jump.speed;
    for (const part of this.parts) {
      const velocity = part.body.getLinearVelocity();
      part.body.setLinearVelocity(Vec2(velocity.x, speed));
      part.body.setAwake(true);
    }
  }

  reset(): void {
    this.parts.forEach((part, index) => {
      const initial = this.initialState[index];
      part.body.setTransform(Vec2(initial.x, initial.y), initial.angle);
      part.body.setLinearVelocity(Vec2(0, 0));
      part.body.setAngularVelocity(0);
      part.body.setAwake(true);
    });
  }

  private createPart(
    name: RagdollPartName,
    halfWidth: number,
    halfHeight: number,
    x: number,
    y: number,
    color: string,
  ): RagdollPart {
    const P = CONFIG.ragdoll;
    const body = this.world.createBody({
      type: 'dynamic',
      position: Vec2(x, y),
      linearDamping: P.linearDamping,
      angularDamping: P.angularDamping,
    });

    body.createFixture(Box(halfWidth, halfHeight), {
      density: P.density,
      friction: P.friction,
      restitution: P.restitution,
      // groupIndex negatif per tim = bagian tubuh sendiri tidak saling
      // bertabrakan; tim lain memakai group berbeda sehingga tetap tabrakan.
      filterCategoryBits: CONFIG.collision.categoryCharacter,
      filterMaskBits: CONFIG.collision.allCategories,
      filterGroupIndex: this.groupIndex,
    });

    // Tag body untuk mekanik tendang otomatis (teamId & partName).
    body.setUserData({
      kind: 'character',
      part: name,
      team: this.teamId,
    });

    return { name, body, color };
  }

  private addJoint(
    bodyA: Body,
    bodyB: Body,
    anchorX: number,
    anchorY: number,
    limits: AngleLimits,
    maxMotorTorque: number,
    motorEnabled: boolean,
  ): RevoluteJoint {
    const joint = new RevoluteJoint(
      {
        enableLimit: true,
        lowerAngle: limits.lower * DEG,
        upperAngle: limits.upper * DEG,
        enableMotor: motorEnabled,
        maxMotorTorque,
        motorSpeed: 0,
      },
      bodyA,
      bodyB,
      Vec2(anchorX, anchorY),
    );

    const created = this.world.createJoint(joint);
    if (!created) throw new Error('Failed to create ragdoll joint');
    return created;
  }
}
