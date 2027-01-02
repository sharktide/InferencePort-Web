"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import styles from "./SparkboxesPanel.module.css";
import panel from "./Panel.module.css";
import ui from "./BucketsPanel.module.css";
import LoadingState from "../LoadingState";
import BucketDialog from "./BucketDialog";


type Size={vcpus:number;ram_gib:number;usd_per_hour:string;usd_per_second:string};
type Runtime={id:string;guest_implemented:boolean;pipelines:string[]};
type Caps={create_idempotency?:boolean;automatic_ipxml_supported?:boolean;custom_model_code_supported?:boolean;extra_dependencies_supported?:boolean;successful_provision_billing?:boolean;max_extra_dependencies?:number;runtime_library_overrides?:string[];sizes:Size[];runtimes:Runtime[];provisioning_enabled:boolean;management_enabled:boolean;runtime_enabled:boolean;can_manage?:boolean;workspace_id?:string;included_deployments?:number;additional_deployment_monthly_usd?:number|string;free_builds_per_day?:number;additional_build_usd?:number|string;build_allowance_reset?:string;promotional_compute_credits?:boolean};
type Box={first_ready_at?:string|null;trust_remote_code?:boolean;extra_dependencies?:string[];library_versions?:Record<string,string>;id:string;model_id:string;workspace_id?:string;runtime:string;pipeline:string;vcpus:number;ram_gib:number;keep_alive_seconds:number;state:string;phase?:string;ready?:boolean;desired_state?:string;status_message?:string;template_status?:string;compute_credits?:number|string;active_seconds?:number|string};
type Fit={vcpus:number;ram_gib:number};
type Report={compatible:boolean;provisionable:boolean;issues:string[];manifest:{runtime:string;pipeline:string;revision:string};estimated_weight_bytes:number|null;estimated_ram_bytes?:number|null;recommended_size?:Fit|null;compatible_sizes?:Fit[]};
type Workspace={id:string;slug:string;name:string;role:string}|null;
type Overlay="connect"|"test"|"settings"|"progress";
const INFERENCEPORT_LOGO="https://dpixehhdbtzsbckfektd.supabase.co/storage/v1/object/public/general/inferenceport-ai-logo.png";
// Official project assets; sources and attribution for the original runtimes are documented in sparkboxes-logos.md.
// Publisher avatars (not standalone framework logos): github.com/hexgrad/kokoro,
// github.com/handy-computer/transcribe.cpp, github.com/SYSTRAN/faster-whisper.
// ONNX Runtime icon variants: https://onnxruntime.ai/docs/reference/citing.html
const llamaLogo="https://raw.githubusercontent.com/ggml-org/llama-brand/master/logo/svg/icon/";
type RuntimeDisplay={name:string;logo?:string;darkLogo?:string;description:string;format:string};
const runtimes:Record<string,RuntimeDisplay>={
  "llama.cpp":{name:"llama.cpp",logo:llamaLogo+"icon-light.svg",darkLogo:llamaLogo+"icon-dark.svg",description:"Efficient CPU inference for quantized language, translation and embedding models.",format:"GGUF"},
  "transformers":{name:"Transformers",logo:"https://huggingface.co/front/assets/huggingface_logo.svg",description:"Run native Transformers models for text, embeddings, vision and audio.",format:"SafeTensors / PyTorch"},
  "sentence-transformers":{name:"Sentence Transformers",logo:"https://raw.githubusercontent.com/huggingface/sentence-transformers/main/docs/img/logo.svg",description:"Text embeddings for semantic search, retrieval and similarity.",format:"SafeTensors / PyTorch"},
  "kokoro":{name:"Kokoro",logo:"https://avatars.githubusercontent.com/u/166769057?s=128&v=4",description:"Generate English speech with a local voice pack and offline pronunciation.",format:"PTH + voice pack"},
  "transcribe.cpp":{name:"transcribe.cpp",logo:"https://avatars.githubusercontent.com/u/254852949?s=128&v=4",description:"Transcribe speech or detect voice activity with compatible audio checkpoints.",format:"Audio GGUF"},
  "onnx-mask":{name:"Foreground masks",logo:"https://onnxruntime.ai/images/logos/onnxruntime/ORT_icon_for_light_bg.svg",darkLogo:"https://onnxruntime.ai/images/logos/onnxruntime/ORT_icon_for_dark_bg.svg",description:"Separate foreground from background with a single-channel image model.",format:"ONNX"},
  "faster-whisper":{name:"Faster Whisper",logo:"https://avatars.githubusercontent.com/u/1520500?s=128&v=4",description:"Transcribe speech with Whisper models converted to CTranslate2.",format:"CTranslate2"},
  "audio.cpp-supertonic":{name:"audio.cpp (Supertonic)",logo:"https://avatars.githubusercontent.com/u/231717474?v=4",description:"CPU speech synthesis with a compatible Supertonic checkpoint.",format:"Audio GGUF"},
  "audio.cpp-kitten":{name:"audio.cpp (KittenTTS)",logo:"https://avatars.githubusercontent.com/u/224667585?v=4",description:"Lightweight speech synthesis with a bundled preset voice.",format:"Audio GGUF"},
  "audio.cpp-piper":{name:"audio.cpp (Piper)",logo:"https://raw.githubusercontent.com/OHF-Voice/piper1-gpl/main/etc/logo.png",description:"Offline speech synthesis using a compatible Piper voice.",format:"Audio GGUF"},
  "audio.cpp-pocket-small":{name:"audio.cpp (PocketTTS Small)",logo:"https://avatars.githubusercontent.com/u/151010778?v=4",description:"Compact speech synthesis with the Alba preset.",format:"Audio GGUF + voice"},
  "audio.cpp-pocket":{name:"audio.cpp (PocketTTS)",logo:"https://avatars.githubusercontent.com/u/151010778?v=4",description:"Native English speech synthesis with the Alba preset.",format:"Audio GGUF + voice"},
  "audio.cpp-kokoro":{name:"audio.cpp (Kokoro)",logo:"https://avatars.githubusercontent.com/u/166769057?v=4",description:"Native English Kokoro speech synthesis.",format:"Audio GGUF"},
  "audio.cpp-moonshine":{name:"audio.cpp (Moonshine)",logo:"https://raw.githubusercontent.com/moonshine-ai/moonshine/main/docs/images/logo.png",description:"Offline speech transcription with Moonshine Streaming models.",format:"Audio GGUF"},
  "audio.cpp-parakeet":{name:"audio.cpp (Parakeet)",logo:"https://avatars.githubusercontent.com/u/231717474?v=4",description:"Native CPU speech recognition with Parakeet TDT.",format:"Audio GGUF"},
  "audio.cpp-silero":{name:"audio.cpp (Silero VAD)",logo:"https://avatars.githubusercontent.com/u/12515440?v=4",description:"Detect speech segments in 16 kHz WAV audio.",format:"SafeTensors"},
  "audio.cpp-demucs":{name:"audio.cpp (Demucs)",logo:"https://avatars.githubusercontent.com/u/16943930?v=4",description:"Separate a short music clip into four audio stems.",format:"Audio GGUF"},
  "ipxml":{name:"IPXml",logo:INFERENCEPORT_LOGO,description:"Native ONNX inference with automatic tensor recipes or your own YAML / REPY.",format:"YAML / REPY"}
};
function runtimeDisplay(id:string):RuntimeDisplay {
  return Object.hasOwn(runtimes,id)?runtimes[id]:{name:id,description:"CPU runtime advertised by the service.",format:"Model artifacts"};
}
function runtimeTasks(r:Runtime){
  if(!r.guest_implemented)return "Runtime package pending";
  return r.pipelines.length?r.pipelines.map(p=>p.replaceAll("-"," ")).join(" · "):"CPU inference";
}
const labels:Record<string,string>={hosting_due:"Hosting renewal due",queued:"Queued",submitting:"Preparing runtime",building:"Building runtime",initializing:"Loading model",ready:"Ready",running:"Active",resuming:"Waking up",pausing:"Going to sleep",recovering:"Checking deployment",review:"Needs verification",failed:"Failed",deleting:"Deleting",hibernated:"Ready",active:"Active",preparing:"Loading model"};
const phase=(b:Box)=>b.desired_state==="deleted"?"deleting":b.phase||({hibernated:"ready",active:"running",preparing:"initializing",review:"recovering"} as Record<string,string>)[b.state]||b.state;
const visibleBox=(b:Box)=>phase(b)!=="failed"||!!b.first_ready_at;
const ready=(b:Box)=>b.desired_state!=="deleted"&&(b.ready??["active","hibernated"].includes(b.state));
const key=(s:Fit)=>s.vcpus+":"+s.ram_gib;
const money=(n:number|string|undefined)=>n==null?"—":"$"+Number(n).toFixed(4);
class SparkboxApiError extends Error { constructor(message:string,readonly status:number){super(message);} }
const errorText=(e:unknown)=>e instanceof Error?e.message:"Request failed.";
const isEmbedding=(b:Box)=>["feature-extraction","sentence-similarity"].includes(b.pipeline);
const sample=(b:Box)=>isEmbedding(b)?"Semantic search with my model":b.pipeline==="text-generation"?"Explain embeddings in one sentence.":"This product is easy to use.";
const endpoint=(b:Box,owner:string)=>"/spark/"+encodeURIComponent(b.workspace_id||owner)+"/"+encodeURIComponent(b.id)+(isEmbedding(b)?"/v1/embeddings":b.pipeline==="text-generation"?"/v1/chat/completions":"/predict");
const imageTask=(b:Box)=>["image-classification","object-detection","image-segmentation","image-to-text","image-text-to-text","visual-question-answering","depth-estimation","zero-shot-image-classification","zero-shot-object-detection","image-feature-extraction"].includes(b.pipeline);
const audioTask=(b:Box)=>["audio-classification","automatic-speech-recognition","zero-shot-audio-classification","voice-activity-detection","audio-to-audio"].includes(b.pipeline);
const separationTask=(b:Box)=>b.pipeline==="audio-to-audio";
const audioHelp=(b:Box)=>separationTask(b)?"PCM16 WAV · 44.1 kHz · mono or stereo · up to 3 seconds":b.pipeline==="voice-activity-detection"?"PCM16 WAV · 16 kHz · up to 20 seconds":"PCM16 WAV · mono or stereo · 8–48 kHz · up to 20 seconds";
const structured=(b:Box)=>b.runtime==="ipxml"||imageTask(b)||audioTask(b)||["question-answering","zero-shot-classification","text-ranking","translation","sparse-embedding","multi-vector-embedding"].includes(b.pipeline);
function exampleBody(b:Box,input:string):Record<string,unknown>{
  if(b.runtime==="ipxml")return {};
  if(isEmbedding(b))return {input};
  if(b.pipeline==="text-generation")return {messages:[{role:"user",content:input}],max_tokens:64,stream:false};
  if(["sparse-embedding","multi-vector-embedding"].includes(b.pipeline))return {input,encode_task:"query"};
  if(b.pipeline==="text-ranking")return {query:"weather",documents:["A sunny day","A computer"]};
  if(b.pipeline==="translation")return b.runtime==="llama.cpp"?{input:"Bonjour le monde",target_lang:"English",max_new_tokens:64}:{input:"Hello world",max_new_tokens:64};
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
// Normalize browser-decodable WAV uploads to the guest's stable PCM16 contract.
async function normalizeAudio(buffer:ArrayBuffer,separation=false):Promise<Uint8Array>{
  const view=new DataView(buffer);
  if(view.byteLength<12||view.getUint32(0)!==0x52494646||view.getUint32(8)!==0x57415645)throw new Error("Choose a valid WAV audio file.");
  const rate=separation?44100:16000;
  const maxSeconds=separation?3:20;
  let decoded:AudioBuffer;
  try{decoded=await new OfflineAudioContext(1,1,rate).decodeAudioData(buffer);}
  catch{throw new Error("This WAV encoding could not be decoded. Export it as PCM16 WAV and try again.");}
  if(!decoded.length||decoded.length>rate*maxSeconds)throw new Error(`Audio must be nonempty and at most ${maxSeconds} seconds.`);
  if(decoded.numberOfChannels<1||decoded.numberOfChannels>2)throw new Error("Choose mono or stereo audio.");
  const channels=separation?decoded.numberOfChannels:1;
  const bytes=new Uint8Array(44+decoded.length*channels*2),out=new DataView(bytes.buffer);
  const tag=(offset:number,value:string)=>{for(let i=0;i<value.length;i++)bytes[offset+i]=value.charCodeAt(i);};
  tag(0,"RIFF");out.setUint32(4,bytes.length-8,true);tag(8,"WAVE");tag(12,"fmt ");
  out.setUint32(16,16,true);out.setUint16(20,1,true);out.setUint16(22,channels,true);
  out.setUint32(24,rate,true);out.setUint32(28,rate*channels*2,true);out.setUint16(32,channels*2,true);out.setUint16(34,16,true);
  tag(36,"data");out.setUint32(40,decoded.length*channels*2,true);
  const left=decoded.getChannelData(0),right=decoded.numberOfChannels===2?decoded.getChannelData(1):null;
  for(let i=0;i<decoded.length;i++){
    for(let ch=0;ch<channels;ch++){
      const sample=channels===2?(ch===0?left[i]:right![i]):right?(left[i]+right[i])/2:left[i];
      if(!Number.isFinite(sample))throw new Error("Audio contains invalid samples.");
      const clamped=Math.max(-1,Math.min(1,sample));
      out.setInt16(44+2*(i*channels+ch),Math.round(clamped*(clamped<0?32768:32767)),true);
    }
  }
  return bytes;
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
function BrandImage({src,className}:{src:string;className?:string}){
  const [failed,setFailed]=useState(false);
  if(failed)return null;
  return <img className={className} src={src} alt="" referrerPolicy="no-referrer" onError={()=>setFailed(true)} draggable={false}/>;
}
function RuntimeLogo({runtime,className}:{runtime:string;className?:string}){
  const asset=runtimeDisplay(runtime);
  if(!asset.logo)return <span className={`${styles.brandLogo} ${className||""}`} aria-hidden="true">{asset.name.slice(0,2).toUpperCase()}</span>;
  return <span className={`${styles.brandLogo} ${className||""}`} aria-hidden="true">
    <BrandImage key={asset.logo} src={asset.logo} className={asset.darkLogo?styles.lightLogo:undefined}/>
    {asset.darkLogo&&<BrandImage key={asset.darkLogo} src={asset.darkLogo} className={styles.darkLogo}/>}
  </span>;
}
function ProductLogo({className}:{className?:string}){
  return <span className={`${styles.brandLogo} ${className||""}`} aria-hidden="true"><BrandImage src={INFERENCEPORT_LOGO}/></span>;
}
function Status({box}:{box:Box}){return <span className={styles.status} data-phase={phase(box)}><i/>{labels[phase(box)]||phase(box)}</span>;}
function Copy({value,label="Copy"}:{value:string;label?:string}){const [done,setDone]=useState(false);return <button className={styles.secondary} onClick={async()=>{try{await navigator.clipboard.writeText(value);setDone(true);}catch{setDone(false);}}}>{done?"Copied":label}</button>;}

function WorkspacePanel({token,apiBase,workspace,userId}:{token:string;apiBase:string;workspace:Workspace;userId:string}){
  const base=apiBase.replace(/\/$/,"");
  const prefix=workspace?"/v1/orgs/"+encodeURIComponent(workspace.slug)+"/sparkboxes":"/v1/sparkboxes";
  const [caps,setCaps]=useState<Caps|null>(null),[boxes,setBoxes]=useState<Box[]>([]),[loaded,setLoaded]=useState(false);
  const [pageCursors,setPageCursors]=useState<string[]>([]),[nextCursor,setNextCursor]=useState<string|null>(null);
  const pageCursor=pageCursors.at(-1);
  const [loadError,setLoadError]=useState(""),[capsError,setCapsError]=useState(""),[error,setError]=useState(""),[refresh,setRefresh]=useState(0);
  const [view,setView]=useState<"home"|"create">("home"),[step,setStep]=useState(1);
  const [libraryVersions,setLibraryVersions]=useState<Record<string,string>>({});
  const [extraDependencies,setExtraDependencies]=useState("");
  const [trustModelCode,setTrustModelCode]=useState(false);
  const [autoRecipe,setAutoRecipe]=useState(false);
  const [trackedBox,setTrackedBox]=useState<Box|null>(null);
  const [detailError,setDetailError]=useState(""),[detailMissing,setDetailMissing]=useState(false);
  const [runtime,setRuntime]=useState(""),[model,setModel]=useState(""),[report,setReport]=useState<Report|null>(null);
  const [recipe,setRecipe]=useState(""),[recipeName,setRecipeName]=useState(""),[recipeFormat,setRecipeFormat]=useState<"yaml"|"repy">("yaml"),[artifacts,setArtifacts]=useState(""),[readingRecipe,setReadingRecipe]=useState(false);
  const recipeRead=useRef(0);
  const [size,setSize]=useState(""),[idle,setIdle]=useState(15),[busy,setBusy]=useState(false),[detailId,setDetailId]=useState("");
  const [input,setInput]=useState(""),[output,setOutput]=useState(""),[testError,setTestError]=useState(""),[testing,setTesting]=useState(false);
  const [attaching,setAttaching]=useState(false),[mediaName,setMediaName]=useState("");
  const mediaRequest=useRef(0);
  const [confirmDelete,setConfirmDelete]=useState(false),[deleting,setDeleting]=useState(false);
  const [overlay,setOverlay]=useState<Overlay|null>(null);
  const [language,setLanguage]=useState<"curl"|"python">("curl");
  const [section,setSection]=useState<"deployments"|"pricing">("deployments");
  const [search,setSearch]=useState("");
  const [statusFilter,setStatusFilter]=useState<"all"|"ready"|"progress"|"attention">("all");
  const action=useRef<AbortController|null>(null);
  // Retain the key across uncertain responses and wizard retries, but start
  // a new logical creation after the server confirms the deployment.
  const pendingCreate=useRef<{payload:string;key:string}|null>(null);
  useEffect(()=>()=>{action.current?.abort();mediaRequest.current++;recipeRead.current++;},[]);
  const api=useCallback(async(path:string,opts:RequestInit={})=>{
    const timeout=AbortSignal.timeout(120000);
    const signal=opts.signal?AbortSignal.any([opts.signal,timeout]):timeout;
    const response=await fetch(base+path,{...opts,signal,cache:"no-store",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",...opts.headers}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new SparkboxApiError(typeof data.detail==="string"?data.detail:"Request failed ("+response.status+").",response.status);
    return data;
  },[base,token]);
  useEffect(()=>{
    const c=new AbortController();
    api(prefix+"/capabilities",{signal:c.signal}).then(d=>{if(!c.signal.aborted){setCaps(d);setCapsError("");}}).catch(e=>{if(!c.signal.aborted)setCapsError(errorText(e));});
    return()=>c.abort();
  },[api,prefix,refresh]);
  useEffect(()=>{
    const c=new AbortController();let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{
      try{const d=await api(prefix+(pageCursor?"?cursor="+encodeURIComponent(pageCursor):""),{signal:c.signal});if(!c.signal.aborted){if(!Array.isArray(d.data))throw new Error("Invalid deployment list response.");setBoxes(d.data.filter(visibleBox));setNextCursor(typeof d.next_cursor==="string"&&d.next_cursor!==pageCursor?d.next_cursor:null);setLoaded(true);setLoadError("");}}
      catch(e){if(!c.signal.aborted){setLoadError(errorText(e));setLoaded(true);}}
      if(!c.signal.aborted)timer=setTimeout(()=>void poll(),4000);
    };
    void poll();return()=>{c.abort();clearTimeout(timer);};
  },[api,prefix,refresh,pageCursor]);
  const changePage=(forward:boolean)=>{setLoaded(false);setLoadError("");setBoxes([]);setNextCursor(null);setPageCursors(prev=>forward&&nextCursor?[...prev,nextCursor]:prev.slice(0,-1));};
  // The detail endpoint is authoritative for an open dialog; a slower or
  // stale workspace list must not overwrite its status.
  const current=detailMissing?undefined:trackedBox?.id===detailId?trackedBox:boxes.find(b=>b.id===detailId);
  useEffect(()=>{if(!detailId||!overlay)return;const c=new AbortController();let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{try{const d:Box=await api(prefix+"/"+encodeURIComponent(detailId),{signal:c.signal});if(d?.id!==detailId)throw new Error("Invalid deployment status response.");if(!c.signal.aborted){setTrackedBox(d);setDetailError("");setDetailMissing(false);}}
      catch(e){if(!c.signal.aborted){setDetailError(errorText(e));setDetailMissing(e instanceof SparkboxApiError&&e.status===404);}}
      if(!c.signal.aborted)timer=setTimeout(()=>void poll(),4000);};
    void poll();return()=>{c.abort();clearTimeout(timer);};},[api,prefix,detailId,overlay,refresh]);
  const selected=caps?.sizes.find(s=>key(s)===size);
  const owner=caps?.workspace_id||workspace?.id||userId;
  const available=caps?.provisioning_enabled===true&&caps.create_idempotency===true&&!capsError;
  const canManage=caps?.can_manage??(!workspace||["owner","admin"].includes(workspace.role));
  const clearRecipe=()=>{recipeRead.current++;setRecipe("");setRecipeName("");setArtifacts("");setRecipeFormat("yaml");setReadingRecipe(false);};
  const supportsVersions=(runtime==="transformers"||runtime==="sentence-transformers")&&!!caps?.runtime_library_overrides?.length;
  const versionEntries=Object.entries(libraryVersions).filter(([,v])=>v.trim());
  const invalidVersions=versionEntries.some(([,v])=>v.trim().length>64||!/^[0-9]{1,4}(?:\.[0-9]{1,4}){0,3}(?:(?:a|b|rc)[0-9]{1,5})?(?:\.post[0-9]{1,5})?(?:\.dev[0-9]{1,5})?(?:\+[a-z0-9]+(?:[._-][a-z0-9]+)*)?$/i.test(v.trim()));
  const supportsExtras=supportsVersions&&caps?.extra_dependencies_supported===true;
  const supportsCustomCode=supportsVersions&&caps?.custom_model_code_supported===true;
  const extraEntries=extraDependencies.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const invalidExtras=supportsExtras&&(extraEntries.length>(caps?.max_extra_dependencies||24)||extraEntries.some(x=>x.length>160||! /^[A-Za-z0-9][A-Za-z0-9_.!<>=~+*, -]*$/.test(x)));
  const versionPayload=()=>({...supportsVersions&&versionEntries.length?{library_versions:Object.fromEntries(versionEntries.map(([k,v])=>[k,v.trim()]))}:{},...supportsExtras&&extraEntries.length?{extra_dependencies:extraEntries}:{},...supportsCustomCode&&trustModelCode?{trust_remote_code:true}:{}});

  const recipePayload=()=>runtime==="ipxml"&&!autoRecipe?{recipe_source:recipe,recipe_format:recipeFormat,recipe_files:artifacts.split(/\r?\n/).map(p=>p.trim()).filter(Boolean)}:{};
  const begin=(preset?:{runtime:string;model:string})=>{clearRecipe();setLibraryVersions({});setExtraDependencies("");setTrustModelCode(false);setAutoRecipe(false);setError("");setRuntime(preset?.runtime||"");setModel(preset?.model||"");setReport(null);setSize("");setIdle(15);setStep(preset?2:1);setView("create");};
  const open=(b:Box,mode:Overlay)=>{mediaRequest.current++;setAttaching(false);setMediaName("");setDetailId(b.id);setTrackedBox(b);setDetailError("");setDetailMissing(false);setInput(initialInput(b));setOutput("");setTestError("");setConfirmDelete(false);setError("");setLanguage("curl");setOverlay(mode);};
  const closeOverlay=()=>{if(testing||deleting)return;mediaRequest.current++;setAttaching(false);setMediaName("");setInput("");setOutput("");setTestError("");setOverlay(null);setDetailId("");setTrackedBox(null);setDetailError("");setDetailMissing(false);setConfirmDelete(false);setError("");};
  const back=()=>{if(busy)return;clearRecipe();setError("");setView("home");};
  const category=(b:Box)=>ready(b)?"ready":["failed","recovering","review","hosting_due"].includes(phase(b))?"attention":"progress";
  const counts={all:boxes.length,ready:boxes.filter(b=>category(b)==="ready").length,progress:boxes.filter(b=>category(b)==="progress").length,attention:boxes.filter(b=>category(b)==="attention").length};
  const filtered=boxes.filter(b=>(statusFilter==="all"||category(b)===statusFilter)&&`${b.model_id} ${b.runtime} ${labels[phase(b)]||phase(b)}`.toLowerCase().includes(search.trim().toLowerCase()));
  const settledSpend=boxes.every(b=>b.compute_credits!=null&&Number.isFinite(Number(b.compute_credits)))?boxes.reduce((sum,b)=>sum+Number(b.compute_credits),0):undefined;
  const activeCount=boxes.filter(b=>phase(b)==="running").length;
  const sleepingCount=boxes.filter(b=>ready(b)&&b.state==="hibernated").length;
  const startingRate=caps?.sizes.length?Math.min(...caps.sizes.map(s=>Number(s.usd_per_hour))):null;
  const sizeFor=(b:Box)=>caps?.sizes.find(s=>s.vcpus===b.vcpus&&s.ram_gib===b.ram_gib);
  const wizardRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(view==="create"){if(step===2)wizardRef.current?.querySelector<HTMLInputElement>("#sb-model")?.focus();else wizardRef.current?.focus();}},[view,step]);
  const starterAvailable=available&&caps?.runtimes.some(r=>r.id==="sentence-transformers"&&r.guest_implemented);
  const controller=()=>{action.current?.abort();const c=new AbortController();action.current=c;return c;};
  const setRuntimeNext=(r:string)=>{clearRecipe();setLibraryVersions({});setExtraDependencies("");setTrustModelCode(false);setAutoRecipe(false);setRuntime(r);setModel("");setReport(null);setError("");setStep(2);};
  async function uploadRecipe(file:File){
    const id=++recipeRead.current;setRecipe("");setRecipeName("");setReport(null);setError("");setReadingRecipe(false);
    if(!/\.(yaml|yml|repy)$/i.test(file.name)||!file.size||file.size>65536){setError("Choose a nonempty YAML or REPY recipe up to 64 KiB.");return;}
    setReadingRecipe(true);
    try{const source=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());if(id!==recipeRead.current)return;if(!source.trim()||source.includes("\0"))throw new Error("Recipe must be nonempty UTF-8 text.");setRecipe(source);setRecipeName(file.name);setRecipeFormat(/\.repy$/i.test(file.name)?"repy":"yaml");}
    catch(e){if(id===recipeRead.current)setError(errorText(e));}
    finally{if(id===recipeRead.current)setReadingRecipe(false);}
  }
  const recipeReady=runtime!=="ipxml"||autoRecipe&&caps?.automatic_ipxml_supported===true||!!recipe&&!!artifacts.trim()&&!readingRecipe;
  async function check(){
    if(busy||!model.trim()||!runtime||!recipeReady||invalidVersions||invalidExtras)return;
    const c=controller();setBusy(true);setError("");setReport(null);
    try{
      // Inspect at the largest supported size first, then recommend a fitting
      // configuration. The selected size is checked again on actual creation.
      const largest=caps?.sizes.slice().sort((a,b)=>b.ram_gib-a.ram_gib||b.vcpus-a.vcpus)[0];
      if(!largest)throw new Error("Compute configurations unavailable.");
      const d:Report=await api(prefix+"/compatibility",{method:"POST",signal:c.signal,body:JSON.stringify({model_id:model.trim(),runtime,vcpus:largest.vcpus,ram_gib:largest.ram_gib,keep_alive_seconds:idle,...recipePayload(),...versionPayload()})});
      if(c.signal.aborted)return;
      if(runtime==="auto"&&d.compatible&&!caps?.runtimes.some(r=>r.id===d.manifest.runtime&&r.guest_implemented)){
        throw new Error("The detected runtime is unavailable. Choose a runtime manually.");
      }
      setReport(d);
      if(d.compatible){setSize(key(d.recommended_size||largest));setStep(3);}
    }catch(e){if(!c.signal.aborted)setError(errorText(e));}
    finally{if(!c.signal.aborted)setBusy(false);}
  }
  async function deploy(){
    if(busy||!selected||!report?.compatible||!report.provisionable||!available||!recipeReady||invalidVersions||invalidExtras)return;
    const c=controller();setBusy(true);setError("");
    try{
      const payload=JSON.stringify({model_id:model.trim(),runtime:resolvedRuntime,vcpus:selected.vcpus,ram_gib:selected.ram_gib,keep_alive_seconds:idle,...recipePayload(),...versionPayload()});
      if(pendingCreate.current?.payload!==payload)pendingCreate.current={payload,key:crypto.randomUUID()};
      const d:Box=await api(prefix,{method:"POST",signal:c.signal,headers:{"Idempotency-Key":pendingCreate.current.key},body:payload});
      if(!d||typeof d.id!=="string"||!d.id)throw new Error("Deployment response could not be confirmed. Retry this configuration to recover it without creating a duplicate.");
      if(!c.signal.aborted){pendingCreate.current=null;setPageCursors([]);setNextCursor(null);setBoxes(prev=>!visibleBox(d)?prev.filter(b=>b.id!==d.id):[d,...prev.filter(b=>b.id!==d.id)]);setStatusFilter("all");setSearch("");open(d,"progress");clearRecipe();setView("home");setRefresh(n=>n+1);}
    }catch(e){if(!c.signal.aborted)setError(errorText(e));}
    finally{if(!c.signal.aborted)setBusy(false);}
  }
  async function attachMedia(b:Box,file:File){
    const request=++mediaRequest.current;
    setTestError("");setAttaching(false);setMediaName("");setOutput("");
    const media=imageTask(b)?"image_base64":"audio_base64";
    // Invalidate the previous attachment even when the replacement is rejected.
    setInput(prev=>{let data:Record<string,unknown>;try{data=body(b,prev);}catch{data=exampleBody(b,sample(b));}return JSON.stringify({...data,[media]:imageTask(b)?"BASE64_IMAGE":"BASE64_WAV"},null,2);});
    if(!file.size||file.size>2*1024*1024){setTestError("Choose a nonempty file of at most 2 MiB.");return;}
    if(imageTask(b)?!["image/png","image/jpeg","image/webp"].includes(file.type):!(file.type==="audio/wav"||file.type==="audio/x-wav"||file.type==="audio/wave"||(!file.type&&/\.wav$/i.test(file.name)))){setTestError(imageTask(b)?"Choose a PNG, JPEG or WebP image.":"Choose a WAV audio file.");return;}
    setAttaching(true);
    try{
      const buffer=await file.arrayBuffer();
      if(request!==mediaRequest.current)return;
      const bytes=imageTask(b)?new Uint8Array(buffer):await normalizeAudio(buffer,separationTask(b));
      if(request!==mediaRequest.current)return;
      let raw="";for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
      const encoded=btoa(raw);
      setInput(prev=>{let data:Record<string,unknown>;try{data=body(b,prev);}catch{data=exampleBody(b,sample(b));}return JSON.stringify({...data,[media]:encoded},null,2);});
      setMediaName(file.name);
    }catch(e){if(request===mediaRequest.current)setTestError(errorText(e));}
    finally{if(request===mediaRequest.current)setAttaching(false);}
  }
  async function test(b:Box){
    if(testing||attaching||!ready(b)||!input.trim())return;
    const c=controller();setTesting(true);setOutput("");setTestError("");
    try{const payload=body(b,input);const media=imageTask(b)?"image_base64":audioTask(b)?"audio_base64":null;if(media){const encoded=payload[media];if(typeof encoded!=="string"||!encoded||encoded==="BASE64_IMAGE"||encoded==="BASE64_WAV")throw new Error("Upload a media file first.");if(encoded.length>2796204||!(/^[A-Za-z0-9+/]+={0,2}$/).test(encoded)||encoded.length%4!==0)throw new Error("Media must be valid inline base64 and at most 2 MiB.");if(Math.floor(encoded.length*3/4)-(encoded.endsWith("==")?2:encoded.endsWith("=")?1:0)>2*1024*1024)throw new Error("Media exceeds 2 MiB.");}const d=await api(endpoint(b,owner),{method:"POST",signal:c.signal,body:b.runtime==="ipxml"?input:JSON.stringify(payload)});if(!c.signal.aborted){setOutput(JSON.stringify(d,null,2));setRefresh(n=>n+1);}}
    catch(e){if(!c.signal.aborted)setTestError(errorText(e));}
    finally{if(!c.signal.aborted)setTesting(false);}
  }
  async function remove(b:Box){
    if(deleting)return;const c=controller();setDeleting(true);setError("");
    try{await api(prefix+"/"+encodeURIComponent(b.id),{method:"DELETE",signal:c.signal});if(!c.signal.aborted){setConfirmDelete(false);setOverlay(null);setDetailId("");setRefresh(n=>n+1);}}
    catch(e){if(!c.signal.aborted)setError(errorText(e));}
    finally{if(!c.signal.aborted)setDeleting(false);}
  }
  const alert=error&&<div role="alert" className={styles.error}>{error}</div>;
  const resolvedRuntime=runtime==="auto"&&report?.compatible?report.manifest.runtime:runtime;
  const chosen=resolvedRuntime==="auto"?{name:"Automatic"}:runtimeDisplay(resolvedRuntime);
  return <div className={`${panel.panel} ${panel.active} ${panel.flat} ${ui.panel} ${styles.root}`}>
    <section className={`${panel.card} ${panel.wide} ${styles.pageHeader}`}>
      <div className={ui.header}><div className={ui.intro}><h1 className={panel.heading}><ProductLogo className={styles.headerLogo}/>Sparkboxes</h1><p>Serverless CPU inference · {workspace?.name||"Personal"} workspace</p><p>Deploy public open-weight models with dedicated endpoints that wake on request and scale to zero after the keep-alive window.</p></div><button type="button" onClick={()=>setRefresh(n=>n+1)}>Refresh</button></div>
      <div className={styles.headerGuide}><div><span>Deployment lifecycle</span><div className={styles.lifecycleLine}><strong>Build</strong><span aria-hidden="true">→</span><strong>Serve</strong><span aria-hidden="true">→</span><strong>Hibernate</strong></div></div><div><span>Compute pricing</span><p><strong>$0</strong> while hibernated{startingRate!==null?<> · from <strong>{money(startingRate)}/h</strong> active</>:""} <button type="button" className={ui.link} onClick={()=>setSection("pricing")}>View pricing</button></p></div></div>
      <details className={styles.help}><summary>Model requirements, access and billing</summary><ul><li>Private or gated models are not supported. {caps?.custom_model_code_supported?"Custom model code requires explicit opt-in and a compatible Transformers runtime.":"Custom model code is unavailable on this server."}</li><li>Initialization, wake-up, inference and keep-alive consume {caps?.promotional_compute_credits?"wallet credits (including eligible promotional credits)":"paid credits"}. Sleeping compute is free; memory estimates are not performance guarantees.</li><li>Use the API key for this workspace. Organization owners and admins manage deployments; authorized members can call their endpoints within spending limits.</li><li>Sparkboxes is not a zero-data-retention service: full-memory hibernation may retain request data.</li></ul></details>
    </section>
    <section className={`${panel.card} ${panel.wide} ${styles.navigationCard}`}>
      <div role="tablist" aria-label="Sparkbox tools" className={`${panel.tabs} ${styles.workspaceTabs}`}>
        {(["deployments","pricing"] as const).map((name,index)=><button key={name} className={`${panel.playgroundTab} ${section===name?panel.active:""}`} type="button" role="tab" id={"sparkbox-tab-"+name} aria-controls={"sparkbox-panel-"+name} aria-selected={section===name} disabled={busy||testing||deleting} tabIndex={section===name?0:-1} onClick={()=>{setSection(name);back();}} onKeyDown={e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();const next=e.key==="Home"?"deployments":e.key==="End"?"pricing":index===0?"pricing":"deployments";setSection(next);back();document.getElementById("sparkbox-tab-"+next)?.focus();}}}>{name==="deployments"?"Deployments":"Pricing"}</button>)}
      </div>
    </section>
    <div role="tabpanel" id="sparkbox-panel-deployments" aria-labelledby="sparkbox-tab-deployments" hidden={section!=="deployments"} className={ui.tabPanel}>
    <>
      <section className={`${panel.card} ${panel.wide} ${styles.workspaceCard}`} aria-labelledby="sb-overview-heading">
        <div className={ui.sectionHeading}><div><h2 id="sb-overview-heading" className={panel.heading}>Your Sparkboxes</h2><p>{pageCursors.length||nextCursor?"Current page overview":"Workspace overview"}</p></div>{canManage&&<button className={ui.primaryAction} disabled={!available} onClick={()=>begin()}>Create Sparkbox</button>}</div>
        {capsError&&<div className={styles.error} role="alert">Could not load Sparkbox capabilities: {capsError} <button onClick={()=>setRefresh(n=>n+1)}>Retry</button></div>}
        {loadError&&<div className={styles.error} role="alert">{loadError} <button onClick={()=>setRefresh(n=>n+1)}>Retry</button></div>}
        {!loaded&&!loadError&&<LoadingState label="Loading Sparkboxes" compact/>}
        {loaded&&!loadError&&<div className={styles.homeStats} aria-label="Workspace summary">
            <div><span>{pageCursors.length||nextCursor?"Sparkboxes on this page":"Total Sparkboxes"}</span><strong>{boxes.length}</strong><small>{counts.ready} ready to serve</small></div>
            <div><span>Compute activity</span><strong>{activeCount} <small>active</small></strong><small>{sleepingCount} scaled to zero</small></div>
            <div><span>Deployment activity</span><strong>{counts.progress} <small>in progress</small></strong><small>{counts.attention} need attention</small></div>
            <div><span>Settled compute spend</span><strong>{money(settledSpend)}</strong><small>Across listed deployments</small></div>
          </div>}
        {loaded&&!loadError&&boxes.length>0&&<div className={styles.overviewFilters}><div className={styles.toolbar}>
            <label>Search deployments <input aria-label="Search deployments" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by model, runtime or status"/></label>
            <label>Status <select aria-label="Status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value as typeof statusFilter)}>{([{id:"all",label:"All"},{id:"ready",label:"Ready"},{id:"progress",label:"In progress"},{id:"attention",label:"Needs attention"}] as const).map(item=><option key={item.id} value={item.id}>{item.label} ({counts[item.id]})</option>)}</select></label>
          </div><p className={styles.muted}>{filtered.length} of {boxes.length} deployments{pageCursors.length||nextCursor?" on this page":""}</p></div>}
        {(pageCursors.length>0||nextCursor)&&<div className={styles.rowActions}><button type="button" className={styles.secondary} disabled={!loaded||!pageCursors.length} onClick={()=>changePage(false)}>Previous page</button><span>Page {pageCursors.length+1}</span><button type="button" className={styles.secondary} disabled={!loaded||!nextCursor||!!loadError} onClick={()=>changePage(true)}>Next page</button></div>}
        {caps&&!available&&<p className={ui.helperText}>{canManage?"New deployments are currently unavailable.":"Workspace owners and admins can create Sparkboxes."}</p>}
      </section>
      {loaded&&!loadError&&<>
        {boxes.length>0?<>
          {filtered.length===0&&<section className={`${panel.card} ${panel.wide}`}><p className={ui.empty}>No deployments match these filters. <button type="button" className={ui.link} onClick={()=>{setSearch("");setStatusFilter("all");}}>Clear filters</button></p></section>}
          {([{id:"ready",title:"Ready deployments",description:"Endpoints available for inference, including Sparkboxes scaled to zero."},{id:"progress",title:"Deployments in progress",description:"Sparkboxes being built, initialized or transitioning."},{id:"attention",title:"Needs attention",description:"Deployments that have failed or require verification or hosting renewal."}] as const).map(group=>{const items=filtered.filter(b=>category(b)===group.id);if(!items.length)return null;return <section key={group.id} className={`${panel.card} ${panel.wide} ${styles.workspaceCard}`} aria-labelledby={"sb-group-"+group.id}><div className={ui.sectionHeading}><div><h2 id={"sb-group-"+group.id} className={panel.heading}>{group.title} ({items.length})</h2><p>{group.description}</p></div></div><div className={styles.deploymentList}>
            {items.map(b=><article className={styles.deploymentRow} key={b.id}>
              <div className={styles.deploymentIdentity}><RuntimeLogo runtime={b.runtime} className={styles.deploymentIcon}/><div><button className={ui.bucketName} onClick={()=>open(b,"settings")}>{b.model_id}</button><p>{runtimeDisplay(b.runtime).name} · {b.pipeline.replaceAll("-"," ")}</p></div></div>
              <Status box={b}/>
              <dl className={styles.deploymentMeta}><div><dt>Compute</dt><dd>{b.vcpus} vCPU · {b.ram_gib} GiB RAM</dd></div><div><dt>Active rate</dt><dd>{sizeFor(b)?money(sizeFor(b)?.usd_per_hour)+"/h":"—"}</dd></div><div><dt>Keep-alive</dt><dd>{b.keep_alive_seconds?b.keep_alive_seconds+"s":"Immediate"}</dd></div></dl>
              <div className={styles.rowActions}>{ready(b)&&<><Copy value={base+endpoint(b,owner)} label="Copy URL"/><button className={styles.secondary} onClick={()=>open(b,"test")}>Test</button></>}{(ready(b)||category(b)==="progress")&&<button className={styles.secondary} onClick={()=>open(b,ready(b)?"connect":"progress")}>{ready(b)?"Connect":"View progress"}</button>}<button className={styles.secondary} onClick={()=>open(b,"settings")}>Details</button></div>
              {(!ready(b)||b.state==="hibernated")&&<p className={styles.rowMessage}>{ready(b)&&b.state==="hibernated"?"Scaled to zero · wakes on the next request":b.status_message||labels[phase(b)]||phase(b)}</p>}
            </article>)}
          </div></section>;})}</>:<section className={`${panel.card} ${panel.wide} ${styles.workspaceCard}`} aria-labelledby="sb-empty-heading"><h2 id="sb-empty-heading" className={panel.heading}>Deployments</h2><div className={styles.emptyDeployment}><ProductLogo className={styles.emptyLogo}/><div><h3>{pageCursors.length?"No deployments on this page.":"No Sparkboxes yet."}</h3><p>{canManage?"Deploy your own model or start with an example.":"An owner or admin can deploy a model in this workspace."}</p></div>{canManage&&starterAvailable&&<button type="button" onClick={()=>begin({runtime:"sentence-transformers",model:"BAAI/bge-small-en-v1.5"})}>Try an embedding model</button>}</div></section>}
      </>}
    </>
    </div>
    <div role="tabpanel" id="sparkbox-panel-pricing" aria-labelledby="sparkbox-tab-pricing" hidden={section!=="pricing"} className={ui.tabPanel}>
      <section className={`${panel.card} ${panel.wide}`}><div className={ui.intro}><h2 className={panel.heading}>Compute pricing</h2><p>Pay for active CPU and memory time. There is no compute charge while a Sparkbox is hibernated.</p>{caps?.included_deployments!=null&&caps.additional_deployment_monthly_usd!=null&&<p>The first {caps.included_deployments} deployments in this workspace have no monthly hosting fee. Additional deployments cost ${Number(caps.additional_deployment_monthly_usd).toFixed(2)} each per month, including while hibernated. Compute is billed separately.</p>}{caps?.free_builds_per_day!=null&&caps.additional_build_usd!=null&&<p>{caps.free_builds_per_day} new builds per workspace per UTC day are included. Additional new builds cost ${Number(caps.additional_build_usd).toFixed(2)} each {caps.successful_provision_billing?"after successful completion. Failed builds and cached templates are free.":"at admission. Cached builds are free; provider failures or uncertain submissions may still incur the fixed charge."}</p>}</div>
      <div className={ui.tableScroll} tabIndex={0}><table className={ui.bucketTable}><thead><tr><th>CPU</th><th>Memory</th><th>Active hour</th><th>Active second</th></tr></thead><tbody>{caps?.sizes.map(s=><tr key={key(s)}><td data-label="CPU">{s.vcpus} vCPU</td><td data-label="Memory">{s.ram_gib} GiB</td><td data-label="Active hour">{money(s.usd_per_hour)}</td><td data-label="Active second">${Number(s.usd_per_second).toFixed(7)}</td></tr>)}</tbody></table></div>
      {(!caps||capsError)&&<p className={ui.helperText}>Compute pricing {caps?"may be outdated":"is currently unavailable"}. Refresh to retry.</p>}<p className={ui.helperText}>Initialization, inference and keep-alive consume {caps?.promotional_compute_credits?"wallet credits (including eligible promotional credits)":"paid credits"}. Charges reflect confirmed provider compute time. Full-memory snapshots may retain request data.</p></section>
    </div>
    {(view==="create"||overlay)&&<BucketDialog title={view==="create"?"Create Sparkbox":overlay==="connect"?"Connect to Sparkbox":overlay==="test"?"Test inference":overlay==="progress"?"Deployment progress":"Sparkbox details"} description={view==="create"?"Deploy a model in this workspace.":current?.model_id} busy={busy||testing||deleting} onClose={view==="create"?back:closeOverlay}>
      {view==="create"?<div ref={wizardRef} tabIndex={-1} className={`${styles.wizard} ${styles.modalWizard}`}>
      <ol className={styles.steps} aria-label="Creation steps">{["Runtime","Model","Compute","Review"].map((name,index)=><li key={name} aria-current={step===index+1?"step":undefined} data-done={step>index+1}><span>{step>index+1?"✓":index+1}</span>{name}</li>)}</ol>
      {step>1&&<div className={styles.wizardContext}><span><small>Runtime</small><strong>{chosen?.name}</strong></span>{step>2&&<span><small>Model</small><strong>{model}</strong></span>}{step>3&&selected&&<span><small>Compute</small><strong>{selected.vcpus} vCPU · {selected.ram_gib} GiB</strong></span>}</div>}
      <div className={styles.topline}><button type="button" className={styles.back} disabled={busy||step===1} onClick={()=>{setStep(s=>s-1);setError("");}}>‹ Back</button><span>Step {step} of 4</span></div>
      {alert}
      {step===1&&<><header className={styles.wizardHeading}><h1>Choose a runtime</h1><p>Let Sparkboxes inspect the model or select a framework below.</p></header>
      <button type="button" className={styles.primary} disabled={!caps?.runtimes.some(r=>r.guest_implemented)} onClick={()=>setRuntimeNext("auto")}>Detect runtime automatically</button>
      <div className={styles.runtimeGrid}>{(caps?.runtimes??[]).filter(r=>r.guest_implemented||r.id==="ipxml").map(cap=>{const id=cap.id,r=runtimeDisplay(id);return <button key={id} className={styles.runtimeCard} disabled={!cap.guest_implemented} onClick={()=>setRuntimeNext(id)}><span className={styles.runtimeTop}><RuntimeLogo runtime={id} className={styles.runtimeMark}/><span className={styles.format}>{r.format}</span></span><span className={styles.runtimeTitle}>{r.name}</span><span className={styles.runtimeDescription}>{r.description}</span><span className={styles.runtimeFoot}><span>{runtimeTasks(cap)}</span><b aria-hidden="true">→</b></span></button>})}</div></>}
      {step===2&&<div className={styles.narrow}><header className={styles.wizardHeading}><h1>Choose your model</h1><p>Paste a public Hugging Face repository ID. {runtime==="auto"?"We'll use its metadata and available files to suggest a runtime.":"We'll check if the model works with "+chosen?.name+"."}</p></header><form className={styles.form} onSubmit={e=>{e.preventDefault();void check();}}><label htmlFor="sb-model">Hugging Face model ID</label><input id="sb-model" autoFocus required maxLength={193} value={model} disabled={busy} placeholder="organization/model-name" onChange={e=>{setModel(e.target.value);setReport(null);setError("");}}/>{runtime==="ipxml"&&<div className={styles.recipeUpload}>{caps?.automatic_ipxml_supported&&<div><label className={styles.checkboxRow} htmlFor="sb-auto-recipe"><input id="sb-auto-recipe" type="checkbox" checked={autoRecipe} disabled={busy} onChange={e=>{setAutoRecipe(e.target.checked);clearRecipe();setReport(null);}}/> Generate a numeric tensor recipe automatically</label><p className={styles.muted}>Supported ONNX graphs and compatible graph layouts; supply named tensors to the prediction endpoint. The compatibility check selects the layout. No automatic tokenizer or decoder loop.</p></div>}{!autoRecipe&&<><label htmlFor="sb-recipe">IPXml recipe</label><input id="sb-recipe" type="file" accept=".yaml,.yml,.repy" disabled={busy||readingRecipe} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void uploadRecipe(file);}}/><p className={styles.muted} role="status">{readingRecipe?"Reading recipe…":recipeName?recipeName+" attached":"Upload a typed YAML recipe or static REPY inference program (64 KiB max)."}</p><label htmlFor="sb-artifacts">Repository artifact paths</label><textarea id="sb-artifacts" rows={4} value={artifacts} maxLength={16000} disabled={busy} placeholder={"onnx/model.onnx\ntokenizer.json"} onChange={e=>{setArtifacts(e.target.value);setReport(null);}}/><p className={styles.muted}>One path per line, including each ONNX graph, external weights and processor/tokenizer files required by your recipe. Do not include secrets. Native validation happens during deployment.</p><a href="https://github.com/InferencePort-AI/ipxml/blob/main/docs/docs/recipes.md" target="_blank" rel="noreferrer">Recipe reference</a></>}</div>}{supportsVersions&&<details className={`${styles.recipeUpload} ${styles.advancedRuntime}`}><summary>Advanced runtime configuration</summary>{supportsCustomCode&&<div><label className={styles.checkboxRow} htmlFor="sb-trust-code"><input id="sb-trust-code" type="checkbox" checked={trustModelCode} disabled={busy} onChange={e=>{setTrustModelCode(e.target.checked);setReport(null);setError("");}}/> Allow custom model code</label><p className={styles.muted}>Opt in only if you trust the repository. Its Python code runs in this workspace’s isolated, offline Sparkbox and can process or retain data inside it.</p></div>}<p className={styles.muted}>Automatically resolved by default. Enter an exact release version only to override a library. CPU wheels are selected during the build.</p><div className={styles.libraryGrid}>{caps?.runtime_library_overrides?.filter(p=>p!=="sentence-transformers"||runtime==="sentence-transformers").map(p=><div key={p}><label htmlFor={"sb-library-"+p}>{p}</label><input id={"sb-library-"+p} value={libraryVersions[p]||""} disabled={busy} maxLength={64} placeholder="Auto" onChange={e=>{setLibraryVersions(v=>({...v,[p]:e.target.value}));setReport(null);setError("");}}/></div>)}</div>{invalidVersions&&<p role="alert" className={styles.error}>Enter exact release versions, such as 6.1.0 or 2.8.0+cpu, or leave blank.</p>}{supportsExtras&&<div><label htmlFor="sb-extra-deps">Extra Python dependencies</label><textarea id="sb-extra-deps" rows={4} value={extraDependencies} disabled={busy} maxLength={3900} placeholder={"pillow>=10\neinops\naccelerate"} onChange={e=>{setExtraDependencies(e.target.value);setReport(null);setError("");}}/><p className={styles.muted}>One public PyPI package per line. Optional version constraints. Installed inside the isolated Sparkbox. Use library overrides for core ML packages.</p>{invalidExtras&&<p role="alert" className={styles.error}>Use up to 24 public package requirements, one per line.</p>}</div>}</details>}{runtime==="sentence-transformers"&&<button type="button" className={styles.example} disabled={busy} onClick={()=>setModel("BAAI/bge-small-en-v1.5")}>Try BAAI/bge-small-en-v1.5</button>}{report&&!report.compatible&&<div className={styles.error} role="alert">{report.issues.map((s,i)=><p key={i}>{s}</p>)}</div>}<button className={styles.primary} disabled={busy||!model.trim()||!recipeReady||invalidVersions||invalidExtras}>{busy?"Checking compatibility…":"Check model"}</button></form><p className={styles.muted}>Public models only. You are responsible for following the model's license.</p></div>}
      {step===3&&report&&<><header className={styles.wizardHeading}><h1>Choose a size</h1><p>{model} · {chosen?.name} · {report.manifest.pipeline}{report.estimated_weight_bytes!=null?" · "+(report.estimated_weight_bytes/1048576).toFixed(0)+" MiB weights":""}</p></header>{resolvedRuntime==="ipxml"&&runtime==="auto"&&<p className={styles.muted}>This ONNX graph takes named numeric tensors. You provide preprocessing and output decoding.</p>}<div className={styles.sizeGrid}>{caps?.sizes.map(s=>{const fit=report.compatible_sizes?.some(x=>key(x)===key(s))??true;const rec=report.recommended_size&&key(report.recommended_size)===key(s);return <button className={styles.sizeCard} key={key(s)} aria-pressed={size===key(s)} data-selected={size===key(s)} disabled={!fit||busy} onClick={()=>setSize(key(s))}><span className={styles.sizeHead}>{rec?<span className={styles.recommended}>Recommended</span>:<span>{fit?"CPU instance":"Insufficient RAM"}</span>}<i/></span><h2>{s.vcpus} vCPU</h2><strong>{s.ram_gib} GiB RAM</strong><span className={styles.sizePrice}>{money(s.usd_per_hour)}<small> / active hour</small></span></button>;})}</div><p className={styles.muted}>{report.estimated_ram_bytes?"Estimated memory "+(report.estimated_ram_bytes/1073741824).toFixed(1)+" GiB. ":""}The recommendation includes runtime overhead and estimated weights; memory estimates are not guarantees.</p><div className={styles.wizardFooter}><button className={styles.primary} disabled={busy||!selected||!report.provisionable||!available||!(report.compatible_sizes?.some(x=>key(x)===key(selected))??true)} onClick={()=>setStep(4)}>Continue</button></div></>}
      {step===4&&report&&selected&&<><header className={styles.wizardHeading}><h1>Review deployment</h1><p>Confirm the configuration and billing before creating your endpoint.</p></header><dl className={styles.reviewFacts}><div><dt>Model</dt><dd>{model}</dd></div><div><dt>Runtime</dt><dd>{chosen?.name}</dd></div><div><dt>Pipeline</dt><dd>{report.manifest.pipeline}</dd></div>{supportsVersions&&<div><dt>Library versions</dt><dd>{versionEntries.length?versionEntries.map(([k,v])=>`${k} ${v}`).join(", "):"Automatic"}</dd></div>}{supportsCustomCode&&trustModelCode&&<div><dt>Custom model code</dt><dd>Enabled</dd></div>}{supportsExtras&&extraEntries.length>0&&<div><dt>Extra dependencies</dt><dd>{extraEntries.join(", ")}</dd></div>}{resolvedRuntime==="ipxml"&&<div><dt>Recipe</dt><dd>{runtime==="auto"||autoRecipe?"Automatic graph recipe":recipeName}</dd></div>}<div><dt>Compute</dt><dd>{selected.vcpus} vCPU · {selected.ram_gib} GiB RAM</dd></div><div><dt>Active compute rate</dt><dd>{money(selected.usd_per_hour)} / hour</dd></div><div><dt>Sleeping compute</dt><dd>$0 / hour</dd></div>{caps?.included_deployments!=null&&caps.additional_deployment_monthly_usd!=null&&<div><dt>Monthly hosting</dt><dd>First {caps.included_deployments} included; ${Number(caps.additional_deployment_monthly_usd).toFixed(2)} / month for each additional deployment</dd></div>}{caps?.free_builds_per_day!=null&&caps.additional_build_usd!=null&&<div><dt>Runtime builds</dt><dd>First {caps.free_builds_per_day} per UTC day included; ${Number(caps.additional_build_usd).toFixed(2)} each thereafter</dd></div>}</dl>{caps?.included_deployments!=null&&<p>{caps.successful_provision_billing?"Hosting starts only when a deployment first becomes ready. Failed attempts do not count toward included deployments.":"Additional hosting fees are charged at creation and renewed monthly while the deployment exists."} The free allowance is shared within this workspace.</p>}{caps?.free_builds_per_day!=null&&<p>{caps.successful_provision_billing?"Only successful new builds count toward the daily allowance. Failed builds and cached templates are free.":"New builds are charged at admission after the included allowance; cached builds do not count. Failed or uncertain provider submissions may still incur a build charge."}</p>}<label className={styles.keepAlive}>Keep-alive <select disabled={busy} value={idle} onChange={e=>setIdle(Number(e.target.value))}>{[0,5,15,30,60,120,300].map(n=><option key={n} value={n}>{n?n+"s":"Immediate"}</option>)}</select></label><p className={styles.muted}>{caps?.successful_provision_billing?"Successful initialization, wake-up, inference and keep-alive are billable; failed initialization is free.":"Initialization, wake-up, inference and keep-alive are billable."} Full-memory hibernation may retain request data.</p><div className={styles.wizardFooter}><button className={styles.primary} disabled={busy||!report.provisionable||!available||!(report.compatible_sizes?.some(x=>key(x)===key(selected))??true)} onClick={()=>void deploy()}>{busy?"Creating…":"Deploy Sparkbox"}</button></div></>}
      <div className={styles.wizardCancel}><button type="button" className={styles.secondary} disabled={busy} onClick={back}>Cancel</button></div>
      </div>:<div className={`${styles.root} ${ui.panel} ${styles.modalContent}`}>
        {detailError&&<div role="alert" className={styles.error}>Could not refresh deployment status: {detailError} <button type="button" onClick={()=>setRefresh(n=>n+1)}>Retry status</button></div>}
        {!current?<p role="status">{loaded?"Deployment no longer available.":"Loading deployment…"}</p>:<>
          {overlay==="progress"&&(()=>{
            const p=phase(current),done=ready(current),failed=p==="failed",deleted=p==="deleting";
            const stages=["Request accepted","Build runtime","Load model","Endpoint ready"];
            const active=done?4:current.template_status==="ready"||p==="initializing"?2:["submitting","building","recovering"].includes(p)?1:0;
            return <div className={styles.progressScreen}><div className={done?styles.completeMark:failed||deleted?styles.stopMark:styles.spinner}>{done?"✓":failed?"!":deleted?"−":""}</div><h1>{done?"Your Sparkbox is ready":failed?"Deployment failed":deleted?"Deleting Sparkbox":"Building your Sparkbox"}</h1><p>{current.model_id} · {runtimeDisplay(current.runtime).name}</p><div className={styles.progressTrack} role="progressbar" aria-label="Deployment milestones" aria-valuemin={0} aria-valuemax={4} aria-valuenow={done?4:Math.min(3,active+1)}><span style={{width:((done?4:Math.min(3,active+1))/4*100)+"%"}}/></div><ol className={styles.milestones}>{stages.map((s,i)=><li key={s} data-done={!failed&&!deleted&&(i<active||done)} data-active={!failed&&!deleted&&i===active&&!done}><span aria-hidden="true">{!failed&&!deleted&&(i<active||done)?"✓":i+1}</span>{s}</li>)}</ol><p role="status" className={styles.progressMessage}>{current.status_message||labels[p]||p}</p>{loadError&&<p role="alert">{loadError}</p>}<small>{done?"Send your first inference request.":failed&&current.first_ready_at?"This endpoint previously served inference but is no longer available. Delete it and create a replacement if needed.":failed&&caps?.successful_provision_billing?"Failed provisioning attempts are not listed as Sparkboxes. Failed builds do not incur a build fee or use the hosting allowance.":"Progress reflects confirmed deployment stages, not an estimated completion time. You can close this dialog; deployment continues in the background."}</small><div className={styles.modalActions}><button className={styles.secondary} onClick={()=>setRefresh(n=>n+1)}>Refresh status</button><button className={done?styles.primary:styles.secondary} onClick={()=>setOverlay(done?"connect":"settings")}>{done?"Open Sparkbox":"View details"}</button></div></div>;
          })()}
          {overlay==="connect"&&<div className={styles.modalSections}><section className={styles.modalSection}><h2>Dedicated endpoint</h2><p>Use your {workspace?"organization":"personal"} API key. {current.runtime==="ipxml"?"Send the named JSON inputs declared by your recipe.":"The model ID is optional on this endpoint."} {ready(current)?"Your Sparkbox wakes automatically on request.":"Requests become available when the model is ready."}</p><div className={styles.copyRow}><code>{base+endpoint(current,owner)}</code><Copy value={base+endpoint(current,owner)}/></div>{current.runtime==="ipxml"&&<p className={styles.muted}>Replace the empty JSON object in the example with your recipe’s input fields. Custom recipes use this prediction endpoint, not the standard chat or embedding API.</p>}<details className={styles.help}><summary>Code examples</summary><div className={styles.codeHeader}><button className={styles.secondary} onClick={()=>setLanguage("curl")}>cURL</button><button className={styles.secondary} onClick={()=>setLanguage("python")}>Python</button><Copy value={integrationCode(current,owner,base,language)}/></div><pre>{integrationCode(current,owner,base,language)}</pre>{(imageTask(current)||audioTask(current))&&<p className={styles.muted}>Replace the media placeholder with a base64-encoded file. The Python example reads the file locally.{audioTask(current)?" "+audioHelp(current)+"; the playground converts uploaded WAV files automatically.":" Images must be single-frame PNG, JPEG or WebP, up to 1 megapixel."}</p>}</details></section>{current.runtime!=="ipxml"&&<section className={styles.modalSection}><h2>Model identifier</h2><div className={styles.modelReference}><div><h3>InferencePort model ID</h3><code>sparkbox/{current.id}</code></div><Copy value={"sparkbox/"+current.id} label="Copy model ID"/></div></section>}</div>}
          {overlay==="test"&&<div className={styles.detail}><p>Uses your signed-in account and bills {workspace?"workspace":"personal"} {caps?.promotional_compute_credits?"wallet credits":"paid credits"}.</p>{(imageTask(current)||audioTask(current))&&<div className={styles.mediaUpload}><label htmlFor="sb-media">Upload {imageTask(current)?"image":"audio"}</label><p className={styles.muted}>{imageTask(current)?"PNG, JPEG or WebP · single frame · up to 1 megapixel":audioHelp(current)+" · converted automatically"} · 2 MiB max</p><input id="sb-media" type="file" accept={imageTask(current)?"image/png,image/jpeg,image/webp":".wav,audio/wav,audio/x-wav"} disabled={testing||attaching||!ready(current)} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void attachMedia(current,file);}}/>{(attaching||mediaName)&&<p role="status" className={styles.muted}>{attaching?"Reading file…":mediaName+" attached"}</p>}</div>}{structured(current)&&<p className={styles.muted}>{current.runtime==="ipxml"?"Enter a JSON object matching the inputs declared by your automatic or uploaded recipe.":"Edit the task-specific JSON fields. Media is sent inline as base64; remote URLs are not accepted."}</p>}<textarea aria-label="Inference input" className={structured(current)?styles.jsonInput:undefined} value={input} onChange={e=>{setInput(e.target.value);setMediaName("");}} rows={structured(current)?9:4} maxLength={structured(current)?3*1024*1024:["text-to-audio","text-to-speech"].includes(current.pipeline)?256:8192} disabled={testing||attaching||!ready(current)}/><button className={styles.primary} disabled={testing||attaching||!ready(current)||!input.trim()||(!!workspace&&!["owner","admin","member"].includes(workspace.role))} onClick={()=>void test(current)}>{testing?"Running…":"Run inference"}</button>{testError&&<p role="alert" className={styles.error}>{testError}</p>}{output&&<pre>{output}</pre>}</div>}
          {overlay==="settings"&&<div className={styles.modalSections}><section className={styles.modalSection}><div className={styles.modalHeading}><h2 className={styles.brandHeading}><RuntimeLogo runtime={current.runtime}/>Deployment status</h2><Status box={current}/></div><div className={styles.detailSummary}><div><span>Endpoint</span><strong>{ready(current)?"Ready to serve":labels[phase(current)]||phase(current)}</strong><small>{current.state==="hibernated"&&ready(current)?"Scaled to zero · wakes on demand":current.status_message||"Deployment state"}</small></div><div><span>Settled spend</span><strong>{money(current.compute_credits)}</strong><small>Confirmed compute charges</small></div><div><span>Settled active time</span><strong>{current.active_seconds==null?"—":Number(current.active_seconds).toFixed(1)+"s"}</strong><small>{sizeFor(current)?money(sizeFor(current)?.usd_per_hour)+"/active hour":"Compute rate unavailable"}</small></div></div><p role="status" className={styles.muted}>{current.status_message||labels[phase(current)]}</p>{alert}{loadError&&<p role="alert" className={styles.error}>{loadError}</p>}<div className={styles.modalActions}>{ready(current)?<><button className={styles.secondary} onClick={()=>setOverlay("connect")}>Connect</button><button className={styles.secondary} onClick={()=>setOverlay("test")}>Test inference</button></>:!["failed","deleting"].includes(phase(current))&&<button className={styles.secondary} onClick={()=>setOverlay("progress")}>View build progress</button>}</div></section><section className={styles.modalSection}><h2>Deployment configuration</h2><div className={styles.facts}><span>Runtime</span><strong>{runtimeDisplay(current.runtime).name}</strong><span>Compute</span><strong>{current.vcpus} vCPU · {current.ram_gib} GiB</strong><span>Keep-alive</span><strong>{current.keep_alive_seconds}s</strong><span>Model task</span><strong>{current.pipeline.replaceAll("-"," ")}</strong>{(current.runtime==="transformers"||current.runtime==="sentence-transformers")&&<><span>Library overrides</span><strong>{Object.entries(current.library_versions||{}).map(([k,v])=>`${k} ${v}`).join(", ")||"Automatic / default"}</strong></>}{current.trust_remote_code&&<><span>Custom model code</span><strong>Enabled</strong></>}{!!current.extra_dependencies?.length&&<><span>Extra dependencies</span><strong>{current.extra_dependencies.join(", ")}</strong></>}<span>Active compute rate</span><strong>{sizeFor(current)?money(sizeFor(current)?.usd_per_hour)+"/h":"—"}</strong></div></section>{canManage&&<section className={styles.modalSection}><h2>Deployment lifecycle</h2><div className={styles.danger}>{confirmDelete?<><p>Delete this deployment? Provider cleanup and outstanding settlement run automatically.</p><button className={styles.secondary} disabled={deleting} onClick={()=>setConfirmDelete(false)}>Cancel</button><button className={styles.delete} disabled={deleting} onClick={()=>void remove(current)}>Confirm deletion</button></>:<button className={styles.delete} disabled={current.desired_state==="deleted"} onClick={()=>setConfirmDelete(true)}>Delete Sparkbox</button>}</div></section>}</div>}
        </>}
      </div>}
    </BucketDialog>}
  </div>;
}
export default function SparkboxesPanel({session,apiBase,workspace=null}:{session:any;apiBase:string;workspace?:Workspace}){
  if(!session?.access_token)return <p>Sign in to manage Sparkboxes.</p>;
  return <WorkspacePanel key={(workspace?.id||session.user?.id||"personal")+"|"+apiBase} token={session.access_token} apiBase={apiBase} workspace={workspace} userId={session.user?.id||""}/>;
}
