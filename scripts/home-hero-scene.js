/**
 * Original InferencePort bolt, extruded into a small perspective-projected scene.
 * Canvas 2D is used to depth-sort actual 3D polygons and orbit segments locally.
 * No network, WebGL, scrolling overlay, flashing, or interactive claims.
 */
(() => {
  "use strict";
  const host = document.querySelector(".lp-hero-signature");
  if (!host || !("IntersectionObserver" in window) || !("ResizeObserver" in window)) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const desktop = matchMedia("(min-width: 951px)");
  if (navigator.connection?.saveData) return;
  const canvas = document.createElement("canvas");
  canvas.className = "lp-hero-scene";
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d", {alpha:true});
  if (!ctx) return;
  const vertices = [[320,45],[465,45],[352,233],[473,233],[183,580],[288,328],[183,328]]
    .map(([x,y]) => [(x-328)*.0047,(312.5-y)*.0047]);
  const rain = Array.from({length:36},(_,i)=>({
    x:((i*0.61803398875)%1),y:((i*0.41421356237)%1),
    speed:.09+(i%5)*.017,length:8+(i%7)*2
  }));
  let visible=false,frame=0,previous=0,clock=0,w=0,h=0,disposed=false;
  let px=0,py=0,tx=0,ty=0,dark=false,attached=false;
  const allowed=()=>!disposed&&visible&&desktop.matches&&!reduced.matches&&!document.hidden;
  const readTheme=()=>{dark=host.closest(".route") !== null || document.documentElement.dataset.theme==="dark";};
  function resize(){
    w=host.clientWidth;h=host.clientHeight;
    if(!w||!h)return;
    const dpr=Math.min(devicePixelRatio||1,1.5);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  // A right-handed coordinate system. Positive Z points toward the viewer.
  function rotate([x,y,z],yaw,pitch){
    const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);
    const xx=x*a+z*b,zz=-x*b+z*a;
    return [xx,y*c-zz*d,y*d+zz*c];
  }
  function project([x,y,z]){
    const scale=Math.min(w/5.45,h/3.55),perspective=7/(7-z);
    return [w*.5+x*scale*perspective,h*.51-y*scale*perspective];
  }
  function path(points,closed){
    const first=project(points[0]);
    ctx.beginPath();ctx.moveTo(...first);
    for(let i=1;i<points.length;i++)ctx.lineTo(...project(points[i]));
    if(closed)ctx.closePath();
  }
  function render(){
    if(!w||!h)return;
    ctx.clearRect(0,0,w,h);
    // Thin rain behind the sculpture, fading gently into the page surface.
    ctx.lineWidth=.85;
    for(const drop of rain){
      const x=drop.x*w, y=((drop.y+clock*drop.speed*.001)%1.16-.08)*h;
      const fade=Math.sin(Math.PI*Math.max(0,Math.min(1,y/h)))*(.35+.65*Math.sin(Math.PI*drop.x));
      ctx.strokeStyle=dark?"rgba(135,169,203,"+(.25*fade)+")":"rgba(81,111,145,"+(.24*fade)+")";
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-4,y+drop.length);ctx.stroke();
    }
    const objects=[];
    const add=(points,fill,stroke,width=1)=>objects.push({
      points,fill,stroke,width,z:points.reduce((sum,p)=>sum+p[2],0)/points.length
    });
    const yaw=.26+Math.sin(clock*.00055)*.19+px*.26;
    const pitch=.11+py*.10;
    const tilt=-.11;
    const bolt=(x,y,z)=>rotate([x*Math.cos(tilt)-y*Math.sin(tilt),x*Math.sin(tilt)+y*Math.cos(tilt),z],yaw,pitch);
    const front=vertices.map(([x,y])=>bolt(x,y,.16));
    const back=vertices.map(([x,y])=>bolt(x,y,-.16));
    const face=ctx.createLinearGradient(w*.38,h*.18,w*.62,h*.84);
    face.addColorStop(0,"#fff2a1");face.addColorStop(.32,"#fcd704");face.addColorStop(1,"#eab900");
    add(back,"#a7790b","#89630b",.7);
    for(let i=0;i<vertices.length;i++){
      const j=(i+1)%vertices.length;
      add([back[i],back[j],front[j],front[i]],i%2?"#b58b17":"#d6a51e","#8f701c",.65);
    }
    add(front,face,dark?"#ffe879":"#b38b15",.9);
    // Four concentric ellipses in a tilted plane, with real perspective occlusion.
    for(let ring=0;ring<4;ring++){
      const radius=1.02+ring*.41;
      const point=a=>rotate([Math.cos(a)*radius,0,Math.sin(a)*radius*.76],-.18,.40+py*.05);
      const count=96;
      for(let i=0;i<count;i++){
        const a=i/count*Math.PI*2,b=(i+1)/count*Math.PI*2;
        add([point(a),point(b)],null,dark?"rgba(244,205,73,.36)":"rgba(156,119,20,.44)",.85);
      }
      const angle=clock*.00029+ring*1.63;
      const trail=Array.from({length:8},(_,i)=>point(angle-i*.037));
      add(trail,null,dark?"#ffe18a":"#9c7211",1.7);
    }
    objects.sort((a,b)=>a.z-b.z);
    for(const item of objects){
      path(item.points,!!item.fill);
      if(item.fill){ctx.fillStyle=item.fill;ctx.fill();}
      if(item.stroke){ctx.strokeStyle=item.stroke;ctx.lineWidth=item.width;ctx.stroke();}
    }
    host.dataset.sceneReady="true";
  }
  function tick(now){
    frame=0;
    if(!allowed()){reconcile();return;}
    if(previous&&now-previous<1000/30){frame=requestAnimationFrame(tick);return;}
    const dt=previous?Math.min(now-previous,75):33;
    previous=now;clock+=dt;
    px+=(tx-px)*.08;py+=(ty-py)*.08;
    render();
    frame=requestAnimationFrame(tick);
  }
  function reconcile(){
    if(!allowed()){
      if(frame)cancelAnimationFrame(frame);
      frame=0;previous=0;delete host.dataset.sceneRunning;
      if(reduced.matches||!desktop.matches){
        delete host.dataset.sceneReady;
        if(attached){canvas.remove();attached=false;}
      }
      return;
    }
    if(!attached){host.appendChild(canvas);attached=true;resize();}
    if(!frame){previous=0;host.dataset.sceneRunning="true";frame=requestAnimationFrame(tick);}
  }
  const intersection=new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting;reconcile();
  });
  const size=new ResizeObserver(()=>{if(attached){resize();if(allowed())render();}});
  const theme=new MutationObserver(()=>{readTheme();if(attached&&allowed())render();});
  const hero=host.closest(".lp-hero");
  hero?.addEventListener("pointermove",event=>{
    const r=host.getBoundingClientRect();
    tx=Math.max(-.5,Math.min(.5,(event.clientX-r.left)/Math.max(1,r.width)-.5));
    ty=Math.max(-.5,Math.min(.5,(event.clientY-r.top)/Math.max(1,r.height)-.5));
  },{passive:true});
  hero?.addEventListener("pointerleave",()=>{tx=ty=0;});
  readTheme();
  intersection.observe(host);size.observe(host);
  theme.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
  reduced.addEventListener("change",reconcile);desktop.addEventListener("change",reconcile);
  document.addEventListener("visibilitychange",reconcile);
  window.addEventListener("pagehide",event=>{
    if(event.persisted){if(frame)cancelAnimationFrame(frame);frame=0;previous=0;delete host.dataset.sceneRunning;return;}
    disposed=true;reconcile();intersection.disconnect();size.disconnect();theme.disconnect();
    reduced.removeEventListener("change",reconcile);desktop.removeEventListener("change",reconcile);
    document.removeEventListener("visibilitychange",reconcile);
  });
  window.addEventListener("pageshow",event=>{if(event.persisted)reconcile();});
})();
