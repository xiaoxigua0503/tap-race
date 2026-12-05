import { randomUUID } from 'node:crypto';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { motionTuple, type StateStamp } from './src/network/protocol';
import type { RoomSnapshot } from './src/shared/types';
import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server as SocketIOServer } from 'socket.io';
import { RaceEngine } from './src/game/raceEngine';
import { resolvePublicJoinBaseUrl } from './src/shared/publicUrl';
import type { RaceConfig, TapBatchPayload } from './src/shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const IS_PROD = process.env.NODE_ENV === 'production';

export async function createGameServer({ serveAssets = true }: { serveAssets?: boolean } = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: false,
    },
    pingInterval: 10000,
    pingTimeout: 5000,
  });

  const engine = new RaceEngine();
  const instanceId = randomUUID();
  const sequences = new Map<string, number>();
  const tapEpochs = new Map<string, string>();
  const dirtyRooms = new Set<string>();
  const loopDelay = monitorEventLoopDelay({ resolution: 20 }); loopDelay.enable();
  const metrics = new Map<string, { fullFrames: number; progressFrames: number; jsonBytes: number; buildMs: number; publishMs: number }>();
  let viteCleanup: (() => Promise<void>) | undefined;
  const stamp = (code: string): StateStamp => {
    const seq = (sequences.get(code) ?? 0) + 1; sequences.set(code, seq);
    return { streamId: `${instanceId}:${code}`, snapshotSeq: seq, serverTimeMs: Date.now() };
  };
  function currentSnapshot(code: string, now=Date.now()): RoomSnapshot | null {
    const started=performance.now(), snapshot=engine.getRoomSnapshot(code,now);
    if(!snapshot)return null;
    const stats=metrics.get(code) ?? {fullFrames:0,progressFrames:0,jsonBytes:0,buildMs:0,publishMs:0};
    stats.buildMs=performance.now()-started;metrics.set(code,stats);
    return {...snapshot,...stamp(code)};
  }
  function withSnapshot<T extends { ok?: boolean; snapshot?: RoomSnapshot }>(result:T):T {
    return result.snapshot ? {...result,snapshot:currentSnapshot(result.snapshot.roomCode)!} : result;
  }
  function subscribe(socket: import('socket.io').Socket, code:string, role:string, version=0) {
    if(socket.data.roomCode && socket.data.roomCode!==code) {
      for(const group of ['room','host','spectators','legacy'])socket.leave(`${group}:${socket.data.roomCode}`);
    }
    socket.leave(`spectators:${code}`);socket.leave(`legacy:${code}`);
    if(role!=='host')socket.leave(`host:${code}`);
    socket.join(`room:${code}`);
    if(version>=2 && role!=='player')socket.join(`spectators:${code}`);
    else if(version<2)socket.join(`legacy:${code}`);
    socket.data={role,roomCode:code,protocolVersion:version};
  }

  // Active timers per room
  const countdownTimers = new Map<string, NodeJS.Timeout>();
  const raceLoopTimers = new Map<string, NodeJS.Timeout>();
  const lastBroadcastAt = new Map<string, number>();
  const deferredFullBroadcasts = new Map<string, NodeJS.Timeout>();

  function clearRoomTimers(roomCode: string) {
    const cd = countdownTimers.get(roomCode);
    if (cd) {
      clearInterval(cd);
      countdownTimers.delete(roomCode);
    }
    const loop = raceLoopTimers.get(roomCode);
    if (loop) {
      clearInterval(loop);
      raceLoopTimers.delete(roomCode);
    }
  }

  function personalState(snapshot: RoomSnapshot, player: RoomSnapshot['players'][number]) {
    const {roomCode,roundId,status,isDemo,countdownRemaining,elapsedMs,config,podium,streamId,snapshotSeq,serverTimeMs}=snapshot;
    return {roomCode,roundId,status,isDemo,countdownRemaining,elapsedMs,config,podium,streamId,snapshotSeq,serverTimeMs,player,totalPlayers:snapshot.playerCount};
  }
  function sendPersonalStates(code:string, supplied?:RoomSnapshot) {
    const snapshot=supplied ?? currentSnapshot(code);if(!snapshot)return;
    const byId=new Map(snapshot.players.map(p=>[p.id,p]));
    for(const sid of io.sockets.adapter.rooms.get(`room:${code}`) ?? []) {
      const sock=io.sockets.sockets.get(sid), player=byId.get(sock?.data.playerId);
      if(sock?.data.role==='player' && player)sock.emit('phone:state',personalState(snapshot,player));
    }
  }
  function broadcastRoomSnapshot(code:string, force=false) {
    const now=Date.now();
    const remaining=80-(now-(lastBroadcastAt.get(code)??0));
    if(!force && remaining>0){
      // Lobby has no race loop: coalesce rapid connection changes, never lose the final state.
      if(!deferredFullBroadcasts.has(code))deferredFullBroadcasts.set(code,setTimeout(()=>{
        deferredFullBroadcasts.delete(code);broadcastRoomSnapshot(code,true);
      },remaining));
      return;
    }
    const deferred=deferredFullBroadcasts.get(code);
    if(deferred){clearTimeout(deferred);deferredFullBroadcasts.delete(code);}
    const snapshot=currentSnapshot(code,now);if(!snapshot)return;
    lastBroadcastAt.set(code,now);dirtyRooms.delete(code);
    io.to(`spectators:${code}`).to(`legacy:${code}`).emit('room:snapshot',snapshot);
    sendPersonalStates(code,snapshot);
    const stats=metrics.get(code)!;stats.fullFrames++;stats.jsonBytes+=Buffer.byteLength(JSON.stringify(snapshot));
  }
  function publishRaceProgress(code:string) {
    const now=Date.now();
    if(!dirtyRooms.has(code) && now-(lastBroadcastAt.get(code)??0)<500)return;
    const started=performance.now(),snapshot=currentSnapshot(code,now);if(!snapshot)return;
    lastBroadcastAt.set(code,now);dirtyRooms.delete(code);
    const {roomCode,roundId,status,elapsedMs,countdownRemaining,streamId,snapshotSeq,serverTimeMs}=snapshot;
    const common={roomCode,roundId,status,elapsedMs,countdownRemaining,streamId,snapshotSeq,serverTimeMs};
    const progress={...common,players:snapshot.players.map(motionTuple)};
    // Each update is self-contained: a slow connection can drop intermediate frames.
    io.to(`spectators:${code}`).volatile.emit('room:progress',progress);
    io.to(`legacy:${code}`).volatile.emit('room:snapshot',snapshot);
    const byId=new Map(snapshot.players.map(p=>[p.id,p]));
    for(const sid of io.sockets.adapter.rooms.get(`room:${code}`) ?? []) {
      const sock=io.sockets.sockets.get(sid),player=byId.get(sock?.data.playerId);
      if(sock?.data.role!=='player' || !player)continue;
      if(sock.data.protocolVersion>=2)sock.volatile.emit('phone:progress',{...common,player:motionTuple(player)});
      else sock.volatile.emit('phone:state',personalState(snapshot,player));
    }
    const stats=metrics.get(code)!;stats.progressFrames++;stats.jsonBytes+=Buffer.byteLength(JSON.stringify(progress));stats.publishMs=performance.now()-started;
  }

  function startRaceLoop(roomCode: string) {
    clearRoomTimers(roomCode);
    let lastStep = Date.now();

    const interval = setInterval(() => {
      const room = engine.getRoom(roomCode);
      if (!room || room.status !== 'racing') {
        clearInterval(interval);
        raceLoopTimers.delete(roomCode);
        return;
      }

      const now = Date.now();
      const dtMs = now - lastStep;
      lastStep = now;

      if (room.isDemo) {
        const stepRes = engine.stepDemoBots(roomCode, dtMs, now);
        dirtyRooms.add(roomCode);
        if (stepRes.newlyFinished.length > 0) {
          io.to(`room:${roomCode}`).emit('room:finisher', {
            finishers: stepRes.newlyFinished,
          });
        }
        if (stepRes.raceCompleted) {
          clearRoomTimers(roomCode);
          broadcastRoomSnapshot(roomCode, true);
          const snap = currentSnapshot(roomCode, now);
          if (snap) {
            io.to(`room:${roomCode}`).emit('room:podium', snap);
          }
          return;
        }
      }

      publishRaceProgress(roomCode);
    }, 80);

    raceLoopTimers.set(roomCode, interval);
  }

  // REST API endpoints
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, persistence: 'in-memory', protocolVersion: 2 });
  });

  app.get('/api/public-url', (req, res) => {
    const rawProto = String(
      req.headers['x-forwarded-proto'] || req.protocol || 'http',
    )
      .split(',')[0]
      .trim();
    const rawHost = String(
      req.headers['x-forwarded-host'] || req.get('host') || '',
    )
      .split(',')[0]
      .trim();

    const resolution = resolvePublicJoinBaseUrl({
      configuredPublicUrl: PUBLIC_URL,
      requestProto: rawProto,
      requestHost: rawHost,
    });
    res.json({
      ...resolution,
      joinPath: '/join',
    });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const snap = engine.getRoomSnapshot(code);
    if (!snap) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy phòng đua.' });
      return;
    }
    res.json({
      ok: true,
      roomCode: snap.roomCode,
      status: snap.status,
      isDemo: snap.isDemo,
      playerCount: snap.playerCount,
      maxPlayers: snap.maxPlayers,
    });
  });

  // Socket.IO handlers
  io.on('connection', (socket) => {
    let lastPing=0;
    socket.on('net:ping', (cb?: (response: unknown)=>void) => {
      if(typeof cb!=='function')return;
      const now=performance.now();if(now-lastPing<250){cb({ok:false});return;}lastPing=now;
      cb({ok:true,serverTimeMs:Date.now(),transport:socket.conn.transport.name});
    });
    socket.on('net:hostMetrics',(payload:{roomCode?:string;hostSecret?:string}={},cb?:(result:unknown)=>void)=>{
      if(!engine.verifyHost(String(payload?.roomCode||''),payload?.hostSecret)){cb?.({ok:false});return;}
      cb?.({ok:true,eventLoopP95Ms:loopDelay.percentile(95)/1e6,eventLoopMaxMs:loopDelay.max/1e6,...metrics.get(payload.roomCode!)});
    });
    socket.on(
      'host:create',
      (
        payload: {
          protocolVersion?: number;
          isDemo?: boolean;
          demoCount?: number;
          config?: Partial<RaceConfig>;
        } = {},
        cb?: (res: unknown) => void,
      ) => {
        try {
          const isDemo = Boolean(payload?.isDemo);
          const created = engine.createRoom({
            isDemo,
            config: payload?.config,
          });
          if (isDemo) {
            const count =
              typeof payload?.demoCount === 'number' ? payload.demoCount : 30;
            engine.populateDemoRacers(created.roomCode, created.hostSecret, count);
          }
          subscribe(socket,created.roomCode,'host',payload.protocolVersion);
          socket.join(`host:${created.roomCode}`);
          const snapshot = currentSnapshot(created.roomCode)!;
          cb?.({
            ok: true,
            roomCode: created.roomCode,
            hostSecret: created.hostSecret,
            snapshot,
          });
        } catch {
          cb?.({ ok: false, error: 'Không thể tạo phòng mới.' });
        }
      },
    );

    socket.on(
      'host:reconnect',
      (
        payload: { roomCode?: string; hostSecret?: string; protocolVersion?:number } = {},
        cb?: (res: unknown) => void,
      ) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const hostSecret = String(payload?.hostSecret || '');
        const room = engine.verifyHost(roomCode, hostSecret);
        if (!room) {
          cb?.({
            ok: false,
            error: 'Không tìm thấy phòng hoặc khóa chủ phòng không hợp lệ.',
          });
          return;
        }
        subscribe(socket,roomCode,'host',payload.protocolVersion);
        socket.join(`host:${roomCode}`);
        cb?.({ ok: true, snapshot: currentSnapshot(roomCode) });
      },
    );

    socket.on(
      'host:updateConfig',
      (
        payload: {
          roomCode?: string;
          hostSecret?: string;
          config?: Partial<RaceConfig>;
        } = {},
        cb?: (res: unknown) => void,
      ) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const hostSecret = String(payload?.hostSecret || '');
        const result = engine.updateConfig(
          roomCode,
          hostSecret,
          payload?.config ?? {},
        );
        if (result.ok) {
          broadcastRoomSnapshot(roomCode, true);
        }
        cb?.(withSnapshot(result));
      },
    );

    socket.on(
      'host:start',
      (
        payload: { roomCode?: string; hostSecret?: string; protocolVersion?:number } = {},
        cb?: (res: unknown) => void,
      ) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const hostSecret = String(payload?.hostSecret || '');
        const result = engine.startCountdown(roomCode, hostSecret);
        if (!result.ok) {
          cb?.(withSnapshot(result));
          return;
        }

        clearRoomTimers(roomCode);
        broadcastRoomSnapshot(roomCode, true);
        cb?.(withSnapshot(result));

        const cdTimer = setInterval(() => {
          const tick = engine.tickCountdown(roomCode);
          if (!tick.changed) {
            clearInterval(cdTimer);
            countdownTimers.delete(roomCode);
            return;
          }
          broadcastRoomSnapshot(roomCode, true);
          if (tick.startedRace) {
            clearInterval(cdTimer);
            countdownTimers.delete(roomCode);
            io.to(`room:${roomCode}`).emit('room:go', {
              roundId: tick.snapshot?.roundId,
            });
            startRaceLoop(roomCode);
          }
        }, 1000);

        countdownTimers.set(roomCode, cdTimer);
      },
    );

    socket.on(
      'host:abort',
      (
        payload: { roomCode?: string; hostSecret?: string; protocolVersion?:number } = {},
        cb?: (res: unknown) => void,
      ) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const hostSecret = String(payload?.hostSecret || '');
        const result = engine.abortRace(roomCode, hostSecret);
        if (result.ok) {
          clearRoomTimers(roomCode);
          broadcastRoomSnapshot(roomCode, true);
          io.to(`room:${roomCode}`).emit('room:aborted', currentSnapshot(roomCode));
        }
        cb?.(withSnapshot(result));
      },
    );

    socket.on(
      'host:reset',
      (
        payload: { roomCode?: string; hostSecret?: string; protocolVersion?:number } = {},
        cb?: (res: unknown) => void,
      ) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const hostSecret = String(payload?.hostSecret || '');
        const result = engine.resetToLobby(roomCode, hostSecret);
        if (result.ok) {
          clearRoomTimers(roomCode);
          broadcastRoomSnapshot(roomCode, true);
        }
        cb?.(withSnapshot(result));
      },
    );

    socket.on(
      'host:removePlayer',
      (
        payload: { roomCode?: string; hostSecret?: string; playerId?: string } = {},
        cb?: (res: unknown) => void,
      ) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const hostSecret = String(payload?.hostSecret || '');
        const playerId = String(payload?.playerId || '');
        const result = engine.removePlayer(roomCode, hostSecret, playerId);
        if (result.ok) {
          const sockets = io.sockets.adapter.rooms.get(`room:${roomCode}`);
          if (sockets) {
            for (const sid of sockets) {
              const s = io.sockets.sockets.get(sid);
              if (s?.data?.role === 'player' && s.data.playerId === playerId) {
                s.emit('player:removed', {
                  roomCode,
                  reason: 'MC đã mời bạn rời phòng chờ.',
                });
                s.leave(`room:${roomCode}`);
              }
            }
          }
          broadcastRoomSnapshot(roomCode, true);
        }
        cb?.(withSnapshot(result));
      },
    );

    socket.on(
      'projector:watch',
      (payload: { roomCode?: string; protocolVersion?:number } = {}, cb?: (res: unknown) => void) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const snapshot = currentSnapshot(roomCode);
        if (!snapshot) {
          cb?.({
            ok: false,
            error: 'Không tìm thấy phòng đua đang hoạt động.',
          });
          return;
        }
        subscribe(socket,roomCode,'projector',payload.protocolVersion);
        cb?.({ ok: true, snapshot });
      },
    );

    socket.on(
      'player:join',
      (
        payload: {
          roomCode?: string;
          nickname?: string;
          protocolVersion?: number;
          playerId?: string;
          playerToken?: string;
          appearance?: unknown;
        } = {},
        cb?: (res: unknown) => void,
      ) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const nickname = String(payload?.nickname || '');
        const result = engine.joinPlayer({
          roomCode,
          nickname,
          playerId: payload?.playerId,
          playerToken: payload?.playerToken,
          appearance: payload?.appearance,
        });

        if (!result.ok || !result.playerId) {
          cb?.(withSnapshot(result));
          return;
        }

        subscribe(socket,roomCode,'player',payload.protocolVersion);
        const tapEpoch=randomUUID();
        socket.data.playerId=result.playerId;socket.data.tapEpoch=tapEpoch;
        tapEpochs.set(`${roomCode}:${result.playerId}`,tapEpoch);
        const state=personalState(currentSnapshot(roomCode)!,engine.getPhoneState(roomCode,result.playerId)!.player);
        const nextTapSeq=(engine.getRoom(roomCode)?.players.get(result.playerId)?.lastSeq ?? 0)+1;
        broadcastRoomSnapshot(roomCode,true);
        cb?.({...result,state,tapEpoch,nextTapSeq,protocolVersion:2});
      },
    );

    socket.on('player:appearance', (payload: {
      roomCode?: string; playerId?: string; playerToken?: string; roundId?: string; appearance?: unknown;
    } = {}, cb?: (res: unknown) => void) => {
      if (socket.data?.role !== 'player' || socket.data.playerId !== payload?.playerId ||
          socket.data.roomCode !== payload?.roomCode || typeof payload?.playerToken !== 'string' ||
          typeof payload?.roundId !== 'string') {
        cb?.({ ok: false, error: 'Invalid player session.' });
        return;
      }
      const result = engine.updateAppearance({ roomCode: socket.data.roomCode,
        playerId: socket.data.playerId, playerToken: payload.playerToken,
        roundId: payload.roundId, appearance: payload.appearance });
      if (result.ok) broadcastRoomSnapshot(socket.data.roomCode, true);
      cb?.(result.ok ? {...result,state:personalState(currentSnapshot(socket.data.roomCode)!,result.state!.player)} : result);
    });

    socket.on(
      'player:tapBatch',
      (payload: Partial<TapBatchPayload> = {}, cb?: (res: unknown) => void) => {
        if (
          typeof payload?.roomCode !== 'string' ||
          typeof payload?.playerId !== 'string' ||
          typeof payload?.playerToken !== 'string' ||
          typeof payload?.roundId !== 'string' ||
          typeof payload?.seq !== 'number' ||
          typeof payload?.taps !== 'number'
        ) {
          cb?.({ ok: false, reason: 'Dữ liệu thao tác không hợp lệ.' });
          return;
        }

        const roomCode = payload.roomCode.trim().toUpperCase();
        if(socket.data.role!=='player' || socket.data.roomCode!==roomCode || socket.data.playerId!==payload.playerId ||
           typeof payload.tapEpoch!=='string' || payload.tapEpoch!==socket.data.tapEpoch || tapEpochs.get(`${roomCode}:${payload.playerId}`)!==payload.tapEpoch) {
          cb?.({ok:false,reason:'expired_connection',roundId:payload.roundId,seq:payload.seq});return;
        }
        const serverReceivedAtMs=Date.now(),started=performance.now();
        const result = engine.processTapBatch({
          roomCode,
          playerId: payload.playerId,
          playerToken: payload.playerToken,
          roundId: payload.roundId,
          seq: payload.seq,
          taps: payload.taps,
        });

        cb?.({...result.ack,...stamp(roomCode),roomCode,serverReceivedAtMs,serverProcessingMs:performance.now()-started});

        if (result.newlyFinished.length > 0) {
          io.to(`room:${roomCode}`).emit('room:finisher', {
            finishers: result.newlyFinished,
          });
        }

        if (result.raceCompleted) {
          clearRoomTimers(roomCode);
          broadcastRoomSnapshot(roomCode, true);
          const snap = currentSnapshot(roomCode);
          if (snap) {
            io.to(`room:${roomCode}`).emit('room:podium', snap);
          }
        } else if (result.ack.acceptedDelta > 0) {
          dirtyRooms.add(roomCode);
        }
      },
    );

    socket.on('disconnect', () => {
      if (
        tapEpochs.get(`${socket.data?.roomCode}:${socket.data?.playerId}`) === socket.data?.tapEpoch &&
        socket.data?.role === 'player' &&
        socket.data?.roomCode &&
        socket.data?.playerId
      ) {
        const roomCode = socket.data.roomCode as string;
        const playerId = socket.data.playerId as string;
        engine.setPlayerConnection(roomCode, playerId, false);
        broadcastRoomSnapshot(roomCode, false);
      }
    });
  });

  if (serveAssets && !IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    viteCleanup=()=>vite.close();
    app.use(vite.middlewares);
  } else if (serveAssets) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h', setHeaders(res,file) { if(file.endsWith('.html'))res.setHeader('Cache-Control','no-cache'); } }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.on('close',()=>{
    for(const code of new Set([...countdownTimers.keys(),...raceLoopTimers.keys()]))clearRoomTimers(code);
    for(const timer of deferredFullBroadcasts.values())clearTimeout(timer);
    deferredFullBroadcasts.clear();loopDelay.disable();void viteCleanup?.();
  });
  return { app, server, io, engine };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  createGameServer().then(({ server }) => {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(
        `[Hanh trinh xuyen Viet] Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`,
      );
    });
  });
}
