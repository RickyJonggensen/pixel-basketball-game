import { CONFIG, TeamId } from '../config';
import { MatchState } from '../gameplay/match';
import { AIDifficulty, GameMode, SceneState } from '../gameplay/modes';

export interface HudData {
  scoreA: number;
  scoreB: number;
  timeLeft: number;
  otTimeLeft: number;
  state: MatchState;
  lastScorer: TeamId | null;
  lastPoints: number;
  isOwnGoal?: boolean;
  winner: TeamId | null;
  fps: number;
  scene: SceneState;
  mode: GameMode;
  difficulty: AIDifficulty;
  countdownValue: number;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function teamName(team: TeamId): string {
  return CONFIG.teams[team].name;
}

function teamColor(team: TeamId): string {
  return team === 'a' ? CONFIG.render.scoreBlue : CONFIG.render.scoreRed;
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

/**
 * HUD pertandingan dan Scene Manager (Menu, Countdown, Match, Result).
 */
export function drawHud(ctx: CanvasRenderingContext2D, data: HudData): void {
  const W = CONFIG.canvas.width;
  const H = CONFIG.canvas.height;
  const margin = CONFIG.render.hudMargin;

  if (data.scene === 'menu') {
    drawMenuOverlay(ctx, data, W, H);
    return;
  }

  if (data.scene === 'countdown') {
    drawScoreboard(ctx, data, W);
    drawCountdownOverlay(ctx, data, W, H);
    return;
  }

  drawScoreboard(ctx, data, W);

  if (CONFIG.render.showDebugHud) {
    ctx.font = CONFIG.render.hudFont;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = CONFIG.render.textMuted;
    ctx.fillText(`${Math.round(data.fps)} FPS`, W - margin, margin + 62);
    ctx.fillText(`state: ${data.state}`, W - margin, margin + 80);
  }

  drawBanner(ctx, data, W, H);
  drawControls(ctx, W, H, margin, data.mode);

  if (data.scene === 'result' || data.state === 'over') {
    drawResultOverlay(ctx, data, W, H);
  }
}

function drawMenuOverlay(
  ctx: CanvasRenderingContext2D,
  data: HudData,
  width: number,
  height: number,
): void {
  ctx.fillStyle = CONFIG.render.overlayFill;
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = CONFIG.render.overlayTitleFont;
  ctx.fillStyle = CONFIG.render.chargeFill;
  ctx.fillText('RAGDOLL HOOPS', width / 2, height * 0.24);

  ctx.font = CONFIG.render.overlayFont;
  ctx.fillStyle = CONFIG.render.text;
  ctx.fillText('2D Physics Basketball', width / 2, height * 0.32);

  const modeText = data.mode === 'vs_ai' ? '< MODE: 1P VS AI >' : '< MODE: 2 PLAYERS LOCAL >';
  const diffText = data.mode === 'vs_ai' ? `< DIFFICULTY: ${data.difficulty.toUpperCase()} >` : '';

  // Mode Box
  const boxW = 420;
  const boxH = 50;
  const boxX = (width - boxW) / 2;
  const modeY = height * 0.42;

  roundRect(ctx, boxX, modeY, boxW, boxH, 8);
  ctx.fillStyle = CONFIG.render.panelFill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = CONFIG.render.scoreBlue;
  ctx.stroke();

  ctx.font = CONFIG.render.titleFont;
  ctx.fillStyle = CONFIG.render.text;
  ctx.fillText(modeText, width / 2, modeY + boxH / 2);

  // Difficulty Box (jika VS AI)
  const diffY = height * 0.53;
  if (diffText) {
    roundRect(ctx, boxX, diffY, boxW, boxH, 8);
    ctx.fillStyle = CONFIG.render.panelFill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = CONFIG.render.scoreRed;
    ctx.stroke();

    ctx.font = CONFIG.render.titleFont;
    ctx.fillStyle = CONFIG.render.chargeFill;
    ctx.fillText(diffText, width / 2, diffY + boxH / 2);
  }

  ctx.font = CONFIG.render.overlayFont;
  ctx.fillStyle = CONFIG.render.textMuted;
  ctx.fillText('Use Arrow Keys / Click boxes to change Mode & Difficulty', width / 2, height * 0.68);

  ctx.font = 'bold 16px monospace';
  ctx.fillStyle = CONFIG.render.chargeFill;
  ctx.fillText('Press Enter or Space to START', width / 2, height * 0.77);
}

function drawCountdownOverlay(
  ctx: CanvasRenderingContext2D,
  data: HudData,
  width: number,
  height: number,
): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = 'bold 72px monospace';
  ctx.fillStyle = CONFIG.render.chargeFill;
  ctx.fillText(String(data.countdownValue), width / 2, height / 2);
}

function drawScoreboard(
  ctx: CanvasRenderingContext2D,
  data: HudData,
  width: number,
): void {
  const panelWidth = 112;
  const timerWidth = 140;
  const gap = 8;
  const height = 58;
  const total = panelWidth * 2 + timerWidth + gap * 2;
  const startX = (width - total) / 2;
  const y = 10;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const drawTeamPanel = (x: number, team: TeamId, score: number): void => {
    roundRect(ctx, x, y, panelWidth, height, 6);
    ctx.fillStyle = CONFIG.render.panelFill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = teamColor(team);
    ctx.stroke();

    ctx.font = CONFIG.render.hudLabelFont;
    ctx.fillStyle = teamColor(team);
    ctx.fillText(teamName(team), x + panelWidth / 2, y + 16);

    ctx.font = CONFIG.render.hudScoreFont;
    ctx.fillStyle = CONFIG.render.text;
    ctx.fillText(String(score), x + panelWidth / 2, y + 39);
  };

  drawTeamPanel(startX, 'a', data.scoreA);
  drawTeamPanel(startX + panelWidth + gap + timerWidth + gap, 'b', data.scoreB);

  const timerX = startX + panelWidth + gap;
  roundRect(ctx, timerX, y, timerWidth, height, 6);
  ctx.fillStyle = CONFIG.render.panelFill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = CONFIG.render.panelStroke;
  ctx.stroke();

  ctx.font = CONFIG.render.hudLabelFont;
  ctx.fillStyle = CONFIG.render.textMuted;
  ctx.fillText(
    data.state === 'golden' ? 'GOLDEN BASKET' : 'TIME',
    timerX + timerWidth / 2,
    y + 15,
  );

  ctx.font = CONFIG.render.hudScoreFont;
  ctx.fillStyle = data.state === 'golden' ? CONFIG.render.chargeFill : CONFIG.render.timer;
  ctx.fillText(
    data.state === 'golden' ? `OT ${formatTime(data.otTimeLeft)}` : formatTime(data.timeLeft),
    timerX + timerWidth / 2,
    y + 39,
  );
}

function drawBanner(
  ctx: CanvasRenderingContext2D,
  data: HudData,
  width: number,
  height: number,
): void {
  let title = '';
  let subtitle = '';
  let color: string = CONFIG.render.text;

  if (data.state === 'scored' && data.lastScorer) {
    title = `${teamName(data.lastScorer)} SCORES  +${data.lastPoints}`;
    subtitle = data.isOwnGoal ? 'OWN GOAL!' : 'Positions reset...';
    color = teamColor(data.lastScorer);
  } else if (data.state === 'golden') {
    title = 'GOLDEN BASKET';
    subtitle = `First score wins · ${formatTime(data.otTimeLeft)} left`;
    color = CONFIG.render.chargeFill;
  }

  if (!title) return;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = CONFIG.render.bannerFont;
  const titleWidth = ctx.measureText(title).width;
  ctx.font = CONFIG.render.bannerSubFont;
  const subtitleWidth = ctx.measureText(subtitle).width;
  const panelWidth = Math.max(titleWidth, subtitleWidth) + 48;
  const panelHeight = 74;
  const x = (width - panelWidth) / 2;
  const y = height * 0.26;

  roundRect(ctx, x, y, panelWidth, panelHeight, 8);
  ctx.fillStyle = CONFIG.render.panelFill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();

  ctx.font = CONFIG.render.bannerFont;
  ctx.fillStyle = color;
  ctx.fillText(title, width / 2, y + 28);

  ctx.font = CONFIG.render.bannerSubFont;
  ctx.fillStyle = CONFIG.render.textMuted;
  ctx.fillText(subtitle, width / 2, y + 54);
}

function drawControls(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  margin: number,
  mode: GameMode,
): void {
  ctx.textBaseline = 'bottom';
  ctx.font = CONFIG.render.hudSmallFont;
  ctx.fillStyle = CONFIG.render.textMuted;

  ctx.textAlign = 'left';
  ctx.fillText('P1  A / D move   W jump   S / Space arm', margin, height - margin);

  ctx.textAlign = 'right';
  const p2Text = mode === 'vs_ai' ? 'CPU (AI Active)' : 'P2  Left / Right move   Up jump   Down / Enter arm';
  ctx.fillText(p2Text, width - margin, height - margin);

  ctx.textAlign = 'center';
  ctx.fillText(
    'Hold ARM near the ball to grab and charge - release to shoot    R menu/restart',
    width / 2,
    margin + 76,
  );
}

function drawResultOverlay(
  ctx: CanvasRenderingContext2D,
  data: HudData,
  width: number,
  height: number,
): void {
  ctx.fillStyle = CONFIG.render.overlayFill;
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const title = data.winner ? 'FULL TIME' : 'OVERTIME OVER';
  ctx.font = CONFIG.render.overlayTitleFont;
  ctx.fillStyle = CONFIG.render.text;
  ctx.fillText(title, width / 2, height * 0.38);

  if (data.winner) {
    ctx.font = CONFIG.render.bannerFont;
    ctx.fillStyle = teamColor(data.winner);
    ctx.fillText(`${teamName(data.winner)} WINS!`, width / 2, height * 0.5);
  } else {
    ctx.font = CONFIG.render.bannerFont;
    ctx.fillStyle = CONFIG.render.chargeFill;
    ctx.fillText('DRAW', width / 2, height * 0.5);

    ctx.font = CONFIG.render.overlayFont;
    ctx.fillStyle = CONFIG.render.textMuted;
    ctx.fillText('No score in overtime', width / 2, height * 0.59);
  }

  ctx.font = CONFIG.render.overlayFont;
  ctx.fillStyle = CONFIG.render.textMuted;
  ctx.fillText(`${data.scoreA} - ${data.scoreB}`, width / 2, height * 0.67);
  ctx.fillText(
    'Press Jump / Enter to Play Again    R = Menu',
    width / 2,
    height * 0.75,
  );
}
