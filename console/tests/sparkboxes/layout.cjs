const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const http=require("node:http");
const esbuild=require("esbuild");
const {chromium}=require("@playwright/test");

(async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),"sparkboxes-ui-"));
  const owner="11111111-1111-4111-8111-111111111111";
  const id="22222222-2222-4222-8222-222222222222";
  const sizes=[{vcpus:1,ram_gib:1,usd_per_hour:"0.0666",usd_per_second:"0.0000185"},{vcpus:1,ram_gib:2,usd_per_hour:"0.0828",usd_per_second:"0.000023"},{vcpus:2,ram_gib:4,usd_per_hour:"0.1656",usd_per_second:"0.000046"}];
  const caps={sizes,runtimes:["llama.cpp","transformers","sentence-transformers","onnx"].map(id=>({id,guest_implemented:true,pipelines:[]})),provisioning_enabled:true,management_enabled:true,runtime_enabled:true,can_manage:true,workspace_id:owner};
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
    for(const width of [390,800,1440])for(const theme of ["light","dark"]){
      const page=await browser.newPage({viewport:{width,height:1000}});
      let deployed=false,completed=false;
      try{
        await page.route("**/api/**",async route=>{
          const p=new URL(route.request().url()).pathname;
          let data;
          if(p.endsWith("/capabilities"))data=caps;
          else if(p.endsWith("/compatibility"))data={compatible:true,provisionable:true,issues:[],manifest:{pipeline:"feature-extraction",revision:"a".repeat(40)},estimated_weight_bytes:134000000,estimated_ram_bytes:1800000000,recommended_size:{vcpus:1,ram_gib:2},compatible_sizes:sizes.slice(1)};
          else if(p.endsWith("/sparkboxes")&&route.request().method()==="POST"){assert.equal(route.request().postDataJSON().ram_gib,2);deployed=true;data=box;}
          else if(p.endsWith("/sparkboxes"))data={data:deployed?[completed?{...box,state:"hibernated",phase:"ready",ready:true,template_status:"ready",status_message:"Ready to call"}:box]:[]};
          else if(p.endsWith("/embeddings"))data={data:[{embedding:[.1,.2]}]};
          else {await route.fulfill({status:404,json:{detail:"Unknown fixture route"}});return;}
          await route.fulfill({json:data});
        });
        await page.goto("http://127.0.0.1:"+server.address().port);
        await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
        await page.getByText("No Sparkboxes yet.",{exact:false}).waitFor();
        await page.getByRole("button",{name:"Try an embedding model"}).click();
        await page.getByRole("dialog",{name:"Create Sparkbox"}).getByLabel("Hugging Face model ID").waitFor();
        assert.equal(await page.getByLabel("Hugging Face model ID").inputValue(),"BAAI/bge-small-en-v1.5");
        await page.keyboard.press("Escape");
        await page.getByRole("dialog",{name:"Create Sparkbox"}).waitFor({state:"hidden"});
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        await page.getByRole("button",{name:"Create Sparkbox",exact:true}).click();
        const modal=page.getByRole("dialog",{name:"Create Sparkbox"});
        await modal.waitFor();
        const cards=modal.getByRole("button").filter({hasText:/GGUF|SafeTensors|ONNX/});
        assert.equal(await cards.count(),4);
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
        assert(await modal.evaluate(el=>el.getBoundingClientRect().width<=innerWidth),"Dialog exceeds viewport");
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Page horizontally overflows");
        await page.keyboard.press("Escape");
        await modal.waitFor({state:"hidden"});
        await page.getByRole("button",{name:"Create Sparkbox",exact:true}).click();
        await modal.getByRole("button",{name:/Sentence Transformers/}).click();
        await modal.getByLabel("Hugging Face model ID").fill("BAAI/bge-small-en-v1.5");
        await modal.getByRole("button",{name:"Check model",exact:true}).click();
        await modal.getByRole("heading",{name:"Choose a size"}).waitFor();
        assert(await modal.getByRole("button",{name:/Recommended/}).getAttribute("aria-pressed")==="true");
        assert(await modal.getByRole("button",{name:/Insufficient RAM/}).isDisabled());
        await modal.getByRole("button",{name:"Deploy Sparkbox",exact:true}).click();
        await modal.waitFor({state:"hidden"});
        await page.getByRole("heading",{name:"Building your Sparkbox"}).waitFor();
        assert.equal(await page.getByRole("progressbar").getAttribute("aria-valuenow"),"2");
        completed=true;
        await page.getByRole("button",{name:"Refresh",exact:true}).click();
        await page.getByRole("heading",{name:"Your Sparkbox is ready"}).waitFor();
        await page.getByRole("button",{name:"Open Sparkbox",exact:true}).click();
        await page.getByText("/spark/"+owner+"/"+id+"/v1/embeddings",{exact:false}).first().waitFor();
        await page.getByRole("tab",{name:"Test inference"}).click();
        await page.getByRole("button",{name:"Run inference",exact:true}).click();
        await page.getByText('"embedding"',{exact:false}).waitFor();
        await page.getByRole("navigation",{name:"Breadcrumb"}).getByRole("button",{name:"Sparkboxes"}).click();
        await page.getByRole("button",{name:"Ready 1",exact:true}).click();
        await page.getByRole("button",{name:"Connect",exact:true}).waitFor();
        await page.getByRole("button",{name:"Needs attention 0",exact:true}).click();
        await page.getByText("No deployments match these filters.",{exact:false}).waitFor();
        await page.getByRole("button",{name:"Clear filters"}).click();
        await page.getByRole("button",{name:"Copy URL",exact:true}).waitFor();
        await page.getByRole("tab",{name:"Pricing",exact:true}).click();
        await page.getByRole("heading",{name:"Compute pricing"}).waitFor();
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        console.log("PASS Sparkboxes wizard and layout "+width+" "+theme);
      }finally{await page.close();}
    }
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1);});
