/**
 * Marketing regression contracts for the editorial homepage and its material successor.
 * These tests deliberately validate retained user journeys rather than removed mock UIs.
 */
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const home=read("index.html");
const navbar=read("components/ip-navbar.js");
const css=read("styles/landing.css");
const ids=[...home.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
const has=id=>ids.includes(id);
const section=(start,end)=>home.slice(home.indexOf(start),end?home.indexOf(end,home.indexOf(start)):undefined);
const material=home.includes('class="material-site"')||home.includes('class="material-storm"');

test("homepage preserves unique semantic anchors and navbar destinations",()=>{
 assert.equal(new Set(ids).size,ids.length,"Duplicate ID");
 for(const id of ["main-content","customers","products","api","catalog","agents","shield","deploy","buckets","compute-storage","console","organizations","pricing","quickstart","lp-topology"])assert.ok(has(id),"Missing #"+id);
 for(const [,anchor] of navbar.matchAll(/\/index\.html#([a-z-]+)/g))assert.ok(has(anchor),"Navbar targets missing #"+anchor);
 assert.match(home,/<main class="lp" id="main-content">/);
 assert.match(home,/href="#main-content"/);
});
test("hero describes the platform and provides functional next steps",()=>{
 const hero=section('<section class="lp-hero"','id="customers"');
 assert.match(hero,/<h1 id="lp-title">AI models and<br \/><em>managed infrastructure\.<\/em><\/h1>/);
 assert.match(hero,/href="\/console"/);
 assert.match(hero,/data-demo-open/);
 assert.match(hero,/<dl class="lp-hero-metrics"/);
 for(const metric of ["data-home-model-count","1.2B","1k+","Model modalities"])assert.ok(hero.includes(metric),metric);
 assert.ok(material?hero.includes('class="lp-hero-product"'):hero.includes('class="lp-hero-signature"'));
 if(material){
  assert.match(hero,/class="material-storm"/);
  assert.match(hero,/href="#products"/);
  assert.match(home,/<script defer src="scripts\/material-storm\.js"><\/script>/);
 }else{
  assert.match(hero,/href="marketplace.html"/);
  assert.match(hero,/class="lp-hero-rings"/);
  assert.match(home,/<script defer src="scripts\/home-hero-scene\.js"><\/script>/);
 }
});
test("product directory links to real capabilities and retains the intended layout",()=>{
 const products=section('id="products"','id="quickstart"');
 const cards=[...products.matchAll(/class="lp-platform-layer"/g)];
 assert.equal(cards.length,material?8:4);
 for(const target of ["api","agents","deploy","buckets","shield"])assert.ok(has(target));
 if(material){
  for(const name of ["Model API","IPAI-3","Sparkboxes","Managed agents","Buckets","AI Shield","Lightning Chat"])assert.ok(products.includes(name),name);
  for(const image of ["model-api","ipai-3","sparkboxes","deployments","agents","buckets","shield","lightning"]){
   assert.ok(products.includes('/img/motion/'+image+'.webp'),image);
  }
  assert.match(home,/href="\/styles\/material\.css"/);
 }else{
  for(const name of ["Inference","Infrastructure","Cybersecurity","Workspace"])assert.ok(products.includes("<h3>"+name+"</h3>"),name);
  for(const target of ["api","catalog","agents","deploy","buckets","shield","organizations","console"])assert.ok(products.includes('href="#'+target+'"'),target);
 }
});
test("all eight API modalities keep accessible tabs, working examples, and marketplace links",()=>{
 const kinds=["text","image","video","audio","3d","embedding","realtime","decision"];
 const quick=section('id="quickstart"','id="platform-details"');
 assert.match(quick,/data-home-models/);
 assert.match(quick,/<details class="lp-api-examples" id="api-examples">/);
 assert.equal((quick.match(/data-example-tab=/g)||[]).length,8);
 assert.equal((quick.match(/data-example-panel=/g)||[]).length,8);
 const showcase=quick.match(/<nav class="lp-modality-showcase"[\s\S]*?<\/nav>/)?.[0];
 assert.ok(showcase,"Modality navigation missing");
 for(const kind of kinds){
  assert.ok(quick.includes('data-example-tab="'+kind+'"'),kind+" tab missing");
  assert.ok(quick.includes('data-example-panel="'+kind+'"'),kind+" panel missing");
  assert.ok(showcase.includes('href="marketplace.html?modality='+kind+'"'),kind+" marketplace route missing");
 }
 assert.match(home,/event\.key === "ArrowRight"/);
 assert.match(home,/event\.key === "ArrowLeft"/);
 assert.match(home,/navigator\.clipboard\.writeText\(code\)/);
 assert.match(read("scripts/home-product-preview.js"),/api\.inferenceport\.ai\/v1\/models/);
});
test("Sparkboxes replaces the obsolete comparison table with an explicit lifecycle and billing caveat",()=>{
 const block=section('id="lp-topology"','</section>');
 assert.match(block,/class="lp-spark-lifecycle"/);
 for(const stage of ["Deploy","Hibernate","Resume"])assert.ok(block.includes("<strong>"+stage+"</strong>"),stage);
 assert.match(block,/Compute charges stop once hibernation is confirmed/);
 assert.match(block,/Applicable hosting fees continue/);
 assert.match(block,/href="sparkboxes.html"/);
 assert.doesNotMatch(block,/lp-compare-table|Amazon Bedrock Guardrails/);
});
test("agent, Shield, deployment, and Buckets descriptions remain substantive and linked",()=>{
 for(const [id,terms,link] of [
  ["agents",["HTTP or SSE MCP servers","Owner- or caller-paid"],"/console/agents"],
  ["shield",["Sign-up and trial abuse","Prompt and agent protection","risk_score","confidence"],"shield.html"],
  ["deploy",["GET /v1/deploy/models","POST /v1/deploy","display_model_id"],"/console/deploy"],
  ["buckets",["S3-compatible","SigV4","AWS CLI"],"/console/buckets"]
 ]){
  const start=home.indexOf('id="'+id+'"');
  assert.ok(start>=0,id+" section missing");
  const scope=home.slice(start,start+(id==="shield"?5000:3800));
  for(const term of terms)assert.ok(scope.includes(term),id+" missing "+term);
  assert.ok(scope.includes('href="'+link+'"'),id+" CTA missing");
 }
 assert.match(home,/class="lp-shield-schema lp-shield-demo"/);
});
test("developers can access workspace, preview tools, and actual desktop screenshot",()=>{
 for(const id of ["console","organizations","council","cli","lightning","app"])assert.ok(has(id),id);
 for(const key of ["council","cli","lightning","app"]){
  assert.ok(home.includes('data-tool-select="'+key+'"'),key+" toggle");
  assert.ok(home.includes('data-tool-preview="'+key+'"'),key+" panel");
 }
 for(const target of ["/console","platform.html#organizations","chat/","install.html#install"])assert.ok(home.includes('href="'+target+'"'),target);
 assert.match(home,/src="img\/examples\/cucumber\.png"/);
 assert.ok(fs.statSync(path.join(root,"img/examples/cucumber.png")).size>1000);
});
test("pricing separates compute, storage, shielding, subscriptions, and PAYG",()=>{
 const pricing=section('id="pricing"','</section>');
 for(const category of ["MODEL API","DEPLOYMENTS","SPARKBOXES","BUCKETS","AI SHIELD","ORGANIZATIONS"])assert.ok(pricing.includes("<span>"+category+"</span>"),category);
 assert.match(pricing,/\$0\.000014/);
 assert.match(pricing,/\$0\.50/);
 assert.match(pricing,/Storage, requests &amp; transfer/);
 assert.match(pricing,/Shared wallet and seat plans/);
 assert.match(read("pricing.html"),/id="cloud-plans"/);
});
test("demo remains a single accessible, click-to-play dialog with valid assets",()=>{
 assert.equal((home.match(/data-demo-open/g)||[]).length,1);
 const dialog=section('<dialog class="lp-demo-dialog"','</dialog>');
 assert.match(dialog,/aria-labelledby="lp-demo-title"/);
 assert.match(dialog,/data-demo-close/);
 const video=dialog.match(/<video\b[^>]*>/)?.[0];
 assert.ok(video,"No demo video");
 for(const attribute of ["controls","muted","playsinline",'preload="none"',"poster="])assert.ok(video.includes(attribute),attribute);
 assert.doesNotMatch(video,/\bautoplay\b|\bloop\b/);
 for(const suffix of ["mp4","webm","jpg"]){
  const match=dialog.match(new RegExp('(?:src|poster)="(/img/demo/[^"]+\\.'+suffix+')"'));
  assert.ok(match,suffix+" missing");
  assert.ok(fs.statSync(path.join(root,match[1])).size>10000,suffix+" asset too small");
 }
 assert.match(read("scripts/home-demo-video.js"),/showModal\(\)/);
});
test("removed decorative mockups remain absent while retained flows stay present",()=>{
 assert.doesNotMatch(home,/data-brand-scene=|scripts\/home-section-scenes\.js/);
 assert.doesNotMatch(home,/class="lp-integration-compare lp-compare-editorial"|class="lp-deploy-preview"|class="lp-agent-preview-details"/);
 assert.match(home,/class="lp-code lp-quickstart-workbench"/);
 assert.match(home,/class="lp-tools-workspace"/);
 assert.match(home,/class="lp-pricing-rows"/);
 assert.match(read("styles/landing.css"),/prefers-reduced-motion/);
});
test("site retains responsive CSS, accessible focus styles and public pages",()=>{
 assert.match(css,/@media \(max-width:900px\)/);
 assert.match(css,/@media \(max-width:630px\)/);
 assert.match(css,/\.lp-code-tabs button:focus-visible/);
 for(const file of ["sparkboxes.html","pricing.html","marketplace.html","platform.html","shield.html"])assert.ok(fs.existsSync(path.join(root,file)),file);
});
test("Sparkboxes calculator and interactive wake workflow remain functional",()=>{
 const page=read("sparkboxes.html");
 const script=read("scripts/sparkboxes-lifecycle.js");
 const calculator=read("scripts/sparkboxes-pricing.js");
 assert.match(page,/id="spark-sleeping" checked/);
 assert.match(page,/Send example request/);
 assert.match(page,/not a latency benchmark/);
 assert.match(page,/Resume latency varies/);
 assert.match(script,/running\.checked=true/);
 assert.match(calculator,/0\.000014/);
 assert.match(calculator,/0\.0000045/);
});
