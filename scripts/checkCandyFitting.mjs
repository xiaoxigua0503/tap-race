import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const profile=mkdtempSync(join(tmpdir(),'candy-fitting-'));
const chrome=spawn(process.env.CHROME_BIN || 'google-chrome',['--headless','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'});
let launchError;chrome.on('error',e=>launchError=e);
let ws;
try {
 let port;
 for(let i=0;i<100;i++){
  if(launchError)throw new Error('Install Chrome or set CHROME_BIN: '+launchError.message);
  try{port=Number(readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);break;}catch{}
  await new Promise(r=>setTimeout(r,100));
 }
 if(!port)throw new Error('Chrome did not start within 10s');
 const baseUrl=process.env.VISUAL_TEST_URL || 'http://localhost:3000';
const tabs=await (await fetch(`http://127.0.0.1:${port}/json`)).json();
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
await new Promise(r=>ws.addEventListener('open',r,{once:true}));
let id=0;const pending=new Map();
ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}});
const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
const evaluate=async(expression)=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
await call('Page.enable');await call('Runtime.enable');
await call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});


for (const shot of [
 {url:'?single=1',name:'cloud-standing-jumping-running.png',width:1440,height:800},
 {url:'?outfits=1',name:'six-bodies-fitted.png',width:1500,height:1260},
 {url:'',name:'all-accessories-72-combinations.png',width:2400,height:1660}
]) {
 await call('Emulation.setDeviceMetricsOverride',{width:shot.width,height:shot.height,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:baseUrl+'/scripts/visual-review.html'+shot.url});
 for(let i=0;i<80;i++){await new Promise(r=>setTimeout(r,100));if(await evaluate('!!window.reviewReady'))break;}
 assert.equal(await evaluate('!!window.reviewReady'),true);
 await new Promise(r=>setTimeout(r,150));
 const pic=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:shot.width,height:shot.height,scale:1}});
 writeFileSync(resolve('docs/previews',shot.name),Buffer.from(pic.data,'base64'));
 console.log('Captured',shot.name,await evaluate('window.reviewCells.length'));
}
const visualChecks=await evaluate(`(async()=>{
 const {composeAppearance}=await import('/src/game/appearanceSprites.ts');
 const bare=new Map();let visible=0,faceOverlaps=0,clipped=0;const differences=[];
 const eyes={cloud:[[162,137],[197,135],[184,153]],swirl:[[162,145],[195,143],[184,159]],star:[[155,139],[189,137],[177,155]],bear:[[163,139],[197,136],[185,153]],heart:[[157,139],[192,137],[180,154]],tuft:[[157,147],[188,145],[178,161]]};
 for(const cell of window.reviewCells){
  const a=cell.character.appearance;const baseKey=a.bodyId;
  if(!bare.has(baseKey))bare.set(baseKey,(await composeAppearance({...a,headId:'none',neckId:'none',heldId:'none'})).canvas);
  const original=bare.get(baseKey),result=cell.sprite.canvas;
  if(original.toDataURL()!==result.toDataURL())visible++;
  for(const [ex,ey] of eyes[a.bodyId]){const x=Math.round(128+(ex-128)*.88),y=Math.round(240+(ey-240)*.88);
   const p=original.getContext('2d').getImageData(x-2,y-2,5,5).data,q=result.getContext('2d').getImageData(x-2,y-2,5,5).data;
   const delta=Math.max(...p.map((n,i)=>Math.abs(n-q[i])));if(delta>4){faceOverlaps++;differences.push({body:a.bodyId,item:cell.spec.name,eye:[ex,ey],delta});}
  }
  const pixels=result.getContext('2d').getImageData(0,0,256,256).data;
  for(let k=0;k<256;k++)if(pixels[(k*256)*4+3]||pixels[(k*256+255)*4+3]||pixels[k*4+3]||pixels[(255*256+k)*4+3]){clipped++;break;}
 }
 const a=window.reviewCells[9].character.appearance;const first=await composeAppearance(a),second=await composeAppearance({...a});
 return {cells:window.reviewCells.length,changedOptions:visible,faceOverlaps,clipped,sameCachedCanvas:first.canvas===second.canvas,differences};
})()`);
console.log('Pixel checks',visualChecks);assert.equal(visualChecks.faceOverlaps,0);assert.equal(visualChecks.clipped,0);assert.equal(visualChecks.changedOptions,66);assert.equal(visualChecks.sameCachedCanvas,true);
ws.close();
} finally {
 ws?.close();chrome.kill();
 await new Promise(resolve=>{if(chrome.exitCode!==null)resolve();else {chrome.once('exit',resolve);setTimeout(resolve,1500);}});
 rmSync(profile,{recursive:true,force:true});
}

