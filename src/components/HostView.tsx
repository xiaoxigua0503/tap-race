import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { io, type Socket } from 'socket.io-client';
import {
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Square,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import type { SceneDefinition } from '../game/backgrounds';
import type { PublicPlayer, RaceConfig, RoomSnapshot } from '../shared/types';
import { CottonCandyAvatar } from './CottonCandyAvatar';
import { PodiumOverlay } from './PodiumOverlay';
import { RaceCanvas } from './RaceCanvas';

const HOST_SESSION_KEY = 'htxv_host_session';

interface HostSession {
  roomCode: string;
  hostSecret: string;
}

interface HostViewProps {
  initialDemoCount?: number | null;
  onExitToHome: () => void;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function HostView({ initialDemoCount = null, onExitToHome }: HostViewProps) {
  const socketRef = useRef<Socket | null>(null);
  const hostRootRef = useRef<HTMLDivElement | null>(null);

  const [session, setSession] = useState<HostSession | null>(null);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [publicUrl, setPublicUrl] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : '',
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(
    () => soundEngine.isUnlocked(),
  );
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [currentScene, setCurrentScene] = useState<SceneDefinition | null>(null);
  const [showGoFlash, setShowGoFlash] = useState<boolean>(false);
  const [confirmAbort, setConfirmAbort] = useState<boolean>(false);

  const prevCountdownRef = useRef<number | null>(null);
  const prevStatusRef = useRef<string | null>(null);

  // Fetch public URL for QR generation (supports PUBLIC_URL behind Caddy)
  useEffect(() => {
    fetch('/api/public-url')
      .then((r) => r.json())
      .then((data) => {
        if (data?.publicUrl) {
          setPublicUrl(String(data.publicUrl).replace(/\/+$/, ''));
        }
      })
      .catch(() => {});
  }, []);

  const joinUrl = useMemo(() => {
    if (!snapshot) return '';
    return `${publicUrl}/?room=${snapshot.roomCode}`;
  }, [publicUrl, snapshot]);

  // Generate local QR code whenever joinUrl changes
  useEffect(() => {
    if (!joinUrl) return;
    QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#2C1810',
        light: '#FFFDF7',
      },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [joinUrl]);

  // Sync document.body.dataset.state for testability & clean state transitions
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
      sock.emit('host:create', opts, (res: {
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
      });
    },
    [],
  );

  // Connect Socket.IO and recover active room or create new room
  useEffect(() => {
    const sock = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    socketRef.current = sock;

    sock.on('connect', () => {
      if (initialDemoCount) {
        sock.emit(
          'host:create',
          { isDemo: true, demoCount: initialDemoCount },
          (res: {
            ok: boolean;
            roomCode?: string;
            hostSecret?: string;
            snapshot?: RoomSnapshot;
          }) => {
            if (res?.ok && res.roomCode && res.hostSecret && res.snapshot) {
              setSession({ roomCode: res.roomCode, hostSecret: res.hostSecret });
              setSnapshot(res.snapshot);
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
      setShowGoFlash(true);
      soundEngine.playGo();
      window.setTimeout(() => setShowGoFlash(false), 1100);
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
  }, [createRoom, initialDemoCount]);

  // Coordinate lobby/race music & countdown sound effects
  useEffect(() => {
    if (!snapshot) return;
    if (snapshot.status === 'countdown') {
      if (prevCountdownRef.current !== snapshot.countdownRemaining && snapshot.countdownRemaining > 0) {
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
    prevStatusRef.current = snapshot.status;
  }, [snapshot]);

  // Fullscreen listener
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
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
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
          setErrorMsg(res?.error || 'Không thể hủy cuộc đua.');
        } else if (res.snapshot) {
          setSnapshot(res.snapshot);
        }
      },
    );
  };

  const handleResetToLobby = () => {
    if (!socketRef.current || !session) return;
    setConfirmAbort(false);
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

  const handleLaunchDemo = (demoCount: number) => {
    createRoom({ isDemo: true, demoCount });
  };

  const handleSwitchToRealRoom = () => {
    try {
      sessionStorage.removeItem(HOST_SESSION_KEY);
    } catch {}
    createRoom({ isDemo: false });
  };

  if (!snapshot) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FBF4E6] text-[#2C1810]">
        <div className="text-center">
          <p className="font-display text-2xl font-bold">Đang khởi tạo sảnh đua…</p>
          <p className="mt-2 text-sm text-[#6E4F40]">Kết nối máy chủ thời gian thực</p>
        </div>
      </div>
    );
  }

  // LOBBY VIEW
  if (snapshot.status === 'lobby') {
    const distances = [
      { label: 'Nhanh (~20s)', taps: 80 },
      { label: 'Chuẩn lễ hội (~45s)', taps: 180 },
      { label: 'Đường dài (~65s)', taps: 260 },
    ];

    return (
      <div
        ref={hostRootRef}
        className="min-h-screen bg-[#FBF4E6] text-[#2C1810] flex flex-col"
        data-testid="host-lobby"
      >
        {/* Slim Host Utility Bar */}
        <header className="px-6 py-4 border-b border-[#E5D5BA] flex flex-wrap items-center justify-between gap-4 bg-[#FFF9ED]">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onExitToHome}
              className="text-sm font-semibold text-[#6E4F40] hover:text-[#2C1810] whitespace-nowrap cursor-pointer"
            >
              ← Trang chủ
            </button>
            <span aria-hidden="true" className="text-[#D4BE9C]">|</span>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#B8292F] whitespace-nowrap">
              Hành trình xuyên Việt
            </h1>
            {snapshot.isDemo && (
              <>
                <span aria-hidden="true" className="text-[#D4BE9C]">·</span>
                <span className="text-sm font-semibold text-[#9A5B13] whitespace-nowrap">
                  Thử nghiệm ({snapshot.playerCount} VĐV mô phỏng)
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleToggleAudio}
              className="inline-flex items-center gap-2 rounded-xl border border-[#DFCBB0] bg-white hover:bg-[#FFF3DC] px-4 py-2 text-sm font-semibold text-[#2C1810] transition-colors whitespace-nowrap cursor-pointer"
            >
              {!audioUnlocked || muted ? (
                <>
                  <VolumeX className="w-4 h-4 text-[#B8292F]" />
                  <span>{audioUnlocked ? 'Đang tắt tiếng' : 'Bật âm thanh'}</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-700" />
                  <span>Âm thanh đang bật</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="inline-flex items-center gap-2 rounded-xl border border-[#DFCBB0] bg-white hover:bg-[#FFF3DC] px-3.5 py-2 text-sm font-semibold text-[#2C1810] transition-colors whitespace-nowrap cursor-pointer"
              aria-label="Chế độ toàn màn hình"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Toàn màn hình</span>
            </button>
          </div>
        </header>

        {/* Main 2-column Lobby Workspace */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Column: Room Code, QR, Race Controls */}
          <section className="lg:col-span-5 flex flex-col justify-between bg-[#FFFDF8] border border-[#E5D5BA] rounded-2xl p-6 shadow-sm">
            <div>
              {!snapshot.isDemo ? (
                <div className="flex flex-col sm:flex-row items-center gap-6">
                  <div className="bg-white p-2.5 rounded-2xl border border-[#E5D5BA] shadow-sm shrink-0">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`Mã QR tham gia phòng ${snapshot.roomCode}`}
                        className="w-44 h-44 block"
                      />
                    ) : (
                      <div className="w-44 h-44 bg-[#F5EBD8] rounded-xl" />
                    )}
                  </div>
                  <div className="text-center sm:text-left">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#7A5B47]">
                      Mã phòng tham gia
                    </p>
                    <p
                      className="mt-1 font-mono-num text-5xl font-extrabold tracking-widest text-[#B8292F]"
                      data-testid="room-code"
                    >
                      {snapshot.roomCode}
                    </p>
                    <p className="mt-2 text-sm text-[#5C4033]">
                      Quét mã QR bằng camera điện thoại hoặc mở liên kết:
                    </p>
                    <p className="mt-1 font-mono-num text-xs text-[#6E4F40] break-all">
                      {joinUrl}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-4">
                  <p className="font-display text-lg font-bold text-amber-950">
                    Phòng Thử Nghiệm Tách Biệt
                  </p>
                  <p className="mt-1 text-sm text-amber-900">
                    Đang chạy mô phỏng {snapshot.playerCount} vận động viên kẹo bông gòn để kiểm tra máy chiếu, cảnh quan và âm thanh. Người chơi thật không thể vào phòng này.
                  </p>
                  <button
                    type="button"
                    onClick={handleSwitchToRealRoom}
                    className="mt-3 text-sm font-bold text-[#B8292F] hover:underline cursor-pointer"
                  >
                    ← Quay lại mở phòng cho người chơi thật
                  </button>
                </div>
              )}

              {/* Distance Configuration */}
              <div className="mt-6 pt-5 border-t border-[#EFE3CE]">
                <p className="text-sm font-semibold text-[#2C1810]">
                  Độ dài đường đua
                </p>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {distances.map((d) => {
                    const active = snapshot.config.targetTaps === d.taps;
                    return (
                      <button
                        key={d.taps}
                        type="button"
                        onClick={() => handleUpdateDistance(d.taps)}
                        className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2C1810] text-[#FFF9EB] border-[#2C1810]'
                            : 'bg-white text-[#5C4033] border-[#DFCBB0] hover:bg-[#FFF5E1]'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Isolated Demo Modes */}
              <div className="mt-5 pt-5 border-t border-[#EFE3CE]">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#7A5B47]">
                  Chế độ thử nghiệm máy chiếu (tách biệt phòng thật)
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {[30, 60, 100].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => handleLaunchDemo(cnt)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                        snapshot.isDemo && snapshot.playerCount === cnt
                          ? 'bg-amber-500 text-[#2C1810] border-amber-600'
                          : 'bg-[#FFF7E6] text-[#5C4033] border-[#E3CFAF] hover:bg-amber-100'
                      }`}
                    >
                      Thử {cnt} VĐV
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Primary Start CTA */}
            <div className="mt-6 pt-5 border-t border-[#EFE3CE]">
              {errorMsg && (
                <p className="mb-3 text-sm font-medium text-[#B8292F]">
                  {errorMsg}
                </p>
              )}
              <button
                type="button"
                data-start="true"
                disabled={snapshot.playerCount === 0}
                onClick={handleStartRace}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#D9383A] hover:bg-[#BE2B2D] disabled:bg-[#D9C7B2] disabled:text-[#7D6654] text-white font-display text-xl font-bold py-4 px-6 shadow-md transition-transform active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed"
              >
                <Play className="w-6 h-6 fill-current" />
                <span>
                  Bắt đầu cuộc đua ({snapshot.playerCount} người chơi)
                </span>
              </button>
            </div>
          </section>

          {/* Right Column: Joined Cotton Candy Roster */}
          <section className="lg:col-span-7 bg-[#FFFDF8] border border-[#E5D5BA] rounded-2xl p-6 shadow-sm flex flex-col">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#EFE3CE]">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#B8292F]" />
                <h2 className="font-display text-xl font-bold">
                  Danh sách vận động viên
                </h2>
              </div>
              <div className="font-mono-num text-base font-bold text-[#2C1810]">
                {snapshot.playerCount} / {snapshot.maxPlayers}
              </div>
            </div>

            {snapshot.players.length === 0 ? (
              <div className="flex-1 min-h-[320px] flex flex-col items-center justify-center text-center px-4">
                <p className="font-display text-2xl font-bold text-[#5C4033]">
                  Đang chờ người chơi vào đường đua…
                </p>
                <p className="mt-2 text-sm text-[#7A5B47] max-w-md">
                  Khách tham gia lễ hội quét mã QR bên trái hoặc nhập mã{' '}
                  <span className="font-mono-num font-bold text-[#B8292F]">
                    {snapshot.roomCode}
                  </span>{' '}
                  trên trình duyệt điện thoại để nhận nhân vật kẹo bông gòn.
                </p>
              </div>
            ) : (
              <div
                className="mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[540px] overflow-y-auto pr-1"
                data-testid="lobby-player-list"
              >
                {snapshot.players.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-col items-center rounded-xl bg-[#FFF8EB] border border-[#EDE0C8] p-2.5 text-center"
                  >
                    <CottonCandyAvatar character={p.character} size={64} />
                    <p
                      className="mt-1 text-sm font-bold text-[#2C1810] w-full truncate"
                      title={p.nickname}
                    >
                      {p.nickname}
                    </p>
                    <p className="text-[11px] text-[#7A5B47] w-full truncate">
                      {p.connected || p.isBot ? 'Sẵn sàng' : 'Tạm ngắt kết nối'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
    );
  }

  // FULLSCREEN PROJECTOR RACE / COUNTDOWN / PODIUM / ABORTED VIEW
  return (
    <div
      ref={hostRootRef}
      className="relative w-screen h-screen overflow-hidden bg-[#1C100B]"
      data-testid="host-race-stage"
    >
      {/* 60fps Fixed-Camera Canvas World */}
      <RaceCanvas snapshot={snapshot} onSceneChange={setCurrentScene} />

      {/* Top-Left Compact TOP 10 Leaderboard (Unobtrusive, keeps Finish Line on Right 100% clear) */}
      <aside
        className="pointer-events-none fixed top-3 left-3 z-20 w-60 rounded-xl bg-[#24140E]/85 border border-amber-200/20 p-3 text-[#FFF8EB] shadow-xl"
        aria-label="Bảng xếp hạng Top 10"
      >
        <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-300 pb-1.5 border-b border-white/10">
          <span>Top 10 Dẫn Đầu</span>
          <span className="font-mono-num text-[#FFF8EB]/80">
            {snapshot.connectedCount}/{snapshot.playerCount}
          </span>
        </div>
        <ol className="mt-1.5 space-y-1 text-xs">
          {snapshot.top10.map((p, idx) => (
            <li
              key={p.id}
              className="flex items-center justify-between gap-2 leading-tight"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`font-mono-num w-4 text-right font-bold shrink-0 ${
                    idx === 0
                      ? 'text-amber-300'
                      : idx === 1
                        ? 'text-slate-200'
                        : idx === 2
                          ? 'text-orange-300'
                          : 'text-white/60'
                  }`}
                >
                  {p.finishedPlace ?? idx + 1}
                </span>
                <span className="truncate font-semibold">{p.nickname}</span>
              </div>
              <span className="font-mono-num text-[11px] text-amber-200/90 shrink-0">
                {p.finishedPlace !== null
                  ? 'ĐÍCH'
                  : `${Math.round(p.progress * 100)}%`}
              </span>
            </li>
          ))}
        </ol>
      </aside>

      {/* Top-Right Compact Scenery Caption + Time + Host Controls */}
      <div className="fixed top-3 right-3 z-20 flex flex-wrap items-center justify-end gap-2">
        {snapshot.isDemo && (
          <div className="rounded-lg bg-amber-400 text-[#2C1810] px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide shadow">
            Thử nghiệm · {snapshot.playerCount} VĐV
          </div>
        )}

        {currentScene && (
          <div className="rounded-lg bg-[#24140E]/85 border border-amber-200/20 px-3 py-1.5 text-[#FFF8EB] shadow">
            <span className="text-xs font-bold text-amber-300">
              {currentScene.titleVi}
            </span>
            <span className="mx-1.5 text-white/30" aria-hidden="true">·</span>
            <span className="text-xs text-white/80 hidden md:inline">
              {currentScene.subtitleVi}
            </span>
          </div>
        )}

        <div className="rounded-lg bg-[#24140E]/85 border border-amber-200/20 px-3 py-1.5 text-[#FFF8EB] font-mono-num text-sm font-bold shadow">
          {formatElapsed(snapshot.elapsedMs)}
        </div>

        <button
          type="button"
          onClick={handleToggleAudio}
          className="rounded-lg bg-[#24140E]/85 hover:bg-[#3A2218] border border-amber-200/25 p-2 text-[#FFF8EB] shadow cursor-pointer"
          aria-label={muted || !audioUnlocked ? 'Bật âm thanh' : 'Tắt âm thanh'}
        >
          {muted || !audioUnlocked ? (
            <VolumeX className="w-4 h-4 text-amber-300" />
          ) : (
            <Volume2 className="w-4 h-4 text-emerald-300" />
          )}
        </button>

        <button
          type="button"
          onClick={handleToggleFullscreen}
          className="rounded-lg bg-[#24140E]/85 hover:bg-[#3A2218] border border-amber-200/25 p-2 text-[#FFF8EB] shadow cursor-pointer"
          aria-label="Toàn màn hình"
        >
          {isFullscreen ? (
            <Minimize2 className="w-4 h-4" />
          ) : (
            <Maximize2 className="w-4 h-4" />
          )}
        </button>

        {(snapshot.status === 'countdown' || snapshot.status === 'racing') && (
          confirmAbort ? (
            <div className="flex items-center gap-1.5 rounded-lg bg-[#991B1B] border border-red-300/40 px-2.5 py-1 text-xs font-bold text-white shadow">
              <button
                type="button"
                onClick={handleAbortRace}
                className="underline cursor-pointer whitespace-nowrap"
              >
                Xác nhận dừng đua
              </button>
              <span aria-hidden="true">/</span>
              <button
                type="button"
                onClick={() => setConfirmAbort(false)}
                className="opacity-80 hover:opacity-100 cursor-pointer"
              >
                Không
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmAbort(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#24140E]/85 hover:bg-[#7F1D1D] border border-red-300/30 px-3 py-1.5 text-xs font-bold text-red-200 shadow cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Hủy đua</span>
            </button>
          )
        )}
      </div>

      {/* Synchronized 3-2-1-GO Center Overlay */}
      {snapshot.status === 'countdown' && (
        <div
          className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-black/25"
          data-testid="countdown-overlay"
        >
          <div className="text-center">
            <p className="font-display text-2xl font-bold text-amber-200 tracking-wide">
              Chuẩn bị xuất phát!
            </p>
            <p className="mt-2 font-display text-8xl sm:text-9xl font-extrabold text-[#FFF9EB] drop-shadow-[0_6px_20px_rgba(0,0,0,0.6)] font-mono-num">
              {snapshot.countdownRemaining}
            </p>
          </div>
        </div>
      )}

      {showGoFlash && snapshot.status === 'racing' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center">
          <div className="font-display text-6xl sm:text-8xl font-extrabold text-amber-300 drop-shadow-[0_6px_24px_rgba(0,0,0,0.75)]">
            XUẤT PHÁT!
          </div>
        </div>
      )}

      {/* Top-3 Podium Overlay */}
      {snapshot.status === 'podium' && (
        <PodiumOverlay
          snapshot={snapshot}
          isHost
          onPlayAgain={handleResetToLobby}
          onNewRoom={handleSwitchToRealRoom}
        />
      )}

      {/* Aborted Race Card (Does NOT fabricate finishers) */}
      {snapshot.status === 'aborted' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#1C100B]/85 px-4 text-[#FFF8EB]"
          data-testid="aborted-overlay"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#2A1811] border border-amber-200/20 p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-extrabold text-amber-300">
              Lượt đua đã kết thúc sớm
            </h2>
            <p className="mt-2 text-sm text-[#EADAC3]">
              {snapshot.abortedReason || 'Chủ phòng đã dừng lượt đua này.'}
            </p>
            {snapshot.podium.length > 0 ? (
              <div className="mt-4 rounded-xl bg-black/25 p-3 text-left text-sm">
                <p className="font-semibold text-amber-200 mb-1.5">
                  Người đã về đích trước khi dừng:
                </p>
                {snapshot.podium.map((p) => (
                  <p key={p.id} className="text-white/90">
                    Hạng {p.finishedPlace}: {p.nickname}
                  </p>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-white/60">
                Chưa có vận động viên nào về đích trong lượt đua này.
              </p>
            )}
            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={handleResetToLobby}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#2C1810] font-bold px-5 py-2.5 text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Mở lại sảnh chờ</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
