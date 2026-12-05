import { advanceVisualProgress } from '../game/progressInterpolation';
import { markRendered } from '../network/socketClient';
import { createCandyIdleProfile, type CandyIdleProfile } from '../game/candyIdleMotion';
import { useEffect, useRef } from 'react';
import { isSoftwareCanvasMode } from '../game/assetsRegistry';
import {
  SCENE_SEAM_RATIO,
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
  targetProgress: number;
  targetUpdatedAtMs: number;
  lobbyBlend: number; // 1 in lobby gathering area, glides smoothly to 0 at start line
  distanceAccum: number;
  lastProgress: number;
  lastMovedAtMs: number;
  idleProfile: CandyIdleProfile;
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

const PARTICLE_POOL_SIZE = 160;

function getLabelText(shortName: string, finishedPlace: number | null): string {
  const prefix =
    finishedPlace === 1
      ? '1·'
      : finishedPlace === 2
        ? '2·'
        : finishedPlace === 3
          ? '3·'
          : '';
  return `${prefix}${shortName}`;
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
    void preloadVietnamBackdrops();
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const softwareMode = isSoftwareCanvasMode();
    const ctx = canvas.getContext('2d', {
      alpha: false,
      willReadFrequently: softwareMode,
    });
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
      p.y = y - 3 + (Math.random() - 0.5) * 5;
      p.vx = -26 - Math.random() * 22;
      p.vy = -10 - Math.random() * 14;
      p.life = 0;
      p.maxLife = 0.26 + Math.random() * 0.14;
      p.radius = 2 + Math.random() * 1.8;
      p.color = color;
    }

    let width = 1440;
    let height = 900;
    let dpr = 1;

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(320, Math.round(rect.width));
      height = Math.max(240, Math.round(rect.height));
      dpr = softwareMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };

    syncSize();
    const observer = new ResizeObserver(syncSize);
    observer.observe(container);

    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId = 0;
    let timerId = 0;
    let destroyed = false;
    let lastFrameMs = performance.now();
    let visualRoundId = snapshotRef.current.roundId;

    const frame = (nowMs: number) => {
      if (destroyed || document.hidden) return;
      const frameStart = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;
      const timeSec = nowMs / 1000;

      const snap = snapshotRef.current;
      if(snap.roundId!==visualRoundId){racerStates.clear();visualRoundId=snap.roundId;}

      // Sync racer visual states with latest server snapshot
      const activeIds = new Set<string>();
      for (const p of snap.players) {
        activeIds.add(p.id);
        const existing = racerStates.get(p.id);
        if (!existing) {
          racerStates.set(p.id, {
            player: p,
            displayProgress: p.progress,
            targetProgress:p.progress,targetUpdatedAtMs:nowMs,
            lobbyBlend: snap.status === 'lobby' ? 1 : 0,
            distanceAccum: p.progress * 100,
            lastProgress: p.progress,
            lastMovedAtMs: 0,
            idleProfile: createCandyIdleProfile(p.id),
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

      // 1. Direct WebP background + soft crossfade synced at SCENE_SEAM_RATIO
      const bgElapsed = snap.status === 'lobby' ? 0 : snap.elapsedMs;
      const { currentScene, seamY } = drawRaceWorldBackground(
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
      const horizonY = seamY || Math.round(height * SCENE_SEAM_RATIO);
      const startX = width * 0.085;
      const finishX = width * 0.895;
      const trackSpanX = finishX - startX;
      const trackTop = horizonY + 30;
      const trackBottom = height - 18;
      const trackSpanY = Math.max(80, trackBottom - trackTop);

      if (snap.status !== 'lobby') {
        drawStartLine(ctx, startX, horizonY, height);
        drawFinishLine(ctx, finishX, horizonY, height, timeSec);
      }

      // 3. Update & sort racers vertically (back row -> front row for proper overlap depth)
      const list = Array.from(racerStates.values());
      const count = list.length;

      const packScale =
        count <= 12 ? 0.98 : count <= 30 ? 0.84 : count <= 60 ? 0.72 : 0.61;

      for (const item of list) {
        const targetBlend = snap.status === 'lobby' ? 1 : 0;
        const blendLerp = 1 - Math.exp(-7 * dt);
        item.lobbyBlend =
          Math.abs(targetBlend - item.lobbyBlend) < 0.004
            ? targetBlend
            : item.lobbyBlend + (targetBlend - item.lobbyBlend) * blendLerp;

        const target = item.player.progress;
        if(item.targetProgress!==target){item.targetProgress=target;item.targetUpdatedAtMs=nowMs;}
        item.displayProgress=advanceVisualProgress(item.displayProgress,target,dt,(nowMs-item.targetUpdatedAtMs));

        const delta = Math.max(0, item.displayProgress - item.lastProgress);
        item.lastProgress = item.displayProgress;
        if (delta > 0.00015) {
          item.lastMovedAtMs = nowMs;
        }
        item.distanceAccum += delta * 145;

        if (delta > 0.0008 && Math.random() < 0.25) {
          const laneNorm = item.player.laneOrder / 99;
          const py = trackTop + laneNorm * trackSpanY;
          const px = startX + item.displayProgress * trackSpanX;
          spawnSugarPuff(px, py, 'rgba(255, 246, 232, 0.82)');
        }
      }

      // Update pooled dust/sugar particles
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
        ctx.globalAlpha = alpha * 0.65;
        ctx.beginPath();
        ctx.arc(
          pt.x,
          pt.y,
          pt.radius * (1 - (pt.life / pt.maxLife) * 0.4),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Depth-sort solely by laneOrder (visual Y row) — NEVER alters horizontal progress
      list.sort((a, b) => a.player.laneOrder - b.player.laneOrder);

      // Collect label candidates to draw in a non-overlapping pass after all sprites
      interface LabelCandidate {
        x: number;
        y: number;
        scale: number;
        rank: number;
        finishedPlace: number | null;
        text: string;
      }
      const labelCandidates: LabelCandidate[] = [];

      const gatherLeft = width * 0.35;
      const gatherRight = width * 0.93;

      for (const item of list) {
        const p = item.player;
        const laneNorm = p.laneOrder / 99;
        const y = trackTop + laneNorm * trackSpanY;
        const depthScale = packScale * (0.86 + laneNorm * 0.24);
        const finishAdvance = p.finishedPlace !== null ? 10 : 0;

        // Scenic gathering spot stays clear of the left QR plaque, smoothly gliding to startX on countdown
        const colNorm = ((p.laneOrder * 53 + 19) % 100) / 99;
        const gatherX = gatherLeft + colNorm * (gatherRight - gatherLeft);
        const raceX = startX + item.displayProgress * trackSpanX + finishAdvance;
        const x =
          item.lobbyBlend > 0.004
            ? raceX + (gatherX - raceX) * item.lobbyBlend
            : raceX;

        const isGlidingToStart = snap.status === 'countdown' && item.lobbyBlend > 0.02;
        const isMoving =
          isGlidingToStart ||
          (snap.status === 'racing' &&
            p.finishedPlace === null &&
            (Math.abs(p.progress - item.displayProgress) > 0.0003 ||
              nowMs - item.lastMovedAtMs < 240));

        ctx.save();
        if (!p.connected && !p.isBot) {
          ctx.globalAlpha = 0.58;
        }

        const hopPhase = isMoving
          ? item.distanceAccum + timeSec * 4.5
          : timeSec * 2.1 + p.laneOrder * 0.45;

        drawCottonCandyCanvas(ctx, p.character, {
          x,
          y,
          scale: depthScale,
          hopPhase,
          isMoving,
          isFinished: p.finishedPlace !== null,
          calmIdle: snap.status === 'lobby',
          idleProfile: item.idleProfile,
          idleTime: timeSec,
          idleIntensity: count > 60 ? 0.5 : count > 30 ? 0.65 : 0.85,
          idleAmount: item.lobbyBlend,
          reducedMotion: motionPreference.matches,
          showShadow: true,
        });
        ctx.restore();

        const labelScale =
          count > 60
            ? Math.min(0.84, depthScale + 0.1)
            : Math.min(1.0, depthScale + 0.12);
        labelCandidates.push({
          x,
          y: Math.max(horizonY + 12, y - 88 * depthScale),
          scale: labelScale,
          rank: p.rank,
          finishedPlace: p.finishedPlace,
          text: getLabelText(p.shortName, p.finishedPlace),
        });
      }

      // Draw compact nickname labels cleanly above sprites, skipping dense overlaps
      // while prioritizing podium finishers and Top 10 leaders.
      labelCandidates.sort((a, b) => {
        const af = a.finishedPlace ?? 999;
        const bf = b.finishedPlace ?? 999;
        if (af !== bf) return af - bf;
        return a.rank - b.rank;
      });
      const placedLabels: { x: number; y: number; hw: number; hh: number }[] = [];
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (const cand of labelCandidates) {
        const fontSize = Math.max(9.5, Math.round(11 * cand.scale * 10) / 10);
        const estWidth = Math.max(46, cand.text.length * fontSize * 0.64);
        const hw = estWidth * 0.56 + 6;
        const hh = fontSize * 0.95 + 5;
        const isTop3 = cand.finishedPlace !== null && cand.finishedPlace <= 3;

        let collides = false;
        if (!isTop3) {
          for (const placed of placedLabels) {
            if (
              Math.abs(cand.x - placed.x) < hw + placed.hw &&
              Math.abs(cand.y - placed.y) < hh + placed.hh
            ) {
              collides = true;
              break;
            }
          }
        }
        if (collides) continue;
        placedLabels.push({ x: cand.x, y: cand.y, hw, hh });

        ctx.font = `700 ${fontSize}px "Be Vietnam Pro", system-ui, sans-serif`;
        ctx.lineWidth = 3;
        ctx.strokeStyle =
          cand.finishedPlace === 1
            ? '#7C2D12'
            : cand.finishedPlace === 2
              ? '#1E293B'
              : cand.finishedPlace === 3
                ? '#431407'
                : 'rgba(28, 16, 10, 0.94)';
        ctx.strokeText(cand.text, cand.x, cand.y);
        ctx.fillStyle =
          cand.finishedPlace === 1
            ? '#FFE066'
            : cand.finishedPlace === 2
              ? '#E2E8F0'
              : cand.finishedPlace === 3
                ? '#FDBA74'
                : '#FFFDF7';
        ctx.fillText(cand.text, cand.x, cand.y);
      }
      ctx.restore();

      markRendered(snap);
      const elapsedFrame = performance.now() - frameStart;
      if (softwareMode || elapsedFrame > 6) {
        const yieldMs = softwareMode ? 80 : Math.min(45, Math.round(elapsedFrame * 1.5));
        timerId = window.setTimeout(() => {
          if (!destroyed) rafId = requestAnimationFrame(frame);
        }, yieldMs);
      } else {
        rafId = requestAnimationFrame(frame);
      }
    };

    onSceneChangeRef.current?.(VIETNAM_SCENES[0]);
    const syncVisibility = () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      lastFrameMs = performance.now();
      if (!document.hidden) rafId = requestAnimationFrame(frame);
    };
    document.addEventListener('visibilitychange', syncVisibility);
    syncVisibility();

    return () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      observer.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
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
  ctx.lineWidth = 3.5;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(startX, horizonY + 8);
  ctx.lineTo(startX, height - 10);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#8C5A2B';
  ctx.fillRect(startX - 4, horizonY - 44, 8, 52);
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
    ctx.fillStyle = r % 2 === 0 ? 'rgba(43, 24, 16, 0.85)' : 'rgba(255, 249, 235, 0.9)';
    ctx.fillRect(finishX - squareSize * 0.5, sy, squareSize * 0.5, squareSize);
    ctx.fillStyle = r % 2 === 0 ? 'rgba(255, 249, 235, 0.9)' : 'rgba(43, 24, 16, 0.85)';
    ctx.fillRect(finishX, sy, squareSize * 0.5, squareSize);
  }

  ctx.fillStyle = '#7D1919';
  ctx.fillRect(finishX - 4.5, horizonY - 66, 9, 74);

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
