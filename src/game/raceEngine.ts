import { DEFAULT_APPEARANCE, characterFromAppearance, validateAppearance } from '../shared/appearance';
import crypto from 'node:crypto';
import {
  ALL_CHARACTER_COMBOS,
  EXPRESSION_LIST,
  createCharacterFromCombo,
  formatShortNickname,
} from '../shared/characters';
import type {
  CottonCharacter,
  PhonePlayerState,
  PublicPlayer,
  RaceConfig,
  RoomSnapshot,
  RoomStatus,
  TapBatchAck,
  TapBatchPayload,
} from '../shared/types';

export const MAX_PLAYERS = 100;

export const DEFAULT_RACE_CONFIG: RaceConfig = {
  // ~45 seconds at 4 taps/sec = 180 taps
  targetTaps: 180,
  // Reasonable human upper ceiling (16 taps/s sustained, burst 6 taps per 150ms packet)
  maxTapsPerSecond: 16,
  maxBurstTaps: 6,
  countdownSeconds: 3,
  bgCycleMs: 5000,
};

export interface InternalPlayer {
  id: string;
  token: string;
  nickname: string;
  shortName: string;
  character: CottonCharacter;
  acceptedTaps: number;
  lastSeq: number;
  /** Sliding-window timestamps (ms) of recently accepted individual taps for rate limiting */
  recentTapTimestamps: number[];
  laneOrder: number;
  joinOrder: number;
  connected: boolean;
  isBot: boolean;
  botBaseRate: number; // taps per sec when isBot=true
  botAccum: number;
  finishedPlace: number | null;
  finishTimeMs: number | null;
  lastUpdatedAtMs: number;
}

export interface InternalRoom {
  roomCode: string;
  hostSecret: string;
  roundId: string;
  status: RoomStatus;
  isDemo: boolean;
  config: RaceConfig;
  createdAtMs: number;
  countdownRemaining: number;
  raceStartMs: number | null;
  raceEndMs: number | null;
  players: Map<string, InternalPlayer>;
  finishOrder: string[]; // ordered list of playerIds who finished
  abortedReason?: string;
}

export interface CreateRoomOptions {
  isDemo?: boolean;
  config?: Partial<RaceConfig>;
  roomCodeOverride?: string;
  nowMs?: number;
}

export class RaceEngine {
  private rooms = new Map<string, InternalRoom>();
  private rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  private generateRoomCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 200; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += alphabet[Math.floor(this.rng() * alphabet.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
  }

  private generateId(bytes = 12): string {
    return crypto.randomBytes(bytes).toString('hex');
  }

  public createRoom(options: CreateRoomOptions = {}): {
    roomCode: string;
    hostSecret: string;
    snapshot: RoomSnapshot;
  } {
    const nowMs = options.nowMs ?? Date.now();
    const roomCode = options.roomCodeOverride
      ? options.roomCodeOverride.toUpperCase()
      : this.generateRoomCode();
    const hostSecret = this.generateId(24);
    const config: RaceConfig = {
      ...DEFAULT_RACE_CONFIG,
      ...options.config,
    };

    const room: InternalRoom = {
      roomCode,
      hostSecret,
      roundId: this.generateId(8),
      status: 'lobby',
      isDemo: Boolean(options.isDemo),
      config,
      createdAtMs: nowMs,
      countdownRemaining: config.countdownSeconds,
      raceStartMs: null,
      raceEndMs: null,
      players: new Map(),
      finishOrder: [],
    };

    this.rooms.set(roomCode, room);
    return {
      roomCode,
      hostSecret,
      snapshot: this.getRoomSnapshot(roomCode, nowMs)!,
    };
  }

  public getRoom(roomCode: string): InternalRoom | undefined {
    return this.rooms.get(roomCode.trim().toUpperCase());
  }

  public deleteRoom(roomCode: string): boolean {
    return this.rooms.delete(roomCode.trim().toUpperCase());
  }

  public verifyHost(roomCode: string, hostSecret?: string): InternalRoom | null {
    if (!hostSecret) return null;
    const room = this.getRoom(roomCode);
    if (!room) return null;
    const a = Buffer.from(room.hostSecret);
    const b = Buffer.from(hostSecret);
    if (a.length !== b.length) return null;
    if (!crypto.timingSafeEqual(a, b)) return null;
    return room;
  }

  private assignDemoCharacter(room: InternalRoom): CottonCharacter {
    const available = ALL_CHARACTER_COMBOS.slice(0, 12);

    // Balance sprite assignment evenly so all 12 distinct character designs appear before any repeat
    const spriteCounts = new Map<string, number>();
    for (const p of room.players.values()) {
      spriteCounts.set(
        p.character.spriteId,
        (spriteCounts.get(p.character.spriteId) ?? 0) + 1,
      );
    }
    let minCount = Infinity;
    for (const c of available) {
      const cnt = spriteCounts.get(c.spriteId) ?? 0;
      if (cnt < minCount) minCount = cnt;
    }
    const balancedPool = available.filter(
      (c) => (spriteCounts.get(c.spriteId) ?? 0) === minCount,
    );

    const chosen = balancedPool[Math.floor(this.rng() * balancedPool.length)];
    const expr =
      EXPRESSION_LIST[Math.floor(this.rng() * EXPRESSION_LIST.length)];
    return createCharacterFromCombo(chosen, expr);
  }

  /**
   * Computes a deterministic staggered lane index (0..99) using a coprime stride
   * so players fill rows across the full racing track evenly rather than clumping at top.
   */
  private computeLaneOrder(joinOrder: number): number {
    return (joinOrder * 37 + 13) % MAX_PLAYERS;
  }

  public updateConfig(
    roomCode: string,
    hostSecret: string,
    partial: Partial<RaceConfig>,
  ): { ok: boolean; error?: string; snapshot?: RoomSnapshot } {
    const room = this.verifyHost(roomCode, hostSecret);
    if (!room) {
      return { ok: false, error: 'Không có quyền điều khiển phòng này.' };
    }
    if (room.status !== 'lobby') {
      return {
        ok: false,
        error: 'Chỉ có thể điều chỉnh quãng đường khi đang ở sảnh chờ.',
      };
    }
    const nextTarget =
      typeof partial.targetTaps === 'number' && Number.isFinite(partial.targetTaps)
        ? Math.max(30, Math.min(600, Math.round(partial.targetTaps)))
        : room.config.targetTaps;
    const nextRate =
      typeof partial.maxTapsPerSecond === 'number' &&
      Number.isFinite(partial.maxTapsPerSecond)
        ? Math.max(5, Math.min(30, Math.round(partial.maxTapsPerSecond)))
        : room.config.maxTapsPerSecond;
    const nextBg =
      typeof partial.bgCycleMs === 'number' && Number.isFinite(partial.bgCycleMs)
        ? Math.max(2000, Math.min(20000, Math.round(partial.bgCycleMs)))
        : room.config.bgCycleMs;

    room.config = {
      ...room.config,
      targetTaps: nextTarget,
      maxTapsPerSecond: nextRate,
      bgCycleMs: nextBg,
    };

    return { ok: true, snapshot: this.getRoomSnapshot(room.roomCode)! };
  }

  public joinPlayer(params: {
    roomCode: string;
    nickname: string;
    playerId?: string;
    playerToken?: string;
    appearance?: unknown;
    nowMs?: number;
  }): {
    ok: boolean;
    error?: string;
    playerId?: string;
    playerToken?: string;
    state?: PhonePlayerState;
    reconnected?: boolean;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const room = this.getRoom(params.roomCode);
    if (!room) {
      return { ok: false, error: 'Không tìm thấy mã phòng này.' };
    }

    // Attempt reconnect first if playerId & playerToken match
    if (params.playerId && params.playerToken) {
      const existing = room.players.get(params.playerId);
      if (existing && existing.token === params.playerToken) {
        existing.connected = true;
        return {
          ok: true,
          playerId: existing.id,
          playerToken: existing.token,
          reconnected: true,
          state: this.getPhoneState(room.roomCode, existing.id, nowMs)!,
        };
      }
    }

    if (room.isDemo) {
      return {
        ok: false,
        error: 'Đây là phòng thử nghiệm tự động. Hãy tạo phòng thật để tham gia bằng điện thoại.',
      };
    }

    if (room.players.size >= MAX_PLAYERS) {
      return {
        ok: false,
        error: `Phòng đã đủ ${MAX_PLAYERS} người chơi. Vui lòng chờ lượt đua tiếp theo!`,
      };
    }

    if (room.status === 'podium' || room.status === 'aborted') {
      return {
        ok: false,
        error: 'Lượt đua này đã kết thúc. Chờ chủ phòng mở ván mới nhé!',
      };
    }

    const cleanName = params.nickname.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (cleanName.length < 1) {
      return { ok: false, error: 'Vui lòng nhập tên hiển thị.' };
    }

    const playerId = this.generateId(10);
    const playerToken = this.generateId(16);
    const joinOrder = room.players.size;
    const appearance = validateAppearance(params.appearance === undefined ? DEFAULT_APPEARANCE : params.appearance);
    if (!appearance) return { ok: false, error: 'Lựa chọn kẹo không hợp lệ / Invalid candy style.' };
    const character = characterFromAppearance(appearance);

    const player: InternalPlayer = {
      id: playerId,
      token: playerToken,
      nickname: cleanName,
      shortName: formatShortNickname(cleanName, 9),
      character,
      acceptedTaps: 0,
      lastSeq: 0,
      recentTapTimestamps: [],
      laneOrder: this.computeLaneOrder(joinOrder),
      joinOrder,
      connected: true,
      isBot: false,
      botBaseRate: 0,
      botAccum: 0,
      finishedPlace: null,
      finishTimeMs: null,
      lastUpdatedAtMs: nowMs,
    };

    room.players.set(playerId, player);

    return {
      ok: true,
      playerId,
      playerToken,
      reconnected: false,
      state: this.getPhoneState(room.roomCode, playerId, nowMs)!,
    };
  }

  public updateAppearance(params: {
    roomCode: string; playerId: string; playerToken: string; roundId: string; appearance: unknown;
  }): { ok: boolean; error?: string; state?: PhonePlayerState } {
    const room = this.getRoom(params.roomCode);
    const player = room?.players.get(params.playerId);
    if (!room || !player || player.token !== params.playerToken || player.isBot) {
      return { ok: false, error: 'Xác thực người chơi không hợp lệ / Invalid player.' };
    }
    if (room.status !== 'lobby' || room.roundId !== params.roundId) {
      return { ok: false, error: 'Đã khóa tạo kẹo / Candy styling is locked.' };
    }
    const appearance = validateAppearance(params.appearance);
    if (!appearance) return { ok: false, error: 'Lựa chọn kẹo không hợp lệ / Invalid candy style.' };
    player.character = characterFromAppearance(appearance);
    return { ok: true, state: this.getPhoneState(room.roomCode, player.id)! };
  }

  public setPlayerConnection(
    roomCode: string,
    playerId: string,
    connected: boolean,
  ): void {
    const room = this.getRoom(roomCode);
    const player = room?.players.get(playerId);
    if (player && !player.isBot) {
      player.connected = connected;
    }
  }

  public removePlayer(
    roomCode: string,
    hostSecret: string,
    playerId: string,
    nowMs = Date.now(),
  ): { ok: boolean; error?: string; snapshot?: RoomSnapshot } {
    const room = this.verifyHost(roomCode, hostSecret);
    if (!room) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền quản lý người chơi.' };
    }
    if (room.status !== 'lobby') {
      return {
        ok: false,
        error: 'Chỉ có thể mời người chơi rời phòng khi đang ở sảnh chờ.',
      };
    }
    const existing = room.players.get(playerId);
    if (!existing) {
      return { ok: false, error: 'Không tìm thấy người chơi này trong phòng.' };
    }
    room.players.delete(playerId);
    return { ok: true, snapshot: this.getRoomSnapshot(room.roomCode, nowMs)! };
  }

  public populateDemoRacers(
    roomCode: string,
    hostSecret: string,
    count: number,
    nowMs = Date.now(),
  ): { ok: boolean; error?: string; snapshot?: RoomSnapshot } {
    const room = this.verifyHost(roomCode, hostSecret);
    if (!room) {
      return { ok: false, error: 'Không có quyền điều khiển phòng.' };
    }
    if (!room.isDemo) {
      return { ok: false, error: 'Chỉ áp dụng cho phòng thử nghiệm.' };
    }
    const clampedCount = Math.max(1, Math.min(MAX_PLAYERS, Math.round(count)));
    room.players.clear();
    room.finishOrder = [];

    const firstNames = [
      'Minh Anh', 'Gia Bảo', 'Thảo Vy', 'Hoàng Nam', 'Ngọc Hân',
      'Đức Anh', 'Khánh Linh', 'Tuấn Kiệt', 'Phương Nhi', 'Quốc Bảo',
      'Hải Đăng', 'Tường Vy', 'Anh Thư', 'Minh Khôi', 'Bảo Ngọc',
      'Nhật Minh', 'Thanh Trúc', 'Trung Kiên', 'Yến Nhi', 'Hữu Phước',
    ];
    const suffixes = ['Sài Gòn', 'Hà Nội', 'Đà Nẵng', 'Huế', 'Cần Thơ', 'Hội An', 'Đà Lạt', 'Hạ Long'];

    for (let i = 0; i < clampedCount; i++) {
      const base = firstNames[i % firstNames.length];
      const suffix = i >= firstNames.length ? ` ${suffixes[i % suffixes.length]}` : '';
      const nickname = `${base}${suffix}`.slice(0, 24);
      const id = `bot_${i + 1}`;
      // Spread bot speeds around 3.2 - 4.8 taps/sec so leaders finish around ~40-48s on 180 taps
      const botBaseRate = 3.1 + this.rng() * 1.75;
      const player: InternalPlayer = {
        id,
        token: `bot_tok_${i + 1}`,
        nickname,
        shortName: formatShortNickname(nickname, 9),
        character: this.assignDemoCharacter(room),
        acceptedTaps: 0,
        lastSeq: 0,
        recentTapTimestamps: [],
        laneOrder: this.computeLaneOrder(i),
        joinOrder: i,
        connected: true,
        isBot: true,
        botBaseRate,
        botAccum: 0,
        finishedPlace: null,
        finishTimeMs: null,
        lastUpdatedAtMs: nowMs,
      };
      room.players.set(id, player);
    }

    return { ok: true, snapshot: this.getRoomSnapshot(roomCode, nowMs)! };
  }

  public startCountdown(
    roomCode: string,
    hostSecret: string,
    nowMs = Date.now(),
  ): { ok: boolean; error?: string; snapshot?: RoomSnapshot } {
    const room = this.verifyHost(roomCode, hostSecret);
    if (!room) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu cuộc đua.' };
    }
    if (room.status !== 'lobby') {
      return { ok: false, error: 'Cuộc đua đã bắt đầu hoặc đang diễn ra.' };
    }
    if (room.players.size === 0) {
      return { ok: false, error: 'Chưa có người chơi nào tham gia phòng.' };
    }

    room.status = 'countdown';
    room.countdownRemaining = room.config.countdownSeconds;
    room.raceStartMs = null;
    room.raceEndMs = null;
    room.finishOrder = [];
    room.abortedReason = undefined;
    for (const p of room.players.values()) {
      p.acceptedTaps = 0;
      p.lastSeq = 0;
      p.recentTapTimestamps = [];
      p.botAccum = 0;
      p.finishedPlace = null;
      p.finishTimeMs = null;
    }

    return { ok: true, snapshot: this.getRoomSnapshot(roomCode, nowMs)! };
  }

  /**
   * Advances countdown by 1 second; returns whether race just transitioned to 'racing'.
   */
  public tickCountdown(
    roomCode: string,
    nowMs = Date.now(),
  ): { changed: boolean; startedRace: boolean; snapshot: RoomSnapshot | null } {
    const room = this.getRoom(roomCode);
    if (!room || room.status !== 'countdown') {
      return { changed: false, startedRace: false, snapshot: null };
    }
    if (room.countdownRemaining > 1) {
      room.countdownRemaining -= 1;
      return {
        changed: true,
        startedRace: false,
        snapshot: this.getRoomSnapshot(roomCode, nowMs),
      };
    }
    room.countdownRemaining = 0;
    room.status = 'racing';
    room.raceStartMs = nowMs;
    return {
      changed: true,
      startedRace: true,
      snapshot: this.getRoomSnapshot(roomCode, nowMs),
    };
  }

  /**
   * Processes a batched tap packet from a player's phone.
   * Enforces:
   * - room status === 'racing'
   * - matching roundId (drops stale-round packets)
   * - monotonic sequence deduplication (seq > player.lastSeq)
   * - sliding-window server-side tap rate limit & per-batch burst cap
   * - stops accepting taps once player has finished
   */
  public processTapBatch(
    payload: TapBatchPayload,
    nowMs = Date.now(),
  ): {
    ack: TapBatchAck;
    newlyFinished: PublicPlayer[];
    raceCompleted: boolean;
  } {
    const room = this.getRoom(payload.roomCode);
    if (!room) {
      return {
        ack: {
          ok: false,
          reason: 'Phòng không tồn tại.',
          roundId: payload.roundId,
          seq: payload.seq,
          acceptedTaps: 0,
          acceptedDelta: 0,
          droppedByRateLimit: 0,
          progress: 0,
          rank: 0,
          finishedPlace: null,
          finishTimeMs: null,
          status: 'aborted',
        },
        newlyFinished: [],
        raceCompleted: false,
      };
    }

    const player = room.players.get(payload.playerId);
    if (!player || player.token !== payload.playerToken) {
      return {
        ack: {
          ok: false,
          reason: 'Xác thực người chơi không hợp lệ.',
          roundId: room.roundId,
          seq: payload.seq,
          acceptedTaps: 0,
          acceptedDelta: 0,
          droppedByRateLimit: 0,
          progress: 0,
          rank: 0,
          finishedPlace: null,
          finishTimeMs: null,
          status: room.status,
        },
        newlyFinished: [],
        raceCompleted: false,
      };
    }

    const currentRank = () => this.computePlayerRank(room, player.id);

    // Reject stale round packets safely
    if (payload.roundId !== room.roundId) {
      return {
        ack: {
          ok: false,
          reason: 'Gói tin thuộc lượt đua cũ.',
          roundId: room.roundId,
          seq: payload.seq,
          acceptedTaps: player.acceptedTaps,
          acceptedDelta: 0,
          droppedByRateLimit: 0,
          progress: this.computeProgress(room, player),
          rank: currentRank(),
          finishedPlace: player.finishedPlace,
          finishTimeMs: player.finishTimeMs,
          status: room.status,
        },
        newlyFinished: [],
        raceCompleted: false,
      };
    }

    // Do not count taps before GO or after race ended
    if (room.status !== 'racing') {
      return {
        ack: {
          ok: false,
          reason:
            room.status === 'countdown' || room.status === 'lobby'
              ? 'Cuộc đua chưa xuất phát.'
              : 'Cuộc đua đã kết thúc.',
          roundId: room.roundId,
          seq: payload.seq,
          acceptedTaps: player.acceptedTaps,
          acceptedDelta: 0,
          droppedByRateLimit: 0,
          progress: this.computeProgress(room, player),
          rank: currentRank(),
          finishedPlace: player.finishedPlace,
          finishTimeMs: player.finishTimeMs,
          status: room.status,
        },
        newlyFinished: [],
        raceCompleted: false,
      };
    }

    // Do not count taps after player already finished
    if (player.finishedPlace !== null) {
      return {
        ack: {
          ok: true,
          roundId: room.roundId,
          seq: payload.seq,
          acceptedTaps: player.acceptedTaps,
          acceptedDelta: 0,
          droppedByRateLimit: 0,
          progress: 1,
          rank: currentRank(),
          finishedPlace: player.finishedPlace,
          finishTimeMs: player.finishTimeMs,
          status: room.status,
        },
        newlyFinished: [],
        raceCompleted: false,
      };
    }

    // Sequence deduplication: ignore duplicate/replayed seq numbers idempotently
    if (!Number.isInteger(payload.seq) || payload.seq <= player.lastSeq) {
      return {
        ack: {
          ok: true,
          reason: 'duplicate_seq',
          roundId: room.roundId,
          seq: payload.seq,
          acceptedTaps: player.acceptedTaps,
          acceptedDelta: 0,
          droppedByRateLimit: 0,
          progress: this.computeProgress(room, player),
          rank: currentRank(),
          finishedPlace: player.finishedPlace,
          finishTimeMs: player.finishTimeMs,
          status: room.status,
        },
        newlyFinished: [],
        raceCompleted: false,
      };
    }

    player.lastSeq = payload.seq;

    const requestedTaps =
      Number.isFinite(payload.taps) && payload.taps > 0
        ? Math.min(20, Math.floor(payload.taps))
        : 0;

    if (requestedTaps === 0) {
      return {
        ack: {
          ok: true,
          roundId: room.roundId,
          seq: payload.seq,
          acceptedTaps: player.acceptedTaps,
          acceptedDelta: 0,
          droppedByRateLimit: 0,
          progress: this.computeProgress(room, player),
          rank: currentRank(),
          finishedPlace: player.finishedPlace,
          finishTimeMs: player.finishTimeMs,
          status: room.status,
        },
        newlyFinished: [],
        raceCompleted: false,
      };
    }

    // Sliding 1-second window rate limiter + per-batch burst cap
    const windowStart = nowMs - 1000;
    player.recentTapTimestamps = player.recentTapTimestamps.filter(
      (t) => t > windowStart,
    );
    const remainingInWindow = Math.max(
      0,
      room.config.maxTapsPerSecond - player.recentTapTimestamps.length,
    );
    const cappedByBurst = Math.min(requestedTaps, room.config.maxBurstTaps);
    const allowedTaps = Math.min(cappedByBurst, remainingInWindow);
    const droppedByRateLimit = requestedTaps - allowedTaps;

    for (let i = 0; i < allowedTaps; i++) {
      player.recentTapTimestamps.push(nowMs);
    }

    const prevTaps = player.acceptedTaps;
    player.acceptedTaps = Math.min(
      room.config.targetTaps,
      prevTaps + allowedTaps,
    );
    player.lastUpdatedAtMs = nowMs;

    const newlyFinished: PublicPlayer[] = [];
    let raceCompleted = false;

    if (
      prevTaps < room.config.targetTaps &&
      player.acceptedTaps >= room.config.targetTaps
    ) {
      const crossing = this.resolveBatchCrossings(
        room,
        [
          {
            player,
            neededFraction:
              (room.config.targetTaps - prevTaps) / Math.max(1, allowedTaps),
            receivedAtMs: nowMs,
          },
        ],
        nowMs,
      );
      newlyFinished.push(...crossing.newlyFinished);
      raceCompleted = crossing.raceCompleted;
    }

    const updatedRank = this.computePlayerRank(room, player.id);

    return {
      ack: {
        ok: true,
        roundId: room.roundId,
        seq: payload.seq,
        acceptedTaps: player.acceptedTaps,
        acceptedDelta: player.acceptedTaps - prevTaps,
        droppedByRateLimit,
        progress: this.computeProgress(room, player),
        rank: updatedRank,
        finishedPlace: player.finishedPlace,
        finishTimeMs: player.finishTimeMs,
        status: room.status,
      },
      newlyFinished,
      raceCompleted,
    };
  }

  /**
   * Resolves one or more players crossing targetTaps in the same batch/tick
   * using a documented deterministic rule:
   * 1. Lower neededFraction = player needed fewer taps from the batch to cross,
   *    meaning they crossed earlier within the batch window.
   * 2. Earlier server receipt timestamp (receivedAtMs).
   * 3. Lower joinOrder (deterministic tie-break).
   */
  public resolveBatchCrossings(
    room: InternalRoom,
    crossings: {
      player: InternalPlayer;
      neededFraction: number;
      receivedAtMs: number;
    }[],
    nowMs: number,
  ): { newlyFinished: PublicPlayer[]; raceCompleted: boolean } {
    if (room.status !== 'racing' || crossings.length === 0) {
      return { newlyFinished: [], raceCompleted: false };
    }

    const requiredPodiumCount = this.getRequiredPodiumCount(room);

    const sorted = [...crossings].sort((a, b) => {
      if (Math.abs(a.neededFraction - b.neededFraction) > 1e-6) {
        return a.neededFraction - b.neededFraction;
      }
      if (a.receivedAtMs !== b.receivedAtMs) {
        return a.receivedAtMs - b.receivedAtMs;
      }
      return a.player.joinOrder - b.player.joinOrder;
    });

    const newlyFinished: PublicPlayer[] = [];
    const raceStart = room.raceStartMs ?? nowMs;

    for (const entry of sorted) {
      const p = entry.player;
      if (p.finishedPlace !== null) continue;
      if (room.finishOrder.length >= requiredPodiumCount) break;

      const place = room.finishOrder.length + 1;
      p.finishedPlace = place;
      p.finishTimeMs = Math.max(100, Math.round(nowMs - raceStart));
      p.acceptedTaps = room.config.targetTaps;
      room.finishOrder.push(p.id);
      newlyFinished.push(this.toPublicPlayer(room, p, place));
    }

    let raceCompleted = false;
    if (room.finishOrder.length >= requiredPodiumCount) {
      room.status = 'podium';
      room.raceEndMs = nowMs;
      raceCompleted = true;
    }

    return { newlyFinished, raceCompleted };
  }

  /**
   * Advances simulated demo racers in an isolated demo room.
   * Real players are never simulated or auto-advanced.
   */
  public stepDemoBots(
    roomCode: string,
    dtMs: number,
    nowMs = Date.now(),
  ): { newlyFinished: PublicPlayer[]; raceCompleted: boolean } {
    const room = this.getRoom(roomCode);
    if (!room || !room.isDemo || room.status !== 'racing') {
      return { newlyFinished: [], raceCompleted: false };
    }

    const dtSec = Math.min(0.25, Math.max(0, dtMs / 1000));
    const crossings: {
      player: InternalPlayer;
      neededFraction: number;
      receivedAtMs: number;
    }[] = [];

    for (const p of room.players.values()) {
      if (!p.isBot || p.finishedPlace !== null) continue;
      // Slight natural human-like tap cadence jitter (±18%)
      const jitter = 0.82 + this.rng() * 0.36;
      p.botAccum += p.botBaseRate * jitter * dtSec;
      const wholeTaps = Math.floor(p.botAccum);
      if (wholeTaps > 0) {
        p.botAccum -= wholeTaps;
        const prevTaps = p.acceptedTaps;
        p.acceptedTaps = Math.min(room.config.targetTaps, prevTaps + wholeTaps);
        p.lastUpdatedAtMs = nowMs;
        if (
          prevTaps < room.config.targetTaps &&
          p.acceptedTaps >= room.config.targetTaps
        ) {
          crossings.push({
            player: p,
            neededFraction:
              (room.config.targetTaps - prevTaps) / Math.max(1, wholeTaps),
            receivedAtMs: nowMs,
          });
        }
      }
    }

    return this.resolveBatchCrossings(room, crossings, nowMs);
  }

  /**
   * For >= 3 participants, race stops immediately once 3rd place is confirmed.
   * For < 3 participants (1 or 2), wait for all eligible participants to finish.
   */
  public getRequiredPodiumCount(room: InternalRoom): number {
    return Math.min(3, Math.max(1, room.players.size));
  }

  public abortRace(
    roomCode: string,
    hostSecret: string,
    reason = 'Chủ phòng đã kết thúc sớm lượt đua.',
    nowMs = Date.now(),
  ): { ok: boolean; error?: string; snapshot?: RoomSnapshot } {
    const room = this.verifyHost(roomCode, hostSecret);
    if (!room) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể hủy lượt đua.' };
    }
    if (room.status !== 'countdown' && room.status !== 'racing') {
      return { ok: false, error: 'Không có lượt đua nào đang diễn ra.' };
    }
    room.status = 'aborted';
    room.raceEndMs = nowMs;
    room.abortedReason = reason;
    // Note: intentionally DO NOT fabricate finishers! Keep only genuine confirmed finishers.
    return { ok: true, snapshot: this.getRoomSnapshot(roomCode, nowMs)! };
  }

  public resetToLobby(
    roomCode: string,
    hostSecret: string,
    nowMs = Date.now(),
  ): { ok: boolean; error?: string; snapshot?: RoomSnapshot } {
    const room = this.verifyHost(roomCode, hostSecret);
    if (!room) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể mở ván mới.' };
    }
    room.roundId = this.generateId(8);
    room.status = 'lobby';
    room.countdownRemaining = room.config.countdownSeconds;
    room.raceStartMs = null;
    room.raceEndMs = null;
    room.finishOrder = [];
    room.abortedReason = undefined;

    for (const p of room.players.values()) {
      p.acceptedTaps = 0;
      p.lastSeq = 0;
      p.recentTapTimestamps = [];
      p.botAccum = 0;
      p.finishedPlace = null;
      p.finishTimeMs = null;
    }

    return { ok: true, snapshot: this.getRoomSnapshot(roomCode, nowMs)! };
  }

  private computeProgress(room: InternalRoom, p: InternalPlayer): number {
    if (room.config.targetTaps <= 0) return 0;
    return Math.min(1, Math.max(0, p.acceptedTaps / room.config.targetTaps));
  }

  private getSortedPlayers(room: InternalRoom): InternalPlayer[] {
    return [...room.players.values()].sort((a, b) => {
      // Confirmed finishers always stay locked in their finishing places first
      if (a.finishedPlace !== null && b.finishedPlace !== null) {
        return a.finishedPlace - b.finishedPlace;
      }
      if (a.finishedPlace !== null) return -1;
      if (b.finishedPlace !== null) return 1;

      if (b.acceptedTaps !== a.acceptedTaps) {
        return b.acceptedTaps - a.acceptedTaps;
      }
      if (a.lastUpdatedAtMs !== b.lastUpdatedAtMs) {
        return a.lastUpdatedAtMs - b.lastUpdatedAtMs;
      }
      return a.joinOrder - b.joinOrder;
    });
  }

  private computePlayerRank(room: InternalRoom, playerId: string): number {
    const sorted = this.getSortedPlayers(room);
    const idx = sorted.findIndex((p) => p.id === playerId);
    return idx >= 0 ? idx + 1 : 0;
  }

  private toPublicPlayer(
    room: InternalRoom,
    p: InternalPlayer,
    rank: number,
  ): PublicPlayer {
    return {
      id: p.id,
      nickname: p.nickname,
      shortName: p.shortName,
      character: p.character,
      acceptedTaps: p.acceptedTaps,
      progress: this.computeProgress(room, p),
      laneOrder: p.laneOrder,
      connected: p.connected,
      isBot: p.isBot,
      finishedPlace: p.finishedPlace,
      finishTimeMs: p.finishTimeMs,
      rank,
    };
  }

  public getRoomSnapshot(
    roomCode: string,
    nowMs = Date.now(),
  ): RoomSnapshot | null {
    const room = this.getRoom(roomCode);
    if (!room) return null;

    const sorted = this.getSortedPlayers(room);
    const publicPlayers: PublicPlayer[] = sorted.map((p, idx) =>
      this.toPublicPlayer(room, p, p.finishedPlace ?? idx + 1),
    );

    const connectedCount = publicPlayers.filter((p) => p.connected).length;
    const elapsedMs =
      room.raceStartMs === null
        ? 0
        : Math.max(0, (room.raceEndMs ?? nowMs) - room.raceStartMs);

    const podium = publicPlayers
      .filter((p) => p.finishedPlace !== null)
      .sort((a, b) => (a.finishedPlace ?? 99) - (b.finishedPlace ?? 99))
      .slice(0, 3);

    return {
      roomCode: room.roomCode,
      roundId: room.roundId,
      status: room.status,
      isDemo: room.isDemo,
      config: room.config,
      maxPlayers: MAX_PLAYERS,
      playerCount: publicPlayers.length,
      connectedCount,
      countdownRemaining: room.countdownRemaining,
      elapsedMs,
      players: publicPlayers,
      top10: publicPlayers.slice(0, 10),
      podium,
      abortedReason: room.abortedReason,
    };
  }

  public getPhoneState(
    roomCode: string,
    playerId: string,
    nowMs = Date.now(),
  ): PhonePlayerState | null {
    const snapshot = this.getRoomSnapshot(roomCode, nowMs);
    if (!snapshot) return null;
    const player = snapshot.players.find((p) => p.id === playerId);
    if (!player) return null;

    return {
      roomCode: snapshot.roomCode,
      roundId: snapshot.roundId,
      status: snapshot.status,
      isDemo: snapshot.isDemo,
      countdownRemaining: snapshot.countdownRemaining,
      elapsedMs: snapshot.elapsedMs,
      config: snapshot.config,
      player,
      totalPlayers: snapshot.playerCount,
      podium: snapshot.podium,
    };
  }
}
