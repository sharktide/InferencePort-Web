/**
 * Section-local dimensional studies inspired by the InferencePort orbital bolt.
 * These are decorative brand scenes, not a model of production traffic.
 * A single bounded animation loop services visible canvases only.
 */
(() => {
  "use strict";
  const hosts=[...document.querySelectorAll("[data-brand-scene]")];
  if(!hosts.length || !("IntersectionObserver" in window) || !("ResizeObserver" in window) || navigator.connection?.saveData)return;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const desktop=matchMedia("(min-width: 901px)");
  const states=new Map();
  let frame=0,last=0,clock=0,disposed=false;
  const seed=i=>((Math.sin(i*127.1+19.19)*43758.5453)%1+1)%1;
  const palettes={
    orbit:["#947019","#f0cc62"], signal:["#3676b7","#91bfff"],
    compute:["#7655b4","#b8a1f5"], agent:["#c8a7ff","#c8a7ff"],
    deployment:["#3676b7","#91bfff"], rain:["#946b22","#e2c174"],
    field:["#187e70","#80d6c6"], workspace:["#187e70","#80d6c6"],
    electric:["#896916","#f0cc62"], pricing:["#947019","#e0bd6b"]
  };
  function color(kind){return palettes[kind][document.documentElement.dataset.theme==="dark"?1:0];}
  function size(state){
    const w=state.host.clientWidth,h=state.host.clientHeight;
    if(!w||!h)return false;
    const dpr=Math.min(devicePixelRatio||1,1.5);
    if(state.w!==w||state.h!==h||state.dpr!==dpr){
      state.w=w;state.h=h;state.dpr=dpr;
      state.canvas.width=Math.round(w*dpr);state.canvas.height=Math.round(h*dpr);
      state.ctx.setTransform(dpr,0,0,dpr,0,0);
    }
    return true;
  }
  function draw(state,time){
    if(!size(state))return;
    const {ctx,w,h,kind}=state;
    const ink=color(kind), s=Math.min(w/7.2,h/2.35);
    const tilt=.46, c=Math.cos(tilt),d=Math.sin(tilt);
    const project=([x,y,z])=>{
      const yy=y*c-z*d,zz=y*d+z*c;
      const p=7/(7-zz);
      return [w/2+x*s*p,h/2-yy*s*p,zz];
    };
    function line(points,alpha=.35,width=.9){
      ctx.globalAlpha=alpha;ctx.strokeStyle=ink;ctx.lineWidth=width;
      ctx.beginPath();points.forEach((p,i)=>{const [x,y]=project(p);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();
    }
    function dot(p,alpha=.8,r=1.8){
      const [x,y]=project(p);ctx.globalAlpha=alpha;ctx.fillStyle=ink;
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    }
    function orbit(rx,rz,y,phase,alpha=.30){
      const point=a=>[Math.cos(a)*rx,y,Math.sin(a)*rz];
      line(Array.from({length:81},(_,i)=>point(i/80*Math.PI*2)),alpha);
      line(Array.from({length:10},(_,i)=>point(phase-i*.045)),.83,1.7);
      dot(point(phase),.9,1.9);
    }
    function slab(x,y,z,half=.36){
      const pts=[[-half,-half],[half,-half],[half,half],[-half,half],[-half,-half]].map(([a,b])=>[x+a,y,z+b]);
      line(pts,.55);
      const down=pts.map(([a,b,c])=>[a,b-.16,c]);
      line(down,.25);
      for(let i=0;i<4;i++)line([pts[i],down[i]],.32);
    }
    ctx.clearRect(0,0,w,h);
    const phase=time*.00045;
    if(kind==="orbit"||kind==="pricing"){
      for(let i=0;i<4;i++)orbit(.85+i*.70,.36+i*.21,0,phase+i*1.6,.24+i*.035);
      line([[-3.1,0,0],[3.1,0,0]],.14);
    }else if(kind==="signal"||kind==="electric"){
      for(let j=0;j<5;j++){
        const z=(j-2)*.37;
        const points=Array.from({length:65},(_,i)=>{
          const x=-3.25+i*.102;
          return [x,.21*Math.sin(x*2.1-phase*3+j*.4)*Math.exp(-x*x*.12),z];
        });
        line(points,.28+j*.035);
        const q=((phase*.38+j*.19)%1)*64;
        dot(points[Math.floor(q)],.88);
      }
      if(kind==="electric"){
        line([[-.62,.58,0],[-.16,.58,0],[-.37,.05,0],[.28,.05,0],[-.13,-.63,0]],.87,1.7);
      }
    }else if(kind==="compute"||kind==="deployment"){
      for(let j=0;j<3;j++)for(let i=0;i<6;i++){
        const x=(i-2.5)*.88,z=(j-1)*.72,y=.15*Math.sin(phase*2+i*.55+j*.6);
        slab(x,y,z,.29);
        if(Math.sin(phase*3+i*.9+j)>.68)dot([x,y+.04,z],.75,1.7);
      }
    }else if(kind==="agent"){
      for(let i=0;i<3;i++)orbit(.68+i*.66,.48+i*.29,(i-1)*.16,phase+i*2,.37);
      line([[-2.9,0,0],[2.9,0,0]],.26);
      dot([0,0,0],.85,2.8);
    }else if(kind==="rain"){
      for(let i=0;i<20;i++){
        const x=(seed(i+8)-.5)*6,z=(seed(i+57)-.5)*1.8;
        const y=1.2-((seed(i+96)+time*.00022*(.65+seed(i+5)))%1)*2;
        line([[x,y,z],[x-.06,y-.28,z]],.18+seed(i+61)*.27);
      }
      for(let i=0;i<4;i++){
        const r=.4+((phase*.45+i*.25)%1)*1.9;
        line(Array.from({length:64},(_,j)=>[Math.cos(j/63*6.283)*r,-.6,Math.sin(j/63*6.283)*r*.46]),.25);
      }
    }else if(kind==="field"){
      for(let i=0;i<5;i++){
        const x=-2.65+i*1.32;
        const r=.34+.05*Math.sin(phase*2+i);
        line(Array.from({length:49},(_,j)=>[x+Math.cos(j/48*6.283)*r,Math.sin(j/48*6.283)*.67,0]),.42);
        dot([x,.65*Math.sin(phase*2+i),0],.85,1.8);
      }
      line([[-3.1,0,0],[3.1,0,0]],.25);
    }else if(kind==="workspace"){
      for(let j=0;j<3;j++)for(let i=0;i<5;i++){
        const x=(i-2)*1.10,z=(j-1)*.7;
        slab(x,.1,z,.27);
        if(i<4)line([[x+.3,.1,z],[x+.8,.1,z]],.17);
        if(j<2)line([[x,.1,z+.28],[x,.1,z+.43]],.17);
        if((i+j+Math.floor(phase))%4===0)dot([x,.18,z],.85);
      }
    }
    ctx.globalAlpha=1;
    state.host.dataset.sceneFrame=String(Math.floor(time));
  }
  const running=()=>!disposed&&desktop.matches&&!reduced.matches&&!document.hidden;
  const active=()=>[...states.values()].filter(s=>s.visible&&s.host.dataset.ready==="true");
  function tick(now){
    frame=0;
    if(!running()) {reconcile();return;}
    const visible=active();
    if(!visible.length){last=0;return;}
    if(!last||now-last>=1000/24){
      clock+=last?Math.min(80,now-last):42;last=now;
      visible.forEach(s=>draw(s,clock));
    }
    frame=requestAnimationFrame(tick);
  }
  function reconcile(){
    if(!running()||!active().length){
      if(frame)cancelAnimationFrame(frame);
      frame=0;last=0;
    }
    for(const state of states.values()){
      const {host}=state;
      if(!desktop.matches){delete host.dataset.ready;delete host.dataset.sceneRunning;continue;}
      host.dataset.ready="true";
      if(state.visible)draw(state,reduced.matches?0:clock);
      if(running()&&state.visible)host.dataset.sceneRunning="true";
      else delete host.dataset.sceneRunning;
    }
    if(running()&&active().length&&!frame)frame=requestAnimationFrame(tick);
  }
  const visibility=new IntersectionObserver(entries=>{
    for(const entry of entries){const state=states.get(entry.target);if(state)state.visible=entry.isIntersecting;}
    reconcile();
  });
  const resize=new ResizeObserver(entries=>{
    for(const entry of entries){const state=states.get(entry.target);if(state&&state.visible&&desktop.matches)draw(state,reduced.matches?0:clock);}
  });
  for(const host of hosts){
    const kind=host.dataset.brandScene;
    if(!palettes[kind])continue;
    const canvas=document.createElement("canvas");
    canvas.setAttribute("aria-hidden","true");
    const ctx=canvas.getContext("2d",{alpha:true});
    if(!ctx)continue;
    host.appendChild(canvas);
    states.set(host,{host,kind,canvas,ctx,visible:false,w:0,h:0,dpr:0});
    visibility.observe(host);resize.observe(host);
  }
  const theme=new MutationObserver(reconcile);
  theme.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
  desktop.addEventListener("change",reconcile);
  reduced.addEventListener("change",reconcile);
  document.addEventListener("visibilitychange",reconcile);
  window.addEventListener("pagehide",event=>{
    if(frame)cancelAnimationFrame(frame);
    frame=0;last=0;
    for(const state of states.values())delete state.host.dataset.sceneRunning;
    if(event.persisted)return;
    disposed=true;visibility.disconnect();resize.disconnect();theme.disconnect();
    desktop.removeEventListener("change",reconcile);reduced.removeEventListener("change",reconcile);
    document.removeEventListener("visibilitychange",reconcile);
  });
  window.addEventListener("pageshow",event=>{if(event.persisted)reconcile();});
  reconcile();
})();
