import type { BackgroundId } from './assetsRegistry';
import { ASSET_SLOTS, tryLoadOptionalImage } from './assetsRegistry';

export interface SceneDefinition {
  id: BackgroundId;
  titleVi: string;
  subtitleVi: string;
  skyTop: string;
  skyBottom: string;
  sunColor: string;
  horizonGlow: string;
  groundTop: string;
  groundBottom: string;
  accentColor: string;
}

export const VIETNAM_SCENES: SceneDefinition[] = [
  {
    id: 'halong',
    titleVi: 'Vịnh Hạ Long',
    subtitleVi: 'Quảng Ninh · Di sản biển đảo',
    skyTop: '#2D6A9F',
    skyBottom: '#F7D08A',
    sunColor: '#FFF0B5',
    horizonGlow: 'rgba(255, 224, 150, 0.5)',
    groundTop: '#EED6B0',
    groundBottom: '#C79F6B',
    accentColor: '#1B7F79',
  },
  {
    id: 'trangan',
    titleVi: 'Tràng An',
    subtitleVi: 'Ninh Bình · Non nước hữu tình',
    skyTop: '#3E84A8',
    skyBottom: '#F8DF9C',
    sunColor: '#FFF3C4',
    horizonGlow: 'rgba(244, 232, 168, 0.5)',
    groundTop: '#EAD8A7',
    groundBottom: '#C3A05E',
    accentColor: '#3E8948',
  },
  {
    id: 'hue',
    titleVi: 'Cố đô Huế',
    subtitleVi: 'Thừa Thiên Huế · Kinh thành rực nắng',
    skyTop: '#563D7C',
    skyBottom: '#F29F74',
    sunColor: '#FFE09E',
    horizonGlow: 'rgba(255, 178, 128, 0.5)',
    groundTop: '#EBD0AE',
    groundBottom: '#BD8F65',
    accentColor: '#9E3753',
  },
  {
    id: 'hoian',
    titleVi: 'Phố cổ Hội An',
    subtitleVi: 'Quảng Nam · Đèn lồng rực rỡ',
    skyTop: '#35497A',
    skyBottom: '#F3B67A',
    sunColor: '#FFE59E',
    horizonGlow: 'rgba(255, 198, 118, 0.55)',
    groundTop: '#EED3A7',
    groundBottom: '#C4945F',
    accentColor: '#D6453A',
  },
  {
    id: 'mientay',
    titleVi: 'Miền Tây Sông Nước',
    subtitleVi: 'Chợ nổi · Miệt vườn phù sa',
    skyTop: '#2E7898',
    skyBottom: '#FAD27D',
    sunColor: '#FFF4B8',
    horizonGlow: 'rgba(255, 215, 125, 0.55)',
    groundTop: '#EDD5A3',
    groundBottom: '#BF9257',
    accentColor: '#2F8F5B',
  },
];

const cachedBackdrops = new Map<BackgroundId, HTMLCanvasElement>();

/**
 * Pre-renders static backdrop layer for a given Vietnam destination onto an offscreen canvas
 * so switching every 5 seconds runs at 60 FPS with zero frame drops.
 */
function buildStaticSceneCanvas(scene: SceneDefinition): HTMLCanvasElement {
  const w = 1600;
  const h = 900;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const horizonY = Math.round(h * 0.42);

  // Sky gradient (upper 42%)
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, scene.skyTop);
  sky.addColorStop(1, scene.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizonY + 10);

  // Warm sun on upper left (consistent lighting direction across all 5 locations)
  const sunX = w * 0.19;
  const sunY = h * 0.16;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 15, sunX, sunY, 180);
  sunGlow.addColorStop(0, scene.sunColor);
  sunGlow.addColorStop(0.35, scene.horizonGlow);
  sunGlow.addColorStop(1, 'rgba(255, 230, 170, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 180, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = scene.sunColor;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 38, 0, Math.PI * 2);
  ctx.fill();

  // Soft festival clouds
  ctx.fillStyle = 'rgba(255, 248, 235, 0.35)';
  for (const [cx, cy, cw] of [
    [340, 105, 110],
    [760, 75, 140],
    [1220, 115, 120],
  ]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, 22, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - cw * 0.4, cy + 6, cw * 0.5, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.45, cy + 8, cw * 0.45, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Location-specific architectural & natural skyline above horizonY
  switch (scene.id) {
    case 'halong':
      drawHaLongBackdrop(ctx, w, horizonY);
      break;
    case 'trangan':
      drawTrangAnBackdrop(ctx, w, horizonY);
      break;
    case 'hue':
      drawHueBackdrop(ctx, w, horizonY);
      break;
    case 'hoian':
      drawHoiAnBackdrop(ctx, w, horizonY);
      break;
    case 'mientay':
      drawMienTayBackdrop(ctx, w, horizonY);
      break;
  }

  return canvas;
}

function drawHaLongBackdrop(ctx: CanvasRenderingContext2D, w: number, horizonY: number) {
  // Distant misty karsts
  ctx.fillStyle = 'rgba(42, 92, 112, 0.45)';
  const farPeaks = [
    [120, 110], [260, 145], [440, 95], [630, 130], [880, 155], [1080, 115], [1310, 140], [1490, 105],
  ];
  for (const [px, ph] of farPeaks) {
    ctx.beginPath();
    ctx.moveTo(px - 85, horizonY - 40);
    ctx.quadraticCurveTo(px - 28, horizonY - ph, px, horizonY - ph);
    ctx.quadraticCurveTo(px + 30, horizonY - ph, px + 85, horizonY - 40);
    ctx.closePath();
    ctx.fill();
  }

  // Emerald bay water strip
  const water = ctx.createLinearGradient(0, horizonY - 58, 0, horizonY + 8);
  water.addColorStop(0, '#2A8D8A');
  water.addColorStop(1, '#1A5E63');
  ctx.fillStyle = water;
  ctx.fillRect(0, horizonY - 58, w, 66);

  // Midground limestone islands with lush green tops
  const islands = [
    { x: 210, w: 120, h: 115 },
    { x: 540, w: 160, h: 145 },
    { x: 960, w: 135, h: 125 },
    { x: 1350, w: 155, h: 138 },
  ];
  for (const isl of islands) {
    ctx.fillStyle = '#2B5B56';
    ctx.beginPath();
    ctx.moveTo(isl.x - isl.w * 0.55, horizonY - 42);
    ctx.quadraticCurveTo(isl.x - isl.w * 0.28, horizonY - isl.h, isl.x, horizonY - isl.h);
    ctx.quadraticCurveTo(isl.x + isl.w * 0.28, horizonY - isl.h, isl.x + isl.w * 0.55, horizonY - 42);
    ctx.closePath();
    ctx.fill();
    // Sunlit left ridge
    ctx.fillStyle = 'rgba(248, 224, 152, 0.22)';
    ctx.beginPath();
    ctx.moveTo(isl.x - isl.w * 0.5, horizonY - 42);
    ctx.quadraticCurveTo(isl.x - isl.w * 0.22, horizonY - isl.h, isl.x, horizonY - isl.h);
    ctx.lineTo(isl.x - 10, horizonY - 42);
    ctx.closePath();
    ctx.fill();
  }

  // Traditional red-sailed junk boats
  for (const [bx, by, bs] of [
    [390, horizonY - 26, 1],
    [1140, horizonY - 34, 0.85],
  ]) {
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(bs, bs);
    ctx.fillStyle = '#5D3A22';
    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.lineTo(28, 0);
    ctx.lineTo(19, 10);
    ctx.lineTo(-20, 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#C94235';
    ctx.beginPath();
    ctx.moveTo(-4, -2);
    ctx.lineTo(-4, -44);
    ctx.lineTo(20, -14);
    ctx.lineTo(15, -2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawTrangAnBackdrop(ctx: CanvasRenderingContext2D, w: number, horizonY: number) {
  // Overlapping karst hills
  ctx.fillStyle = 'rgba(54, 105, 84, 0.5)';
  for (const [px, pw, ph] of [
    [150, 180, 160], [390, 200, 145], [700, 220, 170], [1020, 210, 150], [1340, 230, 165],
  ]) {
    ctx.beginPath();
    ctx.arc(px, horizonY - 30, pw * 0.55, Math.PI, 0);
    ctx.lineTo(px + pw * 0.55, horizonY);
    ctx.lineTo(px - pw * 0.55, horizonY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3F7D58';
    ctx.beginPath();
    ctx.moveTo(px - pw * 0.35, horizonY - 35);
    ctx.quadraticCurveTo(px, horizonY - ph, px + pw * 0.35, horizonY - 35);
    ctx.fill();
    ctx.fillStyle = 'rgba(54, 105, 84, 0.5)';
  }

  // Lush paddy & river terrace band
  const river = ctx.createLinearGradient(0, horizonY - 52, 0, horizonY + 8);
  river.addColorStop(0, '#5FA876');
  river.addColorStop(0.45, '#419B87');
  river.addColorStop(1, '#79B349');
  ctx.fillStyle = river;
  ctx.fillRect(0, horizonY - 52, w, 60);

  // Traditional Tam Coc stone archway
  ctx.fillStyle = '#6A6557';
  ctx.beginPath();
  ctx.roundRect(745, horizonY - 95, 110, 62, [55, 55, 0, 0]);
  ctx.fill();
  ctx.fillStyle = '#3A8272';
  ctx.beginPath();
  ctx.arc(800, horizonY - 36, 30, Math.PI, 0);
  ctx.fill();

  // Golden rice field patches
  ctx.fillStyle = '#D9B94A';
  ctx.beginPath();
  ctx.ellipse(240, horizonY - 14, 160, 14, 0, 0, Math.PI * 2);
  ctx.ellipse(1280, horizonY - 16, 190, 15, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawHueBackdrop(ctx: CanvasRenderingContext2D, w: number, horizonY: number) {
  // Distant Truong Son mountain silhouette
  ctx.fillStyle = 'rgba(92, 62, 106, 0.45)';
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.quadraticCurveTo(320, horizonY - 125, 680, horizonY - 55);
  ctx.quadraticCurveTo(1060, horizonY - 135, 1600, horizonY - 45);
  ctx.lineTo(1600, horizonY);
  ctx.closePath();
  ctx.fill();

  // Perfume River (Sông Hương)
  const river = ctx.createLinearGradient(0, horizonY - 48, 0, horizonY + 8);
  river.addColorStop(0, '#85588A');
  river.addColorStop(1, '#C77A82');
  ctx.fillStyle = river;
  ctx.fillRect(0, horizonY - 48, w, 56);

  // Ngọ Môn Imperial Citadel Gate centered at x = 800
  const gx = 800;
  const gy = horizonY - 35;
  // Stone base wall
  ctx.fillStyle = '#73534C';
  ctx.fillRect(gx - 220, gy - 44, 440, 48);
  // Central arched gate
  ctx.fillStyle = '#3D2422';
  ctx.beginPath();
  ctx.arc(gx, gy + 4, 24, Math.PI, 0);
  ctx.fill();
  // Pavilion (Lầu Ngũ Phụng)
  ctx.fillStyle = '#9E2B2B';
  ctx.fillRect(gx - 105, gy - 84, 210, 40);
  // Curved golden royal roofs
  ctx.fillStyle = '#D9A434';
  ctx.beginPath();
  ctx.moveTo(gx - 128, gy - 82);
  ctx.quadraticCurveTo(gx, gy - 116, gx + 128, gy - 82);
  ctx.lineTo(gx + 108, gy - 72);
  ctx.lineTo(gx - 108, gy - 72);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(gx - 78, gy - 106);
  ctx.quadraticCurveTo(gx, gy - 136, gx + 78, gy - 106);
  ctx.lineTo(gx + 60, gy - 96);
  ctx.lineTo(gx - 60, gy - 96);
  ctx.closePath();
  ctx.fill();

  // Royal festival flags
  for (const fx of [gx - 180, gx + 180]) {
    ctx.strokeStyle = '#F7DF9C';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(fx, gy - 44);
    ctx.lineTo(fx, gy - 108);
    ctx.stroke();
    ctx.fillStyle = '#DF443A';
    ctx.beginPath();
    ctx.moveTo(fx, gy - 106);
    ctx.lineTo(fx + 28, gy - 95);
    ctx.lineTo(fx, gy - 84);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHoiAnBackdrop(ctx: CanvasRenderingContext2D, w: number, horizonY: number) {
  // Thu Bồn River edge
  ctx.fillStyle = '#3A5E7A';
  ctx.fillRect(0, horizonY - 36, w, 44);

  // Row of warm ochre Hoi An heritage shophouses
  const houses = [
    { x: 60, w: 150, h: 120, color: '#E8B84B' },
    { x: 220, w: 135, h: 105, color: '#DFAB44' },
    { x: 365, w: 160, h: 130, color: '#F0C55B' },
    { x: 540, w: 140, h: 112, color: '#E5B249' },
    { x: 960, w: 150, h: 125, color: '#EDC056' },
    { x: 1125, w: 145, h: 108, color: '#DFAD42' },
    { x: 1285, w: 165, h: 128, color: '#F0C45A' },
    { x: 1460, w: 135, h: 112, color: '#E4B148' },
  ];

  for (const hs of houses) {
    const baseY = horizonY - 20;
    ctx.fillStyle = hs.color;
    ctx.fillRect(hs.x, baseY - hs.h, hs.w, hs.h);
    // Wooden window shutters
    ctx.fillStyle = '#5E3B28';
    ctx.fillRect(hs.x + 22, baseY - hs.h + 38, 32, 34);
    ctx.fillRect(hs.x + hs.w - 54, baseY - hs.h + 38, 32, 34);
    // Mossy terracotta tile roof
    ctx.fillStyle = '#8C4432';
    ctx.beginPath();
    ctx.moveTo(hs.x - 10, baseY - hs.h + 4);
    ctx.lineTo(hs.x + 12, baseY - hs.h - 26);
    ctx.lineTo(hs.x + hs.w - 12, baseY - hs.h - 26);
    ctx.lineTo(hs.x + hs.w + 10, baseY - hs.h + 4);
    ctx.closePath();
    ctx.fill();
  }

  // Chùa Cầu (Japanese Covered Bridge) at center
  const bx = 810;
  const by = horizonY - 22;
  ctx.fillStyle = '#9D4337';
  ctx.beginPath();
  ctx.roundRect(bx - 120, by - 55, 240, 56, [30, 30, 0, 0]);
  ctx.fill();
  ctx.fillStyle = '#733429';
  ctx.beginPath();
  ctx.moveTo(bx - 135, by - 54);
  ctx.quadraticCurveTo(bx, by - 96, bx + 135, by - 54);
  ctx.lineTo(bx + 115, by - 44);
  ctx.lineTo(bx - 115, by - 44);
  ctx.closePath();
  ctx.fill();
}

function drawMienTayBackdrop(ctx: CanvasRenderingContext2D, w: number, horizonY: number) {
  // Mekong silt-gold river
  const river = ctx.createLinearGradient(0, horizonY - 56, 0, horizonY + 8);
  river.addColorStop(0, '#5E989E');
  river.addColorStop(1, '#987E58');
  ctx.fillStyle = river;
  ctx.fillRect(0, horizonY - 56, w, 64);

  // Tropical treeline along distant river bank
  ctx.fillStyle = '#387A47';
  ctx.beginPath();
  ctx.moveTo(0, horizonY - 46);
  for (let x = 0; x <= w; x += 70) {
    ctx.quadraticCurveTo(x + 35, horizonY - 82 - ((x * 13) % 25), x + 70, horizonY - 48);
  }
  ctx.lineTo(w, horizonY - 40);
  ctx.lineTo(0, horizonY - 40);
  ctx.closePath();
  ctx.fill();

  // Coconut palms
  for (const [px, lean] of [
    [180, -24], [320, 18], [1080, -20], [1260, 26], [1440, -16],
  ]) {
    ctx.strokeStyle = '#6E4C30';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(px, horizonY - 38);
    ctx.quadraticCurveTo(px + lean * 0.5, horizonY - 115, px + lean, horizonY - 175);
    ctx.stroke();

    // Palm fronds
    const topX = px + lean;
    const topY = horizonY - 175;
    ctx.strokeStyle = '#3B8A44';
    ctx.lineWidth = 4;
    for (let a = 0; a < 6; a++) {
      const ang = (a * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(
        topX + Math.cos(ang) * 28,
        topY + Math.sin(ang) * 14 - 8,
        topX + Math.cos(ang) * 48,
        topY + Math.sin(ang) * 24 + 14,
      );
      ctx.stroke();
    }
  }

  // Floating market sampan boats piled with tropical fruit
  for (const [bx, col] of [
    [470, '#E3573E'],
    [720, '#F5B82E'],
    [940, '#62B34E'],
  ] as const) {
    const by = horizonY - 20;
    ctx.fillStyle = '#6B4429';
    ctx.beginPath();
    ctx.moveTo(bx - 38, by);
    ctx.lineTo(bx + 38, by);
    ctx.lineTo(bx + 24, by + 11);
    ctx.lineTo(bx - 24, by + 11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(bx - 8, by - 2, 10, Math.PI, 0);
    ctx.arc(bx + 9, by - 2, 9, Math.PI, 0);
    ctx.fill();
  }
}

export function preloadVietnamBackdrops(): void {
  if (typeof document === 'undefined') return;
  for (const scene of VIETNAM_SCENES) {
    if (!cachedBackdrops.has(scene.id)) {
      cachedBackdrops.set(scene.id, buildStaticSceneCanvas(scene));
    }
    tryLoadOptionalImage(ASSET_SLOTS.backgrounds[scene.id]);
  }
}

/**
 * Draws the current Vietnam scenery (plus restrained crossfade/foreground wipe when transitioning)
 * and the stable fixed-camera race track underneath.
 */
export function drawRaceWorldBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  elapsedMs: number,
  cycleMs: number,
  timeSec: number,
): { currentScene: SceneDefinition; nextScene: SceneDefinition } {
  const safeCycle = Math.max(2000, cycleMs);
  const totalScenes = VIETNAM_SCENES.length;
  const rawIndex = Math.floor(elapsedMs / safeCycle);
  const sceneIdx = ((rawIndex % totalScenes) + totalScenes) % totalScenes;
  const nextIdx = (sceneIdx + 1) % totalScenes;
  const currentScene = VIETNAM_SCENES[sceneIdx];
  const nextScene = VIETNAM_SCENES[nextIdx];

  // Preload next scene's cache
  if (!cachedBackdrops.has(currentScene.id)) {
    cachedBackdrops.set(currentScene.id, buildStaticSceneCanvas(currentScene));
  }
  if (!cachedBackdrops.has(nextScene.id)) {
    cachedBackdrops.set(nextScene.id, buildStaticSceneCanvas(nextScene));
  }

  const timeInCycle = elapsedMs % safeCycle;
  const transitionDuration = 850;
  // Crossfade during the last 850ms of each 5s segment
  const transitionProgress =
    elapsedMs > 0 && timeInCycle > safeCycle - transitionDuration
      ? (timeInCycle - (safeCycle - transitionDuration)) / transitionDuration
      : 0;

  const horizonY = Math.round(height * 0.38);

  // Draw current backdrop (with subtle gentle parallax drift, keeping course static!)
  drawSingleBackdrop(ctx, currentScene, width, height, horizonY, timeSec, 1);

  if (transitionProgress > 0) {
    ctx.save();
    ctx.globalAlpha = transitionProgress;
    drawSingleBackdrop(ctx, nextScene, width, height, horizonY, timeSec, 1);
    ctx.restore();

    // Subtle festive silk-ribbon foreground wipe at horizon border
    const wipeX = width * (1 - transitionProgress);
    ctx.save();
    const wipeGrad = ctx.createLinearGradient(wipeX - 40, 0, wipeX + 40, 0);
    wipeGrad.addColorStop(0, 'rgba(255, 224, 140, 0)');
    wipeGrad.addColorStop(0.5, 'rgba(255, 224, 140, 0.25)');
    wipeGrad.addColorStop(1, 'rgba(255, 224, 140, 0)');
    ctx.fillStyle = wipeGrad;
    ctx.fillRect(wipeX - 40, 0, 80, horizonY);
    ctx.restore();
  }

  // Animated Hoi An lanterns (when Hoi An is active or fading in)
  if (currentScene.id === 'hoian' || (transitionProgress > 0 && nextScene.id === 'hoian')) {
    const alpha = currentScene.id === 'hoian' ? 1 - transitionProgress : transitionProgress;
    drawSwingingLanterns(ctx, width, horizonY, timeSec, alpha);
  }

  // Fixed, stable festival racing track (lower 58% of viewport)
  const trackGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  trackGrad.addColorStop(0, currentScene.groundTop);
  trackGrad.addColorStop(1, currentScene.groundBottom);
  ctx.fillStyle = trackGrad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // Subtle track lane guidelines (warm woven bamboo-mat feel)
  ctx.strokeStyle = 'rgba(130, 88, 42, 0.14)';
  ctx.lineWidth = 1.5;
  const rows = 8;
  for (let i = 1; i < rows; i++) {
    const ly = horizonY + ((height - horizonY) * i) / rows;
    ctx.beginPath();
    ctx.moveTo(0, ly);
    ctx.lineTo(width, ly);
    ctx.stroke();
  }

  // Top border grass/kerb trim along horizon
  ctx.fillStyle = '#538D4E';
  ctx.fillRect(0, horizonY - 4, width, 8);
  ctx.fillStyle = '#F6D365';
  ctx.fillRect(0, horizonY + 4, width, 3);

  return { currentScene, nextScene };
}

function drawSingleBackdrop(
  ctx: CanvasRenderingContext2D,
  scene: SceneDefinition,
  width: number,
  height: number,
  horizonY: number,
  timeSec: number,
  alpha: number,
) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  // Optional custom image override if user placed a file in public/assets/backgrounds/
  const customImg = tryLoadOptionalImage(ASSET_SLOTS.backgrounds[scene.id]);
  if (customImg) {
    ctx.drawImage(customImg, 0, 0, width, horizonY + 8);
    ctx.restore();
    return;
  }

  const cached = cachedBackdrops.get(scene.id);
  if (cached) {
    // Gentle parallax pan on scenery only (gameplay track stays 100% fixed!)
    const drift = Math.sin(timeSec * 0.25) * 18;
    ctx.drawImage(
      cached,
      0,
      0,
      cached.width,
      Math.round(cached.height * 0.43),
      drift - 20,
      0,
      width + 40,
      horizonY + 8,
    );
  }
  ctx.restore();
}

function drawSwingingLanterns(
  ctx: CanvasRenderingContext2D,
  width: number,
  horizonY: number,
  timeSec: number,
  alpha: number,
) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  // String line across top
  ctx.strokeStyle = '#573624';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 26);
  ctx.quadraticCurveTo(width * 0.5, 62, width, 24);
  ctx.stroke();

  const colors = ['#E63946', '#F4A261', '#E9C46A', '#2A9D8F', '#D62828'];
  const count = 9;
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    const lx = width * t;
    const ly = 26 + Math.sin(t * Math.PI) * 18;
    const sway = Math.sin(timeSec * 2.1 + i) * 4;
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.ellipse(lx + sway, ly + 15, 11, 14, sway * 0.02, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFE89E';
    ctx.fillRect(lx + sway - 4, ly, 8, 4);
    ctx.fillRect(lx + sway - 3, ly + 28, 6, 4);
  }
  void horizonY;
  ctx.restore();
}
