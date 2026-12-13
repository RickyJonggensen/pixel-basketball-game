/**
 * Fase 1 — semua angka tuning fisika/render ada di sini.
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
  box: {
    halfWidth: 0.6,
    halfHeight: 0.6,
    density: 1,
    friction: 0.35,
    restitution: 0.15,
    linearDamping: 0.1,
    angularDamping: 0.8,
    moveSpeed: 7,
    moveAccel: 40,
    jumpSpeed: 6.5,
    spawnX: 16,
    spawnY: 12,
  },
  render: {
    background: '#0b0e14',
    gridLine: '#141b26',
    gridStep: 1,
    wallFill: '#2b3446',
    wallStroke: '#0e131b',
    boxFill: '#f5a524',
    boxStroke: '#1b1206',
    text: '#e6edf3',
    textMuted: '#7d8a9c',
    hudFont: '14px monospace',
    titleFont: 'bold 16px monospace',
    lineWidth: 2,
    hudMargin: 12,
  },
} as const;
