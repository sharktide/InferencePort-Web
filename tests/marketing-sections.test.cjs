/** Public homepage contracts: useful, verified examples and working navigation. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const home = read("index.html");
const css = read("styles/landing.css");
const navbar = read("components/ip-navbar.js");
const platform = read("platform.html");
const marketplace = read("marketplace.html");

test("every link from the shared navbar to the homepage has a stable anchor", () => {
  const ids = [...home.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, "Homepage contains duplicate IDs");
  const targets = [...navbar.matchAll(/\/index\.html#([a-z-]+)/g)].map((match) => match[1]);
  for (const target of targets) assert.ok(ids.includes(target), "Missing navbar anchor #" + target);
  for (const anchor of ["api", "agents", "council", "cli", "deploy", "buckets", "catalog",
    "lightning", "app", "shield", "organizations", "console", "pricing", "products"]) {
    assert.ok(ids.includes(anchor), "Missing anchor #" + anchor);
  }
  assert.match(home, /href="#main-content"/);
  assert.match(home, /<main class="lp" id="main-content">/);
});

test("API workbench offers all eight documented modalities", () => {
  const examples=[...home.matchAll(/<div class="lp-code-example"[^>]*data-example-panel="([^"]+)"[^>]*>[\s\S]*?<pre><code>([\s\S]*?)<\/code><\/pre>/g)];
  assert.equal(examples.length,8);
  const fields={
    text:["/v1/chat/completions","deepseek-v4.1-flash-1017","messages"],
    image:["/v1/images/generations","lightning-image-turbo","prompt"],
    video:["/v1/videos","wan-fast","prompt"],
    audio:["/v1/audio/generations",null,"prompt"],
    "3d":["/v1/3d/generations","tripoSR","image_urls"],
    embedding:["/v1/embeddings","text-embedding-3-small","input"],
    decision:["/v1/systemone","microsoft/decision-1","questions"]
  };
  for(const [,key,code] of examples){
    assert.ok(home.includes('data-example-tab="'+key+'"'));
    if(key==="realtime"){
      assert.match(code,/wss:\/\/api\.inferenceport\.ai\/v1\/realtime/);
      assert.match(code,/os\.environ\["IP_API_KEY"\]/);
      continue;
    }
    const [endpoint,model,field]=fields[key];
    assert.ok(code.includes("https://api.inferenceport.ai"+endpoint));
    assert.match(code,/Authorization: Bearer \$IP_API_KEY/);
    const body=JSON.parse(code.match(/-d '([\s\S]*?)'/)[1]);
    if(model)assert.equal(body.model,model);
    assert.ok(body[field],key+" must include "+field);
  }
  assert.ok(home.indexOf('id="quickstart"')<home.indexOf('id="platform-details"'));
  assert.ok(home.indexOf('id="customers"') < home.indexOf('id="products"'));
  assert.doesNotMatch(home,/class="lp-hero-demo"/);
  assert.match(home,/event\.key === "ArrowRight"/);
  assert.match(home,/event\.key === "ArrowLeft"/);
  assert.match(home,/navigator\.clipboard\.writeText\(code\)/);
});
test("product sections link to usable next steps", () => {
  for (const fragment of [
    'href="/console/agents"', 'href="/console/buckets"', 'href="shield.html"',
    'href="ipx.html"', 'href="lightning.html"', 'href="install.html"',
    'href="platform.html#organizations"', 'href="marketplace.html"',
    'href="https://docs.inferenceport.ai/en/latest/api/buckets.html"',
  ]) assert.ok(home.includes(fragment), "Missing product entry point: " + fragment);
  for (const phrase of [
    "Managed agents", "MCP tools", "S3-compatible", "PREVIEW", "Security",
    "wan2.7-t2v", "API key", "Usage", "Buckets",
  ]) assert.ok(home.toLowerCase().includes(phrase.toLowerCase()), "Missing useful detail: " + phrase);
  assert.match(platform, /<b>Buckets \(Preview\)<\/b>/);
  assert.doesNotMatch(home, /agent\/acme\/support-bot|2 connected|\$18\.20 Spend/);
});

test("homepage has intentional layout variation and responsive themes", () => {
  const sectionCount = [...home.matchAll(/<section\b/g)].length;
  assert.ok(sectionCount <= 10, "Homepage has excessive sections");
  assert.match(home, /class="lp-platform-layers"/);
  assert.doesNotMatch(home, /class="lp-product-card"/);
  assert.match(home, /class="lp-proof-agent"/);
  assert.match(home, /class="lp-proof-pair"/);
  assert.match(home, /class="lp-proof-shield"/);
  assert.match(home, /class="lp-workspace-layout"/);
  assert.match(home, /class="lp-org-spec"/);
  assert.match(home, /class="lp-shield-schema lp-shield-demo"/);
  assert.equal([...home.matchAll(/class="lp-tool-entry"/g)].length,4);
  assert.doesNotMatch(home, /class="checks"|class="pgrid"|class="pc c-/);
  assert.match(home, /href="styles\/shared\.css"/);
  assert.match(home, /href="styles\/landing\.css"/);
  assert.doesNotMatch(home, /href="styles\/site\.css"/);
  assert.match(css, /\.lp-code-example\[hidden\]\s*\{\s*display:none !important;/);
  assert.match(css, /@media \(max-width:900px\)/);
  assert.match(css, /@media \(max-width:630px\)/);
  assert.match(css, /var\(--bg\)/);
  assert.match(css, /var\(--border\)/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /\.lp-code-tabs button:focus-visible/);
});

test("theme correctly switches the hero instead of forcing dark mode", () => {
  assert.match(css, /:root:not\(\[data-theme="dark"\]\) \.lp-hero \{/);
  assert.match(css, /background:#fafaf7;color:var\(--text-body\)/);
  assert.match(css, /:root:not\(\[data-theme="dark"\]\) \.lp-hero-copy h1/);
  assert.match(css, /:root:not\(\[data-theme="dark"\]\) \.lp-button-outline/);
  assert.match(css, /:root:not\(\[data-theme="dark"\]\) \.lp-hero \.lp-trust/);
  assert.doesNotMatch(home, /class="lp-hero-overline"/);
});

test("specific infrastructure features remain discoverable in concise sections", () => {
  for (const term of [
    "HTTP or SSE tools", "Unlisted", "Owner- or caller-paid",
    "$0.50 per deployment", "model availability",
    "S3-compatible storage", "scoped, revocable SigV4 credentials",
    "risk_score", "confidence", "decision", "reasons",
    "SAML SSO", "allowed models and modalities",
    "API, deployment and storage charges",
    "1–3 review rounds", "OAuth or API key",
    "Ollama", "JSON output"
  ]) assert.ok(home.toLowerCase().includes(term.toLowerCase()), "Missing concrete capability: " + term);
});

test("every hosted model modality is prominent and opens its actual Marketplace filter", () => {
  const examples = {
    video: ["wan2.7-t2v"],
    audio: ["openai-tts-1"],
    "3d": ["trellis2"],
    realtime: ["gpt-realtime-2.1-mini"],
    text: ["deepseek-v4.1-flash-1017"],
    image: ["lightning-image-turbo"],
    embedding: ["text-embedding-3-small"],
    decision: ["microsoft/decision-1"],
  };
  assert.equal([...home.matchAll(/class="lp-example-description"/g)].length, 8,
    "All eight modalities should use the same presentation");
  for (const [type, ids] of Object.entries(examples)) {
    const href = 'href="marketplace.html?modality=' + type + '"';
    assert.ok(home.includes(href), "Missing category link for " + type);
    assert.ok(home.includes('data-modality="' + type + '"'), "Missing category marker for " + type);
    for (const id of ids) assert.ok(home.includes(id), "Missing real model example: " + id);
    assert.ok(marketplace.includes('"' + type + '"'), "Market category unavailable: " + type);
  }
  assert.match(marketplace, /permittedModalities\.has\(requestedModality\)/);
  assert.match(marketplace, /tab\.classList\.toggle\("active", tab === selected\)/);
  assert.match(marketplace, /nextUrl\.searchParams\.set\("modality", activeFilter\)/);
  assert.match(marketplace, /window\.history\.replaceState\(/);
});

test("desktop modules have intentional spacing with tablet and mobile fallbacks", () => {
  assert.match(css, /@media \(min-width:1101px\)/);
  assert.match(css, /\.lp-proof-agent \{[^}]*grid-template-columns:/);
  assert.match(css, /\.lp-proof-pair \{display:flex;flex-direction:column;/);
  assert.match(css, /\.lp-workspace-layout \{[^}]*grid-template-columns:/);
  assert.match(css, /\.lp-proof-agent,\.lp-proof-shield,\.lp-proof-pair,\.lp-workspace-layout \{ grid-template-columns:1fr; \}/);
  assert.match(css, /\.lp-modality-matrix \{ grid-template-columns:1fr; \}/);
  assert.match(css, /\.lp-product-grid \{ grid-template-columns:1fr;/);
});

test("platform overview presents four connected layers with working links", () => {
  const overview = home.slice(home.indexOf('class="lp-platform-layers"'), home.indexOf('id="quickstart"'));
  assert.equal((overview.match(/class="lp-platform-layer"/g)||[]).length,4);
  for (const heading of ["Inference","Infrastructure","Cybersecurity","Control plane"]) assert.ok(overview.includes("<h3>"+heading+"</h3>"));
  const ids = new Set([...home.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
  for (const [,target] of overview.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(target),target);
  assert.doesNotMatch(overview,/lp-product-card/);
  assert.match(css,/\.lp-platform-layer a:focus-visible/);
});

test("homepage follows the 7-part hierarchy with restrained group accents", () => {
  const hero = home.indexOf('class="lp-hero"');
  const products = home.indexOf('class="lp-section lp-products" id="products"');
  const api = home.indexOf('class="lp-closing lp-quickstart" id="quickstart"');
  const details = home.indexOf('class="lp-section lp-stack" id="platform-details"');
  const workspace = home.indexOf('class="lp-section lp-workflow"');
  const ecosystem = home.indexOf('class="lp-section lp-more"');
  const pricing = home.indexOf('class="lp-section lp-pricing"');
  assert.ok(hero >= 0 && hero < products && products < api && api < details
    && details < workspace && workspace < ecosystem && ecosystem < pricing,
    "Expected Hero → Products → Eight modalities → Featured → Workspace → Ecosystem → Pricing");
  assert.equal([...home.matchAll(/class="lp-platform-layer"/g)].length, 4);
  assert.equal([...home.matchAll(/class="lp-example-description"/g)].length, 8);
});



test("proof panels show genuine control structures without pretending to be live data", () => {
  for (const term of [
    "Illustrative preview", "Backing model", "System instructions",
    "MCP servers", "Request billing", "Published", "Model deployments",
    "aws --endpoint-url", "POST /ai-shield/analyze",
    "Response fields", "Illustrative control layout"
  ]) assert.ok(home.includes(term), "Missing useful product proof: " + term);
  assert.match(home, /class="lp-proof-interface" aria-label="Illustration/);
  assert.doesNotMatch(home, /12\.4k Requests|\$18\.20 Spend|Customer logo|agent\/acme\/support-bot/);
});

test("console and organizations share one coherent workspace section", () => {
  const workspaceStart = home.indexOf('class="lp-section lp-workflow"');
  const workspaceEnd = home.indexOf('class="lp-section lp-more"', workspaceStart);
  const workspace = home.slice(workspaceStart, workspaceEnd);
  assert.match(workspace, /id="console"/);
  assert.match(workspace, /id="organizations"/);
  assert.match(workspace, /class="lp-workspace-console"/);
  assert.match(workspace, /class="lp-workspace-org"/);
  assert.match(workspace, /API, deployment and storage charges/);
  assert.match(workspace, /per-member and per-key limits/);
  assert.doesNotMatch(home.slice(home.indexOf('class="lp-section lp-stack"'), workspaceStart), /id="organizations"/);
});

test("pricing keeps distinct API, deployment, storage, and subscription billing", () => {
  for (const label of ["MODEL API", "DEPLOYMENTS", "SPARKBOXES", "BUCKETS", "AI SHIELD", "ORGANIZATIONS"]) {
    assert.ok(home.includes("<span>" + label + "</span>"), "Missing billing category " + label);
  }
  assert.match(home, /Storage, requests &amp; transfer/);
  assert.match(home, /Deployment fee \+ usage/);
  assert.match(home, /Model-specific usage/);
  assert.match(home, /href="sparkboxes.html#pricing"/);
  assert.match(home, /Shared wallet and seat plans/);
  assert.match(read("pricing.html"), /id="cloud-plans"/);
});

test("quickstart precedes pricing and retains all example panels", () => {
  assert.match(home, /class="lp-closing lp-quickstart" id="quickstart"/);
  assert.match(home, /class="lp-code lp-quickstart-workbench"/);
  assert.match(home, /class="lp-compare-table"/);
  assert.match(home, /<script defer src="scripts\/home-brand-mark\.js"><\/script>/);
  assert.equal([...home.matchAll(/data-example-panel=/g)].length,8);
  assert.ok(home.indexOf('id="quickstart"') < home.indexOf('id="pricing"'));
});

test("product actions are real prominent buttons and deploy links resolve to its console", () => {
  assert.equal([...home.matchAll(/class="lp-proof-link"/g)].length,6);
  assert.match(home,/class="lp-deploy-preview-footer"[\s\S]*?<a class="lp-preview-action" href="\/console\/deploy">Deploy model/);
  assert.match(home,/href="\/console\/deploy">Browse deployments/);
  assert.match(home,/href="\/console\/deploy"><span>DEPLOYMENTS<\/span>/);
  assert.doesNotMatch(home,/class="lp-deploy-preview-footer"[\s\S]*?<b>Deploy model/);
  assert.match(css,/\.lp-proof-link,[\s\S]*?min-height:47px;padding:12px 20px/);
  assert.match(css,/background:#ffd625;border:1px solid #ffd625/);
  assert.match(css,/\.lp-deploy-preview-footer \.lp-preview-action/);
  assert.match(css,/\.lp-proof-link:focus-visible/);
});

test("preview accent colors and workspace padding are intentionally differentiated", () => {
  for (const name of ["lp-deploy-preview-status","lp-bucket-preview-symbol","lp-shield-indicator",
    "lp-council-toolname","lp-lightning-workspace","lp-desktop-window"]) {
    assert.ok(home.includes(name),"Missing purposeful preview element "+name);
  }
  for (const selector of [".lp-deploy-preview {",".lp-bucket-visual {",".lp-proof-interface {",
    ".lp-council-visual {","#lp-tool-preview-cli {","#lp-tool-preview-lightning {",
    "#lp-tool-preview-app {"]) {
    assert.ok(css.includes(selector),"Missing preview styling "+selector);
  }
  assert.match(css,/\.lp-workspace-layout > \.lp-workspace-console,[\s\S]*?padding:clamp\(32px,4vw,64px\)!important/);
  assert.match(css,/\.lp-workspace-layout > \.lp-workspace-org \{[\s\S]*?padding-left:clamp\(35px,4vw,65px\)!important/);
});

test("featured infrastructure and developer ecosystem have readable dedicated spotlights", () => {
  assert.equal([...home.matchAll(/class="lp-tool-entry"/g)].length,4);
  for(const id of ["council","cli","lightning","app"]) {
    assert.match(home,new RegExp('<article class="lp-tool-entry" id="'+id+'"'));
  }
  assert.doesNotMatch(home,/class="lp-builder-grid"|class="lp-experience-links"/);
  assert.match(home,/class="lp-deploy-preview" aria-label="Illustrative deployment setup controls"/);
  assert.match(home,/class="lp-bucket-visual"/);
  assert.match(css,/\.lp-proof-pair \{display:flex;flex-direction:column;/);
  assert.match(css,/\.lp-tools-workspace \{[^}]*grid-template-columns:/);
  assert.match(css,/\.lp-tools-previews \[hidden\]/);
  assert.match(css,/@media\(max-width:900px\)[^\n]*\.lp-tools-workspace \{ grid-template-columns:1fr;/);
});

test("unnecessary all-caps section kickers have been removed", () => {
  assert.doesNotMatch(home,/class="lp-kicker"|class="lp-detail-eyebrow"|class="lp-hero-overline"|class="lp-hero-demo-overline"/);
  assert.doesNotMatch(home,/ONE INTEGRATED PLATFORM|INFERENCEPORT \/ CONNECTED CAPABILITIES|SELECT A CAPABILITY TO EXPLORE/);
});


test("product spotlights restore main-site capability depth without a wall of cards", () => {
  const details = ["agents","deploy","buckets","shield"];
  assert.doesNotMatch(home.slice(home.indexOf('class="lp-hero-grid"'),home.indexOf('id="customers"')),/class="lp-feature-points"/);
  for(const id of details) {
    const at=home.indexOf('id="'+id+'"');
    assert.ok(at>0,"Missing product area "+id);
    assert.match(home.slice(at,at+3200),
      /class="lp-feature-points(?: lp-feature-points--inverse| lp-feature-points-shield)?"/,
      "Product section lacks useful capabilities: "+id);
  }
  assert.equal((home.match(/class="lp-feature-points/g)||[]).length,details.length);
  assert.match(home,/HTTP or SSE MCP servers/);
  assert.match(home,/organization’s workspace/);
  assert.match(home,/AWS CLI or compatible SDKs/);
  assert.match(home,/prompt injection/);
  assert.match(home,/Claude Code, Cursor, VS Code, Claude Desktop/);
  assert.match(home,/stdin support/);
  assert.match(home,/Lightning Image Turbo/);
  assert.match(home,/import GGUF files/);
  assert.match(home,/per-member and per-key limits/);
});

test("illustrative previews show actual developer workflows, not placeholder feature lists", () => {
  const {existsSync,statSync}=require("node:fs");
  const screenshot=path.join(root,"img/examples/cucumber.png");
  assert.ok(existsSync(screenshot) && statSync(screenshot).size>1000,
    "The original desktop screenshot asset must be present");
  assert.match(home,/class="lp-desktop-window"/);
  assert.match(home,/src="img\/examples\/cucumber.png"/);
  assert.match(home,/class="lp-lightning-message lp-lightning-message--assistant"/);
  assert.match(home,/class="lp-council-request"/);
  assert.match(home,/class="lp-bucket-files"/);
  assert.match(home,/class="lp-model-catalog"/);
  assert.match(home,/class="lp-shield-actions"/);
  assert.match(home,/class="lp-agent-journey"/);
  assert.match(css,/\.lp-desktop-window img \{display:block;width:100%;/);
  assert.match(css,/\.lp-lightning-message--user/);
  assert.match(css,/\.lp-feature-points li:before/);
  assert.doesNotMatch(home,/12\.4k Requests|\$18\.20 Spend/);
});

test("restored detail keeps working CTAs, API tabs and semantic structure", () => {
  assert.match(home,/href="\/console\/deploy">Browse deployments/);
  assert.match(home,/href="\/console\/deploy">Deploy model/);
  assert.match(home,/href="chat\/">Try Lightning chat/);
  assert.match(home,/href="install.html#install">Download the desktop app/);
  assert.match(home,/href="\/console\/agents">Configure an agent/);
  assert.equal((home.match(/data-example-tab=/g)||[]).length,8);
  assert.equal((home.match(/class="lp-tool-entry"/g)||[]).length,4);
});


test("Shield retains original protection scope and shows a concrete example response", () => {
  const shield=home.slice(home.indexOf('<article class="lp-proof-shield"'),home.indexOf("</article>",home.indexOf('<article class="lp-proof-shield"')));
  for(const expected of ["Sign-up and trial abuse","Identity and account risk","Content moderation",
    "Prompt and agent protection","Actionable decisions","Disposable email indicators",
    "risk_score","confidence","decision","reasons","Rate limit","Illustrative only"]) {
    assert.ok(shield.includes(expected),"Missing Shield product explanation: "+expected);
  }
  assert.match(shield,/class="lp-shield-json"/);
  assert.match(shield,/class="lp-shield-demo-input"/);
  assert.match(css,/\.lp-shield-json \{/);
  assert.doesNotMatch(shield,/class="lp-shield-schema" aria-label="Shield analyze API response fields"/);
});

test("Lightning is clearly a browser chat product separate from the API", () => {
  const light=home.slice(home.indexOf('id="lightning"'),home.indexOf('id="app"')) + home.slice(home.indexOf('id="lp-tool-preview-lightning"'),home.indexOf('id="lp-tool-preview-app"'));
  assert.match(light,/Chat in your browser/);
  assert.match(light,/for programmatic requests and usage-based billing/i);
  assert.match(light,/href="#api">Pay-to-Go model API/);
  assert.match(light,/href="chat\/">Try Lightning chat/);
  assert.match(light,/class="lp-lightning-workspace"/);
  assert.match(light,/class="lp-lightning-conversation"/);
  assert.doesNotMatch(light,/Hosted AI, ready when you are/);
});

test("technical demos present meaningful workflows without fake live claims or redundant gradient frames", () => {
  for(const term of ["lp-council-voices","lp-council-review-stages","lp-council-synthesis",
    "lp-cli-step-label","lp-cli-terminal-body","lp-shield-json",
    "lp-lightning-compose","Actual app screenshot"]) {
    assert.ok(home.includes(term),"Missing purposeful product preview: "+term);
  }
  assert.match(css,/\.lp-tools-previews \.lp-ecosystem-visual/);
  assert.match(css,/\.lp-tool-entry \{[^}]*border-bottom:/);
  assert.match(css,/\.lp-desktop-visual \.lp-desktop-window img \{[\s\S]*?max-height:none/);
});


test("bucket docs URLs, logo caption and light quickstart contrast stay correct", () => {
  const correct="https://docs.inferenceport.ai/en/latest/api/buckets.html";
  assert.equal(home.split('href="'+correct+'"').length-1,2,
    "Both bucket documentation references must point to the current docs path");
  assert.doesNotMatch(home,/docs\.inferenceport\.ai\/api\/buckets\.html/);
  assert.doesNotMatch(home,/ip-architecture-core-caption|THE UNIFIED PLATFORM/);
  assert.match(css,/:root:not\(\[data-theme="dark"\]\) \.lp-hero-demo-intro > \.lp-feature-points li \{[\s\S]*?color:#455365/);
  assert.match(css,/:root:not\(\[data-theme="dark"\]\) \.lp-hero-demo-intro > \.lp-feature-points strong \{[\s\S]*?color:#111a28/);
});

test("continuous atmospheric canvas is real scroll-linked weather, not cropped side stickers", () => {
  const weather=read("scripts/home-weather.js");
  assert.match(home,/<div class="lp-weather" id="lp-weather" aria-hidden="true" data-phase="cloud"><\/div>/);
  assert.match(home,/<script defer src="scripts\/home-weather\.js"><\/script>/);
  assert.match(weather,/window\.matchMedia\("\(min-width: 1024px\)"\)/);
  assert.match(weather,/window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)/);
  assert.match(weather,/Boolean\(navigator\.connection && navigator\.connection\.saveData\)/);
  assert.match(weather,/window\.requestAnimationFrame\(frame\)/);
  assert.match(weather,/targetScroll=window\.scrollY/);
  assert.match(weather,/scroll=mix\(scroll,targetScroll,1-Math\.exp\(-delta\/165\)\)/);
  assert.match(weather,/const shift=scroll\*cloud\.depth\+clock\*/);
  assert.match(weather,/ctx\.createLinearGradient\(0,0,width,0\)/);
  assert.match(weather,/ctx\.globalCompositeOperation="destination-in"/);
  assert.match(weather,/function rainPass\(weight\)/);
  assert.match(weather,/function electricPass\(weight\)/);
  assert.match(weather,/function waterPass\(weight\)/);
  assert.match(weather,/if\(el\) sectionY\[id\]=window\.scrollY/);
  assert.match(weather,/host\.dataset\.weatherScroll=Math\.round\(scroll\)/);
  assert.match(weather,/window\.addEventListener\("scroll",onScroll,\{passive:true\}\)/);
  assert.match(weather,/canvas\.getContext\("2d",\{alpha:true\}\)/);
  assert.match(weather,/visible=!document\.hidden/);
  assert.match(css,/\.lp-weather-canvas \{[\s\S]*?width:100%/);
  assert.match(css,/@media \(max-width:1023px\),\(prefers-reduced-motion:reduce\)/);
  assert.match(css,/\.lp-weather \{[\s\S]*?pointer-events:none/);
  assert.doesNotMatch(weather,/setInterval|setTimeout|fetch\(|WebGLRenderer|THREE|measureGutters|lp-weather-rail/);
  assert.doesNotMatch(css,/\.lp-weather-rail--left|\.lp-weather-rail--right/);
});

test("atmosphere tuning keeps cloud motion calm while preserving readable weather", () => {
  const js=read("scripts/home-weather.js");
  assert.match(js,/depth:near\?\.13:\.05/);
  assert.match(js,/cloud\.depth\*\.0065\+\.002/);
  assert.match(js,/Math\.sin\(clock\*\.000085\+cloud\.sway\*6\)\*18/);
  assert.match(js,/Math\.sin\(clock\*\.00005\+cloud\.sway\)\*\.022/);
  assert.match(js,/for\(let i=0;i<78;i\+\+\)/);
  assert.match(js,/weight\*\(themeDark\?\.46:\.30\)/);
  assert.match(js,/const length=13\+rand\(i\*8\.33\+6\)\*35/);
  assert.match(js,/waterPass\(Math\.max\(buckets\*\.96,desktopAI\*\.52,\.06\)\)/);
  assert.match(js,/electricPass\(Math\.max\(shield\*\.39,lightning\*1\.04,\.07\)\)/);
  assert.match(js,/ctx\.globalAlpha=power\*\.66/);
  assert.match(js,/scroll=mix\(scroll,targetScroll,1-Math\.exp\(-delta\/165\)\)/);
  // Preserve the original accessibility, performance, and layout protections.
  assert.match(js,/const CANVAS_LIMIT=1\.5, FPS=30/);
  assert.match(js,/function softenCenter\(\)/);
  assert.match(js,/reduced\.matches\|\|saveData/);
  assert.match(js,/window\.addEventListener\("scroll",onScroll,\{passive:true\}\)/);
});


test("six recognizable marks are grouped as customers and startup-program memberships", () => {
  const section = home.match(/<section class="lp-trust" id="customers"[\s\S]*?<\/section>/);
  assert.ok(section, "The customer and program band should be visible in static HTML");
  const band=section[0];
  assert.ok(home.indexOf('id="customers"') > home.indexOf('class="lp-hero-grid"'));
  assert.ok(home.indexOf('id="customers"') < home.indexOf('id="products"'));
  assert.doesNotMatch(home, /class="lp-hero-bottom"/);
  assert.match(band,/Used by 1k\+ teams and enterprises building in production/);
  assert.match(band,/Pollinations collaboration/);
  assert.match(band,/Startup programs/);
  assert.ok(band.includes("Recipient of $21,000+ in cloud and AI infrastructure credits and grants from Microsoft for Startups, E2B, and OpenRouter."));
  assert.match(band,/aria-labelledby="lp-trust-programs-title"/);
  for (const [name,url,asset] of [
    ["Pollinations.ai","https://pollinations.ai/","pollinations.svg"],
    ["TomdacatAI","https://ai.tomdacat.com/","tomdacat.svg"],
    ["ReyGrid","https://reygrid.com/","reygrid.png"],
  ]) {
    assert.ok(band.includes(url), "Missing customer destination "+name);
    assert.ok(band.includes("/img/brands/"+asset), "Missing customer logo "+name);
    assert.ok(fs.existsSync(path.join(root,"img/brands",asset)), "Missing local asset "+asset);
  }
  for (const [name,url] of [
    ["E2B for Startups","https://e2b.dev/startups"],
    ["Microsoft for Startups","https://www.microsoft.com/en-us/startups"],
    ["OpenRouter for Startups","https://openrouter.ai/startup-program"]
  ]) {
    assert.ok(band.includes('aria-label="'+name+'"'),"Missing labeled startup link "+name);
    assert.ok(band.includes(url),"Missing startup program link "+name);
  }
  assert.match(band,/\/partnerships\/pollinations\.html/);
  assert.match(band,/\/img\/brands\/e2b-for-startups\.png/);
  assert.match(band,/Partner-badges_1\.png/);
  assert.match(band,/\/img\/brands\/openrouter\.svg/);
  const programBand=band.match(/<ul class="lp-trust-list lp-trust-program-list"[\s\S]*?<\/ul>/)?.[0];
  assert.ok(programBand,"Startup program logo row must exist");
  const order=["E2B for Startups","OpenRouter for Startups","Microsoft for Startups"];
  assert.deepEqual([...programBand.matchAll(/aria-label="([^"]+ for Startups)"/g)].map(m=>m[1]),order);

  const badge=fs.readFileSync(path.join(root,"img/brands/e2b-for-startups.png"));
  assert.equal(badge.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  assert.match(css,/\.lp-trust-mark:focus-visible/);
  assert.match(css,/@media \(max-width:520px\)/);
  assert.match(css,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.doesNotMatch(band,/lp-trust-story|lp-trust-index|lp-trust-tile/);
  const footer=read("components/ip-footer.js");
  for (const url of ["https://e2b.dev/startups","https://www.microsoft.com/en-us/startups","https://openrouter.ai/startup-program"]) {
    assert.ok(footer.includes(url),"Missing footer startup link "+url);
  }
  assert.match(footer,/href="\/index\.html#customers"/);
  assert.match(footer,/src="\/img\/brands\/e2b-for-startups\.png"/);
  assert.match(footer,/src="\/img\/brands\/openrouter\.svg"/);
  const footerProgramRow=footer.match(/class="ipf-startup-list"[\s\S]*?<\/div>/)?.[0];
  assert.ok(footerProgramRow);
  assert.deepEqual([...footerProgramRow.matchAll(/aria-label="([^"]+ for Startups)"/g)].map(m=>m[1]),["E2B for Startups","OpenRouter for Startups","Microsoft for Startups"]);

  assert.match(read("styles/shared.css"),/\.ipf-startup-list > a:focus-visible/);
});


test("visual comparison preserves product links and integration boundaries", () => {
  const comparison = home.slice(home.indexOf('id="lp-topology"'),home.indexOf('class="lp-stack-heading"'));
  for (const term of ["Example multi-provider stack","With InferencePort","Fewer integrations","Less maintenance","Amazon Bedrock Guardrails","OpenRouter","Azure Blob Storage"]) assert.ok(comparison.includes(term),term);
  for (const target of ["shield","api","agents","buckets","deploy","organizations"]) assert.ok(comparison.includes('href="#'+target+'"'),target);
  assert.equal((comparison.match(/<th scope="row">/g)||[]).length,6);
  assert.doesNotMatch(comparison,/lp-integration-note|lp-compare-services|separate S3 credentials/);
  assert.doesNotMatch(comparison,/data-flow-|POST \/|<code>/);
  assert.match(home,/One account, transparent pricing\./);
  const council = home.slice(home.indexOf('id="lp-tool-preview-council"'), home.indexOf('id="lp-tool-preview-cli"'));
  assert.doesNotMatch(council, /Model [ABC]<\/span>|lp-council-indicator|lp-council-command/);
  for (const id of ["deepseek-v4.1-flash-1017", "claude-sonnet-5", "beam-1.0-501b-a23b"]) assert.ok(council.includes(id));
  assert.match(council, /Not live output/);
});


test("deployment and storage previews use documented request paths and fields", () => {
  for (const field of ["GET /v1/deploy/models", "GET /v1/deploy/model-status/{model_id}", "POST /v1/deploy", "display_model_id", "/{owner_id}/s3"]) assert.ok(home.includes(field), field);
  assert.match(home, /git diff \| ipx shield scan --task dlp --fail-on review/);
});


test("catalog is a live list-price preview and request examples are optional", () => {
  assert.match(home, /data-home-models/);
  assert.match(home, /<details class="lp-api-examples" id="api-examples">/);
  const js=read("scripts/home-product-preview.js");
  assert.match(js, /https:\/\/api\.inferenceport\.ai\/v1\/models/);
  assert.match(js, /data-tool-select/);
  assert.match(css, /:root\[data-theme="dark"\] \.lp-quickstart \.lp-button-clear/);
  assert.equal([...home.matchAll(/data-tool-select=/g)].length,4);
  assert.equal([...home.matchAll(/data-tool-preview=/g)].length,4);
});


test("pricing distinguishes wallet charges from subscription plans and preserves plan rates", () => {
  const pricing = read("pricing.html");
  assert.ok(pricing.indexOf('id="api-wallet"') < pricing.indexOf('id="organizations"'));
  assert.ok(pricing.indexOf('id="organizations"') < pricing.indexOf('id="cloud-plans"'));
  assert.equal((pricing.match(/href="sparkboxes.html#pricing"/g)||[]).length,1);
  let depth=0;
  for(const tag of pricing.matchAll(/<\/?div\b[^>]*>/gi)){ depth += tag[0].startsWith("</") ? -1 : 1; assert.ok(depth>=0,"Unexpected closing div"); }
  assert.equal(depth,0,"Unclosed pricing container");
  for (const id of ["api-wallet","cloud-plans","local-includes","feature-comparison","organizations","upgrade-instructions"]) assert.equal([...pricing.matchAll(new RegExp('id="'+id+'"','g'))].length,1,id);
  for (const value of ["9.99","15.99","29.99","99.99","7.99","20"]) assert.ok(pricing.includes("<sup>$</sup>"+value));
  assert.match(pricing,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(pricing,/:root\[data-theme="dark"\] \{ --success-ink: #6ee7b7; \}/);
  assert.match(pricing,/href="\/console\/billing"/);
  assert.match(pricing,/Storage, requests &amp; transfer/);
  assert.match(pricing,/Decision models/i);
  assert.doesNotMatch(pricing,/class="btn (?:btn-plan-outline|btn-plan-primary|org-btn-primary) mt-3"/);
});


test("homepage leads with scale and keeps complex exploration below the catalog", () => {
  const hero = home.slice(home.indexOf('class="lp-hero"'), home.indexOf('id="customers"'));
  for (const term of ["OpenAI-compatible API", "500+", "8</dt>", "1k+", "1.2B", "Tokens processed daily", "data-home-model-count"]) assert.ok(hero.includes(term), term);
  assert.doesNotMatch(hero, /id="lp-topology"|lp-api-routing|lp-hero-mark|data-route-model/);
  assert.match(hero, /<h1 id="lp-title">AI infrastructure and models\./);
  assert.match(hero, /class="lp-hero-signature" aria-hidden="true"/);
  assert.match(hero, /class="lp-hero-rings"/);
  assert.doesNotMatch(hero, /class="lp-system"|class="lp-connections"/);
  assert.match(hero, /href="marketplace.html"/);
  const products = home.slice(home.indexOf('id="products"'),home.indexOf('id="quickstart"'));
  for (const target of ["#api","#shield","#buckets","#organizations","sparkboxes.html","platform.html"]) {
    assert.ok(products.includes('href="'+target+'"'), target);
  }
  assert.match(navbar, /class="ipn-cta" href="\/console">Open console/);
  assert.match(platform, /dedicated Sparkbox/);
  assert.match(platform, /separate S3 credentials/);
  assert.ok(platform.indexOf('id="organizations"') < platform.indexOf('id="app"'));
  assert.doesNotMatch(home,/Configure each service independently|Select a preview to see|class="lp-catalog-note"/);
  assert.match(home,/text model list rates in USD per million tokens/);
  assert.ok(home.indexOf('class="lp-api-routing"') > home.indexOf('id="api-examples"'));
  assert.ok(home.indexOf('class="lp-api-routing"') < home.indexOf('class="lp-code lp-quickstart-workbench"'));
  assert.ok(home.indexOf('id="lp-topology"') > home.indexOf('id="quickstart"'));
  assert.ok(home.indexOf('class="lp-integration-compare lp-compare-editorial"') > home.indexOf('id="quickstart"'));
  assert.match(read("scripts/home-product-preview.js"), /available\.size\.toLocaleString/);
});

test("brand mark illustrates switching models through one endpoint", () => {
  const js=read("scripts/home-brand-mark.js");
  assert.match(home,/class="lp-hero-mark" aria-hidden="true"/);
  assert.match(home,/M320 45h145L352 233h121L183 580l105-252H183z/);
  assert.doesNotMatch(home,/data-flow-step|data-flow="|scripts\/home-flow\.js/);
  assert.match(js,/ExtrudeGeometry/);
  assert.match(home,/Switch models\. Keep the same API\./);
  assert.equal((home.match(/data-route-model=/g)||[]).length,3);
  assert.match(js,/id\.textContent=button\.dataset\.routeModel/);
  assert.match(js,/prefers-reduced-motion/);
  assert.match(js,/IntersectionObserver/);
  assert.match(css,/prefers-reduced-motion:reduce/);
});

test("homepage demo uses two contextual links and one accessible dialog", () => {
  const hero = home.indexOf('class="lp-hero"');
  const products = home.indexOf('class="lp-section lp-products" id="products"');
  const comparison = home.indexOf('id="lp-topology"');
  const demo = home.indexOf('<dialog class="lp-demo-dialog" id="demo"');
  assert.ok(hero >= 0 && hero < products && comparison > products && demo > comparison);
  assert.match(home.slice(hero, products), /data-demo-open/);
  assert.match(home.slice(comparison, home.indexOf("</section>", comparison)), /data-demo-open/);
  assert.equal([...home.matchAll(/data-demo-open/g)].length, 2);
  assert.doesNotMatch(home, /class="lp-section lp-demo"/);
  const block = home.slice(demo, home.indexOf("</dialog>", demo));
  const video = block.match(/<video\b[^>]*>/)[0];
  for (const attr of ["controls", "muted", "playsinline", 'preload="none"', "poster="]) assert.ok(video.includes(attr));
  assert.doesNotMatch(video, /\b(?:autoplay|loop)\b/);
  assert.match(block, /aria-labelledby="lp-demo-title"/);
  assert.match(block, /data-demo-close/);
  const files = [...block.matchAll(/(?:src|poster)="(\/img\/demo\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(files.some(f => f.endsWith(".mp4")) && files.some(f => f.endsWith(".webm")) && files.some(f => f.endsWith(".jpg")));
  for (const f of files) assert.ok(fs.statSync(path.join(root, f)).size > 10000);
  assert.match(block, /Illustrative comparison[^<]*Not live output/);
  assert.equal([...block.matchAll(/<li><strong>/g)].length, 6);
  const js = read("scripts/home-demo-video.js");
  assert.match(js, /showModal\(\)/);
  assert.match(js, /video\.pause\(\)/);
  assert.doesNotMatch(js, /video\.play\(|IntersectionObserver/);
  assert.match(css, /\.lp-demo-video\s*\{[^}]*aspect-ratio:16\/9/);
  assert.match(css, /\.lp-demo-dialog::backdrop/);
});

test("homepage uses original brand art and concrete visual product examples", () => {
  assert.doesNotMatch(home, /class="lp-layer-art"|class="lp-layer-terminal"|class="lp-layer-console"/);
  assert.match(home, /class="lp-product-editorial"/);
  assert.equal((home.match(/class="lp-showcase-crop"/g)||[]).length,2);
  const showcase=home.match(/<div class="lp-modality-showcase"[\s\S]*?(?=<div class="lp-platform-layers">)/)?.[0];
  assert.ok(showcase);
  for(const type of ["text","image","video","audio","3d","embedding","realtime","decision"]) {
    assert.ok(showcase.includes('href="marketplace.html?modality='+type+'"'),type);
  }
  for(const [,src] of showcase.matchAll(/<img src="([^"]+)"/g)) assert.ok(fs.statSync(path.join(root,src)).size>1000,src);
  assert.match(home,/class="lp-demo-context lp-film-poster"[\s\S]*?<img src="\/img\/demo\/home-demo-poster.jpg"/);
  assert.match(home,/<details class="lp-stack-comparison">/);
  assert.match(css,/\.lp-platform-layers \{display:grid/);
  assert.match(css,/\.lp-modality-showcase \{display:grid/);
});
