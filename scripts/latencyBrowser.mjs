// Actual Chrome phone + projector, with an ordered TCP/WebSocket delay proxy.
// Requires npm run build; no physical phone or production mutation.
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {io} from 'socket.io-client';
import {createGameServer} from '../server.ts';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const backend=await createGameServer();await new Promise(r=>backend.server.listen(0,'127.0.0.1',r));
const backendPort=backend.server.address().port;
let rtt=0,jitter=0,online=true;const links=new Set(),timers=new Set();
function delayedWrite(source,dest){let due=0;source.on('data',chunk=>{due=Math.max(due,performance.now()+rtt/2+(Math.random()*2-1)*jitter);const timer=setTimeout(()=>{timers.delete(timer);if(online&&!dest.destroyed)dest.write(chunk);},Math.max(0,due-performance.now()));timers.add(timer);});}
const proxy=http.createServer((req,res)=>{if(!online){res.writeHead(503).end();return;}const upstream=http.request({host:'127.0.0.1',port:backendPort,path:req.url,method:req.method,headers:req.headers},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res);});upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});req.pipe(upstream);});
proxy.on('upgrade',(req,client,head)=>{
 if(!online){client.destroy();return;}
 const upstream=http.request({host:'127.0.0.1',port:backendPort,path:req.url,method:req.method,headers:req.headers});
 upstream.on('upgrade',(res,server,serverHead)=>{
  client.write(`HTTP/1.1 ${res.statusCode} ${res.statusMessage}\r\n${res.rawHeaders.reduce((s,v,i)=>s+v+(i%2?'\r\n':': '),'')}\r\n`);
  if(head.length)server.write(head);if(serverHead.length)client.write(serverHead);
  links.add(client);links.add(server);delayedWrite(client,server);delayedWrite(server,client);
  client.on('close',()=>{links.delete(client);server.destroy();});server.on('close',()=>{links.delete(server);client.destroy();});
  client.on('error',()=>client.destroy());server.on('error',()=>server.destroy());
 });upstream.on('error',()=>client.destroy());upstream.end();
});
await new Promise(r=>proxy.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${proxy.address().port}`;
const profile=mkdtempSync(join(tmpdir(),'race-network-'));const chrome=spawn('google-chrome',['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-renderer-backgrounding','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'});
const clients=[],errors=[];let host;
async function page(width,height){
 let port;for(let i=0;i<100;i++){try{port=Number(readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);break;}catch{}await sleep(100);}
 const target=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>ws.addEventListener('open',r,{once:true}));clients.push(ws);
 let id=0;const pending=new Map();ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
 const evalJS=async expression=>{const out=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(out.exceptionDetails)throw Error(JSON.stringify(out.exceptionDetails));return out.result.value;};
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
 return {call,evalJS,navigate:async path=>{await call('Page.bringToFront');await call('Page.navigate',{url:base+path});},wait:async expression=>{for(let i=0;i<200;i++){if(await evalJS(expression))return;await sleep(50);}throw Error('Timed out: '+expression+' '+await evalJS('document.body.innerText'));},click:async selector=>evalJS(`document.querySelector(${JSON.stringify(selector)}).click()`),tap:async()=>{const rect=await evalJS(`(()=>{const r=document.querySelector('[data-testid="tap-button"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);await call('Input.dispatchMouseEvent',{type:'mousePressed',...rect,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...rect,button:'left',clickCount:1});}};
}
const ack=(s,event,payload)=>new Promise((r,j)=>s.timeout(5000).emit(event,payload,(e,v)=>e?j(e):r(v)));
try{
 host=io(`http://127.0.0.1:${backendPort}`,{transports:['websocket']});await new Promise(r=>host.once('connect',r));
 const phone=await page(390,844),projector=await page(1440,900);const results=[];
 for(const latency of (process.env.BROWSER_ONLY_100 ? [] : [100,300,600])){
  rtt=0;jitter=0;
  const room=await ack(host,'host:create',{protocolVersion:2,config:{targetTaps:100,countdownSeconds:1}});
  await phone.navigate(`/join?room=${room.roomCode}`);await phone.wait(`!!document.querySelector('#nickname-input') && !document.querySelector('button[type="submit"]').disabled`);
  await phone.evalJS(`sessionStorage.removeItem('htxv_player_session')`);
  await phone.evalJS(`document.querySelector('#nickname-input').focus()`);await phone.call('Input.insertText',{text:'Browser '+latency});await phone.click('button[type="submit"]');
  await phone.wait(`!!document.querySelector('[data-testid="style-ready"]')`);await phone.click('[data-testid="style-ready"]');await phone.wait(`!!document.querySelector('[data-testid="phone-controller"]')`);
  await projector.navigate(`/projector?room=${room.roomCode}`);await projector.wait(`!!document.querySelector('[data-testid="race-canvas"]')`);await sleep(700);
  assert.ok(links.size>=4,'Both browser clients must upgrade to WebSocket');rtt=latency;jitter=latency*.08;
  await ack(host,'host:start',room);await phone.wait(`document.querySelector('[data-testid="tap-button"]')?.disabled === false`);
  const samples=[];
  // Serialized taps deliberately measure full DOM reconciliation, not throughput.
  for(let i=1;i<=8;i++){const started=performance.now();await phone.tap();await phone.wait(`document.querySelector('[data-testid="phone-progress"]')?.textContent.trim()==='${i}%'`);samples.push(Math.round(performance.now()-started));}
  const player=backend.engine.getRoomSnapshot(room.roomCode).players[0];assert.equal(player.acceptedTaps,8);
  assert.equal(await projector.evalJS(`!!document.querySelector('[data-testid="network-diagnostics"]')`),false);
  // Cancel queued wire writes and close both sides: taps while disconnected cannot replay.
  online=false;for(const timer of timers)clearTimeout(timer);timers.clear();for(const socket of links)socket.destroy();
  await phone.wait(`!!document.querySelector('[data-testid="phone-disconnected-banner"]')`);
  for(let i=0;i<5;i++)await phone.tap();await sleep(200);assert.equal(backend.engine.getRoomSnapshot(room.roomCode).players[0].acceptedTaps,8);
  online=true;await phone.wait(`document.querySelector('[data-testid="tap-button"]')?.disabled === false`);await sleep(latency+200);
  assert.equal(backend.engine.getRoomSnapshot(room.roomCode).players[0].acceptedTaps,8);
  await phone.tap();await phone.wait(`document.querySelector('[data-testid="phone-progress"]')?.textContent.trim()==='9%'`);
  assert.equal(backend.engine.getRoomSnapshot(room.roomCode).players[0].acceptedTaps,9);
  await projector.wait(`!!document.querySelector('[data-testid="race-canvas"]')`);
  await projector.wait(`document.body.innerText.includes('9%')`);
  for(let wait=0;wait<100&&links.size<4;wait++)await sleep(50);
  assert.ok(links.size>=4,'Both clients reconnect and upgrade');
  const sorted=[...samples].sort((a,b)=>a-b);results.push({rttMs:latency,jitterEachLegMs:jitter,tapToPhoneDomMs:samples,p50:sorted[4],p95:sorted[7],noOfflineReplay:true,freshTapAfterReconnect:9,upgradedBrowserLinks:links.size/2});
  if(latency===300){for(const [name,p] of [['phone',phone],['projector',projector]]){const shot=await p.call('Page.captureScreenshot',{format:'png'});writeFileSync(`docs/latency/${name}-network-check.png`,Buffer.from(shot.data,'base64'));}}
  await ack(host,'host:abort',room);
  if(latency===600){
   await ack(host,'host:reset',room);
   await phone.wait(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Leave'))`);
   await phone.evalJS(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Leave')).click()`);
   const other=await ack(host,'host:create',{protocolVersion:2});
   await phone.wait(`!!document.querySelector('#room-code-input')`);
   await phone.evalJS(`(()=>{const el=document.querySelector('#room-code-input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(other.roomCode)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
   await phone.click('button[type="submit"]');await phone.wait(`!!document.querySelector('[data-testid="style-ready"]')`);
   await phone.click('[data-testid="style-ready"]');await phone.wait(`!!document.querySelector('[data-testid="phone-controller"]') && document.body.innerText.includes('${other.roomCode}')`);
  }
  await phone.evalJS('sessionStorage.clear()');
 }
 const consolePage=await page(1440,900);
 await consolePage.navigate('/host');await consolePage.wait(`!!document.querySelector('[data-testid="network-diagnostics"]')`);
 await consolePage.click('[data-testid="network-diagnostics"] summary');
 await consolePage.wait(`document.querySelector('[data-testid="network-diagnostics"]').innerText.includes('websocket')`);
 await consolePage.wait(`document.querySelector('[data-testid="network-diagnostics"]').innerText.includes('Loop p95/max')`);
 await projector.navigate('/?demo=100');await projector.wait(`!!document.querySelector('[data-testid="projector-lobby"]') && document.querySelector('[data-testid="projector-player-count"]').textContent.includes('100')`);
 await sleep(1000);
 const hundredShot=await projector.call('Page.captureScreenshot',{format:'png'});writeFileSync('docs/latency/projector-100.png',Buffer.from(hundredShot.data,'base64'));

 assert.deepEqual(errors,[]);writeFileSync(process.env.BROWSER_ONLY_100 ? '/tmp/latency-browser-100.json' : 'docs/latency/browser.json',JSON.stringify({scope:'Two actual headless Chrome clients, phone viewport and projector; ordered WebSocket TCP chunk delay with jitter, HTTP/static requests unthrottled. Local only; no physical phone.',results,crossRoomRejoin:true,hostDiagnostics:true,hundredPlayerLobby:true,runtimeErrors:errors},null,2));console.log(JSON.stringify(results,null,2));
}finally{host?.disconnect();for(const ws of clients)ws.close();chrome.kill();online=false;for(const t of timers)clearTimeout(t);for(const s of links)s.destroy();proxy.closeAllConnections();await new Promise(r=>proxy.close(r));backend.io.close();await new Promise(r=>backend.server.close(r));await sleep(200);rmSync(profile,{recursive:true,force:true});}
