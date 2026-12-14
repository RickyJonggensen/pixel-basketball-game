import { createServer } from 'vite';

const requested = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const difficulties = requested.length > 0 ? requested : ['easy', 'normal', 'hard'];
const valid = new Set(['easy', 'normal', 'hard']);
if (difficulties.some((difficulty) => !valid.has(difficulty))) {
  throw new Error('Usage: node scripts/ai-headless.mjs [easy] [normal] [hard]');
}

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
    { Match },
    { Ball },
    { Hoop },
    { Ragdoll },
    { RagdollController },
    { PhysicsWorld },
  ] = await Promise.all([
    server.ssrLoadModule('/src/config.ts'),
    server.ssrLoadModule('/src/gameplay/ai.ts'),
    server.ssrLoadModule('/src/gameplay/match.ts'),
    server.ssrLoadModule('/src/physics/ball.ts'),
    server.ssrLoadModule('/src/physics/hoop.ts'),
    server.ssrLoadModule('/src/physics/ragdoll.ts'),
    server.ssrLoadModule('/src/physics/ragdollController.ts'),
    server.ssrLoadModule('/src/physics/world.ts'),
  ]);

  const dt = CONFIG.physics.fixedDt;
  const idleInput = { direction: 0, jumpPressed: false, armHeld: false, armReleased: false };

  function run(difficulty, difficultyIndex) {
    Math.random = seededRandom(1337 + difficultyIndex);
    const physics = new PhysicsWorld();
    const ball = new Ball(physics.world);
    const leftHoop = new Hoop(physics.world, 'left');
    const rightHoop = new Hoop(physics.world, 'right');
    const ragdolls = {
      a: new Ragdoll(physics.world, {
        spawnX: CONFIG.teams.a.spawnX,
        groupIndex: CONFIG.teams.a.groupIndex,
        palette: CONFIG.teams.a.palette,
      }),
      b: new Ragdoll(physics.world, {
        spawnX: CONFIG.teams.b.spawnX,
        groupIndex: CONFIG.teams.b.groupIndex,
        palette: CONFIG.teams.b.palette,
      }),
    };
    const controllers = {
      a: new RagdollController(ragdolls.a, ball, 'a', CONFIG.teams.a.facing),
      b: new RagdollController(ragdolls.b, ball, 'b', CONFIG.teams.b.facing),
    };
    const ai = new AIController(
      ragdolls.b,
      controllers.b,
      ball,
      rightHoop,
      leftHoop,
      'b',
      difficulty,
    );
    const match = new Match();
    ai.reset();

    let previousState = ai.currentState;
    let previousArm = false;
    let previousGrabbed = false;
    let previousChargeBand = 0;
    let previousThrow = ball.lastThrow;
    let stuckTimer = 0;
    let shots = 0;
    let stateChanges = 0;
    let maxCharge = 0;
    const releaseCharges = [];

    const resetPositions = (time) => {
      ragdolls.a.reset();
      ragdolls.b.reset();
      controllers.a.reset();
      controllers.b.reset();
      ball.reset();
      leftHoop.reset();
      rightHoop.reset();
      ai.reset();
      stuckTimer = 0;
      previousState = ai.currentState;
      previousArm = false;
      previousGrabbed = false;
      previousChargeBand = 0;
      previousThrow = ball.lastThrow;
      console.log(`t=${time.toFixed(2)}s RESET | state=CHASE_BALL charge=0.00 arm=UP released=no grabbed=no x=${ragdolls.b.torso.getPosition().x.toFixed(2)}`);
    };

    console.log(`\n=== ${difficulty.toUpperCase()} | 20 seconds | seed=${1337 + difficultyIndex} ===`);

    for (let step = 0; step < 20 * 60; step += 1) {
      const time = (step + 1) * dt;

      if (match.state === 'scored') {
        match.tick(dt);
        if (match.consumeResetDue()) resetPositions(time);
        continue;
      }

      const chargeBefore = controllers.b.charge01;
      const input = ai.update(dt);
      controllers.a.update(dt, idleInput, rightHoop.rimCenter);
      controllers.b.update(dt, input, leftHoop.rimCenter);
      ball.update(dt);
      physics.step();
      leftHoop.update(dt);
      rightHoop.update(dt);

      for (const hoop of [leftHoop, rightHoop]) {
        if (hoop.consumeScore()) match.registerScore(hoop.scoringTeam, CONFIG.match.scoreNormal);
      }
      match.tick(dt);
      if (match.consumeResetDue()) resetPositions(time);

      if (!ball.isHeld()) {
        const speed = ball.body.getLinearVelocity().length();
        const nearPlayer = [ragdolls.a, ragdolls.b].some((ragdoll) => {
          const torso = ragdoll.torso.getPosition();
          return Math.hypot(ball.getPosition().x - torso.x, ball.getPosition().y - torso.y) < CONFIG.ball.stuckClearRadius;
        });
        stuckTimer = speed >= CONFIG.ball.stuckSpeed || nearPlayer ? 0 : stuckTimer + dt;
        if (stuckTimer >= CONFIG.ball.stuckTime) resetPositions(time);
      } else {
        stuckTimer = 0;
      }

      const state = ai.currentState;
      const grabbed = ball.isHeldBy(controllers.b);
      const chargeAfter = controllers.b.charge01;
      const chargeBand = Math.round(chargeAfter * 10);
      const thrown = ball.lastThrow !== previousThrow && ball.lastThrow?.team === 'b';
      if (thrown) {
        shots += 1;
        releaseCharges.push(chargeBefore);
      }
      maxCharge = Math.max(maxCharge, chargeBefore, chargeAfter);

      const reasons = [];
      if (state !== previousState) {
        reasons.push(`STATE ${previousState}->${state}`);
        stateChanges += 1;
      }
      if (input.armHeld !== previousArm) reasons.push(input.armHeld ? 'ARM_DOWN' : 'ARM_UP');
      if (input.armReleased) reasons.push('ARM_RELEASED');
      if (grabbed !== previousGrabbed) reasons.push(grabbed ? 'GRABBED' : 'DROPPED');
      if (chargeBand !== previousChargeBand) reasons.push('CHARGE');
      if (thrown) reasons.push('THROW');

      if (reasons.length > 0) {
        const releaseCharge = input.armReleased ? ` releaseCharge=${chargeBefore.toFixed(2)}` : '';
        console.log(
          `t=${time.toFixed(2)}s ${reasons.join(',')} | state=${state} charge=${chargeAfter.toFixed(2)} (${chargeBand}/10) arm=${input.armHeld ? 'DOWN' : 'UP'} released=${input.armReleased ? 'yes' : 'no'} grabbed=${grabbed ? 'yes' : 'no'} x=${ragdolls.b.torso.getPosition().x.toFixed(2)}${releaseCharge}`,
        );
      }

      previousState = state;
      previousArm = input.armHeld;
      previousGrabbed = grabbed;
      previousChargeBand = chargeBand;
      previousThrow = ball.lastThrow;
    }

    console.log(
      `SUMMARY ${difficulty}: shots=${shots}, stateChanges=${stateChanges}, maxCharge=${maxCharge.toFixed(2)}, releaseCharges=[${releaseCharges.map((charge) => charge.toFixed(2)).join(', ')}], scoreB=${match.scoreB}`,
    );
    return shots;
  }

  const results = difficulties.map((difficulty, index) => [difficulty, run(difficulty, index)]);
  if (process.argv.includes('--require-shot')) {
    const failed = results.filter(([, shots]) => shots < 1);
    if (failed.length > 0) {
      process.exitCode = 1;
      console.error(`FAIL: no shot in 20 seconds for ${failed.map(([difficulty]) => difficulty).join(', ')}`);
    }
  }
} finally {
  await server.close();
}
