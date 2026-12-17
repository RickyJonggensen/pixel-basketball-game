/**
 * Semua angka tuning fisika/render ada di sini.
 * Jangan hardcode nilai baru di file lain; tambahkan ke CONFIG.
 */
export type TeamId = 'a' | 'b';

/**
 * Sensor skor sengaja lebih lebar dari lubang ring agar bola yang masuk
 * "nyaris" tetap dihitung. Diskala terhadap radius lubang (setengah jarak
 * antar tiang).
 */
export const RIM_SENSOR_WIDTH_SCALE = 1.5;

/**
 * Magnet ring: bola yang sedang turun dalam radius ini ditarik halus ke
 * pusat lubang. Bukan jaminan masuk; bola masih bisa memantul keluar.
 */
export const RIM_MAGNET_RADIUS = 3.2;
export const RIM_MAGNET_STRENGTH = 42;

/** Restitusi rendah: bola lebih sering "nyangkut/muter" lalu jatuh. */
export const RIM_RESTITUTION = 0.35;
export const BACKBOARD_RESTITUTION = 0.5;

/** Diameter bola ~0.72 dari celah dalam lubang ring (0.73 m vs 1.02 m). */
export const BALL_RADIUS_PX = 11;

/** Batas atas kecepatan bola agar tidak tembus dinding. */
export const BALL_MAX_SPEED = 35;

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
  ai: {
    /** State machine disederhanakan: CHASE_BALL, POSITION, ATTACK, RECOVER. */
    easy: {
      moveSpeedScale: 0.95,
      reactionTime: 0.3,
      mistakeProbability: 0.2,
      jumpProbability: 0.35,
      attackDistance: 3.0,
      positionDistance: 3.0,
    },
    normal: {
      moveSpeedScale: 1.0,
      reactionTime: 0.18,
      mistakeProbability: 0.12,
      jumpProbability: 0.65,
      attackDistance: 3.2,
      positionDistance: 3.0,
    },
    hard: {
      moveSpeedScale: 1.03,
      reactionTime: 0.06,
      mistakeProbability: 0.02,
      jumpProbability: 0.85,
      attackDistance: 3.5,
      positionDistance: 3.0,
    },
    /** Tuning bersama untuk pergerakan dan keputusan AI. */
    tuning: {
      mistakeResetMin: 0.5,
      mistakeResetMax: 1.5,
      mistakeOffset: 1.2,
      moveDeadzone: 0.15,
      sideTolerance: 0.25,
      attackRunAhead: 2.5,
      approachOffset: 1.5,
      /** Jarak ideal titik kontak dari ring lawan (dx tembakan midfield). */
      idealContactDistance: 13.3,
      /** Bola lebih dekat ke ring lawan dari titik ideal sebesar ini -> bot menunggu di zona ideal. */
      campMargin: 2.5,
      /** Titik tunggu bot saat camp: idealX digeser menjauh dari ring agar bola rebound melintas di depan bot. */
      campWaitOffset: 3.5,
      /** Jarak aman bot dari bola saat menunggu bola turun (di sisi belakang bola). */
      highBallWaitOffset: 5.0,
      jumpCooldown: 0.5,
      clearJumpDistance: 1.8,
      lowBallMaxHeight: 1.5,
      /** Ketinggian energi bola (y + vy^2/2g) di atas ini: bot menunggu di sisi lapangan. */
      attackBallHeight: 1.2,
      /** Batas aman targetX AI dari dinding (m). */
      targetMinX: 0.8,
      /** Tanpa kick selama ini (s) + dekat bola = lompat untuk memecah kebuntuan. */
      noKickJumpTime: 3.0,
      /** Jarak maksimum bola untuk lompatan anti-buntu. */
      stuckKickDistance: 2.5,
      positionTriggerScale: 2.0,
      /** Bot tidak mengejar melewati garis aman ini di depan ring sendiri. */
      ownCornerMargin: 2.5,
      /** Jarak retreat dari bola di pojok belakang papan sendiri (> stuckClearRadius). */
      cornerRetreat: 2.8,
    },
    /** Anti-stuck watchdog */
    stuckCheckInterval: 1.0,
    stuckDistanceThreshold: 0.4,
    stuckRecoverDuration: 0.8,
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
    /** Aksi lengan (BLUEPRINT 6.4): ayun otomatis ke arah bola saat dekat. */
    arm: {
      shoulderMotorSpeed: 12,
      elbowMotorSpeed: 9,
      shoulderMaxTorque: 900,
      elbowMaxTorque: 420,
      aimServoKp: 18,
      elbowBendDeg: 10,
      /** Jarak torso ke bola agar lengan mulai berayun otomatis (meter). */
      autoSwingRadius: 5,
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
    /** Jarak tendang minimal (meter) untuk 3 poin. */
    threePointDistance: 7.5,
  },
  /**
   * Mekanik tendang otomatis berbasis kecepatan (menggantikan charge & genggam).
   * Saat bola menyentuh bagian tubuh pemain, kecepatan bola mengikuti
   * HIT_BASE_SPEED + HIT_SPEED_GAIN * |vx pemain| lalu sudut elevasi
   * diinterpolasi dari lambat ke cepat; arah dibias ke ring lawan.
   */
  hit: {
    /** Kecepatan dasar (m/s), tetap ada meski pemain diam. */
    baseSpeed: 15.16,
    /** Tambahan kecepatan per kecepatan horizontal pemain (m/s). */
    speedGain: 0.2,
    /** Elevasi (derajat) saat lari lambat. */
    angleSlowMin: 55,
    angleSlowMax: 58,
    /** Elevasi (derajat) saat lari cepat. */
    angleFastMin: 60,
    angleFastMax: 63,
    /** Bias arah horizontal ke ring lawan (0 = normal kontak, 1 = selalu ke ring). */
    hoopBias: 0.6,
    /** Jitter acak elevasi (derajat). */
    jitterDeg: 0.3,
    /** Jarak bola didorong keluar dari titik kontak saat ditendang (m),
     * agar impuls solver tidak mendeviasikan lintasan tendangan. */
    kickSeparation: 0.08,
    /** Bola kebal tabrakan karakter sesaat setelah ditendang agar tidak memantul ke tubuh penendang. */
    kickImmunityTime: 0.4,
    /** Bonus elevasi (derajat) jika pemain di udara saat kena bola. */
    airBonusDeg: 2.0,
    /** Batas aman elevasi (derajat). */
    minElevationDeg: 5,
    maxElevationDeg: 85,
    /** Putaran visual bola saat ditendang (rad/s). */
    spin: 14,
    /** Cooldown seragam untuk semua pemain (detik). */
    cooldownPerPlayer: 0.25,
    /** Pengali max speed pemain untuk skala penuh sudut lambat -> cepat. */
    speedScalingMax: 1.5,
    /** Kekuatan per bagian tubuh (lengan/kaki full power, torso/kepala lebih lemah). */
    bodyPower: {
      upperArmL: 1.0,
      upperArmR: 1.0,
      lowerArmL: 1.0,
      lowerArmR: 1.0,
      upperLegL: 1.0,
      upperLegR: 1.0,
      lowerLegL: 1.0,
      lowerLegR: 1.0,
      torso: 0.7,
      head: 0.7,
    },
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
    accent: '#ffd23f',
    sensorDebug: 'rgba(255, 255, 255, 0.18)',
  },
} as const;
