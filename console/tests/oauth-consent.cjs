/* Browser test of the Supabase approval screen, with a stand-in for Supabase. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const page = readFileSync(
	join(__dirname, "../../authcallback/oauth/consent.html"),
	"utf8",
);
const supabase = `
export const createClient = () => ({ auth: {
	getSession: async () => ({ data: { session: { access_token: "session", user: { email: "test@example.com" } } }, error: null }),
	onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
	oauth: {
		getAuthorizationDetails: async () => ({ data: await (await fetch("/details")).json() }),
		approveAuthorization: async () => { await fetch("/approved", { method: "POST" }); return { data: { redirect_url: "https://example.test/done" } }; },
		denyAuthorization: async () => ({ data: { redirect_url: "https://example.test/done" } }),
	},
} });`;

(async () => {
	const browser = await chromium.launch({
		executablePath: process.env.CHROMIUM_PATH || undefined,
	});
	try {
		const p = await browser.newPage({
			viewport: { width: 390, height: 845 },
		});
		p.setDefaultTimeout(5000);
		/* What the API answers when asked about this app. */
		let reply;
		let events = [];
		let saved;
		let saveFails = false;
		await p.route("**/*", async (route) => {
			const req = route.request();
			const url = new URL(req.url());
			if (url.host === "esm.sh")
				return route.fulfill({
					contentType: "text/javascript",
					headers: { "access-control-allow-origin": "*" },
					body: supabase,
				});
			if (url.pathname.endsWith("consent.html"))
				return route.fulfill({ contentType: "text/html", body: page });
			if (url.pathname.endsWith("/details"))
				return route.fulfill({
					json: {
						authorization_id: "a",
						redirect_uri: "https://app.example/cb",
						client: { id: "client-1", name: "Example" },
						scope: "openid",
					},
				});
			if (url.pathname.endsWith("/approved")) {
				events.push("approved");
				return route.fulfill({ json: {} });
			}
			const cors = {
				"access-control-allow-origin": "*",
				"access-control-allow-headers": "authorization,content-type",
				"access-control-allow-methods": "GET,PUT",
			};
			if (req.method() === "OPTIONS")
				return route.fulfill({ status: 204, headers: cors });
			if (url.pathname.endsWith("/v1/config"))
				return route.fulfill({
					headers: cors,
					json: {
						supabase: {
							url: "https://s.test",
							publishableKey: "k",
						},
					},
				});
			if (url.pathname.endsWith("/v1/oauth/consent/client-1")) {
				assert.equal(req.headers().authorization, "Bearer session");
				if (req.method() === "PUT") {
					events.push("saved");
					saved = req.postDataJSON();
					return saveFails
						? route.fulfill({
								status: 400,
								headers: cors,
								json: { detail: "Nope" },
							})
						: route.fulfill({ headers: cors, json: { ok: true } });
				}
				return route.fulfill({ headers: cors, ...reply });
			}
			return route.fulfill({ status: 404, body: "" });
		});
		/* Answers for the next dialogs; anything after them is accepted. */
		const answers = [];
		p.on("dialog", (dialog) => {
			const yes = answers.length ? answers.shift() : true;
			if (!yes) return dialog.dismiss();
			return dialog.accept(
				dialog.type() === "prompt" ? "ALLOW MANAGEMENT" : "",
			);
		});
		const approve = p.getByRole("button", { name: /Approve/ });
		async function open() {
			events = [];
			saved = undefined;
			await p.goto(
				"https://example.test/authcallback/oauth/consent.html?authorization_id=a",
			);
			await p.getByRole("button", { name: "Continue" }).click();
		}
		const asks = {
			json: {
				required: true,
				scopes: ["chat", "speech", "management"],
				max_days: 365,
			},
		};
		const done = () => p.waitForURL("https://example.test/done");

		/* Fewer permissions, a limit and an expiry are saved before approval. */
		reply = asks;
		await open();
		const management = p.getByLabel(/^Manage your account/);
		await management.waitFor();
		assert.equal(await management.isChecked(), false);
		assert.equal(await p.locator('[data-scope="p2g:deduct"]').count(), 0);
		await p.getByLabel("Synthesize speech").uncheck();
		await p.getByLabel("Monthly credit limit").fill("2.5");
		await p.getByLabel("Access expires after").selectOption("7");
		await approve.click();
		await done();
		assert.deepEqual(events, ["saved", "approved"]);
		assert.deepEqual(saved, { scopes: ["chat"], budget: "2.5", days: 7 });

		/* Management needs all three prompts. */
		await open();
		for (const refused of [[false], [true, false], [true, true, false]]) {
			answers.push(...refused);
			await management.click();
			assert.equal(await management.isChecked(), false);
		}
		await management.click();
		assert.equal(await management.isChecked(), true);
		await approve.click();
		await done();
		assert.equal(saved.confirm_management, "ALLOW MANAGEMENT");
		assert.ok(saved.scopes.includes("management"));

		/* Nothing is approved if the choice cannot be saved. */
		saveFails = true;
		await open();
		await approve.click();
		await p.getByText("Nope").waitFor();
		assert.deepEqual(events, ["saved"]);
		saveFails = false;

		/* If the API cannot be asked, the screen does not offer to approve. */
		reply = { status: 500, json: { detail: "broken" } };
		await open();
		await p.getByText(/Could not load your choices/).waitFor();

		/* An API without this route, and apps it does not ask about. */
		for (const answer of [
			{ status: 404, json: { detail: "Not Found" } },
			{ json: { required: false, scopes: [], max_days: 365 } },
		]) {
			reply = answer;
			await open();
			await approve.click();
			await done();
			assert.deepEqual(events, ["approved"]);
		}

		/* An app that did not register for management is not offered it. */
		reply = { json: { required: true, scopes: ["chat"], max_days: 365 } };
		await open();
		await p.getByLabel("Send chat completions").waitFor();
		assert.equal(await management.count(), 0);
		assert.equal(await p.getByText("Extremely dangerous").isVisible(), false);
		await approve.click();
		await done();
		assert.deepEqual(saved.scopes, ["chat"]);
		console.log("OAuth approval screen passed");
	} finally {
		await browser.close();
	}
})().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
