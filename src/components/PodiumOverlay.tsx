import { useEffect, useRef } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import { CottonCandyAvatar } from './CottonCandyAvatar';
import type { PublicPlayer, RoomSnapshot } from '../shared/types';

interface PodiumOverlayProps {
  snapshot: RoomSnapshot;
  isHost: boolean;
  onPlayAgain: () => void;
  onNewRoom: () => void;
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

  // Lightweight celebratory confetti loop for podium
  useEffect(() => {
    const canvas = confettiCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const colors = ['#E63946', '#FFD166', '#2A9D8F', '#FF8FAB', '#F77F00', '#FFF8E7'];
    const pieces = Array.from({ length: 110 }, (_, i) => ({
      x: Math.random() * canvas.width,
      y: -Math.random() * canvas.height,
      w: 6 + (i % 5) * 2,
      h: 4 + (i % 4) * 2,
      vy: 90 + Math.random() * 140,
      vx: (Math.random() - 0.5) * 55,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 6,
      color: colors[i % colors.length],
    }));

    let raf = 0;
    let timer = 0;
    let destroyed = false;
    let last = performance.now();
    const tick = (now: number) => {
      if (destroyed) return;
      const frameStart = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const p of pieces) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        if (p.y > canvas.height + 20) {
          p.y = -20;
          p.x = Math.random() * canvas.width;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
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

  // Layout order: 2nd left, 1st center, 3rd right
  const slots: {
    place: 1 | 2 | 3;
    player: PublicPlayer | null;
    pedestalHeight: string;
    pedestalBg: string;
    labelColor: string;
    delayMs: string;
  }[] = [
    {
      place: 2,
      player: second,
      pedestalHeight: 'h-32 sm:h-40',
      pedestalBg: 'bg-gradient-to-b from-slate-200 to-slate-400 text-slate-900',
      labelColor: 'text-slate-200',
      delayMs: '120ms',
    },
    {
      place: 1,
      player: first,
      pedestalHeight: 'h-44 sm:h-52',
      pedestalBg: 'bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 text-amber-950',
      labelColor: 'text-amber-300',
      delayMs: '0ms',
    },
    {
      place: 3,
      player: third,
      pedestalHeight: 'h-24 sm:h-32',
      pedestalBg: 'bg-gradient-to-b from-orange-300 to-amber-700 text-orange-950',
      labelColor: 'text-orange-200',
      delayMs: '240ms',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#1C100B]/85 px-4 py-6 text-[#FFF8EB]"
      data-testid="podium-overlay"
    >
      <canvas
        ref={confettiCanvasRef}
        className="pointer-events-none fixed inset-0 z-0"
      />

      <div className="relative z-10 w-full max-w-4xl flex flex-col items-center">
        <div className="flex items-center gap-2 text-amber-300 text-sm font-semibold tracking-wide">
          <Trophy className="w-5 h-5" />
          <span>Bảng Vinh Danh Lễ Hội</span>
          {snapshot.isDemo && (
            <>
              <span aria-hidden="true">·</span>
              <span>Chế độ thử nghiệm</span>
            </>
          )}
        </div>

        <h2 className="mt-1 font-display text-3xl sm:text-5xl font-extrabold text-center text-[#FFF9EB] text-balance">
          Chúc Mừng Top 3 Về Đích!
        </h2>

        {/* Podium Stages: 2nd Left, 1st Center, 3rd Right */}
        <div className="mt-8 w-full grid grid-cols-3 items-end gap-3 sm:gap-6 max-w-3xl">
          {slots.map((slot) => {
            if (!slot.player) {
              return (
                <div
                  key={slot.place}
                  className="flex flex-col items-center opacity-25"
                >
                  <div
                    className={`w-full ${slot.pedestalHeight} rounded-t-2xl ${slot.pedestalBg} flex flex-col items-center justify-center border-t-4 border-white/40`}
                  >
                    <span className="font-display text-3xl font-extrabold">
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
                className="animate-podium-rise flex flex-col items-center"
              >
                <div className="mb-2 flex flex-col items-center text-center">
                  <CottonCandyAvatar
                    character={slot.player.character}
                    size={slot.place === 1 ? 124 : 98}
                    animate
                    isFinished
                  />
                  <p className="mt-1 font-display text-base sm:text-xl font-bold text-white max-w-[160px] truncate">
                    {slot.player.nickname}
                  </p>
                  <p className={`font-mono-num text-xs sm:text-sm font-semibold ${slot.labelColor}`}>
                    {formatFinishSeconds(slot.player.finishTimeMs)}
                  </p>
                </div>

                <div
                  className={`w-full ${slot.pedestalHeight} rounded-t-2xl ${slot.pedestalBg} flex flex-col items-center justify-center shadow-2xl border-t-4 border-white/50`}
                >
                  <span className="font-display text-4xl sm:text-5xl font-extrabold leading-none">
                    {slot.place}
                  </span>
                  <span className="mt-1 text-xs font-bold uppercase tracking-wider opacity-85">
                    Hạng {slot.place}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Host Action Controls */}
        {isHost && (
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={onPlayAgain}
              data-start="true"
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#2C1810] font-bold px-6 py-3 text-base shadow-lg transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" />
              <span>Đua ván mới</span>
            </button>
            <button
              type="button"
              onClick={onNewRoom}
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold px-5 py-3 text-sm border border-white/20 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Tạo phòng mới</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
