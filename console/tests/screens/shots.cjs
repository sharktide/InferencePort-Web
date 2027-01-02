/* Renders console pages with sample data and saves a picture of each. Usage: node tests/screens/shots.cjs <out-dir> */
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("@playwright/test");
const esbuild = require("esbuild");
const { routes } = require("./fixtures.cjs");

const API = "https://us-east-2.api.inferenceport.ai";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS" };
const PERSONAL = ["overview", "billing", "api-key", "usage", "organizations", "settings", "account", "deploy", "shield", "authorized-apps", "agents", "agents@Create agent", "buckets", "buckets@Connect", "buckets@Credentials", "buckets@Pricing", "mcp", "deploy@Browse", "sparkboxes", "sparkboxes@Pricing"];
const ORG = ["org-overview", "org-members", "org-billing", "org-security", "org-audit", "org-keys", "org-usage", "org-invoices", "org-notifications", "org-policies"];

/* Layout problems a person would see: sideways scroll, boxes on top of each other, clipped labels. Runs in the page. */
function inspect() {
  const main = document.querySelector("main") || document.body;
  const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0].replace(/^.*?_/, "")}"${(el.textContent || "").trim().slice(0, 24)}"`;
  const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.position !== "absolute" && s.position !== "fixed"; };
  const problems = [];
  const over = document.documentElement.scrollWidth - innerWidth;
  if (over > 0) problems.push(`scrolls sideways ${over}px`);
  for (const parent of main.querySelectorAll("section, header, form, article, dl, ul, div")) {
    const kids = [...parent.children].filter(visible).filter((k) => getComputedStyle(k).display !== "inline");
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 2 && y > 2) problems.push(`overlap ${name(kids[i])} / ${name(kids[j])} ${Math.round(x)}x${Math.round(y)}`);
    }
  }
  for (const el of main.querySelectorAll("h1, h2, h3, button, label, dt, dd, th, td, a, span, strong, p")) {
    if (!visible(el) || getComputedStyle(el).display === "inline") continue;
    let scrolls = false;
    for (let up = el.parentElement; up && up !== main; up = up.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(up).overflowX)) { scrolls = true; break; }
    if (scrolls || el.closest("pre, code")) continue;
    if (el.scrollWidth - el.clientWidth > 2) problems.push(`spills ${name(el)} ${el.scrollWidth - el.clientWidth}px`);
    const r = el.getBoundingClientRect();
    if (r.right > innerWidth + 2) problems.push(`off screen ${name(el)}`);
  }
  return { problems: [...new Set(problems)].slice(0, 6), headings: [...main.querySelectorAll("h1, h2")].length, height: Math.round(main.getBoundingClientRect().height) };
}

(async () => {
  const out = path.resolve(process.argv[2] || "screens-out");
  fs.mkdirSync(out, { recursive: true });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "screens-"));
  await esbuild.build({
    entryPoints: [path.join(__dirname, "harness.tsx")], bundle: true, outfile: path.join(temp, "app.js"), jsx: "automatic",
    loader: { ".css": "global-css", ".module.css": "local-css", ".png": "dataurl", ".svg": "dataurl" },
    alias: {
      "next/navigation": path.join(__dirname, "../org-invite/next-navigation.ts"),
      "next/dynamic": path.join(__dirname, "next-dynamic.tsx"),
      "@supabase/supabase-js": path.join(__dirname, "supabase.ts"),
    },
    define: { "process.env.NODE_ENV": '"development"', "process.env.NEXT_PUBLIC_API_BASE_URL": '""', "process.env.NEXT_PUBLIC_INFERENCEPORT_API_BASE": '""', "process.env": "{}" },
  });
  const server = http.createServer((req, res) => {
    const file = req.url.split("?")[0];
    if (file === "/app.js" || file === "/app.css") {
      res.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : "text/css");
      return res.end(fs.readFileSync(path.join(temp, file.slice(1))));
    }
    res.setHeader("Content-Type", "text/html");
    res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const missing = new Set();
  const report = [];
  for (const tab of [...PERSONAL, ...ORG]) {
    for (const [label, width, theme] of [["desktop", 1440, "light"], ["desktop-dark", 1440, "dark"], ["mobile", 390, "light"]]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: "America/New_York" });
      await context.addInitScript(([t, isOrg]) => {
        localStorage.setItem("console-theme", t);
        if (isOrg) localStorage.setItem("console-org:u_ada", "acme");
      }, [theme, tab.startsWith("org-")]);
      const page = await context.newPage();
      page.on("pageerror", (error) => report.push(`${tab} ${label}: ${error.message}`));
      await page.route(`${API}/**`, async (route) => {
        const request = route.request();
        if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
        const { pathname } = new URL(request.url());
        const body = routes[pathname];
        if (body === undefined) missing.add(pathname);
        return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify(body ?? {}) });
      });
      const [address, press] = tab.split("@");
      await page.goto(`${origin}/console/${address}/`);
      await page.waitForTimeout(1500);
      if (press) {
        await page.locator("button:visible", { hasText: press }).first().click({ timeout: 5000 }).catch(() => report.push(`${tab} ${label}: could not press ${press}`));
        await page.waitForTimeout(800);
      }
      if (theme === "light") {
        const seen = await page.evaluate(inspect);
        report.push(`${tab} ${label}: ${seen.headings}h ${seen.height}px${seen.problems.length ? " | " + seen.problems.join("; ") : " ok"}`);
      }
      await page.screenshot({ path: path.join(out, `${tab}-${label}.png`), fullPage: true });
      await context.close();
    }
    console.log("shot", tab);
  }
  report.push("no sample data for: " + [...missing].sort().join(" "));
  fs.writeFileSync(path.join(out, "report.txt"), report.join("\n") + "\n");
  console.log(report.join("\n"));
  /* One notice on the run, so the results can be read without downloading anything. */
  console.log("::notice title=Layout check::" + report.join("\n").slice(0, 60000).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A"));
  await browser.close();
  server.closeAllConnections();
  server.close();
  fs.rmSync(temp, { recursive: true, force: true });
})().catch((error) => { console.error(error); process.exitCode = 1; });
