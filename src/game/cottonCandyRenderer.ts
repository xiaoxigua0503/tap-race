import { COTTON_PALETTES } from '../shared/characters';
import type { CottonCharacter } from '../shared/types';

export interface DrawCottonCandyOptions {
  x: number;
  y: number;
  scale?: number;
  hopPhase?: number; // radians for running bounce
  isMoving?: boolean;
  isFinished?: boolean;
  facing?: 1 | -1;
  showShadow?: boolean;
}

const SPRITE_SIZE = 128;
const SPRITE_ORIGIN_X = 64;
const SPRITE_ORIGIN_Y = 112;
const bodySpriteCache = new Map<string, HTMLCanvasElement>();

function getBodySprite(
  character: CottonCharacter,
  isFinished: boolean,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cacheKey = `${character.comboKey}|${character.expression}|${isFinished ? 1 : 0}`;
  const cached = bodySpriteCache.get(cacheKey);
  if (cached) return cached;

  const palette =
    COTTON_PALETTES[character.paletteId] ?? COTTON_PALETTES.strawberry;
  const off = document.createElement('canvas');
  off.width = SPRITE_SIZE;
  off.height = SPRITE_SIZE;
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  ctx.save();
  ctx.translate(SPRITE_ORIGIN_X, SPRITE_ORIGIN_Y);

  // Paper / bamboo festival cone stick
  const coneGrad = ctx.createLinearGradient(-7, -22, 7, -2);
  coneGrad.addColorStop(0, palette.coneTop);
  coneGrad.addColorStop(1, palette.coneBottom);
  ctx.fillStyle = coneGrad;
  ctx.strokeStyle = '#734523';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-7.5, -20);
  ctx.lineTo(7.5, -20);
  ctx.lineTo(2.4, -3);
  ctx.lineTo(-2.4, -3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Diagonal candy stripe on cone
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-5.2, -16);
  ctx.lineTo(5.8, -12);
  ctx.moveTo(-3.8, -10);
  ctx.lineTo(3.5, -7);
  ctx.stroke();

  // Main cotton candy silhouette puffs
  drawSilhouettePuffs(ctx, character.silhouette, palette);

  // Scarf accessory sits below face
  if (character.accessory === 'khan-ran') {
    drawKhanRan(ctx);
  }

  // Cute face (eyes, cheeks, mouth)
  drawExpression(ctx, character.expression, palette.cheek, isFinished);

  // Front/top accessories
  if (character.accessory === 'sunglasses') {
    drawSunglasses(ctx);
  } else if (character.accessory === 'red-ribbon') {
    drawRedRibbon(ctx);
  } else if (character.accessory === 'hoa-mai') {
    drawHoaMai(ctx);
  } else if (character.accessory === 'non-la') {
    drawNonLa(ctx);
  }

  ctx.restore();
  bodySpriteCache.set(cacheKey, off);
  return off;
}

/**
 * Renders a volumetric pseudo-3D cotton candy racer onto Canvas 2D.
 * Uses cached per-character offscreen sprite sheets for the body/face/accessories
 * so 100+ simultaneous racers render smoothly at 60 FPS with minimal CPU overhead.
 */
export function drawCottonCandyCanvas(
  ctx: CanvasRenderingContext2D,
  character: CottonCharacter,
  opts: DrawCottonCandyOptions,
): void {
  const scale = opts.scale ?? 1;
  const phase = opts.hopPhase ?? 0;
  const moving = opts.isMoving ?? false;

  const hop = moving ? Math.abs(Math.sin(phase)) * 8 : Math.sin(phase * 0.5) * 1.5;
  const tilt = moving ? Math.sin(phase) * 0.08 : 0;
  const stretchY = moving ? 1 + Math.sin(phase * 2) * 0.06 : 1;
  const stretchX = moving ? 1 - Math.sin(phase * 2) * 0.04 : 1;

  ctx.save();
  ctx.translate(opts.x, opts.y);

  // Soft contact shadow on track
  if (opts.showShadow !== false) {
    const shadowScale = Math.max(0.65, 1 - hop / 28);
    ctx.fillStyle = 'rgba(42, 24, 16, 0.24)';
    ctx.beginPath();
    ctx.ellipse(
      2 * scale,
      2 * scale,
      19 * scale * shadowScale,
      6.2 * scale * shadowScale,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Body transform (bounce + squash/stretch + forward lean)
  ctx.translate(0, -hop * scale);
  ctx.rotate(tilt);
  ctx.scale(scale * stretchX, scale * stretchY);

  // Little animated running feet peeking under the cone
  const stride = moving ? Math.sin(phase) * 6 : 0;
  ctx.fillStyle = '#FFE8D6';
  ctx.strokeStyle = '#6B3E2E';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(-5 - stride * 0.7, -3, 4.5, 3, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(6 + stride * 0.7, -2.5, 4.8, 3.2, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Draw cached volumetric cotton candy sprite
  const sprite = getBodySprite(character, opts.isFinished ?? false);
  if (sprite) {
    ctx.drawImage(sprite, -SPRITE_ORIGIN_X, -SPRITE_ORIGIN_Y);
  }

  ctx.restore();
}

function fillVolumePuff(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  palette: (typeof COTTON_PALETTES)['strawberry'],
  outline = true,
) {
  const grad = ctx.createRadialGradient(
    cx - r * 0.35,
    cy - r * 0.38,
    r * 0.12,
    cx + r * 0.15,
    cy + r * 0.25,
    r * 1.15,
  );
  grad.addColorStop(0, palette.highlight);
  grad.addColorStop(0.42, palette.base);
  grad.addColorStop(0.82, palette.mid);
  grad.addColorStop(1, palette.shadow);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  if (outline) {
    ctx.strokeStyle = 'rgba(84, 42, 48, 0.28)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
}

function drawSilhouettePuffs(
  ctx: CanvasRenderingContext2D,
  silhouette: CottonCharacter['silhouette'],
  palette: (typeof COTTON_PALETTES)['strawberry'],
) {
  switch (silhouette) {
    case 'swirl-cone': {
      fillVolumePuff(ctx, -11, -29, 12, palette);
      fillVolumePuff(ctx, 11, -29, 12, palette);
      fillVolumePuff(ctx, 0, -32, 18, palette);
      fillVolumePuff(ctx, -7, -45, 11, palette);
      fillVolumePuff(ctx, 7, -45, 11, palette);
      fillVolumePuff(ctx, 0, -54, 12, palette);
      ctx.strokeStyle = palette.swirl;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, -45, 10, 0.3, Math.PI * 0.9);
      ctx.stroke();
      break;
    }
    case 'bear-tuft': {
      fillVolumePuff(ctx, -14, -52, 8.5, palette);
      fillVolumePuff(ctx, 14, -52, 8.5, palette);
      fillVolumePuff(ctx, -13, -33, 12, palette);
      fillVolumePuff(ctx, 13, -33, 12, palette);
      fillVolumePuff(ctx, 0, -38, 20, palette);
      ctx.fillStyle = palette.highlight;
      ctx.beginPath();
      ctx.arc(-14, -52, 4, 0, Math.PI * 2);
      ctx.arc(14, -52, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'star-puff': {
      const points = [
        [0, -57, 10],
        [17, -43, 10.5],
        [13, -25, 11],
        [-13, -25, 11],
        [-17, -43, 10.5],
      ] as const;
      for (const [px, py, pr] of points) {
        fillVolumePuff(ctx, px, py, pr, palette);
      }
      fillVolumePuff(ctx, 0, -39, 18.5, palette);
      break;
    }
    case 'bunny-fluff': {
      ctx.save();
      ctx.translate(-8, -56);
      ctx.rotate(-0.18);
      fillVolumePuff(ctx, 0, 0, 7.5, palette);
      fillVolumePuff(ctx, 0, -9, 6.2, palette);
      ctx.restore();
      ctx.save();
      ctx.translate(8, -56);
      ctx.rotate(0.18);
      fillVolumePuff(ctx, 0, 0, 7.5, palette);
      fillVolumePuff(ctx, 0, -9, 6.2, palette);
      ctx.restore();
      fillVolumePuff(ctx, -13, -34, 11.5, palette);
      fillVolumePuff(ctx, 13, -34, 11.5, palette);
      fillVolumePuff(ctx, 0, -37, 19, palette);
      break;
    }
    case 'crown-bun': {
      fillVolumePuff(ctx, -16, -34, 12.5, palette);
      fillVolumePuff(ctx, 16, -34, 12.5, palette);
      fillVolumePuff(ctx, 0, -36, 20.5, palette);
      fillVolumePuff(ctx, -9, -51, 8, palette);
      fillVolumePuff(ctx, 9, -51, 8, palette);
      fillVolumePuff(ctx, 0, -56, 9.5, palette);
      break;
    }
    case 'classic-cloud':
    default: {
      fillVolumePuff(ctx, -14, -35, 12.5, palette);
      fillVolumePuff(ctx, 14, -35, 12.5, palette);
      fillVolumePuff(ctx, -9, -49, 11.5, palette);
      fillVolumePuff(ctx, 9, -49, 11.5, palette);
      fillVolumePuff(ctx, 0, -38, 19.5, palette);
      break;
    }
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.ellipse(-7, -45, 5.5, 2.8, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawExpression(
  ctx: CanvasRenderingContext2D,
  expr: CottonCharacter['expression'],
  cheekColor: string,
  isFinished: boolean,
) {
  ctx.fillStyle = cheekColor;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.ellipse(-9, -33.5, 3.6, 2.2, 0, 0, Math.PI * 2);
  ctx.ellipse(9, -33.5, 3.6, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  const eyeColor = '#3A1F1D';
  ctx.fillStyle = eyeColor;
  ctx.strokeStyle = eyeColor;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';

  if (isFinished || expr === 'cheerful') {
    ctx.beginPath();
    ctx.arc(-5.5, -37.5, 2.8, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(5.5, -37.5, 2.8, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else if (expr === 'wink') {
    ctx.beginPath();
    ctx.arc(-5.5, -38, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-6.3, -38.8, 0.95, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(5.5, -37.5, 2.7, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(-5.5, -38, 2.6, 0, Math.PI * 2);
    ctx.arc(5.5, -38, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-6.3, -38.9, 0.95, 0, Math.PI * 2);
    ctx.arc(4.7, -38.9, 0.95, 0, Math.PI * 2);
    ctx.fill();

    if (expr === 'determined') {
      ctx.strokeStyle = eyeColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-8.5, -42.5);
      ctx.lineTo(-3, -41);
      ctx.moveTo(8.5, -42.5);
      ctx.lineTo(3, -41);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = eyeColor;
  ctx.lineWidth = 1.7;
  if (isFinished || expr === 'cheerful') {
    ctx.fillStyle = '#E85D75';
    ctx.beginPath();
    ctx.arc(0, -33.5, 3.2, 0, Math.PI);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, -34, 2.6, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
}

function drawNonLa(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(0, -54);
  ctx.rotate(-0.08);
  const hatGrad = ctx.createLinearGradient(-20, 4, 20, -12);
  hatGrad.addColorStop(0, '#F7DF9C');
  hatGrad.addColorStop(0.55, '#E9C36B');
  hatGrad.addColorStop(1, '#C5953B');
  ctx.fillStyle = hatGrad;
  ctx.strokeStyle = '#7A5518';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-21, 5);
  ctx.quadraticCurveTo(0, 8.5, 21, 5);
  ctx.lineTo(0, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(138, 96, 26, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-12, 5.5);
  ctx.lineTo(0, -13);
  ctx.moveTo(12, 5.5);
  ctx.lineTo(0, -13);
  ctx.stroke();
  ctx.strokeStyle = '#D9383A';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-11, 6);
  ctx.quadraticCurveTo(0, 14, 11, 6);
  ctx.stroke();
  ctx.restore();
}

function drawKhanRan(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.fillStyle = '#2B2220';
  ctx.strokeStyle = '#181211';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-13, -24, 26, 6.5, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#F7F3EA';
  for (let i = -10; i <= 8; i += 6) {
    ctx.fillRect(i, -23, 3, 2.5);
    ctx.fillRect(i + 3, -20.5, 3, 2.5);
  }
  ctx.fillStyle = '#2B2220';
  ctx.beginPath();
  ctx.moveTo(-10, -18);
  ctx.lineTo(-17, -11);
  ctx.lineTo(-12, -9.5);
  ctx.lineTo(-6, -18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSunglasses(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.fillStyle = '#1F2430';
  ctx.strokeStyle = '#F5B841';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-11.5, -41.5, 9.5, 6.5, 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(2, -41.5, 9.5, 6.5, 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-2, -39);
  ctx.lineTo(2, -39);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-9.5, -40);
  ctx.lineTo(-6.5, -36.5);
  ctx.moveTo(4, -40);
  ctx.lineTo(7, -36.5);
  ctx.stroke();
  ctx.restore();
}

function drawRedRibbon(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(10, -52);
  ctx.rotate(0.25);
  ctx.fillStyle = '#E03E3E';
  ctx.strokeStyle = '#7D1919';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-7, -4);
  ctx.lineTo(-7, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(7, -4);
  ctx.lineTo(7, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
  ctx.fillStyle = '#FFD166';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawHoaMai(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(-10, -52);
  ctx.fillStyle = '#FFD23F';
  ctx.strokeStyle = '#B87400';
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 4, Math.sin(a) * 4, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#D9480F';
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
