import type { Socket } from 'socket.io-client';
import type { TapBatchAck } from '../shared/types';
export interface TapSession { roomCode: string; playerId: string; playerToken: string; roundId: string; tapEpoch: string }
export const TAP_BATCH_MS = 40;
export const TAP_MAX_AGE_MS = 160;
export const TAP_MAX_IN_FLIGHT = 12;
/** No retries, no offline queue, no client score. Every delta remains server-validated. */
export class TapOutbox {
  private taps: number[] = []; private seq=0; private generation=0;
  private pending = new Set<number>();
  constructor(private socket: Socket, private session: () => TapSession | null, private ack: (ack: TapBatchAck) => void, private now=()=>performance.now()) {}
  get inFlight() { return this.pending.size; }
  get queued() { return this.taps.length; }
  enqueue() { if(this.socket.connected && this.session())this.taps.push(this.now()); }
  discardQueued() { this.taps=[]; }
  reset(lastSeq=0) { this.generation++;this.seq=lastSeq;this.taps=[];this.pending.clear(); }
  flush() {
    const session=this.session(), now=this.now();
    if(!session || !this.socket.connected){this.taps=[];return;}
    const transport=this.socket.io.engine?.transport;
    // An outstanding polling POST legitimately stays busy for a round trip.
    // Keep only a bounded local batch, never hand an offline packet to Socket.IO.
    const maxAge=transport?.name==='polling'?800:TAP_MAX_AGE_MS;
    this.taps=this.taps.filter(t=>now-t<=maxAge);
    if(!this.taps.length || !transport?.writable || this.pending.size>=TAP_MAX_IN_FLIGHT)return;
    const taps=this.taps.length;this.taps=[];
    const seq=++this.seq, generation=this.generation;
    this.pending.add(seq);
    this.socket.volatile.timeout(2500).emit('player:tapBatch',{...session,seq,taps},(error:Error|null,ack:TapBatchAck)=>{
      if(generation!==this.generation)return;
      this.pending.delete(seq);
      if(!error && ack?.ok && ack.roundId===session.roundId)this.ack(ack);
    });
  }
}
