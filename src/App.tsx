import { useEffect, useMemo, useState } from 'react';
import { MonitorPlay, Smartphone } from 'lucide-react';
import { HostView } from './components/HostView';
import { PhoneView } from './components/PhoneView';
import { ProjectorStage } from './components/ProjectorStage';
import { CottonCandyAvatar } from './components/CottonCandyAvatar';
import { ALL_CHARACTER_COMBOS, createCharacterFromCombo } from './shared/characters';

type AppMode = 'landing' | 'host' | 'phone' | 'projector';

export default function App() {
  useEffect(() => {
    const syncVisibility = () => {
      document.documentElement.dataset.candyMotionPaused = String(document.hidden);
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      delete document.documentElement.dataset.candyMotionPaused;
    };
  }, []);

  const urlParams = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const pathname =
    typeof window !== 'undefined' ? window.location.pathname : '/';
  const roomParam = urlParams.get('room')?.trim().toUpperCase() || '';
  const autostartParam = urlParams.get('autostart') === '1';
  const modeParam = urlParams.get('mode');
  const demoParam = urlParams.get('demo');

  const [mode, setMode] = useState<AppMode>(() => {
    if (pathname.startsWith('/projector') || modeParam === 'projector') {
      return 'projector';
    }
    if (pathname.startsWith('/join') || modeParam === 'phone' || roomParam) {
      return 'phone';
    }
    if (pathname.startsWith('/host') || autostartParam || modeParam === 'host' || demoParam) {
      return 'host';
    }
    return 'landing';
  });

  const [initialDemoCount, setInitialDemoCount] = useState<number | null>(() => {
    if (demoParam) {
      const parsed = Number(demoParam);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
    }
    return null;
  });

  // Five joyful cotton candy characters grouped along the sandy beach shore
  const shoreCharacters = useMemo(
    () => [
      { char: createCharacterFromCombo(ALL_CHARACTER_COMBOS[0], 'happy'), size: 138 },
      { char: createCharacterFromCombo(ALL_CHARACTER_COMBOS[3], 'cheerful'), size: 152 },
      { char: createCharacterFromCombo(ALL_CHARACTER_COMBOS[5], 'happy'), size: 174 },
      { char: createCharacterFromCombo(ALL_CHARACTER_COMBOS[8], 'wink'), size: 152 },
      { char: createCharacterFromCombo(ALL_CHARACTER_COMBOS[11], 'cheerful'), size: 138 },
    ],
    [],
  );

  if (mode === 'projector') {
    return (
      <ProjectorStage
        watchRoomCode={roomParam}
        onExitToHome={() => setMode('landing')}
      />
    );
  }

  if (mode === 'host') {
    return (
      <HostView
        initialDemoCount={initialDemoCount}
        autostart={autostartParam}
        onExitToHome={() => {
          setInitialDemoCount(null);
          setMode('landing');
        }}
      />
    );
  }

  if (mode === 'phone') {
    return (
      <PhoneView
        initialRoomCode={roomParam}
        onExitToHome={() => setMode('landing')}
      />
    );
  }

  // Full-Viewport Illustrated Festival Game Title Scene (No SaaS cards, no marketing footer)
  return (
    <main
      className="relative w-screen h-screen overflow-hidden bg-[#24140E] select-none"
      data-testid="landing-screen"
    >
      {/* Full-bleed Vietnam Scenery Backdrop anchored at the ground seam */}
      <img
        src="/assets/backgrounds/halong.webp"
        alt="Vịnh Hạ Long"
        className="absolute inset-0 w-full h-full object-cover object-[50%_58%] pointer-events-none"
        draggable={false}
      />

      {/* Soft Upper Sky Scrim for High-Contrast Bilingual Typography */}
      <div
        className="absolute inset-x-0 top-0 h-[56%] bg-gradient-to-b from-[#23140D]/62 via-[#23140D]/26 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      {/* Discreet Top-Right Host Link */}
      <div className="relative z-20 flex items-center justify-end p-5 sm:p-7">
        <button
          type="button"
          onClick={() => {
            setInitialDemoCount(null);
            setMode('host');
          }}
          className="inline-flex items-center gap-2 rounded-2xl bg-[#FFF9EE]/92 hover:bg-[#FFF9EE] text-[#2A1810] border border-[#E6CA94] border-b-4 border-b-[#CCA866] font-display text-xs sm:text-sm font-bold px-4 py-2.5 shadow-md transition-transform active:translate-y-0.5 cursor-pointer whitespace-nowrap"
        >
          <MonitorPlay className="w-4 h-4 text-[#16796F]" />
          <span>Dành cho MC · Host</span>
        </button>
      </div>

      {/* Upper Focal Title Lockup + Primary Join CTA */}
      <section className="relative z-20 flex flex-col items-center text-center px-6 pt-2 sm:pt-4">
        <h1 className="font-display text-4xl sm:text-6xl lg:text-7xl font-extrabold text-[#FFF9EE] tracking-tight drop-shadow-[0_6px_18px_rgba(36,20,14,0.65)] text-balance leading-tight">
          Hành trình xuyên Việt
        </h1>
        <p className="mt-1.5 font-display text-base sm:text-2xl font-extrabold tracking-[0.18em] text-[#FFE58F] drop-shadow-[0_3px_10px_rgba(36,20,14,0.75)] uppercase">
          VIETNAM CANDY RACE
        </p>

        <div className="mt-6 sm:mt-7">
          <button
            type="button"
            data-start="true"
            onClick={() => setMode('phone')}
            className="inline-flex items-center gap-3 rounded-2xl bg-[#E0483E] hover:bg-[#C93B32] text-[#FFF9EE] border-b-[6px] border-[#9C251D] font-display text-lg sm:text-xl font-extrabold px-8 py-4 shadow-xl transition-transform active:translate-y-0.5 cursor-pointer whitespace-nowrap"
          >
            <Smartphone className="w-5 h-5" />
            <span>Tham gia · Join</span>
          </button>
        </div>
      </section>

      {/* Focal Cotton Candy Characters Grouped Cheerfully Along the Shore */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-[6%] sm:bottom-[8%] z-10 flex items-end justify-center gap-2 sm:gap-5 px-4"
        aria-hidden="true"
      >
        {shoreCharacters.map((item, idx) => (
          <div
            key={item.char.comboKey}
            className={`${idx === 0 || idx === 4 ? 'hidden sm:block' : 'block'}`}
          >
            <CottonCandyAvatar character={item.char} size={item.size} idle expressive motionId={`title-${item.char.spriteId}`} />
          </div>
        ))}
      </div>
    </main>
  );
}
