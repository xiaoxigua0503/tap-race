import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { io, type Socket } from 'socket.io-client';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Maximize2,
  Minimize2,
  MonitorPlay,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { preloadAllGameAssets } from '../game/assetsRegistry';
import { buildPlayerJoinUrl } from '../shared/publicUrl';
import type { PublicPlayer, RaceConfig, RoomSnapshot } from '../shared/types';
import { ProjectorStage } from './ProjectorStage';

const HOST_SESSION_KEY = 'htxv_host_session';

interface HostSession {
  roomCode: string;
  hostSecret: string;
}

interface HostViewProps {
  initialDemoCount?: number | null;
  autostart?: boolean;
  onExitToHome: () => void;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function HostView({
  initialDemoCount = null,
  autostart = false,
  onExitToHome,
}: HostViewProps) {
  const socketRef = useRef<Socket | null>(null);
  const hostRootRef = useRef<HTMLDivElement | null>(null);
  const autoStartedRef = useRef<boolean>(false);

  const [session, setSession] = useState<HostSession | null>(null);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [publicUrl, setPublicUrl] = useState<string>('');
  const [qrBlockedReason, setQrBlockedReason] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [confirmAbort, setConfirmAbort] = useState<boolean>(false);
  const [stagePreview, setStagePreview] = useState<boolean>(
    () => Boolean(initialDemoCount || autostart),
  );
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(
    () => soundEngine.isUnlocked(),
  );
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const prevCountdownRef = useRef<number | null>(null);

  useEffect(() => {
    void preloadAllGameAssets();
    fetch('/api/public-url')
      .then((r) => r.json())
      .then((data: { ok?: boolean; publicUrl?: string; blockedReason?: string }) => {
        if (data?.ok && data?.publicUrl) {
          setPublicUrl(String(data.publicUrl).replace(/\/+$/, ''));
          setQrBlockedReason('');
        } else {
          setPublicUrl('');
          setQrBlockedReason(
            data?.blockedReason ||
              'Chưa cấu hình PUBLIC_URL công khai cho mã QR.',
          );
        }
      })
      .catch(() => {
        setPublicUrl('');
        setQrBlockedReason('Không thể xác minh PUBLIC_URL cho mã QR.');
      });
  }, []);

  const joinUrl = useMemo(() => {
    if (!snapshot || !publicUrl) return '';
    return buildPlayerJoinUrl(publicUrl, snapshot.roomCode);
  }, [publicUrl, snapshot]);

  const projectorPath = useMemo(() => {
    if (!snapshot) return '/projector';
    return `/projector?room=${encodeURIComponent(snapshot.roomCode)}`;
  }, [snapshot]);

  useEffect(() => {
    if (!joinUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(joinUrl, {
      width: 280,
      margin: 2,
      color: {
        dark: '#2A1810',
        light: '#FFFFFF',
      },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [joinUrl]);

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

  const createRoom = useCallback(
    (opts: { isDemo?: boolean; demoCount?: number; config?: Partial<RaceConfig> }) => {
      const sock = socketRef.current;
      if (!sock) return;
      setErrorMsg('');
      sock.emit(
        'host:create',
        opts,
        (res: {
          ok: boolean;
          error?: string;
          roomCode?: string;
          hostSecret?: string;
          snapshot?: RoomSnapshot;
        }) => {
          if (!res?.ok || !res.roomCode || !res.hostSecret || !res.snapshot) {
            setErrorMsg(res?.error || 'Không thể tạo phòng.');
            return;
          }
          const nextSession = {
            roomCode: res.roomCode,
            hostSecret: res.hostSecret,
          };
          setSession(nextSession);
          setSnapshot(res.snapshot);
          if (!opts.isDemo) {
            try {
              sessionStorage.setItem(HOST_SESSION_KEY, JSON.stringify(nextSession));
            } catch {}
          }
        },
      );
    },
    [],
  );

  // Connect Socket.IO and recover active room or initialize new room
  useEffect(() => {
    const sock = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    socketRef.current = sock;

    sock.on('connect', () => {
      if (initialDemoCount || autostart) {
        const count = initialDemoCount || 30;
        sock.emit(
          'host:create',
          { isDemo: true, demoCount: count },
          (res: {
            ok: boolean;
            roomCode?: string;
            hostSecret?: string;
            snapshot?: RoomSnapshot;
          }) => {
            if (res?.ok && res.roomCode && res.hostSecret && res.snapshot) {
              const nextSess = { roomCode: res.roomCode, hostSecret: res.hostSecret };
              setSession(nextSess);
              setSnapshot(res.snapshot);
              if (autostart && !autoStartedRef.current) {
                autoStartedRef.current = true;
                sock.emit('host:start', nextSess);
              }
            }
          },
        );
        return;
      }

      let saved: HostSession | null = null;
      try {
        const raw = sessionStorage.getItem(HOST_SESSION_KEY);
        if (raw) saved = JSON.parse(raw) as HostSession;
      } catch {}

      if (saved?.roomCode && saved?.hostSecret) {
        sock.emit(
          'host:reconnect',
          saved,
          (res: { ok: boolean; snapshot?: RoomSnapshot }) => {
            if (res?.ok && res.snapshot) {
              setSession(saved);
              setSnapshot(res.snapshot);
            } else {
              try {
                sessionStorage.removeItem(HOST_SESSION_KEY);
              } catch {}
              createRoom({ isDemo: false });
            }
          },
        );
      } else {
        createRoom({ isDemo: false });
      }
    });

    sock.on('room:snapshot', (snap: RoomSnapshot) => {
      setSnapshot(snap);
    });

    sock.on('room:go', () => {
      soundEngine.playGo();
    });

    sock.on('room:finisher', (data: { finishers?: PublicPlayer[] }) => {
      const first = data?.finishers?.[0];
      if (first?.finishedPlace) {
        soundEngine.playFinisher(first.finishedPlace);
      }
    });

    sock.on('room:podium', (snap: RoomSnapshot) => {
      setSnapshot(snap);
      soundEngine.playPodiumCelebration();
    });

    sock.on('room:aborted', (snap: RoomSnapshot) => {
      setSnapshot(snap);
      soundEngine.stopMusic();
    });

    return () => {
      soundEngine.stopMusic();
      sock.disconnect();
      socketRef.current = null;
    };
  }, [autostart, createRoom, initialDemoCount]);

  // Coordinate lobby/race music & countdown audio cues
  useEffect(() => {
    if (!snapshot) return;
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
    const el = hostRootRef.current || document.documentElement;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleStartRace = () => {
    if (!socketRef.current || !session) return;
    setConfirmAbort(false);
    setErrorMsg('');
    socketRef.current.emit(
      'host:start',
      session,
      (res: { ok: boolean; error?: string; snapshot?: RoomSnapshot }) => {
        if (!res?.ok) {
          setErrorMsg(res?.error || 'Không thể bắt đầu cuộc đua.');
        } else if (res.snapshot) {
          setSnapshot(res.snapshot);
        }
      },
    );
  };

  const handleAbortRace = () => {
    if (!socketRef.current || !session) return;
    socketRef.current.emit(
      'host:abort',
      session,
      (res: { ok: boolean; error?: string; snapshot?: RoomSnapshot }) => {
        setConfirmAbort(false);
        if (!res?.ok) {
          setErrorMsg(res?.error || 'Không thể dừng cuộc đua.');
        } else if (res.snapshot) {
          setSnapshot(res.snapshot);
        }
      },
    );
  };

  const handleResetToLobby = () => {
    if (!socketRef.current || !session) return;
    setConfirmAbort(false);
    setErrorMsg('');
    socketRef.current.emit(
      'host:reset',
      session,
      (res: { ok: boolean; error?: string; snapshot?: RoomSnapshot }) => {
        if (res?.ok && res.snapshot) {
          setSnapshot(res.snapshot);
        }
      },
    );
  };

  const handleUpdateDistance = (targetTaps: number) => {
    if (!socketRef.current || !session) return;
    socketRef.current.emit('host:updateConfig', {
      ...session,
      config: { targetTaps },
    });
  };

  const handleRemovePlayer = (playerId: string) => {
    if (!socketRef.current || !session) return;
    socketRef.current.emit(
      'host:removePlayer',
      { ...session, playerId },
      (res: { ok: boolean; error?: string; snapshot?: RoomSnapshot }) => {
        if (!res?.ok) {
          setErrorMsg(res?.error || 'Không thể xóa người chơi.');
        } else if (res.snapshot) {
          setSnapshot(res.snapshot);
        }
      },
    );
  };

  const handleLaunchDemo = (demoCount: number) => {
    setStagePreview(true);
    createRoom({
      isDemo: true,
      demoCount,
      config: snapshot ? { targetTaps: snapshot.config.targetTaps } : undefined,
    });
  };

  const handleSwitchToRealRoom = () => {
    setStagePreview(false);
    try {
      sessionStorage.removeItem(HOST_SESSION_KEY);
    } catch {}
    createRoom({ isDemo: false });
  };

  const handleCopyProjectorLink = () => {
    if (!snapshot || typeof window === 'undefined') return;
    const fullProjectorUrl = `${window.location.origin}${projectorPath}`;
    void navigator.clipboard?.writeText(fullProjectorUrl).then(() => {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    });
  };

  if (!snapshot) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FBF4E6] text-[#2A1810]">
        <div className="text-center">
          <p className="font-display text-2xl font-extrabold">
            Đang khởi tạo bàn điều khiển MC…
          </p>
          <p className="mt-1 text-sm font-semibold text-[#6E4F40]">
            Setting up Host Console…
          </p>
        </div>
      </div>
    );
  }

  // Full-stage preview mode (used for Demo 30/60/100, ?autostart=1, or single-screen MC toggle)
  if (stagePreview) {
    return (
      <ProjectorStage
        externalSnapshot={snapshot}
        isHost
        externalJoinUrl={joinUrl}
        onStartRace={handleStartRace}
        onAbortRace={handleAbortRace}
        onPlayAgain={handleResetToLobby}
        onNewRoom={handleSwitchToRealRoom}
        onBackToConsole={() => setStagePreview(false)}
        onExitToHome={onExitToHome}
      />
    );
  }

  const distances = [
    { label: 'Nhanh · ~20s', sub: '80 chạm', taps: 80 },
    { label: 'Lễ hội · ~45s', sub: '180 chạm', taps: 180 },
    { label: 'Đường dài · ~65s', sub: '260 chạm', taps: 260 },
  ];

  const isLobby = snapshot.status === 'lobby';
  const isRacing = snapshot.status === 'racing' || snapshot.status === 'countdown';

  return (
    <div
      ref={hostRootRef}
      className="min-h-screen bg-[#FBF4E6] text-[#2A1810] flex flex-col"
      data-testid="host-console"
    >
      {/* MC Top Bar */}
      <header className="px-5 sm:px-8 py-3.5 border-b border-[#E6D4B6] bg-[#FFF9EE] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onExitToHome}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#F3E6CE] hover:bg-[#EBD9B7] px-3 py-2 text-xs font-bold text-[#2A1810] cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Trang chủ</span>
          </button>
          <div>
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-[#2A1810] leading-tight">
              Bảng điều khiển MC · Host Console
            </h1>
            <p className="text-xs font-semibold text-[#16796F]">
              Hành trình xuyên Việt · VIETNAM CANDY RACE
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={projectorPath}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="open-projector-link"
            className="inline-flex items-center gap-2 rounded-xl bg-[#16796F] hover:bg-[#11625A] text-[#FFF9EE] border-b-2 border-[#0D4A44] px-4 py-2 text-xs sm:text-sm font-bold shadow-sm cursor-pointer whitespace-nowrap"
          >
            <MonitorPlay className="w-4 h-4" />
            <span>Mở màn hình chiếu · Open Projector</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-85" />
          </a>

          <button
            type="button"
            onClick={() => setStagePreview(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFDF8] hover:bg-[#F5EBD8] border border-[#DFC79E] px-3.5 py-2 text-xs sm:text-sm font-bold text-[#2A1810] cursor-pointer whitespace-nowrap"
          >
            <span>Xem sân khấu tại đây</span>
          </button>

          <button
            type="button"
            onClick={handleToggleAudio}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFDF8] hover:bg-[#F5EBD8] border border-[#DFC79E] px-3 py-2 text-xs font-bold text-[#2A1810] cursor-pointer whitespace-nowrap"
            aria-label={muted || !audioUnlocked ? 'Bật âm thanh' : 'Tắt âm thanh'}
          >
            {!audioUnlocked || muted ? (
              <VolumeX className="w-4 h-4 text-[#E0483E]" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#16796F]" />
            )}
            <span className="hidden md:inline">
              {!audioUnlocked || muted ? 'Bật âm thanh' : 'Âm thanh bật'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFDF8] hover:bg-[#F5EBD8] border border-[#DFC79E] p-2 text-[#2A1810] cursor-pointer"
            aria-label="Toàn màn hình"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main 2-Column MC Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-5 sm:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Column: Room Code, Projector Link, Race Controls, Diagnostics */}
        <section className="lg:col-span-5 flex flex-col justify-between gap-5 rounded-3xl bg-[#FFF9EE] border border-[#E6D4B6] p-5 sm:p-6 shadow-sm">
          <div className="space-y-5">
            {/* Room Info & Public Projector URL */}
            <div className="flex items-center gap-4">
              <div className="w-28 h-28 rounded-2xl bg-white border border-[#E6D4B6] p-2 shrink-0 flex items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Mã QR phòng ${snapshot.roomCode}`}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <p className="text-[11px] font-semibold text-[#8A6D5B] text-center leading-snug px-1">
                    Chờ PUBLIC_URL công khai
                  </p>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[#6E4F40]">
                  Mã phòng · Room code
                </p>
                <p
                  className="font-mono-num text-4xl font-extrabold tracking-widest text-[#E0483E]"
                  data-testid="room-code"
                >
                  {snapshot.roomCode}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyProjectorLink}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#F3E6CE] hover:bg-[#EBD9B7] px-2.5 py-1 text-xs font-bold text-[#2A1810] cursor-pointer"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#16796F]" />
                        <span>Đã chép link chiếu</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Chép link máy chiếu</span>
                      </>
                    )}
                  </button>
                  {snapshot.isDemo && (
                    <button
                      type="button"
                      onClick={handleSwitchToRealRoom}
                      className="text-xs font-bold text-[#E0483E] hover:underline cursor-pointer"
                    >
                      Mở phòng thật
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* QR / Deployment Diagnostics (MC-only, never exposed on Public Projector) */}
            <div
              className={`rounded-2xl px-4 py-3 text-xs border ${
                joinUrl
                  ? 'bg-[#EAF6F3] border-[#B8DDD5] text-[#104A44]'
                  : 'bg-[#FEF6E6] border-[#E7C98A] text-[#6B4A12]'
              }`}
              data-testid="qr-diagnostics"
            >
              {joinUrl ? (
                <>
                  <p className="font-bold">Liên kết QR khách đã sẵn sàng:</p>
                  <p className="mt-0.5 font-mono-num break-all">{joinUrl}</p>
                </>
              ) : (
                <>
                  <p className="font-bold">Chẩn đoán QR · QR Diagnostics</p>
                  <p className="mt-0.5 leading-relaxed">
                    {qrBlockedReason ||
                      'Đặt biến PUBLIC_URL công khai để tạo mã QR cho điện thoại.'}
                  </p>
                  <p className="mt-1 font-mono-num text-[#2A1810]">
                    Đường dẫn khách: /join?room={snapshot.roomCode}
                  </p>
                </>
              )}
            </div>

            {/* Race Distance Presets */}
            <div className="pt-4 border-t border-[#EFE1C6]">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-[#2A1810]">
                  Độ dài đường đua · Distance
                </p>
                {!isLobby && (
                  <span className="text-xs font-semibold text-[#6E4F40]">
                    Đổi được ở sảnh chờ
                  </span>
                )}
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {distances.map((d) => {
                  const active = snapshot.config.targetTaps === d.taps;
                  return (
                    <button
                      key={d.taps}
                      type="button"
                      disabled={!isLobby}
                      onClick={() => handleUpdateDistance(d.taps)}
                      className={`px-2.5 py-2.5 rounded-xl text-left border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#16796F] text-[#FFF9EE] border-[#0D4A44]'
                          : 'bg-white text-[#2A1810] border-[#E3CFAF] hover:bg-[#FFF5E1]'
                      }`}
                    >
                      <p className="text-xs font-extrabold leading-tight">
                        {d.label}
                      </p>
                      <p className="mt-0.5 font-mono-num text-[11px] opacity-80">
                        {d.sub}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rehearsal / Demo Mode */}
            <div className="pt-4 border-t border-[#EFE1C6]">
              <p className="text-xs font-bold text-[#6E4F40]">
                Chạy thử sân khấu · Rehearsal Demo
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[30, 60, 100].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => handleLaunchDemo(cnt)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      snapshot.isDemo && snapshot.playerCount === cnt
                        ? 'bg-[#F5B82E] text-[#2A1810] border-[#D49817]'
                        : 'bg-white text-[#5A3F32] border-[#E3CFAF] hover:bg-[#FFF5E1]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Thử {cnt} VĐV</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Primary MC Action Footer */}
          <div className="pt-4 border-t border-[#EFE1C6] space-y-2.5">
            {errorMsg && (
              <p className="text-xs font-bold text-[#E0483E]" role="alert">
                {errorMsg}
              </p>
            )}

            {isLobby && (
              <button
                type="button"
                data-start="true"
                disabled={snapshot.playerCount === 0}
                onClick={handleStartRace}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl bg-[#E0483E] hover:bg-[#C93B32] disabled:bg-[#DFCEB5] disabled:text-[#7D6654] text-[#FFF9EE] border-b-4 border-[#9C251D] disabled:border-[#C7B398] font-display text-lg font-extrabold py-4 px-6 shadow-md transition-transform active:translate-y-0.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>
                  Bắt đầu cuộc đua · Start ({snapshot.playerCount})
                </span>
              </button>
            )}

            {isRacing && (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-xl bg-[#24140E] text-[#FFF9EE] px-4 py-2.5 text-sm font-bold">
                  <span>
                    {snapshot.status === 'countdown'
                      ? `Đếm ngược: ${snapshot.countdownRemaining}`
                      : 'Đang đua trực tiếp'}
                  </span>
                  <span className="font-mono-num text-[#F7C948]">
                    {formatElapsed(snapshot.elapsedMs)}
                  </span>
                </div>

                {confirmAbort ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAbortRace}
                      className="flex-1 rounded-xl bg-[#B93A32] hover:bg-[#9C251D] text-white font-bold py-3 text-sm cursor-pointer"
                    >
                      Xác nhận dừng cuộc đua
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAbort(false)}
                      className="rounded-xl bg-[#EFE1C6] text-[#2A1810] font-bold px-4 py-3 text-sm cursor-pointer"
                    >
                      Giữ lại
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmAbort(true)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FFF1EE] hover:bg-[#FFE2DC] border border-[#E7A299] text-[#B93A32] font-bold py-3 text-sm cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>Dừng khẩn cấp · Abort Race</span>
                  </button>
                )}
              </div>
            )}

            {(snapshot.status === 'podium' || snapshot.status === 'aborted') && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleResetToLobby}
                  data-start="true"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E0483E] hover:bg-[#C93B32] text-[#FFF9EE] border-b-4 border-[#9C251D] font-display font-extrabold py-3.5 px-4 text-sm cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Đua ván mới</span>
                </button>
                <button
                  type="button"
                  onClick={handleSwitchToRealRoom}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FFFDF8] hover:bg-[#F5EBD8] border border-[#DFC79E] text-[#2A1810] font-display font-bold py-3.5 px-4 text-sm cursor-pointer"
                >
                  <span>Tạo phòng mới</span>
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Participant Management & Live Standings */}
        <section className="lg:col-span-7 rounded-3xl bg-[#FFF9EE] border border-[#E6D4B6] p-5 sm:p-6 shadow-sm flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#EFE1C6]">
            <div className="flex items-center gap-2.5">
              <Users className="w-5 h-5 text-[#16796F]" />
              <h2 className="font-display text-lg sm:text-xl font-extrabold">
                {isLobby
                  ? 'Quản lý người chơi · Participants'
                  : 'Diễn biến đường đua · Live Standings'}
              </h2>
            </div>
            <div className="font-mono-num text-base font-extrabold text-[#2A1810]">
              {snapshot.playerCount} / {snapshot.maxPlayers}
            </div>
          </div>

          {snapshot.players.length === 0 ? (
            <div className="flex-1 min-h-[340px] flex flex-col items-center justify-center text-center px-6">
              <p className="font-display text-2xl font-extrabold text-[#5A3F32]">
                Đang chờ người chơi vào phòng…
              </p>
              <p className="mt-1.5 text-sm text-[#6E4F40] max-w-md">
                Mở màn hình chiếu cho khán giả quét mã QR hoặc nhập mã phòng{' '}
                <span className="font-mono-num font-extrabold text-[#E0483E]">
                  {snapshot.roomCode}
                </span>
                .
              </p>
            </div>
          ) : (
            <div
              className="mt-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-[540px] overflow-y-auto pr-1"
              data-testid="mc-player-list"
            >
              {snapshot.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2.5 rounded-2xl bg-white border border-[#EDE0C8] px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={p.character.spriteUrl}
                      alt={p.character.displayLabel}
                      width={38}
                      height={38}
                      className="w-9 h-9 object-contain shrink-0"
                    />
                    <div className="min-w-0">
                      <p
                        className="text-sm font-bold text-[#2A1810] truncate"
                        title={p.nickname}
                      >
                        {p.nickname}
                      </p>
                      <p className="text-[11px] font-semibold text-[#6E4F40] truncate">
                        {isLobby
                          ? p.connected || p.isBot
                            ? 'Sẵn sàng'
                            : 'Mất kết nối'
                          : p.finishedPlace !== null
                            ? `Về đích · Hạng ${p.finishedPlace}`
                            : `#${p.rank} · ${Math.round(p.progress * 100)}%`}
                      </p>
                    </div>
                  </div>

                  {isLobby && !p.isBot && (
                    <button
                      type="button"
                      onClick={() => handleRemovePlayer(p.id)}
                      className="rounded-lg p-1.5 text-[#8A6D5B] hover:text-[#E0483E] hover:bg-[#FFF1EE] transition-colors cursor-pointer shrink-0"
                      aria-label={`Mời ${p.nickname} rời phòng`}
                      title="Mời rời phòng"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
