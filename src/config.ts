/**
 * Semua angka tuning fisika/render ada di sini.
 * Jangan hardcode nilai baru di file lain; tambahkan ke CONFIG.
 */
export type TeamId = 'a' | 'b';

/**
 * Setengah-lebar goyangan arah tembakan (derajat) pada jarak dekat dan jauh.
 * Dipakai kurva smoothstep di CONFIG.shotSpread; fisika tetap menentukan masuk.
 */
export const SHOT_SPREAD_NEAR = 4.6;
export const SHOT_SPREAD_FAR = 13.5;

/**
 * Rentang kecepatan lemparan dari charge 0..1 (m/s).
 * Charge penuh di dekat ring harus bisa melambung sampai batas atas layar,
 * sedangkan dari tengah lapangan tetap cukup jauh untuk mencapai ring lawan.
 */
export const SHOT_POWER_MIN = 8.0;
export const SHOT_POWER_MAX = 19.5;

/**
 * Sensor skor sengaja lebih lebar dari lubang ring agar bola yang masuk
 * "nyaris" tetap dihitung. Diskala terhadap radius lubang (setengah jarak
 * antar tiang).
 */
export const RIM_SENSOR_WIDTH_SCALE = 1.4;

/**
 * Magnet ring: bola yang sedang turun dalam radius ini ditarik halus ke
 * pusat lubang. Bukan jaminan masuk; bola masih bisa memantul keluar.
 */
export const RIM_MAGNET_RADIUS = 1.5;
export const RIM_MAGNET_STRENGTH = 30;

/** Restitusi rendah: bola lebih sering "nyangkut/muter" lalu jatuh. */
export const RIM_RESTITUTION = 0.35;
export const BACKBOARD_RESTITUTION = 0.5;

/** Diameter bola ~0.72 dari celah dalam lubang ring (0.73 m vs 1.02 m). */
export const BALL_RADIUS_PX = 11;

/** Bot wajib sudah melepas tembakan dalam waktu ini saat memegang bola. */
export const BALL_MAX_SPEED = 35;
export const AI_SHOT_CLOCK = 2.5;

export const CONFIG = {
  canvas: {
    width: 960,
    height: 540,
  },
  physics: {
    /** 30 px = 1 m (BLUEPRINT Bagian 3). */
    pxPerMeter: 30,
    gravity: 10,
    fixedDt: 1 / 60,
    /** Jumlah substep fisika per fixed step agar tabrakan dinding & bola super cepat tidak tembus. */
    subSteps: 3,
    velocityIterations: 8,
    positionIterations: 3,
    /** Batas delta agar fisika tidak meledak saat tab kembali aktif. */
    maxFrameDelta: 0.25,
    maxStepsPerFrame: 10,
  },
  /** Penalti akurasi tembakan berbasis jarak (berlaku untuk pemain dan bot). */
  shotSpread: {
    nearDeg: SHOT_SPREAD_NEAR,
    farDeg: SHOT_SPREAD_FAR,
    /** Kurva halus: spread minimum di curveStart, maksimum di curveEnd (meter). */
    curveStart: 4.0,
    curveEnd: 22.0,
    /** Goyangan tenaga (fraksi kecepatan) per derajat goyangan arah. */
    powerPerDeg: 0.017,
    /** Batas atas agar tembakan jauh tetap mungkin masuk (bukan 0%). */
    maxDeg: 10,
    maxPower: 0.18,
    /** Charge tinggi mengurangi goyangan (tembakan penuh tetap layak). */
    fullChargeStart: 0.6,
    fullChargeScale: 0.7,
    /** Pengali goyangan dari keadaan fisik gerak yang sudah ada. */
    runFactor: 1.6,
    airFactor: 1.35,
    pushedFactor: 2.0,
    /** Kecepatan horizontal (m/s) yang dianggap dorongan keras. */
    pushSpeed: 6.0,
    /** Bot: kesulitan hanya mengubah besar goyangan. */
    difficultyScale: {
      easy: 1.7,
      normal: 1.0,
      hard: 0.5,
    },
  },
  ai: {
    /** Rentang tembakan fleksibel; tidak ada batas jarak yang memblokir. */
    shootMinDistance: 1.6,
    /** Target charge dihitung dari lintasan, lalu dibatasi rentang ini. */
    shootMinCharge: 0.05,
    shootMaxCharge: 1,
    /** Cegah grab/release berulang pada tick setelah tembakan. */
    shootCooldown: 1.0,
    /** Shot clock: pelepasan tembakan wajib terjadi dalam waktu ini (detik). */
    shotClock: AI_SHOT_CLOCK,
    /** Jeda singkat memegang bola sebelum tembakan normal (bukan desperation). */
    shotSetupTime: 0.5,
    /** Jarak torso ideal (meter) untuk tembakan normal; di luar ini tetap
     *  boleh menembak lewat shot clock, hanya akurasi yang turun. */
    idealMinDistance: 2.5,
    idealMaxDistance: 12.5,
    /** Torso berhenti di jarak ini dari ring lawan saat ATTACK. */
    attackHoldDistance: 3.5,
    /** Toleransi vertikal untuk mendeteksi lawan menghalangi jalur ke ring. */
    contestedLineToleranceY: 2.5,
    /** Kecepatan dorongan (m/s) yang membuat bot langsung menembak. */
    pushShotSpeed: 6.0,
    /** Perpindahan mendadak (meter) dari titik pegang awal yang dianggap
     *  "terdorong jauh" sehingga bot langsung melepas lob. */
    pushDistanceDelta: 3.0,
    /** Tambahan charge untuk lob tinggi saat terhalang/terdorong. */
    lobChargeBonus: 0.25,
    /** Saat terlalu dekat ring: mundur sedikit dan/atau lompat sambil menembak. */
    tooCloseBackoff: 1.2,
    tooCloseJumpChance: 0.5,
    easy: {
      reactionTime: 0.35,
      repositionSpeed: 3.2,
      mistakeChance: 0.25,
      reachRadius: 2.2,
    },
    normal: {
      reactionTime: 0.2,
      repositionSpeed: 4.2,
      mistakeChance: 0.1,
      reachRadius: 2.5,
    },
    hard: {
      reactionTime: 0.08,
      repositionSpeed: 4.8,
      mistakeChance: 0.02,
      reachRadius: 2.8,
    },
  },
  world: {
    width: 32, // 960 / 30
    height: 18, // 540 / 30
    wallThickness: 2.5,
    wallHeight: 40,
    wallFriction: 0.2,
    wallRestitution: 0.88,
  },
  /** Konfigurasi gerak jalan (tuning ujung ke tengah). */
  move: {
    maxSpeed: 4.5,
    accelTime: 0.4,
    decelTime: 0.15,
  },
  /** Collision filtering (BLUEPRINT 6.3). */
  collision: {
    categoryCharacter: 0x0001,
    categoryBall: 0x0002,
    categoryRim: 0x0004,
    categorySensor: 0x0008,
    categoryHoop: 0x0010,
    allCategories: 0xffff,
  },
  /** Dua tim: index group negatif berbeda => self-collision off per tim,
   *  tetapi tim A vs tim B tetap bertabrakan. */
  teams: {
    a: {
      name: 'BLUE',
      spawnX: 12.5,
      facing: 1,
      groupIndex: -1,
      palette: {
        head: '#f2c49b',
        torso: '#1f5fe0',
        upperArm: '#1749b0',
        lowerArm: '#1749b0',
        upperLeg: '#122a66',
        lowerLeg: '#122a66',
        stroke: '#0b1220',
      },
    },
    b: {
      name: 'RED',
      spawnX: 19.5,
      facing: -1,
      groupIndex: -2,
      palette: {
        head: '#f2c49b',
        torso: '#d92f2f',
        upperArm: '#a82020',
        lowerArm: '#a82020',
        upperLeg: '#5c1212',
        lowerLeg: '#5c1212',
        stroke: '#0b1220',
      },
    },
  },
  ragdoll: {
    spawnYOffset: 0.03,
    density: 1,
    friction: 0.5,
    restitution: 0,
    linearDamping: 0.05,
    angularDamping: 0.6,
    /** Ukuran setengah bagian tubuh dalam px (BLUEPRINT 6.1). */
    partSizesPx: {
      head: { halfWidth: 20, halfHeight: 20 },
      torso: { halfWidth: 22, halfHeight: 30 },
      upperArm: { halfWidth: 7, halfHeight: 14 },
      lowerArm: { halfWidth: 7, halfHeight: 13 },
      upperLeg: { halfWidth: 10, halfHeight: 15 },
      lowerLeg: { halfWidth: 9, halfHeight: 17 },
    },
    layout: {
      legOffsetX: 0.4,
      armOffsetX: 0.97,
      shoulderDropY: 0.2,
    },
    joints: {
      neckDeg: { lower: -35, upper: 35 },
      shoulderDeg: { lower: -170, upper: 170 },
      elbowDeg: { lower: 0, upper: 140 },
      hipDeg: { lower: -90, upper: 70 },
      kneeDeg: { lower: -120, upper: 0 },
      hipMaxTorque: 300,
      kneeMaxTorque: 300,
    },
    walk: {
      speed: 4.5,
      groundAccel: 24,
      airAccel: 8,
      cycleHz: 3.2,
      hipAmplitudeDeg: 16,
      kneeBendDeg: 24,
      stanceKneeDeg: 4,
      servoKp: 32,
      maxServoSpeed: 20,
      maxMoveAngleRad: 1.2,
    },
    jump: {
      speed: 8.5,
      /** Toleransi tetap boleh lompat sesaat setelah kaki lepas tanah. */
      coyoteTime: 0.12,
      /** Tekan lompat sedikit sebelum mendarat tetap diproses. */
      bufferTime: 0.15,
    },
    torso: {
      kp: 450,
      kd: 45,
      maxTorque: 1600,
      fallenAngleRad: 0.5,
      recoverKp: 1000,
    },
    head: {
      kp: 30,
      kd: 4,
      maxTorque: 20,
    },
    /** Aksi lengan / lempar (BLUEPRINT 6.4 + 7.3). */
    arm: {
      shoulderMotorSpeed: 12,
      elbowMotorSpeed: 9,
      shoulderMaxTorque: 900,
      elbowMaxTorque: 420,
      aimServoKp: 18,
      elbowBendDeg: 10,
      /** Jarak maksimum bola ke tangan untuk bisa diambil. */
      grabRadius: 2.4,
      /** Titik pegang bola relatif torso (meter, arah menghadap). */
      holdOffsetX: 1.3,
      holdOffsetY: 0.4,
      holdStiffness: 18,
      holdMaxSpeed: 18,
      holdAngularDamping: 0.9,
      /** Menahan arm lebih lama = lemparan lebih kuat (dibatasi). */
      chargeMaxTime: 0.7,
      /** Batas maksimum charge AI sebelum tembakan dipaksa lepas. */
      aiMaxChargeTime: 1.0,
      /** Kekuatan lemparan absolut dari charge 0..1 (bukan clamp ke lintasan). */
      shotPowerMin: SHOT_POWER_MIN,
      shotPowerMax: SHOT_POWER_MAX,
      /** Sudut masuk bola ke ring (derajat, di bawah horizontal). */
      entryAngleDeg: 60,
      throwSpin: -14,
      /** Bola tidak menabrak karakter sesaat setelah dilepas (hindari limb). */
      throwClearTime: 0.6,
      /** 0 = mati, 1 = koreksi penuh ke ring lawan. */
      assistEnabled: true,
      /** Fraksi goyangan yang dikoreksi aim assist (0..1). */
      assistRecovery: 0.55,
    },
  },
  ball: {
    radiusPx: BALL_RADIUS_PX,
    density: 1.1,
    friction: 0.25,
    restitution: 0.88,
    /** Damping udara kecil + batas kecepatan maksimum agar bola tenang dan tidak tembus dinding. */
    linearDamping: 0.15,
    angularDamping: 0.2,
    maxSpeed: BALL_MAX_SPEED,
    /** Jump ball di tengah lapangan. */
    spawnX: 16,
    spawnY: 9,
    /** Bola diam sekian detik tanpa pemain di dekatnya -> jump ball ulang. */
    stuckSpeed: 0.45,
    stuckTime: 3,
    stuckClearRadius: 2.6,
    palette: {
      fill: '#f08a24',
      seam: '#7a3b0e',
      stroke: '#0b1220',
    },
  },
  hoop: {
    /** Tinggi pusat ring dari lantai (meter). */
    rimHeight: 6,
    /** Jarak papan dari dinding samping. */
    backboardInset: 1.9,
    backboardThickness: 0.14,
    backboardHalfHeight: 1.1,
    /** Bagian papan yang berada di bawah garis ring. */
    backboardBelowRim: 0.45,
    /** Setengah lebar lubang ring. */
    rimRadius: 0.6,
    rimPostRadius: 0.09,
    /** Sensor skor atas/bawah (BLUEPRINT 7.3), lebih lebar dari lubang ring. */
    sensorWidthScale: RIM_SENSOR_WIDTH_SCALE,
    sensorHalfHeight: 0.18,
    sensorOffsetY: 0.6,
    /** Jendela waktu antara sensor atas dan bawah. */
    sensorWindow: 1.5,
    scoreCooldown: 0.5,
    netDepth: 0.55,
    netSegments: 4,
    backboardFriction: 0.2,
    backboardRestitution: BACKBOARD_RESTITUTION,
    rimFriction: 0.2,
    rimRestitution: RIM_RESTITUTION,
    /** Magnet ring: hanya aktif saat bola turun di dalam radius ini. */
    magnetRadius: RIM_MAGNET_RADIUS,
    magnetStrength: RIM_MAGNET_STRENGTH,
    palette: {
      backboard: '#d7dde8',
      backboardStroke: '#0b1220',
      support: '#8a95a6',
      rim: '#ff7a1a',
      rimStroke: '#0b1220',
      net: 'rgba(230, 237, 243, 0.8)',
    },
  },
  match: {
    duration: 60,
    /** Jeda setelah skor sebelum posisi di-reset (BLUEPRINT 7.4). */
    resetDelay: 1.2,
    /** Batas waktu Golden Basket. Tanpa skor -> hasil DRAW. */
    otMaxTime: 45,
    /** Anti-stuck OT: bola diam / pemain+bola menumpuk selama ini -> reset. */
    otStuckTime: 4,
    /** Radius torso kedua pemain (meter) yang dianggap menumpuk. */
    otPileRadius: 1.8,
    scoreNormal: 2,
    scoreLong: 3,
    /** Jarak lempar minimal (meter) untuk 3 poin. */
    threePointDistance: 7.5,
  },
  render: {
    background: '#0b0e14',
    gridLine: '#141b26',
    gridStep: 1,
    wallFill: '#2b3446',
    wallStroke: '#0e131b',
    text: '#e6edf3',
    textMuted: '#7d8a9c',
    hudFont: '14px monospace',
    titleFont: 'bold 16px monospace',
    hudScoreFont: 'bold 30px monospace',
    hudSmallFont: '11px monospace',
    hudLabelFont: 'bold 12px monospace',
    bannerFont: 'bold 28px monospace',
    bannerSubFont: '14px monospace',
    overlayTitleFont: 'bold 44px monospace',
    overlayFont: '16px monospace',
    lineWidth: 2,
    hudMargin: 12,
    showDebugHud: false,
    showSensors: false,
    panelFill: 'rgba(11, 14, 20, 0.85)',
    panelStroke: '#2b3446',
    overlayFill: 'rgba(5, 7, 12, 0.72)',
    scoreBlue: '#3d86ff',
    scoreRed: '#ff4b47',
    timer: '#e6edf3',
    chargeBack: 'rgba(5, 7, 12, 0.7)',
    chargeFill: '#ffd23f',
    sensorDebug: 'rgba(255, 255, 255, 0.18)',
  },
} as const;
