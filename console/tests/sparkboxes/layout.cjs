const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const http=require("node:http");
const esbuild=require("esbuild");
const {chromium}=require("@playwright/test");

// A valid legacy 8-bit, 8 kHz mono WAV, not just a RIFF signature.
function legacyWav(seconds=1){
  const frames=8000*seconds,buffer=Buffer.alloc(44+frames,128);
  buffer.write("RIFF",0);buffer.writeUInt32LE(buffer.length-8,4);buffer.write("WAVEfmt ",8);
  buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22);
  buffer.writeUInt32LE(8000,24);buffer.writeUInt32LE(8000,28);buffer.writeUInt16LE(1,32);buffer.writeUInt16LE(8,34);
  buffer.write("data",36);buffer.writeUInt32LE(frames,40);
  return buffer;
}
function assertNormalizedWav(value,rate=16000){
  const b=Buffer.from(value,"base64");
  assert.equal(b.toString("ascii",0,4),"RIFF");assert.equal(b.toString("ascii",8,12),"WAVE");
  assert.equal(b.readUInt16LE(20),1);assert.equal(b.readUInt16LE(22),1);
  assert.equal(b.readUInt32LE(24),rate);assert.equal(b.readUInt16LE(34),16);
  assert.equal(b.readUInt32LE(40),rate*2);assert.equal(b.length,44+rate*2);
}

(async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),"sparkboxes-ui-"));
  const owner="11111111-1111-4111-8111-111111111111";
  const id="22222222-2222-4222-8222-222222222222";
  const sizes=[{vcpus:1,ram_gib:1,usd_per_hour:"0.0666",usd_per_second:"0.0000185"},{vcpus:1,ram_gib:2,usd_per_hour:"0.0828",usd_per_second:"0.000023"},{vcpus:2,ram_gib:4,usd_per_hour:"0.1656",usd_per_second:"0.000046"}];
  const caps={create_idempotency:true,custom_model_code_supported:true,automatic_ipxml_supported:true,extra_dependencies_supported:true,max_extra_dependencies:24,successful_provision_billing:true,runtime_library_overrides:["torch","transformers","sentence-transformers","torchvision","torchaudio"],sizes,runtimes:[...["llama.cpp","transformers","sentence-transformers","faster-whisper","kokoro","transcribe.cpp","onnx-mask","ipxml","audio.cpp-supertonic","audio.cpp-kitten","audio.cpp-piper","audio.cpp-pocket-small","audio.cpp-pocket","audio.cpp-kokoro","audio.cpp-moonshine","audio.cpp-parakeet","audio.cpp-silero","audio.cpp-demucs","future-engine"].map(id=>({id,guest_implemented:true,pipelines:id==="future-engine"?["text-classification"]:[]})),{id:"disabled-engine",guest_implemented:false,pipelines:["text-generation"]}],provisioning_enabled:true,management_enabled:true,runtime_enabled:true,can_manage:true,workspace_id:owner};
  const box={id,workspace_id:owner,model_id:"BAAI/bge-small-en-v1.5",runtime:"sentence-transformers",pipeline:"feature-extraction",vcpus:1,ram_gib:2,keep_alive_seconds:15,state:"queued",phase:"building",ready:false,template_status:"building",status_message:"Building runtime image"};
  await esbuild.build({entryPoints:[path.join(__dirname,"harness.tsx")],bundle:true,outfile:path.join(temp,"app.js"),jsx:"automatic",loader:{".css":"css",".module.css":"local-css"},define:{"process.env.NODE_ENV":'"development"'}});
  const server=http.createServer((req,res)=>{
    if(req.url==="/app.js"||req.url==="/app.css"){res.setHeader("Content-Type",req.url.endsWith(".js")?"text/javascript":"text/css");res.end(fs.readFileSync(path.join(temp,req.url.slice(1))));return;}
    res.setHeader("Content-Type","text/html");res.end('<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    for(const width of [320,393,450,800,1440])for(const theme of ["light","dark"]){
      const page=await browser.newPage({viewport:{width,height:1000}});
      let createKey=null,createAttempts=0,deployed=false,completed=false,detailCompleted=false,detailUnavailable=false,mixed=false,failedSecond=false,previouslyReadyFailure=false,taskFixtures=false,paginationFixture=false,predictions=0,capsFail=true;
      try{
        await page.route("**/api/**",async route=>{
          const p=new URL(route.request().url()).pathname;
          let data;
          if(p.endsWith("/capabilities")){if(capsFail){await route.fulfill({status:503,json:{detail:"Temporary capability outage"}});return;}data=caps;}
          else if(p.endsWith("/compatibility")){if(route.request().postDataJSON().runtime==="sentence-transformers")assert.deepEqual(route.request().postDataJSON().extra_dependencies,["pillow>=10","einops"]);data={compatible:true,provisionable:true,issues:[],manifest:{runtime:route.request().postDataJSON().runtime==="auto"?"ipxml":"sentence-transformers",pipeline:route.request().postDataJSON().runtime==="auto"?"custom":"feature-extraction",revision:"a".repeat(40)},estimated_weight_bytes:134000000,estimated_ram_bytes:1800000000,recommended_size:{vcpus:1,ram_gib:2},compatible_sizes:sizes.slice(1)};}
          else if(p.endsWith("/sparkboxes")&&route.request().method()==="POST"){assert.equal(route.request().postDataJSON().ram_gib,2);assert.equal(route.request().postDataJSON().keep_alive_seconds,30);assert.deepEqual(route.request().postDataJSON().extra_dependencies,["pillow>=10","einops"]);const key=route.request().headers()["idempotency-key"];assert.match(key,/^[0-9a-f-]{36}$/i);createAttempts++;if(createAttempts===1){createKey=key;deployed=true;await route.fulfill({status:503,json:{detail:"Creation response lost"}});return;}assert.equal(key,createKey,"Uncertain creation must reuse the original key");deployed=true;data=box;}
          else if(p.endsWith("/sparkboxes")&&paginationFixture){const cursor=new URL(route.request().url()).searchParams.get("cursor");assert(cursor===null||cursor==="older+page");data={data:[{...box,id:cursor?"older":"newer",model_id:cursor?"example/older":"example/newer",state:"hibernated",phase:"ready",ready:true}],next_cursor:cursor?null:"older+page"};}
          else if(p.endsWith("/sparkboxes"))data={data:taskFixtures?[...["question-answering","zero-shot-classification","image-classification","automatic-speech-recognition","voice-activity-detection","audio-to-audio"].map((pipeline,i)=>({...box,id:"task-"+i,model_id:"example/"+pipeline,runtime:"transformers",pipeline,state:"hibernated",phase:"ready",ready:true,template_status:"ready",status_message:"Ready to call"}))]:deployed?[completed?{...box,state:"hibernated",phase:"ready",ready:true,template_status:"ready",status_message:"Ready to call"}:box,...(mixed?[...(!failedSecond?[{...box,id:"33333333-3333-4333-8333-333333333333",model_id:"sentence-transformers/all-MiniLM-L6-v2"}]:[]),{...box,id:"44444444-4444-4444-8444-444444444444",model_id:"example/failed-model",state:"failed",phase:"failed",status_message:"Build failed"},...(previouslyReadyFailure?[{...box,id:"55555555-5555-4555-8555-555555555555",model_id:"example/previously-ready",state:"failed",phase:"failed",ready:false,first_ready_at:"2026-12-10T00:00:00Z",status_message:"Deployment stopped"}]:[])]:[])]:[]};
          else if(p.endsWith("/sparkboxes/"+id)){if(detailUnavailable){await route.fulfill({status:503,json:{detail:"Detail temporarily unavailable"}});return;}data=detailCompleted||completed?{...box,state:"hibernated",phase:"ready",ready:true,template_status:"ready",status_message:"Ready to call"}:box;}
          else if(/\/sparkboxes\/task-[0-5]$/.test(p)){const i=Number(p.slice(-1));const pipeline=["question-answering","zero-shot-classification","image-classification","automatic-speech-recognition","voice-activity-detection","audio-to-audio"][i];data={...box,id:"task-"+i,model_id:"example/"+pipeline,runtime:"transformers",pipeline,state:"hibernated",phase:"ready",ready:true,template_status:"ready",status_message:"Ready to call"};}
          else if(p.endsWith("/sparkboxes/33333333-3333-4333-8333-333333333333"))data={...box,id:"33333333-3333-4333-8333-333333333333",model_id:"sentence-transformers/all-MiniLM-L6-v2",...(failedSecond?{state:"failed",phase:"failed",status_message:"Build failed"}:{})};
          else if(p.endsWith("/embeddings"))data={data:[{embedding:[.1,.2]}]};
          else if(p.endsWith("/predict")){const payload=route.request().postDataJSON();predictions++;if(p.includes("/task-0/"))assert.deepEqual(payload,{question:"What color is the sky?",context:"The sky is blue."});if(p.includes("/task-1/"))assert.deepEqual(payload.candidate_labels,["positive","negative"]);if(p.includes("/task-2/"))assert.equal(payload.image_base64,"iVBORw0KGgo=");if(p.includes("/task-3/")||p.includes("/task-4/"))assertNormalizedWav(payload.audio_base64);if(p.includes("/task-5/"))assertNormalizedWav(payload.audio_base64,44100);data={data:{result:"fixture result"}};}
          else {await route.fulfill({status:404,json:{detail:"Unknown fixture route"}});return;}
          await route.fulfill({json:data});
        });
        await page.route(/^https:\/\/(raw\.githubusercontent\.com|avatars\.githubusercontent\.com|huggingface\.co|onnxruntime\.ai|dpixehhdbtzsbckfektd\.supabase\.co)\//,route=>route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>'}));
        await page.goto("http://127.0.0.1:"+server.address().port);
        await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
        await page.getByText("No Sparkboxes yet.",{exact:false}).waitFor();
        const capAlert=page.getByRole("alert").filter({hasText:"Could not load Sparkbox capabilities: Temporary capability outage"});
        await capAlert.waitFor();
        assert(await page.getByRole("button",{name:"Create Sparkbox",exact:true}).isDisabled());
        capsFail=false;
        await capAlert.getByRole("button",{name:"Retry",exact:true}).click();
        await capAlert.waitFor({state:"hidden"});
        assert(await page.getByRole("button",{name:"Create Sparkbox",exact:true}).isEnabled());
        const overview=page.getByRole("region",{name:"Your Sparkboxes",exact:true});
        const empty=page.getByRole("region",{name:"Deployments",exact:true});
        const introduction=page.locator("section").filter({has:page.getByRole("heading",{name:"Sparkboxes",exact:true})});
        await overview.waitFor();await empty.waitFor();await introduction.waitFor();
        assert.equal(await overview.getByText("No Sparkboxes yet.",{exact:true}).count(),0,"Empty deployments must be in a separate card");
        assert.equal(await introduction.getByText("Deployment lifecycle",{exact:true}).count(),1,"Product guidance belongs in the introduction");
        assert.equal(await page.getByRole("heading",{name:"About Sparkboxes",exact:true}).count(),0);
        await page.getByRole("button",{name:"Try an embedding model"}).click();
        await page.getByRole("dialog",{name:"Create Sparkbox",exact:true}).getByLabel("Hugging Face model ID").waitFor();
        assert.equal(await page.getByLabel("Hugging Face model ID").inputValue(),"BAAI/bge-small-en-v1.5");
        await page.keyboard.press("Escape");
        await page.getByRole("dialog",{name:"Create Sparkbox",exact:true}).waitFor({state:"hidden"});
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        await page.getByRole("button",{name:"Create Sparkbox",exact:true}).click();
        const wizard=page.getByRole("dialog",{name:"Create Sparkbox",exact:true});
        await wizard.waitFor();
        assert.equal(await page.locator("#sb-overview-heading").count(),1,"Workspace must stay mounted beneath the creation wizard");
        assert.equal(await wizard.getAttribute("aria-modal"),"true");
        const cards=wizard.getByRole("button").filter({hasText:/GGUF|PTH|ONNX|CTranslate2|SafeTensors|YAML \/ REPY|Model artifacts/});
        assert.equal(await cards.count(),caps.runtimes.filter(r=>r.guest_implemented||r.id==="ipxml").length);
        for(const name of ["audio.cpp (Supertonic)","audio.cpp (KittenTTS)","audio.cpp (Piper)","audio.cpp (PocketTTS Small)","audio.cpp (PocketTTS)","audio.cpp (Kokoro)","audio.cpp (Moonshine)","audio.cpp (Parakeet)","audio.cpp (Silero VAD)","audio.cpp (Demucs)","future-engine"])assert.equal(await cards.filter({has:page.getByText(name,{exact:true})}).count(),1);
        assert.equal(await wizard.getByText("disabled-engine",{exact:true}).count(),0);
        assert.equal(await wizard.getByText("Chatterbox",{exact:true}).count(),0);
        assert.equal(await wizard.getByText("XTTS",{exact:true}).count(),0);
        assert.equal(await wizard.getByText("qwentts.cpp",{exact:true}).count(),0);
        assert.equal(await cards.filter({hasText:"future-engine"}).getByText("text classification",{exact:true}).count(),1);
        const logoSources=await cards.evaluateAll(items=>items.flatMap(el=>Array.from(el.querySelectorAll("img")).map(img=>img.getAttribute("src"))));
        assert(logoSources.some(src=>src.includes("llama-brand")&&src.includes("icon-light.svg")));
        assert(logoSources.some(src=>src.includes("llama-brand")&&src.includes("icon-dark.svg")));
        assert(logoSources.some(src=>src.includes("huggingface.co/front/assets/huggingface_logo.svg")));
        assert(logoSources.some(src=>src.includes("sentence-transformers/main/docs/img/logo.svg")));
        assert(logoSources.some(src=>src.includes("inferenceport-ai-logo.png")));
        assert(logoSources.some(src=>src.includes("ORT_icon_for_light_bg.svg")));
        assert(logoSources.some(src=>src.includes("ORT_icon_for_dark_bg.svg")));
        for(const name of ["audio.cpp (Supertonic)","audio.cpp (KittenTTS)","audio.cpp (Piper)","audio.cpp (PocketTTS Small)","audio.cpp (PocketTTS)","audio.cpp (Kokoro)","audio.cpp (Moonshine)","audio.cpp (Parakeet)","audio.cpp (Silero VAD)","audio.cpp (Demucs)"]){
          const card=cards.filter({has:page.getByText(name,{exact:true})});
          assert.equal(await card.locator("img").count(),1,"Missing audio runtime logo: "+name);
        }
        for(const card of await cards.all()){
          const logos=await card.locator("img").count();
          assert.equal(await card.locator("img:visible").count(),logos?1:0,"Each branded runtime has exactly one visible theme-appropriate logo");
        }
        for(const card of await cards.all()){
          const info=await card.evaluate(el=>{
            const b=el.getBoundingClientRect();
            const content=[...el.querySelectorAll("span")].map(x=>{const r=x.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,scroll:x.scrollWidth,client:x.clientWidth};});
            return {left:b.left,right:b.right,scroll:el.scrollWidth,client:el.clientWidth,wrap:getComputedStyle(el).whiteSpace,content};
          });
          assert.equal(info.wrap,"normal");
          assert(info.scroll<=info.client+1,"Runtime card overflows");
          assert(info.content.every(c=>c.left>=info.left-1&&c.right<=info.right+1),"Runtime card text escapes its bounds");
        }
        assert(await wizard.evaluate(el=>el.getBoundingClientRect().width<=innerWidth),"Wizard exceeds viewport");
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Page horizontally overflows");
        await wizard.getByRole("button",{name:"Detect runtime automatically"}).click();
        await wizard.getByLabel("Hugging Face model ID").fill("example/graph");
        await wizard.getByRole("button",{name:"Check model",exact:true}).click();
        await wizard.getByText(/takes named numeric tensors/).waitFor();
        await wizard.getByRole("button",{name:"Continue",exact:true}).click();
        await wizard.getByText("Automatic graph recipe",{exact:true}).waitFor();
        await wizard.getByText("custom",{exact:true}).waitFor();
        assert.equal(deployed,false);
        await page.keyboard.press("Escape");
        await wizard.waitFor({state:"hidden"});
        await page.getByRole("button",{name:"Create Sparkbox",exact:true}).click();
        await wizard.getByRole("button",{name:/IPXml/}).click();
        await wizard.getByLabel("Hugging Face model ID").fill("example/model");
        assert(await wizard.getByRole("button",{name:"Check model",exact:true}).isDisabled());
        const autoRecipe=wizard.getByLabel("Generate a numeric tensor recipe automatically");
        assert(await autoRecipe.evaluate(el=>{const b=el.getBoundingClientRect();return b.width>=16&&b.width<=22&&b.height>=16&&b.height<=22;}),"Automatic recipe checkbox must remain compact");
        if(await autoRecipe.isChecked())await autoRecipe.uncheck();
        await wizard.getByLabel("IPXml recipe", {exact:true}).setInputFiles({name:"model.repy",mimeType:"text/plain",buffer:Buffer.from("example recipe")});
        await wizard.getByText("model.repy attached",{exact:true}).waitFor();
        assert(await wizard.getByRole("button",{name:"Check model",exact:true}).isDisabled());
        await wizard.getByLabel("Repository artifact paths").fill("onnx/model.onnx\ntokenizer.json");
        assert(await wizard.getByRole("button",{name:"Check model",exact:true}).isEnabled());
        await wizard.getByRole("button",{name:"Cancel",exact:true}).click();
        await wizard.waitFor({state:"hidden"});
        assert(await page.getByRole("button",{name:"Create Sparkbox",exact:true}).evaluate(el=>document.activeElement===el),"Creation returns focus to its trigger");
        await page.getByRole("button",{name:"Create Sparkbox",exact:true}).click();
        await wizard.getByRole("button",{name:/Sentence Transformers/}).click();
        await wizard.getByLabel("Hugging Face model ID").fill("BAAI/bge-small-en-v1.5");
        const advanced=wizard.locator("details").filter({has: page.getByText("Advanced runtime configuration",{exact:true})});
        assert.equal(await advanced.evaluate(el=>el.open),false,"Advanced settings are collapsed initially");
        await wizard.getByText("Advanced runtime configuration",{exact:true}).click();
        const trust=wizard.getByRole("checkbox",{name:"Allow custom model code"});
        assert.equal(await trust.isChecked(),false,"Custom code must remain opt-in");
        assert(await trust.evaluate(el=>{const b=el.getBoundingClientRect();return b.width>=16&&b.width<=22&&b.height>=16&&b.height<=22&&getComputedStyle(el.parentElement).display==="flex";}),"Custom code checkbox must be compact and inline");
        await trust.check();await trust.uncheck();
        const torch=await wizard.getByLabel("torch",{exact:true}).boundingBox();
        const transformers=await wizard.getByLabel("transformers",{exact:true}).boundingBox();
        assert(torch&&transformers);
        if(width>700)assert(Math.abs(torch.y-transformers.y)<2,"Desktop library inputs share a row");
        else assert(transformers.y>torch.y,"Mobile library inputs stack");
        assert(await advanced.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Advanced runtime configuration overflows");
        await wizard.getByLabel("Extra Python dependencies").fill("pillow>=10\neinops");
        await wizard.getByRole("button",{name:"Check model",exact:true}).click();
        await wizard.getByRole("heading",{name:"Choose a size"}).waitFor();
        assert(await wizard.getByRole("button",{name:/Recommended/}).getAttribute("aria-pressed")==="true");
        assert(await wizard.getByRole("button",{name:/Insufficient RAM/}).isDisabled());
        await wizard.getByRole("button",{name:"Continue",exact:true}).click();
        await wizard.getByRole("heading",{name:"Review deployment"}).waitFor();
        assert.equal(deployed,false,"Review must not deploy automatically");
        await wizard.getByRole("button",{name:/Back/}).click();
        await wizard.getByRole("heading",{name:"Choose a size"}).waitFor();
        await wizard.getByRole("button",{name:"Continue",exact:true}).click();
        await wizard.getByLabel("Keep-alive").selectOption("30");
        await wizard.getByRole("button",{name:"Deploy Sparkbox",exact:true}).click();
        await wizard.getByText("Creation response lost",{exact:true}).waitFor();
        await wizard.getByRole("button",{name:"Deploy Sparkbox",exact:true}).click();
        await wizard.waitFor({state:"hidden"});
        assert.equal(createAttempts,2);
        const progress=page.getByRole("dialog",{name:"Deployment progress",exact:true});
        await progress.getByRole("heading",{name:"Building your Sparkbox"}).waitFor();
        assert.equal(await progress.getByRole("progressbar").getAttribute("aria-valuenow"),"2");
        assert.equal(await page.locator("#sb-overview-heading").count(),1,"Deployment page remains mounted behind progress");
        await progress.getByRole("button",{name:"Close dialog"}).click();
        await progress.waitFor({state:"hidden"});
        await page.getByRole("button",{name:"View progress",exact:true}).click();
        await progress.waitFor();
        detailUnavailable=true;
        await progress.getByRole("button",{name:"Refresh status",exact:true}).click();
        await progress.getByRole("alert").filter({hasText:"Detail temporarily unavailable"}).waitFor();
        detailUnavailable=false;detailCompleted=true;
        await progress.getByRole("button",{name:"Retry status",exact:true}).click();
        await progress.getByRole("heading",{name:"Your Sparkbox is ready"}).waitFor();
        assert.equal(await progress.getByRole("alert").filter({hasText:"Detail temporarily unavailable"}).count(),0);
        completed=true;
        await progress.getByRole("button",{name:"Open Sparkbox",exact:true}).click();
        const connect=page.getByRole("dialog",{name:"Connect to Sparkbox",exact:true});
        await connect.getByText("/spark/"+owner+"/"+id+"/v1/embeddings",{exact:false}).first().waitFor();
        assert.equal(await page.locator("#sb-overview-heading").count(),1);
        assert(await connect.evaluate(el=>el.getBoundingClientRect().width<=innerWidth+1),"Overlay exceeds viewport");
        await connect.getByRole("button",{name:"Copy",exact:true}).waitFor();
        await connect.getByRole("button",{name:"Copy model ID",exact:true}).waitFor();
        assert.equal(await connect.getByRole("heading",{name:"Deployment configuration",exact:true}).count(),0,"Connect dialog should focus on endpoint integration");
        await connect.getByText("Code examples",{exact:true}).click();
        await connect.getByRole("button",{name:"Python",exact:true}).click();
        await connect.getByText("import os, json, requests",{exact:false}).waitFor();
        await page.keyboard.press("Escape");
        await connect.waitFor({state:"hidden"});
        await page.getByLabel("Status",{exact:true}).selectOption("ready");
        const search=page.getByLabel("Search deployments");
        assert.equal(await overview.getByLabel("Search deployments").count(),1,"Search belongs in the workspace overview");
        assert.equal(await overview.getByLabel("Status",{exact:true}).count(),1);
        assert.equal(await page.getByRole("heading",{name:"Find deployments",exact:true}).count(),0);
        await search.fill("BAAI");
        await page.getByRole("button",{name:"Copy URL",exact:true}).waitFor();
        await page.getByText("Scaled to zero · wakes on the next request",{exact:true}).waitFor();
        const testTrigger=page.getByRole("button",{name:"Test",exact:true});
        await testTrigger.click();
        const testDialog=page.getByRole("dialog",{name:"Test inference",exact:true});
        await testDialog.getByRole("button",{name:"Run inference",exact:true}).click();
        await testDialog.getByText('"embedding"',{exact:false}).waitFor();
        await testDialog.getByRole("button",{name:"Close dialog"}).click();
        await testDialog.waitFor({state:"hidden"});
        assert.equal(await search.inputValue(),"BAAI","Search survives overlay close");
        assert.equal(await page.getByLabel("Status",{exact:true}).inputValue(),"ready");
        assert(await testTrigger.evaluate(el=>document.activeElement===el),"Focus returns to action trigger");
        await page.getByRole("button",{name:"Details",exact:true}).click();
        const details=page.getByRole("dialog",{name:"Sparkbox details",exact:true});
        await details.getByText("Ready to serve",{exact:true}).waitFor();
        await details.getByRole("heading",{name:"Deployment configuration",exact:true}).waitFor();
        await details.getByRole("button",{name:"Delete Sparkbox",exact:true}).click();
        await details.getByRole("button",{name:"Cancel",exact:true}).click();
        assert.equal(await details.getByRole("button",{name:"Confirm deletion",exact:true}).count(),0);
        await details.getByRole("button",{name:"Close dialog"}).click();
        await details.waitFor({state:"hidden"});
        await page.getByLabel("Status",{exact:true}).selectOption("attention");
        await page.getByText("No deployments match these filters.",{exact:false}).waitFor();
        await page.getByRole("button",{name:"Clear filters"}).click();
        await page.getByRole("button",{name:"Connect",exact:true}).click();
        await connect.waitFor();
        await connect.getByRole("button",{name:"Close dialog"}).click();
        await connect.waitFor({state:"hidden"});
        mixed=true;
        await page.getByRole("button",{name:"Refresh",exact:true}).click();
        const readyGroup=page.getByRole("region",{name:"Ready deployments (1)",exact:true});
        const progressGroup=page.getByRole("region",{name:"Deployments in progress (1)",exact:true});
        const attentionGroup=page.getByRole("region",{name:"Needs attention (1)",exact:true});
        await readyGroup.waitFor();await progressGroup.waitFor();assert.equal(await attentionGroup.count(),0,"Failed builds must not appear in the deployment list");
        assert.equal(await readyGroup.getByRole("article").count(),1);
        assert.equal(await progressGroup.getByRole("article").count(),1);
        assert.equal(await page.getByText("example/failed-model",{exact:true}).count(),0);
        const longRow=progressGroup.getByRole("article");
        const longName=longRow.getByRole("button",{name:"sentence-transformers/all-MiniLM-L6-v2",exact:true});
        await longName.waitFor();
        assert(await longRow.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Long deployment ID overflows card");
        assert(await longName.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Long deployment ID does not wrap");
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Deployment list overflows viewport");
        await page.getByLabel("Search deployments").fill("failed-model");
        await readyGroup.waitFor({state:"hidden"});await progressGroup.waitFor({state:"hidden"});await page.getByText("No deployments match these filters.",{exact:false}).waitFor();
        await page.getByLabel("Search deployments").fill("");
        await readyGroup.waitFor();
        await progressGroup.getByRole("button",{name:"View progress",exact:true}).click();
        failedSecond=true;
        await progress.getByRole("button",{name:"Refresh status",exact:true}).click();
        await progress.getByRole("heading",{name:"Deployment failed"}).waitFor();
        await progress.getByText("Build failed",{exact:true}).waitFor();
        await progress.getByRole("button",{name:"Close dialog"}).click();
        await progressGroup.waitFor({state:"hidden"});
        previouslyReadyFailure=true;
        await page.getByRole("button",{name:"Refresh",exact:true}).click();
        await attentionGroup.waitFor();
        const failedRow=attentionGroup.getByRole("article").filter({hasText:"example/previously-ready"});
        await failedRow.waitFor();
        assert.equal(await failedRow.getByRole("button",{name:"Test",exact:true}).count(),0);
        assert.equal(await failedRow.getByText("Deployment stopped",{exact:true}).count(),1);
        assert.equal(await page.getByText("example/failed-model",{exact:true}).count(),0);
        taskFixtures=true;
        await page.getByRole("button",{name:"Refresh",exact:true}).click();
        for(const task of ["question-answering","zero-shot-classification","image-classification","automatic-speech-recognition","voice-activity-detection","audio-to-audio"]){
          await search.fill(task);
          const row=page.getByRole("article").filter({hasText:"example/"+task});
          await row.waitFor();
          await row.getByRole("button",{name:"Connect",exact:true}).click();
          await connect.getByText("Code examples",{exact:true}).click();
          const code=connect.locator("pre");
          assert((await code.textContent()).includes("/predict"));
          const media=task==="image-classification"?"image_base64":["automatic-speech-recognition","voice-activity-detection","audio-to-audio"].includes(task)?"audio_base64":null;
          assert((await code.textContent()).includes(media|| (task==="question-answering"?"question":"candidate_labels")));
          await connect.getByRole("button",{name:"Python",exact:true}).click();
          assert((await code.textContent()).includes("json.loads"));
          if(media)assert((await code.textContent()).includes("Path("));
          await connect.getByRole("button",{name:"Close dialog"}).click();
          await row.getByRole("button",{name:"Test",exact:true}).click();
          const input=testDialog.getByLabel("Inference input");
          const initial=JSON.parse(await input.inputValue());
          if(media){
            assert(initial[media].startsWith("BASE64_"));
            const before=predictions;
            await testDialog.getByRole("button",{name:"Run inference"}).click();
            await testDialog.getByText("Upload a media file first.",{exact:true}).waitFor();
            assert.equal(predictions,before);
            const chooser=testDialog.locator('input[type="file"]');
            const image=media==="image_base64";
            await chooser.setInputFiles({name:image?"image.png":"audio.wav",mimeType:image?"image/png":"audio/wav",buffer:Buffer.alloc(2*1024*1024+1)});
            await testDialog.getByText("Choose a nonempty file of at most 2 MiB.",{exact:true}).waitFor();
            if(!image){
              await chooser.setInputFiles({name:"invalid.wav",mimeType:"audio/wav",buffer:Buffer.from("RIFF")});
              await testDialog.getByText("Choose a valid WAV audio file.",{exact:true}).waitFor();
              await chooser.setInputFiles({name:"long.wav",mimeType:"audio/wav",buffer:legacyWav(21)});
              await testDialog.getByText(`Audio must be nonempty and at most ${task==="audio-to-audio"?3:20} seconds.`,{exact:true}).waitFor();
              assert.equal(predictions,before);
            }
            await chooser.setInputFiles({name:image?"image.png":"audio.wav",mimeType:image?"image/png":"audio/wav",buffer:image?Buffer.from("iVBORw0KGgo=","base64"):legacyWav()});
            await testDialog.getByText(image?"image.png attached":"audio.wav attached",{exact:true}).waitFor();
            if(image)assert.equal(JSON.parse(await input.inputValue())[media],"iVBORw0KGgo=");
            else assertNormalizedWav(JSON.parse(await input.inputValue())[media],task==="audio-to-audio"?44100:16000);
            await chooser.setInputFiles({name:image?"oversized.png":"oversized.wav",mimeType:image?"image/png":"audio/wav",buffer:Buffer.alloc(2*1024*1024+1)});
            await testDialog.getByText("Choose a nonempty file of at most 2 MiB.",{exact:true}).waitFor();
            assert(JSON.parse(await input.inputValue())[media].startsWith("BASE64_"));
            await testDialog.getByRole("button",{name:"Run inference"}).click();
            await testDialog.getByText("Upload a media file first.",{exact:true}).waitFor();
            assert.equal(predictions,before);
            await chooser.setInputFiles({name:image?"image.png":"audio.wav",mimeType:image?"image/png":"audio/wav",buffer:image?Buffer.from("iVBORw0KGgo=","base64"):legacyWav()});
            await testDialog.getByText(image?"image.png attached":"audio.wav attached",{exact:true}).waitFor();
          }else{
            await input.fill("[]");
            const before=predictions;
            await testDialog.getByRole("button",{name:"Run inference"}).click();
            await testDialog.getByText("Enter a JSON object.",{exact:true}).waitFor();
            assert.equal(predictions,before);
            await input.fill(JSON.stringify(initial));
          }
          await testDialog.getByRole("button",{name:"Run inference"}).click();
          await testDialog.getByText("fixture result",{exact:false}).waitFor();
          await testDialog.getByRole("button",{name:"Close dialog"}).click();
          assert.equal(await search.inputValue(),task);
        }
        assert.equal(predictions,6);
        await search.fill("");
        paginationFixture=true;
        await page.getByRole("button",{name:"Refresh",exact:true}).click();
        await page.getByRole("button",{name:"example/newer",exact:true}).waitFor();
        await page.getByRole("button",{name:"Next page",exact:true}).click();
        await page.getByRole("button",{name:"example/older",exact:true}).waitFor();
        assert.equal(await page.getByRole("button",{name:"example/newer",exact:true}).count(),0);
        await page.getByRole("button",{name:"Previous page",exact:true}).click();
        await page.getByRole("button",{name:"example/newer",exact:true}).waitFor();
        await page.getByRole("tab",{name:"Pricing",exact:true}).click();
        await page.getByRole("heading",{name:"Compute pricing"}).waitFor();
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        console.log("PASS Sparkboxes wizard and layout "+width+" "+theme);
      }finally{await page.close();}
    }
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1);});
