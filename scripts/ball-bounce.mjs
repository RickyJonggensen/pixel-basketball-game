import { createServer } from 'vite';

/**
 * Headless verification for bouncy ball, roof, and ball settling:
 * - Drops the ball from various heights, measures rebound height and rest time.
 * - Confirms the ball settles and does not tunnel through the roof or floor.
 *
 * Usage: node scripts/ball-bounce.mjs
 */

globalThis.window = { __aiDebug: false };

const server = await createServer({
  root: process.cwd(),
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true },
});

try {
  const [
    { CONFIG },
    { Ball },
    { Hoop },
    { PhysicsWorld },
  ] = await Promise.all([
    server.ssrLoadModule('/src/config.ts'),
    server.ssrLoadModule('/src/physics/ball.ts'),
    server.ssrLoadModule('/src/physics/hoop.ts'),
    server.ssrLoadModule('/src/physics/world.ts'),
  ]);

  const dt = CONFIG.physics.fixedDt;
  const dropHeights = [3, 6, 10]; // meter

  console.log('BALL BOUNCE & SETTLING HEADLESS TEST');
  console.log(`config: restitution=${CONFIG.ball.restitution}, floorRestitution=${CONFIG.world.wallRestitution}, maxSpeed=${CONFIG.ball.maxSpeed}\n`);

  let allPassed = true;

  for (const dropY of dropHeights) {
    const physics = new PhysicsWorld();
    const ball = new Ball(physics.world);
    const leftHoop = new Hoop(physics.world, 'left');
    const rightHoop = new Hoop(physics.world, 'right');

    ball.body.setTransform({ x: 16, y: dropY }, 0);
    ball.body.setLinearVelocity({ x: 0, y: 0 });
    ball.body.setAwake(true);

    let maxY = dropY;
    let settledTime = null;
    let maxSpeedObserved = 0;

    for (let step = 0; step < 600; step += 1) {
      const time = (step + 1) * dt;
      ball.update(dt);
      physics.step();
      leftHoop.update(dt);
      rightHoop.update(dt);

      const pos = ball.getPosition();
      const vel = ball.body.getLinearVelocity();
      const speed = vel.length();
      maxSpeedObserved = Math.max(maxSpeedObserved, speed);

      if (pos.y > maxY) maxY = pos.y;

      if (settledTime === null && speed < 0.1 && pos.y < 2.0) {
        settledTime = time;
      }

      if (pos.y < -0.5 || pos.y > CONFIG.world.roofHeight + 1.0) {
        allPassed = false;
        console.error(`FAIL: Ball escaped bounds at dropY=${dropY}m, y=${pos.y.toFixed(2)}`);
        break;
      }
    }

    const reboundRatio = maxY / dropY;
    console.log(
      `dropY=${dropY.toFixed(1)}m | peakY=${maxY.toFixed(2)}m (ratio ${(reboundRatio * 100).toFixed(0)}%) | ` +
        `settled=${settledTime !== null ? `${settledTime.toFixed(2)}s` : 'NOT_SETTLED'} | maxSpeed=${maxSpeedObserved.toFixed(1)} m/s`,
    );

    if (settledTime === null) {
      allPassed = false;
    }
  }

  if (!allPassed) {
    process.exitCode = 1;
    console.error('\nFAIL: Some drop tests did not settle properly or escaped bounds.');
  } else {
    console.log('\nSUCCESS: All ball bounce and settling tests passed cleanly.');
  }
} finally {
  await server.close();
}
