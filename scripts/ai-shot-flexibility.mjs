import { createServer } from 'vite';

/**
 * Headless verification for flexible AI shooting:
 * - 5 distance cases per difficulty (near/medium/far/max + pushed away).
 * - 20 scored/unscored attempts per difficulty for a rough success rate.
 *
 * Usage: node scripts/ai-shot-flexibility.mjs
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
    { AIController },
    { Ball },
    { Hoop },
    { Ragdoll },
    { RagdollController },
    { PhysicsWorld },
  ] = await Promise.all([
    server.ssrLoadModule('/src/config.ts'),
    server.ssrLoadModule('/src/gameplay/ai.ts'),
    server.ssrLoadModule('/src/physics/ball.ts'),
    server.ssrLoadModule('/src/physics/hoop.ts'),
    server.ssrLoadModule('/src/physics/ragdoll.ts'),
    server.ssrLoadModule('/src/physics/ragdollController.ts'),
    server.ssrLoadModule('/src/physics/world.ts'),
  ]);

  const dt = CONFIG.physics.fixedDt;
  const idleInput = { direction: 0, jumpPressed: false, armHeld: false, armReleased: false };
  const distanceCases = [
    { label: 'near', offset: 2.5 },
    { label: 'medium', offset: 5.5 },
    { label: 'far', offset: 9.5 },
    { label: 'max', offset: 12.5 },
    { label: 'pushed_away', offset: 7.5, pushAfter: 0.25, pushDx: 7 },
  ];

  function createScenario(difficulty, offset) {
    const physics = new PhysicsWorld();
    const ball = new Ball(physics.world);
    const leftHoop = new Hoop(physics.world, 'left');
    const rightHoop = new Hoop(physics.world, 'right');
    const ragdollB = new Ragdoll(physics.world, {
      spawnX: leftHoop.rimCenter.x + offset,
      groupIndex: CONFIG.teams.b.groupIndex,
      palette: CONFIG.teams.b.palette,
    });
    const controllerB = new RagdollController(
      ragdollB,
      ball,
      'b',
      CONFIG.teams.b.facing,
    );
    const ai = new AIController(
      ragdollB,
      controllerB,
      ball,
      rightHoop,
      leftHoop,
      'b',
      difficulty,
    );

    const facing = CONFIG.teams.b.facing;
    const handPart = ragdollB.parts.find((part) => part.name === (facing < 0 ? 'lowerArmL' : 'lowerArmR'));
    if (!handPart) throw new Error('Scenario hand part not found');
    const hand = handPart.body.getPosition();
    ball.body.setTransform({ x: hand.x + facing * 0.1, y: hand.y }, 0);
    ball.body.setLinearVelocity({ x: 0, y: 0 });

    // Harness-only controlled start: the ball is already held and charge is zero.
    if (!ball.tryGrab(controllerB)) throw new Error('Scenario ball could not be grabbed');
    controllerB.holding = true;
    controllerB.heldTime = 0;

    ai.reset();
    ai.shootRangeLatched = true;
    ai.currentState = 'ATTACK';

    return { physics, ball, leftHoop, rightHoop, ragdollB, controllerB, ai };
  }

  function pushScenario(scenario, dx) {
    for (const part of scenario.ragdollB.parts) {
      const position = part.body.getPosition();
      part.body.setTransform({ x: position.x + dx, y: position.y }, part.body.getAngle());
      part.body.setLinearVelocity({ x: 0, y: 0 });
      part.body.setAwake(true);
    }
    const ballPosition = scenario.ball.body.getPosition();
    scenario.ball.body.setTransform({ x: ballPosition.x + dx, y: ballPosition.y }, scenario.ball.body.getAngle());
    scenario.ball.body.setLinearVelocity({ x: 0, y: 0 });
    scenario.ball.body.setAwake(true);
  }

  function runDistanceCase(difficulty, difficultyIndex, testCase, caseIndex) {
    const seed = 4200 + difficultyIndex * 100 + caseIndex;
    Math.random = seededRandom(seed);
    const scenario = createScenario(difficulty, testCase.offset);
    const {
      physics,
      ball,
      leftHoop,
      rightHoop,
      ai,
    } = scenario;

    let shotStart = null;
    let pushed = false;
    let canceled = 0;
    let shootEntries = 0;
    const releaseDurations = [];
    let previousState = ai.currentState;
    const maxTime = testCase.pushAfter ? 15 : 4;

    for (let step = 0; step < maxTime * 60; step += 1) {
      const time = (step + 1) * dt;

      if (
        testCase.pushAfter &&
        !pushed &&
        previousState === 'SHOOT' &&
        shotStart !== null &&
        time - shotStart >= testCase.pushAfter
      ) {
        pushScenario(scenario, testCase.pushDx);
        pushed = true;
      }

      const input = ai.update(dt);
      scenario.controllerB.update(dt, input, ai.getAimTarget());
      ball.update(dt);
      physics.step();
      leftHoop.update(dt);
      rightHoop.update(dt);

      const state = ai.currentState;
      if (state === 'SHOOT' && previousState !== 'SHOOT') {
        shotStart = time;
        shootEntries += 1;
      }
      if (state !== 'SHOOT' && previousState === 'SHOOT' && shotStart !== null) {
        canceled += 1;
        shotStart = null;
      }

      if (process.env.AI_SHOT_DEBUG === '1' && difficulty === 'normal' && testCase.label === 'medium' && step < 40) {
        console.log(
          `debug t=${time.toFixed(2)} state=${state} prev=${previousState} shotStart=${shotStart} arm=${input.armHeld} rel=${input.armReleased} grabbed=${ball.isHeldBy(scenario.controllerB)} charge=${scenario.controllerB.charge01.toFixed(2)} x=${scenario.ragdollB.torso.getPosition().x.toFixed(2)} ballX=${ball.getPosition().x.toFixed(2)}`,
        );
      }

      if (input.armReleased && shotStart !== null) {
        releaseDurations.push(time - shotStart);
        shotStart = null;
        break;
      }

      previousState = state;
    }

    const maxDuration = releaseDurations.length > 0 ? Math.max(...releaseDurations) : null;
    return {
      label: testCase.label,
      released: releaseDurations.length > 0,
      duration: maxDuration,
      shootEntries,
      canceled,
    };
  }

  function runSuccessAttempt(difficulty, difficultyIndex, attemptIndex) {
    const seed = 9100 + difficultyIndex * 1000 + attemptIndex;
    Math.random = seededRandom(seed);
    const offset = 3 + Math.random() * 9;
    const scenario = createScenario(difficulty, offset);
    const {
      physics,
      ball,
      leftHoop,
      rightHoop,
      ai,
    } = scenario;

    let released = false;
    let scored = false;
    let shotStart = null;
    let releaseTime = null;
    let duration = null;
    let previousState = ai.currentState;
    const maxTime = 6;

    for (let step = 0; step < maxTime * 60; step += 1) {
      const time = (step + 1) * dt;

      const input = released ? idleInput : ai.update(dt);
      scenario.controllerB.update(dt, input, ai.getAimTarget());
      ball.update(dt);
      physics.step();
      leftHoop.update(dt);
      rightHoop.update(dt);

      const state = ai.currentState;
      if (state === 'SHOOT' && previousState !== 'SHOOT') shotStart = time;

      if (!released && input.armReleased && shotStart !== null) {
        released = true;
        releaseTime = time;
        duration = time - shotStart;
      }

      if (released && leftHoop.consumeScore()) {
        scored = true;
        break;
      }

      if (!released && time >= 2.5) break;
      if (released && releaseTime !== null && time - releaseTime >= 4) break;

      previousState = state;
    }

    return { released, scored, duration };
  }

  console.log('AI SHOOT FLEXIBILITY — distance cases');
  const allDistanceResults = [];
  for (const [difficultyIndex, difficulty] of ['easy', 'normal', 'hard'].entries()) {
    const results = distanceCases.map((testCase, caseIndex) =>
      runDistanceCase(difficulty, difficultyIndex, testCase, caseIndex));
    allDistanceResults.push({ difficulty, results });
    const durations = results.map((result) =>
      `${result.label}=${result.released ? `${result.duration.toFixed(2)}s` : 'NO_RELEASE'}`).join(', ');
    console.log(`${difficulty.toUpperCase()}: ${durations}`);
  }

  const distanceFailures = allDistanceResults.flatMap(({ difficulty, results }) =>
    results.filter((result) => !result.released).map((result) => `${difficulty}/${result.label}`));
  const maxObservedDuration = Math.max(
    ...allDistanceResults.flatMap(({ results }) => results.map((result) => result.duration ?? 0)),
  );
  const timeoutLimit = CONFIG.ragdoll.arm.aiMaxChargeTime;
  const allWithinTimeout = distanceFailures.length === 0 && maxObservedDuration <= timeoutLimit + dt * 2;
  console.log(
    `DISTANCE SUMMARY: released=${distanceFailures.length === 0 ? 'ALL' : 'FAILED'}, maxDuration=${maxObservedDuration.toFixed(2)}s, limit=${timeoutLimit.toFixed(2)}s${distanceFailures.length > 0 ? `, failures=[${distanceFailures.join(', ')}]` : ''}`,
  );

  console.log('AI SHOOT SUCCESS — 20 attempts per difficulty');
  for (const [difficultyIndex, difficulty] of ['easy', 'normal', 'hard'].entries()) {
    const attempts = Array.from({ length: 20 }, (_, attemptIndex) =>
      runSuccessAttempt(difficulty, difficultyIndex, attemptIndex));
    const releasedCount = attempts.filter((attempt) => attempt.released).length;
    const scoredCount = attempts.filter((attempt) => attempt.scored).length;
    const maxDuration = Math.max(...attempts.map((attempt) => attempt.duration ?? 0));
    console.log(
      `${difficulty.toUpperCase()}: released=${releasedCount}/20, scored=${scoredCount}/20 (${Math.round((scoredCount / 20) * 100)}%), maxShotDuration=${maxDuration.toFixed(2)}s`,
    );
  }

  if (!allWithinTimeout) {
    process.exitCode = 1;
    console.error('FAIL: a distance case did not release within the absolute charge timeout.');
  }
} finally {
  await server.close();
}
