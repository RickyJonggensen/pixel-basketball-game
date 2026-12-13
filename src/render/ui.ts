import { CONFIG, TeamId } from '../config';
import { MatchState } from '../gameplay/match';

export interface HudData {
  scoreA: number;
  scoreB: number;
  timeLeft: number;
  state: MatchState;
  lastScorer: TeamId | null;
  lastPoints: number;
  winner: TeamId | null;
  fps: number;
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
 * HUD pertandingan (Bahasa Inggris, target CrazyGames).
 * Skor besar di atas, timer di tengah, banner skor, overlay hasil.
 */
export function drawHud(ctx: CanvasRenderingContext2D, data: HudData): void {
  const W = CONFIG.canvas.width;
  const H = CONFIG.canvas.height;
  const margin = CONFIG.render.hudMargin;

  drawScoreboard(ctx, data, W);

  // FPS / debug kecil.
  if (CONFIG.render.showDebugHud) {
    ctx.font = CONFIG.render.hudFont;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = CONFIG.render.textMuted;
    ctx.fillText(`${Math.round(data.fps)} FPS`, W - margin, margin + 62);
    ctx.fillText(`state: ${data.state}`, W - margin, margin + 80);
  }

  drawBanner(ctx, data, W, H);
  drawControls(ctx, W, H, margin);

  if (data.state === 'over') drawResultOverlay(ctx, data, W, H);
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
    data.state === 'golden' ? 'OT' : formatTime(data.timeLeft),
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
    subtitle = 'Positions reset...';
    color = teamColor(data.lastScorer);
  } else if (data.state === 'golden') {
    title = 'GOLDEN BASKET';
    subtitle = 'Next score wins';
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
): void {
  ctx.textBaseline = 'bottom';
  ctx.font = CONFIG.render.hudSmallFont;
  ctx.fillStyle = CONFIG.render.textMuted;

  ctx.textAlign = 'left';
  ctx.fillText('P1  A / D move   W jump   S / Space arm', margin, height - margin);

  ctx.textAlign = 'right';
  ctx.fillText(
    'P2  Left / Right move   Up jump   Down / Enter arm',
    width - margin,
    height - margin,
  );

  // Petunjuk utama di bawah scoreboard agar tidak menutupi kaki pemain.
  ctx.textAlign = 'center';
  ctx.fillText(
    'Hold ARM near the ball to grab and charge - release to shoot    R restart',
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

  const title = data.winner ? 'FULL TIME' : 'TIME UP';
  ctx.font = CONFIG.render.overlayTitleFont;
  ctx.fillStyle = CONFIG.render.text;
  ctx.fillText(title, width / 2, height * 0.4);

  if (data.winner) {
    ctx.font = CONFIG.render.bannerFont;
    ctx.fillStyle = teamColor(data.winner);
    ctx.fillText(`${teamName(data.winner)} WINS!`, width / 2, height * 0.52);
  } else {
    ctx.font = CONFIG.render.bannerFont;
    ctx.fillStyle = CONFIG.render.chargeFill;
    ctx.fillText('DRAW', width / 2, height * 0.52);
  }

  ctx.font = CONFIG.render.overlayFont;
  ctx.fillStyle = CONFIG.render.textMuted;
  ctx.fillText(
    `${data.scoreA} - ${data.scoreB}     Press R to play again`,
    width / 2,
    height * 0.64,
  );
}
