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
const managementLabel =
	"Manage your account: revoke API keys, read billing history and request logs, claim rewards, change model aliases and agent sharing, and create, change or delete Sparkboxes and buckets";
type App = {
	client_id: string;
	name: string;
	redirects: string[];
	scopes: string[];
	revision?: string;
};
type Grant = Pick<App, "client_id" | "name" | "scopes"> & {
	budget: number;
	expires_at: string;
	redirect_uri: string;
	last_used_at: string | null;
};
/* "legacy": sign-ins approved before limits existed. Missing on an older API. */
type Dashboard = { apps: App[]; grants: Grant[]; legacy?: string[] };
/* "unsure": no usable reply, so the server may or may not have made the change. */
const lost = (message: string) =>
	Object.assign(Error(message), { unsure: true });
const unsure = (e: unknown) => !!(e as { unsure?: boolean })?.unsure;
const empty: App = {
	client_id: "",
	name: "",
	redirects: [""],
	scopes: [],
};
export default function OAuthApps({
	token,
	apiBase,
	authUrl,
	refresh = 0,
	onClients,
	onLegacy,
	onDisconnect,
}: {
	token: string;
	apiBase: string;
	/* The Supabase project, whose OAuth endpoints apps use. */
	authUrl?: string;
	/* Bump to reload the lists without losing a draft. */
	refresh?: number;
	/* Client ids whose credit permissions are managed here. */
	onClients?: (ids: string[]) => void;
	/* Client ids that still have access without any limits. */
	onLegacy?: (ids: string[]) => void;
	/* Ends the app's sign-in, so connecting again asks for limits again. */
	onDisconnect?: (clientId: string) => Promise<void>;
}) {
	const [data, setData] = useState<Dashboard>();
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [draft, setDraft] = useState<App>();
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
			const result = await call("apps");
			if (live) {
				setData(result);
				setStale(false);
			}
		})().catch((e) => {
			if (live) setError(e.message);
		});
		return () => {
			live = false;
		};
	}, [call, revision, refresh]);
	useEffect(() => {
		if (!data) return;
		onClients?.([...data.apps, ...data.grants].map((x) => x.client_id));
		onLegacy?.(data.legacy || []);
	}, [data, onClients, onLegacy]);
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
	function remove(kind: "grants" | "apps", item: Grant | App) {
		if (
			!confirm(
				kind === "apps"
					? "Delete " +
							item.name +
							" and revoke access for every user?"
					: "Disconnect " +
							item.name +
							"? It loses access until you connect it again.",
			)
		)
			return;
		void run(async () => {
			await call(kind + "/" + item.client_id, "DELETE");
			if (kind === "grants")
				await onDisconnect?.(item.client_id).catch(() => {
					throw Error(
						"Its access is off, but the sign-in is still listed below. Revoke it there before connecting again.",
					);
				});
			// Deleting an app closes its own form, nothing else.
			if (kind === "apps") {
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
			try {
				await call(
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
				throw Error(`${saved.name} was saved, but the reply was lost.`);
			}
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
								Disconnect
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
								onClick={() => setDraft(empty)}
							>
								Register app
							</button>
						)}
					</div>
					{!!data.apps.length && authUrl && (
						<div>
							<small>
								Apps sign people in with any OAuth library,
								using PKCE (S256) and no client secret. People
								choose what to allow on the approval screen.
							</small>
							<code>
								Authorize · {authUrl}/auth/v1/oauth/authorize
							</code>
							<code>Token · {authUrl}/auth/v1/oauth/token</code>
						</div>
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
							{draft.client_id && (
								<p>
									People keep their approval when you save.
									Permissions you remove stop working for them
									right away.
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
										? "Save changes"
										: "Register application"}
								</button>
							</div>
						</form>
					)}
					{data.apps.map((a) => (
						<div key={a.client_id} className={ui.row}>
							<div>
								<strong>{a.name}</strong>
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
									onClick={() => setDraft(a)}
								>
									Edit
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
