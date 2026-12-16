import { createServer } from 'vite';

/**
 * Headless diagnosis/perbaikan Golden Basket (overtime).
 *
 * Skenario:
 *  A. Skor seri saat waktu habis -> golden; biarkan tanpa skor selama
 *     durasi OT + margin -> harus berakhir DRAW (sebelum fix: macet selamanya).
 *  B. Skor biasa di golden lewat sensor ring -> match harus selesai,
 *     pemenang = tim pencetak, skor tidak dobel.
 *  C. Gol bunuh diri di golden -> match selesai, pemenang = tim lawan
 *     pemilik ring, banner OWN GOAL.
 *
 * Usage: node scripts/ot-diagnose.mjs
 */

globalThis.window = { __aiDebug: false };

const server = await createServer({
  root: process.cwd(),
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true },
});

const dt = 1 / 60;

function emulateGameStep(match, tickDt, onReset) {
  // Cermin dari Game.step() untuk transisi match.
  if (match.state === 'over') return 'result';
  if (match.state === 'scored') {
    match.tick(tickDt);
    if (match.consumeResetDue()) onReset();
    return 'scored-pause';
  }
  match.tick(tickDt);
  if (match.consumeResetDue()) onReset();
  return match.state;
}

try {
  const [
    { CONFIG },
    { Match },
    { Ball },
    { Hoop },
    { PhysicsWorld },
    { classifyOvertimeStuck },
  ] = await Promise.all([
    server.ssrLoadModule('/src/config.ts'),
    server.ssrLoadModule('/src/gameplay/match.ts'),
    server.ssrLoadModule('/src/physics/ball.ts'),
    server.ssrLoadModule('/src/physics/hoop.ts'),
    server.ssrLoadModule('/src/physics/world.ts'),
    server.ssrLoadModule('/src/gameplay/overtime.ts'),
  ]);

  const otMaxTime = CONFIG.match.otMaxTime ?? null;
  console.log('GOLDEN BASKET DIAGNOSIS');
  console.log(
    `config: duration=${CONFIG.match.duration}s resetDelay=${CONFIG.match.resetDelay}s ` +
      `otMaxTime=${otMaxTime ?? 'MISSING'} otStuckTime=${CONFIG.match.otStuckTime}s\n`,
  );

  // ---------------------------------------------------- anti-stuck classifier
  {
    const torsosFar = [
      { x: 12.5, y: 1.5 },
      { x: 19.5, y: 1.5 },
    ];
    const torsosPile = [
      { x: 15.6, y: 1.5 },
      { x: 16.4, y: 1.5 },
    ];
    const samples = [
      ['held ball', { ballHeld: true, ballSpeed: 0, ball: { x: 16, y: 1 }, torsos: torsosPile }],
      ['still ball', { ballHeld: false, ballSpeed: 0.1, ball: { x: 16, y: 1 }, torsos: torsosFar }],
      ['moving ball', { ballHeld: false, ballSpeed: 5, ball: { x: 16, y: 1 }, torsos: torsosFar }],
      ['player+ball pile', { ballHeld: false, ballSpeed: 0.1, ball: { x: 16, y: 1.2 }, torsos: torsosPile }],
    ];
    const expected = [null, 'still', null, 'pile'];
    let ok = true;
    console.log('[S] Overtime anti-stuck classifier');
    samples.forEach(([label, sample], index) => {
      const actual = classifyOvertimeStuck(sample);
      const pass = actual === expected[index];
      if (!pass) ok = false;
      console.log(`    ${label.padEnd(18)} -> ${String(actual).padEnd(6)} ${pass ? 'OK' : 'FAIL'}`);
    });
    if (!ok) process.exitCode = 1;
    console.log('');
  }

  // ---------------------------------------------------------------- scenario A
  {
    const match = new Match();
    match.scoreA = 6;
    match.scoreB = 6;
    let resets = 0;
    const onReset = () => {
      resets += 1;
    };

    let elapsed = 0;
    while (match.state === 'playing' && elapsed < CONFIG.match.duration + 2) {
      emulateGameStep(match, dt, onReset);
      elapsed += dt;
    }

    console.log('[A] Regulation tie -> OT');
    console.log(
      `    after ${elapsed.toFixed(2)}s: state=${match.state} timeLeft=${match.timeLeft.toFixed(2)} ` +
        `otTimeLeft=${match.otTimeLeft?.toFixed(2) ?? 'n/a'} resets=${resets}`,
    );

    // Biarkan OT berjalan tanpa skor. Sebelum fix tidak ada jalur keluar.
    let otElapsed = 0;
    const otLimit = (otMaxTime ?? 45) + 5;
    while (match.state !== 'over' && otElapsed < otLimit) {
      emulateGameStep(match, dt, onReset);
      otElapsed += dt;
    }

    const ended = match.state === 'over';
    console.log(
      `    OT no-score for ${otElapsed.toFixed(2)}s: state=${match.state} ` +
        `otTimeLeft=${match.otTimeLeft?.toFixed(2) ?? 'n/a'} winner=${match.winner ?? 'null'}`,
    );
    console.log(
      ended
        ? `    OK: OT timeout -> ${match.winner === null ? 'DRAW' : match.winner}`
        : '    BUG: OT never ends without a score (no OT clock / tick returns early)',
    );
    console.log('');
  }

  // ---------------------------------------------------------------- scenario B
  async function goldenScoreCase({ label, hoopSide, throwerTeam, expectWinner, expectOwnGoal }) {
    const physics = new PhysicsWorld();
    const ball = new Ball(physics.world);
    const hoop = new Hoop(physics.world, hoopSide);
    const match = new Match();
    match.scoreA = 4;
    match.scoreB = 4;
    let resets = 0;

    // Capai golden dengan jalan waktu normal.
    let elapsed = 0;
    while (match.state === 'playing' && elapsed < CONFIG.match.duration + 2) {
      emulateGameStep(match, dt, () => {
        resets += 1;
      });
      elapsed += dt;
    }

    // Jatuhkan bola melewati sensor atas lalu bawah.
    ball.recordThrow(throwerTeam);
    ball.body.setTransform(
      { x: hoop.rimCenter.x, y: hoop.rimCenter.y + CONFIG.hoop.sensorOffsetY + 1.0 },
      0,
    );
    ball.body.setLinearVelocity({ x: 0, y: -2.0 });
    ball.body.setAwake(true);

    let sensorScored = false;
    for (let step = 0; step < Math.ceil(3 / dt); step += 1) {
      ball.update(dt);
      physics.step();
      hoop.update(dt);
      if (hoop.consumeScore()) {
        sensorScored = true;
        break;
      }
    }

    const sensorDebug =
      `state=${hoop.state} upper=${hoop.upperTouching} lower=${hoop.lowerTouching} ` +
      `pending=${hoop.pendingScore}`;

    const beforeA = match.scoreA;
    const beforeB = match.scoreB;
    if (sensorScored) {
      // Cermin Game.handleScore(): tim pemberi poin = hoop.scoringTeam.
      const awardingTeam = hoop.scoringTeam;
      const isOwnGoal = throwerTeam !== awardingTeam;
      match.registerScore(awardingTeam, CONFIG.match.scoreNormal, isOwnGoal);
      // Sentuhan kedua tidak boleh menambah skor (double count).
      match.registerScore(awardingTeam, CONFIG.match.scoreNormal, isOwnGoal);
    }

    // Jalankan pause skor + transisi ke hasil.
    let afterScore = 0;
    let scene = 'match';
    while (scene !== 'result' && afterScore < CONFIG.match.resetDelay + 1) {
      scene = emulateGameStep(match, dt, () => {
        resets += 1;
      });
      afterScore += dt;
    }

    const doubled = match.scoreA - beforeA + (match.scoreB - beforeB) !== CONFIG.match.scoreNormal;
    const winnerOk = match.winner === expectWinner;
    const ownGoalOk = match.isOwnGoal === expectOwnGoal;
    const passed = sensorScored && scene === 'result' && winnerOk && ownGoalOk && !doubled;

    console.log(`[${label}] Golden basket score`);
    console.log(`    sensor: scored=${sensorScored} (${sensorDebug})`);
    console.log(
      `    after score: state=${match.state} scene=${scene} score=${match.scoreA}-${match.scoreB} ` +
        `winner=${match.winner ?? 'null'} ownGoal=${match.isOwnGoal} resets=${resets}`,
    );
    console.log(
      `    ${passed ? 'OK' : 'FAIL'}: scene=result, winner=${expectWinner}, ` +
        `ownGoal=${expectOwnGoal}, doubleCount=${doubled}`,
    );
    console.log('');
    return passed;
  }

  const caseBOk = await goldenScoreCase({
    label: 'B left hoop / thrower b',
    hoopSide: 'left',
    throwerTeam: 'b',
    expectWinner: 'b',
    expectOwnGoal: false,
  });
  const caseCOk = await goldenScoreCase({
    label: 'C left hoop / thrower a',
    hoopSide: 'left',
    throwerTeam: 'a',
    expectWinner: 'b',
    expectOwnGoal: true,
  });

  // ---------------------------------------------------------------- scenario D
  // Ring kanan diuji terpisah: skor lawan di ring kanan juga sah.
  const caseDOk = await goldenScoreCase({
    label: 'D right hoop / thrower a',
    hoopSide: 'right',
    throwerTeam: 'a',
    expectWinner: 'a',
    expectOwnGoal: false,
  });

  if (!caseBOk || !caseCOk || !caseDOk) process.exitCode = 1;
} finally {
  await server.close();
}
