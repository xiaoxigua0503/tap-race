import { useEffect, useRef } from 'react';
import { RotateCcw, PlusCircle, Trophy } from 'lucide-react';
import { isSoftwareCanvasMode } from '../game/assetsRegistry';
import { CottonCandyAvatar } from './CottonCandyAvatar';
import type { PublicPlayer, RoomSnapshot } from '../shared/types';

interface PodiumOverlayProps {
  snapshot: RoomSnapshot;
  isHost: boolean;
  onPlayAgain?: () => void;
  onNewRoom?: () => void;
}

function formatFinishSeconds(ms: number | null): string {
  if (ms === null) return '--';
  return `${(ms / 1000).toFixed(2)}s`;
}

export function PodiumOverlay({
  snapshot,
  isHost,
  onPlayAgain,
  onNewRoom,
}: PodiumOverlayProps) {
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Brief celebratory confetti burst that settles naturally after ~4.5 seconds
  useEffect(() => {
    const canvas = confettiCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', {
      willReadFrequently: isSoftwareCanvasMode(),
    });
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const colors = ['#E0483E', '#F5B82E', '#16796F', '#FF9F89', '#FFF6E3'];
    const pieces = Array.from({ length: 90 }, (_, i) => ({
      x: Math.random() * canvas.width,
      y: -Math.random() * canvas.height * 0.7 - 20,
      w: 7 + (i % 4) * 2,
      h: 4 + (i % 3) * 2,
      vy: 120 + Math.random() * 140,
      vx: (Math.random() - 0.5) * 65,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 6,
      color: colors[i % colors.length],
    }));

    let raf = 0;
    let timer = 0;
    let destroyed = false;
    const startMs = performance.now();
    let last = startMs;

    const tick = (now: number) => {
      if (destroyed) return;
      const frameStart = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const elapsedSec = (now - startMs) / 1000;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let anyVisible = false;
      const fadeAlpha = elapsedSec > 3.6 ? Math.max(0, 1 - (elapsedSec - 3.6) / 1.2) : 1;

      for (const p of pieces) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        if (elapsedSec < 2.2 && p.y > canvas.height + 20) {
          p.y = -20;
          p.x = Math.random() * canvas.width;
        }
        if (p.y <= canvas.height + 24 && fadeAlpha > 0.02) {
          anyVisible = true;
          ctx.save();
          ctx.globalAlpha = fadeAlpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
      }

      if (!anyVisible || elapsedSec > 5) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }

      if (performance.now() - frameStart > 5) {
        timer = window.setTimeout(() => {
          if (!destroyed) raf = requestAnimationFrame(tick);
        }, 30);
      } else {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => {
      destroyed = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const first = snapshot.podium.find((p) => p.finishedPlace === 1) ?? null;
  const second = snapshot.podium.find((p) => p.finishedPlace === 2) ?? null;
  const third = snapshot.podium.find((p) => p.finishedPlace === 3) ?? null;

  // Stage podium order: 2nd left, 1st center & largest, 3rd right
  const slots: {
    place: 1 | 2 | 3;
    player: PublicPlayer | null;
    pedestalHeight: string;
    pedestalStyle: string;
    rankBadgeStyle: string;
    delayMs: string;
    avatarSize: number;
  }[] = [
    {
      place: 2,
      player: second,
      pedestalHeight: 'h-32 sm:h-40',
      pedestalStyle:
        'bg-gradient-to-b from-[#E5F2EF] via-[#C5E0DA] to-[#8FB9B0] text-[#103E38] border-t-4 border-[#FFFFFF]/80 border-b-4 border-b-[#5F8E85]',
      rankBadgeStyle: 'bg-[#16796F] text-[#FFF9EE]',
      delayMs: '120ms',
      avatarSize: 108,
    },
    {
      place: 1,
      player: first,
      pedestalHeight: 'h-44 sm:h-52',
      pedestalStyle:
        'bg-gradient-to-b from-[#FFE58F] via-[#F2BC3B] to-[#D48D14] text-[#3B1E08] border-t-4 border-[#FFF8DC] border-b-4 border-b-[#9B6208]',
      rankBadgeStyle: 'bg-[#E0483E] text-[#FFF9EE]',
      delayMs: '0ms',
      avatarSize: 140,
    },
    {
      place: 3,
      player: third,
      pedestalHeight: 'h-24 sm:h-32',
      pedestalStyle:
        'bg-gradient-to-b from-[#FFD2C2] via-[#EF9B83] to-[#C96B52] text-[#3E160D] border-t-4 border-[#FFF2EC]/80 border-b-4 border-b-[#9A4732]',
      rankBadgeStyle: 'bg-[#B93A32] text-[#FFF9EE]',
      delayMs: '240ms',
      avatarSize: 98,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#23140D]/88 px-4 py-6 text-[#FFF9EE]"
      data-testid="podium-overlay"
    >
      <canvas
        ref={confettiCanvasRef}
        className="pointer-events-none fixed inset-0 z-0"
      />

      <div className="relative z-10 w-full max-w-4xl flex flex-col items-center">
        <div className="inline-flex items-center gap-2 text-[#F7C948] font-display text-sm sm:text-base font-bold tracking-wide">
          <Trophy className="w-5 h-5" />
          <span>Về đích! · Finished!</span>
        </div>

        <h2 className="mt-1 font-display text-4xl sm:text-6xl font-extrabold text-center text-[#FFF9EE] tracking-tight text-balance">
          Chúc mừng!
        </h2>
        <p className="mt-0.5 font-display text-base sm:text-xl font-bold text-[#F5DFC0] tracking-wide">
          Congratulations!
        </p>

        {/* Three-Tier Podium: 2nd Left, 1st Center Largest, 3rd Right */}
        <div className="mt-6 sm:mt-8 w-full grid grid-cols-3 items-end gap-3 sm:gap-6 max-w-3xl">
          {slots.map((slot) => {
            if (!slot.player) {
              return (
                <div
                  key={slot.place}
                  className="flex flex-col items-center opacity-30"
                >
                  <div
                    className={`w-full ${slot.pedestalHeight} rounded-t-3xl ${slot.pedestalStyle} flex flex-col items-center justify-center shadow-xl`}
                  >
                    <span className="font-display text-3xl sm:text-4xl font-extrabold">
                      {slot.place}
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={slot.place}
                style={{ animationDelay: slot.delayMs }}
                className="animate-podium-rise flex flex-col items-center min-w-0"
              >
                <div className="mb-2.5 flex flex-col items-center text-center w-full px-1">
                  <CottonCandyAvatar
                    character={slot.player.character}
                    size={slot.avatarSize}
                    animate
                    isFinished
                  />
                  <p
                    className={`mt-1.5 font-display font-extrabold text-[#FFF9EE] leading-snug break-words line-clamp-2 max-w-[230px] ${
                      slot.place === 1 ? 'text-xl sm:text-2xl' : 'text-base sm:text-xl'
                    }`}
                    title={slot.player.nickname}
                  >
                    {slot.player.nickname}
                  </p>
                  <p className="mt-0.5 font-mono-num text-xs sm:text-sm font-bold text-[#F7C948]">
                    {formatFinishSeconds(slot.player.finishTimeMs)}
                  </p>
                </div>

                <div
                  className={`w-full ${slot.pedestalHeight} rounded-t-3xl ${slot.pedestalStyle} flex flex-col items-center justify-center shadow-2xl px-2`}
                >
                  <span
                    className={`inline-flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-2xl ${slot.rankBadgeStyle} font-display text-2xl sm:text-3xl font-extrabold shadow-sm`}
                  >
                    {slot.place}
                  </span>
                  <span className="mt-1.5 font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider opacity-90">
                    Hạng {slot.place}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Host-only Replay / New Room Actions */}
        {isHost && (onPlayAgain || onNewRoom) && (
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3.5">
            {onPlayAgain && (
              <button
                type="button"
                onClick={onPlayAgain}
                data-start="true"
                className="inline-flex items-center gap-2 rounded-2xl bg-[#E0483E] hover:bg-[#C93B32] text-[#FFF9EE] border-b-4 border-[#9C251D] font-display font-extrabold px-6 py-3 text-base shadow-lg transition-transform active:translate-y-0.5 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-5 h-5" />
                <span>Đua ván mới · Race Again</span>
              </button>
            )}
            {onNewRoom && (
              <button
                type="button"
                onClick={onNewRoom}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#FFF9EE] hover:bg-[#F5EBD8] text-[#2A1810] border-b-4 border-[#D6C2A3] font-display font-bold px-5 py-3 text-sm shadow-md transition-transform active:translate-y-0.5 whitespace-nowrap cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-[#16796F]" />
                <span>Tạo phòng mới · New Room</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
