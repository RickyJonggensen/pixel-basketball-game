import { createServer } from 'vite';

/**
 * Headless verification for wall collision & anti-tunneling:
 * - 200 random angle/velocity cases shooting directly into left and right walls at maximum speed.
 * - Full-power angled shots towards corners and walls.
 * - Report how many balls escape bounds (target 0).
 */

globalThis.window = { __aiDebug: false };

function seededRandom(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const server = await createServer({
  root: process.cwd(),
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true },
});

try {
  const [{ CONFIG }, { Ball }, { PhysicsWorld }] = await Promise.all([
    server.ssrLoadModule('/src/config.ts'),
    server.ssrLoadModule('/src/physics/ball.ts'),
    server.ssrLoadModule('/src/physics/world.ts'),
  ]);

  const dt = CONFIG.physics.fixedDt;
  const attempts = 200;
  let escapes = 0;
  const rand = seededRandom(12345);

  console.log(`WALL COLLISION HEADLESS TEST — ${attempts} random max-speed wall shots`);

  for (let i = 0; i < attempts; i++) {
    const physics = new PhysicsWorld();
    const ball = new Ball(physics.world);

    // Spawn ball near center or near walls
    const startX = 2 + rand() * (CONFIG.world.width - 4);
    const startY = 2 + rand() * (CONFIG.world.height - 4);
    ball.body.setTransform({ x: startX, y: startY }, 0);

    // Maximum speed vector in random direction (including direct wall impacts)
    const angle = rand() * Math.PI * 2;
    const speed = CONFIG.ball.maxSpeed;
    ball.body.setLinearVelocity({
      x: Math.cos(angle) * speed,
      y: Math.sin(angle) * speed,
    });
    ball.body.setAwake(true);

    let escaped = false;
    // Simulate for 2 seconds (120 steps)
    for (let step = 0; step < 120; step++) {
      ball.update(dt);
      physics.step();

      const pos = ball.getPosition();
      if (
        pos.x < -2 ||
        pos.x > CONFIG.world.width + 2 ||
        pos.y < -2 ||
        pos.y > CONFIG.world.height + 3
      ) {
        escaped = true;
        break;
      }
    }

    if (escaped) {
      escapes += 1;
    }
  }

  console.log(`Test completed. Escapes out of bounds: ${escapes}/${attempts}`);
  if (escapes > 0) {
    process.exitCode = 1;
    console.error('FAIL: Ball escaped bounds during wall collision stress test.');
  } else {
    console.log('SUCCESS: Zero ball escapes across all max-speed test cases.');
  }
} finally {
  await server.close();
}
