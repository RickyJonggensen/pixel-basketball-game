/**
 * Semua angka tuning fisika/render ada di sini.
 * Jangan hardcode nilai baru di file lain; tambahkan ke CONFIG.
 */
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
    velocityIterations: 8,
    positionIterations: 3,
    /** Batas delta agar fisika tidak meledak saat tab kembali aktif. */
    maxFrameDelta: 0.25,
    maxStepsPerFrame: 10,
  },
  world: {
    width: 32, // 960 / 30
    height: 18, // 540 / 30
    wallThickness: 0.5,
    wallFriction: 0.6,
    wallRestitution: 0.1,
  },
  ragdoll: {
    spawnX: 16,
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
      speed: 2.8,
      groundAccel: 10,
      airAccel: 6,
      cycleHz: 2.2,
      hipAmplitudeDeg: 14,
      kneeBendDeg: 22,
      stanceKneeDeg: 4,
      servoKp: 24,
      maxServoSpeed: 14,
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
    lineWidth: 2,
    hudMargin: 12,
    showDebugHud: true,
  },
} as const;
