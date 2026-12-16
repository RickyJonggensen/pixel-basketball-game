import { CONFIG } from '../config';

export interface OvertimeSnapshot {
  ballHeld: boolean;
  ballSpeed: number;
  ball: { x: number; y: number };
  /** Posisi torso kedua pemain. */
  torsos: readonly { x: number; y: number }[];
}

export type OvertimeStuckKind = 'still' | 'pile' | null;

/**
 * Klasifikasi anti-stuck Golden Basket:
 * - 'pile': kedua pemain berdekatan dan bola menempel di antara mereka.
 * - 'still': bola bebas dan hampir diam (mis. tersangkut di ring/papan).
 * - null: kondisi normal.
 * Timer dan aksi reset dilakukan oleh Game; fungsi ini hanya menilai sampel.
 */
export function classifyOvertimeStuck(snapshot: OvertimeSnapshot): OvertimeStuckKind {
  if (snapshot.ballHeld) return null;

  const [first, second] = snapshot.torsos;
  if (first && second) {
    const playersClose =
      Math.hypot(first.x - second.x, first.y - second.y) < CONFIG.match.otPileRadius;
    const ballNearFirst =
      Math.hypot(snapshot.ball.x - first.x, snapshot.ball.y - first.y) <
      CONFIG.ball.stuckClearRadius;
    const ballNearSecond =
      Math.hypot(snapshot.ball.x - second.x, snapshot.ball.y - second.y) <
      CONFIG.ball.stuckClearRadius;
    if (playersClose && ballNearFirst && ballNearSecond) return 'pile';
  }

  if (snapshot.ballSpeed < CONFIG.ball.stuckSpeed) return 'still';
  return null;
}
