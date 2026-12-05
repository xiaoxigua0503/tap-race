import test from 'node:test';
import assert from 'node:assert/strict';
import { io, type Socket } from 'socket.io-client';
import { createGameServer } from '../../server';
import { LatestStateGate, mergeRoomProgress, motionTuple } from './protocol';
import { TapOutbox, TAP_MAX_IN_FLIGHT } from './tapOutbox';
import { advanceVisualProgress } from '../game/progressInterpolation';
import { RaceEngine } from '../game/raceEngine';

test('state gate rejects stale snapshots, stale acks and foreign streams until handshake reset',()=>{
 const gate=new LatestStateGate();assert.ok(gate.accept({streamId:'room-a',snapshotSeq:10}));
 assert.equal(gate.accept({streamId:'room-a',snapshotSeq:9}),false);assert.equal(gate.accept({streamId:'room-a',snapshotSeq:10}),false);
 assert.equal(gate.accept({}),false);assert.equal(gate.accept({streamId:'room-b',snapshotSeq:1000}),false);
 assert.ok(gate.accept({streamId:'room-a',snapshotSeq:11}));gate.reset();assert.ok(gate.accept({streamId:'room-b',snapshotSeq:1}));
});
test('compact latest state preserves roster identity and rejects unmatched rosters/rounds',()=>{
 const engine=new RaceEngine();const {roomCode}=engine.createRoom();engine.joinPlayer({roomCode,nickname:'A'});engine.joinPlayer({roomCode,nickname:'B'});
 const base=engine.getRoomSnapshot(roomCode)!;const progress={roomCode,roundId:base.roundId,status:base.status,elapsedMs:200,countdownRemaining:0,players:base.players.map(motionTuple)};
 progress.players[0][1]=4;const merged=mergeRoomProgress(base,progress)!;
 assert.equal(merged.players[0].acceptedTaps,4);assert.equal(merged.players[0].character,base.players[0].character);assert.equal(merged.players[1],base.players[1]);
 assert.equal(mergeRoomProgress(base,{...progress,roundId:'old-round'}),null);
 assert.equal(mergeRoomProgress(base,{...progress,players:progress.players.slice(1)}),null);
});
test('outbox has no offline replay, bounded pending ACKs, epoch isolation and monotonic sequence',()=>{
 let now=0;const sent:any[]=[];const socket:any={connected:true,io:{engine:{transport:{name:'websocket',writable:true}}},get volatile(){return this},timeout(){return this},emit(_name:string,payload:any,cb:any){sent.push({payload,cb});}};
 let applied=0;const session={roomCode:'ROOM',roundId:'round',playerId:'player',playerToken:'secret',tapEpoch:'connection-a'};
 const outbox=new TapOutbox(socket,()=>session,()=>applied++,()=>now);
 socket.connected=false;outbox.enqueue();outbox.flush();assert.equal(sent.length,0);socket.connected=true;
 socket.io.engine.transport.writable=false;outbox.enqueue();now=200;outbox.flush();assert.equal(outbox.queued,0);
 socket.io.engine.transport.writable=true;
 for(let i=0;i<20;i++){outbox.enqueue();outbox.flush();}
 assert.equal(sent.length,TAP_MAX_IN_FLIGHT);assert.equal(outbox.inFlight,TAP_MAX_IN_FLIGHT);
 outbox.reset(50);session.tapEpoch='connection-b';sent[0].cb(null,{ok:true,roundId:'round'});assert.equal(applied,0);
 outbox.enqueue();outbox.flush();assert.equal(sent.at(-1).payload.seq,51);assert.equal(sent.at(-1).payload.tapEpoch,'connection-b');
 outbox.enqueue();outbox.discardQueued();outbox.flush();assert.equal(sent.length,TAP_MAX_IN_FLIGHT+1);
});
test('busy polling retains a bounded fresh local batch without Socket.IO buffering',()=>{
 let now=0;const sent:any[]=[];const socket:any={connected:true,io:{engine:{transport:{name:'polling',writable:false}}},get volatile(){return this},timeout(){return this},emit(_e:any,p:any){sent.push(p)}};
 const box=new TapOutbox(socket,()=>({roomCode:'R',roundId:'r',playerId:'p',playerToken:'t',tapEpoch:'e'}),()=>{},()=>now);
 box.enqueue();now=400;box.flush();assert.equal(box.queued,1);socket.io.engine.transport.writable=true;box.flush();assert.equal(sent[0].taps,1);
 socket.io.engine.transport.writable=false;box.enqueue();now=1300;box.flush();assert.equal(box.queued,0);
});
test('visual interpolation reaches the latest target within 120ms even at low FPS',()=>{
 let current=0;for(const age of [0,40,80,120])current=advanceVisualProgress(current,.5,.04,age);
 assert.equal(current,.5);assert.equal(advanceVisualProgress(.2,.8,.016,121),.8);
});
test('real Socket.IO: upgrade, leases, reload sequence, rate limits, locks and host authorization',{timeout:12000},async()=>{
 const handle=await createGameServer({serveAssets:false});const sockets:Socket[]=[];
 await new Promise<void>(r=>handle.server.listen(0,'127.0.0.1',r));const address=handle.server.address() as {port:number};
 const connect=async()=>{const s=io(`http://127.0.0.1:${address.port}`,{transports:['polling','websocket'],reconnection:false,forceNew:true});sockets.push(s);await new Promise<void>(r=>s.once('connect',r));return s;};
 const ack=(s:Socket,name:string,payload:any)=>new Promise<any>((r,j)=>s.timeout(2500).emit(name,payload,(err:Error|null,res:any)=>err?j(err):r(res)));
 try{
  const host=await connect(),phone=await connect(),watcher=await connect();
  const room=await ack(host,'host:create',{protocolVersion:2,config:{targetTaps:600,countdownSeconds:1}});
  let joined=await ack(phone,'player:join',{protocolVersion:2,roomCode:room.roomCode,nickname:'Network test'});
  await ack(watcher,'projector:watch',{protocolVersion:2,roomCode:room.roomCode});
  const pong=await new Promise<any>((r,j)=>phone.timeout(2500).emit('net:ping',(e:Error|null,v:any)=>e?j(e):r(v)));assert.equal(pong.ok,true);
  assert.equal((await ack(phone,'net:hostMetrics',{roomCode:room.roomCode,hostSecret:'wrong'})).ok,false);
  const go=new Promise<void>(r=>phone.once('room:go',r));await ack(host,'host:start',room);await go;
  const payload={roomCode:room.roomCode,roundId:joined.state.roundId,playerId:joined.playerId,playerToken:joined.playerToken,tapEpoch:joined.tapEpoch,seq:1,taps:3};
  const accepted=await ack(phone,'player:tapBatch',payload);assert.equal(accepted.acceptedTaps,3);
  const duplicate=await ack(phone,'player:tapBatch',payload);assert.equal(duplicate.acceptedTaps,3);assert.equal(duplicate.acceptedDelta,0);
  const wrongReset=await ack(host,'host:reset',{roomCode:room.roomCode,hostSecret:'wrong'});assert.equal(wrongReset.ok,false);
  const progress=new Promise<any>(r=>watcher.once('room:progress',r));await ack(phone,'player:tapBatch',{...payload,seq:2,taps:1});const update=await progress;
  assert.ok(update.snapshotSeq>accepted.snapshotSeq);assert.ok(update.serverTimeMs);assert.equal(update.players[0][1],4);
  phone.disconnect();await new Promise<void>(r=>{phone.once('connect',r);phone.connect();});
  joined=await ack(phone,'player:join',{roomCode:room.roomCode,playerId:payload.playerId,playerToken:payload.playerToken,nickname:'Ignored',protocolVersion:2});
  assert.equal(joined.nextTapSeq,3);assert.notEqual(joined.tapEpoch,payload.tapEpoch);
  const oldEpoch=await ack(phone,'player:tapBatch',{...payload,seq:3,taps:6});assert.equal(oldEpoch.ok,false);assert.equal(oldEpoch.reason,'expired_connection');
  const fresh=await ack(phone,'player:tapBatch',{...payload,tapEpoch:joined.tapEpoch,seq:joined.nextTapSeq,taps:1});assert.equal(fresh.acceptedTaps,5);
  assert.equal((await ack(phone,'player:appearance',{...payload,appearance:{kind:'preset',presetId:'candy-01'}})).ok,false);
  assert.equal(handle.engine.getPhoneState(room.roomCode,payload.playerId)!.player.acceptedTaps,5);
  assert.ok((await ack(host,'net:hostMetrics',room)).progressFrames>0);
  await ack(host,'host:abort',room);
 }finally{for(const s of sockets)s.disconnect();handle.io.close();await new Promise<void>(r=>handle.server.close(()=>r()));}
});

test('rapid lobby disconnects publish the final connection state without a race timer',{timeout:4000},async()=>{
 const handle=await createGameServer({serveAssets:false});const sockets:Socket[]=[];
 await new Promise<void>(r=>handle.server.listen(0,'127.0.0.1',r));const {port}=handle.server.address() as {port:number};
 const connect=async()=>{const s=io(`http://127.0.0.1:${port}`,{transports:['websocket'],forceNew:true,reconnection:false});sockets.push(s);await new Promise<void>(r=>s.once('connect',r));return s;};
 const ack=(s:Socket,event:string,payload:any)=>new Promise<any>((r,j)=>s.timeout(1500).emit(event,payload,(e:any,v:any)=>e?j(e):r(v)));
 try{
  const host=await connect(),a=await connect(),b=await connect();const room=await ack(host,'host:create',{protocolVersion:2});
  await ack(a,'player:join',{roomCode:room.roomCode,nickname:'A',protocolVersion:2});await ack(b,'player:join',{roomCode:room.roomCode,nickname:'B',protocolVersion:2});
  const final=new Promise<any>(r=>host.on('room:snapshot',s=>{if(s.players.length===2&&s.players.every((p:any)=>!p.connected))r(s);}));
  a.disconnect();b.disconnect();const state=await final;assert.equal(state.status,'lobby');assert.ok(state.snapshotSeq>0);
 }finally{for(const s of sockets)s.disconnect();handle.io.close();await new Promise<void>(r=>handle.server.close(()=>r()));}
});
