"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import styles from "./SparkboxesPanel.module.css";
import panel from "./Panel.module.css";
import ui from "./BucketsPanel.module.css";
import BucketDialog from "./BucketDialog";
import LoadingState from "../LoadingState";
import Icon from "../../Icon";

type Size={vcpus:number;ram_gib:number;usd_per_hour:string;usd_per_second:string};
type Runtime={id:string;guest_implemented:boolean;pipelines:string[]};
type Caps={sizes:Size[];runtimes:Runtime[];provisioning_enabled:boolean;management_enabled:boolean;runtime_enabled:boolean;can_manage?:boolean;workspace_id?:string};
type Box={id:string;model_id:string;workspace_id?:string;runtime:string;pipeline:string;vcpus:number;ram_gib:number;keep_alive_seconds:number;state:string;phase?:string;ready?:boolean;desired_state?:string;status_message?:string;template_status?:string;compute_credits?:number|string;active_seconds?:number|string};
type Fit={vcpus:number;ram_gib:number};
type Report={compatible:boolean;provisionable:boolean;issues:string[];manifest:{pipeline:string;revision:string};estimated_weight_bytes:number|null;estimated_ram_bytes?:number|null;recommended_size?:Fit|null;compatible_sizes?:Fit[]};
type Workspace={id:string;slug:string;name:string;role:string}|null;
const runtimes:Record<string,{name:string;mark:string;description:string;format:string}>={
  "llama.cpp":{name:"llama.cpp",mark:"λ",description:"Efficient CPU inference for quantized language and embedding models.",format:"GGUF"},
  "transformers":{name:"Transformers",mark:"HF",description:"Run native Transformers models for text, embeddings, vision and audio.",format:"SafeTensors"},
  "sentence-transformers":{name:"Sentence Transformers",mark:"ST",description:"Text embeddings for semantic search, retrieval and similarity.",format:"SafeTensors"},
  "onnx":{name:"ONNX Runtime",mark:"ON",description:"Optimized CPU inference for compatible encoders and classifiers.",format:"ONNX"}
};
const labels:Record<string,string>={queued:"Queued",submitting:"Preparing runtime",building:"Building runtime",initializing:"Loading model",ready:"Ready",running:"Active",resuming:"Waking up",pausing:"Going to sleep",recovering:"Checking deployment",review:"Needs verification",failed:"Failed",deleting:"Deleting",hibernated:"Ready",active:"Active",preparing:"Loading model"};
const phase=(b:Box)=>b.desired_state==="deleted"?"deleting":b.phase||({hibernated:"ready",active:"running",preparing:"initializing",review:"recovering"} as Record<string,string>)[b.state]||b.state;
const ready=(b:Box)=>b.desired_state!=="deleted"&&(b.ready??["active","hibernated"].includes(b.state));
const key=(s:Fit)=>s.vcpus+":"+s.ram_gib;
const money=(n:number|string|undefined)=>n==null?"—":"$"+Number(n).toFixed(4);
const errorText=(e:unknown)=>e instanceof Error?e.message:"Request failed.";
const isEmbedding=(b:Box)=>["feature-extraction","sentence-similarity"].includes(b.pipeline);
const sample=(b:Box)=>isEmbedding(b)?"Semantic search with my model":b.pipeline==="text-generation"?"Explain embeddings in one sentence.":"This product is easy to use.";
const endpoint=(b:Box,owner:string)=>"/spark/"+encodeURIComponent(b.workspace_id||owner)+"/"+encodeURIComponent(b.id)+(isEmbedding(b)?"/v1/embeddings":b.pipeline==="text-generation"?"/v1/chat/completions":"/predict");
const imageTask=(b:Box)=>["image-classification","object-detection","image-segmentation","image-to-text","image-text-to-text","visual-question-answering","depth-estimation","zero-shot-image-classification","zero-shot-object-detection","image-feature-extraction"].includes(b.pipeline);
const audioTask=(b:Box)=>["audio-classification","automatic-speech-recognition","zero-shot-audio-classification"].includes(b.pipeline);
const structured=(b:Box)=>imageTask(b)||audioTask(b)||["question-answering","zero-shot-classification"].includes(b.pipeline);
function exampleBody(b:Box,input:string):Record<string,unknown>{
  if(isEmbedding(b))return {input};
  if(b.pipeline==="text-generation")return {messages:[{role:"user",content:input}],max_tokens:64,stream:false};
  if(b.pipeline==="question-answering")return {question:"What color is the sky?",context:"The sky is blue."};
  if(b.pipeline==="zero-shot-classification")return {input,candidate_labels:["positive","negative"]};
  if(imageTask(b))return {image_base64:"BASE64_IMAGE",...(["image-text-to-text","visual-question-answering"].includes(b.pipeline)?{question:"Describe this image."}:{}),...(b.pipeline.startsWith("zero-shot")?{candidate_labels:["cat","tree"]}:{}),...(["image-to-text","image-text-to-text"].includes(b.pipeline)?{max_new_tokens:64}:{})};
  if(audioTask(b))return {audio_base64:"BASE64_WAV",...(b.pipeline.startsWith("zero-shot")?{candidate_labels:["speech","music"]}:{})};
  return {input};
}
function body(b:Box,input:string):Record<string,unknown>{
  if(!structured(b))return exampleBody(b,input);
  const data:unknown=JSON.parse(input);
  if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("Enter a JSON object.");
  return data as Record<string,unknown>;
}
function initialInput(b:Box){return structured(b)?JSON.stringify(exampleBody(b,sample(b)),null,2):sample(b);}
function shellQuote(value:string){return "'"+value.replaceAll("'","'\\''")+"'";}
function integrationCode(b:Box,owner:string,base:string,lang:"curl"|"python"){
  const url=base+endpoint(b,owner),payload=exampleBody(b,sample(b));
  if(lang==="curl"){
    return "curl -X POST "+shellQuote(url)+" -H 'Authorization: Bearer YOUR_API_KEY' -H 'Content-Type: application/json' -d "+shellQuote(JSON.stringify(payload));
  }
  const media=imageTask(b)?"image_base64":audioTask(b)?"audio_base64":null;
  return "import os, json, requests"+(media?", base64\nfrom pathlib import Path":"")+"\n\npayload = json.loads("+JSON.stringify(JSON.stringify(payload))+")\n"+(media?"payload["+JSON.stringify(media)+"] = base64.b64encode(Path("+JSON.stringify(imageTask(b)?"image.png":"audio.wav")+").read_bytes()).decode('ascii')\n":"")+"r = requests.post("+JSON.stringify(url)+", headers={'Authorization': 'Bearer '+os.environ['INFERENCEPORT_API_KEY']}, json=payload, timeout=120)\nr.raise_for_status()\nprint(r.json())";
}
function Status({box}:{box:Box}){return <span className={styles.status} data-phase={phase(box)}><i/>{labels[phase(box)]||phase(box)}</span>;}
function Copy({value,label="Copy"}:{value:string;label?:string}){const [done,setDone]=useState(false);return <button className={styles.secondary} onClick={async()=>{try{await navigator.clipboard.writeText(value);setDone(true);}catch{setDone(false);}}}>{done?"Copied":label}</button>;}

function WorkspacePanel({token,apiBase,workspace,userId}:{token:string;apiBase:string;workspace:Workspace;userId:string}){
  const base=apiBase.replace(/\/$/,"");
  const prefix=workspace?"/v1/orgs/"+encodeURIComponent(workspace.slug)+"/sparkboxes":"/v1/sparkboxes";
  const [caps,setCaps]=useState<Caps|null>(null),[boxes,setBoxes]=useState<Box[]>([]),[loaded,setLoaded]=useState(false);
  const [loadError,setLoadError]=useState(""),[error,setError]=useState(""),[refresh,setRefresh]=useState(0);
  const [view,setView]=useState<"home"|"create"|"progress"|"detail">("home"),[step,setStep]=useState(1);
  const [runtime,setRuntime]=useState(""),[model,setModel]=useState(""),[report,setReport]=useState<Report|null>(null);
  const [size,setSize]=useState(""),[idle,setIdle]=useState(15),[busy,setBusy]=useState(false),[detailId,setDetailId]=useState("");
  const [input,setInput]=useState(""),[output,setOutput]=useState(""),[testError,setTestError]=useState(""),[testing,setTesting]=useState(false);
  const [confirmDelete,setConfirmDelete]=useState(false),[deleting,setDeleting]=useState(false);
  const [tab,setTab]=useState<"connect"|"test"|"settings">("connect");
  const [language,setLanguage]=useState<"curl"|"python">("curl");
  const [section,setSection]=useState<"deployments"|"pricing">("deployments");
  const [search,setSearch]=useState("");
  const [statusFilter,setStatusFilter]=useState<"all"|"ready"|"progress"|"attention">("all");
  const action=useRef<AbortController|null>(null);
  useEffect(()=>()=>action.current?.abort(),[]);
  const api=useCallback(async(path:string,opts:RequestInit={})=>{
    const timeout=AbortSignal.timeout(120000);
    const signal=opts.signal?AbortSignal.any([opts.signal,timeout]):timeout;
    const response=await fetch(base+path,{...opts,signal,cache:"no-store",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",...opts.headers}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(typeof data.detail==="string"?data.detail:"Request failed ("+response.status+").");
    return data;
  },[base,token]);
  useEffect(()=>{
    const c=new AbortController();
    api(prefix+"/capabilities",{signal:c.signal}).then(d=>{if(!c.signal.aborted){setCaps(d);setLoadError("");}}).catch(e=>{if(!c.signal.aborted)setLoadError(errorText(e));});
    return()=>c.abort();
  },[api,prefix,refresh]);
  useEffect(()=>{
    const c=new AbortController();let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{
      try{const d=await api(prefix,{signal:c.signal});if(!c.signal.aborted){setBoxes(Array.isArray(d.data)?d.data:[]);setLoaded(true);setLoadError("");}}
      catch(e){if(!c.signal.aborted){setLoadError(errorText(e));setLoaded(true);}}
      if(!c.signal.aborted)timer=setTimeout(()=>void poll(),4000);
    };
    void poll();return()=>{c.abort();clearTimeout(timer);};
  },[api,prefix,refresh]);
  const current=boxes.find(b=>b.id===detailId);
  const selected=caps?.sizes.find(s=>key(s)===size);
  const owner=caps?.workspace_id||workspace?.id||userId;
  const available=caps?.provisioning_enabled===true;
  const canManage=caps?.can_manage??(!workspace||["owner","admin"].includes(workspace.role));
  const begin=(preset?:{runtime:string;model:string})=>{setError("");setRuntime(preset?.runtime||"");setModel(preset?.model||"");setReport(null);setSize("");setIdle(15);setStep(preset?2:1);setView("create");};
  const open=(b:Box)=>{setDetailId(b.id);setInput(initialInput(b));setOutput("");setTestError("");setConfirmDelete(false);setError("");setTab("connect");setView(ready(b)||["failed","deleting"].includes(phase(b))?"detail":"progress");};
  const back=()=>{setError("");setView("home");};
  const category=(b:Box)=>ready(b)?"ready":["failed","recovering","review"].includes(phase(b))?"attention":"progress";
  const counts={all:boxes.length,ready:boxes.filter(b=>category(b)==="ready").length,progress:boxes.filter(b=>category(b)==="progress").length,attention:boxes.filter(b=>category(b)==="attention").length};
  const filtered=boxes.filter(b=>(statusFilter==="all"||category(b)===statusFilter)&&`${b.model_id} ${b.runtime} ${labels[phase(b)]||phase(b)}`.toLowerCase().includes(search.trim().toLowerCase()));
  const startingRate=caps?.sizes.length?Math.min(...caps.sizes.map(s=>Number(s.usd_per_hour))):null;
  const starterAvailable=available&&caps?.runtimes.some(r=>r.id==="sentence-transformers"&&r.guest_implemented);
  const controller=()=>{action.current?.abort();const c=new AbortController();action.current=c;return c;};
  const setRuntimeNext=(r:string)=>{setRuntime(r);setModel("");setReport(null);setError("");setStep(2);};
  async function check(){
    if(busy||!model.trim()||!runtime)return;
    const c=controller();setBusy(true);setError("");setReport(null);
    try{
      // Inspect at the largest supported size first, then recommend a fitting
      // configuration. The selected size is checked again on actual creation.
      const largest=caps?.sizes.slice().sort((a,b)=>b.ram_gib-a.ram_gib||b.vcpus-a.vcpus)[0];
      if(!largest)throw new Error("Compute configurations unavailable.");
      const d:Report=await api(prefix+"/compatibility",{method:"POST",signal:c.signal,body:JSON.stringify({model_id:model.trim(),runtime,vcpus:largest.vcpus,ram_gib:largest.ram_gib,keep_alive_seconds:idle})});
      if(c.signal.aborted)return;
      setReport(d);
      if(d.compatible){setSize(key(d.recommended_size||largest));setStep(3);}
    }catch(e){if(!c.signal.aborted)setError(errorText(e));}
    finally{if(!c.signal.aborted)setBusy(false);}
  }
  async function deploy(){
    if(busy||!selected||!report?.compatible||!report.provisionable||!available)return;
    const c=controller();setBusy(true);setError("");
    try{const d:Box=await api(prefix,{method:"POST",signal:c.signal,body:JSON.stringify({model_id:model.trim(),runtime,vcpus:selected.vcpus,ram_gib:selected.ram_gib,keep_alive_seconds:idle})});
      if(!c.signal.aborted){setBoxes(prev=>[d,...prev.filter(b=>b.id!==d.id)]);setStatusFilter("all");setSearch("");open(d);setView("progress");setRefresh(n=>n+1);}
    }catch(e){if(!c.signal.aborted)setError(errorText(e));}
    finally{if(!c.signal.aborted)setBusy(false);}
  }
  async function attachMedia(b:Box,file:File){
    setTestError("");
    if(file.size>2*1024*1024){setTestError("File exceeds 2 MiB.");return;}
    try{
      const bytes=new Uint8Array(await file.arrayBuffer());
      let raw="";for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
      const media=imageTask(b)?"image_base64":"audio_base64";
      setInput(prev=>{let data:Record<string,unknown>;try{data=body(b,prev);}catch{data=exampleBody(b,sample(b));}return JSON.stringify({...data,[media]:btoa(raw)},null,2);});
    }catch(e){setTestError(errorText(e));}
  }
  async function test(b:Box){
    if(testing||!ready(b)||!input.trim())return;
    const c=controller();setTesting(true);setOutput("");setTestError("");
    try{const payload=body(b,input);if(payload.image_base64==="BASE64_IMAGE"||payload.audio_base64==="BASE64_WAV")throw new Error("Upload a media file first.");const d=await api(endpoint(b,owner),{method:"POST",signal:c.signal,body:JSON.stringify(payload)});if(!c.signal.aborted){setOutput(JSON.stringify(d,null,2));setRefresh(n=>n+1);}}
    catch(e){if(!c.signal.aborted)setTestError(errorText(e));}
    finally{if(!c.signal.aborted)setTesting(false);}
  }
  async function remove(b:Box){
    if(deleting)return;const c=controller();setDeleting(true);setError("");
    try{await api(prefix+"/"+encodeURIComponent(b.id),{method:"DELETE",signal:c.signal});if(!c.signal.aborted){setConfirmDelete(false);setView("home");setRefresh(n=>n+1);}}
    catch(e){if(!c.signal.aborted)setError(errorText(e));}
    finally{if(!c.signal.aborted)setDeleting(false);}
  }
  const alert=error&&<div role="alert" className={styles.error}>{error}</div>;
  const chosen=runtimes[runtime];
  return <div className={`${panel.panel} ${panel.active} ${ui.panel} ${styles.root}`}>
    <section className={`${panel.card} ${panel.wide}`}>
      <div className={ui.header}><div className={ui.intro}><h1 className={panel.heading}>Sparkboxes</h1><p>Workspace: {workspace?.name||"Personal"} · Serverless CPU inference</p><p>Host your own public open-weight model, with a dedicated endpoint and no server to manage. Pay for active compute, not the time your model spends asleep.</p></div><button type="button" onClick={()=>setRefresh(n=>n+1)}>Refresh</button></div>
      <div role="tablist" aria-label="Sparkbox tools" className={ui.tabs}>
        {(["deployments","pricing"] as const).map((name,index)=><button key={name} type="button" role="tab" id={"sparkbox-tab-"+name} aria-controls={"sparkbox-panel-"+name} aria-selected={section===name} disabled={busy||testing||deleting} tabIndex={section===name?0:-1} onClick={()=>{setSection(name);back();}} onKeyDown={e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();const next=e.key==="Home"?"deployments":e.key==="End"?"pricing":index===0?"pricing":"deployments";setSection(next);back();document.getElementById("sparkbox-tab-"+next)?.focus();}}}>{name==="deployments"?"Deployments":"Pricing"}</button>)}
      </div>
    </section>
    <div role="tabpanel" id="sparkbox-panel-deployments" aria-labelledby="sparkbox-tab-deployments" hidden={section!=="deployments"} className={ui.tabPanel}>
    {(view==="home"||view==="create")&&<>
      <section className={`${panel.card} ${panel.wide}`}>
        <div className={styles.overviewHeader}>
          <div className={styles.overviewIntro}><span className={styles.eyebrow}>On-demand model hosting</span><h2>Deploy a model. Call it whenever you need it.</h2><p>A Sparkbox is a dedicated CPU environment for your model. InferencePort prepares the runtime, loads the model and gives you an authenticated API endpoint. Your model wakes on demand and hibernates after its keep-alive window.</p></div>
          <div className={styles.costSummary}><span>Sleeping compute</span><strong>$0<span> / hour</span></strong><span>Active compute {startingRate!==null?<>from <b>{money(startingRate)}/h</b></>:"priced by CPU and memory"}</span><button type="button" className={ui.link} onClick={()=>setSection("pricing")}>View compute pricing</button></div>
        </div>
        <div className={styles.lifecycleOverview} aria-label="How Sparkboxes work">
          {[
            {number:"01",title:"Configure & build",desc:"Choose a runtime, Hugging Face model and compute size. We prepare your endpoint."},
            {number:"02",title:"Send a request",desc:"Call your dedicated endpoint using a workspace API key. The model wakes automatically."},
            {number:"03",title:"Return to sleep",desc:"After the keep-alive window, compute hibernates until the next request."}
          ].map(item=><div key={item.number}><span className={styles.lifecycleNumber}>{item.number}</span><div><h3>{item.title}</h3><p>{item.desc}</p></div></div>)}
        </div>
      </section>
      <section className={`${panel.card} ${panel.wide}`}>
      <div className={ui.sectionHeading}><div><h2 className={panel.heading}>Your Sparkboxes</h2><p>Manage model endpoints, runtime configuration and deployment status.</p></div>{canManage&&<button className={ui.primaryAction} disabled={!available} onClick={()=>begin()}>Create Sparkbox</button>}</div>
      {loadError&&<div className={styles.error} role="alert">{loadError} <button onClick={()=>setRefresh(n=>n+1)}>Retry</button></div>}
      {!loaded&&!loadError&&<LoadingState label="Loading Sparkboxes" compact/>}
      {loaded&&!loadError&&<>
        <div className={styles.summaryGrid} aria-label="Deployment status filters">
          {([{id:"all",label:"Deployments"},{id:"ready",label:"Ready"},{id:"progress",label:"In progress"},{id:"attention",label:"Needs attention"}] as const).map(item=><button type="button" key={item.id} className={styles.summaryItem} aria-pressed={statusFilter===item.id} onClick={()=>setStatusFilter(item.id)}><span>{item.label}</span><strong>{counts[item.id]}</strong></button>)}
        </div>
        {boxes.length>0?<><div className={styles.toolbar}><label>Search deployments <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by model, runtime or status"/></label><span className={ui.helperText}>{filtered.length} of {boxes.length} deployments</span></div>
        <div className={ui.tableScroll} tabIndex={0}><table className={`${ui.bucketTable} ${styles.deploymentTable}`}><thead><tr><th>Model</th><th>Runtime / compute</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {filtered.length===0&&<tr><td colSpan={4} className={ui.empty}>No deployments match these filters. <button type="button" className={ui.link} onClick={()=>{setSearch("");setStatusFilter("all");}}>Clear filters</button></td></tr>}
          {filtered.map(b=><tr key={b.id}><td data-label="Model"><button className={ui.bucketName} onClick={()=>open(b)}>{b.model_id}</button><span className={styles.cellDetail}>{b.pipeline.replaceAll("-"," ")}</span></td><td data-label="Runtime / compute">{runtimes[b.runtime]?.name||b.runtime}<span className={styles.cellDetail}>{b.vcpus} vCPU · {b.ram_gib} GiB RAM</span></td><td data-label="Status"><Status box={b}/><span className={styles.cellDetail}>{b.status_message||""}</span></td><td data-label="Actions" className={ui.actionCell}><button onClick={()=>open(b)}>{ready(b)?"Connect":category(b)==="progress"?"View progress":"Details"}</button>{ready(b)&&<><Copy value={base+endpoint(b,owner)} label="Copy URL"/><button onClick={()=>{open(b);setTab("test");}}>Test</button></>}</td></tr>)}
        </tbody></table></div></>:<div className={styles.emptyDeployment}><Icon name="cube" size={32}/><div><h3>No Sparkboxes yet.</h3><p>{canManage?"Create a deployment with your own model, or start with the example below.":"An owner or admin can deploy a model in this workspace."}</p></div>{starterAvailable&&<button type="button" onClick={()=>begin({runtime:"sentence-transformers",model:"BAAI/bge-small-en-v1.5"})}>Try an embedding model</button>}</div>}
      </>}
      {caps&&!available&&<p className={ui.helperText}>{canManage?"New deployments are currently unavailable.":"Workspace owners and admins can create Sparkboxes."}</p>}
    </section>
    <section className={`${panel.card} ${panel.wide}`}>
      <div className={ui.intro}><h2 className={panel.heading}>Choose the right runtime</h2><p>Start with your model format and task. Compatibility and memory are checked before deployment.</p></div>
      <div className={styles.runtimeOverview}>
        {Object.entries(runtimes).map(([id,r])=><div key={id} className={styles.runtimeOverviewCard}><div className={styles.runtimeOverviewTop}><span className={styles.runtimeMark} aria-hidden="true">{r.mark}</span><span className={styles.format}>{r.format}</span></div><h3>{r.name}</h3><p>{r.description}</p>{canManage&&<button type="button" disabled={!available||!caps?.runtimes.some(rt=>rt.id===id&&rt.guest_implemented)} onClick={()=>begin({runtime:id,model:""})}>Use runtime <span aria-hidden="true">→</span></button>}</div>)}
      </div>
      <details className={ui.connectionHelp}><summary>Before deploying: billing, model requirements and access</summary><ul><li>Use a public Hugging Face repository with supported weights and a CPU-compatible task. Private or gated models and custom model code are not supported.</li><li>Initialization, wake-up, inference and keep-alive consume paid credits. Sleeping compute is free; memory estimates are not performance guarantees.</li><li>Use the API key for this workspace. Organization owners and admins manage deployments; authorized members can call their endpoints within spending limits.</li><li>Full-memory hibernation may retain request data in snapshots.</li></ul></details>
    </section>
    </>}
    {view==="create"&&<BucketDialog title="Create Sparkbox" description="Deploy a model in this workspace." busy={busy} onClose={back}>
      <div className={styles.wizard}>
      <ol className={styles.steps} aria-label="Creation steps">{["Runtime","Model","Compute","Deploy"].map((name,index)=><li key={name} aria-current={step===index+1?"step":undefined} data-done={step>index+1}><span>{step>index+1?"✓":index+1}</span>{name}</li>)}</ol>
      {step>1&&<div className={styles.topline}><button type="button" className={styles.back} disabled={busy} onClick={()=>{setStep(s=>s-1);setError("");}}>‹ Back</button><span>Step {step} of 4</span></div>}
      {alert}
      {step===1&&<><header className={styles.wizardHeading}><h1>Choose a runtime</h1><p>Select the framework you want to use for inference.</p></header><div className={styles.runtimeGrid}>{Object.entries(runtimes).filter(([id])=>caps?.runtimes.some(r=>r.id===id&&r.guest_implemented)).map(([id,r])=><button key={id} className={styles.runtimeCard} onClick={()=>setRuntimeNext(id)}><span className={styles.runtimeTop}><span className={styles.runtimeMark} aria-hidden="true">{r.mark}</span><span className={styles.format}>{r.format}</span></span><span className={styles.runtimeTitle}>{r.name}</span><span className={styles.runtimeDescription}>{r.description}</span><span className={styles.runtimeFoot}><span>{id==="llama.cpp"?"Chat · Embeddings":id==="sentence-transformers"?"Embeddings":id==="onnx"?"Embeddings · Classification":"Chat · Text processing"}</span><b aria-hidden="true">→</b></span></button>)}</div></>}
      {step===2&&<div className={styles.narrow}><header className={styles.wizardHeading}><span className={styles.selection}>{chosen?.name}</span><h1>Choose your model</h1><p>Paste a public Hugging Face repository ID. We'll check if the model works with {chosen?.name}.</p></header><form className={styles.form} onSubmit={e=>{e.preventDefault();void check();}}><label htmlFor="sb-model">Hugging Face model ID</label><input id="sb-model" autoFocus required maxLength={193} value={model} disabled={busy} placeholder="organization/model-name" onChange={e=>{setModel(e.target.value);setReport(null);setError("");}}/>{runtime==="sentence-transformers"&&<button type="button" className={styles.example} disabled={busy} onClick={()=>setModel("BAAI/bge-small-en-v1.5")}>Try BAAI/bge-small-en-v1.5</button>}{report&&!report.compatible&&<div className={styles.error} role="alert">{report.issues.map((s,i)=><p key={i}>{s}</p>)}</div>}<button className={styles.primary} disabled={busy||!model.trim()}>{busy?"Checking compatibility…":"Check model"}</button></form><p className={styles.muted}>Public models only. You are responsible for following the model's license.</p></div>}
      {step===3&&report&&<><header className={styles.wizardHeading}><span className={styles.verified}>✓ Model compatible</span><h1>Choose a size</h1><p>{model} · {chosen?.name}{report.estimated_weight_bytes!=null?" · "+(report.estimated_weight_bytes/1048576).toFixed(0)+" MiB weights":""}</p></header><div className={styles.sizeGrid}>{caps?.sizes.map(s=>{const fit=report.compatible_sizes?.some(x=>key(x)===key(s))??true;const rec=report.recommended_size&&key(report.recommended_size)===key(s);return <button className={styles.sizeCard} key={key(s)} aria-pressed={size===key(s)} data-selected={size===key(s)} disabled={!fit||busy} onClick={()=>setSize(key(s))}><span className={styles.sizeHead}>{rec?<span className={styles.recommended}>Recommended</span>:<span>{fit?"CPU instance":"Insufficient RAM"}</span>}<i/></span><h2>{s.vcpus} vCPU</h2><strong>{s.ram_gib} GiB RAM</strong><span className={styles.sizePrice}>{money(s.usd_per_hour)}<small> / active hour</small></span></button>;})}</div><div className={styles.deployBar}><div><strong>{selected?money(selected.usd_per_hour):"—"} / active hour</strong><p>{report.estimated_ram_bytes?"Estimated memory "+(report.estimated_ram_bytes/1073741824).toFixed(1)+" GiB · ":""}$0 while sleeping</p></div><label>Keep-alive <select disabled={busy} value={idle} onChange={e=>setIdle(Number(e.target.value))}>{[0,5,15,30,60,120,300].map(n=><option key={n} value={n}>{n?n+"s":"Immediate"}</option>)}</select></label><button className={styles.primary} disabled={busy||!selected||!report.provisionable||!available} onClick={()=>void deploy()}>{busy?"Creating…":"Deploy Sparkbox"}</button></div><p className={styles.muted}>The recommendation includes runtime overhead and estimated weights. Initialization, wake-up, inference and keep-alive are billable. Memory estimates are not guarantees. Full-memory hibernation may retain request data.</p></>}
      </div>
    </BucketDialog>}
    {view==="progress"&&current&&(()=>{
      const p=phase(current),done=ready(current),failed=p==="failed",deleted=p==="deleting";
      const stages=["Request accepted","Build runtime","Load model","Endpoint ready"];
      const active=done?4:current.template_status==="ready"||p==="initializing"?2:["submitting","building","recovering"].includes(p)?1:0;
      return <section className={`${panel.card} ${panel.wide}`}><nav className={ui.breadcrumb} aria-label="Breadcrumb"><button onClick={back}>Sparkboxes</button><span>/</span><strong>{current.model_id}</strong></nav><div className={styles.progressScreen}><div className={done?styles.completeMark:failed||deleted?styles.stopMark:styles.spinner}>{done?"✓":failed?"!":deleted?"−":""}</div><h1>{done?"Your Sparkbox is ready":failed?"Deployment failed":deleted?"Deleting Sparkbox":"Building your Sparkbox"}</h1><p>{current.model_id} · {runtimes[current.runtime]?.name||current.runtime}</p><div className={styles.progressTrack} role="progressbar" aria-label="Deployment milestones" aria-valuemin={0} aria-valuemax={4} aria-valuenow={done?4:Math.min(3,active+1)}><span style={{width:((done?4:Math.min(3,active+1))/4*100)+"%"}}/></div><div className={styles.milestones}>{stages.map((s,i)=><span key={s} data-done={i<active||done} data-active={i===active&&!done}>{i<active||done?"✓ ":""}{s}</span>)}</div><p role="status" className={styles.progressMessage}>{current.status_message||labels[p]||p}</p>{loadError&&<p role="alert">{loadError}</p>}<small>{done?"Send your first inference request.":"Progress reflects confirmed deployment stages, not an estimated completion time. You can leave this page."}</small><button className={done?styles.primary:styles.secondary} onClick={()=>setView("detail")}>{done?"Open Sparkbox":"View details"}</button></div></section>;
    })()}
    {(view==="detail"||view==="progress")&&!current&&<div className={styles.empty}><p>{loaded?"Deployment no longer available.":"Loading deployment…"}</p><button className={styles.secondary} onClick={back}>Back to Sparkboxes</button></div>}
    {view==="detail"&&current&&<section className={`${panel.card} ${panel.wide}`}>
      <nav className={ui.breadcrumb} aria-label="Breadcrumb"><button disabled={testing||deleting} onClick={back}>Sparkboxes</button><span>/</span><strong>{current.model_id}</strong></nav>
      <header className={styles.heading}><div><h1>{current.model_id}</h1><p>{runtimes[current.runtime]?.name||current.runtime} · {current.vcpus} vCPU · {current.ram_gib} GiB</p></div><Status box={current}/></header>
      <p role="status">{current.status_message||labels[phase(current)]}</p>{alert}{loadError&&<div role="alert" className={styles.error}>{loadError}</div>}
      {!ready(current)&&!["failed","deleting"].includes(phase(current))&&<button className={styles.secondary} onClick={()=>setView("progress")}>View build progress</button>}
      <nav className={ui.tabs} role="tablist" aria-label="Deployment tools">{(["connect","test","settings"] as const).map((t,index,items)=><button key={t} role="tab" id={"sparkbox-detail-tab-"+t} aria-controls={"sparkbox-detail-panel-"+t} aria-selected={tab===t} tabIndex={tab===t?0:-1} onKeyDown={e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();const next=items[e.key==="Home"?0:e.key==="End"?items.length-1:(index+(e.key==="ArrowRight"?1:items.length-1))%items.length];setTab(next);document.getElementById("sparkbox-detail-tab-"+next)?.focus();}}} onClick={()=>setTab(t)}>{t==="connect"?"Connect":t==="test"?"Test inference":"Settings & usage"}</button>)}</nav>
      {tab==="connect"&&<div role="tabpanel" id="sparkbox-detail-panel-connect" aria-labelledby="sparkbox-detail-tab-connect" className={styles.detail}><h2>Dedicated endpoint</h2><p>Use your {workspace?"organization":"personal"} API key. The model ID is optional on this endpoint. {ready(current)?"Your Sparkbox wakes automatically on request.":"Requests become available when the model is ready."}</p><div className={styles.copyRow}><code>{base+endpoint(current,owner)}</code><Copy value={base+endpoint(current,owner)}/></div><div className={styles.codeHeader}><button className={styles.secondary} onClick={()=>setLanguage("curl")}>cURL</button><button className={styles.secondary} onClick={()=>setLanguage("python")}>Python</button><Copy value={integrationCode(current,owner,base,language)}/></div><pre>{integrationCode(current,owner,base,language)}</pre>{(imageTask(current)||audioTask(current))&&<p className={styles.muted}>Replace the media placeholder with the base64-encoded file. The Python example reads the file locally.</p>}<p className={styles.muted}>Standard InferencePort model ID: <code>sparkbox/{current.id}</code></p></div>}
      {tab==="test"&&<div role="tabpanel" id="sparkbox-detail-panel-test" aria-labelledby="sparkbox-detail-tab-test" className={styles.detail}><h2>Test inference</h2><p>Uses your signed-in account and bills {workspace?"workspace":"personal"} paid credits.</p>{(imageTask(current)||audioTask(current))&&<label>Upload {imageTask(current)?"PNG, JPEG or WebP image (max 1 megapixel)":"PCM16 WAV audio (max 20 seconds)"}<input type="file" accept={imageTask(current)?"image/png,image/jpeg,image/webp":".wav,audio/wav"} disabled={testing||!ready(current)} onChange={e=>{const file=e.currentTarget.files?.[0];if(file)void attachMedia(current,file);}}/></label>}{structured(current)&&<p className={styles.muted}>Edit the task-specific JSON fields before running. Media is sent as inline base64, never a remote URL.</p>}<textarea aria-label="Inference input" value={input} onChange={e=>setInput(e.target.value)} rows={structured(current)?9:4} maxLength={structured(current)?3*1024*1024:8192} disabled={testing||!ready(current)}/><button className={styles.primary} disabled={testing||!ready(current)||!input.trim()||(!!workspace&&!["owner","admin","member"].includes(workspace.role))} onClick={()=>void test(current)}>{testing?"Running…":"Run inference"}</button>{testError&&<p role="alert" className={styles.error}>{testError}</p>}{output&&<pre>{output}</pre>}</div>}
      {tab==="settings"&&<div role="tabpanel" id="sparkbox-detail-panel-settings" aria-labelledby="sparkbox-detail-tab-settings" className={styles.detail}><h2>Compute & usage</h2><div className={styles.facts}><span>CPU / RAM</span><strong>{current.vcpus} vCPU / {current.ram_gib} GiB</strong><span>Keep-alive</span><strong>{current.keep_alive_seconds}s</strong><span>Settled compute spend</span><strong>{money(current.compute_credits)}</strong><span>Settled active time</span><strong>{current.active_seconds==null?"—":Number(current.active_seconds).toFixed(1)+"s"}</strong></div>{canManage&&<div className={styles.danger}>{confirmDelete?<><p>Delete this deployment? Provider cleanup and outstanding settlement run automatically.</p><button className={styles.secondary} disabled={deleting} onClick={()=>setConfirmDelete(false)}>Cancel</button><button className={styles.delete} disabled={deleting} onClick={()=>void remove(current)}>Confirm deletion</button></>:<button className={styles.delete} disabled={current.desired_state==="deleted"} onClick={()=>setConfirmDelete(true)}>Delete Sparkbox</button>}</div>}</div>}
    </section>}
    </div>
    <div role="tabpanel" id="sparkbox-panel-pricing" aria-labelledby="sparkbox-tab-pricing" hidden={section!=="pricing"} className={ui.tabPanel}>
      <section className={`${panel.card} ${panel.wide}`}><div className={ui.intro}><h2 className={panel.heading}>Compute pricing</h2><p>Pay for active CPU and memory time. There is no compute charge while a Sparkbox is hibernated.</p></div>
      <div className={ui.tableScroll} tabIndex={0}><table className={ui.bucketTable}><thead><tr><th>CPU</th><th>Memory</th><th>Active hour</th><th>Active second</th></tr></thead><tbody>{caps?.sizes.map(s=><tr key={key(s)}><td data-label="CPU">{s.vcpus} vCPU</td><td data-label="Memory">{s.ram_gib} GiB</td><td data-label="Active hour">{money(s.usd_per_hour)}</td><td data-label="Active second">${Number(s.usd_per_second).toFixed(7)}</td></tr>)}</tbody></table></div>
      {!caps&&<p className={ui.helperText}>Compute pricing is currently unavailable. Refresh to retry.</p>}<p className={ui.helperText}>Initialization, inference and keep-alive consume paid credits. Charges reflect confirmed provider compute time. Full-memory snapshots may retain request data.</p></section>
    </div>
  </div>;
}
export default function SparkboxesPanel({session,apiBase,workspace=null}:{session:any;apiBase:string;workspace?:Workspace}){
  if(!session?.access_token)return <p>Sign in to manage Sparkboxes.</p>;
  return <WorkspacePanel key={(workspace?.id||session.user?.id||"personal")+"|"+apiBase} token={session.access_token} apiBase={apiBase} workspace={workspace} userId={session.user?.id||""}/>;
}
