/** Browser regression: the invitation dialog must survive the organization list loading behind it. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("@playwright/test");
const esbuild = require("esbuild");

const API = "https://us-east-2.api.inferenceport.ai";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, X-InferencePort-Org",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
};

(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "org-invite-"));
  let browser;
  let server;
  try {
    await esbuild.build({
      entryPoints: [path.join(__dirname, "harness.tsx")],
      bundle: true,
      outfile: path.join(temp, "app.js"),
      jsx: "automatic",
      loader: { ".css": "css", ".module.css": "local-css" },
      alias: {
        "next/navigation": path.join(__dirname, "next-navigation.ts"),
        "next/dynamic": path.join(__dirname, "next-dynamic.ts"),
        "@supabase/supabase-js": path.join(__dirname, "supabase.ts"),
      },
      define: {
        "process.env.NODE_ENV": '"development"',
        "process.env.NEXT_PUBLIC_API_BASE_URL": '""',
        "process.env.NEXT_PUBLIC_INFERENCEPORT_API_BASE": '""',
      },
    });
    server = http.createServer((req, res) => {
      const file = req.url.split("?")[0];
      if (file === "/app.js" || file === "/app.css") {
        res.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : "text/css");
        res.end(fs.readFileSync(path.join(temp, file.slice(1))));
      } else {
        res.setHeader("Content-Type", "text/html");
        res.end('<!doctype html><html><head><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
      }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch();
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (error) => console.error("page error:", error.message));

    /* Hold the organization list until the dialog is on screen, which is the order that broke it. */
    let releaseOrgs;
    const orgsHeld = new Promise((resolve) => { releaseOrgs = resolve; });
    const accepted = [];
    await page.route(`${API}/**`, async (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      const json = (body) => route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify(body) });
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
      if (pathname === "/v1/config") return json({ supabase: { url: "https://supabase.invalid", publishableKey: "test" }, dashboard: {} });
      if (pathname === "/v1/orgs") {
        await orgsHeld;
        return json({ orgs: [] });
      }
      if (pathname === "/v1/orgs/invitations/preview") {
        return json({ org_name: "Acme Labs", org_slug: "acme-labs", email: "invitee@example.com", role: "admin", expires_at: "2099-01-01T00:00:00Z" });
      }
      if (pathname === "/v1/orgs/invitations/accept") {
        accepted.push(request.postDataJSON());
        return json({ org: { id: "org-1", slug: "acme-labs", name: "Acme Labs", role: "admin", member_count: 2, effective_plan: "free", counts: { teams: 0 } } });
      }
      return json({});
    });

    await page.goto(`${origin}/?org_invite=test-token`);
    const dialog = page.getByRole("dialog", { name: "Organization invitation" });
    const accept = dialog.getByRole("button", { name: "Accept" });
    await accept.waitFor();
    assert.ok(!page.url().includes("org_invite"), "The token should leave the address bar once it is read");

    releaseOrgs();
    await page.getByText("You are not in any organization yet.").waitFor();
    assert.equal(await accept.isVisible(), true, "The invitation dialog closed when the organization list loaded");

    await accept.click();
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(accepted, [{ token: "test-token" }]);
    console.log("PASS: the invitation stays open while organizations load, and Accept sends its token");
  } finally {
    if (browser) await browser.close();
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    fs.rmSync(temp, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
