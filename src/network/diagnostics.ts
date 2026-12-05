import type { Socket } from 'socket.io-client';
import { frameDelay } from './socketClient';
import type { StateStamp } from './protocol';
export function observeNetwork(socket:Socket) {
  const samples:number[]=[];let reconnects=0,upgrade='waiting',lastSnapshotAt=0,last:StateStamp={},pingFailures=0;
  let boundEngine:typeof socket.io.engine | undefined;
  const upgraded=()=>{upgrade='websocket upgraded';};
  const upgradeFailed=()=>{upgrade='upgrade failed; polling retained';};
  const open=()=>{
    boundEngine?.off('upgrade',upgraded);boundEngine?.off('upgradeError',upgradeFailed);
    boundEngine=socket.io.engine;
    upgrade=boundEngine.transport.name==='websocket'?'websocket established':'probing websocket';
    boundEngine.on('upgrade',upgraded);boundEngine.on('upgradeError',upgradeFailed);
  };
  const reconnect=()=>{reconnects++;};
  const receive=(event:string,payload:StateStamp)=>{
    if(!['room:snapshot','room:progress','phone:state','phone:progress'].includes(event))return;
    lastSnapshotAt=performance.now();last=payload;
  };
  socket.io.on('open',open);socket.io.on('reconnect_attempt',reconnect);socket.onAny(receive);
  if(socket.io.engine)open();
  return {
    probe(){
      if(!socket.connected)return;
      const at=performance.now();socket.volatile.timeout(2500).emit('net:ping',(err:Error|null,res:{ok:boolean})=>{
        if(err||!res?.ok){pingFailures++;return;}
        samples.push(performance.now()-at);if(samples.length>60)samples.shift();
      });
    },
    read(){const sorted=[...samples].sort((a,b)=>a-b);return {
      transport:socket.connected?(socket.io.engine?.transport?.name ?? 'connecting'):'disconnected',upgrade,reconnects,
      pendingAcks:Object.keys((socket as unknown as {acks:Record<string,unknown>}).acks ?? {}).length,
      rttMs:sorted.length?sorted[Math.floor(sorted.length*.5)]:null,
      p95Ms:sorted.length?sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))]:null,
      jitterMs:samples.length>1?samples.slice(1).reduce((n,v,i)=>n+Math.abs(v-samples[i]),0)/(samples.length-1):null,
      snapshotGapMs:lastSnapshotAt?performance.now()-lastSnapshotAt:null,sequence:last.snapshotSeq,
      serverTimestamp:last.serverTimeMs,receiveToFrameMs:frameDelay(last),pingFailures,
    };},
    dispose(){boundEngine?.off('upgrade',upgraded);boundEngine?.off('upgradeError',upgradeFailed);socket.io.off('open',open);socket.io.off('reconnect_attempt',reconnect);socket.offAny(receive);},
  };
}
