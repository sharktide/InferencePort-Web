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
const PERSONAL = ["overview", "billing", "api-key", "usage", "organizations", "settings", "account", "deploy", "shield", "authorized-apps"];
const ORG = ["org-overview", "org-members", "org-billing", "org-security", "org-audit", "org-keys", "org-usage", "org-invoices", "org-notifications", "org-policies"];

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
      await page.goto(`${origin}/console/${tab}/`);
      await page.waitForTimeout(1500);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (overflow > 0) report.push(`${tab} ${label}: overflows sideways by ${overflow}px`);
      await page.screenshot({ path: path.join(out, `${tab}-${label}.png`), fullPage: true });
      await context.close();
    }
    console.log("shot", tab);
  }
  report.push("no sample data for: " + [...missing].sort().join(" "));
  fs.writeFileSync(path.join(out, "report.txt"), report.join("\n") + "\n");
  console.log(report.join("\n"));
  await browser.close();
  server.closeAllConnections();
  server.close();
  fs.rmSync(temp, { recursive: true, force: true });
})().catch((error) => { console.error(error); process.exitCode = 1; });
