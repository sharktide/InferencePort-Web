/**
 * Browser-level homepage test. Run:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   python3 -m http.server 4173 --bind 127.0.0.1 &
 *   node tests/home-topology-browser.cjs
 *
 * CI uploads screenshots for human visual review; no fake benchmark metrics.
 */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {chromium,webkit,devices}=require("playwright");

const root=path.resolve(__dirname,"..");
const screenshots=path.join(root,"test-results","home-topology");
fs.mkdirSync(screenshots,{recursive:true});
const BASE=process.env.HOME_TEST_URL||"http://127.0.0.1:4173";

async function checkSparkboxes(page,name) {
  await page.goto(BASE+"/sparkboxes.html",{waitUntil:"domcontentloaded"});
  const machine=page.locator(".spark-machine");
  assert.equal(await machine.locator("#spark-sleeping").isChecked(),true);
  assert.equal(await machine.locator(".spark-status.spark-active-only").isVisible(),false);
  assert.equal(await machine.locator(".spark-status.spark-idle-only").isVisible(),true);
  assert.equal(await machine.locator("#spark-sleeping").isChecked(),true);
  assert.equal(await machine.locator(".spark-status.spark-idle-only").isVisible(),true);
  assert.equal(await machine.locator(".spark-status.spark-active-only").isVisible(),false);
  assert.equal(await machine.locator(".spark-meter strong.spark-idle-only").innerText(),"$0 / min");
  await machine.getByRole("button",{name:"Send example request"}).click();
  assert.equal(await machine.locator("#spark-running").isChecked(),true);
  assert.equal(await machine.locator(".spark-status.spark-active-only").isVisible(),true);
  assert.equal(await machine.locator(".spark-meter strong.spark-active-only").innerText(),"$0.00276 / min");
  assert.match(await machine.locator(".spark-wake-message").innerText(),/Saved state restored/);
  assert.ok(await machine.locator(".spark-machine-body").evaluate(el=>el.classList.contains("is-requested")));
  await machine.getByRole("button",{name:"Send example request"}).click();
  assert.match(await machine.locator(".spark-wake-message").innerText(),/Request received/);
  await machine.locator('label[for="spark-sleeping"]').click();
  assert.ok(await machine.locator(".spark-machine-body").evaluate(el=>!el.classList.contains("is-requested")));
  assert.equal(await machine.locator(".spark-meter strong.spark-idle-only").innerText(),"$0 / min");
  await machine.getByRole("button",{name:"Send example request"}).click();
  assert.equal(await machine.locator(".spark-server-art").count(),1);
  assert.equal(await page.locator(".spark-brand-mark").count(),1);
  const garden=page.locator(".spark-runtime-marquee");
  const primary=garden.locator(".spark-runtime-list:not(.spark-runtime-copy) .spark-runtime-item");
  const duplicate=garden.locator(".spark-runtime-copy .spark-runtime-item");
  assert.equal(await primary.count(),18);
  assert.deepEqual(await primary.allTextContents(),await duplicate.allTextContents());
  assert.equal(await primary.locator("img:visible").count(),18);
  assert.equal(await garden.locator(".spark-runtime-copy").getAttribute("aria-hidden"),"true");
  await page.locator("#spark-runtime-pause").check();
  assert.equal(await garden.locator(".spark-runtime-track").evaluate(el=>getComputedStyle(el).animationPlayState),"paused");
  await page.locator("#spark-runtime-pause").uncheck();
  await page.locator("#spark-minutes").fill("120");
  assert.equal(await page.locator("#spark-estimate").innerText(),"$0.33120");
  await page.locator("#spark-minutes").fill("0");
  assert.equal(await page.locator("#spark-estimate").innerText(),"$0.00000");
  await page.locator("#spark-cpu").fill("0");
  assert.equal(await page.locator("#spark-estimate").innerText(),"—");
  await page.locator("#spark-cpu").fill("2");
  await page.locator("#spark-minutes").fill("60");
  assert.equal(await page.locator("#spark-estimate").innerText(),"$0.16560");
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await machine.locator(".spark-server-stack").evaluate(el=>getComputedStyle(el).animationName),"none");
  assert.equal(await garden.locator(".spark-runtime-track").evaluate(el=>getComputedStyle(el).animationName),"none");
  assert.equal(await garden.locator(".spark-runtime-copy").isVisible(),false);
  await page.emulateMedia({reducedMotion:"no-preference"});
  for(const theme of ["light","dark"]) {
    await page.evaluate(value=>document.documentElement.setAttribute("data-theme",value),theme);
    const colors=await page.evaluate(()=>({heading:getComputedStyle(document.querySelector(".spark-copy h1")).color,accent:getComputedStyle(document.querySelector(".spark-copy h1 span")).color,allowance:getComputedStyle(document.querySelector(".spark-pricing-allowances")).backgroundColor}));
    assert.equal(colors.heading,colors.accent);
    assert.notEqual(colors.allowance,"rgb(252, 215, 4)");
    const dimensions=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth}));
    assert.ok(dimensions.width<=dimensions.viewport+2,name+" Sparkboxes horizontal overflow: "+JSON.stringify(dimensions));
    await page.locator(".spark-masthead").screenshot({path:path.join(screenshots,"sparkboxes-"+name+"-"+theme+".png")});
    await page.locator("#runtimes").screenshot({path:path.join(screenshots,"sparkboxes-runtimes-"+name+"-"+theme+".png")});
    await page.locator("#pricing").screenshot({path:path.join(screenshots,"sparkboxes-pricing-"+name+"-"+theme+".png")});
  }
}

async function checkScene(page,name) {
  await page.route("https://api.inferenceport.ai/v1/models", route => route.fulfill({
    json:{data:[
      {id:"deepseek-v4.1-flash-1017",name:"DeepSeek Flash",type:"text",pricing:{prompt:0.0000002,completion:0.0000008}},
      {id:"claude-sonnet-5",name:"Claude Sonnet",type:"text",input_pricing_per_million_tokens:3,output_pricing_per_million_tokens:15},
      {id:"missing-price",type:"text",pricing:{prompt:0}},
      {id:"unavailable",type:"text",is_ready:false,pricing:{prompt:0,completion:0}},
      {id:"image-test",type:"image",pricing:{prompt:0,completion:0}}
    ]},headers:{"access-control-allow-origin":"*"}
  }));
  await page.goto(BASE+"/",{waitUntil:"domcontentloaded"});
  const shell=page.locator("#lp-topology");
  await shell.scrollIntoViewIfNeeded();
  assert.equal(await shell.locator(".lp-compare-table tbody tr").count(),6);
  assert.equal(await shell.locator('a[href="#api"]').count(),1);
  assert.equal(await page.locator(".lp-hero-mark svg").count(),1);
  assert.match(await page.locator(".lp-hero-metrics").innerText(),/1.2B/);
  assert.equal(await page.locator(".lp-hero .lp-hero-mark").count(),0);
  assert.ok(await page.locator(".lp-hero-signature").isVisible());
  assert.equal(await page.locator(".lp-hero-rings ellipse").count(),4);
  assert.equal(await page.locator(".lp-platform-layer").count(),4);
  assert.equal(await page.locator(".lp-layer-art").count(),0);
  assert.equal(await page.locator(".lp-showcase-crop").count(),0);
  const showcase = page.locator(".lp-modality-showcase");
  assert.equal(await showcase.getByRole("link").count(),8);
  assert.equal(await showcase.locator("img").count(),0);
  assert.equal(await shell.locator(".lp-integration-facts").count(),0);
  assert.equal(await shell.locator(".lp-film-poster").count(),0);
  assert.ok(await shell.locator("[data-demo-open]").isVisible());
  assert.ok(await shell.locator(".lp-compare-table").isVisible());
  assert.equal(await page.locator("#api-examples .lp-api-routing").isVisible(),false);
  await page.locator("#api-examples > summary").click();
  await page.locator("[data-route-model=claude-sonnet-5]").click();
  assert.equal(await page.locator("[data-route-id]").innerText(),"claude-sonnet-5");
  assert.equal(await page.locator("[data-route-name]").innerText(),"Claude");
  assert.equal(await page.locator("[data-route-model=claude-sonnet-5]").getAttribute("aria-pressed"),"true");
  assert.match(await page.locator(".lp-route-request").innerText(),/POST \/v1\/chat\/completions/);
  await page.locator('[data-route-model="deepseek-v4.1-flash-1017"]').click();
  await page.locator("#api-examples > summary").click();
  await shell.scrollIntoViewIfNeeded();
  await shell.screenshot({path:path.join(screenshots,name+"-light.png")});
  await page.locator(".lp-hero").screenshot({path:path.join(screenshots,name+"-full-hero.png")});
  await page.evaluate(()=>document.documentElement.setAttribute("data-theme","dark"));
  await shell.screenshot({path:path.join(screenshots,name+"-dark.png")});
  await page.evaluate(()=>document.documentElement.setAttribute("data-theme","light"));

  // Catch theme-specific illegible panels (such as pale text on a pale
  // surface), which can pass structural tests but fail a real screenshot QA.
  const agentsContrast=await page.locator("#agents .lp-proof-copy").evaluate(panel=>{
    const rgb=(value)=>[...value.matchAll(/[\d.]+/g)].slice(0,3).map(x=>Number(x[0])/255);
    const luminosity=value=>rgb(value).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
      .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const bg=luminosity(getComputedStyle(panel).backgroundColor);
    const headings=panel.querySelectorAll("h3,p");
    return [...headings].map(element=>{
      const lum=luminosity(getComputedStyle(element).color);
      return (Math.max(bg,lum)+.05)/(Math.min(bg,lum)+.05);
    });
  });
  assert.ok(agentsContrast.every(value=>value>=4.5),
    name+" Agent story contrast is not accessible: "+JSON.stringify(agentsContrast));

  await showcase.screenshot({path:path.join(screenshots,name+"-modality-showcase.png")});
  // Visual QA of the areas that used to be cramped card walls.
  assert.equal(await page.locator(".lp-tool-entry").count(),4);
  assert.equal(await page.locator(".lp-proof-compact").count(),2);
  await page.locator("#platform-details").screenshot({
    path:path.join(screenshots,name+"-infrastructure.png")
  });
  await page.locator(".lp-section.lp-more").screenshot({
    path:path.join(screenshots,name+"-ecosystem.png")
  });
  // Real primary CTAs and distinct illustrative visuals, not tiny inert links.
  assert.equal(await page.locator("#deploy .lp-proof-link").getAttribute("href"),"/console/deploy");
  assert.equal(await page.locator("#deploy .lp-preview-action").getAttribute("href"),"/console/deploy");
  const ctas=await page.locator(".lp-proof-link").evaluateAll(links=>links.map(el=>({
    text:el.textContent.trim(),height:el.getBoundingClientRect().height,
    bg:getComputedStyle(el).backgroundColor
  })));
  assert.ok(ctas.every(x=>x.height>=43&&x.bg!=="rgba(0, 0, 0, 0)"),
    name+" invisible CTA: "+JSON.stringify(ctas));
  const colors=await page.evaluate(()=>[
    ".lp-deploy-preview",".lp-bucket-visual",".lp-council-visual"
  ].map(sel=>getComputedStyle(document.querySelector(sel)).borderTopColor));
  assert.equal(new Set(colors).size,3,"Preview colors should distinguish products");
  const workspacePadding=await page.locator("#console").evaluate(
    el=>parseFloat(getComputedStyle(el).paddingLeft));
  assert.ok(workspacePadding>=19,name+" workspace padding collapsed: "+workspacePadding);

  // Main-site product detail is restored while keeping concise product stories.
  const richSections=["agents","deploy","buckets","shield"];
  // The API workbench follows the product directory.
  assert.equal(await page.locator(".lp-hero-demo").count(),0);
  assert.equal(await page.locator("#quickstart [data-example-tab]").count(),8);
  await page.locator(".lp-catalog-model").first().waitFor();
  assert.equal(await page.locator(".lp-catalog-model").count(),2);
  assert.match(await page.locator(".lp-catalog-model").first().innerText(),/Input: \$0\.20\/M/);
  assert.equal(await page.locator(".lp-catalog-model").first().getAttribute("href"),"marketplace.html#deepseek-v4.1-flash-1017");
  assert.equal(await page.locator("[data-tool-preview]:not([hidden])").count(),1);
  await page.evaluate(()=>document.documentElement.setAttribute("data-theme","dark"));
  const docsColor=await page.locator("#quickstart .lp-button-clear").evaluate(el=>getComputedStyle(el).color);
  assert.equal(docsColor,"rgb(241, 245, 249)");
  await page.evaluate(()=>document.documentElement.setAttribute("data-theme","light"));
  assert.equal(await page.locator("#api-examples").getAttribute("open"),null);
  await page.locator("#api-examples > summary").click();
  assert.ok(await page.locator("#lp-panel-text").isVisible());
  await page.locator("#api-examples > summary").click();
  assert.equal(await page.locator("#quickstart [data-example-panel]").count(),8);
  assert.equal(await page.locator("#quickstart [data-example-panel]:not([hidden])").count(),1);
  assert.ok(await page.locator("#quickstart").evaluate(el=>{
    const pricing=document.querySelector("#pricing");
    return pricing && el.compareDocumentPosition(pricing)&Node.DOCUMENT_POSITION_FOLLOWING;
  }),name+" quickstart should precede pricing");
  for(const id of richSections){
    const element=page.locator('[id="'+id+'"] .lp-feature-points').first();
    assert.equal(await element.count(),1,name+" missing rich feature descriptions for "+id);
    assert.equal(await element.locator("li").count(),id==="shield"?5:3,name+" should show specific feature detail for "+id);
  }
  await page.locator('[data-tool-select="app"]').click();
  const desktopImage=page.locator(".lp-desktop-window img");
  await desktopImage.scrollIntoViewIfNeeded();
  await desktopImage.evaluate(img=>img.decode());
  const imgInfo=await desktopImage.evaluate(img=>({
    width:img.naturalWidth,height:img.naturalHeight
  }));
  assert.ok(imgInfo.width>100&&imgInfo.height>100,
    name+" original desktop screenshot did not load "+JSON.stringify(imgInfo));
  await page.locator("#lp-tool-preview-app").screenshot({
    path:path.join(screenshots,name+"-desktop-product-detail.png")
  });
  // Every illustrative demo should convey a specific product workflow, not
  // repeated feature chips on generic gradient cards.
  const productPreviews=[
    ["shield",".lp-shield-demo",".lp-shield-json"],
    ["council",".lp-council-visual",".lp-council-voices"],
    ["cli",".lp-cli-visual",".lp-cli-terminal-body"],
    ["lightning",".lp-lightning-preview",".lp-lightning-conversation"],
    ["app",".lp-desktop-visual",".lp-desktop-window img"]
  ];
  for(const [product,container,content] of productPreviews){
    const scope=product==="shield"?"#shield":"#lp-tool-preview-"+product;
    if(product!=="shield") {
      await page.locator(`[data-tool-select="${product}"]`).click();
      assert.equal(await page.locator("[data-tool-preview]:not([hidden])").count(),1);
    }
    assert.equal(await page.locator(scope+(product==="shield"?" ":"")+container).count(),1,
      name+" missing "+product+" product interface");
    assert.ok(await page.locator(scope+" "+content).isVisible(),
      name+" missing visible "+product+" workflow");
    await page.locator(scope).screenshot({
      path:path.join(screenshots,name+"-"+product+"-proof.png")
    });
  }
  assert.match(await page.locator("#lightning h3").innerText(),/Lightning chat/);
  assert.ok(await page.locator("#shield .lp-feature-points li").count()>=5);


  // Geometry is not allowed to produce horizontal page overflow.
  const measurements=await page.evaluate(()=>({
    documentWidth:document.documentElement.scrollWidth,
    viewportWidth:document.documentElement.clientWidth,
    sceneWidth:document.querySelector("#lp-topology").getBoundingClientRect().width
  }));
  assert.ok(measurements.documentWidth<=measurements.viewportWidth+2,
    name+" introduces horizontal overflow "+JSON.stringify(measurements));
  assert.equal(await shell.locator("canvas").count(),0);
  const layout=await page.evaluate(()=>{
    const box=sel=>{const r=document.querySelector(sel).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width};};
    return {viewport:innerWidth,comparison:box("#lp-topology"),agent:box("#agents"),
      deploy:box("#deploy"),buckets:box("#buckets"),pricing:box(".lp-pricing-layout"),priceRows:box(".lp-pricing-rows")};
  });
  if(layout.viewport>1050){
    assert.ok(Math.abs(layout.comparison.y-layout.agent.y)<3,name+" comparison and agents must align side by side");
    assert.ok(layout.agent.x>layout.comparison.x+layout.comparison.width-2,name+" infrastructure columns overlap");
  }
  assert.equal(await page.locator("#compute-storage #deploy").count(),1);
  assert.equal(await page.locator("#compute-storage #buckets").count(),1);
  if(layout.viewport>850){
    assert.ok(Math.abs(layout.deploy.y-layout.buckets.y)<3,name+" deployments and storage must be adjacent");
    assert.ok(Math.abs(layout.deploy.width-layout.buckets.width)<2,name+" unequal product columns");
    const aligned=await page.evaluate(()=>{
      const rect=sel=>{const r=document.querySelector(sel).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};
      return [
        [rect("#deploy .lp-feature-points"),rect("#buckets .lp-feature-points")],
        [rect("#deploy .lp-proof-link"),rect("#buckets .lp-proof-link")],
        [rect("#deploy .lp-deploy-preview"),rect("#buckets .lp-bucket-visual")]
      ];
    });
    for(const [left,right] of aligned)assert.ok(Math.abs(left.top-right.top)<3,name+" product rows misaligned "+JSON.stringify(aligned));
    assert.ok(Math.abs(aligned[2][0].bottom-aligned[2][1].bottom)<3,name+" preview panels unequal height");
  }
  await page.locator("#compute-storage").screenshot({path:path.join(screenshots,name+"-compute-storage.png")});
  assert.ok(layout.priceRows.width/layout.pricing.width>.97,name+" pricing must use the full available width");
  const agentDetails=page.locator(".lp-agent-preview-details");
  await agentDetails.locator("summary").click();
  assert.ok(await agentDetails.locator(".lp-proof-interface").isVisible());
  await agentDetails.locator("summary").click();
  await page.locator(".lp-workflow").screenshot({path:path.join(screenshots,name+"-workspace.png")});
  await page.locator("#pricing").screenshot({path:path.join(screenshots,name+"-pricing.png")});

}


async function checkHeroScene(page) {
  await page.goto(BASE+"/",{waitUntil:"domcontentloaded"});
  const host=page.locator(".lp-hero-signature");
  await host.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelector(".lp-hero-signature")?.dataset.sceneReady==="true");
  assert.equal(await host.locator("canvas.lp-hero-scene").count(),1);
  assert.equal(await host.getAttribute("data-scene-running"),"true");
  const dimensions=await host.locator("canvas").evaluate(c=>({w:c.width,h:c.height}));
  assert.ok(dimensions.w>100&&dimensions.h>100);
  await host.screenshot({path:path.join(screenshots,"hero-scene-desktop.png")});
  await page.locator("#lp-topology").scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>!document.querySelector(".lp-hero-signature")?.dataset.sceneRunning);
  await host.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelector(".lp-hero-signature")?.dataset.sceneRunning==="true");
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.waitForFunction(()=>{const host=document.querySelector(".lp-hero-signature");return !host.dataset.sceneRunning&&getComputedStyle(host.querySelector("svg.lp-hero-rings-art")).visibility==="visible";});
  assert.ok(await host.locator("svg.lp-hero-rings-art").isVisible());
  await page.emulateMedia({reducedMotion:"no-preference"});
}

async function checkSectionScenes(page) {
  const studies=page.locator("[data-brand-scene]");
  assert.equal(await studies.count(),10);
  for(const kind of ["orbit","signal","rain","field","workspace","electric"]){
    const art=page.locator('[data-brand-scene="'+kind+'"]');
    await art.scrollIntoViewIfNeeded();
    await page.waitForFunction(kind=>document.querySelector('[data-brand-scene="'+kind+'"]')?.dataset.sceneRunning==="true",kind);
    const initial=Number(await art.getAttribute("data-scene-frame"));
    await page.waitForFunction(({kind,initial})=>Number(document.querySelector('[data-brand-scene="'+kind+'"]')?.dataset.sceneFrame)>initial,{kind,initial});
    assert.ok(await art.locator("canvas").isVisible());
    await art.screenshot({path:path.join(screenshots,"brand-"+kind+".png")});
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.waitForFunction(()=>!document.querySelector("[data-brand-scene][data-scene-running]"));
  await page.emulateMedia({reducedMotion:"no-preference"});
}

async function checkSectionSurfaces(browser) {
  for(const theme of ["light","dark"]) {
    const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:"reduce"});
    try{
      const page=await context.newPage();
      await page.goto(BASE+"/",{waitUntil:"domcontentloaded"});
      await page.evaluate(theme=>document.documentElement.setAttribute("data-theme",theme),theme);
      assert.equal(await page.locator("#lp-weather").count(),0);
      assert.equal(await page.locator(".lp-hero-signature canvas").count(),0);
      assert.equal(await page.locator("[data-brand-scene][data-scene-running]").count(),0);
      const report=await page.evaluate(()=>{
        const rgb=s=>[...s.matchAll(/[\d.]+/g)].slice(0,3).map(m=>Number(m[0])/255);
        const lum=s=>rgb(s).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)).reduce((total,v,i)=>total+v*[.2126,.7152,.0722][i],0);
        return [...document.querySelectorAll(".lp > .lp-section,.lp > .lp-closing")].map(el=>{
          const style=getComputedStyle(el), heading=el.querySelector("h2");
          const bg=style.backgroundColor,fg=getComputedStyle(heading).color;
          return {id:el.id||el.className,bg,contrast:(Math.max(lum(bg),lum(fg))+.05)/(Math.min(lum(bg),lum(fg))+.05)};
        });
      });
      assert.equal(report.length,7);
      const accents=await page.locator(".lp-platform-layer").evaluateAll(layers=>layers.map(el=>({
        surface:getComputedStyle(el).backgroundColor,
        heading:getComputedStyle(el.querySelector("h3")).color
      })));
      assert.equal(new Set(accents.map(a=>a.surface)).size,4,theme+" distinct product surfaces");
      assert.equal(new Set(accents.map(a=>a.heading)).size,4,theme+" distinct product identities");
      await page.locator("#lp-topology").screenshot({path:path.join(screenshots,"integration-"+theme+".png")});
      for(let i=0;i<report.length;i++){
        assert.ok(report[i].contrast>=4.5,theme+" heading contrast "+JSON.stringify(report[i]));
        if(i)assert.notEqual(report[i].bg,report[i-1].bg,theme+" missing section transition");
      }
      await page.locator("#products").screenshot({path:path.join(screenshots,"platform-"+theme+".png")});
      await page.locator("#quickstart").screenshot({path:path.join(screenshots,"catalog-"+theme+".png")});
    }finally{await context.close();}
  }
}

(async()=>{
  const browser=await chromium.launch({
    headless:true
  });
  try {
    const desktop=await browser.newContext({
      viewport:{width:1440,height:900},deviceScaleFactor:1,
      reducedMotion:"no-preference"
    });
    const desktopPage=await desktop.newPage();
    await checkHeroScene(desktopPage);
    await checkSectionScenes(desktopPage);
    await checkScene(desktopPage,"desktop");
    await checkSparkboxes(desktopPage,"desktop");
    await desktop.close();
    await checkSectionSurfaces(browser);

    const mobile=await browser.newContext({
      ...devices["iPhone 13"],
      reducedMotion:"no-preference"
    });
    const mobilePage=await mobile.newPage();
    await checkScene(mobilePage,"mobile");
    await checkSparkboxes(mobilePage,"mobile");
    await mobile.close();

    const reduced=await browser.newContext({
      viewport:{width:390,height:844},deviceScaleFactor:2,
      reducedMotion:"reduce"
    });
    const reducedPage=await reduced.newPage();
    await reducedPage.goto(BASE+"/",{waitUntil:"domcontentloaded"});
    await reducedPage.locator("#lp-topology").scrollIntoViewIfNeeded();
    await reducedPage.waitForTimeout(300);
    assert.equal(await reducedPage.locator("#lp-topology canvas").count(),0);
    assert.equal(await reducedPage.locator(".lp-hero-mark canvas").count(),0);
    assert.equal(await reducedPage.locator("#lp-topology .lp-compare-table tbody tr").count(),6);
    await reducedPage.locator("#lp-topology").screenshot({
      path:path.join(screenshots,"mobile-reduced-motion.png")
    });
    await reduced.close();
    // WebKit desktop-linux is the nearest available automated Safari engine.
    // Its software rasterizer may use the static fallback, but the layout and
    // accessible interaction must remain correct in either case.
    const webkitBrowser=await webkit.launch({headless:true});
    try {
      const safari=await webkitBrowser.newContext({
        ...devices["iPhone 13"],reducedMotion:"no-preference"
      });
      const safariPage=await safari.newPage();
      const safariErrors=[];
      safariPage.on("pageerror",e=>safariErrors.push(String(e)));
      await safariPage.goto(BASE+"/",{waitUntil:"domcontentloaded"});
      const safariShell=safariPage.locator("#lp-topology");
      await safariShell.scrollIntoViewIfNeeded();
      await safariPage.waitForTimeout(1200);
      assert.equal(await safariShell.locator(".lp-compare-table tbody tr").count(),6);
      await safariShell.screenshot({path:path.join(screenshots,"mobile-webkit.png")});
      assert.equal(await safariShell.locator('a[href="#api"]').count(),1);
      assert.deepEqual(safariErrors,[],"WebKit page errors");
      await safari.close();
    }finally{
      await webkitBrowser.close();
    }
    console.log("Browser E2E checks passed: Chromium desktop/mobile comparison; WebKit mobile layout and reduced-motion.");
  }finally{
    await browser.close();
  }
})().catch(error=>{
  console.error(error);
  process.exitCode=1;
});
