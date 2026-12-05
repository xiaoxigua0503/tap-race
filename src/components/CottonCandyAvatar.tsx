import { useEffect, useRef, useState } from 'react';
import {
  isSoftwareCanvasMode,
  onImageReady,
  preloadAllGameAssets,
} from '../game/assetsRegistry';
import { drawCottonCandyCanvas } from '../game/cottonCandyRenderer';
import { COTTON_SPRITE_BY_ID } from '../shared/characters';
import type { CottonCharacter } from '../shared/types';

interface CottonCandyAvatarProps {
  character: CottonCharacter;
  size?: number;
  animate?: boolean;
  isFinished?: boolean;
  className?: string;
}

export function CottonCandyAvatar({
  character,
  size = 80,
  animate = false,
  isFinished = false,
  className = '',
}: CottonCandyAvatarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [spriteReadyTick, setSpriteReadyTick] = useState(0);

  const spriteUrl =
    character.spriteUrl ||
    COTTON_SPRITE_BY_ID[character.spriteId]?.url ||
    '/assets/characters/candy_01.webp';

  useEffect(() => {
    void preloadAllGameAssets();
    if (!animate) return;
    return onImageReady(spriteUrl, () => {
      setSpriteReadyTick((t) => t + 1);
    });
  }, [spriteUrl, animate]);

  useEffect(() => {
    if (!animate) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', {
      willReadFrequently: isSoftwareCanvasMode(),
    });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(size * dpr);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }

    let rafId = 0;
    const start = performance.now();

    const render = (now: number) => {
      const t = (now - start) / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      drawCottonCandyCanvas(ctx, character, {
        x: size * 0.5,
        y: size * 0.89,
        scale: size / 96,
        hopPhase: t * 6.5,
        isMoving: true,
        isFinished,
        showShadow: true,
      });
      rafId = requestAnimationFrame(render);
    };

    render(start);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [character, size, animate, isFinished, spriteReadyTick]);

  // Static lobby/card avatars render lightweight <img> directly without allocating 100 GPU canvas surfaces
  if (!animate) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`relative shrink-0 select-none ${className}`}
        aria-label={character.displayLabel}
      >
        <div
          style={{
            width: Math.round(size * 0.44),
            height: Math.max(6, Math.round(size * 0.13)),
            left: '50%',
            bottom: Math.round(size * 0.04),
            transform: 'translateX(-50%)',
          }}
          className="absolute rounded-full bg-[#361E0E]/25"
          aria-hidden="true"
        />
        <img
          src={spriteUrl}
          alt={character.displayLabel}
          width={size}
          height={size}
          draggable={false}
          className="relative z-10 w-full h-full object-contain block"
        />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className={`block shrink-0 ${className}`}
      aria-label={character.displayLabel}
    />
  );
}
