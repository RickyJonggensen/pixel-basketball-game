import { createServer } from 'vite';

/**
 * Dev hook untuk penalti akurasi tembakan berbasis jarak.
 * Mensimulasikan 100 tembakan ideal (diam, charge penuh, aim ke ring lawan)
 * pada 4 jarak, lalu melaporkan persentase masuk.
 *
 * Usage:
 *   node scripts/shot-spread.mjs
 *   SHOT_SPREAD_ZERO=1 node scripts/shot-spread.mjs   (baseline tanpa goyangan)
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
  const [
    { CONFIG },
    { Ball },
    { Hoop },
    { Ragdoll },
    { RagdollController },
    { PhysicsWorld },
  ] = await Promise.all([
    server.ssrLoadModule('/src/config.ts'),
    server.ssrLoadModule('/src/physics/ball.ts'),
    server.ssrLoadModule('/src/physics/hoop.ts'),
    server.ssrLoadModule('/src/physics/ragdoll.ts'),
    server.ssrLoadModule('/src/physics/ragdollController.ts'),
    server.ssrLoadModule('/src/physics/world.ts'),
  ]);

  const zeroSpread = process.env.SHOT_SPREAD_ZERO === '1';
  if (zeroSpread) {
    CONFIG.shotSpread.nearDeg = 0;
    CONFIG.shotSpread.farDeg = 0;
    CONFIG.shotSpread.powerPerDeg = 0;
    CONFIG.shotSpread.maxDeg = 0;
    CONFIG.shotSpread.maxPower = 0;
    console.log('MODE: baseline (spread = 0)\n');
  }

  const dt = CONFIG.physics.fixedDt;
  const attemptsPerCase = 100;
  const cases = [
    { label: 'near', offset: 3.5, targetPct: 75 },
    { label: 'medium', offset: 6.5, targetPct: 55 },
    { label: 'far', offset: 9.5, targetPct: 25 },
    { label: 'beyond_center', offset: 13.5, targetPct: 7 },
  ];

  const holdInput = {
    direction: 0,
    jumpPressed: false,
    armHeld: true,
    armReleased: false,
  };
  const releaseInput = {
    direction: 0,
    jumpPressed: false,
    armHeld: false,
    armReleased: true,
  };

  function runAttempt(caseIndex, attemptIndex, offset) {
    const seed = 73000 + caseIndex * 1000 + attemptIndex;
    Math.random = seededRandom(seed);

    const physics = new PhysicsWorld();
    const ball = new Ball(physics.world);
    const leftHoop = new Hoop(physics.world, 'left');
    const rightHoop = new Hoop(physics.world, 'right');
    const ragdoll = new Ragdoll(physics.world, {
      spawnX: leftHoop.rimCenter.x + offset,
      groupIndex: CONFIG.teams.b.groupIndex,
      palette: CONFIG.teams.b.palette,
    });
    const controller = new RagdollController(
      ragdoll,
      ball,
      'b',
      CONFIG.teams.b.facing,
      leftHoop.rimCenter.x,
    );
    const target = { x: leftHoop.rimCenter.x, y: leftHoop.rimCenter.y };

    // Taruh bola tepat di tangan agar jalur grab normal controller dipakai.
    const handName = CONFIG.teams.b.facing < 0 ? 'lowerArmL' : 'lowerArmR';
    const handPart = ragdoll.parts.find((part) => part.name === handName);
    if (!handPart) throw new Error(`Hand part ${handName} not found`);
    const hand = handPart.body.getPosition();
    ball.body.setTransform(
      { x: hand.x + CONFIG.teams.b.facing * 0.1, y: hand.y },
      0,
    );
    ball.body.setLinearVelocity({ x: 0, y: 0 });
    ball.body.setAwake(true);

    // Grab + charge penuh memakai update controller yang sebenarnya.
    const chargeSteps = Math.ceil(CONFIG.ragdoll.arm.chargeMaxTime / dt) + 2;
    let grabbed = false;
    for (let step = 0; step < chargeSteps; step += 1) {
      controller.update(dt, holdInput, target);
      ball.update(dt);
      physics.step();
      leftHoop.update(dt);
      rightHoop.update(dt);
      if (ball.isHeldBy(controller)) grabbed = true;
    }
    if (!grabbed) throw new Error('Ideal shot could not grab the ball');

    const releaseDistance = Math.abs(
      ragdoll.torso.getPosition().x - leftHoop.rimCenter.x,
    );

    controller.update(dt, releaseInput, target);
    ball.update(dt);
    physics.step();
    leftHoop.update(dt);
    rightHoop.update(dt);

    let scored = leftHoop.consumeScore();
    const flightSteps = Math.ceil(4.5 / dt);
    for (let step = 0; step < flightSteps && !scored; step += 1) {
      ball.update(dt);
      physics.step();
      leftHoop.update(dt);
      rightHoop.update(dt);
      if (leftHoop.consumeScore()) scored = true;
    }

    return { scored, releaseDistance };
  }

  console.log('SHOT SPREAD — 100 ideal shots per distance');
  console.log(
    `config: near=${CONFIG.shotSpread.nearDeg.toFixed(2)}deg far=${CONFIG.shotSpread.farDeg.toFixed(2)}deg ` +
      `curve=${CONFIG.shotSpread.curveStart}-${CONFIG.shotSpread.curveEnd}m cap=${CONFIG.shotSpread.maxDeg}deg\n`,
  );

  let failures = 0;
  for (const [caseIndex, testCase] of cases.entries()) {
    const results = Array.from({ length: attemptsPerCase }, (_, attemptIndex) =>
      runAttempt(caseIndex, attemptIndex, testCase.offset),
    );
    const made = results.filter((result) => result.scored).length;
    const pct = (made / attemptsPerCase) * 100;
    const avgDistance =
      results.reduce((sum, result) => sum + result.releaseDistance, 0) / results.length;
    const delta = Math.abs(pct - testCase.targetPct);
    const ok = delta <= 10;
    if (!ok) failures += 1;
    console.log(
      `${testCase.label.padEnd(14)} ${pct.toFixed(0).padStart(3)}% (${made}/${attemptsPerCase}) ` +
        `target ~${testCase.targetPct}% ${ok ? 'OK' : 'OUT'} ` +
        `avgDist=${avgDistance.toFixed(2)}m`,
    );
  }

  if (failures > 0) {
    process.exitCode = 1;
    console.error(`\nFAIL: ${failures} distance case(s) outside ±10 points.`);
  }
} finally {
  await server.close();
}
