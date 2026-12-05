/** Synthetic same-clock tap→receipt timings, ordered application delivery delays.
 * This is not kernel netem, physical phones, nor production-route measurement.
 * NODE_ENV=production prevents Vite/HMR overhead. LATENCY_SERVER_MODULE selects a saved baseline.
 */
import { io, type Socket } from 'socket.io-client';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { TapOutbox } from '../src/network/tapOutbox';
const modulePath=process.env.LATENCY_SERVER_MODULE;
const { createGameServer } = await import(modulePath ? pathToFileURL(modulePath).href : '../server');
const handle=await createGameServer();
await new Promise<void>(r=>handle.server.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${handle.server.address().port}`;
const old=!!modulePath;
const sockets:Socket[]=[];
const sleep=(n:number)=>new Promise(r=>setTimeout(r,n));
const connect=async()=>{const s=io(url,{transports:['polling','websocket'],forceNew:true,reconnection:false});sockets.push(s);await new Promise<void>((r,j)=>{s.once('connect',r);s.once('connect_error',j)});return s;};
const ack=<T=any>(s:Socket,name:string,payload:any)=>new Promise<T>((r,j)=>s.timeout(5000).emit(name,payload,(e:Error|null,result:T)=>e?j(e):r(result)));
const stats=(a:number[])=>{a=[...a].sort((a,b)=>a-b);return {n:a.length,p50:+(a[Math.floor(a.length*.5)]??0).toFixed(1),p95:+(a[Math.min(a.length-1,Math.floor(a.length*.95))]??0).toFixed(1),max:+(a.at(-1)??0).toFixed(1)};};
class OrderedLink {
 private due=0;private seed=123456;
 constructor(private delay:number,private jitter:number){}
 schedule(fn:()=>void){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;const noise=(this.seed/4294967296*2-1)*this.jitter;this.due=Math.max(this.due+.01,performance.now()+Math.max(0,this.delay+noise));setTimeout(fn,Math.max(0,this.due-performance.now()));}
}
const results:any[]=[];
try {
 for(const rtt of (process.env.LATENCY_RTTS || '0,100,300,600').split(',').map(Number)){
  const host=await connect(),phone=await connect(),projector=await connect();
  const room=await ack(host,'host:create',{protocolVersion:2,config:{targetTaps:600,countdownSeconds:1}});
  const joined=await ack(phone,'player:join',{protocolVersion:2,roomCode:room.roomCode,nickname:'Latency lab'});
  await ack(projector,'projector:watch',{roomCode:room.roomCode,protocolVersion:2});
  const go=new Promise<void>(r=>phone.once('room:go',r));await ack(host,'host:start',room);await go;
  const up=new OrderedLink(rtt/2,rtt*.08),down=new OrderedLink(rtt/2,rtt*.08),screenDown=new OrderedLink(rtt/2,rtt*.08);
  const inputs:number[]=[],phoneSamples:number[]=[],screenSamples:number[]=[],processing:number[]=[];
  let phoneSeen=0,screenSeen=0;
  const apply=(taps:number,target:'phone'|'screen')=>{let seen=target==='phone'?phoneSeen:screenSeen;const samples=target==='phone'?phoneSamples:screenSamples;while(seen<Math.min(taps,inputs.length)){samples.push(performance.now()-inputs[seen]);seen++;}if(target==='phone')phoneSeen=seen;else screenSeen=seen;};
  const gotPhone=(state:any)=>{if(state.roomCode===room.roomCode)down.schedule(()=>apply(state.player?.acceptedTaps??state.player?.[1]??state.players?.find((p:any)=>p.id===joined.playerId)?.acceptedTaps??0,'phone'));};
  const gotScreen=(state:any)=>{if(state.roomCode===room.roomCode)screenDown.schedule(()=>apply(state.players.find((p:any)=>p.id===joined.playerId||p[0]===joined.playerId)?.acceptedTaps??state.players.find((p:any)=>p[0]===joined.playerId)?.[1]??0,'screen'));};
  phone.on('phone:state',gotPhone);phone.on('phone:progress',gotPhone);phone.on('room:snapshot',gotPhone);
  projector.on('room:snapshot',gotScreen);projector.on('room:progress',gotScreen);
  const gotAck=(res:any)=>{if(res?.ok){apply(res.acceptedTaps,'phone');if(res.serverProcessingMs!==undefined)processing.push(res.serverProcessingMs);}};
  const wire:any={get connected(){return phone.connected},io:phone.io,get volatile(){return this},timeout(){return this},emit(name:string,payload:any,cb:any){up.schedule(()=>phone.volatile.timeout(2500).emit(name,payload,(e:Error|null,res:any)=>down.schedule(()=>cb(e,res))));}};
  const outbox=new TapOutbox(wire,()=>({roomCode:room.roomCode,roundId:joined.state.roundId,playerId:joined.playerId,playerToken:joined.playerToken,tapEpoch:joined.tapEpoch}),gotAck);
  let pending=0,seq=0;
  const flush=setInterval(()=>{
   if(!old){outbox.flush();return;}if(!pending)return;
   const taps=pending;pending=0;const payload={roomCode:room.roomCode,roundId:joined.state.roundId,playerId:joined.playerId,playerToken:joined.playerToken,seq:++seq,taps};
   up.schedule(()=>phone.emit('player:tapBatch',payload,(res:any)=>down.schedule(()=>gotAck(res))));
  },old?130:40);
  const tapping=setInterval(()=>{inputs.push(performance.now());if(old)pending++;else outbox.enqueue();},117);
  await sleep(Number(process.env.LATENCY_DURATION_MS)||4000);clearInterval(tapping);await sleep(rtt+400);clearInterval(flush);
  const late=phoneSamples.slice(Math.floor(phoneSamples.length/2)),early=phoneSamples.slice(0,Math.floor(phoneSamples.length/2));
  results.push({scenario:'ordered synthetic delivery',rttMs:rtt,jitterEachLegMs:rtt*.08,taps:inputs.length,phone:stats(phoneSamples),projector:stats(screenSamples),phoneFirstHalf:stats(early),phoneSecondHalf:stats(late),serverProcess:stats(processing)});
  await ack(host,'host:abort',room);host.disconnect();phone.disconnect();projector.disconnect();
 }
 if(process.env.LATENCY_SKIP_LOAD!=='1') {
 // Wire traffic to 100 real Socket.IO clients, without synthetic latency.
 const host=await connect(),projector=await connect();const room=await ack(host,'host:create',{protocolVersion:2,config:{targetTaps:600,countdownSeconds:1}});
 const players:any[]=[];for(let i=0;i<100;i++){const socket=await connect();const j=await ack(socket,'player:join',{roomCode:room.roomCode,nickname:`Load ${i}`,protocolVersion:2});players.push({socket,...j,seq:0});}
 await ack(projector,'projector:watch',{roomCode:room.roomCode,protocolVersion:2});
 const go=new Promise<void>(r=>projector.once('room:go',r));await ack(host,'host:start',room);await go;
 let bytes=0,messages=0,watchBytes=0,watchFrames=0;const eventBytes:Record<string,number>={};
 const count=(event:string,payload:any)=>{if(!['room:snapshot','room:progress','phone:state','phone:progress'].includes(event))return;const size=Buffer.byteLength(JSON.stringify(payload));bytes+=size;messages++;eventBytes[event]=(eventBytes[event]??0)+size;};
 for(const p of players)p.socket.onAny(count);host.onAny(count);projector.onAny((event,payload)=>{count(event,payload);if(event==='room:progress'||event==='room:snapshot'){watchBytes+=Buffer.byteLength(JSON.stringify(payload));watchFrames++;}});
 const loop=monitorEventLoopDelay({resolution:10});loop.enable();const started=performance.now();
 for(const [i,p] of players.entries())p.nextTapAt=performance.now()+(i*37)%250;
 const taps=setInterval(()=>{const now=performance.now();for(const p of players){if(now<p.nextTapAt)continue;p.nextTapAt=now+250;p.socket.emit('player:tapBatch',{roomCode:room.roomCode,roundId:p.state.roundId,playerId:p.playerId,playerToken:p.playerToken,tapEpoch:p.tapEpoch,seq:++p.seq,taps:1},()=>{});}},10);
 await sleep(6000);clearInterval(taps);const seconds=(performance.now()-started)/1000;loop.disable();
 results.push({scenario:'100 actual Socket.IO clients, localhost',seconds:+seconds.toFixed(2),jsonBytesPerSecond:Math.round(bytes/seconds),messagesPerSecond:+(messages/seconds).toFixed(1),projectorMeanFrameBytes:Math.round(watchBytes/watchFrames),projectorHz:+(watchFrames/seconds).toFixed(1),eventBytes,sharedProcessEventLoopP95Ms:+(loop.percentile(95)/1e6).toFixed(2)});
 await ack(host,'host:abort',room);
 }
 const output={version:old?'before':'after',scope:'localhost Node clients; FIFO application-delivery simulation, not real phones/kernel netem/production',results};
 const file=process.env.LATENCY_OUTPUT || `docs/latency/${old?'before':'after'}.json`;writeFileSync(file,JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify(output,null,2));
}finally{for(const socket of sockets)socket.disconnect();handle.io.close();await new Promise<void>(r=>handle.server.close(()=>r()));}
