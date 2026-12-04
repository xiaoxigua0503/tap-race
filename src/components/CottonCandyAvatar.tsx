import { useEffect, useRef } from 'react';
import { drawCottonCandyCanvas } from '../game/cottonCandyRenderer';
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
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
        y: size * 0.88,
        scale: size / 84,
        hopPhase: animate ? t * 6.5 : 0,
        isMoving: animate,
        isFinished,
        showShadow: true,
      });
      if (animate) {
        rafId = requestAnimationFrame(render);
      }
    };

    render(start);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [character, size, animate, isFinished]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className={`block shrink-0 ${className}`}
      aria-label={character.displayLabel}
    />
  );
}
