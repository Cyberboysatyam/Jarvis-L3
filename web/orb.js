'use strict';
// Procedural 3D ribbon field. Each vertex is deformed on the sphere,
// rotated around two axes and projected into the canvas. No texture files.
const coreOrb = (() => {
  const canvas=document.querySelector('#orb'), ctx=canvas.getContext('2d',{alpha:true});
  const TAU=Math.PI*2,S=Math.sin,C=Math.cos;
  let seed=837, running=true, mode='ready', pointer=[0,0], hover=[0,0], t=0, last=0, volume=0, level=0;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const particles=Array.from({length:1800},()=>[rnd()*TAU,Math.acos(2*rnd()-1),.92+rnd()*.22,rnd()]);
  const dust=Array.from({length:500},()=>[rnd()*TAU,122+Math.pow(rnd(),1.75)*164,rnd()]);
  const gradient=(r,stops)=>{
    const g=ctx.createRadialGradient(0,0,0,0,0,r);
    stops.forEach(([p,c])=>g.addColorStop(p,c));
    ctx.fillStyle=g;ctx.fillRect(-r,-r,2*r,2*r);
  };
  function arc(r,a,b,color,width=1){
    ctx.beginPath();ctx.arc(0,0,r,a,b);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  function hud(t){
    ctx.save();
    ctx.rotate(t*.05);
    arc(192,0,TAU,'#4187a32f',.6);
    arc(207,0,TAU,'#4097b023',.55);
    for(let k=0;k<180;k++){
      const a=k*TAU/180, major=!(k%15),ln=major?9:k%5===0?5:2.3;
      const op=major?.85: .17+.45*Math.pow(C(a*3+.5),6);
      ctx.beginPath();ctx.moveTo(C(a)*198,S(a)*198);ctx.lineTo(C(a)*(198+ln),S(a)*(198+ln));
      ctx.strokeStyle='rgba(115,219,247,'+op+')';ctx.lineWidth=major?1.1:.8;ctx.stroke();
    }
    for(let i=0;i<4;i++){
      const a=i*TAU/4+t*.07;
      arc(180,a,a+.32,'#6ce8ff66',1);
      arc(180,a+.4,a+.99,'#5794ab44',.6);
      arc(191,a+.55,a+.58,'#88f5ffbb',2.5);
      arc(212,a-.15,a+.13,'#5fd7f822',.9);
      arc(212,a+.15,a+.28,'#5fd7f866',1.2);
    }
    ctx.restore();
    for(let i=0;i<4;i++){
      ctx.rotate(TAU/4);
      ctx.fillStyle='#98f7ffcc';ctx.fillRect(215,-.7,5,1.4);
      ctx.fillStyle='#9af5ff77';ctx.fillRect(226,-.5,2,1);
    }
  }
  function draw(now){
    const delta=Math.min(60,now-last);
    if(!running && last) return;
    if(last&&delta<39)return;
    last=now;
    const rect=canvas.getBoundingClientRect();
    if(!rect.width || document.hidden)return;
    const size=Math.round(Math.min(1024,rect.width*Math.min(devicePixelRatio,1.8)));
    if(canvas.width!==size){canvas.width=size;canvas.height=size}
    t+=delta*.00058*(mode==='thinking'?2.4:1);
    const active=mode==='listening'||mode==='speaking';
    level+=((active?Math.min(1,.18+.1*S(t*16)+volume):0)-level)*.24;
    hover[0]+=(pointer[0]-hover[0])*.09;hover[1]+=(pointer[1]-hover[1])*.09;
    const ax=.4*S(t*.43)+.2+hover[1],ay=t*.41+hover[0];
    const cx=C(ax),sx=S(ax),cy=C(ay),sy=S(ay);
    const radius=134+3*S(t*1.65)+level*13;
    ctx.setTransform(size/496,0,0,size/496,size*.5,size*.5);
    ctx.clearRect(-249,-249,498,498);
    ctx.globalCompositeOperation='source-over';
    hud(t);
    ctx.globalCompositeOperation='lighter';
    gradient(210,[[0,'#006d9d24'],[.37,'#0087dc30'],[.60,'#02a6e852'],[.68,'#00d4ff40'],[.82,'#006bbb14'],[1,'#0085b300']]);
    for(const [angle,r,opacity] of dust){
      const a=angle+t*(.025+opacity*.07),x=C(a)*r,y=S(a)*r;
      ctx.fillStyle='rgba(70,190,247,'+(opacity*(.28+.21*S(2*t+angle*9)))+')';
      ctx.fillRect(x,y,.5+opacity,.5+opacity);
    }
    const spin=t*.61;
    // Two sheaves of translucent strands with slowly moving folds.
    for(let family=0;family<2;family++){
      const count=family?53:74;
      for(let i=0;i<count;i++){
        const f=i/(count-1),lat=(f-.5)*2.90,sl=S(lat),cl=C(lat);
        const ridge=Math.pow(C(lat*4+spin),8);
        const phase=t+4*f+family*2.3;
        ctx.beginPath();
        for(let j=0;j<=128;j++){
          const a=j*TAU/128;
          const wav=S(a*3+phase)*.135+S(a*2-spin)*.23+S(a*5-t*.82+f*8)*.07;
          const u=lat+wav*cl*(1.12+level*.22);
          const R=radius*(1+.068*S(a*3-t+lat*4)+.033*C(a*6+t*2-lat*6)+.025*S(f*28+spin)+.013*family);
          const ca=C(u)*R;
          let x=ca*C(a),y=R*S(u),z=ca*S(a);
          if(family){const q=y;y=-.64*x+.768*y;x=.768*x+.64*q;z=-z}
          const xx=x*cy-z*sy,zz=x*sy+z*cy, yy=y*cx-zz*sx;
          const perspective=640/(640-y*sx-zz*cx);
          const px=xx*perspective,py=yy*perspective;
          if(j===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
        }
        const alpha=.16+.14*ridge+.10*S(f*18+t)+.09*level;
        ctx.strokeStyle=family?'rgba(42,129,249,'+alpha+')':'rgba(40,231,239,'+(alpha+.05)+')';
        ctx.lineWidth=.54+.32*ridge;ctx.stroke();
        if(i%12===0){
          ctx.lineWidth=3.2;ctx.strokeStyle='rgba(27,149,255,.065)';ctx.stroke();
        }
      }
    }
    for(const [a,b,r,o] of particles){
      const ra=r*radius*(1+.06*S(3*a+spin+2*b)), vb=S(b);
      const x=ra*vb*C(a+ay),z=ra*vb*S(a+ay),y=ra*C(b);
      const zz=y*sx+z*cx,k=640/(640-zz);
      const scale=Math.max(.25,(1+zz/180)*(.3+o*.78));
      ctx.fillStyle='rgba(119,238,255,'+(.14+o*.62)+')';
      ctx.fillRect(x*k,(y*cx-z*sx)*k,scale,scale);
    }
    // Orbital traces pass in and out of the foreground.
    for(let h=0;h<3;h++){
      ctx.save();ctx.rotate(t*(h===1?-.18:.14)+h*1.27-.38);
      ctx.scale(1,.47+.09*C(t+h));
      const r=160+h*5;
      arc(r,0,TAU,'#38c9f044',.85);
      const a=t*.7+2*h;
      arc(r,a-.3,a,'#5fe8fc7d',1.35);
      ctx.translate(r*C(a),r*S(a));ctx.scale(1,2);
      gradient(8,[[0,'#cbfffeda'],[.19,'#13e5ffab'],[1,'#12dbfc00']]);
      ctx.restore();
    }
    ctx.globalCompositeOperation='source-over';
  }
  function loop(now){draw(now);if(running)requestAnimationFrame(loop)}
  canvas.addEventListener('pointermove',e=>{
    const b=canvas.getBoundingClientRect();
    pointer=[(e.clientX-b.left)/b.width-.5,(e.clientY-b.top)/b.height-.5];
  });
  canvas.addEventListener('pointerleave',()=>pointer=[0,0]);
  new ResizeObserver(()=>{last=0;draw(performance.now())}).observe(canvas);
  requestAnimationFrame(loop);
  return {
    state:s=>{mode=s},
    input:v=>{volume=v},
    motion:on=>{
      if(on===running)return;
      running=on;last=0;
      if(on)requestAnimationFrame(loop);else draw(performance.now());
    }
  };
})();
