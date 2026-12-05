import {
  COTTON_PALETTES,
  COTTON_SPRITE_BY_ID,
  COTTON_SPRITE_ROSTER,
} from '../shared/characters';
import type { CottonCharacter, CottonSpriteId } from '../shared/types';
import { isSoftwareCanvasMode, tryLoadOptionalImage } from './assetsRegistry';

export interface DrawCottonCandyOptions {
  x: number;
  y: number;
  scale?: number;
  hopPhase?: number; // radians for running bounce
  isMoving?: boolean;
  isFinished?: boolean;
  calmIdle?: boolean;
  joinPopProgress?: number; // 0..1 single pop-in bounce when newly joining
  facing?: 1 | -1;
  showShadow?: boolean;
}

/**
 * All 12 extracted WebP sprites are normalized to 256x256 transparent canvases
 * with their foot-ground contact anchor aligned identically at (128, 240).
 */
const SPRITE_SRC_SIZE = 256;
const SPRITE_ANCHOR_X_RATIO = 128 / SPRITE_SRC_SIZE; // 0.5
const SPRITE_ANCHOR_Y_RATIO = 240 / SPRITE_SRC_SIZE; // 0.9375
const BASE_DRAW_SIZE = 98; // Logical px size at scale=1
const MIP_SIZE = 128;

const SPRITE_SLOT_INDEX: Record<string, number> = Object.fromEntries(
  COTTON_SPRITE_ROSTER.map((s, idx) => [s.id, idx]),
);

let spriteAtlasCanvas: HTMLCanvasElement | null = null;
let spriteAtlasCtx: CanvasRenderingContext2D | null = null;
const spriteAtlasLoadedSlots = new Set<number>();

function ensureSpriteInAtlas(
  spriteId: CottonSpriteId,
  url: string,
): { atlas: HTMLCanvasElement; slotIndex: number } | null {
  const img = tryLoadOptionalImage(url);
  if (!img || img.naturalWidth <= 0 || typeof document === 'undefined') {
    return null;
  }

  const slotIndex = SPRITE_SLOT_INDEX[spriteId] ?? 0;

  if (!spriteAtlasCanvas) {
    spriteAtlasCanvas = document.createElement('canvas');
    spriteAtlasCanvas.width = MIP_SIZE * COTTON_SPRITE_ROSTER.length;
    spriteAtlasCanvas.height = MIP_SIZE;
    spriteAtlasCtx = spriteAtlasCanvas.getContext('2d');
    if (spriteAtlasCtx) {
      spriteAtlasCtx.imageSmoothingEnabled = true;
      spriteAtlasCtx.imageSmoothingQuality = 'high';
    }
  }

  if (!spriteAtlasCtx) return null;

  if (!spriteAtlasLoadedSlots.has(slotIndex)) {
    spriteAtlasCtx.clearRect(slotIndex * MIP_SIZE, 0, MIP_SIZE, MIP_SIZE);
    spriteAtlasCtx.drawImage(img, slotIndex * MIP_SIZE, 0, MIP_SIZE, MIP_SIZE);
    spriteAtlasLoadedSlots.add(slotIndex);
  }

  return { atlas: spriteAtlasCanvas, slotIndex };
}

let cachedShadowCanvas: HTMLCanvasElement | null = null;

function getShadowCanvas(): HTMLCanvasElement | null {
  if (cachedShadowCanvas) return cachedShadowCanvas;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 24;
  const sctx = c.getContext('2d');
  if (!sctx) return null;
  sctx.fillStyle = 'rgba(54, 30, 14, 0.27)';
  sctx.beginPath();
  sctx.ellipse(32, 12, 24, 7.5, 0, 0, Math.PI * 2);
  sctx.fill();
  cachedShadowCanvas = c;
  return c;
}

/**
 * Renders an individual transparent WebP cotton candy racer onto Canvas 2D
 * with procedural running hop, forward lean, squash/stretch, and soft ground contact shadow.
 */
export function drawCottonCandyCanvas(
  ctx: CanvasRenderingContext2D,
  character: CottonCharacter,
  opts: DrawCottonCandyOptions,
): void {
  const scale = opts.scale ?? 1;
  const phase = opts.hopPhase ?? 0;
  const moving = opts.isMoving ?? false;
  const finished = opts.isFinished ?? false;
  const calmIdle = opts.calmIdle ?? false;
  const pop = opts.joinPopProgress;
  const hasPop = typeof pop === 'number' && pop >= 0 && pop < 1;

  // Code-driven hop, lean, and squash/stretch keeping soft fluffy volume alive
  const popArc = hasPop ? Math.sin(pop * Math.PI) * 14 : 0;
  const popScaleBoost = hasPop ? Math.sin(pop * Math.PI) * 0.08 : 0;

  const hop = hasPop
    ? popArc
    : moving
      ? Math.abs(Math.sin(phase)) * 9
      : finished
        ? Math.abs(Math.sin(phase * 1.35)) * 5.5
        : calmIdle
          ? 0
          : Math.sin(phase * 0.55) * 1.4;

  const tilt = hasPop
    ? Math.sin(pop * Math.PI * 2) * 0.04
    : moving
      ? 0.055 + Math.sin(phase) * 0.075
      : finished
        ? Math.sin(phase * 0.9) * 0.06
        : calmIdle
          ? 0
          : Math.sin(phase * 0.4) * 0.015;

  const stretchY = hasPop
    ? 1 + popScaleBoost
    : moving
      ? 1 + Math.sin(phase * 2) * 0.06
      : finished
        ? 1 + Math.sin(phase * 2.7) * 0.045
        : calmIdle
          ? 1 + Math.sin(phase * 0.5) * 0.01
          : 1 + Math.sin(phase * 0.8) * 0.015;

  const stretchX = hasPop
    ? 1 - popScaleBoost * 0.5
    : moving
      ? 1 - Math.sin(phase * 2) * 0.045
      : finished
        ? 1 - Math.sin(phase * 2.7) * 0.03
        : calmIdle
          ? 1 - Math.sin(phase * 0.5) * 0.008
          : 1 - Math.sin(phase * 0.8) * 0.01;

  ctx.save();
  ctx.translate(opts.x, opts.y);

  const isSoftwareCanvas = isSoftwareCanvasMode();

  // Soft warm contact shadow anchored on the ground directly beneath the feet
  if (opts.showShadow !== false) {
    const shadowScale = Math.max(0.62, 1 - hop / 24);
    const sh = isSoftwareCanvas ? null : getShadowCanvas();
    if (sh) {
      const sw = 56 * scale * shadowScale;
      const shH = 21 * scale * shadowScale;
      ctx.drawImage(sh, 1.5 * scale - sw * 0.5, 1.5 * scale - shH * 0.5, sw, shH);
    } else {
      ctx.fillStyle = 'rgba(54, 30, 14, 0.27)';
      ctx.beginPath();
      ctx.ellipse(
        1.5 * scale,
        1.5 * scale,
        21 * scale * shadowScale,
        6.5 * scale * shadowScale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }

  // Pivot around foot-ground contact point with bounce + lean + squash/stretch
  ctx.translate(0, -hop * scale);
  ctx.rotate(tilt);
  ctx.scale(scale * stretchX, scale * stretchY);

  const spriteId = character.spriteId || 'candy-01';
  const spriteUrl =
    character.spriteUrl ||
    COTTON_SPRITE_BY_ID[spriteId]?.url ||
    '/assets/characters/candy_01.webp';

  const drawW = BASE_DRAW_SIZE;
  const drawH = BASE_DRAW_SIZE;
  const drawX = -drawW * SPRITE_ANCHOR_X_RATIO;
  const drawY = -drawH * SPRITE_ANCHOR_Y_RATIO;

  if (scale > 1.05 || isSoftwareCanvas) {
    const fullImg = tryLoadOptionalImage(spriteUrl);
    if (fullImg && fullImg.naturalWidth > 0) {
      ctx.drawImage(fullImg, drawX, drawY, drawW, drawH);
      ctx.restore();
      return;
    }
  } else {
    const atlasEntry = ensureSpriteInAtlas(spriteId, spriteUrl);
    if (atlasEntry) {
      ctx.drawImage(
        atlasEntry.atlas,
        atlasEntry.slotIndex * MIP_SIZE,
        0,
        MIP_SIZE,
        MIP_SIZE,
        drawX,
        drawY,
        drawW,
        drawH,
      );
      ctx.restore();
      return;
    }
  }

  // Minimal fallback puff only while sprite WebP finishes initial async decode
  const palette =
    COTTON_PALETTES[character.paletteId] ?? COTTON_PALETTES.strawberry;
  const grad = ctx.createRadialGradient(-8, -46, 4, 0, -38, 28);
  grad.addColorStop(0, palette.highlight);
  grad.addColorStop(0.5, palette.base);
  grad.addColorStop(1, palette.shadow);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, -38, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
