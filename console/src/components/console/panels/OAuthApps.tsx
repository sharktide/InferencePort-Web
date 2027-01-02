"use client";
import { useCallback, useState, useEffect } from "react";
import ui from "./OAuthApps.module.css";

/* Ids must match SCOPE_ROUTES in the API. */
const rights: Record<string, string> = {
	chat: "Send chat completions",
	embeddings: "Create embeddings",
	images: "Generate and edit images",
	video: "Generate and edit videos",
	"3d": "Generate 3D models",
	speech: "Synthesize speech",
	transcription: "Transcribe audio",
	audio: "Make music, dub and change audio",
	decisions: "Use decision models",
	shield: "Run AI Shield checks",
	mcp: "Use the Council of LLMs over MCP (also needs chat)",
	gen: "Use your Gen API subscription",
	"buckets:read": "Read files in your storage buckets",
	"buckets:write": "Read, upload, change and delete files in your buckets",
	sparkboxes: "See and run your Sparkboxes",
	realtime: "Run realtime voice and audio sessions",
	batches: "Run batches, and read or delete your batch files",
	agents: "Create, edit, delete and run your private agents and their tools",
	deployments: "Deploy models and manage deployments (billed monthly)",
};
/* The one permission that reaches account settings. Kept out of the normal list. */
const MANAGEMENT = "management";
const MANAGEMENT_PHRASE = "ALLOW MANAGEMENT";
const managementLabel =
	"Manage your account: revoke API keys, read billing history and request logs, claim rewards, change model aliases and agent sharing, and create, change or delete Sparkboxes and buckets";
const label = (scope: string) =>
	scope === MANAGEMENT ? managementLabel : rights[scope] || scope;
/* Three separate prompts stand between anyone and this permission. */
function confirmManagement(app: string) {
	return (
		confirm(
			`DANGER (1 of 3): ${app} would be able to manage your account. Only continue if you fully trust whoever runs it.`,
		) &&
		confirm(
			"DANGER (2 of 3): It could permanently delete your buckets, files and Sparkboxes and revoke your API keys. Your credit limit does not stop this, and revoking the app does not undo it. Continue?",
		) &&
		prompt(
			`DANGER (3 of 3): Type ${MANAGEMENT_PHRASE} to allow it.`,
		)?.trim() === MANAGEMENT_PHRASE
	);
}
type App = {
	client_id: string;
	name: string;
	redirects: string[];
	scopes: string[];
	confidential: boolean;
	revision?: string;
};
type Grant = Pick<App, "client_id" | "name" | "scopes"> & {
	budget: number;
	expires_at: string;
	redirect_uri: string;
	last_used_at: string | null;
};
type Dashboard = { apps: App[]; grants: Grant[] };
type Preview = {
	name: string;
	scopes: string[];
	revision: string;
	/* Missing on an API that cannot yet grant less than was asked. */
	max_days?: number;
};
const durations = [
	[1, "1 day"],
	[7, "7 days"],
	[30, "30 days"],
	[90, "90 days"],
	[365, "1 year"],
] as const;
/* "unsure": no usable reply, so the server may or may not have made the change. */
const lost = (message: string) =>
	Object.assign(Error(message), { unsure: true });
const unsure = (e: unknown) => !!(e as { unsure?: boolean })?.unsure;
const empty: App = {
	client_id: "",
	name: "",
	redirects: [""],
	scopes: [],
	confidential: false,
};
const fields = [
	"response_type",
	"client_id",
	"redirect_uri",
	"state",
	"scope",
	"code_challenge",
	"code_challenge_method",
];

function requestParams() {
	const params = new URLSearchParams(window.location.search);
	if (!params.has("client_id")) return null;
	if (
		window.self !== window.top ||
		fields.some((k) => params.getAll(k).length !== 1)
	)
		throw Error("Open a complete authorization link in a new window.");
	return Object.fromEntries(fields.map((k) => [k, params.get(k)!]));
}
export default function OAuthApps({
	token,
	email,
	apiBase,
	refresh = 0,
	onClients,
}: {
	token: string;
	email: string;
	apiBase: string;
	/* Bump to reload the lists without losing a draft or a one-time secret. */
	refresh?: number;
	/* Client ids whose credit permissions are managed here. */
	onClients?: (ids: string[]) => void;
}) {
	const [data, setData] = useState<Dashboard>();
	const [pending, setPending] = useState<{
		request: Record<string, string>;
		preview: Preview;
	}>();
	const [budget, setBudget] = useState("1");
	const [days, setDays] = useState(30);
	/* What the account owner is allowing, out of what the app asked for. */
	const [granted, setGranted] = useState<string[]>([]);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [draft, setDraft] = useState<App>();
	const [secret, setSecret] = useState<{
		client_id: string;
		value: string;
	}>();
	const [revision, reload] = useState(0);
	/* The lists on screen may be out of date: block changes until reloaded. */
	const [stale, setStale] = useState(false);
	const locked = busy || stale;
	const call = useCallback(
		async (path: string, method = "GET", body?: unknown) => {
			let response: Response;
			try {
				response = await fetch(apiBase + "/v1/oauth/" + path, {
					method,
					cache: "no-store",
					signal: AbortSignal.timeout(20_000),
					headers: {
						Authorization: "Bearer " + token,
						"Content-Type": "application/json",
					},
					body: body ? JSON.stringify(body) : undefined,
				});
			} catch {
				throw lost("InferencePort did not respond. Check and retry.");
			}
			const result = await response.json().catch(() => null);
			if (!response.ok || !result) {
				const message =
					typeof result?.detail === "string"
						? result.detail
						: "Unable to complete this OAuth request. Check the details and retry.";
				throw response.ok || response.status >= 500
					? lost(message)
					: Error(message);
			}
			return result;
		},
		[apiBase, token],
	);
	useEffect(() => {
		let live = true;
		setError("");
		(async () => {
			const request = requestParams();
			if (request) {
				const preview = await call("preview", "POST", request);
				if (live) {
					setPending({ request, preview });
					/* Management starts off: it is only granted by choosing it. */
					setGranted(
						preview.scopes.filter(
							(s: string) => s !== MANAGEMENT,
						),
					);
				}
			} else {
				const result = await call("apps");
				if (live) {
					setData(result);
					setStale(false);
				}
			}
		})().catch((e) => {
			if (live) setError(e.message);
		});
		return () => {
			live = false;
		};
	}, [call, revision, refresh]);
	useEffect(() => {
		if (data)
			onClients?.([...data.apps, ...data.grants].map((x) => x.client_id));
	}, [data, onClients]);
	async function sync() {
		setStale(true);
		const latest: Dashboard = await call("apps");
		setData(latest);
		setStale(false);
		return latest;
	}
	async function syncAfterSave() {
		await sync().catch(() => {
			throw Error(
				"Saved, but the list could not be reloaded. Retry to see the latest.",
			);
		});
	}
	async function run(action: () => Promise<void>) {
		if (busy) return;
		setBusy(true);
		setError("");
		try {
			await action();
		} catch (e) {
			if (unsure(e)) setStale(true);
			setError(e instanceof Error ? e.message : "Request failed");
		} finally {
			setBusy(false);
		}
	}
	const warning = error && (
		<p role="alert" className={ui.warning}>
			{error}{" "}
			<button
				type="button"
				className="ghost"
				disabled={busy}
				onClick={() => reload((x) => x + 1)}
			>
				Retry
			</button>
		</p>
	);
	function decide(approve: boolean) {
		if (!pending || busy) return;
		const { request, preview } = pending;
		const managed = approve && granted.includes(MANAGEMENT);
		void run(async () => {
			const result = await call("authorize", "POST", {
				...request,
				revision: preview.revision,
				approve,
				budget: approve ? budget : 1,
				...(approve && { scopes: granted, days }),
				...(managed && { confirm_management: MANAGEMENT_PHRASE }),
			});
			window.location.assign(result.redirect);
		});
	}
	if (pending) {
		const { request, preview } = pending;
		const adjustable = !!preview.max_days;
		const grant = (scope: string, on: boolean) => {
			setError("");
			setGranted((current) => [
				...current.filter((s) => s !== scope),
				...(on ? [scope] : []),
			]);
		};
		return (
			<section className={ui.box}>
				<h2>Allow {preview.name} to spend your credits?</h2>
				<p>
					Signed in as <strong>{email}</strong>. This third-party app
					will receive access at <code>{request.redirect_uri}</code>.
					Check the address before continuing.
				</p>
				<form
					onSubmit={(e) => {
						e.preventDefault();
						decide(true);
					}}
				>
					<fieldset>
						<legend>Permissions to allow</legend>
						{preview.scopes
							.filter((scope) => scope !== MANAGEMENT)
							.map((scope) => (
								<label key={scope} className={ui.check}>
									<input
										type="checkbox"
										checked={granted.includes(scope)}
										onChange={(e) =>
											grant(scope, e.target.checked)
										}
									/>
									{label(scope)}
								</label>
							))}
					</fieldset>
					{preview.scopes.includes(MANAGEMENT) && (
						<fieldset className={ui.danger}>
							<legend>Extremely dangerous</legend>
							<label className={ui.check}>
								<input
									type="checkbox"
									checked={granted.includes(MANAGEMENT)}
									onChange={(e) => {
										const on = e.target.checked;
										if (
											on &&
											!confirmManagement(preview.name)
										)
											return;
										grant(MANAGEMENT, on);
									}}
								/>
								{managementLabel}
							</label>
							<p>
								Off unless you turn it on. It can delete data
								and revoke keys, and the credit limit does not
								restrict that.
							</p>
						</fieldset>
					)}
					<label>
						Monthly credit limit
						<input
							type="number"
							required
							min="0.0001"
							max="10000"
							step="0.0001"
							value={budget}
							onChange={(e) => setBudget(e.target.value)}
						/>
					</label>
					<label>
						Access expires after
						<select
							value={days}
							onChange={(e) => setDays(Number(e.target.value))}
						>
							{durations.map(([value, text]) => (
								<option key={value} value={value}>
									{text}
								</option>
							))}
						</select>
					</label>
					<p>
						Requests use your personal balance, including any
						enabled auto top-up. The budget resets on the first of each month (UTC). Reconnecting
						replaces the previous grant and starts a fresh budget.
					</p>
					{granted.includes("deployments") && (
						<p>
							Deployments this app starts keep billing every month
							until you cancel them, even after you revoke its
							access.
						</p>
					)}
					{granted.includes("buckets:write") && (
						<p>
							Files this app stores are billed until you delete
							them, even after you revoke its access.
						</p>
					)}
					<p>
						Continue with the same account on the Supabase consent
						screen. Revoke access here anytime.
					</p>
					{!adjustable && (
						<p role="note" className={ui.warning}>
							The API needs an update before permissions and
							expiry can be chosen, so this app cannot be approved
							yet.
						</p>
					)}
					{warning}
					<div className={ui.actions}>
						<button
							type="button"
							disabled={busy}
							className="ghost"
							onClick={() => decide(false)}
						>
							Deny
						</button>
						<button
							disabled={busy || !adjustable || !granted.length}
							className={ui.primary}
						>
							Continue to authorization
						</button>
					</div>
				</form>
			</section>
		);
	}
	function remove(kind: "grants" | "apps", item: Grant | App) {
		if (
			!confirm(
				kind === "apps"
					? "Delete " +
							item.name +
							" and revoke access for every user?"
					: "Stop " + item.name + " from spending your credits?",
			)
		)
			return;
		void run(async () => {
			await call(kind + "/" + item.client_id, "DELETE");
			// Deleting an app closes its own form and secret, nothing else.
			if (kind === "apps") {
				setSecret((s) =>
					s?.client_id === item.client_id ? undefined : s,
				);
				setDraft((d) =>
					d?.client_id === item.client_id ? undefined : d,
				);
			}
			await syncAfterSave();
		});
	}
	function save() {
		if (!draft) return;
		const { client_id, ...values } = draft;
		if (
			client_id &&
			!confirm(
				"Saving revokes every existing grant and replaces any client secret. Continue?",
			)
		)
			return;
		const body = {
			...values,
			redirects: values.redirects.map((x) => x.trim()).filter(Boolean),
		};
		void run(async () => {
			// Don't overwrite a change made in another tab since Edit was opened.
			if (client_id) {
				const current = (await sync()).apps.find(
					(a) => a.client_id === client_id,
				);
				if (!current || current.revision !== draft.revision)
					throw Error(
						"This app changed somewhere else, so nothing was saved. Cancel, then choose Edit again to see the latest version.",
					);
			}
			const known = new Set(data?.apps.map((a) => a.client_id));
			let result;
			try {
				result = await call(
					client_id ? "apps/" + client_id : "apps",
					client_id ? "PUT" : "POST",
					body,
				);
			} catch (e) {
				if (!unsure(e)) throw e;
				// The reply was lost: look before anyone submits again.
				const latest = await sync().catch(() => null);
				if (!latest)
					throw lost(
						"The reply was lost, so this may or may not have saved. Retry to reload the list before trying again.",
					);
				const saved = latest.apps.find((a) =>
					client_id
						? a.client_id === client_id &&
							a.revision !== draft.revision
						: !known.has(a.client_id) &&
							a.name === body.name.trim(),
				);
				if (!saved) throw Error((e as Error).message);
				setDraft(undefined);
				throw Error(
					`${saved.name} was saved, but the reply was lost.` +
						(saved.confidential
							? " Choose Edit / rotate secret to get a new client secret."
							: ""),
				);
			}
			setSecret(
				result.client_secret
					? {
							client_id: result.client_id,
							value: result.client_secret,
						}
					: undefined,
			);
			setDraft(undefined);
			await syncAfterSave();
		});
	}
	return (
		<section className={ui.box}>
			<h3>Credit permissions</h3>
			{warning}
			{!data && !error && <p>Loading applications…</p>}
			{data && (
				<>
					{!data.grants.length && (
						<p>No apps have permission to spend your credits.</p>
					)}
					{data.grants.map((g) => (
						<div key={g.client_id} className={ui.row}>
							<div>
								<strong>{g.name}</strong>
								<p>{g.redirect_uri}</p>
								{g.scopes.includes(MANAGEMENT) && (
									<p className={ui.warning}>
										Can manage your account
									</p>
								)}
								<p>
									{g.scopes.join(", ")} · {g.budget}{" "}
									credits/month · Expires{" "}
									{new Date(
										g.expires_at,
									).toLocaleDateString()}
								</p>
								<small>
									Last used{" "}
									{g.last_used_at
										? new Date(
												g.last_used_at,
											).toLocaleString()
										: "never"}
								</small>
							</div>
							<button
								className="ghost"
								disabled={locked}
								onClick={() => remove("grants", g)}
							>
								Revoke spending
							</button>
						</div>
					))}
					<div className={ui.row}>
						<div>
							<h3>OAuth applications</h3>
							<p>
								Let users authorize requests against their own
								InferencePort balance.
							</p>
						</div>
						{!draft && (
							<button
								className={ui.primary}
								disabled={locked}
								onClick={() => {
									setDraft(empty);
									setSecret(undefined);
								}}
							>
								Register app
							</button>
						)}
					</div>
					{secret && (
						<div role="status" className={ui.notice}>
							<strong>
								Save this client secret now. It won’t appear
								again.
							</strong>
							<code>{secret.value}</code>
							<button
								className="ghost"
								onClick={() => setSecret(undefined)}
							>
								Dismiss
							</button>
						</div>
					)}
					{!!data.apps.length && (
						<small>
							To authorize, send people to{" "}
							<code>
								{window.location.origin +
									window.location.pathname}
							</code>{" "}
							with client_id, response_type=code, redirect_uri,
							state, scope, code_challenge and
							code_challenge_method=S256.
						</small>
					)}
					{draft && (
						<form
							onSubmit={(e) => {
								e.preventDefault();
								save();
							}}
						>
							<h4>
								{draft.client_id
									? "Edit application"
									: "Register application"}
							</h4>
							<label>
								Application name
								<input
									required
									maxLength={48}
									value={draft.name}
									onChange={(e) =>
										setDraft({
											...draft,
											name: e.target.value,
										})
									}
								/>
							</label>
							<label>
								Callback URLs
								<textarea
									required
									rows={3}
									placeholder="https://example.com/oauth/callback"
									value={draft.redirects.join("\n")}
									onChange={(e) =>
										setDraft({
											...draft,
											redirects:
												e.target.value.split("\n"),
										})
									}
								/>
							</label>
							<small>
								One exact HTTPS URL per line, up to 10. Include
								a path. HTTP is allowed for localhost and
								127.0.0.1.
							</small>
							<fieldset>
								<legend>Allowed permissions</legend>
								{Object.entries(rights).map(([id, label]) => (
									<label key={id} className={ui.check}>
										<input
											type="checkbox"
											checked={draft.scopes.includes(id)}
											onChange={(e) =>
												setDraft({
													...draft,
													scopes: e.target.checked
														? [...draft.scopes, id]
														: draft.scopes.filter(
																(s) => s !== id,
															),
												})
											}
										/>
										{label} <code>{id}</code>
									</label>
								))}
							</fieldset>
							<fieldset className={ui.danger}>
								<legend>Extremely dangerous</legend>
								<label className={ui.check}>
									<input
										type="checkbox"
										checked={draft.scopes.includes(
											MANAGEMENT,
										)}
										onChange={(e) => {
											const on = e.target.checked;
											const others = draft.scopes.filter(
												(s) => s !== MANAGEMENT,
											);
											setDraft({
												...draft,
												scopes: on
													? [...others, MANAGEMENT]
													: others,
											});
										}}
									/>
									{managementLabel} <code>{MANAGEMENT}</code>
								</label>
								<p>
									Almost no app needs this. Ticking it only lets
									the app ask. Each person authorizing it chooses,
									and must pass three confirmations.
								</p>
							</fieldset>
							<label className={ui.check}>
								<input
									type="checkbox"
									checked={draft.confidential}
									onChange={(e) =>
										setDraft({
											...draft,
											confidential: e.target.checked,
										})
									}
								/>
								Require a client secret for a server-side app
							</label>
							<p>
								All apps use PKCE. Browser and mobile apps
								should leave this unchecked.
							</p>
							{draft.client_id && (
								<p>
									Saving disconnects all users and rotates the
									secret for confidential apps.
								</p>
							)}
							<div className={ui.actions}>
								<button
									type="button"
									disabled={busy}
									className="ghost"
									onClick={() => setDraft(undefined)}
								>
									Cancel
								</button>
								<button
									className={ui.primary}
									disabled={locked || !draft.scopes.length}
								>
									{draft.client_id
										? "Save and revoke grants"
										: "Register application"}
								</button>
							</div>
						</form>
					)}
					{data.apps.map((a) => (
						<div key={a.client_id} className={ui.row}>
							<div>
								<strong>{a.name}</strong> ·{" "}
								{a.confidential ? "Confidential" : "Public"}
								<code>Client ID · {a.client_id}</code>
								<p>{a.scopes.join(", ")}</p>
								{a.redirects.map((url) => (
									<code key={url}>{url}</code>
								))}
							</div>
							<div className={ui.actions}>
								<button
									disabled={locked}
									className="ghost"
									onClick={() => {
										setSecret(undefined);
										setDraft(a);
									}}
								>
									Edit
									{a.confidential ? " / rotate secret" : ""}
								</button>
								<button
									disabled={locked}
									className="ghost"
									onClick={() => remove("apps", a)}
								>
									Delete
								</button>
							</div>
						</div>
					))}
				</>
			)}
		</section>
	);
}
