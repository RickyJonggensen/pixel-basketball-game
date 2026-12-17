import { createServer } from 'vite';

/**
 * Headless wall anti-tunneling verification:
 * - 200 random max-speed shots toward the LEFT wall and 200 toward the RIGHT wall.
 * - Ball is `bullet`, clamped to CONFIG.ball.maxSpeed, 3 substeps per fixed step.
 * - Target: 0 balls escape arena bounds.
 * Usage: node scripts/wall-stress.mjs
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
  const speed = CONFIG.ball.maxSpeed;
  const rand = seededRandom(20261216);
  const random = () => rand();

  const escapeBounds = (pos) =>
    pos.x < -2 || pos.x > CONFIG.world.width + 2 || pos.y < -2 || pos.y > CONFIG.world.height + 3;

  const runWall = (side, label) => {
    let escapes = 0;
    const hits = [];

    for (let i = 0; i < 200; i += 1) {
      const physics = new PhysicsWorld();
      const ball = new Ball(physics.world);

      // Start inside arena, away from immediate wall overlap.
      const startX =
        side === 'left'
          ? 4 + random() * 20
          : CONFIG.world.width - 4 - random() * 20;
      const startY = 2 + random() * (CONFIG.world.height - 4);

      // Aim directly at the target wall with a random vertical component.
      const angle = random() * Math.PI; // 0..180 degrees
      const toward = side === 'left' ? -1 : 1;
      const vx = toward * speed * Math.cos(angle);
      const vy = speed * Math.sin(angle) * (random() < 0.5 ? 1 : -1);

      ball.body.setTransform({ x: startX, y: startY }, 0);
      ball.body.setLinearVelocity({ x: vx, y: vy });
      ball.body.setAwake(true);

      let escaped = false;
      for (let step = 0; step < 120; step += 1) {
        ball.update(dt);
        physics.step();
        const pos = ball.getPosition();
        if (escapeBounds(pos)) {
          escaped = true;
          hits.push({ i, startX, startY, vx, vy, pos: { x: pos.x, y: pos.y } });
          break;
        }
      }

      escapes += escaped ? 1 : 0;
    }

    console.log(`${label}: shots=200 escapes=${escapes}`);
    if (escapes > 0) {
      for (const hit of hits.slice(0, 10)) {
        console.log(
          `  escape shot=${hit.i} start=(${hit.startX.toFixed(2)},${hit.startY.toFixed(2)}) vel=(${hit.vx.toFixed(2)},${hit.vy.toFixed(2)}) pos=(${hit.pos.x.toFixed(2)},${hit.pos.y.toFixed(2)})`,
        );
      }
    }
    return escapes;
  };

  const leftEscapes = runWall('left', 'LEFT WALL');
  const rightEscapes = runWall('right', 'RIGHT WALL');
  const total = leftEscapes + rightEscapes;

  console.log(`\nTOTAL: shots=400 escapes=${total}`);
  if (total > 0) {
    console.error('FAIL: wall stress detected ball escapes');
    process.exitCode = 1;
  } else {
    console.log('PASS: no ball escapes through walls');
  }
} finally {
  await server.close();
}
