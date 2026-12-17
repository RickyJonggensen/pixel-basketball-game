import { Body, Circle, Fixture, Vec2, World } from 'planck';
import { CONFIG, TeamId } from '../config';

export interface ThrowRecord {
  x: number;
  y: number;
  team: TeamId;
}

/**
 * Bola basket (BLUEPRINT 7.3): circle dynamic, bullet anti-tunneling,
 * restitution/friksi dari config. Tendangan otomatis diterapkan controller
 * saat bola menyentuh bagian tubuh pemain.
 */
export class Ball {
  readonly body: Body;
  private readonly fixture: Fixture;
  private kickImmunityTimer = 0;
  /** Origin tendangan terakhir, dipakai untuk menentukan 2/3 poin. */
  lastThrow: ThrowRecord | null = null;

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

    const fixture: Fixture = this.body.createFixture(Circle(radius), {
      density: B.density,
      friction: B.friction,
      restitution: B.restitution,
      filterCategoryBits: CONFIG.collision.categoryBall,
      filterMaskBits: CONFIG.collision.allCategories,
      filterGroupIndex: 0,
    });
    fixture.setUserData({ kind: 'ball' });
    this.body.setUserData({ kind: 'ball' });
    this.fixture = fixture;
  }

  get radius(): number {
    return CONFIG.ball.radiusPx / CONFIG.physics.pxPerMeter;
  }

  getPosition(): Vec2 {
    return this.body.getPosition();
  }

  /** Bola kebal tabrakan karakter sesaat agar tendangan tidak memantul ke tubuh penendang. */
  startKickImmunity(duration: number): void {
    this.kickImmunityTimer = duration;
    this.setCharacterCollision(false);
  }

  private setCharacterCollision(enabled: boolean): void {
    this.fixture.setFilterMaskBits(
      enabled
        ? CONFIG.collision.allCategories
        : CONFIG.collision.allCategories & ~CONFIG.collision.categoryCharacter,
    );
  }

  /** Dipanggil tiap fixed step: batasi kecepatan bola agar tidak tembus dinding. */
  update(dt: number): void {
    if (this.kickImmunityTimer > 0) {
      this.kickImmunityTimer = Math.max(0, this.kickImmunityTimer - dt);
      if (this.kickImmunityTimer === 0) this.setCharacterCollision(true);
    }
    const v = this.body.getLinearVelocity();
    const speed = v.length();
    const maxSpeed = CONFIG.ball.maxSpeed;
    if (speed > maxSpeed) {
      this.body.setLinearVelocity(
        Vec2((v.x / speed) * maxSpeed, (v.y / speed) * maxSpeed),
      );
    }
  }

  recordThrow(team: TeamId): void {
    const position = this.body.getPosition();
    this.lastThrow = { x: position.x, y: position.y, team };
  }

  reset(): void {
    this.kickImmunityTimer = 0;
    this.setCharacterCollision(true);
    this.lastThrow = null;
    this.body.setTransform(Vec2(CONFIG.ball.spawnX, CONFIG.ball.spawnY), 0);
    this.body.setLinearVelocity(Vec2(0, 0));
    this.body.setAngularVelocity(0);
    this.body.setAwake(true);
  }
}
