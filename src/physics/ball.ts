import { Body, Circle, Fixture, Vec2, World } from 'planck';
import { CONFIG, TeamId } from '../config';

export interface ThrowRecord {
  x: number;
  y: number;
  team: TeamId;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Bola basket (BLUEPRINT 7.3): circle dynamic, bullet anti-tunneling,
 * restitution/friksi dari config. Bisa "dipegang" sementara oleh controller
 * saat aksi lengan ditahan, lalu dilempar saat tombol dilepas.
 */
export class Ball {
  readonly body: Body;
  /** Origin lemparan terakhir, dipakai untuk menentukan 2/3 poin. */
  lastThrow: ThrowRecord | null = null;

  private readonly fixture: Fixture;
  private holder: object | null = null;
  private clearTimer = 0;

  constructor(world: World) {
    const B = CONFIG.ball;
    const radius = B.radiusPx / CONFIG.physics.pxPerMeter;

    this.body = world.createBody({
      type: 'dynamic',
      position: Vec2(B.spawnX, B.spawnY),
      bullet: true,
      linearDamping: B.linearDamping,
      angularDamping: B.angularDamping,
    });

    this.fixture = this.body.createFixture(Circle(radius), {
      density: B.density,
      friction: B.friction,
      restitution: B.restitution,
      filterCategoryBits: CONFIG.collision.categoryBall,
      filterMaskBits: CONFIG.collision.allCategories,
      filterGroupIndex: 0,
    });
    this.fixture.setUserData({ kind: 'ball' });
    this.body.setUserData({ kind: 'ball' });
  }

  get radius(): number {
    return CONFIG.ball.radiusPx / CONFIG.physics.pxPerMeter;
  }

  getPosition(): Vec2 {
    return this.body.getPosition();
  }

  isHeld(): boolean {
    return this.holder !== null;
  }

  isHeldBy(owner: object): boolean {
    return this.holder === owner;
  }

  isFree(): boolean {
    return this.holder === null;
  }

  tryGrab(owner: object): boolean {
    if (this.holder !== null && this.holder !== owner) return false;
    this.holder = owner;
    // Lemparan lama tidak relevan lagi setelah bola dipegang ulang
    // (mis. dunk setelah rebound tetap 2 poin).
    this.lastThrow = null;
    this.setCharacterCollision(false);
    this.clearTimer = 0;
    this.body.setGravityScale(0);
    this.body.setAwake(true);
    return true;
  }

  release(owner: object): boolean {
    if (this.holder !== owner) return false;
    this.holder = null;
    // Beri jeda singkat sebelum collision dengan karakter aktif kembali,
    // supaya bola tidak langsung menabrak lengan pelempar.
    this.clearTimer = CONFIG.ragdoll.arm.throwClearTime;
    this.body.setGravityScale(1);
    this.body.setAwake(true);
    return true;
  }

  /** Dipanggil tiap fixed step: pulihkan collision setelah jeda lempar, serta batasi max speed. */
  update(dt: number): void {
    const v = this.body.getLinearVelocity();
    const speed = v.length();
    const maxSpeed = CONFIG.ball.maxSpeed;
    if (speed > maxSpeed) {
      this.body.setLinearVelocity(Vec2((v.x / speed) * maxSpeed, (v.y / speed) * maxSpeed));
    }

    if (this.clearTimer <= 0) return;
    this.clearTimer -= dt;
    if (this.clearTimer <= 0 && this.holder === null) {
      this.setCharacterCollision(true);
    }
  }

  /** Servo ringan agar bola mengikuti titik pegang di depan torso. */
  holdAt(x: number, y: number): void {
    if (this.holder === null) return;

    const A = CONFIG.ragdoll.arm;
    const position = this.body.getPosition();
    const vx = clamp((x - position.x) * A.holdStiffness, -A.holdMaxSpeed, A.holdMaxSpeed);
    const vy = clamp((y - position.y) * A.holdStiffness, -A.holdMaxSpeed, A.holdMaxSpeed);

    this.body.setLinearVelocity(Vec2(vx, vy));
    this.body.setAngularVelocity(this.body.getAngularVelocity() * A.holdAngularDamping);
    this.body.setAwake(true);
  }

  recordThrow(team: TeamId): void {
    const position = this.body.getPosition();
    this.lastThrow = { x: position.x, y: position.y, team };
  }

  reset(): void {
    this.holder = null;
    this.lastThrow = null;
    this.clearTimer = 0;
    this.setCharacterCollision(true);
    this.body.setGravityScale(1);
    this.body.setTransform(Vec2(CONFIG.ball.spawnX, CONFIG.ball.spawnY), 0);
    this.body.setLinearVelocity(Vec2(0, 0));
    this.body.setAngularVelocity(0);
    this.body.setAwake(true);
  }

  /** Saat dipegang, bola tidak bertabrakan dengan karakter (cegah jitter). */
  private setCharacterCollision(enabled: boolean): void {
    const mask = enabled
      ? CONFIG.collision.allCategories
      : CONFIG.collision.allCategories & ~CONFIG.collision.categoryCharacter;
    this.fixture.setFilterMaskBits(mask);
  }
}
