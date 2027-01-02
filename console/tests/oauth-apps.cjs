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
 window.disconnected = [];
 createRoot(document.querySelector("main")).render(<OAuthApps token="session" apiBase="https://example.test" authUrl="https://issuer.test"
  onLegacy={(ids) => { window.legacy = ids; }} onDisconnect={async (id) => { window.disconnected.push(id); }}/>);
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
		const grants = [];
		/* Set to make the next write fail. */
		let fail;
		let puts = 0;
		await p.route("**/*", async (route) => {
			const req = route.request(),
				url = new URL(req.url());
			if (req.isNavigationRequest())
				return route.fulfill({
					contentType: "text/html",
					body: "<main></main>",
				});
			assert.equal(req.headers().authorization, "Bearer session");
			if (req.method() === "DELETE") {
				grants.length = 0;
				return route.fulfill({ json: { ok: true } });
			}
			if (req.method() === "PUT") {
				puts++;
				return route.fulfill({ json: { client_id: "sample" } });
			}
			if (url.pathname.endsWith("/apps")) {
				if (req.method() === "POST") {
					const id = apps.length ? "sample" + apps.length : "sample";
					apps.push({
						...req.postDataJSON(),
						client_id: id,
						revision: "first",
					});
					/* Created, but the reply never arrives. */
					if (fail === "lost") {
						fail = undefined;
						return route.abort();
					}
					return route.fulfill({ json: { client_id: id } });
				}
				return route.fulfill({
					json: { apps, grants, legacy: ["old-app"] },
				});
			}
			return route.fulfill({ status: 404, json: { detail: "Not Found" } });
		});
		async function open() {
			await p.goto("https://example.test/authorized-apps/");
			for (const file of bundle.outputFiles) {
				if (file.path.endsWith(".css"))
					await p.addStyleTag({ content: file.text });
				else await p.addScriptTag({ content: file.text });
			}
		}
		const dialogs = [];
		p.on("dialog", (dialog) => {
			dialogs.push(dialog.type());
			return dialog.accept();
		});
		await open();
		await p.getByText("Register app", { exact: true }).click();
		await p.getByLabel("Application name").fill("Example");
		await p.getByLabel("Callback URLs").fill("https://example.test/cb");
		await p.getByLabel("Send chat completions").check();
		/* Apps use PKCE with Supabase: there is no client secret to ask for. */
		assert.equal(await p.getByText(/client secret for/).count(), 0);
		await p.getByRole("button", { name: "Register application" }).click();
		await p.getByText("https://issuer.test/auth/v1/oauth/authorize").waitFor();
		await p.getByText("https://issuer.test/auth/v1/oauth/token").waitFor();
		assert.deepEqual(apps[0].scopes, ["chat"]);
		assert.deepEqual(await p.evaluate(() => window.legacy), ["old-app"]);

		/* A lost reply is reported, and the app is not registered twice. */
		await p.getByText("Register app", { exact: true }).click();
		await p.getByLabel("Application name").fill("Second");
		await p.getByLabel("Callback URLs").fill("https://example.test/cb");
		await p.getByLabel("Send chat completions").check();
		fail = "lost";
		await p.getByRole("button", { name: "Register application" }).click();
		await p.getByText(/Second was saved, but the reply was lost/).waitFor();
		assert.equal(await p.getByLabel("Application name").count(), 0);
		assert.equal(apps.length, 2);

		/* Disconnecting ends the sign-in too, and keeps an unsaved draft. */
		grants.push({
			client_id: "other",
			name: "Other",
			scopes: ["chat"],
			budget: 1,
			expires_at: "2099-01-01T00:00:00Z",
			redirect_uri: "https://other.test/cb",
			last_used_at: null,
		});
		await open();
		await p.getByText("Register app", { exact: true }).click();
		await p.getByLabel("Application name").fill("Unsaved");
		await p.getByRole("button", { name: "Disconnect" }).click();
		await p.getByText("No apps have permission").waitFor();
		assert.deepEqual(await p.evaluate(() => window.disconnected), ["other"]);
		assert.equal(
			await p.getByLabel("Application name").inputValue(),
			"Unsaved",
		);

		/* An edit does not overwrite a newer change. */
		await open();
		await p.getByRole("button", { name: /^Edit/ }).first().click();
		apps[0].revision = "changed-elsewhere";
		await p.getByRole("button", { name: "Save changes" }).click();
		await p.getByText(/nothing was saved/).waitFor();
		assert.equal(puts, 0);
		/* Registering an app with management asks for nothing extra. */
		await open();
		await p.getByText("Register app", { exact: true }).click();
		await p.getByLabel("Application name").fill("Manager");
		await p.getByLabel("Callback URLs").fill("https://example.test/cb");
		dialogs.length = 0;
		await p.getByLabel(/^Manage your account/).check();
		await p.getByRole("button", { name: "Register application" }).click();
		await p.getByLabel("Application name").waitFor({ state: "detached" });
		assert.deepEqual(apps.at(-1).scopes, ["management"]);
		assert.equal(apps.at(-1).confirm_management, undefined);
		assert.deepEqual(dialogs, []);

		console.log("OAuth app registration passed");
	} finally {
		await browser.close();
	}
})().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
