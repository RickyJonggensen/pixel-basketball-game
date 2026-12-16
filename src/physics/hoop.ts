import { Box, Circle, Contact, Vec2, World } from 'planck';
import { CONFIG, TeamId } from '../config';
import { Ball } from './ball';

export type HoopSide = 'left' | 'right';
type SensorLevel = 'upper' | 'lower';
type ScoreState = 'idle' | 'armed' | 'scored';

interface SensorUserData {
  kind: 'sensor';
  hoop: Hoop;
  level: SensorLevel;
}

interface BallUserData {
  kind: 'ball';
}

/**
 * Ring + papan + dua sensor skor (BLUEPRINT 7.3).
 * - Papan static, bertabrakan dengan semua.
 * - Rim dua titik static kecil, hanya bertabrakan dengan bola.
 * - Sensor atas & bawah: skor hanya jika bola menyentuh sensor atas lalu
 *   sensor bawah dalam jendela waktu singkat (anti skor dari bawah/dobel).
 */
export class Hoop {
  readonly side: HoopSide;
  /** Tim yang bertahan di ring ini. */
  readonly owner: TeamId;
  /** Tim yang mendapat poin jika bola masuk ring ini. */
  readonly scoringTeam: TeamId;

  readonly rimY: number;
  readonly rimCenter: Vec2;
  readonly nearPost: Vec2;
  readonly farPost: Vec2;

  readonly backboardCenter: Vec2;
  readonly backboardHalfWidth: number;
  readonly backboardHalfHeight: number;

  readonly sensorUpperCenter: Vec2;
  readonly sensorLowerCenter: Vec2;

  private upperTouching = false;
  private lowerTouching = false;
  private state: ScoreState = 'idle';
  private armedTimer = 0;
  private cooldownTimer = 0;
  private pendingScore = false;

  constructor(private readonly world: World, side: HoopSide) {
    const H = CONFIG.hoop;
    this.side = side;
    this.owner = side === 'left' ? 'a' : 'b';
    this.scoringTeam = this.owner === 'a' ? 'b' : 'a';

    const dir = side === 'left' ? 1 : -1;
    const backX =
      side === 'left' ? H.backboardInset : CONFIG.world.width - H.backboardInset;
    const innerFaceX = backX + (dir * H.backboardThickness) / 2;
    const nearPostX = innerFaceX + dir * H.rimPostRadius;
    const farPostX = nearPostX + dir * 2 * H.rimRadius;

    this.rimY = H.rimHeight;
    this.nearPost = Vec2(nearPostX, this.rimY);
    this.farPost = Vec2(farPostX, this.rimY);
    this.rimCenter = Vec2((nearPostX + farPostX) / 2, this.rimY);

    this.backboardHalfWidth = H.backboardThickness / 2;
    this.backboardHalfHeight = H.backboardHalfHeight;
    this.backboardCenter = Vec2(
      backX,
      this.rimY - H.backboardBelowRim + H.backboardHalfHeight,
    );

    this.sensorUpperCenter = Vec2(this.rimCenter.x, this.rimY + H.sensorOffsetY);
    this.sensorLowerCenter = Vec2(this.rimCenter.x, this.rimY - H.sensorOffsetY);

    this.createBackboard(backX);
    this.createRimPost(this.nearPost);
    this.createRimPost(this.farPost);
    this.createSensor(this.sensorUpperCenter, 'upper');
    this.createSensor(this.sensorLowerCenter, 'lower');

    world.on('begin-contact', this.onBeginContact);
    world.on('end-contact', this.onEndContact);
  }

  get isLeft(): boolean {
    return this.side === 'left';
  }

  /** Dipanggil setiap fixed step setelah world.step(). */
  update(dt: number): void {
    if (this.state === 'armed') {
      this.armedTimer -= dt;
      if (this.armedTimer <= 0) this.state = 'idle';
    } else if (this.state === 'scored') {
      this.cooldownTimer -= dt;
      if (
        this.cooldownTimer <= 0 &&
        !this.upperTouching &&
        !this.lowerTouching
      ) {
        this.state = 'idle';
      }
    }
  }

  /** true sekali saat bola sah melewati ring atas -> bawah. */
  consumeScore(): boolean {
    if (!this.pendingScore) return false;
    this.pendingScore = false;
    return true;
  }

  /**
   * Magnet ring: bola yang sedang turun di atas lubang ditarik halus ke
   * pusatnya. Kekuatan melemah linear di tepi radius dan mati jika bola naik,
   * sudah di bawah ring, atau sedang dipegang.
   */
  applyMagnet(ball: Ball, dt: number): void {
    const H = CONFIG.hoop;
    if (ball.isHeld()) return;

    const body = ball.body;
    const velocity = body.getLinearVelocity();
    if (velocity.y >= 0) return;

    const position = body.getPosition();
    if (position.y < this.rimCenter.y) return;

    const dx = this.rimCenter.x - position.x;
    const dy = this.rimCenter.y - position.y;
    const distance = Math.hypot(dx, dy);
    if (distance > H.magnetRadius || distance < 1e-3) return;

    const falloff = 1 - distance / H.magnetRadius;
    const accel = H.magnetStrength * falloff * dt;
    body.setLinearVelocity(
      Vec2(
        velocity.x + (dx / distance) * accel,
        velocity.y + (dy / distance) * accel,
      ),
    );
    body.setAwake(true);
  }

  reset(): void {
    this.upperTouching = false;
    this.lowerTouching = false;
    this.state = 'idle';
    this.armedTimer = 0;
    this.cooldownTimer = 0;
    this.pendingScore = false;
  }

  private readonly onBeginContact = (contact: Contact): void => {
    const hit = this.getSensor(contact);
    if (!hit) return;

    if (hit.sensor.level === 'upper') {
      if (this.upperTouching) return;
      this.upperTouching = true;
      if (this.state === 'idle') {
        this.state = 'armed';
        this.armedTimer = CONFIG.hoop.sensorWindow;
      }
    } else {
      if (this.lowerTouching) return;
      this.lowerTouching = true;
      // Hanya sah jika bola benar-benar turun melewati sensor bawah.
      if (this.state === 'armed' && hit.ballVy <= 0) {
        this.state = 'scored';
        this.cooldownTimer = CONFIG.hoop.scoreCooldown;
        this.pendingScore = true;
      }
    }
  };

  private readonly onEndContact = (contact: Contact): void => {
    const hit = this.getSensor(contact);
    if (!hit) return;

    if (hit.sensor.level === 'upper') this.upperTouching = false;
    else this.lowerTouching = false;

    if (
      this.state === 'scored' &&
      this.cooldownTimer <= 0 &&
      !this.upperTouching &&
      !this.lowerTouching
    ) {
      this.state = 'idle';
    }
  };

  /** Sensor hoop ini yang bersentuhan dengan bola, jika ada. */
  private getSensor(contact: Contact): { sensor: SensorUserData; ballVy: number } | null {
    const fixtureA = contact.getFixtureA();
    const fixtureB = contact.getFixtureB();
    const dataA = fixtureA.getUserData();
    const dataB = fixtureB.getUserData();

    const sensor = this.asSensor(dataA) ?? this.asSensor(dataB);
    if (!sensor) return null;

    const otherFixture = sensor === dataA ? fixtureB : fixtureA;
    const other = otherFixture.getUserData();
    const otherIsBall = (other as BallUserData | undefined)?.kind === 'ball';
    if (!otherIsBall) return null;

    return { sensor, ballVy: otherFixture.getBody().getLinearVelocity().y };
  }

  private asSensor(data: unknown): SensorUserData | null {
    const typed = data as SensorUserData | undefined;
    if (typed?.kind !== 'sensor' || typed.hoop !== this) return null;
    return typed;
  }

  private createBackboard(x: number): void {
    const H = CONFIG.hoop;
    const body = this.world.createBody({
      type: 'static',
      position: Vec2(x, this.backboardCenter.y),
    });
    body.setUserData({ kind: 'hoop' });
    body.createFixture(Box(this.backboardHalfWidth, this.backboardHalfHeight), {
      friction: H.backboardFriction,
      restitution: H.backboardRestitution,
      filterCategoryBits: CONFIG.collision.categoryHoop,
      filterMaskBits: CONFIG.collision.allCategories,
    });
  }

  private createRimPost(position: Vec2): void {
    const H = CONFIG.hoop;
    const body = this.world.createBody({ type: 'static', position });
    body.setUserData({ kind: 'hoop' });
    body.createFixture(Circle(H.rimPostRadius), {
      friction: H.rimFriction,
      restitution: H.rimRestitution,
      // Rim hanya bertabrakan dengan bola, bukan karakter.
      filterCategoryBits: CONFIG.collision.categoryRim,
      filterMaskBits: CONFIG.collision.categoryBall,
    });
  }

  private createSensor(position: Vec2, level: SensorLevel): void {
    const H = CONFIG.hoop;
    const body = this.world.createBody({ type: 'static', position });
    body.setUserData({ kind: 'sensor' });
    const halfWidth = H.rimRadius * H.sensorWidthScale;
    const fixture = body.createFixture(Box(halfWidth, H.sensorHalfHeight), {
      isSensor: true,
      // Sensor hanya perlu mendeteksi bola.
      filterCategoryBits: CONFIG.collision.categorySensor,
      filterMaskBits: CONFIG.collision.categoryBall,
    });
    fixture.setUserData({ kind: 'sensor', hoop: this, level } satisfies SensorUserData);
  }
}
