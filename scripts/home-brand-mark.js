/** Local model-switching example with a glass brand mark and SVG fallback. */
(() => {
  const host=document.querySelector(".lp-hero-mark");
  if(!host)return;
  const demo=host.closest(".lp-hero-routing");
  const options=demo.querySelector(".lp-route-options");
  const buttons=[...options.querySelectorAll("[data-route-model]")];
  const name=demo.querySelector("[data-route-name]"),id=demo.querySelector("[data-route-id]");
  for(const button of buttons){button.addEventListener("click",()=>{
    buttons.forEach(item=>item.setAttribute("aria-pressed",String(item===button)));
    name.textContent=button.textContent.trim();id.textContent=button.dataset.routeModel;
  });}
  options.hidden=false;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const narrow=matchMedia("(max-width: 900px)");
  let visible=false,loading=false,sceneState=null,failed=false;
  const allowed=()=>visible&&!reduced.matches&&!narrow.matches&&!document.hidden;
  async function refresh(){
    if(!allowed()){sceneState?.stop();return;}
    if(sceneState){sceneState.start();return;}
    if(loading||failed)return;
    loading=true;
    try{
      let T;
      try{T=await import("https://cdn.jsdelivr.net/npm/three@0.171.0/build/three.module.js");}
      catch{T=await import("https://unpkg.com/three@0.171.0/build/three.module.js");}
      if(allowed()){sceneState=makeScene(T);sceneState.start();}
    }catch{failed=true;}
    finally{loading=false;}
  }
  function makeScene(T){
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(38,1,.1,80);
    camera.position.z=7.2;
    const pano=document.createElement("canvas");pano.width=512;pano.height=256;
    const ctx=pano.getContext("2d"), grad=ctx.createLinearGradient(0,0,512,256);
    ["#343238","#e8e5e7","#77747d","#d6d0d1","#35363a"].forEach((v,i)=>grad.addColorStop(i/4,v));
    ctx.fillStyle=grad;ctx.fillRect(0,0,512,256);
    for(const x of [45,150,280,415]){ctx.fillStyle="#fff";ctx.fillRect(x,25,22,205);}
    const env=new T.CanvasTexture(pano);env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.SRGBColorSpace;scene.environment=env;
    scene.add(new T.AmbientLight(0xffffff,.8));
    for(const [color,intensity,x,y,z] of [[0xfff0d4,2,-4,5,8],[0xebe5ff,1.65,4,-2,5],[0xffffff,1.65,2,3,-3]]){
      const light=new T.DirectionalLight(color,intensity);light.position.set(x,y,z);scene.add(light);
    }
    const shape=new T.Shape();
    [[320,45],[465,45],[352,233],[473,233],[183,580],[288,328],[183,328]].forEach(([x,y],i)=>shape[i?"lineTo":"moveTo"]((x-328)*.0068,(312.5-y)*.0068));
    shape.closePath();
    const geometry=new T.ExtrudeGeometry(shape,{depth:.43,bevelEnabled:true,bevelSize:.115,bevelThickness:.145,bevelSegments:9,steps:1});geometry.center();
    const face=new T.MeshPhysicalMaterial({color:0xe4e1e7,roughness:.052,transmission:.86,thickness:1.05,ior:1.48,transparent:true,opacity:.55,clearcoat:1,iridescence:.47,envMapIntensity:1.7});
    const edge=new T.MeshPhysicalMaterial({color:0xc0bdc7,roughness:.052,transmission:.7,thickness:1.8,ior:1.52,clearcoat:1,iridescence:.61,envMapIntensity:2.2});
    const group=new T.Group();group.add(new T.Mesh(geometry,[face,edge]));
    const outline=new T.LineSegments(new T.EdgesGeometry(geometry,18),new T.LineBasicMaterial({color:0x9b909a,transparent:true,opacity:.55}));group.add(outline);scene.add(group);
    let frame=0,x=0,y=0,disposed=false;
    const pointer=e=>{const r=host.getBoundingClientRect();x=(e.clientX-r.left)/r.width-.5;y=(e.clientY-r.top)/r.height-.5;};
    const leave=()=>{x=0;y=0;};
    const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);};
    const observer=new ResizeObserver(resize);
    function tick(now){frame=0;if(disposed||!allowed())return;group.rotation.y+=(Math.sin(now*.00055)*.34+x*.42-group.rotation.y)*.065;group.rotation.x+=(-y*.25-group.rotation.x)*.065;renderer.render(scene,camera);host.dataset.rendered="true";frame=requestAnimationFrame(tick);}
    function stop(){if(frame)cancelAnimationFrame(frame);frame=0;if(reduced.matches||narrow.matches)delete host.dataset.rendered;}
    function start(){if(!frame&&!disposed){resize();frame=requestAnimationFrame(tick);}}
    function dispose(){disposed=true;stop();observer.disconnect();host.removeEventListener("pointermove",pointer);host.removeEventListener("pointerleave",leave);geometry.dispose();outline.geometry.dispose();outline.material.dispose();face.dispose();edge.dispose();env.dispose();renderer.dispose();renderer.domElement.remove();delete host.dataset.rendered;}
    renderer.domElement.addEventListener("webglcontextlost",()=>{failed=true;dispose();sceneState=null;},{once:true});
    host.appendChild(renderer.domElement);observer.observe(host);host.addEventListener("pointermove",pointer);host.addEventListener("pointerleave",leave);
    window.addEventListener("pagehide",e=>{if(!e.persisted)dispose();},{once:true});
    return {start,stop};
  }
  if(!("IntersectionObserver" in window)||!("ResizeObserver" in window))return;
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;refresh();}).observe(host);
  reduced.addEventListener("change",refresh);narrow.addEventListener("change",refresh);document.addEventListener("visibilitychange",refresh);
})();
