import { createServer } from 'vite';

/**
 * Dev hook penalti akurasi tembakan berbasis jarak + kekuatan lemparan.
 *
 * 1. Persentase masuk pada CHARGE IDEAL (getShotChargeForTarget) di 4 jarak:
 *    dekat / sedang / jauh / lewat tengah.
 * 2. Ketinggian puncak pada CHARGE PENUH per jarak (tanpa goyangan agar
 *    deterministik) untuk memastikan lemparan dekat bisa mencapai atas layar
 *    dan tembakan tengah lapangan tetap punya jangkauan ke ring lawan.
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

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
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
  if (process.env.SHOT_CLEAR_TIME) CONFIG.ragdoll.arm.throwClearTime = Number(process.env.SHOT_CLEAR_TIME);

  // Override tuning untuk kalibrasi cepat (dev only).
  if (process.env.SHOT_NEAR_DEG) CONFIG.shotSpread.nearDeg = Number(process.env.SHOT_NEAR_DEG);
  if (process.env.SHOT_FAR_DEG) CONFIG.shotSpread.farDeg = Number(process.env.SHOT_FAR_DEG);
  if (process.env.SHOT_CURVE_START) CONFIG.shotSpread.curveStart = Number(process.env.SHOT_CURVE_START);
  if (process.env.SHOT_CURVE_END) CONFIG.shotSpread.curveEnd = Number(process.env.SHOT_CURVE_END);
  if (process.env.SHOT_POWER_PER_DEG) {
    CONFIG.shotSpread.powerPerDeg = Number(process.env.SHOT_POWER_PER_DEG);
  }
  if (process.env.SHOT_FULL_CHARGE_SCALE) {
    CONFIG.shotSpread.fullChargeScale = Number(process.env.SHOT_FULL_CHARGE_SCALE);
  }
  if (process.env.SHOT_ASSIST_RECOVERY) {
    CONFIG.ragdoll.arm.assistRecovery = Number(process.env.SHOT_ASSIST_RECOVERY);
  }
  if (process.env.SHOT_MAGNET_RADIUS) {
    CONFIG.hoop.magnetRadius = Number(process.env.SHOT_MAGNET_RADIUS);
  }
  if (process.env.SHOT_MAGNET_STRENGTH) {
    CONFIG.hoop.magnetStrength = Number(process.env.SHOT_MAGNET_STRENGTH);
  }
  if (process.env.SHOT_RIM_RESTITUTION) {
    CONFIG.hoop.rimRestitution = Number(process.env.SHOT_RIM_RESTITUTION);
    CONFIG.hoop.backboardRestitution = Number(process.env.SHOT_RIM_RESTITUTION);
  }
  if (process.env.SHOT_BALL_RADIUS) {
    CONFIG.ball.radiusPx = Number(process.env.SHOT_BALL_RADIUS);
  }
  const attemptsPerCase = Number(process.env.SHOT_ATTEMPTS ?? 100);
  const skipPeak = process.env.SHOT_SKIP_PEAK === '1';
  const savedSpread = { ...CONFIG.shotSpread };
  const setSpreadZero = (zero) => {
    CONFIG.shotSpread.nearDeg = zero ? 0 : savedSpread.nearDeg;
    CONFIG.shotSpread.farDeg = zero ? 0 : savedSpread.farDeg;
    CONFIG.shotSpread.powerPerDeg = zero ? 0 : savedSpread.powerPerDeg;
    CONFIG.shotSpread.maxDeg = zero ? 0 : savedSpread.maxDeg;
    CONFIG.shotSpread.maxPower = zero ? 0 : savedSpread.maxPower;
  };
  if (zeroSpread) setSpreadZero(true);

  const dt = CONFIG.physics.fixedDt;
  // Target make-rate kondisi ideal (charge tepat, tanpa gerak) yang diminta:
  // dekat 85%, sedang 65%, jauh 35%, lewat tengah 12% (±10 poin).
  const cases = [
    { label: 'near', offset: 3.5, targetPct: 85 },
    { label: 'medium', offset: 6.5, targetPct: 65 },
    { label: 'far', offset: 9.5, targetPct: 35 },
    { label: 'beyond_center', offset: 13.5, targetPct: 12 },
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

  function createSetup(offset) {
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

    // Biarkan ragdoll berdiri stabil dulu agar kondisi "ideal" (grounded).
    for (let step = 0; step < 30; step += 1) {
      ball.update(dt);
      physics.step();
      leftHoop.update(dt);
      rightHoop.update(dt);
    }

    // Letakkan bola tepat di titik pegang agar origin lemparan = titik hold.
    const torso = ragdoll.torso.getPosition();
    ball.body.setTransform(
      {
        x: torso.x + CONFIG.teams.b.facing * CONFIG.ragdoll.arm.holdOffsetX,
        y: torso.y + CONFIG.ragdoll.arm.holdOffsetY,
      },
      0,
    );
    ball.body.setLinearVelocity({ x: 0, y: 0 });
    ball.body.setAwake(true);

    return { physics, ball, leftHoop, rightHoop, ragdoll, controller, target };
  }

  function applyMagnets(setup) {
    setup.leftHoop.applyMagnet(setup.ball, dt);
    setup.rightHoop.applyMagnet(setup.ball, dt);
  }

  function stepWorld(setup, input) {
    setup.controller.update(dt, input, setup.target);
    applyMagnets(setup);
    setup.ball.update(dt);
    setup.physics.step();
    setup.leftHoop.update(dt);
    setup.rightHoop.update(dt);
  }

  function grab(setup) {
    let grabbed = false;
    for (let step = 0; step < 12 && !grabbed; step += 1) {
      stepWorld(setup, holdInput);
      grabbed = setup.ball.isHeldBy(setup.controller);
    }
    if (!grabbed) throw new Error('Ideal shot could not grab the ball');
  }

  function chargeTo(setup, wantedCharge) {
    let guard = 0;
    while (setup.controller.charge01 < wantedCharge - 1e-6 && guard < 1000) {
      stepWorld(setup, holdInput);
      guard += 1;
    }
  }

  /** Satu percobaan tembakan. */
  function runAttempt(caseIndex, attemptIndex, offset, mode) {
    const seed = 73000 + caseIndex * 1000 + attemptIndex;
    Math.random = seededRandom(seed);

    const setup = createSetup(offset);
    grab(setup);

    const holdOrigin = setup.ball.getPosition();
    const idealCharge = clamp(
      setup.controller.getShotChargeForTarget(setup.target) ?? 1,
      0,
      1,
    );
    const wanted = mode === 'full' ? 1 : idealCharge;
    chargeTo(setup, wanted);

    // Posisi bola/torso bergeser sedikit selama charge; koreksi charge sekali
    // lagi tepat sebelum release agar busur benar-benar melewati ring.
    if (mode !== 'full') {
      for (let refine = 0; refine < 3; refine += 1) {
        const refined = setup.controller.getShotChargeForTarget(setup.target);
        if (refined === null) break;
        const target01 = clamp(refined, 0, 1);
        if (target01 <= setup.controller.charge01 + 1e-4) break;
        chargeTo(setup, target01);
      }
    }

    const actualCharge = setup.controller.charge01;
    const releaseDistance = Math.abs(
      setup.ragdoll.torso.getPosition().x - setup.leftHoop.rimCenter.x,
    );
    const origin = setup.ball.getPosition();
    const originX = origin.x;
    const originY = origin.y;

    stepWorld(setup, releaseInput);

    const velocity = setup.ball.body.getLinearVelocity();
    if (process.env.SHOT_DEBUG === '1' && attemptIndex === 0 && caseIndex <= 1) {
      console.log(
        `    [debug ${cases[caseIndex].label}] hold=(${holdOrigin.x.toFixed(2)},${holdOrigin.y.toFixed(2)}) ` +
          `release=(${originX.toFixed(2)},${originY.toFixed(2)}) ` +
          `ideal=${idealCharge.toFixed(3)} actual=${actualCharge.toFixed(3)} ` +
          `speed=${velocity.length().toFixed(2)} vel=(${velocity.x.toFixed(2)},${velocity.y.toFixed(2)})`,
      );
    }

    let scored = setup.leftHoop.consumeScore();
    let peakY = setup.ball.getPosition().y;
    let maxReach = 0;
    let minRimDistance = Number.POSITIVE_INFINITY;
    const debugTrail = [];
    const flightSteps = Math.ceil(6 / dt);
    for (let step = 0; step < flightSteps; step += 1) {
      applyMagnets(setup);
      setup.ball.update(dt);
      setup.physics.step();
      setup.leftHoop.update(dt);
      setup.rightHoop.update(dt);
      if (setup.leftHoop.consumeScore()) scored = true;

      const position = setup.ball.getPosition();
      peakY = Math.max(peakY, position.y);
      maxReach = Math.max(maxReach, Math.abs(position.x - originX));
      minRimDistance = Math.min(
        minRimDistance,
        Math.hypot(
          position.x - setup.leftHoop.rimCenter.x,
          position.y - setup.leftHoop.rimCenter.y,
        ),
      );
      if (step % 6 === 0) debugTrail.push([position.x, position.y]);
    }

    if (process.env.SHOT_DEBUG === '1' && attemptIndex === 0 && caseIndex <= 1) {
      console.log(
        `      flight: scored=${scored} minRimDist=${minRimDistance.toFixed(2)}m ` +
          `final=(${setup.ball.getPosition().x.toFixed(2)},${setup.ball.getPosition().y.toFixed(2)}) ` +
          `sensorState=${setup.leftHoop.state}`,
      );
      console.log(
        '      trail: ' +
          debugTrail
            .slice(0, 18)
            .map(([x, y]) => `(${x.toFixed(1)},${y.toFixed(1)})`)
            .join(' '),
      );
    }

    return {
      scored,
      releaseDistance,
      idealCharge,
      actualCharge,
      peakY,
      peakRise: peakY - originY,
      maxReach,
    };
  }

  console.log('SHOT SPREAD — ideal-charge accuracy + full-charge peak height');
  console.log(
    `config: power=${CONFIG.ragdoll.arm.shotPowerMin.toFixed(1)}-` +
      `${CONFIG.ragdoll.arm.shotPowerMax.toFixed(1)} m/s ` +
      `spread=${CONFIG.shotSpread.nearDeg.toFixed(1)}-${CONFIG.shotSpread.farDeg.toFixed(1)}deg\n`,
  );

  // ------------------------------------------------------------ accuracy (ideal charge)
  let failures = 0;
  for (const [caseIndex, testCase] of cases.entries()) {
    const results = Array.from({ length: attemptsPerCase }, (_, attemptIndex) =>
      runAttempt(caseIndex, attemptIndex, testCase.offset, 'ideal'),
    );
    const made = results.filter((result) => result.scored).length;
    const pct = (made / attemptsPerCase) * 100;
    const avgDistance =
      results.reduce((sum, result) => sum + result.releaseDistance, 0) / results.length;
    const avgCharge =
      results.reduce((sum, result) => sum + result.actualCharge, 0) / results.length;
    const delta = Math.abs(pct - testCase.targetPct);
    const ok = delta <= 10;
    if (!ok) failures += 1;
    console.log(
      `${testCase.label.padEnd(14)} ${pct.toFixed(0).padStart(3)}% (${made}/${attemptsPerCase}) ` +
        `target ~${testCase.targetPct}% ${ok ? 'OK' : 'OUT'} ` +
        `avgDist=${avgDistance.toFixed(2)}m idealCharge=${avgCharge.toFixed(2)}`,
    );
  }

  // ------------------------------------------------------------ full-charge peak (no spread)
  if (skipPeak) {
    setSpreadZero(zeroSpread);
    if (failures > 0) {
      process.exitCode = 1;
      console.error(`\nFAIL: ${failures} distance case(s) outside ±10 points.`);
    }
    await server.close();
    process.exit(process.exitCode ?? 0);
  }

  setSpreadZero(true);
  console.log('\nFULL CHARGE — peak height per distance (spread off)');
  const topY = CONFIG.world.height;
  for (const [caseIndex, testCase] of cases.entries()) {
    const result = runAttempt(caseIndex, 0, testCase.offset, 'full');
    const reachedTop = result.peakY >= topY - 1.0;
    const reachedRing = result.maxReach >= result.releaseDistance;
    console.log(
      `${testCase.label.padEnd(14)} peakY=${result.peakY.toFixed(2)}m ` +
        `rise=${result.peakRise.toFixed(2)}m ` +
        `ringDist=${result.releaseDistance.toFixed(2)}m reach=${result.maxReach.toFixed(2)}m ` +
        `top=${reachedTop ? 'YES' : 'no'} ring=${reachedRing ? 'YES' : 'no'}`,
    );
  }
  setSpreadZero(zeroSpread);
  console.log(`\nTop of canvas = ${topY.toFixed(1)}m (no extra roof).`);

  if (failures > 0) {
    process.exitCode = 1;
    console.error(`\nFAIL: ${failures} distance case(s) outside ±10 points.`);
  }
} finally {
  await server.close();
}
