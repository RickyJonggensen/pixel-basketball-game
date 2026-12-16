import { Body, Circle, Polygon, World } from 'planck';
import { CONFIG } from '../config';
import { Hoop } from '../physics/hoop';
import { RagdollPartName } from '../physics/ragdoll';
import { HudData, drawHud } from './ui';

export interface BodyView {
  x: number;
  y: number;
  angle: number;
}

export interface RagdollRenderPart {
  name: RagdollPartName;
  body: Body;
  color: string;
  view: BodyView;
}

export interface PlayerRender {
  parts: readonly RagdollRenderPart[];
  /** 0..1 power charge saat memegang bola. */
  charge: number;
  facing: number;
}

export interface RenderState {
  world: World;
  players: readonly PlayerRender[];
  ballView: BodyView;
  hoops: readonly Hoop[];
  hud: HudData;
  showSensors: boolean;
  time: number;
}

interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * Renderer Canvas 2D: background, papan/ring, ragdoll, bola, jaring, HUD.
 * Resolusi internal tetap 960x540 (letterbox via CSS), tanpa smoothing.
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly canvas: HTMLCanvasElement;

  private readonly onWindowResize = (): void => this.fitToWindow();

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is not available');

    this.canvas = canvas;
    this.ctx = ctx;

    canvas.width = CONFIG.canvas.width;
    canvas.height = CONFIG.canvas.height;
    canvas.style.imageRendering = 'pixelated';
    ctx.imageSmoothingEnabled = false;

    window.addEventListener('resize', this.onWindowResize);
    this.fitToWindow();
  }

  render(state: RenderState): void {
    const ctx = this.ctx;

    ctx.fillStyle = CONFIG.render.background;
    ctx.fillRect(0, 0, CONFIG.canvas.width, CONFIG.canvas.height);

    this.drawGrid();
    this.drawCourtBorder();

    ctx.lineWidth = CONFIG.render.lineWidth;
    ctx.lineJoin = 'round';

    const dynamicBodies = new Set<Body>();
    for (const player of state.players) {
      for (const part of player.parts) dynamicBodies.add(part.body);
    }

    // Static bodies selain hoop (yang digambar manual di bawah).
    for (let body = state.world.getBodyList(); body; body = body.getNext()) {
      if (dynamicBodies.has(body)) continue;
      const userData = body.getUserData() as { kind?: string } | undefined;
      if (userData?.kind === 'hoop' || userData?.kind === 'sensor' || userData?.kind === 'ball') {
        continue;
      }
      this.drawBody(body);
    }

    if (state.showSensors) {
      for (const hoop of state.hoops) this.drawSensors(hoop);
    }

    for (const hoop of state.hoops) this.drawHoopBack(hoop);

    for (const player of state.players) {
      for (const part of player.parts) this.drawPart(part, player.facing);
    }

    this.drawBall(state.ballView);

    for (const hoop of state.hoops) this.drawNet(hoop, state.time);

    for (const player of state.players) this.drawCharge(player);

    drawHud(ctx, state.hud);
  }

  private fitToWindow(): void {
    const scale = Math.min(
      window.innerWidth / CONFIG.canvas.width,
      window.innerHeight / CONFIG.canvas.height,
    );
    this.canvas.style.width = `${Math.floor(CONFIG.canvas.width * scale)}px`;
    this.canvas.style.height = `${Math.floor(CONFIG.canvas.height * scale)}px`;
  }

  private toScreen(x: number, y: number): ScreenPoint {
    return {
      x: x * CONFIG.physics.pxPerMeter,
      y: CONFIG.canvas.height - y * CONFIG.physics.pxPerMeter,
    };
  }

  private drawGrid(): void {
    const ctx = this.ctx;
    const { width, height } = CONFIG.world;

    ctx.strokeStyle = CONFIG.render.gridLine;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let x = 0; x <= width; x += CONFIG.render.gridStep) {
      const sx = x * CONFIG.physics.pxPerMeter;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, CONFIG.canvas.height);
    }
    for (let y = 0; y <= height; y += CONFIG.render.gridStep) {
      const sy = CONFIG.canvas.height - y * CONFIG.physics.pxPerMeter;
      ctx.moveTo(0, sy);
      ctx.lineTo(CONFIG.canvas.width, sy);
    }

    ctx.stroke();
  }

  private drawCourtBorder(): void {
    const ctx = this.ctx;
    ctx.strokeStyle = CONFIG.render.wallFill;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, CONFIG.canvas.width - 2, CONFIG.canvas.height - 2);
  }

  private drawBody(body: Body): void {
    this.drawShape(body, CONFIG.render.wallFill, CONFIG.render.wallStroke, (x, y) => {
      const point = body.getWorldPoint({ x, y });
      return this.toScreen(point.x, point.y);
    });
  }

  private drawPart(part: RagdollRenderPart, facing: number): void {
    const { view } = part;
    const cos = Math.cos(view.angle);
    const sin = Math.sin(view.angle);

    const project = (x: number, y: number): ScreenPoint =>
      this.toScreen(view.x + cos * x - sin * y, view.y + sin * x + cos * y);

    this.drawShape(part.body, part.color, CONFIG.teams.a.palette.stroke, project);

    // Penanda arah hadap kecil di kepala (placeholder sampai sprite Fase 5).
    if (part.name === 'head') {
      const ctx = this.ctx;
      const eye = project(facing * 0.22, 0.06);
      ctx.fillStyle = CONFIG.teams.a.palette.stroke;
      ctx.fillRect(eye.x - 2, eye.y - 2, 4, 4);
    }
  }

  private drawShape(
    body: Body,
    fill: string,
    stroke: string,
    project: (x: number, y: number) => ScreenPoint,
  ): void {
    const ctx = this.ctx;

    for (let fixture = body.getFixtureList(); fixture; fixture = fixture.getNext()) {
      const shape = fixture.getShape();

      ctx.beginPath();

      if (shape instanceof Polygon) {
        // planck 1.5 tidak mengekspos getVertexCount(); pakai field internal
        // yang stabil dipakai debug renderer.
        for (let i = 0; i < shape.m_count; i++) {
          const vertex = shape.m_vertices[i];
          const point = project(vertex.x, vertex.y);
          if (i === 0) ctx.moveTo(point.x, point.y);
          else ctx.lineTo(point.x, point.y);
        }
        ctx.closePath();
      } else if (shape instanceof Circle) {
        const center = shape.getCenter();
        const point = project(center.x, center.y);
        const radius = shape.getRadius() * CONFIG.physics.pxPerMeter;
        ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      } else {
        continue;
      }

      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  private drawHoopBack(hoop: Hoop): void {
    const ctx = this.ctx;
    const H = CONFIG.hoop;
    const palette = H.palette;
    const wallX = hoop.isLeft ? 0 : CONFIG.world.width;

    // Penyangga papan ke dinding.
    const supportStart = this.toScreen(wallX, hoop.backboardCenter.y);
    const supportEnd = this.toScreen(hoop.backboardCenter.x, hoop.backboardCenter.y);
    ctx.strokeStyle = palette.support;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(supportStart.x, supportStart.y);
    ctx.lineTo(supportEnd.x, supportEnd.y);
    ctx.stroke();

    // Papan.
    const board = this.toScreen(hoop.backboardCenter.x, hoop.backboardCenter.y);
    const boardWidth = hoop.backboardHalfWidth * 2 * CONFIG.physics.pxPerMeter;
    const boardHeight = hoop.backboardHalfHeight * 2 * CONFIG.physics.pxPerMeter;
    ctx.fillStyle = palette.backboard;
    ctx.strokeStyle = palette.backboardStroke;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.rect(board.x - boardWidth / 2, board.y - boardHeight / 2, boardWidth, boardHeight);
    ctx.fill();
    ctx.stroke();

    // Kotak kecil di papan (visual).
    const squareSize = Math.min(boardWidth * 1.4, 34);
    const squareY = this.toScreen(hoop.rimCenter.x, hoop.rimY + 0.28);
    ctx.strokeStyle = palette.backboardStroke;
    ctx.lineWidth = 2;
    ctx.strokeRect(squareY.x - squareSize / 2, squareY.y - 6, squareSize, 18);

    // Rim: batang + dua titik.
    const near = this.toScreen(hoop.nearPost.x, hoop.nearPost.y);
    const far = this.toScreen(hoop.farPost.x, hoop.farPost.y);
    const postRadius = H.rimPostRadius * CONFIG.physics.pxPerMeter;

    ctx.strokeStyle = palette.rimStroke;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(near.x, near.y);
    ctx.lineTo(far.x, far.y);
    ctx.stroke();

    ctx.strokeStyle = palette.rim;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(near.x, near.y);
    ctx.lineTo(far.x, far.y);
    ctx.stroke();

    for (const post of [near, far]) {
      ctx.beginPath();
      ctx.arc(post.x, post.y, postRadius, 0, Math.PI * 2);
      ctx.fillStyle = palette.rim;
      ctx.fill();
      ctx.strokeStyle = palette.rimStroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private drawNet(hoop: Hoop, time: number): void {
    const ctx = this.ctx;
    const H = CONFIG.hoop;
    const segments = H.netSegments;

    const topLeftX = Math.min(hoop.nearPost.x, hoop.farPost.x);
    const topRightX = Math.max(hoop.nearPost.x, hoop.farPost.x);
    const bottomLeftX = topLeftX + H.rimRadius * 0.35;
    const bottomRightX = topRightX - H.rimRadius * 0.35;
    const topY = hoop.rimY;
    const bottomY = hoop.rimY - H.netDepth;
    const sway = Math.sin(time * 3.2 + (hoop.isLeft ? 0 : 1.7)) * 1.5;

    const topPoint = (t: number): ScreenPoint =>
      this.toScreen(topLeftX + (topRightX - topLeftX) * t, topY);
    const bottomPoint = (t: number): ScreenPoint =>
      this.toScreen(bottomLeftX + (bottomRightX - bottomLeftX) * t, bottomY);

    ctx.strokeStyle = H.palette.net;
    ctx.lineWidth = 1.5;

    // Untai vertikal.
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const top = topPoint(t);
      const bottom = bottomPoint(t);
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(bottom.x + sway, bottom.y);
    }
    ctx.stroke();

    // Untai horizontal.
    for (const t of [1 / 3, 2 / 3, 1]) {
      const leftTop = topPoint(0);
      const leftBottom = bottomPoint(0);
      const rightTop = topPoint(1);
      const rightBottom = bottomPoint(1);
      const left = {
        x: leftTop.x + (leftBottom.x - leftTop.x) * t + sway * t,
        y: leftTop.y + (leftBottom.y - leftTop.y) * t,
      };
      const right = {
        x: rightTop.x + (rightBottom.x - rightTop.x) * t + sway * t,
        y: rightTop.y + (rightBottom.y - rightTop.y) * t,
      };
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.lineTo(right.x, right.y);
      ctx.stroke();
    }
  }

  private drawSensors(hoop: Hoop): void {
    const ctx = this.ctx;
    const H = CONFIG.hoop;
    const halfW = H.rimRadius * H.sensorWidthScale * CONFIG.physics.pxPerMeter;
    const halfH = H.sensorHalfHeight * CONFIG.physics.pxPerMeter;

    ctx.fillStyle = CONFIG.render.sensorDebug;
    for (const center of [hoop.sensorUpperCenter, hoop.sensorLowerCenter]) {
      const point = this.toScreen(center.x, center.y);
      ctx.fillRect(point.x - halfW, point.y - halfH, halfW * 2, halfH * 2);
    }
  }

  private drawBall(view: BodyView): void {
    const ctx = this.ctx;
    const point = this.toScreen(view.x, view.y);
    const radius = CONFIG.ball.radiusPx;
    const palette = CONFIG.ball.palette;

    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(-view.angle);

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.fill;
    ctx.fill();
    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Seam bola.
    ctx.strokeStyle = palette.seam;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-radius, 0);
    ctx.lineTo(radius, 0);
    ctx.moveTo(0, -radius);
    ctx.lineTo(0, radius);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(-radius * 0.9, 0, radius * 0.95, -0.85, 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(radius * 0.9, 0, radius * 0.95, Math.PI - 0.85, Math.PI + 0.85);
    ctx.stroke();

    ctx.restore();
  }

  private drawCharge(player: PlayerRender): void {
    if (player.charge <= 0.02) return;

    const head = player.parts.find((part) => part.name === 'head');
    if (!head) return;

    const ctx = this.ctx;
    const headHalfHeight = CONFIG.ragdoll.partSizesPx.head.halfHeight;
    const x = head.view.x * CONFIG.physics.pxPerMeter;
    const y =
      CONFIG.canvas.height -
      head.view.y * CONFIG.physics.pxPerMeter -
      headHalfHeight -
      8;
    const width = 40;
    const height = 5;

    ctx.fillStyle = CONFIG.render.chargeBack;
    ctx.fillRect(x - width / 2, y, width, height);
    ctx.fillStyle = CONFIG.render.chargeFill;
    ctx.fillRect(x - width / 2 + 1, y + 1, (width - 2) * player.charge, height - 2);
    ctx.strokeStyle = CONFIG.render.panelStroke;
    ctx.lineWidth = 1;
    ctx.strokeRect(x - width / 2, y, width, height);
  }
}
