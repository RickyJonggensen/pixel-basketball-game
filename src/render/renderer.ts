import { Body, Circle, Polygon, World } from 'planck';
import { CONFIG } from '../config';

export interface BodyView {
  x: number;
  y: number;
  angle: number;
}

export interface RagdollRenderPart {
  body: Body;
  color: string;
  view: BodyView;
}

export interface DebugInfo {
  torsoAngleRad: number;
  grounded: boolean;
}

interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * Renderer Canvas 2D: background, grid debug, batas lapangan, bagian ragdoll,
 * dan HUD kontrol/FPS. Resolusi internal tetap 960x540 (letterbox via CSS).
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

  render(
    world: World,
    parts: readonly RagdollRenderPart[],
    fps: number,
    debug: DebugInfo,
  ): void {
    const ctx = this.ctx;

    ctx.fillStyle = CONFIG.render.background;
    ctx.fillRect(0, 0, CONFIG.canvas.width, CONFIG.canvas.height);

    this.drawGrid();
    this.drawCourtBorder();

    ctx.lineWidth = CONFIG.render.lineWidth;
    ctx.lineJoin = 'round';

    const ragdollBodies = new Set<Body>();
    for (const part of parts) ragdollBodies.add(part.body);

    for (let body = world.getBodyList(); body; body = body.getNext()) {
      if (ragdollBodies.has(body)) continue;
      this.drawBody(body);
    }

    for (const part of parts) this.drawPart(part);

    this.drawHud(fps, debug);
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

  private drawPart(part: RagdollRenderPart): void {
    const { view } = part;
    const cos = Math.cos(view.angle);
    const sin = Math.sin(view.angle);

    this.drawShape(part.body, part.color, CONFIG.ragdoll.palette.stroke, (x, y) =>
      this.toScreen(view.x + cos * x - sin * y, view.y + sin * x + cos * y),
    );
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

  private drawHud(fps: number, debug: DebugInfo): void {
    const ctx = this.ctx;
    const margin = CONFIG.render.hudMargin;

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    ctx.font = CONFIG.render.titleFont;
    ctx.fillStyle = CONFIG.render.text;
    ctx.fillText('RAGDOLL HOOPS — Phase 2: Ragdoll', margin, margin);

    ctx.font = CONFIG.render.hudFont;
    ctx.fillStyle = CONFIG.render.textMuted;
    ctx.fillText(
      'A/D or ←/→: walk   W/↑/Space: jump   R: reset',
      margin,
      CONFIG.canvas.height - margin - 14,
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = CONFIG.render.text;
    ctx.fillText(`${Math.round(fps)} FPS`, CONFIG.canvas.width - margin, margin);

    if (CONFIG.render.showDebugHud) {
      const degrees = (debug.torsoAngleRad * 180) / Math.PI;
      ctx.fillStyle = CONFIG.render.textMuted;
      ctx.fillText(
        `torso ${degrees.toFixed(0)}°  ${debug.grounded ? 'grounded' : 'airborne'}`,
        CONFIG.canvas.width - margin,
        margin + 20,
      );
    }
  }
}
