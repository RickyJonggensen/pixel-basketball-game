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
    const subSteps = CONFIG.physics.subSteps ?? 1;
    const subDt = CONFIG.physics.fixedDt / subSteps;
    for (let i = 0; i < subSteps; i++) {
      this.world.step(
        subDt,
        CONFIG.physics.velocityIterations,
        CONFIG.physics.positionIterations,
      );
    }
  }

  private createStaticBounds(): void {
    const { width, height, wallThickness: t, wallHeight, wallFriction, wallRestitution } = CONFIG.world;

    const addStaticBox = (x: number, y: number, halfWidth: number, halfHeight: number): void => {
      const body = this.world.createBody(Vec2(x, y));
      body.createFixture(Box(halfWidth, halfHeight), {
        friction: wallFriction,
        restitution: wallRestitution,
      });
    };

    const halfWidth = width / 2 + t;
    const wallHalfHeight = wallHeight / 2;

    addStaticBox(width / 2, -t / 2, halfWidth, t / 2); // lantai
    addStaticBox(width / 2, height + wallHalfHeight, halfWidth, wallHalfHeight); // plafon atas (sangat tinggi)
    addStaticBox(-t / 2, height / 2, t / 2, wallHalfHeight); // dinding kiri (tebal & tinggi)
    addStaticBox(width + t / 2, height / 2, t / 2, wallHalfHeight); // dinding kanan (tebal & tinggi)
  }
}
