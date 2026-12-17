import { createServer } from 'vite';

/**
 * Momentum-shot calibration harness.
 *
 * Reports:
 * 1. Run speed -> configured launch speed / angle / peak height.
 * 2. Midfield-to-opponent-hoop make rate over repeated automatic kicks.
 * 3. Target band: midfield make rate should be about 50-60%.
 *
 * Usage: node scripts/momentum-shot.mjs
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
  const [{ CONFIG }, { Ball }, { Hoop }, { Ragdoll }, { RagdollController }, { PhysicsWorld }] =
    await Promise.all([
      server.ssrLoadModule('/src/config.ts'),
      server.ssrLoadModule('/src/physics/ball.ts'),
      server.ssrLoadModule('/src/physics/hoop.ts'),
      server.ssrLoadModule('/src/physics/ragdoll.ts'),
      server.ssrLoadModule('/src/physics/ragdollController.ts'),
      server.ssrLoadModule('/src/physics/world.ts'),
    ]);

  const dt = CONFIG.physics.fixedDt;
  const hit = CONFIG.hit;
  const runSpeeds = [0, 1, 2, 3, 4.5];
  const speedScale = CONFIG.move.maxSpeed * hit.speedScalingMax;

  console.log('RUN SPEED CALIBRATION');
  console.log('speed(m/s) launch(m/s) angle(deg) peak(m)');
  for (const runSpeed of runSpeeds) {
    const launchSpeed = Math.min(
      CONFIG.ball.maxSpeed,
      (hit.baseSpeed + hit.speedGain * runSpeed) * hit.bodyPower.lowerLegL,
    );
    const ratio = Math.max(0, Math.min(1, runSpeed / speedScale));
    const slowMid = (hit.angleSlowMin + hit.angleSlowMax) / 2;
    const fastMid = (hit.angleFastMin + hit.angleFastMax) / 2;
    const angle = slowMid + (fastMid - slowMid) * ratio;
    const peak =
      (launchSpeed * Math.sin((angle * Math.PI) / 180)) ** 2 /
      (2 * CONFIG.physics.gravity);
    console.log(
      `${runSpeed.toFixed(2).padStart(8)} ${launchSpeed.toFixed(2).padStart(11)} ${angle.toFixed(2).padStart(9)} ${peak.toFixed(2).padStart(6)}`,
    );
  }

  function runTrial(seed, runSpeed) {
    Math.random = seededRandom(seed);
    const physics = new PhysicsWorld();
    const ball = new Ball(physics.world);
    const leftHoop = new Hoop(physics.world, 'left');
    const rightHoop = new Hoop(physics.world, 'right');
    // Letakkan ragdoll far from the launch point; the harness only needs its
    // torso speed and grounded state to exercise the real kickBall method.
    const ragdoll = new Ragdoll(physics.world, {
      spawnX: CONFIG.ball.spawnX - 6,
      groupIndex: CONFIG.teams.a.groupIndex,
      palette: CONFIG.teams.a.palette,
      teamId: 'a',
    });
    const controller = new RagdollController(
      ragdoll,
      ball,
      'a',
      CONFIG.teams.a.facing,
      rightHoop.rimCenter.x,
    );

    // A realistic ground-level kick from midfield toward the right hoop.
    const ballY = CONFIG.ball.radiusPx / CONFIG.physics.pxPerMeter + 0.03;
    ball.body.setTransform({ x: CONFIG.ball.spawnX, y: ballY }, 0);
    ball.body.setLinearVelocity({ x: 0, y: 0 });
    ragdoll.torso.setLinearVelocity({ x: runSpeed, y: 0 });
    controller.kickBall('lowerLegL', { x: 1, y: 0 });

    for (let step = 0; step < 360; step += 1) {
      leftHoop.applyMagnet(ball, dt);
      rightHoop.applyMagnet(ball, dt);
      ball.update(dt);
      physics.step();
      rightHoop.update(dt);
      leftHoop.update(dt);
      if (rightHoop.consumeScore()) return true;
      if (leftHoop.consumeScore()) return false;
      const position = ball.getPosition();
      if (position.x < -3 || position.x > CONFIG.world.width + 3 || position.y < -3) {
        return false;
      }
    }
    return false;
  }

  // 200 trial agar noise statistik kecil (SE ~3.5%); seed identik dengan
  // kalibrasi sehingga hasil final deterministik.
  const trials = 200;
  const runSpeed = CONFIG.move.maxSpeed;
  let makes = 0;
  for (let i = 0; i < trials; i += 1) {
    if (runTrial(7000 + i, runSpeed)) makes += 1;
  }
  const rate = (makes / trials) * 100;
  console.log(`\nMIDFIELD MAKE RATE: ${makes}/${trials} (${rate.toFixed(1)}%) at run speed ${runSpeed.toFixed(2)} m/s`);
  console.log(`TARGET BAND: 50-60%`);

  // Informasi sensitivitas kecepatan (bukan gate).
  for (const [label, speed] of [['easy 0.9x', 4.05], ['hard 1.1x', 4.95]]) {
    let infoMakes = 0;
    for (let i = 0; i < 120; i += 1) {
      if (runTrial(7000 + i, speed)) infoMakes += 1;
    }
    console.log(`INFO ${label}: ${infoMakes}/120 (${((infoMakes / 120) * 100).toFixed(1)}%)`);
  }

  if (rate < 50 || rate > 60) {
    process.exitCode = 1;
    console.error('FAIL: midfield make rate outside 50-60% target band');
  } else {
    console.log('PASS: midfield make rate inside 50-60% target band');
  }
} finally {
  await server.close();
}
