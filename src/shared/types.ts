import type { StateStamp } from '../network/protocol';
import type { Appearance } from './appearance';
export type RoomStatus = 'lobby' | 'countdown' | 'racing' | 'podium' | 'aborted';

export type CottonSilhouette =
  | 'classic-cloud'
  | 'swirl-cone'
  | 'bear-tuft'
  | 'star-puff'
  | 'bunny-fluff'
  | 'crown-bun';

export type CottonPaletteId =
  | 'strawberry'
  | 'pandan'
  | 'mango'
  | 'taro'
  | 'ocean'
  | 'peach'
  | 'mint'
  | 'lotus';

export type CottonAccessory =
  | 'none'
  | 'non-la'
  | 'khan-ran'
  | 'sunglasses'
  | 'red-ribbon'
  | 'hoa-mai';

export type CottonSpriteId =
  | 'candy-01'
  | 'candy-02'
  | 'candy-03'
  | 'candy-04'
  | 'candy-05'
  | 'candy-06'
  | 'candy-07'
  | 'candy-08'
  | 'candy-09'
  | 'candy-10'
  | 'candy-11'
  | 'candy-12';

export type CottonExpression = 'happy' | 'cheerful' | 'determined' | 'wink';

export interface CottonCharacter {
  appearance?: Appearance;
  comboKey: string;
  spriteId: CottonSpriteId;
  spriteUrl: string;
  silhouette: CottonSilhouette;
  paletteId: CottonPaletteId;
  accessory: CottonAccessory;
  expression: CottonExpression;
  displayLabel: string;
}

export interface RaceConfig {
  /** Number of accepted taps needed to reach the finish line (default 180 -> ~45s at 4 taps/s) */
  targetTaps: number;
  /** Maximum valid taps accepted per second per player (rate limit) */
  maxTapsPerSecond: number;
  /** Maximum burst taps allowed in a single short window (e.g. 250ms) */
  maxBurstTaps: number;
  /** Countdown seconds before GO (default 3) */
  countdownSeconds: number;
  /** Background scenery cycle interval in ms (default 5000) */
  bgCycleMs: number;
}

export interface PublicPlayer {
  id: string;
  nickname: string;
  shortName: string;
  character: CottonCharacter;
  acceptedTaps: number;
  progress: number; // 0..1
  laneOrder: number; // deterministic staggered visual row index
  connected: boolean;
  isBot: boolean;
  finishedPlace: number | null; // 1, 2, 3...
  finishTimeMs: number | null;
  rank: number;
}

export interface RoomSnapshot extends StateStamp {
  roomCode: string;
  roundId: string;
  status: RoomStatus;
  isDemo: boolean;
  config: RaceConfig;
  maxPlayers: number;
  playerCount: number;
  connectedCount: number;
  countdownRemaining: number; // 3, 2, 1, 0
  elapsedMs: number;
  players: PublicPlayer[];
  top10: PublicPlayer[];
  podium: PublicPlayer[]; // Confirmed finishers ordered by finishedPlace (max 3)
  abortedReason?: string;
}

export interface PhonePlayerState extends StateStamp {
  roomCode: string;
  roundId: string;
  status: RoomStatus;
  isDemo: boolean;
  countdownRemaining: number;
  elapsedMs: number;
  config: RaceConfig;
  player: PublicPlayer;
  totalPlayers: number;
  podium: PublicPlayer[];
}

export interface TapBatchPayload {
  tapEpoch?: string;
  roomCode: string;
  playerId: string;
  playerToken: string;
  roundId: string;
  seq: number;
  taps: number;
}

export interface TapBatchAck extends StateStamp {
  roomCode?: string;
  serverReceivedAtMs?: number;
  serverProcessingMs?: number;
  ok: boolean;
  reason?: string;
  roundId: string;
  seq: number;
  acceptedTaps: number;
  acceptedDelta: number;
  droppedByRateLimit: number;
  progress: number;
  rank: number;
  finishedPlace: number | null;
  finishTimeMs: number | null;
  status: RoomStatus;
}
