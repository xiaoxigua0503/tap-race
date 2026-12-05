import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { io, type Socket } from 'socket.io-client';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { preloadAllGameAssets } from '../game/assetsRegistry';
import type { SceneDefinition } from '../game/backgrounds';
import { buildPlayerJoinUrl } from '../shared/publicUrl';
import type { PublicPlayer, RoomSnapshot } from '../shared/types';
import { PodiumOverlay } from './PodiumOverlay';
import { RaceCanvas } from './RaceCanvas';

interface ProjectorStageProps {
  /** Required when mounted directly at /projector?room=CODE */
  watchRoomCode?: string;
  /** Provided when Host Console or Demo mode drives the stage directly */
  externalSnapshot?: RoomSnapshot | null;
  isHost?: boolean;
  externalJoinUrl?: string;
  onStartRace?: () => void;
  onAbortRace?: () => void;
  onPlayAgain?: () => void;
  onNewRoom?: () => void;
  onBackToConsole?: () => void;
  onExitToHome?: () => void;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function ProjectorStage({
  watchRoomCode,
  externalSnapshot,
  isHost = false,
  externalJoinUrl,
  onStartRace,
  onAbortRace,
  onPlayAgain,
  onNewRoom,
  onBackToConsole,
  onExitToHome,
}: ProjectorStageProps) {
  const stageRootRef = useRef<HTMLDivElement | null>(null);
  const [watchedSnapshot, setWatchedSnapshot] = useState<RoomSnapshot | null>(null);
  const [watchError, setWatchError] = useState<string>('');
  const [publicUrl, setPublicUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [currentScene, setCurrentScene] = useState<SceneDefinition | null>(null);
  const [showGoFlash, setShowGoFlash] = useState<boolean>(false);
  const [confirmAbort, setConfirmAbort] = useState<boolean>(false);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(
    () => soundEngine.isUnlocked(),
  );
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const prevCountdownRef = useRef<number | null>(null);
  const prevStatusRef = useRef<string | null>(null);

  const isStandaloneWatcher = Boolean(watchRoomCode) && externalSnapshot === undefined;
  const snapshot = externalSnapshot !== undefined ? externalSnapshot : watchedSnapshot;

  // Preload 5 scenes & 12 sprites, and fetch public URL when running standalone
  useEffect(() => {
    void preloadAllGameAssets();
    if (externalJoinUrl !== undefined) return;
    fetch('/api/public-url')
      .then((r) => r.json())
      .then((data: { ok?: boolean; publicUrl?: string }) => {
        if (data?.ok && data?.publicUrl) {
          setPublicUrl(String(data.publicUrl).replace(/\/+$/, ''));
        } else {
          setPublicUrl('');
        }
      })
      .catch(() => setPublicUrl(''));
  }, [externalJoinUrl]);

  // Read-only Socket.IO watcher when opened directly on /projector?room=CODE
  useEffect(() => {
    if (!isStandaloneWatcher || !watchRoomCode) return;

    const sock: Socket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
    });

    sock.on('connect', () => {
      sock.emit(
        'projector:watch',
        { roomCode: watchRoomCode },
        (res: { ok: boolean; error?: string; snapshot?: RoomSnapshot }) => {
          if (!res?.ok || !res.snapshot) {
            setWatchError(
              res?.error || 'Không tìm thấy phòng đua đang hoạt động.',
            );
            return;
          }
          setWatchError('');
          setWatchedSnapshot(res.snapshot);
        },
      );
    });

    sock.on('room:snapshot', (snap: RoomSnapshot) => {
      setWatchedSnapshot(snap);
    });

    sock.on('room:go', () => {
      setShowGoFlash(true);
      soundEngine.playGo();
      window.setTimeout(() => setShowGoFlash(false), 1150);
    });

    sock.on('room:finisher', (data: { finishers?: PublicPlayer[] }) => {
      const first = data?.finishers?.[0];
      if (first?.finishedPlace) {
        soundEngine.playFinisher(first.finishedPlace);
      }
    });

    sock.on('room:podium', (snap: RoomSnapshot) => {
      setWatchedSnapshot(snap);
      soundEngine.playPodiumCelebration();
    });

    sock.on('room:aborted', (snap: RoomSnapshot) => {
      setWatchedSnapshot(snap);
      soundEngine.stopMusic();
    });

    return () => {
      soundEngine.stopMusic();
      sock.disconnect();
    };
  }, [isStandaloneWatcher, watchRoomCode]);

  // Detect GO transition even when driven by externalSnapshot
  useEffect(() => {
    if (!snapshot) return;
    if (
      prevStatusRef.current === 'countdown' &&
      snapshot.status === 'racing' &&
      !isStandaloneWatcher
    ) {
      setShowGoFlash(true);
      const t = window.setTimeout(() => setShowGoFlash(false), 1150);
      prevStatusRef.current = snapshot.status;
      return () => clearTimeout(t);
    }
    prevStatusRef.current = snapshot.status;
  }, [snapshot, isStandaloneWatcher]);

  // Coordinate music & countdown audio on standalone projector
  useEffect(() => {
    if (!snapshot || !isStandaloneWatcher) return;
    if (snapshot.status === 'countdown') {
      if (
        prevCountdownRef.current !== snapshot.countdownRemaining &&
        snapshot.countdownRemaining > 0
      ) {
        soundEngine.playCountdownTick(snapshot.countdownRemaining);
      }
      prevCountdownRef.current = snapshot.countdownRemaining;
      soundEngine.startMusic('none');
    } else if (snapshot.status === 'racing') {
      soundEngine.startMusic('race');
    } else if (snapshot.status === 'lobby') {
      prevCountdownRef.current = null;
      soundEngine.startMusic('lobby');
    } else {
      soundEngine.stopMusic();
    }
  }, [snapshot, isStandaloneWatcher]);

  const joinUrl = useMemo(() => {
    if (externalJoinUrl !== undefined) return externalJoinUrl;
    if (!snapshot || !publicUrl) return '';
    return buildPlayerJoinUrl(publicUrl, snapshot.roomCode);
  }, [externalJoinUrl, publicUrl, snapshot]);

  useEffect(() => {
    if (!joinUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#2A1810',
        light: '#FFFFFF',
      },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [joinUrl]);

  // Sync document.body.dataset.state for deterministic accessibility & automation hooks
  useEffect(() => {
    if (!snapshot) {
      document.body.dataset.state = 'title';
      return;
    }
    if (snapshot.status === 'lobby') {
      document.body.dataset.state = 'title';
    } else if (snapshot.status === 'countdown' || snapshot.status === 'racing') {
      document.body.dataset.state = 'playing';
    } else {
      document.body.dataset.state = 'gameover';
    }
  }, [snapshot]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleToggleAudio = async () => {
    if (!audioUnlocked) {
      await soundEngine.unlock();
      setAudioUnlocked(true);
      setMuted(false);
      if (snapshot?.status === 'lobby') soundEngine.startMusic('lobby');
      if (snapshot?.status === 'racing') soundEngine.startMusic('race');
      return;
    }
    setMuted(soundEngine.toggleMute());
  };

  const handleToggleFullscreen = () => {
    const el = stageRootRef.current || document.documentElement;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  if (watchError) {
    return (
      <main className="w-screen h-screen overflow-hidden bg-[#FBF4E6] text-[#2A1810] flex items-center justify-center px-6">
        <div className="max-w-md w-full rounded-3xl bg-[#FFF9EE] border-2 border-[#E4CEAA] p-8 text-center shadow-xl">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#E0483E]">
            Không tìm thấy phòng đua
          </h1>
          <p className="mt-1 font-display text-sm font-bold text-[#6E4F40]">
            Race room not found
          </p>
          <p className="mt-3 text-sm text-[#5A3F32]">{watchError}</p>
          {onExitToHome && (
            <button
              type="button"
              onClick={onExitToHome}
              className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-[#16796F] hover:bg-[#11625A] text-[#FFF9EE] border-b-4 border-[#0D4A44] font-display font-bold px-5 py-2.5 text-sm cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại trang chủ · Home</span>
            </button>
          )}
        </div>
      </main>
    );
  }

  if (!snapshot) {
    return (
      <main className="w-screen h-screen overflow-hidden bg-[#FBF4E6] text-[#2A1810] flex items-center justify-center px-6">
        <div className="text-center">
          <p className="font-display text-2xl sm:text-3xl font-extrabold">
            Đang chuẩn bị sân khấu…
          </p>
          <p className="mt-1 font-display text-sm font-bold text-[#6E4F40]">
            Setting up the festival stage…
          </p>
        </div>
      </main>
    );
  }

  const isLobby = snapshot.status === 'lobby';
  const isCountdownOrRacing =
    snapshot.status === 'countdown' || snapshot.status === 'racing';

  return (
    <div
      ref={stageRootRef}
      className="relative w-screen h-screen overflow-hidden bg-[#24140E] select-none"
      data-testid={isLobby ? 'projector-lobby' : 'projector-race-stage'}
    >
      {/* Full-bleed 60fps Fixed-Camera Scenery & Cotton Candy World */}
      <RaceCanvas snapshot={snapshot} onSceneChange={setCurrentScene} />

      {/* ============================================================
          LOBBY OVERLAY (Public QR Plaque + Concise Header)
         ============================================================ */}
      <div
        className={`pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 transition-all duration-300 ${
          isLobby
            ? 'opacity-100 translate-y-0 visible'
            : 'opacity-0 -translate-y-2 invisible [&_*]:!pointer-events-none'
        }`}
        aria-hidden={!isLobby}
      >
        {/* Top Row: Festival Title + Compact Player Count + Discreet Utility Buttons */}
        <header className="flex items-start justify-between gap-4">
          <div className="pointer-events-auto inline-flex items-center gap-3 rounded-2xl bg-[#FFF9EE]/95 border-2 border-[#E6CA94] px-4 py-2.5 shadow-lg">
            {isHost && onBackToConsole && !isFullscreen && (
              <button
                type="button"
                onClick={onBackToConsole}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F3E6CE] hover:bg-[#EBD9B7] text-[#2A1810] px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Bảng MC</span>
              </button>
            )}
            <div>
              <h1 className="font-display text-xl sm:text-3xl font-extrabold text-[#2A1810] leading-none">
                Hành trình xuyên Việt
              </h1>
              <p className="mt-1 font-display text-[11px] sm:text-xs font-extrabold tracking-[0.14em] text-[#16796F] uppercase">
                VIETNAM CANDY RACE
              </p>
            </div>
          </div>

          <div
            className={`pointer-events-auto flex items-center gap-2 transition-opacity ${
              isFullscreen ? 'opacity-65 hover:opacity-100 scale-90 origin-top-right' : ''
            }`}
          >
            <div
              className="rounded-2xl bg-[#24140E]/90 border border-[#F5C55B]/45 px-4 py-2 text-[#FFF9EE] shadow-lg flex items-baseline gap-2"
              data-testid="projector-player-count"
            >
              <span className="font-mono-num text-xl sm:text-2xl font-extrabold text-[#F7C948]">
                {snapshot.playerCount}
              </span>
              <span className="font-mono-num text-sm font-bold text-[#F5DFC0]/85">
                / {snapshot.maxPlayers}
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleAudio}
              className="rounded-2xl bg-[#24140E]/90 hover:bg-[#3A2218] border border-[#F5C55B]/35 p-2.5 text-[#FFF9EE] shadow-lg cursor-pointer"
              aria-label={muted || !audioUnlocked ? 'Bật âm thanh' : 'Tắt âm thanh'}
            >
              {muted || !audioUnlocked ? (
                <VolumeX className="w-5 h-5 text-[#F7C948]" />
              ) : (
                <Volume2 className="w-5 h-5 text-[#64DFC4]" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="rounded-2xl bg-[#24140E]/90 hover:bg-[#3A2218] border border-[#F5C55B]/35 p-2.5 text-[#FFF9EE] shadow-lg cursor-pointer"
              aria-label="Toàn màn hình"
            >
              {isFullscreen ? (
                <Minimize2 className="w-5 h-5" />
              ) : (
                <Maximize2 className="w-5 h-5" />
              )}
            </button>

            {isHost && onStartRace && (
              <button
                type="button"
                data-start="true"
                disabled={snapshot.playerCount === 0}
                onClick={onStartRace}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#E0483E] hover:bg-[#C93B32] disabled:bg-[#8E7766] text-[#FFF9EE] border-b-4 border-[#9C251D] disabled:border-[#6A574A] font-display font-extrabold px-5 py-2.5 text-sm sm:text-base shadow-lg cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Bắt đầu · Start</span>
              </button>
            )}
          </div>
        </header>

        {/* Left QR Plaque (Keeps right/lower scenic gathering zone wide open) */}
        <div className="flex items-end justify-start pb-1 sm:pb-2">
          {!snapshot.isDemo && (
            <section
              className="pointer-events-auto w-[256px] sm:w-[288px] rounded-3xl bg-[#FFF9EE] border-2 border-[#E6CA94] border-b-[6px] border-b-[#CCA866] p-3.5 sm:p-4 text-center shadow-2xl"
              data-testid="projector-qr-plaque"
            >
              {qrDataUrl ? (
                <div className="mx-auto w-36 h-36 sm:w-44 sm:h-44 rounded-2xl bg-white p-2.5 border border-[#EEDBB8] shadow-inner flex items-center justify-center">
                  <img
                    src={qrDataUrl}
                    alt={`Mã QR phòng ${snapshot.roomCode}`}
                    className="w-full h-full block object-contain"
                  />
                </div>
              ) : (
                <div
                  className="mx-auto w-36 h-36 sm:w-44 sm:h-44 rounded-2xl bg-[#FBF1DC] border-2 border-dashed border-[#D8B67A] p-3 flex flex-col items-center justify-center text-center"
                  data-testid="qr-preparing"
                >
                  <p className="font-display text-sm sm:text-base font-extrabold text-[#16796F]">
                    Đang chuẩn bị đường đua
                  </p>
                  <p className="mt-1 text-[11px] sm:text-xs font-semibold text-[#6E4F40]">
                    Getting the race ready
                  </p>
                </div>
              )}

              <div className="mt-3 pt-2.5 border-t border-[#EFE1C3]">
                <p className="text-[11px] font-bold text-[#6E4F40]">
                  Mã phòng · Room code
                </p>
                <p
                  className="mt-0.5 font-mono-num text-3xl sm:text-4xl font-extrabold tracking-[0.14em] text-[#E0483E] leading-none"
                  data-testid="room-code"
                >
                  {snapshot.roomCode}
                </p>
              </div>

              <div className="mt-2.5">
                <p className="font-display text-sm font-extrabold text-[#2A1810]">
                  Quét mã. Nhập tên. Vào cuộc!
                </p>
                <p className="text-[11px] sm:text-xs font-semibold text-[#16796F]">
                  Scan. Pick a name. Join the race!
                </p>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* ============================================================
          ACTIVE RACE & COUNTDOWN HUD (Top-Left Top 10 + Top-Right Scene/Time)
         ============================================================ */}
      {isCountdownOrRacing && (
        <>
          {/* Top-Left Compact Top 10 Leaderboard (Never covers right Finish Line) */}
          <aside
            className="pointer-events-none fixed top-3 left-3 z-20 w-64 rounded-2xl bg-[#24140E]/90 border border-[#F5C55B]/35 p-3 text-[#FFF9EE] shadow-xl"
            aria-label="Bảng xếp hạng Dẫn đầu"
            data-testid="top10-panel"
          >
            <div className="flex items-center justify-between pb-1.5 border-b border-white/15">
              <div>
                <p className="font-display text-xs font-extrabold text-[#F7C948] leading-tight">
                  Dẫn đầu · Top 10
                </p>
              </div>
              <span className="font-mono-num text-xs font-bold text-[#F5DFC0]">
                {snapshot.connectedCount}/{snapshot.playerCount}
              </span>
            </div>

            <ol className="mt-1.5 space-y-1 text-xs">
              {snapshot.top10.map((p, idx) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 leading-tight py-0.5"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`font-mono-num w-4 text-right font-extrabold shrink-0 ${
                        idx === 0
                          ? 'text-[#F7C948]'
                          : idx === 1
                            ? 'text-[#A6E3D7]'
                            : idx === 2
                              ? 'text-[#FFA995]'
                              : 'text-white/65'
                      }`}
                    >
                      {p.finishedPlace ?? idx + 1}
                    </span>
                    <img
                      src={p.character.spriteUrl}
                      alt=""
                      width={18}
                      height={18}
                      className="w-[18px] h-[18px] object-contain shrink-0"
                    />
                    <span className="truncate font-semibold text-[#FFF9EE]">
                      {p.nickname}
                    </span>
                  </div>
                  <span className="font-mono-num text-[11px] font-bold text-[#F7C948] shrink-0">
                    {p.finishedPlace !== null
                      ? 'ĐÍCH'
                      : `${Math.round(p.progress * 100)}%`}
                  </span>
                </li>
              ))}
            </ol>
          </aside>

          {/* Top-Right Compact Scene Location + Tabular Timer + Discreet Icons */}
          <div className="fixed top-3 right-3 z-20 flex flex-wrap items-center justify-end gap-2">
            {currentScene && (
              <div className="rounded-xl bg-[#24140E]/90 border border-[#F5C55B]/30 px-3.5 py-2 text-[#FFF9EE] shadow-lg">
                <span className="font-display text-xs sm:text-sm font-extrabold text-[#F7C948]">
                  {currentScene.titleVi}
                </span>
                <span className="mx-1.5 text-white/30 hidden md:inline" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-[#F5DFC0]/85 hidden md:inline">
                  {currentScene.subtitleVi}
                </span>
              </div>
            )}

            <div className="rounded-xl bg-[#24140E]/90 border border-[#F5C55B]/30 px-3.5 py-2 text-[#FFF9EE] font-mono-num text-sm sm:text-base font-extrabold shadow-lg">
              {formatElapsed(snapshot.elapsedMs)}
            </div>

            <button
              type="button"
              onClick={handleToggleAudio}
              className="rounded-xl bg-[#24140E]/90 hover:bg-[#3A2218] border border-[#F5C55B]/30 p-2 text-[#FFF9EE] shadow-lg cursor-pointer"
              aria-label={muted || !audioUnlocked ? 'Bật âm thanh' : 'Tắt âm thanh'}
            >
              {muted || !audioUnlocked ? (
                <VolumeX className="w-4 h-4 text-[#F7C948]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#64DFC4]" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="rounded-xl bg-[#24140E]/90 hover:bg-[#3A2218] border border-[#F5C55B]/30 p-2 text-[#FFF9EE] shadow-lg cursor-pointer"
              aria-label="Toàn màn hình"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            {isHost && onAbortRace && (
              confirmAbort ? (
                <div className="flex items-center gap-2 rounded-xl bg-[#B93A32] border border-[#FFD1C7]/40 px-3 py-1.5 text-xs font-bold text-[#FFF9EE] shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmAbort(false);
                      onAbortRace();
                    }}
                    className="underline cursor-pointer whitespace-nowrap"
                  >
                    Xác nhận dừng
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAbort(false)}
                    className="opacity-80 hover:opacity-100 cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAbort(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#24140E]/90 hover:bg-[#9C251D] border border-[#FFA995]/35 px-3 py-2 text-xs font-bold text-[#FFD2C2] shadow-lg cursor-pointer whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Dừng đua</span>
                </button>
              )
            )}
          </div>
        </>
      )}

      {/* Synchronized 3-2-1-GO Center Overlay */}
      {snapshot.status === 'countdown' && (
        <div
          className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-[#1C0F0A]/25"
          data-testid="countdown-overlay"
        >
          <div className="text-center px-6">
            <p className="font-display text-3xl sm:text-4xl font-extrabold text-[#FFF9EE] drop-shadow-[0_4px_14px_rgba(0,0,0,0.65)]">
              Sẵn sàng chưa?
            </p>
            <p className="mt-0.5 font-display text-base sm:text-xl font-bold text-[#F7C948] drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
              Ready to race?
            </p>
            <p
              key={snapshot.countdownRemaining}
              className="animate-countdown-pop mt-2 font-display text-8xl sm:text-[136px] font-extrabold text-[#FFF9EE] drop-shadow-[0_8px_28px_rgba(0,0,0,0.75)] font-mono-num leading-none"
            >
              {snapshot.countdownRemaining}
            </p>
          </div>
        </div>
      )}

      {showGoFlash && snapshot.status === 'racing' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center">
          <div className="animate-countdown-pop text-center">
            <p className="font-display text-6xl sm:text-8xl font-extrabold text-[#F7C948] drop-shadow-[0_8px_28px_rgba(0,0,0,0.8)]">
              ĐUA THÔI!
            </p>
            <p className="font-display text-2xl sm:text-4xl font-extrabold text-[#FFF9EE] tracking-widest drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)]">
              GO!
            </p>
          </div>
        </div>
      )}

      {/* Top-Three Celebratory Podium */}
      {snapshot.status === 'podium' && (
        <PodiumOverlay
          snapshot={snapshot}
          isHost={isHost}
          onPlayAgain={onPlayAgain}
          onNewRoom={onNewRoom}
        />
      )}

      {/* Aborted Race Overlay (Does not fabricate finishers) */}
      {snapshot.status === 'aborted' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#23140D]/85 px-4 text-[#FFF9EE]"
          data-testid="aborted-overlay"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#FFF9EE] text-[#2A1810] border-2 border-[#E6CA94] p-7 text-center shadow-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#E0483E]">
              Lượt đua đã kết thúc sớm
            </h2>
            <p className="mt-0.5 font-display text-sm font-bold text-[#16796F]">
              Race ended early
            </p>
            <p className="mt-3 text-sm text-[#5A3F32]">
              {snapshot.abortedReason || 'MC đã kết thúc lượt đua này.'}
            </p>

            {snapshot.podium.length > 0 && (
              <div className="mt-4 rounded-2xl bg-[#F5EBD8] p-3.5 text-left text-sm">
                <p className="font-display font-bold text-[#2A1810] mb-1.5">
                  Đã về đích · Confirmed finishers
                </p>
                {snapshot.podium.map((p) => (
                  <p key={p.id} className="font-semibold text-[#5A3F32]">
                    {p.finishedPlace}. {p.nickname}
                  </p>
                ))}
              </div>
            )}

            {isHost && onPlayAgain && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#E0483E] hover:bg-[#C93B32] text-[#FFF9EE] border-b-4 border-[#9C251D] font-display font-bold px-5 py-2.5 text-sm cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Mở lại sảnh chờ · Return to Lobby</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
