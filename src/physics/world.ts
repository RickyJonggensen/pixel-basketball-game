import { Box, Vec2, World } from 'planck';
import { CONFIG } from '../config';

/**
 * Dunia fisika + batas lapangan statis.
 * Ragdoll dibuat terpisah oleh `Ragdoll` di file `ragdoll.ts`.
 */
export class PhysicsWorld {
  readonly world: World;

  constructor() {
    this.world = new World({ gravity: Vec2(0, -CONFIG.physics.gravity) });
    this.createStaticBounds();
  }

  step(): void {
    this.world.step(
      CONFIG.physics.fixedDt,
      CONFIG.physics.velocityIterations,
      CONFIG.physics.positionIterations,
    );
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
}
