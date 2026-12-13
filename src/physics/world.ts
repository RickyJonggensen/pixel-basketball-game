import { Body, Box, Contact, Vec2, World } from 'planck';
import { CONFIG } from '../config';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Dunia fisika Fase 1: lantai, dinding, plafon, dan satu kotak dinamis.
 * Semua nilai tuning diambil dari CONFIG.
 */
export class PhysicsWorld {
  readonly world: World;
  readonly box: Body;

  constructor() {
    this.world = new World({ gravity: Vec2(0, -CONFIG.physics.gravity) });
    this.createStaticBounds();
    this.box = this.createMovableBox();
  }

  step(): void {
    this.world.step(
      CONFIG.physics.fixedDt,
      CONFIG.physics.velocityIterations,
      CONFIG.physics.positionIterations,
    );
  }

  isGrounded(): boolean {
    for (let contact: Contact | null = this.world.getContactList(); contact; contact = contact.getNext()) {
      if (!contact.isTouching()) continue;
      const a = contact.getFixtureA().getBody();
      const b = contact.getFixtureB().getBody();
      if (a === this.box || b === this.box) return true;
    }
    return false;
  }

  /** `direction`: -1 kiri, 0 diam, 1 kanan. */
  moveBox(direction: number, dt: number): void {
    const velocity = this.box.getLinearVelocity();
    const targetX = direction * CONFIG.box.moveSpeed;
    const maxDelta = CONFIG.box.moveAccel * dt;
    const nextX = velocity.x + clamp(targetX - velocity.x, -maxDelta, maxDelta);
    this.box.setLinearVelocity(Vec2(nextX, velocity.y));
  }

  jumpBox(): void {
    if (!this.isGrounded()) return;
    const velocity = this.box.getLinearVelocity();
    this.box.setLinearVelocity(Vec2(velocity.x, CONFIG.box.jumpSpeed));
    this.box.setAwake(true);
  }

  resetBox(): void {
    this.box.setTransform(Vec2(CONFIG.box.spawnX, CONFIG.box.spawnY), 0);
    this.box.setLinearVelocity(Vec2(0, 0));
    this.box.setAngularVelocity(0);
    this.box.setAwake(true);
  }

  private createStaticBounds(): void {
    const { width, height, wallThickness: t } = CONFIG.world;

    const addStaticBox = (x: number, y: number, halfWidth: number, halfHeight: number): void => {
      const body = this.world.createBody(Vec2(x, y));
      body.createFixture(Box(halfWidth, halfHeight), {
        friction: CONFIG.world.wallFriction,
        restitution: CONFIG.world.wallRestitution,
      });
    };

    const halfWidth = width / 2 + t;
    const halfHeight = height / 2 + t;

    addStaticBox(width / 2, -t / 2, halfWidth, t / 2); // lantai
    addStaticBox(width / 2, height + t / 2, halfWidth, t / 2); // plafon
    addStaticBox(-t / 2, height / 2, t / 2, halfHeight); // dinding kiri
    addStaticBox(width + t / 2, height / 2, t / 2, halfHeight); // dinding kanan
  }

  private createMovableBox(): Body {
    const body = this.world.createBody({
      type: 'dynamic',
      position: Vec2(CONFIG.box.spawnX, CONFIG.box.spawnY),
      linearDamping: CONFIG.box.linearDamping,
      angularDamping: CONFIG.box.angularDamping,
    });

    body.createFixture(Box(CONFIG.box.halfWidth, CONFIG.box.halfHeight), {
      density: CONFIG.box.density,
      friction: CONFIG.box.friction,
      restitution: CONFIG.box.restitution,
    });

    return body;
  }
}
