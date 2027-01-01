/* Browser smoke test with no external network or real account. */
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const assert = require("node:assert/strict");

(async () => {
	const bundle = await esbuild.build({
		stdin: {
			resolveDir: process.cwd(),
			loader: "tsx",
			contents: `
 import {createRoot} from "react-dom/client";
 import OAuthApps from "./src/components/console/panels/OAuthApps";
 createRoot(document.querySelector("main")).render(<OAuthApps token="session" email="test@example.com" apiBase="https://example.test"/>);
 `,
		},
		bundle: true,
		write: false,
		jsx: "automatic",
		outfile: "out.js",
		define: { "process.env.NODE_ENV": '"production"' },
	});
	const browser = await chromium.launch({
		executablePath: process.env.CHROMIUM_PATH || undefined,
	});
	try {
		const p = await browser.newPage({
			viewport: { width: 390, height: 845 },
		});
		p.setDefaultTimeout(5000);
		const apps = [];
		let decision;
		await p.route("**/*", async (route) => {
			const req = route.request(),
				url = new URL(req.url());
			if (req.isNavigationRequest())
				return route.fulfill({
					contentType: "text/html",
					body: "<main></main>",
				});
			assert.equal(req.headers().authorization, "Bearer session");
			if (url.pathname.endsWith("/apps")) {
				if (req.method() === "POST") {
					apps.push({ ...req.postDataJSON(), client_id: "sample" });
					return route.fulfill({
						json: { client_secret: "one-time-value" },
					});
				}
				return route.fulfill({ json: { apps, grants: [] } });
			}
			if (url.pathname.endsWith("/preview"))
				return route.fulfill({
					json: {
						name: "Example",
						revision: "one",
						scopes: ["chat"],
					},
				});
			decision = req.postDataJSON();
			return route.fulfill({
				json: { redirect: "https://issuer.test/authorize" },
			});
		});
		async function open(search = "") {
			await p.goto("https://example.test/authorized-apps/" + search);
			for (const file of bundle.outputFiles) {
				if (file.path.endsWith(".css"))
					await p.addStyleTag({ content: file.text });
				else await p.addScriptTag({ content: file.text });
			}
		}
		await open();
		await p.getByText("Register app", { exact: true }).click();
		await p.getByLabel("Application name").fill("Example");
		await p.getByLabel("Callback URLs").fill("https://example.test/cb");
		await p.getByLabel("Send chat completions").check();
		await p.getByLabel(/Require a client secret/).check();
		await p.getByRole("button", { name: "Register application" }).click();
		await p.getByText("one-time-value").waitFor();
		assert.deepEqual(apps[0].scopes, ["chat"]);
		await p.getByText("Dismiss").click();
		assert.equal(await p.getByText("one-time-value").count(), 0);
		await open(
			"?client_id=sample&scope=chat&state=aaaaaaaaaaaaaaaa&redirect_uri=https://example.test/cb&code_challenge_method=S256&response_type=code&code_challenge=" +
				"a".repeat(43),
		);
		await p.getByLabel("Monthly credit limit").fill("4.25");
		await p.getByText("Continue to authorization").click();
		await p.waitForURL("https://issuer.test/authorize");
		assert.equal(decision.budget, "4.25");
		assert.equal(decision.approve, true);
		assert.equal(decision.revision, "one");
		console.log("OAuth registration and consent passed");
	} finally {
		await browser.close();
	}
})().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
