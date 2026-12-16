import { createServer } from 'vite';

/**
 * Headless verification for flexible AI shooting + shot clock.
 *
 * 1. SHOT CLOCK: near/medium/far/beyond-center, blocked path, dan bot yang
 *    terdorong jauh. Semua harus melepas bola dalam AI_SHOT_CLOCK.
 * 2. MAKE RATES: 100 tembakan bot (kesulitan normal) di 4 jarak yang sama.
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
  const idleInput = {
    direction: 0,
    jumpPressed: false,
    armHeld: false,
    armReleased: false,
  };
  const difficulties = ['easy', 'normal', 'hard'];
  const distanceCases = [
    { label: 'near', offset: 3.5 },
    { label: 'medium', offset: 6.5 },
    { label: 'far', offset: 9.5 },
    { label: 'beyond_center', offset: 13.5 },
  ];

  function createScenario(difficulty, offset, options = {}) {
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
      leftHoop.rimCenter.x,
    );

    let opponentRagdoll = null;
    let opponentController = null;
    if (options.blocked) {
      opponentRagdoll = new Ragdoll(physics.world, {
        spawnX: leftHoop.rimCenter.x + offset / 2,
        groupIndex: CONFIG.teams.a.groupIndex,
        palette: CONFIG.teams.a.palette,
      });
      opponentController = new RagdollController(
        opponentRagdoll,
        ball,
        'a',
        CONFIG.teams.a.facing,
        rightHoop.rimCenter.x,
      );
    }

    const ai = new AIController(
      ragdollB,
      controllerB,
      ball,
      rightHoop,
      leftHoop,
      'b',
      difficulty,
      opponentRagdoll,
    );

    // Berdiri stabil dulu agar tembakan diukur dari kondisi ideal (grounded).
    for (let step = 0; step < 30; step += 1) {
      controllerB.update(dt, idleInput, leftHoop.rimCenter);
      if (opponentController) opponentController.update(dt, idleInput, rightHoop.rimCenter);
      ball.update(dt);
      physics.step();
      leftHoop.update(dt);
      rightHoop.update(dt);
    }

    const facing = CONFIG.teams.b.facing;
    const handPart = ragdollB.parts.find(
      (part) => part.name === (facing < 0 ? 'lowerArmL' : 'lowerArmR'),
    );
    if (!handPart) throw new Error('Scenario hand part not found');
    const hand = handPart.body.getPosition();
    ball.body.setTransform({ x: hand.x + facing * 0.1, y: hand.y }, 0);
    ball.body.setLinearVelocity({ x: 0, y: 0 });
    ball.body.setAwake(true);

    // Harness-only controlled start: bola sudah dipegang, charge nol.
    if (!ball.tryGrab(controllerB)) throw new Error('Scenario ball could not be grabbed');
    controllerB.holding = true;
    controllerB.heldTime = 0;

    ai.reset();
    ai.currentState = 'ATTACK';

    return {
      physics,
      ball,
      leftHoop,
      rightHoop,
      ragdollB,
      controllerB,
      ai,
      opponentRagdoll,
    };
  }

  function pushScenario(scenario, dx) {
    for (const part of scenario.ragdollB.parts) {
      const position = part.body.getPosition();
      part.body.setTransform(
        { x: position.x + dx, y: position.y },
        part.body.getAngle(),
      );
      part.body.setLinearVelocity({ x: 0, y: 0 });
      part.body.setAwake(true);
    }
    const ballPosition = scenario.ball.body.getPosition();
    scenario.ball.body.setTransform(
      { x: ballPosition.x + dx, y: ballPosition.y },
      scenario.ball.body.getAngle(),
    );
    scenario.ball.body.setLinearVelocity({ x: 0, y: 0 });
    scenario.ball.body.setAwake(true);
  }

  function stepWorld(scenario) {
    const input = scenario.ai.update(dt);
    scenario.controllerB.update(dt, input, scenario.ai.getAimTarget());
    scenario.leftHoop.applyMagnet(scenario.ball, dt);
    scenario.rightHoop.applyMagnet(scenario.ball, dt);
    scenario.ball.update(dt);
    scenario.physics.step();
    scenario.leftHoop.update(dt);
    scenario.rightHoop.update(dt);
    return input;
  }

  /** Satu skenario shot clock: ukur waktu dari bola mulai dipegang. */
  function runClockCase(difficulty, difficultyIndex, testCase, caseIndex) {
    const seed = 4200 + difficultyIndex * 100 + caseIndex;
    Math.random = seededRandom(seed);
    const scenario = createScenario(difficulty, testCase.offset, testCase);

    const maxTime = 8;
    let pushed = false;
    let released = false;
    let duration = null;
    let forcedLob = false;

    for (let step = 0; step < maxTime * 60; step += 1) {
      const time = (step + 1) * dt;

      if (
        testCase.pushAfter !== undefined &&
        !pushed &&
        time >= testCase.pushAfter
      ) {
        pushScenario(scenario, testCase.pushDistance);
        pushed = true;
      }

      const input = stepWorld(scenario);

      if (input.armReleased) {
        released = true;
        duration = time;
        forcedLob = scenario.ai.forceLob === true;
        break;
      }
    }

    return {
      label: testCase.label,
      released,
      duration,
      forcedLob,
    };
  }

  /** Satu tembakan bot dari jarak tetap (mulai langsung di state SHOOT). */
  function runMakeAttempt(difficulty, difficultyIndex, testCase, caseIndex, attemptIndex) {
    const seed = 73000 + difficultyIndex * 1000 + caseIndex * 100 + attemptIndex;
    Math.random = seededRandom(seed);
    const scenario = createScenario(difficulty, testCase.offset);
    scenario.ai.startShot(false);

    const maxTime = 6;
    let released = false;
    let scored = false;
    let releaseTime = null;
    let aimOk = true;

    for (let step = 0; step < maxTime * 60; step += 1) {
      const time = (step + 1) * dt;
      const input = stepWorld(scenario);

      // Bot harus selalu membidik ring lawan (kiri), bukan ring sendiri.
      if (Math.abs(scenario.ai.getAimTarget().x - scenario.leftHoop.rimCenter.x) > 0.05) {
        aimOk = false;
      }

      if (input.armReleased && !released) {
        released = true;
        releaseTime = time;
      }
      if (scenario.leftHoop.consumeScore()) {
        scored = true;
        break;
      }
      if (released && time - releaseTime >= 4) break;
    }

    return { released, scored, aimOk };
  }

  console.log('AI SHOT CLOCK — release time from first hold');
  console.log(
    `shotClock=${CONFIG.ai.shotClock.toFixed(2)}s, aiMaxChargeTime=${CONFIG.ragdoll.arm.aiMaxChargeTime.toFixed(2)}s\n`,
  );

  let clockFailures = 0;
  const clockCases = [
    ...distanceCases,
    { label: 'blocked', offset: 6.5, blocked: true },
    { label: 'pushed_far', offset: 6.5, pushAfter: 0.1, pushDistance: 7 },
  ];

  for (const [difficultyIndex, difficulty] of difficulties.entries()) {
    const parts = [];
    for (const [caseIndex, testCase] of clockCases.entries()) {
      const result = runClockCase(difficulty, difficultyIndex, testCase, caseIndex);
      const ok =
        result.released && result.duration <= CONFIG.ai.shotClock + dt * 2;
      if (!ok) clockFailures += 1;
      const label = `${testCase.label}=${result.released ? `${result.duration.toFixed(2)}s` : 'NO_RELEASE'}${result.forcedLob ? '(lob)' : ''}${ok ? '' : ' OUT'}`;
      parts.push(label);
    }
    console.log(`${difficulty.toUpperCase()}: ${parts.join(', ')}`);
  }

  console.log('\nAI MAKE RATES — normal difficulty, 100 shots per distance');
  let makeFailures = 0;
  for (const [caseIndex, testCase] of distanceCases.entries()) {
    const attempts = Array.from({ length: 100 }, (_, attemptIndex) =>
      runMakeAttempt('normal', 1, testCase, caseIndex, attemptIndex),
    );
    const released = attempts.filter((attempt) => attempt.released).length;
    const made = attempts.filter((attempt) => attempt.scored).length;
    const aims = attempts.filter((attempt) => attempt.aimOk).length;
    if (released < 100 || aims < 100) makeFailures += 1;
    console.log(
      `${testCase.label.padEnd(14)} ${((made / 100) * 100).toFixed(0).padStart(3)}% (${made}/100) ` +
        `released=${released}/100 aimOpponentRing=${aims}/100 offset=${testCase.offset.toFixed(1)}m`,
    );
  }

  if (clockFailures > 0 || makeFailures > 0) {
    process.exitCode = 1;
    console.error(
      `\nFAIL: clockFailures=${clockFailures}, makeRateFailures=${makeFailures}`,
    );
  }
} finally {
  await server.close();
}
