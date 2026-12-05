/** Illustrated accessory layers. All shading is local to folds or contact areas;
 * no whole-object drop shadows, image warping, filters, or external services.
 */
import type { Attachment, CandyRig } from './appearanceRig';
import type { ItemId } from '../shared/appearance';
type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
function path(ctx: Ctx, d: string, fill: string | CanvasGradient) { ctx.fillStyle = fill; ctx.fill(new Path2D(d)); }
function gradient(ctx: Ctx, colors: string[], x1=-50,y1=-50,x2=55,y2=30) {
  const g=ctx.createLinearGradient(x1,y1,x2,y2); colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c)); return g;
}
export function atAttachment(ctx: Ctx, a: Attachment, draw: () => void) {
  ctx.save(); ctx.translate(a.x,a.y); ctx.rotate(a.angle*Math.PI/180); ctx.scale(a.scale,a.scale); draw(); ctx.restore();
}
function ellipse(ctx: Ctx,x:number,y:number,rx:number,ry:number,fill:string|CanvasGradient) {
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,TAU);ctx.fillStyle=fill;ctx.fill();
}

export function drawHeadBack(ctx: Ctx, id: string, rig: CandyRig) {
  atAttachment(ctx,rig.head,()=>{
    if(id==='non-la') {
      ellipse(ctx,0,2,73,19,gradient(ctx,['#b68642','#e7bf75','#b18241','#805b37']));
      // Rear chin ties disappear behind the cotton, rather than crossing the face.
      path(ctx,'M-52 5 Q-51 39 -37 54 L-31 48 Q-44 30 -43 5Z',gradient(ctx,['#d44840','#a32c39','#e96a54']));
      path(ctx,'M49 4 Q55 30 42 43 L38 38 Q47 24 42 4Z','#a23538');
    } else if(id==='turban') {
      ellipse(ctx,0,-4,62,22,gradient(ctx,['#e35456','#b52942','#8d233b','#d3474c']));
      ellipse(ctx,0,-1,48,14,'#7c3341');
    }
  });
}
export function drawHeadFront(ctx: Ctx,id:string,rig:CandyRig) {
  ctx.save(); ctx.filter='blur(0.18px)';
  atAttachment(ctx,rig.head,()=>{
    if(id==='non-la') {
      const cone='M-74 0 Q-37 -36 -5 -65 Q0 -69 5 -64 Q38 -35 74 0 Q35 26 -13 19 Q-53 15 -74 0Z';
      path(ctx,cone,gradient(ctx,['#fff0bd','#f5d998','#e3b96c','#c28b45','#a8763e'],-38,-60,58,23));
      ctx.save();ctx.clip(new Path2D(cone));
      // Radial bamboo ribs, woven latitude bands, and fine fiber highlights.
      for(let i=0;i<=18;i++) {
        const x=-76+i*8.4;ctx.beginPath();ctx.moveTo(0,-66);ctx.quadraticCurveTo(x*.45,-24,x,14-Math.abs(x)*.13);
        ctx.strokeStyle=i%3===0?'#9b6c3b55':'#fff4d585';ctx.lineWidth=i%3===0?1.05:.65;ctx.stroke();
      }
      for(let i=0;i<10;i++) {
        const t=(i+1)/11,w=t*79,y=-66+t*70;
        ctx.beginPath();ctx.moveTo(-w,y);ctx.quadraticCurveTo(0,y+t*22,w,y);ctx.strokeStyle='#a97a4248';ctx.lineWidth=.8;ctx.stroke();
        ctx.beginPath();ctx.moveTo(-w,y-1);ctx.quadraticCurveTo(0,y-1+t*22,w,y-1);ctx.strokeStyle='#fff1c65c';ctx.lineWidth=.55;ctx.stroke();
      }
      for(let i=0;i<120;i++) {const x=((i*37)%149)-74,y=((i*23)%87)-66;ctx.fillStyle=i%2?'#fff8da24':'#9c713020';ctx.fillRect(x,y,.65,2);}
      ctx.restore();
      ctx.beginPath();ctx.moveTo(-74,0);ctx.bezierCurveTo(-30,28,39,25,74,0);ctx.strokeStyle='#f9dda0';ctx.lineWidth=3;ctx.stroke();
      ctx.beginPath();ctx.moveTo(-70,3);ctx.bezierCurveTo(-28,25,34,26,70,3);ctx.strokeStyle='#b28549';ctx.lineWidth=.8;ctx.stroke();
    } else if(id==='turban') {
      const band='M-61 -8 Q-21 5 14 0 Q45 -4 61 -13 L58 12 Q22 35 -21 24 Q-50 19 -60 7Z';
      path(ctx,band,gradient(ctx,['#f47e79','#d94850','#b42a43','#922a42','#d45256'],-45,-8,44,30));
      ctx.save();ctx.clip(new Path2D(band));
      for(let i=0;i<5;i++){ctx.beginPath();ctx.moveTo(-66,-5+i*6);ctx.bezierCurveTo(-22,20+i*2,25,16+i*2,65,-12+i*6);ctx.strokeStyle=i%2?'#f7867d9c':'#8b294856';ctx.lineWidth=1.5;ctx.stroke();}
      for(let i=0;i<75;i++){ctx.strokeStyle='#ffd0b519';ctx.beginPath();ctx.moveTo(-60+i*1.7,-10);ctx.lineTo(-50+i*1.7,30);ctx.lineWidth=.5;ctx.stroke();}
      ctx.restore();
      path(ctx,'M-49 -2 Q-39 -20 -14 -18 Q-4 -17 2 -8 Q-25 -2 -49 -2Z',gradient(ctx,['#f68e80','#d75055','#a52e44']));
      ctx.beginPath();ctx.moveTo(-46,-4);ctx.quadraticCurveTo(-24,-13,-3,-9);ctx.strokeStyle='#ffd0ab70';ctx.lineWidth=1.5;ctx.stroke();
    }
  });
  ctx.restore();
}
export function drawNeckBack(ctx:Ctx,id:string,rig:CandyRig) {
  if(id==='none')return;
  atAttachment(ctx,rig.neck,()=>{
    ctx.scale(rig.neck.width/105,1);
    ellipse(ctx,0,-2,57,17,id==='scarf'?'#958875':'#9f3044');
    ellipse(ctx,0,-3,47,10,'#70695c');
  });
}
function fabric(ctx:Ctx,d:string,red:boolean) {
  const p=new Path2D(d);
  path(ctx,d,red?gradient(ctx,['#f5826c','#e14f48','#b92c3e','#963047']):gradient(ctx,['#ffeed2','#e4d9bd','#b7ad96','#efe1c3'],-40,-10,44,40));
  ctx.save();ctx.clip(p);
  if(!red) {
    for(let x=-64;x<65;x+=5)for(let y=-14;y<64;y+=5) {
      ctx.fillStyle=((x+64)/5+Math.floor((y+14)/5))%2?'#383a3ba8':'#65584c17';ctx.fillRect(x,y,5,5);
    }
    for(let x=-64;x<65;x+=20){ctx.fillStyle='#4d48424a';ctx.fillRect(x,-14,2,80);}
    for(let y=-14;y<64;y+=20){ctx.fillStyle='#4d48423d';ctx.fillRect(-64,y,130,2);}
  }
  for(let y=-14;y<64;y+=1.7){ctx.fillStyle=red?'#ffc0a21b':'#fff8e831';ctx.fillRect(-64,y,130,.45);}
  const shade=ctx.createLinearGradient(0,-7,0,24);shade.addColorStop(0,'#fff0d500');shade.addColorStop(.7,red?'#70244828':'#5d4e4325');shade.addColorStop(1,'#fff0d500');ctx.fillStyle=shade;ctx.fillRect(-64,-14,130,80);
  ctx.restore();
}
export function drawNeckFront(ctx:Ctx,id:string,rig:CandyRig) {
  if(id==='none')return;
  const red=id==='bandana';
  atAttachment(ctx,rig.neck,()=>{
    ctx.scale(rig.neck.width/105,1);
    const drop=rig.neck.drop;
    fabric(ctx,`M19 9 Q18 26 6 ${drop} L20 ${drop-2} Q31 25 31 12Z`,red);
    fabric(ctx,`M30 10 Q42 23 44 ${drop-6} L54 ${drop-9} Q48 23 36 6Z`,red);
    if(!red){for(let i=0;i<6;i++){ctx.strokeStyle='#b5a78c';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(8+i*2,drop-1);ctx.lineTo(7+i*2,drop+4+(i%2));ctx.stroke();}}
    fabric(ctx,'M-55 -9 Q-22 9 12 6 Q39 5 54 -7 L52 7 Q22 26 -12 20 Q-40 16 -55 3Z',red);
    // The knot is a folded volume, with a narrow local seam under its crossing.
    ellipse(ctx,29,10,10,8,red?'#8d2d3b80':'#79695366');
    fabric(ctx,'M20 2 Q30 -3 39 5 L35 16 Q25 21 19 12Z',red);
    ctx.beginPath();ctx.moveTo(23,2);ctx.quadraticCurveTo(26,9,22,15);ctx.strokeStyle=red?'#ffb29480':'#fff3d6a0';ctx.lineWidth=1.3;ctx.stroke();
  });
}

let contactCanvas: HTMLCanvasElement | undefined;
/** Shape-specific narrow contact patches, masked by the actual body alpha. */
export function drawContact(ctx:Ctx,body:HTMLImageElement,rig:CandyRig,head:string,neck:string,chest:boolean) {
  contactCanvas??=document.createElement('canvas');contactCanvas.width=contactCanvas.height=256;
  const s=contactCanvas.getContext('2d')!;
  if(head==='non-la'||head==='turban')atAttachment(s,rig.head,()=>{
    const g=s.createRadialGradient(0,17,1,0,17,60);g.addColorStop(0,'#75604938');g.addColorStop(.6,'#75604920');g.addColorStop(1,'#75604900');
    ellipse(s,0,17,65,10,g);
  });
  if(neck!=='none')atAttachment(s,rig.neck,()=>{
    const g=s.createLinearGradient(0,9,0,25);g.addColorStop(0,'#77614d00');g.addColorStop(.4,'#77614d30');g.addColorStop(1,'#77614d00');
    path(s,'M-51 5 Q0 27 50 5 L49 18 Q0 36 -51 18Z',g);
  });
  if(chest)atAttachment(s,rig.chest,()=>ellipse(s,1,4,23,23,gradient(s,['#6f543a00','#6f543a26','#6f543a00'],-24,-20,26,24)));
  s.globalCompositeOperation='destination-in';s.drawImage(body,0,0,256,256);s.globalCompositeOperation='source-over';ctx.drawImage(contactCanvas,0,0);
}

export function drawHeld(ctx:Ctx,id:string,img:HTMLImageElement,rig:CandyRig) {
  atAttachment(ctx,{...rig.hand,angle:id==='fan'?rig.hand.angle:rig.hand.riceAngle},()=>{
    const fan=id==='fan',w=fan?66:50,h=w*img.naturalHeight/img.naturalWidth;
    const px=fan?.60:.18,py=fan?.89:.94;
    if(fan){path(ctx,'M-2 8 L2 8 L2 -16 Q0 -18 -2 -16Z',gradient(ctx,['#f7dda4','#c28b4e','#a67442']));}
    ctx.drawImage(img,-w*px,-h*py-(fan?9:0),w,h);
  });
}
/** A short cotton forearm and a sampled furry paw occlude the handle together. */
export function drawGrip(ctx:Ctx,body:HTMLImageElement,rig:CandyRig) {
  const hand=rig.hand;
  ctx.save();
  // Existing shoulder is restored from body, then a furry paw extends to the grip.
  // Its original colors and fibers are sampled from the already tinted source.
  ctx.beginPath();ctx.ellipse((hand.root[0]+hand.x)/2,(hand.root[1]+hand.y)/2,16*hand.scale,10*hand.scale,-.25,0,TAU);ctx.clip();
  const [sx,sy,sw,sh]=hand.patch;
  ctx.drawImage(body,sx,sy,sw,sh,hand.x-23*hand.scale,hand.y-12*hand.scale,sw*hand.scale,sh*hand.scale);
  ctx.restore();
  // Grip crease is deliberately tiny, warm, and confined to the fingers.
  ctx.beginPath();ctx.moveTo(hand.x+1,hand.y-3);ctx.quadraticCurveTo(hand.x-2,hand.y,hand.x+1,hand.y+3);ctx.strokeStyle='#7e624b35';ctx.lineWidth=.8;ctx.stroke();
}
export function restoreFluff(ctx:Ctx,body:HTMLImageElement,region:readonly[number,number,number,number],alpha=.75) {
  ctx.save();ctx.globalAlpha=alpha;ctx.beginPath();ctx.ellipse(...region,0,0,TAU);ctx.clip();ctx.drawImage(body,0,0,256,256);ctx.restore();
}
export function drawSurfaceItem(ctx:Ctx,id:ItemId,img:HTMLImageElement,body:HTMLImageElement,rig:CandyRig) {
  const a=id==='lotus'?{...rig.head,x:rig.head.x-43,y:rig.head.y+21,scale:rig.head.scale*.9,angle:rig.head.angle-15}:rig.chest;
  atAttachment(ctx,a,()=>{
    ellipse(ctx,0,3,id==='lotus'?12:22,id==='lotus'?4:5,'#86604c24');
    const w=id==='lotus'?44:43,h=w*img.naturalHeight/img.naturalWidth;
    ctx.drawImage(img,-w/2,-h/2,w,h);
  });
  if(id==='drum')restoreFluff(ctx,body,rig.chest.fluff,.72);
  else restoreFluff(ctx,body,[a.x-3,a.y+15,13,3],.7);
}
