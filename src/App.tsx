import { useMemo, useState } from 'react';
import { MonitorPlay, Smartphone, Sparkles } from 'lucide-react';
import { HostView } from './components/HostView';
import { PhoneView } from './components/PhoneView';
import { CottonCandyAvatar } from './components/CottonCandyAvatar';
import { createCharacterFromCombo, ALL_CHARACTER_COMBOS } from './shared/characters';

type AppMode = 'landing' | 'host' | 'phone';

export default function App() {
  const urlParams = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const roomParam = urlParams.get('room')?.trim().toUpperCase() || '';
  const autostartParam = urlParams.get('autostart') === '1';
  const modeParam = urlParams.get('mode');
  const demoParam = urlParams.get('demo');

  const [mode, setMode] = useState<AppMode>(() => {
    if (roomParam || modeParam === 'phone') return 'phone';
    if (autostartParam || modeParam === 'host' || demoParam) return 'host';
    return 'landing';
  });

  const [initialDemoCount, setInitialDemoCount] = useState<number | null>(() => {
    if (demoParam) {
      const parsed = Number(demoParam);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
    }
    return null;
  });

  const showcaseCharacters = useMemo(
    () => [
      createCharacterFromCombo(ALL_CHARACTER_COMBOS[1], 'happy'),
      createCharacterFromCombo(ALL_CHARACTER_COMBOS[55], 'cheerful'),
      createCharacterFromCombo(ALL_CHARACTER_COMBOS[112], 'wink'),
    ],
    [],
  );

  if (mode === 'host') {
    return (
      <HostView
        initialDemoCount={initialDemoCount}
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

  // Festive Vietnamese Game Title Entry Screen
  return (
    <main
      className="min-h-screen bg-[#FBF4E6] text-[#2C1810] flex flex-col justify-between px-6 py-10"
      data-testid="landing-screen"
    >
      <div className="max-w-5xl w-full mx-auto flex-1 flex flex-col justify-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7">
            <p className="text-sm font-semibold text-[#B8292F]">
              Lễ Hội Văn Hóa Việt Nam · Đua Tốc Độ Tập Thể
            </p>
            <h1 className="mt-2 font-display text-4xl sm:text-6xl font-extrabold leading-tight text-[#2C1810] text-balance">
              Hành trình xuyên Việt
            </h1>
            <p className="mt-4 text-base sm:text-lg text-[#5C4033] max-w-xl leading-relaxed">
              Cuộc đua kẹo bông gòn thời gian thực cho tối đa 100 người chơi cùng lúc. Quét mã QR bằng điện thoại và chạm thật nhanh để đưa kẹo bông gòn băng qua Hạ Long, Tràng An, Huế, Hội An và Miền Tây!
            </p>

            {/* Primary Actions */}
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                data-start="true"
                onClick={() => {
                  setInitialDemoCount(null);
                  setMode('host');
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#D9383A] hover:bg-[#BE2B2D] text-white font-display text-base font-bold px-5 py-3.5 shadow-md transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                <MonitorPlay className="w-5 h-5" />
                <span>Mở màn hình chính (Chủ phòng)</span>
              </button>

              <button
                type="button"
                onClick={() => setMode('phone')}
                className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-[#FFF5E1] text-[#2C1810] border border-[#DFCBB0] font-display text-base font-bold px-5 py-3.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <Smartphone className="w-5 h-5 text-[#B8292F]" />
                <span>Tham gia bằng điện thoại</span>
              </button>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3 text-sm text-[#6E4F40]">
              <span>Xem thử ngay:</span>
              <button
                type="button"
                onClick={() => {
                  setInitialDemoCount(60);
                  setMode('host');
                }}
                className="inline-flex items-center gap-1.5 font-bold text-[#B8292F] hover:underline cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Chạy thử đường đua 60 vận động viên</span>
              </button>
            </div>
          </div>

          {/* Right Showcase Card: Cotton Candy Trio */}
          <div className="lg:col-span-5 rounded-3xl bg-[#FFFDF8] border border-[#E5D5BA] p-6 sm:p-8 shadow-sm">
            <div className="flex items-end justify-center gap-3 py-4">
              {showcaseCharacters.map((char, idx) => (
                <div key={char.comboKey} className="flex flex-col items-center">
                  <CottonCandyAvatar
                    character={char}
                    size={idx === 1 ? 118 : 96}
                    animate
                  />
                </div>
              ))}
            </div>
            <div className="mt-4 pt-4 border-t border-[#EFE3CE] text-center">
              <p className="font-display text-lg font-bold text-[#2C1810]">
                288+ tạo hình kẹo bông gòn độc đáo
              </p>
              <p className="mt-1 text-sm text-[#6E4F40]">
                Nón lá · Khăn rằn · Hoa mai · Vị cốm, dâu, xoài cát, hoa sen
              </p>
            </div>
          </div>
        </div>
      </div>

      <footer className="max-w-5xl w-full mx-auto pt-6 border-t border-[#E5D5BA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#7A5B47]">
        <span>Hành trình xuyên Việt · Hỗ trợ tối đa 100 người chơi đồng thời</span>
        <span>Hạ Long · Tràng An · Huế · Hội An · Miền Tây</span>
      </footer>
    </main>
  );
}
