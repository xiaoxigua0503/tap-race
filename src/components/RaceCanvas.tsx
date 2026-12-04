import { useEffect, useRef } from 'react';
import {
  VIETNAM_SCENES,
  drawRaceWorldBackground,
  preloadVietnamBackdrops,
  type SceneDefinition,
} from '../game/backgrounds';
import { drawCottonCandyCanvas } from '../game/cottonCandyRenderer';
import type { PublicPlayer, RoomSnapshot } from '../shared/types';

interface RaceCanvasProps {
  snapshot: RoomSnapshot;
  onSceneChange?: (scene: SceneDefinition) => void;
}

interface RacerVisualState {
  player: PublicPlayer;
  displayProgress: number;
  distanceAccum: number;
  lastProgress: number;
}

interface SugarParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  radius: number;
  color: string;
}

const PARTICLE_POOL_SIZE = 180;
const labelCache = new Map<string, HTMLCanvasElement>();

function getNicknameLabelCanvas(
  shortName: string,
  finishedPlace: number | null,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${shortName}|${finishedPlace ?? 0}`;
  const cached = labelCache.get(key);
  if (cached) return cached;

  const prefix =
    finishedPlace === 1
      ? '1·'
      : finishedPlace === 2
        ? '2·'
        : finishedPlace === 3
          ? '3·'
          : '';
  const text = `${prefix}${shortName}`;

  const off = document.createElement('canvas');
  off.width = 132;
  off.height = 24;
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  ctx.font = '700 12px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.2;
  ctx.strokeStyle =
    finishedPlace === 1
      ? '#7C2D12'
      : finishedPlace === 2
        ? '#1E293B'
        : finishedPlace === 3
          ? '#431407'
          : 'rgba(28, 16, 10, 0.92)';
  ctx.strokeText(text, 66, 12);

  ctx.fillStyle =
    finishedPlace === 1
      ? '#FFE066'
      : finishedPlace === 2
        ? '#E2E8F0'
        : finishedPlace === 3
          ? '#FDBA74'
          : '#FFFDF7';
  ctx.fillText(text, 66, 12);

  labelCache.set(key, off);
  return off;
}

export function RaceCanvas({ snapshot, onSceneChange }: RaceCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapshotRef = useRef<RoomSnapshot>(snapshot);
  const onSceneChangeRef = useRef(onSceneChange);
  const lastReportedSceneRef = useRef<string>('');

  snapshotRef.current = snapshot;
  onSceneChangeRef.current = onSceneChange;

  useEffect(() => {
    preloadVietnamBackdrops();
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const racerStates = new Map<string, RacerVisualState>();
    const particles: SugarParticle[] = Array.from(
      { length: PARTICLE_POOL_SIZE },
      () => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.4,
        radius: 3,
        color: '#FFF6E8',
      }),
    );
    let particleCursor = 0;

    function spawnSugarPuff(x: number, y: number, color: string) {
      const p = particles[particleCursor];
      particleCursor = (particleCursor + 1) % PARTICLE_POOL_SIZE;
      p.active = true;
      p.x = x - 8;
      p.y = y - 4 + (Math.random() - 0.5) * 6;
      p.vx = -28 - Math.random() * 24;
      p.vy = -12 - Math.random() * 18;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.16;
      p.radius = 2.2 + Math.random() * 2.2;
      p.color = color;
    }

    let width = 1440;
    let height = 900;
    let dpr = 1;

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(320, Math.round(rect.width));
      height = Math.max(240, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };

    syncSize();
    const observer = new ResizeObserver(syncSize);
    observer.observe(container);

    let rafId = 0;
    let timerId = 0;
    let destroyed = false;
    let lastFrameMs = performance.now();

    const frame = (nowMs: number) => {
      if (destroyed) return;
      const frameStart = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;
      const timeSec = nowMs / 1000;

      const snap = snapshotRef.current;

      // Sync racer visual states with latest server snapshot
      const activeIds = new Set<string>();
      for (const p of snap.players) {
        activeIds.add(p.id);
        const existing = racerStates.get(p.id);
        if (!existing) {
          racerStates.set(p.id, {
            player: p,
            displayProgress: p.progress,
            distanceAccum: p.progress * 100,
            lastProgress: p.progress,
          });
        } else {
          existing.player = p;
        }
      }
      for (const id of racerStates.keys()) {
        if (!activeIds.has(id)) {
          racerStates.delete(id);
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Background + fixed race track
      const bgElapsed = snap.status === 'lobby' ? 0 : snap.elapsedMs;
      const { currentScene } = drawRaceWorldBackground(
        ctx,
        width,
        height,
        bgElapsed,
        snap.config.bgCycleMs,
        timeSec,
      );

      if (lastReportedSceneRef.current !== currentScene.id) {
        lastReportedSceneRef.current = currentScene.id;
        onSceneChangeRef.current?.(currentScene);
      }

      // 2. Fixed coordinate mapping: start toward left, finish clearly visible toward right
      const horizonY = Math.round(height * 0.38);
      const startX = width * 0.085;
      const finishX = width * 0.895;
      const trackSpanX = finishX - startX;
      const trackTop = horizonY + 38;
      const trackBottom = height - 22;
      const trackSpanY = Math.max(80, trackBottom - trackTop);

      drawStartLine(ctx, startX, horizonY, height);
      drawFinishLine(ctx, finishX, horizonY, height, timeSec);

      // 3. Update & sort racers vertically (back row -> front row for proper overlap depth)
      const list = Array.from(racerStates.values());
      const count = list.length;

      const packScale =
        count <= 15 ? 0.96 : count <= 40 ? 0.84 : count <= 70 ? 0.74 : 0.66;

      for (const item of list) {
        const target = item.player.progress;
        const lerpFactor = 1 - Math.exp(-12 * dt);
        const prev = item.displayProgress;
        item.displayProgress =
          Math.abs(target - prev) < 0.0005
            ? target
            : prev + (target - prev) * lerpFactor;

        const delta = Math.max(0, item.displayProgress - item.lastProgress);
        item.lastProgress = item.displayProgress;
        item.distanceAccum += delta * 140;

        if (delta > 0.0008 && Math.random() < 0.3) {
          const laneNorm = item.player.laneOrder / 99;
          const py = trackTop + laneNorm * trackSpanY;
          const px = startX + item.displayProgress * trackSpanX;
          spawnSugarPuff(px, py, 'rgba(255, 250, 240, 0.85)');
        }
      }

      // Update pooled particles
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const pt = particles[i];
        if (!pt.active) continue;
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          pt.active = false;
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        const alpha = 1 - pt.life / pt.maxLife;
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = alpha * 0.7;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius * (1 - (pt.life / pt.maxLife) * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Depth-sort solely by laneOrder (visual Y row) — NEVER alters horizontal progress
      list.sort((a, b) => a.player.laneOrder - b.player.laneOrder);

      for (const item of list) {
        const p = item.player;
        const laneNorm = p.laneOrder / 99;
        const y = trackTop + laneNorm * trackSpanY;
        const depthScale = packScale * (0.88 + laneNorm * 0.22);
        const finishAdvance = p.finishedPlace !== null ? 10 : 0;
        const x = startX + item.displayProgress * trackSpanX + finishAdvance;
        const isMoving =
          snap.status === 'racing' &&
          p.finishedPlace === null &&
          Math.abs(p.progress - item.displayProgress) > 0.0004;

        ctx.save();
        if (!p.connected && !p.isBot) {
          ctx.globalAlpha = 0.55;
        }

        drawCottonCandyCanvas(ctx, p.character, {
          x,
          y,
          scale: depthScale,
          hopPhase: item.distanceAccum,
          isMoving,
          isFinished: p.finishedPlace !== null,
          showShadow: true,
        });

        // Show compact nickname above character; when 50+ racers are bunched at start,
        // lightly fade overlapping non-leading labels so cotton candies stay visible.
        const labelCanvas = getNicknameLabelCanvas(p.shortName, p.finishedPlace);
        if (labelCanvas) {
          const isBunchedAtStart = count > 45 && item.displayProgress < 0.03;
          if (isBunchedAtStart && p.rank > 12 && p.laneOrder % 3 !== 0) {
            ctx.restore();
            continue;
          }
          const labelScale =
            count > 60
              ? Math.min(0.88, depthScale + 0.12)
              : Math.min(1.05, depthScale + 0.14);
          const lw = labelCanvas.width * labelScale;
          const lh = labelCanvas.height * labelScale;
          const labelY = y - 66 * depthScale;
          ctx.drawImage(labelCanvas, x - lw * 0.5, labelY - lh * 0.5, lw, lh);
        }
        ctx.restore();
      }

      const elapsedFrame = performance.now() - frameStart;
      if (elapsedFrame > 4 || navigator.webdriver) {
        timerId = window.setTimeout(() => {
          if (!destroyed) rafId = requestAnimationFrame(frame);
        }, 40);
      } else {
        rafId = requestAnimationFrame(frame);
      }
    };

    onSceneChangeRef.current?.(VIETNAM_SCENES[0]);
    rafId = requestAnimationFrame(frame);

    return () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      observer.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none"
      data-testid="race-canvas-container"
    >
      <canvas
        ref={canvasRef}
        className="block w-full h-full"
        data-testid="race-canvas"
      />
    </div>
  );
}

function drawStartLine(
  ctx: CanvasRenderingContext2D,
  startX: number,
  horizonY: number,
  height: number,
) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 250, 235, 0.72)';
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(startX, horizonY + 8);
  ctx.lineTo(startX, height - 10);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#8C5A2B';
  ctx.fillRect(startX - 5, horizonY - 46, 10, 56);
  ctx.fillStyle = '#D9383A';
  ctx.beginPath();
  ctx.roundRect(startX - 36, horizonY - 62, 72, 22, 6);
  ctx.fill();
  ctx.strokeStyle = '#FFD166';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#FFFDF5';
  ctx.font = '700 11px "Be Vietnam Pro", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('XUẤT PHÁT', startX, horizonY - 51);
  ctx.restore();
}

function drawFinishLine(
  ctx: CanvasRenderingContext2D,
  finishX: number,
  horizonY: number,
  height: number,
  timeSec: number,
) {
  ctx.save();
  const squareSize = 10;
  const trackHeight = height - horizonY;
  const rows = Math.ceil(trackHeight / squareSize);
  for (let r = 0; r < rows; r++) {
    const sy = horizonY + r * squareSize;
    ctx.fillStyle = r % 2 === 0 ? '#2B1810' : '#FFF9EB';
    ctx.fillRect(finishX - squareSize * 0.5, sy, squareSize * 0.5, squareSize);
    ctx.fillStyle = r % 2 === 0 ? '#FFF9EB' : '#2B1810';
    ctx.fillRect(finishX, sy, squareSize * 0.5, squareSize);
  }

  ctx.fillStyle = '#7D1919';
  ctx.fillRect(finishX - 5, horizonY - 66, 10, 74);

  const flutter = Math.sin(timeSec * 4) * 3;
  ctx.fillStyle = '#D9383A';
  ctx.strokeStyle = '#FFD166';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(finishX - 42, horizonY - 88, 84, 28, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFD166';
  ctx.font = '800 14px "Bricolage Grotesque", "Be Vietnam Pro", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ĐÍCH', finishX, horizonY - 74);

  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.moveTo(finishX, horizonY - 90);
  ctx.lineTo(finishX + 26, horizonY - 100 + flutter);
  ctx.lineTo(finishX, horizonY - 110);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
