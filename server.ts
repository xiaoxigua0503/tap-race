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

export async function createGameServer() {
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

  // Active timers per room
  const countdownTimers = new Map<string, NodeJS.Timeout>();
  const raceLoopTimers = new Map<string, NodeJS.Timeout>();
  const lastBroadcastAt = new Map<string, number>();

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

  function broadcastRoomSnapshot(roomCode: string, force = false) {
    const now = Date.now();
    const prev = lastBroadcastAt.get(roomCode) ?? 0;
    if (!force && now - prev < 55) return;
    lastBroadcastAt.set(roomCode, now);

    const snapshot = engine.getRoomSnapshot(roomCode, now);
    if (!snapshot) return;
    io.to(`room:${roomCode}`).emit('room:snapshot', snapshot);
  }

  function sendPersonalStates(roomCode: string) {
    const room = engine.getRoom(roomCode);
    if (!room) return;
    const sockets = io.sockets.adapter.rooms.get(`room:${roomCode}`);
    if (!sockets) return;
    const now = Date.now();
    for (const socketId of sockets) {
      const sock = io.sockets.sockets.get(socketId);
      if (sock?.data?.role === 'player' && sock.data.playerId) {
        const state = engine.getPhoneState(roomCode, sock.data.playerId, now);
        if (state) {
          sock.emit('phone:state', state);
        }
      }
    }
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
        if (stepRes.newlyFinished.length > 0) {
          io.to(`room:${roomCode}`).emit('room:finisher', {
            finishers: stepRes.newlyFinished,
          });
        }
        if (stepRes.raceCompleted) {
          clearRoomTimers(roomCode);
          broadcastRoomSnapshot(roomCode, true);
          const snap = engine.getRoomSnapshot(roomCode, now);
          if (snap) {
            io.to(`room:${roomCode}`).emit('room:podium', snap);
          }
          sendPersonalStates(roomCode);
          return;
        }
      }

      broadcastRoomSnapshot(roomCode, true);
      sendPersonalStates(roomCode);
    }, 100);

    raceLoopTimers.set(roomCode, interval);
  }

  // REST API endpoints
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, persistence: 'in-memory' });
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
    socket.on(
      'host:create',
      (
        payload: {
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
          socket.join(`room:${created.roomCode}`);
          socket.join(`host:${created.roomCode}`);
          socket.data = {
            role: 'host',
            roomCode: created.roomCode,
          };
          const snapshot = engine.getRoomSnapshot(created.roomCode)!;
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
        payload: { roomCode?: string; hostSecret?: string } = {},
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
        socket.join(`room:${roomCode}`);
        socket.join(`host:${roomCode}`);
        socket.data = { role: 'host', roomCode };
        cb?.({ ok: true, snapshot: engine.getRoomSnapshot(roomCode) });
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
          sendPersonalStates(roomCode);
        }
        cb?.(result);
      },
    );

    socket.on(
      'host:start',
      (
        payload: { roomCode?: string; hostSecret?: string } = {},
        cb?: (res: unknown) => void,
      ) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const hostSecret = String(payload?.hostSecret || '');
        const result = engine.startCountdown(roomCode, hostSecret);
        if (!result.ok) {
          cb?.(result);
          return;
        }

        clearRoomTimers(roomCode);
        broadcastRoomSnapshot(roomCode, true);
        sendPersonalStates(roomCode);
        cb?.(result);

        const cdTimer = setInterval(() => {
          const tick = engine.tickCountdown(roomCode);
          if (!tick.changed) {
            clearInterval(cdTimer);
            countdownTimers.delete(roomCode);
            return;
          }
          broadcastRoomSnapshot(roomCode, true);
          sendPersonalStates(roomCode);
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
        payload: { roomCode?: string; hostSecret?: string } = {},
        cb?: (res: unknown) => void,
      ) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const hostSecret = String(payload?.hostSecret || '');
        const result = engine.abortRace(roomCode, hostSecret);
        if (result.ok) {
          clearRoomTimers(roomCode);
          broadcastRoomSnapshot(roomCode, true);
          io.to(`room:${roomCode}`).emit('room:aborted', result.snapshot);
          sendPersonalStates(roomCode);
        }
        cb?.(result);
      },
    );

    socket.on(
      'host:reset',
      (
        payload: { roomCode?: string; hostSecret?: string } = {},
        cb?: (res: unknown) => void,
      ) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const hostSecret = String(payload?.hostSecret || '');
        clearRoomTimers(roomCode);
        const result = engine.resetToLobby(roomCode, hostSecret);
        if (result.ok) {
          broadcastRoomSnapshot(roomCode, true);
          sendPersonalStates(roomCode);
        }
        cb?.(result);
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
        cb?.(result);
      },
    );

    socket.on(
      'projector:watch',
      (payload: { roomCode?: string } = {}, cb?: (res: unknown) => void) => {
        const roomCode = String(payload?.roomCode || '').trim().toUpperCase();
        const snapshot = engine.getRoomSnapshot(roomCode);
        if (!snapshot) {
          cb?.({
            ok: false,
            error: 'Không tìm thấy phòng đua đang hoạt động.',
          });
          return;
        }
        socket.join(`room:${roomCode}`);
        socket.data = { role: 'projector', roomCode };
        cb?.({ ok: true, snapshot });
      },
    );

    socket.on(
      'player:join',
      (
        payload: {
          roomCode?: string;
          nickname?: string;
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
          cb?.(result);
          return;
        }

        socket.join(`room:${roomCode}`);
        socket.data = {
          role: 'player',
          roomCode,
          playerId: result.playerId,
        };

        broadcastRoomSnapshot(roomCode, true);
        cb?.(result);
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
      cb?.(result);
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
        const result = engine.processTapBatch({
          roomCode,
          playerId: payload.playerId,
          playerToken: payload.playerToken,
          roundId: payload.roundId,
          seq: payload.seq,
          taps: payload.taps,
        });

        cb?.(result.ack);

        if (result.newlyFinished.length > 0) {
          io.to(`room:${roomCode}`).emit('room:finisher', {
            finishers: result.newlyFinished,
          });
        }

        if (result.raceCompleted) {
          clearRoomTimers(roomCode);
          broadcastRoomSnapshot(roomCode, true);
          const snap = engine.getRoomSnapshot(roomCode);
          if (snap) {
            io.to(`room:${roomCode}`).emit('room:podium', snap);
          }
          sendPersonalStates(roomCode);
        } else if (result.ack.acceptedDelta > 0) {
          broadcastRoomSnapshot(roomCode, false);
        }
      },
    );

    socket.on('disconnect', () => {
      if (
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

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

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
