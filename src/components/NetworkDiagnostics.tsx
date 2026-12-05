import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { observeNetwork } from '../network/diagnostics';

export function NetworkDiagnostics({socket,host}:{socket:Socket|null;host?:{roomCode:string;hostSecret:string}}) {
  const [open,setOpen]=useState(false);
  const openRef=useRef(open);openRef.current=open;
  const [network,setNetwork]=useState<ReturnType<ReturnType<typeof observeNetwork>['read']>|null>(null);
  const [server,setServer]=useState<Record<string,number>|null>(null);
  useEffect(()=>{
    if(!socket)return;const monitor=observeNetwork(socket);
    const refresh=()=>{if(openRef.current){monitor.probe();if(host && socket.connected)socket.timeout(2000).emit('net:hostMetrics',host,(error:Error|null,res:Record<string,number>)=>{if(!error&&res?.ok)setServer(res);});}setNetwork(monitor.read());};
    refresh();const timer=setInterval(refresh,2000);
    return ()=>{clearInterval(timer);monitor.dispose();};
  },[socket,host?.roomCode,host?.hostSecret]);
  const ms=(value:number|null|undefined)=>value==null?'—':`${Math.round(value)} ms`;
  return <details className="mx-4 my-3 rounded-xl border border-[#DFC79E] bg-[#FFF9EE] p-3 text-xs text-[#4F372A]" data-testid="network-diagnostics" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-bold">Chẩn đoán kết nối · Chỉ bàn MC/dev</summary>
    {network && <div className="mt-2 grid grid-cols-2 gap-1 font-mono">
      <span>RTT p50/p95: {ms(network.rttMs)} / {ms(network.p95Ms)}</span><span>Jitter: {ms(network.jitterMs)}</span>
      <span>Transport: {network.transport}</span><span>{network.upgrade}</span>
      <span>Reconnect attempts: {network.reconnects}</span><span>Chờ ACK: {network.pendingAcks}</span>
      <span>Không nhận state: {ms(network.snapshotGapMs)}</span><span>Nhận → frame: {ms(network.receiveToFrameMs)}</span>
      <span>State seq: {network.sequence ?? '—'}</span><span>Ping lỗi: {network.pingFailures}</span>
      <span className="col-span-2">Server timestamp: {network.serverTimestamp ?? '—'} (không dùng suy ra one-way delay)</span>
      {server && <><span>Loop p95/max: {ms(server.eventLoopP95Ms)} / {ms(server.eventLoopMaxMs)}</span><span>Build/publish: {server.buildMs?.toFixed(2)} / {server.publishMs?.toFixed(2)} ms</span><span>Full/progress: {server.fullFrames}/{server.progressFrames}</span><span>JSON room frames: {server.jsonBytes} B (chưa nhân số client)</span></>}
    </div>}
  </details>;
}
