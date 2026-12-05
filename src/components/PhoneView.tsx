import { NetworkDiagnostics } from './NetworkDiagnostics';
import { createGameSocket, markReceived, markRendered } from '../network/socketClient';
import { LatestStateGate, mergePhoneProgress, type PhoneProgress } from '../network/protocol';
import { TapOutbox, TAP_BATCH_MS } from '../network/tapOutbox';
import { CandyCustomizer } from './CandyCustomizer';
import { DEFAULT_APPEARANCE, type Appearance } from '../shared/appearance';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Socket } from 'socket.io-client';
import { ArrowLeft, Trophy, WifiOff } from 'lucide-react';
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
  const outboxRef = useRef<TapOutbox | null>(null);
  const tapEpochRef = useRef('');
  const stateGateRef = useRef(new LatestStateGate());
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
  const [styling, setStyling] = useState(false);

  const [tapReady, setTapReady] = useState(false);
  const [connected, setConnected] = useState<boolean>(false);
  const [playerState, setPlayerState] = useState<PhonePlayerState | null>(null);
  const [localTapCount, setLocalTapCount] = useState<number>(0);
  const [isPressed, setIsPressed] = useState<boolean>(false);
  const [tapPops, setTapPops] = useState<TapPop[]>([]);

  stateRef.current = playerState;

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
    const session=sessionRef.current;
    if(!session || next.roomCode!==session.roomCode || next.player.id!==session.playerId)return;
    if (!stateGateRef.current.accept(next)) return;
    markReceived(next);
    if (lastRoundIdRef.current !== next.roundId) {
      lastRoundIdRef.current = next.roundId;
      outboxRef.current?.reset();
      setLocalTapCount(0);
    }
    if (next.status !== 'lobby') setStyling(false);
    stateRef.current = next;
    setPlayerState(next);
  }, []);

  useEffect(() => {
    const sock = createGameSocket();
    socketRef.current = sock;

    sock.on('connect', () => {
      stateGateRef.current.reset();
      tapEpochRef.current='';setTapReady(false);outboxRef.current?.reset();
      setConnected(true);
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
            protocolVersion: 2,
            roomCode: saved.roomCode,
            nickname: saved.nickname,
            playerId: saved.playerId,
            playerToken: saved.playerToken,
          },
          (res: {
            ok: boolean;
            state?: PhonePlayerState;
            tapEpoch?: string; nextTapSeq?: number;
          }) => {
            if (res?.ok && res.state) {
              sessionRef.current = saved;
              applyServerState(res.state);
              tapEpochRef.current=res.tapEpoch ?? '';
              outboxRef.current?.reset((res.nextTapSeq ?? 1)-1);
              setTapReady(!!res.tapEpoch);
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
      tapEpochRef.current='';setTapReady(false);outboxRef.current?.reset();
      setConnected(false);
    });

    sock.on('phone:progress', (update: PhoneProgress) => {
      const base=stateRef.current;
      if(base){const next=mergePhoneProgress(base,update);if(next)applyServerState(next);}
    });

    sock.on('phone:state', (next: PhonePlayerState) => {
      applyServerState(next);
    });

    sock.on('player:removed', (data: { reason?: string }) => {
      sessionRef.current = null;
      stateGateRef.current.reset();tapEpochRef.current='';setTapReady(false);
      outboxRef.current?.reset();
      try {
        sessionStorage.removeItem(PLAYER_SESSION_KEY);
      } catch {}
      setPlayerState(null);
      setJoinError(
        data?.reason || 'MC đã mời bạn rời phòng chờ. Bạn có thể tham gia lại.',
      );
    });

    sock.on('room:snapshot', (snap) => {
      const sess = sessionRef.current;
      if (!sess || snap.roomCode !== sess.roomCode) return;
      const me = snap.players.find((p: { id: string }) => p.id === sess.playerId);
      if (!me) return;
      applyServerState({
        streamId:snap.streamId,snapshotSeq:snap.snapshotSeq,serverTimeMs:snap.serverTimeMs,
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

  useEffect(() => {
    const socket=socketRef.current;if(!socket)return;
    const outbox=new TapOutbox(socket,()=>{
      const session=sessionRef.current,state=stateRef.current;
      return session && state?.status==='racing' && state.player.finishedPlace===null && tapEpochRef.current
        ? {...session,roundId:state.roundId,tapEpoch:tapEpochRef.current} : null;
    },(ack:TapBatchAck)=>{
      const prev=stateRef.current;
      if(!prev || prev.roundId!==ack.roundId)return;
      applyServerState({...prev,...{streamId:ack.streamId,snapshotSeq:ack.snapshotSeq,serverTimeMs:ack.serverTimeMs},status:ack.status,
        player:{...prev.player,acceptedTaps:ack.acceptedTaps,progress:ack.progress,rank:ack.rank,finishedPlace:ack.finishedPlace,finishTimeMs:ack.finishTimeMs}});
    });
    outboxRef.current=outbox;
    const timer=window.setInterval(()=>outbox.flush(),TAP_BATCH_MS);
    const visibility=()=>{if(document.hidden)outbox.discardQueued();};
    document.addEventListener('visibilitychange',visibility);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visibility);outbox.reset();outboxRef.current=null;};
  },[applyServerState]);

  useEffect(()=>{
    if(!playerState)return;
    const frame=requestAnimationFrame(()=>markRendered(playerState));
    return ()=>cancelAnimationFrame(frame);
  },[playerState]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sock = socketRef.current;
    if (!sock || !sock.connected) {
      setJoinError('Đang kết nối máy chủ… / Connecting…');
      return;
    }
    const cleanCode = roomInput.trim().toUpperCase();
    const cleanNick = nicknameInput.trim();
    if (cleanCode.length < 3) {
      setJoinError('Nhập mã phòng 4 ký tự / Enter the room code.');
      return;
    }
    if (cleanNick.length < 1) {
      setJoinError('Nhập tên của bạn / Enter your name.');
      return;
    }

    setJoining(true);
    setJoinError('');

    sock.emit(
      'player:join',
      {
        protocolVersion: 2,
        roomCode: cleanCode,
        nickname: cleanNick,
      },
      (res: {
        ok: boolean;
        error?: string;
        playerId?: string;
        playerToken?: string;
        state?: PhonePlayerState;
        tapEpoch?: string; nextTapSeq?: number;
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
        stateGateRef.current.reset();
        try {
          sessionStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify(saved));
        } catch {}
        applyServerState(res.state);
        tapEpochRef.current=res.tapEpoch ?? '';
        outboxRef.current?.reset((res.nextTapSeq ?? 1)-1);
        setTapReady(!!res.tapEpoch);
        setStyling(res.state.status === 'lobby');
      },
    );
  };

  const handleLeaveRoom = () => {
    sessionRef.current = null;
    stateGateRef.current.reset();tapEpochRef.current='';setTapReady(false);
    outboxRef.current?.reset();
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
    outboxRef.current?.enqueue();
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

  // ==============================================================
  // JOIN SCREEN (Portrait Mobile Guest Entry — No Google Login)
  // ==============================================================
  if (!playerState) {
    return (
      <div
        className="min-h-dvh bg-[#FBF4E6] text-[#2A1810] flex flex-col justify-between px-5 py-5 max-w-md mx-auto"
        data-testid="phone-join-screen"
      >
        <div>
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onExitToHome}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F3E6CE] hover:bg-[#EBD9B7] px-3 py-2 text-xs font-bold text-[#2A1810] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Trang chủ</span>
            </button>

            <span className="font-display text-xs font-extrabold tracking-widest text-[#16796F] uppercase">
              VIETNAM CANDY RACE
            </span>
          </div>

          {!connected && (
            <div
              role="status"
              className="mt-4 rounded-2xl bg-[#FEF4D6] border border-[#E6C068] px-3.5 py-2.5 text-xs font-bold text-[#6E480A] flex items-center justify-center gap-2"
            >
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Đang kết nối máy chủ… / Connecting…</span>
            </div>
          )}

          <div className="mt-7 text-center">
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#2A1810] leading-tight">
              Hành trình xuyên Việt
            </h1>
            <p className="mt-1.5 font-display text-sm font-bold text-[#16796F]">
              Quét mã. Nhập tên. Vào cuộc!
            </p>
            <p className="text-xs font-semibold text-[#6E4F40]">
              Scan. Pick a name. Join the race!
            </p>
          </div>

          <form onSubmit={handleJoinSubmit} className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="room-code-input"
                className="block text-sm font-bold text-[#2A1810] mb-1.5"
              >
                Mã phòng · Room code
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
                className="w-full rounded-2xl border-2 border-[#DFC79E] bg-white px-4 py-3.5 font-mono-num text-2xl font-extrabold tracking-[0.2em] uppercase text-[#E0483E] text-center focus:outline-none focus:border-[#16796F]"
              />
            </div>

            <div>
              <label
                htmlFor="nickname-input"
                className="block text-sm font-bold text-[#2A1810] mb-1.5"
              >
                Tên của bạn · Your name
              </label>
              <input
                id="nickname-input"
                type="text"
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="VD: Minh Anh"
                maxLength={24}
                autoComplete="nickname"
                className="w-full rounded-2xl border-2 border-[#DFC79E] bg-white px-4 py-3.5 text-base font-semibold text-[#2A1810] focus:outline-none focus:border-[#16796F]"
              />
            </div>

            {joinError && (
              <p
                role="alert"
                className="rounded-2xl bg-[#FFF0ED] border border-[#E9A69C] px-4 py-3 text-sm font-bold text-[#B93A32] text-center"
              >
                {joinError}
              </p>
            )}

            <button
              type="submit"
              disabled={joining || !connected}
              className="w-full rounded-2xl bg-[#E0483E] hover:bg-[#C93B32] disabled:bg-[#D9C7B2] text-[#FFF9EE] border-b-4 border-[#9C251D] disabled:border-[#BFB09B] font-display text-lg font-extrabold py-4 px-6 shadow-md transition-transform active:translate-y-0.5 cursor-pointer disabled:cursor-not-allowed"
            >
              {joining ? 'Đang vào phòng…' : 'Tham gia · Join'}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs font-medium text-[#8A6D5B]">
          Âm thanh chỉ phát trên màn hình chính · Silent on phone
        </p>
      </div>
    );
  }

  if (styling && playerState.status === 'lobby') {
    return <CandyCustomizer initial={playerState.player.character.appearance ?? DEFAULT_APPEARANCE}
      motionId={playerState.player.id} connected={connected}
      onReady={(appearance: Appearance) => new Promise(resolve => {
        const session = sessionRef.current;
        const socket = socketRef.current;
        if (!session || !socket?.connected) { resolve('Đang kết nối / Reconnecting…'); return; }
        socket.timeout(6000).emit('player:appearance', {
          ...session, roundId: playerState.roundId, appearance,
        }, (error: Error | null, res: { ok: boolean; error?: string; state?: PhonePlayerState }) => {
          if (error) { resolve('Chưa lưu được / Save timed out. Try again.'); return; }
          if (!res?.ok || !res.state) { resolve(res?.error || 'Could not save candy.'); return; }
          // A delayed lobby acknowledgement must not reopen styling over a newer countdown.
          if (stateRef.current?.status === 'lobby' && stateRef.current.roundId === res.state.roundId) {
            applyServerState(res.state);
          }
          setStyling(false);
          resolve(null);
        });
      })} />;
  }

  // ==============================================================
  // CONTROLLER SCREEN (Lobby -> Countdown -> Tap -> Finished/Podium)
  // ==============================================================
  const { player } = playerState;
  const pct = Math.round(player.progress * 100);
  const canTap =
    connected && tapReady &&
    playerState.status === 'racing' &&
    player.finishedPlace === null;

  return (
    <div
      className="phone-tap-surface min-h-dvh max-h-dvh overflow-hidden bg-[#FBF4E6] text-[#2A1810] flex flex-col justify-between px-4 py-3.5 max-w-md mx-auto"
      data-testid="phone-controller"
    >
      {import.meta.env.DEV && new URLSearchParams(window.location.search).get('netDebug')==='1' && <NetworkDiagnostics socket={socketRef.current}/>}
      {/* Compact Game Identity & Room Header */}
      <header className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E6D4B6]">
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold text-[#16796F] uppercase tracking-wider leading-none">
            Hành trình xuyên Việt
          </p>
          <p className="mt-1 font-display text-lg font-extrabold truncate leading-tight">
            {player.nickname}
          </p>
        </div>

        <div className="text-right shrink-0">
          <p className="font-mono-num text-sm font-extrabold text-[#E0483E]">
            {playerState.roomCode}
          </p>
          {playerState.status === 'lobby' && (
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="text-xs font-bold text-[#6E4F40] hover:text-[#E0483E] underline cursor-pointer"
            >
              Đổi tên · Leave
            </button>
          )}
        </div>
      </header>

      {/* Disconnection Warning Banner (Shown ONLY when disconnected) */}
      {!connected && (
        <div
          role="status"
          data-testid="phone-disconnected-banner"
          className="mt-2 rounded-2xl bg-[#FEF4D6] border-2 border-[#E6C068] px-3 py-2 text-xs font-bold text-[#6E480A] flex items-center justify-center gap-2 text-center"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Mất kết nối — Đang tự kết nối lại… / Reconnecting…</span>
        </div>
      )}

      {/* Prominent Assigned Cotton Candy Character Card */}
      <section className="my-2.5 rounded-3xl bg-[#FFF9EE] border-2 border-[#E6CA94] p-5 shadow-sm flex flex-col items-center">
        <div className="relative flex items-center justify-center">
          <div
            className="absolute w-28 h-28 rounded-full bg-[#FFE9B8]/75"
            aria-hidden="true"
          />
          <CottonCandyAvatar
            character={player.character}
            size={122}
            animate={playerState.status === 'countdown' || canTap}
            idle={playerState.status === 'lobby'}
            motionId={player.id}
            isFinished={player.finishedPlace !== null}
            className="relative z-10"
          />
        </div>

        <p className="mt-1.5 font-display text-base font-extrabold text-[#2A1810] text-center">
          {player.character.displayLabel}
        </p>

        {playerState.status === 'lobby' && <button type="button" data-testid="edit-candy" onClick={() => setStyling(true)} className="mt-2 rounded-xl bg-[#DDF3E9] text-[#125C53] px-4 py-2 font-bold text-sm cursor-pointer">Tạo kẹo của bạn / Style your candy</button>}

        {/* Compact Rank & Progress */}
        <div className="mt-3.5 w-full grid grid-cols-2 gap-3 text-center pt-3 border-t border-[#EFE1C6]">
          <div>
            <p className="text-[11px] font-bold text-[#6E4F40]">
              Hạng · Rank
            </p>
            <p
              className="font-mono-num text-2xl font-extrabold text-[#E0483E]"
              data-testid="phone-rank"
            >
              #{player.rank}
              <span className="text-sm font-bold text-[#8A6D5B]">
                /{playerState.totalPlayers}
              </span>
            </p>
          </div>
          <div>
            <p className="text-[11px] font-bold text-[#6E4F40]">
              Tiến độ · Progress
            </p>
            <p
              className="font-mono-num text-2xl font-extrabold text-[#16796F]"
              data-testid="phone-progress"
            >
              {pct}%
            </p>
          </div>
        </div>

        <div className="mt-2.5 w-full h-3.5 rounded-full bg-[#EFE1C6] overflow-hidden">
          <div
            className="h-full bg-[#16796F]"
            style={{ width: `${pct}%` }}
          />
        </div>
      </section>

      {/* Ergonomic Bottom Thumb-Zone Action Surface */}
      <section className="relative flex-1 min-h-[210px] max-h-[340px] flex flex-col justify-end pb-1">
        {playerState.status === 'podium' ? (
          <div
            className="h-full rounded-3xl bg-[#24140E] border-2 border-[#E6CA94]/50 text-[#FFF9EE] p-4 flex flex-col justify-center items-center text-center shadow-lg"
            data-testid="phone-podium-summary"
          >
            <Trophy className="w-7 h-7 text-[#F7C948]" />
            <h2 className="mt-1 font-display text-xl font-extrabold text-[#F7C948]">
              Chúc mừng! · Congratulations!
            </h2>
            <p className="mt-0.5 text-sm font-bold text-[#FFF9EE]">
              {player.finishedPlace
                ? `Bạn về đích Hạng ${player.finishedPlace}!`
                : `Bạn xếp hạng #${player.rank}`}
            </p>

            <div className="mt-2.5 w-full space-y-1 text-xs">
              {playerState.podium.map((w) => (
                <div
                  key={w.id}
                  className="flex justify-between items-center px-3 py-1.5 rounded-xl bg-white/10"
                >
                  <span className="font-bold text-[#FFE58F] truncate">
                    {w.finishedPlace}. {w.nickname}
                  </span>
                  <span className="font-mono-num shrink-0 ml-2">
                    {w.finishTimeMs ? `${(w.finishTimeMs / 1000).toFixed(2)}s` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : playerState.status === 'aborted' ? (
          <div className="h-full rounded-3xl bg-[#24140E] text-[#FFF9EE] p-4 flex flex-col justify-center items-center text-center">
            <p className="font-display text-lg font-extrabold text-[#F7C948]">
              Lượt đua đã kết thúc sớm
            </p>
            <p className="mt-0.5 text-xs font-semibold text-[#F5DFC0]">
              Race ended early · Chờ ván mới nhé!
            </p>
          </div>
        ) : (
          <div className="relative h-full">
            {tapPops.map((pop) => (
              <span
                key={pop.id}
                style={{ left: `calc(50% + ${pop.xOffset}px)` }}
                className="pointer-events-none absolute top-3 z-20 font-display text-2xl font-extrabold text-[#FFE58F] drop-shadow animate-tap-pop"
              >
                +1
              </span>
            ))}

            <button
              type="button"
              onPointerDown={handleTapPointerDown}
              disabled={!canTap}
              data-testid="tap-button"
              className={`phone-tap-surface w-full h-full min-h-[175px] rounded-3xl font-display flex flex-col items-center justify-center shadow-lg transition-transform duration-75 px-4 text-center ${
                canTap
                  ? isPressed
                    ? 'scale-[0.96] bg-[#C93B32] text-[#FFF9EE] border-b-2 border-[#8A1F18]'
                    : 'scale-100 bg-[#E0483E] text-[#FFF9EE] border-b-[8px] border-[#9C251D]'
                  : player.finishedPlace !== null
                    ? 'bg-[#16796F] text-[#FFF9EE] border-b-[6px] border-[#0D4A44]'
                    : 'bg-[#EADBC1] text-[#4F372A] border-b-[6px] border-[#CEB996] cursor-not-allowed'
              }`}
            >
              {player.finishedPlace !== null ? (
                <>
                  <span className="text-3xl font-extrabold">
                    Về đích! Hạng {player.finishedPlace}
                  </span>
                  <span className="mt-1 text-sm font-bold opacity-90">
                    Finished!
                  </span>
                </>
              ) : playerState.status === 'lobby' ? (
                <>
                  <span className="text-2xl font-extrabold text-[#2A1810]">
                    Sẵn sàng chưa?
                  </span>
                  <span className="mt-1 text-sm font-bold text-[#16796F]">
                    Ready to race?
                  </span>
                </>
              ) : playerState.status === 'countdown' ? (
                <>
                  <span className="text-6xl font-extrabold font-mono-num text-[#E0483E] leading-none">
                    {playerState.countdownRemaining}
                  </span>
                  <span className="mt-1.5 text-sm font-extrabold text-[#2A1810]">
                    Sẵn sàng chưa? · Ready to race?
                  </span>
                </>
              ) : !connected ? (
                <span className="text-xl font-extrabold">
                  Tạm dừng · Reconnecting…
                </span>
              ) : (
                <>
                  <span className="text-3xl font-extrabold tracking-tight">
                    Chạm để bứt phá!
                  </span>
                  <span className="mt-1 text-base font-bold opacity-95">
                    Tap to race!
                  </span>
                  {localTapCount > 0 && (
                    <span className="mt-1.5 font-mono-num text-xs font-bold opacity-85">
                      {localTapCount}
                    </span>
                  )}
                </>
              )}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
