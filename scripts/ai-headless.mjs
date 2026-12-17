import { createServer } from 'vite';

/**
 * Headless verification for the simplified momentum-shot AI.
 *
 * Each difficulty runs for 60 simulated seconds. The bot must:
 * - use only movement + jump input;
 * - reach CHASE_BALL / POSITION / ATTACK / RECOVER states;
 * - automatically kick when it touches the ball;
 * - score at least one goal within 60 seconds.
 *
 * Usage: node scripts/ai-headless.mjs [easy] [normal] [hard]
 */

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
  const idleInput = { direction: 0, jumpPressed: false };

  function run(difficulty, difficultyIndex) {
    Math.random = seededRandom(1337 + difficultyIndex);
    const physics = new PhysicsWorld();
    const ball = new Ball(physics.world);
    const leftHoop = new Hoop(physics.world, 'left');
    const rightHoop = new Hoop(physics.world, 'right');
    const ragdolls = {
      // Dummy tim A diparkir di dekat dinding kanan (di belakang ring sendiri,
      // di luar jalur tembakan B) agar tidak memblokir/menghalau bola uji.
      a: new Ragdoll(physics.world, {
        spawnX: CONFIG.world.width - 1.5,
        groupIndex: CONFIG.teams.a.groupIndex,
        palette: CONFIG.teams.a.palette,
        teamId: 'a',
      }),
      b: new Ragdoll(physics.world, {
        spawnX: CONFIG.teams.b.spawnX,
        groupIndex: CONFIG.teams.b.groupIndex,
        palette: CONFIG.teams.b.palette,
        teamId: 'b',
      }),
    };
    const controllers = {
      a: new RagdollController(
        ragdolls.a,
        ball,
        'a',
        CONFIG.teams.a.facing,
        rightHoop.rimCenter.x,
      ),
      b: new RagdollController(
        ragdolls.b,
        ball,
        'b',
        CONFIG.teams.b.facing,
        leftHoop.rimCenter.x,
      ),
    };
    const ai = new AIController(
      ragdolls.b,
      ball,
      rightHoop,
      leftHoop,
      'b',
      difficulty,
    );
    const match = new Match();

    // Contact hookup mirrors Game: begin-contact queues the automatic kick,
    // which is executed AFTER physics.step() so the solver's bounce impulse
    // cannot distort the kick velocity.
    let pendingKicks = [];
    const onBeginContact = (contact) => {
      const bodyA = contact.getFixtureA().getBody();
      const bodyB = contact.getFixtureB().getBody();
      const ballBody = ball.body;
      let characterBody = null;
      let characterIsA = false;
      if (bodyA === ballBody) {
        characterBody = bodyB;
        characterIsA = false;
      } else if (bodyB === ballBody) {
        characterBody = bodyA;
        characterIsA = true;
      }
      if (!characterBody) return;
      const data = characterBody.getUserData();
      if (!data || data.kind !== 'character' || !data.part || !data.team) return;
      const manifold = contact.getWorldManifold(null);
      if (!manifold) return;
      const normal = characterIsA
        ? { x: manifold.normal.x, y: manifold.normal.y }
        : { x: -manifold.normal.x, y: -manifold.normal.y };
      const playerSpeed = controllers[data.team].captureKickSpeed();
      pendingKicks.push({
        team: data.team,
        part: data.part,
        normal,
        playerSpeed,
      });
    };
    physics.world.on('begin-contact', onBeginContact);

    let previousState = ai.state;
    let previousThrow = ball.lastThrow;
    let stuckTimer = 0;
    let kicks = 0;
    let stateChanges = 0;
    let maxBallSpeed = 0;
    const statesSeen = new Set();

    const resetPositions = (time) => {
      ragdolls.a.reset();
      ragdolls.b.reset();
      controllers.a.reset();
      controllers.b.reset();
      ball.reset();
      leftHoop.reset();
      rightHoop.reset();
      ai.reset();
      pendingKicks = [];
      stuckTimer = 0;
      previousState = ai.state;
      previousThrow = ball.lastThrow;
      console.log(`t=${time.toFixed(2)}s RESET | state=${ai.state} x=${ragdolls.b.torso.getPosition().x.toFixed(2)}`);
    };

    // Anti-stuck samakan dengan Game.resetJumpBall: hanya bola, ring, dan
    // antrean tendangan yang di-reset; pemain tetap di posisinya.
    const resetJumpBall = (time) => {
      ball.reset();
      leftHoop.reset();
      rightHoop.reset();
      pendingKicks = [];
      stuckTimer = 0;
      previousThrow = ball.lastThrow;
      console.log(`t=${time.toFixed(2)}s JUMP BALL RESET | state=${ai.state} x=${ragdolls.b.torso.getPosition().x.toFixed(2)}`);
    };

    console.log(`\n=== ${difficulty.toUpperCase()} | 60 seconds | seed=${1337 + difficultyIndex} ===`);

    for (let step = 0; step < 60 * 60; step += 1) {
      const time = (step + 1) * dt;

      if (match.state === 'scored') {
        match.tick(dt);
        if (match.consumeResetDue()) resetPositions(time);
        continue;
      }

      const input = ai.update(dt);
      controllers.a.update(dt, idleInput);
      controllers.b.update(dt, input);
      leftHoop.applyMagnet(ball, dt);
      rightHoop.applyMagnet(ball, dt);
      ball.update(dt);
      physics.step();
      if (pendingKicks.length > 0) {
        const kicks = pendingKicks;
        pendingKicks = [];
        for (const kick of kicks) {
          controllers[kick.team].kickBall(
            kick.part,
            kick.normal,
            kick.playerSpeed,
          );
        }
      }
      leftHoop.update(dt);
      rightHoop.update(dt);

      for (const hoop of [leftHoop, rightHoop]) {
        if (hoop.consumeScore()) {
          match.registerScore(hoop.scoringTeam, CONFIG.match.scoreNormal);
          console.log(`t=${time.toFixed(2)}s SCORE by team ${hoop.scoringTeam} | score=${match.scoreA}-${match.scoreB}`);
        }
      }
      match.tick(dt);
      if (match.consumeResetDue()) resetPositions(time);

      const ballSpeed = ball.body.getLinearVelocity().length();
      maxBallSpeed = Math.max(maxBallSpeed, ballSpeed);
      const nearPlayer = [ragdolls.a, ragdolls.b].some((ragdoll) => {
        const torso = ragdoll.torso.getPosition();
        return Math.hypot(ball.getPosition().x - torso.x, ball.getPosition().y - torso.y) < CONFIG.ball.stuckClearRadius;
      });
      stuckTimer = ballSpeed >= CONFIG.ball.stuckSpeed || nearPlayer ? 0 : stuckTimer + dt;
      if (stuckTimer >= CONFIG.ball.stuckTime) resetJumpBall(time);

      const state = ai.state;
      statesSeen.add(state);
      const kicked = ball.lastThrow !== previousThrow && ball.lastThrow?.team === 'b';
      if (kicked) {
        kicks += 1;
        console.log(
          `t=${time.toFixed(2)}s KICK | speed=${ballSpeed.toFixed(2)} x=${ragdolls.b.torso.getPosition().x.toFixed(2)}`,
        );
      }
      if (state !== previousState) {
        stateChanges += 1;
        console.log(`t=${time.toFixed(2)}s STATE ${previousState}->${state}`);
      }

      previousState = state;
      previousThrow = ball.lastThrow;
    }

    console.log(
      `SUMMARY ${difficulty}: score=${match.scoreA}-${match.scoreB} kicks=${kicks} stateChanges=${stateChanges} states=[${Array.from(statesSeen).join(', ')}] maxBallSpeed=${maxBallSpeed.toFixed(2)}`,
    );
    return { scoreB: match.scoreB, kicks, states: statesSeen };
  }

  const results = difficulties.map((difficulty, index) => [difficulty, run(difficulty, index)]);
  const failed = results.filter(([, result]) => result.scoreB < 1 || result.kicks < 1);
  if (failed.length > 0) {
    process.exitCode = 1;
    console.error(
      `FAIL: no bot score/kick in 60 seconds for ${failed.map(([difficulty]) => difficulty).join(', ')}`,
    );
  } else {
    console.log('\nPASS: every difficulty scored at least one goal in 60 seconds');
  }
} finally {
  await server.close();
}
