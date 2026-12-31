/**
 * End-to-end regression coverage for the current public homepage and Sparkboxes.
 * Screenshots are retained for visual inspection in GitHub Actions.
 */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {chromium,webkit,devices}=require("playwright");
const root=path.resolve(__dirname,"..");
const screenshots=path.join(root,"test-results","home-topology");
fs.mkdirSync(screenshots,{recursive:true});
const BASE=process.env.HOME_TEST_URL||"http://127.0.0.1:4173";

async function visit(page,url="/"){
 await page.goto(BASE+url,{waitUntil:"domcontentloaded"});
}
async function homepage(page,name){
 await page.route("https://api.inferenceport.ai/v1/models",route=>route.fulfill({
  json:{data:[
   {id:"deepseek-v4.1-flash-1017",name:"DeepSeek Flash",type:"text",pricing:{prompt:0.0000002,completion:0.0000008}},
   {id:"claude-sonnet-5",name:"Claude Sonnet",type:"text",input_pricing_per_million_tokens:3,output_pricing_per_million_tokens:15},
   {id:"image-test",type:"image",pricing:{prompt:0,completion:0}}
  ]},headers:{"access-control-allow-origin":"*"}
 }));
 await visit(page);
 const material=await page.locator(".material-storm").count()>0;
 const hero=page.locator(".lp-hero");
 await hero.scrollIntoViewIfNeeded();
 assert.ok(await hero.locator("h1").isVisible());
 assert.match(await page.locator(".lp-hero-metrics").innerText(),/1\.2B/);
 assert.equal(await page.locator(".lp-platform-layer").count(),material?8:4);
 assert.equal(await page.locator(".lp-spark-lifecycle li").count(),3);
 assert.equal(await page.locator(".lp-compare-table").count(),0);
 assert.equal(await page.locator("[data-brand-scene]").count(),0);
 assert.equal(await page.locator(".lp-modality-showcase a").count(),8);
 assert.equal(await page.locator(".lp-pricing-rows > a").count(),6);
 for(const id of ["agents","shield","deploy","buckets","console","organizations"]){
  assert.equal(await page.locator("#"+id).count(),1,name+" missing #"+id);
 }
 for(const id of ["deploy","buckets"])assert.equal(await page.locator("#"+id+" .lp-feature-points li").count(),3);
 assert.equal(await page.locator("#shield .lp-feature-points li").count(),5);
 assert.equal(await page.locator("#api-examples").getAttribute("open"),null);
 await page.locator("#api-examples > summary").click();
 assert.ok(await page.locator("#lp-panel-text").isVisible());
 await page.locator('[data-example-tab="image"]').click();
 assert.ok(await page.locator("#lp-panel-image").isVisible());
 assert.ok(!await page.locator("#lp-panel-text").isVisible());
 await page.locator('[data-example-tab="text"]').click();
 await page.locator('#api-examples > summary').click();
 await page.locator('[data-demo-open]').click();
 assert.ok(await page.locator("#demo").isVisible(),"Demo dialog did not open");
 await page.locator('[data-demo-close]').click();
 assert.ok(!await page.locator("#demo").isVisible(),"Demo dialog did not close");
 await page.locator('[data-tool-select="app"]').click();
 assert.equal(await page.locator('[data-tool-preview]:not([hidden])').count(),1);
 const screenshot=page.locator(".lp-desktop-window img");
 await screenshot.scrollIntoViewIfNeeded();
 await screenshot.evaluate(image=>image.decode());
 assert.ok(await screenshot.evaluate(image=>image.naturalWidth>100&&image.naturalHeight>100),"Desktop product image broken");
 const docs=page.locator('#buckets a[href*="buckets.html"]');
 assert.equal(await docs.count(),1);
 const overflow=await page.evaluate(()=>({w:document.documentElement.scrollWidth,v:document.documentElement.clientWidth}));
 assert.ok(overflow.w<=overflow.v+2,name+" horizontal overflow: "+JSON.stringify(overflow));
 await hero.screenshot({path:path.join(screenshots,name+"-hero.png")});
 await page.locator("#products").screenshot({path:path.join(screenshots,name+"-products.png")});
 await page.locator("#lp-topology").screenshot({path:path.join(screenshots,name+"-sparkbox-feature.png")});
 await page.locator("#compute-storage").screenshot({path:path.join(screenshots,name+"-compute-storage.png")});
 await page.locator("#pricing").screenshot({path:path.join(screenshots,name+"-pricing.png")});
 if(material){
  assert.ok(await hero.locator(".request-steps").isVisible());
  await hero.locator('label[for="separate"]').click();
  assert.ok(await hero.locator(".vendor-steps").isVisible());
  assert.ok(await hero.locator(".request-steps").isHidden());
  await hero.locator("#separate").press("ArrowLeft");
  assert.ok(await hero.locator("#integrated").isChecked());
  assert.ok(await hero.locator(".vendor-steps").isHidden());
 }
}
async function sparkboxes(page,name){
 await visit(page,"/sparkboxes.html");
 const machine=page.locator(".spark-machine");
 assert.ok(await machine.locator("#spark-sleeping").isChecked());
 assert.equal(await machine.locator(".spark-status.spark-idle-only").isVisible(),true);
 assert.equal(await machine.locator(".spark-meter strong.spark-idle-only").innerText(),"$0 / min");
 await machine.getByRole("button",{name:"Send example request"}).click();
 assert.ok(await machine.locator("#spark-running").isChecked());
 assert.match(await machine.locator(".spark-wake-message").innerText(),/Saved state restored/);
 await machine.getByRole("button",{name:"Send example request"}).click();
 assert.match(await machine.locator(".spark-wake-message").innerText(),/Request received/);
 await machine.locator('label[for="spark-sleeping"]').click();
 assert.ok(await machine.locator("#spark-sleeping").isChecked());
 const garden=page.locator(".spark-runtime-marquee");
 const original=garden.locator(".spark-runtime-list:not(.spark-runtime-copy) .spark-runtime-item");
 const duplicate=garden.locator(".spark-runtime-copy .spark-runtime-item");
 assert.equal(await original.count(),18);
 assert.deepEqual(await original.allTextContents(),await duplicate.allTextContents());
 await page.locator("#spark-minutes").fill("120");
 assert.equal(await page.locator("#spark-estimate").innerText(),"$0.33120");
 await page.locator("#spark-minutes").fill("0");
 assert.equal(await page.locator("#spark-estimate").innerText(),"$0.00000");
 await page.emulateMedia({reducedMotion:"reduce"});
 assert.equal(await garden.locator(".spark-runtime-track").evaluate(el=>getComputedStyle(el).animationName),"none");
 await page.locator(".spark-masthead").screenshot({path:path.join(screenshots,name+"-sparkboxes.png")});
}
(async()=>{
 const chromiumBrowser=await chromium.launch({headless:true});
 try{
  for(const [name,options] of [
   ["desktop",{viewport:{width:1440,height:900},reducedMotion:"no-preference"}],
   ["mobile",{...devices["iPhone 13"],reducedMotion:"reduce"}]
  ]){
   const context=await chromiumBrowser.newContext(options);
   try{
    const page=await context.newPage();
    await homepage(page,name);
    await sparkboxes(page,name);
   }finally{await context.close();}
  }
  for(const theme of ["light","dark"]){
   const context=await chromiumBrowser.newContext({viewport:{width:1440,height:900},reducedMotion:"reduce"});
   try{
    const page=await context.newPage();
    await visit(page);
    await page.evaluate(t=>document.documentElement.setAttribute("data-theme",t),theme);
    assert.equal(await page.locator("[data-brand-scene] canvas").count(),0);
    await page.locator("#products").screenshot({path:path.join(screenshots,"theme-"+theme+".png")});
   }finally{await context.close();}
  }
 }finally{await chromiumBrowser.close();}
 const safariBrowser=await webkit.launch({headless:true});
 try{
  const context=await safariBrowser.newContext({...devices["iPhone 13"],reducedMotion:"reduce"});
  try{
   const page=await context.newPage();
   const errors=[];
   page.on("pageerror",error=>errors.push(String(error)));
   await visit(page);
   assert.equal(await page.locator(".lp-spark-lifecycle li").count(),3);
   assert.equal(await page.locator(".lp-modality-showcase a").count(),8);
   await page.locator("#lp-topology").screenshot({path:path.join(screenshots,"webkit-sparkbox.png")});
   assert.deepEqual(errors,[],"WebKit script exceptions");
  }finally{await context.close();}
 }finally{await safariBrowser.close();}
 console.log("Homepage and Sparkboxes E2E passed on Chromium desktop/mobile and WebKit mobile");
})().catch(error=>{console.error(error);process.exitCode=1;});
