"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./SparkboxesPanel.module.css";

type Size = { vcpus: number; ram_gib: number; usd_per_second: string; usd_per_hour: string };
type Runtime = { id: string; pipelines: string[]; guest_implemented: boolean };
type Capabilities = { sizes: Size[]; runtimes: Runtime[]; provisioning_enabled: boolean; management_enabled?: boolean; runtime_enabled?: boolean };
type Box = { id: string; model_id: string; runtime: string; pipeline: string; vcpus: number; ram_gib: number; keep_alive_seconds: number; state: string; desired_state?: string; phase?: string; status_message?: string; ready?: boolean; created_at?: string; updated_at?: string; revision?: string; compute_credits?: number|string; active_seconds?: number|string; template_status?: string; build_submitted?: boolean; sandbox_created?: boolean };
type Report = {
  compatible: boolean; provisionable: boolean; issues: string[]; warnings: string[];
  manifest: { model_id: string; revision: string | null; runtime: string | null; pipeline: string | null };
  license: string | null; estimated_weight_bytes: number | null;
  usd_per_active_hour: string; usd_per_active_second: string;
};
type View = "home" | "create" | "detail";
const RUNTIME_NAMES: Record<string,string> = {"sentence-transformers":"Sentence Transformers","transformers":"Hugging Face Transformers","onnx":"ONNX Runtime","llama.cpp":"llama.cpp"};
const PHASES: Record<string,string> = {queued:"Queued",submitting:"Preparing runtime",building:"Building runtime",initializing:"Loading model",ready:"Ready · sleeping",running:"Active",resuming:"Waking up",pausing:"Going to sleep",recovering:"Checking deployment",review:"Needs verification",failed:"Failed",deleting:"Deleting",hibernated:"Ready · sleeping",active:"Active",preparing:"Loading model"};
function phase(b:Box){return b.desired_state==="deleted"?"deleting":b.phase || (({hibernated:"ready",active:"running",preparing:"initializing",review:"recovering"} as Record<string,string>)[b.state] || b.state);}
function ready(b:Box){return b.desired_state!=="deleted" && (b.ready ?? ["hibernated","active"].includes(b.state));}
function endpoint(b:Box){return ["feature-extraction","sentence-similarity"].includes(b.pipeline)?"/v1/embeddings":b.pipeline==="text-generation"?"/v1/chat/completions":"/v1/sparkboxes/"+encodeURIComponent(b.id)+"/predict";}
function taskName(b:Box){return endpoint(b)==="/v1/embeddings"?"Embeddings":endpoint(b)==="/v1/chat/completions"?"Chat generation":b.pipeline.replaceAll("-"," ");}
function inputExample(b:Box){return endpoint(b)==="/v1/embeddings"?"Semantic search with my own model":endpoint(b)==="/v1/chat/completions"?"Explain what an embedding is in one sentence.":"This product is easy to use.";}
function requestBody(b:Box,input:string){const model="sparkbox/"+b.id;return endpoint(b)==="/v1/embeddings"?{model,input}:endpoint(b)==="/v1/chat/completions"?{model,messages:[{role:"user",content:input}],max_tokens:64,stream:false}:{input};}
function dollars(n:number|string|undefined,places=4){return n==null?"—":"$"+Number(n).toFixed(places);}
function errorMessage(e:unknown){return e instanceof Error?e.message:"Request failed. Please try again.";}
function Status({box}:{box:Box}){const p=phase(box);return <span className={styles.status} data-phase={p}><i/>{PHASES[p]||p}</span>;}

function CopyCode({code}:{code:string}){
  const [copied,setCopied]=useState(false);
  return <div className={styles.codeWrap}><div className={styles.codeHeader}><span>Request example</span><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(code);setCopied(true);}catch{setCopied(false);}}}>{copied?"Copied":"Copy"}</button></div><pre>{code}</pre></div>;
}

function SparkboxWorkspace({token,apiBase}:{token:string;apiBase:string}){
  const base=apiBase.replace(/\/$/,"");
  const [caps,setCaps]=useState<Capabilities|null>(null);
  const [boxes,setBoxes]=useState<Box[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [loadError,setLoadError]=useState("");
  const [capsError,setCapsError]=useState("");
  const [refresh,setRefresh]=useState(0);
  const [view,setView]=useState<View>("home");
  const [detailId,setDetailId]=useState("");
  const [step,setStep]=useState(1);
  const [model,setModel]=useState("");
  const [runtime,setRuntime]=useState("auto");
  const [size,setSize]=useState("2:4");
  const [idle,setIdle]=useState(15);
  const [report,setReport]=useState<Report|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [acting,setActing]=useState(false);
  const [deleteConfirm,setDeleteConfirm]=useState(false);
  const [testInput,setTestInput]=useState("");
  const [testOutput,setTestOutput]=useState("");
  const [testError,setTestError]=useState("");
  const [testing,setTesting]=useState(false);
  const [language,setLanguage]=useState<"curl"|"python">("curl");
  const actionRef=useRef<AbortController|null>(null);
  useEffect(()=>()=>actionRef.current?.abort(),[]);
  const api=useCallback(async(path:string,opts:RequestInit={})=>{
    const r=await fetch(base+path,{...opts,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",...opts.headers}});
    const data=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(typeof data.detail==="string"?data.detail:"Request failed ("+r.status+").");
    return data;
  },[base,token]);
  useEffect(()=>{
    const c=new AbortController();
    api("/v1/sparkboxes/capabilities",{signal:c.signal}).then(data=>{if(!c.signal.aborted){setCaps(data);setCapsError("");}}).catch(e=>{if(!c.signal.aborted)setCapsError(errorMessage(e));});
    return()=>c.abort();
  },[api,refresh]);
  useEffect(()=>{
    if(!caps?.management_enabled){if(caps)setLoaded(true);return;}
    const c=new AbortController();let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{
      try{const data=await api("/v1/sparkboxes",{signal:c.signal});if(!c.signal.aborted){setBoxes(Array.isArray(data.data)?data.data:[]);setLoaded(true);setLoadError("");}}
      catch(e){if(!c.signal.aborted){setLoadError(errorMessage(e));setLoaded(true);}}
      if(!c.signal.aborted)timer=setTimeout(()=>void poll(),5000);
    };
    void poll();return()=>{c.abort();clearTimeout(timer);};
  },[api,caps?.management_enabled,refresh]);
  const current=boxes.find(b=>b.id===detailId);
  const selected=caps?.sizes.find(s=>s.vcpus+":"+s.ram_gib===size);
  const spec=()=>({model_id:model.trim(),runtime,vcpus:selected?.vcpus,ram_gib:selected?.ram_gib,keep_alive_seconds:idle});
  const openCreate=(preset="")=>{setError("");setModel(preset);setRuntime("auto");setSize("2:4");setIdle(15);setReport(null);setStep(1);setView("create");};
  const openDetail=(b:Box)=>{setDetailId(b.id);setTestInput(inputExample(b));setTestOutput("");setTestError("");setDeleteConfirm(false);setError("");setView("detail");};
  const back=()=>{actionRef.current?.abort();setError("");setBusy(false);setDeleteConfirm(false);setView("home");};
  const startAction=()=>{actionRef.current?.abort();const c=new AbortController();actionRef.current=c;return c;};
  async function inspect(){
    if(!selected||!model.trim()||busy)return;
    const c=startAction();setBusy(true);setError("");setReport(null);
    try{const data=await api("/v1/sparkboxes/compatibility",{method:"POST",signal:c.signal,body:JSON.stringify(spec())});if(!c.signal.aborted){setReport(data);setStep(3);}}
    catch(e){if(!c.signal.aborted)setError(errorMessage(e));}
    finally{if(!c.signal.aborted)setBusy(false);}
  }
  async function deploy(){
    if(!report?.compatible||!report.provisionable||acting||!caps?.provisioning_enabled)return;
    const c=startAction();setActing(true);setError("");
    try{const data:Box=await api("/v1/sparkboxes",{method:"POST",signal:c.signal,body:JSON.stringify(spec())});if(!c.signal.aborted){setBoxes(prev=>[data,...prev.filter(b=>b.id!==data.id)]);openDetail(data);setRefresh(n=>n+1);}}
    catch(e){if(!c.signal.aborted)setError(errorMessage(e));}
    finally{if(!c.signal.aborted)setActing(false);}
  }
  async function remove(b:Box){
    if(acting)return;const c=startAction();setActing(true);setError("");
    try{await api("/v1/sparkboxes/"+encodeURIComponent(b.id),{method:"DELETE",signal:c.signal});if(!c.signal.aborted){setBoxes(prev=>prev.map(x=>x.id===b.id?{...x,desired_state:"deleted"}:x));setDeleteConfirm(false);setRefresh(n=>n+1);}}
    catch(e){if(!c.signal.aborted)setError(errorMessage(e));}
    finally{if(!c.signal.aborted)setActing(false);}
  }
  async function run(b:Box){
    if(testing||!testInput.trim()||!ready(b))return;
    const c=startAction();setTesting(true);setTestError("");setTestOutput("");
    try{const data=await api(endpoint(b),{method:"POST",signal:c.signal,body:JSON.stringify(requestBody(b,testInput))});if(!c.signal.aborted){setTestOutput(JSON.stringify(data,null,2));setRefresh(n=>n+1);}}
    catch(e){if(!c.signal.aborted)setTestError(errorMessage(e));}
    finally{if(!c.signal.aborted)setTesting(false);}
  }
  const available=caps?.provisioning_enabled===true;
  const alert=error&&<div role="alert" className={styles.error}>{error}</div>;
  const pricing=(s:Size|undefined)=><><div className={styles.price}>{dollars(s?.usd_per_hour)}<small> / active hour</small></div><div className={styles.facts}><span>Sleeping compute</span><strong>$0 / hour</strong><span>{idle}s keep-alive per isolated request</span><strong>{dollars(Number(s?.usd_per_second||0)*idle,6)}</strong></div><p>Initialization, waking up, inference and keep-alive use paid credits. Sleeping compute is not billed. Actual charges depend on provider-confirmed active time.</p></>;
  return <section className={styles.root}>
    {view==="home"&&<>
      <header className={styles.heading}><div><div className={styles.kicker}>Infrastructure</div><h1>Sparkboxes</h1><p>Serverless CPU inference for your own Hugging Face models.</p></div><button className={styles.primary} disabled={!available} onClick={()=>openCreate()}>＋ Create Sparkbox</button></header>
      <div className={styles.intro}><div><span className={styles.kicker}>Your model. Your endpoint.</span><h2>Deploy once. Pay when it runs.</h2><p>A Sparkbox is a dedicated CPU environment for an open-weight model. InferencePort prepares the runtime, loads your model, and puts it to sleep between requests. Call it with your InferencePort API key; it wakes automatically.</p></div><div className={styles.cycle}><div><b>01</b><span><strong>Deploy</strong><small>Choose a model and CPU size.</small></span></div><div><b>02</b><span><strong>Call</strong><small>Send a request to your model ID.</small></span></div><div><b>03</b><span><strong>Sleep</strong><small>No active compute charges while paused.</small></span></div></div></div>
      {capsError&&<div role="alert" className={styles.error}>{capsError} <button onClick={()=>setRefresh(n=>n+1)}>Retry</button></div>}
      {caps&&!available&&<div role="status" className={styles.notice}>New deployments are unavailable right now. Existing deployments can still be viewed.</div>}
      <section className={styles.section}><div className={styles.heading}><div><h2>Your Sparkboxes <small>{loaded?"("+boxes.length+")":""}</small></h2><p>Manage deployments, see progress and get integration code.</p></div><button className={styles.secondary} onClick={()=>setRefresh(n=>n+1)}>Refresh</button></div>
        {loadError&&<div role="alert" className={styles.error}>{loadError}</div>}
        {!loaded&&!loadError&&<p role="status">Loading your Sparkboxes…</p>}
        {loaded&&!boxes.length&&!loadError&&<div className={styles.empty}><h3>No Sparkboxes yet</h3><p>Create your first model endpoint. We recommend a small embedding model for getting started.</p><button className={styles.primary} disabled={!available} onClick={()=>openCreate("BAAI/bge-small-en-v1.5")}>Deploy BGE Small</button></div>}
        {boxes.length>0&&<div className={styles.table}>{boxes.map(b=><button key={b.id} className={styles.boxRow} onClick={()=>openDetail(b)}><div className={styles.modelIcon}>{taskName(b)==="Embeddings"?"E":"S"}</div><div className={styles.boxName}><strong>{b.model_id}</strong><small>{taskName(b)} · {b.vcpus} vCPU · {b.ram_gib} GiB</small><span>{b.status_message||"Open for deployment details"}</span></div><Status box={b}/><span className={styles.chevron}>›</span></button>)}</div>}
      </section>
      <section className={styles.section}><h2>What can I deploy?</h2><div className={styles.usecases}><article><h3>Embeddings</h3><p>Power semantic search and retrieval with models like BGE Small.</p><button onClick={()=>openCreate("BAAI/bge-small-en-v1.5")} disabled={!available}>Try BGE Small →</button></article><article><h3>Text processing</h3><p>Run supported classifiers, token classifiers, fill-mask and translation models.</p><button onClick={()=>openCreate()} disabled={!available}>Choose a model →</button></article><article><h3>Small language models</h3><p>Host compatible CPU-friendly text-generation models with non-streaming chat.</p><button onClick={()=>openCreate()} disabled={!available}>Choose a model →</button></article></div><p className={styles.muted}>Public models with supported licenses and weights only. Full-memory hibernation may retain request data in snapshots. Organization accounts and monthly-capped keys are not yet supported.</p></section>
    </>}
    {view==="create"&&<>
      <button className={styles.back} disabled={acting} onClick={back}>‹ All Sparkboxes</button>
      <header className={styles.heading}><div><h1>Create a Sparkbox</h1><p>Configure a model endpoint without managing a server.</p></div></header>
      <div className={styles.steps}>{["Choose model","Configure compute","Review & deploy"].map((s,i)=><div key={s} data-current={step===i+1} data-done={step>i+1}><b>{i+1}</b>{s}</div>)}</div>
      {alert}
      <div className={styles.columns}><div className={styles.panel}>
        {step===1&&<><h2>Choose your model</h2><p>Enter the repository ID of a public Hugging Face model. We check the license, supported task and weight format.</p><label htmlFor="sb-model">Hugging Face model ID</label><input id="sb-model" value={model} maxLength={193} placeholder="organization/model-name" onChange={e=>setModel(e.target.value)}/><button className={styles.preset} onClick={()=>setModel("BAAI/bge-small-en-v1.5")}><strong>BAAI/bge-small-en-v1.5</strong><span>Recommended first model · 384-dimensional text embeddings</span></button><label htmlFor="sb-runtime">Inference runtime</label><select id="sb-runtime" value={runtime} onChange={e=>setRuntime(e.target.value)}><option value="auto">Auto — choose a compatible runtime</option>{caps?.runtimes.filter(r=>r.guest_implemented).map(r=><option key={r.id} value={r.id}>{RUNTIME_NAMES[r.id]||r.id}</option>)}</select><p className={styles.muted}>Automatic selection is recommended unless you know your model's required format.</p><button className={styles.primary} disabled={!model.trim()||!caps} onClick={()=>setStep(2)}>Continue to compute</button></>}
        {step===2&&<><h2>Configure compute</h2><p>More CPU and memory can help with larger models. You only pay for active compute time.</p><fieldset><legend>CPU and memory</legend><div className={styles.sizes}>{caps?.sizes.map(s=>{const id=s.vcpus+":"+s.ram_gib;return <label key={id} className={styles.size} data-selected={id===size}><input type="radio" name="sb-size" disabled={busy} checked={id===size} onChange={()=>setSize(id)}/><span><strong>{s.vcpus} vCPU · {s.ram_gib} GiB</strong><small>{dollars(s.usd_per_hour)}/h active</small></span></label>;})}</div></fieldset><label htmlFor="sb-idle">Keep-alive after each request</label><select id="sb-idle" disabled={busy} value={idle} onChange={e=>setIdle(Number(e.target.value))}>{[0,5,15,30,60,120,300].map(n=><option key={n} value={n}>{n===0?"Sleep as soon as possible":n+" seconds"}</option>)}</select><p className={styles.muted}>A longer window keeps the model warm for the next request but increases active compute charges.</p><div className={styles.actions}><button className={styles.secondary} disabled={busy} onClick={()=>setStep(1)}>Back</button><button className={styles.primary} disabled={busy||!selected} onClick={()=>void inspect()}>{busy?"Checking compatibility…":"Review configuration"}</button></div></>}
        {step===3&&report&&<><h2>{report.compatible?"Review your deployment":"Configuration needs changes"}</h2><div className={report.compatible?styles.success:styles.error}>{report.compatible?"Compatibility checks passed. Actual runtime readiness is checked during deployment.":"This model cannot be deployed with the selected configuration."}</div><div className={styles.facts}><span>Model</span><strong>{report.manifest.model_id}</strong><span>Runtime</span><strong>{RUNTIME_NAMES[report.manifest.runtime||""]||report.manifest.runtime||"Unknown"}</strong><span>Task</span><strong>{report.manifest.pipeline||"Unknown"}</strong><span>License</span><strong>{report.license||"Unknown"}</strong><span>Estimated weights</span><strong>{report.estimated_weight_bytes==null?"Unknown":(report.estimated_weight_bytes/1048576).toFixed(1)+" MiB"}</strong><span>Compute</span><strong>{selected?.vcpus} vCPU · {selected?.ram_gib} GiB</strong></div>{report.issues.map((v,i)=><p className={styles.error} key={i}>{v}</p>)}{report.warnings.map((v,i)=><p className={styles.muted} key={i}>{v}</p>)}<p>Creating the Sparkbox starts provisioning automatically. Initialization and active requests are billed to paid credits. Full-memory snapshots may retain request data.</p><div className={styles.actions}><button className={styles.secondary} disabled={acting} onClick={()=>setStep(2)}>Back</button><button className={styles.primary} disabled={acting||!report.compatible||!report.provisionable||!available} onClick={()=>void deploy()}>{acting?"Creating…":"Deploy Sparkbox"}</button></div></>}
      </div><aside className={styles.panel}><h2>Estimated pricing</h2>{pricing(selected)}<div className={styles.divider}/><h3>What happens next?</h3><p>We build a runtime image, download the model weights, initialize the sandbox and put it to sleep. Once ready, your endpoint is available on the InferencePort API.</p></aside></div>
    </>}
    {view==="detail"&&<>
      <button className={styles.back} disabled={acting||testing} onClick={back}>‹ All Sparkboxes</button>
      {!current?<div className={styles.panel}><h2>{loaded?"Deployment no longer available":"Loading deployment…"}</h2><button className={styles.secondary} onClick={back}>Return to Sparkboxes</button></div>:<>
      <header className={styles.heading}><div><div className={styles.kicker}>Sparkbox / {taskName(current)}</div><h1>{current.model_id}</h1><p>{RUNTIME_NAMES[current.runtime]||current.runtime} · {current.vcpus} vCPU · {current.ram_gib} GiB · {current.keep_alive_seconds}s keep-alive</p></div><Status box={current}/></header>
      {alert}{loadError&&<div role="alert" className={styles.error}>Status refresh failed: {loadError}</div>}
      <div className={styles.panel}><div className={styles.heading}><div><h2>Deployment status</h2><p role="status">{current.status_message||PHASES[phase(current)]||current.state}</p></div><button className={styles.secondary} onClick={()=>setRefresh(n=>n+1)}>Refresh</button></div>
        <div className={styles.timeline}>{[{name:"Request accepted",done:true},{name:"Runtime image",done:current.template_status==="ready"||ready(current),active:["submitting","building","recovering"].includes(phase(current))},{name:"Model initialized",done:ready(current)||["resuming","pausing"].includes(phase(current)),active:phase(current)==="initializing"},{name:"Endpoint ready",done:ready(current)||["resuming","pausing"].includes(phase(current)),active:false}].map((s,i)=><div key={s.name} data-done={s.done} data-active={s.active}><b>{s.done?"✓":i+1}</b><span>{s.name}</span></div>)}</div>
        {phase(current)==="recovering"&&<p className={styles.notice}>The provider operation is being checked. Do not create duplicate deployments just to retry an uncertain operation.</p>}
        {phase(current)==="failed"&&<p className={styles.error}>This deployment did not become ready. Review the message above; you can delete it and create a new one when the issue is resolved.</p>}
        <small className={styles.muted}>Status refreshes every 5 seconds. {current.updated_at?"Last deployment update: "+new Date(current.updated_at).toLocaleString():""}</small>
      </div>
      <div className={styles.columns}><div className={styles.panel}><h2>Connect to your Sparkbox</h2><p>{ready(current)?"Use an unrestricted personal InferencePort API key. Your model wakes on the first request and sleeps when idle.":"Your model ID is reserved. Requests will work after the endpoint becomes ready."}</p><label>Model ID</label><div className={styles.copyRow}><code>sparkbox/{current.id}</code><button className={styles.secondary} onClick={()=>void navigator.clipboard.writeText("sparkbox/"+current.id).catch(()=>{})}>Copy</button></div><label>Endpoint</label><code className={styles.endpoint}>POST {base+endpoint(current)}</code><div className={styles.tabs}><button data-active={language==="curl"} onClick={()=>setLanguage("curl")}>cURL</button><button data-active={language==="python"} onClick={()=>setLanguage("python")}>Python</button></div><CopyCode key={language+current.id} code={language==="curl"?"curl -X POST "+JSON.stringify(base+endpoint(current))+" \\\n  -H 'Authorization: Bearer YOUR_INFERENCEPORT_API_KEY' \\\n  -H 'Content-Type: application/json' \\\n  -d "+JSON.stringify(JSON.stringify(requestBody(current,inputExample(current)))):"import os, requests\n\nresponse = requests.post(\n    "+JSON.stringify(base+endpoint(current))+",\n    headers={\"Authorization\": \"Bearer \" + os.environ[\"INFERENCEPORT_API_KEY\"]},\n    json="+JSON.stringify(requestBody(current,inputExample(current)),null,4).replace(/\bfalse\b/g,"False")+",\n    timeout=120,\n)\nresponse.raise_for_status()\nprint(response.json())"}/><p className={styles.muted}>Replace the placeholder with your own key. Never expose an API key in browser or client-side code.</p></div>
      <aside className={styles.panel}><h2>Compute & usage</h2><div className={styles.price}>{dollars(caps?.sizes.find(s=>s.vcpus===current.vcpus&&s.ram_gib===current.ram_gib)?.usd_per_hour)}<small> / active hour</small></div><div className={styles.facts}><span>Sleeping compute</span><strong>$0 / hour</strong><span>Settled compute spend</span><strong>{dollars(current.compute_credits)}</strong><span>Settled active time</span><strong>{current.active_seconds==null?"—":Number(current.active_seconds).toFixed(1)+"s"}</strong><span>Keep-alive</span><strong>{current.keep_alive_seconds}s</strong></div><p>Settled usage can lag while an active window is being reconciled.</p><div className={styles.divider}/><h3>Configuration</h3><div className={styles.facts}><span>CPU</span><strong>{current.vcpus} vCPU</strong><span>RAM</span><strong>{current.ram_gib} GiB</strong><span>Revision</span><strong title={current.revision}>{current.revision?.slice(0,10)||"—"}</strong></div></aside></div>
      <div className={styles.panel}><div><h2>Test inference</h2><p>Send a billable request using your current account session. {ready(current)?"The first request may take longer while the model wakes.":"Available when your Sparkbox is ready."}</p></div><label htmlFor="sb-test-input">Input</label><textarea id="sb-test-input" rows={4} maxLength={8192} value={testInput} disabled={testing||!ready(current)} onChange={e=>setTestInput(e.target.value)}/><button className={styles.primary} disabled={testing||!ready(current)||!testInput.trim()||!caps?.runtime_enabled} onClick={()=>void run(current)}>{testing?"Running inference…":"Run inference"}</button>{testError&&<div className={styles.error} role="alert">{testError}</div>}{testOutput&&<pre className={styles.output}>{testOutput}</pre>}</div>
      <div className={styles.danger}><div><h3>Delete Sparkbox</h3><p>Remove this deployment and its sandbox. Outstanding compute must settle first.</p></div>{deleteConfirm?<div className={styles.actions}><button className={styles.secondary} disabled={acting} onClick={()=>setDeleteConfirm(false)}>Cancel</button><button className={styles.delete} disabled={acting} onClick={()=>void remove(current)}>{acting?"Requesting…":"Confirm deletion"}</button></div>:<button className={styles.delete} disabled={acting||testing||current.desired_state==="deleted"} onClick={()=>setDeleteConfirm(true)}>{current.desired_state==="deleted"?"Deletion requested":"Delete Sparkbox"}</button>}</div>
      </>}
    </>}
  </section>;
}

export default function SparkboxesPanel({session,apiBase}:{session:any;apiBase:string}){
  if(!session?.access_token)return <p>Sign in to manage Sparkboxes.</p>;
  return <SparkboxWorkspace key={(session.user?.id||"account")+"|"+apiBase} token={session.access_token} apiBase={apiBase}/>;
}
