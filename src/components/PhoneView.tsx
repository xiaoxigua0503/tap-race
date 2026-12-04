import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Wifi, WifiOff, Trophy } from 'lucide-react';
import type { PhonePlayerState, TapBatchAck } from '../shared/types';
import { CottonCandyAvatar } from './CottonCandyAvatar';

const PLAYER_SESSION_KEY = 'htxv_player_session';

interface SavedPlayerSession {
  roomCode: string;
  playerId: string;
  playerToken: string;
  nickname: string;
}

interface PhoneViewProps {
  initialRoomCode?: string;
  onExitToHome: () => void;
}

interface TapPop {
  id: number;
  xOffset: number;
}

export function PhoneView({ initialRoomCode = '', onExitToHome }: PhoneViewProps) {
  const socketRef = useRef<Socket | null>(null);
  const pendingTapsRef = useRef<number>(0);
  const seqRef = useRef<number>(0);
  const lastRoundIdRef = useRef<string>('');
  const sessionRef = useRef<SavedPlayerSession | null>(null);
  const stateRef = useRef<PhonePlayerState | null>(null);
  const popIdRef = useRef<number>(0);

  const [roomInput, setRoomInput] = useState<string>(
    initialRoomCode.toUpperCase(),
  );
  const [nicknameInput, setNicknameInput] = useState<string>('');
  const [joinError, setJoinError] = useState<string>('');
  const [joining, setJoining] = useState<boolean>(false);

  const [connected, setConnected] = useState<boolean>(false);
  const [playerState, setPlayerState] = useState<PhonePlayerState | null>(null);
  const [localTapCount, setLocalTapCount] = useState<number>(0);
  const [isPressed, setIsPressed] = useState<boolean>(false);
  const [tapPops, setTapPops] = useState<TapPop[]>([]);

  stateRef.current = playerState;

  // Keep body state attribute updated
  useEffect(() => {
    if (!playerState) {
      document.body.dataset.state = 'title';
    } else if (playerState.status === 'racing' || playerState.status === 'countdown') {
      document.body.dataset.state = 'playing';
    } else if (playerState.status === 'podium' || playerState.status === 'aborted') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'title';
    }
  }, [playerState]);

  const applyServerState = useCallback((next: PhonePlayerState) => {
    if (lastRoundIdRef.current !== next.roundId) {
      lastRoundIdRef.current = next.roundId;
      seqRef.current = 0;
      pendingTapsRef.current = 0;
      setLocalTapCount(0);
    }
    setPlayerState(next);
  }, []);

  // Socket.IO connection + automatic reconnect with saved player identity
  useEffect(() => {
    const sock = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 400,
      reconnectionDelayMax: 2000,
    });
    socketRef.current = sock;

    sock.on('connect', () => {
      setConnected(true);
      // Try saved session if matching initialRoomCode (or no code override)
      let saved: SavedPlayerSession | null = sessionRef.current;
      if (!saved) {
        try {
          const raw = sessionStorage.getItem(PLAYER_SESSION_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as SavedPlayerSession;
            if (
              !initialRoomCode ||
              parsed.roomCode === initialRoomCode.toUpperCase()
            ) {
              saved = parsed;
            }
          }
        } catch {}
      }

      if (saved?.roomCode && saved?.playerId && saved?.playerToken) {
        sock.emit(
          'player:join',
          {
            roomCode: saved.roomCode,
            nickname: saved.nickname,
            playerId: saved.playerId,
            playerToken: saved.playerToken,
          },
          (res: {
            ok: boolean;
            state?: PhonePlayerState;
            playerId?: string;
            playerToken?: string;
          }) => {
            if (res?.ok && res.state) {
              sessionRef.current = saved;
              applyServerState(res.state);
            } else {
              sessionRef.current = null;
              try {
                sessionStorage.removeItem(PLAYER_SESSION_KEY);
              } catch {}
            }
          },
        );
      }
    });

    sock.on('disconnect', () => {
      setConnected(false);
    });

    sock.on('phone:state', (next: PhonePlayerState) => {
      applyServerState(next);
    });

    sock.on('room:snapshot', (snap) => {
      const sess = sessionRef.current;
      if (!sess || snap.roomCode !== sess.roomCode) return;
      const me = snap.players.find((p: { id: string }) => p.id === sess.playerId);
      if (!me) return;
      applyServerState({
        roomCode: snap.roomCode,
        roundId: snap.roundId,
        status: snap.status,
        isDemo: snap.isDemo,
        countdownRemaining: snap.countdownRemaining,
        elapsedMs: snap.elapsedMs,
        config: snap.config,
        player: me,
        totalPlayers: snap.playerCount,
        podium: snap.podium,
      });
    });

    return () => {
      sock.disconnect();
      socketRef.current = null;
    };
  }, [applyServerState, initialRoomCode]);

  // Flush batched taps every 130ms while connected & racing
  useEffect(() => {
    const timer = window.setInterval(() => {
      const sock = socketRef.current;
      const sess = sessionRef.current;
      const st = stateRef.current;
      if (
        !sock ||
        !sock.connected ||
        !sess ||
        !st ||
        st.status !== 'racing' ||
        st.player.finishedPlace !== null
      ) {
        return;
      }
      const batch = pendingTapsRef.current;
      if (batch <= 0) return;

      pendingTapsRef.current = 0;
      seqRef.current += 1;
      const seq = seqRef.current;

      sock.emit(
        'player:tapBatch',
        {
          roomCode: sess.roomCode,
          playerId: sess.playerId,
          playerToken: sess.playerToken,
          roundId: st.roundId,
          seq,
          taps: batch,
        },
        (ack: TapBatchAck) => {
          if (!ack?.ok) return;
          setPlayerState((prev) => {
            if (!prev || prev.roundId !== ack.roundId) return prev;
            return {
              ...prev,
              status: ack.status,
              player: {
                ...prev.player,
                acceptedTaps: ack.acceptedTaps,
                progress: ack.progress,
                rank: ack.rank,
                finishedPlace: ack.finishedPlace,
                finishTimeMs: ack.finishTimeMs,
              },
            };
          });
        },
      );
    }, 130);

    return () => clearInterval(timer);
  }, []);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sock = socketRef.current;
    if (!sock || !sock.connected) {
      setJoinError('Đang kết nối máy chủ, vui lòng thử lại sau giây lát.');
      return;
    }
    const cleanCode = roomInput.trim().toUpperCase();
    const cleanNick = nicknameInput.trim();
    if (cleanCode.length < 3) {
      setJoinError('Vui lòng nhập mã phòng hợp lệ.');
      return;
    }
    if (cleanNick.length < 1) {
      setJoinError('Vui lòng nhập tên hiển thị của bạn.');
      return;
    }

    setJoining(true);
    setJoinError('');

    sock.emit(
      'player:join',
      {
        roomCode: cleanCode,
        nickname: cleanNick,
      },
      (res: {
        ok: boolean;
        error?: string;
        playerId?: string;
        playerToken?: string;
        state?: PhonePlayerState;
      }) => {
        setJoining(false);
        if (!res?.ok || !res.playerId || !res.playerToken || !res.state) {
          setJoinError(res?.error || 'Không thể tham gia phòng.');
          return;
        }
        const saved: SavedPlayerSession = {
          roomCode: res.state.roomCode,
          playerId: res.playerId,
          playerToken: res.playerToken,
          nickname: res.state.player.nickname,
        };
        sessionRef.current = saved;
        try {
          sessionStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify(saved));
        } catch {}
        applyServerState(res.state);
      },
    );
  };

  const handleLeaveRoom = () => {
    sessionRef.current = null;
    pendingTapsRef.current = 0;
    try {
      sessionStorage.removeItem(PLAYER_SESSION_KEY);
    } catch {}
    setPlayerState(null);
  };

  /**
   * Single pointer-down handler prevents duplicate firing from overlapping
   * touchstart + mousedown + click events on mobile browsers.
   */
  const handleTapPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!connected || !playerState) return;
    if (playerState.status !== 'racing') return;
    if (playerState.player.finishedPlace !== null) return;

    e.preventDefault();
    pendingTapsRef.current += 1;
    setLocalTapCount((c) => c + 1);
    setIsPressed(true);
    window.setTimeout(() => setIsPressed(false), 75);

    const id = ++popIdRef.current;
    const xOffset = (Math.random() - 0.5) * 80;
    setTapPops((prev) => [...prev.slice(-6), { id, xOffset }]);
    window.setTimeout(() => {
      setTapPops((prev) => prev.filter((item) => item.id !== id));
    }, 430);
  };

  // JOIN SCREEN (Portrait Mobile Optimized)
  if (!playerState) {
    return (
      <div className="min-h-dvh bg-[#FBF4E6] text-[#2C1810] flex flex-col justify-between px-5 py-6">
        <div className="max-w-md w-full mx-auto">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onExitToHome}
              className="text-sm font-semibold text-[#6E4F40] hover:text-[#2C1810] py-2 cursor-pointer"
            >
              ← Quay lại
            </button>
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              {connected ? (
                <span className="text-emerald-700 flex items-center gap-1">
                  <Wifi className="w-3.5 h-3.5" /> Sẵn sàng
                </span>
              ) : (
                <span className="text-amber-700 flex items-center gap-1">
                  <WifiOff className="w-3.5 h-3.5" /> Đang kết nối…
                </span>
              )}
            </div>
          </div>

          <div className="mt-6">
            <h1 className="font-display text-3xl font-extrabold text-[#B8292F] text-balance">
              Hành trình xuyên Việt
            </h1>
            <p className="mt-1.5 text-sm text-[#5C4033]">
              Nhập mã phòng trên màn hình chính và tên của bạn để nhận kẹo bông gòn.
            </p>
          </div>

          <form onSubmit={handleJoinSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="room-code-input"
                className="block text-sm font-semibold text-[#2C1810] mb-1.5"
              >
                Mã phòng
              </label>
              <input
                id="room-code-input"
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                placeholder="VD: VN8K"
                maxLength={8}
                autoCapitalize="characters"
                autoComplete="off"
                className="w-full rounded-xl border border-[#DFCBB0] bg-white px-4 py-3.5 font-mono-num text-xl font-bold tracking-widest uppercase text-[#2C1810] focus:outline-none focus:ring-2 focus:ring-[#D9383A]"
              />
            </div>

            <div>
              <label
                htmlFor="nickname-input"
                className="block text-sm font-semibold text-[#2C1810] mb-1.5"
              >
                Tên hiển thị (tối đa 24 ký tự)
              </label>
              <input
                id="nickname-input"
                type="text"
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="VD: Minh Anh"
                maxLength={24}
                autoComplete="nickname"
                className="w-full rounded-xl border border-[#DFCBB0] bg-white px-4 py-3.5 text-base font-medium text-[#2C1810] focus:outline-none focus:ring-2 focus:ring-[#D9383A]"
              />
            </div>

            {joinError && (
              <p
                role="alert"
                className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-semibold text-[#B8292F]"
              >
                {joinError}
              </p>
            )}

            <button
              type="submit"
              disabled={joining || !connected}
              className="w-full rounded-xl bg-[#D9383A] hover:bg-[#BE2B2D] disabled:bg-[#D9C7B2] text-white font-display text-lg font-bold py-4 px-6 shadow-md transition-transform active:scale-[0.99] cursor-pointer"
            >
              {joining ? 'Đang tham gia…' : 'Tham gia đường đua'}
            </button>
          </form>
        </div>

        <p className="mt-8 text-center text-xs text-[#8A6D5B]">
          Điện thoại tự động tắt âm để giữ không gian lễ hội.
        </p>
      </div>
    );
  }

  // CONTROLLER SCREEN
  const { player } = playerState;
  const pct = Math.round(player.progress * 100);
  const canTap =
    connected &&
    playerState.status === 'racing' &&
    player.finishedPlace === null;

  return (
    <div
      className="phone-tap-surface min-h-dvh max-h-dvh overflow-hidden bg-[#FBF4E6] text-[#2C1810] flex flex-col justify-between px-4 py-3 max-w-md mx-auto"
      data-testid="phone-controller"
    >
      {/* Compact Top Info Strip */}
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[#E8D8BC]">
        <div className="min-w-0">
          <p className="text-xs text-[#7A5B47] font-mono-num">
            Phòng {playerState.roomCode}
            {playerState.status === 'lobby' && (
              <>
                <span className="mx-1.5">·</span>
                <button
                  type="button"
                  onClick={handleLeaveRoom}
                  className="underline text-[#B8292F] cursor-pointer"
                >
                  Đổi tên
                </button>
              </>
            )}
          </p>
          <p className="font-display text-lg font-extrabold truncate">
            {player.nickname}
          </p>
        </div>

        <div className="text-right shrink-0">
          {connected ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
              <Wifi className="w-3.5 h-3.5" /> Đã kết nối
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#B8292F]">
              <WifiOff className="w-3.5 h-3.5" /> Đang kết nối lại…
            </span>
          )}
        </div>
      </header>

      {/* Disconnected Warning Banner */}
      {!connected && (
        <div
          role="status"
          className="mt-2 rounded-xl bg-amber-100 border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-950 text-center"
        >
          Mất kết nối mạng — Tạm dừng nhận chạm và đang tự động kết nối lại…
        </div>
      )}

      {/* Character & Server-Confirmed Progress Card */}
      <section className="my-2 rounded-2xl bg-[#FFFDF8] border border-[#E5D5BA] p-4 shadow-sm flex flex-col items-center">
        <CottonCandyAvatar
          character={player.character}
          size={108}
          animate={canTap}
          isFinished={player.finishedPlace !== null}
        />

        <p className="mt-1 text-xs font-semibold text-[#7A5B47] text-center">
          {player.character.displayLabel}
        </p>

        {/* Server-confirmed metrics */}
        <div className="mt-3 w-full grid grid-cols-2 gap-3 text-center pt-3 border-t border-[#F0E3CC]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7A5B47]">
              Thứ hạng hiện tại
            </p>
            <p
              className="font-mono-num text-2xl font-extrabold text-[#B8292F]"
              data-testid="phone-rank"
            >
              #{player.rank}
              <span className="text-sm font-semibold text-[#7A5B47]">
                /{playerState.totalPlayers}
              </span>
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7A5B47]">
              Tiến độ máy chủ
            </p>
            <p
              className="font-mono-num text-2xl font-extrabold text-[#2C1810]"
              data-testid="phone-progress"
            >
              {pct}%
            </p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-2.5 w-full h-3 rounded-full bg-[#EFE3CE] overflow-hidden">
          <div
            className="h-full bg-[#D9383A] transition-all duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="mt-1.5 font-mono-num text-xs text-[#6E4F40]">
          {player.acceptedTaps} / {playerState.config.targetTaps} bước hợp lệ
        </p>
      </section>

      {/* Bottom Ergonomic Thumb-Zone Tap Area or Results Summary */}
      <section className="relative flex-1 min-h-[190px] max-h-[300px] flex flex-col justify-end pb-1">
        {playerState.status === 'podium' ? (
          <div className="h-full rounded-2xl bg-[#2C1810] text-[#FFF9EB] p-4 flex flex-col justify-center items-center text-center">
            <Trophy className="w-8 h-8 text-amber-300" />
            <h2 className="mt-1 font-display text-xl font-extrabold text-amber-300">
              {player.finishedPlace
                ? `Tuyệt vời! Bạn đạt Hạng ${player.finishedPlace}`
                : `Cuộc đua kết thúc · Bạn hạng #${player.rank}`}
            </h2>
            <div className="mt-2.5 w-full space-y-1 text-xs">
              {playerState.podium.map((w) => (
                <div
                  key={w.id}
                  className="flex justify-between px-3 py-1 rounded bg-white/10"
                >
                  <span className="font-bold text-amber-200">
                    Hạng {w.finishedPlace}: {w.nickname}
                  </span>
                  <span className="font-mono-num">
                    {w.finishTimeMs ? `${(w.finishTimeMs / 1000).toFixed(2)}s` : ''}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-white/70">
              Chờ chủ phòng mở ván mới để đua tiếp nhé!
            </p>
          </div>
        ) : playerState.status === 'aborted' ? (
          <div className="h-full rounded-2xl bg-[#2C1810] text-[#FFF9EB] p-4 flex flex-col justify-center items-center text-center">
            <p className="font-display text-lg font-bold text-amber-300">
              Lượt đua đã dừng sớm
            </p>
            <p className="mt-1 text-xs text-white/80">
              Chờ chủ phòng mở lại sảnh chờ cho ván tiếp theo.
            </p>
          </div>
        ) : (
          <div className="relative h-full">
            {/* Floating local feedback pops */}
            {tapPops.map((pop) => (
              <span
                key={pop.id}
                style={{ left: `calc(50% + ${pop.xOffset}px)` }}
                className="pointer-events-none absolute top-4 z-20 font-display text-2xl font-extrabold text-amber-200 drop-shadow animate-tap-pop"
              >
                +1
              </span>
            ))}

            <button
              type="button"
              onPointerDown={handleTapPointerDown}
              disabled={!canTap}
              data-testid="tap-button"
              className={`phone-tap-surface w-full h-full min-h-[175px] rounded-3xl font-display flex flex-col items-center justify-center shadow-lg transition-transform duration-75 ${
                canTap
                  ? isPressed
                    ? 'scale-[0.96] bg-[#B8292F] text-white border-b-2 border-[#7D1919]'
                    : 'scale-100 bg-[#D9383A] text-white border-b-8 border-[#9E1F24] active:scale-[0.96]'
                  : 'bg-[#E5D5BA] text-[#6E4F40] border-b-4 border-[#CDB795] cursor-not-allowed'
              }`}
            >
              {player.finishedPlace !== null ? (
                <>
                  <span className="text-3xl font-extrabold">
                    ĐÃ VỀ ĐÍCH! HẠNG {player.finishedPlace}
                  </span>
                  <span className="mt-1 text-sm font-medium">
                    Đang chờ các bạn khác hoàn thành…
                  </span>
                </>
              ) : playerState.status === 'lobby' ? (
                <>
                  <span className="text-2xl font-extrabold">
                    ĐANG CHỜ XUẤT PHÁT
                  </span>
                  <span className="mt-1 text-sm font-medium">
                    Nhìn lên màn hình chính nhé!
                  </span>
                </>
              ) : playerState.status === 'countdown' ? (
                <>
                  <span className="text-5xl font-extrabold font-mono-num">
                    {playerState.countdownRemaining}
                  </span>
                  <span className="mt-1 text-sm font-bold">
                    SẴN SÀNG CHẠM LIÊN TỤC!
                  </span>
                </>
              ) : !connected ? (
                <span className="text-xl font-bold">TẠM DỪNG DO MẤT MẠNG</span>
              ) : (
                <>
                  <span className="text-3xl sm:text-4xl font-extrabold tracking-wide">
                    CHẠM ĐỂ CHẠY!
                  </span>
                  <span className="mt-1.5 text-sm font-semibold opacity-90 font-mono-num">
                    Đã chạm: {localTapCount}
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
