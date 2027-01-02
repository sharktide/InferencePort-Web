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
		const grants = [];
		const posts = [];
		let decision;
		/* What the consent preview asks for. */
		let scopes = ["chat"];
		/* Undefined stands for an API that cannot grant less than was asked. */
		let maxDays = 365;
		/* Set to make the next write or decision fail. */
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
					posts.push(id);
					/* Created, but the reply never arrives. */
					if (fail === "lost") {
						fail = undefined;
						return route.abort();
					}
					return route.fulfill({
						json: {
							client_id: id,
							client_secret: "one-time-value",
						},
					});
				}
				return route.fulfill({ json: { apps, grants } });
			}
			if (url.pathname.endsWith("/preview"))
				return route.fulfill({
					json: {
						name: "Example",
						revision: "one",
						scopes,
						max_days: maxDays,
					},
				});
			decision = req.postDataJSON();
			posts.push("authorize:" + decision.approve);
			if (fail === "decide") {
				fail = undefined;
				return route.fulfill({ status: 500, json: { detail: "Nope" } });
			}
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
		/* Answers for the next dialogs; anything after them is accepted. */
		const answers = [];
		const dialogs = [];
		p.on("dialog", (dialog) => {
			dialogs.push(dialog.type());
			const yes = answers.length ? answers.shift() : true;
			if (!yes) return dialog.dismiss();
			return dialog.accept(
				dialog.type() === "prompt" ? "ALLOW MANAGEMENT" : "",
			);
		});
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

		/* Revoking a grant keeps an unsaved draft. */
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
		await p.getByRole("button", { name: "Revoke spending" }).click();
		await p.getByText("No apps have permission").waitFor();
		assert.equal(
			await p.getByLabel("Application name").inputValue(),
			"Unsaved",
		);

		/* An edit does not overwrite a newer change. */
		await open();
		await p.getByRole("button", { name: /^Edit/ }).first().click();
		apps[0].revision = "changed-elsewhere";
		await p.getByRole("button", { name: "Save and revoke grants" }).click();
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

		/* The person authorizing turns management on, through three prompts. */
		const consent = (scope) =>
			`?client_id=sample&scope=${scope}&state=aaaaaaaaaaaaaaaa&redirect_uri=https://example.test/cb&code_challenge_method=S256&response_type=code&code_challenge=` +
			"a".repeat(43);
		scopes = ["chat", "speech", "management"];
		await open(consent("chat%20speech%20management"));
		const box = p.getByLabel(/^Manage your account/);
		await box.waitFor();
		assert.equal(await box.isChecked(), false);
		for (const refused of [[false], [true, false], [true, true, false]]) {
			answers.push(...refused);
			await box.click();
			assert.equal(await box.isChecked(), false);
		}
		dialogs.length = 0;
		await box.click();
		assert.equal(await box.isChecked(), true);
		assert.deepEqual(dialogs, ["confirm", "confirm", "prompt"]);
		await p.getByText("Continue to authorization").click();
		await p.waitForURL("https://issuer.test/authorize");
		assert.equal(decision.confirm_management, "ALLOW MANAGEMENT");
		assert.deepEqual(decision.scopes.sort(), [
			"chat",
			"management",
			"speech",
		]);
		assert.equal(decision.days, 30);

		/* Fewer permissions and a shorter time than the app asked for. */
		await open(consent("chat%20speech%20management"));
		await p.getByLabel("Send chat completions").uncheck();
		await p.getByLabel("Access expires after").selectOption("7");
		await p.getByText("Continue to authorization").click();
		await p.waitForURL("https://issuer.test/authorize");
		assert.deepEqual(decision.scopes, ["speech"]);
		assert.equal(decision.days, 7);
		assert.equal(decision.confirm_management, undefined);

		/* Nothing ticked, or an API that would ignore the choice: no approval. */
		const approve = p.getByRole("button", {
			name: "Continue to authorization",
		});
		await open(consent("chat%20speech%20management"));
		await p.getByLabel("Send chat completions").uncheck();
		await p.getByLabel("Synthesize speech").uncheck();
		assert.equal(await approve.isDisabled(), true);
		maxDays = undefined;
		await open(consent("chat%20speech%20management"));
		await p.getByText(/needs an update/).waitFor();
		assert.equal(await approve.isDisabled(), true);
		maxDays = 365;
		scopes = ["chat"];
		posts.length = 0;

		await open(
			"?client_id=sample&scope=chat&state=aaaaaaaaaaaaaaaa&redirect_uri=https://example.test/cb&code_challenge_method=S256&response_type=code&code_challenge=" +
				"a".repeat(43),
		);
		/* Retry after a failed denial reloads. It must not approve. */
		fail = "decide";
		await p.getByRole("button", { name: "Deny" }).click();
		await p.getByRole("button", { name: "Retry" }).click();
		await p.getByRole("alert").waitFor({ state: "detached" });
		await p.waitForTimeout(250);
		assert.deepEqual(
			posts.filter((x) => x.startsWith("authorize")),
			["authorize:false"],
		);
		await p.getByLabel("Monthly credit limit").fill("4.25");
		await p.getByText("Continue to authorization").click();
		await p.waitForURL("https://issuer.test/authorize");
		assert.equal(decision.budget, "4.25");
		assert.equal(decision.approve, true);
		assert.equal(decision.revision, "one");
		assert.equal(decision.confirm_management, undefined);
		console.log("OAuth registration and consent passed");
	} finally {
		await browser.close();
	}
})().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
