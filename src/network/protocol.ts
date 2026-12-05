import type { PhonePlayerState, PublicPlayer, RoomSnapshot } from '../shared/types';

export interface StateStamp { streamId?: string; snapshotSeq?: number; serverTimeMs?: number }
export type MotionTuple = [id: string, taps: number, rank: number, place: number | null, finishMs: number | null, connected: boolean];
export interface RoomProgress extends StateStamp {
  roomCode: string; roundId: string; status: RoomSnapshot['status']; elapsedMs: number;
  countdownRemaining: number; players: MotionTuple[];
}
export interface PhoneProgress extends StateStamp {
  roomCode: string; roundId: string; status: RoomSnapshot['status']; elapsedMs: number;
  countdownRemaining: number; player: MotionTuple;
}
export function motionTuple(p: PublicPlayer): MotionTuple {
  return [p.id, p.acceptedTaps, p.rank, p.finishedPlace, p.finishTimeMs, p.connected];
}
export function mergePlayer(p: PublicPlayer, m: MotionTuple, target: number): PublicPlayer {
  if (p.acceptedTaps === m[1] && p.rank === m[2] && p.finishedPlace === m[3] && p.finishTimeMs === m[4] && p.connected === m[5]) return p;
  return { ...p, acceptedTaps: m[1], progress: Math.min(1, m[1] / target), rank: m[2], finishedPlace: m[3], finishTimeMs: m[4], connected: m[5] };
}
export function mergeRoomProgress(base: RoomSnapshot, update: RoomProgress): RoomSnapshot | null {
  if (base.roomCode !== update.roomCode || base.roundId !== update.roundId || base.players.length !== update.players.length) return null;
  const byId = new Map(update.players.map(p => [p[0], p]));
  if (base.players.some(p => !byId.has(p.id))) return null;
  const players = base.players.map(p => mergePlayer(p, byId.get(p.id)!, base.config.targetTaps));
  const sorted = [...players].sort((a,b) => a.rank-b.rank);
  return { ...base, ...update, players, top10: sorted.slice(0,10), podium: sorted.filter(p=>p.finishedPlace !== null).slice(0,3) };
}
export function mergePhoneProgress(base: PhonePlayerState, update: PhoneProgress): PhonePlayerState | null {
  if (base.roomCode !== update.roomCode || base.roundId !== update.roundId || base.player.id !== update.player[0]) return null;
  return { ...base, ...update, player: mergePlayer(base.player, update.player, base.config.targetTaps) };
}
/** A stream is pinned until a successful new session/room handshake explicitly resets it. */
export class LatestStateGate {
  private stream = ''; private seq = -1;
  reset() { this.stream = ''; this.seq = -1; }
  accept(state: StateStamp): boolean {
    if (!state.streamId || !Number.isSafeInteger(state.snapshotSeq)) return !this.stream;
    if (this.stream && this.stream !== state.streamId) return false;
    if (state.snapshotSeq! <= this.seq) return false;
    this.stream = state.streamId; this.seq = state.snapshotSeq!; return true;
  }
}
