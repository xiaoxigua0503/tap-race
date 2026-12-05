/** Read-only application round trips. Does not create rooms, join a player, or send taps. */
import { io } from 'socket.io-client';
const url=process.argv[2] || 'http://localhost:3000';
const percentile=(a:number[],p:number)=>[...a].sort((a,b)=>a-b)[Math.min(a.length-1,Math.floor(a.length*p))];
for(const mode of ['upgrade','polling'] as const){
 const socket=io(url,{transports:mode==='polling'?['polling']:['polling','websocket'],upgrade:mode!=='polling',tryAllTransports:true,reconnection:false,timeout:12000,forceNew:true});
 const upgrades:string[]=[];socket.io.on('open',()=>socket.io.engine.on('upgrade',t=>upgrades.push(t.name)));
 try{
  await new Promise<void>((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);});
  const samples:number[]=[];
  for(let i=0;i<8;i++){
   const start=performance.now();
   // Existing production versions support this read-only negative lookup as an app ack.
   await new Promise<void>((resolve,reject)=>socket.timeout(6000).emit('projector:watch',{roomCode:'__LATENCY_PROBE__'},(err:Error|null)=>err?reject(err):resolve()));
   samples.push(performance.now()-start);await new Promise(r=>setTimeout(r,150));
  }
  console.log(JSON.stringify({url,mode,transport:socket.io.engine.transport.name,upgrades,samplesMs:samples.map(n=>+n.toFixed(1)),p50Ms:+percentile(samples,.5).toFixed(1),p95Ms:+percentile(samples,.95).toFixed(1),jitterMs:+(samples.slice(1).reduce((n,v,i)=>n+Math.abs(v-samples[i]),0)/7).toFixed(1),scope:'this machine only; not the user phone or VPN A/B'}));
 }catch(error){console.log(JSON.stringify({url,mode,error:String(error)}));}finally{socket.disconnect();}
}
