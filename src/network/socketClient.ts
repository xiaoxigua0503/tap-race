import { io, type Socket } from 'socket.io-client';
import { LatestStateGate, mergeRoomProgress, type RoomProgress, type StateStamp } from './protocol';
import type { RoomSnapshot } from '../shared/types';

export function createGameSocket(): Socket {
  // Establish polling first; probe and upgrade WebSocket. Do not disable working fallback.
  return io({ transports: ['polling', 'websocket'], upgrade: true, tryAllTransports: true, reconnection: true, reconnectionDelay: 400, reconnectionDelayMax: 2000 });
}
const received = new Map<string, { at: number; frameMs?: number }>();
const stampKey = (s: StateStamp) => `${s.streamId}:${s.snapshotSeq}`;
export function markReceived(s: StateStamp) {
  if (!s.streamId) return;
  received.set(stampKey(s), { at: performance.now() });
  if (received.size > 256) received.delete(received.keys().next().value!);
}
export function markRendered(s: StateStamp) {
  const item = received.get(stampKey(s));
  if (item && item.frameMs === undefined) item.frameMs = performance.now() - item.at;
}
export function frameDelay(s: StateStamp) { return received.get(stampKey(s))?.frameMs ?? null; }

/** One latest state is published per animation frame. Static player/character refs are retained. */
export function attachRoomFeed(socket: Socket, publish: (s: RoomSnapshot) => void) {
  const gate = new LatestStateGate(); let latest: RoomSnapshot | null = null; let raf = 0;
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf=0; if(latest)publish(latest); }); };
  const full = (s: RoomSnapshot) => { if (!gate.accept(s)) return; latest=s;markReceived(s);schedule(); };
  const progress = (s: RoomProgress) => {
    if (!latest) return;
    const next=mergeRoomProgress(latest,s);
    if (!next || !gate.accept(s)) return;
    latest=next;markReceived(s);schedule();
  };
  const reconnect = () => { gate.reset(); latest=null; cancelAnimationFrame(raf); raf=0; };
  socket.on('connect',reconnect);socket.on('room:snapshot',full);socket.on('room:progress',progress);
  socket.on('room:podium',full);socket.on('room:aborted',full);
  return {
    seed(s:RoomSnapshot) { if(latest?.roomCode !== s.roomCode)gate.reset();full(s); },
    dispose() { cancelAnimationFrame(raf);socket.off('connect',reconnect);socket.off('room:snapshot',full);socket.off('room:progress',progress);socket.off('room:podium',full);socket.off('room:aborted',full); },
  };
}
