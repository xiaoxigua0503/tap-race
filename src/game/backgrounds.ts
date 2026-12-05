import type { BackgroundId } from './assetsRegistry';
import {
  ASSET_SLOTS,
  isSoftwareCanvasMode,
  preloadAllGameAssets,
  tryLoadOptionalImage,
} from './assetsRegistry';

export interface SceneDefinition {
  id: BackgroundId;
  titleVi: string;
  subtitleVi: string;
  skyTop: string;
  skyBottom: string;
  groundBottom: string;
  accentColor: string;
}

/**
 * Exact normalized Y fraction (522 / 900 = 0.58) where the scenery artwork meets
 * the sandy festival race track across all 5 normalized 1600x900 WebP backgrounds.
 */
export const SCENE_SEAM_RATIO = 522 / 900;

export const VIETNAM_SCENES: SceneDefinition[] = [
  {
    id: 'halong',
    titleVi: 'Vịnh Hạ Long',
    subtitleVi: 'Quảng Ninh · Di sản biển đảo',
    skyTop: '#2D6A9F',
    skyBottom: '#F7D08A',
    groundBottom: '#C79F6B',
    accentColor: '#1B7F79',
  },
  {
    id: 'trangan',
    titleVi: 'Tràng An',
    subtitleVi: 'Ninh Bình · Non nước hữu tình',
    skyTop: '#3E84A8',
    skyBottom: '#F8DF9C',
    groundBottom: '#C3A05E',
    accentColor: '#3E8948',
  },
  {
    id: 'hue',
    titleVi: 'Cố đô Huế',
    subtitleVi: 'Thừa Thiên Huế · Kinh thành rực nắng',
    skyTop: '#563D7C',
    skyBottom: '#F29F74',
    groundBottom: '#BD8F65',
    accentColor: '#9E3753',
  },
  {
    id: 'hoian',
    titleVi: 'Phố cổ Hội An',
    subtitleVi: 'Quảng Nam · Đèn lồng rực rỡ',
    skyTop: '#35497A',
    skyBottom: '#F3B67A',
    groundBottom: '#C4945F',
    accentColor: '#D6453A',
  },
  {
    id: 'mientay',
    titleVi: 'Miền Tây Sông Nước',
    subtitleVi: 'Chợ nổi · Miệt vườn phù sa',
    skyTop: '#2E7898',
    skyBottom: '#FAD27D',
    groundBottom: '#BF9257',
    accentColor: '#2F8F5B',
  },
];

export function preloadVietnamBackdrops(): Promise<void> {
  return preloadAllGameAssets();
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/**
 * Draws the full illustrated WebP scene directly with aspect-ratio-preserving cover scaling
 * anchored at SCENE_SEAM_RATIO so every location shares the exact same scenery-to-track junction.
 * Camera remains strictly fixed (zero zoom, zero pan). Crossfades smoothly every 5s.
 */
export function drawRaceWorldBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  elapsedMs: number,
  cycleMs: number,
  _timeSec: number,
): { currentScene: SceneDefinition; nextScene: SceneDefinition; seamY: number } {
  const safeCycle = Math.max(2000, cycleMs);
  const totalScenes = VIETNAM_SCENES.length;
  const rawIndex = Math.floor(elapsedMs / safeCycle);
  const sceneIdx = ((rawIndex % totalScenes) + totalScenes) % totalScenes;
  const nextIdx = (sceneIdx + 1) % totalScenes;
  const currentScene = VIETNAM_SCENES[sceneIdx];
  const nextScene = VIETNAM_SCENES[nextIdx];

  const timeInCycle = elapsedMs % safeCycle;
  const transitionDuration = 850;
  const rawTransition =
    elapsedMs > 0 && timeInCycle > safeCycle - transitionDuration
      ? (timeInCycle - (safeCycle - transitionDuration)) / transitionDuration
      : 0;
  const transitionAlpha = rawTransition > 0 ? easeInOutQuad(rawTransition) : 0;

  const seamY = Math.round(height * SCENE_SEAM_RATIO);

  drawDirectSceneWebp(ctx, currentScene, width, height, 1);

  if (transitionAlpha > 0) {
    drawDirectSceneWebp(ctx, nextScene, width, height, transitionAlpha);
  }

  return { currentScene, nextScene, seamY };
}

const scaledBackdropCache = new Map<
  string,
  { width: number; height: number; canvas: HTMLCanvasElement }
>();

function drawDirectSceneWebp(
  ctx: CanvasRenderingContext2D,
  scene: SceneDefinition,
  width: number,
  height: number,
  alpha: number,
): void {
  const url = ASSET_SLOTS.backgrounds[scene.id];
  const img = tryLoadOptionalImage(url);

  ctx.save();
  ctx.globalAlpha *= alpha;

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const dx = (width - drawW) * 0.5;
    const dy = (height - drawH) * SCENE_SEAM_RATIO;

    if (isSoftwareCanvasMode()) {
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();
      return;
    }

    const cached = scaledBackdropCache.get(scene.id);
    if (cached && cached.width === width && cached.height === height) {
      ctx.drawImage(cached.canvas, 0, 0, width, height);
      ctx.restore();
      return;
    }

    // Pre-bake aspect-ratio-preserving cover scaling onto an offscreen canvas at exact viewport size
    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    const offCtx = off.getContext('2d', { alpha: false });
    if (offCtx) {
      offCtx.drawImage(img, dx, dy, drawW, drawH);
      scaledBackdropCache.set(scene.id, { width, height, canvas: off });
      ctx.drawImage(off, 0, 0, width, height);
      ctx.restore();
      return;
    }

    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();
    return;
  }

  // Non-intrusive sky-to-sand fallback only during initial millisecond before image decode completes
  const seamY = Math.round(height * SCENE_SEAM_RATIO);
  const sky = ctx.createLinearGradient(0, 0, 0, seamY);
  sky.addColorStop(0, scene.skyTop);
  sky.addColorStop(1, scene.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, seamY);

  const sand = ctx.createLinearGradient(0, seamY, 0, height);
  sand.addColorStop(0, '#E8C089');
  sand.addColorStop(1, scene.groundBottom);
  ctx.fillStyle = sand;
  ctx.fillRect(0, seamY, width, height - seamY);
  ctx.restore();
}
