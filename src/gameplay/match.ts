import { CONFIG, TeamId } from '../config';

export type MatchState = 'playing' | 'scored' | 'over' | 'golden';

/**
 * Aturan pertandingan (BLUEPRINT 7.1/7.2/7.4):
 * - timer 60 detik, skor 2/3 poin,
 * - skor -> jeda singkat lalu reset posisi,
 * - seri saat waktu habis -> Golden Basket (skor berikutnya menang).
 * Posisi fisik di-reset oleh Game saat `consumeResetDue()` true.
 */
export class Match {
  scoreA = 0;
  scoreB = 0;
  timeLeft: number = CONFIG.match.duration;
  state: MatchState = 'playing';
  lastScorer: TeamId | null = null;
  lastPoints = 0;
  winner: TeamId | null = null;

  private pauseTimer = 0;
  private pendingAfterPause: 'playing' | 'over' = 'playing';
  private resetDue = false;

  get active(): boolean {
    return this.state === 'playing' || this.state === 'golden';
  }

  reset(): void {
    this.scoreA = 0;
    this.scoreB = 0;
    this.timeLeft = CONFIG.match.duration;
    this.state = 'playing';
    this.lastScorer = null;
    this.lastPoints = 0;
    this.winner = null;
    this.pauseTimer = 0;
    this.pendingAfterPause = 'playing';
    this.resetDue = false;
  }

  tick(dt: number): void {
    if (this.state === 'scored') {
      this.pauseTimer -= dt;
      if (this.pauseTimer <= 0) {
        this.state = this.pendingAfterPause;
        this.resetDue = true;
      }
      return;
    }

    if (this.state !== 'playing') return;

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft > 0) return;

    if (this.scoreA === this.scoreB) {
      this.state = 'golden';
      this.resetDue = true;
    } else {
      this.state = 'over';
      this.winner = this.scoreA > this.scoreB ? 'a' : 'b';
    }
  }

  registerScore(team: TeamId, points: number): void {
    if (!this.active) return;

    const wasGolden = this.state === 'golden';

    if (team === 'a') this.scoreA += points;
    else this.scoreB += points;

    this.lastScorer = team;
    this.lastPoints = points;
    this.state = 'scored';
    this.pauseTimer = CONFIG.match.resetDelay;

    // Skor pada golden basket langsung mengakhiri pertandingan.
    this.pendingAfterPause = wasGolden ? 'over' : 'playing';
    if (wasGolden) this.winner = team;
  }

  /** Game memanggil ini setelah jeda skor/golden untuk reset posisi. */
  consumeResetDue(): boolean {
    if (!this.resetDue) return false;
    this.resetDue = false;
    return true;
  }
}
